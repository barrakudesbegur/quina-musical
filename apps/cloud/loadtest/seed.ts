// The load test's GameRoom gets what the night's has: the edition's plan (data/editions/2026.plan.json: 12 rounds, 92
// sponsors) under the load test's own edition, and every sponsor's logo at its real size (the plan's images as the Mac
// app keeps them, read only). A logo missing there is stood in for by another one with a byte more, so the plan always
// names as many distinct images as the night's.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { GamePlan } from '@quina/protocol';
import { LOADTEST } from './target.ts';

const REPO = path.resolve(import.meta.dirname, '../../..');
export const PLAN_FILE = path.join(REPO, 'data/editions/2026.plan.json');
/** Where the Mac app keeps the plan's images. */
export const LOGOS_DIR = path.join(os.homedir(), 'Library/Application Support/Quina/data/link/media');

interface Logo {
  png: Buffer;
  jxl: Buffer;
}

function readLogos(paths: readonly string[], dir: string): Logo[] {
  const read = (file: string): Logo | null => {
    const base = path.join(dir, path.basename(file, path.extname(file)));
    return fs.existsSync(`${base}.png`) && fs.existsSync(`${base}.jxl`) ? { png: fs.readFileSync(`${base}.png`), jxl: fs.readFileSync(`${base}.jxl`) } : null;
  };
  const own = paths.map(read);
  const known = own.filter((l) => l !== null);
  if (known.length === 0) throw new Error(`no sponsor logos in ${dir}: name a folder with the plan's images (--logos)`);
  return own.map((logo, i) => {
    if (logo) return logo;
    const like = known[i % known.length] as Logo;
    const more = Buffer.from([0, i]); // past the image's end: the same picture under another content hash
    return { png: Buffer.concat([like.png, more]), jxl: Buffer.concat([like.jxl, more]) };
  });
}

async function call(origin: string, at: string, init: RequestInit, headers: Record<string, string>): Promise<Record<string, unknown>> {
  const response = await fetch(`${origin}${at}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> | undefined) } });
  const text = await response.text();
  if (!response.ok) throw new Error(`${init.method ?? 'GET'} ${at}: ${String(response.status)} ${text.slice(0, 300)}`);
  return JSON.parse(text) as Record<string, unknown>;
}

/** Uploads the logos and saves the plan. Run again on the same room it stores nothing twice. */
export async function seed(origin: string, headers: Record<string, string>, logosDir = LOGOS_DIR): Promise<{ rounds: number; logos: number; logoBytes: number }> {
  const plan = JSON.parse(fs.readFileSync(PLAN_FILE, 'utf8')) as GamePlan;
  const sponsors = plan.sponsors.filter((s) => s.logo);
  const logos = readLogos(sponsors.map((s) => s.logo as string), logosDir);
  const paths = new Map<string, string>();
  let logoBytes = 0;
  for (const [i, sponsor] of sponsors.entries()) {
    const { png, jxl } = logos[i] as Logo;
    const saved = await call(origin, '/api/media', { method: 'POST', body: new Uint8Array(png), headers: { 'content-type': 'image/png' } }, headers);
    await call(origin, `/api/media/${String(saved.key)}.jxl`, { method: 'PUT', body: new Uint8Array(jxl), headers: { 'content-type': 'image/jxl' } }, headers);
    paths.set(sponsor.id, String(saved.path));
    logoBytes += jxl.length;
  }
  const mine = { ...plan, edition: LOADTEST.edition, sponsors: plan.sponsors.map((s) => ({ ...s, logo: paths.get(s.id) ?? null })) };
  const { savedAtMs } = await call(origin, '/api/plan', {}, headers);
  await call(origin, '/api/plan', { method: 'PUT', body: JSON.stringify(mine), headers: { 'content-type': 'application/json', 'x-quina-plan-base': savedAtMs === null ? 'none' : String(savedAtMs) } }, headers);
  return { rounds: plan.rounds.length, logos: logos.length, logoBytes };
}
