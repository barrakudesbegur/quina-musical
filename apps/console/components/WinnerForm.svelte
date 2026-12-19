<!--
  A winner's name (optional) and notes, PRIVATE (console and cloud data only), editable at any time. Every winner comes
  with their card's number (shown with the form), so there's no slip number to note (D388).
  What's typed is the model's (ConsoleModel.winnerDraft, logic/winner-drafts.ts; F11), never a value drawn from the
  snapshot: a new snapshot (a Celebration music change, any state) brings new winner objects, and a field derived from
  them would lose what's being typed. A field nobody typed in here follows the engine's value, so consoles stay in sync.
  It saves as it's typed (F12): a moment after the last key, at once when a field is left or Enter is pressed in the
  name; where «Desa» was, a small status says «Desant…», «Desat», or that it waits for the connection.
-->
<script lang="ts">
  import type { WinnerInfo } from '@quina/protocol';
  import { getConsole } from '../context.ts';
  import { S } from '../strings.ts';
  import TextField from '../../../packages/ui/components/TextField.svelte';

  interface Props {
    winner: WinnerInfo;
    compact?: boolean;
    /** A heading for the form, e.g. the card. */
    title?: string | null;
  }

  let { winner, title = null, compact = false }: Props = $props();

  const model = getConsole();
  const uid = $props.id();
  const draft = $derived(model.winnerDraft(winner));
  const status = $derived(model.winnerSaveStatus(winner));
  const STATUS_TEXT = { empty: '', saving: S.winnerForm.saving, saved: S.winnerForm.saved, offline: S.winnerForm.offline } as const;
  const saveNow = () => model.saveWinner(winner.claimId);

  function onsubmit(e: SubmitEvent): void {
    e.preventDefault();
    saveNow();
  }
</script>

<form class="winner-form" class:compact data-state={status} {onsubmit} aria-labelledby={title ? `${uid}-title` : undefined}>
  {#if title}<h4 class="winner-form__title" class:winner-id={compact} id="{uid}-title">{title}</h4>{/if}
  <TextField label={S.winnerForm.name} maxlength={80} autocomplete="off" enterkeyhint="done" value={draft.name.text} oninput={(e) => model.typeWinner(winner, 'name', e.currentTarget.value)} onblur={saveNow} />
  <TextField label={S.winnerForm.notes} rows={2} maxlength={500} value={draft.notes.text} oninput={(e) => model.typeWinner(winner, 'notes', e.currentTarget.value)} onblur={saveNow} />
  <p class="winner-form__status" role="status" data-status={status}>{STATUS_TEXT[status]}</p>
  {#if !compact}<p class="winner-form__privacy">{S.winnerForm.privacy}</p>{/if}
</form>
