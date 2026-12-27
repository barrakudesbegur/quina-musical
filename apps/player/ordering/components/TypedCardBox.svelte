<script lang="ts">
  // The card typed on this page (UX.md § 7.5; comandes ADR 0021), in «Targeta»'s panel: one box of ours, a TextField's
  // (its label, paper, ink line and ring), around Redsys's frame with its three fields: the number, and under it the
  // expiry and the CVV. Redsys's empty header and its foot stay outside the box. The ring follows the active element,
  // since the page can't see inside the frame. While the frame loads the box keeps its height, still; its fields fade in
  // (`typed-card-in`). What's wrong with the card is said in a red box under it. It goes when the frame can't be used
  // (`form.phase` failed): its panel says «A la pàgina segura del banc.» then.
  import { untrack } from 'svelte';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import '../../../../packages/ui/components/text-field.css';
  import { motionAllowed } from '../../../../packages/ui/motion/allowed.ts';
  import { FRAME_HEADER_PX, FRAME_ROWS_PX } from '../logic/card-frame.ts';
  import type { TypedCardForm } from '../pay/typed-card.svelte.ts';
  import { O } from '../strings.ts';

  interface Props {
    form: TypedCardForm;
  }

  let { form }: Props = $props();
  const uid = $props.id();
  let root: HTMLDivElement | undefined = $state();

  // Something wrong with the card: the box into view (`card-fix`), as the Cistella's button is far below it. The focus
  // stays where it is: only the player can go to a field inside the frame.
  $effect(() => {
    if (form.error !== null && root !== undefined) root.scrollIntoView({ block: 'center', behavior: motionAllowed(root) ? 'smooth' : 'auto' });
  });

  function open(node: HTMLElement): () => void {
    const { backgroundColor, color } = getComputedStyle(node);
    return untrack(() => form.start({ background: backgroundColor, ink: color }));
  }
</script>

<div class="typed-card" role="group" aria-labelledby="{uid}-label" data-testid="typed-card" data-phase={form.phase} bind:this={root}>
  <div class="text-field" data-size="m" data-invalid={form.error !== null || undefined}>
    <span class="text-field__label" id="{uid}-label" data-look="plain">{O.payCard}</span>
    <div class="text-field__box typed-card__box" data-inside={form.inside || undefined} aria-busy={form.phase === 'loading'} {@attach open}>
      {#if form.src !== null}
        {#key form.src}
          <iframe
            class="typed-card__frame"
            src={form.src}
            title={O.typedFrame}
            style:margin-block-start="-{FRAME_HEADER_PX}px"
            style:block-size="{FRAME_ROWS_PX + FRAME_HEADER_PX}px"
            scrolling="no"
            sandbox="allow-same-origin allow-scripts allow-modals allow-popups"
            aria-describedby={form.error === null ? undefined : `${uid}-error`}
            onload={() => { form.loaded(); }}
            {@attach form.attach}
          ></iframe>
        {/key}
      {/if}
    </div>
  </div>
  {#if form.error !== null}
    <Notice id="{uid}-error" layout="box" color="red" icon="warning" live="assertive" text={form.error} data-anim="notice-drop" data-testid="typed-card-error" />
  {/if}
</div>

<style>
  @layer app {
    .typed-card {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2);
    }

    /* The frame's two rows, and the box's own line round them. */
    .typed-card__box {
      display: block;
      overflow: hidden;
      block-size: calc(104px + 2 * var(--field-border));
      padding: 0;
    }

    .typed-card__box[data-inside] {
      outline: 3px solid var(--color-focus);
      outline-offset: 2px;
    }

    .typed-card__frame {
      display: block;
      inline-size: 100%;
      border: 0;
      outline: 0;
      /* The frame is light: without this a dark page paints its background behind it. */
      color-scheme: var(--paper-scheme);
    }

    .typed-card[data-phase='loading'] .typed-card__frame {
      opacity: 0;
    }

    .typed-card[data-phase='ready'] .typed-card__frame {
      animation: typed-card-in 180ms var(--ease-out);
    }

    @keyframes typed-card-in {
      from {
        opacity: 0;
      }
    }
  }
</style>
