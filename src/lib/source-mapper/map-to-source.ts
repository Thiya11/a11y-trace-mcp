// The map_to_source flow (SPEC section 4): load page -> owning component -> template line.
import { stat, realpath } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';
import type { AuditResult, SourceConfidence } from '../../types.js';
import { checkAuditUrl } from '../audit.js';
import { launchChromium, loadPage, withBrowser, type LaunchBrowser } from '../browser.js';
import { UserFacingError } from '../errors.js';
import { resolveProjectFile } from '../project-path.js';
import {
  loadAuditResult,
  ResultFileError,
  RESULTS_DIR,
  updateAuditResult,
} from '../result-file.js';
import { resolveAngularTemplate, type ResolvedTemplate } from './angular.js';
import { fallbackSearch } from './fallback.js';
import { MATCH_ATTRIBUTES, matchElementLine, type ElementFingerprint } from './line-match.js';
import { collectMappingInfo, type ElementInfo, type Framework } from './page-info.js';
import { listProjectFiles, MAX_FILES, type ProjectFiles } from './project-files.js';
import { extractVueTemplate, resolveVueFile } from './vue.js';

export const DEV_MODE_MESSAGE =
  'No dev-mode info found. Run the app with `ng serve` / `npm run dev`, not a production build.';
export const NO_FRAMEWORK_NOTE =
  'No Angular or Vue app found on the page; used a text search of the project (low confidence).';

export type MapToSourceOptions = {
  url: string;
  source: { selectors: string[] } | { resultFile: string };
  /** Folder to search, relative to the project root. */
  projectDir: string;
  timeoutMs: number;
};

export type MapToSourceDeps = {
  /** Project root (where Claude Code runs): reports live here; projectDir must be inside it. */
  projectDir: string;
  launchBrowser?: LaunchBrowser;
};

export type SourceMapping = {
  selector: string;
  framework: Framework;
  component: string | null;
  /** `path:line` (or just `path` when no line matched), relative to the project root. */
  sourceFile: string | null;
  confidence: SourceConfidence;
};

export type MapToSourceResult = {
  mappings: SourceMapping[];
  updatedResultFile: string | null;
  notes: string[];
};

async function resolveSearchDir(root: string, projectDir: string): Promise<string> {
  const notFound = new UserFacingError(
    `Project folder not found: ${projectDir}. Use a folder inside the project.`,
  );
  try {
    const realRoot = await realpath(root);
    const dir = await realpath(resolve(root, projectDir.replaceAll('\\', '/')));
    const rel = relative(realRoot, dir);
    if (rel.startsWith('..') || isAbsolute(rel)) throw notFound;
    if (!(await stat(dir)).isDirectory()) throw notFound;
    return resolve(root, projectDir.replaceAll('\\', '/'));
  } catch {
    throw notFound;
  }
}

/** Template for the element's owning component, via dev-mode info. */
async function ownerTemplate(
  info: ElementInfo,
  files: ProjectFiles,
): Promise<ResolvedTemplate | null> {
  const { owner } = info;
  if (!owner) return null;
  if (owner.kind === 'angular') return resolveAngularTemplate(files, owner);
  if (!owner.file) return null;
  const file = await resolveVueFile(owner.file, files);
  const source = file && (await files.read(file));
  const block = source ? extractVueTemplate(source) : null;
  if (!file || !block) return null;
  const component =
    owner.name ??
    file
      .split(/[\\/]/)
      .pop()
      ?.replace(/\.vue$/, '') ??
    'unknown';
  return { file, template: block.template, lineOffset: block.lineOffset, component };
}

export async function runMapToSource(
  options: MapToSourceOptions,
  deps: MapToSourceDeps,
): Promise<MapToSourceResult> {
  const root = deps.projectDir;
  const { launchBrowser = launchChromium } = deps;
  const notes: string[] = [];

  // Check every input before starting a browser.
  const problem = checkAuditUrl(options.url);
  if (problem) throw new UserFacingError(problem);
  const searchDir = await resolveSearchDir(root, options.projectDir);

  let result: { path: string; data: AuditResult } | null = null;
  let selectors: string[];
  if ('resultFile' in options.source) {
    const path = await resolveProjectFile(options.source.resultFile, root, RESULTS_DIR);
    if (!path) {
      throw new ResultFileError(
        `Result file not found: ${options.source.resultFile}. Run audit first.`,
      );
    }
    const data = await loadAuditResult(path, root);
    result = { path, data };
    selectors = [...new Set(data.issues.map((i) => i.selector))];
    if (data.url !== options.url) {
      notes.push(`The result file is for ${data.url}, but ${options.url} was mapped.`);
    }
  } else {
    selectors = options.source.selectors;
  }

  const files = await listProjectFiles(searchDir);
  if (files.capped) {
    notes.push(`Searched only the first ${MAX_FILES} source files in ${options.projectDir}.`);
  }
  const toRootPath = (file: string): string => relative(root, file).replaceAll('\\', '/');

  const page = await withBrowser(launchBrowser, async (browser) => {
    const tab = await browser.newPage();
    await loadPage(tab, { kind: 'url', url: options.url }, options.url, {
      timeoutMs: options.timeoutMs,
    });
    return tab.evaluate(collectMappingInfo, { selectors, attributes: MATCH_ATTRIBUTES });
  });

  if (page.framework !== 'unknown' && !page.devInfo) notes.unshift(DEV_MODE_MESSAGE);
  if (page.framework === 'unknown' && page.elements.some(Boolean)) notes.push(NO_FRAMEWORK_NOTE);

  const fallback = async (fingerprint: ElementFingerprint): Promise<string | null> => {
    const found = await fallbackSearch(files, fingerprint);
    return found && `${toRootPath(found.file)}:${found.line}`;
  };

  const mappings: SourceMapping[] = [];
  for (const [index, selector] of selectors.entries()) {
    const info = page.elements[index] ?? null;
    const base = { selector, framework: page.framework };
    if (!info) {
      mappings.push({ ...base, component: null, sourceFile: null, confidence: 'low' });
      continue;
    }
    const template = page.devInfo ? await ownerTemplate(info, files) : null;
    if (!template) {
      mappings.push({
        ...base,
        component: null,
        sourceFile: await fallback(info.fingerprint),
        confidence: 'low',
      });
      continue;
    }
    const match = matchElementLine(template.template, info.fingerprint);
    const path = toRootPath(template.file);
    mappings.push({
      ...base,
      component: template.component,
      sourceFile: match.line === null ? path : `${path}:${template.lineOffset + match.line - 1}`,
      confidence: match.confidence,
    });
  }

  let updatedResultFile: string | null = null;
  if (result && 'resultFile' in options.source) {
    const bySelector = new Map(mappings.map((m) => [m.selector, m]));
    const updated: AuditResult = {
      ...result.data,
      issues: result.data.issues.map((issue) => {
        const mapping = bySelector.get(issue.selector);
        return mapping
          ? { ...issue, sourceFile: mapping.sourceFile, sourceConfidence: mapping.confidence }
          : issue;
      }),
    };
    await updateAuditResult(result.path, updated);
    updatedResultFile = options.source.resultFile;
  }

  return { mappings, updatedResultFile, notes };
}
