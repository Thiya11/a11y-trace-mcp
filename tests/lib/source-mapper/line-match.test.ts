import { describe, expect, it } from 'vitest';
import {
  matchElementLine,
  parseTemplateTags,
  type ElementFingerprint,
} from '../../../src/lib/source-mapper/line-match.js';

function element(
  overrides: Partial<ElementFingerprint> & Pick<ElementFingerprint, 'tag'>,
): ElementFingerprint {
  return { id: null, classes: [], text: '', attributes: {}, ...overrides };
}

const LOGIN = [
  '<form class="login-form">', // 1
  '  <input id="username" type="text" placeholder="Username" />', // 2
  '  <input type="password" name="password" />', // 3
  '  <p class="hint">At least 8 characters</p>', // 4
  '  <button class="icon-btn" type="button">', // 5
  '    <svg width="16" height="16" aria-hidden="true"></svg>', // 6
  '  </button>', // 7
  '  <button type="submit" class="primary">Sign in</button>', // 8
  '</form>', // 9
  '<ul class="footer-links">', // 10
  '  @for (link of links; track link.label) {', // 11
  '    <li>', // 12
  '      <img class="link-icon" [src]="link.icon" />', // 13
  '      <span>{{ link.label }}</span>', // 14
  '    </li>', // 15
  '  }', // 16
  '</ul>', // 17
].join('\n');

describe('parseTemplateTags', () => {
  it('finds opening tags with their line, static attributes, classes and text', () => {
    const tags = parseTemplateTags(LOGIN);
    expect(tags.map((t) => `${t.line}:${t.tag}`)).toEqual([
      '1:form',
      '2:input',
      '3:input',
      '4:p',
      '5:button',
      '6:svg',
      '8:button',
      '10:ul',
      '12:li',
      '13:img',
      '14:span',
    ]);
    const hint = tags.find((t) => t.tag === 'p');
    expect(hint).toMatchObject({ classTokens: ['hint'], text: 'At least 8 characters' });
    expect(tags.find((t) => t.line === 2)?.staticAttrs).toEqual({
      id: 'username',
      type: 'text',
      placeholder: 'Username',
    });
  });

  it('treats Angular and Vue bindings as dynamic, but keeps their class names', () => {
    const tags = parseTemplateTags(
      '<img [src]="a" [class.active]="on" />\n<div :class="{ selected: isOn, \'is-big\': big }" :id="x" v-bind:title="t" @click="go">',
    );
    expect(tags[0]?.staticAttrs).toEqual({});
    expect(tags[0]?.boundAttrs).toEqual(['src', 'class.active']);
    expect(tags[0]?.classTokens).toEqual(['active']);
    expect(tags[1]?.staticAttrs).toEqual({});
    expect(tags[1]?.classTokens).toEqual(expect.arrayContaining(['selected', 'is-big']));
  });

  it('handles tags split over several lines and ">" inside quotes', () => {
    const tags = parseTemplateTags('<button\n  class="go"\n  title="a > b"\n>Go</button>');
    expect(tags).toHaveLength(1);
    expect(tags[0]).toMatchObject({
      line: 1,
      staticAttrs: { class: 'go', title: 'a > b' },
      text: 'Go',
    });
  });

  it('ignores comments and closing tags', () => {
    const tags = parseTemplateTags('<!-- <img class="old"> -->\n<img class="new">\n</div>');
    expect(tags.map((t) => `${t.line}:${t.classTokens.join()}`)).toEqual(['2:new']);
  });
});

describe('matchElementLine', () => {
  it('is high confidence for a unique id', () => {
    expect(
      matchElementLine(
        LOGIN,
        element({ tag: 'input', id: 'username', attributes: { type: 'text' } }),
      ),
    ).toEqual({ line: 2, confidence: 'high' });
  });

  it('is high confidence for a unique class', () => {
    expect(matchElementLine(LOGIN, element({ tag: 'button', classes: ['icon-btn'] }))).toEqual({
      line: 5,
      confidence: 'high',
    });
  });

  it('uses static attributes to tell elements apart', () => {
    expect(
      matchElementLine(
        LOGIN,
        element({ tag: 'input', attributes: { type: 'password', name: 'password' } }),
      ),
    ).toEqual({ line: 3, confidence: 'high' });
  });

  it('uses text to tell elements apart', () => {
    expect(
      matchElementLine(LOGIN, element({ tag: 'button', classes: ['primary'], text: 'Sign in' })),
    ).toEqual({ line: 8, confidence: 'high' });
  });

  it('maps elements rendered in a loop to the template line', () => {
    expect(
      matchElementLine(
        LOGIN,
        element({ tag: 'img', classes: ['link-icon'], attributes: { src: 'privacy.png' } }),
      ),
    ).toEqual({ line: 13, confidence: 'high' });
  });

  it('ignores classes the framework adds at runtime', () => {
    expect(
      matchElementLine(
        LOGIN,
        element({ tag: 'p', classes: ['hint', 'ng-star-inserted'], text: 'At least 8 characters' }),
      ),
    ).toEqual({ line: 4, confidence: 'high' });
  });

  it('treats the only tag of its kind as high confidence', () => {
    expect(matchElementLine(LOGIN, element({ tag: 'ul' }))).toEqual({
      line: 10,
      confidence: 'high',
    });
  });

  it('is medium confidence when several lines match, returning the best one', () => {
    const template =
      '<li class="item">A</li>\n<li class="item">B</li>\n<li class="item other">C</li>';
    expect(matchElementLine(template, element({ tag: 'li', classes: ['item'] }))).toEqual({
      line: 1,
      confidence: 'medium',
    });
  });

  it('is low confidence with no line when nothing matches', () => {
    expect(matchElementLine(LOGIN, element({ tag: 'table' }))).toEqual({
      line: null,
      confidence: 'low',
    });
  });

  it('does not match an element whose static attribute differs', () => {
    expect(
      matchElementLine(
        '<input type="text" />',
        element({ tag: 'input', attributes: { type: 'checkbox' } }),
      ),
    ).toEqual({ line: null, confidence: 'low' });
  });

  it('accepts interpolated text', () => {
    expect(matchElementLine(LOGIN, element({ tag: 'span', text: 'Privacy' }))).toEqual({
      line: 14,
      confidence: 'high',
    });
  });
});
