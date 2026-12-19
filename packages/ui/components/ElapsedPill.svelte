<!-- The containing control supplies the accessible description. -->
<script lang="ts">
  let { text, beside = false }: { text: string; beside?: boolean } = $props();
</script>

<span class="elapsed-pill" class:beside aria-hidden="true">{text}</span>

<style>
@layer components {
.elapsed-pill {
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 8px;
  border: var(--line-width) solid var(--color-line);
  border-radius: var(--radius-pill);
  background: var(--color-surface);
  color: var(--color-text);
  font-family: var(--font-display);
  font-size: 1.0625rem;
  font-weight: var(--font-weight-strong);
  line-height: 1;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0;
  text-transform: uppercase;
  white-space: nowrap;
  -webkit-text-stroke: 0;
  text-shadow: none;
  pointer-events: none;
}

.elapsed-pill.beside {
  position: absolute;
  top: 50%;
  right: calc(100% + var(--space-2));
  translate: 0 -50%;
}

/* A phone's narrow pair: the pill a little tighter, so «12:34» still fits beside the icon */
@container two-level (inline-size < 12rem) {
  .elapsed-pill.beside {
    right: calc(100% + var(--space-1));
    padding-inline: 6px;
  }
}
@container two-level (inline-size < 10.5rem) {
  .elapsed-pill.beside {
    padding-inline: 4px;
    font-size: 0.875rem;
  }
}
}
</style>
