import fs from 'node:fs/promises';
import type { Palette } from '../types/mugen.js';
import { ParseError } from '../utils/error-utils.js';

/** Parse an Adobe ACT palette file (768 bytes = 256 × RGB). */
export async function parseAct(filePath: string): Promise<Palette> {
  const data = await fs.readFile(filePath);
  return parseActBuffer(data, filePath);
}

export function parseActBuffer(data: Buffer, filePath = '<act>'): Palette {
  if (data.length < 768) {
    throw new ParseError(filePath, `Expected at least 768 bytes, got ${data.length}`);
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

/** Write a Palette to an ACT file (768 bytes). */
export async function writeAct(filePath: string, palette: Palette): Promise<void> {
  const buf = Buffer.alloc(768);
  for (let i = 0; i < 256; i++) {
    buf[i * 3]     = palette.entries[i * 4] ?? 0;
    buf[i * 3 + 1] = palette.entries[i * 4 + 1] ?? 0;
    buf[i * 3 + 2] = palette.entries[i * 4 + 2] ?? 0;
  }
  await fs.writeFile(filePath, buf);
}
