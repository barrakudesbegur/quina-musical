// The night's intro music: which track opens the Welcome and which introduces each round
// (data/repertoires/<edition>/intro-music.json, which tools/prep/hold.py copies into data/out/hold/index.json as
// `introMusic`, so it ships with the music). A track is named by its file's stem in data/media/intro/. A round is named by
// its place in the plan (`RoundPlan.number`: the Desgraciat and the Especial count too), so moving a round keeps the
// place's track. Pure: the show engine picks with it, and the laptop's checks read it.

/** An intro that has music of its own: the Welcome, or a round's by its place in the plan. */
export type IntroMoment = 'welcome' | number;

export interface IntroMusic {
  welcome: string | null;
  /** Round → track. A round with none gets one that no intro names (pickIntroTrack). */
  rounds: Readonly<Record<number, string>>;
}

export const NO_INTRO_MUSIC: IntroMusic = Object.freeze({ welcome: null, rounds: Object.freeze({}) });

const nameOf = (value: unknown): string | null => (typeof value === 'string' && value ? value : null);

/** The mapping in the prepared index (`introMusic`); none, or anything else there, names no track. */
export function introMusicOf(index: unknown): IntroMusic {
  const raw = typeof index === 'object' && index !== null && 'introMusic' in index ? index.introMusic : null;
  if (typeof raw !== 'object' || raw === null) return NO_INTRO_MUSIC;
  const rounds = 'rounds' in raw && typeof raw.rounds === 'object' && raw.rounds !== null ? Object.entries(raw.rounds) : [];
  return {
    welcome: 'welcome' in raw ? nameOf(raw.welcome) : null,
    rounds: Object.fromEntries(rounds.flatMap(([round, name]) => (nameOf(name) && Number.isInteger(Number(round)) ? [[Number(round), String(name)]] : []))),
  };
}

/** The track an intro names, or null. */
export const introTrackName = (music: IntroMusic, moment: IntroMoment): string | null => (moment === 'welcome' ? music.welcome : (music.rounds[moment] ?? null));

/** Every track some intro names, once each. */
export const namedIntroTracks = (music: IntroMusic): string[] => [...new Set([...(music.welcome ? [music.welcome] : []), ...Object.values(music.rounds)])];

/**
 * The track of `tracks` (the prepared intro tracks) an intro plays: the one it names; for an intro that names none, or one
 * that isn't there, one at random that no intro names and that wasn't the last heard. With none left, any but the last
 * heard, so two intros in a row never share one while there is another. Null with no tracks at all.
 */
export function pickIntroTrack(music: IntroMusic, moment: IntroMoment, tracks: readonly string[], { last = null, random }: { last?: string | null; random: () => number }): string | null {
  const own = introTrackName(music, moment);
  if (own !== null && tracks.includes(own)) return own;
  const named = new Set(namedIntroTracks(music));
  const fresh = tracks.filter((name) => name !== last);
  const from = [fresh.filter((name) => !named.has(name)), fresh, tracks].find((list) => list.length > 0);
  return from?.[Math.floor(random() * from.length)] ?? null;
}
