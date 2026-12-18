// The Mac app's own files never reset to defaults over a bad read (kept-file.ts, D631): a .bak before each save, an
// unreadable file moved aside (never saved over) and its .bak loaded instead; settings.json and the presets use it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { backupOf, brokenFile, readKept, writeKept } from './kept-file.ts';
import { defaultSettings, loadSettings, saveSettings, settingsFile } from './settings.ts';
import { appendPreset, presetsFile, readPresets } from './presets.ts';

const made: string[] = [];
process.once('exit', () => made.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));
const scratch = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-kept-'));
  made.push(dir);
  return dir;
};
const quiet = (lines: string[]) => (line: string) => void lines.push(line);
const isObject = (j: unknown) => Boolean(j) && typeof j === 'object';

test('each save keeps the file before it as .bak', () => {
  const file = path.join(scratch(), 'a.json');
  writeKept(file, '{"n":1}', isObject);
  assert.equal(fs.existsSync(backupOf(file)), false, 'nothing to keep before the first');
  writeKept(file, '{"n":2}', isObject);
  assert.equal(fs.readFileSync(backupOf(file), 'utf8'), '{"n":1}');
  assert.deepEqual(readKept(file, isObject), { n: 2 });
});

test("a file that can't be read is moved aside, its .bak loads, and the next save never goes over it", () => {
  const dir = scratch();
  const file = path.join(dir, 'a.json');
  writeKept(file, '{"n":1}', isObject);
  writeKept(file, '{"n":2}', isObject);
  fs.writeFileSync(file, '{"n":3, half');
  const lines: string[] = [];
  const at = Date.UTC(2026, 11, 18, 17, 50, 30, 123);
  assert.deepEqual(readKept(file, isObject, quiet(lines), at), { n: 1 }, 'the .bak');
  const aside = brokenFile(file, at);
  assert.equal(path.basename(aside), 'a.broken-2026-12-18T17-50-30-123Z.json');
  assert.equal(fs.readFileSync(aside, 'utf8'), '{"n":3, half', 'moved whole');
  assert.ok(lines.some((l) => l.includes('moved aside to')) && lines.some((l) => l.includes('.bak instead')));
  assert.deepEqual(readKept(file, isObject, quiet(lines)), { n: 1 }, 'again after the move: still the .bak');
  writeKept(file, '{"n":4}', isObject);
  assert.equal(fs.readFileSync(backupOf(file), 'utf8'), '{"n":1}', 'no file to keep: the .bak stays');
  assert.equal(fs.readFileSync(aside, 'utf8'), '{"n":3, half');

  // Broken again, with a save before any read: moved aside, never copied over the good .bak.
  fs.writeFileSync(file, 'garbage');
  writeKept(file, '{"n":5}', isObject, { log: quiet(lines), nowMs: at + 1 });
  assert.equal(fs.readFileSync(brokenFile(file, at + 1), 'utf8'), 'garbage');
  assert.equal(fs.readFileSync(backupOf(file), 'utf8'), '{"n":1}');
});

test("a broken file that can't be moved aside is never saved over", { skip: process.getuid?.() === 0 && 'root ignores permissions' }, () => {
  const dir = scratch();
  const file = path.join(dir, 'a.json');
  fs.writeFileSync(file, 'garbage');
  fs.chmodSync(dir, 0o555);
  try {
    assert.equal(readKept(file, isObject, () => {}), undefined);
    assert.throws(() => writeKept(file, '{"n":1}', isObject, { log: () => {} }));
  } finally {
    fs.chmodSync(dir, 0o755);
  }
  assert.equal(fs.readFileSync(file, 'utf8'), 'garbage');
});

test('settings.json: a damaged file loads the last good one, not the defaults', () => {
  const h = scratch();
  const first = { ...defaultSettings('2026'), port: 5991 };
  saveSettings(h, first);
  saveSettings(h, { ...first, port: 5992 });
  fs.writeFileSync(settingsFile(h), '{ "v": 1, "port": 59');
  const lines: string[] = [];
  assert.equal(loadSettings(h, '2026', quiet(lines)).port, 5991);
  assert.ok(fs.readdirSync(h).some((f) => /^settings\.broken-.+\.json$/.test(f)));
  assert.deepEqual(loadSettings(scratch(), '2026', () => {}), defaultSettings('2026'), 'no file and no .bak: the defaults');
});

test("the laptop's projector presets: a damaged file loads its .bak, and a new preset is added to that, not to an empty list", () => {
  const repo = scratch();
  const root = scratch();
  const a = { id: 'a', name: 'A', lagMs: 10, includes: 'A' };
  const b = { id: 'b', name: 'B', lagMs: 20, includes: 'B' };
  const c = { id: 'c', name: 'C', lagMs: 30, includes: 'C' };
  appendPreset(root, a);
  appendPreset(root, b);
  fs.writeFileSync(presetsFile(root), '[{"id": "a"');
  assert.deepEqual(readPresets(repo, root), [a]);
  appendPreset(root, c);
  assert.deepEqual(readPresets(repo, root), [a, c]);
  assert.ok(fs.readdirSync(path.dirname(presetsFile(root))).some((f) => /^projectors\.broken-.+\.json$/.test(f)));
});
