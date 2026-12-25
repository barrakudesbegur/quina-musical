// Keep the screen on while the page is visible: a Screen Wake Lock, re-acquired when the page becomes visible again (the
// browser drops it when hidden), and asked for on each tap until the browser gives it: Safari gives a page its first one
// only while it handles a tap (WebKit's WakeLock.cpp), so on an iPhone or an iPad asking as the page loads never works.
// Feature-detected: without it (not a secure context, as the laptop's plain http address on the hotspot, D684; battery
// saver), the screen simply follows the device's own settings. Used by the player app, the console and the projector's
// stage (apps/stage/stage.ts, so the show page that mounts it too).

/** Keep the screen on while the app is visible; `onHeld` hears whether the browser does. Returns a function that stops it. */
export function keepScreenOn(onHeld: (held: boolean) => void = () => {}): () => void {
  if (typeof navigator === 'undefined' || typeof document === 'undefined' || !('wakeLock' in navigator)) return () => {};
  let sentinel: WakeLockSentinel | null = null;
  let stopped = false;
  let asking = false;
  const request = async () => {
    if (stopped || sentinel || asking || document.visibilityState !== 'visible') return;
    asking = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (stopped) return void lock.release();
      sentinel = lock;
      onHeld(true);
      lock.addEventListener('release', () => {
        sentinel = null;
        onHeld(false);
      });
    } catch {
      // Refused (battery saver, not a secure context): the screen simply follows the phone's settings.
      sentinel = null;
    } finally {
      asking = false;
    }
  };
  const ask = () => void request();
  const MOMENTS = ['visibilitychange', 'click', 'keydown'] as const;
  for (const moment of MOMENTS) document.addEventListener(moment, ask, { capture: true, passive: true });
  ask();
  return () => {
    stopped = true;
    for (const moment of MOMENTS) document.removeEventListener(moment, ask, { capture: true });
    void sentinel?.release().catch(() => {});
    sentinel = null;
  };
}
