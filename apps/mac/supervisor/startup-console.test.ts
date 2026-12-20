import assert from 'node:assert/strict';
import { test } from 'node:test';
import { APP_PROTOCOL_VERSION } from '@quina/protocol';
import type { AppServerHandlers } from './server.ts';
import { scratch } from './children/fake-show.ts';
import { Supervisor } from './supervisor.ts';
import { running, setupDone } from './test-worlds.ts';
import type { World } from './world.ts';

for (const enabled of [true, false]) {
  test(`show startup with automatic console opening ${enabled ? 'on' : 'off'}`, async t => {
    const files = scratch();
    const supervisor = new Supervisor({ home: files.home, repo: files.repo, root: files.base, port: 5968, log: () => {} });
    const control = supervisor as unknown as AppServerHandlers & {
      world: World;
      startShow(game: 'new', takeOver: boolean): Promise<void>;
      startShowChild(): Promise<'up'>;
      preflight(): Promise<void>;
    };
    const { world } = control;
    world.setup = setupDone();
    world.settings.openScreensAtStart = false;
    // The default must open even with a browser and cloud console. Opting out
    // must work even with no other console and the laptop-only checks enabled.
    if (enabled) {
      world.show.clients = [{ role: 'tablet', clientId: 'browser' }, { role: 'console', clientId: 'cloud:one' }];
      world.show.onlineConsoles = 1;
    } else {
      world.settings.openConsoleAtStart = false;
      world.settings.laptopOnly = true;
    }
    t.mock.method(control, 'startShowChild', async () => {
      world.sound = running(null).sound;
      return 'up';
    });
    t.mock.method(control, 'preflight', async () => {});
    const windows = () => world.windows.map(w => w.url);
    const consoleUrl = 'http://localhost:5968/console/';
    try {
      await control.startShow('new', false);
      assert.equal(world.life.kind, 'running');
      assert.deepEqual(windows(), enabled ? [consoleUrl] : []);
      // A replacement supervisor starts with these defaults. Swift reports
      // the actual window before receiving its first view, including a manual close.
      const hello = { type: 'hello', v: APP_PROTOCOL_VERSION, app: 'test', windowOpen: true } as const;
      const client = { ...hello, id: 1, ready: true, send: () => {} };
      control.onMessage(client, { ...hello, consoleOpen: !enabled });
      assert.deepEqual(windows(), enabled ? [] : [consoleUrl]);
      control.onMessage(client, hello);
      assert.deepEqual(windows(), enabled ? [] : [consoleUrl], 'a fresh connection leaves the current state intact');

      await supervisor.command({ cmd: 'openConsoleWindow' });
      const first = world.windows[0];
      await supervisor.command({ cmd: 'openConsoleWindow' });
      assert.deepEqual(windows(), [consoleUrl]);
      assert.equal(world.windows[0], first, 'reuse the app window');
      await supervisor.command({ cmd: 'setSetting', key: 'openConsoleAtStart', value: !enabled });
      assert.deepEqual(windows(), [consoleUrl], 'a preference change leaves the current window alone');
    } finally {
      await supervisor.shutdown('quit');
      files.done();
    }
  });
}
