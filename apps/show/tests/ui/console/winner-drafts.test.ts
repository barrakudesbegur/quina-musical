// The winner forms keep what's typed (F11): a new snapshot (the Celebration's music changed, or any state) never wipes
// a field; a field nobody typed in follows the engine (another console's edit); this console's own save coming back
// never takes letters typed since.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WinnerInfo } from '@quina/protocol';
import { draftOf, followWinners, saveArgs, typed, unsaved, type WinnerDraft } from '../../../../console/logic/winner-drafts.ts';

const winner = (fields: Partial<WinnerInfo> = {}): WinnerInfo => ({
  round: 1, kind: 'line', cardId: 57, claimId: 'cl-1', winningSongId: 7, position: 9, atMs: 0, name: null, notes: null, ...fields,
});
const drafts = (d: WinnerDraft) => new Map([['cl-1', d]]);
/** What the form shows (ConsoleModel.winnerDraft): the draft typed here, else the engine's values. */
const shown = (map: ReadonlyMap<string, WinnerDraft>, w: WinnerInfo) => map.get(w.claimId) ?? draftOf(w);

test('what is typed survives every new snapshot of the same winner (the Celebration music changed: F11)', () => {
  const typing = typed(typed(draftOf(winner()), 'name', 'Maria'), 'notes', 'Fila 3');
  // The music change's snapshot: new winner objects, the same values.
  const after = followWinners(drafts(typing), [winner()]);
  assert.equal(after.get('cl-1')?.name.text, 'Maria');
  assert.equal(after.get('cl-1')?.notes.text, 'Fila 3');
  assert.equal(followWinners(after, [winner()]), after, 'nothing new: the same map');
  assert.equal(unsaved(typing), true);
});

test('a field nobody typed in here follows another console\'s edit; one being typed in keeps its text', () => {
  const typing = typed(draftOf(winner()), 'notes', 'Fila 3');
  const edited = winner({ name: 'Joan' });
  const after = shown(followWinners(drafts(typing), [edited]), edited);
  assert.equal(after.name.text, 'Joan', 'untouched here: follows');
  assert.equal(after.notes.text, 'Fila 3', 'typed here: kept');
});

test("this console's own save coming back keeps what was typed since, and the trailing space being typed", () => {
  // «Mar» was saved; «i» typed before its echo arrived.
  const echoed = followWinners(drafts(typed(draftOf(winner()), 'name', 'Mari')), [winner({ name: 'Mar' })]).get('cl-1');
  assert.equal(echoed?.name.text, 'Mari');
  assert.equal(echoed && unsaved(echoed), true, '«Mari» still to save');
  // «Maria » saved as «Maria»: the space stays, for the next word.
  const spaced = followWinners(drafts(typed(draftOf(winner()), 'name', 'Maria ')), [winner({ name: 'Maria' })]).get('cl-1');
  assert.equal(spaced?.name.text, 'Maria ');
  assert.equal(spaced && unsaved(spaced), false, 'saved');
  // Then another console renames: followed, since nothing unsaved is typed here.
  const renamed = winner({ name: 'Joan' });
  assert.equal(spaced && shown(followWinners(drafts(spaced), [renamed]), renamed).name.text, 'Joan');
});

test('a draft goes once it is the engine\'s letter for letter, or its winner is gone (a new Game)', () => {
  const typing = typed(draftOf(winner()), 'name', 'Maria');
  assert.equal(followWinners(drafts(typing), [winner({ name: 'Maria' })]).size, 0, 'saved: the form reads the engine again');
  assert.equal(followWinners(drafts(typing), []).size, 0, 'no such winner any more');
  const empty = new Map<string, WinnerDraft>();
  assert.equal(followWinners(empty, [winner()]), empty);
});

test('the save sends both fields as typed, trimmed; an empty one clears it', () => {
  const d = typed(typed(draftOf(winner({ notes: 'vell' })), 'name', '  Maria  '), 'notes', '');
  assert.deepEqual(saveArgs('cl-1', d), { claimId: 'cl-1', name: 'Maria', notes: '' });
});
