// «Reprèn» and Parlem off (D347): over a song both end the Hold; with no song (Hold music, the fail music, a bed),
// Parlem off only ends Parlem and «Reprèn» starts the next song.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resumeCommand, holdPress } from '../../../../console/logic/hold-modes.ts';

const song = { songId: 4, title: 'A song', artist: 'Someone' };

test('«Reprèn» over a song ends the Hold, as Parlem off does', () => {
  assert.deepEqual(resumeCommand({ current: song }), { cmd: 'hold', args: { on: false } });
  assert.deepEqual(holdPress('talk', 'talk'), { on: false });
});

test('«Reprèn» with no song starts the next one; Parlem off there only ends Parlem', () => {
  assert.deepEqual(resumeCommand({ current: null }), { cmd: 'next' });
  assert.deepEqual(holdPress('talk', 'talk'), { on: false }, 'Parlem off stays hold {on: false}: the engine keeps the music');
});
