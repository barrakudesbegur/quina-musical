// Builds the two price posters that hang at the bar, the bar's (menu.json) and the cards' (apps/cards/src/config.ts:
// each type's paper colour and price), each at A3 and A4 portrait, as print-ready PDFs with PNG previews
// (tools/print/prices/README.md). The bar's wears the Barrakudes theme (poster.css + barrakudes.css), the cards' the
// player app's look on white paper (cartrons.css). Writes the pages to temp/print-2026/src/, then renders them with tools/print/render.ts.
// The bar's poster carries the QR to order from the phone (the `menu` code of data/editions/2026.qr.json); check_qr.py
// decodes it in every bar PDF, at 300 and 100 dpi, and the build stops if it isn't exactly that link.
//
//   node tools/print/prices/make.ts
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { CARD_TYPES } from '../../../apps/cards/src/config.ts';
import { ERROR_CORRECTION, QUIET_MODULES, qrSvg } from '../qr-svg.ts';
import { LINE_ICONS, pathOf } from '../../../packages/ui/icons/line.ts';

const run = promisify(execFile);
const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const HERE = 'tools/print/prices';
const OUT = 'temp/print-2026';
const SIZES = ['A3', 'A4'] as const;
type Size = (typeof SIZES)[number];
/** Each poster's stylesheets: both wear the Barrakudes theme over the posters' layout (the user, 9 Dec: Londrina Solid,
 * black and orange); the cards' adds its own layout (option E2 flattened: "also use the generic barrakudes style"). */
const BAR_CSS = ['poster.css', 'barrakudes.css'];
const CARDS_CSS = ['poster.css', 'barrakudes.css', 'cartrons.css'];

/** The arrow from the ordering line to the QR: a line that stretches to the QR, and the slides' arrowhead. */
const ARROW = `<span class="arrow" aria-hidden="true"><i></i><svg viewBox="0 0 18.6 28.8"><path d="M0 0L18.6 14.4L0 28.8Z" fill="currentColor"/></svg></span>`;

/** The QR mapping, and the code of the poster's QR: the player opens the bar's menu for it (kind `menu`). */
const MAPPING = 'data/editions/2026.qr.json';
const MENU_CODE = 'preus-barra';
/** The QR symbol's side on the A3 sheet (49.3 mm on the A4); its modules are what it leaves (version 5 at Q: 37 modules,
 * 1.88 mm each). It kept its size when the app's icon left its centre and the error correction went from H to Q. */
const QR_SYMBOL_MM = 69.7;
/** The least space between the head's rows (the title, the badge, the ordering line), mm on the A3. */
const HEAD_GAP_MM = 4;

/** The night's regular quines: the normal card costs its per-quina price × the regular quines still to play. */
const REGULAR_QUINES = 10;

interface Item {
  name: string;
  cents: number;
  sticker: string;
  kinds?: string;
  extra?: string;
}
interface Menu {
  groups: { name: string; items: Item[] }[];
}

const esc = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
/** Cents as the Catalan way: «1,50 €», «2 €». */
const euros = (cents: number): string => {
  const whole = Math.floor(cents / 100);
  const rest = cents % 100;
  return rest === 0 ? `${String(whole)} €` : `${String(whole)},${String(rest).padStart(2, '0')} €`;
};

/** An SVG file to inline (vector in the PDF): no XML prolog, a viewBox, sized by CSS. */
async function svg(file: string, recolour: Record<string, string> = {}, cls = 'sticker'): Promise<string> {
  let text = (await readFile(join(ROOT, HERE, '..', 'assets', file), 'utf8')).replace(/<\?xml[^>]*>\s*/, '').trim();
  if (!/viewBox=/.test(text)) {
    const w = /<svg[^>]*\swidth="([\d.]+)"/.exec(text)?.[1];
    const h = /<svg[^>]*\sheight="([\d.]+)"/.exec(text)?.[1];
    if (w === undefined || h === undefined) throw new Error(`${file}: no viewBox and no size`);
    text = text.replace('<svg', `<svg viewBox="0 0 ${w} ${h}"`);
  }
  text = text.replace(/(<svg[^>]*?)\s(width|height)="[^"]*"/g, '$1').replace(/(<svg[^>]*?)\s(width|height)="[^"]*"/g, '$1');
  for (const [from, to] of Object.entries(recolour)) text = text.replaceAll(`"${from}"`, `"${to}"`);
  return text.replace('<svg', `<svg class="${cls}" aria-hidden="true"`);
}

const cardType = (id: string) => {
  const t = CARD_TYPES.find((c) => c.type === id);
  if (t === undefined) throw new Error(`no card type ${id} in apps/cards/src/config.ts`);
  return t;
};
const NORMAL = cardType('normal');
const ESPECIAL = cardType('especial');

/** The app's icons (packages/ui/icons/line.ts), as the projector draws them: the Especial's star, the Desgraciat's sad face. */
const icon = (name: 'star' | 'sad-face', cls: string): string =>
  `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true"><path d="${LINE_ICONS[name].map(pathOf).join('')}"/></svg>`;

/** The page's own checks, run before it says it's ready: every font face loaded, nothing closer than 10 mm to the
 * paper's edge, no line wider than its box. A problem is a console error, which stops render.ts. */
const CHECKS = `
  const sheet = document.querySelector('.sheet');
  const faces = [...document.fonts];
  const loaded = await Promise.allSettled(faces.map((f) => f.load()));
  loaded.forEach((r, i) => { if (r.status !== 'fulfilled') console.error('font failed: ' + faces[i].family + ' ' + faces[i].weight); });
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const head = sheet.querySelector('.head');
  if (head !== null) {
    // The bar's head: the title's cap top on the QR's top module row, the ordering line's baseline on its bottom one,
    // the badge between them. .words is the symbol's height (CSS), spreads its three rows apart and trims its text to
    // cap height and baseline (text-box). The title, one line, is sized here to the width beside the QR. Then both
    // edges are measured, and the rows must stay at least data-gap-mm (HEAD_GAP_MM) of the A3 design apart.
    if (!CSS.supports('text-box', 'trim-both cap alphabetic')) console.error('text-box is not supported: the head cannot align');
    const title = head.querySelector('.title');
    const line = head.querySelector('.order .say');
    const words = head.querySelector('.words');
    const modules = head.querySelector('svg.qr path').getBoundingClientRect();
    const pxPerMm = modules.height / Number(head.dataset.symbolMm);
    title.style.fontSize = '100mm';
    const w100 = title.getBoundingClientRect().width;
    const size = 100 * words.getBoundingClientRect().width / w100;
    title.style.fontSize = size.toFixed(3) + 'mm';
    const t = title.getBoundingClientRect();
    const l = line.getBoundingClientRect();
    const off = [t.top - modules.top, l.bottom - modules.bottom].map((d) => d / pxPerMm);
    if (Math.max(...off.map(Math.abs)) > 0.2) console.error('the head misses the QR by ' + off.map((d) => d.toFixed(2)).join(' / ') + ' mm');
    const rows = [...words.children].map((el) => el.getBoundingClientRect());
    const gaps = rows.slice(1).map((r, i) => (r.top - rows[i].bottom) / pxPerMm);
    if (Math.min(...gaps) < Number(head.dataset.gapMm)) console.error('the head is too crowded: gaps ' + gaps.map((g) => g.toFixed(1)).join(' / ') + ' mm');
    console.log('head: title ' + size.toFixed(2) + ' mm; top ' + off[0].toFixed(3) + ' mm, bottom ' + off[1].toFixed(3) + ' mm from the QR modules; gaps ' + gaps.map((g) => g.toFixed(1)).join(' / ') + ' mm');
  }
  // A one-line title fitted to the sheet's width (the cards' «PREUS CARTRONS», as the bar's is fitted beside its QR).
  for (const el of sheet.querySelectorAll('.title.fit')) {
    el.style.fontSize = '100mm';
    const w100 = el.scrollWidth;
    el.style.fontSize = (100 * el.clientWidth / w100 * 0.999).toFixed(3) + 'mm';
  }
  const box = sheet.getBoundingClientRect();
  const perMm = box.width / (sheet.classList.contains('a4') ? 210 : 297);
  const safe = 10 * perMm;
  for (const el of sheet.querySelectorAll('*')) {
    if (el.matches('svg.qr')) continue;   // its quiet zone is white and may reach into the margin; its modules are checked
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.left < box.left + safe - 0.5 || r.top < box.top + safe - 0.5 || r.right > box.right - safe + 0.5 || r.bottom > box.bottom - safe + 0.5)
      console.error('closer than 10 mm to the edge: ' + el.outerHTML.slice(0, 80));
  }
  for (const el of sheet.querySelectorAll('.line, .q, .band, .name, .rule, .pill, .title, .words'))
    if (el.scrollWidth > el.clientWidth + 1) console.error('too wide: ' + el.outerHTML.slice(0, 80));
  if (sheet.scrollHeight > sheet.clientHeight + 1) console.error('the sheet overflows by ' + (sheet.scrollHeight - sheet.clientHeight) + ' px');
  window.printReady = true;`;

const page = (title: string, size: Size, cls: string, body: string, css: readonly string[]): string => `<!doctype html>
<html lang="ca">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
${css.map((f) => `<link rel="stylesheet" href="/${HERE}/${f}">`).join('\n')}
<style>@page { size: ${size} portrait; }</style>
</head>
<body>
<section class="sheet ${cls}${size === 'A4' ? ' a4' : ''}">${body}
</section>
<script type="module">${CHECKS}
</script>
</body>
</html>
`;

async function barra(size: Size): Promise<string> {
  const menu = JSON.parse(await readFile(join(ROOT, HERE, 'menu.json'), 'utf8')) as Menu;
  const groups: string[] = [];
  for (const g of menu.groups) {
    const rows: string[] = [];
    for (const it of g.items) {
      rows.push(`
      <div class="item${it.extra === undefined ? '' : ' has-extra'}">
        ${await svg(it.sticker)}
        <div class="line"><span class="n">${esc(it.name)}</span><span class="dots"></span></div>
        <span class="p">${esc(euros(it.cents))}</span>
        ${it.kinds === undefined ? '' : `<div class="kinds">${esc(it.kinds)}</div>`}
        ${it.extra === undefined ? '' : `<span class="x">${esc(it.extra)}</span>`}
      </div>`);
    }
    groups.push(`<section class="group"><h2 class="grp lab">${esc(g.name)}</h2>${rows.join('')}</section>`);
  }
  const qr = await menuQr();
  return page('Preus barra · 3a Quina Quina!', size, 'barrakudes barra', `
  <header class="head" data-symbol-mm="${qr.symbolMm.toFixed(3)}" data-gap-mm="${String(HEAD_GAP_MM)}" style="--qr-symbol: ${qr.symbolMm.toFixed(3)}mm; --qr-quiet: ${(QUIET_MODULES * qr.moduleMm).toFixed(3)}mm">
    <div class="words">
      <h1 class="title">Preus barra</h1>
      <p class="badge">Servei a taula</p>
      <p class="order"><span class="say">Escaneja i demana des del mòbil</span>${ARROW}</p>
    </div>
    ${qr.svg}
  </header>
  <div class="menu">${groups.join('')}
  </div>`, BAR_CSS);
}

/** The QR to order from the phone: the mapping's link with the `menu` code. */
async function menuQr(): Promise<{ svg: string; url: string; version: number; size: number; moduleMm: number; symbolMm: number; totalMm: number }> {
  const mapping = JSON.parse(await readFile(join(ROOT, MAPPING), 'utf8')) as { link: string; codes: { code: string; kind: string }[] };
  const entry = mapping.codes.find((c) => c.code === MENU_CODE);
  if (entry?.kind !== 'menu') throw new Error(`${MAPPING}: no code ${MENU_CODE} of kind menu`);
  const url = mapping.link.replace('{code}', MENU_CODE);
  const moduleMm = QR_SYMBOL_MM / qrSvg({ text: url, moduleMm: 1 }).size;
  return { url, moduleMm, ...qrSvg({ text: url, moduleMm }) };
}

/** The cards' poster, in the bar poster's Barrakudes style (the user, 9 Dec): «PREUS CARTRONS» fitted to the width, and
 * a flat area per card type in the colour of its paper, no outlines. The normal card's lists its price before each
 * Quina (its per-quina price × the regular quines still to play; the Desgraciat doesn't count) as the bar's rows,
 * «Quina N», orange dot leaders, the price: 1–5 down the left column and 6–10 down the right (option E2). The
 * especial card's has its fixed price and its two quines, in the night's order, with the sad face and the star.
 * Every listed price has two decimals, its euros strong and its cents smaller and faded ("so they dont get so much
 * attention"), each part in a fixed-width box, so the commas and the «€» line up down each column. */
function cartrons(size: Size): string {
  const quines = Array.from({ length: REGULAR_QUINES }, (_, i) => i + 1);
  const priceBefore = (n: number) => {
    const cents = NORMAL.priceCents * (REGULAR_QUINES - n + 1);
    return `<b class="p"><span class="eur">${String(Math.floor(cents / 100))}</span><span class="cts">,${String(cents % 100).padStart(2, '0')}</span><span class="unit">€</span></b>`;
  };
  const rows = quines.map((n) => `<div class="item"><div class="line"><span class="n">Quina ${String(n)}</span><span class="dots"></span></div>${priceBefore(n)}</div>`);
  return page('Preus cartrons · 3a Quina Quina!', size, 'barrakudes cartrons', `
  <h1 class="title fit">Preus cartrons</h1>
  <div class="cards">
    <section class="card normal" style="--type: ${NORMAL.color}">
      <header class="top"><h2 class="name">Cartró normal</h2><p class="rule">–${esc(euros(NORMAL.priceCents))} per cada quina jugada</p></header>
      <div class="prices">${rows.join('')}</div>
    </section>
    <section class="card especial" style="--type: ${ESPECIAL.color}">
      <header class="top"><h2 class="name">Cartró especial</h2><b class="p big"><span class="eur">${esc(euros(ESPECIAL.priceCents).replace(' €', ''))}</span><span class="unit">€</span></b></header>
      <div class="plays"><span class="play">${icon('sad-face', 'sad')}Quina del Desgraciat</span><span class="play">${icon('star', 'star')}Quina Especial</span></div>
    </section>
  </div>`, CARDS_CSS);
}

await mkdir(join(ROOT, OUT, 'src'), { recursive: true });
const jobs: Promise<void>[] = [];
const POSTERS: [string, (size: Size) => Promise<string>, readonly Size[]][] = [
  ['preus-barra', barra, SIZES],
  ['preus-cartrons', async (size) => cartrons(size), SIZES],
];
for (const [name, build, sizes] of POSTERS) {
  for (const size of sizes) {
    const html = `${OUT}/src/${name}-${size}.html`;
    const pdf = `${OUT}/${name}-${size}.pdf`;
    await writeFile(join(ROOT, html), await build(size));
    jobs.push(
      (async () => {
        await run('node', ['tools/print/render.ts', html, pdf], { cwd: ROOT });
        await run('uv', ['run', '-q', '--with', 'pypdfium2', '--with', 'pillow', 'python', '-I', 'tools/print/preview.py', pdf, `${OUT}/preview`, '--dpi', '60'], { cwd: ROOT });
        let checked = '';
        if (name.startsWith('preus-barra')) {
          const { stdout } = await run(
            'uv',
            ['run', '-q', '--with', 'zxing-cpp', '--with', 'pypdfium2', '--with', 'pillow', 'python', '-I', `${HERE}/check_qr.py`, pdf, (await menuQr()).url],
            { cwd: ROOT },
          );
          checked = `\n${stdout.trimEnd()}`;
        }
        process.stdout.write(`${pdf}${checked}\n`);
      })(),
    );
  }
}
await Promise.all(jobs);
const qr = await menuQr();
process.stdout.write(
  `the bar's QR: ${qr.url}, version ${String(qr.version)} (${String(qr.size)} modules), ${ERROR_CORRECTION}, module ${qr.moduleMm.toFixed(3)} mm on the A3: ` +
    `symbol ${qr.symbolMm.toFixed(1)} mm, ${qr.totalMm.toFixed(1)} mm with the quiet zone (× 210/297 on the A4)\n`,
);
