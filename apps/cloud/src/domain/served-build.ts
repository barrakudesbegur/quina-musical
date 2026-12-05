// The player page's build this deploy serves (packages/protocol/site-version.ts), read by the GameRoom from its own
// /version.json through the assets binding, for the phones' snapshots (PublicSnapshot.build): a phone on older code
// moves to it by itself. A deploy restarts the GameRoom with the new version's files, so what it reads is always the
// deploy that runs it. Kept once read; a failed read (no /version.json: a test's cloud) is tried again after a while.
import { pageBuildOf, readSiteVersion, SITE_VERSION_PATH, type PageBuild } from '@quina/protocol';

/** After a read that found nothing, the next try waits this long. */
export const BUILD_RETRY_MS = 60_000;

export class ServedBuild {
  private build: PageBuild | null = null;
  private triedAtMs = Number.NEGATIVE_INFINITY;
  private reading: Promise<void> | null = null;

  private readonly fetchAsset: (path: string) => Promise<Response>;
  private readonly now: () => number;

  constructor(fetchAsset: (path: string) => Promise<Response>, now: () => number) {
    this.fetchAsset = fetchAsset;
    this.now = now;
  }

  /** The player's build, once read; null before, or without one. */
  get player(): PageBuild | null {
    return this.build;
  }

  /** Read it if it isn't known yet (at most every BUILD_RETRY_MS after a miss). Never throws. */
  async ensure(): Promise<void> {
    if (this.build !== null) return;
    if (this.reading === null) {
      if (this.now() - this.triedAtMs < BUILD_RETRY_MS) return;
      this.triedAtMs = this.now();
      this.reading = this.read().finally(() => {
        this.reading = null;
      });
    }
    await this.reading;
  }

  private async read(): Promise<void> {
    try {
      const response = await this.fetchAsset(SITE_VERSION_PATH);
      if (!response.ok) return;
      this.build = pageBuildOf(readSiteVersion(await response.json()), 'player');
    } catch {
      // Not JSON, or the binding failed: the next phone's connection tries again after BUILD_RETRY_MS.
    }
  }
}
