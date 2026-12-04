<script lang="ts">
  // The payment's trouble (UX.md § 3.5, § 4.5): Stripe.js that didn't load («No s'ha pogut carregar el pagament.»), or
  // why the last payment failed («La targeta no ha passat…»), as the DS's red box Notice inside «Com pagues?», in the
  // page's flow over the card form: never loose words over the sheet's fade (it used to sit in the footer, drawn
  // straight over the handover cards). It drops in (`notice-drop`) and is announced (`role="alert"`); the order button
  // under it says what to do («Torna-ho a provar · 7,50 €»).
  import Notice from '../../../../packages/ui/components/Notice.svelte';

  interface Props {
    /** logic/checkout.ts `payTroubleText`, or null: nothing shows. */
    text: string | null;
  }

  let { text }: Props = $props();
</script>

{#if text !== null}
  {#key text}
    <Notice layout="box" color="red" icon="warning" live="assertive" {text} data-anim="notice-drop" data-testid="pay-trouble" />
  {/key}
{/if}
