<!--
  The ways' drawings comandes uses (customer app, c10bae0; pay-redesign 67d39ce8 adds the last two to line.ts as
  `pay-terminal` and `banknotes`, and Bizum's as `bizum-symbol`): drawn here until that lands, so this page touches no
  shared file. Once it does, OptionTabs takes `icon: 'pay-terminal' | 'banknotes'` and these go. On a 24 box, the
  line 2.2 (comandes's), round caps; Bizum's symbol solid. Decorative.
-->
<script lang="ts">
  let { name }: { name: 'bizum' | 'terminal' | 'notes' } = $props();
  const LINES = {
    terminal: [
      'M7.2 2h9.6A3.2 3.2 0 0 1 20 5.2v13.6a3.2 3.2 0 0 1-3.2 3.2H7.2A3.2 3.2 0 0 1 4 18.8V5.2A3.2 3.2 0 0 1 7.2 2z',
      'M9.1 5.9h5.8a1.2 1.2 0 0 1 1.2 1.2v3.3a1.2 1.2 0 0 1-1.2 1.2H9.1a1.2 1.2 0 0 1-1.2-1.2V7.1a1.2 1.2 0 0 1 1.2-1.2z',
      'M8 16.8h.01M12 16.8h.01M16 16.8h.01',
    ],
    notes: [
      'M6 4h13.5A2.5 2.5 0 0 1 22 6.5V15',
      'M4.5 8h11A2.5 2.5 0 0 1 18 10.5v7a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 2 17.5v-7A2.5 2.5 0 0 1 4.5 8z',
      'M10 16a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    ],
  } as const;
  const BIZUM =
    'M9.2,17.9c1.8,1.3,4.4,0.9,5.7-0.9l4.8-6.6C21,8.6,20.6,6,18.8,4.7c-1.8-1.3-4.4-0.9-5.7,0.9 l-4.8,6.6C7,14,7.4,16.5,9.2,17.9z M31,8.6c-1.8-1.3-4.4-0.9-5.7,0.9L6.1,35.8c-1.3,1.8-0.9,4.4,0.9,5.7c1.8,1.3,4.4,0.9,5.7-0.9 l19.1-26.3C33.2,12.5,32.8,9.9,31,8.6z M7.4,6.5c1.3-1.8,0.9-4.4-0.9-5.7C4.7-0.5,2.1-0.2,0.8,1.7C-0.5,3.5-0.2,6,1.7,7.4 C3.5,8.7,6,8.3,7.4,6.5z M36.4,42.6c-1.8-1.3-4.4-0.9-5.7,0.9c-1.3,1.8-0.9,4.4,0.9,5.7c1.8,1.3,4.4,0.9,5.7-0.9 C38.6,46.5,38.2,44,36.4,42.6z M28.9,32.2c-1.8-1.3-4.4-0.9-5.7,0.9l-4.8,6.6c-1.3,1.8-0.9,4.4,0.9,5.7c1.8,1.3,4.4,0.9,5.7-0.9 l4.8-6.6C31.1,36.1,30.7,33.5,28.9,32.2z';
</script>

{#if name === 'bizum'}
  <svg class="pay-mark" viewBox="-6 0 50.1 50" aria-hidden="true" focusable="false"><path fill="currentColor" d={BIZUM} /></svg>
{:else}
  <svg class="pay-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
    {#each LINES[name] as d (d)}<path {d} />{/each}
  </svg>
{/if}
