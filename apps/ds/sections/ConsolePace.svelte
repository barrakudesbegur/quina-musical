<!--
  The console's «Ritme» panel and the menu's «Recuperar el show» box (3 Dec, Q35 and Q36), the app's own components on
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
    { caption: '«Auto» (pressed green): the show plays the recommended Pace, raised green on «Ràpid» (it may change by itself), and bends it to recover the Schedule (the orange notice)', model: stub('play') },
    { caption: 'a Pace picked by hand (here in the Break, then kept by the next round’s Shuffle): pressed gold, «Auto» at rest; it stays until changed, never bent', model: stub('play', pace({ sec: 22, firstPlaySec: 34.57, auto: false, nudge: 1, slotSec: 22 })) },
    { caption: 'a Pace by hand between the presets (− / +): no preset lit, its seconds named beside the label', model: stub('play', pace({ sec: 16, firstPlaySec: 25.14, auto: false, nudge: 1, slotSec: 16 })) },
    { caption: '«Auto» with nothing to recover: no notice', model: stub('play', pace({ nudge: 1, slotSec: 14 })) },
    { caption: 'in a Break, at the left column’s foot under the next round’s prizes (and so at its intro): the Pace that round starts with; no recovery notice out of play, nothing runs to recover', model: stub('interval') },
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

<section class="ds-gallery__section" aria-labelledby="cmp-pace">
  <h2 id="cmp-pace">Console · «Ritme» and «Recuperar el show» (3 Dec)</h2>
  <p class="ds-prose">
    «Ritme» (Q35): «Auto» is the picker’s first option, the show’s own Pace. Any preset, or − / + (also the laptop’s + and −
    keys), picks the Pace by hand, and it stays across rounds and Breaks until the presenters pick another or «Auto»;
    «Bloquejar» is gone. It shows in play, at the doors, in a Break and at a round’s intro. The Pace in
    use has two looks: pressed gold when picked by hand, raised green (as «Auto» is) when Auto plays it. Auto-advance is
    «Avança sol», on the right with HOME. The resume box (Q36) has a code only while a round is in play.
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
