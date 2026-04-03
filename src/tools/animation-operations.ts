import fs from 'node:fs/promises';
import { z } from 'zod';
import { parseAir, serialiseAir, validateAir } from '../parsers/air-parser.js';
import { assertFileExists, normalisePath } from '../utils/path-utils.js';
import { errorResult } from '../utils/error-utils.js';
import type { AirFrame } from '../types/mugen.js';

// ─── Tool Definitions ────────────────────────────────────────────────────────

export const ANIMATION_TOOLS = [
  {
    name: 'ffs_parse_air',
    description: 'Parse a MUGEN .air animation file and return all animations with their frame data.',
    inputSchema: {
      type: 'object' as const,
      required: ['airPath'],
      properties: {
        airPath: { type: 'string', description: 'Absolute path to the .air file.' },
      },
    },
  },
  {
    name: 'ffs_list_animations',
    description: 'List animation action numbers and frame counts from a .air file.',
    inputSchema: {
      type: 'object' as const,
      required: ['airPath'],
      properties: {
        airPath: { type: 'string', description: 'Absolute path to the .air file.' },
      },
    },
  },
  {
    name: 'ffs_create_animation',
    description: 'Append a new animation to a .air file.',
    inputSchema: {
      type: 'object' as const,
      required: ['airPath', 'actionNumber', 'frames'],
      properties: {
        airPath: { type: 'string', description: 'Absolute path to the .air file.' },
        actionNumber: { type: 'number', description: 'Unique action number for the new animation.' },
        frames: {
          type: 'array',
          description: 'Array of frame objects.',
          items: {
            type: 'object',
            required: ['group', 'image', 'offsetX', 'offsetY', 'duration'],
            properties: {
              group: { type: 'number' },
              image: { type: 'number' },
              offsetX: { type: 'number' },
              offsetY: { type: 'number' },
              duration: { type: 'number' },
              flipH: { type: 'boolean' },
              flipV: { type: 'boolean' },
            },
          },
        },
        loopStart: { type: 'number', description: 'Frame index (0-based) where the animation loops. -1 = no loop.' },
      },
    },
  },
  {
    name: 'ffs_modify_animation',
    description: 'Replace an existing animation in a .air file.',
    inputSchema: {
      type: 'object' as const,
      required: ['airPath', 'actionNumber', 'frames'],
      properties: {
        airPath: { type: 'string', description: 'Absolute path to the .air file.' },
        actionNumber: { type: 'number', description: 'Action number of the animation to replace.' },
        frames: {
          type: 'array',
          items: {
            type: 'object',
            required: ['group', 'image', 'offsetX', 'offsetY', 'duration'],
            properties: {
              group: { type: 'number' },
              image: { type: 'number' },
              offsetX: { type: 'number' },
              offsetY: { type: 'number' },
              duration: { type: 'number' },
              flipH: { type: 'boolean' },
              flipV: { type: 'boolean' },
            },
          },
        },
        loopStart: { type: 'number' },
      },
    },
  },
  {
    name: 'ffs_validate_air',
    description: 'Validate the syntax of a .air file and return any errors.',
    inputSchema: {
      type: 'object' as const,
      required: ['airPath'],
      properties: {
        airPath: { type: 'string', description: 'Absolute path to the .air file.' },
      },
    },
  },
];

// ─── Schemas ─────────────────────────────────────────────────────────────────

const AirPathSchema = z.object({ airPath: z.string() });

const FrameSchema = z.object({
  group: z.number(),
  image: z.number(),
  offsetX: z.number(),
  offsetY: z.number(),
  duration: z.number(),
  flipH: z.boolean().optional(),
  flipV: z.boolean().optional(),
});

const CreateAnimSchema = z.object({
  airPath: z.string(),
  actionNumber: z.number(),
  frames: z.array(FrameSchema),
  loopStart: z.number().optional(),
});

// ─── Handlers ────────────────────────────────────────────────────────────────

export async function handleFfsParseAir(args: unknown) {
  try {
    const { airPath } = AirPathSchema.parse(args);
    await assertFileExists(normalisePath(airPath));
    const airFile = await parseAir(normalisePath(airPath));
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(airFile) }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsListAnimations(args: unknown) {
  try {
    const { airPath } = AirPathSchema.parse(args);
    await assertFileExists(normalisePath(airPath));
    const airFile = await parseAir(normalisePath(airPath));
    const summary = airFile.animations.map((a) => ({
      actionNumber: a.actionNumber,
      frameCount: a.frames.length,
      loopStart: a.loopStart,
    }));
    return {
      content: [{ type: 'text' as const, text: JSON.stringify({ animationCount: summary.length, animations: summary }) }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsCreateAnimation(args: unknown) {
  try {
    const { airPath, actionNumber, frames, loopStart } = CreateAnimSchema.parse(args);
    const normalised = normalisePath(airPath);
    await assertFileExists(normalised);

    const airFile = await parseAir(normalised);
    const exists = airFile.animations.some((a) => a.actionNumber === actionNumber);
    if (exists) {
      return errorResult(new Error(`Action ${actionNumber} already exists in ${airPath}`));
    }

    airFile.animations.push({
      actionNumber,
      frames: frames as AirFrame[],
      loopStart: loopStart ?? -1,
    });

    await fs.writeFile(normalised, serialiseAir(airFile), 'latin1');
    return {
      content: [{ type: 'text' as const, text: JSON.stringify({ created: true, actionNumber }) }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsModifyAnimation(args: unknown) {
  try {
    const { airPath, actionNumber, frames, loopStart } = CreateAnimSchema.parse(args);
    const normalised = normalisePath(airPath);
    await assertFileExists(normalised);

    const airFile = await parseAir(normalised);
    const idx = airFile.animations.findIndex((a) => a.actionNumber === actionNumber);
    if (idx < 0) {
      return errorResult(new Error(`Action ${actionNumber} not found in ${airPath}`));
    }

    airFile.animations[idx] = {
      actionNumber,
      frames: frames as AirFrame[],
      loopStart: loopStart ?? -1,
    };

    await fs.writeFile(normalised, serialiseAir(airFile), 'latin1');
    return {
      content: [{ type: 'text' as const, text: JSON.stringify({ modified: true, actionNumber }) }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsValidateAir(args: unknown) {
  try {
    const { airPath } = AirPathSchema.parse(args);
    const normalised = normalisePath(airPath);
    await assertFileExists(normalised);

    const text = await fs.readFile(normalised, 'latin1');
    const errors = validateAir(text);
    return {
      content: [{ type: 'text' as const, text: JSON.stringify({ valid: errors.length === 0, errors }) }],
    };
  } catch (err) {
    return errorResult(err);
  }
}
