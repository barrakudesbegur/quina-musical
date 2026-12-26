// This year's songs with every drafted hook accepted, as the prep writes them once they are: for the whole nights that
// test how the round's hooks are planned (D689). Made in memory from the repertoire's overrides and moments, so they don't
// wait for the prepared data.
import fs from 'node:fs';
import path from 'node:path';
import type { Analysis, Hook, IndexHook } from '../../engine/src/analysis.ts';
import { REPO } from '../../relay/repertoire.ts';

type Note = Required<Pick<IndexHook, 'moment' | 'kind' | 'energy' | 'known'>> & { sec: number };
const DIR = path.join(REPO, 'data/repertoires/2026');
const read = <T>(file: string): T => JSON.parse(fs.readFileSync(path.join(DIR, file), 'utf8')) as T;
let moments: Record<string, Note[]> | null = null;

/** The song on all its hooks (named as hooks.py names them), and its index row's hooks with what was heard there. */
export function withAcceptedHooks(analysis: Analysis): { analysis: Analysis; hooks: IndexHook[] } {
  moments ??= read<Record<string, Note[]>>('moments.json');
  const { autoHooks = {} } = read<{ autoHooks?: Record<string, { tag: string; downbeatSec: number }> }>(`overrides/${analysis.songId}.json`);
  const notes = moments[analysis.songId] ?? [];
  const best = analysis.hooks.find((h) => h.valid && h.tag === 'best')!;
  const counts: Record<string, number> = {};
  const near = (sec: number) => analysis.downbeats.reduce((b, d, k) => (Math.abs(d - sec) < Math.abs(analysis.downbeats[b] - sec) ? k : b), 0);
  const placed = Object.values(autoHooks).sort((a, b) => a.downbeatSec - b.downbeatSec).map((h) => {
    counts[h.tag] = (counts[h.tag] ?? -1) + 1;
    // As the prep has it, with its own trim; made up only where the prepared data is from before the hooks were accepted.
    const own = analysis.hooks.find((x) => x.valid && x.tag === h.tag && Math.abs(x.downbeatSec - h.downbeatSec) < 0.01);
    const hook: Hook = own ?? {
      id: `${analysis.songId}-${h.tag}-${counts[h.tag]}`, tag: h.tag, valid: true, downbeatSec: h.downbeatSec, downbeatIndex: near(h.downbeatSec), pickupSec: 0,
      gainToTargetDb: best.gainToTargetDb, barSecLocal: analysis.tempo.barSecMedian,
    };
    const { moment, kind, energy, known } = notes.find((n) => Math.abs(n.sec - h.downbeatSec) <= 1)!;
    return { hook, row: { id: hook.id, tag: hook.tag, valid: true, downbeatSec: hook.downbeatSec, moment, kind, energy, known } };
  });
  return { analysis: { ...analysis, hooks: placed.map((p) => p.hook) }, hooks: placed.map((p) => p.row) };
}
