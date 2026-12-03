// The domain layer's registry (components-v2.md § 11.1; D210): the shared concepts (packages/ui/concepts.ts) and each
// app's presets (apps/console/actions.ts, apps/player/actions.ts) only name what exists, read well and never collide:
// - every preset has words (colour is never alone) and a palette a Button takes;
// - its icon is a drawing the app's icon set has; its sound a class the app's sprite has;
// - every note on its fill reads at 4.5:1 or better (D2's table), from the CSS's own values;
// - no two controls on one screen share a Wii key;
// - asDefault adds only the A key (no orange ring on a big button, F35), and keeps a cue's own ring.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONCEPTS } from '../../../../../packages/ui/concepts.ts';
import { PALETTE_COLORS } from '../../../../../packages/ui/components/types.ts';
import { SPRITES } from '../../../../../packages/ui/sounds/sprites.ts';
import { LINE_ICONS } from '../../../../../packages/ui/icons/line.ts';
import { ACTIONS, FX, ICONS, MINI, SCREENS, WII, asDefault, type ConsolePreset } from '../../../../console/actions.ts';
import { wiiBadgeButton } from '../../../../console/logic/wii-keys.ts';
import { PLAYER, PLAYER_CORNERS, PLAYER_ICONS, PLAYER_LINKS, confirmColors, type PlayerPreset } from '../../../../player/actions.ts';
import { AVAILABILITY_CHIP, ORDER, ORDER_BADGE, ORDER_PAYMENT_CHIP, ORDER_STEPS, type OrderButtonPreset } from '../../../../player/ordering/actions.ts';
import { barBadgeLook, barCornerLabel, type BarBadge } from '../../../../player/ordering/logic/corner.ts';
import { PILL_LOOK } from '../../../../player/ordering/logic/pill.ts';
import { contrast, fillAndText, paletteBlock, resolve } from './palette.ts';

const BUTTON_COLORS = ['orange', 'red', 'green', 'gold', 'cyan', 'purple', 'pink', 'navy', 'grey'];
const drawn = (icon: string) => icon in LINE_ICONS;

const entries = <T>(table: Record<string, T>) => Object.entries(table) as [string, T][];

test('every palette a component can name has its slots', () => {
  for (const color of PALETTE_COLORS) {
    const block = paletteBlock(color);
    assert.ok(block, `no data-color block for ${color}`);
    assert.ok(fillAndText(color).fill, `${color} has no fill that resolves to a colour`);
  }
});

test('the shared concepts have words and a palette colour', () => {
  for (const [id, look] of entries(CONCEPTS)) {
    assert.ok(look.label.trim().length > 0, `${id} has no label`);
    assert.ok((PALETTE_COLORS as readonly string[]).includes(look.color), `${id}: ${look.color} is not a palette`);
    if (look.icon) assert.ok(drawn(look.icon), `${id}: no drawing ${look.icon}`);
  }
});

test("the console's presets: words, a Button's palette, a drawing the family has, a sound its sprite has", () => {
  const sounds = Object.keys(SPRITES.console.classes);
  for (const [id, preset] of entries<ConsolePreset>(ACTIONS)) {
    assert.ok(preset.label && preset.label.trim().length > 0, `${id} has no label`);
    assert.ok(BUTTON_COLORS.includes(preset.color), `${id}: ${preset.color} is not a Button colour`);
    if (preset.icon) assert.ok(drawn(preset.icon), `${id}: no drawing ${preset.icon}`);
    if (preset.level2) assert.ok(drawn(preset.level2.icon), `${id}: no drawing ${preset.level2.icon}`);
    if (preset.sound) assert.ok(sounds.includes(preset.sound), `${id}: the console has no ${preset.sound} sound`);
  }
});

test("the phone's presets: words, a Button's palette, a drawing the family has, a sound its sprite has", () => {
  const sounds = Object.keys(SPRITES.player.classes);
  for (const [id, preset] of entries<PlayerPreset>(PLAYER)) {
    assert.ok(preset.label && preset.label.trim().length > 0, `${id} has no label`);
    assert.ok(BUTTON_COLORS.includes(preset.color), `${id}: ${preset.color} is not a Button colour`);
    if (preset.icon) assert.ok(drawn(preset.icon), `${id}: no drawing ${preset.icon}`);
    if (preset.sound) assert.ok(sounds.includes(preset.sound), `${id}: the phone has no ${preset.sound} sound`);
  }
  for (const danger of [true, false]) {
    const { yes, no } = confirmColors(danger);
    assert.notEqual(yes, no, 'a confirmation shows two different answers');
  }
});

test('every note reads on its fill at 4.5:1 or better (D2)', () => {
  for (const [id, preset] of [...entries<ConsolePreset>(ACTIONS), ...entries<PlayerPreset>(PLAYER)]) {
    if (!preset.note || (preset.variant && preset.variant !== 'solid')) continue;
    const { fill, text } = fillAndText(preset.color);
    assert.ok(fill && text, `${id}: ${preset.color} doesn't resolve`);
    const ratio = contrast(fill, text);
    assert.ok(ratio >= 4.5, `${id}: its note on ${preset.color} reads at ${ratio.toFixed(2)}:1`);
  }
});

test('no two controls on one screen share a Wii key', () => {
  for (const [screen, ids] of entries<readonly (keyof typeof ACTIONS)[]>(SCREENS)) {
    const seen = new Map<string, string>();
    for (const id of ids) {
      const preset: ConsolePreset = ACTIONS[id];
      if (!preset.wii) continue;
      const key = [...preset.wii.keys].sort().join('+');
      assert.ok(!seen.has(key), `${screen}: ${id} and ${seen.get(key)} both show ${key}`);
      seen.set(key, id);
      assert.ok(wiiBadgeButton(preset.wii.keys), `${id}: the badge can't draw ${key}`);
    }
  }
});

test('asDefault: only the A key, no orange ring on a big button (F35); a cue keeps its own ring', () => {
  assert.equal(asDefault(ACTIONS.next, false), ACTIONS.next);
  const next = asDefault(ACTIONS.next, true);
  assert.equal('ring' in next ? next.ring : undefined, undefined);
  assert.deepEqual(next.wii, WII.a);
  assert.equal(asDefault(ACTIONS.checkCelebrate, true).ring, 'gold');
  assert.equal(asDefault(ACTIONS.checkFail, true).ring, 'red');
});

test("the Wii keys map to the console's badges", () => {
  assert.equal(wiiBadgeButton(['plus', 'minus']), 'talk');
  assert.equal(wiiBadgeButton(['one', 'two']), 'back');
  assert.equal(wiiBadgeButton(['a']), 'a');
  assert.equal(wiiBadgeButton(['up']), 'up');
  assert.equal(wiiBadgeButton(['a', 'b']), null);
});

test("the buttons family's other presets: words or a name, drawings the family has, sounds the sprite has", () => {
  const consoleSounds = Object.keys(SPRITES.console.classes);
  const playerSounds = Object.keys(SPRITES.player.classes);
  for (const [id, mini] of entries<{ label?: string; icon?: string; sound?: string | null; wii?: { keys: readonly string[] } }>(MINI)) {
    // an icon-only mini gets its name (aria-label) at the call site: it must have a drawing then
    assert.ok(mini.label?.trim() || mini.icon, `${id}: neither words nor a drawing`);
    if (mini.icon) assert.ok(drawn(mini.icon), `${id}: no drawing ${mini.icon}`);
    if (mini.sound) assert.ok(consoleSounds.includes(mini.sound), `${id}: the console has no ${mini.sound} sound`);
    if (mini.wii) assert.ok(wiiBadgeButton(mini.wii.keys), `${id}: the badge can't draw ${mini.wii.keys.join('+')}`);
  }
  for (const [id, icon] of entries<{ icon: string; sound?: string | null }>(ICONS)) {
    assert.ok(drawn(icon.icon), `${id}: no drawing ${icon.icon}`);
    if (icon.sound) assert.ok(consoleSounds.includes(icon.sound), `${id}: the console has no ${icon.sound} sound`);
  }
  for (const [id, icon] of entries<{ icon: string }>(PLAYER_ICONS)) assert.ok(drawn(icon.icon), `${id}: no drawing ${icon.icon}`);
  for (const [id, link] of entries<{ label: string }>(PLAYER_LINKS)) assert.ok(link.label.trim(), `${id} has no words`);
  for (const [id, corner] of entries<{ label: string }>(PLAYER_CORNERS)) assert.ok(corner.label.trim(), `${id} has no words`);
  assert.notEqual(PLAYER_CORNERS.info.side, PLAYER_CORNERS.bar.side, 'the two corners sit on different sides');
  assert.deepEqual([PLAYER_CORNERS.info.label, PLAYER_CORNERS.bar.label], ['Info', 'Barra'], 'the user, 30 Nov: «Info» on the left; the bar on the right (UX.md Q1)');
  for (const sound of ['corner', 'floating', 'small']) assert.ok(playerSounds.includes(sound), `the phone has no ${sound} sound`);
  for (const sound of ['small', 'chipRemove', 'holdDone']) assert.ok(consoleSounds.includes(sound), `the console has no ${sound} sound`);
  for (const [id, grid] of entries<{ columns: number }>(FX)) assert.ok(Number.isInteger(grid.columns) && grid.columns > 0, `${id}: columns`);
});

test("the two-level presets: the strip's drawing and keys, and the hold's keys never collide with the tap's", () => {
  for (const id of ['hold', 'stay'] as const) {
    const preset = ACTIONS[id];
    assert.ok(preset.level2 && drawn(preset.level2.icon), `${id}: its strip has no drawing`);
    assert.ok(preset.wii && preset.level2?.wii, `${id}: the remote's keys on both levels`);
    assert.ok(preset.level2.wii.hold, `${id}: level 2 is held`);
  }
  assert.ok(ACTIONS.throw.level2 && ACTIONS.storm.level2, 'the throw buttons restart from their strip');
});

// ---- ordering's components (apps/player/ordering/COMPONENTS.md § 1–2): every colour a component names has the slots
// it reads, its words read on its fill, and the drawings the ordering screens name are in the family.
const ORDERING_COLORS: Record<string, { colors: readonly string[]; slots: readonly string[] }> = {
  'QuantityStepper (the +)': { colors: ['orange', 'navy'], slots: ['solid', 'edge'] },
  'ChoiceChips (the picked chip)': { colors: ['gold', 'orange'], slots: ['solid', 'edge'] },
  RadioCard: { colors: ['gold'], slots: ['solid', 'edge'] },
  StatusSteps: { colors: ['green', 'orange', 'slate'], slots: ['solid'] },
  NumberDisc: { colors: ['snow', 'green', 'orange', 'slate'], slots: ['solid', 'edge'] },
  'Stamp (red, green)': { colors: ['red', 'green'], slots: ['subtle', 'fg-paper'] },
  'CornerButton badge': { colors: ['orange', 'green', 'snow'], slots: ['solid', 'edge'] },
  'OrderPill (the live order pill)': { colors: ['snow', 'green', 'orange', 'slate'], slots: ['solid', 'edge'] },
  'OrderBanner (the drawers’ banner)': { colors: ['green'], slots: ['solid', 'edge', 'subtle', 'fg-paper'] },
};

test("ordering's components: each colour they take has the palette slots they read", () => {
  for (const [component, { colors, slots }] of entries(ORDERING_COLORS)) {
    for (const color of colors) {
      const block = paletteBlock(color);
      assert.ok(block, `${component}: no data-color block for ${color}`);
      for (const slot of slots) {
        const value = block[slot];
        assert.ok(value && value !== 'initial' && resolve(value), `${component}: ${color} has no ${slot} slot that resolves to a colour`);
      }
    }
  }
});

test("ordering's components: the words on their fills read at 4.5:1 or better", () => {
  // the picked chip's and the + 's words: the palette's contrast colour on its fill
  for (const color of ['gold', 'orange', 'navy']) {
    const { fill, text } = fillAndText(color);
    assert.ok(fill && text && contrast(fill, text) >= 4.5, `${color}: its words read at ${fill && text ? contrast(fill, text).toFixed(2) : '?'}:1`);
  }
  // NumberDisc's ink figures on the paper
  const snow = fillAndText('snow');
  assert.ok(snow.fill && contrast(snow.fill, '#17132b') >= 4.5);
  // the stamp's ink on its pale fill (red and green from the palette, slate from the mist)
  for (const color of ['red', 'green']) {
    const block = paletteBlock(color) ?? {};
    const ink = resolve(block['fg-paper'] ?? '');
    const fill = resolve(block.subtle ?? '');
    assert.ok(ink && fill && contrast(ink, fill) >= 4.5, `the ${color} stamp reads at ${ink && fill ? contrast(ink, fill).toFixed(2) : '?'}:1`);
  }
  const slateInk = resolve('var(--color-slate-edge)');
  const mist = resolve('var(--color-mist)');
  assert.ok(slateInk && mist && contrast(slateInk, mist) >= 4.5, 'the slate stamp reads on the mist');
});

test("ordering's drawings: the line icons the screens name, and the «Barra» corner's sticker", () => {
  for (const icon of ['basket', 'table', 'map-pin', 'bell', 'glass', 'card-pay', 'plus', 'minus', 'trash', 'check', 'cycle', 'chevron-right', 'chevron-left', 'close', 'ticket', 'lock', 'warning', 'wifi-off', 'speaker-loud', 'phone-arrow-down']) {
    assert.ok(drawn(icon), `no drawing ${icon}`);
  }
  const stickers = readFileSync(new URL('../../../../../packages/ui/icons/StickerIcon.svelte', import.meta.url), 'utf8');
  assert.match(stickers, /StickerIconName = [^;]*'glass-straw'/);
  const sounds = Object.keys(SPRITES.player.classes);
  for (const sound of ['corner', 'iconPick', 'digit', 'tab', 'big', 'submit', 'small', 'refused']) assert.ok(sounds.includes(sound), `the phone has no ${sound} sound`);
});

test("ordering's presets (apps/player/ordering/actions.ts): a Button's palette, drawings the family has, sounds the sprite has", () => {
  const sounds = Object.keys(SPRITES.player.classes);
  for (const [id, preset] of entries<OrderButtonPreset>(ORDER)) {
    assert.ok(BUTTON_COLORS.includes(preset.color), `${id}: ${preset.color} is not a Button colour`);
    if (preset.icon) assert.ok(drawn(preset.icon), `${id}: no drawing ${preset.icon}`);
    if (preset.sound) assert.ok(sounds.includes(preset.sound), `${id}: the phone has no ${preset.sound} sound`);
  }
  for (const [id, preset] of entries<{ label?: string }>(ORDER)) {
    // «+» and the order buttons get their amount at the call site; every other one names itself
    if (!['add', 'pay', 'orderLater'].includes(id)) assert.ok(preset.label?.trim(), `${id} has no words`);
  }
  const discs = ['snow', 'green', 'orange', 'slate'];
  for (const [id, look] of entries<{ color: string; icon?: string | null }>(ORDER_BADGE)) {
    assert.ok(discs.includes(look.color), `${id}: a NumberDisc has no ${look.color}`);
    if (look.icon) assert.ok(drawn(look.icon), `${id}: no drawing ${look.icon}`);
  }
  for (const [id, look] of entries<{ color: string }>(ORDER_STEPS)) assert.ok(['green', 'orange', 'slate'].includes(look.color), `${id}: StatusSteps has no ${look.color}`);
  const chips = ['grey', 'ink', 'green', 'red', 'orange', 'cyan', 'purple', 'gold', 'live', 'slate', 'snow'];
  for (const [id, look] of entries<{ color: string }>({ ...ORDER_PAYMENT_CHIP, ...AVAILABILITY_CHIP })) assert.ok(chips.includes(look.color), `${id}: a Chip has no ${look.color}`);
  assert.notDeepEqual(AVAILABILITY_CHIP.soldOut, { color: 'grey', variant: 'subtle' }, 'sold out is never grey on subtle (snow text on paper: no --color-chip on the phone)');
});

test("the «Barra» corner's badge is the cart's count only: words for its name, a look the disc draws", () => {
  const states: BarBadge[] = [{ kind: 'none' }, { kind: 'cart', count: 3 }];
  assert.deepEqual(states.map(barCornerLabel), ['Barra', 'Barra: 3 a la cistella']);
  assert.deepEqual(states.map(barBadgeLook), [null, { color: 'orange', text: '3' }]);
});

test("the live order pill's looks: a palette the pill reads, a glyph the icons draw", () => {
  for (const [moment, look] of entries<{ color: string; glyph: string | null }>(PILL_LOOK)) {
    assert.ok(PALETTE_COLORS.includes(look.color as never), `${moment}: no palette ${look.color}`);
    if (look.glyph) assert.ok(drawn(look.glyph), `${moment}: no drawing ${look.glyph}`);
  }
});
