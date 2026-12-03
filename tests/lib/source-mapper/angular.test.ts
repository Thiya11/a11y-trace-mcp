import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  angularClassNames,
  extractAngularTemplate,
  resolveAngularTemplate,
} from '../../../src/lib/source-mapper/angular.js';
import { listProjectFiles } from '../../../src/lib/source-mapper/project-files.js';

const INLINE = [
  "import { Component } from '@angular/core';", // 1
  '', // 2
  '@Component({', // 3
  "  selector: 'app-root',", // 4
  '  template: `', // 5
  '    <header>', // 6
  '      <img class="logo" />', // 7
  '    </header>', // 8
  '  `,', // 9
  '})', // 10
  'export class App {}', // 11
].join('\n');

describe('angularClassNames', () => {
  it('drops the underscore that dev builds add', () => {
    expect(angularClassNames('_LoginForm')).toEqual(['LoginForm', '_LoginForm']);
  });

  it('also tries without a numeric suffix added for duplicate names', () => {
    expect(angularClassNames('_Header2')).toEqual(['Header2', '_Header2', 'Header']);
  });

  it('keeps a normal name as is', () => {
    expect(angularClassNames('LoginComponent')).toEqual(['LoginComponent']);
  });
});

describe('extractAngularTemplate', () => {
  it('finds an inline template and the line it starts on', () => {
    const found = extractAngularTemplate(INLINE, { className: 'App', selector: 'app-root' });
    expect(found).toMatchObject({ kind: 'inline', lineOffset: 5 });
    expect(found?.kind === 'inline' && found.template.split('\n')[2]).toBe(
      '      <img class="logo" />',
    );
  });

  it('finds templateUrl', () => {
    const source =
      "@Component({\n  selector: 'app-login',\n  templateUrl: './login.html',\n})\nexport class Login {}";
    expect(extractAngularTemplate(source, { className: 'Login', selector: null })).toEqual({
      kind: 'url',
      url: './login.html',
    });
  });

  it('picks the decorator of the right class when a file has several', () => {
    const source =
      "@Component({ selector: 'a-one', template: '<p>one</p>' })\nexport class One {}\n" +
      "@Component({ selector: 'a-two', templateUrl: './two.html' })\nexport class Two {}";
    expect(extractAngularTemplate(source, { className: 'Two', selector: null })).toEqual({
      kind: 'url',
      url: './two.html',
    });
    expect(extractAngularTemplate(source, { className: null, selector: 'a-one' })).toMatchObject({
      kind: 'inline',
      template: '<p>one</p>',
      lineOffset: 1,
    });
  });

  it('returns null when there is no matching component', () => {
    expect(extractAngularTemplate(INLINE, { className: 'Other', selector: 'x-other' })).toBeNull();
  });
});

describe('resolveAngularTemplate', () => {
  let projectDir: string;

  beforeEach(async () => {
    projectDir = await mkdtemp(join(tmpdir(), 'a11y-angular-'));
    await mkdir(join(projectDir, 'src', 'app', 'login'), { recursive: true });
    await writeFile(join(projectDir, 'src', 'app', 'app.ts'), INLINE);
    await writeFile(
      join(projectDir, 'src', 'app', 'login', 'login-form.ts'),
      "@Component({\n  selector: 'app-login-form',\n  templateUrl: './login-form.html',\n})\nexport class LoginForm {}\n",
    );
    await writeFile(
      join(projectDir, 'src', 'app', 'login', 'login-form.html'),
      '<form>\n  <input id="u" />\n</form>\n',
    );
    await mkdir(join(projectDir, 'node_modules', 'lib'), { recursive: true });
    await writeFile(
      join(projectDir, 'node_modules', 'lib', 'x.ts'),
      "@Component({ selector: 'app-login-form', template: '<b></b>' }) export class LoginForm {}",
    );
  });

  afterEach(async () => {
    await rm(projectDir, { recursive: true, force: true });
  });

  it('finds the template file by component selector', async () => {
    const files = await listProjectFiles(projectDir);
    const found = await resolveAngularTemplate(files, {
      className: '_LoginForm',
      selector: 'app-login-form',
    });
    expect(found).toEqual({
      file: join(projectDir, 'src', 'app', 'login', 'login-form.html'),
      template: '<form>\n  <input id="u" />\n</form>\n',
      lineOffset: 1,
      component: 'LoginForm',
    });
  });

  it('finds an inline template by class name when there is no selector', async () => {
    const files = await listProjectFiles(projectDir);
    const found = await resolveAngularTemplate(files, { className: '_App', selector: null });
    expect(found?.file).toBe(join(projectDir, 'src', 'app', 'app.ts'));
    expect(found?.lineOffset).toBe(5);
    expect(found?.component).toBe('App');
  });

  it('returns null when the component is not in the project', async () => {
    const files = await listProjectFiles(projectDir);
    expect(
      await resolveAngularTemplate(files, { className: '_Missing', selector: 'x-missing' }),
    ).toBeNull();
  });
});
