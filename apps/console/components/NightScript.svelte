<!--
  «Guió de la nit»: the presenters' running script, so they can run the night from the tablet alone (whats-left 7.2).
  Opened from the console header using the design system's Dialog (size 'l') with the
  Tabs inside, one tab per moment of the night, each made to fit the tablet with no scrolling (a phone's scrolls). The
  first tab, «Horari» (the user, 24 Dec), is no moment but the night's times as they go (NightHours.svelte). It opens
  there, and then on the tab it was left on, for as long as this browser tab lives, reloads included (the user, 26 Dec;
  logic/night-script.ts guideTab). The words are script-text.ts's, which takes every button's name from
  strings.ts; the numbers, the rules and the sponsors to thank are the live plan's, so an edit in Admin shows here at
  once. «Premis» is a private lookup with no live reveal controls. ✕ «Tancar» and Esc close it.
-->
<script lang="ts">
  import Dialog from '../../../packages/ui/components/Dialog.svelte';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import Tabs from '../../../packages/ui/components/Tabs.svelte';
  import type { TabSpec } from '../../../packages/ui/components/control-types.ts';
  import { roundTitle } from '../../../packages/ui/plan.ts';
  import { roundOnScreen } from '@quina/protocol';
  import Ribbon from '../../../packages/ui/components/Ribbon.svelte';
  import { CONSOLE } from '../config.ts';
  import { getConsole, getWii } from '../context.ts';
  import { guideTab, prizeRound, thanksFor, type GuideTab } from '../logic/night-script.ts';
  import { ANNOUNCE, SCRIPT, scriptBlocks } from '../script-text.ts';
  import { readStored, writeStored } from '../storage.ts';
  import { S } from '../strings.ts';
  import Announcements from './Announcements.svelte';
  import OpeningThanks from './OpeningThanks.svelte';
  import Names from './Names.svelte';
  import NightHours from './NightHours.svelte';
  import ScriptLines from './ScriptLines.svelte';
  import RoundPicker from './RoundPicker.svelte';
  import PrizeList from './PrizeList.svelte';

  let { open = $bindable(false), winnerRound }: { open: boolean; winnerRound: number | null } = $props();

  const model = getConsole();
  const wii = getWii();
  const TABS: readonly TabSpec<GuideTab>[] = [
    { id: 'hours', label: S.hours.tab, icon: 'clock' },
    { id: 'prizes', label: S.tabs.prizes, icon: 'gift' },
    { id: 'welcome', label: SCRIPT.tabs.welcome, icon: 'mic' },
    { id: 'round', label: SCRIPT.tabs.round, icon: 'drum' },
    { id: 'claim', label: SCRIPT.tabs.claim, icon: 'rosette' },
    { id: 'talk', label: SCRIPT.tabs.talk, icon: 'hand' },
    { id: 'break', label: SCRIPT.tabs.break, icon: 'cup' },
    { id: 'desgraciat', label: SCRIPT.tabs.desgraciat, icon: 'figure-standing' },
    { id: 'end', label: SCRIPT.tabs.end, icon: 'flag-finish' },
  ];
  // A shortcut from the winner’s drawer never overwrites the presenter’s guide tab.
  let remembered = $state(guideTab(readStored(CONSOLE.session.guideTab, true)));
  let shortcut = $state<GuideTab>('prizes');
  const part = $derived(winnerRound === null ? remembered : shortcut);
  let picked = $state<number | null>(null);
  const number = $derived(picked ?? winnerRound ?? prizeRound(model.show.state, model.plan));
  const rounds = $derived(model.plan?.rounds ?? []);
  const round = $derived(rounds.find(r => r.number === number));

  function select(id: GuideTab) {
    if (winnerRound !== null) shortcut = id;
    else {
      remembered = id;
      writeStored(CONSOLE.session.guideTab, id, true);
    }
  }

  $effect(() => {
    if (open) wii.setPrizeLookup(part === 'prizes');
  });

  function closed() {
    wii.setPrizeLookup(false);
    shortcut = 'prizes';
    picked = null;
  }
  const onScreen = $derived(model.show.state ? (roundOnScreen(model.show.state, model.plan)?.number ?? null) : null);
</script>

<Dialog dismiss="any" contentSelector=".script .tabs__panel, .script [role=tab], .script-dialog__close" bind:open onclose={closed} class="script-dialog" size="l" role="dialog" title={SCRIPT.title} data-anim="wii-dialog">
  {#snippet heading(id: string)}<Ribbon {id} title={SCRIPT.title} />{/snippet}
  {#snippet trailing()}
    <IconButton icon={winnerRound === null ? 'close' : 'chevron-left'} label={winnerRound === null ? 'Tanca el guió' : 'Torna a Guanyadors'} color="snow" class="dialog__close script-dialog__close" onclick={() => (open = false)} />
  {/snippet}

  <Tabs class="script" tabs={TABS} selected={part} onselect={select} label={SCRIPT.tabsLabel}>
    {#snippet panel(id: GuideTab)}{#if id === 'hours'}<NightHours />
    {:else if id === 'prizes'}
      <section class="guide-prizes" style:--columns={Math.min(6, Math.ceil(rounds.length / 2))} data-private="true" data-testid="script-prizes">
        {#if rounds.length}
          <RoundPicker {rounds} {number} onpick={n => (picked = n)} />
        {/if}
        {#if round}<h2 class="script__title" aria-live="polite">{S.cheatSheet.prizes(roundTitle(round, model.plan))}</h2>{/if}
        <PrizeList round={number} />
      </section>
    {:else}
      {@const blocks = scriptBlocks(id, model.nightFacts, model.plan)}
      {@const thanks = thanksFor(id, model.plan, onScreen)}
      <div class="script__columns" data-part={id} data-testid="script-{id}">
        {#each id === 'welcome' ? [[], blocks] : [blocks.slice(0, 1), blocks.slice(1)] as column, c (c)}
          <div class="script__column">
            {#if id === 'welcome' && c === 0}
              <section class="script__block">
                <h2 class="script__title">{ANNOUNCE.title}</h2>
                <Announcements />
              </section>
            {/if}
            {#each column as block (block.title)}
              <section class="script__block">
                <h2 class="script__title">{block.title}</h2>
                <ScriptLines {block} />
              </section>
            {/each}
            {#if thanks && c === (id === 'end' ? 0 : 1)}
              <section class="script__block">
                <h2 class="script__title">{SCRIPT.thanks(roundTitle(thanks.round, model.plan))}</h2>
                <Names names={thanks.names} />
              </section>
            {/if}
          </div>
        {/each}
        {#if id === 'welcome'}<OpeningThanks names={model.openingThanks} />{/if}
      </div>
    {/if}{/snippet}
  </Tabs>
</Dialog>

<style>
  @layer app {
    .guide-prizes {
      --read-size: clamp(1.0625rem, 2cqi, 1.375rem);
      overflow-wrap: anywhere;
    }

    .guide-prizes .script__title {
      margin-block: var(--space-4);
    }

    .guide-prizes :global(.rounds) {
      grid-template-columns: repeat(auto-fit, minmax(44px, 1fr));
    }

    @container tabs (width < 40rem) {
      .guide-prizes :global(.rounds) {
        grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
      }
    }
  }
</style>
