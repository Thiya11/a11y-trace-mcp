// Real Chromium: presses Tab through each fixture page.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Browser } from 'playwright';
import type { AuditResult } from '../../../src/types.js';
import { UserFacingError } from '../../../src/lib/errors.js';
import {
  runKeyboardAudit,
  type KeyboardAuditOptions,
} from '../../../src/lib/keyboard/keyboard-audit.js';
import { loadAuditResult } from '../../../src/lib/result-file.js';

const FIXTURES = join(import.meta.dirname, '..', '..', 'fixtures', 'keyboard');
const FIXTURE_NAMES = [
  'keyboard-clean',
  'clickable-div',
  'trap',
  'no-focus-style',
  'positive-tabindex',
  'hidden-focus',
] as const;

let projectDir: string;

beforeEach(async () => {
  projectDir = await mkdtemp(join(tmpdir(), 'a11y-keyboard-e2e-'));
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(projectDir, { recursive: true, force: true });
});

const fixtureUrl = (name: string): string => pathToFileURL(join(FIXTURES, `${name}.html`)).href;

function options(
  overrides: Partial<KeyboardAuditOptions> & Pick<KeyboardAuditOptions, 'url'>,
): KeyboardAuditOptions {
  return { maxTabs: 200, screenshots: true, timeoutMs: 30_000, ...overrides };
}

const ruleSet = (result: AuditResult): string[] =>
  [...new Set(result.issues.map((i) => i.rule))].sort();

async function expected(name: string): Promise<{ rules: string[]; focusPath: string[] }> {
  return JSON.parse(await readFile(join(FIXTURES, `${name}.expected.json`), 'utf8')) as {
    rules: string[];
    focusPath: string[];
  };
}

async function pageFile(html: string): Promise<string> {
  const path = join(projectDir, 'page.html');
  await writeFile(
    path,
    `<!doctype html><html lang="en"><head><title>t</title></head><body>${html}</body></html>`,
  );
  return pathToFileURL(path).href;
}

describe('fixtures', () => {
  it.each(FIXTURE_NAMES)(
    '%s.html triggers only its own rule and has the expected focusPath',
    async (name) => {
      const want = await expected(name);
      const result = await runKeyboardAudit(options({ url: fixtureUrl(name) }), { projectDir });
      expect(ruleSet(result)).toEqual([...want.rules].sort());
      expect(result.focusPath).toEqual(want.focusPath);
    },
  );

  it('keyboard-clean.html returns 0 issues and no notes', async () => {
    const result = await runKeyboardAudit(options({ url: fixtureUrl('keyboard-clean') }), {
      projectDir,
    });
    expect(result.issues).toEqual([]);
    expect(result.notes).toEqual([]);
  });

  it('points each fixture issue at the broken element', async () => {
    const found = async (name: string): Promise<string[]> =>
      (
        await runKeyboardAudit(options({ url: fixtureUrl(name), screenshots: false }), {
          projectDir,
        })
      ).issues.map((i) => i.selector);
    expect(await found('clickable-div')).toEqual(['#open-card']);
    expect(await found('trap')).toEqual(['#trap-a']);
    expect(await found('no-focus-style')).toEqual(['#subscribe']);
    expect(await found('positive-tabindex')).toEqual(['#third']);
    expect((await found('hidden-focus')).sort()).toEqual(['#covered', '#skip']);
  });
});

describe('result', () => {
  it('is saved, marks every issue as keyboard and loads back identical', async () => {
    const result = await runKeyboardAudit(options({ url: fixtureUrl('clickable-div') }), {
      projectDir,
    });
    expect(result.url).toBe(fixtureUrl('clickable-div'));
    expect(result.axeVersion).toBe('n/a');
    expect(result.issues.every((i) => i.foundBy === 'keyboard')).toBe(true);
    expect(await loadAuditResult(result.resultFile, projectDir)).toEqual(result);
  });

  it('screenshots visible problem elements', async () => {
    const result = await runKeyboardAudit(options({ url: fixtureUrl('clickable-div') }), {
      projectDir,
    });
    const shot = result.issues[0]?.screenshot;
    expect(shot).toMatch(/^a11y-reports\/screenshots\/.+\/1\.png$/);
    expect((await stat(join(projectDir, shot ?? ''))).size).toBeGreaterThan(0);
  });

  it('follows focus into shadow DOM', async () => {
    const url = await pageFile(
      '<main><button id="first">First</button><x-widget id="w"></x-widget></main>' +
        '<script>customElements.define("x-widget", class extends HTMLElement {' +
        ' constructor() { super(); this.attachShadow({ mode: "open" }).innerHTML = "<button>Inner</button>"; } });</script>',
    );
    const result = await runKeyboardAudit(options({ url }), { projectDir });
    expect(result.focusPath).toEqual(['#first', '#w >>> button']);
  });
});

describe('notes', () => {
  it('stops at maxTabs, reports a possible trap and skips the reachability check', async () => {
    const result = await runKeyboardAudit(
      options({ url: fixtureUrl('keyboard-clean'), maxTabs: 2 }),
      { projectDir },
    );
    expect(result.focusPath).toEqual(['#home', '#name']);
    expect(result.issues.map((i) => `${i.rule}::${i.selector}`)).toEqual(['keyboard-trap::#name']);
    expect(result.notes).toEqual([
      'Stopped after 2 Tab presses.',
      'keyboard-unreachable was not checked because the Tab walk did not finish.',
    ]);
  });

  it('reports a page with no focusable elements', async () => {
    const url = await pageFile('<main><h1>Nothing to focus</h1><p>Just text.</p></main>');
    const result = await runKeyboardAudit(options({ url }), { projectDir });
    expect(result.issues).toEqual([]);
    expect(result.focusPath).toEqual([]);
    expect(result.notes).toEqual(['No focusable elements on page.']);
  });
});

describe('errors and browser lifecycle', () => {
  async function startServer(handler: Parameters<typeof createServer>[1]): Promise<Server> {
    const server = createServer(handler);
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    return server;
  }

  it('reports an unreachable dev server', async () => {
    const server = await startServer(() => undefined);
    const port = (server.address() as AddressInfo).port;
    await new Promise((done) => server.close(done));
    const url = `http://127.0.0.1:${port}/`;
    await expect(
      runKeyboardAudit(options({ url, timeoutMs: 5000 }), { projectDir }),
    ).rejects.toThrow(`Could not load ${url} within 5000ms. Is your dev server running?`);
  });

  it('rejects a bad URL before starting a browser', async () => {
    const launchBrowser = vi.fn(() => chromium.launch());
    await expect(
      runKeyboardAudit(options({ url: 'ftp://x' }), { projectDir, launchBrowser }),
    ).rejects.toThrow('Invalid URL: ftp://x. Use http(s):// or a file path.');
    expect(launchBrowser).not.toHaveBeenCalled();
  });

  it('closes the browser after success and after an error', async () => {
    const browsers: Browser[] = [];
    const launchBrowser = async (): Promise<Browser> => {
      const browser = await chromium.launch();
      vi.spyOn(browser, 'close');
      browsers.push(browser);
      return browser;
    };
    await runKeyboardAudit(options({ url: fixtureUrl('keyboard-clean') }), {
      projectDir,
      launchBrowser,
    });
    const error = await runKeyboardAudit(
      // timeoutMs also covers the page load, so keep it long enough for a busy CI machine.
      options({ url: fixtureUrl('keyboard-clean'), waitFor: '#never', timeoutMs: 3000 }),
      { projectDir, launchBrowser },
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UserFacingError);
    expect((error as Error).message).toBe('Selector #never not found; check it or remove waitFor.');
    expect(browsers).toHaveLength(2);
    for (const browser of browsers) {
      expect(browser.close).toHaveBeenCalledTimes(1);
      expect(browser.isConnected()).toBe(false);
    }
  });
});
