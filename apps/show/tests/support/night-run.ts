// A whole night on the harness (support/harness.ts), the presenters' moments scripted: each round's intro, its Line and
// Bingo (or last card standing) claimed as they land and won from a Review, their Checks and Celebrations, the Breaks.
// The night's forecast and Auto's steer (plan/night.ts) run as on the night: tests/night.test.ts. A night is about 10 s.
import assert from 'node:assert/strict';
import { checkGamePlan, type GamePlan, type JournalEntry, type NightSchedule, type RoundKind } from '@quina/protocol';
import { FLOW, PACE, SCHEDULE } from '../../engine/src/config.ts';
import { firstWinAt } from '../../engine/src/game/cards.ts';
import type { Harness } from './harness.ts';

/** 2026's night (D192; its lengths D672: 10:00 pm, 2-minute Breaks): Quina 1–5, the Desgraciat, a 10-minute Descans with the Throw, Quina 6–10, the Especial. */
export const KINDS_2026: RoundKind[] = ['normal', 'normal', 'normal', 'normal', 'normal', 'desgraciat', 'normal', 'normal', 'normal', 'normal', 'normal', 'special'];

export function nightPlan2026(startAtMs: number, kinds: RoundKind[] = KINDS_2026): GamePlan {
  const checked = checkGamePlan({
    v: 3, edition: '26', title: 'Q', prizeReveal: 'perRound', sponsors: [],
    rounds: kinds.map((kind, i) => ({ number: i + 1, kind, line: [], bingo: [] })),
    schedule: { startAtMs, roundMinutes: 17.5, intervalMinutes: 2, ...(kinds.length > 6 ? { throws: [{ afterRound: 6, minutes: 10 }] } : {}) },
    cheatSheet: { claimRules: [], specialRoundRules: [] },
  });
  assert.ok(checked.ok, checked.ok ? '' : checked.errors.join('; '));
  return checked.plan;
}

/** What the presenters take, in s, by round (1-based) and kind; the defaults are about the config's allowances. */
export interface NightScript {
  /** From the round's intro to its Shuffle (the night's first, the welcome: 5 minutes by default, SCHEDULE.welcomeSec). */
  introSec?: (round: number, kind: RoundKind) => number;
  lineCheckSec?: (round: number) => number;
  lineCelebrationSec?: (round: number) => number;
  checkSec?: (round: number, kind: RoundKind) => number;
  celebrationSec?: (round: number, kind: RoundKind) => number;
  /** The Break's real length given its countdown (the presenters start the next intro then). */
  breakSec?: (afterRound: number, countdownSec: number) => number;
  /** Before the night's first intro, at the doors. */
  doorsSec?: number;
  /** How long the presenters stop over a song (Aguanta, Parlem, Pausa) after its landing, before «Següent»; 0: they don't. */
  stopSec?: (round: number, position: number) => number;
}

/** A landing's Spin, about: what a press takes to land. */
const SPIN_SEC = 7;
/**
 * A night that takes exactly what the forecast allows (config.ts SCHEDULE): each round's intro to its first landing, the
 * Line's stop on top of its song's slot, the Check and the Celebration, and the Breaks as their countdowns say. `runNight`'s
 * own defaults are quicker, by about a minute a round.
 */
export const AS_ALLOWED = {
  introSec: (round: number) => (round === 1 ? SCHEDULE.welcomeSec : SCHEDULE.introSec) - FLOW.shuffleSec - SPIN_SEC,
  lineCheckSec: () => 0.6 * (SCHEDULE.lineCheckSec + PACE.defaultSec - SPIN_SEC),
  lineCelebrationSec: () => 0.4 * (SCHEDULE.lineCheckSec + PACE.defaultSec - SPIN_SEC),
  checkSec: () => SCHEDULE.bingoCheckSec - SCHEDULE.celebrationSec,
  celebrationSec: () => SCHEDULE.celebrationSec,
} satisfies NightScript;

export interface NightSample {
  atMs: number;
  round: number;
  scene: string;
  night: NightSchedule;
  /** The console's flag: the round's expected end. */
  roundEndMs: number;
  paceFactor: number;
}

export interface NightRun {
  endMs: number;
  samples: NightSample[];
  /** Each round: its kind, its first landing, its win, its songs' mean gap (s) and the steer's factor at its songs. */
  rounds: { number: number; kind: RoundKind; introMs: number; firstMs: number; winMs: number; meanGapSec: number; songs: number; nudges: number[] }[];
  /** Each Break: its countdown (s) and whether Auto chose it. */
  breaks: { afterRound: number; countdownSec: number; byAuto: boolean }[];
  journal: JournalEntry[];
}

const DT = 0.025;

/** The whole night from the doors (the harness `shuffled: false`, its plan set, cards in play), Auto as configured. */
export function runNight(h: Harness, plan: GamePlan, script: NightScript = {}, { sampleEverySec = 60, stopAfter = Infinity }: { sampleEverySec?: number; stopAfter?: number } = {}): NightRun {
  const kinds = plan.rounds.map((r) => r.kind);
  const samples: NightSample[] = [];
  const journal: JournalEntry[] = [];
  /** The journal kept, the rest of the log let go (a night's ticks are many). */
  const drain = () => {
    for (const e of h.log) if (e.type === 'journal') journal.push(e.entry);
    h.log.length = 0;
  };
  let nextSample = 0;
  const sample = () => {
    const s = h.show.snapshot();
    if (s.schedule.night) samples.push({ atMs: h.env.nowMs(), round: h.show.round.number, scene: h.show.scene, night: s.schedule.night, roundEndMs: s.schedule.roundEndMs, paceFactor: h.show.nudge });
  };
  /** The clock on, ticking the show, until `done` (or `sec` have passed), sampling the forecast every minute. */
  const run = (done: () => boolean, sec = 4 * 3600) => {
    const end = h.clock.t + sec;
    while (!done() && h.clock.t < end - 1e-9) {
      h.clock.t = Math.min(end, h.clock.t + DT);
      h.log.push(...h.show.tick());
      if (h.clock.t >= nextSample) {
        sample();
        nextSample = h.clock.t + sampleEverySec;
      }
    }
    drain();
  };
  const wait = (sec: number) => run(() => false, sec);
  /** A Claim on a card in play, as it lands; then, after its Check, won from a Review (D121, whatever the card says). */
  const claim = (kind: 'line' | 'bingo' | 'standing') => {
    const cardId = h.show.phaseModel.valid[0]?.id ?? 1;
    h.send('claim', kind === 'standing' ? { cardId } : { cardId, kind });
    return h.show.claims.at(-1)?.claimId ?? '';
  };
  const win = (claimId: string, kind: string) => {
    h.send('checkReview', { claimId });
    h.send('reviewEnd', { claimId, outcome: 'win' });
    assert.equal(h.show.scene, 'celebration', `round ${h.show.round.number}: ${kind} celebrated`);
  };
  const out: NightRun = { endMs: 0, samples, rounds: [], breaks: [], journal };
  h.send('unlock');
  wait(script.doorsSec ?? 0);
  for (const [i, kind] of kinds.entries()) {
    const number = i + 1;
    const introMs = h.env.nowMs();
    h.send('roundIntro', { number, kind });
    wait(script.introSec?.(number, kind) ?? (number === 1 ? 300 : 20));
    h.send('newRound', { number, kind });
    run(() => h.show.scene === 'play', FLOW.shuffleSec + 5);
    h.send('next');
    run(() => h.show.position === 0);
    const firstMs = h.env.nowMs();
    const nudges: number[] = [];
    const valid = h.show.phaseModel.valid;
    const lineAt = kind === 'desgraciat' ? null : firstWinAt(valid, h.show.queue, 'line')?.index ?? null;
    const endAt = (h.show.expectedSongs ?? (kind === 'desgraciat' ? SCHEDULE.desgraciatAtSong : SCHEDULE.bingoAtSong)) - 1;
    const landedAt: number[] = [h.env.nowMs()];
    const follow = (target: number) => {
      let stopped: { on: number | null; off: number } | null = null;
      run(() => {
        if (h.show.landings.length && h.show.landings.at(-1)!.position === h.show.position && landedAt.length <= h.show.position) {
          landedAt.push(h.env.nowMs());
          nudges.push(h.show.nudge);
          const stop = h.show.position < target ? (script.stopSec?.(number, h.show.position) ?? 0) : 0;
          if (stop > 0) stopped = { on: h.clock.t + 3, off: h.clock.t + 3 + stop };
        }
        if (stopped?.on != null && h.clock.t >= stopped.on) {
          stopped.on = null;
          h.send('hold', { on: true });
        } else if (stopped && stopped.on === null && h.clock.t >= stopped.off) {
          stopped = null;
          h.send('next');
        }
        return h.show.position >= target && h.show.status === 'playing';
      });
    };
    if (lineAt != null && lineAt < endAt) {
      follow(lineAt);
      const claimId = claim('line');
      wait(script.lineCheckSec?.(number) ?? 40);
      win(claimId, 'line');
      wait(script.lineCelebrationSec?.(number) ?? 30);
      h.send('next');
    }
    follow(endAt);
    const kindWon = kind === 'desgraciat' ? 'standing' : 'bingo';
    const claimId = claim(kindWon);
    wait(script.checkSec?.(number, kind) ?? 85);
    win(claimId, kindWon);
    const winMs = h.env.nowMs();
    const gaps = landedAt.slice(1).map((t, k) => (t - landedAt[k]!) / 1000);
    out.rounds.push({ number, kind, introMs, firstMs, winMs, meanGapSec: gaps.reduce((a, b) => a + b, 0) / Math.max(1, gaps.length), songs: h.show.position + 1, nudges });
    wait(script.celebrationSec?.(number, kind) ?? 55);
    if (number === kinds.length) {
      h.send('endGame');
      break;
    }
    const sent = h.send('interval');
    const iv = h.show.interval;
    assert.ok(iv, `round ${number}: no Break (${h.show.scene} ${JSON.stringify(h.show.celebration)} ${JSON.stringify(h.show.claims.map((c) => [c.kind, c.status]))}, ${JSON.stringify(sent.filter((e) => e.type === 'emit' && e.message.type === 'command.rejected').map((e) => e.type === 'emit' && e.message))})`);
    const countdownSec = (iv.guideEndMs - iv.sinceMs) / 1000;
    drain();
    const journaled = journal.some((e) => e.kind === 'interval.end' && e.round === number && e.by === 'auto');
    out.breaks.push({ afterRound: number, countdownSec, byAuto: journaled });
    if (number >= stopAfter) break;
    wait(script.breakSec?.(number, countdownSec) ?? countdownSec);
  }
  sample();
  drain();
  out.endMs = h.env.nowMs();
  return out;
}
