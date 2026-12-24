// The paced Check on the console (D107–D126): the card marked in private from the start, where the reveals stop, the
// big button's press (the step it expects), «Enrere», «Revisió manual», «Seguides», and the Review's confirmations.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { CheckStep } from '@quina/protocol';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { flowOf } from '../../../../../packages/ui/flow.ts';
import { readPrintedCardTypes } from '../../../../../packages/ui/data/card-types.ts';
import {
  batchWinners,
  bigButton,
  canToggleAuto,
  checkBackCommand,
  checkCells,
  checkPress,
  checkReviewCommand,
  checkState,
  checkVerdict,
  claimOf,
  nextReveal,
  noCheckNote,
  replayedAfterBack,
  reviewNeedsConfirm,
  stepBackOnScreen,
  stepMark,
  sideChip,
  talkMode,
  typeChip,
} from '../../../../console/logic/check.ts';
import { ACTIONS, SCREENS } from '../../../../console/actions.ts';
import { S } from '../../../../console/strings.ts';

const NOW = 1_800_000_000_000;
const flowAt = (name: string) => flowOf(FIXTURES[name](NOW).state);
function onScreen(name: string) {
  const flow = flowAt(name);
  assert.ok(flow.check, name);
  return { flow, check: flow.check, claim: claimOf(flow, flow.check) };
}

test("the card in private: every song's mark from the start, full once revealed, «Següent», the songs never revealed", () => {
  const { check, claim } = onScreen('check');
  const cells = checkCells(check, claim, NOW);
  assert.equal(cells.length, 12);
  const row = cells.filter((c) => c.inCheck);
  assert.deepEqual(row.map((c) => c.songId), [2, 62, 16, 20], "#57's third row");
  assert.ok(row.every((c) => c.row === 2));
  assert.deepEqual(row.map((c) => c.mark), ['ok', 'ok', 'ok', 'bad'], 'the presenters know «Elefants» fails before it is revealed');
  assert.deepEqual(row.map((c) => c.revealed), [true, false, false, false], 'the room sees a mark once its snippet ends');
  assert.deepEqual(row.map((c) => c.playing), [false, true, false, false], '«Aserejé» is playing');
  assert.deepEqual(checkCells(check, claim, NOW + 5000).filter((c) => c.inCheck).map((c) => c.revealed), [true, true, false, false]);
  assert.deepEqual(row.map((c) => c.next), [false, false, true, false]);
  assert.deepEqual(row.map((c) => c.ahead), [null, null, 1, 2], 'upcoming cells count the presses to their reveal (#78)');
  assert.ok(cells.filter((c) => !c.inCheck).every((c) => c.ahead === null));
  assert.ok(cells.filter((c) => !c.inCheck).every((c) => c.mark === null), "a Line's other rows carry no mark");

  const twoFail = onScreen('checkCelebrateNext');
  const cells204 = checkCells(twoFail.check, twoFail.claim, NOW).filter((c) => c.inCheck);
  assert.deepEqual(cells204.map((c) => c.skipped), [false, true, true, true], "#204 fails at its first song: the rest won't be revealed");
  assert.ok(cells204.every((c) => !c.next), 'after the cue nothing is next');
  assert.ok(cells204.every((c) => c.ahead === null), 'after the cue nothing is upcoming');
  assert.deepEqual(checkCells(onScreen('checkWrongType').check, onScreen('checkWrongType').claim, NOW), [], 'a card of another type: no songs');
});

test('planned heartbeats follow the claimed row and disclose no result, including during an early miss', () => {
  const { check, claim } = onScreen('checkStarted');
  assert.ok(claim);
  const hidden = checkCells({ ...check, suspenseIndices: [1, 3] }, claim, NOW, false);
  assert.deepEqual(hidden.flatMap((c) => c.suspense === 'planned' ? [c.songId] : []), [62, 20]);
  assert.ok(hidden.every((c) => c.mark === null && !c.skipped));
  for (const kind of ['line', 'standing'] as const) {
    const landed = kind === 'standing';
    const at = landed ? 0 : 8;
    const first = { songId: claim.markedCard[at].songId, landed, atMs: NOW, durationMs: 3000, suspense: { heartbeatsMs: [0, 1000, 2000], answered: false } };
    const markedCard = claim.markedCard.map((s, i) => i === at ? { ...s, landed } : s);
    const c = { ...check, kind, suspenseIndices: [0, 3], revealed: [first] };
    const row = (time: number, step: CheckStep = first) =>
      checkCells({ ...c, revealed: [step] }, { ...claim, markedCard, revealUntil: 0 }, time, false).filter((cell) => cell.inCheck);
    const blind = row(NOW + 2999);
    assert.deepEqual(blind.slice(0, 4).map((cell) => cell.suspense), ['active', null, null, 'planned']);
    assert.ok(blind.every((cell) => cell.mark === null && !cell.skipped && !cell.next));
    for (const done of [row(NOW + 3000), row(NOW, { songId: first.songId, landed, atMs: NOW, durationMs: 0 })]) {
      assert.equal(done[0].mark, 'bad');
      assert.ok(done.every((cell) => !cell.suspense && !cell.next));
      assert.ok(done.slice(1).every((cell) => cell.skipped));
    }
  }
});

test("D121: a review back on screen after another card's Check: its earlier reveals full marks, none «playing»", () => {
  const { check, claim } = onScreen('checkResumed');
  const row = () => checkCells(check, claim, NOW).filter((c) => c.inCheck);
  assert.deepEqual(row().map((c) => c.revealed), [true, true, true, false]);
  assert.deepEqual(row().map((c) => c.playing), [false, false, false, false]);
  assert.deepEqual(row().map((c) => c.next), [false, false, false, true], '«Elefants» is next');
  // Even when the last one was revealed a second before the Check came back, its snippet "still playing" by the clock.
  const recent = { ...check, revealed: check.revealed.map((r, i, all) => ({ ...r, atMs: check.startAtMs - 1000 - (all.length - 1 - i) * 3400 })) };
  const cells = checkCells(recent, claim, check.startAtMs).filter((c) => c.inCheck);
  assert.deepEqual(cells.map((c) => [c.revealed, c.playing]), [[true, false], [true, false], [true, false], [false, false]]);
  assert.deepEqual(checkPress(flowAt('checkResumed')), { cmd: 'checkNext', args: { claimId: 'cl-5', step: 3 } }, 'the next press reveals the 4th');
  // A reveal after it came back plays as usual.
  const pressed = { ...check, revealed: [...check.revealed, { songId: 20, landed: false, atMs: NOW + 100, durationMs: 1200 }] };
  assert.deepEqual(checkCells(pressed, claim, NOW + 500).filter((c) => c.inCheck).map((c) => c.playing), [false, false, false, true]);
  // A step back from before its review: no «Enrere: torna a sonar…» now; one made since it came back does show.
  assert.equal(stepBackOnScreen(check, { claimId: 'cl-5', index: 3, atMs: check.startAtMs - 60_000 }), false);
  assert.equal(stepBackOnScreen(check, { claimId: 'cl-5', index: 3, atMs: check.startAtMs + 1 }), true);
  assert.equal(stepBackOnScreen(check, { claimId: 'cl-6', index: 3, atMs: check.startAtMs + 1 }), false, 'another card');
});

test('the verdict, in private: complete, the song that fails it (its place in the reveals), the wrong type', () => {
  const at = (name: string) => {
    const { check, claim } = onScreen(name);
    return checkVerdict(check, claim);
  };
  assert.deepEqual(at('check'), { kind: 'missing', win: 'line', position: 4, songId: 20 });
  assert.deepEqual(at('checkValid'), { kind: 'complete', win: 'line', row: 0 });
  assert.deepEqual(at('checkWrongType'), { kind: 'wrongType', cardType: 'especial' });
  assert.equal(S.check.verdict.missing(4, 'Elefants'), 'Falla a la 4a: «Elefants»');
  assert.equal(S.check.verdict.complete('line', 1), 'Té línia: la fila 2 és completa');
  assert.equal(S.check.verdict.wrongType('especial', 'normal'), 'Tipus erroni: és un cartró especial, i aquesta quina juga els normals');
});

test('the stages: revealing, in a row, at the cue (pass or fail, last or not), past it, the shared Celebration, review', () => {
  assert.deepEqual(checkState(flowAt('checkStarted')), { stage: 'reveal', pass: false, more: false });
  assert.deepEqual(checkState(flowAt('check')), { stage: 'reveal', pass: false, more: true });
  assert.equal(checkState(flowAt('checkAuto'))?.stage, 'auto');
  assert.deepEqual(checkState(flowAt('checkValid')), { stage: 'cue', pass: true, more: false }, '«Celebrem!»');
  assert.deepEqual(checkState(flowAt('checkTwo')), { stage: 'cue', pass: true, more: true }, '«Vàlid · següent», no fanfare');
  assert.deepEqual(checkState(flowAt('checkFailed')), { stage: 'cue', pass: false, more: false }, '«Fallada»');
  assert.deepEqual(checkState(flowAt('checkWrongType')), { stage: 'cue', pass: false, more: false }, 'nothing to reveal: the first press is the cue');
  assert.deepEqual(checkState(flowAt('checkCuePass')), { stage: 'cued', pass: true, more: true }, 'the next card comes by itself');
  assert.equal(checkState(flowAt('checkCelebrateNext'))?.stage, 'celebrateNext');
  assert.equal(checkState(flowAt('checkReview'))?.stage, 'review');
  assert.equal(checkState(flowAt('play')), null);
});

test('the big button sends the step it expects: a reveal, the cue, the shared Celebration; it stops «Seguides»', () => {
  assert.deepEqual(checkPress(flowAt('checkStarted')), { cmd: 'checkNext', args: { claimId: 'cl-5', step: 0 } });
  assert.deepEqual(checkPress(flowAt('check')), { cmd: 'checkNext', args: { claimId: 'cl-5', step: 2 } });
  assert.deepEqual(checkPress(flowAt('checkFailed')), { cmd: 'checkNext', args: { claimId: 'cl-5', step: 4 } }, 'the cue: the revealed count');
  assert.deepEqual(checkPress(flowAt('checkWrongType')), { cmd: 'checkNext', args: { claimId: 'cl-8', step: 0 } });
  assert.deepEqual(checkPress(flowAt('checkCelebrateNext')), { cmd: 'checkNext', args: { claimId: 'cl-6', step: 2 } }, 'exactly celebrationNext');
  assert.deepEqual(checkPress(flowAt('checkAuto')), { cmd: 'checkAuto', args: { on: false } });
  assert.equal(checkPress(flowAt('checkReview')), null, 'under review A does nothing (D135)');
  assert.equal(checkPress(flowAt('checkCuePass')), null, 'between cards: nothing to press');
});

test('with no card on screen the board says why: a discard, every card decided (a restart after the last cue), or cards to choose', () => {
  const base = flowAt('checkCelebrateNext');
  const claims = (statuses: readonly string[]) => statuses.map((status, i) => ({ ...base.claims[0], claimId: `cl-${i + 1}`, status }) as (typeof base.claims)[number]);
  // 2.2: the last card discarded, an earlier pass's Celebration waiting for its press.
  assert.equal(noCheckNote({ claims: claims(['valid', 'discarded']), celebrationNext: { claimId: 'cl-2', step: 0 } }), 'discarded');
  // A restart after the last card's cue: its Celebration waiting, or (none passed) Pausa before the Check ends.
  assert.equal(noCheckNote({ claims: claims(['valid', 'invalid']), celebrationNext: { claimId: 'cl-2', step: 0 } }), 'checked');
  assert.equal(noCheckNote({ claims: claims(['valid']), celebrationNext: { claimId: 'cl-1', step: 0 } }), 'checked');
  assert.equal(noCheckNote({ claims: claims(['invalid']), celebrationNext: null }), 'checked');
  // After a Back during a Check (U104): the cards wait for a press.
  assert.equal(noCheckNote({ claims: claims(['valid', 'queued']), celebrationNext: null }), 'choose');
  assert.equal(noCheckNote({ claims: claims(['reviewing']), celebrationNext: null }), 'choose');
});

test('«Destapa» is two-level while revealing (a tap reveals; held, «Seguides» latches on; on, a tap stops it); the cue has no second level (D368)', () => {
  const form = (name: string) => {
    const flow = flowAt(name);
    return bigButton(checkState(flow), flow.check);
  };
  assert.deepEqual(form('checkStarted'), { form: 'reveal', latch: true }, 'before the first reveal');
  assert.deepEqual(form('check'), { form: 'reveal', latch: true });
  assert.deepEqual(form('checkAuto'), { form: 'seguides' }, '«Destapant…», level 2 on');
  assert.deepEqual(checkPress(flowAt('checkAuto')), { cmd: 'checkAuto', args: { on: false } }, 'a tap (or A) on «Destapant…» stops «Seguides»');
  for (const name of ['checkValid', 'checkTwo', 'checkFailed', 'checkWrongType', 'checkCuePass', 'checkCelebrateNext']) assert.deepEqual(form(name), { form: 'cue' }, name);
  assert.equal(form('checkReview'), null, "under review the review's own column");
  assert.equal(form('play'), null);
  // Its looks: the strip «Seguides» with the remote's A held at its end; on, «Destapant…» with the body's stripes (R3).
  assert.equal(ACTIONS.checkReveal.level2.label, 'Seguides');
  assert.deepEqual(ACTIONS.checkReveal.level2.wii, { keys: ['a'], hold: true, size: 'sm' });
  assert.equal(ACTIONS.checkRevealing.label, 'Destapant', 'no «…»: the button steps its own three dots (busy)');
  assert.equal(ACTIONS.checkRevealing.pattern, 'stripes');
  assert.equal('wii' in ACTIONS.checkReview, false, '«Revisió manual» is the tablet\'s only: the remote\'s − + held is Pausa (D368)');
});

test('Parlem shows on the claim pad and through the whole Check, in Parlem\'s place; «+ Candidat» in Aguanta\'s (D363, D368)', () => {
  assert.deepEqual(SCREENS.check, ['checkBack', 'checkReview', 'hold', 'addCandidate', 'checkReveal']);
  // Outside a Check the round's Hold; in a Check its own Parlem (the round's Hold underneath says nothing about it).
  assert.equal(talkMode(FIXTURES.hold(NOW).state), 'talk');
  assert.equal(talkMode(FIXTURES.play(NOW).state), null);
  const inCheck = FIXTURES.check(NOW).state;
  assert.equal(inCheck.status, 'hold', 'the round is held under the Check');
  assert.equal(talkMode(inCheck), null, 'Parlem off in a Check until a presenter presses it');
  assert.equal(talkMode({ ...inCheck, checkParlem: true }), 'talk', "the Check's own Parlem (the engine's checkParlem)");
  assert.equal(talkMode({ ...FIXTURES.play(NOW).state, checkParlem: true }), null, 'outside a Check the round\'s Hold says it');
  assert.equal('moreTitle' in S.numpad, false, '«Algú més?» is gone from the pad');
});

test('«Enrere» takes the last revealed mark off, only while revealing; «Revisió manual» before the cue', () => {
  assert.deepEqual(checkBackCommand(onScreen('check').check), { claimId: 'cl-5', step: 1 });
  assert.deepEqual(checkBackCommand(onScreen('checkStarted').check), { claimId: 'cl-5', step: -1 }, 'explicit discard before the first reveal');
  assert.equal(checkBackCommand(onScreen('checkReview').check), null, 'not under review (D134)');
  assert.equal(checkBackCommand(onScreen('checkCuePass').check), null, 'not after the cue');
  assert.deepEqual(checkBackCommand(onScreen('checkFailed').check), { claimId: 'cl-5', step: 3 }, 'at the cue, before it plays');
  assert.deepEqual(checkReviewCommand(onScreen('checkFailed').check), { claimId: 'cl-5' });
  assert.equal(checkReviewCommand(onScreen('checkReview').check), null);
  assert.equal(checkReviewCommand(onScreen('checkCueFail').check), null, 'after its cue');
  const { check, claim } = onScreen('check');
  assert.equal(replayedAfterBack(check, claim, 2), 62, 'back to 2: «Aserejé» plays again');
  assert.equal(replayedAfterBack(check, claim, 0), null, 'back to none: the music from before');
});

test('«Seguides» switches while there are songs to reveal; «Ara destapes» counts up to where the reveals stop', () => {
  assert.equal(canToggleAuto(onScreen('check').check), true);
  assert.equal(canToggleAuto(onScreen('checkWrongType').check), false, 'nothing to reveal');
  assert.equal(canToggleAuto(onScreen('checkReview').check), false);
  assert.equal(canToggleAuto(onScreen('checkCueFail').check), false);
  assert.deepEqual(nextReveal(onScreen('check').check, onScreen('check').claim), { songId: 16, at: 3, of: 4 });
  const standing = onScreen('checkStanding');
  assert.deepEqual(nextReveal(standing.check, standing.claim), { songId: 17, at: 6, of: 7 }, 'a standing card stops at the song that sank it');
  assert.equal(nextReveal(onScreen('checkFailed').check, onScreen('checkFailed').claim), null, 'all revealed');
});

test('the shared Celebration names the cards that passed; a decision by hand against the card asks first', () => {
  assert.deepEqual(batchWinners(flowAt('checkCelebrateNext')), [123]);
  assert.equal(S.check.big.celebrateFor([123]), 'el #123 ha guanyat · prem quan acabeu de parlar');
  const failing = onScreen('checkReview').check;
  assert.equal(reviewNeedsConfirm('win', failing), true, 'winning a card that fails');
  assert.equal(reviewNeedsConfirm('lose', failing), false);
  const passing = onScreen('checkValid').check;
  assert.equal(reviewNeedsConfirm('lose', passing), true, 'losing a card that passes');
  assert.equal(reviewNeedsConfirm('win', passing), false);
});

/** Three printed types as apps/cards writes them: normal (1–5, 6–10), especial (Desgraciat, Especial), daurat. */
const PRINTED = [
  { type: 'normal', name: 'Cartró normal', shortName: 'Normal', color: '#cfe8ff', title: '', priceCents: null, sides: [{ side: 1, pool: '1', label: '1–5', checkLabel: 'Normal 1–5' }, { side: 2, pool: '2', label: '6–10', checkLabel: 'Normal 6–10' }] },
  { type: 'especial', name: 'Cartró especial', shortName: 'Especial', color: '#ffd9e8', title: '', priceCents: null, sides: [{ side: 1, pool: '1', label: 'Desgraciat', checkLabel: 'Desgraciat' }, { side: 2, pool: '2', label: 'Quina Especial', checkLabel: 'Especial' }] },
  { type: 'daurat', name: 'Cartró daurat', shortName: 'Daurat', color: '#f5d77a', title: '', priceCents: null, sides: [{ side: 1, pool: '1', checkLabel: 'Daurat' }] },
];

test("marks mean «good for the claim»; the type chip names the side checked as printed (D163, D266)", () => {
  assert.equal(stepMark('line', true), 'ok');
  assert.equal(stepMark('line', false), 'bad');
  assert.equal(stepMark('standing', false), 'ok');
  assert.equal(stepMark('standing', true), 'bad');
  const types = readPrintedCardTypes(PRINTED) ?? [];
  assert.deepEqual(typeChip('especial', types, null), { name: 'Especial', label: 'Desgraciat', color: '#ffd9e8', special: true }, 'U198 answered (a): the Desgraciat round checks side 1, «Desgraciat» alone');
  assert.equal(typeChip('especial', types, null, 2)?.label, 'Especial', 'the Especial round checks side 2');
  assert.deepEqual(typeChip('normal', types, null, 1), { name: 'Normal', label: 'Normal 1–5', color: '#cfe8ff', special: false });
  assert.equal(typeChip('normal', types, null, 2)?.label, 'Normal 6–10');
  assert.equal(typeChip('daurat', types, null, 2)?.label, 'Daurat', 'a side its type does not print: just the type');
  assert.equal(typeChip(null, types, null), null);
});

test("U217 (b): the side's chip goes when it repeats the kind's («Desgraciat» twice), and stays otherwise", () => {
  const types = readPrintedCardTypes(PRINTED) ?? [];
  const especialInDesgraciat = typeChip('especial', types, null, 1);
  assert.equal(sideChip(especialInDesgraciat, S.check.kind.standing), null, 'an Especial card in the Desgraciat round');
  assert.equal(sideChip(typeChip('normal', types, null, 1), S.check.kind.standing)?.label, 'Normal 1–5');
  assert.equal(sideChip(typeChip('especial', types, null, 2), S.check.kind.bingo)?.label, 'Especial');
  assert.equal(sideChip(null, S.check.kind.line), null);
});

test('quick «Destapa» presses: a cell gets its full mark as the next song is revealed; spaced presses as before; the cue marks every one (F25)', () => {
  const { check, claim } = onScreen('checkStarted');
  const row = (c: typeof check, nowMs: number) => checkCells(c, claim, nowMs).filter((x) => x.inCheck).map((x) => (x.playing ? 'P' : x.revealed ? 'R' : '.'));
  // four presses within 150 ms, 2.5 s snippets (the 4th a 1.2 s broken record)
  const quick = { ...check, startAtMs: NOW - 2000, revealed: [2, 62, 16, 20].map((songId, i) => ({ songId, landed: songId !== 20, atMs: NOW + i * 50, durationMs: songId === 20 ? 1200 : 2500 })) };
  assert.deepEqual(row({ ...quick, revealed: quick.revealed.slice(0, 2) }, NOW + 60), ['R', 'P', '.', '.'], 'the second press marks the first at once');
  assert.deepEqual(row(quick, NOW + 160), ['R', 'R', 'R', 'P'], 'one song behind the presses at most');
  assert.deepEqual(row(quick, NOW + 150 + 1200), ['R', 'R', 'R', 'R'], 'the last one at its own snippet\'s end');
  // spaced presses keep their whole snippets
  const spaced = { ...quick, revealed: quick.revealed.map((r, i) => ({ ...r, atMs: NOW + i * 3000 })) };
  assert.deepEqual(row({ ...spaced, revealed: spaced.revealed.slice(0, 1) }, NOW + 2400), ['P', '.', '.', '.'], 'still its snippet');
  assert.deepEqual(row({ ...spaced, revealed: spaced.revealed.slice(0, 2) }, NOW + 3100), ['R', 'P', '.', '.']);
  // the cue, right after the presses: every revealed song full, none playing
  for (const cue of ['pass', 'fail'] as const) assert.deepEqual(row({ ...quick, cue }, NOW + 200), ['R', 'R', 'R', 'R'], cue);
});
