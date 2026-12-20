import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scratch } from './children/fake-show.ts';
import { Supervisor } from './supervisor.ts';
import { setupDone } from './test-worlds.ts';
import type { World } from './world.ts';

test('startup opens one laptop console only if no presenter console reconnected', async t => {
  const files = scratch();
  const supervisor = new Supervisor({ home: files.home, repo: files.repo, root: files.base, port: 5968, log: () => {} });
  const control = supervisor as unknown as { world: World; ensureStartupConsole(at: number): void };
  const { world } = control;
  world.setup = setupDone();
  world.life = { kind: 'running', sinceMs: Date.now() };
  const check = () => control.ensureStartupConsole(Date.now() + 5500);
  const windows = () => world.windows.map(w => w.url);
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.now() });
  try {
    world.show.clients = [{ role: 'admin', clientId: 'admin-1' }, { role: 'drum', clientId: 'screen-1' }];
    check();
    t.mock.timers.tick(5000);
    assert.deepEqual(windows(), []);
    world.show.clients.push({ role: 'tablet', clientId: 'presenter' });
    t.mock.timers.tick(500);
    assert.deepEqual(windows(), [], 'a LAN console reconnected during startup');

    world.show.clients = [{ role: 'console', clientId: 'cloud:one' }];
    check();
    t.mock.timers.tick(5500);
    assert.deepEqual(windows(), [], 'older links still report consoles by id');
    world.show.onlineConsoles = 1;
    check();
    t.mock.timers.tick(5500);
    assert.deepEqual(windows(), [], 'a cloud presenter is already connected');

    world.show.onlineConsoles = 0;
    check();
    t.mock.timers.tick(5500);
    assert.deepEqual(windows(), ['http://localhost:5968/console/'], 'cloud Admin alone cannot run the show');
    world.windows = [];
    world.show.clients = [];
    t.mock.timers.tick(11000);
    assert.deepEqual(windows(), [], 'opening once respects a later close');

    check();
    await supervisor.command({ cmd: 'openConsoleWindow' });
    assert.equal(windows().length, 1);
    world.windows = [];
    t.mock.timers.tick(5500);
    assert.deepEqual(windows(), [], 'a manual open followed by close cancels the startup request');

    check();
    world.life = { kind: 'stopped' };
    t.mock.timers.tick(5500);
    assert.deepEqual(windows(), [], 'a stopped show never gets a console');
  } finally {
    t.mock.timers.reset();
    await supervisor.shutdown('quit');
    files.done();
  }
});
