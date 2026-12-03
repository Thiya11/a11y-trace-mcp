// map_to_source through a real MCP client, against the Vue fixture app's dev server.
import { afterEach, beforeEach, describe, expect, inject, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../../src/server.js';

const { vue } = inject('fixtureApps');
let client: Client;

beforeEach(async () => {
  const server = createServer({ projectDir: vue.dir });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  client = new Client({ name: 'e2e', version: '0.0.0' });
  await client.connect(clientTransport);
});

afterEach(async () => {
  await client.close();
});

function json(result: Awaited<ReturnType<Client['callTool']>>): unknown {
  const [first] = result.content as { type: string; text: string }[];
  return JSON.parse(first?.text ?? '');
}

describe('map_to_source over MCP', () => {
  it('returns one entry per selector', async () => {
    const result = await client.callTool({
      name: 'map_to_source',
      arguments: { url: vue.devUrl, selectors: ['#username'] },
    });
    expect(result.isError).toBeFalsy();
    expect(json(result)).toEqual({
      mappings: [
        {
          selector: '#username',
          framework: 'vue',
          component: 'LoginForm',
          sourceFile: 'src/components/LoginForm.vue:11',
          confidence: 'high',
        },
      ],
      updatedResultFile: null,
      notes: [],
    });
  });

  it('returns a JSON error when neither selectors nor resultFile is given', async () => {
    const result = await client.callTool({ name: 'map_to_source', arguments: { url: vue.devUrl } });
    expect(result.isError).toBe(true);
    expect(json(result)).toEqual({ error: 'Provide exactly one of selectors or resultFile.' });
  });
});
