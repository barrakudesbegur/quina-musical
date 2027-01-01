// The Wii remote's session (console/wii/session.ts), as the console runs it over WebHID: it publishes only once it has
// hosted a remote, counts a drop but not the presenter's «Desconnectar», and leaves an unsupported browser as it is.
// The mapping through it on the Mac app's side: apps/mac/supervisor/wii/remote.test.ts.
import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import type { RemoteStatus } from '@quina/protocol';
import { FIXTURES } from '../../../../../packages/ui/fixtures/states.ts';
import { WiiSession, type WiiDevice, type WiiHost } from '../../../../console/wii/session.ts';

const sessions: WiiSession[] = [];
afterEach(() => {
  for (const s of sessions.splice(0)) s.stop();
});

function host(): WiiHost & { published: RemoteStatus[]; sent: string[]; settled: boolean } {
  const published: RemoteStatus[] = [];
  const sent: string[] = [];
  const h = {
    published,
    sent,
    settled: true,
    now: () => Date.now(),
    state: () => FIXTURES.play!(Date.now()).state,
    defaultAction: () => ({ control: 'next', command: { cmd: 'next' }, enabled: true }) as const,
    defaultSettled: () => h.settled,
    shake: () => true,
    act: (cmd) => (sent.push(cmd), `r-${sent.length}`),
    twoLevelPress: () => {},
    twoLevelRelease: () => {},
    twoLevelReleaseAll: () => {},
    heldElsewhereNow: () => false,
    publish: (status: RemoteStatus) => void published.push(status),
  } satisfies WiiHost & { published: RemoteStatus[]; sent: string[]; settled: boolean };
  return h;
}
const device: WiiDevice = { rumble: () => {}, requestStatus: () => {} };

test('the session: nothing published before a remote; a drop counted, «Desconnectar» not', () => {
  const h = host();
  const s = new WiiSession(h);
  sessions.push(s);
  s.publish();
  assert.equal(h.published.length, 0, 'a console that never had the remote says nothing');
  s.attached(device);
  assert.deepEqual(h.published.at(-1), { connected: true, battery: null, sinceMs: h.published.at(-1)!.sinceMs, drops: 0, lastDropMs: null });
  s.batteryLevel(0.6);
  assert.equal(h.published.at(-1)!.battery, 0.6);
  s.detached();
  assert.equal(s.status, 'lost');
  assert.deepEqual([h.published.at(-1)!.connected, h.published.at(-1)!.battery, h.published.at(-1)!.drops], [false, null, 1]);
  s.attached(device);
  s.detached(true);
  assert.equal(h.published.at(-1)!.drops, 1, "the presenter's «Desconnectar» isn't a drop");
  assert.equal(s.mediaKey('next'), true, 'the media keys resolve as A does');
  assert.deepEqual(h.sent, ['next']);
});

test('an unsupported browser stays unsupported', () => {
  const s = new WiiSession(host(), () => {}, 'unsupported');
  sessions.push(s);
  s.detached();
  assert.equal(s.status, 'unsupported');
});

test("one press is one step: A and ⏭ send nothing while the default action settles after a change (DefaultSettle), and don't rumble", () => {
  const h = host();
  const rumbles: number[][] = [];
  const s = new WiiSession(h);
  sessions.push(s);
  s.attached({ rumble: (pattern) => void rumbles.push([...pattern]), requestStatus: () => {} });
  const quiet = rumbles.length;
  h.settled = false;
  assert.equal(s.mediaKey('next'), false, '⏭ waits');
  s.input({ pressed: new Set(['a']), accel: null });
  s.input({ pressed: new Set(), accel: null });
  assert.deepEqual(h.sent, [], 'A waits');
  assert.equal(rumbles.length, quiet, 'an A that sends nothing stays still');
  h.settled = true;
  s.input({ pressed: new Set(['a']), accel: null });
  s.input({ pressed: new Set(), accel: null });
  assert.equal(s.mediaKey('next'), true);
  assert.deepEqual(h.sent, ['next', 'next']);
});

test('a remote press during prize lookup stays quiet until released, including across dismissal', () => {
  const h = host();
  const s = new WiiSession(h);
  sessions.push(s);
  s.attached(device);
  for (const button of ['a', 'home', 'plus', 'b', 'left'] as const) {
    s.setPrizeLookup(true);
    s.input({ pressed: new Set([button]), accel: null });
    s.setPrizeLookup(false);
    s.input({ pressed: new Set([button]), accel: null });
    s.input({ pressed: new Set(), accel: null });
  }
  assert.deepEqual(h.sent, []);
  s.input({ pressed: new Set(['a']), accel: null });
  s.input({ pressed: new Set(), accel: null });
  assert.deepEqual(h.sent, ['next']);
});

test('opening Premis cancels earlier taps and hold timers, even without another report', t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 10000 });
  const h = host();
  h.state = () => FIXTURES.check(Date.now()).state;
  const released: string[] = [];
  h.twoLevelRelease = (_, source) => { released.push(source); };
  const s = new WiiSession(h);
  sessions.push(s);
  s.attached(device);
  for (const button of ['one', 'two', 'plus', 'minus', 'a'] as const) {
    for (const held of [false, true]) {
      s.input({ pressed: new Set([button]), accel: null });
      h.sent.length = 0; // A's initial press was before the lookup.
      s.setPrizeLookup(true);
      if (held) t.mock.timers.tick(1750);
      assert.deepEqual(h.sent, [], button + ' timed action during lookup');
      if (held) {
        s.setPrizeLookup(false);
        t.mock.timers.tick(1750);
      }
      s.input({ pressed: new Set(), accel: null });
      s.setPrizeLookup(false);
      assert.deepEqual(h.sent, [], button + ' released');
    }
  }
  assert.deepEqual(released, ['wii-plus', 'wii-plus', 'wii-minus', 'wii-minus']);
  s.input({ pressed: new Set(['one']), accel: null });
  t.mock.timers.tick(1750);
  assert.deepEqual(h.sent, ['back'], 'normal presses work after the release');
});

test('Premis still lets go of an existing Aguanta and check Auto, and leaves other hosts alone', t => {
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 10000 });
  const h = host();
  const cleanup: unknown[] = [];
  h.act = (cmd, ...args) => { cleanup.push([cmd, ...args]); return 'r'; };
  const s = new WiiSession(h);
  const other = host();
  const independent = new WiiSession(other);
  sessions.push(s, independent);
  s.attached(device);
  independent.attached(device);
  s.input({ pressed: new Set(['b']), accel: null });
  s.setPrizeLookup(true);
  s.input({ pressed: new Set(), accel: null });
  assert.deepEqual(cleanup, [['hold', { on: true, duck: false }], ['hold', { on: false }]]);
  independent.input({ pressed: new Set(['a']), accel: null });
  assert.deepEqual(other.sent, ['next']);
  s.setPrizeLookup(false);
  h.state = () => FIXTURES.check(Date.now()).state;
  s.input({ pressed: new Set(['a']), accel: null });
  cleanup.length = 0;
  t.mock.timers.tick(800);
  s.setPrizeLookup(true);
  s.input({ pressed: new Set(), accel: null });
  assert.deepEqual(cleanup, [['checkAuto', { on: true }], ['checkAuto', { on: false }]]);
});
