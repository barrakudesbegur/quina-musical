<!--
  A7 · IconButton: a button with only an icon (components-v2.md § 2 › A7, with the 27 Nov comments). Its `label` is
  the accessible name, never drawn (also the tooltip with `tooltip`). `variant`: 'framed' (a rounded square on the press
  resource: it sinks onto its shadow and its 3D edge is the fill's own shade, never ink black, R2, #32) or 'bare' (the
  icon alone in its hit area: the icon itself travels when pressed, #33). `floating` (D189): a circle over content, the
  paper disc (the ✕ on a finalist). `color`: the frame's fill: 'surface' (the theme's surface, the default; its edge a
  darker shade of it), or a palette (navy, grey, red, gold, snow). `size`: s 44 / m 48 (the phone's floor). `stretch`
  (5 Dec 2026): a framed one as wide as its slot (a grid cell; in a flex row, an equal share), its icon centred, its
  height the size's: a row of equal buttons under another control (the Break's music: ⏮ ⏭ under «Descans | Pausa»).
  `pressed` for a toggle; `busy` (5 Dec 2026): working, as Button's (`busy`): the piece held down, Button's three dots
  stepping in the icon's place, as wide as it, so nothing moves; `sound` (default the small button's). `trailing`
  (28 Nov): decorative content drawn after the icon, never part of the name (the card hint's card mark); a floating
  IconButton with it is a pill hugging the two.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import Icon from '../icons/Icon.svelte';
  import type { IconName, Pattern, UiSound } from './types.ts';
  // `busy` steps Button's three dots (button.css › .button__dots), as TwoLevelButton's do
  import './button.css';
  import './icon-button.css';

  type Props = Omit<HTMLButtonAttributes, 'children' | 'class' | 'aria-pressed' | 'aria-label'> & {
    icon: IconName;
    /** The accessible name (required): never drawn. */
    label: string;
    /** Also show the label as the pointer's tooltip (`title`): the console, where a mouse may hover. */
    tooltip?: boolean;
    variant?: 'framed' | 'bare';
    floating?: boolean;
    color?: 'surface' | 'navy' | 'grey' | 'red' | 'gold' | 'snow';
    size?: 's' | 'm';
    /** As wide as its slot (framed only), its height the size's. */
    stretch?: boolean;
    pressed?: boolean;
    /** A framed action can signal an active mode even when its label changes instead of using aria-pressed. */
    pattern?: Pattern;
    disabled?: boolean;
    /** Working: the pressed look held, three stepping dots in the icon's place. */
    busy?: boolean;
    sound?: UiSound | null;
    /** Decorative content after the icon (hidden from screen readers: `label` names the button). */
    trailing?: Snippet;
    class?: string;
    element?: HTMLButtonElement;
  };

  let {
    icon,
    label,
    tooltip = false,
    variant = 'framed',
    floating = false,
    color = floating ? 'snow' : 'surface',
    size = 'm',
    stretch = false,
    pressed = undefined,
    pattern = 'none',
    disabled = false,
    busy = false,
    sound = 'small',
    trailing,
    class: className = '',
    element = $bindable(),
    type = 'button',
    ...rest
  }: Props = $props();

  const framed = $derived(variant === 'framed' || floating);
  const patterned = $derived(framed && pattern !== 'none' && !busy && !disabled && rest['aria-disabled'] !== true && rest['aria-disabled'] !== 'true');
</script>

<button
  bind:this={element}
  {...rest}
  {type}
  class="icon-button {framed ? 'ds-pushable' : ''} {className}"
  data-variant={framed ? 'framed' : 'bare'}
  data-floating={floating || undefined}
  data-trailing={trailing ? '' : undefined}
  data-color={framed && color !== 'surface' ? color : undefined}
  data-size={size}
  data-stretch={framed && stretch ? '' : undefined}
  data-touch={sound ?? 'none'}
  aria-label={label}
  title={tooltip ? label : undefined}
  aria-pressed={pressed}
  aria-busy={busy || undefined}
  {disabled}
>
  <span class="icon-button__piece {framed ? 'ds-piece' : ''}">
    {#if patterned}<span class="ds-pattern" data-pattern={pattern} aria-hidden="true"></span>{/if}
    {#if busy}
      <span class="button__dots" aria-hidden="true"><span></span><span></span><span></span></span>
    {:else}
      <!-- In a box of its own beside something: what moves it moves the box (a browser runs an SVG's own animation on the page). -->
      {#if trailing}<span class="icon-button__leading"><Icon name={icon} alone /></span>{:else}<Icon name={icon} alone />{/if}
    {/if}
    {#if trailing}<span class="icon-button__trailing" aria-hidden="true">{@render trailing()}</span>{/if}
  </span>
</button>
