import { beforeAll, describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { AuditResult } from '../../src/types.js';
import { mergeResults, type MergedReport } from '../../src/lib/report-merge.js';
import { renderMarkdownReport } from '../../src/lib/report-md.js';

const RESULTS = join(import.meta.dirname, '..', 'fixtures', 'results');

let report: MergedReport;
let md: string;

beforeAll(async () => {
  const result = JSON.parse(
    await readFile(join(RESULTS, 'audit-result.json'), 'utf8'),
  ) as AuditResult;
  report = mergeResults([result], { generatedAt: '2026-12-03T10:00:00+09:00' });
  // Screenshots 1 and 2 exist; 3 is missing on disk; 4 has none.
  md = renderMarkdownReport(report, new Set([1, 2]));
});

describe('renderMarkdownReport', () => {
  it('starts with the title and date', () => {
    expect(md.startsWith('# Accessibility report: http://localhost:4200/login\n')).toBe(true);
    expect(md).toContain('2026-12-03T10:00:00+09:00');
  });

  it('has a summary table with counts per severity', () => {
    expect(md).toContain('| Severity | Count |');
    for (const line of [
      '| Critical | 1 |',
      '| Serious | 1 |',
      '| Moderate | 1 |',
      '| Minor | 1 |',
      '| **Total** | **4** |',
    ]) {
      expect(md).toContain(line);
    }
  });

  it('lists the notes', () => {
    expect(md).toContain('- Example note from the audit.');
  });

  it('has one section per issue', () => {
    const headings = md.split('\n').filter((line) => line.startsWith('### '));
    expect(headings).toEqual([
      '### 1. button-name (critical)',
      '### 2. html-has-lang (serious)',
      '### 3. meta-viewport (moderate)',
      '### 4. image-redundant-alt (minor)',
    ]);
  });

  it('shows every issue selector as code', () => {
    for (const issue of report.issues) {
      expect(md).toContain(`\`${issue.selector}\``);
    }
  });

  it('shows solutions as a list under their heading line', () => {
    expect(md).toContain(
      'Fix any of the following:\n\n' +
        '- Element does not have inner text that is visible to screen readers\n' +
        '- aria-label attribute does not exist or is empty',
    );
  });

  it('shows which page each issue is on', () => {
    const pageLines = md.split('\n').filter((line) => line.startsWith('- **Page:**'));
    expect(pageLines).toEqual(Array(4).fill('- **Page:** `http://localhost:4200/login`'));
  });

  it('links the reference and shows the source file', () => {
    expect(md).toContain(
      '[https://dequeuniversity.com/rules/axe/4.14/button-name](<https://dequeuniversity.com/rules/axe/4.14/button-name>)',
    );
    expect(md).toContain('`src/app/login/login.component.html:18`');
  });

  it('escapes HTML in plain text so it shows in previews', () => {
    expect(md).toContain('&lt;html&gt; element must have a lang attribute');
    expect(md).not.toContain('<html> element must have');
  });

  it('puts element code in a fenced block, with a longer fence when it contains ```', () => {
    expect(md).toContain(
      '```html\n<button class="icon-btn"><svg width="16" height="16"></svg></button>\n```',
    );
    expect(md).toContain('````html\n<img id="logo" alt="```logo```" src="logo.png">\n````');
  });

  it('links screenshots relative to the report, only when the file exists', () => {
    expect(md).toContain('![Screenshot of issue 1](screenshots/20261203-0905/1.png)');
    expect(md).toContain('![Screenshot of issue 2](screenshots/20261203-0905/2.png)');
    expect(md).not.toContain('screenshots/20261203-0905/3.png');
    expect(md).toContain('Screenshot not found');
  });
});

describe('focus order section', () => {
  it('is left out when no keyboard result is included', () => {
    expect(md).not.toContain('## Focus order');
  });

  it('lists each focus path as a numbered list', async () => {
    const keyboard = JSON.parse(
      await readFile(join(RESULTS, 'keyboard-result.json'), 'utf8'),
    ) as AuditResult;
    const merged = mergeResults([keyboard], { generatedAt: '2026-12-03T10:00:00+09:00' });
    const text = renderMarkdownReport(merged, new Set());
    expect(text).toContain(
      '## Focus order\n\n' +
        '**Page:** `http://localhost:4200/login` (audited 2026-12-03T09:10:00+09:00)\n\n' +
        '1. `#email`\n' +
        '2. `#password`\n' +
        '3. `form > button.icon-btn`\n',
    );
  });
});
