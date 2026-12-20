// The short tap hint and the passing messages in the console, settings and player app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compactWidth, hintPosition } from '../../../../../packages/ui/components/fit-feedback.ts';

test('a short message hugs its actual words and stays inside the available space', () => {
  const short = () => ({ lineCount: 1, maxLineWidth: 42.25 });
  assert.equal(compactWidth(120, short), 44);
  assert.equal(compactWidth(43.7, short), 43);
  assert.equal(compactWidth(-5, short), 1);
});

test('a wrapped message takes the tightest width without adding another line', () => {
  // Three words with a space of 4px: 80 38 40. At 130px the first two fit together,
  // but 82px lets the second one move to the last line instead of leaving a widow.
  const lines = (width: number) => {
    if (width >= 166) return { lineCount: 1, maxLineWidth: 166 };
    if (width >= 122) return { lineCount: 2, maxLineWidth: 122 };
    if (width >= 82) return { lineCount: 2, maxLineWidth: 82 };
    return { lineCount: 3, maxLineWidth: 80 };
  };
  assert.equal(compactWidth(130, lines), 83);
  assert.equal(compactWidth(82, lines), 82);
  assert.equal(compactWidth(200, lines), 167);
});

test('a hold hint stays centred where possible, shifts clear of both edges and flips inside a scrolled drawer', () => {
  const clip = { left: 40, right: 320, top: 180, bottom: 450 };
  const button = { left: 150, right: 210, top: 275, bottom: 327 };
  const place = (bounds: typeof button) => hintPosition(bounds, clip, 180, 56, 8);
  assert.deepEqual(place(button), { offset: 0, below: false });
  assert.deepEqual(place({ ...button, left: 40, right: 100 }), { offset: 68, below: false });
  assert.deepEqual(place({ ...button, left: 260, right: 320 }), { offset: -68, below: false });
  assert.deepEqual(place({ ...button, top: 243, bottom: 295 }), { offset: 0, below: true });
  assert.deepEqual(place({ ...button, top: 244, bottom: 296 }), { offset: 0, below: false });
});
