// M6 "Done when": the npm package contains only what users need, and a fresh install from the
// packed tarball can run all four tools — the same thing `npx -y a11y-trace-mcp` does.
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import type { AuditResult, ExportReportResult } from '../src/types.js';

const REPO = join(import.meta.dirname, '..');
const FIXTURES = join(import.meta.dirname, 'fixtures');

type PackEntry = { filename: string; files: { path: string }[] };

function npm(args: string[], cwd: string): string {
  // shell: true so `npm` resolves to npm.cmd on Windows.
  return execFileSync('npm', args, {
    cwd,
    encoding: 'utf8',
    shell: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}

/** npm prints lifecycle script output before the JSON; take the JSON array at the end. */
function packJson(output: string): PackEntry[] {
  return JSON.parse(output.slice(output.indexOf('[\n'))) as PackEntry[];
}

describe('npm package contents', () => {
  it('contains only dist JavaScript, README, LICENSE and package.json', () => {
    const [entry] = packJson(npm(['pack', '--dry-run', '--json'], REPO));
    const files = (entry?.files ?? []).map((f) => f.path).sort();
    expect(files).toContain('dist/server.js');
    expect(files).toEqual(expect.arrayContaining(['README.md', 'LICENSE', 'package.json']));
    const unexpected = files.filter(
      (f) => !['README.md', 'LICENSE', 'package.json'].includes(f) && !/^dist\/.+\.js$/.test(f),
    );
    expect(unexpected).toEqual([]);
  });

  it('declares the a11y-trace-mcp command with a node shebang', async () => {
    const pkg = JSON.parse(await readFile(join(REPO, 'package.json'), 'utf8')) as {
      bin: Record<string, string>;
    };
    expect(pkg.bin).toEqual({ 'a11y-trace-mcp': 'dist/server.js' });
    const server = await readFile(join(REPO, 'dist', 'server.js'), 'utf8');
    expect(server.startsWith('#!/usr/bin/env node')).toBe(true);
  });
});

describe('fresh install from the packed tarball', () => {
  let temp: string;
  let installed: string;
  let project: string;
  let client: Client;

  beforeAll(async () => {
    temp = await mkdtemp(join(tmpdir(), 'a11y-fresh-install-'));
    const [entry] = packJson(npm(['pack', '--json', '--pack-destination', temp], REPO));
    const tarball = join(temp, entry?.filename ?? '');

    // An empty folder, installing only the published package and its runtime dependencies.
    const consumer = join(temp, 'consumer');
    await mkdir(consumer);
    await writeFile(join(consumer, 'package.json'), '{ "private": true }\n');
    npm(
      ['install', tarball, '--omit=dev', '--no-audit', '--no-fund', '--no-package-lock'],
      consumer,
    );
    installed = join(consumer, 'node_modules', 'a11y-trace-mcp', 'dist', 'server.js');

    // What a new user does once: fetch the Chromium that matches the installed Playwright.
    execFileSync(process.execPath, [installed, 'install-browser'], { stdio: 'inherit' });

    // The user's project: a page to audit, plus Vue sources for map_to_source.
    project = join(temp, 'project');
    await mkdir(project);
    await cp(join(FIXTURES, 'missing-alt.html'), join(project, 'page.html'));
    await cp(join(FIXTURES, 'apps', 'vue', 'src'), join(project, 'src'), { recursive: true });

    client = new Client({ name: 'fresh-install', version: '0.0.0' });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [installed],
        cwd: project,
        stderr: 'ignore',
      }),
    );
  }, 600_000);

  afterAll(async () => {
    await client?.close();
    await rm(temp, { recursive: true, force: true });
  });

  async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
    const result = await client.callTool({ name, arguments: args });
    const [first] = result.content as { type: string; text: string }[];
    expect(result.isError, first?.text).toBeFalsy();
    return JSON.parse(first?.text ?? '') as T;
  }

  it('lists all four tools', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      'audit',
      'export_report',
      'keyboard_audit',
      'map_to_source',
    ]);
  });

  it('runs audit, keyboard_audit, map_to_source and export_report', async () => {
    const audit = await call<AuditResult>('audit', { filePath: 'page.html' });
    expect(audit.issues.map((i) => i.rule)).toEqual(['image-alt']);

    const keyboard = await call<AuditResult>('keyboard_audit', {
      url: pathToFileURL(join(FIXTURES, 'keyboard', 'trap.html')).href,
    });
    expect(keyboard.issues.map((i) => i.rule)).toEqual(['keyboard-trap']);

    // The Vue dev server serves the original app; this project has a copy of its sources, so
    // __file (an absolute path elsewhere) is matched by its ending.
    const { vue } = inject('fixtureApps');
    const mapped = await call<{ mappings: { sourceFile: string; confidence: string }[] }>(
      'map_to_source',
      { url: vue.devUrl, selectors: ['#username'] },
    );
    expect(mapped.mappings).toEqual([
      expect.objectContaining({
        sourceFile: 'src/components/LoginForm.vue:11',
        confidence: 'high',
      }),
    ]);

    const report = await call<ExportReportResult>('export_report', {
      resultFiles: [audit.resultFile, keyboard.resultFile],
    });
    expect(report.totalIssues).toBe(2);
    expect(report.files).toHaveLength(2);
  });
});
