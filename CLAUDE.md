# Project Overview

- **Description:** Open-source (MIT), local MCP server that audits web pages and HTML for accessibility issues - adds keyboard/focus audit and maps issues back to Angular/Vue source files.
- **Tech Stack:** TypeScript, MCP SDK, axe-core, Playwright, Vitest, Node.js 22 (LTS).
- **Distribution:** npm package, run with npx -y a11y-trace-mcp.
- **Package Manager:** `npm` (do not use `pnpm` or `yarn`).

# Common Commands

## Setup

- `npm install` - install dependencies.
- `npx playwright install chromium` - download browser for Playwright.

## Development

- `npm run build` - compile TypeScript to `dist/`.
- `npm run dev` - rebuild on file change.
- `npm run lint` - run ESLint.
- `npm run format` - run Prettier.
- `npm run typecheck` - type check without building.

## Testing

- `npm test` - unit tests (Vitest, no browser).
- `npm run test:watch` - unit tests in watch mode.
- `npm run test:e2e` - browser tests (Playwright + Chromium).

## Manual check

- `npx @modelcontextprotocol/inspector node dist/server.js` - try each tool in MCP inspector.

## Never run

- `npm publish`, `npm version` - releases are done by the human only.

# Architecture & Directory maps

- `src/server.ts` - MCP server entry point; registers all tools; No logic here.
- `src/tools` - one file per MCP tool (`audit.ts`, `keyboard-audit.ts`, `map-to-source.ts`, `export-report.ts`). Thin wrappers: validate input -> call `lib/` -> returns JSON.
- `src/lib/` - shared logic.
  - `axe-runner.ts` - runs axe-core on a DOM.
  - `browser.ts` - starts/stops Playwright Chromium.
  - `source-mapper/` - Angular and Vue file mapping.
  - `report.ts` - formats issues into the shared output shape
- `src/types.ts` - shared types (`Issue`, `Severity`, `AuditResult`).
- `tests/` - Vitest tests. mirroring `src/` structure.
- `tests/fixtures/` - broken HTML pages + `*.expected.json` listing the issues each must produce.
- `docs/` - user docs (GitHub Pages).
- `.claude-plugin/marketplace.json` - Claude Code marketplace (points to `plugin/`).
- `plugin/` - Claude plugin for the directory (plugin.json, icon, listing README). Keep its versions in sync with package.json

# Coding Standards & Conventions

- Use TypeScript strict mode; avoid `any` and prefer `type` over `interface` for object shapes.
- Write tests (`*.test.ts`) before implementation for all logic in `src/lib/` and every tool in `src/tools/`.
- Test every tool against fixtures in `tests/fixtures/` with its `*.expected.json`.
- Never use console.log; log only to stderr (console.error).
- Validate all tool inputs with zod schemas.
- Return errors as structured JSON with a message that says how to fix it; never let the server crash.
- Use ESM; relative imports must include the `.js` extension.
- Name files in kebab-case, functions in camelCase, types in PascalCase.
- Keep tools thin: validate input -> call `src/lib/` -> return result. Business logic lives only in `lib/`.
- Define shared types (`Issue`, `AuditResult`) only in `src/types.ts`; don't redefine them.
- Always close the Playwright browser after each audit, even on error (use `try/finally`).
- No new dependency without a one-line reason in the PR description.

# Git & Workflow Rules

- Before finishing any task, run `npm run format`, `npm run lint`, `npm run typecheck`, `npm test` in that order, and show the output.
- Plan first: present a plan and wait for approval before editing files.
- One branch per milestone (`m1-audit-html`, `m2-audit-page`, ...); never commit directly to main.
- Small commits using Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`).
- Never force-push, rewrite history, or delete branches.
- Never push or open a PR without asking me first.
- If tests fail, fix the code - never delete, skip or weaken a test to make it pass.

# Hard Rules

- I don't write code: you write it, I review plans, tests and diffs.
- Only build what the current milestone in `SPEC.md` asks for; propose extras, don't build them.
- If the spec is unclear, ask - don't guess.
- No auth, accounts, telemetry, or hosted services. Local only.
- No network calls expect loading the URL the user asked to audit; never crawl other pages.
- All dependencies must be MIT-compatiable.
- No secrets, tokens or API keys in the repo.

# References

- Project spec: `SPEC.md` - source of truth for tools, output format and milestones
- MCP spec: https://modelcontextprotocol.io
- MCP TypeScript SDK: https://github.com/modelcontextprotocol/typescript-sdk
- axe-core rules: https://github.com/dequelabs/axe-core/blob/develop/doc/rule-descriptions.md
- WCAG 2.2 quick reference: https://www.w3.org/WAI/WCAG22/quickref/
- Playwright accessibility testing: https://playwright.dev/docs/accessibility-testing
- Vitest: https://vitest.dev

- When unsure about an API, check these docs before writing code; don't guess.
