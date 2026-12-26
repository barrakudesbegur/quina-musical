// The Trio (D683): a Suspense between three songs. The planner's looks, race, breath (never a hole, D686) and landing for every song of the
// repertoire; the machine's press, hold, release and every way out of it (a cancel, Parlem, Aguanta, Enrere, Panic, the
// auto-release), with the song that stopped back on its own clock; and the fallback to the build when a song isn't ready.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dataTest } from './support/data.ts';
import { analyses, forceNewRound, setup, songs, type SetupOptions } from './support/harness.ts';
import { breathBeats, drawDecoys, holdLooks, hookBpm, isSteady, lookEvents, openTrio, raceLooks, releaseTrio, soundsAt, tempoGap, type Place, type TrioSong } from '../engine/src/plan/trio.ts';
import { PHASES } from '../engine/src/plan/phases.ts';
import { pickHook } from '../engine/src/plan/hooks.ts';
import { eventEnd, eventStart, type PlanEvent } from '../engine/src/plan/events.ts';
import { SUSPENSE, TRIO } from '../engine/src/config.ts';
import { seededRandom } from '../engine/src/rng.ts';
import type { Hook } from '../engine/src/analysis.ts';
import type { Effect } from '../engine/src/show/show.ts';

const trioSong = (id: number, hook?: Hook | null): TrioSong | null => {
  const analysis = analyses.get(id);
  const own = analysis && (hook ?? pickHook(analysis, { bestHookOnly: true }));
  if (!analysis || !own || !isSteady(analysis, own)) return null;
  const bpm = hookBpm(analysis, own);
  // A third have a singer who comes in before the hook, up to the longest way in there is (TRIO.pickupBeats).
  const pickupSec = id % 3 ? 0 : ((0.3 + (id % 11) / 10) * 60) / bpm;
  const beats = breathBeats(bpm, pickupSec);
  return { songId: id, analysis, hook: own, bpm, heardDb: -14 - (id % 7), pickupSec, lines: [[own.downbeatSec - 0.1, own.downbeatSec + 3]], groove: 4, breath: id % 2 ? -beats : 8 - beats };
};
const looksOf = (events: readonly PlanEvent[]) => events.flatMap((e) => (e.kind === 'look' ? [e] : []));
/** The songs with their tempos, as the engine gets them from the index. */
const tempoSongs = songs.map((s) => ({ ...s, bpm: analyses.get(s.id)!.tempo.bpm, beatsPerBar: analyses.get(s.id)!.tempo.beatsPerBar }));

test('the looks go round the three as drawn, shorter after the first round, faster every round; the race never starts on the song playing nor ends on the one that lands', () => {
  for (const order of [[0, 1, 2], [2, 0, 1], [1, 0, 2]] as Place[][]) for (const lands of [0, 1, 2] as Place[]) for (const bpm of [75, 100, 128, 174]) {
    const looks = holdLooks(bpm, order, 100, 130);
    assert.ok(looks.at(-1)!.end >= 130 && looks.at(-1)!.at < 130);
    looks.forEach((l, i) => {
      assert.equal(l.who, order[i % 3]);
      if (i) {
        assert.equal(l.at, looks[i - 1].end, 'no hole between looks');
        assert.notEqual(l.who, looks[i - 1].who);
        assert.ok(l.bpm >= looks[i - 1].bpm);
        assert.equal(l.beat, looks[i - 1].beat + looks[i - 1].beats);
      }
      assert.ok(l.end - l.at <= Math.max(TRIO.lookSec, (4 * 60) / (bpm * TRIO.start)) + 1e-9);
    });
    for (const last of looks.slice(0, 7)) {
      const race = raceLooks(bpm, lands, last.end, last);
      assert.notEqual(race[0].who, last.who, 'the race never starts on the song playing');
      assert.notEqual(race.at(-1)!.who, lands, 'nor ends on the one that lands');
      race.forEach((l, i) => {
        if (i) assert.notEqual(l.who, race[i - 1].who);
        assert.ok(l.beats >= 1 && (!i || (l.beats <= race[i - 1].beats && l.end - l.at < race[i - 1].end - race[i - 1].at)), 'ever shorter, never a syllable (D687)');
      });
      assert.ok(Math.abs(race.at(-1)!.bpm - bpm * TRIO.top) < 1e-9);
    }
  }
});

test('the two beside the next song go at its tempo, or at half or double it; with none near, there is no Trio', () => {
  assert.ok(tempoGap(64, 128) < 1e-9 && tempoGap(128, 64) < 1e-9 && tempoGap(120, 128) < 0.08);
  const rng = seededRandom(4);
  const pending = [{ id: 1, bpm: 126 }, { id: 2, bpm: 90 }, { id: 3, bpm: 65 }, { id: 4, bpm: 130 }, { id: 5, bpm: 128, beatsPerBar: 3 }];
  for (let n = 0; n < 50; n++) {
    const drawn = drawDecoys({ bpm: 128 }, pending, rng)!;
    assert.equal(new Set(drawn).size, 3, 'two and a spare');
    for (const id of drawn) assert.ok([1, 3, 4].includes(id));
  }
  assert.equal(drawDecoys({ bpm: 128 }, [{ id: 2, bpm: 90 }, { id: 4, bpm: 130 }], rng), null);
  assert.equal(drawDecoys({ bpm: 128, beatsPerBar: 3 }, pending, rng), null);
  assert.equal(drawDecoys({}, pending, rng), null);
});

dataTest('every song of the repertoire has two to stand beside it while a round is long, and its Trio is sound from the press to the landing', () => {
  const rng = seededRandom(8);
  let without = 0;
  for (const next of tempoSongs) {
    const drawn = drawDecoys(next, tempoSongs.filter((s) => s.id !== next.id), rng);
    const landing = trioSong(next.id);
    const beside = (drawn ?? []).flatMap((id) => trioSong(id) ?? []).filter((s) => landing && tempoGap(s.bpm, landing.bpm) <= TRIO.farTempo).slice(0, 2);
    if (!landing || beside.length < 2) { without++; continue; }
    const lands = Math.floor(rng() * 3) as Place;
    const three = [...beside];
    three.splice(lands, 0, landing);
    const playing = beside[0].analysis;
    const now = 500;
    const offset = pickHook(playing, { bestHookOnly: true })!.downbeatSec;
    const open = openTrio({ now, A: { songId: beside[0].songId, analysis: playing, deck: { startCtx: 490, offset, rate: 1 } }, three: three as [TrioSong, TrioSong, TrioSong], lands, order: [2, 0, 1], phase: PHASES.mid, releaseBy: now + 30 });
    const trio = open.trio!;
    assert.ok(open.loopStart > now + TRIO.stopAfterSec - 1e-9 && open.loopStart < now + 2.5, `starts at once (${open.loopStart - now})`);
    for (const e of open.events) assert.ok(eventStart(e) >= now - 1e-9);
    for (const held of [0, 1, 3, 5]) {
      // The first look is scheduled with the press when it is this near (show.ts tickSuspense).
      if (!held && trio.looks[0].at - now < SUSPENSE.scheduleAheadSec) continue;
      const releaseAt = held ? soundsAt(trio, held)! - 0.33 : now + 0.05;
      const plan = releaseTrio({ open, trio, releaseAt, firstFree: held, id: 'x' }).plan;
      const heard = trio.looks.slice(0, held).flatMap((l, i) => lookEvents(trio, l, trio.looks[i - 1]));
      const all = looksOf([...heard, ...plan.events]).sort((a, b) => a.at - b.at);
      for (const e of all) {
        assert.ok(e.end > e.at && e.offset >= 0 && e.rate > 0.75 && e.rate < 1.35, `look ${JSON.stringify(e)}`);
        assert.ok(e.end <= plan.trio!.gapAt + 1e-9, 'nothing after the race');
        assert.ok(e.inSec > 0 && e.outSec > 0 && e.inSec + e.outSec <= e.end - e.at + 1e-9, 'it is up before it goes');
        // A song beside the next one is decoded only this far round its hook.
        const own = three.find((s) => s.songId === e.songId)!.hook.downbeatSec;
        assert.ok(e.offset >= Math.max(0, own - TRIO.leadSec) - 1e-9 && e.offset + (e.end - e.at) * e.rate <= own + TRIO.tailSec, `heard past what is decoded: ${JSON.stringify(e)}`);
      }
      // Every record comes in under the one before and takes over from it round its beat (D687): never a cut, never a dip.
      const power = (e: (typeof all)[number], t: number) => {
        if (t <= e.at || t >= e.end) return 0;
        return Math.sin((Math.PI / 2) * Math.min(1, (t - e.at) / e.inSec, (e.end - t) / e.outSec)) ** 2;
      };
      for (const [i, e] of all.entries()) {
        if (!i) continue;
        const over = all[i - 1].end - e.at;
        assert.ok(over > 0.1, `an overlap of ${over.toFixed(3)} s`);
        for (let t = e.at; t < all[i - 1].end; t += 0.01) {
          const sum = all.reduce((n, x) => n + power(x, t), 0);
          assert.ok(sum > 0.8 && sum < 2.05, `${sum.toFixed(2)} of a record's power, ${(t - e.at).toFixed(2)} s into the overlap`);
        }
      }
      // Something plays all along, from the stop to the breath.
      let until = open.loopStart;
      for (const e of all) {
        assert.ok(e.at <= until + 1e-6, `a hole of ${(e.at - until).toFixed(3)} s`);
        until = Math.max(until, e.end);
      }
      assert.ok(Math.abs(until - plan.trio!.gapAt) < 1e-6);
      // The breath is short, and its drums play from the last look to where the song comes in (D686).
      const { gapAt } = plan.trio!;
      assert.ok(plan.T - gapAt > 0.45 && plan.T - gapAt < (landing.pickupSec ? 1.9 : 1.05), `a breath of ${plan.T - gapAt}`);
      const alone = plan.b.startCtx - gapAt;
      assert.ok(alone >= TRIO.breathAloneSec - TRIO.cutSec - 1e-9 && alone < 1.05, `${alone} s before anything of the song that lands`);
      const breath = plan.events.flatMap((e) => (e.kind === 'floor' && e.at >= gapAt - 1e-9 ? [e] : []));
      assert.equal(breath.length, 1);
      assert.ok(Math.abs(breath[0].at - gapAt) < 1e-9 && breath[0].end >= plan.b.startCtx, 'no hole before it lands');
      // The echo is shared: as every other move finds it, soon after the landing.
      const echo = plan.events.flatMap((e) => (e.kind === 'set' && e.target === 'echo.return' ? [e] : [])).at(-1)!;
      assert.ok(echo.value === 1 && echo.at > plan.T && echo.at < plan.T + 0.5);
      assert.ok(plan.b.startCtx > plan.trio!.gapAt && plan.b.startCtx <= plan.T);
      assert.ok(Math.abs(plan.b.offset + (plan.T - plan.b.startCtx) - plan.hook.downbeatSec) < 1e-9, 'its hook on T');
      for (const e of plan.events) {
        assert.ok(eventStart(e) >= releaseAt - 1e-9, 'nothing scheduled in the past');
        if (e.kind === 'floor') assert.ok(e.rate > 0.8 && e.rate < 1.25 && eventEnd(e) <= plan.T + 1e-9);
      }
    }
  }
  assert.ok(without <= tempoSongs.length * 0.12, `${without} of ${tempoSongs.length} without two`);
});

/** The machine with every song's Trio ready (or not: `ready`). */
function game({ ready = () => true, ...options }: SetupOptions & { ready?: (id: number) => boolean } = {}) {
  const h = setup({
    settings: { autoAdvance: false, pace: 22 }, songs: tempoSongs, ...options,
    env: { trioLanding: (id, hook) => (ready(id) ? trioSong(id, hook) : null), trioBeside: (id) => (ready(id) ? trioSong(id) : null), ...options.env },
  });
  h.send('unlock');
  return h;
}
type Game = ReturnType<typeof game>;
const play = (h: Game, until: () => boolean, seconds = 60) => {
  for (let n = 0; n < seconds * 40 && !until(); n++) h.advance(0.025);
  assert.ok(until(), 'it never came');
};
const landedOn = (h: Game, position: number) => play(h, () => h.show.position === position && h.show.status === 'playing');
const since = (h: Game, from: number) => h.log.slice(from) as Effect[];
/** A game with its first song playing and a Suspense just pressed, as a Trio. */
function pressed(options: Parameters<typeof game>[0] = {}) {
  // Another seed when the song that comes has no two to go with it.
  for (let seed = 3; seed < 40; seed++) {
    const h = game({ seed, ...options });
    h.send('next');
    landedOn(h, 0);
    h.advance(6);
    const mark = h.log.length;
    h.send('suspense', { on: true });
    if (h.show.suspense?.open.trio) return { h, mark };
  }
  throw new Error('no Trio in any seed');
}

dataTest('held and let go: the looks come one by one just ahead of time, then the race, and the song lands and counts once', () => {
  const { h, mark } = pressed();
  const s = h.show.suspense!;
  const trio = s.open.trio!;
  assert.equal(trio.three[trio.lands].songId, h.show.queue[1]);
  for (const song of trio.three) assert.ok(h.show.queue.slice(1).includes(song.songId), 'all three still to play');
  const openedAt = h.clock.t;
  while (h.clock.t < openedAt + 9) {
    h.advance(0.025);
    // Nothing is asked for late: a singer's way in included, with room for a release to change what comes.
    assert.ok(soundsAt(trio, h.show.suspense!.nextBar)! > h.clock.t + SUSPENSE.minReleaseLeadSec);
  }
  h.send('suspense', { on: false });
  const plan = h.show.transition!.plan;
  assert.equal(plan.b.songId, h.show.queue[1]);
  assert.ok(plan.T - h.clock.t < 12, `lands ${(plan.T - h.clock.t).toFixed(1)} s after letting go`);
  landedOn(h, 1);
  const effects = since(h, mark);
  assert.equal(effects.filter((e) => e.type === 'startTransition').length, 1);
  assert.equal(effects.filter((e) => e.type === 'landed').length, 1);
  assert.equal(effects.filter((e) => e.type === 'cue').length, 0, 'the song that stopped never repeats');
  // The next song goes on as ever.
  h.advance(8);
  h.send('next');
  landedOn(h, 2);
});

dataTest('nothing on the screen gives away which one lands: not its place, nor when the window first reaches it', () => {
  const place = [0, 0, 0];
  const turn = [0, 0, 0];
  for (let seed = 1; seed <= 240; seed++) {
    const h = game({ seed });
    h.send('next');
    landedOn(h, 0);
    h.advance(6);
    h.send('suspense', { on: true });
    const trio = h.show.suspense?.open.trio;
    if (!trio) continue;
    place[trio.lands]++;
    turn[trio.looks.findIndex((l) => l.who === trio.lands)]++;
  }
  const n = place.reduce((a, b) => a + b);
  assert.ok(n > 150, `${n} Trios`);
  for (const k of [...place, ...turn]) assert.ok(k > n * 0.22 && k < n * 0.45, `places ${place}, turns ${turn} of ${n}`);
});

test('however it lets go by itself, the race follows the look being heard with no hole', () => {
  for (let bpm = 70; bpm <= 180; bpm += 3.7) for (let wait = 0; wait < 1; wait += 0.09) {
    const [now, start] = [100, 100.2 + wait];
    const looks = holdLooks(bpm, [1, 2, 0], start, now + SUSPENSE.autoReleaseSec + SUSPENSE.scheduleAheadSec);
    // What the show has scheduled by its last pass before the auto-release (25 ms apart).
    const heard = looks.filter((l) => l.at - SUSPENSE.scheduleAheadSec <= now + SUSPENSE.autoReleaseSec - 0.025);
    assert.ok(heard.at(-1)!.end >= now + SUSPENSE.autoReleaseSec + SUSPENSE.minReleaseLeadSec, `${bpm} bpm from ${start}`);
  }
});

dataTest('it lets go by itself, as any Suspense', () => {
  const { h } = pressed();
  const at = h.clock.t;
  play(h, () => h.show.transition != null, SUSPENSE.autoReleaseSec + 1);
  assert.ok(h.clock.t - at >= SUSPENSE.autoReleaseSec - 0.05);
  landedOn(h, 1);
});

for (const phase of ['held', 'race'] as const) {
  dataTest(`a way out while ${phase === 'held' ? 'it is held' : 'the race runs'}: the song that stopped is back on its own clock, and nothing lands`, () => {
    for (const out of ['cancel', 'hold', 'stay', 'back'] as const) {
      const { h, mark } = pressed();
      const before = { ...h.show.current! };
      h.advance(7);
      if (phase === 'race') {
        h.send('suspense', { on: false });
        h.advance(1);
        assert.ok(h.show.transition);
      }
      if (out === 'cancel') {
        if (phase === 'race') continue; // once let go it is a Spin: Parlem, Aguanta or Enrere cancel it
        h.send('suspense', { on: false, cancel: true });
      } else if (out === 'back') h.send('back');
      else h.send('hold', { on: true, duck: out === 'hold' });
      h.advance(1);
      assert.equal(h.show.suspense, null, out);
      assert.equal(h.show.transition, null, out);
      assert.equal(h.show.position, 0, `${out}: nothing landed`);
      const cur = h.show.current;
      assert.ok(cur && cur.songId === before.songId, `${out}: the song is back`);
      assert.ok(Math.abs((cur.offset - cur.startCtx) - (before.offset - before.startCtx)) < 0.01 || h.show.loop, `${out}: on its own clock`);
      assert.ok(since(h, mark).some((e) => e.type === 'cancelTransition'));
      h.send('next');
      landedOn(h, 1);
    }
  });
}

dataTest('a cancel goes back to where it started: the song playing on, or Aguanta (D144)', () => {
  const { h } = pressed();
  h.advance(1);
  h.send('suspense', { on: false, cancel: true });
  assert.equal(h.show.status, 'playing');
  // From Aguanta, with its song on repeat: nothing starts again under the looks.
  h.send('hold', { on: true, duck: false });
  h.advance(2);
  const mark = h.log.length;
  h.send('suspense', { on: true });
  assert.ok(h.show.suspense?.open.trio);
  assert.equal(h.show.loop, null);
  h.advance(4);
  assert.equal(since(h, mark).filter((e) => e.type === 'cue').length, 0);
  h.send('suspense', { on: false, cancel: true });
  assert.equal(h.show.status, 'hold');
  assert.equal(h.show.hold?.ducked, false);
  h.send('next');
  landedOn(h, 1);
});

dataTest('Pausa, Panic, a claim and a new round leave nothing of it behind', () => {
  for (const race of [false, true]) for (const way of ['pause', 'panic', 'claim', 'newRound'] as const) {
    const { h } = pressed();
    h.advance(5);
    if (race) {
      h.send('suspense', { on: false });
      h.advance(1);
    }
    const what = `${way}${race ? ' in the race' : ''}`;
    if (way === 'pause') h.send('pause', { on: true });
    else if (way === 'panic') h.send('panic');
    else if (way === 'claim') h.send('hold', { on: true, duck: true });
    else forceNewRound(h);
    h.advance(3);
    assert.equal(h.show.suspense, null, what);
    assert.equal(h.show.transition, null, what);
    if (way === 'pause') h.send('pause', { on: false });
    if (way !== 'newRound') assert.equal(h.show.position, 0, `${what}: nothing landed`);
    if (way === 'panic') h.send('unlock');
    h.advance(3);
    const from = h.show.position;
    h.send('next');
    landedOn(h, from + 1);
  }
});

dataTest('from Parlem, and from a Spin whose song has not begun to leave, it is a Trio all the same; after that, the build', () => {
  const parlem = pressed();
  parlem.h.send('suspense', { on: false, cancel: true });
  parlem.h.send('hold', { on: true, duck: true });
  parlem.h.advance(1);
  parlem.h.send('suspense', { on: true });
  assert.ok(parlem.h.show.suspense?.open.trio);
  assert.ok(parlem.h.log.some((e) => (e as Effect).type === 'duck'));
  parlem.h.advance(4);
  parlem.h.send('suspense', { on: false });
  landedOn(parlem.h, 1);
  let early = 0;
  let late = 0;
  for (let seed = 3; seed < 20; seed++) for (const begun of [false, true]) {
    const h = game({ seed, settings: { autoAdvance: false, pace: 30 } });
    h.send('next');
    landedOn(h, 0);
    h.advance(6);
    h.send('next');
    const spin = h.show.transition;
    if (!spin) continue;
    h.advance(begun ? Math.max(0.2, spin.aExitStart! + 0.1 - h.clock.t) : 0.2);
    const left = spin.aExitStart != null && spin.aExitStart <= h.clock.t + 0.05;
    if (h.show.transition !== spin || spin.T - h.clock.t < 0.6) continue;
    h.send('suspense', { on: true });
    const s = h.show.suspense;
    if (!s) continue;
    if (left) {
      late++;
      assert.ok(!s.open.trio, 'its song had begun to leave');
    } else if (s.open.trio) early++;
    h.advance(4);
    h.send('suspense', { on: false });
    landedOn(h, 1);
  }
  assert.ok(early > 3, `${early} Trios from a Spin`);
  assert.ok(late > 3, `${late} builds from a Spin that had begun`);
});

dataTest('without one of the songs ready it is the build over the song playing, as before', () => {
  const h = game({ seed: 3, ready: () => false });
  h.send('next');
  landedOn(h, 0);
  h.advance(6);
  h.send('suspense', { on: true });
  assert.ok(h.show.suspense && !h.show.suspense.open.trio && h.show.suspense.open.overA);
  h.advance(5);
  h.send('suspense', { on: false });
  landedOn(h, 1);
});
