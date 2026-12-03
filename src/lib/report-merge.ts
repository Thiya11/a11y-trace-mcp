// Merges saved AuditResults into one report: dedupe by id, sort by severity, renumber.
import type { AuditResult, Issue, IssueDraft, Summary } from '../types.js';
import { sortAndNumber, summarize } from './report.js';

export type ReportSource = {
  url: string;
  auditedAt: string;
  axeVersion: string;
  resultFile: string;
};

/** Everything the Excel and Markdown writers need. */
export type MergedReport = {
  title: string;
  generatedAt: string;
  sources: ReportSource[];
  summary: Summary;
  issues: Issue[];
  notes: string[];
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

export function mergeResults(
  results: readonly AuditResult[],
  options: { generatedAt: string; title?: string },
): MergedReport {
  // Position: first time an id appears, in the order the files were given.
  const order: string[] = [];
  // Content: the copy from the newest result wins (latest screenshot and source mapping).
  const newest = new Map<string, { issue: Issue; time: number }>();

  for (const result of results) {
    const time = timeOf(result);
    for (const issue of result.issues) {
      const seen = newest.get(issue.id);
      if (!seen) order.push(issue.id);
      if (!seen || time >= seen.time) newest.set(issue.id, { issue, time });
    }
  }

  const drafts: IssueDraft[] = order.map((id) => {
    const { issue } = newest.get(id) as { issue: Issue };
    const { sNo, ...draft } = issue; // sNo is renumbered below
    return { ...draft, wcag: [...draft.wcag] };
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
  };
}
