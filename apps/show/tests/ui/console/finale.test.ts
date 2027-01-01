// The Desgraciat's finale on the console (logic/finale.ts): the claim slot growing, the finalists' pad checking each
// number privately, the engine's refusals coming back to the pad, the Dempeus tab as the stage, «Celebrem!» as A.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ShowState } from '@quina/protocol';
import { flowOf } from '../../../../../packages/ui/flow.ts';
import { DESGRACIAT_LANDED, FINALE_FINALISTS, FIXTURE_CARDS, FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import type { CatalogCard } from '../../../../../packages/ui/data/catalog.ts';
import { CONSOLE } from '../../../../console/config.ts';
import {
  checkFinalist,
  finalePadAfterRefusal,
  finalePadCommand,
  finalePadEnter,
  finalePadKey,
  finalePadPick,
  finalePadRemove,
  finalePadSet,
  finaleRefusal,
  finaleSize,
  finaleSlot,
  finalePicks,
  finaleTabView,
  openFinalePad,
  withoutFinalist,
  type FinaleCheckContext,
} from '../../../../console/logic/finale.ts';
import { defaultAction } from '../../../../console/logic/default-action.ts';
import { nowRing } from '../../../../console/logic/now-ring.ts';
import { S } from '../../../../console/strings.ts';

const NOW = 1_800_000_000_000;
const SIZES = CONSOLE.finale.sizes;
const LIMITS = { maxDigits: 4, max: 9999, maxFinalists: CONSOLE.finale.maxFinalists };
const at = (name: string): ShowState => FIXTURES[name](NOW).state;
const lastEvent = (name: string): ShowState => {
  const e = FIXTURES[name](NOW).events?.find((x) => x.afterMs === 1500)?.event;
  assert.ok(e?.type === 'state');
  return e;
};

test('«Final a l\'escenari» has two sizes: usual above 10, grown (recommended) from 10 down (D167, D184; F75)', () => {
  assert.deepEqual([143, 21, 20, 11, 10, 2].map((n) => finaleSize(n, SIZES)), ['normal', 'normal', 'normal', 'normal', 'large', 'large']);
  assert.deepEqual(finaleSlot(at('desgraciat'), SIZES), { kind: 'start', size: 'normal', standing: 143 });
  assert.deepEqual(finaleSlot(at('desgraciatEleven'), SIZES), { kind: 'start', size: 'normal', standing: 11 });
  assert.deepEqual(finaleSlot(at('desgraciatTen'), SIZES), { kind: 'start', size: 'large', standing: 10 });
  assert.deepEqual(finaleSlot(at('desgraciatNine'), SIZES), { kind: 'start', size: 'large', standing: 9 });
  assert.deepEqual(finaleSlot(at('finale'), SIZES), { kind: 'add', enabled: true }, '«+ Finalista» once it is on');
  assert.deepEqual(finaleSlot(lastEvent('finaleWin'), SIZES), { kind: 'add', enabled: false }, 'nobody joins after the winner');
  assert.equal(finaleSlot(at('play'), SIZES), null, 'other rounds keep «Comprovar cartró»');
});

/** The round after 19 songs, with the cards the fixtures know. */
function context(patch: Partial<FinaleCheckContext> = {}) {
  const s = at('desgraciatNine');
  const cards = new Map<number, CatalogCard>(Object.values(FIXTURE_CARDS).map((c) => [c.id, c]));
  return { cards, round: s.round, standing: s.standing?.cardIds ?? null, landed: new Set(DESGRACIAT_LANDED.slice(0, 19)), ...patch };
}

test('each number entered is checked privately: standing, fallen, not printed, not of this round (D168)', () => {
  const ctx = context();
  const standing = checkFinalist(57, [], ctx);
  assert.equal(standing.verdict, 'standing');
  assert.equal(standing.songs?.length, 12);
  assert.ok(standing.songs?.every((s) => !s.landed), '✓ on all 12');
  const fallen = checkFinalist(23, [], ctx);
  assert.equal(fallen.verdict, 'fallen');
  assert.ok(fallen.songs?.some((s) => s.landed), 'its ✗ shows which songs sounded');
  assert.equal(checkFinalist(9999, [], ctx).verdict, 'unknown');
  assert.equal(checkFinalist(508, [], ctx).verdict, 'notThisRound', 'an especial card in a normal-card round');
  assert.equal(checkFinalist(57, [57], ctx).verdict, 'duplicate');
  assert.equal(checkFinalist(57, [], context({ cards: null })).verdict, 'unchecked', 'no catalogue: the engine checks');
  assert.equal(checkFinalist(57, [23], ctx).verdict, 'standing', 'eligible paper card absent from detection');
  assert.equal(checkFinalist(23, [], context({ complete: false })).verdict, 'unchecked', 'an incomplete first entry waits for the full set');
  assert.equal(checkFinalist(23, [57], context({ complete: false })).verdict, 'fallen', 'the new group cannot share this known hit');
  assert.equal(checkFinalist(23, [57], context({ complete: false, active: true })).verdict, 'unchecked', 'a late addition needs the full history');
});

test('the pad: ↵ adds a standing card, refuses the rest with its reason; «Començar final» needs 2', () => {
  const ctx = context();
  const check = (id: number, set: readonly number[]) => checkFinalist(id, set, ctx);
  const type = (pad: ReturnType<typeof openFinalePad>, n: number) => [...String(n)].reduce((p, d) => finalePadKey(p, d as '0', LIMITS), pad);
  let pad = openFinalePad('start');
  assert.equal(finalePadEnter(pad, LIMITS, check).outcome, 'empty');
  let step = finalePadEnter(type(pad, 57), LIMITS, check);
  assert.equal(step.outcome, 'added');
  pad = step.pad;
  assert.equal(finalePadCommand(pad, CONSOLE.finale.minFinalists), null, 'one is not a finale');
  step = finalePadEnter(type(pad, 23), LIMITS, check);
  assert.deepEqual([step.outcome, step.pad.refused, step.pad.digits], ['refused', 'fallen', '23'], 'it stays typed, in red');
  assert.equal(finalePadKey(step.pad, 'back', LIMITS).refused, null, 'editing clears the red');
  pad = finalePadEnter(type(finalePadKey(finalePadKey(step.pad, 'clear', LIMITS), 'clear', LIMITS), 204), LIMITS, (id, set) => ({ ...check(id, set), verdict: 'standing' })).pad;
  assert.deepEqual(finalePadSet(pad), [57, 204], 'in the order entered');
  assert.deepEqual(finalePadCommand(pad, 2), { cardIds: [57, 204] });
  assert.deepEqual(finalePadSet(finalePadRemove(pad, 57)), [204]);
  // During the finale, «+ Finalista»: the set keeps the finalists first, and needs one new number.
  const add = openFinalePad('add', [56, 34]);
  assert.equal(finalePadCommand(add, 2), null);
  assert.deepEqual(finalePadCommand({ ...add, added: [57] }, 2), { cardIds: [56, 34, 57] });
  assert.deepEqual(finalePadSet(finalePadRemove({ ...add, added: [57] }, 34)), [56, 34, 57], "the finale's own finalists leave through «Editar» only");
});

test('F76: the standing cards above the keys: a tap types the number in, ↵ adds it; finalists gold and never tapped again', () => {
  const ctx = context();
  const standing = ctx.standing;
  assert.deepEqual(standing, [34, 55, 56, 57, 72, 81, 99, 140, 184], 'the fixture: 9 stand');
  const check = (id: number, set: readonly number[]) => checkFinalist(id, set, ctx);
  let pad = openFinalePad('start');
  assert.deepEqual(finalePicks(pad, standing).map((p) => p.cardId), standing, 'in number order, none added');
  assert.ok(finalePicks(pad, standing).every((p) => !p.added && !p.removable));
  // A tap only fills the field (the user's «tap and autofill»); ↵ checks it as a typed number.
  pad = finalePadPick(pad, 57);
  assert.deepEqual([pad.digits, pad.added], ['57', []], 'typed in, not added yet');
  const step = finalePadEnter(pad, LIMITS, check);
  assert.deepEqual([step.outcome, step.pad.digits, step.pad.added, step.pad.shown?.verdict], ['added', '', [57], 'standing']);
  pad = step.pad;
  const picks = finalePicks(pad, standing);
  assert.deepEqual(picks.map((p) => p.cardId), standing, 'nothing moves: the finalist keeps its place');
  assert.deepEqual(picks.find((p) => p.cardId === 57), { cardId: 57, added: true, removable: true });
  // A tap after a refusal clears the red.
  assert.equal(finalePadPick({ ...pad, digits: '23', refused: 'fallen' }, 34).refused, null);
  // A finalist entered by the keys that isn't listed (no catalogue, or it fell meanwhile) still shows, in order.
  assert.deepEqual(finalePicks({ ...pad, added: [57, 60] }, standing).map((p) => [p.cardId, p.added]).filter(([, a]) => a), [[57, true], [60, true]]);
  // Above 60 standing the engine sends no list: only the finalists, as entered by the keys.
  assert.deepEqual(finalePicks({ ...pad, added: [204, 57] }, null).map((p) => p.cardId), [57, 204]);
  assert.deepEqual(finalePicks(openFinalePad('start'), null), []);
  // «+ Finalista» during the finale: the finale's own finalists are added, and leave only through «Editar» (D183).
  const add = { ...openFinalePad('add', [56, 34]), added: [72] };
  assert.deepEqual(
    finalePicks(add, standing).filter((p) => p.added),
    [{ cardId: 34, added: true, removable: false }, { cardId: 56, added: true, removable: false }, { cardId: 72, added: true, removable: true }],
  );
  assert.equal(S.finale.pick(57), 'Escriu el #57', 'its name holds the number it shows');
  assert.equal(S.finale.picksTitle(9), 'Dempeus · 9');
});

test("the engine's refusals of `finale` come back to the pad, privately, with the pad's reasons", () => {
  assert.deepEqual(finaleRefusal('invalid', 'already fallen: 23,88'), { refusal: 'fallen', cardIds: [23, 88] });
  assert.deepEqual(finaleRefusal('invalid', 'not a card of this round: 508'), { refusal: 'notThisRound', cardIds: [508] });
  assert.deepEqual(finaleRefusal('invalid', "a fallen finalist can't come back: 7"), { refusal: 'comeBack', cardIds: [7] });
  assert.deepEqual(finaleRefusal('unknownCard', '9999'), { refusal: 'unknown', cardIds: [9999] });
  assert.equal(finaleRefusal('invalid', 'a finale starts with two finalists or more'), null, 'anything else is a toast');
  assert.equal(finaleRefusal('wrongScene', null), null);
  const sent = { ...openFinalePad('start'), added: [57, 23, 204] };
  const back = finalePadAfterRefusal(sent, { refusal: 'fallen', cardIds: [23] });
  assert.deepEqual([back.added, back.digits, back.refused], [[57, 204], '23', 'fallen']);
  for (const r of ['fallen', 'unknown', 'notThisRound', 'comeBack'] as const) assert.ok(S.finale.refusal[r]);
  assert.equal(S.finale.refusal.fallen, 'Ja ha caigut');
  assert.equal(S.finale.refusal.unknown, 'Aquest cartró no existeix');
  assert.equal(S.finale.refusal.notThisRound, "No és d'aquesta quina");
});

test('the Dempeus tab as the stage: on stage, a fall shown until the Spin, «Salvats!», the winner', () => {
  const cards = new Map(Object.values(FIXTURE_CARDS).map((c) => [c.id, c]));
  const start = finaleTabView(at('finale').finale!, at('finale'), cards, false);
  assert.deepEqual([start.count, start.word, start.saved, start.fallenShown, start.winner], [8, 'onStage', false, false, null]);
  assert.deepEqual(start.spots.map((s) => s.cardId), [...FINALE_FINALISTS]);
  assert.deepEqual(finaleTabView(at('finale').finale!, at('finale'), cards, true).spots.map((s) => s.cardId), [...FINALE_FINALISTS].reverse(), '«Al revés»');
  const fallen = at('finaleFallen');
  const view = finaleTabView(fallen.finale!, fallen, cards, false);
  assert.deepEqual([view.count, view.word, view.fallenShown], [5, 'standing', true]);
  assert.deepEqual(view.spots.filter((s) => s.fate === 'fallen').map((s) => s.cardId), [99, 140, 184]);
  const spun = finaleTabView(fallen.finale!, { ...fallen, status: 'transition' }, cards, false);
  assert.equal(spun.spots.length, 5, 'the next Spin clears them');
  const win = lastEvent('finaleWin');
  assert.equal(finaleTabView(win.finale!, win, cards, false).winner, 57);
  assert.deepEqual(withoutFinalist(at('finale').finale!, 99), FINALE_FINALISTS.filter((id) => id !== 99));
});

test('«Salvats!» on the tab needs the cards: two left, the landing on both, until the next Spin', () => {
  const saved = lastEvent('finaleSaved');
  // The fixtures' catalogue lacks #56 and #81: no guess.
  assert.equal(finaleTabView(saved.finale!, saved, new Map(), false).saved, false);
  const songs = (id: number, extra: number[]): CatalogCard => ({ id, type: 'normal', sides: [{ side: 1, lines: [[36, ...extra.slice(0, 3)], extra.slice(3, 7), extra.slice(7, 11)] }] });
  const cards = new Map([[56, songs(56, [8, 48, 51, 71, 3, 15, 16, 46, 1, 67, 73])], [81, songs(81, [4, 5, 42, 44, 1, 22, 49, 58, 13, 31, 37])]]);
  assert.equal(finaleTabView(saved.finale!, saved, cards, false).saved, true);
  assert.equal(finaleTabView(saved.finale!, { ...saved, status: 'transition' }, cards, false).saved, false);
});

test('A stays «Següent» in the finale (D187) and becomes «Celebrem!» once one is left; the pad\'s A starts it', () => {
  const input = (state: ShowState, extra: Partial<Parameters<typeof defaultAction>[0]> = {}) =>
    defaultAction({ state, flow: flowOf(state), nowMs: NOW, plan: null, nextEnabled: true, can: () => true, ...extra });
  assert.equal(input(at('desgraciatNine'))?.control, 'next', 'A never opens the finale');
  assert.equal(input(at('finale'))?.control, 'next');
  const win = lastEvent('finaleWin');
  assert.deepEqual(input(win)?.command, { cmd: 'finaleCue' });
  assert.equal(input({ ...win, finale: { ...win.finale!, cued: true } })?.control, 'next');
  assert.equal(input(at('desgraciatNine'), { finalePad: { command: null } }), null);
  assert.deepEqual(input(at('desgraciatNine'), { finalePad: { command: { cardIds: [57, 81] } } })?.command, { cmd: 'finale', args: { cardIds: [57, 81] } });
  const ring = nowRing({ state: win, flow: flowOf(win), nowMs: NOW, lastSec: 3 });
  assert.equal(ring.state, 'finaleWinner');
  assert.equal(S.finale.celebrateNote(57), 'el #57 guanya · prem quan acabeu de parlar', 'the big button names the winner (no chip under the song: Q30)');
});

test('the keypad checks shared saves with the chosen finalists, including a paper card entered first', () => {
  const cards = new Map<number, CatalogCard>();
  for (const id of [1, 2, 3, 4, 5]) {
    cards.set(id, { id, type: 'normal', sides: [{ side: id === 5 ? 2 : 1, lines: [[id === 4 ? 8 : 7, 9]] }] });
  }
  const ctx = context({ cards, landed: new Set([7]) });
  const check = (id: number, set: readonly number[]) => checkFinalist(id, set, ctx);
  assert.equal(check(3, [1, 2]).verdict, 'standing');
  assert.equal(check(3, [4]).verdict, 'fallen');
  assert.equal(check(5, [1, 2]).verdict, 'notThisRound');
  let pad = openFinalePad('start');
  for (const id of [3, 1, 2]) {
    const step = finalePadEnter(finalePadPick(pad, id), LIMITS, check);
    assert.equal(step.outcome, 'added');
    pad = step.pad;
  }
  assert.deepEqual(finalePadCommand(pad, 2), { cardIds: [3, 1, 2] });
  const late = context({ cards, landed: new Set([8, 7]) });
  assert.equal(checkFinalist(3, [1, 2, 4], late).verdict, 'standing', 'the earlier fall leaves everyone sharing the next hit');
  assert.equal(checkFinalist(4, [1, 2], late).verdict, 'fallen');
});
