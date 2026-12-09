// The QR cards for the venue (tools/print/qr/README.md): one A6 card per code of data/editions/2026.qr.json, four to an
// A4 portrait sheet with no gutters (two guillotine cuts per sheet), in the mapping's order, in the player app's type
// (Londrina Solid, Nunito) in plain black on white. Every QR is version 6, error correction H (../qr-svg.ts), bare on the
// paper with its 4-module quiet zone. Two layouts, for the user to pick one (the other then goes):
// - `main`: «TAULA» over the table's number, centred; the QR; under it, two things the app does, each with the menu's
//   drawing (the card: «Quina cançó sona» / «i els teus cartrons»; the bar's glass: «Demana i» / «t’ho portem»).
// - `minimal`: «TAULA», the number, the QR, then the number and «TAULA» again turned 180°, so both sides of a long table
//   read it the right way up. Nothing else.
// The bar's cards say «BARRA» (no title: the word says what it is); a spare has an empty field to write the place on.
//
//   node tools/print/qr/make.ts
//
// Writes temp/print-2026/qr-taules-A4.{html,pdf} (main) and qr-taules-minimal-A4.{html,pdf}, previews in
// temp/print-2026/preview/, and runs check.py on each (every QR decodes to its code's link at its card's place, its quiet
// zone is white, the fonts are embedded, nothing prints within 8 mm of a card's edge); it stops if either fails.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { qrSvg as printedQr, QUIET_MODULES as QUIET } from '../qr-svg.ts';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const MAPPING = 'data/editions/2026.qr.json';
const OUT_DIR = 'temp/print-2026';
const ASSETS = '/tools/print/assets';

type Layout = 'main' | 'minimal';
const LAYOUTS: Record<Layout, { name: string; title: string }> = {
  main: { name: 'qr-taules-A4', title: 'Quina 2026: els QR de les taules' },
  minimal: { name: 'qr-taules-minimal-A4', title: 'Quina 2026: els QR de les taules (mínim)' },
};

/** Every QR's version: the longest link (`…/26/t/extra-4`, 46 bytes) needs 6 at H; all cards share it, so one size. */
const QR_VERSION = 6;
/** A module's printed size, mm: 41 modules make a 57.4 mm symbol, plus the 4-module quiet zone round it. */
const MODULE_MM = 1.4;

/** The app's colours (packages/ui/tokens.css). */
const C = {
  ink: '#17132b',
  white: '#ffffff',
  gold: '#ffc531',
  goldLight: '#ffe08a',
  orange: '#ff8200',
  cyanFaint: '#e6f7ff',
  pink: '#ff4fa3',
};

/** The kinds that get a card; any other (`menu`: the bar's price poster's QR, prices/make.ts) is printed elsewhere. */
const CARD_KINDS = ['table', 'bar', 'spare'] as const;
type CardKind = (typeof CARD_KINDS)[number];
const KINDS = [...CARD_KINDS, 'menu'] as const;

interface Code {
  code: string;
  kind: (typeof KINDS)[number];
  label?: string | null;
  tableId?: string;
}
interface Mapping {
  link: string;
  codes: Code[];
}
type CardCode = Code & { kind: CardKind };

const mapping = JSON.parse(await readFile(join(ROOT, MAPPING), 'utf8')) as Mapping;
for (const c of mapping.codes) {
  if (!(KINDS as readonly string[]).includes(c.kind)) throw new Error(`${MAPPING}: ${c.code} has an unknown kind ${String(c.kind)}`);
}
const isCard = (c: Code): c is CardCode => (CARD_KINDS as readonly string[]).includes(c.kind);
/** The codes that get a card, in the mapping's order (check.py picks the same ones). */
const cardCodes = mapping.codes.filter(isCard);
const kinds = cardCodes.map((c) => c.kind);
if (kinds.some((k, i) => i > 0 && CARD_KINDS.indexOf(k) < CARD_KINDS.indexOf(kinds[i - 1] ?? 'table'))) {
  throw new Error(`${MAPPING}: the codes should run tables, then bars, then spares (the cards' order)`);
}
if (new Set(mapping.codes.map((c) => c.code)).size !== mapping.codes.length) throw new Error(`${MAPPING}: a code repeats`);
for (const c of mapping.codes) {
  if (c.kind === 'table' && (c.label !== c.code.toUpperCase() || c.tableId === undefined)) {
    throw new Error(`${MAPPING}: table ${c.code} should have the label ${c.code.toUpperCase()} and a tableId`);
  }
  if (c.kind === 'bar' && c.label === undefined) throw new Error(`${MAPPING}: ${c.code} has no label`);
  if (!/^[a-z0-9-]+$/.test(c.code)) throw new Error(`${MAPPING}: ${c.code} isn't a lowercase code`);
}

const linkOf = (code: string): string => mapping.link.replace('{code}', code);

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${String(c.charCodeAt(0))};`);
}

/** The card's QR (tools/print/qr-svg.ts): every card the same version and size. */
function qrSvg(code: string): { svg: string; version: number; size: number } {
  return printedQr({ text: linkOf(code), moduleMm: MODULE_MM, id: code, version: QR_VERSION });
}

/**
 * The «Barra» corner's sticker: the glass with a straw and a lemon slice (packages/ui/icons/StickerIcon.svelte,
 * `glass-straw`, and sticker.css), its colours resolved from the tokens and its ink a fixed width for this size.
 */
function glassSticker(cls: string): string {
  const GLASS = 'M12.5 16h23l-2.6 25.4a2.6 2.6 0 0 1-2.6 2.4H17.7a2.6 2.6 0 0 1-2.6-2.4Z';
  const DRINK = 'M13.1 22h21.8l-2 19.4a2.6 2.6 0 0 1-2.6 2.4H17.7a2.6 2.6 0 0 1-2.6-2.4Z';
  const STRAW = 'M28.6 24L31.2 8.4L38 4.6';
  const L = { cx: 12.6, cy: 15.2, r: 6.4 };
  const silhouette = (fill: string, width: number, strawWidth: number): string =>
    `<g fill="${fill}" stroke="${fill}" stroke-width="${String(width)}" stroke-linejoin="round" stroke-linecap="round">` +
    `<path d="${GLASS}"/><circle cx="${String(L.cx)}" cy="${String(L.cy)}" r="${String(L.r)}"/>` +
    `<path d="${STRAW}" fill="none" stroke-width="${String(strawWidth)}"/></g>`;
  return `<svg class="${cls}" viewBox="-2 -2 52 52" aria-hidden="true">
    ${silhouette(C.ink, 8.5, 11.6)}${silhouette(C.white, 5, 8.2)}
    <g stroke="${C.ink}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">
      <path d="${STRAW}" fill="none" stroke-width="5.6"/>
      <path d="${STRAW}" fill="none" stroke="${C.pink}" stroke-width="2.8"/>
      <path d="${GLASS}" fill="${C.cyanFaint}" stroke="none"/>
      <path d="${DRINK}" fill="${C.orange}" stroke="none"/>
      <path d="M13.1 22h21.8l-.3 3.2H13.4Z" fill="${C.goldLight}" stroke="none"/>
      <path d="${GLASS}" fill="none"/>
      <path d="M16.4 27.5v11" fill="none" stroke="rgb(255 255 255 / 0.7)"/>
      <circle cx="${String(L.cx)}" cy="${String(L.cy)}" r="${String(L.r)}" fill="${C.gold}"/>
      <circle cx="${String(L.cx)}" cy="${String(L.cy)}" r="${String(L.r - 2.2)}" fill="${C.goldLight}" stroke="none"/>
      <path d="M${String(L.cx)} ${String(L.cy)}v-4.2M${String(L.cx)} ${String(L.cy)}l3.6 2.1M${String(L.cx)} ${String(L.cy)}l-3.6 2.1" fill="none" stroke="#fff" stroke-width="1.2"/>
    </g>
  </svg>`;
}

// ---- A card ----

/** The head: «TAULA» over the number (a table), «BARRA» alone (the bar), or a field to write on (a spare). */
function head(entry: CardCode, flip: boolean): string {
  const cls = flip ? 'head head--flip' : 'head';
  if (entry.kind === 'spare') return `<div class="${cls}"><div class="write" aria-label="Escriu-hi el lloc"></div></div>`;
  const title = entry.kind === 'table' ? `<p class="title">Taula</p>` : '';
  const label = escapeHtml((entry.label ?? '').toUpperCase());
  return `<div class="${cls}">${title}<div class="label-room"><h1 class="label"><span>${label}</span></h1></div></div>`;
}

/** Under the QR (main): what the app does, each with the menu's own drawing, in two lines each. */
const UNDER = `<div class="under">
    <div class="item"><img class="item__art" src="${ASSETS}/product-cartro-normal.svg" alt=""><p>Quina cançó sona<br>i els teus cartrons</p></div>
    <div class="item">${glassSticker('item__art')}<p>Demana i<br>t’ho portem</p></div>
  </div>`;

function card(entry: CardCode, layout: Layout): string {
  const { svg } = qrSvg(entry.code);
  const qr = `<div class="qr-spot">${svg}</div>`;
  const body = layout === 'main' ? `${head(entry, false)}${qr}${UNDER}` : `${head(entry, false)}${qr}${head(entry, true)}`;
  return `<section class="card card--${layout} ${entry.kind}" data-code="${escapeHtml(entry.code)}">${body}</section>`;
}

// ---- The page ----

const FONTS = '/node_modules/@fontsource';
const CSS = `
  @font-face { font-family: 'Londrina Solid'; font-weight: 900; src: url('${FONTS}/londrina-solid/files/londrina-solid-latin-900-normal.woff2') format('woff2'); font-display: block; }
  @font-face { font-family: 'Nunito'; font-weight: 800; src: url('${FONTS}/nunito/files/nunito-latin-800-normal.woff2') format('woff2'); font-display: block; }
  @font-face { font-family: 'Nunito'; font-weight: 900; src: url('${FONTS}/nunito/files/nunito-latin-900-normal.woff2') format('woff2'); font-display: block; }

  @page { size: A4 portrait; margin: 0; }
  :root { --ink: ${C.ink}; --safe: 9mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: 'Nunito', sans-serif; font-weight: 800; color: var(--ink); background: #fff;
    -webkit-print-color-adjust: exact; print-color-adjust: exact; }

  .sheet { position: relative; width: 210mm; height: 297mm; display: grid; grid-template-columns: 105mm 105mm;
    grid-template-rows: 148.5mm 148.5mm; break-after: page; overflow: hidden; }
  .sheet:last-child { break-after: auto; }
  .guides { position: absolute; inset: 0; width: 210mm; height: 297mm; pointer-events: none; }
  .guides .cut { stroke: #c9c9c9; stroke-width: 0.2; }
  .guides .tick { stroke: var(--ink); stroke-width: 0.3; }

  /* A card: everything inside the safe inset (copy-shop printers can't print to the edge; cuts drift a little). */
  .card { position: relative; padding: var(--safe); display: grid; justify-items: center;
    width: 105mm; height: 148.5mm; overflow: hidden; background: #fff; }
  .card--main { grid-template-rows: 33mm auto 1fr; }
  /* minimal: the two heads share what the QR leaves, the same each side */
  .card--minimal { grid-template-rows: 1fr auto 1fr; }

  /* The head: a small spaced title, then the number big, centred, in plain black (the app's Londrina, no outline). */
  .head { width: 100%; height: 100%; display: grid; grid-template-rows: auto 1fr; justify-items: center;
    padding-bottom: 3mm; }
  .card--minimal .head { padding-block: 2.5mm; }
  .head--flip { rotate: 180deg; }
  .title { margin: 0; font-weight: 900; font-size: 10pt; line-height: 1; letter-spacing: 0.32em; margin-right: -0.32em;
    text-transform: uppercase; }
  /* (always the second row, so the bar's number, with no title over it, still gets the whole head) */
  .label-room { grid-row: 2; width: 100%; min-height: 0; display: flex; align-items: end; justify-content: center; }
  .label { margin: 0; font: 900 10px/0.8 'Londrina Solid', sans-serif; color: var(--ink); letter-spacing: 0.01em;
    white-space: nowrap; }
  .label span { display: inline-block; }
  /* A spare's place, written by hand on the night: an empty field. */
  .write { grid-row: 1 / -1; align-self: end; width: 64mm; height: 17mm; border: 0.6mm solid var(--ink); border-radius: 3mm; }

  /* The QR, bare on the paper: its quiet zone is the page's white. */
  .qr-spot { display: block; }
  .qr { display: block; }

  /* main: two things the app does, side by side, each a drawing over two lines */
  .under { width: 100%; display: grid; grid-template-columns: 1fr 1fr; column-gap: 3mm; align-content: center;
    padding-top: 1mm; }
  .item { display: grid; justify-items: center; row-gap: 1.6mm; text-align: center; }
  .item__art { width: 13mm; height: 13mm; display: block; }
  .item p { margin: 0; font-weight: 900; font-size: 10.5pt; line-height: 1.15; white-space: nowrap; }
`;

/** Fits each number to its room, then checks every card's contents keep the safe inset, then says it's ready. */
const SCRIPT = `
  const MM = 96 / 25.4;
  const SAFE_MM = 8;
  const problems = [];
  await document.fonts.ready;
  for (const face of ['900 10px "Londrina Solid"', '800 10px Nunito', '900 10px Nunito']) {
    await document.fonts.load(face, 'A1');
    if (!document.fonts.check(face, 'A1')) problems.push('font not loaded: ' + face);
  }
  await Promise.all([...document.images].map((img) => img.decode().catch(() => problems.push('image failed: ' + img.src))));
  for (const label of document.querySelectorAll('.label')) {
    const room = label.parentElement.getBoundingClientRect();
    label.style.fontSize = '100px';
    const width = label.querySelector('span').getBoundingClientRect().width;
    // As wide as its room, its capitals (0.722 em) no taller than it: the line box (0.8 em) holds just them, and 1.2 mm
    // is left over them for a round letter's overshoot (a «C» rises past the capitals).
    label.style.fontSize = Math.min(100 * room.width / width * 0.97, (room.height / MM - 1.2) / 0.8 * MM) + 'px';
  }
  for (const card of document.querySelectorAll('.card')) {
    const box = card.getBoundingClientRect();
    const qr = card.querySelector('.qr').getBoundingClientRect();
    for (const el of card.querySelectorAll('*')) {
      if (el.closest('svg') !== null && el.tagName.toLowerCase() !== 'svg') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const gaps = [r.left - box.left, r.top - box.top, box.right - r.right, box.bottom - r.bottom].map((g) => g / MM);
      if (Math.min(...gaps) < SAFE_MM - 0.01) problems.push(card.dataset.code + ': ' + (el.getAttribute('class') ?? el.tagName) + ' is ' + Math.min(...gaps).toFixed(2) + ' mm from the edge');
      // Nothing overlaps the QR's box (its quiet zone included), and the words keep 1.5 mm off it.
      if (el.matches('.label, .title, .write, .item') && r.bottom > qr.top - 1.5 * MM && r.top < qr.bottom + 1.5 * MM) {
        problems.push(card.dataset.code + ': ' + el.className + ' comes within 1.5 mm of the QR');
      }
    }
    for (const el of card.querySelectorAll('.label, .item p')) {
      if (el.scrollWidth > el.clientWidth + 1) problems.push(card.dataset.code + ': ' + el.className + ' overflows');
    }
  }
  if (problems.length > 0) console.error(problems.join('\\n'));
  window.printReady = true;
`;

function guides(): string {
  const tick = 7;
  return `<svg class="guides" viewBox="0 0 210 297" aria-hidden="true">
    <line class="cut" x1="105" x2="105" y1="0" y2="297"/><line class="cut" x1="0" x2="210" y1="148.5" y2="148.5"/>
    <line class="tick" x1="105" x2="105" y1="0" y2="${String(tick)}"/><line class="tick" x1="105" x2="105" y1="${String(297 - tick)}" y2="297"/>
    <line class="tick" x1="0" x2="${String(tick)}" y1="148.5" y2="148.5"/><line class="tick" x1="${String(210 - tick)}" x2="210" y1="148.5" y2="148.5"/>
  </svg>`;
}

function page(layout: Layout): string {
  const sheets: string[] = [];
  for (let i = 0; i < cardCodes.length; i += 4) {
    const cards = cardCodes
      .slice(i, i + 4)
      .map((c) => card(c, layout))
      .join('\n');
    sheets.push(`<div class="sheet">${cards}${guides()}</div>`);
  }
  return `<!DOCTYPE html>
<html lang="ca">
<head>
<meta charset="utf-8">
<title>${LAYOUTS[layout].title}</title>
<!-- Written by tools/print/qr/make.ts from ${MAPPING}: don't edit, rebuild. -->
<style>${CSS}</style>
</head>
<body>
${sheets.join('\n')}
<script type="module">${SCRIPT}</script>
</body>
</html>
`;
}

const run = (cmd: string, cmdArgs: string[]): void => {
  execFileSync(cmd, cmdArgs, { cwd: ROOT, stdio: 'inherit' });
};
await mkdir(join(ROOT, OUT_DIR, 'preview'), { recursive: true });
const { version, size } = qrSvg(cardCodes[0]?.code ?? '');
process.stdout.write(
  `${String(cardCodes.length)} cards, ${String(Math.ceil(cardCodes.length / 4))} sheets per layout; QR version ${String(version)} ` +
    `(${String(size)} modules), H, module ${String(MODULE_MM)} mm, symbol ${(size * MODULE_MM).toFixed(2)} mm ` +
    `(${((size + 2 * QUIET) * MODULE_MM).toFixed(2)} mm with the quiet zone)\n`,
);
for (const layout of Object.keys(LAYOUTS) as Layout[]) {
  const pagePath = `${OUT_DIR}/${LAYOUTS[layout].name}.html`;
  const pdfPath = `${OUT_DIR}/${LAYOUTS[layout].name}.pdf`;
  process.stdout.write(`\n== ${layout}\n`);
  await writeFile(join(ROOT, pagePath), page(layout));
  run(process.execPath, ['tools/print/render.ts', pagePath, pdfPath]);
  run('uv', ['run', '--quiet', '--with', 'pypdfium2', '--with', 'pillow', 'python', '-I', 'tools/print/preview.py', pdfPath, `${OUT_DIR}/preview`, '--dpi', '60']);
  run('uv', [
    'run', '--quiet', '--with', 'zxing-cpp', '--with', 'pypdfium2', '--with', 'pillow', '--with', 'pypdf',
    'python', '-I', 'tools/print/qr/check.py', pdfPath, MAPPING,
  ]);
}
