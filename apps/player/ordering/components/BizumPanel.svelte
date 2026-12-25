<script lang="ts">
  // Bizum's number (P6; UX.md § 4.5, § 4.7; ANIMATIONS.md › Ordering `bizum-panel-in`, `bizum-message`), under «Com
  // pagues?»'s tabs while «Bizum» is picked: the player's mobile,
  // for Bizum's request to their bank's app. The field «El teu mòbil», «600 00 00 00» as its example while empty (D632,
  // comandes c10bae0: an example, not a label or a hint that must stay), or the number kept on this phone on its own
  // quiet row (ListRow, D635: the phone in a round well, the number over «El teu mòbil») with «Canviar» and a bin
  // («Oblida el número»). No line about keeping it: it's what they typed, kept until the
  // event ends (12 h at most) to pay again (logic/bank-pay.ts PHONE_KEEP_MS). Bizum's answer is said in place, under
  // the field. The panel only holds
  // the number (pay/bizum-form.svelte.ts): the buttons are the pay area's; the keyboard's «Envia» is the primary's tap.
  import { slide, type TransitionConfig } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import TextField from '../../../../packages/ui/components/TextField.svelte';
  import TextLink from '../../../../packages/ui/components/TextLink.svelte';
  import IconButton from '../../../../packages/ui/components/IconButton.svelte';
  import ListRow from '../../../../packages/ui/components/ListRow.svelte';
  import Icon from '../../../../packages/ui/icons/Icon.svelte';
  import { motionAllowed } from '../../../../packages/ui/motion/allowed.ts';
  import type { BizumForm } from '../pay/bizum-form.svelte.ts';
  import { O } from '../strings.ts';

  interface Props {
    form: BizumForm;
    /** The request is on its way: the number can't change. */
    busy: boolean;
    /** The keyboard's «Envia»: the primary button's tap. */
    onsubmit: () => void;
  }

  let { form, busy, onsubmit }: Props = $props();
  const uid = $props.id();
  const describedby = $derived(form.message === null ? undefined : `${uid}-message`);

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
  {#if form.fieldShown}
    <TextField
      label={O.bizumPhone}
      type="tel"
      inputmode="tel"
      autocomplete="tel"
      enterkeyhint="send"
      maxlength={20}
      placeholder={O.bizumExample}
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
    <ListRow title={form.keptShown ?? ''} sub={O.bizumPhone} data-testid="bizum-kept">
      {#snippet leading()}<span class="bizum-panel__phone-icon"><Icon name="phone" /></span>{/snippet}
      {#snippet trailing()}
        <TextLink class="bizum-panel__change" label={O.bizumChange} aria-label={O.bizumChangeLabel} onclick={() => { form.change(); }} />
        <IconButton icon="trash" label={O.bizumForgetLabel} variant="bare" class="bizum-panel__forget" onclick={() => { form.forget(); }} data-testid="bizum-forget" />
      {/snippet}
    </ListRow>
  {/if}
  {#if form.message !== null}
    <div transition:messageIn>
      <Notice id="{uid}-message" layout="box" color={form.waits ? 'orange' : 'red'} icon={form.waits ? 'clock' : 'warning'} live="assertive" text={form.message} data-testid="bizum-message" />
    </div>
  {/if}
</form>

<style>
  @layer app {
    .bizum-panel {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
      margin: 0;
    }

    /* The kept number's phone, in a round well (not a button: info). */
    .bizum-panel__phone-icon {
      display: grid;
      place-items: center;
      inline-size: 2.5rem;
      block-size: 2.5rem;
      border-radius: 50%;
      background: var(--color-surface-sunk);
      color: var(--color-gold);
      font-size: 1rem;
    }

    .bizum-panel__phone-icon :global(.icon) {
      inline-size: 1.375rem;
      block-size: 1.375rem;
    }

    /* the bin's 48 px target ends at the panel's edge */
    :global(.bizum-panel__forget) {
      margin-inline-end: calc(-1 * var(--space-2));
    }

    @media (prefers-reduced-motion: no-preference) {
      /* bizum-panel-in: «Bizum» picked, the panel drops out from under it and settles. */
      :global(.player[data-motion='full']) .bizum-panel {
        animation: bizum-panel-in 260ms var(--ease-bounce) backwards;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .bizum-panel {
        animation: bizum-panel-fade 160ms backwards;
      }
    }

    :global(.player[data-motion='reduced']) .bizum-panel {
      animation: bizum-panel-fade 160ms backwards;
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
