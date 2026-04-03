import path from 'node:path';
import { expandEnvVars } from './utils/path-utils.js';

/** Absolute path to the Fighter Factory Studio executable. */
export const FFS_EXE = 'C:\\Program Files\\Fighter Factory Studio\\FighterFactoryStudio.exe';

/** Directory where FFS stores its configuration. */
export const FFS_CONFIG_DIR = expandEnvVars('%APPDATA%\\Fighter Factory Studio');

/** Path to the FFS config INI file (stores recent projects, preferences). */
export const FFS_CONFIG_FILE = path.join(FFS_CONFIG_DIR, 'config.ini');

/** Default MUGEN data directory (common installation path). */
export const DEFAULT_MUGEN_DIR = 'C:\\MUGEN';

/** File extensions that belong to a MUGEN character. */
export const MUGEN_CHAR_EXTENSIONS = ['.def', '.sff', '.air', '.cns', '.cmd', '.snd', '.act'];

/**
 * Platform guard — this server is designed to run on Windows alongside
 * Fighter Factory Studio.  Warn (but do not exit) on other platforms so
 * that the TypeScript build and CI can still run on Linux.
 */
if (process.platform !== 'win32') {
  process.stderr.write(
    '[ffs-mcp] WARNING: This server is designed for Windows. ' +
    'Process-management tools (ffs_launch, ffs_close, ffs_is_running) ' +
    'will not work on this platform.\n',
  );
}
