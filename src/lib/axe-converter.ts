// Converts raw axe-core results into Issue drafts (not yet sorted or numbered).
import type { AxeResults, ImpactValue, UnlabelledFrameSelector } from 'axe-core';
import type { IssueDraft, Severity } from '../types.js';

export const ELEMENT_CODE_MAX = 300;
const ELLIPSIS = '…';
const SELECTOR_JOIN = ' >>> ';
const FALLBACK_SEVERITY: Severity = 'minor';

// Success-criterion tags look like wcag111 / wcag143 / wcag2411.
// Level tags (wcag2a, wcag21aa, wcag22aa…) contain letters and never match.
const WCAG_CRITERION_TAG = /^wcag(\d)(\d)(\d{1,2})$/;

/** `["wcag2a", "wcag143", "wcag2411"]` -> `["1.4.3", "2.4.11"]`, in tag order, no duplicates. */
export function parseWcagTags(tags: readonly string[]): string[] {
  const criteria: string[] = [];
  for (const tag of tags) {
    const match = WCAG_CRITERION_TAG.exec(tag);
    if (!match) continue;
    const criterion = `${match[1]}.${match[2]}.${match[3]}`;
    if (!criteria.includes(criterion)) criteria.push(criterion);
  }
  return criteria;
}

/**
 * axe targets are a list (one entry per iframe level); each entry is a selector
 * or a list of selectors through shadow roots. All levels are joined with ` >>> `.
 */
export function formatSelector(target: UnlabelledFrameSelector): string {
  return target
    .map((part) => (typeof part === 'string' ? part : part.join(SELECTOR_JOIN)))
    .join(SELECTOR_JOIN);
}

/** Keep at most 300 chars; when cut, the result is 299 chars + `…`. */
export function truncateElementCode(html: string, max = ELEMENT_CODE_MAX): string {
  if (html.length <= max) return html;
  let end = max - ELLIPSIS.length;
  // Don't leave half of a surrogate pair (e.g. an emoji) before the ellipsis.
  const last = html.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return html.slice(0, end) + ELLIPSIS;
}

// Matches ` id=` inside the opening tag only; `data-id` / `aria-labelledby` have no
// whitespace right before `id`, so they don't match.
const ID_ATTRIBUTE = /\sid\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i;

/** The element's own `id` attribute from its outer HTML, or null if missing/empty. */
export function extractElementId(html: string): string | null {
  const tagEnd = html.indexOf('>');
  const openingTag = tagEnd === -1 ? html : html.slice(0, tagEnd);
  const match = ID_ATTRIBUTE.exec(openingTag);
  const id = match?.[1] ?? match?.[2] ?? match?.[3] ?? '';
  return id === '' ? null : id;
}

/** Drop axe's `?application=axeAPI` (and any other query/hash) from the help URL. */
export function cleanHelpUrl(url: string): string {
  const cut = url.search(/[?#]/);
  return cut === -1 ? url : url.slice(0, cut);
}

function toSeverity(...impacts: (ImpactValue | undefined)[]): Severity | null {
  for (const impact of impacts) {
    if (impact) return impact;
  }
  return null;
}

export type ConvertedAxeResults = {
  issues: IssueDraft[];
  notes: string[];
};

/** One draft issue per element in each axe violation. Passes/incomplete/inapplicable are ignored. */
export function axeResultsToIssues(results: AxeResults): ConvertedAxeResults {
  const issues: IssueDraft[] = [];
  const rulesWithoutImpact: string[] = [];

  for (const violation of results.violations) {
    const wcag = parseWcagTags(violation.tags);
    const referenceUrl = cleanHelpUrl(violation.helpUrl);

    for (const node of violation.nodes) {
      let severity = toSeverity(node.impact, violation.impact);
      if (severity === null) {
        severity = FALLBACK_SEVERITY;
        if (!rulesWithoutImpact.includes(violation.id)) rulesWithoutImpact.push(violation.id);
      }
      const selector = formatSelector(node.target);

      issues.push({
        id: `${violation.id}::${selector}`,
        severity,
        rule: violation.id,
        wcag: [...wcag],
        issue: violation.help,
        solution: node.failureSummary ?? violation.description,
        referenceUrl,
        elementId: extractElementId(node.html),
        selector,
        elementCode: truncateElementCode(node.html),
        screenshot: null,
        sourceFile: null,
        sourceConfidence: null,
        foundBy: 'axe',
      });
    }
  }

  const notes = rulesWithoutImpact.map(
    (rule) => `axe gave no impact for rule "${rule}"; reported as ${FALLBACK_SEVERITY}.`,
  );
  return { issues, notes };
}
