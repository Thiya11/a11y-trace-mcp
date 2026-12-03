// Starts/stops headless Chromium and loads the page to audit.
import { chromium, errors, type Browser, type Page } from 'playwright';
import { UserFacingError } from './errors.js';

export type LaunchBrowser = () => Promise<Browser>;

export const launchChromium: LaunchBrowser = () => chromium.launch({ headless: true });

/** What to load: a URL (http, https or file) or a raw HTML string. */
export type PageSource = { kind: 'url'; url: string } | { kind: 'html'; html: string };

export type LoadOptions = {
  timeoutMs: number;
  waitFor?: string;
};

export function describeLaunchFailure(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (/Executable doesn't exist|playwright install/i.test(message)) {
    return new UserFacingError(
      'Run `npx -y a11y-trace-mcp install-browser` to download the matching Chromium.',
    );
  }
  return error instanceof Error ? error : new Error(message);
}

/** Timeouts and network errors (dev server down, DNS, refused…) become a "Could not load" message. */
export function describeLoadFailure(error: unknown, label: string, timeoutMs: number): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof errors.TimeoutError || /net::ERR_|NS_ERROR_/.test(message)) {
    return new UserFacingError(
      `Could not load ${label} within ${timeoutMs}ms. Is your dev server running?`,
    );
  }
  return error instanceof Error ? error : new Error(message);
}

export function describeWaitForFailure(selector: string): UserFacingError {
  return new UserFacingError(`Selector ${selector} not found; check it or remove waitFor.`);
}

/** Launches a browser, runs `work`, and always closes the browser — even when `work` throws. */
export async function withBrowser<T>(
  launch: LaunchBrowser,
  work: (browser: Browser) => Promise<T>,
): Promise<T> {
  let browser: Browser;
  try {
    browser = await launch();
  } catch (error) {
    throw describeLaunchFailure(error);
  }
  try {
    return await work(browser);
  } finally {
    await browser.close().catch((error: unknown) => {
      console.error('a11y-trace-mcp: failed to close browser:', error);
    });
  }
}

/** Loads the page, waits for network idle, then for the `waitFor` selector if given. */
export async function loadPage(
  page: Page,
  source: PageSource,
  label: string,
  options: LoadOptions,
): Promise<void> {
  const { timeoutMs, waitFor } = options;
  try {
    if (source.kind === 'url') {
      await page.goto(source.url, { waitUntil: 'networkidle', timeout: timeoutMs });
    } else {
      await page.setContent(source.html, { waitUntil: 'networkidle', timeout: timeoutMs });
    }
  } catch (error) {
    throw describeLoadFailure(error, label, timeoutMs);
  }

  if (waitFor !== undefined) {
    try {
      await page.waitForSelector(waitFor, { state: 'attached', timeout: timeoutMs });
    } catch {
      // Timeout or an invalid selector — either way the selector was not found.
      throw describeWaitForFailure(waitFor);
    }
  }
}
