import { PROTOCOL_VERSION } from '@quina/protocol';
import type { EngineHost } from './host.ts';

/** One outstanding LAN check. A reply is fresh from the time of the request, never
 * from the arrival of a delayed pong. Retry while the socket still looks connected. */
export function tabletProbe(host: Pick<EngineHost, 'transport' | 'nowMs'>) {
  let probe: { id: string; sent: number; answered: boolean } | null = null;
  return {
    ready(id: string): boolean {
      const now = host.nowMs();
      if (!probe || probe.id !== id || now - probe.sent >= 750) {
        probe = { id, sent: now, answered: false };
        host.transport.send(JSON.stringify({ v: PROTOCOL_VERSION, type: 'tablet.ping', clientId: id, sent: now }));
      }
      return probe.answered;
    },
    acknowledge(id: unknown, sent: unknown) {
      if (probe && probe.id === id && probe.sent === sent) probe.answered = true;
    },
  };
}
