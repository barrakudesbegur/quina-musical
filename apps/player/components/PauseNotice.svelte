<script lang="ts">
  // The presenters' technical pause, in the drum's place (ANIMATIONS.md `pause`): the generic Notice's scene (E4) with
  // the meditating nino breathing (NINO_FOR.pause) over "Tornem de seguida". Historial, the cards and the drawers stay
  // as they are. `compact`: the strip size, when Ara shows the cards. Its container crossfades it in (AraHome);
  // reduced motion: the nino is still.
  import Nino from '../../../packages/ui/components/Nino.svelte';
  import Notice from '../../../packages/ui/components/Notice.svelte';
  import { ninoFor } from '../../../packages/ui/concepts.ts';
  import { S } from '../strings.ts';

  let { compact = false, progress, delta = $bindable(0) }: {
    compact?: boolean;
    progress?: number | undefined;
    delta?: number;
  } = $props();

  // Lay out both sizes once. The swipe keeps the outgoing height until commit and moves the switch
  // by the measured difference, even if the words wrap or a larger text size is in use.
  let box: HTMLDivElement;
  $effect(() => {
    const [full, strip] = box.querySelectorAll<HTMLElement>('.pause-notice');
    const art = full.querySelector<HTMLElement>('.pause-notice__nino')!;
    const target = strip.querySelector<HTMLElement>('.pause-notice__nino')!;
    const ro = new ResizeObserver(() => {
      delta = full.offsetHeight - strip.offsetHeight;
      box.style.setProperty('--rise', `${-delta}px`);
      // The breathing figure scales around its bottom centre. Offset measurements exclude that animation.
      box.style.setProperty('--dx', `${strip.clientLeft + target.offsetLeft - art.offsetLeft + (target.offsetWidth - art.offsetWidth) / 2}px`);
      box.style.setProperty('--dy', `${strip.clientTop + target.offsetTop + target.offsetHeight - art.offsetTop - art.offsetHeight}px`);
      box.style.setProperty('--shrink', String(1 - target.offsetHeight / Math.max(1, art.offsetHeight)));
    });
    for (const el of [full, strip, art, target]) ro.observe(el);
    return () => ro.disconnect();
  });
</script>

<div class="pause-looks" bind:this={box} style:--slide={progress} data-moving={progress !== undefined || undefined}>
  {#each ['full', 'strip'] as size}
    {@const hidden = compact !== (size === 'strip')}
    <Notice layout="scene" color="navy" class="pause-notice" data-size={size} text={S.pause} aria-hidden={hidden || undefined} live={hidden ? 'off' : 'polite'}>
      <Nino pose={ninoFor('pause', 0)} motion="breathe" class="pause-notice__nino" aria-hidden="true" />
    </Notice>
  {/each}
</div>

<style>
  @layer app {
  .pause-looks,
  .pause-looks :global(.pause-notice) {
    position: relative;
  }

  .pause-looks :global(.pause-notice[aria-hidden]) {
    position: absolute;
    inset: 0 0 auto;
    pointer-events: none;
  }

  .pause-looks:not([data-moving]) :global(.pause-notice[aria-hidden]) {
    visibility: hidden;
  }

  .pause-looks:not([data-moving]) {
    overflow: clip;
    overflow-clip-margin: 12px;
  }

  .pause-looks[data-moving] :global(.pause-notice[data-size='strip']) {
    opacity: var(--slide);
  }

  .pause-looks[data-moving] :global(.pause-notice[data-size='strip'] .pause-notice__nino) {
    visibility: hidden;
  }

  .pause-looks[data-moving] :global(.pause-notice[data-size='full'] .pause-notice__nino) {
    z-index: 1;
    transform-origin: 50% 100%;
    translate: calc(var(--slide) * var(--dx)) calc(var(--slide) * var(--dy));
    scale: calc(1 - var(--slide) * var(--shrink));
  }

  .pause-looks[data-moving] :global(.pause-notice[data-size='full'] .ds-notice__text) {
    translate: 0 calc(var(--slide) * var(--rise));
    opacity: calc(1 - 2 * var(--slide));
  }
  }
</style>
