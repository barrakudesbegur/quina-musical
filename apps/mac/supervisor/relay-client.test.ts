// What the app reads from the show's state (S5–S9's scene, the round, the songs counted, Pausa or a Hold), which
// Wii remote it shows when several hosts report one, and the online projector screens the cloud link reports.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WebSocketServer } from 'ws';
import { PROTOCOL_VERSION, linkCloudMessage, type ShowState } from '@quina/protocol';
import { RelayClient, pickRemote, showGame } from './relay-client.ts';

const state = (o: Partial<ShowState>): Partial<ShowState> => ({
  scene: 'play', status: 'playing', round: { number: 3, kind: 'normal' } as ShowState['round'], queue: { position: 13, length: 70 }, pause: null, hold: null, ...o,
});

test('the round, its songs counted, Pausa and the Hold', () => {
  assert.deepEqual(showGame(state({})), { scene: 'play', status: 'playing', round: { number: 3, kind: 'normal' }, intro: null, songsCounted: 14, paused: false, held: false, audioStalled: false });
  assert.equal(showGame(state({ pause: { sinceMs: 1, overlay: true } }))!.paused, true);
  assert.equal(showGame(state({ status: 'hold', hold: { sinceMs: 1, reason: 'hold', holdMusic: false } as ShowState['hold'] }))!.held, true);
  assert.equal(showGame(state({ scene: 'check', status: 'hold', hold: { sinceMs: 1, reason: 'claim', holdMusic: true } as ShowState['hold'] }))!.held, false, 'a Check is part of the round (S6)');
  assert.equal(showGame(state({ scene: 'roundStart', status: 'hold', hold: { sinceMs: 1, reason: 'music', holdMusic: false } as ShowState['hold'] }))!.held, false, "the intro's own Parlem is the round's start (S6, as CK:548)");
  assert.equal(showGame(state({ scene: 'before', queue: { position: -1, length: 0 } }))!.songsCounted, 0);
  assert.equal(showGame(state({ audioStalled: { sinceMs: 5 } }))!.audioStalled, true);
  assert.equal(showGame({}), null);
});

test('several remote hosts: a connected remote first, else the latest change', () => {
  const a = { connected: false, battery: 0.5, sinceMs: 30 };
  const b = { connected: true, battery: 0.8, sinceMs: 10 };
  const c = { connected: false, battery: 0.2, sinceMs: 40 };
  assert.equal(pickRemote([a, b, c]), b);
  assert.equal(pickRemote([a, c]), c);
  assert.equal(pickRemote([]), null);
});

test("the online projector screens: the link's link.cloud as the relay passes it on; none once offline or the socket goes", async () => {
  const wss = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await new Promise<void>((resolve) => wss.once('listening', () => resolve()));
  const port = (wss.address() as { port: number }).port;
  const sockets: import('ws').WebSocket[] = [];
  wss.on('connection', (ws) => sockets.push(ws));
  let changes = 0;
  const client = new RelayClient(`ws://127.0.0.1:${port}/ws`, () => (changes += 1), () => {});
  const until = async (what: string, check: () => boolean) => {
    for (let t = 0; t < 200 && !check(); t += 1) await new Promise((resolve) => setTimeout(resolve, 10));
    assert.ok(check(), what);
  };
  try {
    client.start();
    await until('connected', () => sockets.length === 1);
    assert.deepEqual(client.facts.onlineScreens, []);
    sockets[0]!.send(JSON.stringify(linkCloudMessage({ online: true, phones: 3, tablets: 1, screens: [{ screen: 2 }] })));
    await until('Projector 2 online', () => client.facts.onlineScreens.length === 1);
    assert.deepEqual(client.facts.onlineScreens, [2]);
    assert.equal(client.facts.onlineConsoles, 1);
    assert.ok(changes > 0, 'the view is told');
    sockets[0]!.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'link.cloud', online: 'yes', screens: [{ screen: 3 }] }));
    sockets[0]!.send(JSON.stringify(linkCloudMessage({ online: false, phones: null, screens: [{ screen: 2 }] })));
    await until('offline: none', () => client.facts.onlineScreens.length === 0);
    assert.equal(client.facts.onlineConsoles, undefined);
    sockets[0]!.send(JSON.stringify(linkCloudMessage({ online: true, phones: 3, tablets: 1, screens: [{ screen: 2 }] })));
    await until('again', () => client.facts.onlineScreens.length === 1);
    sockets[0]!.close();
    await until('the relay socket gone: none', () => client.facts.onlineScreens.length === 0);
  } finally {
    client.stop();
    await new Promise<void>((resolve) => wss.close(() => resolve()));
  }
});

test("a round's intro (F73): the introduced round besides the last one started; the Break keeps the round before, from an engine that says it is out of play or not", () => {
  const intro = showGame(state({ scene: 'roundStart', intro: { round: 4, kind: 'normal', cardType: 'normal', side: 1, sinceMs: 1, afterBreak: true } }));
  assert.deepEqual([intro!.round, intro!.intro], [{ number: 3, kind: 'normal' }, { number: 4, kind: 'normal' }]);
  assert.equal(showGame(state({}))!.intro, null, 'in play: none');
  const interval = { nextRound: 4, guideEndMs: 9, sinceMs: 1 };
  const next = { number: 4, kind: 'normal' as const, cardType: 'normal', side: 1 };
  for (const extra of [{ outOfPlay: { previous: 3, next } }, {}]) {
    const brk = showGame(state({ scene: 'interval', interval, ...extra }));
    assert.deepEqual([brk!.round, brk!.intro, brk!.songsCounted], [{ number: 3, kind: 'normal' }, null, 14], JSON.stringify(extra));
  }
});
