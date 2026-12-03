<script lang="ts">
  // «Instal·la l'app» on the home screen (D221; ANIMATIONS.md `install-offer`, `install-hide`): only while Chrome holds
  // an install prompt and the app isn't installed (Android and desktop Chrome; never an iPhone, where only Ajustos
  // offers it), and until the player hides it (Q22, the user: "maybe someone doesnt want to install, we should allow to
  // hide the button in the homescreen for him"). A tap opens Chrome's own install dialog. AraHome places it at the cards
  // list's end (CardsList's `end`; the Break page after the cards), the floating pill centred at its own width as the
  // floating «+ Cartró», fully rounded (the user: "floating buttons have to be fully rounded"); the floating ✕ beside it
  // hides it for good on this phone (PlayerData.installHidden). Ajustos keeps its row, which still installs.
  import { fade } from 'svelte/transition';
  import Button from '../../../packages/ui/components/Button.svelte';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import { PLAYER, PLAYER_ICONS } from '../actions.ts';
  import type { InstallState } from '../device/install.svelte.ts';
  import { homeOffersInstall } from '../logic/install.ts';
  import './install.css';

  let { install, hidden, onhide }: { install: InstallState; /** The player hid it on this phone. */ hidden: boolean; onhide: () => void } = $props();
</script>

{#if homeOffersInstall(install.offer, hidden)}
  <div class="install-prompt" data-anim="install-offer" out:fade={{ duration: 160 }}>
    <Button {...PLAYER.install} class="install-prompt__button" onclick={() => void install.prompt()} />
    <IconButton {...PLAYER_ICONS.installHide} class="install-prompt__hide" onclick={onhide} />
  </div>
{/if}
