# Contributing to a11y-trace-mcp

Thanks for helping make the web more accessible! Bug reports, docs fixes, new fixtures and code are all welcome.

## Before you start

- For a bug, open an issue with the page (or a small HTML snippet), what you expected and what you got.
- For a new feature, open an issue first. [`SPEC.md`](SPEC.md) is the source of truth for what the tools do, so features are agreed there before code is written.
- Security problems: see [`SECURITY.md`](SECURITY.md). Please don't open a public issue.

## Setup

You need **Node.js 22 or newer** and npm (please don't use pnpm or yarn).

```sh
npm install
npx playwright install chromium   # inside this repo, this uses the repo's own Playwright
npm run build
```

Try the tools in the MCP Inspector:

```sh
npx @modelcontextprotocol/inspector node dist/server.js
```

## Checks to run before every PR

Run these in this order; CI runs the same on Linux and Windows:

```sh
npm run format      # Prettier
npm run lint        # ESLint
npm run typecheck   # tsc --noEmit
npm test            # unit tests (Vitest, no browser)
npm run test:e2e    # browser tests (Playwright + Chromium)
```

`npm run test:e2e` also starts the real Angular 22 and Vue fixture apps in `tests/fixtures/apps/` (installed on first run). Angular 22's CLI needs **Node 22.22.3+, 24.15+ or 26+** for that suite.

## How the code is organised

- `src/tools/` — one file per MCP tool. Tools stay thin: validate input with zod → call `src/lib/` → return JSON.
- `src/lib/` — all the logic.
- `src/types.ts` — shared types (`Issue`, `AuditResult`, …). Don't redefine them elsewhere.
- `tests/` mirrors `src/`; `tests/fixtures/` holds broken pages and the `*.expected.json` issues each must produce.

## Rules

- **Tests first.** Add or change a test before changing logic in `src/lib/` or a tool. Never delete, skip or weaken a test to make it pass.
- TypeScript strict mode, no `any`, `type` over `interface`, ESM with `.js` in relative imports, kebab-case file names.
- Never `console.log` (stdout is the MCP channel); log to stderr with `console.error`.
- Return errors as structured JSON with a message that says how to fix the problem; the server must never crash.
- Always close the browser after an audit, even on error (`try/finally`).
- Local only: no telemetry, accounts or hosted services, and no network requests except loading the page the user asked to audit.
- **New dependencies** must be MIT-compatible and need a one-line reason in the PR description.

The full list is in [`CLAUDE.md`](CLAUDE.md).

## Branches, commits and PRs

- Branch from `main`; `main` is protected and only changes through pull requests that pass CI.
- Keep commits small and use [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `test:`, `docs:`, `chore:`.
- In the PR description, say what changed, why, and how you tested it.
- Releases (`npm version`, `npm publish`) are done by the maintainer.

## Add yourself to the Contributors list

In your first PR, add a line to the **Contributors** section at the end of [`README.md`](README.md):

```md
- [Your Name](https://github.com/your-username) — what you worked on
```

If you like, also add yourself to `contributors` in `package.json`:

```json
"contributors": [{ "name": "Your Name", "url": "https://github.com/your-username" }]
```

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
