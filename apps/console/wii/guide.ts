// The remote's guide as this console maps it: the shared legend (packages/ui/wii/legend.ts) with the D-pad's
// effects, the Enrere hold and the Suspens window from the console's config. The Comandament dialog and Admin's printed cheat
// sheet both read it, so the sheet always matches the remote. Pure.
import { wiiLegend, type WiiDpad, type WiiLegendItem } from '../../../packages/ui/wii/legend.ts';
import type { GameSettings } from '@quina/protocol';
import { WII } from '../config.ts';
import { soundText } from '../strings.ts';
import { alternateFor, DPAD, dpadSounds } from './dpad.ts';

export function consoleWiiLegend(game?: GameSettings): WiiLegendItem[] {
  const sounds = dpadSounds(game);
  const dpad = Object.fromEntries(DPAD.map((d) => {
    const alternate = alternateFor(d, sounds, game?.fxAlternate);
    return [d, soundText(sounds[d]) + (alternate ? ' / ' + soundText(alternate) : '')];
  })) as Record<WiiDpad, string>;
  return wiiLegend({ dpad, backHoldMs: WII.backHoldMs, suspenseWindow: WII.suspenseWindow });
}
