<!--
  B13 · RadioCard: a big choice row in a RadioCardGroup: the radio, an icon, a label and a sub line
  (apps/player/ordering/COMPONENTS.md; the wireframes put the radio first). Props say what it draws: `icon` (a line
  icon), `logo` (an image in the icon's place at its own colours, never recoloured: a brand's mark, as Apple Pay's and
  Google Pay's in «Com pagues?»; its height is `--radio-card-logo`, and `--radio-card-icon-slot` gives the icons and
  logos of one group one width, so the labels line up), `label` (Nunito 900), `sub` (a second line, muted), `checked`
  (the palette's face, gold, with ink words, its own edge and the dot: the DS's "chosen"), `disabled` (faded; with `note` the reason replaces the sub
  line), `note`, `color` (the checked accent: gold), `sound`, and `onchange` (it was picked). A native radio under the card (visually hidden, the card's full box),
  so the group, the arrow keys and the screen readers' «1 de 3» are the browser's; the label is its name, the sub or
  the note its description. Its focus ring is `:focus-visible` only, round the card (R5). Built on the press resource
  (R4) with Panel's surface and line tokens. Motion: `choice-pick` (the dot pops as it fills).
-->
<script lang="ts">
  import Icon from '../icons/Icon.svelte';
  import { motionAllowed, motionToken } from '../motion/allowed.ts';
  import { radioCardGroup } from './RadioCardGroup.svelte';
  import type { IconName, UiSound } from './types.ts';
  import './radio-card.css';

  /** An image drawn as it is: its file and its own size (for the aspect ratio; the card sets the height). */
  interface Logo {
    src: string;
    width: number;
    height: number;
  }

  interface Props {
    icon?: IconName | null;
    logo?: Logo | null;
    label: string;
    sub?: string | null;
    checked: boolean;
    disabled?: boolean;
    note?: string | null;
    color?: 'gold';
    sound?: UiSound | null;
    onchange?: () => void;
    class?: string;
  }

  let { icon = null, logo = null, label, sub = null, checked, disabled = false, note = null, color = 'gold', sound = 'tab', onchange, class: className = '' }: Props = $props();

  const uid = $props.id();
  const group = radioCardGroup();
  /** The second line: the reason it can't be picked, else its sub. */
  const line = $derived(disabled && note !== null && note !== '' ? note : sub);
  const lineShown = $derived(line !== null && line !== '');
  let dot: HTMLSpanElement | undefined = $state();

  /** The browser checked this radio (a tap, the arrow keys): the parent sets `checked` from `onchange`. */
  function picked(): void {
    onchange?.();
    if (dot && motionAllowed(dot)) {
      const easing = motionToken(dot, '--ease-bounce', 'ease-out');
      dot.animate([{ scale: 1.08 }, { scale: 1 }], { duration: 180, easing });
    }
  }
</script>

<label class="radio-card ds-pushable {className}" data-color={color} data-checked={checked || undefined} data-disabled={disabled || undefined} data-touch={sound ?? 'none'}>
  <input
    class="radio-card__input"
    type="radio"
    name={group.name}
    {checked}
    {disabled}
    aria-labelledby="{uid}-label"
    aria-describedby={lineShown ? `${uid}-line` : undefined}
    onchange={picked}
  />
  <span class="radio-card__piece ds-piece">
    <span class="radio-card__radio" bind:this={dot} aria-hidden="true"></span>
    {#if logo}
      <span class="radio-card__icon" aria-hidden="true"><img class="radio-card__logo" src={logo.src} width={logo.width} height={logo.height} alt="" /></span>
    {:else if icon}
      <span class="radio-card__icon" aria-hidden="true"><Icon name={icon} /></span>
    {/if}
    <span class="radio-card__words">
      <span class="radio-card__label" id="{uid}-label">{label}</span>
      {#if lineShown}<span class="radio-card__sub" id="{uid}-line" data-note={line === note && disabled ? '' : undefined}>{line}</span>{/if}
    </span>
  </span>
</label>
