// `a11y-trace-mcp install-browser`: downloads the Chromium build that matches the Playwright
// version this package depends on. (`npx playwright install chromium` would use whatever
// Playwright is newest, whose Chromium may not match.) Only runs when the user asks for it.
import { spawn, type StdioOptions } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

/** Path of our own Playwright's CLI, found via its package.json `bin` (cli.js is not exported). */
function playwrightCli(): string {
  const require = createRequire(import.meta.url);
  const pkgPath = require.resolve('playwright/package.json');
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as { bin?: Record<string, string> };
  return join(dirname(pkgPath), pkg.bin?.playwright ?? 'cli.js');
}

export function installBrowserCommand(extraArgs: readonly string[] = []): {
  command: string;
  args: string[];
} {
  return {
    command: process.execPath,
    args: [playwrightCli(), 'install', 'chromium', ...extraArgs],
  };
}

/** Runs the installer and resolves with its exit code. */
export function runInstallBrowser(
  extraArgs: readonly string[] = [],
  stdio: StdioOptions = 'inherit',
): Promise<number> {
  const { command, args } = installBrowserCommand(extraArgs);
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio });
    child.once('error', reject);
    child.once('exit', (code) => resolve(code ?? 1));
  });
}
