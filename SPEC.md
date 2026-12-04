# SPEC - a11y-trace-mcp

## 1. Problem

Accessibility issues are common in web apps, and fixing them is slow.
Existing axe-core MCP servers only report what axe can see in the rendered DOM:
they miss keyboard problems (unreachable elements, focus traps, invisible focus),
and they point to CSS selectors in the compiled page — not the Angular/Vue
component file a developer actually edits. Results also stay inside the chat,
with no report to share with a team or client.

This MCP closes those gaps:

1. Keyboard audit — simulates a keyboard-only user to find focus problems axe cannot.
2. Source mapping — maps each issue back to the component file and line.
3. Shareable reports — Excel and Markdown with screenshots, ready for tickets, PRs and clients.

## 2. Users

**Primary:** Frontend developers building Angular or Vue 3 apps, running the app
locally (`ng serve` / `npm run dev`) and using Claude Code in VS Code or a terminal.

**Secondary:**

- QA / testers who need a report to file issues.
- Freelancers and agencies who must show clients an accessibility report.
- Developers working with plain HTML pages (no framework).
  **Typical use cases:**

1. "Check my login page for accessibility issues" → audit → Claude explains and fixes.
2. "Can I use this page with only a keyboard?" → keyboard_audit.
3. "Which file is this broken button in?" → map_to_source → Claude edits the right file.
4. "Give me a report for the client" → export_report → Excel with screenshots.
5. Before a PR: re-run audit to confirm fixes and catch new issues.
   **Not for:** full website crawling, legal compliance certification, or
   non-developers without a local dev setup.

## 3. Output format

Every audit tool returns JSON (`AuditResult`) and saves it to a result file.
`export_report` turns saved results into Excel and Markdown.

### Issue fields

| Field              | Type                                               | Null? | Description                                                       |
| ------------------ | -------------------------------------------------- | ----- | ----------------------------------------------------------------- |
| `sNo`              | number                                             | no    | Row number in this report (1, 2, 3…)                              |
| `id`               | string                                             | no    | Stable id = rule + selector; same issue keeps same id across runs |
| `severity`         | `"critical" \| "serious" \| "moderate" \| "minor"` | no    | From axe impact, or the `keyboard_audit` checks table             |
| `rule`             | string                                             | no    | Rule id, e.g. `button-name` or `keyboard-trap`                    |
| `wcag`             | string[]                                           | no    | WCAG criteria, e.g. `["4.1.2"]`; empty if none                    |
| `issue`            | string                                             | no    | What is wrong, in plain words                                     |
| `solution`         | string                                             | no    | How to fix it                                                     |
| `referenceUrl`     | string                                             | no    | Detailed doc about the error and fix                              |
| `elementId`        | string                                             | yes   | Element's `id` attribute, null if none                            |
| `selector`         | string                                             | no    | CSS selector to locate the element                                |
| `elementCode`      | string                                             | no    | Element HTML, max 300 chars, `…` if cut                           |
| `screenshot`       | string                                             | yes   | Path to PNG of the element; null if hidden or not visible         |
| `sourceFile`       | string                                             | yes   | e.g. `src/app/login/login.component.html:18`; null until mapped   |
| `sourceConfidence` | `"high" \| "medium" \| "low"`                      | yes   | How sure the source mapping is; null until mapped                 |
| `foundBy`          | `"axe" \| "keyboard"`                              | no    | Which engine found it                                             |

### AuditResult (wrapper)

| Field        | Type     | Description                                                                  |
| ------------ | -------- | ---------------------------------------------------------------------------- |
| `url`        | string   | Page audited, the file path, or `"inline-html"`                              |
| `auditedAt`  | string   | ISO timestamp                                                                |
| `axeVersion` | string   | axe-core version used                                                        |
| `summary`    | object   | Count per severity + total                                                   |
| `issues`     | Issue[]  | Sorted by severity, then sNo                                                 |
| `resultFile` | string   | Where this result was saved, e.g. `a11y-reports/results/20261201-1722.json`  |
| `focusPath`  | string[] | Optional; only from `keyboard_audit` — selectors in the order they got focus |
| `notes`      | string[] | Warnings/info, e.g. `"No focusable elements on page."`; empty if none        |

### Example

```json
{
  "url": "http://localhost:4200/login",
  "auditedAt": "2026-12-01T17:00:00+09:00",
  "axeVersion": "4.x",
  "summary": {
    "critical": 1,
    "serious": 1,
    "moderate": 0,
    "minor": 0,
    "total": 2
  },
  "issues": [
    {
      "sNo": 1,
      "id": "button-name::form > button.icon-btn",
      "severity": "critical",
      "rule": "button-name",
      "wcag": ["4.1.2"],
      "issue": "Button has no accessible name; screen readers announce only \"button\".",
      "solution": "Add visible text or an aria-label, e.g. aria-label=\"Show password\".",
      "referenceUrl": "https://dequeuniversity.com/rules/axe/4.x/button-name",
      "elementId": null,
      "selector": "form > button.icon-btn",
      "elementCode": "<button class=\"icon-btn\"><svg>…</svg></button>",
      "screenshot": "a11y-reports/screenshots/20261201-1700/1.png",
      "sourceFile": "src/app/login/login.component.html:18",
      "sourceConfidence": "high",
      "foundBy": "axe"
    },
    {
      "sNo": 2,
      "id": "color-contrast::p.hint",
      "severity": "serious",
      "rule": "color-contrast",
      "wcag": ["1.4.3"],
      "issue": "Text contrast is 3.2:1; minimum is 4.5:1.",
      "solution": "Darken the text colour or lighten the background.",
      "referenceUrl": "https://dequeuniversity.com/rules/axe/4.x/color-contrast",
      "elementId": "password-hint",
      "selector": "p.hint",
      "elementCode": "<p id=\"password-hint\" class=\"hint\">At least 8 characters</p>",
      "screenshot": "a11y-reports/screenshots/20261201-1700/2.png",
      "sourceFile": null,
      "sourceConfidence": null,
      "foundBy": "axe"
    }
  ],
  "resultFile": "a11y-reports/results/20261201-1700.json",
  "notes": []
}
```

### Rules

- All files go in `./a11y-reports/` inside the user's project — never anywhere else:
  - Results: `a11y-reports/results/<YYYYMMDD-HHmm>.json`
  - Screenshots: `a11y-reports/screenshots/<YYYYMMDD-HHmm>/<sNo>.png` (one folder per run, so runs never overwrite each other)
  - Reports: `a11y-reports/report-<YYYYMMDD-HHmm>.<ext>`
- Screenshots are saved as PNG files; JSON holds only the path, never image data.

## 4. Tools

### audit

**Purpose:** Audit a web page, HTML file, or HTML string for accessibility issues using axe-core in a headless browser.

**Input** (provide exactly one of `url`, `filePath`, `html`):

| Field         | Type     | Required | Description                                                          |
| ------------- | -------- | -------- | -------------------------------------------------------------------- |
| `url`         | string   | one of   | Page URL, e.g. `http://localhost:4200/login`                         |
| `filePath`    | string   | one of   | Path to an .html file inside the project                             |
| `html`        | string   | one of   | Raw HTML string                                                      |
| `tags`        | string[] | no       | WCAG filter, e.g. `["wcag2aa"]`; default: `wcag2a` + `wcag2aa`       |
| `screenshots` | boolean  | no       | Take element screenshots; default `true`                             |
| `waitFor`     | string   | no       | CSS selector to wait for before auditing (for SPAs that render late) |
| `timeoutMs`   | number   | no       | Max time to load the page; default `30000`                           |

**How it works:**

1. Start headless Chromium (Playwright).
2. Load the page: `url` → navigate; `filePath` → open as `file://`; `html` → `page.setContent()`.
3. Wait for network idle (and `waitFor` selector if given).
4. Inject axe-core and run it with the given `tags`.
5. For each issue, screenshot the element (if `screenshots` is true and the element is visible).
6. Convert results to `AuditResult` (section 3).
7. Save `AuditResult` to `a11y-reports/results/<YYYYMMDD-HHmm>.json`.
8. Close the browser — always, even on error.
   **Returns:** `AuditResult`. `url` field = the URL, the file path, or `"inline-html"`.

**Errors** (returned as JSON, server never crashes):

- None or more than one of `url` / `filePath` / `html` → "Provide exactly one of url, filePath or html."
- Invalid URL or not http/https/file → "Invalid URL: <url>. Use http(s):// or a file path."
- Page didn't load / timeout → "Could not load <url> within <timeoutMs>ms. Is your dev server running?"
- `waitFor` selector never appeared → "Selector <selector> not found; check it or remove waitFor."
- File not found or outside project → "File not found: <path>. Use a path inside the project."
- Chromium not installed → "Run `npx -y a11y-trace-mcp install-browser` to download the matching Chromium." (`npx playwright install chromium` may fetch a Chromium that does not match the bundled Playwright.)
  **Limits:**

- Audits one page only; never follows links or crawls.
- With `html` strings, linked CSS/images using relative paths may not load; contrast results can be wrong. Use `filePath` or `url` for styled pages.
- Pages behind a login are not supported in v1.

### keyboard_audit

**Purpose:** Simulate a keyboard-only user by pressing Tab through the page and report focus problems axe-core cannot detect.

**Input:**

| Field         | Type    | Required | Description                                     |
| ------------- | ------- | -------- | ----------------------------------------------- |
| `url`         | string  | yes      | Page URL, e.g. `http://localhost:4200/login`    |
| `maxTabs`     | number  | no       | Safety limit on Tab presses; default `200`      |
| `waitFor`     | string  | no       | CSS selector to wait for before starting        |
| `screenshots` | boolean | no       | Screenshot each problem element; default `true` |
| `timeoutMs`   | number  | no       | Max time to load the page; default `30000`      |

**How it works:**

1. Open headless Chromium, load the page, wait for network idle (and `waitFor`).
2. Press Tab repeatedly; after each press record the focused element: selector, bounding box, visible or not, focus styles.
3. Stop when focus returns to the first element, or after `maxTabs`.
4. Analyse the recorded focus path for the problems below.
5. Build `AuditResult` with `focusPath`; save it to `a11y-reports/results/<YYYYMMDD-HHmm>.json`.
6. Close the browser — always, even on error.
   **Checks:**

| Rule id                | Severity | WCAG   | Detects                                                                     |
| ---------------------- | -------- | ------ | --------------------------------------------------------------------------- |
| `keyboard-unreachable` | critical | 2.1.1  | Clickable element (click handler or `cursor: pointer`) never receives focus |
| `keyboard-trap`        | critical | 2.1.2  | Focus cycles within a group and never returns to page start                 |
| `focus-not-visible`    | serious  | 2.4.7  | No visible change (outline, box-shadow, border, background) when focused    |
| `focus-order`          | moderate | 2.4.3  | `tabindex` > 0, or focus jumps backwards visually by a large distance       |
| `focus-hidden`         | serious  | 2.4.11 | Focused element is off-screen or covered by another element                 |

**Reference links** (`referenceUrl`): W3C "Understanding" pages:

- `keyboard-unreachable` → `https://www.w3.org/WAI/WCAG22/Understanding/keyboard.html`
- `keyboard-trap` → `https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap.html`
- `focus-not-visible` → `https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html`
- `focus-order` → `https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html`
- `focus-hidden` → `https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html`
  **Returns:** `AuditResult` with every issue `foundBy: "keyboard"` and `focusPath` filled.

**Errors:**

- Page didn't load / timeout → "Could not load <url> within <timeoutMs>ms. Is your dev server running?"
- No focusable elements found → return empty `issues`, add `"No focusable elements on page."` to `notes`.
- Hit `maxTabs` without completing a loop → report as possible `keyboard-trap`, add `"Stopped after <maxTabs> Tab presses."` to `notes`.
  **Limits (v1):**

- Tab and Shift+Tab only; no arrow-key widgets (menus, tabs, sliders).
- Does not test Enter/Space activation.
- "Clickable" detection is heuristic — may have false positives; reported with message "Looks clickable but not keyboard-reachable — verify."

### map_to_source

**Purpose:** Map issues from a rendered page back to the Angular/Vue source file and line that produced each element.

**Input:**

| Field        | Type     | Required | Description                                                         |
| ------------ | -------- | -------- | ------------------------------------------------------------------- |
| `url`        | string   | yes      | Page URL — app must run in dev mode (`ng serve` / `npm run dev`)    |
| `selectors`  | string[] | one of   | Selectors to map                                                    |
| `resultFile` | string   | one of   | Saved result file; maps every issue's selector and updates the file |
| `projectDir` | string   | no       | Folder to search, inside the project; default: the project root (where the server runs). `sourceFile` paths are relative to the project root |
| `timeoutMs`  | number   | no       | Default `30000`                                                     |

**How it works:**

1. Open headless Chromium, load the page.
2. Detect framework: Angular (`window.ng` exists; production builds only have `[ng-version]`) or Vue (an app root with `__vue_app__`; dev mode when its components have `type.__file`). Otherwise: fallback.
3. For each selector, find the owning component:
   - Angular: `ng.getOwningComponent(el)` → component selector and class name (dev builds add a `_` prefix) → find the `@Component` in `projectDir` → read `templateUrl` (or inline `template`).
   - Vue: the deepest component instance (walked from the app root) whose rendered DOM contains the element — static template parts have no `__vueParentComponent` — → `type.__file` → `.vue` file path.
4. Find the line in the template by matching tag, `id`, classes, text and attributes.
5. If `resultFile` was given: write `sourceFile` and `sourceConfidence` into each matching issue in that file.
6. Close the browser — always.
   **Returns:** one entry per selector:

| Field        | Type                              | Description                                  |
| ------------ | --------------------------------- | -------------------------------------------- |
| `selector`   | string                            | The input selector                           |
| `framework`  | `"angular" \| "vue" \| "unknown"` | Detected framework                           |
| `component`  | string \| null                    | e.g. `LoginComponent`                        |
| `sourceFile` | string \| null                    | e.g. `src/app/login/login.component.html:18` |
| `confidence` | `"high" \| "medium" \| "low"`     | How sure the line match is                   |

Plus `updatedResultFile` (string | null) — the result file that was updated, if any — and `notes` (string[]) — warnings such as the dev-mode message below.

**Confidence rules:**

- high: single match on `id`, or tag + class + text together
- medium: multiple candidate lines; best one returned
- low: component file found but no line match, or fallback text search
  **Errors:**

- Neither or both of `selectors` / `resultFile` → "Provide exactly one of selectors or resultFile."
- Page didn't load → "Could not load <url>. Is your dev server running?"
- Angular/Vue debug info missing → "No dev-mode info found. Run the app with `ng serve` / `npm run dev`, not a production build." (then use fallback)
- Selector not on page → return that selector with `sourceFile: null`, `confidence: "low"`.
- Result file not found → "Result file not found: <path>. Run audit first."
  **Limits (v1):**

- Angular and Vue 3 only; React later.
- Line numbers are best-effort; elements built in loops (`@for` / `v-for`) map to the template line, not a specific item.
- Never reads files outside `projectDir`.

### export_report

**Purpose:** Turn one or more saved audit results into human-readable report files (Excel and/or Markdown).

**Input:**

| Field         | Type                 | Required | Description                                           |
| ------------- | -------------------- | -------- | ----------------------------------------------------- |
| `resultFiles` | string[]             | yes      | Paths from `resultFile` of `audit` / `keyboard_audit` |
| `formats`     | `("xlsx" \| "md")[]` | no       | Default `["xlsx", "md"]`                              |
| `title`       | string               | no       | Report title; default: the audited URL                |

**How it works:**

1. Read each result file; merge issues (audit + keyboard) into one list.
2. Remove duplicates — same page (`url`) **and** same `id`; the copy from the newest result wins. The same `id` on different pages stays as separate rows. Sort by severity; re-number `sNo` for the report (screenshot paths stay as saved).
3. Write the requested formats into `./a11y-reports/`, named `report-<YYYYMMDD-HHmm>.<ext>`.
   **Excel layout (`exceljs`):**

- **Sheet 1 – Summary:** title, URL(s), date, axe version, issue counts per severity, total, notes.
- **Sheet 2 – Issues:** one row per issue — S.No, Page (audited URL), Severity, Rule, WCAG, Issue, Solution, Reference (clickable link), Element ID, Selector, Element Code, Source File, Confidence, Found By, Screenshot (embedded image).
  - Header row frozen and filterable.
  - Severity cell coloured: critical = red, serious = orange, moderate = yellow, minor = grey.
- **Sheet 3 – Focus Order:** only if a keyboard result is included — step number + selector from `focusPath`.
  **Markdown layout:**

- Title, date, summary table (counts per severity), notes.
- One section per issue: page, severity, issue, solution, reference link, selector, source file, element code in a code block, screenshot as a relative image link.
  **Returns:**

```json
{
  "files": [
    "a11y-reports/report-20261201-1722.xlsx",
    "a11y-reports/report-20261201-1722.md"
  ],
  "totalIssues": 12
}
```

**Errors:**

- Result file not found → "Result file not found: <path>. Run audit first."
- Result file invalid / wrong shape → "Not a valid audit result: <path>."
- Unknown format → "Supported formats: xlsx, md."
  **Limits:**

- Writes only inside `./a11y-reports/`.
- Screenshot images are embedded in Excel; Markdown links to the PNG files (keep the folder together when sharing).

## 5. Milestones

Each milestone: own branch → plan → fixtures/tests first → implementation → all checks pass → PR for review.

### M0 – Project setup (`m0-setup`)

- `npm init`; set `"type": "module"`, Node 22 engines, MIT license, name `a11y-trace-mcp`.
- Install runtime deps: `@modelcontextprotocol/sdk`, `zod`, `playwright`, `axe-core`, `exceljs`.
- Install dev deps: `typescript`, `vitest`, `eslint`, `prettier`, `@types/node`.
- Config files: `tsconfig.json` (strict), ESLint, Prettier, `.gitignore` (`node_modules`, `dist`, `a11y-reports`).
- Create folders: `src/tools/`, `src/lib/`, `tests/fixtures/`, `docs/`.
- `package.json` scripts matching CLAUDE.md Commands.
- `src/server.ts`: empty MCP server that starts and lists zero tools.
- GitHub Actions: run lint, typecheck, unit tests on every PR.
  **Done when:** `npm run build`, `lint`, `typecheck`, `test` all pass; MCP Inspector connects to the server; CI is green.

### M1 – Types and report logic, no browser (`m1-core`)

- `src/types.ts`: `Issue`, `AuditResult`, `Severity` exactly as section 3.
- Tests first, then `src/lib/`: convert raw axe results → `Issue[]`, stable `id` generation, severity sorting, `sNo` numbering, `elementCode` truncation, summary counts, result file save/load.
- Fixture: a saved raw axe JSON output + its expected `AuditResult`.
  **Done when:** converting the fixture axe output produces exactly the expected `AuditResult`; same input twice gives the same `id`s; a saved result file loads back identical.

### M2 – `audit` tool (`m2-audit`)

- Fixtures first: `missing-alt.html`, `form-no-labels.html`, `low-contrast.html`, `button-no-name.html`, `clean.html` — each with `.expected.json` (rules that must be found).
- E2E tests first, then: browser helper, axe runner, screenshots, result saving, the `audit` tool, register in `server.ts`.
  **Done when:** each fixture returns exactly its expected rules; `clean.html` returns 0 issues; screenshots exist for visible elements in a per-run folder; result file is saved; browser closes even when a test forces an error; works from Claude Code via `claude mcp add`.

### M3 – `export_report` tool (`m3-export`)

- Tests first: from a fixture result file, check Excel has 2 sheets (Summary, Issues), correct row count, colours, embedded images; Markdown has every issue.
- Then implement Excel + Markdown writers and the tool.
  **Done when:** a report from M2's fixtures opens correctly in Excel/LibreOffice and renders in a Markdown preview; files only written inside `a11y-reports/`.

### M4 – `keyboard_audit` tool (`m4-keyboard`)

- Fixtures first, one problem per page: `clickable-div.html`, `trap.html`, `no-focus-style.html`, `positive-tabindex.html`, `hidden-focus.html`, `keyboard-clean.html`.
- Tests first, then Tab-walker, focus recording, the five checks, the tool.
- Add Sheet 3 (Focus Order) to `export_report`.
  **Done when:** each fixture triggers only its own rule; `keyboard-clean.html` returns 0 issues; `focusPath` is correct; `export_report` with a keyboard result produces the Focus Order sheet.

### M5 – `map_to_source` tool (`m5-map-source`)

- Fixtures first: a small Angular app and a small Vue 3 app in `tests/fixtures/apps/`, each with known broken elements and expected file:line.
- Tests first, then framework detection, Angular mapping, Vue mapping, line matching, fallback, result file update.
  **Done when:** every known element maps to the correct file; ≥ 80% get the exact line with `high` confidence; with `resultFile`, the file is updated and `export_report` shows Source File + Confidence; production build gives the dev-mode error message and falls back.

### M6 – Package and publish prep (`m6-release`)

- README: one-line install, tool list, example prompts, screenshots of a report.
- `docs/` site on GitHub Pages.
- `plugin/` (plugin + icon) and `.claude-plugin/marketplace.json`; passes `claude plugin validate`.
- `npm pack --dry-run` shows only `dist/`, README, LICENSE.
- `a11y-trace-mcp install-browser` subcommand: one-time download of the Chromium that matches the bundled Playwright (user-run; the server itself never downloads).
  **Done when:** a fresh machine can install with `npx -y a11y-trace-mcp` and run all four tools from Claude Code. (Publishing is done by the human.)

## 6. Out of scope (v1)

- React or other frameworks for source mapping.
- Crawling multiple pages or whole sites.
- Pages behind login.
- Arrow-key widgets and Enter/Space activation testing.
- Auto-fixing code inside the MCP (Claude does the fixing).
- PDF or CSV reports.
- Hosted/remote server, accounts, telemetry.

## 7. Open questions

| #   | Question                                                                 | Options                                      | Default until decided                                  |
| --- | ------------------------------------------------------------------------ | -------------------------------------------- | ------------------------------------------------------ |
| 1   | Severity for keyboard checks — are the levels in `keyboard_audit` right? | keep / adjust after testing on real apps     | keep as written                                        |
| 2   | Should `audit` run `map_to_source` automatically?                        | separate call / `mapToSource: true` option   | separate call                                          |
| 3   | Screenshot size and format?                                              | element only / element + padding; PNG / JPEG | element + 8px padding, PNG                             |
| 4   | How long to keep old results and screenshots?                            | keep all / keep last N / user deletes        | keep all; user deletes `a11y-reports/`                 |
| 5   | Should the `solution` text be improved beyond axe's default?             | axe text only / custom per-rule text         | axe text only in v1                                    |
| 6   | Report language?                                                         | English only / English + Japanese            | English only                                           |
| 7   | Minimum WCAG level default?                                              | 2.1 AA / 2.2 AA                              | `wcag2a` + `wcag2aa` (+ `wcag22aa` if axe supports it) |
| 8   | Support Windows paths in `sourceFile`?                                   | forward slashes always / OS-native           | always forward slashes                                 |

Rule for Claude: if a task depends on one of these, use the default and mention it in the PR — don't ask or invent a new answer.
