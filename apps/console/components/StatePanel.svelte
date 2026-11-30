<!--
  The Estat tab (D170, D173; the Consola-Pestanyes-Noves board, frame a): the round's state, always visible, nothing of
  the future. On the left, a column chart (the user's F45): along the bottom the songs missing, 0 to 4 for a Line
  (0 to 12 for the Quina once the Line is confirmed), and over each number a bar as tall as the cards that miss that
  many, the count above it; a short title. The bars grow up with a stagger (hook estat-bars). On the right, the
  round's played songs.
  What the console can't count shows "—" and why (logic/future.ts chartView); before the night, no histogram: "—" and
  that it counts from the first round; after it (D365), "—" and that the night is over, and no played songs (nothing round-specific).
-->
<script lang="ts">
  import { roundCardType, roundSide } from '@quina/protocol';
  import { getConsole } from '../context.ts';
  import { chartView, estatNight } from '../logic/future.ts';
  import { S } from '../strings.ts';
  import PlayedList from './PlayedList.svelte';

  const model = getConsole();
  const uid = $props.id();
  const snap = $derived(model.show.state);
  const night = $derived(estatNight(model.show.flow.scene));
  const chart = $derived(
    snap
      ? chartView({
          engine: snap.future,
          printed: model.catalog?.cards ?? null,
          inPlay: model.inPlay,
          cardType: roundCardType(snap.round),
          side: roundSide(snap.round),
          counted: model.counted,
          lineConfirmed: snap.round.lineConfirmed,
          night,
        })
      : null,
  );
  const tallest = $derived(chart?.bars ? Math.max(1, ...chart.bars.map((b) => b.cards)) : 1);
</script>

{#if chart}
  <div class="state-tab" data-private="true" data-night={night}>
    <section class="state-tab__chart" aria-labelledby="{uid}-chart">
      <h3 class="panel__label" id="{uid}-chart">{S.estat.chart(chart.kind)}</h3>
      {#if chart.bars}
        <div class="miss-chart" style:--n={chart.bars.length}>
          <ol class="miss-bars" aria-labelledby="{uid}-chart">
            {#each chart.bars as bar, i (bar.missing)}
              <li class="miss-bars__col" data-missing={bar.missing} data-empty={bar.cards === 0 || undefined} style:--i={i} style:--share={bar.cards / tallest} aria-label={S.estat.barLabel(bar.missing, bar.cards)}>
                <span class="miss-bars__count" aria-hidden="true">{bar.cards}</span>
                <span class="miss-bars__fill" aria-hidden="true"></span>
              </li>
            {/each}
          </ol>
          <div class="miss-chart__axis" aria-hidden="true">
            {#each chart.bars as bar (bar.missing)}<span>{bar.missing}</span>{/each}
          </div>
          <p class="miss-chart__caption" aria-hidden="true">{S.estat.axis}</p>
        </div>
        {#if chart.validCount !== null}<p class="note">{S.estat.validCount(chart.validCount)}</p>{/if}
      {:else}
        <p class="state-tab__unknown">{S.estat.unknown}</p>
        {#if chart.gap}<p class="note">{S.estat.gaps[chart.gap]}</p>{/if}
      {/if}
    </section>
    {#if night !== 'after'}<PlayedList sub={S.played.newest} scrollKey="state" />{/if}
  </div>
{/if}
