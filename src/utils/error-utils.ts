import { McpError, ErrorCode } from '@modelcontextprotocol/sdk/types.js';

export class FfsError extends Error {
  constructor(
    message: string,
    public readonly code: string = 'FFS_ERROR',
  ) {
    super(message);
    this.name = 'FfsError';
  }
}

export class FileNotFoundError extends FfsError {
  constructor(path: string) {
    super(`File not found: ${path}`, 'FILE_NOT_FOUND');
    this.name = 'FileNotFoundError';
  }
}

export class ParseError extends FfsError {
  constructor(path: string, detail: string) {
    super(`Failed to parse ${path}: ${detail}`, 'PARSE_ERROR');
    this.name = 'ParseError';
  }
}

export class UnsupportedFormatError extends FfsError {
  constructor(detail: string) {
    super(`Unsupported format: ${detail}`, 'UNSUPPORTED_FORMAT');
    this.name = 'UnsupportedFormatError';
  }
}

/**
 * Convert any error into an MCP tool error response.
 */
export function toMcpError(err: unknown): McpError {
  if (err instanceof McpError) return err;
  const message = err instanceof Error ? err.message : String(err);
  return new McpError(ErrorCode.InternalError, message);
}

/**
 * Return a standardised MCP tool result with an error message.
 */
export function errorResult(err: unknown): { content: Array<{ type: 'text'; text: string }>; isError: true } {
  const message = err instanceof Error ? err.message : String(err);
  return {
    content: [{ type: 'text', text: `Error: ${message}` }],
    isError: true,
  };
}
