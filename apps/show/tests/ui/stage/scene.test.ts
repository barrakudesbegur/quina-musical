// Which scene the projector draws, and when the drum shows through.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { flowOf } from '../../../../../packages/ui/flow.ts';
import { drumShown, stageScene } from '../../../../stage/model/scene.ts';

const base = flowOf(null);

test('the scene follows the flow', () => {
  for (const scene of ['before', 'roundStart', 'play', 'interval', 'after'] as const) assert.equal(stageScene({ ...base, scene }), scene);
});

test("the night's Welcome is a scene of its own, with no drum; round 1's intro after it is the round's", () => {
  const at = (name: string) => stageScene(flowOf(FIXTURES[name]!(1_800_000_000_000).state));
  assert.deepEqual([at('openingWelcome'), at('openingIntro')], ['welcome', 'roundStart']);
  assert.equal(drumShown('welcome', null, false), false);
});

test('a Check or Celebration without its data stays on play (a Hold shows no change)', () => {
  assert.equal(stageScene({ ...base, scene: 'check', check: null }), 'play');
  assert.equal(stageScene({ ...base, scene: 'celebration', celebration: null }), 'play');
  const check = { claimId: 'c', cardId: 1, kind: 'line' as const, outcome: 'complete' as const, row: 0, otherRows: [], startAtMs: 0, total: 4, revealed: [], auto: false, cue: null, reviewing: false };
  assert.equal(stageScene({ ...base, scene: 'check', check }), 'check');
});

test('the drum shows in play and at the round start once the Shuffle is over; never behind a Celebration (F9)', () => {
  assert.equal(drumShown('play', null, false), true);
  assert.equal(drumShown('celebration', null, false), false, 'the Celebration draws on the plain night sky');
  assert.equal(drumShown('check', null, false), false);
  assert.equal(drumShown('interval', null, false), false);
  assert.equal(drumShown('roundStart', null, false), false, "the intro: the last round's drum stays covered, nothing landed");
  assert.equal(drumShown('roundStart', 'before', false), false);
  assert.equal(drumShown('roundStart', 'swirl', false), false);
  assert.equal(drumShown('roundStart', 'lock', false), false, 'the ring slows down in the vortex, which is the drum by then');
  assert.equal(drumShown('roundStart', 'done', false), true);
  assert.equal(drumShown('play', 'lock', false), false, 'in play a moment before the Shuffle ends on this screen: its own ring still turns');
  assert.equal(drumShown('play', 'done', false), true);
  assert.equal(drumShown('play', null, true), false, 'a technical pause covers it');
});
