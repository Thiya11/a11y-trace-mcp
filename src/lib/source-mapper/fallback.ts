// Fallback when there is no dev-mode info: search every template in the project.
// Results are always reported with low confidence.
import { extractAngularTemplate } from './angular.js';
import { matchElementLine, type ElementFingerprint } from './line-match.js';
import type { ProjectFiles } from './project-files.js';
import { extractVueTemplate } from './vue.js';

type Template = { template: string; lineOffset: number };

/** All templates in a file: the whole .html, a .vue <template> block, inline Angular templates. */
function templatesIn(file: string, source: string): Template[] {
  if (file.endsWith('.html')) return [{ template: source, lineOffset: 1 }];
  if (file.endsWith('.vue')) {
    const block = extractVueTemplate(source);
    return block ? [block] : [];
  }
  if (!source.includes('@Component')) return [];
  const templates: Template[] = [];
  for (const selector of source.matchAll(/\bselector\s*:\s*['"`]([^'"`]+)['"`]/g)) {
    const ref = extractAngularTemplate(source, { className: null, selector: selector[1] ?? null });
    if (ref?.kind === 'inline')
      templates.push({ template: ref.template, lineOffset: ref.lineOffset });
  }
  return templates;
}

const RANK = { high: 2, medium: 1, low: 0 } as const;

/** Best match across the project, or null. Ties go to the first file in path order. */
export async function fallbackSearch(
  files: ProjectFiles,
  element: ElementFingerprint,
): Promise<{ file: string; line: number } | null> {
  let best: { file: string; line: number; rank: number } | null = null;
  for (const file of files.files) {
    const source = await files.read(file);
    if (!source) continue;
    for (const { template, lineOffset } of templatesIn(file, source)) {
      const match = matchElementLine(template, element);
      if (match.line === null) continue;
      const rank = RANK[match.confidence];
      if (!best || rank > best.rank) best = { file, line: lineOffset + match.line - 1, rank };
    }
  }
  return best && { file: best.file, line: best.line };
}
