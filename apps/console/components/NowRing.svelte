<!--
  The ring next to "Ara sona" (the Consola-Anell board): the console's recipe over the generic Ring (E1). The show
  state comes from logic/now-ring.ts; ring-looks.ts says how each one looks (an orange ring emptying to the next
  auto-advance, the last seconds red with a halo, the turning dashes round the seconds to a Spin's landing, the
  Suspense's gold ring with the drum, the breathing «press Següent» disc, a Hold's full ring with the pause sign, a
  Check's disc, the Pause's hazard stripes), and the corner badge names the mode. At its bottom-right, while a song plays
  and no Spin runs yet, «+7 s»: how long the coming Spin will last (the user's F17, 29 Nov; RingView.spinSec). When the
  Spin starts, that «+7 s» flies into the centre and is the countdown from there (`ring-spin-in`, ring-spin-in.ts).
  This file keeps the words (the timer's spoken label and the numbers) and that move.
-->
<script lang="ts">
  import { untrack } from 'svelte';
  import Ring from '../../../packages/ui/components/Ring.svelte';
  import type { Box } from '../logic/next-to-now.ts';
  import type { RingView } from '../logic/now-ring.ts';
  import { RING_BADGES, RING_LOOKS } from '../ring-looks.ts';
  import { boxOf, flyIn } from '../ring-spin-in.ts';
  import { S } from '../strings.ts';

  let { view }: { view: RingView } = $props();

  const L = S.nowPlaying.ring.label;
  const A = S.nowPlaying.ring.spinAhead;
  const seconds = $derived(view.countdown && !view.countdown.done ? view.countdown.secondsLeft : null);
  const label = $derived.by(() => {
    switch (view.state) {
      case 'auto':
      case 'autoLast':
        return seconds === null ? L.waiting : L.auto(seconds);
      case 'spinning':
        return L.spinning(seconds);
      case 'suspense':
        return L.suspense(seconds);
      case 'talk':
      case 'stay':
        return L.held;
      case 'finaleWinner':
        return S.finale.ringLabel;
      default:
        return L[view.state];
    }
  });
  const spoken = $derived(view.spinSec === null ? label : `${label}. ${A.label(view.spinSec)}`);
  const counting = $derived(view.state === 'auto' || view.state === 'autoLast' || view.state === 'suspense');

  // ring-spin-in: where «+7 s» stood as the Spin starts, measured before the screen changes; the new centre flies in
  // from there once it's drawn.
  let root = $state<HTMLElement | null>(null);
  let corner = $state<HTMLElement | null>(null);
  let from: Box | null = null;
  let was: RingView['state'] | null = null;
  $effect.pre(() => {
    const state = view.state;
    untrack(() => {
      if (state === 'spinning' && was !== null && was !== 'spinning' && corner) from = boxOf(corner);
      was = state;
    });
  });
  $effect(() => {
    if (view.state !== 'spinning') return;
    untrack(() => {
      const start = from;
      from = null;
      const centre = root?.querySelector<HTMLElement>('.ring__centre');
      if (start && centre) flyIn(centre, start);
    });
  });
</script>

<span class="now-ring" bind:this={root} data-ring-state={view.state}>
  <Ring
    {...RING_LOOKS[view.state]}
    progress={counting && view.countdown ? view.countdown.remaining : null}
    value={seconds === null ? null : String(seconds)}
    unit=" s"
    badge={view.badge ? RING_BADGES[view.badge] : null}
    label={spoken}
    faceKey={view.state}
  />
  {#if view.spinSec !== null}
    <span class="now-ring__spin" bind:this={corner} data-testid="spin-ahead" aria-hidden="true">{A.value(view.spinSec)}<span class="now-ring__unit">{A.unit}</span></span>
  {/if}
</span>
