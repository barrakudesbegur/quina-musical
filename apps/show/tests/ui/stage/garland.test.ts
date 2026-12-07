// The Heat garland: colour and glow follow the Heat, the lights play its level's pattern; reduced motion steps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeHeatSample, garlandLook, garlandWings, heatDisplay, heatSamplesForRound } from '../../../../stage/model/garland.ts';
import { garlandLayout } from '../../../../../packages/ui/motion/garland.ts';
import { STAGE } from '../../../../stage/config.ts';
import { HEAT_CALM } from '../../../../../packages/rules/heat.ts';
import { readFileSync } from 'node:fs';

const CSS = readFileSync(new URL('../../../../stage/stage.css', import.meta.url), 'utf8');
/** A px token of the stage's root (stage.css). */
const px = (name: string): number => {
  const m = CSS.match(new RegExp(`${name}: (-?[\\d.]+)px;`));
  assert.ok(m, name);
  return Number(m[1]);
};

test('cool, warm and hot looks, each with its pattern', () => {
  const cool = garlandLook(0);
  assert.deepEqual([cool.warm, cool.hot, cool.glow, cool.lights.pattern, cool.lights.fire], [0, 0, 0, 'breathe', false]);
  const warm = garlandLook(0.5);
  assert.deepEqual([warm.warm, warm.hot, warm.lights.pattern], [1, 0, 'chase']);
  assert.equal(garlandLook(0.3).lights.pattern, 'wave');
  const hot = garlandLook(1);
  assert.deepEqual([hot.warm, hot.hot, hot.glow, hot.lights.pattern, hot.lights.fire], [1, 1, 1, 'fire', true]);
  assert.deepEqual(garlandLook(null), garlandLook(0));
  assert.deepEqual(garlandLook(7), garlandLook(1));
});

test('the pattern only changes when the Heat crosses a level, so the CSS animation is rarely restarted', () => {
  assert.deepEqual(garlandLook(0.51).lights, garlandLook(0.7).lights);
  assert.notDeepEqual(garlandLook(0.74).lights, garlandLook(0.76).lights);
});

test('a Celebration plays the win: the party colours, never with flames (F66), even when very hot', () => {
  const win = garlandLook(0.9, 'win');
  assert.deepEqual([win.lights.pattern, win.lights.palette, win.lights.fire], ['win', 'party', false]);
  assert.equal(win.glow, 0.9, 'the glow still says the Heat');
  assert.equal(garlandLook(0.2, 'win').lights.fire, false);
});

test('the displayed Heat eases, or steps under reduced motion', () => {
  const samples = [
    { value: 0.2, fromMs: 0, toMs: 20000 },
    { value: 0.8, fromMs: 30000, toMs: 50000 },
  ];
  const eased = heatDisplay(samples, 40000, false);
  assert.ok(eased > 0.2 && eased < 0.8);
  assert.equal(heatDisplay(samples, 40000, true), 0.8);
  assert.equal(heatDisplay(samples, 29999, true), 0.2);
  assert.equal(heatDisplay([], 0, false), HEAT_CALM);
});

test('a page loaded mid-round shows a calm glow, never the target before its sample starts', () => {
  const future = [{ value: 0.9, fromMs: 10000, toMs: 30000 }];
  assert.equal(heatDisplay(future, 5000, false), HEAT_CALM);
  assert.equal(heatDisplay(future, 5000, true), HEAT_CALM);
});

test('the active sample is the latest that has started', () => {
  const samples = [
    { value: 0.2, fromMs: 0, toMs: 20000 },
    { value: 0.8, fromMs: 30000, toMs: 50000 },
  ];
  assert.equal(activeHeatSample(samples, -1), null);
  assert.equal(activeHeatSample(samples, 10)?.value, 0.2);
  assert.equal(activeHeatSample(samples, 30000)?.value, 0.8);
});

test('a new round starts from the calm glow, never on the last round\'s fire; its first sample eases from there', () => {
  const last = [{ value: 0.95, fromMs: 0, toMs: 20000 }];
  assert.equal(heatDisplay(last, 60000, false), 0.95, 'the last round ended on fire');
  assert.equal(heatSamplesForRound(last, 2, 2), last, 'the same round keeps its samples');
  assert.equal(heatSamplesForRound(last, null, 3), last, 'the first snapshot keeps any');
  const fresh = heatSamplesForRound(last, 2, 3);
  assert.deepEqual(fresh, []);
  assert.equal(heatDisplay(fresh, 60000, false), HEAT_CALM);
  const first = [...fresh, { value: 0.1, fromMs: 70000, toMs: 85000 }];
  assert.equal(heatDisplay(first, 69000, false), HEAT_CALM, 'calm until the round\'s first sample');
  const easing = heatDisplay(first, 77500, false);
  assert.ok(easing < HEAT_CALM && easing > 0.1, `${easing}: eases from the calm glow`);
});

test('the wings past the box: the same swags and bulb spacing, the box\'s part drawn as without them (D276)', () => {
  const box = STAGE.garland;
  const { shape, wing, first } = garlandWings(box, box.wingSwags);
  assert.deepEqual([shape.width, shape.swags, shape.bulbs, wing, first], [2880, 8, 68, 720, -17]);
  const plain = garlandLayout(box).lights;
  const winged = garlandLayout(shape).lights;
  // Each of the box's bulbs at the same place (px from the box's left edge), height and tilt, to the layout's rounding.
  plain.forEach((light, i) => {
    const w = winged[i - first];
    assert.ok(Math.abs(w.x * shape.width - wing - light.x * box.width) < 0.5, `bulb ${i} x`); // x is a share to 4 places
    assert.ok(Math.abs(w.y - light.y) < 0.05, `bulb ${i} y`);
    assert.ok(Math.abs(w.angle - light.angle) < 0.15, `bulb ${i} tilt`);
  });
  assert.deepEqual(garlandWings(box, 0), { shape: box, wing: 0, first: 0 }, 'no wings');
  assert.equal(garlandWings(box, 1).wing, 0, 'one swag would hold 8.5 bulbs: left out');
});

test('every bulb shows whole, the ones by the hooks too: the garland hangs from the screen\'s top edge (F5)', () => {
  const box = STAGE.garland;
  const top = px('--stage-garland-top');
  const { shape } = garlandWings(box, box.wingSwags);
  // A bulb's cap starts its border above where it hangs from the wire (stage.css .garland__shell::before).
  const highest = Math.min(...garlandLayout(shape).lights.map((l) => l.y)) - px('--stage-bulb-border');
  assert.ok(top + highest >= 0, `the highest bulb's cap at ${top + highest} px`);
  assert.ok(top + box.top >= 0, 'the hooks on the screen, not above it');
  // …and no lower than it needs: the swags' lowest bulbs stay over the top of the drum's band (72 px down), whose covers
  // start well under it.
  const lowest = Math.max(...garlandLayout(shape).lights.map((l) => l.y)) + px('--stage-bulb-cap-h') + px('--stage-bulb-h');
  assert.ok(top + lowest <= STAGE.drumBand.top + 40, `the lowest bulb's foot at ${top + lowest} px`);
});
