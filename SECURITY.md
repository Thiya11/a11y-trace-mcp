# Security policy

## Supported versions

a11y-trace-mcp is in early development (0.x). Only the **latest published version** on npm gets security fixes.

## Reporting a vulnerability

**Please do not open a public issue for security problems.**

Report it privately through GitHub instead:

1. Go to the [Security tab](https://github.com/Thiya11/a11y-trace-mcp/security) of this repository.
2. Click **Report a vulnerability** (or open the [new advisory form](https://github.com/Thiya11/a11y-trace-mcp/security/advisories/new) directly).
3. Describe the problem, the steps to reproduce it, and the version you used.

You should get a first reply within **7 days**. Once a fix is released, the advisory is published and you are credited, unless you prefer to stay anonymous.

## What counts as a vulnerability

a11y-trace-mcp runs locally and promises to stay inside clear limits. Breaking any of them is a security issue, for example:

- Reading files **outside the project folder** (e.g. through `filePath`, `resultFile`, `resultFiles` or `projectDir`).
- Writing files **anywhere other than `./a11y-reports/`**.
- Making **network requests** other than loading the page the user asked to audit.
- A page being audited getting the ability to run code on the user's machine outside the browser sandbox.
- Secrets, tokens or personal data ending up in reports or logs without the user's action.

Accessibility issues found **by** the tool on your own site are not security issues of this project.
