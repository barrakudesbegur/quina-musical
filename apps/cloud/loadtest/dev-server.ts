// Start the Worker locally with `wrangler dev` (workerd, the real wrangler.jsonc) on a free port, with its own
// throwaway state (quina-ordering's local D1 migrated, as the deploy does) and the dev Access bypass. Used by the
// end-to-end tests and the load test.
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import { createRequire } from 'node:module';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

export interface DevServer {
  port: number;
  http: string;
  ws: string;
  /** What wrangler dev printed so far (warnings and errors, the Worker's uncaught exceptions among them). */
  output(): string;
  stop(): Promise<void>;
}

export interface DevServerOptions {
  port?: number;
  persistTo?: string;
  media?: boolean;
  assets?: string;
  vars?: Record<string, string>;
  configPath?: string;
}

export async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => (address && typeof address === 'object' ? resolve(address.port) : reject(new Error('no port'))));
    });
  });
}

/**
 * Start `wrangler dev`; resolves once /api/health answers. `port` lets a test start it on a port chosen earlier.
 * `media` keeps the R2 binding (a local bucket) for the media sync; without it the Worker runs as a cloud with no
 * bucket. `assets` serves another static folder than dist/. `vars` are more bindings (test-only secrets among them),
 * as `--var` passes them, so a test never depends on a .dev.vars file. `configPath` runs another wrangler config than
 * wrangler.jsonc's (the load test's, loadtest/cloud.ts): its own file, never removed here.
 */
export async function startDevServer(options: DevServerOptions = {}): Promise<DevServer> {
  // Between a free port being found and wrangler taking it, another of the servers starting at once can have it (it
  // stopped a release on 25 Dec 2026): then it starts again on others.
  for (let left = 3; ; left--) {
    try {
      return await start(options);
    } catch (error) {
      if (left <= 1 || options.port != null || !/Address already in use/i.test(String(error))) throw error;
    }
  }
}

async function start({ port, persistTo, media = false, assets, vars = {}, configPath }: DevServerOptions): Promise<DevServer> {
  const chosen = port ?? (await freePort());
  const inspector = await freePort(); // its own debugger port, so several dev servers can run at once (parallel tests)
  const state = persistTo ?? fs.mkdtempSync(path.join(os.tmpdir(), 'quina-cloud-'));
  /** A throwaway state folder is this server's own: removed when it stops (a caller's persistTo is kept). */
  const removeState = () => {
    if (!persistTo) fs.rmSync(state, { recursive: true, force: true });
  };
  // Wrangler's own entry point, wherever npm put it (the workspace hoists it to the repo's node_modules).
  const wrangler = path.join(path.dirname(createRequire(import.meta.url).resolve('wrangler/package.json')), 'bin', 'wrangler.js');
  const config: string[] = [];
  /** `--config <copy>` when this server runs a copy of wrangler.jsonc: the D1 migrations read the same one. */
  const configFile: string[] = [];
  /** Config copies written for this server, removed when it stops. */
  const copies: string[] = [];
  if (configPath) {
    configFile.push('--config', configPath);
    config.push(...configFile);
  } else if (!media) {
    // A copy of wrangler.jsonc beside it (its paths stay right) without the R2 binding: most tests run without
    // the bucket, as a cloud that has none (the sync answers 503).
    // One per dev server: tests start several at once.
    const file = path.join(ROOT, `wrangler.no-media-test.${chosen}.jsonc`);
    const source = fs.readFileSync(path.join(ROOT, 'wrangler.jsonc'), 'utf8');
    const text = source.replace(/\n  "r2_buckets": [^\n]*\n/, '\n');
    if (text === source) throw new Error('wrangler.jsonc has no r2_buckets line to switch off');
    fs.writeFileSync(file, text);
    copies.push(file);
    configFile.push('--config', file);
    config.push(...configFile);
  }
  // Another static folder than dist/ (tools/e2e assembles its own build, so a deploy's dist/ is never touched).
  if (assets) config.push('--assets', assets);
  const wranglerEnv = { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' };
  // quina-ordering's tables in the local D1 (the order pushes, and the phones' /ordering.json the GameRoom mirrors):
  // without them /ordering.json answers 503 and the GameRoom retries its mirror on the alarm. Applying twice is harmless.
  try {
    execFileSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'ORDERING_DB', '--local', ...configFile, '--persist-to', state], { cwd: ROOT, stdio: 'pipe', env: wranglerEnv });
  } catch (error) {
    for (const at of copies) fs.rmSync(at, { force: true });
    removeState();
    throw error;
  }
  const child: ChildProcess = spawn(
    process.execPath,
    [wrangler, 'dev', ...config, '--port', String(chosen), '--inspector-port', String(inspector), '--ip', '127.0.0.1', '--persist-to', state, ...Object.entries({ ACCESS_DEV: 'true', ORDERING_DEV_HOSTS: 'true', ...vars }).flatMap(([name, value]) => ['--var', `${name}:${value}`]), '--log-level', 'warn', '--show-interactive-dev-session=false'],
    { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: wranglerEnv },
  );
  let output = '';
  child.stdout?.on('data', (d) => (output += d));
  child.stderr?.on('data', (d) => (output += d));
  const http = `http://127.0.0.1:${chosen}`;
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      for (const at of copies) fs.rmSync(at, { force: true });
      removeState();
      throw new Error(`wrangler dev exited (${child.exitCode}):\n${output}`);
    }
    try {
      // Never held up by whatever else may be on that port.
      const response = await fetch(`${http}/api/health`, { signal: AbortSignal.timeout(3000) });
      if (response.ok) break;
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (Date.now() >= deadline) {
    child.kill('SIGTERM');
    child.once('exit', removeState);
    throw new Error(`wrangler dev did not start:\n${output}`);
  }
  return {
    port: chosen,
    http,
    ws: `ws://127.0.0.1:${chosen}`,
    output: () => output,
    stop: () =>
      new Promise((resolve) => {
        const done = () => {
          for (const at of copies) fs.rmSync(at, { force: true });
          removeState();
          resolve();
        };
        // Already gone: exited, or ended by a signal (a crash; its exitCode is null and its 'exit' has passed).
        if (child.exitCode !== null || child.signalCode !== null) return done();
        child.once('exit', done);
        child.kill('SIGTERM');
        setTimeout(() => child.kill('SIGKILL'), 5000).unref();
      }),
  };
}
