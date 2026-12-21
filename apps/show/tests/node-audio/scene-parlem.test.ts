// The music sets play on under Parlem (the user, 5 Dec 2026: "When in parlem during a break (or start and end), the
// songs dont need to loop. the loop is only meant for the round songs that cannot be disclosed if presenter is not
// expecting it, but the other music pools they can play normally"): at the doors, in the Break and on the end screen
// Parlem only lowers the set (`sceneParlem`, the runtime's setLevel), and its player hands over to the next track as it
// does without Parlem. Here the doors' player (the breaks' playlist on the [doors] slider), on the show's own graph in
// Node with the night's files, plays a track's last seconds at Parlem's level: the next track comes in on its natural
// handover and plays on, at the same level.
import test from 'node:test';
import assert from 'node:assert/strict';
import { VOLUME_DEFAULTS, volumeDb } from '@quina/protocol';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { IntervalPlayer, type IntervalTrackNow } from '../../engine/src/audio/interval.ts';
import { INTERVAL } from '../../engine/src/config.ts';
import { naturalHandoverSec, trackAt } from '../../engine/src/interval/plan.ts';
import { SuspendRaced } from '../../engine/src/offline-render.ts';
import { NODE_GRAPH, SKIP_WITHOUT_NIGHT, SR, channelsOf, rmsOf, useNightMedia } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';
import { inFlight } from '../support/engine-offline.ts';

const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-12));
const LEAD_SEC = 6;
const SECONDS = 16;
const STEP_SEC = 0.025;

test("a doors track that ends under Parlem hands over to the next one, which plays on at Parlem's level", { skip: SKIP_WITHOUT_NIGHT, timeout: 300_000 }, async () => {
  useNightMedia();
  const parlemDb = INTERVAL.volumeDb + volumeDb(VOLUME_DEFAULTS.songsParlem);
  const { result } = await renderWithSuspends(async () => {
    const ctx = new OfflineAudioContext(2, Math.round(SECONDS * SR), SR);
    const flight = inFlight(ctx);
    const graph = new AudioGraph(ctx, NODE_GRAPH);
    graph.setVolumes(VOLUME_DEFAULTS, undefined, 0);
    const doors = new IntervalPlayer(graph, { set: 'breaks', out: graph.vol.doors });
    await doors.prepare();
    // The order of a player that has no Game yet (seed 0): its first track, so the next is another in the same cycle.
    const first = doors.tracks[trackAt(doors.tracks.length, 0, 0)];
    assert.ok(first, 'the breaks playlist');
    const buffer = await ctx.decodeAudioData(await (await fetch(`/intervalaudio/breaks/${first.slug}.flac`)).arrayBuffer());
    const handoverAt = naturalHandoverSec(first);
    const tracks: { track: IntervalTrackNow; at: number }[] = [];
    doors.onTrack = (track, at) => void tracks.push({ track, at });
    // Parlem on at the doors: the set already down at its level (the machine's setLevel), the track LEAD_SEC before its
    // natural handover.
    doors.resume({ track: first, cursor: 0, buffer, posSec: handoverAt - LEAD_SEC, run: null, firstCursor: 0 }, { at: 0, fadeSec: 0.05, levelDb: parlemDb });
    let refused: string | null = null;
    const quantum = 128 / SR;
    for (let k = 1; k * STEP_SEC < SECONDS - 2 * quantum; k++) {
      const at = Math.ceil((k * STEP_SEC) / quantum - 1e-9) * quantum;
      ctx.suspend(at).then(async () => {
        doors.tick();
        await flight.settle();
        await ctx.resume();
      }, (error: unknown) => (refused ??= `suspend(${at.toFixed(4)}) refused: ${String(error)}`));
    }
    const rendered = await ctx.startRendering();
    if (refused) throw new SuspendRaced(refused);
    return { channels: channelsOf(rendered), tracks, first: first.title, handover: LEAD_SEC, level: doors.level.gain.value };
  });
  const { channels, tracks, first, handover } = result;
  // The resumed track, then the next one on its natural handover: no Repeat of the first.
  assert.deepEqual(tracks.map((t) => t.track.title).slice(0, 1), [first]);
  const next = tracks[1];
  assert.ok(next, 'the next track came in');
  assert.notEqual(next.track.title, first, 'another track, not the same one again');
  assert.ok(Math.abs(next.at - handover) < 0.6, `on its natural handover (${next.at.toFixed(2)} s, due about ${handover} s)`);
  // It plays on, still at Parlem's level (the set's level untouched by the handover).
  assert.ok(Math.abs(db(result.level) - (INTERVAL.volumeDb + volumeDb(VOLUME_DEFAULTS.songsParlem))) < 0.01, `the set at ${db(result.level).toFixed(1)} dB`);
  const lag = NODE_GRAPH.processingLatencySec;
  const rms = (from: number, to: number) => db(rmsOf(channels, Math.round((from + lag) * SR), Math.round((to + lag) * SR)));
  const before = rms(0.5, 4.5);
  const after = rms(next.at + 2, next.at + 6);
  console.log(`under Parlem at the doors: «${first}» handed over to «${next.track.title}» at ${next.at.toFixed(2)} s; ${before.toFixed(1)} dBFS RMS before, ${after.toFixed(1)} after`);
  // Music, not silence, and about as loud as the ducked track before it (the two tracks' own loudness apart).
  assert.ok(before > -60 && after > -60, `ducked music on both sides (${before.toFixed(1)}, ${after.toFixed(1)} dBFS)`);
  assert.ok(Math.abs(after - before) < 12, `the next track at the same ducked level (${(after - before).toFixed(1)} dB apart)`);
});

test('Break music in a Pause keeps its own slider when the saved show is fully ducked', async () => {
  const ctx = new OfflineAudioContext(1, SR, SR);
  const graph = new AudioGraph(ctx, NODE_GRAPH);
  graph.output.disconnect();
  graph.master.connect(ctx.destination);
  graph.setVolumes({ ...VOLUME_DEFAULTS, breaks: 50, pausa: 0 }, undefined, 0.01);
  graph.holdDuck.gain.value = graph.checkDuck.music.gain.value = graph.throwDuck.gain.value = 0;
  const source = ctx.createConstantSource();
  source.connect(graph.vol.pauseBreaks);
  source.start();
  const audio = channelsOf(await ctx.startRendering());
  assert.ok(Math.abs(rmsOf(audio, SR / 2, SR) - 0.25) < 0.001);
});
