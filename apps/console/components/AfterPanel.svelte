<!-- After the night: what's left to say, thanks first (SayNow), and every round's winners (names and notes still editable). -->
<script lang="ts">
  import Panel from '../../../packages/ui/components/Panel.svelte';
  import { S } from '../strings.ts';
  import SayNow from './SayNow.svelte';
  import WinnersList from './WinnersList.svelte';
</script>

<Panel class="after-panel" title={S.after.title}>
  <SayNow />
  <WinnersList />
</Panel>
