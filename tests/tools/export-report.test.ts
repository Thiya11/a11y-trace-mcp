// export_report tool: input validation and a real MCP call (no browser needed).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../../src/server.js';
import { exportReportInputSchema } from '../../src/tools/export-report.js';

const RESULTS = join(import.meta.dirname, '..', 'fixtures', 'results');
const RESULT_FILE = 'a11y-reports/results/20261203-0905.json';

function firstMessage(input: unknown): string | undefined {
  const parsed = exportReportInputSchema.safeParse(input);
  return parsed.success ? undefined : parsed.error.issues[0]?.message;
}

describe('exportReportInputSchema', () => {
  it('needs at least one result file', () => {
    expect(firstMessage({})).toBeDefined();
    expect(firstMessage({ resultFiles: [] })).toBe('Provide at least one result file.');
  });

  it('rejects unknown formats', () => {
    expect(firstMessage({ resultFiles: ['a.json'], formats: ['pdf'] })).toBe(
      'Supported formats: xlsx, md.',
    );
    expect(firstMessage({ resultFiles: ['a.json'], formats: [] })).toBe(
      'Supported formats: xlsx, md.',
    );
  });

  it('defaults to both formats and removes repeats', () => {
    expect(exportReportInputSchema.parse({ resultFiles: ['a.json'] })).toEqual({
      resultFiles: ['a.json'],
      formats: ['xlsx', 'md'],
    });
    expect(
      exportReportInputSchema.parse({
        resultFiles: ['a.json', 'a.json'],
        formats: ['md', 'md'],
        title: 'T',
      }),
    ).toEqual({ resultFiles: ['a.json'], formats: ['md'], title: 'T' });
  });
});

describe('export_report over MCP', () => {
  let projectDir: string;
  let client: Client;

  beforeEach(async () => {
    projectDir = await mkdtemp(join(tmpdir(), 'a11y-export-tool-'));
    await mkdir(join(projectDir, 'a11y-reports', 'results'), { recursive: true });
    await cp(join(RESULTS, 'audit-result.json'), join(projectDir, RESULT_FILE));
    const server = createServer({ projectDir });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    client = new Client({ name: 'test', version: '0.0.0' });
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client.close();
    await rm(projectDir, { recursive: true, force: true });
  });

  function json(result: Awaited<ReturnType<Client['callTool']>>): unknown {
    const [first] = result.content as { type: string; text: string }[];
    return JSON.parse(first?.text ?? '');
  }

  it('returns the written files and the issue count', async () => {
    const result = await client.callTool({
      name: 'export_report',
      arguments: { resultFiles: [RESULT_FILE], formats: ['md'] },
    });
    expect(result.isError).toBeFalsy();
    expect(json(result)).toEqual({
      files: [expect.stringMatching(/^a11y-reports\/report-\d{8}-\d{4}(-\d+)?\.md$/)],
      totalIssues: 4,
    });
  });

  it('returns JSON errors', async () => {
    const unknown = await client.callTool({
      name: 'export_report',
      arguments: { resultFiles: [RESULT_FILE], formats: ['pdf'] },
    });
    expect(unknown.isError).toBe(true);
    expect(json(unknown)).toEqual({ error: 'Supported formats: xlsx, md.' });

    const missing = await client.callTool({
      name: 'export_report',
      arguments: { resultFiles: ['a11y-reports/results/x.json'] },
    });
    expect(json(missing)).toEqual({
      error: 'Result file not found: a11y-reports/results/x.json. Run audit first.',
    });
  });
});
