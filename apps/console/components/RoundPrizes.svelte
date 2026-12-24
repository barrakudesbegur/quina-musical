<!--
  The prizes to announce for a round (the user's F53, F57, 30 Nov: no title): its table (PrizeList), and what to say at
  that moment (SayNow; the user, 17 Dec 2026). At an intro the prizes come first, with the sponsors to thank, then the
  words; in a Break the words come first, since the prizes wait for the intro. The night's first intro has both too long for
  one screen, so a switch shows one at a time: how to play and whom to thank at the Welcome, and with them the prizes,
  opened first, once the presenters go on to round 1. The first Quina of the
  card's other side opens with «Que girin el cartró» over everything. They scroll as one, and fade at the foot while
  there's more (list-fade). The same panel in the Break, for the round to come under the Break's time (F50),
  and at that round's intro, before its Shuffle, where it takes the whole column (F58: no tabs there); the round's name
  is the header's (F67). «Barreja» is the cluster's big button (F2). The Shuffle and the wait for the first song after it
  have no panel of their own: they look like the play screen (F60).
-->
<script lang="ts">
  import { getConsole } from '../context.ts';
  import { roundAt } from '../../../packages/ui/plan.ts';
  import { S } from '../strings.ts';
  import PrizeList from './PrizeList.svelte';
  import OpeningThanks from './OpeningThanks.svelte';
  import SayNow from './SayNow.svelte';
  import { turnTo } from '../logic/night-script.ts';
  import { FIRST_INTRO, turnCard } from '../script-text.ts';
  import SegmentedControl from '../../../packages/ui/components/SegmentedControl.svelte';
  import Icon from './Icon.svelte';
  import type { RoundKind } from '@quina/protocol';

  /** The round, and its kind when the plan lacks it (the intro's). */
  let { round, kind }: { round: number; kind?: RoundKind } = $props();

  const model = getConsole();
  const uid = $props.id();
  const intro = $derived(model.show.flow.scene === 'roundStart');
  /** Round 1's intro: how to play and the financial sponsors at the Welcome, then its prizes too. */
  const first = $derived(intro && round === 1);
  const welcome = $derived(intro && model.show.flow.intro?.welcome === true);
  type View = 'play' | 'thanks' | 'prizes';
  /** The tab picked at this step; each step opens on its own (Enrere brings the Welcome's back). */
  let picked = $state<{ welcome: boolean; view: View } | null>(null);
  const view = $derived<View>(picked?.welcome === welcome ? picked.view : welcome ? 'play' : 'prizes');
  const options = $derived<{ id: View; label: string; icon?: 'mic' | 'gift' }[]>(
    welcome
      ? [{ id: 'play', label: FIRST_INTRO.play }, { id: 'thanks', label: FIRST_INTRO.thanks }]
      : model.openingThanks.length
        ? [{ id: 'play', label: FIRST_INTRO.play }, { id: 'thanks', label: FIRST_INTRO.thanks }, { id: 'prizes', label: FIRST_INTRO.prizes }]
        : [{ id: 'play', label: FIRST_INTRO.play, icon: 'mic' }, { id: 'prizes', label: FIRST_INTRO.prizes, icon: 'gift' }],
  );
  const turned = $derived(intro ? turnTo(model.nightFacts, model.plan, round) : null);
</script>

<section class="panel round-prizes" aria-label={welcome ? S.roundStart.welcome : S.interval.prizes(S.round(roundAt(model.plan, round, kind), model.plan))} data-testid="round-prizes">
  {#if turned}<p class="turn-card" data-testid="turn-card"><Icon name="swap" /><span>{turnCard(turned)}</span></p>{/if}
  {#if first && (!welcome || model.openingThanks.length)}
    <SegmentedControl
      size="s"
      semantics="tabs"
      idPrefix="{uid}-view"
      label={FIRST_INTRO.label}
      {options}
      value={view}
      onchange={(id) => (picked = { welcome, view: id })}
    />
  {/if}
  {#key first ? view : round}
    <div class="read-out" role={first ? 'tabpanel' : undefined} aria-labelledby={first ? `${uid}-view-${view}` : undefined} data-moment={intro ? 'intro' : 'break'}>
      {#if !intro || (first && view === 'play')}<SayNow />{/if}
      {#if first && view === 'thanks'}<OpeningThanks names={model.openingThanks} />{/if}
      {#if !first || view === 'prizes'}<PrizeList {round} />{/if}
      {#if intro && !first}<SayNow />{/if}
    </div>
  {/key}
</section>
