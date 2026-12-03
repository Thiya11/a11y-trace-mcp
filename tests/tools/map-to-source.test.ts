// Input validation for map_to_source — no browser.
import { describe, expect, it } from 'vitest';
import { handleMapToSource, mapToSourceInputSchema } from '../../src/tools/map-to-source.js';

function firstMessage(input: unknown): string | undefined {
  const parsed = mapToSourceInputSchema.safeParse(input);
  return parsed.success ? undefined : parsed.error.issues[0]?.message;
}

const url = 'http://localhost:4200/login';

describe('mapToSourceInputSchema', () => {
  const exactlyOne = 'Provide exactly one of selectors or resultFile.';

  it('needs exactly one of selectors and resultFile', () => {
    expect(firstMessage({ url })).toBe(exactlyOne);
    expect(firstMessage({ url, selectors: ['#a'], resultFile: 'r.json' })).toBe(exactlyOne);
  });

  it('needs at least one selector when selectors are given', () => {
    expect(firstMessage({ url, selectors: [] })).toBe('Provide at least one selector.');
  });

  it('rejects a URL with the wrong protocol', () => {
    expect(firstMessage({ url: 'ftp://x', selectors: ['#a'] })).toBe(
      'Invalid URL: ftp://x. Use http(s):// or a file path.',
    );
  });

  it('fills in the defaults and removes repeated selectors', () => {
    expect(mapToSourceInputSchema.parse({ url, selectors: ['#a', '#b', '#a'] })).toEqual({
      url,
      source: { selectors: ['#a', '#b'] },
      projectDir: '.',
      timeoutMs: 30000,
    });
    expect(
      mapToSourceInputSchema.parse({
        url,
        resultFile: 'a11y-reports/results/r.json',
        projectDir: 'frontend',
        timeoutMs: 5000,
      }),
    ).toEqual({
      url,
      source: { resultFile: 'a11y-reports/results/r.json' },
      projectDir: 'frontend',
      timeoutMs: 5000,
    });
  });
});

describe('handleMapToSource input errors', () => {
  it('returns the exactly-one message as a JSON error', async () => {
    const result = await handleMapToSource({ url }, { projectDir: process.cwd() });
    expect(result.isError).toBe(true);
    const [content] = result.content as { type: string; text: string }[];
    expect(JSON.parse(content?.text ?? '')).toEqual({
      error: 'Provide exactly one of selectors or resultFile.',
    });
  });

  it('rejects a projectDir outside the project before starting a browser', async () => {
    const result = await handleMapToSource(
      { url, selectors: ['#a'], projectDir: '../somewhere-else' },
      { projectDir: process.cwd() },
    );
    const [content] = result.content as { type: string; text: string }[];
    expect(JSON.parse(content?.text ?? '')).toEqual({
      error: 'Project folder not found: ../somewhere-else. Use a folder inside the project.',
    });
  });

  it('says how to fix a missing result file', async () => {
    const result = await handleMapToSource(
      { url, resultFile: 'a11y-reports/results/nope.json' },
      { projectDir: process.cwd() },
    );
    const [content] = result.content as { type: string; text: string }[];
    expect(JSON.parse(content?.text ?? '')).toEqual({
      error: 'Result file not found: a11y-reports/results/nope.json. Run audit first.',
    });
  });
});
