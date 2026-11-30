// D335: without valid cards in play for the round, the console's banner «Cap cartró en joc per a aquesta quina» shows
// (a round in play or about to be shuffled) and the header's Heat meter is switched off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { roundInPlay, type ShowScene } from '@quina/protocol';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import type { CatalogCard } from '../../../../../packages/ui/data/catalog.ts';
import { heatMeterLook, noCardsWarning, type NoCardsInput } from '../../../../console/logic/no-cards.ts';
import { consoleAlert } from '../../../../console/logic/status.ts';

const lines = (first: number) => [0, 1, 2].map((l) => [0, 1, 2, 3].map((s) => first + l * 4 + s));
/** Normal cards 1–3 (two sides), especial cards 400–402 (one side). */
const card = (id: number, type: string): CatalogCard => ({
  id,
  type,
  sides: [{ side: 1, lines: lines(1) }, ...(type === 'normal' ? [{ side: 2, lines: lines(40) }] : [])],
});
const PRINTED = new Map<number, CatalogCard>([1, 2, 3].map((id) => [id, card(id, 'normal')] as const).concat([400, 401, 402].map((id) => [id, card(id, 'especial')] as const)));

const input = (over: Partial<NoCardsInput> = {}): NoCardsInput => ({ scene: 'play', intro: null, validCount: 0, inPlay: null, printed: PRINTED, ...over });

test('in a round (shuffled, in play, a Check) the engine\'s count of valid cards decides', () => {
  for (const scene of ['roundStart', 'play', 'check'] as const) {
    assert.equal(noCardsWarning(input({ scene })), true, `${scene}: none`);
    assert.equal(noCardsWarning(input({ scene, validCount: 3, inPlay: new Set([1, 2, 3]) })), false, `${scene}: some`);
    // Only the other type's numbers entered: the engine counts none valid.
    assert.equal(noCardsWarning(input({ scene, validCount: 0, inPlay: new Set([400, 401]) })), true, `${scene}: wrong type`);
  }
});

test('never outside a round: before the night, a Celebration, the Interval, the end', () => {
  for (const scene of ['before', 'celebration', 'interval', 'after'] satisfies ShowScene[]) {
    assert.equal(noCardsWarning(input({ scene })), false, scene);
  }
});

test('a round being introduced is counted by its own card type and side, from the printed cards', () => {
  const intro = (kind: 'normal' | 'special', side = 1) => ({ kind, cardType: kind === 'special' ? 'especial' : 'normal', side });
  const at = (over: Partial<NoCardsInput>) => noCardsWarning(input({ scene: 'roundStart', ...over }));
  // The engine's count is the last round's: it doesn't decide here.
  assert.equal(at({ intro: intro('normal'), validCount: 3 }), true, 'nothing entered');
  assert.equal(at({ intro: intro('normal'), validCount: 0, inPlay: new Set([1, 2]) }), false, 'normal cards for a normal round');
  assert.equal(at({ intro: intro('special'), validCount: 2, inPlay: new Set([1, 2]) }), true, 'only normal cards for the Especial');
  assert.equal(at({ intro: intro('special'), inPlay: new Set([1, 400]) }), false, 'an especial card in play');
  // A side-2 round of the especial cards (printed on one side): none count.
  assert.equal(at({ intro: { kind: 'special', cardType: 'especial', side: 2 }, inPlay: new Set([400]) }), true, 'no side 2');
  // The printed cards not loaded yet: can't tell, so no banner until the round is shuffled.
  assert.equal(at({ intro: intro('special'), inPlay: new Set([1]), printed: null }), false);
});

test('the banner is the last alert: anything more serious shows first', () => {
  const ok = { connected: true, showOnline: true, hasState: true, status: 'playing' as const };
  assert.equal(consoleAlert({ ...ok, noCards: true }), 'noCards');
  assert.equal(consoleAlert({ ...ok, noCards: false }), null);
  assert.equal(consoleAlert({ ...ok, status: 'locked', noCards: true }), 'locked');
  assert.equal(consoleAlert({ ...ok, audioStalled: true, noCards: true }), 'audioStalled');
  assert.equal(consoleAlert({ ...ok, connected: false, noCards: true }), 'disconnected');
});

test('the Heat meter: empty while no round is in play (F73), switched off without valid cards, else on', () => {
  assert.equal(heatMeterLook(false, 0), 'empty');
  assert.equal(heatMeterLook(false, 200), 'empty', 'out of play the cards are the round after\'s: no meter for them');
  assert.equal(heatMeterLook(true, 0), 'off');
  assert.equal(heatMeterLook(true, 200), 'on');
  assert.equal(heatMeterLook(true, 1), 'on');
  // On the fixtures, from an engine that says so and from one that doesn't (worked out from the scene).
  const NOW = 1_800_000_000_000;
  for (const [name, look] of [['before', 'empty'], ['roundStart', 'empty'], ['interval', 'empty'], ['afterMusic', 'empty'], ['play', 'on'], ['celebrationBingo', 'on'], ['check', 'on']] as const) {
    const s = FIXTURES[name](NOW).state;
    const { outOfPlay: _sent, ...older } = s;
    for (const state of [s, older]) assert.equal(heatMeterLook(roundInPlay(state, SAMPLE_PLAN), state.cards.validCount), look, name);
  }
});
