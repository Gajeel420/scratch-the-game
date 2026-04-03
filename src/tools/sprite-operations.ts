import path from 'node:path';
import { z } from 'zod';
import { parseSff, decodePcx } from '../parsers/sff-parser.js';
import { saveIndexedPng } from '../utils/image-utils.js';
import { assertFileExists, normalisePath, ensureDir } from '../utils/path-utils.js';
import { errorResult } from '../utils/error-utils.js';
import type { Palette } from '../types/mugen.js';

// ─── Tool Definitions ────────────────────────────────────────────────────────

export const SPRITE_TOOLS = [
  {
    name: 'ffs_list_sprites',
    description: 'List all sprites in a MUGEN .sff file with their group/image numbers and dimensions.',
    inputSchema: {
      type: 'object' as const,
      required: ['sffPath'],
      properties: {
        sffPath: { type: 'string', description: 'Absolute path to the .sff file.' },
      },
    },
  },
  {
    name: 'ffs_extract_sprites',
    description: 'Extract sprites from a .sff file and save them as PNG images.',
    inputSchema: {
      type: 'object' as const,
      required: ['sffPath', 'outputDir'],
      properties: {
        sffPath: { type: 'string', description: 'Absolute path to the .sff file.' },
        outputDir: { type: 'string', description: 'Directory to write PNG files into.' },
        group: { type: 'number', description: 'Filter by group number (omit to extract all).' },
        image: { type: 'number', description: 'Filter by image number within the group.' },
      },
    },
  },
  {
    name: 'ffs_get_sprite_metadata',
    description: 'Get detailed metadata for a single sprite identified by group and image number.',
    inputSchema: {
      type: 'object' as const,
      required: ['sffPath', 'group', 'image'],
      properties: {
        sffPath: { type: 'string', description: 'Absolute path to the .sff file.' },
        group: { type: 'number', description: 'Group number.' },
        image: { type: 'number', description: 'Image number.' },
      },
    },
  },
];

// ─── Schemas ─────────────────────────────────────────────────────────────────

const ListSpritesSchema = z.object({ sffPath: z.string() });

const ExtractSpritesSchema = z.object({
  sffPath: z.string(),
  outputDir: z.string(),
  group: z.number().optional(),
  image: z.number().optional(),
});

const GetSpriteMetaSchema = z.object({
  sffPath: z.string(),
  group: z.number(),
  image: z.number(),
});

// ─── Handlers ────────────────────────────────────────────────────────────────

export async function handleFfsListSprites(args: unknown) {
  try {
    const { sffPath } = ListSpritesSchema.parse(args);
    const normalised = normalisePath(sffPath);
    await assertFileExists(normalised);

    const sffFile = await parseSff(normalised);
    const list = sffFile.sprites.map((s) => ({
      group: s.group,
      image: s.image,
      width: s.width,
      height: s.height,
      axisX: s.axis.x,
      axisY: s.axis.y,
      linkedIndex: s.linkedIndex,
      samePalette: s.samePalette,
      index: s.index,
    }));

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({ version: sffFile.header.version, spriteCount: list.length, sprites: list }),
      }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsExtractSprites(args: unknown) {
  try {
    const { sffPath, outputDir, group, image } = ExtractSpritesSchema.parse(args);
    const normalised = normalisePath(sffPath);
    await assertFileExists(normalised);
    await ensureDir(outputDir);

    const sffFile = await parseSff(normalised);

    let candidates = sffFile.sprites;
    if (group !== undefined) candidates = candidates.filter((s) => s.group === group);
    if (image !== undefined) candidates = candidates.filter((s) => s.image === image);

    const extractedFiles: string[] = [];

    for (const spr of candidates) {
      if (!spr.pixelData || spr.pixelData.length === 0) continue;

      // Resolve linked palette
      let palette: Palette | undefined = spr.palette ?? sffFile.sharedPalette;
      if (!palette && spr.samePalette && spr.index > 0) {
        const prev = sffFile.sprites[spr.index - 1];
        palette = prev?.palette ?? sffFile.sharedPalette;
      }

      const decoded = decodePcx(spr.pixelData);
      if (!decoded || !palette) continue;

      const outFile = path.join(outputDir, `group${spr.group}_${spr.image}.png`);
      await saveIndexedPng(decoded.pixels, decoded.width, decoded.height, palette, outFile);
      extractedFiles.push(outFile);
    }

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({ extracted: extractedFiles.length, files: extractedFiles }),
      }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsGetSpriteMetadata(args: unknown) {
  try {
    const { sffPath, group, image } = GetSpriteMetaSchema.parse(args);
    const normalised = normalisePath(sffPath);
    await assertFileExists(normalised);

    const sffFile = await parseSff(normalised);
    const spr = sffFile.sprites.find((s) => s.group === group && s.image === image);

    if (!spr) {
      return errorResult(new Error(`Sprite ${group},${image} not found in ${sffPath}`));
    }

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({
          group: spr.group,
          image: spr.image,
          width: spr.width,
          height: spr.height,
          axisX: spr.axis.x,
          axisY: spr.axis.y,
          linkedIndex: spr.linkedIndex,
          samePalette: spr.samePalette,
          index: spr.index,
          hasPalette: !!spr.palette,
          dataSize: spr.pixelData?.length ?? 0,
        }),
      }],
    };
  } catch (err) {
    return errorResult(err);
  }
}
