// How much the phone moves (Ajustos › «Animacions»; ANIMATIONS.md › Principles 5 and 8). Three levels, each with all that
// the one below it has:
// - `none` («Cap»): the still looks of reduced motion.
// - `few` («Poques»): also what tells something: the drum's Spin, a mark coming on, a drawer, a loop that says "working",
//   and the garland (the Heat), its bulbs on the beat (the user: "they are important").
// - `all` («Totes»): also the atmosphere: the marks and the cards on the beat, the rays, what falls.
// The player's pick is kept on the phone. A phone that asks for less (reduced motion, Data Saver) always wins.
import type { PhoneMotionMode } from '@quina/protocol';

export const MOTION_CHOICES = ['all', 'few', 'none'] as const;
export type MotionChoice = (typeof MOTION_CHOICES)[number];

/** What on the phone itself asks for less motion. */
export type MotionAsk = 'reducedMotion' | 'dataSaver';

export const isMotionChoice = (v: unknown): v is MotionChoice => MOTION_CHOICES.includes(v as MotionChoice);

/** The effective level and the reason shown in Ajustos. */
export interface MotionInUse {
  readonly level: MotionChoice;
  readonly why: 'phone' | 'room' | 'pick' | 'slow' | 'default';
}

interface MotionInputs {
  ask: MotionAsk | null;
  picked: MotionChoice | null;
  mode?: PhoneMotionMode;
  slow?: boolean;
}

/** A room limit can only reduce motion. It never writes to the player's saved choice. */
export function motionInUse({ ask, picked, mode = 'free', slow = false }: MotionInputs): MotionInUse {
  if (ask !== null) return { level: 'none', why: 'phone' };
  if (mode === 'none') return { level: 'none', why: 'room' };
  if (mode === 'few' && picked !== 'none') return { level: 'few', why: 'room' };
  if (picked !== null) return { level: picked, why: 'pick' };
  if (mode === 'auto' && slow) return { level: 'few', why: 'slow' };
  return { level: 'all', why: 'default' };
}
