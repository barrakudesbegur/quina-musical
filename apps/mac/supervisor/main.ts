// The Mac app's supervisor (D360, plan §1.4): one long-lived Node process the Swift app starts detached; it survives
// an app crash (the app reattaches through the socket) and only one runs per home (the lock). The show process it
// starts outlives it (D374): a supervisor that exits for any reason but «Sortir» (which stops the show first) leaves the
// show playing, and the next one reattaches to it (<home>/show.pid, <home>/show.sock).
//   node apps/mac/supervisor/main.ts [--home <dir>] [--port <relay port>] [--cloud <origin>]
// --cloud: where «Vincula amb el núvol» signs in (a verify run's local wrangler dev); the person's app never names it.
// The home is ~/Library/Application Support/Quina unless named (it also holds the Chrome profiles: verify runs and
// tests always name their own). Its socket is <home>/supervisor.sock; its logs, <home>/logs/.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cloudOriginProblem } from './cloud-key.ts';
import { takeLock } from './lock.ts';
import { startAppServer } from './server.ts';
import { Supervisor } from './supervisor.ts';

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const home = path.resolve(flag('--home') ?? path.join(os.homedir(), 'Library', 'Application Support', 'Quina'));
const portText = flag('--port');
const port = portText === undefined ? undefined : Number(portText);
if (port !== undefined && !(Number.isInteger(port) && port >= 1024 && port <= 65535)) {
  console.error(`supervisor: --port must be a port number (1024–65535), not ${portText}`);
  process.exit(2);
}
const cloud = flag('--cloud');
const cloudProblem = cloud === undefined ? null : cloudOriginProblem(cloud);
if (cloudProblem) {
  console.error(`supervisor: --cloud: ${cloudProblem}`);
  process.exit(2);
}

fs.mkdirSync(home, { recursive: true, mode: 0o700 });
const lock = takeLock(home);
if (!lock.ok) {
  console.error(`supervisor: another supervisor (pid ${lock.pid}) runs for ${home}`);
  process.exit(3);
}
const releaseLock = lock.release;
// The socket is named relative to the home: a Unix socket's path is limited to 103 bytes, and a scratch home can be longer.
process.chdir(home);

const log = (line: string) => console.log(`${new Date().toISOString()} ${line}`);
let exiting = false;
const supervisor = new Supervisor({
  home,
  port,
  cloud,
  log,
  onExit: (reason) => void exit(reason),
});

async function exit(reason: 'quit' | 'idle'): Promise<void> {
  if (exiting) return;
  exiting = true;
  log(`exiting (${reason})`);
  await supervisor.shutdown(reason);
  releaseLock();
  process.exit(0);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => void exit('quit'));
process.on('exit', releaseLock);

await supervisor.start((handlers) => startAppServer({ path: 'supervisor.sock', log, ...handlers }));
