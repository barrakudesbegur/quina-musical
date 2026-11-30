<!--
  B13 · RadioCardGroup: the radio group round RadioCards («Com t'ho donem?», «Com pagues?»; apps/player/ordering/
  COMPONENTS.md), and the gap between them. Its cards are native radios sharing one name, so the browser gives the
  group one Tab stop and the arrow keys (moving and picking, skipping disabled ones), as roving.ts does for the
  button groups. Props: `label` (its name) or `labelledby` (a visible heading's id), `children` (the cards).
-->
<script lang="ts" module>
  import { createContext } from 'svelte';

  /** What a RadioCard reads from its group: the radios' shared name. */
  export interface RadioCardGroupContext {
    readonly name: string;
  }

  export const [radioCardGroup, setRadioCardGroup] = createContext<RadioCardGroupContext>();
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import './radio-card.css';

  interface Props {
    label?: string;
    labelledby?: string;
    children: Snippet;
    class?: string;
  }

  let { label, labelledby, children, class: className = '' }: Props = $props();

  const uid = $props.id();
  setRadioCardGroup({ name: `radio-card-${uid}` });
</script>

<div class="radio-card-group {className}" role="radiogroup" aria-label={labelledby === undefined ? label : undefined} aria-labelledby={labelledby}>
  {@render children()}
</div>
