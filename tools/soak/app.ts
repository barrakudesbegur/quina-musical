// The Mac app of the run (its verify build): its supervisor's socket, the show process's socket (only listened to) and
// the test socket that sees inside its two WebKit windows.
import net from 'node:net';
import path from 'node:path';

type Line = Record<string, unknown> & { type?: string };

function lines(socket: net.Socket, on: (message: Line) => void): void {
  let buffer = '';
  socket.setEncoding('utf8');
  socket.on('data', (chunk: string) => {
    buffer += chunk;
    for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
      const line = buffer.slice(0, i);
      buffer = buffer.slice(i + 1);
      if (line.trim()) on(JSON.parse(line) as Line);
    }
  });
}

/** Unix sockets have short names only: every path here is opened from the home. */
const open = (home: string, name: string): net.Socket => {
  process.chdir(home);
  return net.connect(name);
};

/** One question to the app's test socket. */
export function askApp(home: string, question: Record<string, unknown>, timeoutMs = 10_000): Promise<Line> {
  return new Promise((resolve, reject) => {
    const socket = open(home, 'app-test.sock');
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`the app did not answer ${String(question.do)} in ${String(timeoutMs)} ms`));
    }, timeoutMs);
    socket.once('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    lines(socket, (answer) => {
      clearTimeout(timer);
      socket.end();
      resolve(answer);
    });
    socket.write(`${JSON.stringify(question)}\n`);
  });
}

/** An expression's value in one of the app's windows. */
export async function webEval<T>(home: string, id: string, js: string): Promise<T | null> {
  const answer = await askApp(home, { do: 'webEval', id, js });
  if (answer.ok !== true) throw new Error(`${id}: ${String(answer.error)}`);
  return typeof answer.json === 'string' ? (JSON.parse(answer.json) as T) : null;
}

/** Everything the show process says of itself, for as long as it lives; reconnects to its successor. */
export function listenShow(home: string, on: (message: Line) => void, onGone: () => void): () => void {
  let stopped = false;
  const connect = () => {
    if (stopped) return;
    const socket = open(home, 'show.sock');
    lines(socket, on);
    socket.on('error', () => {});
    socket.on('close', () => {
      if (stopped) return;
      onGone();
      setTimeout(connect, 1_000);
    });
  };
  connect();
  return () => {
    stopped = true;
  };
}

export const homeFile = (home: string, ...rest: string[]): string => path.join(home, ...rest);
