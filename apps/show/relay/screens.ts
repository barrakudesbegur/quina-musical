// The projector screens' messages on the relay (D348, D349, D355): the Mac app's supervisor (an `admin` socket on this
// laptop) sends every screen's name and delay (`relay.screens`), which the relay keeps and sends to every projector page
// (role `drum`) now and on each one's hello, and «Identifica» (`relay.identify`), which goes to the projector pages only.
// The cloud link hears both too, and forwards them to the cloud's projector pages (the online screens, the plan's M6).
// Nobody else may send them, and nobody else hears them. Pure, so it is tested without a socket
// (tests/relay-screens.test.ts); relay/server.ts keeps one.
import { PROTOCOL_VERSION, readRelayIdentify, readRelayScreens, type RelayScreens, type Role } from '@quina/protocol';

/** Where a projector message goes: to every projector page and the cloud link (`hearsScreens`), or nowhere (refused, or nothing to send). */
export type ScreensRoute = { to: 'projectors'; text: string } | { to: 'nobody' };

/** Who sent it, as the relay knows: its hello's role and whether it is on this laptop. */
export interface ScreensSender {
  role: Role | 'unknown';
  local: boolean;
}

/** Only the Mac app's supervisor speaks for the screens: an admin socket on this laptop. */
const mayCommand = (from: ScreensSender): boolean => from.local && from.role === 'admin';

/** Who hears the screens' messages: the projector pages here, and the cloud link for the online ones. */
export const hearsScreens = (role: Role | 'unknown'): boolean => role === 'drum' || role === 'cloud';

export class ScreensHub {
  private latest: string | null = null;

  /** What a socket hears of the screens on its hello: a projector page or the cloud link, the latest list. */
  hello(role: Role | 'unknown'): string[] {
    return hearsScreens(role) && this.latest ? [this.latest] : [];
  }

  /** A message that is one of the screens' (`relay.screens`, `relay.identify`): where it goes. Null for any other message. */
  route(message: Record<string, unknown>, from: ScreensSender): ScreensRoute | null {
    if (message.type === 'relay.screens') {
      const screens = mayCommand(from) ? readRelayScreens(message) : null;
      if (!screens) return { to: 'nobody' };
      const text = JSON.stringify({ v: PROTOCOL_VERSION, type: 'relay.screens', screens } satisfies RelayScreens);
      if (text === this.latest) return { to: 'nobody' };
      this.latest = text;
      return { to: 'projectors', text };
    }
    if (message.type === 'relay.identify') {
      const identify = mayCommand(from) ? readRelayIdentify(message) : null;
      return identify ? { to: 'projectors', text: JSON.stringify(identify) } : { to: 'nobody' };
    }
    return null;
  }
}
