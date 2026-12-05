// The menu's «Avís als mòbils» (the user, 5 Dec 2026: "can you make that in the console i can add an avis? it can be
// inside the menu"; components/PhonesNotice.svelte). Pure: what the buttons may do, and where this console's last
// «Publica» or «Treu» is. The cloud keeps the Avís (protocol notice.ts) and answers every set with the one it has then,
// so a send has landed once the Avís heard here is the one sent; none heard within CONSOLE.notice.answerMs failed (a
// lost message, the cloud or the link gone on the way).
import { PUBLIC_FEED, noticeText, type PhonesNotice } from '@quina/protocol';

/** This console's last send: the Avís it asked for (null: «Treu»), when (the show clock), and whether it has landed. */
export interface NoticeSent {
  text: string | null;
  atMs: number;
  landed: boolean;
}

export type NoticeStatus = 'idle' | 'sending' | 'done' | 'failed';

/** The send, landed once the Avís heard is the one it asked for (unchanged otherwise, the same object). */
export function noticeLanded(sent: NoticeSent | null, now: PhonesNotice | null): NoticeSent | null {
  if (!sent || sent.landed || !now || now.text !== sent.text) return sent;
  return { ...sent, landed: true };
}

/** Where the last send is at `nowMs`. */
export function noticeStatus(sent: NoticeSent | null, nowMs: number, answerMs: number): NoticeStatus {
  if (!sent) return 'idle';
  if (sent.landed) return 'done';
  return nowMs - sent.atMs < answerMs ? 'sending' : 'failed';
}

/** What the buttons may do. Neither while the Avís isn't known (nothing would tell whether it landed) or a send is on its
 *  way; «Publica» a text that isn't the one up already and fits; «Treu» only with one up. */
export function noticeActions(draft: string, now: PhonesNotice | null, status: NoticeStatus): { publish: boolean; clear: boolean } {
  if (!now || status === 'sending') return { publish: false, clear: false };
  const text = noticeText(draft);
  return {
    publish: text !== null && text !== now.text && text.length <= PUBLIC_FEED.maxNoticeLength,
    clear: now.text !== null,
  };
}
