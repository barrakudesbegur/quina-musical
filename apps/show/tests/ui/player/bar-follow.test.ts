// The home's bottom fade follows Android's URL bar (the user, 7 Dec: "scroll up moves the bottom gradient. it should
// be fixed even when android vh changes"): the shift that keeps it on the screen's bottom edge, and when the follow
// stops (apps/player/logic/bar-follow.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BAR_FOLLOW, barShift, followStep } from '../../../../player/logic/bar-follow.ts';

test('the fade ends where the screen does: the box (the large viewport) less the visible height', () => {
  // A 412 × 915 phone whose URL bar is 56 px: shown, half hidden, hidden.
  assert.equal(barShift(915, 859), 56);
  assert.equal(barShift(915, 887.4), 28);
  assert.equal(barShift(915, 915), 0);
  // An installed app or a computer: the box is the screen.
  assert.equal(barShift(780, 780), 0);
  // Never below the box's own bottom edge (a visible height a hair over the box's, from rounding).
  assert.equal(barShift(780, 780.4), 0);
});

test('the follow runs while a finger is down or the page moves, and stops after a still moment', () => {
  let still = 0;
  for (let i = 0; i < 100; i++) {
    const step = followStep(still, { touching: true, moved: false });
    assert.deepEqual(step, { still: 0, going: true }, 'a finger down');
    still = step.still;
  }
  // The finger lifts; the bar slides on (or a fling scrolls) for a few frames, then nothing moves.
  for (let i = 0; i < 5; i++) still = followStep(still, { touching: false, moved: true }).still;
  assert.equal(still, 0);
  let frames = 0;
  let going = true;
  while (going) {
    const step = followStep(still, { touching: false, moved: false });
    still = step.still;
    going = step.going;
    frames += 1;
  }
  assert.equal(frames, BAR_FOLLOW.stillFrames);
  // A change while counting starts the count again.
  assert.deepEqual(followStep(BAR_FOLLOW.stillFrames - 2, { touching: false, moved: true }), { still: 0, going: true });
});
