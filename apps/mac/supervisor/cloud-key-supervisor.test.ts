// The cloud key (D382) against a real supervisor process (main.ts, QUINA_ROOT a new folder, --cloud a fake cloud on
// this machine that answers as Access would: a refused token is sent to the login page). The key the app sends after
// hello wins over a developer's `<root>/.env.link`; /api/ping checks it; the children that talk to the cloud (here
// «Baixa el pla de la nit») get it in their env; a refusal unlinks it and asks to sign in again; `cloudKey` null goes
// back to the file. The secret is never written to a file or a log.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import type { AppView } from '@quina/protocol';
import { connectApp } from '../tools/app-client.ts';

const MAIN = path.join(import.meta.dirname, 'main.ts');
const CODE_ENV_LINK = path.resolve(import.meta.dirname, '../../cloud/.env.link');
const FILE = { id: 'file-token.access', secret: 'file-secret-0d3c' };
/** The app's key, but for its cloud: the fake cloud's address, known once it listens (on a port of its own: a fixed one
 * collided with another copy of the suite running at the same time). */
const KEY_TOKEN = { id: 'key-token.access', secret: 'key-secret-7f2a9b41e6', by: 'ana@barrakudes.test' };

const children: ChildProcess[] = [];
after(() => {
  for (const c of children) c.kill('SIGKILL');
});

/** The fake cloud: Access lets in the tokens in `allowed` (else a 302 to the login), the Worker answers. */
function fakeCloud() {
  const allowed = new Set<string>();
  const seen: { path: string; id: string | null; secretOk: boolean }[] = [];
  const secrets = new Map([[FILE.id, FILE.secret], [KEY_TOKEN.id, KEY_TOKEN.secret]]);
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const id = (req.headers['cf-access-client-id'] as string | undefined) ?? null;
    const secretOk = id !== null && secrets.get(id) === req.headers['cf-access-client-secret'];
    seen.push({ path: url.pathname, id, secretOk });
    const json = (body: unknown) => res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (url.pathname === '/api/health') return json({ ok: true, edition: '26' });
    if (!id || !secretOk || !allowed.has(id)) return res.writeHead(302, { location: 'https://team.cloudflareaccess.com/cdn-cgi/access/login/quina' }).end();
    if (url.pathname === '/api/ping') return json({ nowMs: Date.now(), edition: '26', current: null });
    if (url.pathname === '/api/stats') return json({ today: { shares: { requests: 0.01 }, level: 'pass' }, link: { online: false } });
    if (url.pathname === '/api/plan') return json({ savedAtMs: 1, plan: { title: 'Quina de prova', edition: '26', rounds: [] } });
    return res.writeHead(404).end();
  });
  return { server, allowed, seen };
}

async function socketUp(home: string, timeoutMs = 20_000): Promise<void> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const ok = await new Promise<boolean>((resolve) => {
      const s = net.connect(path.join(home, 'supervisor.sock'));
      s.once('connect', () => {
        s.destroy();
        resolve(true);
      });
      s.once('error', () => resolve(false));
    });
    if (ok) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('no socket');
}

/** Every file under `dir` whose bytes hold `text`. */
function filesHolding(dir: string, text: string): string[] {
  const found: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile() && fs.readFileSync(p).includes(text)) found.push(p);
    }
  };
  walk(dir);
  return found;
}

const keyStep = (v: AppView) => v.estat.steps.flatMap((g) => g.steps).find((s) => s.id === 'cloudKey');
const pairing = (v: AppView) => v.settings.cloud.rows[1]?.value;

test('the key: it wins over .env.link, is checked, reaches the children, is refused, and is never written', { timeout: 90_000 }, async (t) => {
  if (fs.existsSync(CODE_ENV_LINK)) {
    t.skip(`${CODE_ENV_LINK} exists: that file, not the data root's, is this checkout's`);
    return;
  }
  const cloud = fakeCloud();
  await new Promise<void>((r) => cloud.server.listen(0, '127.0.0.1', r));
  const CLOUD_PORT = (cloud.server.address() as net.AddressInfo).port;
  const CLOUD = `http://127.0.0.1:${CLOUD_PORT}`;
  const KEY = { ...KEY_TOKEN, cloud: CLOUD };
  t.after(() => cloud.server.close());
  cloud.allowed.add(FILE.id);

  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-key-sv-'));
  const home = path.join(scratch, 'home');
  const root = path.join(scratch, 'root');
  fs.mkdirSync(root, { recursive: true });
  // A developer's file in the data root, pointing at the same cloud with another token.
  fs.writeFileSync(path.join(root, '.env.link'), `QUINA_CLOUD_URL=ws://127.0.0.1:${CLOUD_PORT}/ws/show\nCF_ACCESS_CLIENT_ID=${FILE.id}\nCF_ACCESS_CLIENT_SECRET=${FILE.secret}\n`, { mode: 0o600 });
  const env: NodeJS.ProcessEnv = { ...process.env, QUINA_ROOT: root };
  delete env.QUINA_LINK_DIR;
  delete env.QUINA_OUT_DIR;
  const child = spawn(process.execPath, [MAIN, '--home', home, '--port', '5542', '--cloud', CLOUD], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  let output = '';
  child.stdout?.on('data', (d) => (output += d));
  child.stderr?.on('data', (d) => (output += d));
  await socketUp(home);

  const app = await connectApp(home, { app: 'test' });
  const byFile = await app.untilView((v) => keyStep(v)?.state === 'done');
  assert.equal(keyStep(byFile)!.detail, `Vinculat amb 127.0.0.1:${CLOUD_PORT}.`);
  assert.equal(byFile.settings.cloud.button, null);

  // The app's key, after hello: it wins, and /api/ping checks it at once.
  cloud.allowed.add(KEY.id);
  app.send({ type: 'cloudKey', key: KEY });
  const byKey = await app.untilView((v) => keyStep(v)?.detail === 'Vinculat per ana@barrakudes.test.');
  assert.equal(keyStep(byKey)!.state, 'done');
  assert.equal(pairing(byKey), 'Vinculat per ana@barrakudes.test');
  assert.equal(byKey.settings.cloud.button?.title, 'Desvincula aquest portàtil…');
  assert.ok(cloud.seen.some((r) => r.path === '/api/ping' && r.id === KEY.id && r.secretOk), '/api/ping with the key');

  // A child that talks to the cloud: «Baixa el pla de la nit» fetches the plan with the key, never the file's token.
  const before = cloud.seen.length;
  assert.equal((await app.cmd({ cmd: 'prepareStep', step: 'plan' })).ok, true);
  await app.untilView((v) => v.estat.steps.flatMap((g) => g.steps).find((s) => s.id === 'plan')?.state === 'done', 30_000);
  const plans = cloud.seen.slice(before).filter((r) => r.path === '/api/plan');
  assert.deepEqual(plans.map((r) => [r.id, r.secretOk]), [[KEY.id, true]]);

  // The cloud stops accepting it (the token revoked): the next poll unlinks it and asks to sign in again.
  cloud.allowed.delete(KEY.id);
  const refused = await app.untilView((v) => v.estat.signInAgain !== null, 20_000);
  assert.equal(keyStep(refused)!.detail, "El núvol ja no accepta la clau d'aquest portàtil. Torna a iniciar la sessió.");
  assert.equal(refused.estat.signInAgain!.alert.title, "El núvol ja no accepta la clau d'aquest portàtil.");
  assert.deepEqual(refused.estat.signInAgain!.confirm, { do: 'signIn', url: `${CLOUD}/api/laptop/key`, failed: "No s'ha pogut vincular amb el núvol. Torna-ho a provar." });
  assert.notEqual(refused.code, 'S2');

  // Signed in again: a key the cloud takes; then «Desvincula» (`cloudKey` null): back to the developer's file.
  cloud.allowed.add(KEY.id);
  app.send({ type: 'cloudKey', key: { ...KEY, by: 'pau@barrakudes.test' } });
  const again = await app.untilView((v) => keyStep(v)?.detail === 'Vinculat per pau@barrakudes.test.');
  assert.equal(again.estat.signInAgain, null);
  app.send({ type: 'cloudKey', key: null });
  const unlinked = await app.untilView((v) => keyStep(v)?.detail === `Vinculat amb 127.0.0.1:${CLOUD_PORT}.`);
  assert.equal(unlinked.settings.cloud.button, null);

  // A line that isn't a message but names a secret: dropped, and not in the log.
  app.send({ type: 'cloudKey', key: { id: KEY.id, secret: KEY.secret } } as never);
  assert.equal((await app.cmd({ cmd: 'recheck' })).ok, true);
  app.close();

  // Never written: not in the home (settings, logs), not in the data root (the plan, the link's folder), not in the log.
  assert.deepEqual(filesHolding(home, KEY.secret), []);
  assert.deepEqual(filesHolding(root, KEY.secret), []);
  assert.ok(!output.includes(KEY.secret), 'the secret in the log');
  assert.ok(!output.includes(KEY.by), "who signed in isn't logged either");
  assert.ok(fs.existsSync(path.join(root, 'data', 'link', 'cloud-plan.json')), 'the plan step did write its plan');
});
