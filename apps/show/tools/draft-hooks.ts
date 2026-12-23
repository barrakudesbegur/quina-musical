// Put drafted hooks (tools/listen/refine.ts) into the songs' files, in the slots nobody has filled. They stay drafts until
// the user accepts them in the hook editor; what the user already chose is never touched.
//
//   node apps/show/tools/draft-hooks.ts DRAFT.json [DRAFT.json …] [--reserves] [--write]
//   --reserves: more reserve hooks after the ones each song has (tools/listen/hooks.ts --feel)
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { checkOverride, isAutoHooksMeta, withoutEmpty } from '../engine/src/hooks/override.ts';
import { nearest, onBars, readHooks, withDrafts, type DraftedHook, type SlotId } from '../engine/src/hooks/slots.ts';
import type { AuditionAnalysis } from '../engine/src/hooks/song-data.ts';
import { loadRepertoire } from '../relay/repertoire.ts';
import type { RefinedHook } from '../../../tools/listen/refine.ts';

interface Draft { song: number; hooks: (RefinedHook & { slot?: SlotId; leadIn2025?: number; was?: string })[] }

const SLOTS: readonly SlotId[] = ['best', 'alternate-1', 'alternate-2', 'reserve-1'];
/** A song lands with at least this much left to play (plan/hooks.ts pickHook), and two hooks are different moments. */
const TAIL_SEC = 14;
const APART_SEC = 6;
/** This far from its bar line, a hook heard on a beat inside the bar says the bars are wrong, if the song's others agree. */
const OFF_BEATS = 1.5;

/**
 * The beats a song's hooks start on. The bars are nearly always right, so a hook heard close to a bar line is on it; but
 * when the song's hooks agree that they start two beats inside the bar, it's the bars that are shifted.
 */
export function onTheBeat(a: AuditionAnalysis, heard: readonly number[]): number[] {
  const beat = a.tempo.barSecMedian / a.tempo.beatsPerBar;
  const bar = (sec: number) => a.downbeats[nearest(a.downbeats, sec)];
  const inside = heard.filter((sec) => Math.abs(sec - bar(sec)) / beat >= OFF_BEATS).length;
  const shifted = inside >= 2 && inside > heard.length / 2;
  return heard.map((sec) => (shifted ? a.beats[nearest(a.beats, sec)] : bar(sec)));
}

const { values, positionals: files } = parseArgs({ allowPositionals: true, options: { write: { type: 'boolean', default: false }, reserves: { type: 'boolean', default: false } } });
const repertoire = loadRepertoire(process.env.QUINA_REPERTOIRE ?? '2026');
const read = (file: string): unknown => JSON.parse(fs.readFileSync(file, 'utf8'));
let songs = 0;
let hooks = 0;
let shiftedBars = 0;
for (const { song, hooks: drafted } of files.flatMap((f) => read(f) as Draft[])) {
  const analysis = read(path.join(repertoire.dataDir, 'analysis', `${song}.json`)) as AuditionAnalysis;
  const file = path.join(repertoire.overridesDir, `${song}.json`);
  const override = checkOverride(fs.existsSync(file) ? read(file) : {});
  const meta = read(path.join(repertoire.dataDir, 'hooks', `${song}.json`));
  const now = { analysis: onBars(analysis, override), override, candidates: isAutoHooksMeta(meta) ? meta.candidates : [] };
  const heard = drafted.map((h) => h.beatSec ?? h.sec);
  const beats = onTheBeat(now.analysis, heard);
  if (beats.some((b) => !now.analysis.downbeats.includes(b))) shiftedBars++;
  const chosen: DraftedHook[] = [];
  const has = readHooks(song, override);
  const free = Array.from({ length: 9 }, (_, n): SlotId => `reserve-${n + 1}`).filter((s) => !has.has(s));
  for (const [i, h] of drafted.entries()) {
    const sec = beats[i];
    const slot = values.reserves ? free[chosen.length] : h.slot ?? SLOTS[chosen.length];
    if (!slot || sec > analysis.source.durationSec - TAIL_SEC || [...chosen, ...(values.reserves ? has.values() : [])].some((c) => Math.abs(c.sec - sec) < APART_SEC)) continue;
    // Last year's fade started where it started: the lead-in keeps that moment, whatever beat the hook lands on now.
    const leadInSec = h.leadIn2025 == null ? null : Math.round(Math.max(0, h.leadIn2025 + (sec - h.sec)) * 100) / 100;
    chosen.push({ slot, sec, leadInSec, what: h.was ? `Yours in 2025 (${h.was})` : h.what.slice(0, 80) });
  }
  if (!values.reserves && !chosen.some((c) => c.slot === 'best')) {
    console.log(`${song} ${analysis.title}: no best hook drafted, left as it is`);
    continue;
  }
  const next = withoutEmpty(withDrafts(now, chosen));
  const kept = [...readHooks(song, next).values()].filter((h) => !h.provisional).length;
  if (kept) console.log(`${song} ${analysis.title}: ${kept} of the user's own kept`);
  if (values.write) {
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(next, null, 2) + '\n');
    fs.renameSync(`${file}.tmp`, file);
  }
  songs++;
  hooks += chosen.length;
}
console.log(`${songs} songs, ${hooks} drafts, ${shiftedBars} songs whose bars look shifted${values.write ? ', written' : ' (nothing written: --write)'}`);
