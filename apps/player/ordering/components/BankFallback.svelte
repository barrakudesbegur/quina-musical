<script lang="ts">
  // «El banc no respon ara. Paga aquí mateix.» (P6; UX.md § 7.5; mockup e3): comandes said the bank can't take this
  // payment (`paymentProviderChanged`), so Stripe's ways are back in «Com pagues?», with this note over them. It comes
  // into view and takes the focus as it appears (the button tapped may be gone), so a screen reader reads it once.
  // Mounted only while `store.bankFallback` and Stripe is the way.
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import { motionAllowed } from '../../../../packages/ui/motion/allowed.ts';
  import { O } from '../strings.ts';

  function showUp(node: HTMLElement): void {
    node.scrollIntoView({ block: 'center', behavior: motionAllowed(node) ? 'smooth' : 'auto' });
    node.focus({ preventScroll: true });
  }
</script>

<div class="bank-fallback" tabindex="-1" {@attach showUp}>
  <Notice layout="note" color="orange" icon="warning" live="off" text={O.bankFallback} data-anim="notice-drop" data-testid="bank-fallback" />
</div>

<style>
  @layer app {
    .bank-fallback:focus:not(:focus-visible) {
      outline: none;
    }
  }
</style>
