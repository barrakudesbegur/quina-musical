// What a request no static file matches gets (src/domain/static-miss.ts): the player's page for a page, 404 for a file.
// The 3 Dec blank player: /assets/player-B-FZgBzW.js, gone from the new deploy, got the page as its script.
import test from 'node:test';
import assert from 'node:assert/strict';
import { staticMiss } from '../../src/domain/static-miss.ts';

test("a page no file matches gets the player's page: card and table links, this and other editions, last year's root links", () => {
  for (const path of ['/26/123', '/26/', '/26', '/26/t/k7m2q', '/26/t/a1', '/26/t/fora-1', '/26/t/extra-8', '/26/t/preus-barra', '/25/7', '/cartro', '/console/whatever']) {
    assert.equal(staticMiss('GET', path, 'document'), 'page', path);
    assert.equal(staticMiss('GET', path, null), 'page', `${path} without Sec-Fetch-Dest (curl, an old browser)`);
    assert.equal(staticMiss('HEAD', path, null), 'page', `${path} HEAD`);
  }
  assert.equal(staticMiss('GET', '/26/123', 'empty'), 'page', "a fetch() of a page still gets it, as the SPA fallback gave it");
});

test('a missing build file, cards file, cover or icon is 404, never the page', () => {
  for (const path of ['/assets/player-B-FZgBzW.js', '/assets/player-CqA130VG.css', '/assets/nunito-latin-600-normal-Br8yIETf.woff2', '/assets/x', '/assets/', '/cards/cards.json', '/cards/', '/covers/17.jxl', '/intervalcovers/breaks/', '/holdcovers/', '/icons/player-192.png', '/icons/favicon.svg']) {
    assert.equal(staticMiss('GET', path, null), 'notFound', path);
    assert.equal(staticMiss('GET', path, 'document'), 'notFound', `${path} even as a navigation`);
  }
  for (const path of ['/build-files.json', '/player-sw.js', '/favicon.ico', '/26/123.js']) assert.equal(staticMiss('GET', path, null), 'notFound', `${path}: a name with an extension is a file`);
});

test('a script, stylesheet, image or font request is 404 whatever its path', () => {
  for (const dest of ['script', 'style', 'image', 'font', 'worker', 'manifest', 'Script']) assert.equal(staticMiss('GET', '/26/123', dest), 'notFound', dest);
});

test("the Worker's own prefixes and other methods never get the page", () => {
  for (const path of ['/api/nope', '/ws/nope', '/media/nope', '/mac/nope', '/hooks/nope', '/push/nope', '/feed/x', '/.well-known/x']) assert.equal(staticMiss('GET', path, null), 'notFound', path);
  assert.equal(staticMiss('GET', '/feedback', null), 'page', '/feed is a prefix only as a folder');
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS']) assert.equal(staticMiss(method, '/26/123', null), 'notFound', method);
});
