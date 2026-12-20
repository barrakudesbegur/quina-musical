<script lang="ts">
  import { allPrizeRecords, roundCardType, roundSide, samePrize, type WinKind } from '@quina/protocol';
  import { onMount, tick } from 'svelte';
  import Dialog from '../../../packages/ui/components/Dialog.svelte';
  import MiniButton from '../../../packages/ui/components/MiniButton.svelte';
  import TextField from '../../../packages/ui/components/TextField.svelte';
  import SegmentedControl from '../../../packages/ui/components/SegmentedControl.svelte';
  import { roundTitle } from '../../../packages/ui/plan.ts';
  import { getConsole } from '../context.ts';
  import { roundCards } from '../logic/future.ts';
  import RoundPicker from './RoundPicker.svelte';

  let { onclose, onselect }: { onclose: () => void; onselect: (id: string, removed: boolean) => void } = $props();
  const model = getConsole();
  const snapshot = $derived(model.show.state);
  const rounds = $derived(model.plan?.rounds ?? []);
  const game = model.show.state?.winnerBook?.gameId;
  let number = $state(model.show.flow.intro?.round ?? model.show.state?.round.number ?? 0);
  const round = $derived(rounds.find(r => r.number === number) ?? rounds[0]);
  let prize = $state<'line' | 'bingo'>('bingo');
  const kind = $derived<WinKind>(round?.kind === 'desgraciat' ? 'standing' : prize);
  let card = $state(''), name = $state(''), attempted = $state(false), open = $state(true);
  let awaiting = $state<{ id: string; since: number } | null>(null);
  const problem = $derived(awaiting && model.show.lastRejection?.reqId === awaiting.id
    ? 'No s’ha pogut afegir. Revisa la llista i torna-ho a provar.'
    : awaiting && model.show.now - awaiting.since > 5000 ? 'Sense resposta del Mac. Revisa la llista.' : '');
  const canAdd = $derived(model.can('winnerAdd') && !!game && game === snapshot?.winnerBook?.gameId && !!round);
  const valid = $derived(round && model.catalog ? roundCards(model.catalog.cards, roundCardType(round), roundSide(round)) : null);
  const existing = $derived(snapshot && round && card ? allPrizeRecords(snapshot).filter(w =>
    !snapshot?.winnerBook?.promoted?.[w.claimId] && samePrize(w, { round: round.number, cardId: Number(card), kind })) : []);
  const duplicate = $derived(existing.find(w => snapshot?.winnerBook?.removed[w.claimId] == null) ?? existing[0]);
  const conflict = $derived(!!duplicate && (!duplicate.claimId.startsWith('manual-') || duplicate.name !== (name.trim() || null)));
  const busy = $derived(!!awaiting && !problem && !conflict);
  const deleted = $derived(duplicate && snapshot?.winnerBook?.removed[duplicate.claimId] != null);
  const invalid = $derived(!/^[0-9]{1,5}$/.test(card) || Number(card) < 1 || (valid && !valid.some(c => c.id === Number(card))));
  let input: HTMLInputElement | HTMLTextAreaElement | undefined;
  onMount(() => { void tick().then(() => input?.focus({ preventScroll: true })); });
  let result: { id: string; removed: boolean } | null = null;
  function showRecord(id: string, removed: boolean) {
    result = { id, removed };
    open = false;
  }
  $effect(() => {
    if (busy && duplicate && !deleted && snapshot?.winnerBook?.gameId === game) showRecord(duplicate.claimId, false);
  });
  function add(event: SubmitEvent) {
    event.preventDefault();
    attempted = true;
    if (!canAdd || !round || !game || invalid || busy || !snapshot?.winnerBook) return;
    if (duplicate) return showRecord(duplicate.claimId, !!deleted);
    const id = model.act('winnerAdd', { targetGame: game, version: snapshot.winnerBook.version,
      round: round.number, cardId: Number(card), kind, name: name.trim() });
    if (id) awaiting = { id, since: model.show.now };
  }
</script>

<Dialog title="Afegeix un guanyador" class="manual-winner" icon="trophy" size="m" role="dialog" bind:open
  dismiss={busy ? 'closerequest' : 'any'} oncancel={() => { if (!busy) open = false; }}
  onclose={() => { onclose(); if (result) onselect(result.id, result.removed); }}>
  <form data-private="true" onsubmit={add} novalidate>
    {#if round}
      <strong class="picked-round">{roundTitle(round, model.plan)}</strong>
      <RoundPicker {rounds} number={round.number} disabled={busy} onpick={n => { number = n; attempted = false; }} />
      <SegmentedControl size="s" label="Premi" disabled={busy || round.kind === 'desgraciat'}
        options={round.kind === 'desgraciat' ? [{ id: 'bingo', label: 'Quina', icon: 'trophy' }] :
          [{ id: 'line', label: 'Línia', icon: 'rosette' }, { id: 'bingo', label: 'Quina', icon: 'trophy' }]}
        value={kind === 'standing' ? 'bingo' : prize} onchange={v => { prize = v === 'line' ? 'line' : 'bingo'; }} />
      <div class="claim-inputs">
        <TextField name="manual-card" bind:element={input} label="Cartró" labelIcon="ticket" required inputmode="numeric" pattern="[0-9]+"
          autocomplete="off" disabled={busy} maxlength={5} bind:value={card}
          invalid={attempted && !!invalid} oninput={() => { attempted = false; }} />
        <TextField name="manual-name" label="Nom" labelIcon="user" autocomplete="off" disabled={busy} maxlength={80} bind:value={name} />
      </div>
    {/if}
    <p role="status" class="register-feedback">
      {#if !canAdd}{round ? 'Sense connexió amb la partida.' : 'Cal un pla amb rondes.'}
      {:else if problem}{problem}
      {:else if attempted && invalid}Introdueix un número de cartró vàlid per a aquesta ronda.
      {:else if duplicate && !busy}{deleted ? 'Aquest premi és a Eliminats.' : 'Aquest premi ja és al registre.'}
      {:else}Només s’afegeix al registre de premis. La partida continua igual.{/if}
    </p>
    <div class="register-actions">
      <MiniButton label="Cancel·la" type="button" size="s" disabled={busy} onclick={() => open = false} />
      <MiniButton label={busy ? 'Afegint…' : duplicate ? 'Veure el registre' : 'Afegeix'} type="submit"
        size="s" color="gold" icon={duplicate ? 'eye' : 'plus'} disabled={busy || !canAdd} />
    </div>
  </form>
</Dialog>
