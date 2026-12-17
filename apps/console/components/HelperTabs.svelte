<!--
  The helpers under the scene (D170, D187; the Consola-Pestanyes-Noves board): Estat (the round's state, always
  visible), Cerca (a song or a card, private), Futur (the crystal ball, private, behind «Mirar el futur»), Premis
  (this round's prizes, and the special round's rules) and Efectes (the sound pad). In the Desgraciat round Dempeus (the cards
  still standing, private) takes Estat's place, and is selected as the round starts (the Consola-Desgraciat-Final
  board). The selected tab, the Futur's reveal and the search are this device's own, kept in the model so they survive
  a Check. While a tab needs the songs to come (Cerca, the revealed Futur), they are asked for here, again after each
  landing. While Cerca's search box has the focus, the tab grows over the column (`data-typing`; console.css), so the
  tablet's keyboard doesn't cover the results. A tab's own control sits on the tab while it's selected (D-g, #41): the
  Futur's switch (the track alone, F37: the tab names what it shows; «Visible» is its accessible name). Cerca's
  «Cançons / Cartró» is in the panel, at the right of the search box (the user's F38, SearchPanel). Not at the doors (the
  user, 4 Dec 2026), in a break, at a round's intro nor after the night (App.svelte: the doors panel, the prizes or the
  winners take the column, Q25).
-->
<script lang="ts">
  import Switch from '../../../packages/ui/components/Switch.svelte';
  import Tabs from '../../../packages/ui/components/Tabs.svelte';
  import type { TabSpec } from '../../../packages/ui/components/control-types.ts';
  import { getConsole } from '../context.ts';
  import type { HelperTab } from '../model.svelte.ts';
  import { S } from '../strings.ts';
  import { roundOnScreen } from '@quina/protocol';
  import { helperTabsFor } from '../logic/standing.ts';
  import FuturePanel from './FuturePanel.svelte';
  import PrizesPanel from './PrizesPanel.svelte';
  import SearchPanel from './SearchPanel.svelte';
  import EffectsPanel from './EffectsPanel.svelte';
  import StandingPanel from './StandingPanel.svelte';
  import StatePanel from './StatePanel.svelte';

  const model = getConsole();
  const ALL_TABS = {
    state: { id: 'state', label: S.tabs.state, icon: 'chart' },
    standing: { id: 'standing', label: S.tabs.standing, icon: 'figure-standing' },
    search: { id: 'search', label: S.tabs.search, icon: 'magnifier' },
    future: { id: 'future', label: S.tabs.future, icon: 'crystal-ball' },
    prizes: { id: 'prizes', label: S.tabs.prizes, icon: 'gift' },
    effects: { id: 'effects', label: S.tabs.effects, icon: 'speaker' },
  } as const satisfies Record<HelperTab, TabSpec<HelperTab>>;
  // The tabs of the round the header names (F73: in a Break the round after's, so no Dempeus after the Desgraciat).
  const kind = $derived(model.show.state ? roundOnScreen(model.show.state, model.plan)?.kind : undefined);
  const tabs = $derived(helperTabsFor(kind).map((id) => ALL_TABS[id]));

  // The songs to come: asked for while the open tab needs them, and again as the round moves on.
  $effect(() => model.askUpcoming());
</script>

<section class="helpers" aria-label={S.tabs.label} data-typing={(model.helperTab === 'search' && model.search.typing) || undefined}>
  {#snippet futureSwitch()}
    <Switch layout="track" class="helpers__future" label={S.future.visible} checked={model.futureRevealed} onchange={(on) => model.revealFuture(on)} />
  {/snippet}
  <Tabs {tabs} bind:selected={model.helperTab} label={S.tabs.label} extras={{ future: futureSwitch }}>
    {#snippet panel(id: HelperTab)}
      {#if id === 'state'}<StatePanel />{:else if id === 'standing'}<StandingPanel />{:else if id === 'search'}<SearchPanel />{:else if id === 'future'}<FuturePanel />{:else if id === 'prizes'}<PrizesPanel />{:else}<EffectsPanel />{/if}
    {/snippet}
  </Tabs>
</section>
