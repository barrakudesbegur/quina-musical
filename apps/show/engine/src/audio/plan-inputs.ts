// The planner with the runtime inputs the show machine does not pass itself: what the audio stores have
// decoded or rendered for the two songs of a transition. main.ts hands this to Show as `env.plan`.
//  - A: its stem lanes (P1), its stems' bar levels, its sung sentences, its hooks' keys;
//  - B: its stems' bar levels, its pre-verb renders (P3, of its mix and of its vocals), its hooks' keys, its
//    sung sentences.
// Whatever a store does not have yet is simply left out, and the planner plans without it.
import { planTransition, type PlanRequest } from '../plan/planner.ts';
import type { BlendStore } from './blend.ts';
import type { PreverbStore } from './preverb.ts';
import type { StemStore } from './stems.ts';

export interface PlanInputStores {
  stems: StemStore;
  preverbs: PreverbStore;
  blends: BlendStore;
}

/** The request with what the stores have for its two songs. */
export function withInputs({ stems, preverbs, blends }: PlanInputStores, request: PlanRequest): PlanRequest {
  const { A, B } = request;
  return {
    ...request,
    A: A && {
      ...A,
      lanes: A.lanes ?? stems.laneSummary(A.songId),
      stemBars: A.stemBars ?? stems.barLevels(A.songId),
      lines: A.lines ?? stems.sungLines(A.songId),
      keys: A.keys ?? blends.hookKeys(A.songId),
    },
    B: {
      ...B,
      stemBars: B.stemBars ?? stems.barLevels(B.songId),
      preverbs: B.preverbs ?? preverbs.hooksFor(B.songId),
      vocalPreverbs: B.vocalPreverbs ?? preverbs.vocalHooksFor(B.songId),
      keys: B.keys ?? blends.hookKeys(B.songId),
      lines: B.lines ?? stems.sungLines(B.songId),
    },
  };
}

export const plannerWithInputs = (stores: PlanInputStores): typeof planTransition => (request) => planTransition(withInputs(stores, request));
