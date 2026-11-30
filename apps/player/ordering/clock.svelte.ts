// A clock for the orders' minutes left to pay, and the connection, as runes the screens read while they're mounted.

/** `Date.now()`, refreshed every `everyMs` while followed (`follow()` in an $effect returns the stop). */
export class Ticker {
  now = $state(Date.now());
  private readonly everyMs: number;

  constructor(everyMs = 15_000) {
    this.everyMs = everyMs;
  }

  follow(): () => void {
    this.now = Date.now();
    const timer = setInterval(() => (this.now = Date.now()), this.everyMs);
    return () => {
      clearInterval(timer);
    };
  }
}

/** `navigator.onLine`, followed (`follow()` in an $effect returns the stop). */
export class Online {
  on = $state(typeof navigator === 'undefined' ? true : navigator.onLine);

  follow(): () => void {
    const update = (): void => {
      this.on = navigator.onLine;
    };
    addEventListener('online', update);
    addEventListener('offline', update);
    update();
    return () => {
      removeEventListener('online', update);
      removeEventListener('offline', update);
    };
  }
}
