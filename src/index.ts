#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.js';
import { logger } from './utils/logger.js';

// Side-effect: platform warning if not on Windows
import './config.js';

async function main() {
  const server = createServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  logger.info('FFS MCP server started on stdio transport');
}

main().catch((err: unknown) => {
  logger.error('Fatal error during startup', { error: err });
  process.exit(1);
});
