// How much the phone moves (Ajustos › «Animacions»; ANIMATIONS.md › Principles 5 and 8). Three levels, each with all that
// the one below it has:
// - `none` («Cap»): the still looks of reduced motion.
// - `few` («Poques»): also what tells something: the drum's Spin, a mark coming on, a drawer, a loop that says "working",
//   and the garland (the Heat), its bulbs on the beat (the user: "they are important").
// - `all` («Totes»): also the atmosphere: the marks and the cards on the beat, the rays, what falls.
// The player's pick is kept on the phone. A phone that asks for less (reduced motion, Data Saver) always wins.
export const MOTION_CHOICES = ['all', 'few', 'none'] as const;
export type MotionChoice = (typeof MOTION_CHOICES)[number];

/** What on the phone itself asks for less motion. */
export type MotionAsk = 'reducedMotion' | 'dataSaver';

export const isMotionChoice = (v: unknown): v is MotionChoice => MOTION_CHOICES.includes(v as MotionChoice);

/** The level in use and who decided it: the phone's own request, the player's pick, the app itself, or nobody (all moves). */
export interface MotionInUse {
  readonly level: MotionChoice;
  readonly why: 'phone' | 'pick' | 'auto' | 'default';
}

/** The one place that decides it. `picked` is null until the player picks by hand; `auto` is the app's own step down, which never touches a pick. */
export function motionInUse({ ask, picked, auto }: { ask: MotionAsk | null; picked: MotionChoice | null; auto: MotionChoice | null }): MotionInUse {
  if (ask !== null) return { level: 'none', why: 'phone' };
  if (picked !== null) return { level: picked, why: 'pick' };
  return auto !== null ? { level: auto, why: 'auto' } : { level: 'all', why: 'default' };
}
