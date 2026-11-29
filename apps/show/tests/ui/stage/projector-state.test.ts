// The projector page's redacted state (packages/protocol/projector.ts, D348): the stage draws the very same view from
// it as from the full state, in every stage fixture, with or without the plan, the catalog and the notes between
// snapshots; and none of the private fields reaches the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projectorEvent, projectorState, type ShowState } from '@quina/protocol';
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
    winners: [...state.winners, { round: 3, kind: 'line', cardId: 123, claimId: 'cl-x', winningSongId: 69, position: 3, atMs: NOW, name: SECRET.name, notes: SECRET.notes, slip: 'S-1' }],
    twoLevelHeld: { button: 'hold', clientId: 'Tauleta-ab12', label: 'Tauleta-ab12', sinceMs: NOW },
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
    for (const id of [900001, 900003, 900005, 900006, 4242, 4545, 4848, SECRET.seed]) assert.ok(!new RegExp(`\\b${id}\\b`).test(json), `${name}: ${id}`);
    assert.equal(state.phase, 'early', `${name}: the Phase is a placeholder`);
    assert.equal(state.next, null);
    assert.equal(state.prizes, undefined, `${name}: no prizes (D311)`);
    assert.equal(state.musicAlert, null);
    assert.equal(state.audioStalled, null);
    assert.equal(state.checkParlem, false);
    assert.equal(state.resume, null);
    assert.equal(state.history.length, 0);
    assert.ok(state.claims.every((c) => c.outcome === null && c.warnings.length === 0 && c.markedCard.length === 0), name);
    if (state.check && !state.check.cue) assert.equal(state.check.outcome, 'incomplete', `${name}: the outcome before the cue is a placeholder`);
  }
});

test('a projector page hears only the events it draws: the coming songs, claims and health never', () => {
  const { state } = FIXTURES.play!(NOW);
  assert.deepEqual(projectorEvent(state), projectorState(state));
  assert.equal(projectorEvent({ v: 1, type: 'upcoming', songs: [] } as never), null);
  assert.equal(projectorEvent({ v: 1, type: 'claim.opened' } as never), null);
  const scheduled = { v: 1, type: 'transition.scheduled', phase: 'final', recipe: 'R7', recipeName: 'Build', spinStartAtMs: 1, landAtMs: 2 } as never;
  assert.deepEqual(projectorEvent(scheduled), { ...(scheduled as object), phase: 'early', recipe: 'FADE', recipeName: '' });
});
