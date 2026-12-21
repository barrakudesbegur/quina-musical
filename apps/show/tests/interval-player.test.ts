// The music sets' player (audio/interval.ts) going back (5 Dec 2026, the user: "in breaks there's a next song button, can
// you also add a prev song button? … it disables when there's no prev song. it does a transition, as clicking next
// does"): the tracks a run played are what «back» goes to and what each report's `previous` says, through skips and
// backs, the set picked again in its Break (the same run), another run, and Pausa. On a silent fake context whose clock
// the test moves in the engine's 25 ms steps, with synthetic tracks a fake fetch serves; no prepared data needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AudioGraph } from '../engine/src/audio/graph.ts';
import { IntervalPlayer, type IntervalTrackNow } from '../engine/src/audio/interval.ts';
import { FakeAudioContext, silentBody } from './support/fake-audio.ts';

const SR = 1000;
const TRACK_SEC = 60;
const SLUGS = ['alpha', 'bravo', 'charlie', 'delta', 'echo'];

/** A track's JSON as tools/prep/interval.py writes it: 120 bpm in 4/4 from 0.5 s, its sound to a second before its end. */
function trackJson(slug: string) {
  const beats: number[] = [];
  for (let t = 0.5; t <= TRACK_SEC; t += 0.5) beats.push(t);
  return {
    schemaVersion: 1, slug, title: slug, artist: 'Test', position: null, sampleRate: SR, durationSec: TRACK_SEC,
    tempo: { bpm: 120, beatsPerBar: 4 }, beats, downbeats: beats.filter((_, i) => i % 4 === 0),
    edges: { startSec: 0.2, endSec: TRACK_SEC - 1, fadeStartSec: TRACK_SEC - 3, firstDownbeatSec: 0.5 },
    loudness: { gainToTargetDb: 0 }, cover: false,
  };
}

/** The relay's routes for the breaks' set, as fetch; how many times each track's audio was fetched. */
function serveSet(): { fetched: Map<string, number>; restore: () => void } {
  const real = globalThis.fetch;
  const fetched = new Map<string, number>();
  globalThis.fetch = async (input: string | URL | Request) => {
    const url = String(input);
    if (url === '/data/interval/pausa/index.json') return Response.json({ tracks: [] });
    if (url === '/data/interval/breaks/index.json') return Response.json({ tracks: SLUGS.map((slug) => ({ slug })) });
    const json = /^\/data\/interval\/breaks\/([a-z]+)\.json$/.exec(url);
    if (json?.[1]) return Response.json(trackJson(json[1]));
    const audio = /^\/intervalaudio\/breaks\/([a-z]+)\.flac$/.exec(url);
    if (audio?.[1]) {
      fetched.set(audio[1], (fetched.get(audio[1]) ?? 0) + 1);
      return new Response(silentBody(TRACK_SEC));
    }
    return new Response(null, { status: 404 });
  };
  return { fetched, restore: () => (globalThis.fetch = real) };
}

test("a run's tracks: «back» steps back through them to its first, whose report says none came before; the order goes on from the track it left; not during a handover", async (t) => {
  const { fetched, restore } = serveSet();
  t.after(restore);
  const ctx = new FakeAudioContext(SR);
  // The player reads only its context from the graph, and connects its level to `out`.
  const graph = { ctx } as unknown as AudioGraph;
  const player = new IntervalPlayer(graph, { set: 'breaks', out: ctx.createGain() as unknown as AudioNode });
  const reports: IntervalTrackNow[] = [];
  // The machine's part: where the order goes on from in another run (one past the furthest track that came in).
  let next = 0;
  player.onTrack = (track) => {
    reports.push(track);
    next = Math.max(next, track.place + 1);
  };
  const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
  /** The engine's loop: 25 ms steps, the player's tick at each, until the `n`th report (a handover on its downbeat). */
  const report = async (n: number) => {
    const end = ctx.currentTime + 20;
    while (reports.length < n) {
      assert.ok(ctx.currentTime < end, `report ${n} never came`);
      ctx.currentTime += 0.025;
      player.tick();
      for (let i = 0; i < 4; i++) await settle();
    }
    return reports[n - 1];
  };
  const seen = () => reports.map((r) => [r.title, r.previous]);

  // A Break's run: its first track, then two skips.
  player.start({ gameId: 'g-back', run: 1000, place: next });
  const one = await report(1);
  player.skip();
  const two = await report(2);
  player.skip();
  const three = await report(3);
  assert.deepEqual(seen(), [[one.title, false], [two.title, true], [three.title, true]]);
  assert.equal(new Set([one.title, two.title, three.title]).size, 3);
  assert.equal(fetched.get(two.title), 1);
  // Back twice: to the second (its audio fetched again: only the playing track and the next stay decoded), then the first.
  assert.equal(player.back(), true);
  player.back(); // pressed again while it loads: still one step
  assert.deepEqual([(await report(4)).title, reports[3].previous], [two.title, true]);
  assert.equal(fetched.get(two.title), 2, 'decoded again to go back to it');
  assert.equal(player.back(), true);
  assert.deepEqual([(await report(5)).title, reports[4].previous], [one.title, false], "the run's first: nothing before it");
  assert.equal(player.back(), false);
  // Forward again: the track it left, then the order on from there.
  player.skip();
  assert.equal(player.back(), false, 'not while a handover is under way');
  assert.deepEqual([(await report(6)).title, reports[5].previous], [two.title, true]);

  // The Break picks Pausa's set and its own again (D228): the same run, so «back» still reaches what it played.
  player.stop({ fadeSec: 0.1 });
  player.start({ gameId: 'g-back', run: 1000, place: next });
  assert.deepEqual([(await report(7)).title, reports[6].previous], [three.title, true], 'on from where it was, with its tracks before');
  player.back();
  assert.equal((await report(8)).title, two.title);

  // Pausa over it (D128) and back: the track comes back in its run.
  const saved = player.suspend({ fadeSec: 0.1 });
  assert.ok(saved);
  player.resume(saved, { fadeSec: 0.1 });
  assert.equal(reports.length, 8, 'finish emitting the command state first');
  await settle();
  assert.deepEqual([reports[8].title, reports[8].previous], [two.title, true]);

  // The next Break: another run, nothing before its first track.
  player.stop({ fadeSec: 0.1 });
  player.start({ gameId: 'g-back', run: 2000, place: next });
  assert.equal((await report(10)).previous, false);
  assert.equal(player.back(), false);
  // A run started with none (Pausa's own music): always a run of its own.
  player.stop({ fadeSec: 0.1 });
  player.start({ gameId: 'g-back', place: next });
  assert.equal((await report(11)).previous, false);
});

/** A breaks' player on the fake context, the engine's loop, and the machine's part: the place another run starts at. */
function playerRig(ctx: FakeAudioContext, set: 'breaks' | 'end' = 'breaks') {
  // The player reads only its context from the graph, and connects its level to `out`.
  const graph = { ctx } as unknown as AudioGraph;
  const player = new IntervalPlayer(graph, { set, out: ctx.createGain() as unknown as AudioNode });
  const reports: IntervalTrackNow[] = [];
  const rig = { player, reports, next: 0 };
  player.onTrack = (track) => {
    reports.push(track);
    rig.next = Math.max(rig.next, track.place + 1);
  };
  return rig;
}

const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
/** The engine's loop: 25 ms steps, every player's tick at each, until `reports` has `n` (a handover on its downbeat). */
async function reportOf(ctx: FakeAudioContext, player: IntervalPlayer, reports: readonly IntervalTrackNow[], n: number): Promise<IntervalTrackNow> {
  const end = ctx.currentTime + 20;
  while (reports.length < n) {
    assert.ok(ctx.currentTime < end, `report ${n} never came`);
    ctx.currentTime += 0.025;
    player.tick();
    for (let i = 0; i < 4; i++) await settle();
  }
  const r = reports[n - 1];
  assert.ok(r);
  return r;
}

test('sound check rotates excerpts without reporting tracks, then a live playlist starts normally', async t => {
  const { restore } = serveSet();
  t.after(restore);
  const ctx = new FakeAudioContext(SR);
  const { player, reports } = playerRig(ctx, 'end');
  const advance = async (seconds: number) => {
    const until = ctx.currentTime + seconds;
    while (ctx.currentTime < until) {
      ctx.currentTime += 0.025;
      player.tick();
      await settle();
    }
  };

  player.start({ gameId: 'test', place: 0, audition: true });
  await advance(1);
  const first = player.title;
  assert.ok(first);
  await advance(8);
  assert.equal(player.title, first, 'more time to listen than a short song hook');
  await advance(2);
  assert.ok(player.title && player.title !== first);
  const second = player.title;
  await advance(10);
  assert.ok(player.title && player.title !== second && player.title !== first);
  assert.equal(reports.length, 0);
  const excerpt = player.suspend({ fadeSec: 0.03 });
  assert.ok(excerpt && excerpt.posSec > 20 && excerpt.posSec < 23, 'third song also starts inside the recording');

  player.start({ gameId: 'live', place: 0, run: 1 });
  await advance(12);
  assert.equal(reports.length, 1);
  assert.equal(reports[0].place, 0);
  const live = player.suspend({ fadeSec: 0.03 });
  assert.ok(live && Math.abs(live.posSec - 12) < 0.4, 'normal playback starts at the intro and keeps going');
});

test('a failed audition download cannot skip the live opener, even if it settles after Stop', async t => {
  const { restore } = serveSet();
  t.after(restore);
  const serve = globalThis.fetch;
  for (const late of [false, true]) {
    const ctx = new FakeAudioContext(SR);
    const { player, reports } = playerRig(ctx);
    await player.prepare();
    let fail!: () => void;
    const pending = new Promise<Response>(resolve => { fail = () => resolve(new Response(null, { status: 503 })); });
    let requests = 0;
    globalThis.fetch = async input => {
      if (String(input).startsWith('/intervalaudio/') && ++requests === 1) return pending;
      return serve(input);
    };
    const start = { gameId: 'same-order', place: 0 };
    player.start({ ...start, audition: true });
    await settle();
    assert.equal(requests, 1);
    if (!late) {
      fail();
      await settle();
    }
    player.stop();
    player.start(start);
    await settle();
    if (late) fail();
    assert.equal((await reportOf(ctx, player, reports, 1)).place, 0);
  }
});

test("7 Dec 2026: one order over the doors, every Break and closing: no track plays again until every other has, the next pass never opens with the one that just ended, and a restarted engine goes on from the journaled place", async (t) => {
  // The user: "the descans shuffle should be kept during intervals, so the same song doesnt play again until all other
  // played, among all breaks."
  const { restore } = serveSet();
  t.after(restore);
  const ctx = new FakeAudioContext(SR);
  const doors = playerRig(ctx);
  const breaks = playerRig(ctx);
  const heard: IntervalTrackNow[] = [];
  /** A run of `tracks` tracks on a player: started where the machine says, a skip between tracks, stopped at the end. */
  const run = async (rig: ReturnType<typeof playerRig>, at: number, tracks: number) => {
    rig.player.start({ gameId: 'g-bag', run: at, place: rig.next });
    for (let i = 0; i < tracks; i++) {
      if (i) rig.player.skip();
      heard.push(await reportOf(ctx, rig.player, rig.reports, rig.reports.length + 1));
      for (let k = 0; k < 8; k++) await settle(); // the next one decodes
    }
    rig.player.stop({ fadeSec: 0.1 });
  };
  // The doors (their own player and slider, D366), then the Breaks, each on from the furthest place the other reached.
  await run(doors, 1000, 3);
  breaks.next = doors.next;
  await run(breaks, 2000, 1);
  await run(breaks, 3000, 2);
  // The engine restarts: a fresh player, at the place the journal kept (GameRecord.musicNext).
  const restarted = playerRig(ctx, 'end');
  restarted.next = breaks.next;
  await run(restarted, 4000, 4);

  const titles = heard.map((r) => r.title);
  assert.deepEqual(heard.map((r) => r.place), [...Array(10).keys()], 'each track on from the one before, across runs and the restart');
  assert.deepEqual(titles.slice(0, 5).toSorted(), SLUGS.toSorted(), 'the first pass: every track once');
  assert.deepEqual(titles.slice(5, 10).toSorted(), SLUGS.toSorted(), 'the second pass: every track once again');
  assert.notEqual(titles[5], titles[4], 'the second pass never opens with the track that ended the first');
  assert.deepEqual(heard.map((r) => r.previous), [false, true, true, false, false, true, false, true, true, true], 'each run its own «back»');
});

test("7 Dec 2026: a track whose handover was planned but never came in before the set stopped is still to play: the same run (its set picked again) starts with it", async (t) => {
  const { restore } = serveSet();
  t.after(restore);
  const ctx = new FakeAudioContext(SR);
  const rig = playerRig(ctx);
  rig.player.start({ gameId: 'g-planned', run: 1000, place: 0 });
  const first = await reportOf(ctx, rig.player, rig.reports, 1);
  for (let k = 0; k < 8; k++) await settle(); // the next one decodes, so the skip plans its handover at once
  assert.equal(rig.player.skip(), true);
  ctx.currentTime += 0.025;
  rig.player.tick(); // planned: it comes in on the next downbeat, at least skipLeadSec ahead
  assert.equal(rig.reports.length, 1);
  rig.player.stop({ fadeSec: 0.1 });
  rig.player.start({ gameId: 'g-planned', run: 1000, place: rig.next });
  const again = await reportOf(ctx, rig.player, rig.reports, 2);
  assert.equal(again.place, first.place + 1, 'the track that never came in');
  assert.equal(again.previous, true, 'the same run: what it played stays');
});

test('Background music saves a track and its offset only until a stop or another run', async (t) => {
  const { restore } = serveSet();
  t.after(restore);
  for (const action of ['resume', 'stop', 'new run']) {
    const ctx = new FakeAudioContext(SR);
    const { player, reports } = playerRig(ctx);
    const start = { gameId: 'music', place: 0, run: 1 };
    player.start(start);
    const one = await reportOf(ctx, player, reports, 1);
    ctx.currentTime += 12;
    player.interrupt({ at: ctx.currentTime, fadeSec: 0.3 });
    ctx.currentTime += 30;
    player.interrupt({ at: ctx.currentTime, fadeSec: 0.3 });
    if (action === 'stop') player.stop();
    player.start({ ...start, place: 1, run: action === 'new run' ? 2 : 1 });
    assert.equal(reports.length, 1, 'a synchronous report would be overwritten by the command snapshot');
    const next = await reportOf(ctx, player, reports, 2);
    assert.equal(next.title === one.title, action === 'resume');
    const saved = player.suspend();
    assert.ok(saved);
    assert.equal(saved.posSec >= 12 && saved.posSec < 13, action === 'resume');
  }
});

test('an empty playlist lets the silence watchdog see that loading has ended', async (t) => {
  const { restore } = serveSet();
  t.after(restore);
  const ctx = new FakeAudioContext(SR);
  const player = new IntervalPlayer({ ctx } as unknown as AudioGraph, { set: 'pausa', out: ctx.createGain() as unknown as AudioNode });
  player.start({ gameId: 'missing', place: 0 });
  assert.equal(player.playing, true);
  await settle();
  assert.equal(player.playing, false);
});

test('the interrupted track resumes, then skips tracks heard during the show Pause', async (t) => {
  const { restore } = serveSet();
  t.after(restore);
  for (const shared of [false, true]) {
    const ctx = new FakeAudioContext(SR);
    const { player, reports } = playerRig(ctx);
    const start = { gameId: 'music', place: 0, run: 1 };
    player.start(start);
    await reportOf(ctx, player, reports, 1);
    ctx.currentTime += 12;
    if (shared) {
      player.interrupt({ at: ctx.currentTime, fadeSec: 0.3 });
      player.start({ ...start, place: 3 });
    } else {
      const saved = player.suspend({ fadeSec: 0.3 });
      assert.ok(saved);
      player.resume(saved, { place: 3 });
    }
    assert.equal((await reportOf(ctx, player, reports, 2)).place, 0);
    player.skip();
    assert.equal((await reportOf(ctx, player, reports, 3)).place, 3);
  }
});
