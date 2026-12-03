import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readPngSize } from '../../src/lib/png.js';

const SHOTS = join(
  import.meta.dirname,
  '..',
  'fixtures',
  'results',
  'screenshots',
  '20261203-0905',
);

describe('readPngSize', () => {
  it('reads width and height from the PNG header', async () => {
    expect(readPngSize(await readFile(join(SHOTS, '1.png')))).toEqual({ width: 480, height: 120 });
    expect(readPngSize(await readFile(join(SHOTS, '2.png')))).toEqual({ width: 60, height: 40 });
  });

  it('returns null for data that is not a PNG', () => {
    expect(readPngSize(Buffer.from('not a png at all, just some text'))).toBeNull();
    expect(readPngSize(Buffer.alloc(0))).toBeNull();
  });

  it('returns null for a truncated PNG', async () => {
    const png = await readFile(join(SHOTS, '1.png'));
    expect(readPngSize(png.subarray(0, 20))).toBeNull();
  });
});
