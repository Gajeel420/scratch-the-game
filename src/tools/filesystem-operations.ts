import fs from 'node:fs/promises';
import path from 'node:path';
import { glob } from 'glob';
import { z } from 'zod';
import { parseDef, listReferencedFiles } from '../parsers/def-parser.js';
import { assertDirExists, normalisePath, ensureDir } from '../utils/path-utils.js';
import { errorResult } from '../utils/error-utils.js';

// ─── Tool Definitions ────────────────────────────────────────────────────────

export const FILESYSTEM_TOOLS = [
  {
    name: 'ffs_list_characters',
    description: 'Scan a directory (recursively) for MUGEN character .def files.',
    inputSchema: {
      type: 'object' as const,
      required: ['directory'],
      properties: {
        directory: { type: 'string', description: 'Root directory to search.' },
        recursive: { type: 'boolean', description: 'Search subdirectories (default: true).' },
      },
    },
  },
  {
    name: 'ffs_copy_character',
    description: 'Copy an entire MUGEN character folder to a new destination.',
    inputSchema: {
      type: 'object' as const,
      required: ['sourceDir', 'destDir'],
      properties: {
        sourceDir: { type: 'string', description: 'Source character folder.' },
        destDir: { type: 'string', description: 'Destination path (will be created if needed).' },
      },
    },
  },
  {
    name: 'ffs_validate_structure',
    description: 'Validate that all files referenced in a .def file actually exist on disk.',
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

const ListCharsSchema = z.object({
  directory: z.string(),
  recursive: z.boolean().optional(),
});

const CopyCharSchema = z.object({
  sourceDir: z.string(),
  destDir: z.string(),
});

const ValidateStructSchema = z.object({ defFilePath: z.string() });

// ─── Handlers ────────────────────────────────────────────────────────────────

export async function handleFfsListCharacters(args: unknown) {
  try {
    const { directory, recursive = true } = ListCharsSchema.parse(args);
    const normalised = normalisePath(directory);
    await assertDirExists(normalised);

    const pattern = recursive ? '**/*.def' : '*.def';
    const defFiles = await glob(pattern, {
      cwd: normalised,
      nodir: true,
      absolute: true,
      ignore: ['node_modules/**'],
    });

    const characters = await Promise.all(
      defFiles.map(async (defPath) => {
        try {
          const def = await parseDef(defPath);
          return { path: defPath, name: def.name, author: def.author };
        } catch {
          return { path: defPath, name: '', author: '' };
        }
      }),
    );

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({ count: characters.length, characters }),
      }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsCopyCharacter(args: unknown) {
  try {
    const { sourceDir, destDir } = CopyCharSchema.parse(args);
    const src = normalisePath(sourceDir);
    const dst = normalisePath(destDir);

    await assertDirExists(src);
    await ensureDir(dst);

    const entries = await fs.readdir(src, { recursive: true, withFileTypes: true });
    let copied = 0;

    for (const entry of entries) {
      const entryPath = path.join(entry.parentPath ?? entry.path ?? src, entry.name);
      const relative = path.relative(src, entryPath);
      const destPath = path.join(dst, relative);

      if (entry.isDirectory()) {
        await ensureDir(destPath);
      } else {
        await ensureDir(path.dirname(destPath));
        await fs.copyFile(entryPath, destPath);
        copied++;
      }
    }

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({ copied, sourceDir: src, destDir: dst }),
      }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsValidateStructure(args: unknown) {
  try {
    const { defFilePath } = ValidateStructSchema.parse(args);
    const normalised = normalisePath(defFilePath);

    const defFile = await parseDef(normalised);
    const defDir = path.dirname(normalised);
    const referencedFiles = listReferencedFiles(defFile, defDir);

    const results = await Promise.all(
      referencedFiles.map(async (filePath) => {
        try {
          await fs.access(filePath);
          return { path: filePath, exists: true };
        } catch {
          return { path: filePath, exists: false };
        }
      }),
    );

    const missing = results.filter((r) => !r.exists);

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({
          valid: missing.length === 0,
          totalFiles: results.length,
          missingCount: missing.length,
          missingFiles: missing.map((r) => r.path),
          allFiles: results,
        }),
      }],
    };
  } catch (err) {
    return errorResult(err);
  }
}
