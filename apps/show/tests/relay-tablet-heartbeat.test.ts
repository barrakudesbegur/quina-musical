import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';
import { peer, startRelay } from './support/relay.ts';

test('a half-open tablet leaves the relay list, a responsive one remains, neither loopback page is a LAN presenter', { timeout: 30_000 }, async () => {
  const relay = await startRelay([]);
  const engine = await peer(relay.ws, 'show', 'show');
  const healthy = await peer(relay.ws, 'tablet', 'healthy');
  const stuck = new WebSocket(relay.ws, { autoPong: false });
  try {
    await once(stuck, 'open');
    stuck.send(JSON.stringify({ v: 1, type: 'hello', role: 'tablet', clientId: 'stuck' }));
    const ids = (m: Record<string, unknown>) => m.type === 'relay.clients' ? (m.clients as { clientId: string; remoteTablet?: boolean }[]) : [];
    const both = await engine.hears((m) => ids(m).some((c) => c.clientId === 'stuck'), 'a joined tablet');
    assert.ok(!ids(both).some((c) => c.remoteTablet));
    let probes = 0;
    stuck.on('ping', () => probes++);
    await once(stuck, 'close');
    assert.ok(probes >= 2);
    const remaining = await engine.hears((m) => engine.heard.indexOf(m) > engine.heard.indexOf(both) && ids(m).some(c => c.clientId === 'healthy') && !ids(m).some(c => c.clientId === 'stuck'), 'the disconnect');
    assert.deepEqual(ids(remaining).map(c => c.clientId).sort(), ['healthy', 'show']);
  } finally {
    stuck.terminate();
    healthy.close();
    engine.close();
    await relay.stop();
  }
});
