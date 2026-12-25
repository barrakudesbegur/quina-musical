// Where the player's covers come from (packages/ui/components/cover.ts CoverSource): the cloud's page carries the
// covers' index (each cover under a name with its content's hash, packages/ui/data/cover-index.ts) and serves a JPEG XL
// of each; the laptop's relay serves the plain JPEGs and no index. Read from the page once.
import { isLocalHost } from '../../../packages/ui/client/endpoints.ts';
import type { CoverSource } from '../../../packages/ui/data/cover-source.ts';
import { COVER_INDEX_ID, readCoverIndex } from '../../../packages/ui/data/cover-index.ts';
import { PLAYER_CONFIG } from '../config.ts';

let source: CoverSource | null = null;

/** This page's covers. */
export function playerCovers(): CoverSource {
  source ??= {
    base: PLAYER_CONFIG.coverBase,
    jxl: PLAYER_CONFIG.coverJxl && !isLocalHost(location.hostname),
    keyed: readCoverIndex(document.getElementById(COVER_INDEX_ID)?.textContent),
    typedSets: CSS.supports('background-image', 'image-set(url("a.jxl") type("image/jxl"))'),
  };
  return source;
}
