import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { parseSff } from '../parsers/sff-parser.js';
import { parseAct } from '../parsers/act-parser.js';
import { parseDef, listReferencedFiles } from '../parsers/def-parser.js';
import { validateAir } from '../parsers/air-parser.js';
import { assertFileExists, normalisePath } from '../utils/path-utils.js';
import { errorResult } from '../utils/error-utils.js';

// ─── Tool Definitions ────────────────────────────────────────────────────────

export const BATCH_TOOLS = [
  {
    name: 'ffs_batch_update_palette',
    description: 'Apply an .act palette file to all sprites in an .sff file (updates metadata only; does not re-encode pixel data).',
    inputSchema: {
      type: 'object' as const,
      required: ['sffPath', 'actPath'],
      properties: {
        sffPath: { type: 'string', description: 'Absolute path to the .sff file.' },
        actPath: { type: 'string', description: 'Absolute path to the .act palette file to apply.' },
        groupFilter: { type: 'number', description: 'Only update sprites in this group (omit for all).' },
      },
    },
  },
  {
    name: 'ffs_validate_all',
    description: 'Run a full validation pass on all files in a MUGEN character folder (checks DEF references, AIR syntax, SFF readability).',
    inputSchema: {
      type: 'object' as const,
      required: ['defFilePath'],
      properties: {
        defFilePath: { type: 'string', description: 'Absolute path to the character .def file.' },
      },
    },
  },
];

// ─── Schemas ─────────────────────────────────────────────────────────────────

const BatchPaletteSchema = z.object({
  sffPath: z.string(),
  actPath: z.string(),
  groupFilter: z.number().optional(),
});

const ValidateAllSchema = z.object({ defFilePath: z.string() });

// ─── Handlers ────────────────────────────────────────────────────────────────

export async function handleFfsBatchUpdatePalette(args: unknown) {
  try {
    const { sffPath, actPath, groupFilter } = BatchPaletteSchema.parse(args);

    await assertFileExists(normalisePath(sffPath));
    await assertFileExists(normalisePath(actPath));

    const sffFile = await parseSff(normalisePath(sffPath));
    const palette = await parseAct(normalisePath(actPath));

    let updated = 0;
    for (const spr of sffFile.sprites) {
      if (groupFilter !== undefined && spr.group !== groupFilter) continue;
      spr.palette = palette;
      updated++;
    }

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({
          updated,
          totalSprites: sffFile.sprites.length,
          note: 'Palette metadata updated in memory. Use ffs_extract_sprites to re-export with the new palette.',
        }),
      }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsValidateAll(args: unknown) {
  try {
    const { defFilePath } = ValidateAllSchema.parse(args);
    const normalised = normalisePath(defFilePath);
    await assertFileExists(normalised);

    const issues: Array<{ file: string; severity: 'error' | 'warning'; message: string }> = [];
    const defFile = await parseDef(normalised);
    const defDir = path.dirname(normalised);

    // 1. Check all referenced files exist
    const referencedFiles = listReferencedFiles(defFile, defDir);
    for (const refPath of referencedFiles) {
      try {
        await fs.access(refPath);
      } catch {
        issues.push({ file: refPath, severity: 'error', message: 'Referenced file does not exist' });
      }
    }

    // 2. Validate .air files referenced in the DEF
    const airPath = defFile.files['anim'];
    if (airPath) {
      const resolvedAir = path.resolve(defDir, airPath);
      try {
        const airText = await fs.readFile(resolvedAir, 'latin1');
        const airErrors = validateAir(airText);
        for (const e of airErrors) {
          issues.push({ file: resolvedAir, severity: 'error', message: `Line ${e.line}: ${e.message}` });
        }
      } catch {
        // Already flagged as missing above
      }
    }

    // 3. Try to parse .sff files to detect corruption
    const sffPath = defFile.files['sprite'];
    if (sffPath) {
      const resolvedSff = path.resolve(defDir, sffPath);
      try {
        const sffFile = await parseSff(resolvedSff);
        if (sffFile.sprites.length === 0) {
          issues.push({ file: resolvedSff, severity: 'warning', message: 'SFF file contains no sprites' });
        }
      } catch (e) {
        issues.push({
          file: resolvedSff,
          severity: 'error',
          message: `SFF parse failed: ${e instanceof Error ? e.message : String(e)}`,
        });
      }
    }

    // 4. Check mandatory DEF fields
    if (!defFile.name) {
      issues.push({ file: normalised, severity: 'warning', message: 'Character name is empty' });
    }
    if (!defFile.author) {
      issues.push({ file: normalised, severity: 'warning', message: 'Author is empty' });
    }

    const errors = issues.filter((i) => i.severity === 'error');
    const warnings = issues.filter((i) => i.severity === 'warning');

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({
          valid: errors.length === 0,
          errorCount: errors.length,
          warningCount: warnings.length,
          issues,
        }),
      }],
    };
  } catch (err) {
    return errorResult(err);
  }
}
