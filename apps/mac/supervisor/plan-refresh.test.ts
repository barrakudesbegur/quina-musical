// The plan refreshes before «Prepara aquest portàtil» and «Torna a comprovar» (D633 follow-up, 18 Dec: a laptop kept
// a morning's plan that named no repertoire; the plan step counted as done, so neither button fetched the new one and
// the media step kept saying the plan named none). A scratch repo's fake `media.ts plan` stands in for the cloud: it
// writes the plan the test gives it, or fails as an unreachable cloud does; the copy here then stands, and its row says so.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import type { AppInbound, AppStep, AppView } from '@quina/protocol';
import { scratch } from './children/fake-show.ts';
import type { AppClient, AppServerHandlers } from './server.ts';
import { FakeHid } from './wii/fake-hid.ts';

// repertoire.ts takes QUINA_LINK_DIR when it loads, so the supervisor is imported after it is set.
const LINK_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-link-'));
process.env.QUINA_LINK_DIR = LINK_DIR;
const { Supervisor } = await import('./supervisor.ts');
const { view: buildView } = await import('./view.ts');

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
async function until(f: () => boolean, timeoutMs = 15_000): Promise<void> {
  for (const t0 = Date.now(); Date.now() - t0 < timeoutMs; await sleep(50)) if (f()) return;
  assert.ok(f(), 'timed out');
}

/** The fake `media.ts`: each run's arguments in runs.log; `plan` writes plan-answer.json's plan as the cloud's copy,
 * or, without that file, fails as media.ts does when the cloud can't be reached. `pull` does nothing. */
const FAKE_MEDIA = `import fs from 'node:fs';
import path from 'node:path';
const here = import.meta.dirname;
fs.appendFileSync(path.join(here, 'runs.log'), process.argv.slice(2).join(' ') + '\\n');
if (process.argv[2] === 'plan') {
  const answer = path.join(here, 'plan-answer.json');
  if (!fs.existsSync(answer)) {
    console.error("the cloud's plan: TypeError: fetch failed");
    process.exit(1);
  }
  fs.writeFileSync(path.join(process.env.QUINA_LINK_DIR, 'cloud-plan.json'), fs.readFileSync(answer));
}
`;

const storedPlan = (savedAtMs: number, title: string, repertoire?: string) =>
  `${JSON.stringify({ savedAtMs, plan: { title, edition: '26', rounds: [{}, {}], ...(repertoire ? { repertoire } : {}) } })}\n`;

test('the plan refreshes first: «Torna a comprovar», «Prepara aquest portàtil», and a cloud that can\'t be reached', { timeout: 60_000 }, async () => {
  const s = scratch();
  const laptop = path.join(s.repo, 'apps/cloud/laptop');
  fs.mkdirSync(laptop, { recursive: true });
  fs.writeFileSync(path.join(laptop, 'media.ts'), FAKE_MEDIA);
  fs.writeFileSync(path.join(laptop, 'main.ts'), 'setInterval(() => {}, 1000);\n');
  // The cloud key, as a developer's file (a cloud nobody answers at: the polls just fail).
  fs.writeFileSync(path.join(s.repo, 'apps/cloud/.env.link'), 'QUINA_CLOUD_URL=ws://127.0.0.1:1/ws/show\nCF_ACCESS_CLIENT_ID=test.access\nCF_ACCESS_CLIENT_SECRET=test-secret\n');
  // MacWiiPair is there, so «Prepara aquest portàtil» never downloads it here.
  const applications = path.join(s.base, 'Applications');
  fs.mkdirSync(path.join(applications, 'MacWiiPair.app'), { recursive: true });
  // This morning's plan: done, but naming no repertoire.
  fs.writeFileSync(path.join(LINK_DIR, 'cloud-plan.json'), storedPlan(1, 'Pla del matí'));
  const runs = () => (fs.existsSync(path.join(laptop, 'runs.log')) ? fs.readFileSync(path.join(laptop, 'runs.log'), 'utf8').trim().split('\n') : []);

  const sup = new Supervisor({ home: s.home, repo: s.repo, root: path.join(s.base, 'root'), port: 5994, log: () => {}, onExit: () => {}, hid: async () => new FakeHid(), applications });
  let handlers: AppServerHandlers | null = null;
  await sup.start(async (h) => {
    handlers = h;
    return { clients: () => [], broadcast: () => {}, close: async () => {} };
  });
  const world = (sup as unknown as { world: Parameters<typeof buildView>[0] }).world;
  const view = (): AppView => buildView({ ...world, nowMs: Date.now() });
  const row = (id: string): AppStep => view().estat.steps.flatMap((g) => g.steps).find((r) => r.id === id)!;
  const client: AppClient = { id: 1, ready: true, windowOpen: false, app: 'test', send: () => {} };
  const cmd = async (c: AppInbound extends infer M ? (M extends { type: 'cmd' } ? M : never) : never) => handlers!.onMessage(client, c);
  const idle = () => world.preparing === null;
  try {
    assert.equal(row('plan').state, 'done');
    assert.equal(world.setup.media.problem, 'noRepertoire');

    // «Torna a comprovar»: the plan again, though it counts as done; nothing else runs.
    fs.writeFileSync(path.join(laptop, 'plan-answer.json'), storedPlan(2, 'Pla de la tarda', 'nopas'));
    await cmd({ type: 'cmd', id: 'r1', cmd: { cmd: 'recheck' } } as never);
    await until(() => runs().length === 1 && idle());
    assert.deepEqual(runs(), ['plan']);
    assert.equal(row('plan').detail, 'Pla de la tarda · 2 quines.');
    assert.equal(world.setup.media.problem, 'unknownRepertoire');

    // The cloud can't be reached: the copy here stands, the row says so, and the step isn't failed.
    fs.rmSync(path.join(laptop, 'plan-answer.json'));
    await cmd({ type: 'cmd', id: 'r2', cmd: { cmd: 'recheck' } } as never);
    await until(() => runs().length === 2 && idle());
    const kept = row('plan');
    assert.equal(kept.state, 'done');
    assert.equal(kept.detail, "Pla de la tarda · 2 quines. No s'ha pogut actualitzar (the cloud's plan: TypeError: fetch failed): es fa servir la còpia d'aquest portàtil.");
    assert.equal(JSON.parse(fs.readFileSync(path.join(LINK_DIR, 'cloud-plan.json'), 'utf8')).plan.title, 'Pla de la tarda');

    // «Prepara aquest portàtil»: the plan first, though it counts as done; then the media its repertoire needs, in the
    // same go (the fake pull fetches nothing, so the media row then says it's still missing).
    fs.writeFileSync(path.join(laptop, 'plan-answer.json'), storedPlan(3, 'Pla del vespre', 'default'));
    await cmd({ type: 'cmd', id: 'r3', cmd: { cmd: 'prepare' } } as never);
    await until(() => runs().length === 4 && idle());
    assert.deepEqual(runs().slice(0, 3), ['plan', 'plan', 'plan']);
    assert.match(runs()[3]!, /^pull --repertoire \S*default\S* --json-progress$/);
    assert.equal(row('plan').detail, 'Pla del vespre · 2 quines.');
    assert.equal(world.setupFailure?.step, 'media');
  } finally {
    await sup.shutdown('replaced');
    s.done();
    fs.rmSync(LINK_DIR, { recursive: true, force: true });
  }
});
