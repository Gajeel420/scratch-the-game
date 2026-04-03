import { createLogger, format, transports } from 'winston';

/**
 * Logger that writes exclusively to stderr.
 * stdout is reserved for the MCP stdio transport protocol messages.
 */
export const logger = createLogger({
  level: process.env['LOG_LEVEL'] ?? 'info',
  format: format.combine(
    format.timestamp(),
    format.errors({ stack: true }),
    format.json(),
  ),
  transports: [
    new transports.Stream({ stream: process.stderr }),
  ],
});
