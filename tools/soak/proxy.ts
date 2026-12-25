// The laptop's way to the cloud, through this run: a pass-through on this Mac that can be cut (the hotspot loses its
// signal) or go silent (the line dies without a goodbye), without touching the Mac's own network.
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';

export class CloudProxy {
  private readonly target: URL;
  private readonly server: http.Server;
  private readonly sockets = new Set<net.Socket>();
  private mode: 'up' | 'cut' | 'silent' = 'up';
  port = 0;

  constructor(target: string) {
    this.target = new URL(target);
    this.server = http.createServer((req, res) => this.request(req, res));
    this.server.on('upgrade', (req, socket: net.Socket, head: Buffer) => this.upgrade(req, socket, head));
    this.server.on('connection', (socket) => {
      if (this.mode === 'cut') return void socket.destroy();
      this.track(socket);
    });
  }

  async start(port = 0): Promise<string> {
    await new Promise<void>((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(port, '127.0.0.1', resolve);
    });
    this.port = (this.server.address() as net.AddressInfo).port;
    return `http://127.0.0.1:${String(this.port)}`;
  }

  cut(): void {
    this.mode = 'cut';
    for (const socket of this.sockets) socket.destroy();
  }

  /** Nothing passes and nobody is told: as a phone's hotspot out of range. */
  silent(): void {
    this.mode = 'silent';
    for (const socket of this.sockets) {
      socket.unpipe();
      socket.pause();
    }
  }

  up(): void {
    // What was held silent stays silent, never closed: on a real line nobody says that an old connection died. The laptop
    // must find out by itself (a link that waited for a goodbye hung here for good: its handshake and ping timeouts).
    this.mode = 'up';
  }

  stop(): void {
    this.cut();
    this.server.close();
  }

  private track(socket: net.Socket): void {
    this.sockets.add(socket);
    socket.on('close', () => this.sockets.delete(socket));
    socket.on('error', () => socket.destroy());
    if (this.mode === 'silent') socket.pause();
  }

  private headers(req: http.IncomingMessage): http.OutgoingHttpHeaders {
    // The app knows only an Access service token: the run's key travels as its secret, and the test cloud wants its own header.
    const key = req.headers['cf-access-client-secret'];
    return { ...req.headers, ...(typeof key === 'string' ? { 'x-loadtest-key': key } : {}), host: this.target.host };
  }

  private request(req: http.IncomingMessage, res: http.ServerResponse): void {
    const secure = this.target.protocol === 'https:';
    const out = (secure ? https : http).request({ host: this.target.hostname, port: this.target.port || (secure ? 443 : 80), method: req.method, path: req.url, headers: this.headers(req) }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(res);
    });
    out.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(502).end()));
    req.pipe(out);
  }

  private upgrade(req: http.IncomingMessage, socket: net.Socket, head: Buffer): void {
    const secure = this.target.protocol === 'https:';
    const port = Number(this.target.port) || (secure ? 443 : 80);
    const lines = [`${String(req.method)} ${String(req.url)} HTTP/1.1`];
    for (const [name, value] of Object.entries(this.headers(req))) for (const v of Array.isArray(value) ? value : [value]) if (v !== undefined) lines.push(`${name}: ${String(v)}`);
    const open = () => {
      out.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (head.length > 0) out.write(head);
      if (this.mode === 'silent') return; // taken by the line, and never answered
      out.pipe(socket);
      socket.pipe(out);
    };
    const out: net.Socket = secure ? tls.connect({ host: this.target.hostname, port, servername: this.target.hostname, ALPNProtocols: ['http/1.1'] }, open) : net.connect({ host: this.target.hostname, port }, open);
    this.track(out);
    out.on('close', () => socket.destroy());
    socket.on('close', () => out.destroy());
  }
}
