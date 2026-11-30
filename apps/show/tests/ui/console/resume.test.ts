// Parlem off (D347): a tap on the active Parlem or Aguanta ends the Hold (the «En espera» panel and its «Reprèn» went,
// F39); with no song (the fail music), Parlem off only ends Parlem and «Següent» starts the next song.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdPress } from '../../../../console/logic/hold-modes.ts';

test('a tap on the active mode ends the Hold; on the other one switches to it', () => {
  assert.deepEqual(holdPress('talk', 'talk'), { on: false }, 'Parlem off stays hold {on: false}: the engine keeps the music');
  assert.deepEqual(holdPress('stay', 'stay'), { on: false });
  assert.deepEqual(holdPress('stay', 'talk'), { on: true, duck: false });
  assert.deepEqual(holdPress('talk', null), { on: true, duck: true });
});

test("the safety net's alert (D366): after the audio stall, before the rest; the music stopped, or a song that didn't load", async () => {
  const { consoleAlert } = await import('../../../../console/logic/status.ts');
  const ok = { connected: true, showOnline: true, hasState: true, status: 'playing' as const };
  assert.equal(consoleAlert({ ...ok, musicAlert: 'silence' }), 'musicStopped');
  assert.equal(consoleAlert({ ...ok, musicAlert: 'loadFailed' }), 'loadFailed');
  assert.equal(consoleAlert({ ...ok, musicAlert: 'silence', audioStalled: true }), 'audioStalled');
  assert.equal(consoleAlert({ ...ok, musicAlert: 'silence', noCards: true }), 'musicStopped');
  assert.equal(consoleAlert({ ...ok, musicAlert: null }), null);
});
