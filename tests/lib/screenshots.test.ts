// Pure clip maths only — real screenshots are covered by the e2e tests.
import { describe, expect, it } from 'vitest';
import { paddedClip } from '../../src/lib/screenshots.js';

const viewport = { width: 1280, height: 720 };

describe('paddedClip', () => {
  it('adds 8px of padding on every side', () => {
    expect(paddedClip({ x: 100, y: 50, width: 40, height: 20 }, viewport)).toEqual({
      x: 92,
      y: 42,
      width: 56,
      height: 36,
    });
  });

  it('clamps the padding at the top-left edge', () => {
    expect(paddedClip({ x: 3, y: 0, width: 40, height: 20 }, viewport)).toEqual({
      x: 0,
      y: 0,
      width: 51,
      height: 28,
    });
  });

  it('clamps the padding at the bottom-right edge', () => {
    expect(paddedClip({ x: 1250, y: 700, width: 30, height: 20 }, viewport)).toEqual({
      x: 1242,
      y: 692,
      width: 38,
      height: 28,
    });
  });

  it('returns null when there is no box', () => {
    expect(paddedClip(null, viewport)).toBeNull();
  });

  it('returns null for a zero-size element', () => {
    expect(paddedClip({ x: 10, y: 10, width: 0, height: 0 }, viewport)).toBeNull();
  });

  it('returns null when the element is completely outside the viewport', () => {
    expect(paddedClip({ x: -500, y: 10, width: 100, height: 20 }, viewport)).toBeNull();
    expect(paddedClip({ x: 10, y: 900, width: 100, height: 20 }, viewport)).toBeNull();
  });
});
