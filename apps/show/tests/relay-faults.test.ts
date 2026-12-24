// A message the relay can't handle is dropped and the relay carries on (relay/faults.ts): it runs in the show's own
// process (night/main.ts), so a malformed state or command must never end it, and the next good message goes through.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROTOCOL_VERSION as v, type ShowState } from '@quina/protocol';
import { FIXTURES } from '../../../packages/ui/fixtures/states.ts';
import { Faults } from '../relay/faults.ts';
import { cmd, peer, startRelay } from './support/relay.ts';

test('a fault is logged once per kind (where, role, type), with the error\'s name and place, never its message or the payload', () => {
  const lines: string[] = [];
  const faults = new Faults((line) => lines.push(line));
  const thrown = (() => {
    try {
      (JSON.parse('{"next":"SECRET-NEXT"}') as { cards: { climbingTo: string } }).cards.climbingTo;
    } catch (error) {
      return error;
    }
  })();
  faults.report({ where: 'projector', role: 'show', type: 'state' }, thrown);
  faults.report({ where: 'projector', role: 'show', type: 'state' }, thrown);
  faults.report({ where: 'message', role: 'tablet', type: 'cmd' }, new Error('SECRET-IN-MESSAGE'));
  faults.report({ where: 'message', role: 'tablet', type: { nested: 'SECRET-TYPE' } }, 'SECRET-STRING');
  assert.equal(lines.length, 3, 'the same kind twice is logged once');
  assert.match(lines[0]!, /^relay: dropped redacting a "state" from the show socket for a projector: TypeError at tests\/relay-faults\.test\.ts:\d+ /);
  assert.match(lines[1]!, /^relay: dropped a "cmd" from a tablet socket: Error at /);
  assert.match(lines[2]!, /^relay: dropped a \(object\) from a tablet socket: string \(logged once/);
  assert.ok(lines.every((line) => !line.includes('SECRET')), lines.join('\n'));
});

test('a malformed show state and a malformed console command leave the relay up, and the next good ones go through', async () => {
  const relay = await startRelay([]);
  try {
    const show = await peer(relay.ws, 'show', 'show-1');
    const tablet = await peer(relay.ws, 'tablet', 'Tauleta-1');
    const drum = await peer(relay.ws, 'drum', 'screen-1');
    // A state without most of its fields: the projector's redaction (packages/protocol/projector.ts) can't read it.
    show.send({ v, type: 'state', seq: 1, atMs: 1, next: { songId: 42, title: 'SECRET NEXT', artist: 'x' } });
    await tablet.hears((m) => m.type === 'state' && m.seq === 1, 'the malformed state (a console hears it as it came)');
    // Commands and console messages with their fields of the wrong kinds.
    tablet.send({ v, type: 'cmd', cmd: { not: 'a name' }, reqId: 7 });
    tablet.send({ v, type: 'cmd', cmd: 'hold', reqId: 'bad-hold', on: 'yes', from: ['x'] });
    tablet.send({ v, type: 'remote.status', connected: 'yes', battery: [], sinceMs: null });
    tablet.send({ v, type: 'relay.screens', screens: [null] });
    // The good ones after them.
    const { state } = FIXTURES.play!(Date.now());
    show.send({ ...state, seq: 2 } satisfies ShowState);
    await tablet.hears((m) => m.type === 'state' && m.seq === 2, 'the good state');
    const redacted = await drum.hears((m) => m.type === 'state' && m.seq === 2, 'the good state, redacted');
    assert.equal(redacted.next, null, 'redacted as ever');
    assert.ok(!drum.heard.some((m) => m.type === 'state' && m.seq === 1), 'the projector never got the state it could not redact');
    tablet.send(cmd('hold', 'good-hold', { on: true }));
    await show.hears((m) => m.type === 'cmd' && m.reqId === 'good-hold', 'the good command');
    const logged = relay.output().split('\n').filter((line) => line.startsWith('relay: dropped'));
    assert.deepEqual(logged.map((line) => line.replace(/ at \S+/, '')), ['relay: dropped redacting a "state" from the show socket for a projector: TypeError (logged once; the relay carries on)']);
    assert.ok(!relay.output().includes('SECRET'), 'no payload in the log');
    for (const p of [show, tablet, drum]) p.close();
  } finally {
    await relay.stop();
  }
});

test("a console back after its line died: a press its old socket still held never reaches the show, and it's listed once", async () => {
  const relay = await startRelay([]);
  try {
    const show = await peer(relay.ws, 'show', 'show-1');
    const old = await peer(relay.ws, 'tablet', 'Tauleta-ab12');
    const other = await peer(relay.ws, 'tablet', 'Mobil-cd34');
    const back = await peer(relay.ws, 'tablet', 'Tauleta-ab12');
    await back.hears((m) => m.type === 'relay.mode', 'the answer to its hello');
    const lists = () => show.heard.filter((m) => m.type === 'relay.clients') as unknown as { clients: { clientId: string }[] }[];
    assert.equal(lists().at(-1)!.clients.filter((c) => c.clientId === 'Tauleta-ab12').length, 1);
    const before = lists().length;
    old.send(cmd('next', 'late'));
    old.close(); // the relay tells the others once it has read all the old socket held
    await show.hears(() => lists().length > before, 'the old socket gone');
    other.send(cmd('next', 'another-console'));
    back.send(cmd('next', 'now'));
    for (const reqId of ['another-console', 'now']) await show.hears((m) => m.type === 'cmd' && m.reqId === reqId, `the press ${reqId}`);
    assert.ok(!show.heard.some((m) => m.reqId === 'late'));
    for (const p of [show, other, back]) p.close();
  } finally {
    await relay.stop();
  }
});
