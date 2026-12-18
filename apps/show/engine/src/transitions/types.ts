// The transitions the engine plays (plan/recipes.ts), as the playground lists them: each by its name, with what is heard,
// how often the show draws it for a pair, and, in words, why it can't play or didn't. A is the song playing, B the next.
// Suspense isn't here: the presenters hold it open (GLOSSARY), and the show never draws it.
import { RECIPES, type Caps, type LanePart, type RecipeId } from '../plan/recipes.ts';
import { possible, type Plan } from '../plan/planner.ts';
import { LAYERING, PHASES, VARIETY } from '../config.ts';
import type { PhaseEffects } from '../config.ts';
import type { PairClass } from '../plan/tempo.ts';
import { PHASE_NAMES, type PhaseName } from '@quina/protocol';

export type TypeId = Exclude<RecipeId, 'FADE' | 'SUSPENSE'>;

/** What each one sounds like, in the order of the list: from the lightest to the biggest. */
const HEARD: Readonly<Record<TypeId, string>> = {
  R1: 'A closes over its last bar, then a clean cut into B.',
  R2: 'A leaves in an echo that rings on until B.',
  R6: 'A dissolves in reverb, and B comes out of the cloud.',
  D20: 'Claps count B in over a muffled A.',
  R8: 'B’s drums, at A’s tempo, come in under A; then B lands.',
  D10: 'A’s drums disappear and B’s take their place under A’s voice.',
  D16: 'B’s voice sings over A’s band, at A’s tempo; then B lands.',
  D8: 'A loses its drums, its bass and the rest, until only its voice is left.',
  R4: 'A stutters faster and faster.',
  D1: 'A is chopped or pumped on its beats.',
  D3: 'A’s last beats spin up into a rising echo.',
  R5: 'A brakes like a record, or spins back.',
  D7: 'A’s speed and pitch climb, as if the record were pushed.',
  D15: 'A’s band brakes to a stop while its voice goes on.',
  D2: 'A only on a few beats, with silence between them to shout.',
  R7: 'A leaves, and a build (a roll, kicks or claps) climbs to B.',
  D11: 'A build where B’s first word is chopped faster and faster.',
  D19: 'A build that ends with B’s first word scratched.',
  D6: 'A build that lands on something else first, then on B.',
  R10: 'A stops like a tape; a heartbeat, a build, a long silence and the biggest hit.',
};
export const TYPE_IDS = Object.keys(HEARD) as TypeId[];
export const isTypeId = (x: string | null): x is TypeId => x != null && (TYPE_IDS as readonly string[]).includes(x);

export interface TransitionType {
  id: TypeId;
  name: string;
  heard: string;
  /** How it feels, in a few words (the recipe's own `feel`). */
  feel: string;
}
export const TYPES: readonly TransitionType[] = TYPE_IDS.map((id) => ({ id, name: RECIPES[id].name, heard: HEARD[id], feel: RECIPES[id].feel ?? '' }));

/** What decides whether a pair can play a type: what the planner was given, and why a part of it is missing. */
export interface PairFacts {
  caps: Caps;
  aBpm: number;
  bBpm: number;
  pair: PairClass;
  /** B's parts are separated around its hook, and A's around its own. */
  bParts: boolean;
  aParts: boolean;
  /** Why B's stretched bars couldn't be made, when they were asked for. */
  blendError: string | null;
}

const BLENDS: ReadonlySet<TypeId> = new Set(['R8', 'D10', 'D16']);
const VOICES: ReadonlySet<TypeId> = new Set(['D11', 'D19']);
const percent = (x: number) => `${Math.round(x * 100)}%`;
const NOT_SEPARATED = 'aren’t separated around this hook yet (the preparation does it once the hook is approved)';

/** Why this pair can't play a type at all, or null when it can. */
export function whyImpossible(id: TypeId, f: PairFacts): string | null {
  if (possible(RECIPES[id], true, f.caps)) return null;
  if (BLENDS.has(id) && !f.caps.blend) {
    if (f.pair === 'none') return `Their tempos are too far apart to mix: A is at ${Math.round(f.aBpm)}, B at ${Math.round(f.bBpm)} (${percent(Math.abs(f.aBpm / f.bBpm - 1))}; the most is ${percent(LAYERING.maxStretch)}).`;
    if (!f.bParts) return `B’s drums, bass and voice ${NOT_SEPARATED}.`;
    // The render goes by the tempo of the bars before the hook, not the whole song's.
    if (f.blendError?.includes('can\'t reach')) return `Just before its hook, B isn’t within ${percent(LAYERING.maxStretch)} of A’s tempo, though the whole songs are.`;
    return `B’s bars before its hook couldn’t be brought to A’s tempo${f.blendError ? ` (${f.blendError})` : ''}.`;
  }
  if ((RECIPES[id].aLaneParts ?? []).length && !f.aParts) return `A’s drums, bass and voice ${NOT_SEPARATED}.`;
  if (id === 'D16') {
    if (f.pair !== 'tight') return `B’s voice only goes over A when their tempos are within ${percent(LAYERING.tightStretch)} (here ${percent(Math.abs(f.aBpm / f.bBpm - 1))}).`;
    return 'B doesn’t sing just before its hook, or the two songs’ keys don’t agree (or aren’t known for these hooks).';
  }
  if (VOICES.has(id)) return f.bParts ? 'B doesn’t sing right on its hook, and this one plays its first word.' : `B’s voice ${NOT_SEPARATED.replace('aren’t', 'isn’t')}.`;
  return 'This pair has nothing to play it with.';
}

/** Why the asked type didn't play, or null when it did. */
export function whyFellBack(asked: TypeId | null, plan: Pick<Plan, 'recipe' | 'recipeName' | 'a' | 'window'>, f: PairFacts): string | null {
  if (asked == null || plan.recipe === asked) return null;
  const name = RECIPES[asked].name;
  if (!plan.a) return `«${name}» needs A playing, and A ended before the Spin: its hook is too near its end for this pace.`;
  const why = whyImpossible(asked, f) ?? (asked === 'D15' ? 'A isn’t singing in the bar before any landing in reach, or its bars there leave no room for it.' : 'None of A’s bars in reach leaves it room before B lands (the Spin is 3 to 11 s, and it lands on A’s beat).');
  return `«${name}» can’t play here. ${why} The show plays «${plan.recipeName}» instead.`;
}

/** How often the show draws each type for this pair in a Phase, out of 1, before it turns down the last ones played. */
export function chances(phase: PhaseEffects, caps: Caps): ReadonlyMap<TypeId, number> {
  const weights = TYPE_IDS.map((id): [TypeId, number] => [id, possible(RECIPES[id], true, caps) ? (phase.weights[id] ?? 0) : 0]);
  const total = weights.reduce((sum, [, w]) => sum + w, 0);
  return new Map(weights.map(([id, w]) => [id, total ? w / total : 0]));
}

export const PHASE_WORDS: Readonly<Record<PhaseName, string>> = { early: 'Early', mid: 'Mid', late: 'Late', final: 'Final' };

const EXITS: Readonly<Partial<Record<string, string>>> = {
  echo: 'in an echo', roll: 'in a loop roll', brake: 'braking like a record', spinback: 'spinning back', wash: 'in reverb', gate: 'chopped on its beats', spiral: 'in a rising echo',
  throw: 'with its voice thrown into the echo',
};
const LANDINGS: Readonly<Record<Plan['landing'], string>> = {
  cymbal: 'a reversed cymbal into the hook', dry: 'dry, with nothing before the hook', preverb: 'B’s own first beat breathing in before it', tape: 'B starting up like a record',
  open: 'B’s filter opening on its hook',
};
const LAYERS: Readonly<Record<Plan['layers'][number], string>> = {
  ghost: 'a ghost of B’s voice', ghostVoice: 'B’s words in it', riff: 'B’s riff under the build', gapChop: 'B’s first word chopped in the silence', gapScratch: 'B’s first word scratched in the silence',
};
const hit = (impact: string): string => (impact === 'none' ? 'no hit' : impact === 'sub' || impact === 'dry' ? 'a low hit' : `a hit with ${impact.split('+').map((s) => s.replaceAll('-', ' ')).join(' and ')}`);
const bars = (n: number) => `${n} ${n === 1 ? 'bar' : 'bars'}`;

/** What played, in words, for the page's list: each a label and what it was. */
export function planWords(plan: Plan): { label: string; value: string }[] {
  const out = [{ label: 'The Spin', value: `${plan.D.toFixed(1)} s` }];
  if (plan.phraseClass) out.push({ label: 'It lands', value: plan.phraseClass === 'bar' ? 'on a bar of A, not at the end of a phrase' : `at the end of one of A’s phrases (${plan.phraseClass === 'phrase8' ? 8 : 4} bars)` });
  if (plan.exit) out.push({ label: 'A leaves', value: EXITS[plan.exit] ?? plan.exit });
  if (plan.bridgeBars) out.push({ label: 'The build', value: bars(plan.bridgeBars) });
  if (plan.blend) out.push({ label: 'B under A', value: `${bars(plan.blend.bars)}${plan.blend.bass ? ', its bass too' : ''}` });
  out.push({ label: 'The landing', value: `${LANDINGS[plan.landing]}, ${hit(plan.impact)}` });
  const extras = [...plan.layers.map((l) => LAYERS[l]), ...(plan.signature ? ['B’s Signature'] : []), ...(plan.teaseBars ? [`a Tease of B (${bars(plan.teaseBars)})`] : [])];
  if (extras.length) out.push({ label: 'On top', value: extras.join(', ') });
  return out;
}

// ------------------------------------------------------------------------------------------ what each type is for
// The list's pills (the user, 18 Dec 2026: "add pills (or icons with tooltips) to the transitions on the list so i know a
// bit better what they are meant/used for"): every fact is read from the engine's own data (the recipe, the Phases'
// weights, the openers, LAYERING), so it can't drift from what the show does; only the feel is written by hand, beside
// the recipe (`feel` in plan/recipes.ts).

const ALL_PARTS: readonly LanePart[] = ['drums', 'bass', 'vocals', 'other'];
/** A pair that can play every type: each type's needs are what turning one of these off takes away. */
export const EVERY_CAPS: Caps = { blend: true, aLanes: { from: -Infinity, to: Infinity, parts: ALL_PARTS }, chop: { from: 'stem', offset: 0 }, blendVocals: true };
const PART_WORDS: Readonly<Record<LanePart, string>> = { drums: 'drums', bass: 'bass', vocals: 'voice', other: 'the rest' };
const list = (words: readonly string[]): string => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);

/** How often the show draws a type in each Phase, for a pair that can play every type (0: never in that Phase). */
export const shareByPhase = (id: TypeId, caps: Caps = EVERY_CAPS): Readonly<Record<PhaseName, number>> =>
  Object.fromEntries(PHASE_NAMES.map((p) => [p, chances(PHASES[p], caps).get(id) ?? 0])) as Record<PhaseName, number>;

/** What a type needs of the pair beyond A playing: found by taking each capability away (the recipe's `needs`). */
export function needsOf(id: TypeId): { blend: boolean; blendVocals: boolean; chop: boolean; aParts: LanePart[] } {
  const ok = (caps: Caps) => RECIPES[id].needs?.(caps) ?? true;
  return {
    blend: !ok({ ...EVERY_CAPS, blend: false }),
    blendVocals: !ok({ ...EVERY_CAPS, blendVocals: false }),
    chop: !ok({ ...EVERY_CAPS, chop: null }),
    aParts: ALL_PARTS.filter((p) => !ok({ ...EVERY_CAPS, aLanes: { from: -Infinity, to: Infinity, parts: ALL_PARTS.filter((q) => q !== p) } })),
  };
}

/** A pill on a type: a few words, and what they mean. */
export interface TypeTag {
  kind: 'needs' | 'rule' | 'rare' | 'opener';
  text: string;
  about: string;
}

/** Under this share in every Phase it draws in, even for a pair that can play everything, a type is rare. */
export const RARE_SHARE = 0.04;
const pct = (x: number) => (x === 0 ? '0%' : x < 0.01 ? 'under 1%' : `${Math.round(x * 100)}%`);

/** The Phases that draw a type, each with its share for a pair that can play every type, in words. */
export function phaseWords(id: TypeId, caps: Caps = EVERY_CAPS): string {
  const share = shareByPhase(id, caps);
  const drawn = PHASE_NAMES.filter((p) => share[p] > 0);
  return drawn.length ? list(drawn.map((p) => `${PHASE_WORDS[p]} ${pct(share[p])}`)) : 'never';
}

/** The pills of a type: what the pair must offer, the rules that space it out, how rare it is, and whether it opens a round. */
export function typeTags(id: TypeId): TypeTag[] {
  const r = RECIPES[id];
  const tags: TypeTag[] = [];
  const needs = needsOf(id);
  const tempo = (x: number) => `±${Math.round(x * 100)}%`;
  if (needs.blendVocals) {
    tags.push({ kind: 'needs', text: `tempos ${tempo(LAYERING.tightStretch)}, keys agree`, about: `B’s voice, stretched to A’s tempo, sings over A: their tempos within ${tempo(LAYERING.tightStretch)}, their keys agreeing, and B singing just before its hook.` });
  } else if (needs.blend) {
    tags.push({ kind: 'needs', text: `tempos ${tempo(LAYERING.maxStretch)}`, about: `B’s bars before its hook are stretched to A’s tempo: the two within ${tempo(LAYERING.maxStretch)}, and B’s drums, bass and voice separated round its hook.` });
  }
  if (needs.aParts.length) {
    const all = needs.aParts.length === ALL_PARTS.length;
    tags.push({ kind: 'needs', text: all ? 'A’s stems' : `A’s ${list(needs.aParts.map((p) => PART_WORDS[p]))} stem`, about: `A’s ${all ? 'drums, bass, voice and the rest' : list(needs.aParts.map((p) => PART_WORDS[p]))} separated round its hook (the preparation does it once the hook is approved).` });
  }
  if (needs.chop) tags.push({ kind: 'needs', text: 'B sings on its hook', about: 'B’s first word comes right on its hook (a sudden vocal entry), from its approved call or its voice’s stem.' });
  if (r.fits) tags.push({ kind: 'needs', text: 'A sings', about: 'Only where A’s bars before the landing suit it: A singing there.' });
  if (r.minBridgeBars) {
    const long = PHASE_NAMES.filter((p) => Math.max(...PHASES[p].bridgeBars) >= (r.minBridgeBars ?? 0));
    tags.push({ kind: 'needs', text: `a ${r.minBridgeBars}-bar build`, about: `A build of at least ${r.minBridgeBars} of B’s bars: only the Phases whose builds are that long (${list(long.map((p) => PHASE_WORDS[p]))}).` });
  }
  if (r.cooldown) tags.push({ kind: 'rule', text: `1 in ${r.cooldown + 1} at most`, about: `Never within ${r.cooldown} transitions of the last one.` });
  if (r.theatrical) {
    const others = TYPE_IDS.filter((t) => t !== id && RECIPES[t].theatrical).map((t) => RECIPES[t].name);
    tags.push({ kind: 'rule', text: 'theatrical', about: `Never right after another theatrical move (${list(others)}).` });
  }
  const share = Object.values(shareByPhase(id)).filter((x) => x > 0);
  if (share.length && Math.max(...share) < RARE_SHARE) tags.push({ kind: 'rare', text: 'rare', about: `Under ${pct(RARE_SHARE)} of the show’s draws in every Phase, even for a pair that can play every type.` });
  const opens = PHASE_NAMES.filter((p) => (VARIETY.openers[p][id] ?? 0) > 0);
  if (opens.length) tags.push({ kind: 'opener', text: 'opens a round', about: `Also a build from silence (the round’s first Spin, after Hold music or a Celebration), in ${list(opens.map((p) => PHASE_WORDS[p]))}.` });
  return tags;
}
