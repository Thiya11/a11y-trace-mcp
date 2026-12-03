// `a11y-trace-mcp install-browser` must use the Playwright this package depends on, so the
// downloaded Chromium always matches. Uses --dry-run: nothing is downloaded in tests.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { installBrowserCommand, runInstallBrowser } from '../../src/lib/install-browser.js';

describe('installBrowserCommand', () => {
  it("runs our own Playwright's CLI with node to install chromium", () => {
    const { command, args } = installBrowserCommand();
    expect(command).toBe(process.execPath);
    expect(args.slice(1)).toEqual(['install', 'chromium']);
    expect(args[0]?.replaceAll('\\', '/')).toMatch(/\/node_modules\/playwright\/cli\.js$/);
    expect(existsSync(args[0] ?? '')).toBe(true);
  });

  it('uses the same Playwright version this package depends on', () => {
    const { args } = installBrowserCommand();
    const used = JSON.parse(readFileSync(join(dirname(args[0] ?? ''), 'package.json'), 'utf8')) as {
      version: string;
    };
    const ours = JSON.parse(
      readFileSync(
        join(import.meta.dirname, '..', '..', 'node_modules', 'playwright', 'package.json'),
        'utf8',
      ),
    ) as { version: string };
    expect(used.version).toBe(ours.version);
  });

  it('passes extra options through', () => {
    expect(installBrowserCommand(['--dry-run']).args.slice(1)).toEqual([
      'install',
      'chromium',
      '--dry-run',
    ]);
  });
});

describe('runInstallBrowser', () => {
  it('runs the installer and returns its exit code', async () => {
    expect(await runInstallBrowser(['--dry-run'], 'ignore')).toBe(0);
  }, 60_000);
});
