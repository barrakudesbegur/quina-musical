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
  import SectionTitle from './SectionTitle.svelte';
  import Icon from '../../../packages/ui/icons/Icon.svelte';

  let { onjump }: { onjump: () => void } = $props();
  const model = getConsole();

  const rounds = $derived(testRounds(model.plan, model.catalog?.cards ?? null));
  let picked = $state<number | null>(null);
  const round = $derived(
    rounds.find((r) => r.number === picked) ?? rounds.find((r) => r.number === model.show.state?.round.number) ?? rounds[0] ?? null,
  );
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

<section class="block flow" id="preparation" tabindex="-1" data-testid="tests-panel">
  <SectionTitle icon="restart">Mode proves</SectionTitle>
  <label class="round-choice">
    Ronda<select
      name="round"
      disabled={!allowed}
      value={round?.number}
      onchange={(e) => {
        picked = Number(e.currentTarget.value);
        songs = 0;
      }}
    >
      {#each rounds as r}<option value={r.number}>{S.roundShort(r, model.plan)}</option>{/each}
    </select><Icon name="chevron-right" />
  </label>
  {#if rehearsalCard}
    <p>Es farà una barreja nova. A «Comprovar cartró», escriu <b>#{rehearsalCard}</b>.</p>
    <div class="hrow">
      <MiniButton class="tool primary" size="xs" color="gold" disabled={!allowed} onclick={() => prepare('line')} label="Assaja línia" />
      <MiniButton class="tool primary" size="xs" color="gold" disabled={!allowed} onclick={() => prepare('bingo')} label="Assaja quina" />
    </div>
  {/if}
  <MiniButton
    class="tool"
    size="xs"
    color="grey"
    disabled={!allowed || !round}
    data-testid="tests-intro"
    onclick={() => round && model.act('testJump', testJumpArgs(round.number, null))}
    label="Anar a la presentació"
  />
  <Slider
    disabled={!allowed || !round}
    data-testid="tests-songs"
    label="Comptades"
    value={k}
    {max}
    page={5}
    format={S.tests.songsValue}
    lessLabel={S.tests.songsLess}
    moreLabel={S.tests.songsMore}
    oninput={(x) => (songs = x)}
  />
  <MiniButton
    class="tool"
    size="xs"
    color="grey"
    disabled={!allowed || !round}
    data-testid="tests-play"
    onclick={() => round && model.act('testJump', testJumpArgs(round.number, k))}
    label={S.tests.play(k)}
  />
  <LongPressButton
    disabled={!allowed}
    data-testid="tests-reset"
    color="red"
    icon="restart"
    layout="row"
    label="Nova partida"
    sub="Mantén per reiniciar la prova"
    onconfirm={() => {
      if (model.act('testReset', {})) {
        picked = null;
        songs = 0;
      }
    }}
  />
</section>
