// The Check on the projector, paced by the presenters: grid from the card, each revealed song's state from its
// timestamps, the result only from the cue, a review, a step back, and the failed result.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { type CheckInfo, type ClaimInfo, type ClaimStatus } from '@quina/protocol';
import {
  CARD_ROWS,
  cardTypeBadge,
  checkCells,
  checkReveal,
  checkTypeOk,
  firstMiss,
  gridKey,
  isFailed,
  plaqueSpot,
  readCheck,
  shownCheck,
  stepMark,
  typeMarkAt,
  typeReveal,
  verdictOf,
  type CheckStepView,
  type CheckVerdict,
} from '../../../../stage/model/check.ts';
import { checkResultDetail, checkResultTitle, STAGE_TEXT } from '../../../../stage/strings.ts';
import { S } from '../../../../player/strings.ts';
import { UNKNOWN_CARD_TYPE_COLOR, knownCardTypes, readPrintedCardTypes } from '../../../../../packages/ui/data/card-types.ts';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { roundTitle } from '../../../../../packages/ui/plan.ts';

const card = { id: 57, type: 'normal', lines: [[5, 14, 64, 75], [15, 18, 60, 69], [2, 62, 16, 20]] };
const steps: CheckStepView[] = [2, 62, 16, 20].map((songId, i) => ({ songId, landed: songId !== 20, atMs: 1000 + i * 3000, durationMs: 2500 }));
const title = (id: number) => `T${id}`;
/** What checkReveal reads, revealing `steps` (not under review, no step back) with the result `verdict`. */
const revealOf = (revealed: CheckStepView[], verdict: CheckVerdict | null = null) => ({ steps: revealed, verdict, reviewing: false, reviewSinceMs: null, replay: null, startAtMs: 0 });

test('the grid is the card, 3 × 4, each song of the row linked to its place in the reveal order', () => {
  for (const revealed of [steps, steps.slice(0, 2), []]) {
    const cells = checkCells(card, revealed, 2, title);
    assert.equal(cells.length, 12);
    assert.deepEqual(cells.slice(8).map((c) => [c.songId, c.row, c.col, c.step]), [[2, 2, 0, 0], [62, 2, 1, 1], [16, 2, 2, 2], [20, 2, 3, 3]], 'the same grid whatever is revealed');
    assert.ok(cells.slice(0, 8).every((c) => c.step === null));
    assert.equal(cells[0].title, 'T5');
  }
  assert.equal(gridKey(checkCells(card, [], 2, title)), gridKey(checkCells(card, steps, 2, title)), 'a reveal never redraws the grid');
  const bingo = checkCells(card, [], null, title);
  assert.deepEqual(bingo.map((c) => c.step), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], 'a Bingo: card order');
});

test('without the card (or a card that lacks the revealed songs): only the revealed songs', () => {
  for (const c of [null, { ...card, lines: [[1, 1, 1, 1], [1, 1, 1, 1], [1, 1, 1, 1]] }]) {
    const cells = checkCells(c, steps, 2, title);
    assert.deepEqual(cells.map((x) => [x.row, x.col, x.step]), [[2, 0, 0], [2, 1, 1], [2, 2, 2], [2, 3, 3]]);
  }
  assert.deepEqual(checkCells(null, [], 2, title), [], 'nothing revealed, nothing known');
  const bingo = checkCells(null, [...steps, ...steps, ...steps], null, title);
  assert.deepEqual(bingo.map((x) => x.row), [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2]);
});

test('a revealed song plays from its time, and its mark stamps when the snippet ends; no result before the cue', () => {
  assert.deepEqual(checkReveal(revealOf(steps), 999).steps, ['pending', 'pending', 'pending', 'pending']);
  const playing = checkReveal(revealOf(steps), 1000);
  assert.deepEqual(playing.steps, ['playing', 'pending', 'pending', 'pending']);
  assert.equal(playing.playing, 0);
  assert.deepEqual(checkReveal(revealOf(steps), 3500).steps, ['landed', 'pending', 'pending', 'pending']);
  assert.equal(checkReveal(revealOf(steps), 3500).playing, null);
  assert.deepEqual(checkReveal(revealOf(steps), 12500).steps, ['landed', 'landed', 'landed', 'missed']);
  assert.equal(checkReveal(revealOf(steps), 99999).result, null, 'every song marked, still no result: it waits for the cue');
  assert.equal(checkReveal(revealOf(steps, 'incomplete'), 12500).result, 'incomplete');
  assert.deepEqual(checkReveal(revealOf(steps, 'incomplete'), 10000).steps, ['landed', 'landed', 'landed', 'missed'], 'at the cue every mark shows');
  assert.deepEqual(checkReveal(revealOf([]), 0), { steps: [], playing: null, replaying: null, result: null });
});

test('a suspense of any length shows no mark until the show has said how it ended, then on time or at an early press', () => {
  for (const [landed, durationMs] of [[true, 1500], [false, 1500], [true, 4800], [false, 4800]] as const) {
    const step = { ...steps[0], landed, durationMs };
    const end = step.atMs + step.durationMs;
    for (const markAt of ['start', 'end'] as const) {
      const current = revealOf([step]);
      const beating = revealOf([{ ...step, suspense: { heartbeatsMs: [0, 500, 1000], answered: false } }]);
      for (const at of [step.atMs, end - 1, end + 500]) assert.deepEqual(checkReveal(beating, at, markAt), { steps: ['playing'], playing: 0, replaying: null, result: null });
      const expected = landed ? 'landed' : 'missed';
      assert.deepEqual(checkReveal(current, end, markAt).steps, [expected]);
      const skipped = revealOf([{ ...step, durationMs: 0 }]);
      assert.deepEqual(checkReveal(skipped, step.atMs, markAt).steps, [expected]);
    }
  }
});

test('marking at the start is a setting', () => {
  assert.deepEqual(checkReveal(revealOf(steps), 1000, 'start').steps, ['landed', 'pending', 'pending', 'pending']);
});

test('the result comes from the cue only; the finding just shapes its look', () => {
  for (const outcome of ['complete', 'incomplete', 'wrongType'] as const) assert.equal(verdictOf(outcome, null), null, outcome);
  assert.equal(verdictOf('complete', 'pass'), 'complete');
  assert.equal(verdictOf('incomplete', 'fail'), 'incomplete');
  assert.equal(verdictOf('wrongType', 'fail'), 'notValid');
  assert.equal(verdictOf('unknownCard', 'fail'), 'notValid');
  // A Review decided by hand, against the card (D121): the cue is what shows.
  assert.equal(verdictOf('incomplete', 'pass'), 'complete', 'won by hand');
  assert.equal(verdictOf('complete', 'fail'), 'incomplete', 'lost by hand');
});

test('under review the marks stay as the room saw them, and no ring plays; a step back replays the song before', () => {
  // Under review from 2000: «All Night»'s snippet (1000–3500) was playing, so it isn't marked.
  const reviewing = { ...revealOf(steps.slice(0, 1)), reviewing: true, reviewSinceMs: 2000 };
  assert.deepEqual(checkReveal(reviewing, 9000), { steps: ['pending'], playing: null, replaying: null, result: null });
  assert.deepEqual(checkReveal({ ...reviewing, reviewSinceMs: 4000 }, 9000).steps, ['landed'], 'one marked before stays');
  assert.deepEqual(checkReveal({ ...reviewing, reviewSinceMs: null }, 9000).steps, ['landed'], 'joined mid-review: as the clock says');
  assert.equal(checkReveal({ ...reviewing, reviewSinceMs: null }, 2000).playing, null, 'no ring under review');
  // The Check goes on: the mark shows.
  assert.deepEqual(checkReveal(revealOf(steps.slice(0, 1)), 9000).steps, ['landed']);
  // A step back took the 2nd mark off at 8000: the 1st song's snippet replays under its equaliser, its mark stays.
  const back = { ...revealOf(steps.slice(0, 1)), replay: { step: 0, fromMs: 8000, toMs: 10500 } };
  assert.deepEqual(checkReveal(back, 9000), { steps: ['landed'], playing: null, replaying: 0, result: null });
  assert.equal(checkReveal(back, 10500).replaying, null, 'over');
  assert.equal(checkReveal({ ...back, reviewing: true }, 9000).replaying, null);
});

// ---- the failed Check: which song it names, which tile is marked ✗, where the plaque goes, what it says

test('a failed Check names the first song that didn\'t sound, from its tile', () => {
  const cells = checkCells(card, steps, 2, title);
  const miss = firstMiss({ steps, cells });
  assert.deepEqual(miss, { step: 3, songId: 20, title: 'T20' });
  assert.equal(checkResultDetail('incomplete', miss?.title ?? null), 'Falta «T20». El\u00a0joc\u00a0continua!');
});

test('the named song\'s tile is the one marked missed, the others landed', () => {
  const cells = checkCells(card, steps, 2, title);
  const reveal = checkReveal(revealOf(steps, 'incomplete'), 13000);
  const miss = firstMiss({ steps, cells });
  assert.ok(miss);
  const tile = cells.find((c) => c.step === miss.step);
  assert.deepEqual(tile && [tile.songId, tile.row, tile.col], [20, 2, 3]);
  assert.equal(reveal.steps[miss.step], 'missed');
  assert.deepEqual(reveal.steps.filter((_, i) => i !== miss.step), ['landed', 'landed', 'landed']);
  assert.equal(reveal.result, 'incomplete');
  assert.equal(isFailed('incomplete'), true);
});

test('with several songs missing, the first one played is named', () => {
  const twoMissing = steps.map((s) => ({ ...s, landed: s.songId === 2 || s.songId === 16 }));
  assert.deepEqual(firstMiss({ steps: twoMissing, cells: checkCells(card, twoMissing, 2, title) }), { step: 1, songId: 62, title: 'T62' });
});

test('a missing song whose title isn\'t known is not named: just "El joc continua!"', () => {
  const unknown = () => null;
  const miss = firstMiss({ steps, cells: checkCells(null, steps, 2, unknown) });
  assert.deepEqual(miss, { step: 3, songId: 20, title: null });
  assert.equal(checkResultDetail('incomplete', null), 'El\u00a0joc\u00a0continua!');
});

test('a valid Check names nothing and has no second line; a card that is not valid just goes on', () => {
  const allLanded = steps.map((s) => ({ ...s, landed: true }));
  assert.equal(firstMiss({ steps: allLanded, cells: checkCells(card, allLanded, 2, title) }), null);
  assert.equal(isFailed('complete'), false);
  assert.equal(checkResultDetail('complete', 'T20'), null);
  assert.equal(isFailed('notValid'), true);
  assert.equal(checkResultDetail('notValid', 'T20'), 'El\u00a0joc\u00a0continua!');
  assert.equal(firstMiss({ steps: [], cells: [] }), null);
});

test('the plaque covers a Line\'s other rows, never the checked one', () => {
  const cells = checkCells(card, steps, 2, title);
  const at = (row: number) => plaqueSpot({ row, cells });
  assert.deepEqual(at(2), { at: 1 / 3, over: 'rows' }, 'bottom row checked: over the top two');
  assert.deepEqual(at(0), { at: 2 / 3, over: 'rows' }, 'top row checked: over the bottom two');
  assert.deepEqual(at(1), { at: 2.5 / 3, over: 'row' }, 'middle row checked: over the bottom one, compact');
  for (const row of [0, 1, 2]) {
    const { at: centre } = at(row);
    assert.ok(Math.floor(centre * CARD_ROWS) !== row, `row ${row} stays clear`);
  }
});

test('a Bingo\'s plaque, or one with no grid, sits over the middle of the card', () => {
  const cells = checkCells(card, [...steps], null, title);
  assert.deepEqual(plaqueSpot({ row: null, cells }), { at: 0.5, over: 'card' });
  assert.deepEqual(plaqueSpot({ row: 2, cells: [] }), { at: 0.5, over: 'card' });
});

test('the plate names the card being checked; the result plaque\'s words', () => {
  assert.equal(STAGE_TEXT.checkPlate(57), 'Cartró #57');
  assert.equal(STAGE_TEXT.checkResult.incomplete, 'Aquest cartró no té premi');
  assert.equal(checkResultTitle('incomplete', 'line'), 'Aquest cartró no té premi');
});

test('a valid card\'s plaque names the win, as the phones\' ribbon does (D383, D315): «Línia correcta!», «Quina correcta!»', () => {
  assert.equal(checkResultTitle('complete', 'line'), 'Línia correcta!');
  assert.equal(checkResultTitle('complete', 'bingo'), 'Quina correcta!');
  assert.equal(checkResultTitle('complete', 'line'), S.checkValid.line, 'the same words as the ribbon');
  assert.equal(checkResultTitle('complete', 'bingo'), S.checkValid.bingo);
});

// ---- the card-type step: the badge, and when it gets its mark

const TYPES = readPrintedCardTypes([
  { type: 'normal', name: 'Cartró normal', shortName: 'Normal', color: '#cfe8ff', title: '', priceCents: 200, sides: [{ side: 1, pool: '1', label: '1–5', checkLabel: 'Normal 1–5' }, { side: 2, pool: '2', label: '6–10', checkLabel: 'Normal 6–10' }] },
  { type: 'especial', name: 'Cartró especial', shortName: 'Especial', color: '#ffd9e8', title: '', priceCents: 300, sides: [{ side: 1, pool: '1', label: 'Desgraciat', checkLabel: 'Desgraciat' }, { side: 2, pool: '2', label: 'Quina Especial', checkLabel: 'Especial' }] },
  { type: 'desgraciat', name: 'Cartró desgraciat', shortName: 'Desgraciat', color: '#d8f0c8', title: '', priceCents: 100, sides: [{ side: 1, pool: '1', checkLabel: 'Desgraciat' }] },
]) ?? [];

test("the type badge: the side checked as printed (D163, D266), its colour from card-types.json, its mark as the Check tells it", () => {
  assert.deepEqual(cardTypeBadge('normal', 1, true, TYPES, SAMPLE_PLAN), { type: 'normal', label: 'Normal 1–5', color: '#cfe8ff', special: false, ok: true });
  assert.equal(cardTypeBadge('normal', 2, true, TYPES, SAMPLE_PLAN)?.label, 'Normal 6–10');
  assert.deepEqual(cardTypeBadge('especial', 1, false, TYPES, SAMPLE_PLAN), { type: 'especial', label: 'Desgraciat', color: '#ffd9e8', special: true, ok: false }, 'U198 answered (a): «Desgraciat» alone');
  assert.equal(cardTypeBadge('especial', 2, false, TYPES, SAMPLE_PLAN)?.label, 'Especial');
  assert.equal(cardTypeBadge('desgraciat', 2, false, TYPES, SAMPLE_PLAN)?.label, 'Desgraciat', 'a side its type does not print: the type alone');
  assert.equal(cardTypeBadge(null, 1, null, TYPES, SAMPLE_PLAN), null, 'an unknown card has no type');
  // The star follows the plan's Quina Especial: here it plays the desgraciat cards.
  const plan = { rounds: SAMPLE_PLAN.rounds.map((r) => (r.kind === 'special' ? { ...r, cardType: 'desgraciat' } : r)) };
  assert.equal(cardTypeBadge('desgraciat', 1, true, TYPES, plan)?.special, true);
  assert.equal(cardTypeBadge('especial', 1, false, TYPES, plan)?.special, false);
});

test("the type's mark from public facts: a Check with songs to reveal is of the round's type; one with none, at its cue", () => {
  assert.equal(checkTypeOk({ total: 4, cue: null }), true);
  assert.equal(checkTypeOk({ total: 12, cue: 'fail' }), true);
  assert.equal(checkTypeOk({ total: 0, cue: null }), null, 'the wrong type: nothing says it before the cue');
  assert.equal(checkTypeOk({ total: 0, cue: 'fail' }), false);
  assert.equal(checkTypeOk({ total: 0, cue: 'pass' }), true, 'won by hand from a review');
});

test('the type badge without card-types.json: its id as a name, in a neutral colour', () => {
  const bare = cardTypeBadge('especial', 1, true, knownCardTypes(null), null);
  assert.deepEqual(bare, { type: 'especial', label: 'Especial', color: UNKNOWN_CARD_TYPE_COLOR, special: true, ok: true }, "no plan: the special round's default type gets the star");
  assert.equal(cardTypeBadge('rara', 2, true, TYPES, SAMPLE_PLAN)?.label, 'Rara', 'a type nobody lists still shows');
});

test('the type is the first step: marked after the lead, never after the first song is revealed', () => {
  const cardType = cardTypeBadge('normal', 1, true, TYPES, null);
  const check = { startAtMs: 0, steps, cardType };
  assert.equal(typeMarkAt(check, 900), 900);
  assert.equal(typeMarkAt(check, 5000), steps[0].atMs, 'clamped to the first reveal');
  assert.equal(typeMarkAt({ ...check, steps: [] }, 5000), 5000, 'nothing revealed yet: the lead');
  assert.equal(typeReveal(check, 899, 900), 'pending');
  assert.equal(typeReveal(check, 900, 900), 'ok');
  assert.equal(typeReveal({ ...check, cardType: null }, 900, 900), null, 'no badge for an unknown card');
});

test('D121: a Check that comes back with reveals done shows them marked from the start; only a later reveal plays', () => {
  // Back on screen at 10000 with 3 reveals from before: the last one's snippet (9000–11500) would still be playing by the
  // clock, but no snippet replays it.
  const before = steps.slice(0, 3).map((s, i) => ({ ...s, atMs: 3000 + i * 3000 }));
  const back = { ...revealOf(before), startAtMs: 10000 };
  assert.deepEqual(checkReveal(back, 10000), { steps: ['landed', 'landed', 'landed'], playing: null, replaying: null, result: null });
  // Under review again as it comes back (its review began at 8500, while the 3rd was playing): still marked.
  assert.deepEqual(checkReveal({ ...back, reviewing: true, reviewSinceMs: 8500 }, 10000).steps, ['landed', 'landed', 'landed']);
  // The type badge is past its pending state at once.
  assert.equal(typeReveal({ ...back, cardType: cardTypeBadge('normal', 1, true, TYPES, null) }, 10000, 900), 'ok');
  // The next press, after it came on screen, plays and then stamps as usual.
  const next = { ...back, steps: [...before, { ...steps[3], atMs: 12000 }] };
  assert.equal(checkReveal(next, 12500).playing, 3);
  assert.deepEqual(checkReveal(next, 12500).steps, ['landed', 'landed', 'landed', 'playing']);
  assert.equal(checkReveal(next, 14500).steps[3], 'missed');
});

test('a wrong-type card has no songs: its type fails at its cue, with the result, and not before', () => {
  const before = { startAtMs: 0, steps: [], cardType: cardTypeBadge('especial', 1, checkTypeOk({ total: 0, cue: null }), TYPES, null) };
  assert.equal(typeReveal(before, 99999, 900), 'pending');
  const cued = { ...before, cardType: cardTypeBadge('especial', 1, checkTypeOk({ total: 0, cue: 'fail' }), TYPES, null) };
  assert.equal(typeReveal(cued, 0, 900), 'wrong');
  assert.equal(checkReveal(revealOf([], verdictOf('wrongType', 'fail')), 0).result, 'notValid');
});

test('the grid is redrawn within a Check only when its cells change (the catalog arriving late)', () => {
  const bare = gridKey(checkCells(null, steps, 2, () => null));
  assert.equal(bare, gridKey(checkCells(null, steps, 2, () => null)), 'same cells, same key');
  assert.notEqual(gridKey(checkCells(card, steps, 2, title)), bare, 'the whole card once the catalog is in');
  assert.notEqual(gridKey(checkCells(null, steps, 2, title)), bare, 'titles known later');
  assert.notEqual(gridKey(checkCells(null, steps.slice(0, 3), 2, () => null)), bare, 'without the catalog, each reveal adds a cell');
});

test("a Check's marks: ✓ for a song that sounded, ✗ for one that didn't; the tile's words say which", () => {
  assert.equal(stepMark('landed'), 'ok');
  assert.equal(stepMark('missed'), 'bad');
  assert.equal(stepMark('playing'), null);
  assert.equal(stepMark('pending'), null);
  assert.deepEqual(STAGE_TEXT.mark, { ok: '✓', bad: '✗' });
  assert.deepEqual(STAGE_TEXT.markLabel, { landed: 'Ha sonat', missed: 'No ha sonat' });
  assert.deepEqual(plaqueSpot({ row: null, cells: checkCells(card, steps, null, title) }), { at: 0.5, over: 'card' });
});

test('the round names: "Quina del Desgraciat", never with a number; the normal rounds after it count one less', () => {
  assert.equal(roundTitle({ number: 5, kind: 'desgraciat' }, SAMPLE_PLAN), 'Quina del Desgraciat');
  assert.equal(roundTitle({ number: 5, kind: 'normal' }, null), 'Quina 5', 'no plan: the plan number');
  assert.equal(roundTitle({ number: 6, kind: 'normal' }, SAMPLE_PLAN), 'Quina 5');
});

// ---- what the stage keeps between snapshots: odd snapshots, the last card's fail, a discard

const info = (patch: Partial<CheckInfo> = {}): CheckInfo => ({
  claimId: 'cl-5',
  cardId: 57,
  kind: 'line',
  outcome: 'incomplete',
  row: 2,
  otherRows: [],
  cardType: 'normal',
  startAtMs: 0,
  total: 4,
  revealed: steps,
  auto: false,
  cue: null,
  reviewing: false,
  ...patch,
});
/** The Claim of `info()` with a status (only what shownCheck reads). */
const claim = (status: ClaimStatus) => ({ claimId: 'cl-5', status }) as ClaimInfo;

test('an odd snapshot draws as a Check with nothing revealed, never a crash', () => {
  const odd = readCheck({ claimId: 'cl-1', cardId: 9, kind: 'line', outcome: 'complete', row: 0, startAtMs: 0 } as unknown as CheckInfo);
  assert.deepEqual([odd.revealed, odd.total, odd.cue, odd.reviewing, odd.otherRows], [[], 0, null, false, []]);
  const older = readCheck({ ...info(), revealed: undefined, steps: steps, endAtMs: 9 } as unknown as CheckInfo);
  assert.deepEqual(older.revealed, []);
});

test('the Check on screen is drawn as it is', () => {
  const flow = { scene: 'check' as const, check: info(), claims: [] };
  assert.deepEqual(shownCheck(flow, 'claim', null), { check: info(), discarded: false });
  assert.equal(shownCheck({ scene: 'play', check: null, claims: [] }, null, info()), null, 'nothing kept by default');
});

test("the last card's fail stays on screen through the round's `checkFailed` Hold, with its cue", () => {
  const flow = { scene: 'play' as const, check: null, claims: [claim('invalid')] };
  const kept = shownCheck(flow, 'checkFailed', info());
  assert.equal(kept?.check.cue, 'fail');
  assert.equal(kept?.discarded, false);
  assert.equal(shownCheck(flow, 'hold', info()), null, 'the Hold ended (another one now)');
  assert.equal(shownCheck(flow, null, info()), null, 'Next: back to the round');
  assert.equal(shownCheck({ ...flow, claims: [claim('valid')] }, 'checkFailed', info()), null, 'not that card');
  assert.equal(shownCheck({ ...flow, claims: [] }, 'checkFailed', info()), null, 'another round');
});

test('a Check discarded from its review fades out while the next card is on its way', () => {
  const next = { claimId: 'cl-6', status: 'queued' } as ClaimInfo;
  const kept = shownCheck({ scene: 'check', check: null, claims: [claim('discarded'), next] }, 'claim', info({ reviewing: true }));
  assert.equal(kept?.discarded, true);
  assert.equal(shownCheck({ scene: 'check', check: null, claims: [claim('discarded'), { ...next, status: 'reviewing' }] }, 'claim', info())?.discarded, true, 'or one under review');
  // None to come: an earlier pass's Celebration waits for its press (`celebrationNext`). The round shows, not an empty
  // screen (2.2, the orchestrator's run of 28 Nov).
  assert.equal(shownCheck({ scene: 'check', check: null, claims: [{ ...next, status: 'valid' }, claim('discarded')] }, 'claim', info()), null);
  assert.equal(shownCheck({ scene: 'check', check: null, claims: [claim('queued')] }, 'back', info()), null, 'a Back puts it back in the queue: it goes');
});

test('quick «Destapa» presses: a song is marked as the next one is revealed, so the card keeps up with the presses (F25)', () => {
  // four presses within 150 ms, each snippet 2.5 s long
  const quick: CheckStepView[] = [2, 62, 16, 20].map((songId, i) => ({ songId, landed: songId !== 20, atMs: 1000 + i * 50, durationMs: 2500 }));
  // at each reveal the songs before it are marked at once; only the newest plays
  assert.deepEqual(checkReveal(revealOf(quick.slice(0, 2)), 1050).steps, ['landed', 'playing']);
  const all = checkReveal(revealOf(quick), 1150);
  assert.deepEqual(all.steps, ['landed', 'landed', 'landed', 'playing']);
  assert.equal(all.playing, 3);
  // the last one ends its own snippet: its end state within one snippet of the last press, not four
  assert.deepEqual(checkReveal(revealOf(quick), 1150 + 2500).steps, ['landed', 'landed', 'landed', 'missed']);
  // spaced presses keep their full snippets (the normal pace is unchanged)
  assert.deepEqual(checkReveal(revealOf(steps), 3500).steps, ['landed', 'pending', 'pending', 'pending']);
  assert.deepEqual(checkReveal(revealOf(steps), 4000).steps, ['landed', 'playing', 'pending', 'pending']);
  // a press that comes after a snippet has ended changes nothing for it
  const late = [steps[0], { ...steps[1], atMs: 9000 }];
  assert.deepEqual(checkReveal(revealOf(late), 4000).steps, ['landed', 'pending']);
});

test('the cue right after quick presses: every mark and the result at once, none of them waiting on a snippet (F25)', () => {
  const quick: CheckStepView[] = [2, 62, 16, 20].map((songId, i) => ({ songId, landed: songId !== 20, atMs: 1000 + i * 50, durationMs: 2500 }));
  for (const verdict of ['complete', 'incomplete'] as const) {
    const at = checkReveal(revealOf(quick, verdict), 1200);
    assert.deepEqual(at.steps, ['landed', 'landed', 'landed', 'missed'], verdict);
    assert.equal(at.result, verdict);
    assert.equal(at.playing, null);
  }
});
