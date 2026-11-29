<!--
  A winner's name (optional) and notes, PRIVATE (console and cloud data only), editable at any time. Every winner comes
  with their card's number (shown with the form), so there's no slip number to note (D388).
  What's typed is the model's (ConsoleModel.winnerDraft, logic/winner-drafts.ts; F11), never a value drawn from the
  snapshot: a new snapshot (a Celebration music change, any state) brings new winner objects, and a field derived from
  them would lose what's being typed. A field nobody typed in here follows the engine's value, so consoles stay in sync.
-->
<script lang="ts">
  import type { WinnerInfo } from '@quina/protocol';
  import { getConsole } from '../context.ts';
  import { unsaved } from '../logic/winner-drafts.ts';
  import { S } from '../strings.ts';
  import TextField from '../../../packages/ui/components/TextField.svelte';

  interface Props {
    winner: WinnerInfo;
    /** A heading for the form, e.g. the card. */
    title?: string | null;
  }

  let { winner, title = null }: Props = $props();

  const model = getConsole();
  const uid = $props.id();
  const draft = $derived(model.winnerDraft(winner));
  const dirty = $derived(unsaved(draft));
  const saved = $derived(!dirty && Boolean(winner.name || winner.notes));

  function save(e: SubmitEvent): void {
    e.preventDefault();
    model.saveWinner(winner.claimId);
  }
</script>

<form class="winner-form" data-state={dirty ? 'dirty' : saved ? 'saved' : 'empty'} onsubmit={save} aria-labelledby={title ? `${uid}-title` : undefined}>
  {#if title}<h4 class="winner-form__title" id="{uid}-title">{title}</h4>{/if}
  <TextField label={S.winnerForm.name} maxlength={80} autocomplete="off" value={draft.name.text} oninput={(e) => model.typeWinner(winner, 'name', e.currentTarget.value)} />
  <TextField label={S.winnerForm.notes} rows={2} maxlength={500} value={draft.notes.text} oninput={(e) => model.typeWinner(winner, 'notes', e.currentTarget.value)} />
  <div class="winner-form__actions">
    <button type="submit" class="action" data-anim="press" disabled={!dirty || !model.can('winnerInfo')}>{S.winnerForm.save}</button>
    {#if saved}<span class="winner-form__saved" role="status">{S.winnerForm.saved}</span>{/if}
  </div>
  <p class="winner-form__privacy">{S.winnerForm.privacy}</p>
</form>
