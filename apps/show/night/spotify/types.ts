import { spotifyMax, type SpotifyView } from '@quina/protocol';

export { spotifyMax, type SpotifyView, type SpotifyTrack as Song } from '@quina/protocol';
export type Phase = SpotifyView['phase'];
export const spotifyDefaults = { volume: 75, backgroundVolume: 100 } as const;
export type SpotifyLevel = keyof typeof spotifyMax;
