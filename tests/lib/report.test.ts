import { describe, expect, it } from 'vitest';
import type { IssueDraft, Severity } from '../../src/types.js';
import { buildAuditResult, sortAndNumber, summarize } from '../../src/lib/report.js';

function draft(id: string, severity: Severity): IssueDraft {
  return {
    id,
    severity,
    rule: id,
    wcag: [],
    issue: 'x',
    solution: 'y',
    referenceUrl: 'https://example.com',
    elementId: null,
    selector: id,
    elementCode: '<div></div>',
    screenshot: null,
    sourceFile: null,
    sourceConfidence: null,
    foundBy: 'axe',
  };
}

describe('sortAndNumber', () => {
  it('sorts critical > serious > moderate > minor and numbers from 1', () => {
    const issues = sortAndNumber([
      draft('a', 'minor'),
      draft('b', 'critical'),
      draft('c', 'moderate'),
      draft('d', 'serious'),
    ]);
    expect(issues.map((i) => [i.sNo, i.id, i.severity])).toEqual([
      [1, 'b', 'critical'],
      [2, 'd', 'serious'],
      [3, 'c', 'moderate'],
      [4, 'a', 'minor'],
    ]);
  });

  it('keeps the original order within the same severity', () => {
    const issues = sortAndNumber([
      draft('s1', 'serious'),
      draft('c1', 'critical'),
      draft('s2', 'serious'),
      draft('c2', 'critical'),
    ]);
    expect(issues.map((i) => i.id)).toEqual(['c1', 'c2', 's1', 's2']);
  });

  it('does not change the input array', () => {
    const input = [draft('a', 'minor'), draft('b', 'critical')];
    sortAndNumber(input);
    expect(input.map((i) => i.id)).toEqual(['a', 'b']);
  });

  it('returns an empty list for no issues', () => {
    expect(sortAndNumber([])).toEqual([]);
  });
});

describe('summarize', () => {
  it('counts issues per severity and in total', () => {
    const issues = sortAndNumber([
      draft('a', 'critical'),
      draft('b', 'critical'),
      draft('c', 'serious'),
      draft('d', 'minor'),
    ]);
    expect(summarize(issues)).toEqual({ critical: 2, serious: 1, moderate: 0, minor: 1, total: 4 });
  });

  it('returns all zeros for no issues', () => {
    expect(summarize([])).toEqual({ critical: 0, serious: 0, moderate: 0, minor: 0, total: 0 });
  });
});

describe('buildAuditResult', () => {
  const base = {
    url: 'inline-html',
    auditedAt: '2026-12-03T09:00:00+09:00',
    axeVersion: '4.14.1',
    resultFile: 'a11y-reports/results/20261203-0900.json',
  };

  it('builds a sorted, numbered result with a summary', () => {
    const result = buildAuditResult({
      ...base,
      drafts: [draft('a', 'minor'), draft('b', 'critical')],
      notes: ['hello'],
    });
    expect(result).toEqual({
      ...base,
      summary: { critical: 1, serious: 0, moderate: 0, minor: 1, total: 2 },
      issues: [
        { sNo: 1, ...draft('b', 'critical') },
        { sNo: 2, ...draft('a', 'minor') },
      ],
      notes: ['hello'],
    });
  });

  it('leaves out focusPath unless one is given', () => {
    const result = buildAuditResult({ ...base, drafts: [], notes: [] });
    expect('focusPath' in result).toBe(false);
  });

  it('includes focusPath when given', () => {
    const result = buildAuditResult({ ...base, drafts: [], notes: [], focusPath: ['#a', '#b'] });
    expect(result.focusPath).toEqual(['#a', '#b']);
  });
});
