// Which of the laptop's addresses this console is on, and when it offers the other (D684; logic/address.ts):
// - On http, the relay says when the laptop's https address works (`relay.secure`), but only this tablet knows whether
//   it works from here: its name must be found through the phone's hotspot and its certificate trusted. So the tablet
//   asks it something first, and offers it only once it has answered.
// - On https, a console that loses the laptop offers the http address, which needs no DNS: with the phone's data gone
//   the name may no longer be found, and the browser never says why a connection failed.
// It never moves by itself: a page that leaves for an address that doesn't answer is a console lost.
import { SECURE_CHECK_PATH, plainOrigin, readRelaySecure } from '@quina/protocol';
import { relayTokenForPage } from '../../packages/ui/client/pairing.ts';
import type { ShowClient } from '../../packages/ui/client/show-client.ts';
import { consoleAt, packDevice, unpackDevice } from './logic/address.ts';
import { readStored, writeStored } from './storage.ts';

/** An https console without the laptop for this long offers the other address: longer than a show takes to start again
 * (6 to 15 s), when neither address answers and staying is what brings the console back. */
const LOST_MS = 20_000;
/** With the tablet itself off the network neither address answers: looked at again this often. */
const OFFLINE_MS = 2000;
const ASK_EVERY_MS = 30_000;
const ANSWER_MS = 5000;

/** Does the laptop answer there, from this tablet? The answer can't be read from another origin; that it came is enough. */
const answers = (origin: string): Promise<boolean> =>
  fetch(origin + SECURE_CHECK_PATH, { mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(ANSWER_MS) }).then(() => true, () => false);

/** The settings the other address sent along, kept here before anything reads them. */
export function takeDevice(): void {
  const kept = unpackDevice(location.hash);
  if (!kept) return;
  for (const [key, value] of Object.entries(kept)) writeStored(key, value);
  history.replaceState(history.state, '', location.pathname + location.search);
}

export class ConsoleAddress {
  /** On the laptop's https address: where its http one is. */
  readonly plain = typeof location === 'undefined' ? null : plainOrigin(location.href);
  /** On http: the https address, while it answers this tablet. */
  secure = $state<string | null>(null);
  /** On https: the laptop has been gone for LOST_MS, and the tablet has a network to look for it on. */
  lost = $state(false);
  /** The browser is keeping the screen on. */
  awake = $state(false);

  start(client: ShowClient): () => void {
    return this.plain ? this.watchLoss(client) : isSecureContext ? () => {} : this.watchOffer(client);
  }

  private watchLoss(client: ShowClient): () => void {
    // A reload that finds no laptop still ends on a page with the way out (relay/secure-worker.ts).
    void navigator.serviceWorker?.register('/console/secure-worker.js').catch(() => {});
    let timer: ReturnType<typeof setTimeout> | null = null;
    const look = () => {
      if (client.connected) {
        if (timer) clearTimeout(timer);
        timer = null;
        this.lost = false;
      } else timer ??= setTimeout(offer, LOST_MS);
    };
    const offer = () => {
      this.lost = navigator.onLine;
      timer = setTimeout(offer, OFFLINE_MS);
    };
    look();
    const stop = client.onChange(look);
    return () => {
      if (timer) clearTimeout(timer);
      stop();
    };
  }

  private watchOffer(client: ShowClient): () => void {
    let url: string | null = null;
    const ask = async () => {
      const asked = url;
      const works = asked !== null && (await answers(asked));
      if (asked === url) this.secure = works ? asked : null;
    };
    const stop = client.bus.on((message, { local }) => {
      const said = local ? undefined : readRelaySecure(message);
      if (said === undefined) return;
      url = said;
      void ask();
    });
    const timer = setInterval(() => void ask(), ASK_EVERY_MS);
    return () => {
      clearInterval(timer);
      stop();
    };
  }

  /** To https, asked once more: the http console works, so it is left only for one that does. False when it doesn't. */
  async toSecure(): Promise<boolean> {
    const url = this.secure;
    if (url && (await answers(url))) return this.go(url);
    this.secure = null;
    return false;
  }

  toPlain(): void {
    if (this.plain) this.go(this.plain);
  }

  private go(origin: string): true {
    location.assign(consoleAt(origin, relayTokenForPage(), packDevice(readStored)));
    return true;
  }
}
