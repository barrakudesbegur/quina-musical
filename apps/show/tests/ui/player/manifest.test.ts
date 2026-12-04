// The installable player (D221, D223): the manifest the page links, its icons at the names the cloud serves, and
// its colours from the tokens.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { pageApps } from '../../../relay/build-stamp.ts';

const APPS = new URL('../../../../', import.meta.url);
const PLAYER = new URL('player/', APPS);
const read = (path: string) => fs.readFileSync(new URL(path, PLAYER));
const manifest = JSON.parse(String(read('public/player.webmanifest'))) as Record<string, unknown> & {
  icons: { src: string; sizes: string; type: string; purpose: string }[];
  related_applications: { platform: string; url: string }[];
};
const token = (name: string): string => {
  const css = String(fs.readFileSync(new URL('../../../../../packages/ui/tokens.css', import.meta.url)));
  const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  assert.ok(match, name);
  return match[1].toLowerCase();
};
/** A PNG's width and height, from its header. */
const pngSize = (bytes: Buffer): [number, number] => {
  assert.equal(bytes.subarray(1, 4).toString(), 'PNG');
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
};

test('the manifest: its name, a stable id, standalone, and no start_url (an iPhone opens the page it was added from)', () => {
  assert.equal(manifest.name, 'Quina Musical');
  assert.equal(manifest.id, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.lang, 'ca');
  assert.ok(!('start_url' in manifest));
  assert.equal(manifest.prefer_related_applications, false);
  assert.deepEqual(manifest.related_applications, [{ platform: 'webapp', url: '/player.webmanifest' }]);
});

test('the manifest’s colours are the night sky’s token, as the page’s theme-color', () => {
  const night = token('color-night');
  assert.equal(manifest.theme_color, night);
  assert.equal(manifest.background_color, night);
  assert.match(String(read('index.html')), new RegExp(`<meta name="theme-color" content="${night}"`));
});

test('the icons exist at the names and sizes the manifest and the cloud name', () => {
  const sizes: Record<string, number> = {
    'player-192.png': 192,
    'player-512.png': 512,
    'player-maskable-512.png': 512,
    'player-badge-96.png': 96,
    'apple-touch-icon-180.png': 180,
  };
  for (const [name, side] of Object.entries(sizes)) assert.deepEqual(pngSize(read(`public/icons/${name}`)), [side, side], name);
  for (const icon of manifest.icons) {
    const side = sizes[icon.src.replace('/icons/', '')];
    assert.ok(side, icon.src);
    assert.equal(icon.sizes, `${side}x${side}`);
    assert.equal(icon.type, 'image/png');
  }
  assert.ok(manifest.icons.some((i) => i.purpose === 'maskable'));
  assert.ok(manifest.icons.some((i) => i.purpose === 'any' && i.sizes === '192x192'));
  assert.ok(manifest.icons.some((i) => i.purpose === 'any' && i.sizes === '512x512'));
});

test('the player page links the manifest and the Apple icon at the site’s root', () => {
  const html = String(read('index.html'));
  assert.match(html, /<link rel="manifest" href="\/player\.webmanifest" \/>/);
  assert.match(html, /<link rel="apple-touch-icon" href="\/icons\/apple-touch-icon-180\.png" \/>/);
});

/** The tab icon (the user, 4 Dec: circular): tools/ninos/app-icons.ts's disc, as SVG and as PNGs for a browser that
 *  draws no SVG icon, linked the same way from every page the build serves. */
const FAVICON_LINKS = [
  '<link rel="icon" href="/icons/favicon-32.png" sizes="32x32" type="image/png" />',
  '<link rel="icon" href="/icons/favicon-48.png" sizes="48x48" type="image/png" />',
  '<link rel="icon" href="/icons/favicon.svg" type="image/svg+xml" />',
];

test('the tab icon: a disc as SVG, transparent outside it, and its PNGs at 32 and 48 px', () => {
  const svg = String(read('public/icons/favicon.svg'));
  const box = svg.match(/<svg [^>]*viewBox="(\d+) (\d+) (\d+) (\d+)"/);
  assert.ok(box, 'a viewBox');
  const [x, y, w, h] = box.slice(1).map(Number);
  assert.equal(w, h, 'square');
  const disc = svg.match(/<clipPath id="fav-disc"><circle cx="(\d+)" cy="(\d+)" r="(\d+)"\/><\/clipPath><g clip-path="url\(#fav-disc\)">/);
  assert.ok(disc, 'the whole drawing clipped to one circle');
  assert.deepEqual(disc.slice(1).map(Number), [x + w / 2, y + h / 2, w / 2], 'the circle fills the square');
  assert.deepEqual(pngSize(read('public/icons/favicon-32.png')), [32, 32]);
  assert.deepEqual(pngSize(read('public/icons/favicon-48.png')), [48, 48]);
});

test('every page links the same circular tab icon, and only it', () => {
  const engine = fs.readdirSync(new URL('show/engine/', APPS)).filter((f) => f.endsWith('.html')).map((f) => `show/engine/${f}`);
  // The cloud's placeholder too (a deploy without the UI build serves it at the root).
  const pages = [...pageApps(APPS.pathname).map((name) => `${name}/index.html`), 'ds/index.html', 'show/remote/index.html', ...engine, 'cloud/static/index.html'];
  for (const app of ['player', 'console', 'admin', 'stage']) assert.ok(pages.includes(`${app}/index.html`), app);
  assert.ok(pages.includes('show/engine/show.html'));
  for (const page of pages) {
    const html = String(fs.readFileSync(new URL(page, APPS)));
    for (const link of FAVICON_LINKS) assert.ok(html.includes(link), `${page}: ${link}`);
    assert.equal(html.match(/<link rel="icon"/g)?.length, FAVICON_LINKS.length, `${page}: no other icon`);
  }
});
