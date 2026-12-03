import { beforeAll, describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import ExcelJS from 'exceljs';
import type { AuditResult } from '../../src/types.js';
import { mergeResults, type MergedReport } from '../../src/lib/report-merge.js';
import {
  buildXlsxReport,
  ISSUE_COLUMNS,
  scaleToFit,
  SEVERITY_FILLS,
  toExcelBuffer,
  type ScreenshotImage,
} from '../../src/lib/report-xlsx.js';

const RESULTS = join(import.meta.dirname, '..', 'fixtures', 'results');

type LoadedImage = {
  imageId: string;
  range: { tl: { nativeCol: number; nativeRow: number }; ext?: { width: number; height: number } };
};

let report: MergedReport;
let screenshots: Map<number, ScreenshotImage>;
let workbook: ExcelJS.Workbook;

beforeAll(async () => {
  const result = JSON.parse(
    await readFile(join(RESULTS, 'audit-result.json'), 'utf8'),
  ) as AuditResult;
  report = mergeResults([result], { generatedAt: '2026-12-03T10:00:00+09:00' });
  const shots = join(RESULTS, 'screenshots', '20261203-0905');
  screenshots = new Map([
    [1, { buffer: await readFile(join(shots, '1.png')), width: 480, height: 120 }],
    [2, { buffer: await readFile(join(shots, '2.png')), width: 60, height: 40 }],
  ]);
  workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(toExcelBuffer(await buildXlsxReport(report, screenshots)));
});

function sheet(name: string): ExcelJS.Worksheet {
  const ws = workbook.getWorksheet(name);
  if (!ws) throw new Error(`missing sheet ${name}`);
  return ws;
}

/** Finds the row whose column A equals `label` and returns column B. */
function summaryValue(label: string): unknown {
  let value: unknown;
  sheet('Summary').eachRow((row) => {
    if (row.getCell(1).value === label) value = row.getCell(2).value;
  });
  return value;
}

describe('scaleToFit', () => {
  it('keeps small images at their size', () => {
    expect(scaleToFit(60, 40)).toEqual({ width: 60, height: 40 });
  });

  it('scales large images down to 240x120 without stretching', () => {
    expect(scaleToFit(480, 120)).toEqual({ width: 240, height: 60 });
    expect(scaleToFit(100, 600)).toEqual({ width: 20, height: 120 });
  });
});

describe('buildXlsxReport', () => {
  it('has the Summary and Issues sheets, in that order', () => {
    expect(workbook.worksheets.map((ws) => ws.name)).toEqual(['Summary', 'Issues']);
  });

  it('writes the header in the spec order', () => {
    const header = sheet('Issues').getRow(1).values as unknown[];
    expect(header.slice(1)).toEqual([...ISSUE_COLUMNS]);
    expect(ISSUE_COLUMNS).toEqual([
      'S.No',
      'Page',
      'Severity',
      'Rule',
      'WCAG',
      'Issue',
      'Solution',
      'Reference',
      'Element ID',
      'Selector',
      'Element Code',
      'Source File',
      'Confidence',
      'Found By',
      'Screenshot',
    ]);
  });

  it('has one row per issue plus the header', () => {
    expect(sheet('Issues').actualRowCount).toBe(report.issues.length + 1);
  });

  it('fills each issue row', () => {
    const row = sheet('Issues').getRow(2);
    expect(row.getCell(1).value).toBe(1);
    expect(row.getCell(2).value).toBe('http://localhost:4200/login');
    expect(row.getCell(3).value).toBe('critical');
    expect(row.getCell(4).value).toBe('button-name');
    expect(row.getCell(5).value).toBe('4.1.2');
    expect(row.getCell(10).value).toBe('form > button.icon-btn');
    expect(row.getCell(12).value).toBe('src/app/login/login.component.html:18');
    expect(row.getCell(13).value).toBe('high');
    expect(row.getCell(14).value).toBe('axe');
    // Nulls become empty cells, not the text "null".
    expect(row.getCell(9).value).toBeNull();
  });

  it('makes the reference a clickable link', () => {
    expect(sheet('Issues').getCell('H2').value).toEqual({
      text: 'https://dequeuniversity.com/rules/axe/4.14/button-name',
      hyperlink: 'https://dequeuniversity.com/rules/axe/4.14/button-name',
    });
  });

  it('colours the severity cells', () => {
    const colours = [2, 3, 4, 5].map(
      (r) => (sheet('Issues').getCell(r, 3).fill as ExcelJS.FillPattern).fgColor?.argb,
    );
    expect(colours).toEqual([
      SEVERITY_FILLS.critical,
      SEVERITY_FILLS.serious,
      SEVERITY_FILLS.moderate,
      SEVERITY_FILLS.minor,
    ]);
    expect(new Set(colours).size).toBe(4);
  });

  it('freezes the header row and adds filters', () => {
    const ws = sheet('Issues');
    expect(ws.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
    expect(ws.autoFilter).toBe('A1:O1');
  });

  it('embeds screenshots in the Screenshot column, scaled to fit', () => {
    const images = sheet('Issues').getImages() as unknown as LoadedImage[];
    const placed = images
      .map((img) => ({
        col: img.range.tl.nativeCol,
        row: img.range.tl.nativeRow,
        size: img.range.ext,
      }))
      .sort((a, b) => a.row - b.row);
    expect(placed).toEqual([
      { col: 14, row: 1, size: { width: 240, height: 60 } },
      { col: 14, row: 2, size: { width: 60, height: 40 } },
    ]);
    expect(workbook.getImage(Number(images[0]?.imageId)).extension).toBe('png');
  });

  it('says when a screenshot file is missing and leaves the cell empty when there is none', () => {
    expect(sheet('Issues').getCell('O4').value).toBe('Screenshot not found');
    expect(sheet('Issues').getCell('O5').value).toBeNull();
  });

  it('fills the Summary sheet', () => {
    expect(summaryValue('Title')).toBe('http://localhost:4200/login');
    expect(summaryValue('Generated')).toBe('2026-12-03T10:00:00+09:00');
    expect(summaryValue('Critical')).toBe(1);
    expect(summaryValue('Serious')).toBe(1);
    expect(summaryValue('Moderate')).toBe(1);
    expect(summaryValue('Minor')).toBe(1);
    expect(summaryValue('Total')).toBe(4);
  });

  it('lists sources and notes on the Summary sheet', () => {
    const text: string[] = [];
    sheet('Summary').eachRow((row) => {
      row.eachCell((cell) => text.push(String(cell.value)));
    });
    expect(text).toContain('http://localhost:4200/login');
    expect(text).toContain('4.14.1');
    expect(text).toContain('a11y-reports/results/20261203-0905.json');
    expect(text).toContain('Example note from the audit.');
  });

  it('only links http(s) references', async () => {
    const unsafe = structuredClone(report);
    const first = unsafe.issues[0];
    if (first) first.referenceUrl = 'javascript:alert(1)';
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(toExcelBuffer(await buildXlsxReport(unsafe, new Map())));
    expect(wb.getWorksheet('Issues')?.getCell('H2').value).toBe('javascript:alert(1)');
  });
});

describe('Focus Order sheet', () => {
  it('is left out when no keyboard result is included', () => {
    expect(workbook.getWorksheet('Focus Order')).toBeUndefined();
  });

  it('lists page, step and selector for each keyboard focus path', async () => {
    const keyboard = JSON.parse(
      await readFile(join(RESULTS, 'keyboard-result.json'), 'utf8'),
    ) as AuditResult;
    const axe = JSON.parse(
      await readFile(join(RESULTS, 'audit-result.json'), 'utf8'),
    ) as AuditResult;
    const merged = mergeResults([axe, keyboard], { generatedAt: '2026-12-03T10:00:00+09:00' });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(toExcelBuffer(await buildXlsxReport(merged, new Map())));
    expect(wb.worksheets.map((ws) => ws.name)).toEqual(['Summary', 'Issues', 'Focus Order']);
    const ws = wb.getWorksheet('Focus Order');
    const rows: unknown[][] = [];
    ws?.eachRow((row) => rows.push((row.values as unknown[]).slice(1)));
    expect(rows).toEqual([
      ['Page', 'Step', 'Selector'],
      ['http://localhost:4200/login', 1, '#email'],
      ['http://localhost:4200/login', 2, '#password'],
      ['http://localhost:4200/login', 3, 'form > button.icon-btn'],
    ]);
    expect(ws?.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });
  });
});
