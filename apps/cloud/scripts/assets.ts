// Assemble the static files the Worker serves (wrangler.jsonc `assets.directory` = dist/), at deploy time:
//   npm run assets -- [--quick] [--repertoire NAME] [--ui ../show/dist] [--out dist]
// A deploy names its repertoire (QUINA_REPERTOIRE=2026 npm run deploy, or --repertoire): the cards and covers on the
// QR domain are never a default's. Only dist/ needs it; a test's own --out (tools/e2e) falls back to the night's
// (relay/repertoire.ts NIGHT_REPERTOIRE).
// It copies static/ (committed: the kill switch for last year's service worker, _headers, a placeholder page).
// Unless --quick, it then adds, as agreed with the UI session:
//   - the UI build (`npm run build` in apps/show): the player at the root (the SPA fallback serves it for
//     /26/123), console/, admin/, assets/, and the projector page at projector/ (apps/stage's page, built at stage/:
//     the online screens, /projector/?screen=N, D300; the relay serves the same page at the same address);
//   - the player's PWA (D221, D222), at the root: player-sw.js, player.webmanifest and icons/ (static/_headers
//     never lets phones keep them);
//   - the repertoire's printed cards: cards/cards.json, and card-types.json from the same folder (each type's name,
//     colour, title and price; rounds name the type they play);
//   - the repertoire's covers, small, as JPEG XL with a JPEG fallback (the user's choice: JXL, never WebP), both at
//     most 256 px a side (sips, then cjxl; cached in .assets-cache/). Pages use <picture><source type="image/jxl"
//     srcset=".jxl"><img src=".jpg"></picture>. Each twice: under a name with its content's hash for the phones,
//     assets/covers/<songId>.<key>.jxl|jpg (kept a year, immutable: a cover prepared again is a new name), listed in
//     the player page's covers index (scripts/stamp.ts withCoverIndex); and as covers/<songId>.jxl|jpg (revalidated
//     every time, static/_headers) for the projector pages, whose show names a song's cover /covers/<songId>.jpg;
//   - the covers' sheet (scripts/cover-sheet.ts): all of them tiny in one image, assets/covers/sheet.<key>.jxl|jpg, named
//     in the same index: what a phone shows of a cover until its file is there;
//   - the deploy's stamps (scripts/stamp.ts): each page's build in its HTML, and version.json listing them, so every
//     page left open moves to the new deploy by itself (packages/protocol/site-version.ts).
// Then, for a deploy (dist/, not --quick), the build's own list of its hashed files, dist/build-files.json, and the live
// version's build files carried in (scripts/carry-live.ts: pages of the version being replaced keep loading theirs; the
// 3 Dec blank player): from --live, QUINA_LIVE_ORIGIN or production; --no-carry skips it. It stops the deploy when the
// live site answers but a file it references can't be fetched, and only warns when the site can't be reached.
// dist/ and .assets-cache/ are gitignored: the built UI and the album covers never go into the public repo.
// Static files are free and never run the Worker.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CACHE as MUSIC_CACHE, loadRepertoire, NIGHT_REPERTOIRE, REPERTOIRE_ENV } from '../../show/relay/repertoire.ts';
import { SITE_VERSION_PATH, type SitePage, type SiteVersion } from '@quina/protocol';
import { ASSET_LIMITS, CarryError, carryLive, countFiles, LIVE_ORIGIN, LIVE_ORIGIN_ENV } from './carry-live.ts';
import { copyMusicCovers } from './music-covers.ts';
import { BUILD_FILES } from './live-assets.ts';
import { COVER_SHEET, drawSheet, readBmp, writeBmp } from './cover-sheet.ts';
import { sheetOrder, type CoverIndex } from '../../../packages/ui/data/cover-index.ts';
import { coverKey, HASHED_COVERS, pageId, STAMPED_PAGES, stampHtml, withCoverIndex } from './stamp.ts';

const ROOT = path.resolve(import.meta.dirname, '..');

const CACHE = path.join(ROOT, '.assets-cache', 'covers');
/** Covers: the longest side in px, the JPEG fallback's quality, and the JXL distance (1 = visually lossless). */
const COVER = Object.freeze({ sizePx: 256, jpegQuality: 80, jxlDistance: 1.5, jxlEffort: 7 });

const args = process.argv.slice(2);
const flag = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const quick = args.includes('--quick');
const uiDir = path.resolve(ROOT, flag('--ui') ?? '../show/dist');
/** Where to assemble them: dist/ (what wrangler.jsonc serves and deploys), or elsewhere for a test (tools/e2e). */
const OUT = path.resolve(ROOT, flag('--out') ?? 'dist');

const kb = (bytes: number) => `${(bytes / 1024).toFixed(0)} KB`;
const sizeOf = (dir: string): number =>
  fs.existsSync(dir) ? fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).reduce((sum, e) => sum + fs.statSync(path.join(e.parentPath, e.name)).size, 0) : 0;
const warnings: string[] = [];

const deploying = !quick && OUT === path.join(ROOT, 'dist');
if (deploying && !flag('--repertoire') && !process.env[REPERTOIRE_ENV]) {
  console.error(`name the repertoire this deploy serves: ${REPERTOIRE_ENV}=${NIGHT_REPERTOIRE} npm run deploy (or npm run assets -- --repertoire ${NIGHT_REPERTOIRE})`);
  process.exit(1);
}
fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(path.join(ROOT, 'static'), OUT, { recursive: true });
const lines = [`static/ → dist/`];
/** The covers' content keys by song id, for the player page's index (empty without covers). */
const coverKeys: Record<string, string> = {};
let coverSheet: CoverIndex['sheet'];

if (!quick) {
  // ---- the UI build ------------------------------------------------------------------------------------------
  const ui: [from: string, to: string][] = [
    ['player/index.html', 'index.html'],
    ['console', 'console'],
    ['admin', 'admin'],
    ['stage', 'projector'],
    ['assets', 'assets'],
  ];
  for (const [from, to] of ui) {
    const source = path.join(uiDir, from);
    if (!fs.existsSync(source)) {
      warnings.push(`no ${path.relative(ROOT, source)}: build the UI first (npm run build in apps/show)`);
      continue;
    }
    fs.cpSync(source, path.join(OUT, to), { recursive: true });
    lines.push(`${path.relative(ROOT, source)} → dist/${to}`);
  }

  // ---- the build's own list of its hashed files, for the next deploy's carry (scripts/carry-live.ts) -----------------
  const built = path.join(OUT, 'assets');
  if (fs.existsSync(built)) {
    const files = fs.readdirSync(built, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => `/${path.relative(OUT, path.join(e.parentPath, e.name))}`).sort();
    fs.writeFileSync(path.join(OUT, BUILD_FILES), `${JSON.stringify({ files }, null, 1)}\n`);
    lines.push(`dist${BUILD_FILES} (${files.length} files)`);
  }

  // ---- the player's PWA (D221, D222): its worker, manifest and icons, from the UI build's public folder ---------
  const pwa = ['player-sw.js', 'player.webmanifest', 'icons'];
  const missing = pwa.filter((name) => !fs.existsSync(path.join(uiDir, name)));
  for (const name of pwa.filter((name) => !missing.includes(name))) fs.cpSync(path.join(uiDir, name), path.join(OUT, name), { recursive: true });
  if (missing.length < pwa.length) lines.push(`the player's PWA (${pwa.filter((name) => !missing.includes(name)).join(', ')}) → dist/`);
  if (missing.length > 0) warnings.push(`the UI build has no ${missing.join(', ')}: phones can't install the player (D221)`);

  // ---- the repertoire: cards and covers ----------------------------------------------------------------------
  const repertoire = loadRepertoire(flag('--repertoire'));
  if (repertoire.cardsJson && fs.existsSync(repertoire.cardsJson)) {
    fs.mkdirSync(path.join(OUT, 'cards'), { recursive: true });
    fs.copyFileSync(repertoire.cardsJson, path.join(OUT, 'cards', 'cards.json'));
    lines.push(`cards (repertoire ${repertoire.name}) → dist/cards/cards.json`);
    // Beside cards.json, as apps/cards writes it and the relay serves it (/cards/ is that folder).
    const types = path.join(path.dirname(repertoire.cardsJson), 'card-types.json');
    if (fs.existsSync(types)) {
      fs.copyFileSync(types, path.join(OUT, 'cards', 'card-types.json'));
      lines.push('dist/cards/card-types.json');
    } else {
      warnings.push(`repertoire ${repertoire.name} has no card-types.json beside its cards.json: phones show no card type names`);
    }
  } else {
    warnings.push(`repertoire ${repertoire.name} has no cards.json yet`);
  }

  const covers = fs.existsSync(repertoire.coversDir) ? fs.readdirSync(repertoire.coversDir).filter((f) => /^\d+\.(jpe?g|png|webp)$/i.test(f)) : [];
  if (covers.length === 0) warnings.push(`repertoire ${repertoire.name} has no covers in ${repertoire.coversDir}`);
  else {
    for (const tool of ['sips', 'cjxl']) {
      try {
        execFileSync(tool, tool === 'sips' ? ['--help'] : ['--version'], { stdio: 'ignore' });
      } catch {
        throw new Error(`covers need ${tool} (${tool === 'cjxl' ? 'brew install jpeg-xl' : 'macOS'}), or run with --quick`);
      }
    }
    fs.mkdirSync(CACHE, { recursive: true });
    fs.mkdirSync(path.join(OUT, 'covers'), { recursive: true });
    fs.mkdirSync(path.join(OUT, HASHED_COVERS), { recursive: true });
    let encoded = 0;
    const settings = `${COVER.sizePx}px-q${COVER.jpegQuality}-d${COVER.jxlDistance}e${COVER.jxlEffort}`;
    for (const file of covers) {
      const source = path.join(repertoire.coversDir, file);
      const id = file.split('.')[0] as string;
      const stat = fs.statSync(source);
      // The cache key is the source's size and time and the settings, so a changed cover is encoded again.
      const key = path.join(CACHE, `${repertoire.name}-${id}-${stat.size}-${Math.floor(stat.mtimeMs)}-${settings}`);
      if (!fs.existsSync(`${key}.jxl`) || !fs.existsSync(`${key}.jpg`)) {
        const size = String(COVER.sizePx);
        // One resize to a lossless PNG, then each format from it (the JXL never re-encodes a JPEG).
        execFileSync('sips', ['-Z', size, '-s', 'format', 'png', source, '--out', `${key}.tmp.png`], { stdio: 'ignore' });
        execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', String(COVER.jpegQuality), `${key}.tmp.png`, '--out', `${key}.tmp.jpg`], { stdio: 'ignore' });
        execFileSync('cjxl', [`${key}.tmp.png`, `${key}.tmp.jxl`, '-d', String(COVER.jxlDistance), '-e', String(COVER.jxlEffort), '--quiet'], { stdio: 'ignore' });
        fs.renameSync(`${key}.tmp.jpg`, `${key}.jpg`);
        fs.renameSync(`${key}.tmp.jxl`, `${key}.jxl`);
        fs.rmSync(`${key}.tmp.png`, { force: true });
        encoded += 1;
      }
      fs.copyFileSync(`${key}.jxl`, path.join(OUT, 'covers', `${id}.jxl`));
      fs.copyFileSync(`${key}.jpg`, path.join(OUT, 'covers', `${id}.jpg`));
      const songId = String(Number(id));
      const content = coverKey(fs.readFileSync(`${key}.jxl`), fs.readFileSync(`${key}.jpg`));
      coverKeys[songId] = content;
      fs.copyFileSync(`${key}.jxl`, path.join(OUT, HASHED_COVERS, `${songId}.${content}.jxl`));
      fs.copyFileSync(`${key}.jpg`, path.join(OUT, HASHED_COVERS, `${songId}.${content}.jpg`));
    }
    // ---- the covers' sheet, kept by what it is made of ---------------------------------------------------------------
    const order = sheetOrder(coverKeys);
    const made = createHash('sha256').update(JSON.stringify([COVER_SHEET, order.map((id) => [id, coverKeys[String(id)]])])).digest('hex').slice(0, 16);
    const sheet = path.join(CACHE, `sheet-${made}`);
    if (!fs.existsSync(`${sheet}.jxl`) || !fs.existsSync(`${sheet}.jpg`)) {
      const drawn = drawSheet(
        order.map((id) => {
          execFileSync('sips', ['-s', 'format', 'bmp', path.join(OUT, HASHED_COVERS, `${String(id)}.${String(coverKeys[String(id)])}.jpg`), '--out', `${sheet}.tmp.bmp`], { stdio: 'ignore' });
          return readBmp(fs.readFileSync(`${sheet}.tmp.bmp`));
        }),
      );
      fs.writeFileSync(`${sheet}.tmp.bmp`, writeBmp(drawn));
      execFileSync('sips', ['-s', 'format', 'png', `${sheet}.tmp.bmp`, '--out', `${sheet}.tmp.png`], { stdio: 'ignore' });
      execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', String(COVER_SHEET.jpegQuality), `${sheet}.tmp.png`, '--out', `${sheet}.tmp.jpg`], { stdio: 'ignore' });
      execFileSync('cjxl', [`${sheet}.tmp.png`, `${sheet}.tmp.jxl`, '-d', String(COVER_SHEET.jxlDistance), '-e', String(COVER_SHEET.jxlEffort), '--quiet'], { stdio: 'ignore' });
      fs.renameSync(`${sheet}.tmp.jpg`, `${sheet}.jpg`);
      fs.renameSync(`${sheet}.tmp.jxl`, `${sheet}.jxl`);
      for (const ext of ['bmp', 'png']) fs.rmSync(`${sheet}.tmp.${ext}`, { force: true });
    }
    const [sheetJxl, sheetJpg] = [fs.readFileSync(`${sheet}.jxl`), fs.readFileSync(`${sheet}.jpg`)];
    coverSheet = { key: coverKey(sheetJxl, sheetJpg), cols: COVER_SHEET.cols, px: COVER_SHEET.px };
    fs.writeFileSync(path.join(OUT, HASHED_COVERS, `sheet.${coverSheet.key}.jxl`), sheetJxl);
    fs.writeFileSync(path.join(OUT, HASHED_COVERS, `sheet.${coverSheet.key}.jpg`), sheetJpg);
    lines.push(`the covers' sheet → dist${HASHED_COVERS}sheet.${coverSheet.key}.jxl (${kb(sheetJxl.length)}) and .jpg (${kb(sheetJpg.length)})`);
    const ofType = (ext: string) => fs.readdirSync(path.join(OUT, 'covers')).filter((f) => f.endsWith(ext)).reduce((sum, f) => sum + fs.statSync(path.join(OUT, 'covers', f)).size, 0);
    lines.push(`${covers.length} covers (repertoire ${repertoire.name}, ${encoded} encoded now) → dist/covers/<id>.jxl (${kb(ofType('.jxl'))}) and .jpg (${kb(ofType('.jpg'))}), from ${kb(sizeOf(repertoire.coversDir))}, and the same under their content's hash in dist${HASHED_COVERS}`);
  }

  const musicCovers = copyMusicCovers(MUSIC_CACHE, OUT);
  lines.push(`${musicCovers} music covers → dist/holdcovers/ and dist/intervalcovers/`);

  // ---- the deploy's stamps (scripts/stamp.ts): the player's covers index, each page's build, /version.json ----------
  const deployedAtMs = Date.now();
  const pages: Partial<Record<SitePage, string>> = {};
  for (const { page, html } of STAMPED_PAGES) {
    const file = path.join(OUT, html);
    if (!fs.existsSync(file)) continue;
    let text = fs.readFileSync(file, 'utf8');
    const worker = path.join(OUT, 'player-sw.js');
    if (page === 'player') text = withCoverIndex(text, { base: HASHED_COVERS, keys: coverKeys, ...(coverSheet ? { sheet: coverSheet } : {}) });
    const id = page === 'player' && fs.existsSync(worker) ? pageId(text, fs.readFileSync(worker)) : pageId(text);
    pages[page] = id;
    fs.writeFileSync(file, stampHtml(text, { id, deployedAtMs }));
  }
  if (Object.keys(pages).length > 0) {
    const version: SiteVersion = { deployedAtMs, pages };
    fs.writeFileSync(path.join(OUT, SITE_VERSION_PATH), `${JSON.stringify(version)}\n`);
    lines.push(`dist${SITE_VERSION_PATH} (${Object.entries(pages).map(([page, id]) => `${page} ${id}`).join(', ')})`);
  }
}

// ---- the live version's build files (scripts/carry-live.ts), last, so this build's own always win ------------------
if (deploying && !args.includes('--no-carry')) {
  try {
    const carry = await carryLive({ dist: OUT, origin: flag('--live') ?? process.env[LIVE_ORIGIN_ENV] ?? LIVE_ORIGIN, log: (line) => lines.push(line) });
    if (carry.skipped) warnings.push(`nothing carried from the live version: ${carry.skipped}. Phones still on the old page lose its files.`);
  } catch (error) {
    if (!(error instanceof CarryError)) throw error;
    console.error(`static assets: ${error.message}`);
    process.exit(1);
  }
} else if (deploying) {
  warnings.push('--no-carry: the live version\'s build files are not carried; pages still open on it lose them');
}

const count = countFiles(OUT);
if (count.files > ASSET_LIMITS.files) {
  console.error(`dist/ has ${count.files} files, past Workers Static Assets' ${ASSET_LIMITS.files} per version`);
  process.exit(1);
}
if (count.biggest && count.biggest.bytes > ASSET_LIMITS.fileBytes) {
  console.error(`dist/${count.biggest.path} is ${count.biggest.bytes} bytes, past Workers Static Assets' ${ASSET_LIMITS.fileBytes} per file`);
  process.exit(1);
}
console.log(`static assets: ${lines.join('; ')}. dist/ is ${kb(sizeOf(OUT))}, ${count.files} files (the limit is ${ASSET_LIMITS.files}).`);
for (const warning of warnings) console.warn(`  warning: ${warning}`);

if (deploying && process.env.QUINA_STRICT_DEPLOY === '1' && warnings.length) {
  throw new Error('Resolve asset warnings before publishing to production.');
}
