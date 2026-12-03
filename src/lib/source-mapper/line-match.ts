// Finds the template line that produced a rendered element. Pure: text in, line out.
import type { SourceConfidence } from '../../types.js';

/** What we know about the rendered element (read in the browser). */
export type ElementFingerprint = {
  tag: string;
  id: string | null;
  classes: string[];
  /** The element's own text (not its children's), whitespace collapsed. */
  text: string;
  /** Selected attributes from the DOM, e.g. type, name, href, src. */
  attributes: Record<string, string>;
};

/** DOM attributes compared with static template attributes. */
export const MATCH_ATTRIBUTES = [
  'type',
  'name',
  'href',
  'src',
  'alt',
  'placeholder',
  'role',
  'aria-label',
  'for',
  'title',
] as const;

export type TemplateTag = {
  tag: string;
  /** 1-based line within the template where the tag starts. */
  line: number;
  /** Plain `name="value"` attributes. */
  staticAttrs: Record<string, string>;
  /** Names of bound attributes: `[src]`, `:src`, `v-bind:src` -> `src`; `[class.x]` -> `class.x`. */
  boundAttrs: string[];
  /** Class names from `class="..."` and from class bindings. */
  classTokens: string[];
  /** Text right after the opening tag, up to the next tag. */
  text: string;
};

export type LineMatch = { line: number | null; confidence: SourceConfidence };

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Replace comments with spaces, keeping newlines so line numbers stay correct. */
const blankComments = (template: string): string =>
  template.replace(/<!--[\s\S]*?-->/g, (comment) => comment.replace(/[^\n]/g, ' '));

/** Index of the `>` that ends the tag starting at `start`, skipping quoted `>`. */
function tagEnd(template: string, start: number): number {
  let quote: string | null = null;
  for (let i = start; i < template.length; i += 1) {
    const ch = template[i];
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
}

const ATTRIBUTE = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
const CLASS_WORD = /[A-Za-z_][\w-]*/g;

function boundName(raw: string): string | null {
  if (raw.startsWith('[') && raw.endsWith(']')) return raw.slice(1, -1).replace(/^attr\./, '');
  if (raw.startsWith('v-bind:')) return raw.slice('v-bind:'.length);
  if (raw.startsWith(':')) return raw.slice(1);
  if (raw.startsWith('bind-')) return raw.slice('bind-'.length);
  return null;
}

/** Every opening tag in an Angular / Vue / HTML template. */
export function parseTemplateTags(template: string): TemplateTag[] {
  const text = blankComments(template);
  const tags: TemplateTag[] = [];
  const opening = /<([a-zA-Z][\w:-]*)/g;
  let match: RegExpExecArray | null;
  while ((match = opening.exec(text)) !== null) {
    const name = match[1] ?? '';
    const end = tagEnd(text, match.index + match[0].length);
    if (end === -1) break;
    const body = text.slice(match.index + match[0].length, end);
    const staticAttrs: Record<string, string> = {};
    const boundAttrs: string[] = [];
    const classTokens: string[] = [];

    for (const attr of body.matchAll(ATTRIBUTE)) {
      const raw = attr[1] ?? '';
      const value = attr[2] ?? attr[3] ?? attr[4] ?? '';
      const bound = boundName(raw);
      if (bound !== null) {
        boundAttrs.push(bound);
        if (bound.startsWith('class.')) classTokens.push(bound.slice('class.'.length));
        else if (bound === 'class' || bound === 'ngClass') {
          classTokens.push(...(value.match(CLASS_WORD) ?? []));
        }
      } else if (/^[A-Za-z][\w:.-]*$/.test(raw) && !raw.startsWith('v-')) {
        staticAttrs[raw.toLowerCase()] = value;
        if (raw === 'class') classTokens.push(...value.split(/\s+/).filter(Boolean));
      }
    }

    const nextTag = text.indexOf('<', end + 1);
    tags.push({
      tag: name.toLowerCase(),
      line: text.slice(0, match.index).split('\n').length,
      staticAttrs,
      boundAttrs,
      classTokens,
      text: collapse(text.slice(end + 1, nextTag === -1 ? undefined : nextTag)),
    });
    opening.lastIndex = end + 1;
  }
  return tags;
}

type Evaluation = { conflicts: number; score: number; classOk: boolean; textOk: boolean };

function evaluate(tag: TemplateTag, element: ElementFingerprint, classes: string[]): Evaluation {
  let score = 0;
  let conflicts = 0;

  const matchedClasses = classes.filter((c) => tag.classTokens.includes(c));
  score += matchedClasses.length * 3;
  const classOk = matchedClasses.length === classes.length;

  for (const [name, value] of Object.entries(element.attributes)) {
    const templateValue = tag.staticAttrs[name];
    if (templateValue === undefined) continue;
    if (templateValue === value) score += 2;
    else conflicts += 1;
  }

  // Interpolated text ({{ … }}) could be anything; only static text can disagree.
  const staticText = collapse(tag.text.replace(/\{\{[\s\S]*?\}\}/g, ' '));
  let textOk = true;
  if (element.text && staticText && !tag.text.includes('{{')) {
    textOk = element.text.includes(staticText) || staticText.includes(element.text);
    score += textOk ? 2 : 0;
  }
  if (!textOk) conflicts += 1;

  return { conflicts, score: score - conflicts * 5, classOk, textOk };
}

/**
 * The template line for `element` (1-based, within `template`) and how sure we are:
 * - high: a single tag matches the id, or a single tag matches tag + classes + text
 *   (+ static attributes);
 * - medium: several tags match; the best-scoring one is returned;
 * - low (line null): no tag of that kind matches.
 */
export function matchElementLine(template: string, element: ElementFingerprint): LineMatch {
  const tags = parseTemplateTags(template);
  const candidates = tags.filter((t) => t.tag === element.tag.toLowerCase());
  if (candidates.length === 0) return { line: null, confidence: 'low' };

  if (element.id) {
    const byId = candidates.filter((t) => t.staticAttrs.id === element.id);
    if (byId.length === 1 && byId[0]) return { line: byId[0].line, confidence: 'high' };
  }

  // Classes added at runtime (ng-*, state classes…) never appear in the template, so ignore them.
  const known = new Set(tags.flatMap((t) => t.classTokens));
  const classes = element.classes.filter((c) => known.has(c));

  const scored = candidates.map((tag) => ({ tag, ...evaluate(tag, element, classes) }));
  const full = scored.filter((s) => s.conflicts === 0 && s.classOk && s.textOk);
  if (full.length === 1 && full[0]) return { line: full[0].tag.line, confidence: 'high' };

  const pool = full.length > 0 ? full : scored.filter((s) => s.score > 0);
  if (pool.length === 0) return { line: null, confidence: 'low' };
  const best = pool.reduce((a, b) => (b.score > a.score ? b : a));
  return { line: best.tag.line, confidence: 'medium' };
}
