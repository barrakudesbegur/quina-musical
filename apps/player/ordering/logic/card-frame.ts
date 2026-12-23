// The card typed on the player's own page, in Redsys's frame (its inSite; comandes ADR 0021 and its docs/spec/api.md ›
// The card form; UX.md § 7.5). One frame with the three fields: iPhones fill a saved card only when they share one. The
// box, the label, the ring, the errors and the button are ours. Pure: what the frame is asked for, and what it says;
// pay/typed-card.svelte.ts does the talking.
//
// The frame's words, by `postMessage` (Redsys's own script, which we don't load):
// - us: `domain`, once it loads, says which site this is; `{ payFromModule: true }` asks for the card typed;
// - it: `merchantValidation` asks whether the page agrees; us: `{ validation: 'OK' }`;
// - it: `{ idOper }`, an id for the card typed, or `{ error: 'msgN' }`. A site the bank doesn't list gets `msg18`.
import type { CardForm, CardFormPayment, ComandesError, PublicEvent } from '../../../../packages/comandes/index.ts';
import { O } from '../strings.ts';
import { bankRefusal, type BankNext } from './bank-pay.ts';

/** Cards are typed on this page at this event: on Redsys, with `cardForm`, and not fallen back to Stripe. */
export function typesCards(event: Pick<PublicEvent, 'redsys'> | null, fellBack: boolean): boolean {
  return !fellBack && event?.redsys?.cardForm === true;
}

/** The frame's two rows, and what's above them inside it (Redsys's empty header), which our box crops. */
export const FRAME_ROW_PX = 52;
export const FRAME_ROWS_PX = 2 * FRAME_ROW_PX;
export const FRAME_HEADER_PX = 20;

/** The box's own colours, as the browser computes them. */
export interface FrameLook {
  readonly background: string;
  readonly ink: string;
}

/** The parameters are the hex of each character's code, as Redsys's script sends them (ASCII only). */
export function hex(text: string): string {
  return Array.from(new TextEncoder().encode(text), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * The frame's address: Redsys's compact layout (`inline`, no logo, no button of its own), painted as our box. Redsys
 * forces its font with `!important`, so ours needs it too, and its page loads no fonts, so it's the phone's.
 */
export function frameSrc(form: CardForm, look: FrameLook): string {
  const font = "ui-rounded,'SF Pro Rounded',system-ui,sans-serif";
  const query = {
    buttonValue: hex('Pagar'),
    styleButton: '',
    styleBody: hex(`margin:0;background:${look.background};color:${look.ink};`),
    styleBox: hex(
      'box-sizing:border-box;display:grid;grid-auto-flow:row;grid-template-columns:100%;' +
        `grid-template-rows:${String(FRAME_ROW_PX)}px ${String(FRAME_ROW_PX)}px;height:${String(FRAME_ROWS_PX)}px;` +
        `border:0;border-radius:0;box-shadow:none;background:${look.background};`,
    ),
    styleBoxText: hex(`height:100%;box-sizing:border-box;color:${look.ink};font:800 17px ${font};font-family:${font}!important;`),
    frame: 'inSite',
    fuc: hex(form.merchantCode),
    terminal: hex(form.terminal),
    order: hex(form.order),
    version: 'V3',
    idioma: 'CA',
    mostrarLogo: 'false',
    estiloInsite: 'inline',
    ocultarBoton: 'true',
  };
  return `${form.frameUrl}?${new URLSearchParams(query).toString()}`;
}

/** Where the frame's words come from, and the only address ours go to. */
export function frameOrigin(form: Pick<CardForm, 'frameUrl'>): string {
  return new URL(form.frameUrl).origin;
}

/** What the frame said. */
export type FrameWord =
  /** It's about to hand the card over: does the page agree? */
  | { readonly kind: 'asks' }
  | { readonly kind: 'card'; readonly operationId: string }
  /** This form's number gave its card already. */
  | { readonly kind: 'used' }
  /** This site isn't one the bank lists. */
  | { readonly kind: 'notHere' }
  | { readonly kind: 'error'; readonly text: string };

/** Redsys's error codes (inSite › Errores comunes), in a few words. */
export function frameError(code: string): string {
  switch (code) {
    case 'msg1':
      return O.typedEmpty;
    case 'msg2':
    case 'msg3':
    case 'msg4':
    case 'msg15':
    case 'msg16':
      return O.typedNumber;
    case 'msg5':
    case 'msg6':
    case 'msg7':
    case 'msg8':
    case 'msg9':
    case 'msg10':
      return O.typedExpiry;
    case 'msg11':
    case 'msg12':
    case 'msg13':
    case 'msg14':
      return O.typedCvv;
    default:
      return O.typedWrong;
  }
}

/** A message from the frame, or null for anything else (Redsys's page may say more than we need). */
export function frameWord(data: unknown): FrameWord | null {
  if (data === 'merchantValidation') return { kind: 'asks' };
  if (typeof data !== 'object' || data === null) return null;
  if ('idOper' in data && typeof data.idOper === 'string') {
    if (data.idOper === '-1') return { kind: 'used' };
    return /^[0-9A-Za-z]{8,64}$/u.test(data.idOper) ? { kind: 'card', operationId: data.idOper } : null;
  }
  if ('error' in data && typeof data.error === 'string') {
    return data.error === 'msg18' ? { kind: 'notHere' } : { kind: 'error', text: frameError(data.error) };
  }
  return null;
}

/** A card typed in the form, ready to pay once: the form it was typed in, and Redsys's id for it. */
export interface TypedCard {
  readonly form: string;
  readonly operationId: string;
}

/**
 * What the phone does after paying with the card typed:
 * - `paid`, `leave` (the bank's own check, or its page, at `url` in this tab), `pending` (the bank hasn't said, or this
 *   order is being paid with a card already: its page waits, never charging again): as for the card kept (`KeptNext`);
 * - `refused`: the bank refused it: another card, typed again;
 * - `again`: this form can't pay any more (it was used): another one, and the card again;
 * - `off`: cards aren't typed here any more: the bank's page takes them;
 * - `providerChanged`, `changed`, `notSent`, `failed`: as for the bank's page (`BankNext`).
 */
export type TypedNext =
  | { readonly kind: 'paid' }
  | { readonly kind: 'leave'; readonly url: string }
  | { readonly kind: 'pending' }
  | { readonly kind: 'refused' }
  | { readonly kind: 'again' }
  | { readonly kind: 'off' }
  | Extract<BankNext, { readonly kind: 'providerChanged' | 'changed' | 'notSent' | 'failed' }>;

/** comandes's answer to a payment with the card typed. An outcome this client doesn't know waits like `pending`. */
export function typedNext(answer: CardFormPayment): TypedNext {
  switch (answer.outcome) {
    case 'paid':
      return { kind: 'paid' };
    case 'confirm':
      return { kind: 'leave', url: answer.redirect.url };
    case 'pending':
    case 'unknown':
      return { kind: 'pending' };
    case 'refused':
      return { kind: 'refused' };
    default:
      return answer satisfies never;
  }
}

/** A payment with the card typed that comandes refused before asking the bank. */
export function typedRefusal(error: ComandesError): TypedNext {
  if (error.kind === 'problem') {
    if (error.problem.code === 'validation') return { kind: 'again' };
    if (error.problem.code === 'conflict') return { kind: 'pending' };
    if (error.problem.code === 'featureDisabled') return { kind: 'off' };
  }
  const next = bankRefusal(error);
  return next.kind === 'providerChanged' || next.kind === 'changed' || next.kind === 'notSent' ? next : { kind: 'failed' };
}
