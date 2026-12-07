// The activity log is never worth a command, an effect or a boot (tools/activity/README.md): engine.ts calls the
// recorder only through these, so a recorder's bug costs rows, never the show.

/** Run `record`; its error goes to `onError` and goes no further. */
export function recordSafely(record: () => void, onError: (error: unknown) => void): void {
  try {
    record();
  } catch (error) {
    onError(error);
  }
}

/**
 * A command through the recorder (`record(handle)` runs `handle` and writes the row). `handle` runs exactly once
 * whatever the recorder does, before or after it; `handle`'s own error still reaches the caller, as without a
 * recorder; only the recorder's goes to `onError`.
 */
export function recordCommand(record: (handle: () => void) => void, handle: () => void, onError: (error: unknown) => void): void {
  let ran = false;
  let failed: { error: unknown } | null = null;
  try {
    record(() => {
      if (ran) return;
      ran = true;
      try {
        handle();
      } catch (error) {
        failed = { error };
        throw error;
      }
    });
  } catch (error) {
    if (!failed) onError(error);
  }
  if (!ran) handle();
  else if (failed) throw (failed as { error: unknown }).error;
}
