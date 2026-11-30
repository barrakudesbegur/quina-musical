// The cloud's own WebSocket close codes, beside the link protocol's CLOSE (link-protocol.ts). FLOOD_CLOSE is the
// protocol's (packages/protocol/close-codes.ts), since the pages, the phones and the laptop link act on it: re-exported
// here so the cloud's code names one place for its codes. TRY_AGAIN_CLOSE is cloud-only: the link reconnects on it with
// its normal backoff. Pure, so the link's tests (Node) read them too.

/** A socket over its role's message cap (rate-cap.ts): closed with the reason, once. */
export { FLOOD_CLOSE } from '@quina/protocol';

/**
 * A laptop's socket the cloud couldn't serve now: its hello's Game switch wasn't saved (writes refused). Without the
 * switch there is no welcome, and the link says hello only on a connection's open or a new Game, so the GameRoom closes
 * the socket: the link reconnects and says hello again.
 */
export const TRY_AGAIN_CLOSE = 4503;
