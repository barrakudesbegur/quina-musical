// The cloud's own WebSocket close codes, beside the link protocol's CLOSE (link-protocol.ts). Cloud-only: the laptop
// link and the browsers reconnect on any code but the link's `replaced`, with their own backoff, so neither needs a
// protocol change. Pure, so the link's tests (Node) read them too.

/** A socket over its role's message cap (rate-cap.ts): closed with the reason, once. */
export const FLOOD_CLOSE = 4429;

/**
 * A laptop's socket the cloud couldn't serve now: its hello's Game switch wasn't saved (writes refused). Without the
 * switch there is no welcome, and the link says hello only on a connection's open or a new Game, so the GameRoom closes
 * the socket: the link reconnects and says hello again.
 */
export const TRY_AGAIN_CLOSE = 4503;
