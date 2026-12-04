# a11y-trace

Accessibility audits for your local web apps, right inside Claude.

- **Audit** a page, HTML file or HTML string with axe-core (WCAG criteria, fixes, element screenshots)
- **Keyboard / focus audit**: tab order, focus traps, missing focus indicators
- **Map issues to source**: points each issue to the Angular or Vue file and line
- **Export reports** as Excel or Markdown

## Install

In Claude Code:

```
/plugin install a11y-trace --marketplace Thiya11/a11y-trace-mcp
```

Or add the marketplace first, then install:

```
/plugin marketplace add Thiya11/a11y-trace-mcp
/plugin install a11y-trace@a11y-trace-mcp
```

## Example prompts

- "Audit my login page at localhost for accessibility issues"
- "Run a keyboard audit on the checkout page"
- "Map these issues to my Angular source files"
- "Export the results as an Excel report"

## Requirements

- Node.js 22 or later
- Playwright Chromium (see [Getting started](https://thiya11.github.io/a11y-trace-mcp/getting-started))
- Runs locally, so it works in Claude Code and the Claude desktop app (not on web or mobile)

## Privacy

Runs entirely on your machine. No accounts, telemetry or hosted services. It only loads the page you ask it to audit, and saves results under `a11y-reports/` in your project.

## Support

Issues: https://github.com/Thiya11/a11y-trace-mcp/issues

## License

MIT
