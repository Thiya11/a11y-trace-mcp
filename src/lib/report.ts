// Formats issues into the shared output shape: sort, number, count, wrap in AuditResult.
import type { AuditResult, Issue, IssueDraft, Severity, Summary } from '../types.js';

/** Most severe first. */
export const SEVERITY_ORDER: readonly Severity[] = ['critical', 'serious', 'moderate', 'minor'];

const rank = (severity: Severity): number => SEVERITY_ORDER.indexOf(severity);

/**
 * Sort by severity (critical first), keeping the original order within a severity,
 * then number 1, 2, 3… Does not change the input. Extra fields on the drafts are kept.
 */
export function sortAndNumber<T extends IssueDraft>(
  drafts: readonly T[],
): (T & Pick<Issue, 'sNo'>)[] {
  // Array.prototype.toSorted is stable, so equal severities keep their order.
  return drafts
    .toSorted((a, b) => rank(a.severity) - rank(b.severity))
    .map((draft, index) => ({ sNo: index + 1, ...draft }));
}

export function summarize(issues: readonly Pick<Issue, 'severity'>[]): Summary {
  const summary: Summary = { critical: 0, serious: 0, moderate: 0, minor: 0, total: 0 };
  for (const { severity } of issues) {
    summary[severity] += 1;
    summary.total += 1;
  }
  return summary;
}

export type BuildAuditResultInput = {
  url: string;
  auditedAt: string;
  axeVersion: string;
  resultFile: string;
  drafts: readonly IssueDraft[];
  notes: readonly string[];
  focusPath?: readonly string[];
};

export function buildAuditResult(input: BuildAuditResultInput): AuditResult {
  const issues = sortAndNumber(input.drafts);
  const result: AuditResult = {
    url: input.url,
    auditedAt: input.auditedAt,
    axeVersion: input.axeVersion,
    summary: summarize(issues),
    issues,
    resultFile: input.resultFile,
    notes: [...input.notes],
  };
  if (input.focusPath) result.focusPath = [...input.focusPath];
  return result;
}
