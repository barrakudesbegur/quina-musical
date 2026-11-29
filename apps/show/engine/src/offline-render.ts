// Offline renders with callbacks at context times (the B11 landing tests, the Node audio tests): suspend at each time,
// run the callback, resume. node-web-audio-api 2.3.0 now and then refuses a suspend(t) asked before startRendering()
// (InvalidStateError, 0–5 % of renders, docs/research/reports/node-engine.md), and that callback never runs: the render
// then says so (SuspendRaced) instead of measuring a render without it, and the Node tests render again
// (tests/support/offline.ts renderWithSuspends). Chrome never refuses.

/** A suspend was refused: the render is not the one asked for. */
export class SuspendRaced extends Error {
  override name = 'SuspendRaced';
}

/** A callback at a context time; the render resumes once it (and what it awaits) is done. */
export interface SuspendStep {
  at: number;
  run: () => void | Promise<void>;
}

/** Render `ctx`, running each step at its time (steps in the same render quantum share one suspend, in order). */
export async function renderSuspended(ctx: OfflineAudioContext, steps: readonly SuspendStep[]): Promise<AudioBuffer> {
  const quantum = 128 / ctx.sampleRate;
  const groups = new Map<number, SuspendStep[]>();
  for (const step of [...steps].sort((a, b) => a.at - b.at)) {
    const q = Math.ceil(step.at / quantum - 1e-9);
    groups.set(q, [...(groups.get(q) ?? []), step]);
  }
  let refused: string | null = null;
  for (const [q, group] of groups) {
    ctx.suspend(q * quantum).then(async () => {
      for (const step of group) await step.run();
      await ctx.resume();
    }, (error: unknown) => {
      refused ??= `suspend(${(q * quantum).toFixed(4)}) refused: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`;
    });
  }
  const rendered = await ctx.startRendering();
  if (refused) throw new SuspendRaced(refused);
  return rendered;
}
