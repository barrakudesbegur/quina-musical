// A transition copied from the hook editor says what it is and plays again from its text (engine/src/transitions/copy.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { copyText, parseCopied, type CopiedTransition } from '../engine/src/transitions/copy.ts';

const taken: CopiedTransition = {
  quina: 'transition', type: 'D15', phase: 'mid', seed: 42, asked: null, history: [], from: { song: 79, hookSec: 121.3 }, into: { song: 2, hookSec: 20.02, leadInSec: 1.5, avoid: ['R6'] }, atSec: -1.24,
};

test('the text reads well and carries the whole transition', () => {
  const text = copyText(taken, { from: 'Break Free', into: 'AL GOLPITO' });
  assert.equal(text.split('\n')[0], 'Instrumental braker: Break Free (2:01.3) → AL GOLPITO (0:20.0), mid, playhead 1.2 s before the landing');
  assert.deepEqual(parseCopied(`listen to this one\n${text}\nit cuts too early`), taken);
  assert.deepEqual(parseCopied(`> ${text.split('\n')[1]} (this)`), taken, 'quoted, with words around it');
});

test('a text without one, or cut short, is none', () => {
  assert.equal(parseCopied('the braker sounds odd'), null);
  assert.equal(parseCopied('{"quina":"transition","type":"D1'), null);
});
