<!--
  B19 · ListRow (D635, «Com pagues?», the user's pick C, 18 Dec): a quiet row for a saved thing or a choice among a
  few, with no frame of its own: a kept card, «Una altra targeta», a kept phone number. It replaces RadioCard and the
  framed rows there (each a box with an ink outline), so a list of two reads as a list, not as two buttons. Rows that
  follow each other are split by a hairline (`.list-row + .list-row`).
  Props say what it draws: `mark` (`radio`: a round mark before it and the whole row picks it, a native radio named
  `name`; `none`: an info row, never tappable itself), `checked`, `title`, `sub` (a quieter line under it), `leading`
  (a picture: CardFace, an icon), `spoken` (what a screen reader says for a shorthand title), `trailing` (the row's own actions, outside the radio: IconButton bare, TextLink).
  Motion `radio-dot`: the mark's ink dot pops in (160 ms on --ease-bounce); reduced motion: it shows at once. The
  press: the row's words travel 1 px down, the `tab` sound and the haptic tick (data-touch="tab").
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import './list-row.css';

  interface Props {
    title: string;
    sub?: string | null;
    mark?: 'radio' | 'none';
    checked?: boolean;
    name?: string;
    value?: string;
    leading?: Snippet;
    trailing?: Snippet;
    /** What a screen reader says instead of the title, when the title is shorthand («···4242» → «Visa acabada en 4242»). */
    spoken?: string | null;
    onselect?: () => void;
    class?: string;
    'data-testid'?: string;
    /** The radio's own test id (mark='radio'). */
    inputTestid?: string;
  }

  let {
    title,
    sub = null,
    mark = 'none',
    checked = false,
    name,
    value,
    leading,
    trailing,
    spoken = null,
    onselect,
    class: className = '',
    'data-testid': testid,
    inputTestid,
  }: Props = $props();
</script>

{#snippet words()}
  {#if leading}<span class="list-row__leading" aria-hidden="true">{@render leading()}</span>{/if}
  <span class="list-row__words">
    {#if spoken}
      <span class="list-row__title"><span aria-hidden="true">{title}</span><span class="visually-hidden">{spoken}</span></span>
    {:else}
      <span class="list-row__title">{title}</span>
    {/if}
    {#if sub}<span class="list-row__sub">{sub}</span>{/if}
  </span>
{/snippet}

<div class="list-row {className}" data-mark={mark} data-checked={checked || undefined} data-testid={testid}>
  {#if mark === 'radio'}
    <label class="list-row__main" data-touch="tab">
      <input class="list-row__input" type="radio" {name} {value} {checked} data-testid={inputTestid} onchange={() => onselect?.()} />
      <span class="list-row__mark" aria-hidden="true"></span>
      {@render words()}
    </label>
  {:else}
    <div class="list-row__main">{@render words()}</div>
  {/if}
  {#if trailing}<span class="list-row__trailing">{@render trailing()}</span>{/if}
</div>
