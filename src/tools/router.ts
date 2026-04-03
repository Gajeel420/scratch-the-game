import { McpError, ErrorCode } from '@modelcontextprotocol/sdk/types.js';
import { handleFfsLaunch, handleFfsIsRunning, handleFfsClose } from './app-control.js';
import {
  handleFfsOpenProject,
  handleFfsListRecentProjects,
  handleFfsGetProjectInfo,
} from './project-management.js';
import {
  handleFfsListSprites,
  handleFfsExtractSprites,
  handleFfsGetSpriteMetadata,
} from './sprite-operations.js';
import {
  handleFfsParseAir,
  handleFfsListAnimations,
  handleFfsCreateAnimation,
  handleFfsModifyAnimation,
  handleFfsValidateAir,
} from './animation-operations.js';
import {
  handleFfsParseCns,
  handleFfsListStates,
  handleFfsReadState,
  handleFfsModifyState,
} from './state-operations.js';
import {
  handleFfsListSounds,
  handleFfsExtractSounds,
} from './sound-operations.js';
import {
  handleFfsListCharacters,
  handleFfsCopyCharacter,
  handleFfsValidateStructure,
} from './filesystem-operations.js';
import {
  handleFfsBatchUpdatePalette,
  handleFfsValidateAll,
} from './batch-operations.js';

type ToolResult = {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
};

const TOOL_HANDLERS: Record<string, (args: unknown) => Promise<ToolResult>> = {
  // App control
  ffs_launch: handleFfsLaunch,
  ffs_is_running: handleFfsIsRunning,
  ffs_close: handleFfsClose,
  // Project management
  ffs_open_project: handleFfsOpenProject,
  ffs_list_recent_projects: handleFfsListRecentProjects,
  ffs_get_project_info: handleFfsGetProjectInfo,
  // Sprite operations
  ffs_list_sprites: handleFfsListSprites,
  ffs_extract_sprites: handleFfsExtractSprites,
  ffs_get_sprite_metadata: handleFfsGetSpriteMetadata,
  // Animation operations
  ffs_parse_air: handleFfsParseAir,
  ffs_list_animations: handleFfsListAnimations,
  ffs_create_animation: handleFfsCreateAnimation,
  ffs_modify_animation: handleFfsModifyAnimation,
  ffs_validate_air: handleFfsValidateAir,
  // State operations
  ffs_parse_cns: handleFfsParseCns,
  ffs_list_states: handleFfsListStates,
  ffs_read_state: handleFfsReadState,
  ffs_modify_state: handleFfsModifyState,
  // Sound operations
  ffs_list_sounds: handleFfsListSounds,
  ffs_extract_sounds: handleFfsExtractSounds,
  // Filesystem operations
  ffs_list_characters: handleFfsListCharacters,
  ffs_copy_character: handleFfsCopyCharacter,
  ffs_validate_structure: handleFfsValidateStructure,
  // Batch operations
  ffs_batch_update_palette: handleFfsBatchUpdatePalette,
  ffs_validate_all: handleFfsValidateAll,
};

export async function toolRouter(name: string, args: unknown): Promise<ToolResult> {
  const handler = TOOL_HANDLERS[name];
  if (!handler) {
    throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${name}`);
  }
  return handler(args);
}
