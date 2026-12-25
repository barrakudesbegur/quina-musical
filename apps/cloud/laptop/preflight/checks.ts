// The preflight's checks: pure functions from facts (gathered by gather.ts) to a verdict, so each rule is tested
// on its own. FAIL is anything that would hurt the show; WARN is worth a look. Details are plain language for
// whoever sets the laptop up: words.ts's, English for the command line by default, Catalan for the Mac app (`w`).
import {
  DEFAULT_CARD_TYPE, DEFAULT_SIDE, cardTypeSides, checkGamePlan, defaultCardType, introMusicOf, isCardTypeId, isPoolId, roundCardPrice, sideWarnings,
  type CardTypePrice, type CardTypeSides, type IntroMoment, type RemoteStatus, type ShowState,
} from '@quina/protocol';
import path from 'node:path';
import { readPrintedCardTypes, UNKNOWN_CARD_TYPE_COLOR } from '../../../../packages/ui/data/card-types.ts';
import { AUTOPLAY_FLAG, SHOW_CHROME_FLAGS, isChromeMain, isTemporary, temporaryDirs, userDataDir } from '../chrome-profiles.ts';
import { planMediaGaps } from '../plan-media.ts';
import { EN, type Words } from './words.ts';

export type Status = 'pass' | 'warn' | 'fail';

export interface Check {
  group: 'Repertoire' | 'Laptop' | 'Network' | 'Cloud';
  name: string;
  status: Status;
  detail: string;
}

const check = (group: Check['group'], name: string, status: Status, detail: string): Check => ({ group, name, status, detail });

// ---- the repertoire -------------------------------------------------------------------------------------
/** A printed card as cards.json has it (D178): its sides, or, from before sides, its side 1's `lines`. */
export interface CardLike {
  id: number;
  type: string;
  sides?: { side: number; lines: { id: number }[][] }[];
  lines?: { id: number }[][];
}

/** card-types.json's types, as far as the cards go: their ids and printed sides. Null when it's missing or malformed. */
export function printedCardTypes(json: unknown): CardTypeSides[] | null {
  if (!Array.isArray(json) || json.length === 0) return null;
  const types = json.map((t: unknown) => (t && typeof t === 'object' ? (t as { type?: unknown; sides?: unknown }) : {}));
  if (!types.every((t) => isCardTypeId(t.type))) return null;
  return types.map((t) => ({ type: t.type as string, ...(Array.isArray(t.sides) ? { sides: t.sides as CardTypeSides['sides'] } : {}) }));
}

/**
 * card-types.json as the screens read it (D266): packages/ui's readPrintedCardTypes, the very reader the phones, the
 * projector and the console use. It reads a file whose types lack `shortName`, or whose sides lack `checkLabel`, as
 * no card types at all, and then every screen names the cards by stand-ins ("Cartró normal", a side by the type
 * alone) in a neutral grey instead of their pastels: FAIL. Null when there's no card-types.json (the cards check
 * warns about that).
 */
export function cardTypesCheck(json: unknown, w: Words = EN): Check | null {
  if (json === null || json === undefined) return null;
  const read = readPrintedCardTypes(json);
  if (!read) {
    const why = cardTypesMissing(json, w);
    return check('Repertoire', 'Card types', 'fail', w.cardTypesFail(why.length ? w.list(why, 4) : null, w.cardTypesFallback(UNKNOWN_CARD_TYPE_COLOR)));
  }
  return check('Repertoire', 'Card types', 'pass', w.cardTypesPass(read.map((t) => ({ shortName: t.shortName, labels: t.sides.map((s) => s.checkLabel) }))));
}

/** Which type or side lacks a field the screens' reader requires (D266): a type's `shortName`, a side's `checkLabel`.
 * Only to say why readPrintedCardTypes read nothing; it decides. */
function cardTypesMissing(json: unknown, w: Words): string[] {
  if (!Array.isArray(json)) return [];
  const text = (v: unknown) => typeof v === 'string' && v.trim() !== '';
  return json.flatMap((raw: unknown, i) => {
    const t = (raw && typeof raw === 'object' ? raw : {}) as { type?: unknown; shortName?: unknown; sides?: unknown };
    const where = w.cardTypeWhere(typeof t.type === 'string' ? t.type : null, i + 1);
    const sides = Array.isArray(t.sides) ? (t.sides as unknown[]) : [];
    return [
      ...(text(t.shortName) ? [] : [w.noShortName(where)]),
      ...sides.flatMap((s, j) => {
        const side = (s && typeof s === 'object' ? s : {}) as { side?: unknown; checkLabel?: unknown };
        return text(side.checkLabel) ? [] : [w.noCheckLabel(where, typeof side.side === 'number' ? String(side.side) : `#${j + 1}`)];
      }),
    ];
  });
}

/** How many printed cards there are of each type. */
export function printedByType(cards: unknown): Map<string, number> | null {
  if (!Array.isArray(cards)) return null;
  const counts = new Map<string, number>();
  for (const card of cards as Partial<CardLike>[]) if (typeof card?.type === 'string') counts.set(card.type, (counts.get(card.type) ?? 0) + 1);
  return counts;
}

/**
 * Each of the repertoire's songs and its pools (songs.json's per-song `pools`, D268: one repertoire holds every song
 * once, and a song can be in more than one pool), with what's wrong in them. Only `pools` counts: the older per-song
 * `pool` is ignored. A song whose `pools` is missing, empty, repeats a pool or holds a non-pool id is a problem, and
 * stays in the map with no pools (it's in the repertoire, but no round can shuffle it).
 */
export function songPools(songs: unknown, w: Words = EN): { pools: Map<number, readonly string[]>; problems: string[] } {
  const pools = new Map<number, readonly string[]>();
  const problems: string[] = [];
  if (!Array.isArray(songs)) return { pools, problems };
  for (const song of songs as { id?: unknown; pools?: unknown }[]) {
    if (!Number.isInteger(song?.id)) continue;
    const id = song.id as number;
    const list = song.pools;
    if (Array.isArray(list) && list.length > 0 && list.every(isPoolId) && new Set(list).size === list.length) pools.set(id, list);
    else {
      pools.set(id, []);
      problems.push(list === undefined ? w.songNoPools(id) : w.songBadPools(id, JSON.stringify(list)));
    }
  }
  return { pools, problems };
}

/** How many of the repertoire's songs each pool has: a song in two pools counts in both (D268). */
export function poolSongCounts(songs: unknown): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const list of songPools(songs).pools.values()) for (const pool of list) counts[pool] = (counts[pool] ?? 0) + 1;
  return counts;
}

/** How many of the repertoire's songs are in more than one pool (D268). */
export const sharedSongCount = (songs: unknown): number => [...songPools(songs).pools.values()].filter((list) => list.length > 1).length;

/**
 * The printed cards against the repertoire (D178): every card has each side its type prints (card-types.json's
 * `sides`) and no other, each side 3 lines of 4, ids unique; every song on a side is in the repertoire, in that side's
 * pool (a round of that side shuffles only that pool; a song in two pools fits a side of either, D268) and PLAYABLE (analysed, with a valid hook), or that card could
 * never be completed. Every card's type must be one of card-types.json's (`types`), or no round could ever play it.
 * Without that file, the default types stand in, sides and pools go unchecked, and it warns, since screens can't name
 * the types. A side whose pool has no songs here was drawn from the whole repertoire (apps/cards does that for test
 * cards): it warns.
 */
export function cardsCheck(cards: unknown, types: readonly CardTypeSides[] | null, pools: ReadonlyMap<number, readonly string[]>, playableIds: ReadonlySet<number>, w: Words = EN): Check {
  if (!Array.isArray(cards) || cards.length === 0) return check('Repertoire', 'Cards', 'fail', w.cardsNone);
  const known = types ?? [...new Set(Object.values(DEFAULT_CARD_TYPE))].map((type) => ({ type }));
  const poolsHere = new Set([...pools.values()].flat());
  const problems: string[] = [];
  const seen = new Set<number>();
  const unplayable = new Set<number>();
  const unpooled = new Set<string>();
  for (const raw of cards as CardLike[]) {
    if (!raw || !Number.isInteger(raw.id)) {
      problems.push(w.cardNoId);
      continue;
    }
    if (seen.has(raw.id)) problems.push(w.cardTwice(raw.id));
    seen.add(raw.id);
    const type = known.find((t) => t.type === raw.type);
    if (!type) problems.push(w.cardBadType(raw.id, JSON.stringify(raw.type), known.map((t) => t.type).join(', ')));
    const printed = raw.sides?.length ? raw.sides : raw.lines ? [{ side: DEFAULT_SIDE, lines: raw.lines }] : null;
    if (!printed) {
      problems.push(w.cardNoSides(raw.id));
      continue;
    }
    // Sides and pools only against a card-types.json: without one there's nothing to say what a type prints.
    const expected = types && type ? cardTypeSides(type) : null;
    for (const want of expected ?? []) if (!printed.some((s) => s.side === want.side)) problems.push(w.cardMissingSide(raw.id, want.side));
    for (const face of printed) {
      const want = expected?.find((e) => e.side === face.side);
      if (expected && !want) {
        problems.push(w.cardExtraSide(raw.id, face.side));
        continue;
      }
      if (!Array.isArray(face.lines) || face.lines.length !== 3 || face.lines.some((l) => !Array.isArray(l) || l.length !== 4)) {
        problems.push(w.cardBadShape(raw.id, face.side));
        continue;
      }
      for (const song of face.lines.flat()) {
        const songPoolList = pools.get(song?.id);
        if (songPoolList === undefined) problems.push(w.cardUnknownSong(raw.id, String(song?.id)));
        else {
          if (want && !songPoolList.includes(want.pool)) {
            if (poolsHere.has(want.pool)) problems.push(w.cardWrongPool(raw.id, face.side, song.id, songPoolList, want.pool));
            else unpooled.add(want.pool);
          }
          if (!playableIds.has(song.id)) unplayable.add(song.id);
        }
      }
    }
  }
  if (unplayable.size > 0) problems.push(w.cardsUnplayable([...unplayable].sort((a, b) => a - b)));
  if (problems.length > 0) return check('Repertoire', 'Cards', 'fail', w.list(problems, 4));
  const byType = [...(printedByType(cards) ?? [])].map(([t, n]) => w.cardsByType(n, t)).join(', ');
  const detail = w.cardsCount(cards.length, byType);
  if (!types) return check('Repertoire', 'Cards', 'warn', w.cardsNoTypes(detail));
  if (unpooled.size > 0) return check('Repertoire', 'Cards', 'warn', w.cardsUnpooled(detail, [...unpooled].sort()));
  return check('Repertoire', 'Cards', 'pass', w.cardsPass(detail));
}

/** The songs: how many the repertoire has, and how many are ready to play. */
export function songsCheck(songIds: ReadonlySet<number>, playableIds: ReadonlySet<number>, missingAudio: readonly number[], poolProblems: readonly string[], w: Words = EN): Check {
  if (playableIds.size === 0) return check('Repertoire', 'Songs', 'fail', w.songsNonePlayable);
  if (poolProblems.length > 0) return check('Repertoire', 'Songs', 'fail', w.songsPoolProblems(poolProblems));
  if (missingAudio.length > 0) return check('Repertoire', 'Songs', 'fail', w.songsMissingAudio(missingAudio));
  const notReady = [...songIds].filter((id) => !playableIds.has(id));
  if (notReady.length > 0) return check('Repertoire', 'Songs', 'warn', w.songsNotReady(playableIds.size, songIds.size, notReady));
  return check('Repertoire', 'Songs', 'pass', w.songsPass(playableIds.size));
}

/** Every fanfare and effect the console can play, and the Hold music, on disk. */
export function soundsCheck(missingSounds: readonly string[], holdCount: number, missingHold: readonly string[], w: Words = EN): Check[] {
  return [
    missingSounds.length > 0
      ? check('Repertoire', 'Fanfares and effects', 'fail', w.soundsMissing(missingSounds))
      : check('Repertoire', 'Fanfares and effects', 'pass', w.soundsPass),
    holdCount === 0 || missingHold.length > 0
      ? check('Repertoire', 'Hold music', 'fail', holdCount === 0 ? w.holdNone : w.holdMissing(missingHold))
      : check('Repertoire', 'Hold music', 'pass', w.holdPass(holdCount)),
  ];
}

/**
 * The intros' own tracks (data/repertoires/<edition>/intro-music.json, in the prepared index as `introMusic`): one that names
 * a track this laptop doesn't have warns, and says which, since that intro plays another. An index that names none (this
 * laptop's files are from before the intros had their own) warns too. Null without an index.
 */
export function introMusicCheck(index: unknown, hasFile: (name: string) => boolean, w: Words = EN): Check | null {
  if (!index) return null;
  const music = introMusicOf(index);
  const named: [IntroMoment, string][] = [...(music.welcome ? [['welcome', music.welcome] as [IntroMoment, string]] : []), ...Object.entries(music.rounds).map(([round, name]): [IntroMoment, string] => [Number(round), name])];
  if (!named.length) return check('Repertoire', 'Intro music', 'warn', w.introMusicNone);
  const missing = named.filter(([, name]) => !hasFile(name));
  if (missing.length) return check('Repertoire', 'Intro music', 'warn', w.introMusicMissing(missing));
  return check('Repertoire', 'Intro music', 'pass', w.introMusicPass(named.length));
}

/**
 * The music sets (D366, D367): Pausa's playlist («pause», in data/out/interval/pausa) and the Break's, the doors' and
 * the end's («break», data/out/interval/breaks), each track with its decoded audio (data/cache/interval/<set>/). A set
 * missing or a track without its audio fails: Pausa or the Break would play nothing. `index`: the set's index.json
 * (null: none); `hasFile(slug)`: whether that track's audio exists.
 */
export function musicSetCheck(set: 'pausa' | 'breaks', index: unknown, hasFile: (slug: string) => boolean, w: Words = EN): Check {
  const name = set === 'pausa' ? 'Pause music' : 'Break music';
  const tracks = index && typeof index === 'object' && Array.isArray((index as { tracks?: unknown }).tracks) ? ((index as { tracks: unknown[] }).tracks as { slug?: unknown }[]) : null;
  const slugs = (tracks ?? []).flatMap((t) => (typeof t?.slug === 'string' ? [t.slug] : []));
  if (!slugs.length) return check('Repertoire', name, 'fail', w.musicSetNone(set));
  const missing = slugs.filter((slug) => !hasFile(slug));
  if (missing.length) return check('Repertoire', name, 'fail', w.musicSetMissing(missing.length, missing));
  return check('Repertoire', name, 'pass', w.musicSetPass(slugs.length));
}

/**
 * The Game plan's images (sponsor logos, prize pictures: Admin's uploads at /media/) in the link folder's copy, which
 * the relay serves to the projector: with no internet, one missing is a sponsor or a prize without its picture, so a
 * missing PNG or JPEG fails. The screens ask for each one's JPEG XL first and get the PNG when it isn't here (the same
 * picture), so a JPEG XL neither here nor known to be absent from the cloud (plan-media.ts) only warns. `paths`: the
 * plan's /media/ paths (planMediaPaths; null: no plan, which the Game plan check and the app's setup say); `has(name)`:
 * whether media/<name> is here.
 */
export function planImagesCheck(paths: readonly string[] | null, has: (name: string) => boolean, w: Words = EN): Check | null {
  if (!paths) return null;
  if (!paths.length) return check('Repertoire', 'Plan images', 'pass', w.planImagesNone);
  const { missing, jxl } = planMediaGaps(paths, has);
  if (missing.length) return check('Repertoire', 'Plan images', 'fail', w.planImagesMissing(missing.length, paths.length, missing));
  if (jxl.length) return check('Repertoire', 'Plan images', 'warn', w.planImagesJxl(jxl.length, paths.length));
  return check('Repertoire', 'Plan images', 'pass', w.planImagesPass(paths.length));
}

/** What the media files are compared with: the cloud's manifest, or this laptop's copy of it (its last push or pull). */
export interface MediaReference {
  files: Record<string, { size: number; sha256: string }>;
  /** "the cloud's manifest", or "this laptop's copy". */
  source: string;
  /** When this laptop's copy was written (the file's mtime); absent for the cloud's manifest. */
  savedAtMs?: number;
}

/** A copy's date and time, 24-hour in the show's time zone, as the preflight's other times: "27 Nov, 23:42". */
const copyTime = (ms: number): string =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Europe/Madrid' }).format(ms);

/**
 * The files against the reference manifest: present and same SHA-256. `cloudProblem` is why the cloud's manifest
 * couldn't be used ("HTTP 503", "no answer: fetch failed"), null when it was or when no cloud is configured. Against
 * this laptop's copy after a failed fetch, differences are a WARN, not a FAIL: a stale copy (from before the last push
 * elsewhere) can't prove media is missing. With no cloud configured the copy is all there is, so they still fail.
 */
export function mediaCheck(reference: MediaReference | null, local: ReadonlyMap<string, { size: number; sha256: string }>, rehashed: boolean, cloudProblem: string | null = null, w: Words = EN): Check {
  const unreached = cloudProblem ? w.mediaUnreached(cloudProblem) : '';
  if (!reference) {
    return check('Repertoire', 'Media files', 'warn', cloudProblem ? w.mediaNoReferenceOffline(unreached, local.size) : w.mediaNoReference(local.size));
  }
  const source = reference.savedAtMs === undefined ? reference.source : w.mediaSourceFrom(reference.source, copyTime(reference.savedAtMs));
  const against = cloudProblem ? w.mediaComparedWith(unreached, source) : w.mediaAgainst(source);
  const missing: string[] = [];
  const changed: string[] = [];
  for (const [path, file] of Object.entries(reference.files)) {
    const here = local.get(path);
    if (!here) missing.push(path);
    else if (here.sha256 !== file.sha256 || here.size !== file.size) changed.push(path);
  }
  const how = rehashed ? w.mediaRehashed : w.mediaFast;
  if (missing.length > 0 || changed.length > 0) {
    const shown = w.mediaShown([...missing.map((p) => w.mediaMissingFile(p)), ...changed.map((p) => w.mediaDifferentFile(p))]);
    if (cloudProblem) return check('Repertoire', 'Media files', 'warn', w.mediaStaleCopy(against, shown));
    return check('Repertoire', 'Media files', 'fail', w.mediaFail(shown, against));
  }
  const count = Object.keys(reference.files).length;
  return check('Repertoire', 'Media files', 'pass', cloudProblem ? w.mediaPassOffline(against, count, how) : w.mediaPass(count, source, how));
}

// ---- the laptop -------------------------------------------------------------------------------------------
interface AudioDevice {
  _name?: string;
  coreaudio_default_audio_output_device?: string;
  coreaudio_device_transport?: string;
  coreaudio_output_source?: string;
}

/** The default audio output, from `system_profiler SPAudioDataType -json`. Wireless outputs add seconds of delay. */
export function audioOutputCheck(profile: unknown, w: Words = EN): Check {
  const devices = ((profile as { SPAudioDataType?: { _items?: AudioDevice[] }[] })?.SPAudioDataType ?? []).flatMap((item) => item._items ?? []);
  const output = devices.find((d) => d.coreaudio_default_audio_output_device === 'spaudio_yes');
  if (!output) return check('Laptop', 'Audio output', 'fail', w.audioNoDefault);
  const transport = (output.coreaudio_device_transport ?? '').replace('coreaudio_device_type_', '');
  const name = `${output._name ?? '?'}${output.coreaudio_output_source && output.coreaudio_output_source !== output._name ? ` (${output.coreaudio_output_source})` : ''}`;
  return outputVerdict(name, transport, w);
}

/** The output's verdict by its CoreAudio transport: wireless fails, virtual and the laptop's own speakers warn. */
function outputVerdict(name: string, transport: string, w: Words): Check {
  if (transport === 'bluetooth' || transport === 'airplay') return check('Laptop', 'Audio output', 'fail', w.audioWireless(name, transport));
  if (transport === 'virtual' || transport === 'aggregate') return check('Laptop', 'Audio output', 'warn', w.audioVirtual(name));
  if (transport === 'builtin' && /speaker|altaveu/i.test(name)) return check('Laptop', 'Audio output', 'warn', w.audioSpeakers(name));
  // The engine plays the whole show 6 dB lower inside (D157), so the sound check sets the PA higher than last year's.
  return check('Laptop', 'Audio output', 'pass', w.audioPass(name, transport || 'unknown'));
}

/**
 * The output the show process plays on (the Mac app, D348): the engine's own sink, with the device's kind from
 * CoreAudio (the app's). `output`: null while the show plays on no device by choice (test mode); `lost` while the
 * chosen device is missing (E7, the show silent until it's back).
 */
export function engineOutputCheck(output: { name: string; transport: string; lost: boolean } | null, w: Words = EN): Check {
  if (!output) return check('Laptop', 'Audio output', 'warn', w.audioNone);
  if (output.lost) return check('Laptop', 'Audio output', 'fail', w.audioLost(output.name));
  return outputVerdict(output.name, output.transport, w);
}

/** Sleep, from `pmset -g` and `pmset -g assertions`: the laptop and its display must never sleep during the show. */
export function sleepChecks(pmset: string, assertions: string, w: Words = EN): Check[] {
  const setting = (key: string): { minutes: number; prevented: boolean } | null => {
    const match = new RegExp(`^\\s*${key}\\s+(\\d+)(.*)$`, 'm').exec(pmset);
    return match ? { minutes: Number(match[1]), prevented: /prevented/.test(match[2] ?? '') } : null;
  };
  const asserted = (name: string) => new RegExp(`^\\s*${name}\\s+1\\s*$`, 'm').test(assertions);
  const verdict = (label: string, key: string, assertion: string, fix: string): Check => {
    const s = setting(key);
    if (s && s.minutes === 0) return check('Laptop', label, 'pass', w.sleepNever);
    if (s?.prevented || asserted(assertion)) return check('Laptop', label, 'pass', w.sleepPrevented(String(s?.minutes ?? '?')));
    return check('Laptop', label, 'fail', w.sleepAfter(String(s?.minutes ?? '?'), fix));
  };
  return [
    verdict('System sleep', 'sleep', 'PreventUserIdleSystemSleep', w.systemSleepFix),
    verdict('Display sleep', 'displaysleep', 'PreventUserIdleDisplaySleep', w.displaySleepFix),
  ];
}

/** The Mac app keeps the laptop and its display awake while the show runs (`caffeinate -dis -w <show>`): one row. */
export const keepAwakeCheck = (w: Words = EN): Check => check('Laptop', 'Sleep', 'pass', w.keepAwake);

/** Power, from `pmset -g batt`. */
export function powerCheck(batt: string, w: Words = EN): Check {
  if (/AC Power/.test(batt)) return check('Laptop', 'Power', 'pass', w.powerPass);
  return check('Laptop', 'Power', 'warn', w.powerBattery(/(\d+)%/.exec(batt)?.[1] ?? null));
}

/** The laptop clock's offset that's worth a look, and the one that would play the doors cues at the wrong time (D203). */
const CLOCK_WARN_MS = 2000;
const CLOCK_FAIL_MS = 60_000;

/**
 * The laptop clock against Apple's time server (`sntp -t 3 time.apple.com`), with or without the cloud: the doors'
 * countdown to the plan's start and the Drift run by this clock. FAIL past a minute; WARN past 2 s, or when there's
 * no internet to check it (compare it with a phone). Reading macOS's "set automatically" switch needs admin rights.
 */
export function clockCheck(sntpOutput: string | null, w: Words = EN): Check {
  const match = sntpOutput ? /^\s*([+-]?\d+(?:\.\d+)?)\s+\+\/-/m.exec(sntpOutput) : null;
  if (!match) return check('Laptop', 'Clock', 'warn', w.clockUnknown);
  const offsetMs = Math.round(Number(match[1]) * 1000);
  // sntp's offset is what the clock must move: positive, the laptop is behind.
  const detail = w.clockOffset(offsetMs);
  if (Math.abs(offsetMs) > CLOCK_FAIL_MS) return check('Laptop', 'Clock', 'fail', w.withFix(detail, w.clockFix));
  if (Math.abs(offsetMs) > CLOCK_WARN_MS) return check('Laptop', 'Clock', 'warn', w.withFix(detail, w.clockFix));
  return check('Laptop', 'Clock', 'pass', detail);
}

/** A command's outcome, for the checks that tell a missing setting from a failed read. */
export interface CommandResult {
  ok: boolean;
  stdout: string;
  stderr: string;
}

/**
 * macOS «Reduce motion», from `defaults read com.apple.universalaccess reduceMotion`: on, the projector's drum spins
 * in its calm mode (`prefers-reduced-motion: reduce`), which the phones' drum (D237) doesn't model. WARN when it
 * prints 1; a missing key (or domain) is the default, off.
 */
export function reduceMotionCheck(read: CommandResult, w: Words = EN): Check {
  const value = read.ok ? read.stdout.trim() : null;
  if (value === '1') return check('Laptop', 'Reduce motion', 'warn', w.reduceMotionOn);
  if (value === '0') return check('Laptop', 'Reduce motion', 'pass', w.reduceMotionOff);
  if (!read.ok && /does not exist|Could not find key|not found/.test(read.stderr)) return check('Laptop', 'Reduce motion', 'pass', w.reduceMotionNeverSet);
  return check('Laptop', 'Reduce motion', 'warn', w.reduceMotionUnknown);
}

/** Free disk space where the show writes (the journal, the Blend renders). */
export function diskCheck(freeBytes: number, w: Words = EN): Check {
  const gb = freeBytes / 1e9;
  if (gb < 1) return check('Laptop', 'Disk', 'fail', w.diskLow(gb.toFixed(1)));
  if (gb < 5) return check('Laptop', 'Disk', 'warn', w.diskFree(gb.toFixed(1)));
  return check('Laptop', 'Disk', 'pass', w.diskFree(gb.toFixed(0)));
}

/** Memory the show can still grow into, and swap: below or above these, macOS pages the show's decoded audio out. */
const MEMORY_WARN_AVAILABLE_GB = 2;
const MEMORY_WARN_SWAP_GB = 1;

/**
 * This Mac's memory, from `vm_stat` and `sysctl vm.swapusage`. Available is what macOS can hand out without paging
 * anything out: free pages, the file cache and purgeable pages (Activity Monitor's free plus cached files). Under 2 GB
 * (the show grows by a song's decode and its garbage at every landing), or 1 GB of swap in use, the show's decoded audio
 * gets paged out and the render thread stalls reading it back: underruns at the landings (the soak of 29 Nov: 62 MB
 * free, 3 GB of swap, the show resident at 139 MB with 380 MB decoded). WARN, never FAIL: the show still plays.
 */
export function memoryCheck(vmStat: string | null, swapUsage: string | null, w: Words = EN): Check {
  const pages = (label: string): number | null => {
    const match = vmStat ? new RegExp(`^${label}:\\s+(\\d+)\\.`, 'm').exec(vmStat) : null;
    return match ? Number(match[1]) : null;
  };
  const pageSize = Number((vmStat ? /page size of (\d+) bytes/.exec(vmStat) : null)?.[1] ?? NaN);
  const free = pages('Pages free');
  const fileBacked = pages('File-backed pages');
  if (!Number.isFinite(pageSize) || free == null || fileBacked == null) return check('Laptop', 'Memory', 'warn', w.memoryUnknown);
  const availableGb = ((free + fileBacked + (pages('Pages purgeable') ?? 0)) * pageSize) / 1e9;
  const swap = swapUsage ? /used = ([\d.]+)([MG])/.exec(swapUsage) : null;
  const swapGb = swap ? Number(swap[1]) / (swap[2] === 'G' ? 1 : 1024) : 0;
  const detail = w.memory(availableGb.toFixed(1), swapGb >= 0.05 ? swapGb.toFixed(1) : null);
  if (availableGb < MEMORY_WARN_AVAILABLE_GB || swapGb >= MEMORY_WARN_SWAP_GB) return check('Laptop', 'Memory', 'warn', w.memoryShort(detail));
  return check('Laptop', 'Memory', 'pass', detail);
}

/**
 * Hooks bulk-approved as provisional (hooks_auto.py --provisional, D227): a song whose best valid hook carries
 * `provisional: true` lands on a hook nobody has chosen yet. It only warns: the show plays them; the user decides each on
 * the audition page, and the flag goes. Null with no playable songs (songsCheck says so).
 */
export function provisionalHooksCheck(songs: readonly { id: number; hooks: readonly unknown[] }[], w: Words = EN): Check | null {
  if (songs.length === 0) return null;
  const isBestProvisional = (h: unknown) => Boolean(h) && typeof h === 'object' && (h as { tag?: unknown }).tag === 'best' && Boolean((h as { valid?: unknown }).valid) && (h as { provisional?: unknown }).provisional === true;
  const ids = songs.filter((s) => s.hooks.some(isBestProvisional)).map((s) => s.id);
  if (ids.length === 0) return check('Repertoire', 'Hooks', 'pass', w.hooksPass);
  const shown = ids.slice(0, 12).join(', ') + (ids.length > 12 ? '…' : '');
  return check('Repertoire', 'Hooks', 'warn', w.hooksProvisional(ids.length, songs.length, shown));
}

/**
 * «Anunci»'s chime (5 Dec 2026): its prepared file, data/cache/voice/chime.flac (tools/prep/voices.py; FAIL without it:
 * «Anunci» would ring silence), and WARN while data/out/voice/index.json marks it a placeholder (tones, not the user's
 * recording). The voice cues an older index still lists (gone on 5 Dec 2026: the presenters say them) don't count.
 * `index`: the index's JSON (null: none); `hasFile`: whether the prepared file exists.
 */
export function chimeCheck(index: unknown, hasFile: boolean, w: Words = EN): Check {
  if (!hasFile) return check('Repertoire', 'Chime', 'fail', w.chimeMissing);
  const listed: unknown = typeof index === 'object' && index !== null && 'voices' in index ? index.voices : null;
  const placeholder = Array.isArray(listed) && listed.some((v: unknown) => typeof v === 'object' && v !== null && 'name' in v && v.name === 'chime' && 'placeholder' in v && v.placeholder === true);
  return placeholder ? check('Repertoire', 'Chime', 'warn', w.chimePlaceholder) : check('Repertoire', 'Chime', 'pass', w.chimePass);
}

/**
 * The show's build, apps/show/dist, what the relay serves with `npm start`: built from exactly the sources checked out
 * (Sound engine's build stamp, dist/build.json, f89d972). On 27 Nov a production test ran a build two days old, with no
 * Pausa, no paced Check and no voice cues. `problem`: distProblem's reason, or null when the stamp matches.
 */
export function distCheck(problem: string | null, w: Words = EN): Check {
  if (problem) return check('Laptop', 'Show build', 'fail', w.distFail(problem));
  return check('Laptop', 'Show build', 'pass', w.distPass);
}

export { SHOW_CHROME_FLAGS };

/** The night's Chrome browser processes, from `ps -axo command` (helpers and headless tools left out). */
const nightChromes = (processes: readonly string[]) => processes.filter((p) => isChromeMain(p) && !p.includes('--headless'));
const profileName = (p: string) => path.basename(userDataDir(p) ?? '');

/** The show's own Chrome: the runbook's profile (chrome-show), the show page's address, or kiosk mode. */
export function findShowChrome(processes: readonly string[]): string | undefined {
  return nightChromes(processes).find((p) => profileName(p) === 'chrome-show' || /\/show\/(\?|show\.html|\s|"|$)/.test(p) || p.includes('--kiosk'));
}

/** The laptop's console window: the runbook's profile (chrome-console) or the console's address. */
export function findConsoleChrome(processes: readonly string[]): string | undefined {
  return nightChromes(processes).find((p) => p !== findShowChrome(processes) && (profileName(p) === 'chrome-console' || /\/console\/(\?|\s|"|$)/.test(p)));
}

/** The show page's browser, from the process list: no throttling, and sound without a click. */
export function browserCheck(processes: readonly string[]): Check {
  if (nightChromes(processes).length === 0) return check('Laptop', 'Browser', 'warn', 'Chrome is not running: open the show page with the kiosk command (night runbook)');
  const show = findShowChrome(processes);
  if (!show) return check('Laptop', 'Browser', 'warn', "Chrome runs, but not the show's: open the show page with the kiosk command (night runbook)");
  const missing = SHOW_CHROME_FLAGS.filter((f) => !show.includes(f));
  if (missing.length) return check('Laptop', 'Browser', 'fail', `the show's Chrome runs without ${missing.join(' ')}: a covered or minimised window would stall the show. Quit it and start it with the kiosk command (night runbook)`);
  if (/[?&]autostart=1\b/.test(show)) {
    return check('Laptop', 'Browser', 'fail', "the show page was opened with autostart=1, an old command: its click on the projector's screen would land round 1's first song. Quit it (⌘Q) and open it with step 5's command (night runbook)");
  }
  if (!show.includes(AUTOPLAY_FLAG)) {
    return check('Laptop', 'Browser', 'warn', `the show's Chrome runs without ${AUTOPLAY_FLAG}: the show page needs a click before it plays`);
  }
  return check('Laptop', 'Browser', 'pass', `the show's Chrome: no background throttling, autoplay allowed${show.includes('--kiosk') ? ', in kiosk mode' : ''}`);
}

/**
 * The show's and the console's Chrome profiles: each must survive a restart (macOS empties /tmp at every boot).
 * WARN only. A wiped show profile still resumes the Game from the link's copy; a wiped console profile costs a
 * click (Comandament → Connectar). The show not running is the Browser check's; with `laptopOnly`, the console
 * not running is the Console check's FAIL.
 */
export function chromeProfilesCheck(processes: readonly string[], laptopOnly: boolean, tmpDirs: readonly string[] = temporaryDirs()): Check {
  const show = findShowChrome(processes);
  const consoleChrome = findConsoleChrome(processes);
  const problems: string[] = [];
  const fix = (step: string) => `Quit it and start it with the runbook's command (${step})`;
  if (show) {
    const dir = userDataDir(show);
    if (!dir) problems.push(`the show runs in the everyday Chrome profile (no --user-data-dir), with its extensions and tabs. ${fix('step 5')}`);
    else if (isTemporary(dir, tmpDirs)) problems.push(`the show's profile ${dir} is a temporary folder that a restart empties: the show page would lose its display offset, the Interval's place and its own copy of the Game (the link's copy still resumes the Game). ${fix('step 5')}`);
  }
  if (consoleChrome) {
    const dir = userDataDir(consoleChrome);
    if (!dir) problems.push(`the console runs in the everyday Chrome profile (no --user-data-dir). ${fix('step 7')}`);
    else if (isTemporary(dir, tmpDirs)) problems.push(`the console's profile ${dir} is a temporary folder that a restart empties: the console would lose the Wii remote's grant (Comandament → Connectar again) and the saved resume code. ${fix('step 7')}`);
  } else if (!laptopOnly) {
    problems.push(`the laptop's console isn't open in its own profile: it hosts the Wii remote (optional). Open it with the runbook's command (step 7)`);
  }
  if (problems.length) return check('Laptop', 'Chrome profiles', 'warn', problems.join('; '));
  const seen = [show && `show ${userDataDir(show)}`, consoleChrome && `console ${userDataDir(consoleChrome)}`].filter(Boolean);
  if (!seen.length) return check('Laptop', 'Chrome profiles', 'pass', 'no show or console window to check yet (the Browser and Console checks say why)');
  return check('Laptop', 'Chrome profiles', 'pass', `they survive a restart: ${seen.join(', ')}`);
}

// ---- the network and the cloud ----------------------------------------------------------------------------
/** What the preflight reads from the cloud's /api/stats (src/domain/usage.ts UsageReport, and the link). */
export interface CloudStats {
  phonesConnected: number;
  today: {
    billedRequests: number;
    rowsRead: number;
    rowsWritten: number;
    phonesPeak: number;
    limits: { requests: number; rowsRead: number; rowsWritten: number };
    shares: { requests: number; rowsRead: number; rowsWritten: number };
    level: 'ok' | 'warn' | 'fail';
    resetAtMs: number;
  };
  link: { online: boolean; lastSeenAgoMs: number | null; journalDelayMs: number | null };
  /** The GameRoom's write breaker (src/domain/write-guard.ts); absent from a cloud before it. */
  writes?: { tripped: boolean; lastMinute: { counted: number }; top: { statement: string; rows: number; skipped: number }[]; limits: { tripRows: number } };
}

/**
 * The cloud's daily usage against the free plan: WARN from 60 % of a limit, FAIL from 85 %, with when it resets. A
 * tripped write breaker (`writes.tripped`; the day's level stays as its usage is) FAILs too, named as such and without
 * the quota's advice: the shares may be low, and Workers Paid is no answer to a write loop.
 */
export function usageCheck(stats: CloudStats | null, nowMs: number, w: Words = EN): Check {
  if (!stats?.today) return check('Cloud', 'Daily usage', 'warn', w.usageUnknown);
  const t = stats.today;
  const pct = (share: number) => `${Math.round(share * 100)} %`;
  const detail = w.usageDetail({
    requests: pct(t.shares.requests), billed: t.billedRequests, limit: t.limits.requests, rowsWritten: pct(t.shares.rowsWritten), rowsRead: pct(t.shares.rowsRead),
    phones: stats.phonesConnected, peak: t.phonesPeak,
    reset: new Date(t.resetAtMs).toLocaleTimeString('ca-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' }),
    inMin: Math.max(0, Math.round((t.resetAtMs - nowMs) / 60_000)),
    journalDelayS: stats.link.journalDelayMs !== null ? (stats.link.journalDelayMs / 1000).toFixed(1) : null,
  });
  const writes = stats.writes;
  if (writes?.tripped) {
    const top = writes.top.map((s) => `${s.statement} ${s.rows + s.skipped}`).join(', ');
    return check('Cloud', 'Daily usage', 'fail', w.usageBreaker(detail, writes.lastMinute.counted, writes.limits.tripRows, top));
  }
  if (t.level === 'fail') return check('Cloud', 'Daily usage', 'fail', w.usageFail(detail));
  if (t.level === 'warn') return check('Cloud', 'Daily usage', 'warn', w.usageWarn(detail));
  return check('Cloud', 'Daily usage', 'pass', detail);
}

export function relayCheck(repertoire: string, answer: { ok: boolean; name?: string; error?: string }, w: Words = EN): Check {
  if (!answer.ok) return check('Network', 'Relay', 'fail', w.relayDown(answer.error ?? 'no answer'));
  if (answer.name !== repertoire) return check('Network', 'Relay', 'fail', w.relayWrong(String(answer.name), repertoire));
  return check('Network', 'Relay', 'pass', w.relayPass(repertoire));
}

/**
 * The projector screens (the Mac app, D348, D349): each screen of the settings connected as its page
 * (`/projector/?screen=N`). Several are normal, unlike the old show page. A local one missing fails (it is on this
 * laptop's display), an online one warns (another computer opens it).
 */
export function screensCheck(screens: readonly { name: string; where: 'local' | 'online'; connected: boolean }[], w: Words = EN): Check {
  if (!screens.length) return check('Network', 'Screens', 'warn', w.screensNone);
  const missing = screens.filter((s) => !s.connected);
  const connected = screens.length - missing.length;
  if (missing.some((s) => s.where === 'local')) return check('Network', 'Screens', 'fail', w.screensMissing(missing.map((s) => s.name)));
  if (missing.length) return check('Network', 'Screens', 'warn', w.screensMissing(missing.map((s) => s.name)));
  return check('Network', 'Screens', 'pass', w.screensPass(connected, screens.length));
}

/** The engine's audio clock in the show process (D284, D348): stalled fails; null while the show doesn't run. */
export function engineClockCheck(clock: 'running' | 'stalled' | null, w: Words = EN): Check | null {
  if (clock === null) return null;
  return clock === 'stalled' ? check('Network', 'Audio clock', 'fail', w.engineClockStalled) : check('Network', 'Audio clock', 'pass', w.engineClockPass);
}

/**
 * The show page on the relay: exactly one. A second one (an old kiosk left from a test, another profile, a tab)
 * gets every command too and sends its own state, so the consoles can follow its old Game: that fails.
 */
export function showPageCheck(clients: readonly { role: string }[] | null): Check {
  if (!clients) return check('Network', 'Show page', 'warn', "couldn't ask the relay who is connected");
  const shows = clients.filter((c) => c.role === 'show').length;
  if (shows === 0) return check('Network', 'Show page', 'warn', 'the show page is not open (or not connected to the relay)');
  if (shows > 1) {
    return check('Network', 'Show page', 'fail',
      `${shows} show pages are connected to the relay: each one gets every command, and the consoles can follow the wrong one's Game. ` +
      `Close every show page but the projector's (an old kiosk window from a test, a show page in another Chrome profile or tab), ` +
      `or quit every Chrome (⌘Q) and open the show page again with step 5's command (night runbook)`);
  }
  const others = clients.filter((c) => c.role !== 'show').map((c) => c.role);
  return check('Network', 'Show page', 'pass', `connected${others.length ? `; also on the relay: ${others.join(', ')}` : ''}`);
}

/** The show page's `state` as far as the preflight reads it: the audio clock (D284) and where its Game is. */
export type ShowStateLike = Pick<ShowState, 'audioStalled'> & Partial<Pick<ShowState, 'scene' | 'status' | 'round' | 'queue' | 'pause'>>;

const STATUS_WORDS: Record<ShowState['status'], string> = {
  locked: "waiting for the click on the projector's screen",
  idle: 'stopped',
  playing: 'playing',
  transition: 'in a Transition',
  hold: 'on Hold',
};

/** Where the show page's Game is, in a few words: "round 3 of 12, 14 songs counted of 70, playing". */
export function describeShowGame(state: ShowStateLike, roundsInPlan: number | null): string {
  const n = state.round?.number ?? 0;
  const round = `round ${n}${roundsInPlan ? ` of ${roundsInPlan}` : ''}${state.round?.kind === 'desgraciat' ? ' (the Desgraciat)' : ''}`;
  const songs = (state.queue?.position ?? -1) + 1;
  const counted = state.queue ? `${songs} song${songs === 1 ? '' : 's'} counted of ${state.queue.length}` : null;
  const where = {
    before: 'before the night (the doors)',
    roundStart: `${round}, its start (the intro and the Shuffle)`,
    play: [round, counted].filter(Boolean).join(', '),
    check: `${round}, a Check`,
    celebration: `${round}, a Celebration`,
    interval: `the Break after round ${n}`,
    after: 'the end of the night',
  }[state.scene ?? 'before'];
  const status = state.status && (state.status === 'locked' || state.scene === 'play') ? `, ${STATUS_WORDS[state.status]}` : '';
  return `${where}${state.pause ? ', in a Pause' : ''}${status}`;
}

/**
 * The show page's audio clock (D284): its engine runs on the audio clock, so a context "running" whose time stands
 * still stops the show silently. The show page reports it in its private state (`audioStalled`, `sinceMs` on this
 * laptop's wall clock, so against `nowMs`). Only with a show page connected and its state on the relay: otherwise
 * the relay and show page checks already speak (null). The relay drops a show page's state when it goes (relay/
 * show-states.ts); a state without a connected show page still says nothing.
 */
export function audioClockCheck(
  clients: readonly { role: string }[] | null,
  state: ShowStateLike | null,
  nowMs: number,
): Check | null {
  if (!clients?.some((c) => c.role === 'show') || !state) return null;
  const stalled = state.audioStalled;
  if (!stalled) return check('Network', 'Audio clock', 'pass', "the show page's audio clock is advancing");
  const seconds = Math.max(0, Math.round((nowMs - stalled.sinceMs) / 1000));
  return check('Network', 'Audio clock', 'fail',
    `the show page's audio clock has been stalled for ${seconds} s (Chrome says "running" but its time barely moves): the drum and the Shuffle stay frozen and Next never lands. ` +
    `Quit every Chrome window (⌘Q in each, including the show and the console), then start them again with steps 5 and 7. If it's still frozen, run \`sudo killall coreaudiod\` in a terminal, then start Chrome again. ` +
    `Last resort: restart the Mac and follow "The laptop crashes" (night runbook, "When something goes wrong": "The Shuffle never ends, or the drum freezes")`);
}

/** An entry of `os.networkInterfaces()`, as far as the LAN address goes (`family` was the number 4 in early Node 18). */
export interface InterfaceLike {
  address: string;
  family: string | number;
  internal: boolean;
}

/** This laptop's address on the hotspot, the interface it's on, and its other addresses (to try when the hotspot is on another). */
export interface LanAddress {
  address: string;
  iface: string;
  others: { address: string; iface: string }[];
}

/** A VPN's tunnel (macOS names them utun, ipsec or ppp): a tablet on the hotspot can't reach the laptop through it. */
export const isVpnInterface = (iface: string): boolean => /^(utun|ipsec|ppp)/.test(iface);

/** The default route's interface from `route -n get default` (macOS: a line `interface: en0`), or null. */
export function defaultRouteInterface(routeOutput: string | null): string | null {
  return routeOutput?.match(/^\s*interface:\s*(\S+)\s*$/m)?.[1] ?? null;
}

/**
 * The address the tablet opens the console on: the default route's interface's IPv4 (a VPN or an earlier network
 * can leave other addresses first in the list, and the tablet can't reach those). Without a default route, or none
 * with an IPv4, the first non-internal IPv4.
 */
export function lanAddressFrom(routeOutput: string | null, interfaces: Readonly<Record<string, readonly InterfaceLike[] | undefined>>): LanAddress | null {
  const all = Object.entries(interfaces).flatMap(([iface, list]) =>
    (list ?? []).filter((i) => (i.family === 'IPv4' || i.family === 4) && !i.internal).map((i) => ({ address: i.address, iface })));
  const routed = defaultRouteInterface(routeOutput);
  const chosen = all.find((a) => a.iface === routed) ?? all[0];
  if (!chosen) return null;
  return { ...chosen, others: all.filter((a) => a !== chosen) };
}

/**
 * The tablet's way in: the console's LAN address. With `laptopOnly` (the presenters don't use the tablet, and the
 * tech drives from the laptop's own screen) it isn't needed, so a missing one only warns. A VPN on the address's
 * interface warns whatever the answer: the tablet can't come in through the tunnel.
 */
export function lanCheck(url: string | null, reachable: boolean, laptopOnly = false, lan?: LanAddress | null, w: Words = EN): Check {
  if (!url) return check('Network', 'Console on the LAN', 'warn', w.lanNone);
  const others = lan?.others.length ? w.lanOthers(lan.others.map((o) => w.lanOther(o.address, o.iface)).join(', ')) : '';
  if (lan && isVpnInterface(lan.iface)) return check('Network', 'Console on the LAN', 'warn', w.lanVpn(lan.iface, url, others));
  if (!reachable && laptopOnly) return check('Network', 'Console on the LAN', 'warn', w.lanQuietLaptopOnly(url));
  if (!reachable) return check('Network', 'Console on the LAN', 'fail', w.lanQuiet(url));
  return check('Network', 'Console on the LAN', 'pass', w.lanPass(url, others));
}

/**
 * A console on the relay (tablet or admin role). Without the tablet (`laptopOnly`) the tech drives from the
 * console on the laptop's own screen, so it must be open; with the tablet, it may not be connected yet.
 */
export function consoleCheck(clients: readonly { role: string }[] | null, laptopOnly: boolean, w: Words = EN): Check {
  if (!clients) return check('Network', 'Console', 'warn', w.noClients);
  const consoles = clients.filter((c) => c.role === 'tablet' || c.role === 'admin').length;
  if (consoles > 0) return check('Network', 'Console', 'pass', w.consolePass(consoles));
  if (laptopOnly) return check('Network', 'Console', 'fail', w.consoleLaptopOnly);
  return check('Network', 'Console', 'warn', w.consoleNone);
}

interface DisplayLike {
  _name?: string;
  spdisplays_connection_type?: string;
  spdisplays_main?: string;
  spdisplays_mirror?: string;
  spdisplays_online?: string;
}

/**
 * The projector, from `system_profiler SPDisplaysDataType -json`: connected, and a separate display. Mirrored, the
 * laptop's screen goes up on the projector: with the console there (`laptopOnly`), the next song and the possible
 * winners would be on screen for everyone, so that fails; otherwise it only warns (the terminals, the pairing token).
 */
export function displaysCheck(profile: unknown, laptopOnly: boolean, w: Words = EN): Check {
  const gpus = (profile as { SPDisplaysDataType?: { spdisplays_ndrvs?: DisplayLike[] }[] } | null)?.SPDisplaysDataType;
  if (!Array.isArray(gpus)) return check('Laptop', 'Projector', 'warn', w.displaysUnknown);
  const displays = gpus.flatMap((g) => g.spdisplays_ndrvs ?? []).filter((d) => d.spdisplays_online !== 'spdisplays_no');
  const external = displays.filter((d) => d.spdisplays_connection_type !== 'spdisplays_internal');
  if (external.length === 0) return check('Laptop', 'Projector', 'warn', w.displaysNone);
  const names = external.map((d) => d._name ?? 'display').join(', ');
  if (displays.some((d) => d.spdisplays_mirror === 'spdisplays_on')) {
    if (laptopOnly) return check('Laptop', 'Projector', 'fail', w.displaysMirrorConsole(names));
    return check('Laptop', 'Projector', 'warn', w.displaysMirror(names));
  }
  const main = displays.find((d) => d.spdisplays_main === 'spdisplays_yes');
  return check('Laptop', 'Projector', 'pass', w.displaysPass(names, main ? main._name ?? '?' : null));
}

/** As the console warns (apps/console/config.ts WII): batteries below this, and this many drops in its window. */
const WII_BATTERY_LOW = 0.2;
const WII_DROPS_WARN = 2;

/**
 * The Wii remote, as the relay last heard from the console that hosts it (paired with this laptop by MacWiiPair,
 * connected in its Console's Chrome).
 * Optional: the console does everything it does, so nothing here fails. It has no signal strength, but the host
 * counts its drops over the last 10 minutes (`drops`, summed over hosts): from 2, it's at the edge of its range.
 * The runbook's walk test is still the range check.
 */
export function wiiRemoteCheck(status: RemoteStatus | null, nowMs: number, w: Words = EN): Check {
  if (!status) return check('Network', 'Wii remote', 'warn', w.wiiNone);
  const minutes = Math.max(0, Math.round((nowMs - status.sinceMs) / 60_000));
  const battery = w.wiiBattery(status.battery);
  const lastDrop = typeof status.lastDropMs === 'number' ? w.wiiLastDrop(Math.max(0, Math.round((nowMs - status.lastDropMs) / 60_000))) : '';
  const drops = w.wiiDrops(status.drops, lastDrop);
  if (!status.connected) return check('Network', 'Wii remote', 'warn', w.wiiLost(minutes, drops));
  if ((status.drops ?? 0) >= WII_DROPS_WARN) return check('Network', 'Wii remote', 'warn', w.wiiEdge(status.drops ?? 0, lastDrop));
  if (status.battery !== null && status.battery < WII_BATTERY_LOW) return check('Network', 'Wii remote', 'warn', w.wiiLowBattery(battery));
  return check('Network', 'Wii remote', 'pass', w.wiiPass(minutes, battery, drops));
}

export function cloudCheck(cloud: string, answer: { ok: boolean; status?: number; edition?: string; error?: string }, planEdition: string | null, w: Words = EN): Check {
  if (!answer.ok) return check('Cloud', 'Cloud', 'fail', w.cloudDown(cloud, String(answer.error ?? answer.status)));
  if (planEdition && answer.edition !== planEdition) return check('Cloud', 'Cloud', 'fail', w.cloudEdition(answer.edition, planEdition));
  return check('Cloud', 'Cloud', 'pass', w.cloudPass(cloud, answer.edition));
}

/** The service token and the clocks, from an authenticated ping: round trip, and the laptop's clock against the cloud's. */
export function cloudAuthCheck(answer: { ok: boolean; status?: number; rttMs?: number; offsetMs?: number; error?: string }, w: Words = EN): Check {
  if (!answer.ok) {
    if (answer.status === 403) return check('Cloud', 'Laptop sign-in', 'fail', w.signInRefused);
    return check('Cloud', 'Laptop sign-in', 'fail', w.signInNoAnswer(String(answer.error ?? answer.status)));
  }
  const rtt = Math.round(answer.rttMs ?? 0);
  const offset = Math.round(answer.offsetMs ?? 0);
  const detail = w.signInDetail(rtt, offset);
  if (Math.abs(offset) > CLOCK_FAIL_MS) return check('Cloud', 'Laptop sign-in', 'fail', w.withFix(w.clockOffset(offset), w.clockFix));
  if (Math.abs(offset) > CLOCK_WARN_MS) return check('Cloud', 'Laptop sign-in', 'warn', w.withFix(w.clockOffset(offset), w.clockFix));
  if (rtt > 1500) return check('Cloud', 'Laptop sign-in', 'warn', w.signInSlow(detail));
  return check('Cloud', 'Laptop sign-in', 'pass', detail);
}

export interface LinkStatusFile {
  updatedAtMs: number;
  cloud: string;
  gameId: string | null;
  journalled: number;
  ackSeq: number;
  pending: number;
  uploader: { kind: string; reason?: string };
}

/** The laptop's cloud link, from the status file it writes every few seconds. */
export function linkCheck(status: LinkStatusFile | null, nowMs: number, w: Words = EN): Check {
  if (!status) return check('Cloud', 'Cloud link', 'fail', w.linkNone);
  const age = Math.round((nowMs - status.updatedAtMs) / 1000);
  if (age > 60) return check('Cloud', 'Cloud link', 'fail', w.linkSilent(age));
  if (status.uploader.kind === 'stopped') return check('Cloud', 'Cloud link', 'fail', w.linkStopped(status.uploader.reason ?? '?'));
  if (status.cloud !== 'online') return check('Cloud', 'Cloud link', 'fail', w.linkCloud(status.cloud));
  if (status.pending > 0) return check('Cloud', 'Cloud link', 'warn', w.linkPending(status.pending));
  return check('Cloud', 'Cloud link', 'pass', w.linkPass);
}

/** What the relay says about the show page, for the Game check: how many are connected, and the state it last sent. */
export interface ShowPageView {
  connected: number;
  state: ShowStateLike | null;
  roundsInPlan: number | null;
}

/**
 * Which Game the laptop and the cloud are on, and the edition. The show page's own state on the relay says where its
 * Game is (`show`; null when the relay couldn't be asked); the link's status file, which Game its journal copy holds.
 * Either can be missing: the link not running, or no show page.
 */
export function gameCheck(
  link: LinkStatusFile | null,
  cloudCurrent: { gameId: string; seq: number } | null,
  edition: string | null,
  show: ShowPageView | null,
  w: Words = EN,
): Check {
  const page = !show ? w.gameNoRelay
    : show.connected === 0 ? w.gameNoPage
    : show.connected > 1 ? w.gamePages(show.connected)
    : !show.state ? w.gameNoState
    : w.gamePage(describeShowGame(show.state, show.roundsInPlan));
  const copy = link?.gameId ? w.gameCopy(link.gameId, link.journalled) : link ? w.gameLinkNoGame : w.gameNoLink;
  const there = cloudCurrent ? w.gameCloud(cloudCurrent.gameId, cloudCurrent.seq) : w.gameCloudNone;
  const detail = w.gameDetail(edition, page, copy, there);
  if (!edition) return check('Cloud', 'Game', 'warn', w.gameNoEdition(detail));
  if (link?.gameId && cloudCurrent && link.gameId !== cloudCurrent.gameId) return check('Cloud', 'Game', 'warn', w.gameDiffers(detail));
  if (link?.gameId && cloudCurrent) return check('Cloud', 'Game', 'pass', w.gameSame(detail));
  return check('Cloud', 'Game', 'pass', detail);
}

/**
 * The Game plan the link keeps: it must pass checkGamePlan (as the relay and the screens read it), and every
 * round's card type must have printed cards (`printed`, by type; null when there's no cards.json, which the
 * cards check already fails), or that round could never be won.
 */
export function planCheck(plan: unknown, printed: ReadonlyMap<string, number> | null, w: Words = EN): Check {
  if (!plan || typeof plan !== 'object') return check('Cloud', 'Game plan', 'warn', w.planNone);
  const read = checkGamePlan(plan);
  if (!read.ok) return check('Cloud', 'Game plan', 'fail', w.planInvalid(read.errors));
  const { title, rounds, edition } = read.plan;
  const typeOf = (r: (typeof rounds)[number]) => r.cardType ?? defaultCardType(r.kind);
  const unprinted = rounds.filter((r) => printed && !printed.get(typeOf(r)));
  if (unprinted.length > 0) {
    return check('Cloud', 'Game plan', 'fail', unprinted.map((r) => w.planUnprinted(r.number, typeOf(r))).join('; '));
  }
  const perType = new Map<string, number>();
  for (const r of rounds) perType.set(typeOf(r), (perType.get(typeOf(r)) ?? 0) + 1);
  const types = [...perType].map(([type, n]) => `${n} ${type}`).join(', ');
  return check('Cloud', 'Game plan', 'pass', w.planPass(title, rounds.length, types, edition));
}

const euros = (cents: number) => `${(cents / 100).toFixed(2).replace('.', ',')} €`;
const PRICE_RULES = ['perRegularRound', 'fixed'];

/**
 * The card prices (U5), from card-types.json (`types`) for every card type a planned round plays: the projector
 * shows the coming round's price at the Interval (and round 1's before the start), worked out by the protocol's
 * roundCardPrice. A missing price only warns (no price shows); an unknown rule fails (the screens would misread it).
 * Null when there's no valid plan to check against (the plan check says why).
 */
export function cardPricesCheck(types: unknown, plan: unknown, w: Words = EN): Check | null {
  const read = plan ? checkGamePlan(plan) : null;
  if (!read?.ok) return null;
  const listed = Array.isArray(types) ? (types as ({ type?: unknown } & Partial<CardTypePrice>)[]) : [];
  const played = [...new Set(read.plan.rounds.map((r) => r.cardType ?? defaultCardType(r.kind)))];
  const unknownRule = played.filter((id) => {
    const rule = listed.find((t) => t.type === id)?.priceRule;
    return rule !== undefined && !PRICE_RULES.includes(rule);
  });
  if (unknownRule.length) return check('Cloud', 'Card prices', 'fail', w.pricesUnknownRule(unknownRule));
  const priced: string[] = [];
  const missing: string[] = [];
  for (const id of played) {
    const type = listed.find((t) => t.type === id);
    if (!type || typeof type.priceCents !== 'number') {
      missing.push(id);
      continue;
    }
    const first = read.plan.rounds.find((r) => (r.cardType ?? defaultCardType(r.kind)) === id);
    const before = first ? roundCardPrice(read.plan, first.number, { priceCents: type.priceCents, priceRule: type.priceRule }) : null;
    priced.push(type.priceRule === 'fixed' ? w.priceFixed(id, euros(type.priceCents)) : w.pricePerRound(id, euros(type.priceCents), before !== null && first ? euros(before) : null, first ? first.number : null));
  }
  if (missing.length) return check('Cloud', 'Card prices', 'warn', w.pricesMissing(missing, priced));
  return check('Cloud', 'Card prices', 'pass', w.pricesPass(priced));
}

/**
 * The plan's card sides against card-types.json (D178), by the protocol's sideWarnings: a round on a side its card
 * type hasn't printed, or whose pool has no songs here, FAILs (that round can't be played); a printed side that no
 * round plays only WARNs. Null when there's no valid plan or no card-types.json (their own checks say why).
 */
export function sidesCheck(plan: unknown, types: unknown, poolSongs: Readonly<Record<string, number>>, sharedSongs: number, w: Words = EN): Check | null {
  const read = plan ? checkGamePlan(plan) : null;
  if (!read?.ok || !Array.isArray(types) || types.length === 0) return null;
  const warnings = sideWarnings(read.plan, types as CardTypeSides[], poolSongs).map((warning) => {
    const index = /^plan\.rounds\[(\d+)\]/.exec(warning.path)?.[1];
    const round = index === undefined ? null : read.plan.rounds[Number(index)];
    return { blocking: round !== null, message: round ? w.sidesRound(round.number, warning.message) : warning.message };
  });
  const list = (ws: typeof warnings) => w.list(ws.map((x) => x.message), 3);
  const blocking = warnings.filter((w) => w.blocking);
  if (blocking.length) return check('Cloud', 'Card sides', 'fail', list(blocking));
  if (warnings.length) return check('Cloud', 'Card sides', 'warn', list(warnings));
  const pools = Object.entries(poolSongs).sort(([a], [b]) => a.localeCompare(b)).map(([pool, n]) => w.sidesPool(pool, n));
  if (sharedSongs > 0) pools.push(w.sidesShared(sharedSongs, pools.length === 2));
  return check('Cloud', 'Card sides', 'pass', w.sidesPass(pools));
}

/** Exit status: 1 when anything failed. */
export const exitCode = (checks: readonly Check[]): number => (checks.some((c) => c.status === 'fail') ? 1 : 0);
