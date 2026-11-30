// The starry night sky (tokens.css `--sky-stars`, the phones' and the gallery's; `--sky-stars-large`, the projector's and
// the show page's under the drum). Until 30 Nov each sky was two dot gradients, one star in a 120 px (or 170 px) square
// and one in a 76 px (104 px) one, so the stars stood in a grid anyone could see (F63, the user: «the background we use
// for stars is too small, make it dynamic or larger so the pattern is not so clearly visible»). Now each layer is an SVG
// tile of stars scattered at random (seeded, so every screen draws the same sky), the bright stars and the faint ones in
// tiles of different prime sizes, so their pattern only comes round again after the two sizes' product (hundreds of
// thousands of px). The stars keep the old ones' look and number per area: the same soft dot (a solid core fading out at
// its rim, the gradients' stops), the same brightness, one bright star per 120² px (170² on the projector) and one faint
// per 76² (104²). Spread by best candidate on the tile's torus (each new star the farthest from the others, across the
// tile's edges too), so they lie evenly with no clumps and no seam; a star near an edge is drawn again past the opposite
// one, so a dot cut by the tile's edge is completed by its neighbour. The tiles are inline data URIs: no file, nothing to
// cache or precache, no WebP; drawn once by the browser at its tile size and repeated, no work per frame.
// tokens.css holds the generator's output between its `sky-stars` markers; apps/show/tests/ui/sky-stars.test.ts checks
// that it does (QUINA_WRITE_SKY=1 writes it). Pure.

/** One layer of stars: its tile, its stars' look and how many per area. */
export interface StarLayer {
  /** The square tile's side, px: a prime, unlike the other layer's. */
  tile: number;
  /** One star per `per` × `per` px, as the old grid had. */
  per: number;
  /** The solid core's radius and the rim's, px (the old gradient's stops). */
  core: number;
  rim: number;
  /** The core's opacity (white). */
  alpha: number;
  seed: number;
}

/** A sky: its bright layer, then its faint one (the CSS draws the first on top). */
export interface Sky {
  name: string;
  layers: readonly [StarLayer, StarLayer];
}

/** The phones' sky (and the gallery's), and the projector's: bigger, brighter stars further apart. */
export const SKIES: readonly Sky[] = Object.freeze([
  {
    name: '--sky-stars',
    layers: [
      { tile: 431, per: 120, core: 1.1, rim: 1.6, alpha: 0.5, seed: 0x5ca1ab1e },
      { tile: 337, per: 76, core: 0.9, rim: 1.3, alpha: 0.25, seed: 0x0ddba11 },
    ],
  },
  {
    name: '--sky-stars-large',
    layers: [
      { tile: 1021, per: 170, core: 1.4, rim: 2, alpha: 0.55, seed: 0x5eed5ca1 },
      { tile: 787, per: 104, core: 1.1, rim: 1.6, alpha: 0.28, seed: 0x1badb002 },
    ],
  },
]);

/** mulberry32, as everywhere else in the show: the same seed, the same sky. */
function seeded(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** How many candidates each new star is picked from (more: more even). */
const CANDIDATES = 12;

const round1 = (v: number): number => Math.round(v * 10) / 10;

/** The layer's stars, px in its tile, evenly scattered on the tile's torus (best candidate). */
export function layerStars(layer: StarLayer): { x: number; y: number }[] {
  const random = seeded(layer.seed);
  const n = Math.max(1, Math.round((layer.tile * layer.tile) / (layer.per * layer.per)));
  const stars: { x: number; y: number }[] = [];
  const wrapped = (a: number, b: number): number => {
    const d = Math.abs(a - b) % layer.tile;
    return Math.min(d, layer.tile - d);
  };
  for (let i = 0; i < n; i++) {
    let best = { x: 0, y: 0 };
    let bestDistance = -1;
    for (let c = 0; c < (i === 0 ? 1 : CANDIDATES); c++) {
      const candidate = { x: round1(random() * layer.tile), y: round1(random() * layer.tile) };
      let nearest = Infinity;
      for (const s of stars) nearest = Math.min(nearest, Math.hypot(wrapped(candidate.x, s.x), wrapped(candidate.y, s.y)));
      if (nearest > bestDistance) {
        bestDistance = nearest;
        best = candidate;
      }
    }
    stars.push(best);
  }
  return stars;
}

/** The layer's tile as SVG text: each star a soft dot (a radial gradient's solid core and fading rim), with its copies
 * past the opposite edges when it is near one. */
export function layerSvg(layer: StarLayer): string {
  const t = layer.tile;
  const dots: string[] = [];
  for (const { x, y } of layerStars(layer)) {
    const xs = [x, ...(x < layer.rim ? [x + t] : x > t - layer.rim ? [x - t] : [])];
    const ys = [y, ...(y < layer.rim ? [y + t] : y > t - layer.rim ? [y - t] : [])];
    for (const cx of xs) for (const cy of ys) dots.push(`<circle cx='${round1(cx)}' cy='${round1(cy)}' r='${layer.rim}'/>`);
  }
  const stop = Number((layer.core / layer.rim).toFixed(3));
  return (
    `<svg xmlns='http://www.w3.org/2000/svg' width='${t}' height='${t}'>` +
    `<radialGradient id='s'><stop offset='${stop}' stop-color='white' stop-opacity='${layer.alpha}'/><stop offset='1' stop-color='white' stop-opacity='0'/></radialGradient>` +
    `<g fill='url(#s)'>${dots.join('')}</g></svg>`
  );
}

/** The SVG as a CSS `url()` data URI (only the characters a data URI in CSS must escape). */
export function svgUrl(svg: string): string {
  return `url("data:image/svg+xml,${svg.replace(/%/g, '%25').replace(/#/g, '%23').replace(/</g, '%3C').replace(/>/g, '%3E').replace(/"/g, "'")}")`;
}

/** tokens.css's declarations for the skies: each sky's two tiles and their sizes. */
export function skyTokens(): string {
  return SKIES.map((sky) =>
    [
      `  ${sky.name}:\n${sky.layers.map((layer) => `    ${svgUrl(layerSvg(layer))}`).join(',\n')};`,
      `  ${sky.name}-size: ${sky.layers.map((layer) => `${layer.tile}px ${layer.tile}px`).join(', ')};`,
    ].join('\n'),
  ).join('\n');
}
