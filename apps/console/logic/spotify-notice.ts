// The console's word about a lost Spotify receiver. The Mac prepares it again by itself, so it's one calm toast for each
// loss, however many attempts and scenes that takes, and only where Spotify could play. Pure.
import { SPOTIFY_RECOVERING, type SpotifyView } from '@quina/protocol';

export class RecoveryNotice {
  private told = false;

  /** Whether to show it now. */
  due(view: Pick<SpotifyView, 'ready' | 'eligible' | 'problem'> | null): boolean {
    if (view?.ready) this.told = false;
    if (this.told || !view?.eligible || view.problem !== SPOTIFY_RECOVERING) return false;
    this.told = true;
    return true;
  }
}
