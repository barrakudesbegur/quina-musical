// A Svelte effect root for a node test (there's no component there): runs `fn` inside `$effect.root`, so a state class
// whose constructor sets up an `$effect` (HoldGesture) can be made; returns the root's cleanup. Loaded through
// svelte-modules.ts (registerSvelteModules) as the browser build would compile it.
export function inEffectRoot(fn: () => void): () => void {
  return $effect.root(fn);
}
