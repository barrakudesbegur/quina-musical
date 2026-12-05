// Admin's smaller pure modules: routes, the command log, Winners rows, exports, player-app settings.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { FIXTURES, baseState } from '../../../../../packages/ui/fixtures/states.ts';
import { gameRound } from '../../../../admin/logic/game-round.ts';
import { routeFromHash } from '../../../../admin/logic/route.ts';
import { applyRejection, lastCommand, recordCommand, type CommandRecord } from '../../../../admin/logic/command-log.ts';
import { editDiffers, editOf, winnerInfoFields, winnerRows } from '../../../../admin/logic/winners.ts';
import { exportFileName, fullExport } from '../../../../admin/logic/exports.ts';
import { DEFAULT_PLAYER_SETTINGS, readPlayerSettings } from '../../../../admin/logic/player-settings.ts';
import { S } from '../../../../admin/strings.ts';
import { CA } from '../../../../../packages/ui/i18n/ca.ts';

test('routes come from the hash, unknown ones fall back to setup', () => {
  assert.equal(routeFromHash('#xuleta'), 'xuleta');
  assert.equal(routeFromHash('#/nit'), 'nit');
  assert.equal(routeFromHash(''), 'preparacio');
  assert.equal(routeFromHash('#res'), 'preparacio');
});

const rec = (reqId: string | null, cmd: string, subject: string | null = null): CommandRecord => ({ reqId, cmd, subject, atMs: 1, status: reqId ? 'sent' : 'offline', reason: null, detail: null });

test('the command log marks rejections by reqId and finds the latest per command and subject', () => {
  let log = recordCommand([], rec('r-1', 'winnerInfo', 'cl-1'));
  log = recordCommand(log, rec('r-2', 'winnerInfo', 'cl-2'));
  log = recordCommand(log, rec(null, 'endGame'));
  log = applyRejection(log, { reqId: 'r-1', reason: 'unknownCommand', detail: 'x' });
  assert.equal(lastCommand(log, 'winnerInfo', 'cl-1')?.status, 'rejected');
  assert.equal(lastCommand(log, 'winnerInfo', 'cl-1')?.reason, 'unknownCommand');
  assert.equal(lastCommand(log, 'winnerInfo')?.subject, 'cl-2');
  assert.equal(lastCommand(log, 'endGame')?.status, 'offline');
  assert.deepEqual(applyRejection(log, { reqId: 'nope', reason: 'busy' }), log);
  assert.equal(recordCommand(log, rec('r-9', 'x'), 2).length, 2);
});

test('Winners are listed by round, Line first, with the planned bundle in a few words', () => {
  const winners = [...baseState(0).winners].reverse();
  const rows = winnerRows(winners, SAMPLE_PLAN);
  assert.deepEqual(rows.map((r) => [r.winner.round, r.winner.kind]), [[1, 'line'], [1, 'bingo'], [2, 'line'], [2, 'bingo']]);
  assert.equal(rows[0].prize, 'Ampolla de vi, fuet i neules +1');
  assert.equal(winnerRows(winners, null)[0].prize, null);
});

test('a Winner edit differs only when the trimmed text does', () => {
  const w = { name: 'Marta', notes: null };
  assert.equal(editDiffers(w, editOf(w)), false);
  assert.equal(editDiffers(w, { name: ' Marta ', notes: '' }), false);
  assert.equal(editDiffers(w, { name: 'Marta', notes: 'Barra' }), true);
  assert.deepEqual(winnerInfoFields('cl-1', { name: ' Joan ', notes: '' }), { claimId: 'cl-1', name: 'Joan', notes: '' });
});

test('the full export carries the plan and the night, and is marked private', () => {
  const s = baseState(0);
  const out = fullExport(SAMPLE_PLAN, s.cards, s.winners, 123);
  assert.equal(out.private, true);
  assert.equal(out.plan, SAMPLE_PLAN);
  assert.equal(out.game?.winners.length, 4);
  assert.equal(out.game?.cardsInPlay, s.cards.inPlay);
  assert.equal(fullExport(SAMPLE_PLAN, null, null, 1).game, null);
  assert.equal(exportFileName('26', 'pla', 0), 'quina-26-pla.json');
  assert.match(exportFileName('26', 'complet', new Date(2026, 11, 26, 23, 5).getTime()), /^quina-26-complet-20261226-2305\.json$/);
});

test('player settings fall back to the defaults field by field', () => {
  assert.deepEqual(readPlayerSettings(null), DEFAULT_PLAYER_SETTINGS);
  assert.deepEqual(readPlayerSettings({ soundsOnByDefault: false, banner: 7 }), { soundsOnByDefault: false, banner: '', bannerOn: false });
  assert.equal(readPlayerSettings({ banner: 'Hola', bannerOn: true }).bannerOn, true);
  assert.equal(readPlayerSettings({ banner: 'Hola', bannerOn: 'yes' }).bannerOn, false, 'settings from before the switch: off');
  assert.equal(readPlayerSettings({ banner: 'x'.repeat(500) }).banner.length, 200, "the cloud's limit");
});

test("Winners name a card by its number as «#57» (components-v2.md §11, 28 Nov): the Cartró column and the fields' labels", () => {
  assert.equal(S.night.cardCell(57), '#57');
  assert.equal(S.night.nameLabel(CA.card(57)), 'Nom del guanyador del cartró #57');
  assert.equal(S.night.notesLabel(CA.card(204)), 'Notes del cartró #204');
});

test("«Estat del show» and the cards in play name the round in play, else the round to come (F73): in the Break the round after, from an engine that says so or not", () => {
  const NOW = 1_800_000_000_000;
  const named = (name: string) => {
    const s = FIXTURES[name](NOW).state;
    const { outOfPlay: _sent, ...older } = s;
    const now = gameRound(s, SAMPLE_PLAN);
    assert.deepEqual(gameRound(older, SAMPLE_PLAN), now, `${name}: the same from an engine that sends no outOfPlay`);
    return now;
  };
  assert.deepEqual(named('play'), { coming: false, round: { number: 3, kind: 'normal' } });
  assert.deepEqual(named('celebrationBingo'), { coming: false, round: { number: 3, kind: 'normal' } }, 'its Celebration: still in play');
  assert.deepEqual(named('interval'), { coming: true, round: { number: 4, kind: 'normal' } });
  assert.deepEqual(named('intervalDesgraciat'), { coming: true, round: { number: 5, kind: 'desgraciat' } });
  assert.deepEqual(named('desgraciatIntro'), { coming: true, round: { number: 5, kind: 'desgraciat' } });
  assert.deepEqual(named('before'), { coming: true, round: { number: 1, kind: 'normal' } }, 'the doors: round 1 comes');
  const last = FIXTURES.celebrationLastEnd(NOW).events?.[0]?.event;
  assert.ok(last?.type === 'state');
  assert.deepEqual(gameRound(last, SAMPLE_PLAN), { coming: true, round: null }, "after the night's last round: none");
  // The words.
  assert.equal(S.night.nextRound, 'Propera quina');
  assert.equal(S.cards.engineCounts(251, 41, S.cards.comingRound(S.round({ number: 5, kind: 'desgraciat' }, SAMPLE_PLAN))), '251 cartrons en joc, 41 valen per a la Quina del Desgraciat');
  assert.equal(S.cards.engineCounts(251, 210, S.cards.currentRound), '251 cartrons en joc, 210 valen per a la quina actual');
  assert.equal(S.cards.engineCounts(1, 0, null), '1 cartró en joc');
});
