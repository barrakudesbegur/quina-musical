// The remix styles, as data: a bar is 16 steps, a pattern one or more bars that repeat, and every note a chord tone, so a
// style knows nothing of the song it lands on. Digits are velocities in drum tracks (9 is full) and places in the chord in
// note tracks (the chord's tones going up from the track's lowest note: 0 the lowest one, 3 or so an octave over it).
import type { KickShape, StabShape } from './synth.ts';

export type DrumVoice = 'kick' | 'clap' | 'snare' | 'hat' | 'open' | 'ride';
export interface DrumTrack { voice: DrumVoice; steps: readonly string[]; gain: number }
export interface BassTrack {
  voice: 'offBass' | 'donk';
  /** Digits: 0 the bass note, 5 its fifth, 8 the octave. */
  steps: readonly string[];
  gain: number;
  /** The lowest MIDI note it plays, and how many steps each note holds. */
  low: number;
  hold: number;
  bright?: number;
}
export interface LeadTrack {
  voice: 'rave' | 'stab' | 'piano';
  /** Digits play that tone of the chord; `c` the whole chord. */
  steps: readonly string[];
  gain: number;
  low: number;
  hold: number;
  bright?: number;
  shape?: StabShape;
}
/** What a stretch of the remix plays. Each one is a step up the room feels. */
export interface Stage {
  drums: readonly DrumTrack[];
  bass?: BassTrack;
  leads?: readonly LeadTrack[];
  /** The song's own parts under it, linear gains (its drums are always out). */
  song: { vocals: number; other: number; bass: number };
  /** The singer, chopped, answers the lead. */
  chops?: boolean;
}
export interface Style {
  id: string;
  name: string;
  /** Beats per minute it wants: a song gets as close as its climb lets it (remix.ts). */
  bpm: number;
  kick: KickShape;
  /** How far the song dips under each kick: its voice, and the rest. */
  pump: { vocals: number; other: number };
  stages: readonly Stage[];
}

const FOUR = ['9...9...9...9...'];
const clap: DrumTrack = { voice: 'clap', steps: ['....9.......9...'], gain: 0.32 };
const open: DrumTrack = { voice: 'open', steps: ['..8...8...8...9.'], gain: 0.24 };
const hats: DrumTrack = { voice: 'hat', steps: ['6353735363537354'], gain: 0.17 };
const ride: DrumTrack = { voice: 'ride', steps: ['8...8...8...8...'], gain: 0.16 };

interface Parts {
  kick?: number;
  /** The bass as it comes in, under the lead, and at the peak. */
  bass: readonly [BassTrack, BassTrack, BassTrack];
  /** What sings when the singer leaves it to the synths, the first time and at the peak. */
  lead: readonly [readonly LeadTrack[], readonly LeadTrack[]];
  /** The chords under the voice when it comes back. */
  chords: readonly LeadTrack[];
}
/** The shape they share: the beat takes the song (2 bars), the bass drops (2), the singer leaves it to the lead (4), the voice comes
 * back over all of it (4), and the peak (4). Held on, the last two take turns. */
const shape = ({ kick = 0.5, bass, lead, chords }: Parts): Stage[] => {
  const beat: DrumTrack = { voice: 'kick', steps: FOUR, gain: kick };
  return [
    { drums: [beat, clap, open], song: { vocals: 1.1, other: 0.9, bass: 0.8 } },
    { drums: [beat, clap, open, hats], bass: bass[0], song: { vocals: 1.15, other: 0.9, bass: 0 } },
    { drums: [beat, clap, open, hats], bass: bass[1], leads: lead[0], song: { vocals: 0, other: 0.7, bass: 0 }, chops: true },
    { drums: [beat, clap, open, hats, ride], bass: bass[1], leads: chords, song: { vocals: 1.15, other: 0.75, bass: 0 } },
    { drums: [beat, clap, open, hats, ride], bass: bass[2], leads: lead[1], song: { vocals: 0, other: 0.55, bass: 0 }, chops: true },
  ];
};
const off = (steps: readonly string[], gain: number, more: Partial<BassTrack> = {}): BassTrack => ({ voice: 'offBass', steps, gain, low: 41, hold: 2, ...more });
const stab = (steps: readonly string[], gain: number, bright: number, more: Partial<LeadTrack> = {}): LeadTrack => ({ voice: 'stab', steps, gain, low: 53, hold: 2, shape: { bright, fall: 0.1, hall: 0.8 }, ...more });
const RUN = ['3123212331234323', '2312132123143212'];
const RIFF = ['3..3..2.3..4..3.', '3..3..2.3..2..1.', '3..3..2.3..4..5.', '5.4.3.2.3.2.1.2.'];

export const STYLES: readonly Style[] = [
  {
    // Bass on every off-beat and a lead that sings: what a Catalan village knows from its festa major.
    id: 'makina', name: 'Makina', bpm: 158, pump: { vocals: 0.8, other: 0.35 },
    kick: { end: 50, sweep: [{ hz: 170, ms: 22 }, { hz: 1100, ms: 3.2 }], hold: 0.06, fall: 0.14, drive: 3.2, click: 0.34, knock: 0.6 },
    stages: shape({
      bass: [off(['..0...0...0...0.'], 0.23), off(['..0...0...0...0.', '..0...0...0...05'], 0.23, { bright: 1.3 }), off(['..00..00..00..00', '..00..00..00..85'], 0.21, { hold: 1, bright: 1.8 })],
      lead: [
        [{ voice: 'rave', steps: RIFF, gain: 0.24, low: 56, hold: 2, bright: 3600 }, stab(['c..c..c.c..c..c.'], 0.17, 3800)],
        [{ voice: 'rave', steps: RUN, gain: 0.25, low: 56, hold: 1, bright: 5000 }, stab(['c..c..c.c..c..c.', 'c..c..c.c.c.c.c.'], 0.21, 6000)],
      ],
      chords: [stab(['c..c..c.c..c..c.'], 0.25, 5200)],
    }),
  },
  {
    // Faster and happier: rave piano in the holes of the beat.
    id: 'hardcore', name: 'Happy hardcore', bpm: 170, pump: { vocals: 0.8, other: 0.35 },
    kick: { end: 54, sweep: [{ hz: 210, ms: 20 }, { hz: 1300, ms: 3 }], hold: 0.06, fall: 0.11, drive: 4.5, click: 0.36, crunch: 0.2, knock: 0.6 },
    stages: shape({
      bass: [off(['..0...0...0...0.'], 0.21, { low: 43 }), off(['..0...0...0...0.'], 0.21, { low: 43, bright: 1.2 }), off(['..0...0...0...05'], 0.21, { low: 43, bright: 1.5 })],
      lead: [
        [{ voice: 'rave', steps: RIFF, gain: 0.21, low: 56, hold: 2, bright: 4200 }, { voice: 'piano', steps: ['c..c..c...c.c...', 'c..c..c...c.c.c.'], gain: 0.26, low: 55, hold: 3 }],
        [{ voice: 'rave', steps: RUN, gain: 0.23, low: 56, hold: 1, bright: 5600 }, { voice: 'piano', steps: ['c..c..c.c.c.c...', 'c..c..c.c.c.c.c.'], gain: 0.28, low: 55, hold: 3 }],
      ],
      chords: [{ voice: 'piano', steps: ['c..c..c...c.c...', 'c..c..c...c.c.c.'], gain: 0.3, low: 55, hold: 3 }],
    }),
  },
  {
    // The nineties everyone sings: octaves in the bass, piano off the beat, a round saw lead.
    id: 'eurodance', name: 'Eurodance', bpm: 142, pump: { vocals: 0.85, other: 0.45 },
    kick: { end: 49, sweep: [{ hz: 140, ms: 26 }, { hz: 900, ms: 3.5 }], hold: 0.06, fall: 0.15, drive: 2.6, click: 0.32, knock: 0.45 },
    stages: shape({
      bass: [off(['..0...0...0...08'], 0.22, { low: 40, bright: 0.9 }), off(['..08..08..08..08'], 0.21, { low: 40, hold: 1 }), off(['0.080.080.080.08'], 0.19, { low: 40, hold: 1, bright: 1.4 })],
      lead: [
        [{ voice: 'rave', steps: RIFF, gain: 0.23, low: 56, hold: 2, bright: 3000 }, { voice: 'piano', steps: ['..c...c...c..c..'], gain: 0.27, low: 55, hold: 3 }],
        [{ voice: 'rave', steps: RIFF, gain: 0.24, low: 56, hold: 2, bright: 4400 }, { voice: 'piano', steps: ['..c..c....c..c..', '..c..c....c.c.c.'], gain: 0.27, low: 55, hold: 3 }, stab(['c.......c.......'], 0.14, 4000, { hold: 7, shape: { bright: 3500, fall: 0.5, hall: 1.1 } })],
      ],
      chords: [{ voice: 'piano', steps: ['..c...c...c..c..'], gain: 0.31, low: 55, hold: 3 }],
    }),
  },
  {
    // A kick with a growl, the bass backwards behind it, long proud chords.
    id: 'hardstyle', name: 'Hardstyle', bpm: 150, pump: { vocals: 0.75, other: 0.25 },
    kick: { end: 52, sweep: [{ hz: 260, ms: 24 }, { hz: 1400, ms: 4 }], hold: 0.1, fall: 0.16, drive: 7, click: 0.28, crunch: 0.45, knock: 0.4 },
    stages: shape({
      kick: 0.46,
      bass: [off(['..00..00..00..00'], 0.19, { hold: 1, bright: 1.6 }), off(['..00..00..00..00'], 0.19, { hold: 1, bright: 1.8 }), off(['..00..00..00..08'], 0.19, { hold: 1, bright: 2 })],
      lead: [
        [{ voice: 'stab', steps: ['3...3..34...3...', '2...2..23...4...'], gain: 0.26, low: 60, hold: 4, shape: { bright: 5500, fall: 0.4, hall: 1.2 } }, stab(['c.......c.......'], 0.15, 3000, { hold: 7, shape: { bright: 3000, fall: 0.6, hall: 1.1 } })],
        [{ voice: 'stab', steps: ['3...3..34...5...', '4...4..43...2...'], gain: 0.28, low: 62, hold: 4, shape: { bright: 7000, fall: 0.4, hall: 1.2 } }, stab(['c...c...c...c...'], 0.17, 4000, { hold: 3 })],
      ],
      chords: [stab(['c...c..c....c...'], 0.2, 4500, { hold: 3 })],
    }),
  },
  {
    // The donk: a knock with a pitch, bouncing where the bass was. Nobody keeps a straight face.
    id: 'poky', name: 'Poky', bpm: 154, pump: { vocals: 0.85, other: 0.45 },
    kick: { end: 51, sweep: [{ hz: 160, ms: 20 }, { hz: 1000, ms: 3 }], hold: 0.055, fall: 0.12, drive: 3, click: 0.34, knock: 0.55 },
    stages: shape({
      bass: [
        { voice: 'donk', steps: ['..0...0...0...0.'], gain: 0.3, low: 53, hold: 2 },
        { voice: 'donk', steps: ['..0...0...0..00.', '..0...0..00...85'], gain: 0.3, low: 53, hold: 2 },
        { voice: 'donk', steps: ['..0..00...0..00.', '..0..00..00..085'], gain: 0.31, low: 53, hold: 2 },
      ],
      lead: [
        [{ voice: 'rave', steps: RIFF, gain: 0.23, low: 56, hold: 2, bright: 3800 }, stab(['c..c..c.....c...'], 0.17, 4200)],
        [{ voice: 'rave', steps: RUN, gain: 0.24, low: 56, hold: 1, bright: 5200 }, stab(['c..c..c.c..c..c.'], 0.2, 5500)],
      ],
      chords: [stab(['c..c..c.....c...'], 0.2, 5000)],
    }),
  },
];
