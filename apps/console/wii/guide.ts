// The remote's guide as this console maps it: the shared legend (packages/ui/wii/legend.ts) with the D-pad's
// effects, the Enrere hold and the Suspens window from the console's config. The Comandament dialog and Admin's printed cheat
// sheet both read it, so the sheet always matches the remote. Pure.
import { wiiLegend, type WiiDpad, type WiiLegendItem } from '../../../packages/ui/wii/legend.ts';
import type { GameSettings, SoundName } from '@quina/protocol';
import { WII } from '../config.ts';
import { soundText } from '../strings.ts';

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

export function consoleWiiLegend(game?: GameSettings): WiiLegendItem[] {
  const sounds = dpadSounds(game);
  const dpad = Object.fromEntries(DPAD.map((d) => [d, soundText(sounds[d])])) as Record<WiiDpad, string>;
  return wiiLegend({ dpad, backHoldMs: WII.backHoldMs, suspenseWindow: WII.suspenseWindow });
}

/** The D-pad direction that plays a sound, if any (its pad on the SoundPad shows that arrow). */
export function dpadOf(name: SoundName, game?: GameSettings): WiiDpad | null {
  const sounds = dpadSounds(game);
  return DPAD.find((d) => sounds[d] === name) ?? null;
}
