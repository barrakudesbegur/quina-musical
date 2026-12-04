// The player app's drawers (D73, D87, D401): the stack over the home screen, where each one comes from, the review
// links, and moving a card in Ajustos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INFO_TABS, INFO_TAB_KEY, OPENABLE, depthOf, drawerOrigin, hintDrawer, isOpen, isOpenable, popDrawer, pushDrawer, readInfoTab, saveInfoTab, type Drawer } from '../../../../player/logic/drawers.ts';
import { MemoryStorage, addCard, emptyData, moveCard } from '../../../../player/logic/storage.ts';

test('drawers stack: the table picker over Ajustos, back to Ajustos, then home', () => {
  let stack: Drawer[] = [];
  stack = pushDrawer(stack, { kind: 'ajustos' });
  stack = pushDrawer(stack, { kind: 'taula', context: 'settings' });
  assert.deepEqual(stack, [{ kind: 'ajustos' }, { kind: 'taula', context: 'settings' }]);
  assert.deepEqual([depthOf(stack, 0), depthOf(stack, 1)], [1, 0], 'Ajustos lies one under');
  assert.deepEqual(pushDrawer(stack, { kind: 'taula', context: 'settings' }), stack, 'the same drawer on top stays as it is');
  assert.equal(isOpen(stack, 'ajustos'), true);
  assert.equal(isOpen(stack, 'bar'), false);
  stack = popDrawer(stack);
  assert.deepEqual(stack, [{ kind: 'ajustos' }]);
  assert.deepEqual(popDrawer(popDrawer(stack)), [], 'closing with nothing open is harmless');
});

test('Info grows out of the bottom-left corner, Barra the bottom-right; the rest, and stacked ones, slide up', () => {
  assert.equal(drawerOrigin({ kind: 'info' }, false), 'left');
  assert.equal(drawerOrigin({ kind: 'info', tab: 'premis', round: 2 }, false), 'left', 'a round asked for opens Info as usual');
  assert.equal(drawerOrigin({ kind: 'bar' }, false), 'right');
  assert.equal(drawerOrigin({ kind: 'bar', target: { kind: 'order', orderId: 'ord_1' } }, false), 'right');
  // The live order pill opens it from the bottom's centre (the user, 4 Dec), not the corner.
  assert.equal(drawerOrigin({ kind: 'bar', target: { kind: 'order', orderId: 'ord_1' }, from: 'pill' }, false), 'center');
  assert.equal(drawerOrigin({ kind: 'taula', context: 'settings' }, true), 'bottom', 'the table picker over Ajustos or the bar');
  for (const d of [{ kind: 'ajustos' }, { kind: 'pad' }, { kind: 'wipe' }, { kind: 'anyPassat' }, { kind: 'taula', context: 'settings' }] as Drawer[]) assert.equal(drawerOrigin(d, false), 'bottom');
  assert.equal(drawerOrigin({ kind: 'rename', cardId: 1 }, true), 'bottom');
});

test('the review links open Info (on a tab), the bar (on a tab), Ajustos, the pad or the install steps', () => {
  assert.deepEqual([...OPENABLE], ['info', 'premis', 'horari', 'bar', 'ajustos', 'pad', 'install']);
  assert.equal(isOpenable('ajustos'), true);
  assert.equal(isOpenable('menu'), false);
  assert.deepEqual(hintDrawer('info', null), { kind: 'info' }, 'the tab last open');
  assert.deepEqual(hintDrawer('info', 'horari'), { kind: 'info', tab: 'horari' });
  assert.deepEqual(hintDrawer('info', 'premis'), { kind: 'info', tab: 'premis' });
  assert.deepEqual(hintDrawer('premis', null), { kind: 'info', tab: 'premis' }, '?open=premis still opens the prizes');
  assert.deepEqual(hintDrawer('horari', 'premis'), { kind: 'info', tab: 'horari' }, '?open=horari still opens the schedule');
  assert.deepEqual(hintDrawer('bar', null), { kind: 'bar', target: { kind: 'tab', tab: 'menu' } });
  assert.deepEqual(hintDrawer('bar', 'comandes'), { kind: 'bar', target: { kind: 'tab', tab: 'orders' } });
  assert.deepEqual(hintDrawer('bar', 'cistella'), { kind: 'bar', target: { kind: 'cart' } }, 'the Cistella over Menú');
  assert.deepEqual(hintDrawer('pad', 'horari'), { kind: 'pad' });
});

test('moving a card in Ajustos changes the order the home screen shows', () => {
  let data = emptyData('26');
  for (const id of [123, 57, 412]) {
    const r = addCard(data, id, 0);
    if (r.ok) data = r.data;
  }
  assert.deepEqual(moveCard(data, 412, 0).cards.map((c) => c.id), [412, 123, 57]);
  assert.deepEqual(moveCard(data, 123, 2).cards.map((c) => c.id), [57, 412, 123]);
  assert.deepEqual(moveCard(data, 123, 9).cards.map((c) => c.id), [57, 412, 123], 'clamped to the end');
  assert.deepEqual(moveCard(data, 57, -3).cards.map((c) => c.id), [57, 123, 412], 'clamped to the start');
  assert.equal(moveCard(data, 57, 1), data, 'already there: unchanged');
  assert.equal(moveCard(data, 999, 0), data, 'not a saved card');
  assert.deepEqual(moveCard(data, 412, 0).cards.find((c) => c.id === 412)?.color, data.cards[2].color, 'its icon stays');
});


test("Info opens on Horari, then on the tab open when it last closed in this browser tab (sessionStorage)", () => {
  const store = new MemoryStorage();
  assert.deepEqual(INFO_TABS, ['horari', 'premis'], 'Horari first');
  assert.equal(readInfoTab(store), 'horari', 'the default');
  saveInfoTab(store, 'premis');
  assert.equal(store.getItem(INFO_TAB_KEY), 'premis');
  assert.equal(readInfoTab(store), 'premis');
  store.setItem(INFO_TAB_KEY, 'menu');
  assert.equal(readInfoTab(store), 'horari', 'anything else: Horari');
  assert.equal(readInfoTab(null), 'horari', 'no store (a demo)');
  const blocked = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); }, removeItem: () => undefined };
  assert.equal(readInfoTab(blocked), 'horari');
  assert.doesNotThrow(() => saveInfoTab(blocked, 'premis'));
});
