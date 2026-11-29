// The Wii Remote's status between consoles (protocol events.ts remote.status): what a console accepts, and what the
// relay passes on from the host (the Mac app's supervisor, M7, or a console) to the other consoles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROTOCOL_VERSION, SUPERVISOR_CLIENT_ID, readRemoteStatus, remoteStatusMessage } from '@quina/protocol';
import { peer, startRelay } from './support/relay.ts';

test('remote.status: battery, drops and the last drop are read when well formed, left out otherwise', () => {
  const base = { v: PROTOCOL_VERSION, type: 'remote.status', connected: true, battery: 0.8, sinceMs: 5 };
  assert.deepEqual(readRemoteStatus({ ...base, clientId: 'tablet-1' }), { connected: true, battery: 0.8, sinceMs: 5, clientId: 'tablet-1' }, 'an older host');
  assert.deepEqual(readRemoteStatus({ ...base, drops: 3, lastDropMs: 1200 }), { connected: true, battery: 0.8, sinceMs: 5, drops: 3, lastDropMs: 1200, clientId: '' });
  assert.deepEqual(readRemoteStatus({ ...base, drops: 0, lastDropMs: null })?.lastDropMs, null);
  const odd = readRemoteStatus({ ...base, battery: 7, drops: -1, lastDropMs: 'soon' });
  assert.deepEqual(odd, { connected: true, battery: null, sinceMs: 5, clientId: '' });
  assert.equal(readRemoteStatus({ ...base, drops: 1.5 })?.drops, undefined);
  assert.equal(readRemoteStatus({ ...base, connected: 'yes' }), null);
  assert.deepEqual(readRemoteStatus(remoteStatusMessage({ connected: false, battery: null, sinceMs: 9, drops: 2, lastDropMs: 8 })), { connected: false, battery: null, sinceMs: 9, drops: 2, lastDropMs: 8, clientId: '' });
});

test('the relay passes a host\'s drops on: the consoles\' chip and the app warn of a remote at the edge of its range', async () => {
  const relay = await startRelay([]);
  try {
    const host = await peer(relay.ws, 'admin', SUPERVISOR_CLIENT_ID);
    const tablet = await peer(relay.ws, 'tablet', 'Tauleta-1');
    host.send({ ...remoteStatusMessage({ connected: true, battery: 0.15, sinceMs: 100, drops: 2, lastDropMs: 90 }) });
    const heard = readRemoteStatus(await tablet.hears((m) => m.type === 'remote.status', 'the host\'s remote'));
    assert.deepEqual(heard, { connected: true, battery: 0.15, sinceMs: 100, drops: 2, lastDropMs: 90, clientId: SUPERVISOR_CLIENT_ID });
    const later = await peer(relay.ws, 'tablet', 'Tauleta-2');
    const replayed = readRemoteStatus(await later.hears((m) => m.type === 'remote.status', 'the replay on hello'));
    assert.equal(replayed?.drops, 2, 'a console that says hello later hears them too');
    for (const p of [host, tablet, later]) p.close();
  } finally {
    await relay.stop();
  }
});
