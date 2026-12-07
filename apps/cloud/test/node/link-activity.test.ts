// The laptop's activity log, up to the cloud (laptop/activity-upload.ts, tools/activity/README.md): the folder's files
// tailed (a torn last line read once it's whole, a bad line skipped and said once), batches paced and acked, the acks kept
// so a restarted link doesn't send everything again, the journal always first, the link's own rows, and an older cloud
// that refuses link.activity: logged once, the journal's uploads untouched. A fake relay and a fake cloud, no wrangler.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { WebSocketServer, type WebSocket as ServerSocket } from 'ws';
import { PROTOCOL_VERSION, type ActivityRow } from '@quina/protocol';
import { ActivityUpload, ACTIVITY_ACKS_FILE } from '../../laptop/activity-upload.ts';
import { CloudLink } from '../../laptop/link.ts';
import { fakeRelay } from '../../loadtest/fake-relay.ts';
import { freePort } from '../../loadtest/dev-server.ts';
import { JournalBuilder } from '../support/journal-builder.ts';
import { tempDir } from '../support/temp.ts';

const v = PROTOCOL_VERSION;
const T = Date.UTC(2026, 11, 27, 19, 0);

const row = (src: ActivityRow['src'], sessionId: string, seq: number, kind = 'song.landed'): ActivityRow => ({ v: 1, src, sessionId, seq, atMs: T + seq, monoMs: seq, kind });
const line = (r: unknown) => `${JSON.stringify(r)}\n`;
const seqs = (rows: unknown[] | null) => (rows ?? []).map((r) => `${(r as ActivityRow).sessionId}/${(r as ActivityRow).seq}`);

async function until(what: string, check: () => boolean, timeoutMs = 8000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`timed out waiting for ${what}`);
}

function upload(dir: string, dataDir: string, lines: string[], extra: Partial<ConstructorParameters<typeof ActivityUpload>[0]> = {}) {
  return new ActivityUpload({ dir, acksFile: path.join(dataDir, ACTIVITY_ACKS_FILE), log: (l) => lines.push(l), everyMs: 1_000, laterMs: 5_000, ackTimeoutMs: 3_000, ...extra });
}

test('the folder tailed: whole lines only, a bad line skipped and said once a file, batches of at most the batch size', () => {
  const home = tempDir('quina-activity-tail-');
  const dir = path.join(home, 'activity');
  fs.mkdirSync(dir);
  const file = path.join(dir, 'engine-20261227T190000Z-aaa.ndjson');
  fs.writeFileSync(file, line(row('engine', 'aaa', 1)) + 'not json\n' + line({ ...row('engine', 'aaa', 2), v: 9 }) + line(row('engine', 'aaa', 3)) + '{"v":1,"src":"engine","sess');
  fs.writeFileSync(path.join(dir, 'relay-20261227T190000Z-bbb.ndjson'), line(row('relay', 'bbb', 1)) + line(row('relay', 'bbb', 2)));
  fs.writeFileSync(path.join(dir, 'README.txt'), 'not a log\n');
  const lines: string[] = [];
  const up = upload(dir, path.join(home, 'link'), lines, { batchMax: 3 });

  assert.deepEqual(seqs(up.next(T, false)), ['aaa/1', 'aaa/3', 'bbb/1'], 'in file order, at most batchMax');
  assert.equal(lines.length, 1, 'one line for the file\'s bad lines');
  assert.match(lines[0] ?? '', /skipped a line of engine-20261227T190000Z-aaa\.ndjson \(not JSON\)/);
  assert.equal(up.next(T + 100, false), null, 'one batch in flight');
  up.ack({ acked: [{ src: 'engine', sessionId: 'aaa', seq: 3 }, { src: 'relay', sessionId: 'bbb', seq: 1 }], later: false }, T + 200);
  assert.equal(up.next(T + 300, false), null, 'paced: the next batch waits everyMs');
  // The torn line is finished, and another row comes.
  fs.appendFileSync(file, `ionId":"aaa","seq":4,"atMs":${T + 4},"monoMs":4,"kind":"song.landed"}\n` + line(row('engine', 'aaa', 5)));
  assert.deepEqual(seqs(up.next(T + 1_300, false)), ['bbb/2', 'aaa/4', 'aaa/5'], 'what waited first, then the new rows');
  assert.equal(lines.length, 1, 'still said once');
});

test('journal first: no batch while a journal upload waits; no answer: the same rows again; `later`: a longer wait', () => {
  const home = tempDir('quina-activity-pace-');
  const dir = path.join(home, 'activity');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'engine-x-aaa.ndjson'), line(row('engine', 'aaa', 1)) + line(row('engine', 'aaa', 2)));
  const up = upload(dir, path.join(home, 'link'), []);
  assert.equal(up.next(T, true), null, 'the journal is busy');
  const sent = seqs(up.next(T, false));
  assert.deepEqual(sent, ['aaa/1', 'aaa/2']);
  assert.equal(up.next(T + 2_999, false), null);
  assert.deepEqual(seqs(up.next(T + 3_000, false)), sent, 'unanswered for ackTimeoutMs: sent again');
  up.ack({ acked: [], later: true }, T + 3_100);
  assert.equal(up.next(T + 3_100 + 4_999, false), null, 'the cloud said later');
  assert.deepEqual(seqs(up.next(T + 3_100 + 5_000, false)), sent);
  up.ack({ acked: [{ src: 'engine', sessionId: 'aaa', seq: 2 }], later: false }, T + 9_000);
  assert.equal(up.pendingCount(), 0);
});

test("the acks are kept: a restarted link sends only what the cloud doesn't have", () => {
  const home = tempDir('quina-activity-acks-');
  const dir = path.join(home, 'activity');
  const dataDir = path.join(home, 'data', 'link');
  fs.mkdirSync(dir);
  const file = path.join(dir, 'engine-x-aaa.ndjson');
  fs.writeFileSync(file, [1, 2, 3].map((s) => line(row('engine', 'aaa', s))).join(''));
  const first = upload(dir, dataDir, []);
  assert.deepEqual(seqs(first.next(T, false)), ['aaa/1', 'aaa/2', 'aaa/3']);
  // The cloud skipped none, but acks only what it names; the batch is done either way.
  first.ack({ acked: [{ src: 'engine', sessionId: 'aaa', seq: 2 }], later: false }, T);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dataDir, ACTIVITY_ACKS_FILE), 'utf8')), { v: 1, sessions: { 'engine/aaa': 3 } });
  fs.appendFileSync(file, line(row('engine', 'aaa', 4)));
  const restarted = upload(dir, dataDir, []);
  assert.deepEqual(seqs(restarted.next(T, false)), ['aaa/4']);
  // A broken acks file: everything again (the cloud keeps each row once), said once.
  fs.writeFileSync(path.join(dataDir, ACTIVITY_ACKS_FILE), '{broken');
  const lines: string[] = [];
  assert.deepEqual(seqs(upload(dir, dataDir, lines).next(T, false)), ['aaa/1', 'aaa/2', 'aaa/3', 'aaa/4']);
  assert.match(lines[0] ?? '', /doesn't read: every row is sent again/);
});

type Message = { type: string } & Record<string, unknown>;

/**
 * A stand-in cloud: welcome, ack every upload; `old`: refuses link.activity as a cloud from before it does. `holdAckMs`:
 * each journal upload is acked that much later (the link's upload stays in flight meanwhile).
 */
async function fakeCloud({ old, holdAckMs = 0 }: { old: boolean; holdAckMs?: number }) {
  const port = await freePort();
  const received: Message[] = [];
  /** When each message arrived, and when each journal ack went. */
  const at: number[] = [];
  const journalAcks: { receivedAtMs: number; ackedAtMs: number }[] = [];
  const sockets = new Set<ServerSocket>();
  const wss = new WebSocketServer({ noServer: true });
  const server = http.createServer((_req, res) => void res.writeHead(404).end());
  const send = (ws: ServerSocket, message: object) => ws.send(JSON.stringify({ v, nowMs: Date.now(), ...message }));
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== '/ws/show') return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => {
      sockets.add(ws);
      ws.on('close', () => sockets.delete(ws));
      ws.on('message', (data) => {
        const m = JSON.parse(String(data)) as Message;
        received.push(m);
        at.push(Date.now());
        if (m.type === 'link.hello') send(ws, { type: 'cloud.welcome', edition: '26', gameId: m.gameId, ackSeq: 0, current: null });
        if (m.type === 'link.journal') {
          const receivedAtMs = Date.now();
          setTimeout(() => {
            journalAcks.push({ receivedAtMs, ackedAtMs: Date.now() });
            send(ws, { type: 'cloud.ack', gameId: m.gameId, ackSeq: (m.entries as { seq: number }[]).at(-1)?.seq ?? 0 });
          }, holdAckMs);
        }
        if (m.type === 'link.activity') {
          // The GameRoom's checkLinkMessage before link.activity: an unknown type, refused without a seq.
          if (old) send(ws, { type: 'cloud.refused', detail: 'unknown message type link.activity', seq: null });
          else {
            const highest = new Map<string, { src: string; sessionId: string; seq: number }>();
            for (const r of m.rows as ActivityRow[]) highest.set(`${r.src}/${r.sessionId}`, { src: r.src, sessionId: r.sessionId, seq: Math.max(r.seq, highest.get(`${r.src}/${r.sessionId}`)?.seq ?? 0) });
            send(ws, { type: 'cloud.activityAck', acked: [...highest.values()], skipped: 0, later: false });
          }
        }
      });
    });
  });
  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve));
  return {
    url: `ws://127.0.0.1:${port}/ws/show`,
    received,
    at,
    journalAcks,
    of: (type: string) => received.filter((m) => m.type === type),
    drop: () => sockets.forEach((ws) => ws.terminate()),
    close: () =>
      new Promise<void>((resolve) => {
        sockets.forEach((ws) => ws.terminate());
        server.close(() => resolve());
      }),
  };
}

function newLink(relayUrl: string, cloudUrl: string, home: string, lines: string[]): CloudLink {
  return new CloudLink({
    relayUrl, cloudUrl, cloudHeaders: {}, dataDir: path.join(home, 'data', 'link'), clientId: 'laptop-test', log: (l) => lines.push(l),
    random: () => 0, reconnectFirstMs: 50, reconnectCapMs: 50, phonesEveryMs: 60_000, home, activityEveryMs: 50,
  });
}

test("the link uploads the folder after the journal, writes its own rows there (cloud.connected, cloud.dropped), and acks them", async () => {
  const home = tempDir('quina-link-activity-');
  fs.mkdirSync(path.join(home, 'activity'));
  fs.writeFileSync(path.join(home, 'activity', 'engine-x-eng1.ndjson'), [1, 2, 3].map((s) => line(row('engine', 'eng1', s))).join(''));
  const relay = await fakeRelay();
  const cloud = await fakeCloud({ old: false, holdAckMs: 1_500 });
  const lines: string[] = [];
  const link = newLink(relay.url, cloud.url, home, lines);
  const game = new JournalBuilder('g-activity').startRound().land(3);
  try {
    link.start();
    await until('the link online', () => cloud.of('link.hello').length > 0);
    await until("the engine's rows up", () => cloud.of('link.activity').some((m) => seqs(m.rows as unknown[]).includes('eng1/3')));
    // Journal first: while a journal upload waits for its ack (held 1.5 s here), no activity batch goes, though rows wait.
    fs.appendFileSync(path.join(home, 'activity', 'engine-x-eng1.ndjson'), line(row('engine', 'eng1', 4)));
    relay.journal(game.entries);
    await until('the journal acked', () => cloud.journalAcks.length > 0, 10_000);
    await until('the new row up after it', () => cloud.of('link.activity').some((m) => seqs(m.rows as unknown[]).includes('eng1/4')));
    const { receivedAtMs, ackedAtMs } = cloud.journalAcks[0] as { receivedAtMs: number; ackedAtMs: number };
    const during = cloud.received.filter((m, i) => m.type === 'link.activity' && (cloud.at[i] ?? 0) > receivedAtMs && (cloud.at[i] ?? 0) < ackedAtMs);
    assert.deepEqual(during, [], 'no activity while the journal upload was in flight');
    // The link's own rows, in its own file in the same folder, uploaded too.
    const linkFile = fs.readdirSync(path.join(home, 'activity')).find((name) => name.startsWith('link-'));
    assert.ok(linkFile, 'the link writes its own file');
    await until("the link's cloud.connected up", () => cloud.of('link.activity').some((m) => (m.rows as ActivityRow[]).some((r) => r.src === 'link' && r.kind === 'cloud.connected')));
    const acked = () => {
      try {
        return (JSON.parse(fs.readFileSync(path.join(home, 'data', 'link', ACTIVITY_ACKS_FILE), 'utf8')) as { sessions: Record<string, number> }).sessions['engine/eng1'];
      } catch {
        return undefined;
      }
    };
    await until("the engine's rows acked and kept", () => acked() === 4);
    // The cloud drops: cloud.dropped with how long it was up, then cloud.connected again; both go up.
    cloud.drop();
    await until('connected again', () => cloud.of('link.hello').length >= 3);
    await until('the drop up', () => cloud.of('link.activity').some((m) => (m.rows as ActivityRow[]).some((r) => r.kind === 'cloud.dropped' && typeof r.msOnline === 'number')));
    const sentTwice = cloud.of('link.activity').flatMap((m) => (m.rows as ActivityRow[]).filter((r) => r.src === 'engine').map((r) => r.seq));
    assert.deepEqual(sentTwice, [1, 2, 3, 4], "the engine's rows went up once");
  } finally {
    link.stop();
    await relay.close();
    await cloud.close();
  }
});

test('an older cloud refuses link.activity: logged once, nothing more on that connection, and the journal goes up as ever', async () => {
  const home = tempDir('quina-link-activity-old-');
  fs.mkdirSync(path.join(home, 'activity'));
  fs.writeFileSync(path.join(home, 'activity', 'engine-x-eng1.ndjson'), line(row('engine', 'eng1', 1)));
  const relay = await fakeRelay();
  const cloud = await fakeCloud({ old: true });
  const lines: string[] = [];
  const link = newLink(relay.url, cloud.url, home, lines);
  const game = new JournalBuilder('g-old-cloud').startRound().land(2);
  try {
    link.start();
    await until('a batch refused', () => cloud.of('link.activity').length > 0);
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    assert.equal(cloud.of('link.activity').length, 1, 'nothing more on this connection');
    relay.journal(game.entries);
    await until('the journal uploaded', () => cloud.of('link.journal').some((m) => (m.entries as { seq: number }[]).some((e) => e.seq === game.entries.length)));
    assert.equal(link.status().uploader.kind, 'syncing', 'the uploader never stopped');
    // A new connection tries once more, and is not logged again.
    cloud.drop();
    await until('a batch refused again', () => cloud.of('link.activity').length >= 2);
    const said = lines.filter((l) => l.includes('activity'));
    assert.equal(said.length, 1, said.join('\n'));
    assert.match(said[0] ?? '', /the cloud refused the activity log \(unknown message type link\.activity\)/);
    assert.ok(!lines.some((l) => l.includes('cloud: refused:')), 'not the generic refusal line');
  } finally {
    link.stop();
    await relay.close();
    await cloud.close();
  }
});

test('a link without a home has no activity log: nothing written, nothing sent', async () => {
  const dataDir = tempDir('quina-link-no-activity-');
  const relay = await fakeRelay();
  const cloud = await fakeCloud({ old: false });
  const link = new CloudLink({ relayUrl: relay.url, cloudUrl: cloud.url, cloudHeaders: {}, dataDir, clientId: 'laptop-test', log: () => {}, random: () => 0, reconnectFirstMs: 50, reconnectCapMs: 50 });
  try {
    link.start();
    await until('the link online', () => cloud.of('link.hello').length > 0);
    await new Promise((resolve) => setTimeout(resolve, 1_200));
    assert.equal(cloud.of('link.activity').length, 0);
    assert.ok(!fs.existsSync(path.join(dataDir, '..', 'activity')));
  } finally {
    link.stop();
    await relay.close();
    await cloud.close();
  }
});
