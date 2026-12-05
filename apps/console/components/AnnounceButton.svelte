<!--
  «Anunci» (the user, 5 Dec 2026: "an anouncement button, that plays the chime and enters parlem mode"): narrow, just
  before Parlem in the thumb cluster wherever Parlem shows (ThumbCluster), the bell over the word, in Parlem's colour
  family (ACTIONS.announce: soft cyan). One tap sends `announce`: the engine turns Parlem on (from Aguanta it switches to
  Parlem; already on, it stays) and rings the chime over the ducked music; in Pausa, whose Parlem is on, the chime alone.
  Momentary: it never shows pressed, Parlem does. While the chime rings (the state's `chime`, from any console's press)
  it is lit and its bell swings for the chime's length (ANIMATIONS.md › announce-ring; still and lit under reduced
  motion), and a tap does nothing. It acts where Parlem's tap does (logic/announce.ts), and is locked whenever Parlem's
  button is, by the same console (D234's hold elsewhere, Q33's open pad): disabled, the padlock in the bell's place.
-->
<script lang="ts">
  import { getConsole } from '../context.ts';
  import { ACTIONS } from '../actions.ts';
  import { announceSends, announceView } from '../logic/announce.ts';
  import { S } from '../strings.ts';
  import Button from '../../../packages/ui/components/Button.svelte';

  const model = getConsole();
  const uid = $props.id();
  const lock = $derived(model.holdLock('talk'));
  const view = $derived(announceView({ canAnnounce: model.can('announce'), lockedBy: lock?.by ?? null, chime: model.show.state?.chime ?? null }));
  const description = $derived(
    lock ? (lock.why === 'held' ? S.cluster.heldElsewhereLong(lock.by) : S.cluster.padHeldLong(lock.by)) : view.ringing ? S.cluster.announceRinging : S.cluster.announceLong,
  );

  function press(): void {
    if (announceSends(view)) model.act('announce');
  }
</script>

<Button
  {...ACTIONS.announce}
  icon={lock ? 'lock' : ACTIONS.announce.icon}
  lit={view.ringing}
  swing={view.ringing}
  disabled={!view.enabled}
  style="--button-swing-ms: {view.swingMs}ms"
  aria-describedby="{uid}-what"
  data-testid="announce"
  data-ringing={view.ringing || undefined}
  onclick={press}
/>
<span class="visually-hidden" id="{uid}-what">{description}</span>
