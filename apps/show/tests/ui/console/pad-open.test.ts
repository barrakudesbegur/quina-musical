// A pad open on a console, told to every console (Q33), and the remote's presses of it from another console (Q34).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ShowState } from '@quina/protocol';
import { CONSOLE } from '../../../../console/config.ts';
import { NO_PAD_OPEN, NO_PAD_PRESSES, ownPad, padElsewhere, padOpenStep, padPressStep, type OwnPad, type PadOpenMemory } from '../../../../console/logic/pad-open.ts';
import { isOwnId } from '../../../../console/logic/two-level-lock.ts';

const ME = 'Tauleta-ab12';
const OTHER = 'Portatil-cd34';
const isOwn = (id: string) => isOwnId(id, ME);
const RULES = CONSOLE.padOpen;
const T0 = 1_800_000_000_000;
const shown = (clientId: string, pad: OwnPad['pad'], ready: boolean, extra: Partial<NonNullable<ShowState['padOpen']>> = {}): ShowState['padOpen'] => ({
  pad,
  clientId,
  label: clientId,
  ready,
  presses: 0,
  sinceMs: T0,
  ...extra,
});

test('ownPad: the claim pad (ready with a number to claim), else the finalists\' pad (ready once it can send), else none', () => {
  assert.deepEqual(ownPad({ claimable: true }, null), { pad: 'claim', ready: true });
  assert.deepEqual(ownPad({ claimable: false }, null), { pad: 'claim', ready: false });
  assert.deepEqual(ownPad(null, { sendable: false }), { pad: 'finale', ready: false });
  assert.equal(ownPad(null, null), null);
});

test('Q33: the pad opening is sent at once, once; then nothing until the refresh, while the state shows it', () => {
  const claim: OwnPad = { pad: 'claim', ready: false };
  const open = padOpenStep(claim, null, isOwn, NO_PAD_OPEN, T0, RULES);
  assert.deepEqual(open.send, { pad: 'claim', ready: false });
  // Not shown yet (on its way): not sent again until retryMs.
  assert.equal(padOpenStep(claim, null, isOwn, open.memory, T0 + 200, RULES).send, null);
  assert.deepEqual(padOpenStep(claim, null, isOwn, open.memory, T0 + RULES.retryMs, RULES).send, { pad: 'claim', ready: false }, 'lost on the way: again');
  // Shown: quiet until the refresh, then said again (the engine forgets one unheard of).
  const s = shown(ME, 'claim', false);
  assert.equal(padOpenStep(claim, s, isOwn, open.memory, T0 + RULES.refreshMs - 1, RULES).send, null);
  const refresh = padOpenStep(claim, s, isOwn, open.memory, T0 + RULES.refreshMs, RULES);
  assert.deepEqual(refresh.send, { pad: 'claim', ready: false });
  assert.equal(refresh.memory.atMs, T0 + RULES.refreshMs);
});

test('Q33: a number typed (the big button can send) is sent at once; so is another pad', () => {
  const memory: PadOpenMemory = { sent: 'claim:false', atMs: T0 };
  assert.deepEqual(padOpenStep({ pad: 'claim', ready: true }, shown(ME, 'claim', false), isOwn, memory, T0 + 100, RULES).send, { pad: 'claim', ready: true });
  assert.deepEqual(padOpenStep({ pad: 'finale', ready: false }, shown(ME, 'claim', false), isOwn, memory, T0 + 100, RULES).send, { pad: 'finale', ready: false });
});

test('Q33: closing sends `pad: null` while the state still shows this console\'s pad, and nothing once it doesn\'t', () => {
  const memory: PadOpenMemory = { sent: 'claim:true', atMs: T0 };
  const close = padOpenStep(null, shown(ME, 'claim', true), isOwn, memory, T0 + 100, RULES);
  assert.deepEqual(close.send, { pad: null });
  assert.equal(padOpenStep(null, shown(ME, 'claim', true), isOwn, close.memory, T0 + 200, RULES).send, null, 'on its way');
  assert.equal(padOpenStep(null, null, isOwn, close.memory, T0 + 300, RULES).send, null);
  assert.equal(padOpenStep(null, shown(OTHER, 'claim', true), isOwn, NO_PAD_OPEN, T0, RULES).send, null, "another console's pad isn't this one's to close");
  assert.equal(padOpenStep(null, null, isOwn, NO_PAD_OPEN, T0, RULES).send, null);
});

test("Q33: another console's open pad wins until it closes; then this one asks", () => {
  const claim: OwnPad = { pad: 'claim', ready: true };
  const other = shown(OTHER, 'finale', true);
  assert.equal(padOpenStep(claim, other, isOwn, NO_PAD_OPEN, T0, RULES).send, null);
  assert.deepEqual(padOpenStep(claim, null, isOwn, NO_PAD_OPEN, T0 + 5000, RULES).send, { pad: 'claim', ready: true });
});

test('Q33: through the cloud the holder is `cloud:` and this console\'s id', () => {
  const memory: PadOpenMemory = { sent: 'claim:true', atMs: T0 };
  assert.equal(padOpenStep({ pad: 'claim', ready: true }, shown(`cloud:${ME}`, 'claim', true), isOwn, memory, T0 + 100, RULES).send, null);
  assert.equal(padElsewhere({ padOpen: shown(`cloud:${ME}`, 'claim', true) }, isOwn), null);
});

test("Q34: padElsewhere is another console's open pad, never this console's own", () => {
  assert.deepEqual(padElsewhere({ padOpen: shown(OTHER, 'finale', false) }, isOwn), { pad: 'finale', ready: false });
  assert.equal(padElsewhere({ padOpen: shown(ME, 'finale', true) }, isOwn), null);
  assert.equal(padElsewhere({ padOpen: null }, isOwn), null);
  assert.equal(padElsewhere(null, isOwn), null);
});

test('Q34: this console runs its pad\'s big button once per press another console made, only while that pad is open here', () => {
  const claim: OwnPad = { pad: 'claim', ready: true };
  // The pad's first snapshot: what it shows is the baseline.
  const first = padPressStep(shown(ME, 'claim', true), claim, isOwn, NO_PAD_PRESSES);
  assert.deepEqual(first, { run: false, seen: { sinceMs: T0, presses: 0 } });
  const pressed = padPressStep(shown(ME, 'claim', true, { presses: 1 }), claim, isOwn, first.seen);
  assert.deepEqual(pressed, { run: true, seen: { sinceMs: T0, presses: 1 } });
  assert.equal(padPressStep(shown(ME, 'claim', true, { presses: 1 }), claim, isOwn, pressed.seen).run, false, 'the same press once');
  // A press already counted when this console first sees its pad (a reconnect) never runs.
  assert.equal(padPressStep(shown(ME, 'claim', true, { presses: 3, sinceMs: T0 + 9 }), claim, isOwn, pressed.seen).run, false);
  // The pad closed here meanwhile, or it's another pad: nothing.
  assert.equal(padPressStep(shown(ME, 'claim', true, { presses: 2 }), null, isOwn, pressed.seen).run, false);
  assert.equal(padPressStep(shown(ME, 'claim', true, { presses: 2 }), { pad: 'finale', ready: true }, isOwn, pressed.seen).run, false);
  // Another console's pad: never this console's to press.
  assert.deepEqual(padPressStep(shown(OTHER, 'claim', true, { presses: 5 }), claim, isOwn, pressed.seen), { run: false, seen: NO_PAD_PRESSES });
});
