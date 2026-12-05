<!--
  Ajustos › Notificacions (the user, 4 Dec 2026; apps/player/components/NoticesSettings.svelte): the song pushes' switch and,
  while the bar is on, the orders', in every state: off, on, turning on, failed, the orders' before this phone has
  ordered, an iPhone's Safari tab (the switches wait, with the way to install), notifications denied. Built from B1
  Switch, A8 TextLink and E4 Notice. Captions in English; the words are UI content.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import NoticesSettings from '../../player/components/NoticesSettings.svelte';
  import type { PushRow } from '../../player/logic/notices.ts';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();
  const noop = () => {};
  const row = (offer: PushRow['offer'], patch: Partial<PushRow> = {}): PushRow => ({ offer, on: false, busy: false, failed: false, ...patch });
  const orders = (offer: PushRow['offer'], patch: Partial<PushRow> = {}, ordered = true) => ({ ...row(offer, patch), canFollow: () => ordered });
  const CASES: { caption: string; songs: PushRow; orders: ReturnType<typeof orders> | null }[] = [
    { caption: 'off, the bar off: only the songs', songs: row('switch'), orders: null },
    { caption: 'songs on; the orders’ before this phone has ordered (disabled, says when)', songs: row('switch', { on: true }), orders: orders('switch', {}, false) },
    { caption: 'songs turning on (busy); orders on', songs: row('switch', { on: true, busy: true }), orders: orders('switch', { on: true }) },
    { caption: 'songs failed: «No s’ha pogut activar.»', songs: row('switch', { failed: true }), orders: orders('switch') },
    { caption: 'an iPhone’s Safari tab: the switches wait, install first', songs: row('install'), orders: orders('install') },
    { caption: 'notifications denied: where to change it', songs: row('blocked'), orders: orders('blocked') },
  ];
</script>

<section class="ds-gallery__section" aria-labelledby="notices-settings">
  <h2 id="notices-settings">Ajustos › Notificacions</h2>
  <p class="ds-prose">
    The phone’s pushes, never asked for: only these switches turn them on («Cançons dels teus cartrons»; «Comandes» while
    the bar is on). Each state below; the whole row is the switch (B1 `row`).
  </p>
  <div class="ds-gallery__grid ds-gallery__grid--notices">
    {#each CASES as c (c.caption)}
      {#snippet body()}<div class="ds-notices__column menu"><NoticesSettings songs={c.songs} orders={c.orders} onsongs={noop} onorders={noop} oninstall={noop} /></div>{/snippet}
      {@render cell(c.caption, body)}
    {/each}
  </div>
</section>

<style>
  @layer app {
    .ds-gallery__grid--notices {
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 23rem), 1fr));
    }

    .ds-notices__column {
      inline-size: min(100%, 358px);
      justify-self: center;
    }
  }
</style>
