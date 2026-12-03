import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { listProjectFiles } from '../../../src/lib/source-mapper/project-files.js';

let projectDir: string;

beforeEach(async () => {
  projectDir = await mkdtemp(join(tmpdir(), 'a11y-files-'));
  const files = [
    'src/app/a.ts',
    'src/app/a.html',
    'src/App.vue',
    'src/readme.md',
    'node_modules/x/b.ts',
    '.angular/cache/c.ts',
    'dist/d.html',
    'dist-prod/browser/index.html',
    'a11y-reports/results/r.html',
    '.git/e.html',
  ];
  for (const file of files) {
    await mkdir(join(projectDir, file, '..'), { recursive: true });
    await writeFile(join(projectDir, file), '<p></p>');
  }
});

afterEach(async () => {
  await rm(projectDir, { recursive: true, force: true });
});

const rel = (files: string[]): string[] =>
  files.map((f) => relative(projectDir, f).replaceAll('\\', '/')).sort();

describe('listProjectFiles', () => {
  it('lists source templates and skips build, dependency and report folders', async () => {
    const found = await listProjectFiles(projectDir);
    expect(rel(found.files)).toEqual(['src/App.vue', 'src/app/a.html', 'src/app/a.ts']);
    expect(found.capped).toBe(false);
  });

  it('stops at maxFiles and says so', async () => {
    const found = await listProjectFiles(projectDir, { maxFiles: 2 });
    expect(found.files).toHaveLength(2);
    expect(found.capped).toBe(true);
  });

  it('reads files, but not ones over the size limit', async () => {
    await writeFile(join(projectDir, 'src', 'big.html'), 'x'.repeat(2000));
    const found = await listProjectFiles(projectDir, { maxBytes: 1000 });
    expect(await found.read(join(projectDir, 'src', 'app', 'a.html'))).toBe('<p></p>');
    expect(await found.read(join(projectDir, 'src', 'big.html'))).toBeNull();
  });

  it('turns a file into a project-relative path with forward slashes', async () => {
    const found = await listProjectFiles(projectDir);
    expect(found.relativePath(join(projectDir, 'src', 'app', 'a.html'))).toBe('src/app/a.html');
  });
});
