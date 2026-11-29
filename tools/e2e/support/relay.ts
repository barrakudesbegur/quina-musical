// A relay of its own for the test: on a free port, serving the build, with a scratch cloud link folder so the
// laptop's real Game plan and journal copy are never touched. It serves last year's repertoire, `default`, named
// (the relay's own default is the night's): the e2e plays its prepared songs and its printed cards.
// QUINA_E2E_ENGINE=node runs the show process instead (apps/show/night/main.ts, D348): the relay with the engine in it,
// started as the Chrome show page would be (fresh, auto-advance off, muted, the shortest Pace, the spec's Queue), on
// no output device, with a scratch home for its files. The spec then opens no show page; the projector is
// /projector/?screen=1.
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { DATA } from '../../../apps/show/relay/repertoire.ts';

export const REPO = path.resolve(import.meta.dirname, '../../..');
export const SHOW = path.join(REPO, 'apps', 'show');

/** The default repertoire is prepared on this machine (its analysis and decoded audio exist, in the repo's data/ or
 * QUINA_ROOT's, where the relay reads them). */
export function hasPreparedRepertoire(): boolean {
  return fs.existsSync(path.join(DATA, 'out', 'analysis', 'index.json')) && fs.existsSync(path.join(DATA, 'cache'));
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo;
      server.close(() => resolve(port));
    });
    server.on('error', reject);
  });
}

/** Which engine plays the test's show: the Chrome show page (the spec opens it), or the show process's own. */
export type Engine = 'chrome' | 'node';
export const ENGINE: Engine = process.env.QUINA_E2E_ENGINE === 'node' ? 'node' : 'chrome';

/** How the show process starts the show (the Chrome page's URL parameters, for the node engine). */
export interface ShowStart {
  /** A fixed Queue (the page's `queue=`). */
  queue?: readonly number[];
}

export interface Relay {
  engine: Engine;
  url: string;
  ws: string;
  /** Its scratch cloud link folder (QUINA_LINK_DIR): the test's cloud link writes there too. */
  linkDir: string;
  /** Its output, and how it ended if it did (a failure's report says whether the relay itself went away). */
  log: () => string;
  stop: () => Promise<void>;
}

export async function startRelay(show: ShowStart = {}): Promise<Relay> {
  const port = await freePort();
  const linkDir = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-e2e-link-'));
  const home = ENGINE === 'node' ? fs.mkdtempSync(path.join(os.tmpdir(), 'quina-e2e-home-')) : null;
  const argv = ENGINE === 'node'
    ? ['night/main.ts', '--port', String(port), '--repertoire', 'default', '--home', home as string, '--fresh', '--auto', '0', '--mute', '--pace', '8', '--sink', 'none',
      ...(show.queue?.length ? ['--queue', show.queue.join(',')] : [])]
    : ['relay/server.ts', '--dist', '--port', String(port), '--repertoire', 'default'];
  const child: ChildProcess = spawn(process.execPath, argv, {
    cwd: SHOW,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, QUINA_LINK_DIR: linkDir },
  });
  let output = '';
  child.stdout?.on('data', (d) => (output += d));
  child.stderr?.on('data', (d) => (output += d));
  child.on('exit', (code, signal) => (output += `\n[the relay process exited: code ${code}, signal ${signal}, at ${new Date().toISOString()}]\n`));
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${url}/api/repertoire`)).ok) {
        return {
          engine: ENGINE,
          url,
          ws: `ws://127.0.0.1:${port}/ws`,
          linkDir,
          log: () => output,
          stop: async () => {
            if (child.exitCode === null) {
              // SIGTERM, then SIGKILL if the relay is still waiting on a client (a page left open after a failure).
              const killer = setTimeout(() => child.kill('SIGKILL'), 5000);
              const exited = new Promise((resolve) => child.once('exit', resolve));
              child.kill();
              await exited;
              clearTimeout(killer);
            }
            fs.rmSync(linkDir, { recursive: true, force: true });
            if (home) fs.rmSync(home, { recursive: true, force: true });
          },
        };
      }
    } catch {
      // not up yet
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  child.kill();
  if (home) fs.rmSync(home, { recursive: true, force: true });
  throw new Error(`the relay did not start:\n${output}`);
}
