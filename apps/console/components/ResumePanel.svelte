<!--
  Plan B, in the menu: the current round's resume code, shown only (D634, Q21 b: the code is typed in the Mac app's
  start sheet, «Recupera amb el codi», never here). A code only while a round is in play: between rounds the box says
  there is none (Q36). With no live code (the laptop gone), the last one this tablet kept, to type into the replacement
  laptop's start sheet.
  The code holds the Shuffle's seed (with the cards it gives away the whole order), and a tablet may be in view of the
  audience, so the code stays hidden until revealed.
-->
<script lang="ts">
  import { outOfPlayOf } from '@quina/protocol';
  import { getConsole } from '../context.ts';
  import { S } from '../strings.ts';
  import Icon from './Icon.svelte';

  const model = getConsole();
  const uid = $props.id();
  let revealed = $state(false);

  const live = $derived(model.show.state?.resume ?? null);
  /** The latest code this tablet kept (nextSavedCode), when the show sends none now. */
  const saved = $derived(live ? null : model.savedResume);
  /** Why there is no code: before the night, between rounds (the last one is over), or after the night. */
  const none = $derived.by(() => {
    const state = model.show.state;
    const out = state ? outOfPlayOf(state, model.plan) : null;
    if (state?.scene === 'after') return S.resume.noneAfter;
    return out?.previous != null ? S.resume.noneBetween : S.resume.none;
  });
</script>

<section class="menu-group resume" aria-labelledby="{uid}-title">
  <h3 class="menu-group__title" id="{uid}-title"><Icon name="lifebuoy" />{S.resume.title}</h3>

  <!-- The reveal resets when the menu closes (the panel unmounts). -->
  <button type="button" class="action" data-anim="reveal" aria-expanded={revealed} onclick={() => (revealed = !revealed)}>
    <Icon name={revealed ? 'eyeOff' : 'eye'} /><span>{revealed ? S.resume.hide : S.resume.reveal}</span>
  </button>

  <h4 class="menu-group__field">{S.resume.current}</h4>
  {#if live}
    <p class="note">{S.resume.currentNote}</p>
    {#if revealed}<output class="resume__code" data-anim="reveal">{live.text}</output>{/if}
  {:else if saved}
    <p class="note" data-testid="resume-saved">{S.resume.savedNote}</p>
    {#if revealed}<output class="resume__code" data-anim="reveal">{saved}</output>{/if}
  {:else}
    <p class="note" data-testid="resume-none">{none}</p>
  {/if}
  <p class="note">{S.resume.whereToType}</p>
</section>

<style>
  @layer app {
  .resume__code {
    display: block;
    font-family: var(--font-mono, ui-monospace, monospace);
    font-size: var(--text-xl);
    font-weight: var(--font-weight-strong);
    letter-spacing: 0.06em;
    padding: var(--space-2) var(--space-3);
    border: var(--line-width) dashed var(--color-line);
    border-radius: var(--radius-sm);
    user-select: all;
  }
  }
</style>
