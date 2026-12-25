// Where consoles connect: the relay when served by the laptop on the LAN, the cloud's console socket otherwise.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LINE_TIMES } from '@quina/protocol';
import { controlSocketLine, controlSocketReconnect, controlSocketUrl, isLocalHost, labelForId } from '../../../../packages/ui/client/endpoints.ts';
import { RECONNECT } from '../../engine/src/net/websocket.ts';

test('the laptop on a hotspot or this machine counts as local', () => {
  for (const h of ['localhost', '127.0.0.1', '192.168.43.12', '172.20.10.3', '10.0.0.5', 'quina.local', '[::1]', '172-20-10-3.quina-lan.barrakudesbegur.org']) assert.equal(isLocalHost(h), true, h);
  for (const h of ['quina.barrakudesbegur.org', 'example.workers.dev', '8.8.8.8', '172.32.0.1', '8-8-8-8.quina-lan.barrakudesbegur.org']) assert.equal(isLocalHost(h), false, h);
});

test('LAN pages use the relay; cloud pages the console socket, over wss', () => {
  assert.equal(controlSocketUrl('http://172.20.10.3:5174/console/'), 'ws://172.20.10.3:5174/ws');
  assert.equal(controlSocketUrl('https://172-20-10-3.quina-lan.barrakudesbegur.org:5175/console/', 'tablet'), 'wss://172-20-10-3.quina-lan.barrakudesbegur.org:5175/ws');
  assert.equal(controlSocketUrl('https://control.example.org/console/'), 'wss://control.example.org/ws/console');
});

test("a projector page takes the cloud's public projector socket; on the LAN the relay, like everyone", () => {
  assert.equal(controlSocketUrl('https://quina.barrakudesbegur.org/projector/?screen=2', 'drum'), 'wss://quina.barrakudesbegur.org/ws/projector');
  assert.equal(controlSocketUrl('http://localhost:5174/projector/?screen=1', 'drum'), 'ws://localhost:5174/ws');
  assert.equal(controlSocketUrl('https://quina.barrakudesbegur.org/console/', 'tablet'), 'wss://quina.barrakudesbegur.org/ws/console');
});

test("the relay's socket on the LAN retries quickly; the cloud's backs off to 30 s, where each try is a billed request", () => {
  for (const page of ['http://172.20.10.3:5174/console/', 'http://localhost:5174/projector/?screen=1', 'http://quina.local:5174/admin/']) assert.equal(controlSocketReconnect(page), RECONNECT.lan, page);
  for (const page of ['https://quina.barrakudesbegur.org/console/', 'https://quina.barrakudesbegur.org/projector/?screen=2', 'https://quina-dev.example.workers.dev/admin/']) assert.equal(controlSocketReconnect(page), RECONNECT.cloud, page);
  assert.deepEqual({ ...RECONNECT.lan }, { firstMs: 500, maxMs: 5000, stableMs: 0 });
  assert.ok(RECONNECT.cloud.maxMs >= 30_000 && RECONNECT.cloud.stableMs >= 60_000);
});

test('a console or Admin notices a dead line, fastest on the LAN; a projector page has its own clock pings', () => {
  assert.equal(controlSocketLine('http://172.20.10.3:5174/console/', 'tablet'), LINE_TIMES.lan);
  assert.equal(controlSocketLine('https://quina.barrakudesbegur.org/console/', 'tablet'), LINE_TIMES.cloud);
  assert.equal(controlSocketLine('https://quina.barrakudesbegur.org/projector/?screen=2', 'drum'), null);
});

test('labels become safe id prefixes', () => {
  assert.equal(labelForId('Mòbil admin'), 'Mobil_admin');
  assert.equal(labelForId('Tauleta'), 'Tauleta');
  assert.equal(labelForId('  ¡!  '), 'device');
});
