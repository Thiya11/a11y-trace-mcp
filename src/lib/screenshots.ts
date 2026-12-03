// Element screenshots: element + 8px padding, PNG (SPEC open question #3).
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { Locator, Page } from 'playwright';
import type { Issue } from '../types.js';

export const SCREENSHOT_PADDING = 8;
const STEP_TIMEOUT_MS = 5000;
const SELECTOR_JOIN = ' >>> ';
/** Document-level elements: a "screenshot" would be the whole page, so we skip them. */
const PAGE_LEVEL_TAGS = new Set(['html', 'head', 'body']);

export type Box = { x: number; y: number; width: number; height: number };

/** The element's box plus padding, clamped to the viewport; null if nothing would be visible. */
export function paddedClip(
  box: Box | null,
  viewport: { width: number; height: number },
  padding = SCREENSHOT_PADDING,
): Box | null {
  if (!box || box.width <= 0 || box.height <= 0) return null;
  const left = Math.max(0, box.x - padding);
  const top = Math.max(0, box.y - padding);
  const right = Math.min(viewport.width, box.x + box.width + padding);
  const bottom = Math.min(viewport.height, box.y + box.height + padding);
  if (right - left < 1 || bottom - top < 1) return null;
  // Element itself must overlap the viewport, not just its padding.
  if (box.x + box.width <= 0 || box.y + box.height <= 0) return null;
  if (box.x >= viewport.width || box.y >= viewport.height) return null;
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * Selector parts joined with ` >>> ` are chained. Playwright CSS pierces open shadow roots,
 * so shadow-DOM elements are found; iframe contents are not, so those get no screenshot.
 */
function locate(page: Page, selector: string): Locator {
  const [first = selector, ...rest] = selector.split(SELECTOR_JOIN);
  return rest.reduce((locator, part) => locator.locator(part), page.locator(first)).first();
}

/** Saves a PNG of the element to `absPath`. Returns false if the element is hidden or not found. */
async function screenshotElement(page: Page, selector: string, absPath: string): Promise<boolean> {
  try {
    const element = locate(page, selector);
    if ((await element.count()) === 0) return false;
    const tag = await element.evaluate((el) => el.tagName.toLowerCase(), undefined, {
      timeout: STEP_TIMEOUT_MS,
    });
    if (PAGE_LEVEL_TAGS.has(tag)) return false;
    if (!(await element.isVisible())) return false;

    await element.scrollIntoViewIfNeeded({ timeout: STEP_TIMEOUT_MS });
    const viewport = page.viewportSize();
    if (!viewport) return false;
    const clip = paddedClip(await element.boundingBox({ timeout: STEP_TIMEOUT_MS }), viewport);
    if (!clip) return false;

    await mkdir(dirname(absPath), { recursive: true });
    await page.screenshot({ path: absPath, clip, timeout: STEP_TIMEOUT_MS });
    return true;
  } catch {
    // Detached element, bad selector, timeout… — the issue is still reported, just without an image.
    return false;
  }
}

/**
 * Returns the issues with `screenshot` set to `<screenshotDir>/<sNo>.png` for each element
 * that could be captured, or null otherwise. Paths are relative to projectDir, forward slashes.
 */
export async function captureIssueScreenshots(
  page: Page,
  issues: readonly Issue[],
  projectDir: string,
  screenshotDir: string,
): Promise<Issue[]> {
  const captured: Issue[] = [];
  for (const issue of issues) {
    const relative = `${screenshotDir}/${issue.sNo}.png`;
    const ok = await screenshotElement(
      page,
      issue.selector,
      join(projectDir, ...relative.split('/')),
    );
    captured.push({ ...issue, screenshot: ok ? relative : null });
  }
  return captured;
}
