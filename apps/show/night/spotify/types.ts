import { VOLUME_DEFAULTS, spotifyMax, type SpotifyView } from '@quina/protocol';

export { spotifyMax, type SpotifyView, type SpotifyTrack as Song } from '@quina/protocol';
export type Phase = SpotifyView['phase'];
export const spotifyDefaults = { volume: 75, backgroundVolume: VOLUME_DEFAULTS.songsParlem } as const;
export type SpotifyLevel = keyof typeof spotifyMax;
