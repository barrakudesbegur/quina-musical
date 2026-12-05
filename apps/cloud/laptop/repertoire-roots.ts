// Which folders of a repertoire the media sync covers on a laptop (laptop/media-sync.ts), by sync root: what the
// relay serves for playback. Its locations come from relay/repertoire.ts, the one place that resolves a repertoire.
import path from 'node:path';
import { CACHE, MEDIA, OUT, ROOT, type Repertoire } from '../../show/relay/repertoire.ts';
import type { RootDir } from './media-sync.ts';

/** The repertoire's playback files on this laptop, by sync root (the relay serves them from these folders). */
export function repertoireRoots(repertoire: Repertoire): RootDir[] {
  const roots: RootDir[] = [
    // Not the Blend renders (made on demand), other repertoires' folders, what has its own root, the download tools
    // (tools/), or the relay's pairing token (a secret: each laptop makes its own).
    { root: 'cache', dir: repertoire.cacheDir, exclude: (rel) => /^(stretch|repertoires|hold|interval|voice|tools)\//.test(rel) || rel === 'relay-token' },
    // Not the Spotify features (they stay on the machine that fetched them), or the listening demo (not playback).
    { root: 'data', dir: repertoire.dataDir, exclude: (rel) => /^(repertoires|hold|interval|voice|listen-demo)\//.test(rel) || rel === 'spotify_features.json' },
    { root: 'covers', dir: repertoire.coversDir },
    { root: 'overrides', dir: repertoire.overridesDir },
    // Not hold.py's audition renders (each loop three times, to hear its seam): listening checks, not playback.
    { root: 'hold-cache', dir: path.join(CACHE, 'hold'), exclude: (rel) => rel.startsWith('audition/') },
    { root: 'hold-data', dir: path.join(OUT, 'hold') },
    // The Interval playlist, shared by every repertoire like the Hold music (the relay serves it from these folders).
    { root: 'interval-cache', dir: path.join(CACHE, 'interval') },
    { root: 'interval-data', dir: path.join(OUT, 'interval') },
    // «Anunci»'s chime, shared too: tools/prep/voices.py prepares it from the user's recording (data/media/voice/, never
    // synced) into these folders, which the relay serves. The folders keep the name of the voice cues they held until
    // 5 Dec 2026.
    { root: 'voice-cache', dir: path.join(CACHE, 'voice') },
    { root: 'voice-data', dir: path.join(OUT, 'voice') },
    { root: 'fx', dir: path.join(MEDIA, 'fx') },
    { root: 'stingers', dir: path.join(MEDIA, 'stingers') },
  ];
  // The printed cards and their types (card-types.json, beside cards.json as apps/cards writes it), nothing else
  // of that folder (the PDFs).
  if (repertoire.cardsJson) {
    const keep = new Set([path.basename(repertoire.cardsJson), 'card-types.json']);
    roots.push({ root: 'cards', dir: path.dirname(repertoire.cardsJson), exclude: (rel) => !keep.has(rel) });
  }
  return roots;
}

/**
 * The same folders under another one, each at its place relative to the data root (the repo, or QUINA_ROOT)
 * (`data/cache/…` → `<into>/data/cache/…`): `npm run media -- pull --into <dir>`, a pull into an empty folder that
 * shows the bucket alone rebuilds the repertoire.
 */
export function rootsUnder(roots: readonly RootDir[], into: string, root = ROOT): RootDir[] {
  return roots.map((r) => {
    const rel = path.relative(root, r.dir);
    if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`${r.dir} is outside the data root (${root}: the repo, or QUINA_ROOT), so it has no place under ${into}`);
    return { ...r, dir: path.join(into, rel) };
  });
}
