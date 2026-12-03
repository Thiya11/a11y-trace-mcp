// Input validation for the audit tool — no browser.
import { describe, expect, it } from 'vitest';
import { auditInputSchema, handleAudit } from '../../src/tools/audit.js';

function firstMessage(input: unknown): string | undefined {
  const parsed = auditInputSchema.safeParse(input);
  return parsed.success ? undefined : parsed.error.issues[0]?.message;
}

describe('auditInputSchema', () => {
  const exactlyOne = 'Provide exactly one of url, filePath or html.';

  it('requires one of url, filePath, html', () => {
    expect(firstMessage({})).toBe(exactlyOne);
  });

  it('rejects more than one source', () => {
    expect(firstMessage({ url: 'http://localhost', html: '<p></p>' })).toBe(exactlyOne);
    expect(firstMessage({ url: 'http://localhost', filePath: 'a.html', html: '<p></p>' })).toBe(
      exactlyOne,
    );
  });

  it('treats an empty string as not provided', () => {
    expect(firstMessage({ url: '', html: '<p></p>' })).toBeUndefined();
  });

  it('rejects a URL with the wrong protocol', () => {
    expect(firstMessage({ url: 'ftp://example.com' })).toBe(
      'Invalid URL: ftp://example.com. Use http(s):// or a file path.',
    );
  });

  it('fills in the defaults', () => {
    const parsed = auditInputSchema.parse({ url: 'http://localhost:4200/login' });
    expect(parsed).toEqual({
      source: { url: 'http://localhost:4200/login' },
      tags: ['wcag2a', 'wcag2aa', 'wcag22aa'],
      screenshots: true,
      timeoutMs: 30000,
    });
  });

  it('passes the optional fields through', () => {
    const parsed = auditInputSchema.parse({
      filePath: 'index.html',
      tags: ['wcag2aa'],
      screenshots: false,
      waitFor: '#app',
      timeoutMs: 5000,
    });
    expect(parsed).toEqual({
      source: { filePath: 'index.html' },
      tags: ['wcag2aa'],
      screenshots: false,
      waitFor: '#app',
      timeoutMs: 5000,
    });
  });

  it('rejects an empty tag list and a non-positive timeout', () => {
    expect(firstMessage({ html: '<p></p>', tags: [] })).toBeDefined();
    expect(firstMessage({ html: '<p></p>', timeoutMs: 0 })).toBeDefined();
  });
});

describe('handleAudit input errors', () => {
  const deps = { projectDir: process.cwd() };

  it('returns the exactly-one message as a JSON error', async () => {
    const result = await handleAudit({}, deps);
    expect(result.isError).toBe(true);
    const [content] = result.content as { type: string; text: string }[];
    expect(JSON.parse(content?.text ?? '')).toEqual({
      error: 'Provide exactly one of url, filePath or html.',
    });
  });

  it('names the field when a value has the wrong type', async () => {
    const result = await handleAudit({ html: '<p></p>', timeoutMs: 'soon' }, deps);
    expect(result.isError).toBe(true);
    const [content] = result.content as { type: string; text: string }[];
    expect(JSON.parse(content?.text ?? '').error).toMatch(/^Invalid input for timeoutMs: /);
  });
});
