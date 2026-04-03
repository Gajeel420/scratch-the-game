import fs from 'node:fs/promises';
import path from 'node:path';
import { PNG } from 'pngjs';
import type { Palette } from '../types/mugen.js';

/**
 * Encode an 8-bit indexed (paletted) pixel buffer as a PNG file.
 *
 * @param pixels  Raw 8-bit palette-index pixel data, row-major, width*height bytes.
 * @param width   Image width in pixels.
 * @param height  Image height in pixels.
 * @param palette 256-colour RGBA palette (1024 bytes).
 * @param outPath Destination file path.
 */
export async function saveIndexedPng(
  pixels: Uint8Array,
  width: number,
  height: number,
  palette: Palette,
  outPath: string,
): Promise<void> {
  const png = new PNG({ width, height, filterType: -1 });

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      const palIdx = (pixels[idx] ?? 0) * 4;
      const outIdx = idx * 4;
      png.data[outIdx]     = palette.entries[palIdx] ?? 0;
      png.data[outIdx + 1] = palette.entries[palIdx + 1] ?? 0;
      png.data[outIdx + 2] = palette.entries[palIdx + 2] ?? 0;
      png.data[outIdx + 3] = palette.entries[palIdx + 3] ?? 255;
    }
  }

  const buffer = PNG.sync.write(png);
  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(outPath, buffer);
}

/**
 * Parse an ACT palette file (768 bytes: 256 × RGB).
 * Returns a Palette with 256 RGBA entries (alpha = 255 for all).
 */
export function parseActPalette(data: Buffer): Palette {
  if (data.length < 768) {
    throw new Error(`ACT file too small: expected 768 bytes, got ${data.length}`);
  }
  const entries = new Uint8Array(1024);
  for (let i = 0; i < 256; i++) {
    entries[i * 4]     = data[i * 3] ?? 0;
    entries[i * 4 + 1] = data[i * 3 + 1] ?? 0;
    entries[i * 4 + 2] = data[i * 3 + 2] ?? 0;
    entries[i * 4 + 3] = 255;
  }
  return { entries };
}
