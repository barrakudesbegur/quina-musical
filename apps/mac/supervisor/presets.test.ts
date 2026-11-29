// Projector presets (presets.ts, D349, D379): the repo's shipped ones and the data root's own, merged by id with the data
// root's winning; a new one goes to the data root only. Without QUINA_ROOT both are the repo's one file, as before.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { appendPreset, presetsFile, readPresets } from './presets.ts';

const made: string[] = [];
process.once('exit', () => made.forEach((dir) => fs.rmSync(dir, { recursive: true, force: true })));
const scratch = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-presets-'));
  made.push(dir);
  return dir;
};
const write = (dir: string, list: unknown) => {
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  fs.writeFileSync(presetsFile(dir), `${JSON.stringify(list, null, 2)}\n`);
};
const epson = { id: 'epson', name: 'Epson del Casino', lagMs: 80, includes: 'EPSON' };
const benq = { id: 'benq', name: 'BenQ', lagMs: 40, includes: 'BenQ' };

test('without QUINA_ROOT: the repo\'s presets, and a new one appended to the same file', () => {
  const repo = scratch();
  write(repo, [epson, { id: 'broken', name: 'no lag' }]);
  assert.deepEqual(readPresets(repo, repo), [epson], 'an entry without its fields is left out');
  appendPreset(repo, benq);
  assert.deepEqual(readPresets(repo, repo), [epson, benq]);
  assert.equal(fs.readFileSync(presetsFile(repo), 'utf8'), `${JSON.stringify([epson, benq], null, 2)}\n`, 'two spaces, a final newline');
});

test("with a data root: merged by id, the data root's win in place, its own come last; writes go to the data root only", () => {
  const [repo, root] = [scratch(), scratch()];
  write(repo, [epson, benq]);
  const shipped = fs.readFileSync(presetsFile(repo), 'utf8');
  assert.deepEqual(readPresets(repo, root), [epson, benq], 'no data/ in the data root yet');
  const tuned = { ...epson, lagMs: 95 };
  const casal = { id: 'casal', name: 'Casal', lagMs: 120, includes: 'Optoma' };
  appendPreset(root, tuned);
  appendPreset(root, casal);
  assert.deepEqual(readPresets(repo, root), [tuned, benq, casal]);
  assert.equal(fs.readFileSync(presetsFile(repo), 'utf8'), shipped, "the repo's file is never written");
  assert.deepEqual(JSON.parse(fs.readFileSync(presetsFile(root), 'utf8')), [tuned, casal], "only the laptop's own presets");
  write(repo, [epson, benq, { id: 'nou', name: 'Nou', lagMs: 10, includes: 'Nou' }]);
  assert.deepEqual(readPresets(repo, root).map((p) => p.id), ['epson', 'benq', 'nou', 'casal'], "a later app's new preset shows too");
});
