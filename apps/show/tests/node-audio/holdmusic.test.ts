// F72: «Música d'error only plays the mario kart song, … a random one should play after the fanfare». HoldMusic picks a
// mood's track at random (a seeded random here), never the one heard last (a pick stopped before it came in was never
// heard); replace() picks again even over a track of that mood (each failed Check's fail song); a track that fails to
// load sits that start out and is tried again later; and a track that waits for the fail fanfare's end is silent until
// then, even when stopped before it starts, as is a voice Pausa resumes. F77: a track's `fanfare` (false: its own at its
// start) comes from its data/hold JSON; the machine picks first and names the track to start; the sound test plays no
// app fanfare over a track with its own. Synthetic tracks (no night's files needed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { CHECK_FAIL_TRACK, HoldMusic, type HoldMusicMood, type HoldTrack } from '../../engine/src/audio/holdmusic.ts';
import { AUTO_SOUNDS_DEFAULT, VOLUME_DEFAULTS } from '@quina/protocol';
import { FLOW, HOLD, INTRO } from '../../engine/src/config.ts';
import type { EngineCore } from '../../engine/src/runtime/core.ts';
import { soundTest } from '../../engine/src/runtime/sound-test.ts';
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

/** A track whose one loop is decoded already (`buffer`), or not (`load` decodes it, as decodeLoops does); `fanfare`:
 * false when it has its own (F77). */
function track(name: string, mood: HoldMusicMood, buffer?: AudioBuffer, fanfare = true): HoldTrack {
  return {
    title: name, name, label: { title: null, artist: null, cover: null }, mood, fanfare, preferred: 1, next: 0,
    loops: [{ startSample: 0, endSample: SR, gainDb: 0, bpm: null, kind: 'body', withIntro: false, bars: null, beatsPerBar: 4, buffer, loopStartSec: buffer ? 0 : undefined }],
  };
}

function holdOf(random: () => number, names: readonly string[]): { ctx: OfflineAudioContext; hold: HoldMusic } {
  const ctx = new OfflineAudioContext(2, SR, SR);
  const hold = new HoldMusic(new AudioGraph(ctx, NODE_GRAPH), random);
  hold.tracks = [...names.map((n, k) => track(n, 'error', sine(ctx, 220 + 110 * k))), track('victory', 'celebration', sine(ctx, 660))];
  return { ctx, hold };
}

/** The track each of `count` replace() calls of `mood` starts, each heard (it plays half a second) before the next. */
async function picks(hold: HoldMusic, mood: HoldMusicMood, count: number): Promise<string[]> {
  const out: string[] = [];
  for (let k = 0; k < count; k++) {
    await hold.replace({ mood, at: 0, fadeSec: 0.1 });
    const voice = hold.voice;
    assert.ok(voice, `start ${k}: a voice`);
    out.push(voice.title);
    hold.stop({ at: voice.startAt + 0.5 });
  }
  return out;
}

test('F72: each start picks one of the mood\'s tracks at random, never the one heard last; all three come up', async () => {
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
      assert.equal(second.levelDb, HOLD.holdMusicLevelDb, 'the fail songs\' level when none is asked');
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

test('F72: a pick stopped before it comes in was never heard: the track heard before it is still the one not to repeat', async () => {
  // Always the first of the tracks left (random 0).
  const { hold } = holdOf(() => 0, ['a', 'b', 'c']);
  assert.deepEqual(await picks(hold, 'error', 1), ['a'], 'a is heard');
  // A failed Check's pick, for its fanfare's end (5 s); an Enrere or a Spin before then stops it unheard…
  await hold.replace({ mood: 'error', at: 5, fadeSec: 0.1 });
  assert.equal(hold.voice?.title, 'b');
  hold.stop({ fadeSec: 1.2 });
  assert.equal(hold.last.get('error')?.name, 'a', 'b never came in');
  // …so the next fail never plays a again (the old rule counted b, and picked a: twice in a row as heard).
  assert.deepEqual(await picks(hold, 'error', 1), ['b']);
  // Pausa before a pick comes in saves it unheard; dropped (Next out of Pausa), it never counts either.
  await hold.replace({ mood: 'error', at: 5, fadeSec: 0.1 });
  assert.equal(hold.voice?.title, 'a');
  assert.ok(hold.suspend());
  assert.equal(hold.last.get('error')?.name, 'b');
  // Resumed and heard, it does.
  await hold.replace({ mood: 'error', at: 5, fadeSec: 0.1 });
  const saved = hold.suspend();
  assert.ok(saved && saved.track.name === 'a' && saved.posSec === 0, 'saved from its start');
  hold.resume(saved);
  const resumed = hold.voice;
  assert.ok(resumed);
  hold.stop({ at: resumed.startAt + 0.5 });
  assert.equal(hold.last.get('error')?.name, 'a');
});

test('F72: a voice Pausa resumes is silent until it comes back, even when replaced before then', async () => {
  const at = (sec: number) => Math.round(sec * SR);
  const { result: out } = await renderWithSuspends(async () => {
    const ctx = new OfflineAudioContext(2, Math.round(2.5 * SR), SR);
    const hold = new HoldMusic(new AudioGraph(ctx, NODE_GRAPH), () => 0);
    hold.tracks = [track('a', 'error', sine(ctx, 440)), track('b', 'error', sine(ctx, 550))];
    await hold.start({ mood: 'error', at: 0, fadeSec: 0.05 });
    const steps = [
      // Pausa at 0.3 s; it ends at 0.6 s, the voice due back at 1.5 s (a lead, as PAUSA.resumeLeadSec is)…
      { at: 0.3, run: () => {
        saved = hold.suspend({ fadeSec: 0.1 });
      } },
      { at: 0.6, run: () => {
        assert.ok(saved);
        hold.resume(saved, { at: 1.5, fadeSec: 0.5 });
      } },
      // …and the fail Hold after Pausa picks at 0.9 s (what plays goes over the pick's 2 s fade-in), its track due at 2.4 s.
      { at: 0.9, run: () => hold.replace({ mood: 'error', at: 2.4, fadeSec: 2 }) },
    ];
    let saved: ReturnType<HoldMusic['suspend']> = null;
    return channelsOf(await renderSuspended(ctx, steps));
  });
  assert.ok(db(rmsOf(out, 0, at(0.3))) > -40, 'it plays before Pausa');
  // The resumed voice glides from 0 (its gain was 1 until its start): nothing until the new pick.
  assert.ok(db(rmsOf(out, at(0.6), at(2.4))) < -80, `the replaced resume stays silent: ${db(rmsOf(out, at(0.6), at(2.4))).toFixed(1)} dBFS`);
});

test('F77: a track is named once it comes in, not as it is scheduled; one stopped or replaced before then never is; Pausa names it again as it comes back', async () => {
  // The offline context's clock stands at 0: a start at `at` comes in (startAt) that far ahead in wall time too.
  const { hold } = holdOf(() => 0, ['a', 'b']);
  const label = (name: string) => ({ title: `${name}'s title`, artist: null, cover: null });
  for (const t of hold.tracks) t.label = label(t.name);
  const named: string[] = [];
  hold.onTrack = (mood, l) => named.push(`${mood} ${l.title}`);
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  // A fail song after the fanfare: unnamed until it comes in.
  await hold.replace({ mood: 'error', at: 0.25, fadeSec: 0.1 });
  assert.deepEqual(named, [], 'scheduled, not heard yet');
  await wait(320);
  assert.deepEqual(named, ["error a's title"], 'named as it comes in');
  // Replaced before it comes in: only the one that does is named.
  await hold.replace({ mood: 'error', at: 0.25, fadeSec: 0.1 });
  await hold.replace({ mood: 'error', at: 0.25, fadeSec: 0.1 });
  await wait(320);
  assert.equal(named.length, 2, 'the pick replaced unheard is never named, the one that comes in is');
  // Stopped before it comes in: never named.
  await hold.replace({ mood: 'error', at: 0.25, fadeSec: 0.1 });
  hold.stop({ fadeSec: 0.1 });
  await wait(320);
  assert.equal(named.length, 2);
  // Pausa before it came in dropped its name; it is named as Pausa brings it back.
  await hold.replace({ mood: 'error', at: 0.25, fadeSec: 0.1 });
  const saved = hold.suspend();
  assert.ok(saved);
  await wait(320);
  assert.equal(named.length, 2, 'in Pausa: not heard');
  hold.resume(saved, { at: 0.1 });
  await wait(160);
  assert.equal(named.length, 3);
  assert.match(named[2], /^error /);
});

test('a victory track coming back (a cancelled Spin) starts past its intro, where its own fanfare is; from its start otherwise', async () => {
  const at = (sec: number) => Math.round(sec * SR);
  /** A composer's loop that plays its intro first: half a second of silence (the intro), then a second's body of sine. */
  const render = (skipIntro: boolean) =>
    renderWithSuspends(async () => {
      const ctx = new OfflineAudioContext(2, Math.round(1.5 * SR), SR);
      const hold = new HoldMusic(new AudioGraph(ctx, NODE_GRAPH), () => 0);
      const buffer = ctx.createBuffer(2, Math.round(1.5 * SR), SR);
      const body = Float32Array.from({ length: SR }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 660 * i) / SR));
      for (let c = 0; c < 2; c++) buffer.copyToChannel(body, c, at(0.5));
      const t = track('victory', 'celebration', buffer, false);
      t.loops[0] = { ...t.loops[0], withIntro: true, loopStartSec: 0.5 };
      hold.tracks = [t];
      await hold.start({ mood: 'celebration', at: 0, fadeSec: 0.01, skipIntro });
      const offset = hold.voice?.offsetSec;
      return { offset, out: channelsOf(await ctx.startRendering()) };
    });
  const { result: past } = await render(true);
  assert.equal(past.offset, 0.5, 'from its loop');
  assert.ok(db(rmsOf(past.out, at(0.05), at(0.45))) > -40, 'its body at once');
  const { result: whole } = await render(false);
  assert.equal(whole.offset, 0);
  assert.ok(db(rmsOf(whole.out, at(0.05), at(0.45))) < -80, 'its intro first');
});

test('F77: a track\'s `fanfare` comes from its data/hold JSON, true when it says nothing', async () => {
  const ctx = new OfflineAudioContext(2, SR, SR);
  const hold = new HoldMusic(new AudioGraph(ctx, NODE_GRAPH), () => 0);
  const loop = { startSample: 0, endSample: SR, kind: 'body', preferred: true, afterIntro: true };
  const files: Record<string, unknown> = {
    '/data/hold/index.json': { files: [{ name: 'own' }, { name: 'plain' }, { name: 'said-true' }] },
    '/data/hold/own.json': { sampleRate: SR, category: 'celebration', loops: [loop], fanfare: false },
    '/data/hold/plain.json': { sampleRate: SR, category: 'error', loops: [loop] },
    '/data/hold/said-true.json': { sampleRate: SR, category: 'error', loops: [loop], fanfare: true },
  };
  const fetched = globalThis.fetch;
  const warn = console.warn;
  globalThis.fetch = (async (url: string) => (url in files ? Response.json(files[url]) : new Response(null, { status: 404 }))) as typeof fetch;
  console.warn = () => {}; // prepare() decodes the tracks too: no audio here
  try {
    await hold.prepare();
    await Promise.allSettled(hold.tracks.map((t) => t.loading));
  } finally {
    globalThis.fetch = fetched;
    console.warn = warn;
  }
  assert.deepEqual(hold.tracks.map((t) => [t.name, t.fanfare]), [['own', false], ['plain', true], ['said-true', true]]);
});

test('a loop plays at its own trim and a Repeat at its whole track\'s, the prep\'s alone: a hand `gainDb` adds nothing', async () => {
  // The user, 5 Dec 2026: "the windoes error remix song is in too low volume". tools/prep/hold.py trims each track by what
  // plays first, its first half-minute (its 4 Dec sidecar's hand +6 dB is gone, and a prepared file that still says it
  // must not add it on top).
  const ctx = new OfflineAudioContext(2, SR, SR);
  const hold = new HoldMusic(new AudioGraph(ctx, NODE_GRAPH), () => 0);
  const loop = { startSample: 0, endSample: SR, kind: 'body', preferred: true, afterIntro: true, gainToTargetDb: -2 };
  const files: Record<string, unknown> = {
    '/data/hold/index.json': { files: [{ name: 'windows' }, { name: 'looped' }, { name: 'plain' }, { name: 'odd' }] },
    '/data/hold/windows.json': { sampleRate: SR, frames: SR, category: 'error', loops: [loop], repeat: true, whole: { lufs: -10.91, gainToTargetDb: -3.09 }, gainDb: 6 },
    '/data/hold/looped.json': { sampleRate: SR, category: 'error', loops: [loop], gainDb: -1.5 },
    '/data/hold/plain.json': { sampleRate: SR, category: 'error', loops: [loop] },
    '/data/hold/odd.json': { sampleRate: SR, category: 'error', loops: [loop], gainDb: '6' },
  };
  const fetched = globalThis.fetch;
  const warn = console.warn;
  globalThis.fetch = (async (url: string) => (url in files ? Response.json(files[url]) : new Response(null, { status: 404 }))) as typeof fetch;
  console.warn = () => {}; // prepare() decodes the tracks too: no audio here
  try {
    await hold.prepare();
    await Promise.allSettled(hold.tracks.map((t) => t.loading));
  } finally {
    globalThis.fetch = fetched;
    console.warn = warn;
  }
  const gains = Object.fromEntries(hold.tracks.map((t) => [t.name, t.loops.map((l) => Math.round(l.gainDb * 100) / 100)]));
  assert.deepEqual(gains, { windows: [-3.09], looped: [-2], plain: [-2], odd: [-2] });
});

test('F77: the machine\'s pick names the track to start; a name the mood has no track of is a pick', async () => {
  // The random would always pick the first.
  const { hold } = holdOf(() => 0, ['a', 'b', 'c']);
  await hold.replace({ mood: 'error', at: 0, fadeSec: 0.1, track: 'c' });
  assert.equal(hold.voice?.title, 'c');
  await hold.replace({ mood: 'celebration', at: 0, fadeSec: 0.1, track: 'victory' });
  assert.equal(hold.voice?.title, 'victory');
  const warn = console.warn;
  const warned: unknown[] = [];
  console.warn = (...args: unknown[]) => void warned.push(args.join(' '));
  try {
    await hold.replace({ mood: 'error', at: 0, fadeSec: 0.1, track: 'victory' }); // another mood's: never played as this one
  } finally {
    console.warn = warn;
  }
  assert.equal(hold.voice?.title, 'a');
  assert.deepEqual(warned, ['hold music: no error track victory']);
});

test('F77: the pick the machine asks for while a fail song plays counts that one as heard, once it has come in', async () => {
  const seen: (string | undefined)[] = [];
  await renderWithSuspends(async () => {
    seen.length = 0;
    const { ctx, hold } = holdOf(() => 0, ['a', 'b']);
    await hold.start({ mood: 'error', at: 0.5, fadeSec: 0.05 });
    assert.equal(hold.voice?.title, 'a');
    const steps = [
      // Before it comes in: not heard yet, so it may come up again.
      { at: 0.25, run: () => void seen.push(hold.pick('error')?.name) },
      // Playing: the next pick (a failed Check's cue, before the voice leaves) is another one.
      { at: 0.75, run: () => void seen.push(hold.pick('error')?.name) },
    ];
    return channelsOf(await renderSuspended(ctx, steps));
  });
  assert.deepEqual(seen, ['a', 'b']);
});

test('F77: the sound test plays the win\'s and the fail\'s fanfares only over a track without its own', async () => {
  for (const [kind, own, expected] of [
    ['win', false, [FLOW.celebration.fanfare]],
    ['win', true, []],
    ['fail', false, [FLOW.failureFanfare]],
    ['fail', true, []],
  ] as const) {
    const ctx = new OfflineAudioContext(2, SR, SR);
    const graph = new AudioGraph(ctx, NODE_GRAPH);
    const hold = new HoldMusic(graph, () => 0);
    hold.tracks = [track('fail', 'error', sine(ctx, 330), !own), track('victory', 'celebration', sine(ctx, 660), !own)];
    const played: string[] = [];
    graph.loadSamples = async () => {};
    graph.playSample = (name) => {
      played.push(name);
      return null;
    };
    const core = { ctx, graph, holdMusic: hold, rt: { tasks: [] }, doorsPlayer: { stop() {} }, sets: { pausa: { stop() {} } }, soundCheck: null, lastVolumes: VOLUME_DEFAULTS, lastAutoSounds: AUTO_SOUNDS_DEFAULT } as unknown as EngineCore;
    soundTest(core, { type: 'soundTest', kind, songIds: [], parlemDb: 0 });
    await hold.starting;
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(hold.voice?.title, kind === 'win' ? 'victory' : 'fail', `${kind}: its track plays`);
    assert.deepEqual(played, expected, `${kind}, ${own ? 'its own fanfare' : 'the app\'s fanfare'}`);
  }
});

/** A 16-bit stereo WAV of `samples` (the same in both channels), as a file /holdaudio/ would serve. */
function wav(samples: Float32Array, sr: number): ArrayBuffer {
  const data = samples.length * 4;
  const view = new DataView(new ArrayBuffer(44 + data));
  const text = (at: number, s: string) => [...s].forEach((ch, k) => view.setUint8(at + k, ch.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + data, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 2, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * 4, true);
  view.setUint16(32, 4, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, data, true);
  samples.forEach((v, i) => {
    const q = Math.round(Math.max(-1, Math.min(1, v)) * 32767);
    view.setInt16(44 + 4 * i, q, true);
    view.setInt16(46 + 4 * i, q, true);
  });
  return view.buffer;
}

test("Q10: a track marked `repeat` plays whole, a Repeat: cut once its ending gets quiet, back to its first sound, never a gap or a click", async () => {
  // 0.3 s of silence, a tone to 2.2 s, a fade to silence by 2.6 s, silence to 3 s.
  const length = 3 * SR;
  const samples = Float32Array.from({ length }, (_, i) => {
    const t = i / SR;
    const level = t < 0.3 ? 0 : t < 2.2 ? 0.5 : t < 2.6 ? 0.5 * (1 - (t - 2.2) / 0.4) ** 2 : 0;
    return level * Math.sin(2 * Math.PI * 440 * t);
  });
  const { result } = await renderWithSuspends(async () => {
    const ctx = new OfflineAudioContext(2, 6 * SR, SR);
    const hold = new HoldMusic(new AudioGraph(ctx, NODE_GRAPH), () => 0);
    const bars = { startSample: SR, endSample: 2 * SR, kind: 'bars', preferred: true, afterIntro: true, bars: 2, beatsPerBar: 4 };
    const files: Record<string, unknown> = {
      '/data/hold/index.json': { files: [{ name: 'whole' }] },
      '/data/hold/whole.json': { sampleRate: SR, frames: length, category: 'error', loops: [bars], repeat: true, whole: { lufs: -10, gainToTargetDb: 0 } },
    };
    const fetched = globalThis.fetch;
    globalThis.fetch = (async (url: string) =>
      url === '/holdaudio/whole.flac' ? new Response(wav(samples, SR)) : url in files ? Response.json(files[url]) : new Response(null, { status: 404 })) as typeof fetch;
    try {
      await hold.prepare();
      await Promise.all(hold.tracks.map((t) => t.loading));
    } finally {
      globalThis.fetch = fetched;
    }
    const [loop] = hold.tracks[0].loops;
    await hold.start({ mood: 'error', at: 0, fadeSec: 0.01, levelDb: 0 });
    const source = hold.voice?.source;
    return { loop, loopStart: source?.loopStart, loopEnd: source?.loopEnd, out: channelsOf(await ctx.startRendering()) };
  });
  const { loop, loopStart, loopEnd, out } = result;
  assert.equal(loop.kind, 'whole', 'its bar loop is not played');
  // The buffer starts at its first sound (0.3 s): it loops from a crossfade past it to its cut, in the fade.
  assert.ok(loopStart != null && Math.abs(loopStart - 0.15) < 0.011, `loops from its first sound, a crossfade on (${loopStart})`);
  const cut = 0.3 + (loopEnd ?? 0);
  assert.ok(cut > 2.2 && cut < 2.6, `cut in its fade, once it gets quiet (${cut.toFixed(3)} s)`);
  // From its first sound on, never a gap: every 20 ms of the render sounds (the end of its fade before each cut is
  // quieter, by design), and the tone is back at full level right after each seam.
  const at = (sec: number) => Math.round(sec * SR);
  const pass = (loopEnd ?? 0) - (loopStart ?? 0);
  for (let t = 0.17; t < 5.9; t += 0.02) assert.ok(db(rmsOf(out, at(t), at(t + 0.02))) > -45, `${t.toFixed(2)} s: ${db(rmsOf(out, at(t), at(t + 0.02))).toFixed(1)} dB`);
  // The source starts 0.02 s in, and the render's seams come every pass from its first cut (`cut` in the track, 0.3 s on).
  const seams = [0.02 + cut - 0.3, 0.02 + cut - 0.3 + pass];
  const tone = db(rmsOf(out, at(1), at(1.5)));
  for (const seam of seams) {
    const after = db(rmsOf(out, at(seam + 0.02), at(seam + 0.1)));
    assert.ok(after > tone - 1, `its first sound at once: ${after.toFixed(1)} dB after the seam, ${tone.toFixed(1)} dB in the tone`);
  }
  // No click at the seams: no sample step there larger than the largest in the tone.
  let toneStep = 0;
  for (let i = at(1); i < at(1.1); i++) toneStep = Math.max(toneStep, Math.abs(out[0][i + 1] - out[0][i]));
  for (const seam of seams) {
    let step = 0;
    for (let i = at(seam) - 9600; i < at(seam) + 480; i++) step = Math.max(step, Math.abs(out[0][i + 1] - out[0][i]));
    assert.ok(step <= toneStep * 1.01, `a step of ${step.toFixed(4)} at the seam (${toneStep.toFixed(4)} in the tone)`);
  }
});

test('the event keeps Weide as the only failed-check song without changing the victory pool', async () => {
  const ctx = new OfflineAudioContext(2, SR, SR);
  const hold = new HoldMusic(new AudioGraph(ctx, NODE_GRAPH), () => 0, CHECK_FAIL_TRACK);
  const names = ['mkwii-grand-prix-low-place', 'directed-by-robert-b-weide', 'victory'];
  const loop = { startSample: 0, endSample: SR, kind: 'body', preferred: true, afterIntro: true };
  const fetched = globalThis.fetch;
  const warn = console.warn;
  try {
    globalThis.fetch = (async (url: string) => {
      if (url === '/data/hold/index.json') return Response.json({ files: names.map(name => ({ name })) });
      if (url.endsWith('.json')) return Response.json({ sampleRate: SR, category: url.endsWith('/victory.json') ? 'celebration' : 'error', loops: [loop] });
      return new Response(null, { status: 404 });
    }) as typeof fetch;
    console.warn = () => {}; // No audio files in this simulated library.
    await hold.prepare();
    await Promise.allSettled(hold.tracks.map(t => t.loading));
  } finally {
    globalThis.fetch = fetched;
    console.warn = warn;
  }
  const fail = hold.pick('error');
  assert.equal(fail?.name, 'directed-by-robert-b-weide');
  assert.ok(fail);
  hold.last.set('error', fail);
  assert.equal(hold.pick('error'), fail);
  assert.equal(hold.pick('error', new Set([fail])), null, 'a failed load cannot substitute Mario Kart');
  assert.equal(hold.pick('celebration')?.name, 'victory');
});

test('a short win or a test throw cannot turn down the next sound check', async () => {
  for (const first of ['win', 'throws'] as const) {
    const { result: out } = await renderWithSuspends(async () => {
      const ctx = new OfflineAudioContext(2, SR * 3, SR);
      const graph = new AudioGraph(ctx, NODE_GRAPH);
      const hold = new HoldMusic(graph, () => 0);
      hold.tracks = [track('victory', 'celebration', sine(ctx, 660))];
      graph.samples.set(FLOW.celebration.fanfare, { buffer: sine(ctx, 330), normGain: 0.1 });
      const clip = sine(ctx, 440);
      const core = {
        ctx, graph, holdMusic: hold, rt: { tasks: [] }, doorsPlayer: { stop() {} }, sets: { pausa: { stop() {} } }, soundCheck: null,
        lastVolumes: VOLUME_DEFAULTS, lastAutoSounds: AUTO_SOUNDS_DEFAULT,
        testSnippets: { gains: new Map([[1, -24]]), async loadIndex() {}, async get() { return clip; } },
        throwPlayer: {
          play() { graph.glide(graph.throwDuck.gain, -80, 0.03); },
          stop() { graph.glide(graph.throwDuck.gain, 0, 3); },
        },
      } as unknown as EngineCore;
      const select = async (kind: 'songs' | 'win' | 'throws' | null) => {
        soundTest(core, { type: 'soundTest', kind, songIds: [1], parlemDb: 0 });
        await hold.starting;
        await Promise.resolve();
      };
      await select('songs');
      return channelsOf(await renderSuspended(ctx, [
        { at: 1.15, run: () => select(first) },
        { at: 1.45, run: () => select('songs') },
        { at: 2, run: () => select(null) },
      ]));
    });
    const level = (s: number) => db(rmsOf(out, Math.round(s * SR), Math.round((s + 0.12) * SR)));
    assert.ok(Math.abs(level(0.35) - level(1.8)) < 0.25, first + ' released before the next sample');
    assert.ok(level(0.35) > -60 && level(2.2) < -85, 'stop cuts the current sample');
  }
});

test('sound check keeps the fail song silent for the full decoded cue, including a cold load', async () => {
  for (const duration of [0.5, 2]) {
    const { result: { audio, end, started } } = await renderWithSuspends(async () => {
      const ctx = new OfflineAudioContext(2, SR * 5, SR);
      const graph = new AudioGraph(ctx, NODE_GRAPH);
      const hold = new HoldMusic(graph, () => 0);
      hold.tracks = [track('fail', 'error', sine(ctx, 330))];
      let finishLoad!: () => void;
      const load = new Promise<void>(resolve => { finishLoad = resolve; });
      graph.loadSamples = async () => {
        await load;
        graph.samples.set(FLOW.failureFanfare, { buffer: ctx.createBuffer(1, SR * duration, SR), normGain: 1 });
      };
      const core = {
        ctx, graph, holdMusic: hold, rt: { tasks: [] }, doorsPlayer: { stop() {} }, sets: { pausa: { stop() {} } },
        soundCheck: null, lastVolumes: VOLUME_DEFAULTS, lastAutoSounds: AUTO_SOUNDS_DEFAULT,
      } as unknown as EngineCore;
      soundTest(core, { type: 'soundTest', kind: 'fail', songIds: [], parlemDb: 0 });
      let end = 0;
      const audio = channelsOf(await renderSuspended(ctx, [{
        at: 0.35,
        async run() {
          end = ctx.currentTime + 0.01 + duration;
          finishLoad();
          await new Promise(resolve => setImmediate(resolve));
        },
      }]));
      return { audio, end, started: hold.voice?.startAt };
    });
    assert.equal(started, end);
    assert.ok(rmsOf(audio, 0, Math.floor(end * SR)) < 1e-6);
    assert.ok(rmsOf(audio, Math.floor((end + 1) * SR), SR * 4) > 0.001);
  }
});

// ------------------------------------------------------------------------------------------ the intros' own tracks
/** An intro track: a 1 s tone looped as 2 bars of 4 (a downbeat every 0.5 s), decoded. */
function introTrack(ctx: BaseAudioContext, name: string, hz: number, soundSec = 0): HoldTrack {
  const t = track(name, 'intro', sine(ctx, hz));
  t.loops[0] = { ...t.loops[0], bars: 2, soundSec };
  return t;
}

/** Render `sec` seconds with a Welcome playing from the start and `steps` at their times. */
async function renderIntros(sec: number, steps: readonly [number, (hold: HoldMusic) => Promise<void> | void][]): Promise<{ out: Float32Array[]; hold: HoldMusic; at: number; names: (string | undefined)[] }> {
  const { result } = await renderWithSuspends(async () => {
    const ctx = new OfflineAudioContext(2, sec * SR, SR);
    const hold = new HoldMusic(new AudioGraph(ctx, NODE_GRAPH), () => 0);
    const tones = { a: 330, b: 880, c: 550 } as Record<string, number>;
    hold.tracks = Object.entries(tones).map(([name, hz]) => introTrack(ctx, name, hz, name === 'b' ? 0.1 : 0));
    // A track let go decodes again.
    hold.load = async (t) => {
      t.loops[0].buffer ??= sine(ctx, tones[t.name]!);
      return t;
    };
    hold.introMusic = { welcome: 'a', rounds: { 1: 'b' } };
    await hold.intro({ moment: 'welcome', at: 0, levelDb: 0, fadeSec: 0.05 });
    let at = 0;
    const names: (string | undefined)[] = [];
    const audio = await renderSuspended(ctx, steps.map(([time, run]) => ({
      at: time,
      run: async () => {
        await run(hold);
        names.push(hold.voice?.track.name);
        at = Math.max(at, hold.voice?.startAt ?? 0);
      },
    })));
    return { out: channelsOf(audio), hold, at, names };
  });
  return result;
}

test("the Welcome's music hands over to round 1's on its downbeat: no hole, no click over it, and its echo is gone soon after", async () => {
  const { out, hold, at } = await renderIntros(6, [[1.7, (h) => h.intro({ moment: 1, at: 1.7, levelDb: 0, fadeSec: 2 })]]);
  assert.equal(hold.voice?.track.name, 'b');
  // The Welcome's loop started 0.02 s in: its downbeats are every half second from there, the first one far enough at 2.52 s.
  const { leadSec, waitSec, tailSec } = INTRO.handover;
  assert.ok(at - 1.7 >= leadSec && at - 1.7 <= waitSec, `${(at - 1.7).toFixed(2)} s after the press`);
  assert.ok(Math.abs(at - 2.52) < 0.003, `on a downbeat (${at.toFixed(3)} s)`);
  assert.equal(hold.voice?.offsetSec, 0.1, 'from its first sound');
  const s = (t: number) => Math.round(t * SR);
  const level = (t: number) => db(rmsOf(out, s(t), s(t + 0.05)));
  const tone = level(1);
  for (let t = 1.6; t < 5.5; t += 0.05) assert.ok(level(t) > tone - 3 && level(t) < tone + 5, `${t.toFixed(2)} s: ${level(t).toFixed(1)} dB against ${tone.toFixed(1)}`);
  // Once the echo has faded only round 1's tone is left: 880 Hz crosses zero 1760 times a second.
  const from = s(at + tailSec + 0.1);
  let crossings = 0;
  for (let i = from; i < from + SR; i++) if (out[0][i] < 0 !== out[0][i + 1] < 0) crossings++;
  assert.ok(Math.abs(crossings - 1760) <= 4, `${crossings} zero crossings`);
});

test("the intro's track the room hears: until a handover's downbeat, the one on its way out", async () => {
  const heard: (string | undefined)[] = [];
  await renderIntros(5, [
    [1.7, (h) => h.intro({ moment: 1, at: 1.7, levelDb: 0, fadeSec: 2 })],
    [1.8, (h) => void heard.push(h.introVoice(1.8)?.track.name, h.introVoice(h.voice!.startAt)?.track.name)],
    [1.9, (h) => (h.stop({ at: 1.9 }), void heard.push(h.introVoice(2)?.track.name))],
  ]);
  assert.deepEqual(heard, ['a', 'b', undefined]);
});

test('a stop in the middle of a handover takes both tracks; the same intro again plays on; one gone back to gets the same track', async () => {
  const cut = await renderIntros(5, [
    [1.7, (h) => h.intro({ moment: 1, at: 1.7, levelDb: 0, fadeSec: 2 })],
    [1.8, (h) => h.stop({ at: 1.8, fadeSec: 0.2 })],
  ]);
  assert.equal(cut.hold.voice, null);
  assert.ok(db(rmsOf(cut.out, Math.round(2.05 * SR), 4 * SR)) < -60, 'silent once the fade is over');

  const again = await renderIntros(3, [[1, (h) => h.intro({ moment: 'welcome', at: 1, levelDb: 0, fadeSec: 2 })]]);
  assert.equal(again.at, 0.02, 'plays on');
  const { names } = await renderIntros(6, [
    [1.5, (h) => h.intro({ moment: 7, at: 1.5, levelDb: 0, fadeSec: 2 })],
    [3.1, (h) => h.intro({ moment: 'welcome', at: 3.1, levelDb: 0, fadeSec: 2 })],
    [4.5, (h) => h.intro({ moment: 7, at: 4.5, levelDb: 0, fadeSec: 2 })],
  ]);
  assert.deepEqual(names, ['c', 'a', 'c'], 'the one no intro names, and the same one again');
});

test('only the tracks of the intro on and of the next one stay decoded', async () => {
  const ctx = new OfflineAudioContext(2, SR, SR);
  const hold = new HoldMusic(new AudioGraph(ctx, NODE_GRAPH), () => 0);
  hold.tracks = ['a', 'b', 'c', 'd'].map((n) => introTrack(ctx, n, 330));
  hold.introMusic = { welcome: 'a', rounds: { 1: 'b', 2: 'c', 3: 'd' } };
  hold.load = async (t) => t;
  await hold.intro({ moment: 1, at: 0 });
  assert.deepEqual(hold.tracks.map((t) => t.loops[0].buffer !== undefined), [false, true, true, false]);
  assert.equal(hold.voice?.track.name, 'b');
});
