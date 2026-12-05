// The app reloads into the cloud's newer build by itself, at once (the user, 5 Dec 2026: "if they have to reload the
// site, they must do it"), but never mid-typing or mid-payment, nor mid-gesture on screen: logic/update-gate.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Activity } from '../../../../../packages/ui/client/live-update.ts';
import { PLAYER_CONFIG } from '../../../../player/config.ts';
import { reloadVerdict, type PlayerMoment } from '../../../../player/logic/update-gate.ts';
import { servedAtRoot } from '../../../../player/device/updates.ts';

const QUIET = PLAYER_CONFIG.update.quietMs;
const calm: PlayerMoment = { padTyping: false, ordering: false, choosing: false, bigMoment: false };
const still: Activity = { hidden: false, pressing: false, editing: false, sinceInputMs: QUIET };

test('a screen with nothing going on reloads into the new build', () => {
  assert.equal(reloadVerdict(calm, still, QUIET), 'now');
});

test('drawers no longer hold it: they come back after the reload (logic/update-restore.ts)', () => {
  // The gate has no drawer input at all: a drawer open is a calm moment like any other.
  assert.deepEqual(Object.keys(calm).sort(), ['bigMoment', 'choosing', 'ordering', 'padTyping']);
});

test('never with a number half typed, a text field in use, or an order being placed or paid, even in the background', () => {
  const busy: [Partial<PlayerMoment>, Partial<Activity>][] = [
    [{ padTyping: true }, {}],
    [{ ordering: true }, {}],
    [{}, { editing: true }],
  ];
  for (const [moment, activity] of busy) {
    const label = JSON.stringify({ ...moment, ...activity });
    assert.equal(reloadVerdict({ ...calm, ...moment }, { ...still, ...activity }, QUIET), 'wait', label);
    assert.equal(reloadVerdict({ ...calm, ...moment }, { ...still, ...activity, hidden: true, sinceInputMs: 3_600_000 }, QUIET), 'wait', `hidden ${label}`);
  }
});

test('on screen it waits out a finger down, a product being picked, the Check’s result and the your-song moment', () => {
  for (const [moment, activity] of [
    [{}, { pressing: true }],
    [{ choosing: true }, {}],
    [{ bigMoment: true }, {}],
  ] satisfies [Partial<PlayerMoment>, Partial<Activity>][]) {
    assert.equal(reloadVerdict({ ...calm, ...moment }, { ...still, ...activity, sinceInputMs: 60_000 }, QUIET), 'wait', JSON.stringify({ ...moment, ...activity }));
    assert.equal(reloadVerdict({ ...calm, ...moment }, { ...still, ...activity, hidden: true }, QUIET), 'now', `hidden ${JSON.stringify(moment)}`);
  }
});

test('on screen, a second and a half after the last touch, key or scroll, never mid-gesture', () => {
  assert.equal(QUIET, 1500);
  assert.equal(reloadVerdict(calm, { ...still, sinceInputMs: 0 }, QUIET), 'wait');
  assert.equal(reloadVerdict(calm, { ...still, sinceInputMs: QUIET - 1 }, QUIET), 'wait');
  assert.equal(reloadVerdict(calm, { ...still, sinceInputMs: QUIET }, QUIET), 'now');
});

test('in the background it reloads at once (no pause to wait for)', () => {
  assert.equal(reloadVerdict(calm, { ...still, hidden: true, sinceInputMs: 0 }, QUIET), 'now');
});

test('the worker only where the cloud serves the app, at the root (never the laptop’s /player/ pages)', () => {
  assert.ok(servedAtRoot('/'));
  assert.ok(servedAtRoot('/26/123'));
  assert.ok(!servedAtRoot('/player/'));
  assert.ok(!servedAtRoot('/player/index.html'));
});
