<script lang="ts">
  // «Qui ven i condicions» (4 Dec, the user: "we can simply put a info link button that moves that info to a separate
  // drawer … i dont know what is the best label and icon to use, decide yourself"): a TextLink with the `info-circle`
  // icon, under the Cistella's total and over an order's «Paga», opening LegalDrawer (who sells, the terms, privacy).
  import TextLink from '../../../../packages/ui/components/TextLink.svelte';
  import { O } from '../strings.ts';

  let { onopen }: { onopen: () => void } = $props();
</script>

<TextLink class="sale-info" label={O.saleInfo} icon="info-circle" color="gold" aria-haspopup="dialog" data-testid="sale-info" onclick={onopen} />
