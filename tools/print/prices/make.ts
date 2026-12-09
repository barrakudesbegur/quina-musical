// Builds the two price posters that hang at the bar, the bar's (menu.json) and the cards' (apps/cards/src/config.ts:
// each type's paper colour and price), each at A3 and A4 portrait, as print-ready PDFs with PNG previews
// (tools/print/prices/README.md). Writes the pages to temp/print-2026/src/, then renders them with tools/print/render.ts.
// The bar's poster carries the QR to order from the phone (the `menu` code of data/editions/2026.qr.json); check_qr.py
// decodes it in every bar PDF, at 300 and 100 dpi, and the build stops if it isn't exactly that link.
//
//   node tools/print/prices/make.ts
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { CARD_TYPES } from '../../../apps/cards/src/config.ts';
import { QUIET_MODULES, qrSvg } from '../qr-svg.ts';

const run = promisify(execFile);
const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const HERE = 'tools/print/prices';
const OUT = 'temp/print-2026';
const SIZES = ['A3', 'A4'] as const;
type Size = (typeof SIZES)[number];
/** The look: this year's poster («Cartell», poster.css) or the player app's, adapted to paper (app.css over it). */
type Style = 'cartell' | 'app';

/** The arrow from the ordering line to the QR: a line that stretches to the QR, and the slides' arrowhead. */
const ARROW = `<span class="arrow" aria-hidden="true"><i></i><svg viewBox="0 0 18.6 28.8"><path d="M0 0L18.6 14.4L0 28.8Z" fill="currentColor"/></svg></span>`;

/** The QR mapping, and the code of the poster's QR: the player opens the bar's menu for it (kind `menu`). */
const MAPPING = 'data/editions/2026.qr.json';
const MENU_CODE = 'preus-barra';
/** A module's printed size on the A3 sheet: version 6 is 41 modules, a 69.7 mm symbol (49.3 mm on the A4). */
const QR_MODULE_MM = 1.7;
/** The space between the title's baseline and the ordering line's capitals, mm on the A3. */
const HEAD_GAP_MM = 9;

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
/** Digits in Fraunces Cartell Black inside a Kalnia line (Kalnia's 2 and 7 read as «Z»). */
const nums = (s: string): string => esc(s).replace(/\d[\d,.]*/g, (d) => `<span class="num">${d}</span>`);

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
/** comandes's card stickers are cream (normal) and gold (especial): drawn here in the paper each type prints on. */
const normalSticker = () => svg('product-cartro-normal.svg', { '#fff6e5': NORMAL.color });
const especialSticker = () => svg('product-cartro-especial.svg', { '#ffc531': ESPECIAL.color, '#ffe08a': ESPECIAL.color });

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
    // The bar's head: the title's cap top on the QR's top module row, the ordering line's baseline on its bottom one.
    // .words is the symbol's height (CSS) and trims its text to cap height and baseline (text-box); the title is sized
    // here so the gap between it and the line is data-gap-mm (HEAD_GAP_MM) of the A3 design. Then both edges are measured.
    if (!CSS.supports('text-box', 'trim-both cap alphabetic')) console.error('text-box is not supported: the head cannot align');
    const title = head.querySelector('.title');
    const line = head.querySelector('.order .say');
    const modules = head.querySelector('svg.qr path').getBoundingClientRect();
    const pxPerMm = modules.height / Number(head.dataset.symbolMm);
    const gap = Number(head.dataset.gapMm) * pxPerMm;
    title.style.fontSize = '100mm';
    const h100 = title.getBoundingClientRect().height;
    // An outlined title's ink starts above its capitals by half its stroke: .words pads it down by that much.
    const words = head.querySelector('.words');
    const scale = words.getBoundingClientRect().height / parseFloat(getComputedStyle(words).height);
    const inkAbove = parseFloat(getComputedStyle(words).paddingTop) * scale;
    const room = modules.height - inkAbove - head.querySelector('.order').getBoundingClientRect().height - gap;
    title.style.fontSize = (100 * room / h100).toFixed(3) + 'mm';
    const t = title.getBoundingClientRect();
    const l = line.getBoundingClientRect();
    const off = [t.top - inkAbove - modules.top, l.bottom - modules.bottom].map((d) => d / pxPerMm);
    if (Math.max(...off.map(Math.abs)) > 0.2) console.error('the head misses the QR by ' + off.map((d) => d.toFixed(2)).join(' / ') + ' mm');
    console.log('head: title ' + (100 * room / h100).toFixed(2) + ' mm; top ' + off[0].toFixed(3) + ' mm, bottom ' + off[1].toFixed(3) + ' mm from the QR modules');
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
  for (const el of sheet.querySelectorAll('.line, .q, .bar, .band, .kind, .price, .title, .words'))
    if (el.scrollWidth > el.clientWidth + 1) console.error('too wide: ' + el.outerHTML.slice(0, 80));
  if (sheet.scrollHeight > sheet.clientHeight + 1) console.error('the sheet overflows by ' + (sheet.scrollHeight - sheet.clientHeight) + ' px');
  window.printReady = true;`;

const page = (title: string, size: Size, cls: string, body: string, style: Style = 'cartell'): string => `<!doctype html>
<html lang="ca">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<link rel="stylesheet" href="/${HERE}/poster.css">${style === 'app' ? `\n<link rel="stylesheet" href="/${HERE}/app.css">` : ''}
<style>@page { size: ${size} portrait; }</style>
</head>
<body>
<section class="sheet ${style} ${cls}${size === 'A4' ? ' a4' : ''}">${body}
</section>
<script type="module">${CHECKS}
</script>
</body>
</html>
`;

async function barra(size: Size, style: Style = 'cartell'): Promise<string> {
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
  return page('Preus barra · 3a Quina Quina!', size, 'barra', `
  <header class="head" data-symbol-mm="${qr.symbolMm.toFixed(3)}" data-gap-mm="${String(HEAD_GAP_MM)}" style="--qr-symbol: ${qr.symbolMm.toFixed(3)}mm; --qr-quiet: ${(QUIET_MODULES * QR_MODULE_MM).toFixed(3)}mm">
    <div class="words">
      <h1 class="title k"><span>Preus</span> <span>barra</span></h1>
      <p class="order"><span class="say">Escaneja i demana des del mòbil</span>${ARROW}</p>
    </div>
    ${qr.svg}
  </header>
  <div class="menu">${groups.join('')}
  </div>`, style);
}

/** The QR to order from the phone: the mapping's link with the `menu` code. */
async function menuQr(): Promise<{ svg: string; url: string; version: number; size: number; symbolMm: number; totalMm: number }> {
  const mapping = JSON.parse(await readFile(join(ROOT, MAPPING), 'utf8')) as { link: string; codes: { code: string; kind: string }[] };
  const entry = mapping.codes.find((c) => c.code === MENU_CODE);
  if (entry?.kind !== 'menu') throw new Error(`${MAPPING}: no code ${MENU_CODE} of kind menu`);
  const url = mapping.link.replace('{code}', MENU_CODE);
  return { url, ...qrSvg({ text: url, moduleMm: QR_MODULE_MM, id: MENU_CODE }) };
}

async function cartrons(size: Size): Promise<string> {
  const perQuina = NORMAL.priceCents;
  const start = perQuina * REGULAR_QUINES;
  const MAX_BAR_MM = 118;
  const quina = (n: number, row: number) => {
    const cents = perQuina * (REGULAR_QUINES - n + 1);
    const w = ((cents / start) * MAX_BAR_MM).toFixed(2);
    return `
    <div class="q" style="grid-row: ${String(row)}">Quina ${String(n)}</div>
    <div class="bar" style="grid-row: ${String(row)}"><i style="width: ${w}mm; background: ${NORMAL.color}"></i><b class="k">${nums(euros(cents))}</b></div>`;
  };
  const face = (side: number, row: number) =>
    `<div class="face" style="grid-row: ${String(row)} / span 5; background: ${NORMAL.color}"><span class="lab">Cara</span><span class="num">${String(side)}</span></div>`;
  const band = async (name: string, row: number) =>
    `<div class="band" style="grid-row: ${String(row)}; background: ${ESPECIAL.color}">${await especialSticker()}<span class="q">${esc(name)}</span><span class="who lab">Cartró especial</span></div>`;
  const rows = [
    face(1, 1),
    ...[1, 2, 3, 4, 5].map((n) => quina(n, n)),
    await band('Quina del Desgraciat', 6),
    `<div class="break lab" style="grid-row: 7"><span>Descans</span></div>`,
    face(2, 8),
    ...[6, 7, 8, 9, 10].map((n) => quina(n, n + 2)),
    await band('Quina Especial', 13),
  ];
  return page('Preus cartrons · 3a Quina Quina!', size, 'cartrons', `
  <h1 class="title k">Preus cartrons</h1>
  <div class="kind normal">
    ${await normalSticker()}
    <div><h2 class="lab">Cartró normal</h2><p>Juga totes les quines que queden: com més tard, més barat.</p></div>
  </div>
  <div class="night">${rows.join('')}
  </div>
  <div class="kind especial">
    ${await especialSticker()}
    <div><h2 class="lab">Cartró especial</h2><p>Quina del Desgraciat i Quina Especial</p></div>
    <div class="price k">${nums(euros(ESPECIAL.priceCents))}</div>
  </div>`);
}

await mkdir(join(ROOT, OUT, 'src'), { recursive: true });
const jobs: Promise<void>[] = [];
const POSTERS: [string, (size: Size) => Promise<string>, readonly Size[]][] = [
  ['preus-barra', (size) => barra(size), SIZES],
  ['preus-cartrons', cartrons, SIZES],
  /** The bar's poster in the player app's look, for the user to compare (9 Dec). */
  ['preus-barra-app', (size) => barra(size, 'app'), ['A3']],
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
  `the bar's QR: ${qr.url}, version ${String(qr.version)} (${String(qr.size)} modules), H, module ${String(QR_MODULE_MM)} mm on the A3: ` +
    `symbol ${qr.symbolMm.toFixed(1)} mm, ${qr.totalMm.toFixed(1)} mm with the quiet zone (× 210/297 on the A4)\n`,
);
