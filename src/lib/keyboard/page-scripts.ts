// Code that runs INSIDE the audited page (via page.evaluate). `installKeyboardHelpers` is
// serialised and sent to the browser, so it must be fully self-contained: no imports and no
// variables from this module.
//
// Browser types (document, Element…) are needed here only. This reference makes them visible
// to the whole TypeScript program; Node code must still not use them (approved in the M4 plan).
/// <reference lib="dom" />
import type { ClickableInfo, FocusStep } from './walk-types.js';

export type KeyboardHelpers = {
  /** Records each focusable element's (and its parent's) normal look, before any Tab press. */
  snapshotBaseline(): void;
  /** Describes the currently focused element, or null if focus is on the page itself. */
  readFocus(): FocusStep | null;
  /** Lists visible, never-focused elements to check for click handlers. */
  collectPotentialClickables(max: number): { capped: boolean };
  potential: Element[];
  /** Picks the clickable ones (listener / onclick / own pointer cursor), outermost only. */
  finishClickables(listenerIndexes: number[]): ClickableInfo[];
};

declare global {
  // Adding a property to the global Window needs interface merging; a `type` can't do that.
  // eslint-disable-next-line @typescript-eslint/consistent-type-definitions
  interface Window {
    __a11yKeyboard?: KeyboardHelpers;
  }
}

export function installKeyboardHelpers(): void {
  const FOCUSABLE =
    'a[href], area[href], button, input, select, textarea, iframe, summary, [tabindex], ' +
    '[contenteditable]:not([contenteditable="false"]), audio[controls], video[controls]';
  const SKIP_TAGS = new Set([
    'html',
    'head',
    'body',
    'script',
    'style',
    'noscript',
    'template',
    'label',
    'option',
    'optgroup',
    'br',
  ]);
  const SAMPLE_POINTS: [number, number][] = [
    [0.5, 0.5],
    [0.2, 0.2],
    [0.8, 0.2],
    [0.2, 0.8],
    [0.8, 0.8],
  ];

  const keys = new WeakMap<Element, number>();
  let nextKey = 1;
  const baseline = new WeakMap<Element, string>();
  const reached = new Set<Element>();

  // Read focus styles at their final value, not halfway through a transition.
  const noMotion = document.createElement('style');
  noMotion.textContent =
    '*, *::before, *::after { transition: none !important; animation: none !important; }';
  (document.head ?? document.documentElement).append(noMotion);

  function keyOf(el: Element): number {
    let key = keys.get(el);
    if (key === undefined) {
      key = nextKey++;
      keys.set(el, key);
    }
    return key;
  }

  function deepActiveElement(): Element | null {
    let el: Element | null = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el;
  }

  function isUniqueId(root: Document | ShadowRoot, id: string): boolean {
    return root.querySelectorAll(`#${CSS.escape(id)}`).length === 1;
  }

  /** Selector within the element's own document or shadow root. */
  function localSelector(el: Element): string {
    const root = el.getRootNode() as Document | ShadowRoot;
    const parts: string[] = [];
    let current: Element | null = el;
    while (current) {
      if (current.id && isUniqueId(root, current.id)) {
        parts.unshift(`#${CSS.escape(current.id)}`);
        break;
      }
      const tag = current.localName;
      if (tag === 'body' || tag === 'html') {
        parts.unshift(tag);
        break;
      }
      const parent: Element | null = current.parentElement;
      if (!parent) {
        parts.unshift(tag);
        break;
      }
      const sameTag = Array.from(parent.children).filter((child) => child.localName === tag);
      parts.unshift(
        sameTag.length > 1 ? `${tag}:nth-of-type(${sameTag.indexOf(current) + 1})` : tag,
      );
      current = parent;
    }
    return parts.join(' > ');
  }

  function selectorFor(el: Element): string {
    const root = el.getRootNode();
    const local = localSelector(el);
    return root instanceof ShadowRoot ? `${selectorFor(root.host)} >>> ${local}` : local;
  }

  /** The parts of an element's look that show focus: outline, box-shadow, border, background. */
  function focusLook(el: Element): string {
    const s = getComputedStyle(el);
    const outline =
      s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0
        ? `${s.outlineStyle} ${s.outlineWidth} ${s.outlineColor}`
        : 'none';
    return [
      outline,
      s.boxShadow,
      s.borderTopStyle,
      s.borderTopWidth,
      s.borderTopColor,
      s.borderRightStyle,
      s.borderRightWidth,
      s.borderRightColor,
      s.borderBottomStyle,
      s.borderBottomWidth,
      s.borderBottomColor,
      s.borderLeftStyle,
      s.borderLeftWidth,
      s.borderLeftColor,
      s.backgroundColor,
    ].join('|');
  }

  function remember(el: Element): void {
    if (!baseline.has(el)) baseline.set(el, focusLook(el));
  }

  function lookChanged(el: Element): boolean | null {
    const before = baseline.get(el);
    if (before === undefined) return null;
    if (focusLook(el) !== before) return true;
    // Focus rings drawn on a wrapper (e.g. :focus-within) count too.
    const parent = el.parentElement;
    return parent !== null && baseline.has(parent) && focusLook(parent) !== baseline.get(parent);
  }

  function visibility(el: Element): Pick<FocusStep, 'offscreen' | 'zeroSize' | 'covered'> {
    const rect = el.getBoundingClientRect();
    const zeroSize = rect.width < 1 || rect.height < 1;
    const root = el.getRootNode() as Document | ShadowRoot;
    let inView = 0;
    let visible = 0;
    for (const [fx, fy] of SAMPLE_POINTS) {
      const x = rect.left + rect.width * fx;
      const y = rect.top + rect.height * fy;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      inView += 1;
      const hit = root.elementFromPoint(x, y);
      if (hit && (hit === el || el.contains(hit) || hit.contains(el))) visible += 1;
    }
    return { zeroSize, offscreen: !zeroSize && inView === 0, covered: inView > 0 && visible === 0 };
  }

  function describe(el: Element): Pick<FocusStep, 'selector' | 'html' | 'elementId'> {
    return {
      selector: selectorFor(el),
      html: el.outerHTML.slice(0, 2000),
      elementId: el.id || null,
    };
  }

  function isUnderReached(el: Element): boolean {
    for (let a = el.parentElement; a; a = a.parentElement) if (reached.has(a)) return true;
    return false;
  }

  function hasOwnPointer(el: Element): boolean {
    if (getComputedStyle(el).cursor !== 'pointer') return false;
    const parent = el.parentElement;
    return !parent || getComputedStyle(parent).cursor !== 'pointer';
  }

  const helpers: KeyboardHelpers = {
    potential: [],

    snapshotBaseline() {
      for (const el of Array.from(document.querySelectorAll(FOCUSABLE))) {
        remember(el);
        if (el.parentElement) remember(el.parentElement);
      }
    },

    readFocus() {
      const el = deepActiveElement();
      if (!el || el === document.body || el === document.documentElement) return null;
      reached.add(el);
      const rect = el.getBoundingClientRect();
      const tabAttr = el.getAttribute('tabindex');
      const tabIndex = tabAttr === null ? null : Number.parseInt(tabAttr, 10);
      return {
        key: keyOf(el),
        ...describe(el),
        tabIndex: Number.isNaN(tabIndex) ? null : tabIndex,
        box: {
          x: rect.left + scrollX,
          y: rect.top + scrollY,
          width: rect.width,
          height: rect.height,
        },
        ...visibility(el),
        styleChanged: lookChanged(el),
      };
    },

    collectPotentialClickables(max) {
      // Elements that are, or contain, something that got focus are fine.
      const containsReached = new Set<Element>();
      for (const el of reached) {
        for (let a: Element | null = el; a; a = a.parentElement) containsReached.add(a);
      }
      const potential: Element[] = [];
      let capped = false;
      for (const el of Array.from(document.querySelectorAll('body *'))) {
        if (SKIP_TAGS.has(el.localName)) continue;
        if (containsReached.has(el) || isUnderReached(el)) continue;
        if (el.hasAttribute('disabled') || el.closest('[inert]')) continue;
        if (!el.checkVisibility()) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) continue;
        if (potential.length >= max) {
          capped = true;
          break;
        }
        potential.push(el);
      }
      helpers.potential = potential;
      return { capped };
    },

    finishClickables(listenerIndexes) {
      const withListener = new Set(listenerIndexes);
      const clickable = helpers.potential.filter(
        (el, index) =>
          withListener.has(index) ||
          el.hasAttribute('onclick') ||
          (el instanceof HTMLElement && typeof el.onclick === 'function') ||
          hasOwnPointer(el),
      );
      // Report only the outermost element of a clickable group.
      const set = new Set(clickable);
      return clickable
        .filter((el) => {
          for (let a = el.parentElement; a; a = a.parentElement) if (set.has(a)) return false;
          return true;
        })
        .map(describe);
    },
  };

  window.__a11yKeyboard = helpers;
}
