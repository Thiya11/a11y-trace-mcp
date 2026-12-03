# Reports

[← Home](index.md)

Everything is written to `./a11y-reports/` in your project — never anywhere else.

```text
a11y-reports/
├── results/20261201-1700.json        # one per audit / keyboard_audit run
├── screenshots/20261201-1700/1.png   # one folder per run; never overwritten
├── report-20261201-1722.xlsx
└── report-20261201-1722.md
```

Runs in the same minute get `-2`, `-3`, … so nothing is overwritten.

## Result files

Each run saves an **AuditResult**: `url`, `auditedAt`, `axeVersion`, `summary` (count per severity + total), `issues`, `resultFile`, `notes`, and — for keyboard audits — `focusPath`.

Each issue has: `sNo`, `id` (rule + selector, stable across runs), `severity`, `rule`, `wcag`, `issue`, `solution`, `referenceUrl`, `elementId`, `selector`, `elementCode` (max 300 chars), `screenshot`, `sourceFile`, `sourceConfidence`, `foundBy`.

## Excel report

- **Summary** — title, date, audited pages (URL, time, axe version, result file), counts per severity, notes.
- **Issues** — one row per issue: S.No, Page, Severity (coloured: critical red, serious orange, moderate yellow, minor grey), Rule, WCAG, Issue, Solution, Reference (clickable), Element ID, Selector, Element Code, Source File, Confidence, Found By, Screenshot (embedded). The header row is frozen and filterable.
- **Focus Order** — only when a keyboard result is included: page, step, selector.

## Markdown report

Title, date, summary table, sources, notes, then one section per issue (page, severity, WCAG, selector, source file, reference, issue, solution, element code, screenshot) and the focus order. Screenshot links are relative — **keep the `a11y-reports` folder together** when sharing.

## Merging results

Pass several result files to `export_report` — for example an `audit` and a `keyboard_audit` of the same page, or several pages. The same issue on the **same page** appears once (the newest copy wins); the same issue on **different pages** stays as separate rows.

Next: [Troubleshooting](troubleshooting.md)
