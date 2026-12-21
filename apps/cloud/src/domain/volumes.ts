// The volume sliders a fresh Game starts with (D139): the plan's `volumes`. The sliders live on the tablet: the
// engine journals them in the Game's settings, and the cloud folds the newest into the plan, so a rehearsal's tuning
// carries to the next Game (the night's `&fresh=1`) and the edition file can take it back. Only the journal changes
// them: a plan saved from Admin or the laptop keeps the cloud's, so a stale copy can't undo a slider move. Pure.
import { LEGACY_VOLUME_DEFAULTS, unityVolumes, VOLUME_KEYS, currentVolumeKeys, type GamePlan, type JournalEntry, type SavedVolumes } from '@quina/protocol';

export type PlanVolumes = SavedVolumes;

/**
 * The newest volumes among these entries (settings.changed, round.started and round.resumed carry the settings), and
 * when they were journalled; null when none carries any. Keys the protocol doesn't know are left out.
 */
export function journalledVolumes(entries: readonly JournalEntry[]): { volumes: PlanVolumes; atMs: number } | null {
  let found: { volumes: PlanVolumes; atMs: number } | null = null;
  for (const entry of entries) {
    const volumes = 'settings' in entry ? entry.settings.volumes : undefined;
    if (volumes && (!found || entry.atMs >= found.atMs)) found = { volumes: inOrder(volumes), atMs: entry.atMs };
  }
  return found;
}

/** The plan with `volumes` folded into its own, or null when that changes nothing. */
export function withVolumes(plan: GamePlan, volumes: PlanVolumes): GamePlan | null {
  // Partial updates from an older show must not mix two scales in one plan.
  const prior = plan.volumes ?? {};
  let merged: PlanVolumes;
  if (!plan.volumes || prior.scale === volumes.scale) merged = inOrder({ ...prior, ...volumes });
  else {
    const incoming = unityVolumes({ songsParlem: prior.songsParlem, ...volumes });
    merged = { scale: 'unity', ...unityVolumes(prior) };
    for (const key of VOLUME_KEYS) if (volumes[key] !== undefined) merged[key] = incoming[key];
  }
  if (JSON.stringify(merged) === JSON.stringify(inOrder(plan.volumes ?? {}))) return null;
  return { ...plan, volumes: merged };
}

/** A plan saved from Admin or the laptop, with the volumes the cloud already has (none when it has none). */
export function keepingVolumes(plan: GamePlan, current: GamePlan | null): GamePlan {
  const { volumes: _ignored, ...rest } = plan;
  return current?.volumes ? { ...rest, volumes: current.volumes } : rest;
}

/** The known keys only, in VOLUME_KEYS order, so the same volumes always serialize the same. A slider saved under its old
 *  key (RENAMED_VOLUME_KEYS: `voices`, before 5 Dec 2026) counts as its new one. */
function inOrder(volumes: SavedVolumes): PlanVolumes {
  const current = currentVolumeKeys(volumes);
  const out: PlanVolumes = volumes.scale === 'unity' ? { scale: 'unity' } : {};
  for (const key of VOLUME_KEYS) {
    const percent = current[key];
    if (typeof percent === 'number') out[key] = percent;
  }
  return out;
}

/** The 2026 plan stored every factory level explicitly, including the former 141% throw.
 * Compare the exact reviewed revision AND the complete mix. A later slider edit (even
 * an intentional 141) must win, including after a restart. No active journal is rewritten. */
export function refreshFactoryMix(edition: string, version: number | null, plan?: GamePlan | null): GamePlan | null {
  if (edition !== '26' || version !== 1797731339349 || !plan?.volumes) return null;
  const levels = plan.volumes;
  if (levels.scale || !VOLUME_KEYS.every(key => levels[key] === (key === 'throws' ? 141 : LEGACY_VOLUME_DEFAULTS[key]))) return null;
  return withVolumes(plan, { throws: LEGACY_VOLUME_DEFAULTS.throws });
}
