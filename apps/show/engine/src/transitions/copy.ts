// A transition as text to paste: a line a person reads, and one with everything that plays it again exactly (the songs, the
// hooks, the draw), with the moment it was copied at. `apps/show/tools/render-transitions.ts --take` renders it.
import type { PhaseName } from '@quina/protocol';
import type { PlanSummary } from '../plan/planner.ts';
import { RECIPES, type RecipeId } from '../plan/recipes.ts';

export interface CopiedTransition {
  quina: 'transition';
  type: RecipeId;
  phase: PhaseName;
  seed: number;
  /** What was asked for: null when the show drew it. */
  asked: RecipeId | null;
  history: readonly PlanSummary[];
  from: { song: number; hookSec: number };
  into: { song: number; hookSec: number; leadInSec: number; avoid: readonly string[] };
  /** Where the playhead was, in seconds from the landing (negative: before it). */
  atSec: number;
}

const clock = (sec: number): string => `${Math.floor(sec / 60)}:${(sec % 60).toFixed(1).padStart(4, '0')}`;

export function copyText(t: CopiedTransition, titles: { from: string; into: string }): string {
  const at = Math.abs(t.atSec) < 0.05 ? 'at the landing' : `${Math.abs(t.atSec).toFixed(1)} s ${t.atSec < 0 ? 'before' : 'after'} the landing`;
  return `${RECIPES[t.type].name}: ${titles.from} (${clock(t.from.hookSec)}) → ${titles.into} (${clock(t.into.hookSec)}), ${t.phase}, playhead ${at}\n${JSON.stringify(t)}`;
}

/** The transition in a pasted text, whatever surrounds it. */
export function parseCopied(text: string): CopiedTransition | null {
  for (const line of text.split('\n')) {
    const json = line.slice(line.indexOf('{"quina":"transition"'));
    if (!json.startsWith('{"quina"')) continue;
    try {
      return JSON.parse(json.slice(0, json.lastIndexOf('}') + 1)) as CopiedTransition;
    } catch {
      // Cut short in the paste.
    }
  }
  return null;
}
