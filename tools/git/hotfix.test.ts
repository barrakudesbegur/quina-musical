// The hotfix's two renames and its choice of certificate. The real thing, with a show playing, is hotfix-rehearsal.ts.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { identityOf, swap, type Places } from './hotfix.ts';

const app = (dir: string, version: string) => {
  fs.mkdirSync(path.join(dir, 'Contents'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'Contents', 'version'), version);
  return dir;
};
const version = (dir: string) => fs.readFileSync(path.join(dir, 'Contents', 'version'), 'utf8');

test('the new app goes in place, the one before is kept, and going back undoes it', { skip: process.platform !== 'darwin' }, () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hotfix-'));
  try {
    const p: Places = { installed: app(path.join(root, 'Applications', 'Quina Musical.app'), 'old'), home: root, store: path.join(root, 'store') };
    const at = (d: string) => path.join(p.store, d, 'Quina Musical.app');
    const [fix, before, undone] = [at('new'), at('before'), at('undone')];
    app(fix, 'fix 1');
    swap(p, fix, before);
    assert.deepEqual([version(p.installed), version(before), version(fix)], ['fix 1', 'old', 'fix 1']);
    swap(p, before, undone);
    assert.deepEqual([version(p.installed), version(before), version(undone)], ['old', 'old', 'fix 1']);
    // Nothing to put in place: nothing moves.
    fs.rmSync(fix, { recursive: true });
    assert.throws(() => swap(p, fix, before), /Nothing to put in place/);
    assert.equal(version(p.installed), 'old');
    assert.deepEqual(fs.readdirSync(path.dirname(p.installed)), ['Quina Musical.app'], 'nothing left beside it');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('only the installed app\'s own team signs it, and only for distribution outside the App Store', () => {
  const listed = `  1) ${'A'.repeat(40)} "Apple Development: Someone (AAAAAAAAAA)"
  2) ${'B'.repeat(40)} "Developer ID Application: Another (BBBBBBBBBB)"
  3) ${'C'.repeat(40)} "Developer ID Application: Ours (CCCCCCCCCC)"
     3 valid identities found`;
  assert.equal(identityOf(listed, 'CCCCCCCCCC'), 'C'.repeat(40));
  assert.equal(identityOf(listed, 'AAAAAAAAAA'), null);
  assert.equal(identityOf(listed, ''), null);
});
