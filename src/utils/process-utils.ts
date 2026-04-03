import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const EXE_NAME = 'FighterFactoryStudio.exe';

/** Check whether Fighter Factory Studio is currently running. */
export async function isFFSRunning(): Promise<{ running: boolean; pid?: number }> {
  try {
    const { stdout } = await execFileAsync('tasklist', [
      '/FI', `IMAGENAME eq ${EXE_NAME}`,
      '/FO', 'CSV',
      '/NH',
    ]);
    const lines = stdout.split('\n').filter((l) => l.includes(EXE_NAME));
    if (lines.length === 0) return { running: false };
    // CSV format: "FighterFactoryStudio.exe","1234","Console","1","..."
    const match = lines[0]?.match(/"[^"]+","(\d+)"/);
    const pid = match ? parseInt(match[1]!, 10) : undefined;
    return { running: true, pid };
  } catch {
    return { running: false };
  }
}

/**
 * Launch Fighter Factory Studio, optionally opening a project file.
 * The process is spawned detached so it continues independently of this server.
 */
export function launchFFS(exePath: string, projectPath?: string): number | undefined {
  const args = projectPath ? [projectPath] : [];
  const child = spawn(exePath, args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  });
  child.unref();
  return child.pid;
}

/** Forcefully terminate Fighter Factory Studio. */
export async function killFFS(): Promise<void> {
  await execFileAsync('taskkill', ['/IM', EXE_NAME, '/F']);
}

/** Kill a specific process by PID. */
export async function killPid(pid: number): Promise<void> {
  await execFileAsync('taskkill', ['/PID', String(pid), '/F']);
}
