// The Break's countdown ring as the projector draws it (render/interval.ts), on a fake DOM (support/fake-dom.ts): whole
// minutes, the last one «1» (never «<1») and «Ara» breathing once the time is up (the user's F31, 29 Nov).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeElement, installFakeDom } from '../support/fake-dom.ts';
import { flowOf, type FlowState } from '../../../../../packages/ui/flow.ts';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { stageView } from '../../../../stage/view.ts';

installFakeDom();
// The sponsor wall lays itself out in a frame: nothing is laid out here.
Object.assign(globalThis, { requestAnimationFrame: () => 0, cancelAnimationFrame: () => {} });
const { IntervalScene } = await import('../../../../stage/render/interval.ts');

const NOW = 1_800_000_000_000;
const MIN = 60_000;

/** The Break fixture with its guide end at `endMs`. */
function breakView(endMs: number) {
  const base = FIXTURES.interval(NOW).state as FlowState;
  const state = { ...base, interval: { ...base.interval!, sinceMs: NOW - 2 * MIN, guideEndMs: endMs } };
  const view = stageView(state, flowOf(state), null, null);
  if (view.body.scene !== 'interval') throw new Error(view.body.scene);
  return view.body;
}

/** What the ring shows: its number, its unit (null when hidden), and whether «Ara» breathes. */
function face(scene: InstanceType<typeof IntervalScene>): { value: string; unit: string | null; now: boolean; label: string | null } {
  const root = scene.root as unknown as FakeElement;
  const ring = root.querySelector('.interval__ring')!;
  const value = root.querySelector('.ring__value')!;
  const unit = root.querySelector('.ring__unit')!;
  const timer = root.querySelector('.interval__countdown')!;
  return {
    value: value.firstChild?.data ?? '',
    unit: unit.hidden ? null : unit.textContent,
    now: 'now' in ring.dataset,
    label: timer.getAttribute('aria-label'),
  };
}

test('the Break\'s ring: whole minutes, the last one «1», «Ara» at the end (F31)', () => {
  const scene = new IntervalScene({ random: () => 0.5, reducedMotion: () => false, box: () => ({ width: 1920, height: 1080 }) });
  const end = NOW + 3 * MIN;
  scene.render(breakView(end));
  scene.tick(NOW);
  assert.deepEqual(face(scene), { value: '3', unit: 'min', now: false, label: "Tornem d'aquí a uns 3 minuts" });
  scene.tick(end - 59_000);
  assert.deepEqual(face(scene), { value: '1', unit: 'min', now: false, label: "Tornem d'aquí a un minut" }, 'a minute left');
  scene.tick(end - 1000);
  assert.deepEqual(face(scene), { value: '1', unit: 'min', now: false, label: "Tornem d'aquí a un minut" }, 'the last second: still «1», never «<1»');
  scene.tick(end);
  assert.deepEqual(face(scene), { value: 'Ara', unit: null, now: true, label: 'Tornem ara!' }, 'the time is up: «Ara», breathing');
  scene.tick(end + 5 * MIN);
  assert.deepEqual(face(scene).value, 'Ara', 'overdue: still «Ara» (rounds start by hand)');
});

test('an end moved later brings the minutes back at once, and an end moved earlier «Ara» at once: nothing stale (F31)', () => {
  const scene = new IntervalScene({ random: () => 0.5, reducedMotion: () => false, box: () => ({ width: 1920, height: 1080 }) });
  const end = NOW + 3 * MIN;
  scene.render(breakView(end));
  scene.tick(end + 5 * MIN);
  assert.equal(face(scene).value, 'Ara');
  // the presenters move the end 4 minutes past now: the next frame counts again, from the new end
  const later = end + 9 * MIN;
  scene.render(breakView(later));
  scene.tick(end + 5 * MIN + 1);
  assert.deepEqual(face(scene), { value: '4', unit: 'min', now: false, label: "Tornem d'aquí a uns 4 minuts" });
  scene.tick(later - 30_000);
  assert.equal(face(scene).value, '1');
  // and back to the old end, already past: «Ara» at once
  scene.render(breakView(end));
  scene.tick(later - 29_000);
  assert.deepEqual(face(scene), { value: 'Ara', unit: null, now: true, label: 'Tornem ara!' });
});

test('F69: the ring, its minutes, a clock time, the unit and «ARA» are all drawn × 1.31, the most the room holds', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../../../../stage/stage.css', import.meta.url), 'utf8');
  const block = (selector: string): string => {
    const at = css.indexOf(`${selector} {`);
    assert.ok(at >= 0, selector);
    return css.slice(at, css.indexOf('}', at));
  };
  const ring = block('.ring.interval__ring');
  assert.match(ring, /--interval-ring-scale: 1\.31;/);
  assert.match(ring, /width: calc\(var\(--stage-ring-size\) \* var\(--interval-ring-scale\)\)/);
  // 336 px × 1.31 = 440 px: the 479 px between the timeline (its pill's drop to 149) and the sticker wall (625), less the
  // stickers' tilt, with about 15 px clear each side; 1.5 (504 px) would run into both.
  assert.ok(336 * 1.31 <= 625 - 149 - 2 * 14);
  assert.ok(336 * 1.5 > 625 - 149);
  assert.match(block('.ring.interval__ring .ring__value'), /font-size: calc\(var\(--ring-value-size\) \* var\(--interval-ring-scale\)\)/);
  assert.match(block('.ring.interval__ring .ring__value[data-long]'), /calc\(4\.5rem \* var\(--interval-ring-scale\)\)/);
  assert.match(block('.ring.interval__ring .ring__unit'), /calc\(2\.5rem \* var\(--interval-ring-scale\)\)/);
  assert.match(block(".ring.interval__ring[data-now] .ring__value[data-long]"), /calc\(7rem \* var\(--interval-ring-scale\)\)/);
});
