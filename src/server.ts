import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { ALL_TOOL_DEFINITIONS } from './tools/index.js';
import { toolRouter } from './tools/router.js';
import { logger } from './utils/logger.js';

export function createServer(): Server {
  const server = new Server(
    { name: 'ffs-mcp-server', version: '0.1.0' },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    logger.debug('list_tools requested', { toolCount: ALL_TOOL_DEFINITIONS.length });
    return { tools: ALL_TOOL_DEFINITIONS };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    logger.debug('call_tool', { name, args });
    const result = await toolRouter(name, args ?? {});
    return result;
  });

  return server;
}
