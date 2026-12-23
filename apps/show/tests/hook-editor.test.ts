// The hook editor apart from its page and sound: undo and redo (engine/src/hooks/history.ts), the keys (keys.ts) and the
// zoomed view (view.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_STEPS, NO_STEPS, edited, loadSteps, redone, sameFile, storeSteps, undone, type StepStorage } from '../engine/src/hooks/history.ts';
import { actionOf, type KeyPress } from '../engine/src/hooks/keys.ts';
import { clockText, following, panned, rulerStep, showing, spanAt, zoomed } from '../engine/src/hooks/view.ts';
import type { Override } from '../engine/src/hooks/override.ts';

const file = (n: number): Override => ({ marks: [{ sec: n }] });

/** localStorage with room for `chars` characters. */
function storage(chars = Infinity): StepStorage & { keys: () => string[] } {
  const kept = new Map<string, string>();
  return {
    get length() { return kept.size; },
    key: (i) => [...kept.keys()][i] ?? null,
    getItem: (k) => kept.get(k) ?? null,
    removeItem: (k) => void kept.delete(k),
    setItem(k, v) {
      const others = [...kept].filter(([key]) => key !== k).reduce((n, [, x]) => n + x.length, 0);
      if (others + v.length > chars) throw new Error('QuotaExceededError');
      kept.set(k, v);
    },
    keys: () => [...kept.keys()],
  };
}

test('undo gives back each file in turn, redo the way back, and a new edit ends the redo', () => {
  let steps = edited(edited(NO_STEPS, {}), file(1)); // {} → 1 → 2
  const one = undone(steps, file(2));
  assert.deepEqual(one?.file, file(1));
  const none = undone(one!.steps, one!.file);
  assert.deepEqual(none?.file, {}, 'the first edit undone is no file at all');
  assert.equal(undone(none!.steps, none!.file), null);
  const again = redone(none!.steps, none!.file);
  assert.deepEqual(again?.file, file(1));
  assert.deepEqual(redone(again!.steps, again!.file)?.file, file(2));
  steps = edited(one!.steps, one!.file);
  assert.equal(redone(steps, file(3)), null);
});

test('the steps are capped, and survive a reload only for the file they lead to', () => {
  let steps = NO_STEPS;
  for (let n = 0; n < MAX_STEPS + 5; n++) steps = edited(steps, file(n));
  assert.equal(steps.past.length, MAX_STEPS);
  const s = storage();
  storeSteps(s, 7, file(99), steps);
  assert.deepEqual(loadSteps(s, 7, file(99)), steps);
  assert.deepEqual(loadSteps(s, 7, file(98)), NO_STEPS, 'edited somewhere else meanwhile');
  assert.deepEqual(loadSteps(s, 8, file(99)), NO_STEPS);
  s.setItem('hook-editor.steps.9', '{ broken');
  assert.deepEqual(loadSteps(s, 9, {}), NO_STEPS);
  assert.ok(sameFile({ note: 'a', exclude: true }, { exclude: true, note: 'a' }), 'the order of the fields is no change');
});

test('when localStorage is full, the songs edited longest ago give up their steps', async () => {
  const s = storage(200);
  for (const id of [1, 2, 3]) {
    storeSteps(s, id, file(id), edited(NO_STEPS, {}));
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  const kept = s.keys();
  assert.ok(kept.includes('hook-editor.steps.3') && !kept.includes('hook-editor.steps.1'), kept.join());
});

const press = (code: string, over: Partial<KeyPress> = {}): KeyPress => ({ code, key: code.replace(/^Key/, '').toLowerCase(), shiftKey: false, altKey: false, metaKey: false, ctrlKey: false, repeat: false, ...over });

test('each key asks for its action', () => {
  assert.deepEqual(actionOf(press('Space', { key: ' ' })), { do: 'toggle' });
  assert.deepEqual(actionOf(press('ArrowLeft', { key: 'ArrowLeft' })), { do: 'seek', sec: -5 });
  assert.deepEqual(actionOf(press('ArrowRight', { key: 'ArrowRight', shiftKey: true })), { do: 'seekBeats', beats: 1 });
  assert.deepEqual(actionOf(press('ArrowRight', { key: 'ArrowRight', altKey: true })), { do: 'nudge', beats: 1 });
  assert.deepEqual(actionOf(press('ArrowDown', { key: 'ArrowDown' })), { do: 'song', step: 1 });
  assert.deepEqual(actionOf(press('Digit3', { key: '3' })), { do: 'slot', n: 3 });
  assert.deepEqual(actionOf(press('Digit1', { key: '!', shiftKey: true })), { do: 'moveTo', n: 1 }, 'Shift changes what the key types');
  assert.deepEqual(actionOf(press('KeyZ', { metaKey: true })), { do: 'undo' });
  assert.deepEqual(actionOf(press('KeyZ', { metaKey: true, shiftKey: true, key: 'Z' })), { do: 'redo' });
  assert.deepEqual(actionOf(press('KeyM', { key: 'M' })), { do: 'mark' }, 'caps lock');
  for (const [code, key, does] of [['KeyT', 't', 'next'], ['KeyR', 'r', 'again'], ['KeyX', 'x', 'block'], ['Backspace', 'Backspace', 'delete'], ['Enter', 'Enter', 'accept'], ['Escape', 'Escape', 'stop']] as const) {
    assert.deepEqual(actionOf(press(code, { key })), { do: does });
  }
});

test('the browser keeps its own shortcuts, and a held key never edits', () => {
  for (const code of ['KeyR', 'KeyT', 'KeyX', 'KeyM']) assert.equal(actionOf(press(code, { metaKey: true })), null, `⌘${code}`);
  assert.equal(actionOf(press('Digit0', { key: '0' })), null);
  assert.equal(actionOf(press('KeyM', { altKey: true, key: 'µ' })), null);
  for (const held of [press('KeyM'), press('Digit2', { key: '2' }), press('ArrowRight', { altKey: true, key: 'ArrowRight' }), press('KeyZ', { metaKey: true }), press('KeyT'), press('Enter', { key: 'Enter' })]) {
    assert.ok(actionOf(held));
    assert.equal(actionOf({ ...held, repeat: true }), null, held.code);
  }
  assert.ok(actionOf(press('ArrowRight', { key: 'ArrowRight', repeat: true })), 'getting around repeats');
});

test('zooming keeps the moment under the pointer, and the view never leaves the song', () => {
  const view = { from: 40, to: 60 };
  const closer = zoomed(view, 200, 0.5, 0.25);
  assert.equal(closer.from + 0.25 * (closer.to - closer.from), 45);
  assert.equal(closer.to - closer.from, 10);
  assert.deepEqual(zoomed(view, 200, 100, 0.5), { from: 0, to: 200 });
  assert.equal(zoomed(view, 200, 1e-6, 0.5).to - zoomed(view, 200, 1e-6, 0.5).from, 2);
  assert.deepEqual(panned(view, 200, 500), { from: 180, to: 200 });
  assert.deepEqual(spanAt(200, 0, 20, 0.5), { from: 0, to: 20 });
});

test('the view turns a page when the playhead reaches its end, and stays still at the end of the song', () => {
  const view = { from: 0, to: 20 };
  assert.equal(following(view, 200, 10), view);
  const next = following(view, 200, 19);
  assert.ok(next.from > 15 && next.from < 19 && next.to - next.from === 20);
  const last = { from: 180, to: 200 };
  assert.equal(following(last, 200, 199.5), last);
  assert.equal(showing(view, 200, 10), view, 'already in sight');
  assert.deepEqual(showing(view, 200, 100), { from: 90, to: 110 });
});

test('the ruler’s labels have room, and read as minutes and seconds', () => {
  assert.equal(rulerStep(24 / 1200), 2);
  assert.equal(rulerStep(2 / 1200), 0.5);
  assert.deepEqual([clockText(84.871, 2), clockText(59.96, 1), clockText(125, 0), clockText(0.5, 1)], ['1:24.87', '1:00.0', '2:05', '0:00.5']);
});
