<script lang="ts">
  import { allPrizeRecords, samePrize } from '@quina/protocol';
  import Hold from '../../../packages/ui/components/LongPressButton.svelte';
  import ManualWinner from './ManualWinner.svelte';
  import PaperCard from '../../../packages/ui/components/PaperCard.svelte';
  import Chip from '../../../packages/ui/components/Chip.svelte';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import TextField from '../../../packages/ui/components/TextField.svelte';
  import { ticketRibbon, PRIZE_COLOR } from '../../../packages/ui/recipes/prizes.ts';
  import { roundPagerTitle, roundTitle, roundAt, prizeBundleOf } from '../../../packages/ui/plan.ts';
  import Sheet from '../../../packages/ui/components/BottomDrawer.svelte';
  import Icon from '../../../packages/ui/icons/Icon.svelte';
  import { getConsole } from '../context.ts';
  import type { WinnerField } from '../logic/winner-drafts.ts';
  import { tick, onDestroy } from 'svelte';
  let { open = $bindable(false), onprizes }: { open: boolean; onprizes: (round: number) => void } = $props();
  const model = getConsole();
  const plan = $derived(model.plan);
  const sponsors = $derived(new Map(plan?.sponsors.map((s) => [s.id, s.name])));
  let chosen = $state(''),
    query = $state(''),
    edited = $state(''),
    holder = $state<HTMLDivElement>(),
    rows = $state<HTMLDivElement>();
  import { CA } from '../../../packages/ui/i18n/ca.ts';
  import RoundMark from '../../../packages/ui/components/RoundMark.svelte';
  const snapshot = $derived(model.show.state);
  const book = $derived(snapshot?.winnerBook);
  let adding = $state(false), archived = $state(false);
  const all = $derived(
    (snapshot ? allPrizeRecords(snapshot) : [])
      .filter(w => !book?.promoted?.[w.claimId])
      .map((source) => {
        const round = roundAt(plan, source.round, source.kind === 'standing' ? 'desgraciat' : 'normal');
        const draft = model.winnerDraft(source);
        return {
          source,
          uid: source.claimId,
          removed: book?.removed[source.claimId] ?? null,
          manual: source.claimId.startsWith('manual-'),
          id: source.cardId,
          number: source.round,
          round: roundTitle(round, plan),
          roundKind: round.kind,
          type: CA.prizeKind[source.kind],
          givenAt: source.deliveredAtMs != null && Number.isFinite(new Date(source.deliveredAtMs).getTime()) ? source.deliveredAtMs : null,
          name: draft.name.text,
          notes: draft.notes.text,
        };
      })
      .reverse(),
  );
  const winners = $derived(all.filter(w => w.removed === null));
  const removed = $derived(all.filter(w => w.removed !== null));
  const shown = $derived(archived ? removed : winners);
  type Row = (typeof all)[number];
  const kindOf = (w: Row) => w.source.kind;
  const clean = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/^#/, '');
  const cols = [
    ['id', 'Cartró'],
    ['number', 'Ronda'],
    ['type', 'Premi'],
    ['name', 'Nom'],
    ['givenAt', 'Lliurat'],
  ] as const;
  type Column = (typeof cols)[number][0];
  let sort = $state<Column>('givenAt'),
    asc = $state(true);
  const format = new Intl.DateTimeFormat('ca-ES', { hour: '2-digit', minute: '2-digit', hour12: false });
  const freshFor = 60_000;
  const short = (w: Row) => roundPagerTitle(roundAt(plan, w.number), plan).replace(/^Quina\s+/i, '');
  function order(w: Row, v: Row) {
    const k = sort,
      a = w[k],
      b = v[k];
    const diff = typeof a === 'string' ? a.localeCompare(String(b), 'ca', { sensitivity: 'base' }) : Number(a ?? 0) - Number(b ?? 0);
    return asc ? diff : -diff;
  }
  const reduced = matchMedia('(prefers-reduced-motion:reduce)');
  function reflow() {
    if (!rows || reduced.matches) return;
    const region = rows.getBoundingClientRect();
    const capture = () =>
      Array.from(rows!.querySelectorAll('.record'), (el) => [el, el.getBoundingClientRect().top] as const).filter(
        ([, y]) => y >= region.top - 16 && y < region.bottom,
      );
    const prev = new Map(capture());
    tick().then(() => {
      if (!rows || reduced.matches) return;
      let i = 0;
      for (const [el, y] of capture()) {
        if (i++ >= 14) break;
        const old = prev.get(el);
        if (old === y) continue;
        el.getAnimations()
          .filter((a) => a.id === 'sort')
          .forEach((a) => a.cancel());
        const distance = old === undefined ? 10 : Math.max(-80, Math.min(80, old - y));
        el.animate(
          [
            { transform: 'translateY(' + distance + 'px)', opacity: old === undefined ? 0.15 : 0.55 },
            { transform: 'none', opacity: 1 },
          ],
          { id: 'sort', duration: 230, easing: 'cubic-bezier(.15,.7,.25,1)' },
        );
      }
    });
  }
  function sortBy(k: Column) {
    reflow();
    asc = k === sort ? !asc : true;
    sort = k;
    if (rows) rows.scrollTop = 0;
  }
  const outstanding = $derived(winners.filter((w) => w.givenAt === null).length);
  function revealClaim() {
    const target = rows?.querySelector('[data-open]');
    if (!target || !rows) return;
    const head = rows.querySelector('thead')!.getBoundingClientRect().height;
    rows.scrollTop += target.getBoundingClientRect().top - rows.getBoundingClientRect().top - head - 4;
  }
  // Wait for the echoed timestamp before moving a claim into the delivered group.
  let handoff = $state<{ uid: string; on: boolean; at: number } | null>(null);
  const timeoutMs = 5000;
  const failed = $derived(handoff && model.show.now - handoff.at >= timeoutMs);
  function hand(w: Row, input: HTMLInputElement) {
    const on = input.checked;
    input.checked = w.givenAt !== null;
    if (!model.act('winnerInfo', { claimId: w.uid, delivered: on, ...(book ? { targetGame: book.gameId } : {}) })) return;
    chosen = edited = w.uid;
    handoff = { uid: w.uid, on, at: model.show.now };
  }
  $effect.pre(() => {
    if (!handoff) return;
    const id = book?.promoted?.[handoff.uid] ?? handoff.uid;
    const target = winners.find((w) => w.uid === id);
    if (!target) {
      handoff = null;
      return;
    }
    if ((target.givenAt !== null) !== handoff.on) return;
    if (!narrow) reflow();
    else if (chosen === handoff.uid) tick().then(revealClaim);
    handoff = null;
  });
  const matches = $derived(
    shown.filter((w) => clean([w.id, w.name, w.round, w.type].join(' ')).includes(clean(query)) || w.uid === edited).sort(order),
  );
  const active = $derived(matches.find((w) => w.uid === chosen) ?? matches[0]);
  let narrow = $state(innerWidth <= 780);
  $effect(() => {
    if (!open) return;
    const m = matchMedia('(max-width:780px)');
    const measure = () => (narrow = m.matches);
    measure();
    m.addEventListener('change', measure);
    return () => m.removeEventListener('change', measure);
  });
  function select(uid: string) {
    edited = '';
    chosen = narrow && chosen === uid ? '' : uid;
    tick().then(() => {
      if (narrow && chosen) revealClaim();
      else if (narrow) rows?.querySelector<HTMLButtonElement>('[data-id="' + CSS.escape(uid) + '"] button')?.focus({ preventScroll: true });
      else if (!narrow) holder?.querySelector('.winner-editor .paper-card__paper')?.scrollTo(0, 0);
    });
  }
  let progress = $state<Record<string, 'pending' | 'saved'>>({});
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  function saving(w: Row, field: WinnerField, value: string) {
    chosen = edited = w.uid;
    const key = w.uid + field;
    clearTimeout(timers.get(key));
    progress[key] = 'pending';
    model.typeWinner(w.source, field, value);
  }
  $effect(() => {
    for (const w of all)
      for (const field of ['name', 'notes'] as const) {
        const key = w.uid + field;
        if (progress[key] !== 'pending' || w[field].trim() !== (w.source[field] ?? '')) continue;
        progress[key] = 'saved';
        timers.set(
          key,
          setTimeout(() => {
            delete progress[key];
            timers.delete(key);
          }, 1150),
        );
      }
  });
  function cancelTimers() {
    for (const id of timers.values()) clearTimeout(id);
    timers.clear();
  }
  let correction = $state<{ uid: string; remove: boolean; id: string; at: number } | null>(null);
  const correctionError = $derived(correction && (model.show.lastRejection?.reqId === correction.id ||
    model.show.now - correction.at > timeoutMs));
  const savingCorrection = $derived(!!correction && !correctionError);
  function changeList(deleted: boolean, uid = '') {
    archived = deleted;
    query = edited = '';
    chosen = uid;
    rows?.scrollTo(0, 0);
    if (uid) tick().then(revealClaim);
  }
  function changeVisibility(w: Row) {
    if (!book || savingCorrection || !model.can('winnerArchive')) return;
    model.saveWinner(w.uid);
    const remove = w.removed === null;
    const id = model.act('winnerArchive', { targetGame: book.gameId, claimId: w.uid, version: book.version, remove });
    if (id) correction = { uid: w.uid, remove, id, at: model.show.now };
  }
  $effect.pre(() => {
    const target = correction && all.find(w => w.uid === correction?.uid);
    if (correction && target && (target.removed !== null) === correction.remove) {
      reflow();
      if (!correction.remove) changeList(false, target.uid);
      else if (chosen === target.uid) chosen = edited = '';
      correction = null;
    }
    if (archived && !removed.length) changeList(false);
  });
  function reset() {
    query = '';
    chosen = '';
    edited = '';
    sort = 'givenAt';
    asc = true;
    cancelTimers();
    progress = {};
    handoff = null;
    correction = null;
    rows?.scrollTo(0, 0);
  }
  onDestroy(cancelTimers);
  function others(w: Row) {
    return winners.filter((x) => x.uid !== w.uid && x.number === w.number && x.type === w.type);
  }
</script>

{#snippet delivered(stamp: number)}
  {@const date = new Date(stamp)}
  {@const full = date.toLocaleString('ca-ES')}
  <time datetime={date.toISOString()} title={full} aria-label={full}>
    {model.show.now < stamp + freshFor ? 'ara' : format.format(date)}
  </time>
{/snippet}
{#snippet feedback(w: Row, field: WinnerField)}
  {@const status = progress[w.uid + field]}
  <span class="field-state" data-anim="field-state" aria-live="polite">
    {#if status === 'pending' && !model.online}<small>Sense connexió</small>{:else if status === 'pending'}<span
        class="pending-dots"
        aria-hidden="true"
      >
        •••
      </span><span class="visually-hidden">Desant</span>
    {:else if status === 'saved'}<span class="saved-tick"><Icon name="check" /><span class="visually-hidden">Desat</span></span>{/if}
  </span>
{/snippet}
{#snippet ticket(w: Row)}
  {@const peers = archived ? [] : others(w)}
  {@const collision = archived && winners.some(active => samePrize(active.source, w.source))}
  {@const kind = kindOf(w)}
  {@const planned = plan?.rounds.find((r) => r.number === w.number)}
  {@const gift = planned ? prizeBundleOf(planned, kind) : []}
  <section data-anim="claim" class="winner-editor" aria-label={'Dades del cartró ' + w.id}>
    <PaperCard class="prize-slip" layout="ticket" ribbon={ticketRibbon(kind)} aria-label={w.round + ' · ' + w.type}>
      {#snippet heading()}
        <div class="record-head">
          <h2><Icon name="ticket" alone />#{w.id}</h2>
          <div class="round-info"><RoundMark kind={w.roundKind} /><span>{w.round}</span></div>
          {#if narrow}<MiniButton size="xs" class="done" color="gold" label="Fet" onclick={() => select(w.uid)} />{/if}
        </div>
      {/snippet}
      {#if w.manual}<small class="manual-tag">Afegit manualment</small>{/if}
      {#if peers.length}
        <div class="joint">
          Premi compartit amb
          {#each peers as peer}<MiniButton
              size="xs"
              label={'#' + peer.id}
              onclick={() => {
                query = '';
                select(peer.uid);
              }}
            />{/each}
        </div>
      {/if}
      <label class="given-control" data-anim="handoff">
        <input
          type="checkbox"
          name="given"
          aria-label="Premi lliurat"
          checked={w.givenAt !== null}
          disabled={archived || !model.can('winnerInfo') || !!(handoff && !failed)}
          onchange={(e) => hand(w, e.currentTarget)}
        />
        <Icon name="check" alone />
        <span>Premi lliurat</span>
        {#if handoff?.uid === w.uid}<span role="status">{failed ? 'Sense resposta' : '…'}</span>{/if}
        {#if w.givenAt !== null}{@render delivered(w.givenAt)}{/if}
      </label>
      <TextField
        readonly={archived}
        name="winner"
        label="Nom"
        labelIcon="user"
        autocomplete="off"
        maxlength={80}
        value={w.name}
        oninput={(e) => saving(w, 'name', e.currentTarget.value)}
        onblur={() => model.saveWinner(w.uid)}
        onkeydown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      >
        {#snippet labelStatus()}{@render feedback(w, 'name')}{/snippet}
      </TextField>
      <TextField
        readonly={archived}
        name="notes"
        labelIcon="notebook"
        label="Notes de l’equip"
        rows={2}
        maxlength={500}
        value={w.notes}
        oninput={(e) => saving(w, 'notes', e.currentTarget.value)}
        onblur={() => model.saveWinner(w.uid)}
      >
        {#snippet labelStatus()}{@render feedback(w, 'notes')}{/snippet}
      </TextField>
      {#if book}
        {#if archived}
          <div class="restore-prize">
            <span>Eliminat · {new Date(w.removed!).toLocaleString('ca-ES', {dateStyle:'short',timeStyle:'short'})}</span>
            {#if collision}<span>Aquest premi ja té un registre actiu.</span>
            {:else}<MiniButton color="gold" size="s" icon="undo" label="Restaura" disabled={!model.can('winnerArchive') || savingCorrection}
              onclick={() => changeVisibility(w)} />{/if}
          </div>
        {:else}
          <Hold icon="trash" class="archive-prize" layout="row" variant="plain" color="red" label="Elimina del registre"
            disabled={!model.can('winnerArchive') || savingCorrection || !!(handoff && !failed)}
            onconfirm={() => changeVisibility(w)} />
        {/if}
        {#if correctionError && correction?.uid === w.uid}<p role="status">No s’ha confirmat el canvi. Torna-ho a provar.</p>{/if}
      {/if}
      {#snippet tail()}
        <div class="bundle-head">
          <h3><Icon name="gift" />{kind === 'line' ? 'Premi de línia' : 'Premis del lot'}</h3>
          {#if planned}
            <MiniButton size="xs" icon="book-open" label="Tots els premis" aria-label={`Tots els premis · ${w.round}`}
              aria-haspopup="dialog" data-testid="winner-prizes" onclick={() => onprizes(w.number)} />
          {/if}
        </div>
        <ul class="bundle">
          {#each gift as item}
            {@const sponsor = item.sponsorId ? sponsors.get(item.sponsorId) : null}
            <li>
              <b>{item.title}</b>{#if item.detail}
                · {item.detail}{/if}{#if sponsor}<span> · {sponsor}</span>{/if}
            </li>
          {:else}<li>Sense premi</li>{/each}
        </ul>
      {/snippet}
    </PaperCard>
  </section>
{/snippet}
{#if open}
  <Sheet
    kind="winners"
    id="show-winners"
    label="Guanyadors"
    onclose={() => {
      open = false;
      reset();
      archived = adding = false;
    }}
  >
    <header class="winners-head">
      <div class="winners-summary">
        <h1><Icon name={archived ? 'trash' : 'trophy'} alone />{archived ? 'Eliminats' : 'Guanyadors'}</h1>
        {#if !archived}<div class="tallies" aria-live="polite">
          <Chip size="s" color="gold" label={outstanding + (outstanding === 1 ? ' pendent' : ' pendents')} />
          <Chip
            size="s"
            color="green"
            icon="check"
            label={winners.length - outstanding + (winners.length - outstanding === 1 ? ' lliurat' : ' lliurats')}
          />
        </div>{/if}
      </div>
      <div class="register-tools">
      {#if shown.length}
        <search class="regtools">
          <TextField
            class="quiet-label"
            type="search"
            name="search"
            label="Cerca per cartró, nom o ronda"
            prefixIcon="magnifier"
            placeholder="Cerca per cartró, nom o ronda"
            bind:value={query}
            clearable
            onclear={() => {
              edited = '';
              chosen = '';
              if (rows) rows.scrollTop = 0;
            }}
            oninput={() => {
              edited = '';
              chosen = '';
              if (rows) rows.scrollTop = 0;
            }}
          />
          <span aria-live="polite" class="visually-hidden">{matches.length} registres</span>
        </search>
      {/if}
      {#if removed.length}
        <MiniButton size="s" color="grey" icon={archived ? 'trophy' : 'trash'}
          label={archived ? 'Actius' : String(removed.length)}
          aria-label={archived ? 'Actius · Guanyadors' : removed.length + ' eliminats'}
          title={archived ? 'Guanyadors actius' : 'Eliminats'} onclick={() => changeList(!archived)} />
      {/if}
      {#if book && !archived}
        <MiniButton size="s" color="gold" icon="plus" label="Afegeix"
          aria-label="Afegeix un guanyador" disabled={!model.can('winnerAdd') || !plan?.rounds.length}
          onclick={() => adding = true} />
      {/if}
      </div>
    </header>
    {#if adding}<ManualWinner onclose={() => adding = false} onselect={(id, deleted) => changeList(deleted, id)} />{/if}
    {#if !shown.length}
      <div class="empty-winners">
        <Icon name="trophy" />
        <h2>{removed.length ? 'Cap guanyador actiu' : 'Encara no hi ha guanyadors'}</h2>
        {#if removed.length}
          <MiniButton icon="trash" size="s" label="Veure els eliminats" onclick={() => changeList(true)} />
        {:else}<p>Quan es confirmi el primer premi, aquí en podràs anotar el nom.</p>{/if}
      </div>
    {:else}
      <div class="records" data-private="true" bind:this={holder} class:nomatch={!matches.length}>
        <div class="record-list">
          <!-- svelte-ignore a11y_no_noninteractive_tabindex (keyboard users can scroll the labelled region) -->
          <div class="ledgerlist" role="region" aria-label="Llista de guanyadors" tabindex="0" bind:this={rows}>
            {#if matches.length}
              <table>
                <thead>
                  <tr>
                    {#each cols as [k, label]}<th scope="col" aria-sort={sort === k ? (asc ? 'ascending' : 'descending') : undefined}>
                        <button onclick={() => sortBy(k)}>
                          {label}{#if sort === k}{#key asc}<Icon name={asc ? 'arrow-up' : 'arrow-down'} />{/key}{/if}
                        </button>
                      </th>{/each}
                  </tr>
                </thead>
                <tbody>
                  {#each matches as w (w.uid)}
                    {@const selected = narrow ? chosen === w.uid : active?.uid === w.uid}
                    <!-- svelte-ignore a11y_click_events_have_key_events a11y_no_noninteractive_element_interactions (the first cell contains the same native button for keyboard and assistive use) -->
                    <tr
                      class="record"
                      data-id={w.uid}
                      data-delivered={w.givenAt !== null ? true : undefined}
                      data-open={selected ? '' : undefined}
                      onclick={(e) => {
                        if (e.target instanceof Element && !e.target.closest('button')) e.currentTarget.querySelector('button')?.click();
                      }}
                    >
                      <th scope="row">
                        <button
                          aria-label={'Cartró ' + w.id + ' · ' + w.round + ' · ' + w.type + ' · ' + (w.name || 'Sense nom')}
                          aria-pressed={selected}
                          onclick={() => select(w.uid)}
                        >
                          #{w.id}
                        </button>
                      </th>
                      <td>
                        {#if w.roundKind !== 'normal'}<span class="round-symbol" title={w.round}>
                            <RoundMark kind={w.roundKind} /><span class="visually-hidden">{w.round}</span>
                          </span>{:else if /^\d+$/.test(short(w))}<span class="round-number">{short(w)}</span>{:else}{short(w)}{/if}
                      </td>
                      <td><Chip class="prize-kind" size="s" color={PRIZE_COLOR[kindOf(w)]} variant="solid" label={w.type} /></td>
                      <td class:unnamed={!w.name}>
                        {w.name || '-'}{#if w.notes}<span class="hasnote" title={w.notes}>
                            <Icon name="notebook" /><span class="visually-hidden">Amb notes</span>
                          </span>{/if}
                      </td>
                      <td>
                        {#if w.givenAt !== null}<span class="given"><Icon name="check" />{@render delivered(w.givenAt)}</span>{:else}<span
                            class="not-yet"
                          >
                            Pendent
                          </span>{/if}
                      </td>
                    </tr>
                    {#if selected && narrow}<tr><td class="editor-cell" colspan="5">{@render ticket(w)}</td></tr>{/if}
                  {/each}
                </tbody>
              </table>
            {:else}
              <div class="empty-winners">
                <h2>Cap coincidència</h2>
                <MiniButton class="done" label="Mostra’ls tots" color="gold" onclick={reset} />
              </div>
            {/if}
          </div>
        </div>
        {#if !narrow && active}{#key active.uid}{@render ticket(active)}{/key}{/if}
      </div>
    {/if}
  </Sheet>
{/if}

<style>
  @layer app {
    .bundle-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
    }
  }
</style>
