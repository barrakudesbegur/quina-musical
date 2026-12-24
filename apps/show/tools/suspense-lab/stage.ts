// What every way of telling a Suspense starts from: song A playing on its deck, its parts ready, and song B to land.
import { AudioGraph } from '../../engine/src/audio/graph.ts';
import { Deck } from '../../engine/src/audio/deck.ts';
import type { StemSlices } from '../../engine/src/audio/stems.ts';
import { readFrames } from '../../engine/src/frames.ts';
import { trimDbFor } from '../../engine/src/plan/planner.ts';
import type { OfflineLab, Song } from '../render-transitions.ts';
import type { Kit } from './kit.ts';
import type { Harmony } from './remix.ts';

const DECLICK = 0.012;

export interface Told {
  /** Clock seconds: the first thing that changes, the landing. */
  opens: number;
  lands: number;
  bpm: number;
  info: Record<string, unknown>;
}
export interface Stage {
  lab: OfflineLab;
  graph: AudioGraph;
  a: Song;
  b: Song;
  others: Song[];
  deck: Deck;
  lanes: StemSlices;
  harmony: Harmony;
  /** Clock seconds; `song` is where A is at the press. */
  press: number;
  song: number;
  release: number;
}

export const db = (x: number) => 10 ** (x / 20);

/** A's four parts as buffers that start together, a part's stem at its real level, and the frame of the song they start on. */
export function partsOf(ctx: BaseAudioContext, song: AudioBuffer, lanes: StemSlices): { parts: Record<'vocals' | 'drums' | 'bass' | 'other', AudioBuffer>; startSec: number } {
  const first = Math.round(lanes.startSec * song.sampleRate);
  const n = Math.min(...Object.values(lanes.buffers).map((b) => b.length));
  const mix = readFrames(song, first, first + n).channels;
  const make = (channels: Float32Array<ArrayBuffer>[]) => {
    const b = ctx.createBuffer(channels.length, channels[0].length, song.sampleRate);
    channels.forEach((c, i) => b.copyToChannel(c, i));
    return b;
  };
  const stems = Object.fromEntries((['vocals', 'drums', 'bass'] as const).map((name) => {
    const { channels } = readFrames(lanes.buffers[name]!, 0, n);
    for (const c of channels) for (let i = 0; i < c.length; i++) c[i] *= lanes.scale;
    return [name, channels];
  })) as Record<'vocals' | 'drums' | 'bass', Float32Array<ArrayBuffer>[]>;
  for (const s of Object.values(stems)) mix.forEach((m, c) => { for (let i = 0; i < n; i++) m[i] -= s[c % s.length][i] ?? 0; });
  return { parts: { vocals: make(stems.vocals), drums: make(stems.drums), bass: make(stems.bass), other: make(mix) }, startSec: lanes.startSec };
}

/** The next song on its hook at `T`, at its own speed, and the hit it lands with. */
export function land(stage: Stage, T: number, kit: Kit): void {
  const { graph, b, lab } = stage;
  const { hook } = b;
  const pickup = Math.min(hook.pickupSec || 0, hook.downbeatSec);
  const lead = Math.min(hook.downbeatSec, pickup + DECLICK);
  const deck = new Deck(graph, { songId: b.id, buffer: lab.core.loader.get(b.id)!.buffer, analysis: b.analysis, trimDb: trimDbFor(b.analysis, hook) });
  deck.fader.gain.setValueAtTime(0, T - lead);
  deck.fader.gain.linearRampToValueAtTime(1, T - lead + DECLICK);
  deck.start(T - lead, hook.downbeatSec - lead);
  kit.play({ at: T, sound: { kind: 'drum', voice: 'impact' }, gain: 0.62 }, graph.musicBus, null);
  kit.play({ at: T, sound: { kind: 'drum', voice: 'crash' }, gain: 0.3 }, graph.musicBus, null);
}
export const pickupOf = ({ hook }: Song) => Math.min(hook.downbeatSec, Math.min(hook.pickupSec || 0, hook.downbeatSec) + DECLICK);

