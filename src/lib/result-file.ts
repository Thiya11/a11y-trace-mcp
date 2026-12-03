// Saving and loading AuditResult files under ./a11y-reports/results/.
import { access, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, posix, resolve } from 'node:path';
import { z } from 'zod';
import type { AuditResult } from '../types.js';
import { UserFacingError } from './errors.js';

/** Results folder, relative to the project root. Always forward slashes (SPEC open question #8). */
export const RESULTS_DIR = 'a11y-reports/results';
/** Screenshots folder, relative to the project root; one sub-folder per run. */
export const SCREENSHOTS_DIR = 'a11y-reports/screenshots';

/** Thrown for any result-file problem; the message says how to fix it. */
export class ResultFileError extends UserFacingError {
  override name = 'ResultFileError';
}

const pad = (n: number, width = 2): string => String(n).padStart(width, '0');

/** Local time as `YYYYMMDD-HHmm`, used for result, screenshot and report names. */
export function formatRunStamp(date: Date): string {
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}`
  );
}

/** Local time as ISO 8601 with UTC offset and no milliseconds, e.g. `2026-12-01T17:00:00+09:00`. */
export function formatLocalIsoTimestamp(date: Date): string {
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export type RunPaths = {
  /** `<YYYYMMDD-HHmm>`, or `<YYYYMMDD-HHmm>-2`, `-3`… for later runs in the same minute. */
  runId: string;
  /** `a11y-reports/results/<runId>.json` */
  resultFile: string;
  /** `a11y-reports/screenshots/<runId>` */
  screenshotDir: string;
};

/**
 * Picks a free run name so runs never overwrite each other: neither the result file
 * nor the screenshot folder for that name may already exist.
 */
export async function allocateRun(projectDir: string, date: Date): Promise<RunPaths> {
  const stamp = formatRunStamp(date);
  for (let n = 1; ; n += 1) {
    const runId = n === 1 ? stamp : `${stamp}-${n}`;
    const run: RunPaths = {
      runId,
      resultFile: `${RESULTS_DIR}/${runId}.json`,
      screenshotDir: `${SCREENSHOTS_DIR}/${runId}`,
    };
    const taken =
      (await exists(join(projectDir, run.resultFile))) ||
      (await exists(join(projectDir, run.screenshotDir)));
    if (!taken) return run;
  }
}

/** Absolute path for a resultFile, refusing anything outside a11y-reports/results/. */
function resolveInsideResultsDir(projectDir: string, resultFile: string): string {
  const normalized = posix.normalize(resultFile.replaceAll('\\', '/'));
  if (
    isAbsolute(resultFile) ||
    !normalized.startsWith(`${RESULTS_DIR}/`) ||
    !normalized.endsWith('.json')
  ) {
    throw new ResultFileError(
      `Invalid resultFile: ${resultFile}. It must be a .json file inside ${RESULTS_DIR}/.`,
    );
  }
  return join(projectDir, ...normalized.split('/'));
}

/** Writes the result to `result.resultFile` (relative to projectDir). Never overwrites. Returns the absolute path. */
export async function saveAuditResult(projectDir: string, result: AuditResult): Promise<string> {
  const target = resolveInsideResultsDir(projectDir, result.resultFile);
  await mkdir(dirname(target), { recursive: true });
  try {
    await writeFile(target, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      throw new ResultFileError(
        `Result file already exists: ${result.resultFile}. Use allocateRun() to get a new name.`,
      );
    }
    throw error;
  }
  return target;
}

/**
 * Replaces an existing result file (map_to_source adds source files to it). Written to a
 * temporary file first and then renamed, so a crash never leaves a half-written result.
 */
export async function updateAuditResult(
  absolutePath: string,
  result: AuditResult,
): Promise<string> {
  if (!(await exists(absolutePath))) {
    throw new ResultFileError(`Result file not found: ${absolutePath}. Run audit first.`);
  }
  const temporary = `${absolutePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
    await rename(temporary, absolutePath);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  return absolutePath;
}

const severitySchema = z.enum(['critical', 'serious', 'moderate', 'minor']);

const issueSchema = z.object({
  sNo: z.number().int().positive(),
  id: z.string(),
  severity: severitySchema,
  rule: z.string(),
  wcag: z.array(z.string()),
  issue: z.string(),
  solution: z.string(),
  referenceUrl: z.string(),
  elementId: z.string().nullable(),
  selector: z.string(),
  elementCode: z.string(),
  screenshot: z.string().nullable(),
  sourceFile: z.string().nullable(),
  sourceConfidence: z.enum(['high', 'medium', 'low']).nullable(),
  foundBy: z.enum(['axe', 'keyboard']),
});

const countSchema = z.number().int().nonnegative();

/** Runtime check that a parsed file really is an AuditResult. */
export const auditResultSchema = z.object({
  url: z.string(),
  auditedAt: z.string(),
  axeVersion: z.string(),
  summary: z.object({
    critical: countSchema,
    serious: countSchema,
    moderate: countSchema,
    minor: countSchema,
    total: countSchema,
  }),
  issues: z.array(issueSchema),
  resultFile: z.string(),
  focusPath: z.exactOptional(z.array(z.string())),
  notes: z.array(z.string()),
}) satisfies z.ZodType<AuditResult>;

/** Reads and validates a result file. `filePath` may be absolute or relative to projectDir. */
export async function loadAuditResult(
  filePath: string,
  projectDir: string = process.cwd(),
): Promise<AuditResult> {
  let text: string;
  try {
    text = await readFile(resolve(projectDir, filePath), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new ResultFileError(`Result file not found: ${filePath}. Run audit first.`);
    }
    throw new ResultFileError(`Not a valid audit result: ${filePath}.`);
  }

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ResultFileError(`Not a valid audit result: ${filePath}.`);
  }

  const parsed = auditResultSchema.safeParse(data);
  if (!parsed.success) {
    throw new ResultFileError(`Not a valid audit result: ${filePath}.`);
  }
  return parsed.data;
}
