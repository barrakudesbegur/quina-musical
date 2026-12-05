<!--
  G6 · NumberDisc: a big number on a paper disc: the order number on the Order page and the OrderCard, and the corner's
  badge (apps/player/ordering/COMPONENTS.md). Props say what it draws: `value` (Londrina capitals; a new value rolls,
  RollingNumber; `null` shows «··» spinning slowly, never a made-up number), `color` (the disc's fill: snow, the paper,
  with ink figures; green, orange or slate with white figures and the ink outline; each with its own 3D edge), `size`
  (xs 24 px, the badge; s 40 px; l 96 px; xl 30 % of its column, the Order page; xs and s draw their figures in
  Londrina's regular cut, the big ones in its 900: the user, 5 Dec 2026, "the number in bold is hard to read on that
  font when small"), `icon` (a small icon before the number: ✓ on the ready badge; with `value` '' the icon alone, the
  figures' size, in place of a number there isn't yet: the bank card while an order is to pay, never a «!»), `ring` ('running': CardCell's orange dashes run round it, one gap out), `reveal` (a
  counter: each change plays `order-number` once for the value showing; a mount never does).
  `order-number` (ANIMATIONS.md › Ordering): the disc pops in; each digit spins down a strip of digits and lands on its
  own, the left one first, 90 ms apart, decelerating like the drum and settling with the spring; as the last lands the
  disc slams and confetti bursts out of it over the whole screen (motion/confetti-burst.ts, canvas-confetti; the user,
  4 Dec: "it is tiny. please use a proper confeti/particle library"). Reduced motion: the number fades in, no confetti.
-->
<script lang="ts">
  import { tick } from 'svelte';
  import Icon from '../icons/Icon.svelte';
  import { motionAllowed, motionToken } from '../motion/allowed.ts';
  import { spinStrip } from './rolling-number.ts';
  import RollingNumber from './RollingNumber.svelte';
  import type { IconName } from './types.ts';
  import './number-disc.css';

  interface Props {
    value: string | null;
    color?: 'snow' | 'green' | 'orange' | 'slate';
    size?: 'xs' | 's' | 'l' | 'xl';
    icon?: IconName | null;
    ring?: 'running' | null;
    reveal?: number;
    class?: string;
  }

  let { value, color = 'snow', size = 'l', icon = null, ring = null, reveal = 0, class: className = '' }: Props = $props();

  /** The reveal's timings (ANIMATIONS.md › Ordering `order-number`). */
  const REVEAL = { pop: 360, spin: 900, land: 200, stagger: 90, slam: 200, steps: 12 } as const;
  /** A strip's row, in em (number-disc.css › --disc-row). */
  const ROW_EM = 1.6;

  let disc: HTMLSpanElement | undefined = $state();
  /** While the reveal runs: each character's strip, the target at its top. */
  let strips: string[][] | null = $state(null);
  const columns: HTMLSpanElement[] = $state([]);
  let seen: number | null = null;
  let stop: (() => void) | null = null;

  $effect(() => {
    const now = reveal;
    if (seen === null || now === seen) {
      seen = now;
      return;
    }
    seen = now;
    const shown = value;
    if (shown === null || !disc) return;
    void play(disc, shown);
  });

  $effect(() => () => stop?.());

  async function play(root: HTMLSpanElement, text: string): Promise<void> {
    stop?.();
    if (!motionAllowed(root)) {
      root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: motionToken(root, '--ease-out', 'ease-out') });
      return;
    }
    // The confetti's module loads while the digits spin, so the slam's frame only fires it.
    const confetti = import('../motion/confetti-burst.ts');
    const chars = Array.from(text);
    strips = chars.map((c, i) => spinStrip(c, REVEAL.steps + 2 * i));
    await tick();
    const bounce = motionToken(root, '--ease-bounce', 'ease-out');
    const running: Animation[] = [root.animate([{ scale: 0.4 }, { scale: 1 }], { duration: REVEAL.pop, easing: bounce })];
    const glide = (REVEAL.spin - REVEAL.land) / REVEAL.spin;
    columns.slice(0, chars.length).forEach((column, i) => {
      const m = (strips?.[i]?.length ?? 1) - 1;
      if (m === 0) return;
      running.push(
        column.animate(
          [
            { translate: `0 ${String(-m * ROW_EM)}em`, easing: 'cubic-bezier(0.15, 0.85, 0.25, 1)' },
            { offset: glide, translate: `0 ${String(-ROW_EM)}em`, easing: bounce },
            { translate: '0 0' },
          ],
          { duration: REVEAL.spin, delay: i * REVEAL.stagger, fill: 'backwards' },
        ),
      );
    });
    const landed = (chars.length - 1) * REVEAL.stagger + REVEAL.spin;
    running.push(root.animate([{ scale: 1.12 }, { scale: 1 }], { duration: REVEAL.slam, delay: landed, easing: bounce }));
    // The slam: the confetti bursts out of the disc over the whole screen, and flies on by itself.
    const burst = setTimeout(() => void confetti.then(({ burstFrom }) => burstFrom(root, 'big')), landed);
    const done = setTimeout(() => {
      strips = null;
    }, landed + REVEAL.slam);
    stop = () => {
      clearTimeout(burst);
      clearTimeout(done);
      for (const a of running) a.cancel();
      strips = null;
      stop = null;
    };
  }
</script>

<span
  bind:this={disc}
  class="number-disc {className}"
  data-color={color}
  data-icon-only={(icon !== null && value === '') || undefined}
  data-size={size}
  data-running={ring === 'running' || undefined}
  data-waiting={value === null || undefined}
  data-anim="order-number"
>
  <span class="number-disc__face">
    {#if icon}<span class="number-disc__icon" aria-hidden="true"><Icon name={icon} alone outline={value === '' && color !== 'snow'} /></span>{/if}
    {#if value === null}
      <span class="number-disc__spin" aria-hidden="true">
        {#each [0, 1] as i (i)}<span class="number-disc__col"><span class="number-disc__strip number-disc__strip--wait" style:--wait-order={i}><span class="number-disc__dot"></span><span class="number-disc__dot"></span></span></span>{/each}
      </span>
    {:else if strips}
      <span class="visually-hidden">{value}</span>
      <span class="number-disc__spin" aria-hidden="true">
        {#each strips as strip, i (i)}
          <span class="number-disc__col"><span class="number-disc__strip" bind:this={columns[i]}>{#each strip as digit, k (k)}<span>{digit}</span>{/each}</span></span>
        {/each}
      </span>
    {:else if value !== ''}
      <RollingNumber {value} />
    {/if}
  </span>
  {#if ring === 'running'}<svg class="number-disc__ring" aria-hidden="true" focusable="false"><circle pathLength="100" /></svg>{/if}
</span>
