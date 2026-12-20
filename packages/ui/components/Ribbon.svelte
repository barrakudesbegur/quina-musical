<script lang="ts">
  let { title, id }: { title: string; id: string } = $props();
</script>

{#snippet fold(right: boolean)}
  <svg
    viewBox="0 0 56 50"
    class="fold"
    class:right
    aria-hidden="true"
    fill="none"
    stroke="var(--ink)"
    stroke-width="3"
    stroke-linejoin="round"
  >
    <g transform={right ? 'translate(56 0) scale(-1 1)' : undefined}>
      <path fill="var(--color-gold-edge)" d="M53 7H3L15 25 3 44H51Q53 44 53 41Z" />
      <path fill="#ac5713" d="M53 44 36 34 53 14Z" />
    </g>
  </svg>
{/snippet}
<h1 {id} class="dialog__title script-ribbon" data-anim="script">
  {@render fold(false)}
  <span>{title}</span>
  {@render fold(true)}
</h1>
