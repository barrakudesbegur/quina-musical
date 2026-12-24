// Private presenter playback. The Mac owns account setup, device selection and Jam invitations.
// Reconstruct both directions explicitly, including nested tracks. Nothing here belongs in a show snapshot.
import { VOLUME_MAX } from './vocabulary.ts';

export const spotifyMax = { volume: 100, backgroundVolume: VOLUME_MAX.songsParlem } as const;
/** The `problem` while the Mac prepares a lost receiver again by itself: news, not a fault. Nobody has to do anything. */
export const SPOTIFY_RECOVERING = 'S’ha perdut el receptor de Spotify. Quina el tornarà a preparar tota sola.';
const phases = ['local', 'starting', 'live', 'paused', 'throw'] as const;
const actions = ['queue', 'play', 'local', 'pause', 'next', 'previous', 'volume', 'backgroundVolume', 'background'] as const;
export type SpotifyAction = typeof actions[number];
export interface SpotifyControl {
  id: string;
  cmd: SpotifyAction;
  revision: string;
  value?: number | boolean;
}
export interface SpotifyTrack { id: string; album: string; title: string; artist: string; cover: string | null }
export interface SpotifyView {
  connected: boolean;
  testing: boolean;
  eligible: boolean;
  revision: string;
  phase: typeof phases[number];
  ready: boolean;
  problem: string;
  queueProblem: string;
  track: SpotifyTrack | null;
  queue: SpotifyTrack[];
  context: string;
  changing: boolean;
  direction?: 'previous' | 'next';
  volume: number;
  backgroundVolume: number;
  background: boolean;
}

const object = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const text = (s: unknown) => typeof s === 'string' ? s.slice(0, 512) : '';
const level = (n: unknown, max: number): n is number => typeof n === 'number' && n >= 0 && n <= max;
export const spotifyId = (id: unknown): id is string => typeof id === 'string' && id.length > 0 && id.length <= 160;

export function readSpotifyControl(x: unknown): SpotifyControl | null {
  if (!object(x) || !spotifyId(x.id) || !spotifyId(x.revision)) return null;
  const cmd = actions.find(c => c === x.cmd);
  if (!cmd) return null;
  const base = { cmd, id: x.id, revision: x.revision };
  if (cmd === 'volume' || cmd === 'backgroundVolume')
    return level(x.value, spotifyMax[cmd]) ? { ...base, value: x.value } : null;
  if (cmd === 'background') return typeof x.value === 'boolean' ? { ...base, value: x.value } : null;
  return x.value === undefined ? base : null;
}

function track(x: unknown): SpotifyTrack | null {
  if (!object(x) || !text(x.id)) return null;
  const cover = text(x.cover);
  return { id: text(x.id), album: text(x.album), title: text(x.title), artist: text(x.artist),
    cover: cover.startsWith('https://i.scdn.co/') ? cover : null };
}

export function readSpotifyView(x: unknown): SpotifyView | null {
  if (!object(x) || !spotifyId(x.revision) || !Array.isArray(x.queue) ||
    !level(x.volume, spotifyMax.volume) || !level(x.backgroundVolume, spotifyMax.backgroundVolume)) return null;
  const phase = phases.find(p => p === x.phase);
  if (!phase || typeof x.connected !== 'boolean' || typeof x.ready !== 'boolean' || typeof x.eligible !== 'boolean' ||
      typeof x.testing !== 'boolean' || typeof x.changing !== 'boolean' || typeof x.background !== 'boolean') return null;
  const shared = x.connected && x.ready && !x.testing && (phase === 'live' || phase === 'paused');
  return {
    phase, revision: x.revision, connected: x.connected, testing: x.testing, eligible: x.eligible, ready: x.ready,
    ...(x.changing && (x.direction === 'previous' || x.direction === 'next') ? { direction: x.direction } : {}),
    changing: x.changing, volume: x.volume, backgroundVolume: x.backgroundVolume, background: x.background,
    problem: text(x.problem), queueProblem: shared ? text(x.queueProblem) : '',
    context: shared ? text(x.context) : '', track: shared ? track(x.track) : null,
    queue: shared ? x.queue.slice(0, 50).map(track).filter(t => t !== null) : [],
  };
}
