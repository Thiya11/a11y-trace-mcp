// Full export pipeline against the fixture result file and its *.expected.json.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import type { AuditResult } from '../../src/types.js';
import { exportReport } from '../../src/lib/export-report.js';
import { UserFacingError } from '../../src/lib/errors.js';
import { toExcelBuffer } from '../../src/lib/report-xlsx.js';

const RESULTS = join(import.meta.dirname, '..', 'fixtures', 'results');
const RESULT_FILE = 'a11y-reports/results/20261203-0905.json';
const NOW = (): Date => new Date(2026, 11, 3, 10, 0, 0);

type Expected = {
  totalIssues: number;
  page: string;
  sheets: string[];
  issueRows: { sNo: number; severity: string; rule: string; screenshot: string }[];
  images: { row: number; width: number; height: number }[];
};
type LoadedImage = {
  range: { tl: { nativeRow: number }; ext?: { width: number; height: number } };
};

let projectDir: string;

beforeEach(async () => {
  projectDir = await mkdtemp(join(tmpdir(), 'a11y-export-'));
  await mkdir(join(projectDir, 'a11y-reports', 'results'), { recursive: true });
  await cp(join(RESULTS, 'audit-result.json'), join(projectDir, RESULT_FILE));
  await cp(join(RESULTS, 'screenshots'), join(projectDir, 'a11y-reports', 'screenshots'), {
    recursive: true,
  });
});

afterEach(async () => {
  await rm(projectDir, { recursive: true, force: true });
});

describe('exportReport', () => {
  it('writes xlsx and md by default and matches the expected report', async () => {
    const expected = JSON.parse(
      await readFile(join(RESULTS, 'audit-result.expected.json'), 'utf8'),
    ) as Expected;
    const out = await exportReport(
      { resultFiles: [RESULT_FILE], formats: ['xlsx', 'md'] },
      { projectDir, now: NOW },
    );
    expect(out).toEqual({
      files: ['a11y-reports/report-20261203-1000.xlsx', 'a11y-reports/report-20261203-1000.md'],
      totalIssues: expected.totalIssues,
    });

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      toExcelBuffer(await readFile(join(projectDir, 'a11y-reports', 'report-20261203-1000.xlsx'))),
    );
    expect(wb.worksheets.map((ws) => ws.name)).toEqual(expected.sheets);
    const issues = wb.getWorksheet('Issues');
    expect(issues?.actualRowCount).toBe(expected.issueRows.length + 1);
    expected.issueRows.forEach((row, i) => {
      const r = issues?.getRow(i + 2);
      expect(r?.getCell(1).value).toBe(row.sNo);
      expect(r?.getCell(2).value).toBe(expected.page);
      expect(r?.getCell(3).value).toBe(row.severity);
      expect(r?.getCell(4).value).toBe(row.rule);
      if (row.screenshot !== 'image') expect(r?.getCell(15).value ?? '').toBe(row.screenshot);
    });
    const images = (issues?.getImages() ?? []) as unknown as LoadedImage[];
    expect(
      images
        .map((img) => ({ row: img.range.tl.nativeRow + 1, ...img.range.ext }))
        .sort((a, b) => a.row - b.row),
    ).toEqual(expected.images);

    const md = await readFile(join(projectDir, 'a11y-reports', 'report-20261203-1000.md'), 'utf8');
    for (const row of expected.issueRows) {
      expect(md).toContain(`### ${row.sNo}. ${row.rule} (${row.severity})`);
    }
  });

  it('adds the Focus Order sheet when a keyboard result is included', async () => {
    const keyboardFile = 'a11y-reports/results/20261203-0910.json';
    await cp(join(RESULTS, 'keyboard-result.json'), join(projectDir, keyboardFile));
    const out = await exportReport(
      { resultFiles: [RESULT_FILE, keyboardFile], formats: ['xlsx', 'md'] },
      { projectDir, now: NOW },
    );
    expect(out.totalIssues).toBe(5);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(toExcelBuffer(await readFile(join(projectDir, out.files[0] ?? ''))));
    expect(wb.worksheets.map((ws) => ws.name)).toEqual(['Summary', 'Issues', 'Focus Order']);
    expect(wb.getWorksheet('Focus Order')?.actualRowCount).toBe(4);
    const md = await readFile(join(projectDir, out.files[1] ?? ''), 'utf8');
    expect(md).toContain('## Focus order');
  });

  it('writes only the requested format', async () => {
    const out = await exportReport(
      { resultFiles: [RESULT_FILE], formats: ['md'] },
      { projectDir, now: NOW },
    );
    expect(out.files).toEqual(['a11y-reports/report-20261203-1000.md']);
  });

  it('uses the given title', async () => {
    await exportReport(
      { resultFiles: [RESULT_FILE], formats: ['md'], title: 'Login page for Client X' },
      { projectDir, now: NOW },
    );
    const md = await readFile(join(projectDir, 'a11y-reports', 'report-20261203-1000.md'), 'utf8');
    expect(md.startsWith('# Accessibility report: Login page for Client X\n')).toBe(true);
  });

  it('never overwrites a report from the same minute', async () => {
    const first = await exportReport(
      { resultFiles: [RESULT_FILE], formats: ['xlsx', 'md'] },
      { projectDir, now: NOW },
    );
    const second = await exportReport(
      { resultFiles: [RESULT_FILE], formats: ['xlsx', 'md'] },
      { projectDir, now: NOW },
    );
    expect(first.files[0]).toBe('a11y-reports/report-20261203-1000.xlsx');
    expect(second.files).toEqual([
      'a11y-reports/report-20261203-1000-2.xlsx',
      'a11y-reports/report-20261203-1000-2.md',
    ]);
  });

  it('writes files only inside a11y-reports/', async () => {
    await exportReport(
      { resultFiles: [RESULT_FILE], formats: ['xlsx', 'md'] },
      { projectDir, now: NOW },
    );
    expect((await readdir(projectDir)).sort()).toEqual(['a11y-reports']);
    expect((await readdir(join(projectDir, 'a11y-reports'))).sort()).toEqual([
      'report-20261203-1000.md',
      'report-20261203-1000.xlsx',
      'results',
      'screenshots',
    ]);
  });

  it('merges several result files and removes duplicate issues', async () => {
    const original = JSON.parse(
      await readFile(join(projectDir, RESULT_FILE), 'utf8'),
    ) as AuditResult;
    const later: AuditResult = {
      ...original,
      auditedAt: '2026-12-03T09:30:00+09:00',
      resultFile: 'a11y-reports/results/20261203-0930.json',
      issues: original.issues.slice(0, 2),
    };
    await writeFile(join(projectDir, later.resultFile), JSON.stringify(later));
    const out = await exportReport(
      { resultFiles: [RESULT_FILE, later.resultFile], formats: ['md'] },
      { projectDir, now: NOW },
    );
    expect(out.totalIssues).toBe(4);
  });

  it('says how to fix a missing result file', async () => {
    await expect(
      exportReport(
        { resultFiles: ['a11y-reports/results/nope.json'], formats: ['md'] },
        { projectDir, now: NOW },
      ),
    ).rejects.toThrow('Result file not found: a11y-reports/results/nope.json. Run audit first.');
  });

  it('rejects a result file outside the project', async () => {
    const outside = await mkdtemp(join(tmpdir(), 'a11y-outside-'));
    try {
      const path = join(outside, 'r.json');
      await cp(join(RESULTS, 'audit-result.json'), path);
      await expect(
        exportReport({ resultFiles: [path], formats: ['md'] }, { projectDir, now: NOW }),
      ).rejects.toThrow(`Result file not found: ${path}. Run audit first.`);
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });

  it('rejects a file that is not an audit result', async () => {
    await writeFile(join(projectDir, 'a11y-reports', 'results', 'bad.json'), '{"hello":1}');
    await expect(
      exportReport(
        { resultFiles: ['a11y-reports/results/bad.json'], formats: ['md'] },
        { projectDir, now: NOW },
      ),
    ).rejects.toThrow('Not a valid audit result: a11y-reports/results/bad.json.');
  });

  it('never embeds files outside a11y-reports/screenshots, even if a result points there', async () => {
    const original = JSON.parse(
      await readFile(join(projectDir, RESULT_FILE), 'utf8'),
    ) as AuditResult;
    await writeFile(
      join(projectDir, 'secret.png'),
      await readFile(join(RESULTS, 'screenshots', '20261203-0905', '1.png')),
    );
    const tampered: AuditResult = {
      ...original,
      issues: original.issues.map((issue, i) =>
        i === 0 ? { ...issue, screenshot: '../secret.png' } : { ...issue, screenshot: null },
      ),
    };
    await writeFile(join(projectDir, RESULT_FILE), JSON.stringify(tampered));
    const out = await exportReport(
      { resultFiles: [RESULT_FILE], formats: ['xlsx', 'md'] },
      { projectDir, now: NOW },
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(toExcelBuffer(await readFile(join(projectDir, out.files[0] ?? ''))));
    expect(wb.getWorksheet('Issues')?.getImages()).toHaveLength(0);
    expect(wb.getWorksheet('Issues')?.getCell('O2').value).toBe('Screenshot not found');
    const md = await readFile(join(projectDir, out.files[1] ?? ''), 'utf8');
    expect(md).not.toContain('secret.png');
  });

  it('fails cleanly before writing anything when a result file is bad', async () => {
    await expect(
      exportReport(
        { resultFiles: [RESULT_FILE, 'a11y-reports/results/nope.json'], formats: ['xlsx', 'md'] },
        { projectDir, now: NOW },
      ),
    ).rejects.toThrow(UserFacingError);
    const files = await readdir(join(projectDir, 'a11y-reports'));
    expect(files.filter((f) => f.startsWith('report-'))).toEqual([]);
  });
});
