// The Game plan's images (Admin's uploads: /media/<key>.png|.jpg, and each one's JPEG XL when there is one),
// copied into the link folder's media/ so the relay can serve them to the projector with no internet. Each file
// once: they are immutable. Used by the link (on every cloud.plan, and again every minute while one is missing) and by
// `npm run media -- plan` (a laptop's setup, the Mac app's «Baixa el pla de la nit», which fetches the plan without
// connecting as the show laptop). The preflight's «Logos i imatges» (planMediaGaps) checks they're all here.
//
// The screens ask for each image's .jxl first (packages/ui/data/media.ts imageSources), and the cloud answers a .jxl
// it hasn't got with the fallback's bytes. Such an answer leaves `<key>.no-jxl` (empty) beside the fallback: the cloud
// had no JPEG XL of it when asked, so the image is whole here without one (the relay answers the .jxl with the
// fallback too), and the link doesn't ask for it again. `npm run media -- plan` asks again (`recheckJxl`), for a JPEG
// XL uploaded since.
import fs from 'node:fs';
import path from 'node:path';
import { LINK } from '../src/config.ts';

export interface PlanMediaOptions {
  /** The cloud's https origin. */
  base: string;
  headers: Record<string, string>;
  /** The link folder (data/link/); the images go in its media/. */
  dataDir: string;
  log: (line: string) => void;
  /** Ask the cloud for a .jxl it said it hadn't got (a `.no-jxl` marker here) again. */
  recheckJxl?: boolean;
}

/** The fallback paths (`/media/<key>.png|.jpg|.webp`) a plan uses, wherever they are in it. */
export function planMediaPaths(plan: unknown): string[] {
  return [...new Set(JSON.stringify(plan ?? null).match(/\/media\/[0-9a-f]{32}\.(?:png|jpg|webp)/g) ?? [])];
}

const keyOf = (fallback: string): string => fallback.slice('/media/'.length, '/media/'.length + 32);

/** The marker a .jxl answered with the fallback leaves beside it: the cloud had no JPEG XL of that image. */
export const noJxlName = (key: string): string => `${key}.no-jxl`;

/** What the plan's images lack here: fallbacks not here (`missing`), and the images whose .jxl is neither here nor
 * known to be absent from the cloud (`jxl`, as /media/<key>.jxl). `has(name)`: whether media/<name> exists. */
export function planMediaGaps(paths: readonly string[], has: (name: string) => boolean): { missing: string[]; jxl: string[] } {
  const missing: string[] = [];
  const jxl: string[] = [];
  for (const fallback of paths) {
    const key = keyOf(fallback);
    if (!has(path.basename(fallback))) missing.push(fallback);
    if (!has(`${key}.jxl`) && !has(noJxlName(key))) jxl.push(`/media/${key}.jxl`);
  }
  return { missing, jxl };
}

/** The link folder's media/ as planMediaGaps reads it. */
export const mediaDirHas = (dataDir: string) => (name: string): boolean => fs.existsSync(path.join(dataDir, 'media', name));

/**
 * Fetch the images the plan uses that aren't here yet. Answers how many files were fetched, and how many requests
 * failed (no answer, or an HTTP error): those are still missing, and the next call tries them again.
 */
export async function fetchPlanMedia(plan: unknown, o: PlanMediaOptions): Promise<{ fetched: number; failed: number }> {
  const dir = path.join(o.dataDir, 'media');
  let fetched = 0;
  let failed = 0;
  const write = (file: string, bytes: Buffer) => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${file}.tmp`, bytes);
    fs.renameSync(`${file}.tmp`, file);
  };
  for (const fallback of planMediaPaths(plan)) {
    const key = keyOf(fallback);
    const marker = path.join(dir, noJxlName(key));
    for (const [url, name, type] of [[fallback, path.basename(fallback), null], [`/media/${key}.jxl`, `${key}.jxl`, 'image/jxl']] as const) {
      const file = path.join(dir, name);
      if (fs.existsSync(file) || (type && !o.recheckJxl && fs.existsSync(marker))) continue;
      try {
        const res = await fetch(`${o.base}${url}`, { headers: o.headers, signal: AbortSignal.timeout(LINK.mediaFetchTimeoutMs) });
        if (!res.ok) {
          await res.body?.cancel().catch(() => {});
          failed += 1;
          o.log(`cloud: could not fetch ${url}: HTTP ${res.status}`);
          continue;
        }
        // A .jxl with none uploaded yet answers with the fallback: keep only a real JPEG XL, and say there's none.
        if (type && !(res.headers.get('content-type') ?? '').startsWith(type)) {
          await res.body?.cancel().catch(() => {});
          write(marker, Buffer.alloc(0));
          continue;
        }
        write(file, Buffer.from(await res.arrayBuffer()));
        if (type) fs.rmSync(marker, { force: true });
        fetched += 1;
      } catch (error) {
        failed += 1;
        o.log(`cloud: could not fetch ${url}: ${String(error)}`);
      }
    }
  }
  if (fetched > 0) o.log(`cloud: ${fetched} image(s) of the Game plan kept in ${dir}`);
  return { fetched, failed };
}
