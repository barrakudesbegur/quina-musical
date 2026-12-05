// When a console served by the cloud may reload into a newer build (packages/ui/client/update-watch.ts; the user, 5 Dec
// 2026: "if we make a hotfix during the event ALL phones must get the update as soon as possible"). Never mid-Check: the
// presenter is stepping through its cards and a reload would drop the console out of it for a second or two. Never with
// this console's pad open (a number half typed, a claim on its way) or a dialog open (the menu, «Comandament», a
// review's warning). On screen it also waits out a Celebration. Anything else takes the blink, and the console comes
// back on the show's state. Pure.
import type { ShowScene } from '@quina/protocol';
import type { ReloadHolds } from '../../../packages/ui/client/live-update.ts';

export interface ConsoleMoment {
  scene: ShowScene | null;
  /** This console's own pad (a Claim's or the Finale's) is open. */
  padOpen: boolean;
  dialogOpen: boolean;
}

export function consoleHolds({ scene, padOpen, dialogOpen }: ConsoleMoment): ReloadHolds {
  return { keep: scene === 'check' || padOpen || dialogOpen, onScreen: scene === 'celebration' };
}
