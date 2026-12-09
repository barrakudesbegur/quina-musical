// Folders of logos for the organizers' Drive (the user, 9 Dec: "prepare the logos so i can upload them to drive.
// original, transparent and sticker. also prepare me a folder with the logos that are only confirmed colaborators").
//
//   node tools/print/logos/drive.ts [--plan data/editions/2026.plan.json]
//
// Run after tools/print/logos/make.ts, whose businesses it takes: temp/drive-logos-<year>/ gets
// - tots/: every business on the logo sheets, the year's sponsors and the ones still waiting (<year>.json);
// - confirmats/: only the plan's sponsors;
// each with original/ (the file the business sent us, as it came, in its own format: <year>.json's `sent`, else the
// file our logo was made from), transparent/ and sticker/ (the logos tool's files, at
// full size), every file named by the business's id; a zip of each, and LLEGEIX-ME.txt. Rewritten on every run.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, extname, join, resolve } from 'node:path';
import { parseArgs, promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = resolve(import.meta.dirname, '..', '..', '..');

interface Catalog {
  sources: Record<string, string>;
}
interface Plan {
  sponsors: { id: string; name: string }[];
}
interface Extras {
  waiting?: { id: string; name: string }[];
  found?: Record<string, unknown>;
  originals?: Record<string, { file: string; readme: string }>;
  sent?: Record<string, string>;
}

const { values } = parseArgs({ options: { plan: { type: 'string', default: 'data/editions/2026.plan.json' } } });
const year = basename(values.plan).split('.')[0] ?? '';
const readJson = async <T>(path: string): Promise<T> => JSON.parse(await readFile(join(ROOT, path), 'utf8')) as T;
const catalog = await readJson<Catalog>('data/businesses.json');
const plan = await readJson<Plan>(values.plan);
const extras = await readJson<Extras>(`tools/print/logos/${year}.json`);
const OUT = join(ROOT, `temp/drive-logos-${year}`);
/** The logos tool's output for the plan, and make.ts's for the waiting ones. */
const PREPARED = [join(ROOT, `temp/logos-${year}`), join(ROOT, `temp/print-${year}/logos-extra`)];

/** A business's file in one of the tool's folders (original/ keeps the source's extension). */
async function find(folder: string, id: string): Promise<string> {
  for (const base of PREPARED) {
    const dir = join(base, folder);
    if (!existsSync(dir)) continue;
    const hit = (await readdir(dir)).find((f) => f.slice(0, f.length - extname(f).length) === id);
    if (hit !== undefined) return join(dir, hit);
  }
  throw new Error(`${id}: no ${folder}/ file: run npm run logos and tools/print/logos/make.ts first`);
}

const confirmed = plan.sponsors.map((s) => s.id);
const waiting = (extras.waiting ?? []).map((w) => w.id);
await rm(OUT, { recursive: true, force: true });
const counts: Record<string, number> = {};
for (const [folder, ids] of [['tots', [...confirmed, ...waiting]], ['confirmats', confirmed]] as const) {
  for (const kind of ['original', 'transparent', 'sticker']) {
    await mkdir(join(OUT, folder, kind), { recursive: true });
    for (const id of ids) {
      let from = await find(kind, id);
      // original/ is the file the business sent us this year, else the file our logo was made from.
      const own = extras.sent?.[id] ?? extras.originals?.[id]?.file;
      if (kind === 'original' && own !== undefined) {
        const [key, name] = [own.slice(0, own.indexOf(':')), own.slice(own.indexOf(':') + 1)];
        const dir = catalog.sources[key];
        if (dir === undefined) throw new Error(`${id}: no source ${key}`);
        from = join(ROOT, dir, name);
      }
      await copyFile(from, join(OUT, folder, kind, `${id}${extname(from).toLowerCase()}`));
    }
    counts[`${folder}/${kind}`] = ids.length;
  }
  await run('zip', ['-qrX', `${folder}.zip`, folder, '-x', '*.DS_Store'], { cwd: OUT });
}

const found = Object.keys(extras.found ?? {});
await writeFile(
  join(OUT, 'LLEGEIX-ME.txt'),
  `Logos dels col·laboradors de la Quina ${year}

- confirmats/: només els col·laboradors confirmats (${String(confirmed.length)}).
- tots/: els confirmats i els que encara no han contestat (${String(confirmed.length + waiting.length)}): ${waiting.join(', ')}.
- tots.zip i confirmats.zip: les mateixes carpetes, comprimides, per pujar-les d'un cop.

Cada carpeta té tres versions de cada logo, amb el nom del comerç:
- original/: el fitxer que ens va enviar cada comerç, tal com va arribar (si no n'ha enviat cap, el que hem fet servir).
- transparent/: només el logo, sense fons.
- sticker/: l'adhesiu blanc que surt a les pantalles.

El PDF dels logos (logos-colaboradors-A4.pdf) imprimeix cada logo tal com el va enviar el comerç: si té el fons blanc,
només se li treu aquest blanc; si té un fons de color o és una foto, surt sencer.
${found.length > 0 ? `\nEl logo de ${found.join(', ')} l'hem trobat a internet: encara no està confirmat.\n` : ''}${Object.values(extras.originals ?? {})
    .map((o) => `${o.readme}\n`)
    .join('')}`,
);
process.stdout.write(`${Object.entries(counts).map(([k, n]) => `${k}: ${String(n)}`).join('\n')}\n${OUT}\n`);
