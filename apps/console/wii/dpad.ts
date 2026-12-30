// Both Mac and tablet sessions use this mapping. Keep it independent of console rendering.
import type { WiiDpad } from '../../../packages/ui/wii/legend.ts';
import type { GameSettings, SoundName } from '@quina/protocol';
import { WII } from '../config.ts';

export const DPAD: readonly WiiDpad[] = ['up', 'right', 'down', 'left'];

export const FX_FIELD = { up: 'fxUp', right: 'fxRight', down: 'fxDown', left: 'fxLeft' } as const;

export function dpadSounds(game?: GameSettings) {
  return {
    up: game?.fxUp ?? WII.dpad.up,
    right: game?.fxRight ?? WII.dpad.right,
    down: game?.fxDown ?? WII.dpad.down,
    left: game?.fxLeft ?? WII.dpad.left,
  };
}

type Assignment = Readonly<Record<WiiDpad, SoundName>>;

/** Remapped directions stay on the chosen effect. An effect assigned directly elsewhere is reserved for that key. */
export function alternateFor(dir: WiiDpad, sounds: Assignment, enabled?: boolean) {
  const alternate = WII.dpadAlternates[dir];
  return enabled && sounds[dir] === WII.dpad[dir] && !Object.values(sounds).includes(alternate) ? alternate : null;
}

/** One state per physical remote, shared by the console and Mac implementations. No timer or extra press. */
export class EffectBursts {
  private last: { dir: WiiDpad; atMs: number } | null = null;
  private readonly played = new Map<WiiDpad, SoundName>();

  reset(): void {
    this.last = null;
    this.played.clear();
  }

  press(dir: WiiDpad, atMs: number, sounds: Assignment, enabled?: boolean): SoundName {
    if (!enabled) {
      this.reset();
      return sounds[dir];
    }
    const alternate = alternateFor(dir, sounds, enabled);
    const previous = this.played.get(dir);
    const repeat = this.last?.dir === dir && atMs >= this.last.atMs && atMs - this.last.atMs < WII.dpadBurstMs;
    this.last = { dir, atMs };
    if (!alternate) {
      this.played.delete(dir);
      return sounds[dir];
    }
    const sound = repeat && previous ? previous : previous === sounds[dir] ? alternate : sounds[dir];
    this.played.set(dir, sound);
    return sound;
  }
}

/** The D-pad direction that plays a sound, if any (its pad on the SoundPad shows that arrow). */
export function dpadOf(name: SoundName, game?: GameSettings): WiiDpad | null {
  const sounds = dpadSounds(game);
  return DPAD.find((d) => sounds[d] === name || alternateFor(d, sounds, game?.fxAlternate) === name) ?? null;
}
