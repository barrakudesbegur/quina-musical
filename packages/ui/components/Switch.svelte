<!--
  B1 · Switch: an on/off setting (components-v2.md § 3 › B1; comments-27nov.md #35, #36).

  It never toggles by itself: `checked` comes from the parent (the engine's state, a stored setting), and a press asks
  for the opposite through `onchange`, so a refused command can't leave it showing the wrong value. The whole row is
  the target: a <button role="switch"> named by its visible label, its note the description.
  `layout`: `row` (the label, then the track at its end: the menus), `inline` (the same in a line of words, no
  stretch), `track` (the track alone: the label is still its accessible name, never drawn; the Futur tab's, where the
  tab already says what it shows, the user's F37). (The `embedded` drawing went with «Seguides»' switch, D368; D84: no
  unused variants.) `size`: `m` (the menus'), or `s` for a control's corner (the console's chime switch on Parlem, 5 Dec
  2026: a 40×24 track and its icon, on any surface), whose tap target stays 44 px tall, more than it draws.
  The knob is centred on the track by the layout, never by a hand-set offset (#35: the board's phone tracks had it
  1 px from the top of a 26 px inside). Sizes are custom properties in :where() (switch.css), set by the density.
  Motion: ANIMATIONS.md › switch-toggle (the knob slides with motion allowed; the track's colour fades either way).
-->
<script lang="ts">
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import ControlHint from './ControlHint.svelte';
  import Icon from '../icons/Icon.svelte';
  import type { SwitchLayout, SwitchSize, SwitchSound } from './control-types.ts';
  import type { IconName } from './types.ts';
  import './switch.css';

  type Props = Omit<HTMLButtonAttributes, 'children' | 'class' | 'role' | 'aria-checked' | 'onchange'> & {
    checked: boolean;
    label: string;
    /** An icon before the label (the finale's «Al revés»: the swap arrows). */
    icon?: IconName | null;
    note?: string | null;
    hint?: string | null;
    layout?: SwitchLayout;
    size?: SwitchSize;
    disabled?: boolean;
    sound?: SwitchSound | null;
    onchange?: (on: boolean) => void;
    class?: string;
  };

  let {
    checked,
    label,
    icon = null,
    note = null,
    hint = null,
    layout = 'row',
    size = 'm',
    disabled = false,
    sound = { on: 'switchOn', off: 'switchOff' },
    onchange,
    class: className = '',
    ...rest
  }: Props = $props();

  const uid = $props.id();
  let trigger = $state<HTMLButtonElement>();
</script>

{#snippet track()}
  <span class="switch__track" aria-hidden="true"><span class="switch__knob"></span></span>
{/snippet}

<button
  {...rest}
  bind:this={trigger}
  {...(hint ? { interestfor: uid + '-hint' } : {})}
  type="button"
  role="switch"
  class="switch {className}"
  data-layout={layout}
  data-size={size}
  data-checked={checked || undefined}
  data-touch={sound ? (checked ? sound.off : sound.on) : 'none'}
  aria-checked={checked}
  aria-labelledby="{uid}-label"
  aria-describedby={note ? `${uid}-note` : hint ? `${uid}-hint` : undefined}
  {disabled}
  onclick={() => onchange?.(!checked)}
>
  {#if icon}<span class="switch__icon" aria-hidden="true"><Icon name={icon} /></span>{/if}
  <span class="switch__text">
    <span class="switch__label" id="{uid}-label">{label}</span>
    {#if note}<span class="switch__note" id="{uid}-note">{note}</span>{/if}
  </span>
  {@render track()}
</button>
{#if hint}<ControlHint id="{uid}-hint" {hint} {trigger} />{/if}
