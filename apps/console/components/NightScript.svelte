<!--
  «Guió de la nit»: the presenters' running script, so they can run the night from the tablet alone (whats-left 7.2).
  Opened from the console header using the design system's Dialog (size 'l') with the
  Tabs inside, one tab per moment of the night, each made to fit the tablet with no scrolling (a phone's scrolls). It opens on the moment the
  show is in (logic/night-script.ts partNow). The words are script-text.ts's, which takes every button's name from
  strings.ts; the numbers, the rules and the sponsors to thank are the live plan's, so an edit in Admin shows here at
  once. Nothing in it is pressed: button names are heavier words, never drawn as buttons. ✕ «Tancar» and Esc close it.
  The first tab, «Horari» (the user, 24 Dec), is no moment but the night's times as they go (NightHours.svelte): always
  the same tap away, whatever moment the guide opened on.
-->
<script lang="ts">
  import Dialog from '../../../packages/ui/components/Dialog.svelte';
  import IconButton from '../../../packages/ui/components/IconButton.svelte';
  import Tabs from '../../../packages/ui/components/Tabs.svelte';
  import type { TabSpec } from '../../../packages/ui/components/control-types.ts';
  import { roundTitle } from '../../../packages/ui/plan.ts';
  import { roundOnScreen } from '@quina/protocol';
  import { untrack } from 'svelte';
  import Ribbon from '../../../packages/ui/components/Ribbon.svelte';
  import { getConsole } from '../context.ts';
  import { partNow, thanksFor, type ScriptPart } from '../logic/night-script.ts';
  import { ANNOUNCE, SCRIPT, scriptBlocks } from '../script-text.ts';
  import { S } from '../strings.ts';
  import Announcements from './Announcements.svelte';
  import OpeningThanks from './OpeningThanks.svelte';
  import Names from './Names.svelte';
  import NightHours from './NightHours.svelte';
  import ScriptLines from './ScriptLines.svelte';

  let { open = $bindable(false) }: { open: boolean } = $props();

  const model = getConsole();
  type GuideTab = ScriptPart | 'hours';
  const TABS: readonly TabSpec<GuideTab>[] = [
    { id: 'hours', label: S.hours.tab, icon: 'clock' },
    { id: 'welcome', label: SCRIPT.tabs.welcome, icon: 'mic' },
    { id: 'round', label: SCRIPT.tabs.round, icon: 'drum' },
    { id: 'claim', label: SCRIPT.tabs.claim, icon: 'rosette' },
    { id: 'talk', label: SCRIPT.tabs.talk, icon: 'hand' },
    { id: 'break', label: SCRIPT.tabs.break, icon: 'cup' },
    { id: 'desgraciat', label: SCRIPT.tabs.desgraciat, icon: 'figure-standing' },
    { id: 'end', label: SCRIPT.tabs.end, icon: 'flag-finish' },
  ];
  let part = $state<GuideTab>('welcome');
  const onScreen = $derived(model.show.state ? (roundOnScreen(model.show.state, model.plan)?.number ?? null) : null);

  // Opening: the part of the moment the show is in.
  $effect(() => {
    if (open) untrack(() => (part = partNow(model.show.state, model.show.flow, model.plan)));
  });
</script>

<Dialog dismiss="any" contentSelector=".script .tabs__panel, .script [role=tab], .script-dialog__close" bind:open class="script-dialog" size="l" role="dialog" title={SCRIPT.title} data-anim="wii-dialog">
  {#snippet heading(id: string)}<Ribbon {id} title={SCRIPT.title} />{/snippet}
  {#snippet trailing()}
    <IconButton icon="close" label="Tanca el guió" color="snow" class="dialog__close script-dialog__close" onclick={() => (open = false)} />
  {/snippet}

  <Tabs class="script" tabs={TABS} bind:selected={part} label={SCRIPT.tabsLabel}>
    {#snippet panel(id: GuideTab)}{#if id === 'hours'}<NightHours />{:else}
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
