// The hand fixes over the relay (relay/server.ts), on a scratch data root: the quick review of the hooks reads them all at
// once and writes each decision at once, the song derived again behind it (POST /api/derive/<id>).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startRelay } from './support/relay.ts';

test('every song’s overrides at once, and a save that only writes the file', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-overrides-'));
  const dir = path.join(root, 'data/repertoires/default/overrides');
  fs.mkdirSync(dir, { recursive: true });
  const hook = { autoHooks: { '4-auto-0': { tag: 'best', downbeatSec: 12.5, provisional: true } } };
  fs.writeFileSync(path.join(dir, '4.json'), JSON.stringify(hook));
  fs.writeFileSync(path.join(dir, '5.json'), '{ broken');
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'not a song');
  const relay = await startRelay([], { QUINA_ROOT: root });
  const url = relay.ws.replace('ws:', 'http:').replace(/\/ws$/, '');
  try {
    const all = async () => (await fetch(`${url}/api/overrides`)).json();
    assert.deepEqual(await all(), { 4: hook }, 'a file that is not JSON is left out');
    const approved = { autoHooks: { '4-auto-0': { tag: 'best', downbeatSec: 12.5 } } };
    const save = (id: number, body: unknown) => fetch(`${url}/api/override/${id}?derive=0`, { method: 'POST', body: JSON.stringify(body) });
    assert.deepEqual(await (await save(4, approved)).json(), { ok: true });
    assert.equal(fs.readFileSync(path.join(dir, '4.json'), 'utf8'), `${JSON.stringify(approved, null, 2)}\n`);
    await save(6, { reviewLater: true });
    await save(4, {});
    assert.deepEqual(await all(), { 6: { reviewLater: true } }, 'an empty override is no file');
    const derive = await fetch(`${url}/api/derive/4`, { method: 'POST' });
    assert.equal(((await derive.json()) as { ok: boolean }).ok, false, 'nothing prepared in this root: it says so');
  } finally {
    await relay.stop();
    fs.rmSync(root, { recursive: true, force: true });
  }
});
