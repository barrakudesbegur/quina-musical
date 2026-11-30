<script lang="ts">
  // One order (agent H): UX.md § 4.7 (the number, the status, «Avisa'm», the lines, cancelling). Empty until H
  // fills it.
  import type { OrderScreenProps } from './types.ts';

  let { store: _store, nav: _nav, host: _host, footer: _footer, orderId: _orderId }: OrderScreenProps = $props();
</script>
