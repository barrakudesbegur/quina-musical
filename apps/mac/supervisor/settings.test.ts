// settings.json (plan §1.4): defaults, a damaged file, the Screens list's changes, «Preparació»'s ticks (F1), written
// private and atomically.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { addScreen, changeScreen, defaultSettings, loadSettings, parseSettings, removeScreen, saveSettings, settingsFile, tickChecklist } from './settings.ts';

const home = () => fs.mkdtempSync(path.join(os.tmpdir(), 'quina-settings-'));

test('no file: the defaults (one local screen at 12 m, port 5174, the local screens open at the start)', () => {
  const s = loadSettings(home(), '2026');
  assert.deepEqual(s, defaultSettings('2026'));
  assert.equal(s.port, 5174);
  assert.deepEqual(s.screens, [{ n: 1, name: 'Projector 1', where: 'local', displayId: null, preset: null, lagMs: 0, distanceM: 12 }]);
  assert.equal(s.openScreensAtStart, true);
  assert.equal(s.laptopOnly, false);
  assert.deepEqual(s.checklist, [], '«Preparació» starts unticked');
});

test('saved and read back, private to this user; the test mode is never kept (D356)', () => {
  const h = home();
  const s = { ...defaultSettings('2026'), laptopOnly: true, port: 5331, testMode: true } as ReturnType<typeof defaultSettings>;
  saveSettings(h, s);
  assert.equal(fs.statSync(settingsFile(h)).mode & 0o777, 0o600);
  const back = loadSettings(h, '2026');
  assert.equal(back.laptopOnly, true);
  assert.equal(back.port, 5331);
  assert.ok(!('testMode' in back));
  assert.deepEqual(fs.readdirSync(h), ['settings.json'], 'no temp file left');
});

test('a damaged or odd file: each bad value takes its default', () => {
  const h = home();
  fs.writeFileSync(settingsFile(h), '{ not json');
  assert.deepEqual(loadSettings(h, '2026'), defaultSettings('2026'));
  const s = parseSettings({ port: 80, laptopOnly: 'yes', repertoire: '../x', screens: [{ n: 1, name: '' }, { n: 2, name: 'B', distanceM: -3 }, { n: 2, name: 'dup' }], output: { uid: 7 } }, '2026');
  assert.equal(s.port, 5174);
  assert.equal(s.laptopOnly, false);
  assert.equal(s.repertoire, '2026');
  assert.deepEqual(s.screens.map((x) => [x.n, x.name, x.distanceM, x.where]), [[2, 'B', 12, 'local']]);
  assert.equal(s.output, null);
});

test('the Screens list: add numbers on, never the last one removed, changes checked', () => {
  let s = defaultSettings('2026');
  s = addScreen(s);
  assert.deepEqual(s.screens.map((x) => [x.n, x.name, x.where]), [[1, 'Projector 1', 'local'], [2, 'Projector 2', 'online']]);
  s = removeScreen(s, 1)!;
  assert.equal(removeScreen(s, 2), null, 'not the last screen');
  s = addScreen(s);
  assert.deepEqual(s.screens.map((x) => x.n), [2, 3], 'a number is never reused while… the highest goes on');
  s = changeScreen(s, 3, { name: "Pantalla de l'escenari", distanceM: 18, preset: null, lagMs: 120 })!;
  assert.deepEqual(s.screens[1], { n: 3, name: "Pantalla de l'escenari", where: 'online', displayId: null, preset: null, lagMs: 120, distanceM: 18 });
  assert.equal(changeScreen(s, 9, { name: 'x' }), null);
  assert.equal(changeScreen(s, 3, { name: '  ' }), null, 'a name is never empty');
});

test("«Preparació»'s ticks (F1): kept in the file in the list's order, each once; unknown ones dropped", () => {
  let s = defaultSettings('2026');
  s = tickChecklist(s, 'tabletClicks', true);
  s = tickChecklist(s, 'hotspot', true);
  s = tickChecklist(s, 'hotspot', true);
  assert.deepEqual(s.checklist, ['hotspot', 'tabletClicks'], "APP_CHECKLIST's order, never twice");
  s = tickChecklist(s, 'tabletClicks', false);
  s = tickChecklist(s, 'reach', false);
  assert.deepEqual(s.checklist, ['hotspot']);
  const h = home();
  saveSettings(h, s);
  assert.deepEqual(loadSettings(h, '2026').checklist, ['hotspot'], 'across launches');
  assert.deepEqual(parseSettings({ checklist: ['reach', 'bogus', 3, 'charger', 'reach'] }, '2026').checklist, ['charger', 'reach']);
  assert.deepEqual(parseSettings({ checklist: 'hotspot' }, '2026').checklist, []);
});

test('«Cançons» (D623): the checkout and the hooks server\'s port only from the file; an absolute path, a valid port', () => {
  assert.deepEqual(defaultSettings('2026').hooks, { checkout: null, port: 5180 });
  assert.deepEqual(parseSettings({ hooks: { checkout: '/Users/x/quina/', port: 5190 } }, '2026').hooks, { checkout: '/Users/x/quina/', port: 5190 });
  assert.deepEqual(parseSettings({ hooks: { checkout: 'quina', port: 80 } }, '2026').hooks, { checkout: null, port: 5180 });
  assert.deepEqual(parseSettings({ hooks: 'x' }, '2026').hooks, { checkout: null, port: 5180 });
});
