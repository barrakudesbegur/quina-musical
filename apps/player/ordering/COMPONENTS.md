# Ordering: the components

The components the ordering screens of [UX.md](UX.md) need: what's new in the design system (`packages/ui`), what
changes in an existing one, what stays in the player (`apps/player/ordering/components/`), and what's reused as it is.
Their motion is in [ANIMATIONS.md › Ordering](../../../packages/ui/ANIMATIONS.md#ordering-the-player-app).

**The rules every one of them follows** (packages/ui/README.md, components-v2.md, the user's recurring DS rules):

- **Props describe what they produce:** a palette colour, a size, a pattern, a ring, the slots' words. Never a domain
  concept (`status='ready'`, `tone='paid'`). The player's `ordering/actions.ts` maps the domain to looks, as
  `apps/player/actions.ts` does for the game (`ORDER_LOOKS.ready = { color: 'green', icon: 'check' }`).
- **Words come from the app** (`ordering/strings.ts`), never typed in a component.
- **Equal corner insets** for anything in a corner (the badge on the corner disc); **uniform ring gaps** (a ring keeps
  one gap all round, its 3D edge included); **coloured edges** (a control's bottom edge in its palette's `edge`);
  **`:focus-visible` only**; `text-wrap: balance` on headings, `pretty` on text; an **"on" state is panning stripes**
  (`pattern-pan`), never a still fill.
- **Layers:** `components` for `packages/ui/components/*.css`, `app` for the player's (`layers.ts`).
- **Browsers:** Safari 18 and Chrome 131 (`baseline.ts`); anything newer behind `@supports` with its fallback.
- **The DS page** (apps/ds) gets a section «Comandes» (`apps/ds/sections/Ordering.svelte`) showing every new or
  changed component below in every state, at phone density on the night ground.

## 1. New in the design system (`packages/ui/components/`)

The codes continue components-v2.md's families (A buttons, B controls, C panels, E status, G stickers, H icons).

### A10 · `SummaryBar` (the cart bar)

A full-width bar that sums something up and opens it: a count, a label, an amount, a chevron. The bar drawer's footer
shows it as the cart bar.

| Prop | Type | Default | What it draws |
|---|---|---|---|
| `color` | `ButtonColor` | `'orange'` | The palette: its `solid` face, its `edge` 3D edge |
| `count` | `string` | — | The disc at the start (white on the palette's `edge` shade, ink outline): «3» |
| `label` | `string` | — | Londrina capitals: «CISTELLA» |
| `amount` | `string` | — | At the end, Londrina: «14,00 €» (a `RollingNumber`) |
| `size` | `'m' \| 'l'` | `'l'` | 48 or 56 px high |
| `bump` | `number` | `0` | Bumped each time something lands in it (`cart-bump`); a counter, so the same value never replays |
| `disabled` | `boolean` | `false` | Greyed, no press |
| `sound` | `UiSound \| null` | `'big'` | — |

- **Reuses:** the press resource (R4, `ds-pushable`), Button's palette slots, `RollingNumber` for `count` and `amount`.
- **Its accessible name** comes from the caller (`aria-label`: «Cistella: 3 coses, 14,00 €. Obre-la»); the inner parts
  are `aria-hidden`.
- **Its box is the target** for `add-fly`: it exposes its count disc's rect (`element` bindable).

### B11 · `QuantityStepper`

«− n +» on one rounded rectangle, or a lone «+» at zero.

| Prop | Type | Default | What it draws |
|---|---|---|---|
| `value` | `number` | — | The number in the middle (a `RollingNumber`) |
| `min` | `number` | `0` | At `min` with `collapse`, only the + shows |
| `max` | `number` | `20` | + disabled at `max` (a tap: `refused-tap`) |
| `collapse` | `boolean` | `false` | At `min`, shrink to the lone + (`add-morph`) |
| `removeIcon` | `boolean` | `false` | The − shows the bin while the next − removes (value 1, min 0) |
| `color` | `'orange' \| 'navy'` | `'orange'` | The + face (the add colour); the − is always the sheet's raised surface |
| `size` | `'s' \| 'm'` | `'m'` | 36 or 44 px high; each button at least 44 × 44 px of target (the hit area extends past `s`) |
| `lessLabel`, `moreLabel`, `valueLabel` | `string` | — | The buttons' names and the value's (an `<output>`) |
| `onchange` | `(value: number) => void` | — | — |
| `sound` | `UiSound \| null` | `'digit'` | — |

- **Reuses:** `IconButton`'s press (framed), the line icons `minus`, `plus`, `trash`.
- **Keyboard:** two real buttons; ↑/↓ on the group are not added (two buttons are clearer to screen readers).
- **4 Dec:** `more` (`'add'` the +; `'open'`: the same button draws › and calls `onopen`, a menu row with choices) and
  `less` (false: no −, «n ›»). A row with choices: «›» alone, «− n ›» in one configuration, «n ›» with several.

### B12 · `ChoiceChips`

A wrapping set of chips to pick one (radio) or several (checkbox): a product's variant and its option groups, and the
menu's category chips.

| Prop | Type | Default | What it draws |
|---|---|---|---|
| `options` | `readonly { id: T; label: string; sub?: string \| null; disabled?: boolean; note?: string \| null; noteColor?: 'slate' \| 'orange' }[]` | — | Each chip: its label, a smaller `sub` after it («+1,00 €»), a `note` chip after it in `noteColor` (slate «Esgotat» on a disabled one, orange «Queden 2» on one still on sale) |
| `mode` | `'single' \| 'multi'` | `'single'` | `radiogroup` of radios, or a group of checkboxes |
| `value` | `readonly T[]` | — | The picked ids |
| `max` | `number \| null` | `null` | A pick past it refuses (`refused-tap`) |
| `label` / `labelledby` | `string` | — | The group's name |
| `size` | `'s' \| 'm'` | `'m'` | 36 or 44 px |
| `scroll` | `boolean` | `false` | One line that scrolls sideways (the category chips), with the edge fade by mask |
| `color` | `'gold' \| 'orange'` | `'gold'` | The picked chip's fill (gold is the DS's "chosen", as SegmentedControl's thumb) |
| `ring` | `Ring \| null` | `null` | Rings the whole group (the missing group's red ring for 1 s, `pickFirst`) |
| `sound` | `UiSound \| null` | `'tab'` | — |
| `onchange` | `(value: T[]) => void` | — | — |

- **Reuses:** the press resource, `Chip`'s look for the `note`, `roving.ts` for the arrow keys in a single group.
- Not `Chip` itself: Chip is a non-interactive label (B4).

### B15 · `ChoiceCards` (4 Dec)

Picture cards to pick one (radios) or several (checkboxes): the product page's groups, the Cistella's «Com t'ho
donem?» and «Com pagues?». `options` (`label`, `labelHidden` for a brand's mark, `picture`: a `sticker`, a `logo` or a
line `icon`; `sub`, `disabled`, `note` + `noteColor`), `mode`,
`value`, `max`, `layout` (`grid`: 2 → two, 3 → three, 4 → 2 × 2, 5+ → rows of three with the last centred, pictures
96 / 80 / 72 px, choice-cards.ts; `row`: all in one row), `label` / `labelledby`, `describedby`, `color` (gold, the
DS's "chosen": the face, ink words, its own edge), `ring`, `sound`, `onchange`. Names never break at a hyphen
(U+2011). Reuses the press resource, `roving.ts`, `StickerImage`, `Chip` for the note.

### B13 · `RadioCard` (with `RadioCardGroup`)

**4 Dec:** checked is the palette's face (gold, ink words, its edge, the dot), not the raised navy with only a gold edge
("looks broken"). The Cistella no longer uses it (ChoiceCards replaced it); it stays in the design system.

A big choice row: an icon (or a brand's mark), a label, a sub line, the radio. «Com t'ho donem?» and «Com pagues?»
(a DS example with the brands' marks; «Com pagues?» itself is picture cards since 18 Dec, `PayChoices`).

| Prop | Type | Default | What it draws |
|---|---|---|---|
| `icon` | `IconName \| null` | `null` | A line icon at the start |
| `logo` | `{ src, width, height } \| null` | `null` | An image in the icon's place at its own colours (a brand's mark: Apple Pay's, Google Pay's), `--radio-card-logo` tall (1.5 rem); it wins over `icon` |
| `label` | `string` | — | Nunito 900 |
| `sub` | `string \| null` | `null` | A second line, muted |
| `checked` | `boolean` | — | The gold radio dot, the raised surface, the gold edge |
| `disabled` | `boolean` | `false` | Faded; with `note`, the reason replaces `sub` |
| `note` | `string \| null` | `null` | «Amb el mòbil, mínim 0,50 €. Tria l'última opció.» |
| `color` | `'gold'` | `'gold'` | The checked accent |
| `sound` | `UiSound \| null` | `'tab'` | — |

`RadioCardGroup` (`label`, `children`) is the `radiogroup` with roving focus, and the gap between cards. An ancestor's
`--radio-card-icon-slot` gives every card's icon or logo one width, so the labels line up («Com pagues?»: 2.875 rem).
Reuses `Panel`'s surface and line tokens, the press resource, `roving.ts`.

### B14 · `MapPicker` (the table map)

A plan drawn to scale to pick one piece on it: the table map's venue (UX.md § 4.9). `packages/ui/components/MapPicker.svelte`,
its geometry in `map-plan.ts` and its arrow keys in `spatial.ts` (both pure and tested).

| Prop | Type | Default | What it draws |
|---|---|---|---|
| `plan` | `Plan` (`map-plan.ts`) | — | The plan in its own units (`width`, `height`); `pieces` (`id`, `label`, `name` for screen readers, `shape` `rect` \| `round`, centre `x` `y`, `width`, `height`, `rotation`); `marks` (`label`, line `icon`, centre `x` `y`, `width` and `height` for a band or null for a point); `areas` (`label`, top-left `x` `y`, `width`, `height`) |
| `value` | `string \| null` | — | The picked piece: the gold fill and ink words (the DS's "chosen", ChoiceChips' look), no ✓ |
| `label` / `labelledby` | `string` | — | The radio group's name |
| `locked` | `boolean` | `false` | Taps change nothing (the moment after a pick, while its drawer leaves) |
| `below` | `(() => HTMLElement \| null) \| null` | `null` | The control ↓ moves to from the bottom row (the field under the plan) |
| `minTarget` | `number` | `44` | A piece's rectangle never draws under it (px): the plan scrolls sideways instead |
| `sound` | `UiSound \| null` | `'tab'` | — |
| `onpick` | `(id: string) => void` | — | A tap, Space or Enter on a piece (the one already picked too) |

- **Drawing:** scaled to its box's width by percentages of its own units. Pieces that touch (the same x and width, not
  turned, edges meeting) join into one long table: one ink outline and hard shadow, the ink between them as dividers.
  A piece is navy with snow words on its own dark 3D edge; its whole rectangle (its share of the outline and half of
  each divider) is the target. A band: soft, never a control, its icon at both ends at 45 %, the label alone in the
  middle; when the label doesn't fit with the icons the icons go first, then the label ends in an ellipsis (`bandFits`).
  A point: a small label at its place. An area: a faint dashed rectangle with its label in a corner. A label over six
  characters steps down to 13 px and three lines.
- **Keyboard:** native radios, one Tab stop. The arrows move the focus where the pieces are drawn (`spatialTarget`,
  modern-web-guidance `spatial-navigation`) and never pick; Space or Enter picks. `:focus-visible` ring round the piece
  with one even gap.
- **Motion:** `press` (the face sinks onto its own edge; the long table, its outline and its shadow stay), `table-pick`.
- **Reuses:** the line icons, the palette's navy and gold slots, the press's veil and timings.

### C5 · `PageStack` (pages inside a sheet)

The drill-down inside one drawer: a stack of pages that slide (`bar-push`, `bar-pop`), with focus and `inert` handled.

| Prop | Type | Default | What it does |
|---|---|---|---|
| `pages` | `readonly { key: string; title: string }[]` | — | The stack, bottom first; the top one shows |
| `page` | `Snippet<[key: string]>` | — | Renders a page by its key |
| `onback` | `() => void` | — | The Sheet's ‹, Esc and the back gesture call it while 2+ pages are stacked (`Drawer.onback`) |

- Each page keeps its scroll position while it's under another. The outgoing page is `inert` from the start of a slide.
  The incoming page's heading takes the focus (`tabindex="-1"`, `preventScroll`); a pop returns it to the control that
  pushed.
- **Direction** comes from the change: a longer stack is a push, a shorter one a pop, a same-length change of the top a
  replace (`order-sent`: Cistella → Order).
- **Reuses:** the Sheet (its title shows the top page's `title`; `back` true while 2+ pages).

### E7 · `RollingNumber`

A number (or any short text of digits and symbols) whose changed characters roll like an odometer.

| Prop | Type | Default | What it draws |
|---|---|---|---|
| `value` | `string` | — | The text, already formatted («14,00 €», «3») |
| `direction` | `'auto' \| 'up' \| 'down'` | `'auto'` | `auto`: digits roll up when the number grows |
| `font` | `'display' \| 'body'` | `'display'` | Londrina, or Nunito with tabular figures |
| `size` | `'s' \| 'm' \| 'l'` | `'m'` | — |

- The text is real and read whole (`aria-label` is the value; the rolling columns are `aria-hidden`). A width change
  (one digit more) is not animated (layout): the new width applies at once and only the digits roll (`total-tick`).

### E8 · `StatusSteps`

A row of 2–4 steps joined by a line: done steps filled, the current one live, the rest outlined.

| Prop | Type | Default | What it draws |
|---|---|---|---|
| `steps` | `readonly { label: string; icon?: IconName \| null }[]` | — | Each step's dot and label under it |
| `current` | `number` | — | The current step's index; −1 none |
| `color` | `'green' \| 'orange' \| 'slate'` | `'orange'` | The filled steps' and line's palette (slate: stopped, greyed) |
| `pattern` | `Pattern` | `'none'` | `stripes` on the current step's segment while it's "on" (the bar preparing it: `pattern-pan`) |
| `size` | `'s' \| 'm'` | `'m'` | — |

- An `<ol>` with each step's state in words for screen readers («fet», «ara»).
- **Reuses:** the palette, the `pattern-pan` resource, the line icon `check`.

### E9 · `RollingText`

A short text that rolls whole to a new one (`table-saved`, `total-tick`'s roll for words): Ajustos's «La teva taula»
value and the Cistella's destination line.

| Prop | Type | Default | What it draws |
|---|---|---|---|
| `value` | `string` | — | The text; a new one rolls in from below as the old one rises out, both fading (260 ms) |
| `lines` | `1 \| 2` | `1` | One line with an ellipsis; or two at most, the box always two lines high so nothing under it moves |
| `delay` | `number` | `0` | ms before the roll (`table-saved` waits 120 ms after its drawer starts to leave) |

The first value shows still; reduced motion changes it at once.

### G6 · `NumberDisc`

The big number on a paper disc: the order number on the Order page and on Comandes's rows (`s`), the corner's badge
and the bar drawer's «Comandes» count (`xs`). Since 5 Dec the small sizes (xs, s) draw their figures in Londrina's regular cut
(`--font-weight-display-small`, 400) with a thinner outline (0.1em xs, 0.12em s): the 900 closed up when small (the
user: "use a font weight thinner, the number in bold is hard to read on that font when small"). `icon` with `value`
'' draws the icon alone at the figures' size (outlined on a colour): the bank card (`card-pay`) of an order to pay,
which has no number yet (the user: "When order pill has !, i preffer you use a icon, not a "!" character").

| Prop | Type | Default | What it draws |
|---|---|---|---|
| `value` | `string \| null` | — | Londrina capitals, ink outline; `null` shows «··» rolling (`order-number`'s wait) |
| `color` | `'snow' \| 'green' \| 'orange' \| 'slate'` | `'snow'` | The disc's fill (snow = paper; its own edge as the drop) |
| `size` | `'xs' \| 's' \| 'l' \| 'xl'` | `'l'` | 24 px (the badge), 40, 96, 30 % of the column (the Order page) |
| `icon` | `IconName \| null` | `null` | A small icon before the number («check» on the ready badge) |
| `ring` | `'running' \| null` | `null` | The running orange dashes round it (`card-playing`'s ring, one gap out) |
| `reveal` | `number` | `0` | Bumped to play `order-number` (roll and land) once for a new value |

- **Reuses:** `RollingNumber`'s digit columns for the roll, CardCell's running-dash ring (`ring-dom.ts`), `Confetti`'s
  paper pieces (`motion/paper-confetti.ts`) for the burst.

### G7 · `Stamp`

A rubber stamp word over something: «CANCEL·LADA» on an order, «PAGADA ✓» as it lands.

| Prop | Type | Default | What it draws |
|---|---|---|---|
| `label` | `string` | — | Londrina capitals in a double-lined rounded box |
| `color` | `'red' \| 'green' \| 'slate'` | `'red'` | Ink and lines in the palette's `fg` on its `subtle` fill at 85 % |
| `tilt` | `number` | `-8` | Degrees |
| `icon` | `IconName \| null` | `null` | Before the label |

The Check's verdict stamp (E5) uses the same keyframes; `Stamp` is that look on its own.

### H2 · `StickerImage`

An illustration from a URL (comandes's stickers: SVG, PNG or JXL with its fallback), with the UI's soft drop under it
(comandes: "a soft drop shadow … is drawn by the UI, never in the SVG").

| Prop | Type | Default | What it draws |
|---|---|---|---|
| `src` | `string` | — | The file; a change crossfades once the new file is decoded (`sticker-swap`; the layers in `sticker-stack.ts`) |
| `size` | `'xs' \| 's' \| 'm' \| 'l'` | `'s'` | 40, 56, 96, 160 px square |
| `tilt` | `number` | `0` | Degrees, for a hand-placed look in lists (−4 … 4, from the id) |
| `drop` | `boolean` | `true` | The soft drop, a static `drop-shadow` filter (a new `--sticker-image-drop` token; the sponsor stickers' `--sponsor-sticker-drop` is the model). Never animated |

- Decorative (`alt=""`): the name is always next to it. `loading="lazy"` below the fold, `decoding="async"`, a fixed
  box so nothing shifts (CLS).
- Exposes its element for `add-fly` (the flying clone copies it).

### Sticker icons (H1, `StickerIcon`)

- **`glass-straw`** (Q2's (a)): a tall glass with a straw and a lemon slice, the corner's «Barra». Drawn like `gift`
  and `alarm-clock` (flat shapes, the white sticker border, the family's ink line), for the corner's 50 px.

### Line icons (H1, `line.ts`)

New: `tray-hand` (a pint and a small glass on a tray carried on an open hand, palm up with the thumb on top and one round end, a cuff; speed lines: «Te la portem») and `pint-hand` (a fist round a pint, lifting it off the bar: «A la barra»), the handover cards' monocolour drawings: line in the card's ink, the beer the one solid part (4 Dec, round 3's R3-S1 with the shorter hand; they replaced `person-tray` / `person-counter`); `basket` (the cart's empty state), `table` (a round table seen from the side: «Te la portem»), `map-pin` (the
Cistella's destination line, and a landmark with no icon of its own on the table map), `bell` («Avisa'm»), `glass`
(«A la barra», the map's «Barra», and the bar drawer's «Menú» tab), `card-pay` (a card: «Targeta» in «Com pagues?»),
`receipt` (5 Dec: a till receipt, its straight top, torn zigzag foot and three printed lines: the bar drawer's
«Comandes» tab, the orders' common mark). Existing ones used: `plus`,
`minus`, `trash`, `check` (also «Un altre lloc»'s check), `cycle` («Repeteix»), `chevron-right`, `chevron-left`,
`close`, `ticket`, `lock`, `warning`, `wifi-off`, `speaker-loud`, `phone-arrow-down`, `music` (the map's «Escenari»),
`gift` (the map's «Premis»). No new icon for the map.

### B17 · `SectionTitle` (fix round, 4 Dec)

A page's section title, one look everywhere in ordering (the user: «Com et cridem?» "looks diferent from the other
titles"; then «Un altre lloc» and «Condicions de venda» didn't match either): small capitals in the text face,
tracked, `--color-text-soft`. A heading (`level` h2–h4, h3 by default); `note` quiet after it in plain case («· tria'n
1»); `trailing` on the same line («Tria'n un primer», a stage's count), a word space after the words and wrapping
under them, spaced by the title itself (`[data-trailing]`: the pages add no flex or gap of their own; 5 Dec). The class `section-title` (section-title.css) is the look:
TextField's caps label and the kickers («Número de comanda», «La resta», «Quantitat») wear it. A drawer's big title
stays the sheet's. Used by the Menú's categories, the product's groups and «Suggeriments», the Cistella's sections,
«Dades de la targeta», PayOrder, the table map's «Un altre lloc», the legal texts' titles, the Order page's «Has
demanat» and its stages, Comandes's «Ara» / «Abans».

### «Com pagues?»'s components (D635, the user's pick C, 18 Dec)

The user's rule behind them: the 3D edge is for actions only; a choice reads as choosing and information isn't a
button. Each is specced in its file's header and shown in the gallery's «Comandes · «Com pagues?»» section.

- **B18 · `OptionTabs`:** the console's folder tabs (B3) stacked for a phone, as a radiogroup of native radios (icon
  over name, evenly spaced, `data-option` on each radio, `disabled`, `describedby`); put a `Tray line="ink"` right
  after it: the chosen tab joins it. Motion `option-rise`. Replaced the one card's row of tabs (D632).
- **C6 · `Tray`:** a quiet box (`line` hair | ink | none, `padding` s | m, a `head` snippet over a full-width
  hairline): a flat fill, no 3D edge, no drop. Where Panel's ink, shadow and shine would add one more framed piece.
- **B19 · `ListRow`:** a frameless row (`mark` radio | none, `title`, `spoken`, `sub`, `leading`, `trailing`),
  hairlines between rows; its radio mark in the game's look. Motion `radio-dot`. Replaced KeptCardPanel's and
  BizumPanel's own rows.
- **B20 · `CardFace`:** a bank card as a paper sticker with the brand's own mark (Simple Icons 16.41.0, CC0; Amex's
  face in its blue), or dashed for another card. Replaced `CardArt`.
- **B21 · `MoneyToken`:** a note or a coin in the illustration look (`shape`, `color`, `rim`, `value`, `unit`,
  `count`), on the press resource with no 3D edge; copies peek behind for a count, a paper «×N» badge and a «−» on the
  top corners. Motion `money-add`. Replaced CashPicker's ECB-coloured drawings.
- **B22 · `TotalLine`:** a receipt's last line (`label`, `note`, `amount`, `rule`, small print as children), no box.
  Replaced the Cistella's own total row.

### Motion helper: `packages/ui/motion/fly.ts`

Not a component: `flyTo({ from: Element, to: Element, arc, durationMs, reduced })` clones `from` into a fixed,
`aria-hidden` layer (inside the open dialog, so it's in the top layer with it) and flies it to `to` with the Web
Animations API (`add-fly`, `reorder`). Pure geometry (the arc's control point) in `fly-path.ts`, unit-tested.

## 2. Changed in the design system

### B2 · `SegmentedControl` (5 Dec)

| New option field | Type | What it draws |
|---|---|---|
| `badge` | `{ count: number; label: string } \| null` | The count on an orange `NumberDisc` (`xs`) at the option's top-end corner, as a notification badge on a button (out of the flow: the words stay where they were), the same on the gold thumb and on the track; none at 0. `label` («2 obertes») joins the option's name for screen readers. Motion `tab-badge` (pops in with `presence.ts` `popIn`, rolls with RollingNumber, shrinks away with `shrinkAway`). The bar drawer's «Comandes»: the user, 5 Dec, "a filled circle with number inside, isntead of parentesis text" |

### A5 · `CornerButton`

| New prop | Type | Default | What it draws |
|---|---|---|---|
| `badge` | `{ text: string; color: 'orange' \| 'green' \| 'snow'; icon?: IconName \| null; ring?: 'running' \| null } \| null` | `null` | A `NumberDisc` (size `xs`/`s`) on the visible quarter's top edge, towards the screen's centre, with the same inset from both of the disc's edges it sits on |
| `kick` | `number` | `0` | Bumped to play `corner-ready` once (the disc's spring with no press) |
| `icon` | adds `'glass-straw'` | — | The bar's sticker |

The label stays visible and the badge never covers it. `aria-label` stays the caller's (with the cart's count, UX.md § 5.1).

### A1 · `Button`

| New prop | Type | Default | What it draws |
|---|---|---|---|
| `rolling` | `boolean` | `false` | The label drawn as a `RollingNumber` in the label's own type: its changed characters roll (`total-tick`), so an amount in it ticks («Afegeix · 8,00 €», «Demana i paga 7,50 €») |

**Fix round (4 Dec):** `aria-disabled="true"` (a native attribute, passed through) draws `disabled`'s faded look with no
sink and no pattern, but keeps the focus and the clicks: the order button and «Afegeix» use it, so a tap shows what's
missing (UX.md § 4.5).

### C3 · `Sheet`

| New | Type | What it draws |
|---|---|---|
| `origin: 'center'` | `SheetOrigin` | It grows out of the bottom's centre (the live order pill opens the bar drawer there, 4 Dec), as out of a corner (`drawer-open`) |
| `banner` | `Snippet` | Under the title bar, over the content, never scrolling: the drawers' ready banner (`OrderBanner`); it slides down out of the bar (`ready-pill`) and back up under it (`tuckUp`). Gone for an afternoon on 4 Dec with the pill drawn over the drawers, back with the pill under them (the 4 Dec `--sheet-floor` went) |

### B9 · `TextField`

**4 Dec:** `labelLook` (`plain` | `caps`: a page's section label) and `labelNote` (quiet after it, «· opcional»). Fix
round: `caps` wears SectionTitle's class (B17), so a field's label and the section titles round it are one look.

| New prop | Type | Default | What it draws |
|---|---|---|---|
| `check` | `boolean \| null` | `null` | A round check inside the box, before the text: `false` its empty ring, `true` gold with a ✓ that springs in (`place-chosen`). The box itself never changes colour |

A value or a placeholder too long for the box now ends in an ellipsis rather than a hard cut (strings are still kept
short enough to fit at 360 px: «Per exemple: vora la porta»).

### A8 · `TextLink`, changed (4 Dec)

`icon`: a line icon before the words, travelling with them («Qui ven i condicions» with `info-circle`).

### B12 · `ChoiceChips`, changed (4 Dec)

An option's `picture`: a small sticker before the label (the quick picks: the combination's illustration).

### C3 · `Sheet`, changed (4 Dec)

A footer whose content says `data-footer='fade'` has no strip: it lies over the content's last `--sheet-fade` with
the sheet's colour fading in behind its one button (the Cistella's pay button).

### E4 · `Notice`

Ordering uses `layout='box'` for refusals (`color` red, `live='assertive'`), `layout='strip'` for paused (`slate`),
closed (`slate`) and resumed (`green`). The `notice-drop` motion is added to its stylesheet. New on 5 Dec, for the
drawers' order banner: `sub` (a quieter second line under the text; on a subtle fill the text turns ink and the line
takes the colour's text shade) and the `leading` slot (a figure in the icon's place: the order's NumberDisc).

## 3. In the player (`apps/player/ordering/components/`)

Domain compositions of the components above; each takes the domain's data and maps it to looks through
`ordering/actions.ts`.

| Component | What it is | Built from |
|---|---|---|
| `AdultsMark.svelte` (4 Dec) | The «no one under eighteen» sign: comandes's drawing (packages/ui/icons/sign-18.svg), `s` 20 / `m` 28 px, named «Només per a majors d'edat» (decorative beside the Menú's note); replaced the «+18» chip | an `<img>` |
| `PayChoices.svelte` (18 Dec, comandes 142fbdc; one card since D632, comandes c10bae0; folder tabs since D635) | «Com pagues?». A way picked (the Cistella always: the way used last, else Bizum): the ways as folder tabs (`OptionTabs`: a radiogroup of native radios, one Tab stop and the arrow keys, `data-option` on each radio; icon over the name, evenly spaced; «Ara, amb el mòbil» and «Quan te la portem» their descriptions for screen readers; disabled under the card minimum), the picked tab joined to an ink-outlined `Tray` holding what the picked way needs: on Stripe the wallets that work here and the card form as chips; the line (`choiceLine`; none while a card is kept); the pay-first note under a handover way; the caller's `panel` snippet. Nothing picked (an order's page that never said): the big picture cards in their labelled groups (ChoiceCards). `rules`, `picked`, `comesToThem`, `minimum`, `firstNote`, `onpick`, `focusCard`, `keptCard`. Drawn once every wallet has answered (`settled`, 5 s at most). Motion `pay-step` (`option-rise`) | `OptionTabs`, `Tray`, `ChoiceCards` (`icon`), `ChoiceChips` |
| `CashPicker.svelte` (18 Dec, comandes 142fbdc; MoneyToken since D635) | «Amb què pagaràs? · opcional». The notes (5, 10, 20, 50 €: grey, red, cyan, orange) and coins (0,50, 1, 2 €: gold; silver with a gold rim; gold with a silver rim) as `MoneyToken`s, the figure large and the unit small on its right («50 c»); plain shapes, never a real note (Decision ECB/2013/10). A tap adds one (a copy peeks behind, a «×2» paper badge, a «−» at the top left); «Ho tinc just» a toggle `Button` (xs, `pressed`, stripes) at the coins' end. The line under them, no icon: «Així et portem el canvi.», then the change. `amountCents`, `count`, `onchange` | `MoneyToken`, `Button` |
| `BizumPanel.svelte` (P6; D632) | Under «Bizum»'s tab (named «Paga amb Bizum»): the field «El teu mòbil» with «600 00 00 00» as its example, or the kept number on its own quiet row (`ListRow`: the phone in a round well, the number over «El teu mòbil») with «Canviar» and a bin («Oblida el número»); no line about keeping it (kept until the event's `endsAt`, 12 h at most). Bizum's answer in place under the field. Motion `bizum-panel-in`, `bizum-message` | `TextField`, `ListRow`, `TextLink`, `IconButton` (`trash`), `Notice` |
| `KeptCardPanel.svelte` (18 Dec; two rows since D632, comandes c10bae0; ListRow since D635) | Under «Targeta»'s tab while the bank keeps cards (`redsys.savedCards`). A card kept: two `ListRow`s with radios, a hairline between them: the card (`CardFace` with the brand's mark, «···1234» read «Visa acabada en 1234», «Caduca 12/29» under it, a bin «Oblida la targeta: Visa acabada en 1234»), and «Una altra targeta» (`CardFace` dashed, «A la pàgina segura del banc»). None kept: the `Switch` «Recorda-la per a la propera», off to start with. Where the card is typed on this page (`form`, D671), `TypedCardBox` over the switch, or under the rows with «Una altra targeta» picked («Escriu-la aquí mateix»). Motion `kept-card-in` | `ListRow`, `CardFace`, `IconButton` (`trash`), `Switch`, `TypedCardBox` |
| `TypedCardBox.svelte` (23 Dec, D671; comandes ADR 0021) | In «Targeta»'s panel while `redsys.cardForm` and Redsys's frame works here: `form` (`pay/typed-card.svelte.ts` `TypedCardForm`). A text field's label, box and ring (text-field.css) around Redsys's one frame: the number, the expiry and the CVV, in the box's colours; its empty header and its foot are cropped. What's wrong is a red box `Notice` under it. Motion `typed-card-in` | text-field.css, `Notice` |
| `BizumWait.svelte` (P6) | The Order page while Bizum's request waits: the phone ringing on its gold disc, «Accepta el Bizum», the time left, the number it went to, and «No m'arriba», which opens `help` | `TextLink` (`aria-expanded`), `Icon` (`phone`) |
| `BankLeaving.svelte` (P6) | The veil on the way to the bank's page: a lock (or a phone, for Bizum's page) on a gold disc, the words and the amount, over everything | a modal `<dialog>`, `Icon` |
| `BankFallback.svelte` (P6) | «El banc no respon ara. Paga aquí mateix.» over Stripe's ways; it scrolls into view and takes the focus as it comes | `Notice` (orange) |
| `SaleInfoLink.svelte` (4 Dec) | «Qui ven i condicions» over an order's «Paga» (the Cistella has its small print and two links since D632) | `TextLink` |
| `LegalDrawer.svelte` (4 Dec, replaced `LegalLines`) | comandes's legal texts (`GET …/legal`) as their blocks: headings, paragraphs (a `note` muted), lists, the seller's facts; `https:` links leave the app | `Drawer`, `Notice`, `Button` |
| `BarCorner.svelte` | The right corner with its badge: only the cart's count (the user, 3 Dec: the pill owns the orders) | `CornerButton` |
| `InfoDrawer.svelte` | «Info»: the tabs and the two views | `Drawer`, `SegmentedControl`, `PrizesView`, `ScheduleView` |
| `BarDrawer.svelte` | «Barra»: the tabs (the glass, the receipt; «Comandes» with its open orders' count as the option's `badge`, 5 Dec), the `PageStack`, the footer (cart bar or pay area) | `Drawer`, `SegmentedControl`, `PageStack`, `SummaryBar` |
| `screens/MenuScreen.svelte` | The reorder strip, the sections, the +18 line, the states (no table chip since 5 Dec, no category chips since 4 Dec) | `ProductRow`, `Notice` |
| `ProductRow.svelte` | A menu row: sticker, name (a card's price label after it, quiet: «Cartró normal · Des de la Quina 3»), description, price, chips («Durant la quina», «Ja no es ven»: off sale, never «Esgotat»; the 3 s «Es torna a vendre…» note only for one off sale to the players for the round, D496), its control | `StickerImage`, `Chip`, `QuantityStepper`, `Button` (`Tria`) |
| `screens/ProductScreen.svelte` | The big sticker, the quick picks («Suggeriments»), the groups, the note, the quantity, the add button | `StickerImage`, `ChoiceChips`, `TextField`, `QuantityStepper`, `Button` |
| `CheckoutPage.svelte` | The lines, the handover, the name, the payment choice, the card form | `CartLine`, `RadioCardGroup`, `RadioCard`, `TextField`, `PayArea` |
| `CartLine.svelte` | A line, one row (the user's (b), 4 Dec): the item (sticker, the line name with `AdultsMark` and a gold pencil when it has choices, the generic name, the other picks and the note faded under it), a button «Canvia Estrella» that opens the product page; the stepper (− at 1 is the bin); the total, whole. The name keeps two lines at most. Under the row: its problem and fix (its red ring when the order button points at it); a card carried on past a Quina: the orange edge, the wash (`card-carried-on`) and its note (`role="status"`) | `StickerImage`, `AdultsMark`, `QuantityStepper`, `TextLink`, `RollingNumber`, line icon `pencil` |
| `PayArea.svelte` | The footer (4 Dec: only the action, over the sheet's fade): the picked method's button in one place (`pay-swap`): each wallet's Express Checkout Element with the amount beside it (both mounted, the picked one shown; worded, «Pagar con …», D501) or our order button, its label always with the amount (blocked: `aria-disabled`, still tappable: a tap shakes it and the page shows what's missing, the place or a line); «Deixa-ho estar». Our one button's words follow the pick (18 Dec): «Demanar i pagar» with how much and how under it («12,50 € amb Bizum», «… amb targeta», «… en rebre-la» for «Efectiu» and «Datàfon», «… en recollir-la» for a pickup), or on an order «Pagar 12,50 €» · «amb targeta», «Enviar-la a la barra» · «i pagar 12,50 € en rebre-la»; its label on one line at 320 px. On a Redsys event (P6): the `lock` on our button, and the veil while the flow leaves for the bank | `RollingNumber`, `Button`, `TextLink`, Stripe's elements |
| `PayTrouble.svelte` | The payment's trouble (`payTroubleText`: Stripe.js didn't load while paying now, or why the last payment failed) as a red box Notice inside «Com pagues?», over the card form, in the page's flow (fix round: it was loose words in the footer, over the handover cards) | `Notice` |
| `PayOrder.svelte` | Any open order still owing, on its page: «Com pagues?» (`PayChoices`, the Cistella's cards and groups). Awaiting its payment: the way used last picked, «Efectiu» or «Datàfon» showing «Pagar quan me la portin» in its panel (`payOrderAtHandover` with its `handoverPayment`); placed to pay at the handover: what they said picked, «Efectiu» / «Datàfon» saved at once (the notes and coins 700 ms after the last tap), «Bizum» / «Targeta» paying in their panel. The button lives in the picked card's panel; «Qui ven i condicions» and the pay area; inside `BizumWait` while a request waits (`view`). `order`: the order | `PayChoices`, `CashPicker`, `SaleInfoLink`, `PayArea`, `CardForm`, `BizumPanel`, `BizumWait`, `BankFallback`, `TextLink` |
| `OrdersPage.svelte` | «Ara» (cards) and «Abans» (quiet rows, «Repeteix» or «Torna a demanar» under each, lined up with its words), the states | `OrderRow`, `Button` |
| `OrderRow.svelte` | One order in Comandes (5 Dec, the user: "maybe just a label is fine … the comanda itself is already a button"; UX.md § 4.6), one tap target to its page: the number on its disc, the state as a label in the pill's words and colours, one short line of what to do or what's next, the lines' stickers (32 px, three, then «+2»), ›; `look` `card` (an open order: the press resource, R4) or `flat` (an order that's over: the words sink 2 px, muted when it stopped early); named with the whole sentence; a new state rises in (`order-row-state`). What it shows is `logic/order-row.ts` `orderRow` | `NumberDisc`, `Chip`, `StickerImage`, `Icon` (`chevron-right`), the press resource |
| `OrderPage.svelte` | One order in full: the number, the stamp, the steps, the status, «Avisa'm», the lines (each: the counted line name, «2 Estrelles», with the «+18» chip beside it on the first line, a card's price label and the picks the name doesn't say quiet on a smaller second line, the note under it; each with its product's sticker, the line's `illustration` snapshot, `xs` and tilted; an alcohol line with the menu's «+18» chip, `AVAILABILITY_CHIP.alcohol`, beside its name), «Afegeix el cartró» as a `TextLink` under the card line (no sub-line), cancel; in parts (UX.md § 4.7.1), «La resta» with what's missing («Falta 1 Estrella», «Falten 3 productes»: a subtle `Chip` in the steps' colour), the headline and sub-line, the lines in sections (`part-move`, `part-check`: the ✓ on a green disc at the faded sticker's corner, `part-count`, `part-headline`), the cancel's words. Still to pay (18 Dec): the status's sub-line («Caduca d'aquí a 12 min», «Quan estigui pagada, la preparem.»), `PayOrder` on any open order still owing: right after the status while it awaits its payment, is held or a payment tried has something to say, else after «Avisa'm». Its small labels are the text face (UX.md § 1.8) | `NumberDisc`, `Stamp`, `StatusSteps`, `Switch`, `TextLink`, `Dialog`, `Button`, `Chip`, `RollingNumber` (`font: 'body'`), `StickerImage`, `PayOrder` |
| `OrderBanner.svelte` | The drawers' banner (UX.md § 5.2): an order ready or on its way, not opened since, while a drawer covers the home and its pill. A subtle green `Notice` box with one even outline (5 Dec): the order's number on its disc, what to do or expect big («Passa a la barra i digues el 23»), what it's about under it («Llest: Estrelles»), «Veure ›» its only action (`bannerView`) | `Notice` (`leading`, `sub`, `trailing`), `NumberDisc`, `TextLink` |
| `OrderPill.svelte` | The live order pill between the corners, in «+ Cartró»'s slot, on the home only: the drawers cover it, and the app hands it the look it had when they came (`homePill`, `coverPill`), so closing them finds it where it was; `covered` holds its beams and puffs (UX.md § 5.2): compact, 58 px tall and as wide as the room between the corner discs (144 px at 360), the line's sticker on its 44 px disc, the status word in the middle (stepping down to fit; where it can't, a ✓ or ✕ disc stays and the word goes, else the sticker steps out: `logic/pill-fit.ts`), the number in Londrina at its end, on a solid fill by the moment that pans R3's stripes while the bar works on it (`PILL_LOOK`: `color`, `pattern`, `word`); its 3D edge is paint, the content centred on the whole face; it rises from under the screen's bottom edge and sinks back (`order-pill-in`, `-out`); each event's beat (`played`: confetti, a pop or a shake, a shine) and, while a pickup waits, the gold beams and confetti puffs (`beams`); for an order's event the same shape grows above the corners into the alert (`order-pill-grow`) with the headline and sub-line: `sticky` (an attention alert) stays until the player looks, its halo pulsing while `ringing` (`order-pill-ringing`), a «+1» on the sticker for `waiting` alerts; info folds after 3 s or at a scroll (`order-pill-fold`); a `<button>` named with the whole sentence («… Toca per veure-la.» while sticky), the press (R4); the «+1» disc for more open orders. No layout shift: a fixed top-left in a layer anchored by the screen's bottom edge (Android's URL bar never moves it), sizes and `translate`/`scale` only | its own press structure, `PillSticker`, R3's `.ds-pattern`, G3's `.ds-rays`, `motion/confetti-burst.ts` |
| `PillSticker.svelte` | The sticker on a paper disc (no ring since 4 Dec: the pill's fill says the progress), the ✓ (green) or ✕ (red) in a solid disc with its 3D edge taking the sticker's place (no see-through overlay, 4 Dec); sized by `--pill-sticker-disc` | `StickerImage`, `Icon` |
| `TablePicker.svelte` | The table map: one drawer, «La teva taula» over Ajustos or «On t'ho portem?» over the bar drawer (`context`); the map (comandes's venue map through `logic/venue-map.ts`), «Un altre lloc» with its check, «Treu la taula» (Ajustos only, its space kept), the loading, error and empty states | `Drawer`, `MapPicker`, `TextField` (`check`), `TextLink`, `Notice`, `Button` |
| `TableRow.svelte` | Ajustos's «La teva taula» row: the table, the place (ellipsis) or «Cap», rolling as the map leaves | Ajustos's `menu__row-button`, `RollingText` |
| `DestinationLine.svelte` | The Cistella's location line (D499) under its own title «On et trobem?» (4 Dec: no indent, no kicker, the same under both cards): `map-pin`, the table or place («A la taula B3») or «Tria on ets», «Canvia ›»; it opens the table map; the missing pick's red ring, and it takes the focus (`card-fix`) | the press resource (R4), `RollingText`, line icons |
| `MenuSkeleton.svelte` | The menu's still placeholder rows while it loads | sticker discs and bars on the sheet, no motion |
| `CartBar.svelte` | The Menú's footer: the cart's count and total, opening the Cistella; the flights' target and the cart's live region | `SummaryBar` (with `cart-bar.svelte.ts`) |
| `ReorderStrip.svelte` | «L'última: … · Repeteix» | `StickerImage`, `Button` (`ORDER.reorder`), `Notice` |

## 4. Reused as they are

`Button` (the order button `green` `l`, «Afegeix» `orange`, «Tria» `navy` `s`, «Repeteix» `navy` `s`), `IconButton` (the sheet's ‹ and ✕), `TextLink` («Treu la taula», quiet in the sheet's soft text,
«Cancel·la la comanda» in red, «Privadesa», «Afegeix el cartró» on the Order page's card line), `TextField` (name, note; «Un altre lloc» with its new `check`), `Switch` («Avisa'm»), `SegmentedControl` (the two
drawers' tabs, `semantics='tabs'`), `Chip` (+18, availability, the payment state), `Notice` (refusals,
paused, closed, resumed), `Toast` (table toasts, through the app's toast slot), `Dialog` (cancel, «Qui ven»), `Panel`
(cards and skeletons), `Sheet` via the player's `Drawer`. The number's burst and the pill's are canvas-confetti (`motion/confetti-burst.ts`, 4 Dec), not `Confetti`'s paper motion.

## 5. The presets (`apps/player/ordering/actions.ts`)

As `apps/player/actions.ts`: pure data, the looks per domain state, tested in the DS registry test.

| Preset | Look |
|---|---|
| `ORDER.add` | `Button` `orange` `l` `icon: 'plus'` `sound: 'submit'` |
| `ORDER.pay` / `ORDER.orderLater` | `Button` `green` `l` `sound: 'submit'` (`busy` while working) |
| `ORDER.reorder` | `Button` `navy` `s` `icon: 'cycle'` |
| `ORDER_BADGE` | cart `{ color: 'orange' }` (the only badge: the orders are the pill's) |
| `PILL_LOOK` (`logic/pill.ts`) | awaiting payment `orange`; being made `snow`; to collect `green` + `bell`; brought `green` + `table`; on its way `green` + `chevron-right`; handed over `snow` + `check`; cancelled `slate` |
| `ORDER_STEPS` | placed `{ color: 'orange', pattern: 'stripes' }`; ready, taken `{ color: 'green', pattern: 'stripes' }`; handed over `{ color: 'green', pattern: 'none' }`; cancelled, expired `{ color: 'slate' }` |
| `ORDER_PAYMENT_CHIP` | paid `green`; unpaid `orange`; refunded, part refunded `slate` |
| `AVAILABILITY_CHIP` | soldOut `{ color: 'grey', label: O.soldOut }`; limited `{ color: 'orange' }`; unavailable `{ color: 'slate' }` (the «+18» chip went on 4 Dec: AdultsMark) |
