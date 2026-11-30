// The WebSocket close codes a client acts on, besides the link's own (apps/cloud/src/link-protocol.ts CLOSE): the cloud
// closes with them (apps/cloud/src/domain/rate-cap.ts), and the pages' socket (apps/show/engine/src/net/websocket.ts)
// and the phones' feed (apps/player/feed/backoff.ts) read them.

/**
 * The cloud closed a socket for sending far more than its role ever does (a client stuck in a loop: per 10 s, over
 * 2,000 messages from a console, 3,000 from the laptop's link, 600 from a projector page, 30 from a phone). Every
 * message is billed, so the client waits its longest before trying again, however long it had been up: back at once,
 * the loop would only be cut again.
 */
export const FLOOD_CLOSE = 4429;
