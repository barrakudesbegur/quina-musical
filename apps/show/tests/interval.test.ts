// The Interval playlist: the Game's order, the handover plan (echo-out on a downbeat, the next track rising or
// opening up into it), the track contract, and how the show state machine drives it (intervalSkip, the volume,
// the track in the state, the scene rules) plus the "Hold music off" setting.
import { dataTest as test } from './support/data.ts';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { AUTO_SOUNDS_DEFAULT, FADER_MAX_PERCENT, unityVolumes, INTERVAL_END_MAX_SEC, VOLUME_DEFAULTS, autoSoundsOf, checkCommand, checkGamePlan, replayJournal, sceneAllows, volumeDb, type JournalEntry, type SceneContext } from '@quina/protocol';
import { FLOW, HOLD, INTERVAL, INTRO, PAUSA } from '../engine/src/config.ts';
import { checkIntervalTrack, intervalCoverUrl, intervalSlugs, intervalTrackProblems, type IntervalTrack } from '../engine/src/interval/tracks.ts';
import {
  gameSeed,
  loopGrid,
  naturalHandoverSec,
  orderCycle,
  planHandover,
  temposMatch,
  trackAt,
  trackGrid,
  valueAt,
  type Handover,
  type HandoverRequest,
} from '../engine/src/interval/plan.ts';
import type { Effect, EffectOf, EffectType } from '../engine/src/show/show.ts';
import { setup, type Harness } from './support/harness.ts';
import { OUT } from '../relay/repertoire.ts';

const find = <T extends EffectType>(effects: readonly Effect[], type: T) => effects.find((e): e is EffectOf<T> => e.type === type);
const rejected = (effects: readonly Effect[]) => effects.filter((e) => e.type === 'reject').map((e) => e.reason);
const journalOf = (effects: readonly Effect[]): JournalEntry[] => effects.flatMap((e) => (e.type === 'journal' ? [e.entry] : []));
const EPS = 1e-9;

interface TrackShape {
  first?: number;
  startSec?: number;
  endSec?: number;
  fadeStartSec?: number;
  beatsPerBar?: number;
}

/** A synthetic track: `bpm` in 4/4, downbeats from `first` to its end. */
function track(slug: string, bpm: number, shape: TrackShape = {}): IntervalTrack {
  const { first = 0.5, startSec = 0.2, endSec = 180, beatsPerBar = 4 } = shape;
  const fadeStartSec = shape.fadeStartSec ?? endSec - 2;
  const durationSec = endSec + 1;
  const beat = 60 / bpm;
  const beats: number[] = [];
  for (let t = first; t <= durationSec; t += beat) beats.push(Math.round(t * 1e4) / 1e4);
  const downbeats = beats.filter((_, i) => i % beatsPerBar === 0);
  return {
    slug, title: slug, artist: 'Test', position: null, sampleRate: 48000, durationSec,
    tempo: { bpm, beatsPerBar }, beats, downbeats,
    edges: { startSec, endSec, fadeStartSec, firstDownbeatSec: first }, gainToTargetDb: 0, cover: false,
  };
}

/** Every automation time is at or after `now`, ramps never touch 0 exponentially, and the music never drops out. */
function assertSound(h: Handover, now: number, { fromSilence = false } = {}) {
  for (const a of h.automation) assert.ok(a.at >= now - EPS, `${a.target} at ${a.at} before now ${now}`);
  for (const a of h.automation.filter((x) => x.curve === 'exp')) {
    const before = h.automation.filter((x) => x.target === a.target && x.at <= a.at && x !== a).at(-1);
    assert.ok(a.value > 0 && (before?.value ?? 1) > 0, `${a.target}: an exponential ramp through 0`);
  }
  if (fromSilence) return;
  // Before the one the outgoing music plays dry; from the one the incoming track is up.
  for (let t = now; t <= h.at + 4; t += 0.005) {
    const out = valueAt(h.automation, 'out.gain', t, 1);
    const inc = t >= h.incoming.startAt ? valueAt(h.automation, 'in.gain', t, 0) : 0;
    assert.ok(out + inc >= 0.99, `silence at ${t.toFixed(3)} (out ${out.toFixed(3)}, in ${inc.toFixed(3)}), the one at ${h.at.toFixed(3)}`);
  }
  assert.equal(valueAt(h.automation, 'out.gain', h.at + INTERVAL.cutSec + 0.001, 1), 0, 'the outgoing music is cut on the one');
  assert.ok(valueAt(h.automation, 'echo.send', h.at - 0.001, 0) > 0.99, 'its last beat goes into the echo');
  assert.equal(valueAt(h.automation, 'echo.send', h.at + INTERVAL.cutSec + 0.001, 1), 0, 'and nothing after it');
}

/** The incoming track's anchor sounds exactly on the one. */
function assertOnTheOne(h: Handover) {
  assert.ok(Math.abs(h.incoming.startAt + (h.incoming.anchorSec - h.incoming.offsetSec) - h.at) < 1e-9);
  assert.ok(h.incoming.offsetSec >= 0);
}

// ---------------------------------------------------------------------------------------------- the order
test('the order: every track once per cycle, no repeat across cycles, the same for the same Game', () => {
  // 50 and 37: the 2026 Descans and Pausa sets (data/out/interval), every track reachable in each pass.
  for (const count of [1, 2, 5, 17, 37, 50]) {
    const seed = gameSeed(`g-2026-11-24-${count}`);
    const played = Array.from({ length: count * 4 }, (_, cursor) => trackAt(count, seed, cursor));
    for (let cycle = 0; cycle < 4; cycle++) {
      assert.deepEqual([...played.slice(cycle * count, (cycle + 1) * count)].sort((a, b) => a - b), [...Array(count).keys()], `count ${count}, cycle ${cycle}`);
    }
    if (count > 1) for (let i = 1; i < played.length; i++) assert.notEqual(played[i], played[i - 1], `count ${count}: a repeat at ${i}`);
    assert.deepEqual(orderCycle(count, seed, 2), played.slice(2 * count, 3 * count));
  }
  const a = Array.from({ length: 17 }, (_, i) => trackAt(17, gameSeed('g-a'), i));
  const b = Array.from({ length: 17 }, (_, i) => trackAt(17, gameSeed('g-b'), i));
  assert.notDeepEqual(a, b, 'another Game, another order');
  assert.equal(gameSeed('g-a'), gameSeed('g-a'));
  assert.throws(() => trackAt(0, 1, 0));
});

// ---------------------------------------------------------------------------------------------- grids
test('a looping buffer keeps its downbeats across the wrap; tempos match after folding', () => {
  // 4 bars of 2 s between 10 s and 18 s of the buffer, started at t = 100.
  const grid = loopGrid({ startAt: 100, offsetSec: 0, loopStartSec: 10, loopEndSec: 18, bars: 4, beatsPerBar: 4 });
  assert.ok(grid);
  assert.equal(grid.beatSec, 0.5);
  assert.ok(Math.abs((grid.downbeatAfter(100) ?? 0) - 100) < EPS, 'the intro is on the same bars');
  assert.ok(Math.abs((grid.downbeatAfter(100.1) ?? 0) - 102) < EPS);
  assert.ok(Math.abs((grid.downbeatAfter(117.5) ?? 0) - 118) < EPS, 'the loop end is the loop start, a downbeat');
  assert.ok(Math.abs((grid.downbeatAfter(118.5) ?? 0) - 120) < EPS, 'after the wrap (position 10.5): the next bar at 12');
  assert.ok(Math.abs((grid.downbeatAfter(100 + 8 * 18 + 1) ?? 0) - (100 + 8 * 18 + 2)) < EPS, 'many wraps later');
  // A hook loop that starts at its pickup (the Winning song's): offset 41.6, loop 42–58, 8 bars.
  const hook = loopGrid({ startAt: 5, offsetSec: 41.6, loopStartSec: 42, loopEndSec: 58, bars: 8, beatsPerBar: 4 });
  assert.ok(hook && Math.abs((hook.downbeatAfter(5) ?? 0) - 5.4) < EPS);
  assert.equal(loopGrid({ startAt: 0, offsetSec: 0, loopStartSec: 1, loopEndSec: 1, bars: 4, beatsPerBar: 4 }), null);

  const t = track('a', 120);
  const g = trackGrid(t, 50, 0.5);
  assert.ok(Math.abs((g.downbeatAfter(50.1) ?? 0) - 52) < EPS, 'a track from its first downbeat: bars every 2 s');
  assert.equal(g.downbeatAfter(50 + 200), null, 'none after its sound ends');

  assert.ok(temposMatch(120, 121));
  assert.ok(temposMatch(140, 71), 'double time folds');
  assert.ok(!temposMatch(120, 100));
  assert.ok(!temposMatch(0, 100));
});

// ---------------------------------------------------------------------------------------------- the natural handover
test('a track hands over on a downbeat 8–12 s before its sound ends, preferring a phrase start, never into a long fade', () => {
  const t = track('a', 120, { first: 0.5, endSec: 180, fadeStartSec: 179 });
  const x = naturalHandoverSec(t);
  assert.ok(t.downbeats.includes(x), 'on a downbeat');
  assert.ok(x >= 180 - 12 && x <= 180 - 8, `in the window: ${x}`);
  assert.equal((t.downbeats.indexOf(x) - t.downbeats.indexOf(0.5)) % INTERVAL.phraseBars, 0, 'on a phrase');
  // A long fade: no later than a second into it.
  const fading = track('b', 90, { first: 1, endSec: 200, fadeStartSec: 170 });
  const y = naturalHandoverSec(fading);
  assert.ok(fading.downbeats.includes(y) && y <= 171 + EPS && y >= 167 - EPS, `before the fade: ${y}`);
  // No grid: the latest moment.
  assert.equal(naturalHandoverSec({ ...t, downbeats: [], edges: { ...t.edges, firstDownbeatSec: null } }), 172);
  // A short track still plays its minimum, and hands over on its first downbeat after it.
  const short = track('c', 100, { endSec: 26, fadeStartSec: 25 });
  const z = naturalHandoverSec(short);
  assert.ok(short.downbeats.includes(z) && z >= short.edges.startSec + INTERVAL.minPlaySec && z <= 25, `short: ${z}`);
});

test('the real sets (data/interval/<set>, when analysed): every natural handover is on a downbeat in its window', (t) => {
  const sets = ['breaks', 'pausa'].map((set) => path.join(OUT, 'interval', set)).filter((dir) => fs.existsSync(path.join(dir, 'index.json')));
  if (!sets.length) return t.skip('no data/interval/<set> (run npm run prep -- --steps interval)');
  for (const dir of sets) checkSet(dir);
});

function checkSet(dir: string) {
  const slugs = intervalSlugs(JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')));
  assert.ok(slugs.length > 0);
  const tracks = slugs.map((slug) => checkIntervalTrack(JSON.parse(fs.readFileSync(path.join(dir, `${slug}.json`), 'utf8')), 48000));
  assert.equal(new Set(tracks.map((x) => `${x.title}|${x.artist}`.toLowerCase())).size, tracks.length, 'a recording once');
  for (const tr of tracks) {
    const x = naturalHandoverSec(tr);
    const latest = Math.min(tr.edges.endSec - INTERVAL.minBeforeEndSec, tr.edges.fadeStartSec + INTERVAL.intoFadeSec);
    assert.ok(tr.downbeats.includes(x), `${tr.slug}: ${x} is a downbeat`);
    assert.ok(x <= latest + EPS && x >= latest - INTERVAL.windowSec - EPS, `${tr.slug}: ${x} in [${latest - INTERVAL.windowSec}, ${latest}]`);
  }
  // Every pair hands over without a gap, both styles.
  for (const [i, a] of tracks.entries()) {
    const b = tracks[(i + 1) % tracks.length];
    for (const style of ['swell', 'filter'] as const) {
      const now = 1000;
      const at = now + 9;
      const h = planHandover({ kind: 'natural', now, at, out: trackGrid(a, at - naturalHandoverSec(a), 0), incoming: b, style });
      assertOnTheOne(h);
      assertSound(h, now);
      assert.ok(b.downbeats.includes(h.incoming.anchorSec) || h.incoming.anchorSec === b.edges.firstDownbeatSec, `${b.slug}: anchored on a downbeat`);
    }
  }
}

// ---------------------------------------------------------------------------------------------- handovers
test('tempos matched: the next track rises under the outgoing one for two of its bars, its downbeat on the one', () => {
  const b = track('b', 121, { first: 0.5, startSec: 0.3 });
  const now = 500;
  const at = 509; // a downbeat of A on the audio clock
  for (const style of ['swell', 'filter'] as const) {
    const h = planHandover({ kind: 'natural', now, at, out: { downbeatAfter: () => at, beatSec: 0.5, beatsPerBar: 4 }, incoming: b, style });
    assert.equal(h.matched, true);
    assert.equal(h.style, style);
    assert.equal(h.at, at);
    assertOnTheOne(h);
    assertSound(h, now);
    assert.ok(Math.abs(h.at - h.incoming.startAt - 2 * 2) < EPS, 'two of the outgoing bars');
    assert.ok(b.downbeats.includes(h.incoming.anchorSec), 'a downbeat of the next track on the one');
    assert.ok(h.incoming.offsetSec >= b.edges.startSec - 0.02, 'from where its sound starts');
    assert.deepEqual(h.echo && [h.echo.delaySec, h.echo.sendFrom], [0.5, at - 0.5], 'the last beat into a one-beat echo');
    if (style === 'swell') {
      assert.ok(Math.abs(valueAt(h.automation, 'in.gain', h.incoming.startAt, 0) - 10 ** (INTERVAL.swellFromDb / 20)) < 1e-9);
      assert.equal(valueAt(h.automation, 'in.hpf', at, 20), 20, 'the bass enters on the one');
    } else {
      assert.equal(valueAt(h.automation, 'in.lpf', h.incoming.startAt, 0), INTERVAL.filterFromHz);
      assert.equal(valueAt(h.automation, 'in.lpf', at, 0), INTERVAL.filterOpenHz, 'fully open on the one');
    }
    assert.equal(valueAt(h.automation, 'out.hpf', at, 20), INTERVAL.outHpfHz, 'the outgoing track thins out');
    assert.equal(valueAt(h.automation, 'echo.return', at + INTERVAL.echoTailSec, 1), 0, 'the echo fades');
    assert.ok(h.releaseAt > at + INTERVAL.echoTailSec);
  }
  // Slow beats echo on half beats.
  const slow = planHandover({ kind: 'natural', now, at, out: { downbeatAfter: () => at, beatSec: 1.2, beatsPerBar: 4 }, incoming: track('c', 50.5), style: 'swell' });
  assert.equal(slow.echo?.delaySec, 0.6);
});

test('tempos apart: only the pickup before the one, and a filter that keeps opening for two of its bars after it', () => {
  const b = track('b', 85, { first: 1.2, startSec: 0.1 });
  const now = 100;
  const at = 110;
  const h = planHandover({ kind: 'natural', now, at, out: { downbeatAfter: () => at, beatSec: 0.5, beatsPerBar: 4 }, incoming: b, style: 'swell' });
  assert.equal(h.matched, false);
  assert.equal(h.style, 'filter', 'tempos apart always open a filter');
  assert.equal(h.incoming.anchorSec, 1.2, 'its first downbeat on the one');
  assertOnTheOne(h);
  assert.ok(Math.abs(h.at - h.incoming.startAt - 60 / 85) < 1e-9, 'one of its beats of pickup');
  assertSound(h, now);
  const bar = (60 / 85) * 4;
  assert.ok(valueAt(h.automation, 'in.lpf', at, 0) < 2000, 'still opening on the one');
  assert.equal(valueAt(h.automation, 'in.lpf', at + 2 * bar, 0), INTERVAL.filterOpenHz);
  // No pickup at all (its sound starts on its first downbeat): it drops on the one.
  const drop = planHandover({ kind: 'natural', now, at, out: { downbeatAfter: () => at, beatSec: 0.5, beatsPerBar: 4 }, incoming: track('d', 85, { first: 0.1, startSec: 0.1 }), style: 'filter' });
  assert.equal(drop.incoming.startAt, at);
  assertSound(drop, now);
});

test('a skip hands over on the playing track’s next downbeat; a start takes over from a bed on its downbeat, or fades in from silence', () => {
  const a = track('a', 120);
  const b = track('b', 120.5);
  const grid = trackGrid(a, 0, 0.5); // A's downbeats at 0, 2, 4… on the audio clock
  for (const now of [60.1, 61.3, 61.5, 61.9]) {
    const h = planHandover({ kind: 'skip', now, out: grid, incoming: b, style: 'swell' });
    assert.equal(h.at, grid.downbeatAfter(now + INTERVAL.skipLeadSec), `now ${now}: the next downbeat at least ${INTERVAL.skipLeadSec} s ahead`);
    assert.ok(h.at - now <= 2 + INTERVAL.skipLeadSec + EPS, 'never more than a bar away');
    assert.ok(h.incoming.startAt >= now + 0.05 - EPS);
    assertOnTheOne(h);
    assertSound(h, now);
  }
  // From the victory track (a looping bed, 4 bars of 1.24 s): its downbeat, after room for the overlap.
  const bed = loopGrid({ startAt: 3, offsetSec: 0, loopStartSec: 0.4, loopEndSec: 0.4 + 4 * 1.24, bars: 4, beatsPerBar: 4 });
  assert.ok(bed);
  const now = 64.2;
  const start = planHandover({ kind: 'start', now, out: bed, incoming: track('c', 96.8), style: 'filter' });
  assert.ok(Math.abs(start.at - (bed.downbeatAfter(start.at - 1e-6) ?? NaN)) < 1e-9, 'on one of its downbeats');
  assert.ok(start.at >= now + INTERVAL.overlapSec.min, 'room for the whole overlap');
  assertOnTheOne(start);
  assertSound(start, now);
  // A bed without a grid: soon, with the fallback beat's echo.
  const gridless = planHandover({ kind: 'start', now, out: { downbeatAfter: () => null, beatSec: null, beatsPerBar: 4 }, incoming: b, style: 'swell' });
  assert.equal(gridless.echo?.delaySec, INTERVAL.fallbackBeatSec);
  assert.equal(gridless.style, 'filter');
  assertSound(gridless, now);
  // From silence: the first track fades in from where its sound starts.
  const silence = planHandover({ kind: 'start', now, out: null, incoming: b, style: 'swell' });
  assert.equal(silence.echo, null);
  assert.equal(silence.incoming.offsetSec, b.edges.startSec);
  assert.equal(valueAt(silence.automation, 'in.gain', silence.at, 1), 0);
  assert.equal(valueAt(silence.automation, 'in.gain', silence.at + INTERVAL.fadeInSec, 0), 1);
  assertSound(silence, now, { fromSilence: true });
});

test('playlist previews enter on a later downbeat and crossfade with no echo or gap', () => {
  const song = track('song', 120, { endSec: 120, fadeStartSec: 110 });
  const out = trackGrid(song, 0, 40);
  const request = { kind: 'audition', incoming: song, out, now: 9.5, at: 10, style: 'swell' } as const;
  const h = planHandover(request);
  assert.ok(h.incoming.offsetSec > 35 && h.incoming.offsetSec < 40);
  assert.ok(song.downbeats.includes(h.incoming.offsetSec));
  assert.equal(h.incoming.startAt, 10);
  assert.equal(h.echo, null);
  for (let t = h.incoming.startAt; t < h.at; t += 0.005) {
    const power = valueAt(h.automation, 'in.gain', t, 0) ** 2 + valueAt(h.automation, 'out.gain', t, 1) ** 2;
    assert.ok(Math.abs(1 - power) < 0.01);
  }
  const short = track('short', 100, { endSec: 12, fadeStartSec: 8 });
  short.downbeats = [];
  const first = planHandover({ ...request, incoming: short, out: null });
  assert.ok(first.incoming.offsetSec > 1 && first.incoming.offsetSec < 4);
  assert.equal(valueAt(first.automation, 'in.gain', first.at, 0), 1);
});

test('handovers fuzz: random tracks, tempos, styles and moments always land on the one without a gap', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  for (let n = 0; n < 400; n++) {
    const a = track('a', 60 + rnd() * 100, { first: rnd() * 2 });
    const b = track('b', 60 + rnd() * 100, { first: 0.1 + rnd() * 6, startSec: rnd() * 0.5 });
    const kind = (['natural', 'skip', 'start'] as const)[n % 3];
    const startAt = rnd() * 50;
    const grid = trackGrid(a, startAt, 0);
    const now = startAt + 20 + rnd() * 100;
    const req: HandoverRequest = { kind, now, out: grid, incoming: b, style: rnd() < 0.5 ? 'swell' : 'filter' };
    if (kind === 'natural') req.at = grid.downbeatAfter(now + rnd() * 12) ?? undefined;
    const h = planHandover(req);
    assertOnTheOne(h);
    assertSound(h, now);
    assert.ok(h.incoming.startAt >= now + 0.05 - EPS, `${kind}: the next track starts in the future`);
  }
});

// ---------------------------------------------------------------------------------------------- the contract
test('the track contract: a written track passes, a broken one names its problems', () => {
  const good = {
    schemaVersion: 1, slug: 'cupcake-carpe', title: 'cupcake.', artist: 'Carpe', position: 17, sampleRate: 48000, durationSec: 107.4,
    tempo: { bpm: 74.2, beatsPerBar: 4 }, beats: [0.4, 1.2], downbeats: [0.4], edges: { startSec: 0, endSec: 107.4, fadeStartSec: 106, firstDownbeatSec: 0.4 },
    loudness: { gainToTargetDb: -1.1 }, flags: [],
  };
  assert.deepEqual(intervalTrackProblems(good, 48000), []);
  assert.equal(checkIntervalTrack(good).gainToTargetDb, -1.1);
  assert.deepEqual(intervalTrackProblems({ ...good, slug: '../x', beats: [2, 1], sampleRate: 44100 }, 48000), ['slug', 'sampleRate 44100', 'beats']);
  assert.throws(() => checkIntervalTrack({ ...good, edges: { startSec: 5, endSec: 1, fadeStartSec: 0 } }), /edges/);
  // Its cover (F23): saved beside its audio, served by the relay; a file from before covers has none.
  assert.equal(checkIntervalTrack(good).cover, false);
  const covered = checkIntervalTrack({ ...good, cover: true });
  assert.equal(covered.cover, true);
  assert.deepEqual(intervalTrackProblems({ ...good, cover: 'yes' }, 48000), ['cover']);
  assert.equal(intervalCoverUrl('pausa', covered), '/intervalcovers/pausa/cupcake-carpe.jpg');
  assert.equal(intervalCoverUrl('pausa', checkIntervalTrack(good)), null);
  assert.deepEqual(intervalSlugs({ tracks: [{ slug: 'a' }, { slug: 'A b' }, { slug: 'a' }, { slug: 'b-2' }] }), ['a', 'b-2']);
  assert.throws(() => intervalSlugs({}));
});

// ---------------------------------------------------------------------------------------------- the show
const skipRejected = (h: Harness) => rejected(h.send('intervalSkip'));

test('the show: each moment\'s music (D129), the intro track, the breaks\' and the end\'s sets, their track in the state, the skip only while a set plays', () => {
  const h = setup({ shuffled: false, seed: 4, settings: { autoAdvance: false } });
  const doors = h.send('unlock');
  // The doors play the break playlist, on the doors' slider (D366).
  assert.deepEqual([find(doors, 'intervalMusic')?.set, find(doors, 'intervalMusic')?.doors], ['breaks', true]);
  assert.deepEqual(h.show.snapshot().intervalMusic, { set: 'breaks', track: null });

  // A round's intro plays its intro track, low as if in Parlem, not a set.
  const intro = h.send('roundIntro');
  assert.equal(find(intro, 'introMusic')?.levelDb, INTRO.levelDb);
  assert.ok(!find(intro, 'intervalMusic'));
  assert.equal(h.show.snapshot().intervalMusic, null);
  assert.deepEqual(skipRejected(h), ['wrongScene']);

  // The Shuffle runs over it; once it has run (scene play) it still plays until the first Spin, which builds out of it.
  const shuffle = h.send('newRound');
  assert.ok(!find(shuffle, 'stopAll') && !find(shuffle, 'introMusic'), 'the intro track goes on under the Shuffle');
  h.advance(9);
  assert.equal(h.show.scene, 'play');
  assert.equal(h.show.bed, 'intro');
  const spin = h.send('next');
  assert.ok(find(spin, 'startTransition')?.fromHoldMusic, 'the first Spin builds out of it');
  assert.equal(h.show.bed, null);

  // The end of the Game: the end's set (D129, D137), which the skip and the reports follow.
  h.until(() => h.show.status === 'playing');
  const end = h.send('endGame');
  const music = find(end, 'intervalMusic');
  assert.deepEqual([music?.set, music?.levelDb], ['end', INTERVAL.volumeDb]);
  assert.deepEqual(h.show.snapshot().intervalMusic, { set: 'end', track: null }, 'loading: the music before it goes on');
  const skip = h.send('intervalSkip');
  assert.deepEqual(rejected(skip), []);
  assert.deepEqual(find(skip, 'intervalSkip'), { type: 'intervalSkip', set: 'end' });
  assert.ok(!skip.some((e) => e.type === 'emit'), 'nothing changes until the next track takes over');
  const at = h.clock.t + 0.4;
  const cover = '/intervalcovers/breaks/cupcake-carpe.jpg';
  const reported = h.show.intervalTrack({ title: 'cupcake.', artist: 'Carpe', index: 3, count: 17, cover, previous: false, place: 2 }, at, 'end');
  h.log.push(...reported); // the runtime runs a report's effects (its journal entry among them)
  assert.deepEqual(h.show.snapshot().intervalMusic, { set: 'end', track: { title: 'cupcake.', artist: 'Carpe', index: 3, count: 17, cover, sinceMs: Math.round(h.env.toEpochMs(at)), previous: false } });
  assert.ok(reported.some((e) => e.type === 'emit' && e.message.type === 'state'));
  h.show.intervalTrack({ title: 'stale', artist: '', index: 1, count: 9, cover: null, previous: false, place: 0 }, at, 'breaks');
  assert.equal(h.show.snapshot().intervalMusic?.track?.title, 'cupcake.', 'another set\'s report is ignored');

  // A new round from the end screen: its intro, then its Shuffle under the intro track.
  h.send('roundIntro');
  h.send('newRound');
  h.until(() => h.show.scene === 'play');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  // A Barreja pressed mid-play is refused (2.4): the round goes on, nothing stops.
  const again = h.send('newRound');
  assert.ok(again.some((e) => e.type === 'reject' && e.reason === 'wrongScene'));
  assert.ok(!find(again, 'stopAll'));
  assert.equal(h.show.scene, 'play');
  assert.deepEqual(skipRejected(h), ['wrongScene']);
  assert.deepEqual(replayJournal(journalOf(h.log)), h.show.record());
});

test('the 6 dB ceiling applies after calibration, without rewriting a saved mix on load', () => {
  for (const scale of [undefined, 'unity'] as const) {
    const saved = { ...(scale ? { scale } : {}), songs: 150, breaks: 150, pausa: 150, songsParlem: 150 };
    const h = setup({ shuffled: false, settings: { volumes: saved } });
    assert.deepEqual(h.show.journalSettings().volumes, saved);
    assert.deepEqual(h.show.volumes, unityVolumes(saved));
    assert.equal(h.show.volumes.songs, FADER_MAX_PERCENT);
    assert.equal(h.show.volumes.pausa, FADER_MAX_PERCENT);
    // The old −6 dB Break cut brings its saved 150 below the new ceiling.
    assert.equal(h.show.volumes.breaks, scale ? FADER_MAX_PERCENT : 150 * 10 ** (-6 / 40));
  }
});

test('old settings keep their mix until edited, then replay at unity without a second cut', () => {
  const old = { master: 34, breaks: 100, pausa: 100, songsParlem: 45 };
  const h = setup({ shuffled: false, settings: { volumes: old } });
  h.send('unlock');
  assert.deepEqual(h.show.journalSettings().volumes, old);
  assert.ok(Math.abs(volumeDb(h.show.volumes.breaks) + 6) < 1e-8);
  assert.ok(Math.abs(volumeDb(h.show.volumes.pausa) - volumeDb(45) + 6) < 1e-8);
  h.send('setVolume', { key: 'pausa', percent: 100 });
  h.send('setVolume', { key: 'songsParlem', percent: 0 });
  h.advance(FLOW.volumesJournalSec + 0.1);
  const settings = h.show.journalSettings();
  assert.equal(settings.volumes?.scale, 'unity');
  const saved = replayJournal(journalOf(h.log));
  assert.deepEqual(saved.settings?.volumes, settings.volumes);
  const r = setup({ shuffled: false, restore: saved });
  assert.equal(r.show.volumes.pausa, 100);
  assert.equal(r.show.volumes.master, 34);
  assert.equal(r.show.volumes.breaks, h.show.volumes.breaks);
  r.send('unlock');
  assert.equal(r.show.parlemDb(), -Infinity);
  assert.equal(find(r.send('pause', { on: true }), 'pausaMusic')?.levelDb, 0);
});

test('the volumes (D139): live, every slider in the state, journaled once still; the plan\'s only for a Game that set none', () => {
  const h = setup({ seed: 4, settings: { autoAdvance: false } });
  h.send('unlock');
  assert.deepEqual(h.show.snapshot().game.volumes, { ...VOLUME_DEFAULTS, scale: 'unity' });
  assert.equal(h.show.journalSettings().volumes, undefined, 'absent from the journal until set');
  const volume = h.send('setVolume', { key: 'breaks', percent: 40 });
  assert.deepEqual(find(volume, 'volumes')?.volumes, { ...VOLUME_DEFAULTS, breaks: 40 });
  assert.equal(h.show.snapshot().game.volumes?.breaks, 40);
  assert.equal(journalOf(volume).length, 0, 'not on every move');
  h.advance(0.3);
  h.send('setVolume', { key: 'breaks', percent: 35 });
  const still = h.advance(FLOW.volumesJournalSec + 0.1);
  const entries = journalOf(still).filter((e) => e.kind === 'settings.changed');
  assert.equal(entries.length, 1, 'one entry for the drag');
  assert.ok(entries[0].kind === 'settings.changed' && entries[0].settings.volumes?.breaks === 35);
  assert.deepEqual(rejected(h.send('setVolume', { key: 'doors', percent: 150 })), [], 'older console commands are still accepted');
  assert.equal(h.show.volumes.doors, FADER_MAX_PERCENT);
  assert.ok(Math.abs(volumeDb(h.show.volumes.doors) - 6) < 1e-8);
  assert.deepEqual(rejected(h.send('setVolume', { key: 'doors', percent: 151 })), ['invalid']);
  assert.equal(VOLUME_DEFAULTS.throws, 140, 'the chaotic moments start at 140% (D158)');
  assert.ok(Math.abs(volumeDb(VOLUME_DEFAULTS.throws) - 5.85) < 0.01 && Math.abs(volumeDb(150) - 7.04) < 0.05);
  assert.deepEqual(rejected(h.dispatch({ v: 1, type: 'cmd', cmd: 'setVolume', reqId: 'r', key: 'loud', percent: 50 })), ['invalid']);
  // A plan's volumes now are ignored: this Game set its own.
  const plan = checkGamePlan({ v: 3, edition: '26', title: 'Q', prizeReveal: 'perRound', sponsors: [], rounds: [{ number: 1, kind: 'normal', line: [], bingo: [] }], schedule: { startAtMs: null, roundMinutes: 25, intervalMinutes: 3 }, volumes: { breaks: 90 }, cheatSheet: { claimRules: [], specialRoundRules: [] } });
  assert.ok(plan.ok);
  h.show.setPlan(plan.plan);
  assert.equal(h.show.volumes.breaks, 35);
  // A fresh Game takes them, once, and journals them; the journal brings them back after a restart.
  const f = setup({ seed: 5 });
  const applied = f.show.setPlan(plan.plan);
  assert.ok(Math.abs(volumeDb(f.show.volumes.breaks) - volumeDb(90) + 6) < 1e-8);
  assert.ok(applied.some((e) => e.type === 'volumes'));
  assert.ok(journalOf(applied).some((e) => e.kind === 'settings.changed' && e.settings.volumes?.breaks === 90));
  const record = replayJournal(journalOf([...f.log, ...applied]));
  const r = setup({ seed: 6, restore: record });
  assert.equal(r.show.volumes.breaks, f.show.volumes.breaks);
  assert.equal(r.show.volumesSet, true);
  // Songs in Parlem: the Parlem duck itself, live.
  h.send('roundIntro');
  h.send('newRound');
  h.advance(9);
  h.send('next');
  h.until(() => h.show.status === 'playing');
  assert.equal(find(h.send('hold'), 'duck')?.db, volumeDb(VOLUME_DEFAULTS.songsParlem));
  assert.deepEqual(find(h.send('setVolume', { key: 'songsParlem', percent: 20 }), 'duck')?.db, volumeDb(20));
  assert.ok(Math.abs(volumeDb(VOLUME_DEFAULTS.songsParlem) - -14) < 0.2, 'the default is the tuned Parlem duck (−14 dB)');
});

test('the scene rules: the skip and its mirror, «back», whenever a set plays, and the console’s fallback without the flag', () => {
  const ctx = (scene: SceneContext['scene'], extra: Partial<SceneContext> = {}): SceneContext => ({ scene, celebrating: null, introduced: false, paused: false, ...extra });
  for (const cmd of ['intervalSkip', 'intervalBack'] as const) {
    for (const scene of ['interval', 'after'] as const) assert.ok(sceneAllows(cmd, ctx(scene)), `${cmd} in ${scene}`);
    for (const scene of ['before', 'roundStart', 'play', 'check', 'celebration'] as const) assert.ok(!sceneAllows(cmd, ctx(scene)), `${cmd} in ${scene}`);
    assert.ok(sceneAllows(cmd, ctx('play', { intervalMusic: true })), cmd);
    assert.ok(sceneAllows(cmd, ctx('before', { intervalMusic: true })), `${cmd}: the doors' music`);
    assert.ok(!sceneAllows(cmd, ctx('interval', { intervalMusic: false })), cmd);
    assert.ok(sceneAllows(cmd, ctx('check', { paused: true })), `${cmd} during Pausa: the Pausa set`);
  }
});

test("5 Dec 2026: «back» (intervalBack) goes where the state says a track played before, else it's refused; Pausa's set in Pausa; each scene's set is a run of its own, a set picked again in its Break the same run", () => {
  // The user: "in breaks there's a next song button, can you also add a prev song button? … it disables when there's no
  // prev song. it does a transition, as clicking next does."
  const h = setup({ shuffled: false, seed: 4, settings: { autoAdvance: false } });
  const track = (title: string, previous: boolean) => ({ title, artist: 'A', index: 1, count: 9, cover: null, previous, place: 0 });
  const doors = find(h.send('unlock'), 'intervalMusic');
  assert.deepEqual([doors?.doors, doors?.run], [true, h.show.sceneSinceMs], "the doors' run: their scene's start");
  // Nothing plays yet, then the run's first track: nothing before it.
  assert.deepEqual(rejected(h.send('intervalBack')), ['invalid']);
  h.show.intervalTrack(track('Doors One', false), h.clock.t, 'breaks');
  assert.equal(h.show.snapshot().intervalMusic?.track?.previous, false);
  assert.deepEqual(rejected(h.send('intervalBack')), ['invalid'], 'the first track: nothing to go back to');
  h.show.intervalTrack(track('Doors Two', true), h.clock.t, 'breaks');
  const back = h.send('intervalBack');
  assert.deepEqual([rejected(back), find(back, 'intervalBack')], [[], { type: 'intervalBack', set: 'breaks' }]);
  assert.ok(!back.some((e) => e.type === 'emit'), 'nothing changes until the track before takes over');

  // A Break (here straight after a round's intro, whose track the doors' music gave way to): a run of its own. Its set
  // picked again later in the same Break is the same run (the tracks it played there stay what «back» goes to); the
  // next Break is another.
  h.send('roundIntro');
  h.advance(60);
  h.show.startInterval();
  const first = find(h.advance(0.05), 'intervalMusic');
  assert.deepEqual([first?.set, first?.run], ['breaks', h.show.sceneSinceMs]);
  assert.notEqual(first?.run, doors?.run);
  h.show.intervalTrack(track('Break One', false), h.clock.t, 'breaks');
  assert.deepEqual(rejected(h.send('intervalBack')), ['invalid']);
  h.send('intervalSet', { set: 'pausa' });
  h.show.intervalTrack(track('Lofi One', false), h.clock.t, 'pausa');
  const again = find(h.send('intervalSet', { set: 'breaks' }), 'intervalMusic');
  assert.deepEqual([again?.set, again?.run], ['breaks', first?.run], 'the same run');
  h.show.intervalTrack(track('Break Two', true), h.clock.t, 'breaks');
  assert.deepEqual(find(h.send('intervalBack'), 'intervalBack'), { type: 'intervalBack', set: 'breaks' });

  // Pausa over the Break: its set's track, and «back» goes to its player.
  h.send('pause', { on: true });
  assert.equal(h.show.snapshot().intervalMusic?.track, null);
  assert.deepEqual(rejected(h.send('intervalBack')), ['invalid'], "Pausa's set has played nothing yet");
  h.show.intervalTrack(track('Lofi Two', true), h.clock.t, 'pausa');
  assert.deepEqual(find(h.send('intervalBack'), 'intervalBack'), { type: 'intervalBack', set: 'pausa' });
  h.send('pause', { on: false });
  assert.equal(h.show.snapshot().intervalMusic?.track?.title, 'Break Two');

  // The next Break: another run.
  h.advance(60);
  h.show.startInterval();
  assert.notEqual(find(h.advance(0.05), 'intervalMusic')?.run, first?.run);
});

test('U205: Parlem never hands over to Hold music by itself, it Repeats; Back still brings Hold music; a journal from before with «Música d\'espera» restores and ignores it', () => {
  const h = setup({ seed: 6, settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  h.send('hold');
  const cur = h.show.current;
  assert.ok(cur);
  const endAt = cur.endCtx; // the song's own end (each repeat moves the clock's)
  const long = h.until(() => h.clock.t > endAt + 60, 600);
  assert.ok(!find(long, 'songToHoldMusic') && !find(long, 'holdMusic'), 'no Hold music');
  assert.equal(h.show.current?.songId, cur.songId, 'the song stays');
  assert.equal(h.show.hold?.ducked, true, 'still Parlem');
  assert.ok(h.show.loop?.purpose === 'stay' && long.filter((e) => e.type === 'cue').length >= 1, 'it Repeats (Q7)');
  assert.ok(!('holdMusicAtMs' in (h.show.snapshot().hold ?? {})), 'no takeover countdown');
  // The setting is gone: setGame refuses it.
  assert.ok(!checkCommand({ v: 1, type: 'cmd', cmd: 'setGame', holdMusicOn: false }).ok);
  // Back of the round's first landing: what played before it comes back (here nothing), never the fail music (D345, D366).
  h.send('hold', { on: false });
  const back = h.send('back');
  assert.equal(find(back, 'holdMusic'), undefined);
  // A journal from before U205, with the old switch and delay: read and ignored.
  const fresh = setup({ seed: 6 });
  const record = replayJournal(journalOf(fresh.log));
  const settings = { ...(record.settings ?? fresh.show.journalSettings()), holdMusicOn: false, holdMusicAfterSec: 25 };
  const resumed = setup({ seed: 6, restore: { ...record, settings } });
  assert.ok(!('holdMusicOn' in resumed.show.game) && !('holdMusicAfterSec' in resumed.show.game));
  assert.ok(!('holdMusicOn' in resumed.show.journalSettings()), 'never written again');
  assert.deepEqual(resumed.show.snapshot().game.volumes, { ...VOLUME_DEFAULTS, scale: 'unity' });
});

test("D228: in a break the presenters pick the breaks' set or Pausa's; each break starts on the breaks'; Pausa leaves Pausa's set playing", () => {
  const h = setup({ seed: 4, settings: { autoAdvance: false } });
  h.send('unlock');
  assert.deepEqual(rejected(h.send('intervalSet', { set: 'pausa' })), ['wrongScene'], 'never during a round in play');
  // A break (as after a Bingo's Celebration).
  h.show.startInterval();
  assert.equal(find(h.advance(0.05), 'intervalMusic')?.set, 'breaks');
  assert.equal(h.show.scene, 'interval');
  const pick = h.send('intervalSet', { set: 'pausa' });
  assert.deepEqual([find(pick, 'intervalMusic')?.set, h.show.snapshot().intervalMusic?.set], ['pausa', 'pausa']);
  assert.equal(find(h.send('intervalSet', { set: 'pausa' }), 'intervalMusic'), undefined, 'already playing it');
  assert.deepEqual(rejected(h.dispatch({ v: 1, type: 'cmd', cmd: 'intervalSet', reqId: 'r', set: 'end' })), ['invalid'], 'not a break set');
  // Background music is already quiet. Ending a show Pause keeps it that way.
  assert.equal(find(h.send('pause', { on: true }), 'pausaMusic')?.levelDb, 0);
  const resume = h.send('pause', { on: false });
  assert.equal(resume.find((e) => e.type === 'pausaMusic' && !e.on), undefined);
  assert.deepEqual(find(resume, 'setLevel'), { type: 'setLevel', set: 'pausa', db: 0, seconds: PAUSA.fadeInSec });
  assert.equal(h.show.snapshot().intervalMusic?.set, 'pausa');
  // Background music has its own fader, even during Parlem.
  h.send('hold', { on: true, duck: true });
  h.send('pause', { on: true });
  assert.equal(find(h.send('pause', { on: false }), 'setLevel')?.db, 0);
  h.send('hold', { on: false });
  assert.equal(find(h.send('intervalSet', { set: 'breaks' }), 'intervalMusic')?.set, 'breaks');
  // The next break starts on the breaks' set again.
  h.send('intervalSet', { set: 'pausa' });
  h.show.startInterval();
  assert.equal(find(h.advance(0.05), 'intervalMusic')?.set, 'breaks');
});

test("7 Dec 2026: one order of each set for the night: the doors and every Break go on from the furthest Descans track that came in, Pausa the same; journaled (music.track), so a restarted engine goes on from there", () => {
  // The user: "the descans shuffle should be kept during intervals, so the same song doesnt play again until all other
  // played, among all breaks." The doors play the Descans set too (D366): one order with the Breaks.
  const h = setup({ shuffled: false, seed: 4, settings: { autoAdvance: false } });
  const track = (place: number, previous: boolean, title = `T${place}`) => ({ title, artist: 'A', index: (place % 9) + 1, count: 9, cover: null, previous, place });
  const report = (place: number, previous: boolean, set: 'breaks' | 'pausa', title?: string) => h.log.push(...h.show.intervalTrack(track(place, previous, title), h.clock.t, set));
  const music = () => journalOf(h.log).flatMap((e) => (e.kind === 'music.track' ? [[e.set, e.place]] : []));
  const doors = find(h.send('unlock'), 'intervalMusic');
  assert.deepEqual([doors?.doors, doors?.place], [true, 0], 'a new Game: the doors open the order');
  report(0, false, 'breaks');
  report(1, true, 'breaks');
  report(2, true, 'breaks');
  // «back» to a track before: the order doesn't go back with it.
  h.send('intervalBack');
  report(1, true, 'breaks', 'T1 again');
  assert.deepEqual(music(), [['breaks', 0], ['breaks', 1], ['breaks', 2]]);

  // The first Break: on from the doors' furthest track; Pausa over it, on its own set's order.
  h.send('roundIntro');
  h.advance(60);
  h.show.startInterval();
  assert.deepEqual(find(h.advance(0.05), 'intervalMusic')?.place, 3);
  report(3, false, 'breaks');
  const on = find(h.send('pause', { on: true }), 'pausaMusic');
  assert.deepEqual(on?.on && on.place, 0);
  report(0, false, 'pausa', 'Lofi');
  h.send('pause', { on: false });
  const twice = find(h.send('pause', { on: true }), 'pausaMusic');
  assert.deepEqual(twice?.on && twice.place, 1, "Pausa again: on from its set's furthest track");
  h.send('pause', { on: false });
  // A report the state ignores (a sound test's, or late) moves nothing.
  h.log.push(...h.show.intervalTrack(track(7, true), h.clock.t, 'end'));
  assert.deepEqual(music(), [['breaks', 0], ['breaks', 1], ['breaks', 2], ['breaks', 3], ['pausa', 0]]);

  // The engine restarts in the Break: the journal's record says where each order goes on.
  const record = replayJournal(journalOf(h.log));
  assert.deepEqual([record.musicNext, h.show.record().musicNext], [{ breaks: 4, pausa: 1 }, { breaks: 4, pausa: 1 }]);
  const again = setup({ shuffled: false, seed: 4, settings: { autoAdvance: false }, restore: record });
  assert.deepEqual([again.show.musicPlace('breaks'), again.show.musicPlace('pausa'), again.show.musicPlace('end')], [4, 1, 4]);
  // Its click (the page's unlock) puts the Break's music back: on from the furthest Descans track.
  assert.equal(find(again.send('unlock'), 'intervalMusic')?.place, 4);

  const close = find(again.send('endGame'), 'intervalMusic');
  assert.deepEqual([close?.set, close?.place], ['end', 4], 'the closing slider takes the next shuffled track');
  again.log.push(...again.show.intervalTrack(track(4, false), again.clock.t, 'end'));
  again.log.push(...again.show.intervalTrack(track(5, true), again.clock.t, 'end'));
  again.send('intervalBack');
  again.log.push(...again.show.intervalTrack(track(4, false), again.clock.t, 'end'));
  assert.equal(again.show.snapshot().intervalMusic?.set, 'end');
  const saved = replayJournal([...journalOf(h.log), ...journalOf(again.log)]);
  assert.deepEqual(saved.musicNext, { breaks: 6, pausa: 1 }, 'closing shares progress, even after going back');
  const resumed = setup({ shuffled: false, seed: 4, restore: saved });
  const next = find(resumed.send('unlock'), 'intervalMusic');
  assert.deepEqual([next?.set, next?.place, resumed.show.musicPlace('breaks')], ['end', 6, 6]);
});

test("D228: a break playing Pausa's set names its track (the console's «Ara sona» and «Salta la cançó»); Pausa over it and out of it keeps naming what plays", () => {
  const h = setup({ seed: 4, settings: { autoAdvance: false } });
  h.send('unlock');
  h.show.startInterval();
  h.advance(0.05);
  h.send('intervalSet', { set: 'pausa' });
  assert.deepEqual(h.show.snapshot().intervalMusic, { set: 'pausa', track: null }, 'loading: the music before it goes on');
  const sinceMs = (at: number) => Math.round(h.env.toEpochMs(at));
  const one = { title: 'Lofi One', artist: 'Pausa', index: 1, count: 6, cover: null, previous: false };
  const at = h.clock.t + 0.4;
  const reported = h.show.intervalTrack({ ...one, place: 0 }, at, 'pausa');
  assert.ok(reported.some((e) => e.type === 'emit' && e.message.type === 'state'));
  assert.deepEqual(h.show.snapshot().intervalMusic, { set: 'pausa', track: { ...one, sinceMs: sinceMs(at) } }, "the break's own track, though Pausa is off");
  h.show.intervalTrack({ ...one, title: 'stale', place: 0 }, at, 'breaks');
  assert.equal(h.show.snapshot().intervalMusic?.track?.title, 'Lofi One', "the breaks' set's late report is ignored");

  // Pausa over it: the same player plays on with no new report, so its track is still named right after.
  h.send('pause', { on: true });
  assert.deepEqual(h.show.snapshot().intervalMusic, { set: 'pausa', track: { ...one, sinceMs: sinceMs(at) } });
  const two = { ...one, title: 'Lofi Two', index: 2, previous: true };
  const at2 = h.clock.t + 0.4;
  h.show.intervalTrack({ ...two, place: 1 }, at2, 'pausa');
  assert.equal(h.show.snapshot().intervalMusic?.track?.title, 'Lofi Two');
  // Out of it: the track Pausa reported plays on as the break's.
  h.send('pause', { on: false });
  assert.deepEqual(h.show.snapshot().intervalMusic, { set: 'pausa', track: { ...two, sinceMs: sinceMs(at2) } });
  assert.deepEqual(find(h.send('intervalSkip'), 'intervalSkip'), { type: 'intervalSkip', set: 'pausa' });
  const three = { ...one, title: 'Lofi Three', index: 3, previous: true };
  h.show.intervalTrack({ ...three, place: 2 }, h.clock.t + 0.4, 'pausa');
  assert.equal(h.show.snapshot().intervalMusic?.track?.title, 'Lofi Three');

  // Back to the breaks' set: Pausa's set's reports are stale now.
  h.send('intervalSet', { set: 'breaks' });
  h.show.intervalTrack({ ...one, title: 'stale', place: 0 }, h.clock.t + 0.4, 'pausa');
  assert.deepEqual(h.show.snapshot().intervalMusic, { set: 'breaks', track: null });
});

test("D237: each automatic sound on or off; the runtime mutes its node; journaled and restored; the old setGame switches are gone, an old journal's still restore", () => {
  const h = setup({ seed: 4 });
  h.send('unlock');
  assert.deepEqual(h.show.snapshot().game.autoSounds, AUTO_SOUNDS_DEFAULT);
  const off = h.send('setAutoSound', { key: 'drumTicks', on: false });
  const effect = find(off, 'volumes');
  assert.equal(effect?.autoSounds.drumTicks, false, 'the runtime gets it with the sliders');
  const entry = journalOf(off).find((e) => e.kind === 'settings.changed');
  assert.equal(entry?.kind === 'settings.changed' && entry.settings.autoSounds?.drumTicks, false, 'journaled');
  assert.deepEqual(rejected(h.dispatch({ v: 1, type: 'cmd', cmd: 'setAutoSound', reqId: 'r', key: 'shuffle', on: false })), ['invalid']);
  h.send('setAutoSound', { key: 'finalLap', on: false });
  // The voices' switch went with them (5 Dec 2026): refused, and an old journal's is ignored (below).
  assert.deepEqual(rejected(h.dispatch({ v: 1, type: 'cmd', cmd: 'setAutoSound', reqId: 'r', key: 'voices', on: false })), ['invalid']);
  // The old switches are gone: setGame refuses them, and neither the state nor the journal carries them.
  for (const field of ['finalLapStinger', 'voicesOn']) {
    const message = { v: 1, type: 'cmd', cmd: 'setGame', reqId: 'r', [field]: true };
    assert.deepEqual(checkCommand(message), { ok: false, error: `unexpected field ${field}`, reqId: 'r', cmd: 'setGame' });
    assert.deepEqual(rejected(h.dispatch(message)), ['invalid'], field);
  }
  const game = h.show.snapshot().game as object;
  assert.ok(!('finalLapStinger' in game) && !('voicesOn' in game), 'not in the state');
  const settings = h.show.record().settings as object;
  assert.ok(!('finalLapStinger' in settings) && !('voicesOn' in settings), 'not in the journal');
  // A restarted page takes them from the journal.
  const r = setup({ seed: 5, restore: h.show.record() });
  assert.deepEqual(r.show.snapshot().game.autoSounds, { ...AUTO_SOUNDS_DEFAULT, drumTicks: false, finalLap: false });
  // A journal from before 5 Dec 2026 still has the voices' switch: ignored, nothing else changes.
  const saved = h.show.record().settings!;
  const oldSounds = { ...AUTO_SOUNDS_DEFAULT, ...saved.autoSounds, voices: false };
  const voiced = setup({ seed: 7, restore: { ...h.show.record(), settings: { ...saved, autoSounds: oldSounds } } });
  assert.deepEqual(voiced.show.snapshot().game.autoSounds, { ...AUTO_SOUNDS_DEFAULT, drumTicks: false, finalLap: false });
  // A journal from before D237: the two old switches, no autoSounds; the Game reads them and keeps neither.
  const { autoSounds: _new, ...rest } = h.show.record().settings!;
  const old = setup({ seed: 6, restore: { ...h.show.record(), settings: { ...rest, finalLapStinger: false, voicesOn: false } } });
  assert.deepEqual(old.show.snapshot().game.autoSounds, { ...AUTO_SOUNDS_DEFAULT, finalLap: false });
  assert.ok(!('finalLapStinger' in (old.show.snapshot().game as object)), 'the old field not kept');
  assert.deepEqual(autoSoundsOf({ finalLapStinger: false }), { ...AUTO_SOUNDS_DEFAULT, finalLap: false });
});

test('the sound check isolates its channel, yields to Pausa and never restarts music after Panic', () => {
  const h = setup({ shuffled: false, seed: 4 });
  h.send('unlock');
  h.send('soundTest', { kind: 'songs' });
  assert.deepEqual(rejected(h.send('hold')), ['wrongScene']);
  assert.deepEqual(rejected(h.send('padHold', { effect: 'drumroll', on: true })), ['wrongScene']);
  const pause = h.send('pause', { on: true });
  assert.equal(find(pause, 'soundTest')?.kind, null);
  assert.equal(h.show.soundTest, null);
  assert.equal(find(h.send('pause', { on: false }), 'intervalMusic')?.doors, true);
  h.send('soundTest', { kind: 'ticks' });
  h.send('panic');
  assert.equal(find(h.send('soundTest', { kind: null }), 'intervalMusic'), undefined);
});

test('sound check rotates the opener, includes Entrada and keeps Background independent of Parlem', () => {
  const h = setup({ shuffled: false, seed: 4 });
  h.send('unlock');
  let previous: number | undefined;
  for (const kind of ['songs', 'songsParlem', 'check', 'finalLap', 'songs'] as const) {
    const test = find(h.send('soundTest', { kind }), 'soundTest');
    assert.ok(test);
    assert.deepEqual(new Set(test.songIds), new Set(h.show.catalog.keys()));
    assert.notEqual(test.songIds[0], previous);
    previous = test.songIds[0];
  }
  assert.equal(find(h.send('soundTest', { kind: 'doors' }), 'soundTest')?.kind, 'doors');
  h.send('soundTest', { kind: 'pausa' });
  assert.equal(find(h.send('setVolume', { key: 'songsParlem', percent: 35 }), 'setLevel'), undefined);
});

test('D229: the sound test plays one kind at a time before the Game, stops on null, a scene change or Panic, and refuses while music plays', () => {
  const h = setup({ shuffled: false, seed: 4 });
  h.send('unlock');
  const on = h.send('soundTest', { kind: 'songs' });
  const effect = find(on, 'soundTest');
  assert.equal(effect?.kind, 'songs');
  assert.ok(effect && effect.songIds.length > 0, 'songs whose snippets stand in');
  assert.equal(h.show.snapshot().soundTest?.kind, 'songs');
  assert.deepEqual(h.show.silenceHeard(), [], 'the watchdog must not start another playlist during an audition');
  assert.equal(h.show.snapshot().musicAlert, null);
  assert.equal(h.show.doorsMusic(), false);
  assert.equal(find(h.send('soundTest', { kind: 'songs' }), 'soundTest'), undefined, 'already playing it');
  assert.equal(find(h.send('soundTest', { kind: 'breaks' }), 'soundTest')?.kind, 'breaks', 'the next kind');
  const stopped = h.send('soundTest', { kind: null });
  assert.equal(find(stopped, 'soundTest')?.kind, null);
  assert.equal(find(stopped, 'intervalMusic')?.doors, true, 'the entrance returns on stop');
  assert.equal(h.show.snapshot().soundTest, null);
  assert.deepEqual(rejected(h.dispatch({ v: 1, type: 'cmd', cmd: 'soundTest', reqId: 'r', kind: 'master' })), ['invalid'], 'no sound of its own');
  h.send('soundTest', { kind: 'win' });
  assert.equal(find(h.send('panic'), 'soundTest')?.kind, null, 'Panic ends it');
  // A round's intro (a scene change) ends it; once the Game has a round, it's refused.
  h.send('soundTest', { kind: 'ticks' });
  assert.equal(find(h.send('roundIntro'), 'soundTest')?.kind, null);
  assert.deepEqual(rejected(h.send('soundTest', { kind: 'ticks' })), ['wrongScene']);
});

test("F32: Parlem in the Break ducks its music on Parlem's slider and brings it back; no Aguanta there; Pausa keeps it; the next Break starts without it", () => {
  const h = setup({ seed: 4, settings: { autoAdvance: false } });
  h.send('unlock');
  h.show.startInterval();
  h.advance(0.05);
  // Parlem alone: its chime switch («Anunci», on by default in a Break) off, so a tap while the chime would ring isn't
  // ignored (announce.test.ts has the chime).
  h.send('setAnnounce', { on: false });
  const parlem = volumeDb(VOLUME_DEFAULTS.songsParlem);
  assert.ok(sceneAllows('hold', { scene: 'interval', celebrating: null, introduced: false, paused: false }), 'the scene rules let it through');
  const on = h.send('hold', { on: true, duck: true });
  assert.deepEqual(rejected(on), []);
  const level = find(on, 'setLevel');
  assert.deepEqual([level?.set, level?.db], ['breaks', INTERVAL.volumeDb + parlem], 'the breaks set ducks under the voices');
  assert.equal(h.show.snapshot().sceneParlem, true);
  assert.equal(find(h.send('hold', { on: true, duck: true }), 'setLevel'), undefined, 'already on');
  // The slider moves it at once; a set picked meanwhile (D228) starts ducked.
  const slider = find(h.send('setVolume', { key: 'songsParlem', percent: 30 }), 'setLevel');
  assert.equal(slider?.db, INTERVAL.volumeDb + volumeDb(30));
  assert.equal(find(h.send('intervalSet', { set: 'pausa' }), 'intervalMusic')?.levelDb, 0);
  h.send('setVolume', { key: 'songsParlem', percent: VOLUME_DEFAULTS.songsParlem });
  h.send('intervalSet', { set: 'breaks' });
  // No Aguanta in a Break.
  assert.deepEqual(rejected(h.send('hold', { on: true, duck: false })), ['invalid']);
  // Pausa over it: the Break's music comes back still ducked.
  h.send('pause', { on: true });
  assert.equal(find(h.send('pause', { on: false }), 'resumePlayback')?.setsLevelDb, INTERVAL.volumeDb + parlem);
  assert.equal(h.show.snapshot().sceneParlem, true);
  // A tap again brings the music back (the console's and the remote's `hold {on: false}`).
  const off = h.send('hold', { on: false });
  assert.deepEqual([find(off, 'setLevel')?.db, h.show.snapshot().sceneParlem], [INTERVAL.volumeDb, false]);
  assert.deepEqual(rejected(h.send('hold', { on: false })), ['notHolding']);
  // The next Break starts without it, at the set's own level.
  h.send('hold', { on: true, duck: true });
  h.show.startInterval();
  assert.equal(h.show.snapshot().sceneParlem, false);
  assert.equal(h.show.setLevelDb(), INTERVAL.volumeDb);
});

test("Q13: Parlem at the doors and on the end screen ducks their music as in the Break, and a second tap brings it back; no Aguanta there; holding still starts Pausa", () => {
  const h = setup({ shuffled: false, seed: 4, settings: { autoAdvance: false } });
  h.send('unlock');
  assert.equal(h.show.scene, 'before');
  // Parlem alone: its chime switch off (on by default here; announce.test.ts has the chime).
  h.send('setAnnounce', { on: false });
  const parlem = volumeDb(VOLUME_DEFAULTS.songsParlem);
  assert.ok(sceneAllows('hold', { scene: 'before', celebrating: null, introduced: false, paused: false }), 'the scene rules let it through at the doors');
  assert.ok(sceneAllows('hold', { scene: 'after', celebrating: null, introduced: false, paused: false }), 'and on the end screen');
  // The console's tap (and the remote's − / +): the doors' break playlist glides down on Parlem's slider.
  const on = h.send('hold', { on: true, duck: true });
  assert.deepEqual(rejected(on), []);
  assert.deepEqual(find(on, 'setLevel'), { type: 'setLevel', set: 'breaks', db: INTERVAL.volumeDb + parlem, seconds: HOLD.duckSec });
  assert.equal(h.show.snapshot().sceneParlem, true);
  // Only the music lowers: nothing else changes (no round's Hold, nothing to land).
  assert.deepEqual([h.show.status, h.show.snapshot().hold], ['idle', null]);
  assert.deepEqual(rejected(h.send('hold', { on: true, duck: false })), ['invalid'], 'no Aguanta at the doors');
  // The doors' music started again meanwhile (after the sound test, the safety net) starts ducked.
  h.show.startDoorsMusic();
  assert.equal(find(h.show.flush(), 'intervalMusic')?.levelDb, INTERVAL.volumeDb + parlem);
  // Holding Parlem still starts Pausa; its end brings the doors' music back still ducked.
  h.send('pause', { on: true });
  assert.equal(find(h.send('pause', { on: false }), 'resumePlayback')?.setsLevelDb, INTERVAL.volumeDb + parlem);
  assert.equal(h.show.snapshot().sceneParlem, true);
  // The second tap brings it back up.
  const off = h.send('hold', { on: false });
  assert.deepEqual(find(off, 'setLevel'), { type: 'setLevel', set: 'breaks', db: INTERVAL.volumeDb, seconds: HOLD.releaseSec });
  assert.equal(h.show.snapshot().sceneParlem, false);
  assert.deepEqual(rejected(h.send('hold', { on: false })), ['notHolding']);
  // A toggle (no `on`) works too, and the night's start leaves it at the doors.
  h.send('hold');
  assert.equal(h.show.snapshot().sceneParlem, true);
  h.send('roundIntro');
  assert.deepEqual([h.show.snapshot().sceneParlem, h.show.setLevelDb()], [false, INTERVAL.volumeDb]);

  // The end screen: the end's set, the same way.
  h.send('newRound');
  h.advance(9);
  h.send('next');
  h.until(() => h.show.status === 'playing');
  h.send('endGame');
  assert.equal(h.show.scene, 'after');
  h.send('setAnnounce', { on: false }); // on again by default at the end
  const endOn = h.send('hold', { on: true, duck: true });
  assert.deepEqual(rejected(endOn), []);
  assert.deepEqual([find(endOn, 'setLevel')?.set, find(endOn, 'setLevel')?.db], ['end', INTERVAL.volumeDb + parlem]);
  assert.equal(h.show.snapshot().sceneParlem, true);
  assert.deepEqual(rejected(h.send('hold', { on: true, duck: false })), ['invalid'], 'no Aguanta on the end screen');
  const endOff = h.send('hold');
  assert.deepEqual([find(endOff, 'setLevel')?.set, find(endOff, 'setLevel')?.db, h.show.snapshot().sceneParlem], ['end', INTERVAL.volumeDb, false]);
  // Parlem on at the end, undone by a round's intro (an `endGame` by mistake): the intro starts without it.
  h.send('hold');
  h.send('roundIntro');
  assert.equal(h.show.snapshot().sceneParlem, false);
});

test("Parlem at the doors, in the Break and on the end screen holds no track: the set moves on under it; a round's song in Parlem still Repeats (the user, 5 Dec 2026)", () => {
  // "When in parlem during a break (or start and end), the songs dont need to loop. the loop is only meant for the round
  // songs that cannot be disclosed if presenter is not expecting it, but the other music pools they can play normally."
  const track = (title: string) => ({ title, artist: 'A', index: 2, count: 50, cover: null, previous: true, place: 1 });
  /** Parlem on over the scene's set for 10 minutes, the runtime's next track coming in under it. */
  const playsOn = (h: Harness, set: 'breaks' | 'end', where: string) => {
    const on = h.send('hold', { on: true, duck: true });
    assert.equal(find(on, 'setLevel')?.set, set, `${where}: Parlem lowers the set`);
    const long = h.advance(600);
    assert.deepEqual(long.filter((e) => e.type === 'cue' || e.type === 'stopAll' || e.type === 'intervalMusic' || e.type === 'intervalSkip'), [], `${where}: nothing holds, restarts or stops the set`);
    assert.equal(h.show.loop, null, `${where}: no Repeat`);
    // The player hands over to its next track (audio/interval.ts, by itself): the state follows, Parlem stays on.
    h.show.intervalTrack(track(`next at ${where}`), h.clock.t, set);
    assert.deepEqual([h.show.snapshot().intervalMusic?.track?.title, h.show.snapshot().sceneParlem], [`next at ${where}`, true], where);
    assert.equal(h.show.setLevelDb(), INTERVAL.volumeDb + volumeDb(VOLUME_DEFAULTS.songsParlem), `${where}: still at Parlem's level`);
  };
  const doors = setup({ shuffled: false, seed: 4, settings: { autoAdvance: false } });
  doors.send('unlock');
  assert.equal(doors.show.scene, 'before');
  playsOn(doors, 'breaks', 'the doors');

  const h = setup({ seed: 4, settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing');
  // A round's song in Parlem: it plays to its end and starts again (Q7), so nothing lands unheard.
  h.send('hold', { on: true, duck: true });
  const cur = h.show.current;
  assert.ok(cur);
  const endAt = cur.endCtx;
  const repeat = h.until(() => h.clock.t > endAt + 5, 600);
  assert.ok(h.show.loop?.purpose === 'stay' && repeat.some((e) => e.type === 'cue'), "the round's song Repeats");
  assert.equal(h.show.current?.songId, cur.songId);
  h.send('hold', { on: false });
  h.show.startInterval();
  h.advance(0.05);
  assert.equal(h.show.scene, 'interval');
  playsOn(h, 'breaks', 'the Break');
  h.send('hold', { on: false });
  h.send('endGame');
  assert.equal(h.show.scene, 'after');
  playsOn(h, 'end', 'the end');
});

test("F31: the presenters set when the Break ends: its guide's end moves at once, journaled, kept by a Plan pushed later and by a restart; the next Break starts on the plan's", () => {
  const h = setup({ seed: 4, settings: { autoAdvance: false } });
  h.send('unlock');
  assert.deepEqual(rejected(h.send('intervalEnd', { endMs: h.env.nowMs() + 60_000 })), ['wrongScene'], 'never during a round in play');
  h.show.startInterval();
  h.advance(0.05);
  const before = h.show.snapshot().interval;
  assert.ok(before);
  const later = before.guideEndMs + 5 * 60_000;
  assert.deepEqual(rejected(h.send('intervalEnd', { endMs: later })), []);
  assert.equal(h.show.snapshot().interval?.guideEndMs, later, 'the countdown follows at once');
  const entry = journalOf(h.log).at(-1);
  assert.deepEqual(entry?.kind === 'interval.end' && [entry.round, entry.endMs], [h.show.round.number, later]);
  // Not before the Break started, nor more than INTERVAL_END_MAX_SEC after it.
  assert.deepEqual(rejected(h.send('intervalEnd', { endMs: before.sinceMs - 1 })), ['invalid']);
  assert.deepEqual(rejected(h.send('intervalEnd', { endMs: before.sinceMs + INTERVAL_END_MAX_SEC * 1000 + 1 })), ['invalid']);
  assert.equal(h.show.snapshot().interval?.guideEndMs, later, 'a refused one changes nothing');
  // A Plan pushed now keeps it (the guide is the presenters' now).
  const plan = checkGamePlan({ v: 3, edition: '26', title: 'Q', prizeReveal: 'perRound', sponsors: [], rounds: [{ number: 1, kind: 'normal', line: [], bingo: [] }, { number: 2, kind: 'normal', line: [], bingo: [] }], schedule: { startAtMs: null, roundMinutes: 25, intervalMinutes: 9 }, cheatSheet: { claimRules: [], specialRoundRules: [] } });
  assert.ok(plan.ok);
  h.show.setPlan(plan.plan);
  assert.equal(h.show.snapshot().interval?.guideEndMs, later);
  // The journal brings it back after a restart, and the record agrees with the engine's.
  const entries = journalOf(h.log);
  const record = replayJournal(entries);
  assert.equal(record.intervalEndMs, later);
  const r = setup({ seed: 4, restore: record, startSec: 0.5 });
  assert.equal(r.show.snapshot().interval?.guideEndMs, later);
  // The record forgets it once the scene changes, and the next Break is the plan's again.
  assert.deepEqual(rejected(h.send('roundIntro', { number: 2 })), []);
  assert.equal(replayJournal(journalOf(h.log)).intervalEndMs, undefined);
  h.show.startInterval();
  assert.equal(h.show.snapshot().interval?.guideEndMs, h.show.interval!.sinceMs + 9 * 60_000);
});

test("F56: Enrere at a round's intro out of a Break goes back to that Break as it was (its start, its end, its music set); journaled, so a restart comes back to it", () => {
  const h = setup({ seed: 4, settings: { autoAdvance: false } });
  h.send('unlock');
  h.show.startInterval();
  h.advance(0.05);
  // The presenters picked Pausa's set (D228) and moved the end (F31).
  h.send('intervalSet', { set: 'pausa' });
  const before = h.show.snapshot().interval;
  assert.ok(before);
  const end = before.guideEndMs + 4 * 60_000;
  h.send('intervalEnd', { endMs: end });
  h.advance(30);
  // The next round's intro: it knows it came out of a Break, so Enrere is allowed there.
  assert.deepEqual(rejected(h.send('roundIntro', { number: 2 })), []);
  assert.deepEqual([h.show.scene, h.show.snapshot().intro?.afterBreak, h.show.snapshot().interval], ['roundStart', true, null]);
  assert.equal(sceneAllows('back', h.show.sceneContext()), true);
  const record = () => replayJournal(journalOf(h.log));
  assert.deepEqual(record().intro?.fromBreak, { sinceMs: before.sinceMs, endMs: end }, 'the record keeps the Break too');
  assert.deepEqual(record(), h.show.record());
  h.advance(5);
  const back = h.send('back');
  assert.deepEqual(rejected(back), []);
  assert.deepEqual([h.show.scene, h.show.intro, h.show.snapshot().intro], ['interval', null, null]);
  assert.deepEqual(h.show.snapshot().interval, { sinceMs: before.sinceMs, nextRound: before.nextRound, guideEndMs: end }, 'its start and its end as they were');
  assert.equal(find(back, 'intervalMusic')?.set, 'pausa', 'its music set takes over from the intro track');
  assert.deepEqual([h.show.bed, h.show.bedSet, h.show.status], ['interval', 'pausa', 'hold']);
  // Journaled: the Break's scene.changed carries its start, its end comes again; the record agrees with the engine.
  const [scene, ended] = journalOf(back);
  assert.deepEqual(scene?.kind === 'scene.changed' && [scene.scene, scene.sinceMs], ['interval', before.sinceMs]);
  assert.deepEqual(ended?.kind === 'interval.end' && ended.endMs, end);
  assert.deepEqual([record().scene, record().sceneSinceMs, record().intervalEndMs, record().intro], ['interval', before.sinceMs, end, null]);
  assert.deepEqual(record(), h.show.record());
  // A restart comes back to the same Break.
  const r = setup({ seed: 4, restore: record(), startSec: 0.5 });
  assert.deepEqual(r.show.snapshot().interval, h.show.snapshot().interval);
  // The intro again, and a restart there: Enrere still goes back (the breaks' set, as a restart in a Break plays).
  h.send('roundIntro', { number: 2 });
  const s = setup({ seed: 4, restore: record(), startSec: 0.5 });
  s.send('unlock');
  assert.equal(s.show.snapshot().intro?.afterBreak, true);
  const again = s.send('back');
  assert.deepEqual(rejected(again), []);
  assert.deepEqual(s.show.snapshot().interval, { sinceMs: before.sinceMs, nextRound: before.nextRound, guideEndMs: end });
  assert.equal(find(again, 'intervalMusic')?.set, 'breaks');
  // Its Shuffle drawn, Enrere is play's again (nothing to undo before the first landing).
  h.send('newRound');
  assert.deepEqual(rejected(h.send('back')), ['wrongScene'], 'the Shuffle is running');
  h.advance(FLOW.shuffleSec + 0.1);
  assert.equal(h.show.scene, 'play');
  assert.deepEqual(rejected(h.send('back')), ['nothingToUndo']);
});

test("before the first Shuffle, Back returns to the Welcome, then to the doors with the same game and music set, including after a restart", () => {
  const h = setup({ seed: 4, settings: { autoAdvance: false }, shuffled: false });
  h.send('unlock');
  h.send('roundIntro');
  assert.equal(h.show.snapshot().intro?.afterDoors, true);
  const record = replayJournal(journalOf(h.log));
  const resumed = setup({ seed: 4, restore: record, startSec: 0.5 });
  resumed.send('unlock');
  for (const run of [h, resumed]) {
    assert.equal(sceneAllows('back', run.show.sceneContext()), true);
    assert.deepEqual(rejected(run.send('back')), []);
    assert.equal(run.show.snapshot().intro?.welcome, true);
    const back = run.send('back');
    assert.deepEqual(rejected(back), []);
    assert.equal(run.show.scene, 'before');
    assert.equal(run.show.snapshot().intro, null);
    assert.equal(find(back, 'intervalMusic')?.doors, true);
    assert.equal(run.show.record().cardsInPlay, record.cardsInPlay);
    assert.equal(run.show.record().round, null);
    assert.deepEqual(rejected(run.send('roundIntro')), []);
    assert.deepEqual(rejected(run.send('newRound')), []);
    assert.deepEqual(rejected(run.send('back')), ['wrongScene']);
  }
  assert.equal(sceneAllows('back', { scene: 'roundStart', introduced: true, celebrating: null, paused: false }), false);
});

test('Background music keeps the show running at the doors, during a Break and after the Game', () => {
  for (const scene of ['before', 'interval', 'after'] as const) {
    const h = setup({ shuffled: false });
    h.send('unlock');
    if (scene === 'interval') h.show.startInterval();
    if (scene === 'after') h.send('endGame');
    h.advance(0.1);
    const before = h.show.snapshot();
    const background = h.send('intervalSet', { set: 'pausa' });
    const music = find(background, 'intervalMusic');
    assert.equal(music?.set, 'pausa');
    assert.equal(music?.doors, undefined);
    assert.equal(music?.levelDb, 0);
    assert.equal(find(background, 'pausePlayback'), undefined);
    assert.equal(find(background, 'pauseOverlay'), undefined);
    assert.equal(h.show.snapshot().pause, null);
    assert.equal(h.show.snapshot().status, before.status);
    assert.deepEqual(h.show.snapshot().interval, before.interval);
    assert.equal(sceneAllows('roundIntro', h.show.sceneContext()), true);
    assert.equal(find(h.show.silenceHeard(), 'intervalMusic')?.set, 'pausa');
    assert.equal(find(h.send('setVolume', { key: 'songsParlem', percent: 40 }), 'setLevel'), undefined);
    h.send('pause', { on: true });
    h.send('intervalSet', { set: 'breaks' });
    assert.equal(h.show.snapshot().intervalMusic?.set, 'breaks');
    assert.ok(h.show.pause);
    h.send('pause', { on: false });
    assert.equal(h.show.snapshot().intervalMusic?.set, 'pausa');
    const regular = find(h.send('intervalSet', { set: 'breaks' }), 'intervalMusic');
    assert.equal(regular?.set, scene === 'after' ? 'end' : 'breaks');
    assert.equal(regular?.doors, scene === 'before' ? true : undefined);
    assert.equal(regular?.levelDb, INTERVAL.volumeDb);
    assert.ok(find(h.send('panic'), 'stopAll'));
    assert.equal(h.show.snapshot().musicStopped, true);
    assert.equal(h.show.snapshot().intervalMusic, null);
    assert.equal(find(h.show.silenceHeard(), 'intervalMusic'), undefined);
    assert.equal(find(h.send('intervalSet', { set: 'breaks' }), 'intervalMusic')?.set, regular?.set);
    assert.equal(h.show.snapshot().musicStopped, false);
    assert.equal(find(h.show.silenceHeard(), 'intervalMusic')?.set, regular?.set);
  }
});

test('a sound test returns to Background music and cannot undo Silence all', () => {
  const h = setup({ shuffled: false });
  h.send('unlock');
  h.send('intervalSet', { set: 'pausa' });
  h.send('soundTest', { kind: 'songs' });
  assert.equal(find(h.send('intervalSet', { set: 'breaks' }), 'intervalMusic'), undefined);
  const resumed = find(h.send('soundTest', { kind: null }), 'intervalMusic');
  assert.equal(resumed?.set, 'pausa');
  assert.equal(resumed?.levelDb, 0);
  h.send('panic');
  h.send('soundTest', { kind: 'songs' });
  assert.equal(find(h.send('soundTest', { kind: null }), 'intervalMusic'), undefined);
  assert.equal(h.show.snapshot().musicStopped, true);
});

test('Pause music changes and silence keep the saved scene, even after Panic', () => {
  const h = setup({ shuffled: false, seed: 4 });
  h.send('unlock');
  assert.deepEqual(rejected(h.send('intervalSet', { set: 'silent' })), ['wrongScene']);
  h.send('panic');
  h.send('pause', { on: true });
  const since = h.show.snapshot().pause?.sinceMs;
  assert.equal(h.show.snapshot().musicStopped, false);
  assert.equal(h.show.snapshot().intervalMusic?.set, 'pausa');
  const start = h.send('intervalSet', { set: 'breaks' });
  assert.equal(start.find(e => e.type === 'pausaMusic' && e.on && e.set === 'breaks')?.type, 'pausaMusic');
  assert.equal(find(h.send('intervalSkip'), 'intervalSkip')?.set, 'breaks');
  const track = { title: 'Local', artist: 'Band', index: 2, count: 6, cover: null, previous: true, place: 1 };
  h.show.intervalTrack(track, h.clock.t, 'breaks');
  assert.equal(find(h.send('intervalBack'), 'intervalBack')?.set, 'breaks');
  const stop = h.send('intervalSet', { set: 'silent' });
  assert.equal(find(stop, 'resumePlayback'), undefined);
  assert.equal(find(stop, 'stopAll'), undefined);
  h.show.intervalTrack(track, h.clock.t, 'breaks');
  assert.equal(h.show.snapshot().intervalMusic, null);
  assert.equal(h.show.snapshot().musicStopped, true);
  assert.deepEqual(rejected(h.send('intervalSkip')), ['wrongScene']);
  h.send('intervalSet', { set: 'pausa' });
  assert.equal(h.show.snapshot().pause?.sinceMs, since);
  assert.equal(h.show.snapshot().intervalMusic?.set, 'pausa');
  h.send('pause', { on: false });
  assert.equal(h.show.snapshot().musicStopped, true);
});
