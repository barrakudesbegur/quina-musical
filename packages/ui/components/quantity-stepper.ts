// B11 · QuantityStepper's rules, pure (COMPONENTS.md; ANIMATIONS.md › Ordering `stepper-tick`, `add-morph`): what a
// press of − or + does within the bounds, and what the stepper draws for a value.

export interface StepperBounds {
  readonly min: number;
  readonly max: number;
}

export interface StepperLook {
  /** Only the + shows (at `min` with `collapse`): the plate folded into it (`add-morph`). */
  readonly collapsed: boolean;
  /** − can take one off; otherwise a tap on it is refused. */
  readonly lessUsable: boolean;
  /** + can add one; otherwise a tap on it is refused (`refused-tap`). */
  readonly moreUsable: boolean;
  /** The − shows the bin when its next tap removes the thing (value 1 over a min of 0, with `removeIcon`), and keeps it
   *  while it folds away under the + (0 with `collapse`). */
  readonly lessIcon: 'minus' | 'trash';
}

/** The value kept within the bounds (a value from outside them shows clamped). */
export function clampValue(value: number, { min, max }: StepperBounds): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/** What a press of − (`step` −1) or + (1) gives: the new value, or null when it would leave the bounds (refused). */
export function stepValue(value: number, step: 1 | -1, bounds: StepperBounds): number | null {
  const now = clampValue(value, bounds);
  const next = now + step;
  return next < bounds.min || next > bounds.max ? null : next;
}

/** What the stepper draws for `value`. */
export function stepperLook(value: number, bounds: StepperBounds, collapse: boolean, removeIcon: boolean): StepperLook {
  const now = clampValue(value, bounds);
  return {
    collapsed: collapse && now <= bounds.min,
    lessUsable: now > bounds.min,
    moreUsable: now < bounds.max,
    lessIcon: removeIcon && bounds.min === 0 && (now === 1 || (now === 0 && collapse)) ? 'trash' : 'minus',
  };
}
