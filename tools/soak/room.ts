// The rest of the tent on the run's own cloud: a room of protocol phones (the load test's, which behave as the player app
// does towards the cloud) that arrive through the doors' hour, get looked at and put away all night, lose their signal
// now and then, and at the end must all hold exactly the cloud's state; an online console and an online projector.
import { HttpLog } from '../../apps/cloud/loadtest/net.ts';
import { Phone, RoomLog } from '../../apps/cloud/loadtest/phone.ts';
import { Screen } from '../../apps/cloud/loadtest/screens.ts';
import type { SoakLog } from './log.ts';
import type { Remote } from './remote.ts';

const percentile = (values: readonly number[], p: number): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return Math.round(sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] as number);
};

export class Room {
  readonly phones: Phone[];
  readonly screens: Screen[];
  readonly room = new RoomLog();
  readonly http = new HttpLog();
  private readonly log: SoakLog;
  private readonly timers: NodeJS.Timeout[] = [];
  private failuresSeen = 0;

  constructor(o: { origin: string; headers: Record<string, string>; phones: number; arriveMs: number; log: SoakLog; remote: Remote }) {
    this.log = o.log;
    const cards = Array.from({ length: 798 }, (_, i) => (i < 450 ? i + 1 : i + 50));
    const run = Date.now().toString(36);
    this.phones = Array.from({ length: o.phones }, (_, i) => new Phone({ origin: o.origin, cards: Array.from({ length: 2 + (i % 3) }, (_, k) => cards[((i * 4 + k) * 7) % cards.length] as number), room: this.room, http: this.http, run, full: i % 30 === 0, jxl: i % 10 !== 9 }));
    this.screens = [new Screen('console', 'Tecnic-online', o.origin, o.headers, this.http), new Screen('projector', 'screen-2', o.origin, {}, this.http)];
    for (const screen of this.screens) screen.start();
    for (const [i, phone] of this.phones.entries()) this.timers.push(setTimeout(() => void phone.open().catch((e: unknown) => this.log.finding('warn', 'a phone could not open the page', { error: String(e) })), (i / o.phones) * o.arriveMs));
    // Each phone is looked at about every three minutes, and is dark in between for a while; some browsers drop the page.
    this.timers.push(setInterval(() => {
      const phone = this.phones[Math.floor(Math.random() * this.phones.length)];
      if (!phone?.online) return;
      const r = Math.random();
      if (r < 0.12) void phone.reload().catch(() => {});
      else if (r < 0.2) phone.drop(Math.random() < 0.5);
      else void phone.glance(3_000 + Math.random() * 90_000);
    }, 180_000 / o.phones));
    // Landings and Spins, so each phone's delay is measured from the show's own moment.
    o.remote.listeners.push((e) => {
      if (e.type === 'transition.landed') this.room.sent(`land ${String(o.remote.state?.round.number)}:${String(e.position)}`);
      else if (e.type === 'transition.scheduled' && typeof e.spinSeed === 'number') this.room.sent(`spin ${String(e.spinSeed)}`);
    });
    this.timers.push(setInterval(() => this.sample(), 60_000));
  }

  private sample(): void {
    const land = this.room.latencies('land');
    this.log.write('room', {
      at: this.log.at(), online: this.phones.filter((p) => p.online).length, landP50: percentile(land, 50), landP95: percentile(land, 95), landP99: percentile(land, 99), connects: this.room.connects,
      resyncs: this.room.resyncs, dropped: Object.fromEntries(this.room.dropped), failures: this.http.failures.length + this.room.connectFailures.length, feedMB: Math.round(this.room.feedBytes / 1e6),
      screens: this.screens.map((s) => ({ id: s.clientId, messages: s.messages, drops: s.drops })), pongP95: percentile(this.screens.flatMap((s) => s.pongMs), 95),
    });
    // A night of songs is a big map: the measured ones go, the totals stay in the file.
    if (this.room.sentAtMs.size > 120) for (const key of [...this.room.sentAtMs.keys()].slice(0, -60)) {
      this.room.sentAtMs.delete(key);
      this.room.heardMs.delete(key);
    }
    if (this.room.resyncs > 0) this.log.finding('warn', 'a phone found a gap in the feed', { total: this.room.resyncs });
    const failures = [...this.http.failures, ...this.room.connectFailures];
    for (const f of failures.slice(this.failuresSeen)) this.log.finding(f.source === 'ours' ? 'bug' : 'info', `a phone's request failed (${f.source} ${String(f.status)})`, { detail: f.detail });
    this.failuresSeen = failures.length;
  }

  /** Every phone against the cloud's own public state, once nothing moves. */
  matching(expected: string): { same: number; online: number; of: number } {
    return { same: this.phones.filter((p) => JSON.stringify(p.view?.state) === expected).length, online: this.phones.filter((p) => p.online).length, of: this.phones.length };
  }

  quiet(): void {
    for (const timer of this.timers) clearInterval(timer);
  }

  stop(): void {
    this.quiet();
    for (const phone of this.phones) phone.stop();
    for (const screen of this.screens) screen.stop();
  }
}
