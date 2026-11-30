<script lang="ts">
  // The menu loading (UX.md § 4.3; ANIMATIONS.md › Ordering `skeleton`): four still rows, a sticker disc and two bars
  // each, in the sheet's raised surface. No shimmer: a shimmer is a loop, and the drum owns motion. Screen readers
  // hear «Carregant el menú…».
  import { O } from '../strings.ts';

  const ROWS = [0.62, 0.48, 0.7, 0.54] as const;
</script>

<div class="menu-skeleton" data-testid="menu-skeleton">
  <span class="visually-hidden" role="status">{O.menuLoading}</span>
  {#each ROWS as width, i (i)}
    <div class="menu-skeleton__row" aria-hidden="true">
      <span class="menu-skeleton__disc"></span>
      <span class="menu-skeleton__bars">
        <span class="menu-skeleton__bar" style:inline-size="{width * 100}%"></span>
        <span class="menu-skeleton__bar menu-skeleton__bar--thin" style:inline-size="{width * 60}%"></span>
      </span>
      <span class="menu-skeleton__plus"></span>
    </div>
  {/each}
</div>

<style>
  @layer app {
    .menu-skeleton {
      display: grid;
      gap: var(--space-2);
    }

    .menu-skeleton__row {
      display: grid;
      grid-template-columns: 56px minmax(0, 1fr) 44px;
      align-items: center;
      gap: var(--space-3);
      min-height: 72px;
    }

    .menu-skeleton__disc,
    .menu-skeleton__bar,
    .menu-skeleton__plus {
      background: rgb(255 255 255 / 0.08);
    }

    .menu-skeleton__disc {
      inline-size: 56px;
      block-size: 56px;
      border-radius: 50%;
    }

    .menu-skeleton__bars {
      display: grid;
      gap: var(--space-2);
    }

    .menu-skeleton__bar {
      block-size: 14px;
      border-radius: 7px;
    }

    .menu-skeleton__bar--thin {
      block-size: 10px;
    }

    .menu-skeleton__plus {
      inline-size: 44px;
      block-size: 44px;
      border-radius: var(--radius-m, 12px);
    }
  }
</style>
