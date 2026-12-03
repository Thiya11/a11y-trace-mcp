// Source resolution and URL checks — no browser.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { UserFacingError } from '../../src/lib/errors.js';
import { checkAuditUrl, INLINE_HTML_NOTE, resolvePageSource } from '../../src/lib/audit.js';

describe('checkAuditUrl', () => {
  it.each(['http://localhost:4200/login', 'https://example.com', 'file:///C:/site/index.html'])(
    'accepts %s',
    (url) => {
      expect(checkAuditUrl(url)).toBeNull();
    },
  );

  it.each(['ftp://example.com', 'javascript:alert(1)', 'localhost:4200', 'not a url', ''])(
    'rejects %s',
    (url) => {
      expect(checkAuditUrl(url)).toBe(`Invalid URL: ${url}. Use http(s):// or a file path.`);
    },
  );
});

describe('resolvePageSource', () => {
  let projectDir: string;

  beforeEach(async () => {
    projectDir = await mkdtemp(join(tmpdir(), 'a11y-source-'));
    await mkdir(join(projectDir, 'pages'));
    await writeFile(join(projectDir, 'pages', 'home.html'), '<!doctype html><title>x</title>');
  });

  afterEach(async () => {
    await rm(projectDir, { recursive: true, force: true });
  });

  it('passes a URL through and labels the result with it', async () => {
    expect(await resolvePageSource({ url: 'http://localhost:4200/' }, projectDir)).toEqual({
      kind: 'url',
      url: 'http://localhost:4200/',
      label: 'http://localhost:4200/',
    });
  });

  it('rejects a bad URL', async () => {
    await expect(resolvePageSource({ url: 'ftp://x' }, projectDir)).rejects.toThrow(
      'Invalid URL: ftp://x. Use http(s):// or a file path.',
    );
  });

  it('opens a project file as file:// and labels it with the path as given', async () => {
    expect(await resolvePageSource({ filePath: 'pages/home.html' }, projectDir)).toEqual({
      kind: 'url',
      url: pathToFileURL(join(projectDir, 'pages', 'home.html')).href,
      label: 'pages/home.html',
    });
  });

  it('uses forward slashes in the label for Windows-style paths', async () => {
    const source = await resolvePageSource({ filePath: 'pages\\home.html' }, projectDir);
    expect(source.label).toBe('pages/home.html');
  });

  it('accepts an absolute path inside the project', async () => {
    const abs = join(projectDir, 'pages', 'home.html');
    const source = await resolvePageSource({ filePath: abs }, projectDir);
    expect(source.kind).toBe('url');
  });

  it('rejects a missing file', async () => {
    await expect(resolvePageSource({ filePath: 'pages/nope.html' }, projectDir)).rejects.toThrow(
      'File not found: pages/nope.html. Use a path inside the project.',
    );
  });

  it('rejects a folder', async () => {
    await expect(resolvePageSource({ filePath: 'pages' }, projectDir)).rejects.toThrow(
      'File not found: pages. Use a path inside the project.',
    );
  });

  it('rejects a file outside the project', async () => {
    const outside = await mkdtemp(join(tmpdir(), 'a11y-outside-'));
    try {
      await writeFile(join(outside, 'x.html'), '<p>x</p>');
      const error = await resolvePageSource(
        { filePath: join(outside, 'x.html') },
        projectDir,
      ).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(UserFacingError);
      expect((error as Error).message).toMatch(
        /^File not found: .*\. Use a path inside the project\.$/,
      );
      await expect(resolvePageSource({ filePath: '../x.html' }, projectDir)).rejects.toThrow(
        UserFacingError,
      );
    } finally {
      await rm(outside, { recursive: true, force: true });
    }
  });

  it('labels inline HTML as "inline-html"', async () => {
    expect(await resolvePageSource({ html: '<p>Hi</p>' }, projectDir)).toEqual({
      kind: 'html',
      html: '<p>Hi</p>',
      label: 'inline-html',
    });
  });

  it('has a note explaining the inline HTML limits', () => {
    expect(INLINE_HTML_NOTE).toBe(
      'Audited inline HTML: relative CSS/images may not load, so contrast results can be wrong. Use filePath or url for styled pages.',
    );
  });
});
