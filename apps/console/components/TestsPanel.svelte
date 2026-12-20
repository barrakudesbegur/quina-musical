<!-- Local rehearsal tools. Selecting a round prepares a draw. Only a hold changes the show. -->
<script lang="ts">
  import { untrack } from 'svelte';
  import type { TestPreview } from '@quina/protocol';
  import LongPressButton from '../../../packages/ui/components/LongPressButton.svelte';
  import Slider from '../../../packages/ui/components/Slider.svelte';
  import RoundMark from '../../../packages/ui/components/RoundMark.svelte';
  import { getConsole } from '../context.ts';
  import { roundCards } from '../logic/future.ts';
  import { testJumpArgs, testRounds } from '../logic/tests-mode.ts';
  import { S } from '../strings.ts';
  import SectionTitle from './SectionTitle.svelte';

  let { onjump, oncards }: { onjump: () => void; oncards: () => void } = $props();
  const model = getConsole();
  const rounds = $derived(testRounds(model.plan, model.catalog?.cards ?? null));
  let picked = $state<number | null>(null);
  const round = $derived(
    rounds.find((r) => r.number === picked) ?? rounds.find((r) => r.number === model.show.flow.intro?.round)
    ?? rounds.find((r) => r.number === model.show.state?.round.number) ?? rounds[0] ?? null,
  );
  const number = $derived(round?.number);
  const allowed = $derived(model.can('testJump'));
  const sold = $derived(model.show.state?.cards.inPlay);
  const face = $derived(model.plan?.rounds.find(r => r.number === number));
  const card = $derived.by(() => {
    if (!face || face.kind === 'desgraciat' || !model.catalog) return null;
    const cards = roundCards(model.catalog.cards, face.cardType, face.side ?? 1);
    return (cards.find(c => model.inPlay.ids?.has(c.id)) ?? cards[0])?.id ?? null;
  });

  let preview = $state.raw<TestPreview | null>(null);
  let failed = $state(false);
  let retry = $state(0);
  let songs = $state(0);
  const max = $derived(preview?.count ?? round?.songs ?? 0);
  const k = $derived(Math.min(songs, max));
  const marks = $derived(preview?.phases.flatMap((p, i, all) => i && p !== all[i - 1] ? [i] : []) ?? []);
  const format = (n: number) => {
    const next = preview?.phases[n];
    return S.tests.songsValue(n) + (next ? ' · ' + S.phase[next] : '');
  };

  $effect(() => {
    const target = number;
    // Changes of side, cards or connection invalidate the previous draw, even at the same song count.
    void face?.side;
    void face?.cardType;
    void face?.kind;
    void sold;
    void retry;
    preview = null;
    failed = false;
    if (!allowed || !target) return;
    const request = untrack(() => model.show.send('testPreview', { round: target }));
    if (!request) { failed = true; return; }
    const timer = setTimeout(() => failed = true, 5000);
    const off = model.show.client.on(event => {
      if (event.type === 'command.rejected' && event.reqId === request) {
        clearTimeout(timer);
        failed = true;
        return;
      }
      if (event.type !== 'test.preview' || event.reqId !== request || event.owner !== model.show.client.bus.clientId || event.round !== target) return;
      clearTimeout(timer);
      failed = false;
      preview = event;
    });
    return () => { off(); clearTimeout(timer); };
  });

  function prepare(check: 'line' | 'bingo') {
    if (number && card && model.act('testJump', { round: number, cardId: card, check })) {
      model.toast('info', 'Comprova el cartró #' + card, check === 'line' ? 'Assaig de línia' : 'Assaig de quina');
      onjump();
    }
  }
  function jump(at: number | null) {
    if (!number || (at !== null && !preview)) return;
    if (model.act('testJump', { ...testJumpArgs(number, at), ...(at !== null && preview ? { preview: preview.reqId } : {}) })) onjump();
  }
</script>

<section class="block rehearsal" id="preparation" tabindex="-1" data-testid="tests-panel">
  <div class="rehearsal-head">
    <SectionTitle icon="restart">Mode proves</SectionTitle>
    <div class="rounds" role="group" aria-label="Ronda" style:--count={Math.max(rounds.length, 1)}>
      {#each rounds as r (r.number)}
        {@const name = S.roundShort(r, model.plan)}
        <button type="button" disabled={!allowed} aria-pressed={r.number === number} aria-label={name} title={name}
          onclick={() => { if (r.number !== number) { picked = r.number; songs = 0; } }}>
          {#if r.kind === 'normal'}{name.replace(/^Quina\s+/i, '')}{:else}<RoundMark kind={r.kind} />{/if}
        </button>
      {/each}
    </div>
    <LongPressButton disabled={!model.can('testReset')} data-testid="tests-reset"
      color="red" variant="plain" icon="restart" layout="row" label="Nova partida"
      onconfirm={() => {
        if (model.act('testReset', {})) { picked = null; songs = 0; onjump(); }
      }} />
  </div>
  {#if round}
    <div class="rehearsal-actions">
      <strong class="picked-round"><RoundMark kind={round.kind} />{S.roundShort(round, model.plan)}</strong>
      {#key number}
        <LongPressButton layout="row" color="grey" variant="soft" disabled={!allowed}
          data-testid="tests-intro" label="Presentació" onconfirm={() => jump(null)} />
      {/key}
      <div class="rehearsal-seek">
        <Slider disabled={!allowed || !preview || !max} data-testid="tests-songs" label="Comptades"
          value={k} max={Math.max(max, 1)} {marks} page={5} {format}
          lessLabel={S.tests.songsLess} moreLabel={S.tests.songsMore} oninput={x => songs = x} />
        {#if failed}
          <button class="phase-help" type="button" onclick={() => retry++}>Torna a carregar les fases</button>
        {:else if preview && !preview.phases.length}
          <button class="phase-help" type="button" onclick={oncards}>Afegeix cartrons per veure les fases</button>
        {/if}
      </div>
      {#key preview?.reqId + '-' + k}
        <LongPressButton layout="row" color="gold" disabled={!allowed || !preview || !max}
          data-testid="tests-play" label={k ? 'Després de ' + k : 'Inicia la ronda'} onconfirm={() => jump(k)} />
      {/key}
      {#if card}
        {#key number + '-' + card}
          <div class="claim-tests">
            <LongPressButton layout="row" color="grey" variant="soft" disabled={!allowed} label="Assaja línia" sub={'Cartró #' + card}
              data-testid="tests-line" onconfirm={() => prepare('line')} />
            <LongPressButton layout="row" color="grey" variant="soft" disabled={!allowed} label="Assaja quina" sub={'Cartró #' + card}
              data-testid="tests-bingo" onconfirm={() => prepare('bingo')} />
          </div>
        {/key}
      {/if}
    </div>
  {:else}
    <p>Cal un pla amb rondes per fer l’assaig.</p>
  {/if}
</section>
