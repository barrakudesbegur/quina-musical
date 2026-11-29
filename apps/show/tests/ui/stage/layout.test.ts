// The scenes fill the whole screen on every shape (F7, 29 Nov; D276): the box is the screen, 1080 box px high, as wide as
// the screen at that scale; the drum band, the credits roll.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bandOnScreen, creditsLoop, creditsPages, fitBox, paperCount } from '../../../../stage/model/layout.ts';

test('a 4:3 projector: the boards\' 1440 × 1080 box, scaled to the screen', () => {
  assert.deepEqual(fitBox(1024, 768, 1440, 1080), { scale: 1024 / 1440, width: 1440, height: 1080 });
});

test('a wider screen is filled, never pillarboxed: the box is 1080 high and as wide as the screen', () => {
  assert.deepEqual(fitBox(1920, 1080, 1440, 1080), { scale: 1, width: 1920, height: 1080 });
  assert.deepEqual(fitBox(1280, 800, 1440, 1080), { scale: 800 / 1080, width: 1728, height: 1080 });
  assert.deepEqual(fitBox(1440, 900, 1440, 1080), { scale: 900 / 1080, width: 1728, height: 1080 });
  assert.deepEqual(fitBox(1920, 1200, 1440, 1080), { scale: 1200 / 1080, width: 1728, height: 1080 });
  assert.deepEqual(fitBox(2560, 1080, 1440, 1080), { scale: 1, width: 2560, height: 1080 });
  assert.deepEqual(fitBox(1280, 720, 1440, 1080), { scale: 720 / 1080, width: 1920, height: 1080 });
});

test('a screen taller than 4:3 is filled too: 1440 wide and taller, never letterboxed', () => {
  assert.deepEqual(fitBox(1440, 2000, 1440, 1080), { scale: 1, width: 1440, height: 2000 });
  assert.deepEqual(fitBox(1280, 1024, 1440, 1080), { scale: 1280 / 1440, width: 1440, height: 1152 });
});

test('nothing to fit: scale 0, never NaN, and the reference box', () => {
  assert.deepEqual(fitBox(0, 0, 1440, 1080), { scale: 0, width: 1440, height: 1080 });
});

test('the drum band is scaled with the box, from the screen\'s top', () => {
  assert.deepEqual(bandOnScreen({ scale: 0.5, width: 1920, height: 1080 }, { top: 72, height: 560 }), { top: 36, height: 280 });
});

test('the credits roll only when they overflow, as a seamless loop of one list and its gap, full from the start', () => {
  assert.equal(creditsLoop(500, 64, 800, 40), null);
  assert.deepEqual(creditsLoop(1536, 64, 800, 40), { distancePx: 1600, ms: 40_000 });
});

test('under reduced motion the credits page by whole rows, each page within the window', () => {
  const rows = [0, 170, 340, 510, 680, 850, 1020].map((top) => ({ top, height: 150 }));
  const pages = creditsPages(rows, 500);
  assert.deepEqual(pages, [[0, 1, 2], [3, 4, 5], [6]]);
  assert.deepEqual(pages.flat(), rows.map((_, i) => i), 'every row once');
  assert.deepEqual(creditsPages([{ top: 0, height: 900 }, { top: 920, height: 100 }], 500), [[0], [1]], 'a tall row alone');
});

test('a paper rain keeps its density on a wider canvas, never thinner', () => {
  assert.equal(paperCount(120, 1440, 1440), 120);
  assert.equal(paperCount(120, 1920, 1440), 160);
  assert.equal(paperCount(200, 1728, 1440), 240);
  assert.equal(paperCount(120, 1000, 1440), 120, 'a narrower canvas keeps the count');
  assert.equal(paperCount(120, 0, 1440), 120);
});
