// The projector page's clock pings (apps/stage/projector.ts, D348): a quick burst until its clock has a few round trips,
// then one every 2 s. The cloud answers no ping while the laptop's link is away (game-room.ts clockPong: no show clock),
// so an online projector page opened before the show, or reloaded while the link was away, used to ping every 120 ms
// for as long as it stayed open (the cloud review after the 30 Nov outage: about 1,500 GameRoom requests an hour). Now a
// burst's worth of pings with no pong slows it to the 2 s rate, and the burst comes back only when pongs do. The page
// draws on a fake DOM (support/fake-dom.ts) and talks through a real ShowClient on a fake transport.
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { PROTOCOL_VERSION, readClockPing, type ClockPong } from '@quina/protocol';
import type { TransportHandlers } from '../../../engine/src/net/bus.ts';
import { FakeElement, installFakeDom } from '../support/fake-dom.ts';
import { advance } from '../../support/fake-websocket.ts';

installFakeDom();
Object.assign(globalThis.document, { body: new FakeElement('body') });
Object.assign(globalThis, { cancelAnimationFrame: () => {} });
const { Projector } = await import('../../../../stage/projector.ts');
const { ShowClient } = await import('../../../../../packages/ui/client/show-client.ts');
const { PROJECTOR } = await import('../../../../stage/config.ts');

/**
 * A projector page on a socket the test drives: `connected` opens or drops it, `answering` makes the far end pong each
 * ping 30 ms later (the relay, or the cloud with the link up) or not at all (the cloud with the link away). `pings` are
 * the times (mocked ms from 0) of the pings that went out.
 */
function page(t: TestContext) {
  t.mock.timers.enable({ apis: ['setTimeout'], now: 0 });
  let handlers: TransportHandlers | null = null;
  let nowMs = 0;
  const far = { connected: false, answering: false };
  const pings: number[] = [];
  const transport = {
    get connected() {
      return far.connected;
    },
    connect: (h: TransportHandlers) => {
      handlers = h;
    },
    send: (text: string): boolean => {
      if (!far.connected) return false;
      const ping = readClockPing(JSON.parse(text));
      if (!ping) return true;
      pings.push(nowMs);
      if (far.answering) {
        const pong: ClockPong = { v: PROTOCOL_VERSION, type: 'clock.pong', id: ping.id, sentMs: ping.sentMs, relayMs: ping.sentMs + 5 };
        setTimeout(() => handlers?.message(JSON.stringify(pong)), 30);
      }
      return true;
    },
  };
  const client = new ShowClient({ role: 'drum', clientId: 'screen-2', transport });
  // As apps/stage/main.ts: the projector first, then the client's socket.
  const projector = new Projector({ screenId: 'screen-2', defaultName: 'Projector 2', client, reducedMotion: true, measure: false });
  client.start();
  t.after(() => projector.destroy());
  const open = (): void => {
    far.connected = true;
    handlers?.open();
  };
  /** Let `ms` pass, keeping the time the fake transport stamps on each ping. */
  const pass = (ms: number): void => {
    for (let done = 0; done < ms; done += 5) {
      nowMs += 5;
      advance(t, 5);
    }
  };
  return { far, pings, projector, open, pass };
}

const gaps = (times: number[]): number[] => times.slice(1).map((at, i) => at - times[i]!);
const { burst, burstEveryMs, everyMs } = PROJECTOR.clock;

test('the cloud with the link away: a burst of 8 pings, then one every 2 s (37 a minute, not 500)', (t) => {
  const { pings, projector, open, pass } = page(t);
  open();
  pass(60_000);
  assert.deepEqual(gaps(pings).slice(0, burst - 1), Array(burst - 1).fill(burstEveryMs), 'the burst');
  assert.ok(gaps(pings).slice(burst - 1).every((ms) => ms === everyMs), `then the slow rate: ${gaps(pings).slice(burst - 1, burst + 3).join(', ')}`);
  assert.equal(pings.length, 37);
  assert.equal(projector.clockInfo.samples, 0);
});

test('the link comes back: the burst comes back with the pongs, and the clock fills in', (t) => {
  const { far, pings, projector, open, pass } = page(t);
  open();
  pass(30_000);
  const before = pings.length;
  far.answering = true;
  // The next ping (at most 2 s away) is answered; the one after it, 2 s later, starts the burst.
  pass(2 * everyMs + burst * burstEveryMs);
  assert.ok(projector.clockInfo.samples >= burst, `the clock has its round trips: ${projector.clockInfo.samples}`);
  const after = gaps(pings.slice(before - 1));
  assert.equal(after.filter((ms) => ms === burstEveryMs).length, burst - 1, `a burst again: ${after.join(', ')}`);
  pass(10_000);
  assert.deepEqual(gaps(pings).slice(-4), Array(4).fill(everyMs), 'then one every 2 s, as ever');
});

test('the relay on the LAN answers at once: pings 120 ms apart fill the clock in a second, then one every 2 s, as before', (t) => {
  const { far, pings, projector, open, pass } = page(t);
  far.answering = true;
  open();
  pass(1200);
  assert.ok(projector.clockInfo.samples >= burst);
  // Nine of them: the ninth leaves before the eighth's pong is back.
  assert.deepEqual(gaps(pings), Array(burst).fill(burstEveryMs));
  pass(10_000);
  assert.deepEqual(gaps(pings).slice(burst), Array(5).fill(everyMs));
});

test('while the socket is down nothing is sent, so nothing waits for an answer: the burst starts as soon as it opens', (t) => {
  const { far, pings, projector, open, pass } = page(t);
  far.answering = true;
  pass(5_000);
  assert.equal(pings.length, 0);
  open();
  pass(burstEveryMs);
  assert.equal(pings.length, 1, 'the first ping within one burst step of the open');
  pass(1000);
  assert.ok(projector.clockInfo.samples >= burst);
});
