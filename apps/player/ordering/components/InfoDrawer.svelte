<script lang="ts">
  // «Info» (UX.md § 2.2; the user, 27 and 30 Nov: the game's info, the prizes and the schedule inside): one drawer
  // growing out of the left corner, with «Premis | Horari» as tabs over today's PrizesView (D244's round selector and
  // content) and ScheduleView. It opens on the tab asked for (a review link), else the one last used since the app
  // opened, else Premis at the current round. A round tapped in Horari switches to Premis on that round (`info-tab`'s
  // turn), and ‹ (Esc, the back gesture) goes back to Horari: nothing stacks (UX.md Q6's (a); D244's "Horari opens a
  // round's prizes", now inside the one drawer).
  import { untrack } from 'svelte';
  import Drawer from '../../components/Drawer.svelte';
  import PrizesView from '../../components/PrizesView.svelte';
  import ScheduleView from '../../components/ScheduleView.svelte';
  import type { InfoTab } from '../../logic/drawers.ts';
  import type { PlayerApp } from '../../model.svelte.ts';
  import { SHELL_O as O } from '../strings-shell.ts';
  import TabPanels from './TabPanels.svelte';

  interface Props {
    app: PlayerApp;
    /** The tab a link asked for; else the last one used. */
    tab?: InfoTab | undefined;
    /** A round to open Premis on (a link). */
    round?: number | undefined;
    onclose: () => void;
  }

  let { app, tab: asked, round: askedRound, onclose }: Props = $props();

  // The drawer's own state from here on: what it was opened with is only where it starts.
  let tab: InfoTab = $state(untrack(() => asked ?? app.infoTab));
  let round: number | undefined = $state(untrack(() => askedRound));
  /** Premis was opened from a round in Horari: ‹ goes back there. */
  let fromSchedule = $state(false);

  const tabs = [
    { id: 'horari', label: O.infoTabs.horari, icon: 'clock' },
    { id: 'premis', label: O.infoTabs.premis, icon: 'trophy' },
  ] as const;

  function show(next: InfoTab): void {
    tab = next;
    fromSchedule = false;
    app.noteInfoTab(next);
  }

  function openRound(number: number): void {
    round = number;
    tab = 'premis';
    fromSchedule = true;
    app.noteInfoTab('premis');
  }

  function back(): void {
    tab = 'horari';
    fromSchedule = false;
    app.noteInfoTab('horari');
  }
</script>

<Drawer name="info" title={O.cornerInfo} {onclose} onback={fromSchedule ? back : undefined}>
  <TabPanels {tabs} value={tab} onchange={show} label={O.infoTabsLabel} idPrefix="info-tab" data-testid="info-tabs">
    {#snippet panel(id: InfoTab)}
      {#if id === 'premis'}
        {#key round}
          <PrizesView {app} {round} />
        {/key}
      {:else}
        <ScheduleView {app} onround={openRound} />
      {/if}
    {/snippet}
  </TabPanels>
</Drawer>
