<script lang="ts">
  // The Desgraciat round's small view (the user's pick of 18 Dec, option A, "with multiple nino assets, like we do on
  // the projector finale"; ANIMATIONS.md › The Desgraciat round › Player app): with 2+ cards playing the round, each is a
  // tile with the other rounds' header (CardTile: the mark, the name and «#123» or «#123» alone, S.tileLabel) and, in the map's place,
  // the card's own nino (StandNino: one of the finale's poses by the card's place, in the card's colour), hands in the
  // air and bobbing to the beat while it stands. A line on top counts the phone's cards still standing (role=status:
  // said once per landing). Two lists (logic/stand-order.ts): the standing ones in the player's order, then under
  // «Asseguts» the fallen, smaller, three to a row, the latest first.
  // A card falls where it stands (`card-fall`: the song's cover pops on with its ✗, the nino tips over and greys, the
  // card's colours sink), stays there PLAYER_CONFIG.stand.holdMs, and only then glides to its place among the fallen
  // (`card-sort`: FLIP by `translate`, the leaving card shrinking to its new size; the lists' `overflow-anchor` off so
  // the page never scrolls after a card that leaves). A view transition would freeze the page's taps and scroll for a
  // move nobody asked for, and Safari has no scoped ones. «Enrere» standing a card up again sends it back at once. The
  // keyboard focus stays on a card that changes list. Reduced motion: no bob, no hold, no glide (the cards re-sort at
  // once), the fallen look appears. A tap opens the whole card (`tile-open`), as in the other rounds.
  import { flushSync, tick, untrack } from 'svelte';
  import { motionAllowed } from '../../../packages/ui/motion/allowed.ts';
  import CardTile from '../../../packages/ui/components/CardTile.svelte';
  import Cover from '../../../packages/ui/components/Cover.svelte';
  import { songTitle } from '../../../packages/ui/data/catalog.ts';
  import { PLAYER_CONFIG } from '../config.ts';
  import { cardSide, morph, tileSide } from '../device/card-morph.ts';
  import type { PlayerApp } from '../model.svelte.ts';
  import { standUpPlace } from '../logic/desgraciat.ts';
  import { placement, sortBudget, standCount, standOrder, standPose, type SortMove } from '../logic/stand-order.ts';
  import type { CardView } from '../logic/view.ts';
  import { S } from '../strings.ts';
  import CardPopover from './CardPopover.svelte';
  import StandNino from './StandNino.svelte';
  import Swatch from './Swatch.svelte';
  import './tiles.css';
  import './stand.css';

  let { app }: { app: PlayerApp } = $props();
  const uid = $props.id();

  const cards = $derived(app.playingViews.map((v) => ({ cardId: v.saved.id, stand: v.stand })));
  const fallen = $derived(cards.filter((c) => c.stand?.fall).map((c) => c.cardId));
  const count = $derived(standCount(cards.length - fallen.length, cards.length));
  const line = $derived(S.standCount(count));
  /** Each card's nino, by its place among the playing cards (the player's order): kept all round. */
  const poses = $derived(new Map(cards.map((c, i) => [c.cardId, standPose(i)] as const)));
  const viewOf = $derived(new Map(app.playingViews.map((v) => [v.saved.id, v] as const)));

  // ---- which fallen cards are among the fallen: a fall holds in place first ---------------------------------------
  let placed = $state.raw<ReadonlySet<number>>(untrack(() => new Set(fallen)));
  /** When this page saw each card fall (the ones fallen as it opened are placed already). */
  const seenAt = new Map<number, number>();
  let wake = $state(0);
  $effect(() => {
    void wake;
    const ids = fallen;
    const nowMs = Date.now();
    const was = untrack(() => placed);
    for (const id of [...seenAt.keys()]) if (!ids.includes(id)) seenAt.delete(id);
    for (const id of ids) if (!seenAt.has(id) && !was.has(id)) seenAt.set(id, nowMs);
    const holdMs = app.reducedMotion ? 0 : PLAYER_CONFIG.stand.holdMs;
    const step = placement({ fallen: ids, placed: was, seenAtMs: seenAt, nowMs, holdMs });
    // Out of the effect: the move reads the old places, changes the lists at once, then glides (`move`).
    if (step.placed !== was) queueMicrotask(() => move(step.placed));
    if (step.wakeInMs === null) return;
    const t = setTimeout(() => wake++, step.wakeInMs + 1);
    return () => clearTimeout(t);
  });

  const order = $derived(standOrder(cards, placed));
  const views = (ids: readonly number[]) => ids.flatMap((id) => viewOf.get(id) ?? []);
  const up = $derived(views(order.up));
  const down = $derived(views(order.down));

  // ---- `card-sort`: every card glides from where it was to its new place ------------------------------------------
  let root: HTMLElement | undefined = $state();
  const items = (el: HTMLElement) => [...el.querySelectorAll<HTMLElement>('.stand__item')];
  const idOf = (el: Element) => Number((el as HTMLElement).dataset.cardId);

  /** The parts of a card that changes list and size on the way (the DOM makes it anew, so CSS can't transition it). */
  const PARTS = ['.card-tile__header', '.card-tile__label', '.card-tile__header > .swatch'] as const;
  interface Place {
    x: number;
    y: number;
    w: number;
    h: number;
    seated: boolean;
    rotate: string;
    translate: string;
    parts: ({ w: number; h: number; font: string } | null)[];
  }
  function placeOf(el: HTMLElement, box: DOMRect): Place {
    const r = el.getBoundingClientRect();
    const tile = el.firstElementChild as HTMLElement;
    const cs = getComputedStyle(tile);
    return {
      x: r.left - box.left,
      y: r.top - box.top,
      w: tile.offsetWidth,
      h: tile.offsetHeight,
      seated: el.dataset.state === 'seated',
      rotate: cs.rotate,
      translate: cs.translate,
      parts: PARTS.map((sel) => {
        const p = el.querySelector<HTMLElement>(sel);
        return p ? { w: p.offsetWidth, h: p.offsetHeight, font: getComputedStyle(p).fontSize } : null;
      }),
    };
  }
  const onScreen = (y: number, h: number, box: DOMRect) => box.top + y + h > 0 && box.top + y < innerHeight;

  /** Where every card is now (mid-glide included: a fall during a glide starts from there), and who has the focus. */
  interface Snapshot {
    places: Map<number, Place>;
    focused: { id: number; visible: boolean } | null;
  }
  function snapshot(el: HTMLElement): Snapshot {
    const box = el.getBoundingClientRect();
    const active = document.activeElement;
    return {
      places: new Map(items(el).map((item) => [idOf(item), placeOf(item, box)] as const)),
      focused: active instanceof HTMLElement && el.contains(active) ? { id: idOf(active.closest('.stand__item') ?? active), visible: active.matches(':focus-visible') } : null,
    };
  }

  /** A fall's hold is over (or «Enrere» stood a card up): the lists change at once, then everything glides there. */
  let moving = false;
  function move(next: ReadonlySet<number>): void {
    const el = root;
    if (!el) return void (placed = next);
    const before = snapshot(el);
    moving = true;
    try {
      flushSync(() => (placed = next));
    } finally {
      moving = false;
    }
    restoreFocus(el, before.focused);
    glide(el, before.places);
  }

  // Any other change of order (a landing undone, a card added or taken away): read the places before the DOM changes.
  const orderKey = $derived(`${order.up.join(',')}|${order.down.join(',')}`);
  $effect.pre(() => {
    void orderKey;
    const el = untrack(() => root);
    if (!el || moving) return;
    const before = snapshot(el);
    void tick().then(() => {
      restoreFocus(el, before.focused);
      glide(el, before.places);
    });
  });

  /** A card that changed list is a new element: the focus goes to it, as if it had moved. */
  function restoreFocus(el: HTMLElement, focused: { id: number; visible: boolean } | null): void {
    if (!focused || Number.isNaN(focused.id) || el.contains(document.activeElement)) return;
    const tile = el.querySelector<HTMLElement>(`.stand__item[data-card-id='${focused.id}'] .card-tile`);
    tile?.focus({ preventScroll: true, focusVisible: focused.visible } as FocusOptions);
  }

  function glide(el: HTMLElement, before: ReadonlyMap<number, Place>): void {
    const now = items(el);
    for (const item of now) for (const a of item.getAnimations({ subtree: true })) if (a.id === 'card-sort') a.cancel();
    if (app.reducedMotion || !motionAllowed(el)) return;
    // Read every place first, then animate.
    const box = el.getBoundingClientRect();
    const moves = now.flatMap((item) => {
      const from = before.get(idOf(item));
      if (!from) return [];
      const to = placeOf(item, box);
      const leaving = from.seated !== to.seated;
      if (!leaving && Math.abs(from.x - to.x) < 1 && Math.abs(from.y - to.y) < 1) return [];
      return [{ item, from, to, leaving }];
    });
    const sort: SortMove[] = moves.map((m) => ({ cardId: idOf(m.item), leaving: m.leaving, seen: onScreen(m.from.y, m.from.h, box) || onScreen(m.to.y, m.to.h, box) }));
    const glides = sortBudget(sort, PLAYER_CONFIG.maxAnimated);
    const { glideMs, leavingStaggerMs, leadMs, rippleMs } = PLAYER_CONFIG.stand;
    const easing = getComputedStyle(el).getPropertyValue('--ease-card-sort').trim() || 'ease-out';
    let lead = 0;
    let ripple = 0;
    for (const { item, from, to, leaving } of moves) {
      if (!glides.has(idOf(item))) continue;
      const opts: KeyframeAnimationOptions = { id: 'card-sort', duration: glideMs, easing, fill: 'backwards', delay: leaving ? leavingStaggerMs * lead++ : leadMs + rippleMs * ripple++ };
      const shift = item.animate([{ translate: `${from.x - to.x}px ${from.y - to.y}px` }, { translate: '0 0' }], opts);
      if (!leaving) continue;
      item.style.zIndex = '3';
      shift.onfinish = shift.oncancel = () => (item.style.zIndex = '');
      (item.firstElementChild as HTMLElement).animate(
        [
          { width: `${from.w}px`, height: `${from.h}px`, rotate: from.rotate, translate: from.translate },
          { width: `${to.w}px`, height: `${to.h}px`, rotate: to.rotate, translate: to.translate },
        ],
        opts,
      );
      PARTS.forEach((sel, i) => {
        const a = from.parts[i];
        const b = to.parts[i];
        const p = item.querySelector<HTMLElement>(sel);
        if (!a || !b || !p) return;
        if (sel === '.card-tile__label') p.animate([{ fontSize: a.font }, { fontSize: b.font }], opts);
        else if (sel === '.card-tile__header') p.animate([{ height: `${a.h}px` }, { height: `${b.h}px` }], opts);
        else p.animate([{ width: `${a.w}px`, height: `${a.h}px` }, { width: `${b.w}px`, height: `${b.h}px` }], opts);
      });
    }
  }

  // ---- a tap opens the whole card (`tile-open`), as in the other rounds ---------------------------------------------
  let opened = $state<number | null>(null);
  const tileEl = (id: number) => root?.querySelector<HTMLElement>(`.stand__item[data-card-id='${id}'] .card-tile`) ?? null;
  const morphs = $derived(!app.reducedMotion);
  function open(id: number): void {
    const tile = tileEl(id);
    if (!tile || !morphs || !motionAllowed(tile)) return void (opened = id);
    void morph(
      tileSide(tile),
      () => flushSync(() => (opened = id)),
      () => {
        const card = document.querySelector<HTMLElement>('.card-pop__card');
        return card ? cardSide(card) : null;
      },
    );
  }
</script>

{#snippet cross()}
  <span class="stand-cross" aria-hidden="true"><svg class="cross" viewBox="0 0 24 24" focusable="false"><path class="cross__edge" d="M6 6l12 12M18 6L6 18" /><path class="cross__mark" d="M6 6l12 12M18 6L6 18" /></svg></span>
{/snippet}

{#snippet tile(v: CardView, i: number, seated: boolean)}
  {@const id = v.saved.id}
  {@const fall = v.stand?.fall ?? null}
  {@const state = fall ? (seated ? 'seated' : 'falling') : 'standing'}
  {@const falls = state === 'falling' ? (app.falls.get(id) ?? null) : null}
  {@const rising = state === 'standing' ? standUpPlace(i, app.standUp) : null}
  <li
    class="cards__item stand__item"
    data-card-id={id}
    data-state={state}
    data-highlight={app.highlightCard === id ? 'true' : undefined}
    style:--fall-delay="{(falls ?? 0) * PLAYER_CONFIG.fallStaggerMs}ms"
    style:--stand-delay="{(rising ?? 0) * PLAYER_CONFIG.standUpStaggerMs}ms"
  >
    <CardTile
      identity={v.saved.color}
      {...S.tileLabel(v.saved)}
      small={seated}
      sunk={fall !== null}
      glow={app.highlightCard === id ? 'gold' : seated ? null : 'green'}
      aria-label={S.standTile(S.tileName(v.saved), fall ? S.sankBy(songTitle(app.catalog, fall.songId)) : null)}
      aria-haspopup="dialog"
      data-anim={falls !== null ? 'card-fall' : rising !== null ? 'stand-up' : undefined}
      onclick={() => open(id)}
    >
      {#snippet mark()}<Swatch color={v.saved.color} />{/snippet}
      {#snippet body()}
        <span class="stand-scene">
          {#if !seated}<span class="stand-scene__ground"></span>{/if}
          <span class="stand-scene__nino" data-bob={fall ? undefined : ''}><StandNino pose={poses.get(id) ?? standPose(0)} /></span>
          {#if fall}<span class="stand-cover"><Cover songId={fall.songId} eager />{@render cross()}</span>{/if}
        </span>
      {/snippet}
    </CardTile>
  </li>
{/snippet}

<div class="stand" bind:this={root}>
  <h3 class="stand__count" id="{uid}-count" data-left={count.kind}>
    <span role="status">{line.before} {#key line.figure}<strong class="stand__figure">{line.figure}</strong>{/key} {line.after}</span>
  </h3>
  {#if up.length}
    <ul class="stand__list" data-list="standing" aria-labelledby="{uid}-count">
      {#each up as v (v.saved.id)}{@render tile(v, order.up.indexOf(v.saved.id), false)}{/each}
    </ul>
  {/if}
  {#if down.length}
    <h3 class="cards__subheading stand__fallen-title" id="{uid}-fallen">{S.fallenTitle}</h3>
    <ul class="stand__list" data-list="fallen" aria-labelledby="{uid}-fallen">
      {#each down as v (v.saved.id)}{@render tile(v, -1, true)}{/each}
    </ul>
  {/if}
</div>

{#if opened !== null}
  {#key opened}
    <CardPopover {app} cardId={opened} origin={tileEl(opened)} {morphs} onclosed={() => (opened = null)} />
  {/key}
{/if}
