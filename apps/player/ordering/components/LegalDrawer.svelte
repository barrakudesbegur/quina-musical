<script lang="ts">
  // «Qui ven i condicions» (4 Dec, the user: "the bottom part has too many things. we can simply put a info link button
  // that moves that info to a separate drawer … the legal texts should also be provided via api so we can display them
  // in the quina app without leaving"): one drawer over the bar drawer, from the Cistella's info link (and an order's
  // «Paga»), with comandes's legal texts (`GET …/legal`, comandes c84b762) in their order: who sells and the terms
  // («sale»: the seller's facts first), then the privacy policy («privacy»). Each block as comandes gives it: a heading,
  // a paragraph (its spans joined as they come; a `note` one muted: the seller isn't filled in yet), a bulleted list,
  // the seller's facts (a definition list). An `https:` link opens outside the app, `mailto:` and `tel:` go to the
  // phone's own apps. Only what comandes returns shows (a document it doesn't send isn't drawn); while it loads, a quiet
  // line; if it fails, why and «Torna-ho a provar».
  import Button from '../../../../packages/ui/components/Button.svelte';
  import Notice from '../../../../packages/ui/components/Notice.svelte';
  import type { LegalSpan } from '../../../../packages/comandes/index.ts';
  import Drawer from '../../components/Drawer.svelte';
  import type { OrderingStore } from '../model.svelte.ts';
  import { O } from '../strings.ts';

  interface Props {
    store: OrderingStore;
    onclose: () => void;
  }

  let { store, onclose }: Props = $props();

  $effect(() => {
    void store.loadLegal();
  });

  const documents = $derived(store.legal?.documents ?? []);
  /** A link that leaves the app (https or http): a new tab; mailto and tel open the phone's apps in place. */
  const outside = (href: string): boolean => /^https?:/u.test(href);
</script>

{#snippet spans(list: readonly LegalSpan[])}
  {#each list as span, i (i)}
    {#if span.href !== undefined}
      {#if outside(span.href)}
        <a class="legal__link" href={span.href} target="_blank" rel="noopener noreferrer">{#if span.strong}<strong>{span.text}</strong>{:else}{span.text}{/if}<span class="visually-hidden"> {O.opensOutside}</span></a>
      {:else}
        <a class="legal__link" href={span.href}>{#if span.strong}<strong>{span.text}</strong>{:else}{span.text}{/if}</a>
      {/if}
    {:else if span.strong}<strong>{span.text}</strong>{:else}{span.text}{/if}
  {/each}
{/snippet}

<Drawer name="legal" title={O.legalTitle} {onclose}>
  <div class="legal" data-testid="legal">
    {#if store.legal === null}
      {#if store.legalStatus === 'error'}
        <div class="legal__error">
          <Notice layout="box" color="red" icon="warning" text={O.legalError} live="assertive" />
          <Button color="navy" size="m" icon="reload" label={O.retry} onclick={() => void store.loadLegal()} />
        </div>
      {:else}
        <p class="legal__loading" role="status">{O.legalLoading}</p>
      {/if}
    {/if}
    {#each documents as document (document.id)}
      <section class="legal__document" aria-labelledby="legal-{document.id}" data-document={document.id}>
        <h3 class="legal__title" id="legal-{document.id}">{document.title}</h3>
        {#each document.blocks as block, i (i)}
          {#if block.type === 'heading'}
            <h4 class="legal__heading">{block.text}</h4>
          {:else if block.type === 'paragraph'}
            <p class="legal__paragraph" data-note={block.note === true || undefined}>{@render spans(block.spans)}</p>
          {:else if block.type === 'list'}
            <ul class="legal__list">
              {#each block.items as item, j (j)}<li>{@render spans(item)}</li>{/each}
            </ul>
          {:else}
            <dl class="legal__facts">
              {#each block.items as fact, j (j)}
                <div class="legal__fact"><dt>{fact.label}</dt><dd>{@render spans(fact.spans)}</dd></div>
              {/each}
            </dl>
          {/if}
        {/each}
      </section>
    {/each}
  </div>
</Drawer>

<style>
  @layer app {
    .legal {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-6, 2rem);
      padding-block-end: var(--space-4);
      color: var(--color-text);
      font-size: 1rem;
      font-weight: 700;
      line-height: 1.45;
    }

    .legal__document {
      display: grid;
      gap: var(--space-3);
    }

    /* The documents' and the blocks' titles in the text face, as the Cistella's section labels (UX.md § 1.8). */
    .legal__title,
    .legal__heading {
      margin: 0;
      font-family: var(--font-body);
      font-weight: var(--font-weight-strong);
      text-wrap: balance;
    }

    .legal__title {
      font-size: var(--text-sm);
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }

    .legal__heading {
      margin-block-start: var(--space-2);
      font-size: 1.0625rem;
    }

    .legal__paragraph,
    .legal__list {
      margin: 0;
      text-wrap: pretty;
      overflow-wrap: anywhere;
    }

    .legal__list {
      display: grid;
      gap: var(--space-1);
      padding-inline-start: 1.25em;
    }

    .legal__paragraph[data-note] {
      color: var(--color-text-muted);
    }

    .legal__facts {
      display: grid;
      gap: var(--space-2);
      margin: 0;
    }

    .legal__fact {
      display: grid;
      gap: 2px;
    }

    .legal__fact dt {
      color: var(--color-text-muted);
      font-size: var(--text-sm);
      font-weight: 800;
    }

    .legal__fact dd {
      margin: 0;
      overflow-wrap: anywhere;
    }

    .legal__link {
      color: var(--color-gold);
      text-decoration-thickness: 0.1em;
      text-underline-offset: 0.18em;
    }

    .legal__loading {
      margin: 0;
      color: var(--color-text-muted);
    }

    .legal__error {
      display: grid;
      gap: var(--space-3);
    }
  }
</style>
