import { APP_CONTROL_TOOLS } from './app-control.js';
import { PROJECT_MANAGEMENT_TOOLS } from './project-management.js';
import { SPRITE_TOOLS } from './sprite-operations.js';
import { ANIMATION_TOOLS } from './animation-operations.js';
import { STATE_TOOLS } from './state-operations.js';
import { SOUND_TOOLS } from './sound-operations.js';
import { FILESYSTEM_TOOLS } from './filesystem-operations.js';
import { BATCH_TOOLS } from './batch-operations.js';

export const ALL_TOOL_DEFINITIONS = [
  ...APP_CONTROL_TOOLS,
  ...PROJECT_MANAGEMENT_TOOLS,
  ...SPRITE_TOOLS,
  ...ANIMATION_TOOLS,
  ...STATE_TOOLS,
  ...SOUND_TOOLS,
  ...FILESYSTEM_TOOLS,
  ...BATCH_TOOLS,
];
