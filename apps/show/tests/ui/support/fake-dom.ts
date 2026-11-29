// Just enough DOM for a node test of the projector's drawing (apps/stage/render/drum.ts and drum-cards.ts, the Check's
// render/check.ts): elements with classes, inline style, data attributes, attributes, text and children, made by
// `document.createElement(NS)`, and `window` and `HTMLElement` for what the drum view checks. `installFakeDom()` also makes a `.css` import an empty
// module, so a page module that imports its stylesheet loads. Call it before importing such a module, with a dynamic
// `await import(…)`. Nothing is laid out or drawn: `offsetWidth` is a fixed number.
import { registerHooks } from 'node:module';

/** A style declaration: any property set on it, and `setProperty` for custom properties. */
export class FakeStyle {
  [name: string]: unknown;
  setProperty(name: string, value: string): void {
    this[name] = value;
  }

  getPropertyValue(name: string): string {
    const value = this[name];
    return typeof value === 'string' ? value : '';
  }

  removeProperty(name: string): void {
    delete this[name];
  }
}

export class FakeElement {
  readonly tagName: string;
  id = '';
  readonly style = new FakeStyle();
  readonly dataset: Record<string, string> = {};
  readonly attributes = new Map<string, string>();
  readonly children: FakeElement[] = [];
  parent: FakeElement | null = null;
  hidden = false;
  /** A text node's text (`#text`), or what a renderer set. */
  textContent = '';
  readonly offsetWidth = 100;
  private readonly classes = new Set<string>();
  readonly classList = {
    add: (...names: string[]): void => names.forEach((n) => this.classes.add(n)),
    remove: (...names: string[]): void => names.forEach((n) => this.classes.delete(n)),
    contains: (name: string): boolean => this.classes.has(name),
  };

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
  }

  get className(): string {
    return [...this.classes].join(' ');
  }

  set className(value: string) {
    this.classes.clear();
    for (const name of value.split(/\s+/).filter(Boolean)) this.classes.add(name);
  }

  get firstElementChild(): FakeElement | null {
    return this.children[0] ?? null;
  }

  get firstChild(): FakeElement | null {
    return this.children[0] ?? null;
  }

  /** A text node's text, as `Text.data` (the same as its `textContent`). */
  get data(): string {
    return this.textContent;
  }

  set data(value: string) {
    this.textContent = value;
  }

  get lastElementChild(): FakeElement | null {
    return this.children.at(-1) ?? null;
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  /** Nothing is dispatched: listeners are only kept off. */
  addEventListener(): void {}
  removeEventListener(): void {}

  /** A string becomes a text node (`#text`), as the DOM's `append` makes one. */
  append(...nodes: (FakeElement | string)[]): void {
    for (const item of nodes) {
      const node = typeof item === 'string' ? Object.assign(new FakeElement('#text'), { textContent: item }) : item;
      node.parent?.removeChild(node);
      node.parent = this;
      this.children.push(node);
    }
  }

  replaceChildren(...nodes: (FakeElement | string)[]): void {
    for (const child of this.children.splice(0)) child.parent = null;
    this.append(...nodes);
  }

  removeChild(node: FakeElement): void {
    const at = this.children.indexOf(node);
    if (at >= 0) this.children.splice(at, 1);
    node.parent = null;
  }

  remove(): void {
    this.parent?.removeChild(this);
  }

  /** `.class` selectors only, depth first. */
  querySelector(selector: string): FakeElement | null {
    if (!selector.startsWith('.')) throw new Error(`fake-dom: only class selectors (${selector})`);
    const name = selector.slice(1);
    for (const child of this.children) {
      if (child.classList.contains(name)) return child;
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }
}

/** The elements made so far, by tag name: a test can see whether anything was made again. */
export const made = new Map<string, number>();

let installed = false;

export function installFakeDom(): void {
  if (installed) return;
  installed = true;
  registerHooks({
    load(url, context, nextLoad) {
      if (url.startsWith('file:') && url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true };
      return nextLoad(url, context);
    },
  });
  const create = (tag: string): FakeElement => {
    made.set(tag, (made.get(tag) ?? 0) + 1);
    return new FakeElement(tag);
  };
  Object.assign(globalThis, {
    HTMLElement: FakeElement,
    document: {
      createElement: create,
      createElementNS: (_ns: string, tag: string) => create(tag),
      createTextNode: (text: string) => Object.assign(new FakeElement('#text'), { textContent: text }),
    },
    window: { addEventListener() {}, removeEventListener() {} },
  });
}
