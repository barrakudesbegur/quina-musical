// The laptop link end to end: a fake relay (playing the show page's journal events) → the link → the real Worker
// under `wrangler dev` → a phone. Includes Plan B: the cloud is unreachable while the show goes on, and the link
// catches up when it comes back.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { PROTOCOL_VERSION, replayJournal, type JournalEntry } from '@quina/protocol';
import { JournalCopy } from '../../laptop/journal-copy.ts';
import { CloudLink, fetchCloudGame } from '../../laptop/link.ts';
import { fakeRelay } from '../../loadtest/fake-relay.ts';
import { freePort, startDevServer, type DevServer } from '../../loadtest/dev-server.ts';
import { followFeed, type PublicView } from '@quina/protocol';
import type { EditionExport } from '../../src/api.ts';
import { JournalBuilder } from '../support/journal-builder.ts';
import { PLAN, savePlan } from '../support/plan.ts';
import { tempDir } from '../support/temp.ts';

const v = PROTOCOL_VERSION;

async function until(what: string, check: () => boolean | Promise<boolean>, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`timed out waiting for ${what}`);
}

async function exported(server: DevServer): Promise<EditionExport> {
  return (await (await fetch(`${server.http}/api/export`)).json()) as EditionExport;
}

function makeLink(relayUrl: string, cloudWs: string, lines: string[] = []) {
  return new CloudLink({
    relayUrl,
    cloudUrl: `${cloudWs}/ws/show`,
    cloudHeaders: {},
    dataDir: tempDir('quina-link-e2e-'),
    clientId: 'laptop-test',
    log: (line) => lines.push(line),
    reconnectFirstMs: 100,
    reconnectCapMs: 400,
  });
}

test('the show journals, the link uploads, the cloud agrees and a phone follows', async () => {
  const server = await startDevServer();
  const relay = await fakeRelay();
  const link = makeLink(relay.url, server.ws);
  try {
    link.start();
    await until('the link on the relay', () => relay.received.some((m) => (m as { type?: string }).type === 'hello'));
    assert.ok(relay.received.some((m) => (m as { cmd?: string }).cmd === 'getJournal'), 'it asks the show for its journal');

    const phone = new WebSocket(`${server.ws}/feed?cards=33,77`);
    let view: PublicView | null = null;
    phone.addEventListener('message', (event) => {
      const result = followFeed(view, JSON.parse(String(event.data)));
      assert.notEqual(result.kind, 'resync', 'no gaps');
      if (result.kind === 'ok') view = result.view;
    });

    await until('the link on the cloud', () => link.status().cloud === 'online');
    const game = JournalBuilder.sampleGame('g-e2e', Date.now() - 3_600_000);
    relay.journal(game.entries);
    relay.emit({ v, type: 'transition.scheduled', id: 't', to: 5, drum: { removeId: 1, targetId: 5, minLaps: 1 }, spinStartAtMs: Date.now(), landAtMs: Date.now() + 9000 });
    await until('the cloud to have every entry', () => link.status().ackSeq === game.entries.length);

    const data = await exported(server);
    assert.deepEqual(data.games.find((g) => g.gameId === 'g-e2e')?.record, replayJournal(game.entries));
    await until('the phone to see both rounds and the Spin', () => (view as PublicView | null)?.state.rounds.length === 2 && (view as PublicView | null)?.state.spin !== null);
    phone.close();
  } finally {
    link.stop();
    await relay.close();
    await server.stop();
  }
});

test('Plan B: offline, the link keeps the journal on disk and uploads it all when the cloud is back', async () => {
  const port = await freePort();
  const relay = await fakeRelay();
  const lines: string[] = [];
  const link = makeLink(relay.url, `ws://127.0.0.1:${port}`, lines);
  const game = JournalBuilder.sampleGame('g-offline', Date.now() - 3_600_000);
  let server: DevServer | null = null;
  try {
    link.start();
    await until('the link on the relay', () => relay.received.length > 0);
    relay.journal(game.entries.slice(0, 30));
    await until('the journal on disk', () => link.status().journalled === 30);
    assert.equal(link.status().cloud === 'online', false);

    server = await startDevServer({ port });
    relay.journal(game.entries.slice(30));
    await until('the cloud to catch up', () => link.status().ackSeq === game.entries.length, 20_000);
    const data = await exported(server);
    assert.deepEqual(data.games.find((g) => g.gameId === 'g-offline')?.entries, game.entries);
    assert.ok(lines.some((l) => l.includes('retrying')), 'it retried with backoff');
  } finally {
    link.stop();
    await relay.close();
    await server?.stop();
  }
});

test('a second laptop takes over; the first stops instead of fighting back', async () => {
  const server = await startDevServer();
  const relay = await fakeRelay();
  const first = makeLink(relay.url, server.ws);
  const second = makeLink(relay.url, server.ws);
  try {
    first.start();
    await until('the first link online', () => first.status().cloud === 'online');
    second.start();
    await until('the first link replaced', () => first.status().cloud === 'replaced');
    await new Promise((resolve) => setTimeout(resolve, 1000));
    assert.equal(second.status().cloud, 'online', 'the second stays connected');
    assert.equal(first.status().cloud, 'replaced');
  } finally {
    first.stop();
    second.stop();
    await relay.close();
    await server.stop();
  }
});

test('a tablet on the cloud drives the show through the link, and sees the full event stream', async () => {
  const server = await startDevServer();
  const relay = await fakeRelay();
  const link = makeLink(relay.url, server.ws);
  try {
    link.start();
    await until('the link on the cloud', () => link.status().cloud === 'online');
    relay.emit({ v, type: 'relay.clients', clients: [{ role: 'show', clientId: 'show-1' }, { role: 'cloud', clientId: 'laptop-test' }] });

    const tablet = new WebSocket(`${server.ws}/ws/console`);
    const seen: { type: string; [key: string]: unknown }[] = [];
    tablet.addEventListener('message', (event) => seen.push(JSON.parse(String(event.data))));
    await new Promise((resolve) => tablet.addEventListener('open', resolve, { once: true }));
    tablet.send(JSON.stringify({ v, type: 'hello', role: 'tablet', clientId: 'Tauleta-e2e' }));
    await until('the link to know a tablet listens', () => link.status().consoles === 1);
    await until('the tablet to see the show online', () => seen.some((m) => m.type === 'relay.clients' && (m.clients as { role: string }[]).some((c) => c.role === 'show')));

    tablet.send(JSON.stringify({ v, type: 'cmd', cmd: 'next', reqId: 'Tauleta-r-1' }));
    await until('the command on the relay', () => relay.received.some((m) => (m as { reqId?: string }).reqId === 'Tauleta-r-1'));

    relay.emit({ v, type: 'claim.opened', claim: { claimId: 'cl-1', cardId: 12 } }); // console-only: sent while a tablet listens
    await until('the tablet to get it', () => seen.some((m) => m.type === 'claim.opened'));

    tablet.close();
    await until('the link to know nobody listens', () => link.status().consoles === 0);
  } finally {
    link.stop();
    await relay.close();
    await server.stop();
  }
});

test('the online projector: the link forwards what it draws and the screens, and gives a new cloud connection the latest again', async () => {
  const port = await freePort();
  let server = await startDevServer({ port });
  const relay = await fakeRelay();
  const link = makeLink(relay.url, server.ws);
  /** A projector page on the cloud (role drum): every message it got. */
  const projector = async () => {
    const ws = new WebSocket(`${server.ws}/ws/projector`);
    const seen: { type: string; [key: string]: unknown }[] = [];
    ws.addEventListener('message', (event) => seen.push(JSON.parse(String(event.data))));
    await new Promise((resolve) => ws.addEventListener('open', resolve, { once: true }));
    ws.send(JSON.stringify({ v, type: 'hello', role: 'drum', token: null, clientId: 'screen-2' }));
    return { ws, seen, types: () => seen.map((m) => m.type) };
  };
  const drum = { v, type: 'drum', cards: [5, 9, 12], rest: 1, selectedId: 9, motion: null, atMs: Date.now() };
  const screens = { v, type: 'relay.screens', screens: [{ id: 'screen-2', name: 'Escenari', delayMs: 120 }] };
  try {
    link.start();
    await until('the link on the cloud', () => link.status().cloud === 'online');
    relay.emit({ v, type: 'relay.clients', clients: [{ role: 'show', clientId: 'show-1' }, { role: 'cloud', clientId: 'laptop-test' }] });
    const page = await projector();
    await until('the page to see the show on', () => page.seen.some((m) => m.type === 'relay.clients' && JSON.stringify(m.clients) === '[{"role":"show","clientId":"show"}]'));
    relay.emit(drum);
    relay.emit(screens);
    relay.emit({ v, type: 'relay.identify', screenId: 'screen-2', untilMs: Date.now() + 5000 });
    relay.emit({ v, type: 'calibrate.tick', screenId: 'screen-2', atMs: Date.now() });
    relay.emit({ v, type: 'heat.sample', value: 0.4, fromMs: Date.now(), toMs: Date.now() + 1000 });
    relay.emit({ v, type: 'landing.undone', position: 3, atMs: Date.now() });
    relay.emit({ v, type: 'claim.opened', claim: { claimId: 'cl-1', cardId: 12 } }); // console-only, and no console listens
    await until('the page to get them', () => ['drum', 'relay.screens', 'relay.identify', 'calibrate.tick', 'heat.sample', 'landing.undone'].every((t) => page.types().includes(t)));
    assert.ok(!page.types().includes('claim.opened'));
    page.ws.close();

    // The cloud starts again with nothing (a new GameRoom): the link's new connection brings the latest back.
    await server.stop();
    server = await startDevServer({ port });
    await until('the link back on the cloud', () => link.status().cloud === 'online', 20_000);
    const later = await projector();
    await until('the new page to get the drum, the screens and the show on', () => later.types().includes('drum') && later.types().includes('relay.screens') && later.seen.some((m) => m.type === 'relay.clients' && (m.clients as unknown[]).length === 1));
    assert.deepEqual(later.seen.find((m) => m.type === 'drum'), drum);
    assert.deepEqual(later.seen.find((m) => m.type === 'relay.screens'), screens);
    later.ws.close();
  } finally {
    link.stop();
    await relay.close();
    await server.stop();
  }
});

test("D234: the link hands the relay the cloud's consoles, again after the relay reconnects, and none once the cloud drops", async () => {
  const server = await startDevServer();
  const relay = await fakeRelay();
  const link = makeLink(relay.url, server.ws);
  let serverStopped = false;
  const lists = () => relay.received.filter((m) => (m as { type?: string }).type === 'cloud.consoles') as { v: number; ids: string[] }[];
  const lastIds = () => lists().at(-1)?.ids;
  try {
    link.start();
    await until('the link on the cloud', () => link.status().cloud === 'online');
    const tablet = new WebSocket(`${server.ws}/ws/console`);
    await new Promise((resolve) => tablet.addEventListener('open', resolve, { once: true }));
    tablet.send(JSON.stringify({ v, type: 'hello', role: 'tablet', clientId: 'Tauleta-e2e' }));
    await until('the relay to hear the tablet', () => JSON.stringify(lastIds()) === '["cloud:Tauleta-e2e"]');
    assert.deepEqual(lists().at(-1), { v, type: 'cloud.consoles', ids: ['cloud:Tauleta-e2e'], tabletIds: ['cloud:Tauleta-e2e'] }, "the protocol's own message");

    tablet.send(JSON.stringify({ v, type: 'cmd', cmd: 'hold', reqId: 'Tauleta-r-1', on: true, from: 'Mobil-other' }));
    await until('the command on the relay', () => relay.received.some((m) => (m as { reqId?: string }).reqId === 'Tauleta-r-1'));
    assert.equal((relay.received.find((m) => (m as { reqId?: string }).reqId === 'Tauleta-r-1') as { from?: string }).from, 'cloud:Tauleta-e2e');

    const before = lists().length;
    relay.drop(); // the relay drops the cloud's consoles with the link's socket
    await until('the list sent again on the new relay socket', () => lists().length > before && JSON.stringify(lastIds()) === '["cloud:Tauleta-e2e"]');

    await server.stop();
    serverStopped = true;
    await until('an empty list once the cloud drops', () => JSON.stringify(lastIds()) === '[]');
    tablet.close();
  } finally {
    link.stop();
    await relay.close();
    if (!serverStopped) await server.stop();
  }
});

test("the laptop keeps Admin's Game plan on disk, so it has it with no internet", async () => {
  const server = await startDevServer();
  const relay = await fakeRelay();
  const link = makeLink(relay.url, server.ws);
  const file = path.join(link.journal.dir, 'cloud-plan.json');
  const read = () => JSON.parse(fs.readFileSync(file, 'utf8')) as { savedAtMs: number; plan: typeof PLAN | null };
  try {
    link.start();
    await until('the link on the cloud', () => link.status().cloud === 'online');
    const saved = await savePlan(server.http, PLAN);
    assert.equal(saved.status, 200);
    await until('the plan on disk', () => fs.existsSync(file) && read().plan?.title === PLAN.title);
    assert.deepEqual(read().plan, PLAN);
    assert.ok(read().savedAtMs > 0);
    assert.equal(link.status().plan?.title, PLAN.title);
  } finally {
    link.stop();
    await relay.close();
    await server.stop();
  }
});

test("the plan's logos are copied to the laptop, with their JPEG XL when there is one, and a marker when there's none", async () => {
  const server = await startDevServer();
  const relay = await fakeRelay();
  const link = makeLink(relay.url, server.ws);
  const dir = path.join(link.journal.dir, 'media');
  const png = (n: number) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n]);
  const upload = async (bytes: Uint8Array) => ((await (await fetch(`${server.http}/api/media`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: bytes })).json()) as { path: string; key: string });
  try {
    const withJxl = await upload(png(1));
    const withoutJxl = await upload(png(2));
    const jxl = new Uint8Array([0xff, 0x0a, 5, 5]);
    assert.equal((await fetch(`${server.http}/api/media/${withJxl.key}.jxl`, { method: 'PUT', headers: { 'content-type': 'image/jxl' }, body: jxl })).status, 201);
    const plan = { ...PLAN, sponsors: [{ id: 'forn', name: 'Forn', logo: withJxl.path }, { id: 'croak', name: 'Croak', logo: withoutJxl.path }] };
    assert.equal((await savePlan(server.http, plan)).status, 200);
    link.start();
    await until('the logos on disk', () => fs.existsSync(path.join(dir, `${withJxl.key}.png`)) && fs.existsSync(path.join(dir, `${withoutJxl.key}.png`)) && fs.existsSync(path.join(dir, `${withJxl.key}.jxl`)) && fs.existsSync(path.join(dir, `${withoutJxl.key}.no-jxl`)));
    assert.deepEqual(new Uint8Array(fs.readFileSync(path.join(dir, `${withJxl.key}.jxl`))), jxl);
    assert.deepEqual(new Uint8Array(fs.readFileSync(path.join(dir, `${withoutJxl.key}.png`))), png(2));
    // No JPEG XL uploaded: none is kept (the relay answers .jxl with the PNG, as the cloud does), and its marker says
    // the cloud had none (the preflight's «Logos i imatges» counts it whole); the one with a JPEG XL has no marker.
    assert.equal(fs.existsSync(path.join(dir, `${withoutJxl.key}.jxl`)), false);
    assert.equal(fs.existsSync(path.join(dir, `${withJxl.key}.no-jxl`)), false);
  } finally {
    link.stop();
    await relay.close();
    await server.stop();
  }
});

test("a plan saved on the laptop with no cloud goes up when the cloud is back, and the cloud's newer one wins", async () => {
  const server = await startDevServer();
  const relay = await fakeRelay();
  const link = makeLink(relay.url, server.ws);
  const local = path.join(link.journal.dir, 'local-plan.json');
  const cloudPlan = async () => ((await (await fetch(`${server.http}/api/plan`)).json()) as { plan: typeof PLAN | null }).plan;
  const put = (plan: typeof PLAN) => savePlan(server.http, plan);
  try {
    assert.equal((await put(PLAN)).status, 200);
    // Saved on the laptop (the relay's PUT /api/plan writes this file) while the link was away.
    fs.writeFileSync(local, JSON.stringify({ savedAtMs: Date.now(), plan: { ...PLAN, title: 'Desada al portàtil' } }));
    link.start();
    await until('the cloud to take the laptop\'s plan', async () => (await cloudPlan())?.title === 'Desada al portàtil');
    await until('the local copy to go once the cloud has it', () => !fs.existsSync(local));

    // Admin saves on the laptop again, and then in the cloud: the cloud's later save wins, the laptop's goes.
    fs.writeFileSync(local, JSON.stringify({ savedAtMs: Date.now() - 60_000, plan: { ...PLAN, title: 'Antiga' } }));
    relay.emit({ v, type: 'relay.plan', plan: null, savedAtMs: null }); // the relay saw the file change
    await until('the cloud to answer the older save', () => !fs.existsSync(local));
    assert.equal((await cloudPlan())?.title, 'Desada al portàtil');
    // Never deleted (D631): moved aside, whole, as local-plan.dropped-<time>.json.
    const aside = fs.readdirSync(link.journal.dir).filter((f) => /^local-plan\.dropped-[\dTZ-]+\.json$/.test(f));
    assert.equal(aside.length, 1);
    assert.equal((JSON.parse(fs.readFileSync(path.join(link.journal.dir, aside[0]!), 'utf8')) as { plan: { title: string } }).plan.title, 'Antiga');
  } finally {
    link.stop();
    await relay.close();
    await server.stop();
  }
});

test("a new laptop copies the cloud's Game; Admin's manual resume leaves resume.json for the show page", async () => {
  const server = await startDevServer();
  const relay = await fakeRelay();
  const old = makeLink(relay.url, server.ws);
  const game = JournalBuilder.sampleGame('g-takeover', Date.now() - 3_600_000);
  let fresh: CloudLink | null = null;
  try {
    old.start();
    await until('the old laptop online', () => old.status().cloud === 'online');
    relay.journal(game.entries);
    await until('the cloud to have the Game', () => old.status().ackSeq === game.entries.length);
    old.stop();

    const otherRelay = await fakeRelay(); // the new laptop's show page has nothing yet
    fresh = makeLink(otherRelay.url, server.ws);
    fresh.start();
    await until('the new laptop to copy the Game', () => fresh?.journal.contiguous('g-takeover') === game.entries.length);
    assert.equal(fresh.journal.currentGameId, 'g-takeover');
    assert.deepEqual(fresh.journal.slice('g-takeover', 1, game.entries.length), game.entries);

    const answer = await fetch(`${server.http}/api/resume`, { method: 'POST', body: JSON.stringify({ gameId: 'g-takeover' }) });
    assert.equal(answer.status, 200);
    const file = path.join(fresh.journal.dir, 'resume.json');
    await until('resume.json', () => fs.existsSync(file));
    assert.deepEqual(
      (({ gameId, seq, by }) => ({ gameId, seq, by }))(JSON.parse(fs.readFileSync(file, 'utf8'))),
      { gameId: 'g-takeover', seq: game.entries.length, by: 'dev' },
    );
    await otherRelay.close();
  } finally {
    old.stop();
    fresh?.stop();
    await relay.close();
    await server.stop();
  }
});

test('a hole in the journal copy is asked for again until filled, even after a request the rate limit skipped', async () => {
  const relay = await fakeRelay();
  // No cloud needed: the journal copy and its requests to the show are the link's own.
  const link = makeLink(relay.url, 'ws://127.0.0.1:9');
  const asks = () => relay.received.filter((m) => (m as { cmd?: string }).cmd === 'getJournal') as { fromSeq: number }[];
  try {
    link.start();
    await until('the link on the relay', () => link.status().relay);
    // The show page connects: the link asks for its journal from 1 (nothing there yet)…
    relay.emit({ v, type: 'relay.clients', clients: [{ role: 'show', clientId: 'show' }] });
    await until('the first ask', () => asks().length === 1);
    // …then hears entry 2 first (entry 1 went out before it listened): a hole, inside the 5-second limit.
    const game = JournalBuilder.sampleGame('g-hole');
    relay.journal([game.entries[1] as JournalEntry]);
    await until('the hole asked for again', () => asks().length >= 2, 8_000);
    assert.equal(asks().at(-1)?.fromSeq, 1);
    relay.emit({ v, type: 'journal.entries', reqId: 'x', gameId: 'g-hole', entries: game.entries.slice(0, 2) });
    await until('the hole filled', () => link.status().journalled === 2);
  } finally {
    link.stop();
    await relay.close();
  }
});

test('a show restarted on a new Game (--fresh, a testReset) is asked for that Game from 1, not from where the old one stood', async () => {
  const relay = await fakeRelay();
  const link = makeLink(relay.url, 'ws://127.0.0.1:9');
  const asks = () => relay.received.filter((m) => (m as { cmd?: string }).cmd === 'getJournal') as { fromSeq: number }[];
  try {
    link.start();
    await until('the link on the relay', () => link.status().relay);
    const old = JournalBuilder.sampleGame('g-old');
    relay.emit({ v, type: 'journal.entries', reqId: 'x', gameId: 'g-old', entries: old.entries.slice(0, 3) });
    await until('the old Game copied', () => link.status().journalled === 3);
    // The show process comes back on a new Game whose first entry went out before the link listened again: asked from
    // where the old Game stood, it answers with its own Game and nothing from there.
    const fresh = JournalBuilder.sampleGame('g-new');
    relay.emit({ v, type: 'journal.entries', reqId: 'y', gameId: 'g-new', entries: [] });
    await until('the new Game asked from 1', () => asks().at(-1)?.fromSeq === 1, 3000);
    relay.emit({ v, type: 'journal.entries', reqId: 'z', gameId: 'g-new', entries: fresh.entries.slice(0, 1) });
    await until('the link on the new Game', () => link.status().gameId === 'g-new');
    // An empty answer for a Game it already asked from 1 asks nothing more.
    const count = asks().length;
    relay.emit({ v, type: 'journal.entries', reqId: 'w', gameId: 'g-other', entries: [] });
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.equal(asks().length, count);
  } finally {
    link.stop();
    await relay.close();
  }
});

test("before a start that continues: the cloud's Game is copied whole, its current Game never changes, and this laptop's own later Game stays its own", async () => {
  const server = await startDevServer();
  const relay = await fakeRelay();
  const main = makeLink(relay.url, server.ws);
  const night = JournalBuilder.sampleGame('g-night', Date.now() - 3_600_000);
  const current = async () => {
    const ping = (await (await fetch(`${server.http}/api/ping`)).json()) as { current: { gameId: string; seq: number } | null };
    return ping.current && { gameId: ping.current.gameId, seq: ping.current.seq };
  };
  /** A laptop's link folder holding `entries`, as its link wrote them. */
  const folder = (entries: readonly JournalEntry[] = []): string => {
    const dir = tempDir('quina-link-e2e-');
    const copy = new JournalCopy(dir);
    for (const e of entries) copy.add(e);
    return dir;
  };
  const take = (dataDir: string) => fetchCloudGame({ cloudUrl: `${server.ws}/ws/show`, cloudHeaders: {}, dataDir, clientId: 'laptop-spare', log: () => {} }, 8000);
  const read = (dir: string) => {
    const copy = new JournalCopy(dir);
    return { current: copy.currentGameId, entries: copy.slice('g-night', 1, 10_000) };
  };
  try {
    main.start();
    await until('the link on the cloud', () => main.status().cloud === 'online');
    relay.journal(night.entries);
    await until('the cloud to have the Game', () => main.status().ackSeq === night.entries.length);
    main.stop();
    const inCloud = { gameId: 'g-night', seq: night.entries.length };

    // A spare with nothing, and one with the morning's test.
    const morning = JournalBuilder.sampleGame('g-morning', Date.now() - 9 * 3_600_000).entries;
    for (const dir of [folder(), folder(morning)]) {
      assert.equal(await take(dir), true);
      assert.deepEqual(read(dir), { current: 'g-night', entries: night.entries });
      assert.deepEqual(await current(), inCloud, 'the cloud is on the same Game');
    }
    // This laptop's own Game, later than the cloud's (played offline): copied, not followed.
    const offline = folder(JournalBuilder.sampleGame('g-offline', Date.now() - 600_000).entries);
    assert.equal(await take(offline), true);
    assert.equal(read(offline).current, 'g-offline');
    // The same Game with entries not uploaded yet: kept.
    const ahead = JournalBuilder.sampleGame('g-night', Date.now() - 3_600_000);
    ahead.cards('1-9');
    const kept = [...night.entries, { ...ahead.entries.at(-1)!, seq: night.entries.length + 1 }];
    const dir = folder(kept);
    assert.equal(await take(dir), true);
    assert.deepEqual(read(dir).entries, kept);
    // The same Game left early, with an entry of its own that the laptop that went on never saw: the longer one.
    const branch = folder([...night.entries.slice(0, 10), { ...kept.at(-1)!, seq: 11 }]);
    assert.equal(await take(branch), true);
    assert.deepEqual(read(branch).entries, night.entries);
    assert.deepEqual(await current(), inCloud);
  } finally {
    main.stop();
    await relay.close();
    await server.stop();
  }
  // No cloud: it gives up in time, and the folder is as it was.
  const alone = folder();
  const t0 = Date.now();
  assert.equal(await fetchCloudGame({ cloudUrl: 'ws://127.0.0.1:1/ws/show', cloudHeaders: {}, dataDir: alone, clientId: 'laptop-spare', log: () => {} }, 700), false);
  assert.ok(Date.now() - t0 < 3000);
  assert.equal(read(alone).current, null);
});
