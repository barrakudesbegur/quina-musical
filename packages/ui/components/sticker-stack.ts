// H2 · StickerImage's layers, pure (COMPONENTS.md; ANIMATIONS.md › Ordering `sticker-swap`). The box holds the shown
// illustration, and during a swap the old one fading out under the new one fading in, at once. A new file waits
// unseen (`pending`) until it's decoded, so the old one stays whole meanwhile and the box never flashes empty. The
// latest pick wins: a newer file replaces a pending one, and one that's ready while a fade runs ends that fade at once
// (the previous pick shown whole) before fading to it, so never more than two pictures show. The Svelte and the CSS
// only draw what this says.

/** `shown`: on screen, still. `leaving`: fading out. `arriving`: fading in. `pending`: decoding, unseen. */
export type StickerPhase = 'shown' | 'leaving' | 'arriving' | 'pending';

export interface StickerLayer {
  /** Its element's key: a layer keeps its element from pending to shown. */
  readonly id: number;
  readonly src: string;
  readonly phase: StickerPhase;
}

export interface StickerStack {
  /** Bottom to top: the leaving one under the arriving one, a pending one on top. */
  readonly layers: readonly StickerLayer[];
  readonly nextId: number;
}

/** The first file: it just shows, no fade. */
export function stickerStack(src: string): StickerStack {
  return { layers: [{ id: 0, src, phase: 'shown' }], nextId: 1 };
}

/** The file the box is headed to: the pending one, else the arriving one, else the shown one. */
export function stickerTarget(stack: StickerStack): string | undefined {
  const pending = stack.layers.find((l) => l.phase === 'pending');
  if (pending !== undefined) return pending.src;
  return (stack.layers.find((l) => l.phase === 'arriving') ?? stack.layers.find((l) => l.phase === 'shown'))?.src;
}

/** A new `src`: it waits, unseen, for its decode (`ready`). One already headed there changes nothing; any older pending
 *  file is dropped (unseen, so nothing flashes). Picking back what's on screen drops the pending one and stops there. */
export function stickerPick(stack: StickerStack, src: string): StickerStack {
  if (stickerTarget(stack) === src) return stack;
  const visible = stack.layers.filter((l) => l.phase !== 'pending');
  const front = visible.find((l) => l.phase === 'arriving') ?? visible.find((l) => l.phase === 'shown');
  if (front?.src === src) return { ...stack, layers: visible };
  return { layers: [...visible, { id: stack.nextId, src, phase: 'pending' }], nextId: stack.nextId + 1 };
}

/** Layer `id` is decoded. If it's still the pending one, a running fade ends at once (its leaving layer goes, its
 *  arriving one is shown whole), then the shown one leaves as `id` arrives. A dropped layer's decode changes nothing. */
export function stickerReady(stack: StickerStack, id: number): StickerStack {
  const pending = stack.layers.find((l) => l.id === id && l.phase === 'pending');
  if (pending === undefined) return stack;
  const layers: StickerLayer[] = [];
  for (const l of stack.layers) {
    switch (l.phase) {
      case 'leaving':
        break;
      case 'shown':
      case 'arriving':
        layers.push({ ...l, phase: 'leaving' });
        break;
      case 'pending':
        layers.push({ ...l, phase: 'arriving' });
        break;
      default:
        return assertNever(l.phase);
    }
  }
  return { ...stack, layers };
}

/** Layer `id`'s fade-in ended: the leaving one goes and `id` is shown. Any other layer's end changes nothing. */
export function stickerSettled(stack: StickerStack, id: number): StickerStack {
  if (!stack.layers.some((l) => l.id === id && l.phase === 'arriving')) return stack;
  return {
    ...stack,
    layers: stack.layers.filter((l) => l.phase !== 'leaving').map((l) => (l.id === id ? { ...l, phase: 'shown' } : l)),
  };
}

function assertNever(value: never): never {
  throw new Error(`Unexpected sticker phase: ${String(value)}`);
}
