// The Game journal: every fact the show writes replays to the show's own record, a restarted show resumes
// the Game from it, and a broken journal is refused instead of resuming from a wrong state.
import { HAS_DATA, NO_CARD, dataTest as test } from './support/data.ts';
import assert from 'node:assert/strict';
import { replayJournal, extendJournal, emptyRecord, checkCommand, isEvent, JournalError, type Command, type JournalEntry } from '@quina/protocol';
import { makeCommand } from '@quina/protocol';
import { LocalJournal, type KeyValueStorage } from '../engine/src/journal-store.ts';
import { seededRandom } from '../engine/src/rng.ts';
import type { Effect } from '../engine/src/show/show.ts';
import { cardSongIds } from '../engine/src/game/cards.ts';
import { FLOW } from '../engine/src/config.ts';
import { setup, allCards, songs, type Harness, forceNewRound } from './support/harness.ts';

const journalOf = (effects: readonly Effect[]): JournalEntry[] => effects.flatMap((e) => (e.type === 'journal' ? [e.entry] : []));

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
      () => makeCommand('setPace', { locked: rnd() < 0.5 }),
      () => makeCommand('setGame', { remoteShake: rnd() < 0.5 }),
      () => makeCommand('setGame', { phaseOverride: rnd() < 0.7 ? null : 'late' }),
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
  h.send('setPace', { pace: 18, locked: true });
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
