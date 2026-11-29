// The show process's IPC with the supervisor that forks it (apps/mac/supervisor, plan §1.4): newline-free JSON objects
// over Node's IPC channel. Down: what the app asks of the show; up: what the show says of itself. A message down with
// an `id` gets an `ack` with it. The screens' names, delays and «Identifica» go to the relay instead (`relay.screens`,
// `relay.identify`, M5), so setScreens and identify answer where to send them; calibrate is not done yet (M8).
import type { EngineHealth } from '@quina/protocol';
import type { OutputDevice } from '../engine/src/hosts/node/audio.ts';

/** Supervisor → show. */
export type ShowDown =
  | { type: 'setScreens'; id?: string; screens: unknown }
  | { type: 'identify'; id?: string; screenId: unknown; untilMs: unknown }
  | { type: 'calibrate'; id?: string; screenId: unknown }
  /** The output device: an id from `devices`, 'default' (the system's) or 'none'. */
  | { type: 'setOutput'; id?: string; sink: string }
  | { type: 'shutdown'; id?: string };

/** Show → supervisor. */
export type ShowUp =
  /** Listening: the port, the laptop's LAN addresses (best first; empty without --lan) and the relay token. */
  | { type: 'ready'; port: number; lan: string[]; token: string }
  /** `--fresh`'s new Game has its first journal entry: from now on a restart resumes it (omit --fresh). */
  | { type: 'gameStarted'; gameId: string }
  | { type: 'health'; health: EngineHealth }
  /** The output devices, on start and whenever the list changes, and what plays. */
  | { type: 'devices'; devices: OutputDevice[]; sink: string; lost: boolean }
  /** The output's level ten times a second (dBFS; −Infinity as null): the app's meter. */
  | { type: 'level'; peakDb: number | null; rmsDb: number | null }
  | { type: 'error'; message: string }
  | { type: 'ack'; id: string; ok: boolean; message?: string };

const DOWN_TYPES = new Set(['setScreens', 'identify', 'calibrate', 'setOutput', 'shutdown']);

/** A message from the supervisor, checked as far as its type and fields go; null otherwise. */
export function readDown(message: unknown): ShowDown | null {
  if (!message || typeof message !== 'object') return null;
  const m = message as Record<string, unknown>;
  if (typeof m.type !== 'string' || !DOWN_TYPES.has(m.type)) return null;
  if (m.id !== undefined && typeof m.id !== 'string') return null;
  if (m.type === 'setOutput' && typeof m.sink !== 'string') return null;
  return m as ShowDown;
}
