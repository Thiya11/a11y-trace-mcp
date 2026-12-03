// Error mapping only — no browser is started here. Real browser behaviour is in the e2e tests.
import { describe, expect, it } from 'vitest';
import { errors } from 'playwright';
import { UserFacingError } from '../../src/lib/errors.js';
import {
  describeLaunchFailure,
  describeLoadFailure,
  describeWaitForFailure,
} from '../../src/lib/browser.js';

describe('describeLaunchFailure', () => {
  it('tells the user to install Chromium when the executable is missing', () => {
    const error = new Error(
      "browserType.launch: Executable doesn't exist at C:\\ms-playwright\\chromium-1200\\chrome.exe",
    );
    const mapped = describeLaunchFailure(error);
    expect(mapped).toBeInstanceOf(UserFacingError);
    expect(mapped.message).toBe(
      'Run `npx -y a11y-trace-mcp install-browser` to download the matching Chromium.',
    );
  });

  it('passes other launch errors through unchanged', () => {
    const error = new Error('spawn EACCES');
    expect(describeLaunchFailure(error)).toBe(error);
  });
});

describe('describeLoadFailure', () => {
  const message =
    'Could not load http://localhost:4200/login within 30000ms. Is your dev server running?';

  it('maps a navigation timeout', () => {
    const mapped = describeLoadFailure(
      new errors.TimeoutError('page.goto: Timeout 30000ms exceeded.'),
      'http://localhost:4200/login',
      30000,
    );
    expect(mapped).toBeInstanceOf(UserFacingError);
    expect(mapped.message).toBe(message);
  });

  it('maps a refused connection', () => {
    const mapped = describeLoadFailure(
      new Error('page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:4200/login'),
      'http://localhost:4200/login',
      30000,
    );
    expect(mapped.message).toBe(message);
  });

  it('passes unrelated errors through unchanged', () => {
    const error = new Error('Target page, context or browser has been closed');
    expect(describeLoadFailure(error, 'http://x', 1000)).toBe(error);
  });
});

describe('describeWaitForFailure', () => {
  it('says the selector was not found', () => {
    const mapped = describeWaitForFailure('#app-root');
    expect(mapped).toBeInstanceOf(UserFacingError);
    expect(mapped.message).toBe('Selector #app-root not found; check it or remove waitFor.');
  });
});
