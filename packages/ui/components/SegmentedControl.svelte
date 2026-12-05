<!--
  B2 · SegmentedControl: pick one of a few options in place (components-v2.md § 3 › B2).

  A track with the options side by side and a gold thumb under the chosen one, which slides between them
  (ANIMATIONS.md › segment-slide): the thumb is the track's own ::after, placed in the chosen option's grid cell, so it
  sits under any column widths (`weights`); a change places it under the new option at once and plays its slide there
  from where it showed as a FLIP of `translate` and `scale` only (segment-flip.ts), which the compositor runs (it used
  to be anchored to the option and transition its insets: a layout every frame, 4 Dec, Info's tabs).
  `semantics`: `radio` (a radiogroup: the claim's Línia | Quina, the menu's choices) or `tabs` (a tablist, when it
  switches the view below it: the phone's Historial | Cartrons; the panel is labelled by `${idPrefix}-${id}`).
  Either way, one Tab stop (a roving tabindex) and the arrow keys, Home and End move and choose, skipping disabled
  options. The parent owns the value (`bind:value`, or `value` + `onchange`).
  Sizes: `xs` (the whole track 44 px, the console's floor: a compact picker beside other controls), `s` (44 px
  options), `m` (48 px), `l` (64 px); the surface's scale comes from `data-density`.
  `progress` (27 Nov, the phone home's swipe): a position from 0 (the first option) to the last option's index that the
  thumb follows instead of sliding to the chosen option on its own, so a parent can drive it with a gesture
  (ANIMATIONS.md › home-swipe); the option nearest to it reads ink on gold. Equal columns only.
  An option's `badge` (5 Dec, the user: "comandes number can be a filled circle with number inside, isntead of
  parentesis text"): its count on an orange NumberDisc (xs) on the option's top-end corner, as a notification badge
  sits on a button, the same on the chosen and the other options; its words join the option's name (`aria-label`,
  «Comandes, 2 obertes»: a hidden span after the label read «Comandes , 2 obertes» in Chrome). Not after the label:
  beside it, «Comandes» and its icon didn't fit a phone's half track (ellipsised at 390 and 360 px), and on the icon's
  corner the disc hid most of the 22 px icon. A count that appears pops in, a new count rolls, and one that goes
  shrinks away (ANIMATIONS.md › tab-badge).
-->
<script lang="ts" generics="T extends string">
  import { untrack } from 'svelte';
  import Icon from '../icons/Icon.svelte';
  import type { SegmentOption, SegmentSize } from './control-types.ts';
  import type { UiSound } from './types.ts';
  import { nextEnabled } from './roving.ts';
  import { msOf, shownSpan, slideFrom, type Span } from './segment-flip.ts';
  import { motionAllowed, motionToken } from '../motion/allowed.ts';
  import { popIn, shrinkAway } from '../motion/presence.ts';
  import NumberDisc from './NumberDisc.svelte';
  import './segmented.css';

  interface Props {
    options: readonly SegmentOption<T>[];
    /** The chosen option's id; null (or an id no option has) shows none chosen. */
    value: T | null;
    /** The group's name (an `aria-label`), unless `labelledby` names a visible heading. */
    label?: string;
    labelledby?: string;
    size?: SegmentSize;
    /** Column widths, e.g. [1.5, 1, 1]; equal by default. */
    weights?: readonly number[] | null;
    semantics?: 'radio' | 'tabs';
    /** The options' ids are `${idPrefix}-${id}` (a tab panel's aria-labelledby names one). */
    idPrefix?: string;
    disabled?: boolean;
    sound?: UiSound | null;
    /** The thumb's place, driven by the parent (0 … options − 1); null: it slides to the chosen option itself. */
    progress?: number | null;
    onchange?: (id: T) => void;
    class?: string;
    'data-testid'?: string;
  }

  let {
    options,
    value = $bindable(),
    label,
    labelledby,
    size = 'm',
    weights = null,
    semantics = 'radio',
    idPrefix,
    disabled = false,
    sound = 'tab',
    progress = null,
    onchange,
    class: className = '',
    'data-testid': testid,
  }: Props = $props();

  const uid = $props.id();
  const prefix = $derived(idPrefix ?? uid);
  const buttons: HTMLButtonElement[] = $state([]);
  const tabs = $derived(semantics === 'tabs');
  const columns = $derived(weights ? weights.map((w) => `minmax(0, ${w}fr)`).join(' ') : undefined);
  /** The one Tab stop: the chosen option, or the first usable one. */
  const lit = $derived(progress === null ? null : Math.round(Math.min(options.length - 1, Math.max(0, progress))));
  /** The chosen option's column (0-based; −1: none), where the thumb sits. */
  const chosenIndex = $derived(options.findIndex((o) => o.id === value));
  const stop = $derived(options.some((o) => o.id === value && !o.disabled) ? value : options.find((o) => !o.disabled)?.id);

  // segment-slide: before the DOM moves the thumb, where it shows (its chosen option's box, moved by a slide under way);
  // after, its slide into its new box. One layout read on each side of the change.
  let track: HTMLDivElement | undefined = $state();
  let slide: Animation | null = null;
  let shownBefore: Span | null = null;
  const chosenBox = (el: HTMLElement): HTMLElement | null => el.querySelector<HTMLElement>(':scope > [data-chosen]');
  $effect.pre(() => {
    void value;
    shownBefore = null;
    const el = untrack(() => track);
    if (!el || progress !== null || !motionAllowed(el)) return;
    const laid = chosenBox(el)?.getBoundingClientRect();
    if (!laid) return;
    const thumb = getComputedStyle(el, '::after');
    if (thumb.content === 'none') return;
    shownBefore = shownSpan({ left: laid.left, width: laid.width }, thumb.translate, thumb.scale);
  });
  $effect(() => {
    void value;
    const from = shownBefore;
    shownBefore = null;
    const el = untrack(() => track);
    const to = el ? chosenBox(el)?.getBoundingClientRect() : undefined;
    if (!el || !from || !to) return;
    const first = slideFrom(from, { left: to.left, width: to.width });
    const duration = msOf(motionToken(el, '--segment-dur', '280ms'));
    slide?.cancel();
    slide = null;
    if (!first || !duration) return;
    slide = el.animate([first, { translate: '0px 0px', scale: '1 1' }], {
      duration,
      easing: motionToken(el, '--segment-ease', 'cubic-bezier(0.3, 0.7, 0.2, 1)'),
      pseudoElement: '::after',
    });
  });

  function choose(id: T): void {
    if (id === value) return;
    value = id;
    onchange?.(id);
  }

  function onkeydown(e: KeyboardEvent, index: number): void {
    const next = nextEnabled(options, index, e.key);
    if (next === null) return;
    e.preventDefault();
    choose(options[next].id);
    buttons[next]?.focus();
  }
</script>

<div
  bind:this={track}
  class="segmented {className}"
  role={tabs ? 'tablist' : 'radiogroup'}
  aria-label={labelledby ? undefined : label}
  aria-labelledby={labelledby}
  aria-disabled={disabled || undefined}
  data-size={size}
  data-testid={testid}
  style:grid-template-columns={columns}
  style:--segment-chosen={chosenIndex < 0 ? undefined : chosenIndex + 1}
  style:--segment-progress={progress}
  style:--segment-count={progress === null ? undefined : options.length}
  data-follow={progress === null ? undefined : 'true'}
>
  {#each options as option, i (option.id)}
    {@const chosen = option.id === value}
    <button
      bind:this={buttons[i]}
      type="button"
      class="segmented__option"
      id="{prefix}-{option.id}"
      role={tabs ? 'tab' : 'radio'}
      aria-selected={tabs ? chosen : undefined}
      aria-checked={tabs ? undefined : chosen}
      tabindex={option.id === stop ? 0 : -1}
      disabled={disabled || option.disabled}
      data-touch={sound ?? 'none'}
      aria-label={option.badge && option.badge.count > 0 ? `${option.label}, ${option.badge.label}` : undefined}
      data-chosen={chosen || undefined}
      data-lit={lit === null ? undefined : lit === i || undefined}
      onclick={() => choose(option.id)}
      onkeydown={(e) => onkeydown(e, i)}
    >
      <span class="segmented__head">
        {#if option.icon}<span class="segmented__icon" aria-hidden="true"><Icon name={option.icon} /></span>{/if}
        <span class="segmented__label">{option.label}</span>
      </span>
      {#if option.badge && option.badge.count > 0}
        <span class="segmented__badge" aria-hidden="true" data-anim="tab-badge" in:popIn out:shrinkAway><NumberDisc value={String(option.badge.count)} color="orange" size="xs" /></span>
      {/if}
      {#if option.note}<span class="segmented__note">{option.note}</span>{/if}
    </button>
  {/each}
</div>
