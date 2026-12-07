// Carry the live version's build files into this deploy (scripts/assets.ts runs it last, right before `wrangler deploy`):
//   node scripts/carry-live.ts [--dry-run] [--live https://…] [--dist dist]      (on its own: to see what a deploy would carry)
//   npm run assets -- [--no-carry] [--live https://…]                              (inside the deploy)
// The live origin: --live, else QUINA_LIVE_ORIGIN, else production (LIVE_ORIGIN).
//
// A page from the version being replaced keeps loading its own hashed files after the deploy: phones that opened it
// before (or got it from the service worker), and right after a deploy Cloudflare's edge, which answered /26/1 with
// the old page for a while on 3 Dec (version ec1c5af1: the old page's /assets/player-B-FZgBzW.js was gone, the phone
// stayed blank). So the new version also serves the files the live one references now: its pages' (the player at /,
// the projector, the player's service worker's list; the console's and Admin's when Access lets them through, which it
// doesn't without a login), every script's and stylesheet's imports and url()s, transitively, and the live build's own
// list of its files (/build-files.json, which this deploy writes for the next one). One generation only: what is live
// now, never the files it carried itself.
//
// Never overwrites a file of this build (same hashed name, same bytes). When the live site answers but a file it
// references can't be fetched, the deploy stops (better no deploy than one that breaks the old pages); when the site
// can't be reached at all, a warning and nothing carried.
import fs from 'node:fs';
import path from 'node:path';
import { ASSETS_PREFIX, crawlLive, type FetchLike } from './live-assets.ts';

/** Production: the printed QR codes' name (D337). */
export const LIVE_ORIGIN = 'https://quina.barrakudesbegur.org';
export const LIVE_ORIGIN_ENV = 'QUINA_LIVE_ORIGIN';

/** The live pages whose files a deploy carries. /console/ and /admin/ are behind Access: /build-files.json lists theirs. */
export const CARRY_PAGES = ['/', '/26/1', '/projector/', '/console/', '/admin/', '/player-sw.js'] as const;

/** Workers Static Assets: files per Worker version on the Free plan (Paid: 100,000), and one file's size. */
export const ASSET_LIMITS = Object.freeze({ files: 20_000, fileBytes: 25 * 1024 * 1024 });

export interface CarryOptions {
  dist: string;
  origin?: string;
  dryRun?: boolean;
  timeoutMs?: number;
  fetchImpl?: FetchLike;
  log?: (line: string) => void;
}

export interface CarryResult {
  /** Not carried: the live site couldn't be reached (the reason). */
  skipped: string | null;
  /** Files carried (or that would be, in a dry run), as /assets/ paths. */
  carried: string[];
  /** Live files this build already has. */
  shared: number;
  /** Live pages not read (Access, errors). */
  notes: string[];
}

export class CarryError extends Error {}

/** Carry the live version's build files into dist/assets/. Throws CarryError when the live site answers but a file fails. */
export async function carryLive(options: CarryOptions): Promise<CarryResult> {
  const origin = options.origin ?? LIVE_ORIGIN;
  const log = options.log ?? ((line: string) => console.log(line));
  const crawl = await crawlLive({ origin, pages: CARRY_PAGES, plain: true, buildFiles: true, timeoutMs: options.timeoutMs ?? 15_000, ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}) });
  const notes = [...new Set(crawl.pages.filter((p) => p.skipped).map((p) => `${new URL(p.url).pathname} ${p.skipped}`))];
  if (crawl.unreachable) return { skipped: `the live site ${origin} didn't answer (${crawl.unreachable})`, carried: [], shared: 0, notes };
  // A file the live site can't serve but this build has is no loss: this deploy serves it itself. That happens after a
  // deploy rolled back (7 Dec, 8f41eeef → 012c9897): the edge still had the rolled-back version's page, whose files the
  // live version lacks, and the same build deployed again brings them all.
  const failures = crawl.failures.filter((line) => !ownFile(options.dist, line.slice(0, line.indexOf(' '))));
  if (failures.length > 0) {
    throw new CarryError(
      `the live site ${origin} answers, but ${failures.length} of the files its pages reference can't be fetched, so this deploy can't carry them:\n  ${failures.join('\n  ')}\n` +
        `Check the live site (npm run verify-live). To deploy anyway, without the live version's files: --no-carry.`,
    );
  }
  const carried: string[] = [];
  let shared = 0;
  for (const file of [...crawl.files.values()].sort((a, b) => a.path.localeCompare(b.path))) {
    const target = path.join(options.dist, file.path);
    if (!target.startsWith(path.join(options.dist, ASSETS_PREFIX))) continue; // never outside dist/assets/
    if (fs.existsSync(target)) {
      shared += 1; // this build's own: never overwritten
      continue;
    }
    if (file.bytes.byteLength > ASSET_LIMITS.fileBytes) throw new CarryError(`${file.path} is ${file.bytes.byteLength} bytes, past Workers Static Assets' ${ASSET_LIMITS.fileBytes} per file`);
    carried.push(file.path);
    if (!options.dryRun) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, file.bytes, { flag: 'wx' });
    }
  }
  const live = crawl.pages.find((p) => !p.skipped && new URL(p.url).pathname === '/');
  const entry = live?.references.find((r) => /\/player-[^/]+\.js$/.test(r));
  log(
    `${options.dryRun ? 'would carry' : 'carried'} ${carried.length} files from the live version (${origin}${entry ? `, player ${entry}` : ''}): ` +
      `${crawl.files.size} referenced, ${shared} already in this build${crawl.buildFiles ? `, its /build-files.json listed ${crawl.buildFiles.length}` : ', no /build-files.json yet'}`,
  );
  return { skipped: null, carried, shared, notes };
}

/** A build file (an /assets/ path) this build has in `dist`. */
function ownFile(dist: string, file: string): boolean {
  return file.startsWith(ASSETS_PREFIX) && !file.includes('..') && fs.existsSync(path.join(dist, file));
}

/** Every file in a folder, and the biggest. */
export function countFiles(dir: string): { files: number; biggest: { path: string; bytes: number } | null } {
  let files = 0;
  let biggest: { path: string; bytes: number } | null = null;
  if (!fs.existsSync(dir)) return { files, biggest };
  for (const entry of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    files += 1;
    const full = path.join(entry.parentPath, entry.name);
    const bytes = fs.statSync(full).size;
    if (!biggest || bytes > biggest.bytes) biggest = { path: path.relative(dir, full), bytes };
  }
  return { files, biggest };
}

// ---- on its own: node scripts/carry-live.ts [--dry-run] [--live URL] [--dist dist] ------------------------------------
if (import.meta.main) {
  const args = process.argv.slice(2);
  const flag = (name: string): string | undefined => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const dist = path.resolve(import.meta.dirname, '..', flag('--dist') ?? 'dist');
  const dryRun = args.includes('--dry-run');
  try {
    const result = await carryLive({ dist, origin: flag('--live') ?? process.env[LIVE_ORIGIN_ENV] ?? LIVE_ORIGIN, dryRun });
    if (result.skipped) console.warn(`warning: nothing carried: ${result.skipped}`);
    for (const note of result.notes) console.log(`  not read: ${note}`);
    if (dryRun) for (const file of result.carried) console.log(`  ${file}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
