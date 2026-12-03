// End-to-end check of the M1 pipeline against real axe-core output:
// raw axe JSON -> Issue drafts -> AuditResult, compared with a hand-written expected file.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AxeResults } from 'axe-core';
import type { AuditResult } from '../../src/types.js';
import { axeResultsToIssues } from '../../src/lib/axe-converter.js';
import { buildAuditResult } from '../../src/lib/report.js';
import { loadAuditResult, saveAuditResult } from '../../src/lib/result-file.js';

const FIXTURES = join(import.meta.dirname, '..', 'fixtures', 'axe');

async function readJson<T>(name: string): Promise<T> {
  return JSON.parse(await readFile(join(FIXTURES, name), 'utf8')) as T;
}

async function convertFixture(): Promise<{ actual: AuditResult; expected: AuditResult }> {
  const raw = await readJson<AxeResults>('sample.axe.json');
  const expected = await readJson<AuditResult>('sample.expected.json');
  const { issues: drafts, notes } = axeResultsToIssues(raw);
  const actual = buildAuditResult({
    url: expected.url,
    auditedAt: expected.auditedAt,
    axeVersion: raw.testEngine.version,
    resultFile: expected.resultFile,
    drafts,
    notes,
  });
  return { actual, expected };
}

describe('axe fixture: sample.html', () => {
  let projectDir: string;

  beforeEach(async () => {
    projectDir = await mkdtemp(join(tmpdir(), 'a11y-fixture-'));
  });

  afterEach(async () => {
    await rm(projectDir, { recursive: true, force: true });
  });

  it('converts the raw axe output into exactly the expected AuditResult', async () => {
    const { actual, expected } = await convertFixture();
    expect(actual).toEqual(expected);
  });

  it('gives the same ids when converted twice', async () => {
    const first = await convertFixture();
    const second = await convertFixture();
    expect(second.actual.issues.map((i) => i.id)).toEqual(first.actual.issues.map((i) => i.id));
  });

  it('saves and loads back identical', async () => {
    const { actual } = await convertFixture();
    await saveAuditResult(projectDir, actual);
    expect(await loadAuditResult(actual.resultFile, projectDir)).toEqual(actual);
  });
});
