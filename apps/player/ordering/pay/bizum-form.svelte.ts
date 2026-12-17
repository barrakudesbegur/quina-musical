// The Bizum panel's state (P6; UX.md § 4.5, § 4.7): the number typed or kept on this phone, whether it's being changed,
// and the message said in place. The panel (components/BizumPanel.svelte) draws it; the page whose button sends the
// request (the Cistella's footer, an order's page) asks it for the number to send and gives it the answer. Runes, so
// both read it live; no I/O beyond the store's kept number and the field's focus.
import { tick } from 'svelte';
import { bizumPhone, formatBizumPhone } from '../../../../packages/comandes/index.ts';
import { motionAllowed } from '../../../../packages/ui/motion/allowed.ts';
import { haptic } from '../haptics.ts';
import { bizumMessage, type BankNext } from '../logic/bank-pay.ts';
import type { OrderingStore } from '../model.svelte.ts';
import { O } from '../strings.ts';

/** A number as the field shows it once it's whole: `600 00 00 01`; as typed otherwise. */
export function shownPhone(typed: string): string {
  const phone = bizumPhone(typed);
  return phone === undefined ? typed : formatBizumPhone(phone);
}

/** What the panel needs of the store: the number it keeps. */
export type PhoneKeeper = Pick<OrderingStore, 'bizumPhoneNow' | 'forgetPhone'>;

export class BizumForm {
  /** The field's text. */
  typed = $state('');
  /** The field shows (no number kept, «Canviar», or a number Bizum refused): else the kept number and «Canviar». */
  editing = $state(true);
  /** What the panel says under the field (`role="alert"`): a bad number, no Bizum, too many tries; null: nothing. */
  message = $state<string | null>(null);
  /** Why, for its look: something to fix in the number, only to wait a few seconds, or no more tries. */
  private why = $state<'number' | 'wait' | 'limit'>('number');
  private waitTimer: ReturnType<typeof setTimeout> | null = null;
  /** Bumped when the message wants the focus on the card's button (too many tries). */
  toCard = $state(0);
  /** Said by the page's live region («Número oblidat»). */
  announce = $state('');
  /** The field, while it's drawn. */
  input = $state<HTMLInputElement | undefined>(undefined);

  private readonly store: PhoneKeeper;

  constructor(store: PhoneKeeper) {
    this.store = store;
    const kept = store.bizumPhoneNow();
    this.editing = kept === null;
    this.typed = kept === null ? '' : formatBizumPhone(kept);
  }

  /** The number kept on this phone (fresh), as E.164, while the field isn't being used. */
  get kept(): string | null {
    return this.store.bizumPhoneNow();
  }

  /** The kept number as shown («600 00 00 01»), or null. */
  get keptShown(): string | null {
    const kept = this.kept;
    return kept === null ? null : formatBizumPhone(kept);
  }

  /** The message is about the number itself: the field is marked invalid. */
  get invalid(): boolean {
    return this.message !== null && this.why === 'number';
  }

  /** The message only asks to wait a few seconds: an orange box with the clock, gone by itself once they pass. */
  get waits(): boolean {
    return this.message !== null && this.why === 'wait';
  }

  /** The field shows: being changed, or nothing kept. */
  get fieldShown(): boolean {
    return this.editing || this.kept === null;
  }

  /**
   * The number to send (E.164), or null: a number that can't be a mobile says so in place («Revisa el número…»), the
   * field marked invalid and focused, and nothing is sent.
   */
  phoneToSend(): string | null {
    const phone = this.fieldShown ? bizumPhone(this.typed) : (this.kept ?? undefined);
    if (phone !== undefined) {
      this.message = null;
      return phone;
    }
    this.say({ kind: 'badNumber' });
    return null;
  }

  /**
   * Bizum's answer, said in place when it stays on the page: no Bizum on that number (the field again, focused), too
   * many tries (the focus to the card), too soon after the last one (the button keeps the focus), a bad number. A request Bizum saw (`wait`, `leave`) shows the kept number.
   */
  answered(next: BankNext | null): void {
    if (next === null) return;
    if (next.kind === 'wait' || next.kind === 'leave') {
      this.message = null;
      this.editing = false;
      const kept = this.kept;
      if (kept !== null) this.typed = formatBizumPhone(kept);
      return;
    }
    this.say(next);
  }

  private say(next: BankNext): void {
    const text = bizumMessage(next);
    if (text === null) return;
    haptic('warning');
    this.message = text;
    this.why = next.kind === 'tooSoon' ? 'wait' : next.kind === 'tooMany' ? 'limit' : 'number';
    if (this.waitTimer !== null) clearTimeout(this.waitTimer);
    this.waitTimer = null;
    if (next.kind === 'tooSoon') {
      this.waitTimer = setTimeout(() => {
        if (this.waits) this.message = null;
      }, next.waitS * 1000);
      return;
    }
    if (next.kind === 'tooMany') {
      this.toCard += 1;
      return;
    }
    this.editing = true;
    this.focusField();
  }

  /** The field in view (over the footer, smoothly), focused, its number selected; once it's drawn. */
  private focusField(): void {
    void tick().then(() => {
      const field = this.input;
      if (field === undefined) return;
      field.scrollIntoView({ block: 'center', behavior: motionAllowed(field) ? 'smooth' : 'auto' });
      field.focus({ preventScroll: true });
      field.select();
    });
  }

  /** «Canviar»: the field, the kept number in it, focused and selected. */
  change(): void {
    haptic('pick');
    this.editing = true;
    this.message = null;
    this.focusField();
  }

  /** «Oblida'l»: the number goes from this phone; the field, empty and focused; «Número oblidat» is said. */
  forget(): void {
    haptic('pick');
    this.store.forgetPhone();
    this.typed = '';
    this.editing = true;
    this.message = null;
    this.announce = O.bizumForgotten;
    this.focusField();
  }

  /** The field left: a whole number reads `600 00 00 01`. */
  blurred(): void {
    this.typed = shownPhone(this.typed);
  }

  /** Typing clears a message about the number (never one about tries). */
  typing(): void {
    if (this.invalid) this.message = null;
  }
}
