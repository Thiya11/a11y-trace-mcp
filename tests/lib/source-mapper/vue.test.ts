import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { listProjectFiles } from '../../../src/lib/source-mapper/project-files.js';
import { extractVueTemplate, resolveVueFile } from '../../../src/lib/source-mapper/vue.js';

const SFC = [
  '<script setup>', // 1
  "const a = '<template>not this</template>';", // 2
  '</script>', // 3
  '', // 4
  '<template>', // 5
  '  <form>', // 6
  '    <template v-if="x"><b>nested</b></template>', // 7
  '    <input id="u" />', // 8
  '  </form>', // 9
  '</template>', // 10
  '', // 11
  '<style scoped>', // 12
  '.a { color: red; }', // 13
  '</style>', // 14
].join('\n');

describe('extractVueTemplate', () => {
  it('returns the top-level <template> block and the line it starts on', () => {
    const found = extractVueTemplate(SFC);
    expect(found?.lineOffset).toBe(5);
    const lines = found?.template.split('\n') ?? [];
    expect(lines[3]).toBe('    <input id="u" />'); // template line 4 = file line 8
    expect(found?.template).toContain('<template v-if="x">');
    expect(found?.template).not.toContain('<style');
  });

  it('returns null for a file without a template', () => {
    expect(extractVueTemplate('<script setup>\nconst a = 1;\n</script>\n')).toBeNull();
  });
});

describe('resolveVueFile', () => {
  let projectDir: string;

  beforeEach(async () => {
    projectDir = await mkdtemp(join(tmpdir(), 'a11y-vue-'));
    await mkdir(join(projectDir, 'src', 'components'), { recursive: true });
    await writeFile(join(projectDir, 'src', 'components', 'LoginForm.vue'), SFC);
    await writeFile(join(projectDir, 'src', 'App.vue'), '<template><p /></template>');
  });

  afterEach(async () => {
    await rm(projectDir, { recursive: true, force: true });
  });

  it('uses an absolute __file inside the project', async () => {
    const files = await listProjectFiles(projectDir);
    const abs = join(projectDir, 'src', 'components', 'LoginForm.vue').replaceAll('\\', '/');
    expect(await resolveVueFile(abs, files)).toBe(
      join(projectDir, 'src', 'components', 'LoginForm.vue'),
    );
  });

  it('matches a path from another machine by its ending', async () => {
    const files = await listProjectFiles(projectDir);
    expect(await resolveVueFile('/home/ci/build/app/src/components/LoginForm.vue', files)).toBe(
      join(projectDir, 'src', 'components', 'LoginForm.vue'),
    );
    expect(await resolveVueFile('src/App.vue', files)).toBe(join(projectDir, 'src', 'App.vue'));
  });

  it('returns null when no project file matches', async () => {
    const files = await listProjectFiles(projectDir);
    expect(await resolveVueFile('/elsewhere/Nope.vue', files)).toBeNull();
  });

  it('never resolves to a file outside the project', async () => {
    const files = await listProjectFiles(projectDir);
    expect(await resolveVueFile('/etc/passwd', files)).toBeNull();
  });
});
