import fs from 'node:fs/promises';
import { ParseError } from '../utils/error-utils.js';
import type { SndFile, SndSound } from '../types/snd.js';

const SND_MAGIC = 'ElecbyteSnd\0';

/**
 * Parse a MUGEN SND sound container file.
 *
 * Header layout (12 bytes magic + metadata):
 *   0  : 12 bytes magic "ElecbyteSnd\0"
 *   12 : uint32 LE  version (0x00000001)
 *   16 : uint32 LE  soundCount
 *   20 : uint32 LE  firstSoundOffset
 *
 * Each sound subfile header (24 bytes):
 *   0  : uint32 LE  nextOffset (0 = last)
 *   4  : uint32 LE  dataLength
 *   8  : uint32 LE  group
 *   12 : uint32 LE  sound
 * WAV data follows immediately after the 24-byte header.
 */
export async function parseSnd(filePath: string): Promise<SndFile> {
  const buf = await fs.readFile(filePath);
  const magic = buf.toString('ascii', 0, 12);
  if (magic !== SND_MAGIC) {
    throw new ParseError(filePath, 'Invalid SND magic bytes');
  }

  const soundCount = buf.readUInt32LE(16);
  const firstOffset = buf.readUInt32LE(20);

  const sounds: SndSound[] = [];
  let offset = firstOffset;

  for (let i = 0; i < soundCount; i++) {
    if (offset + 24 > buf.length) break;

    const nextOffset = buf.readUInt32LE(offset);
    const dataLength = buf.readUInt32LE(offset + 4);
    const group = buf.readUInt32LE(offset + 8);
    const sound = buf.readUInt32LE(offset + 12);

    sounds.push({
      group,
      sound,
      dataOffset: offset + 24,
      dataLength,
    });

    if (nextOffset === 0) break;
    offset = nextOffset;
  }

  return { sounds };
}

/** Extract a single sound's WAV data from the SND file. */
export async function extractSound(sndPath: string, soundEntry: SndSound): Promise<Buffer> {
  const buf = await fs.readFile(sndPath);
  return buf.slice(soundEntry.dataOffset, soundEntry.dataOffset + soundEntry.dataLength);
}

/** Extract all sounds from an SND file, writing WAV files to outputDir. */
export async function extractAllSounds(sndPath: string, sndFile: SndFile, outputDir: string): Promise<string[]> {
  const buf = await fs.readFile(sndPath);
  await fs.mkdir(outputDir, { recursive: true });
  const written: string[] = [];

  for (const snd of sndFile.sounds) {
    const wav = buf.slice(snd.dataOffset, snd.dataOffset + snd.dataLength);
    const outFile = `${outputDir}/${snd.group}_${snd.sound}.wav`;
    await fs.writeFile(outFile, wav);
    written.push(outFile);
  }

  return written;
}
