<!--
  G4 · SponsorLoop (the phone's page after the night; the user, 17 Dec: "i would like that the logos also move
  automatically on the phone. would be cool to make the effect as if the scroll was infinite and it loops, but it has to
  have inertia and feel native"; ANIMATIONS.md › logo-drift). SponsorList's centred flow of stickers, drifting slowly by
  itself and with no end either way. It fills its positioned parent; `--sponsor-loop-top` and `--sponsor-loop-bottom`
  (sponsor-loop.css) say where the stickers fade out under the page's own title and how much room its controls take.

  - The finger and the inertia are the browser's: a real scroll box. Its content is a runway far longer than anyone can
    fling through, the scroll starting in its middle, and copies of the list stand at whole laps round the view
    (sponsor-loop.ts); crossing from one to the next moves the copy that is out of sight. The scroll itself is only ever
    set at rest (it would kill a fling on an iPhone): as the loop starts, and back to the middle, by whole laps, when it
    has rested far from it.
  - The drift is a transform added to that scroll (sponsor-loop-drift.ts): the compositor's alone at its steady speed,
    with a look at the copies every few seconds. A finger stops it (the player holds the list still); as the finger lifts
    it comes back under the fling, the way the list is going, so the inertia dies down into it and never to a stop.
  - It also stops while a sticker shows larger (SponsorDialog), while the keyboard is on a sticker, while `still` and while
    the page is hidden.
  - While the files arrive it is SponsorList's `logo-reveal`, lines from the top; the loop starts once the whole list is laid
    out, at rest. A list that fits between the top and the controls stays a still list.
  - One copy is the list; the others are for the eye and the finger only (aria-hidden, out of the tab order).
  Not for reduced motion: give it SponsorList instead.
-->
<script lang="ts">
  import { flushSync, untrack } from 'svelte';
  import { CA } from '../i18n/ca.ts';
  import SponsorDialog from './SponsorDialog.svelte';
  import SponsorSticker from './SponsorSticker.svelte';
  import { SponsorFiles } from './sponsor-files.svelte.ts';
  import { LoopDriftMotion } from './sponsor-loop-drift.ts';
  import { headingAfter, lapOf, lapsOut, lineAt, loopChunks, loopCopies, loopHeight, loopLines, loopSlots, SPONSOR_LOOP, type LoopDrift } from './sponsor-loop.ts';
  import type { SponsorLogo } from './sponsor-types.ts';
  import './sponsor-loop.css';

  let {
    sponsors,
    label = CA.sponsors.list,
    drift,
    still = false,
  }: {
    sponsors: readonly SponsorLogo[];
    label?: string;
    /** The drift's speed and how it starts and stops. */
    drift: LoopDrift;
    /** Nobody sees it (a drawer covers it): the drift waits. */
    still?: boolean;
  } = $props();

  const MIDDLE = SPONSOR_LOOP.runwayPx;
  const files = new SponsorFiles(() => sponsors);

  // ---- the list, laid out ----------------------------------------------------------------------------------------
  let box: HTMLElement | undefined = $state();
  let head: HTMLElement | undefined = $state();
  let foot: HTMLElement | undefined = $state();
  let runway: HTMLElement | undefined = $state();
  let track: HTMLElement | undefined = $state();
  /** The flow's width and gap, the box's height, and the room its top and the controls take, px. */
  let size = $state.raw({ width: 0, gap: 0, view: 0, top: 0, bottom: 0 });

  /** A name plate too narrow for its longest word widens itself (fit-text.ts): its width then, px, by index. */
  let plates = $state.raw<Readonly<Record<number, number>>>({});
  const stickers = $derived(
    Array.from({ length: files.ready }, (_, i) => {
      const { width, height } = files.size(i);
      return { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) };
    }),
  );
  /** What each one takes in its line. */
  const boxes = $derived(stickers.map((s, i) => (files.sticker(i) ? s : { ...s, width: Math.max(s.width, plates[i] ?? 0) })));
  const lines = $derived(size.width > 0 ? loopLines(boxes, size.width, size.gap) : []);
  const layers = $derived(loopChunks(lines, SPONSOR_LOOP.layerPx));
  const height = $derived(loopHeight(lines));
  const lap = $derived(lapOf(height, size.gap, SPONSOR_LOOP.lapStepPx));
  const complete = $derived(files.ready >= sponsors.length);
  /** The whole list is laid out and longer than the room it has: it can go round. */
  const canLoop = $derived(complete && size.view > 0 && height > size.view - size.top - size.bottom);

  // ---- the loop --------------------------------------------------------------------------------------------------
  let looping = $state(false);
  const copies = $derived(looping ? loopCopies(lap, size.view, SPONSOR_LOOP.marginPx) : 1);
  /** The lap each copy stands on. */
  let slots = $state.raw<readonly number[]>([0]);
  /** The copies' layers are drawn one a frame as the loop starts (all at once is one long task). */
  let drawn = $state(0);
  let motion: LoopDriftMotion | null = null;

  /** The place of the runway's lap 0 that the view's top edge is at, with the drift, px. */
  const placeOf = (scrollTop: number) => scrollTop + (motion?.offset ?? 0) - MIDDLE - size.top;

  /** Puts the copies round the view. */
  function place(): void {
    if (!looping || !box) return;
    const next = loopSlots(placeOf(box.scrollTop) + size.view / 2, lap, copies);
    if (next.length !== slots.length || next.some((slot, copy) => slot !== slots[copy])) slots = next;
  }

  /** Sets the scroll (at rest only), telling it apart from the player's own. */
  function scrollToPx(top: number): void {
    if (!box) return;
    box.scrollTop = top;
    scrolledTo = box.scrollTop;
  }

  function start(): void {
    if (!box || !track) return;
    const { scrollTop } = box;
    motion ??= new LoopDriftMotion(track, { pxPerSec: drift.pxPerSec, spanPx: SPONSOR_LOOP.driftSpanPx, onstep: place });
    drawn = 0;
    looping = true;
    slots = loopSlots(scrollTop - size.top + size.view / 2, lap, copies);
    flushSync();
    scrollToPx(scrollTop + MIDDLE);
    place();
  }

  function stop(): void {
    looping = false;
    slots = [0];
    motion?.destroy();
    motion = null;
    flushSync();
    scrollToPx(0);
  }

  /** At rest: the loop starts once it can, and a scroll (or a drift) far from the middle goes back by whole laps. */
  function settle(): void {
    if (!box || fingers > 0) return;
    if (!looping) {
      if (canLoop) start();
      return;
    }
    const out = box.scrollTop - MIDDLE;
    const drifted = motion?.offset ?? 0;
    if (Math.abs(out) < SPONSOR_LOOP.recentrePx && Math.abs(drifted) < SPONSOR_LOOP.driftSpanPx / 2) return;
    motion?.shift(lapsOut(drifted, lap) - drifted);
    scrollToPx(MIDDLE + lapsOut(out, lap));
    place();
    flushSync();
  }

  $effect(() => {
    if (canLoop === looping) return;
    // Out of the effect (it writes the page at once), still before this frame is drawn.
    queueMicrotask(() => {
      if (looping && !canLoop) stop();
      else if (!looping && resting) settle();
    });
  });
  $effect(() => {
    if (!looping || drawn >= layers.length) return;
    const frame = requestAnimationFrame(() => drawn++);
    return () => cancelAnimationFrame(frame);
  });
  // A different list (the plan edited): the copies stand at the new laps.
  $effect(() => {
    void [lap, copies];
    untrack(place);
  });
  $effect(() => () => motion?.destroy());

  // ---- the drift: what stops it, and which way it goes ------------------------------------------------------------
  let fingers = $state(0);
  let showing = $state(false);
  let focused = $state(false);
  let hidden = $state(false);
  let course: { heading: 1 | -1; back: number } = { heading: 1, back: 0 };
  const held = $derived(!looping || still || hidden || showing || focused || fingers > 0);
  $effect(() => {
    if (!looping) return;
    if (held) motion?.drive(0, drift.easeOutMs);
    else motion?.drive(course.heading, drift.easeInMs);
  });
  // The steady drift runs no script; the copies only need a look now and then.
  $effect(() => {
    if (held) return;
    const timer = setInterval(() => {
      if (resting) settle();
      place();
    }, SPONSOR_LOOP.checkMs);
    return () => clearInterval(timer);
  });

  // ---- the browser's scrolling ------------------------------------------------------------------------------------
  let scrolledTo = 0;
  /** No finger on it and no fling running. */
  let resting = true;
  let restTimer: ReturnType<typeof setTimeout> | undefined;
  const REST_MS = 160;

  function rested(): void {
    if (fingers > 0) return;
    resting = true;
    settle();
  }
  /** `scrollend` (Safari before 26.2 has none): no scroll for a moment, and no finger. */
  function restSoon(): void {
    if ('onscrollend' in window) return;
    clearTimeout(restTimer);
    restTimer = setTimeout(rested, REST_MS);
  }

  /** The box's own events: passive, so the browser never waits for them. */
  function scrolling(node: HTMLElement): () => void {
    const off = new AbortController();
    const on = <K extends keyof HTMLElementEventMap>(type: K, then: (e: HTMLElementEventMap[K]) => void) => node.addEventListener(type, then, { passive: true, signal: off.signal });
    on('scroll', () => {
      const step = node.scrollTop - scrolledTo;
      if (step === 0) return;
      scrolledTo = node.scrollTop;
      resting = false;
      const { heading } = course;
      course = headingAfter(course, step);
      if (course.heading !== heading && !held) motion?.drive(course.heading, drift.easeInMs);
      place();
      restSoon();
    });
    on('scrollend', rested);
    const touches = (e: TouchEvent) => {
      fingers = e.touches.length;
      if (fingers > 0) {
        focused = false;
        return;
      }
      // A finger that held the list without scrolling it: no `scrollend` follows.
      if (resting) settle();
      else restSoon();
    };
    on('touchstart', touches);
    on('touchend', touches);
    on('touchcancel', touches);
    on('focusin', (e) => {
      focused = e.target instanceof Element && e.target.matches(':focus-visible');
    });
    on('focusout', () => {
      focused = false;
    });
    const visibility = () => {
      hidden = document.hidden;
      if (hidden) motion?.hold();
    };
    visibility();
    document.addEventListener('visibilitychange', visibility, { signal: off.signal });
    return () => {
      off.abort();
      clearTimeout(restTimer);
    };
  }

  // ---- its size, and a phone turned on its side ---------------------------------------------------------------------
  $effect(() => {
    if (!box || !head || !foot || !runway) return;
    const observer = new ResizeObserver(() => untrack(resize));
    for (const part of [box, head, foot, runway]) observer.observe(part);
    return () => observer.disconnect();
  });

  function resize(): void {
    if (!box || !head || !foot || !runway) return;
    const next = { width: runway.clientWidth, gap: parseFloat(getComputedStyle(runway).getPropertyValue('row-gap')) || 0, view: box.clientHeight, top: head.offsetHeight, bottom: foot.offsetHeight };
    if (next.width === size.width && next.gap === size.gap && next.view === size.view && next.top === size.top && next.bottom === size.bottom) return;
    // Another width breaks the lines elsewhere: the sticker in the middle of the list's window stays there.
    const reflow = looping && (next.width !== size.width || next.gap !== size.gap);
    const middle = (s: typeof size) => s.top + (s.view - s.top - s.bottom) / 2;
    const at = reflow ? lineAt(placeOf(box.scrollTop) + middle(size), lines, lap) : null;
    const line = at && lines[at.line];
    const sticker = line ? Math.floor((line.from + line.to) / 2) : null;
    size = next;
    flushSync();
    if (!looping || sticker === null) return place();
    const now = lines.find((l) => sticker < l.to);
    if (now) {
      const drifted = motion?.offset ?? 0;
      motion?.shift(lapsOut(drifted, lap) - drifted);
      scrollToPx(Math.round(MIDDLE + size.top + now.top + now.height / 2 - middle(size) - (motion?.offset ?? 0)));
    }
    place();
  }

  /** Keeps a name plate's real width (`plates`). */
  const plateWidth = (i: number) => (item: HTMLElement) => {
    const observer = new ResizeObserver(() => {
      const width = item.offsetWidth;
      if (plates[i] !== width) plates = { ...plates, [i]: width };
    });
    observer.observe(item);
    return () => observer.disconnect();
  };

  // ---- a tap: the sticker larger ------------------------------------------------------------------------------------
  let dialog: SponsorDialog | undefined = $state();
  function show(sponsor: SponsorLogo, tile: string): void {
    // At once, before the browser pictures the tile it grows out of; it starts again once the logo is back in it.
    motion?.hold();
    void dialog?.show(sponsor, tile);
  }
  /** A copy's sticker never takes the focus (it isn't there for assistive tech): the tap still lands on it. */
  const keepFocus = (e: MouseEvent) => e.preventDefault();
</script>

<div class="sponsor-loop" data-anim={looping ? 'logo-drift' : undefined} bind:this={box} {@attach scrolling}>
  <div class="sponsor-loop__head" bind:this={head}></div>
  <div class="sponsor-loop__runway" data-endless={looping || undefined} style:height="{looping ? 2 * MIDDLE : height}px" bind:this={runway}>
    <div class="sponsor-loop__track" bind:this={track}>
      {#each { length: copies }, copy (copy)}
        <div
          class="sponsor-loop__copy"
          role="list"
          aria-label={copy === 0 ? label : undefined}
          aria-hidden={copy > 0 || undefined}
          aria-busy={!complete || undefined}
          style:height="{height}px"
          style:transform={looping ? `translateY(${MIDDLE + (slots[copy] ?? 0) * lap}px)` : undefined}
          {@attach copy > 0 && ((node) => {
            node.addEventListener('mousedown', keepFocus);
          })}
        >
          {#each copy === 0 ? layers : layers.slice(0, drawn) as layer, l (l)}
            <div class="sponsor-loop__layer" role="presentation" style:top="{layer.top}px">
              {#each layer.lines as line (line.from)}
                <div class="sponsor-loop__line" role="presentation" data-held={(!complete && line === lines.at(-1)) || undefined} style:top="{line.top - layer.top}px" style:height="{line.height}px">
                  {#each sponsors.slice(line.from, line.to) as sponsor, n (`${sponsor.name}|${sponsor.logo}`)}
                    {@const i = line.from + n}
                    {@const tile = `${copy}:${i}`}
                    <div class="sponsor-loop__item" role="listitem" {@attach copy === 0 && !files.sticker(i) && plateWidth(i)}>
                      <SponsorSticker {sponsor} sticker={files.sticker(i)} size={stickers[i] ?? { width: 1, height: 1 }} label={CA.sponsors.show(sponsor.name)} focusable={copy === 0} onclick={() => show(sponsor, tile)} imgStyle={dialog?.tileStyle(tile)} />
                    </div>
                  {/each}
                </div>
              {/each}
            </div>
          {/each}
        </div>
      {/each}
    </div>
  </div>
  <div class="sponsor-loop__foot" bind:this={foot}></div>
</div>

<SponsorDialog bind:this={dialog} bind:open={showing} />
