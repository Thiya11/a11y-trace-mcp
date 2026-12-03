// The keyboard_audit flow (SPEC section 4): load -> Tab walk -> checks -> screenshots -> save.
import type { AuditResult } from '../../types.js';
import { checkAuditUrl } from '../audit.js';
import { launchChromium, loadPage, withBrowser, type LaunchBrowser } from '../browser.js';
import { UserFacingError } from '../errors.js';
import { buildAuditResult } from '../report.js';
import { allocateRun, formatLocalIsoTimestamp, saveAuditResult } from '../result-file.js';
import { captureIssueScreenshots } from '../screenshots.js';
import { analyzeKeyboardWalk, MAX_CLICKABLE_SCAN } from './checks.js';
import { findUnreachableClickables } from './clickables.js';
import { installKeyboardHelpers } from './page-scripts.js';
import { walkTabs } from './tab-walker.js';

/** axe-core is not used by keyboard_audit (approved in the M4 plan). */
export const KEYBOARD_AXE_VERSION = 'n/a';

export type KeyboardAuditOptions = {
  url: string;
  maxTabs: number;
  waitFor?: string;
  screenshots: boolean;
  timeoutMs: number;
};

export type KeyboardAuditDeps = {
  projectDir: string;
  launchBrowser?: LaunchBrowser;
  now?: () => Date;
};

export async function runKeyboardAudit(
  options: KeyboardAuditOptions,
  deps: KeyboardAuditDeps,
): Promise<AuditResult> {
  const { projectDir, launchBrowser = launchChromium, now = () => new Date() } = deps;
  const startedAt = now();
  const problem = checkAuditUrl(options.url);
  if (problem) throw new UserFacingError(problem);

  return withBrowser(launchBrowser, async (browser) => {
    const page = await browser.newPage();
    await loadPage(page, { kind: 'url', url: options.url }, options.url, {
      timeoutMs: options.timeoutMs,
      ...(options.waitFor !== undefined && { waitFor: options.waitFor }),
    });

    await page.evaluate(installKeyboardHelpers);
    await page.evaluate(() => window.__a11yKeyboard?.snapshotBaseline());

    const walk = await walkTabs(page, options.maxTabs);
    const clickables =
      walk.outcome === 'complete'
        ? await findUnreachableClickables(page, MAX_CLICKABLE_SCAN)
        : null;
    const { issues: drafts, notes } = analyzeKeyboardWalk(walk, clickables);

    const run = await allocateRun(projectDir, startedAt);
    let result = buildAuditResult({
      url: options.url,
      auditedAt: formatLocalIsoTimestamp(startedAt),
      axeVersion: KEYBOARD_AXE_VERSION,
      resultFile: run.resultFile,
      drafts,
      notes,
      focusPath: walk.steps.map((step) => step.selector),
    });
    if (options.screenshots) {
      result = {
        ...result,
        issues: await captureIssueScreenshots(page, result.issues, projectDir, run.screenshotDir),
      };
    }

    await saveAuditResult(projectDir, result);
    return result;
  });
}
