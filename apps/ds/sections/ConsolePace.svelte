<!--
  B23 · StopSlider on its own, and the console's «Ritme» row and the menu's «Recuperar el show» box (3 Dec, Q35 and Q36), the app's own components on
  a ConsoleModel stand-in (ConsoleStub.svelte) with the demo fixtures' states (packages/ui/fixtures/states.ts), as
  ConsoleNow draws its compositions. Nothing is sent from the gallery. Captions in English with GLOSSARY.md's terms; the
  panels' words are Catalan. Console only.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import { formatResumeToken, type PaceInfo } from '@quina/protocol';
  import { flowOf } from '../../../packages/ui/flow.ts';
  import { FIXTURES, type FullState } from '../../../packages/ui/fixtures/states.ts';
  import { SAMPLE_PLAN } from '../../../packages/ui/fixtures/plan.ts';
  import PacePanel from '../../console/components/PacePanel.svelte';
  import ResumePanel from '../../console/components/ResumePanel.svelte';
  import ConsoleStub from './ConsoleStub.svelte';
  import StopSlider from '../../../packages/ui/components/StopSlider.svelte';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';

  const now = Date.now();

  /** A fixture's state at `now`, with `patch` over it, for a panel that may send (it is taken as sent, and nothing goes). */
  function stub(fixture: string, patch: Partial<FullState> = {}) {
    const script = FIXTURES[fixture]?.(now);
    if (!script) throw new Error(`ds: no fixture ${fixture}`);
    const state = { ...(script.state as FullState), ...patch };
    return { show: { state, flow: flowOf(state), now, demo: true }, plan: SAMPLE_PLAN, catalog: null, savedResume: null, can: () => true, act: () => null, resume: () => {} };
  }
  const play = FIXTURES.play?.(now).state as FullState;
  const pace = (over: Partial<PaceInfo>): Partial<FullState> => ({ pace: { ...play.pace, ...over } });

  const PACE = [
    { caption: '«Auto» on (navy), the night 6 min late: «↑ 6%» in gold; the handle at Auto’s exact Pace, 13,2 s (no snapping), the car’s icon, the mark in its dent; no ring with Auto on', model: stub('nightLate') },
    { caption: '«Auto» on, 3 min early: «↓ 5%» in cyan, the handle at 14,7 s', model: stub('nightEarly') },
    { caption: 'by hand on the walker (17 s): a white «Auto» still shows what it would do, a gold chip; the mark on the car (13,2 s), so the car is ringed', model: stub('nightHand') },
    { caption: 'by hand on the car: its ring under the handle, the mark just beside the dent', model: stub('nightHandCar') },
    { caption: 'by hand on a sub-step (19 s, not drawn): the handle between the turtle and the walker, showing the turtle (a tie goes to the slower stop)', model: stub('nightHandSub') },
    { caption: 'the Especial in Auto: the lock (never steered), the handle on the walker, its own 17 s', model: stub('nightEspecial') },
    { caption: 'the Especial by hand on the turtle: the walker ringed under the mark', model: stub('nightEspecialHand') },
    { caption: 'without the night’s target (no planned start): Auto reads the round’s own nudge, «↑ 5%»', model: stub('play') },
    { caption: 'a Pace by hand off every step (an older laptop’s 16 s): the handle between the walker and the car; ‹ › go to the next step either way', model: stub('play', pace({ sec: 16, firstPlaySec: 20.57, auto: false, nudge: 1, slotSec: 16 })) },
  ];

  // The generic StopSlider: four drawn stops, a sub-step between each two, the mark and its ring.
  let demo = $state(4);
  const DEMO_STOPS = [
    { value: 1, icon: 'snail' as const, label: 'Lent' },
    { value: 3, icon: 'person-walking' as const, label: 'Normal' },
    { value: 5, icon: 'car' as const, label: 'Ràpid' },
    { value: 7, icon: 'rocket' as const, label: 'Molt ràpid' },
  ];

  const token = { round: 4, kind: 'normal' as const, cardType: 'normal', shuffleSeed: 123456789, shuffleAttempts: 0, position: 17, lastSongId: 41, lineConfirmedFrom: null };
  const RESUME = [
    { caption: 'in play: the round’s code, hidden until «Mostra els codis»', model: stub('play', { resume: { ...token, text: formatResumeToken(token) } }) },
    { caption: 'in a Break: no code, the last round is over (Q36); a replacement laptop takes the night back from the cloud (the Mac app’s «Continua la partida», or Admin’s «Fes-la servir al portàtil»)', model: stub('interval') },
    { caption: 'after the night: no code', model: stub('after') },
  ];
</script>

{#snippet cell(caption: string, body: Snippet)}
  <figure class="ds-gallery__cell">
    <div class="ds-gallery__stage" lang="ca">{@render body()}</div>
    <figcaption>{caption}</figcaption>
  </figure>
{/snippet}

<section class="ds-gallery__section" aria-labelledby="cmp-stop-slider">
  <h2 id="cmp-stop-slider">B23 · StopSlider (19 Dec)</h2>
  <p class="ds-prose">
    A value picked on a rail of drawn stops: <code>[lead] [‹] rail [›]</code>, no frame. The stops are evenly spaced and
    the steps between them (not drawn) divide each gap, so the rail isn’t linear in value. A tap or a drag settles on the
    nearest step (a tie goes left) and is sent when the finger lifts; ‹ › and the arrow keys step. The handle, a white
    square the row’s buttons’ height with a V dent, sits at any value; the navy mark sits behind it, and with
    <code>ring</code> the stop it touches is ringed. Each pick ticks (the keypad’s <code>digit</code>); the handle and
    the mark glide when the value moves by itself (ANIMATIONS.md › <code>stop-glide</code>). The car is a Quina drawing.
    The other speed icons are from Lucide (ISC License, © Lucide Icons and Contributors).
  </p>
  <div class="ds-gallery__grid ds-pace__grid">
    {#snippet free()}
      <div class="ds-pace__panel">
        <StopSlider stops={DEMO_STOPS} steps={[1, 2, 3, 4, 5, 6, 7]} value={demo} mark={5.4} ring label="Velocitat" valueText={(v) => String(v)} lessLabel={() => 'Més lent'} moreLabel={() => 'Més ràpid'} onchange={(v) => (demo = v)}>
          {#snippet lead()}<MiniButton label="Auto" color="white" pressedColor="navy" onclick={() => (demo = 5.4)} />{/snippet}
        </StopSlider>
      </div>
    {/snippet}
    {@render cell('live: four stops, a sub-step between each two, the mark at 5,4 with its ring; tap, drag, ‹ › or the arrows', free)}
  </div>
</section>

<section class="ds-gallery__section" aria-labelledby="cmp-pace">
  <h2 id="cmp-pace">Console · «Ritme» and «Recuperar el show» (3 Dec; the slider 19 Dec)</h2>
  <p class="ds-prose">
    «Ritme» (Q35; the user’s approved console of 19 Dec): <code>[Auto] [‹] rail [›]</code>, the StopSlider. The stops,
    slow on the left: snail 30 s, turtle 21, walker 17, car 14, rocket 11; the sub-steps 25, 19 and 15 between them.
    A tap, a drag, ‹ › (or the laptop’s + and −) picks the Pace by hand, and it stays across rounds and Breaks until the
    presenters pick another or «Auto». «Auto» is navy when on, white when off, and always shows its recommendation (the
    night’s steering: «↑ 6%» late, «↓ 5%» early; the lock in the Especial and the Desgraciat). The mark is Auto’s exact
    Pace; the ring shows only by hand. Auto-advance («Avança sol») is the switch on Següent’s corner. The resume box
    (Q36) has a code only while a round is in play.
  </p>

  <h3>«Ritme» (PacePanel)</h3>
  <div class="ds-gallery__grid ds-pace__grid">
    {#each PACE as s (s.caption)}
      {#snippet b()}<div class="ds-pace__panel"><ConsoleStub model={s.model}><PacePanel /></ConsoleStub></div>{/snippet}
      {@render cell(s.caption, b)}
    {/each}
  </div>

  <h3>«Recuperar el show» (the menu’s ResumePanel)</h3>
  <div class="ds-gallery__grid ds-pace__grid">
    {#each RESUME as s (s.caption)}
      {#snippet b()}<div class="ds-pace__menu"><ConsoleStub model={s.model}><ResumePanel /></ConsoleStub></div>{/snippet}
      {@render cell(s.caption, b)}
    {/each}
  </div>
</section>

<style>
  @layer app {
  /* The Pace panel at about the tablet's column (589 px at 1180 × 820) */
  .ds-pace__grid {
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 37rem), 1fr));
  }

  .ds-pace__panel {
    max-inline-size: 36.75rem;
  }

  /* The menu's column */
  .ds-pace__menu {
    max-inline-size: 24rem;
  }
  }
</style>
