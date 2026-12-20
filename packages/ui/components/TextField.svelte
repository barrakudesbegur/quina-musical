<!--
  B9 · TextField: free text with a visible label (components-v2.md § 3 › B9; comments-27nov.md D-e, D-f, #57, #59).

  A <label for> above the box (the placeholder is a hint, never the label: modern-web-guidance `forms`), the box with
  an optional leading icon, the native <input> (or a <textarea> with `rows`), and an optional clear button at the
  end when `clearable` and not empty («Esborra»: a rounded square, the same inset from the box's top, end and bottom,
  #59, R7). `hint` goes under the box, lined up with the text inside it (#57), and describes the input
  (`aria-describedby`); with `invalid` it turns red and the input says `aria-invalid`.
  The text inside an input is never highlighted (D-e): a search's matched letters are drawn in its results, with the
  match-highlight resource (`.ds-mark`, ds/mark.css).
  `check`: a round check inside the box, before the text (null: none): `false` draws its empty ring, `true` fills it
  gold with a ✓ that springs in (`place-chosen`: 180 ms `--ease-bounce`, scale 0.4 → 1; reduced motion fades it). It
  says the field's words are chosen (the table map's «Un altre lloc»); the box itself never changes colour.
  `size`: `m` (48 px, the canonical field) or `l` (big text: the console's «Cerca», read while talking).
  `labelLook`: `plain` (the field's own label) or `caps` (a page's section label: SectionTitle's look, its class,
  as the sections round it; 4 Dec, the user: «Com et cridem?» "looks diferent from the other titles"), with
  `labelNote` quiet after it in plain case («· opcional», as a group's rule «· tria'n 1»). Still the input's <label>. Native
  attributes (type, maxlength, autocomplete, enterkeyhint, spellcheck, inputmode, events) pass through to the input.
  No UI sound: typing is the keyboard's (the phone's touch delegate plays the keypad's taps, `typing`).
-->
<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';
  import Icon from '../icons/Icon.svelte';
  import type { IconName } from './types.ts';
  import './text-field.css';
  import './section-title.css';

  type Props = Omit<HTMLInputAttributes, 'value' | 'class' | 'size' | 'children'> & {
    label: string;
    labelIcon?: IconName;
    labelStatus?: import('svelte').Snippet;
    suffix?: import('svelte').Snippet;
    value?: string;
    hint?: string | null;
    invalid?: boolean;
    prefixIcon?: IconName | null;
    /** A round check before the text: null none, false its empty ring, true gold with a ✓. */
    check?: boolean | null;
    clearable?: boolean;
    /** The clear button's name (UI words come from the app). */
    clearLabel?: string;
    onclear?: () => void;
    /** A multi-line field (a <textarea>) of this many rows. */
    rows?: number | null;
    size?: 'm' | 'l';
    labelLook?: 'plain' | 'caps';
    /** Quiet words after the label («opcional»), part of its name. */
    labelNote?: string | null;
    class?: string;
    /** The <input> (or <textarea>), for a parent that must focus it: undefined until it is mounted. */
    element?: HTMLInputElement | HTMLTextAreaElement | undefined;
  };

  let {
    label, suffix, labelIcon,labelStatus,
    value = $bindable(''),
    hint = null,
    invalid = false,
    prefixIcon = null,
    check = null,
    clearable = false,
    clearLabel = 'Esborra',
    onclear,
    rows = null,
    size = 'm',
    labelLook = 'plain',
    labelNote = null,
    class: className = '',
    element = $bindable(),
    id,
    type = 'text',
    disabled = false,
    ...rest
  }: Props = $props();

  const uid = $props.id();
  const inputId = $derived(id ?? `${uid}-input`);
  const describedBy = $derived([hint ? `${uid}-hint` : null, rest['aria-describedby'] ?? null].filter(Boolean).join(' ') || undefined);

  function clear(): void {
    value = '';
    onclear?.();
    element?.focus();
  }
</script>

<div class="text-field {className}" data-size={size} data-invalid={invalid || undefined} data-disabled={disabled || undefined} data-multiline={rows ? '' : undefined}>
  <label class="text-field__label" class:section-title={labelLook === 'caps'} for={inputId} data-look={labelLook}
    >{#if labelIcon}<Icon name={labelIcon}/>{/if}{label}{@render labelStatus?.()}{#if labelNote !== null && labelNote !== ''}<span class="text-field__label-note" class:section-title__note={labelLook === 'caps'}>{` · ${labelNote}`}</span>{/if}</label
  >
  <div class="text-field__box">
    {#if check !== null}<span class="text-field__check" data-checked={check || undefined} aria-hidden="true"><Icon name="check" alone /></span>{/if}
    {#if prefixIcon}<span class="text-field__icon" aria-hidden="true"><Icon name={prefixIcon} /></span>{/if}
    {#if rows}
      <textarea
        bind:this={element}
        {...rest as Record<string, unknown>}
        class="text-field__input"
        id={inputId}
        {rows}
        {disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        bind:value
      ></textarea>
    {:else}
      <input
        bind:this={element}
        {...rest}
        class="text-field__input"
        id={inputId}
        {type}
        {disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        bind:value
      />
    {/if}
    {@render suffix?.()}{#if clearable && value}
      <button type="button" class="text-field__clear" aria-label={clearLabel} data-touch="small" onclick={clear}><Icon name="close" alone /></button>
    {/if}
  </div>
  {#if hint}<p class="text-field__hint" id="{uid}-hint">{hint}</p>{/if}
</div>
