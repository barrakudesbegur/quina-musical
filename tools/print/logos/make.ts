// Builds the sheets of sponsors' logos to hang around the venue: A4 landscape, one business per page, its logo as big
// as fits inside 18 mm margins, nothing else (tools/print/logos/README.md). First the year's sponsors (its plan), by
// name; then the businesses still waiting for an answer (tools/print/logos/<year>.json), by name, so their pages are
// easy to pull out. A business that sent us a file (<year>.json's `sent`) gets that file as it came (the user, 10 Dec):
// on a white ground only that white goes, with a real background it prints whole. One that sent none gets our clean
// logo; one with no logo at all, its name.
//
//   node tools/print/logos/make.ts [--plan data/editions/2026.plan.json]
//
// Needs the year's logos prepared first (`npm run logos -- data/businesses.json --plan <plan>`, tools/logos/README.md):
// it prints their transparent files. It prepares the waiting, found and print-only ones itself, into
// temp/print-<year>/logos-extra/.
// Writes temp/print-<year>/logos-colaboradors-A4.pdf, its previews in preview/, and logos-colaboradors-A4.md (each
// page: who, why it's there, and its logo's resolution on paper).
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, readdir, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const HERE = 'tools/print/logos';
const PYTHON = 'tools/logos/.venv/bin/python';

/** The paper and the copy shop's safe margin, in mm. */
const PAGE = { width: 297, height: 210 };
const MARGIN = 18;
const BOX = { width: PAGE.width - 2 * MARGIN, height: PAGE.height - 2 * MARGIN };
/** Logos below LOW dpi on paper are upscaled to TARGET (smoothly, not as visible pixels); above HIGH, shrunk to it. */
const LOW = 190;
const TARGET = 200;
const HIGH = 300;
const MM_PER_INCH = 25.4;

interface Logo {
  file: string;
  [setting: string]: unknown;
}
interface Business {
  id: string;
  name: string;
  logo?: Logo;
}
interface Catalog {
  sources: Record<string, string>;
  businesses: Business[];
}
interface Plan {
  sponsors: { id: string; name: string }[];
}
interface Extras {
  waiting?: { id: string; name: string }[];
  found?: Record<string, Logo>;
  print?: Record<string, Logo>;
  /** The file each business sent us this year, printed as it came: "<source>:<file name>". */
  sent?: Record<string, string>;
  /** Sent files on white that print whole anyway, with why (Instal·lacions Poch: "kept as a rectangle"). */
  sentWhole?: Record<string, string>;
}
type Status = 'confirmed' | 'waiting';
type Source = 'logo' | 'found online' | 'name only';
interface Page {
  id: string;
  name: string;
  status: Status;
  source: Source;
  file?: string;
  px?: { width: number; height: number };
  mm?: { width: number; height: number };
  dpi?: number;
  printPx?: { width: number; height: number };
  /** A file for the print only, from <year>.json's `print`, in place of the catalog's. */
  printOnly?: boolean;
  /** «sent»: the file the business sent us, whole, as it came; «ours»: our clean logo (or a found or edited one). */
  kind?: 'sent' | 'ours';
  /** A sent file on white (its white ground removed, the logos tool's plain way) or with a real background (whole). */
  sentAs?: 'white' | 'whole';
  format?: string;
}

const { values } = parseArgs({ options: { plan: { type: 'string', default: 'data/editions/2026.plan.json' } } });
const planPath = values.plan;
const year = basename(planPath).split('.')[0] ?? '';
const OUT = `temp/print-${year}`;
const PREPARED = `temp/logos-${year}/transparent`;
const EXTRA = `${OUT}/logos-extra`;
const PRINT = `${OUT}/logos-print`;
const NAME = 'logos-colaboradors-A4';

const readJson = async <T>(path: string): Promise<T> => JSON.parse(await readFile(join(ROOT, path), 'utf8')) as T;
const esc = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
const byName = new Intl.Collator('ca', { numeric: true, sensitivity: 'base' });

/** resample.py, given a JSON input on stdin: its stdout lines. */
const resample = (args: string[], input: unknown): Promise<string[]> =>
  new Promise((done, fail) => {
    const child = execFile(PYTHON, ['-I', `${HERE}/resample.py`, ...args], { cwd: ROOT, maxBuffer: 1 << 24 }, (error, stdout) => {
      if (error) fail(error);
      else done(stdout.trim().split('\n'));
    });
    child.stdin?.end(JSON.stringify(input));
  });

const catalog = await readJson<Catalog>('data/businesses.json');
const plan = await readJson<Plan>(planPath);
const extrasPath = `${HERE}/${year}.json`;
const extras = existsSync(join(ROOT, extrasPath)) ? await readJson<Extras>(extrasPath) : {};
const found = extras.found ?? {};
const printOnly = extras.print ?? {};
const sent = extras.sent ?? {};
const known = new Map(catalog.businesses.map((b) => [b.id, b]));

const pages: Page[] = [
  ...plan.sponsors.map((s) => ({ id: s.id, name: s.name, status: 'confirmed' as const })).sort((a, b) => byName.compare(a.name, b.name)),
  ...(extras.waiting ?? []).map((w) => ({ id: w.id, name: w.name, status: 'waiting' as const })).sort((a, b) => byName.compare(a.name, b.name)),
].map((p): Page => ({ ...p, source: 'name only' }));

// The logos to prepare here: the print-only files, the waiting businesses' catalog logos, and every logo found online.
const toPrepare: Business[] = [];
// The files they sent, and whether each is on white (the user, 10 Dec: "the logos that already use a white bg can be
// made as stickers, no need to make them square. only make square the ones they have backgrounds").
const sentPath = (id: string, ref: string): string => {
  const [key, name] = [ref.slice(0, ref.indexOf(':')), ref.slice(ref.indexOf(':') + 1)];
  const dir = catalog.sources[key];
  if (dir === undefined) throw new Error(`${id}: sent file ${ref}: no source ${key}`);
  if (!existsSync(join(ROOT, dir, name))) throw new Error(`${id}: sent file ${ref} not found`);
  return `${dir}/${name}`;
};
const sentIds = pages.filter((p) => sent[p.id] !== undefined).map((p) => p.id);
const onWhite = new Map(
  (await resample(['--measure'], sentIds.map((id) => join(ROOT, sentPath(id, sent[id] ?? ''))))).map((line, i) => {
    const { white, tolerance } = JSON.parse(line) as { white: boolean; tolerance: number };
    const id = sentIds[i] ?? '';
    return [id, white && extras.sentWhole?.[id] === undefined ? tolerance : undefined] as const;
  }),
);
for (const page of pages) {
  const logo = known.get(page.id)?.logo;
  const own = printOnly[page.id];
  const theirs = sent[page.id];
  page.kind = 'ours';
  const tolerance = onWhite.get(page.id);
  if (theirs !== undefined && tolerance !== undefined) {
    // On white: only that white goes, the logos tool's plain way (no crop, recolour or erase), its tolerance fitted to
    // the ground (resample.py --measure).
    toPrepare.push({ id: page.id, name: page.name, logo: { file: theirs, tolerance } });
    Object.assign(page, { source: 'logo', kind: 'sent', sentAs: 'white', file: `${EXTRA}/transparent/${page.id}.png` });
  } else if (theirs !== undefined) {
    // A real background (a box, a photo, a card on colour): whole, as they sent it.
    Object.assign(page, { source: 'logo', kind: 'sent', sentAs: 'whole', file: sentPath(page.id, theirs) });
  } else if (own !== undefined) {
    toPrepare.push({ id: page.id, name: page.name, logo: own });
    Object.assign(page, { source: 'logo', printOnly: true, file: `${EXTRA}/transparent/${page.id}.png` });
  } else if (page.status === 'confirmed' && existsSync(join(ROOT, PREPARED, `${page.id}.png`))) {
    Object.assign(page, { source: 'logo', file: `${PREPARED}/${page.id}.png` });
  } else if (page.status === 'confirmed' && logo !== undefined) {
    throw new Error(`${page.id} has a logo but no ${PREPARED}/${page.id}.png: run npm run logos -- data/businesses.json --plan ${planPath}`);
  } else if (logo !== undefined || found[page.id] !== undefined) {
    const own = logo ?? found[page.id];
    if (own === undefined) continue;
    toPrepare.push({ id: page.id, name: page.name, logo: own });
    Object.assign(page, { source: logo === undefined ? 'found online' : 'logo', file: `${EXTRA}/transparent/${page.id}.png` });
  }
}
await mkdir(join(ROOT, OUT, 'src'), { recursive: true });
if (toPrepare.length > 0) {
  const scratch = `${OUT}/src/logos-extra.catalog.json`;
  await writeFile(join(ROOT, scratch), JSON.stringify({ sources: catalog.sources, businesses: toPrepare }, null, 2) + '\n');
  await run(PYTHON, ['-I', 'tools/logos/prepare.py', scratch, '--all', '--out', EXTRA], { cwd: ROOT });
}

// Each logo at its size on paper: as big as fits the box. Its resolution there decides whether it's resampled.
await rm(join(ROOT, PRINT), { recursive: true, force: true });
await mkdir(join(ROOT, PRINT), { recursive: true });
const jobs: { from: string; to: string; width: number; height: number }[] = [];
const drawn = pages.filter((p) => p.file !== undefined);
for (const page of drawn) {
  if (!existsSync(join(ROOT, page.file ?? ''))) throw new Error(`${page.id}: ${page.file ?? ''} wasn't made: see ${EXTRA}/report.md`);
}
const sizes = (await resample(['--measure'], drawn.map((p) => join(ROOT, p.file ?? '')))).map(
  (line) => JSON.parse(line) as { width: number; height: number },
);
for (const [i, page] of drawn.entries()) {
  if (page.file === undefined) continue;
  const px = sizes[i];
  if (px === undefined) throw new Error(`${page.id}: no size`);
  const scale = Math.min(BOX.width / px.width, BOX.height / px.height);
  const mm = { width: px.width * scale, height: px.height * scale };
  const dpi = px.width / (mm.width / MM_PER_INCH);
  const want = dpi < LOW ? TARGET : dpi > HIGH ? HIGH : dpi;
  const printPx = { width: Math.round((mm.width / MM_PER_INCH) * want), height: Math.round((mm.height / MM_PER_INCH) * want) };
  jobs.push({ from: join(ROOT, page.file), to: join(ROOT, PRINT, page.id), ...printPx });
  Object.assign(page, { px, mm, dpi, printPx });
}
// Each written as the smallest file that prints the same (resample.py): palette PNG, PNG or JPEG, flattened on white.
for (const line of await resample([], jobs)) {
  const { to, format } = JSON.parse(line) as { to: string; format: string };
  const page = pages.find((p) => p.mm !== undefined && to.startsWith(join(ROOT, PRINT, `${p.id}.`)));
  if (page === undefined) throw new Error(`resample.py wrote an unknown file: ${to}`);
  Object.assign(page, { file: to.slice(ROOT.length + 1), format });
}

/** The page's own checks before it says it's ready: every font face and image loaded, each name fitted to the box,
 * nothing inside the margin. A problem is a console error, which stops render.ts. */
const CHECKS = `
  const faces = [...document.fonts];
  const loaded = await Promise.allSettled(faces.map((f) => f.load()));
  loaded.forEach((r, i) => { if (r.status !== 'fulfilled') console.error('font failed: ' + faces[i].family); });
  await document.fonts.ready;
  for (const img of document.images) {
    try { await img.decode(); } catch { console.error('image failed: ' + img.src); }
  }
  for (const box of document.querySelectorAll('.name')) {
    const text = box.firstElementChild;
    let mm = 70;
    const fits = () => text.scrollWidth <= box.clientWidth && text.offsetHeight <= box.clientHeight;
    do { box.style.fontSize = mm + 'mm'; mm -= 1; } while (!fits() && mm > 8);
    if (!fits()) console.error('name too long: ' + text.textContent);
  }
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  for (const page of document.querySelectorAll('.page')) {
    const p = page.getBoundingClientRect();
    const perMm = p.width / ${String(PAGE.width)};
    const safe = ${String(MARGIN)} * perMm - 0.5;
    for (const el of page.querySelectorAll('img, .name > span')) {
      const r = el.getBoundingClientRect();
      if (r.left < p.left + safe || r.top < p.top + safe || r.right > p.right - safe || r.bottom > p.bottom - safe)
        console.error('inside the margin: ' + el.outerHTML.slice(0, 80));
    }
  }
  window.printReady = true;`;

const body = pages
  .map((p) => {
    if (p.file === undefined || p.mm === undefined) {
      return `<section class="page"><div class="name"><span>${esc(p.name)}</span></div></section>`;
    }
    const size = `width: ${p.mm.width.toFixed(2)}mm; height: ${p.mm.height.toFixed(2)}mm`;
    return `<section class="page"><img src="/${p.file}" alt="${esc(p.name)}" style="${size}"></section>`;
  })
  .join('\n');

const html = `<!doctype html>
<html lang="ca">
<head>
<meta charset="utf-8">
<title>Col·laboradors ${esc(year)}</title>
<style>
  @font-face {
    font-family: 'Fraunces Cartell';
    font-weight: 900;
    src: url('/tools/print/fonts/Fraunces-Cartell-Black.ttf') format('truetype');
  }
  @page { size: A4 landscape; margin: 0; }
  html, body { margin: 0; background: #fff; }
  .page {
    box-sizing: border-box;
    inline-size: ${String(PAGE.width)}mm;
    block-size: ${String(PAGE.height)}mm;
    padding: ${String(MARGIN)}mm;
    display: grid;
    place-items: center;
    overflow: hidden;
    break-after: page;
  }
  .page:last-child { break-after: auto; }
  .page img { display: block; }
  .name {
    inline-size: ${String(BOX.width)}mm;
    block-size: ${String(BOX.height)}mm;
    display: grid;
    place-items: center;
    font-family: 'Fraunces Cartell', serif;
    font-weight: 900;
    line-height: 1.05;
    color: #000;
    text-align: center;
  }
  .name span { display: block; max-inline-size: 100%; text-wrap: balance; overflow-wrap: normal; }
</style>
</head>
<body>
${body}
<script type="module">${CHECKS}
</script>
</body>
</html>
`;

const htmlPath = `${OUT}/src/${NAME}.html`;
const pdfPath = `${OUT}/${NAME}.pdf`;
await writeFile(join(ROOT, htmlPath), html);
// Chrome stores the palette PNGs as raw RGB: compact.py stores them again as indexed images, the same pixels.
const chromePdf = `${OUT}/src/${NAME}.chrome.pdf`;
await run('node', ['tools/print/render.ts', htmlPath, chromePdf], { cwd: ROOT });
await run('uv', ['run', '-q', '--with', 'pikepdf', '--with', 'pillow', '--with', 'numpy', 'python', '-I', `${HERE}/compact.py`, chromePdf, pdfPath], { cwd: ROOT });
await mkdir(join(ROOT, OUT, 'preview'), { recursive: true });
for (const old of await readdir(join(ROOT, OUT, 'preview'))) {
  if (old.startsWith(`${NAME}-`)) await rm(join(ROOT, OUT, 'preview', old));
}
await run('uv', ['run', '-q', '--with', 'pypdfium2', '--with', 'pillow', 'python', '-I', 'tools/print/preview.py', pdfPath, `${OUT}/preview`, '--dpi', '60'], { cwd: ROOT });

const label = (p: Page): string =>
  (p.status === 'confirmed' ? 'confirmed' : 'waiting') + (p.source === 'logo' ? '' : `, ${p.source}`) + (p.printOnly === true ? ', print-only file' : '');
const rows = pages.map((p, i) => {
  const dpi = p.dpi === undefined ? '—' : String(Math.round(p.dpi));
  const paper = p.mm === undefined ? '—' : `${String(Math.round(p.mm.width))}×${String(Math.round(p.mm.height))} mm`;
  const px = p.px === undefined ? '—' : `${String(p.px.width)}×${String(p.px.height)}`;
  const resampled = p.dpi === undefined || p.printPx === undefined ? '' : p.dpi < LOW ? `upscaled to ${String(TARGET)} dpi` : p.dpi > HIGH ? `shrunk to ${String(HIGH)} dpi` : '';
  return `| ${String(i + 1)} | ${p.name} | \`${p.id}\` | ${label(p)} | ${p.kind === 'sent' ? `sent, ${p.sentAs === 'white' ? 'white removed' : 'whole'}` : 'ours'} | ${px} | ${paper} | ${dpi} | ${resampled} | ${p.format ?? ''} |`;
});
const report = `# Logo sheets ${year}

\`${pdfPath}\`: ${String(pages.length)} pages, A4 landscape, ${String(MARGIN)} mm margins. The confirmed sponsors of \`${planPath}\` by name, then the businesses still waiting (\`${extrasPath}\`). «Logo»: «sent» is the file the business sent us: on a white ground, only that white is removed; with a real background, it prints whole; «ours» is our clean logo (or a found or edited one), for a business that sent none. «dpi» is the logo's own resolution at its size on paper.

| Page | Business | id | Status | Logo | Logo px | On paper | dpi | Resampled | File |
|---|---|---|---|---|---|---|---|---|---|
${rows.join('\n')}
`;
await writeFile(join(ROOT, OUT, `${NAME}.md`), report);
process.stdout.write(`${report}\n${pdfPath}\n`);
