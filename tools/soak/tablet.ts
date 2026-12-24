// The presenters' tablet: the real console page, pressed with real touches (down, held, up), as a finger does.
import type { CDPSession, Page } from '@playwright/test';

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class Tablet {
  readonly page: Page;
  private readonly cdp: CDPSession;

  private constructor(page: Page, cdp: CDPSession) {
    this.page = page;
    this.cdp = cdp;
  }

  static async open(page: Page): Promise<Tablet> {
    return new Tablet(page, await page.context().newCDPSession(page));
  }

  /** The console ignores a press for a moment after its big button changes: a person sees it change first. */
  async settled(): Promise<void> {
    await this.page.waitForFunction(() => document.querySelector('.console')?.getAttribute('data-settling') !== 'true', undefined, { timeout: 3_000 }).catch(() => {});
  }

  /** The middle of the first visible, enabled match, brought into view; null when there is none. */
  private async point(selector: string): Promise<{ x: number; y: number } | null> {
    return this.page.evaluate((s) => {
      for (const el of document.querySelectorAll<HTMLElement>(s)) {
        if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('[inert]')) continue;
        el.scrollIntoView({ block: 'nearest' });
        const box = el.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) continue;
        const [x, y] = [box.x + box.width / 2, box.y + box.height * 0.4];
        const top = document.elementFromPoint(x, y);
        if (top && (el.contains(top) || top.contains(el))) return { x, y };
      }
      return null;
    }, selector);
  }

  /** Touches it for `holdMs`; false when it isn't there to be touched. */
  async press(selector: string, holdMs = 70): Promise<boolean> {
    await this.settled();
    const at = await this.point(selector);
    if (!at) return false;
    await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
    await sleep(holdMs);
    await this.cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return true;
  }

  /** Digits on the open pad, at a person's pace. */
  async type(digits: string): Promise<boolean> {
    for (const digit of digits) {
      if (!(await this.press(`.claim-pad__keys [data-key="${digit}"]`, 60))) return false;
      await sleep(180 + Math.random() * 350);
    }
    return true;
  }
}
