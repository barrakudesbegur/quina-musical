// «Cançons»' review server (review-server.ts, D630): the pages from the app's own build, the songs from its data folder,
// the saves through the review store with no derive (no Python in the app), and a port another program holds.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import type { Repertoire } from '../../show/relay/repertoire.ts';
import { ReviewStore } from '../../show/relay/review.ts';
import { hasReviewMedia, startReviewServer } from './review-server.ts';

const freePort = (): Promise<number> => new Promise((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const { port } = s.address() as net.AddressInfo;
    s.close(() => resolve(port));
  });
});

function place(): { root: string; dist: string; repertoire: Repertoire; store: ReviewStore } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-review-server-'));
  const dist = path.join(root, 'dist');
  fs.mkdirSync(path.join(dist, 'show/engine'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'show/engine/audition.html'), '<!doctype html><title>Hooks</title>');
  const dataDir = path.join(root, 'out');
  const cacheDir = path.join(root, 'cache');
  fs.mkdirSync(path.join(dataDir, 'analysis'), { recursive: true });
  fs.mkdirSync(path.join(cacheDir, '7'), { recursive: true });
  const repertoire = { name: '2026', dataDir, cacheDir, overridesDir: path.join(root, 'overrides'), coversDir: path.join(root, 'covers'), cardsJson: null } as unknown as Repertoire;
  const store = new ReviewStore({
    repertoire, notesFile: path.join(root, 'notes.jsonl'), dir: path.join(root, 'review'),
    cloud: () => null, forCloud: true, version: () => 'test', code: async () => null,
  });
  return { root, dist, repertoire, store };
}

test('the pages, the songs and the saves, from the app’s own build and data folder', async () => {
  const p = place();
  try {
    assert.equal(hasReviewMedia(p.repertoire), false, 'no analysis index, no audio: no «Cançons»');
    fs.writeFileSync(path.join(p.repertoire.dataDir, 'analysis/index.json'), '[]');
    fs.writeFileSync(path.join(p.repertoire.cacheDir, '7/mix.flac'), Buffer.alloc(1000, 1));
    assert.equal(hasReviewMedia(p.repertoire), true);
    const port = await freePort();
    const server = await startReviewServer({ port, distDir: p.dist, repertoire: p.repertoire, store: p.store });
    const url = `http://127.0.0.1:${port}`;
    try {
      const page = await fetch(`${url}/show/audition.html`);
      assert.equal(page.status, 200);
      assert.match(await page.text(), /<title>Hooks<\/title>/);
      assert.equal((await fetch(`${url}/`, { redirect: 'manual' })).headers.get('location'), '/show/audition.html');
      const audio = await fetch(`${url}/audio/7.flac`, { headers: { range: 'bytes=0-99' } });
      assert.equal(audio.status, 206, 'the songs stream by ranges');
      assert.equal((await audio.arrayBuffer()).byteLength, 100);
      assert.equal((await fetch(`${url}/analysis/index.json`)).status, 200);

      const later = { reviewLater: true };
      const saved = await fetch(`${url}/api/override/7?derive=0`, { method: 'POST', body: JSON.stringify(later) });
      assert.deepEqual(await saved.json(), { ok: true, derived: false, pending: 1 }, 'saved, kept for the cloud («Pendent de desar»)');
      assert.deepEqual(await (await fetch(`${url}/api/derive/7`, { method: 'POST' })).json(), { ok: true, derived: false, pending: 1 }, 'no Python here');
      assert.deepEqual(await (await fetch(`${url}/api/overrides`)).json(), { 7: later });
      assert.deepEqual(await (await fetch(`${url}/api/review-pending`)).json(), { pending: 1 });
      assert.equal(p.store.readJournal().length, 1, 'in the Mac’s journal');
      assert.equal((await fetch(`${url}/api/plan`)).status, 404, 'nothing else of the relay');
      assert.equal((await fetch(`${url}/show/../../etc/passwd`)).status, 404);
    } finally {
      await server.close();
    }
  } finally {
    fs.rmSync(p.root, { recursive: true, force: true });
  }
});

test('a port another program holds is a refusal, not a crash', async () => {
  const p = place();
  const port = await freePort();
  const other = net.createServer().listen(port, '127.0.0.1');
  await new Promise((resolve) => other.once('listening', resolve));
  try {
    await assert.rejects(startReviewServer({ port, distDir: p.dist, repertoire: p.repertoire, store: p.store }), /EADDRINUSE/);
  } finally {
    other.close();
    fs.rmSync(p.root, { recursive: true, force: true });
  }
});
