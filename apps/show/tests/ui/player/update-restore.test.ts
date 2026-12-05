// A reload into a new build loses nothing the player would miss (the user, 5 Dec 2026: "if they have to reload the site,
// they must do it"): the drawers and the bar drawer's tab and pages come back (logic/update-restore.ts); what the build
// before wrote and this one doesn't know is dropped, never half read.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MemoryStorage } from '../../../../player/logic/storage.ts';
import { afterUpdateKey, saveAfterUpdate, takeAfterUpdate, type AfterUpdate } from '../../../../player/logic/update-restore.ts';

const MAX = 60_000;
const view: AfterUpdate = {
  drawers: [{ kind: 'info', tab: 'premis', round: 2 }, { kind: 'bar', target: { kind: 'order', orderId: 'ord_1' }, from: 'pill' }, { kind: 'legal' }],
  bar: { tab: 'orders', pages: [{ kind: 'order', orderId: 'ord_1' }, { kind: 'product', entryId: 'ent_cervesa', lineId: null }, { kind: 'cart' }] },
};

test('saved right before the reload, back once after it, then gone', () => {
  const store = new MemoryStorage();
  saveAfterUpdate(store, '26', view, 1_000);
  assert.deepEqual(takeAfterUpdate(store, '26', 1_500, MAX), view);
  assert.equal(takeAfterUpdate(store, '26', 1_600, MAX), null, 'read once: a later reload opens on the home');
});

test("every drawer this build has comes back; the pad without its camera; another edition's or an old copy never", () => {
  const store = new MemoryStorage();
  const all: AfterUpdate = {
    drawers: [{ kind: 'ajustos' }, { kind: 'taula', context: 'settings' }, { kind: 'rename', cardId: 12 }, { kind: 'remove', cardId: 3 }, { kind: 'anyPassat' }, { kind: 'install' }, { kind: 'wipe' }, { kind: 'pad', scan: true }],
    bar: { tab: 'menu', pages: [] },
  };
  saveAfterUpdate(store, '26', all, 0);
  const back = takeAfterUpdate(store, '26', 10, MAX);
  assert.deepEqual(back?.drawers.at(-1), { kind: 'pad' });
  assert.equal(back?.drawers.length, all.drawers.length);
  saveAfterUpdate(store, '26', view, 0);
  assert.equal(takeAfterUpdate(store, '25', 10, MAX), null, 'another edition');
  saveAfterUpdate(store, '26', view, 0);
  assert.equal(takeAfterUpdate(store, '26', MAX + 1, MAX), null, 'too old: not this reload');
  assert.equal(store.getItem(afterUpdateKey('26')), null, 'removed either way');
});

test("anything this build doesn't read as its own drops the whole view (the home opens), never a part of it", () => {
  const store = new MemoryStorage();
  for (const bad of [
    { drawers: [{ kind: 'newDrawer' }], bar: view.bar },
    { drawers: [{ kind: 'rename', cardId: 'x' }], bar: view.bar },
    { drawers: [{ kind: 'info', tab: 'other' }], bar: view.bar },
    { drawers: [], bar: { tab: 'kitchen', pages: [] } },
    { drawers: [], bar: { tab: 'menu', pages: [{ kind: 'product', entryId: '' , lineId: null }] } },
    { drawers: 'all', bar: view.bar },
  ]) {
    store.setItem(afterUpdateKey('26'), JSON.stringify({ ...bad, savedAtMs: 0 }));
    assert.equal(takeAfterUpdate(store, '26', 1, MAX), null, JSON.stringify(bad));
  }
  store.setItem(afterUpdateKey('26'), '{');
  assert.equal(takeAfterUpdate(store, '26', 1, MAX), null);
  assert.equal(takeAfterUpdate(null, '26', 1, MAX), null);
});
