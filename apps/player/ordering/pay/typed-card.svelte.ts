// The card typed on this page (UX.md § 7.5; comandes ADR 0021): the state of Redsys's frame (logic/card-frame.ts), as
// BizumForm is the Bizum panel's. The panel's box (components/TypedCardBox.svelte) draws it and mounts its frame; the page
// whose button pays (the Cistella's footer, an order's page) hands `typed` to the flow, which asks for the card before
// anything is placed or charged. Where the frame can't be used (a site the bank doesn't list, one that doesn't load or
// answer), it's `failed` and «Targeta» is the bank's page by itself, as it was.
import type { CardForm } from '../../../../packages/comandes/index.ts';
import { haptic } from '../haptics.ts';
import { frameOrigin, frameSrc, frameWord, type FrameLook, type FrameWord, type TypedCard } from '../logic/card-frame.ts';
import type { OrderingStore } from '../model.svelte.ts';
import { O } from '../strings.ts';

/** How long the frame may take to load, and then to answer, before the bank's page takes over. */
export const LOAD_MS = 8000;
export const ANSWER_MS = 2500;
/** How long it may take to hand the card over: Redsys checks it on its side. */
export const CARD_MS = 15_000;
/** Redsys's id for a card is good for 30 minutes; ours is let go before. */
const TYPED_MS = 20 * 60_000;
/** Moving into the frame fires nothing on this page: the active element is looked at this often. */
const WATCH_MS = 120;

/** What it needs of the store: another form, and whether the frame was refused on this visit. */
export type FormMaker = Pick<OrderingStore, 'newCardForm' | 'cardFrameRefused'>;

export class TypedCardForm {
  /** `loading` until the frame answers. `failed`: the bank's page takes the card. */
  phase = $state<'loading' | 'ready' | 'failed'>('loading');
  /** What's wrong with the card, under the box (`role="alert"`); null: nothing. */
  error = $state<string | null>(null);
  /** The cursor is in the frame: the box draws the ring. */
  inside = $state(false);
  /** The frame's address (another one, another frame). */
  src = $state<string | null>(null);

  private readonly store: FormMaker;
  private form: CardForm | null = null;
  private look: FrameLook | null = null;
  private frame: HTMLIFrameElement | null = null;
  /** Who waits for the frame's next word. */
  private heard: ((word: FrameWord) => void) | null = null;
  /** The page agrees to the card being handed over: only while it asks for it, never for the first try-out. */
  private agrees = false;
  /** The card this form gave, while nobody has touched the frame since: its number gives it only once. */
  private given: { readonly card: TypedCard; readonly atMs: number } | null = null;
  private settle: (() => void) | null = null;
  private settled: Promise<void> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private opening = 0;

  constructor(store: FormMaker) {
    this.store = store;
    if (store.cardFrameRefused) this.phase = 'failed';
  }

  /** The box is drawn (its colours paint the frame): the first form; returns the stop (the box's cleanup). */
  start(look: FrameLook): () => void {
    this.look = look;
    const listen = (event: MessageEvent): void => {
      this.listen(event);
    };
    addEventListener('message', listen);
    const watch = setInterval(() => {
      this.watch();
    }, WATCH_MS);
    this.open();
    return () => {
      removeEventListener('message', listen);
      clearInterval(watch);
      this.clearTimer();
      this.opening += 1;
      this.src = null;
      this.form = null;
      this.given = null;
      this.inside = false;
      // Whoever waited for this frame goes on: with no form, the bank's page.
      this.settle?.();
    };
  }

  /** `{@attach}` for the frame. */
  readonly attach = (node: HTMLIFrameElement): (() => void) => {
    this.frame = node;
    return () => {
      if (this.frame === node) this.frame = null;
    };
  };

  /** Another form: a new number at Redsys, and an empty frame. */
  private open(): void {
    this.clearTimer();
    this.given = null;
    this.heard = null;
    const mine = ++this.opening;
    this.settled = new Promise((resolve) => {
      this.settle = resolve;
    });
    if (this.store.cardFrameRefused) {
      this.become('failed');
      return;
    }
    this.phase = 'loading';
    this.wait(LOAD_MS);
    void this.store.newCardForm().then((form) => {
      if (mine !== this.opening || this.look === null) return;
      if (form === null) {
        this.become('failed');
        return;
      }
      this.form = form;
      this.src = frameSrc(form, this.look);
    });
  }

  /**
   * The frame has loaded, or the browser put its own page there because the bank doesn't list this site. Only an answer
   * tells: it's told which site this is and asked for the card, and a frame that works asks back if the page agrees.
   */
  loaded(): void {
    this.wait(ANSWER_MS);
    this.heard = (word) => {
      if (word.kind === 'notHere') this.refuseFrame();
      else this.become('ready');
    };
    this.say('domain');
    this.say({ payFromModule: true });
  }

  /**
   * The card typed, to pay with once. `null`: something's missing or wrong, and the box says what. `bank`: the frame
   * can't give it, so the bank's page takes the card.
   */
  readonly typed = async (): Promise<TypedCard | 'bank' | null> => {
    if (this.phase === 'loading') await this.settled;
    const { form } = this;
    if (this.phase === 'failed' || form === null) return 'bank';
    // Safari leaves the focus in the frame when a button is tapped: let it go, so touching the card again shows.
    if (this.focused()) this.frame?.blur();
    this.inside = false;
    if (this.given !== null && Date.now() - this.given.atMs < TYPED_MS) return this.given.card;
    this.error = null;
    const word = await new Promise<FrameWord | null>((resolve) => {
      const late = setTimeout(() => {
        resolve(null);
      }, CARD_MS);
      this.heard = (next) => {
        clearTimeout(late);
        resolve(next);
      };
      this.agrees = true;
      this.say({ payFromModule: true });
    });
    this.agrees = false;
    this.heard = null;
    switch (word?.kind) {
      case 'card': {
        const card = { form: form.form, operationId: word.operationId };
        this.given = { card, atMs: Date.now() };
        return card;
      }
      case 'error':
        this.error = word.text;
        haptic('warning');
        return null;
      case 'used':
        // The card was given, and then the frame was touched again: which card it shows now can't be told.
        this.renew(O.typedAgain);
        return null;
      case 'notHere':
      case 'asks':
      case undefined:
        // No answer in time, or none that gives a card.
        this.become('failed');
        return 'bank';
      default:
        return word satisfies never;
    }
  };

  /** Another form, after one that paid nothing: the card has to be typed again. */
  renew(why: string | null = null): void {
    this.open();
    this.error = why;
  }

  /** The frame can't take cards here any more. */
  fail(): void {
    this.become('failed');
  }

  private listen(event: MessageEvent): void {
    const { form, frame } = this;
    if (form === null || event.source !== frame?.contentWindow || event.origin !== frameOrigin(form)) return;
    const word = frameWord(event.data);
    if (word === null) return;
    if (word.kind === 'asks' && this.agrees) {
      this.say({ validation: 'OK' });
      return;
    }
    const next = this.heard;
    this.heard = null;
    next?.(word);
  }

  private say(data: unknown): void {
    if (this.form !== null) this.frame?.contentWindow?.postMessage(data, frameOrigin(this.form));
  }

  private focused(): boolean {
    return this.frame !== null && document.activeElement === this.frame;
  }

  /** The frame touched again: what it gave before is no longer the card it shows, and its error is being fixed. */
  private watch(): void {
    const now = this.focused();
    if (now && !this.inside) {
      this.given = null;
      this.error = null;
    }
    this.inside = now;
  }

  private wait(ms: number): void {
    this.clearTimer();
    this.timer = setTimeout(() => {
      this.refuseFrame();
    }, ms);
  }

  /** It doesn't load, answer or belong here: this visit goes to the bank's page without trying it again. */
  private refuseFrame(): void {
    this.store.cardFrameRefused = true;
    this.become('failed');
  }

  private become(next: 'ready' | 'failed'): void {
    this.clearTimer();
    this.phase = next;
    this.settle?.();
  }

  private clearTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
