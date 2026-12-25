// A press belongs to the control it began on (packages/ui/client/press-guard.ts). With real input in a browser:
// tools/e2e/console-press.spec.ts.
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { guardPresses } from '../../../../packages/ui/client/press-guard.ts';

/** An element of a tag, inside an optional parent; a label can name its field. */
class FakeElement {
  readonly tag: string;
  readonly parent: FakeElement | null;
  readonly control: FakeElement | null;
  constructor(tag: string, parent: FakeElement | null = null, control: FakeElement | null = null) {
    this.tag = tag;
    this.parent = parent;
    this.control = control;
  }
  closest(selector: string): FakeElement | null {
    const tags = selector.split(',').map((s) => s.trim());
    for (let el: FakeElement | null = this; el; el = el.parent) if (tags.includes(el.tag)) return el;
    return null;
  }
}

type Fired = { target: FakeElement; timeStamp: number; [key: string]: unknown };
let listeners: Map<string, Set<(e: unknown) => void>>;
let unwire: () => void;
let clock: number;
const savedElement = globalThis.Element;

beforeEach(() => {
  listeners = new Map();
  clock = 0;
  Object.assign(globalThis, { Element: FakeElement });
  unwire = guardPresses({
    addEventListener: (type: string, h: (e: unknown) => void) => void (listeners.get(type) ?? listeners.set(type, new Set()).get(type)!).add(h),
    removeEventListener: (type: string, h: (e: unknown) => void) => void listeners.get(type)?.delete(h),
  } as unknown as Window);
});
afterEach(() => {
  unwire();
  Object.assign(globalThis, { Element: savedElement });
});

function fire(type: string, target: FakeElement, more: Record<string, unknown> = {}): boolean {
  let dropped = false;
  const event: Fired = { type, target, timeStamp: (clock += 5), preventDefault() {}, stopImmediatePropagation: () => void (dropped = true), ...more };
  for (const h of listeners.get(type) ?? []) h(event);
  return dropped;
}
const down = (el: FakeElement, pointerId = 1) => fire('pointerdown', el, { pointerId });
const up = (el: FakeElement, pointerId = 1) => fire('pointerup', el, { pointerId });
/** Whether the guard dropped a pointer's click there. */
const click = (el: FakeElement, more: Record<string, unknown> = { pointerId: 1 }) => fire('click', el, { detail: 1, ...more });

const back = new FakeElement('button');
const script = new FakeElement('button');
const page = new FakeElement('div');

test('a press let go over another control presses nothing; the next press is its own', () => {
  down(new FakeElement('span', back));
  up(new FakeElement('span', script));
  assert.equal(click(new FakeElement('span', script)), true);
  down(script);
  up(script);
  assert.equal(click(script), false);
});

test('a press on one control clicks it, whatever part of it the finger was on', () => {
  down(new FakeElement('svg', back));
  up(back);
  assert.equal(click(new FakeElement('span', back)), false);
});

test('a browser whose click does not say its pointer, or names another: the press that ended last', () => {
  for (const pointer of [{}, { pointerId: 9 }]) {
    down(back);
    up(script);
    assert.equal(click(script, pointer), true);
    down(script);
    up(script);
    assert.equal(click(script, pointer), false);
  }
});

test('keys and assistive technology are never judged, even right after a press that began elsewhere', () => {
  down(back);
  up(script);
  assert.equal(click(script, { detail: 0, pointerId: -1 }), false, 'Enter, Space, element.click()');
  clock += 5000;
  for (const pointer of [{}, { pointerId: 1 }, { pointerId: 9 }]) assert.equal(click(script, pointer), false, 'a click long after the press');
  // The hold before never clicked: it isn't this one's either, once another press has begun.
  down(script, 2);
  up(script, 2);
  assert.equal(click(script, { pointerId: 2 }), false);
  assert.equal(click(script, {}), false);
});

test('two fingers: each click is judged by its own press', () => {
  down(back, 1);
  down(script, 2);
  up(script, 2);
  assert.equal(click(script, { pointerId: 2 }), false);
  up(script, 1);
  assert.equal(click(script, { pointerId: 1 }), true);
});

test('a press that began on no control, or was taken away, is the browser\'s', () => {
  down(page);
  up(page);
  assert.equal(click(script), false);
  down(back);
  fire('pointercancel', back, { pointerId: 1 });
  assert.equal(click(script, {}), false);
  down(back);
  up(page);
  assert.equal(click(page), false, 'let go over no control');
});

test('a label is its field, and a select is one control with its button and options', () => {
  const field = new FakeElement('input');
  const label = new FakeElement('label', null, field);
  down(new FakeElement('span', label));
  up(label);
  assert.equal(click(label), false, 'the label');
  assert.equal(click(field), false, 'and the click it forwards');
  down(label);
  up(field);
  assert.equal(click(field), false, 'the finger slid from the label to its field');
  const select = new FakeElement('select');
  down(new FakeElement('button', select));
  up(new FakeElement('option', select));
  assert.equal(click(new FakeElement('option', select)), false);
});

test('unwired, it listens to nothing', () => {
  unwire();
  assert.equal([...listeners.values()].reduce((n, set) => n + set.size, 0), 0);
});
