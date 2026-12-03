// MCP tool `export_report`: validate input -> exportReport() -> JSON.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { UserFacingError } from '../lib/errors.js';
import {
  exportReport,
  REPORT_FORMATS,
  type ExportDeps,
  type ExportOptions,
  type ReportFormat,
} from '../lib/export-report.js';
import { toolError, toolSuccess } from '../lib/tool-response.js';

const SUPPORTED_FORMATS = 'Supported formats: xlsx, md.';

// Formats are plain strings here (not an enum) so an unknown format reaches our own
// validation and gets the spec's message instead of the SDK's generic one.
export const exportReportInputShape = {
  resultFiles: z
    .array(z.string().min(1))
    .describe('Paths from the resultFile of audit / keyboard_audit results'),
  formats: z
    .array(z.string())
    .optional()
    .describe('Report formats: "xlsx" and/or "md". Default: both'),
  title: z.string().min(1).optional().describe('Report title. Default: the audited URL'),
};

const isFormat = (value: string): value is ReportFormat =>
  (REPORT_FORMATS as readonly string[]).includes(value);

export const exportReportInputSchema = z
  .object(exportReportInputShape)
  .superRefine((input, ctx) => {
    if (input.resultFiles.length === 0) {
      ctx.addIssue({ code: 'custom', message: 'Provide at least one result file.' });
    }
    if (
      input.formats !== undefined &&
      (input.formats.length === 0 || !input.formats.every(isFormat))
    ) {
      ctx.addIssue({ code: 'custom', message: SUPPORTED_FORMATS, path: ['formats'] });
    }
  })
  .transform((input): ExportOptions => ({
    resultFiles: [...new Set(input.resultFiles)],
    formats: [...new Set((input.formats ?? REPORT_FORMATS).filter(isFormat))],
    ...(input.title !== undefined && { title: input.title }),
  }));

function inputError(error: z.ZodError): UserFacingError {
  const [first] = error.issues;
  if (!first) return new UserFacingError('Invalid input.');
  if (first.code === 'custom') return new UserFacingError(first.message);
  const field = first.path.join('.') || 'input';
  return new UserFacingError(`Invalid input for ${field}: ${first.message}`);
}

export async function handleExportReport(args: unknown, deps: ExportDeps): Promise<CallToolResult> {
  const parsed = exportReportInputSchema.safeParse(args ?? {});
  if (!parsed.success) return toolError(inputError(parsed.error));
  try {
    return toolSuccess(await exportReport(parsed.data, deps));
  } catch (error) {
    return toolError(error);
  }
}

export function registerExportReportTool(server: McpServer, deps: ExportDeps): void {
  server.registerTool(
    'export_report',
    {
      title: 'Export accessibility report (Excel / Markdown)',
      description:
        'Turn one or more saved audit results (the resultFile from audit / keyboard_audit) into ' +
        'shareable report files in a11y-reports/: Excel (Summary + Issues sheets, coloured ' +
        'severities, embedded screenshots) and/or Markdown. Duplicate issues are merged.',
      inputSchema: exportReportInputShape,
      annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    },
    (args) => handleExportReport(args, deps),
  );
}
