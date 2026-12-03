// Merges saved AuditResults into one report: dedupe by page + id, sort by severity, renumber.
import type { AuditResult, Issue, IssueDraft, Summary } from '../types.js';
import { sortAndNumber, summarize } from './report.js';

/** An issue in a merged report, plus the page (the result's `url`) it was found on. */
export type ReportIssue = Issue & { page: string };

export type ReportSource = {
  url: string;
  auditedAt: string;
  axeVersion: string;
  resultFile: string;
};

/** A keyboard_audit focus path for one page. */
export type ReportFocusPath = { page: string; auditedAt: string; steps: string[] };

/** Everything the Excel and Markdown writers need. */
export type MergedReport = {
  title: string;
  generatedAt: string;
  sources: ReportSource[];
  summary: Summary;
  issues: ReportIssue[];
  notes: string[];
  /** Newest keyboard focus path per page, in the order pages first appear. Empty without keyboard results. */
  focusPaths: ReportFocusPath[];
};

/** SPEC default title = the audited URL; with several, the first URL plus `(+N more)`. */
export function defaultReportTitle(urls: readonly string[]): string {
  const unique = [...new Set(urls)];
  const [first = 'Accessibility report'] = unique;
  return unique.length > 1 ? `${first} (+${unique.length - 1} more)` : first;
}

const timeOf = (result: AuditResult): number => {
  const time = Date.parse(result.auditedAt);
  return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
};

function newestFocusPaths(results: readonly AuditResult[]): ReportFocusPath[] {
  const byPage = new Map<string, { path: ReportFocusPath; time: number }>();
  for (const result of results) {
    if (!result.focusPath) continue;
    const time = timeOf(result);
    const seen = byPage.get(result.url);
    if (!seen || time >= seen.time) {
      byPage.set(result.url, {
        time,
        path: { page: result.url, auditedAt: result.auditedAt, steps: [...result.focusPath] },
      });
    }
  }
  return [...byPage.values()].map(({ path }) => path);
}

export function mergeResults(
  results: readonly AuditResult[],
  options: { generatedAt: string; title?: string },
): MergedReport {
  // The same issue on the same page is a duplicate (e.g. audit + keyboard_audit, or a re-run).
  // The same rule + selector on different pages is not: ids have no URL in them.
  const keyOf = (page: string, id: string): string => JSON.stringify([page, id]);

  // Position: first time a key appears, in the order the files were given.
  const order: string[] = [];
  // Content: the copy from the newest result wins (latest screenshot and source mapping).
  const newest = new Map<string, { issue: Issue; page: string; time: number }>();

  for (const result of results) {
    const time = timeOf(result);
    for (const issue of result.issues) {
      const key = keyOf(result.url, issue.id);
      const seen = newest.get(key);
      if (!seen) order.push(key);
      if (!seen || time >= seen.time) newest.set(key, { issue, page: result.url, time });
    }
  }

  const drafts: (IssueDraft & { page: string })[] = order.map((key) => {
    const { issue, page } = newest.get(key) as { issue: Issue; page: string };
    const { sNo, ...draft } = issue; // sNo is renumbered below
    return { ...draft, wcag: [...draft.wcag], page };
  });
  const issues = sortAndNumber(drafts);

  return {
    title: options.title ?? defaultReportTitle(results.map((r) => r.url)),
    generatedAt: options.generatedAt,
    sources: results.map(({ url, auditedAt, axeVersion, resultFile }) => ({
      url,
      auditedAt,
      axeVersion,
      resultFile,
    })),
    summary: summarize(issues),
    issues,
    notes: [...new Set(results.flatMap((r) => r.notes))],
    focusPaths: newestFocusPaths(results),
  };
}
