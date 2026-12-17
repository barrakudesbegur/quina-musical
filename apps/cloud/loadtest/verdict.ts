// What the load test decides: the limits, why each is where it is, and the verdict. Pure.
import { WRITE_GUARD } from '../src/domain/write-guard.ts';

export interface Numbers {
  phones: number;
  /** Phones that ended with exactly the cloud's public state. */
  matching: number;
  resyncs: number;
  /** Every HTTP request and feed connection the run made. */
  requests: number;
  /** Failed connections and answers that are our cloud's own doing, and those Cloudflare's edge or this line refused. */
  failures: { ours: number; cloudflare: number; network: number };
  /** Sockets that closed when nobody closed them. */
  dropped: number;
  /** ms. Doors: the page and its snapshot. Back: every phone after a drop. */
  doorsMs: number[];
  backMs: number[];
  landMs: number[];
  spinMs: number[];
  pressMs: number[];
  journal: { sent: number; stored: number; gaps: number; conflicts: number; refused: number };
  floodsClosed: number;
  breakerTrips: number;
  /** The busiest minute's rows that count towards the breaker. */
  busiestMinuteRows: number;
  /** GameRoom restarts seen during the run (an eviction or a crash drops every socket). */
  restarts: number;
  /** This machine's event loop lateness, p99 ms: past its limit the driver, not the cloud, is what was slow. */
  driverLagMs: number;
}

export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] as number;
}

export interface Check {
  what: string;
  got: string;
  limit: string;
  why: string;
  ok: boolean;
}

const ms = (value: number): string => (Number.isNaN(value) ? 'none' : `${Math.round(value).toLocaleString('en')} ms`);

export function checks(n: Numbers): Check[] {
  const under = (what: string, values: readonly number[], p: number, limit: number, why: string): Check => {
    const got = percentile(values, p);
    return { what: `${what}, p${String(p)}`, got: ms(got), limit: `≤ ${ms(limit)}`, why, ok: got <= limit };
  };
  const none = (what: string, got: number, why: string): Check => ({ what, got: String(got), limit: '0', why, ok: got === 0 });
  const failed = n.failures.ours / n.phones;
  return [
    { what: 'Phones that end with exactly the cloud\'s state', got: `${String(n.matching)} of ${String(n.phones)}`, limit: 'all', why: 'a phone that lost a song shows a wrong card', ok: n.matching === n.phones },
    none('Gaps in the feed (a phone had to start again)', n.resyncs, 'messages to a phone never go missing on one connection'),
    none('Requests and connections our cloud refused', n.failures.ours, `${(failed * 100).toFixed(1)}% of the room would have seen an error`),
    { what: 'Sockets dropped that nobody closed', got: String(n.dropped), limit: `≤ ${String(Math.ceil(n.phones * 0.01))}`, why: '1% allows this machine\'s own line a blip; more is the GameRoom\'s', ok: n.dropped <= Math.ceil(n.phones * 0.01) },
    under('Doors: QR opened → page and live state', n.doorsMs, 95, 5_000, 'past 5 s people scan the QR again, which doubles the load'),
    under('Landing → phone', n.landMs, 50, 500, 'the phone\'s drum lands by itself (the Spin went ahead), and the mark should look part of it'),
    under('Landing → phone', n.landMs, 95, 1_000, 'under a second the mark still reads as the same moment as the projector'),
    under('Landing → phone', n.landMs, 99, 2_000, 'songs land 15 s or more apart, so even the slowest phones are done well before the next'),
    under('Spin → phone', n.spinMs, 99, 2_000, 'a Spin lasts several seconds: later than this a phone joins it halfway'),
    under('After a drop: every phone back', n.backMs, 95, 3_000, 'the app says «connecting again» from 3 s: most of the room should never see it'),
    under('After a drop: every phone back', n.backMs, 100, 15_000, 'nobody misses more than one song'),
    under('A presenter\'s press → the show', n.pressMs, 95, 1_000, 'a press that takes longer gets pressed twice'),
    { what: 'Journal entries in the cloud', got: `${String(n.journal.stored)} of ${String(n.journal.sent)}`, limit: 'all', why: 'the cloud owns the Game', ok: n.journal.stored === n.journal.sent && n.journal.sent > 0 },
    none('Journal gaps, conflicts, refusals', n.journal.gaps + n.journal.conflicts + n.journal.refused, 'any of them stops or delays the laptop\'s uploads'),
    none('Sockets closed for flooding', n.floodsClosed, 'a normal client never nears its cap'),
    none('Write breaker trips', n.breakerTrips, 'tripped, the projectors\' rows and the activity log stop'),
    { what: 'Rows counted by the breaker, busiest minute', got: String(n.busiestMinuteRows), limit: `≤ ${String(WRITE_GUARD.tripRows / 2)}`, why: `half of what trips it (${WRITE_GUARD.tripRows.toLocaleString('en')}), at a pace ten times the night's`, ok: n.busiestMinuteRows <= WRITE_GUARD.tripRows / 2 },
    none('GameRoom restarts', n.restarts, 'each one drops every phone'),
  ];
}

/** This machine's share of the truth: past these the run says nothing about 400 phones on their own networks. */
export const DRIVER = Object.freeze({
  lagMs: 100,
  /** Requests that never got an answer: a few are any line's; past this share the line was the limit. */
  unansweredShare: 0.002,
});

/** Why the run proves nothing either way, or an empty list. */
export function doubts(n: Numbers): string[] {
  const list: string[] = [];
  if (n.failures.cloudflare > 0) list.push(`Cloudflare's edge refused ${String(n.failures.cloudflare)} requests from this one address (a challenge or a rate limit real phones, each on its own, wouldn't meet)`);
  if (n.failures.network > n.requests * DRIVER.unansweredShare) list.push(`${String(n.failures.network)} of ${String(n.requests)} requests never got an answer on this machine's line`);
  if (n.driverLagMs > DRIVER.lagMs) list.push(`this machine fell behind (event loop p99 ${ms(n.driverLagMs)}, at most ${ms(DRIVER.lagMs)}): the latencies are its own`);
  return list;
}

export type Verdict = 'PASS' | 'FAIL' | 'INCONCLUSIVE';

export function verdict(n: Numbers): Verdict {
  if (doubts(n).length > 0) return 'INCONCLUSIVE';
  return checks(n).every((c) => c.ok) ? 'PASS' : 'FAIL';
}
