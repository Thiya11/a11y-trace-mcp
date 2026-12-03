// Safe path handling: only ever touch files inside the user's project.
import { realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve } from 'node:path';

/**
 * `\` -> `/` on every OS, so Windows-style paths (common from Windows users and LLMs) also work
 * on Linux/macOS, where `\` would otherwise be read as part of a file name.
 */
export const toForwardSlashes = (path: string): string => path.replaceAll('\\', '/');

function isInside(root: string, target: string): boolean {
  const rel = relative(root, target);
  return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

/**
 * Absolute path of an existing file inside `projectDir` (optionally inside its `subDir`),
 * or null if it is missing, a folder, or outside. Real paths (symlinks resolved) are used
 * for the check; the returned path keeps the caller's spelling.
 */
export async function resolveProjectFile(
  filePath: string,
  projectDir: string,
  subDir?: string,
): Promise<string | null> {
  const absolute = resolve(projectDir, toForwardSlashes(filePath));
  try {
    const root = await realpath(resolve(projectDir, subDir ?? '.'));
    if (!isInside(root, await realpath(absolute))) return null;
    return (await stat(absolute)).isFile() ? absolute : null;
  } catch {
    return null;
  }
}
