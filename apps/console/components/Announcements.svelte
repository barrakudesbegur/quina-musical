<!--
  The doors' announcements (the user, 17 Dec 2026: "son multiples, no nomes 1"): each with its clock time, worked out from
  the plan's start, and the next one to make marked (logic/night-script.ts announcements; the words are script-text.ts
  ANNOUNCE). In the doors panel (`upcoming`) the ones already made are gone, so what's next is always at the top; in
  «Guió de la nit» they stay, faded. Read, never pressed: the mark is a flat wash, no outline and no edge.
-->
<script lang="ts">
  import { formatClock } from '../../../packages/rules/time.ts';
  import { getConsole } from '../context.ts';
  import { announcements } from '../logic/night-script.ts';
  import { ANNOUNCE } from '../script-text.ts';

  let { upcoming = false }: { upcoming?: boolean } = $props();

  const model = getConsole();
  const all = $derived(announcements(model.plan?.schedule.startAtMs ?? null, model.show.now));
  // After the doors they are all made, whatever the clock says.
  const doors = $derived(model.show.flow.scene === 'before');
  const list = $derived(upcoming ? all.filter((a) => a.state !== 'past') : all);
</script>

{#if list.length}
  <ol class="announce" data-testid="announcements">
    {#each list as a (a.min)}
      <li class="announce__item" data-state={doors ? a.state : 'later'}>
        <span class="announce__when">
          <span class="announce__time">{a.atMs === null ? ANNOUNCE.before(a.min) : formatClock(a.atMs)}</span>
          {#if doors && a.state === 'next'}<span class="announce__next">{a.atMs !== null && a.atMs <= model.show.now ? ANNOUNCE.now : ANNOUNCE.next}</span>{/if}
        </span>
        <span class="announce__text">{ANNOUNCE.text[a.min]}</span>
      </li>
    {/each}
  </ol>
{:else}
  <p class="announce__done">{ANNOUNCE.done}</p>
{/if}
