#!/usr/bin/env node
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { AuditDeps } from './lib/audit.js';
import { runInstallBrowser } from './lib/install-browser.js';
import { registerAuditTool } from './tools/audit.js';
import { registerExportReportTool } from './tools/export-report.js';
import { registerKeyboardAuditTool } from './tools/keyboard-audit.js';
import { registerMapToSourceTool } from './tools/map-to-source.js';

const SERVER_NAME = 'a11y-trace-mcp';

function readVersion(): string {
  // src/server.ts and dist/server.js both sit one level below package.json.
  const pkgUrl = new URL('../package.json', import.meta.url);
  const pkg = JSON.parse(readFileSync(pkgUrl, 'utf8')) as { version?: string };
  return pkg.version ?? '0.0.0';
}

export type ServerOptions = Partial<AuditDeps>;

/** Builds the server and registers every tool. `projectDir` defaults to the current working directory. */
export function createServer(options: ServerOptions = {}): McpServer {
  const server = new McpServer(
    { name: SERVER_NAME, version: readVersion() },
    { capabilities: { tools: {} } },
  );
  const deps: AuditDeps = { ...options, projectDir: options.projectDir ?? process.cwd() };
  registerAuditTool(server, deps);
  registerExportReportTool(server, deps);
  registerKeyboardAuditTool(server, deps);
  registerMapToSourceTool(server, deps);
  return server;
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
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'install-browser') {
    // `npx -y a11y-trace-mcp install-browser`: one-time Chromium download, then exit.
    runInstallBrowser(rest).then(
      (code) => process.exit(code),
      (error: unknown) => {
        console.error(`${SERVER_NAME} install-browser failed:`, error);
        process.exit(1);
      },
    );
  } else {
    main().catch((error: unknown) => {
      console.error(`${SERVER_NAME} failed to start:`, error);
      process.exit(1);
    });
  }
}
