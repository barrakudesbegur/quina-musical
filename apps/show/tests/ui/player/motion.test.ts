// Ajustos › «Animacions» (apps/player/logic/motion.ts, calm.css; ANIMATIONS.md › Principles 8): the pick, kept on the phone,
// and what the phone itself asks. And every loop on the phone's page is sorted: it tells something, or it is atmosphere
// and calm.css stops it. A new loop fails here until it is in one list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import postcss, { list, type Rule } from 'postcss';
import { slowFrames } from '../../../../player/logic/frame-pace.ts';
import { motionInUse } from '../../../../player/logic/motion.ts';
import { emptyData, readData, setMotion } from '../../../../player/logic/storage.ts';

test("all moves until the player picks; the phone's own request always wins, and the pick is back after it", () => {
  const none = { ask: null, picked: null };
  assert.deepEqual(motionInUse(none), { level: 'all', why: 'default' });
  assert.deepEqual(motionInUse({ ...none, picked: 'few' }), { level: 'few', why: 'pick' });
  assert.deepEqual(motionInUse({ ...none, ask: 'reducedMotion', picked: 'all' }), { level: 'none', why: 'phone' });
  assert.deepEqual(motionInUse({ ask: 'dataSaver', picked: 'few' }), { level: 'none', why: 'phone' });
});

test('room limits cap motion without increasing a lower choice, and Auto only adapts unpicked phones', () => {
  const input = { ask: null, picked: null, slow: true } as const;
  assert.equal(motionInUse({ ...input, mode: 'auto', slow: false }).level, 'all');
  assert.deepEqual(motionInUse({ ...input, mode: 'auto' }), { level: 'few', why: 'slow' });
  assert.equal(motionInUse({ ...input, mode: 'auto', picked: 'all' }).level, 'all');
  assert.equal(motionInUse({ ...input, mode: 'free' }).level, 'all');
  assert.equal(motionInUse({ ...input, mode: 'few', picked: 'all' }).level, 'few');
  assert.equal(motionInUse({ ...input, mode: 'few', picked: 'none' }).level, 'none');
  assert.equal(motionInUse({ ...input, mode: 'none', picked: 'all' }).level, 'none');
  for (const mode of ['free', 'auto', 'few', 'none'] as const) {
    assert.equal(motionInUse({ ...input, mode, ask: 'reducedMotion' }).why, 'phone');
    assert.equal(motionInUse({ ...input, mode, ask: 'dataSaver' }).level, 'none');
  }
  assert.equal(setMotion(setMotion(emptyData('26'), 'all'), null).motion, null);
});

test('frame samples distinguish sustained stutters from steady low power mode and interruptions', () => {
  for (const fps of [120, 90, 60, 30]) {
    const smooth = Array.from({ length: fps }, () => 1000 / fps);
    assert.equal(slowFrames(smooth), false);
    assert.equal(slowFrames([...smooth, 150]), false);
    const uneven = smooth.map((v, i) => i % 4 === 0 ? 50 : v);
    assert.equal(slowFrames(uneven), fps !== 30);
    assert.equal(slowFrames([...uneven, 620]), false);
  }
  assert.equal(slowFrames(Array.from({ length: 20 }, () => 60)), true);
  assert.equal(slowFrames(Array.from({ length: 8 }, () => 200)), true);
  assert.equal(slowFrames([60, 70]), false);
});

test('the pick is kept on the phone; older data and junk have none', () => {
  const data = setMotion(emptyData('26'), 'few');
  assert.equal(readData(JSON.stringify(data), '26').data.motion, 'few');
  assert.equal(readData(JSON.stringify({ ...data, motion: 'lots' }), '26').data.motion, null);
  const { motion: _, ...older } = data;
  assert.equal(readData(JSON.stringify(older), '26').data.motion, null);
  assert.equal(setMotion(data, 'few'), data);
});

/** Loops that tell something: the phone is working or waiting for the player, and the garland (the Heat, on the beat). */
const TELLS = new Set([
  'button-busy-dot', 'ds-notice-dot', 'number-disc-wait', 'number-field-caret', 'player-qr-sweep', 'player-jiggle',
  'bank-leaving-pulse', 'bizum-ring', 'order-pill-halo',
  'player-garland-beat', 'player-garland-breathe', 'player-garland-wave', 'player-garland-chase', 'player-garland-flicker',
  'player-garland-flame', 'player-garland-party', 'player-garland-win',
]);
/** Loops that are atmosphere, by the selector in calm.css that stops each. `null`: its element isn't there without atmosphere. */
const ATMOSPHERE: Readonly<Record<string, string | null>> = {
  'player-mark-bob': '[data-bob]',
  'player-dance-moves': '[data-bob]',
  'player-dance-hop': '[data-dance]',
  'player-dance-squash': '[data-dance]',
  'player-dance-hit': '[data-dance]',
  'player-dance-first': '[data-dance]',
  'player-dance-rock': '.card-tile__word',
  'player-dance-ring': '.card-cell__art::after',
  'player-your-song-sweep': '.your-song__beam',
  'player-your-song-rise': null,
  'running-ring': '.running-ring__strip',
  'number-disc-run': '.number-disc__ring circle',
  'home-hint-nudge': '.home-hint__button .icon-button__leading',
  'break-now': '.break__ring[data-now] .ring__value',
  'nino-sway': '.nino[data-motion]',
  'nino-breathe': '.nino[data-motion]',
  'order-pill-beams': '.order-pill-beams',
  'ds-pattern-pan': '.ds-pattern::before',
};
/** In sheets the phone loads for other parts of them: never on its page (the projector's strip and its cells, the console's ring). */
const ELSEWHERE = new Set(['card-cell-run', 'sponsor-pan', 'ds-ring-turn', 'ds-ring-breathe']);

const REPO = resolve(import.meta.dirname, '../../../../..');

/** Every stylesheet the phone's entry reaches, a component's <style> included. */
function phoneSheets(): { file: string; css: string }[] {
  const seen = new Set<string>();
  const out: { file: string; css: string }[] = [];
  const walk = (file: string): void => {
    if (seen.has(file) || !existsSync(file)) return;
    seen.add(file);
    const text = readFileSync(file, 'utf8');
    const name = relative(REPO, file);
    if (file.endsWith('.css')) out.push({ file: name, css: text });
    if (file.endsWith('.svelte')) for (const m of text.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) out.push({ file: name, css: m[1]! });
    for (const m of text.matchAll(/(?:from|import)\s*(?:\(|url\()?\s*['"](\.[^'"?]+)/g)) walk(resolve(dirname(file), m[1]!));
  };
  walk(resolve(REPO, 'apps/player/main.ts'));
  return out;
}

const chain = (rule: Rule): string => {
  const out = [rule.selector];
  for (let p = rule.parent as { type: string; name?: string; params?: string; selector?: string; parent?: unknown } | undefined; p && p.type !== 'root'; p = p.parent as typeof p) out.push(p.selector ?? `@${p.name} ${p.params}`);
  return out.join(' | ');
};

const sheets = phoneSheets();

test('every loop on the phone is sorted, and calm.css stops each that is atmosphere', () => {
  assert.ok(sheets.length > 40, 'the crawl found the sheets');
  const calm = sheets.find((s) => s.file === 'apps/player/calm.css')!.css.replace(/\/\*[\s\S]*?\*\//g, '');
  const found = new Set<string>();
  for (const { file, css } of sheets) {
    postcss.parse(css).walkDecls(/^animation$/, (decl) => {
      for (const one of list.comma(decl.value).filter((v) => /\binfinite\b/.test(v))) {
        const name = one.trim().split(/\s+/)[0]!;
        found.add(name);
        assert.ok(TELLS.has(name) || name in ATMOSPHERE || ELSEWHERE.has(name), `${file}: the loop ${name} is in neither list (does it tell something, or is it atmosphere?)`);
        const stop = ATMOSPHERE[name];
        if (stop) assert.ok(calm.includes(stop), `calm.css doesn't stop ${name} (${stop})`);
      }
    });
  }
  for (const name of [...TELLS, ...Object.keys(ATMOSPHERE)]) assert.ok(found.has(name) || name === 'number-field-caret', `${name} is gone: take it off the list`);
});

test("«Cap» is reduced motion: every moving rule on the phone also waits for the page's own data-motion", () => {
  for (const { file, css } of sheets) {
    postcss.parse(css).walkRules((rule) => {
      const where = chain(rule);
      if (!/prefers-reduced-motion: no-preference/.test(where) || !rule.some((n) => n.type === 'decl' && /^(animation|transition|scroll-behavior)$/.test(n.prop))) return;
      const elsewhere = /sponsor-strip|data-density='console'/.test(where);
      const own = /card-turn__card/.test(where); // undone by its own [data-motion='reduced'] rule
      assert.ok(/data-motion/.test(where) || elsewhere || own, `${file}: ${rule.selector}`);
    });
  }
});
