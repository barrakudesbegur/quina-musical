// The fail songs as loud as the songs (the user, 5 Dec 2026: "the windoes error remix song is in too low volume, rise
// it. the other fail songs may also need it, i dont know if the directors song is also at the right volume"). On the
// show's own graph in Node with the night's files, every slider at 100%: each fail song (data/hold, category "error")
// starts as a failed Check starts it (HoldMusic at HOLD.holdMusicLevelDb, on the fail slider), and a few songs play from
// the hook they land on (a Deck at its trim, on the songs' slider). Each render's first half-minute is measured as
// BS.1770-4 gates it, the measure tools/prep/hold.py trims a track by (its PLAYED_SEC): every fail song is within 1.5 LU
// of the songs' median. And the master limiter takes only their peaks: the same render 12 dB lower (the master slider
// at 50%, where it never acts) is 12 dB quieter, within half a LU.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { VOLUME_DEFAULTS } from '@quina/protocol';
import { Deck } from '../../engine/src/audio/deck.ts';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { HoldMusic } from '../../engine/src/audio/holdmusic.ts';
import { SongLoader, isRecord } from '../../engine/src/audio/loader.ts';
import { HOLD } from '../../engine/src/config.ts';
import { bestHook } from '../../engine/src/plan/hooks.ts';
import { trimDbFor } from '../../engine/src/plan/planner.ts';
import { OUT } from '../../relay/repertoire.ts';
import { NODE_GRAPH, SKIP_WITHOUT_NIGHT, SR, channelsOf, useNightMedia } from '../support/node-audio.ts';
import { integratedLufs, kWeighted } from '../support/loudness.ts';

/** How much of each is measured: what the room hears of a fail song before «Següent», tools/prep/hold.py's PLAYED_SEC. */
const PLAYED_SEC = 30;
/** Where each starts in its render. */
const START = 0.05;
/** Songs of the night (pools 1 and 2), a spread of genres and loudness. */
const SONGS = [3, 10, 11, 12, 26, 32, 37, 40, 50, 59];
const TOLERANCE_LU = 1.5;
const SKIP = SKIP_WITHOUT_NIGHT || (fs.existsSync(path.join(OUT, 'hold', 'index.json')) ? false : 'the Hold music is not prepared here (data/out/hold)');

/** A render's loudness over its first PLAYED_SEC (after the limiter's look-ahead, which delays everything). */
function loudness(channels: Float32Array[]): number {
  const from = Math.round((START + NODE_GRAPH.processingLatencySec) * SR);
  return integratedLufs(kWeighted(channels, SR), SR, from, from + PLAYED_SEC * SR);
}

/** A context for one render, its graph's sliders at their defaults but `master`. */
function graphOf(master: number): { ctx: OfflineAudioContext; graph: AudioGraph } {
  const ctx = new OfflineAudioContext(2, Math.round((START + PLAYED_SEC + 0.2) * SR), SR);
  const graph = new AudioGraph(ctx, NODE_GRAPH);
  graph.setVolumes({ ...VOLUME_DEFAULTS, master }, undefined, 0);
  return { ctx, graph };
}

/** The song from the hook it lands on (its best), at its trim, as a landing leaves it playing. */
async function song(id: number): Promise<number> {
  const { ctx, graph } = graphOf(VOLUME_DEFAULTS.master);
  const { buffer, analysis } = await new SongLoader(ctx).ensure(id);
  const hook = bestHook(analysis);
  assert.ok(hook, `song ${id} has a hook`);
  const deck = new Deck(graph, { songId: id, buffer, analysis, trimDb: trimDbFor(analysis, hook) });
  deck.start(START, Math.max(0, hook.downbeatSec - hook.pickupSec));
  return loudness(channelsOf(await ctx.startRendering()));
}

/** The fail song `name` as a failed Check starts it, at the master slider's `master` percent. */
async function failSong(name: string, master: number): Promise<number> {
  const { ctx, graph } = graphOf(master);
  const hold = new HoldMusic(graph, () => 0);
  await hold.prepare();
  await hold.start({ mood: 'error', track: name, at: START, fadeSec: 0.01, levelDb: HOLD.holdMusicLevelDb });
  assert.equal(hold.voice?.track.name, name, `${name} plays`);
  return loudness(channelsOf(await ctx.startRendering()));
}

/** The fail songs the night has (data/hold/index.json, category "error"). */
async function failSongs(): Promise<string[]> {
  const index: unknown = await (await fetch('/data/hold/index.json')).json();
  const files: unknown[] = isRecord(index) && Array.isArray(index.files) ? index.files : [];
  return files.flatMap((f) => (isRecord(f) && f.category === 'error' && typeof f.name === 'string' ? [f.name] : []));
}

let songsLevel: Promise<number> | null = null;
/** The songs' median loudness, measured once. */
function songs(): Promise<number> {
  songsLevel ??= (async () => {
    const levels: number[] = [];
    for (const id of SONGS) levels.push(await song(id));
    const sorted = [...levels].sort((a, b) => a - b);
    const median = ((sorted[(sorted.length - 1) >> 1] ?? NaN) + (sorted[sorted.length >> 1] ?? NaN)) / 2;
    console.log(`the songs from their hook, ${PLAYED_SEC} s: ${SONGS.map((id, k) => `${id} ${levels[k]?.toFixed(1)}`).join(', ')} LUFS; median ${median.toFixed(1)}`);
    return median;
  })();
  return songsLevel;
}

test('every fail song plays as loud as the songs, and the limiter takes only its peaks', { skip: SKIP, timeout: 600_000 }, async () => {
  useNightMedia();
  const names = await failSongs();
  assert.ok(names.length >= 1, 'the night has fail songs');
  const median = await songs();
  for (const name of names) {
    const full = await failSong(name, VOLUME_DEFAULTS.master);
    const low = await failSong(name, 50);
    console.log(`${name}: ${full.toFixed(1)} LUFS (${(full - median >= 0 ? '+' : '') + (full - median).toFixed(1)} LU against the songs); ` +
      `12 dB lower it is ${(full - low).toFixed(2)} dB quieter`);
    assert.ok(Math.abs(full - median) <= TOLERANCE_LU, `${name} at ${full.toFixed(1)} LUFS, the songs at ${median.toFixed(1)}`);
    assert.ok(Math.abs(full - low - 12) < 0.5, `${name}: the limiter takes ${(12 - (full - low)).toFixed(2)} LU of its loudness`);
  }
});
