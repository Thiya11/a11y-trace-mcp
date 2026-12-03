// Markdown report (SPEC section 4, export_report). Lives in a11y-reports/, so image links are
// relative to that folder.
import type { MergedReport, ReportIssue } from './report-merge.js';
import { SEVERITY_ORDER } from './report.js';

const REPORTS_PREFIX = 'a11y-reports/';

/** Plain text: HTML-escape (so `<html>` stays visible) and backslash-escape Markdown syntax. */
export function escapeMarkdown(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replace(/([\\`*_[\]#|~])/g, '\\$1');
}

const longestRun = (text: string, char: string): number =>
  Math.max(0, ...(text.match(new RegExp(`\\${char}+`, 'g')) ?? []).map((run) => run.length));

/** Inline code that survives backticks inside the text. */
export function inlineCode(text: string): string {
  const fence = '`'.repeat(longestRun(text, '`') + 1);
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
  return `${fence}${pad}${text}${pad}${fence}`;
}

/** Fenced code block, with a longer fence when the code contains ```. */
export function codeBlock(code: string, language = ''): string {
  const fence = '`'.repeat(Math.max(3, longestRun(code, '`') + 1));
  return `${fence}${language}\n${code}\n${fence}`;
}

const isWebLink = (url: string): boolean => /^https?:\/\//i.test(url);

function link(url: string): string {
  return isWebLink(url)
    ? `[${escapeMarkdown(url)}](<${url.replaceAll('>', '%3E')}>)`
    : escapeMarkdown(url);
}

/**
 * axe failure summaries look like "Fix any of the following:\n  item\n  item".
 * Unindented lines become paragraphs; indented lines become list items.
 */
function formatSolution(text: string): string {
  const blocks: string[] = [];
  let list: string[] = [];
  const flush = (): void => {
    if (list.length) blocks.push(list.join('\n'));
    list = [];
  };
  for (const line of text.split('\n')) {
    if (line.trim() === '') {
      flush();
    } else if (/^\s/.test(line)) {
      list.push(`- ${escapeMarkdown(line.trim())}`);
    } else {
      flush();
      blocks.push(escapeMarkdown(line.trim()));
    }
  }
  flush();
  return blocks.join('\n\n');
}

const capitalize = (word: string): string => (word[0]?.toUpperCase() ?? '') + word.slice(1);

function issueSection(issue: ReportIssue, hasScreenshot: boolean): string {
  const lines = [
    `### ${issue.sNo}. ${escapeMarkdown(issue.rule)} (${issue.severity})`,
    '',
    `- **Page:** ${inlineCode(issue.page)}`,
    `- **Severity:** ${issue.severity}`,
    `- **WCAG:** ${issue.wcag.length ? issue.wcag.join(', ') : 'none'}`,
    `- **Selector:** ${inlineCode(issue.selector)}`,
  ];
  if (issue.elementId !== null) lines.push(`- **Element ID:** ${inlineCode(issue.elementId)}`);
  lines.push(
    `- **Source file:** ${issue.sourceFile === null ? 'not mapped yet' : inlineCode(issue.sourceFile)}` +
      (issue.sourceConfidence === null ? '' : ` (${issue.sourceConfidence} confidence)`),
    `- **Found by:** ${issue.foundBy}`,
    `- **Reference:** ${link(issue.referenceUrl)}`,
    '',
    `**Issue:** ${escapeMarkdown(issue.issue)}`,
    '',
    '**Solution:**',
    '',
    formatSolution(issue.solution),
    '',
    '**Element code:**',
    '',
    codeBlock(issue.elementCode, 'html'),
  );
  if (issue.screenshot !== null) {
    lines.push('');
    lines.push(
      hasScreenshot
        ? `![Screenshot of issue ${issue.sNo}](${issue.screenshot.slice(REPORTS_PREFIX.length)})`
        : '_Screenshot not found._',
    );
  }
  return lines.join('\n');
}

/**
 * `availableScreenshots` holds the sNo of every issue whose screenshot file was found
 * inside a11y-reports/screenshots/; others are shown as "Screenshot not found".
 */
export function renderMarkdownReport(
  report: MergedReport,
  availableScreenshots: ReadonlySet<number>,
): string {
  const out: string[] = [
    `# Accessibility report: ${escapeMarkdown(report.title)}`,
    '',
    `Generated: ${report.generatedAt}`,
    '',
    '## Summary',
    '',
    '| Severity | Count |',
    '| --- | ---: |',
    ...SEVERITY_ORDER.map((s) => `| ${capitalize(s)} | ${report.summary[s]} |`),
    `| **Total** | **${report.summary.total}** |`,
    '',
    '## Sources',
    '',
    ...report.sources.map(
      (s) =>
        `- ${inlineCode(s.url)}, audited ${s.auditedAt} with axe-core ${escapeMarkdown(s.axeVersion)} (${inlineCode(s.resultFile)})`,
    ),
    '',
    '## Notes',
    '',
    ...(report.notes.length ? report.notes.map((n) => `- ${escapeMarkdown(n)}`) : ['None.']),
    '',
    '## Issues',
    '',
  ];
  if (report.issues.length === 0) out.push('No issues found.', '');
  for (const issue of report.issues) {
    out.push(issueSection(issue, availableScreenshots.has(issue.sNo)), '');
  }
  if (report.focusPaths.length > 0) {
    out.push('## Focus order', '');
    for (const path of report.focusPaths) {
      out.push(`**Page:** ${inlineCode(path.page)} (audited ${path.auditedAt})`, '');
      path.steps.forEach((selector, index) => out.push(`${index + 1}. ${inlineCode(selector)}`));
      out.push('');
    }
  }
  return out.join('\n');
}
