// «Ara sona» in one line (D196, D199): what it names, and when it says the music is far down.
import { test } from 'node:test';
import type { ShowState } from '@quina/protocol';
import assert from 'node:assert/strict';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { flowOf } from '../../../../../packages/ui/flow.ts';
import { celebrationBed, holdMusicNamed, lineStatus, nowLine, nowPanels, soloThrow } from '../../../../console/logic/now-line.ts';
import { nowRing } from '../../../../console/logic/now-ring.ts';
import { LINE_LOOKS, RING_LOOKS } from '../../../../console/ring-looks.ts';
import { S } from '../../../../console/strings.ts';

const NOW = 1_800_000_000_000;
const lineOf = (name: string, instead: 'hold' | 'error' | null = null) => {
  const state = FIXTURES[name](NOW).state;
  return nowLine(state, flowOf(state).scene, instead);
};

test('in play it names the round\'s song, at its level', () => {
  const view = lineOf('play');
  assert.equal(view.sound.kind, 'song');
  assert.equal(view.low, false);
});

test('in a Check the music from before it is named, far down (D118, D191)', () => {
  const view = lineOf('check');
  assert.equal(view.low, true);
  assert.notEqual(view.sound.kind, 'none');
});

test("an intro's track is named, from the intro through its Shuffle; never over a song", () => {
  const introTrack = { title: 'Coconut Mall', artist: 'Ryo Nagamatsu', cover: null };
  const named = { kind: 'playlist', title: 'Coconut Mall', artist: 'Ryo Nagamatsu', cover: null };
  for (const name of ['openingIntro', 'shuffle']) assert.deepEqual(nowLine({ ...FIXTURES[name](NOW).state, introTrack }, 'roundStart', null).sound, named, name);
  assert.equal(nowLine({ ...FIXTURES.play(NOW).state, introTrack }, 'play', null).sound.kind, 'song');
});

/** The line's indicator for a fixture, as NowLine reads it (its ring from the same state). */
const statusOf = (name: string, patch: (s: ShowState) => ShowState = (s) => s) => {
  const state = patch(FIXTURES[name](NOW).state);
  const flow = flowOf(state);
  const ring = nowRing({ state, flow, nowMs: NOW, lastSec: 3 });
  return lineStatus(nowLine(state, flow.scene, null), ring.state);
};

test("the indicator at the line's right (Q3): the play status, no text; in a Check, the music far down instead of «baixa, d'abans de la comprovació»", () => {
  assert.equal(statusOf('check'), 'low', 'a Check over the music from before it');
  assert.equal(statusOf('play'), 'auto', 'Cerca over play: the countdown, as the big ring');
  assert.equal(statusOf('stay'), 'stay', "the claim pad's Aguanta");
  assert.equal(statusOf('hold'), 'talk');
  assert.equal(statusOf('pause'), 'paused');
  assert.equal(statusOf('checkCuePass', (s) => ({ ...s, current: null, celebration: null, check: { ...s.check!, music: { mood: 'celebration', track: null, low: false } } })), 'checking', 'a track at its level: the Check, as the ring says');
  assert.equal(statusOf('before'), null, 'only waiting: no indicator (its centre would be a dash)');
  // Its looks: the big ring's own, and the low one, the Hold's cyan round a speaker; its words are only spoken.
  assert.deepEqual(LINE_LOOKS.stay, RING_LOOKS.stay);
  assert.deepEqual(LINE_LOOKS.low, { arc: 'full', color: 'cyan', face: 'icon', icon: 'speaker' });
  assert.match(S.nowLine.low, /baixa/);
});

test('a throw song playing over the break music comes first; stopped, the break music is named again', () => {
  const thrown = FIXTURES.intervalThrow(NOW).state.throwSong!;
  assert.deepEqual(lineOf('intervalThrow').sound, { kind: 'throw', song: 'throw', title: thrown.title, artist: thrown.artist, cover: thrown.cover }, 'with its cover (F48)');
  assert.deepEqual(lineOf('intervalThrowStopped').sound, { kind: 'playlist', title: 'Last Christmas', artist: 'Wham!', cover: '/intervalcovers/breaks/last-christmas-wham.jpg' });
  assert.equal(lineOf('afterStorm').sound.kind, 'throw');
});

test('the playlist is named once its track is known, with its cover (F23); before that, what plays instead or the song', () => {
  assert.deepEqual(lineOf('interval').sound, { kind: 'playlist', title: 'Last Christmas', artist: 'Wham!', cover: '/intervalcovers/breaks/last-christmas-wham.jpg' });
  assert.deepEqual(lineOf('afterMusic').sound, { kind: 'playlist', title: 'Feliz Navidad', artist: 'José Feliciano', cover: '/intervalcovers/breaks/feliz-navidad-jose-feliciano.jpg' });
  assert.deepEqual(lineOf('intervalPausa').sound, { kind: 'playlist', title: 'Snowman', artist: 'Sia', cover: null }, 'a track whose file has none: the music tile');
  assert.deepEqual(lineOf('after').sound, { kind: 'none' });
  assert.deepEqual(lineOf('stay', 'hold').sound, { kind: 'music', music: 'hold' });
  assert.deepEqual(lineOf('checkFailed', 'error').sound, { kind: 'music', music: 'error' });
});

const panelsOf = (name: string) => {
  const state = FIXTURES[name](NOW).state;
  return nowPanels(state, flowOf(state).scene);
};

test('one «Ara sona» at the doors: the playlist\'s when one plays, else NowPlaying', () => {
  assert.deepEqual(panelsOf('before'), { music: false, song: true });
  assert.deepEqual(panelsOf('beforeMusic'), { music: true, song: false }, 'never «No sona cap cançó» beside the music');
  assert.deepEqual(panelsOf('interval'), { music: true, song: false });
  assert.deepEqual(panelsOf('play'), { music: false, song: true });
});

test('a round\'s Shuffle looks like the play screen after it (F60): NowPlaying too; its intro does not', () => {
  assert.equal(panelsOf('shuffle').song, true);
  assert.equal(panelsOf('roundStart').song, false, 'introduced: the prizes to announce');
});

test('at the doors NowPlaying names «Llançament» playing on its own; over a playlist IntervalMusic does', () => {
  const doors = FIXTURES.beforeThrow(NOW).state;
  assert.equal(soloThrow(doors, null)?.title, doors.throwSong!.title);
  assert.equal(soloThrow(FIXTURES.intervalThrow(NOW).state, null), null);
  assert.equal(soloThrow(FIXTURES.before(NOW).state, null), null, 'nothing thrown');
  assert.equal(soloThrow(doors, 'hold'), null, 'hold music names itself');
  assert.equal(soloThrow({ ...doors, throwSong: { ...doors.throwSong!, playing: false } }, null), null, 'stopped: nothing plays');
});

test("a Celebration names its own music once its song has gone: the Winning song, or the victory track", () => {
  // The engine's state in a Celebration (show.ts startCelebrationMusic): no `current`, the Celebration's music in `celebration`.
  const line = FIXTURES.celebration(NOW).state;
  const winning = line.landings.at(-1)!;
  const gone = { ...line, current: null, celebration: { ...line.celebration!, winningSongId: winning.songId } };
  const sound = { kind: 'song', songId: winning.songId, title: winning.title, artist: winning.artist };
  assert.deepEqual(nowLine(gone, 'celebration', null).sound, sound, 'never «No sona cap cançó» while it loops');
  assert.deepEqual(celebrationBed(gone), sound);
  const old = { ...gone, landings: [] };
  const songs = new Map([[winning.songId, { id: winning.songId, title: winning.title, artist: winning.artist }]]);
  assert.deepEqual(celebrationBed(old, { songs, cards: new Map(), cardTypes: null }), sound);
  const bingo = FIXTURES.celebrationBingo(NOW).state;
  assert.deepEqual(nowLine({ ...bingo, current: null }, 'celebration', null).sound, { kind: 'music', music: 'victory' });
  // While the song before it is still current, that song; a Winning song no landing names, nothing.
  assert.equal(nowLine({ ...gone, current: line.current }, 'celebration', null).sound.kind, 'song');
  assert.equal(celebrationBed({ ...gone, current: line.current }), null);
  assert.equal(celebrationBed({ ...gone, celebration: { ...gone.celebration, winningSongId: 9999 } }), null);
  assert.equal(celebrationBed({ ...gone, celebration: null }), null);
});

test("the Celebration's victory track is named with its cover once the engine says which (F23), as the Break's tracks are", () => {
  const bingo = FIXTURES.celebrationBingo(NOW).state;
  const track = { title: 'Grand Prix - 1st Place', artist: 'Ryu Nagamatsu & Asuka Ohta', cover: '/holdcovers/mkwii-grand-prix-1st-place.jpg' };
  const playing = { ...bingo, current: null, celebration: { ...bingo.celebration!, track } };
  assert.deepEqual(nowLine(playing, 'celebration', null).sound, { kind: 'playlist', ...track });
  assert.deepEqual(celebrationBed({ ...playing, celebration: { ...playing.celebration, track: { ...track, artist: null, cover: null } } }), { kind: 'playlist', title: track.title, artist: '', cover: null });
  assert.deepEqual(celebrationBed({ ...bingo, current: null }), { kind: 'music', music: 'victory' }, 'not started yet: «Música de celebració»');
});

test("the last card's plaque names the victory track «Celebrem!» started in the fanfare's place, at its level (F77): never «No sona cap cançó», never far down", () => {
  // The engine's state on that plaque (show.ts checkMusic): the Check at its pass cue, no Celebration and no song yet.
  const check = FIXTURES.checkCuePass(NOW).state;
  const plaque = { ...check, current: null, celebration: null };
  const track = { title: 'Grand Prix - 1st Place', artist: 'Ryu Nagamatsu & Asuka Ohta', cover: '/holdcovers/mkwii-grand-prix-1st-place.jpg' };
  const named = { ...plaque, check: { ...plaque.check!, music: { mood: 'celebration' as const, track, low: false } } };
  assert.deepEqual(nowLine(named, 'check', null), { sound: { kind: 'playlist', ...track }, low: false });
  // Started, the runtime not having said which yet: «Música de celebració», still not far down.
  assert.deepEqual(nowLine({ ...plaque, check: { ...plaque.check!, music: { mood: 'celebration', track: null, low: false } } }, 'check', null), { sound: { kind: 'music', music: 'victory' }, low: false });
  // A plaque whose fanfare plays (a track without its own): the revealed song plays on, the round's song far down.
  assert.deepEqual(nowLine(check, 'check', null), { sound: { kind: 'song', songId: check.current!.songId, title: check.current!.title, artist: check.current!.artist }, low: true });
});

test("a fail song with its own fanfare, in at its level on the fail cue (F77): named, never «Música d'espera», never far down", () => {
  // The engine's state on that cue: the Check's ✗, Hold music (the fail song) instead of the round's song.
  const fail = FIXTURES.checkCueFail(NOW).state;
  const cued = { ...fail, current: null, holdMusic: true };
  const track = { title: 'Grand Prix - Low Place', artist: 'Ryu Nagamatsu & Asuka Ohta', cover: '/holdcovers/mkwii-grand-prix-low-place.jpg' };
  // The ring calls Hold music in a Check «Música d'espera» ('hold'): the Check's own music comes first.
  assert.deepEqual(nowLine({ ...cued, check: { ...cued.check!, music: { mood: 'error', track, low: false } } }, 'check', 'hold'), { sound: { kind: 'playlist', ...track }, low: false });
  // Not named yet, or a fail song whose file has no title: «Música d'error».
  assert.deepEqual(nowLine({ ...cued, check: { ...cued.check!, music: { mood: 'error', track: null, low: false } } }, 'check', 'hold'), { sound: { kind: 'music', music: 'error' }, low: false });
  // Under the next Check, from its first reveal: far down.
  assert.deepEqual(nowLine({ ...cued, check: { ...cued.check!, music: { mood: 'error', track, low: true } } }, 'check', 'hold').low, true);
});

test('a late Claim during a Celebration on the victory track: its Check names that track, at its real level (F77)', () => {
  const check = FIXTURES.check(NOW).state;
  const track = { title: 'Grand Prix - 1st Place', artist: 'Ryu Nagamatsu & Asuka Ohta', cover: '/holdcovers/mkwii-grand-prix-1st-place.jpg' };
  // The engine's state then: no Celebration (it waits for the Check) and no song: before, «baixa · No sona cap cançó».
  const over = (low: boolean) => ({ ...check, current: null, celebration: null, check: { ...check.check!, music: { mood: 'celebration' as const, track, low } } });
  assert.deepEqual(nowLine(over(false), 'check', null), { sound: { kind: 'playlist', ...track }, low: false }, 'nothing revealed yet: at its level');
  assert.deepEqual(nowLine(over(true), 'check', null), { sound: { kind: 'playlist', ...track }, low: true }, 'from the first reveal: far down');
});

test("the round's Hold after a fail names its fail song once the room hears it (F77), as NowPlaying does; «Música d'error» until then", () => {
  // The engine's state then: the round in its fail Hold, the fail song instead of the round's song.
  const hold = FIXTURES.hold(NOW).state;
  const held = { ...hold, current: null, hold: { ...hold.hold!, reason: 'checkFailed' as const, holdMusic: true } };
  const track = { title: 'Grand Prix - Low Place', artist: 'Ryu Nagamatsu & Asuka Ohta', cover: '/holdcovers/mkwii-grand-prix-low-place.jpg' };
  const named = { ...held, holdMusic: true, holdMusicTrack: track };
  assert.deepEqual(nowLine(named, 'play', 'error'), { sound: { kind: 'playlist', ...track }, low: false });
  assert.deepEqual(holdMusicNamed(named, 'error'), track, "NowPlaying's name and cover");
  assert.deepEqual(nowLine({ ...named, holdMusicTrack: null }, 'play', 'error').sound, { kind: 'music', music: 'error' }, 'not heard yet, or no title');
  assert.deepEqual(nowLine({ ...named, holdMusicTrack: undefined }, 'play', 'error').sound, { kind: 'music', music: 'error' }, 'an older engine');
  // Pausa's own set plays then (the engine sends none; the ring's «pause» never takes a fail song's name), nor without Hold music.
  assert.equal(holdMusicNamed(named, 'pause'), null);
  assert.equal(holdMusicNamed(named, null), null);
});

test("a Celebration's music still playing with no Celebration on (a cancelled Spin built out of it, D367) is named, never «No sona cap cançó» (the 0.1.8 verify)", () => {
  // The engine's state after a Line's Celebration, its Next and Parlem during the Spin: the round in a Hold, no song, no
  // Celebration, and `celebrationMusicPlaying` saying what plays.
  const hold = FIXTURES.hold(NOW).state;
  const held = { ...hold, current: null, celebration: null, hold: { ...hold.hold!, reason: 'cancel' as const } };
  const track = { title: 'Grand Prix - 1st Place', artist: 'Ryu Nagamatsu & Asuka Ohta', cover: '/holdcovers/mkwii-grand-prix-1st-place.jpg' };
  assert.deepEqual(nowLine({ ...held, celebrationMusicPlaying: { music: 'victory', winningSongId: null, track } }, 'play', null).sound, { kind: 'playlist', ...track });
  assert.deepEqual(nowLine({ ...held, celebrationMusicPlaying: { music: 'victory', winningSongId: null, track: null } }, 'play', null).sound, { kind: 'music', music: 'victory' }, 'not heard yet: «Música de celebració»');
  const winning = held.landings.at(-1)!;
  assert.deepEqual(celebrationBed({ ...held, celebrationMusicPlaying: { music: 'winningSong', winningSongId: winning.songId, track: null } }), { kind: 'song', songId: winning.songId, title: winning.title, artist: winning.artist }, "the Winning song, named as the song");
  // Nothing playing (an older engine sends no field): as before.
  assert.deepEqual(nowLine({ ...held, celebrationMusicPlaying: null }, 'play', null).sound, { kind: 'none' });
  assert.deepEqual(nowLine(held, 'play', null).sound, { kind: 'none' });
});

test("in a Check during Pausa the Pausa set's track plays at its own level: no «baixa» (the 0.1.9 verify)", () => {
  // A show restarted mid-Check comes back in Pausa (D366): its set plays, named, not under the Check's duck.
  const check = FIXTURES.check(NOW).state;
  const paused = { ...check, pause: { sinceMs: NOW - 5000, overlay: true }, intervalMusic: { set: 'pausa' as const, track: { title: 'Snowman', artist: 'Sia', cover: null } } };
  assert.deepEqual(nowLine(paused, 'check', null), { sound: { kind: 'playlist', title: 'Snowman', artist: 'Sia', cover: null }, low: false });
  // Pausa over: the music from before the Check, far down again.
  assert.equal(nowLine({ ...paused, pause: null, intervalMusic: null }, 'check', null).low, true);
});
