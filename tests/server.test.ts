import { afterEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/server.js';

describe('server', () => {
  let client: Client | undefined;

  afterEach(async () => {
    await client?.close();
    client = undefined;
  });

  async function connect(): Promise<Client> {
    const server = createServer();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    client = new Client({ name: 'test-client', version: '0.0.0' });
    await client.connect(clientTransport);
    return client;
  }

  it('reports its name and version', async () => {
    const c = await connect();
    expect(c.getServerVersion()).toMatchObject({ name: 'a11y-trace-mcp' });
  });

  it('lists zero tools', async () => {
    const c = await connect();
    const result = await c.listTools();
    expect(result.tools).toEqual([]);
  });
});
