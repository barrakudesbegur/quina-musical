<!--
  A1 · Button: the game's sticker button, one component for every labelled action button on the console and the
  phone (components-v2.md § 2 › A1, with the 27 Nov comments' rules in comments-27nov.md).

  Props say what it draws, never a game concept: `color` (a palette, through `data-color`), `variant`
  (solid | soft | plain | dashed), `size` (xs | s | m | l; the surface's scale comes from the app root's
  `data-density`), `floating` (the pill, D189), `pattern` (R3: drawn only while `pressed`), `ring` and `ribbon` (R1,
  R11), its states `pressed` (a toggle; `aria-pressed`), `disabled`, `busy`, and the `sound` a press plays. A button
  that must still answer a tap while it can't act (a pay button that shows what's missing) takes `aria-disabled="true"`
  instead of `disabled`: the same faded look and no sink, but it keeps its focus and its clicks (the parent refuses
  them). The
  concept's look (the Hold is cyan, with the mic and «Parlem») comes from a preset in the domain layer, spread in:
  `<Button {...ACTIONS.next} ring={…} onclick={…} />`. There is no `hidden` and no `state` prop (D-b, D-c): the parent
  uses {#if}, and native attributes (`hidden`, `type`, `data-testid`, `aria-*`, events) pass through.

  Slots, in a fixed order: `icon` (data), `label` (data, the accessible name; `rolling`: its changed characters roll
  like an odometer, RollingNumber's `total-tick`, so an amount in it ticks: «Afegeix · 8,00 €»), `sub` (data, a subtitle under the label,
  smaller, part of the name: «Introducció» / «següent quina», F47; TwoLevelButton's too), `note` (data, the description),
  `children` (a snippet: free content such as a switch drawn inside); `ribbon` and `wii` overlay the body. `corner`
  (19 Dec 2026, the console's «Avança sol» on Següent): a control of its own over the body's top-left corner, drawn
  beside the <button>, never inside it (no control in a control), as TwoLevelButton's `corner` (Parlem's chime
  switch): the two share a box (`.button-host`), and the corner rides the face down when it sinks.
  Structure (packages/ui/ds/resources.css): the <button> is the static part (`ds-pushable`: the hit area, the hard
  shadow, the rings, the focus outline), and `.button__piece` (`ds-piece`) is what sinks when pressed.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import Icon from '../icons/Icon.svelte';
  import RollingNumber from './RollingNumber.svelte';
  import { useDs } from './providers.ts';
  import type { ButtonLook } from './types.ts';
  import './button.css';

  type Props = ButtonLook &
    Omit<HTMLButtonAttributes, keyof ButtonLook | 'children' | 'class' | 'aria-pressed' | 'aria-busy'> & {
      children?: Snippet;
      /** A control of its own on the body's top-left corner, beside the <button> (never inside it). */
      corner?: Snippet | null;
      class?: string;
      /** The <button> element, for a parent that must focus it (`bind:element`). */
      element?: HTMLButtonElement | undefined;
    };

  let {
    color = 'grey',
    variant = 'solid',
    size = 'm',
    floating = false,
    pattern = 'none',
    ring = null,
    ribbon = null,
    pressed = undefined,
    disabled = false,
    busy = false,
    sound = 'big',
    icon = null,
    iconPlacement = 'start',
    label,
    rolling = false,
    sub = null,
    note = null,
    wii = null,
    children,
    corner = null,
    class: className = '',
    element = $bindable(),
    type = 'button',
    ...rest
  }: Props = $props();

  const uid = $props.id();
  const { wii: Wii } = useDs();
  /** On: a toggle that's pressed and usable (neither `disabled` nor `aria-disabled`); only then is the pattern drawn (R3, #23). */
  const on = $derived(pressed === true && !disabled && rest['aria-disabled'] !== true && rest['aria-disabled'] !== 'true');
  const describedBy = $derived([note ? `${uid}-note` : null, rest['aria-describedby'] ?? null].filter(Boolean).join(' ') || undefined);
  /** The name is the label (and the ribbon: «…, recomanat»), never the note; an explicit aria-label wins. */
  const labelledBy = $derived(rest['aria-label'] || rest['aria-labelledby'] ? rest['aria-labelledby'] : `${uid}-label${sub ? ` ${uid}-sub` : ''}${ribbon ? ` ${uid}-ribbon` : ''}`);
</script>

{#snippet face()}
<button
  bind:this={element}
  {...rest}
  {type}
  class="button ds-pushable {className}"
  data-color={color}
  data-variant={variant}
  data-size={size}
  data-icon-placement={iconPlacement}
  data-floating={floating || undefined}
  data-ring={ring ?? undefined}
  data-touch={sound ?? 'none'}
  aria-pressed={pressed}
  aria-busy={busy || undefined}
  aria-labelledby={labelledBy}
  aria-describedby={describedBy}
  {disabled}
>
  <span class="button__piece ds-piece">
    {#if on && pattern !== 'none'}<span class="ds-pattern" data-pattern={pattern} aria-hidden="true"></span>{/if}
    <span class="button__body">
      <span class="button__head">
        {#if icon}<span class="button__icon" aria-hidden="true"><Icon name={icon} outline={variant === 'solid' || variant === 'dashed'} /></span>{/if}
        {#if sub}
          <span class="button__words"><span class="button__label" id="{uid}-label">{#if rolling}<RollingNumber value={label} />{:else}{label}{/if}</span><span class="button__sub" id="{uid}-sub">{sub}</span></span>
        {:else}
          <span class="button__label" id="{uid}-label">{#if rolling}<RollingNumber value={label} />{:else}{label}{/if}</span>
        {/if}
        {#if busy}<span class="button__dots" aria-hidden="true"><span></span><span></span><span></span></span>{/if}
      </span>
      {#if note}<span class="button__note" id="{uid}-note">{note}</span>{/if}
      {@render children?.()}
    </span>
    {#if ribbon}<span class="ds-ribbon" id="{uid}-ribbon">{ribbon}</span>{/if}
    {#if wii && Wii}
      <span class="button__wii ds-corner" data-size={wii.size ?? 'md'} data-hold={wii.hold || undefined} aria-hidden="true"><Wii spec={wii} /></span>
    {/if}
  </span>
</button>
{/snippet}

{#if corner}
  <span class="button-host" data-color={color}>
    {@render face()}
    <span class="button__corner">{@render corner()}</span>
  </span>
{:else}
  {@render face()}
{/if}
