import fs from 'node:fs/promises';
import zlib from 'node:zlib';
import { ParseError } from '../utils/error-utils.js';
import type { SffFile, SffSprite, SffHeader } from '../types/sff.js';
import type { Palette } from '../types/mugen.js';

const SFF_V1_MAGIC = 'ElecbyteSpr\0';
const SFF_V2_MAGIC = 'ElecbyteSpr\0';

/**
 * Read and parse a MUGEN SFF sprite file (v1 or v2).
 *
 * v1 header layout (512 bytes):
 *   0  : 12 bytes magic
 *   12 : 4 bytes version (e.g. 0x01 0x00 0x00 0x01)
 *   28 : uint32 LE  groupCount
 *   32 : uint32 LE  spriteCount
 *   36 : uint32 LE  firstSpriteOffset
 *   40 : uint32 LE  subfileHeaderSize
 *   44 : uint8      paletteType (0=individual, 1=shared)
 *
 * Each v1 sprite subfile header (32 bytes):
 *   0  : uint32 LE  nextOffset
 *   4  : uint32 LE  dataLength
 *   8  : int16 LE   axisX
 *   10 : int16 LE   axisY
 *   12 : uint16 LE  group
 *   14 : uint16 LE  image
 *   16 : uint16 LE  linkedIndex (0 = not linked)
 *   18 : uint8      samePalette
 * Data (PCX) follows immediately after the 32-byte header.
 *
 * v2 header layout:
 *   0  : 12 bytes magic
 *   12 : 4 bytes version (0x00 0x00 0x00 0x02)
 *   16 : uint32 LE  reserved1
 *   20 : uint32 LE  reserved2
 *   24 : uint8      compat version
 *   28 : uint32 LE  firstSpriteOffset
 *   32 : uint32 LE  spriteCount
 *   36 : uint32 LE  firstPaletteOffset
 *   40 : uint32 LE  paletteCount
 *   44 : uint32 LE  ldata offset
 *   48 : uint32 LE  ldata length
 *   52 : uint32 LE  tdata offset
 *   56 : uint32 LE  tdata length
 */
export async function parseSff(filePath: string): Promise<SffFile> {
  const buf = await fs.readFile(filePath);

  const magic = buf.toString('ascii', 0, 12);
  if (magic !== SFF_V1_MAGIC && magic !== SFF_V2_MAGIC) {
    throw new ParseError(filePath, 'Invalid SFF magic bytes');
  }

  const versionByte = buf[15] ?? 0;

  if (versionByte === 2) {
    return parseSffV2(buf, filePath);
  } else {
    return parseSffV1(buf, filePath);
  }
}

function parseSffV1(buf: Buffer, filePath: string): SffFile {
  const groupCount = buf.readUInt32LE(28);
  const spriteCount = buf.readUInt32LE(32);
  const firstOffset = buf.readUInt32LE(36);
  const paletteType = buf[44] ?? 0;

  const header: SffHeader = {
    version: 'v1',
    groupCount,
    spriteCount,
    paletteType,
  };

  const sprites: SffSprite[] = [];
  let offset = firstOffset;

  for (let i = 0; i < spriteCount; i++) {
    if (offset + 32 > buf.length) {
      throw new ParseError(filePath, `Unexpected EOF at sprite ${i}`);
    }

    const nextOffset = buf.readUInt32LE(offset);
    const dataLength = buf.readUInt32LE(offset + 4);
    const axisX = buf.readInt16LE(offset + 8);
    const axisY = buf.readInt16LE(offset + 10);
    const group = buf.readUInt16LE(offset + 12);
    const image = buf.readUInt16LE(offset + 14);
    const linkedIndex = buf.readUInt16LE(offset + 16);
    const samePalette = (buf[offset + 18] ?? 0) !== 0;

    const pcxStart = offset + 32;
    const pcxEnd = pcxStart + dataLength;
    const pixelData = linkedIndex > 0 ? undefined : buf.slice(pcxStart, pcxEnd);

    let width = 0;
    let height = 0;
    let palette: Palette | undefined;

    if (pixelData && pixelData.length >= 128) {
      // PCX header: bytes 4-7 are xmin, ymin, xmax, ymax (uint16 LE each)
      const xmin = pixelData.readUInt16LE(4);
      const ymin = pixelData.readUInt16LE(6);
      const xmax = pixelData.readUInt16LE(8);
      const ymax = pixelData.readUInt16LE(10);
      width = xmax - xmin + 1;
      height = ymax - ymin + 1;

      // PCX palette: last 769 bytes if file ends with 0x0C
      if (pixelData[pixelData.length - 769] === 0x0c) {
        const palEntries = new Uint8Array(1024);
        const palStart = pixelData.length - 768;
        for (let p = 0; p < 256; p++) {
          palEntries[p * 4]     = pixelData[palStart + p * 3] ?? 0;
          palEntries[p * 4 + 1] = pixelData[palStart + p * 3 + 1] ?? 0;
          palEntries[p * 4 + 2] = pixelData[palStart + p * 3 + 2] ?? 0;
          palEntries[p * 4 + 3] = 255;
        }
        palette = { entries: palEntries };
      }
    }

    sprites.push({
      group,
      image,
      width,
      height,
      axis: { x: axisX, y: axisY },
      index: i,
      linkedIndex,
      samePalette,
      palette,
      pixelData,
    });

    if (nextOffset === 0) break;
    offset = nextOffset;
  }

  return { header, sprites };
}

function parseSffV2(buf: Buffer, filePath: string): SffFile {
  const firstSpriteOffset = buf.readUInt32LE(28);
  const spriteCount = buf.readUInt32LE(32);
  const ldataOffset = buf.readUInt32LE(44);
  const tdataOffset = buf.readUInt32LE(52);

  const header: SffHeader = {
    version: 'v2',
    groupCount: 0,
    spriteCount,
    paletteType: 1,
  };

  const sprites: SffSprite[] = [];

  for (let i = 0; i < spriteCount; i++) {
    const sprOff = firstSpriteOffset + i * 28;
    if (sprOff + 28 > buf.length) {
      throw new ParseError(filePath, `Unexpected EOF at v2 sprite ${i}`);
    }

    const group = buf.readUInt16LE(sprOff);
    const image = buf.readUInt16LE(sprOff + 2);
    const width = buf.readUInt16LE(sprOff + 4);
    const height = buf.readUInt16LE(sprOff + 6);
    const axisX = buf.readInt16LE(sprOff + 8);
    const axisY = buf.readInt16LE(sprOff + 10);
    const linkedIndex = buf.readUInt16LE(sprOff + 12);
    const encFormat = buf[sprOff + 14] ?? 0;
    const colorDepth = buf[sprOff + 15] ?? 0;
    const dataOffset = buf.readUInt32LE(sprOff + 16);
    const dataLength = buf.readUInt32LE(sprOff + 20);
    const paletteIndex = buf.readUInt16LE(sprOff + 24);

    let pixelData: Buffer | undefined;

    if (linkedIndex === 0 && dataLength > 0) {
      const useTranslucent = (colorDepth & 0x30) !== 0;
      const baseOffset = useTranslucent ? tdataOffset : ldataOffset;
      const rawStart = baseOffset + dataOffset;
      const rawEnd = rawStart + dataLength;
      const rawData = buf.slice(rawStart, rawEnd);

      if (encFormat === 2) {
        // RLE8 compressed
        pixelData = rawData;
      } else if (encFormat === 4) {
        // LZ5 / DEFLATE
        try {
          pixelData = zlib.inflateRawSync(rawData);
        } catch {
          pixelData = rawData;
        }
      } else {
        pixelData = rawData;
      }
    }

    sprites.push({
      group,
      image,
      width,
      height,
      axis: { x: axisX, y: axisY },
      index: i,
      linkedIndex,
      samePalette: paletteIndex === 0,
      pixelData,
    });
  }

  return { header, sprites };
}

/**
 * Write a minimal SFF v1 file containing the given sprites.
 * Each sprite must have pixelData containing a valid PCX image.
 */
export async function writeSffV1(filePath: string, sprites: SffSprite[]): Promise<void> {
  const headerSize = 512;
  const subHeaderSize = 32;

  // Calculate total size
  let totalSize = headerSize;
  const offsets: number[] = [];
  for (const spr of sprites) {
    offsets.push(totalSize);
    totalSize += subHeaderSize + (spr.pixelData?.length ?? 0);
  }

  const buf = Buffer.alloc(totalSize);

  // Write SFF v1 header
  buf.write('ElecbyteSpr\0', 0, 'ascii');
  buf[12] = 1; buf[13] = 0; buf[14] = 1; buf[15] = 1; // version 1.01
  buf.writeUInt32LE(0, 20);          // reserved
  buf.writeUInt32LE(0, 24);          // reserved
  buf.writeUInt32LE(sprites.reduce((acc, s) => Math.max(acc, s.group), 0) + 1, 28); // groupCount (approx)
  buf.writeUInt32LE(sprites.length, 32);
  buf.writeUInt32LE(headerSize, 36); // first sprite offset
  buf.writeUInt32LE(subHeaderSize, 40);
  buf[44] = 0; // individual palettes

  for (let i = 0; i < sprites.length; i++) {
    const spr = sprites[i]!;
    const off = offsets[i]!;
    const nextOff = i < sprites.length - 1 ? offsets[i + 1]! : 0;
    const dataLen = spr.pixelData?.length ?? 0;

    buf.writeUInt32LE(nextOff, off);
    buf.writeUInt32LE(dataLen, off + 4);
    buf.writeInt16LE(spr.axis.x, off + 8);
    buf.writeInt16LE(spr.axis.y, off + 10);
    buf.writeUInt16LE(spr.group, off + 12);
    buf.writeUInt16LE(spr.image, off + 14);
    buf.writeUInt16LE(spr.linkedIndex, off + 16);
    buf[off + 18] = spr.samePalette ? 1 : 0;

    if (spr.pixelData) {
      spr.pixelData.copy(buf, off + subHeaderSize);
    }
  }

  await fs.writeFile(filePath, buf);
}

/**
 * Decode PCX pixel data from a v1 sprite into a raw indexed pixel array.
 * Returns null if the PCX data cannot be decoded.
 */
export function decodePcx(pcxData: Buffer): { pixels: Uint8Array; width: number; height: number } | null {
  if (pcxData.length < 128) return null;

  const xmin = pcxData.readUInt16LE(4);
  const ymin = pcxData.readUInt16LE(6);
  const xmax = pcxData.readUInt16LE(8);
  const ymax = pcxData.readUInt16LE(10);
  const bytesPerLine = pcxData.readUInt16LE(66);

  const width = xmax - xmin + 1;
  const height = ymax - ymin + 1;

  if (width <= 0 || height <= 0 || width > 4096 || height > 4096) return null;

  const pixels = new Uint8Array(width * height);
  let srcPos = 128; // PCX data starts after 128-byte header
  let dstPos = 0;

  for (let row = 0; row < height; row++) {
    let colCount = 0;
    while (colCount < bytesPerLine) {
      if (srcPos >= pcxData.length) break;
      const byte = pcxData[srcPos++]!;
      if ((byte & 0xc0) === 0xc0) {
        const count = byte & 0x3f;
        const value = srcPos < pcxData.length ? pcxData[srcPos++]! : 0;
        for (let k = 0; k < count && colCount < bytesPerLine; k++, colCount++) {
          if (dstPos < pixels.length) pixels[dstPos++] = value;
        }
      } else {
        if (dstPos < pixels.length) pixels[dstPos++] = byte;
        colCount++;
      }
    }
  }

  return { pixels, width, height };
}
