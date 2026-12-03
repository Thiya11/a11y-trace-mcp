// Shapes every tool's reply: JSON text on success, `{ "error": "<how to fix>" }` with isError on failure.
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { UserFacingError } from './errors.js';

function jsonText(data: unknown): CallToolResult['content'] {
  return [{ type: 'text', text: JSON.stringify(data, null, 2) }];
}

export function toolSuccess(data: unknown): CallToolResult {
  return { content: jsonText(data) };
}

/** Never throws. Expected problems keep their message; anything else is logged to stderr as a bug. */
export function toolError(error: unknown): CallToolResult {
  let message: string;
  if (error instanceof UserFacingError) {
    message = error.message;
  } else {
    console.error('a11y-trace-mcp: unexpected error:', error);
    const detail = error instanceof Error ? error.message : String(error);
    message = `Unexpected error: ${detail}. Please report this as a bug.`;
  }
  return { content: jsonText({ error: message }), isError: true };
}
