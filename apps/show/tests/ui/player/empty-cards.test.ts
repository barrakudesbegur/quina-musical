// The home's empty states (D290, logic/empty-cards.ts): «Afegeix els teus cartrons» and its two buttons show on a phone with no
// cards, always on Cartrons and on Historial only while it has no song to list, once for both when neither has
// anything (B1); Historial with cards and no song teaches what it will hold (B3).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeEmpty } from '../../../../player/logic/empty-cards.ts';
import { drawerOrigin, pushDrawer, type Drawer } from '../../../../player/logic/drawers.ts';
import { araViewFor } from '../../../../player/logic/tabs.ts';

test('no cards and nothing sounded: one «Afegeix els teus cartrons» for both views, which stays put as they slide (B1)', () => {
  assert.equal(homeEmpty('historial', 0, 0), 'shared');
  assert.equal(homeEmpty('cartrons', 0, 0), 'shared');
});

test('Cartrons with no cards shows it once songs are listed; Historial keeps its songs', () => {
  assert.equal(homeEmpty('cartrons', 0, 12), 'addCards');
  assert.equal(homeEmpty('historial', 0, 1), null, 'the songs keep the view; the call waits on Cartrons');
});

test('with cards and no song yet, Historial teaches what it will hold (B3); Cartrons shows the cards', () => {
  assert.equal(homeEmpty('historial', 1, 0), 'teach');
  assert.equal(homeEmpty('historial', 3, 0), 'teach');
  assert.equal(homeEmpty('cartrons', 1, 0), null, 'even when every card sits out this round');
  assert.equal(homeEmpty('historial', 3, 4), null);
});

test('a first open lands on Historial, which shows «Afegeix els teus cartrons» before anything has sounded', () => {
  const view = araViewFor({ session: null, saved: null, cardCount: 0 });
  assert.equal(homeEmpty(view, 0, 0), 'shared');
});

test('«Escanejar el QR» opens the pad with the camera over it, from the bottom; «Escriure el número» the plain pad', () => {
  const scan: Drawer = { kind: 'pad', scan: true };
  assert.equal(drawerOrigin(scan, false), 'bottom');
  assert.deepEqual(pushDrawer([], scan), [scan]);
  assert.deepEqual(pushDrawer([], { kind: 'pad' }), [{ kind: 'pad' }]);
});
