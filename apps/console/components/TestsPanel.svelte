<!--
  «Proves», in the menu (logic/tests-mode.ts): only while the relay runs with `--test` (Menu.svelte mounts it on
  `model.testMode`), never on the night. Three controls, from the console's own parts, no design of its own:
  - «Nova partida» (`testReset`): a new Game, behind «Acabar la nit»'s hold (LongPressButton, «Mantén premut»);
  - a round picker (the plan's rounds, in order, by their names), then «Anar a la presentació» (`testJump { round }`);
  - «Cançons ja comptades» K (a Slider, 0 … the round's songs) and «Anar-hi després de K cançons»
    (`testJump { round, songs: K }`).
  Disabled offline and while the show page is locked, like the other game commands. Hook: data-testid="tests-panel".
-->
<script lang="ts">
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import LongPressButton from '../../../packages/ui/components/LongPressButton.svelte';
  import Slider from '../../../packages/ui/components/Slider.svelte';
  import { getConsole } from '../context.ts';
  import { roundCards } from '../logic/future.ts';
  import { testJumpArgs, testRounds, testSongsMax } from '../logic/tests-mode.ts';
  import { S } from '../strings.ts';
  import { ACTIONS, MINI } from '../actions.ts';
  import Icon from './Icon.svelte';

  let { onjump }: { onjump: () => void } = $props();
  const model = getConsole();
  const uid = $props.id();

  const rounds = $derived(testRounds(model.plan, model.catalog?.cards ?? null));
  let picked = $state<number | null>(null);
  const round = $derived(rounds.find((r) => r.number === picked) ?? rounds.find((r) => r.number === model.show.state?.round.number) ?? rounds[0] ?? null);
  const max = $derived(testSongsMax(round));
  let songs = $state(0);
  const k = $derived(Math.min(songs, max));
  const allowed = $derived(model.can('testReset'));
  const rehearsalCard = $derived.by(() => {
    const planned = model.plan?.rounds.find((r) => r.number === round?.number);
    if (!planned || planned.kind === 'desgraciat' || !model.catalog) return null;
    const cards = roundCards(model.catalog.cards, planned.cardType, planned.side ?? 1);
    return (cards.find((c) => model.inPlay.ids?.has(c.id)) ?? cards[0])?.id ?? null;
  });

  function prepare(check: 'line' | 'bingo') {
    if (round && rehearsalCard && model.act('testJump', { round: round.number, cardId: rehearsalCard, check })) onjump();
  }
</script>

<section class="menu-group tests" aria-labelledby="{uid}-title" data-testid="tests-panel">
  <h3 class="menu-group__title" id="{uid}-title"><Icon name="tests" />{S.tests.title}</h3>
  <p class="note">{S.tests.note}</p>

  <LongPressButton {...ACTIONS.testReset} disabled={!allowed} data-testid="tests-reset" onconfirm={() => model.act('testReset', {})} />

  <span class="menu-group__field" id="{uid}-round">{S.tests.round}</span>
  <div class="choice-group" role="group" aria-labelledby="{uid}-round">
    {#each rounds as r (r.number)}
      <MiniButton size="s" label={S.roundShort(r, model.plan)} pressed={r.number === round?.number} onclick={() => (picked = r.number)} />
    {/each}
  </div>

  {#if rehearsalCard}
    <span class="menu-group__field">Assaja amb el cartró #{rehearsalCard}</span>
    <div class="choice-group">
      <MiniButton size="s" label="Assaja línia" disabled={!allowed} onclick={() => prepare('line')} />
      <MiniButton size="s" label="Assaja quina" disabled={!allowed} onclick={() => prepare('bingo')} />
    </div>
    <p class="note">Es farà una barreja nova. Prem «Comprovar cartró» i escriu {rehearsalCard}.</p>
  {/if}

  <MiniButton {...MINI.testIntro} disabled={!allowed || !round} data-testid="tests-intro" onclick={() => round && model.act('testJump', testJumpArgs(round.number, null))} />
  <p class="note">{S.tests.introNote}</p>

  <Slider
    label={S.tests.songs}
    value={k}
    min={0}
    {max}
    page={5}
    format={S.tests.songsValue}
    lessLabel={S.tests.songsLess}
    moreLabel={S.tests.songsMore}
    disabled={!round}
    oninput={(v) => (songs = v)}
    data-testid="tests-songs"
  />
  <MiniButton {...MINI.testPlay} label={S.tests.play(k)} disabled={!allowed || !round} data-testid="tests-play" onclick={() => round && model.act('testJump', testJumpArgs(round.number, k))} />
  <p class="note">{S.tests.playNote}</p>
</section>
