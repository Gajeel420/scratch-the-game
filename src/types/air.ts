import type { AirFrame } from './mugen.js';

export interface Animation {
  actionNumber: number;
  frames: AirFrame[];
  /** Index of the frame where the animation loops back to (0-based), -1 = no loop */
  loopStart: number;
}

export interface AirFile {
  animations: Animation[];
}
