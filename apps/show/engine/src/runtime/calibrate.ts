// «Calibra» (D349, D355, plan §1.3): the PA clicks every 1.5 s and one projector screen flashes when each click should be
// heard. The engine schedules each click on its clock and sends `calibrate.tick {screenId, atMs}` ahead of it (atMs is
// when the click leaves the speakers, sound-out epoch ms, as every screen's timestamps); that screen's page flashes at
// atMs plus its delay, which the app's ±5 ms moves at once. Only at the doors and in a Break: the music may be cut by
// clicks only then; a round starting stops the clicks.
import { makeEvent, type ShowScene } from '@quina/protocol';
import { metronomeClick } from '../audio/synth/clicks.ts';
import { CALIBRATION } from '../config.ts';
import { addTask, type EngineCore } from './core.ts';

/** The scenes the PA may click in. */
const QUIET: readonly ShowScene[] = ['before', 'interval'];

export const calibrationAllowed = (core: EngineCore): boolean => {
  const scene = core.rt.lastState?.scene;
  return scene != null && QUIET.includes(scene);
};

/** The clicks running, and their stop. */
export interface Calibration {
  screenId: string;
  stop(): void;
}

/** Clicks for `screenId` from now on, until stopped or the scene leaves the doors or the Break. */
export function startCalibration(core: EngineCore, screenId: string): Calibration {
  const { ctx, graph, host } = core;
  let alive = true;
  const calibration: Calibration = { screenId, stop: () => (alive = false) };
  const click = (t: number) => {
    if (!alive) return;
    if (!calibrationAllowed(core)) {
      alive = false;
      host.log.info('calibration: stopped, the scene left the doors or the Break');
      return;
    }
    metronomeClick(ctx, graph.master, t, { accent: true, level: CALIBRATION.level });
    core.bus.emit(makeEvent({ type: 'calibrate.tick', screenId, atMs: host.clock.ctxToEpochMs(t) }));
    addTask(core, t + CALIBRATION.everySec - CALIBRATION.leadSec, () => click(t + CALIBRATION.everySec));
  };
  click(ctx.currentTime + CALIBRATION.leadSec);
  return calibration;
}
