// What every way of telling a Suspense starts from: song A playing on its deck, song B to land.
import type { AudioGraph } from '../../engine/src/audio/graph.ts';
import { Deck } from '../../engine/src/audio/deck.ts';
import { trimDbFor } from '../../engine/src/plan/planner.ts';
import type { OfflineLab, Song } from '../render-transitions.ts';
import type { Kit } from './kit.ts';

const DECLICK = 0.012;

/** Clock seconds: the first thing that changes, the landing. */
export interface Told { opens: number; lands: number; bpm: number; info: Record<string, unknown> }
export interface Stage {
  lab: OfflineLab;
  graph: AudioGraph;
  a: Song;
  b: Song;
  /** The songs today's Suspense hovers over with B. */
  others: Song[];
  deck: Deck;
  /** Clock seconds; `song` is where A is at the press. */
  press: number;
  song: number;
  release: number;
}
export const db = (x: number) => 10 ** (x / 20);
/** The next song on its hook at `T`, at its own speed, and the hit it lands with. */
export function land({ graph, b, lab }: Stage, T: number, kit: Kit): void {
  const lead = pickupOf(b);
  const deck = new Deck(graph, { songId: b.id, buffer: lab.core.loader.get(b.id)!.buffer, analysis: b.analysis, trimDb: trimDbFor(b.analysis, b.hook) });
  deck.fader.gain.setValueAtTime(0, T - lead);
  deck.fader.gain.linearRampToValueAtTime(1, T - lead + DECLICK);
  deck.start(T - lead, b.hook.downbeatSec - lead);
  kit.play('impact', T, 0.55, graph.musicBus);
  kit.play('crash', T, 0.26, graph.musicBus);
}
export const pickupOf = ({ hook }: Song) => Math.min(hook.downbeatSec, Math.min(hook.pickupSec || 0, hook.downbeatSec) + DECLICK);
