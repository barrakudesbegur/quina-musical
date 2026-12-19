// Two short round-trip measurements: GameRoom asks the laptop, the phone asks GameRoom. Both use the same
// sign convention (remote minus local). Keep this plain data so the room can hibernate between ping and reply.
// Probes ride on existing traffic, with no polling timers on idle sockets.
export interface FeedClock {
  pendingMs: number | null;
  nextMs: number;
  samples: { atMs: number; rttMs: number; offsetMs: number }[];
}

export function feedClock(): FeedClock {
  return { pendingMs: null, nextMs: 0, samples: [] };
}

const MAX_RTT_MS = 1500;
const REFRESH_MS = 90_000;
const EXPIRE_MS = REFRESH_MS * 4;

/** The shortest recent trip is least affected by queuing. Discard samples after a long sleep or clock jump. */
export function clockEstimate(clock: FeedClock, now: number): number | null {
  let best: FeedClock['samples'][number] | undefined;
  for (const sample of clock.samples) {
    if (sample.atMs <= now && now - sample.atMs < EXPIRE_MS && (!best || sample.rttMs < best.rttMs)) best = sample;
  }
  return best?.offsetMs ?? null;
}

/** Start with three samples. Keep one outstanding, then refresh sparsely for device clock drift. */
export function startProbe(clock: FeedClock, now: number): boolean {
  if (now < clock.nextMs && clock.nextMs - now <= REFRESH_MS) return false;
  if (clock.pendingMs !== null && now >= clock.pendingMs && now - clock.pendingMs < REFRESH_MS) return false;
  if (clockEstimate(clock, now) === null) clock.samples = [];
  clock.pendingMs = now;
  clock.nextMs = now + (clock.samples.length < 2 ? 750 : REFRESH_MS);
  return true;
}

/** A reply is useful only for the current socket's pending request. Never count duplicates or a tab's long sleep. */
export function finishProbe(clock: FeedClock, sent: number, remote: number, now: number): boolean {
  if (clock.pendingMs !== sent || !Number.isFinite(remote)) return false;
  clock.pendingMs = null;
  const rttMs = now - sent;
  if (rttMs < 0 || rttMs > MAX_RTT_MS) {
    clock.nextMs = now + REFRESH_MS;
    return false;
  }
  clock.samples.unshift({ atMs: now, rttMs, offsetMs: remote - (sent + rttMs / 2) });
  clock.samples.length = Math.min(5, clock.samples.length);
  return true;
}
