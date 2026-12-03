import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AuditResult } from '../../src/types.js';
import {
  allocateRun,
  formatLocalIsoTimestamp,
  formatRunStamp,
  loadAuditResult,
  ResultFileError,
  saveAuditResult,
  updateAuditResult,
} from '../../src/lib/result-file.js';

// Built from local-time parts so the tests pass in any timezone.
const RUN_DATE = new Date(2026, 11, 3, 9, 5, 7);

function sampleResult(resultFile: string): AuditResult {
  return {
    url: 'http://localhost:4200/login',
    auditedAt: '2026-12-03T09:05:07+09:00',
    axeVersion: '4.14.1',
    summary: { critical: 1, serious: 0, moderate: 0, minor: 0, total: 1 },
    issues: [
      {
        sNo: 1,
        id: 'button-name::.icon-btn',
        severity: 'critical',
        rule: 'button-name',
        wcag: ['4.1.2'],
        issue: 'Buttons must have discernible text',
        solution: 'Add an aria-label.',
        referenceUrl: 'https://dequeuniversity.com/rules/axe/4.14/button-name',
        elementId: null,
        selector: '.icon-btn',
        elementCode: '<button class="icon-btn"></button>',
        screenshot: null,
        sourceFile: null,
        sourceConfidence: null,
        foundBy: 'axe',
      },
    ],
    resultFile,
    notes: [],
  };
}

describe('formatRunStamp', () => {
  it('formats local time as YYYYMMDD-HHmm', () => {
    expect(formatRunStamp(RUN_DATE)).toBe('20261203-0905');
  });
});

describe('formatLocalIsoTimestamp', () => {
  it('formats local time with the UTC offset and no milliseconds', () => {
    const stamp = formatLocalIsoTimestamp(RUN_DATE);
    expect(stamp).toMatch(/^2026-12-03T09:05:07([+-]\d{2}:\d{2})$/);
    expect(Date.parse(stamp)).toBe(RUN_DATE.getTime());
  });
});

describe('result files on disk', () => {
  let projectDir: string;

  beforeEach(async () => {
    projectDir = await mkdtemp(join(tmpdir(), 'a11y-result-file-'));
  });

  afterEach(async () => {
    await rm(projectDir, { recursive: true, force: true });
  });

  describe('allocateRun', () => {
    it('uses the run stamp for the result file and screenshot folder, with forward slashes', async () => {
      expect(await allocateRun(projectDir, RUN_DATE)).toEqual({
        runId: '20261203-0905',
        resultFile: 'a11y-reports/results/20261203-0905.json',
        screenshotDir: 'a11y-reports/screenshots/20261203-0905',
      });
    });

    it('adds -2, -3… when a result from the same minute already exists', async () => {
      const dir = join(projectDir, 'a11y-reports', 'results');
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, '20261203-0905.json'), '{}');
      expect(await allocateRun(projectDir, RUN_DATE)).toEqual({
        runId: '20261203-0905-2',
        resultFile: 'a11y-reports/results/20261203-0905-2.json',
        screenshotDir: 'a11y-reports/screenshots/20261203-0905-2',
      });
      await writeFile(join(dir, '20261203-0905-2.json'), '{}');
      expect((await allocateRun(projectDir, RUN_DATE)).runId).toBe('20261203-0905-3');
    });

    it('also skips a name whose screenshot folder already exists', async () => {
      await mkdir(join(projectDir, 'a11y-reports', 'screenshots', '20261203-0905'), {
        recursive: true,
      });
      expect((await allocateRun(projectDir, RUN_DATE)).runId).toBe('20261203-0905-2');
    });
  });

  describe('saveAuditResult', () => {
    it('writes the result to its resultFile and creates folders', async () => {
      const result = sampleResult('a11y-reports/results/20261203-0905.json');
      const written = await saveAuditResult(projectDir, result);
      expect(written).toBe(join(projectDir, 'a11y-reports', 'results', '20261203-0905.json'));
      expect(JSON.parse(await readFile(written, 'utf8'))).toEqual(result);
    });

    it('never overwrites an existing result file', async () => {
      const result = sampleResult('a11y-reports/results/20261203-0905.json');
      await saveAuditResult(projectDir, result);
      await expect(saveAuditResult(projectDir, result)).rejects.toThrow(ResultFileError);
    });

    it('refuses a resultFile outside a11y-reports/results', async () => {
      await expect(saveAuditResult(projectDir, sampleResult('../escape.json'))).rejects.toThrow(
        ResultFileError,
      );
      await expect(
        saveAuditResult(projectDir, sampleResult('a11y-reports/results/../../escape.json')),
      ).rejects.toThrow(ResultFileError);
    });
  });

  describe('updateAuditResult', () => {
    it('replaces an existing result file in place', async () => {
      const result = sampleResult('a11y-reports/results/20261203-0905.json');
      const written = await saveAuditResult(projectDir, result);
      const first = result.issues[0];
      if (!first) throw new Error('fixture has no issues');
      const mapped: AuditResult = {
        ...result,
        issues: [{ ...first, sourceFile: 'src/app/login.html:3', sourceConfidence: 'high' }],
      };
      expect(await updateAuditResult(written, mapped)).toBe(written);
      expect(await loadAuditResult(result.resultFile, projectDir)).toEqual(mapped);
      // No temporary files are left behind.
      expect(await readdir(join(projectDir, 'a11y-reports', 'results'))).toEqual([
        '20261203-0905.json',
      ]);
    });

    it('only updates files that already exist', async () => {
      const path = join(projectDir, 'a11y-reports', 'results', 'missing.json');
      await expect(updateAuditResult(path, sampleResult('x.json'))).rejects.toThrow(
        ResultFileError,
      );
    });
  });

  describe('loadAuditResult', () => {
    it('loads a saved result back identical', async () => {
      const result = sampleResult((await allocateRun(projectDir, RUN_DATE)).resultFile);
      await saveAuditResult(projectDir, result);
      expect(await loadAuditResult(result.resultFile, projectDir)).toEqual(result);
    });

    it('keeps focusPath through a round trip', async () => {
      const result = { ...sampleResult('a11y-reports/results/k.json'), focusPath: ['#a', '#b'] };
      await saveAuditResult(projectDir, result);
      expect(await loadAuditResult(result.resultFile, projectDir)).toEqual(result);
    });

    it('accepts an absolute path', async () => {
      const result = sampleResult('a11y-reports/results/abs.json');
      const written = await saveAuditResult(projectDir, result);
      expect(await loadAuditResult(written, projectDir)).toEqual(result);
    });

    it('says how to fix a missing file', async () => {
      await expect(loadAuditResult('a11y-reports/results/nope.json', projectDir)).rejects.toThrow(
        'Result file not found: a11y-reports/results/nope.json. Run audit first.',
      );
    });

    it('rejects a file that is not JSON', async () => {
      await writeFile(join(projectDir, 'bad.json'), 'not json');
      await expect(loadAuditResult('bad.json', projectDir)).rejects.toThrow(
        'Not a valid audit result: bad.json.',
      );
    });

    it('rejects JSON with the wrong shape', async () => {
      const broken = { ...sampleResult('x.json'), issues: [{ sNo: 'one' }] };
      await writeFile(join(projectDir, 'wrong.json'), JSON.stringify(broken));
      await expect(loadAuditResult('wrong.json', projectDir)).rejects.toThrow(
        'Not a valid audit result: wrong.json.',
      );
    });

    it('rejects an unknown severity', async () => {
      const result = sampleResult('x.json');
      const broken = { ...result, issues: [{ ...result.issues[0], severity: 'urgent' }] };
      await writeFile(join(projectDir, 'sev.json'), JSON.stringify(broken));
      await expect(loadAuditResult('sev.json', projectDir)).rejects.toThrow(ResultFileError);
    });
  });
});
