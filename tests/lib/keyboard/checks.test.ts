// The five keyboard checks on recorded Tab-walk data — no browser.
import { describe, expect, it } from 'vitest';
import type { IssueDraft } from '../../../src/types.js';
import {
  analyzeKeyboardWalk,
  BACKWARD_JUMP_PX,
  KEYBOARD_RULES,
} from '../../../src/lib/keyboard/checks.js';
import type {
  ClickableScan,
  FocusStep,
  KeyboardWalk,
} from '../../../src/lib/keyboard/walk-types.js';

let nextKey = 1;
function step(selector: string, overrides: Partial<FocusStep> = {}): FocusStep {
  return {
    key: nextKey++,
    selector,
    html: `<button id="${selector.slice(1)}">x</button>`,
    elementId: selector.startsWith('#') ? selector.slice(1) : null,
    tabIndex: null,
    box: { x: 10, y: 10 + nextKey * 40, width: 100, height: 30 },
    offscreen: false,
    zeroSize: false,
    covered: false,
    styleChanged: true,
    ...overrides,
  };
}

function walk(steps: FocusStep[], overrides: Partial<KeyboardWalk> = {}): KeyboardWalk {
  return {
    steps,
    outcome: 'complete',
    loopStart: null,
    tabPresses: steps.length + 2,
    ...overrides,
  };
}

const noClickables: ClickableScan = { clickables: [], capped: false };

function rules(issues: IssueDraft[]): string[] {
  return issues.map((i) => `${i.rule}::${i.selector}`);
}

describe('KEYBOARD_RULES', () => {
  it('uses the severities, WCAG criteria and links from the spec', () => {
    expect(KEYBOARD_RULES).toEqual({
      'keyboard-unreachable': {
        severity: 'critical',
        wcag: ['2.1.1'],
        referenceUrl: 'https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html',
      },
      'keyboard-trap': {
        severity: 'critical',
        wcag: ['2.1.2'],
        referenceUrl: 'https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap.html',
      },
      'focus-not-visible': {
        severity: 'serious',
        wcag: ['2.4.7'],
        referenceUrl: 'https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html',
      },
      'focus-order': {
        severity: 'moderate',
        wcag: ['2.4.3'],
        referenceUrl: 'https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html',
      },
      'focus-hidden': {
        severity: 'serious',
        wcag: ['2.4.11'],
        referenceUrl: 'https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html',
      },
    });
  });
});

describe('analyzeKeyboardWalk', () => {
  it('finds nothing on a clean walk', () => {
    const result = analyzeKeyboardWalk(walk([step('#a'), step('#b'), step('#c')]), noClickables);
    expect(result).toEqual({ issues: [], notes: [] });
  });

  it('fills every issue field for keyboard issues', () => {
    const { issues } = analyzeKeyboardWalk(
      walk([step('#a', { styleChanged: false, html: '<a id="a" href="#">A</a>' })]),
      noClickables,
    );
    expect(issues).toEqual([
      {
        id: 'focus-not-visible::#a',
        severity: 'serious',
        rule: 'focus-not-visible',
        wcag: ['2.4.7'],
        issue: 'No visible focus indicator: the element looks the same when it has keyboard focus.',
        solution:
          "Add a visible :focus-visible style (e.g. outline: 2px solid; outline-offset: 2px). Don't remove the outline without a replacement.",
        referenceUrl: 'https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html',
        elementId: 'a',
        selector: '#a',
        elementCode: '<a id="a" href="#">A</a>',
        screenshot: null,
        sourceFile: null,
        sourceConfidence: null,
        foundBy: 'keyboard',
      },
    ]);
  });

  describe('keyboard-unreachable', () => {
    const scan: ClickableScan = {
      clickables: [{ selector: '#card', html: '<div id="card">Open</div>', elementId: 'card' }],
      capped: false,
    };

    it('reports clickable elements that never got focus', () => {
      const { issues } = analyzeKeyboardWalk(walk([step('#a')]), scan);
      expect(rules(issues)).toEqual(['keyboard-unreachable::#card']);
      expect(issues[0]?.issue).toBe('Looks clickable but not keyboard-reachable — verify.');
      expect(issues[0]?.severity).toBe('critical');
    });

    it('notes when only part of the page was scanned', () => {
      const { notes } = analyzeKeyboardWalk(walk([step('#a')]), { clickables: [], capped: true });
      expect(notes).toEqual([
        'Checked only the first 3000 elements for clickable elements that cannot be reached by keyboard.',
      ]);
    });

    it('is skipped (with a note) when the Tab walk did not finish', () => {
      const { issues, notes } = analyzeKeyboardWalk(
        walk([step('#a')], { outcome: 'max-tabs', tabPresses: 1 }),
        null,
      );
      expect(issues.some((i) => i.rule === 'keyboard-unreachable')).toBe(false);
      expect(notes).toContain(
        'keyboard-unreachable was not checked because the Tab walk did not finish.',
      );
    });
  });

  describe('keyboard-trap', () => {
    it('reports where the loop starts', () => {
      const steps = [step('#before'), step('#trap-a'), step('#trap-b')];
      const { issues } = analyzeKeyboardWalk(walk(steps, { outcome: 'trap', loopStart: 1 }), null);
      expect(rules(issues)).toEqual(['keyboard-trap::#trap-a']);
      expect(issues[0]?.issue).toBe(
        'Keyboard focus gets stuck: Tab and Shift+Tab keep cycling through #trap-a, #trap-b and never reach the rest of the page.',
      );
    });

    it('reports a possible trap and a note when maxTabs is reached', () => {
      const steps = [step('#a'), step('#b')];
      const { issues, notes } = analyzeKeyboardWalk(
        walk(steps, { outcome: 'max-tabs', tabPresses: 2 }),
        null,
      );
      expect(rules(issues)).toEqual(['keyboard-trap::#b']);
      expect(issues[0]?.issue).toBe(
        'Possible keyboard trap: focus did not return to the start within 2 Tab presses — verify.',
      );
      expect(notes).toContain('Stopped after 2 Tab presses.');
    });

    it('only notes a loop that Shift+Tab can leave', () => {
      const steps = [step('#a'), step('#b'), step('#c')];
      const { issues, notes } = analyzeKeyboardWalk(
        walk(steps, { outcome: 'loop-escapable', loopStart: 1 }),
        null,
      );
      expect(issues.some((i) => i.rule === 'keyboard-trap')).toBe(false);
      expect(notes).toContain(
        'Tab keeps cycling through #b, #c, but Shift+Tab can leave; elements after them were not checked.',
      );
    });
  });

  describe('focus-not-visible', () => {
    it('reports elements whose look does not change on focus', () => {
      const { issues } = analyzeKeyboardWalk(
        walk([step('#a'), step('#b', { styleChanged: false })]),
        noClickables,
      );
      expect(rules(issues)).toEqual(['focus-not-visible::#b']);
    });

    it('skips elements with no recorded normal style', () => {
      const { issues } = analyzeKeyboardWalk(
        walk([step('#a', { styleChanged: null })]),
        noClickables,
      );
      expect(issues).toEqual([]);
    });
  });

  describe('focus-order', () => {
    it('reports a positive tabindex', () => {
      const { issues } = analyzeKeyboardWalk(
        walk([step('#third', { tabIndex: 1 }), step('#first'), step('#second', { tabIndex: 0 })]),
        noClickables,
      );
      expect(rules(issues)).toEqual(['focus-order::#third']);
      expect(issues[0]?.issue).toBe('tabindex="1" changes the natural focus order.');
    });

    it('reports a large jump back up the page', () => {
      const { issues } = analyzeKeyboardWalk(
        walk([
          step('#low', { box: { x: 10, y: 900, width: 100, height: 30 } }),
          step('#high', { box: { x: 10, y: 100, width: 100, height: 30 } }),
        ]),
        noClickables,
      );
      expect(rules(issues)).toEqual(['focus-order::#high']);
      expect(issues[0]?.issue).toBe('Focus jumps back up the page by 800px to reach this element.');
    });

    it('ignores small upward moves', () => {
      const { issues } = analyzeKeyboardWalk(
        walk([
          step('#a', { box: { x: 10, y: 300, width: 100, height: 30 } }),
          step('#b', { box: { x: 10, y: 300 - BACKWARD_JUMP_PX, width: 100, height: 30 } }),
        ]),
        noClickables,
      );
      expect(issues).toEqual([]);
    });

    it('ignores moving up into a column further right', () => {
      const { issues } = analyzeKeyboardWalk(
        walk([
          step('#left-bottom', { box: { x: 10, y: 900, width: 300, height: 30 } }),
          step('#right-top', { box: { x: 400, y: 100, width: 300, height: 30 } }),
        ]),
        noClickables,
      );
      expect(issues).toEqual([]);
    });
  });

  describe('focus-hidden', () => {
    it.each([
      [
        'off-screen',
        { offscreen: true },
        'Focused element is off-screen, so keyboard users cannot see where focus is.',
      ],
      [
        'zero size',
        { zeroSize: true },
        'Focused element has no size, so keyboard users cannot see where focus is.',
      ],
      [
        'covered',
        { covered: true },
        'Focused element is completely covered by another element (for example a sticky header or banner).',
      ],
    ] as const)('reports a %s element', (_label, overrides, text) => {
      const { issues } = analyzeKeyboardWalk(
        walk([step('#a'), step('#hidden', overrides)]),
        noClickables,
      );
      expect(rules(issues)).toEqual(['focus-hidden::#hidden']);
      expect(issues[0]?.issue).toBe(text);
    });
  });

  it('reports each rule only once per element', () => {
    const { issues } = analyzeKeyboardWalk(
      walk([
        step('#low', { box: { x: 10, y: 900, width: 100, height: 30 } }),
        step('#x', { tabIndex: 2, box: { x: 10, y: 100, width: 100, height: 30 } }),
      ]),
      noClickables,
    );
    expect(rules(issues)).toEqual(['focus-order::#x']);
  });

  it('notes a page with no focusable elements and reports nothing', () => {
    expect(analyzeKeyboardWalk(walk([], { outcome: 'no-focusable', tabPresses: 1 }), null)).toEqual(
      { issues: [], notes: ['No focusable elements on page.'] },
    );
  });

  it('cuts long element code to 300 characters', () => {
    const { issues } = analyzeKeyboardWalk(
      walk([step('#a', { styleChanged: false, html: `<div id="a">${'x'.repeat(400)}</div>` })]),
      noClickables,
    );
    expect(issues[0]?.elementCode).toHaveLength(300);
    expect(issues[0]?.elementCode.endsWith('…')).toBe(true);
  });
});
