// Finds elements that look clickable but never got keyboard focus.
// Click listeners added with addEventListener are invisible to page JavaScript, so we ask
// Chromium's DevTools protocol (DOMDebugger.getEventListeners) for each candidate.
import type { Page } from 'playwright';
import type { ClickableInfo, ClickableScan } from './walk-types.js';

const CLICK_EVENTS = new Set(['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup']);
const OBJECT_GROUP = 'a11y-trace-clickables';

async function indexesWithClickListeners(page: Page): Promise<number[]> {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: 'window.__a11yKeyboard.potential',
      objectGroup: OBJECT_GROUP,
    });
    if (!result.objectId) return [];
    const { result: properties } = await cdp.send('Runtime.getProperties', {
      objectId: result.objectId,
      ownProperties: true,
    });
    const indexes: number[] = [];
    for (const property of properties) {
      const objectId = property.value?.objectId;
      if (!/^\d+$/.test(property.name) || !objectId) continue;
      const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId });
      if (listeners.some((listener) => CLICK_EVENTS.has(listener.type))) {
        indexes.push(Number(property.name));
      }
    }
    await cdp.send('Runtime.releaseObjectGroup', { objectGroup: OBJECT_GROUP });
    return indexes;
  } finally {
    await cdp.detach().catch(() => undefined);
  }
}

/** Run after the Tab walk, so the page knows which elements were reached. */
export async function findUnreachableClickables(page: Page, max: number): Promise<ClickableScan> {
  const { capped } = await page.evaluate((limit) => {
    const installed = window.__a11yKeyboard;
    if (!installed) throw new Error('keyboard helpers are not installed');
    return installed.collectPotentialClickables(limit);
  }, max);
  const listenerIndexes = await indexesWithClickListeners(page);
  const clickables: ClickableInfo[] = await page.evaluate((indexes) => {
    const installed = window.__a11yKeyboard;
    if (!installed) throw new Error('keyboard helpers are not installed');
    return installed.finishClickables(indexes);
  }, listenerIndexes);
  return { clickables, capped };
}
