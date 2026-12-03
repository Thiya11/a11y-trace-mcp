// The audit tool called through a real MCP client, as Claude Code would call it.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { AuditResult } from '../../src/types.js';
import { createServer } from '../../src/server.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');

let projectDir: string;
let client: Client;

beforeEach(async () => {
  projectDir = await mkdtemp(join(tmpdir(), 'a11y-tool-e2e-'));
  await copyFile(join(FIXTURES, 'low-contrast.html'), join(projectDir, 'low-contrast.html'));
  const server = createServer({ projectDir });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  client = new Client({ name: 'e2e-client', version: '0.0.0' });
  await client.connect(clientTransport);
});

afterEach(async () => {
  await client.close();
  await rm(projectDir, { recursive: true, force: true });
});

function textOf(result: Awaited<ReturnType<Client['callTool']>>): string {
  const [first] = result.content as { type: string; text: string }[];
  return first?.text ?? '';
}

describe('audit tool over MCP', () => {
  it('audits a project file and returns the AuditResult as JSON', async () => {
    const result = await client.callTool({
      name: 'audit',
      arguments: { filePath: 'low-contrast.html' },
    });
    expect(result.isError).toBeFalsy();
    const audit = JSON.parse(textOf(result)) as AuditResult;
    expect(audit.url).toBe('low-contrast.html');
    expect(audit.issues.map((i) => i.rule)).toEqual(['color-contrast']);
    expect(audit.issues[0]?.screenshot).toMatch(/^a11y-reports\/screenshots\/.+\/1\.png$/);
  });

  it('returns a JSON error instead of crashing', async () => {
    const result = await client.callTool({
      name: 'audit',
      arguments: { url: 'http://localhost', html: '<p></p>' },
    });
    expect(result.isError).toBe(true);
    expect(JSON.parse(textOf(result))).toEqual({
      error: 'Provide exactly one of url, filePath or html.',
    });

    // The server is still alive afterwards.
    const again = await client.callTool({ name: 'audit', arguments: { html: '<main></main>' } });
    expect(again.isError).toBeFalsy();
  });
});
