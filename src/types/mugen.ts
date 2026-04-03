/** Shared types used across all MUGEN file formats */

export interface GroupImage {
  group: number;
  image: number;
}

export interface Palette {
  /** 256 RGBA entries (1024 bytes total) */
  entries: Uint8Array;
}

export interface AxisOffset {
  x: number;
  y: number;
}

/** CLSN (collision box) rectangle */
export interface ClsnRect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export type ClsnType = 1 | 2;

export interface ClsnBox {
  type: ClsnType;
  rects: ClsnRect[];
}

/** A single animation frame */
export interface AirFrame {
  group: number;
  image: number;
  offsetX: number;
  offsetY: number;
  duration: number;
  flipH?: boolean;
  flipV?: boolean;
  clsn1?: ClsnRect[];
  clsn2?: ClsnRect[];
}
