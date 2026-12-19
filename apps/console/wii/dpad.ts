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

/** The D-pad direction that plays a sound, if any (its pad on the SoundPad shows that arrow). */
export function dpadOf(name: SoundName, game?: GameSettings): WiiDpad | null {
  const sounds = dpadSounds(game);
  return DPAD.find((d) => sounds[d] === name) ?? null;
}
