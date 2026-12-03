// Lists and reads the project's template/source files — and nothing outside the project.
import { lstat, readdir, readFile } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';

export const SOURCE_EXTENSIONS = ['.ts', '.html', '.vue'] as const;
export const MAX_FILES = 5000;
export const MAX_FILE_BYTES = 1_000_000;

/** Folders that never hold the app's own source templates. */
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.angular',
  '.nx',
  '.next',
  '.nuxt',
  '.svelte-kit',
  'coverage',
  'build',
  'a11y-reports',
]);
const isSkipped = (name: string): boolean =>
  SKIP_DIRS.has(name) || name.startsWith('dist') || (name.startsWith('.') && name !== '.');

export type ProjectFiles = {
  root: string;
  /** Absolute paths, sorted. */
  files: string[];
  /** True if the walk stopped at maxFiles. */
  capped: boolean;
  /** File text, or null if missing or over the size limit. Only files in `files` are read. */
  read(file: string): Promise<string | null>;
  /** Path relative to `root`, forward slashes. */
  relativePath(file: string): string;
};

export async function listProjectFiles(
  root: string,
  options: { maxFiles?: number; maxBytes?: number } = {},
): Promise<ProjectFiles> {
  const maxFiles = options.maxFiles ?? MAX_FILES;
  const maxBytes = options.maxBytes ?? MAX_FILE_BYTES;
  const files: string[] = [];
  let capped = false;

  const walk = async (dir: string): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (capped) return;
      const full = join(dir, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (!isSkipped(entry.name)) await walk(full);
      } else if (
        entry.isFile() &&
        (SOURCE_EXTENSIONS as readonly string[]).includes(extname(entry.name))
      ) {
        if (files.length >= maxFiles) {
          capped = true;
          return;
        }
        files.push(full);
      }
    }
  };
  await walk(root);

  const allowed = new Set(files);
  const cache = new Map<string, Promise<string | null>>();
  return {
    root,
    files,
    capped,
    relativePath: (file) => relative(root, file).replaceAll('\\', '/'),
    read(file) {
      if (!allowed.has(file)) return Promise.resolve(null);
      let text = cache.get(file);
      if (!text) {
        text = lstat(file)
          .then((info) => (info.size > maxBytes ? null : readFile(file, 'utf8')))
          .catch(() => null);
        cache.set(file, text);
      }
      return text;
    },
  };
}
