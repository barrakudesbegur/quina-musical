import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { copyMusicCovers } from '../../scripts/music-covers.ts';

test('cloud artwork uses the relay paths without publishing music, metadata, audition files or symlinks', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-covers-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const out = path.join(root, 'dist');
  assert.equal(copyMusicCovers(root, out), 0);
  for (const file of [
    'hold/intro.jpg', 'interval/breaks/a.jpg', 'interval/pausa/b.jpg',
    'hold/audition/intro.jpg', 'hold/intro.flac', 'interval/breaks/a.flac',
    'interval/breaks/a.raw.json', 'interval/other/c.jpg', 'interval/pausa/invalid.name.jpg',
  ]) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), file);
  }
  fs.symlinkSync('intro.flac', path.join(root, 'hold', 'link.jpg'));
  assert.equal(copyMusicCovers(root, out), 3);
  for (const file of ['holdcovers/intro.jpg', 'intervalcovers/breaks/a.jpg', 'intervalcovers/pausa/b.jpg']) {
    assert.equal(fs.readFileSync(path.join(out, file), 'utf8'), file.replace('covers/', '/'));
  }
});
