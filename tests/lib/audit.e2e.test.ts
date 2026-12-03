// Real Chromium + axe-core. Each test runs in its own temporary project folder.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, stat } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { chromium, type Browser } from 'playwright';
import type { AuditResult } from '../../src/types.js';
import { INLINE_HTML_NOTE, runAudit, type AuditOptions } from '../../src/lib/audit.js';
import { DEFAULT_TAGS } from '../../src/lib/axe-runner.js';
import { UserFacingError } from '../../src/lib/errors.js';
import { loadAuditResult } from '../../src/lib/result-file.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures');
const FIXTURE_NAMES = [
  'missing-alt',
  'form-no-labels',
  'low-contrast',
  'button-no-name',
  'clean',
] as const;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

let projectDir: string;

beforeEach(async () => {
  projectDir = await mkdtemp(join(tmpdir(), 'a11y-audit-e2e-'));
  await mkdir(join(projectDir, 'pages'));
  for (const name of FIXTURE_NAMES) {
    await copyFile(join(FIXTURES, `${name}.html`), join(projectDir, 'pages', `${name}.html`));
  }
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(projectDir, { recursive: true, force: true });
});

function options(overrides: Partial<AuditOptions> & Pick<AuditOptions, 'source'>): AuditOptions {
  return { tags: [...DEFAULT_TAGS], screenshots: true, timeoutMs: 30_000, ...overrides };
}

function ruleSet(result: AuditResult): string[] {
  return [...new Set(result.issues.map((i) => i.rule))].sort();
}

async function expectedRules(name: string): Promise<string[]> {
  const expected = JSON.parse(await readFile(join(FIXTURES, `${name}.expected.json`), 'utf8')) as {
    rules: string[];
  };
  return [...expected.rules].sort();
}

async function isPng(path: string): Promise<boolean> {
  const bytes = await readFile(path);
  return bytes.subarray(0, 8).equals(PNG_SIGNATURE);
}

async function startServer(handler: Parameters<typeof createServer>[1]): Promise<Server> {
  const server = createServer(handler);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return server;
}

const portOf = (server: Server): number => (server.address() as AddressInfo).port;

describe('fixtures', () => {
  it.each(FIXTURE_NAMES)('%s.html returns exactly its expected rules', async (name) => {
    const result = await runAudit(options({ source: { filePath: `pages/${name}.html` } }), {
      projectDir,
    });
    expect(ruleSet(result)).toEqual(await expectedRules(name));
    expect(result.url).toBe(`pages/${name}.html`);
  });

  it('clean.html returns 0 issues', async () => {
    const result = await runAudit(options({ source: { filePath: 'pages/clean.html' } }), {
      projectDir,
    });
    expect(result.issues).toEqual([]);
    expect(result.summary.total).toBe(0);
    expect(result.notes).toEqual([]);
  });
});

describe('results and screenshots', () => {
  it('saves the result file and it loads back identical', async () => {
    const result = await runAudit(options({ source: { filePath: 'pages/missing-alt.html' } }), {
      projectDir,
    });
    expect(result.resultFile).toMatch(/^a11y-reports\/results\/\d{8}-\d{4}(-\d+)?\.json$/);
    expect(result.axeVersion).toMatch(/^\d+\.\d+\.\d+/);
    expect(await loadAuditResult(result.resultFile, projectDir)).toEqual(result);
  });

  it('saves a PNG screenshot for each visible element in a per-run folder', async () => {
    const result = await runAudit(options({ source: { filePath: 'pages/form-no-labels.html' } }), {
      projectDir,
    });
    const runId = basename(result.resultFile, '.json');
    expect(result.issues).toHaveLength(2);
    for (const issue of result.issues) {
      expect(issue.screenshot).toBe(`a11y-reports/screenshots/${runId}/${issue.sNo}.png`);
      expect(await isPng(join(projectDir, issue.screenshot ?? ''))).toBe(true);
    }
  });

  it('gives runs in the same minute their own result file and screenshot folder', async () => {
    const now = (): Date => new Date(2026, 11, 3, 9, 5, 0);
    const first = await runAudit(options({ source: { filePath: 'pages/missing-alt.html' } }), {
      projectDir,
      now,
    });
    const second = await runAudit(options({ source: { filePath: 'pages/missing-alt.html' } }), {
      projectDir,
      now,
    });
    expect(first.resultFile).toBe('a11y-reports/results/20261203-0905.json');
    expect(second.resultFile).toBe('a11y-reports/results/20261203-0905-2.json');
    expect(first.issues[0]?.screenshot).toBe('a11y-reports/screenshots/20261203-0905/1.png');
    expect(second.issues[0]?.screenshot).toBe('a11y-reports/screenshots/20261203-0905-2/1.png');
    expect(
      await readdir(join(projectDir, 'a11y-reports', 'screenshots')).then((d) => d.sort()),
    ).toEqual(['20261203-0905', '20261203-0905-2']);
  });

  it('takes no screenshots when screenshots is false', async () => {
    const result = await runAudit(
      options({ source: { filePath: 'pages/missing-alt.html' }, screenshots: false }),
      { projectDir },
    );
    expect(result.issues.length).toBeGreaterThan(0);
    expect(result.issues.every((i) => i.screenshot === null)).toBe(true);
    await expect(stat(join(projectDir, 'a11y-reports', 'screenshots'))).rejects.toThrow();
  });

  it('uses null for page-level and hidden elements', async () => {
    const html =
      '<!doctype html><html><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, user-scalable=no">' +
      '<title>t</title></head><body><main><p>Hi</p></main></body></html>';
    const result = await runAudit(options({ source: { html } }), { projectDir });
    const byRule = new Map(result.issues.map((i) => [i.rule, i]));
    expect([...byRule.keys()].sort()).toEqual(['html-has-lang', 'meta-viewport']);
    expect(byRule.get('html-has-lang')?.screenshot).toBeNull();
    expect(byRule.get('meta-viewport')?.screenshot).toBeNull();
  });
});

describe('sources', () => {
  it('audits a URL', async () => {
    const page = await readFile(join(FIXTURES, 'missing-alt.html'), 'utf8');
    const server = await startServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html' }).end(page);
    });
    try {
      const url = `http://127.0.0.1:${portOf(server)}/`;
      const result = await runAudit(options({ source: { url } }), { projectDir });
      expect(result.url).toBe(url);
      expect(ruleSet(result)).toEqual(['image-alt']);
    } finally {
      server.close();
    }
  });

  it('audits an HTML string and adds the inline HTML note', async () => {
    const html = await readFile(join(FIXTURES, 'button-no-name.html'), 'utf8');
    const result = await runAudit(options({ source: { html } }), { projectDir });
    expect(result.url).toBe('inline-html');
    expect(ruleSet(result)).toEqual(['button-name']);
    expect(result.notes).toContain(INLINE_HTML_NOTE);
  });

  it('waits for the waitFor selector before auditing', async () => {
    const result = await runAudit(
      options({ source: { filePath: 'pages/clean.html' }, waitFor: 'main form' }),
      { projectDir },
    );
    expect(result.issues).toEqual([]);
  });
});

describe('errors', () => {
  it('reports an unreachable dev server', async () => {
    const server = await startServer(() => undefined);
    const port = portOf(server);
    await new Promise((done) => server.close(done));
    const url = `http://127.0.0.1:${port}/`;
    await expect(
      runAudit(options({ source: { url }, timeoutMs: 5000 }), { projectDir }),
    ).rejects.toThrow(`Could not load ${url} within 5000ms. Is your dev server running?`);
  });

  it('reports a page that never finishes loading', async () => {
    const server = await startServer(() => undefined); // never responds
    try {
      const url = `http://127.0.0.1:${portOf(server)}/`;
      await expect(
        runAudit(options({ source: { url }, timeoutMs: 1000 }), { projectDir }),
      ).rejects.toThrow(`Could not load ${url} within 1000ms. Is your dev server running?`);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it('reports a waitFor selector that never appears', async () => {
    await expect(
      runAudit(
        options({ source: { filePath: 'pages/clean.html' }, waitFor: '#never', timeoutMs: 1000 }),
        { projectDir },
      ),
    ).rejects.toThrow('Selector #never not found; check it or remove waitFor.');
  });

  it('tells the user to install Chromium when it is missing', async () => {
    const launchBrowser = (): Promise<Browser> =>
      Promise.reject(new Error("browserType.launch: Executable doesn't exist at /x/chrome"));
    await expect(
      runAudit(options({ source: { filePath: 'pages/clean.html' } }), {
        projectDir,
        launchBrowser,
      }),
    ).rejects.toThrow(
      'Run `npx -y a11y-trace-mcp install-browser` to download the matching Chromium.',
    );
  });
});

describe('browser lifecycle', () => {
  function spyingLauncher(): { launchBrowser: () => Promise<Browser>; browsers: Browser[] } {
    const browsers: Browser[] = [];
    return {
      browsers,
      launchBrowser: async () => {
        const browser = await chromium.launch();
        vi.spyOn(browser, 'close');
        browsers.push(browser);
        return browser;
      },
    };
  }

  it('closes the browser after a successful audit', async () => {
    const { launchBrowser, browsers } = spyingLauncher();
    await runAudit(options({ source: { filePath: 'pages/clean.html' } }), {
      projectDir,
      launchBrowser,
    });
    expect(browsers).toHaveLength(1);
    expect(browsers[0]?.close).toHaveBeenCalledTimes(1);
    expect(browsers[0]?.isConnected()).toBe(false);
  });

  it('closes the browser when the audit fails', async () => {
    const { launchBrowser, browsers } = spyingLauncher();
    const error = await runAudit(
      options({ source: { filePath: 'pages/clean.html' }, waitFor: '#never', timeoutMs: 500 }),
      { projectDir, launchBrowser },
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UserFacingError);
    expect(browsers).toHaveLength(1);
    expect(browsers[0]?.close).toHaveBeenCalledTimes(1);
    expect(browsers[0]?.isConnected()).toBe(false);
  });

  it('does not start a browser when the input is invalid', async () => {
    const { launchBrowser, browsers } = spyingLauncher();
    await expect(
      runAudit(options({ source: { filePath: 'pages/missing.html' } }), {
        projectDir,
        launchBrowser,
      }),
    ).rejects.toThrow('File not found: pages/missing.html. Use a path inside the project.');
    expect(browsers).toHaveLength(0);
  });
});
