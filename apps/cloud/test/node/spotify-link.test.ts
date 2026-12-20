import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { PROTOCOL_VERSION as v, readSpotifyControl, readSpotifyView } from '@quina/protocol';
import { SpotifyLink } from '../../laptop/spotify.ts';
import { CloudLink } from '../../laptop/link.ts';
import { startDevServer, freePort } from '../../loadtest/dev-server.ts';
import { tempDir } from '../support/temp.ts';

const sample = { id: 'one', title: 'Rehearsal song', artist: 'Artist', album: 'Album', cover: null, privateData: 'excluded' };
const initial = {
  connected: true, ready: true, eligible: true, phase: 'local', revision: 'r1', testing: false,
  queue: [sample], track: null, context: '', problem: '', queueProblem: '', volume: 75, background: true,
  backgroundVolume: 45, changing: false, jam: 'excluded', secret: 'excluded',
};
const play = { id: 'test-1', revision: 'r1', cmd: 'play' };
const until = async (check: () => boolean) => {
  const end = Date.now() + 8000;
  while (!check()) {
    if (Date.now() > end) throw new Error('timed out waiting for the playback update');
    await new Promise(resolve => setTimeout(resolve, 30));
  }
};

test('both directions keep only presenter controls and playback fields', () => {
  for (const cmd of ['login','session','prepare','invite','jam','disconnect','transfer','state'])
    assert.equal(readSpotifyControl({ ...play, cmd }), null);
  assert.deepEqual(readSpotifyControl({ ...play, extra: 'excluded' }), play);
  for (const value of [-1, 101, Infinity, '0', null])
    assert.equal(readSpotifyControl({ ...play, cmd: 'volume', value }), null);
  assert.equal(readSpotifyControl({ ...play, cmd: 'background', value: true })?.value, true);
  assert.equal(readSpotifyControl({ ...play, cmd: 'backgroundVolume', value: 110 })?.value, 110);
  assert.equal(readSpotifyControl({ ...play, cmd: 'volume', revision: '', value: 33 }), null);
  assert.deepEqual(readSpotifyView(initial)?.queue, []);
  const view = readSpotifyView({ ...initial, phase: 'live' });
  assert.equal(view?.queue[0]?.title, sample.title);
  assert.ok(!JSON.stringify(view).includes('excluded'));
});

test('only presenter consoles see and operate the Mac playback channel, which recovers on reconnect', async () => {
  const server = await startDevServer();
  const port = await freePort();
  let view = { ...initial };
  const writes: unknown[] = [];
  const relay = http.createServer(async (req, res) => {
    if (req.url !== '/api/spotify' || req.method !== 'POST' || req.headers.origin !== 'http://127.0.0.1:' + port)
      return void res.writeHead(403).end();
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const c = JSON.parse(raw);
    if (c.cmd !== 'state') {
      writes.push(c);
      if (c.cmd === 'play') view = { ...view, phase: 'live', revision: 'r2' };
    }
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(view));
  });
  const wss = new WebSocketServer({ server: relay });
  wss.on('connection', socket => socket.on('message', data => {
    if (JSON.parse(String(data)).type === 'hello') socket.send(JSON.stringify({
      v, type: 'relay.clients', clients: [{ role: 'show', clientId: 'desk' }, { role: 'cloud', clientId: 'link' }],
    }));
  }));
  await new Promise<void>(r => relay.listen(port, '127.0.0.1', r));
  const link = new CloudLink({ relayUrl: 'ws://127.0.0.1:' + port + '/ws', cloudUrl: server.ws + '/ws/show',
    cloudHeaders: {}, dataDir: tempDir('quina-playback-'), clientId: 'laptop-test', log: () => {} });
  const sockets: WebSocket[] = [];
  async function connect(role: string, clientId: string) {
    const path = role === 'drum' ? '/ws/projector' : role === 'phone' ? '/feed?cards=1' : '/ws/console';
    const socket = new WebSocket(server.ws + path);
    sockets.push(socket);
    const messages: string[] = [];
    socket.onmessage = e => messages.push(String(e.data));
    await new Promise<void>(r => { socket.onopen = () => r(); });
    if (role !== 'phone') socket.send(JSON.stringify({ v, type: 'hello', role, clientId }));
    return { messages, send: (control: unknown) => socket.send(JSON.stringify({ v, type: 'spotify.control', control })),
      latest: () => messages.map(line => JSON.parse(line)).filter(m => m.type === 'spotify.view').at(-1) };
  }
  try {
    link.start();
    await until(() => link.status().cloud === 'online');
    const admin = await connect('admin', 'admin-1');
    const projector = await connect('drum', 'screen-1');
    const phone = await connect('phone', 'phone-1');
    const tablet = await connect('tablet', 'tablet-1');
    await until(() => tablet.latest()?.view?.ready);
    assert.ok(!tablet.messages.join('').includes('excluded'));
    admin.send(play);
    tablet.send({ ...play, cmd: 'invite' });
    tablet.send(play);
    await until(() => tablet.latest()?.view?.phase === 'live');
    assert.equal(tablet.latest()?.ack, play.id);
    assert.deepEqual(writes, [play]);
    const second = await connect('tablet', 'tablet-2');
    await until(() => second.latest()?.view?.phase === 'live');
    const received = tablet.messages.length;
    for (const socket of wss.clients) socket.terminate();
    await until(() => tablet.messages.slice(received).some(line => {
      const m = JSON.parse(line);
      return m.type === 'relay.clients' && m.clients.every((c: { role: string }) => c.role !== 'show');
    }));
    view = { ...view, phase: 'local', revision: 'r3' };
    await until(() => second.latest()?.view?.revision === 'r3');
    assert.equal(writes.length, 1, 'reconnect never replays an action');
    for (const peer of [admin, projector, phone]) {
      assert.equal(peer.latest(), undefined);
      assert.ok(!peer.messages.join('').includes(sample.title));
    }
  } finally {
    for (const socket of sockets) socket.close();
    link.stop();
    for (const socket of wss.clients) socket.terminate();
    wss.close();
    relay.close();
    await server.stop();
  }
});

test('a late volume response is acknowledged without reverting the newer mixer level', async () => {
  const replies: [number | undefined, string | undefined][] = [];
  let release!: () => void;
  const held = new Promise<void>(resolve => release = resolve);
  const port = await freePort();
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const c = JSON.parse(raw);
    if (c.value === 20) await held;
    res.writeHead(200).end(JSON.stringify({ ...initial, volume: c.value ?? 75 }));
  });
  await new Promise<void>(resolve => server.listen(port, '127.0.0.1', resolve));
  const bridge = new SpotifyLink('ws://127.0.0.1:' + port + '/ws', (v, id) => replies.push([v?.volume, id]));
  try {
    bridge.listen(true);
    await until(() => replies.length > 0);
    const first = bridge.control({ ...play, cmd: 'volume', value: 20 });
    await bridge.control({ ...play, cmd: 'volume', value: 80, id: 'later' });
    release();
    await first;
    assert.deepEqual(replies, [[75, undefined], [80, 'later'], [80, play.id]]);
  } finally { release(); bridge.listen(false); server.close(); }
});
