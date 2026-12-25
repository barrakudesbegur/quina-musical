// What a planned transition does, as the labelled blocks of a small video editor: on each song's track what happens to it
// and the layers the engine adds from it, and beside them the effects. Read from the plan's own events, so a block is
// always something that sounds, where and for as long as it sounds. Pure.
import { eventEnd, eventStart, type PlanEvent, type RampEvent, type StemParts, type SynthEvent, type SynthParams } from '../plan/events.ts';
import type { Plan } from '../plan/planner.ts';

export interface Block {
  track: 'a' | 'b' | 'fx';
  name: string;
  from: number;
  to: number;
}

const PARTS = { drums: 'drums', bass: 'bass', vocals: 'voice', other: 'melody' } as const;
/** How long the sounds a plan only gives a start for ring on (audio/synth). */
const RING_SEC = { impact: 1.2, kicks: 0.35, claps: 0.15, whoosh: 0.9, thunk: 0.24 } as const;
/** Two pieces of the same thing this close read as one (a gate's cuts, a riff's loops). */
const JOIN_SEC = 0.7;
const GESTURE_SEC = 0.1;
/** A stem lane's level, up or down, that is heard. */
const HEARD_LEVEL = 1e-3;

/** `sampleSec`: how long a sound effect's file lasts. */
export function blocksOf(plan: Plan, sampleSec: (name: string) => number): Block[] {
  const blocks = plan.events.flatMap((e) => named(e, sampleSec).map((b) => (e.kind === 'ramp' ? { ...b, to: Math.max(b.to, sendEnd(plan, e)) } : b)))
    // Taken out of the band to be heard on its own: one thing, not two.
    .filter((b, _, all) => !(b.name.startsWith('No ') && all.some((x) => x.track === b.track && x.name.toLowerCase() === `${b.name.slice(3)} alone` && x.from <= b.to && x.to >= b.from)));
  if (plan.b.powerUp) blocks.push({ track: 'b', name: 'Starts up like a record', from: plan.b.startCtx, to: plan.b.powerUp.until });
  const chopped = chopsOf(plan);
  if (chopped) blocks.push(chopped);
  return joined(blocks).filter((b) => b.to > b.from);
}

/** A send into the echo or the reverb, once open, stays open until it's shut or A is gone. */
function sendEnd(plan: Plan, { target, t1 }: RampEvent): number {
  if (target !== 'A.echoSend' && target !== 'A.reverbSend') return t1;
  const shut = plan.events.filter((e) => e.kind === 'set' && e.target === target && e.value === 0).map(eventStart).find((at) => at >= t1);
  return Math.min(shut ?? Infinity, plan.a?.stopAt ?? t1);
}

/** One block per name and track where its pieces touch or nearly do. */
function joined(blocks: readonly Block[]): Block[] {
  const out: Block[] = [];
  for (const block of [...blocks].sort((x, y) => x.from - y.from)) {
    const last = out.findLast((b) => b.track === block.track && b.name === block.name);
    if (last && block.from - last.to <= JOIN_SEC) last.to = Math.max(last.to, block.to);
    else out.push({ ...block });
  }
  return out;
}

/** A cut in and out on its beats: a gate, the pump, stop-time hits. The plan only holds the fader's moves. */
function chopsOf(plan: Plan): Block | null {
  const moves = plan.events.filter((e) => e.kind === 'ramp' && e.target === 'A.gain' && e.t1 - e.t0 < 0.35 && e.t0 > plan.spinStart + 0.45);
  if (moves.length < 4) return null;
  return { track: 'a', name: 'Chopped on the beat', from: Math.min(...moves.map(eventStart)), to: Math.max(...moves.map(eventEnd)) };
}

const list = (parts: StemParts): string => (['drums', 'bass', 'vocals'] as const).filter((p) => parts[p]).map((p) => PARTS[p]).join(' + ');
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

function named(e: PlanEvent, sampleSec: (name: string) => number): Block[] {
  const from = eventStart(e);
  const block = (track: Block['track'], name: string, to = eventEnd(e)): Block[] => [{ track, name, from, to }];
  switch (e.kind) {
    case 'ramp':
      if (e.t1 - e.t0 < GESTURE_SEC) return []; // a switch, not a move anyone hears happen
      return rampBlock(e.target, e.from, e.to).flatMap(([track, name]) => block(track, name));
    case 'sfx': return block('fx', sfxName(e.name), from + (e.name === 'whoosh' || e.name === 'thunk' ? RING_SEC[e.name] : sampleSec(e.name)));
    case 'synth': return synthBlock(e);
    case 'spinback': return block('a', 'Spun back');
    case 'blend': return block('b', `${capital(list(e.parts))}, tempo-matched`);
    case 'stems': return block('b', `Teaser: ${list(e.parts)}`);
    case 'preverb': return block('b', e.source === 'vocals' ? 'First word, backwards' : 'First beat, backwards');
    case 'signature': return block(e.deck === 'A' ? 'a' : 'b', 'Signature');
    case 'scratch': return block('b', 'First word, scratched');
    case 'slices':
      if (e.deck === 'A') return block('a', 'Stutter');
      if (e.source?.from === 'stem' && e.source.part === 'drums') return block('b', 'Drums looping');
      return block('b', e.source?.from === 'signature' ? 'Signature, chopped' : 'First word, chopped');
    case 'stemLane': {
      const part = PARTS[e.part];
      const track = e.deck === 'A' ? 'a' : 'b';
      const loud = (points: readonly (readonly [number, number])[] | undefined) => points?.filter(([, level]) => level > HEARD_LEVEL) ?? [];
      // Removed from the mix: from the moment it starts to go.
      const gone = e.direct.findIndex(([, level]) => level < -HEARD_LEVEL);
      const out: Block[] = [];
      if (gone >= 0 && !loud(e.solo).length && !loud(e.echo).length) out.push({ track, name: `No ${part}`, from: e.direct[Math.max(0, gone - 1)][0], to: e.until });
      if (loud(e.solo).length) out.push({ track, name: `${capital(part)} alone`, from: Math.max(e.at, loud(e.solo)[0][0]), to: e.until });
      if (loud(e.echo).length) out.push({ track, name: `${capital(part)} into an echo`, from: Math.max(e.at, loud(e.echo)[0][0]), to: e.until });
      if (loud(e.reverb).length) out.push({ track, name: `${capital(part)} from far away`, from: e.at, to: e.until });
      return out;
    }
    case 'set':
    case 'decoy': // a Suspense's, which is never tried here
      return [];
  }
}

function rampBlock(target: string, from: number, to: number): [Block['track'], string][] {
  switch (target) {
    case 'A.hpf': return to > from ? [['a', 'Bass fades away']] : [];
    case 'A.lpf': return to < from ? [['a', 'Muffled']] : [];
    case 'A.echoSend': return to > from ? [['a', 'Echo']] : [];
    case 'A.reverbSend': return to > from ? [['a', 'Reverb']] : [];
    case 'A.rate': return [['a', to < from ? 'Brakes' : 'Speeds up']];
    case 'B.lpf': return to > from ? [['b', 'Filter opens']] : [];
    case 'bus.hpf': return to > from ? [['fx', 'All the bass out']] : [];
    default: return [];
  }
}

const HIT_NAMES: Readonly<Record<SynthParams['hits']['sound'], string>> = { crowdClap: 'Claps', stomp: 'Stomps', needle: 'Needle', crash: 'Crash', rumble: 'Drum' };

function synthBlock(e: SynthEvent): Block[] {
  const from = eventStart(e);
  const block = (name: string, to = eventEnd(e)): Block[] => [{ track: 'fx', name, from, to }];
  switch (e.name) {
    case 'riser': return block('Riser');
    case 'snareRoll': return block('Snare roll');
    case 'swell': return block('Reverse cymbal');
    case 'downlifter': return block('Falling sweep');
    case 'impact': return block('Impact', from + RING_SEC.impact);
    case 'kicks': return e.params.times.map((t) => ({ track: 'fx', name: 'Kicks', from: t, to: t + RING_SEC.kicks }));
    case 'claps': return e.params.times.map((t) => ({ track: 'fx', name: e.params.stomp ? 'Stomps' : 'Claps', from: t, to: t + RING_SEC.claps }));
    case 'hits': return e.params.times.map((t) => ({ track: 'fx', name: HIT_NAMES[e.params.sound], from: t, to: t + RING_SEC.claps }));
    case 'vinyl': return block('Vinyl');
  }
}

const sfxName = (name: string): string => (name === 'thunk' ? 'Thump' : capital(name.replaceAll('-', ' ')));

/**
 * Rows for blocks that overlap: each on the first row where it (and its name, `width` seconds at least) fits.
 * Returns each block's row, in the order given.
 */
export function rowsOf(blocks: readonly Block[], width: (b: Block) => number): number[] {
  const ends: number[] = [];
  const rows = new Map<Block, number>();
  for (const b of [...blocks].sort((x, y) => x.from - y.from)) {
    let row = ends.findIndex((end) => end <= b.from);
    if (row < 0) row = ends.length;
    ends[row] = b.from + Math.max(b.to - b.from, width(b));
    rows.set(b, row);
  }
  return blocks.map((b) => rows.get(b) ?? 0);
}
