// The night's first intro in two steps: the Welcome (the presenters introduce themselves and explain the game: no round
// named, no prizes), then round 1's prizes, as every later round's intro. And a track of its own for each intro
// (intro-music.json): what the machine asks for, the mapping, and the pick for an intro that names none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkCommand, introMusicOf, makeCommand, namedIntroTracks, NO_INTRO_MUSIC, outOfPlayOf, pickIntroTrack, replayJournal, roundOnScreen, sceneAllows, type JournalEntry } from '@quina/protocol';
import { FLOW } from '../engine/src/config.ts';
import type { Effect, EffectOf, EffectType } from '../engine/src/show/show.ts';
import { seededRandom } from '../engine/src/rng.ts';
import { dataTest } from './support/data.ts';
import { setup, type Harness } from './support/harness.ts';

const find = <T extends EffectType>(effects: readonly Effect[], type: T) => effects.find((e): e is EffectOf<T> => e.type === type);
const rejected = (effects: readonly Effect[]) => effects.filter((e) => e.type === 'reject').map((e) => e.reason);
const journalOf = (effects: readonly Effect[]): JournalEntry[] => effects.flatMap((e) => (e.type === 'journal' ? [e.entry] : []));
const revealed = (h: Harness) => h.show.snapshot().prizes?.revealed.map((r) => r.round);

function doors(): Harness {
  const h = setup({ seed: 4, settings: { autoAdvance: false }, shuffled: false });
  h.send('unlock');
  h.advance(1);
  return h;
}
/** The Game as a restarted laptop, another laptop or the cloud reads it: from its journal alone. */
const restarted = (h: Harness, startSec: number) => {
  const r = setup({ seed: 4, restore: replayJournal(journalOf(h.log)), startSec });
  assert.deepEqual(r.show.record(), h.show.record());
  return r;
};

dataTest('«Començar la nit» opens the Welcome: its own music, no round named, no prizes, and only the prizes or the doors from there', () => {
  const h = doors();
  const opened = h.send('roundIntro', { number: 1, welcome: true });
  assert.deepEqual(rejected(opened), []);
  assert.equal(find(opened, 'introMusic')?.moment, 'welcome');
  const s = h.show.snapshot();
  assert.deepEqual([s.scene, s.intro?.round, s.intro?.welcome, s.intro?.afterDoors], ['roundStart', 1, true, true]);
  assert.deepEqual(revealed(h), [], "round 1's prizes stay locked");
  assert.equal(roundOnScreen(s), null, 'the screens name the night, as at the doors');
  assert.equal(outOfPlayOf(s)?.next?.number, 1, 'the cards sold count for round 1');
  // The prizes come before the Shuffle.
  assert.deepEqual(rejected(h.send('newRound')), ['wrongScene']);
  assert.deepEqual(rejected(h.send('next')), ['wrongScene']);
  assert.deepEqual(rejected(h.send('roundIntro', { welcome: true })), ['invalid'], 'the Welcome opens the night once');
  assert.equal(h.show.snapshot().intro?.welcome, true);
});

dataTest("then the prizes: round 1's intro as it always was, its own music over the Welcome's, then the Shuffle", () => {
  const h = doors();
  h.send('roundIntro', { welcome: true });
  const since = h.show.snapshot().intro!.sinceMs;
  h.advance(200);
  const on = h.send('roundIntro', { number: 1 });
  assert.deepEqual(rejected(on), []);
  assert.equal(find(on, 'introMusic')?.moment, 1);
  const s = h.show.snapshot();
  assert.deepEqual([s.scene, s.intro?.round, s.intro?.welcome], ['roundStart', 1, undefined]);
  assert.deepEqual(revealed(h), [1]);
  assert.equal(roundOnScreen(s)?.number, 1);
  assert.equal(s.intro?.sinceMs, since, 'one intro, from the Welcome on');
  assert.deepEqual(rejected(h.send('roundIntro', { number: 1 })), ['wrongScene'], 'no third step');
  const shuffle = h.send('newRound');
  assert.deepEqual(rejected(shuffle), []);
  assert.equal(find(shuffle, 'introMusic'), undefined, "the round's music goes on under the Shuffle");
  h.advance(FLOW.shuffleSec + 0.1);
  assert.equal(h.show.scene, 'play');
});

dataTest('Enrere goes back a step: from the prizes to the Welcome, from the Welcome to the doors, and forward again', () => {
  const h = doors();
  h.send('roundIntro', { welcome: true });
  h.advance(60);
  h.send('roundIntro', {});
  const toWelcome = h.send('back');
  assert.deepEqual(rejected(toWelcome), []);
  assert.equal(h.show.snapshot().intro?.welcome, true);
  assert.equal(find(toWelcome, 'introMusic')?.moment, 'welcome');
  assert.deepEqual(revealed(h), [1], 'the phones have seen them');
  const toDoors = h.send('back');
  assert.equal(h.show.scene, 'before');
  assert.equal(find(toDoors, 'intervalMusic')?.doors, true);
  assert.deepEqual(rejected(h.send('back')), ['wrongScene']);
  const again = h.send('roundIntro', { welcome: true });
  assert.deepEqual(rejected(again), []);
  assert.equal(h.show.snapshot().intro?.sinceMs, h.show.sceneSinceMs, 'a new start');
  h.send('roundIntro', {});
  assert.deepEqual(rejected(h.send('newRound')), []);
});

dataTest('a restart, a laptop swap and the cloud come back to the same step, with its music and its way on and back', () => {
  const h = doors();
  h.send('roundIntro', { welcome: true });
  h.advance(30);
  const atWelcome = restarted(h, 45);
  assert.equal(find(atWelcome.send('unlock'), 'introMusic')?.moment, 'welcome');
  assert.deepEqual(atWelcome.show.snapshot().intro, h.show.snapshot().intro);
  assert.deepEqual(rejected(atWelcome.send('newRound')), ['wrongScene']);
  assert.deepEqual(rejected(atWelcome.send('roundIntro', {})), []);

  h.send('roundIntro', {});
  const atPrizes = restarted(h, 45);
  assert.equal(find(atPrizes.send('unlock'), 'introMusic')?.moment, 1);
  assert.deepEqual(atPrizes.show.snapshot().intro, h.show.snapshot().intro);
  atPrizes.send('back');
  assert.equal(atPrizes.show.snapshot().intro?.welcome, true);
});

dataTest("the night's times count the first intro from its Welcome", () => {
  const h = doors();
  h.send('roundIntro', { welcome: true });
  const since = h.show.snapshot().intro!.sinceMs;
  h.advance(240);
  const end = () => h.show.snapshot().schedule.gameEndMs;
  const before = end()!;
  h.send('roundIntro', {});
  assert.ok(Math.abs(end()! - before) < 1000, 'the prizes start no new intro');
  h.advance(60);
  h.send('newRound');
  assert.equal(h.show.snapshot().schedule.played?.[0]?.startMs, since);
});

dataTest("the state names an intro's track once the room hears it, until the first Spin, never another moment's", () => {
  const h = doors();
  h.send('roundIntro', { welcome: true });
  assert.equal(h.show.snapshot().introTrack, null);
  h.show.holdTrack('intro', { title: 'Parasail Minigame', artist: null, cover: null });
  assert.equal(h.show.snapshot().introTrack?.title, 'Parasail Minigame');
  h.send('roundIntro', {});
  assert.equal(h.show.snapshot().introTrack, null, "round 1's isn't heard yet");
  h.show.holdTrack('intro', { title: 'Coconut Mall', artist: null, cover: null });
  h.send('newRound');
  assert.equal(h.show.snapshot().introTrack?.title, 'Coconut Mall', 'it plays on under the Shuffle');
  h.advance(FLOW.shuffleSec + 0.1);
  h.send('next');
  h.until(() => h.show.transition !== null);
  assert.equal(h.show.snapshot().introTrack, null);
});

test('the rules: at the Welcome only the prizes and Enrere; `welcome` is a boolean', () => {
  const at = { scene: 'roundStart', introduced: true, celebrating: null, paused: false, introAfterDoors: true } as const;
  assert.deepEqual([sceneAllows('roundIntro', { ...at, introWelcome: true }), sceneAllows('newRound', { ...at, introWelcome: true }), sceneAllows('back', { ...at, introWelcome: true })], [true, false, true]);
  assert.deepEqual([sceneAllows('roundIntro', at), sceneAllows('newRound', at), sceneAllows('back', at)], [false, true, true]);
  assert.equal(checkCommand(makeCommand('roundIntro', { welcome: true })).ok, true);
  assert.equal(checkCommand({ ...makeCommand('roundIntro', {}), welcome: 1 }).ok, false);
});

test('intro-music.json: each intro plays its own track; one with none, a track no intro names, never the last heard', () => {
  const music = introMusicOf({ files: [], introMusic: { welcome: 'a', rounds: { 1: 'b', 2: 'gone', 6: 'c' } } });
  assert.deepEqual(namedIntroTracks(music).sort(), ['a', 'b', 'c', 'gone']);
  const tracks = ['a', 'b', 'c', 'x', 'y'];
  const random = seededRandom(3);
  const pick = (moment: 'welcome' | number, last: string | null, from = tracks) => pickIntroTrack(music, moment, from, { last, random });
  assert.deepEqual([pick('welcome', 'a'), pick(1, null), pick(6, 'c')], ['a', 'b', 'c'], 'its own, whatever played last');
  for (let k = 0; k < 20; k++) {
    assert.ok(['x', 'y'].includes(pick(3, null)!), 'a round with none');
    assert.ok(['x', 'y'].includes(pick(2, null)!), 'one whose track is missing');
    assert.equal(pick(4, 'x'), 'y', 'never the last heard');
    assert.ok(['b', 'c'].includes(pick(3, 'a', ['a', 'b', 'c'])!), "every track is some intro's: any but the last heard");
  }
  assert.equal(pick(3, 'a', ['a']), 'a');
  assert.equal(pick(3, null, []), null);
  for (const none of [null, {}, { introMusic: null }, { introMusic: [] }, { introMusic: { welcome: '', rounds: 'x' } }]) assert.deepEqual(introMusicOf(none), NO_INTRO_MUSIC);
});
