import { z } from 'zod';
import { FFS_EXE } from '../config.js';
import { isFFSRunning, launchFFS, killFFS, killPid } from '../utils/process-utils.js';
import { errorResult } from '../utils/error-utils.js';
import { assertFileExists } from '../utils/path-utils.js';

// ─── Tool Definitions ────────────────────────────────────────────────────────

export const APP_CONTROL_TOOLS = [
  {
    name: 'ffs_launch',
    description: 'Launch Fighter Factory Studio. If it is already running, this is a no-op.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        projectPath: {
          type: 'string',
          description: 'Optional path to a .def file to open on launch.',
        },
        exePath: {
          type: 'string',
          description: 'Override the FFS executable path (default: C:\\Program Files\\Fighter Factory Studio\\FighterFactoryStudio.exe).',
        },
      },
    },
  },
  {
    name: 'ffs_is_running',
    description: 'Check whether Fighter Factory Studio is currently running.',
    inputSchema: { type: 'object' as const, properties: {} },
  },
  {
    name: 'ffs_close',
    description: 'Close Fighter Factory Studio. Forcefully terminates the process.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        pid: {
          type: 'number',
          description: 'Specific PID to kill. If omitted, kills by process name.',
        },
      },
    },
  },
];

// ─── Schemas ─────────────────────────────────────────────────────────────────

const LaunchSchema = z.object({
  projectPath: z.string().optional(),
  exePath: z.string().optional(),
});

const CloseSchema = z.object({
  pid: z.number().optional(),
});

// ─── Handlers ────────────────────────────────────────────────────────────────

export async function handleFfsLaunch(args: unknown) {
  try {
    const { projectPath, exePath } = LaunchSchema.parse(args);
    const exe = exePath ?? FFS_EXE;

    await assertFileExists(exe);

    const { running, pid: existingPid } = await isFFSRunning();
    if (running) {
      return {
        content: [{
          type: 'text' as const,
          text: JSON.stringify({ launched: false, alreadyRunning: true, pid: existingPid }),
        }],
      };
    }

    const pid = launchFFS(exe, projectPath);
    return {
      content: [{
        type: 'text' as const,
        text: JSON.stringify({ launched: true, alreadyRunning: false, pid }),
      }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsIsRunning(_args: unknown) {
  try {
    const result = await isFFSRunning();
    return {
      content: [{ type: 'text' as const, text: JSON.stringify(result) }],
    };
  } catch (err) {
    return errorResult(err);
  }
}

export async function handleFfsClose(args: unknown) {
  try {
    const { pid } = CloseSchema.parse(args);
    if (pid) {
      await killPid(pid);
    } else {
      await killFFS();
    }
    return {
      content: [{ type: 'text' as const, text: JSON.stringify({ closed: true }) }],
    };
  } catch (err) {
    return errorResult(err);
  }
}
