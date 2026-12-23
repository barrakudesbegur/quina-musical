<script lang="ts">
  import { onMount } from 'svelte';
  import { actionOf, isTaken, releaseFocus } from '../keys.ts';
  import { EditorSession } from '../session.svelte.ts';
  import Header from './Header.svelte';
  import Overview from './Overview.svelte';
  import Slots from './Slots.svelte';
  import SongList from './SongList.svelte';
  import Timeline from './Timeline.svelte';
  import TransitionView from './TransitionView.svelte';

  const session = new EditorSession();
  const KEYS: readonly [keys: string, does: string][] = [
    ['Space', 'play'], ['← →', '5 s'], ['⇧← →', 'beat'], ['M', 'mark'], ['1–9', 'hook'], ['⇧1–9', 'move to slot'], ['⌥← →', 'nudge'], ['⌫', 'delete'],
    ['T', 'transition'], ['R', 'again'], ['X', 'block'], ['C', 'copy'], ['↵', 'accept, next song'], ['↑ ↓', 'songs'], ['⌘Z', 'undo'], ['Esc', 'stop'],
  ];

  onMount(() => {
    session.start().catch((error: unknown) => (session.error = error instanceof Error ? error.message : String(error)));
    let frame = requestAnimationFrame(function tick() {
      session.tick();
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  });

  function onkeydown(e: KeyboardEvent): void {
    if (isTaken(e)) return;
    const action = actionOf(e);
    if (!action) return;
    e.preventDefault();
    session.act(action);
  }
</script>

<svelte:window {onkeydown} onfocus={() => void session.refresh()} onclick={releaseFocus} onbeforeunload={(e) => { if (session.saver.unsafe) e.preventDefault(); }} />

<main>
  <SongList {session} />
  <div class="work">
    <Header {session} />
    <Overview {session} />
    <Timeline {session} />
    <Slots {session} />
    <TransitionView {session} />
    <footer>{#each KEYS as [keys, does] (does)}<span><kbd>{keys}</kbd> {does}</span>{/each}</footer>
  </div>
</main>
