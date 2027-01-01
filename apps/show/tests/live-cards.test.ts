import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isFollowedCards, projectorMessage, replayJournal, supportedCards, type FollowedCards, type JournalEntry } from '@quina/protocol';
import { nextSavedCode, readResume, resumeCommand } from '../../../packages/rules/resume.ts';
import { SAMPLE_PLAN } from '../../../packages/ui/fixtures/plan.ts';
import { dataTest } from './support/data.ts';
import { setup, type Harness } from './support/harness.ts';

const deck = [1, 2, 3, 4, 5, 6, 8, 10].map((id) => ({
  id, type: id === 10 ? 'especial' : 'normal', lines: [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]],
}));
const songs = Array.from({ length: 15 }, (_, i) => ({ id: i + 1, title: 'Song', artist: 'Artist' }));
const options = { shuffled: false, cards: deck, songs, fixedQueue: songs.map((s) => s.id), settings: { autoAdvance: false } };
const entries = (h: Harness) => h.log.flatMap((e): JournalEntry[] => e.type === 'journal' ? [e.entry] : []);
const toggle = (h: Harness, on = true) => h.send('setLiveCards', { targetGame: h.show.gameId, on });
function observe(h: Harness, cards: number[], override: Partial<FollowedCards> = {}) {
  const effects = h.show.followCards({
    v: 1, type: 'cloud.followed', gameId: h.show.gameId, since: h.show.liveCards?.since ?? 1, edition: SAMPLE_PLAN.edition, cards, ...override,
  });
  h.log.push(...effects);
  return effects;
}
function doors() {
  const h = setup(options);
  h.setPlan(SAMPLE_PLAN);
  h.send('unlock');
  return h;
}

test('new games start detection once, scoped to the current Game, edition and activation', () => {
  const h = doors();
  assert.equal(h.show.liveCards?.enabled, true);
  assert.deepEqual(h.log.flatMap(e => e.type === 'journal' ? [e.entry.kind] : []), ['cards.set']);
  assert.ok(h.send('setLiveCards', { targetGame: 'past', on: true }).some((e) => e.type === 'reject'));
  h.show.rehearsal = true;
  assert.ok(toggle(h).some((e) => e.type === 'reject'));
  h.show.rehearsal = false;
  toggle(h);
  assert.equal(h.show.cardsInPlayText, '');
  assert.deepEqual(observe(h, [1], { edition: '99' }), []);
  assert.deepEqual(observe(h, [1], { gameId: 'stale' }), []);
  assert.deepEqual(observe(h, [1], { since: 0 }), []);
  assert.equal(isFollowedCards({ v: 1, type: 'cloud.followed', gameId: h.show.gameId, since: 1, edition: '26', cards: [1, '2'] }), false);
  observe(h, [1, 1, 9999, 3, 10]);
  assert.deepEqual(h.show.cardsInPlay, [1, 2, 3], 'a short gap, no unprinted numbers or isolated special card');
  assert.equal(h.show.snapshot().cards.validCount, 3, 'only normal cards count for the next normal round');
  assert.deepEqual(observe(h, [1, 3, 10, 9999]), []);
  assert.doesNotMatch(JSON.stringify(projectorMessage({ v: 1, ...h.show.snapshot() })), /liveCards|liveGame|excluded/);
  const since = h.show.liveCards!.since;
  toggle(h, false);
  assert.deepEqual(observe(h, [4]), []);
  toggle(h);
  assert.deepEqual(observe(h, [4], { since }), []);
  assert.deepEqual(h.show.cardsInPlay, [1, 2, 3]);
  assert.deepEqual(doors().show.liveCards?.seen, []);
});

test('pausing, reloading the plan, restoring an old game and rehearsal never implicitly start detection', () => {
  const h = doors();
  toggle(h, false);
  h.setPlan(null);
  h.setPlan(SAMPLE_PLAN);
  assert.equal(h.show.liveCards?.enabled, false);
  const resumed = setup({ ...options, restore: replayJournal(entries(h)) });
  resumed.setPlan(SAMPLE_PLAN);
  assert.equal(resumed.show.liveCards?.enabled, false);
  const legacy = setup({ ...options, restore: replayJournal([], 'legacy') });
  legacy.setPlan(SAMPLE_PLAN);
  assert.equal(legacy.show.liveCards, undefined);
  const rehearsal = setup(options);
  rehearsal.show.rehearsal = true;
  rehearsal.setPlan(SAMPLE_PLAN);
  assert.equal(rehearsal.show.liveCards, undefined);
  assert.deepEqual(observe(rehearsal, [1, 2]), []);
});

test('an empty new game can replace a cached edition, but observations and exclusions never cross editions', () => {
  const h = doors();
  const updated = { ...SAMPLE_PLAN, edition: '27' };
  const old = h.show.liveCards!.since;
  h.setPlan(updated);
  assert.equal(h.show.liveCards?.edition, '27');
  assert.equal(h.show.liveCards?.enabled, true);
  assert.deepEqual(observe(h, [1, 2], { since: old }), []);
  observe(h, [1], { edition: '27' });
  h.setPlan(SAMPLE_PLAN);
  assert.equal(h.show.snapshot().cards.liveEditionMismatch, true);
  assert.deepEqual(observe(h, [2]), []);
  assert.deepEqual(observe(h, [2], { edition: '27' }), []);
  assert.deepEqual(h.show.liveCards?.seen, [1]);
  h.setPlan(updated);
  assert.equal(h.show.snapshot().cards.liveEditionMismatch, undefined);
  const paused = doors();
  toggle(paused, false);
  paused.setPlan(updated);
  assert.equal(paused.show.liveCards?.enabled, false);
  const marked = doors();
  marked.send('removeCardsInPlay', { ranges: '6' });
  marked.setPlan(updated);
  assert.equal(marked.show.snapshot().cards.liveEditionMismatch, true);
});

test('two actual observations span at most four missing printed numbers of a single type', () => {
  const normal = () => 'normal';
  assert.deepEqual(supportedCards([105, 100, 105], [], normal), [100, 101, 102, 103, 104, 105]);
  assert.deepEqual(supportedCards([100, 106], [], normal), []);
  assert.deepEqual(supportedCards([100, 105], [102], normal), []);
  assert.deepEqual(supportedCards([100, 105], [], id => id === 102 ? undefined : 'normal'), []);
  assert.deepEqual(supportedCards([100, 105], [], id => id === 102 ? 'especial' : 'normal'), []);
  assert.deepEqual(supportedCards([100, 101], [], id => id === 101 ? 'especial' : 'normal'), []);
  assert.deepEqual(supportedCards([100, 103, 109], [], normal), [100, 101, 102, 103]);
});

test('a later neighbour fills a short gap across a restart and an actual follow replaces the inference', () => {
  const h = doors();
  observe(h, [1, 1, 8, 10, 9]);
  assert.deepEqual(h.show.cardsInPlay, []);
  assert.deepEqual(h.show.liveCards?.seen, [1, 8, 10]);
  assert.deepEqual(observe(h, [1, 1]), []);
  const r = setup({ ...options, restore: replayJournal(entries(h)) });
  r.setPlan(SAMPLE_PLAN);
  r.send('unlock');
  r.send('addCardsInPlay', { ranges: '2' });
  assert.deepEqual(r.show.cardsInPlay, [2], 'a manual-only number cannot support 1');
  observe(r, [6]);
  assert.deepEqual(r.show.cardsInPlay, [1, 2, 3, 4, 5, 6], '7 is not printed, 10 belongs to another type');
  assert.deepEqual(r.show.liveCards?.inferred, [3, 4, 5], 'the intervening manual card stays manual');
  observe(r, [2, 3]);
  assert.deepEqual(r.show.liveCards?.inferred, [4, 5]);
  r.send('removeCardsInPlay', { ranges: '4' });
  observe(r, [4]);
  assert.deepEqual(r.show.liveCards?.inferred, [5]);
  assert.deepEqual(r.show.cardsInPlay, [1, 2, 3, 5, 6]);
  assert.deepEqual(replayJournal([...entries(h), ...entries(r)]), r.show.record());
});

test('an excluded observation offers no support and losing a neighbour does not revoke a card', () => {
  const h = doors();
  h.send('removeCardsInPlay', { ranges: '4' });
  observe(h, [4, 1]);
  assert.deepEqual(h.show.cardsInPlay, []);
  h.send('addCardsInPlay', { ranges: '1' });
  assert.deepEqual(h.show.cardsInPlay, [1], 'paper overrides a pending observation');
  observe(h, [3]);
  h.send('removeCardsInPlay', { ranges: '1' });
  assert.deepEqual(h.show.cardsInPlay, [2, 3]);
  observe(h, [8]);
  assert.deepEqual(h.show.cardsInPlay, [2, 3]);
});

test('explicitly restoring a seen number also supports its pending neighbour', () => {
  const h = doors();
  h.send('removeCardsInPlay', { ranges: '4' });
  observe(h, [1, 4]);
  assert.deepEqual(h.show.cardsInPlay, []);
  h.send('addCardsInPlay', { ranges: '4' });
  assert.deepEqual(h.show.cardsInPlay, [1, 2, 3, 4]);
  assert.deepEqual(replayJournal(entries(h)), h.show.record());
});

test('older observations replay the admissions made by the original engine', () => {
  const h = doors();
  observe(h, [8]);
  const old = entries(h);
  for (const entry of old) if (entry.kind === 'cards.followed') delete entry.added;
  assert.equal(replayJournal(old).cardsInPlay, '8');
});

test('manual paper additions and exclusions survive late follows, reconnects and journal recovery', () => {
  const h = doors();
  h.send('addCardsInPlay', { ranges: '6' });
  toggle(h);
  observe(h, [1, 3]);
  h.send('removeCardsInPlay', { ranges: '2-3' }); // also exclude one that has not arrived yet
  observe(h, [1, 2, 3, 4]);
  assert.deepEqual(h.show.cardsInPlay, [1, 6], 'an intervening exclusion blocks the span');
  assert.deepEqual(h.show.liveCards?.seen, [1, 2, 3, 4]);
  assert.deepEqual(h.show.liveCards?.excluded, [2, 3]);
  assert.equal(h.show.snapshot().cards.lastRemove?.excluded, '2-3', 'Admin can explain exclusions outside the active list');
  assert.deepEqual(entries(h).flatMap((e) => e.kind === 'cards.followed' ? [e.cards] : []), [[1, 3], [2, 4]], 'each sighting saved only once');
  const restore = replayJournal(entries(h));
  assert.deepEqual(restore, h.show.record());
  const r = setup({ ...options, restore });
  r.setPlan(SAMPLE_PLAN);
  r.send('unlock');
  assert.deepEqual(observe(r, [1, 2, 3, 4]), []);
  r.send('addCardsInPlay', { ranges: '2' });
  assert.deepEqual(r.show.liveCards?.excluded, [3]);
  assert.deepEqual(r.show.cardsInPlay, [1, 2, 6]);
  r.send('setCardsInPlay', { ranges: '3' });
  observe(r, [1, 2, 3, 4, 6, 8]);
  assert.deepEqual(r.show.cardsInPlay, [3, 4], 'restored 3 supports 4, while 8 is isolated');
});

test('late additions refresh future wins without drawing again, awarding a card or preventing paper checks', () => {
  const h = doors();
  toggle(h);
  h.send('addCardsInPlay', { ranges: '10' });
  h.send('roundIntro');
  h.send('newRound');
  h.until(() => h.show.scene === 'play');
  const queue = [...h.show.queue];
  const draw = h.show.record().round;
  assert.equal(draw?.cardsAtShuffle, '10');
  assert.equal(h.show.future(), null);
  observe(h, [1, 3, 10]);
  assert.deepEqual(h.show.future()?.lineAt, 3);
  assert.deepEqual(h.show.queue, queue);
  assert.deepEqual(h.show.record().round, draw);
  assert.deepEqual(replayJournal(entries(h)).round, draw);
  assert.equal(h.show.claims.length, 0);
  h.send('claim', { cardId: 5, kind: 'line' });
  assert.equal(h.show.claims[0]?.cardId, 5, 'an unseen printed number can be checked');
  assert.deepEqual(h.show.claims[0]?.warnings, ['notSold']);
});

function reverseRound() {
  const special = (id: number, first: number) => ({
    id, type: 'especial', lines: [[first, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]],
  });
  const game = { ...options, cards: [special(1, 1), special(2, 1), special(3, 13), special(4, 14)], settings: { autoAdvance: true } };
  const h = setup(game);
  h.setPlan(SAMPLE_PLAN);
  h.send('unlock');
  toggle(h);
  observe(h, [1, 2]);
  h.send('roundIntro', { kind: 'desgraciat', number: 1 });
  h.send('newRound');
  h.until(() => h.show.scene === 'play');
  // Both would fall on this song, so D180 keeps both.
  land(h);
  return { h, game };
}

function land(h: Harness) {
  const before = h.show.position;
  h.send('next');
  h.until(() => h.show.position === before + 1 && h.show.status === 'playing');
}

dataTest('late phones join immediately without reinterpreting a Desgraciat save, including on restart and undo', () => {
  const { h, game } = reverseRound();
  assert.deepEqual(h.show.standing()?.cardIds, [1, 2]);
  observe(h, [3]);
  assert.deepEqual(h.show.liveCards?.seen, [1, 2, 3]);
  assert.deepEqual(h.show.standing()?.cardIds, [1, 2, 3]);
  assert.equal(h.show.autoAdvanceAllowed(), true);
  assert.equal(h.show.snapshot().cards.inPlay, '1-3');
  const restore = replayJournal(entries(h));
  assert.deepEqual(restore, h.show.record());
  const r = setup({ ...game, restore });
  assert.deepEqual(r.show.standing()?.cardIds, [1, 2, 3]);
  assert.deepEqual(r.show.future(), h.show.future());
  r.send('unlock');
  r.send('claim', { cardId: 1, kind: 'standing' });
  assert.equal(r.show.claims[0]?.outcome, 'complete');
  h.send('back');
  assert.equal(h.show.position, -1);
  land(h);
  assert.deepEqual(h.show.standing()?.cardIds, [3], 'after undo the repeat counts against the current field');
  assert.equal(h.show.autoAdvanceAllowed(), false);
  assert.deepEqual(replayJournal(entries(h)), h.show.record());
});

dataTest('a manual finale uses printed faces alone, even with no detected cards, a late phone or a restart', () => {
  const { h, game } = reverseRound();
  h.send('setCardsInPlay', { ranges: '' });
  assert.ok(h.send('finale', { cardIds: [1, 3] }).some(e => e.type === 'reject' && e.detail === 'already fallen: 1'));
  assert.ok(h.send('finale', { cardIds: [3, 3] }).some(e => e.type === 'reject'));
  assert.deepEqual(h.send('finale', { cardIds: [4, 3] }).filter(e => e.type === 'reject'), []);
  const finale = h.show.finaleInfo();
  const auto = h.show.timers.autoAt;
  assert.ok(auto != null);
  observe(h, [3, 4]);
  h.send('removeCardsInPlay', { ranges: '3' });
  assert.equal(h.show.timers.autoAt, auto);
  assert.equal(h.show.autoAdvanceAllowed(), true);
  assert.deepEqual(h.show.finaleInfo(), finale);
  assert.deepEqual(finale?.standing, [4, 3], 'manual order');
  assert.deepEqual(h.show.standing()?.cardIds, [3, 4]);
  assert.deepEqual(h.show.cardsInPlay, [4]);
  const restore = replayJournal(entries(h));
  assert.deepEqual(restore, h.show.record());
  const r = setup({ ...game, restore });
  assert.deepEqual(r.show.finaleInfo(), finale);
  assert.equal(r.show.autoAdvanceAllowed(), true);
  land(h); // song 2 would eliminate both
  assert.deepEqual(h.show.finaleInfo()?.standing, [4, 3]);
  h.send('finale', { cardIds: [3] });
  assert.equal(h.show.finaleInfo()?.winner?.cardId, 3);
  assert.equal(h.show.autoAdvanceAllowed(), false);
  h.send('finaleCue');
  assert.equal(h.show.winners[0]?.cardId, 3);
  assert.deepEqual(replayJournal(entries(h)), h.show.record());
  assert.equal(setup({ ...game, restore: replayJournal(entries(h)) }).show.finaleInfo()?.winner?.cardId, 3);
});

test('Plan B uses the actual draw at home and on a fresh spare after a late follow changes the tie check', () => {
  const shuffled = { ...options, fixedQueue: null };
  const h = setup(shuffled);
  h.setPlan(SAMPLE_PLAN);
  h.send('unlock');
  toggle(h);
  h.send('addCardsInPlay', { ranges: '1' });
  observe(h, [1]);
  h.send('roundIntro');
  h.send('newRound');
  h.until(() => h.show.scene === 'play');
  h.show.position = 0;
  const first = h.show.queue[0];
  h.show.landings = [{ songId: first, position: 0, atMs: h.env.nowMs(), T: h.env.now(), undone: false }];
  h.show.journal({ kind: 'song.landed', songId: first, position: 0, round: 1 });
  h.log.push(...h.show.flush());
  // The next layout is identical, so every draw would now tie. It was absent at the Shuffle.
  observe(h, [2]);
  const token = h.show.snapshot().resume!;
  const original = [...h.show.queue];
  const command = resumeCommand(readResume(token.text).point!);
  h.show.setScene('interval');
  h.log.push(...h.show.flush());
  assert.ok(h.send('resumeAt', { ...command, round: 2 }).some(e => e.type === 'reject'), 'never borrow the previous round’s field');
  assert.deepEqual(h.send('resumeAt', command).filter(e => e.type === 'reject'), []);
  assert.deepEqual(h.show.queue, original);
  assert.equal(h.show.cardsAtShuffle, '1');
  assert.equal(h.show.cardsInPlayText, '1-2');
  const saved = nextSavedCode(null, token)!;
  assert.equal(saved.split('|')[0], token.text, 'paper code unchanged');
  const pasted = resumeCommand(readResume(saved).point!);
  const fresh = () => setup(shuffled);
  const spare = fresh();
  spare.setPlan(SAMPLE_PLAN);
  observe(spare, [4, 5]);
  assert.deepEqual(spare.show.cardsInPlay, [4, 5]);
  const beforePaste = spare.show.liveCards!.since;
  assert.ok(spare.send('resumeAt', command).some(e => e.type === 'reject'), 'auto-detected cards cannot replace a paper list');
  assert.deepEqual(spare.send('resumeAt', pasted).filter(e => e.type === 'reject'), []);
  assert.equal(spare.show.liveCards?.enabled, true);
  assert.deepEqual(observe(spare, [4, 5, 6], { since: beforePaste }), []);
  spare.setPlan(SAMPLE_PLAN);
  assert.equal(spare.show.liveCards?.enabled, true);
  const edited = fresh();
  edited.setPlan(SAMPLE_PLAN);
  edited.send('unlock');
  edited.send('addCardsInPlay', { ranges: '6' });
  edited.send('removeCardsInPlay', { ranges: '4' });
  assert.deepEqual(edited.send('resumeAt', pasted).filter(e => e.type === 'reject'), []);
  assert.deepEqual(edited.show.cardsInPlay, [6]);
  assert.equal(edited.show.liveCards?.enabled, true);
  toggle(edited);
  observe(edited, [4, 5]);
  assert.deepEqual(edited.show.cardsInPlay, [6], 'manual exclusions survive deliberate restart');
  const latePlan = fresh();
  assert.deepEqual(latePlan.send('resumeAt', pasted).filter(e => e.type === 'reject'), []);
  latePlan.setPlan(SAMPLE_PLAN);
  assert.equal(latePlan.show.liveCards?.enabled, true, 'the saved decision survives a late plan');
  assert.deepEqual(spare.show.queue, original);
  assert.equal(spare.show.position, 0);
  assert.equal(spare.show.landings[0].songId, first);
  assert.equal(spare.show.cardsAtShuffle, '1');
  assert.equal(spare.show.cardsInPlayText, '1-2');
  assert.deepEqual(spare.show.liveCards?.seen, [1, 2], 'the spare does not carry its own pre-paste observations into the recovered round');
  const restored = replayJournal(entries(spare));
  assert.deepEqual(restored, spare.show.record());
  assert.equal(restored.round?.cardsAtShuffle, '1');
  observe(spare, [4]);
  assert.deepEqual(spare.show.cardsInPlay, [1, 2, 3, 4]);
  for (const bad of [{ shuffleSeed: 1 }, { position: 2 }, { side: 2 }, { round: 2 }, { shuffleAttempts: 1 }, { lastSongId: 999 }, { recovery: token.text + '|9999|1-2' }]) {
    const b = fresh();
    assert.ok(b.send('resumeAt', { ...pasted, ...bad }).some(e => e.type === 'reject'));
    assert.equal(b.show.cardsInPlayText, '', 'a refused attempt changes nothing');
    assert.deepEqual(b.show.queue, []);
  }
  const manual = fresh();
  assert.ok(manual.send('resumeAt', command).some(e => e.type === 'reject' && e.reason === 'noCardsInPlay'));
  manual.send('unlock');
  manual.send('addCardsInPlay', { ranges: '1' });
  assert.deepEqual(manual.send('resumeAt', command).filter(e => e.type === 'reject'), []);
  assert.deepEqual(manual.show.queue, original);
});

test('Plan B distinguishes an explicitly empty live list from a bare code on a fresh spare', () => {
  for (const original of ['', '1']) {
    const shuffled = { ...options, fixedQueue: null };
    const h = setup(shuffled);
    h.setPlan(SAMPLE_PLAN);
    h.send('unlock');
    toggle(h);
    if (original) h.send('addCardsInPlay', { ranges: original });
    h.send('roundIntro');
    h.send('newRound');
    h.until(() => h.show.scene === 'play');
    if (original) h.send('removeCardsInPlay', { ranges: original });
    const token = h.show.snapshot().resume!;
    const saved = nextSavedCode(null, token)!;
    assert.deepEqual(saved.split('|').slice(0, 3), [token.text, original, '']);
    const spare = setup(shuffled);
    spare.setPlan(SAMPLE_PLAN);
    const bare = resumeCommand(readResume(token.text).point!);
    assert.ok(spare.send('resumeAt', bare).some(e => e.type === 'reject' && e.reason === 'noCardsInPlay'));
    const pasted = resumeCommand(readResume(saved).point!);
    assert.ok(spare.send('resumeAt', { ...pasted, shuffleAttempts: 1 }).some(e => e.type === 'reject'));
    assert.equal(spare.show.journalSeq, 1, 'only the default detection setting');
    assert.deepEqual(spare.send('resumeAt', pasted).filter(e => e.type === 'reject'), []);
    assert.deepEqual(spare.show.queue, h.show.queue);
    assert.equal(spare.show.cardsAtShuffle, original);
    assert.equal(spare.show.cardsInPlayText, '');
    assert.deepEqual(replayJournal(entries(spare)), spare.show.record());
    const manual = setup({ ...shuffled, cardsInPlay: '6' });
    assert.deepEqual(manual.send('resumeAt', pasted).filter(e => e.type === 'reject'), []);
    assert.equal(manual.show.cardsInPlayText, '6');
  }
});

test('Plan B keeps the detection decision, exceptions and provenance even before a plan arrives', () => {
  for (const enabled of [false, true]) {
    const shuffled = { ...options, fixedQueue: null };
    const h = setup(shuffled);
    h.setPlan(SAMPLE_PLAN);
    h.send('unlock');
    h.send('roundIntro');
    h.send('newRound');
    h.until(() => h.show.scene === 'play');
    h.send('addCardsInPlay', { ranges: '6' });
    h.send('removeCardsInPlay', { ranges: '4' });
    observe(h, [1, 3, 8]);
    toggle(h, enabled);
    const saved = h.show.snapshot().resume!.recovery!;
    const cmd = resumeCommand(readResume(saved).point!);
    const spare = setup(shuffled);
    assert.deepEqual(spare.send('resumeAt', cmd).filter(e => e.type === 'reject'), []);
    spare.setPlan(SAMPLE_PLAN);
    assert.deepEqual(spare.show.liveCards, { edition: '26', since: 1, enabled, seen: [1, 3, 8], inferred: [2], excluded: [4] });
    assert.deepEqual(spare.show.cardsInPlay, [1, 2, 3, 6]);
    assert.deepEqual(spare.show.queue, h.show.queue);
    assert.deepEqual(replayJournal(entries(spare)), spare.show.record());
    assert.equal(spare.show.snapshot().resume?.recovery, saved);
    spare.send('unlock');
    if (!enabled) assert.deepEqual(observe(spare, [2, 4]), []);
    toggle(spare);
    observe(spare, [2, 4]);
    assert.deepEqual(spare.show.cardsInPlay, [1, 2, 3, 6]);
    assert.equal(spare.show.liveCards?.inferred, undefined);
    assert.deepEqual(replayJournal(entries(spare)), spare.show.record());
    const wrongEdition = setup(shuffled);
    wrongEdition.setPlan({ ...SAMPLE_PLAN, edition: '27' });
    assert.ok(wrongEdition.send('resumeAt', cmd).some(e => e.type === 'reject'));
    assert.equal(wrongEdition.show.journalSeq, 1);
    const legacy = setup(shuffled);
    legacy.setPlan(SAMPLE_PLAN);
    const previous = resumeCommand(readResume(saved.split('|').slice(0, 3).join('|')).point!);
    assert.deepEqual(legacy.send('resumeAt', previous).filter(e => e.type === 'reject'), []);
    assert.deepEqual(legacy.show.cardsInPlay, [1, 2, 3, 6]);
    assert.equal(legacy.show.liveCards?.enabled, true);
  }
});

dataTest('ordinary claims cannot open a Check or award a card during a manual finale', () => {
  const { h, game } = reverseRound();
  observe(h, [3, 4]);
  h.send('finale', { cardIds: [3, 4] });
  const before = h.show.record();
  for (const args of [{ cardId: 1, kind: 'standing' as const }, { cardId: 3 }, { cardIds: [3, 4] }]) {
    const effects = h.send('claim', args);
    h.checkAll();
    assert.equal(h.show.scene, 'play');
    assert.ok(effects.some(e => e.type === 'reject'));
    assert.deepEqual(h.show.record(), before);
  }
  const restored = setup({ ...game, restore: replayJournal(entries(h)) });
  restored.send('unlock');
  assert.ok(restored.send('claim', { cardId: 3 }).some(e => e.type === 'reject'), 'even when paused after restarting');
  h.send('finale', { cardIds: [4] });
  assert.ok(h.send('claim', { cardId: 3 }).some(e => e.type === 'reject'), 'the cue is still pending');
  h.send('finaleCue');
  assert.ok(h.send('claim', { cardId: 3 }).some(e => e.type === 'reject'), 'no late claim during the Celebration');
  assert.deepEqual(h.show.winners.map(w => w.cardId), [4]);
  assert.deepEqual(replayJournal(entries(h)), h.show.record());
  const other = reverseRound().h;
  other.send('finale', { cardIds: [1, 2] });
  other.send('finale');
  other.send('claim', { cardId: 1, kind: 'standing' });
  assert.equal(other.show.scene, 'check', 'an ordinary claim is possible after calling the finale off');
});
