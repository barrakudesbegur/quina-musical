// The QR cards for the venue (tools/print/qr/README.md): one A6 card per code of data/editions/2026.qr.json, four to an
// A4 portrait sheet with no gutters (two guillotine cuts per sheet), in the mapping's order. The look is the player
// app's (packages/ui), on white paper: a table's label big in Londrina Solid, gold with the ink outline and drop of the
// app's titles («BARRA» for the bar's; a blank field to write the place on for a spare); the QR on the app's white QR
// panel (qr-block.css) with the sitting nino on its corner, as the projector shows the app's QR before the Game; under
// it, `UNDER_QR`'s content, in Nunito. Every QR is version 6, error correction H (../qr-svg.ts).
//
//   node tools/print/qr/make.ts            the cards: temp/print-2026/qr-taules-A4.{html,pdf}, checked by check.py
//   node tools/print/qr/make.ts --options  the comparison sheet of the under-QR options: temp/print-2026/qr-options.pdf
//
// Previews go to temp/print-2026/preview/. The cards' build stops if check.py fails (every QR decodes to its code's link
// at its card's place, its quiet zone is white, the fonts are embedded, nothing prints within 8 mm of a card's edge).
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { LINE_ICONS, pathOf, type IconPath } from '../../../packages/ui/icons/line.ts';
import { qrSvg as printedQr, QUIET_MODULES as QUIET } from '../qr-svg.ts';

/** What goes under the QR (the user, 9 Dec: "change the content under the qr"): one of the three options. */
type UnderQr = 'a' | 'b' | 'c';
const UNDER_QR: UnderQr = 'b';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const MAPPING = 'data/editions/2026.qr.json';
const OUT_DIR = 'temp/print-2026';
const NAME = 'qr-taules-A4';
const OPTIONS_NAME = 'qr-options';

/** Every QR's version: the longest link (`…/26/t/extra-4`, 46 bytes) needs 6 at H; all cards share it, so one size. */
const QR_VERSION = 6;
/** A module's printed size, mm: 41 modules make a 57.4 mm symbol, plus the 4-module quiet zone round it. */
const MODULE_MM = 1.4;

/** The app's colours (packages/ui/tokens.css). */
const C = {
  ink: '#17132b',
  white: '#ffffff',
  snow: '#fff6e5',
  snowEdge: '#e8d9bc',
  gold: '#ffc531',
  goldEdge: '#c98a00',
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

const { values: args } = parseArgs({ options: { options: { type: 'boolean', default: false } } });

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

/** The card's QR (tools/print/qr-svg.ts): every card the same version and size. `id` is unique on the page. */
function qrSvg(code: string, id = code): { svg: string; version: number; size: number } {
  return printedQr({ text: linkOf(code), moduleMm: MODULE_MM, id, version: QR_VERSION });
}

// ---- The app's drawings, for paper ----

/** A line icon from the app's registry (packages/ui/icons/line.ts), its ink a text stem's (icons.css: .155em). */
function lineIcon(name: keyof typeof LINE_ICONS, cls: string): string {
  const parts = LINE_ICONS[name] as readonly IconPath[];
  const paths = parts.map((p) => {
    const solid = typeof p !== 'string' && (p.part === 'solid' || p.part === 'inkSolid');
    const filled = typeof p !== 'string' && p.part === 'fill';
    const transform = typeof p !== 'string' && p.transform !== undefined ? ` transform="${p.transform}"` : '';
    return `<path d="${pathOf(p)}"${transform} class="${solid ? 'solid' : filled ? 'filled' : 'line'}"/>`;
  });
  return `<svg class="line-icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${paths.join('')}</svg>`;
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
  const ink = 2.4;
  return `<svg class="${cls}" viewBox="-2 -2 52 52" aria-hidden="true">
    ${silhouette(C.ink, 8.5, 11.6)}${silhouette(C.white, 5, 8.2)}
    <g stroke="${C.ink}" stroke-width="${String(ink)}" stroke-linejoin="round" stroke-linecap="round">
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

/**
 * A card drawn small, as the phone's card tile (packages/ui/components/card-tile.css): the paper piece with its ink
 * outline and hard drop, a gold header (the first card colour, corn), and the map of cells, some marked in gold.
 */
function cardTile(cls: string): string {
  const marked = new Set([0, 2, 5, 6, 9, 11]);
  const cells: string[] = [];
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      const i = r * 4 + c;
      cells.push(`<rect x="${String(5 + c * 10)}" y="${String(17 + r * 9.4)}" width="8" height="7.6" rx="1.8" fill="${marked.has(i) ? C.gold : C.white}" stroke="${C.ink}" stroke-width="1.3"/>`);
    }
  }
  return `<svg class="${cls}" viewBox="-1 -1 52 50" aria-hidden="true">
    <rect x="1" y="3" width="48" height="43" rx="6" fill="${C.ink}"/>
    <rect x="1" y="1" width="48" height="43" rx="6" fill="${C.snow}"/>
    <path d="M1 7a6 6 0 0 1 6-6h36a6 6 0 0 1 6 6v6H1Z" fill="${C.gold}"/>
    <path d="M1 13h48" stroke="${C.ink}" stroke-width="2"/>
    <rect x="1" y="1" width="48" height="43" rx="6" fill="none" stroke="${C.ink}" stroke-width="2.2"/>
    ${cells.join('')}
  </svg>`;
}

/** The app's NumberDisc (number-disc.css): a paper disc with an ink line and its own edge, the figure in Londrina. */
function disc(n: number): string {
  return `<span class="disc"><span>${String(n)}</span></span>`;
}

// ---- What goes under the QR ----

interface Under {
  /** For the comparison sheet: what the option is, in a few words. */
  title: string;
  html: (entry: CardCode) => string;
}

const UNDER: Record<UnderQr, Under> = {
  a: {
    title: 'Una sola crida',
    html: (e) =>
      e.kind === 'table'
        ? `<p class="cta">Escaneja i demana:<br>t’ho portem a la taula!</p>`
        : `<p class="cta">Escaneja i obre<br>l’app de la Quina!</p>`,
  },
  b: {
    title: 'El que fa l’app, amb les seves icones',
    html: () => `<div class="duo">
        <div class="duo__item">${cardTile('duo__art')}<p>Els teus cartrons al mòbil</p></div>
        <div class="duo__item">${glassSticker('duo__art')}<p>Demana i t’ho portem</p></div>
      </div>`,
  },
  c: {
    title: 'Tres passos, i la pista de la taula',
    html: (e) => `<div class="steps">
        <div class="step">${disc(1)}${lineIcon('qr-code', 'step__icon')}<p>Escaneja</p></div>
        <div class="step">${disc(2)}${lineIcon('glass', 'step__icon')}<p>Demana</p></div>
        <div class="step">${disc(3)}${lineIcon('tray-hand', 'step__icon')}<p>T’ho portem</p></div>
      </div>${e.kind === 'table' ? `<p class="hint">Ja tens l’app? Tria la taula <b>${escapeHtml(e.label ?? '')}</b>.</p>` : ''}`,
  },
};

// ---- A card ----

function card(entry: CardCode, under: UnderQr, qrId = entry.code): string {
  const { svg } = qrSvg(entry.code, qrId);
  const top =
    entry.kind === 'spare'
      ? `<div class="write" aria-label="Escriu-hi el lloc"></div>`
      : `<h1 class="label"><span>${escapeHtml((entry.label ?? '').toUpperCase())}</span></h1>`;
  return `<section class="card ${entry.kind}" data-code="${escapeHtml(entry.code)}">
    <div class="top">${top}</div>
    <div class="qr-spot">
      <div class="qr-block">${svg}</div>
      <img class="nino" src="/packages/ui/assets/ninos/nino-sentat.svg" alt="">
    </div>
    <div class="under under--${under}">${UNDER[under].html(entry)}</div>
  </section>`;
}

// ---- The page ----

const FONTS = '/node_modules/@fontsource';
const CSS = `
  @font-face { font-family: 'Londrina Solid'; font-weight: 400; src: url('${FONTS}/londrina-solid/files/londrina-solid-latin-400-normal.woff2') format('woff2'); font-display: block; }
  @font-face { font-family: 'Londrina Solid'; font-weight: 900; src: url('${FONTS}/londrina-solid/files/londrina-solid-latin-900-normal.woff2') format('woff2'); font-display: block; }
  @font-face { font-family: 'Nunito'; font-weight: 800; src: url('${FONTS}/nunito/files/nunito-latin-800-normal.woff2') format('woff2'); font-display: block; }
  @font-face { font-family: 'Nunito'; font-weight: 900; src: url('${FONTS}/nunito/files/nunito-latin-900-normal.woff2') format('woff2'); font-display: block; }

  :root { --ink: ${C.ink}; --gold: ${C.gold}; --snow: ${C.snow}; --snow-edge: ${C.snowEdge}; --safe: 9mm; }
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
  .card { position: relative; padding: var(--safe); display: grid; grid-template-rows: 33mm auto 1fr;
    width: 105mm; height: 148.5mm; overflow: hidden; background: #fff; }

  /* The label: the app's outlined title (apps/player/player.css): Londrina 900 capitals, an ink stroke painted under
     the fill, a hard ink drop. Gold, the app's titles' accent. It leaves the top right to the nino. */
  .top { position: relative; z-index: 1; display: flex; align-items: end; padding: 0 21mm 3.5mm 2mm; }
  .label { margin: 0; width: 100%; font: 900 10px/0.8 'Londrina Solid', sans-serif; color: var(--gold);
    letter-spacing: 0.01em; white-space: nowrap; -webkit-text-stroke: 0.06em var(--ink); paint-order: stroke fill;
    text-shadow: 0 0.045em 0 var(--ink); }
  .label span { display: inline-block; }
  /* A spare's place, written by hand on the night: an empty field, as the app's «Un altre lloc». */
  .write { width: 100%; height: 17mm; border: 0.7mm solid var(--ink); border-radius: 3mm; background: #fff;
    box-shadow: inset 0 -1.2mm 0 var(--snow); }

  /* The app's QR panel (packages/ui/components/qr-block.css): pure white, the QR's own paper, an ink border and a
     hard ink drop. The quiet zone is the QR's own white (4 modules), and half a module more before the border; the corner
     is rounded little enough that its curve stays outside the quiet zone's square too. */
  .qr-spot { position: relative; justify-self: center; }
  .qr-block { position: relative; z-index: 1; padding: 0.7mm; border: 0.9mm solid var(--ink); border-radius: 2.8mm;
    background: #fff; box-shadow: 0 1.6mm 0 var(--ink); }
  .qr { display: block; }
  /* The sitting nino on the panel's top-right corner, as the projector sits it before the Game (apps/stage/stage.css
     .before__sticker): its seat on the border, its drop included (the art's seat, rim included, is at y 563 of its
     -40…779 box), its legs over the panel's side (x 300 on, and 1 mm more for the line's wobble), so nothing of it
     reaches the quiet zone. */
  .nino { --h: 23mm; position: absolute; z-index: 2; height: var(--h); width: auto;
    right: calc(-1 * (538 - 300) / 819 * var(--h) - 1mm); top: calc(0.3mm - (563 + 40) / 819 * var(--h));
    filter: drop-shadow(0 0.8mm 0 rgb(23 19 43 / 0.55)); }

  .under { display: grid; align-content: center; justify-items: center; padding-top: 1.6mm; text-align: center; }
  .under p { margin: 0; }

  /* (a) one call to action */
  .cta { font-weight: 900; font-size: 16pt; line-height: 1.15; text-wrap: balance; }

  /* (b) the two things the app does, each with the app's own drawing */
  .duo { width: 100%; display: grid; grid-template-columns: 1fr 1fr; column-gap: 3mm; }
  .duo__item { display: grid; grid-template-columns: auto 1fr; align-items: center; column-gap: 2.5mm; text-align: start; }
  .duo__art { width: 14.5mm; height: 14.5mm; display: block; }
  .duo__item p { font-weight: 900; font-size: 11pt; line-height: 1.15; text-wrap: balance; }

  /* (c) three steps, numbered as the app numbers (NumberDisc) */
  .steps { width: 100%; display: grid; grid-template-columns: repeat(3, 1fr); column-gap: 2mm; }
  .step { display: grid; grid-template-columns: auto auto; justify-content: center; align-items: center; column-gap: 1mm;
    row-gap: 0.8mm; }
  .step__icon { width: 11.5mm; height: 11.5mm; display: block; }
  .step p { grid-column: 1 / -1; font-weight: 900; font-size: 10.5pt; line-height: 1.1; }
  .disc { width: 5.6mm; height: 5.6mm; border-radius: 50%; display: grid; place-items: center; align-self: start;
    background: var(--snow); border: 0.45mm solid var(--ink); box-shadow: inset 0 -0.6mm 0 var(--snow-edge); }
  .disc span { font: 400 9.5pt/1 'Londrina Solid', sans-serif; translate: 0 0.15mm; }
  .hint { margin-top: 2.2mm !important; font-weight: 800; font-size: 9.5pt; }
  .hint b { font-weight: 900; }

  .line-icon .line { fill: none; stroke: var(--ink); stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
  .line-icon .solid { fill: var(--ink); stroke: none; }
  .line-icon .filled { fill: var(--ink); stroke: var(--ink); stroke-width: 1.7; }

  /* The comparison sheet: the three options side by side, a little smaller than printed. */
  .compare { width: 297mm; height: 210mm; padding: 10mm 6mm 0; break-after: page; display: grid; grid-template-rows: auto 1fr; }
  .compare:last-child { break-after: auto; }
  .compare h2 { margin: 0 0 4mm; font: 900 13pt/1.2 'Nunito', sans-serif; }
  .compare__row { display: grid; grid-template-columns: repeat(3, 1fr); justify-items: center; align-items: start; }
  .compare__opt { display: grid; justify-items: center; row-gap: 2mm; }
  .compare__opt h3 { margin: 0; font: 900 22pt/1 'Nunito', sans-serif; }
  .compare__opt small { font: 800 9pt/1.2 'Nunito', sans-serif; margin-top: -1mm; }
  .compare__opt .card { zoom: 0.9; outline: 0.25mm solid #bbb; }
`;

/** Fits each big label to its room, then checks every card's contents keep the safe inset, then says it's ready. */
const SCRIPT = `
  const MM = 96 / 25.4;
  const SAFE_MM = 8;
  const problems = [];
  await document.fonts.ready;
  for (const face of ['400 10px "Londrina Solid"', '900 10px "Londrina Solid"', '800 10px Nunito', '900 10px Nunito']) {
    await document.fonts.load(face, 'A1');
    if (!document.fonts.check(face, 'A1')) problems.push('font not loaded: ' + face);
  }
  await Promise.all([...document.images].map((img) => img.decode().catch(() => problems.push('image failed: ' + img.src))));
  for (const label of document.querySelectorAll('.label')) {
    const span = label.querySelector('span');
    const room = label.getBoundingClientRect().width;
    const rowMm = label.parentElement.getBoundingClientRect().height / MM - 3.5;
    label.style.fontSize = '100px';
    const width = span.getBoundingClientRect().width;
    // As wide as its room, its capitals (0.722 em) no taller than the row: the line box (0.8 em) holds just them, and
    // 1.2 mm is left over them for a round letter's overshoot and the ink stroke (a «C» rises past the capitals).
    label.style.fontSize = Math.min(100 * room / width * 0.97, (rowMm - 1.2) / 0.8 * MM) + 'px';
  }
  for (const card of document.querySelectorAll('.card')) {
    const box = card.getBoundingClientRect();
    // (The comparison sheet's cards are drawn smaller: only the real sheets' are measured against the safe inset.)
    for (const el of card.closest('.sheet') === null ? [] : card.querySelectorAll('*')) {
      if (el.closest('svg') !== null && el.tagName.toLowerCase() !== 'svg') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const gaps = [r.left - box.left, r.top - box.top, box.right - r.right, box.bottom - r.bottom].map((g) => g / MM);
      if (Math.min(...gaps) < SAFE_MM - 0.01) problems.push(card.dataset.code + ': ' + (el.getAttribute('class') ?? el.tagName) + ' is ' + Math.min(...gaps).toFixed(2) + ' mm from the edge');
    }
    for (const el of card.querySelectorAll('.under p, .label')) {
      if (el.scrollWidth > el.clientWidth + 1) problems.push(card.dataset.code + ': ' + el.className + ' overflows');
    }
    const under = card.querySelector('.under');
    if (under.scrollHeight > under.clientHeight + 1) problems.push(card.dataset.code + ': the content under the QR overflows');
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

function page(title: string, size: string, body: string): string {
  return `<!DOCTYPE html>
<html lang="ca">
<head>
<meta charset="utf-8">
<title>${title}</title>
<!-- Written by tools/print/qr/make.ts from ${MAPPING}: don't edit, rebuild. -->
<style>@page { size: ${size}; margin: 0; }${CSS}</style>
</head>
<body>
${body}
<script type="module">${SCRIPT}</script>
</body>
</html>
`;
}

const run = (cmd: string, cmdArgs: string[]): void => {
  execFileSync(cmd, cmdArgs, { cwd: ROOT, stdio: 'inherit' });
};
const preview = (pdfPath: string): void => {
  run('uv', ['run', '--quiet', '--with', 'pypdfium2', '--with', 'pillow', 'python', '-I', 'tools/print/preview.py', pdfPath, `${OUT_DIR}/preview`, '--dpi', '60']);
};
await mkdir(join(ROOT, OUT_DIR, 'preview'), { recursive: true });

if (args.options) {
  // One page per kind of card (a table, the bar, a spare), the three options side by side, labelled outside the cards.
  const samples = ['a1', 'bar-1', 'extra-1'].map((code) => cardCodes.find((c) => c.code === code));
  const pages = samples.map((entry) => {
    if (entry === undefined) throw new Error(`${MAPPING}: a sample code is missing`);
    const opts = (['a', 'b', 'c'] as const)
      .map((o) => `<div class="compare__opt"><h3>${o.toUpperCase()}</h3><small>${UNDER[o].title}</small>${card(entry, o, `${entry.code}-${o}`)}</div>`)
      .join('');
    return `<div class="compare"><h2>Els QR de les taules: què hi va sota el QR (${escapeHtml(entry.code)})</h2><div class="compare__row">${opts}</div></div>`;
  });
  const pagePath = `${OUT_DIR}/${OPTIONS_NAME}.html`;
  const pdfPath = `${OUT_DIR}/${OPTIONS_NAME}.pdf`;
  await writeFile(join(ROOT, pagePath), page('Quina 2026: els QR de les taules, opcions', 'A4 landscape', pages.join('\n')));
  run(process.execPath, ['tools/print/render.ts', pagePath, pdfPath]);
  preview(pdfPath);
} else {
  const sheets: string[] = [];
  for (let i = 0; i < cardCodes.length; i += 4) {
    const cards = cardCodes
      .slice(i, i + 4)
      .map((c) => card(c, UNDER_QR))
      .join('\n');
    sheets.push(`<div class="sheet">${cards}${guides()}</div>`);
  }
  const { version, size } = qrSvg(cardCodes[0]?.code ?? '');
  const pagePath = `${OUT_DIR}/${NAME}.html`;
  const pdfPath = `${OUT_DIR}/${NAME}.pdf`;
  await writeFile(join(ROOT, pagePath), page('Quina 2026: els QR de les taules', 'A4 portrait', sheets.join('\n')));
  process.stdout.write(
    `${String(cardCodes.length)} cards, ${String(sheets.length)} sheets, under the QR: option ${UNDER_QR}; QR version ${String(version)} ` +
      `(${String(size)} modules), H, module ${String(MODULE_MM)} mm, symbol ${(size * MODULE_MM).toFixed(2)} mm ` +
      `(${((size + 2 * QUIET) * MODULE_MM).toFixed(2)} mm with the quiet zone)\n`,
  );
  run(process.execPath, ['tools/print/render.ts', pagePath, pdfPath]);
  preview(pdfPath);
  run('uv', [
    'run', '--quiet', '--with', 'zxing-cpp', '--with', 'pypdfium2', '--with', 'pillow', '--with', 'pypdf',
    'python', '-I', 'tools/print/qr/check.py', pdfPath, MAPPING,
  ]);
}
