// A Spin starts from the covers on screen (29 Nov, F24, the user's Mac app test: «on the drumb, when a spin starts it
// replaces the covers. it should start with the same ones in the same positions visible on the start of the animation»;
// ANIMATIONS.md `drum-depart`): the last landing leaves the drum's order as the Spin starts (the solver's tiles, D237,
// unchanged), and the picture keeps it at its place until it has turned out of view (packages/rules/drum-motion.ts
// `departedView`, `DrumMotion.shown`), on the engine's drum and on a projector page that loads its snapshots alike.
import test from 'node:test';
import assert from 'node:assert/strict';
import type { DrumSnapshot } from '@quina/protocol';
import { DrumMotion, departedView } from '../../../packages/rules/drum-motion.ts';
import { cardsInView, DRUM_LOOK } from '../../stage/model/drum-look.ts';

const REACH = DRUM_LOOK.reach;

/** The cards a page shows with the drum at `position` along `cards`: each id with its offset from the window. */
const picture = (cards: readonly number[], position: number): Map<number, number> =>
  new Map(cardsInView(position, cards.length, REACH).map(({ index, offset }) => [cards[index]!, offset]));

test('a Spin starts from the covers on screen: the last landing stays at its place until it has turned out of view, with no jump', () => {
  const before = Array.from({ length: 30 }, (_, i) => 100 + i);
  for (const k of [0, 7, 29]) {
    const leaving = before[k]!;
    const after = before.filter((id) => id !== leaving);
    const from = k % after.length;
    const atRest = picture(before, k);
    for (const direction of [1, -1]) {
      let previous: Map<number, number> | null = null;
      let ended = false;
      for (let travel = 0; Math.abs(travel) <= 8; travel += direction * 0.01) {
        const position = from + travel;
        const view = departedView({ cards: before, index: k }, from, position, REACH);
        const now: Map<number, number> = view ? picture(view.cards, view.position) : picture(after, position);
        if (travel === 0) assert.deepEqual(now, atRest, 'at its start: the very picture before it');
        if (!view) ended = true;
        else assert.ok(!ended, 'once out of view it never comes back');
        if (ended) assert.ok(!now.has(leaving), 'the landing is gone once out of view');
        // Every card on screen in both frames moves less than a step; cards come and go only at the edges.
        if (previous) {
          for (const [id, offset] of now) {
            const was: number | undefined = previous.get(id);
            if (was === undefined) assert.ok(Math.abs(offset) > REACH - 0.1, `card ${id} comes in at an edge`);
            else assert.ok(Math.abs(offset - was) < 0.05, `card ${id} moves smoothly (${was} → ${offset})`);
          }
          for (const [id, offset] of previous) if (!now.has(id)) assert.ok(Math.abs(offset) > REACH - 0.1, `card ${id} leaves at an edge`);
        }
        previous = now;
      }
      assert.ok(ended, 'it ends within the first cards of travel');
    }
  }
  // A drum with every card in view keeps none (the order's own picture at once).
  assert.equal(departedView({ cards: before.slice(0, 10), index: 3 }, 3, 3, REACH), null);
});

test('the engine\'s drum and a projector page that loads its snapshots both draw the leaving landing', () => {
  const ids = Array.from({ length: 24 }, (_, i) => 40 + i);
  const cardOf = (id: number) => ({ id });
  // The engine: the drum rests on its landing; the Spin's start takes it out, the Spin starts from the next card.
  const engine = new DrumMotion({ reducedMotion: false });
  engine.setCards(ids.map(cardOf), 9);
  engine.removeCard(ids[9]!);
  engine.startSpin({ targetId: ids[2]!, startCtx: 10, landAt: 17, durationSec: 7, minLaps: 1, seed: 5 });
  const start = engine.shown(engine.motionAt(10).position, REACH);
  assert.equal(start.leaving?.id, ids[9], 'the landing is leaving');
  assert.deepEqual(picture(start.cards.map((c) => c.id), start.position), picture(ids, 9), 'from the covers on screen');
  assert.equal(engine.shown(engine.motionAt(17).position, REACH).leaving, null, 'gone by the landing');
  // A page: it rested on the landing, then the Spin's snapshot (the landing out, the motion from its call).
  const page = new DrumMotion({ reducedMotion: false });
  const snapshot = (cards: number[], rest: number, motion: DrumSnapshot['motion']): Pick<DrumSnapshot, 'cards' | 'rest' | 'selectedId' | 'motion'> => ({ cards, rest, selectedId: null, motion });
  page.load(snapshot(ids, 9, null), cardOf, (ms) => ms / 1000);
  const spin = engine.spin!;
  page.load(snapshot(engine.cards.map((c) => c.id), engine.restPosition, { solve: spin.call, kind: 'spin', targetId: ids[2]!, startMs: 10_000, landMs: 17_000 }), cardOf, (ms) => ms / 1000);
  const drawn = page.shown(page.motionAt(10).position, REACH);
  assert.equal(drawn.leaving?.id, ids[9]);
  assert.deepEqual(picture(drawn.cards.map((c) => c.id), drawn.position), picture(ids, 9));
  // A new round's drum (or anything but one card off) is no departure.
  page.load(snapshot(ids.slice(0, 20).reverse(), 0, null), cardOf, (ms) => ms / 1000);
  assert.equal(page.shown(0, REACH).leaving, null);
});
