<!--
  B12 · ChoiceChips: a wrapping set of chips to pick one (radios) or several (checkboxes): a product's variant and its
  option groups, the menu's category chips (apps/player/ordering/COMPONENTS.md). Props say what it draws: `options`
  (each its `label`, a small sticker `picture` before it, a smaller `sub` after it «+1,00 €», `disabled`, and a `note`
  chip after it in `noteColor`: slate
  «Esgotat» on a disabled one, orange «Queden 2» on one still on sale),
  `mode` ('single': a radiogroup with one Tab stop and the arrow keys, roving.ts; 'multi': a group of checkboxes),
  `value` (the picked ids), `max` (multi: past it the other chips refuse a pick, `refused-tap`), `label` or
  `labelledby` (the group's name), `size` (s 36 px, m 44 px), `scroll` (one line that scrolls sideways, fading at the
  edge it has more beyond: the category chips), `color` (the picked fill: gold, the DS's "chosen", or orange), `ring`
  (round the whole group: the missing group's red ring), `sound`, `onchange`. Not Chip: Chip is a label, never tapped.
  A chip that can't be picked now is aria-disabled, so it keeps its focus and the app's touch rules refuse it.
  Motion (ANIMATIONS.md › Ordering): `choice-pick` (a picked chip pops as its fill comes in; an unpicked one shrinks back),
  `menu-scrollspy` (scroll and single: the gold fill slides to the new chip, tethered by anchor positioning, and the row
  scrolls it into view; without anchor positioning the fills switch at once).
-->
<script lang="ts" module>
  /** One chip. */
  export interface ChoiceOption<T extends string> {
    readonly id: T;
    readonly label: string;
    /** Smaller, after the label: «+1,00 €». */
    readonly sub?: string | null;
    readonly disabled?: boolean;
    /** A small chip after the label: why it's disabled («Esgotat»), or a warning on one still on sale («Queden 2»). */
    readonly note?: string | null;
    /** The note's colour (solid); slate by default. */
    readonly noteColor?: 'slate' | 'orange';
    /** A small sticker before the label (the product page's quick picks: the combination's own illustration). */
    readonly picture?: string | null;
  }
</script>

<script lang="ts" generics="T extends string">
  import Chip from './Chip.svelte';
  import { motionAllowed, motionToken } from '../motion/allowed.ts';
  import { nextEnabled } from './roving.ts';
  import type { Ring, UiSound } from './types.ts';
  import './choice-chips.css';

  interface Props {
    options: readonly ChoiceOption<T>[];
    mode?: 'single' | 'multi';
    value: readonly T[];
    max?: number | null;
    label?: string;
    labelledby?: string;
    size?: 's' | 'm';
    scroll?: boolean;
    color?: 'gold' | 'orange';
    ring?: Ring | null;
    sound?: UiSound | null;
    onchange?: (value: T[]) => void;
    class?: string;
  }

  let {
    options,
    mode = 'single',
    value,
    max = null,
    label,
    labelledby,
    size = 'm',
    scroll = false,
    color = 'gold',
    ring = null,
    sound = 'tab',
    onchange,
    class: className = '',
  }: Props = $props();

  const uid = $props.id();
  const single = $derived(mode === 'single');
  const chips: HTMLButtonElement[] = $state([]);
  let track: HTMLDivElement | undefined = $state();
  let moreStart = $state(false);
  let moreEnd = $state(false);
  /** Multi with `max` reached: the chips not picked refuse a pick. */
  const full = $derived(!single && max !== null && value.length >= max);
  /** Single: the one Tab stop, the picked chip or the first usable one. */
  const stop = $derived(options.find((o) => value.includes(o.id) && o.disabled !== true)?.id ?? options.find((o) => o.disabled !== true)?.id);

  function pick(option: ChoiceOption<T>, chip: HTMLButtonElement | undefined): void {
    const picked = value.includes(option.id);
    if (option.disabled === true) return;
    let next: T[];
    if (single) {
      if (picked) return;
      next = [option.id];
    } else if (picked) {
      next = value.filter((id) => id !== option.id);
    } else {
      if (full) return;
      next = [...value, option.id];
    }
    onchange?.(next);
    // choice-pick: the picked chip pops as its fill comes in; one unpicked shrinks back to its size.
    const piece = chip?.firstElementChild;
    if (piece && motionAllowed(piece)) {
      const easing = motionToken(piece, '--ease-bounce', 'ease-out');
      piece.animate(picked ? [{ scale: 0.96 }, { scale: 1 }] : [{ scale: 1.08 }, { scale: 1 }], { duration: 180, easing });
    }
  }

  function onkeydown(e: KeyboardEvent, index: number): void {
    if (!single) return;
    const next = nextEnabled(options, index, e.key);
    if (next === null) return;
    const option = options[next];
    if (!option) return;
    e.preventDefault();
    chips[next]?.focus();
    pick(option, chips[next]);
  }

  // The edge fades (scroll): an edge fades while there is more beyond it, from whether the first and last chips show
  // whole (IntersectionObserver, which every browser on the night has; modern-web-guidance scrollability-affordance-hints).
  $effect(() => {
    if (!scroll || !track) return;
    const root = track;
    const first = chips[0];
    const last = chips[options.length - 1];
    if (!first || !last) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const cut = entry.intersectionRatio < 0.99;
          if (entry.target === first) moreStart = cut;
          if (entry.target === last) moreEnd = cut;
        }
      },
      { root, threshold: [0, 0.99, 1] },
    );
    observer.observe(first);
    if (last !== first) observer.observe(last);
    return () => {
      observer.disconnect();
    };
  });

  // menu-scrollspy: the row keeps the picked chip in view (its own scroll only, never the page's).
  $effect(() => {
    if (!scroll || !track || !single) return;
    const index = options.findIndex((o) => value.includes(o.id));
    const chip = chips[index];
    if (!chip) return;
    const row = track;
    // the fade's width: the row's scroll padding, which keeps a chip clear of it (choice-chips.css)
    const fade = parseFloat(getComputedStyle(row).scrollPaddingInlineStart);
    if (Number.isNaN(fade)) return;
    const left = chip.offsetLeft - fade;
    const right = chip.offsetLeft + chip.offsetWidth + fade - row.clientWidth;
    const to = left < row.scrollLeft ? left : right > row.scrollLeft ? right : null;
    if (to !== null) row.scrollTo({ left: Math.max(0, to), behavior: motionAllowed(row) ? 'smooth' : 'auto' });
  });
</script>

<div
  class="choice-chips {className}"
  role={single ? 'radiogroup' : 'group'}
  aria-label={labelledby === undefined ? label : undefined}
  aria-labelledby={labelledby}
  data-mode={mode}
  data-size={size}
  data-color={color}
  data-scroll={scroll || undefined}
  data-ring={ring ?? undefined}
  data-more-start={moreStart || undefined}
  data-more-end={moreEnd || undefined}
  style:--chips-anchor="--chips-{uid}"
>
  <div class="choice-chips__track" bind:this={track}>
    {#each options as option, i (option.id)}
      {@const picked = value.includes(option.id)}
      {@const refused = option.disabled === true || (full && !picked)}
      <button
        bind:this={chips[i]}
        type="button"
        class="choice-chips__chip ds-pushable"
        role={single ? 'radio' : 'checkbox'}
        aria-checked={picked}
        aria-disabled={refused ? 'true' : undefined}
        tabindex={single ? (option.id === stop ? 0 : -1) : undefined}
        data-picked={picked || undefined}
        data-unavailable={option.disabled === true || undefined}
        data-touch={sound ?? 'none'}
        onclick={() => {
          pick(option, chips[i]);
        }}
        onkeydown={(e) => {
          onkeydown(e, i);
        }}
      >
        <span class="choice-chips__piece ds-piece">
          {#if option.picture !== undefined && option.picture !== null}<img class="choice-chips__picture" src={option.picture} width="28" height="28" alt="" />{/if}
          <span class="choice-chips__label">{option.label}</span>
          {#if option.sub !== undefined && option.sub !== null && option.sub !== ''}<span class="choice-chips__sub">{option.sub}</span>{/if}
          {#if option.note !== undefined && option.note !== null && option.note !== ''}<Chip label={option.note} size="s" color={option.noteColor ?? 'slate'} variant="solid" class="choice-chips__note" />{/if}
        </span>
      </button>
    {/each}
  </div>
</div>
