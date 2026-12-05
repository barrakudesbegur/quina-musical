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
  const player = new IntervalPlayer(graph, { source: { set: 'breaks', folder: 'breaks', ordered: false }, out: ctx.createGain() as unknown as AudioNode });
  const reports: IntervalTrackNow[] = [];
  player.onTrack = (track) => void reports.push(track);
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
  player.start({ gameId: 'g-back', run: 1000 });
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
  player.start({ gameId: 'g-back', run: 1000 });
  assert.deepEqual([(await report(7)).title, reports[6].previous], [three.title, true], 'on from where it was, with its tracks before');
  player.back();
  assert.equal((await report(8)).title, two.title);

  // Pausa over it (D128) and back: the track comes back in its run.
  const saved = player.suspend({ fadeSec: 0.1 });
  assert.ok(saved);
  player.resume(saved, { fadeSec: 0.1 });
  assert.deepEqual([reports[8].title, reports[8].previous], [two.title, true]);

  // The next Break: another run, nothing before its first track.
  player.stop({ fadeSec: 0.1 });
  player.start({ gameId: 'g-back', run: 2000 });
  assert.equal((await report(10)).previous, false);
  assert.equal(player.back(), false);
  // A run started with none (Pausa's own music): always a run of its own.
  player.stop({ fadeSec: 0.1 });
  player.start({ gameId: 'g-back' });
  assert.equal((await report(11)).previous, false);
});
