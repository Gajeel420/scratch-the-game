import fs from 'node:fs/promises';
import type { CnsFile, State, StateDef, StateController } from '../types/cns.js';

/** Parse a MUGEN CNS or CMD file. */
export async function parseCns(filePath: string): Promise<CnsFile> {
  const text = await fs.readFile(filePath, 'latin1');
  return parseCnsText(text);
}

export function parseCnsText(text: string): CnsFile {
  const lines = text.split(/\r?\n/);
  const states: State[] = [];
  const variables: Record<string, string> = {};

  let currentStateDef: StateDef | null = null;
  let currentControllers: StateController[] = [];
  let currentCtrl: StateController | null = null;

  function flushController() {
    if (currentCtrl && currentStateDef) {
      currentControllers.push(currentCtrl);
      currentCtrl = null;
    }
  }

  function flushState() {
    if (currentStateDef) {
      flushController();
      states.push({ stateDef: currentStateDef, controllers: currentControllers });
      currentStateDef = null;
      currentControllers = [];
    }
  }

  for (const rawLine of lines) {
    const commentIdx = rawLine.indexOf(';');
    const line = (commentIdx >= 0 ? rawLine.slice(0, commentIdx) : rawLine).trim();
    if (line === '') continue;

    // Section header
    if (line.startsWith('[')) {
      const sectionMatch = line.match(/^\[([^\]]+)\]/);
      if (!sectionMatch) continue;
      const sectionName = sectionMatch[1]!.trim();

      const statedefMatch = sectionName.match(/^Statedef\s+(-?\d+)/i);
      if (statedefMatch) {
        flushState();
        currentStateDef = {
          stateNumber: parseInt(statedefMatch[1]!, 10),
          type: 'S',
          movetype: 'I',
          physics: 'N',
          extra: {},
        };
        continue;
      }

      const stateMatch = sectionName.match(/^State\s+(-?\d+)(,.*)?/i);
      if (stateMatch && currentStateDef) {
        flushController();
        const label = stateMatch[2] ? stateMatch[2].replace(/^,\s*/, '') : undefined;
        currentCtrl = { type: 'Unknown', label, triggers: {}, params: {} };
        continue;
      }

      // Non-state section (e.g. [Data], [Velocity], etc.)
      flushState();
      continue;
    }

    // Key = value line
    const kvMatch = line.match(/^([^=]+)=(.*)$/);
    if (!kvMatch) continue;
    const key = kvMatch[1]!.trim().toLowerCase();
    const value = kvMatch[2]!.trim();

    if (currentCtrl) {
      if (key.startsWith('trigger')) {
        const triggers = currentCtrl.triggers;
        const existing = triggers[key];
        if (existing) {
          triggers[key] = [...(Array.isArray(existing) ? existing : [existing]), value];
        } else {
          triggers[key] = [value];
        }
        // Detect type from 'type' key
      } else if (key === 'type') {
        currentCtrl.type = value;
      } else {
        currentCtrl.params[key] = value;
      }
    } else if (currentStateDef) {
      switch (key) {
        case 'type': currentStateDef.type = value; break;
        case 'movetype': currentStateDef.movetype = value; break;
        case 'physics': currentStateDef.physics = value; break;
        case 'anim': currentStateDef.animNumber = value; break;
        case 'velset': currentStateDef.velSet = value; break;
        case 'ctrl': currentStateDef.ctrl = value; break;
        case 'poweradd': currentStateDef.powerAdd = value; break;
        case 'juggle': currentStateDef.juggle = value; break;
        case 'facep2': currentStateDef.facep2 = value; break;
        case 'hitdefpersist': currentStateDef.hitDefPersist = value; break;
        case 'movehitpersist': currentStateDef.moveHitPersist = value; break;
        case 'hitcountpersist': currentStateDef.hitCountPersist = value; break;
        case 'sprpriority': currentStateDef.sprPriority = value; break;
        default: currentStateDef.extra[key] = value;
      }
    } else {
      variables[key] = value;
    }
  }

  flushState();

  return { states, variables };
}

/** Serialise a CnsFile back to text. */
export function serialiseCns(cnsFile: CnsFile): string {
  const lines: string[] = [];

  for (const [key, value] of Object.entries(cnsFile.variables)) {
    lines.push(`${key} = ${value}`);
  }
  if (Object.keys(cnsFile.variables).length > 0) lines.push('');

  for (const state of cnsFile.states) {
    const sd = state.stateDef;
    lines.push(`[Statedef ${sd.stateNumber}]`);
    lines.push(`type = ${sd.type}`);
    lines.push(`movetype = ${sd.movetype}`);
    lines.push(`physics = ${sd.physics}`);
    if (sd.animNumber !== undefined) lines.push(`anim = ${sd.animNumber}`);
    if (sd.velSet !== undefined) lines.push(`velset = ${sd.velSet}`);
    if (sd.ctrl !== undefined) lines.push(`ctrl = ${sd.ctrl}`);
    if (sd.powerAdd !== undefined) lines.push(`poweradd = ${sd.powerAdd}`);
    if (sd.juggle !== undefined) lines.push(`juggle = ${sd.juggle}`);
    for (const [k, v] of Object.entries(sd.extra)) {
      lines.push(`${k} = ${v}`);
    }
    lines.push('');

    for (const ctrl of state.controllers) {
      lines.push(`[State ${sd.stateNumber}${ctrl.label ? `, ${ctrl.label}` : ''}]`);
      lines.push(`type = ${ctrl.type}`);
      for (const [tkey, tvals] of Object.entries(ctrl.triggers)) {
        for (const tval of tvals) {
          lines.push(`${tkey} = ${tval}`);
        }
      }
      for (const [pk, pv] of Object.entries(ctrl.params)) {
        lines.push(`${pk} = ${pv}`);
      }
      lines.push('');
    }
  }

  return lines.join('\r\n');
}
