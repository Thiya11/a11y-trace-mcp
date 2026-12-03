// Shared types — the single source of truth for the output format (SPEC.md section 3).
// Do not redefine these anywhere else.

export type Severity = 'critical' | 'serious' | 'moderate' | 'minor';

export type SourceConfidence = 'high' | 'medium' | 'low';

export type FoundBy = 'axe' | 'keyboard';

export type Issue = {
  /** Row number in this report (1, 2, 3…). */
  sNo: number;
  /** Stable id = rule + "::" + selector; same issue keeps same id across runs. */
  id: string;
  severity: Severity;
  /** Rule id, e.g. `button-name` or `keyboard-trap`. */
  rule: string;
  /** WCAG criteria, e.g. `["4.1.2"]`; empty if none. */
  wcag: string[];
  /** What is wrong, in plain words. */
  issue: string;
  /** How to fix it. */
  solution: string;
  /** Detailed doc about the error and fix. */
  referenceUrl: string;
  /** Element's `id` attribute, null if none. */
  elementId: string | null;
  /** CSS selector to locate the element. */
  selector: string;
  /** Element HTML, max 300 chars, `…` if cut. */
  elementCode: string;
  /** Path to PNG of the element; null if hidden or not visible. */
  screenshot: string | null;
  /** e.g. `src/app/login/login.component.html:18`; null until mapped. */
  sourceFile: string | null;
  /** How sure the source mapping is; null until mapped. */
  sourceConfidence: SourceConfidence | null;
  foundBy: FoundBy;
};

/** An issue before it has been sorted and numbered. */
export type IssueDraft = Omit<Issue, 'sNo'>;

export type Summary = {
  critical: number;
  serious: number;
  moderate: number;
  minor: number;
  total: number;
};

export type AuditResult = {
  /** Page audited, the file path, or `"inline-html"`. */
  url: string;
  /** ISO timestamp. */
  auditedAt: string;
  /** axe-core version used. */
  axeVersion: string;
  summary: Summary;
  /** Sorted by severity, then sNo. */
  issues: Issue[];
  /** Where this result was saved, e.g. `a11y-reports/results/20261201-1722.json`. */
  resultFile: string;
  /** Only from `keyboard_audit` — selectors in the order they got focus. */
  focusPath?: string[];
  /** Warnings/info; empty if none. */
  notes: string[];
};

/** What `export_report` returns (SPEC section 4). */
export type ExportReportResult = {
  /** Report files written, relative to the project, e.g. `a11y-reports/report-20261201-1722.xlsx`. */
  files: string[];
  /** Issues in the report after removing duplicates. */
  totalIssues: number;
};
