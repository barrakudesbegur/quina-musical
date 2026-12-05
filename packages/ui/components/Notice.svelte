<!--
  E4 · Notice (components-v2.md § 6; notice.css): a lasting message in a strip, a note, a box or a scene. Props say what
  it draws: `layout`, `color` (a palette), `fill` ('solid' | 'subtle'), `icon`, `text`, `sub` (a quieter second line
  under the text, smaller: a box's detail), `progress='dots'` (the stepping dots), `live` (polite | assertive | off:
  status, alert, or none). Slots: `leading` (a figure in the icon's place, before the words: an order's number on its
  disc), `children` (the box's chip; the scene's figure, above the title) and `trailing` (after the text: actions).
  Which use is which look is a preset in the app. The drawers' order banner is a subtle green box with a `leading`
  disc, `sub` and a `trailing` link (5 Dec: its own leading edge in another colour read as an unstyled button).
  Other attributes (a role, data-*) pass through: `data-anim="notice-drop"` drops it in (ordering; notice.css).
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import Icon from '../icons/Icon.svelte';
  import type { IconName, NoticeColor } from './types.ts';
  import './notice.css';

  type Props = Omit<HTMLAttributes<HTMLElement>, 'class' | 'children'> & {
    layout?: 'strip' | 'note' | 'box' | 'scene';
    color?: NoticeColor;
    fill?: 'solid' | 'subtle';
    icon?: IconName | null;
    text: string;
    sub?: string | null;
    progress?: 'dots' | null;
    live?: 'polite' | 'assertive' | 'off';
    leading?: Snippet;
    children?: Snippet;
    trailing?: Snippet;
    class?: string;
  };

  let {
    layout = 'note',
    color = 'navy',
    fill = 'solid',
    icon = null,
    text,
    sub = null,
    progress = null,
    live = 'polite',
    leading,
    children,
    trailing,
    class: className = '',
    ...rest
  }: Props = $props();
</script>

<svelte:element
  this={layout === 'scene' ? 'section' : 'p'}
  class="ds-notice {className}"
  data-layout={layout}
  data-color={color}
  data-fill={fill}
  role={live === 'assertive' ? 'alert' : live === 'polite' ? 'status' : undefined}
  {...rest}
>
  {#if layout === 'scene'}
    {@render children?.()}
    <h2 class="ds-notice__text">{text}</h2>
  {:else}
    {#if leading}<span class="ds-notice__leading">{@render leading()}</span>{:else if icon}<span class="ds-notice__icon" aria-hidden="true"><Icon name={icon} alone /></span>{/if}
    {#if sub}
      <span class="ds-notice__words"><span class="ds-notice__text">{text}</span><span class="ds-notice__sub">{sub}</span></span>
    {:else}
      <span class="ds-notice__text">{text}</span>
    {/if}
    {#if progress === 'dots'}<span class="ds-notice__dots" aria-hidden="true"><span></span><span></span><span></span></span>{/if}
    {@render children?.()}
    {@render trailing?.()}
  {/if}
</svelte:element>
