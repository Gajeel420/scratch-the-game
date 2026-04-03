import type { AxisOffset, Palette } from './mugen.js';

export type SffVersion = 'v1' | 'v2';

export interface SffHeader {
  version: SffVersion;
  groupCount: number;
  spriteCount: number;
  paletteType: number; // 0 = individual, 1 = shared
}

export interface SffSprite {
  group: number;
  image: number;
  width: number;
  height: number;
  axis: AxisOffset;
  /** Index within the SFF file (0-based) */
  index: number;
  /** If > 0, this sprite shares pixel data with the sprite at this index */
  linkedIndex: number;
  /** true if this sprite uses the shared palette rather than its own */
  samePalette: boolean;
  palette?: Palette;
  /** Raw PCX data (v1) or raw decompressed pixel data (v2) */
  pixelData?: Buffer;
}

export interface SffFile {
  header: SffHeader;
  sprites: SffSprite[];
  /** Shared palette (v1 shared mode or v2) */
  sharedPalette?: Palette;
}
