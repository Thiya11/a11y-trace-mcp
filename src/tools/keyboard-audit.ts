// MCP tool `keyboard_audit`: validate input -> runKeyboardAudit() -> JSON.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { checkAuditUrl } from '../lib/audit.js';
import { UserFacingError } from '../lib/errors.js';
import {
  runKeyboardAudit,
  type KeyboardAuditDeps,
  type KeyboardAuditOptions,
} from '../lib/keyboard/keyboard-audit.js';
import { toolError, toolSuccess } from '../lib/tool-response.js';

const DEFAULT_MAX_TABS = 200;
const MAX_MAX_TABS = 5000;
const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_TIMEOUT_MS = 600_000;

export const keyboardAuditInputShape = {
  url: z.string().describe('Page URL, e.g. http://localhost:4200/login (file:// also works)'),
  maxTabs: z
    .number()
    .int()
    .positive()
    .max(MAX_MAX_TABS)
    .optional()
    .describe('Safety limit on Tab presses. Default: 200'),
  waitFor: z.string().min(1).optional().describe('CSS selector to wait for before starting'),
  screenshots: z.boolean().optional().describe('Screenshot each problem element. Default: true'),
  timeoutMs: z
    .number()
    .int()
    .positive()
    .max(MAX_TIMEOUT_MS)
    .optional()
    .describe('Max time to load the page, in ms. Default: 30000'),
};

export const keyboardAuditInputSchema = z
  .object(keyboardAuditInputShape)
  .superRefine((input, ctx) => {
    const problem = checkAuditUrl(input.url);
    if (problem) ctx.addIssue({ code: 'custom', message: problem, path: ['url'] });
  })
  .transform((input): KeyboardAuditOptions => ({
    url: input.url,
    maxTabs: input.maxTabs ?? DEFAULT_MAX_TABS,
    screenshots: input.screenshots ?? true,
    timeoutMs: input.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    ...(input.waitFor !== undefined && { waitFor: input.waitFor }),
  }));

function inputError(error: z.ZodError): UserFacingError {
  const [first] = error.issues;
  if (!first) return new UserFacingError('Invalid input.');
  if (first.code === 'custom') return new UserFacingError(first.message);
  const field = first.path.join('.') || 'input';
  return new UserFacingError(`Invalid input for ${field}: ${first.message}`);
}

export async function handleKeyboardAudit(
  args: unknown,
  deps: KeyboardAuditDeps,
): Promise<CallToolResult> {
  const parsed = keyboardAuditInputSchema.safeParse(args ?? {});
  if (!parsed.success) return toolError(inputError(parsed.error));
  try {
    return toolSuccess(await runKeyboardAudit(parsed.data, deps));
  } catch (error) {
    return toolError(error);
  }
}

export function registerKeyboardAuditTool(server: McpServer, deps: KeyboardAuditDeps): void {
  server.registerTool(
    'keyboard_audit',
    {
      title: 'Keyboard / focus audit',
      description:
        'Simulate a keyboard-only user: press Tab through the page and report focus problems ' +
        'axe-core cannot detect: clickable elements keyboard users cannot reach, keyboard traps, ' +
        'missing focus indicators, confusing focus order and focused elements that are hidden. ' +
        'Returns an AuditResult with focusPath (selectors in the order they got focus) and saves ' +
        'it under a11y-reports/results/.',
      inputSchema: keyboardAuditInputShape,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    (args) => handleKeyboardAudit(args, deps),
  );
}
