// Every reason, sound and command the protocol knows has its own Catalan text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REJECT_REASONS, SOUND_NAMES } from '@quina/protocol';
import { CONSOLE_COMMANDS } from '../../../../console/config.ts';
import { S, commandText, reasonText, soundText } from '../../../../console/strings.ts';

test('every rejection reason has a message', () => {
  for (const reason of REJECT_REASONS) assert.ok(S.reasons[reason], `missing reason ${reason}`);
  assert.equal(reasonText('somethingNew'), S.reasonFallback);
});

test('every sound has a label', () => {
  for (const name of SOUND_NAMES) assert.ok(S.sounds.names[name], `missing sound ${name}`);
  assert.equal(soundText('tada'), 'Tatxan!');
});

test('every command the console sends has a label; others fall back', () => {
  for (const cmd of CONSOLE_COMMANDS) assert.ok(S.commands[cmd], `missing command ${cmd}`);
  assert.equal(commandText('overrideNextRecipe'), S.commandFallback);
  assert.equal(commandText('next'), 'Següent');
  assert.equal(commandText(null), S.commandFallback);
});

test('a card named by its number reads «#57» (components-v2.md §11, 28 Nov): the winner form, the winners list', () => {
  assert.equal(S.celebration.cards([57]), 'Cartró #57', "the Celebration's winner form title");
  assert.equal(S.celebration.cards([57, 204]), 'Cartrons #57, #204');
  assert.equal(S.winnersList.item('line', 57), 'Línia · Cartró #57');
  assert.equal(S.winnersList.item('bingo', 204), 'Quina · Cartró #204');
});

test('«Nova partida» points at the doors’ button: no click on the show page starts anything (D304)', () => {
  assert.ok(S.tests.resetNote.includes(`«${S.before.start}»`));
  assert.doesNotMatch(S.tests.resetNote, /finestra del show/);
});

test('no state has a chip under the song (the user, F14 for a Spin, Q30 for every state): the ring beside it shows the state', () => {
  assert.equal('chip' in S.nowPlaying.ring, false);
  assert.equal('suspenseOpen' in S.nextSong, false, 'nor does the next song say «Suspens obert» (Q30): the ring shows the Suspense');
});

test('the next song shows no «N s per aterrar» (the user, F17): the landing countdown is in the ring by «Ara sona»', () => {
  assert.equal('toLand' in S.nextSong, false);
  assert.equal('landsIn' in S.nextSong, false);
  assert.equal(S.nowPlaying.ring.spinAhead.value(7) + S.nowPlaying.ring.spinAhead.unit, '+7 s');
});
