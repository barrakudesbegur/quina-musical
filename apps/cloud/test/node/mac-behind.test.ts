// After a deploy: whether the laptop's app draws the console and the projector as the site does (scripts/mac-behind.ts).
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { changedPages, releasedTag } from '../../scripts/mac-behind.ts';

test('only what the console or the projector draws counts: not docs, tests, the phone or the cloud', () => {
  const files = ['apps/console/components/PrizeList.svelte', 'apps/stage/config.ts', 'packages/ui/plan.ts', 'apps/console/README.md', 'packages/comandes/client.ts', 'packages/rules/heat.test.ts', 'apps/player/player.css', 'apps/cloud/src/worker.ts', 'docs/HANDOFF.md', ''];
  assert.deepEqual(changedPages(files), ['apps/console/components/PrizeList.svelte', 'apps/stage/config.ts', 'packages/ui/plan.ts']);
});

test("the app's tag comes from the appcast's redirect", () => {
  assert.equal(releasedTag('https://github.com/barrakudesbegur/quina-musical/releases/download/mac-v0.1.22/appcast.xml'), 'mac-v0.1.22');
  assert.equal(releasedTag(null), null);
  assert.equal(releasedTag('https://example.org/appcast.xml'), null);
});
