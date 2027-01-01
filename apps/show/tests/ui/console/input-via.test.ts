// How a console's command was given rides in its reqId for the activity log (tools/activity/README.md): a tap or a key
// as the page's input says (console/input-via.ts), the Wii remote's 'wii' as its session says (wii/session.ts, through
// the client's withVia). The prefix, the console's label, stays as it was: consoles read a sender from it.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { reqIdVia, type CommandVia, type RemoteStatus } from '@quina/protocol';
import { ShowClient } from '../../../../../packages/ui/client/show-client.ts';
import type { Transport } from '../../../engine/src/net/bus.ts';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { trackInputVia, viaOfEvent } from '../../../../console/input-via.ts';
import { WiiSession, type WiiHost } from '../../../../console/wii/session.ts';

/** A connected client whose sent commands are kept. */
function client(): { client: ShowClient; sent: () => { cmd: string; reqId: string }[] } {
  const frames: string[] = [];
  const transport: Transport = { connected: true, connect: (handlers) => {
    handlers.open();
    handlers.message(JSON.stringify({ v: 1, type: 'relay.clients', clients: [{ role: 'show', clientId: 'show' }] }));
    handlers.message(JSON.stringify(FIXTURES.play!(Date.now()).state));
  }, send: (text) => (frames.push(text), true) };
  const c = new ShowClient({ role: 'tablet', label: 'Taula', transport }).start();
  return { client: c, sent: () => frames.map((f) => JSON.parse(f)).filter((m) => m.type === 'cmd') };
}

test('an input event says how it was given: a pointer or a click is a tap, a key (or Enter on a button) a key', () => {
  assert.equal(viaOfEvent({ type: 'pointerdown' }), 'tap');
  assert.equal(viaOfEvent({ type: 'click', detail: 1 }), 'tap');
  assert.equal(viaOfEvent({ type: 'click', detail: 0 }), 'key');
  assert.equal(viaOfEvent({ type: 'keydown' }), 'key');
  assert.equal(viaOfEvent({ type: 'focus' }), null);
});

test("the page's input is the command's while it is handled, and while a finger stays down (a long press)", (t: TestContext) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const page = new EventTarget();
  const input = trackInputVia(page);
  const { client: c, sent } = client();
  c.inputVia = input.current;
  // The console's own handlers listen after the tracker (it listens in the capture phase, on the window).
  page.addEventListener('click', () => c.send('next'));
  page.addEventListener('keydown', () => c.send('setPace', { delta: 1 }));
  page.dispatchEvent(Object.assign(new Event('click'), { detail: 1 }));
  page.dispatchEvent(new Event('keydown'));
  t.mock.timers.tick(1);
  c.send('getState');
  page.dispatchEvent(new Event('pointerdown'));
  t.mock.timers.tick(600);
  c.send('back'); // a long press's timer, the finger still down
  page.dispatchEvent(new Event('pointerup'));
  t.mock.timers.tick(1);
  c.send('padOpen', { pad: null });
  input.stop();
  // The first is the client's own getState as it connects.
  assert.deepEqual(sent().map((m) => [m.cmd, reqIdVia(m.reqId)]), [['getState', null], ['next', 'tap'], ['setPace', 'key'], ['getState', null], ['back', 'tap'], ['padOpen', null]]);
  for (const m of sent()) assert.equal(m.reqId.split('-')[0], 'Taula', 'the label before the first dash is untouched');
});

test('withVia marks what it sends, over the page\'s input, and nests', () => {
  const { client: c, sent } = client();
  c.inputVia = () => 'tap';
  c.withVia('wii', () => {
    c.send('next');
    c.withVia('mediaKey', () => c.send('hold', { on: true }));
    c.send('back');
  });
  c.send('pause', { on: true });
  assert.deepEqual(sent().slice(1).map((m) => [m.cmd, reqIdVia(m.reqId)]), [['next', 'wii'], ['hold', 'mediaKey'], ['back', 'wii'], ['pause', 'tap']]);
});

test("the Wii remote's presses go out as 'wii' through its host; a host without withVia sends them unmarked", () => {
  const vias: (CommandVia | null)[] = [];
  let current: CommandVia | null = null;
  const host = (withVia: boolean): WiiHost => ({
    now: () => Date.now(),
    state: () => FIXTURES.play!(Date.now()).state,
    defaultAction: () => ({ control: 'next', command: { cmd: 'next' }, enabled: true }) as const,
    defaultSettled: () => true,
    shake: () => false,
    act: (cmd) => (vias.push(current), `Taula-x-${cmd}`),
    twoLevelPress: () => void vias.push(current),
    twoLevelRelease: () => void vias.push(current),
    twoLevelReleaseAll: () => {},
    heldElsewhereNow: () => false,
    publish: (_status: RemoteStatus) => {},
    ...(withVia
      ? {
          withVia: <T>(via: CommandVia, fn: () => T): T => {
            const outer = current;
            current = via;
            try {
              return fn();
            } finally {
              current = outer;
            }
          },
        }
      : {}),
  });
  for (const marked of [true, false]) {
    vias.length = 0;
    const s = new WiiSession(host(marked));
    s.attached({ rumble: () => {}, requestStatus: () => {} });
    s.input({ pressed: new Set(['a']), accel: null });
    s.input({ pressed: new Set(), accel: null });
    s.input({ pressed: new Set(['b']), accel: null });
    s.input({ pressed: new Set(), accel: null });
    s.mediaKey('next');
    s.stop();
    assert.ok(vias.length >= 3, `sent ${vias.length}`);
    if (marked) assert.deepEqual([...new Set(vias.slice(0, -1))], ['wii'], 'every press, B\'s lock mirror included');
    if (marked) assert.equal(vias.at(-1), 'mediaKey');
    else assert.ok(vias.every((v) => v === null));
  }
});

test('a reopened relay needs fresh client and cloud messages before remote controls become available', () => {
  let handlers!: Parameters<Transport['connect']>[0];
  const transport = {
    connected: true,
    connect(h: typeof handlers) { handlers = h; h.open(); },
    send() { return true; },
  };
  const page = new ShowClient({ role: 'tablet', transport }).start();
  const members = JSON.stringify({ v: 1, type: 'relay.clients', clients: [{ role: 'show', clientId: 'show' }] });
  handlers.message(members);
  assert.equal(page.showOnline, false);
  handlers.message(JSON.stringify(FIXTURES.play!(Date.now()).state));
  assert.ok(page.showOnline);
  transport.connected = false;
  handlers.close();
  transport.connected = true;
  handlers.open();
  assert.equal(page.showOnline, false);
  assert.equal(page.linkCloud, null);
  assert.equal(page.notice, null);
  handlers.message(members);
  assert.equal(page.showOnline, false);
  handlers.message(JSON.stringify(FIXTURES.play!(Date.now()).state));
  assert.ok(page.showOnline);
});
