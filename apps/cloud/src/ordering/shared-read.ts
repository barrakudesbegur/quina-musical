// One read for everyone who asks at the same moment. Every phone's Break page asks /card-prices.json as the Break begins,
// and the edge's cache, which is there so comandes is asked twice a minute, only helps once an answer is in it: 400 phones
// asking together were up to 338 reads of comandes's menu in one second (the load test, 17 Dec 2026). So the first ask
// reads, and those that come while it does get its answer (per isolate: a few reads at once, not one per phone).
//
// Nothing here makes an answer older: only asks that meet a read under way share it, and the next one finds the cache or
// reads again. A failed read is everyone's failure, never kept. A reader that never ends (its request gone with it) holds
// nobody for longer than `waitMs`: those waiting fail as it did, and the next ask reads.

/** An answer as plain text, so each request makes its own Response of it (one made in another request can't be used). */
export interface SharedAnswer {
  readonly status: number;
  readonly body: string;
  readonly headers: Readonly<Record<string, string>>;
}

/** Keeps an answer for the next asks (the edge's cache); called once per read, unless it was dropped meanwhile. */
export type Keep = (answer: SharedAnswer) => Promise<unknown>;

/** One read, which knows itself: whether it is still the one under way for its key. */
class UnderWay {
  readonly answer: Promise<SharedAnswer>;
  constructor(run: (self: UnderWay) => Promise<SharedAnswer>) {
    this.answer = run(this);
  }
}

export class SharedReads {
  private readonly waitMs: number;
  private readonly running = new Map<string, UnderWay>();

  constructor(waitMs: number) {
    this.waitMs = waitMs;
  }

  /**
   * `key`'s answer: the read under way's, else `read`'s own (which never throws: a failure is an answer). `late` is what
   * those get who waited for a read that never ended. `waitUntil` keeps the read and `keep` going if this request ends.
   */
  async get(key: string, read: () => Promise<SharedAnswer>, { keep, late, waitUntil }: { keep: Keep; late: SharedAnswer; waitUntil: (promise: Promise<unknown>) => void }): Promise<SharedAnswer> {
    const under = this.running.get(key);
    if (under) return this.join(key, under, late);
    const mine = new UnderWay(async (self) => {
      try {
        const answer = await read();
        // Kept before anyone has it, so no ask falls between the two and reads again. One that can't be kept is still good.
        if (this.running.get(key) === self && answer.status === 200) await keep(answer).catch(() => undefined);
        return answer;
      } finally {
        this.drop(key, self);
      }
    });
    this.running.set(key, mine);
    waitUntil(mine.answer);
    return mine.answer;
  }

  /** What is under way for `key` is about something that just changed: the next ask reads anew, and it is never kept. */
  forget(key: string): void {
    this.running.delete(key);
  }

  private async join(key: string, under: UnderWay, late: SharedAnswer): Promise<SharedAnswer> {
    let giveUp = (): void => undefined;
    const tooLong = new Promise<null>((resolve) => {
      giveUp = () => {
        resolve(null);
      };
    });
    const timer = setTimeout(() => {
      giveUp();
    }, this.waitMs);
    try {
      const answer = await Promise.race([under.answer, tooLong]);
      if (answer !== null) return answer;
      this.drop(key, under);
      return late;
    } finally {
      clearTimeout(timer);
    }
  }

  private drop(key: string, read: UnderWay): void {
    if (this.running.get(key) === read) this.running.delete(key);
  }
}
