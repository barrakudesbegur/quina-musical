<script lang="ts">
  // Ara, the home (D73, D218; boards Mobil-B-J2 ①②): the drum on top (or what the scene shows there, or the pause's
  // nino), the Historial | Cartrons switch, and the two views side by side, with the floating «+ Cartró» on Cartrons.
  // Always there, under the drawers. The motion (ANIMATIONS.md; the user's phone test, 27 Nov):
  // - `home-swipe`: a sideways swipe on the switch or the views changes the view, following the finger (the switch's
  //   indicator too); a tap on the switch slides the same way. The page's vertical scroll is the browser's, and a
  //   gesture is one or the other (the first 8 px decide). Each view keeps its own scroll position for the visit:
  //   while a swipe runs the home holds still, the coming view is drawn at its own scroll, and the header, the drum and
  //   the switch go from the leaving view's place and look to the coming one's (logic/home-swipe.ts), so the swipe
  //   ends on the coming view's own layout and the scroll box is set to its scroll in the same frame.
  // - `drum-collapse`: scrolling Historial collapses the drum into the strip Cartrons shows, stuck under the garland
  //   (home.css drives `--reel-collapse` from the scroll, `animation-timeline: scroll(nearest)`); the switch scrolls on.
  // - `landing`: when the drum's words change height, the views slide from their old place to the new one (no jump).
  // - `drum-pick` and `card-hint`: a tap on the drum scrolls to the first card holding the song; on Cartrons, when no
  //   such card shows, a hint points to it (HomeFloats draws it, over the masked scroll box, from `homeUi`).
  // - `check`: the Check's ribbon hangs under the drum's box (CheckStrip), riding with the collapse and stuck under the
  //   strip; the content and the fade line make room for it (`--ara-check-room`).
  // - Reduced motion and Data Saver: nothing follows the finger; the view changes by a crossfade (a view transition).
  // - `mark-bob`: the cards' marks (`data-bob`) bob on the beat of the song heard now. The home sets the swing as CSS
  //   (`data-beat`, `--beat-period`, `--beat-delay`) from the phone's pulse (`app.pulse`, device/pulse.svelte.ts):
  //   written once per song, and a few times a second only while it glides to the next song's beat (a transition)
  //   or to the idle pulse (no beat); each bob's start time is pinned as it starts, so marks that come later swing in
  //   step, and only the marks on screen bob (device/bob.ts). Scope the swing to the Cartrons view and each cluster
  //   of song marks. Setting the variables above the reel would restyle every cover on every pulse adjustment.
  // It scrolls in the shell's `.player__scroll` box (App.svelte), not the page.
  import { flushSync, onMount, untrack } from 'svelte';
  import { touchRelease } from '../../../packages/ui/sounds/touch.ts';
  import type { PlayerApp } from '../model.svelte.ts';
  import { homeUi } from '../logic/home-ui.svelte.ts';
  import {
    SWIPE,
    boxWithRibbon,
    dragPos,
    easeOut,
    hintSide,
    otherView,
    planSwipe,
    reducedTarget,
    releaseTarget,
    releaseVelocity,
    settleMs,
    stripBacking,
    swipeAxis,
    swipeFrame,
    swipeOffsets,
    viewPos,
    type Sample,
    type SwipeFrame,
    type SwipePlan,
  } from '../logic/home-swipe.ts';
  import { PLAYER_CONFIG } from '../config.ts';
  import { ARA_VIEWS, type AraView } from '../logic/tabs.ts';
  import { homeEmpty } from '../logic/empty-cards.ts';
  import { bobOn, heardBeat, pulseStyle, songMarksBob } from '../logic/beat.ts';
  import { barLoop, danceCue, movesLoop } from '../logic/dance.ts';
  import { heatLevel } from '../../../packages/ui/motion/garland.ts';
  import { BobWatcher } from '../device/bob.ts';
  import { Dancer, MarkMoves } from '../device/dance.svelte.ts';
  import CardsList from './CardsList.svelte';
  import CheckStrip from './CheckStrip.svelte';
  import EmptyCards from './EmptyCards.svelte';
  import InstallPrompt from './InstallPrompt.svelte';
  import HistoryList from './HistoryList.svelte';
  import NowPanel from './NowPanel.svelte';
  import PauseNotice from './PauseNotice.svelte';
  import SongNotice from './SongNotice.svelte';
  import ViewSwitch from './ViewSwitch.svelte';

  let { app }: { app: PlayerApp } = $props();
  /** The empty Historial (B3; HistoryEmpty, CornerNotes): the room its corner notes take above the corners (their
   *  arrows and words), the gaps round its words, and its drum: at most 13rem wide (8.125rem high), never under 3.5rem
   *  high (smaller reads as a speck: then none). */
  const TEACH = { notesRem: 3.75, gapRem: 1, artMaxRem: 8.125, artMinRem: 3.5 } as const;

  /** The view laid out now; the model's choice catches up at the end of a swipe (and pulls this along when it changes). */
  let shown = $state<AraView>(untrack(() => app.araView));
  /** A swipe's current frame, while one runs. */
  let frame = $state.raw<SwipeFrame | null>(null);
  const following = $derived(frame !== null);
  /** The drum's measures for the collapse: where it reaches the top, its full height, the strip's. */
  let stickAt = $state(0);
  let fullHeight = $state(0);
  let pauseDelta = $state(0);
  /** Where the drum sticks: under the garland and the status strips. */
  let stickyTop = $state(0);
  /** The scroll box's top padding (the garland's room). */
  let boxPad = $state(0);
  let fadeRange = 1;
  let backing = $state(0);
  // Seed the backing and the drum's compact look together, before the destination scroll timeline starts.
  function syncBacking(scroll: number): void {
    backing = stripBacking(scroll, stickAt, fadeRange);
  }
  /** The Check's ribbon under the drum (`check`): the room it takes under the drum's box (its height and margins). */
  let checkEl: HTMLElement | undefined = $state();
  let checkRoom = $state(0);

  /** The top shows the drum (and so sticks and collapses); the other scenes and the pause just scroll. */
  const drum = $derived(!app.paused && !['before', 'roundStart', 'interval', 'after'].includes(app.scene));
  const reduced = $derived(app.reducedMotion);
  /** No cards and nothing sounded: one «Afegeix els teus cartrons» for both views, under the switch, still while they slide (B1). */
  const shared = $derived(homeEmpty('historial', app.data.cards.length, app.round?.landings.length ?? 0) === 'shared');
  /** The free space of each view under the switch at the top of its scroll, down to the room of the corners: an empty state is
   *  centred in it, in the view shown and in the one a swipe brings in alike (empty-cards.css). */
  let room = $state<Record<AraView, number>>({ historial: 0, cartrons: 0 });
  /** The empty Historial (B3, teachRoom): the height of its drum (0 for none), whether its words show, and their height
   *  as last seen. */
  let teachArt = $state(0);
  let teachWords = $state(true);
  let wordsPx = 56;
  const pos = $derived(frame ? frame.pos : viewPos(shown));
  const addShare = $derived(frame ? frame.cartrons : shown === 'cartrons' ? 1 : 0);
  /** The song playing now (the latest landing, while the round plays) and the phone's playing cards that hold it. */
  const playing = $derived(app.scene === 'play' && !app.paused ? (app.latest?.songId ?? null) : null);
  const holders = $derived(
    playing === null ? [] : app.playingViews.filter((v) => v.card?.lines.some((line) => line.includes(playing))).map((v) => ({ id: v.saved.id, identity: v.saved.color })),
  );

  // `mark-bob`: the swing as CSS, from the phone's pulse (it changes only when the pulse is retimed).
  const bobbing = $derived(app.atmosphere && app.pulse.bob !== null && bobOn({ scene: app.scene, paused: app.paused, offline: app.offline }));
  const bobCss = $derived(app.atmosphere && app.pulse.bob ? pulseStyle(app.pulse.bob) : null);
  const songBeatStyle = $derived(
    songMarksBob({ yourSong: app.yourSong, feedOnline: app.connection.online, state: app.state, beat: app.beat }) ? bobCss : null,
  );
  const bobWatch = new BobWatcher();
  $effect(() => () => bobWatch.stop());
  // A mark a still drawer hides stops bobbing (device/bob.ts): the drawers sit in the player, round the home.
  $effect(() => (root ? bobWatch.watchDrawers(root, root.closest('.player') ?? document.body) : undefined));

  let root: HTMLElement | undefined = $state();
  let top: HTMLElement | undefined = $state();
  let switchBox: HTMLElement | undefined = $state();
  let track: HTMLElement | undefined = $state();
  /** Each view's scroll position, for this visit. */
  const saved: Record<AraView, number> = { historial: 0, cartrons: 0 };

  const remPx = () => parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const stripPx = () => 5.125 * remPx();
  /** The stuck strip's height with the Check's ribbon hanging under it (`check`), where the content starts. */
  const stuckPx = () => stripPx() + checkRoom;
  const playerEl = () => root?.closest<HTMLElement>('.player') ?? null;
  /** The scroll box the home scrolls in (App.svelte), or the page where there is none. */
  const box = (): HTMLElement => root?.closest<HTMLElement>('.player__scroll') ?? document.scrollingElement as HTMLElement;
  const alertsEl = () => box().querySelector<HTMLElement>(':scope > .player__alerts');
  const headEls = () => [...box().querySelectorAll<HTMLElement>(':scope > .app-header')];

  // ---- measures: the collapse's scroll range, kept up to date as the page above or the drum's words change size -----
  function measure(): void {
    // The track's animated translation is temporary. Read its natural position again after settling.
    if (!root || following) return;
    const a = alertsEl();
    const heat = playerEl()?.querySelector<HTMLElement>(':scope > .heat');
    // A sticky child sticks inside the box's padding, so the CSS offset is the strips' height alone.
    boxPad = parseFloat(getComputedStyle(box()).paddingTop) || 0;
    stickyTop = Math.max(boxPad, heat?.getBoundingClientRect().bottom ?? 0) + (a && getComputedStyle(a).display !== 'none' ? a.offsetHeight : 0);
    stickAt = root.getBoundingClientRect().top + box().scrollTop - stickyTop;
    fadeRange = parseFloat(getComputedStyle(root).rowGap) || 1;
    syncBacking(box().scrollTop);
    // The Check's ribbon hangs under the drum's box and the content makes room for it (home.css); with no drum it is
    // in the page's flow, under the top's content.
    if (drum && checkEl) {
      const cs = getComputedStyle(checkEl);
      checkRoom = checkEl.offsetHeight + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
    } else checkRoom = 0;
    const was = fullHeight;
    fullHeight = (top?.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0;
    if (was && fullHeight !== was) smoothHeight(fullHeight - was);
    measureRoom();
  }

  /** The free space of the views (`room`): from the top of the track (where the view shown starts, at scroll 0) to the
   *  bottom of the scroll box content, less the column's own bottom padding under the home (.player__main's: an empty
   *  state that filled the box's content to its end pushed that padding past it, and the box scrolled by it, 32 px,
   *  before the night with no cards; the user, 18 Dec); the other view starts lower or higher by the room of the drum
   *  on Historial (the full drum vs its strip). Reads layout only, never the heights of the views, so the room it sets
   *  never feeds back. */
  function measureRoom(): void {
    if (!track) return;
    const sc = box();
    const scTop = sc === document.scrollingElement ? 0 : sc.getBoundingClientRect().top;
    const under = root?.parentElement ? parseFloat(getComputedStyle(root.parentElement).paddingBottom) || 0 : 0;
    // The box's own height unrounded (clientHeight is a whole pixel, up to half a pixel over on a phone's fractional
    // pixel ratios), and every room floored: a room a fraction over its space let the box scroll by 1 px (D627).
    const height = sc === document.scrollingElement ? sc.clientHeight : sc.getBoundingClientRect().height;
    const bottom = height - (parseFloat(getComputedStyle(sc).paddingBottom) || 0) - under;
    const at = track.getBoundingClientRect().top - scTop + sc.scrollTop;
    const topDelta = drum ? Math.max(0, fullHeight - stripPx()) : app.paused ? pauseDelta : 0;
    const tops: Record<AraView, number> =
      shown === 'historial' ? { historial: at, cartrons: at - topDelta } : { historial: at + topDelta, cartrons: at };
    const notes = teachRoom(bottom - tops.historial);
    const next = { historial: Math.max(0, Math.floor(bottom - notes - tops.historial)), cartrons: Math.max(0, Math.floor(bottom - tops.cartrons)) };
    if (next.historial !== room.historial || next.cartrons !== room.cartrons) room = next;
  }

  /**
   * The empty Historial (B3) never runs under its corner notes or the corners, at any phone size (the lead, 4 Dec): its
   * words and its pill keep their size and the drum above them takes what the room leaves (none under its least). With
   * no room for the words and the pill above the notes, the notes go (the corner buttons still say what they are); with
   * no room for the words either, the words stay for screen readers only and the pill shows alone. Sets the place
   * of the drum (`teachArt`), the words (`teachWords`) and the notes (`homeUi.notes`); returns the room the notes take.
   */
  function teachRoom(free: number): number {
    const rem = remPx();
    const teaching = app.state !== null && homeEmpty('historial', app.data.cards.length, app.round?.landings.length ?? 0) === 'teach';
    if (!teaching) {
      homeUi.notes = false;
      return 0;
    }
    // The words and the pill as laid out (their width never depends on the room, so this cannot feed back); the words
    // as last seen in full while they are hidden.
    const words = root?.querySelector<HTMLElement>('.history-empty__text');
    if (words && teachWords) wordsPx = words.offsetHeight;
    const add = root?.querySelector<HTMLElement>('.history-empty__add');
    const pill = (add?.offsetHeight ?? 3.75 * rem) + 0.5 * rem;
    const base = wordsPx + TEACH.gapRem * rem + pill;
    const notes = free - TEACH.notesRem * rem >= base ? TEACH.notesRem * rem : 0;
    homeUi.notes = notes > 0;
    teachWords = free >= base;
    const art = Math.min(TEACH.artMaxRem * rem, free - notes - base - TEACH.gapRem * rem);
    teachArt = art >= TEACH.artMinRem * rem ? Math.floor(art) : 0;
    return notes;
  }

  /** The full drum's words changed height (a landing): no jump (`landing`). Scrolled down, the browser's scroll
   *  anchoring keeps the rows where they were; while the header still shows (it is then the anchor, above the change),
   *  the views slide from their old place to the new one. */
  function smoothHeight(delta: number): void {
    if (!drum || shown !== 'historial' || frame || reduced) return;
    const header = headEls()[0];
    if (!header || header.getBoundingClientRect().bottom <= box().getBoundingClientRect().top) return;
    root?.querySelector('.ara__swipe')?.animate([{ translate: `0 ${-delta}px` }, { translate: '0 0' }], { duration: 300, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
  }
  onMount(() => {
    const player = playerEl();
    const watched = [root, top?.firstElementChild, alertsEl(), ...headEls(), player?.querySelector('.player__main')].filter(Boolean) as Element[];
    const sc = box();
    const onScroll = () => {
      if (following) return;
      dancer.scrolled();
      syncBacking(sc.scrollTop);
      if (app.toast || (shown === 'cartrons' && holders.length)) scheduleHint();
    };
    sc.addEventListener('scroll', onScroll, { passive: true });
    const ro = new ResizeObserver(() => measure());
    for (const el of watched) ro.observe(el);
    measure();
    addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      removeEventListener('resize', measure);
      sc.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(moveRaf);
      stopSlide();
      glide?.cancel();
      cancelAnimationFrame(hintRaf);
      homeUi.hint = null;
      homeUi.pick = null;
      homeUi.topClear = 0;
      homeUi.notes = false;
    };
  });

  // ---- what floats over the home (HomeFloats): «+ Cartró»'s share, the hint and the pick -------------------------------
  let hintRaf = 0;
  /** A pick from Historial waits for Cartrons to come in. */
  let pendingPick = false;
  let holderNodes: HTMLElement[] | null = null;
  const holderEl = (id: number) => track?.querySelector<HTMLElement>(`.ara__view[data-view='cartrons'] .cards__item[data-card-id='${id}']`) ?? null;

  /** Scroll so the first card holding the song is in the middle (`drum-pick`). */
  function scrollToHolder(): void {
    const first = holders[0];
    const el = first ? holderEl(first.id) : null;
    el?.scrollIntoView({ block: 'center', behavior: reduced ? 'instant' : 'smooth' });
  }

  function pickCard(): void {
    if (!holders.length) return;
    if (shown === 'cartrons') return scrollToHolder();
    pendingPick = true;
    go('cartrons');
  }

  /** Look again in the next animation frame, before it is drawn: the frame lays the page out anyway, so the cards'
   *  places cost nothing extra there, where read right after the DOM changes (a landing, a Spin's start) they forced a
   *  synchronous layout inside that task (17–30 ms at 4–6× CPU). The hint still changes in that same frame. */
  function scheduleHint(): void {
    if (hintRaf) return;
    hintRaf = requestAnimationFrame(() => {
      hintRaf = 0;
      updateHint();
      if (app.toast) updateClear();
    });
  }

  /** Where the header row or the drum's strip ends, whichever shows lower under the garland (`toast-drop`): the strip
   *  shows on Cartrons and, on Historial, once the drum has stuck under the garland. Read only while a toast shows. */
  function updateClear(): void {
    const header = headEls()[0]?.getBoundingClientRect().bottom ?? 0;
    const topRect = drum ? top?.getBoundingClientRect() : undefined;
    const strip = topRect && (shown === 'cartrons' || topRect.top <= stickyTop + 1) ? topRect.top + stuckPx() : 0;
    // The toast's CSS keeps it under the garland whatever this says (a header scrolled away ends above the screen).
    homeUi.topClear = Math.round(Math.max(0, header, strip));
  }

  /** On Cartrons, with the song on a card none of which shows: which way it is (`card-hint`). */
  function updateHint(): void {
    if (shown !== 'cartrons' || frame || !holders.length || !track) {
      homeUi.hint = null;
      return;
    }
    const sc = box();
    const scRect = sc.getBoundingClientRect();
    const bottom = scRect.bottom - parseFloat(getComputedStyle(sc).paddingBottom || '0');
    const from = stickyTop + (drum ? stuckPx() : 0);
    homeUi.hintTop = from;
    // Reuse the mounted tiles between card/round changes. Stop measuring as soon as one
    // match is on screen, which is the common case when following many cards.
    holderNodes ??= holders.map(h => holderEl(h.id)).filter((el): el is HTMLElement => el !== null);
    let side: ReturnType<typeof hintSide> = null;
    for (const [i, node] of holderNodes.entries()) {
      const direction = hintSide([node.getBoundingClientRect()], from, bottom);
      if (!direction) {
        side = null;
        break;
      }
      if (i === 0) side = direction;
    }
    const first = holders[0];
    if (side && first && homeUi.hint?.side === side && homeUi.hint.cardId === first.id && homeUi.hint.identity === first.identity) return;
    homeUi.hint = side && first ? { side, identity: first.identity, cardId: first.id } : null;
  }

  // A toast comes in: place it under the header or the strip at once (then on every scroll while it shows).
  $effect(() => {
    if (app.toast) untrack(() => scheduleHint());
  });
  $effect(() => {
    homeUi.addShare = addShare;
    homeUi.following = following;
  });
  // Historial teaches what it will hold (B3): its corner notes float over the corners (HomeFloats, CornerNotes) when
  // there is room for them, and its room ends above them (teachRoom).
  $effect(() => {
    void app.state;
    void app.data.cards.length;
    untrack(() => measure());
  });
  $effect(() => {
    homeUi.pick = holders.length ? pickCard : null;
    void shown;
    void following;
    void app.playingViews;
    holderNodes = null;
    untrack(() => scheduleHint());
  });
  // The top's content is swapped by the pause and the scenes: watch the new one too.
  $effect(() => {
    void drum;
    void app.paused;
    void pauseDelta;
    const el = top?.firstElementChild;
    if (!el) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    return () => ro.disconnect();
  });

  // The Check's ribbon comes and goes, and changes height (its result's words): measure the room it takes again.
  $effect(() => {
    const el = checkEl;
    void drum;
    untrack(() => measure());
    if (!el) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    return () => ro.disconnect();
  });

  // ---- a swipe's plan and frames -----------------------------------------------------------------------------------
  let plan = $state.raw<SwipePlan | null>(null);
  let stride = 0;
  let headerRows: HTMLElement[] = [];
  let incoming: HTMLElement | undefined;
  let settle = 0;
  let trackSlide: Animation | null = null;
  let slideTarget = $state<AraView | null>(null);
  let incomingSlide: Animation | null = null;
  let moveRaf = 0;
  let pendingPos = 0;

  function makePlan(): SwipePlan | null {
    if (!root || !top || !switchBox || !track) return null;
    measure();
    const views = [...track.children] as HTMLElement[];
    const leaving = views.find((v) => v.dataset.view === shown);
    const coming = views.find((v) => v.dataset.view !== shown);
    incoming = coming;
    const head = headEls();
    headerRows = head;
    const headTop = head[0]?.getBoundingClientRect().top ?? 0;
    const headBottom = head.at(-1)?.getBoundingClientRect().bottom ?? headTop;
    const switchRect = switchBox.getBoundingClientRect();
    const homeTop = root.getBoundingClientRect().top;
    const gap = fadeRange;
    // A non-sticky top includes the in-flow check ribbon. Restore its full height from either tab.
    const delta = app.paused ? pauseDelta : 0;
    const full = switchRect.top - homeTop - gap + (shown === 'cartrons' ? delta : 0);
    stride = track.getBoundingClientRect().width + parseFloat(getComputedStyle(track).columnGap || '0');
    const sc = box();
    return planSwipe(shown, {
      scroll: sc.scrollTop,
      savedScroll: saved[otherView(shown)],
      viewport: sc.clientHeight,
      pageHeight: sc.scrollHeight,
      alerts: stickyTop,
      headTop,
      headHeight: headBottom - headTop,
      homeTop,
      drum,
      ...(drum
        ? boxWithRibbon(fullHeight, stripPx(), checkRoom)
        : { fullHeight: full, stripHeight: full - delta }),
      gap,
      switchHeight: switchRect.height,
      leavingHeight: leaving?.offsetHeight ?? 0,
      // The hidden panel is clipped to the active one. Its inner section still has its own natural height.
      comingHeight: (coming?.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0,
    });
  }

  // Keep the frame outside the panel template. Updating its translate there also rewrites inert
  // on the hidden panel every frame and invalidates style for every song, card and mark in it.
  function show(p: number): void {
    if (!plan || !track) return;
    frame = swipeFrame(plan, p);
    for (const el of headerRows) el.style.translate = frame.head ? `0 ${frame.head}px` : '';
    if (trackSlide) return;
    const offsets = swipeOffsets(frame, stride);
    track.style.translate = offsets.track;
    if (incoming && incoming.style.translate !== offsets.incoming) incoming.style.translate = offsets.incoming;
  }

  function clearFrame(): void {
    frame = null;
    plan = null;
    for (const el of headerRows) el.style.translate = '';
    if (track) track.style.translate = '';
    if (incoming) incoming.style.translate = '';
    incoming = undefined;
    headerRows = [];
  }

  /** The swipe is over on `to`: lay that view out and set the page's scroll to its own, in this same frame. */
  function commit(to: AraView, sound: boolean): void {
    const toScroll = plan?.toScroll ?? saved[to];
    const sc = box();
    saved[shown] = sc.scrollTop;
    flushSync(() => {
      syncBacking(toScroll);
      shown = to;
      clearFrame();
    });
    sc.scrollTo({ top: toScroll, behavior: 'instant' });
    app.selectAraView(to);
    if (sound) touchRelease('tab');
    afterChange();
  }

  function stopSlide(): void {
    cancelAnimationFrame(settle);
    trackSlide?.cancel();
    incomingSlide?.cancel();
    trackSlide = incomingSlide = null;
    slideTarget = null;
  }

  /** The compositor carries the long lists during the settle. Only the small shared controls follow its clock
   * in script, so a busy frame cannot hold a whole column of songs still. */
  function slide(fromPos: number, to: AraView, ms: number, sound: boolean): void {
    if (!plan || !track) return;
    stopSlide();
    show(fromPos);
    slideTarget = to;
    const toPos = viewPos(to);
    const first = swipeFrame(plan, fromPos);
    const last = swipeFrame(plan, toPos);
    const start = swipeOffsets(first, stride);
    const end = swipeOffsets(last, stride);
    const timing = { duration: ms, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'both' } as const;
    trackSlide = track.animate({ translate: [start.track, end.track] }, timing);
    if (incoming && start.incoming !== end.incoming) {
      incomingSlide = incoming.animate({ translate: [start.incoming || '0 0', end.incoming || '0 0'] }, timing);
    }
    const step = () => {
      if (!trackSlide) return;
      const k = trackSlide.playState === 'finished' ? 1 : easeOut(Math.min(1, Number(trackSlide.currentTime) / ms));
      if (k < 1) {
        show(fromPos + (toPos - fromPos) * k);
        settle = requestAnimationFrame(step);
        return;
      }
      stopSlide();
      if (to === shown) {
        clearFrame();
        afterChange();
      } else commit(to, sound);
    };
    settle = requestAnimationFrame(step);
  }

  /** Reduced motion and Data Saver: no slide; the whole home crossfades to the other view at its own scroll. */
  function crossfade(to: AraView): void {
    const sc = box();
    saved[shown] = sc.scrollTop;
    const update = () => {
      flushSync(() => {
        syncBacking(saved[to]);
        shown = to;
        clearFrame();
      });
      sc.scrollTo({ top: saved[to], behavior: 'instant' });
      app.selectAraView(to);
      afterChange();
    };
    if (!document.startViewTransition) return update();
    // Types came in Safari 18.2: 18.0 and 18.1 take only a callback (the object form throws, the view never changes),
    // and there the crossfade runs untyped, at the browser's own length.
    if ('types' in ViewTransition.prototype) document.startViewTransition({ update, types: ['home-crossfade'] });
    else document.startViewTransition(update);
  }

  /** A view has just changed: a pick waiting for Cartrons scrolls now; the hint looks again. */
  function afterChange(): void {
    requestAnimationFrame(() => {
      // The two views can leave different amounts of room above the corners.
      measure();
      if (pendingPick && shown === 'cartrons') scrollToHolder();
      pendingPick = false;
      updateHint();
    });
  }

  // The welcome and Intro have no drum to collapse. At the top, both panels share one
  // vertical position. Slide the track alone on the compositor and let the switch use
  // its own thumb animation. With no saved cards the shared actions never move.
  let glide = $state<Animation | null>(null);

  // The dances to the song playing now (`card-hop`, `cell-beat`, `win-shout`), on Cartrons while it is still: what is
  // heard and, on the same pulse, the bar's own loop for its first beat (logic/dance.ts). It stays below `root` and
  // `glide`: its first look at them comes as the home mounts, and one not declared yet leaves the whole home blank.
  const beatClock = () => untrack(() => ({ offsetMs: app.cloudNow - app.localNow, localNowMs: Date.now(), timelineNowMs: performance.now() }));
  const cue = $derived.by(() =>
    songBeatStyle && bobbing && shown === 'cartrons' && !following && glide === null && app.pulse.bob && app.beat && app.latest
      ? danceCue(app.latest, app.beat, beatClock(), app.pulse.bob)
      : null,
  );
  /** Kept as a song goes, for the pieces that settle. */
  let lastBar: { period: string; delay: string } | null = null;
  const barCss = $derived.by(() => (cue && app.beat ? (lastBar = pulseStyle(barLoop(cue.loop, app.beat, beatClock()))) : lastBar));
  const dancer = new Dancer(() => root);
  // Before the page changes: the pieces settle from where they are, whatever stops them.
  $effect.pre(() => dancer.follow(cue));
  $effect(() => () => dancer.stop());
  // A tile opened, or closed again: its card starts on a beat once it is open, the tiles once it is back.
  let openedCard: number | null = null;
  $effect(() => {
    const id = homeUi.openCard;
    if (id === openedCard) return;
    openedCard = id;
    dancer.again(id === null ? 0 : PLAYER_CONFIG.tileOpenMs);
  });

  // `marks-dance`: in a hot round, while a song that isn't the player's is heard (theirs has its own dance: one thing at a
  // time), the marks change move every bar.
  const moves = new MarkMoves();
  const movesWanted = $derived.by(() => {
    const level = heatLevel(app.heat ?? 0);
    const beat = heardBeat({ feedOnline: app.connection.online, state: app.state, beat: app.beat })?.beat;
    const spin = app.state?.spin;
    if (!bobbing || app.heatCalm || (level !== 'hot' && level !== 'fire') || app.yourSong || !app.pulse.bob || !beat || !app.latest) return null;
    if (spin && spin.startAtMs > app.latest.atMs && app.cloudNow >= spin.startAtMs) return null;
    return movesLoop(app.pulse.bob, beat, app.latest, beatClock());
  });
  $effect(() => moves.follow(movesWanted));
  $effect(() => () => moves.stop());
  const movesCss = $derived(moves.loop ? pulseStyle(moves.loop) : null);

  function glidingTap(to: AraView): void {
    if (!track) return;
    if (!shared) {
      const width = track.getBoundingClientRect().width + (parseFloat(getComputedStyle(track).columnGap) || 0);
      const from = glide ? parseFloat(getComputedStyle(track).translate) || 0 : -viewPos(shown) * width;
      glide?.cancel();
      const animation = track.animate([{ translate: `${from}px 0` }, { translate: `${-viewPos(to) * width}px 0` }], {
        duration: 280, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)',
      });
      glide = animation;
      animation.onfinish = () => {
        if (glide === animation) glide = null;
      };
    }
    saved[shown] = 0;
    shown = to;
    app.selectAraView(to);
    afterChange();
  }

  /** The switch (a tap, ← →) or the app itself: go to `to`. */
  function go(to: AraView): void {
    if (to === (slideTarget ?? shown) || drag?.axis === 'x') return;
    // A second tap can reverse a running slide. Keep both scroll positions and the current frame.
    if (trackSlide && frame) return slide(frame.pos, to, SWIPE.tapMs, false);
    if (reduced) return crossfade(to);
    if (!drum && !app.paused && track && box().scrollTop === 0 && saved[to] === 0) return glidingTap(to);
    plan = makePlan();
    if (!plan) return void commit(to, false);
    slide(viewPos(shown), to, SWIPE.tapMs, false);
  }

  // The scroll surface owns snap. A relational selector on it used to invalidate the entire
  // card and history trees every time the swipe wrote a style to the home.
  $effect(() => {
    if (!root) return;
    const scroller = box();
    scroller.toggleAttribute('data-history-snap', drum && shown === 'historial' && !following && !glide);
    return () => scroller.removeAttribute('data-history-snap');
  });

  $effect(() => {
    const main = root?.parentElement;
    if (!main) return;
    main.toggleAttribute('data-home-shared', shared);
    return () => main.removeAttribute('data-home-shared');
  });

  // The model's choice changed by itself (a card just added shows Cartrons): follow it, animated.
  $effect(() => {
    const want = app.araView;
    untrack(() => {
      if (want !== shown && !drag && !trackSlide) go(want);
    });
  });

  // ---- the gesture: one axis per drag (the browser keeps the vertical: `touch-action: pan-y`) ------------------------
  let drag: { id: number; x: number; y: number; axis: 'x' | 'y' | null; startPos: number; samples: Sample[] } | null = null;

  function down(e: PointerEvent): void {
    if (drag || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, axis: null, startPos: pos, samples: [] };
  }

  function move(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.id) return;
    if (drag.axis === null) {
      drag.axis = swipeAxis(e.clientX - drag.x, e.clientY - drag.y);
      if (drag.axis === 'y') return void (drag = null);
      if (drag.axis === null) return;
      if (glide) {
        glide.cancel();
        glide = null;
      }
      // A swipe: it starts from here (no jump by the slop), and catches a settle still running.
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // A pointer the browser no longer tracks: the swipe still follows its moves.
      }
      drag.x = e.clientX;
      if (trackSlide) {
        stopSlide();
        drag.startPos = frame?.pos ?? viewPos(shown);
        // Cancelling the compositor animation exposes its original inline offset until the next RAF.
        show(drag.startPos);
      } else {
        drag.startPos = viewPos(shown);
        if (!reduced) plan = makePlan();
      }
    }
    drag.samples.push({ t: e.timeStamp, x: e.clientX });
    if (drag.samples.length > 12) drag.samples.shift();
    if (!reduced && plan) {
      // Pointer events can arrive faster than the display. Keep the samples for release velocity,
      // but paint just the last position in each frame.
      pendingPos = dragPos(drag.startPos, e.clientX - drag.x, stride || innerWidth);
      if (!moveRaf) {
        moveRaf = requestAnimationFrame(() => {
          moveRaf = 0;
          show(pendingPos);
        });
      }
    }
  }

  function up(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (d.axis !== 'x') return;
    // A held finger stops generating moves. End the flick window at lift, even after a reversal.
    d.samples.push({ t: e.timeStamp, x: e.clientX });
    const velocity = releaseVelocity(d.samples);
    const dx = e.clientX - d.x;
    if (reduced) {
      const to = reducedTarget(shown, dx, stride || innerWidth, velocity);
      if (to !== shown) crossfade(to);
      return;
    }
    if (!plan) return;
    cancelAnimationFrame(moveRaf);
    moveRaf = 0;
    const at = pendingPos;
    const to = releaseTarget(shown, at, velocity);
    const distance = Math.abs(viewPos(to) - at) * stride;
    slide(at, to, settleMs(distance, velocity), to !== shown);
  }

  function cancel(e: PointerEvent): void {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    cancelAnimationFrame(moveRaf);
    moveRaf = 0;
    if (d.axis === 'x' && frame) slide(frame.pos, shown, SWIPE.settleMinMs, false);
    else if (d.axis === 'x') clearFrame();
  }
</script>

<div
  class="ara"
  bind:this={root}
  data-view={shown}
  data-drum={drum || undefined}
  data-shared={shared || undefined}
  data-swiping={following || glide ? 'true' : undefined}
  data-swipe-full={following && (plan?.fromCollapse === 0 || plan?.toCollapse === 0) ? true : undefined}
  data-swipe-fade={following && plan?.fade ? true : undefined}
  data-stuck={backing > 0 || undefined}
  data-anim="home-swipe"
  onanimationstart={bobWatch.onanimationstart}
  style:--ara-stick="{stickAt}px"
  style:--ara-full="{fullHeight}px"
  style:--ara-sticky-top="{stickyTop - boxPad}px"
  style:--ara-check-room="{checkRoom}px"
  style:--ara-room-historial="{room.historial}px"
  style:--ara-room-cartrons="{room.cartrons}px"
  style:--ara-teach-art="{teachArt}px"
  data-teach-words={teachWords ? undefined : 'hidden'}
  style:--reel-collapse-range={drum && fullHeight ? `${Math.max(0, fullHeight - stripPx())}px` : undefined}
>
  <!-- The pause swaps in for the drum with a crossfade (ANIMATIONS.md `pause`, 300 ms). The drum's box sticks to the top
       and collapses (`drum-collapse`). -->
  {#key app.paused}
    <div
      class="ara__top"
      data-anim="pause"
      bind:this={top}
      style:translate={frame && frame.box ? `0 ${frame.box}px` : undefined}
      style:--ara-backing={frame?.backing ?? backing}
      style:--reel-collapse={frame && drum ? frame.collapse : undefined}
    >
      {#if app.paused}
        <PauseNotice compact={shown === 'cartrons'} progress={frame?.cartrons} bind:delta={pauseDelta} />
      {:else if app.state}
        <NowPanel {app} beatStyle={songBeatStyle} stopped={app.offline} marks={holders.map((h) => h.identity)} onpick={holders.length ? pickCard : undefined} />
      {/if}
      <!-- With no state (opened offline, `homeShown`), nothing in the drum's place: no scene, no round to show. -->
      <!-- The Check, under the drum (never over it): it rides with the collapse and sticks under the strip (`check`). -->
      <CheckStrip {app} bind:el={checkEl} />
      {#key app.songNoticeIntro}
        {#if app.songNoticeIntro}<SongNotice {app} />{/if}
      {/key}
    </div>
  {/key}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="ara__swipe"
    style:translate={frame?.groupY ? `0 ${frame.groupY}px` : undefined}
    onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={cancel}
  >
    <div
      class="ara__switch"
      bind:this={switchBox}
      style:--ara-fade={frame?.switchFade != null ? `${frame.switchFade}px` : undefined}
      style:translate={frame && !frame.groupY && frame.switchY ? `0 ${frame.switchY}px` : undefined}
    >
      <ViewSwitch value={slideTarget ?? shown} progress={drum || frame ? pos : null} onselect={go} />
    </div>
    <div class="ara__track" bind:this={track}>
      {#each ARA_VIEWS as view (view)}
        {@const active = view === shown}
        {@const fade = following ? plan?.fade?.panels[view] : null}
        {@const moving = bobbing && (active || following || glide !== null)}
        <!-- The pulse goes only where it shows: each write of it restyles the whole view. -->
        {@const swinging = view === 'cartrons' && moving}
        <div
          class="ara__view"
          role="tabpanel"
          aria-labelledby="ara-view-{view}"
          data-view={view}
          data-active={active || undefined}
          data-fade={fade != null || undefined}
          style:--ara-fade={fade != null ? `${fade}px` : undefined}
          style:--ara-history-offset={view === 'historial' && plan?.to === view ? `${plan.comingY}px` : undefined}
          inert={!active}
          data-beat={swinging ? '' : undefined}
          data-dancing={view === 'cartrons' && dancer.on ? '' : undefined}
          data-moves={swinging && movesCss ? '' : undefined}
          style:--beat-period={swinging ? bobCss?.period : undefined}
          style:--beat-delay={swinging ? bobCss?.delay : undefined}
          style:--bar-period={swinging ? barCss?.period : undefined}
          style:--bar-delay={swinging ? barCss?.delay : undefined}
          style:--moves-period={swinging ? movesCss?.period : undefined}
          style:--moves-delay={swinging ? movesCss?.delay : undefined}
        >
          {#if view === 'cartrons'}
            <CardsList {app} {active}>
              <!-- The list's end: «Instal·la l'app» while Chrome can install it and the player hasn't hidden it (D221,
                   Q22; nothing on an iPhone). -->
              {#snippet end()}<InstallPrompt install={app.install} hidden={app.installHidden} onhide={() => app.hideInstall()} />{/snippet}
            </CardsList>
          {:else}
            <HistoryList {app} beatStyle={moving ? songBeatStyle : null} />
          {/if}
        </div>
      {/each}
    </div>
    {#if shared}
      <!-- B1: the same «Afegeix els teus cartrons» both views would show, once, outside the sliding track: it stays put as they
           slide (with the drum on Historial it rides half the travel of the switch, so it stays centred in the room). -->
      <div class="ara__empty" style:translate={frame && frame.switchY ? `0 ${frame.switchY / 2 - frame.groupY}px` : undefined}>
        <EmptyCards onscan={() => app.open({ kind: 'pad', scan: true })} onwrite={() => app.open({ kind: 'pad' })} />
      </div>
    {/if}
  </div>
</div>
