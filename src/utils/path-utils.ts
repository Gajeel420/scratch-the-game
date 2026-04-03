import path from 'node:path';
import fs from 'node:fs/promises';
import { FileNotFoundError } from './error-utils.js';

/**
 * Normalise a path received from the AI client.
 * Handles both Windows backslash paths and Unix forward-slash paths.
 */
export function normalisePath(p: string): string {
  return path.normalize(p);
}

/**
 * Assert that a file exists, throwing FileNotFoundError if not.
 */
export async function assertFileExists(filePath: string): Promise<void> {
  try {
    await fs.access(filePath);
  } catch {
    throw new FileNotFoundError(filePath);
  }
}

/**
 * Assert that a directory exists, throwing FileNotFoundError if not.
 */
export async function assertDirExists(dirPath: string): Promise<void> {
  try {
    const stat = await fs.stat(dirPath);
    if (!stat.isDirectory()) {
      throw new FileNotFoundError(dirPath);
    }
  } catch (err) {
    if (err instanceof FileNotFoundError) throw err;
    throw new FileNotFoundError(dirPath);
  }
}

/**
 * Expand %APPDATA% and other environment variable placeholders in a path.
 */
export function expandEnvVars(p: string): string {
  return p.replace(/%([^%]+)%/g, (_, name: string) => {
    return process.env[name] ?? `%${name}%`;
  });
}

/**
 * Ensure an output directory exists, creating it if necessary.
 */
export async function ensureDir(dirPath: string): Promise<void> {
  await fs.mkdir(dirPath, { recursive: true });
}
