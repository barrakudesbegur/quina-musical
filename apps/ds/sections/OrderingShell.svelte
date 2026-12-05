<!--
  The gallery's «Comandes · el marc» section: what the player's ordering shell adds (apps/player/ordering): the
  corners' presets («Info», «Barra») with the bar corner's cart badge (ordering/logic/corner.ts over actions.ts's
  ORDER_BADGE) and the live order pill between them in every moment, compact and as its alert (OrderPill over
  logic/pill.ts's PillView; UX.md § 5.2) with each event's effect (PILL_EFFECT), the drawers' order banner (OrderBanner), ordering's button presets (ORDER),
  and C5 PageStack live in a sheet: a push
  (`bar-push`), a pop (`bar-pop`) and a replace (`order-sent`), with the title crossfading and each page's scroll kept.
  Captions are English with GLOSSARY.md's terms; the specimens' words are UI content, so Catalan.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import Button from '../../../packages/ui/components/Button.svelte';
  import CornerButton from '../../../packages/ui/components/CornerButton.svelte';
  import PageStack from '../../../packages/ui/components/PageStack.svelte';
  import Sheet from '../../../packages/ui/components/Sheet.svelte';
  import TextLink from '../../../packages/ui/components/TextLink.svelte';
  import { PLAYER_CORNERS } from '../../player/actions.ts';
  import type { Illustration } from '../../../packages/comandes/index.ts';
  import { ORDER } from '../../player/ordering/actions.ts';
  import OrderBanner from '../../player/ordering/components/OrderBanner.svelte';
  import OrderPill from '../../player/ordering/components/OrderPill.svelte';
  import { barBadgeLook, barCornerLabel, type BarBadge } from '../../player/ordering/logic/corner.ts';
  import { PILL_EVENTS, type PillEvent } from '../../player/ordering/logic/pill-alerts.ts';
  import { PILL_LOOK, type BannerView, type PillMoment, type PillNews, type PillView } from '../../player/ordering/logic/pill.ts';
  import type { PlayedEvent } from '../../player/ordering/pill.svelte.ts';
  import { O } from '../../player/ordering/strings.ts';
  import cervesa from '../stickers/product-cervesa.svg';
  import patates from '../stickers/product-patates-xips.svg';
  import cartro from '../stickers/product-cartro-normal.svg';

  let { cell }: { cell: Snippet<[string, Snippet]> } = $props();

  // ---- the bar corner's badge: only the cart's count (the pill owns the orders) -------------------------------------
  const STATES: { name: string; badge: BarBadge }[] = [
    { name: 'nothing', badge: { kind: 'none' } },
    { name: 'the cart: 3', badge: { kind: 'cart', count: 3 } },
  ];
  let stateAt = $state(1);
  const shown = $derived(STATES[stateAt]?.badge ?? { kind: 'none' });

  // ---- the live order pill in every moment, as logic/pill.ts draws it ------------------------------------------------
  const art = (url: string): Illustration => ({ url, mediaType: 'image/svg+xml' });
  const pill = (moment: PillMoment, extra: Partial<PillView> = {}): PillView => ({
    orderId: moment,
    moment,
    part: false,
    number: '23',
    numberIcon: null,
    color: PILL_LOOK[moment].color,
    pattern: PILL_LOOK[moment].pattern,
    word: PILL_LOOK[moment].word,
    sticker: art(cervesa),
    stickerKey: 'a',
    mark: null,
    label: moment,
    ...extra,
  });
  /**
   * Each moment's alert: `sticky` for the ones that ask for the player (they stay until looked at, ringing), `beams` for
   * a pickup waiting at the bar.
   */
  const PILLS: { name: string; view: PillView; news: PillNews | null; sticky?: boolean; beams?: boolean }[] = [
    { name: 'awaiting payment: the bank card in the number’s place', view: pill('toPay', { number: '', numberIcon: 'card-pay' }), news: null },
    { name: 'being made', view: pill('making', { sticker: art(patates), stickerKey: 'b' }), news: null },
    { name: 'being made, «123»', view: pill('making', { number: '123' }), news: null },
    { name: 'part ready, pickup', view: pill('readyPickup', { part: true }), news: { headline: 'Llest: Birra', sub: 'Passa a la barra i digues el 23' }, sticky: true, beams: true },
    { name: 'ready, delivery', view: pill('readyDelivery'), news: { headline: 'Llest: Birra', sub: 'T’ho portaran' } },
    { name: 'part on its way', view: pill('onItsWay', { part: true }), news: { headline: 'De camí: Birra', sub: 'Arriba a la taula B3 · Patates, després' } },
    { name: 'handed over', view: pill('handedOver', { mark: 'check', sticker: art(cartro), stickerKey: 'c' }), news: null },
    { name: 'cancelled', view: pill('cancelled', { mark: 'close' }), news: { headline: 'Comanda 23 cancel·lada', sub: 'La barra diu: s’ha acabat la birra' }, sticky: true },
    { name: 'expired', view: pill('cancelled', { mark: 'close', number: '', word: O.pillWordExpired }), news: { headline: 'Comanda caducada', sub: 'No s’ha pagat a temps' } },
  ];
  let pillAt = $state(3);
  /** The phone's width the frame stands for (its column), and the order's number tried in the pill (null: the moment's own). */
  const WIDTHS = [360, 390] as const;
  let phoneWidth = $state<(typeof WIDTHS)[number]>(360);
  const NUMBERS = ['1', '23', '412'] as const;
  let numberShown = $state<(typeof NUMBERS)[number] | null>(null);
  let alertOn = $state(false);
  let more = $state(0);
  let waiting = $state(0);
  /** The last event played on the specimen (its effect: confetti, a pop or a shake, a shine). */
  let played = $state.raw<PlayedEvent | null>(null);
  const play = (event: PillEvent): void => {
    played = { key: (played?.key ?? 0) + 1, orderId: pillShown.view.orderId, event };
  };
  const pillPicked = $derived(PILLS[pillAt] ?? PILLS[0]);
  const pillShown = $derived(pillPicked && numberShown !== null ? { ...pillPicked, view: { ...pillPicked.view, number: numberShown, numberIcon: null } } : pillPicked);

  // ---- the drawers' order banner in each state it shows (logic/pill.ts bannerView's words) ----------------------------
  const banner = (number: string, text: string, sub: string): BannerView => ({ number, color: 'green', text, sub, link: O.bannerSee(Number(number)) });
  const BANNERS: { name: string; banner: BannerView }[] = [
    { name: 'a pickup ready: what to do, big', banner: banner('23', O.pillSayNumber(23), 'Llest: Estrelles i Patates Ruedas') },
    { name: 'a part of a pickup ready', banner: banner('7', O.pillSayNumber(7), 'Llest: Estrelles') },
    { name: 'a delivery ready', banner: banner('23', O.pillBrought, 'Llest: Estrelles') },
    { name: 'on its way', banner: banner('23', O.pillArrivesTable('B3'), 'De camí: Vi blanc i Bikini de pernil i formatge') },
    { name: 'a pickup a member brings after it waited (D497): long words', banner: banner('123', O.missedTable('B3'), 'De camí: Birra i Bikini') },
  ];

  // ---- PageStack ---------------------------------------------------------------------------------------------------
  interface DemoPage {
    readonly key: string;
    readonly title: string;
    readonly rows: number;
  }
  const ROOT: DemoPage = { key: 'root', title: O.cornerBar, rows: 18 };
  const PRODUCT: DemoPage = { key: 'product', title: 'Combinat', rows: 10 };
  const CART: DemoPage = { key: 'cart', title: O.cart, rows: 14 };
  const ORDER_PAGE: DemoPage = { key: 'order', title: O.orderTitle(23), rows: 8 };
  let sheetOpen = $state(false);
  let stack: readonly DemoPage[] = $state.raw([ROOT]);
  const top = $derived(stack.at(-1) ?? ROOT);
  const back = (): void => {
    stack = stack.slice(0, -1);
  };
</script>

<section class="ds-gallery__section" aria-labelledby="ordering-shell">
  <h2 id="ordering-shell">Comandes · the frame: the corners, the presets, PageStack</h2>

  <h3>The corners: «Info» and «Barra» (PLAYER_CORNERS) with the cart's badge (ORDER_BADGE), and the live order pill</h3>
  <div class="ds-ordering-shell__corner-demo">
    <div class="ds-ordering-shell__corners" style:--player-column="{phoneWidth}px" style:max-width="{phoneWidth}px" data-testid="ds-pill-frame">
      <CornerButton {...PLAYER_CORNERS.info} />
      <CornerButton {...PLAYER_CORNERS.bar} badge={barBadgeLook(shown)} aria-label={barCornerLabel(shown)} />
      {#if pillShown}
        <OrderPill
          view={pillShown.view}
          news={alertOn ? pillShown.news : null}
          {more}
          sticky={pillShown.sticky === true}
          waiting={pillShown.sticky === true ? waiting : 0}
          ringing={pillShown.sticky === true}
          beams={pillShown.beams === true}
          played={played?.orderId === pillShown.view.orderId ? played : null}
          gone={() => false}
          onopen={() => (alertOn = false)}
          onmore={() => (more = 0)}
          onfold={() => (alertOn = false)}
        />
      {/if}
    </div>
    <div class="ds-ordering-shell__buttons">
      {#each STATES as s, i (s.name)}<Button color={i === stateAt ? 'gold' : 'grey'} size="xs" label={s.name} onclick={() => (stateAt = i)} />{/each}
    </div>
    <div class="ds-ordering-shell__buttons">
      {#each PILLS as p, i (p.name)}<Button color={i === pillAt ? 'gold' : 'grey'} size="xs" label={p.name} onclick={() => ((pillAt = i), (alertOn = false))} />{/each}
      <Button color="green" size="xs" label={pillShown?.sticky ? 'the alert (stays until looked at)' : 'the alert (3 s in the app)'} disabled={pillShown?.news === null} onclick={() => (alertOn = !alertOn)} />
      <Button color="navy" size="xs" label="+1" onclick={() => (more = more === 0 ? 1 : 0)} />
      <Button color="navy" size="xs" label="+1 alert waiting" onclick={() => (waiting = waiting === 0 ? 1 : 0)} />
    </div>
    <div class="ds-ordering-shell__buttons">
      {#each WIDTHS as w (w)}<Button color={w === phoneWidth ? 'gold' : 'grey'} size="xs" label={`${String(w)} px`} onclick={() => (phoneWidth = w)} />{/each}
      <Button color={numberShown === null ? 'gold' : 'grey'} size="xs" label="the moment's number" onclick={() => (numberShown = null)} />
      {#each NUMBERS as n (n)}<Button color={n === numberShown ? 'gold' : 'grey'} size="xs" label={`«${n}»`} onclick={() => (numberShown = n)} />{/each}
    </div>
    <div class="ds-ordering-shell__buttons">
      {#each PILL_EVENTS as event (event)}<Button color="grey" size="xs" label={`▶ ${event}`} onclick={() => play(event)} />{/each}
    </div>
    <p class="ds-gallery__note">
      The corner's name: «{barCornerLabel(shown)}». The pill sits in «+ Cartró»'s slot and takes its place while an order
      is live, on the home only (a drawer covers it, and closing finds it where it was): the line's sticker on its paper disc, the status word in the middle (it steps
      down from 15 to 11 px to fit: this box is a 360 or 390 px phone's bottom with the home's 14rem corners; where it can't, a ✓ or ✕
      disc stays and the word goes, else the sticker steps out for it: logic/pill-fit.ts, the same fit whatever moment came before), the number in Londrina, on a solid fill in the moment's
      colour (orange to pay and while made, green once ready, slate when cancelled) that pans R3's stripes while the bar
      works on it (being made, ready to bring, on its way), as wide and tall as the room between the corner discs (58 px
      tall; 128 px wide at 360, 158 at 390). An order's event opens the alert: the same shape grows above the corners
      (order-pill-grow, 380 ms on a gentle spring; the words fade in halfway). A pickup ready and the bar's cancel ask
      for the player: the alert stays until they look, its disc's halo pulsing while the sound repeats
      (order-pill-ringing), with «+1» on the sticker when more wait; a pickup waiting at the bar turns the gold light
      beams behind it and puffs confetti every 4 s (order-pill-beams). The rest is news: it folds back after 3 s
      (order-pill-fold, 260 ms). ▶ plays an event's effect (order-pill-beat: confetti, a pop or a shake, a shine).
    </p>
  </div>

  <h3>The drawers' order banner: information, not a button</h3>
  <p class="ds-prose">
    An order ready or on its way while a drawer covers the home: E4 Notice, a subtle green box with one even outline (5
    Dec, the user: its leading edge in another colour «looks as if it was a unstyled html button»). The order’s number
    on its disc first, the one thing to do or to expect big, what it’s about quieter under it, and «Veure ›» as its only
    action. The banner takes no taps itself.
  </p>
  <div class="ds-gallery__grid ds-gallery__grid--wide">
    {#each BANNERS as b (b.name)}
      {#snippet bn()}<div class="ds-ordering-shell__banner"><OrderBanner banner={b.banner} onopen={() => undefined} /></div>{/snippet}
      {@render cell(b.name, bn)}
    {/each}
  </div>

  <h3>Ordering's button presets (ORDER)</h3>
  <div class="ds-gallery__grid">
    {#snippet b1()}<Button {...ORDER.add} label={O.add('8,00 €')} />{/snippet}
    {@render cell('ORDER.add: «+», «Afegeix · 8,00 €»', b1)}
    {#snippet b3()}<Button {...ORDER.pay} label={O.orderPay('7,50 €')} />{/snippet}
    {@render cell('ORDER.pay: «Demana i paga 7,50 €»', b3)}
    {#snippet b4()}<Button {...ORDER.pay} label={O.paying} busy />{/snippet}
    {@render cell('ORDER.pay, busy: «Pagant»', b4)}
    {#snippet b5()}<Button {...ORDER.orderLater} label={O.orderLater('2,50 €')} />{/snippet}
    {@render cell('ORDER.orderLater: «Demana · 2,50 €», «Pagues en rebre-ho»', b5)}
    {#snippet b6()}<Button {...ORDER.reorder} />{/snippet}
    {@render cell('ORDER.reorder: «Repeteix»', b6)}
    {#snippet b7()}<Button {...ORDER.reorderAgain} />{/snippet}
    {@render cell('ORDER.reorderAgain: «Torna a demanar»', b7)}
    {#snippet b9()}<Button {...ORDER.cancelYes} />{/snippet}
    {@render cell('ORDER.cancelYes: the cancel Dialog’s «Sí, cancel·la-la»', b9)}
    {#snippet b10()}<Button {...ORDER.cancelNo} />{/snippet}
    {@render cell('ORDER.cancelNo: «No, la vull», the safe one, focused', b10)}
    {#snippet b11()}<TextLink label={O.addTheCard} aria-haspopup="dialog" />{/snippet}
    {@render cell('«Afegeix el cartró» after a card’s handover (Q8): a TextLink on the card’s line, no sub (the user, 3 Dec: "make it a link button")', b11)}
    {#snippet b12()}<Button {...ORDER.seeMenu} />{/snippet}
    {@render cell('ORDER.seeMenu: an empty Comandes', b12)}
    {#snippet b13()}<Button {...ORDER.retry} />{/snippet}
    {@render cell('ORDER.retry: «Torna-ho a provar» on a list that didn’t load', b13)}
  </div>

  <h3>C5 · PageStack: pages inside one sheet</h3>
  <div class="ds-gallery__grid">
    {#snippet ps()}<Button color="navy" size="s" label="Obre la barra" onclick={() => ((stack = [ROOT]), (sheetOpen = true))} />{/snippet}
    {@render cell('a push slides the new page in from the right over the old one (28 % left, under an ink veil); ‹, Esc or the back gesture pop it; a replace lifts the old page away as the new one rises (order-sent); each page keeps its scroll', ps)}
  </div>
  {#if sheetOpen}
    <Sheet title={top.title} closeLabel={O.cornerBar} backLabel="Enrere" onback={stack.length > 1 ? back : undefined} onclose={() => (sheetOpen = false)}>
      <PageStack pages={stack}>
        {#snippet page(item)}
          <div class="ds-ordering-shell__actions">
            {#if item.key === 'root'}
              <Button color="navy" size="s" label="Producte ›" onclick={() => (stack = [...stack, PRODUCT])} />
              <Button color="orange" size="s" label="Cistella ›" onclick={() => (stack = [...stack, CART])} />
            {:else if item.key === 'product'}
              <Button color="orange" size="s" label="Afegeix (torna)" onclick={back} />
            {:else if item.key === 'cart'}
              <Button color="green" size="s" label="Demana (replace)" onclick={() => (stack = [ROOT, ORDER_PAGE])} />
            {/if}
          </div>
          {#each Array.from({ length: item.rows }, (_, i) => i) as row (row)}<p class="ds-ordering-shell__row">{item.title} · {row + 1}</p>{/each}
        {/snippet}
      </PageStack>
    </Sheet>
  {/if}
</section>

<style>
  @layer app {
  /* The banner as the drawer holds it: a phone's column, on the sheet's colour. */
  .ds-ordering-shell__banner {
    inline-size: min(100%, 358px);
    padding: var(--space-3) var(--space-4);
    border-radius: var(--radius-lg);
    background: var(--sheet-bg, var(--color-bg));
  }

  .ds-ordering-shell__corner-demo {
    display: grid;
    gap: var(--space-3);
  }

  /* A phone's bottom (360 or 390 px: its column), with the home's 14rem corners: the fixed corners and pill are placed
     in it (contain: layout), the pill's alert as wide as this column. */
  .ds-ordering-shell__corners {
    --player-corner: 14rem;
    position: relative;
    contain: layout paint;
    height: 13rem;
    border: var(--line-width-thin, 2px) dashed var(--color-text-muted);
    border-radius: var(--radius-md);
    background: var(--color-bg);
  }

  .ds-ordering-shell__buttons,
  .ds-ordering-shell__actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }

  .ds-ordering-shell__row {
    margin: 0;
    padding: var(--space-3);
    border-radius: var(--radius-md);
    background: rgb(255 255 255 / 0.06);
  }
  }
</style>
