// Code that runs INSIDE the audited page (via page.evaluate). `collectMappingInfo` is
// serialised and sent to the browser, so it must be self-contained: no imports, no variables
// from this module. Browser types come from the `/// <reference lib="dom" />` in
// ../keyboard/page-scripts.ts.
import type { ElementFingerprint } from './line-match.js';

export type Framework = 'angular' | 'vue' | 'unknown';

export type ElementOwner =
  /** Angular: runtime class name (e.g. `_LoginForm`) and element selector (e.g. `app-login-form`). */
  | { kind: 'angular'; className: string | null; selector: string | null }
  /** Vue: the component's `__file` (absolute path from the dev server) and name. */
  | { kind: 'vue'; file: string | null; name: string | null };

export type ElementInfo = { fingerprint: ElementFingerprint; owner: ElementOwner | null };

export type PageMappingInfo = {
  framework: Framework;
  /** False when the framework is there but its dev-mode debug info is not (production build). */
  devInfo: boolean;
  /** One entry per selector; null when the selector is invalid or not on the page. */
  elements: (ElementInfo | null)[];
};

export function collectMappingInfo(input: {
  selectors: string[];
  attributes: readonly string[];
}): PageMappingInfo {
  // Minimal shapes of Vue's internal objects that we read.
  type VNode = {
    el?: Node | null;
    anchor?: Node | null;
    component?: VueInstance | null;
    children?: unknown;
    suspense?: { activeBranch?: VNode | null } | null;
  };
  type VueInstance = {
    type?: { __file?: string; __name?: string; name?: string };
    subTree?: VNode | null;
  };
  type AngularComponent = { constructor?: { name?: string; ɵcmp?: { selectors?: unknown[][] } } };
  type AngularDebug = { getOwningComponent?: (el: Element) => AngularComponent | null };
  type WithVueApp = Element & { __vue_app__?: { _instance?: VueInstance | null } };

  const ngDebug = (window as unknown as { ng?: AngularDebug }).ng;

  /** `a >>> b` crosses into open shadow roots, like the selectors our other tools produce. */
  function find(selector: string): Element | null {
    try {
      let scope: Document | ShadowRoot | Element = document;
      let found: Element | null = null;
      for (const part of selector.split(' >>> ')) {
        found = scope.querySelector(part);
        if (!found) return null;
        scope = found.shadowRoot ?? found;
      }
      return found;
    } catch {
      return null;
    }
  }

  function fingerprint(el: Element): ElementFingerprint {
    const text = Array.from(el.childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.textContent ?? '')
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 120);
    const attributes: Record<string, string> = {};
    for (const name of input.attributes) {
      const value = el.getAttribute(name);
      if (value !== null) attributes[name] = value;
    }
    return {
      tag: el.localName,
      id: el.id || null,
      classes: Array.from(el.classList),
      text,
      attributes,
    };
  }

  function vueAppFor(el: Element): WithVueApp | null {
    for (let node: Element | null = el; node; node = node.parentElement) {
      if ((node as WithVueApp).__vue_app__) return node as WithVueApp;
    }
    return null;
  }

  /** DOM nodes a component instance rendered (a fragment renders a range of siblings). */
  function renderedNodes(instance: VueInstance): Node[] {
    const tree = instance.subTree;
    if (!tree?.el) return [];
    const nodes: Node[] = [tree.el];
    if (tree.anchor && tree.anchor !== tree.el) {
      for (let node = tree.el.nextSibling; node && node !== tree.anchor; node = node.nextSibling) {
        nodes.push(node);
      }
    }
    return nodes;
  }

  function childInstances(vnode: unknown, out: VueInstance[]): void {
    if (!vnode || typeof vnode !== 'object') return;
    const node = vnode as VNode;
    if (node.component) {
      out.push(node.component);
      return;
    }
    if (node.suspense?.activeBranch) childInstances(node.suspense.activeBranch, out);
    if (Array.isArray(node.children)) for (const child of node.children) childInstances(child, out);
  }

  /**
   * The deepest component whose rendered DOM contains `el`. Static template parts have no
   * __vueParentComponent, so we walk the component tree from the app root instead.
   */
  function vueOwner(el: Element): VueInstance | null {
    const app = vueAppFor(el)?.__vue_app__?._instance;
    if (!app) return null;
    let owner: VueInstance | null = null;
    const visit = (instance: VueInstance): void => {
      const contains = renderedNodes(instance).some((n) => n === el || n.contains(el));
      if (!contains) return;
      owner = instance;
      const children: VueInstance[] = [];
      childInstances(instance.subTree, children);
      children.forEach(visit);
    };
    visit(app);
    return owner;
  }

  const targets = input.selectors.map(find);
  const anyVue =
    targets.some((el) => el && vueAppFor(el)) || !!document.querySelector('[data-v-app]');
  let framework: Framework = 'unknown';
  let devInfo = false;
  if (ngDebug?.getOwningComponent) {
    framework = 'angular';
    devInfo = true;
  } else if (document.querySelector('[ng-version]')) {
    framework = 'angular';
  } else if (anyVue) {
    framework = 'vue';
    const root =
      targets.map((el) => el && vueAppFor(el)).find(Boolean) ??
      (document.querySelector('[data-v-app]') as WithVueApp | null);
    devInfo = typeof root?.__vue_app__?._instance?.type?.__file === 'string';
  }

  const elements = targets.map((el): ElementInfo | null => {
    if (!el) return null;
    let owner: ElementOwner | null = null;
    if (framework === 'angular' && devInfo) {
      const component = ngDebug?.getOwningComponent?.(el) ?? null;
      const ctor = component?.constructor;
      const first = ctor?.ɵcmp?.selectors?.[0]?.[0];
      owner = component
        ? {
            kind: 'angular',
            className: ctor?.name ?? null,
            selector: typeof first === 'string' ? first : null,
          }
        : null;
    } else if (framework === 'vue' && devInfo) {
      const instance = vueOwner(el) as VueInstance | null;
      owner = instance
        ? {
            kind: 'vue',
            file: instance.type?.__file ?? null,
            name: instance.type?.__name ?? instance.type?.name ?? null,
          }
        : null;
    }
    return { fingerprint: fingerprint(el), owner };
  });

  return { framework, devInfo, elements };
}
