// The QR cards for the venue (tools/print/qr/README.md): one A6 card per code of data/editions/2026.qr.json, four to an
// A4 portrait sheet with no gutters (two guillotine cuts per sheet), in the mapping's order. A table's card shows its
// label big («A1»), the venue map with that table in red, the QR, what it does and how to pick the table by hand; the
// bar's shows «Barra» and the bar band; a spare has a blank line to write the place on. Every QR is version 6, error
// correction H, drawn as vector modules with the player app's icon on a white pad in the centre.
//
//   node tools/print/qr/make.ts
//
// Writes temp/print-2026/qr-taules-A4.{html,pdf}, previews in temp/print-2026/preview/, then runs check.py (every QR
// decodes to its code's link at its card's place, the fonts are embedded, nothing printed within 8 mm of a card's edge)
// and stops if it fails.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import QRCode from 'qrcode';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const MAPPING = 'data/editions/2026.qr.json';
const OUT_DIR = 'temp/print-2026';
const NAME = 'qr-taules-A4';
const ASSETS = '/tools/print/assets';

/** Every QR's version: the longest link (`…/26/t/extra-4`, 46 bytes) needs 6 at H; all cards share it, so one size. */
const QR_VERSION = 6;
/** A module's printed size, mm: 41 modules make a 59.45 mm symbol, plus the 4-module quiet zone round it. */
const MODULE_MM = 1.45;
const QUIET = 4;
/** The white pad in the centre, in modules (odd, so it centres on a module), and the icon on it. */
const PAD_MODULES = 9;
const ICON_MODULES = 7.4;

interface Code {
  code: string;
  kind: 'table' | 'bar' | 'spare';
  label?: string;
  tableId?: string;
}
interface Mapping {
  link: string;
  codes: Code[];
}

const mapping = JSON.parse(await readFile(join(ROOT, MAPPING), 'utf8')) as Mapping;
const kinds = mapping.codes.map((c) => c.kind);
const order = ['table', 'bar', 'spare'] as const;
if (kinds.some((k, i) => i > 0 && order.indexOf(k) < order.indexOf(kinds[i - 1] ?? 'table'))) {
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

// ---- The QR ----

/** The symbol as one SVG path of rectangles (runs of dark modules per row), in module units, the pad's modules left out. */
function qrSvg(code: string): { svg: string; version: number; size: number } {
  const qr = QRCode.create(linkOf(code), { errorCorrectionLevel: 'H', version: QR_VERSION });
  const size = qr.modules.size;
  const padFrom = (size - PAD_MODULES) / 2;
  const padTo = padFrom + PAD_MODULES;
  const underPad = (r: number, c: number): boolean => r >= padFrom && r < padTo && c >= padFrom && c < padTo;
  const runs: string[] = [];
  for (let r = 0; r < size; r += 1) {
    let c = 0;
    while (c < size) {
      if (!qr.modules.get(r, c) || underPad(r, c)) {
        c += 1;
        continue;
      }
      const start = c;
      while (c < size && qr.modules.get(r, c) && !underPad(r, c)) c += 1;
      runs.push(`M${String(start)} ${String(r)}h${String(c - start)}v1h-${String(c - start)}z`);
    }
  }
  const total = size + 2 * QUIET;
  const iconAt = (size - ICON_MODULES) / 2;
  const clip = `qr-icon-${code}`;
  const svg = `<svg class="qr" viewBox="${String(-QUIET)} ${String(-QUIET)} ${String(total)} ${String(total)}" style="width:${String(total * MODULE_MM)}mm;height:${String(total * MODULE_MM)}mm" shape-rendering="crispEdges" role="img" aria-label="${escapeHtml(linkOf(code))}">
      <path fill="#000" d="${runs.join('')}"/>
      <rect x="${String(padFrom)}" y="${String(padFrom)}" width="${String(PAD_MODULES)}" height="${String(PAD_MODULES)}" fill="#fff"/>
      <clipPath id="${clip}"><rect x="${String(iconAt)}" y="${String(iconAt)}" width="${String(ICON_MODULES)}" height="${String(ICON_MODULES)}" rx="1.7"/></clipPath>
      <image href="/apps/player/icons/app.svg" x="${String(iconAt)}" y="${String(iconAt)}" width="${String(ICON_MODULES)}" height="${String(ICON_MODULES)}" clip-path="url(#${clip})" shape-rendering="auto"/>
    </svg>`;
  return { svg, version: qr.version, size };
}

// ---- The venue map (comandes's map for quina-2026, as the player draws it: logic/venue-map.ts) ----

const COLUMNS = ['A', 'B', 'C', 'D', 'E'];
const COL_X = [40, 110, 180, 250, 320];
const ROW_Y = [90, 142, 194, 246, 298];
const TABLE_W = 56;
const TABLE_H = 52;

/** The map with one table, the bar band or nothing in red. Long tables: a column's five pieces touch, so one outline. */
function mapSvg(highlight: { table: string } | 'bar' | null): string {
  const parts: string[] = [];
  const band = (cx: number, cy: number, w: number, h: number, word: string, on: boolean): void => {
    parts.push(
      `<rect x="${String(cx - w / 2)}" y="${String(cy - h / 2)}" width="${String(w)}" height="${String(h)}" rx="7" class="${on ? 'band on' : 'band'}"/>`,
      `<text x="${String(cx)}" y="${String(cy)}" class="${on ? 'word on' : 'word'}">${word}</text>`,
    );
  };
  band(92, 28, 168, 40, 'PREMIS', false);
  band(268, 28, 168, 40, 'ESCENARI', false);
  band(180, 360, 344, 40, 'BARRA', highlight === 'bar');
  const top = (ROW_Y[0] ?? 0) - TABLE_H / 2;
  COLUMNS.forEach((letter, ci) => {
    const x = (COL_X[ci] ?? 0) - TABLE_W / 2;
    ROW_Y.forEach((cy, ri) => {
      const id = `${letter}${String(ri + 1)}`;
      if (highlight !== null && highlight !== 'bar' && highlight.table === id) {
        parts.push(`<rect x="${String(x)}" y="${String(cy - TABLE_H / 2)}" width="${String(TABLE_W)}" height="${String(TABLE_H)}" class="here"/>`);
        parts.push(`<text x="${String(x + TABLE_W / 2)}" y="${String(cy)}" class="here-word">${id}</text>`);
      }
    });
    for (let ri = 1; ri < ROW_Y.length; ri += 1) {
      const y = top + ri * TABLE_H;
      parts.push(`<line x1="${String(x)}" x2="${String(x + TABLE_W)}" y1="${String(y)}" y2="${String(y)}" class="divider"/>`);
    }
    parts.push(`<rect x="${String(x)}" y="${String(top)}" width="${String(TABLE_W)}" height="${String(TABLE_H * ROW_Y.length)}" rx="6" class="table"/>`);
  });
  return `<svg class="map" viewBox="0 0 360 388" aria-hidden="true">${parts.join('')}</svg>`;
}

// ---- A card ----

const STICKERS = ['product-cervesa', 'product-patates-xips', 'product-cartro-normal'];
const stickers = `<div class="stickers" aria-hidden="true">${STICKERS.map((s) => `<img src="${ASSETS}/${s}.svg" alt="">`).join('')}</div>`;

const TEXT = {
  tableWhat: 'Escaneja’m i demana: t’ho portem a la taula.',
  tableHand: (label: string) => `Ja tens l’app oberta? Tria la taula <b>${label}</b> al mapa.`,
  appWhat: 'Escaneja’m i obre l’app de la Quina.',
  appHand: 'Demana des de la taula i t’ho portem.',
  brand: '3a QUINA QUINA!',
};

function card(entry: Code): string {
  const { svg } = qrSvg(entry.code);
  let top: string;
  let what: string;
  let hand: string;
  if (entry.kind === 'spare') {
    top = `<div class="top write"><div class="write-line"></div></div>`;
    what = TEXT.appWhat;
    hand = TEXT.appHand;
  } else {
    const label = entry.label ?? '';
    const highlight = entry.kind === 'bar' ? 'bar' : { table: label };
    top = `<div class="top"><h1 class="label"><span>${escapeHtml(label)}</span></h1>${mapSvg(highlight)}</div>`;
    what = entry.kind === 'table' ? TEXT.tableWhat : TEXT.appWhat;
    hand = entry.kind === 'table' ? TEXT.tableHand(escapeHtml(label)) : TEXT.appHand;
  }
  return `<section class="card ${entry.kind}" data-code="${escapeHtml(entry.code)}">
    ${top}
    <div class="qr-box">${svg}</div>
    <div class="say">${stickers}<p class="what">${what}</p></div>
    <p class="hand">${hand}</p>
    <footer><img class="logo" src="${ASSETS}/logo-barrakudes.svg" alt="Barrakudes"><span class="brand">${TEXT.brand}</span><span class="code">${escapeHtml(entry.code)}</span></footer>
  </section>`;
}

// ---- The sheets ----

const CSS = `
  @font-face { font-family: 'Kalnia'; font-weight: 700; src: url('/tools/print/fonts/Kalnia-Bold.ttf') format('truetype'); font-display: block; }
  @font-face { font-family: 'Fraunces Cartell'; font-weight: 300; src: url('/tools/print/fonts/Fraunces-Cartell-Light.ttf') format('truetype'); font-display: block; }
  @font-face { font-family: 'Fraunces Cartell'; font-weight: 400; src: url('/tools/print/fonts/Fraunces-Cartell-Regular.ttf') format('truetype'); font-display: block; }
  @font-face { font-family: 'Fraunces Cartell'; font-weight: 500; src: url('/tools/print/fonts/Fraunces-Cartell-Medium.ttf') format('truetype'); font-display: block; }
  @font-face { font-family: 'Fraunces Cartell'; font-weight: 700; src: url('/tools/print/fonts/Fraunces-Cartell-Bold.ttf') format('truetype'); font-display: block; }
  @font-face { font-family: 'Fraunces Cartell'; font-weight: 800; src: url('/tools/print/fonts/Fraunces-Cartell-ExtraBold.ttf') format('truetype'); font-display: block; }

  @page { size: A4 portrait; margin: 0; }
  :root { --red: #c11418; --ink: #0e0e0e; --safe: 9mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: 'Fraunces Cartell', serif; color: var(--ink); background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }

  .sheet { position: relative; width: 210mm; height: 297mm; display: grid; grid-template-columns: 105mm 105mm;
    grid-template-rows: 148.5mm 148.5mm; break-after: page; overflow: hidden; }
  .sheet:last-child { break-after: auto; }
  .guides { position: absolute; inset: 0; width: 210mm; height: 297mm; pointer-events: none; }
  .guides .cut { stroke: #c9c9c9; stroke-width: 0.2; }
  .guides .tick { stroke: #0e0e0e; stroke-width: 0.3; }

  /* A card: everything inside the safe inset (copy-shop printers can't print to the edge; cuts drift a little). */
  .card { padding: var(--safe); display: grid; grid-template-rows: 33.5mm auto auto auto 1fr; justify-items: center;
    width: 105mm; height: 148.5mm; overflow: hidden; }

  .top { width: 100%; display: grid; grid-template-columns: 1fr 31mm; align-items: end; column-gap: 3mm; }
  .label { margin: 0; font: 700 10px/0.76 'Kalnia', serif; color: var(--red); white-space: nowrap; align-self: end;
    letter-spacing: -0.01em; }
  .label span { display: inline-block; }
  .map { width: 31mm; height: calc(31mm * 388 / 360); display: block; }
  .map .table { fill: none; stroke: var(--ink); stroke-width: 5; }
  .map .divider { stroke: var(--ink); stroke-width: 2.5; }
  .map .here { fill: var(--red); }
  .map .here-word { fill: #fff; font: 700 21px 'Fraunces Cartell', serif; text-anchor: middle; dominant-baseline: central; }
  .map .band { fill: #ededed; }
  .map .band.on { fill: var(--red); }
  .map .word { fill: #4a4a4a; font: 800 21px 'Fraunces Cartell', serif; text-anchor: middle; dominant-baseline: central; letter-spacing: 1.5px; }
  .map .word.on { fill: #fff; }

  .top.write { align-items: end; grid-template-columns: 1fr; }
  .write-line { width: 100%; border-bottom: 0.35mm solid var(--ink); margin-bottom: 3mm; }

  .qr-box { display: block; }
  .qr { display: block; }

  .say { width: 100%; display: grid; grid-template-columns: auto 1fr; align-items: center; column-gap: 3mm; margin-top: -1.5mm; }
  .stickers { display: flex; }
  .stickers img { width: 12.5mm; height: 12.5mm; display: block; }
  .stickers img + img { margin-left: -2.6mm; }
  .stickers img:nth-child(1) { rotate: -8deg; }
  .stickers img:nth-child(2) { rotate: 5deg; translate: 0 -0.6mm; }
  .stickers img:nth-child(3) { rotate: -4deg; }
  .what { margin: 0; font-size: 11.5pt; line-height: 1.12; font-weight: 700; text-wrap: balance; }

  .hand { margin: 2.6mm 0 0; width: 100%; font-size: 9pt; line-height: 1.2; font-weight: 400; text-wrap: balance; }
  .hand b { font-weight: 800; color: var(--red); }

  footer { width: 100%; align-self: end; display: flex; align-items: center; gap: 2mm; }
  .logo { width: 7.5mm; height: 7.5mm; display: block; }
  .brand { font: 700 9.5pt/1 'Kalnia', serif; color: var(--red); }
  .code { margin-left: auto; font-size: 7pt; line-height: 1; font-weight: 500; color: #6a6a6a; letter-spacing: 0.02em; }
`;

/** Fits each big label to its room, then checks every card's contents keep the safe inset, then says it's ready. */
const SCRIPT = `
  const MM = 96 / 25.4;
  const SAFE_MM = 8;
  const problems = [];
  await document.fonts.ready;
  for (const face of ['700 10px Kalnia', '300 10px "Fraunces Cartell"', '400 10px "Fraunces Cartell"', '500 10px "Fraunces Cartell"', '700 10px "Fraunces Cartell"', '800 10px "Fraunces Cartell"']) {
    await document.fonts.load(face);
    if (!document.fonts.check(face)) problems.push('font not loaded: ' + face);
  }
  await Promise.all([...document.images].map((img) => img.decode().catch(() => problems.push('image failed: ' + img.src))));
  for (const label of document.querySelectorAll('.label')) {
    const span = label.querySelector('span');
    const room = label.getBoundingClientRect().width;
    label.style.fontSize = '100px';
    const width = span.getBoundingClientRect().width;
    // Never taller than the map: Kalnia's capitals are 0.708 em, and the line box (0.76 em) holds just them.
    label.style.fontSize = Math.min(100 * room / width, 44 * MM) + 'px';
  }
  for (const card of document.querySelectorAll('.card')) {
    const box = card.getBoundingClientRect();
    for (const el of card.querySelectorAll('*')) {
      if (el.closest('svg') !== null && el.tagName.toLowerCase() !== 'svg') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const gaps = [r.left - box.left, r.top - box.top, box.right - r.right, box.bottom - r.bottom].map((g) => g / MM);
      if (Math.min(...gaps) < SAFE_MM - 0.01) problems.push(card.dataset.code + ': ' + el.className + ' is ' + Math.min(...gaps).toFixed(2) + ' mm from the edge');
    }
    for (const el of card.querySelectorAll('.what, .hand, .label')) {
      if (el.scrollWidth > el.clientWidth + 1 || (!el.matches('.label') && el.scrollHeight > el.clientHeight + 1)) problems.push(card.dataset.code + ': ' + el.className + ' overflows');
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

const sheets: string[] = [];
for (let i = 0; i < mapping.codes.length; i += 4) {
  const cards = mapping.codes.slice(i, i + 4).map(card).join('\n');
  sheets.push(`<div class="sheet">${cards}${guides()}</div>`);
}

const html = `<!DOCTYPE html>
<html lang="ca">
<head>
<meta charset="utf-8">
<title>Quina 2026: els QR de les taules</title>
<!-- Written by tools/print/qr/make.ts from ${MAPPING}: don't edit, rebuild. -->
<style>${CSS}</style>
</head>
<body>
${sheets.join('\n')}
<script type="module">${SCRIPT}</script>
</body>
</html>
`;

const { version, size } = qrSvg(mapping.codes[0]?.code ?? '');
await mkdir(join(ROOT, OUT_DIR, 'preview'), { recursive: true });
const pagePath = `${OUT_DIR}/${NAME}.html`;
const pdfPath = `${OUT_DIR}/${NAME}.pdf`;
await writeFile(join(ROOT, pagePath), html);
process.stdout.write(
  `${String(mapping.codes.length)} cards, ${String(sheets.length)} sheets; QR version ${String(version)} (${String(size)} modules), H, ` +
    `module ${String(MODULE_MM)} mm, symbol ${(size * MODULE_MM).toFixed(2)} mm (${((size + 2 * QUIET) * MODULE_MM).toFixed(2)} mm with the quiet zone)\n`,
);

const run = (cmd: string, args: string[]): void => {
  execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit' });
};
run(process.execPath, ['tools/print/render.ts', pagePath, pdfPath]);
run('uv', ['run', '--quiet', '--with', 'pypdfium2', '--with', 'pillow', 'python', '-I', 'tools/print/preview.py', pdfPath, `${OUT_DIR}/preview`, '--dpi', '60']);
run('uv', [
  'run', '--quiet', '--with', 'zxing-cpp', '--with', 'pypdfium2', '--with', 'pillow', '--with', 'pypdf',
  'python', '-I', 'tools/print/qr/check.py', pdfPath, MAPPING,
]);
