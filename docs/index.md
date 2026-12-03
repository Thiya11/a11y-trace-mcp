# a11y-trace-mcp

A local [MCP](https://modelcontextprotocol.io) server for Claude Code that finds accessibility problems in the web app you are building — and tells you **which file to fix**.

| Tool                                        | What it does                                                                                                             |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| [`audit`](tools.md#audit)                   | Runs axe-core on a page, HTML file or HTML string; screenshots each problem element.                                     |
| [`keyboard_audit`](tools.md#keyboard_audit) | Presses Tab like a keyboard-only user: unreachable controls, keyboard traps, invisible focus, focus order, hidden focus. |
| [`map_to_source`](tools.md#map_to_source)   | Maps issues back to the Angular or Vue component file and line.                                                          |
| [`export_report`](tools.md#export_report)   | Excel (with screenshots) and Markdown reports for tickets, PRs and clients.                                              |

Everything runs on your machine: no accounts, no telemetry, no hosted service.

## Pages

- [Getting started](getting-started.md) — install, first audit, typical workflow
- [Tools reference](tools.md) — every input, output field and error
- [Reports](reports.md) — the result files, Excel and Markdown reports
- [Troubleshooting](troubleshooting.md) — common errors and how to fix them

Source code: [github.com/Thiya11/a11y-trace-mcp](https://github.com/Thiya11/a11y-trace-mcp) · License: MIT
