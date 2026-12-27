import { slowFrames } from '../logic/frame-pace.ts';

/** Only in Auto, with the player on screen. Sample for 1.5 s, then rest for 30 s on a smooth phone.
 * Three poor windows in a row confirm the slowdown. No permanent frame loop or telemetry. */
export function watchFramePace(onSlow: () => void): () => void {
  let strikes = 0;
  let frame = 0;
  let timer: ReturnType<typeof setTimeout>;
  function sample() {
    const gaps: number[] = [];
    let start: number | undefined;
    let last: number | undefined;
    function tick(now: number) {
      start ??= now;
      if (last !== undefined) gaps.push(now - last);
      last = now;
      if (now - start < 1500) {
        frame = requestAnimationFrame(tick);
        return;
      }
      strikes = slowFrames(gaps) ? strikes + 1 : 0;
      if (strikes >= 3) onSlow();
      else timer = setTimeout(sample, strikes ? 1000 : 30_000);
    }
    frame = requestAnimationFrame(tick);
  }
  timer = setTimeout(sample, 4000);
  return () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
  };
}
