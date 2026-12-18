<!--
  C5 · Tray (design proposal, «Com pagues?» round 3, 18 Dec): a quiet box that groups what belongs together on a sheet,
  where Panel's ink outline, hard shadow and shine made one more framed piece among many (the user, 18 Dec: "our
  visual language has flaws and maybe would clutter too much the ui"). It is never tappable, so it never looks like a
  piece: a flat fill one step lighter than the sheet, no 3D edge, no drop.
  Props say what it draws: `line` (`hair`: a 1 px line of the divider colour, the default; `ink`: the game's ink
  outline, for folder tabs joined to it, OptionTabs look='folder'; `none`), `padding` (s | m), `head` (a snippet drawn
  above a full-width hairline: a picker over the details it opens), `children`.
-->
<script lang="ts">
  import type { Snippet } from 'svelte';
  import './tray.css';

  interface Props {
    line?: 'hair' | 'ink' | 'none';
    padding?: 's' | 'm';
    head?: Snippet;
    children?: Snippet;
    class?: string;
  }

  let { line = 'hair', padding = 'm', head, children, class: className = '' }: Props = $props();
</script>

<div class="tray {className}" data-line={line} data-padding={padding}>
  {#if head}<div class="tray__head">{@render head()}</div>{/if}
  {#if children}<div class="tray__body">{@render children()}</div>{/if}
</div>
