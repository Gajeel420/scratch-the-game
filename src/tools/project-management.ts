import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { FFS_EXE, FFS_CONFIG_FILE } from '../config.js';
import { parseDef, listReferencedFiles } from '../parsers/def-parser.js';
import { launchFFS } from '../utils/process-utils.js';
import { assertFileExists, normalisePath } from '../utils/path-utils.js';
import { errorResult } from '../utils/error-utils.js';

// ─── Tool Definitions ────────────────────────────────────────────────────────

export const PROJECT_MANAGEMENT_TOOLS = [
  {
    name: 'ffs_open_project',
    description: 'Launch Fighter Factory Studio and open a MUGEN character project (.def file).',
    inputSchema: {
      type: 'object' as const,
      required: ['defFilePath'],
      properties: {
        defFilePath: { type: 'string', description: 'Absolute path to the character .def file.' },
        exePath: { type: 'string', description: 'Override FFS executable path.' },
      },
    },
  },
  {
    name: 'ffs_list_recent_projects',
    description: 'List recently opened projects from the FFS configuration.',
    inputSchema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'ffs_get_project_info',
    description: 'Parse a MUGEN .def file and return character metadata and referenced file paths.',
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

const OpenProjectSchema = z.object({
  defFilePath: z.string(),
  exePath: z.string().optional(),
});

const GetProjectInfoSchema = z.object({
  defFilePath: z.string(),
});

// ─── Handlers ────────────────────────────────────────────────────────────────

export async function handleFfsOpenProject(args: unknown) {
  try {
    const { defFilePath, exePath } = OpenProjectSchema.parse(args);
    const normalised = normalisePath(defFilePath);
    await assertFileExists(normalised);

    const exe = exePath ?? FFS_EXE;
    const pid = launchFFS(exe, normalised);

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({ opened: true, defFilePath: normalised, pid }),
      }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsListRecentProjects(_args: unknown) {
  try {
    const recent: Array<{ path: string }> = [];

    try {
      const text = await fs.readFile(FFS_CONFIG_FILE, 'utf-8');
      const recentMatches = [...text.matchAll(/RecentFile\d*\s*=\s*(.+)/gi)];
      for (const match of recentMatches) {
        const p = match[1]?.trim();
        if (p) recent.push({ path: p });
      }
    } catch {
      // Config file may not exist yet
    }

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({ projects: recent, configFile: FFS_CONFIG_FILE }),
      }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsGetProjectInfo(args: unknown) {
  try {
    const { defFilePath } = GetProjectInfoSchema.parse(args);
    const normalised = normalisePath(defFilePath);
    await assertFileExists(normalised);

    const defFile = await parseDef(normalised);
    const defDir = path.dirname(normalised);
    const referencedFiles = listReferencedFiles(defFile, defDir);

    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({
          name: defFile.name,
          author: defFile.author,
          displayName: defFile.displayName,
          versionDate: defFile.versionDate,
          mugenVersion: defFile.mugenVersion,
          files: defFile.files,
          referencedFiles,
        }),
      }],
    };
  } catch (err) {
    return errorResult(err);
  }
}
