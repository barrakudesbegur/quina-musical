// «Cartrons venuts» (D234): adding sold cards to the cards in play, as the console sends them (`addCardsInPlay`: the
// typed cards, merged by the engine), and the engine's answer (`cards.lastAdd`, or an `invalid` refusal); «Treu», taking
// them out (`removeCardsInPlay`: the typed cards, `cards.lastRemove`), with its preview, its errors and its Notice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MINI } from '../../../../console/actions.ts';
import { CONSOLE_COMMANDS } from '../../../../console/config.ts';
import { addAnswer, cardsToAdd, cardsToRemove, refusalError, removeAnswer, typingError } from '../../../../console/logic/cards-add.ts';
import { S, commandText } from '../../../../console/strings.ts';

/** Printed cards 1–500 (the catalogue loaded). */
const PRINTED = { known: (id: number) => id >= 1 && id <= 500, max: 9999 };
/** The catalogue not loaded: anything up to `max`. */
const UNKNOWN = { known: () => null, max: 9999 };

test('nothing typed: no preview and nothing to send', () => {
  const a = cardsToAdd('1-210', '  ', PRINTED);
  assert.equal(a.empty, true);
  assert.equal(a.error, null);
  assert.equal(a.ranges, null);
});

test('a range: the preview names the new cards, and only the typed ones are sent (the engine merges)', () => {
  const a = cardsToAdd('1-210, 400-440', '441-450', PRINTED);
  assert.equal(a.error, null);
  assert.deepEqual(a.added, [441, 442, 443, 444, 445, 446, 447, 448, 449, 450]);
  assert.equal(a.addedRanges, '441-450');
  assert.equal(a.ranges, '441-450');
});

test('single numbers and en dashes; the ones in play already are counted, and sent too (the engine names them)', () => {
  const a = cardsToAdd('1-210', '205, 300 – 302; 460', PRINTED);
  assert.equal(a.error, null);
  assert.equal(a.addedRanges, '300-302, 460');
  assert.equal(a.already, 1);
  assert.equal(a.ranges, '205, 300-302, 460');
});

test('with no cards in play yet, or a list this console cannot read, every typed card is new', () => {
  assert.equal(cardsToAdd('', '1-180', PRINTED).ranges, '1-180');
  const a = cardsToAdd('1-210, oops', '205', PRINTED);
  assert.equal(a.error, null);
  assert.equal(a.already, 0);
  assert.equal(a.ranges, '205');
});

test('all in play already: nothing to send', () => {
  const a = cardsToAdd('1-210', '5, 7-9', PRINTED);
  assert.deepEqual(a.error, { kind: 'already' });
  assert.equal(a.ranges, null);
});

test('numbers that are not printed cards are refused before sending, named as ranges', () => {
  assert.deepEqual(cardsToAdd('1-210', '450, 4500-4502', PRINTED).error, { kind: 'unknown', ranges: '4500-4502', count: 3 });
  assert.deepEqual(cardsToAdd('1-210', '0', PRINTED).error, { kind: 'unknown', ranges: '0', count: 1 });
  // Without the catalogue only the highest card number bounds them (the engine checks the rest).
  assert.equal(cardsToAdd('1-210', '4500', UNKNOWN).error, null);
  assert.deepEqual(cardsToAdd('1-210', '10000', UNKNOWN).error, { kind: 'unknown', ranges: '10000', count: 1 });
});

test('a typo is refused with the bad piece', () => {
  assert.deepEqual(cardsToAdd('1-210', '400-450, 45a', PRINTED).error, { kind: 'token', token: '45a' });
  assert.deepEqual(cardsToAdd('', '1-1000000', UNKNOWN).error, { kind: 'tooLarge', token: '1-1000000' });
});

test('an add whose merged list would no longer fit in one command is refused', () => {
  const odd = Array.from({ length: 250 }, (_, i) => i * 2 + 1).join(', ');
  assert.equal(cardsToAdd(odd, '2, 600-700', { known: () => true, max: 9999 }).error, null);
  const tooMany = Array.from({ length: 500 }, (_, i) => i * 2 + 1).join(', ');
  assert.deepEqual(cardsToAdd(tooMany, '2000', { known: () => true, max: 9999 }).error, { kind: 'tooLong' });
  // The typed cards alone, too.
  const typed = Array.from({ length: 500 }, (_, i) => i * 2 + 1).join(', ');
  assert.deepEqual(cardsToAdd('', typed, { known: () => true, max: 9999 }).error, { kind: 'tooLong' });
});

test("the engine's answer is this console's only when it names its reqId", () => {
  const lastAdd = { reqId: 'Tauleta-r12', added: '441-450', alreadyIn: '205' };
  assert.equal(addAnswer(lastAdd, 'Mobil_admin-r3'), null, "another console's");
  assert.equal(addAnswer(lastAdd, null), null, 'nothing sent');
  assert.equal(addAnswer(null, 'Tauleta-r12'), null);
  assert.deepEqual(addAnswer(lastAdd, 'Tauleta-r12'), { kind: 'added', added: '441-450', addedCount: 10, alreadyIn: '205', alreadyCount: 1 });
  assert.deepEqual(addAnswer({ reqId: 'x', added: '', alreadyIn: '441-450' }, 'x'), { kind: 'added', added: '', addedCount: 0, alreadyIn: '441-450', alreadyCount: 10 });
});

test("an invalid refusal names the numbers that aren't printed; other details read as they can", () => {
  assert.deepEqual(refusalError('4500-4502, 9000'), { kind: 'unknown', ranges: '4500-4502, 9000', count: 4 });
  assert.deepEqual(refusalError('the cards in play would no longer fit in 2000 characters'), { kind: 'tooLong' });
  assert.deepEqual(refusalError('no card numbers'), { kind: 'refused' });
  assert.deepEqual(refusalError(undefined), { kind: 'refused' });
});

test('the Notice says what joined, what was in already, and the cards in play now', () => {
  const none = { count: 0, ranges: '' };
  assert.equal(S.cardsAdd.done({ count: 10, ranges: '441-450' }, none, 261), "Afegits 10 cartrons (441-450). Ara n'hi ha 261 en joc.");
  assert.equal(S.cardsAdd.done({ count: 1, ranges: '460' }, { count: 1, ranges: '205' }, 252), "Afegit el 460; el 205 ja hi era. Ara n'hi ha 252 en joc.");
  assert.equal(S.cardsAdd.done({ count: 3, ranges: '300-302' }, { count: 2, ranges: '205-206' }, 254), "Afegits 3 cartrons (300-302); 2 ja hi eren (205-206). Ara n'hi ha 254 en joc.");
  assert.equal(S.cardsAdd.done(none, { count: 10, ranges: '441-450' }, 261), "Ja hi eren tots: 441-450. N'hi ha 261 en joc.");
  assert.equal(S.cardsAdd.done(none, { count: 1, ranges: '441' }, 261), "El 441 ja hi era. N'hi ha 261 en joc.");
});

// ---- «Treu» ----------------------------------------------------------------------------------------------------
test('«Treu»: nothing typed, nothing to send', () => {
  const r = cardsToRemove('1-210', ' ', PRINTED);
  assert.deepEqual([r.empty, r.error, r.ranges], [true, null, null]);
});

test('«Treu»: the typed cards in play would go; every typed card is sent (the engine names those not in)', () => {
  const r = cardsToRemove('1-210, 400-440', '400-402, 455', PRINTED);
  assert.equal(r.error, null);
  assert.deepEqual(r.removed, [400, 401, 402]);
  assert.equal(r.removedRanges, '400-402');
  assert.equal(r.notIn, 1);
  assert.equal(r.ranges, '400-402, 455');
  assert.equal(cardsToRemove('1-210', '205', PRINTED).ranges, '205');
});

test('«Treu»: none of the typed cards in play is its own error, named', () => {
  assert.deepEqual(cardsToRemove('1-210', '452', PRINTED).error, { kind: 'notIn', ranges: '452', count: 1 });
  assert.deepEqual(cardsToRemove('1-210', '452, 460', PRINTED).error, { kind: 'notIn', ranges: '452, 460', count: 2 });
  assert.equal(cardsToRemove('1-210', '452', PRINTED).ranges, null);
  assert.deepEqual(cardsToRemove('', '1', PRINTED).error, { kind: 'notIn', ranges: '1', count: 1 }, 'none in play at all');
  assert.equal(typingError({ kind: 'notIn', ranges: '452', count: 1 }), false, 'shown only once «Treu» is pressed');
});

test('«Treu»: a typo and numbers that are not printed are refused as for «Afegeix» (the errors both share)', () => {
  assert.deepEqual(cardsToRemove('1-210', '45a', PRINTED).error, { kind: 'token', token: '45a' });
  assert.deepEqual(cardsToRemove('1-210', '205, 4500', PRINTED).error, { kind: 'unknown', ranges: '4500', count: 1 });
  assert.deepEqual(cardsToRemove('', '1-1000000', UNKNOWN).error, { kind: 'tooLarge', token: '1-1000000' });
  for (const error of [cardsToRemove('1-210', '45a', PRINTED).error, cardsToRemove('1-210', '4500', PRINTED).error, cardsToRemove('', '1-1000000', UNKNOWN).error]) {
    assert.equal(typingError(error), true, `${error?.kind}: shown once the field is left`);
  }
  assert.equal(typingError({ kind: 'already' }), false, 'shown only once «Afegeix» is pressed');
  assert.equal(typingError({ kind: 'tooLong' }), false);
  assert.equal(typingError(null), false);
});

test('«Treu»: a list this console cannot read leaves it to the engine', () => {
  const r = cardsToRemove('1-210, oops', '205', PRINTED);
  assert.equal(r.error, null);
  assert.equal(r.ranges, '205');
});

test('«Treu»: what is left would no longer fit in one command (a split range grows)', () => {
  const all = { known: () => true, max: 9999 };
  // 181 ranges of three, «1000-1002, 1004-1006, …»: 1989 characters. Each middle card taken out adds one («1000, 1002»).
  const triples = Array.from({ length: 181 }, (_, k) => `${1000 + 4 * k}-${1002 + 4 * k}`).join(', ');
  assert.equal(triples.length, 1989);
  const middles = (n: number) => Array.from({ length: n }, (_, k) => 1001 + 4 * k).join(', ');
  assert.equal(cardsToRemove(triples, middles(11), all).error, null, '2000 characters left: it fits');
  assert.deepEqual(cardsToRemove(triples, middles(12), all).error, { kind: 'tooLong' });
  assert.equal(cardsToRemove(triples, middles(12), all).ranges, null);
  // The typed cards alone, too.
  const typed = Array.from({ length: 500 }, (_, i) => i * 2 + 1).join(', ');
  assert.deepEqual(cardsToRemove('1-1000', typed, all).error, { kind: 'tooLong' });
});

test("«Treu»: the engine's answer is this console's only when it names its reqId", () => {
  const lastRemove = { reqId: 'Tauleta-r13', removed: '400-402', notIn: '455' };
  assert.equal(removeAnswer(lastRemove, 'Mobil_admin-r3'), null, "another console's");
  assert.equal(removeAnswer(lastRemove, null), null, 'nothing sent');
  assert.equal(removeAnswer(null, 'Tauleta-r13'), null);
  assert.equal(removeAnswer(undefined, 'Tauleta-r13'), null, 'an older engine without lastRemove');
  assert.deepEqual(removeAnswer(lastRemove, 'Tauleta-r13'), { kind: 'removed', removed: '400-402', removedCount: 3, notIn: '455', notInCount: 1 });
  assert.deepEqual(removeAnswer({ reqId: 'x', removed: '', notIn: '452' }, 'x'), { kind: 'removed', removed: '', removedCount: 0, notIn: '452', notInCount: 1 });
  // An add's answer and a remove's are separate fields: the one for the other reqId is never taken.
  assert.equal(addAnswer({ reqId: 'Tauleta-r12', added: '460', alreadyIn: '' }, 'Tauleta-r13'), null);
});

test('«Treu»: the hint previews what it would take out, after the add preview or alone when all are in play', () => {
  assert.equal(S.cardsAdd.preview(1, '460', 1) + S.cardsAdd.removeClause(1, '452'), "S'hi afegirà el 460 · 1 ja hi era · «Treu» en trauria 1 (452)");
  assert.equal(S.cardsAdd.removeClause(3, '400-402'), ' · «Treu» en trauria 3 (400-402)');
  assert.equal(S.cardsAdd.allIn(3, '400-402'), 'Ja són en joc: «Treu» els trauria (400-402)');
  assert.equal(S.cardsAdd.allIn(1, '452'), 'Ja és en joc: «Treu» el trauria (452)');
  assert.equal(S.cardsAdd.error.notIn('452', 1), 'El 452 no és en joc');
  assert.equal(S.cardsAdd.error.notIn('452, 460', 2), "Cap d'aquests cartrons no és en joc");
  assert.equal(S.cardsAdd.field, 'Afegeix o treu cartrons');
});

test('«Treu»: the Notice says what went, what was not in, and the cards in play now', () => {
  const none = { count: 0, ranges: '' };
  assert.equal(S.cardsAdd.removed({ count: 1, ranges: '452' }, none, 259), "Tret el 452. Ara n'hi ha 259 en joc.");
  assert.equal(S.cardsAdd.removed({ count: 3, ranges: '400-402' }, { count: 1, ranges: '455' }, 257), "Trets 3 cartrons (400-402); el 455 no hi era. Ara n'hi ha 257 en joc.");
  assert.equal(S.cardsAdd.removed({ count: 3, ranges: '400-402' }, { count: 2, ranges: '455, 460' }, 257), "Trets 3 cartrons (400-402); 2 no hi eren (455, 460). Ara n'hi ha 257 en joc.");
  assert.equal(S.cardsAdd.removed(none, { count: 1, ranges: '452' }, 259), "El 452 ja no hi era. N'hi ha 259 en joc.");
  assert.equal(S.cardsAdd.removed(none, { count: 3, ranges: '400-402' }, 257), "Ja no hi eren: 400-402. N'hi ha 257 en joc.");
});

test('«Treu»: its button, its command in the console, and its toast name', () => {
  assert.deepEqual(MINI.cardsRemove, { icon: 'minus', label: 'Treu' });
  assert.ok((CONSOLE_COMMANDS as readonly string[]).includes('removeCardsInPlay'));
  assert.equal(commandText('removeCardsInPlay'), 'Treure cartrons');
});

test('live detection can also exclude numbers before their first observation', () => {
  assert.equal(cardsToRemove('1-4', '5', PRINTED).ranges, null, 'manual-only mode is unchanged');
  assert.equal(cardsToRemove('1-4', '5', PRINTED, []).ranges, '5');
  assert.equal(cardsToRemove('1-4', '5', PRINTED, [5]).ranges, null);
  assert.deepEqual(cardsToRemove('1-4', '4-6', PRINTED, [5]).removed, [4, 6]);
  assert.equal(cardsToRemove('1-4', '501', PRINTED, []).ranges, null);
});
