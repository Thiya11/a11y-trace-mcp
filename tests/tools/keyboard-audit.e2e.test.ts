// keyboard_audit through a real MCP client.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { AuditResult } from '../../src/types.js';
import { createServer } from '../../src/server.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures', 'keyboard');

let projectDir: string;
let client: Client;

beforeEach(async () => {
  projectDir = await mkdtemp(join(tmpdir(), 'a11y-keyboard-tool-'));
  const server = createServer({ projectDir });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  client = new Client({ name: 'e2e', version: '0.0.0' });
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

describe('keyboard_audit over MCP', () => {
  it('returns an AuditResult with focusPath', async () => {
    const url = pathToFileURL(join(FIXTURES, 'trap.html')).href;
    const result = await client.callTool({ name: 'keyboard_audit', arguments: { url } });
    expect(result.isError).toBeFalsy();
    const audit = JSON.parse(textOf(result)) as AuditResult;
    expect(audit.focusPath).toEqual(['#before', '#trap-a', '#trap-b']);
    expect(audit.issues.map((i) => i.rule)).toEqual(['keyboard-trap']);
  });

  it('returns a JSON error for a bad URL', async () => {
    const result = await client.callTool({
      name: 'keyboard_audit',
      arguments: { url: 'ftp://example.com' },
    });
    expect(result.isError).toBe(true);
    expect(JSON.parse(textOf(result))).toEqual({
      error: 'Invalid URL: ftp://example.com. Use http(s):// or a file path.',
    });
  });
});
