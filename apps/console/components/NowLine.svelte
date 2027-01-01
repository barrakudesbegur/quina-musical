<!--
  «Ara sona» in one line (logic/now-line.ts; D196, D199), at the top of the left column where the full panel has no
  room: the claim pad, the finalists' pad, Cerca while its box has the focus (console.css shows it only then), and the
  Check board. The cover (a playlist track's too, F23; else a music tile), the title over its artist (two lines, each cut
  with an ellipsis), and at the right a small ring with no text: the play status (the questions page's Q3, the user's
  (b): no «Ara sona» label, and the indicator instead of the «baixa, d'abans de la comprovació» chip). The ring draws
  NowPlaying's looks (ring-looks.ts), and in a Check the music far down under it (D118, D191) as a speaker in the Hold's
  cyan; its words are only spoken. A throw song's chip starts the artist's line, as IntervalMusic's does (F48). No
  motion of its own: it changes with the song, and the ring keeps the Ring's.
-->
<script lang="ts">
  import Ring from '../../../packages/ui/components/Ring.svelte';
  import { CONSOLE } from '../config.ts';
  import { getConsole } from '../context.ts';
  import { songTitleOf } from '../logic/show-data.ts';
  import { lineStatus, nowLine } from '../logic/now-line.ts';
  import { nowRing } from '../logic/now-ring.ts';
  import { ACTIONS } from '../actions.ts';
  import { LINE_LOOKS, ringLabel, ringSeconds } from '../ring-looks.ts';
  import { S } from '../strings.ts';
  import Cover from './Cover.svelte';
  import Icon from './Icon.svelte';

  const model = getConsole();
  const snap = $derived(model.show.state);
  const ring = $derived(snap ? nowRing({ state: snap, flow: model.show.flow, nowMs: model.show.now, lastSec: CONSOLE.ringLastSec }) : null);
  const view = $derived.by(() => {
    if (!snap) return null;
    const check = model.show.flow.check;
    const step = check?.revealed.at(-1);
    // Keep an unopened hook private until the projector resolves it too.
    if (check && step && step.atMs >= check.startAtMs && !check.reviewing && !check.cue && check.kind !== 'standing'
      && !snap.pause && !snap.throwSong?.playing && model.checkNow >= step.atMs + step.durationMs && step.landed) {
      const songId = step.songId;
      const title = songTitleOf(songId, snap, model.catalog);
      if (title) return {
        sound: { kind: 'song' as const, songId, title, artist: model.catalog?.songs.get(songId)?.artist ?? '' },
        low: snap.checkParlem === true,
      };
    }
    return nowLine(snap, model.show.flow.scene, !ring?.holdMusic ? null : ring.state === 'checkFailed' ? 'error' : 'hold', model.catalog);
  });
  const sound = $derived(view?.sound ?? null);
  const status = $derived(view && ring ? lineStatus(view, ring.state) : null);
  const seconds = $derived(ring && status !== 'low' ? ringSeconds(ring) : null);
  const counting = $derived(status === 'auto' || status === 'autoLast' || status === 'suspense');
  const name = $derived.by(() => {
    switch (sound?.kind) {
      case 'throw':
      case 'playlist':
      case 'song':
        return { title: sound.title, artist: sound.artist };
      case 'music':
        return { title: sound.music === 'error' ? S.nowPlaying.errorMusic : sound.music === 'victory' ? S.celebration.music : S.nowPlaying.holdMusic, artist: '' };
      default:
        return { title: S.nowPlaying.nothing, artist: '' };
    }
  });
</script>

{#if view && sound}
  <section class="now-line" data-testid="now-line" data-sound={sound.kind} data-low={view.low || undefined} data-status={status ?? undefined} aria-label={S.nowLine.aria(name.artist ? `${name.title}, ${name.artist}` : name.title)}>
    {#if sound.kind === 'song'}
      <Cover songId={sound.songId} size="sm" />
    {:else if (sound.kind === 'playlist' || sound.kind === 'throw') && sound.cover}
      <Cover songId={null} src={sound.cover} size="sm" />
    {:else}
      <span class="cover cover--sm cover--missing" data-music={sound.kind === 'music' ? sound.music : undefined} aria-hidden="true"><Icon name="music" alone /></span>
    {/if}
    <div class="now-line__text" aria-hidden="true">
      <p class="now-line__title">{name.title}</p>
      {#if sound.kind === 'throw' || name.artist}
        <p class="now-line__artist">
          {#if sound.kind === 'throw'}<span class="now-line__chip" data-color={ACTIONS[sound.song].color}>{S.throws.names[sound.song].label}</span>{/if}
          {#if name.artist}<span class="now-line__artist-name">{name.artist}</span>{/if}
        </p>
      {/if}
    </div>
    {#if model.stale}
      <Ring class="now-line__ring" arc="none" color="slate" face="number" value="–" label={S.offline.timer} />
    {:else if ring && status}
      <Ring
        {...LINE_LOOKS[status]}
        class="now-line__ring"
        progress={counting && ring.countdown ? ring.countdown.remaining : null}
        value={seconds === null ? null : String(seconds)}
        unit=" s"
        label={status === 'low' ? S.nowLine.low : ringLabel(ring)}
        faceKey={status}
      />
    {/if}
  </section>
{/if}
