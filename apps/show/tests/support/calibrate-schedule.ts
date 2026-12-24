// The Schedule's calibration: how much longer the engine lands its songs than their nominal slots, measured on whole
// simulated nights of this year's repertoire (its pools, about 200 normal and 150 especial cards, the edition's plan).
// Run it after any change to the Pace's timing, the phrase alignment or the pools, and copy its numbers into
// engine/src/config.ts: SCHEDULE_GAPS (by hand and in «Auto») and NIGHT.alignRatio.
//
//   node apps/show/tests/support/calibrate-schedule.ts [--nights 5] [--jobs 4] [--only 14|auto|steered]
//
// Each value is the landing gaps over the slots the Schedule counts for them, over every gap of its kind but the Line's
// (its stop is SCHEDULE.lineCheckSec). `auto` bends with its own row (the round's Drift nudge aims at the length it
// gives), so run it again after changing that row: it settles in two or three passes.
import { execFile } from 'node:child_process';
import { parseArgs, promisify } from 'node:util';
import { firstPlaySec, type JournalEntry } from '@quina/protocol';
import { PACE, SCHEDULE_GAPS, NIGHT, type GapRow } from '../../engine/src/config.ts';
import { autoPaceSec } from '../../engine/src/plan/pace.ts';
import { AS_ALLOWED, runNight } from './night-run.ts';
import { CARDS_2026, plan2026, setup2026 } from './repertoire-2026.ts';

interface Job {
  /** The Pace by hand, or null: «Auto». */
  pace: number | null;
  cards: boolean;
  seed: number;
  /** Aimed at the plan's end, this many minutes late: Auto's steer instead of the round's own nudge (NIGHT.alignRatio). */
  lateMin?: number;
}
/** Real and nominal seconds. */
type Sum = [real: number, nominal: number];
interface Measured {
  repeat: Sum;
  firstPlay: Sum;
  standing: Sum;
  /** Against the slots the engine aimed at (the journal's slotSec), in Auto's own rounds and in all. */
  aligned: Sum;
}

function measure(job: Job, journal: readonly JournalEntry[]): Measured {
  const out: Measured = { repeat: [0, 0], firstPlay: [0, 0], standing: [0, 0], aligned: [0, 0] };
  const played = new Set<number>();
  let round: { kind: 'normal' | 'special' | 'desgraciat'; songs: number[] } | null = null;
  let last: { atMs: number; songId: number } | null = null;
  let stopped = false;
  for (const e of journal) {
    if (e.kind === 'round.started') {
      for (const id of round?.songs ?? []) played.add(id);
      round = { kind: e.roundKind, songs: [] };
      last = null;
    } else if (e.kind.startsWith('claim') || e.kind === 'line.confirmed') stopped = true;
    else if (e.kind === 'song.landed' && round) {
      if (last && !stopped) {
        const real = (e.atMs - last.atMs) / 1000;
        const pace = job.pace ?? autoPaceSec(round.kind);
        const first = !played.has(last.songId);
        const add = (sum: Sum, nominal: number) => { sum[0] += real; sum[1] += nominal; };
        add(round.kind === 'desgraciat' ? out.standing : first ? out.firstPlay : out.repeat, first ? firstPlaySec(pace) : pace);
        if (typeof e.slotSec === 'number') add(out.aligned, e.slotSec);
      }
      last = { atMs: e.atMs, songId: e.songId };
      round.songs.push(e.songId);
      stopped = false;
    }
  }
  return out;
}

function runJob(job: Job): Measured {
  const byHand = job.pace == null ? {} : { settings: { pace: job.pace, paceLocked: true } };
  const h = setup2026({ seed: job.seed, cardsInPlay: job.cards ? CARDS_2026 : '', ...byHand });
  const plan = plan2026(job.lateMin == null ? null : h.env.nowMs() - job.lateMin * 60_000);
  h.show.setPlan(plan);
  return measure(job, runNight(h, plan, AS_ALLOWED).journal);
}

const { values } = parseArgs({ options: { nights: { type: 'string', default: '5' }, jobs: { type: 'string', default: '4' }, only: { type: 'string' }, job: { type: 'string' } } });
if (values.job) {
  console.log(JSON.stringify(runJob(JSON.parse(values.job) as Job)));
} else {
  const seeds = Array.from({ length: Number(values.nights) }, (_, i) => i + 1);
  const run = promisify(execFile);
  /** Several nights' measures, run `--jobs` at a time in their own processes. */
  const queue: (() => Promise<void>)[] = [];
  const nights = (job: Omit<Job, 'seed'>): Promise<Measured>[] => seeds.map((seed) => new Promise((resolve, reject) => {
    queue.push(() => run(process.execPath, [import.meta.filename, '--job', JSON.stringify({ ...job, seed })], { maxBuffer: 1 << 26 }).then((r) => resolve(JSON.parse(r.stdout) as Measured), reject));
  }));
  const total = async (all: Promise<Measured>[]) => {
    const list = await Promise.all(all);
    const ratio = (key: keyof Measured) => {
      const [real, nominal] = list.reduce<Sum>((sum, m) => [sum[0] + m[key][0], sum[1] + m[key][1]], [0, 0]);
      return Math.round((1000 * real) / nominal) / 1000;
    };
    return { repeat: ratio('repeat'), firstPlay: ratio('firstPlay'), standing: ratio('standing'), aligned: ratio('aligned') };
  };
  const wanted = (what: string) => values.only == null || values.only === what;
  const rows = [...SCHEDULE_GAPS.byHand.map((r) => r.pace), null].filter((pace) => wanted(pace == null ? 'auto' : String(pace))).flatMap((pace) => [true, false].map((cards) => {
    const now = pace == null ? SCHEDULE_GAPS.auto : SCHEDULE_GAPS.byHand.find((r) => r.pace === pace)!;
    return { pace, cards, now: cards ? now.cards : now.none, total: total(nights({ pace, cards })) };
  }));
  const steered = (wanted('steered') ? [0, 60] : []).map((lateMin) => ({ lateMin, total: total(nights({ pace: null, cards: true, lateMin })) }));
  const worker = async () => { for (let next = queue.shift(); next; next = queue.shift()) await next(); };
  const all = Promise.all(Array.from({ length: Number(values.jobs) }, worker));
  const text = (r: GapRow) => `repeat ${r.repeat.toFixed(3)} · first play ${r.firstPlay.toFixed(3)} · Desgraciat ${r.standing.toFixed(3)}`;
  for (const r of rows) {
    const m = await r.total;
    console.log(`${r.pace == null ? 'Auto' : `${r.pace} s`}, ${r.cards ? 'cards' : 'no cards'}: ${text(m)}   (config: ${text(r.now)})`);
  }
  for (const r of steered) console.log(`Auto towards the plan's end, ${r.lateMin} min late: the gaps ×${(await r.total).aligned.toFixed(3)} their aimed slots   (NIGHT.alignRatio ${NIGHT.alignRatio}, the least Pace ×${PACE.nudgeLimits[0]})`);
  await all;
}
