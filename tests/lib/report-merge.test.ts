import { describe, expect, it } from 'vitest';
import type { AuditResult, Issue, Severity } from '../../src/types.js';
import { defaultReportTitle, mergeResults } from '../../src/lib/report-merge.js';

function issue(id: string, severity: Severity, extra: Partial<Issue> = {}): Issue {
  return {
    sNo: 1,
    id,
    severity,
    rule: id.split('::')[0] ?? id,
    wcag: [],
    issue: 'x',
    solution: 'y',
    referenceUrl: 'https://example.com',
    elementId: null,
    selector: id.split('::')[1] ?? id,
    elementCode: '<div></div>',
    screenshot: null,
    sourceFile: null,
    sourceConfidence: null,
    foundBy: 'axe',
    ...extra,
  };
}

function result(
  url: string,
  auditedAt: string,
  issues: Issue[],
  extra: Partial<AuditResult> = {},
): AuditResult {
  return {
    url,
    auditedAt,
    axeVersion: '4.14.1',
    summary: { critical: 0, serious: 0, moderate: 0, minor: 0, total: 0 },
    issues,
    resultFile: `a11y-reports/results/${auditedAt.slice(0, 10)}.json`,
    notes: [],
    ...extra,
  };
}

const GENERATED = '2026-12-03T10:00:00+09:00';

describe('defaultReportTitle', () => {
  it('uses the URL when there is one', () => {
    expect(defaultReportTitle(['http://localhost:4200/login'])).toBe('http://localhost:4200/login');
  });

  it('uses the first URL plus a count for several', () => {
    expect(defaultReportTitle(['http://a', 'http://b', 'http://c'])).toBe('http://a (+2 more)');
  });

  it('counts each URL only once', () => {
    expect(defaultReportTitle(['http://a', 'http://a'])).toBe('http://a');
  });
});

describe('mergeResults', () => {
  it('merges issues from all results, sorts by severity and renumbers from 1', () => {
    const a = result('http://a', '2026-12-01T09:00:00+09:00', [
      issue('label::#x', 'critical', { sNo: 1 }),
      issue('region::main', 'moderate', { sNo: 2 }),
    ]);
    const b = result('http://b', '2026-12-02T09:00:00+09:00', [
      issue('keyboard-trap::#modal', 'critical', { sNo: 1, foundBy: 'keyboard' }),
      issue('color-contrast::p', 'serious', { sNo: 2 }),
    ]);
    const report = mergeResults([a, b], { generatedAt: GENERATED });
    expect(report.issues.map((i) => [i.sNo, i.id])).toEqual([
      [1, 'label::#x'],
      [2, 'keyboard-trap::#modal'],
      [3, 'color-contrast::p'],
      [4, 'region::main'],
    ]);
    expect(report.summary).toEqual({ critical: 2, serious: 1, moderate: 1, minor: 0, total: 4 });
  });

  it('removes duplicates by id, keeping the copy from the newest result', () => {
    const older = result('http://a', '2026-12-01T09:00:00+09:00', [
      issue('label::#x', 'critical', { screenshot: 'a11y-reports/screenshots/old/1.png' }),
    ]);
    const newer = result('http://a', '2026-12-02T09:00:00+09:00', [
      issue('label::#x', 'critical', {
        screenshot: 'a11y-reports/screenshots/new/1.png',
        sourceFile: 'src/app/a.html:3',
        sourceConfidence: 'high',
      }),
    ]);
    // Order of the input list must not matter for which copy wins.
    for (const input of [
      [older, newer],
      [newer, older],
    ]) {
      const report = mergeResults(input, { generatedAt: GENERATED });
      expect(report.issues).toHaveLength(1);
      expect(report.issues[0]?.screenshot).toBe('a11y-reports/screenshots/new/1.png');
      expect(report.issues[0]?.sourceFile).toBe('src/app/a.html:3');
    }
  });

  it('keeps the same issue on different pages as separate rows', () => {
    const login = result('http://app/login', '2026-12-01T09:00:00+09:00', [
      issue('image-alt::img', 'critical'),
    ]);
    const signup = result('http://app/signup', '2026-12-02T09:00:00+09:00', [
      issue('image-alt::img', 'critical'),
    ]);
    const report = mergeResults([login, signup], { generatedAt: GENERATED });
    expect(report.issues.map((i) => [i.sNo, i.page, i.id])).toEqual([
      [1, 'http://app/login', 'image-alt::img'],
      [2, 'http://app/signup', 'image-alt::img'],
    ]);
    expect(report.summary.total).toBe(2);
  });

  it('merges an audit and a keyboard audit of the same page', () => {
    const axe = result('http://app/login', '2026-12-01T09:00:00+09:00', [
      issue('button-name::#go', 'critical'),
    ]);
    const keyboard = result('http://app/login', '2026-12-01T09:05:00+09:00', [
      issue('keyboard-trap::#modal', 'critical', { foundBy: 'keyboard' }),
      issue('button-name::#go', 'critical'),
    ]);
    const report = mergeResults([axe, keyboard], { generatedAt: GENERATED });
    expect(report.issues.map((i) => i.id)).toEqual(['button-name::#go', 'keyboard-trap::#modal']);
    expect(report.issues.every((i) => i.page === 'http://app/login')).toBe(true);
  });

  it('keeps the input order within the same severity', () => {
    const a = result('http://a', '2026-12-01T09:00:00+09:00', [
      issue('r::#1', 'serious'),
      issue('r::#2', 'serious'),
    ]);
    const b = result('http://b', '2026-12-01T09:00:00+09:00', [issue('r::#3', 'serious')]);
    const report = mergeResults([a, b], { generatedAt: GENERATED });
    expect(report.issues.map((i) => i.id)).toEqual(['r::#1', 'r::#2', 'r::#3']);
  });

  it('lists every source and merges notes without repeats', () => {
    const a = result('http://a', '2026-12-01T09:00:00+09:00', [], {
      notes: ['one', 'two'],
      resultFile: 'a11y-reports/results/a.json',
    });
    const b = result('http://b', '2026-12-02T09:00:00+09:00', [], {
      notes: ['two', 'three'],
      axeVersion: '4.15.0',
      resultFile: 'a11y-reports/results/b.json',
    });
    const report = mergeResults([a, b], { generatedAt: GENERATED });
    expect(report.sources).toEqual([
      {
        url: 'http://a',
        auditedAt: '2026-12-01T09:00:00+09:00',
        axeVersion: '4.14.1',
        resultFile: 'a11y-reports/results/a.json',
      },
      {
        url: 'http://b',
        auditedAt: '2026-12-02T09:00:00+09:00',
        axeVersion: '4.15.0',
        resultFile: 'a11y-reports/results/b.json',
      },
    ]);
    expect(report.notes).toEqual(['one', 'two', 'three']);
  });

  it('uses the given title, or the default from the URLs', () => {
    const a = result('http://a', '2026-12-01T09:00:00+09:00', []);
    expect(mergeResults([a], { generatedAt: GENERATED }).title).toBe('http://a');
    expect(mergeResults([a], { generatedAt: GENERATED, title: 'Client X' }).title).toBe('Client X');
    expect(mergeResults([a], { generatedAt: GENERATED }).generatedAt).toBe(GENERATED);
  });

  it('has no focus paths without a keyboard result', () => {
    const a = result('http://a', '2026-12-01T09:00:00+09:00', []);
    expect(mergeResults([a], { generatedAt: GENERATED }).focusPaths).toEqual([]);
  });

  it('keeps the newest focus path per page', () => {
    const olderKeyboard = result('http://a', '2026-12-01T09:00:00+09:00', [], {
      focusPath: ['#old'],
    });
    const newerKeyboard = result('http://a', '2026-12-02T09:00:00+09:00', [], {
      focusPath: ['#x', '#y'],
    });
    const otherPage = result('http://b', '2026-12-01T09:00:00+09:00', [], {
      focusPath: ['#b1'],
    });
    const axeOnly = result('http://c', '2026-12-03T09:00:00+09:00', []);
    const report = mergeResults([newerKeyboard, axeOnly, olderKeyboard, otherPage], {
      generatedAt: GENERATED,
    });
    expect(report.focusPaths).toEqual([
      { page: 'http://a', auditedAt: '2026-12-02T09:00:00+09:00', steps: ['#x', '#y'] },
      { page: 'http://b', auditedAt: '2026-12-01T09:00:00+09:00', steps: ['#b1'] },
    ]);
  });

  it('does not change the input results', () => {
    const a = result('http://a', '2026-12-01T09:00:00+09:00', [
      issue('r::#2', 'minor', { sNo: 1 }),
      issue('r::#1', 'critical', { sNo: 2 }),
    ]);
    const before = structuredClone(a);
    mergeResults([a], { generatedAt: GENERATED });
    expect(a).toEqual(before);
  });
});
