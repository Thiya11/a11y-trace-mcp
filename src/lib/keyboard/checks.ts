// The five keyboard checks (SPEC section 4, keyboard_audit). Pure: recorded walk in, issues out.
import type { IssueDraft, Severity } from '../../types.js';
import { truncateElementCode } from '../axe-converter.js';
import type { ClickableScan, FocusStep, KeyboardWalk } from './walk-types.js';

export type KeyboardRule =
  'keyboard-unreachable' | 'keyboard-trap' | 'focus-not-visible' | 'focus-order' | 'focus-hidden';

export const KEYBOARD_RULES: Record<
  KeyboardRule,
  { severity: Severity; wcag: string[]; referenceUrl: string }
> = {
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
};

/** A move up the page by more than this (without moving right) counts as a backward jump. */
export const BACKWARD_JUMP_PX = 200;
export const MAX_CLICKABLE_SCAN = 3000;

const SOLUTIONS: Record<KeyboardRule, string> = {
  'keyboard-unreachable':
    'Use a native <button> or <a href>, or add tabindex="0", a suitable role and Enter/Space key handlers.',
  'keyboard-trap':
    'Let Tab and Shift+Tab move focus out of the group. For modal dialogs, also close on Esc and return focus to the page.',
  'focus-not-visible':
    "Add a visible :focus-visible style (e.g. outline: 2px solid; outline-offset: 2px). Don't remove the outline without a replacement.",
  'focus-order':
    'Remove positive tabindex values (use 0 or none) and put elements in the DOM in the order they should be reached; check CSS order, flex/grid reordering and absolute positioning.',
  'focus-hidden':
    'Make the element visible when focused (e.g. show skip links on :focus), and keep sticky or fixed content from covering it (e.g. scroll-padding).',
};

type Target = Pick<FocusStep, 'selector' | 'html' | 'elementId'>;

function draft(rule: KeyboardRule, target: Target, issue: string): IssueDraft {
  const { severity, wcag, referenceUrl } = KEYBOARD_RULES[rule];
  return {
    id: `${rule}::${target.selector}`,
    severity,
    rule,
    wcag: [...wcag],
    issue,
    solution: SOLUTIONS[rule],
    referenceUrl,
    elementId: target.elementId,
    selector: target.selector,
    elementCode: truncateElementCode(target.html),
    screenshot: null,
    sourceFile: null,
    sourceConfidence: null,
    foundBy: 'keyboard',
  };
}

function hiddenReason(step: FocusStep): string | null {
  if (step.offscreen) {
    return 'Focused element is off-screen, so keyboard users cannot see where focus is.';
  }
  if (step.zeroSize) {
    return 'Focused element has no size, so keyboard users cannot see where focus is.';
  }
  if (step.covered) {
    return 'Focused element is completely covered by another element (for example a sticky header or banner).';
  }
  return null;
}

function orderReason(previous: FocusStep | undefined, step: FocusStep): string | null {
  if (step.tabIndex !== null && step.tabIndex > 0) {
    return `tabindex="${step.tabIndex}" changes the natural focus order.`;
  }
  if (!previous) return null;
  const up = Math.round(previous.box.y - step.box.y);
  const movedRight = step.box.x >= previous.box.x + previous.box.width;
  if (up > BACKWARD_JUMP_PX && !movedRight) {
    return `Focus jumps back up the page by ${up}px to reach this element.`;
  }
  return null;
}

const listSelectors = (steps: readonly FocusStep[]): string =>
  steps.map((s) => s.selector).join(', ');

/**
 * Turns a recorded Tab walk into issues and notes. `clickables` is null when the
 * reachability scan did not run (the walk did not finish).
 */
export function analyzeKeyboardWalk(
  walk: KeyboardWalk,
  clickables: ClickableScan | null,
): { issues: IssueDraft[]; notes: string[] } {
  const issues: IssueDraft[] = [];
  const notes: string[] = [];
  const add = (issue: IssueDraft): void => {
    if (!issues.some((existing) => existing.id === issue.id)) issues.push(issue);
  };

  if (walk.outcome === 'no-focusable') {
    return { issues, notes: ['No focusable elements on page.'] };
  }

  const { steps } = walk;
  const loop = walk.loopStart === null ? [] : steps.slice(walk.loopStart);
  const lastStep = steps.at(-1);

  if (walk.outcome === 'trap' && loop[0]) {
    add(
      draft(
        'keyboard-trap',
        loop[0],
        `Keyboard focus gets stuck: Tab and Shift+Tab keep cycling through ${listSelectors(loop)} and never reach the rest of the page.`,
      ),
    );
  }
  if (walk.outcome === 'max-tabs' && lastStep) {
    add(
      draft(
        'keyboard-trap',
        lastStep,
        `Possible keyboard trap: focus did not return to the start within ${walk.tabPresses} Tab presses — verify.`,
      ),
    );
    notes.push(`Stopped after ${walk.tabPresses} Tab presses.`);
  }
  if (walk.outcome === 'loop-escapable' && loop.length) {
    notes.push(
      `Tab keeps cycling through ${listSelectors(loop)}, but Shift+Tab can leave; elements after them were not checked.`,
    );
  }

  if (walk.outcome === 'complete' && clickables) {
    for (const element of clickables.clickables) {
      add(
        draft(
          'keyboard-unreachable',
          element,
          'Looks clickable but not keyboard-reachable — verify.',
        ),
      );
    }
    if (clickables.capped) {
      notes.push(
        `Checked only the first ${MAX_CLICKABLE_SCAN} elements for clickable elements that cannot be reached by keyboard.`,
      );
    }
  } else if (walk.outcome !== 'complete') {
    notes.push('keyboard-unreachable was not checked because the Tab walk did not finish.');
  }

  steps.forEach((step, index) => {
    const hidden = hiddenReason(step);
    if (hidden) add(draft('focus-hidden', step, hidden));
    if (step.styleChanged === false && !hidden) {
      add(
        draft(
          'focus-not-visible',
          step,
          'No visible focus indicator: the element looks the same when it has keyboard focus.',
        ),
      );
    }
    const order = orderReason(steps[index - 1], step);
    if (order) add(draft('focus-order', step, order));
  });

  return { issues, notes };
}
