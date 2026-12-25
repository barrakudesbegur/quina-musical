// Browser niceties, each feature-detected so nothing depends on it:
// - a Screen Wake Lock (packages/ui/client/wake-lock.ts, re-exported here);
// - vibration, only as a bonus (iPhone Safari has none);
// - motion preferences: reduced motion, and Data Saver on phones, both mean the still fallbacks (logic/motion.ts).

import type { MotionAsk } from '../logic/motion.ts';

export { keepScreenOn } from '../../../packages/ui/client/wake-lock.ts';

/** A short vibration where supported (Android); a no-op elsewhere. */
export function vibrate(pattern: readonly number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate([...pattern]);
  } catch {
    // not allowed without a user gesture on some browsers
  }
}

type ConnectionInfo = EventTarget & { saveData?: boolean };

/** What the phone asks: reduced motion, else Data Saver, else nothing. Calls `onChange` when it changes. */
export function watchMotionAsk(onChange: (ask: MotionAsk | null) => void): { ask: MotionAsk | null; stop: () => void } {
  if (typeof window === 'undefined') return { ask: null, stop: () => {} };
  const query = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const connection = (navigator as Navigator & { connection?: ConnectionInfo }).connection ?? null;
  const read = (): MotionAsk | null => (query?.matches ? 'reducedMotion' : connection?.saveData ? 'dataSaver' : null);
  const update = () => onChange(read());
  query?.addEventListener?.('change', update);
  connection?.addEventListener?.('change', update);
  return {
    ask: read(),
    stop: () => {
      query?.removeEventListener?.('change', update);
      connection?.removeEventListener?.('change', update);
    },
  };
}
