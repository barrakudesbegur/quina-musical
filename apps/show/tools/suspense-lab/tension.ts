// The original vision of the Suspense, as music: the song breaks down to its voice and chords over a pulse in its own key, and
// the three songs the drum hovers over cut in as calls, their singers alone over the beat, on the song's own phrase. The calls come
// closer together, the pulse gets faster and brighter, until the release: a beat of each, one real silence, and the landing.
// Like the remix, it knows nothing of the release until it comes.
import { rateAt, stepAt, songAt, chordAt, type Hit, type Remix, type Warp } from './remix.ts';
import { STYLES } from './styles.ts';
import { readFrames } from '../../engine/src/frames.ts';
import { trimDbFor } from '../../engine/src/plan/planner.ts';
import type { Song } from '../render-transitions.ts';
import { Kit } from './kit.ts';
import { db, land, partsOf, pickupOf, type Stage, type Told } from './stage.ts';

/** A call is sped up or slowed to the song's tempo only this far (its pitch goes too); past it, it plays at its own. */
const MATCH = 0.14;
const from = (pc: number, low: number) => low + ((((pc - low) % 12) + 12) % 12);

/** Which steps of a bar are a call. One bar after three of the song, then every other bar, then half of every bar. */
export function callOf(bar: number): { from: number; to: number } | null {
  if (bar < 4) return bar === 3 ? { from: 0, to: 16 } : null;
  if (bar < 8) return bar % 2 ? { from: 0, to: 16 } : null;
  return { from: 8, to: 16 };
}
/** The beat under all of it, the song and the calls alike: a heart, then a walk, then everyone. Steps of the kick, the clap
 * and the hats. */
function bedOf(bar: number): { kick: number[]; clap: number[]; hat: number[]; open: number[] } {
  if (bar < 2) return { kick: [0], clap: [], hat: [], open: [] };
  if (bar < 4) return { kick: [0, 8], clap: [], hat: [2, 6, 10, 14], open: [] };
  if (bar < 8) return { kick: [0, 4, 8, 12], clap: [4, 12], hat: [2, 6, 10, 14], open: [] };
  return { kick: [0, 4, 8, 12], clap: [4, 12], hat: [0, 1, 3, 4, 5, 7, 8, 9, 11, 12, 13, 15], open: [2, 6, 10, 14] };
}

/** Someone sings in `sec` seconds of a voice stem from `from`: loud enough, over at least a third of it. */
function sung(voice: AudioBuffer, from: number, sec: number): boolean {
  const { channels: [x] } = readFrames(voice, from * voice.sampleRate, (from + sec) * voice.sampleRate);
  const n = 2400;
  let loud = 0;
  let all = 0;
  for (let i = 0; i + n <= x.length; i += n, all++) {
    let e = 0;
    for (let k = i; k < i + n; k++) e += x[k] * x[k];
    if (Math.sqrt(e / n) > 0.02) loud++;
  }
  return all > 0 && loud / all > 0.35;
}

export function tension(stage: Stage): Told & { kit: Kit } {
  const { graph, a, b, others, deck, lanes, harmony, lab } = stage;
  const { ctx } = graph;
  const lagSec = harmony.check.drumLagMs / 1000;
  const first = harmony.beats.findIndex((x) => x.sec + lagSec > stage.song + 0.12 && x.inBar === 0);
  const s0 = harmony.beats[first].sec + lagSec;
  const steady: Warp = { t0: stage.press + s0 - stage.song, s0, top: 1, climbSec: 0 };
  const r: Remix = { style: STYLES[0], harmony, warp: steady, first, per: 1, bpm: harmony.bpm, swung: harmony.swing.twoThirds > 1.25 * harmony.swing.half, lagSec, stageBars: [0] };
  const at = (bar: number, step: number) => stepAt(r, bar, step);
  const kit = new Kit(ctx, { kick: { ...STYLES[0].kick, click: 0.12, drive: 1.6 }, cents: harmony.cents, bpm: harmony.bpm });
  const out = ctx.createGain();
  out.connect(graph.musicBus);
  const { parts, startSec } = partsOf(ctx, deck.buffer, lanes);
  const trim = db(trimDbFor(a.analysis, a.hook));
  const t0 = steady.t0;
  deck.fader.gain.setValueAtTime(1, t0 - 0.01);
  deck.fader.gain.linearRampToValueAtTime(0, t0);
  deck.stop(t0 + 0.02);
  // The song's voice and chords, in a wider room than before; they shut for a call.
  const gate = ctx.createGain();
  gate.connect(graph.musicBus);
  const hall = ctx.createGain();
  hall.gain.value = 0.07;
  gate.connect(hall).connect(graph.reverb.input);
  const sources = (['vocals', 'other'] as const).map((name) => {
    const source = ctx.createBufferSource();
    source.buffer = parts[name];
    const level = ctx.createGain();
    level.gain.setValueAtTime(0, t0 - 0.01);
    level.gain.linearRampToValueAtTime(trim * (name === 'vocals' ? 1.15 : 0.85), t0);
    source.connect(level).connect(gate);
    source.start(t0 - 0.01, s0 - 0.01 - startSec);
    return source;
  });
  const shut = (t: number) => gate.gain.setTargetAtTime(0, t - 0.006, 0.003);
  const open = (t: number) => gate.gain.setTargetAtTime(1, t - 0.006, 0.003);

  /** `song`'s hook from its downbeat, alone over the beat, from `t` to `until`: its singer when there is one, else all of it. */
  const call = (song: Song, t: number, until: number) => {
    const ratio = harmony.bpm / song.analysis.tempo.bpm;
    const near = [ratio, ratio * 2, ratio / 2].find((x) => Math.abs(x - 1) <= MATCH) ?? 1;
    const stems = lab.core.stems.forHook(song.id, song.hook.id);
    const voice = stems?.buffers.vocals && sung(stems.buffers.vocals, song.hook.downbeatSec - stems.startSec, until - t) ? stems : null;
    const trimHere = db(trimDbFor(song.analysis, song.hook));
    const source = ctx.createBufferSource();
    source.buffer = voice ? voice.buffers.vocals! : lab.core.loader.get(song.id)!.buffer;
    source.playbackRate.value = near;
    const gain = ctx.createGain();
    const level = trimHere * (voice ? voice.scale * 1.5 : 1);
    gain.gain.setValueAtTime(0, t - 0.004);
    gain.gain.linearRampToValueAtTime(level, t + 0.004);
    gain.gain.setValueAtTime(level, until - 0.02);
    gain.gain.linearRampToValueAtTime(0, until - 0.004);
    source.connect(gain).connect(graph.musicBus);
    const send = ctx.createGain();
    send.gain.value = voice ? 0.16 : 0;
    gain.connect(send).connect(graph.reverb.input);
    source.start(t - 0.004, song.hook.downbeatSec - (voice?.startSec ?? 0) - 0.004);
    source.stop(until);
    return voice != null;
  };
  const hover = [others[0], b, others[1]];
  let calls = 0;
  const play = (hit: Hit) => kit.play(hit, out, null);
  const pulse = (bar: number, fromStep: number, toStep: number) => {
    const every = bar < 4 ? 2 : 1;
    const bright = Math.min(2600, 500 + 170 * bar);
    for (let s = fromStep; s < toStep; s += every) {
      if (r.swung && s % 2) continue;
      const { bass } = chordAt(r, bar, s);
      if (bass == null) continue;
      const midi = from(bass, 40) + (bar >= 8 && s % 4 === 3 ? 12 : 0);
      play({ at: at(bar, s), sound: { kind: 'pulse', midi, sec: 0.26, bright }, gain: (s % 4 ? 0.13 : 0.2) * Math.min(1.4, 0.8 + bar * 0.06) });
    }
  };
  let voices = 0;
  const drum = (voice: 'kick' | 'clap' | 'hat' | 'open', bar: number, steps: readonly number[], gain: number) => {
    for (const s of steps) if (!r.swung || s % 2 === 0) play({ at: at(bar, s), sound: { kind: 'drum', voice }, gain, ...(voice === 'open' ? { stop: at(bar, s + 1.8) } : {}) });
  };
  let bar = 0;
  for (; at(bar, 0) < stage.release + 0.25; bar++) {
    const c = callOf(bar);
    const until = c ? c.from : 16;
    const bed = bedOf(bar);
    const { bass } = chordAt(r, bar, 0);
    if (bar === 0) play({ at: at(0, 0), sound: { kind: 'drum', voice: 'crash' }, gain: 0.2 });
    if (bar < 2 && bass != null) play({ at: at(bar, 0), sound: { kind: 'tom', midi: from(bass, 36) }, gain: 0.34 });
    drum('kick', bar, bed.kick, bar < 4 ? 0.34 : 0.46);
    drum('clap', bar, bed.clap, 0.26);
    drum('hat', bar, bed.hat, 0.13);
    drum('open', bar, bed.open, 0.2);
    if (until > 0) {
      if (bar && callOf(bar - 1)) open(at(bar, 0));
      pulse(bar, 0, until);
      if (bar < 4) for (const s of [4, 12]) if (s < until) play({ at: at(bar, s), sound: { kind: 'tick', midi: 84 }, gain: 0.12 });
    }
    if (c) {
      const [x, y] = [at(bar, c.from), at(bar, c.to)];
      const swell = c.from ? at(bar, c.from - 2) : at(bar - 1, 12);
      shut(x);
      play({ at: swell, sound: { kind: 'swell', sec: Number((x - swell).toFixed(2)) }, gain: 0.15 });
      play({ at: x, sound: { kind: 'drum', voice: 'crash' }, gain: 0.15 });
      voices += Number(call(hover[calls++ % 3], x, y));
    }
  }
  // The release: a beat of each, tighter than anything before, one beat of nothing, and the landing.
  const T = at(bar, 16);
  const quiet = Math.min(at(bar, 12), T - pickupOf(b));
  shut(at(bar, 0));
  for (const s of sources) s.stop(at(bar, 0) + 0.1);
  for (let i = 0; i < 3; i++) {
    const [x, y] = [at(bar, i * 4), Math.min(at(bar, i * 4 + 4), quiet)];
    if (y - x < 0.08) continue;
    call(hover[(calls + i) % 3], x, y);
    play({ at: x, sound: { kind: 'drum', voice: 'kick' }, gain: 0.5 });
    for (let k = 0; k < [1, 2, 4][i]; k++) play({ at: x + ((y - x) * k) / [1, 2, 4][i], sound: { kind: 'snare', pitch: i * 2 }, gain: 0.14 + 0.05 * i });
  }
  graph.reverb.ret.gain.setValueAtTime(1, quiet);
  graph.reverb.ret.gain.linearRampToValueAtTime(0, quiet + 0.06);
  land(stage, T, kit);
  return { opens: t0, lands: T, bpm: harmony.bpm, kit, info: { style: 'Tension', climb: 1, bars: bar + 1, calls: calls + 3, sungCalls: voices, songAtEnd: songAt(r, bar, 0) < harmony.endSec, rate: rateAt(steady, t0) } };
}
