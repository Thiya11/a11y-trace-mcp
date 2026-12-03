// Presses Tab through the page and records where focus goes.
import type { Page } from 'playwright';
import type { FocusStep, KeyboardWalk, WalkOutcome } from './walk-types.js';

/** Reads the focused element via the helpers installed by `installKeyboardHelpers`. */
function readFocus(page: Page): Promise<FocusStep | null> {
  return page.evaluate(() => {
    const installed = window.__a11yKeyboard;
    if (!installed) throw new Error('keyboard helpers are not installed');
    return installed.readFocus();
  });
}

/** After Tab loops inside `group`: can Shift+Tab get out? If not, it's a real trap. */
async function shiftTabStaysInside(page: Page, group: readonly FocusStep[]): Promise<boolean> {
  const keys = new Set(group.map((step) => step.key));
  for (let i = 0; i < group.length + 2; i += 1) {
    await page.keyboard.press('Shift+Tab');
    const focused = await readFocus(page);
    if (!focused || !keys.has(focused.key)) return false;
  }
  return true;
}

/**
 * Presses Tab until focus returns to the first element, a loop is found, or `maxTabs` is hit.
 * Focus landing on the page itself (between the last and first element) is skipped.
 */
export async function walkTabs(page: Page, maxTabs: number): Promise<KeyboardWalk> {
  const steps: FocusStep[] = [];
  const indexByKey = new Map<number, number>();
  let outcome: WalkOutcome = 'max-tabs';
  let loopStart: number | null = null;
  let tabPresses = 0;

  while (tabPresses < maxTabs) {
    await page.keyboard.press('Tab');
    tabPresses += 1;
    const focused = await readFocus(page);

    if (!focused) {
      if (steps.length === 0) {
        outcome = 'no-focusable';
        break;
      }
      continue;
    }
    if (steps[0] && focused.key === steps[0].key) {
      outcome = 'complete';
      break;
    }
    const seenAt = indexByKey.get(focused.key);
    if (seenAt !== undefined) {
      loopStart = seenAt;
      outcome = (await shiftTabStaysInside(page, steps.slice(seenAt))) ? 'trap' : 'loop-escapable';
      break;
    }
    indexByKey.set(focused.key, steps.length);
    steps.push(focused);
  }

  return { steps, outcome, loopStart, tabPresses };
}
