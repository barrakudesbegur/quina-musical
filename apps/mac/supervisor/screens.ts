// Each projector screen's delay (D349) and the sign convention (plan §1.3): «Retard del projector» > 0 means the
// projector shows late. The page draws at laptopNow − delayMs (positive = the picture later), and the picture should
// reach the audience with the sound, which takes about 2.9 ms per metre from the speakers; the projector's own lag
// already shows it late. So the total delay = distance × 2.9 ms − lag, and a calibration that found a total delay
// right stores lag = distance × 2.9 − that total, so a saved projector keeps only its own lag (another venue, another
// distance, the same preset).
import type { ProjectorPreset } from './world.ts';
import type { ScreenSetting } from './settings.ts';

export const MS_PER_METRE = 2.9;

/** The sound's travel time over `distanceM`, rounded to the ms (12 m ≈ 35 ms). */
export const soundMs = (distanceM: number): number => Math.round(distanceM * MS_PER_METRE);

/** The delay a page applies. */
export const totalDelayMs = (lagMs: number, distanceM: number): number => soundMs(distanceM) - lagMs;

/** The projector's own lag from a calibrated total delay, filmed `distanceM` from the speakers. */
export const lagFromCalibration = (totalMs: number, distanceM: number): number => soundMs(distanceM) - totalMs;

/** The screen's own lag: its preset's, or its typed one («A mà»); a preset gone from the file counts as «A mà». */
export function screenLag(screen: ScreenSetting, presets: readonly ProjectorPreset[]): { lagMs: number; preset: ProjectorPreset | null } {
  const preset = screen.preset ? presets.find((p) => p.id === screen.preset) ?? null : null;
  return { lagMs: preset ? preset.lagMs : screen.lagMs, preset };
}

export const screenDelayMs = (screen: ScreenSetting, presets: readonly ProjectorPreset[]): number =>
  totalDelayMs(screenLag(screen, presets).lagMs, screen.distanceM);
