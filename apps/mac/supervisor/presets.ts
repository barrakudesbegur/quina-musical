// Projector presets (D349): the repo's tracked data/projectors.json (inside the app, the ones it ships with) and this
// laptop's own data/projectors.json under the data root (QUINA_ROOT, the app's Application Support folder, D379),
// merged by id with the laptop's winning. «Afegeix un projector» writes the laptop's. Without QUINA_ROOT the data root
// is the repo, so both are the one tracked file, as before. The data root's file is kept as kept-file.ts keeps it (D631):
// a .bak before each save, an unreadable one moved aside and its .bak read instead, never an empty list saved over it.
import fs from 'node:fs';
import path from 'node:path';
import type { ProjectorPreset } from './world.ts';
import { readKept, writeKept } from './kept-file.ts';

export const presetsFile = (dir: string): string => path.join(dir, 'data', 'projectors.json');

/** A presets file's entries. The shipped one (inside the app) is only read; the data root's is `kept`. */
function readList(file: string, kept = false): ProjectorPreset[] {
  let list: unknown;
  if (kept) list = readKept(file, Array.isArray);
  else {
    try {
      list = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  return list.filter((p): p is ProjectorPreset =>
    Boolean(p) && typeof p.id === 'string' && typeof p.name === 'string' && Number.isInteger(p.lagMs) && typeof p.includes === 'string');
}

/** The presets the app offers: the repo's, then the data root's by id (a laptop's own replaces the repo's in its
 * place; its new ones come last). */
export function readPresets(repo: string, root: string): ProjectorPreset[] {
  const byId = new Map<string, ProjectorPreset>();
  const own = readList(presetsFile(root), true);
  for (const p of [...(path.resolve(repo) === path.resolve(root) ? [] : readList(presetsFile(repo))), ...own]) byId.set(p.id, p);
  return [...byId.values()];
}

/** A new preset at the end of the data root's file (a temp file, then a rename), as the repo keeps its JSON: two
 * spaces, a final newline. Only the laptop's own presets go there, so a later app's shipped ones still show. */
export function appendPreset(root: string, preset: ProjectorPreset): void {
  const file = presetsFile(root);
  const presets = [...readList(file, true), preset];
  writeKept(file, `${JSON.stringify(presets.map(({ id, name, lagMs, includes }) => ({ id, name, lagMs, includes })), null, 2)}\n`, Array.isArray);
}
