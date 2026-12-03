// The audit flow (SPEC section 4, "audit"): load page -> axe -> issues -> screenshots -> save.
import { pathToFileURL } from 'node:url';
import type { AuditResult } from '../types.js';
import { axeResultsToIssues } from './axe-converter.js';
import { runAxe } from './axe-runner.js';
import {
  launchChromium,
  loadPage,
  withBrowser,
  type LaunchBrowser,
  type PageSource,
} from './browser.js';
import { UserFacingError } from './errors.js';
import { resolveProjectFile, toForwardSlashes } from './project-path.js';
import { buildAuditResult } from './report.js';
import { allocateRun, formatLocalIsoTimestamp, saveAuditResult } from './result-file.js';
import { captureIssueScreenshots } from './screenshots.js';

export const INLINE_HTML_LABEL = 'inline-html';
export const INLINE_HTML_NOTE =
  'Audited inline HTML: relative CSS/images may not load, so contrast results can be wrong. Use filePath or url for styled pages.';

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'file:']);

/** Exactly one source — enforced by the tool's zod schema, and by this type for lib callers. */
export type AuditSource = { url: string } | { filePath: string } | { html: string };

export type AuditOptions = {
  source: AuditSource;
  tags: readonly string[];
  screenshots: boolean;
  waitFor?: string;
  timeoutMs: number;
};

export type AuditDeps = {
  /** Project root: files are read from and reports written to here. */
  projectDir: string;
  launchBrowser?: LaunchBrowser;
  now?: () => Date;
};

export type ResolvedSource = PageSource & { label: string };

/** Returns the error message for a URL we won't audit, or null if it's fine. */
export function checkAuditUrl(url: string): string | null {
  let protocol: string;
  try {
    protocol = new URL(url).protocol;
  } catch {
    protocol = '';
  }
  return ALLOWED_PROTOCOLS.has(protocol)
    ? null
    : `Invalid URL: ${url}. Use http(s):// or a file path.`;
}

/** Turns the tool's url / filePath / html into something the browser can load, plus the result label. */
export async function resolvePageSource(
  source: AuditSource,
  projectDir: string,
): Promise<ResolvedSource> {
  if ('url' in source) {
    const problem = checkAuditUrl(source.url);
    if (problem) throw new UserFacingError(problem);
    return { kind: 'url', url: source.url, label: source.url };
  }
  if ('filePath' in source) {
    const file = await resolveProjectFile(source.filePath, projectDir);
    if (!file) {
      throw new UserFacingError(
        `File not found: ${source.filePath}. Use a path inside the project.`,
      );
    }
    return {
      kind: 'url',
      url: pathToFileURL(file).href,
      label: toForwardSlashes(source.filePath),
    };
  }
  return { kind: 'html', html: source.html, label: INLINE_HTML_LABEL };
}

export async function runAudit(options: AuditOptions, deps: AuditDeps): Promise<AuditResult> {
  const { projectDir, launchBrowser = launchChromium, now = () => new Date() } = deps;
  const startedAt = now();
  // Validate before starting a browser, so bad input fails fast.
  const source = await resolvePageSource(options.source, projectDir);

  return withBrowser(launchBrowser, async (browser) => {
    const page = await browser.newPage();
    await loadPage(page, source, source.label, {
      timeoutMs: options.timeoutMs,
      ...(options.waitFor !== undefined && { waitFor: options.waitFor }),
    });

    const raw = await runAxe(page, options.tags);
    const { issues: drafts, notes } = axeResultsToIssues(raw);
    if (source.kind === 'html') notes.push(INLINE_HTML_NOTE);

    const run = await allocateRun(projectDir, startedAt);
    let result = buildAuditResult({
      url: source.label,
      auditedAt: formatLocalIsoTimestamp(startedAt),
      axeVersion: raw.testEngine.version,
      resultFile: run.resultFile,
      drafts,
      notes,
    });
    if (options.screenshots) {
      result = {
        ...result,
        issues: await captureIssueScreenshots(page, result.issues, projectDir, run.screenshotDir),
      };
    }

    await saveAuditResult(projectDir, result);
    return result;
  });
}
