// The Celebration and the failed Check as the user approved them on 28 Nov: the title and its plate in the middle of the
// screen with the light behind the title (D330), the Desgraciat's end as a Quina's (D331, no «QUINA POTRA!» on the
// projector), and the failed Check's dizzy squashed nino (D332); and calm and clean since 29 Nov (F9): no drum behind it,
// no ninos, cutting in under its flash.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { flowOf } from '../../../../../packages/ui/flow.ts';
import { FIXTURES, FIXTURE_NAMES } from '../../../../../packages/ui/fixtures/states.ts';
import { SAMPLE_PLAN } from '../../../../../packages/ui/fixtures/plan.ts';
import { NINO_FOR, ninoFor } from '../../../../../packages/ui/concepts.ts';
import { STAGE } from '../../../../stage/config.ts';
import { STAGE_TEXT } from '../../../../stage/strings.ts';
import { celebrationLook, stageView } from '../../../../stage/view.ts';

const NOW = 1_800_000_000_000;
const STAGE_DIR = new URL('../../../../stage/', import.meta.url);
const CSS = readFileSync(new URL('stage.css', STAGE_DIR), 'utf8');
const NINOS = new URL('../../../../../packages/ui/assets/ninos/', import.meta.url);

/** The declarations of the stage.css rule with exactly this selector. */
function rule(selector: string): string {
  const at = CSS.indexOf(`\n${selector} {`);
  assert.ok(at >= 0, `no rule ${selector}`);
  return CSS.slice(at, CSS.indexOf('}', at));
}

test('the title and its plate sit in the middle of the screen, as board Projector-Linia-D302 draws them (D330)', () => {
  assert.deepEqual({ ...STAGE.celebration.bingo }, { titleTop: 300, plateTop: 610, lightAt: 422 });
  // The stage draws them from the config: celebration.ts sets the variables, stage.css places by them.
  const source = readFileSync(new URL('render/celebration.ts', STAGE_DIR), 'utf8');
  for (const name of ['title-top', 'plate-top', 'light-at']) assert.match(source, new RegExp(`'--celebration-${name}'`), name);
  assert.match(rule('.celebration .shout'), /top: var\(--celebration-title-top\);/);
  assert.match(rule('.celebration__round'), /top: var\(--celebration-plate-top\);/);
});

test("the rays turn behind the title's middle, so the light comes from behind «LÍNIA!» (D330)", () => {
  assert.match(rule('.celebration__rays'), /top: var\(--celebration-light-at\);/);
  // «LÍNIA!» is 272 px type at line height 0.9: its middle is 122 px under its top, above the plate.
  for (const { titleTop, plateTop, lightAt } of Object.values(STAGE.celebration)) {
    assert.equal(lightAt, titleTop + Math.round((272 * 0.9) / 2));
    assert.ok(lightAt < plateTop);
  }
});

test("a Line's Celebration, with no sponsors round it, sits in the middle of the sky under the garland (the user, 17 Dec 2026)", () => {
  const { line, bingo } = STAGE.celebration;
  // The same composition as the Quina's, moved down whole.
  const down = line.titleTop - bingo.titleTop;
  assert.deepEqual({ ...line }, { titleTop: bingo.titleTop + down, plateTop: bingo.plateTop + down, lightAt: bingo.lightAt + down });
  // The sky over it (from the garland's lowest bulbs) and under it, to within 45 px. Its ink, as Chrome draws it: 35 px
  // over the title's top (the Í's accent, tilted) to 146 px under the plate's top (its shadow, tilted).
  const above = line.titleTop - 35 - STAGE.celebrationCollage.top;
  const below = STAGE.box.height - (line.plateTop + 146);
  assert.ok(Math.abs(above - below) <= 45, `${above} px over it, ${below} px under it`);
  // With no sponsors the empty collage isn't there at all, for a screen reader either.
  const source = readFileSync(new URL('render/celebration.ts', STAGE_DIR), 'utf8');
  assert.match(source, /setHidden\(this\.collage\.root, !body\.sponsors\.length\);/);
});

test('no drum and no ninos behind or round a Celebration: it draws on the plain night sky (F9)', () => {
  assert.doesNotMatch(CSS, /celebration-drum-cover|celebration__sticker|stage-delay-ninos/);
  assert.ok(!('celebration' in STAGE.stickers), 'no nino pool for a Celebration');
  const source = readFileSync(new URL('render/celebration.ts', STAGE_DIR), 'utf8');
  assert.doesNotMatch(source, /ninosFor|setNino|stickerImage/);
});

test('the Celebration cuts in under its flash: the drum\'s band and the scene before it go at once, it doesn\'t rise (F9)', () => {
  // With motion: no fade of the band's cover, no rise or fade of the scene; stage.ts hides the scene before it at once.
  assert.match(CSS, /@media \(prefers-reduced-motion: no-preference\) \{\n  \.stage-root\[data-scene='celebration'\] \.stage__drum-cover \{\n    transition: none;/);
  assert.match(CSS, /@media \(prefers-reduced-motion: no-preference\) \{\n  \.scene--celebration\[data-anim='scene-enter'\]\.is-entering \{\n    opacity: 1;\n    transform: none;/);
  const stage = readFileSync(new URL('stage.ts', STAGE_DIR), 'utf8');
  assert.match(stage, /if \(scene === 'celebration' && !this\.reducedMotion\) \{\n      previous\.classList\.remove\('is-leaving'\);\n      setHidden\(previous, true\);/);
});

test("the Desgraciat's end is a Quina's Celebration (D331): «QUINA!», the plate naming the round", () => {
  assert.equal(celebrationLook('standing'), 'bingo');
  assert.equal(celebrationLook('bingo'), 'bingo');
  assert.equal(celebrationLook('line'), 'line');
  for (const name of ['celebrationStanding', 'finaleCelebration'] as const) {
    const state = FIXTURES[name](NOW).state;
    const view = stageView(state, flowOf(state), SAMPLE_PLAN, null);
    if (view.body.scene !== 'celebration') return assert.fail(`${name}: ${view.body.scene}`);
    assert.equal(view.body.kind, 'bingo', name);
    assert.equal(STAGE_TEXT.shout[view.body.kind], 'QUINA!');
    assert.equal(view.body.round.label, 'Quina del Desgraciat');
  }
  assert.deepEqual(Object.keys(STAGE.confetti).sort(), ['bingo', 'line']);
  assert.ok(!('lastStanding' in NINO_FOR), 'no pool of its own');
});

/** Every file under a folder. */
function filesIn(dir: URL): URL[] {
  return readdirSync(dir).flatMap((name) => {
    const url = new URL(name, dir);
    return statSync(url).isDirectory() ? filesIn(new URL(`${name}/`, dir)) : [url];
  });
}

test('no «POTRA» anywhere on the projector: its code, its words, any scene it draws (D331)', () => {
  for (const file of filesIn(STAGE_DIR)) assert.doesNotMatch(readFileSync(file, 'utf8'), /potra/i, file.pathname);
  assert.doesNotMatch(JSON.stringify(STAGE_TEXT, (_, v: unknown) => (typeof v === 'function' ? String(v) : v)), /potra/i);
  for (const name of FIXTURE_NAMES) {
    const state = FIXTURES[name](NOW).state;
    assert.doesNotMatch(JSON.stringify(stageView(state, flowOf(state), SAMPLE_PLAN, null)), /potra/i, name);
  }
});

test("the failed Check's nino is the squashed one with the dizzy drawing over its head, in cyan (D332)", () => {
  assert.equal(STAGE.stickers.checkFailed, 'failedCheck');
  assert.deepEqual([...NINO_FOR.failedCheck], ['espatxarrat-efecte'], 'it replaces the falling nino');
  for (const card of [1, 57, 332]) assert.equal(ninoFor('failedCheck', card), 'espatxarrat-efecte');
  // The same cyan body as the squashed nino of U232 (b) (tools/ninos/stickers.ts).
  const fills = (pose: string) => new Set(readFileSync(new URL(`nino-${pose}.svg`, NINOS), 'utf8').match(/#[0-9A-F]{6}/g));
  assert.ok(fills('espatxarrat-efecte').has('#5CC8FF'));
  assert.ok(!fills('espatxarrat-efecte').has('#FF4FA3'), 'no longer pink');
  // Beside the ✗ where the board has it: 357 px wide in the box (61.5 % of the 580 px ✗), at −6° on screen like the ✗.
  const sticker = rule('.check-result__sticker');
  assert.match(sticker, /width: 61\.5%;/);
  assert.match(sticker, /rotate: 0deg;/);
  assert.match(rule('.check-result:is([data-result=\'incomplete\'], [data-result=\'notValid\'])'), /rotate: -6deg;/);
});

/** The `@media (prefers-reduced-motion: no-preference)` blocks of stage.css, as one text. */
function withMotion(): string {
  const out: string[] = [];
  const open = '@media (prefers-reduced-motion: no-preference) {';
  for (let at = CSS.indexOf(open); at >= 0; at = CSS.indexOf(open, at + 1)) {
    let depth = 0;
    let end = at + open.length - 1;
    for (; end < CSS.length; end++) {
      if (CSS[end] === '{') depth++;
      else if (CSS[end] === '}' && --depth === 0) break;
    }
    out.push(CSS.slice(at, end + 1));
  }
  return out.join('\n');
}

test("after a Celebration the next screen comes in from its edges (celebrate-end, F9), only with motion; it fades either way", () => {
  const motion = withMotion();
  // after a Line: the drum's rail slides down from above the band, the last-3 row up from under the screen
  assert.match(motion, /\.stage__drum-rail\[data-anim='celebrate-end'\]\.is-entering \{\n    translate: 0 -100%;/);
  assert.match(motion, /\.scene--play\[data-anim='celebrate-end'\]\.is-entering \.play__recent \{\n    translate: 0 calc\(100% \+ 36px\);/);
  // the Break: the timeline from above, the countdown and price from 0.9, the wall from below
  assert.match(motion, /\.scene--interval\[data-anim='celebrate-end'\]\.is-entering \.interval__timeline \{\n    translate: -50% calc\(-1 \* \(var\(--timeline-top\) \+ var\(--timeline-h\)\)\);/);
  assert.match(motion, /\.scene--interval\[data-anim='celebrate-end'\]\.is-entering \.interval__main \{\n    scale: 0\.9;/);
  assert.match(motion, /\.scene--interval\[data-anim='celebrate-end'\]\.is-entering \.interval__wall \{\n    translate: 0 100%;/);
  // the night's end: the title from above, the credits from below
  assert.match(motion, /\.scene--after\[data-anim='celebrate-end'\]\.is-entering \.after__title \{\n    translate: 0 calc\(-100% - var\(--stage-pad\)\);/);
  assert.match(motion, /\.scene--after\[data-anim='celebrate-end'\]\.is-entering \.credits \{\n    translate: 0 100%;/);
  // the scene itself only fades in, with or without motion (no rise)
  assert.match(rule(".scene[data-anim='celebrate-end'].is-entering"), /opacity: 0;/);
  assert.doesNotMatch(rule(".scene[data-anim='celebrate-end'].is-entering"), /transform/);
  // every piece is in place within STAGE.celebrateEndMs (the drum's 120 + 700 ms is the longest)
  const ms = (name: string) => Number(CSS.match(new RegExp(`${name}: (\\d+)ms;`))?.[1]);
  const longest = Math.max(
    ms('--stage-delay-drum-return') + ms('--stage-dur-drum-return'),
    ms('--stage-delay-row-return') + ms('--stage-dur-row-return'),
    ms('--stage-delay-edge-rise') + ms('--stage-dur-edge-rise'),
    ms('--stage-delay-credits-rise') + ms('--stage-dur-edge-rise'),
    ms('--stage-delay-grow-in') + ms('--stage-dur-grow-in'),
  );
  assert.ok(longest > 0 && longest <= STAGE.celebrateEndMs, `${longest} ms`);
});

test("F65: the round leaves for a Check or a Celebration as it comes back after a Line, backwards (round-leave), only with motion", () => {
  const motion = withMotion();
  const stage = readFileSync(new URL('stage.ts', STAGE_DIR), 'utf8');
  // From the round to a Check or a Celebration, with motion; the incoming scene comes in at once as before.
  assert.match(stage, /if \(from === 'play' && \(scene === 'check' \|\| scene === 'celebration'\) && !this\.reducedMotion\) this\.roundLeave\(previous, scene\);/);
  assert.match(stage, /playAnim\(el, 'round-leave'\);\n    playAnim\(this\.rail, 'round-leave'\);/);
  // The drum slides up out of its band (the way it came down), the band's cover off meanwhile; the row down off the screen.
  assert.match(motion, /\.stage__drum-rail\[data-anim='round-leave'\] \{\n    translate: 0 -100%;\n    transition: translate var\(--stage-dur-drum-return\) var\(--stage-ease-in\);/);
  assert.match(motion, /\[data-leave='round'\] \.stage__drum-cover \{\n    opacity: 0;\n    transition: none;/);
  assert.match(motion, /\.scene--play\[data-anim='round-leave'\] \.play__recent \{\n    translate: 0 calc\(100% \+ 36px\);\n    transition: translate var\(--stage-dur-row-return\) var\(--stage-ease-in\);/);
  // The rest fades where it stands; the row doesn't (the scene's root keeps its opacity, so the row is seen going).
  assert.match(motion, /\.scene--play\[data-anim='round-leave'\] > :not\(\.play__recent\) \{\n    opacity: 0;/);
  assert.doesNotMatch(CSS, /\.scene--play\[data-anim='round-leave'\] \{\n    opacity: 0;/);
  // All of it is gone before the round's screen hides; the drum comes back when it is shown again.
  const ms = (name: string) => Number(CSS.match(new RegExp(`${name}: (\\d+)ms;`))?.[1]);
  assert.ok(Math.max(ms('--stage-dur-drum-return'), ms('--stage-dur-row-return')) < STAGE.roundLeaveMs);
  assert.match(stage, /if \(drum && this\.rail\.dataset\.anim === 'round-leave'\) delete this\.rail\.dataset\.anim;/);
});

test('a Celebration on screen spreads its stickers again when the screen changes shape (F7: a window moved to another display)', () => {
  const stage = readFileSync(new URL('stage.ts', STAGE_DIR), 'utf8');
  const layout = stage.slice(stage.indexOf('  private layout(): void {'));
  assert.match(layout.slice(0, layout.indexOf('\n  }\n')), /this\.scenes\.celebration\.relayout\(fit\.width\);/);
  const source = readFileSync(new URL('render/celebration.ts', STAGE_DIR), 'utf8');
  assert.match(source, /relayout\(boxWidth: number\): void \{\n    if \(!this\.body \|\| this\.root\.hidden \|\| boxWidth === this\.spreadWidth\) return;\n    this\.showSponsors\(this\.body\);/);
});

test("the Celebration's stickers lie inside the screen on every shape, and spread to both sides of the title (F7, F9)", async () => {
  const { fitBox } = await import('../../../../stage/model/layout.ts');
  const { COLLAGE_LOOKS, boxObstacle, placedPolygon, stickerCollagePages } = await import('../../../../../packages/ui/components/sticker-collage.ts');
  // prepared stickers of every shape, about one area (the logo-soup sizing, D336): badges, wordmarks, a tall one
  const aspects = [1.05, 1, 4.2, 1.35, 1, 1.6, 0.8, 2.1];
  const stickers = aspects.map((aspect, i) => {
    const width = Math.sqrt(aspect) * 455 * (0.85 + 0.075 * (i % 5));
    return { id: `s${i}`, width, height: width / aspect };
  });
  const { top, inset, margin } = STAGE.celebrationCollage;
  const look = COLLAGE_LOOKS.projector;
  for (const [vw, vh] of [[1024, 768], [1280, 800], [1440, 900], [1920, 1080], [2560, 1080]]) {
    // the box as stage.ts lays it out: the whole screen (F7); the shout and its plate in its middle, as the stage measures
    // them (celebration.ts collagePlace: grown by `margin`, at their tilts)
    const box = fitBox(vw, vh, STAGE.box.width, STAGE.box.height);
    const grown = (x: number, y: number, w: number, h: number) => ({ x: x - margin, y: y - margin, width: w + 2 * margin, height: h + 2 * margin });
    const obstacles = [
      boxObstacle(grown((box.width - 700) / 2, STAGE.celebration.bingo.titleTop, 700, 245), -5),
      boxObstacle(grown((box.width - 360) / 2, STAGE.celebration.bingo.plateTop, 360, 132), 2),
    ];
    const region = { x: inset, y: top, width: box.width - 2 * inset, height: box.height - top - inset };
    const middle = box.width / 2;
    for (const n of [3, 5, 8]) {
      const pages = stickerCollagePages(stickers.slice(0, n), { ...look, region, obstacles, seed: `3:bingo@${vw}` });
      assert.equal(pages.flatMap((p) => p.placed).length, n, `${vw}×${vh}, ${n}: every sticker placed`);
      for (const page of pages) {
        for (const p of page.placed) {
          // the whole rectangle on the screen, at least the region's inset and the clearance from its edges
          const min = inset + look.clearance - 1e-6;
          for (const q of placedPolygon(p)) {
            assert.ok(q.x >= min && q.x <= box.width - min && q.y >= top + look.clearance - 1e-6 && q.y <= box.height - min, `${vw}×${vh}, ${n}: ${p.id} at ${q.x.toFixed(0)},${q.y.toFixed(0)} leaves the ${box.width}×${box.height} screen`);
          }
        }
        if (page.placed.length < 3) continue;
        // balanced: stickers on both sides of the title, their weight near the middle, no half of the screen empty
        assert.ok(page.placed.some((p) => p.x < middle) && page.placed.some((p) => p.x > middle), `${vw}×${vh}, ${n}: both halves`);
        const area = page.placed.reduce((sum, p) => sum + p.width * p.height, 0);
        const cx = page.placed.reduce((sum, p) => sum + p.x * p.width * p.height, 0) / area;
        assert.ok(Math.abs(cx - middle) < 0.15 * box.width, `${vw}×${vh}, ${n}: weighted to ${cx.toFixed(0)} of ${box.width}`);
        // they come in alternating sides of the middle, so no half waits empty while they slap on
        const sides = [...page.placed].sort((a, b) => a.order - b.order).slice(0, 3).map((p) => p.x < middle);
        assert.ok(sides[1] !== sides[0] || sides[2] !== sides[0], `${vw}×${vh}, ${n}: the first three all on one side`);
      }
    }
  }
});
