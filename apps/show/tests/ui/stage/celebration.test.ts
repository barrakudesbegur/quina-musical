// The Celebration and the failed Check as the user approved them on 28 Nov: the title and its plate in the middle of the
// screen with the light behind the title (D330), the Desgraciat's end as a Quina's (D331, no «QUINA POTRA!» on the
// projector), and the failed Check's dizzy squashed nino (D332).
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
  assert.deepEqual({ ...STAGE.celebration }, { titleTop: 300, plateTop: 610, lightAt: 422 });
  // The stage draws them from the config: celebration.ts sets the variables, stage.css places by them.
  const source = readFileSync(new URL('render/celebration.ts', STAGE_DIR), 'utf8');
  for (const name of ['title-top', 'plate-top', 'light-at']) assert.match(source, new RegExp(`'--celebration-${name}'`), name);
  assert.match(rule('.celebration .shout'), /top: var\(--celebration-title-top\);/);
  assert.match(rule('.celebration__round'), /top: var\(--celebration-plate-top\);/);
});

test("the rays turn behind the title's middle, so the light comes from behind «LÍNIA!» (D330)", () => {
  assert.match(rule('.celebration__rays'), /top: var\(--celebration-light-at\);/);
  // «LÍNIA!» is 272 px type at line height 0.9: its middle is 122 px under its top, above the plate.
  const { titleTop, plateTop, lightAt } = STAGE.celebration;
  assert.equal(lightAt, titleTop + Math.round((272 * 0.9) / 2));
  assert.ok(lightAt < plateTop);
});

test("the drum's victory lap shows through dimmed to half behind a Celebration (D330)", () => {
  assert.match(CSS, /--stage-celebration-drum-cover: 0\.5;/);
  assert.match(rule(".stage-root[data-scene='celebration'][data-drum='shown'] .stage__drum-cover"), /opacity: var\(--stage-celebration-drum-cover\);/);
});

test("the Desgraciat's end is a Quina's Celebration (D331): «QUINA!», the Quina's ninos, the plate naming the round", () => {
  assert.equal(celebrationLook('standing'), 'bingo');
  assert.equal(celebrationLook('bingo'), 'bingo');
  assert.equal(celebrationLook('line'), 'line');
  for (const name of ['celebrationStanding', 'finaleCelebration'] as const) {
    const state = FIXTURES[name](NOW).state;
    const view = stageView(state, flowOf(state), SAMPLE_PLAN, null);
    if (view.body.scene !== 'celebration') return assert.fail(`${name}: ${view.body.scene}`);
    assert.equal(view.body.kind, 'bingo', name);
    assert.equal(STAGE_TEXT.shout[view.body.kind], 'QUINA!');
    assert.equal(STAGE.stickers.celebration[view.body.kind], 'bingoCelebration');
    assert.equal(view.body.round.label, 'Quina del Desgraciat');
  }
  assert.deepEqual(Object.keys(STAGE.stickers.celebration).sort(), ['bingo', 'line']);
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
  assert.match(rule('.check-result:is([data-result=\'incomplete\'], [data-result=\'fallen\'], [data-result=\'notValid\'])'), /rotate: -6deg;/);
});
