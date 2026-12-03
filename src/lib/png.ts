// Minimal PNG header reader, so we can size images without an image library.
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
// Signature (8) + IHDR length (4) + "IHDR" (4) + width (4) + height (4).
const HEADER_BYTES = 24;

/** Width and height from a PNG's IHDR chunk, or null if the data is not a PNG. */
export function readPngSize(data: Buffer): { width: number; height: number } | null {
  if (data.length < HEADER_BYTES) return null;
  if (!data.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  if (data.toString('ascii', 12, 16) !== 'IHDR') return null;
  const width = data.readUInt32BE(16);
  const height = data.readUInt32BE(20);
  return width > 0 && height > 0 ? { width, height } : null;
}
