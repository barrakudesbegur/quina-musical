<script lang="ts">
  // «Paga amb Bizum» (P6; UX.md § 4.5, § 4.7; ANIMATIONS.md › Ordering `bizum-panel-in`, `bizum-message`): the player's
  // mobile, for Bizum's request to their bank's app. The field «El teu mòbil» (no placeholder: the label and the keypad
  // say it; whole, it reads `600 00 00 01`), or the number kept on this phone with «Canviar»; what happens next, and that
  // the number is kept a few hours («Oblida'l»). Bizum's answer is said in place, under the field. The panel only holds
  // the number (pay/bizum-form.svelte.ts): the buttons are the pay area's; the keyboard's «Envia» is the primary's tap.
  import { slide, type TransitionConfig } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import SectionTitle from '../../../../packages/ui/components/SectionTitle.svelte';
  import TextField from '../../../../packages/ui/components/TextField.svelte';
  import TextLink from '../../../../packages/ui/components/TextLink.svelte';
  import Icon from '../../../../packages/ui/icons/Icon.svelte';
  import { motionAllowed } from '../../../../packages/ui/motion/allowed.ts';
  import type { BizumForm } from '../pay/bizum-form.svelte.ts';
  import { O } from '../strings.ts';

  interface Props {
    form: BizumForm;
    /** The request is on its way: the number can't change. */
    busy: boolean;
    /** Its title, under the cards; off where the section's own title says it, and in «No m'arriba». */
    titled?: boolean;
    /** The keyboard's «Envia»: the primary button's tap. */
    onsubmit: () => void;
  }

  let { form, busy, titled = true, onsubmit }: Props = $props();
  const uid = $props.id();
  const describedby = $derived([form.message === null ? null : `${uid}-message`, `${uid}-how`, `${uid}-keep`].filter((id) => id !== null).join(' '));

  /** `bizum-message`: it opens under the field (180 ms); reduced, it fades. */
  function messageIn(node: Element): TransitionConfig {
    return motionAllowed(node) ? slide(node, { duration: 180, easing: cubicOut }) : { duration: 160, css: (t) => `opacity: ${t.toFixed(3)}` };
  }
</script>

<form
  class="bizum-panel"
  novalidate
  aria-label={O.bizumTitle}
  inert={busy}
  data-testid="bizum-panel"
  onsubmit={(event) => {
    event.preventDefault();
    onsubmit();
  }}
>
  <p class="visually-hidden" role="status">{form.announce}</p>
  {#if titled}<SectionTitle level={4} label={O.bizumTitle} />{/if}
  {#if form.fieldShown}
    <TextField
      label={O.bizumPhone}
      type="tel"
      inputmode="tel"
      autocomplete="tel"
      enterkeyhint="send"
      maxlength={20}
      prefixIcon="phone"
      invalid={form.invalid}
      aria-describedby={describedby}
      bind:value={form.typed}
      bind:element={() => form.input, (element) => (form.input = element instanceof HTMLInputElement ? element : undefined)}
      onblur={() => { form.blurred(); }}
      oninput={() => { form.typing(); }}
      data-testid="bizum-phone"
    />
  {:else}
    <div class="bizum-panel__kept" data-testid="bizum-kept">
      <span class="bizum-panel__phone-icon" aria-hidden="true"><Icon name="phone" /></span>
      <span class="bizum-panel__number">{form.keptShown}</span>
      <TextLink class="bizum-panel__change" label={O.bizumChange} aria-label={O.bizumChangeLabel} onclick={() => { form.change(); }} />
    </div>
  {/if}
  {#if form.message !== null}
    <div transition:messageIn>
      <Notice id="{uid}-message" layout="box" color={form.waits ? 'orange' : 'red'} icon={form.waits ? 'clock' : 'warning'} live="assertive" text={form.message} data-testid="bizum-message" />
    </div>
  {/if}
  <div class="bizum-panel__notes">
    <p id="{uid}-how">{O.bizumHow}</p>
    {#if form.kept === null}
      <p id="{uid}-keep">{O.bizumKeep}</p>
    {:else}
      <p id="{uid}-keep">{O.bizumKept} <TextLink class="bizum-panel__forget" label={O.bizumForget} onclick={() => { form.forget(); }} /></p>
    {/if}
  </div>
</form>

<style>
  @layer app {
    .bizum-panel {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
      margin: 0;
    }

    /* The kept number: plain words (it isn't a button), as tall as the field; only «Canviar» is. */
    .bizum-panel__kept {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      min-block-size: var(--tap-min);
    }

    .bizum-panel__phone-icon {
      display: inline-flex;
      color: var(--color-gold);
      font-size: 1.375rem;
    }

    .bizum-panel__number {
      flex: 1;
      font-size: 1.375rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    /* Its words end at the panel's edge (TextLink's own inset pulled back). */
    .bizum-panel__kept :global(.bizum-panel__change) {
      margin-inline-end: calc(-1 * var(--space-3));
    }

    .bizum-panel__notes {
      display: grid;
      gap: var(--space-1);
      color: var(--color-text-muted);
      font-size: var(--text-sm);
      font-weight: 700;
      line-height: 1.35;
    }

    .bizum-panel__notes p {
      margin: 0;
      text-wrap: pretty;
    }

    /* Inline with its sentence; its 48 px hit area reaches over the lines' gaps, so the text keeps its rhythm. */
    .bizum-panel__notes :global(.bizum-panel__forget) {
      margin-block: calc((1.35em - var(--tap-min)) / 2);
      margin-inline-start: calc(-1 * var(--space-2));
      padding-inline: var(--space-2);
      font-size: inherit;
      vertical-align: baseline;
    }

    @media (prefers-reduced-motion: no-preference) {
      /* bizum-panel-in: «Paga ara» picked, the panel drops out from under the cards and settles. */
      :global(.player[data-motion='full']) .bizum-panel {
        animation: bizum-panel-in 260ms var(--ease-bounce) backwards;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .bizum-panel {
        animation: bizum-panel-fade 160ms backwards;
      }
    }

    @keyframes bizum-panel-in {
      from {
        opacity: 0;
        translate: 0 -0.75rem;
      }
    }

    @keyframes bizum-panel-fade {
      from {
        opacity: 0;
      }
    }
  }
</style>
