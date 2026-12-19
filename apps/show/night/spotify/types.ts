import { VOLUME_DEFAULTS, VOLUME_MAX } from '@quina/protocol';

export type Song = { id: string; album: string; title: string; artist: string; cover: string | null };
export type Phase = 'local' | 'starting' | 'live' | 'paused' | 'throw';
export const spotifyDefaults = { volume: 75, backgroundVolume: VOLUME_DEFAULTS.songsParlem } as const;
export const spotifyMax = { volume: 100, backgroundVolume: VOLUME_MAX.songsParlem } as const;
export type SpotifyLevel = keyof typeof spotifyDefaults;
export interface SpotifyView {
  connected: boolean;
  testing: boolean;
  eligible: boolean;
  revision: string;
  phase: Phase;
  ready: boolean;
  problem: string;
  queueProblem: string;
  track: Song | null;
  queue: Song[];
  context: string;
  changing: boolean;
  jam: string;
  volume: number;
  backgroundVolume: number;
  background: boolean;
}
