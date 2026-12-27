// Track Auto's forecasts, Pace and Break countdowns at each landing and scene change.
// report.ts sets each forecast beside what really happened.
import type { SchedulePlan, ShowState } from '@quina/protocol';
import { NIGHT } from '../../apps/show/engine/src/config.ts';
import type { SoakLog } from './log.ts';
import type { Remote } from './remote.ts';

const DEADBAND_MS = 120_000;

export class Schedule {
  private readonly remote: Remote;
  private readonly log: SoakLog;
  private readonly plan: SchedulePlan;
  private last = '';
  private wrongWay = 0;

  constructor(remote: Remote, log: SoakLog, plan: SchedulePlan) {
    this.remote = remote;
    this.log = log;
    this.plan = plan;
  }

  start(): void {
    this.remote.listeners.push((e) => {
      if (e.type === 'state') this.look(e as unknown as ShowState);
    });
  }

  private look(s: ShowState): void {
    const key = `${s.scene}:${String(s.intro?.round ?? s.round.number)}:${String(s.queue.position)}`;
    if (key === this.last) return;
    this.last = key;
    const night = s.schedule.night;
    const now = Date.now();
    const breakSec = s.interval ? Math.round((s.interval.guideEndMs - s.interval.sinceMs) / 1000) : null;
    this.log.write('schedule', {
      scene: s.scene, round: s.intro?.round ?? s.round.number, kind: s.intro?.kind ?? s.round.kind, position: s.queue.position, targetEndMs: night?.targetEndMs, steeredEndMs: night?.steeredEndMs, phonesEndMs: night?.public.endMs,
      phonesRounds: night?.public.rounds, steer: night?.steer, paceSec: s.pace.sec, paceAuto: s.pace.auto, nudge: s.pace.nudge, slotSec: s.pace.slotSec, roundEndMs: s.schedule.roundEndMs, breakSec, steered: s.interval?.steered, learned: night?.learned,
    });
    if (!night || s.scene === 'after') return;
    if (breakSec !== null && s.interval?.steered) {
      // The plan puts a Throw in a particular Break, regardless of the previous round's kind.
      const afterRound = s.round.number;
      const plannedThrow = this.plan.throws?.find((t) => t.afterRound === afterRound);
      const plannedSec = (plannedThrow?.minutes ?? this.plan.intervalMinutes) * 60;
      const minSec = Math.min(plannedSec, plannedThrow ? NIGHT.throwMinSec : NIGHT.breakLimitsSec[0]);
      const maxSec = plannedThrow ? plannedSec : Math.max(plannedSec, NIGHT.breakLimitsSec[1]);
      if (breakSec < minSec || breakSec > maxSec) this.log.finding('bug', 'Auto set a Break outside its allowed range', { afterRound, breakSec, minSec, maxSec });
    }
    if (night.public.endMs < now - 60_000) this.log.finding('bug', "the phones' Horari ends the night in the past", { minutes: Math.round((now - night.public.endMs) / 60_000) });
    for (const r of night.public.rounds) if (r.startMs < now - 90_000) this.log.finding('warn', "the phones' Horari has a coming round in the past", { round: r.number, minutes: Math.round((now - r.startMs) / 60_000), scene: s.scene });
    if (s.pace.auto && night.steer && s.scene === 'play') {
      // With the end still off the target, Auto must be pulling towards it.
      const lateMs = night.steeredEndMs - night.targetEndMs;
      const wrong = (lateMs > DEADBAND_MS && night.steer.paceFactor > 1.01) || (lateMs < -DEADBAND_MS && night.steer.paceFactor < 0.99);
      this.wrongWay = wrong ? this.wrongWay + 1 : 0;
      if (this.wrongWay === 12) this.log.finding('bug', 'Auto has pulled the wrong way for 12 songs', { lateMin: Math.round(lateMs / 6_000) / 10, paceFactor: night.steer.paceFactor });
    }
  }
}
