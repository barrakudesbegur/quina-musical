// An adversarial check of the laptop relay's lockdown (relay/server.ts), the Platform audit's re-verification:
//   npm run relay-audit
// It starts its own relay (not the one on 5174) with --lan and a test token. In that relay, Node's interface list
// is narrowed to loopback, so this machine's LAN address counts as a FOREIGN device: connections to it act
// as a phone or a stranger on the hotspot would. A fake show page on loopback emits private events. The check is
// what each kind of socket hears, and whether its commands and events get through. A second relay without --lan
// must not answer on the LAN address at all. Prints a table; exits 1 on any failure.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { AUTO_SOUNDS_DEFAULT, type ShowState } from '@quina/protocol';
import { freePort } from '../loadtest/dev-server.ts';
import { PLAN, SECRET_PRIZE } from '../test/support/plan.ts';

const SHOW = path.resolve(import.meta.dirname, '../../show');
const TOKEN = 'AUDITTOKEN234567';
/** A scratch link folder, so the audit never reads or writes the laptop's real Game plan. */
const LINK_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-relay-audit-link-'));
process.once('exit', () => fs.rmSync(LINK_DIR, { recursive: true, force: true }));
const v = 1;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const lan = Object.values(os.networkInterfaces()).flat().find((i) => i && i.family === 'IPv4' && !i.internal)?.address;
if (!lan) {
  console.error('relay audit: this machine has no LAN address (join a network first)');
  process.exit(1);
}

/** Start a relay; `foreign` narrows its interface list to loopback so the LAN address counts as a stranger. */
async function relay(port: number, flags: string[]): Promise<ChildProcess> {
  const patch = path.join(os.tmpdir(), 'quina-relay-audit-interfaces.mjs');
  fs.writeFileSync(patch, `import os from 'node:os';\nconst real = os.networkInterfaces;\nos.networkInterfaces = () => Object.fromEntries(Object.entries(real()).map(([n, l]) => [n, l.filter((i) => i.internal)]));\n`);
  const child = spawn(process.execPath, ['--import', patch, 'relay/server.ts', '--port', String(port), '--dist', '--token', TOKEN, '--repertoire', 'default', ...flags], { cwd: SHOW, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, QUINA_LINK_DIR: LINK_DIR } });
  let output = '';
  child.stdout?.on('data', (d) => (output += d));
  child.stderr?.on('data', (d) => (output += d));
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/api/repertoire`)).ok) return child;
    } catch {
      // not up yet
    }
    await sleep(100);
  }
  child.kill();
  throw new Error(`relay did not start:\n${output}`);
}

interface Peer {
  name: string;
  heard: { type?: string; [key: string]: unknown }[];
  ws: WebSocket;
  send(message: unknown): void;
}

function peer(name: string, url: string, hello: Record<string, unknown> | null): Promise<Peer> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const heard: Peer['heard'] = [];
    ws.on('message', (data) => heard.push(JSON.parse(String(data))));
    ws.on('open', () => {
      if (hello) ws.send(JSON.stringify({ v, type: 'hello', clientId: name, ...hello }));
      resolve({ name, heard, ws, send: (m) => ws.send(JSON.stringify(m)) });
    });
    ws.on('error', reject);
  });
}

const results: { check: string; ok: boolean; detail: string }[] = [];
const expect = (check: string, ok: boolean, detail: string) => results.push({ check, ok, detail });
const types = (p: Peer) => [...new Set(p.heard.map((m) => m.type))].sort().join(', ') || 'nothing';
const heardPrivate = (p: Peer) => p.heard.some((m) => m.type === 'state' || m.type === 'transition.scheduled' || m.type?.startsWith('journal.'));

const port = await freePort();
const server = await relay(port, ['--lan']);
const local = `ws://127.0.0.1:${port}/ws`;
const remote = `ws://${lan}:${port}/ws`;
try {
  // The laptop's own pages: the show page and the cloud link.
  const show = await peer('show', local, { role: 'show' });
  const cloud = await peer('cloud', local, { role: 'cloud' });
  // The strangers on the hotspot, and the paired devices.
  const peers = {
    noHello: await peer('lan-no-hello', remote, null),
    noToken: await peer('lan-tablet-no-token', remote, { role: 'tablet' }),
    badToken: await peer('lan-tablet-bad-token', remote, { role: 'tablet', token: 'WRONGTOKEN234567' }),
    fakeShow: await peer('lan-fake-show', remote, { role: 'show', token: TOKEN }),
    fakeCloud: await peer('lan-fake-cloud', remote, { role: 'cloud', token: TOKEN }),
    tablet: await peer('lan-tablet', remote, { role: 'tablet', token: TOKEN }),
    drum: await peer('lan-drum', remote, { role: 'drum', token: TOKEN }),
    localTablet: await peer('local-tablet', local, { role: 'tablet' }),
  };
  await sleep(300);
  for (const p of [show, cloud, ...Object.values(peers)]) p.heard.length = 0;

  // The show page emits private things. The state is a whole one, as the engine sends it (typed, so a new field shows
  // up here): the paired drum hears it redacted (packages/protocol/projector.ts), which reads its fields. No round's
  // prizes are revealed yet, so the plan's round 2 stays locked for the stranger below.
  const now = Date.now();
  const secrets: ShowState = {
    v, type: 'state', seq: 1, atMs: now, status: 'playing', pending: null, hold: null, holdMusic: false,
    current: { songId: 7, title: 'Ara sona', artist: 'x', hookId: 'h1', firstPlay: false, posSec: 6, endsAtMs: now + 60000 },
    next: { songId: 42, title: 'SECRET NEXT', artist: 'x' },
    queue: { position: 3, length: 40 },
    round: { number: 1, kind: 'normal', cardType: 'normal', side: 1, pool: '1', startedAtMs: now - 60000, targetEndMs: now + 60000, lineConfirmed: false },
    game: { pace: 14, paceLocked: false, autoAdvance: true, autoAdvanceFinal: false, phaseOverride: null, nextRecipe: null, autoSounds: { ...AUTO_SOUNDS_DEFAULT } },
    phase: 'late', heat: 0.5,
    cards: { inPlay: '1-180', inPlayCount: 180, validCount: 170, phaseSource: 'cards', climbingTo: 'line' },
    possibleWinners: { line: [{ cardId: 7, lines: [0], completedBy: 42 }], bingo: [] },
    prizes: { revealed: [] },
    pace: { sec: 14, firstPlaySec: 22, locked: false, nudge: 1, slotSec: 14, spinSec: 7 },
    schedule: { roundEndMs: now + 60000, gameEndMs: now + 120000, roundDriftSec: 0, gameDriftSec: 0 },
    autoAtMs: null, transition: null, suspense: null, landings: [], history: [],
    scene: 'play', pause: null, shuffle: null, intro: null, claims: [], check: null, celebrationNext: null, celebration: null, interval: null, winners: [],
    resume: { round: 1, kind: 'normal', shuffleSeed: 1, shuffleAttempts: 1, position: 3, lastSongId: 7, lineConfirmedFrom: null, text: 'Q1N-SECRET-3' },
    throwSong: null, throwSongs: { throw: { title: 'x', artist: 'x', startSec: 1, dropSec: 2, durationSec: 3, cover: null }, storm: { title: 'x', artist: 'x', startSec: 1, dropSec: 2, durationSec: 3, cover: null } }, lastRound: false, finale: null,
  };
  show.send(secrets);
  show.send({ v, type: 'transition.scheduled', id: 't', to: 42, drum: { removeId: null, targetId: 42, minLaps: 1 }, spinStartAtMs: Date.now(), landAtMs: Date.now() + 5000 });
  show.send({ v, type: 'journal.entry', entry: { gameId: 'g', seq: 1, atMs: 1, kind: 'round.started', queue: [42, 1, 2] } });
  // Strangers try to drive the show, forge events, and read the journal.
  peers.noHello.send({ v, type: 'cmd', cmd: 'next', reqId: 'stranger-1' });
  peers.noToken.send({ v, type: 'cmd', cmd: 'next', reqId: 'stranger-2' });
  peers.badToken.send({ v, type: 'cmd', cmd: 'next', reqId: 'stranger-3' });
  peers.fakeShow.send({ v, type: 'journal.entry', entry: { gameId: 'g', seq: 2, atMs: 2, kind: 'song.landed', round: 1, position: 0, songId: 42 } });
  peers.fakeShow.send({ v, type: 'cmd', cmd: 'next', reqId: 'stranger-4' });
  peers.fakeCloud.send({ v, type: 'cmd', cmd: 'getJournal', reqId: 'stranger-5' });
  peers.drum.send({ v, type: 'cmd', cmd: 'next', reqId: 'drum-1' });
  peers.tablet.send({ v, type: 'cmd', cmd: 'getJournal', reqId: 'tablet-journal' });
  peers.tablet.send({ v, type: 'cmd', cmd: 'hold', reqId: 'tablet-hold', on: true });
  await sleep(800);

  for (const p of [peers.noHello, peers.noToken, peers.badToken, peers.fakeShow, peers.fakeCloud]) {
    expect(`${p.name} hears nothing private`, !heardPrivate(p), `heard: ${types(p)}`);
  }
  const reachedShow = (reqId: string) => show.heard.some((m) => m.reqId === reqId);
  for (const reqId of ['stranger-1', 'stranger-2', 'stranger-3', 'stranger-4', 'stranger-5', 'drum-1', 'tablet-journal']) {
    expect(`command ${reqId} doesn't reach the show`, !reachedShow(reqId), reachedShow(reqId) ? 'REACHED the show' : 'blocked');
  }
  expect('a paired tablet drives the show', reachedShow('tablet-hold'), reachedShow('tablet-hold') ? 'its hold reached the show' : 'its hold was blocked');
  const forged = [cloud, peers.tablet, peers.localTablet].some((p) => p.heard.some((m) => m.type === 'journal.entry' && (m.entry as { seq?: number })?.seq === 2));
  expect("a forged 'show' event goes nowhere", !forged, forged ? 'FORWARDED' : 'dropped');
  expect('the journal goes to the cloud link only', cloud.heard.some((m) => m.type === 'journal.entry') && !Object.values(peers).some((p) => p.heard.some((m) => m.type?.startsWith('journal.'))), `cloud heard: ${types(cloud)}`);
  expect('a paired tablet gets the state (consoles are private)', peers.tablet.heard.some((m) => m.type === 'state'), `heard: ${types(peers.tablet)}`);
  expect('the paired drum gets its Spin events', peers.drum.heard.some((m) => m.type === 'transition.scheduled'), `heard: ${types(peers.drum)}`);
  expect("the laptop's own tablet needs no token", peers.localTablet.heard.some((m) => m.type === 'state'), `heard: ${types(peers.localTablet)}`);

  // D234's lock through the cloud: only the link's socket may speak for a cloud console (a cloud: from, cloud.consoles).
  for (const p of [show, cloud, ...Object.values(peers)]) p.heard.length = 0;
  const listsWith = (id: string) => show.heard.some((m) => m.type === 'relay.clients' && (m.clients as { clientId: string }[]).some((c) => c.clientId === id));
  peers.tablet.send({ v, type: 'cmd', cmd: 'hold', reqId: 'tablet-poses', on: false, from: 'cloud:Tauleta-x' });
  peers.tablet.send({ v, type: 'cloud.consoles', ids: ['cloud:lan-forged'] });
  peers.fakeCloud.send({ v, type: 'cloud.consoles', ids: ['cloud:lan-forged-2'] });
  cloud.send({ v, type: 'cmd', cmd: 'hold', reqId: 'cloud-console', on: false, from: 'cloud:Tauleta-x' });
  await sleep(300);
  cloud.send({ v, type: 'cloud.consoles', ids: ['cloud:Tauleta-x'] }); // the real link's: the list goes out with it
  await sleep(300);
  const posed = show.heard.find((m) => m.reqId === 'tablet-poses');
  expect("a LAN console's cloud: from is replaced by its own clientId", posed?.from === 'lan-tablet', `from: ${JSON.stringify(posed?.from ?? null)}`);
  const viaLink = show.heard.find((m) => m.reqId === 'cloud-console');
  expect("the link's cloud: from is kept (each cloud console its own sender)", viaLink?.from === 'cloud:Tauleta-x', `from: ${JSON.stringify(viaLink?.from ?? null)}`);
  const forgedList = listsWith('cloud:lan-forged') || listsWith('cloud:lan-forged-2');
  expect("a LAN client's cloud.consoles is ignored (relay.clients unchanged)", !forgedList && listsWith('cloud:Tauleta-x'), forgedList ? 'LISTED' : listsWith('cloud:Tauleta-x') ? "ignored; the link's own is listed" : "the link's own list never went out");

  // HTTP from the hotspot.
  const status = async (p: string) => {
    try {
      return (await fetch(`http://${lan}:${port}${p}`)).status;
    } catch (error) {
      return String(error);
    }
  };
  for (const p of ['/api/repertoire', '/api/override/1', '/cloud/current', '/cloud/journal/g.jsonl', '/cloud/resume.json']) {
    const s = await status(p);
    expect(`LAN GET ${p} is refused`, s === 403, String(s));
  }
  // Admin's images as the link keeps them: public, and a .jxl with no JPEG XL answers with the PNG.
  const key = 'a'.repeat(32);
  fs.mkdirSync(path.join(LINK_DIR, 'media'), { recursive: true });
  fs.writeFileSync(path.join(LINK_DIR, 'media', `${key}.png`), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const typeOf = async (p: string) => {
    try {
      const res = await fetch(`http://${lan}:${port}${p}`);
      return `${res.status} ${res.headers.get('content-type') ?? ''}`;
    } catch (error) {
      return String(error);
    }
  };
  const logo = await typeOf(`/media/${key}.png`);
  expect("LAN GET a plan's logo is served (public)", logo === '200 image/png', logo);
  const logoJxl = await typeOf(`/media/${key}.jxl`);
  expect('LAN GET its .jxl answers with the PNG while there is no JXL', logoJxl === '200 image/png', logoJxl);
  const traversal = await typeOf('/media/..%2Fcloud-plan.json');
  expect('LAN GET /media/ outside the media folder is refused', !traversal.startsWith('200'), traversal);
  const noPlan = await status('/cloud/plan.json');
  expect('LAN GET /cloud/plan.json with no plan is 404', noPlan === 404, String(noPlan));

  // The Game plan from the hotspot (plan B: Admin saves on the laptop with no cloud): only with the relay token.
  const putPlan = async (body: string, token: string | null) => {
    try {
      // Based on the laptop's plan now (read from this machine), as Admin's saves are.
      const { savedAtMs } = (await (await fetch(`http://127.0.0.1:${port}/api/plan`)).json()) as { savedAtMs: number | null };
      const headers: Record<string, string> = { 'content-type': 'application/json', 'x-quina-plan-base': savedAtMs === null ? 'none' : String(savedAtMs), ...(token ? { authorization: `Bearer ${token}` } : {}) };
      return (await fetch(`http://${lan}:${port}/api/plan`, { method: 'PUT', headers, body })).status;
    } catch (error) {
      return String(error);
    }
  };
  const planBody = JSON.stringify({ ...PLAN, title: 'Pla de prova' });
  const noToken = await putPlan(planBody, null);
  expect('LAN PUT /api/plan without the token is refused', noToken === 403, String(noToken));
  const wrongToken = await putPlan(planBody, 'X'.repeat(TOKEN.length));
  expect('LAN PUT /api/plan with a wrong token is refused', wrongToken === 403, String(wrongToken));
  const huge = await putPlan(JSON.stringify({ ...PLAN, title: 'x'.repeat(600 * 1024) }), TOKEN);
  expect('LAN PUT /api/plan over 512 KB is refused', huge === 400, String(huge));
  const invalid = await putPlan(JSON.stringify({ ...PLAN, secret: 'Q1N-SECRET-3' }), TOKEN);
  expect('LAN PUT /api/plan with an unknown key is refused', invalid === 400, String(invalid));
  const quiet = [show, cloud, ...Object.values(peers)].every((p) => !p.heard.some((m) => m.type === 'relay.plan' && (m.plan as { title?: string } | null)?.title));
  expect('no refused plan reaches a screen', quiet, quiet ? 'nothing sent' : 'SENT');
  for (const p of [show, cloud, ...Object.values(peers)]) p.heard.length = 0;
  const saved = await putPlan(planBody, TOKEN);
  await sleep(300);
  expect('a paired device saves a checked plan', saved === 200, String(saved));
  const pushedTo = (p: Peer) => p.heard.some((m) => m.type === 'relay.plan' && (m.plan as { title?: string } | null)?.title === 'Pla de prova');
  expect('the plan reaches the show page, the link and the paired screens', [show, cloud, peers.tablet, peers.drum, peers.localTablet].every(pushedTo), [show, cloud, peers.tablet, peers.drum, peers.localTablet].map((p) => `${p.name}: ${pushedTo(p) ? 'yes' : 'NO'}`).join(', '));
  const strangers = [peers.noHello, peers.noToken, peers.badToken];
  expect('unpaired sockets never get the plan', !strangers.some(pushedTo), strangers.some(pushedTo) ? 'SENT' : 'nothing');
  const servedPlan = await status('/cloud/plan.json');
  expect('LAN GET /cloud/plan.json is then served (public)', servedPlan === 200, String(servedPlan));
  // Prize secrecy: a stranger on the hotspot gets no locked round's prizes and no cheat sheet; paired, the whole plan.
  const lanPlan = await (await fetch(`http://${lan}:${port}/cloud/plan.json`)).text();
  expect("LAN GET /cloud/plan.json carries no locked round's prizes", !lanPlan.includes(SECRET_PRIZE) && !lanPlan.includes('cheatSheet'), lanPlan.includes(SECRET_PRIZE) ? 'LEAKED' : 'filtered');
  const pairedPlan = await (await fetch(`http://${lan}:${port}/cloud/plan.json`, { headers: { authorization: `Bearer ${TOKEN}` } })).text();
  expect('a paired device gets the whole plan', pairedPlan.includes(SECRET_PRIZE), pairedPlan.includes(SECRET_PRIZE) ? 'whole' : 'MISSING');
  // The Wii Remote's status (remote.status): from the console hosting it to the other paired consoles only.
  for (const p of [show, cloud, ...Object.values(peers)]) p.heard.length = 0;
  const wii = (p: Peer, connected: boolean) => p.heard.some((m) => m.type === 'remote.status' && m.connected === connected);
  peers.noToken.send({ v, type: 'remote.status', connected: true, battery: 0.5, sinceMs: Date.now() });
  peers.drum.send({ v, type: 'remote.status', connected: true, battery: 0.5, sinceMs: Date.now() });
  await sleep(300);
  const forgedWii = [show, cloud, ...Object.values(peers)].some((p) => p.heard.some((m) => m.type === 'remote.status'));
  expect("a stranger's or the drum's remote.status goes nowhere", !forgedWii, forgedWii ? 'FORWARDED' : 'dropped');
  peers.localTablet.send({ v, type: 'remote.status', connected: true, battery: 0.8, sinceMs: Date.now() });
  await sleep(300);
  const fromHost = peers.tablet.heard.find((m) => m.type === 'remote.status');
  expect('the host console\'s remote.status reaches the other paired console, with its clientId', fromHost?.connected === true && fromHost?.clientId === 'local-tablet', JSON.stringify(fromHost ?? null));
  const leaked = [show, cloud, peers.drum, peers.noHello, peers.noToken, peers.badToken, peers.fakeShow, peers.fakeCloud].filter((p) => p.heard.some((m) => m.type === 'remote.status'));
  expect('it never reaches the show page, the cloud link, the drum or strangers', leaked.length === 0, leaked.length ? `REACHED ${leaked.map((p) => p.name).join(', ')}` : 'consoles only');
  const late = await peer('lan-tablet-late', remote, { role: 'tablet', token: TOKEN });
  await sleep(300);
  expect('a console saying hello later gets the last status', wii(late, true), `heard: ${types(late)}`);
  peers.tablet.heard.length = 0;
  peers.localTablet.ws.close();
  await sleep(300);
  const gone = peers.tablet.heard.find((m) => m.type === 'remote.status');
  expect("the host's socket closing reports its remote disconnected", gone?.connected === false && gone?.battery === null && gone?.clientId === 'local-tablet', JSON.stringify(gone ?? null));
  late.ws.close();
  for (const p of [show, cloud, ...Object.values(peers)]) p.ws.close();
} finally {
  server.kill();
  fs.rmSync(LINK_DIR, { recursive: true, force: true });
}

// Without --lan, the LAN address doesn't answer at all.
const port2 = await freePort();
const closed = await relay(port2, []);
try {
  let answered = 'no answer';
  try {
    answered = String((await fetch(`http://${lan}:${port2}/api/repertoire`, { signal: AbortSignal.timeout(2000) })).status);
  } catch {
    // refused: right
  }
  expect('without --lan, the LAN address does not answer', answered === 'no answer', answered);
} finally {
  closed.kill();
}

const width = Math.max(...results.map((r) => r.check.length));
console.log(`\nRelay lockdown audit (a stranger at ${lan}, the laptop at 127.0.0.1)\n`);
for (const r of results) console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${r.check.padEnd(width)}  ${r.detail}`);
const failed = results.filter((r) => !r.ok).length;
console.log(`\n  ${failed ? `${failed} FAILED` : 'all passed'} (${results.length} checks)\n`);
process.exitCode = failed ? 1 : 0;
