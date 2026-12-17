<script lang="ts" module>
  // A card's own nino in the Desgraciat round's small view (StandTiles): one of the projector finale's poses (FINALE_POSES)
  // drawn from the shipped sticker itself, its body in the card's colour (`color`, set by stand.css) and every detail as
  // the sticker has it (logic/nino-art.ts). The file is fetched once per pose (the service worker keeps the build's
  // ninos); until it is in, the box keeps the figure's place, empty. Decoration: the tile's words say the state.
  import { ninoUrl, type NinoPose } from '../../../packages/ui/ninos.ts';
  import { ninoArt, type NinoArt } from '../logic/nino-art.ts';

  const arts = new Map<NinoPose, Promise<NinoArt | null>>();
  function artOf(pose: NinoPose): Promise<NinoArt | null> {
    let art = arts.get(pose);
    if (!art) {
      art = fetch(ninoUrl(pose))
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
        .then(ninoArt)
        .catch(() => {
          arts.delete(pose); // try again next time
          return null;
        });
      arts.set(pose, art);
    }
    return art;
  }
</script>

<script lang="ts">
  let { pose }: { pose: NinoPose } = $props();
  let art = $state<NinoArt | null>(null);
  $effect(() => {
    let live = true;
    void artOf(pose).then((a) => {
      if (live) art = a;
    });
    return () => {
      live = false;
    };
  });
</script>

<!-- The figure's aspect (`--nino-aspect`) lets stand.css lay it down on its back where it fell. -->
<span class="stand-nino" data-pose={pose} style:--nino-aspect={art?.aspect ?? 0.7}>
  {#if art}
    <svg viewBox={art.viewBox} aria-hidden="true" focusable="false">{@html art.inner}</svg>
  {/if}
</span>
