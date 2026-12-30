import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PROTOCOL_VERSION, projectorState, replayJournal } from '@quina/protocol';
import { cardCounts, completionIndex, firstWinAt, possibleWinners, queuePositions } from '../engine/src/game/cards.ts';
import { phasePlan, winChance } from '../engine/src/game/phase.ts';
import { PACE } from '../engine/src/config.ts';
import { computeCheck } from '../engine/src/game/check.ts';
import { issueLanding, resolveIssue } from '../engine/src/game/line-issues.ts';
import { dataTest } from './support/data.ts';
import { forceNewRound, setup, songs, type Harness } from './support/harness.ts';

const card = { id: 1, type: 'normal', lines: [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12]] };
const queue = [1, 2, 3, 4, 99, 5, 6, 7, 8, 9, 10, 11, 12];

test('a later row wins in the forecast, the possible winners and the actual Check', () => {
  const eligible = (_: number, row: number) => row > 0;
  const before = queue.slice(0, 5);
  assert.deepEqual(possibleWinners([card], before, 'line', eligible), []);
  assert.equal(firstWinAt([card], queue, 'line', 5, eligible)?.index, 8);
  assert.equal(completionIndex(card, queuePositions(queue), 'line', eligible), 8);
  assert.deepEqual(cardCounts([card], before, eligible).toLine, [0, 0, 0, 0, 1]);
  assert.deepEqual(possibleWinners([card], queue, 'line', eligible), [{ cardId: 1, lines: [1, 2], completedBy: 8, card }]);
  const input = { allCards: [card], cardId: 1, cardType: 'normal', cardsInPlay: new Set<number>(), queue, lineEligible: eligible };
  const early = computeCheck({ ...input, kind: 'line', position: 4 });
  assert.equal(early.outcome, 'incomplete');
  assert.equal(early.completeSince, null);
  const line = computeCheck({ ...input, kind: 'line', position: 12 });
  assert.deepEqual([line.row, line.otherRows, line.completeSince, line.warnings], [1, [2], 8, ['notSold']]);
  assert.deepEqual(line.steps.map(s => s.songId), card.lines[1]);
  assert.equal(line.markedCard.filter(s => s.landed).length, 12);
  const none = { ...input, position: 12, lineEligible: () => false };
  assert.equal(computeCheck({ ...none, kind: 'line' }).outcome, 'incomplete');
  assert.equal(computeCheck({ ...none, kind: 'bingo' }).completeSince, 12);
  assert.deepEqual(cardCounts([card], queue, none.lineEligible), { toLine: [], toBingo: [1], marked: [...Array<number>(12).fill(0), 1] });
});

test('the Line plan uses the eligible rows for both chances and actual completions', () => {
  const options = { cards: [card], queue, kind: 'line' as const, seed: 3 };
  const later = { ...options, lineEligible: (id: number, row: number) => id !== card.id || row > 0 };
  const eligible = phasePlan(later);
  const remaining = phasePlan({ ...options, cards: [{ ...card, lines: card.lines.slice(1) }] });
  assert.deepEqual(eligible, remaining);
  assert.equal(eligible[3].completes, 0);
  assert.equal(eligible[8].completes, 1);
  assert.ok(eligible[7].chance > 0);
  assert.equal(winChance({ ...later, position: 7 }), eligible[7].chance);
  const none = phasePlan({ ...options, lineEligible: () => false });
  assert.ok(none.every(step => !step.completes && !step.chance && step.expectedWinAt === null));
  assert.deepEqual(phasePlan({ ...later, kind: 'bingo' }), phasePlan({ ...options, kind: 'bingo' }));
});

test('paper evidence identifies the last row complete on receipt, regardless of row order', () => {
  const history = queue.map((songId, position) => ({ songId, position, undone: false }));
  const issued = { cardId: 1, landing: 8, row: 1 };
  assert.equal(issueLanding(card, history, 1), 8);
  assert.equal(issueLanding(card, history.slice(0, 8), 1), null);
  assert.deepEqual(resolveIssue(issued, card, history, queuePositions(queue)).excluded, [0, 1]);
  history[8].undone = true;
  history.push({ ...history[8], undone: false });
  const corrected = resolveIssue(issued, card, history, queuePositions(queue));
  assert.deepEqual([corrected.excluded, corrected.eligibleAt, corrected.changed], [[0], 8, true]);
});

function round() {
  const ids = songs.map(song => song.id);
  const printed = { ...card, lines: [ids.slice(0, 4), ids.slice(5, 9), ids.slice(9, 13)] };
  const h = setup({ cards: [printed], cardsInPlay: '1', fixedQueue: ids, settings: { autoAdvance: false } });
  h.send('unlock');
  return { h, printed };
}

function land(h: Harness, count: number) {
  for (let i = 0; i < count; i++) {
    const position = h.show.position;
    h.send('next');
    h.until(() => h.show.position === position + 1 && h.show.status === 'playing');
  }
}

const snapshot = (h: Harness) => h.show.snapshot().lineIssues!;
const edit = (h: Harness, action: 'now' | 'clear' | 'paper', row?: number, revision = snapshot(h).revision) =>
  h.send('setLineIssue', { cardId: 1, revision, action, ...(row !== undefined ? { row } : {}) }).find(e => e.type === 'reject');
const replay = (h: Harness) => replayJournal(h.log.flatMap(e => e.type === 'journal' ? [e.entry] : []));

dataTest('issue during play, unrelated song, restore, later row, manual review and an immutable award', () => {
  const { h, printed } = round();
  land(h, 4);
  const original = snapshot(h).revision;
  assert.equal(edit(h, 'now'), undefined);
  assert.ok(edit(h, 'clear', undefined, original));
  assert.ok(edit(h, 'now'));
  assert.equal(projectorState({ ...h.show.snapshot(), v: PROTOCOL_VERSION }).lineIssues, undefined);
  land(h, 1);
  assert.deepEqual(h.show.possibleWinners().line, []);
  assert.equal(h.show.future()?.lineAt, 8);
  assert.ok(h.send('claim', { cardId: 1, kind: 'line' }).some(e => e.type === 'reject'));
  assert.equal(h.show.scene, 'play');
  assert.deepEqual(replay(h), h.show.record());
  const restored = setup({ cards: [printed], restore: replay(h) });
  assert.deepEqual(snapshot(restored), snapshot(h));
  land(h, 4);
  assert.equal(snapshot(h).entries[0].blocked, false);
  h.send('claim', { cardId: 1, kind: 'line' });
  assert.equal(h.show.check?.info.row, 1);
  assert.deepEqual(h.show.check?.info.otherRows, []);
  assert.ok(edit(h, 'clear'));
  h.send('checkReview', { claimId: 'cl-1' });
  h.send('reviewEnd', { claimId: 'cl-1', outcome: 'win' });
  assert.equal(h.show.winners[0].position, 8);
  assert.ok(edit(h, 'clear'));
  assert.deepEqual(replay(h), h.show.record());
  forceNewRound(h);
  assert.equal(h.show.lineEligible(1, 0), true);
});

dataTest('same song and queue position after Back are new, stale commands cannot overwrite the boundary', () => {
  const { h } = round();
  land(h, 4);
  assert.equal(edit(h, 'now'), undefined);
  const before = snapshot(h).revision;
  h.send('back');
  land(h, 1);
  assert.ok(edit(h, 'clear', undefined, before));
  assert.equal(snapshot(h).entries[0].changed, true);
  assert.equal(h.show.possibleWinners().line[0]?.cardId, 1);
  assert.deepEqual(replay(h), h.show.record());
});

dataTest('an untracked paper card can win after an early issue, or be verified and corrected at claim', () => {
  const { h } = round();
  h.send('setCardsInPlay', { ranges: '' });
  land(h, 3);
  assert.equal(edit(h, 'now'), undefined);
  land(h, 2);
  assert.equal(h.show.lineEligible(1, 0), true);
  assert.equal(edit(h, 'clear'), undefined);
  assert.ok(edit(h, 'paper', 1));
  assert.equal(edit(h, 'paper', 0), undefined);
  assert.equal(snapshot(h).entries[0].blocked, true);
  assert.equal(edit(h, 'clear'), undefined);
  h.send('claim', { cardId: 1 });
  assert.equal(h.show.claims[0].outcome, 'complete');
  assert.deepEqual(h.show.claims[0].warnings, ['notSold']);
  assert.deepEqual(replay(h), h.show.record());
});

dataTest('issue, correction and undo update Auto timing and the Line plan without drawing another queue', () => {
  const { h, printed } = round();
  const { show } = h;
  const drawn = [...show.queue];
  const seed = show.phaseModel.seed;
  h.send('setGame', { autoAdvance: true });
  land(h, 4);
  const first = show.timers.autoAt;
  const stretched = show.aimedSlotSec!;
  assert.ok(first !== null);
  const at = show.landings.at(-1)!.T;
  assert.equal(show.phaseStep(3)?.completes, 1);
  assert.equal(edit(h, 'now'), undefined);
  assert.equal(show.phaseStep(3)?.completes, 0);
  assert.equal(show.phaseStep(8)?.completes, 1);
  assert.equal(show.phaseStep(4)?.expectedWinAt, show.future()?.lineAt);
  assert.equal(show.timers.autoAt, show.autoPressAfter(at, 0, h.env.now() + 1));
  assert.ok(show.timers.autoAt! < first);
  assert.ok(show.aimedSlotSec! < stretched, 'the journal must learn the corrected slot');
  assert.equal(edit(h, 'clear'), undefined);
  assert.equal(show.timers.autoAt, first);
  assert.equal(show.aimedSlotSec, stretched);
  assert.equal(show.phaseStep(3)?.completes, 1);
  assert.equal(edit(h, 'paper', 0), undefined);
  assert.equal(show.phaseStep(8)?.completes, 1);
  const restored = setup({ cards: [printed], restore: replay(h) });
  assert.deepEqual(restored.show.phaseModel.plan, show.phaseModel.plan);
  h.send('back');
  assert.equal(show.phaseStep(3)?.completes, 1);
  assert.equal(show.phaseStep(8)?.completes, 0);
  land(h, 1);
  assert.equal(show.timers.autoAt, show.autoPressAfter(show.landings.at(-1)!.T, 1, show.landings.at(-1)!.T));
  assert.equal(edit(h, 'clear'), undefined);
  assert.equal(edit(h, 'now'), undefined);
  land(h, 5);
  const next = show.landings.at(-1)!.T;
  assert.equal(show.timers.autoAt, show.autoPressAfter(next, 1, next));
  assert.ok(show.aimedSlotSec! >= show.songPace() * PACE.completionStretch);
  assert.deepEqual(show.queue, drawn);
  assert.equal(show.phaseModel.seed, seed);
  assert.equal(h.log.filter(e => e.type === 'journal' && e.entry.kind === 'round.started').length, 1);
});
