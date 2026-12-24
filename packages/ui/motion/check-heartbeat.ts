import { HEARTBEAT_SECOND_MS } from '@quina/protocol';

/** A suspense's badge beats with its sound: two pulses for each heartbeat the show sent with the step, on the step's own
 * clock, however long it lasts. The offset lets a display joining halfway (or resuming from Pausa) pick up where the
 * sound is. */
export function pulseCheckBadge(badge: HTMLElement, heartbeatsMs: readonly number[], durationMs: number, elapsedMs: number): (() => void) | undefined {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const pulse = badge.animate(heartbeatFrames(heartbeatsMs, durationMs), { duration: durationMs, delay: -elapsedMs });
  return () => pulse.cancel();
}

export function heartbeatFrames(heartbeatsMs: readonly number[], durationMs: number): { offset: number; scale: number }[] {
  return heartbeatsMs.flatMap((first) => {
    const second = first + HEARTBEAT_SECOND_MS;
    return [[first, 1], [first + 55, 1.26], [second, 1], [second + 55, 1.15], [second + 200, 1]].map(([at, scale]) => ({ offset: Math.min(1, at / durationMs), scale }));
  });
}
