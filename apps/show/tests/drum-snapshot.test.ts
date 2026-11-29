// The `drum` snapshot (D348): on the real machine, Spin after Spin, with a cancel, a Back, a Suspense held and
// released, a Spin turned Suspense and backed out, and Panic, the engine's drum (its DrumMotion driven by the core's own
// drumEffect) sends a snapshot on every change; a page that solves each snapshot's call again, from the JSON alone,
// gets the engine's very motion, lands on the same tile at the same time, and on a Spin at the machine's own landAtMs.
import assert from 'node:assert/strict';
import { type DrumSnapshot, type EventOf } from '@quina/protocol';
import { dataTest } from './support/data.ts';
import { setup } from './support/harness.ts';
import { FLOW } from '../engine/src/config.ts';
import type { Effect } from '../engine/src/show/show.ts';
import { positionAt } from '../engine/src/wheel/solver.ts';
import { DrumMotion, solveMotion } from '../../../packages/rules/drum-motion.ts';
import { drumEffect, drumSnapshot } from '../engine/src/runtime/drum.ts';
import { seededRandom } from '../engine/src/rng.ts';

const mod = (a: number, n: number) => ((a % n) + n) % n;
/** The output latency the audible clock runs behind the context's (the page's is about this). */
const LATENCY_SEC = 0.03;

dataTest('every drum change sends the whole drum, and a page that solves it again lands on the same tile at the same time', () => {
  const h = setup({ shuffled: false, seed: 5, settings: { autoAdvance: false, pace: 22 } });
  const drum = new DrumMotion({ reducedMotion: false });
  const seeds = seededRandom(99);
  /** Each snapshot, the engine's motion then, and the Spins the machine announced in the same batch of effects. */
  const snapshots: { snapshot: DrumSnapshot; spin: DrumMotion['spin']; announced: EventOf<'transition.scheduled'>[] }[] = [];
  let seen = 0;
  /** The core's run loop for the drum: each new effect's drum part, then its snapshot (as JSON, as a page gets it). */
  const engine = () => {
    const batch = h.log.slice(seen) as Effect[];
    const announced = batch.flatMap((e) => (e.type === 'emit' && e.message.type === 'transition.scheduled' ? [e.message] : []));
    for (const effect of batch) {
      const audible = () => h.clock.t - LATENCY_SEC;
      const { changed } = drumEffect(drum, effect, { audible, cards: (ids) => ids.map((id) => ({ id })), seed: () => Math.floor(seeds() * 2 ** 32) });
      if (!changed) continue;
      const snapshot = JSON.parse(JSON.stringify(drumSnapshot(drum, h.env.toEpochMs, h.env.nowMs()))) as DrumSnapshot;
      snapshots.push({ snapshot, spin: drum.spin, announced });
    }
    seen = h.log.length;
  };
  /** The page's frame: the engine's drum lands and ends its motions as the page draws them. */
  const frames = (seconds: number) => {
    const end = h.clock.t + seconds;
    while (h.clock.t < end - 1e-9) {
      h.advance(1 / 60);
      engine();
      drum.advance(h.clock.t - LATENCY_SEC);
    }
  };
  const playing = (position: number) => {
    for (let n = 0; n < 60 * 60 && !(h.show.position === position && h.show.status === 'playing'); n++) frames(1 / 60);
    assert.equal(h.show.status, 'playing');
  };
  h.send('unlock');
  h.send('roundIntro');
  h.send('newRound');
  engine();
  frames(FLOW.shuffleSec + 0.1);
  h.send('next');
  playing(0);
  h.send('next');
  playing(1);
  // A Spin cancelled by Back: the card comes back, the drum brakes and glides onto it.
  h.send('next');
  frames(1.2);
  h.send('back');
  frames(3);
  h.send('next');
  playing(2);
  // Back while a song plays: the landing before comes back.
  h.send('back');
  frames(2.5);
  // A Suspense held (the drum coasts, then hovers over teased songs), then released: it brakes onto the card at T.
  h.send('suspense');
  frames(12);
  h.send('suspense', { on: false });
  playing(2);
  // A Spin turned Suspense, then backed out; then Panic.
  h.send('next');
  frames(0.6);
  h.send('suspense');
  frames(3);
  h.send('suspense', { on: false, cancel: true });
  frames(2);
  h.send('panic');
  engine();

  const kinds = new Set(snapshots.flatMap(({ snapshot }) => (snapshot.motion ? [snapshot.motion.solve.solver] : [])));
  for (const solver of ['spin', 'return', 'turn', 'coast', 'hover', 'landingBrake']) assert.ok(kinds.has(solver as never), `a ${solver} was sent`);
  assert.equal(snapshots.at(-1)?.snapshot.motion, null, 'Panic: no motion');
  assert.ok(Number.isInteger(snapshots.at(-1)?.snapshot.rest), 'frozen on a whole card');

  let landings = 0;
  for (const [k, { snapshot, spin, announced }] of snapshots.entries()) {
    const label = `snapshot ${k} (${snapshot.motion?.solve.solver ?? 'at rest'})`;
    assert.equal(snapshot.type, 'drum');
    assert.equal(snapshot.motion === null, spin === null, `${label}: a motion when the engine has one`);
    if (!snapshot.motion || !spin) continue;
    // The page solves the call again, from the snapshot alone: the engine's very samples.
    const resolved = solveMotion(snapshot.motion.solve);
    assert.deepEqual(resolved.positions, spin.solution.positions, `${label}: the same motion`);
    assert.equal(resolved.traveled, spin.solution.traveled);
    assert.equal(snapshot.motion.startMs, h.env.toEpochMs(spin.startCtx));
    assert.equal(snapshot.motion.landMs, h.env.toEpochMs(spin.landAt));
    const { targetId, startMs, landMs } = snapshot.motion;
    if (targetId == null) continue;
    // At landMs the page's drum is on the target's tile, as the engine's is at its landAt.
    const n = snapshot.cards.length;
    const pageTile = snapshot.cards[mod(Math.round(positionAt(resolved, (landMs - startMs) / 1000)), n)];
    assert.equal(pageTile, targetId, `${label}: the page lands on the target`);
    assert.equal(snapshot.cards[mod(Math.round(positionAt(spin.solution, spin.landAt - spin.startCtx)), n)], targetId, `${label}: as the engine does`);
    // A Spin (or a released Suspense's brake) lands when the machine said it would: its transition.scheduled.
    if (snapshot.motion.kind !== 'spin') continue;
    const spinOf = announced.find((e) => e.drum.targetId === targetId);
    assert.ok(spinOf, `${label}: announced`);
    assert.ok(Math.abs(spinOf.landAtMs - landMs) < 1, `${label}: at the announced landAtMs (${spinOf.landAtMs} vs ${landMs})`);
    landings++;
  }
  assert.ok(landings >= 5, `the Spins and the released Suspense land when announced (${landings})`);
});
