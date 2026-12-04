<!--
  A5 · CornerButton: one of the phone's two corner discs, «Info» (bottom left) and «Barra» (bottom right), each
  opening its drawer (components-v2.md § 2 › A5; apps/player/ordering/COMPONENTS.md § 2). Always floating (D189), so
  round; a quarter of the disc shows in the screen's corner (style B, D87: the paper disc at 80 % with the home blurred
  behind it). Props: `side` (which corner, and so which quarter shows), `label` (visible: the name), `icon` (a sticker
  icon by its drawing: `gift`, `alarm-clock`, `glass-straw`), `expanded` (its drawer is open: aria-expanded), `sound`
  (the corner's), `badge` (a NumberDisc on the disc's edge towards the screen's centre: `text`, `color`, an `icon`, a
  running `ring`; null: none; xs for a lone figure, s for a number or a figure with its icon) and `kick` (a counter: each change plays `corner-ready` once; a mount never does). The
  badge never covers the label, and is the caller's to say in `aria-label` (with the state, UX.md § 5.1). It opens a
  dialog, so the page's touch delegate plays no release (drawer-open's sound takes its place). No `hidden` prop (D-b):
  the home leaves it out with {#if}.
  Its press is `corner-press` (ANIMATIONS.md): the disc dips and springs back with --ease-kick, the sticker tilts 4°
  further. The badge: `corner-badge` (it pops out of the edge, a new count rolls and pops, it shrinks away),
  `corner-live` (its running ring), `corner-ready` (the kick: the badge flips like paper to its new look at the
  midpoint, the disc springs, the sticker wiggles). Placement: fixed to its corner of the page's column
  (`--corner-button-column`, the full width by default), centred on it; `--corner-button-size` is the disc (14rem).
-->
<script lang="ts" module>
  import type { IconName } from './types.ts';

  /** The badge on the corner's disc (a NumberDisc). */
  export interface CornerBadge {
    readonly text: string;
    readonly color: 'orange' | 'green' | 'snow';
    readonly icon?: IconName | null;
    readonly ring?: 'running' | null;
  }
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import type { HTMLButtonAttributes } from 'svelte/elements';
  import StickerIcon, { type StickerIconName } from '../icons/StickerIcon.svelte';
  import { motionAllowed, motionToken } from '../motion/allowed.ts';
  import NumberDisc from './NumberDisc.svelte';
  import type { UiSound } from './types.ts';
  import './corner-button.css';

  type Props = Omit<HTMLButtonAttributes, 'children' | 'class'> & {
    side: 'left' | 'right';
    label: string;
    icon: StickerIconName;
    expanded?: boolean;
    sound?: UiSound | null;
    badge?: CornerBadge | null;
    kick?: number;
    class?: string;
  };

  let { side, label, icon, expanded = false, sound = 'corner', badge = null, kick = 0, class: className = '', ...rest }: Props = $props();

  /** The corner-badge and corner-ready timings (ANIMATIONS.md › Ordering). */
  const BADGE = { in: 300, pop: 200, out: 160, flip: 240, spring: 360, wiggle: 500, after: 200, fade: 160 } as const;

  let root: HTMLButtonElement | undefined = $state();
  let holder: HTMLSpanElement | undefined = $state();
  let sticker: HTMLSpanElement | undefined = $state();
  /** The badge drawn: it lags `badge` while a flip shows the old look, or while the last one shrinks away. */
  let shown: CornerBadge | null = $state.raw(null);
  let last: { badge: CornerBadge | null; kick: number } | null = null;
  let pending: ReturnType<typeof setTimeout> | null = null;

  /** A lone figure (the cart's count, «!») on the small disc; an order's number, or a figure with its icon, on the
   *  bigger one, so the number the bar calls out reads from arm's length. */
  const badgeSize = (b: CornerBadge): 'xs' | 's' => (b.icon !== undefined && b.icon !== null) || Array.from(b.text).length > 1 ? 's' : 'xs';

  $effect(() => {
    const next = badge;
    const now = kick;
    untrack(() => {
      follow(next, now);
    });
  });

  /** The badge to draw for a new `badge` or `kick`, and its motion (corner-badge, corner-ready). */
  function follow(next: CornerBadge | null, now: number): void {
    const before = last;
    last = { badge: next, kick: now };
    if (pending !== null) clearTimeout(pending);
    pending = null;
    if (before === null) {
      shown = next;
      return;
    }
    const el = root;
    const moving = el !== undefined && motionAllowed(el);
    if (now !== before.kick) {
      ready(next, moving);
      return;
    }
    if (next === null) {
      if (shown === null) return;
      // corner-badge, out: it shrinks to nothing, then goes.
      if (moving && holder) {
        holder.animate([{ scale: 1 }, { scale: 0 }], { duration: BADGE.out, easing: motionToken(holder, '--ease-in', 'ease-in'), fill: 'forwards' });
        pending = setTimeout(() => (shown = null), BADGE.out);
      } else shown = null;
      return;
    }
    const was = shown;
    shown = next;
    if (!moving) return;
    queueMicrotask(() => {
      if (!holder) return;
      const bounce = motionToken(holder, '--ease-bounce', 'ease-out');
      // corner-badge, in: it pops out of the disc's edge from its own centre; a new count pops (its digits roll).
      if (was === null) holder.animate([{ scale: 0 }, { scale: 1 }], { duration: BADGE.in, easing: bounce });
      else if (was.text !== next.text) holder.animate([{ scale: 1.15 }, { scale: 1 }], { duration: BADGE.pop, easing: bounce });
    });
  }

  /** corner-ready: the badge squeezes flat like paper and opens on its new look; then the disc springs and the sticker
   *  wiggles, once. Reduced motion: the new look crossfades in. */
  function ready(next: CornerBadge | null, moving: boolean): void {
    if (!moving || !holder || !root) {
      shown = next;
      holder?.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: BADGE.fade });
      return;
    }
    holder.animate([{ scale: '1 1' }, { scale: '0 1', offset: 0.5 }, { scale: '1 1' }], { duration: BADGE.flip, easing: motionToken(holder, '--ease-out', 'ease-out') });
    pending = setTimeout(() => (shown = next), BADGE.flip / 2);
    // corner-press's spring with no dip: out to 1.08, then back on the spring.
    const bounce = motionToken(root, '--ease-bounce', 'ease-out');
    root.animate([{ scale: 1, easing: motionToken(root, '--ease-out', 'ease-out') }, { scale: 1.08, offset: 0.25, easing: bounce }, { scale: 1 }], { duration: BADGE.spring, delay: BADGE.after });
    sticker?.animate([{ rotate: '0deg' }, { rotate: '-6deg' }, { rotate: '6deg' }, { rotate: '-6deg' }, { rotate: '6deg' }, { rotate: '0deg' }], {
      duration: BADGE.wiggle,
      delay: BADGE.after,
      easing: 'ease-in-out',
    });
  }

  $effect(() => () => {
    if (pending !== null) clearTimeout(pending);
  });
</script>

<button
  bind:this={root}
  {...rest}
  type="button"
  class="corner-button {className}"
  data-side={side}
  data-anim="corner-press"
  data-touch={sound ?? 'none'}
  aria-haspopup="dialog"
  aria-expanded={expanded}
>
  <span class="corner-button__in"
    ><span class="corner-button__sticker" bind:this={sticker}><StickerIcon name={icon} /></span><span class="corner-button__label">{label}</span></span
  >
  {#if shown}
    <span class="corner-button__badge" bind:this={holder} data-anim="corner-badge" aria-hidden="true">
      <NumberDisc value={shown.text} color={shown.color} size={badgeSize(shown)} icon={shown.icon ?? null} ring={shown.ring ?? null} />
    </span>
  {/if}
</button>
