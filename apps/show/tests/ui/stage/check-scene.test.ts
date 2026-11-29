// The Check as the projector draws it (render/check.ts), on a fake DOM (support/fake-dom.ts): one page shows Check after
// Check, so what one Check leaves on its nodes must never hide the next one's marks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FakeElement, installFakeDom } from '../support/fake-dom.ts';
import { flowOf } from '../../../../../packages/ui/flow.ts';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { STAGE } from '../../../../stage/config.ts';
import { stageView } from '../../../../stage/view.ts';

installFakeDom();
const { CheckScene } = await import('../../../../stage/render/check.ts');

const NOW = 1_800_000_000_000;

/** The just-started Check fixture's view (nothing revealed yet), as a Check of `cardId` that started at `startAtMs` (its own claim). */
function checkView(cardId: number, startAtMs: number) {
  const base = FIXTURES.checkStarted(NOW).state;
  const state = { ...base, check: { ...base.check!, claimId: `cl-${cardId}`, cardId, startAtMs } };
  const view = stageView(state, flowOf(state), SAMPLE_PLAN, null);
  if (view.body.scene !== 'check') throw new Error(`a ${view.body.scene}, not a Check`);
  return view.body;
}

/** The type badge's mark: whether it shows, and the icons in it. */
function typeMark(scene: InstanceType<typeof CheckScene>): { shown: boolean; icons: number; state: string | undefined } {
  const mark = (scene.root as unknown as FakeElement).querySelector('.check__type-mark')!;
  const badge = (scene.root as unknown as FakeElement).querySelector('.check__type')!;
  return { shown: !mark.hidden, icons: mark.children.length, state: badge.dataset.state };
}

test("the card-type badge gets its ✓ on every Check a page shows, the second and later ones too (it lost it from the second)", () => {
  const scene = new CheckScene();
  const lead = STAGE.checkTypeLeadMs;
  for (const [n, cardId, start] of [[1, 57, NOW], [2, 123, NOW + 60_000], [3, 204, NOW + 120_000]] as const) {
    const body = checkView(cardId, start);
    assert.notEqual(body.check.cardType, null, 'a known card: its badge shows');
    scene.render(body);
    scene.tick(start + 100);
    assert.deepEqual(typeMark(scene), { shown: false, icons: 0, state: 'pending' }, `Check ${n}: no mark before the type step`);
    scene.tick(start + lead + 100);
    assert.deepEqual(typeMark(scene), { shown: true, icons: 1, state: 'ok' }, `Check ${n}: the ✓ in the badge`);
  }
});
