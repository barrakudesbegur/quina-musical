import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { Route } from './route.ts';
import { receiverPage } from './connect-page.ts';

const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const errors: Record<string, string> = {
  initialization_error: 'Chrome no ha pogut iniciar la reproducció protegida de Spotify.',
  account_error: 'Cal un compte Spotify Premium.',
  authentication_error: 'Torna a connectar Spotify i autoritza la reproducció.',
  autoplay_failed: 'Chrome ha bloquejat la reproducció de Spotify.',
  playback_error: 'No s’ha pogut reproduir el tema a Spotify.',
  not_ready: 'S’ha desconnectat el receptor. Torna’l a activar.',
};
// These need somebody to change the account at the Mac. The rest can go away by themselves.
const accountErrors = ['account_error', 'authentication_error'];
const profiles = join(tmpdir(), 'quina-connect-');

// A show that was killed leaves its Chrome behind, silent but running. Ours only: started headless exactly as below, on a
// receiver's temporary profile, and its parent is gone (launchd, 1, took it over). A receiver in use still has its show
// as the parent. The person's own Chrome is a child of launchd too, so the parent alone says nothing.
export function leftovers(processes: string, prefix = profiles): { pid: number; profile: string }[] {
  return processes.split('\n').flatMap(line => {
    const [, pid, command] = /^\s*(\d+)\s+1\s+(.*)$/.exec(line) ?? [];
    if (!command?.startsWith(chrome + ' --headless=new ')) return [];
    const id = /^\w{6}(?= |$)/.exec(command.split(' --user-data-dir=' + prefix)[1] ?? '')?.[0];
    return pid && id ? [{ pid: Number(pid), profile: prefix + id }] : [];
  });
}
function closeLeftovers() {
  execFile('/bin/ps', ['-axww', '-o', 'pid=,ppid=,command='], { maxBuffer: 16 * 1024 * 1024 }, (error, out) => {
    if (error) return;
    for (const { pid, profile } of leftovers(out)) {
      try { process.kill(pid); } catch { continue; }
      setTimeout(() => void rm(profile, { recursive: true, force: true, maxRetries: 3 }).catch(() => {}), 3000).unref();
    }
  });
}

export interface ReceiverState {
  paused: boolean;
  position: number;
  item: unknown;
  context: unknown;
  next?: unknown[];
}

// A private loopback socket belongs to a single disposable Chrome instance.
// There is no access token in the URL, launch arguments, storage or console.
// The profile never reuses or attaches to the operator's browser.
export class ConnectRoute {
  private native: Route;
  private token: () => string;
  private closeSession?: () => void;
  private socket?: WebSocket;
  private requests = new Map<string, (ok: boolean) => void>();
  device = '';
  onState?: (state: ReceiverState | null) => void;

  constructor(token: () => string, native = new Route()) {
    this.native = native;
    this.token = token;
  }
  get ready() { return !!this.device && this.native.ready; }
  get label() { return this.ready ? this.native.label : ''; }
  get signalAt() { return this.native.signalAt; }

  open(binary: string, output: string, failed: (message: string, manual?: boolean) => void) {
    this.start(failed, { binary, output });
  }

  // A stopped show's diagnostic never attaches to the Mac output, accepts
  // commands or transfers playback. Chrome itself mutes this temporary player.
  static async check(token: () => string, listed: (id: string) => Promise<boolean>, signal: AbortSignal) {
    const probe = new ConnectRoute(token);
    const stop = () => probe.close();
    signal.throwIfAborted();
    try {
      const id = await new Promise<string>((resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        probe.start(message => reject(Error(message)), { registered: resolve });
      });
      signal.addEventListener('abort', stop, { once: true });
      for (let attempt = 0; attempt < 3; attempt++) {
        signal.throwIfAborted();
        if (probe.device !== id) break;
        if (await listed(id) && probe.device === id) return;
        if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 750));
      }
      throw Error('Spotify no ha inclòs Quina Musical a la llista de dispositius.');
    } finally {
      signal.removeEventListener('abort', stop);
      probe.close();
    }
  }

  private start(failed: (message: string, manual?: boolean) => void, mode: { binary: string; output: string } | { registered: (id: string) => void }) {
    this.close();
    closeLeftovers();
    const muted = 'registered' in mode;
    const native = this.native;
    const key = randomUUID();
    let browser: ChildProcess | undefined;
    let origin = '';
    let warm = false, started = false, stopped = false;
    let seen = Date.now(), deadline = seen + 18000;
    const sockets = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
    const http = createServer((req, res) => {
      if (req.method !== 'GET' || req.url !== '/' || 'http://' + req.headers.host !== origin) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY',
      }).end(receiverPage);
    });
    const fail = (message: string, manual = false) => {
      if (stopped) return;
      this.close();
      failed(message, manual);
    };
    const lost = () => fail('S’ha perdut el receptor de Spotify.');
    const send = (packet: object) => {
      if (!stopped && this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(packet));
    };
    http.on('upgrade', (req, stream, head) => {
      if (stopped || this.socket || req.headers.origin !== origin || 'http://' + req.headers.host !== origin ||
          req.url !== '/receiver/' + key) { stream.destroy(); return; }
      sockets.handleUpgrade(req, stream, head, socket => {
        this.socket = socket;
        socket.on('error', lost);
        socket.on('close', lost);
        socket.on('message', data => {
          if (stopped) return;
          try {
            const msg = JSON.parse(data.toString());
            seen = Date.now();
            if (msg.type === 'error') return fail(Object.hasOwn(errors, msg.name) ? errors[msg.name]! : 'No es pot connectar el receptor a Spotify.', accountErrors.includes(msg.name));
            if (msg.type === 'warm' && !warm && browser?.pid) {
              warm = true;
              deadline = seen + 65000;
              if (!muted) native.open(mode.binary, mode.output, fail, browser.pid);
            }
            if (!started || (!muted && !native.ready)) return;
            if (msg.type === 'token') {
              const access = this.token();
              if (!access) return lost();
              send({ type: 'token', access });
            } else if (msg.type === 'ready' && typeof msg.id === 'string' && msg.id.length > 0) {
              if (this.device && this.device !== msg.id) return lost();
              this.device = msg.id;
              if (muted) mode.registered(msg.id);
            } else if (this.ready && msg.type === 'state') this.onState?.(msg.state);
            else if (msg.type === 'ack') this.requests.get(msg.id)?.(msg.ok === true);
          } catch { lost(); }
        });
      });
    });
    http.on('error', lost);
    const timer = setInterval(() => {
      const now = Date.now();
      if ((!this.device && now > deadline) || (this.socket && now - seen > 4500)) {
        return fail('El receptor de Spotify no respon. Comprova Chrome i la connexió.');
      }
      if (!started && warm && (muted || native.ready)) {
        started = true;
        deadline = now + 24000;
        send({ type: 'start', muted });
      }
      send({ type: 'ping' });
    }, 500).unref();
    this.closeSession = () => {
      stopped = true;
      clearInterval(timer);
      native.level(0, 0);
      this.socket?.close();
      this.socket = undefined;
      sockets.close();
      http.close();
      for (const finish of this.requests.values()) finish(false);
      const running = () => browser && browser.exitCode === null && browser.signalCode === null;
      if (running()) browser!.kill();
      // A stuck Chrome ignores that, and a recovery would open another one beside it. The helper keeps it muted for 1.5 s.
      setTimeout(() => { if (running()) browser!.kill('SIGKILL'); }, 1000).unref();
      native.close();
    };
    http.listen(0, '127.0.0.1', () => {
      const address = http.address();
      if (stopped || !address || typeof address === 'string') return lost();
      origin = 'http://127.0.0.1:' + address.port;
      try {
        const dir = mkdtempSync(join(tmpdir(), 'quina-connect-'));
        browser = spawn(chrome, ['--headless=new', muted ? '--mute-audio' : '--enable-audio-output', '--no-first-run', '--no-default-browser-check',
          '--user-data-dir=' + dir, '--autoplay-policy=no-user-gesture-required', origin + '/#' + key], { stdio: 'ignore' });
        browser.once('error', () => fail('Instal·la Google Chrome a Aplicacions per fer servir Spotify Connect.', true));
        browser.once('close', () => {
          void rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
          lost();
        });
      } catch { lost(); }
    });
  }

  command(action: string, signal?: AbortSignal): Promise<void> {
    if (!this.ready || !this.socket || signal?.aborted) return Promise.reject(Error('El receptor no està a punt.'));
    const socket = this.socket;
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const abort = () => {
        if (action === 'play' && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'cancel', id }));
        finish(false);
      };
      const timer = setTimeout(abort, 4000);
      const finish = (ok: boolean) => {
        clearTimeout(timer);
        this.requests.delete(id);
        signal?.removeEventListener('abort', abort);
        if (ok) resolve();
        else reject(Error(action === 'play' ? 'No s’ha pogut reprendre la cançó. Comprova que «Quina Musical» estigui seleccionat a Spotify.' : 'Spotify no ha confirmat l’acció.'));
      };
      this.requests.set(id, finish);
      signal?.addEventListener('abort', abort, { once: true });
      socket.send(JSON.stringify({ type: 'command', action, id }));
    });
  }
  level(gain: number, ms: number) { this.native.level(this.ready ? gain : 0, ms); }
  close() {
    this.device = '';
    this.closeSession?.();
    this.closeSession = undefined;
  }
}
