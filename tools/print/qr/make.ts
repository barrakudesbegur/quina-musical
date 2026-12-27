// The QR cards for the venue (tools/print/qr/README.md): one A6 card per code of data/editions/2026.qr.json, four to an
// A4 portrait sheet with no gutters (two guillotine cuts per sheet), in the mapping's order, in the player app's type
// (Londrina Solid, Nunito), in black and white only, with light grey cut marks at the paper's edges. A card lies flat on a long table with people on both sides, so it is
// symmetric under a half turn (the user, 9 Dec: "people sits in both sides of the table, so everyone can read it"):
// - at each end «TAULA», then the place's name further from the QR, each the right way up for the people on its own
//   side (the bottom one as printed, the top one turned 180°): the table's number, or «EXTERIOR» under «ZONA» on the cards for the
//   people outside the tent (the user, 10 Dec: "replace the barra qrs with "FORA" for the people out the venue", then
//   "i prefer EXTERIOR instead of fora. and instead of taula as title, zona"). Every
//   name is one size; only one too wide for the card shrinks. A spare's ends are empty (no title either): the team
//   writes the place there by hand;
// - the QR in the middle (version 4, error correction Q, bare on the paper: ../qr-svg.ts);
// - a short line along each side of the QR, turned 90° (the user's words, 9 Dec): «APP QUINA» on one, «DEMANA A BARRA»
//   on the other. Each faces one side of the table (read with the head tilted left, as a book's spine).
//
//   node tools/print/qr/make.ts [--only f1,f2,… --name qr-taules-extra-A4]
//
// `--only` prints just those codes' cards, in the order given, under `--name`: the cards added after the first printing.
//
// Writes temp/print-2026/qr-taules-A4.{html,pdf} and its previews (temp/print-2026/preview/), runs check.py on it (every
// QR decodes to its code's link at its card's place, version 4 at Q, its quiet zone is white, the fonts are embedded,
// nothing prints within 8 mm of a card's edge) and stops if it fails.
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { ERROR_CORRECTION, qrSvg as printedQr, QUIET_MODULES as QUIET } from '../qr-svg.ts';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const MAPPING = 'data/editions/2026.qr.json';
const OUT_DIR = 'temp/print-2026';
const ALL = 'qr-taules-A4';

const { values: args } = parseArgs({ options: { only: { type: 'string' }, name: { type: 'string' } } });
if ((args.only === undefined) !== (args.name === undefined)) throw new Error('--only and --name go together: part of the cards never replaces the whole set');
const NAME = args.name ?? ALL;
if (!/^[a-z0-9-]+$/i.test(NAME) || (args.only !== undefined && NAME === ALL)) throw new Error(`--name ${NAME}: another plain file name`);

/** Every QR's version: the longest link (`…/26/t/extra-4`, 46 bytes) just fits version 4 at Q; all cards share it. */
const QR_VERSION = 4;
/** A module's printed size, mm: 33 modules make a 49.5 mm symbol, plus the 4-module quiet zone round it (61.5 mm). */
const MODULE_MM = 1.5;

/** The lines along the QR's sides, as the user wrote them (9 Dec: ""APP QUINA" on one side and "DEMANA A BARRA""):
 * `app` beside the QR's right edge as printed, `order` beside its left. */
const SIDE = { app: 'APP QUINA', order: 'DEMANA A BARRA' } as const;

/** Every word and the QR in pure black: the cards print in black and white only (the user, 10 Dec: "they must be in
 * black and white, no color"). */
const INK = '#000000';
/** The cut marks: a very light grey, only where each cut line meets the paper's edges (the user, 10 Dec: "make the cut
 * line very light gray, and only on the ends, not the full line"). */
const CUT_MARK = '#d0d0d0';
const CUT_MARK_MM = 7;

/** The kinds that get a card; any other (`menu`: the bar's price poster's QR, prices/make.ts) is printed elsewhere. */
const CARD_KINDS = ['table', 'outside', 'spare'] as const;
type CardKind = (typeof CARD_KINDS)[number];
const KINDS = [...CARD_KINDS, 'menu'] as const;

interface Code {
  code: string;
  kind: (typeof KINDS)[number];
  label?: string | null;
  tableId?: string;
  /** A table card printed in case the room is rearranged: its table isn't on the venue map. */
  backup?: boolean;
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
const allCards = mapping.codes.filter(isCard);
const kinds = allCards.map((c) => c.kind);
if (kinds.some((k, i) => i > 0 && CARD_KINDS.indexOf(k) < CARD_KINDS.indexOf(kinds[i - 1] ?? 'table'))) {
  throw new Error(`${MAPPING}: the codes should run tables, then outside, then spares (the cards' order)`);
}
if (new Set(mapping.codes.map((c) => c.code)).size !== mapping.codes.length) throw new Error(`${MAPPING}: a code repeats`);
for (const c of mapping.codes) {
  if (c.kind === 'table' && (c.label !== c.code.toUpperCase() || c.tableId === undefined)) {
    throw new Error(`${MAPPING}: table ${c.code} should have the label ${c.code.toUpperCase()} and a tableId`);
  }
  if (c.kind === 'outside' && (c.label ?? '') === '') throw new Error(`${MAPPING}: ${c.code} has no label`);
  if (!/^[a-z0-9-]+$/.test(c.code)) throw new Error(`${MAPPING}: ${c.code} isn't a lowercase code`);
}

/** This build's cards: `--only`'s, in its order, or all. */
const cardCodes =
  args.only === undefined
    ? allCards
    : args.only.split(',').map((code) => {
        const card = allCards.find((c) => c.code === code);
        if (card === undefined) throw new Error(`--only ${code}: no card in ${MAPPING}`);
        return card;
      });

const linkOf = (code: string): string => mapping.link.replace('{code}', code);

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${String(c.charCodeAt(0))};`);
}

/** The card's QR (tools/print/qr-svg.ts): every card the same version and size. */
function qrSvg(code: string): { svg: string; version: number; size: number } {
  return printedQr({ text: linkOf(code), moduleMm: MODULE_MM, version: QR_VERSION });
}

// ---- A card ----

/** One end: the title, then the name («TAULA» over the table's number, «ZONA» over «EXTERIOR»); a spare's is empty, to
 * write the place in by hand. */
function end(entry: CardCode, far: boolean): string {
  const cls = far ? 'end end--far' : 'end';
  if (entry.kind === 'spare') return `<div class="${cls}"></div>`;
  const name = `<h1 class="label"><span>${escapeHtml((entry.label ?? '').toUpperCase())}</span></h1>`;
  // The title says what the name is: a table's «TAULA», the outside's «ZONA» (the user, 10 Dec: "instead of taula as
  // title, zona").
  const title = entry.kind === 'outside' ? 'Zona' : 'Taula';
  return `<div class="${cls}"><p class="title">${title}</p><div class="label-room">${name}</div></div>`;
}

function card(entry: CardCode): string {
  const { svg } = qrSvg(entry.code);
  return `<section class="card ${entry.kind}" data-code="${escapeHtml(entry.code)}">
    ${end(entry, true)}
    <div class="middle">
      <p class="side side--left">${SIDE.order}</p>
      <div class="qr-spot">${svg}</div>
      <p class="side side--right">${SIDE.app}</p>
    </div>
    ${end(entry, false)}
  </section>`;
}

// ---- The page ----

const FONTS = '/node_modules/@fontsource';
const CSS = `
  @font-face { font-family: 'Londrina Solid'; font-weight: 400; src: url('${FONTS}/londrina-solid/files/londrina-solid-latin-400-normal.woff2') format('woff2'); font-display: block; }
  @font-face { font-family: 'Nunito'; font-weight: 900; src: url('${FONTS}/nunito/files/nunito-latin-900-normal.woff2') format('woff2'); font-display: block; }

  :root { --ink: ${INK}; --safe: 9mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: 'Nunito', sans-serif; font-weight: 900; color: var(--ink); background: #fff;
    -webkit-print-color-adjust: exact; print-color-adjust: exact; }

  .sheet { position: relative; width: 210mm; height: 297mm; display: grid; grid-template-columns: 105mm 105mm;
    grid-template-rows: 148.5mm 148.5mm; break-after: page; overflow: hidden; }
  .sheet:last-child { break-after: auto; }
  .guides { position: absolute; inset: 0; width: 210mm; height: 297mm; pointer-events: none; }
  .guides .tick { stroke: ${CUT_MARK}; stroke-width: 0.3; }

  /* A card: everything inside the safe inset (copy-shop printers can't print to the edge; cuts drift a little). The two
     ends share what the QR leaves, the same each side. */
  .card { position: relative; padding: var(--safe); display: grid; grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 1fr auto 1fr;
    justify-items: center; width: 105mm; height: 148.5mm; overflow: hidden; background: #fff; }

  /* An end, as its readers see it: «TAULA» next to the QR, the name big under it, nearer the card's edge (the user, 9 Dec:
     "i want taula title above the table name"). The far end is the same turned 180°, for the people across the table.
     A spare's ends are empty (no title either), for the place written by hand. */
  .end { width: 100%; height: 100%; display: grid; grid-template-rows: auto 1fr; justify-items: center; row-gap: 1.6mm;
    padding-top: 2mm; }
  .end--far { rotate: 180deg; }
  .label-room { width: 100%; min-height: 0; display: flex; align-items: start; justify-content: center; }
  .label { margin: 0; font: 400 10px/0.8 'Londrina Solid', sans-serif; letter-spacing: 0.01em; white-space: nowrap; }
  .label span { display: inline-block; }
  .title { margin: 0 -0.22em 0 0; font-size: 17pt; line-height: 1; letter-spacing: 0.22em; text-transform: uppercase; }

  /* The QR, bare on the paper (its quiet zone is the page's white), a line along each side. */
  .middle { width: 100%; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; }
  .qr { display: block; }
  /* Each line reads along the QR's side, the tops of its letters towards the QR: the right one from bottom to top, the
     left one from top to bottom (the right one, turned 180°, for the people across). */
  .side { margin: 0; justify-self: center; font-size: 10px; line-height: 1.1; letter-spacing: 0.04em; white-space: nowrap;
    writing-mode: vertical-rl;
    text-orientation: sideways; }
  .side--right { rotate: 180deg; }
`;

/** Fits the numbers and the side lines to their room, checks every card's layout, then says it's ready. */
const SCRIPT = `
  const MM = 96 / 25.4;
  const SAFE_MM = 8;
  /** Titles, names and side lines keep this far off the QR's box (its quiet zone included). */
  const QR_GAP_MM = 1.5;
  const problems = [];
  await document.fonts.ready;
  for (const face of ['400 10px "Londrina Solid"', '900 10px Nunito']) {
    await document.fonts.load(face, 'A1');
    if (!document.fonts.check(face, 'A1')) problems.push('font not loaded: ' + face);
  }
  // The names: one size for all, the largest whose capitals (0.722 em) fit the name's room: the line box (0.8 em) holds
  // just them, and 1.2 mm is left over them for a round letter's overshoot (a «C» rises past the capitals). Only a name
  // too wide for its room at that size shrinks to fit it (the user, 9 Dec: "table names that are long, make their font
  // smaller").
  const labels = [...document.querySelectorAll('.label')];
  const nameSize = Math.min(...labels.map((l) => (l.parentElement.getBoundingClientRect().height / MM - 1.2) / 0.8 * MM));
  const shrunk = [];
  for (const label of labels) {
    // (the room's width first: the card's one column never grows with its contents, but measure before the trial size)
    const room = label.parentElement.getBoundingClientRect().width;
    label.style.fontSize = '100px';
    const width = label.querySelector('span').getBoundingClientRect().width;
    const fits = 100 * room / width * 0.97;
    label.style.fontSize = Math.min(nameSize, fits) + 'px';
    if (fits < nameSize) shrunk.push(label.textContent + ' ' + (fits / MM).toFixed(1) + ' mm');
  }
  document.body.dataset.nameMm = (nameSize / MM).toFixed(2);
  document.body.dataset.shrunk = [...new Set(shrunk)].join(', ');
  for (const card of document.querySelectorAll('.card')) {
    // The side lines: one size for both, the largest at which each runs no longer than the QR's box and its line fits
    // beside the box, QR_GAP_MM off it.
    const qr = card.querySelector('.qr').getBoundingClientRect();
    const sides = [...card.querySelectorAll('.side')];
    const column = (card.querySelector('.middle').getBoundingClientRect().width - qr.width) / 2 - QR_GAP_MM * MM;
    let size = Infinity;
    for (const side of sides) {
      side.style.fontSize = '100px';
      const r = side.getBoundingClientRect();
      size = Math.min(size, 100 * qr.height / r.height, 100 * column / r.width);
    }
    for (const side of sides) side.style.fontSize = size + 'px';
    card.dataset.sideMm = (size / MM).toFixed(2);
  }
  for (const card of document.querySelectorAll('.card')) {
    const box = card.getBoundingClientRect();
    const qr = card.querySelector('.qr').getBoundingClientRect();
    const gap = QR_GAP_MM * MM - 0.5;
    const near = { left: qr.left - gap, top: qr.top - gap, right: qr.right + gap, bottom: qr.bottom + gap };
    for (const el of card.querySelectorAll('*')) {
      if (el.closest('svg') !== null && el.tagName.toLowerCase() !== 'svg') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const gaps = [r.left - box.left, r.top - box.top, box.right - r.right, box.bottom - r.bottom].map((g) => g / MM);
      if (Math.min(...gaps) < SAFE_MM - 0.01) problems.push(card.dataset.code + ': ' + (el.getAttribute('class') ?? el.tagName) + ' is ' + Math.min(...gaps).toFixed(2) + ' mm from the edge');
      if (el.matches('.label span, .title, .side') && r.left < near.right && r.right > near.left && r.top < near.bottom && r.bottom > near.top) {
        problems.push(card.dataset.code + ': ' + el.className + ' comes within ' + QR_GAP_MM + ' mm of the QR');
      }
    }
    for (const el of card.querySelectorAll('.label')) {
      if (el.scrollWidth > el.clientWidth + 1) problems.push(card.dataset.code + ': ' + el.className + ' overflows');
    }
  }
  if (problems.length > 0) console.error(problems.join('\\n'));
  window.printReady = true;
`;

/** The two cut lines' ends at the paper's edges (the guillotine lines up on them); nothing across the sheet. */
function guides(): string {
  const tick = CUT_MARK_MM;
  return `<svg class="guides" viewBox="0 0 210 297" aria-hidden="true">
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
await mkdir(join(ROOT, OUT_DIR, 'preview'), { recursive: true });

const sheets: string[] = [];
for (let i = 0; i < cardCodes.length; i += 4) {
  const cards = cardCodes
    .slice(i, i + 4)
    .map((c) => card(c))
    .join('\n');
  sheets.push(`<div class="sheet">${cards}${guides()}</div>`);
}
const { version, size } = qrSvg(cardCodes[0]?.code ?? '');
process.stdout.write(
  `${String(cardCodes.length)} cards, ${String(sheets.length)} sheets; side lines «${SIDE.app}» / «${SIDE.order}»; ` +
    `QR version ${String(version)} (${String(size)} modules), ${ERROR_CORRECTION}, module ${String(MODULE_MM)} mm, ` +
    `symbol ${(size * MODULE_MM).toFixed(2)} mm (${((size + 2 * QUIET) * MODULE_MM).toFixed(2)} mm with the quiet zone)\n`,
);
await writeFile(join(ROOT, `${OUT_DIR}/${NAME}.html`), page('Quina 2026: els QR de les taules', 'A4 portrait', sheets.join('\n')));
run(process.execPath, ['tools/print/render.ts', `${OUT_DIR}/${NAME}.html`, `${OUT_DIR}/${NAME}.pdf`]);
run('uv', ['run', '--quiet', '--with', 'pypdfium2', '--with', 'pillow', 'python', '-I', 'tools/print/preview.py', `${OUT_DIR}/${NAME}.pdf`, `${OUT_DIR}/preview`, '--dpi', '60']);
run('uv', [
  'run', '--quiet', '--with', 'zxing-cpp', '--with', 'pypdfium2', '--with', 'pillow', '--with', 'pypdf',
  'python', '-I', 'tools/print/qr/check.py', `${OUT_DIR}/${NAME}.pdf`, MAPPING,
  ...(args.only === undefined ? [] : ['--only', args.only]),
]);

