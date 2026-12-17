// Where the load test may go, and nowhere else: its own Worker (loadtest/cloud.ts `up`) or this machine. Never the
// night's: a run refuses any other host, and any cloud that doesn't answer with the load test's own edition.

export const LOADTEST = Object.freeze({
  /** The Worker's name: another script than quina-cloud, so its GameRoom lives in another Durable Object namespace. */
  worker: 'quina-loadtest',
  /** On the night's own zone, so the same edge, TLS and cache answer (the Cache API does nothing on workers.dev). */
  host: 'quina-loadtest.barrakudesbegur.org',
  /** Its own D1, since the GameRoom mirrors /ordering.json there. */
  database: 'quina-loadtest',
  /** Never a real edition: a run checks the cloud answers with it before it opens a single phone. */
  edition: '99',
  keyHeader: 'x-loadtest-key',
});

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);

/** The target's origin, or why it's refused. Pure. */
export function checkTarget(target: string): { ok: true; origin: string; local: boolean } | { ok: false; error: string } {
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return { ok: false, error: `${target} is not a URL` };
  }
  const local = LOCAL_HOSTS.has(url.hostname);
  if (local && url.port === '5174') return { ok: false, error: 'port 5174 is the show\'s relay' };
  if (local && url.protocol === 'http:') return { ok: true, origin: url.origin, local };
  if (url.hostname === LOADTEST.host && url.protocol === 'https:' && url.port === '') return { ok: true, origin: url.origin, local };
  return { ok: false, error: `${url.origin} is not the load test's own cloud (https://${LOADTEST.host}) nor this machine: refused` };
}
