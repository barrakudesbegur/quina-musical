// Projector presets (D349): the repo's tracked data/projectors.json (inside the app, the ones it ships with) and this
// laptop's own data/projectors.json under the data root (QUINA_ROOT, the app's Application Support folder, D379),
// merged by id with the laptop's winning. «Afegeix un projector» writes the laptop's. Without QUINA_ROOT the data root
// is the repo, so both are the one tracked file, as before.
import fs from 'node:fs';
import path from 'node:path';
import type { ProjectorPreset } from './world.ts';

export const presetsFile = (dir: string): string => path.join(dir, 'data', 'projectors.json');

function readList(file: string): ProjectorPreset[] {
  let list: unknown;
  try {
    list = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  return list.filter((p): p is ProjectorPreset =>
    Boolean(p) && typeof p.id === 'string' && typeof p.name === 'string' && Number.isInteger(p.lagMs) && typeof p.includes === 'string');
}

/** The presets the app offers: the repo's, then the data root's by id (a laptop's own replaces the repo's in its
 * place; its new ones come last). */
export function readPresets(repo: string, root: string): ProjectorPreset[] {
  const byId = new Map<string, ProjectorPreset>();
  for (const p of [...readList(presetsFile(repo)), ...readList(presetsFile(root))]) byId.set(p.id, p);
  return [...byId.values()];
}

/** A new preset at the end of the data root's file (a temp file, then a rename), as the repo keeps its JSON: two
 * spaces, a final newline. Only the laptop's own presets go there, so a later app's shipped ones still show. */
export function appendPreset(root: string, preset: ProjectorPreset): void {
  const file = presetsFile(root);
  const presets = [...readList(file), preset];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(presets.map(({ id, name, lagMs, includes }) => ({ id, name, lagMs, includes })), null, 2)}\n`);
  fs.renameSync(temp, file);
}
