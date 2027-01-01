<script lang="ts">
  // The player app's shell (D73, D87, D401): one home screen (the garland, the header, the status strips, the drum and
  // Historial | Cartrons), the two corner buttons («Info», and «Barra» while this Game orders from the bar) and the
  // drawers stacked over it all (logic/drawers.ts). A live order shows as the pill between the corners (in «+ Cartró»'s
  // place), on the home only: a drawer opening simply covers it, and closing finds it where it was (the user, 4 Dec: "i
  // want the drawer to cover (so it becomes hidden) the order pill. so the pill is in the same place when i open the
  // drawer and when i close it (exept if it expanded, or finished fo course)"). An order ready while a drawer covers the
  // home shows as that drawer's banner (UX.md § 5.2); one status region, there from the start, speaks the pill's
  // alerts. All state lives in PlayerApp; this only lays it out.
  import { provideDs } from '../../packages/ui/components/providers.ts';
  import { playerCovers } from './device/covers.ts';
  import type { PlayerApp } from './model.svelte.ts';
  import { bobOn, landingAccent } from './logic/beat.ts';
  import { depthOf, drawerOrigin } from './logic/drawers.ts';
  import { homeUi } from './logic/home-ui.svelte.ts';
  import AppHeader from './components/AppHeader.svelte';
  import AraHome from './components/AraHome.svelte';
  import BreakPage from './components/BreakPage.svelte';
  import EndPage from './components/EndPage.svelte';
  import ConfirmSheet from './components/ConfirmSheet.svelte';
  import ConnectionStrip from './components/ConnectionStrip.svelte';
  import CornerButtons from './components/CornerButtons.svelte';
  import Drawer from './components/Drawer.svelte';
  import DrawerFrame from './components/DrawerFrame.svelte';
  import Heat from './components/Heat.svelte';
  import HomeFloats from './components/HomeFloats.svelte';
  import InstallPrompt from './components/InstallPrompt.svelte';
  import InstallSteps from './components/InstallSteps.svelte';
  import LegacyNotice from './components/LegacyNotice.svelte';
  import MenuView from './components/MenuView.svelte';
  import NumberPad from './components/NumberPad.svelte';
  import RenameSheet from './components/RenameSheet.svelte';
  import InfoDrawer from './ordering/components/InfoDrawer.svelte';
  import OrderBanner from './ordering/components/OrderBanner.svelte';
  import OrderPill from './ordering/components/OrderPill.svelte';
  import { bannerView } from './ordering/logic/pill.ts';
  import SongNotice from './components/SongNotice.svelte';
  import StatusStrip from './components/StatusStrip.svelte';
  import Toast from './components/Toast.svelte';
  import YourSong from './components/YourSong.svelte';
  import { watchFramePace } from './device/frame-pace.ts';
  import { keepScreenOn } from './device/screen.ts';
  import { S } from './strings.ts';

  let { app }: { app: PlayerApp } = $props();
  // The generic components' covers (D4): production serves a JPEG XL of each, under names with their content's hash
  // (the page's covers index); the laptop's dev relay only the plain JPEGs (device/covers.ts).
  provideDs({ covers: playerCovers() });
  const named = (id: number) => app.data.cards.find((c) => c.id === id) ?? null;
  // The screen stays on only while a game is live (§8 Y4, logic/awake.ts); keepScreenOn asks again whenever the page
  // shows, and the browser drops the lock while it's hidden, so it never holds in the background.
  $effect(() => {
    if (app.awake) return keepScreenOn();
  });
  // The effect tears down pending frames and forgets partial measurements whenever the page leaves the foreground.
  $effect(() => {
    if (app.motionMode !== 'auto' || app.motionInUse.why !== 'default') return;
    if (app.booting || app.hidden || app.homeCovered || app.offline || app.scene === 'after') return;
    return watchFramePace(() => { app.motionSlowed = true; });
  });
  const closeTop = () => app.closeTop();
  const closeAll = () => app.closeAll();
  const ordering = $derived(app.ordering.store);
  const live = $derived(app.ordering.live);
  /** The drawers' banner: an order ready (or on its way) not opened since (UX.md § 5.2), once its moment played (§ 5.4). */
  const notice = $derived.by(() => {
    const ready = ordering?.readyNotice ?? null;
    return ready && !app.readyHeld.has(ready.id) ? ready : null;
  });
  const banner = $derived(notice ? bannerView(notice) : null);
  const openNotice = () => {
    if (notice) app.openBar({ kind: 'order', orderId: notice.id });
  };

  const pill = $derived(app.homePill);
</script>

{#snippet readyBanner()}
  {#if banner}<OrderBanner {banner} onopen={openNotice} />{/if}
{/snippet}

<!-- The live order pill on the home (its alert opens there); a drawer covers it. -->
{#snippet orderPill()}
  {#if pill}
    <OrderPill
      view={pill.view}
      news={pill.news}
      more={pill.more}
      sticky={pill.sticky}
      waiting={pill.waiting}
      ringing={pill.ringing}
      beams={pill.beams}
      covered={app.pillCovered}
      played={pill.played}
      gone={() => app.homePill === null}
      onopen={() => app.openBar({ kind: 'order', orderId: pill.view.orderId }, 'pill')}
      onmore={() => app.openBar({ kind: 'tab', tab: 'orders' }, 'pill')}
      onfold={() => app.pill.fold()}
    />
  {/if}
{/snippet}

<div
  class="player"
  data-density="phone"
  data-ground="night"
  data-scene={app.scene}
  data-state={app.screenState}
  data-booting={app.booting ? 'true' : undefined}
  data-drawers={app.drawers.length}
  data-motion={app.reducedMotion ? 'reduced' : 'full'}
  data-atmosphere={app.atmosphere ? undefined : 'off'}
  data-hidden={app.hidden ? 'true' : 'false'}
  data-your-song={app.yourSong ? 'on' : 'off'}
>
  <!-- The landed song is on one of the player's cards: gold behind everything until the next Spin (`your-song`). -->
  {#if app.yourSong}
    {#key app.yourSong.key}
      <YourSong song={app.yourSong} nowMs={app.cloudNow} motion={app.motion} layer={app.drawers.length} marks={app.marksBySong.get(app.yourSong.songId) ?? []} />
    {/key}
  {/if}
  <!-- Test hook: the latest landing, whatever drawer is open. -->
  <span hidden data-testid="now" data-song-id={app.latest?.songId ?? ''}></span>
  <Heat clockOffsetMs={app.cloudNow - app.localNow} value={app.heat} calm={app.heatCalm} off={app.offline} party={app.yourSong !== null} win={app.scene === 'celebration'} pulse={app.pulse.bulb} />
  <!-- The home scrolls in its own box under the garland, masked at the top and bottom so the content fades to
       see-through there (the night, the gold or the beams show behind, never a painted gradient: §8 Y1, Y2): the box
       carries the top fade, and the layer around it the bottom one, anchored to the screen's bottom edge as the corners
       are (home.css). On «your song» the home's ground is the gold (data-ground="gold"): the cards' glows take their
       gold-ground colours (tokens.css › the identity rules). -->
  <div class="player__fade" data-ground={app.yourSong ? 'gold' : undefined}>
  <div class="player__scroll" data-endless={app.home && app.scene === 'after' && app.atmosphere || undefined}>
  <AppHeader {app} />
  <div class="player__alerts">
    <StatusStrip {app} />
  </div>

  <main class="player__main">
    {#if app.legacy}
      <LegacyNotice
        older={app.legacy.kind === 'legacy' || app.legacy.older}
        onadd={() => {
          app.dismissLegacy();
          app.open({ kind: 'pad' });
        }}
        ondismiss={() => app.dismissLegacy()}
      />
    {/if}
    <!-- No state yet (a first open; a reload has this tab's last one): an empty sky until the feed's first snapshot,
         never the before-the-night screen by default; once the phone says «Sense connexió», its cards with no round
         (app.home, logic/status.ts homeShown). -->
    {#if app.home}
      <!-- In a Break, its page instead of the drum and Historial | Cartrons (Q38): no tabs in a Break. -->
      {#if app.breakPage}
        <BreakPage page={app.breakPage} reduced={!app.atmosphere} covered={app.drawers.length > 0} nowMs={app.cloudNow} sponsors={app.plan?.sponsors ?? []} onscan={() => app.open({ kind: 'pad', scan: true })} onwrite={() => app.open({ kind: 'pad' })}>
          {#snippet end()}
            {#key app.songNoticeIntro}
              {#if app.songNoticeIntro}<SongNotice {app} />{/if}
            {/key}
            <InstallPrompt install={app.install} hidden={app.installHidden} onhide={() => app.hideInstall()} />
          {/snippet}
        </BreakPage>
      {:else if app.scene === 'after'}
        <!-- After the night, only the sponsors (the user, 5 Dec): no drum, no Historial | Cartrons. -->
        <EndPage sponsors={app.plan?.sponsors ?? []} reduced={!app.atmosphere} covered={app.drawers.length > 0} />
      {:else}
        <AraHome {app} />
      {/if}
    {/if}
  </main>
  </div>
  </div>
  <!-- Over the masked home: «+ Cartró» and the hint to the card holding the song (AraHome drives them). -->
  {#if app.home}<HomeFloats {app} />{/if}

  <CornerButtons heat={app.heat ?? 0} pulse={app.atmosphere && app.beat && landingAccent(app.latest, app.cloudNow) && bobOn({ scene: app.scene, paused: app.paused, offline: app.offline }) ? app.pulse.bob : null} oninfo={() => app.open({ kind: 'info' })} onbar={() => app.openBar()} store={ordering} />
  <!-- The live order pill between the corners, on the home: a drawer covers it (UX.md § 5.2). -->
  {@render orderPill()}
  <!-- The pill's alerts, one sentence each (polite; never moves focus): in the markup from the start. -->
  <p class="visually-hidden" role="status" data-testid="order-news">{app.pill.news}</p>

  <!-- Offline, the screen greys under the strip: a veil's opacity (never a filter on phones), and it takes no taps. -->
  <div class="offline-veil" data-anim="offline" aria-hidden="true"></div>
  <ConnectionStrip banner={app.banner.banner} />

  <!-- The drawers, bottom first: each one knows its depth, whether one lies under it, and its corner. -->
  {#each app.drawers as drawer, i (`${i}:${drawer.kind}`)}
    <DrawerFrame depth={depthOf(app.drawers, i)} stacked={i > 0} origin={drawerOrigin(drawer, i > 0)} {closeAll} banner={banner ? readyBanner : undefined}>
      {#if drawer.kind === 'info'}
        <!-- Premis | Horari; the round selector names the round, also when Horari opens Premis on one (D244). -->
        <InfoDrawer {app} tab={drawer.tab} round={drawer.round} onclose={closeTop} />
      {:else if drawer.kind === 'bar'}
        {#if ordering && live}
          {@const BarDrawer = live.BarDrawer}
          <BarDrawer
            shell={app.ordering}
            store={ordering}
            host={app.orderingHost}
            onclose={closeTop}
            ontable={() => app.open({ kind: 'taula', context: 'delivery' })}
            onlegal={() => app.open({ kind: 'legal' })}
          />
        {/if}
      {:else if drawer.kind === 'legal'}
        {#if ordering && live}
          {@const LegalDrawer = live.LegalDrawer}
          <LegalDrawer store={ordering} onclose={closeTop} />
        {/if}
      {:else if drawer.kind === 'taula'}
        {#if ordering && live}
          {@const TablePicker = live.TablePicker}
          <TablePicker store={ordering} context={drawer.context} onclose={closeTop} />
        {/if}
      {:else if drawer.kind === 'ajustos'}
        <Drawer name="ajustos" title={S.settings} onclose={closeTop}>
          <MenuView {app} />
        </Drawer>
      {:else if drawer.kind === 'anyPassat'}
        <Drawer name="any-passat" title={S.legacyMenuTitle} onclose={closeTop}>
          <p class="drawer__note">{S.legacyMenuText}</p>
        </Drawer>
      {:else if drawer.kind === 'install'}
        <Drawer name="install" title={S.installTitle} onclose={closeTop}>
          <InstallSteps browser={app.install.browser} />
        </Drawer>
      {:else if drawer.kind === 'pad'}
        <NumberPad
          cards={app.data.cards}
          printed={app.catalog?.cards ?? null}
          scan={drawer.scan}
          onadd={(id, identity, name) => app.addCard(id, true, identity, name, true)}
          onsee={(id) => app.seeCard(id)}
          onclose={closeTop}
          ontyping={(typing) => app.setPadTyping(typing)}
        />
      {:else if drawer.kind === 'rename'}
        {@const card = named(drawer.cardId)}
        {#if card}
          <RenameSheet
            {card}
            others={app.data.cards.filter((c) => c.id !== card.id)}
            onsave={(to, name, identity) => app.editCard(card.id, to, name, identity)}
            onremove={() => app.removeCard(card.id)}
            onclose={closeTop}
          />
        {/if}
      {:else if drawer.kind === 'remove'}
        {@const card = named(drawer.cardId)}
        {@const cardId = drawer.cardId}
        <ConfirmSheet
          name="remove"
          title={S.removeTitle(cardId)}
          text={S.removeText(card?.name)}
          yes={S.removeYes}
          no={S.removeNo}
          onyes={() => app.removeCard(cardId)}
          onclose={closeTop}
        />
      {:else if drawer.kind === 'wipe'}
        <ConfirmSheet name="wipe" title={S.wipeTitle} text={S.wipeText} yes={S.wipeYes} no={S.wipeNo} onyes={() => app.wipeData()} onclose={closeTop} />
      {/if}
    </DrawerFrame>
  {/each}

  <Toast toast={app.toast} clear={app.drawers.length ? 0 : homeUi.topClear} />
</div>
