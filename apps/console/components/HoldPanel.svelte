<!-- During a Hold: why, for how long, Hold music, and Resume. -->
<script lang="ts">
  import { formatCountdown } from '../../../packages/rules/time.ts';
  import { getConsole } from '../context.ts';
  import { elapsedSec } from '../logic/countdown.ts';
  import { resumeCommand } from '../logic/hold-modes.ts';
  import { S, holdReasonText } from '../strings.ts';
  import Icon from './Icon.svelte';
  import Switch from '../../../packages/ui/components/Switch.svelte';

  const model = getConsole();
  const snap = $derived(model.show.state);
  const hold = $derived(snap?.hold ?? null);
  // «Reprèn» (D347): back to the song over one, else the next song (Parlem off only ends Parlem).
  const resume = $derived(snap ? resumeCommand(snap) : null);
  const press = () => {
    if (resume?.cmd === 'next') model.act('next');
    else if (resume) model.act('hold', resume.args);
  };
</script>

{#if snap && hold}
  <section class="panel hold-panel" data-reason={hold.reason} aria-labelledby="hold-title">
    <h2 class="panel__title" id="hold-title">{S.hold.title}</h2>
    <p class="hold-panel__reason">{holdReasonText(hold.reason)}</p>
    <p class="hold-panel__since">{S.hold.since(formatCountdown(elapsedSec(hold.sinceMs, model.show.now)))}</p>
    <div class="hold-panel__actions">
      <Switch
        label={S.hold.holdMusic}
        checked={snap.holdMusic}
        note={snap.holdMusic ? S.hold.holdMusicOn : null}
        disabled={snap.holdMusic || !model.can('holdMusic')}
        onchange={() => model.act('holdMusic')}
      />
      <button type="button" class="action" data-color="orange" data-anim="press" disabled={!resume || !model.can(resume.cmd)} onclick={press}>
        <Icon name="play" /><span>{S.hold.resume}</span>
      </button>
    </div>
  </section>
{/if}
