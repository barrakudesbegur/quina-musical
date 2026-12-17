// G4 · the sticker files of a list of sponsors as they arrive (SponsorList, SponsorLoop; ANIMATIONS.md › logo-reveal): how
// many sponsors, from the first, can be laid out, and each one's size at the phone's one zoom (sticker-zoom.ts). Files
// the page read before are there in the list's first frame (a list mounted again lays them out at once). Use in a
// component's script: `const files = new SponsorFiles(() => sponsors)`.
import { finalUploadScale, logoFile, readSticker, type LogoSticker } from './logo-sticker.ts';
import { laidOut } from './sponsor-reveal.ts';
import type { SponsorLogo } from './sponsor-types.ts';
import { PHONE_STICKERS, phoneStickerSize, type StickerSize } from './sticker-zoom.ts';

export class SponsorFiles {
  readonly #sponsors: () => readonly SponsorLogo[];
  /** Bumped (once a frame at most) as files arrive: `#files` reads them again. */
  #arrivals = $state(0);
  /** Each sponsor's file as read: the file, null (no file, or it can't be read: its name plate), undefined (not yet). */
  readonly #files = $derived.by((): (LogoSticker | null | undefined)[] => {
    void this.#arrivals;
    return this.#sponsors().map((s) => (s.logo ? readSticker(s.logo) : null));
  });
  /** The scale the files are at (1 as prepared; the upload's common factor), once later files can't change it. */
  readonly #scale = $derived(finalUploadScale(this.#files));
  /** How many sponsors, from the first, are laid out (sponsor-reveal.ts); none until the scale is known. */
  readonly ready = $derived(this.#scale === null ? 0 : laidOut(this.#files.map((f) => f !== undefined)));

  constructor(sponsors: () => readonly SponsorLogo[]) {
    this.#sponsors = sponsors;
    $effect(() => {
      const list = sponsors();
      let live = true;
      let frame = 0;
      for (const s of list) {
        if (!s.logo || readSticker(s.logo) !== undefined) continue;
        void logoFile(s.logo).then(() => {
          if (live && !frame)
            frame = requestAnimationFrame(() => {
              frame = 0;
              this.#arrivals++;
            });
        });
      }
      return () => {
        live = false;
        cancelAnimationFrame(frame);
      };
    });
  }

  /** A laid-out sponsor's sticker file, or null (its name plate). */
  sticker(index: number): LogoSticker | null {
    return this.#files[index] ?? null;
  }

  /** Its size on screen, px. */
  size(index: number): StickerSize {
    return phoneStickerSize(this.sticker(index), this.#scale ?? 1, PHONE_STICKERS.flowMaxWidth);
  }
}
