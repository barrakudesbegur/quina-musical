<!--
  B16 · TitleRule: a section's title that is also its separator (the user, 4 Dec 2026: "a component that is full width
  and is the title línia o quina, so it is a title and also a separator"). Full width: the label in a pill of its colour,
  centred, and a rule of the same colour on each side out to the edges. A heading (`level`, h2–h4), never tappable.

  Props say what it draws: `color` (a palette, through `data-color`: the fill of the pill and the rules, ink outlined),
  `size` (`m` | `l`). The label is set in capitals in the body face (never Londrina at this size).
-->
<script lang="ts">
  import type { ChipColor } from './control-types.ts';
  import './title-rule.css';

  interface Props {
    label: string;
    color?: ChipColor;
    size?: 'm' | 'l';
    /** Its heading level in the page's outline. */
    level?: 2 | 3 | 4;
    id?: string;
    class?: string;
  }

  let { label, color = 'gold', size = 'm', level = 3, id, class: className = '' }: Props = $props();
</script>

<svelte:element this={`h${level}`} class="title-rule {className}" data-color={color} data-size={size} {id}>
  <span class="title-rule__label">{label}</span>
</svelte:element>
