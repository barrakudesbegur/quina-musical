// A client of the supervisor's socket, as the Swift app is one: hello, then views, acks and notifications. For appctl
// and the tests. The socket is opened relative to the home (a Unix socket's path is limited to 103 bytes).
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { APP_PROTOCOL_VERSION, appLine, type AppAck, type AppCommand, type AppInbound, type AppOutbound, type AppView } from '@quina/protocol';

export const defaultHome = (): string => path.join(os.homedir(), 'Library', 'Application Support', 'Quina');

export interface AppConnection {
  /** The latest view (after the first `view` message). */
  view(): AppView | null;
  /** Resolves with the first message (already received or coming) that `match` accepts. */
  next<M extends AppOutbound>(match: (m: AppOutbound) => m is M, timeoutMs?: number): Promise<M>;
  /** Resolves with the first view (the latest one, or a coming one) that `match` accepts. */
  untilView(match: (v: AppView) => boolean, timeoutMs?: number): Promise<AppView>;
  cmd(cmd: AppCommand, timeoutMs?: number): Promise<AppAck>;
  send(message: AppInbound): void;
  onMessage(f: (m: AppOutbound) => void): void;
  closed: Promise<void>;
  close(): void;
}

/** The socket's path for net.connect: relative when the absolute one would be too long (and then from the home). */
function socketPath(home: string): string {
  const full = path.join(home, 'supervisor.sock');
  if (Buffer.byteLength(full) <= 103) return full;
  process.chdir(home);
  return 'supervisor.sock';
}

export function connectApp(home: string, o: { app?: string; windowOpen?: boolean } = {}): Promise<AppConnection> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(socketPath(home));
    const received: AppOutbound[] = [];
    const waiters: { match: (m: AppOutbound) => boolean; resolve: (m: AppOutbound) => void }[] = [];
    const listeners: ((m: AppOutbound) => void)[] = [];
    let latest: AppView | null = null;
    let ids = 0;
    let buffer = '';
    let closedResolve: () => void = () => {};
    const closed = new Promise<void>((r) => (closedResolve = r));
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      let i: number;
      while ((i = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 1);
        if (!line.trim()) continue;
        const m = JSON.parse(line) as AppOutbound;
        if (m.type === 'view') latest = m.view;
        received.push(m);
        if (received.length > 200) received.shift();
        for (const l of listeners) l(m);
        for (const w of [...waiters]) if (w.match(m)) {
          waiters.splice(waiters.indexOf(w), 1);
          w.resolve(m);
        }
      }
    });
    socket.once('error', reject);
    socket.on('close', () => closedResolve());
    const send = (message: AppInbound) => socket.write(appLine(message));
    const next = <M extends AppOutbound>(match: (m: AppOutbound) => m is M, timeoutMs = 10_000): Promise<M> =>
      new Promise<M>((res, rej) => {
        const found = received.find(match);
        if (found) {
          received.splice(received.indexOf(found), 1);
          res(found);
          return;
        }
        const timer = setTimeout(() => rej(new Error(`no matching message in ${timeoutMs} ms`)), timeoutMs);
        waiters.push({ match, resolve: (m) => { clearTimeout(timer); res(m as M); } });
      });
    socket.once('connect', () => {
      send({ type: 'hello', v: APP_PROTOCOL_VERSION, app: o.app ?? 'appctl', windowOpen: o.windowOpen ?? false });
      resolve({
        view: () => latest,
        next,
        untilView(match, timeoutMs = 10_000) {
          if (latest && match(latest)) return Promise.resolve(latest);
          return next((m): m is Extract<AppOutbound, { type: 'view' }> => m.type === 'view' && match(m.view), timeoutMs).then((m) => m.view);
        },
        cmd(cmd, timeoutMs = 60_000) {
          const id = `c${++ids}`;
          send({ type: 'cmd', id, cmd });
          return next((m): m is AppAck => m.type === 'ack' && m.id === id, timeoutMs);
        },
        send,
        onMessage: (f) => listeners.push(f),
        closed,
        close: () => socket.end(),
      });
    });
  });
}

/** A state given as its name (`doors`) or its code (`S5`). */
export const viewIs = (v: AppView, state: string): boolean => v.state === state || v.code === state;
