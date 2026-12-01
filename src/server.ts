#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

const SERVER_NAME = 'a11y-trace-mcp';

function readVersion(): string {
  // src/server.ts and dist/server.js both sit one level below package.json.
  const pkgUrl = new URL('../package.json', import.meta.url);
  const pkg = JSON.parse(readFileSync(pkgUrl, 'utf8')) as { version?: string };
  return pkg.version ?? '0.0.0';
}

export function createServer(): McpServer {
  // Declaring the tools capability up front lets clients call tools/list
  // even before any tools are registered.
  return new McpServer(
    { name: SERVER_NAME, version: readVersion() },
    { capabilities: { tools: {} } },
  );
}

async function main(): Promise<void> {
  const server = createServer();
  await server.connect(new StdioServerTransport());
  console.error(`${SERVER_NAME} running on stdio`);
}

function isEntryPoint(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  main().catch((error: unknown) => {
    console.error(`${SERVER_NAME} failed to start:`, error);
    process.exit(1);
  });
}
