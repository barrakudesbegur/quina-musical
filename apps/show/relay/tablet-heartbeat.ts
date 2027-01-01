import type WebSocket from 'ws';

// A Wi-Fi interruption need not close TCP. Probe on the relay, where a silent browser
// answers WebSocket pings even when its JS timers sleep. Allow two delayed replies.
const PROBE_MS = 2_000;
const MISSED_REPLIES = 3;

export function watchTablet(socket: WebSocket, pairedTablet: () => boolean): void {
  let missed = 0;
  const timer = setInterval(() => {
    if (socket.readyState !== socket.OPEN || !pairedTablet()) {
      missed = 0;
      return;
    }
    if (missed >= MISSED_REPLIES) return socket.terminate();
    missed++;
    socket.ping();
  }, PROBE_MS);
  timer.unref();
  socket.on('pong', () => { missed = 0; });
  socket.once('close', () => clearInterval(timer));
}
