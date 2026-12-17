<script lang="ts">
  // The Order page while Bizum's request waits in the player's bank app (P6; UX.md § 4.7; ANIMATIONS.md › Ordering
  // `bizum-ring`, `bizum-clock`, `bizum-help`): the phone ringing on its gold disc, «Accepta el Bizum» with what to do,
  // Bizum's time left counting down, and the number it went to. «No m'arriba» opens what to check and the ways out
  // (`help`: PayOrder's number, «Tornar a enviar» and «Pagar amb targeta»). Nothing here polls: the page does.
  import { slide, type TransitionConfig } from 'svelte/transition';
  import { cubicOut } from 'svelte/easing';
  import { untrack, type Snippet } from 'svelte';
  import TextLink from '../../../../packages/ui/components/TextLink.svelte';
  import Icon from '../../../../packages/ui/icons/Icon.svelte';
  import { motionAllowed } from '../../../../packages/ui/motion/allowed.ts';
  import { clockText, minutesToSay, secondsLeft } from '../logic/bank-pay.ts';
  import { O } from '../strings.ts';

  interface Props {
    deadlineMs: number;
    /** The page's clock, a second at a time. */
    nowMs: number;
    /** «600 00 00 01», or null: this phone doesn't keep it any more. */
    phone: string | null;
    /** «No m'arriba» is open. */
    helpOpen: boolean;
    onhelp: () => void;
    help: Snippet;
  }

  let { deadlineMs, nowMs, phone, helpOpen, onhelp, help }: Props = $props();
  const uid = $props.id();
  const left = $derived(secondsLeft(deadlineMs, nowMs));
  const minutes = $derived(minutesToSay(left));
  /** Screen readers hear the minutes as they change, never the first one (the page has just said what to do). */
  const firstMinutes = untrack(() => minutes);
  const said = $derived(minutes === null || minutes === firstMinutes ? '' : O.bizumMinutesLeft(minutes));

  function opening(node: Element): TransitionConfig {
    return motionAllowed(node) ? slide(node, { duration: 220, easing: cubicOut }) : { duration: 160, css: (t) => `opacity: ${t.toFixed(3)}` };
  }
</script>

<section class="bizum-wait" aria-labelledby="{uid}-title" data-testid="bizum-wait">
  <span class="bizum-wait__disc" aria-hidden="true"><span class="bizum-wait__phone"><Icon name="phone" alone /></span></span>
  <h3 class="bizum-wait__title" id="{uid}-title">{O.bizumAccept}</h3>
  <p class="bizum-wait__how">{O.bizumAcceptHow}</p>
  <p class="bizum-wait__clock" aria-hidden="true" data-testid="bizum-clock">{O.bizumTimeLeft(clockText(left))}</p>
  <p class="visually-hidden" role="status">{said}</p>
  {#if phone !== null}<p class="bizum-wait__to" data-testid="bizum-sent-to">{O.bizumSentTo(phone)}</p>{/if}
  <TextLink label={O.bizumMissing} aria-expanded={helpOpen} aria-controls="{uid}-help" data-testid="bizum-missing" onclick={onhelp} />
  <div class="bizum-wait__help" id="{uid}-help">
    {#if helpOpen}
      <div class="bizum-wait__help-in" transition:opening>
        <p class="bizum-wait__help-text">{O.bizumMissingHelp}</p>
        {@render help()}
      </div>
    {/if}
  </div>
</section>

<style>
  @layer app {
    .bizum-wait {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      justify-items: center;
      gap: var(--space-2);
      text-align: center;
    }

    .bizum-wait p {
      margin: 0;
    }

    .bizum-wait__disc {
      display: grid;
      place-items: center;
      inline-size: 6rem;
      block-size: 6rem;
      margin-block-end: var(--space-2);
      border-radius: 50%;
      background: var(--color-gold);
      box-shadow: 0 5px 0 var(--color-gold-edge);
      color: var(--color-ink);
    }

    .bizum-wait__phone {
      display: grid;
      place-items: center;
    }

    .bizum-wait__phone :global(.icon) {
      inline-size: 3rem;
      block-size: 3rem;
    }

    .bizum-wait__title {
      margin: 0;
      color: var(--color-snow);
      font-family: var(--font-display);
      font-size: 2.25rem;
      font-weight: var(--font-weight-strong);
      line-height: 1;
      text-transform: uppercase;
      text-wrap: balance;
      -webkit-text-stroke: var(--title-stroke-sm, 4px) var(--color-ink);
      paint-order: stroke fill;
      text-shadow: var(--title-drop-sm, 0 3px 0 var(--color-ink));
    }

    .bizum-wait__how {
      font-size: var(--text-lg, 1.125rem);
      font-weight: 800;
      line-height: 1.3;
      text-wrap: balance;
    }

    .bizum-wait__clock {
      margin-block-start: var(--space-1);
      color: var(--color-gold);
      font-size: 1.5rem;
      font-weight: 900;
      font-variant-numeric: tabular-nums;
      line-height: 1.2;
    }

    .bizum-wait__to {
      color: var(--color-text-muted);
      font-size: var(--text-sm);
      font-weight: 800;
      font-variant-numeric: tabular-nums;
    }

    .bizum-wait__help {
      inline-size: 100%;
      text-align: start;
    }

    .bizum-wait__help-in {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-3);
    }

    .bizum-wait__help-text {
      font-size: var(--text-md, 1rem);
      font-weight: 700;
      line-height: 1.4;
      text-wrap: pretty;
    }

    @media (prefers-reduced-motion: no-preference) {
      /* bizum-ring: the phone rings twice, then rests, every 1.6 s, until it's accepted (as the pill's card icon swings). */
      :global(.player[data-motion='full']) .bizum-wait__phone {
        animation: bizum-ring 1600ms ease-in-out infinite;
      }

      :global(.player[data-motion='full']) .bizum-wait__disc {
        animation: bizum-disc-in 300ms var(--ease-bounce) backwards;
      }
    }

    @keyframes bizum-ring {
      0%,
      60%,
      100% {
        rotate: 0deg;
      }
      10%,
      30%,
      50% {
        rotate: -9deg;
      }
      20%,
      40% {
        rotate: 9deg;
      }
    }

    @keyframes bizum-disc-in {
      from {
        scale: 0.6;
      }
    }
  }
</style>
