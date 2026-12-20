// This device's localStorage, made safe: private windows and blocked storage read as empty and ignore
// writes, never throw. Only per-device conveniences live here (label, theme, touch sounds…); the show's state
// always comes from the engine.

function storage(session: boolean): Storage | null {
  try {
    if (session) return typeof sessionStorage === 'undefined' ? null : sessionStorage;
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function readStored(key: string, session = false): string | null {
  try {
    return storage(session)?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeStored(key: string, value: string | null, session = false): void {
  try {
    const s = storage(session);
    if (!s) return;
    if (value === null) s.removeItem(key);
    else s.setItem(key, value);
  } catch {
    // Storage full or blocked: the setting lasts until the page reloads.
  }
}
