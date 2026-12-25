// The show laptop on a hotspot, for the console's two addresses (D684): the real show process open to this machine's own
// network, a throwaway certificate for its https name, and the hotspot's DNS, which can go silent as when the phone loses
// its data. The browser finds names through a proxy that asks that DNS, so what it already has open stays open.
import { spawn } from 'node:child_process';
import { X509Certificate, createHash } from 'node:crypto';
import dgram from 'node:dgram';
import fs from 'node:fs';
import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { LAN_DOMAIN, lanNameAddress, secureOrigin } from '@quina/protocol';
import { defaultRouteInterface, lanAddresses } from '../../../apps/show/relay/lan.ts';
import { namesFile, secureDir, tlsFile } from '../../../apps/show/relay/secure.ts';
import { throwawayCa } from '../../../apps/show/tests/support/throwaway-ca.ts';
import { SHOW } from './relay.ts';
import { stopChild } from './teardown.ts';

export const TOKEN = 'THROWAWAYTOKEN1';

export interface Hotspot {
  plain: string;
  secure: string;
  proxy: string;
  /** The certificate's key, for a browser that should trust it (--ignore-certificate-errors-spki-list). */
  spki: string;
  internet(on: boolean): void;
  /** Everything open to the https name breaks. */
  drop(): void;
  log(): string;
  stop(): Promise<void>;
}

/** This machine's address on its network, or null: then there is no hotspot to stand in for. */
export const networkAddress = async (): Promise<string | null> => lanAddresses(os.networkInterfaces(), await defaultRouteInterface()).find((a) => !a.isTunnel)?.address ?? null;

export async function startHotspot(address: string): Promise<Hotspot> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-e2e-hotspot-'));
  const authority = throwawayCa(path.join(root, 'ca'));
  const pem = authority.issue([`*.${LAN_DOMAIN}`]);
  fs.mkdirSync(secureDir(root));
  fs.writeFileSync(tlsFile(secureDir(root)), pem);
  fs.writeFileSync(namesFile(secureDir(root)), JSON.stringify({ addresses: [address] }));

  let internet = true;
  const dns = dgram.createSocket('udp4');
  dns.on('message', (query, from) => {
    if (!internet) return;
    const labels: string[] = [];
    let at = 12;
    for (let size = query[at]!; size; size = query[at]!) {
      labels.push(query.toString('ascii', at + 1, at + 1 + size));
      at += size + 1;
    }
    const found = query.readUInt16BE(at + 1) === 1 ? lanNameAddress(labels.join('.')) : null;
    const answer = Buffer.from(query.subarray(0, at + 5));
    answer.writeUInt16BE(0x8180, 2);
    answer.writeUInt16BE(found ? 1 : 0, 6);
    answer.writeUInt32BE(0, 8);
    dns.send(found ? Buffer.concat([answer, Buffer.from([0xc0, 12, 0, 1, 0, 1, 0, 1, 0x51, 0x80, 0, 4]), Buffer.from(found.split('.').map(Number))]) : answer, from.port, from.address);
  });
  await new Promise<void>((resolve) => dns.bind(0, '127.0.0.1', resolve));

  const named = new Set<net.Socket>();
  const proxy = http.createServer((req, res) => {
    const to = http.request(req.url!, { method: req.method, headers: req.headers }, (answer) => {
      res.writeHead(answer.statusCode!, answer.headers);
      answer.pipe(res);
    });
    to.on('error', () => res.destroy());
    req.pipe(to);
  });
  proxy.on('connect', (req: http.IncomingMessage, socket: net.Socket, head: Buffer) => {
    const [host = '', port] = req.url!.split(':');
    const found = lanNameAddress(host);
    if (found && !internet) return void socket.end('HTTP/1.1 502 no such name\r\n\r\n');
    const to = net.connect(Number(port), found ?? host, () => {
      socket.write('HTTP/1.1 200 OK\r\n\r\n');
      to.write(head);
      socket.pipe(to).pipe(socket);
    });
    if (found) named.add(socket);
    for (const [one, other] of [[socket, to], [to, socket]] as const) one.on('error', () => other.destroy()).on('close', () => (named.delete(socket), other.destroy()));
  });
  await new Promise<void>((resolve) => proxy.listen(0, '127.0.0.1', resolve));

  const probe = net.createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const port = (probe.address() as AddressInfo).port;
  await new Promise((resolve) => probe.close(resolve));
  const env: NodeJS.ProcessEnv = { ...process.env, QUINA_LINK_DIR: path.join(root, 'link'), QUINA_LAN_DNS: `127.0.0.1:${dns.address().port}`, NODE_EXTRA_CA_CERTS: path.join(root, 'ca', 'ca.pem') };
  for (const name of ['QUINA_CLOUD_URL', 'CF_ACCESS_CLIENT_ID', 'CF_ACCESS_CLIENT_SECRET', 'QUINA_RELAY_TOKEN']) delete env[name];
  const show = spawn(process.execPath, ['night/main.ts', '--home', root, '--lan', '--port', String(port), '--repertoire', 'default', '--fresh', '--auto', '0', '--mute', '--sink', 'none', '--token', TOKEN], { cwd: SHOW, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  show.stdout.on('data', (d) => (output += d));
  show.stderr.on('data', (d) => (output += d));
  const hotspot: Hotspot = {
    plain: `http://${address}:${port}`, secure: secureOrigin(address, port), proxy: `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`,
    spki: createHash('sha256').update(new X509Certificate(pem).publicKey.export({ type: 'spki', format: 'der' })).digest('base64'),
    internet: (on) => void (internet = on),
    drop: () => named.forEach((socket) => socket.destroy()),
    log: () => output,
    stop: async () => {
      await stopChild(show);
      dns.close();
      proxy.closeAllConnections();
      hotspot.drop();
      proxy.close();
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
  for (let n = 0; n < 300 && !output.includes('https: offered at'); n++) await new Promise((resolve) => setTimeout(resolve, 100));
  if (output.includes('https: offered at')) return hotspot;
  await hotspot.stop();
  throw new Error(`the show offered no https address:\n${output}`);
}
