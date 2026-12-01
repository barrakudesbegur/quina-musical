// «Un altre lloc» saves as it's typed (UX.md § 4.9; the user, 1 Dec: no «Desa»): 300 ms after the last key, and at
// once when the field is left (blur), Done or Enter is pressed, or the picker starts to leave. Saving words keeps them
// as the phone's destination; saving an emptied field leaves nothing chosen (typing had chosen the field). A table
// picked cancels what's waiting. The timer is passed in, so the tests run it. Pure apart from it.

/** How long after the last key the place is saved. */
export const PLACE_SAVE_MS = 300;

/** Runs `run` after `ms`; returns what cancels it. */
export type SaverTimer = (run: () => void, ms: number) => () => void;

const BROWSER_TIMER: SaverTimer = (run, ms) => {
  const id = setTimeout(run, ms);
  return () => {
    clearTimeout(id);
  };
};

export class PlaceSaver {
  private readonly save: (text: string) => void;
  private readonly timer: SaverTimer;
  private readonly delayMs: number;
  private text = '';
  private stop: (() => void) | null = null;
  private waiting = false;

  /** `save`: the field's words as typed (the store cleans them; '' means nothing chosen). */
  constructor(save: (text: string) => void, timer: SaverTimer = BROWSER_TIMER, delayMs = PLACE_SAVE_MS) {
    this.save = save;
    this.timer = timer;
    this.delayMs = delayMs;
  }

  /** Whether a save is waiting for its 300 ms. */
  get pending(): boolean {
    return this.waiting;
  }

  /** A key (or a paste) changed the field: save its words 300 ms after the last one. */
  typed(text: string): void {
    this.text = text;
    this.waiting = true;
    this.stop?.();
    this.stop = this.timer(() => {
      this.flush();
    }, this.delayMs);
  }

  /** Save what's waiting now (blur, Done, the picker leaving); nothing waiting, nothing saved. */
  flush(): void {
    if (!this.waiting) return;
    this.cancel();
    this.save(this.text);
  }

  /** Forget what's waiting (a table picked, «Treu la taula»). */
  cancel(): void {
    this.stop?.();
    this.stop = null;
    this.waiting = false;
  }
}
