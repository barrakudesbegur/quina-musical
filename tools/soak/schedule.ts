// Does Auto keep the night on time? Every landing and every change of scene, what it forecasts and what it does about it
// (D638: the Pace of the normal rounds' early and mid songs, ×0.8 to ×1.2, and the normal Breaks' countdowns, 1 to 5 min;
// D639: never the Desgraciat nor the Especial). report.ts sets each forecast beside what really happened.
import type { ShowState } from '@quina/protocol';
import type { SoakLog } from './log.ts';
import type { Remote } from './remote.ts';

const DEADBAND_MS = 120_000;

export class Schedule {
  private readonly remote: Remote;
  private readonly log: SoakLog;
  private last = '';
  private wrongWay = 0;

  constructor(remote: Remote, log: SoakLog) {
    this.remote = remote;
    this.log = log;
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
    const plannedBreak = s.interval ? Math.round((s.interval.guideEndMs - s.interval.sinceMs) / 1000) : null;
    this.log.write('schedule', {
      scene: s.scene, round: s.intro?.round ?? s.round.number, kind: s.intro?.kind ?? s.round.kind, position: s.queue.position, targetEndMs: night?.targetEndMs, steeredEndMs: night?.steeredEndMs, phonesEndMs: night?.public.endMs,
      phonesRounds: night?.public.rounds, steer: night?.steer, paceSec: s.pace.sec, paceAuto: s.pace.auto, nudge: s.pace.nudge, slotSec: s.pace.slotSec, roundEndMs: s.schedule.roundEndMs, breakSec: plannedBreak, steered: s.interval?.steered, learned: night?.learned,
    });
    if (!night || s.scene === 'after') return;
    if (plannedBreak !== null && s.interval?.steered && (plannedBreak < 60 || plannedBreak > 300)) this.log.finding('bug', "Auto set a Break outside its 1 to 5 minutes", { plannedBreak });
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
