// The production path for phones, locally: the Worker in wrangler dev (with its own static build, never touching
// apps/cloud/dist) and the laptop's cloud link between the relay and it (a phone on /feed: phone.ts).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startDevServer, type DevServer } from '../../../apps/cloud/loadtest/dev-server.ts';
import { CloudLink } from '../../../apps/cloud/laptop/link.ts';
import { REPO } from './relay.ts';

export interface Cloud {
  server: DevServer;
  link: CloudLink;
  stop: () => Promise<void>;
}

/** Assemble the Worker's static files from the show's fresh build (the player at the root), into a scratch folder,
 * with the cards of the relay's repertoire (`default`, support/relay.ts). */
export function assembleAssets(): string {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'quina-e2e-assets-'));
  execFileSync(process.execPath, ['scripts/assets.ts', '--repertoire', 'default', '--ui', path.join(REPO, 'apps/show/dist'), '--out', out], { cwd: path.join(REPO, 'apps/cloud'), stdio: 'ignore' });
  return out;
}

export async function startCloud(relayWs: string, linkDir: string, log: (line: string) => void = () => {}): Promise<Cloud> {
  const assets = assembleAssets();
  const server = await startDevServer({ assets });
  const link = new CloudLink({ relayUrl: relayWs, cloudUrl: `${server.ws}/ws/show`, cloudHeaders: {}, dataDir: linkDir, clientId: 'e2e-laptop', log });
  link.start();
  for (let i = 0; i < 150 && link.status().cloud !== 'online'; i++) await new Promise((r) => setTimeout(r, 100));
  if (link.status().cloud !== 'online') throw new Error('the cloud link did not connect to wrangler dev');
  return {
    server,
    link,
    stop: async () => {
      link.stop();
      await server.stop();
      fs.rmSync(assets, { recursive: true, force: true });
    },
  };
}
