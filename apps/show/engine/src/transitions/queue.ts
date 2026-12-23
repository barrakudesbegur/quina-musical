// The transitions waiting to be heard, so T and R sound at once: a few rendered ones into the hook in hand, each from
// another song; the last one heard, rendered again when that hook changes; and one into the next song's hook. Which to
// render next, and what a change makes useless, is all here, apart from the rendering (lab.ts) and the page.
import type { PhaseName } from '@quina/protocol';
import type { PlanSummary } from '../plan/planner.ts';
import type { RecipeId } from '../plan/recipes.ts';
import type { Draw } from './trial.ts';

/** The hook a transition lands on, as far as its sound goes. */
export interface Goal {
  songId: number;
  sec: number;
  leadInSec: number;
  avoid: readonly string[];
}

/** What the queue reads of a rendered transition. */
export interface Rendered {
  plan: { recipe: RecipeId };
  summary: PlanSummary;
}

/** From which song, and which draw. */
export interface Source extends Draw {
  aId: number;
}

export interface Entry<T extends Rendered> {
  goal: Goal;
  source: Source;
  take: T;
}

export interface QueueOptions<T extends Rendered> {
  /** `quick`: someone is waiting, or nothing is ready yet: without what takes seconds. */
  render: (goal: Goal, source: Source, options: { quick: boolean }) => Promise<T>;
  /** The songs that may play before this one. */
  songsBefore: (songId: number) => readonly number[];
  /** A transition someone waited for is ready. */
  play: (entry: Entry<T>) => void;
  changed: () => void;
  random?: () => number;
  /** How long an edit rests before anything is rendered for it. */
  settleMs?: number;
}

export const QUEUE_SIZE = 3;
/** A night's Phases in the proportions a song is likely to meet them. */
export const PHASE_MIX: readonly PhaseName[] = ['mid', 'late', 'early', 'mid', 'final', 'early', 'mid', 'late'];
/** The transitions the show remembers, so the next is another kind (plan/variety.ts). */
const REMEMBERED = 4;
/** Songs drawn lately that don't come back yet. */
const RESTING = 12;
/** Renders failing one after the other: stop and say so. */
const MAX_FAILURES = 3;

export const sameLanding = (a: Goal, b: Goal): boolean => a.songId === b.songId && a.sec === b.sec && a.leadInSec === b.leadInSec;

type Job = { kind: 'again' | 'queue' | 'ahead'; goal: Goal; source: Source };

export class TransitionQueue<T extends Rendered> {
  ready: readonly Entry<T>[] = [];
  /** The last one heard. */
  heard: Entry<T> | null = null;
  /** That one into the hook as it is now, once it's ready. */
  fresh: Entry<T> | null = null;
  /** What was asked for before it was ready. */
  waiting: 'next' | 'again' | null = null;
  /** Why nothing gets ready, when nothing does. */
  problem: string | null = null;
  private goal: Goal | null = null;
  private aheadGoal: Goal | null = null;
  private ahead: Entry<T> | null = null;
  /** Draws whose render a change to the hook made useless: drawn again first, as their songs are already in memory. */
  private redraw: Source[] = [];
  private drawn = 0;
  private recent: number[] = [];
  private failures = 0;
  private running = false;
  private settle: ReturnType<typeof setTimeout> | undefined;
  private readonly o: QueueOptions<T>;
  private readonly random: () => number;

  constructor(o: QueueOptions<T>) {
    this.o = o;
    this.random = o.random ?? Math.random;
  }

  /** The hook the transitions land on, whenever it may have changed; null while there's none. */
  aim(goal: Goal | null): void {
    const before = this.goal;
    if (goal && before && sameLanding(goal, before) && goal.avoid.join() === before.avoid.join()) return;
    this.goal = goal;
    this.failures = 0;
    this.problem = null;
    const sameSong = goal != null && before?.songId === goal.songId;
    if (!sameSong) {
      this.waiting = null;
      this.heard = null;
      this.fresh = null;
      this.redraw = [];
      this.ready = this.ahead && goal && sameLanding(this.ahead.goal, goal) ? [this.ahead] : [];
      this.ahead = null;
    } else {
      const useful = (e: Entry<T>): boolean => sameLanding(e.goal, goal) && !goal.avoid.includes(e.take.plan.recipe);
      if (!before || !sameLanding(before, goal)) this.redraw = [...this.ready.filter((e) => !useful(e)).map((e) => e.source), ...this.redraw].slice(0, QUEUE_SIZE);
      this.ready = this.ready.filter(useful);
      if (this.fresh && !sameLanding(this.fresh.goal, goal)) this.fresh = null;
    }
    this.o.changed();
    clearTimeout(this.settle);
    if (sameSong && !this.waiting) this.settle = setTimeout(() => void this.run(), this.o.settleMs ?? 300);
    else void this.run();
  }

  /** The next song's hook: one transition gets ready for it once this song has its own. */
  lookAhead(goal: Goal | null): void {
    this.aheadGoal = goal;
    if (this.ahead && !(goal && sameLanding(this.ahead.goal, goal))) this.ahead = null;
    void this.run();
  }

  /** T: another transition, or null while the first gets ready (it then plays by itself). */
  next(): Entry<T> | null {
    const [entry, ...rest] = this.ready;
    if (!entry) return this.wait('next');
    this.ready = rest;
    return this.hear(entry);
  }

  /** R: the last one heard, into the hook as it is now. */
  again(): Entry<T> | null {
    const { heard, goal } = this;
    if (!heard || !goal) return this.next();
    if (sameLanding(heard.goal, goal)) return this.hear(heard);
    return this.fresh ? this.hear(this.fresh) : this.wait('again');
  }

  /** Whether R plays something else than the last time. */
  get heardIsOld(): boolean {
    return this.heard != null && this.goal != null && !sameLanding(this.heard.goal, this.goal);
  }

  stopWaiting(): void {
    if (!this.waiting) return;
    this.waiting = null;
    this.o.changed();
  }

  /** The songs before this one that are still of use. */
  songsInUse(): number[] {
    return [...this.ready, ...(this.heard ? [this.heard] : []), ...(this.ahead ? [this.ahead] : [])].map((e) => e.source.aId).concat(this.redraw.map((s) => s.aId));
  }

  private wait(what: 'next' | 'again'): null {
    this.waiting = what;
    this.failures = 0;
    this.problem = null;
    this.o.changed();
    clearTimeout(this.settle);
    void this.run();
    return null;
  }

  private hear(entry: Entry<T>): Entry<T> {
    this.heard = entry;
    this.fresh = null;
    this.waiting = null;
    this.o.changed();
    void this.run();
    return entry;
  }

  /** What to render now: what someone waits for, then the last one heard as it sounds now, then the queue. */
  private job(): Job | null {
    const { goal, heard } = this;
    if (!goal || this.failures >= MAX_FAILURES) return null;
    const again: Job | null = heard && this.heardIsOld && !this.fresh
      ? { kind: 'again', goal, source: { ...heard.source, type: heard.take.plan.recipe } } : null;
    if (again && this.waiting !== 'next') return again;
    if (this.ready.length < QUEUE_SIZE) return { kind: 'queue', goal, source: this.redraw.shift() ?? this.draw(goal) };
    if (again) return again;
    if (this.aheadGoal && !this.ahead && this.aheadGoal.songId !== goal.songId) return { kind: 'ahead', goal: this.aheadGoal, source: this.draw(this.aheadGoal) };
    return null;
  }

  private draw(goal: Goal): Source {
    const songs = this.o.songsBefore(goal.songId).filter((id) => id !== this.goal?.songId && id !== this.aheadGoal?.songId);
    const rested = songs.filter((id) => !this.recent.includes(id));
    const from = rested.length ? rested : songs;
    if (!from.length) throw new Error('no other song has a hook to come from');
    const aId = from[Math.floor(this.random() * from.length)];
    this.recent = [...this.recent, aId].slice(-RESTING);
    const history = [this.heard, ...this.ready].filter((e) => e != null).map((e) => e.take.summary).slice(-REMEMBERED);
    return { aId, phase: PHASE_MIX[this.drawn++ % PHASE_MIX.length], seed: Math.floor(this.random() * 2 ** 32), type: null, history };
  }

  /** One render at a time, until there's nothing left to get ready. */
  private async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (;;) {
        const job = this.job();
        if (!job) break;
        const quick = this.waiting != null || (job.kind === 'queue' && !this.ready.length);
        try {
          const take = await this.o.render(job.goal, job.source, { quick });
          this.failures = 0;
          this.keep(job, { goal: job.goal, source: job.source, take });
        } catch (error) {
          console.warn('transition', job.source, error);
          if (++this.failures >= MAX_FAILURES) this.fail(error);
        }
      }
    } catch (error) {
      this.fail(error);
    } finally {
      this.running = false;
    }
  }

  private fail(error: unknown): void {
    this.problem = error instanceof Error ? error.message : String(error);
    this.waiting = null;
    this.o.changed();
  }

  /** A render came back: kept if the hook is still the one it lands on. */
  private keep(job: Job, entry: Entry<T>): void {
    const { goal } = this;
    const useful = goal != null && sameLanding(entry.goal, goal);
    if (job.kind === 'ahead' && !useful) {
      if (this.aheadGoal && sameLanding(entry.goal, this.aheadGoal)) this.ahead = entry;
      return;
    }
    if (!useful) {
      if (job.kind === 'queue' && goal?.songId === entry.goal.songId) this.redraw.push(job.source);
      return;
    }
    // Its type was turned down while it rendered. (Turned down before, it's here because this pair can play nothing else.)
    const { recipe } = entry.take.plan;
    if (job.kind !== 'again' && goal.avoid.includes(recipe) && !entry.goal.avoid.includes(recipe)) return;
    if (job.kind === 'again') this.fresh = entry;
    else this.ready = [...this.ready, entry];
    if (this.waiting === 'again' && this.fresh) this.o.play(this.hear(this.fresh));
    else if (this.waiting === 'next' && this.ready.length) {
      const next = this.next();
      if (next) this.o.play(next);
    } else this.o.changed();
  }
}
