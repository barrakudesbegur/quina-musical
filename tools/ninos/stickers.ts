// The ninos' sticker versions (components-v2.md F1; the user's canvas comment #86, D-u): each brand doodle
// (brand/ninos/figures/nino-<pose>.svg, black outline on white) becomes a game-style sticker in
// packages/ui/assets/ninos/: the figure's body in one flat palette colour, its details (eyes, props) in white, an
// ink outline (#17132B) at the doodle's own two weights (32 body, 24 details), and a white sticker border round
// everything (76 / 68, so 22 px of white shows beyond the outline), on a canvas grown 40 px each side for it. The
// screens add the drop shadow (--sticker-drop) and the tint (hue-rotate) in CSS.
//
// This is the treatment the first nine stickers had (made by hand on 24 Nov). It also keeps the files small: each
// path is written once in <defs> and drawn twice by <use> (border, then ink), and coordinates keep one decimal
// (invisible at a ~700-unit figure). Run it again after changing the list:
//
//   node tools/ninos/stickers.ts          # writes packages/ui/assets/ninos/*.svg
//   node tools/ninos/stickers.ts --check  # fails if a sticker is out of date
//   node tools/ninos/stickers.ts --paths ballet  # lists a doodle's paths, to write its spec
//
// An open path's fill closes with a straight chord, and a later path's fill paints over the lines drawn before it, so
// a doodle's lines don't always say what's body, what's white and what's background: each spec corrects its pose
// (details, props, unfilled, fillFirst, strokeOver, patches). Check a change on the night blue and on white, next to
// the doodle, at several hundred pixels tall.
//
// Never nino-sexe; not the drinking ones (nino-beguda*, nino-paracaigudes-cervesa, nino-helicopter-gin): brand/ninos'
// README. Which poses ship, and their colours, is the list below; which moment shows which is NINO_FOR
// (packages/ui/concepts.ts).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const FIGURES = `${ROOT}brand/ninos/figures/`;
const OUT = `${ROOT}packages/ui/assets/ninos/`;
const INK = '#17132B';
const WHITE = '#FFFFFF';
const PAD = 40;

/** The palette's fills (packages/ui/tokens.css), by name. */
const FILL = {
  orange: '#FF8200',
  red: '#E8363D',
  green: '#23A55A',
  gold: '#FFC531',
  cyan: '#5CC8FF',
  purple: '#B57BFF',
  pink: '#FF4FA3',
  live: '#3EE07F',
} as const;

/**
 * How a detail path is filled: white (eyes, props: the default), none (an open line that would fill a wedge), ink (a
 * part the doodle draws solid black, such as a scribbled hat), or body (the pose's colour: a part of the figure).
 */
type DetailFill = 'white' | 'none' | 'ink' | 'body';

/**
 * A gap no path's own fill covers, filled by hand: a closed shape in the doodle's coordinates, drawn with no stroke
 * under every path (so the doodle's lines and the fills drawn later stay on top). An open path's fill closes with a
 * straight chord, so where the doodle leaves a line open (a leg that meets the tutu, an arm resting on a knee) part of
 * the shape it encloses stays unfilled: on the night blue it shows as a dark hole, or white where the sticker border
 * reaches under it. Keep each patch inside the doodle's lines (the ink is 16 units each side of a 32 line, 12 of a 24
 * one, so the patch's edge may sit anywhere under it).
 */
interface Patch {
  readonly fill: 'body' | 'white' | 'ink';
  /** SVG path data, closed, in the doodle's coordinates (brand/ninos/figures, before the sticker's 40-unit pad). */
  readonly d: string;
  /** What it fixes, for whoever reads the list. */
  readonly why: string;
  /**
   * Drawn just after this path (its index among all the doodle's paths), when a path drawn earlier fills over the
   * gap (the tutu's white reaching down a leg). Then the patch covers that path's line too, so keep it clear of it.
   */
  readonly after?: number;
}

/**
 * Body paths (32 weight) are counted on their own (props, unfilled), detail paths (24) on theirs (details); the rest
 * count all the doodle's paths together, in drawing order (0-based), as `node tools/ninos/stickers.ts --paths <pose>`
 * lists them.
 */
interface StickerSpec {
  /** The body's colour (every 32-weight path). */
  readonly color: keyof typeof FILL;
  /** Detail paths (24-weight, by their order in the doodle, 0-based) filled otherwise than white. */
  readonly details?: Readonly<Record<number, DetailFill>>;
  /** 32-weight paths (0-based, in order) that are props, not the body: drawn white like details. */
  readonly props?: readonly number[];
  /** 32-weight paths (0-based, in order) left unfilled: an open line whose chord fill hid a line drawn before it. */
  readonly unfilled?: readonly number[];
  /**
   * Paths (among all) whose fill is painted first, under every path, so the lines drawn before them stay on top: one
   * figure in front of another, a petal over a petal.
   */
  readonly fillFirst?: readonly number[];
  /** Paths (among all) whose line is drawn again over everything, where a fill drawn after it hid it (a backpack). */
  readonly strokeOver?: readonly number[];
  /** Gaps filled by hand (see Patch). */
  readonly patches?: readonly Patch[];
}

/**
 * A small gap the figure's lines enclose and the sticker's white border doesn't close: on the night blue it showed as
 * a dark shard inside the sticker, so it gets the border's white. Gaps the size of the space between an arm and the
 * head (afro, rosa) stay open.
 */
const gap = (d: string): Patch => ({ fill: 'white', why: 'a dark shard in a small gap', d });
const paint =
  (fill: Patch['fill']) =>
  (why: string, d: string, after?: number): Patch => ({ fill, why, d, ...(after === undefined ? {} : { after }) });
const body = paint('body');
const white = paint('white');

/**
 * The poses that ship. The first nine are the stickers of 24 Nov (same colours); the rest came with #86. The brand
 * files carry Figma layer numbers, which give the order the doodles were drawn in: the first set (Vector 8–45: alt-1…3,
 * cabezon, mans-adalt, salt-cames-obertes, sentat, xocantla…: plain blobs), a second (Vector 126–197: caiguent,
 * basket, confeti, peix, mag, snorkel…: with props) and the newest (Vector 216+: bikini, capita, cuiner, angel,
 * dimoni, meditant, afro, ballet, sardana, astronauta, rosa, espatxarrat-efecte…: lighter, more detailed). The user
 * prefers the newest (#86), so they're all here bar the drinking ones and the skier (a tiny figure in a huge scene).
 *
 * The fixes past `color` came from the user's note of 18 Dec (small glitches in the fills): see each comment.
 */
export const STICKERS: Readonly<Record<string, StickerSpec>> = {
  // the first nine (24 Nov)
  'alt-2': { color: 'gold', patches: [gap('M229 228L230 228L268 243L266 247L237 234L229 229Z')] },
  confeti: {
    color: 'gold',
    details: { 4: 'none', 6: 'none', 7: 'none', 9: 'none', 10: 'none', 11: 'none' }, // the streamers are open lines
    patches: [
      white("the party popper's cone", 'M428 330L440 360L480 405L545 445L470 462L428 470Z'),
      gap('M605 301L615 290L623 284L631 281L656 277L659 277L657 299L613 318L612 316L605 302Z'),
      gap('M626 376L627 376L639 381L638 382L626 383Z'),
      gap('M337 469L375 406L376 410L377 444L375 454L337 470Z'),
    ],
  },
  'fent-una-torre': {
    color: 'orange',
    // the lower nino stands in front: its fill goes first, so the upper one's outline down its front stays; the upper
    // one's outline goes over its own back leg too
    fillFirst: [3],
    strokeOver: [0],
    patches: [gap('M425 222L436 208L467 181L468 182L454 213L447 223L442 226L427 224Z')],
  },
  'mans-adalt': { color: 'orange', patches: [gap('M159 241L161 241L178 245L189 252L174 253L168 251Z')] },
  meditant: {
    color: 'cyan',
    details: { 2: 'none', 3: 'none' }, // the closed eyes are open arcs
    fillFirst: [2], // the marks on the hands come before the body in the doodle, and its fill hid them
    patches: [
      body('between the left arm and the body', 'M196 418L174 448L202 448Z'),
      body('between the right arm and the body', 'M400 412L402 456L440 456Z'),
      body('between the crossed legs', 'M296 528L308 498L330 493L356 502L366 528Z'),
    ],
  },
  'salt-cames-obertes': { color: 'red' },
  sardana: { color: 'red' },
  sentat: { color: 'green' },
  xocantla: {
    color: 'green',
    patches: [
      gap('M294 243L299 225L383 96L397 107L402 113L330 229L323 238L303 252L295 250L294 247Z'),
      gap('M510 124L511 122L518 117L519 127L516 128L510 125Z'),
    ],
  },
  // moved from apps/stage/assets (the failed Check's squashed nino, D72)
  espatxarrat: { color: 'cyan' },
  // the newest set (#86)
  afro: {
    color: 'purple',
    // the peace sign's fingers are the hand's; the hair is solid black in the doodle: its outline filled ink, the
    // curls scribbled over it unfilled
    details: {
      0: 'body', 1: 'none', 4: 'ink',
      5: 'none', 6: 'none', 7: 'none', 8: 'none', 9: 'none', 10: 'none', 11: 'none',
    },
    patches: [
      body('the fist, inside the folded fingers', 'M53 407L70 400L96 440L84 450Z'),
      body('the fist, under the thumb', 'M96 400L130 394L138 410L100 422Z'),
      body('the fist, its lower edge', 'M46 440L62 436L66 460L46 462Z'),
    ],
  },
  angel: { color: 'cyan', props: [2], strokeOver: [1] }, // the body's outline over the wing behind it
  astronauta: {
    color: 'orange',
    props: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], // the ray gun and its blast
    details: { 5: 'ink', 8: 'none' }, // the visor: solid ink under its two reflections, the scribble over it unfilled
    strokeOver: [0], // the arm hanging over the backpack: the backpack's fill hid it
    patches: [
      body('the shoulder between the helmet, the backpack and the arm', 'M187 305L222 309L191 338Z'),
      body('the arm over the backpack', 'M240 310L195 345L150 385L110 425L100 448L190 452L200 440L215 330Z', 15),
      white('the hand showing through the gun grip', 'M549 353.5L557 351.5L560.5 357L562 368L561 378.5L549 378Z', 1),
    ],
  },
  ballet: {
    color: 'pink',
    details: { 5: 'none' }, // the leotard's neckline: its fill was a white band across the chest
    fillFirst: [1], // the body under the tutu, so the tutu's frills stay over the raised leg
    patches: [
      // the leotard (the user, 18 Dec: "the t-shirt and shoes should be white filled"), from the neckline to the tutu
      white('the leotard', 'M224 303L272 327L316 281L356 360L352 380L340 405L310 422L270 430L235 422L212 405L198 360Z'),
      body('the standing leg under the tutu', 'M240 551L298 551L296 620L294 684L252 684L246 620Z', 0),
      white('the standing foot\'s shoe', 'M236 684L294 684L288 722L280 748L272 758L262 748L252 722Z'),
      white('the raised foot\'s shoe', 'M356 571L395 637L334 640L318 610L334 574Z'),
    ],
  },
  // the same drawing as ballet, 20 units left and 16 up
  'ballet-2': {
    color: 'purple',
    details: { 5: 'none' },
    fillFirst: [1],
    patches: [
      white('the leotard', 'M204 287L252 311L296 265L336 344L332 364L320 389L290 406L250 414L215 406L192 389L178 344Z'),
      body('the standing leg under the tutu', 'M220 535L278 535L276 604L274 668L232 668L226 604Z', 0),
      white('the standing foot\'s shoe', 'M216 668L274 668L268 706L260 732L252 742L242 732L232 706Z'),
      white('the raised foot\'s shoe', 'M336 555L375 621L314 624L298 594L314 558Z'),
    ],
  },
  bikini: { color: 'orange' },
  capita: {
    color: 'cyan',
    unfilled: [1], // the saluting arm's top line: its fill hid the arm's lower outline
    patches: [
      white("the cap's crown under its top line", 'M195 165L320 95L350 85L355 150L300 172Z'),
      body('the saluting arm', 'M314 428L330 414L400 400L450 398L458 410L455 452L360 458L318 446Z'),
    ],
  },
  cuiner: { color: 'green', patches: [gap('M337 440L354 410L365 396L366 396L389 422L337 441Z')] },
  dimoni: {
    color: 'red',
    details: { 5: 'ink', 6: 'ink', 7: 'ink', 9: 'none' }, // the trident: solid tips, open between the prongs
    strokeOver: [0], // the head's outline over the horns' fill
    patches: [
      gap('M336 314L370 261L371 261L419 301L419 303L337 315Z'),
      gap('M405 512L406 487L413 473L418 469L418 509L417 547L416 547L405 515Z'),
    ],
  },
  // the failed Check's nino (D303, D332): the squashed one with its dizzy drawing, in the squashed one's cyan
  'espatxarrat-efecte': {
    color: 'cyan',
    details: { 4: 'none', 5: 'none', 10: 'none' }, // the dizzy arcs and the swirl are open lines
    patches: [
      gap('M415 189L445 188L448 192L441 212L420 201L415 190Z'),
      gap('M367 369L438 340L439 341L424 371L414 383L413 383Z'),
    ],
  },
  rosa: {
    color: 'gold',
    details: { 9: 'none' }, // a petal line whose fill cut across the next petal's line
    fillFirst: [9], // the rose's inner petal under the curl drawn before it
  },
  'sardana-alt': { color: 'purple' },
  // the second set's best (#86)
  basket: { color: 'orange' },
  caiguent: {
    color: 'cyan',
    patches: [
      body('the head by the raised arm', 'M396 148L440 150L470 160L525 180L540 205L470 310L425 312L398 300Z'),
      body('a sliver inside the far leg', 'M152 165L168 158L206 246L190 256Z'),
    ],
  },
  mag: {
    color: 'purple',
    details: { 14: 'none', 15: 'ink' }, // the hat's brim is solid black, like its crown
    patches: [
      gap('M337 445L370 392L372 391L382 423L383 428L337 446Z'),
      gap('M404 640L406 617L412 604L413 604L448 631L423 697L416 677L404 644Z'),
    ],
  },
  peix: { color: 'cyan', patches: [gap('M337 279L351 257L354 253L359 265L358 270L337 280Z')] },
  snorkel: { color: 'gold', strokeOver: [2] }, // the mouthpiece over the tube's end
};

interface SourcePath {
  readonly d: string;
  readonly weight: number;
  readonly black: boolean;
}

/** The doodle's paths in drawing order. The brand files are flat Figma exports: <path> only, no transforms. */
export function readPaths(svg: string): { width: number; height: number; paths: SourcePath[] } {
  const box = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  if (!box) throw new Error('no 0-origin viewBox');
  if (/<(?:circle|ellipse|rect|line|polyline|polygon|image|use)\b|transform=/.test(svg)) throw new Error('unexpected element or transform');
  const paths = [...svg.matchAll(/<path\b([^>]*)\/?>/g)].map(([, attrs]) => {
    const d = / d="([^"]+)"/.exec(attrs)?.[1];
    const weight = Number(/stroke-width="([\d.]+)"/.exec(attrs)?.[1] ?? NaN);
    if (!d || !Number.isFinite(weight)) throw new Error(`path without d or stroke-width: ${attrs.slice(0, 80)}`);
    return { d, weight, black: /fill="black"/.test(attrs) };
  });
  return { width: Number(box[1]), height: Number(box[2]), paths };
}

/** One decimal, no trailing zeros, no leading zero: "12.30" → "12.3", "-0.5" → "-.5". */
export function roundPath(d: string): string {
  return d
    .replace(/-?\d*\.?\d+(?:e-?\d+)?/g, (n) => {
      const r = Math.round(Number(n) * 10) / 10;
      const s = String(Object.is(r, -0) ? 0 : r);
      return s.replace(/^(-?)0\./, '$1.');
    })
    .replace(/\s*([A-Za-z])\s*/g, '$1')
    .replace(/ -/g, '-');
}

export function sticker(svg: string, spec: StickerSpec): string {
  const { width, height, paths } = readPaths(svg);
  const fill = FILL[spec.color];
  const patches = spec.patches ?? [];
  for (const i of [...patches.flatMap((q) => q.after ?? []), ...(spec.fillFirst ?? []), ...(spec.strokeOver ?? [])])
    if (!(Number.isInteger(i) && i >= 0 && i < paths.length)) throw new Error(`no path ${i}`);
  const colour = (f: DetailFill) => (f === 'body' ? fill : f === 'white' ? WHITE : f === 'ink' ? INK : 'none');
  const patch = (q: Patch, attrs = '') => `<path d="${roundPath(q.d)}" fill="${colour(q.fill)}"${attrs}/>`;
  const defs: string[] = [];
  const border: string[] = [];
  const under: string[] = [];
  const ink: string[] = [];
  const over: string[] = [];
  let detail = -1;
  let body = -1;
  paths.forEach((p, i) => {
    const id = i.toString(36);
    defs.push(`<path id="${id}" d="${roundPath(p.d)}"/>`);
    if (p.weight >= 28) body++;
    else detail++;
    const how: DetailFill = p.black
      ? 'ink'
      : p.weight < 28
        ? (spec.details?.[detail] ?? 'white')
        : spec.props?.includes(body)
          ? 'white'
          : spec.unfilled?.includes(body)
            ? 'none'
            : 'body';
    // the border fills the body's shapes white, so no dark gap shows between the outline and the colour
    const borderFill = how === 'body' ? ` fill="${WHITE}"` : '';
    border.push(`<use href="#${id}"${borderFill} stroke-width="${p.weight + 44}"/>`);
    const first = spec.fillFirst?.includes(i) && how !== 'none';
    if (first) under.push(`<use href="#${id}" fill="${colour(how)}"/>`);
    ink.push(`<use href="#${id}" fill="${first ? 'none' : colour(how)}" stroke-width="${p.weight}"/>`);
    for (const q of patches) if (q.after === i) ink.push(patch(q, ' stroke="none"'));
    if (spec.strokeOver?.includes(i)) over.push(`<use href="#${id}" fill="none" stroke-width="${p.weight}"/>`);
  });
  under.push(...patches.filter((q) => q.after === undefined).map((q) => patch(q)));
  const w = width + 2 * PAD;
  const h = height + 2 * PAD;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-${PAD} -${PAD} ${w} ${h}" width="${w}" height="${h}">` +
    `<defs>${defs.join('')}</defs>` +
    `<g fill="none" stroke="${WHITE}" stroke-linecap="round" stroke-linejoin="round">${border.join('')}</g>` +
    (under.length ? `<g>${under.join('')}</g>` : '') +
    `<g stroke="${INK}" stroke-linecap="round" stroke-linejoin="round">${ink.join('')}${over.join('')}</g>` +
    `</svg>\n`
  );
}

/** A line per path of a doodle, for writing a spec: its index among all, its kind's index, where it starts and ends. */
export function listPaths(svg: string): string[] {
  let body = -1;
  let detail = -1;
  return readPaths(svg).paths.map((p, i) => {
    const n = (p.d.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
    const at = (x = 0, y = 0) => `${Math.round(x)},${Math.round(y)}`;
    const kind = p.weight >= 28 ? `body ${++body}` : `detail ${++detail}`;
    const closed = /z\s*$/i.test(p.d) ? ', closed' : '';
    return `${i}: ${kind}${p.black ? ' (black)' : ''}, from ${at(n[0], n[1])} to ${at(n.at(-2), n.at(-1))}${closed}`;
  });
}

if (import.meta.main) {
  const listing = process.argv.indexOf('--paths');
  if (listing >= 0) {
    for (const pose of process.argv.slice(listing + 1)) {
      console.log(`${pose}:\n  ${listPaths(readFileSync(`${FIGURES}nino-${pose}.svg`, 'utf8')).join('\n  ')}`);
    }
    process.exit(0);
  }
  const check = process.argv.includes('--check');
  let stale = 0;
  let total = 0;
  for (const [pose, spec] of Object.entries(STICKERS)) {
    const out = sticker(readFileSync(`${FIGURES}nino-${pose}.svg`, 'utf8'), spec);
    total += out.length;
    const file = `${OUT}nino-${pose}.svg`;
    if (check) {
      let now = '';
      try {
        now = readFileSync(file, 'utf8');
      } catch {}
      if (now !== out) {
        stale++;
        console.error(`stale: ${file}`);
      }
    } else writeFileSync(file, out);
  }
  console.log(`${Object.keys(STICKERS).length} stickers, ${(total / 1024).toFixed(1)} KB${check ? (stale ? `, ${stale} stale` : ', up to date') : ''}`);
  if (stale) process.exit(1);
}
