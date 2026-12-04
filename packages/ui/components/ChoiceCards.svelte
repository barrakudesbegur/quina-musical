<!--
  B15 · ChoiceCards: a group of picture cards to pick one (radios) or several (checkboxes), each its picture over its
  words (4 Dec, the user: "inside the item page, i want to show the ilustrations of the options, so using pills is not
  suitable … for now do the grid that adapts on the avilable options count"; and the Cistella's two handover cards,
  "2 options side to side, each with a … medium svg"). Props say what it draws: `options` (each its `label`, a `sub`
  under it «+1,00 €», its picture: a `sticker` (StickerImage, with its drop), a `logo` (a brand's mark at its own
  colours, never recoloured; with `labelHidden` the mark is the only visible name) or a line `icon`; `disabled` and a
  `note` chip in its top corner in `noteColor`: slate «Esgotat», orange «Queden 2»; `pending`: a still dashed card
  keeps its place until it's known), `mode` ('single': a radiogroup,
  one Tab stop and the arrow keys, roving.ts; 'multi': checkboxes), `value`, `max` (multi: past it the rest refuse),
  `layout` ('grid': the columns and the pictures' size follow the count, the last row centred, choice-cards.ts; 'row':
  every card in one row), `label` or
  `labelledby`, `describedby`, `color` (the picked fill: gold, the DS's "chosen"), `ring` (round the whole group: the
  missing group's red ring), `sound`, `onchange`. A card that can't be picked now is aria-disabled, so it keeps its
  focus and the app's touch rules refuse it. Motion (ANIMATIONS.md › Ordering `choice-pick`): the picked card pops as
  its gold comes in; one unpicked shrinks back.
-->
<script lang="ts" module>
  import type { IconName } from './types.ts';

  /** A card's picture: a sticker (an illustration with its die-cut rim), a brand's mark, or a line icon. */
  export type CardPicture =
    | { readonly kind: 'sticker'; readonly src: string }
    | { readonly kind: 'logo'; readonly src: string; readonly width: number; readonly height: number }
    | { readonly kind: 'icon'; readonly icon: IconName };

  /** One card. */
  export interface ChoiceCard<T extends string> {
    readonly id: T;
    readonly label: string;
    /** The picture says the name itself (a brand's mark): the label is for screen readers only. */
    readonly labelHidden?: boolean;
    readonly picture?: CardPicture | null;
    /** Under the label: «+1,00 €». */
    readonly sub?: string | null;
    readonly disabled?: boolean;
    /** A small chip in the card's corner: why it's disabled («Esgotat»), or a warning on one still on sale. */
    readonly note?: string | null;
    readonly noteColor?: 'slate' | 'orange';
    /** Not known yet whether it's offered (a wallet still answering): a still dashed card keeps its place, no control. */
    readonly pending?: boolean;
  }
</script>

<script lang="ts" generics="T extends string">
  import Icon from '../icons/Icon.svelte';
  import { motionAllowed, motionToken } from '../motion/allowed.ts';
  import Chip from './Chip.svelte';
  import { cardColumns, cardPicture, unbrokenHyphens } from './choice-cards.ts';
  import { nextEnabled } from './roving.ts';
  import StickerImage from './StickerImage.svelte';
  import type { Ring, UiSound } from './types.ts';
  import './choice-cards.css';

  interface Props {
    options: readonly ChoiceCard<T>[];
    mode?: 'single' | 'multi';
    value: readonly T[];
    max?: number | null;
    layout?: 'grid' | 'row';
    label?: string;
    labelledby?: string;
    describedby?: string | undefined;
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
    layout = 'grid',
    label,
    labelledby,
    describedby,
    color = 'gold',
    ring = null,
    sound = 'tab',
    onchange,
    class: className = '',
  }: Props = $props();

  const single = $derived(mode === 'single');
  const cards: HTMLButtonElement[] = $state([]);
  const columns = $derived(layout === 'row' ? Math.max(1, options.length) : cardColumns(options.length));
  const pictures = $derived(layout === 'row' ? null : cardPicture(options.length));
  /** Multi with `max` reached: the cards not picked refuse a pick. */
  const full = $derived(!single && max !== null && value.length >= max);
  /** Single: the one Tab stop, the picked card or the first usable one. */
  const usable = (o: ChoiceCard<T>): boolean => o.disabled !== true && o.pending !== true;
  const stop = $derived(options.find((o) => value.includes(o.id) && usable(o))?.id ?? options.find(usable)?.id);

  function pick(option: ChoiceCard<T>, card: HTMLButtonElement | undefined): void {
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
    // choice-pick: the picked card pops as its fill comes in; one unpicked shrinks back to its size.
    const piece = card?.firstElementChild;
    if (piece && motionAllowed(piece)) {
      const easing = motionToken(piece, '--ease-bounce', 'ease-out');
      piece.animate(picked ? [{ scale: 0.97 }, { scale: 1 }] : [{ scale: 1.05 }, { scale: 1 }], { duration: 180, easing });
    }
  }

  function onkeydown(e: KeyboardEvent, index: number): void {
    if (!single) return;
    const next = nextEnabled(
      options.map((o) => ({ disabled: !usable(o) })),
      index,
      e.key,
    );
    if (next === null) return;
    const option = options[next];
    if (!option) return;
    e.preventDefault();
    cards[next]?.focus();
    pick(option, cards[next]);
  }
</script>

<div
  class="choice-cards {className}"
  role={single ? 'radiogroup' : 'group'}
  aria-label={labelledby === undefined ? label : undefined}
  aria-labelledby={labelledby}
  aria-describedby={describedby}
  data-mode={mode}
  data-layout={layout}
  data-color={color}
  data-ring={ring ?? undefined}
  data-pictures={pictures ?? undefined}
>
  <div class="choice-cards__grid" style:--cards-columns={columns}>
    {#each options as option, i (option.id)}
      {#if option.pending === true}
        <span class="choice-cards__card choice-cards__wait" aria-hidden="true" data-option={option.id}></span>
      {:else}
      {@const picked = value.includes(option.id)}
      {@const refused = option.disabled === true || (full && !picked)}
      {@const note = option.note ?? null}
      <button
        bind:this={cards[i]}
        type="button"
        class="choice-cards__card ds-pushable"
        role={single ? 'radio' : 'checkbox'}
        aria-checked={picked}
        aria-disabled={refused ? 'true' : undefined}
        aria-label={option.labelHidden === true ? [option.label, option.sub, note].filter((part) => part !== null && part !== undefined && part !== '').join(', ') : undefined}
        tabindex={single ? (option.id === stop ? 0 : -1) : undefined}
        data-picked={picked || undefined}
        data-unavailable={option.disabled === true || undefined}
        data-touch={sound ?? 'none'}
        data-option={option.id}
        onclick={() => {
          pick(option, cards[i]);
        }}
        onkeydown={(e) => {
          onkeydown(e, i);
        }}
      >
        <span class="choice-cards__piece ds-piece">
          {#if option.picture}
            <span class="choice-cards__picture" aria-hidden="true">
              {#if option.picture.kind === 'sticker'}
                <StickerImage src={option.picture.src} size="m" loading="eager" />
              {:else if option.picture.kind === 'logo'}
                <img class="choice-cards__logo" src={option.picture.src} width={option.picture.width} height={option.picture.height} alt="" />
              {:else}
                <span class="choice-cards__icon"><Icon name={option.picture.icon} alone /></span>
              {/if}
            </span>
          {/if}
          {#if option.labelHidden === true}
            <span class="visually-hidden">{option.label}</span>
          {:else if option.label.includes('-')}
            <!-- Drawn with no-break hyphens, named with the real ones (a search or a screen reader reads «Coca-Cola»). -->
            <span class="choice-cards__label" aria-hidden="true">{unbrokenHyphens(option.label)}</span><span class="visually-hidden">{option.label}</span>
          {:else}
            <span class="choice-cards__label">{option.label}</span>
          {/if}
          {#if option.sub !== undefined && option.sub !== null && option.sub !== ''}<span class="choice-cards__sub">{option.sub}</span>{/if}
        </span>
        {#if note !== null && note !== ''}<Chip label={note} size="s" color={option.noteColor ?? 'slate'} variant="solid" class="choice-cards__note" />{/if}
      </button>
      {/if}
    {/each}
  </div>
</div>
