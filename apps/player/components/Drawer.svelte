<script lang="ts" module>
  import type { Snippet } from 'svelte';
  // Where a drawer sits in the stack: set by App's DrawerFrame (logic/drawers.ts), or by the drawer whose content
  // opened it (the QR camera over the pad).
  import type { DrawerOrigin } from '../logic/drawers.ts';
  export interface DrawerPlace {
    /** How many drawers lie over this one (0: it's the top one). */
    depth: number;
    /** Another drawer lies under this one: "‹" closes this one, ✕ closes them all. */
    stacked: boolean;
    origin: DrawerOrigin;
    closeAll: (() => void) | null;
    /** The drawer here is open, starts to leave, or is gone: the one under it steps back, and forward again as this
     *  one starts to leave (`drawer-stack`, 27 Nov: the reverse of the step back, not after it). */
    here: (state: 'open' | 'leaving' | 'gone') => void;
    /** What floats over the top drawer (the live order pill, UX.md § 5.2), for the top drawer only. */
    floating?: Snippet | undefined;
  }
  export const DRAWER_PLACE = Symbol('drawer-place');
</script>

<script lang="ts">
  // A drawer (D73, D87: the J2 look): the design system's Sheet (packages/ui/components, C3), placed in the app's stack
  // by DrawerFrame (logic/drawers.ts): its depth, its corner, whether one lies under it ("‹" closes this one, ✕ them
  // all). The motion, the drag and the dismissal are the Sheet's (ANIMATIONS.md `drawer-*`). The top drawer of the
  // app's stack draws what floats over it (the live order pill: the user, 4 Dec, "The pill should not hide when a
  // drawer is opened"), inside its dialog, so the pill is a part of the modal sheet and still takes taps; the sheet keeps
  // its bottom clear for it (`--sheet-floor`). `canClose` lets the
  // content hold it open first (the pad asks before leaving with a number typed); it gets the way to go on closing.
  // A drawer opened from this one's content (the QR camera over the pad, `qr-scan`) stacks on it: this one steps back
  // while it's open and forward as it starts to leave. It is a step of this drawer, not a level of the app's stack
  // (§8 Y3): it shows no ‹, and every way of closing it (✕, Esc or the back gesture, a drag) closes only it.
  import { getContext, onDestroy, setContext } from 'svelte';
  import { setDrawerCover } from './drawer-cover.ts';
  import Sheet from '../../../packages/ui/components/Sheet.svelte';
  import { S } from '../strings.ts';

  let {
    title,
    name,
    open = $bindable(true),
    onclose,
    onleaving,
    canClose,
    onback,
    drag = 'free',
    footer,
    children,
  }: {
    title: string;
    name: string;
    /** Set false to close it with its motion and no sound (the app's own close: a QR found). */
    open?: boolean;
    onclose: () => void;
    /** It starts to leave, any way (its own close, ✕ for the stack, a drag): before the slide, unlike `onclose`. */
    onleaving?: (() => void) | undefined;
    canClose?: (proceed: () => void) => boolean;
    /** A step inside the drawer to go back from: "‹", Esc and the back gesture do this instead. */
    onback?: (() => void) | undefined;
    /** 'stiff' while it holds a form (§8 Y3): a strong rubber band, and only a long pull closes it (`drawer-drag`). */
    drag?: 'free' | 'stiff';
    /** The sheet's sticky footer (the bar drawer's cart bar or pay area). */
    footer?: Snippet | undefined;
    children: Snippet;
  } = $props();

  const outer = getContext<DrawerPlace | undefined>(DRAWER_PLACE);
  const place: DrawerPlace = outer ?? { depth: 0, stacked: false, origin: 'bottom', closeAll: null, here: () => {} };
  let sheet: Sheet | undefined = $state();
  /** A drawer opened from this one's content lies over it. */
  let covered = $state(false);
  setContext<DrawerPlace>(DRAWER_PLACE, {
    depth: 0,
    stacked: false,
    origin: 'bottom',
    closeAll: null,
    here: (state) => (covered = state === 'open'),
  });
  // Its content hears whether a drawer lies over this one (a value behind the table map waits for it to leave).
  setDrawerCover({
    get covered() {
      return place.depth > 0 || covered;
    },
  });

  place.here('open');
  onDestroy(() => place.here('gone'));

  function gone(): void {
    place.here('gone');
    onclose();
  }

  /** Closes it the way its ✕ does, with its motion and sound (the pad's «Fet»): the stack with it when it's stacked. */
  export function dismiss(): void {
    sheet?.requestClose(place.stacked && place.closeAll ? 'all' : 'self');
  }

  /** ✕ on a stacked drawer: this one goes, then the ones under it (the app's stack). */
  const closeAll = $derived(place.stacked && place.closeAll ? () => (gone(), place.closeAll?.()) : null);
  /** The pill over this drawer: the stack's top drawer only, never while one of its own lies over it. */
  const floating = $derived(place.depth === 0 && !covered ? place.floating : undefined);
</script>

<Sheet
  bind:this={sheet}
  bind:open
  class="drawer drawer--{name}"
  data-floating={floating ? 'pill' : undefined}
  {title}
  origin={place.origin}
  depth={place.depth > 0 || covered ? 'under' : 'top'}
  back={place.stacked}
  {onback}
  {drag}
  {canClose}
  onclose={gone}
  onleave={(which) => {
    if (which === 'self') place.here('leaving');
    onleaving?.();
  }}
  {closeAll}
  closeLabel={S.close}
  backLabel={S.back}
  {footer}
>
  {@render children()}
  {#if floating}{@render floating()}{/if}
</Sheet>
