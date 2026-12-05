// When a projector page served by the cloud may reload into a newer build (packages/ui/client/update-watch.ts; the user,
// 5 Dec 2026: "if we make a hotfix during the event ALL phones must get the update as soon as possible"). A reload is a
// second or two of a blank screen and then the show's state again, so it waits out the room's big moments on screen:
// a Check (its cards and result), a Celebration, and a running Shuffle. Anything else may take the blink. Pure.
import type { ShowState } from '@quina/protocol';
import type { ReloadHolds } from '../../../packages/ui/client/live-update.ts';

export function projectorHolds(state: Pick<ShowState, 'scene' | 'shuffle'> | null): ReloadHolds {
  const bigMoment = state !== null && (state.scene === 'check' || state.scene === 'celebration' || state.shuffle !== null);
  return { keep: false, onScreen: bigMoment };
}
