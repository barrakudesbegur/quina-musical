// The preflight as the Mac app runs it (M8, plan §4): the same verdicts in its Catalan (words.ts CA), and its own
// rows: the two playlists (D366), the projector screens instead of the show page, the engine's output and audio clock,
// sleep passing on the app's keep-awake, the Wii remote's fix without «Connectar».
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as checks from '../../laptop/preflight/checks.ts';
import { CA, EN } from '../../laptop/preflight/words.ts';

test('every Catalan word is there for every English one', () => {
  assert.deepEqual(Object.keys(CA).sort(), Object.keys(EN).sort());
});

test('the playlists: Pausa\'s and the Break\'s, each track with its audio (D366)', () => {
  const index = { tracks: [{ slug: 'a' }, { slug: 'b' }, { slug: 'c' }] };
  assert.deepEqual(checks.musicSetCheck('pausa', index, () => true, CA), { group: 'Repertoire', name: 'Pause music', status: 'pass', detail: '3 cançons' });
  assert.deepEqual(checks.musicSetCheck('breaks', index, (slug) => slug !== 'b', CA), { group: 'Repertoire', name: 'Break music', status: 'fail', detail: '1 cançó sense àudio: b' });
  assert.equal(checks.musicSetCheck('breaks', null, () => true).status, 'fail');
  assert.equal(checks.musicSetCheck('pausa', index, () => true).detail, '3 tracks');
});

test('the screens: several are normal; a local one missing fails, an online one warns', () => {
  const screens = [{ name: 'Projector 1', where: 'local' as const, connected: true }, { name: 'Projector 2', where: 'online' as const, connected: true }];
  assert.deepEqual(checks.screensCheck(screens, CA), { group: 'Network', name: 'Screens', status: 'pass', detail: '2 de 2 connectades' });
  assert.equal(checks.screensCheck([screens[0]!, { ...screens[1]!, connected: false }], CA).status, 'warn');
  const local = checks.screensCheck([{ ...screens[0]!, connected: false }, screens[1]!], CA);
  assert.deepEqual([local.status, local.detail], ['fail', 'Sense connectar: Projector 1']);
});

test("the engine's output and clock, the app's keep-awake", () => {
  assert.deepEqual(checks.engineOutputCheck({ name: 'Scarlett 2i2 (USB)', transport: 'usb', lost: false }, CA).detail, 'Scarlett 2i2 (USB)');
  assert.equal(checks.engineOutputCheck({ name: 'AirPods', transport: 'bluetooth', lost: false }, CA).status, 'fail');
  assert.equal(checks.engineOutputCheck({ name: 'Altaveus del MacBook Pro (el portàtil)', transport: 'builtin', lost: false }, CA).status, 'warn');
  assert.deepEqual(checks.engineOutputCheck({ name: 'Scarlett 2i2 (USB)', transport: 'usb', lost: true }, CA), { group: 'Laptop', name: 'Audio output', status: 'fail', detail: 'Scarlett 2i2 (USB) no hi és: el show continua en silenci fins que torni' });
  assert.equal(checks.engineOutputCheck(null, CA).status, 'warn', 'no device by choice: test mode');
  assert.equal(checks.engineClockCheck(null, CA), null);
  assert.equal(checks.engineClockCheck('stalled', CA)?.status, 'fail');
  assert.deepEqual(checks.keepAwakeCheck(CA), { group: 'Laptop', name: 'Sleep', status: 'pass', detail: "L'app manté el portàtil despert" });
});

test('the Catalan of a few verdicts: the app\'s words, no terminal commands, no «Connectar»', () => {
  assert.equal(checks.songsCheck(new Set([1, 2]), new Set([1, 2]), [], [], CA).detail, '2 amb àudio');
  assert.equal(checks.songsCheck(new Set([1, 2]), new Set([1, 2]), [2], [], CA).detail, '1 cançó sense àudio: 2. «Baixa els fitxers»');
  const wii = checks.wiiRemoteCheck(null, 0, CA).detail;
  assert.doesNotMatch(wii, /Connectar/);
  assert.match(checks.wiiRemoteCheck(null, 0).detail, /Comandament → Connectar/, 'the command line keeps its Chrome console until the switch');
  assert.equal(checks.powerCheck('Now drawing from \'Battery Power\' -InternalBattery-0 64%', CA).detail, 'Amb bateria (64 %): endolleu el portàtil.');
  assert.equal(checks.clockCheck('+0.012 +/- 0.004 time.apple.com 17.253.4.125', CA).detail, 'Sincronitzat');
  assert.equal(checks.linkCheck({ updatedAtMs: 0, cloud: 'online', gameId: 'g', journalled: 3, ackSeq: 3, pending: 0, uploader: { kind: 'syncing' } }, 1000, CA).detail, 'Al dia');
  assert.equal(checks.gameCheck({ updatedAtMs: 0, cloud: 'online', gameId: 'g', journalled: 3, ackSeq: 3, pending: 0, uploader: { kind: 'syncing' } }, { gameId: 'g', seq: 3 }, '26', null, CA).detail, 'La mateixa que la del portàtil');
  for (const detail of [checks.distCheck('dist is stale', CA).detail, checks.songsCheck(new Set(), new Set(), [], [], CA).detail]) assert.doesNotMatch(detail, /npm /);
});
