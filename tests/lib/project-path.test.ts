import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { resolveProjectFile, toForwardSlashes } from '../../src/lib/project-path.js';

describe('toForwardSlashes', () => {
  it('turns backslashes into forward slashes', () => {
    expect(toForwardSlashes('a\\b\\c.png')).toBe('a/b/c.png');
    expect(toForwardSlashes('a/b')).toBe('a/b');
  });
});

describe('resolveProjectFile', () => {
  let projectDir: string;
  let outside: string;

  beforeEach(async () => {
    projectDir = await mkdtemp(join(tmpdir(), 'a11y-project-path-'));
    outside = await mkdtemp(join(tmpdir(), 'a11y-outside-'));
    await mkdir(join(projectDir, 'a11y-reports', 'results'), { recursive: true });
    await writeFile(join(projectDir, 'a11y-reports', 'results', 'r.json'), '{}');
    await writeFile(join(outside, 'secret.txt'), 'secret');
  });

  afterEach(async () => {
    await rm(projectDir, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  });

  it('returns the absolute path of a file inside the project', async () => {
    expect(await resolveProjectFile('a11y-reports/results/r.json', projectDir)).toBe(
      resolve(projectDir, 'a11y-reports/results/r.json'),
    );
  });

  it('accepts backslashes', async () => {
    expect(await resolveProjectFile('a11y-reports\\results\\r.json', projectDir)).toBe(
      resolve(projectDir, 'a11y-reports/results/r.json'),
    );
  });

  it('returns null for missing files and folders', async () => {
    expect(await resolveProjectFile('a11y-reports/results/nope.json', projectDir)).toBeNull();
    expect(await resolveProjectFile('a11y-reports/results', projectDir)).toBeNull();
  });

  it('returns null for files outside the project', async () => {
    expect(await resolveProjectFile(join(outside, 'secret.txt'), projectDir)).toBeNull();
    expect(await resolveProjectFile('../secret.txt', projectDir)).toBeNull();
  });

  it('can be limited to a folder inside the project', async () => {
    await writeFile(join(projectDir, 'other.json'), '{}');
    expect(
      await resolveProjectFile('a11y-reports/results/r.json', projectDir, 'a11y-reports/results'),
    ).not.toBeNull();
    expect(await resolveProjectFile('other.json', projectDir, 'a11y-reports/results')).toBeNull();
  });
});
