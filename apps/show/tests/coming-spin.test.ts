// F17: the coming Spin the state publishes (`comingSpin`, the console's «+N s») is the Spin its press then plays. The
// engine plans it ahead with the seed the press will use (show.ts previewSpin), so a press, by auto-advance or by hand,
// lands where the state said, whatever recipe it plays.
import { dataTest as test } from './support/data.ts';
import assert from 'node:assert/strict';
import type { RecipeId, ShowState } from '@quina/protocol';
import { setup, type Harness } from './support/harness.ts';
import type { Effect, EffectOf } from '../engine/src/show/show.ts';

const TICK = 0.025;
const started = (out: readonly Effect[]): EffectOf<'startTransition'> | undefined => out.find((e): e is EffectOf<'startTransition'> => e.type === 'startTransition');
const lastState = (log: readonly Effect[]): ShowState | null => {
  for (let i = log.length - 1; i >= 0; i--) {
    const e = log[i];
    if (e.type === 'emit' && e.message.type === 'state') return e.message;
  }
  return null;
};
/** Where the published landings say a press at `t` lands (the console's reading, now-ring.ts comingSpinSec). */
const landsAt = (lands: readonly { from: number; T: number }[], t: number) => (lands.findLast((l) => l.from <= t + 1e-9) ?? lands[0]).T;

/** The state's copy (epoch ms) says what the machine's does (context seconds). */
function samePublished(h: Harness): void {
  const coming = h.show.comingSpin;
  const state = lastState(h.log);
  assert.ok(state, 'a state was sent');
  if (!coming) return assert.equal(state.comingSpin ?? null, null);
  const ms = (t: number) => h.env.toEpochMs(t);
  assert.deepEqual(state.comingSpin, { pressAtMs: coming.pressAt == null ? null : ms(coming.pressAt), lands: coming.lands.map((l) => ({ fromMs: ms(l.from), landAtMs: ms(l.T) })) });
}

test('F17: auto-advance lands its Spin where the state said, from the press the state said', () => {
  const h = setup({ seed: 17, settings: { autoAdvance: true } });
  h.send('unlock');
  h.send('next');
  const recipes = new Set<string>();
  let checked = 0;
  for (let n = 0; n < 40_000 && checked < 25; n++) {
    const before = h.show.comingSpin;
    const out = h.advance(TICK);
    const spin = started(out);
    if (!spin || !before || h.show.position < 1) continue;
    // The press came at auto-advance's time (within a tick) and lands where the preview said.
    assert.ok(before.pressAt != null, 'auto-advance had its press');
    const pressedAt = h.clock.t; // the tick it pressed in
    assert.ok(pressedAt >= before.pressAt - 1e-9 && pressedAt - before.pressAt <= TICK + 1e-9, `pressed at ${pressedAt}, said ${before.pressAt}`);
    assert.ok(Math.abs(spin.plan.T - before.lands[0].T) < 1e-3, `${spin.plan.recipe}: landed at ${spin.plan.T}, said ${before.lands[0].T}`);
    recipes.add(spin.plan.recipe);
    checked++;
  }
  assert.ok(checked >= 20, `${checked} auto-advanced Spins checked`);
  assert.ok(recipes.size >= 4, `recipes: ${[...recipes].join(' ')}`);
});

test('F17: a press by hand lands where the state said for a press then, across recipes; the landings ahead move with the song', () => {
  const h = setup({ seed: 5, settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing' && h.show.current != null);
  const forced: (RecipeId | null)[] = [null, 'R1', 'R2', 'R4', 'R5', 'R6', 'R7', 'D1', 'D2', 'D3', 'D7', 'D8', 'D20', null, 'R10', null];
  const recipes = new Set<string>();
  let moved = 0;
  forced.forEach((recipe, k) => {
    // Some time into the song, the recipe forced (the preview takes it in at the next tick), then the press.
    h.advance(3 + ((k * 2.3) % 9));
    if (recipe) h.send('overrideNextRecipe', { recipe });
    h.advance(TICK);
    const coming = h.show.comingSpin;
    assert.ok(coming && coming.pressAt == null, `press ${k + 1}: a press now's landings published`);
    samePublished(h);
    if (coming.lands.length > 1) moved++;
    const expected = landsAt(coming.lands, h.clock.t);
    const spin = started(h.send('next'));
    assert.ok(spin, `press ${k + 1} started a Spin`);
    assert.ok(Math.abs(spin.plan.T - expected) < 1e-3, `press ${k + 1} (${spin.plan.recipe}): landed at ${spin.plan.T}, said ${expected}`);
    recipes.add(spin.plan.recipe);
    assert.equal(h.show.comingSpin, null, 'none while the Spin runs');
    h.until(() => h.show.status === 'playing' && h.show.transition == null);
  });
  assert.ok(recipes.size >= 8, `recipes: ${[...recipes].join(' ')}`);
  assert.ok(moved >= forced.length / 2, 'a press now lands later as the song plays: its landings ahead change');
});

test('F17: the landings ahead stay right as the song plays, so a steady song needs no new state for them', () => {
  const h = setup({ seed: 6, settings: { autoAdvance: false } });
  h.send('unlock');
  h.send('next');
  h.until(() => h.show.status === 'playing' && h.show.current != null);
  h.advance(2);
  const published = h.show.comingSpin;
  assert.ok(published && published.lands.length > 2, 'several landings ahead');
  // For 40 s every tick's press would land where the published landings say, and they stay the same object.
  for (let n = 0; n < 40 / TICK; n++) {
    h.advance(TICK);
    assert.equal(h.show.comingSpin, published, `still right at ${h.clock.t.toFixed(3)} s`);
  }
});
