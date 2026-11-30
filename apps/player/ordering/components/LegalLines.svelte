<script lang="ts">
  // The legal lines before paying (UX.md § 8; comandes's screens.md › Customer app › Before paying), on screen at the
  // moment of paying: who sells («Ven Associació … · Qui ven», the full identity in a Dialog), that there's no right of
  // withdrawal, and the privacy notice (comandes's page, in a new tab). The total with VAT is the pay area's first row.
  // Small type, the sheet's muted text; on a 360 px phone they take two lines.
  import Dialog from '../../../../packages/ui/components/Dialog.svelte';
  import Button from '../../../../packages/ui/components/Button.svelte';
  import TextLink from '../../../../packages/ui/components/TextLink.svelte';
  import type { PublicEvent } from '../../../../packages/comandes/index.ts';
  import { O } from '../strings.ts';

  interface Props {
    event: PublicEvent | null;
  }

  let { event }: Props = $props();

  const seller = $derived(event?.seller ?? null);
  let whoOpen = $state(false);
</script>

<div class="legal-lines">
  {#if seller !== null}
    <p class="legal-lines__line">
      <span>{O.seller(seller.name)}</span>
      <span aria-hidden="true">·</span>
      <TextLink label={O.whoSells} color="gold" aria-haspopup="dialog" onclick={() => (whoOpen = true)} />
    </p>
  {/if}
  <p class="legal-lines__line">
    <span>{O.noWithdrawalShort}</span>
    {#if seller?.privacyUrl !== undefined}
      <span aria-hidden="true">·</span>
      <TextLink label={O.privacy} color="gold" href={seller.privacyUrl} target="_blank" rel="noopener noreferrer" />
    {/if}
  </p>
</div>

{#if seller !== null}
  <Dialog title={O.whoSells} role="dialog" dismiss="any" bind:open={whoOpen}>
    <div class="legal-lines__who">
      <p>{O.sellerFull(seller.name, seller.taxId, seller.address)}</p>
      <p>{seller.email}</p>
      {#if seller.phone !== undefined}<p>{seller.phone}</p>{/if}
      <p>{event?.notices.noWithdrawal ?? O.noWithdrawal}</p>
    </div>
    {#snippet actions()}
      <Button label={O.ok} color="navy" size="m" sound="small" onclick={() => (whoOpen = false)} />
    {/snippet}
  </Dialog>
{/if}

<style>
  @layer app {
    .legal-lines {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-1);
      color: var(--color-text-muted);
      font-size: 0.8125rem;
      font-weight: 700;
      line-height: 1.35;
    }

    .legal-lines__line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      column-gap: 0.35em;
      margin: 0;
      text-wrap: pretty;
    }

    /* The links sit in the lines' small type: a 32 px target, its padding hanging past the line so the words line up. */
    .legal-lines__line :global(.text-link) {
      --text-link-size: 0.8125rem;
      min-height: 32px;
      margin-block: -6px;
      padding-inline: var(--space-1);
    }

    .legal-lines__who {
      display: grid;
      gap: var(--space-2);
      padding-inline: var(--space-4);

      & p {
        margin: 0;
        text-wrap: pretty;
        overflow-wrap: anywhere;
      }
    }
  }
</style>
