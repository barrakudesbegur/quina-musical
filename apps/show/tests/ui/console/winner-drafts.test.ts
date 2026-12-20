// The winner forms keep what's typed (F11): a new snapshot (the Celebration's music changed, or any state) never wipes
// a field; a field nobody typed in follows the engine (another console's edit); this console's own save coming back
// never takes letters typed since. And they save as they're typed (F12): the status where «Desa» was, and a save
// that couldn't leave or got no answer sent again from a later snapshot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { WinnerInfo } from '@quina/protocol';
import { draftOf, followWinners, saveArgs, saveStatus, shouldResend, typed, unsaved, type WinnerDraft } from '../../../../console/logic/winner-drafts.ts';
import { CONSOLE } from '../../../../console/config.ts';
import { S } from '../../../../console/strings.ts';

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

test('where «Desa» was: «Desant…» while what is typed is not the engine\'s, «Desat» once it is, or it waits offline (F12)', () => {
  assert.equal('save' in S.winnerForm, false, 'no «Desa» button');
  assert.equal(saveStatus(draftOf(winner()), true), 'empty');
  const typing = typed(draftOf(winner()), 'name', 'Maria');
  assert.equal(saveStatus(typing, true), 'saving');
  assert.equal(S.winnerForm.saving, 'Desant…');
  assert.equal(saveStatus(typing, false), 'offline');
  assert.equal(saveStatus(draftOf(winner({ name: 'Maria' })), true), 'saved');
  assert.equal(S.winnerForm.saved, 'Desat');
  assert.equal(saveStatus(typed(draftOf(winner({ notes: 'x' })), 'notes', 'x '), true), 'saved', 'a trailing space is nothing to save');
});

test('a save goes again from a snapshot only when nothing waits for the typing to pause and none left lately', () => {
  const typing = typed(draftOf(winner()), 'name', 'Maria');
  const at = { waiting: false, sentAtMs: null, nowMs: 10_000, retryMs: CONSOLE.autosave.retryMs };
  assert.equal(shouldResend(typing, at), true, 'never sent (offline when the typing paused)');
  assert.equal(shouldResend(typing, { ...at, waiting: true }), false, 'still typing: its timer sends it');
  assert.equal(shouldResend(typing, { ...at, sentAtMs: 10_000 - 500 }), false, 'sent a moment ago: its answer is coming');
  assert.equal(shouldResend(typing, { ...at, sentAtMs: 10_000 - CONSOLE.autosave.retryMs }), true, 'no answer: lost, sent again');
  assert.equal(shouldResend(draftOf(winner({ name: 'Maria' })), at), false, 'saved');
  assert.ok(CONSOLE.autosave.textMs < CONSOLE.autosave.retryMs);
});

test('two consoles editing different fields on the same initial snapshot do not replace one another', () => {
  const initial = draftOf(winner());
  const a = saveArgs('cl-1', typed(initial, 'name', 'Maria'));
  const b = saveArgs('cl-1', typed(initial, 'notes', 'Fila 3'));
  assert.deepEqual({ ...a, ...b }, { claimId: 'cl-1', name: 'Maria', notes: 'Fila 3' });
  assert.deepEqual({ ...a, ...b }, { ...b, ...a });
});

test('a later game reusing the claim id cannot receive an offline edit', () => {
  const typing = typed(draftOf(winner()), 'name', 'Maria');
  assert.equal(followWinners(drafts(typing), [winner({ atMs: 2000 })]).size, 0);
});
