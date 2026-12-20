// Build in this checkout, bind only loopback, and keep the preview's writes
// out of the laptop data root even when launched from the primary checkout.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:net';

const root = path.resolve(import.meta.dirname, '../../..');
const state = path.join(root, 'temp', 'preview');
fs.mkdirSync(state, { recursive: true });
if (fs.realpathSync(state) !== state) throw new Error('Preview needs a private temp directory.');
for (const key of ['QUINA_CLOUD_URL', 'CF_ACCESS_CLIENT_ID', 'CF_ACCESS_CLIENT_SECRET', 'QUINA_RELAY_TOKEN', 'QUINA_OUT_DIR']) delete process.env[key];
process.env.QUINA_ROOT = root;
process.env.QUINA_LINK_DIR = state;
process.env.QUINA_REPERTOIRE = '2026';
execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
const { startRelay, relayOptions, relayCli } = await import('../relay/server.ts');
const socket = createServer();
await new Promise<void>((resolve, reject) => {
  socket.once('error', reject);
  socket.listen(0, '127.0.0.1', resolve);
});
const address = socket.address();
if (!address || typeof address === 'string') throw new Error('No preview port');
await new Promise<void>(resolve => socket.close(() => resolve()));
const port = process.env.PORT ?? String(address.port);
if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new Error('Invalid PORT');
await startRelay(relayOptions(relayCli(['--port', port]), { dist: true }));
for (const route of ['/console/?demo=interval', '/console/?demo=openingIntro', '/admin/', '/player/', '/show/']) {
  console.log('http://127.0.0.1:' + port + route);
}
