// The Game plan's versions (whats-left 7.1). Pure, so it is tested on its own (test/node/plan-versions.test.ts).
// - A plan's version is its `savedAtMs`: the cloud's clock when it was saved, never lower than the one before (0 for
//   a plan stored before it was kept). A save names the version it was based on in the `x-quina-plan-base` header
//   (`none`: there was no plan), and the GameRoom refuses it when its plan is no longer that version, so a page that
//   never loaded the plan, or loaded an older one, can't replace it. Admin (packages/ui/data/cloud-plan.ts) and the
//   relay (apps/show/relay/plan.ts) spell the header the same.
// - The plans a save replaced are kept, to restore a bad save (Admin's «Historial»), thinned by age (D631,
//   keepsReplaced and thinnedHistory below, numbers in CLOUD.planHistory): one editing burst is one row, and the
//   history still reaches back weeks although Admin saves 600 ms after every edit.

/** The request header that names a save's base version. */
export const PLAN_BASE_HEADER = 'x-quina-plan-base';

/** A version: a plan's savedAtMs, or null for "no plan". */
export type PlanVersion = number | null;

/** The header's version, or undefined when it is missing or not one (`none`, or a whole number of ms). */
export function parsePlanBase(header: string | null): PlanVersion | undefined {
  if (header === null) return undefined;
  const value = header.trim();
  if (value === 'none') return null;
  return /^\d{1,16}$/.test(value) ? Number(value) : undefined;
}

/**
 * A save that says it restores an older version (Admin's «Recupera»: its savedAtMs): the plan it replaces is always
 * kept, so the restore can be undone too.
 */
export const PLAN_RESTORE_HEADER = 'x-quina-plan-restore';

/** How the history thins (CLOUD.planHistory). */
export interface PlanHistoryRule {
  /** A plan younger than this, replaced by the one who saved it, is the same editing burst: not kept again. */
  burstMs: number;
  /** The newest replaced plans, all kept. */
  newest: number;
  /** Older ones: the oldest of each hour while younger than this… */
  hourlyMs: number;
  /** …and the oldest of each day (UTC) while younger than this. Older ones go. */
  dailyMs: number;
}

/**
 * Whether a save keeps the plan it replaces. Not when that plan is under `burstMs` old and the same person saved it
 * (Admin's autosave mid-burst) and the history's newest row is under `burstMs` old too, so even an hour of steady
 * editing leaves a row every `burstMs`. Always for a restore, another saver (the laptop's plan over Admin's), or
 * the first row.
 */
export function keepsReplaced(
  rule: Pick<PlanHistoryRule, 'burstMs'>,
  at: { nowMs: number; replacedSavedAtMs: number; replacedBy: string | null; by: string | null; newestRowAtMs: number | null; restore: boolean },
): boolean {
  if (at.restore || at.by !== at.replacedBy || at.newestRowAtMs === null) return true;
  return at.nowMs - at.replacedSavedAtMs >= rule.burstMs || at.nowMs - at.newestRowAtMs >= rule.burstMs;
}

/** A history row's time for thinning: when it was saved (when it was replaced, for a plan from before versions). */
const rowTime = (row: { savedAtMs: number; replacedAtMs: number }): number => (row.savedAtMs > 0 ? row.savedAtMs : row.replacedAtMs);

/**
 * The versions (savedAtMs) the history keeps: the newest `newest`; of the rest, the oldest of each hour while younger
 * than `hourlyMs`, and the oldest of each UTC day while younger than `dailyMs` (so a day's oldest plan is never
 * dropped before then). Everything else goes.
 */
export function thinnedHistory(rule: PlanHistoryRule, rows: readonly { savedAtMs: number; replacedAtMs: number }[], nowMs: number): Set<number> {
  const newestFirst = [...rows].sort((a, b) => b.savedAtMs - a.savedAtMs);
  const keep = new Set(newestFirst.slice(0, rule.newest).map((r) => r.savedAtMs));
  const oldestOf = new Map<string, { savedAtMs: number; t: number }>();
  for (const row of newestFirst) {
    const t = rowTime(row);
    const age = nowMs - t;
    const bucket = age < rule.hourlyMs ? `h${Math.floor(t / 3_600_000)}` : age < rule.dailyMs ? `d${Math.floor(t / 86_400_000)}` : null;
    if (bucket === null) continue;
    const seen = oldestOf.get(bucket);
    if (!seen || t <= seen.t) oldestOf.set(bucket, { savedAtMs: row.savedAtMs, t });
  }
  // A day's oldest within the hourly window is its first hour's oldest: kept above.
  for (const { savedAtMs } of oldestOf.values()) keep.add(savedAtMs);
  return keep;
}

/** One replaced plan, as GET /api/plan/history lists it (the plan itself at /api/plan/history/<savedAtMs>). */
export interface PlanHistoryItem {
  /** Its version: when it was saved. */
  savedAtMs: number;
  /** When a newer save replaced it. */
  replacedAtMs: number;
  /** Who saved it (an organizer's email, `laptop`, `link`, `dev`), or null when not known (rows from before D631). */
  by: string | null;
  /** Bytes of its JSON. */
  bytes: number;
  title: string | null;
  rounds: number | null;
  /** Every Line's and Quina's prizes, all rounds. */
  prizes: number | null;
  sponsors: number | null;
}

/** Who saved a plan, for the history: an organizer's email, else the kind of client (activity.ts actorOf). */
export function planSaver(identity: string): string {
  return identity.startsWith('person:') ? identity.slice('person:'.length) : identity.startsWith('service:') ? 'laptop' : identity === 'link' ? 'link' : 'dev';
}

/** A replaced plan's list entry, from its stored JSON (never throws: a broken one lists with nulls). */
export function historyItem(savedAtMs: number, replacedAtMs: number, body: string, by: string | null = null): PlanHistoryItem {
  let plan: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed && typeof parsed === 'object') plan = parsed as Record<string, unknown>;
  } catch {
    // listed with nulls
  }
  const rounds = Array.isArray(plan.rounds) ? (plan.rounds as unknown[]) : null;
  const bundle = (v: unknown): number => (Array.isArray(v) ? v.length : 0);
  return {
    savedAtMs,
    replacedAtMs,
    by,
    bytes: new TextEncoder().encode(body).byteLength,
    title: typeof plan.title === 'string' ? plan.title : null,
    rounds: rounds ? rounds.length : null,
    prizes: rounds ? rounds.reduce<number>((n, r) => n + (r && typeof r === 'object' ? bundle((r as Record<string, unknown>).line) + bundle((r as Record<string, unknown>).bingo) : 0), 0) : null,
    sponsors: Array.isArray(plan.sponsors) ? plan.sponsors.length : null,
  };
}
