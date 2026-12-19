import { CHECK_HEARTBEAT, CHECK_SUSPENSE_MS } from '@quina/protocol';

/** The two pulses of each heartbeat follow the same clock as the audio. The offset lets a display
 * joining halfway through a reveal (or resuming from Pausa) pick up where the sound is. */
const frames = CHECK_HEARTBEAT.first.flatMap((first) => {
  const second = first + CHECK_HEARTBEAT.secondSec * 1000 / CHECK_SUSPENSE_MS;
  return [
    { offset: first, scale: 1 },
    { offset: first + 0.035, scale: 1.26 },
    { offset: second, scale: 1 },
    { offset: second + 0.035, scale: 1.15 },
    { offset: second + 0.13, scale: 1 },
  ];
});

export function pulseCheckBadge(badge: HTMLElement, elapsedMs: number): (() => void) | undefined {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const pulse = badge.animate(frames, { duration: CHECK_SUSPENSE_MS, delay: -elapsedMs });
  return () => pulse.cancel();
}
