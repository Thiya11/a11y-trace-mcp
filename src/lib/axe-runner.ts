// Runs axe-core inside a loaded page.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import type { AxeResults } from 'axe-core';
import type { Page } from 'playwright';

/** SPEC open question #7 default: wcag2a + wcag2aa (+ wcag22aa, which axe supports). */
export const DEFAULT_TAGS = ['wcag2a', 'wcag2aa', 'wcag22aa'] as const;

let axeSource: Promise<string> | undefined;

/** The axe-core script from the installed package — injected locally, never fetched. */
function loadAxeSource(): Promise<string> {
  axeSource ??= readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
  return axeSource;
}

// The callback below runs inside the browser. Our tsconfig has no DOM types (this is Node
// code), so the page's globals are described here instead of using `window`/`document`.
type PageGlobals = {
  document: unknown;
  axe: { run: (context: unknown, options: object) => Promise<AxeResults> };
};

export async function runAxe(page: Page, tags: readonly string[]): Promise<AxeResults> {
  await page.addScriptTag({ content: await loadAxeSource() });
  return page.evaluate(
    (values) => {
      const { axe, document } = globalThis as unknown as PageGlobals;
      return axe.run(document, { runOnly: { type: 'tag', values }, resultTypes: ['violations'] });
    },
    [...tags],
  );
}
