import fs from 'node:fs/promises';
import type { AirFile, Animation } from '../types/air.js';
import type { AirFrame, ClsnRect } from '../types/mugen.js';

/** Parse a MUGEN AIR animation file. */
export async function parseAir(filePath: string): Promise<AirFile> {
  const text = await fs.readFile(filePath, 'latin1');
  return parseAirText(text);
}

export function parseAirText(text: string): AirFile {
  const lines = text.split(/\r?\n/);
  const animations: Animation[] = [];

  let current: Animation | null = null;
  let pendingClsn1: ClsnRect[] = [];
  let pendingClsn2: ClsnRect[] = [];
  let inClsn1 = false;
  let inClsn2 = false;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!;
    // Strip inline comments
    const commentIdx = raw.indexOf(';');
    const line = (commentIdx >= 0 ? raw.slice(0, commentIdx) : raw).trim();

    if (line === '') continue;

    // Begin Action header
    const actionMatch = line.match(/^\[Begin\s+Action\s+(\d+)\]/i);
    if (actionMatch) {
      if (current) animations.push(current);
      current = { actionNumber: parseInt(actionMatch[1]!, 10), frames: [], loopStart: -1 };
      pendingClsn1 = [];
      pendingClsn2 = [];
      inClsn1 = false;
      inClsn2 = false;
      continue;
    }

    if (!current) continue;

    // End Action
    if (/^\[End\s+Action\]/i.test(line)) {
      animations.push(current);
      current = null;
      continue;
    }

    // CLSN1 default / count
    if (/^Clsn1Default\s*:/i.test(line)) {
      inClsn1 = true; inClsn2 = false; pendingClsn1 = [];
      continue;
    }
    if (/^Clsn2Default\s*:/i.test(line)) {
      inClsn2 = true; inClsn1 = false; pendingClsn2 = [];
      continue;
    }
    if (/^Clsn1\s*:/i.test(line)) {
      inClsn1 = true; inClsn2 = false; pendingClsn1 = [];
      continue;
    }
    if (/^Clsn2\s*:/i.test(line)) {
      inClsn2 = true; inClsn1 = false; pendingClsn2 = [];
      continue;
    }

    // CLSN rect entry
    const clsnMatch = line.match(/^Clsn[12]\[\d+\]\s*=\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)/i);
    if (clsnMatch) {
      const rect: ClsnRect = {
        x1: parseInt(clsnMatch[1]!, 10),
        y1: parseInt(clsnMatch[2]!, 10),
        x2: parseInt(clsnMatch[3]!, 10),
        y2: parseInt(clsnMatch[4]!, 10),
      };
      if (inClsn1) pendingClsn1.push(rect);
      else if (inClsn2) pendingClsn2.push(rect);
      continue;
    }

    // Loopstart marker
    if (/^Loopstart$/i.test(line)) {
      current.loopStart = current.frames.length;
      continue;
    }

    // Frame line: group, image, x, y, duration [, flipH, flipV]
    const frameParts = line.split(',').map((p) => p.trim());
    if (frameParts.length >= 5) {
      const [grpStr, imgStr, xStr, yStr, durStr, flipHStr, flipVStr] = frameParts;
      const group = parseInt(grpStr!, 10);
      const image = parseInt(imgStr!, 10);
      const offsetX = parseInt(xStr!, 10);
      const offsetY = parseInt(yStr!, 10);
      const duration = parseInt(durStr!, 10);

      if (!isNaN(group) && !isNaN(image) && !isNaN(duration)) {
        const frame: AirFrame = {
          group,
          image,
          offsetX,
          offsetY,
          duration,
          flipH: flipHStr ? parseInt(flipHStr, 10) !== 0 : false,
          flipV: flipVStr ? parseInt(flipVStr, 10) !== 0 : false,
          clsn1: pendingClsn1.length > 0 ? [...pendingClsn1] : undefined,
          clsn2: pendingClsn2.length > 0 ? [...pendingClsn2] : undefined,
        };
        current.frames.push(frame);
        // Per-frame CLSN overrides are consumed after one frame
        inClsn1 = false;
        inClsn2 = false;
        pendingClsn1 = [];
        pendingClsn2 = [];
      }
    }
  }

  if (current) animations.push(current);

  return { animations };
}

/** Serialise an AIR file back to text. */
export function serialiseAir(airFile: AirFile): string {
  const lines: string[] = [];

  for (const anim of airFile.animations) {
    lines.push(`[Begin Action ${anim.actionNumber}]`);

    for (let i = 0; i < anim.frames.length; i++) {
      const frame = anim.frames[i]!;

      if (anim.loopStart === i) {
        lines.push('Loopstart');
      }

      if (frame.clsn1 && frame.clsn1.length > 0) {
        lines.push(`Clsn1: ${frame.clsn1.length}`);
        frame.clsn1.forEach((r, idx) => {
          lines.push(`Clsn1[${idx}] = ${r.x1},${r.y1},${r.x2},${r.y2}`);
        });
      }
      if (frame.clsn2 && frame.clsn2.length > 0) {
        lines.push(`Clsn2: ${frame.clsn2.length}`);
        frame.clsn2.forEach((r, idx) => {
          lines.push(`Clsn2[${idx}] = ${r.x1},${r.y1},${r.x2},${r.y2}`);
        });
      }

      const flipH = frame.flipH ? 1 : 0;
      const flipV = frame.flipV ? 1 : 0;
      lines.push(`${frame.group},${frame.image},${frame.offsetX},${frame.offsetY},${frame.duration},${flipH},${flipV}`);
    }

    lines.push('');
  }

  return lines.join('\r\n');
}

/** Validate an AIR file's syntax, returning a list of errors. */
export function validateAir(text: string): Array<{ line: number; message: string }> {
  const errors: Array<{ line: number; message: string }> = [];
  const rawLines = text.split(/\r?\n/);
  let inAction = false;
  const actionNumbers = new Set<number>();

  for (let i = 0; i < rawLines.length; i++) {
    const commentIdx = rawLines[i]!.indexOf(';');
    const line = (commentIdx >= 0 ? rawLines[i]!.slice(0, commentIdx) : rawLines[i]!).trim();
    if (line === '') continue;

    const actionMatch = line.match(/^\[Begin\s+Action\s+(\d+)\]/i);
    if (actionMatch) {
      const num = parseInt(actionMatch[1]!, 10);
      if (actionNumbers.has(num)) {
        errors.push({ line: i + 1, message: `Duplicate action number: ${num}` });
      }
      actionNumbers.add(num);
      inAction = true;
      continue;
    }

    if (/^\[End\s+Action\]/i.test(line)) {
      inAction = false;
      continue;
    }

    if (inAction && !line.startsWith('[') && !line.startsWith('Clsn') && !/^Loopstart$/i.test(line)) {
      const parts = line.split(',');
      if (parts.length < 5) {
        errors.push({ line: i + 1, message: `Frame line has fewer than 5 fields: "${line}"` });
      } else if (parts.slice(0, 5).some((p) => isNaN(parseInt(p.trim(), 10)))) {
        errors.push({ line: i + 1, message: `Non-numeric field in frame line: "${line}"` });
      }
    }
  }

  return errors;
}
