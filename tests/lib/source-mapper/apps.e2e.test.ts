// map_to_source against the real fixture apps: Angular (`ng serve`) and Vue (`vite`) in dev mode,
// plus their production builds. Started by tests/setup/fixture-apps.ts.
import { afterEach, describe, expect, inject, it } from 'vitest';
import { cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import { runAudit } from '../../../src/lib/audit.js';
import { DEFAULT_TAGS } from '../../../src/lib/axe-runner.js';
import { exportReport } from '../../../src/lib/export-report.js';
import { toExcelBuffer } from '../../../src/lib/report-xlsx.js';
import { loadAuditResult } from '../../../src/lib/result-file.js';
import { DEV_MODE_MESSAGE, runMapToSource } from '../../../src/lib/source-mapper/map-to-source.js';

type Expected = {
  framework: 'angular' | 'vue';
  elements: { selector: string; component: string; sourceFile: string }[];
};

const apps = inject('fixtureApps');
const temps: string[] = [];

afterEach(async () => {
  await Promise.all(temps.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function expected(dir: string): Promise<Expected> {
  return JSON.parse(await readFile(join(dir, 'expected.json'), 'utf8')) as Expected;
}

/** A copy of the app's sources to use as a writable project root (no node_modules or builds). */
async function copyProject(dir: string): Promise<string> {
  const copy = await mkdtemp(join(tmpdir(), 'a11y-map-app-'));
  temps.push(copy);
  await cp(dir, copy, {
    recursive: true,
    filter: (src) => !/[\\/](node_modules|dist-prod|dist-dev|\.angular)([\\/]|$)/.test(src),
  });
  return copy;
}

describe.each(['angular', 'vue'] as const)('%s fixture app', (name) => {
  const app = apps[name];

  it('maps every known element to the correct file and component', async () => {
    const want = await expected(app.dir);
    const result = await runMapToSource(
      {
        url: app.devUrl,
        source: { selectors: want.elements.map((e) => e.selector) },
        projectDir: '.',
        timeoutMs: 60_000,
      },
      { projectDir: app.dir },
    );
    expect(result.notes).toEqual([]);
    expect(
      result.mappings.map((m) => ({
        selector: m.selector,
        framework: m.framework,
        component: m.component,
        file: m.sourceFile?.split(':')[0] ?? null,
      })),
    ).toEqual(
      want.elements.map((e) => ({
        selector: e.selector,
        framework: want.framework,
        component: e.component,
        file: e.sourceFile.split(':')[0],
      })),
    );
  });

  it('gets the exact line with high confidence for at least 80% of elements', async () => {
    const want = await expected(app.dir);
    const result = await runMapToSource(
      {
        url: app.devUrl,
        source: { selectors: want.elements.map((e) => e.selector) },
        projectDir: '.',
        timeoutMs: 60_000,
      },
      { projectDir: app.dir },
    );
    // Elements that did NOT get the exact expected line with high confidence.
    const misses = result.mappings
      .map((m, i) => ({
        got: `${m.sourceFile} (${m.confidence})`,
        want: want.elements[i]?.sourceFile,
        m,
      }))
      .filter(({ m, want: line }) => !(m.confidence === 'high' && m.sourceFile === line))
      .map(({ got, want: line }) => ({ got, want: line }));
    // The message lists the misses, so a failure is easy to read.
    expect(
      misses.length / want.elements.length,
      JSON.stringify(misses, null, 2),
    ).toBeLessThanOrEqual(0.2);
  });

  it('says a production build has no dev-mode info and falls back to a text search', async () => {
    const want = await expected(app.dir);
    const result = await runMapToSource(
      {
        url: app.prodUrl,
        source: { selectors: ['#username', '.icon-btn'] },
        projectDir: '.',
        timeoutMs: 60_000,
      },
      { projectDir: app.dir },
    );
    expect(result.notes).toContain(DEV_MODE_MESSAGE);
    expect(result.mappings.map((m) => [m.framework, m.component, m.confidence])).toEqual([
      [want.framework, null, 'low'],
      [want.framework, null, 'low'],
    ]);
    const loginFile = want.elements
      .find((e) => e.selector === '#username')
      ?.sourceFile.split(':')[0];
    expect(result.mappings.map((m) => m.sourceFile?.split(':')[0])).toEqual([loginFile, loginFile]);
  });

  it('audit -> map_to_source -> export_report shows Source File and Confidence', async () => {
    const root = await copyProject(app.dir);
    const audit = await runAudit(
      {
        source: { url: app.devUrl },
        tags: [...DEFAULT_TAGS],
        screenshots: false,
        timeoutMs: 60_000,
      },
      { projectDir: root },
    );
    expect(audit.issues.length).toBeGreaterThan(0);

    const mapped = await runMapToSource(
      {
        url: app.devUrl,
        source: { resultFile: audit.resultFile },
        projectDir: '.',
        timeoutMs: 60_000,
      },
      { projectDir: root },
    );
    expect(mapped.updatedResultFile).toBe(audit.resultFile);
    const updated = await loadAuditResult(audit.resultFile, root);
    const mappedIssues = updated.issues.filter((i) => i.sourceFile !== null);
    expect(mappedIssues.length).toBeGreaterThan(0);
    expect(updated.issues.every((i) => i.sourceConfidence !== null)).toBe(true);

    const report = await exportReport(
      { resultFiles: [audit.resultFile], formats: ['xlsx'] },
      { projectDir: root },
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(toExcelBuffer(await readFile(join(root, report.files[0] ?? ''))));
    const sheet = wb.getWorksheet('Issues');
    const header = (sheet?.getRow(1).values as unknown[]).slice(1);
    const sourceCol = header.indexOf('Source File') + 1;
    const confidenceCol = header.indexOf('Confidence') + 1;
    const cells: [unknown, unknown][] = [];
    sheet?.eachRow((row, n) => {
      if (n > 1) cells.push([row.getCell(sourceCol).value, row.getCell(confidenceCol).value]);
    });
    expect(
      cells.some(([file, confidence]) => typeof file === 'string' && confidence === 'high'),
    ).toBe(true);
  });
});
