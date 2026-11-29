// The projector pages on the relay (D348, D349, D355): their address, what a projector socket hears of the show (the
// state redacted), the screens' list and «Identifica» from the supervisor only, and the clock's round trips.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROTOCOL_VERSION, makeEvent, projectorPlan, projectorState, type ShowState } from '@quina/protocol';
import { SAMPLE_PLAN } from '../../../packages/ui/fixtures/plan.ts';
import { hearsScreens, ScreensHub } from '../relay/screens.ts';
import { clockPong } from '../relay/clock-ping.ts';
import { forProjector, projectorRewrite } from '../relay/projector.ts';
import { FIXTURES } from '../../../packages/ui/fixtures/states.ts';

const SUPERVISOR = { role: 'admin' as const, local: true };
const screensMessage = (delayMs: number) => ({ v: PROTOCOL_VERSION, type: 'relay.screens', screens: [{ id: 'screen-1', name: 'Projector 1', delayMs }, { id: 'screen-2', name: 'Escenari', delayMs: 120 }] });

test('/projector/?screen=N is the stage\'s page and its files; /projector redirects with its query', () => {
  assert.deepEqual(projectorRewrite('/projector/?screen=2'), { serve: '/stage/?screen=2' });
  assert.deepEqual(projectorRewrite('/projector/main.ts'), { serve: '/stage/main.ts' });
  assert.deepEqual(projectorRewrite('/projector?screen=3&measure=1'), { redirect: '/projector/?screen=3&measure=1' });
  assert.equal(projectorRewrite('/stage/'), null);
  assert.equal(projectorRewrite('/projectors/'), null);
});

test('the screens: only the supervisor (an admin socket on this laptop) sends them; projector pages hear the latest on hello', () => {
  const hub = new ScreensHub();
  assert.deepEqual(hub.route(screensMessage(0), { role: 'admin', local: false }), { to: 'nobody' }, 'a LAN admin phone');
  assert.deepEqual(hub.route(screensMessage(0), { role: 'tablet', local: true }), { to: 'nobody' });
  assert.deepEqual(hub.hello('drum'), []);
  const sent = hub.route(screensMessage(35), SUPERVISOR);
  assert.equal(sent?.to, 'projectors');
  assert.deepEqual(hub.hello('drum'), [sent && 'text' in sent ? sent.text : '']);
  assert.deepEqual(hub.hello('cloud'), [sent && 'text' in sent ? sent.text : ''], 'the cloud link, for the online screens (M6)');
  assert.deepEqual(hub.hello('tablet'), [], 'nobody else hears them');
  assert.deepEqual(['drum', 'cloud', 'tablet', 'admin', 'show', 'unknown'].filter((r) => hearsScreens(r as never)), ['drum', 'cloud']);
  assert.deepEqual(hub.route(screensMessage(35), SUPERVISOR), { to: 'nobody' }, 'the same list again goes nowhere');
  assert.equal(hub.route(screensMessage(40), SUPERVISOR)?.to, 'projectors');
  assert.deepEqual(hub.route({ ...screensMessage(40), screens: [{ id: 'show', name: 'x', delayMs: 0 }] }, SUPERVISOR), { to: 'nobody' }, 'a bad id');
  assert.deepEqual(hub.route({ ...screensMessage(40), screens: [{ id: 'screen-1', name: 'x', delayMs: 99_999 }] }, SUPERVISOR), { to: 'nobody' }, 'a typing error');
  assert.equal(hub.route({ v: PROTOCOL_VERSION, type: 'state' }, SUPERVISOR), null, 'not one of the screens\' messages');
});

test('«Identifica» goes to the projector pages, from the supervisor only', () => {
  const hub = new ScreensHub();
  const identify = { v: PROTOCOL_VERSION, type: 'relay.identify', screenId: 'screen-2', untilMs: 1_800_000_005_000 };
  const routed = hub.route(identify, SUPERVISOR);
  assert.equal(routed?.to, 'projectors');
  assert.deepEqual(JSON.parse(routed && 'text' in routed ? routed.text : '{}'), identify);
  assert.deepEqual(hub.route(identify, { role: 'drum', local: true }), { to: 'nobody' });
  assert.deepEqual(hub.route({ ...identify, untilMs: 'soon' }, SUPERVISOR), { to: 'nobody' });
});

test('a clock ping gets its own times back with the relay\'s clock', () => {
  const pong = clockPong({ v: PROTOCOL_VERSION, type: 'clock.ping', id: 7, sentMs: 123.25 }, 456.5);
  assert.deepEqual(JSON.parse(pong ?? '{}'), { v: PROTOCOL_VERSION, type: 'clock.pong', id: 7, sentMs: 123.25, relayMs: 456.5 });
  assert.equal(clockPong({ v: PROTOCOL_VERSION, type: 'clock.ping', id: 'x', sentMs: 1 }, 2), null);
});

test('a projector socket hears the state redacted, only the events it draws, and the relay\'s own messages', () => {
  const { state } = FIXTURES.play!(1_800_000_000_000);
  const full = { ...state, next: { songId: 99, title: 'NEXT', artist: 'X' }, musicAlert: { kind: 'silence' as const, sinceMs: 1, song: null }, checkParlem: true } as ShowState;
  const text = JSON.stringify(full);
  assert.equal(forProjector(full, text), JSON.stringify(projectorState(full)));
  assert.ok(!forProjector(full, text)!.includes('NEXT'));
  const landed = makeEvent({ type: 'transition.landed', id: 't1', songId: 5, position: 3, atMs: 1 });
  assert.equal(forProjector(landed, JSON.stringify(landed)), JSON.stringify(landed), 'as it came');
  const upcoming = { v: PROTOCOL_VERSION, type: 'upcoming', songs: [] };
  assert.equal(forProjector(upcoming, JSON.stringify(upcoming)), null, 'the coming songs never');
  const health = { v: PROTOCOL_VERSION, type: 'engine.health' };
  assert.equal(forProjector(health, JSON.stringify(health)), null);
  const tick = { v: PROTOCOL_VERSION, type: 'calibrate.tick', screenId: 'screen-1', atMs: 5 };
  assert.equal(forProjector(tick, JSON.stringify(tick)), JSON.stringify(tick));
  const mode = { v: PROTOCOL_VERSION, type: 'relay.mode', test: false };
  assert.equal(forProjector(mode, JSON.stringify(mode)), JSON.stringify(mode));
  const plan = { v: PROTOCOL_VERSION, type: 'relay.plan', plan: SAMPLE_PLAN, savedAtMs: 7 };
  assert.deepEqual(JSON.parse(forProjector(plan, JSON.stringify(plan))!), { ...plan, plan: projectorPlan(SAMPLE_PLAN) }, 'only what the stage draws of the plan');
  const clients = { v: PROTOCOL_VERSION, type: 'relay.clients', clients: [{ role: 'show', clientId: 'show-1a' }, { role: 'tablet', clientId: 'Tauleta-ab12' }, { role: 'console', clientId: 'cloud:Mobil-x' }] };
  assert.deepEqual(JSON.parse(forProjector(clients, JSON.stringify(clients))!).clients, [{ role: 'show', clientId: 'show' }], 'only whether the show is on');
});
