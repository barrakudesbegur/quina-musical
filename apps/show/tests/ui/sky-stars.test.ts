// The starry night (F63, the user: «the background we use for stars is too small, make it dynamic or larger so the
// pattern is not so clearly visible»): packages/ui/sky-stars.ts scatters each sky's stars in two seeded SVG tiles of
// different prime sizes, and tokens.css holds exactly what it writes (QUINA_WRITE_SKY=1 rewrites the block).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { SKIES, layerStars, layerSvg, skyTokens } from '../../../../packages/ui/sky-stars.ts';

const TOKENS = new URL('../../../../packages/ui/tokens.css', import.meta.url);
const OPEN = '  /* sky-stars { */\n';
const CLOSE = '  /* } sky-stars */\n';

test("tokens.css's skies are the generator's, as it writes them", () => {
  const css = readFileSync(TOKENS, 'utf8');
  const start = css.indexOf(OPEN);
  const end = css.indexOf(CLOSE);
  assert.ok(start > 0 && end > start, 'the markers');
  const block = `${skyTokens()}\n`;
  if (process.env.QUINA_WRITE_SKY === '1') {
    writeFileSync(TOKENS, css.slice(0, start + OPEN.length) + block + css.slice(end));
    return;
  }
  assert.equal(css.slice(start + OPEN.length, end), block, 'run QUINA_WRITE_SKY=1 node --test apps/show/tests/ui/sky-stars.test.ts');
});

test('each sky: two tiles of prime, different sizes, as many stars per area as the old grid, evenly spread, the same every time', () => {
  const prime = (n: number) => n > 1 && Array.from({ length: Math.floor(Math.sqrt(n)) - 1 }, (_, i) => i + 2).every((d) => n % d !== 0);
  for (const sky of SKIES) {
    const [bright, faint] = sky.layers;
    assert.ok(prime(bright.tile) && prime(faint.tile) && bright.tile !== faint.tile, `${sky.name}: ${bright.tile}, ${faint.tile}`);
    // The pattern comes round again only after both tiles do: far beyond any screen.
    assert.ok(bright.tile * faint.tile > 100_000);
    for (const layer of sky.layers) {
      const stars = layerStars(layer);
      assert.equal(stars.length, Math.round((layer.tile / layer.per) ** 2), 'the old grid\'s number per area');
      assert.deepEqual(layerStars(layer), stars, 'seeded: every screen draws the same sky');
      assert.ok(stars.every((s) => s.x >= 0 && s.x <= layer.tile && s.y >= 0 && s.y <= layer.tile));
      // Evenly spread: no two stars closer than a third of the old grid's spacing (across the tile's edges too).
      const wrap = (d: number) => Math.min(Math.abs(d) % layer.tile, layer.tile - (Math.abs(d) % layer.tile));
      let nearest = Infinity;
      for (let i = 0; i < stars.length; i++) for (let j = i + 1; j < stars.length; j++) nearest = Math.min(nearest, Math.hypot(wrap(stars[i]!.x - stars[j]!.x), wrap(stars[i]!.y - stars[j]!.y)));
      assert.ok(nearest > layer.per / 3, `${sky.name} ${layer.tile}: nearest pair ${nearest.toFixed(1)} px`);
      // Not a grid: the stars' rows and columns are all different.
      assert.ok(new Set(stars.map((s) => Math.round(s.x))).size > stars.length * 0.8);
      // The old look: the soft dot's core and rim, its brightness.
      assert.match(layerSvg(layer), new RegExp(`<stop offset='${Number((layer.core / layer.rim).toFixed(3))}' stop-color='white' stop-opacity='${layer.alpha}'/>`));
      assert.match(layerSvg(layer), new RegExp(`r='${layer.rim}'`));
    }
  }
  // Small enough to inline: a few kB a sky.
  assert.ok(skyTokens().length < 16_000, `${skyTokens().length} characters`);
});
