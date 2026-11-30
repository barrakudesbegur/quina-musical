// F72: «Música d'error only plays the mario kart song, … a random one should play after the fanfare». HoldMusic picks a
// mood's track at random (a seeded random here), never the one that started last; replace() picks again even over a
// track of that mood (each failed Check's fail song); a track that fails to load sits that start out and is tried again
// later; and a track that waits for the fail fanfare's end is silent until then, even when stopped before it starts.
// Synthetic tracks (no night's files needed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { HoldMusic, type HoldMusicMood, type HoldTrack } from '../../engine/src/audio/holdmusic.ts';
import { renderSuspended } from '../../engine/src/offline-render.ts';
import { seededRandom } from '../../engine/src/rng.ts';
import { NODE_GRAPH, SR, channelsOf, rmsOf } from '../support/node-audio.ts';
import { renderWithSuspends } from '../support/offline.ts';

const db = (x: number) => 20 * Math.log10(Math.max(x, 1e-12));

/** A second of a sine at `hz`, filled before any source holds it (node-web-audio-api, frames.ts). */
function sine(ctx: BaseAudioContext, hz: number): AudioBuffer {
  const buffer = ctx.createBuffer(2, SR, SR);
  const data = Float32Array.from({ length: SR }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / SR));
  for (let c = 0; c < 2; c++) buffer.copyToChannel(data, c);
  return buffer;
}

/** A track whose one loop is decoded already (`buffer`), or not (`load` decodes it, as decodeLoops does). */
function track(name: string, mood: HoldMusicMood, buffer?: AudioBuffer): HoldTrack {
  return {
    title: name, name, label: { title: null, artist: null, cover: null }, mood, preferred: 1, next: 0,
    loops: [{ startSample: 0, endSample: SR, gainDb: 0, bpm: null, kind: 'body', withIntro: false, bars: null, beatsPerBar: 4, buffer, loopStartSec: buffer ? 0 : undefined }],
  };
}

function holdOf(random: () => number, names: readonly string[]): { ctx: OfflineAudioContext; hold: HoldMusic } {
  const ctx = new OfflineAudioContext(2, SR, SR);
  const hold = new HoldMusic(new AudioGraph(ctx, NODE_GRAPH), random);
  hold.tracks = [...names.map((n, k) => track(n, 'error', sine(ctx, 220 + 110 * k))), track('victory', 'celebration', sine(ctx, 660))];
  return { ctx, hold };
}

/** The track each of `count` replace() calls of `mood` starts. */
async function picks(hold: HoldMusic, mood: HoldMusicMood, count: number): Promise<string[]> {
  const out: string[] = [];
  for (let k = 0; k < count; k++) {
    await hold.replace({ mood, at: 0, fadeSec: 0.1 });
    assert.ok(hold.voice, `start ${k}: a voice`);
    out.push(hold.voice.title);
  }
  return out;
}

test('F72: each start picks one of the mood\'s tracks at random, never the one that started last; all three come up', async () => {
  const { hold } = holdOf(seededRandom(7), ['directed-by', 'mkwii-low-place', 'windows']);
  const played = await picks(hold, 'error', 30);
  played.forEach((title, k) => k && assert.notEqual(title, played[k - 1], `start ${k}: ${title} twice in a row`));
  assert.deepEqual(new Set(played), new Set(['directed-by', 'mkwii-low-place', 'windows']), played.join(', '));
  // At random, not a rotation: each track is followed by both of the others somewhere in the night.
  for (const a of ['directed-by', 'mkwii-low-place', 'windows']) {
    const after = new Set(played.flatMap((t, k) => (t === a && k + 1 < played.length ? [played[k + 1]] : [])));
    assert.equal(after.size, 2, `${a} is followed by ${[...after].join(', ')}: ${played.join(', ')}`);
  }
  // A mood with one track plays it every time; another mood's last pick doesn't count.
  assert.deepEqual(await picks(hold, 'celebration', 2), ['victory', 'victory']);
  assert.equal(hold.last.get('error')?.name, played.at(-1));
});

test('F72: the pick draws on the injected random', async () => {
  // Always the first of the tracks left: the first track, then the second (the first started last), and so on.
  const { hold } = holdOf(() => 0, ['a', 'b', 'c']);
  assert.deepEqual(await picks(hold, 'error', 4), ['a', 'b', 'a', 'b']);
  const { hold: high } = holdOf(() => 0.999, ['a', 'b', 'c']);
  assert.deepEqual(await picks(high, 'error', 4), ['c', 'b', 'c', 'b']);
});

test('F72: replace() picks again over a track of the same mood, which fades out at once; the pick comes in at `at`', async () => {
  const titles: string[] = [];
  const { result: out } = await renderWithSuspends(async () => {
    titles.length = 0;
    const { ctx, hold } = holdOf(seededRandom(3), ['a', 'b', 'c']);
    await hold.start({ mood: 'error', at: 0, fadeSec: 0.1 });
    const first = hold.voice;
    assert.ok(first);
    // start() keeps a voice that plays (a Celebration's, an intro's); replace() never does.
    await hold.start({ mood: 'error', at: 0, fadeSec: 0.1 });
    assert.equal(hold.voice, first);
    // At 0.3 s (a failed Check's Hold), a new pick for 0.6 s (its fanfare's end).
    const steps = [{ at: 0.3, run: async () => {
      await hold.replace({ mood: 'error', at: 0.6, fadeSec: 0.2 });
      const second = hold.voice;
      assert.ok(second && second !== first);
      assert.equal(second.startAt, 0.6, 'in at `at`');
      assert.equal(second.levelDb, -12);
      titles.push(first.title, second.title);
    } }];
    return channelsOf(await renderSuspended(ctx, steps));
  });
  assert.equal(titles.length, 2);
  assert.notEqual(titles[1], titles[0], 'another track');
  // The first fades out from the replace (0.3 s over 0.2 s), not from `at`; the second comes in at 0.6 s.
  const at = (sec: number) => Math.round(sec * SR);
  const level = (from: number, to: number) => db(rmsOf(out, at(from), at(to)));
  assert.ok(level(0.15, 0.3) > -40, 'the first plays');
  assert.ok(level(0.52, 0.6) < -80, `nothing between the two: ${level(0.52, 0.6).toFixed(1)} dBFS`);
  assert.ok(level(0.85, 1) > -40, 'the second plays');
});

test('F72: a track that fails to load sits that start out (another plays) and is tried again later, never dropped', async () => {
  const { ctx, hold } = holdOf(() => 0, []);
  const broken = track('broken', 'error');
  const fine = track('fine', 'error', sine(ctx, 330));
  hold.tracks = [broken, fine];
  let fails = true;
  let attempts = 0;
  hold.decodeLoops = async (t) => {
    attempts++;
    if (fails) throw new Error('decode failed');
    t.loops[0].buffer = sine(ctx, 440);
    t.loops[0].loopStartSec = 0;
    return t;
  };
  // The first pick is `broken` (random 0): it fails, `fine` plays.
  assert.deepEqual(await picks(hold, 'error', 1), ['fine']);
  assert.equal(attempts, 1);
  assert.deepEqual(hold.tracks.map((t) => t.name), ['broken', 'fine'], 'still there');
  // Next, `fine` started last, so `broken` is tried again; it fails again, and `fine` plays again (the only one that loads).
  assert.deepEqual(await picks(hold, 'error', 1), ['fine']);
  assert.equal(attempts, 2);
  // Once it loads, it plays.
  fails = false;
  assert.deepEqual(await picks(hold, 'error', 1), ['broken']);
  assert.equal(attempts, 3);
});

test('F72: a fail song waiting for the fanfare is silent until it comes in, even when stopped before (a Spin, Pausa)', async () => {
  const render = (stopAt: number | null) =>
    renderWithSuspends(async () => {
      const ctx = new OfflineAudioContext(2, Math.round(2.5 * SR), SR);
      const hold = new HoldMusic(new AudioGraph(ctx, NODE_GRAPH), () => 0);
      hold.tracks = [track('a', 'error', sine(ctx, 440))];
      await hold.start({ mood: 'error', at: 1, fadeSec: 0.2 });
      const steps = stopAt == null ? [] : [{ at: stopAt, run: () => hold.stop({ fadeSec: 1.2 }) }];
      return channelsOf(steps.length ? await renderSuspended(ctx, steps) : await ctx.startRendering());
    });
  const at = (sec: number) => Math.round(sec * SR);
  const { result: plays } = await render(null);
  assert.ok(db(rmsOf(plays, 0, at(0.99))) < -80, 'nothing before it comes in');
  assert.ok(db(rmsOf(plays, at(1.3), at(2.4))) > -40, 'then it plays');
  // Stopped half a second before it would come in: never heard (its gain glides from 0, not from the default 1).
  const { result: stopped } = await render(0.5);
  assert.ok(db(rmsOf(stopped, 0, at(2.5))) < -80, `stopped before it came in: ${db(rmsOf(stopped, 0, at(2.5))).toFixed(1)} dBFS`);
});
