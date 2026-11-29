// The engine's two watchdogs: the silence the machine did not ask for (D366), and the audio clock standing still
// while the context says it runs (D284).
import { AudioStallDetector } from '../audio/stall.ts';
import { AUDIO_WATCHDOG } from '../config.ts';
import { allSets, type EngineCore } from './core.ts';

/**
 * The silence the machine did not ask for: the show decides what plays (Show.silenceHeard, D366). Acts only when the
 * silence lasts two checks in a row (a track may be starting). Returns the check to run once a second.
 */
export function silenceWatchdog(core: EngineCore): () => void {
  let silentChecks = 0;
  return () => {
    const { ctx, show, rt } = core;
    if (ctx.state !== 'running' || !show || show.status === 'locked') return;
    const silent = !rt.current && !rt.incoming && !core.holdMusic.playing && !core.winningLoop.playing && !allSets(core).some((p) => p.playing) && !core.throwPlayer.playing;
    silentChecks = silent ? silentChecks + 1 : 0;
    if (silentChecks >= 2) {
      silentChecks = 0;
      core.run(show.silenceHeard());
    }
  };
}

/**
 * The audio clock's watchdog (D284): a context "running" whose clock stands still stops the show silently (no Shuffle
 * ends, no Spin starts). Wall time against ctx.currentTime once a sample; on a stall, `resume()` once, and if the clock
 * is still slow after it, the engine's private state says so (`audioStalled`) for the consoles and the preflight, never
 * the projector. A suspended context (before the start button) is never a stall. Hidden pages need no exception: a
 * throttled timer only spaces the samples out, and the audio clock keeps running behind them. Returns the sample to
 * run every AUDIO_WATCHDOG.sampleMs.
 */
export function audioWatchdog(core: EngineCore): () => void {
  const stall = new AudioStallDetector(AUDIO_WATCHDOG);
  let stallResumedAt: number | null = null;
  let stallReported: number | null = null;
  return () => {
    const { ctx, show, host } = core;
    const wallMs = performance.now();
    const since = stall.sample(wallMs, ctx.currentTime, ctx.state === 'running');
    if (since == null) {
      if (stallResumedAt != null || stallReported != null) host.log.info('audio clock: advancing again');
      stallResumedAt = null;
      if (stallReported != null) {
        stallReported = null;
        if (show) core.run(show.audioStalled(null));
      }
      return;
    }
    if (stallResumedAt == null) {
      stallResumedAt = wallMs;
      host.log.warn(`audio clock: stalled (${Math.round((stall.lastRatio ?? 0) * 100)} % of wall time) while running — trying resume()`);
      ctx.resume().catch((error) => host.log.error('audio clock: resume', error));
      return;
    }
    // Still slow over the interval since the resume: report it (once per stall; it clears when the clock is back).
    if (stallReported == null && (stall.lastRatio ?? 0) < AUDIO_WATCHDOG.stallRatio) {
      stallReported = Math.round(performance.timeOrigin + since);
      host.log.error('audio clock: still stalled after resume() — see docs/night-runbook.md, "When something goes wrong"');
      if (show) core.run(show.audioStalled(stallReported));
    }
  };
}
