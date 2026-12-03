// Vue: from a component's __file to its <template> block.
import { isAbsolute, relative, resolve } from 'node:path';
import type { ProjectFiles } from './project-files.js';

/** The top-level <template> block of a .vue file, and the file line where it starts. */
export function extractVueTemplate(
  source: string,
): { template: string; lineOffset: number } | null {
  const open = /^<template(\s[^>]*)?>/m.exec(source);
  if (!open) return null;
  const contentStart = open.index + open[0].length;
  // The block ends at the last </template> that starts a line (nested ones are indented).
  const closings = [...source.slice(contentStart).matchAll(/^<\/template>/gm)];
  const last = closings.at(-1);
  if (!last) return null;
  return {
    // Keep the rest of the opening tag's line so template line 1 = the <template> line.
    template: source.slice(contentStart, contentStart + last.index),
    lineOffset: source.slice(0, open.index).split('\n').length,
  };
}

const segments = (path: string): string[] => path.replaceAll('\\', '/').split('/').filter(Boolean);

/**
 * Turns a component's `__file` into a project file. Inside the project it is used directly;
 * otherwise (e.g. built on another machine) the project file with the longest matching ending
 * of at least two path parts is used. Only files the project listing allows are returned.
 */
export async function resolveVueFile(
  fileFromPage: string,
  files: ProjectFiles,
): Promise<string | null> {
  const vueFiles = files.files.filter((f) => f.endsWith('.vue'));
  const normalized = fileFromPage.replaceAll('\\', '/');

  if (isAbsolute(normalized) || /^[A-Za-z]:\//.test(normalized)) {
    const abs = resolve(normalized);
    const rel = relative(files.root, abs);
    const direct = vueFiles.find((f) => f.toLowerCase() === abs.toLowerCase());
    if (direct && !rel.startsWith('..')) return direct;
  }

  const wanted = segments(normalized);
  for (let take = wanted.length; take >= 2; take -= 1) {
    const ending = wanted.slice(-take).join('/');
    const found = vueFiles.find((f) => {
      const rel = files.relativePath(f);
      return rel === ending || rel.endsWith(`/${ending}`);
    });
    if (found) return found;
  }
  return null;
}
