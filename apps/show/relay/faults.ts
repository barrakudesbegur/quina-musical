// A message the relay can't handle is dropped, never the end of the relay: it runs in the show's own process
// (night/main.ts: the relay and the engine in one), so an exception out of a socket's message would stop the music.
// The hub's handlers (server.ts: every socket role's messages and closes, the projector's redaction) catch what they
// throw and report it here: once per kind (where, the socket's role, the message's type), with the error's name and
// where it was thrown, never its message or the payload (a state carries the next song, possible winners, the
// resume token).

/** What a dropped message was: where in the hub, from which role, of which type (as the message said). */
export interface Fault {
  where: 'message' | 'close' | 'projector';
  role: string;
  type: unknown;
}

/** The message's own `type`, as a label: a string clipped, anything else by its JavaScript type. */
function typeLabel(type: unknown): string {
  return typeof type === 'string' ? JSON.stringify(type.slice(0, 40)) : `(${type === null ? 'null' : typeof type})`;
}

/** The first stack frame's folder, file and line, e.g. `protocol/projector.ts:67`, or null. */
function thrownAt(error: unknown): string | null {
  const frame = (error instanceof Error ? error.stack : undefined)?.split('\n').find((line) => line.trimStart().startsWith('at '));
  return frame?.match(/([^\s()/]+\/[^\s()/]+:\d+):\d+/)?.[1] ?? null;
}

/** Reports each kind of fault once (a relay's whole life), through `log`. */
export class Faults {
  private readonly seen = new Set<string>();
  private readonly log: (line: string) => void;

  constructor(log: (line: string) => void = (line) => console.error(line)) {
    this.log = log;
  }

  /** A handler threw: the message is dropped; the first of its kind is logged. */
  report(fault: Fault, error: unknown): void {
    const kind = `${fault.where} ${fault.role} ${typeLabel(fault.type)}`;
    if (this.seen.has(kind)) return;
    this.seen.add(kind);
    const name = error instanceof Error ? error.name : typeof error;
    const at = thrownAt(error);
    const doing = fault.where === 'projector' ? `redacting a ${typeLabel(fault.type)} from the ${fault.role} socket for a projector` : fault.where === 'close' ? `closing a ${fault.role} socket` : `a ${typeLabel(fault.type)} from a ${fault.role} socket`;
    this.log(`relay: dropped ${doing}: ${name}${at ? ` at ${at}` : ''} (logged once; the relay carries on)`);
  }
}
