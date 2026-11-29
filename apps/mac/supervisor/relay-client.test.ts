// What the app reads from the show's state (S5–S9's scene, the round, the songs counted, Pausa or a Hold) and which
// Wii remote it shows when several hosts report one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ShowState } from '@quina/protocol';
import { pickRemote, showGame } from './relay-client.ts';

const state = (o: Partial<ShowState>): Partial<ShowState> => ({
  scene: 'play', status: 'playing', round: { number: 3, kind: 'normal' } as ShowState['round'], queue: { position: 13, length: 70 }, pause: null, hold: null, ...o,
});

test('the round, its songs counted, Pausa and the Hold', () => {
  assert.deepEqual(showGame(state({})), { scene: 'play', status: 'playing', round: { number: 3, kind: 'normal' }, songsCounted: 14, paused: false, held: false, audioStalled: false });
  assert.equal(showGame(state({ pause: { sinceMs: 1, overlay: true } }))!.paused, true);
  assert.equal(showGame(state({ status: 'hold', hold: { sinceMs: 1, reason: 'hold', holdMusic: false } as ShowState['hold'] }))!.held, true);
  assert.equal(showGame(state({ scene: 'check', status: 'hold', hold: { sinceMs: 1, reason: 'claim', holdMusic: true } as ShowState['hold'] }))!.held, false, 'a Check is part of the round (S6)');
  assert.equal(showGame(state({ scene: 'roundStart', status: 'hold', hold: { sinceMs: 1, reason: 'music', holdMusic: false } as ShowState['hold'] }))!.held, false, "the intro's own Parlem is the round's start (S6, as CK:548)");
  assert.equal(showGame(state({ scene: 'before', queue: { position: -1, length: 0 } }))!.songsCounted, 0);
  assert.equal(showGame(state({ audioStalled: { sinceMs: 5 } }))!.audioStalled, true);
  assert.equal(showGame({}), null);
});

test('several remote hosts: a connected remote first, else the latest change', () => {
  const a = { connected: false, battery: 0.5, sinceMs: 30 };
  const b = { connected: true, battery: 0.8, sinceMs: 10 };
  const c = { connected: false, battery: 0.2, sinceMs: 40 };
  assert.equal(pickRemote([a, b, c]), b);
  assert.equal(pickRemote([a, c]), c);
  assert.equal(pickRemote([]), null);
});
