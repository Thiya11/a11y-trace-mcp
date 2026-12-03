import { describe, expect, it } from 'vitest';
import type { AxeResults, NodeResult, Result } from 'axe-core';
import {
  axeResultsToIssues,
  cleanHelpUrl,
  extractElementId,
  formatSelector,
  parseWcagTags,
  truncateElementCode,
} from '../../src/lib/axe-converter.js';

function node(overrides: Partial<NodeResult> = {}): NodeResult {
  return {
    html: '<button class="x"></button>',
    impact: 'critical',
    target: ['.x'],
    any: [],
    all: [],
    none: [],
    failureSummary: 'Fix any of the following:\n  Add text',
    ...overrides,
  };
}

function violation(overrides: Partial<Result> = {}): Result {
  return {
    id: 'button-name',
    impact: 'critical',
    tags: ['wcag2a', 'wcag412'],
    description: 'Ensure buttons have discernible text',
    help: 'Buttons must have discernible text',
    helpUrl: 'https://dequeuniversity.com/rules/axe/4.14/button-name?application=axeAPI',
    nodes: [node()],
    ...overrides,
  };
}

function results(violations: Result[]): AxeResults {
  return {
    toolOptions: {},
    passes: [],
    violations,
    incomplete: [],
    inapplicable: [],
    testEngine: { name: 'axe-core', version: '4.14.1' },
    testRunner: { name: 'axe' },
    testEnvironment: { userAgent: 'test', windowWidth: 1280, windowHeight: 720 },
    timestamp: '2026-12-03T00:00:00.000Z',
    url: 'about:blank',
  };
}

describe('parseWcagTags', () => {
  it('turns success-criterion tags into dotted numbers', () => {
    expect(parseWcagTags(['wcag111', 'wcag143', 'wcag412'])).toEqual(['1.1.1', '1.4.3', '4.1.2']);
  });

  it('handles two-digit criteria', () => {
    expect(parseWcagTags(['wcag2411', 'wcag1410'])).toEqual(['2.4.11', '1.4.10']);
  });

  it('ignores level tags and non-wcag tags', () => {
    expect(
      parseWcagTags([
        'wcag2a',
        'wcag2aa',
        'wcag21aa',
        'wcag22aa',
        'cat.color',
        'section508',
        'ACT',
      ]),
    ).toEqual([]);
  });

  it('keeps tag order and removes duplicates', () => {
    expect(parseWcagTags(['wcag244', 'wcag412', 'wcag244'])).toEqual(['2.4.4', '4.1.2']);
  });
});

describe('formatSelector', () => {
  it('returns a plain selector unchanged', () => {
    expect(formatSelector(['form > button.icon-btn'])).toBe('form > button.icon-btn');
  });

  it('joins iframe selectors with >>>', () => {
    expect(formatSelector(['iframe#pay', 'button.submit'])).toBe('iframe#pay >>> button.submit');
  });

  it('joins shadow DOM selectors with >>>', () => {
    expect(formatSelector([['my-widget', 'button']])).toBe('my-widget >>> button');
  });

  it('handles shadow DOM inside an iframe', () => {
    expect(formatSelector(['iframe', ['x-card', 'img']])).toBe('iframe >>> x-card >>> img');
  });
});

describe('truncateElementCode', () => {
  it('keeps code of exactly 300 chars unchanged', () => {
    const code = 'a'.repeat(300);
    expect(truncateElementCode(code)).toBe(code);
  });

  it('cuts longer code to 300 chars including the ellipsis', () => {
    const cut = truncateElementCode('a'.repeat(301));
    expect(cut).toHaveLength(300);
    expect(cut).toBe('a'.repeat(299) + '…');
  });

  it('never splits a surrogate pair', () => {
    // 298 ASCII chars + an emoji (2 UTF-16 units) straddling the cut point.
    const cut = truncateElementCode('a'.repeat(298) + '😀' + 'b'.repeat(10));
    expect(cut).toBe('a'.repeat(298) + '…');
  });
});

describe('extractElementId', () => {
  it('reads a double-quoted id', () => {
    expect(extractElementId('<input type="text" id="username">')).toBe('username');
  });

  it('reads a single-quoted id', () => {
    expect(extractElementId("<p id='hint' class='x'>Hi</p>")).toBe('hint');
  });

  it('reads an unquoted id', () => {
    expect(extractElementId('<div id=main>')).toBe('main');
  });

  it('returns null when there is no id', () => {
    expect(extractElementId('<button class="icon-btn"></button>')).toBeNull();
  });

  it('ignores data-id, aria-labelledby and ids on child elements', () => {
    expect(
      extractElementId('<div data-id="a" aria-labelledby="b"><span id="child"></span></div>'),
    ).toBeNull();
  });

  it('returns null for an empty id', () => {
    expect(extractElementId('<div id="">')).toBeNull();
  });
});

describe('cleanHelpUrl', () => {
  it('removes the axe query string', () => {
    expect(
      cleanHelpUrl('https://dequeuniversity.com/rules/axe/4.14/label?application=axeAPI'),
    ).toBe('https://dequeuniversity.com/rules/axe/4.14/label');
  });

  it('leaves a URL without a query unchanged', () => {
    expect(cleanHelpUrl('https://example.com/doc')).toBe('https://example.com/doc');
  });
});

describe('axeResultsToIssues', () => {
  it('makes one draft issue per failing element', () => {
    const { issues, notes } = axeResultsToIssues(
      results([violation({ nodes: [node({ target: ['.a'] }), node({ target: ['.b'] })] })]),
    );
    expect(issues.map((i) => i.id)).toEqual(['button-name::.a', 'button-name::.b']);
    expect(notes).toEqual([]);
  });

  it('maps every field', () => {
    const { issues } = axeResultsToIssues(
      results([
        violation({
          nodes: [node({ html: '<button id="go" class="x"></button>', target: ['#go'] })],
        }),
      ]),
    );
    expect(issues[0]).toEqual({
      id: 'button-name::#go',
      severity: 'critical',
      rule: 'button-name',
      wcag: ['4.1.2'],
      issue: 'Buttons must have discernible text',
      solution: 'Fix any of the following:\n  Add text',
      referenceUrl: 'https://dequeuniversity.com/rules/axe/4.14/button-name',
      elementId: 'go',
      selector: '#go',
      elementCode: '<button id="go" class="x"></button>',
      screenshot: null,
      sourceFile: null,
      sourceConfidence: null,
      foundBy: 'axe',
    });
  });

  it('prefers the element impact over the rule impact', () => {
    const { issues } = axeResultsToIssues(
      results([violation({ impact: 'critical', nodes: [node({ impact: 'serious' })] })]),
    );
    expect(issues[0]?.severity).toBe('serious');
  });

  it('falls back to the rule impact when the element has none', () => {
    const { issues } = axeResultsToIssues(
      results([violation({ impact: 'moderate', nodes: [node({ impact: null })] })]),
    );
    expect(issues[0]?.severity).toBe('moderate');
  });

  it('uses minor and adds one note per rule when axe gives no impact', () => {
    // One element with impact null, one with the impact key missing entirely.
    const missingImpact = node({ target: ['.b'] });
    delete missingImpact.impact;
    const { issues, notes } = axeResultsToIssues(
      results([
        violation({
          id: 'odd-rule',
          impact: null,
          nodes: [node({ impact: null, target: ['.a'] }), missingImpact],
        }),
      ]),
    );
    expect(issues.map((i) => i.severity)).toEqual(['minor', 'minor']);
    expect(notes).toEqual(['axe gave no impact for rule "odd-rule"; reported as minor.']);
  });

  it('falls back to the rule description when there is no failure summary', () => {
    const n = node();
    delete n.failureSummary;
    const { issues } = axeResultsToIssues(results([violation({ nodes: [n] })]));
    expect(issues[0]?.solution).toBe('Ensure buttons have discernible text');
  });

  it('ignores passes, incomplete and inapplicable results', () => {
    const r = results([]);
    r.passes = [violation({ id: 'passed' })];
    r.incomplete = [violation({ id: 'unsure' })];
    r.inapplicable = [violation({ id: 'n-a' })];
    expect(axeResultsToIssues(r).issues).toEqual([]);
  });

  it('gives the same ids for the same input', () => {
    const input = results([
      violation({ nodes: [node({ target: ['.a'] }), node({ target: ['iframe', ['x-y', 'b']] })] }),
    ]);
    const first = axeResultsToIssues(input).issues.map((i) => i.id);
    const second = axeResultsToIssues(structuredClone(input)).issues.map((i) => i.id);
    expect(second).toEqual(first);
  });
});
