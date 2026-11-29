// The app's socket (plan §1.5): a Unix socket, newline-delimited JSON, private to this user (mode 600). Each client
// says hello first; until then it hears nothing. A line that isn't a message is logged and dropped.
import fs from 'node:fs';
import net from 'node:net';
import { appLine, readAppInbound, type AppInbound, type AppOutbound } from '@quina/protocol';

export interface AppClient {
  id: number;
  /** Said hello. */
  ready: boolean;
  windowOpen: boolean;
  app: string;
  send(message: AppOutbound): void;
}

export interface AppServerHandlers {
  onMessage(client: AppClient, message: AppInbound): void;
  onDisconnect(client: AppClient): void;
}

export interface AppServerOptions extends AppServerHandlers {
  /** The socket's path (relative to the working directory, or absolute: macOS allows 103 bytes). */
  path: string;
  log(line: string): void;
}

export interface AppServer {
  clients(): AppClient[];
  broadcast(message: AppOutbound): void;
  close(): Promise<void>;
}

export async function startAppServer(o: AppServerOptions): Promise<AppServer> {
  // A socket file left by a supervisor that died: only ever removed under the lock (lock.ts), never a live one's.
  fs.rmSync(o.path, { force: true });
  const clients = new Set<AppClient>();
  const sockets = new Set<net.Socket>();
  let next = 1;
  const server = net.createServer((socket) => {
    sockets.add(socket);
    const client: AppClient = {
      id: next++,
      ready: false,
      windowOpen: false,
      app: '',
      send(message) {
        if (!socket.destroyed && socket.writable) socket.write(appLine(message));
      },
    };
    clients.add(client);
    let buffer = '';
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      buffer += chunk;
      let newline: number;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        const message = readAppInbound(line);
        if (!message) {
          // Never a cloud key's secret in the log, even from a line that doesn't read.
          o.log(`app socket: dropped a line that isn't a message (${/secret/i.test(line) ? 'it names a secret: not shown' : line.slice(0, 80)})`);
          continue;
        }
        if (message.type === 'hello') {
          client.ready = true;
          client.windowOpen = message.windowOpen;
          client.app = message.app;
        } else if (!client.ready) {
          o.log('app socket: a message before hello, dropped');
          continue;
        }
        if (message.type === 'ui') client.windowOpen = message.windowOpen;
        o.onMessage(client, message);
      }
    });
    const gone = () => {
      if (!clients.delete(client)) return;
      sockets.delete(socket);
      o.onDisconnect(client);
    };
    socket.on('close', gone);
    socket.on('error', gone);
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(o.path, () => {
      server.off('error', reject);
      resolve();
    });
  });
  fs.chmodSync(o.path, 0o600);
  return {
    clients: () => [...clients],
    broadcast(message) {
      for (const c of clients) if (c.ready) c.send(message);
    },
    close: () =>
      new Promise<void>((resolve) => {
        for (const s of sockets) s.end();
        server.close(() => resolve());
        setTimeout(() => {
          for (const s of sockets) s.destroy();
        }, 500).unref();
      }),
  };
}
