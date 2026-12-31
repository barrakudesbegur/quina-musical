// Both Mac and tablet sessions use this mapping. Keep it independent of console rendering.
import type { WiiDpad } from '../../../packages/ui/wii/legend.ts';
import type { EffectSelection, GameSettings, SoundName } from '@quina/protocol';
import { WII } from '../config.ts';

export const DPAD: readonly WiiDpad[] = ['up', 'right', 'down', 'left'];

export const FX_FIELD = { up: 'fxUp', right: 'fxRight', down: 'fxDown', left: 'fxLeft' } as const;

function selection(value: EffectSelection) {
  return Array.isArray(value) ? value : [value];
}

export function dpadSounds(game?: GameSettings) {
  return {
    up: selection(game?.fxUp ?? WII.dpad.up),
    right: selection(game?.fxRight ?? WII.dpad.right),
    down: selection(game?.fxDown ?? WII.dpad.down),
    left: selection(game?.fxLeft ?? WII.dpad.left),
  };
}

type Effects = ReturnType<typeof dpadSounds>;

/** Match echoes in send order. Adding then removing a sound returns to the original
 * snapshot, but the first echo still has to arrive before that undo is confirmed. */
export function pendingEffects(queue: Partial<Effects>[], saved: Effects) {
  const first = queue[0];
  return first && DPAD.every(dir => !first[dir] || first[dir].join() === saved[dir].join()) ? queue.slice(1) : queue;
}

/** One state per physical remote, shared by the console and Mac implementations. No timer or extra press. */
export class EffectBursts {
  private last: { dir: WiiDpad; atMs: number } | null = null;
  private readonly played = new Map<WiiDpad, { order: string; index: number }>();

  reset(): void {
    this.last = null;
    this.played.clear();
  }

  press(dir: WiiDpad, atMs: number, selection: SoundName | readonly SoundName[]): SoundName {
    const sounds = typeof selection === 'string' ? [selection] : selection;
    const order = sounds.join(',');
    const previous = this.played.get(dir);
    const repeat = this.last?.dir === dir && atMs >= this.last.atMs && atMs - this.last.atMs < WII.dpadBurstMs;
    const index = previous?.order === order ? (previous.index + (repeat ? 0 : 1)) % sounds.length : 0;
    this.last = { dir, atMs };
    this.played.set(dir, { order, index });
    return sounds[index] ?? WII.dpad[dir];
  }
}

/** The D-pad direction that plays a sound, if any (its pad on the SoundPad shows that arrow). */
export function dpadOf(name: SoundName, game?: GameSettings): WiiDpad | null {
  const sounds = dpadSounds(game);
  return DPAD.find((d) => sounds[d].some(sound => sound === name)) ?? null;
}
