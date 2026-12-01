<!--
  B14 · MapPicker: a plan drawn to scale to pick one piece on it (apps/player/ordering/COMPONENTS.md: the table map).
  Props say what it draws: `plan` (map-plan.ts: its size in its own units, the pieces with their words and names, the
  marks, the areas), `value` (the picked piece: the gold fill, ink words), `label` or `labelledby` (the group's name),
  `locked` (taps change nothing: the moment after a pick, while its drawer leaves), `below` (the control ↓ moves to from
  the bottom row: a field under the plan), `minTarget` (a piece's rectangle never draws under it, px: the plan scrolls
  sideways instead), `sound`, and `onpick` (a piece was picked: a tap, Space or Enter, also on the one already picked).
  - **Drawing:** the plan scales to its box's width by percentages of its own units. Pieces that touch (the same x and
    width, not turned, their edges meeting) join into one long table: one ink outline and hard shadow, an ink divider
    between pieces. A piece is like an unpicked ChoiceChip (navy, snow words, its own dark 3D edge); picked, the DS's
    chosen gold with ink words and no ✓. Its whole rectangle is the target: the face, its share of the outline and half
    of each divider. A mark with a size is a band (soft, never a control) with its icon at both ends, quieter than the
    words, the label alone in the middle; when the label doesn't fit with the icons, the icons go first, then the label
    is cut with an ellipsis. A mark without a size is a small label at its point. Areas are faint dashed rectangles.
  - **Keyboard:** one radio group (native radios, one Tab stop). The arrows move the focus where things are drawn
    (spatial.ts) and never pick (a radio's own arrows would pick); ↓ from the bottom row moves to `below`. Space or
    Enter picks. The focus ring is `:focus-visible` only, round the piece with one even gap (R5).
  - **Motion** (ANIMATIONS.md › Ordering): `press` on a piece (its face sinks onto its own edge; the long table, its
    outline and its shadow stay), `table-pick` (the gold fills in 120 ms and the face stamps 0.94 → 1 in 180 ms
    `--ease-bounce`; reduced motion: the fill only).
-->
<script lang="ts">
  import Icon from '../icons/Icon.svelte';
  import { motionAllowed, motionToken } from '../motion/allowed.ts';
  import { bandBox, bandFits, isLongLabel, percentBox, planMinWidth, planRuns, type Plan } from './map-plan.ts';
  import { arrowDirection, spatialTarget, type Box } from './spatial.ts';
  import type { UiSound } from './types.ts';
  import './map-picker.css';

  interface Props {
    plan: Plan;
    value: string | null;
    label?: string;
    labelledby?: string;
    locked?: boolean;
    below?: (() => HTMLElement | null) | null;
    minTarget?: number;
    sound?: UiSound | null;
    onpick?: (id: string) => void;
    class?: string;
  }

  let { plan, value, label, labelledby, locked = false, below = null, minTarget = 44, sound = 'tab', onpick, class: className = '' }: Props = $props();

  const uid = $props.id();
  const name = `map-picker-${uid}`;
  const runs = $derived(planRuns(plan.pieces));
  const minWidth = $derived(planMinWidth(plan, minTarget));
  let root: HTMLDivElement | undefined = $state();

  /** table-pick's stamp: the face settles from 0.94 with the bounce (no stamp under reduced motion: the fill only). */
  function stamp(face: Element | null): void {
    if (!(face instanceof HTMLElement) || !motionAllowed(face)) return;
    face.animate([{ scale: 0.94 }, { scale: 1 }], { duration: 180, easing: motionToken(face, '--ease-bounce', 'ease-out') });
  }

  /** A tap, Space (the radio's own click) or Enter on a piece. Locked, the browser's check is undone. */
  function clicked(event: MouseEvent, id: string): void {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    if (locked) {
      event.preventDefault();
      return;
    }
    if (id !== value) stamp(input.nextElementSibling);
    onpick?.(id);
  }

  const boxOf = (el: Element): Box => el.getBoundingClientRect();

  function keydown(event: KeyboardEvent): void {
    const input = event.currentTarget;
    if (!(input instanceof HTMLInputElement) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      input.click();
      return;
    }
    const direction = arrowDirection(event.key);
    if (direction === null || root === undefined) return;
    // A radio's own arrow keys would check the next radio, and a pick closes the picker: the arrows only move the focus.
    // (The guide leaves a key with nowhere to go to the browser; here the browser's default is that pick, not a scroll.)
    event.preventDefault();
    const piece = input.parentElement;
    if (piece === null) return;
    const candidates = [...root.querySelectorAll<HTMLElement>('.map-picker__piece')]
      .filter((el) => el !== piece && el.checkVisibility())
      .map((el) => ({ item: el, box: boxOf(el) }));
    const next = below?.() ?? null;
    if (direction === 'down' && next !== null && next.checkVisibility()) candidates.push({ item: next, box: boxOf(next) });
    const target = spatialTarget(boxOf(piece), candidates, direction);
    if (target === null) return;
    const focusable = target.matches('.map-picker__piece') ? target.querySelector('input') : target;
    focusable?.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /** A band keeps its icons while its label fits beside them; else the icons go, then the label is cut (…). */
  function fitBand(band: HTMLElement): () => void {
    const check = (): void => {
      const words = band.querySelector<HTMLElement>('.map-picker__band-label');
      const icons = [...band.querySelectorAll<HTMLElement>('.map-picker__band-icon')];
      if (words === null) return;
      const style = getComputedStyle(band);
      const inner = band.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const gap = parseFloat(style.columnGap) || 0;
      // The words' own width (a range round the text: the box may be stretched or cut), and the icons' set size (also
      // while they're hidden).
      const range = document.createRange();
      range.selectNodeContents(words);
      const glyph = icons[0]?.querySelector('svg');
      const icon = glyph ? parseFloat(getComputedStyle(glyph).width) || 0 : 0;
      band.toggleAttribute('data-tight', !bandFits({ words: range.getBoundingClientRect().width, icon, gap, inner }));
    };
    check();
    const watch = new ResizeObserver(check);
    watch.observe(band);
    void document.fonts?.ready.then(check);
    return () => {
      watch.disconnect();
    };
  }
</script>

<div
  bind:this={root}
  class="map-picker {className}"
  role="radiogroup"
  aria-label={labelledby === undefined ? label : undefined}
  aria-labelledby={labelledby}
>
  <div class="map-picker__scroll">
    <div class="map-picker__plan" style:--map-picker-ratio="{plan.width} / {plan.height}" style:--map-picker-min="{minWidth}px">
      {#each plan.areas as area (area.id)}
        <div class="map-picker__area" style={percentBox(plan, area)}><span class="map-picker__area-label">{area.label}</span></div>
      {/each}
      {#each plan.marks as mark (mark.id)}
        {@const box = bandBox(mark)}
        {#if box !== null}
          <p class="map-picker__band" style={percentBox(plan, box)} {@attach fitBand}>
            <span class="map-picker__band-icon" aria-hidden="true"><Icon name={mark.icon} /></span>
            <span class="map-picker__band-label">{mark.label}</span>
            <span class="map-picker__band-icon" aria-hidden="true"><Icon name={mark.icon} /></span>
          </p>
        {:else}
          <p class="map-picker__point" style:left="{((mark.x / plan.width) * 100).toFixed(4)}%" style:top="{((mark.y / plan.height) * 100).toFixed(4)}%">
            <span class="map-picker__point-icon" aria-hidden="true"><Icon name={mark.icon} /></span>
            <span>{mark.label}</span>
          </p>
        {/if}
      {/each}
      {#each runs as run (run.pieces[0]?.id)}
        <div class="map-picker__run" data-shape={run.shape} style="{percentBox(plan, run)}{run.rotation === 0 ? '' : `;rotate:${run.rotation}deg`}">
          {#each run.pieces as piece (piece.id)}
            <label
              class="map-picker__piece"
              data-picked={value === piece.id || undefined}
              data-long={isLongLabel(piece.label) || undefined}
              data-touch={sound ?? 'none'}
              style:flex-grow={piece.height}
            >
              <input
                class="map-picker__input"
                type="radio"
                {name}
                value={piece.id}
                checked={value === piece.id}
                aria-label={piece.name}
                onclick={(event) => {
                  clicked(event, piece.id);
                }}
                onkeydown={keydown}
              />
              <span class="map-picker__face"><span class="map-picker__label" aria-hidden="true">{piece.label}</span></span>
            </label>
          {/each}
        </div>
      {/each}
    </div>
  </div>
</div>
