// The Wii remote in the supervisor (M7), on a fake remote (fake-hid.ts: the remote's own report bytes) and a fake
// relay socket fed the UI's fixture states: the remote's commands through the console's session (A at the doors does
// nothing, A in play sends Següent, B held is Aguanta, − held is Pausa in a Check, the lock), the battery and the
// drops it publishes, the media keys, and macOS's refusal (Input Monitoring).
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { PROTOCOL_VERSION, SUPERVISOR_CLIENT_ID, reqIdVia, type ShowState } from '@quina/protocol';
import { CONSOLE, WII } from '../../../console/config.ts';
import type { RelayClient, RelayListener } from '../relay-client.ts';
import { FakeHid, NOT_PERMITTED_ERROR, RECORDED, buttonsReport, hex, statusReport } from './fake-hid.ts';
import { IDENTIFY_RUMBLE, SupervisorRemote } from './remote.ts';

/** The supervisor's relay socket, as far as the remote's console uses it. */
class FakeRelay {
  readonly sent: Record<string, unknown>[] = [];
  private listener: RelayListener | null = null;

  listen(listener: RelayListener): () => void {
    this.listener = listener;
    listener.open();
    return () => void (this.listener = null);
  }

  send(message: object): boolean {
    this.sent.push(JSON.parse(JSON.stringify(message)) as Record<string, unknown>);
    return true;
  }

  hear(message: Record<string, unknown>): void {
    this.listener?.message({ v: PROTOCOL_VERSION, ...message });
  }

  /** A fixture's state, now, with the show page and a tablet on the relay. */
  state(name: string, patch: Record<string, unknown> = {}): void {
    this.hear({ type: 'relay.clients', clients: [{ role: 'show', clientId: 'show-1' }, { role: 'tablet', clientId: 'Tauleta-1' }, { role: 'admin', clientId: SUPERVISOR_CLIENT_ID }] });
    this.hear({ ...FIXTURES[name]!(Date.now()).state, ...patch, v: PROTOCOL_VERSION, type: 'state' });
  }

  /** The commands sent since `from`, as {cmd, ...fields}. */
  cmds(from = 0): Record<string, unknown>[] {
    return this.sent.slice(from).filter((m) => m.type === 'cmd').map(({ v: _v, type: _t, reqId: _r, ...rest }) => rest);
  }

  /** The `remote.status` messages sent. */
  statuses(): Record<string, unknown>[] {
    return this.sent.filter((m) => m.type === 'remote.status');
  }

  lastReqId(cmd: string): string {
    const m = [...this.sent].reverse().find((x) => x.type === 'cmd' && x.cmd === cmd);
    assert.ok(m, `${cmd} was sent`);
    return m.reqId as string;
  }
}

/** The UI's sample states (packages/ui/fixtures/states.ts), loaded by URL: they're the UI's test data, which its own
 * config type-checks (this config's noUncheckedIndexedAccess isn't theirs). */
const { FIXTURES } = (await import(new URL('../../../../packages/ui/fixtures/states.ts', import.meta.url).href)) as {
  FIXTURES: Record<string, (now: number) => { state: ShowState }>;
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(what: string, ok: () => boolean, ms = 2000): Promise<void> {
  const t0 = Date.now();
  while (!ok()) {
    if (Date.now() - t0 > ms) throw new Error(`timeout: ${what}`);
    await sleep(5);
  }
}

const running: SupervisorRemote[] = [];
afterEach(async () => {
  for (const r of running.splice(0)) await r.stop();
});

/** A supervisor's remote with the fake remote connected, on the fake relay at `scene`. */
async function setup(scene: string | null = 'play', o: { connect?: boolean } = {}) {
  const hid = new FakeHid();
  const relay = new FakeRelay();
  const logs: string[] = [];
  /** The activity rows it wrote (the supervisor's ActivityLog adds the envelope). */
  const rows: Record<string, unknown>[] = [];
  let changes = 0;
  const remote = new SupervisorRemote({ backend: async () => hid, log: (l) => logs.push(l), onChange: () => changes++, findEveryMs: 10, activity: (row) => rows.push(row) });
  running.push(remote);
  remote.use(relay as unknown as RelayClient);
  if (scene) relay.state(scene);
  remote.start();
  if (o.connect ?? true) {
    hid.connect();
    await until('the remote connects', () => remote.session.status === 'connected');
  }
  /** The writes since `from` that turned the motor on (the LED report with the rumble bit). */
  const buzzes = (from = 0) => (hid.handle?.writes ?? []).slice(from).filter((w) => w[0] === 0x11 && (w[1]! & 0x01) === 1).length;
  const writes = () => hid.handle?.writes.length ?? 0;
  const press = async (report: string | Uint8Array) => {
    hid.send(typeof report === 'string' ? hex(report) : report);
    await sleep(0);
  };
  /** The rows of one kind. */
  const kind = (k: string) => rows.filter((r) => r.kind === k);
  return { hid, relay, remote, logs, rows, kind, changes: () => changes, buzzes, writes, press };
}

test('it opens the remote: LED 1, buttons + accelerometer continuously, a tap, the battery asked; the consoles hear it', async () => {
  const { hid, relay, remote } = await setup();
  const w = hid.handle!.writes;
  assert.deepEqual(w.slice(0, 2), [[0x11, WII.leds], [0x12, 0x04, 0x31]], 'LED 1, then report 0x31, continuous');
  assert.deepEqual(w[2], [0x11, WII.leds | 1], 'the connect tap');
  assert.ok(w.some((x) => x[0] === 0x15), 'a status request (the battery)');
  const [first] = relay.statuses();
  assert.equal(first?.connected, true);
  assert.equal(remote.status(null)?.connected, true, "the app's Comandament shows it");
});

test('A at the doors does nothing (no command, no rumble); A in play sends Següent, with a tap', async () => {
  const t = await setup('before');
  const mark = t.writes();
  await t.press(RECORDED.a);
  await t.press(RECORDED.rest);
  await sleep(120);
  assert.deepEqual(t.relay.cmds(), [], "the doors' «Començar la nit» is a tap on a console only (D304)");
  assert.equal(t.buzzes(mark), 0, 'and it stays still, so the presenter feels the difference');
  t.relay.state('play');
  await t.press(RECORDED.a);
  await t.press(RECORDED.rest);
  assert.deepEqual(t.relay.cmds(), [{ cmd: 'next' }]);
  assert.match(t.relay.lastReqId('next'), /^Comandament-/, 'its reqId names the remote as the sender');
  await until('the tap', () => t.buzzes(mark) === 1);
});

test('HOME toggles Comprovar once per press only where the round has a claim pad', async () => {
  const t = await setup();
  const home = buttonsReport(['home']);
  await t.press(home);
  await t.press(home);
  await t.press(RECORDED.rest);
  t.relay.state('hold', { padOpen: { pad: 'claim', ready: true, clientId: 'Tauleta-1' } });
  await t.press(home);
  await t.press(RECORDED.rest);
  for (const scene of ['before', 'roundStart', 'check', 'celebration', 'interval', 'desgraciat']) {
    t.relay.state(scene);
    await t.press(home);
    await t.press(RECORDED.rest);
  }
  assert.deepEqual(t.relay.cmds(), [{ cmd: 'toggleClaimPad' }, { cmd: 'toggleClaimPad' }]);
});

test("Q34: with a pad open on the tablet, A presses that pad's big button there (`padPress`), with a tap; nothing while it can't send; never Següent (Q33)", async () => {
  const pad = { pad: 'claim', clientId: 'Tauleta-1', label: 'Tauleta-1', ready: false, presses: 0, sinceMs: Date.now() };
  const t = await setup(null);
  t.relay.state('play', { padOpen: pad });
  const mark = t.writes();
  await t.press(RECORDED.a);
  await t.press(RECORDED.rest);
  await sleep(120);
  assert.deepEqual(t.relay.cmds(), [], 'no number typed yet: nothing, not even Següent');
  assert.equal(t.buzzes(mark), 0, 'and it stays still');
  t.relay.state('play', { padOpen: { ...pad, ready: true } });
  await t.press(RECORDED.a);
  await t.press(RECORDED.rest);
  assert.deepEqual(t.relay.cmds(), [{ cmd: 'padPress' }]);
  assert.match(t.relay.lastReqId('padPress'), /^Comandament-/);
  await until('the tap', () => t.buzzes(mark) === 1);
  // The finalists' pad, in Aguanta (the pad's hold), the same; and ⏭ is A (D356).
  t.relay.state('stay', { padOpen: { ...pad, pad: 'finale', ready: true } });
  assert.equal(t.remote.mediaKey('next'), true);
  assert.deepEqual(t.relay.cmds().at(-1), { cmd: 'padPress' });
  // The pad closed: A is Següent again, once it has settled (one press is one step: an A meant for the pad starts no Spin).
  t.relay.state('play', { padOpen: null });
  const closed = t.relay.cmds().length;
  await t.press(RECORDED.a);
  await t.press(RECORDED.rest);
  assert.equal(t.relay.cmds().length, closed, 'an A just as the pad closed sends nothing');
  await sleep(CONSOLE.defaultSettleMs);
  await t.press(RECORDED.a);
  await t.press(RECORDED.rest);
  assert.deepEqual(t.relay.cmds().at(-1), { cmd: 'next' });
});

test("one press is one step: the Bingo's Celebration passes to the Break by itself; an A (or ⏭) just after starts no intro, one after the wait does", async () => {
  const t = await setup('celebrationBingo');
  await sleep(CONSOLE.defaultSettleMs);
  const mark = t.writes();
  t.relay.state('interval');
  await t.press(RECORDED.a);
  await t.press(RECORDED.rest);
  assert.equal(t.remote.mediaKey('next'), false);
  await sleep(120);
  assert.deepEqual(t.relay.cmds(), [], 'the press meant for «Passa al descans» lands on nothing');
  assert.equal(t.buzzes(mark), 0, 'and the remote stays still');
  await sleep(CONSOLE.defaultSettleMs);
  await t.press(RECORDED.a);
  await t.press(RECORDED.rest);
  assert.deepEqual(t.relay.cmds().map((c) => c.cmd), ['roundIntro']);
  await until('the tap', () => t.buzzes(mark) === 1);
});

test('B held is Aguanta, with the lock mirror; letting go ends it', async () => {
  const t = await setup('play');
  await t.press(RECORDED.b);
  assert.deepEqual(t.relay.cmds(), [{ cmd: 'twoLevelHold', button: 'stay', on: true }, { cmd: 'hold', on: true, duck: false }]);
  t.relay.state('stay');
  await t.press(RECORDED.rest);
  assert.deepEqual(t.relay.cmds().slice(2), [{ cmd: 'hold', on: false }, { cmd: 'twoLevelHold', button: 'stay', on: false }]);
});

test('in a Check, − held is Pausa (D368); a tap is the Check\'s Parlem', async () => {
  const t = await setup('check');
  await t.press(RECORDED.minus);
  await sleep(WII.pauseHoldMs + 150);
  assert.deepEqual(t.relay.cmds(), [{ cmd: 'twoLevelHold', button: 'hold', on: true }, { cmd: 'pause', on: true }]);
  await t.press(RECORDED.rest);
  assert.deepEqual(t.relay.cmds().slice(2), [{ cmd: 'twoLevelHold', button: 'hold', on: false }], 'the let-go after Pausa sends nothing more');
  const before = t.relay.sent.length;
  await t.press(RECORDED.plus);
  await t.press(RECORDED.rest);
  const tap = t.relay.cmds(before).filter((c) => c.cmd === 'hold');
  assert.equal(tap.length, 1, 'a tap of + is Parlem');
  assert.equal(tap[0]!.on, true);
});

test('the lock (D234): B while another console holds Aguanta is refused whole, with the remote\'s «no»', async () => {
  const t = await setup('stayHeldElsewhere');
  const mark = t.writes();
  await t.press(RECORDED.b);
  await t.press(RECORDED.bA);
  await t.press(RECORDED.rest);
  assert.deepEqual(t.relay.cmds(), [], 'nothing sent: no Aguanta, no Suspens, no mirror');
  await until('three quick buzzes', () => t.buzzes(mark) === 3);
});

test('the lock, in a race: the engine refuses the remote\'s Aguanta; «no», and its let-go sends nothing', async () => {
  const t = await setup('play');
  await t.press(RECORDED.b);
  const mark = t.writes();
  t.relay.hear({ type: 'command.rejected', reqId: t.relay.lastReqId('hold'), cmd: 'hold', reason: 'busy', detail: 'held by Tauleta-1' });
  await until('the «no»', () => t.buzzes(mark) === 3);
  const sent = t.relay.cmds().length;
  await t.press(RECORDED.rest);
  assert.deepEqual(t.relay.cmds().slice(sent), [{ cmd: 'twoLevelHold', button: 'stay', on: false }], 'only the mirror lets go');
});

test('the battery: a status report at 15 % reaches the consoles and the app, and the mode is set again', async () => {
  const t = await setup('play');
  const mark = t.writes();
  await t.press(statusReport(0.15));
  await until('the battery', () => t.remote.status(null)?.battery === 0.15);
  assert.equal(t.relay.statuses().at(-1)?.battery, 0.15);
  assert.deepEqual(t.hid.handle!.writes.slice(mark), [[0x12, 0x04, 0x31]], 'after a status report the remote needs its mode again');
  await t.press(RECORDED.status80);
  await until('80 %', () => t.remote.status(null)?.battery === 0.8);
});

test('drops: a remote that goes away is lost and counted; it comes back by itself, the drop still counted', async () => {
  const t = await setup('play');
  t.hid.drop();
  await until('lost', () => t.remote.session.status === 'lost');
  const lost = t.relay.statuses().at(-1)!;
  assert.equal(lost.connected, false);
  assert.equal(lost.drops, 1);
  assert.equal(typeof lost.lastDropMs, 'number');
  assert.equal(t.remote.status(null)?.connected, false, "the app's E9");
  t.hid.connect();
  await until('back', () => t.remote.session.status === 'connected');
  assert.equal(t.hid.opened.length, 2, 'opened again, with no «Connectar» (D325)');
  const back = t.relay.statuses().at(-1)!;
  assert.deepEqual([back.connected, back.drops], [true, 1]);
});

test('a held key is let go with the remote: the mirror hears B released when it drops', async () => {
  const t = await setup('play');
  await t.press(RECORDED.b);
  t.hid.drop();
  await until('lost', () => t.remote.session.status === 'lost');
  assert.deepEqual(t.relay.cmds().at(-1), { cmd: 'twoLevelHold', button: 'stay', on: false });
});

test('the media keys (D356): ⏭ is the default action, ⏯ Parlem or out of Pausa; nothing rumbles', async () => {
  const t = await setup('play');
  const mark = t.writes();
  assert.equal(t.remote.mediaKey('next'), true);
  assert.equal(t.remote.mediaKey('playPause'), true);
  assert.deepEqual(t.relay.cmds(), [{ cmd: 'next' }, { cmd: 'hold', on: true, duck: true }]);
  t.relay.state('hold');
  t.remote.mediaKey('playPause');
  assert.deepEqual(t.relay.cmds().at(-1), { cmd: 'hold', on: false }, 'Parlem off');
  t.relay.state('pause');
  t.remote.mediaKey('playPause');
  assert.deepEqual(t.relay.cmds().at(-1), { cmd: 'pause', on: false }, 'out of Pausa');
  t.relay.state('before');
  const sent = t.relay.cmds().length;
  assert.equal(t.remote.mediaKey('next'), false, 'at the doors ⏭ does nothing, as A');
  assert.equal(t.relay.cmds().length, sent);
  await sleep(50);
  assert.equal(t.buzzes(mark), 0);
});

test("while «Anunci»'s chime rings, ⏯ and the remote's − tap send Parlem's tap off (the engine fades the chime: 7 Dec 2026)", async () => {
  const t = await setup('announce');
  t.remote.mediaKey('playPause');
  assert.deepEqual(t.relay.cmds().at(-1), { cmd: 'hold', on: false }, '⏯');
  const before = t.relay.sent.length;
  await t.press(RECORDED.minus);
  await t.press(RECORDED.rest);
  assert.deepEqual(t.relay.cmds(before).filter((c) => c.cmd === 'hold'), [{ cmd: 'hold', on: false }], '−');
});

test('the media keys work with no remote at all', async () => {
  const t = await setup('play', { connect: false });
  assert.equal(t.remote.mediaKey('next'), true);
  assert.deepEqual(t.relay.cmds(), [{ cmd: 'next' }]);
  assert.equal(t.remote.status(null), null, 'and the app shows no remote');
  assert.equal(t.remote.rumble(), false, '«Fes-lo vibrar» has none to rumble');
});

test('«Fes-lo vibrar»: three long buzzes', async () => {
  const t = await setup('before');
  const mark = t.writes();
  assert.equal(t.remote.rumble(), true);
  await until('three buzzes', () => t.buzzes(mark) === 3, IDENTIFY_RUMBLE.reduce((a, b) => a + b, 0) + 500);
});

test('Input Monitoring: macOS refuses to open the remote, the app says so; once allowed, it connects', async () => {
  const t = await setup('play', { connect: false });
  t.hid.openError = NOT_PERMITTED_ERROR;
  t.hid.connect();
  await until('refused', () => t.remote.permissionRefused);
  assert.equal(t.remote.session.status, 'disconnected');
  await sleep(60);
  assert.equal(t.logs.filter((l) => l.includes("can't open")).length, 1, 'logged once, though it retries every few ms');
  t.hid.openError = null;
  await until('connected', () => t.remote.session.status === 'connected');
  assert.equal(t.remote.permissionRefused, false);
});

test('another refusal (another program holds the remote) is not a permission', async () => {
  const t = await setup('play', { connect: false });
  t.hid.openError = 'cannot open device with path fake:wii-1: hid_open_path: failed to open IOHIDDevice from mach entry: (0xE00002C5) (iokit/common) exclusive access and device already open';
  t.hid.connect();
  await until('tried', () => t.logs.some((l) => l.includes("can't open")));
  assert.equal(t.remote.permissionRefused, false);
});

test('the shake: B held and three jolts is Suspens at once', async () => {
  const t = await setup('play');
  await t.press(RECORDED.b);
  for (let i = 0; i < 3; i++) {
    await t.press(RECORDED.bJolt);
    await sleep(WII.shake.minGapMs + 10);
    await t.press(buttonsReport(['b']));
  }
  assert.deepEqual(t.relay.cmds().at(-1), { cmd: 'suspense', on: true });
});

// ---- the activity log (tools/activity/README.md) -------------------------------------------------------------------

test('activity: a press of A writes remote.button with what it resolved to and its reqId, ending -wii; the let-go its held time', async () => {
  const t = await setup('play');
  assert.deepEqual(t.kind('remote.connected').length, 1, 'the connection');
  await t.press(RECORDED.a);
  await sleep(30);
  await t.press(RECORDED.rest);
  const reqId = t.relay.lastReqId('next');
  assert.match(reqId, /^Comandament-.*-wii$/, 'the remote prefix kept (consoles read «Comandament»), and how it was given');
  assert.equal(reqIdVia(reqId), 'wii');
  const [down, up, ...more] = t.kind('remote.button');
  assert.deepEqual(more, [], 'one row per edge, never one per report');
  assert.deepEqual({ ...down }, { kind: 'remote.button', button: 'a', edge: 'down', action: 'next', reqId, sent: [{ cmd: 'next', reqId }] });
  assert.equal(up?.edge, 'up');
  assert.equal(up?.action, null, 'the let-go sends nothing');
  assert.ok(typeof up?.heldMs === 'number' && up.heldMs >= 25, `held ${String(up?.heldMs)} ms`);
  // Reports with no change (the accelerometer, continuously) write nothing.
  const before = t.rows.length;
  for (let i = 0; i < 20; i++) await t.press(RECORDED.rest);
  assert.equal(t.rows.length, before);
});

test("activity: B held lists the lock's mirror and Aguanta; − held long enough is Pausa from the mapping's clock (`held`)", async () => {
  const t = await setup('play');
  await t.press(RECORDED.b);
  const [b] = t.kind('remote.button');
  assert.equal(b?.action, 'hold', 'the mirror (twoLevelHold) is listed, not the action');
  assert.deepEqual((b?.sent as { cmd: string }[]).map((s) => s.cmd), ['twoLevelHold', 'hold']);
  assert.deepEqual((b?.sent as { fields?: unknown }[])[1]?.fields, { on: true, duck: false });
  await t.press(RECORDED.rest);

  const c = await setup('check');
  await c.press(RECORDED.minus);
  await sleep(WII.pauseHoldMs + 150);
  const held = c.kind('remote.button').find((r) => r.edge === 'held');
  assert.equal(held?.button, 'minus');
  assert.equal(held?.action, 'pause');
  assert.match(String(held?.reqId), /-wii$/);
  assert.ok(typeof held?.heldMs === 'number' && held.heldMs >= WII.pauseHoldMs - 20);
});

test('activity: a media key writes mediaKey.pressed; its command\'s reqId ends -mediaKey, the remote\'s after it -wii again', async () => {
  const t = await setup('play');
  assert.equal(t.remote.mediaKey('next'), true);
  const reqId = t.relay.lastReqId('next');
  assert.match(reqId, /^Comandament-.*-mediaKey$/);
  assert.equal(reqIdVia(reqId), 'mediaKey');
  assert.deepEqual({ ...t.kind('mediaKey.pressed')[0] }, { kind: 'mediaKey.pressed', key: 'next', action: 'next', reqId, sent: [{ cmd: 'next', reqId }], remote: 'connected' });
  assert.equal(t.kind('remote.button').length, 0, 'not a remote press');
  t.relay.state('before');
  assert.equal(t.remote.mediaKey('next'), false);
  assert.deepEqual(t.kind('mediaKey.pressed')[1], { kind: 'mediaKey.pressed', key: 'next', action: null, reqId: null, sent: [], remote: 'connected' }, 'one that sent nothing is kept too');
  t.relay.state('play', { padOpen: null });
  await sleep(CONSOLE.defaultSettleMs);
  await t.press(RECORDED.b);
  assert.match(t.relay.lastReqId('hold'), /-wii$/, 'the remote again');
});

test('activity: battery rows only when its level changes; the drop and the reconnection; Input Monitoring', async () => {
  const t = await setup('play');
  await t.press(statusReport(0.8));
  await until('80 %', () => t.remote.status(null)?.battery === 0.8);
  await t.press(statusReport(0.8));
  await t.press(statusReport(0.8));
  await t.press(statusReport(0.15));
  await until('15 %', () => t.remote.status(null)?.battery === 0.15);
  assert.deepEqual(t.kind('remote.battery').map((r) => r.battery), [80, 15]);

  await t.press(RECORDED.b);
  t.hid.drop();
  await until('lost', () => t.remote.session.status === 'lost');
  const [dropped] = t.kind('remote.dropped');
  assert.equal(dropped?.drops, 1);
  assert.equal(typeof dropped?.connectedMs, 'number');
  assert.deepEqual((dropped?.sent as { cmd: string; fields?: unknown }[]).map((s) => [s.cmd, s.fields]), [['twoLevelHold', { button: 'stay', on: false }]], "B's let-go, sent by the drop");
  t.hid.connect();
  await until('back', () => t.remote.session.status === 'connected');
  assert.deepEqual(t.kind('remote.connected').map((r) => r.drops), [0, 1]);

  const p = await setup('play', { connect: false });
  p.hid.openError = NOT_PERMITTED_ERROR;
  p.hid.connect();
  await until('refused', () => p.remote.permissionRefused);
  await sleep(60);
  p.hid.openError = null;
  await until('connected', () => p.remote.session.status === 'connected');
  assert.deepEqual(p.kind('remote.permission').map((r) => r.refused), [true, false], 'once each way, though it retries every few ms');
});

test('D-pad alternation uses one command per edge, keeps rapid taps together and forgets a dropped remote', async () => {
  const t = await setup();
  const game: ShowState['game'] = { ...FIXTURES.play!(Date.now()).state.game, fxUp: ['tada', 'anime-wow'] };
  t.relay.state('play', { game });
  const tap = async (direction: 'up' | 'down') => {
    await t.press(buttonsReport([direction]));
    await t.press(buttonsReport([direction]));
    await t.press(RECORDED.rest);
  };
  await tap('up');
  await tap('up');
  await tap('down');
  await tap('up');
  await tap('up');
  assert.deepEqual(t.relay.cmds(), ['tada', 'tada', 'sad-trombone', 'anime-wow', 'anime-wow'].map((name) => ({ cmd: 'sfx', name })));
  t.hid.drop();
  await until('remote lost', () => t.remote.session.status === 'lost');
  t.hid.connect();
  await until('remote returns', () => t.remote.session.status === 'connected');
  await tap('up');
  assert.deepEqual(t.relay.cmds().at(-1), { cmd: 'sfx', name: 'tada' });
  t.relay.state('play', { game: { ...game, fxUp: 'horn' } });
  await tap('up');
  assert.deepEqual(t.relay.cmds().at(-1), { cmd: 'sfx', name: 'horn' });
  t.remote.use(null);
  const n = t.relay.cmds().length;
  await tap('down');
  assert.equal(t.relay.cmds().length, n);
});
