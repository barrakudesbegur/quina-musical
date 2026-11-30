// The Break as the user approved it (D359: board Projector-Descans-D342, the price about 50 % larger): the night's
// timeline at the top in its three states (a short break, the long Descans, before the Especial), the countdown ring
// with no frame, the card's price per round from card-types.json (D61), the two-row sticker wall, and no title, no round
// name and no ninos (D333, D339).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { defaultCardType } from '@quina/protocol';
import { flowOf, type FlowState } from '../../../../../packages/ui/flow.ts';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { parseCards } from '../../../../../packages/ui/data/catalog.ts';
import { readPrintedCardTypes } from '../../../../../packages/ui/data/card-types.ts';
import { STAGE } from '../../../../stage/config.ts';
import { breakTimeline, timelineLayout, type BreakTimeline } from '../../../../stage/model/break-timeline.ts';
import { stageView } from '../../../../stage/view.ts';

const NOW = 1_800_000_000_000;

/** A state made here by hand (another intro, another Break's round after) as an engine with no `outOfPlay` sends it: the
 * stage then reads the intro and the Break as it always has (F73, protocol outOfPlayOf). */
const older = (s: FlowState): FlowState => {
  const { outOfPlay: _sent, ...rest } = s;
  return rest;
};
const STAGE_DIR = new URL('../../../../stage/', import.meta.url);
const CSS = readFileSync(new URL('stage.css', STAGE_DIR), 'utf8');
const INTERVAL = readFileSync(new URL('render/interval.ts', STAGE_DIR), 'utf8');
const RING_DOM = readFileSync(new URL('../../packages/ui/components/ring-dom.ts', STAGE_DIR), 'utf8');

/** The stage.css rule with exactly this selector. */
function rule(selector: string): string {
  let at = CSS.indexOf(`\n${selector} {`);
  while (at > 0 && CSS[at - 1] === ',') at = CSS.indexOf(`\n${selector} {`, at + 1);
  assert.ok(at >= 0, `no rule ${selector}`);
  return CSS.slice(at, CSS.indexOf('}', at));
}

/** This year's night (D192): Quines 1–5, the Desgraciat, the Descans with the throw (10 minutes), Quines 6–10, the
 * Especial; card-types.json's prices as apps/cards writes them (D69). */
const PLAN = (() => {
  const kinds: Record<number, 'desgraciat' | 'special'> = { 6: 'desgraciat', 12: 'special' };
  const normal = SAMPLE_PLAN.rounds.find((r) => r.kind === 'normal')!;
  const rounds = Array.from({ length: 12 }, (_, i) => {
    const kind = kinds[i + 1] ?? 'normal';
    return { ...normal, number: i + 1, kind, cardType: defaultCardType(kind), side: i + 1 > 6 ? 2 : 1, line: kind === 'desgraciat' ? [] : normal.line };
  });
  return { ...SAMPLE_PLAN, rounds, schedule: { ...SAMPLE_PLAN.schedule, intervalMinutes: 3, throws: [{ afterRound: 6, minutes: 10 }] } };
})();
const TYPES = readPrintedCardTypes([
  { type: 'normal', name: 'Cartró normal', shortName: 'Normal', color: '#cfe8ff', title: '', priceCents: 150, priceRule: 'perRegularRound', sides: [{ side: 1, pool: '1', label: '1–5', checkLabel: 'Normal 1–5' }, { side: 2, pool: '2', label: '6–10', checkLabel: 'Normal 6–10' }] },
  { type: 'especial', name: 'Cartró especial', shortName: 'Especial', color: '#ffd9e8', title: '', priceCents: 500, priceRule: 'fixed', sides: [{ side: 1, pool: '1', label: 'Desgraciat', checkLabel: 'Desgraciat' }, { side: 2, pool: '2', label: 'Quina Especial', checkLabel: 'Especial' }] },
]);
const CATALOG = { ...parseCards([]), cardTypes: TYPES };

/** The projector's Break before plan round `nextRound`. */
function breakBefore(nextRound: number) {
  const base = FIXTURES.interval(NOW).state;
  const state: FlowState = older({ ...base, round: { ...base.round, number: nextRound - 1 }, interval: { sinceMs: NOW - 40_000, nextRound, guideEndMs: NOW + 140_000 } });
  const view = stageView(state, flowOf(state), PLAN, CATALOG);
  if (view.body.scene !== 'interval') return assert.fail('not interval');
  return view.body;
}

const states = (t: BreakTimeline) => t.balls.map((b) => b.state[0]).join('');
const faces = (t: BreakTimeline) => t.balls.map((b) => b.quina ?? (b.kind === 'special' ? '★' : '☹'));
const SIZES = STAGE.break.timeline;

test("the timeline: a ball per round in the plan's order, its Quina number; the Desgraciat's face and the Especial's star", () => {
  const t = breakTimeline(PLAN, 4)!;
  assert.deepEqual(faces(t), [1, 2, 3, 4, 5, '☹', 6, 7, 8, 9, 10, '★']);
  assert.deepEqual(t.balls.map((b) => b.label).slice(4, 7), ['Quina 5', 'Quina del Desgraciat', 'Quina 6']);
  assert.equal(t.balls.at(-1)!.label, 'Quina Especial');
  assert.deepEqual(t.balls.filter((b) => b.longGapAfter).map((b) => b.number), [6], 'the wide gap: after the Desgraciat, the Descans with the throw');
  assert.equal(breakTimeline(null, 4), null, 'no plan, no timeline');
});

test('a short break (before Quina 4): the played balls in the pill, the coming one white, the pill ending halfway to it', () => {
  const t = breakBefore(4).timeline!;
  assert.equal(states(t), 'dddntttttttt');
  assert.equal(t.pillEnd, 'half');
  const l = timelineLayout(t, SIZES);
  // the board's geometry: 84 px balls 22 px apart, 120 px after the Desgraciat, the pill 8 px round them
  assert.deepEqual(l.x.slice(0, 7), [8, 114, 220, 326, 432, 538, 742]);
  assert.equal(l.width, 8 + 12 * 84 + 10 * 22 + 120 + 8);
  assert.deepEqual(l.pill, { left: 0, width: 220 + 84 + 11 });
  assert.equal(l.lines.length, 11);
  assert.deepEqual(l.lines[5], { left: 538 + 84, width: 120 });
  // before Quina 5: one more ball in it
  assert.deepEqual(timelineLayout(breakBefore(5).timeline!, SIZES).pill, { left: 0, width: 326 + 84 + 11 });
});

test('the long Descans (before Quina 6): the pill wraps the played Desgraciat and stops, the wide gap clear', () => {
  const t = breakBefore(7).timeline!;
  assert.equal(states(t), 'ddddddnttttt');
  assert.equal(t.balls[5].kind, 'desgraciat');
  assert.equal(t.pillEnd, 'ball');
  const l = timelineLayout(t, SIZES);
  assert.deepEqual(l.pill, { left: 0, width: 538 + 84 + 8 }, 'round the Desgraciat ball and no further');
  assert.ok(l.pill!.width < l.x[6] - 100, 'the gap to Quina 6 stays clear');
});

test('before the Especial: Quines 1–10 and the Desgraciat played, the pill halfway to the star', () => {
  const t = breakBefore(12).timeline!;
  assert.equal(states(t), 'dddddddddddn');
  assert.equal(t.pillEnd, 'half');
  const l = timelineLayout(t, SIZES);
  assert.deepEqual(l.pill, { left: 0, width: l.x[10] + 84 + 11 });
});

test("the price per round (D61, D69): 1,50 € a regular round left, the coming one included; the Especial's fixed 5 €", () => {
  assert.equal(breakBefore(4).price?.cents, 1050, 'before Quina 4: seven regular rounds left');
  assert.equal(breakBefore(5).price?.cents, 900);
  assert.equal(breakBefore(7).price?.cents, 750, 'the long Descans: five left, the Desgraciat never counts');
  assert.equal(breakBefore(12).price?.cents, 500, 'before the Especial: the special card');
  // from card-types.json through the shared helper, never written in the stage
  assert.match(INTERVAL, /priceLabel\(body\.price\.cents\)/);
  assert.doesNotMatch(INTERVAL, /\d,\d\d €|1050|150\b/);
});

test("the price's number and «CARTRÓ» under it: one ink-stroked Londrina, one size, 50 % larger than the board's 132 px (D342, D359)", () => {
  assert.match(rule('.scene--interval'), /--interval-price-size: 12\.375rem;/, '198 px');
  const both = rule('.interval__price-value,\n.interval__price-word');
  for (const piece of ['font-family: var(--font-display)', 'font-size: var(--interval-price-size)', 'text-transform: uppercase']) assert.ok(both.includes(piece), piece);
  assert.match(rule('.interval__price-value'), /color: var\(--color-accent\)/);
  assert.match(rule('.interval__price-word'), /color: var\(--color-white\)/);
});

test('no title, no round name, no ninos; the countdown ring with no frame; the sponsors as the two-row sticker wall', () => {
  for (const gone of ['interval__title', 'interval__plate', 'ninosFor', 'stickerImage', 'SponsorStrip', 'CountdownChip', 'MiniCard']) {
    assert.ok(!INTERVAL.includes(gone), gone);
  }
  assert.ok(!('interval' in STAGE.stickers), 'no ninos for the Break');
  const body = breakBefore(4);
  assert.ok(!('plate' in body), 'no «Següent» plate');
  assert.doesNotMatch(RING_DOM, /ring__plate|ring__hub/, 'the ring alone: no plate, no hub');
  assert.match(INTERVAL, /new StickerWallDom\(\s*\{ rows: 2,/);
  assert.match(INTERVAL, /wallSeed\(body\.nextRound\.number\)/, "a round's own shuffle");
  assert.match(INTERVAL, /this\.wall\.tick\(nowMs\)/);
});
