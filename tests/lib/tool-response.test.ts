import { afterEach, describe, expect, it, vi } from 'vitest';
import { UserFacingError } from '../../src/lib/errors.js';
import { ResultFileError } from '../../src/lib/result-file.js';
import { toolError, toolSuccess } from '../../src/lib/tool-response.js';

function textOf(result: { content: unknown[] }): string {
  const [first] = result.content as { type: string; text: string }[];
  expect(first?.type).toBe('text');
  return first?.text ?? '';
}

describe('toolSuccess', () => {
  it('returns the data as JSON text', () => {
    const result = toolSuccess({ a: 1, b: ['x'] });
    expect(result.isError).toBeUndefined();
    expect(JSON.parse(textOf(result))).toEqual({ a: 1, b: ['x'] });
  });
});

describe('toolError', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns a user-facing message as JSON with isError', () => {
    const result = toolError(
      new UserFacingError('Selector #app not found; check it or remove waitFor.'),
    );
    expect(result.isError).toBe(true);
    expect(JSON.parse(textOf(result))).toEqual({
      error: 'Selector #app not found; check it or remove waitFor.',
    });
  });

  it('treats result-file errors as user-facing', () => {
    expect(new ResultFileError('x')).toBeInstanceOf(UserFacingError);
    const result = toolError(
      new ResultFileError('Result file not found: a.json. Run audit first.'),
    );
    expect(JSON.parse(textOf(result))).toEqual({
      error: 'Result file not found: a.json. Run audit first.',
    });
  });

  it('wraps unexpected errors and logs them to stderr', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = toolError(new TypeError('boom'));
    expect(result.isError).toBe(true);
    expect(JSON.parse(textOf(result))).toEqual({
      error: 'Unexpected error: boom. Please report this as a bug.',
    });
    expect(log).toHaveBeenCalled();
  });

  it('handles values that are not errors', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = toolError('just a string');
    expect(JSON.parse(textOf(result))).toEqual({
      error: 'Unexpected error: just a string. Please report this as a bug.',
    });
  });
});
