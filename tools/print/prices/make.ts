// Builds the two price posters that hang at the bar, the bar's (menu.json) and the cards' (apps/cards/src/config.ts:
// each type's paper colour and price), each at A3 and A4 portrait, as print-ready PDFs with PNG previews
// (tools/print/prices/README.md). Writes the pages to temp/print-2026/src/, then renders them with tools/print/render.ts.
//
//   node tools/print/prices/make.ts
import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { CARD_TYPES } from '../../../apps/cards/src/config.ts';

const run = promisify(execFile);
const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const HERE = 'tools/print/prices';
const OUT = 'temp/print-2026';
const SIZES = ['A3', 'A4'] as const;
type Size = (typeof SIZES)[number];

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

const mark = async (): Promise<string> => `
  <footer class="mark">
    <div class="t"><b class="k">3a QUINA QUINA!</b><span>Diumenge 27 de desembre · Begur</span></div>
    ${await svg('logo-barrakudes.svg', {}, 'logo')}
  </footer>`;

/** The page's own checks, run before it says it's ready: every font face loaded, nothing closer than 10 mm to the
 * paper's edge, no line wider than its box. A problem is a console error, which stops render.ts. */
const CHECKS = `
  const sheet = document.querySelector('.sheet');
  const faces = [...document.fonts];
  const loaded = await Promise.allSettled(faces.map((f) => f.load()));
  loaded.forEach((r, i) => { if (r.status !== 'fulfilled') console.error('font failed: ' + faces[i].family + ' ' + faces[i].weight); });
  await document.fonts.ready;
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  const box = sheet.getBoundingClientRect();
  const perMm = box.width / (sheet.classList.contains('a4') ? 210 : 297);
  const safe = 10 * perMm;
  for (const el of sheet.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    if (r.left < box.left + safe - 0.5 || r.top < box.top + safe - 0.5 || r.right > box.right - safe + 0.5 || r.bottom > box.bottom - safe + 0.5)
      console.error('closer than 10 mm to the edge: ' + el.outerHTML.slice(0, 80));
  }
  for (const el of sheet.querySelectorAll('.line, .q, .bar, .band, .kind, .mark, .price, .title, .head'))
    if (el.scrollWidth > el.clientWidth + 1) console.error('too wide: ' + el.outerHTML.slice(0, 80));
  if (sheet.scrollHeight > sheet.clientHeight + 1) console.error('the sheet overflows by ' + (sheet.scrollHeight - sheet.clientHeight) + ' px');
  window.printReady = true;`;

const page = (title: string, size: Size, cls: string, body: string): string => `<!doctype html>
<html lang="ca">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<link rel="stylesheet" href="/${HERE}/poster.css">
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
    groups.push(`<h2 class="grp lab">${esc(g.name)}</h2>${rows.join('')}`);
  }
  return page('La barra · 3a Quina Quina!', size, 'barra', `
  <header class="head">
    <h1 class="title k">La barra</h1>
    <div class="stamp k">Servei a taula</div>
    <p class="lead">Demana des de la taula amb l’app i t’ho portem.<br>Pots pagar en efectiu o amb targeta.</p>
  </header>
  <div class="menu">${groups.join('')}
  </div>${await mark()}`);
}

async function cartrons(size: Size): Promise<string> {
  const perQuina = NORMAL.priceCents;
  const start = perQuina * REGULAR_QUINES;
  const MAX_BAR_MM = 128;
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
  return page('Els cartrons · 3a Quina Quina!', size, 'cartrons', `
  <h1 class="title k">Els cartrons</h1>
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
  </div>${await mark()}`);
}

await mkdir(join(ROOT, OUT, 'src'), { recursive: true });
const jobs: Promise<void>[] = [];
for (const [name, build] of [['preus-barra', barra], ['preus-cartrons', cartrons]] as const) {
  for (const size of SIZES) {
    const html = `${OUT}/src/${name}-${size}.html`;
    const pdf = `${OUT}/${name}-${size}.pdf`;
    await writeFile(join(ROOT, html), await build(size));
    jobs.push(
      (async () => {
        await run('node', ['tools/print/render.ts', html, pdf], { cwd: ROOT });
        await run('uv', ['run', '-q', '--with', 'pypdfium2', '--with', 'pillow', 'python', '-I', 'tools/print/preview.py', pdf, `${OUT}/preview`, '--dpi', '60'], { cwd: ROOT });
        process.stdout.write(`${pdf}\n`);
      })(),
    );
  }
}
await Promise.all(jobs);
