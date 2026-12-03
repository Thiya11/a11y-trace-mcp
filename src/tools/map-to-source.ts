// MCP tool `map_to_source`: validate input -> runMapToSource() -> JSON.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { checkAuditUrl } from '../lib/audit.js';
import { UserFacingError } from '../lib/errors.js';
import {
  runMapToSource,
  type MapToSourceDeps,
  type MapToSourceOptions,
} from '../lib/source-mapper/map-to-source.js';
import { toolError, toolSuccess } from '../lib/tool-response.js';

const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_TIMEOUT_MS = 600_000;

export const mapToSourceInputShape = {
  url: z.string().describe('Page URL; the app must run in dev mode (ng serve / npm run dev)'),
  selectors: z.array(z.string()).optional().describe('Selectors to map'),
  resultFile: z
    .string()
    .optional()
    .describe('Saved result file: maps every issue and writes sourceFile into it'),
  projectDir: z
    .string()
    .optional()
    .describe('Folder to search, inside the project. Default: the project root'),
  timeoutMs: z
    .number()
    .int()
    .positive()
    .max(MAX_TIMEOUT_MS)
    .optional()
    .describe('Max time to load the page, in ms. Default: 30000'),
};

export const mapToSourceInputSchema = z
  .object(mapToSourceInputShape)
  .superRefine((input, ctx) => {
    const problem = checkAuditUrl(input.url);
    if (problem) {
      ctx.addIssue({ code: 'custom', message: problem, path: ['url'] });
      return;
    }
    if ((input.selectors === undefined) === (input.resultFile === undefined)) {
      ctx.addIssue({ code: 'custom', message: 'Provide exactly one of selectors or resultFile.' });
      return;
    }
    if (input.selectors?.filter(Boolean).length === 0) {
      ctx.addIssue({
        code: 'custom',
        message: 'Provide at least one selector.',
        path: ['selectors'],
      });
    }
  })
  .transform((input): MapToSourceOptions => ({
    url: input.url,
    source:
      input.resultFile !== undefined
        ? { resultFile: input.resultFile }
        : { selectors: [...new Set((input.selectors ?? []).filter(Boolean))] },
    projectDir: input.projectDir ?? '.',
    timeoutMs: input.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  }));

function inputError(error: z.ZodError): UserFacingError {
  const [first] = error.issues;
  if (!first) return new UserFacingError('Invalid input.');
  if (first.code === 'custom') return new UserFacingError(first.message);
  const field = first.path.join('.') || 'input';
  return new UserFacingError(`Invalid input for ${field}: ${first.message}`);
}

export async function handleMapToSource(
  args: unknown,
  deps: MapToSourceDeps,
): Promise<CallToolResult> {
  const parsed = mapToSourceInputSchema.safeParse(args ?? {});
  if (!parsed.success) return toolError(inputError(parsed.error));
  try {
    return toolSuccess(await runMapToSource(parsed.data, deps));
  } catch (error) {
    return toolError(error);
  }
}

export function registerMapToSourceTool(server: McpServer, deps: MapToSourceDeps): void {
  server.registerTool(
    'map_to_source',
    {
      title: 'Map issues to Angular / Vue source files',
      description:
        'Map elements on a running Angular or Vue 3 page (dev mode: ng serve / npm run dev) back ' +
        'to the component file and template line that produced them. Give selectors, or a ' +
        'resultFile from audit / keyboard_audit to fill in sourceFile and sourceConfidence for ' +
        'every issue in that file. Returns one entry per selector with framework, component, ' +
        'sourceFile (path:line) and confidence.',
      inputSchema: mapToSourceInputShape,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    },
    (args) => handleMapToSource(args, deps),
  );
}
