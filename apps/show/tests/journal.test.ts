// The Game journal: every fact the show writes replays to the show's own record, a restarted show resumes
// the Game from it, and a broken journal is refused instead of resuming from a wrong state.
import { HAS_DATA, NO_CARD, dataTest as test } from './support/data.ts';
import assert from 'node:assert/strict';
import { replayJournal, extendJournal, emptyRecord, checkCommand, isEvent, JournalError, PROTOCOL_VERSION, type Command, type JournalEntry } from '@quina/protocol';
import { SAMPLE_PLAN } from '../../../packages/ui/fixtures/plan.ts';
import { checkGamePlan, prizeWinners, projectorState, makeCommand } from '@quina/protocol';
import { LocalJournal, type KeyValueStorage } from '../engine/src/journal-store.ts';
import { seededRandom } from '../engine/src/rng.ts';
import type { Effect } from '../engine/src/show/show.ts';
import { cardSongIds } from '../engine/src/game/cards.ts';
import { FLOW } from '../engine/src/config.ts';
import { setup, allCards, songs, type Harness, forceNewRound } from './support/harness.ts';
import { flowOf } from '../../../packages/ui/flow.ts';
import { batchWinners, checkPress, checkState, noCheckNote } from '../../console/logic/check.ts';

const journalOf = (effects: readonly Effect[]): JournalEntry[] => effects.flatMap((e) => (e.type === 'journal' ? [e.entry] : []));
const rejected = (effects: readonly Effect[]) => effects.filter((e) => e.type === 'reject').map((e) => e.reason);

/** Land `count` songs, one after the other. */
function landSongs(h: Harness, count: number) {
  for (let i = 0; i < count; i++) {
    const position = h.show.position;
    h.send('next');
    h.until(() => h.show.position === position + 1 && h.show.status === 'playing');
  }
}

test('every journal entry keeps the replayed record equal to the show (random commands, several seeds)', () => {
  const seen = new Set<string>();
  for (const seed of [3, 8, 13, 21]) {
    const h = setup({ shuffled: false, seed, cards: allCards, cardsInPlay: '1-120', settings: { autoAdvance: false } });
    h.send('unlock');
    // A head start: the round is introduced (its prizes revealed), then played until a real Line exists, which is
    // claimed and accepted (only a card that completed can be: the Check's result decides).
    h.send('roundIntro');
    h.send('newRound');
    h.advance(10);
    for (let k = 0; k < 60 && !h.show.possibleWinners().line.length; k++) landSongs(h, 1);
    const first = h.show.possibleWinners().line[0];
    assert.ok(first, `seed ${seed}: a Line within 60 songs`);
    h.send('claim', { cardId: first.cardId });
    h.pressCue(h.show.claims.at(-1)!.claimId);
    const rnd = seededRandom(seed * 7);
    const commands: (() => Command)[] = [
      () => makeCommand('next'),
      () => makeCommand('next'),
      () => makeCommand('next'),
      () => makeCommand('back'),
      () => makeCommand('hold', { on: rnd() < 0.5 }),
      () => makeCommand('pause'),
      () => makeCommand('setPace', { delta: rnd() < 0.5 ? -2 : 2 }),
      () => makeCommand('setPace', { auto: rnd() < 0.5 }),
      () => makeCommand('setGame', { remoteShake: rnd() < 0.5 }),
      () => makeCommand('setGame', { safetyNet: rnd() < 0.7 }),
      () => makeCommand('confirmLine'),
      () => makeCommand('setCardsInPlay', { ranges: rnd() < 0.5 ? '1-80' : '1-200, 400-450' }),
      // The show flow: Claims and verdicts by number (claim ids are cl-1, cl-2… in the Game), Winners, scenes.
      () => makeCommand('claim', { cardId: 1 + Math.floor(rnd() * 130) }),
      // A presenter pressing the Check on screen: a reveal, or its cue (and the shared Celebration's press).
      ...Array.from({ length: 3 }, () => () => {
        const cn = h.show.celebrationNext;
        if (cn) return makeCommand('checkNext', cn);
        const run = h.show.check;
        return run ? makeCommand('checkNext', { claimId: run.info.claimId, step: run.info.revealed.length }) : makeCommand('next');
      }),
      // A card that really completed (only those can be accepted: the Check's result decides).
      () => {
        const winners = h.show.possibleWinners();
        const ids = [...winners.line, ...winners.bingo].map((w) => w.cardId);
        return makeCommand('claim', { cardId: ids.length ? ids[Math.floor(rnd() * ids.length)] : 1 });
      },
      () => makeCommand('checkReview', { claimId: `cl-${1 + Math.floor(rnd() * 4)}` }),
      () => makeCommand('reviewEnd', { claimId: `cl-${1 + Math.floor(rnd() * 4)}`, outcome: (['continue', 'win', 'lose', 'discard'] as const)[Math.floor(rnd() * 4)] }),
      () => makeCommand('setVolume', { key: 'songs', percent: Math.round(rnd() * 100) }),
      () => makeCommand('winnerInfo', { claimId: `cl-${1 + Math.floor(rnd() * 4)}`, notes: 'fila 2' }),
      () => makeCommand('winnerInfo', { claimId: `cl-${1 + Math.floor(rnd() * 4)}`, name: rnd() < 0.8 ? `Àvia ${Math.floor(rnd() * 99)}` : '' }),
      () => makeCommand('interval'),
      () => makeCommand('roundIntro'),
      () => makeCommand('pause'),
      () => makeCommand('newRound', { kind: rnd() < 0.6 ? 'normal' : rnd() < 0.5 ? 'special' : 'desgraciat' }),
    ];
    for (let step = 0; step < 120; step++) {
      // newRound is rare, so a round gets many landings.
      const pick = commands[Math.floor(rnd() * (rnd() < 0.97 ? commands.length - 1 : commands.length))];
      h.dispatch(pick());
      h.advance(rnd() * 12);
      const entries = journalOf(h.log);
      assert.deepEqual(replayJournal(entries), h.show.record(), `seed ${seed}, step ${step}`);
      assert.ok(entries.every((e, i) => e.seq === i + 1 && e.gameId === h.show.gameId), 'numbered 1, 2, 3… within one Game');
    }
    for (const entry of journalOf(h.log)) seen.add(entry.kind);
  }
  assert.deepEqual([...seen].sort(), [
    'cards.set', 'claim.continued', 'claim.decided', 'claim.opened', 'claim.revealed', 'claim.reviewing', 'landing.undone', 'line.confirmed', 'prizes.revealed', 'round.started', 'scene.changed', 'settings.changed', 'song.landed', 'winner.noted',
  ]);
});

test('a restarted show resumes the Game: round, Queue, position, landings, confirmed Line, cards and settings', () => {
  const h = setup({ seed: 5, cards: allCards, cardsInPlay: '1-150', settings: { pace: 14, autoAdvance: false } });
  h.send('unlock');
  landSongs(h, 4);
  h.send('back'); // undo the 4th landing
  h.until(() => h.show.status === 'hold');
  h.send('confirmLine');
  h.send('setPace', { pace: 18 });
  landSongs(h, 2);
  const before = h.show.snapshot();
  const record = replayJournal(journalOf(h.log));

  // A new page: a new audio clock starting near 0, an hour later on the wall clock.
  const r = setup({ seed: 99, cards: allCards, restore: record, startSec: 0.5, epochMs: 1_700_000_000_000 + 3_600_000 });
  assert.deepEqual(r.show.record(), record, 'nothing changes by resuming');
  assert.equal(journalOf(r.log).length, 0, 'resuming writes no journal entry');
  const after = r.show.snapshot();
  assert.equal(after.status, 'locked');
  assert.deepEqual(after.queue, before.queue);
  assert.deepEqual(after.round, before.round);
  assert.deepEqual(after.cards, before.cards);
  assert.equal(after.phase, before.phase);
  assert.deepEqual(after.possibleWinners, before.possibleWinners);
  assert.deepEqual(after.landings, before.landings);
  assert.deepEqual({ ...after.game, nextRecipe: null }, { ...before.game, nextRecipe: null });
  // The drum keeps the songs not yet played, with the last landing under the pointer.
  const reset = r.log.find((e) => e.type === 'drumReset');
  assert.ok(reset && reset.type === 'drumReset');
  assert.equal(reset.selectId, record.round?.queue[record.round.position]);
  assert.deepEqual(new Set(reset.ids), new Set(record.round?.queue.slice(record.round.position)));

  // Play goes on with the next song in the Queue, and the journal goes on numbering.
  r.send('unlock');
  landSongs(r, 1);
  const next = journalOf(r.log);
  assert.equal(next.length, 1);
  assert.equal(next[0].kind, 'song.landed');
  assert.equal(next[0].seq, record.seq + 1);
  assert.equal(next[0].gameId, record.gameId);
  assert.deepEqual(replayJournal([...journalOf(h.log), ...next]), r.show.record());
});

test('a journal without its round, or out of order, or for another Game is refused', () => {
  const h = setup({ seed: 2, settings: { autoAdvance: false } });
  h.send('unlock');
  landSongs(h, 2);
  const entries = journalOf(h.log);
  assert.throws(() => replayJournal(entries.slice(1)), JournalError, 'missing first entry');
  assert.throws(() => replayJournal([entries[0], entries[2]]), JournalError, 'gap');
  assert.throws(() => replayJournal([...entries, entries.at(-1)!]), JournalError, 'repeated entry');
  assert.throws(() => replayJournal(entries.map((e, i) => (i === 1 ? { ...e, gameId: 'other' } : e))), JournalError, 'another Game');
  const landed = entries.findIndex((e) => e.kind === 'song.landed');
  const wrongSong = entries.map((e, i) => (i === landed && e.kind === 'song.landed' ? { ...e, songId: -1 } : e));
  assert.throws(() => replayJournal(wrongSong), JournalError, 'a song that is not at that Queue index');
  assert.deepEqual(replayJournal([]), emptyRecord(''));
  assert.deepEqual(emptyRecord('g'), {
    gameId: 'g', seq: 0, cardsInPlay: '', settings: null, round: null,
    scene: 'before', sceneSinceMs: 0, intro: null, claims: [], checkClaimIds: [], checkFromCelebration: false, claimCount: 0, winners: [], prizesRevealed: [], playedBefore: [],
  });
});

test('the local journal keeps entries per Game, resumes recent ones and refuses stale or broken ones', () => {
  const data = new Map<string, string>();
  const storage: KeyValueStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
  const h = setup({ seed: 7, settings: { autoAdvance: false } });
  h.send('unlock');
  landSongs(h, 3);
  const journal = new LocalJournal(storage);
  for (const entry of journalOf(h.log)) journal.append(entry);
  const lastMs = journalOf(h.log).at(-1)!.atMs;

  const page = new LocalJournal(storage); // a reloaded page
  const resumed = page.resume(lastMs + 60_000, 3_600_000);
  assert.ok(resumed.ok);
  assert.deepEqual(resumed.record, h.show.record());
  assert.deepEqual(page.resume(lastMs + 7_200_000, 3_600_000), { ok: false, reason: 'stale', detail: 'last entry 120 min ago' });
  const empty: KeyValueStorage = { getItem: () => null, setItem: () => {} };
  assert.deepEqual(new LocalJournal(empty).resume(0, 1), { ok: false, reason: 'none' });

  // A new Game moves the "current" pointer; the old journal stays stored.
  const other = setup({ seed: 8, epochMs: 1_800_000_000_000 });
  for (const entry of journalOf(other.log)) page.append(entry);
  assert.equal(data.get('mixer.journal.current'), other.show.gameId);
  assert.ok(data.has(`mixer.journal.${h.show.gameId}`));
  assert.notEqual(other.show.gameId, h.show.gameId);

  data.set(`mixer.journal.${other.show.gameId}`, '{"not": "a list"}');
  const broken = new LocalJournal(storage).resume(1_800_000_100_000, 3_600_000);
  assert.equal(broken.ok, false);
  assert.equal(!broken.ok && broken.reason, 'broken');
});

test('extendJournal continues a replayed record at any point, and never changes the record it is given', () => {
  const h = setup({ seed: 11, cards: allCards, cardsInPlay: '1-150', settings: { autoAdvance: false } });
  h.send('unlock');
  landSongs(h, 4);
  h.send('back');
  h.until(() => h.show.status === 'hold');
  h.send('confirmLine');
  h.send('setPace', { pace: 18 });
  landSongs(h, 2);
  forceNewRound(h, { kind: 'special' });
  landSongs(h, 3);
  const entries = journalOf(h.log);
  const whole = replayJournal(entries);
  assert.ok(entries.length > 10);
  for (let i = 0; i <= entries.length; i++) {
    const head = replayJournal(entries.slice(0, i), whole.gameId);
    const before = structuredClone(head);
    assert.deepEqual(extendJournal(head, entries.slice(i)), whole, `split at ${i}`);
    assert.deepEqual(head, before, 'the record passed in is unchanged');
  }
  const head = replayJournal(entries.slice(0, 5));
  assert.throws(() => extendJournal(head, entries.slice(6)), JournalError, 'a gap');
  assert.throws(() => extendJournal(head, entries.slice(4)), JournalError, 'a repeat');
  assert.throws(() => extendJournal(head, [{ ...entries[5], gameId: 'other' }]), JournalError, 'another Game');
});

// ---- the show flow in the journal ----------------------------------------------------------------------
const catalog = new Set(songs.map((s) => s.id));
const card = (() => {
  const found = allCards.find((c) => c.type === 'normal' && c.id <= 150 && cardSongIds(c).flat().every((id) => catalog.has(id))) ?? (HAS_DATA ? undefined : NO_CARD);
  assert.ok(found, 'a card with every song playable');
  return found;
})();
const rows = cardSongIds(card);
const fillers = songs.map((s) => s.id).filter((id) => !rows.flat().includes(id));
/** The card's Line after 4 landings, its Bingo after 12. */
const QUEUE = [...rows[0], ...rows[1], ...rows[2], ...fillers];

/** A Game up to its first Line's Celebration (Winner noted), plus whatever `then` does. */
function gameWithLine(then: (h: Harness) => void = () => {}) {
  const h = setup({ seed: 6, cards: allCards, cardsInPlay: '1-150', fixedQueue: QUEUE, settings: { autoAdvance: false } });
  h.send('unlock');
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  h.pressCue('cl-1');
  h.send('winnerInfo', { claimId: 'cl-1', name: 'Joana', notes: 'taula 4' });
  then(h);
  const record = replayJournal(journalOf(h.log));
  assert.deepEqual(record, h.show.record(), 'the journal replays to the show');
  // A new page, an hour later.
  const r = setup({ seed: 99, cards: allCards, restore: record, startSec: 0.5, epochMs: 1_700_000_000_000 + 3_600_000 });
  assert.deepEqual(r.show.record(), record, 'nothing changes by resuming');
  assert.equal(journalOf(r.log).length, 0, 'resuming writes no journal entry');
  return { h, r, record };
}

test('every show-flow fact is journaled and replayed: scenes, Claims, verdicts, Winners and the Shuffle seed', () => {
  const { record } = gameWithLine();
  assert.equal(record.scene, 'celebration');
  assert.deepEqual(record.claims.map((c) => [c.claimId, c.cardId, c.kind, c.position, c.verdict]), [['cl-1', card.id, 'line', 3, 'valid']]);
  assert.equal(record.claimCount, 1);
  assert.deepEqual(record.winners.map((w) => [w.claimId, w.kind, w.winningSongId, w.position, w.name, w.notes]), [['cl-1', 'line', QUEUE[3], 3, 'Joana', 'taula 4']]);
  assert.equal(record.round?.climbingTo, 'bingo');
  assert.equal(record.round?.shuffleSeed, 0, 'a fixed Queue');
  const entries = replayable();
  // extendJournal agrees with replayJournal at every split point, the new kinds included.
  const whole = replayJournal(entries);
  for (let i = 0; i <= entries.length; i++) assert.deepEqual(extendJournal(replayJournal(entries.slice(0, i), whole.gameId), entries.slice(i)), whole, `split at ${i}`);
  // A broken flow is refused: a verdict on an unknown Claim, a Winner without a Claim.
  const decided = entries.findIndex((e) => e.kind === 'claim.decided');
  const bad = entries.map((e, i) => (i === decided && e.kind === 'claim.decided' ? { ...e, claimId: 'cl-9' } : e));
  assert.throws(() => replayJournal(bad), JournalError);
  const noted = entries.findIndex((e) => e.kind === 'winner.noted');
  assert.throws(() => replayJournal(entries.map((e, i) => (i === noted && e.kind === 'winner.noted' ? { ...e, claimId: 'cl-7' } : e))), JournalError);
});

function replayable(): JournalEntry[] {
  const h = setup({ seed: 6, cards: allCards, cardsInPlay: '1-150', fixedQueue: QUEUE, settings: { autoAdvance: false } });
  h.send('unlock');
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  h.pressCue('cl-1');
  h.send('winnerInfo', { claimId: 'cl-1', name: 'Joana' });
  return journalOf(h.log);
}

test('a resumed Game comes back in its Celebration, with its Winners, and its music once unlocked', () => {
  const { r } = gameWithLine();
  assert.equal(r.show.scene, 'celebration');
  assert.equal(r.show.status, 'locked');
  assert.deepEqual(r.show.celebration && [r.show.celebration.kind, r.show.celebration.cardIds, r.show.celebration.winningSongId], ['line', [card.id], QUEUE[3]]);
  assert.equal(r.show.winners[0]?.name, 'Joana');
  const out = r.send('unlock');
  assert.equal(r.show.status, 'hold');
  assert.equal(out.find((e) => e.type === 'celebrationMusic')?.type, 'celebrationMusic');
  // Next goes back to the round, climbing towards the Bingo.
  r.send('next');
  assert.equal(r.show.scene, 'play');
  assert.equal(r.show.phaseModel.kind, 'bingo');
});

test("a show restarted in a Bingo's Celebration brings its victory track back past its intro: one with its own fanfare never plays it again (F77)", () => {
  /** The card's Bingo (12 landings) celebrated after its Line, then `then`; the journal resumed on a new page. */
  const bingo = (then: (h: Harness) => void = () => {}) =>
    gameWithLine((h) => {
      landSongs(h, 8);
      h.send('claim', { cardId: card.id, kind: 'bingo' });
      h.pressCue(h.show.claims.at(-1)!.claimId);
      assert.deepEqual([h.show.scene, h.show.celebration?.kind, h.show.celebration?.music], ['celebration', 'bingo', 'victory']);
      then(h);
    }).r;
  const back = (effects: readonly Effect[]) => effects.filter((e) => e.type === 'celebrationMusic').map((e) => e.type === 'celebrationMusic' && [e.choice, e.skipIntro ?? false]);
  // Restarted in the Celebration: its music once unlocked, from the victory track's loop.
  const r = bingo();
  assert.equal(r.show.scene, 'celebration');
  assert.deepEqual(back(r.send('unlock')), [['victory', true]]);
  // Restarted in a late Claim's Check over it: the Celebration comes back when the claim fails, its track past its intro.
  const late = bingo((h) => {
    h.send('claim', { cardId: allCards.find((c) => c.type === 'normal' && c.id <= 150 && c.id !== card.id)!.id, kind: 'bingo' });
    assert.equal(h.show.scene, 'check');
  });
  const out = [...late.send('unlock'), ...late.send('pause', { on: false }), ...late.advance(0.1)];
  out.push(...late.pressCue(late.show.check?.info.claimId), ...late.advance(FLOW.check.nextCardSec + 0.1));
  assert.equal(late.show.claims.at(-1)?.status, 'invalid', 'the late card fails');
  assert.equal(late.show.scene, 'celebration');
  assert.deepEqual(back(out), [['victory', true]]);
});

test('a resumed Game comes back in a Check: undecided Claims queued, the Check starting again once unlocked', () => {
  const { r } = gameWithLine((h) => {
    h.send('next');
    h.until(() => h.show.status === 'playing');
    h.send('claim', { cardId: card.id, kind: 'bingo' }); // its Check is running when the page dies
    assert.equal(h.show.claims[1].status, 'checking');
  });
  assert.equal(r.show.scene, 'check');
  assert.deepEqual(r.show.claims.map((c) => c.status), ['valid', 'queued']);
  const unlocked = r.send('unlock');
  // A page restarted mid-Check comes back in Pausa (D366); the Check comes back on screen when Pausa ends.
  assert.ok(r.show.pause && unlocked.some((e) => e.type === 'pausaMusic' && e.on), 'Pausa, not Hold music');
  assert.ok(!r.show.holdMusic);
  const out = r.send('pause', { on: false });
  assert.ok(out.some((e) => e.type === 'emit' && e.message.type === 'check.started'), 'its Check on screen again, nothing revealed');
  assert.equal(r.show.claims[1].status, 'checking');
  // D371: nothing was saved to resume, so the restart itself puts the last landed song back, under the Check's Hold
  // (ducked), with no alert; the Check's Parlem comes back on (D128, D368).
  const replayed = out.find((e) => e.type === 'replaySong');
  assert.equal(replayed?.type === 'replaySong' ? replayed.songId : null, r.show.queue[r.show.position], 'the last landed song');
  assert.ok(out.some((e) => e.type === 'duck' && e.db < 0), 'ducked as the Check has it');
  assert.equal(r.show.current?.songId, r.show.queue[r.show.position]);
  assert.equal(r.show.snapshot().musicAlert ?? null, null, 'no «La música s\'ha aturat»: the silence was expected');
  assert.equal(r.show.snapshot().checkParlem, true);
  // A Pausa of the presenters' own later in the Check saves and resumes what plays: no second replay.
  r.send('pause', { on: true });
  assert.ok(!r.send('pause', { on: false }).some((e) => e.type === 'replaySong'), 'the restart\'s song once');
  r.pressCue('cl-2');
  r.advance(FLOW.check.nextCardSec + 0.1);
  assert.equal(r.show.scene, 'play');
  assert.equal(r.show.hold?.reason, 'checkFailed');
});

test('1.6: a page reloaded mid-Check comes back at its reveals: the marks, no song replayed, the next reveal on a press', () => {
  const { h, r, record } = gameWithLine((h) => {
    h.send('next');
    h.until(() => h.show.status === 'playing');
    h.send('claim', { cardId: card.id, kind: 'bingo' });
    for (const step of [0, 1, 2]) h.send('checkNext', { claimId: 'cl-2', step });
    h.send('checkBack', { claimId: 'cl-2', step: 2 }); // a step back: two marks left
  });
  assert.deepEqual(journalOf(h.log).flatMap((e) => (e.kind === 'claim.revealed' && e.claimId === 'cl-2' ? [e.revealed] : [])), [1, 2, 3, 2]);
  assert.equal(record.claims[1].revealed, 2);
  const before = h.show.check?.info.revealed.map((m) => [m.songId, m.landed]);
  r.send('unlock'); // in Pausa (D366), until the presenters end it
  const out = r.send('pause', { on: false });
  const started = out.flatMap((e) => (e.type === 'emit' && e.message.type === 'check.started' ? [e.message.check] : []));
  assert.deepEqual(started.map((c) => c.revealed.map((m) => [m.songId, m.landed])), [before], 'its marks again, as they were');
  assert.ok(!out.some((e) => e.type === 'checkReveal'), 'no song replayed');
  assert.ok(out.some((e) => e.type === 'checkDuck' && e.on), 'the music far down, as under the reveals');
  assert.ok(!out.some((e) => e.type === 'startTransition'), 'nothing lands');
  assert.equal(journalOf(r.log).length, 0, 'nothing new to journal');
  // The next press reveals the third song, as it would have on the old page.
  const third = r.send('checkNext', { claimId: 'cl-2', step: 2 });
  assert.ok(third.some((e) => e.type === 'checkReveal'));
  assert.equal(r.show.check?.info.revealed.length, 3);
  assert.deepEqual(replayJournal([...journalOf(h.log), ...journalOf(r.log)]), r.show.record());
});

/**
 * A wall clock that moves on between readings, as the laptop's does while a Claim's card is checked against the cards
 * in play (the night-start verify: the Claim at …048, its Check's scene at …051): never behind the test's clock, one ms
 * on at each reading within a tick.
 */
function movingWallClock(epochMs = 1_700_000_000_000) {
  const ref: { clock: { t: number } | null } = { clock: null };
  let last = -Infinity;
  const nowMs = () => (last = Math.max(last + 1, epochMs + (ref.clock?.t ?? 10) * 1000));
  return { ref, nowMs };
}

test('a valid Line checked across a reload still celebrates, though the Claim and its Check began on different ms', () => {
  const wall = movingWallClock();
  const h = setup({ seed: 6, cards: allCards, cardsInPlay: '1-150', fixedQueue: QUEUE, settings: { autoAdvance: false }, env: { nowMs: wall.nowMs } });
  wall.ref.clock = h.clock;
  h.send('unlock');
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  for (const step of [0, 1]) h.send('checkNext', { claimId: 'cl-1', step });
  const entries = journalOf(h.log);
  const opened = entries.find((e) => e.kind === 'claim.opened')!;
  const check = entries.find((e) => e.kind === 'scene.changed' && e.scene === 'check')!;
  assert.ok(opened.atMs < check.atMs && opened.seq < check.seq, 'the Claim first, then its Check, a few ms apart');
  const record = replayJournal(entries);
  assert.deepEqual(record, h.show.record(), 'the journal replays to the show');

  // The page is reloaded at 2 of the card's reveals.
  const r = setup({ seed: 99, cards: allCards, restore: record, startSec: 0.5, epochMs: 1_700_000_000_000 + 60_000 });
  assert.deepEqual(r.show.record(), record, 'nothing changes by resuming');
  assert.deepEqual(r.show.batch?.claimIds, ['cl-1'], 'the Check under way is still the Claim that began it');
  r.send('unlock');
  r.send('pause', { on: false }); // a restarted page comes back in Pausa (D366)
  r.pressCue('cl-1');
  assert.equal(r.show.scene, 'celebration', 'the Line is celebrated, not a failed Check');
  assert.deepEqual(r.show.celebration?.cardIds, [card.id]);
  assert.notEqual(r.show.hold?.reason, 'checkFailed');
  const after = journalOf(r.log);
  assert.deepEqual(after.filter((e) => e.kind === 'claim.decided').map((e) => e.kind === 'claim.decided' && e.verdict), ['valid']);
  assert.ok(after.some((e) => e.kind === 'line.confirmed'), 'the Line confirmed: the round climbs to the Bingo');
  assert.deepEqual(replayJournal([...entries, ...after]), r.show.record());
});

test('a late Claim during a Celebration, checked across a reload, fails: the Celebration comes back, as without the reload', () => {
  const { h, r, record } = gameWithLine((h) => {
    h.send('claim', { cardId: card.id, kind: 'bingo' }); // late, during the Line's Celebration; no Bingo after 4 songs
    assert.equal(h.show.scene, 'check');
    for (const step of [0, 1]) h.send('checkNext', { claimId: 'cl-2', step });
  });
  assert.equal(record.scene, 'check');
  const out = [...r.send('unlock'), ...r.send('pause', { on: false })]; // in Pausa first (D366)
  assert.equal(r.show.check?.info.claimId, 'cl-2', 'its Check on screen again');
  out.push(...r.pressCue('cl-2'), ...r.advance(FLOW.check.nextCardSec + 0.1));
  assert.equal(r.show.claims[1].status, 'invalid');
  assert.equal(r.show.scene, 'celebration', 'the Line\'s Celebration comes back, not a failed Check in play');
  assert.deepEqual(r.show.celebration && [r.show.celebration.kind, r.show.celebration.cardIds, r.show.celebration.winningSongId], ['line', [card.id], QUEUE[3]]);
  assert.notEqual(r.show.hold?.reason, 'checkFailed');
  const music = out.filter((e) => e.type === 'celebrationMusic');
  assert.ok(music.length >= 1 && music.at(-1)?.type === 'celebrationMusic' && music.at(-1)?.choice === 'winningSong', 'its music again (the reloaded page played Hold music under the Check)');
  assert.deepEqual(replayJournal([...journalOf(h.log), ...journalOf(r.log)]), r.show.record());
});

// ---- a restart at every point of a Check (the 0.1.8 verify: one after the last pass stranded the Game in an empty
// Check, Next and the Break refused, Enrere and Revisió manual off) ----------------------------------------------------
/** A card in play that fails a Line or a Bingo all through the fixed Queue's first 14 landings. */
const loser = allCards.find((c) => c.type === 'normal' && c.id !== card.id && c.id <= 150 && cardSongIds(c).every((row) => row.some((id) => !QUEUE.slice(0, 14).includes(id)))) ?? (HAS_DATA ? undefined : { ...NO_CARD, id: 2 });
assert.ok(loser, 'a card that never completes a row');

/** The Check on screen pressed up to its cue (a pass's plaque or a fail's ✗), not past it. */
function pressToCue(h: Harness, claimId: string) {
  h.pressToCue(claimId);
  assert.ok(h.show.check?.info.cue != null, `${claimId} had its cue`);
}

/** A Game from the fixed Queue's 4th landing (the card's Line complete), then `then`; the journal so far resumed on a
 *  new page, unlocked, and its Pausa (a restarted page's, D366) ended by the presenters. */
function restartedIn(then: (h: Harness) => void) {
  const h = setup({ seed: 6, cards: allCards, cardsInPlay: '1-150', fixedQueue: QUEUE, settings: { autoAdvance: false } });
  h.send('unlock');
  landSongs(h, 4);
  then(h);
  const record = replayJournal(journalOf(h.log));
  assert.deepEqual(record, h.show.record(), 'the journal replays to the show');
  const r = setup({ seed: 99, cards: allCards, restore: record, startSec: 0.5, epochMs: 1_700_000_000_000 + 60_000 });
  assert.deepEqual(r.show.record(), record, 'nothing changes by resuming');
  assert.equal(journalOf(r.log).length, 0, 'resuming writes no journal entry');
  const restored = { celebrationNext: r.show.celebrationNext, note: noCheckNote(flowOf({ v: PROTOCOL_VERSION, ...r.show.snapshot() })) };
  r.send('unlock');
  assert.ok(r.show.pause, 'in Pausa, until the presenters end it (D366)');
  r.send('pause', { on: false });
  r.advance(0.1);
  const journal = () => [...journalOf(h.log), ...journalOf(r.log)];
  return { h, r, restored, journal };
}

test('a restart right after a press ended a suspense: the first press on the new page counts', () => {
  const { r } = restartedIn((h) => {
    h.send('claim', { cardId: card.id });
    h.show.check!.info.suspenseIndices = [0];
    h.send('checkNext', { claimId: 'cl-1', step: 0 });
    h.advance(0.7);
    h.send('checkNext', { claimId: 'cl-1', step: 1 });
    assert.ok(h.show.check?.answeredAt != null && h.show.check.info.revealed.length === 1);
  });
  assert.equal(r.show.check?.answeredAt, null);
  r.send('checkNext', { claimId: 'cl-1', step: 1 });
  assert.equal(r.show.check?.info.revealed.length, 2);
});

/** The console's board now: its stage and the big button's command. */
const consoleOf = (r: Harness) => {
  const flow = flowOf({ v: PROTOCOL_VERSION, ...r.show.snapshot() });
  return { stage: checkState(flow)?.stage ?? null, press: checkPress(flow), winners: batchWinners(flow), note: noCheckNote(flow) };
};

test("a restart after the last card's pass (its plaque) comes back to the waiting «Celebrem!» for its winner, not an empty Check", () => {
  const { r, restored, journal } = restartedIn((h) => {
    h.send('claim', { cardId: card.id });
    pressToCue(h, 'cl-1');
    assert.ok(h.show.check?.passAt != null, 'on its plaque');
  });
  assert.deepEqual(restored, { celebrationNext: { claimId: 'cl-1', step: 0 }, note: 'checked' }, 'its Celebration waits from the restart on');
  assert.ok(r.log.some((e) => e.type === 'checkDuck' && e.keepRoundDown), 'the restored deck stays down before Celebrem');
  const board = consoleOf(r);
  assert.deepEqual([r.show.scene, r.show.check, board.stage, board.winners, board.note], ['check', null, 'celebrateNext', [card.id], 'checked']);
  assert.deepEqual(board.press, { cmd: 'checkNext', args: { claimId: 'cl-1', step: 0 } }, 'the big button sends it');
  const out = r.send('checkNext', { claimId: 'cl-1', step: 0 });
  assert.deepEqual([r.show.scene, r.show.celebration?.kind, r.show.celebration?.cardIds], ['celebration', 'line', [card.id]]);
  assert.ok(out.some((e) => e.type === 'sfx' && e.name === FLOW.celebration.fanfare), 'with its fanfare');
  assert.deepEqual(replayJournal(journal()), r.show.record());
});

test("a restart with a card still to check after an earlier one's verdict: the music comes back at the Claim's level", () => {
  const { r } = restartedIn((h) => {
    h.send('claim', { cardIds: [card.id, loser.id] });
    pressToCue(h, 'cl-1');
    h.advance(FLOW.check.nextCardSec + 0.1);
  });
  assert.deepEqual([r.show.check?.info.claimId, r.show.check?.info.revealed.length], ['cl-2', 0]);
  const last = r.log.filter((e) => e.type === 'checkDuck').at(-1);
  assert.deepEqual([last?.on, last?.keepRoundDown], [false, undefined], 'not far down until its first reveal');
});

test('a restart with the shared Celebration waiting (an earlier card passed, the last one failed) waits for it again', () => {
  const { r, restored, journal } = restartedIn((h) => {
    h.send('claim', { cardIds: [card.id, loser.id] });
    pressToCue(h, 'cl-1');
    h.advance(FLOW.check.nextCardSec + 0.1);
    pressToCue(h, 'cl-2');
    assert.ok(h.show.celebrationNext);
  });
  assert.deepEqual(restored.celebrationNext, { claimId: 'cl-2', step: 0 });
  assert.ok(r.log.some((e) => e.type === 'checkDuck' && e.keepRoundDown), 'no return of the old deck between the last failure and the shared celebration');
  const board = consoleOf(r);
  assert.deepEqual([board.stage, board.winners, board.press], ['celebrateNext', [card.id], { cmd: 'checkNext', args: { claimId: 'cl-2', step: 0 } }], 'the winner, not the failed card');
  r.send('checkNext', { claimId: 'cl-2', step: 0 });
  assert.deepEqual([r.show.scene, r.show.celebration?.cardIds], ['celebration', [card.id]]);
  assert.deepEqual(replayJournal(journal()), r.show.record());
});

test("a restart after a card's cue with another still to check: that card's Check comes on when Pausa ends", () => {
  const { r, restored, journal } = restartedIn((h) => {
    h.send('claim', { cardIds: [card.id, loser.id] });
    pressToCue(h, 'cl-1'); // «Vàlid · següent»: the next card comes a moment later
  });
  assert.equal(restored.celebrationNext, null);
  assert.equal(restored.note, 'choose');
  assert.deepEqual([r.show.check?.info.claimId, r.show.check?.info.cue, consoleOf(r).stage], ['cl-2', null, 'reveal']);
  pressToCue(r, 'cl-2');
  assert.deepEqual(consoleOf(r).stage, 'celebrateNext', 'the last card failed: the first one\'s Celebration waits');
  r.send('checkNext', r.show.celebrationNext!);
  assert.deepEqual(r.show.celebration?.cardIds, [card.id]);
  assert.deepEqual(replayJournal(journal()), r.show.record());
});

test('a restart in a Review comes back to it: the Review on screen, its choices working', () => {
  const { r, journal } = restartedIn((h) => {
    h.send('claim', { cardId: card.id });
    h.send('checkNext', { claimId: 'cl-1', step: 0 });
    h.send('checkReview', { claimId: 'cl-1' });
  });
  assert.deepEqual([r.show.check?.info.claimId, r.show.check?.info.reviewing, consoleOf(r).stage], ['cl-1', true, 'review']);
  r.send('reviewEnd', { claimId: 'cl-1', outcome: 'win' });
  assert.deepEqual([r.show.scene, r.show.celebration?.cardIds], ['celebration', [card.id]]);
  assert.deepEqual(replayJournal(journal()), r.show.record());
});

test("a restart in the last card's ✗ with none valid: Pausa, then the round's fail Hold, as the ✗'s moment would have", () => {
  const { r, restored, journal } = restartedIn((h) => {
    h.send('claim', { cardId: loser.id });
    pressToCue(h, 'cl-1');
    assert.ok(h.show.check?.failAt != null, 'in its ✗ moment');
  });
  assert.deepEqual(restored, { celebrationNext: null, note: 'checked' }, 'nothing to choose, nothing to celebrate');
  assert.deepEqual([r.show.scene, r.show.status, r.show.hold?.reason, r.show.holdMusic], ['play', 'hold', 'checkFailed', true], 'its fail songs');
  assert.ok(!r.log.some((e) => e.type === 'replaySong'), 'the last landed song is not put back first (D371): the fail song comes in');
  assert.ok(r.log.some((e) => e.type === 'holdMusic' && e.mood === 'error'));
  assert.deepEqual(rejected(r.send('next')), [], 'Next plays on');
  assert.deepEqual(replayJournal(journal()), r.show.record(), 'the Check\'s end journaled as it would have been');
});

test("a restart in a late Claim's ✗ during a Celebration: the Celebration comes back once Pausa ends", () => {
  const { r, journal } = restartedIn((h) => {
    h.send('claim', { cardId: card.id });
    h.pressCue('cl-1');
    h.send('claim', { cardId: loser.id }); // late, during the Line's Celebration
    pressToCue(h, 'cl-2');
  });
  assert.deepEqual([r.show.scene, r.show.celebration?.kind, r.show.celebration?.cardIds], ['celebration', 'line', [card.id]]);
  assert.ok(r.log.some((e) => e.type === 'celebrationMusic'), 'its music again');
  assert.deepEqual(replayJournal(journal()), r.show.record());
});

test("switching an opened Celebration to «Victòria» starts the track past its intro, with or without a restart; picked during the Check, it opens the Celebration from its top (F77)", () => {
  const victory = (effects: readonly Effect[]) => effects.filter((e) => e.type === 'celebrationMusic' && e.choice === 'victory').map((e) => e.type === 'celebrationMusic' && (e.skipIntro ?? false));
  // No restart: the Line's Celebration opened with the Clear fanfare; «Victòria» then (F77: «it plays 2 times»).
  const h = setup({ seed: 6, cards: allCards, cardsInPlay: '1-150', fixedQueue: QUEUE, settings: { autoAdvance: false } });
  h.send('unlock');
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  h.pressCue('cl-1');
  assert.equal(h.show.celebration?.music, 'winningSong');
  assert.deepEqual(victory(h.send('celebrationMusic', { choice: 'victory' })), [true]);
  // Back to the Winning song and to the track again: still past its intro.
  h.send('celebrationMusic', { choice: 'winningSong' });
  assert.deepEqual(victory(h.send('celebrationMusic', { choice: 'victory' })), [true]);
  // A Line's Celebration restored (as its Winning song: its music isn't journaled), then «Victòria».
  const { r } = gameWithLine();
  r.send('unlock');
  assert.equal(r.show.celebration?.music, 'winningSong');
  assert.deepEqual(victory(r.send('celebrationMusic', { choice: 'victory' })), [true]);
  // A restart on the last card's plaque: «Celebrem!» again (its pick was lost), then «Victòria».
  const { r: plaque } = restartedIn((h) => {
    h.send('claim', { cardId: card.id });
    pressToCue(h, 'cl-1');
  });
  plaque.send('checkNext', plaque.show.celebrationNext!);
  assert.equal(plaque.show.scene, 'celebration');
  assert.deepEqual(victory(plaque.send('celebrationMusic', { choice: 'victory' })), [true]);
  // Picked during the Check, it is the Celebration's opening music: from its top (its own fanfare in the app's place).
  const o = setup({ seed: 6, cards: allCards, cardsInPlay: '1-150', fixedQueue: QUEUE, settings: { autoAdvance: false } });
  o.send('unlock');
  landSongs(o, 4);
  o.send('claim', { cardId: card.id });
  assert.deepEqual(victory(o.send('celebrationMusic', { choice: 'victory' })), [], 'only picked for now');
  assert.deepEqual(victory(o.pressCue('cl-1')), [false]);
  assert.equal(o.show.celebration?.music, 'victory');
});

test('a restart at every journal entry of a Check never strands it: once Pausa ends there is always a card, a Review or a «Celebrem!» to press, or the Check is over', () => {
  const other = allCards.find((c) => c.type === 'normal' && c.id <= 150 && c.id !== card.id && c.id !== loser.id);
  assert.ok(other);
  const h = setup({ seed: 6, cards: allCards, cardsInPlay: '1-150', fixedQueue: QUEUE, settings: { autoAdvance: false } });
  h.send('unlock');
  landSongs(h, 4);
  // Three cards: a pass, a fail, one discarded from its Review; the shared Celebration's press.
  h.send('claim', { cardIds: [card.id, loser.id, other.id] });
  pressToCue(h, 'cl-1');
  h.advance(FLOW.check.nextCardSec + 0.1);
  pressToCue(h, 'cl-2');
  h.advance(FLOW.check.nextCardSec + 0.1);
  h.send('checkNext', { claimId: 'cl-3', step: 0 });
  h.send('checkReview', { claimId: 'cl-3' });
  h.send('reviewEnd', { claimId: 'cl-3', outcome: 'discard' });
  h.send('checkNext', h.show.celebrationNext!);
  assert.equal(h.show.scene, 'celebration');
  // A late claim during the Line's Celebration: a Review continued, then its fail; the Celebration comes back.
  h.send('claim', { cardId: loser.id });
  h.send('checkNext', { claimId: 'cl-4', step: 0 });
  h.send('checkReview', { claimId: 'cl-4' });
  h.send('reviewEnd', { claimId: 'cl-4', outcome: 'continue' });
  pressToCue(h, 'cl-4');
  h.advance(FLOW.check.nextCardSec + 0.1);
  assert.equal(h.show.scene, 'celebration');
  const entries = journalOf(h.log);
  let checked = 0;
  for (let i = 1; i <= entries.length; i++) {
    const record = replayJournal(entries.slice(0, i));
    if (record.scene !== 'check') continue;
    checked++;
    const r = setup({ seed: 99, cards: allCards, restore: record, startSec: 0.5, epochMs: 1_700_000_000_000 + 60_000 });
    r.send('unlock');
    r.send('pause', { on: false });
    r.advance(0.2);
    const s = r.show;
    const where = `restart after entry ${i} (${entries[i - 1].kind})`;
    if (s.scene === 'check') assert.ok((s.check && (s.check.info.cue == null || s.check.info.reviewing)) || s.celebrationNext, `${where}: something to press`);
    else assert.ok(s.scene === 'celebration' || (s.scene === 'play' && s.status === 'hold'), `${where}: the Check over, ${s.scene}`);
    assert.deepEqual(replayJournal([...entries.slice(0, i), ...journalOf(r.log)]), s.record(), `${where}: the journal replays`);
  }
  assert.ok(checked > 10, `restarted at ${checked} points of a Check`);
});

test('1.6: a page reloaded in play lands nothing until a presenter presses', () => {
  const { r } = gameWithLine((h) => {
    h.send('next');
    h.until(() => h.show.status === 'playing');
    landSongs(h, 2);
  });
  assert.equal(r.show.scene, 'play');
  const out = [...r.send('unlock'), ...r.advance(60)];
  assert.ok(!out.some((e) => e.type === 'startTransition' || e.type === 'landed'), 'nothing lands by itself');
  assert.ok(r.send('next').some((e) => e.type === 'startTransition'), 'Next plays the next song');
});

test('a resumed Game comes back in the Interval, or in a round being introduced, and gets its music back', () => {
  const interval = gameWithLine((h) => {
    h.send('next');
    h.until(() => h.show.status === 'playing');
    landSongs(h, 7);
    h.send('claim', { cardId: card.id });
    h.pressCue('cl-2');
    h.send('interval');
  });
  const r = interval.r;
  assert.equal(r.show.scene, 'interval');
  assert.equal(r.show.interval?.nextRound, 2);
  assert.equal(r.show.interval?.sinceMs, interval.record.sceneSinceMs);
  assert.deepEqual(r.show.winners.map((w) => w.kind), ['line', 'bingo']);
  assert.ok(r.send('unlock').some((e) => e.type === 'intervalMusic'));
  assert.deepEqual(r.send('next').filter((e) => e.type === 'reject').map((e) => e.type === 'reject' && e.reason), ['wrongScene']);

  const intro = gameWithLine((h) => {
    h.send('next');
    h.until(() => h.show.status === 'playing');
    landSongs(h, 7);
    h.send('claim', { cardId: card.id });
    h.pressCue('cl-2');
    h.send('roundIntro', { number: 3, kind: 'special' });
  });
  assert.equal(intro.r.show.scene, 'roundStart');
  assert.deepEqual(intro.r.show.intro && [intro.r.show.intro.round, intro.r.show.intro.kind], [3, 'special']);
  intro.r.send('unlock');
  intro.r.send('newRound');
  assert.deepEqual([intro.r.show.round.number, intro.r.show.round.kind], [3, 'special'], 'the introduced round, kind included');
  intro.r.advance(FLOW.shuffleSec + 0.1);
  assert.equal(intro.r.show.scene, 'play');
  assert.equal(intro.r.show.winners.length, 2, 'the Game keeps its Winners');
  assert.equal(intro.r.show.claims.length, 0);
  assert.equal(intro.r.show.claimCount, 2, 'claim ids go on: the next is cl-3');
});

test('getJournal: the show asks its runtime for the entries, even while locked, and the answer is a known event', () => {
  const h = setup({ seed: 2 });
  h.send('getJournal', { fromSeq: 3 });
  assert.equal(h.show.status, 'locked');
  h.send('getJournal');
  const asked = h.log.flatMap((e) => (e.type === 'journalRequest' ? [e.fromSeq] : []));
  assert.deepEqual(asked, [3, 1], 'without fromSeq: the whole journal');
  assert.equal(h.log.some((e) => e.type === 'reject'), false, 'not rejected as locked');
  assert.equal(checkCommand({ v: 1, type: 'cmd', cmd: 'getJournal', reqId: 'r', fromSeq: 0 }).ok, false, 'fromSeq starts at 1');
  assert.ok(isEvent({ v: 1, type: 'journal.entries', reqId: 'r', gameId: null, entries: [] }));
});

test('the relay\'s own messages are events a remote accepts: the client list and the Game plan', () => {
  assert.ok(isEvent({ v: 1, type: 'relay.clients', clients: [] }));
  assert.ok(isEvent({ v: 1, type: 'relay.plan', plan: null, savedAtMs: null }));
  assert.equal(isEvent({ v: 2, type: 'relay.plan', plan: null, savedAtMs: null }), false, 'another protocol version');
  assert.equal(isEvent({ v: 1, type: 'relay.secrets' }), false);
});

test("the remote's shake switch (D148) is a Game setting: true by default, journaled, the same after a replay", () => {
  const h = setup({ seed: 2 });
  h.send('unlock');
  assert.equal(h.show.snapshot().game.remoteShake, true);
  h.send('setGame', { remoteShake: false });
  assert.equal(h.show.snapshot().game.remoteShake, false);
  const entries = h.log.flatMap((e) => (e.type === 'journal' ? [e.entry as JournalEntry] : []));
  const last = entries.at(-1);
  assert.ok(last?.kind === 'settings.changed');
  assert.equal(last.settings.remoteShake, false);
  assert.deepEqual(replayJournal(entries), h.show.record());
});

test('the console controls phone motion for this Game only, including after a restart', () => {
  const h = setup({ seed: 2 });
  h.send('unlock');
  assert.equal(h.show.snapshot().game.phoneMotion, 'free');
  for (const phoneMotion of ['few', 'none', 'free', 'auto'] as const) {
    h.send('setGame', { phoneMotion });
    assert.equal(h.show.snapshot().game.phoneMotion, phoneMotion);
    const replay = replayJournal(journalOf(h.log));
    assert.equal(replay.settings?.phoneMotion, phoneMotion);
    assert.deepEqual(replay, h.show.record());
  }
  const recovered = setup({ seed: 3, restore: replayJournal(journalOf(h.log)), startSec: 0.5 });
  assert.equal(recovered.show.snapshot().game.phoneMotion, 'auto');
});

test("the phones' LÍNIA!/QUINA! switch (announceWins) is a Game setting: true by default, journaled, restored; an older journal without it restores as true", () => {
  const h = setup({ seed: 2 });
  h.send('unlock');
  assert.equal(h.show.snapshot().game.announceWins, true);
  const started = journalOf(h.log).find((e) => e.kind === 'round.started');
  assert.ok(started?.kind === 'round.started');
  assert.equal(started.settings.announceWins, true, 'journaled with the round');
  h.send('setGame', { announceWins: false });
  assert.equal(h.show.snapshot().game.announceWins, false);
  const entries = journalOf(h.log);
  const last = entries.at(-1);
  assert.ok(last?.kind === 'settings.changed');
  assert.equal(last.settings.announceWins, false);
  assert.deepEqual(replayJournal(entries), h.show.record());
  // A restarted page keeps it off.
  const r = setup({ seed: 3, restore: replayJournal(entries), startSec: 0.5 });
  assert.equal(r.show.snapshot().game.announceWins, false);
  r.send('unlock');
  landSongs(r, 1);
  assert.equal(r.show.snapshot().game.announceWins, false);
  // A journal from before the switch (no announceWins in its settings) restores it as on.
  const older = entries.map((e) => {
    if (e.kind !== 'settings.changed' && e.kind !== 'round.started' && e.kind !== 'round.resumed') return e;
    const { announceWins: _absent, ...settings } = e.settings;
    return { ...e, settings };
  });
  assert.equal(replayJournal(older).settings?.announceWins, undefined);
  const o = setup({ seed: 3, restore: replayJournal(older), startSec: 0.5 });
  assert.equal(o.show.snapshot().game.announceWins, true);
  o.send('unlock');
  o.send('setGame', { autoAdvance: false });
  const journaled = journalOf(o.log).at(-1);
  assert.ok(journaled?.kind === 'settings.changed');
  assert.equal(journaled.settings.announceWins, true, 'journaled from then on');
});

test('handoff survives journal replay, later note edits and restart', () => {
  const { record } = gameWithLine(h => {
    h.send('winnerInfo', { claimId: 'cl-1', delivered: true });
    h.send('winnerInfo', { claimId: 'cl-1', notes: 'taula 2' });
  });
  assert.equal(typeof record.winners[0].deliveredAtMs, 'number');
  assert.equal(record.winners[0].notes, 'taula 2');
});

test('manual prize corrections survive a restart and cannot affect gameplay or another game', () => {
  const h = setup({ cards: allCards, shuffled: false });
  h.send('unlock');
  const plan = checkGamePlan(SAMPLE_PLAN);
  assert.ok(plan.ok);
  h.log.push(...h.show.setPlan(plan.plan));
  const targetGame = h.show.gameId;
  const manual = { targetGame, version: 0, round: 1, kind: 'bingo' as const, cardId: card.id, name: ' Ada ' };
  const entry = h.send('winnerAdd', manual);
  assert.deepEqual(rejected(entry), []);
  const winner = prizeWinners(h.show)[0];
  assert.equal(winner.name, 'Ada');
  assert.equal(h.show.scene, 'before');
  assert.equal(h.show.winners.length, 0);
  assert.equal(h.show.claimCount, 0);
  assert.equal(h.show.snapshot().winnerBook?.version, 1);
  assert.equal(projectorState({v: PROTOCOL_VERSION, ...h.show.snapshot()}).winnerBook, undefined);
  assert.equal(rejected(h.send('winnerAdd', manual)).length, 1);
  assert.equal(rejected(h.send('winnerAdd', { ...manual, version: 1 })).length, 1);
  assert.equal(rejected(h.send('winnerAdd', { ...manual, version: 1, round: 5, kind: 'line' })).length, 1);
  const claimId = winner.claimId;
  assert.equal(rejected(h.send('winnerInfo', { targetGame: 'old', claimId, name: 'Wrong game' })).length, 1);
  h.send('winnerInfo', { targetGame, claimId, notes: 'Table 7', delivered: true });
  const marked = winner.deliveredAtMs;
  assert.equal(marked, h.env.nowMs());
  h.send('winnerArchive', { targetGame, version: 1, claimId, remove: true });
  assert.deepEqual(prizeWinners(h.show), []);
  const record = replayJournal(journalOf(h.log));
  assert.deepEqual(record, h.show.record());
  const r = setup({ cards: allCards, shuffled: false, restore: record });
  r.send('unlock');
  assert.deepEqual(prizeWinners(r.show), []);
  assert.equal(rejected(r.send('winnerArchive', { targetGame, version: 1, claimId, remove: false })).length, 1);
  r.send('winnerArchive', { targetGame, version: 2, claimId, remove: false });
  assert.deepEqual(prizeWinners(r.show), [winner]);
  assert.equal(prizeWinners(r.show)[0].deliveredAtMs, marked);
  assert.deepEqual(extendJournal(record, journalOf(r.log)), r.show.record());
});

test('a late manual handoff and notes follow the real verdict without duplicating a prize', () => {
  const h = setup({ cards: allCards, fixedQueue: QUEUE, settings: { autoAdvance: false } });
  h.send('unlock');
  const plan = checkGamePlan(SAMPLE_PLAN);
  assert.ok(plan.ok);
  h.log.push(...h.show.setPlan(plan.plan));
  landSongs(h, 4);
  const targetGame = h.show.gameId;
  h.send('winnerAdd', { targetGame, version: 0, round: 1, kind: 'line', cardId: card.id, name: 'Ada' });
  const claimId = prizeWinners(h.show)[0].claimId;
  h.send('claim', { cardId: card.id });
  h.pressCue('cl-1');
  h.send('winnerInfo', { claimId, targetGame, notes: 'Table 3', delivered: true });
  assert.equal(prizeWinners(h.show).length, 1);
  const [registered] = prizeWinners(h.show);
  assert.equal(registered.claimId, 'cl-1');
  assert.equal(registered.name, 'Ada');
  assert.equal(registered.notes, 'Table 3');
  assert.equal(registered.deliveredAtMs, h.env.nowMs());
  const before = h.show.scene;
  h.send('winnerArchive', { targetGame, version: 2, claimId: 'cl-1', remove: true });
  assert.equal(h.show.scene, before);
  assert.equal(h.show.round.lineConfirmed, true);
  assert.deepEqual(prizeWinners(h.show), []);
  assert.deepEqual(replayJournal(journalOf(h.log)), h.show.record());
});
