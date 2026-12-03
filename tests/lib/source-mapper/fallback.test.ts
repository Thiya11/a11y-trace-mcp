import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fallbackSearch } from '../../../src/lib/source-mapper/fallback.js';
import type { ElementFingerprint } from '../../../src/lib/source-mapper/line-match.js';
import { listProjectFiles } from '../../../src/lib/source-mapper/project-files.js';

let projectDir: string;

const el = (
  o: Partial<ElementFingerprint> & Pick<ElementFingerprint, 'tag'>,
): ElementFingerprint => ({
  id: null,
  classes: [],
  text: '',
  attributes: {},
  ...o,
});

beforeEach(async () => {
  projectDir = await mkdtemp(join(tmpdir(), 'a11y-fallback-'));
  await mkdir(join(projectDir, 'src', 'app'), { recursive: true });
  await writeFile(
    join(projectDir, 'src', 'app', 'cart.html'),
    '<div>\n  <button id="checkout">Pay</button>\n</div>\n',
  );
  await writeFile(
    join(projectDir, 'src', 'app', 'header.ts'),
    '@Component({\n  selector: \'app-header\',\n  template: `\n    <nav>\n      <a class="home">Home</a>\n    </nav>\n  `,\n})\nexport class Header {}\n',
  );
  await writeFile(
    join(projectDir, 'src', 'Footer.vue'),
    '<script setup>\n</script>\n<template>\n  <footer>\n    <p class="legal">© Shop</p>\n  </footer>\n</template>\n',
  );
});

afterEach(async () => {
  await rm(projectDir, { recursive: true, force: true });
});

describe('fallbackSearch', () => {
  it('finds an element by id in an html template', async () => {
    const files = await listProjectFiles(projectDir);
    expect(await fallbackSearch(files, el({ tag: 'button', id: 'checkout', text: 'Pay' }))).toEqual(
      {
        file: join(projectDir, 'src', 'app', 'cart.html'),
        line: 2,
      },
    );
  });

  it('finds an element in an inline Angular template', async () => {
    const files = await listProjectFiles(projectDir);
    expect(await fallbackSearch(files, el({ tag: 'a', classes: ['home'], text: 'Home' }))).toEqual({
      file: join(projectDir, 'src', 'app', 'header.ts'),
      line: 5,
    });
  });

  it('finds an element in a Vue template block', async () => {
    const files = await listProjectFiles(projectDir);
    expect(await fallbackSearch(files, el({ tag: 'p', classes: ['legal'] }))).toEqual({
      file: join(projectDir, 'src', 'Footer.vue'),
      line: 5,
    });
  });

  it('returns null when nothing matches', async () => {
    const files = await listProjectFiles(projectDir);
    expect(await fallbackSearch(files, el({ tag: 'table', id: 'nope' }))).toBeNull();
  });
});
