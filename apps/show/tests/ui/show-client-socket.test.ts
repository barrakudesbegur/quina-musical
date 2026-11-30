// Which waits a page's control socket takes (packages/ui/client/show-client.ts, endpoints.ts controlSocketReconnect): a
// console, Admin or projector page served by the cloud backs off toward 30 s, as every try there is a billed request;
// one served by the laptop retries its relay as quickly as before (0.5 s doubling to 5 s). Here the server is down.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { ShowClient } from '../../../../packages/ui/client/show-client.ts';
import { advance, fakeWebSocket, gaps, serverDown } from '../support/fake-websocket.ts';

/** A page at `href` with its control socket on the fake, the server down, ten minutes on mocked timers. */
function tenMinutesAt(t: TestContext, href: string, role: 'tablet' | 'drum') {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 0 });
  t.mock.method(Math, 'random', () => 1);
  Object.defineProperty(globalThis, 'location', { value: new URL(href), configurable: true });
  t.after(() => Reflect.deleteProperty(globalThis, 'location'));
  const world = fakeWebSocket(t, serverDown);
  new ShowClient({ role, label: 'Tauleta' }).start();
  advance(t, 600_000);
  return world;
}

test('a console page on the cloud backs off to 30 s between tries: 25 in ten minutes, not 122', (t) => {
  const world = tenMinutesAt(t, 'https://quina.barrakudesbegur.org/console/', 'tablet');
  assert.equal(world.sockets[0]?.url, 'wss://quina.barrakudesbegur.org/ws/console');
  assert.equal(Math.max(...gaps(world.tries)), 30_030);
  assert.equal(world.tries.length, 25);
});

test('a projector page on the cloud backs off the same way', (t) => {
  const world = tenMinutesAt(t, 'https://quina.barrakudesbegur.org/projector/?screen=2', 'drum');
  assert.equal(world.sockets[0]?.url, 'wss://quina.barrakudesbegur.org/ws/projector');
  assert.equal(world.tries.length, 25);
});

test("a console page on the laptop's LAN retries its relay every 5 s at most, as before", (t) => {
  const world = tenMinutesAt(t, 'http://172.20.10.3:5174/console/', 'tablet');
  assert.equal(world.sockets[0]?.url, 'ws://172.20.10.3:5174/ws');
  assert.deepEqual(gaps(world.tries).slice(0, 6), [530, 1030, 2030, 4030, 5030, 5030]);
  assert.equal(world.tries.length, 122);
});
