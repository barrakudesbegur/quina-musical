import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import WebSocket from 'ws';
import { tabletProbe } from '../engine/src/runtime/tablet-probe.ts';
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
    engine.send({ v: 1, type: 'tablet.ping', clientId: 'stuck', sent: 101 });
    engine.send({ v: 1, type: 'tablet.ping', clientId: 'healthy', sent: 102 });
    const pong = await engine.hears(m => m.type === 'relay.tabletPong', 'the targeted pong');
    assert.equal(pong.clientId, 'healthy');
    assert.equal(pong.sent, 102);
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

test('a late reply cannot stand in for the current stage probe', () => {
  let now = 100;
  const sent: string[] = [];
  const probe = tabletProbe({
    nowMs: () => now,
    transport: { connected: true, connect() {}, send(text) { sent.push(text); return true; } },
  });
  assert.equal(probe.ready('stage'), false);
  probe.acknowledge('passive', now);
  assert.equal(probe.ready('stage'), false);
  probe.acknowledge('stage', now);
  assert.equal(probe.ready('stage'), true);
  now += 1_000;
  assert.equal(probe.ready('stage'), false);
  probe.acknowledge('stage', 100);
  assert.equal(probe.ready('stage'), false);
  assert.equal(sent.length, 2);
});
