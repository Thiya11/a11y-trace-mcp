// Fast checks with hand-made pages that imitate Angular / Vue dev-mode debug info, using the
// structures seen in real apps. apps.e2e.test.ts proves the same code against real Angular and Vue.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { AuditResult } from '../../../src/types.js';
import {
  DEV_MODE_MESSAGE,
  NO_FRAMEWORK_NOTE,
  runMapToSource,
  type MapToSourceOptions,
} from '../../../src/lib/source-mapper/map-to-source.js';

/** The user's project (sources and a11y-reports/). */
let root: string;
/** Where the fake pages are served from: outside the project, like a real app's built output. */
let pagesDir: string;

async function write(path: string, content: string): Promise<string> {
  const abs = join(root, path);
  await mkdir(join(abs, '..'), { recursive: true });
  await writeFile(abs, content);
  return abs;
}

async function writePage(name: string, html: string): Promise<string> {
  const abs = join(pagesDir, name);
  await writeFile(abs, html);
  return pathToFileURL(abs).href;
}

const page = (body: string, script = ''): string =>
  `<!doctype html><html lang="en"><head><title>t</title></head><body>${body}<script>${script}</script></body></html>`;

const options = (url: string, selectors: string[]): MapToSourceOptions => ({
  url,
  source: { selectors },
  projectDir: '.',
  timeoutMs: 30_000,
});

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'a11y-map-fake-'));
  pagesDir = await mkdtemp(join(tmpdir(), 'a11y-map-pages-'));
  await write(
    'src/app/widget.ts',
    "@Component({\n  selector: 'app-widget',\n  templateUrl: './widget.html',\n})\nexport class Widget {}\n",
  );
  await write(
    'src/app/widget.html',
    '<section>\n  <button class="buy-btn" type="button">Buy</button>\n</section>\n',
  );
  await write(
    'src/components/Card.vue',
    '<template>\n  <article class="card">\n    <img class="card-img" src="/a.png" />\n  </article>\n</template>\n',
  );
  await write('src/App.vue', '<template>\n  <Card />\n</template>\n');
  await write(
    'src/plain.html',
    '<main>\n  <h1>Hi</h1>\n  <p class="lonely-note">Hello</p>\n</main>\n',
  );
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
  await rm(pagesDir, { recursive: true, force: true });
});

describe('Angular dev mode (fake)', () => {
  const angularPage = page(
    '<app-widget><section><button class="buy-btn ng-star-inserted" type="button">Buy</button></section></app-widget>',
    'class _Widget {}; _Widget.ɵcmp = { selectors: [["app-widget"]] };' +
      'window.ng = { getOwningComponent: (el) => (el.closest("app-widget") ? new _Widget() : null) };',
  );

  it('maps an element to its component template line', async () => {
    const url = await writePage('angular.html', angularPage);
    const result = await runMapToSource(options(url, ['.buy-btn']), { projectDir: root });
    expect(result).toEqual({
      mappings: [
        {
          selector: '.buy-btn',
          framework: 'angular',
          component: 'Widget',
          sourceFile: 'src/app/widget.html:2',
          confidence: 'high',
        },
      ],
      updatedResultFile: null,
      notes: [],
    });
  });

  it('returns null for selectors that are not on the page, or not valid', async () => {
    const url = await writePage('angular.html', angularPage);
    const result = await runMapToSource(options(url, ['#nope', '###']), { projectDir: root });
    expect(result.mappings).toEqual([
      {
        selector: '#nope',
        framework: 'angular',
        component: null,
        sourceFile: null,
        confidence: 'low',
      },
      {
        selector: '###',
        framework: 'angular',
        component: null,
        sourceFile: null,
        confidence: 'low',
      },
    ]);
  });
});

describe('Vue dev mode (fake)', () => {
  function vuePage(): Promise<string> {
    const cardFile = join(root, 'src', 'components', 'Card.vue').replaceAll('\\', '/');
    const appFile = join(root, 'src', 'App.vue').replaceAll('\\', '/');
    return writePage(
      'vue.html',
      page(
        '<div id="app"><article class="card"><img class="card-img" src="/a.png"></article></div>',
        'const app = document.getElementById("app"); const article = app.firstElementChild;' +
          `const card = { type: { __file: ${JSON.stringify(cardFile)}, __name: "Card" }, subTree: { el: article, anchor: null, children: [] } };` +
          `const rootInstance = { type: { __file: ${JSON.stringify(appFile)}, __name: "App" }, subTree: { el: article, anchor: null, children: [{ component: card }] } };` +
          'app.__vue_app__ = { _instance: rootInstance };',
      ),
    );
  }

  it('maps an element to the deepest component that renders it', async () => {
    const result = await runMapToSource(options(await vuePage(), ['.card-img']), {
      projectDir: root,
    });
    expect(result.mappings).toEqual([
      {
        selector: '.card-img',
        framework: 'vue',
        component: 'Card',
        sourceFile: 'src/components/Card.vue:3',
        confidence: 'high',
      },
    ]);
  });

  it('writes source files into a result file and keeps everything else', async () => {
    const resultFile = 'a11y-reports/results/20261203-1100.json';
    const issue = (sNo: number, selector: string): AuditResult['issues'][number] => ({
      sNo,
      id: `image-alt::${selector}`,
      severity: 'critical',
      rule: 'image-alt',
      wcag: ['1.1.1'],
      issue: 'Images must have alternative text',
      solution: 'Add alt text.',
      referenceUrl: 'https://dequeuniversity.com/rules/axe/4.14/image-alt',
      elementId: null,
      selector,
      elementCode: '<img>',
      screenshot: null,
      sourceFile: null,
      sourceConfidence: null,
      foundBy: 'axe',
    });
    const saved: AuditResult = {
      url: 'http://localhost:5173/',
      auditedAt: '2026-12-03T11:00:00+09:00',
      axeVersion: '4.14.1',
      summary: { critical: 2, serious: 0, moderate: 0, minor: 0, total: 2 },
      issues: [issue(1, '.card-img'), issue(2, '#gone')],
      resultFile,
      notes: [],
    };
    await write(resultFile, JSON.stringify(saved));
    const url = await vuePage();
    const result = await runMapToSource(
      { url, source: { resultFile }, projectDir: '.', timeoutMs: 30_000 },
      { projectDir: root },
    );
    expect(result.updatedResultFile).toBe(resultFile);
    expect(result.notes).toEqual([
      `The result file is for http://localhost:5173/, but ${url} was mapped.`,
    ]);
    const updated = JSON.parse(await readFile(join(root, resultFile), 'utf8')) as AuditResult;
    expect(updated.issues.map((i) => [i.selector, i.sourceFile, i.sourceConfidence])).toEqual([
      ['.card-img', 'src/components/Card.vue:3', 'high'],
      ['#gone', null, 'low'],
    ]);
    expect({ ...updated, issues: [] }).toEqual({ ...saved, issues: [] });
  });
});

describe('without dev-mode info', () => {
  it('says so for an Angular production build and falls back to a text search', async () => {
    const url = await writePage(
      'prod.html',
      page(
        '<app-root ng-version="21.2.0"><section><button class="buy-btn" type="button">Buy</button></section></app-root>',
      ),
    );
    const result = await runMapToSource(options(url, ['.buy-btn']), { projectDir: root });
    expect(result.notes).toEqual([DEV_MODE_MESSAGE]);
    expect(result.mappings).toEqual([
      {
        selector: '.buy-btn',
        framework: 'angular',
        component: null,
        sourceFile: 'src/app/widget.html:2',
        confidence: 'low',
      },
    ]);
  });

  it('uses the text search with low confidence for a plain page', async () => {
    const url = await writePage(
      'plain.html',
      page('<main><h1>Hi</h1><p class="lonely-note">Hello</p></main>'),
    );
    const result = await runMapToSource(options(url, ['.lonely-note']), { projectDir: root });
    expect(result.notes).toEqual([NO_FRAMEWORK_NOTE]);
    expect(result.mappings).toEqual([
      {
        selector: '.lonely-note',
        framework: 'unknown',
        component: null,
        sourceFile: 'src/plain.html:3',
        confidence: 'low',
      },
    ]);
  });
});
