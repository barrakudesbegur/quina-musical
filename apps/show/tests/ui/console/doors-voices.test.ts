// The doors on the console (the user, 4 Dec 2026): the time to the start, the next doors voice and how long until it,
// «Fes-la sonar ara» and «Repeteix», and a doors voice playing in «Ara sona» (logic/doors-voices.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AUTO_SOUNDS_DEFAULT, type ShowState } from '@quina/protocol';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { cueWhen, doorsVoicePlaying, nextVoice, repeatCue, startCountdown } from '../../../../console/logic/doors-voices.ts';
import { S } from '../../../../console/strings.ts';

const NOW = 1_800_000_000_000;
const MIN = 60_000;
const state = (name: string, patch: Partial<ShowState> = {}): ShowState => ({ ...FIXTURES[name](NOW).state, ...patch });
const off = (s: ShowState): ShowState => ({ ...s, game: { ...s.game, autoSounds: { ...AUTO_SOUNDS_DEFAULT, voices: false } } });

test('the start: whole minutes rounded up, as the Break ring counts; «Ara» at it; then how late, in the Drift chip\'s words', () => {
  assert.deepEqual(startCountdown(NOW + 42 * MIN, NOW), { kind: 'ahead', minutes: 42 });
  assert.deepEqual(startCountdown(NOW + 41 * MIN + 1000, NOW), { kind: 'ahead', minutes: 42 });
  assert.deepEqual(startCountdown(NOW + 1000, NOW), { kind: 'ahead', minutes: 1 }, 'the last minute is «1»');
  assert.deepEqual(startCountdown(NOW, NOW), { kind: 'now' });
  assert.deepEqual(startCountdown(NOW - 20_000, NOW), { kind: 'now' }, "the Drift chip's «a l'hora»");
  assert.deepEqual(startCountdown(NOW - 3 * MIN, NOW), { kind: 'late', drift: '+3 min' });
  assert.equal(S.before.startIn(42), "d'aquí a 42 min");
});

test('the next voice: due, counting down; waiting for a quiet moment and why; none left; switched off', () => {
  const doors = state('beforeVoices');
  assert.deepEqual(nextVoice(doors, NOW), { kind: 'due', cue: 'doors-15', atMs: NOW + 192_000, leftSec: 192 });
  assert.equal(S.voices.nextAt(S.voices.when(cueWhen('doors-15')), '5:45 pm'), '15 min · 5:45 pm');
  // Due: it waits while something else goes on (the engine's voiceQuiet), and says what.
  const due = { ...doors, voiceNext: { cue: 'doors-15' as const, atMs: NOW - 5000 } };
  assert.deepEqual(nextVoice(due, NOW), { kind: 'waiting', cue: 'doors-15', atMs: NOW - 5000, why: null });
  const why = (patch: Partial<ShowState>) => {
    const view = nextVoice({ ...due, ...patch }, NOW);
    return view.kind === 'waiting' ? view.why : view.kind;
  };
  assert.equal(why({ sceneParlem: true }), 'parlem');
  assert.equal(why({ pause: { sinceMs: NOW } }), 'pause');
  assert.equal(why({ voice: { cue: 'doors-30', sinceMs: NOW, durationMs: null } }), 'voice');
  assert.equal(why({ throwSong: { ...state('beforeThrow').throwSong!, playing: true } }), 'throw');
  assert.equal(why({ padHold: { effect: 'drumroll', sinceMs: NOW, intensity: 0 } }), 'drumroll');
  assert.deepEqual(nextVoice({ ...doors, voiceNext: null }, NOW), { kind: 'none' });
  assert.deepEqual(nextVoice(off(doors), NOW), { kind: 'off' }, 'off for the night: no countdown, no buttons');
});

test('«Repeteix»: the last doors cue that played, named as its recording says it; none before any, nor with the voices off', () => {
  assert.equal(repeatCue(state('beforeVoices')), 'doors-30');
  assert.equal(S.voices.repeatCue(S.voices.when(cueWhen('doors-30'))), 'Repeteix · 30 min');
  assert.equal(S.voices.when(cueWhen('doors-60')), '1 h');
  assert.equal(repeatCue(state('before')), null);
  assert.equal(repeatCue(off(state('beforeVoices'))), null);
});

test('a doors voice playing: which, and its progress; not the night\'s opening or the goodbye', () => {
  const playing = state('beforeVoicePlaying');
  assert.deepEqual(doorsVoicePlaying(playing, NOW), { cue: 'doors-15', elapsedSec: 12, durationSec: 25 });
  assert.deepEqual(doorsVoicePlaying({ voice: { cue: 'doors-5', sinceMs: NOW + 250, durationMs: null } }, NOW), { cue: 'doors-5', elapsedSec: 0, durationSec: null }, 'its lead not started yet');
  assert.equal(doorsVoicePlaying({ voice: { cue: 'doors-5', sinceMs: NOW - 40_000, durationMs: 27_200 } }, NOW)?.elapsedSec, 27, 'never past its end');
  assert.equal(doorsVoicePlaying({ voice: { cue: 'start', sinceMs: NOW, durationMs: null } }, NOW), null);
  assert.equal(doorsVoicePlaying(state('before'), NOW), null);
  assert.equal(S.voices.line(S.voices.when(cueWhen('doors-15'))), 'Portes · 15 min');
});
