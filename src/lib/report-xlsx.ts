// Excel report (SPEC section 4, export_report): Summary + Issues sheets.
import ExcelJS from 'exceljs';
import type { Severity } from '../types.js';
import type { MergedReport, ReportIssue } from './report-merge.js';
import { SEVERITY_ORDER } from './report.js';

export type ScreenshotImage = { buffer: Buffer; width: number; height: number };

// exceljs declares its own global `interface Buffer extends ArrayBuffer {}`, which clashes with
// Node's Buffer type so no real buffer type-checks. At runtime exceljs takes Node Buffers, so we
// cast only at this boundary.
type ExcelBuffer = NonNullable<ExcelJS.Image['buffer']>;
export const toExcelBuffer = (data: Buffer): ExcelBuffer => data as unknown as ExcelBuffer;

export const ISSUE_COLUMNS = [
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
] as const;

const COLUMN_WIDTHS = [6, 30, 11, 20, 10, 40, 60, 40, 14, 30, 50, 34, 11, 10, 36];
// 1-based column numbers, looked up by header so they follow the column order above.
const columnOf = (header: (typeof ISSUE_COLUMNS)[number]): number =>
  ISSUE_COLUMNS.indexOf(header) + 1;
const SEVERITY_COL = columnOf('Severity');
const REFERENCE_COL = columnOf('Reference');
const SCREENSHOT_COL = columnOf('Screenshot');

/** Severity cell fills (ARGB): critical red, serious orange, moderate yellow, minor grey. */
export const SEVERITY_FILLS: Record<Severity, string> = {
  critical: 'FFD32F2F',
  serious: 'FFF57C00',
  moderate: 'FFFBC02D',
  minor: 'FFBDBDBD',
};
const SEVERITY_FONT: Record<Severity, string> = {
  critical: 'FFFFFFFF',
  serious: 'FFFFFFFF',
  moderate: 'FF000000',
  minor: 'FF000000',
};

const MAX_IMAGE = { width: 240, height: 120 };
const IMAGE_PADDING_PX = 4;
const PX_TO_POINTS = 0.75;
export const SCREENSHOT_NOT_FOUND = 'Screenshot not found';

/** Scale down (never up) to fit within 240x120, keeping the aspect ratio. */
export function scaleToFit(
  width: number,
  height: number,
  max = MAX_IMAGE,
): { width: number; height: number } {
  const scale = Math.min(1, max.width / width, max.height / height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

const isWebLink = (url: string): boolean => /^https?:\/\//i.test(url);

function issueRowValues(issue: ReportIssue): ExcelJS.CellValue[] {
  return [
    issue.sNo,
    issue.page,
    issue.severity,
    issue.rule,
    issue.wcag.join(', '),
    issue.issue,
    issue.solution,
    isWebLink(issue.referenceUrl)
      ? { text: issue.referenceUrl, hyperlink: issue.referenceUrl }
      : issue.referenceUrl,
    issue.elementId,
    issue.selector,
    issue.elementCode,
    issue.sourceFile,
    issue.sourceConfidence,
    issue.foundBy,
    null,
  ];
}

function addSummarySheet(workbook: ExcelJS.Workbook, report: MergedReport): void {
  const ws = workbook.addWorksheet('Summary');
  ws.columns = [{ width: 18 }, { width: 50 }, { width: 28 }, { width: 14 }, { width: 44 }];
  const bold = (row: ExcelJS.Row): void => {
    row.font = { bold: true };
  };

  ws.addRow(['Title', report.title]).getCell(1).font = { bold: true };
  ws.addRow(['Generated', report.generatedAt]).getCell(1).font = { bold: true };
  ws.addRow([]);

  bold(ws.addRow(['Sources', 'URL', 'Audited at', 'axe version', 'Result file']));
  for (const source of report.sources) {
    ws.addRow(['', source.url, source.auditedAt, source.axeVersion, source.resultFile]);
  }
  ws.addRow([]);

  bold(ws.addRow(['Severity', 'Count']));
  for (const severity of SEVERITY_ORDER) {
    const label = severity[0]?.toUpperCase() + severity.slice(1);
    const row = ws.addRow([label, report.summary[severity]]);
    row.getCell(1).fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: SEVERITY_FILLS[severity] },
    };
    row.getCell(1).font = { color: { argb: SEVERITY_FONT[severity] } };
  }
  bold(ws.addRow(['Total', report.summary.total]));
  ws.addRow([]);

  bold(ws.addRow(['Notes']));
  if (report.notes.length === 0) ws.addRow(['', 'None']);
  for (const note of report.notes) ws.addRow(['', note]);
}

function addIssuesSheet(
  workbook: ExcelJS.Workbook,
  report: MergedReport,
  screenshots: ReadonlyMap<number, ScreenshotImage>,
): void {
  const ws = workbook.addWorksheet('Issues', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  ws.columns = ISSUE_COLUMNS.map((header, i) => ({ header, width: COLUMN_WIDTHS[i] ?? 15 }));
  const header = ws.getRow(1);
  header.font = { bold: true };
  header.alignment = { vertical: 'middle' };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ISSUE_COLUMNS.length } };

  for (const issue of report.issues) {
    const row = ws.addRow(issueRowValues(issue));
    row.alignment = { vertical: 'top', wrapText: true };

    const severityCell = row.getCell(SEVERITY_COL);
    severityCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: SEVERITY_FILLS[issue.severity] },
    };
    severityCell.font = { bold: true, color: { argb: SEVERITY_FONT[issue.severity] } };
    if (typeof row.getCell(REFERENCE_COL).value === 'object') {
      row.getCell(REFERENCE_COL).font = { color: { argb: 'FF0563C1' }, underline: true };
    }

    if (issue.screenshot === null) continue;
    const image = screenshots.get(issue.sNo);
    if (!image) {
      row.getCell(SCREENSHOT_COL).value = SCREENSHOT_NOT_FOUND;
      continue;
    }
    const size = scaleToFit(image.width, image.height);
    const imageId = workbook.addImage({ buffer: toExcelBuffer(image.buffer), extension: 'png' });
    ws.addImage(imageId, {
      // Zero-based anchor: column N, this row.
      tl: { col: SCREENSHOT_COL - 1, row: row.number - 1 },
      ext: size,
      editAs: 'oneCell',
    });
    row.height = Math.max(row.height || 15, (size.height + IMAGE_PADDING_PX) * PX_TO_POINTS);
  }
}

/** Sheet 3: one row per Tab stop from each keyboard_audit focusPath. */
function addFocusOrderSheet(workbook: ExcelJS.Workbook, report: MergedReport): void {
  const ws = workbook.addWorksheet('Focus Order', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'Page', width: 40 },
    { header: 'Step', width: 8 },
    { header: 'Selector', width: 60 },
  ];
  ws.getRow(1).font = { bold: true };
  for (const path of report.focusPaths) {
    path.steps.forEach((selector, index) => ws.addRow([path.page, index + 1, selector]));
  }
}

/** Builds the workbook in memory and returns the .xlsx bytes. */
export async function buildXlsxReport(
  report: MergedReport,
  screenshots: ReadonlyMap<number, ScreenshotImage>,
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'a11y-trace-mcp';
  addSummarySheet(workbook, report);
  addIssuesSheet(workbook, report, screenshots);
  if (report.focusPaths.length > 0) addFocusOrderSheet(workbook, report);
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
