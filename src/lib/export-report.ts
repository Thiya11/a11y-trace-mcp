// The export flow (SPEC section 4, "export_report"): load results -> merge -> write xlsx/md.
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AuditResult, ExportReportResult, Issue } from '../types.js';
import { readPngSize } from './png.js';
import { resolveProjectFile } from './project-path.js';
import { renderMarkdownReport } from './report-md.js';
import { mergeResults } from './report-merge.js';
import { buildXlsxReport, type ScreenshotImage } from './report-xlsx.js';
import {
  formatLocalIsoTimestamp,
  formatRunStamp,
  loadAuditResult,
  ResultFileError,
  SCREENSHOTS_DIR,
} from './result-file.js';

export const REPORT_FORMATS = ['xlsx', 'md'] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

/** Reports are written here (relative to the project) and nowhere else. */
export const REPORTS_DIR = 'a11y-reports';

export type ExportOptions = {
  resultFiles: readonly string[];
  formats: readonly ReportFormat[];
  title?: string;
};

export type ExportDeps = {
  projectDir: string;
  now?: () => Date;
};

/** Only result files inside the project are read. */
async function loadResults(
  resultFiles: readonly string[],
  projectDir: string,
): Promise<AuditResult[]> {
  const results: AuditResult[] = [];
  for (const path of resultFiles) {
    const absolute = await resolveProjectFile(path, projectDir);
    if (!absolute) throw new ResultFileError(`Result file not found: ${path}. Run audit first.`);
    const result = await loadAuditResult(absolute, projectDir).catch((error: unknown) => {
      // Keep the path as the user wrote it in the message.
      if (error instanceof ResultFileError) {
        throw new ResultFileError(`Not a valid audit result: ${path}.`);
      }
      throw error;
    });
    results.push(result);
  }
  return results;
}

/**
 * Loads each issue's screenshot, keyed by sNo. Only PNGs inside a11y-reports/screenshots/ are
 * read, so a hand-edited result file can't pull other files from disk into the report.
 */
async function loadScreenshots(
  issues: readonly Issue[],
  projectDir: string,
): Promise<Map<number, ScreenshotImage>> {
  const images = new Map<number, ScreenshotImage>();
  for (const issue of issues) {
    if (issue.screenshot === null) continue;
    const absolute = await resolveProjectFile(issue.screenshot, projectDir, SCREENSHOTS_DIR);
    if (!absolute) continue;
    const buffer = await readFile(absolute).catch(() => null);
    const size = buffer && readPngSize(buffer);
    if (buffer && size) images.set(issue.sNo, { buffer, ...size });
  }
  return images;
}

async function exists(path: string): Promise<boolean> {
  return access(path).then(
    () => true,
    () => false,
  );
}

/** `report-<stamp>`, or `report-<stamp>-2`, `-3`… so reports never overwrite each other. */
async function allocateReportName(
  projectDir: string,
  date: Date,
  formats: readonly ReportFormat[],
): Promise<string> {
  const stamp = formatRunStamp(date);
  for (let n = 1; ; n += 1) {
    const base = n === 1 ? `report-${stamp}` : `report-${stamp}-${n}`;
    const taken = await Promise.all(
      formats.map((ext) => exists(join(projectDir, REPORTS_DIR, `${base}.${ext}`))),
    );
    if (!taken.some(Boolean)) return base;
  }
}

export async function exportReport(
  options: ExportOptions,
  deps: ExportDeps,
): Promise<ExportReportResult> {
  const { projectDir, now = () => new Date() } = deps;
  const generated = now();

  // Read and check everything first, so a bad input never leaves half a report behind.
  const results = await loadResults(options.resultFiles, projectDir);
  const report = mergeResults(results, {
    generatedAt: formatLocalIsoTimestamp(generated),
    ...(options.title !== undefined && { title: options.title }),
  });
  const screenshots = await loadScreenshots(report.issues, projectDir);

  const contents = new Map<ReportFormat, Buffer | string>();
  for (const format of options.formats) {
    contents.set(
      format,
      format === 'xlsx'
        ? await buildXlsxReport(report, screenshots)
        : renderMarkdownReport(report, new Set(screenshots.keys())),
    );
  }

  await mkdir(join(projectDir, REPORTS_DIR), { recursive: true });
  const base = await allocateReportName(projectDir, generated, options.formats);
  const files: string[] = [];
  for (const [format, content] of contents) {
    const relative = `${REPORTS_DIR}/${base}.${format}`;
    await writeFile(join(projectDir, REPORTS_DIR, `${base}.${format}`), content, { flag: 'wx' });
    files.push(relative);
  }
  return { files, totalIssues: report.issues.length };
}
