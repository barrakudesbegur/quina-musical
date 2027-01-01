// The show flow (docs/protocol.md › Scenes): the scene rules, Claims and their presenter-paced Checks, the
// Celebration, the Interval, Pausa, and how they ride on the show state machine. Fake clock, real analysis data,
// real cards.
import { HAS_DATA, NO_CARD, dataTest as test } from './support/data.ts';
import assert from 'node:assert/strict';
import { COMMAND_NAMES, PROTOCOL_VERSION, SFX_NAMES, VOLUME_DEFAULTS, checkGamePlan, projectorMessage, projectorState, replayJournal, volumeDb, type CommandName, type EventOf, type JournalEntry, type ShowEvent, type ShowEventType, type ShowScene, type ShowState } from '@quina/protocol';
import { sceneAllows, type SceneContext } from '@quina/protocol';
import { FLOW, HOLD, INTERVAL, THROW } from '../engine/src/config.ts';
import { cardSongIds, type Card } from '../engine/src/game/cards.ts';
import type { Effect, EffectOf, EffectType, Env, FanfareMood, HoldMusicPick } from '../engine/src/show/show.ts';
import { bestHook } from '../engine/src/plan/hooks.ts';
import type { Hook } from '../engine/src/analysis.ts';
import { repeatSeam } from '../engine/src/plan/repeat.ts';
import { suspenseSteps } from '../engine/src/game/check.ts';
import { winningMusic } from '../engine/src/audio/celebration.ts';
import { FakeAudioBuffer, fakeDecodingContext } from './support/fake-audio.ts';
import { setup, songs, allCards, analyses, type Harness } from './support/harness.ts';
import { PublicProjector } from '../../player/feed/project.ts';
import { flowOf } from '../../../packages/ui/flow.ts';
import { checkPress } from '../../console/logic/check.ts';
import { EMPTY_LANDING_LOG, countedSongs, recordLandings } from '../../console/logic/future.ts';
import { nowLine } from '../../console/logic/now-line.ts';

const find = <T extends EffectType>(effects: readonly Effect[], type: T) => effects.find((e): e is EffectOf<T> => e.type === type);
const all = <T extends EffectType>(effects: readonly Effect[], type: T) => effects.filter((e): e is EffectOf<T> => e.type === type);
const rejected = (effects: readonly Effect[]) => effects.filter((e) => e.type === 'reject').map((e) => e.reason);
const isEventOf = <T extends ShowEventType>(event: ShowEvent, type: T): event is EventOf<T> => event.type === type;
const emitted = <T extends ShowEventType>(effects: readonly Effect[], type: T) =>
  effects.flatMap((e) => (e.type === 'emit' && isEventOf(e.message, type) ? [e.message] : []));
const journalOf = (effects: readonly Effect[]): JournalEntry[] => effects.flatMap((e) => (e.type === 'journal' ? [e.entry] : []));
const sfxNames = (effects: readonly Effect[]) => all(effects, 'sfx').map((e) => e.name);

/** A normal card whose 12 songs are all playable, and a Queue that completes its top row first, then the rest. */
const catalog = new Set(songs.map((s) => s.id));
const playable = (c: Card) => cardSongIds(c).flat().every((id) => catalog.has(id));
const card = allCards.find((c) => c.type === 'normal' && c.id <= 200 && playable(c)) ?? (HAS_DATA ? undefined : NO_CARD);
assert.ok(card, 'a card with every song playable');
const rows = cardSongIds(card);
const onCard = new Set(rows.flat());
const fillers = songs.map((s) => s.id).filter((id) => !onCard.has(id));
/** Line after 4 landings (index 3), Bingo after 14 (index 13). */
const QUEUE = [...rows[0], fillers[0], fillers[1], ...rows[1], ...rows[2], ...fillers.slice(2)];
/** Another normal card, with nothing complete after the first few songs of QUEUE. */
const loser = allCards.find((c) => c.type === 'normal' && c.id !== card.id && c.id <= 200 && cardSongIds(c).every((row) => row.some((id) => !QUEUE.slice(0, 14).includes(id)))) ?? (HAS_DATA ? undefined : NO_CARD);
assert.ok(loser);
const specialCard = allCards.find((c) => c.type === 'especial') ?? (HAS_DATA ? undefined : { ...NO_CARD, type: 'especial' });
assert.ok(specialCard);

/** Round 1 in play on QUEUE (its Shuffle run), or at the doors (`doors`: before round 1's intro, no Queue yet). */
function flow(seed = 3, { doors = false, env = {} }: { doors?: boolean; env?: Partial<Env> } = {}) {
  const h = setup({ seed, cards: allCards, cardsInPlay: '1-200', fixedQueue: QUEUE, settings: { autoAdvance: false }, shuffled: !doors, env });
  h.send('unlock');
  return h;
}

/** Land `count` songs, one after the other. */
function landSongs(h: Harness, count: number) {
  for (let i = 0; i < count; i++) {
    const position = h.show.position;
    h.send('next');
    h.until(() => h.show.position === position + 1 && h.show.status === 'playing');
  }
}


/** The show, read afresh (an earlier assert must not narrow what a later command changed). */
const live = (h: Harness) => h.show;

const lastClaimId = (h: Harness) => {
  const claim = h.show.claims.at(-1);
  assert.ok(claim);
  return claim.claimId;
};

test('a late or reconnected tablet gets every counted song, without asking for the future Queue', () => {
  const h = flow();
  landSongs(h, 3);
  const old = recordLandings(EMPTY_LANDING_LOG, h.show.snapshot());
  landSongs(h, 12);
  const snapshot = h.show.snapshot();
  assert.equal(snapshot.landings.length, 10, 'recent details stay bounded');
  assert.deepEqual(snapshot.countedSongIds, QUEUE.slice(0, 15));
  assert.ok(!('countedSongIds' in projectorState({ v: PROTOCOL_VERSION, ...snapshot })));
  const recovered = recordLandings(old, snapshot);
  for (const log of [recovered, recordLandings(EMPTY_LANDING_LOG, snapshot)]) {
    assert.deepEqual(countedSongs(log, snapshot), { ids: QUEUE.slice(0, 15), complete: true });
  }
  assert.equal(recordLandings(recovered, h.show.snapshot()), recovered, 'no change on repeated snapshots');

  h.send('back');
  const back = h.show.snapshot();
  assert.deepEqual(back.countedSongIds, QUEUE.slice(0, 14), 'the undone song is no longer counted');
  const rewound = recordLandings(recovered, back);
  assert.deepEqual(countedSongs(rewound, back), { ids: QUEUE.slice(0, 14), complete: true });
});

// ---------------------------------------------------------------------------------------- the scene rules
test('the scene rules: what each scene accepts (the agreed table; `before`, the doors, plays no song)', () => {
  // The rehearsal test tools too (TEST_COMMANDS, gated by the relay's --test and the page's relay.mode).
  const ANY: CommandName[] = ['unlock', 'getState', 'getJournal', 'getUpcoming', 'setPace', 'setGame', 'setAutoSound', 'setVolume', 'setLiveCards', 'setCardsInPlay', 'addCardsInPlay', 'removeCardsInPlay', 'sfx', 'overrideNextRecipe', 'panic', 'pause', 'endGame', 'winnerInfo', 'winnerAdd', 'winnerArchive', 'revealPrizes', 'twoLevelHold', 'padOpen', 'padPress', 'testReset', 'testJump', 'testPreview', 'setAnnounce'];
  const PLAY: CommandName[] = ['next', 'back', 'hold', 'suspense', 'confirmLine', 'toggleClaimPad'];
  const CHECK: CommandName[] = ['checkStart', 'checkNext', 'checkBack', 'checkAuto', 'checkReview', 'reviewEnd'];
  const cases: [string, Partial<SceneContext> & { scene: ShowScene }, CommandName[]][] = [
    // No Queue before the night's first Shuffle (R1-Q1): nothing that plays a song; the night starts with its intro (D304).
    // Parlem ducks the doors' music (Q13).
    ['before', { scene: 'before' }, ['hold', 'roundIntro', 'resumeAt', 'intervalSet', 'throw', 'soundTest']],
    // A round's intro plays its intro track, not a set (D129).
    ['roundStart, introduced', { scene: 'roundStart', introduced: true }, ['newRound']],
    // Enrere at an intro out of a Break goes back to it (F56).
    ['roundStart, introduced after a Break', { scene: 'roundStart', introduced: true, introAfterBreak: true }, ['newRound', 'back']],
    // Barreja only once a round is introduced (2.4): never twice, never from play.
    ['roundStart, shuffled', { scene: 'roundStart' }, ['next']],
    ['play', { scene: 'play' }, [...PLAY, 'claim', 'finale', 'finaleCue']],
    // The corn-seed storm in the night's last round too (D155).
    ['play, the last round', { scene: 'play', lastRound: true }, [...PLAY, 'claim', 'finale', 'finaleCue', 'storm']],
    // The Check's own Parlem through the whole Check (D368).
    ['check, the last round', { scene: 'check', lastRound: true }, ['back', 'hold', 'claim', ...CHECK, 'celebrationMusic', 'storm']],
    ['interval after the last round', { scene: 'interval', lastRound: true }, ['hold', 'roundIntro', 'resumeAt', 'intervalSkip', 'intervalBack', 'intervalSet', 'intervalEnd', 'throw']],
    ['check', { scene: 'check' }, ['back', 'hold', 'claim', ...CHECK, 'celebrationMusic']],
    // Parlem in every Celebration (D117).
    ['celebration (Line)', { scene: 'celebration', celebrating: 'line' }, ['next', 'hold', 'confirmLine', 'claim', 'celebrationMusic']],
    ['celebration (Bingo)', { scene: 'celebration', celebrating: 'bingo' }, ['hold', 'confirmLine', 'roundIntro', 'claim', 'celebrationMusic', 'interval']],
    // After the night's last round comes only the end of the night (whats-left 1.2): no Interval, no next round's intro.
    // The corn-seed storm in the last round's Celebrations too (D642): right after its last Bingo, as usual.
    ['celebration (Bingo), the last round', { scene: 'celebration', celebrating: 'bingo', lastRound: true }, ['hold', 'confirmLine', 'claim', 'celebrationMusic', 'storm']],
    ['celebration (Line), the last round', { scene: 'celebration', celebrating: 'line', lastRound: true }, ['next', 'hold', 'confirmLine', 'claim', 'celebrationMusic', 'storm']],
    // Parlem ducks the Break's music (F32).
    ['interval', { scene: 'interval' }, ['hold', 'roundIntro', 'resumeAt', 'intervalSkip', 'intervalBack', 'intervalSet', 'intervalEnd', 'throw']],
    // Parlem ducks the end's music too (Q13).
    ['after', { scene: 'after' }, ['hold', 'roundIntro', 'resumeAt', 'intervalSkip', 'intervalBack', 'intervalSet', 'storm']],
    ['roundStart with a set still on', { scene: 'roundStart', intervalMusic: true }, ['next', 'intervalSkip', 'intervalBack']],
    ['play with the breaks\' set still on', { scene: 'play', intervalMusic: true }, [...PLAY, 'claim', 'finale', 'finaleCue', 'intervalSkip', 'intervalBack']],
    // Pausa (D128): Next ends it with a transition; the Pausa set can be skipped, and go back a track.
    // In a round in play the pads' claim and finalists go through too: a pad's Aguanta brings Pausa back in a resumed
    // round's first Spin. In a Check or a Celebration the presenters end Pausa first.
    ['paused in play', { scene: 'play', paused: true }, ['next', 'intervalSkip', 'intervalBack', 'intervalSet', 'claim', 'finale', 'toggleClaimPad']],
    ['paused in a Celebration', { scene: 'celebration', celebrating: 'line', paused: true }, ['next', 'intervalSkip', 'intervalBack', 'intervalSet']],
    ['paused at a round\'s start', { scene: 'roundStart', paused: true }, ['next', 'intervalSkip', 'intervalBack', 'intervalSet']],
    ['paused in the Break', { scene: 'interval', paused: true }, ['intervalSkip', 'intervalBack', 'intervalSet']],
    ['paused in a Check', { scene: 'check', paused: true }, ['intervalSkip', 'intervalBack', 'intervalSet']],
  ];
  for (const [name, partial, extra] of cases) {
    const ctx: SceneContext = { celebrating: null, introduced: false, paused: false, ...partial };
    const allowed = COMMAND_NAMES.filter((cmd) => sceneAllows(cmd, ctx)).sort();
    // padHold (the drum roll, D203) anywhere but Pausa.
    assert.deepEqual(allowed, [...ANY, ...(ctx.paused ? [] : ['padHold' as const]), ...extra].sort(), name);
  }
});

test('a command in the wrong scene is rejected as wrongScene; a fresh Game is `before`, with no Queue until its Shuffle', () => {
  const h = setup({ seed: 3, cards: allCards, cardsInPlay: '1-200', fixedQueue: QUEUE, settings: { autoAdvance: false }, shuffled: false });
  h.send('unlock');
  assert.equal(h.show.scene, 'before');
  assert.deepEqual(h.show.queue, [], 'nothing knows round 1\'s order at the doors');
  assert.equal(h.show.snapshot().next, null);
  assert.equal(h.show.snapshot().resume, null, 'no resume code before a round is drawn');
  assert.deepEqual(journalOf(h.log).filter((e) => e.kind === 'round.started'), [], 'no round drawn at boot');
  assert.deepEqual(rejected(h.send('claim', { cardId: card.id })), ['wrongScene'], 'nothing to claim before the first song');
  assert.deepEqual(rejected(h.send('interval')), ['wrongScene']);
  assert.deepEqual(rejected(h.send('checkNext', { claimId: 'cl-1', step: 0 })), ['wrongScene']);
  // Nothing plays a song at the doors (D299, D304): Next, Enrere, Suspens, the Shuffle without an intro; Aguanta (its
  // release lands a song) has nothing to hold there, and Parlem only ducks the doors' music (Q13).
  for (const cmd of ['next', 'back', 'suspense', 'confirmLine', 'newRound'] as const) {
    assert.deepEqual(rejected(h.send(cmd)), ['wrongScene'], cmd);
  }
  assert.deepEqual(rejected(h.send('hold', { on: true, duck: false })), ['invalid'], 'no Aguanta at the doors');
  assert.equal(h.show.status, 'idle');
  assert.ok(!h.log.some((e) => e.type === 'startTransition'), 'no song started');
  // The night starts with round 1's intro; its Shuffle draws the Queue; the first Spin starts the round.
  h.send('roundIntro');
  assert.equal(h.show.scene, 'roundStart');
  assert.deepEqual(h.show.queue, [], 'no Queue at the intro either');
  assert.deepEqual(rejected(h.send('next')), ['wrongScene'], 'Next waits for the Shuffle');
  h.send('newRound');
  assert.deepEqual(h.show.queue, QUEUE);
  const shuffled = h.advance(FLOW.shuffleSec + 0.1);
  assert.equal(h.show.scene, 'play', 'the round is in play once the Shuffle has run');
  assert.deepEqual(emitted(shuffled, 'scene.changed').map((e) => [e.previous, e.scene]), [['roundStart', 'play']]);
  const out = h.send('next');
  assert.ok(find(out, 'startTransition'), 'Next after the Shuffle');
  assert.deepEqual(rejected(h.send('roundIntro')), ['wrongScene'], 'rounds are introduced between rounds');
  const detail = h.send('checkStart', { claimId: 'cl-1' }).find((e) => e.type === 'reject');
  assert.ok(detail?.type === 'reject' && detail.detail === 'scene play');
});

test("2.5: «Següent» names no song before a round's Shuffle (the doors, its intro) nor in a break; then its Queue's next", () => {
  const h = flow(3, { doors: true });
  const upcoming = () => emitted(h.send('getUpcoming'), 'upcoming')[0]?.songs.map((s) => s.songId);
  assert.equal(h.show.snapshot().next, null, 'the doors');
  assert.deepEqual(upcoming(), []);
  h.send('roundIntro');
  assert.equal(h.show.snapshot().next, null, "round 1's intro");
  h.send('newRound');
  assert.equal(h.show.snapshot().next?.songId, QUEUE[0], 'drawn at the Shuffle');
  h.advance(FLOW.shuffleSec + 0.1);
  landSongs(h, 14);
  assert.equal(h.show.snapshot().next?.songId, QUEUE[14]);
  assert.deepEqual(upcoming(), QUEUE.slice(14));
  h.send('claim', { cardId: card.id, kind: 'bingo' });
  h.checkAll();
  assert.equal(h.show.scene, 'celebration');
  assert.equal(h.show.snapshot().next, null, "the round's end is celebrated: its Queue's rest never comes");
  h.send('interval');
  assert.equal(h.show.snapshot().next, null, 'a break');
  assert.deepEqual(upcoming(), []);
  h.send('roundIntro');
  assert.equal(h.show.snapshot().next, null, "round 2's intro: its Queue comes at its Shuffle");
  h.send('newRound');
  assert.equal(h.show.snapshot().next?.songId, h.show.queue[0]);
});

test('suspense favours a rare earlier song and never hints at a miss', () => {
  const h = flow();
  landSongs(h, 14);
  h.send('claim', { cardId: card.id, kind: 'bingo' });
  const result = h.show.cardResult(h.show.claims[0]);
  const counts = new Map(QUEUE.map((id) => [id, 4]));
  counts.set(QUEUE[2], 2);
  counts.set(QUEUE[13], 1);
  assert.ok(suspenseSteps(result, 'bingo', QUEUE.slice(0, 14), counts).includes(2));
  const miss = { ...result, steps: [{ songId: QUEUE[0], landed: false }], revealUntil: 0 };
  assert.deepEqual(suspenseSteps(miss, 'bingo', QUEUE.slice(0, 14), counts), [0]);
});

test('the game journal restores both music choices, automatic Parlem and the remote assignment', () => {
  const h = flow();
  h.send('setGame', { lineMusic: 'victory', bingoMusic: 'lastReveal', checkTalkAuto: false, fxUp: SFX_NAMES[1], fxRight: ['horn', 'boom'] });
  const restored = setup({ seed: 98, cards: allCards, restore: replayJournal(journalOf(h.log)) });
  assert.equal(restored.show.preferredMusic('line'), 'victory');
  assert.equal(restored.show.preferredMusic('bingo'), 'lastReveal');
  assert.equal(restored.show.game.checkTalkAuto, false);
  assert.equal(restored.show.game.fxUp, SFX_NAMES[1]);
  assert.deepEqual(restored.show.game.fxRight, ['horn', 'boom']);
});

test('spoken checks return to Parlem between hooks and use Correcte once per reveal, with a clean fanfare on a fast Celebrate', () => {
  const h = flow();
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  assert.equal(h.show.checkParlem, true);
  const reveal = (step: number) => h.send('checkNext', { claimId: 'cl-1', step });
  const first = reveal(0);
  assert.equal(h.show.checkParlem, false);
  assert.deepEqual(sfxNames(first), [], 'a heartbeat gives no result before it resolves');
  const played = h.advance(4.5);
  assert.equal(h.show.checkParlem, true);
  assert.deepEqual(sfxNames(played), ['correct']);
  assert.equal(find(played, 'sfx')?.at, find(first, 'checkReveal')?.step.at);
  h.send('setGame', { checkTalkAuto: false });
  reveal(1);
  h.advance(4);
  assert.equal(h.show.checkParlem, false);
  h.send('setGame', { checkTalkAuto: true });
  reveal(2);
  reveal(3);
  assert.equal(h.show.check?.talkAt, null);
  const finish = reveal(4);
  assert.deepEqual(sfxNames(finish), [FLOW.celebration.fanfare]);
  h.advance(4);
  assert.equal(sfxNames(h.log).filter((n) => n === 'correct').length, 3);
});

test('Enrere at the start silently discards only this claim, and a duplicate undo cannot discard', () => {
  const h = flow();
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  const back = (step: number) => h.send('checkBack', { claimId: 'cl-1', step });
  h.send('checkNext', { claimId: 'cl-1', step: 0 });
  back(-1);
  assert.equal(h.show.check?.info.revealed.length, 1);
  back(0);
  back(0);
  assert.equal(h.show.claims[0].status, 'checking');
  const end = back(-1);
  assert.deepEqual(sfxNames(end), []);
  assert.equal(h.show.claims[0].status, 'discarded');
  assert.equal(h.show.scene, 'play');
  assert.equal(h.show.winners.length, 0);
});

test('celebration can use the last song spoken even when another landing completed the row', () => {
  const h = flow();
  [h.show.queue[0], h.show.queue[3]] = [h.show.queue[3], h.show.queue[0]];
  h.send('setGame', { lineMusic: 'lastReveal', bingoMusic: 'victory' });
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  h.pressToCue('cl-1');
  h.throughPlaque();
  const c = h.show.celebration;
  assert.equal(c?.winningSongId, rows[0][0]);
  assert.equal(c?.music, 'lastReveal');
  assert.equal(h.show.celebrationSongId(c), rows[0][3]);
  h.send('setGame', { lineMusic: 'winningSong' });
  assert.equal(h.show.celebrationSongId(h.show.celebration), rows[0][0]);
  assert.equal(h.show.preferredMusic('bingo'), 'victory');
});

test('a late follow cannot reopen a settled paper win or replay the landing', () => {
  const h = flow();
  h.show.setPlan(planOf(2));
  h.send('setCardsInPlay', { ranges: '' });
  h.send('setLiveCards', { targetGame: h.show.gameId, on: true });
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  h.checkAll();
  const winners = structuredClone(h.show.winners);
  assert.equal(winners[0]?.cardId, card.id, 'a valid paper Line needs no phone');
  const scene = h.show.scene;
  const effects = h.show.followCards({
    v: 1, type: 'cloud.followed', gameId: h.show.gameId, edition: '26', since: h.show.liveCards!.since, cards: [card.id],
  });
  assert.deepEqual(journalOf(effects).map((e) => e.kind), ['cards.followed']);
  assert.deepEqual(h.show.winners, winners);
  assert.equal(h.show.scene, scene);
  assert.equal(h.show.position, 3);
  assert.equal(h.show.round.lineConfirmed, true);
});

// ---------------------------------------------------------------------------------------- the whole flow
test('a whole round: Line claimed, revealed press by press, cued and celebrated; back to play; Bingo; Interval; the next round', () => {
  const h = flow();
  landSongs(h, 4);
  const winningSong = QUEUE[3];
  assert.equal(h.show.current?.songId, winningSong);

  // The Claim: Hold (reason claim), scene check, its Check on screen with nothing revealed (D107).
  const claimOut = h.send('claim', { cardId: card.id });
  assert.equal(h.show.scene, 'check');
  assert.equal(h.show.status, 'hold');
  assert.equal(h.show.hold?.reason, 'claim');
  const [opened] = emitted(claimOut, 'claim.opened');
  assert.deepEqual({ ...opened.claim, atMs: 0, markedCard: [] }, {
    claimId: 'cl-1', round: 1, cardId: card.id, kind: 'line', atMs: 0, position: 3, status: 'queued', outcome: 'complete', completeSince: 3, warnings: [],
    markedCard: [], revealUntil: 3, cueNext: false,
  });
  // The console sees the whole card marked from the claim on (D108): its top row landed.
  assert.deepEqual(opened.claim.markedCard.filter((s) => s.landed).map((s) => s.songId).sort(), [...rows[0]].sort());
  const [started] = emitted(claimOut, 'check.started');
  assert.deepEqual([started.check.outcome, started.check.row, started.check.total, started.check.revealed, started.check.cue, started.check.reviewing], ['complete', 0, 4, [], null, false]);
  assert.ok(!find(claimOut, 'checkReveal') && !find(claimOut, 'checkDuck'), 'nothing sounds before a press: the music stays at the claim\'s level');
  const claim = h.show.claims[0];
  assert.equal(claim.status, 'checking');

  // Each press reveals the next song of the row; the music goes far down from the first one.
  const first = h.send('checkNext', { claimId: 'cl-1', step: 0 });
  assert.deepEqual(find(first, 'checkDuck'), { type: 'checkDuck', on: true, fadeSec: FLOW.check.suspense.sinkSec }, 'a suspense takes it down gently');
  const reveal = find(first, 'checkReveal');
  assert.ok(reveal);
  assert.deepEqual([reveal.step.songId, reveal.step.sound, reveal.step.durationSec], [rows[0][0], 'snippet', FLOW.check.stepSec]);
  const second = h.show.check?.songs[1];
  assert.equal(reveal.nextSongId, second?.songId ?? null, "the next step's song (✓ or ✗), decoded meanwhile");
  const [revealed] = emitted(first, 'check.revealed');
  assert.equal(revealed.index, 0);
  assert.equal(revealed.step.atMs + revealed.step.durationMs, h.env.toEpochMs(reveal.step.at), 'the projector and the audio share the time');
  // Two consoles and the Wii pressing at once reveal once.
  assert.deepEqual(h.send('checkNext', { claimId: 'cl-1', step: 0 }).filter((e) => e.type === 'checkReveal' || e.type === 'reject'), []);
  h.answer();
  for (let k = 1; k < 4; k++) h.send('checkNext', { claimId: 'cl-1', step: k });
  assert.equal(h.show.check?.info.revealed.length, 4);
  assert.equal(h.show.claims[0].cueNext, true, 'every song revealed: the next press is the cue');
  assert.equal(h.show.scene, 'check', 'a pass waits for the presenters\' cue');

  // The cue: valid, a Winner, the Line confirmed, the Celebration with the Clear fanfare and the Winning song looped.
  const hookId = h.show.current?.hookId;
  const decided = h.send('checkNext', { claimId: 'cl-1', step: 4 });
  assert.deepEqual(emitted(decided, 'check.cue').map((e) => [e.claimId, e.cue, e.manual ?? false]), [['cl-1', 'pass', false]]);
  assert.deepEqual(emitted(decided, 'claim.decided').map((e) => [e.claimId, e.verdict]), [['cl-1', 'valid']]);
  assert.deepEqual(h.show.winners.map((w) => [w.claimId, w.kind, w.cardId, w.winningSongId, w.position, w.name]), [['cl-1', 'line', card.id, winningSong, 3, null]]);
  // The last card's plaque «Línia correcta!» first, as between two cards (whats-left 3.4), its song on; the cue is the
  // presenters' «Celebrem!», so the Celebration's fanfare sound on it, at once (F9).
  assert.deepEqual([h.show.scene, h.show.check?.info.cue], ['check', 'pass']);
  assert.deepEqual([sfxNames(decided), find(decided, 'cancelCheck')], [[FLOW.celebration.fanfare], undefined]);
  h.advance(FLOW.check.passPlaqueSec - 0.1);
  assert.equal(h.show.scene, 'check');
  decided.push(...h.advance(0.2));
  assert.equal(h.show.round.lineConfirmed, true);
  assert.equal(h.show.phaseModel.kind, 'bingo');
  assert.equal(h.show.scene, 'celebration');
  assert.equal(h.show.check, null);
  const [celebration] = emitted(decided, 'celebration.started');
  assert.deepEqual({ ...celebration.celebration, sinceMs: 0 }, { kind: 'line', round: 1, cardIds: [card.id], winningSongId: winningSong, lastRevealId: rows[0][3], sinceMs: 0, music: 'winningSong', parlem: false });
  assert.deepEqual(sfxNames(decided), [FLOW.celebration.fanfare], 'the Celebration does not sound them again');
  assert.ok(all(decided, 'sfx').every((e) => e.volume === 'winFx'), 'on the win\'s slider');
  const music = find(decided, 'celebrationMusic');
  assert.ok(music);
  assert.deepEqual([music.choice, music.songId, music.hookId], ['winningSong', winningSong, hookId], 'the hook it landed on');
  assert.equal(h.show.current, null);
  assert.equal(h.show.bed, 'winningSong');
  assert.ok(journalOf(decided).some((e) => e.kind === 'line.confirmed'));

  // A Winner's name and notes (PRIVATE), journaled.
  const noted = h.send('winnerInfo', { claimId: 'cl-1', name: ' Maria ', notes: 'Fila 3' });
  assert.deepEqual(journalOf(noted).map((e) => e.kind === 'winner.noted' && [e.name, e.notes]), [['Maria', 'Fila 3']]);
  const handoff = h.send('winnerInfo', { claimId: 'cl-1', delivered: true });
  const marked = h.show.winners[0].deliveredAtMs;
  assert.equal(marked, h.show.env.nowMs());
  assert.deepEqual(journalOf(handoff).map((e) => e.kind === 'winner.noted' && e.deliveredAtMs), [marked]);
  h.send('winnerInfo', { claimId: 'cl-1', delivered: true });
  assert.equal(h.show.winners[0].deliveredAtMs, marked);
  h.send('winnerInfo', { claimId: 'cl-1', delivered: false });
  assert.equal(h.show.winners[0].deliveredAtMs, null);
  assert.equal(h.show.winners[0].name, 'Maria');
  assert.deepEqual(rejected(h.send('winnerInfo', { claimId: 'cl-9', name: 'x' })), ['unknownClaim']);

  // Next: back to the round; the Celebration's music gives way to the build.
  const next = h.send('next');
  assert.equal(h.show.scene, 'play');
  assert.equal(h.show.celebration, null);
  assert.ok(find(next, 'startTransition')?.fromHoldMusic, 'the build comes out of the Celebration music');
  assert.equal(h.show.bed, null);
  h.until(() => h.show.status === 'playing');
  landSongs(h, 9);
  assert.equal(h.show.position, 13);

  // The Bingo: the default kind is now the Bingo; all 12 songs are revealed.
  const bingo = h.send('claim', { cardId: card.id });
  const [bingoCheck] = emitted(bingo, 'check.started');
  assert.deepEqual([bingoCheck.check.kind, bingoCheck.check.row, bingoCheck.check.total], ['bingo', null, 12]);
  assert.equal(h.show.claims[1].completeSince, 13);
  const won = h.pressCue('cl-2');
  assert.equal(h.show.scene, 'celebration');
  assert.equal(live(h).celebration?.kind, 'bingo');
  assert.equal(find(won, 'celebrationMusic')?.choice, 'victory');
  assert.deepEqual(rejected(h.send('next')), ['wrongScene'], 'the round is over');

  // Only the presenters can start the break.
  h.advance(60 - 1);
  assert.equal(h.show.scene, 'celebration');
  h.advance(1.1);
  assert.equal(h.show.scene, 'celebration');
  const later = h.send('interval');
  assert.equal(h.show.scene, 'interval');
  assert.equal(find(later, 'intervalMusic')?.set, 'breaks');
  assert.equal(h.show.interval?.nextRound, 2);
  assert.equal(h.show.interval?.guideEndMs, (h.show.interval?.sinceMs ?? 0) + FLOW.intervalGuideSec * 1000);

  // Rounds start by hand: the intro with its own track (D129), then the Shuffle under it, then play.
  const intro = h.send('roundIntro');
  assert.equal(h.show.scene, 'roundStart');
  assert.deepEqual(h.show.snapshot().intro && [h.show.snapshot().intro?.round, h.show.snapshot().intro?.kind], [2, 'normal']);
  assert.ok(find(intro, 'introMusic') && !find(intro, 'intervalMusic'), 'the intro track takes over');
  assert.equal(h.show.bed, 'intro');
  assert.deepEqual(rejected(h.send('next')), ['wrongScene'], 'no Queue before the Shuffle');
  const shuffle = h.send('newRound');
  assert.equal(h.show.round.number, 2);
  assert.ok(!find(shuffle, 'stopAll') && !find(shuffle, 'introMusic'), 'the intro track keeps playing under the Shuffle');
  assert.equal(emitted(shuffle, 'shuffle.scheduled')[0]?.round, 2);
  assert.deepEqual(h.show.claims, [], 'Claims belong to their round');
  assert.equal(h.show.winners.length, 2, 'Winners belong to the Game');
  assert.equal(h.show.snapshot().intro, null);
  h.send('next');
  h.advance(FLOW.shuffleSec + 0.1);
  assert.equal(h.show.scene, 'play');
  assert.ok(all(h.log, 'startTransition').at(-1)?.fromHoldMusic, 'the first song builds out of the intro track');

  // Every step of it is in the journal, which replays to the show's own record.
  assert.deepEqual(replayJournal(journalOf(h.log)), h.show.record());
  const scenes = journalOf(h.log).flatMap((e) => (e.kind === 'scene.changed' ? [e.scene] : []));
  // Round 1 from its Shuffle (the harness's), round 2 from its intro.
  assert.deepEqual(scenes, ['roundStart', 'play', 'check', 'celebration', 'play', 'check', 'celebration', 'interval', 'roundStart', 'play']);
});

test('an invalid Claim: its reveals stop at the first ✗, its cue is the fail moment, back to play in a Hold with the error Hold music', () => {
  const h = flow();
  landSongs(h, 3);
  h.send('claim', { cardId: loser.id });
  const [claim] = h.show.claims;
  assert.equal(claim.outcome, 'incomplete');
  const until = claim.revealUntil;
  assert.ok(until != null && until < 4);
  const out = h.pressCue(claim.claimId);
  assert.equal(emitted(out, 'check.revealed').length, until + 1, 'no reveal after the first ✗');
  const reveals = all(out, 'checkReveal');
  assert.equal(reveals.at(-1)?.step.sound, 'miss', 'the ✗: its song and buzzer after a heartbeat');
  assert.equal(reveals.at(-1)?.step.durationSec, FLOW.check.missSec);
  assert.ok(reveals.at(-2)?.step.suspense);
  assert.equal(reveals.at(-2)?.nextSongId, null, 'no prefetch beyond the last reveal');
  assert.ok(find(out, 'cancelCheck'), 'the cue cleans up the reveal before the fanfare');
  assert.deepEqual(emitted(out, 'check.cue').map((e) => e.cue), ['fail']);
  assert.deepEqual(sfxNames(out), ['buzzer', FLOW.failureFanfare]);
  const [buzzer, failure] = all(out, 'sfx');
  assert.equal(buzzer.volume, 'check');
  assert.equal(buzzer.at, reveals.at(-1)?.step.at, 'the red button sounds on the ✗, not the following cue');
  assert.equal(failure.volume, 'failFx');
  assert.equal(h.show.scene, 'check', 'its ✗ shows for a moment, as between two cards');
  assert.equal(h.show.check?.info.cue, 'fail');
  const back = h.advance(FLOW.check.nextCardSec + 0.1);
  assert.equal(h.show.scene, 'play');
  assert.equal(h.show.status, 'hold');
  assert.equal(h.show.hold?.reason, 'checkFailed');
  assert.equal(find(back, 'songToHoldMusic')?.mood, 'error', 'the ducked song washes out into the error Hold music');
  assert.equal(h.show.winners.length, 0);
  assert.deepEqual(journalOf(out).filter((e) => e.kind === 'claim.decided').map((e) => e.kind === 'claim.decided' && [e.verdict, e.winningSongId, e.position, e.manual ?? false]), [['invalid', null, 2, false]]);
  // Parlem off only ends Parlem (D347): the fail music plays on, nothing lands and nothing advances by itself.
  const position = h.show.position;
  const off = h.send('hold', { on: false });
  assert.ok(!find(off, 'startTransition') && !find(off, 'holdMusic') && !find(off, 'songToHoldMusic'));
  assert.equal(h.show.status, 'idle');
  assert.equal(h.show.hold, null);
  assert.ok(h.show.holdMusic && h.show.holdMusicMood === 'error', 'the fail music goes on');
  const wait = h.advance(20);
  assert.ok(!find(wait, 'startTransition'));
  assert.equal(h.show.position, position);
  // «Reprèn» (the console sends Next with no song, D347): the next song builds out of the fail music.
  const resume = h.send('next');
  assert.ok(find(resume, 'startTransition')?.fromHoldMusic);
  assert.equal(h.show.scene, 'play');
});

test("Q32: the round back from a failed Check is in Parlem from that moment: Parlem's corner time counts from 0:00 there, not from the claim; after a discard too", () => {
  const h = flow();
  landSongs(h, 3);
  h.send('claim', { cardId: loser.id });
  const claimedMs = h.show.snapshot().hold?.sinceMs ?? 0;
  h.advance(5);
  h.pressCue(h.show.claims[0].claimId);
  h.advance(FLOW.check.nextCardSec + 0.1);
  const back = h.show.snapshot();
  assert.deepEqual([back.scene, back.status, back.hold?.reason, back.hold?.ducked], ['play', 'hold', 'checkFailed', true]);
  const sinceMs = back.hold?.sinceMs ?? 0;
  assert.ok(sinceMs - claimedMs > 5000, `the Check's time isn't Parlem's: ${sinceMs - claimedMs} ms after the claim`);
  assert.ok(h.env.nowMs() - sinceMs <= 100, `it starts as the round comes back: ${h.env.nowMs() - sinceMs} ms ago`);

  // A discarded Review brings the round back in plain Parlem the same way.
  const d = flow();
  landSongs(d, 3);
  d.send('claim', { cardId: loser.id });
  const discardClaimMs = d.show.snapshot().hold?.sinceMs ?? 0;
  d.advance(5);
  d.send('checkReview', { claimId: 'cl-1' });
  d.send('reviewEnd', { claimId: 'cl-1', outcome: 'discard' });
  const plain = d.show.snapshot();
  assert.deepEqual([plain.scene, plain.hold?.reason], ['play', 'discarded']);
  assert.ok((plain.hold?.sinceMs ?? 0) - discardClaimMs >= 5000);
  assert.ok(d.env.nowMs() - (plain.hold?.sinceMs ?? 0) <= 100);
});

/** The fail fanfare's length as the runtime reads it from the loaded stinger (mkwii-mission-failure, 4.61 s). */
const FANFARE_SEC = 4.61;
const fanfareSec: Env['soundSec'] = (name) => (name === FLOW.failureFanfare ? FANFARE_SEC : null);

test('F72: the fail song comes in as the fail fanfare ends; the song under the Check washes out from the Hold, under the fanfare', () => {
  const h = flow(3, { env: { soundSec: fanfareSec } });
  landSongs(h, 3);
  h.send('claim', { cardId: loser.id });
  const cue = h.pressCue(h.show.claims[0].claimId);
  assert.deepEqual(sfxNames(cue), ['buzzer', FLOW.failureFanfare]);
  const cueAt = h.clock.t;
  const back = h.advance(FLOW.check.nextCardSec + 0.1);
  assert.equal(h.show.hold?.reason, 'checkFailed', 'the round is back in its Hold as before, its ✗ on screen for nextCardSec');
  const wash = find(back, 'songToHoldMusic');
  assert.ok(wash, 'the song washes out from now');
  assert.ok(Math.abs(wash.at - (cueAt + FANFARE_SEC)) < 1e-9, `the fail song comes in at the fanfare's end: ${(wash.at - cueAt).toFixed(3)} s after the cue`);
  // Without the stinger's length (not loaded), nothing to wait for: it comes in with the Hold.
  const plain = flow();
  landSongs(plain, 3);
  plain.send('claim', { cardId: loser.id });
  plain.pressCue(plain.show.claims[0].claimId);
  const at = find(plain.advance(FLOW.check.nextCardSec + 0.1), 'songToHoldMusic')?.at;
  assert.ok(at != null && Math.abs(at - plain.clock.t) < 0.1);
});

/** Normal cards with nothing complete after the first songs of QUEUE: each one's Claim fails. */
const losers = allCards.filter((c) => c.type === 'normal' && c.id !== card.id && c.id <= 200 && cardSongIds(c).every((row) => row.some((id) => !QUEUE.slice(0, 14).includes(id))));
const failStart = (effects: readonly Effect[]) => effects.find((e): e is EffectOf<'holdMusic' | 'songToHoldMusic'> => e.type === 'holdMusic' || e.type === 'songToHoldMusic');

/** A failed Claim of `loserCard`, its cue pressed: the cue's effects and when it was pressed. */
function failClaim(h: Harness, loserCard: Card): { cue: Effect[]; cueAt: number } {
  h.send('claim', { cardId: loserCard.id });
  const claim = h.show.claims.at(-1);
  assert.ok(claim);
  const cue = h.pressCue(claim.claimId);
  assert.deepEqual(sfxNames(cue), ['buzzer', FLOW.failureFanfare]);
  return { cue, cueAt: h.clock.t };
}

test('F72: every failed Check picks a fail song again after its fanfare; a fail song under the Check goes under the fanfare at its cue', () => {
  const h = flow(3, { env: { soundSec: fanfareSec } });
  landSongs(h, 3);
  assert.ok(losers.length >= 3);
  const starts: EffectOf<'holdMusic' | 'songToHoldMusic'>[] = [];
  for (const [k, loserCard] of losers.slice(0, 3).entries()) {
    const { cue, cueAt } = failClaim(h, loserCard);
    const back = h.advance(FLOW.check.nextCardSec + 0.1);
    assert.equal(h.show.hold?.reason, 'checkFailed', `fail ${k + 1}: back in the Hold`);
    // The first: the round's song washes out from the Hold (D366). The next two: the fail song of the fail before goes
    // on the cue, under the fanfare, as the revealed song does; the Hold picks none.
    const start = k === 0 ? failStart(back) : failStart(cue);
    assert.ok(start, `fail ${k + 1}: a fail song is picked`);
    if (k > 0) assert.equal(failStart(back), undefined, `fail ${k + 1}: the Hold picks no other`);
    assert.equal(start.mood, 'error');
    assert.ok(Math.abs(start.at - (cueAt + FANFARE_SEC)) < 1e-9, `fail ${k + 1}: in at the fanfare's end`);
    starts.push(start);
    assert.ok(h.show.holdMusic && h.show.current == null);
    h.advance(10); // the fail song plays on: no «Reprèn» before the next Claim
  }
  // The user's three fails at 3:06 am heard one Mario Kart track under three fanfares.
  assert.deepEqual(starts.map((e) => e.type), ['songToHoldMusic', 'holdMusic', 'holdMusic']);
  assert.ok(starts.slice(1).every((e) => e.type === 'holdMusic' && e.switch && e.levelDb === HOLD.holdMusicLevelDb && e.fadeSec === HOLD.holdMusicFadeInSec && e.outSec === FLOW.check.endFadeSec));
});

test('F72: with «Fanfàrria de fallada» off nothing waits for the muted fanfare: the fail song comes in with the Hold, or on the cue over a fail song before', () => {
  const h = flow(3, { env: { soundSec: fanfareSec } });
  landSongs(h, 3);
  h.send('setAutoSound', { key: 'failFanfare', on: false });
  assert.equal(h.show.game.autoSounds.failFanfare, false);
  // The first, over the round's song: it washes into a fail song as the Hold starts (as before F72), not at cue + 4.61 s.
  const first = failClaim(h, losers[0]);
  assert.equal(failStart(first.cue), undefined);
  const back = h.advance(FLOW.check.nextCardSec + 0.1);
  const wash = find(back, 'songToHoldMusic');
  assert.ok(wash && Math.abs(wash.at - (first.cueAt + FLOW.check.nextCardSec)) < 0.1, `with the Hold: ${wash ? (wash.at - first.cueAt).toFixed(3) : '-'} s after the cue`);
  h.advance(10);
  // The second, over the first one's fail song: the new pick crosses it on the cue, with no silence for the fanfare.
  const second = failClaim(h, losers[1]);
  const pick = failStart(second.cue);
  assert.ok(pick?.type === 'holdMusic' && pick.switch && pick.outSec === FLOW.check.endFadeSec);
  assert.ok(Math.abs(pick.at - second.cueAt) < 1e-9, `on the cue: ${(pick.at - second.cueAt).toFixed(3)} s after it`);
  assert.equal(failStart(h.advance(FLOW.check.nextCardSec + 0.1)), undefined, 'the Hold picks no other');
  // Back on, the next fail waits for the fanfare again.
  h.advance(10);
  h.send('setAutoSound', { key: 'failFanfare', on: true });
  const third = failClaim(h, losers[2]);
  const again = failStart(third.cue);
  assert.ok(again && Math.abs(again.at - (third.cueAt + FANFARE_SEC)) < 1e-9);
});

// (A cue can't come in Pausa: the Check's presses are refused then, and auto waits.)
test('F72: Pausa in the ✗ moment: the fail Hold waits for its end, and nothing starts a fail song or stops Pausa\'s music meanwhile', () => {
  const music = (effects: readonly Effect[]) => effects.filter((e) => e.type === 'holdMusic' || e.type === 'songToHoldMusic');
  // The first fail, over the round's song: the song is saved with Pausa, and washes out into a pick after it.
  const h = flow(3, { env: { soundSec: fanfareSec } });
  landSongs(h, 3);
  failClaim(h, losers[0]);
  h.send('pause', { on: true });
  const during = h.advance(FLOW.check.nextCardSec + 3);
  assert.deepEqual(music(during), [], 'no fail song over Pausa');
  assert.ok(h.show.pause && h.show.scene === 'check', "Pausa over the ✗, which waits as a pass's plaque does");
  const off = h.send('pause', { on: false });
  assert.ok(find(off, 'resumePlayback'));
  const after = h.advance(0.1);
  assert.equal(h.show.hold?.reason, 'checkFailed', 'the fail Hold follows Pausa');
  assert.ok(Math.abs((find(after, 'songToHoldMusic')?.at ?? -1) - h.clock.t) < 0.1, 'the fail song comes in then (its fanfare is over)');
  // The second, over the fail song of the first: picked on the cue, before Pausa, so Pausa saves the pick (it hasn't come
  // in yet) and resumes it, and its Hold picks none.
  h.advance(10);
  const { cue } = failClaim(h, losers[1]);
  assert.equal(failStart(cue)?.type, 'holdMusic');
  h.send('pause', { on: true });
  assert.deepEqual(music(h.advance(FLOW.check.nextCardSec + 3)), [], 'no other pick over Pausa (it stopped its music: the probe of 889f7dbb)');
  h.send('pause', { on: false });
  assert.deepEqual(music(h.advance(0.1)), [], 'the pick Pausa saved comes back');
  assert.equal(h.show.hold?.reason, 'checkFailed');
});

// ---------------------------------------------------------------- F77: a fail song or victory track with its own fanfare
/** The runtime's picks (Env.holdPick), each mood's in turn, and the moods asked, in order. */
function picker(picks: Partial<Record<FanfareMood, HoldMusicPick[]>>) {
  const asked: FanfareMood[] = [];
  const holdPick: NonNullable<Env['holdPick']> = (mood) => {
    asked.push(mood);
    return picks[mood]?.shift() ?? null;
  };
  return { asked, holdPick };
}
const OWN_FAIL: HoldMusicPick = { track: 'own-fail', fanfare: false };
const PLAIN_FAIL: HoldMusicPick = { track: 'windows-error-remix', fanfare: true };
const OWN_VICTORY: HoldMusicPick = { track: 'mkwii-grand-prix-1st-place', fanfare: false };
const PLAIN_VICTORY: HoldMusicPick = { track: 'plain-victory', fanfare: true };
const near = (a: number | undefined, b: number) => a != null && Math.abs(a - b) < 1e-9;

test('F77: a fail song with its own fanfare is picked on the cue and comes in then, in the Failure fanfare\'s place; the Hold picks none', () => {
  const { asked, holdPick } = picker({ error: [OWN_FAIL] });
  const h = flow(3, { env: { soundSec: fanfareSec, holdPick } });
  landSongs(h, 3);
  h.send('claim', { cardId: loser.id });
  const cue = h.pressToCue(lastClaimId(h));
  const cueAt = h.clock.t;
  assert.equal(h.show.check?.info.cue, 'fail');
  assert.deepEqual(asked, ['error'], 'picked on the cue, to decide the fanfare');
  assert.deepEqual(sfxNames(cue), ['buzzer'], 'no Failure fanfare');
  // The new fail track comes up at once while the old round deck stays down.
  assert.deepEqual(all(cue, 'checkDuck').at(-1), { type: 'checkDuck', on: false, fadeSec: FLOW.ownFanfareSec, keepRoundDown: true });
  const wash = find(cue, 'songToHoldMusic');
  assert.ok(wash, "the round's song washes out into it");
  assert.deepEqual([wash.track, wash.inSec, wash.fadeSec, wash.mood], [OWN_FAIL.track, FLOW.ownFanfareSec, 3, 'error']);
  assert.ok(near(wash.at, cueAt), `on the cue: ${(wash.at - cueAt).toFixed(3)} s after it`);
  assert.ok(h.show.holdMusic && h.show.current == null);
  // Its ✗ shows for the usual moment, and the round's Hold then picks nothing more.
  const back = h.advance(FLOW.check.nextCardSec + 0.1);
  assert.equal(h.show.hold?.reason, 'checkFailed');
  assert.equal(failStart(back), undefined, 'the Hold picks none');
  assert.deepEqual(asked, ['error']);
});

test('F77: the Check names the fail song with its own fanfare from its cue, at its level; one of an earlier fail under the next Check, far down from its first reveal', () => {
  const { holdPick } = picker({ error: [OWN_FAIL, PLAIN_FAIL] });
  const h = flow(3, { env: { soundSec: fanfareSec, holdPick } });
  landSongs(h, 3);
  h.send('claim', { cardId: losers[0].id });
  const id = lastClaimId(h);
  h.send('checkNext', { claimId: id, step: 0 });
  assert.equal(h.show.snapshot().check?.music, undefined, "the round's song under the Check: no Hold music to name");
  h.pressToCue(id);
  // On the cue: the fail song with its own fanfare, at its level (the Check's duck lifted), named as the runtime starts it.
  assert.deepEqual(h.show.snapshot().check?.music, { mood: 'error', track: null, low: false }, 'started, not named yet');
  const label = { title: 'Grand Prix - Low Place', artist: 'Ryu Nagamatsu & Asuka Ohta', cover: '/holdcovers/mkwii-grand-prix-low-place.jpg' };
  assert.deepEqual(all(h.show.holdTrack('error', label), 'emit').map((e) => e.message.type), ['state'], 'a state names it at once');
  assert.deepEqual(h.show.snapshot().check?.music, { mood: 'error', track: label, low: false });
  h.advance(FLOW.check.nextCardSec + 0.1);
  assert.equal(h.show.hold?.reason, 'checkFailed');
  // The next Claim's Check over it: at its level until the first reveal, far down from then to the cue; a fail cue lifts
  // the duck again (the Failure fanfare plays: this pick has none of its own).
  h.send('claim', { cardId: losers[1].id });
  const next = lastClaimId(h);
  assert.deepEqual(h.show.snapshot().check?.music, { mood: 'error', track: label, low: false }, 'nothing revealed yet');
  h.send('checkNext', { claimId: next, step: 0 });
  assert.deepEqual(h.show.snapshot().check?.music, { mood: 'error', track: label, low: true }, 'from the first reveal');
  h.pressToCue(next);
  assert.deepEqual(h.show.snapshot().check?.music, { mood: 'error', track: null, low: false }, 'the next pick, after the fanfare, not named yet');
});

test("F77: the round's Hold names the fail song the room hears, once the runtime says it is heard; none in Pausa, none once a song lands", () => {
  const { holdPick } = picker({ error: [OWN_FAIL, PLAIN_FAIL] });
  const h = flow(3, { env: { soundSec: fanfareSec, holdPick } });
  landSongs(h, 3);
  assert.equal(h.show.snapshot().holdMusicTrack, null, 'a song plays');
  h.send('claim', { cardId: losers[0].id });
  h.pressToCue(lastClaimId(h));
  const label = { title: 'Grand Prix - Low Place', artist: 'Ryu Nagamatsu & Asuka Ohta', cover: '/holdcovers/mkwii-grand-prix-low-place.jpg' };
  assert.equal(h.show.snapshot().holdMusicTrack, null, 'not heard yet: unnamed');
  h.show.holdTrack('error', label);
  assert.deepEqual(h.show.snapshot().holdMusicTrack, label, 'with the Check already (as its `music`)');
  h.advance(FLOW.check.nextCardSec + 0.1);
  const held = h.show.snapshot();
  assert.deepEqual([held.scene, held.hold?.reason, held.check, held.holdMusicTrack], ['play', 'checkFailed', null, label], "the round's Hold names it");
  // Pausa plays its own set: nothing named; back from it, named again.
  h.send('pause', { on: true });
  assert.equal(h.show.snapshot().holdMusicTrack, null, 'in Pausa');
  h.send('pause', { on: false });
  assert.deepEqual(h.show.snapshot().holdMusicTrack, label);
  // The next fail's pick (after its fanfare) is unnamed until it is heard; the next landing ends the Hold music.
  h.advance(10);
  failClaim(h, losers[1]);
  assert.equal(h.show.snapshot().holdMusicTrack, null, 'another pick, not heard yet');
  h.advance(FLOW.check.nextCardSec + 0.1);
  h.send('next');
  h.until(() => h.show.status === 'playing' && !h.show.holdMusic);
  assert.equal(h.show.snapshot().holdMusicTrack, null, 'a song landed');
});

test('F77: a late Claim\'s Check over a Celebration on the victory track names that track, at its level until the first reveal and far down from it', () => {
  const { holdPick } = picker({ celebration: [PLAIN_VICTORY] });
  const h = flow(3, { env: { holdPick } });
  landSongs(h, 3);
  h.show.flush();
  h.show.celebrationChoice = 'victory';
  h.show.celebrate('line', null);
  h.advance(FLOW.celebration.musicDelaySec + 0.1);
  const label = { title: 'Grand Prix - 1st Place', artist: 'Ryu Nagamatsu & Asuka Ohta', cover: '/holdcovers/mkwii-grand-prix-1st-place.jpg' };
  h.show.holdTrack('celebration', label);
  assert.deepEqual(h.show.snapshot().celebration?.track, label);
  h.send('claim', { cardId: losers[0].id });
  const id = lastClaimId(h);
  const before = h.show.snapshot();
  assert.deepEqual([before.scene, before.celebration, before.current, before.check?.music], ['check', null, null, { mood: 'celebration', track: label, low: false }]);
  h.send('checkNext', { claimId: id, step: 0 });
  assert.deepEqual(h.show.snapshot().check?.music, { mood: 'celebration', track: label, low: true }, 'from the first reveal');
  h.pressToCue(id);
  assert.deepEqual(h.show.snapshot().check?.music, { mood: 'celebration', track: label, low: false }, 'the fail cue brings it back up');
  h.advance(FLOW.check.nextCardSec + 0.1);
  assert.deepEqual([h.show.scene, h.show.snapshot().celebration?.track], ['celebration', label], 'the Celebration comes back, its track named');
});

test('F77: the cue picks every fail song: one that plays after the fanfare comes in at its end, named; one with its own crosses the fail song before on the cue', () => {
  const { asked, holdPick } = picker({ error: [PLAIN_FAIL, OWN_FAIL, PLAIN_FAIL] });
  const h = flow(3, { env: { soundSec: fanfareSec, holdPick } });
  landSongs(h, 3);
  // The first, over the round's song: the Failure fanfare, and the Hold starts the cue's pick at the fanfare's end.
  const first = failClaim(h, losers[0]);
  assert.deepEqual(asked, ['error'], 'picked on the cue, before the Hold');
  const wash = find(h.advance(FLOW.check.nextCardSec + 0.1), 'songToHoldMusic');
  assert.ok(wash && wash.track === PLAIN_FAIL.track && near(wash.at, first.cueAt + FANFARE_SEC) && wash.inSec == null, 'the pick, after the fanfare');
  assert.deepEqual(asked, ['error'], 'the Hold asks for no other');
  h.advance(10);
  // The second, over the first one's fail song: its own fanfare, so no Failure fanfare and the pick on the cue, what
  // played going at once.
  h.send('claim', { cardId: losers[1].id });
  const cue = h.pressToCue(lastClaimId(h));
  const cueAt = h.clock.t;
  assert.deepEqual(sfxNames(cue), ['buzzer']);
  const pick = failStart(cue);
  assert.ok(pick?.type === 'holdMusic', 'a fail song before plays: Hold music crosses it');
  assert.deepEqual([pick.track, pick.fadeSec, pick.outSec, pick.switch], [OWN_FAIL.track, FLOW.ownFanfareSec, FLOW.ownFanfareSec, true]);
  assert.ok(near(pick.at, cueAt));
  assert.equal(failStart(h.advance(FLOW.check.nextCardSec + 0.1)), undefined, 'the Hold picks none');
  h.advance(10);
  // The third: one without, over the fail song with its own: the fanfare again, the pick at its end.
  const third = failClaim(h, losers[2]);
  const again = failStart(third.cue);
  assert.ok(again?.type === 'holdMusic' && again.track === PLAIN_FAIL.track && near(again.at, third.cueAt + FANFARE_SEC) && again.outSec === FLOW.check.endFadeSec);
  assert.deepEqual(asked, ['error', 'error', 'error']);
});

test('F77: a fail cue that leads to no fail song (another card next) plays the Failure fanfare and picks nothing', () => {
  const { asked, holdPick } = picker({ error: [OWN_FAIL] });
  const h = flow(3, { env: { soundSec: fanfareSec, holdPick } });
  landSongs(h, 3);
  h.send('claim', { cardIds: [losers[0].id, losers[1].id] });
  assert.equal(h.show.claims.length, 2, 'one claim of two cards: two Checks in a row');
  const cue = h.pressToCue(h.show.check?.info.claimId ?? '');
  assert.equal(h.show.check?.info.cue, 'fail');
  assert.deepEqual(sfxNames(cue), ['buzzer', FLOW.failureFanfare], 'another card is checked next: no fail song yet');
  assert.deepEqual(asked, []);
});

test('F77: with «Fanfàrria de fallada» off nothing takes the muted fanfare\'s place: a fail song with its own comes in with the Hold, as any', () => {
  const { holdPick } = picker({ error: [OWN_FAIL] });
  const h = flow(3, { env: { soundSec: fanfareSec, holdPick } });
  landSongs(h, 3);
  h.send('setAutoSound', { key: 'failFanfare', on: false });
  const { cue, cueAt } = failClaim(h, losers[0]);
  assert.equal(failStart(cue), undefined);
  const wash = find(h.advance(FLOW.check.nextCardSec + 0.1), 'songToHoldMusic');
  assert.ok(wash && wash.track === OWN_FAIL.track && wash.inSec == null && Math.abs(wash.at - (cueAt + FLOW.check.nextCardSec)) < 0.1, 'with the Hold, named');
});

test('F77: a Line\'s Celebration on a victory track with its own fanfare: the track starts on «Celebrem!» in the Clear fanfare\'s and impact\'s place, and the Celebration keeps it', () => {
  const { asked, holdPick } = picker({ celebration: [OWN_VICTORY] });
  const h = flow(3, { env: { holdPick } });
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  // The presenters pick the victory track for the Line (the Mario Kart one, which has its own fanfare).
  h.send('celebrationMusic', { choice: 'victory' });
  const cue = h.pressToCue('cl-1');
  const cueAt = h.clock.t;
  assert.deepEqual([h.show.scene, h.show.check?.info.cue], ['check', 'pass'], 'its plaque first');
  assert.deepEqual(asked, ['celebration'], 'picked on the cue');
  assert.deepEqual(sfxNames(cue), ['correct', 'correct', 'correct'], 'no Clear fanfare, no impact');
  // Only the incoming track comes back up (the revealed song gives way), and it starts on the beat
  // the fanfare would have, at its level.
  assert.deepEqual(all(cue, 'checkDuck').at(-1), { type: 'checkDuck', on: false, fadeSec: FLOW.ownFanfareSec, keepRoundDown: true });
  const music = find(cue, 'celebrationMusic');
  assert.ok(music);
  assert.deepEqual([music.choice, music.track, music.fadeSec, music.levelDb], ['victory', OWN_VICTORY.track, FLOW.ownFanfareSec, FLOW.celebration.victoryDb]);
  assert.ok(near(music.at, cueAt + FLOW.celebration.fanfareLeadSec), "on the fanfare's beat");
  assert.equal(h.show.bed, 'victory');
  // The plaque's state says the victory track plays (at its level: the consoles don't call it far down), with no
  // Celebration and no song yet; the runtime names it as it starts (F23), on the plaque already.
  const plaque = h.show.snapshot();
  assert.deepEqual([plaque.celebration, plaque.current, plaque.check?.cue, plaque.check?.music], [null, null, 'pass', { mood: 'celebration', track: null, low: false }], 'started, not named yet');
  const label = { title: 'Grand Prix - 1st Place', artist: 'Ryu Nagamatsu & Asuka Ohta', cover: '/holdcovers/mkwii-grand-prix-1st-place.jpg' };
  const named = h.show.holdTrack('celebration', label);
  assert.deepEqual(all(named, 'emit').map((e) => e.message.type), ['state'], 'a state names it at once');
  assert.deepEqual(h.show.snapshot().check?.music, { mood: 'celebration', track: label, low: false });
  const celebration = h.throughPlaque();
  assert.equal(h.show.scene, 'celebration');
  assert.equal(h.show.celebration?.music, 'victory');
  assert.equal(find(celebration, 'celebrationMusic'), undefined, 'no second start: it plays on');
  assert.deepEqual(sfxNames(celebration), []);
  assert.deepEqual(h.show.snapshot().celebration?.track, label);
  assert.deepEqual(asked, ['celebration']);
});

test('F77: a victory track that plays after the fanfare is the one the cue picked; with «Fanfàrria de victòria» off one with its own comes in as before', () => {
  const plain = picker({ celebration: [PLAIN_VICTORY] });
  const h = flow(3, { env: { holdPick: plain.holdPick } });
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  h.send('celebrationMusic', { choice: 'victory' });
  const cue = h.pressToCue('cl-1');
  assert.deepEqual(sfxNames(cue), ['correct', 'correct', 'correct', FLOW.celebration.fanfare]);
  assert.equal(find(cue, 'celebrationMusic'), undefined);
  assert.equal(h.show.snapshot().check?.music, undefined, 'its plaque: the revealed song plays on, the round\'s song far down');
  const plaqueEnd = h.clock.t + FLOW.check.passPlaqueSec;
  const music = find(h.throughPlaque(), 'celebrationMusic');
  assert.ok(music && music.track === PLAIN_VICTORY.track && music.fadeSec === FLOW.celebration.musicFadeSec, 'the pick, under the fanfare');
  assert.ok(Math.abs(music.at - (plaqueEnd + FLOW.celebration.musicDelaySec)) < 0.05);
  assert.deepEqual(plain.asked, ['celebration'], 'the Celebration asks for no other');
  // The win's fanfares off (D237): the Clear fanfare's muted place stays, and the track comes in as before.
  const own = picker({ celebration: [OWN_VICTORY] });
  const off = flow(3, { env: { holdPick: own.holdPick } });
  landSongs(off, 4);
  off.send('setAutoSound', { key: 'winFanfare', on: false });
  off.send('claim', { cardId: card.id });
  off.send('celebrationMusic', { choice: 'victory' });
  const offCue = off.pressToCue('cl-1');
  assert.deepEqual(sfxNames(offCue), ['correct', 'correct', 'correct', FLOW.celebration.fanfare], 'muted by the graph');
  assert.equal(find(offCue, 'celebrationMusic'), undefined);
  const offMusic = find(off.throughPlaque(), 'celebrationMusic');
  assert.ok(offMusic && offMusic.track === OWN_VICTORY.track && offMusic.fadeSec === FLOW.celebration.musicFadeSec);
});

test('F77: a Celebration that starts without a plaque opens with its victory track\'s own fanfare too; one over a victory track already playing keeps it, with the Clear fanfare', () => {
  const { asked, holdPick } = picker({ celebration: [OWN_VICTORY] });
  const h = flow(3, { env: { holdPick } });
  landSongs(h, 2);
  h.show.flush();
  // A Line's Celebration on the victory track that starts at once (as the finale's cue or a win by hand from a Review
  // start theirs).
  h.show.celebrationChoice = 'victory';
  h.show.celebrate('line', null);
  const out = h.show.flush();
  assert.deepEqual(sfxNames(out), []);
  const music = all(out, 'celebrationMusic');
  assert.equal(music.length, 1, 'one start, on the opening');
  assert.deepEqual([music[0].track, music[0].fadeSec], [OWN_VICTORY.track, FLOW.ownFanfareSec]);
  assert.ok(near(music[0].at, h.clock.t + FLOW.celebration.fanfareLeadSec));
  assert.deepEqual(asked, ['celebration']);
  // A Bingo's Celebration over it, on the victory track too: the track plays on (no own fanfare heard), so the Clear
  // fanfare.
  h.show.celebrate('bingo', h.show.celebration);
  const over = h.show.flush();
  assert.deepEqual(sfxNames(over), [FLOW.celebration.fanfare]);
  assert.equal(find(over, 'celebrationMusic')?.choice, 'victory');
});

test("D345: Back of the round's first landing puts back the intro the first Spin built out of; Back twice steps back a song each time", () => {
  const h = flow(3, { doors: true });
  h.send('roundIntro');
  h.send('newRound');
  h.advance(FLOW.shuffleSec + 0.1);
  h.send('next');
  h.until(() => h.show.position === 0 && h.show.status === 'playing');
  const first = h.send('back');
  assert.ok(find(first, 'rewind'));
  const intro = find(first, 'introMusic');
  assert.ok(intro && Math.abs(intro.at - (h.clock.t + HOLD.rewindSec * 0.5)) < 1e-9, "the intro comes back fading in under the rewind's end");
  assert.equal(find(first, 'holdMusic'), undefined, 'no Hold music, no fail music');
  assert.equal(h.show.bed, 'intro');
  assert.equal(h.show.position, -1);
  // Three landings, then Back twice: each Back plays the song before.
  landSongs(h, 3);
  const [a, b] = h.show.queue;
  const one = h.send('back');
  assert.equal(find(one, 'replaySong')?.songId, b);
  assert.equal(h.show.current?.songId, b);
  h.advance(3);
  const two = h.send('back');
  assert.ok(find(two, 'rewind'), 'the replayed song rewinds out in turn');
  assert.equal(find(two, 'replaySong')?.songId, a);
  assert.equal(h.show.position, 0);
  assert.equal(h.show.hold?.reason, 'back');
  assert.ok(!h.log.slice(-40).some((e) => e.type === 'holdMusic' && e.mood === 'error'));
});

test('D345: Back over the fail music plays the previous song out of it; a previous song not decoded comes back once it is', () => {
  const h = flow();
  landSongs(h, 3);
  h.send('claim', { cardId: loser.id });
  h.pressCue(h.show.claims[0].claimId);
  h.advance(FLOW.check.nextCardSec + 0.1);
  assert.ok(h.show.holdMusic && h.show.hold?.reason === 'checkFailed', 'the fail songs');
  const back = h.send('back');
  const replay = find(back, 'replaySong');
  assert.ok(replay && replay.fromMusic, 'out of the Hold music');
  assert.equal(h.show.holdMusic, false);
  // Not decoded: nothing else starts meanwhile (no Hold music, no Pausa); it comes back once decoded.
  let ready = true;
  const h2 = setup({ seed: 3, cards: allCards, cardsInPlay: '1-200', fixedQueue: QUEUE, settings: { autoAdvance: false }, decoded: (id) => ready || id !== QUEUE[1] });
  h2.send('unlock');
  landSongs(h2, 3);
  ready = false; // as after a restarted page: the song before isn't decoded
  const wait = h2.send('back');
  assert.equal(find(wait, 'replaySong'), undefined);
  assert.ok(!find(wait, 'holdMusic') && !find(wait, 'pausaMusic'));
  ready = true;
  const later = h2.show.decoded(QUEUE[1]);
  assert.equal(find(later, 'replaySong')?.songId, QUEUE[1]);
  assert.equal(h2.show.current?.songId, QUEUE[1]);
});

test('the Check decides: the cue makes a pass valid and a fail invalid; only a Review decides against the card, marked manual', () => {
  const h = flow();
  landSongs(h, 2);
  // Nothing complete yet: the cue fails it.
  h.send('claim', { cardId: card.id });
  h.pressCue(lastClaimId(h));
  assert.equal(h.show.claims.at(-1)?.status, 'invalid');
  assert.equal(h.show.winners.length, 0);
  // A card of another type: nothing to reveal, the first press is its fail cue.
  h.send('claim', { cardId: specialCard.id });
  const wrong = lastClaimId(h);
  assert.deepEqual([h.show.check?.info.total, h.show.claims.at(-1)?.cueNext, h.show.claims.at(-1)?.outcome], [0, true, 'wrongType']);
  assert.deepEqual(emitted(h.send('checkNext', { claimId: wrong, step: 0 }), 'check.cue').map((e) => e.cue), ['fail']);
  // A number that isn't printed is refused privately (D126): no Claim, nothing journaled, the whole claim.
  const seq = h.show.journalSeq;
  assert.deepEqual(rejected(h.send('claim', { cardId: 9999 })), ['unknownCard']);
  const refused = h.send('claim', { cardIds: [card.id, 9999, 1204] }).find((e) => e.type === 'reject');
  assert.ok(refused?.type === 'reject' && refused.reason === 'unknownCard' && refused.detail === '9999,1204', 'the unknown numbers, for the claim pad');
  assert.equal(h.show.claims.length, 2);
  assert.equal(h.show.journalSeq, seq);
  // Complete after 4 landings, but lost by hand from a Review: the PRIVATE warning says it would have passed.
  h.advance(FLOW.check.nextCardSec + 0.1);
  landSongs(h, 2);
  h.send('claim', { cardId: card.id });
  const id = lastClaimId(h);
  const review = h.send('checkReview', { claimId: id });
  assert.deepEqual(journalOf(review).map((e) => e.kind), ['claim.reviewing']);
  assert.deepEqual(emitted(review, 'check.reviewing').map((e) => e.claimId), [id]);
  assert.equal(h.show.check?.info.reviewing, true, 'the projector shows "Revisió manual" (D123)');
  assert.equal(h.show.claims.at(-1)?.status, 'reviewing');
  assert.deepEqual(h.send('checkNext', { claimId: id, step: 0 }).filter((e) => e.type === 'checkReveal'), [], 'presses wait during a review');
  assert.deepEqual(rejected(h.send('endGame')), ['claimOpen'], 'the round waits for the Review');
  const lost = h.send('reviewEnd', { claimId: id, outcome: 'lose' });
  assert.deepEqual(emitted(lost, 'check.cue').map((e) => [e.cue, e.manual]), [['fail', true]]);
  const entry = journalOf(lost).find((e) => e.kind === 'claim.decided');
  assert.ok(entry?.kind === 'claim.decided' && entry.verdict === 'invalid' && entry.manual === true);
  assert.ok(h.show.claims.at(-1)?.warnings.includes('wouldPass'));
  // And one that doesn't pass, won by hand: the plan B (D121).
  h.send('claim', { cardId: loser.id });
  const plan = lastClaimId(h);
  h.send('checkReview', { claimId: plan });
  const forced = h.send('reviewEnd', { claimId: plan, outcome: 'win' });
  assert.deepEqual(emitted(forced, 'check.cue').map((e) => [e.cue, e.manual]), [['pass', true]]);
  assert.ok(h.show.claims.at(-1)?.warnings.includes('notPassing'));
  assert.equal(h.show.scene, 'celebration');
  assert.deepEqual(h.show.winners.map((w) => w.cardId), [loser.id]);
  assert.deepEqual(replayJournal(journalOf(h.log)), h.show.record());
});

test('several cards in one claim: each in turn, the next on screen by itself after a cue, its first reveal waiting for a press', () => {
  const h = flow();
  landSongs(h, 2);
  const out = h.send('claim', { cardIds: [specialCard.id, loser.id] });
  const [first] = emitted(out, 'check.started');
  assert.deepEqual([first.check.claimId, first.check.outcome, first.check.cardType, first.check.total], ['cl-1', 'wrongType', 'especial', 0], 'the card\'s printed type is its first step');
  assert.equal(h.show.claims[1].status, 'queued');
  const cue = h.send('checkNext', { claimId: 'cl-1', step: 0 });
  assert.deepEqual(emitted(cue, 'check.cue').map((e) => e.cue), ['fail']);
  assert.deepEqual(sfxNames(cue), [FLOW.failureFanfare]);
  assert.equal(h.show.scene, 'check');
  assert.equal(h.show.check?.info.claimId, 'cl-1', 'its cue shows for a moment');
  h.advance(FLOW.check.nextCardSec + 0.1);
  assert.equal(h.show.check?.info.claimId, 'cl-2');
  assert.deepEqual(h.show.check?.info.revealed, []);
  // Auto on doesn't make the first reveal of a card that came on screen by itself (D117).
  h.send('checkAuto', { on: true });
  h.send('checkAuto', { on: false });
  h.pressCue('cl-2');
  h.advance(FLOW.check.nextCardSec + 0.1);
  assert.equal(h.show.scene, 'play');
  assert.equal(h.show.hold?.reason, 'checkFailed');
  assert.deepEqual(rejected(h.send('claim', { cardId: 1, kind: 'line' })), [], 'claims go on');
  assert.deepEqual(rejected(h.send('checkReview', { claimId: 'cl-1' })), ['unknownClaim'], 'already decided');
});

test('claims during a Spin: cancelled like Hold; too close to its landing, the Check comes right after it', () => {
  const h = flow();
  landSongs(h, 1);
  h.send('next');
  const t = h.show.transition;
  assert.ok(t && t.T - h.clock.t > 1);
  const out = h.send('claim', { cardId: card.id });
  assert.deepEqual(emitted(out, 'transition.cancelled').map((e) => e.reason), ['hold']);
  assert.equal(h.show.hold?.reason, 'claim');
  assert.equal(h.show.position, 0);
  assert.equal(h.show.scene, 'check');
  assert.ok(h.show.check, 'its Check starts at once');

  const k = flow(5);
  landSongs(k, 1);
  k.send('next');
  const t2 = k.show.transition;
  assert.ok(t2);
  k.advance(t2.T - k.clock.t - 0.1);
  const late = k.send('claim', { cardId: card.id });
  assert.ok(!find(late, 'cancelTransition'), 'too close: it lands');
  assert.equal(k.show.scene, 'check');
  assert.equal(k.show.check, null, 'the Check waits for the landing');
  k.advance(0.2);
  assert.equal(k.show.position, 1);
  assert.equal(k.show.status, 'hold');
  assert.equal(k.show.hold?.reason, 'claim');
  assert.deepEqual(live(k).claims[0].markedCard.filter((s) => s.landed).map((s) => s.songId).sort(), rows[0].slice(0, 2).sort(), 'with the song that just landed');

  // A Suspense too.
  const s = flow(7);
  landSongs(s, 1);
  s.send('suspense');
  assert.ok(s.show.suspense);
  const held = s.send('claim', { cardId: card.id });
  assert.deepEqual(emitted(held, 'transition.cancelled').map((e) => e.reason), ['hold']);
  assert.equal(s.show.suspense, null);
  assert.equal(s.show.scene, 'check');
});

test('several Claims: queued in order, re-ordered by checkStart, sharing the prize; a late invalid one keeps the Celebration', () => {
  const h = flow();
  landSongs(h, 4);
  // Another card in play with the same top row completes on the same landing.
  const twin = allCards.find((c) => c.type === 'normal' && c.id !== card.id && c.id <= 200 && cardSongIds(c).some((row) => row.every((id) => QUEUE.slice(0, 4).includes(id))));
  h.send('claim', { cardIds: [card.id, loser.id, ...(twin ? [twin.id] : [])] });
  assert.deepEqual(h.show.claims.map((c) => c.status), twin ? ['checking', 'queued', 'queued'] : ['checking', 'queued']);
  h.send('checkNext', { claimId: 'cl-1', step: 0 });
  // Check the loser first: the interrupted Check goes back to the queue, its reveals undone.
  h.send('checkStart', { claimId: 'cl-2' });
  assert.deepEqual(h.show.claims.slice(0, 2).map((c) => c.status), ['queued', 'checking'], 'the interrupted Check goes back to the queue');
  assert.ok(find(h.log, 'cancelCheck'));
  h.pressCue('cl-2');
  assert.equal(h.show.claims[1].status, 'invalid');
  h.advance(FLOW.check.nextCardSec + 0.1);
  assert.equal(h.show.check?.info.claimId, 'cl-1', 'the next queued Claim comes on screen by itself');
  assert.deepEqual(h.show.check?.info.revealed, [], 'from the start');
  const pass = h.pressCue('cl-1');
  if (twin) {
    // A pass that isn't the last card: its plaque, no fanfare (D110); every Claim is decided before the round moves on.
    assert.deepEqual(sfxNames(pass), []);
    assert.equal(h.show.scene, 'check');
    h.advance(FLOW.check.nextCardSec + 0.1);
    h.pressCue('cl-3');
    assert.deepEqual(h.show.celebration?.cardIds, [card.id, twin.id], 'claims on the same landing share the prize');
  }
  assert.equal(h.show.scene, 'celebration');
  const before = h.show.celebration;
  // A late Claim during the Celebration that is not valid: the Celebration comes back, music untouched.
  const late = h.send('claim', { cardId: loser.id + 1 });
  assert.equal(h.show.scene, 'check');
  assert.equal(h.show.celebration, null);
  assert.ok(!find(late, 'celebrationMusic'));
  const out = [...h.pressCue(lastClaimId(h)), ...h.advance(FLOW.check.nextCardSec + 0.1)];
  assert.equal(h.show.scene, 'celebration');
  assert.deepEqual(live(h).celebration?.cardIds, before?.cardIds);
  assert.ok(!find(out, 'celebrationMusic') && !find(out, 'holdMusic'));
});

test("between two cards the music comes back up to the Claim's level for the next one's wait, never under a Failure fanfare", () => {
  const h = flow(3, { env: { soundSec: fanfareSec } });
  landSongs(h, 4);
  h.send('claim', { cardIds: [loser.id, card.id, loser.id + 1, loser.id + 2] });
  assert.ok(!find(h.log, 'checkDuck'), 'the first card: the music is there from the claim on');
  const cueAt = h.clock.t;
  const wait = FLOW.check.nextCardSec + 0.1;
  h.pressCue('cl-1');
  assert.equal(h.show.check?.info.cue, 'fail');
  const up = find(h.advance(wait), 'checkDuck');
  assert.equal(h.show.check?.info.claimId, 'cl-2');
  assert.deepEqual([up?.on, up?.keepRoundDown], [false, undefined], 'nothing revealed yet: the music is up');
  assert.ok(up?.at != null && up.at >= cueAt + FANFARE_SEC, `not before the fanfare's end (D660): ${up?.at}`);
  // A pass that isn't the last card has no fanfare: up as the next card comes on screen.
  h.pressCue('cl-2');
  const afterPass = find(h.advance(wait), 'checkDuck');
  assert.ok(afterPass?.on === false && afterPass.at != null && afterPass.at <= h.clock.t);
  // A card discarded after an earlier pass.
  h.send('checkNext', { claimId: 'cl-3', step: 0 });
  h.send('checkReview', { claimId: 'cl-3' });
  const discarded = [...h.send('reviewEnd', { claimId: 'cl-3', outcome: 'discard' }), ...h.advance(0.1)];
  assert.equal(h.show.check?.info.claimId, 'cl-4');
  assert.equal(all(discarded, 'checkDuck').at(-1)?.on, false);
});

test('the last card fails after an earlier one passed: the shared Celebration waits for one more press (celebrationNext)', () => {
  const h = flow();
  landSongs(h, 4);
  h.send('claim', { cardIds: [card.id, loser.id] });
  assert.ok(find(h.pressCue('cl-1'), 'cancelCheck')?.keepRoundDown);
  assert.ok(find(h.advance(FLOW.check.nextCardSec + 0.1), 'cancelCheck')?.keepRoundDown, "the card's end leaves the round deck down");
  const fail = h.pressCue('cl-2');
  assert.ok(find(fail, 'cancelCheck')?.keepRoundDown, 'the last failure leaves the deck down for the shared win');
  assert.deepEqual(emitted(fail, 'check.cue').map((e) => e.cue), ['fail']);
  assert.equal(h.show.scene, 'check');
  const cn = h.show.celebrationNext;
  assert.deepEqual(cn, { claimId: 'cl-2', step: (h.show.check?.info.revealed.length ?? 0) + 1 });
  assert.deepEqual(h.show.snapshot().celebrationNext, cn);
  assert.ok(cn);
  h.advance(5);
  assert.equal(h.show.scene, 'check', 'never by itself');
  h.send('checkNext', { claimId: 'cl-2', step: cn.step - 1 });
  assert.equal(h.show.scene, 'check', 'only its own press');
  const go = h.send('checkNext', cn);
  assert.equal(h.show.scene, 'celebration');
  assert.deepEqual(sfxNames(go), [FLOW.celebration.fanfare]);
  assert.deepEqual(h.show.celebration?.cardIds, [card.id]);
});

test('the songs still to come (D162, D170): only when the tablet asks, in the Queue\'s order, never in the state', () => {
  const h = flow();
  landSongs(h, 3);
  const [answer] = emitted(h.send('getUpcoming'), 'upcoming');
  assert.ok(answer);
  assert.deepEqual([answer.round, answer.position], [1, 2]);
  assert.deepEqual(answer.songs.map((s) => s.songId), QUEUE.slice(3), 'the Queue after the last landing');
  assert.ok(answer.songs.every((s) => typeof s.title === 'string'));
  assert.ok(!JSON.stringify(h.show.snapshot()).includes(JSON.stringify(QUEUE.slice(3, 8))), 'the order is not in the state');
});

test('the Check\'s own Parlem (D368): through the whole Check it ducks the revealed song, never lands, the round\'s Hold untouched', () => {
  const h = flow();
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  assert.equal(h.show.snapshot().checkParlem, true, 'opening a Check makes room for the speaker');
  h.send('checkNext', { claimId: 'cl-1', step: 0 });
  const on = h.send('hold', { on: true, duck: true });
  assert.deepEqual(rejected(on), []);
  assert.ok((find(on, 'checkTalk')?.db ?? 0) < 0, 'the revealed song ducks under the voices');
  assert.ok(!find(on, 'duck'), "the round's music under the Check stays as it is");
  assert.deepEqual([h.show.snapshot().checkParlem, h.show.scene, h.show.status, h.show.hold?.reason], [true, 'check', 'hold', 'claim']);
  const position = h.show.position;
  h.advance(30);
  assert.equal(h.show.position, position, 'nothing lands while they talk');
  assert.deepEqual(rejected(h.send('hold', { on: true, duck: false })), ['invalid'], 'no Aguanta in a Check');
  const off = h.send('hold', { on: false });
  assert.equal(find(off, 'checkTalk')?.db, 0, 'Parlem off: the revealed song comes back up');
  assert.deepEqual(rejected(h.send('hold', { on: false })), ['notHolding']);
  // A toggle (no `on`) and a review: Parlem works there too.
  h.send('hold', {});
  assert.equal(h.show.snapshot().checkParlem, true);
  h.send('checkReview', { claimId: 'cl-1' });
  h.send('hold', {});
  assert.equal(h.show.snapshot().checkParlem, false, 'under review as well');
});

test('«Destapa», «Seguides» and the cue end the Check\'s Parlem; Parlem turns «Seguides» off; a claim in Parlem starts in it (D368)', () => {
  const h = flow();
  landSongs(h, 4);
  h.send('hold', { on: true, duck: true }); // Parlem on the play screen, as the claim comes in
  h.send('claim', { cardId: card.id });
  assert.equal(h.show.snapshot().checkParlem, true, 'the Check starts in Parlem');
  const reveal = h.send('checkNext', { claimId: 'cl-1', step: 0 });
  assert.equal(find(reveal, 'checkTalk')?.db, 0, '«Destapa» ends it: the revealed song plays out');
  assert.equal(h.show.snapshot().checkParlem, false);
  // «Seguides» on, then Parlem: the reveals in a row stop.
  h.send('checkAuto', { on: true });
  assert.equal(h.show.checkAutoOn, true);
  h.send('hold', { on: true, duck: true });
  assert.deepEqual([h.show.checkAutoOn, h.show.check?.info.auto, h.show.snapshot().checkParlem], [false, false, true]);
  // «Seguides» on again ends Parlem (it reveals, as «Destapa» does).
  h.send('checkAuto', { on: true });
  assert.equal(h.show.snapshot().checkParlem, false);
  h.send('checkAuto', { on: false });
  // Up to the cue, Parlem while they talk, then the cue ends it.
  h.until(() => h.show.check?.info.revealed.length === h.show.check?.info.revealed.length);
  for (let i = 0; i < 12 && !h.show.claims[0].cueNext; i++) {
    h.send('checkNext', { claimId: 'cl-1', step: h.show.check!.info.revealed.length });
    h.hearAnswer();
  }
  assert.ok(h.show.claims[0].cueNext, 'at the cue');
  h.send('hold', { on: true, duck: true });
  assert.equal(h.show.snapshot().checkParlem, true, 'Parlem at the cue while they talk');
  const cue = h.send('checkNext', { claimId: 'cl-1', step: h.show.check!.info.revealed.length });
  assert.equal(find(cue, 'checkTalk')?.db, 0, '«Celebrem!» ends it');
  assert.equal(h.show.snapshot().checkParlem, false);
  h.until(() => h.show.scene === 'celebration');
  assert.equal(h.show.snapshot().checkParlem, false, 'false outside a Check');
});

test('Pausa in a Check: the revealed song saved and resumed, «Tornem de seguida», then the Check\'s Parlem back on (D368, D128)', () => {
  const h = flow();
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  h.send('checkNext', { claimId: 'cl-1', step: 0 });
  h.advance(1);
  const paused = h.send('pause', { on: true });
  assert.ok(find(paused, 'pausePlayback'), 'the revealed song saved with the rest of the playback (D314)');
  assert.equal(find(paused, 'pauseOverlay')?.on, true, '«Tornem de seguida»');
  assert.deepEqual(rejected(h.send('checkNext', { claimId: 'cl-1', step: 1 })), ['wrongScene'], 'the reveals wait');
  const back = h.send('pause', { on: false });
  assert.equal(find(back, 'resumePlayback')?.discard, false, 'it resumes');
  assert.ok(back.some((e) => e.type === 'checkDuck' && e.on), 'the music far down again under the Check');
  assert.ok((find(back, 'checkTalk')?.db ?? 0) < 0, 'Parlem back on over what resumes');
  assert.ok(!find(back, 'replaySong'), 'no restart: nothing replayed');
  assert.equal(h.show.snapshot().checkParlem, true);
  assert.equal(h.show.snapshot().musicAlert ?? null, null);
});

test('a discarded Review: no sound, the next card, or the round back in plain Parlem over the music from before the Check', () => {
  const h = flow();
  landSongs(h, 4);
  h.send('claim', { cardIds: [loser.id, card.id] });
  h.send('checkNext', { claimId: 'cl-1', step: 0 });
  h.send('checkReview', { claimId: 'cl-1' });
  const discarded = h.send('reviewEnd', { claimId: 'cl-1', outcome: 'discard' });
  assert.deepEqual(journalOf(discarded).map((e) => e.kind), ['claim.discarded']);
  assert.deepEqual(sfxNames(discarded), []);
  assert.equal(h.show.claims[0].status, 'discarded');
  assert.equal(h.show.check?.info.claimId, 'cl-2', 'the next card at once');
  // The last one discarded too, with nothing valid: Parlem, the song still there.
  h.send('checkReview', { claimId: 'cl-2' });
  const last = h.send('reviewEnd', { claimId: 'cl-2', outcome: 'discard' });
  assert.equal(h.show.scene, 'play');
  assert.deepEqual([h.show.status, h.show.hold?.reason, h.show.hold?.ducked], ['hold', 'discarded', true]);
  assert.ok(h.show.current, 'the music from before the Check');
  assert.ok(!find(last, 'songToHoldMusic') && !find(last, 'holdMusic'), 'no error Hold music');
  assert.deepEqual(find(last, 'cancelCheck')?.type, 'cancelCheck', 'the Check\'s duck lifts');
  const next = h.send('next');
  assert.ok(find(next, 'startTransition'), 'Next ends it (D142)');
  assert.deepEqual(replayJournal(journalOf(h.log)), h.show.record());
});

test('Enrere inside a Check (D127, D134): one step back a press, the previous song again, auto off for that Check only', () => {
  const h = flow();
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  for (let k = 0; k < 3; k++) {
    h.send('checkNext', { claimId: 'cl-1', step: k });
    h.answer();
  }
  h.send('checkAuto', { on: true });
  assert.equal(h.show.snapshot().check?.auto, true);
  const back = h.send('checkBack', { claimId: 'cl-1', step: 2 });
  assert.deepEqual(emitted(back, 'check.unrevealed').map((e) => e.index), [2]);
  assert.equal(find(back, 'checkReveal')?.step.songId, rows[0][1], 'the previous song plays again');
  const undone = h.show.check?.songs[2];
  assert.equal(find(back, 'checkReveal')?.nextSongId, undone?.songId ?? null, 'the song stepped back from is next again');
  assert.equal(h.show.check?.info.revealed.length, 2);
  assert.equal(h.show.snapshot().check?.auto, false, 'auto off for this Check');
  assert.equal(h.show.checkAutoOn, true, 'the toggle itself stays on');
  h.advance(6);
  assert.equal(h.show.check?.info.revealed.length, 2, 'nothing reveals by itself now');
  assert.deepEqual(h.send('checkBack', { claimId: 'cl-1', step: 2 }).filter((e) => e.type === 'check.unrevealed' as string), [], 'a stale press is ignored');
  h.send('checkBack', { claimId: 'cl-1', step: 1 });
  const none = h.send('checkBack', { claimId: 'cl-1', step: 0 });
  assert.deepEqual(find(none, 'checkDuck'), { type: 'checkDuck', on: false }, 'at none the music from before the Check comes back up');
  assert.ok(!find(none, 'checkReveal'));
  assert.equal(h.show.scene, 'check', 'it never closes the Check');
  assert.deepEqual(rejected(h.send('checkBack', { claimId: 'cl-1', step: 0 })), [], 'nothing left to step back: ignored');
  // Not after the cue.
  h.pressCue('cl-1');
  assert.equal(h.show.scene, 'celebration');
});

test('auto reveals in a row, one snippet after another, through the cue and no further (D117)', () => {
  const h = flow();
  landSongs(h, 4);
  h.send('claim', { cardIds: [card.id, loser.id] });
  h.send('checkAuto', { on: true });
  assert.equal(h.show.check?.info.revealed.length, 1, 'turning it on reveals at once');
  const gap = FLOW.check.stepSec + FLOW.check.gapSec + FLOW.check.revealLeadSec + h.show.check!.info.revealed[0].durationMs / 1000;
  h.advance(gap + 0.05);
  assert.equal(h.show.check?.info.revealed.length, 2);
  h.until(() => h.show.check?.info.cue != null, 30);
  assert.equal(h.show.check?.info.cue, 'pass', 'through the cue');
  h.advance(FLOW.check.nextCardSec + 0.1);
  assert.equal(h.show.check?.info.claimId, 'cl-2');
  h.advance(10);
  assert.deepEqual(h.show.check?.info.revealed, [], 'the next card waits for a press');
  assert.equal(h.show.snapshot().check?.auto, false, '«Seguides» went off with the cue (D368: «Destapa» again)');
  h.send('checkAuto', { on: true }); // held again
  h.until(() => h.show.scene !== 'check' || h.show.celebrationNext != null, 30);
  assert.ok(h.show.celebrationNext, 'and goes no further than the cue');
});

test('«Seguides» never stalls: a Check that waits for a press has it off, so «Destapa» reveals (verify #2)', () => {
  const h = flow();
  landSongs(h, 4);
  // What the console's big button (and A) sends now (D368: «Destapa» reveals, «Destapant…» stops «Seguides»).
  const press = () => {
    const p = checkPress(flowOf({ v: PROTOCOL_VERSION, ...h.show.snapshot() }));
    assert.ok(p);
    return p;
  };
  h.send('claim', { cardIds: [card.id, loser.id] });
  h.send(press().cmd, press().args);
  // «Seguides» on, then Pausa: its end waits for a press, under the Check's Parlem (D373), and «Destapa» reveals.
  h.send('checkAuto', { on: true });
  h.send('pause', { on: true });
  h.send('pause', { on: false });
  assert.deepEqual([h.show.snapshot().check?.auto, h.show.snapshot().checkParlem], [false, true]);
  const revealed = h.show.check!.info.revealed.length;
  h.answer(); // the resumed suspense runs out, auto stays off
  assert.equal(press().cmd, 'checkNext');
  h.send(press().cmd, press().args);
  assert.equal(h.show.check?.info.revealed.length, revealed + 1, 'the tap revealed');
  // «Seguides» through the first card's cue: the next card comes on screen by itself, waiting for its first press, at
  // «Destapa», not a «Destapant…» that waits.
  h.send('checkAuto', { on: true });
  h.until(() => h.show.check?.info.claimId === 'cl-2', 40);
  assert.equal(h.show.snapshot().check?.auto, false);
  assert.equal(press().cmd, 'checkNext');
  h.send(press().cmd, press().args);
  assert.equal(h.show.check?.info.revealed.length, 1, 'the tap revealed');
  // Its fail cue, the first card's Celebration, then a later claim (verify #2: again in the Especial): at «Destapa» too.
  h.send('checkAuto', { on: true });
  h.until(() => h.show.scene !== 'check' || h.show.celebrationNext != null, 40);
  if (h.show.celebrationNext) h.send('checkNext', { ...h.show.celebrationNext });
  assert.equal(h.show.scene, 'celebration');
  h.send('claim', { cardId: loser.id, kind: 'bingo' });
  assert.equal(h.show.check?.info.claimId, 'cl-3');
  assert.equal(h.show.snapshot().check?.auto, false);
  assert.equal(press().cmd, 'checkNext');
});

test('Back during a Check undoes the landing; undecided Claims survive and wait to be checked again', () => {
  const h = flow();
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  assert.equal(h.show.claims[0].outcome, 'complete');
  h.send('checkNext', { claimId: 'cl-1', step: 0 });
  const out = h.send('back');
  assert.equal(h.show.position, 2);
  assert.ok(find(out, 'cancelCheck'));
  assert.equal(h.show.scene, 'check');
  assert.deepEqual(h.show.claims.map((c) => [c.status, c.outcome]), [['queued', 'incomplete']], 'the Claim sees the landings now');
  assert.equal(h.show.check, null);
  h.send('checkStart', { claimId: 'cl-1' });
  assert.deepEqual(live(h).check?.info.revealed, []);
  assert.equal(h.show.claims[0].outcome, 'incomplete');
  assert.deepEqual(rejected(h.send('next')), ['wrongScene']);
  // Parlem off in a Check is the Check's own Parlem (D368): it never releases the round's Hold; the Check decides first.
  assert.deepEqual(rejected(h.send('hold', { on: false })), [], 'Parlem can go off without releasing the Check');
  assert.equal(h.show.status, 'hold');
});

test('the Celebration music changes without blocking anything; «Música de fons» is refused since D366; Parlem only ducks it (D117)', () => {
  const h = flow();
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  h.pressCue('cl-1');
  const victory = h.send('celebrationMusic', { choice: 'victory' });
  assert.equal(find(victory, 'celebrationMusic')?.choice, 'victory');
  assert.equal(h.show.celebration?.music, 'victory');
  assert.equal(h.show.bed, 'victory');
  // Parlem in a Celebration: the music ducks under the voices, and comes back.
  const parlem = h.send('hold', { on: true });
  assert.ok(find(parlem, 'bedDuck') && (find(parlem, 'bedDuck')?.db ?? 0) < 0);
  assert.equal(h.show.scene, 'celebration');
  const up = h.send('hold', { on: false });
  assert.equal(find(up, 'bedDuck')?.db, 0);
  assert.equal(h.show.scene, 'celebration', 'only the duck went');
  assert.deepEqual(rejected(h.send('celebrationMusic', { choice: 'holdMusic' })), ['invalid'], 'no chiptune (D366)');
  assert.equal(h.show.holdMusic, false);
  assert.equal(h.show.bed, 'victory');
  assert.deepEqual(rejected(h.dispatch({ v: 1, type: 'cmd', cmd: 'holdMusic', reqId: 'm' })), ['invalid'], 'no «Música d\'espera» command any more');
  assert.deepEqual(rejected(h.send('interval')), ['wrongScene'], 'only after a Bingo');
  // Parlem off with no Parlem on (a console that read the Celebration's Hold as Parlem): nothing ends, nothing lands
  // (whats-left 2.3). Aguanta has nothing to hold there. Only Next goes back to the round.
  const position = h.show.position;
  assert.deepEqual(rejected(h.send('hold', { on: false })), ['notHolding']);
  assert.deepEqual(rejected(h.send('hold', { on: true, duck: false })), ['invalid']);
  h.advance(5);
  assert.deepEqual([h.show.scene, h.show.position, h.show.celebration?.parlem], ['celebration', position, false]);
  const back = h.send('next');
  assert.ok(find(back, 'startTransition')?.fromHoldMusic);
  assert.equal(h.show.scene, 'play');
});

test('with the plan, the expected end allows for each round\'s kind and the planned Throws, each its break\'s length; the countdown too', () => {
  const plan = checkGamePlan({
    v: 3, edition: '26', title: 'Quina Quina 3', prizeReveal: 'perRound', sponsors: [],
    rounds: [1, 2, 3].map((number) => ({ number, kind: number === 2 ? 'desgraciat' : 'normal', line: [], bingo: [] })),
    schedule: { startAtMs: null, roundMinutes: 25, intervalMinutes: 4, throws: [{ afterRound: 1, minutes: 10 }] },
    cheatSheet: { claimRules: [], specialRoundRules: [] },
  });
  assert.ok(plan.ok);
  const h = flow();
  landSongs(h, 2);
  const without = h.show.schedule().gameEndMs;
  h.show.setPlan(plan.plan);
  const withPlan = h.show.schedule().gameEndMs;
  const noThrow = { ...plan.plan, schedule: { ...plan.plan.schedule, throws: [] } };
  h.show.setPlan(noThrow);
  assert.equal(withPlan - h.show.schedule().gameEndMs, (10 - 4) * 60_000, 'the break after round 1 lasts its Throw\'s 10 minutes, not the 4-minute Interval');
  assert.ok(h.show.schedule().gameEndMs !== without, 'the plan\'s rounds and Interval, not the defaults');
  h.show.setPlan(plan.plan);
  // Round 1's Bingo, then its break: the countdown is the Throw's 10 minutes ("Descans + llançament (10 min)").
  landSongs(h, 12);
  h.send('claim', { cardId: card.id, kind: 'bingo' });
  h.pressCue(lastClaimId(h));
  h.send('interval');
  const interval = h.show.snapshot().interval;
  assert.ok(interval);
  assert.equal(interval.guideEndMs - interval.sinceMs, 10 * 60_000);
  h.show.setPlan(null);
  assert.equal(h.show.snapshot().interval?.guideEndMs, interval.sinceMs + FLOW.intervalGuideSec * 1000, 'without a plan: the default guide');
});

test('Pausa saves what plays and resumes it where it was, under Parlem (D128, D135); the clock stands still meanwhile', () => {
  const h = flow();
  landSongs(h, 2);
  h.send('next');
  const on = h.send('pause');
  assert.ok(h.show.pause);
  assert.deepEqual(find(on, 'pauseOverlay'), { type: 'pauseOverlay', on: true }, 'in a round: "Tornem de seguida"');
  assert.deepEqual(emitted(on, 'transition.cancelled').map((e) => e.reason), ['hold'], 'a Spin in flight is cancelled (U105)');
  assert.ok(find(on, 'pausePlayback') && find(on, 'pausaMusic')?.on, 'what plays is saved, the Pausa set plays');
  const music = find(on, 'pausaMusic');
  assert.equal(music?.on && music.levelDb, 0, 'Background fader sets the entire level');
  assert.ok(!find(on, 'holdMusic') && !find(on, 'songToHoldMusic') && !find(on, 'intervalMusic'));
  assert.deepEqual(h.show.snapshot().intervalMusic, { set: 'pausa', track: null });
  assert.deepEqual(h.show.snapshot().pause, { sinceMs: h.show.pause?.sinceMs, overlay: true, music: 'pausa' });
  const song = h.show.current;
  assert.ok(song);
  const posAt = (t: number) => song.offset + (t - song.startCtx) * song.rate;
  const pos = posAt(h.clock.t);
  assert.deepEqual(rejected(h.send('back')), ['wrongScene']);
  assert.deepEqual(rejected(h.send('setPace', { delta: 1 })), []);
  const autoAt = h.show.timers.autoAt;
  h.advance(30);
  assert.equal(h.show.timers.autoAt, autoAt, 'no timer runs during Pausa');
  const off = h.send('pause', { on: false });
  assert.deepEqual(find(off, 'pauseOverlay'), { type: 'pauseOverlay', on: false });
  const resume = find(off, 'resumePlayback');
  assert.ok(resume && !resume.discard && resume.song?.songId === song.songId);
  assert.ok(Math.abs((resume.song?.offset ?? 0) - pos) < 0.05, 'the song resumes exactly where it was');
  assert.ok(Math.abs(posAt(resume.at) - pos) < 0.05, 'and its timeline moved on by the paused time');
  assert.equal(find(off, 'pausaMusic')?.on, false);
  assert.deepEqual([h.show.status, h.show.hold?.reason, h.show.hold?.ducked], ['hold', 'cancel', true], 'Parlem still on: the Hold the cancelled Spin left');
  const next = find(h.send('next'), 'startTransition');
  assert.ok(next, 'Next ends that Parlem');

  // A song playing (no Hold) comes back under Parlem, the Hold Pausa leaves behind.
  const p = flow(6);
  landSongs(p, 2);
  p.send('pause');
  p.send('pause');
  assert.deepEqual([p.show.status, p.show.hold?.reason, p.show.hold?.ducked], ['hold', 'pause', true]);

  // Next during Pausa: it ends Pausa with that song's transition, out of the Pausa music; nothing saved comes back.
  const n = flow(4);
  landSongs(n, 2);
  n.send('pause');
  const out = n.send('next');
  assert.equal(n.show.pause, null);
  assert.equal(find(out, 'resumePlayback')?.discard, true);
  assert.ok(find(out, 'startTransition')?.fromHoldMusic, 'the Spin builds out of the Pausa music');

  // In a Check: its marks stay, auto stops, the next reveal waits for a press; the revealed song is saved with the rest
  // of the playback (not cancelled) and resumes with it.
  const c = flow(9);
  landSongs(c, 4);
  c.send('claim', { cardId: card.id });
  c.send('checkNext', { claimId: 'cl-1', step: 0 });
  const paused = c.send('pause', { on: true });
  assert.ok(!find(paused, 'cancelCheck') && find(paused, 'pausePlayback'), 'the revealed song is saved, not stopped');
  assert.equal(c.show.claims[0].status, 'checking');
  assert.equal(c.show.check?.awaitPress, true);
  assert.deepEqual(rejected(c.send('checkNext', { claimId: 'cl-1', step: 1 })), ['wrongScene']);
  const resumed = c.send('pause', { on: false });
  assert.equal(find(resumed, 'resumePlayback')?.discard, false, 'it resumes with the rest');
  assert.ok(find(resumed, 'checkReveal')?.step.suspense, 'the interrupted heartbeat resumes without stamping or playing a song');
  assert.deepEqual(find(resumed, 'checkDuck'), { type: 'checkDuck', on: true }, 'the music under the Check goes back down');
  assert.equal(c.show.check?.info.revealed.length, 1);
  // Panic during a Check's Pausa: the Check ends and nothing saved comes back.
  const pc = flow(9);
  landSongs(pc, 4);
  pc.send('claim', { cardId: card.id });
  pc.send('checkNext', { claimId: 'cl-1', step: 0 });
  pc.send('pause', { on: true });
  const panicked = pc.send('panic');
  assert.ok(find(panicked, 'cancelCheck') && find(panicked, 'resumePlayback')?.discard === true);

  // In a Celebration: its music is saved and resumes; the 60 s to the Interval exclude the paused time.
  c.pressCue('cl-1');
  const since = c.show.celebration?.sinceMs ?? 0;
  c.send('pause');
  c.advance(20);
  const back = c.send('pause');
  assert.ok(find(back, 'resumePlayback') && !find(back, 'celebrationMusic'), 'the same music, from where it was');
  assert.ok((c.show.celebration?.sinceMs ?? 0) - since >= 20_000, 'its way to the Interval moved on by the pause');

  // Between rounds the screens stay as they are (D135).
  const i = flow(11);
  i.send('endGame');
  i.send('pause');
  assert.deepEqual(i.show.snapshot().pause?.overlay, false);
  const panic = i.send('panic');
  assert.equal(i.show.pause, null);
  assert.equal(find(panic, 'resumePlayback')?.discard, true, 'Panic clears the saved playback');
});

test('the throw song (D138): a tap starts it from its hook, stops it, resumes it where it stopped; a long press restarts; between rounds only', () => {
  const h = flow(3, { doors: true });
  assert.deepEqual(rejected(h.send('throw')), [], 'at the doors');
  const first = find(h.log, 'throwSong');
  // It rises over its song's riseSec (F33: it came in at full volume 0.15 s after the tap).
  assert.deepEqual([first?.action, first?.offsetSec, first?.fadeSec], ['play', THROW.songs.throw.hookSec, THROW.songs.throw.riseSec]);
  assert.equal(THROW.songs.throw.riseSec, 4);
  assert.deepEqual(h.show.snapshot().throwSong && [h.show.snapshot().throwSong?.song, h.show.snapshot().throwSong?.title, h.show.snapshot().throwSong?.playing], ['throw', THROW.songs.throw.title, true]);
  h.advance(5);
  const stop = find(h.send('throw'), 'throwSong');
  assert.equal(stop?.action, 'stop');
  assert.ok(Math.abs((stop?.offsetSec ?? 0) - (THROW.songs.throw.hookSec + 5 - THROW.leadSec)) < 0.05, 'it knows where it stopped');
  assert.equal(h.show.snapshot().throwSong?.playing, false);
  // The buttons' time bar: where it stopped and since when, its drop and its length; each song's track while idle too.
  const shown = h.show.snapshot().throwSong;
  assert.deepEqual(shown && [shown.posSec, shown.sinceMs, shown.startSec, shown.dropSec, shown.durationSec], [
    Math.round((stop?.offsetSec ?? 0) * 100) / 100, h.env.toEpochMs(h.clock.t), THROW.songs.throw.hookSec, THROW.songs.throw.dropSec, THROW.songs.throw.durationSec,
  ]);
  assert.deepEqual(h.show.snapshot().throwSongs.storm, {
    title: THROW.songs.storm.title, artist: THROW.songs.storm.artist, startSec: THROW.songs.storm.hookSec, dropSec: THROW.songs.storm.dropSec, durationSec: THROW.songs.storm.durationSec,
    cover: '/holdcovers/flying-free.jpg',
  });
  // Its cover, as «Ara sona» shows it (F48), on the song playing too.
  assert.equal(shown?.cover, '/holdcovers/flying-free.jpg');
  h.advance(10);
  const resume = find(h.send('throw'), 'throwSong');
  assert.deepEqual([resume?.action, resume?.offsetSec, resume?.fadeSec], ['play', stop?.offsetSec, THROW.songs.throw.riseSec], 'it resumes where it stopped, rising again');
  const again = find(h.send('throw', { restart: true }), 'throwSong');
  assert.deepEqual([again?.action, again?.offsetSec], ['play', THROW.songs.throw.hookSec], 'a long press: from the hook again');
  // Played to its end: the runtime says so, and it's off.
  h.show.throwEnded();
  assert.equal(h.show.snapshot().throwSong, null);
  // A scene change ends it for good; in a round it's refused.
  h.send('throw');
  const end = h.send('roundIntro');
  assert.equal(find(end, 'throwSong')?.action, 'end');
  h.send('newRound');
  h.advance(FLOW.shuffleSec + 0.1);
  assert.equal(h.show.snapshot().throwSong, null);
  assert.deepEqual(rejected(h.send('throw')), ['wrongScene'], 'a round is in play');
  assert.deepEqual(rejected(h.send('storm')), ['wrongScene'], 'the storm only after the Game');
});

/** A plan of `count` normal rounds (the night's rounds are the plan's, whats-left 1.2). */
function planOf(count: number) {
  const plan = checkGamePlan({
    v: 3, edition: '26', title: 'Quina Quina', prizeReveal: 'perRound', sponsors: [],
    rounds: Array.from({ length: count }, (_, i) => ({ number: i + 1, kind: 'normal', line: [], bingo: [] })),
    schedule: { startAtMs: null, roundMinutes: 25, intervalMinutes: 3, throws: [] },
    cheatSheet: { claimRules: [], specialRoundRules: [] },
  });
  assert.ok(plan.ok);
  return plan.plan;
}

test('the corn-seed storm in the night\'s last round (D155): the round holds first, so nothing lands unheard under it', () => {
  const h = flow();
  h.show.setPlan(planOf(1));
  landSongs(h, 2);
  assert.equal(h.show.snapshot().lastRound, true);
  const position = h.show.position;
  const out = h.send('storm');
  assert.equal(find(out, 'throwSong')?.action, 'play');
  assert.deepEqual([h.show.status, h.show.hold?.ducked], ['hold', true], 'Parlem under the storm');
  h.advance(30);
  assert.equal(h.show.position, position, 'nothing landed');
  // Not in an earlier round.
  const e = flow(5);
  e.show.setPlan(planOf(2));
  landSongs(e, 1);
  assert.equal(e.show.snapshot().lastRound, false);
  assert.deepEqual(rejected(e.send('storm')), ['wrongScene']);
});

/** Round 1 of `rounds` in play on QUEUE, through its Bingo's Check into its Celebration (the night's last with one round). */
const bingoCelebration = (seed: number, rounds: number): Harness => {
  const h = flow(seed);
  h.show.setPlan(planOf(rounds));
  landSongs(h, 14);
  h.send('claim', { cardId: card.id, kind: 'bingo' });
  h.pressCue();
  assert.deepEqual([h.show.scene, h.show.celebration?.kind, h.show.snapshot().lastRound], ['celebration', 'bingo', rounds === 1]);
  return h;
};

test("the corn-seed storm in the last round's Celebration (D642): from its drop over the Celebration's music, which plays on under it", () => {
  const h = bingoCelebration(3, 1);
  const celebration = h.show.celebration;
  const status = h.show.status;
  const out = h.send('storm');
  assert.deepEqual(rejected(out), []);
  const storm = find(out, 'throwSong');
  assert.deepEqual([storm?.action, storm?.offsetSec, storm?.fadeSec], ['play', THROW.songs.storm.hookSec, THROW.songs.storm.riseSec], 'from the drop, as on the end screen');
  // Nothing else: the Celebration and its music stay; the runtime's throw duck takes that music down under the storm.
  assert.deepEqual(out.filter((e) => e.type !== 'emit' && e.type !== 'throwSong').map((e) => e.type), []);
  assert.deepEqual([h.show.celebration, h.show.status], [celebration, status]);
  assert.equal(h.show.snapshot().throwSong?.song, 'storm');
  h.advance(30);
  assert.equal(h.show.scene, 'celebration', 'it plays on: the last round\'s Celebration lasts until the night is ended');
  // The same taps as anywhere.
  assert.equal(find(h.send('storm'), 'throwSong')?.action, 'stop');
  assert.equal(find(h.send('storm'), 'throwSong')?.action, 'play');
  // Not in an earlier round's Celebration.
  assert.deepEqual(rejected(bingoCelebration(5, 2).send('storm')), ['wrongScene']);
});

test("D644: the storm carries on from the last round's Celebration into the end screen; the end's music waits until it is stopped, and the end screen's taps act on it", () => {
  const h = bingoCelebration(3, 1);
  h.send('storm');
  h.advance(20);
  const end = h.send('endGame');
  assert.equal(h.show.scene, 'after');
  assert.equal(find(end, 'throwSong'), undefined, 'not faded out');
  assert.equal(find(end, 'intervalMusic'), undefined, 'no end music yet');
  assert.deepEqual(find(end, 'musicOff')?.fadeSec, INTERVAL.fadeInSec, "the Celebration's music stops under it");
  const carried = h.show.snapshot().throwSong;
  assert.deepEqual([carried?.song, carried?.playing, h.show.snapshot().intervalMusic, h.show.status], ['storm', true, null, 'hold']);
  assert.deepEqual(rejected(h.send('intervalSkip')), ['wrongScene'], 'no set to skip');
  // Its taps, as if it had been started there: a tap stops it where it is, and the end's music starts then.
  h.advance(10);
  const stop = h.send('storm');
  assert.equal(find(stop, 'throwSong')?.action, 'stop');
  assert.ok(near(find(stop, 'throwSong')?.offsetSec, THROW.songs.storm.hookSec + 30 - THROW.leadSec), `stopped 30 s after the tap (it starts THROW.leadSec after it): ${find(stop, 'throwSong')?.offsetSec}`);
  assert.equal(find(stop, 'intervalMusic')?.set, 'end', 'the end music, now');
  // The next tap resumes it from there, over the end music; a hold restarts it from the drop; neither starts the set again.
  const resume = h.send('storm');
  assert.deepEqual([find(resume, 'throwSong')?.action, find(resume, 'throwSong')?.offsetSec, find(resume, 'intervalMusic')], ['play', find(stop, 'throwSong')?.offsetSec, undefined]);
  const restart = h.send('storm', { restart: true });
  assert.deepEqual([find(restart, 'throwSong')?.offsetSec, find(restart, 'intervalMusic')], [THROW.songs.storm.hookSec, undefined]);
});

test('D644: played to its end on the end screen, the carried storm gives way to the end music; a stopped one comes along stopped, the end music at once', () => {
  const h = bingoCelebration(3, 1);
  h.send('storm');
  h.send('endGame');
  assert.equal(h.show.snapshot().throwSong?.playing, true);
  h.advance(60);
  const ended = h.show.throwEnded();
  assert.equal(find(ended, 'intervalMusic')?.set, 'end');
  assert.deepEqual([h.show.snapshot().throwSong, h.show.snapshot().intervalMusic?.set], [null, 'end']);
  // Stopped by a tap in the Celebration: the end's music starts with the end, and the next tap resumes the storm.
  const s = bingoCelebration(5, 1);
  s.send('storm');
  s.advance(12);
  const stopped = find(s.send('storm'), 'throwSong');
  const end = s.send('endGame');
  assert.deepEqual([find(end, 'throwSong'), find(end, 'intervalMusic')?.set], [undefined, 'end']);
  assert.deepEqual([s.show.snapshot().throwSong?.playing, s.show.snapshot().throwSong?.posSec], [false, Math.round(stopped!.offsetSec * 100) / 100]);
  assert.deepEqual([find(s.send('storm'), 'throwSong')?.offsetSec], [stopped?.offsetSec], 'resumed where it stopped');
});

test('D644: only that way to the end carries the storm; a restart on the end screen comes back with the end music', () => {
  // The night ended from the menu during the last round's play: the scene change ends the storm, as before.
  const p = flow();
  p.show.setPlan(planOf(1));
  landSongs(p, 2);
  p.send('storm');
  const fromPlay = p.send('endGame');
  assert.deepEqual([find(fromPlay, 'throwSong')?.action, find(fromPlay, 'intervalMusic')?.set, p.show.snapshot().throwSong], ['end', 'end', null]);
  // A carried storm ends when the scene changes again (an end by mistake undone: the round's intro).
  const h = bingoCelebration(3, 1);
  h.send('storm');
  h.send('endGame');
  const record = h.show.record();
  const intro = h.send('roundIntro', { number: 1 });
  assert.deepEqual([find(intro, 'throwSong')?.action, find(intro, 'intervalMusic'), h.show.snapshot().throwSong], ['end', undefined, null]);
  // The page restarted on the end screen with the storm playing: the journal has no throw song (it's music), so the end
  // comes back with its music and «Tempesta» ready to start from its drop.
  const r = setup({ seed: 98, cards: allCards, restore: record, startSec: 0.5 });
  const unlocked = r.send('unlock');
  assert.deepEqual([r.show.scene, find(unlocked, 'intervalMusic')?.set, r.show.snapshot().throwSong], ['after', 'end', null]);
  assert.equal(find(r.send('storm'), 'throwSong')?.offsetSec, THROW.songs.storm.hookSec);
});

test('the corn-seed storm (D151): after the Game, its song right from the drop over the end music; the same taps; no throw there (D194)', () => {
  const h = flow();
  landSongs(h, 1);
  h.send('endGame');
  assert.deepEqual(rejected(h.send('throw')), ['wrongScene'], 'no "Llançament" on the end screen');
  const storm = find(h.send('storm'), 'throwSong');
  assert.deepEqual([storm?.action, storm?.offsetSec, storm?.track?.name], ['play', THROW.songs.storm.hookSec, THROW.songs.storm.name], 'from its own hook');
  assert.equal(THROW.songs.storm.hookSec, 208.76, 'U132 (a): Flying Free from its drop');
  assert.deepEqual([storm?.fadeSec, THROW.songs.storm.riseSec], [3, 3], 'F33: its drop rises over 3 s');
  assert.equal(h.show.snapshot().throwSong?.song, 'storm');
  h.advance(3);
  assert.equal(find(h.send('storm'), 'throwSong')?.action, 'stop');
  assert.equal(find(h.send('storm', { restart: true }), 'throwSong')?.offsetSec, THROW.songs.storm.hookSec);
  assert.equal(h.show.scene, 'after');
});

test('endGame ends anywhere: closing music in `after`; a new round can still be introduced', () => {
  const h = flow();
  landSongs(h, 2);
  h.send('next');
  const out = h.send('endGame');
  assert.equal(h.show.scene, 'after');
  assert.ok(find(out, 'cancelTransition'));
  assert.equal(find(out, 'intervalMusic')?.set, 'end', 'the end\'s music (D137)');
  assert.equal(h.show.status, 'hold');
  assert.deepEqual(rejected(h.send('next')), ['wrongScene']);
  assert.deepEqual(rejected(h.send('roundIntro', { number: 4, kind: 'special' })), []);
  assert.equal(h.show.scene, 'roundStart');
  assert.deepEqual(h.show.intro && [h.show.intro.round, h.show.intro.kind], [4, 'special']);
  h.send('newRound');
  assert.equal(h.show.round.number, 4);
  assert.equal(h.show.round.kind, 'special');
});

test('fuzz: random show-flow commands never break the invariants, and the journal always replays to the show', () => {
  const scenes = new Set<ShowScene>();
  const kinds = new Set<string>();
  for (let seed = 1; seed <= 7; seed++) {
    // Seed 7 starts at the doors (no Queue until the presenters introduce and shuffle round 1).
    const h = setup({ seed, cards: allCards, cardsInPlay: '1-200, 400-450', fixedQueue: seed % 2 ? QUEUE : null, settings: { autoAdvance: seed % 3 !== 0 }, shuffled: seed !== 7 });
    h.send('unlock');
    // Head starts on the fixed Queue, so real wins and the scenes after them come up (only a card that completed can
    // be accepted): seed 1 starts in its Bingo's Celebration, seed 3 in the Interval after it, seed 5 one song from
    // the Line.
    if (seed === 1 || seed === 3) {
      landSongs(h, 14);
      h.send('claim', { cardId: card.id, kind: 'bingo' });
      h.pressCue(lastClaimId(h));
      assert.equal(h.show.scene, 'celebration');
      if (seed === 3) h.send('interval');
    } else if (seed === 5) landSongs(h, 3);
    let rnd = seed * 7919;
    const pick = <T>(list: readonly T[]): T => list[(rnd = (rnd * 48271) % 2147483647) % list.length];
    const claimId = () => pick([...h.show.claims.map((c) => c.claimId), 'cl-99']);
    const commands = [
      // Songs land far more often than anything else happens, so rounds get far enough for real wins.
      () => h.send('next'), () => h.send('next'), () => h.send('next'), () => h.send('next'), () => h.send('next'), () => h.send('next'),
      () => h.send('next'), () => h.send('next'), () => h.send('next'), () => h.send('next'), () => h.send('back'), () => h.send('hold'),
      () => h.send('hold', { on: false }), () => h.send('pause'), () => h.send('suspense'), () => h.send('suspense', { on: false, cancel: pick([true, false]) }),
      () => h.send('claim', { cardId: pick([card.id, loser.id, 9999, 410]) }), () => h.send('claim', { cardId: card.id, kind: pick(['line', 'bingo'] as const) }),
      // A presenter pressing the Check on screen: a reveal, or its cue (and the shared Celebration's press).
      ...Array.from({ length: 4 }, () => () => {
        const cn = h.show.celebrationNext;
        if (cn) return h.send('checkNext', cn);
        const run = h.show.check;
        return run ? h.send('checkNext', { claimId: run.info.claimId, step: run.info.revealed.length }) : h.send('next');
      }),
      // A card that really completed (only those can be accepted: the Check's result decides).
      () => h.send('claim', { cardId: pick([...h.show.possibleWinners().line, ...h.show.possibleWinners().bingo].map((w) => w.cardId).concat(card.id)) }),
      () => h.send('checkStart', { claimId: claimId() }), () => h.send('checkAuto', { on: pick([true, false]) }),
      () => h.send('checkBack', { claimId: claimId(), step: Math.max(0, (h.show.check?.info.revealed.length ?? 1) - 1) }),
      // «Revisió manual» on the Check on screen, and the Review's end (else any claim id, which the engine refuses).
      () => h.send('checkReview', { claimId: h.show.check?.info.claimId ?? claimId() }),
      () => h.send('reviewEnd', { claimId: claimId(), outcome: pick(['continue', 'win', 'lose', 'discard'] as const) }),
      () => h.send('throw', { restart: pick([true, false]) }), () => h.send('setVolume', { key: 'breaks', percent: pick([40, 100]) }),
      () => h.send('winnerInfo', { claimId: claimId(), name: pick(['', 'Pep']) }),
      () => h.send('celebrationMusic', { choice: pick(['winningSong', 'victory', 'holdMusic'] as const) }),
      () => h.send('interval'), () => h.send('roundIntro'), () => h.send('newRound'), () => h.send('pause'), () => h.send('confirmLine'),
      () => h.send('endGame'),
    ];
    scenes.add(h.show.scene);
    for (let step = 0; step < 150; step++) {
      // endGame is rare, so a Game gets far.
      const command = step % 50 === 49 ? commands[commands.length - 1] : pick(commands.slice(0, -1));
      command();
      h.advance((rnd % 1000) / 100);
      const s = h.show;
      const where = `seed ${seed} step ${step}: ${s.scene} ${s.status}`;
      assert.ok(['idle', 'playing', 'transition', 'hold'].includes(s.status), where);
      // Hold music is only ever the fail songs, after a failed Check (D366).
      assert.ok(!h.log.some((e) => e.type === 'holdMusic' && e.mood !== 'error'), `${where}: no other Hold music`);
      if (s.status === 'playing') assert.ok(s.current && (s.scene === 'play' || s.scene === 'before'), `${where}: a song plays outside the round`);
      if (s.status === 'transition') assert.ok((s.transition || s.suspense) && ['play', 'check'].includes(s.scene), where);
      if (s.scene === 'check') assert.ok(s.claims.some((c) => c.status === 'queued' || c.status === 'checking' || c.status === 'reviewing') || s.celebrationNext || s.check?.info.cue != null || s.status === 'transition' || s.pause, `${where}: a Check with nothing to decide`);
      if (s.scene === 'celebration') assert.ok(s.celebration && s.celebration.cardIds.length > 0, where);
      if (s.check) assert.ok(s.claims.some((c) => c.claimId === s.check?.info.claimId && (c.status === 'checking' || c.status === 'reviewing' || s.check?.info.cue != null)), where);
      assert.deepEqual(replayJournal(journalOf(h.log)), s.record(), `${where}: the journal replays to the show`);
      scenes.add(s.scene);
    }
    for (const entry of journalOf(h.log)) kinds.add(entry.kind);
  }
  assert.deepEqual([...scenes].sort(), ['after', 'before', 'celebration', 'check', 'interval', 'play', 'roundStart'], 'the fuzz reaches every scene');
  for (const kind of ['scene.changed', 'claim.opened', 'claim.decided', 'claim.reviewing', 'winner.noted', 'line.confirmed']) assert.ok(kinds.has(kind), `the fuzz journals ${kind}`);
});

test('the music under a Check goes far down from its first reveal until the cue', () => {
  const h = flow();
  landSongs(h, 4);
  assert.ok(FLOW.check.duckDb <= volumeDb(VOLUME_DEFAULTS.songsParlem) - 15, `${FLOW.check.duckDb} dB under the Check, far below Parlem`);
  const out = h.send('claim', { cardId: card.id });
  assert.ok(!find(out, 'checkDuck'));
  assert.deepEqual(find(h.send('checkNext', { claimId: 'cl-1', step: 0 }), 'checkDuck'), { type: 'checkDuck', on: true, fadeSec: FLOW.check.suspense.sinkSec });
  const reveal = find(h.log, 'checkReveal');
  assert.ok(reveal && Math.abs(reveal.step.at - (h.clock.t + FLOW.check.revealLeadSec + h.show.check!.info.revealed[0].durationMs / 1000)) < 1e-9, 'just ahead of the press');
  h.answer();
  for (let k = 1; k < 4; k++) assert.ok(!find(h.send('checkNext', { claimId: 'cl-1', step: k }), 'checkDuck'), 'once');
  const cue = h.send('checkNext', { claimId: 'cl-1', step: 4 });
  assert.ok(!find(cue, 'cancelCheck'), 'the last card\'s plaque: its song plays on under it');
  assert.ok(find(h.throughPlaque(), 'cancelCheck'), 'the Celebration releases the incoming music');
});

test("the Celebration's Winning song (Q7): from the hook it landed on (else its best), on to its end, then a Repeat on its seam", () => {
  const SR = 1000;
  const ctx = fakeDecodingContext as unknown as BaseAudioContext;
  for (const analysis of analyses.values()) {
    const best = bestHook(analysis);
    assert.ok(best && best.valid, `song ${analysis.songId} has a valid hook`);
    const song = new FakeAudioBuffer(2, Math.round(analysis.source.durationSec * SR), SR);
    const seam = repeatSeam(song.duration, { startSec: 0.8, endSec: song.duration - 3 }, 0.15);
    for (const hook of [...analysis.hooks.filter((h) => h.valid), { id: 'no-such-hook' }]) {
      const music = winningMusic(ctx, song, analysis, hook.id, seam);
      assert.ok(music);
      const landed: Hook = analysis.hooks.find((h) => h.valid && h.id === hook.id) ?? best;
      assert.equal(music.hookId, landed.id, 'an unknown hook falls back to the best one');
      // Song seconds are the buffer's plus its origin, no earlier than the crossfade before the song's start.
      const at = (sec: number) => music.originSec + sec;
      assert.ok(Math.abs(at(music.startSec) - Math.max(0, landed.downbeatSec - (landed.pickupSec || 0))) < 1e-3, 'it starts on the pickup');
      assert.ok(Math.abs(at(music.loopStartSec) - (seam.fromSec + seam.xfadeSec)) < 1e-3, 'each later pass from its first sound (its crossfade baked in)');
      assert.ok(Math.abs(at(music.loopEndSec) - seam.cutSec) < 1e-3, 'every pass cut where its ending gets quiet');
      assert.ok(music.originSec <= seam.fromSec + 1e-9, "the song's start is in the buffer");
      assert.equal(music.buffer.length, Math.round(seam.cutSec * SR) - Math.round(music.originSec * SR));
      assert.deepEqual(music.downbeats.map(at).map((d) => d.toFixed(6)), analysis.downbeats.map((d) => d.toFixed(6)));
    }
  }
});

test('the Celebration music can be picked during the Check; the pick is in the state, used once, and dropped by a failed Check', () => {
  const h = flow();
  landSongs(h, 4);
  h.send('claim', { cardId: card.id });
  assert.equal(h.show.scene, 'check');
  assert.deepEqual(rejected(h.send('celebrationMusic', { choice: 'victory' })), []);
  assert.equal(h.show.snapshot().celebrationChoice, 'victory');
  const decided = h.pressCue('cl-1');
  const [celebration] = emitted(decided, 'celebration.started');
  assert.equal(celebration.celebration.music, 'victory', 'the pick, not the Line default (the winning song)');
  assert.equal(find(decided, 'celebrationMusic')?.choice, 'victory');
  assert.equal(h.show.snapshot().celebrationChoice, null, 'used once');

  // A pick during a Check that fails is dropped.
  const g = flow(5);
  landSongs(g, 2);
  g.send('claim', { cardId: card.id });
  g.send('celebrationMusic', { choice: 'victory' });
  g.pressCue('cl-1');
  g.advance(FLOW.check.nextCardSec + 0.1);
  assert.equal(g.show.snapshot().celebrationChoice, null);
});

test('prizes are revealed as a round is introduced and by the presenters, once each way, in the journal and the state', () => {
  const h = flow();
  landSongs(h, 1);
  h.send('revealPrizes', { round: 3 });
  h.send('revealPrizes', { round: 3 });
  const entries = journalOf(h.log).filter((e) => e.kind === 'prizes.revealed');
  assert.deepEqual(entries.map((e) => e.kind === 'prizes.revealed' && [e.round, e.by]), [[3, 'presenters']], 'once');
  assert.deepEqual(h.show.snapshot().prizes?.revealed, [{ round: 3, by: 'presenters' }]);
  assert.deepEqual(replayJournal(journalOf(h.log)).prizesRevealed, [{ round: 3, by: 'presenters' }]);
  // A round introduced between rounds reveals its prizes (a plan with every prize secret ignores it).
  h.send('endGame');
  h.send('roundIntro', { number: 2 });
  const intro = journalOf(h.log).filter((e) => e.kind === 'prizes.revealed').at(-1);
  assert.ok(intro?.kind === 'prizes.revealed' && intro.round === 2 && intro.by === 'intro');
});

test("the night's rounds are the plan's (whats-left 1.2): after the last round's Bingo comes only the end of the night", () => {
  const h = flow(3, { doors: true });
  h.show.setPlan(planOf(12));
  assert.equal(h.show.snapshot().lastRound, false, 'round 1 of 12');
  assert.equal('roundsTotal' in h.show.snapshot().game, false, 'no round count of its own');
  // Round 12, the last: its Bingo's Celebration has no Interval after it, by itself or by a press.
  h.send('roundIntro', { number: 12 });
  h.send('newRound');
  h.send('next');
  h.advance(FLOW.shuffleSec + 0.1);
  h.until(() => h.show.status === 'playing' && h.show.position === 0);
  landSongs(h, 13);
  assert.deepEqual([h.show.round.number, h.show.snapshot().lastRound], [12, true]);
  h.send('claim', { cardId: card.id, kind: 'bingo' });
  h.pressCue();
  assert.deepEqual([h.show.scene, h.show.celebration?.kind], ['celebration', 'bingo']);
  h.advance(60 + 5);
  assert.equal(h.show.scene, 'celebration', 'no Interval by itself');
  assert.deepEqual(rejected(h.send('interval')), ['wrongScene']);
  assert.deepEqual(rejected(h.send('roundIntro')), ['wrongScene'], 'no round 13 from the Celebration');
  assert.deepEqual(rejected(h.send('newRound')), ['wrongScene'], 'nor its Shuffle (only an introduced round shuffles, 2.4)');
  // The end of the night, from the menu; a round 13 can't be introduced after it either (an earlier one can, D-undo).
  h.send('endGame');
  assert.equal(h.show.scene, 'after');
  assert.deepEqual(rejected(h.send('roundIntro')), ['invalid']);
  assert.deepEqual(rejected(h.send('roundIntro', { number: 12 })), []);
  // An earlier round's Bingo still flows into its Interval.
  const e = flow(5);
  e.show.setPlan(planOf(12));
  landSongs(e, 14);
  e.send('claim', { cardId: card.id, kind: 'bingo' });
  e.pressCue();
  e.advance(60 + 0.1);
  assert.equal(e.show.scene, 'celebration');
  e.send('interval');
  assert.deepEqual([e.show.scene, e.show.interval?.nextRound], ['interval', 2]);
});

/** The claim that ends a Pausa: the Pausa set stops, «Tornem de seguida» goes, nothing lands, and its Check is on screen. */
function assertClaimEndedPausa(h: Harness, out: readonly Effect[]) {
  assert.deepEqual(rejected(out), []);
  assert.equal(h.show.pause, null);
  assert.equal(h.show.snapshot().pause, null, 'the phones and the projector leave «Tornem de seguida»');
  assert.equal(all(out, 'pauseOverlay').at(-1)?.on, false);
  assert.equal(all(out, 'pausaMusic').at(-1)?.on, false, 'the Pausa set stops');
  assert.ok(!find(out, 'startTransition'), 'no song lands');
  assert.deepEqual([h.show.scene, h.show.status, h.show.hold?.reason, h.show.hold?.ducked], ['check', 'hold', 'claim', true]);
  assert.equal(h.show.snapshot().checkParlem, true, "the Check's own Parlem, as Pausa's end turns it on (D373)");
  assert.equal(emitted(out, 'check.started').length, 1);
  assert.deepEqual([h.show.check?.info.revealed.length, h.show.check?.info.cue], [0, null]);
}

test('a claim in an ordinary Pausa ends it: the song it saved plays on from where it was, ducked under the Check; then the round as after any Check', () => {
  const paused = (landed: number, hold?: 'stay' | 'talk') => {
    const h = flow();
    landSongs(h, landed);
    if (hold) h.send('hold', { on: true, duck: hold === 'talk' });
    h.send('pause', { on: true });
    h.advance(20);
    return h;
  };
  for (const hold of [undefined, 'stay', 'talk'] as const) {
    const h: Harness = paused(2, hold);
    const song = h.show.current;
    assert.ok(song);
    // A number that isn't printed is refused, privately, and the Pausa stays as it is (D126).
    const no: Effect[] = h.send('claim', { cardIds: [card.id, 9999] });
    assert.deepEqual(rejected(no), ['unknownCard']);
    assert.ok(!no.some((e) => e.type !== 'reject' && e.type !== 'emit'), 'nothing else happens');
    assert.ok(h.show.pause && h.show.scene === 'play' && !h.show.claims.length);
    const out: Effect[] = h.send('claim', { cardId: loser.id, kind: 'line' });
    assertClaimEndedPausa(h, out);
    const resume: EffectOf<'resumePlayback'> | undefined = find(out, 'resumePlayback');
    assert.ok(resume && !resume.discard && resume.song?.songId === song.songId, 'what Pausa saved plays on');
    assert.ok(!find(out, 'replaySong'));
    assert.ok((h.show.hold?.since ?? Infinity) <= h.clock.t + 0.2, "the Hold's time isn't ahead of the clock");
    // Its Check fails: the round's fail moment, then Next lands the next song.
    h.pressCue();
    h.advance(FLOW.check.nextCardSec + 0.1);
    assert.deepEqual([h.show.scene, h.show.hold?.reason], ['play', 'checkFailed'], `${hold}`);
    landSongs(h, 1);
    assert.equal(h.show.position, 2);
    assert.deepEqual(replayJournal(journalOf(h.log)), h.show.record());
  }
  // Valid: its Celebration.
  const won = paused(4);
  won.send('claim', { cardId: card.id });
  won.pressCue();
  assert.deepEqual([won.show.scene, won.show.celebration?.kind], ['celebration', 'line']);
  // Reviewed, then discarded: the music from before the Check in Parlem (D142).
  const r = paused(2);
  const before = r.show.current?.songId;
  r.send('claim', { cardId: loser.id });
  r.send('checkReview', { claimId: 'cl-1' });
  r.send('reviewEnd', { claimId: 'cl-1', outcome: 'discard' });
  assert.deepEqual([r.show.scene, r.show.status, r.show.hold?.reason, r.show.hold?.ducked, r.show.current?.songId], ['play', 'hold', 'discarded', true, before]);
  // Several numbers in one claim: the first ends the Pausa, every card has its Check.
  const two = paused(4);
  assertClaimEndedPausa(two, two.send('claim', { cardIds: [loser.id, card.id], kind: 'line' }));
  two.checkAll();
  assert.deepEqual([two.show.claims.map((c) => c.status), two.show.scene], [['invalid', 'valid'], 'celebration']);
  // A Pausa over a fail song (no song plays): the fail song comes back, as at any Pausa's end.
  const f = flow();
  landSongs(f, 2);
  f.send('claim', { cardId: loser.id });
  f.pressCue();
  f.advance(FLOW.check.nextCardSec + 5);
  assert.ok(f.show.holdMusic && f.show.scene === 'play');
  f.send('pause', { on: true });
  const over = f.send('claim', { cardId: loser.id });
  assertClaimEndedPausa(f, over);
  assert.ok(f.show.holdMusic && !find(over, 'replaySong'));
});

test("D366: Back of a first landing that built out of Pausa brings Pausa back (a real Pausa); of one out of a Celebration's music, that music", () => {
  const h = flow(3, { doors: true });
  h.send('roundIntro');
  h.send('newRound');
  h.advance(FLOW.shuffleSec + 0.1);
  h.send('pause', { on: true });
  h.send('next'); // A in Pausa: the Spin builds out of the pause set
  h.until(() => h.show.position === 0 && h.show.status === 'playing');
  const back = h.send('back');
  assert.ok(h.show.pause, 'Pausa again');
  assert.ok(find(back, 'pausaMusic')?.on && find(back, 'pauseOverlay')?.on, 'its set and «Tornem de seguida»');
  // A Celebration's music before (as the engine keeps it with the landing): it comes back.
  const g = flow();
  landSongs(g, 1);
  g.show.restoreMusic({ bed: 'victory', bedSet: 'breaks', holdMusic: false, winningSongId: null, hookId: null }, g.clock.t);
  assert.equal(g.show.bed, 'victory');
  assert.ok(g.show.flush().some((e) => e.type === 'celebrationMusic' && e.choice === 'victory'));
});

test("A Spin out of a Line's Celebration on the victory track, cancelled by Parlem: the same track comes back past its intro (no second fanfare), and the state and the console name it (the 0.1.8 verify)", () => {
  const VICTORY = 'mkwii-grand-prix-1st-place';
  const label = { title: 'Grand Prix - 1st Place', artist: 'Ryu Nagamatsu & Asuka Ohta', cover: '/holdcovers/mkwii-grand-prix-1st-place.jpg' };
  // The machine's pick (Env.holdPick): a victory track with its own fanfare at its start (F77).
  const holdPick = (mood: FanfareMood): HoldMusicPick | null => (mood === 'celebration' ? { track: VICTORY, fanfare: false } : null);
  const state = (h: Harness): ShowState => ({ v: PROTOCOL_VERSION, ...h.show.snapshot() });
  const lineOn = (choice: 'victory' | 'winningSong', env: Partial<Env> = {}) => {
    const h = flow(3, { env });
    landSongs(h, 4);
    h.send('claim', { cardId: card.id });
    h.pressCue();
    h.send('celebrationMusic', { choice });
    assert.deepEqual([h.show.scene, h.show.celebration?.kind, h.show.bed], ['celebration', 'line', choice]);
    return h;
  };
  /** Next out of the Celebration, then Parlem during its Spin, which cancels it. */
  const cancelled = (h: Harness) => {
    h.send('next');
    h.advance(0.5);
    assert.equal(h.show.status, 'transition');
    return h.send('hold');
  };

  const h = lineOn('victory', { holdPick });
  h.log.push(...h.show.holdTrack('celebration', label));
  const out = cancelled(h);
  const back = find(out, 'celebrationMusic');
  assert.deepEqual(back && [back.choice, back.track, back.skipIntro], ['victory', VICTORY, true], 'the same track, from its loop');
  assert.ok(!out.some((e) => e.type === 'sfx'), 'no fanfare');
  const s = state(h);
  assert.deepEqual([s.status, s.hold?.reason, s.current, s.celebration, s.holdMusic], ['hold', 'cancel', null, null, false]);
  assert.deepEqual(s.celebrationMusicPlaying, { music: 'victory', winningSongId: null, track: label }, 'the state says what plays');
  assert.deepEqual(nowLine(s, 'play', null).sound, { kind: 'playlist', title: label.title, artist: label.artist, cover: label.cover }, '«Ara sona» names it');
  // Pausa plays its own set: nothing else named; back after it.
  h.send('pause', { on: true });
  assert.equal(state(h).celebrationMusicPlaying, null);
  h.send('pause', { on: false });
  assert.deepEqual(state(h).celebrationMusicPlaying?.track, label);
  // A song lands: it is the round's song again.
  h.send('next');
  h.until(() => h.show.status === 'playing');
  assert.equal(state(h).celebrationMusicPlaying, null);

  // Without the machine's pick (the runtime picks): any victory track, still past its intro, named once heard.
  const r = lineOn('victory');
  r.log.push(...r.show.holdTrack('celebration', label));
  const rOut = cancelled(r);
  const rBack = find(rOut, 'celebrationMusic');
  assert.deepEqual(rBack && [rBack.choice, rBack.track, rBack.skipIntro], ['victory', undefined, true]);
  assert.deepEqual(state(r).celebrationMusicPlaying, { music: 'victory', winningSongId: null, track: null });
  assert.deepEqual(nowLine(state(r), 'play', null).sound, { kind: 'music', music: 'victory' }, '«Música de celebració» until heard');
  r.log.push(...r.show.holdTrack('celebration', label));
  assert.deepEqual(state(r).celebrationMusicPlaying?.track, label);

  // The Winning song: named as that song.
  const w = lineOn('winningSong');
  const winning = w.show.celebration?.winningSongId;
  cancelled(w);
  const ws = state(w);
  assert.deepEqual(ws.celebrationMusicPlaying, { music: 'winningSong', winningSongId: winning, track: null });
  const sound = nowLine(ws, 'play', null).sound;
  assert.equal(sound.kind === 'song' ? sound.songId : null, winning);
});

test('the first heartbeat hides an early miss as long as a hit, then stamps once and waits for a separate cue', () => {
  for (const good of [true, false]) {
    const h = flow();
    landSongs(h, good ? 4 : 3);
    h.send('claim', { cardId: good ? card.id : loser.id });
    const first = h.send('checkNext', { claimId: 'cl-1', step: 0 });
    const heartbeat = find(first, 'checkReveal')!;
    assert.ok(heartbeat.step.suspense?.length);
    assert.deepEqual(sfxNames(first), []);
    const [{ durationMs }] = h.show.check!.info.revealed;
    assert.equal(h.show.claims[0].cueNext, false);
    assert.deepEqual(sfxNames(h.advance(durationMs / 1000)), []);
    assert.equal(h.show.claims[0].cueNext, false);
    assert.equal(replayJournal(journalOf(h.log)).claims.at(-1)?.revealed ?? 0, 0, 'unresolved marks are never restored as results');
    const resolve = h.advance(0.2);
    assert.deepEqual(sfxNames(resolve), [good ? 'correct' : 'buzzer']);
    assert.equal(find(resolve, 'sfx')?.at, heartbeat.step.at);
    assert.equal(find(resolve, 'checkReveal')?.step.sound, good ? 'snippet' : 'miss');
    assert.equal(h.show.claims[0].cueNext, !good);
    assert.equal(h.show.check?.info.cue, null);
    assert.deepEqual(sfxNames(h.advance(4)), []);
    assert.equal(h.show.checkParlem, good, 'only a non-final hook schedules Parlem');
    assert.equal(replayJournal(journalOf(h.log)).claims.at(-1)?.revealed, 1);
  }
});

test('until the answer sounds, nothing the room hears, a projector is sent or a phone is told says which it is, at any song', () => {
  const cutShort = [false, true];
  for (const total of [4, 12]) for (const at of [0, 1, total - 1]) for (const early of cutShort) {
    /** The same Check, press by press, with the song at `at` right or wrong, up to its answer and after it. */
    const told = (landed: boolean) => {
      const h = flow(3, { env: { checkBeat: () => ({ bpm: 128, beatsPerBar: 4, downbeatAt: 0 }) } });
      const phones = new PublicProjector();
      landSongs(h, total === 4 ? 4 : 14);
      if (total === 12) h.send('claim', { cardId: card.id, kind: 'bingo' });
      else h.send('claim', { cardId: card.id });
      h.show.drumSeed = 1; // drawn afresh each time
      const run = h.show.check!;
      assert.equal(run.info.total, total);
      Object.assign(run, { songs: run.songs.map((s, i) => ({ ...s, landed: i !== at || landed })), until: landed ? total - 1 : at });
      run.info.suspenseIndices = [at];
      for (let k = 0; k < at; k++) h.send('checkNext', { claimId: 'cl-1', step: k });
      const heard = (out: readonly Effect[]) => {
        for (const e of out) if (e.type === 'emit') phones.ingest(e.message, h.env.nowMs());
        return [
          // What the engine alone knows until then: the answer, and the song it fetches after it.
          ...out.filter((e) => e.type !== 'emit').map((e) => (e.type === 'checkReveal' && e.step.suspense ? { ...e, nextSongId: null, step: { ...e.step, landed: null, sound: null } } : e)),
          ...out.flatMap((e) => (e.type === 'emit' ? [projectorMessage(e.message)] : [])),
          projectorState({ v: PROTOCOL_VERSION, ...h.show.snapshot() }),
          phones.project({ nowMs: h.env.nowMs(), edition: '2026', gameId: null, link: { online: true, sinceMs: 0 }, plan: null, notice: null, soundsDefault: true }),
        ];
      };
      const before = heard(h.send('checkNext', { claimId: 'cl-1', step: at }));
      assert.ok(h.show.check?.buildup);
      const { at: answerAt } = h.show.check.buildup;
      while (h.clock.t < answerAt - (early ? 0.6 : 0.07)) before.push(...heard(h.advance(0.025)));
      return { before, after: early ? heard(h.send('checkNext', { claimId: 'cl-1', step: at + 1 })) : heard(h.advance(0.1)) };
    };
    const [right, wrong] = [told(true), told(false)];
    assert.deepEqual(right.before, wrong.before, `song ${at + 1} of ${total}`);
    assert.notDeepEqual(right.after, wrong.after);
  }
});

test('a late tap meant to stop the heartbeat cannot cue a failure or reveal another song', () => {
  for (const good of [false, true]) {
    const h = flow();
    landSongs(h, good ? 4 : 3);
    h.send('claim', { cardId: good ? card.id : loser.id });
    h.send('checkNext', { claimId: 'cl-1', step: 0 });
    const answerAt = h.show.check!.buildup!.at;
    h.advance(answerAt - h.clock.t - 0.1);
    const tap = () => {
      const s = h.show.snapshot();
      return { v: 1, type: 'cmd', cmd: 'checkNext', reqId: 'tablet-' + s.seq, from: 'tablet',
        claimId: 'cl-1', step: 1, press: { atMs: s.atMs, revision: s.controls!.revision } };
    };
    const during = tap();
    h.advance(0.15);
    const justAnswered = tap();
    h.advance(0.5);
    for (const late of [during, justAnswered]) {
      const out = h.dispatch(late);
      assert.deepEqual(rejected(out), ['stalePress']);
      assert.deepEqual(sfxNames(out), []);
      assert.equal(h.show.check!.info.cue, null);
      assert.equal(h.show.check!.info.revealed.length, 1);
    }
    const fresh = h.dispatch(tap());
    assert.deepEqual(rejected(fresh), []);
    if (good) assert.equal(h.show.check!.info.revealed.length, 2);
    else assert.deepEqual(sfxNames(fresh), [FLOW.failureFanfare]);
  }
});

test('a press as the suspense runs out ends it, never the answer it was meant for', () => {
  const h = flow();
  landSongs(h, 3);
  h.send('claim', { cardId: loser.id });
  const press = () => h.send('checkNext', { claimId: 'cl-1', step: h.show.check!.info.revealed.length });
  press();
  h.until(() => !h.show.check?.buildup);
  assert.deepEqual(sfxNames(press()), [], 'before anyone could have heard the answer');
  assert.equal(h.show.check?.info.cue, null);
  h.advance(FLOW.check.suspense.latePressSec + 0.05);
  assert.deepEqual(sfxNames(press()), [FLOW.failureFanfare]);
});

test('two presses together end the suspense once: the second never skips the answer', () => {
  const h = flow();
  landSongs(h, 3);
  h.send('claim', { cardId: loser.id });
  const press = () => h.send('checkNext', { claimId: 'cl-1', step: h.show.check!.info.revealed.length });
  press();
  assert.ok(h.show.check?.buildup);
  h.advance(0.6);
  press();
  assert.equal(h.show.check?.buildup, null, 'the first ends it');
  h.advance(0.05);
  assert.deepEqual(sfxNames(press()), [], 'the second does nothing');
  assert.equal(h.show.check?.info.cue, null);
  h.advance(FLOW.check.suspense.latePressSec + 0.05);
  assert.deepEqual(sfxNames(press()), [FLOW.failureFanfare]);
});

test('the pause after a suspense takes no press that means something else: «Seguides», the remote\'s held A, a step back, a normal moment', () => {
  const LATE = FLOW.check.suspense.latePressSec;
  const start = () => {
    const h = flow();
    landSongs(h, 4);
    h.send('claim', { cardId: card.id });
    h.show.check!.info.suspenseIndices = [1];
    const press = () => h.send('checkNext', { claimId: 'cl-1', step: h.show.check!.info.revealed.length });
    press();
    h.advance(3);
    press();
    assert.ok(h.show.check?.buildup);
    return { h, press, revealed: () => h.show.check!.info.revealed.length };
  };
  // The first press after it that can mean the next song reveals it, whether the suspense ran out or a press ended it.
  for (const early of [false, true]) {
    const { h, press, revealed } = start();
    h.advance(early ? 0.7 : 0);
    if (early) press();
    else h.until(() => !h.show.check?.buildup);
    h.advance(LATE + 0.05);
    press();
    assert.equal(revealed(), 3, 'one press, one song');
  }
  // A held down (the remote): its press ends the suspense and its hold, 0.6 s on, reveals in a row by itself. The same
  // when that press came too soon and did nothing.
  for (const tooSoon of [false, true]) {
    const { h, press, revealed } = start();
    h.advance(0.7);
    press();
    if (tooSoon) press();
    h.advance(0.6);
    h.send('checkAuto', { on: true });
    h.until(() => revealed() === 3, FLOW.check.stepSec + FLOW.check.gapSec + 0.2);
    h.until(() => h.show.check?.info.cue === 'pass', 10);
  }
  // Enrere right after the answer, then «Destapa»: the step isn't the one just answered.
  const { h, press, revealed } = start();
  press();
  h.send('checkBack', { claimId: 'cl-1', step: 1 });
  press();
  assert.equal(revealed(), 2);
  assert.ok(h.show.check?.buildup, 'the suspense again');
});

test('skip, Back and pause cancel stale heartbeat outcomes and keep the presenter in control', () => {
  const h = flow();
  landSongs(h, 3);
  h.send('claim', { cardId: loser.id });
  const a = (step: number) => h.send('checkNext', { claimId: 'cl-1', step });
  a(0);
  h.send('checkBack', { claimId: 'cl-1', step: 0 });
  assert.deepEqual(sfxNames(h.advance(3)), [], 'Back cancels the unresolved miss');
  a(0);
  h.advance(0.4);
  h.send('pause', { on: true });
  assert.deepEqual(sfxNames(h.advance(3)), []);
  const resumed = h.send('pause', { on: false });
  assert.ok(find(resumed, 'checkReveal')?.step.suspense);
  assert.deepEqual(sfxNames(a(0)), [], 'a duplicate command for the previous step is ignored');
  const skipped = a(1);
  assert.deepEqual(sfxNames(skipped), ['buzzer']);
  assert.equal(h.show.check?.info.revealed[0].durationMs, 0);
  assert.equal(h.show.claims[0].cueNext, true);
  assert.equal(h.show.check?.info.cue, null);
  assert.deepEqual(sfxNames(h.advance(3)), []);
  assert.deepEqual(sfxNames(a(1)), [FLOW.failureFanfare]);
});
