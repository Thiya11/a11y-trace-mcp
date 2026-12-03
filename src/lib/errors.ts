/**
 * An expected problem whose message tells the user how to fix it
 * (e.g. "Run `npx -y a11y-trace-mcp install-browser` …"). Tools return these messages as-is;
 * any other error is treated as a bug.
 */
export class UserFacingError extends Error {
  override name = 'UserFacingError';
}
