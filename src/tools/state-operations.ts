import fs from 'node:fs/promises';
import { z } from 'zod';
import { parseCns, serialiseCns } from '../parsers/cns-parser.js';
import { assertFileExists, normalisePath } from '../utils/path-utils.js';
import { errorResult } from '../utils/error-utils.js';

// ─── Tool Definitions ────────────────────────────────────────────────────────

export const STATE_TOOLS = [
  {
    name: 'ffs_parse_cns',
    description: 'Parse a MUGEN .cns or .cmd file and return all state definitions.',
    inputSchema: {
      type: 'object' as const,
      required: ['cnsPath'],
      properties: {
        cnsPath: { type: 'string', description: 'Absolute path to the .cns or .cmd file.' },
      },
    },
  },
  {
    name: 'ffs_list_states',
    description: 'List all state numbers and their type/movetype/physics from a .cns file.',
    inputSchema: {
      type: 'object' as const,
      required: ['cnsPath'],
      properties: {
        cnsPath: { type: 'string', description: 'Absolute path to the .cns file.' },
      },
    },
  },
  {
    name: 'ffs_read_state',
    description: 'Read the full definition (statedef + controllers) of a specific state.',
    inputSchema: {
      type: 'object' as const,
      required: ['cnsPath', 'stateNumber'],
      properties: {
        cnsPath: { type: 'string', description: 'Absolute path to the .cns file.' },
        stateNumber: { type: 'number', description: 'State number to retrieve.' },
      },
    },
  },
  {
    name: 'ffs_modify_state',
    description: 'Replace the definition of an existing state in a .cns file.',
    inputSchema: {
      type: 'object' as const,
      required: ['cnsPath', 'stateNumber', 'stateDef'],
      properties: {
        cnsPath: { type: 'string', description: 'Absolute path to the .cns file.' },
        stateNumber: { type: 'number' },
        stateDef: {
          type: 'object',
          description: 'New statedef properties.',
          properties: {
            type: { type: 'string' },
            movetype: { type: 'string' },
            physics: { type: 'string' },
            animNumber: { type: 'string' },
            ctrl: { type: 'string' },
          },
        },
        controllers: {
          type: 'array',
          description: 'Replacement controller list (optional; keeps existing if omitted).',
          items: { type: 'object' },
        },
      },
    },
  },
];

// ─── Schemas ─────────────────────────────────────────────────────────────────

const CnsPathSchema = z.object({ cnsPath: z.string() });

const ReadStateSchema = z.object({
  cnsPath: z.string(),
  stateNumber: z.number(),
});

const ModifyStateSchema = z.object({
  cnsPath: z.string(),
  stateNumber: z.number(),
  stateDef: z.record(z.string()).optional(),
  controllers: z.array(z.unknown()).optional(),
});

// ─── Handlers ────────────────────────────────────────────────────────────────

export async function handleFfsParseCns(args: unknown) {
  try {
    const { cnsPath } = CnsPathSchema.parse(args);
    await assertFileExists(normalisePath(cnsPath));
    const cnsFile = await parseCns(normalisePath(cnsPath));
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(cnsFile) }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsListStates(args: unknown) {
  try {
    const { cnsPath } = CnsPathSchema.parse(args);
    await assertFileExists(normalisePath(cnsPath));
    const cnsFile = await parseCns(normalisePath(cnsPath));
    const summary = cnsFile.states.map((s) => ({
      stateNumber: s.stateDef.stateNumber,
      type: s.stateDef.type,
      movetype: s.stateDef.movetype,
      physics: s.stateDef.physics,
      controllerCount: s.controllers.length,
    }));
    return {
      content: [{ type: 'text' as const, text: JSON.stringify({ stateCount: summary.length, states: summary }) }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsReadState(args: unknown) {
  try {
    const { cnsPath, stateNumber } = ReadStateSchema.parse(args);
    await assertFileExists(normalisePath(cnsPath));
    const cnsFile = await parseCns(normalisePath(cnsPath));
    const state = cnsFile.states.find((s) => s.stateDef.stateNumber === stateNumber);
    if (!state) {
      return errorResult(new Error(`State ${stateNumber} not found in ${cnsPath}`));
    }
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(state) }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsModifyState(args: unknown) {
  try {
    const { cnsPath, stateNumber, stateDef, controllers } = ModifyStateSchema.parse(args);
    const normalised = normalisePath(cnsPath);
    await assertFileExists(normalised);

    const cnsFile = await parseCns(normalised);
    const idx = cnsFile.states.findIndex((s) => s.stateDef.stateNumber === stateNumber);
    if (idx < 0) {
      return errorResult(new Error(`State ${stateNumber} not found in ${cnsPath}`));
    }

    if (stateDef) {
      const existing = cnsFile.states[idx]!.stateDef;
      Object.assign(existing, stateDef);
    }

    if (controllers) {
      // Replace controllers with the provided data (type assertion needed as it's unknown[])
      cnsFile.states[idx]!.controllers = controllers as typeof cnsFile.states[0]['controllers'];
    }

    await fs.writeFile(normalised, serialiseCns(cnsFile), 'latin1');
    return {
      content: [{ type: 'text' as const, text: JSON.stringify({ modified: true, stateNumber }) }],
    };
  } catch (err) {
    return errorResult(err);
  }
}
