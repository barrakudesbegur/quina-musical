<!--
  C5 · PageStack: pages inside one sheet (apps/player/ordering/COMPONENTS.md; the bar drawer's menu → product →
  cistella → order). Props: `pages` (the stack, bottom first: each a `key` and its `title`, plus whatever the caller
  keeps on it), `page` (a snippet that draws one page; it's handed the page itself, so a page that has just left the
  stack can still be drawn while it slides away). The top page shows; the ones under it stay mounted (their state and
  their scroll kept for the visit), hidden.
  How the stack changed decides the motion (page-stack.ts; ANIMATIONS.md › Ordering): a longer stack is a push
  (`bar-push`: the new page slides in from the right edge over the old one, which slides 28 % left under an ink veil),
  a shorter one a pop (`bar-pop`: the reverse), another top a replace (`order-sent`: the old page lifts away as the new
  one rises in). The sheet's title crossfades to the new page's and rises 6 px; its ‹ fades in on the first push.
  Reduced motion (or a phone page without data-motion='full') crossfades in 160 ms.
  The pages share the sheet's one scroller, so its pull-down hand-off (drawer-drag) keeps working: each page's scroll
  is saved as it goes under and given back as it comes back, and while one page takes the scroller the other is drawn
  where it was.
  Focus: the page going away is `inert` from the first frame; at the end the focus moves to the new page (its region,
  named by its title, `tabindex="-1"`, `preventScroll`), and a pop gives it back to the control that pushed.
  ‹, Esc and the back gesture are the sheet's (its `onback`): the caller pops its own stack there.
-->
<script lang="ts" generics="T extends { readonly key: string; readonly title: string }">
  import { tick, untrack, type Snippet } from 'svelte';
  import { motionAllowed, motionToken } from '../motion/allowed.ts';
  import { touchPress, touchRelease } from '../sounds/touch.ts';
  import { durationMs, scrollShift, stackChange, stackMotion, type PageMotion, type StackChange } from './page-stack.ts';
  import './page-stack.css';

  interface Props {
    pages: readonly T[];
    page: Snippet<[T]>;
    class?: string;
  }

  let { pages, page, class: className = '' }: Props = $props();

  /** The stack as drawn (it follows `pages` once a change has been read). */
  let shown: readonly T[] = $state.raw(untrack(() => [...pages]));
  /** A page that left the stack, drawn while it slides away. */
  let leaving: T | null = $state.raw(null);
  /** During a push, the page going under stays shown until the slide ends. */
  let under: string | null = $state(null);
  let moving = $state(false);
  let root: HTMLDivElement | undefined = $state();

  const top = $derived(shown.at(-1)?.key ?? null);
  const drawn = $derived(leaving !== null && !shown.some((p) => p.key === leaving?.key) ? [...shown, leaving] : shown);

  const els = new Map<string, HTMLElement>();
  /** Each page's scroll while it's under another. */
  const scrolls = new Map<string, number>();
  /** The control that pushed the page over each page (a pop gives it the focus back). */
  const returns = new Map<string, HTMLElement>();
  let running: Animation[] = [];
  let generation = 0;

  $effect(() => {
    const next = [...pages];
    untrack(() => void change(next));
  });

  function register(node: HTMLElement, key: string): { destroy(): void } {
    els.set(key, node);
    return {
      destroy() {
        if (els.get(key) === node) els.delete(key);
      },
    };
  }

  /** The nearest ancestor that scrolls (the sheet's body). */
  function scrollerOf(el: Element | undefined): HTMLElement | null {
    let here = el?.parentElement ?? null;
    while (here !== null) {
      const { overflowY } = getComputedStyle(here);
      if (overflowY === 'auto' || overflowY === 'scroll') return here;
      here = here.parentElement;
    }
    return null;
  }

  /** Every running slide ends where it is, and what it kept drawn goes. */
  function settle(): void {
    for (const animation of running) animation.cancel();
    running = [];
    leaving = null;
    under = null;
    moving = false;
  }

  function play(el: Element, motion: PageMotion): Animation {
    return el.animate(motion.keyframes, { duration: motion.durationMs, easing: motion.easing, fill: 'both' });
  }

  /** The sheet's title (and its ‹ on a first push) come in with the page. */
  function chrome(kind: Exclude<StackChange, 'none'>, reduced: boolean, firstPush: boolean): void {
    const sheet = root?.closest('.sheet');
    if (!sheet) return;
    const title = sheet.querySelector('.sheet__title');
    if (title) {
      const keyframes: Keyframe[] = reduced ? [{ opacity: 0 }, { opacity: 1 }] : [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }];
      running.push(title.animate(keyframes, { duration: reduced ? 160 : 200, easing: 'ease-out' }));
    }
    const back = firstPush && kind === 'push' ? sheet.querySelector('.sheet__back') : null;
    if (back) running.push(back.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' }));
  }

  async function change(next: readonly T[]): Promise<void> {
    const kind = stackChange(
      shown.map((p) => p.key),
      next.map((p) => p.key),
    );
    if (kind === 'none') {
      shown = next;
      return;
    }
    const mine = ++generation;
    settle();
    const scroller = scrollerOf(root);
    const from = shown.at(-1) ?? null;
    const fromScroll = scroller?.scrollTop ?? 0;
    if (from !== null) {
      scrolls.set(from.key, fromScroll);
      const active = document.activeElement;
      if (kind === 'push' && active instanceof HTMLElement && els.get(from.key)?.contains(active) === true) returns.set(from.key, active);
    }
    const kept = new Set(next.map((p) => p.key));
    for (const key of [...scrolls.keys()]) if (!kept.has(key)) scrolls.delete(key);
    for (const key of [...returns.keys()]) if (!kept.has(key)) returns.delete(key);
    const firstPush = shown.length === 1 && next.length === 2;
    leaving = kind === 'push' ? null : from;
    under = kind === 'push' ? (from?.key ?? null) : null;
    shown = next;
    await tick();
    if (mine !== generation) return;
    const to = next.at(-1);
    const incoming = to === undefined ? undefined : els.get(to.key);
    const outgoing = from === null ? undefined : els.get(from.key);
    if (scroller === null || root === undefined || to === undefined || incoming === undefined || outgoing === undefined) {
      settle();
      return;
    }
    scroller.scrollTop = kind === 'pop' ? (scrolls.get(to.key) ?? 0) : 0;
    const now = scroller.scrollTop;
    const reduced = !motionAllowed(root);
    const timing = {
      easeOut: motionToken(root, '--ease-out', 'cubic-bezier(0.2, 0.8, 0.2, 1)'),
      pageMs: durationMs(motionToken(root, '--dur-page', '340ms'), 340),
    };
    const motion = stackMotion(kind, reduced, timing, scrollShift(fromScroll, now), 0);
    moving = true;
    if (kind === 'push') touchRelease('drawerOpen');
    else if (kind === 'pop') touchPress('drawerClose');
    running = [play(incoming, motion.incoming), play(outgoing, motion.outgoing)];
    if (motion.veil !== null) {
      const veil = (motion.veil.on === 'incoming' ? incoming : outgoing).querySelector(':scope > .page-stack__veil');
      if (veil) running.push(play(veil, motion.veil.motion));
    }
    chrome(kind, reduced, firstPush);
    await Promise.allSettled(running.map((animation) => animation.finished));
    if (mine !== generation) return;
    settle();
    const back = kind === 'pop' ? returns.get(to.key) : undefined;
    if (back?.isConnected === true) back.focus({ preventScroll: true });
    else incoming.focus({ preventScroll: true });
    returns.delete(to.key);
  }
</script>

<div class="page-stack {className}" bind:this={root} data-moving={moving || undefined}>
  {#each drawn as item (item.key)}
    {@const isTop = item.key === top}
    <section
      class="page-stack__page"
      use:register={item.key}
      hidden={!(isTop || item.key === under || item.key === leaving?.key)}
      inert={!isTop}
      tabindex="-1"
      aria-label={item.title}
      data-page={item.key}
    >
      {@render page(item)}
      <div class="page-stack__veil" aria-hidden="true"></div>
    </section>
  {/each}
</div>
