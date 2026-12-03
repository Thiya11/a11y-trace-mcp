# Troubleshooting

[← Home](index.md)

**"Run `npx -y a11y-trace-mcp install-browser` …"**
Chromium is not downloaded yet. Run that command once. On Linux CI add `--with-deps`.

**"Could not load http://localhost:4200 … Is your dev server running?"**
Start the app (`ng serve`, `npm run dev`) and check the port. Slow first builds: pass a larger `timeoutMs`.

**"Selector … not found; check it or remove waitFor."**
The `waitFor` selector never appeared. Check it in the browser dev tools, or leave `waitFor` out.

**`map_to_source` says "No dev-mode info found"**
You are auditing a production build. Run the dev server instead: `ng serve` (Angular) or `npm run dev` (Vue + Vite). Mappings still come back, from a text search, with `low` confidence.

**`map_to_source` returns `sourceFile: null`**
The selector is not on the page (check it), or the component is outside `projectDir`. In a monorepo, pass `projectDir` (e.g. `"frontend"`).

**Contrast results look wrong for `html` input**
Inline HTML cannot load relative CSS or images. Use `filePath` or `url`.

**A modal dialog is reported as a keyboard trap**
Modals that keep focus inside on purpose are flagged because v1 does not test Esc. If Esc closes the dialog and returns focus, it is not a real trap.

**Screenshots missing in the Markdown report**
Links are relative to `a11y-reports/`. Share the whole folder, not just the `.md` file.

Still stuck? [Open an issue](https://github.com/Thiya11/a11y-trace-mcp/issues).
