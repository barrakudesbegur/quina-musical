// The press-and-hold gesture of TwoLevelButton and LongPressButton (packages/ui/components/hold/gesture.svelte.ts):
// a blur lets go of a press, but never from inside the button's own unmount. Chrome blurs a focused button as it's
// removed, synchronously and still connected; then its component's props may come from a parent's deriveds already
// inert, and reading them was Svelte's `derived_inert` warning, six times a night (the console's «Destapa» as each
// Check ended). The unmount lets go of a press itself, from the attachment's teardown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerSvelteModules } from '../support/svelte-modules.ts';

registerSvelteModules();
const { inEffectRoot } = await import('../support/effect-root.svelte.ts');
const { HoldGesture } = await import('../../../../../packages/ui/components/hold/gesture.svelte.ts');
// Node has no animation frames; the machine here never asks for one.
Object.assign(globalThis, { requestAnimationFrame: () => 0, cancelAnimationFrame: () => undefined });

type State = { phase: 'idle' | 'pressing' };

/** A gesture on a stand-in button: every event its machine is fed, in order. */
function pressable() {
  const fed: string[] = [];
  let gesture: InstanceType<typeof HoldGesture<State>> | undefined;
  const stop = inEffectRoot(() => {
    gesture = new HoldGesture<State>({
      idle: { phase: 'idle' },
      step(_state, event) {
        fed.push(event.type);
        return { phase: event.type === 'down' ? 'pressing' : 'idle' };
      },
      progress: () => 0,
      next: () => null,
      pressing: (s) => s.phase === 'pressing',
      usable: () => true,
    });
  });
  const hold = gesture as InstanceType<typeof HoldGesture<State>>;
  const doc = { addEventListener() {}, removeEventListener() {} };
  const button = { ownerDocument: doc, setPointerCapture() {} } as unknown as HTMLElement;
  const unmount = hold.attach(button);
  const press = () => hold.handlers.onpointerdown({ button: 0, pointerId: 1, currentTarget: button } as unknown as PointerEvent);
  return { hold, fed, press, unmount, stop };
}
const microtask = () => new Promise<void>((resolve) => queueMicrotask(resolve));

test('a blur with the button on screen lets go of a press, a microtask later', async () => {
  const b = pressable();
  b.press();
  b.hold.handlers.onblur();
  assert.deepEqual(b.fed, ['down'], 'nothing from inside the blur itself');
  await microtask();
  assert.deepEqual(b.fed, ['down', 'cancel']);
  b.stop();
});

test('a blur from inside the button\'s unmount never runs the machine: the unmount lets go of the press itself', async () => {
  const b = pressable();
  b.press();
  // Chrome's order: the blur, while the DOM is removed (the props may be inert); then the attachment's teardown.
  b.hold.handlers.onblur();
  assert.deepEqual(b.fed, ['down'], 'nothing runs inside the unmount\'s blur');
  b.unmount();
  await microtask();
  assert.deepEqual(b.fed, ['down', 'cancel'], 'one cancel, from the teardown; none from the blur');
  b.stop();
});

test('a blur with nothing pressed feeds nothing (the «Destapa» button tapped, then replaced as its Check ends)', async () => {
  const b = pressable();
  b.press();
  b.hold.handlers.onpointerup();
  b.hold.handlers.onblur();
  b.unmount();
  await microtask();
  assert.deepEqual(b.fed, ['down', 'up']);
  b.stop();
});
