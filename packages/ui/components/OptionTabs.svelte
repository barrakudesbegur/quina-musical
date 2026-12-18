<!--
  B18 · OptionTabs (design proposal, «Com pagues?» round 3, 18 Dec): pick one of a few ways, each an icon over a short
  name, when the pick opens what it needs under it (the way to pay and its details). It replaces ChoiceCards' row and
  SegmentedControl there: those are pushable pieces with a 3D edge, and the user's rule is that the 3D edge is for
  actions only; a choice reads as choosing, not as a row of buttons.
  A radiogroup of native radios (one Tab stop, the arrows move and pick, as the platform does), each drawn as a tab.
  Props say what it draws:
  - `look`: `pill` (the chosen one on a flat gold pill, ink words, inside a Tray), `underline` (no box: the chosen one's
    icon and name gold over a gold bar on a hairline, on the sheet itself), `folder` (the console's folder tabs, B3,
    stacked for a phone: the chosen tab raised and joined to the Tray under it, line='ink');
  - `split`: the index where a second group starts (now | later), drawn as a short hairline (pill, underline) or a
    wider gap (folder);
  - `options` (`id`, `label`, `icon` or a `picture` snippet for a brand's mark), `value` (bindable), `label` (the
    group's name), `name` (the radios' name).
  Motion `option-slide`: the pill or the bar slides from the old pick to the new one (a FLIP of `translate` only,
  260 ms on --ease-bounce); reduced motion: it moves at once. The press: the face travels 1 px down (motion allowed),
  the delegate's `tab` sound and the phone's haptic tick (data-touch="tab").
-->
<script lang="ts" module>
  import type { Snippet } from 'svelte';
  import type { IconName } from './types.ts';

  export interface OptionTab<T extends string> {
    readonly id: T;
    readonly label: string;
    readonly icon?: IconName;
    /** A drawing of its own in place of the icon (a brand's mark), in the label's colour. */
    readonly picture?: Snippet;
  }
</script>

<script lang="ts" generics="T extends string">
  import { untrack } from 'svelte';
  import Icon from '../icons/Icon.svelte';
  import { motionAllowed, motionToken } from '../motion/allowed.ts';
  import './option-tabs.css';

  interface Props {
    options: readonly OptionTab<T>[];
    value: T;
    label: string;
    name?: string;
    look?: 'pill' | 'underline' | 'folder';
    split?: number | null;
    onchange?: (id: T) => void;
    class?: string;
  }

  let { options, value = $bindable(), label, name, look = 'pill', split = null, onchange, class: className = '' }: Props = $props();

  const uid = $props.id();
  const group = $derived(name ?? `option-tabs-${uid}`);
  /** The folder look keeps its tabs evenly spaced (the user, 18 Dec: "no need to add extra space between the tab groups"). */
  const hasSplit = $derived(look !== 'folder' && split !== null && split > 0 && split < options.length);
  /** The grid's column of option i (1-based), after the split's own column. */
  const columnOf = (i: number): number => i + 1 + (hasSplit && split !== null && i >= split ? 1 : 0);
  const columns = $derived(
    options
      .map((_, i) => (hasSplit && i === split ? 'var(--option-tabs-split) minmax(0, 1fr)' : 'minmax(0, 1fr)'))
      .join(' '),
  );
  const chosen = $derived(Math.max(0, options.findIndex((o) => o.id === value)));

  // option-slide: where the thumb was before the change, then a FLIP from there.
  let thumb: HTMLSpanElement | undefined = $state();
  let before: number | null = null;
  $effect.pre(() => {
    void value;
    const el = untrack(() => thumb);
    before = el && motionAllowed(el) ? el.getBoundingClientRect().left : null;
  });
  $effect(() => {
    void value;
    const el = untrack(() => thumb);
    const from = before;
    before = null;
    if (!el || from === null) return;
    const dx = from - el.getBoundingClientRect().left;
    if (Math.abs(dx) < 1) return;
    el.animate([{ translate: `${dx}px 0` }, { translate: '0 0' }], {
      duration: 260,
      easing: motionToken(el, '--ease-bounce', 'ease-out'),
    });
  });

  function choose(id: T): void {
    if (id === value) return;
    value = id;
    onchange?.(id);
  }
</script>

<div class="option-tabs {className}" role="radiogroup" aria-label={label} data-look={look} style:grid-template-columns={columns}>
  {#if look !== 'folder'}
    <span bind:this={thumb} class="option-tabs__thumb" aria-hidden="true" style:grid-column={columnOf(chosen)}></span>
  {/if}
  {#if hasSplit && split !== null}
    <span class="option-tabs__split" aria-hidden="true" style:grid-column={split + 1}></span>
  {/if}
  {#each options as option, i (option.id)}
    {@const on = option.id === value}
    <label class="option-tabs__option" data-chosen={on || undefined} data-touch="tab" style:grid-column={columnOf(i)}>
      <input class="option-tabs__input" type="radio" name={group} value={option.id} checked={on} onchange={() => choose(option.id)} />
      <span class="option-tabs__face">
        <span class="option-tabs__icon" aria-hidden="true">
          {#if option.picture}{@render option.picture()}{:else if option.icon}<Icon name={option.icon} />{/if}
        </span>
        <span class="option-tabs__label">{option.label}</span>
      </span>
    </label>
  {/each}
</div>
