/**
 * An expected problem whose message tells the user how to fix it
 * (e.g. "Run `npx playwright install chromium`."). Tools return these messages as-is;
 * any other error is treated as a bug.
 */
export class UserFacingError extends Error {
  override name = 'UserFacingError';
}
