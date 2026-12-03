# a11y-trace-mcp

[![CI](https://github.com/Thiya11/a11y-trace-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/Thiya11/a11y-trace-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A local [MCP](https://modelcontextprotocol.io) server that finds accessibility problems in the web app you are building and shows you **which file to fix**.

- **`audit`** — runs [axe-core](https://github.com/dequelabs/axe-core) on a page, HTML file or HTML string, with a screenshot of each problem element.
- **`keyboard_audit`** — presses Tab through the page like a keyboard-only user and finds what axe cannot: unreachable controls, keyboard traps, invisible focus, confusing focus order, focus hidden behind banners.
- **`map_to_source`** — maps each issue back to the **Angular or Vue component file and line** that produced it.
- **`export_report`** — turns results into an **Excel** report (with embedded screenshots) and a **Markdown** report for tickets, PRs and clients.

Everything runs on your machine. No accounts, no telemetry, no hosted service.

📖 **Docs:** https://thiya11.github.io/a11y-trace-mcp/

## Install

You need **Node.js 22 or newer**.

**1. Add the server to Claude Code** (run in your project folder):

```sh
claude mcp add a11y-trace -- npx -y a11y-trace-mcp
```

Or install it as a Claude Code plugin:

```text
/plugin marketplace add Thiya11/a11y-trace-mcp
/plugin install a11y-trace@a11y-trace-mcp
```

**2. Download the browser once** (Chromium for Playwright, ~150 MB):

```sh
npx -y a11y-trace-mcp install-browser
```

This fetches the Chromium build that matches the Playwright version a11y-trace-mcp uses. (Plain `npx playwright install chromium` may fetch a different, non-matching build.)

## Try it

Start your app in dev mode (`ng serve`, `npm run dev`, …), then ask Claude:

| You say                                                      | Tool                              |
| ------------------------------------------------------------ | --------------------------------- |
| "Check http://localhost:4200/login for accessibility issues" | `audit`                           |
| "Can I use this page with only a keyboard?"                  | `keyboard_audit`                  |
| "Which file is this broken button in?"                       | `map_to_source`                   |
| "Map all the issues from that audit to source files"         | `map_to_source` with `resultFile` |
| "Give me an Excel report for the client"                     | `export_report`                   |
| "Audit `src/landing.html`"                                   | `audit` with `filePath`           |

A typical flow: **audit → keyboard_audit → map_to_source → fix → audit again → export_report**.

## What you get

Every audit returns the same JSON shape and saves it, so results can be merged into one report later:

```json
{
  "sNo": 1,
  "id": "button-name::form > button.icon-btn",
  "severity": "critical",
  "rule": "button-name",
  "wcag": ["4.1.2"],
  "issue": "Buttons must have discernible text",
  "solution": "Fix any of the following: Element does not have inner text…",
  "referenceUrl": "https://dequeuniversity.com/rules/axe/4.14/button-name",
  "selector": "form > button.icon-btn",
  "elementCode": "<button class=\"icon-btn\"><svg>…</svg></button>",
  "screenshot": "a11y-reports/screenshots/20261201-1700/1.png",
  "sourceFile": "src/app/login/login.component.html:18",
  "sourceConfidence": "high",
  "foundBy": "axe"
}
```

All files go into `./a11y-reports/` in your project (add it to `.gitignore`):

```text
a11y-reports/
├── results/20261201-1700.json        # one per audit run
├── screenshots/20261201-1700/1.png   # one folder per run
├── report-20261201-1722.xlsx         # Summary, Issues and Focus Order sheets
└── report-20261201-1722.md
```

**Excel report:** a _Summary_ sheet (counts per severity, audited pages, notes), an _Issues_ sheet (one row per issue, coloured severity, clickable references, embedded screenshots, frozen and filterable header) and, after a keyboard audit, a _Focus Order_ sheet.

![Issues sheet of an Excel report: one row per issue with page, coloured severity, rule, WCAG criterion, issue, solution and reference link](docs/images/excel-issues.png)

![Summary sheet of an Excel report: audited pages, axe version, result files and issue counts per severity](docs/images/excel-summary.png)

_Report for a real audit (`audit` + `keyboard_audit`) of the [kitsunechaos.com](https://kitsunechaos.com) homepage._

## Tools

| Tool             | Input                                                                                                                                      | Notes                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| `audit`          | exactly one of `url`, `filePath`, `html`; optional `tags` (default `wcag2a`, `wcag2aa`, `wcag22aa`), `screenshots`, `waitFor`, `timeoutMs` | `filePath` must be inside the project        |
| `keyboard_audit` | `url`; optional `maxTabs` (default 200), `waitFor`, `screenshots`, `timeoutMs`                                                             | Tab and Shift+Tab only                       |
| `map_to_source`  | `url` and exactly one of `selectors`, `resultFile`; optional `projectDir`, `timeoutMs`                                                     | App must run in dev mode                     |
| `export_report`  | `resultFiles`; optional `formats` (`xlsx`, `md`), `title`                                                                                  | Duplicate issues on the same page are merged |

Full reference: [docs/tools.md](docs/tools.md).

## Privacy and safety

- Runs locally over stdio. It only loads the page you ask it to audit and never crawls other pages.
- Reads files only inside your project, and writes only inside `./a11y-reports/`.
- The only download is the one-time `install-browser` step, which you run yourself.

## Limits (v1)

- One page per call; no crawling; pages behind a login are not supported.
- Keyboard audit uses Tab / Shift+Tab only (no arrow keys, Enter or Space). An open modal that traps focus on purpose is reported as a possible trap.
- Source mapping supports Angular and Vue 3 only. Elements built in loops map to the template line, not a specific item.
- Automated checks find many problems, but not all of them. They do not replace testing with real assistive technology or a compliance audit.

## Contributing

```sh
npm install
npx playwright install chromium   # inside this repo, this uses the repo's own Playwright
npm run build
npm test            # unit tests
npm run test:e2e    # browser tests, including real Angular 22 and Vue fixture apps
```

The e2e suite starts the fixture apps in `tests/fixtures/apps/` (installed automatically on first run). Angular 22's CLI needs **Node 22.22.3+, 24.15+ or 26+** for that suite; the MCP itself only needs Node 22+.

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for the checks to run and how PRs work, [`SPEC.md`](SPEC.md) for the design and [`CLAUDE.md`](CLAUDE.md) for the project rules. To report a security problem, see [`SECURITY.md`](SECURITY.md).

## Contributors

Created and maintained by **[Thiyagu Arunachalam](https://github.com/Thiya11)**.

Thanks to everyone who helps improve a11y-trace-mcp:

<!-- Add yourself in your first PR (see CONTRIBUTING.md): - [Your Name](https://github.com/your-username) — what you worked on -->

- _Your name here — contributions are welcome!_

## License

[MIT](LICENSE)
