import { z } from 'zod';
import { parseSnd, extractAllSounds } from '../parsers/snd-parser.js';
import { assertFileExists, normalisePath, ensureDir } from '../utils/path-utils.js';
import { errorResult } from '../utils/error-utils.js';

// ─── Tool Definitions ────────────────────────────────────────────────────────

export const SOUND_TOOLS = [
  {
    name: 'ffs_list_sounds',
    description: 'List all sounds in a MUGEN .snd file with their group/sound numbers.',
    inputSchema: {
      type: 'object' as const,
      required: ['sndPath'],
      properties: {
        sndPath: { type: 'string', description: 'Absolute path to the .snd file.' },
      },
    },
  },
  {
    name: 'ffs_extract_sounds',
    description: 'Extract all sounds from a .snd file as individual WAV files.',
    inputSchema: {
      type: 'object' as const,
      required: ['sndPath', 'outputDir'],
      properties: {
        sndPath: { type: 'string', description: 'Absolute path to the .snd file.' },
        outputDir: { type: 'string', description: 'Directory to write WAV files into.' },
        group: { type: 'number', description: 'Filter by group number (omit for all).' },
        sound: { type: 'number', description: 'Filter by sound number within the group.' },
      },
    },
  },
];

// ─── Schemas ─────────────────────────────────────────────────────────────────

const ListSoundsSchema = z.object({ sndPath: z.string() });

const ExtractSoundsSchema = z.object({
  sndPath: z.string(),
  outputDir: z.string(),
  group: z.number().optional(),
  sound: z.number().optional(),
});

// ─── Handlers ────────────────────────────────────────────────────────────────

export async function handleFfsListSounds(args: unknown) {
  try {
    const { sndPath } = ListSoundsSchema.parse(args);
    await assertFileExists(normalisePath(sndPath));
    const sndFile = await parseSnd(normalisePath(sndPath));
    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({
          soundCount: sndFile.sounds.length,
          sounds: sndFile.sounds.map((s) => ({
            group: s.group,
            sound: s.sound,
            dataLength: s.dataLength,
          })),
        }),
      }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsExtractSounds(args: unknown) {
  try {
    const { sndPath, outputDir, group, sound } = ExtractSoundsSchema.parse(args);
    const normalised = normalisePath(sndPath);
    await assertFileExists(normalised);
    await ensureDir(outputDir);

    const sndFile = await parseSnd(normalised);

    let candidates = sndFile.sounds;
    if (group !== undefined) candidates = candidates.filter((s) => s.group === group);
    if (sound !== undefined) candidates = candidates.filter((s) => s.sound === sound);

    const filteredSnd = { sounds: candidates };
    const files = await extractAllSounds(normalised, filteredSnd, outputDir);

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({ extracted: files.length, files }),
      }],
    };
  } catch (err) {
    return errorResult(err);
  }
}
