<!--
  «Guió de la nit»: the presenters' running script, so they can run the night from the tablet alone (whats-left 7.2).
  Opened from the menu's «La nit» card, as «Comandament» is from its own: the design system's Dialog (size 'l') with the
  Tabs inside, one tab per moment of the night, each made to fit the tablet with no scrolling (a phone's scrolls). It opens on the moment the
  show is in (logic/night-script.ts partNow). The words are script-text.ts's, which takes every button's name from
  strings.ts; the numbers, the rules and the sponsors to thank are the live plan's, so an edit in Admin shows here at
  once. Nothing in it is pressed: button names are heavier words, never drawn as buttons. ✕ «Tancar» and Esc close it.
-->
<script lang="ts">
  import Dialog from '../../../packages/ui/components/Dialog.svelte';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import Tabs from '../../../packages/ui/components/Tabs.svelte';
  import type { TabSpec } from '../../../packages/ui/components/control-types.ts';
  import { roundTitle } from '../../../packages/ui/plan.ts';
  import { roundOnScreen } from '@quina/protocol';
  import { untrack } from 'svelte';
  import { MINI } from '../actions.ts';
  import { getConsole } from '../context.ts';
  import { lineParts, nightFacts, partNow, thanksFor, type ScriptPart } from '../logic/night-script.ts';
  import { SCRIPT, scriptBlocks } from '../script-text.ts';

  let { open = $bindable(false) }: { open: boolean } = $props();

  const model = getConsole();
  const TABS: readonly TabSpec<ScriptPart>[] = [
    { id: 'welcome', label: SCRIPT.tabs.welcome, icon: 'mic' },
    { id: 'round', label: SCRIPT.tabs.round, icon: 'drum' },
    { id: 'claim', label: SCRIPT.tabs.claim, icon: 'rosette' },
    { id: 'talk', label: SCRIPT.tabs.talk, icon: 'hand' },
    { id: 'break', label: SCRIPT.tabs.break, icon: 'cup' },
    { id: 'desgraciat', label: SCRIPT.tabs.desgraciat, icon: 'figure-standing' },
    { id: 'end', label: SCRIPT.tabs.end, icon: 'flag-finish' },
  ];
  let part = $state<ScriptPart>('welcome');
  const facts = $derived(nightFacts(model.plan));
  const onScreen = $derived(model.show.state ? (roundOnScreen(model.show.state, model.plan)?.number ?? null) : null);

  // Opening: the part of the moment the show is in.
  $effect(() => {
    if (open) untrack(() => (part = partNow(model.show.state, model.show.flow, model.plan)));
  });
</script>

<Dialog bind:open class="script-dialog" size="l" role="dialog" title={SCRIPT.title} data-anim="wii-dialog">
  {#snippet trailing()}
    <MiniButton {...MINI.wiiClose} class="dialog__close script-dialog__close" onclick={() => (open = false)} />
  {/snippet}

  <Tabs class="script" tabs={TABS} bind:selected={part} label={SCRIPT.tabsLabel}>
    {#snippet panel(id: ScriptPart)}
      {@const blocks = scriptBlocks(id, facts, model.plan)}
      {@const thanks = thanksFor(id, model.plan, onScreen)}
      {#snippet words(line: string)}{#each lineParts(line) as bit, i (i)}{#if bit.name}<strong class="script__name">{bit.text}</strong>{:else}{bit.text}{/if}{/each}{/snippet}
      <div class="script__columns" data-part={id} data-testid="script-{id}">
        {#each [blocks.slice(0, 1), blocks.slice(1)] as column, c (c)}
          <div class="script__column">
            {#each column as block (block.title)}
              <section class="script__block">
                <h2 class="script__title">{block.title}</h2>
                <svelte:element this={block.kind === 'steps' ? 'ol' : 'ul'} class="script__lines" data-kind={block.kind}>
                  {#each block.lines as line, i (i)}<li class="script__line"><span>{@render words(line)}</span></li>{/each}
                </svelte:element>
              </section>
            {/each}
            {#if thanks && c === (id === 'end' ? 0 : 1)}
              <section class="script__block">
                <h2 class="script__title">{SCRIPT.thanks(roundTitle(thanks.round, model.plan))}</h2>
                <p class="script__thanks">{#each thanks.names as name, i (i)}{#if i}{' · '}{/if}<span class="script__sponsor">{name}</span>{/each}</p>
              </section>
            {/if}
          </div>
        {/each}
      </div>
    {/snippet}
  </Tabs>
</Dialog>
