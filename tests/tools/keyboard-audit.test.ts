// Input validation for the keyboard_audit tool — no browser.
import { describe, expect, it } from 'vitest';
import { handleKeyboardAudit, keyboardAuditInputSchema } from '../../src/tools/keyboard-audit.js';

function firstMessage(input: unknown): string | undefined {
  const parsed = keyboardAuditInputSchema.safeParse(input);
  return parsed.success ? undefined : parsed.error.issues[0]?.message;
}

describe('keyboardAuditInputSchema', () => {
  it('fills in the defaults', () => {
    expect(keyboardAuditInputSchema.parse({ url: 'http://localhost:4200/login' })).toEqual({
      url: 'http://localhost:4200/login',
      maxTabs: 200,
      screenshots: true,
      timeoutMs: 30000,
    });
  });

  it('passes the optional fields through', () => {
    expect(
      keyboardAuditInputSchema.parse({
        url: 'file:///C:/site/index.html',
        maxTabs: 50,
        waitFor: '#app',
        screenshots: false,
        timeoutMs: 5000,
      }),
    ).toEqual({
      url: 'file:///C:/site/index.html',
      maxTabs: 50,
      waitFor: '#app',
      screenshots: false,
      timeoutMs: 5000,
    });
  });

  it('rejects a URL with the wrong protocol', () => {
    expect(firstMessage({ url: 'ftp://example.com' })).toBe(
      'Invalid URL: ftp://example.com. Use http(s):// or a file path.',
    );
  });

  it('requires a URL and a sensible maxTabs', () => {
    expect(firstMessage({})).toBeDefined();
    expect(firstMessage({ url: 'http://localhost', maxTabs: 0 })).toBeDefined();
    expect(firstMessage({ url: 'http://localhost', maxTabs: 5001 })).toBeDefined();
  });
});

describe('handleKeyboardAudit input errors', () => {
  it('returns a JSON error that names the field', async () => {
    const result = await handleKeyboardAudit({}, { projectDir: process.cwd() });
    expect(result.isError).toBe(true);
    const [content] = result.content as { type: string; text: string }[];
    expect(JSON.parse(content?.text ?? '').error).toMatch(/^Invalid input for url: /);
  });
});
