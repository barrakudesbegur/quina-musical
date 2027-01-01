// Several consoles at once (D234): the presenters' tablet, the tech's laptop, a Wii's console. Adding sold cards
// merges, so two consoles adding at the same moment keep both, and «Treu» takes out only the typed cards; a two-level
// button held on one shows locked on the others (the lock mirror), the relay saying which console sent each command.
import nodeTest from 'node:test';
import { dataTest as test } from './support/data.ts';
import assert from 'node:assert/strict';
import { activityCommandFields, checkCommand, formatCardRanges, makeCommand, parseCardRanges, replayJournal, stampCommandFrom, type CommandFields, type JournalEntry, type TwoLevelButton } from '@quina/protocol';
import { PAD_OPEN, TWO_LEVEL, SUSPENSE } from '../engine/src/config.ts';
import type { Effect } from '../engine/src/show/show.ts';
import { allCards, setup } from './support/harness.ts';

const rejected = (effects: readonly Effect[]) => effects.filter((e) => e.type === 'reject').map((e) => e.reason);
const rejection = (effects: readonly Effect[]) => effects.find((e) => e.type === 'reject');
const journalOf = (effects: readonly Effect[]): JournalEntry[] => effects.flatMap((e) => (e.type === 'journal' ? [e.entry] : []));
const cardsOf = (h: ReturnType<typeof setup>) => h.show.snapshot().cards;

nodeTest('formatCardRanges writes sorted ids back as ranges that parseCardRanges reads the same', () => {
  assert.equal(formatCardRanges([1, 2, 3, 7, 9, 10]), '1-3, 7, 9-10');
  assert.equal(formatCardRanges([]), '');
  const ids = parseCardRanges('400-450, 1-100, 452 460');
  assert.deepEqual(parseCardRanges(formatCardRanges(ids)), ids);
});

test('D234: addCardsInPlay merges into the cards in play; two adds in a row keep both', () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-100' });
  h.send('unlock');
  h.send('addCardsInPlay', { ranges: '400-450' });
  // The second console's add, sent before it saw the first one's: both stay.
  h.send('addCardsInPlay', { ranges: '452, 460' });
  assert.equal(cardsOf(h).inPlay, '1-100, 400-450, 452, 460');
  assert.equal(cardsOf(h).inPlayCount, 100 + 51 + 2);
  assert.deepEqual(h.show.cardsInPlay, parseCardRanges('1-100, 400-450, 452, 460'));
});

test('D234: addCardsInPlay refuses numbers that aren’t printed, whole, and nothing changes', () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-100' });
  h.send('unlock');
  const max = Math.max(...allCards.map((c) => c.id));
  const out = h.send('addCardsInPlay', { ranges: `200, ${max + 1}-${max + 3}` });
  assert.deepEqual(rejected(out), ['invalid']);
  assert.equal(rejection(out)?.type === 'reject' && rejection(out)?.detail, `${max + 1}-${max + 3}`, 'the unprinted numbers, as ranges');
  assert.deepEqual(journalOf(out), []);
  assert.equal(cardsOf(h).inPlay, '1-100');
  assert.deepEqual(rejected(h.send('addCardsInPlay', { ranges: '12a' })), ['invalid'], 'not a range');
  assert.deepEqual(rejected(h.dispatch({ v: 1, type: 'cmd', cmd: 'addCardsInPlay', reqId: 'r', ranges: '' })), ['invalid'], 'empty');
  assert.deepEqual(rejected(h.send('addCardsInPlay', { ranges: ' , ' })), ['invalid'], 'no numbers');
  assert.equal(cardsOf(h).lastAdd, null);
});

test('D234: addCardsInPlay reports the numbers already in play in the state, for the console that sent it', () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-100' });
  h.send('unlock');
  const add = makeCommand('addCardsInPlay', { ranges: '95-105' });
  h.dispatch(add);
  assert.deepEqual(cardsOf(h).lastAdd, { reqId: add.reqId, added: '101-105', alreadyIn: '95-100' });
  // Everything in already (another console added them a moment before): nothing changes, nothing journaled.
  const again = makeCommand('addCardsInPlay', { ranges: '101-105' });
  const out = h.dispatch(again);
  assert.deepEqual(rejected(out), []);
  assert.deepEqual(journalOf(out), []);
  assert.deepEqual(cardsOf(h).lastAdd, { reqId: again.reqId, added: '', alreadyIn: '101-105' });
  assert.equal(cardsOf(h).inPlay, '1-105');
});

test('D234: addCardsInPlay is journaled as cards.set with the merged list, as setCardsInPlay is, and replays', () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-100' });
  h.send('unlock');
  const [added] = journalOf(h.send('addCardsInPlay', { ranges: '400-450' })).filter((e) => e.kind === 'cards.set');
  const [set] = journalOf(h.send('setCardsInPlay', { ranges: '1-100, 400-450' })).filter((e) => e.kind === 'cards.set');
  const shape = (e: JournalEntry) => Object.keys(e).sort();
  assert.deepEqual(shape(added), shape(set));
  assert.deepEqual([added.kind === 'cards.set' && added.ranges, set.kind === 'cards.set' && set.ranges], ['1-100, 400-450', '1-100, 400-450']);
  h.send('addCardsInPlay', { ranges: '460' });
  const record = replayJournal(journalOf(h.log));
  assert.equal(record.cardsInPlay, '1-100, 400-450, 460');
  assert.equal(setup({ seed: 4, cards: allCards, restore: record }).show.snapshot().cards.inPlay, '1-100, 400-450, 460');
});

// ---- «Treu»: removeCardsInPlay ---------------------------------------------------------------------------------
test('removeCardsInPlay takes the typed cards out of the cards in play and says which went and which weren’t in', () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-100, 400-450' });
  h.send('unlock');
  const one = makeCommand('removeCardsInPlay', { ranges: '450' });
  const [set] = journalOf(h.dispatch(one)).filter((e) => e.kind === 'cards.set');
  assert.equal(set?.kind === 'cards.set' && set.ranges, '1-100, 400-449', 'journaled as cards.set with what is left');
  assert.deepEqual(cardsOf(h).lastRemove, { reqId: one.reqId, removed: '450', notIn: '' });
  assert.equal(cardsOf(h).inPlayCount, 100 + 50);
  // Some in play, some not: only those in play go.
  const some = makeCommand('removeCardsInPlay', { ranges: '400-402, 455' });
  h.dispatch(some);
  assert.deepEqual(cardsOf(h).lastRemove, { reqId: some.reqId, removed: '400-402', notIn: '455' });
  assert.equal(cardsOf(h).inPlay, '1-100, 403-449');
  // A split range: what is left is written back as ranges.
  h.send('removeCardsInPlay', { ranges: '50' });
  assert.equal(cardsOf(h).inPlay, '1-49, 51-100, 403-449');
  assert.deepEqual(h.show.cardsInPlay, parseCardRanges('1-49, 51-100, 403-449'));
  assert.equal(cardsOf(h).lastAdd, null, 'an add’s answer is its own field');
  // It replays, as an add does.
  const record = replayJournal(journalOf(h.log));
  assert.equal(record.cardsInPlay, '1-49, 51-100, 403-449');
  assert.equal(setup({ seed: 4, cards: allCards, restore: record }).show.snapshot().cards.inPlay, '1-49, 51-100, 403-449');
});

test('removeCardsInPlay with none of them in play: lastRemove says so, nothing changes, nothing journaled', () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-100' });
  h.send('unlock');
  const none = makeCommand('removeCardsInPlay', { ranges: '400-402' });
  const out = h.dispatch(none);
  assert.deepEqual(rejected(out), []);
  assert.deepEqual(journalOf(out), []);
  assert.deepEqual(cardsOf(h).lastRemove, { reqId: none.reqId, removed: '', notIn: '400-402' });
  assert.equal(cardsOf(h).inPlay, '1-100');
});

test('removeCardsInPlay refuses numbers that aren’t printed, whole, as an add does, and nothing changes', () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-100' });
  h.send('unlock');
  const max = Math.max(...allCards.map((c) => c.id));
  const out = h.send('removeCardsInPlay', { ranges: `50, ${max + 1}` });
  assert.deepEqual(rejected(out), ['invalid']);
  assert.equal(rejection(out)?.type === 'reject' && rejection(out)?.detail, `${max + 1}`, 'the unprinted numbers, as ranges');
  assert.equal(rejection(out)?.type === 'reject' && rejection(out)?.cmd, 'removeCardsInPlay');
  assert.deepEqual(journalOf(out), []);
  assert.equal(cardsOf(h).inPlay, '1-100');
  assert.deepEqual(rejected(h.send('removeCardsInPlay', { ranges: '12a' })), ['invalid'], 'not a range');
  assert.deepEqual(rejected(h.dispatch({ v: 1, type: 'cmd', cmd: 'removeCardsInPlay', reqId: 'r', ranges: '' })), ['invalid'], 'empty');
  assert.deepEqual(rejected(h.send('removeCardsInPlay', { ranges: ' , ' })), ['invalid'], 'no numbers');
  assert.equal(cardsOf(h).lastRemove, null);
});

test('removeCardsInPlay refuses what would leave a list too long for a cards.set (a split range grows), and nothing changes', () => {
  // No catalogue loaded: any number is a card. 181 ranges of three, 1989 characters; each middle taken out adds one.
  const triples = Array.from({ length: 181 }, (_, k) => `${1000 + 4 * k}-${1002 + 4 * k}`).join(', ');
  const middles = (n: number) => Array.from({ length: n }, (_, k) => 1001 + 4 * k).join(', ');
  const h = setup({ seed: 3, cardsInPlay: triples });
  h.send('unlock');
  const out = h.send('removeCardsInPlay', { ranges: middles(12) });
  assert.deepEqual(rejected(out), ['invalid']);
  assert.match(String(rejection(out)?.type === 'reject' && rejection(out)?.detail), /no longer fit in 2000/);
  assert.deepEqual(journalOf(out), []);
  assert.equal(cardsOf(h).inPlay, triples);
  assert.deepEqual(rejected(h.send('removeCardsInPlay', { ranges: middles(11) })), [], 'exactly 2000 characters left');
  assert.equal(cardsOf(h).inPlay.length, 2000);
});

test('removeCardsInPlay of the last cards in play journals cards.set "" and the round’s Phase follows (no valid cards)', () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-100' });
  h.send('unlock');
  assert.ok(cardsOf(h).validCount > 0);
  assert.equal(cardsOf(h).phaseSource, 'cards');
  const [set] = journalOf(h.send('removeCardsInPlay', { ranges: '1-100' })).filter((e) => e.kind === 'cards.set');
  assert.equal(set?.kind === 'cards.set' && set.ranges, '');
  const cards = cardsOf(h);
  assert.deepEqual([cards.inPlay, cards.inPlayCount, cards.validCount, cards.phaseSource], ['', 0, 0, 'none']);
  assert.equal(h.show.snapshot().heat, null, 'no Heat without valid cards in play');
  assert.equal(h.show.phaseModel.valid.length, 0, 'the Phase rebuilt with none');
  assert.equal(replayJournal(journalOf(h.log)).cardsInPlay, '');
  // They come back with «Afegeix».
  h.send('addCardsInPlay', { ranges: '1-100' });
  assert.equal(cardsOf(h).phaseSource, 'cards');
});

test('removeCardsInPlay from two consoles at once: the first takes them out, the second hears they weren’t in', () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-100, 400-450' });
  h.send('unlock');
  const tablet = makeCommand('removeCardsInPlay', { ranges: '400-402' });
  const laptop = makeCommand('removeCardsInPlay', { ranges: '400-402' });
  assert.equal(journalOf(h.dispatch(tablet)).length, 1);
  assert.deepEqual(journalOf(h.dispatch(laptop)), [], 'nothing left to take out');
  assert.deepEqual(cardsOf(h).lastRemove, { reqId: laptop.reqId, removed: '', notIn: '400-402' });
  assert.equal(cardsOf(h).inPlay, '1-100, 403-450');
  // An add and a remove from two consoles: each keeps the other's change, and each answer names its own reqId.
  const add = makeCommand('addCardsInPlay', { ranges: '460' });
  const remove = makeCommand('removeCardsInPlay', { ranges: '450' });
  h.dispatch(add);
  h.dispatch(remove);
  assert.equal(cardsOf(h).inPlay, '1-100, 403-449, 460');
  assert.deepEqual(cardsOf(h).lastAdd, { reqId: add.reqId, added: '460', alreadyIn: '' });
  assert.deepEqual(cardsOf(h).lastRemove, { reqId: remove.reqId, removed: '450', notIn: '' });
});

test('removeCardsInPlay passes the command check and is allowed in any scene, Pausa included', () => {
  assert.ok(checkCommand(makeCommand('removeCardsInPlay', { ranges: '400-402' })).ok);
  assert.equal(checkCommand({ v: 1, type: 'cmd', cmd: 'removeCardsInPlay', reqId: 'r', ranges: 'x'.repeat(2001) }).ok, false, 'too long');
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-100' });
  h.send('unlock');
  h.send('pause', { on: true });
  assert.deepEqual(rejected(h.send('removeCardsInPlay', { ranges: '100' })), []);
  assert.equal(cardsOf(h).inPlay, '1-99');
});

// ---- the lock mirror ------------------------------------------------------------------------------------------
const TABLET = 'tauleta-a1b2c';
const LAPTOP = 'portatil-x9y8z';
/** A two-level press or release from a console, as the relay forwards it (its `from`). */
const twoLevel = (h: ReturnType<typeof setup>, from: string | null, fields: CommandFields['twoLevelHold']) =>
  h.dispatch({ ...makeCommand('twoLevelHold', fields), ...(from ? { from } : {}) });
const heldOf = (h: ReturnType<typeof setup>) => h.show.snapshot().twoLevelHeld;

test('D234: a console holds a two-level button and lets it go; the state says which and who; not journaled', () => {
  const h = setup({ seed: 3 });
  h.send('unlock');
  assert.equal(heldOf(h), null);
  const press = twoLevel(h, TABLET, { button: 'hold', on: true });
  assert.deepEqual(heldOf(h), { button: 'hold', clientId: TABLET, label: TABLET, sinceMs: h.env.nowMs() });
  assert.ok(press.some((e) => e.type === 'emit' && e.message.type === 'state'), 'the consoles hear it');
  const release = twoLevel(h, TABLET, { button: 'hold', on: false });
  assert.equal(heldOf(h), null);
  assert.deepEqual([...journalOf(press), ...journalOf(release)], []);
  // Aguanta's, the same.
  twoLevel(h, LAPTOP, { button: 'stay', on: true });
  assert.equal(heldOf(h)?.button, 'stay');
});

test('D234: while one console holds, another’s press is refused busy and its release ignored; the first keeps it', () => {
  const h = setup({ seed: 3 });
  h.send('unlock');
  twoLevel(h, TABLET, { button: 'hold', on: true });
  assert.deepEqual(rejected(twoLevel(h, LAPTOP, { button: 'stay', on: true })), ['busy']);
  assert.deepEqual(rejected(twoLevel(h, LAPTOP, { button: 'hold', on: true })), ['busy']);
  assert.equal(heldOf(h)?.clientId, TABLET);
  assert.deepEqual(rejected(twoLevel(h, LAPTOP, { button: 'hold', on: false })), [], 'ignored, silently');
  assert.equal(heldOf(h)?.clientId, TABLET);
  twoLevel(h, TABLET, { button: 'stay', on: false });
  assert.equal(heldOf(h)?.button, 'hold', 'the release of the other button is not this one’s');
  twoLevel(h, TABLET, { button: 'hold', on: false });
  assert.equal(heldOf(h), null);
  assert.deepEqual(rejected(twoLevel(h, LAPTOP, { button: 'hold', on: true })), [], 'free again');
});

test('D234: the holder disconnecting lets the button go; another console leaving does not', () => {
  const h = setup({ seed: 3 });
  h.send('unlock');
  twoLevel(h, TABLET, { button: 'stay', on: true });
  h.show.clientsChanged(['show-1', TABLET]);
  assert.equal(heldOf(h)?.clientId, TABLET, 'still connected');
  const gone = h.show.clientsChanged(['show-1', LAPTOP]);
  assert.equal(heldOf(h), null);
  assert.ok(gone.some((e) => e.type === 'emit' && e.message.type === 'state'));
  // The show page's own command (no `from`) is never in the relay's list: only the timeout or its release clear it.
  twoLevel(h, null, { button: 'hold', on: true });
  h.show.clientsChanged(['show-1']);
  assert.equal(heldOf(h)?.clientId, 'local');
});

test('D234: a lost release clears by itself after the timeout; Aguanta’s outlasts the Suspense it may escalate to', () => {
  const h = setup({ seed: 3 });
  h.send('unlock');
  twoLevel(h, TABLET, { button: 'hold', on: true });
  h.advance(TWO_LEVEL.timeoutSec.hold - 0.5);
  assert.equal(heldOf(h)?.clientId, TABLET);
  const out = h.advance(1);
  assert.equal(heldOf(h), null);
  assert.ok(out.some((e) => e.type === 'emit' && e.message.type === 'state' && e.message.twoLevelHeld === null));
  twoLevel(h, TABLET, { button: 'stay', on: true });
  h.advance(SUSPENSE.autoReleaseSec + 1);
  assert.equal(heldOf(h)?.button, 'stay', 'held through a whole Suspens');
  h.advance(TWO_LEVEL.timeoutSec.stay - SUSPENSE.autoReleaseSec);
  assert.equal(heldOf(h), null);
});

test('D234: the release goes through in any scene, Pausa included (Parlem’s press escalates to it)', () => {
  const h = setup({ seed: 3 });
  h.send('unlock');
  twoLevel(h, TABLET, { button: 'hold', on: true });
  h.send('pause', { on: true });
  assert.deepEqual(rejected(twoLevel(h, TABLET, { button: 'hold', on: false })), []);
  assert.equal(heldOf(h), null);
});

nodeTest('D234: the relay stamps the sender on every command, over any `from` the sender set; the engine checks it', () => {
  const forged: Record<string, unknown> = { ...makeCommand('twoLevelHold', { button: 'hold', on: true }), from: LAPTOP };
  stampCommandFrom(forged, TABLET);
  assert.equal(forged.from, TABLET);
  const anonymous: Record<string, unknown> = { ...makeCommand('next'), from: LAPTOP };
  stampCommandFrom(anonymous, '');
  assert.equal('from' in anonymous, false, 'no clientId: none');
  assert.ok(checkCommand(forged).ok);
  assert.ok(checkCommand(anonymous).ok);
  assert.equal(checkCommand({ ...makeCommand('next'), from: 7 }).ok, false);
  assert.equal(checkCommand({ ...makeCommand('next'), from: '' }).ok, false);
  assert.equal(checkCommand({ ...makeCommand('twoLevelHold', { button: 'hold', on: true }), button: 'next' }).ok, false);
});

/** Any command from a console, as the relay forwards it (its `from`); `null`: the show page's own. */
const from = <C extends keyof CommandFields>(h: ReturnType<typeof setup>, sender: string | null, cmd: C, fields: CommandFields[C]) =>
  h.dispatch({ ...makeCommand(cmd, fields), ...(sender ? { from: sender } : {}) });
/** The lock's commands, on and off, by the two-level button they belong to: Parlem's (and Pausa), Aguanta's (and
 * Suspens, and its cancel). A `hold` off or toggled with no Hold on is Parlem's. */
const LOCKED = {
  hold: [
    ['hold', { on: true }],
    ['hold', { on: false }],
    ['hold', {}],
    ['pause', { on: true }],
    ['pause', { on: false }],
  ],
  stay: [
    ['hold', { on: true, duck: false }],
    ['suspense', { on: true }],
    ['suspense', { on: false }],
    ['suspense', { on: false, cancel: true }],
  ],
  reveal: [
    ['checkAuto', { on: true }],
    ['checkAuto', { on: false }],
    ['checkNext', { claimId: 'cl-1', step: 0 }],
  ],
} as const;
const lockedBy = (h: ReturnType<typeof setup>, sender: string | null, button: TwoLevelButton = 'hold') =>
  LOCKED[button].map(([cmd, fields]) => rejection(from(h, sender, cmd, fields as never)));

test('D234: while a console holds a button, another’s commands of that button are refused busy, held by the holder; nothing changes', () => {
  for (const button of ['hold', 'stay'] as const) {
    const h = setup({ seed: 3 });
    h.send('unlock');
    twoLevel(h, TABLET, { button, on: true });
    const before = h.show.status;
    for (const r of lockedBy(h, LAPTOP, button)) {
      assert.ok(r?.type === 'reject', button);
      assert.equal(r.reason, 'busy');
      assert.equal(r.detail, `held by ${TABLET}`);
    }
    assert.equal(h.show.status, before);
    assert.equal(h.show.pause, null);
    assert.equal(heldOf(h)?.clientId, TABLET);
    // The show page's own commands (no `from`) are another sender's too.
    for (const r of lockedBy(h, null, button)) assert.ok(r?.type === 'reject' && r.reason === 'busy');
    // Other commands are not the lock's.
    assert.deepEqual(rejected(from(h, LAPTOP, 'setVolume', { key: 'master', percent: 80 })), []);
  }
});

test('D234 and D368: «Destapa» held on one console locks the Check\'s reveals and «Seguides» for the others; Parlem still works', () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-200', settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  h.send('claim', { cardId: 17 });
  assert.equal(h.show.scene, 'check');
  twoLevel(h, TABLET, { button: 'reveal', on: true });
  assert.equal(heldOf(h)?.button, 'reveal');
  for (const r of lockedBy(h, LAPTOP, 'reveal')) assert.equal(r?.reason, 'busy');
  assert.equal(h.show.check?.info.revealed.length, 0, 'nothing revealed by the other console');
  assert.deepEqual(rejected(from(h, LAPTOP, 'hold', { on: true, duck: true })), [], "the Check's Parlem is another button");
  assert.deepEqual(rejected(from(h, TABLET, 'checkAuto', { on: true })), [], 'the holder latches «Seguides»');
  assert.equal(h.show.checkAutoOn, true);
  twoLevel(h, TABLET, { button: 'reveal', on: false });
  assert.deepEqual(rejected(from(h, LAPTOP, 'checkAuto', { on: false })), [], 'let go: everyone again');
  assert.ok(TWO_LEVEL.timeoutSec.reveal > 0.8, 'a lost release clears by itself');
});

test('D234: the other two-level button works as usual on another console (screens.md)', () => {
  const h = setup({ seed: 3 });
  h.send('unlock');
  twoLevel(h, TABLET, { button: 'hold', on: true });
  for (const r of lockedBy(h, LAPTOP, 'stay')) assert.notEqual(r?.reason, 'busy');
  const s = setup({ seed: 3 });
  s.send('unlock');
  twoLevel(s, TABLET, { button: 'stay', on: true });
  assert.deepEqual(rejected(from(s, LAPTOP, 'hold', { on: true })), [], 'Parlem');
  assert.deepEqual(rejected(from(s, LAPTOP, 'pause', { on: true })), [], 'Pausa');
  assert.ok(s.show.pause);
});

test('D234: the holder’s own hold, suspense and pause act; consoles sharing a clientId are one sender', () => {
  const h = setup({ seed: 3 });
  h.send('unlock');
  twoLevel(h, TABLET, { button: 'hold', on: true });
  assert.deepEqual(rejected(from(h, TABLET, 'hold', { on: true })), []);
  assert.equal(h.show.status, 'hold');
  assert.deepEqual(rejected(from(h, TABLET, 'pause', { on: true })), []);
  assert.ok(h.show.pause);
  assert.deepEqual(rejected(from(h, TABLET, 'pause', { on: false })), []);
  // Two consoles through the cloud share the link's clientId: whichever sends, it is the holder.
  for (const r of lockedBy(h, TABLET)) assert.notEqual(r?.reason, 'busy');
  // The show page holding: its own commands pass, a console's are refused.
  const p = setup({ seed: 3 });
  p.send('unlock');
  twoLevel(p, null, { button: 'stay', on: true });
  assert.deepEqual(rejected(p.send('hold', { on: true, duck: false })), []);
  assert.equal(rejection(from(p, LAPTOP, 'suspense', { on: true }))?.detail, 'held by local');
});

test('D234: after the release, or once the holder disconnects, everyone’s commands act again', () => {
  const h = setup({ seed: 3 });
  h.send('unlock');
  twoLevel(h, TABLET, { button: 'hold', on: true });
  assert.deepEqual(rejected(from(h, LAPTOP, 'hold', { on: true })), ['busy']);
  twoLevel(h, TABLET, { button: 'hold', on: false });
  for (const sender of [LAPTOP, null, TABLET]) for (const r of lockedBy(h, sender)) assert.notEqual(r?.reason, 'busy');
  twoLevel(h, TABLET, { button: 'stay', on: true });
  assert.deepEqual(rejected(from(h, LAPTOP, 'suspense', { on: true })), ['busy']);
  h.show.clientsChanged(['show-1', LAPTOP]);
  assert.equal(heldOf(h), null);
  for (const sender of [LAPTOP, null]) for (const r of lockedBy(h, sender, 'stay')) assert.notEqual(r?.reason, 'busy');
});

test('D234: checkReview (the touch «Revisió manual») is never refused by the lock', () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-200', settings: { autoAdvance: false } });
  h.send('unlock');
  for (let i = 0; i < 4; i++) {
    const p = h.show.position;
    h.send('next');
    h.until(() => h.show.position === p + 1 && h.show.status === 'playing');
  }
  h.send('claim', { cardId: 1, kind: 'line' });
  const claimId = h.show.claims.at(-1)!.claimId;
  twoLevel(h, TABLET, { button: 'hold', on: true });
  assert.deepEqual(rejected(from(h, LAPTOP, 'checkReview', { claimId })), []);
  assert.equal(h.show.claims.at(-1)?.status, 'reviewing');
});

// ---- Q33, Q34: a pad open on a console ----------------------------------------------------------------------------
const padOf = (h: ReturnType<typeof setup>) => h.show.snapshot().padOpen;
/** A round with a song playing, nothing landing by itself. */
function playing() {
  const h = setup({ seed: 3, settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  return h;
}

test('HOME remembers the tablet that started the round when the Mac remote continues the intro and shuffle', () => {
  const h = setup({ seed: 3, shuffled: false });
  h.show.clientsChanged([LAPTOP, 'helper', TABLET], ['helper', TABLET]);
  h.send('unlock');
  from(h, TABLET, 'roundIntro', {});
  if (h.show.snapshot().intro?.welcome) from(h, LAPTOP, 'roundIntro', {});
  from(h, LAPTOP, 'newRound', {});
  h.until(() => h.show.scene === 'play');
  const effects = from(h, LAPTOP, 'toggleClaimPad', {});
  assert.ok(effects.some(e => e.type === 'emit' && e.message.type === 'claimPad.toggle' && e.message.owner === TABLET));
});

test('HOME reaches one presenter, follows the open pad and never presses its submit button', () => {
  const h = playing();
  const cloud = 'cloud:tablet';
  const home = () => from(h, LAPTOP, 'toggleClaimPad', {}).flatMap(e =>
    e.type === 'emit' && e.message.type === 'claimPad.toggle' ? [e.message.owner] : []);
  assert.deepEqual(home(), [], 'no console');
  h.show.clientsChanged([LAPTOP, TABLET, cloud], [TABLET, cloud]);
  assert.deepEqual(home(), [TABLET]);
  from(h, cloud, 'hold', { on: true });
  from(h, TABLET, 'getState', {});
  assert.deepEqual(home(), [cloud], 'the active presenter, even when another device reconnects');
  from(h, TABLET, 'padOpen', { pad: 'claim', ready: true });
  assert.deepEqual(home(), [TABLET]);
  assert.equal(padOf(h)?.presses, 0);
  assert.equal(h.show.snapshot().game.autoAdvance, false);
  h.show.clientsChanged([LAPTOP, cloud], [cloud]);
  assert.deepEqual(home(), [cloud]);
  from(h, cloud, 'padOpen', { pad: 'finale' });
  assert.deepEqual(home(), []);
});

test("Q33: a console's open pad refuses Next from every console, the show page's included, and the state says which pad and whose; not journaled", () => {
  const h = playing();
  const position = h.show.position;
  const open = from(h, TABLET, 'padOpen', { pad: 'claim', ready: false });
  assert.deepEqual(rejected(open), []);
  const sinceMs = h.env.nowMs();
  assert.deepEqual(padOf(h), { pad: 'claim', clientId: TABLET, label: TABLET, ready: false, presses: 0, sinceMs });
  assert.ok(open.some((e) => e.type === 'emit' && e.message.type === 'state'), 'the consoles hear it');
  assert.deepEqual(journalOf(open), []);
  // The laptop, the show page's → key (no `from`), the Mac app's remote, the tablet itself: refused, with why.
  for (const sender of [LAPTOP, null, 'Comandament-mac', TABLET]) {
    const out = from(h, sender, 'next', {});
    assert.deepEqual(rejected(out), ['padOpen'], String(sender));
    assert.equal(rejection(out)?.type === 'reject' && rejection(out)?.detail, `the claim pad is open on ${TABLET}`);
    assert.ok(!out.some((e) => e.type === 'startTransition'), 'nothing starts');
  }
  assert.equal(h.show.position, position);
  // Another console's pad meanwhile is refused (it asks again once none is open); its close is ignored.
  assert.deepEqual(rejected(from(h, LAPTOP, 'padOpen', { pad: 'finale' })), ['busy']);
  assert.deepEqual(rejected(from(h, LAPTOP, 'padOpen', { pad: null })), []);
  assert.equal(padOf(h)?.clientId, TABLET);
  // The same pad said again (its big button can send now): the same pad, from when it opened.
  h.advance(1);
  from(h, TABLET, 'padOpen', { pad: 'claim', ready: true });
  assert.deepEqual([padOf(h)?.ready, padOf(h)?.sinceMs], [true, sinceMs]);
  // Closed: Next acts again.
  from(h, TABLET, 'padOpen', { pad: null });
  assert.equal(padOf(h), null);
  assert.deepEqual(rejected(from(h, LAPTOP, 'next', {})), []);
});

test('Q33: an open pad goes with its console, and by itself after PAD_OPEN.timeoutSec unless said again; any scene, Pausa included', () => {
  const h = playing();
  from(h, TABLET, 'padOpen', { pad: 'finale' });
  assert.equal(padOf(h)?.ready, true, 'ready unless it says otherwise');
  h.show.clientsChanged(['show-1', TABLET, LAPTOP]);
  assert.equal(padOf(h)?.clientId, TABLET, 'still connected');
  const gone = h.show.clientsChanged(['show-1', LAPTOP]);
  assert.equal(padOf(h), null);
  assert.ok(gone.some((e) => e.type === 'emit' && e.message.type === 'state'));
  // Unheard of for PAD_OPEN.timeoutSec, it clears; each say-so moves that on.
  from(h, TABLET, 'padOpen', { pad: 'claim' });
  h.advance(PAD_OPEN.timeoutSec - 5);
  from(h, TABLET, 'padOpen', { pad: 'claim' });
  h.advance(PAD_OPEN.timeoutSec - 5);
  assert.equal(padOf(h)?.clientId, TABLET);
  const out = h.advance(6);
  assert.equal(padOf(h), null);
  assert.ok(out.some((e) => e.type === 'emit' && e.message.type === 'state' && e.message.padOpen === null));
  // Pausa: it opens and closes, and Next (which would end Pausa) is refused meanwhile.
  h.send('pause', { on: true });
  assert.deepEqual(rejected(from(h, TABLET, 'padOpen', { pad: 'claim' })), []);
  assert.deepEqual(rejected(from(h, LAPTOP, 'next', {})), ['padOpen']);
  assert.ok(h.show.pause, 'Pausa stays');
  assert.deepEqual(rejected(from(h, TABLET, 'padOpen', { pad: null })), []);
  assert.equal(padOf(h), null);
});

test("Q33 (the combined verify, 4 Dec): while a console's pad holds the round, no other console lets its Hold go; switching it, and the pad's own console, still do", () => {
  const h = playing();
  // The tablet's claim pad opens: its Aguanta (F8), then its say-so.
  from(h, TABLET, 'hold', { on: true, duck: false });
  from(h, TABLET, 'padOpen', { pad: 'claim', ready: false });
  assert.equal(h.show.status, 'hold');
  // The laptop's tap on the Aguanta that's on, the show page's Space, a toggle: refused, with why; the round stays held.
  for (const [sender, fields] of [[LAPTOP, { on: false }], [null, { on: false }], [LAPTOP, {}]] as const) {
    const out = from(h, sender, 'hold', fields);
    assert.deepEqual(rejected(out), ['padOpen'], `${String(sender)} ${JSON.stringify(fields)}`);
    assert.equal(rejection(out)?.type === 'reject' && rejection(out)?.detail, `the claim pad is open on ${TABLET}`);
    assert.equal(h.show.status, 'hold');
  }
  // Switching to Parlem and back works from anywhere: the round stays held.
  assert.deepEqual(rejected(from(h, LAPTOP, 'hold', { on: true, duck: true })), []);
  assert.equal(h.show.hold?.ducked, true);
  assert.deepEqual(rejected(from(h, LAPTOP, 'hold', { on: true, duck: false })), []);
  assert.equal(h.show.status, 'hold');
  // The pad's own console lets it go (closing the pad with no claim), and once the pad is closed anyone does.
  assert.deepEqual(rejected(from(h, TABLET, 'hold', { on: false })), []);
  assert.equal(h.show.status, 'playing');
  from(h, LAPTOP, 'hold', { on: true, duck: false });
  from(h, TABLET, 'padOpen', { pad: null });
  assert.deepEqual(rejected(from(h, LAPTOP, 'hold', { on: false })), []);
  assert.equal(h.show.status, 'playing');
});

test('Q33 (the user, 4 Dec): no Suspens opens while a pad is open, from any console: its let-go would land a song', () => {
  const h = playing();
  from(h, TABLET, 'padOpen', { pad: 'claim', ready: false });
  for (const [sender, fields] of [[LAPTOP, { on: true }], [null, { on: true }], ['Comandament-mac', {}], [TABLET, { on: true }]] as const) {
    const out = from(h, sender, 'suspense', fields);
    assert.deepEqual(rejected(out), ['padOpen'], `${String(sender)} ${JSON.stringify(fields)}`);
    assert.equal(rejection(out)?.type === 'reject' && rejection(out)?.detail, `the claim pad is open on ${TABLET}`);
    assert.equal(h.show.suspense, null, 'no Suspens');
  }
  // Closed: a Suspens opens again.
  from(h, TABLET, 'padOpen', { pad: null });
  assert.deepEqual(rejected(from(h, LAPTOP, 'suspense', { on: true })), []);
  assert.ok(h.show.suspense);
});

test("Q34: padPress counts the presses of the open pad for its console; refused with none open, and while its big button can't send", () => {
  const h = playing();
  assert.deepEqual(rejected(from(h, 'Comandament-mac', 'padPress', {})), ['invalid'], 'no pad open');
  from(h, TABLET, 'padOpen', { pad: 'claim', ready: false });
  assert.deepEqual(rejected(from(h, 'Comandament-mac', 'padPress', {})), ['notReady']);
  assert.equal(padOf(h)?.presses, 0);
  from(h, TABLET, 'padOpen', { pad: 'claim', ready: true });
  const press = from(h, 'Comandament-mac', 'padPress', {});
  assert.deepEqual(rejected(press), []);
  assert.equal(padOf(h)?.presses, 1);
  assert.ok(press.some((e) => e.type === 'emit' && e.message.type === 'state'), 'its console hears it');
  assert.deepEqual(journalOf(press), []);
  // Another pad on the same console starts its count afresh.
  from(h, TABLET, 'padOpen', { pad: 'finale' });
  assert.deepEqual([padOf(h)?.pad, padOf(h)?.presses], ['finale', 0]);
});

test('a late Next does not move the game or count as a handoff, a fresh one does', () => {
  const h = setup({ settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  const get = makeCommand('getState');
  const response = h.dispatch(get).find(e => e.type === 'emit' && e.message.type === 'state');
  assert.ok(response?.type === 'emit' && response.message.type === 'state');
  const state = response.message;
  assert.equal(state.controls?.replyTo, get.reqId);
  const press = { revision: state.controls!.revision, atMs: state.atMs };
  h.advance(2.1);
  for (const from of ['tablet', 'cloud:tablet']) {
    assert.deepEqual(rejected(h.dispatch({ ...makeCommand('next'), from, press })), ['stalePress']);
    assert.equal(h.show.transition, null);
  }
  assert.deepEqual(rejected(h.dispatch({ ...makeCommand('next'), from: 'tablet', press: { ...press, atMs: h.env.nowMs() } })), []);
  assert.ok(h.show.transition);
});

test('an earlier press never advances an identical song after a rewind', () => {
  const h = setup({ settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  h.send('next');
  h.until(() => h.show.position === 1 && h.show.status === 'playing');
  const stale = h.show.snapshot();
  h.send('back');
  h.send('next');
  h.until(() => h.show.position === 1 && h.show.status === 'playing');
  const current = h.show.snapshot();
  assert.equal(current.current?.songId, stale.current?.songId);
  assert.notEqual(current.controls?.revision, stale.controls?.revision);
  const press = { revision: stale.controls!.revision, atMs: current.atMs };
  assert.deepEqual(rejected(h.dispatch({ ...makeCommand('next'), from: 'tablet', press })), ['stalePress']);
  assert.equal(h.show.transition, null);
});

nodeTest('malformed tap metadata cannot disable the time or revision check', () => {
  for (const press of [null, {}, { atMs: 1, revision: 1.1 }, { atMs: NaN, revision: 1 }, { atMs: 1, revision: 1, extra: true }]) {
    assert.ok(!checkCommand({ ...makeCommand('next'), press }).ok);
  }
});

test('a late Next cannot override a newer hold on the Mac, a deliberate Next still can', () => {
  const h = setup({ settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  const next = () => {
    const s = h.show.snapshot();
    return { ...makeCommand('next'), from: 'tablet', press: { atMs: s.atMs, revision: s.controls!.revision } };
  };
  const old = next();
  h.advance(0.1);
  h.send('hold', { on: true, duck: false });
  h.advance(0.55);
  assert.deepEqual(rejected(h.dispatch(old)), ['stalePress']);
  assert.equal(h.show.hold?.ducked, false);
  assert.equal(h.show.transition, null);
  assert.deepEqual(rejected(h.dispatch(next())), []);
  assert.ok(h.show.transition);
});

test('a fast keypad cancellation can undo only the same console’s accepted Hold', () => {
  const h = setup({ settings: { autoAdvance: true } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  const opening = () => {
    const s = h.show.snapshot();
    return { ...makeCommand('hold', { on: true, duck: true, silent: true }), from: TABLET, press: { atMs: s.atMs, revision: s.controls!.revision } };
  };
  const cancel = (ifPadHold: string) => ({ ...makeCommand('hold', { on: false, ifPadHold }), from: TABLET });

  const delayed = opening();
  h.advance(1.7);
  h.send('hold', { on: true, duck: true });
  assert.deepEqual(rejected(h.dispatch(delayed)), ['stalePress']);
  h.dispatch(cancel(delayed.reqId));
  assert.equal(h.show.status, 'hold', 'the laptop’s newer Hold is untouched');
  const alreadyHeld = opening();
  h.dispatch(alreadyHeld);
  h.dispatch(cancel(alreadyHeld.reqId));
  assert.equal(h.show.status, 'hold', 'the pad did not acquire the existing Hold');
  h.send('hold', { on: false });

  const accepted = opening();
  h.dispatch(accepted);
  const close = cancel(accepted.reqId);
  assert.deepEqual(activityCommandFields(close), { on: false });
  assert(!JSON.stringify(h.show.snapshot()).includes(accepted.reqId));
  h.dispatch({ ...close, from: LAPTOP });
  assert.equal(h.show.status, 'hold');
  h.advance(18);
  assert.equal(h.show.position, 0);
  h.dispatch(close);
  assert.equal(h.show.status, 'playing', 'cancelling the accepted opening is safe even before the tablet hears back');

  h.send('hold', { on: true, duck: false });
  const switchToTalk = opening();
  h.dispatch(switchToTalk);
  h.dispatch(cancel(switchToTalk.reqId));
  assert.equal(h.show.status, 'hold');
  h.dispatch({ ...makeCommand('hold', { on: true, duck: false, ifPadHold: switchToTalk.reqId }), from: TABLET });
  assert.equal(h.show.hold?.ducked, false, 'the original Stay is restored');
});
