// The looks of logic/pace.ts at the page's real frames. A look asks for frames and does nothing in them; between looks
// nothing runs but one timer, so on a phone that keeps up it is a second and a half a minute.
import { lookAt, Pace, PACE } from '../logic/pace.ts';

export interface PaceOptions {
  /** Nobody has decided how much moves (logic/motion.ts): else there is nothing to step down. */
  wanted: () => boolean;
  /** The page is on screen and settled: a look now is about how it runs, not about something opening. */
  calm: () => boolean;
  /** The phone can't keep up. Said once. */
  onSlow: () => void;
}

export function watchPace({ wanted, calm, onSlow }: PaceOptions): () => void {
  const pace = new Pace();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;

  const wait = (ms: number) => {
    timer = setTimeout(look, ms);
  };
  const look = () => {
    if (!wanted()) return wait(PACE.restMs);
    if (!calm()) return wait(PACE.retryMs);
    const frames: number[] = [];
    let first = 0;
    let last = 0;
    const next = (at: number) => {
      if (last) frames.push(at - last);
      else first = at;
      last = at;
      if (at - first < PACE.lookMs) {
        frame = requestAnimationFrame(next);
        return;
      }
      const { down, nextMs } = pace.saw(calm() && wanted() ? lookAt(frames) : 'nothing');
      if (down) onSlow();
      else wait(nextMs);
    };
    frame = requestAnimationFrame(next);
  };
  wait(PACE.firstMs);
  return () => {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
  };
}
