<script lang="ts">
  // Ajustos › Notificacions (the user, 4 Dec 2026): the song pushes' switch («Cançons dels teus cartrons», device/
  // song-push.svelte.ts) and, while this Game orders from the bar, the orders' («Comandes»: «Avisa'm», the same
  // OrderPush as the Order page's, ordering/push.svelte.ts). Nothing here asks by itself: the browser's prompt comes only
  // from a switch's tap ("dont prompt the user, simply leave it in settings"). On an iPhone's Safari tab the switches
  // wait, off and disabled, under one line saying the app must be installed first and a link to the install steps (C14);
  // with notifications denied, the line says where to change it. No section where the browser can't push at all.
  import Notice from '../../../packages/ui/components/Notice.svelte';
  import Switch from '../../../packages/ui/components/Switch.svelte';
  import TextLink from '../../../packages/ui/components/TextLink.svelte';
  import { noticesGate, type PushRow } from '../logic/notices.ts';
  import { S } from '../strings.ts';

  interface Props {
    songs: PushRow;
    /** The orders' switch while the bar is on, else null; `canFollow`: this phone has ordered (comandes knows it). */
    orders: (PushRow & { canFollow(): boolean }) | null;
    onsongs: (on: boolean) => void;
    onorders: (on: boolean) => void;
    /** Opens the install steps (the iPhone's drawer). */
    oninstall: () => void;
  }

  let { songs, orders, onsongs, onorders, oninstall }: Props = $props();
  const shownOrders = $derived(orders !== null && orders.offer !== 'none' ? orders : null);
  const gate = $derived(noticesGate(shownOrders ? [songs, shownOrders] : [songs]));
  const note = (row: PushRow, off: string): string => (row.failed ? S.noticesFailed : row.on ? S.noticesOn : off);
</script>

{#if songs.offer !== 'none' || shownOrders}
  <section class="menu__notices" aria-labelledby="menu-notices" data-testid="notices">
    <h3 class="menu__heading" id="menu-notices">{S.noticesTitle}</h3>
    <ul class="menu__settings">
      <li class="menu__row menu__row--switch">
        <Switch
          icon="music"
          label={S.noticesSongs}
          note={note(songs, S.noticesSongsNote)}
          checked={songs.on && gate === null}
          disabled={gate !== null || songs.busy}
          class="menu__switch"
          data-anim="switch-toggle"
          data-testid="notices-songs"
          onchange={onsongs}
        />
      </li>
      {#if shownOrders}
        {@const ready = shownOrders.canFollow()}
        <li class="menu__row menu__row--switch">
          <Switch
            icon="bell"
            label={S.noticesOrders}
            note={!ready && shownOrders.on ? S.noticesOrdersLater : note(shownOrders, S.noticesOrdersNote)}
            checked={shownOrders.on && gate === null}
            disabled={gate !== null || shownOrders.busy}
            class="menu__switch"
            data-anim="switch-toggle"
            data-testid="notices-orders"
            onchange={onorders}
          />
        </li>
      {/if}
    </ul>
    {#if gate === 'install'}
      <p class="menu__notices-gate">
        <span>{S.noticesInstall}</span>
        <TextLink label={S.noticesInstallLink} aria-haspopup="dialog" onclick={oninstall} />
      </p>
    {:else if gate === 'blocked'}
      <Notice layout="note" color="slate" icon="bell" text={S.noticesBlocked} live="off" />
    {/if}
  </section>
{/if}
