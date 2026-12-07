// The home's bottom fade on the screen's bottom edge while Android's URL bar moves (the user, 7 Dec: "scroll up moves
// the bottom gradient. it should be fixed even when android vh changes"; home.css › `.player__scroll`,
// device/bar-follow.ts). The scroll box is always the large viewport's height from the top, so with the bar shown its
// last part lies below the screen; its fade ends `--home-bar-shift` above its own bottom. Chrome updates
// `window.innerHeight` as the bar slides (it fires no event until the finger lifts), and the page under the bar is
// never laid out again meanwhile, so the shift is simply the box's height less the visible height.

export const BAR_FOLLOW = {
  /** Frames with no finger down, no scroll and no change before the follow stops (about half a second at 60 fps: the
   *  bar finishes its own slide after the finger lifts, and a fling scrolls on). */
  stillFrames: 30,
} as const;

/** How far the box's bottom edge lies below the screen's (px, whole): never negative. */
export function barShift(boxHeight: number, visibleHeight: number): number {
  return Math.max(0, Math.round(boxHeight - visibleHeight));
}

/** One frame of the follow: how many frames it has been still, and whether to keep going. */
export function followStep(still: number, frame: { touching: boolean; moved: boolean }, o: typeof BAR_FOLLOW = BAR_FOLLOW): { still: number; going: boolean } {
  const next = frame.touching || frame.moved ? 0 : still + 1;
  return { still: next, going: next < o.stillFrames };
}
