// The projector page's redacted state and plan (packages/protocol/projector.ts, D348, M6): the stage draws the very same
// view from them as from the full state and plan, in every stage fixture, with or without the plan, the catalog and the
// notes between snapshots; and none of the private fields reaches the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkGamePlan, projectorClients, projectorEvent, projectorMessage, projectorPlan, projectorState, type GamePlan, type ShowState } from '@quina/protocol';
import { flowOf } from '../../../../../packages/ui/flow.ts';
import { FIXTURES, FIXTURE_CARDS, FIXTURE_NAMES, FIXTURE_SONGS } from '../../../../../packages/ui/fixtures/states.ts';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import type { Catalog } from '../../../../../packages/ui/data/catalog.ts';
import { stageView, type LiveNotes } from '../../../../stage/view.ts';

const NOW = 1_800_000_000_000;

const CATALOG: Catalog = {
  cards: new Map(Object.values(FIXTURE_CARDS).map((c) => [c.id, c] as const)),
  songs: new Map(Object.entries(FIXTURE_SONGS).map(([id, [title, artist]]) => [Number(id), { id: Number(id), title, artist }] as const)),
  cardTypes: null,
};

const NOTES: LiveNotes[] = [
  { landed: [], spin: null },
  { landed: [{ songId: 74, position: 99, atMs: NOW + 9e9 }], spin: { id: 'tr-x', spinStartAtMs: NOW, landAtMs: NOW + 5000, autoReleaseAtMs: null } },
];

const SECRET = { title: 'SECRET-NEXT-TITLE', name: 'SECRET-WINNER-NAME', notes: 'SECRET-WINNER-NOTES', seed: 987654321, warning: 'notSold' } as const;

/** A fixture's state with every private field filled with something recognisable. */
function withSecrets(state: ShowState): ShowState {
  return {
    ...state,
    phase: 'final',
    next: { songId: 900001, title: SECRET.title, artist: 'X' },
    possibleWinners: { line: [{ cardId: 900003, lines: [0], completedBy: 900001 }], bingo: [] },
    future: { lineAt: 4242, bingoAt: 4343, toLine: [0, 7], toBingo: [], markCounts: [5, 6] },
    standing: { count: 4545, cardIds: [900005] },
    prizes: { revealed: [{ round: 1, by: 'presenters' }] },
    resume: { round: 3, kind: 'normal', shuffleSeed: SECRET.seed, shuffleAttempts: 1, position: 2, lastSongId: 5, lineConfirmedFrom: null, text: 'SECRET-RESUME' },
    musicAlert: { kind: 'silence', sinceMs: NOW, song: null },
    audioStalled: { sinceMs: NOW },
    checkParlem: true,
    cards: { ...state.cards, inPlay: '1-180, 200-215' },
    history: [{ recipe: 'R7', family: 'build', exit: null, songId: 900001, hookId: 'h-secret', phase: 'final' }],
    claims: state.claims.map((c) => ({ ...c, completeSince: 41, warnings: [SECRET.warning], markedCard: [{ songId: 900006, landed: true }], revealUntil: 4848, cueNext: true })),
    winnerBook: { gameId: 'private-register', version: 1, removed: {}, manual: [
      { round: 1, cardId: 7, kind: 'line', atMs: NOW, claimId: 'manual-1', winningSongId: null, position: -1, name: SECRET.name, notes: SECRET.notes },
    ] },
    winners: [...state.winners, { round: 3, kind: 'line', cardId: 123, claimId: 'cl-x', winningSongId: 69, position: 3, atMs: NOW, name: SECRET.name, notes: SECRET.notes }],
    twoLevelHeld: { button: 'hold', clientId: 'Tauleta-ab12', label: 'Tauleta-ab12', sinceMs: NOW },
    sceneParlem: true,
    padOpen: { pad: 'claim', clientId: 'Tauleta-ab12', label: 'Tauleta-ab12', ready: true, presses: 0, sinceMs: NOW },
    chime: { sinceMs: 4949, durationMs: 6000 },
    schedule: { ...state.schedule, played: [{ number: 1, startMs: 5050, endMs: 5151 }], night: { targetEndMs: 5252, steeredEndMs: 5252, steer: null, public: { rounds: [], endMs: 5252 }, coming: [{ number: 2, startMs: 5353 }] } },
  };
}

test('the stage draws the same view from the projector state as from the full one, in every fixture', () => {
  for (const name of FIXTURE_NAMES) {
    for (const secrets of [false, true]) {
      const full = FIXTURES[name]!(NOW).state;
      const state = secrets ? withSecrets(full) : full;
      const redacted = projectorState(state);
      for (const plan of [SAMPLE_PLAN, null]) {
        for (const catalog of [CATALOG, null]) {
          for (const notes of NOTES) {
            const label = `${name} secrets=${secrets} plan=${!!plan} catalog=${!!catalog} notes=${notes.landed.length}`;
            assert.deepEqual(stageView(redacted, flowOf(redacted), plan, catalog, notes), stageView(state, flowOf(state), plan, catalog, notes), label);
          }
        }
      }
    }
  }
});

test('nothing private reaches a projector page: not the next song, the Phase, prizes, names, seeds or the consoles\' alerts', () => {
  for (const name of FIXTURE_NAMES) {
    const state = projectorState(withSecrets(FIXTURES[name]!(NOW).state));
    const json = JSON.stringify(state);
    for (const text of [SECRET.title, SECRET.name, SECRET.notes, SECRET.warning, 'SECRET-RESUME', 'h-secret', 'Tauleta-ab12', '1-180', 'S-1']) assert.ok(!json.includes(text), `${name}: ${text}`);
    for (const id of [900001, 900003, 900005, 900006, 4242, 4545, 4848, 4949, 5050, 5151, 5252, 5353, SECRET.seed]) assert.ok(!new RegExp(`\\b${id}\\b`).test(json), `${name}: ${id}`);
    assert.equal(state.phase, 'early', `${name}: the Phase is a placeholder`);
    assert.equal(state.next, null);
    assert.equal(state.prizes, undefined, `${name}: no prizes (D311)`);
    assert.equal(state.musicAlert, null);
    assert.equal(state.audioStalled, null);
    assert.equal(state.checkParlem, false);
    assert.equal(state.sceneParlem, false);
    assert.equal(state.padOpen, null);
    assert.equal(state.chime, null, `${name}: «Anunci»'s chime is the consoles'`);
    assert.equal(state.resume, null);
    assert.equal(state.history.length, 0);
    assert.ok(state.claims.every((c) => c.outcome === null && c.warnings.length === 0 && c.markedCard.length === 0), name);
    if (state.check && !state.check.cue) assert.equal(state.check.outcome, 'incomplete', `${name}: the outcome before the cue is a placeholder`);
  }
});

test('the console alone sees the planned suspense positions', () => {
  const full = FIXTURES.checkStarted(NOW).state;
  const redacted = projectorState(full);
  assert.deepEqual(full.check?.suspenseIndices, [3]);
  assert.ok(redacted.check && !('suspenseIndices' in redacted.check));
  assert.equal(JSON.stringify(redacted).includes('suspenseIndices'), false);
});

test('a suspense goes to a projector with its beats and without its answer, until it is out', () => {
  const [wrong, right] = [FIXTURES.checkHeartbeat(NOW).state, FIXTURES.checkHeartbeatPass(NOW).state];
  const last = (s: ShowState) => projectorState(s).check!.revealed.at(-1)!;
  assert.deepEqual([wrong, right].map((s) => s.check!.revealed.at(-1)!.landed), [false, true]);
  assert.equal(last(wrong).landed, last(right).landed);
  assert.ok(last(wrong).suspense!.heartbeatsMs.length > 0);
  const answered = structuredClone(wrong);
  answered.check!.revealed.at(-1)!.suspense!.answered = true;
  assert.equal(last(answered).landed, false);
});

test('a projector page hears only the events it draws: the coming songs, claims and health never', () => {
  const { state } = FIXTURES.play!(NOW);
  assert.deepEqual(projectorEvent(state), projectorState(state));
  assert.equal(projectorEvent({ v: 1, type: 'upcoming', songs: [] } as never), null);
  assert.equal(projectorEvent({ v: 1, type: 'claim.opened' } as never), null);
  const scheduled = { v: 1, type: 'transition.scheduled', phase: 'final', recipe: 'R7', recipeName: 'Build', hookId: '7-best-0', spinStartAtMs: 1, landAtMs: 2 } as never;
  assert.deepEqual(projectorEvent(scheduled), { ...(scheduled as object), phase: 'early', recipe: 'FADE', recipeName: '', hookId: '' });
});

/** The sample plan with every part a projector must not get filled in: prize pictures and details, volumes, the cheat sheet. */
const PLAN_WITH_SECRETS: GamePlan = {
  ...SAMPLE_PLAN,
  rounds: SAMPLE_PLAN.rounds.map((r) => ({
    ...r,
    line: r.line.map((p) => ({ ...p, detail: p.detail ?? 'SECRET-PRIZE-DETAIL', image: '/media/0123456789abcdef0123456789abcdef.png' })),
    bingo: r.bingo.map((p) => ({ ...p, detail: p.detail ?? 'SECRET-PRIZE-DETAIL' })),
  })),
  volumes: { music: 77 },
  cheatSheet: { claimRules: ['SECRET-CLAIM-RULE'], specialRoundRules: ['SECRET-SPECIAL-RULE'] },
};

test('the stage draws the same view from the projector plan as from the whole one, in every fixture', () => {
  const plan = projectorPlan(PLAN_WITH_SECRETS);
  for (const name of FIXTURE_NAMES) {
    const state = FIXTURES[name]!(NOW).state;
    for (const catalog of [CATALOG, null]) {
      for (const notes of NOTES) {
        assert.deepEqual(stageView(state, flowOf(state), plan, catalog, notes), stageView(state, flowOf(state), PLAN_WITH_SECRETS, catalog, notes), `${name} catalog=${!!catalog}`);
      }
    }
  }
});

test('the projector plan carries no prize words, pictures or counts, no cheat sheet and no volumes, and still reads as a plan', () => {
  const plan = projectorPlan(PLAN_WITH_SECRETS);
  const check = checkGamePlan(JSON.parse(JSON.stringify(plan)));
  assert.ok(check.ok, check.ok ? '' : check.errors.join('; '));
  assert.deepEqual(projectorPlan(plan), plan, 'redacting twice changes nothing');
  const json = JSON.stringify(plan);
  const prizes = PLAN_WITH_SECRETS.rounds.flatMap((r) => [...r.line, ...r.bingo]);
  const public_ = new Set([PLAN_WITH_SECRETS.title, ...PLAN_WITH_SECRETS.sponsors.map((s) => s.name)]);
  const words = [...new Set(prizes.flatMap((p) => [p.title, p.detail ?? '']))].filter((w) => w.length > 3 && !public_.has(w));
  assert.ok(words.length > 5, 'the sample plan has prizes');
  for (const word of words) assert.ok(!json.includes(JSON.stringify(word)), word);
  for (const text of ['SECRET-PRIZE-DETAIL', '/media/0123456789abcdef0123456789abcdef.png', 'SECRET-CLAIM-RULE', 'SECRET-SPECIAL-RULE']) assert.ok(!json.includes(text), text);
  assert.equal(plan.volumes, undefined);
  for (const [i, r] of plan.rounds.entries()) {
    const whole = PLAN_WITH_SECRETS.rounds[i]!;
    for (const kind of ['line', 'bingo'] as const) {
      const sponsors = [...new Set(whole[kind].flatMap((p) => (p.sponsorId ? [p.sponsorId] : [])))];
      assert.deepEqual(r[kind].map((p) => p.sponsorId), sponsors, `round ${r.number} ${kind}: one placeholder per sponsor, in bundle order`);
    }
  }
  assert.deepEqual(plan.sponsors, PLAN_WITH_SECRETS.sponsors, 'the stickers');
  assert.deepEqual(plan.schedule, PLAN_WITH_SECRETS.schedule, 'the schedule is public (phones have it)');
});

test('a projector page hears of the connected clients only whether the show page is on', () => {
  const clients = { v: 1, type: 'relay.clients', clients: [{ role: 'show', clientId: 'show-1a' }, { role: 'tablet', clientId: 'Tauleta-ab12' }, { role: 'cloud', clientId: 'laptop-3f' }] } as const;
  assert.deepEqual(projectorMessage(clients as never), { ...clients, clients: [{ role: 'show', clientId: 'show' }] });
  assert.deepEqual(projectorClients([{ role: 'tablet', clientId: 'Tauleta-ab12' }]), []);
});
