// Vitest globalSetup for the e2e suite: runs the fixture Angular and Vue apps the way a user does.
// - dev mode: the real dev servers (`ng serve`, `vite`), because some debug info (Vue's __file)
//   only exists there, not in a dev *build*;
// - production: the real production build, served as static files.
// Dependencies are installed (npm ci) and production builds made only when missing or stale.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join } from 'node:path';
import type { TestProject } from 'vitest/node';

const APPS_DIR = join(import.meta.dirname, '..', 'fixtures', 'apps');
const READY_TIMEOUT_MS = 180_000;

export type FixtureApp = { dir: string; devUrl: string; prodUrl: string };
export type FixtureApps = { angular: FixtureApp; vue: FixtureApp };

declare module 'vitest' {
  // Vitest's ProvidedContext is an interface; extending it needs interface merging.
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
  export interface ProvidedContext {
    fixtureApps: FixtureApps;
  }
}

type AppSpec = {
  name: keyof FixtureApps;
  /** Node script (inside the app's node_modules) and args for the dev server. */
  devServer: (port: number) => string[];
  /** Folder with the production build's index.html. */
  prodDir: string;
};

const APPS: AppSpec[] = [
  {
    name: 'angular',
    devServer: (port) => [
      'node_modules/@angular/cli/bin/ng.js',
      'serve',
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
    ],
    prodDir: 'dist-prod/browser',
  },
  {
    name: 'vue',
    devServer: (port) => [
      'node_modules/vite/bin/vite.js',
      '--host',
      '127.0.0.1',
      '--port',
      String(port),
      '--strictPort',
    ],
    prodDir: 'dist-prod',
  },
];

const ENV = { ...process.env, NG_CLI_ANALYTICS: 'false', CI: '1' };

function npm(args: string[], cwd: string): void {
  // shell: true so `npm` resolves to npm.cmd on Windows.
  execFileSync('npm', args, { cwd, env: ENV, stdio: 'inherit', shell: true });
}

async function newestSourceTime(dir: string): Promise<number> {
  let newest = 0;
  const walk = async (path: string): Promise<void> => {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      if (
        entry.name === 'node_modules' ||
        entry.name.startsWith('dist') ||
        entry.name.startsWith('.')
      ) {
        continue;
      }
      const full = join(path, entry.name);
      if (entry.isDirectory()) await walk(full);
      else newest = Math.max(newest, (await stat(full)).mtimeMs);
    }
  };
  await walk(dir);
  return newest;
}

/** npm ci when node_modules is missing; production build when missing or older than the sources. */
async function prepare(dir: string): Promise<void> {
  if (!existsSync(join(dir, 'node_modules'))) npm(['ci', '--no-audit', '--no-fund'], dir);
  const stamp = join(dir, 'dist-prod', '.a11y-trace-built');
  const built = existsSync(stamp) ? (await stat(stamp)).mtimeMs : 0;
  if (built < (await newestSourceTime(dir))) {
    npm(['run', 'build:prod'], dir);
    await writeFile(stamp, new Date().toISOString());
  }
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      server.close(() => resolve(port));
    });
  });
}

function stopProcessTree(child: ChildProcess): void {
  if (child.pid === undefined || child.exitCode !== null) return;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      process.kill(-child.pid, 'SIGTERM');
    }
  } catch {
    // Already gone.
  }
}

async function waitUntilServed(url: string, child: ChildProcess, log: () => string): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Dev server for ${url} exited:\n${log()}`);
    try {
      if ((await fetch(url)).ok) return;
    } catch {
      // Not up yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`Dev server for ${url} did not start in ${READY_TIMEOUT_MS}ms:\n${log()}`);
}

async function startDevServer(
  spec: AppSpec,
  dir: string,
): Promise<{ url: string; child: ChildProcess }> {
  const port = await freePort();
  const child = spawn(process.execPath, spec.devServer(port), {
    cwd: dir,
    env: ENV,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
  });
  let output = '';
  child.stdout?.on('data', (data: Buffer) => (output += data.toString()));
  child.stderr?.on('data', (data: Buffer) => (output += data.toString()));
  const url = `http://127.0.0.1:${port}/`;
  await waitUntilServed(url, child, () => output);
  return { url, child };
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

/** Static server for a production build; unknown paths fall back to index.html (SPA). */
async function serveStatic(root: string): Promise<{ url: string; server: Server }> {
  const server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    const file = join(root, path === '/' ? 'index.html' : path);
    const body = await readFile(file).catch(() => readFile(join(root, 'index.html')));
    res.writeHead(200, { 'content-type': CONTENT_TYPES[extname(file)] ?? 'text/html' }).end(body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, server };
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const children: ChildProcess[] = [];
  const servers: Server[] = [];
  const teardown = async (): Promise<void> => {
    children.forEach(stopProcessTree);
    await Promise.all(servers.map((s) => new Promise((resolve) => s.close(resolve))));
  };

  try {
    const entries = await Promise.all(
      APPS.map(async (spec): Promise<[keyof FixtureApps, FixtureApp]> => {
        const dir = join(APPS_DIR, spec.name);
        await prepare(dir);
        const dev = await startDevServer(spec, dir);
        children.push(dev.child);
        const prod = await serveStatic(join(dir, spec.prodDir));
        servers.push(prod.server);
        return [spec.name, { dir, devUrl: dev.url, prodUrl: prod.url }];
      }),
    );
    project.provide('fixtureApps', Object.fromEntries(entries) as FixtureApps);
  } catch (error) {
    await teardown();
    throw error;
  }
  return teardown;
}
