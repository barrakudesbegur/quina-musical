<script lang="ts">
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import Switch from '../../../packages/ui/components/Switch.svelte';
  import SpotifyVolume from './SpotifyVolume.svelte';
  import Chip from '../../../packages/ui/components/Chip.svelte';
  import Notice from '../../../packages/ui/components/Notice.svelte';
  import '../../../packages/ui/components/qr-block.css';
  import { getConsole } from '../context.ts';
  import Icon from './Icon.svelte';
  const player = getConsole().spotify;
  const status = $derived(player.view);
  const local = $derived(status?.phase === 'local' && !player.switching);
  const shared = $derived(status?.jam ?? '');
  let code = $state('');
  let showInvite = $state(false);
  let copied = $state(false);
  const phases = { live: 'En directe', paused: 'En pausa', starting: 'Preparant…', local: 'A punt', throw: 'Interromput' };
  const problem = $derived(player.error || status?.problem);
  $effect(() => {
    const url = shared;
    code = '';
    copied = false;
    showInvite = false;
    let active = true;
    if (url) void import('qrcode').then(({ default: qr }) => qr.toDataURL(url, { margin: 2, width: 440 }))
      .then(data => { if (active) code = data; }).catch(() => {});
    return () => { active = false; };
  });
  async function copy() {
    try { await navigator.clipboard.writeText(shared); copied = true; }
    catch { player.error = 'No es pot copiar l’enllaç. Comparteix el QR.'; }
    setTimeout(() => copied = false, 2000);
  }
</script>

{#if status}
  <section class="menu-group sp-menu" aria-label="Spotify">
    <h3 class="menu-group__title">
      <Icon name="music" />Spotify
      {#if status.ready}
        <Chip size="s" label={status.testing ? 'Prova de so' : player.switching ? phases.starting : phases[status.phase]} color={status.phase === 'live' ? 'green' : 'grey'} />
      {/if}
    </h3>
    {#if problem}<Notice layout="note" color="orange" text={problem} live="assertive" />{/if}
    {#if !status.ready && !problem}
      <Notice layout="note" text="Prepara el so a Quina Musical → So al Mac." />
    {/if}
    {#if status.connected}
      <div class="menu-group__row sp-actions">
        <MiniButton icon="music" label="Veure la cua" onclick={() => player.queueOpen = true} />
        {#if shared}
          <MiniButton icon="qr-code" label={showInvite ? 'Amaga el QR de la Jam' : 'Mostra el QR de la Jam'} pressed={showInvite} onclick={() => showInvite = !showInvite} />
        {/if}
      </div>
      {#if shared && showInvite}
        <div class="lan-qr">
          {#if code}<div class="qr-block"><img class="qr__code" src={code} alt="QR per entrar a la Jam" /></div>{/if}
          <p class="note">Jam de Spotify · Només per a l’equip</p>
          {#if navigator.clipboard}<MiniButton icon="share" label={copied ? 'Enllaç copiat' : 'Copia l’enllaç de la Jam'} onclick={copy} />{/if}
        </div>
      {/if}
      <SpotifyVolume />
      <Switch label="Música de fons en pausar Spotify" note="Sona la llista de Pausa fins que reprenguis Spotify." checked={status.background} onchange={(on) => player.request('background', on)} />
      <SpotifyVolume level="backgroundVolume" />
      {#if status.eligible && status.ready}
        <MiniButton color={local ? 'green' : 'grey'} label={local ? 'Fes sonar Spotify' : player.switching ? 'Cancel·la el canvi' : 'Torna a la música local'} onclick={() => player.request(local ? 'play' : 'local')} />
      {/if}
    {/if}
  </section>
{/if}

<style>
  @layer app {
    .sp-actions { flex-wrap: wrap; }
    .sp-menu .qr-block { --qr-block-size: min(52vw, 14rem); --qr-block-pad: var(--space-2); --qr-block-border: var(--line-width); --qr-block-drop: 3px; }
  }
</style>
