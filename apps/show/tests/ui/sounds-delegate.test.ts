// Mouse presses and fixed controls sound immediately. Phones can defer both sounds in scrolling lists.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { wireTouchSounds, type TouchWiring } from '../../../../packages/ui/sounds/delegate.ts';
import { TAP_GAP_MS, registerTouchSounds } from '../../../../packages/ui/sounds/touch.ts';

/** An element that matches the selectors it is given, inside an optional parent. */
class FakeElement {
  readonly kinds: string[];
  readonly parent: FakeElement | null;
  readonly attrs: Record<string, string>;
  constructor(kinds: string[], parent: FakeElement | null = null, attrs: Record<string, string> = {}) {
    this.kinds = kinds;
    this.parent = parent;
    this.attrs = attrs;
  }
  matches(selector: string): boolean {
    return selector.split(',').some((s) => this.kinds.includes(s.trim()));
  }
  closest(selector: string): FakeElement | null {
    for (let el: FakeElement | null = this; el; el = el.parent) if (el.matches(selector)) return el;
    return null;
  }
  getAttribute(name: string): string | null {
    return this.attrs[name] ?? null;
  }
}

type Handler = (e: unknown) => void;

function fakeTarget() {
  const handlers = new Map<string, Set<Handler>>();
  return {
    addEventListener(type: string, h: Handler) {
      if (!handlers.has(type)) handlers.set(type, new Set());
      handlers.get(type)!.add(h);
    },
    removeEventListener(type: string, h: Handler) {
      handlers.get(type)?.delete(h);
    },
    fire(type: string, e: unknown) {
      for (const h of [...(handlers.get(type) ?? [])]) h(e);
    },
  };
}

const WIRING: TouchWiring = {
  rules: [{ selector: 'button', cls: 'small', refuse: true }],
  scrollers: '.list',
  unusable: ':disabled',
};

let played: string[];
let doc: ReturnType<typeof fakeTarget>;
let win: ReturnType<typeof fakeTarget>;
let unwire: () => void;
let time = 0;
const saved = { Element: globalThis.Element, window: (globalThis as { window?: unknown }).window };

beforeEach(() => {
  played = [];
  doc = fakeTarget();
  win = fakeTarget();
  Object.assign(globalThis, { Element: FakeElement, window: win });
  registerTouchSounds({ play: (cls, variant) => played.push(`${cls}:${variant}`) });
  unwire = wireTouchSounds(doc as unknown as Document, WIRING);
});

afterEach(() => {
  unwire();
  registerTouchSounds(null);
  Object.assign(globalThis, saved);
});

const down = (target: FakeElement) => doc.fire('pointerdown', { target, isPrimary: true, button: 0 });
const up = (target: FakeElement) => win.fire('pointerup', { target });
const cancel = (target: FakeElement) => {
  doc.fire('pointercancel', { target });
  win.fire('pointercancel', { target });
};
const click = (target: FakeElement, detail = 1) => doc.fire('click', { target, detail, timeStamp: (time += 1000) });

for (const where of ['outside a list', 'in a scrolling list'] as const) {
  const list = where === 'in a scrolling list' ? new FakeElement(['.list']) : null;

  test(`${where}: pointerdown alone plays the press, at once`, () => {
    down(new FakeElement(['button'], list));
    assert.deepEqual(played, ['small:press']);
  });

  test(`${where}: the lift plays the release, once`, () => {
    const button = new FakeElement(['button'], list);
    down(button);
    up(button);
    click(button);
    assert.deepEqual(played, ['small:press', 'small:release']);
  });

  test(`${where}: a press that turns into a scroll plays no release`, () => {
    const button = new FakeElement(['button'], list);
    down(button);
    cancel(button);
    up(button);
    assert.deepEqual(played, ['small:press']);
  });
}

test('in a list, the release waits for the click (the press already played)', () => {
  const button = new FakeElement(['button'], new FakeElement(['.list']));
  down(button);
  up(button);
  assert.deepEqual(played, ['small:press']);
  click(button);
  assert.deepEqual(played, ['small:press', 'small:release']);
});

test('in a list, a refused control waits for the click: no thud on a scroll that starts on it', () => {
  const button = new FakeElement(['button', ':disabled'], new FakeElement(['.list']));
  down(button);
  assert.deepEqual(played, []);
});

test('Enter or Space (a click with no pointer) plays both, in a list too', async () => {
  for (const parent of [null, new FakeElement(['.list'])]) {
    played = [];
    const button = new FakeElement(['button'], parent);
    doc.fire('keydown', {});
    click(button, 0);
    await new Promise((r) => setTimeout(r, TAP_GAP_MS + 20));
    assert.deepEqual(played, ['small:press', 'small:release']);
  }
});

test('scrolling by touch or pen is silent even when the finger rests on a list item', async () => {
  unwire();
  unwire = wireTouchSounds(doc as unknown as Document, { ...WIRING, deferTouchPress: true });
  const button = new FakeElement(['button'], new FakeElement(['.list']));
  for (const pointerType of ['touch', 'pen']) {
    doc.fire('pointerdown', { target: button, pointerType, isPrimary: true, button: 0 });
    await new Promise((r) => setTimeout(r, TAP_GAP_MS + 20));
    cancel(button);
    up(button);
    assert.deepEqual(played, []);
  }
});

test('a confirmed list tap plays exactly one pair, a dialog opener gets only the press', async () => {
  unwire();
  unwire = wireTouchSounds(doc as unknown as Document, { ...WIRING, deferTouchPress: true });
  for (const dialog of [false, true]) {
    const button = new FakeElement(['button'], new FakeElement(['.list']), dialog ? { 'aria-haspopup': 'dialog' } : {});
    played = [];
    doc.fire('pointerdown', { target: button, pointerType: 'touch', isPrimary: true, button: 0 });
    up(button);
    assert.deepEqual(played, []);
    click(button);
    assert.deepEqual(played, ['small:press']);
    await new Promise((r) => setTimeout(r, TAP_GAP_MS + 20));
    assert.deepEqual(played, dialog ? ['small:press'] : ['small:press', 'small:release']);
  }
});

test('a mouse in a list and a finger on a fixed button still sound on the way down', () => {
  unwire();
  unwire = wireTouchSounds(doc as unknown as Document, { ...WIRING, deferTouchPress: true });
  for (const pointerType of ['mouse', 'touch']) {
    played = [];
    const button = new FakeElement(['button'], pointerType === 'mouse' ? new FakeElement(['.list']) : null);
    doc.fire('pointerdown', { target: button, pointerType, isPrimary: true, button: 0 });
    assert.deepEqual(played, ['small:press']);
    up(button);
    click(button);
    assert.deepEqual(played, ['small:press', 'small:release']);
  }
});
