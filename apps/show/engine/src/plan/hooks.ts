// Which hook of B to land when nobody has listened to the repertoire's hooks (else the round is planned, round-hooks.ts,
// D689): its best hook when the caller says so (a first play, the late and final Phases, a
// Suspense, the Desgraciat and the Especial); otherwise whichever of its best and alternate hooks it landed on longest ago tonight, its reserve hooks
// joining once each alternate has had a turn. Hooks too close to the end of the file for the clip are skipped.
import type { Analysis, Hook } from '../analysis.ts';
import { ALTERNATE_TAG, BEST_TAG, RESERVE_TAG } from './hook-tags.ts';

/** A counted landing, as far as the hook choice cares: the hook a song landed on. */
export interface HookLanding {
  songId: number;
  hookId: string;
}

/** Valid hooks that leave at least `minTailSec` of the song after their downbeat. */
export function usableHooks(analysis: Analysis, minTailSec: number = 8): Hook[] {
  const duration = analysis.source.durationSec;
  return analysis.hooks.filter(
    (h) => h.valid && h.downbeatSec != null && h.downbeatSec >= 0 && h.downbeatSec < duration - minTailSec,
  );
}

/** The tags of the hooks a song may land on, best first: what the engine prepares for a landing (stems, pre-verbs). */
export const LANDING_TAGS: readonly string[] = [BEST_TAG, ALTERNATE_TAG, RESERVE_TAG];
const tagRank = (h: Hook) => {
  const i = LANDING_TAGS.indexOf(h.tag);
  return i < 0 ? LANDING_TAGS.length : i;
};

/** The song's best valid hook: the best, then an alternate, then a reserve, then any, in song order (a Check's reveal,
 * the Repeat's reference, a Celebration's Winning song when the hook it landed on is unknown). */
export function bestHook(analysis: Analysis): Hook | null {
  const valid = analysis.hooks.filter((h) => h.valid);
  return valid.reduce<Hook | null>((best, h) => (best == null || tagRank(h) < tagRank(best) ? h : best), null);
}

/**
 * The hook a landing of `analysis`'s song lands on. Deterministic: the same landings tonight give the same hook (a
 * restarted show, the coming Spin's preview and the press agree).
 * @param phase    `bestHookOnly`: its best hook (D643: a first play, the late and final Phases, a Suspense;
 *                 D669: the Desgraciat and the Especial)
 * @param history  the Game's counted landings tonight, oldest first (one undone with «Enrere» left out)
 * @returns null when the song has no usable hook
 */
export function pickHook(
  analysis: Analysis,
  phase: { readonly bestHookOnly?: boolean },
  history: readonly HookLanding[] = [],
  { minTailSec = 12 }: { minTailSec?: number } = {},
): Hook | null {
  let pool = usableHooks(analysis, minTailSec);
  if (!pool.length) pool = usableHooks(analysis, 1);
  if (!pool.length) return null;
  // When the song last landed on each hook (its index in `history`; −1: not yet tonight).
  const lastAt = new Map<string, number>();
  history.forEach((l, i) => {
    if (l.songId === analysis.songId) lastAt.set(l.hookId, i);
  });
  const at = (h: Hook) => lastAt.get(h.id) ?? -1;
  // The one landed on longest ago (never first); on a tie the first listed: best, alternates, reserves, each in order.
  const longestAgo = (list: readonly Hook[]) => list.reduce((pick, h) => (at(h) < at(pick) ? h : pick));
  const best = pool.find((h) => h.tag === BEST_TAG);
  // No usable best: any usable hook takes its turn.
  if (!best) return longestAgo([...pool].sort((a, b) => tagRank(a) - tagRank(b)));
  const alternates = pool.filter((h) => h.tag === ALTERNATE_TAG);
  if (phase.bestHookOnly || !alternates.length) return best;
  const reserves = alternates.every((h) => at(h) >= 0) ? pool.filter((h) => h.tag === RESERVE_TAG) : [];
  return longestAgo([best, ...alternates, ...reserves]);
}
