// The presenters' «Avís» on every phone (the public state's `notice`, the phones' StatusStrip), as the consoles show it
// and set it from their menu (the user, 5 Dec 2026: "can you make that in the console i can add an avis? it can be
// inside the menu"). The cloud's GameRoom keeps it, as for Admin's PUT /api/notice; a console reaches it either way:
//
//   a console through the cloud (/ws/console)  notice.set → the GameRoom; the GameRoom → notice.now to its consoles
//   a console on the laptop's relay            notice.set → the relay → the cloud link (`link.notice`) → the GameRoom;
//                                              the GameRoom → `cloud.notice` → the link → `link.cloud`'s `notice`
//
// The GameRoom answers every set with the Avís it has then (to its consoles and to the link), so a console sees its
// own change land. Both messages are additive: a relay, link or cloud from before them ignores them.
import { PROTOCOL_VERSION, type ProtocolVersion } from './vocabulary.ts';
import { PUBLIC_FEED } from './public.ts';

/** The Avís the phones show now: `text` null when there is none. A console that doesn't know it holds null instead. */
export interface PhonesNotice {
  /** Absent with a link that only supports notices. Never infer a value while offline. */
  soundsDefault?: boolean;
  text: string | null;
}

export const NOTICE_SET_TYPE = 'notice.set';
export const NOTICE_NOW_TYPE = 'notice.now';

/** A console sets (or, with null, clears) the Avís. */
export interface NoticeSet {
  v: ProtocolVersion;
  type: typeof NOTICE_SET_TYPE;
  notice: string | null;
}

/** The cloud tells its consoles the Avís it has: on their hello, and after every change or set. */
export interface NoticeNow {
  soundsDefault?: boolean;
  v: ProtocolVersion;
  type: typeof NOTICE_NOW_TYPE;
  notice: string | null;
}

/** The text as the phones get it: trimmed, and none when empty. Longer than PUBLIC_FEED.maxNoticeLength is the caller's
 *  check (the cloud refuses it, a field's maxlength never lets it through). */
export function noticeText(raw: string | null): string | null {
  const text = raw?.trim() ?? '';
  return text === '' ? null : text;
}

export const noticeSetMessage = (notice: string | null): NoticeSet => ({ v: PROTOCOL_VERSION, type: NOTICE_SET_TYPE, notice: noticeText(notice) });

export const noticeNowMessage = (notice: string | null, soundsDefault?: boolean): NoticeNow => ({
  v: PROTOCOL_VERSION, type: NOTICE_NOW_TYPE, notice, ...soundSetting(soundsDefault),
});

// A separate command avoids writing an out-of-date notice when another console edits just the sound switch.
export const soundsSetMessage = (soundsDefault: boolean) => ({ v: PROTOCOL_VERSION, type: 'sounds.set', soundsDefault } as const);

export function readSoundsSet(message: unknown): boolean | null {
  if (!message || typeof message !== 'object') return null;
  const m = message as Record<string, unknown>;
  return m.v === PROTOCOL_VERSION && m.type === 'sounds.set' && typeof m.soundsDefault === 'boolean' ? m.soundsDefault : null;
}

function soundSetting(value: unknown): { soundsDefault?: boolean } {
  return typeof value === 'boolean' ? { soundsDefault: value } : {};
}

/** A notice text (untrusted) as the cloud takes it: null, or a string at most PUBLIC_FEED.maxNoticeLength once trimmed;
 *  undefined for anything else. */
function readText(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== 'string' || value.trim().length > PUBLIC_FEED.maxNoticeLength) return undefined;
  return noticeText(value);
}

/** A `notice.set` (untrusted) as the Avís it asks for, or null when it isn't one the cloud would take. */
export function readNoticeSet(message: unknown): PhonesNotice | null {
  if (!message || typeof message !== 'object') return null;
  const m = message as Record<string, unknown>;
  if (m.v !== PROTOCOL_VERSION || m.type !== NOTICE_SET_TYPE) return null;
  const text = readText(m.notice);
  return text === undefined ? null : { text };
}

/** A `notice.now` (untrusted) as the Avís it tells, or null when it isn't one. */
export function readNoticeNow(message: unknown): PhonesNotice | null {
  if (!message || typeof message !== 'object') return null;
  const m = message as Record<string, unknown>;
  if (m.v !== PROTOCOL_VERSION || m.type !== NOTICE_NOW_TYPE) return null;
  const text = readText(m.notice);
  return text === undefined ? null : { text, ...soundSetting(m.soundsDefault) };
}

/** A link's or a message's `notice` field (untrusted): `{ text }`, or undefined when it is absent or malformed. */
export function readPhonesNotice(value: unknown): PhonesNotice | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const text = readText((value as { text?: unknown }).text);
  return text === undefined ? undefined : { text, ...soundSetting((value as Record<string, unknown>).soundsDefault) };
}
