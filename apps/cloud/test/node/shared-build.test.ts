// The build files every deploy shares in R2 (src/domain/shared-build.ts, scripts/share-build.ts): which names, with which
// headers, and what a deploy still has to put there.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { sharedFile, sharedHeaders } from '../../src/domain/shared-build.ts';
import { filesToShare, readIndex } from '../../scripts/share-build.ts';

test('only names that carry their content: the build\'s hashed files and the covers\' hashed copies', () => {
  assert.deepEqual(sharedFile('/assets/player-B7zfEp5P.js'), { key: 'build/assets/player-B7zfEp5P.js', contentType: 'text/javascript; charset=utf-8' });
  assert.equal(sharedFile('/assets/player-B-FZgBzW.js')?.key, 'build/assets/player-B-FZgBzW.js');
  assert.equal(sharedFile('/assets/covers/12.3f9a1c0b7d22.jxl')?.contentType, 'image/jxl');
  assert.equal(sharedFile('/assets/covers/sheet.3f9a1c0b7d22.jpg')?.contentType, 'image/jpeg');
  for (const path of ['/assets/covers/sheet.jpg', '/assets/x', '/assets/player.js', '/assets/index.json', '/covers/12.jpg', '/assets/covers/12.jpg', '/cards/cards.json', '/assets/../blobs/abc-12345678.js', '/assets/a/b-12345678.js', '/assets/page-12345678.html'])
    assert.equal(sharedFile(path), null, path);
});

test("the fonts open to Stripe's card fields, as static/_headers does", () => {
  const font = sharedFile('/assets/nunito-latin-600-normal-Br8yIETf.woff2');
  assert.ok(font);
  assert.equal(sharedHeaders(font)['access-control-allow-origin'], '*');
  const script = sharedFile('/assets/player-B7zfEp5P.js');
  assert.ok(script);
  assert.equal(sharedHeaders(script)['access-control-allow-origin'], undefined);
});

test('a deploy puts only what is not there yet; an index it cannot read means all of it', (t) => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-share-test-'));
  t.after(() => fs.rmSync(dist, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dist, 'assets/covers'), { recursive: true });
  for (const file of ['assets/player-AAAAAAAA.js', 'assets/player-BBBBBBBB.css', 'assets/covers/7.0123456789ab.jpg', 'assets/notes.txt', 'index.html']) fs.writeFileSync(path.join(dist, file), file);
  const shared = readIndex(JSON.stringify({ keys: ['build/assets/player-AAAAAAAA.js', 3] }));
  assert.deepEqual(filesToShare(dist, shared).map((f) => f.key), ['build/assets/covers/7.0123456789ab.jpg', 'build/assets/player-BBBBBBBB.css']);
  for (const broken of ['', 'null', '{"keys":1}', '<html>']) assert.equal(filesToShare(dist, readIndex(broken)).length, 3, broken);
});
