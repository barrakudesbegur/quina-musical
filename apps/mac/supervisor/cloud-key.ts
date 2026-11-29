// The laptop's cloud credentials (D382): the key the organizers' sign-in gave the app (in the Keychain; the supervisor
// gets it as `cloudKey` after every hello and keeps it in memory only), else a developer's `.env.link` (the code's
// apps/cloud/.env.link, then <root>/.env.link: setup/steps.ts envLinkFile). Nothing else: one key wins, never a mix.
// The children that talk to the cloud (the link, the media pull, the plan) get them in their env, never from a file.
import fs from 'node:fs';
import path from 'node:path';
import type { AppCloudKey } from '@quina/protocol';
import type { SetupFacts } from './world.ts';

/** The cloud the person's app signs in at. A verify build names another (`--cloud`, a local wrangler dev). */
export const CLOUD_ORIGIN = 'https://quina.barrakudesbegur.org';

/** The Worker's sign-in route (apps/cloud/src/laptop-key.ts); the app adds `?state=…`. */
export const signInUrl = (origin: string): string => `${origin}/api/laptop/key`;

/** Why an origin can't be the cloud (`--cloud`): https, or http on this machine only (wrangler dev). Null when fine. */
export function cloudOriginProblem(origin: string): string | null {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return `${origin} is not a URL`;
  }
  if (url.origin !== origin) return `${origin} is not an origin (as ${url.origin}: no path, no trailing slash)`;
  if (url.protocol === 'https:') return null;
  if (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return null;
  return `${origin}: https, or http on localhost only`;
}

/** The key the app sent, checked: four non-empty strings and a cloud origin the supervisor would talk to; else null. */
export function readCloudKey(key: AppCloudKey | null): AppCloudKey | null {
  if (!key) return null;
  const { id, secret, cloud, by } = key;
  if (![id, secret, cloud, by].every((v) => typeof v === 'string' && v.trim() !== '' && v.length <= 4096)) return null;
  if (cloudOriginProblem(cloud)) return null;
  return { id, secret, cloud, by };
}

/** What /api/ping last said of the key: `refused` (401, 403, or a redirect to the login: Access no longer lets it in),
 * `ok`, or not known yet (no answer: offline, the cloud down, still asking). Only `refused` unlinks. */
export type KeyAnswer = 'ok' | 'refused' | 'unknown';

export function keyAnswer(status: number): KeyAnswer {
  if (status === 200) return 'ok';
  if (status === 401 || status === 403 || (status >= 300 && status < 400)) return 'refused';
  return 'unknown';
}

/** A developer's `.env.link`: the cloud's address and the laptop's service token, all three keys (tools/laptop/setup.ts
 * step 4). */
export function readEnvLink(file: string): { ok: true; cloudUrl: string; id: string; secret: string } | { ok: false; problem: 'missing' | 'incomplete' } {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return { ok: false, problem: 'missing' };
  }
  const env = Object.fromEntries(text.split('\n').filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]));
  const cloudUrl = env.QUINA_CLOUD_URL;
  const id = env.CF_ACCESS_CLIENT_ID;
  const secret = env.CF_ACCESS_CLIENT_SECRET;
  if (!cloudUrl || !id || !secret || !/^wss?:\/\//.test(cloudUrl)) return { ok: false, problem: 'incomplete' };
  return { ok: true, cloudUrl, id, secret };
}

/** The cloud's https origin from the link's WebSocket address (as the preflight derives it). */
export const cloudOrigin = (wsUrl: string): string => new URL(wsUrl.replace(/^ws/, 'http')).origin;

/**
 * Where a developer's `.env.link` is: the code's apps/cloud/.env.link, as the CLIs read it, else the data root's
 * `<root>/.env.link` (put there by hand; the app's own code is never written to). Without QUINA_ROOT the data root is
 * the code, so it is the code's.
 */
export function envLinkFile(repo: string, root: string): string {
  const inCode = path.join(repo, 'apps', 'cloud', '.env.link');
  return root === repo || fs.existsSync(inCode) ? inCode : path.join(root, '.env.link');
}

/** The credentials in use: the key, else `.env.link`, else none. */
export type Credentials =
  | { source: 'key'; origin: string; id: string; secret: string; by: string }
  | { source: 'file'; origin: string; id: string; secret: string; showUrl: string }
  | { source: null; problem: 'missing' | 'incomplete' };

export function credentials(key: AppCloudKey | null, envLinkFile: string): Credentials {
  if (key) return { source: 'key', origin: key.cloud, id: key.id, secret: key.secret, by: key.by };
  const env = readEnvLink(envLinkFile);
  if (!env.ok) return { source: null, problem: env.problem };
  return { source: 'file', origin: cloudOrigin(env.cloudUrl), id: env.id, secret: env.secret, showUrl: env.cloudUrl };
}

/** The link's WebSocket address for a cloud origin (as `.env.link`'s QUINA_CLOUD_URL). */
export const showUrlOf = (origin: string): string => `${origin.replace(/^http/, 'ws')}/ws/show`;

/** The Access headers for the supervisor's own requests (/api/ping, /api/stats, the preflight). */
export function accessHeaders(c: Credentials): Record<string, string> {
  return c.source ? { 'CF-Access-Client-Id': c.id, 'CF-Access-Client-Secret': c.secret } : {};
}

/** What the children that talk to the cloud get in their env, in place of reading `.env.link` (which they would only
 * read for variables not already set). */
export function cloudVars(c: Credentials): Record<string, string> {
  if (!c.source) return {};
  return { QUINA_CLOUD_URL: c.source === 'key' ? showUrlOf(c.origin) : c.showUrl, CF_ACCESS_CLIENT_ID: c.id, CF_ACCESS_CLIENT_SECRET: c.secret };
}

/** Asks /api/ping with the key, without following a redirect (Access sends a refused token to the login page). */
export async function pingKey(c: { origin: string; id: string; secret: string }, timeoutMs = 5000): Promise<KeyAnswer> {
  try {
    const res = await fetch(`${c.origin}/api/ping`, {
      headers: { 'CF-Access-Client-Id': c.id, 'CF-Access-Client-Secret': c.secret },
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    await res.body?.cancel();
    return keyAnswer(res.status);
  } catch {
    return 'unknown';
  }
}

/** «Vincula amb el núvol»'s step (S1): linked by the key (unless /api/ping refused it), else by `.env.link`. */
export function cloudKeyFact(c: Credentials, answer: KeyAnswer): SetupFacts['cloudKey'] {
  if (!c.source) return { step: 'cloudKey', done: false, source: null, cloudHost: null, by: null, problem: c.problem };
  const cloudHost = new URL(c.origin).host;
  if (c.source === 'file') return { step: 'cloudKey', done: true, source: 'file', cloudHost, by: null, problem: null };
  const refused = answer === 'refused';
  return { step: 'cloudKey', done: !refused, source: 'key', cloudHost, by: c.by, problem: refused ? 'refused' : null };
}
