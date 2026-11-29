// The supervisor's data root (D379, D381), against a real supervisor process (main.ts) with QUINA_ROOT naming a new,
// empty folder, as the app starts it on a new laptop: it makes the root's data/, and it reads `.env.link` from the
// root when its code has none (the app's code never does), and «Tria el fitxer…» writes it there.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { connectApp } from '../tools/app-client.ts';

const MAIN = path.join(import.meta.dirname, 'main.ts');
const CODE_ENV_LINK = path.resolve(import.meta.dirname, '../../cloud/.env.link');
const ENV = 'QUINA_CLOUD_URL=wss://quina.example.org/ws/show\nCF_ACCESS_CLIENT_ID=abc.access\nCF_ACCESS_CLIENT_SECRET=s3cret\n';
const children: ChildProcess[] = [];
after(() => {
  for (const c of children) c.kill('SIGKILL');
});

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

test("QUINA_ROOT: the supervisor makes the root's data/, reads `.env.link` there and imports it there", async (t) => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-root-'));
  const home = path.join(scratch, 'home');
  const root = path.join(scratch, 'root');
  const env: NodeJS.ProcessEnv = { ...process.env, QUINA_ROOT: root };
  delete env.QUINA_LINK_DIR;
  delete env.QUINA_OUT_DIR;
  const child = spawn(process.execPath, [MAIN, '--home', home, '--port', '5344'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  await socketUp(home);
  assert.ok(fs.statSync(path.join(root, 'data')).isDirectory(), "the root's data/ is made when missing");

  const app = await connectApp(home, { app: 'test' });
  const envLinkStep = (v: Awaited<ReturnType<typeof app.untilView>>) => v.estat.steps.flatMap((g) => g.steps).find((s) => s.id === 'envLink')!;
  const first = await app.untilView(() => true);
  assert.equal(first.code, 'S1', 'a new laptop: not set up');
  if (fs.existsSync(CODE_ENV_LINK)) {
    // A checkout with its own apps/cloud/.env.link: that one wins (as the CLIs read it), so the root's can't be seen here.
    t.diagnostic(`${CODE_ENV_LINK} exists: the root's .env.link isn't read in this checkout`);
    app.close();
    return;
  }
  assert.equal(envLinkStep(first).state, 'needsYou');

  // «Tria el fitxer…»: the chosen file goes to the root (never into the code).
  const chosen = path.join(scratch, 'from-the-password-manager.env');
  fs.writeFileSync(chosen, ENV);
  assert.equal((await app.cmd({ cmd: 'importEnvLink', path: chosen })).ok, true);
  assert.equal(fs.readFileSync(path.join(root, '.env.link'), 'utf8'), ENV);
  assert.equal(fs.statSync(path.join(root, '.env.link')).mode & 0o777, 0o600);
  assert.ok(!fs.existsSync(CODE_ENV_LINK), 'nothing written into the code');
  const linked = await app.untilView((v) => envLinkStep(v).state === 'done');
  assert.equal(envLinkStep(linked).detail, 'Vinculat amb quina.example.org.');
  app.close();
});
