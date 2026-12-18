<!--
  B18 · OptionTabs (D635, «Com pagues?»: the user's pick C, 18 Dec): pick one of a few ways, each an icon over a short
  name, when the pick opens what it needs in the box under it. The console's folder tabs (B3) stacked for a phone: the
  chosen tab raised and joined to the ink-outlined Tray under it (put a `<Tray line="ink">` right after it), the others
  sunk behind, evenly spaced. It replaces ChoiceCards' row and SegmentedControl there: those are pushable pieces with a
  3D edge, and the user's rule is that the 3D edge is for actions only; a choice reads as choosing.
  A radiogroup of native radios (one Tab stop, the arrows move and pick, as the platform does), each drawn as a tab.
  Props: `options` (`id`, `label`, `icon` or a `picture` snippet, `disabled`, `describedby`), `value`, `label` or
  `labelledby` (the group's name), `name` (the radios'), `onchange`. Each radio carries `data-option="<id>"`.
  Motion (ANIMATIONS.md › Design resources `option-rise`): the newly chosen tab rises into place (its face 6 px up,
  260 ms on --ease-bounce; never on the first draw); reduced motion: at once. The press: the face travels 1 px down
  (motion allowed), the delegate's `tab` sound and the phone's haptic tick (data-touch="tab" on the radio). A disabled
  option's radio is `disabled`: faded, the arrows skip it.
  Narrow (large text): under 16 em the icons go and the names stay, so no name is cut.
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
    /** It can't be picked now: faded; the arrows skip it. */
    readonly disabled?: boolean;
    /** An element's id that describes it (its group's name for screen readers: «Ara, amb el mòbil»). */
    readonly describedby?: string;
  }
</script>

<script lang="ts" generics="T extends string">
  import Icon from '../icons/Icon.svelte';
  import './option-tabs.css';

  interface Props {
    options: readonly OptionTab<T>[];
    value: T;
    /** The group's name, unless `labelledby` names a visible heading. */
    label?: string;
    labelledby?: string;
    name?: string;
    onchange?: (id: T) => void;
    class?: string;
    'data-testid'?: string;
  }

  let { options, value = $bindable(), label, labelledby, name, onchange, class: className = '', 'data-testid': testid }: Props = $props();

  const uid = $props.id();
  const group = $derived(name ?? `option-tabs-${uid}`);
  /** Set after the first pick here: only then does the chosen tab rise (`option-rise`), never on the first draw. */
  let moved = $state(false);

  function choose(id: T): void {
    if (id === value) return;
    moved = true;
    value = id;
    onchange?.(id);
  }
</script>

<div
  class="option-tabs {className}"
  role="radiogroup"
  aria-label={labelledby ? undefined : label}
  aria-labelledby={labelledby}
  data-moved={moved || undefined}
  data-testid={testid}
  style:--option-tabs-count={options.length}
>
  {#each options as option (option.id)}
    {@const on = option.id === value}
    <label class="option-tabs__option" data-chosen={on || undefined} data-disabled={option.disabled || undefined}>
      <input
        class="option-tabs__input"
        type="radio"
        name={group}
        value={option.id}
        checked={on}
        disabled={option.disabled}
        aria-describedby={option.describedby}
        data-option={option.id}
        data-touch="tab"
        onchange={() => choose(option.id)}
      />
      <span class="option-tabs__face">
        <span class="option-tabs__icon" aria-hidden="true">
          {#if option.picture}{@render option.picture()}{:else if option.icon}<Icon name={option.icon} />{/if}
        </span>
        <span class="option-tabs__label">{option.label}</span>
      </span>
    </label>
  {/each}
</div>
