// The claim pad (D110, D126): chips with «+ Candidat», a number no printed card has refused in private, the claim
// «Comprovar» sends, and the engine's `unknownCard` rejection marking the chips it names. And F8: no song lands while
// it's open (the round kept in Aguanta, let go as the pad closes); F74: nor while the finalists' pad is open.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ShowState } from '@quina/protocol';
import {
  addTyped,
  NO_PAD_HOLD,
  openPad,
  PAD_HOLD,
  padAfterUnknown,
  padClaim,
  padHoldAfter,
  padKey,
  padReleaseCommand,
  removeChip,
  type ClaimPadRules,
  type ClaimPadState,
  type PadHold,
} from '../../../../console/logic/claim-pad.ts';
import { S } from '../../../../console/strings.ts';
import { ACTIONS } from '../../../../console/actions.ts';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { numpadKeys } from '../../../../../packages/ui/components/number-pad.ts';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const PRINTED = new Set([57, 123, 204]);
const rules: ClaimPadRules = { maxDigits: 4, max: 9999, maxCards: 3, known: (id) => PRINTED.has(id) };
const noCatalogue: ClaimPadRules = { ...rules, known: () => null };
const type = (pad: ClaimPadState, digits: string, r = rules) => [...digits].reduce((p, d) => padKey(p, d as '0', r), pad);

test('«+ Candidat» turns the typed number into a chip and empties the field; a repeat or nothing typed adds nothing', () => {
  let pad = type(openPad(), '57');
  ({ pad } = addTyped(pad, rules));
  assert.deepEqual(pad.chips, [{ cardId: 57, unknown: false }]);
  assert.equal(pad.digits, '');
  assert.equal(addTyped(pad, rules).outcome, 'empty');
  const again = addTyped(type(pad, '57'), rules);
  assert.equal(again.outcome, 'duplicate');
  assert.equal(again.pad.chips.length, 1);
  assert.equal(again.pad.digits, '');
});

test('a number no printed card has is refused here: it stays typed, in red, until it is edited (D126)', () => {
  const refused = addTyped(type(openPad(), '1204'), rules);
  assert.equal(refused.outcome, 'unknown');
  assert.equal(refused.pad.refused, true);
  assert.equal(refused.pad.digits, '1204', 'kept, to be corrected');
  assert.equal(padClaim(refused.pad, rules, 'line'), null, 'nothing reaches the engine');
  assert.equal(padKey(refused.pad, 'back', rules).refused, false, 'editing clears the red');
  assert.equal(addTyped(type(openPad(), '1204', noCatalogue), noCatalogue).outcome, 'added', 'without the catalogue the engine checks');
});

test('«Comprovar» claims the chips, then the number still typed, in order; one card is `cardId`', () => {
  let pad = type(openPad(), '204');
  ({ pad } = addTyped(pad, rules));
  pad = type(pad, '57');
  assert.deepEqual(padClaim(pad, rules, 'bingo'), { cardIds: [204, 57], kind: 'bingo' });
  assert.deepEqual(padClaim(type(openPad(), '123'), rules, 'line'), { cardId: 123, kind: 'line' });
  assert.equal(padClaim(openPad(), rules, 'line'), null);
  assert.equal(padClaim(type(pad, '9'), rules, 'bingo'), null, '579 is no printed card');
  assert.deepEqual(padClaim(removeChip(pad, 204), rules, 'bingo'), { cardId: 57, kind: 'bingo' });
});

test('at most the claim command\'s cards: the pad is full', () => {
  let pad = openPad();
  for (const n of ['57', '123', '204']) ({ pad } = addTyped(type(pad, n), rules));
  assert.equal(pad.chips.length, 3);
  assert.equal(addTyped(type(pad, '1', noCatalogue), noCatalogue).outcome, 'full');
});

test("the engine's unknownCard rejection brings the claim back, the numbers it names marked, and «Comprovar» waits", () => {
  const back = padAfterUnknown({ cardIds: [57, 999, 1204], kind: 'bingo' }, '999,1204');
  assert.deepEqual(back.chips, [
    { cardId: 57, unknown: false },
    { cardId: 999, unknown: true },
    { cardId: 1204, unknown: true },
  ]);
  assert.equal(padClaim(back, noCatalogue, 'bingo'), null, 'until the marked chips are removed');
  assert.deepEqual(padClaim(removeChip(removeChip(back, 999), 1204), noCatalogue, 'bingo'), { cardId: 57, kind: 'bingo' });
  assert.deepEqual(padAfterUnknown({ cardId: 5000 }, null).chips, [{ cardId: 5000, unknown: false }], 'no detail: nothing marked');
});

test('the pad says what «Comprovar» claims', () => {
  assert.equal(S.numpad.submit([]), 'Comprovar');
  assert.equal(S.numpad.submit([57]), 'Comprovar el #57');
  assert.equal(S.numpad.submit([57, 204]), 'Comprovar 2 cartrons');
  assert.equal(S.numpad.submitNote('line', [57, 204]), 'Línia · #57 i #204');
});

const NOW = 1_800_000_000_000;
const at = (name: string) => FIXTURES[name]!(NOW).state as ShowState;
/** The snapshots one after another, the pad open throughout: each step's ask, and the memory at the end. */
function run(states: ShowState[], open = true, memory: PadHold = NO_PAD_HOLD) {
  const asks: boolean[] = [];
  for (const state of states) {
    const step = padHoldAfter(state, memory, open);
    asks.push(step.ask);
    memory = step.memory;
  }
  return { asks, memory };
}

test('F8: opening the pad over a round in play holds it in Aguanta, once, and again after any let-go while it is open', () => {
  assert.deepEqual(PAD_HOLD, { on: true, duck: false }, 'Aguanta (the song at full volume), never Parlem (D363)');
  // Opens while a song plays; the next snapshot still says playing (the hold on its way): asked once.
  const opened = run([at('play'), at('play')]);
  assert.deepEqual(opened.asks, [true, false]);
  assert.deepEqual(opened.memory, { held: true, asked: true });
  // The Aguanta shows; then Parlem is tapped off on the pad (or the remote's B let go): playing again, asked again.
  const letGo = run([at('stay'), at('play'), at('stay')], true, opened.memory);
  assert.deepEqual(letGo.asks, [false, true, false]);
  // A Spin in flight is held too (the Aguanta cancels it, as Aguanta does), and a Suspens.
  assert.equal(run([at('spin')]).asks[0], true);
  assert.equal(run([at('suspense')]).asks[0], true);
});

test('F8: already held (Parlem, Aguanta, Pausa), or in a Check or a Celebration, the pad asks for nothing', () => {
  for (const name of ['hold', 'stay', 'pause', 'check', 'celebration', 'roundStart']) {
    const { asks, memory } = run([at(name)]);
    assert.deepEqual(asks, [false], name);
    assert.equal(memory.held, false, `${name}: nothing of the pad's to let go`);
  }
  assert.deepEqual(run([at('play')], false).asks, [false], 'the pad closed: nothing');
});

test("the pad in Pausa leaves it as it is, open or closed: opened there, or over a Spin whose cancelling brought Pausa back (a resumed round's first)", () => {
  // Opened during Pausa: nothing asked, nothing let go.
  const opened = run([at('pause'), at('pause')]);
  assert.deepEqual(opened.asks, [false, false]);
  assert.equal(padReleaseCommand(at('pause'), opened.memory), null);
  // Over a Spin: its Aguanta is asked for once, the Spin goes, and Pausa shows.
  const spin = run([at('spin'), at('pause'), at('pause')]);
  assert.deepEqual(spin.asks, [true, false, false]);
  assert.equal(padReleaseCommand(at('pause'), spin.memory), null, '«Torna a la quina» keeps the Pausa');
  // «Comprovar» from there: the Check takes the round over.
  assert.deepEqual(run([at('check')], false, spin.memory).memory, NO_PAD_HOLD);
});

test("F8: closing the pad lets its Aguanta go; Parlem chosen since, someone else's Hold, or a claim's Check stay", () => {
  const held = { held: true, asked: false };
  assert.deepEqual(padReleaseCommand(at('stay'), held), { on: false }, 'the round plays on as before');
  assert.equal(padReleaseCommand(at('hold'), held), null, 'Parlem pressed on the pad: the presenters\' choice stays');
  assert.equal(padReleaseCommand(at('pause'), held), null);
  assert.equal(padReleaseCommand(at('stay'), NO_PAD_HOLD), null, 'an Aguanta that was on before the pad opened');
  assert.deepEqual(padReleaseCommand(at('play'), { held: true, asked: true }), { on: false }, 'closed before its Aguanta showed: both reach the engine, in order');
  assert.equal(padReleaseCommand(null, held), null);
  // The claim went: its Check takes the round over, and the pad's memory goes (the pad is closed by then).
  assert.deepEqual(run([at('stay'), at('check')], false, held).memory, NO_PAD_HOLD);
  assert.deepEqual(run([at('stay')], false, held).memory, held, 'the claim on its way (an unknown card brings the pad back): kept');
});

test("F74: the finalists' pad holds a Desgraciat round in Aguanta as the claim pad does, before and during the finale", () => {
  // «Final a l'escenari» pressed with songs on auto (the round playing, 9 or 143 standing): asked once, as F8.
  for (const name of ['desgraciat', 'desgraciatNine']) assert.deepEqual(run([at(name), at(name)]).asks, [true, false], name);
  // «+ Finalista» during the finale: the same.
  assert.deepEqual(run([at('finale')]).memory, { held: true, asked: true });
  // The finalists sent: the pad's Aguanta goes, as «Torna a la quina» lets it go (D387: the songs go on as set).
  assert.deepEqual(padReleaseCommand(at('stay'), { held: true, asked: false }), { on: false });
});

test("F74: the console wires the finalists' pad into F8's Hold: open, closed, sent (by its button, A or the key), refused", () => {
  const model = readFileSync(path.resolve(import.meta.dirname, '../../../../console/model.svelte.ts'), 'utf8');
  const body = (name: string) => {
    const start = model.indexOf(`\n  ${name}`);
    assert.ok(start >= 0, name);
    return model.slice(start, model.indexOf('\n  }', start));
  };
  assert.match(body('private keepPadHold('), /padHoldAfter\(state, this\.padHold, this\.pad !== null \|\| this\.finalePad !== null\)/, 'either pad open holds');
  assert.match(body('openFinalePad('), /this\.keepPadHold\(this\.show\.state\)/, 'the press holds at once');
  assert.match(body('closeFinalePad('), /this\.releasePadHold\(\)/, '«Torna a la quina» lets it go');
  // Every way the set leaves goes through `act` (the pad's button, the remote's A, the laptop's key): it closes the pad
  // and lets the Aguanta go there.
  assert.match(body('act = '), /cmd === 'finale' && reqId !== null && this\.finalePad\) \{\s*this\.finaleSent = \{ reqId, pad: this\.finalePad \};\s*this\.finalePad = null;\s*this\.releasePadHold\(\);/);
  assert.match(body('finalePadSubmit('), /this\.act\('finale', command\)/);
  // A refused set brings the pad back, holding again.
  assert.match(model, /finalePadAfterRefusal\(this\.finaleSent\.pad, finale\);\s*this\.finaleSent = null;\s*this\.keepPadHold\(this\.show\.state\);/);
});

test("F20: the claim pad's ↵ is the keypad's, under the 9 (⌫ 0 ↵), doing what the top right's «+ Candidat» did", () => {
  const keys = numpadKeys({ enter: true });
  assert.deepEqual(keys.slice(9), ['back', '0', 'enter'], 'the last row');
  assert.equal(keys.indexOf('enter') % 3, keys.indexOf('9') % 3, "in the 9's column");
  assert.deepEqual(numpadKeys({ deleteKey: 'end' }).slice(9), [null, '0', 'back'], "the phone's, unchanged");
  assert.deepEqual(numpadKeys({ row: true, enter: true }).slice(-3), ['0', 'back', 'enter'], "Cerca's row, unchanged");
  const pad = readFileSync(path.resolve(import.meta.dirname, '../../../../console/components/ClaimPad.svelte'), 'utf8');
  assert.match(pad, /<NumberPad[^>]*\senter\s[^>]*onkey=\{\(key\) => \(key === 'enter' \? add\(\) : press\(key\)\)\}/s, '↵ adds the typed number');
  assert.equal('padAdd' in ACTIONS, false, 'no «+ Candidat» button on the pad');
  assert.equal(S.numpad.enter, 'Afegeix el número com a candidat');
});
