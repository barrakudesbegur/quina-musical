// The supervisor owns PKCE and refresh. The show receives short-lived access over its private socket.
// A fixed local callback avoids giving the LAN tablet access to the authorization code.
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { Song } from './types.ts';

// The show later installs its local media fetcher on globalThis.
const webFetch = globalThis.fetch;
const redirect = 'http://127.0.0.1:5189/callback';
const nonce = () => randomBytes(32).toString('base64url');

export function song(track: any): Song | null {
  if (!track?.name || track.type !== 'track') return null;
  const cover = track.album?.images?.find((i: any) => i.width <= 320)?.url ?? track.album?.images?.[0]?.url;
  return { id: String(track.id || track.uri || [track.name, track.artists?.[0]?.name, track.duration_ms].join('/')),
    album: String(track.album?.name ?? ''), title: String(track.name), artist: track.artists?.map((a: any) => a.name).join(', ') ?? '',
    cover: typeof cover === 'string' && cover.startsWith('https://i.scdn.co/') ? cover : null };
}

export class SpotifyApi {
  connected = false;
  problem = '';
  private client = '';
  private access = '';
  private refresh = '';
  private expires = 0;
  private generation = 0;
  private callback?: Server;
  private renewing?: Promise<void>;
  private blockedUntil = 0;

  onChange?: (refresh?: string) => void;

  get session() { return this.access; }
  get renewIn() { return Math.max(10000, this.expires - Date.now()); }
  useSession(access: string) {
    if (access !== this.access) this.generation++;
    this.access = access;
    this.expires = Infinity;
    this.connected = true;
    this.problem = '';
  }
  async restore(client: string, refresh: string) {
    this.client = client;
    this.refresh = refresh;
    await this.renew();
  }
  async renew() {
    const generation = this.generation;
    this.renewing ??= this.token({ grant_type: 'refresh_token', refresh_token: this.refresh })
      .finally(() => { if (this.generation === generation) this.renewing = undefined; });
    await this.renewing;
  }

  disconnect() {
    this.generation++;
    this.callback?.close();
    this.callback = undefined;
    this.renewing = undefined;
    this.access = this.refresh = this.problem = '';
    this.connected = false;
  }

  async authorize(id: string) {
    if (!/^[a-f0-9]{32}$/i.test(id)) throw Error('Comprova el Client ID.');
    this.disconnect();
    this.client = id;
    const generation = this.generation;
    const verifier = nonce(), state = nonce();
    const params = new URLSearchParams({ client_id: id, response_type: 'code', redirect_uri: redirect, state,
      scope: 'user-read-playback-state user-modify-playback-state streaming user-read-private user-read-email', code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url') });
    let taken = false;
    const server = this.callback = createServer(async (req, res) => {
      let url: URL;
      try { url = new URL(req.url ?? '/', redirect); }
      catch { res.writeHead(400).end(); return; }
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      if (taken || url.pathname !== '/callback' || url.searchParams.get('state') !== state ||
          req.headers.host !== '127.0.0.1:5189' || generation !== this.generation) {
        res.writeHead(400).end('Enllaç no vàlid.'); return;
      }
      taken = true;
      server.close();
      try {
        await this.token({ grant_type: 'authorization_code', code: url.searchParams.get('code') ?? '',
          redirect_uri: redirect, code_verifier: verifier });
        res.end('Spotify connectat. Pots tancar aquesta pestanya i tornar a Quina Musical → So.');
      } catch {
        if (generation === this.generation) this.problem = 'No s’ha pogut connectar. Revisa el Client ID i l’URI de retorn.';
        if (generation === this.generation) this.onChange?.();
        res.end('No s’ha pogut connectar Spotify. Torna a Quina Musical → So.');
      }
    });
    await new Promise<void>((resolve, reject) => {
      server.once('error', () => reject(Error('El port 5189 està ocupat.')));
      server.listen(5189, '127.0.0.1', resolve);
    });
    setTimeout(() => {
      if (taken || this.generation !== generation) return;
      server.close();
      this.problem = 'Ha caducat la connexió. Torna-ho a provar.';
      this.onChange?.();
    }, 300000).unref();
    return 'https://accounts.spotify.com/authorize?' + params;
  }

  private async token(fields: Record<string, string>) {
    const generation = this.generation;
    const res = await webFetch('https://accounts.spotify.com/api/token', { method: 'POST',
      body: new URLSearchParams({ ...fields, client_id: this.client }), signal: AbortSignal.timeout(6000) });
    const data = await res.json() as any;
    if (!res.ok || !data.access_token || generation !== this.generation) throw Error('Torna a connectar Spotify.');
    this.access = data.access_token;
    this.refresh = data.refresh_token ?? this.refresh;
    this.expires = Date.now() + data.expires_in * 1000 - 60000;
    this.connected = true;
    this.problem = '';
    this.onChange?.(this.refresh);
  }

  async playlistName(id: string): Promise<string> {
    if (!/^[a-zA-Z0-9]{22}$/.test(id)) return '';
    const data = await this.call('/playlists/' + id + '?fields=name');
    return typeof data?.name === 'string' ? data.name : '';
  }
  async request(path: string, signal?: AbortSignal): Promise<any> {
    return this.call('/me/player' + path, signal);
  }
  private async call(path: string, signal?: AbortSignal): Promise<any> {
    if (!this.connected) throw Error('Connecta Spotify al Mac.');
    if (Date.now() < this.blockedUntil) throw Error('Spotify ha limitat les peticions. Espera una mica.');
    const generation = this.generation;
    if (Date.now() >= this.expires) {
      await this.renew();
    }
    const timeout = AbortSignal.timeout(4200);
    const res = await webFetch('https://api.spotify.com/v1' + path, {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: { Authorization: 'Bearer ' + this.access } });
    if (this.generation !== generation) throw Error('Sessió caducada.');
    if (res.status === 429) {
      this.blockedUntil = Date.now() + Math.max(5, Number(res.headers.get('retry-after')) || 30) * 1000;
      throw Error('Spotify ha limitat les peticions. Espera una mica.');
    }
    if (!res.ok) {
      if (res.status === 401 && path.startsWith('/me/player')) {
        this.disconnect();
        this.problem = 'Torna a connectar Spotify al Mac.';
        this.onChange?.();
      }
      throw Error(res.status === 403 ? 'Spotify ha rebutjat el control. Revisa els permisos i Premium.' : 'Revisa Spotify al Mac.');
    }
    return res.status !== 204 ? res.json() : null;
  }
}
