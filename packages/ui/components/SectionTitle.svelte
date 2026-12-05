<!--
  B17 · SectionTitle: a page's section title (section-title.css): small capitals in the text face, tracked, soft. A
  heading (`level`, h2–h4; h3 by default, a drawer's title being its h2), never tappable. `note`: quiet words after it
  in plain case, part of its name («Com et cridem? · opcional», «Alcohol · tria'n 1»). `trailing`: something after the
  words on the same line (a group's «Tria'n un primer», a stage's count), a word space from them and wrapping under
  them when the line is full (section-title.css's `[data-trailing]`: the title spaces it, never the page). A form
  field's label that reads as a section title is TextField's `labelLook="caps"`, which wears the same class. Other
  attributes (id, data-*) pass through.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';
  import './section-title.css';

  type Props = Omit<HTMLAttributes<HTMLHeadingElement>, 'class' | 'children'> & {
    label: string;
    note?: string | null;
    /** Its heading level in the page's outline. */
    level?: 2 | 3 | 4;
    trailing?: Snippet;
    class?: string;
  };

  let { label, note = null, level = 3, trailing, class: className = '', ...rest }: Props = $props();
</script>

<svelte:element this={`h${level}`} {...rest} class="section-title {className}" data-trailing={trailing ? '' : undefined}
  >{label}{#if note !== null && note !== ''}<span class="section-title__note">{` · ${note}`}</span>{/if}{@render trailing?.()}</svelte:element
>
