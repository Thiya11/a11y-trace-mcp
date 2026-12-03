// MCP tool `audit`: validate input -> runAudit() -> JSON.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { checkAuditUrl, runAudit, type AuditDeps, type AuditOptions } from '../lib/audit.js';
import { DEFAULT_TAGS } from '../lib/axe-runner.js';
import { UserFacingError } from '../lib/errors.js';
import { toolError, toolSuccess } from '../lib/tool-response.js';

const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_TIMEOUT_MS = 600_000;
const EXACTLY_ONE = 'Provide exactly one of url, filePath or html.';

/** Field shapes — also shown to the client as the tool's JSON schema. */
export const auditInputShape = {
  url: z.string().optional().describe('Page URL, e.g. http://localhost:4200/login'),
  filePath: z.string().optional().describe('Path to an .html file inside the project'),
  html: z.string().optional().describe('Raw HTML string'),
  tags: z
    .array(z.string().min(1))
    .min(1)
    .optional()
    .describe('axe/WCAG tags to run, e.g. ["wcag2aa"]. Default: wcag2a, wcag2aa, wcag22aa'),
  screenshots: z.boolean().optional().describe('Take element screenshots. Default: true'),
  waitFor: z
    .string()
    .min(1)
    .optional()
    .describe('CSS selector to wait for before auditing (for SPAs that render late)'),
  timeoutMs: z
    .number()
    .int()
    .positive()
    .max(MAX_TIMEOUT_MS)
    .optional()
    .describe('Max time to load the page, in ms. Default: 30000'),
};

const provided = (value: string | undefined): value is string =>
  value !== undefined && value !== '';

/** Full validation: field types, exactly one source, URL protocol, defaults. */
export const auditInputSchema = z
  .object(auditInputShape)
  .superRefine((input, ctx) => {
    const sources = [input.url, input.filePath, input.html].filter(provided);
    if (sources.length !== 1) {
      ctx.addIssue({ code: 'custom', message: EXACTLY_ONE });
      return;
    }
    if (provided(input.url)) {
      const problem = checkAuditUrl(input.url);
      if (problem) ctx.addIssue({ code: 'custom', message: problem, path: ['url'] });
    }
  })
  .transform((input): AuditOptions => {
    const source = provided(input.url)
      ? { url: input.url }
      : provided(input.filePath)
        ? { filePath: input.filePath }
        : { html: input.html ?? '' };
    return {
      source,
      tags: input.tags ?? [...DEFAULT_TAGS],
      screenshots: input.screenshots ?? true,
      timeoutMs: input.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      ...(input.waitFor !== undefined && { waitFor: input.waitFor }),
    };
  });

function inputError(error: z.ZodError): UserFacingError {
  const [first] = error.issues;
  if (!first) return new UserFacingError('Invalid input.');
  if (first.code === 'custom') return new UserFacingError(first.message);
  const field = first.path.join('.') || 'input';
  return new UserFacingError(`Invalid input for ${field}: ${first.message}`);
}

export async function handleAudit(args: unknown, deps: AuditDeps): Promise<CallToolResult> {
  const parsed = auditInputSchema.safeParse(args ?? {});
  if (!parsed.success) return toolError(inputError(parsed.error));
  try {
    return toolSuccess(await runAudit(parsed.data, deps));
  } catch (error) {
    return toolError(error);
  }
}

export function registerAuditTool(server: McpServer, deps: AuditDeps): void {
  server.registerTool(
    'audit',
    {
      title: 'Accessibility audit (axe-core)',
      description:
        'Audit a web page, an HTML file in the project, or an HTML string for accessibility issues ' +
        'using axe-core in headless Chromium. Provide exactly one of url, filePath or html. ' +
        'Returns an AuditResult (issues sorted by severity, with WCAG criteria, fixes and element ' +
        'screenshots) and saves it under a11y-reports/results/.',
      inputSchema: auditInputShape,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    (args) => handleAudit(args, deps),
  );
}
