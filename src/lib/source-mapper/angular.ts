// Angular: from the owning component (class name / selector) to its template text.
import { dirname, resolve } from 'node:path';
import type { ProjectFiles } from './project-files.js';

export type AngularOwner = { className: string | null; selector: string | null };

export type AngularTemplateRef =
  | { kind: 'url'; url: string }
  /** `lineOffset`: file line where the template text starts (template line 1). */
  | { kind: 'inline'; template: string; lineOffset: number };

export type ResolvedTemplate = {
  /** Absolute path of the file holding the template (.html, or the .ts for inline templates). */
  file: string;
  template: string;
  /** File line of template line 1. */
  lineOffset: number;
  /** Component name as written in the source. */
  component: string;
};

/**
 * Names to search for. Dev builds rename `LoginForm` to `_LoginForm` (and to `_Header2` for
 * duplicate names), so try the cleaned-up name first.
 */
export function angularClassNames(constructorName: string): string[] {
  const names: string[] = [];
  const add = (name: string): void => {
    if (name && !names.includes(name)) names.push(name);
  };
  const withoutUnderscore = constructorName.replace(/^_+/, '');
  add(withoutUnderscore);
  add(constructorName);
  if (withoutUnderscore !== constructorName) add(withoutUnderscore.replace(/\d+$/, ''));
  return names;
}

const lineOf = (text: string, index: number): number => text.slice(0, index).split('\n').length;

/** Index just after the `)` that closes the `(` at `open`, skipping strings and template literals. */
function closingParen(source: string, open: number): number {
  let depth = 0;
  for (let i = open; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === '"' || ch === "'" || ch === '`') {
      const end = stringEnd(source, i);
      if (end === -1) return -1;
      i = end;
    } else if (ch === '(') {
      depth += 1;
    } else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
  }
  return -1;
}

/** Index of the quote that closes the string starting at `start`. */
function stringEnd(source: string, start: number): number {
  const quote = source[start];
  for (let i = start + 1; i < source.length; i += 1) {
    if (source[i] === '\\') i += 1;
    else if (source[i] === quote) return i;
  }
  return -1;
}

/** The template (url or inline) of the @Component whose class or selector matches. */
export function extractAngularTemplate(
  source: string,
  want: { className: string | null; selector: string | null },
): AngularTemplateRef | null {
  const decorator = /@Component\s*\(/g;
  let match: RegExpExecArray | null;
  while ((match = decorator.exec(source)) !== null) {
    const open = match.index + match[0].length - 1;
    const close = closingParen(source, open);
    if (close === -1) return null;
    const body = source.slice(open, close);
    const className = /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([\w$]+)/.exec(
      source.slice(close),
    )?.[1];
    const selector = /\bselector\s*:\s*['"`]([^'"`]+)['"`]/.exec(body)?.[1];
    const matches =
      (want.selector !== null && selector === want.selector) ||
      (want.className !== null && className === want.className);
    if (!matches) continue;

    const url = /\btemplateUrl\s*:\s*['"`]([^'"`]+)['"`]/.exec(body)?.[1];
    if (url) return { kind: 'url', url };
    const inline = /\btemplate\s*:\s*(['"`])/.exec(body);
    if (inline) {
      const quoteAt = open + inline.index + inline[0].length - 1;
      const end = stringEnd(source, quoteAt);
      if (end === -1) return null;
      return {
        kind: 'inline',
        template: source.slice(quoteAt + 1, end),
        lineOffset: lineOf(source, quoteAt),
      };
    }
    return null;
  }
  return null;
}

/** Finds the component in the project's .ts files and returns its template text. */
export async function resolveAngularTemplate(
  files: ProjectFiles,
  owner: AngularOwner,
): Promise<ResolvedTemplate | null> {
  const classNames = owner.className ? angularClassNames(owner.className) : [];
  const tsFiles = files.files.filter((f) => f.endsWith('.ts'));
  // Try the selector first (unique per app), then each candidate class name.
  const attempts: { className: string | null; selector: string | null }[] = [
    ...(owner.selector ? [{ className: null, selector: owner.selector }] : []),
    ...classNames.map((className) => ({ className, selector: null })),
  ];

  for (const want of attempts) {
    for (const file of tsFiles) {
      const source = await files.read(file);
      if (!source?.includes('@Component')) continue;
      const ref = extractAngularTemplate(source, want);
      if (!ref) continue;
      const component = componentName(source, owner, classNames);
      if (ref.kind === 'inline') {
        return { file, template: ref.template, lineOffset: ref.lineOffset, component };
      }
      const templateFile = resolve(dirname(file), ref.url);
      const template = await files.read(templateFile);
      if (template === null) return null;
      return { file: templateFile, template, lineOffset: 1, component };
    }
  }
  return null;
}

/** The class name as written in the source, falling back to the cleaned-up runtime name. */
function componentName(source: string, owner: AngularOwner, classNames: string[]): string {
  for (const name of classNames) {
    if (new RegExp(`class\\s+${name.replace(/\$/g, '\\$')}\\b`).test(source)) return name;
  }
  return classNames[0] ?? owner.selector ?? 'unknown';
}
