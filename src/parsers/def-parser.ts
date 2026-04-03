import fs from 'node:fs/promises';
import path from 'node:path';

export interface DefFile {
  name: string;
  author: string;
  displayName: string;
  versionDate: string;
  mugenVersion: string;
  /** Paths referenced in the [Files] section, relative to the DEF file's directory */
  files: Record<string, string>;
  /** Palette defaults */
  palettes: Record<string, string>;
  /** Raw sections not mapped above */
  sections: Record<string, Record<string, string>>;
}

/** Parse a MUGEN character DEF file. */
export async function parseDef(filePath: string): Promise<DefFile> {
  const text = await fs.readFile(filePath, 'latin1');
  return parseDefText(text);
}

export function parseDefText(text: string): DefFile {
  const result: DefFile = {
    name: '',
    author: '',
    displayName: '',
    versionDate: '',
    mugenVersion: '',
    files: {},
    palettes: {},
    sections: {},
  };

  const lines = text.split(/\r?\n/);
  let currentSection = '';

  for (const rawLine of lines) {
    const commentIdx = rawLine.indexOf(';');
    const line = (commentIdx >= 0 ? rawLine.slice(0, commentIdx) : rawLine).trim();
    if (line === '') continue;

    if (line.startsWith('[')) {
      const match = line.match(/^\[([^\]]+)\]/);
      if (match) currentSection = match[1]!.trim().toLowerCase();
      continue;
    }

    const kvMatch = line.match(/^([^=]+)=(.*)$/);
    if (!kvMatch) continue;
    const key = kvMatch[1]!.trim().toLowerCase();
    const value = kvMatch[2]!.trim();

    if (currentSection === 'info') {
      switch (key) {
        case 'name': result.name = stripQuotes(value); break;
        case 'author': result.author = stripQuotes(value); break;
        case 'displayname': result.displayName = stripQuotes(value); break;
        case 'versiondate': result.versionDate = value; break;
        case 'mugenversion': result.mugenVersion = value; break;
      }
    } else if (currentSection === 'files') {
      result.files[key] = stripQuotes(value);
    } else if (currentSection === 'palette keymap' || currentSection === 'palette') {
      result.palettes[key] = stripQuotes(value);
    }

    if (!result.sections[currentSection]) result.sections[currentSection] = {};
    result.sections[currentSection]![key] = value;
  }

  return result;
}

/** List all files referenced by the DEF file (resolving relative paths). */
export function listReferencedFiles(defFile: DefFile, defDir: string): string[] {
  return Object.values(defFile.files)
    .filter((v) => v !== '')
    .map((v) => path.resolve(defDir, v));
}

function stripQuotes(s: string): string {
  return s.replace(/^["']|["']$/g, '');
}
