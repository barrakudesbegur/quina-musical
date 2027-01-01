// «Guió de la nit»: the words of the presenters' running script, in Catalan, in one place: the dialog's parts
// (scriptBlocks; NightScript.svelte) and what the left column says by itself (sayNow; SayNow.svelte). The facts come
// from the live plan (logic/night-script.ts). Short lines, to read at a glance on stage. Every button it names is taken
// from strings.ts, so the script and the console can't disagree; a name in «» is drawn heavier.
import { quinaNumber, roundAt, roundTitle, type GamePlan } from '../../packages/ui/plan.ts';
import type { AutoNote } from './logic/night-schedule.ts';
import type { AnnounceMin, NightFacts, SayMoment, ScriptPart } from './logic/night-script.ts';
import { S } from './strings.ts';

/** One block of a part: numbered steps to do in order, or things to say or know. */
export interface ScriptBlock {
  title: string;
  kind: 'steps' | 'notes';
  lines: readonly string[];
}

const b = (label: string): string => `«${label}»`;
const { cluster, numpad, check, finale, interval, throws, cardsAdd, celebration } = S;
const FULL_BACK = `${b(cluster.back)}, mantingut`;
/** Where the sold cards are entered: the menu's card. The show keeps them all night, so only the two rounds of the
 *  special card ask for them (the user, 17 Dec 2026), each for its reason. */
const SOLD = {
  desgraciat: `Abans, al menú (☰), ${b(cardsAdd.title)}: escriviu els especials venuts i ${b(cardsAdd.add)}. És important: al més exacte possible.`,
  special: `Abans, al menú (☰), ${b(cardsAdd.title)}: actualitzeu els especials venuts. Molta gent compra el cartró a última hora.`,
};

export const SCRIPT = {
  title: S.menu.script,
  tabsLabel: 'Parts del guió',
  tabs: {
    welcome: 'Benvinguda',
    round: 'Cada quina',
    claim: 'Algú canta',
    talk: 'Parlar',
    break: 'Descans',
    desgraciat: 'Desgraciat',
    end: 'Final',
  } satisfies Record<ScriptPart, string>,
  /** The money-only sponsors to thank in a round: «Agraïu també · Quina 3». */
  thanks: (round: string) => `Agraïu també · ${round}`,
} as const;

// ---- what to say, shared by the dialog and the left column ------------------------------------------------------------
const EXPLAIN = 'Expliqueu a la sala';
const COLLECT = 'Normalment donem el premi de línia al moment. Els altres premis es recullen en marxar, ensenyant el cartró.';
const BAR = "Recordeu què hi ha a la barra, i que poden demanar amb l'app: els ho portem a la taula.";
const SAY_SONGS = 'Digueu en veu alta el nom de cada cançó que surt.';
const THROW = 'Animeu la sala fins que la cançó peta. Llavors, llenceu!';
/** The tablet is on about five hours: every Break is the moment to plug it in (the user, 17 Dec 2026). */
export const CHARGE = 'Poseu la tauleta a carregar.';
const SURPRISE = 'És una sorpresa: no ho digueu abans.';
const GOODBYE = ['Recordeu que cal ensenyar el cartró en marxar per recollir els premis pendents.', 'Agraïu els patrocinadors i acomiadeu-vos.'];

/** The doors' announcements: what each says, from the voice-overs' scripts (data/editions/2026.voices.md, D560), as key
 *  points. The phones mark a Line or a Quina (Admin's and the menu's switch), so the last one only says to shout it. */
export const ANNOUNCE = {
  title: 'Anuncis',
  /** With no start in the plan. */
  before: (min: number) => `${min} min abans`,
  /** Under the next one's time, before it and once it's due. */
  next: 'El pròxim',
  now: 'Ara!',
  done: `Ja els heu fet tots. Quan estigueu a punt, ${b(S.before.start)}.`,
  text: {
    60: 'Falta una hora. Ja podeu comprar els cartrons.',
    45: 'Falten 45 minuts. Escanegeu el QR i seguiu la quina des del mòbil.',
    30: 'Falten 30 minuts. La barra és oberta. També servim menjar durant la quina.',
    15: "Falten 15 minuts. Encara podeu comprar cartrons. Aneu seient, sense deixar seients buits entre grups. Obriu l'app i poseu-hi els cartrons.",
    5: "Falten 5 minuts. Aneu seient. Última oportunitat d'anar al lavabo.",
    3: "Falten 3 minuts. Com funciona l'app: s'obre amb el QR del cartró o de la taula; s'hi marca la cançó que sona; hi podeu afegir els vostres cartrons, veure l'horari i demanar a la barra. La línia i la quina, les heu de cridar vosaltres!",
  } satisfies Record<AnnounceMin, string>,
} as const;

/** At Quina 1's intro, the panel's views: how to play first, as they say it on stage. */
export const FIRST_INTRO = { label: 'Què es veu', play: 'Com es juga', thanks: 'Gràcies', prizes: 'Premis' } as const;

/** At the doors, the panel's two views. */
export const DOORS = { label: 'Què es veu', announce: ANNOUNCE.title, prizes: FIRST_INTRO.prizes } as const;

/** At the intro of the first Quina of the card's other side, over everything. */
export const turnCard = (side: string): string => `Que girin el cartró! Ara toca ${b(side)}.`;

/** The cards: what's printed on each side, as the Quines and the special rounds play them. */
const theCards = (facts: NightFacts | null): string[] =>
  facts
    ? [printedCard('Cartró normal', facts.sides.map((run) => run.name)), printedCard('Cartró especial', [facts.desgraciatSide, facts.specialSide])].flat()
    : [];

const howToPlay = (facts: NightFacts | null): string[] => [
  ...(facts ? [howMany(facts)] : []),
  ...theCards(facts),
  'Marqueu només amb blat de moro, mai amb retolador.',
  'Una fila de 4: crideu «Línia!». Tot el cartró: crideu «Quina!».',
  'Si no la crideu, la perdeu.',
  COLLECT,
  'Avisos de cançons amb la pantalla apagada\u00a0· Ajustos\u00a0→\u00a0Notificacions',
  BAR,
];

const howTheDesgraciatGoes = (facts: NightFacts | null): string[] => [
  `Es juga amb el cartró especial${facts?.desgraciatSide ? `, pel costat ${b(facts.desgraciatSide)}` : ''}.`,
  'Va al revés: tothom dret!',
  'Surt una cançó del vostre cartró? Seieu.',
  "Guanya l'últim dempeus. No hi ha línia.",
  "Quan en quedin pocs, pujaran a l'escenari.",
];

const howTheEspecialGoes = (facts: NightFacts | null): string[] => [
  ...(facts?.specialRules ?? []),
  ...(facts?.specialSide ? [`Es juga pel costat ${b(facts.specialSide)}.`] : []),
  'La resta, com les altres: línia i quina.',
];

/**
 * What the left column says at a moment, beside the buttons it has on screen, so no line explains those. Null: nothing
 * of its own (most Quines' intros: their prizes and whom to thank are enough). The doors have their
 * own panel: the announcements (ANNOUNCE).
 */
export function sayNow(moment: SayMoment, facts: NightFacts | null, plan: GamePlan | null): ScriptBlock | null {
  switch (moment.at) {
    case 'intro': {
      const { round } = moment;
      if (round.kind === 'desgraciat') return { title: EXPLAIN, kind: 'notes', lines: howTheDesgraciatGoes(facts) };
      if (round.kind === 'special') return { title: EXPLAIN, kind: 'notes', lines: howTheEspecialGoes(facts) };
      return plan && quinaNumber(round, plan.rounds) === 1 ? { title: 'Presenteu-vos i expliqueu com es juga', kind: 'notes', lines: howToPlay(facts) } : null;
    }
    case 'break': {
      const thrown = facts?.throws.some((t) => t.after.number === moment.after?.number);
      const sold = moment.next?.kind === 'desgraciat' ? [SOLD.desgraciat] : moment.next?.kind === 'special' ? [SOLD.special] : [];
      return { title: 'Al descans', kind: 'notes', lines: [...(thrown ? [`El llançament. ${SURPRISE}`, THROW] : []), 'Digueu a quina hora tornem.', ...sold, CHARGE] };
    }
    case 'goodbye':
      return { title: "Abans d'acabar", kind: 'notes', lines: GOODBYE };
    case 'after':
      return { title: 'Digueu a la sala', kind: 'notes', lines: [`${S.after.thanks} ${COLLECT}`] };
  }
}

/** The «Horari» tab's line about Auto: what it does with the songs and the next Break, or that it's off. */
export function autoText(note: AutoNote): string {
  const { hand, special, desgraciat, after, songs, same, nextBreak, spent } = S.hours.auto;
  if (note.kind === 'hand') return hand;
  if (note.own === 'special') return special;
  const how = note.songs;
  const words = note.own ? [desgraciat, how && after[how.kind](how.pct)] : [how ? songs[how.kind](how.pct) : same];
  return [...words, note.nextBreak && nextBreak(note.nextBreak.sec, note.nextBreak.afterLong), note.spent && spent].filter(Boolean).join(' ');
}

/** A part's blocks: the first one is the left column, the rest the right. `plan` names the throw's round. */
export function scriptBlocks(part: ScriptPart, facts: NightFacts | null, plan: GamePlan | null): ScriptBlock[] {
  switch (part) {
    case 'welcome':
      return [
        {
          title: 'Per començar',
          kind: 'steps',
          lines: [
            `Feu els anuncis. Amb ${b(cluster.announce)} sona la campaneta i la música baixa. Un altre toc i torna.`,
            `${b(S.before.start)}: sona la música d'introducció. Sortiu i presenteu-vos.`,
            'Expliqueu com es juga.',
            `${b(S.interval.prizes(roundTitle(roundAt(plan, 1), plan)))}: surt la quina, i els mòbils en veuen els premis.`,
          ],
        },
        { title: EXPLAIN, kind: 'notes', lines: howToPlay(facts) },
      ];
    case 'round':
      return [
        {
          title: 'Cada quina, pas a pas',
          kind: 'steps',
          lines: [
            'Llegiu tots els premis i qui els dona. Agraïu també els col·laboradors que surten a sota.',
            `${b(S.roundStart.shuffle)}: les cançons entren al bombo.`,
            `${b(cluster.next)}: gira i surt la primera cançó.`,
            'Digueu en veu alta el nom de cada cançó quan sona.',
            `Després van soles. Amb ${b(cluster.next)} les avanceu, i amb ${b(cluster.stay)} no avancen.`,
            `Doneu el vi i el fuet quan guanyin la línia. Premeu ${b(cluster.next)} per continuar.`,
            `Després de la quina: ${b(celebration.toInterval)}.`,
          ],
        },
        {
          title: 'Mentre sonen',
          kind: 'notes',
          lines: [
            SAY_SONGS,
            'Recordeu què es guanya: “a veure qui s\'ho emportarà…”.',
            'Sota la cançó que sona hi ha la que ve. Només la veieu vosaltres.',
          ],
        },
      ];
    case 'claim':
      return [
        {
          title: 'Han cridat',
          kind: 'steps',
          lines: [
            `Premeu ${b(cluster.claim)} de seguida. S’activa ${b(cluster.talk)}.`,
            'Demaneu el número del cartró i escriviu-lo. Feu arribar el micròfon a qui ha cantat.',
            'Pregunteu en veu alta: “Algú més?”. Si n\'hi ha, ↵ i l\'altre número.',
            `${b(numpad.submit([]))}: el cartró surt al projector.`,
            `Que digui cada títol en veu alta. Després de cada títol, premeu A o ${b(check.big.reveal)} una vegada.`,
            `Si és bo, crideu el resultat i premeu A per celebrar-ho. Si falla, premeu ${b(check.big.fail)}.`,
            `${b(cluster.next)} i la quina continua. Si era la quina, ${b(celebration.toInterval)}.`,
          ],
        },
        {
          title: 'Casos estranys',
          kind: 'notes',
          lines: [
            `Surt ${b(check.warnings.notSold)}: demaneu veure el cartró.`,
            `Ho heu de mirar a mà: ${b(check.review)} i decidiu vosaltres.`,
          ],
        },
      ];
    case 'talk':
      return [
        {
          title: 'Per parlar',
          kind: 'notes',
          lines: [
            `${b(cluster.talk)}: la música baixa i no surt cap cançó. Un altre toc i torna.`,
            `${b(cluster.pauseLevel)} (manteniu ${b(cluster.talk)}): per a més estona. Les pantalles diuen «Tornem de seguida». Un toc l'acaba.`,
            `${b(cluster.stay)}: la cançó segueix a tot volum i no en surt cap més. Per ballar. Un altre toc i s'acaba.`,
            `${b(cluster.suspense)} (manteniu ${b(cluster.stay)}): el bombo dubta. Deixeu-lo anar i surt la cançó.`,
          ],
        },
        {
          title: 'Us heu equivocat?',
          kind: 'notes',
          lines: [
            `${FULL_BACK}: desfà l'última cançó. Digueu a la sala que en tregui el blat de moro.`,
            `${b(cluster.next)} la torna a posar.`,
            `Comprovant un cartró, un toc a ${b(check.back)} treu l'última marca.`,
          ],
        },
        {
          title: 'Si falla la tauleta',
          kind: 'notes',
          lines: ['Aviseu el tècnic: tot es pot portar des del portàtil.'],
        },
      ];
    case 'break':
      return [
        {
          title: 'Al descans',
          kind: 'steps',
          lines: [
            `Digueu a quina hora tornem: ${b(interval.endsAt)}. Amb ${interval.step(-5)} i ${interval.step(5)} la canvieu.`,
            `${b(cluster.announce)} per avisar que tornem.`,
            `${b(interval.start)}: surt la quina següent, i els mòbils en veuen els premis.`,
            CHARGE,
          ],
        },
        {
          title: 'El llançament',
          kind: 'notes',
          lines: [
            ...(facts?.throws.map((t) => `Només al descans de després ${after(t.after, plan)} (${t.minutes} minuts).`) ?? []),
            SURPRISE,
            `${b(throws.names.throw.label)}: un toc i sona la cançó.`,
            THROW,
            `Un altre toc l'atura. Mantingut, torna ${b(throws.restart)}.`,
          ],
        },
      ];
    case 'desgraciat':
      return [
        {
          title: 'El Desgraciat, pas a pas',
          kind: 'steps',
          lines: [
            SOLD.desgraciat,
            `Llegiu els premis, ${b(S.roundStart.shuffle)} i ${b(cluster.next)}.`,
            `${b(S.tabs.standing)} diu quants en queden. Mireu també la sala: hi pot haver cartrons no venuts.`,
            `Quan en quedin entre 5 i 10: ${b(finale.start)} i feu-los pujar.`,
            'Toqueu o escriviu cada número i ↵.',
            `${b(finale.begin)} i ${b(cluster.next)}: a qui li surt la cançó, baixa.`,
            `Quan només en queda un: ${b(finale.celebrate)}. Després, ${b(celebration.toInterval)}.`,
          ],
        },
        { title: EXPLAIN, kind: 'notes', lines: howTheDesgraciatGoes(facts) },
      ];
    case 'end':
      return [
        {
          title: 'La Quina Especial',
          kind: 'notes',
          lines: [SOLD.special, ...howTheEspecialGoes(facts)],
        },
        {
          title: 'El final de la nit',
          kind: 'steps',
          lines: [
            ...GOODBYE,
            `${b(S.menu.end)}, mantingut.`,
            `Si la sala llença el blat de moro: ${b(throws.names.storm.label)}.`,
          ],
        },
      ];
  }
}

function howMany(facts: NightFacts): string {
  const extra = [facts.desgraciatSide !== null ? 'el Desgraciat' : null, facts.specialSide !== null ? "l'Especial" : null].filter((x) => x !== null);
  return `Juguem ${facts.quines} quines${extra.length === 2 ? ',' : extra.length ? ' i' : ''}${extra.length ? ` ${extra.join(' i ')}: ${facts.total}\u00a0en\u00a0total` : ''}.`;
}

/** «Cartró normal: per un costat, «Quines 1–5»; per l'altre, «Quines 6–10».» */
function printedCard(card: string, sides: readonly (string | null)[]): string[] {
  const [first, second] = sides.filter((side) => side !== null).map(b);
  if (!first) return [];
  return [second ? `${card}: per un costat, ${first}; per l'altre, ${second}.` : `${card}: pel costat ${first}.`];
}

/** «de la Quina 5», «del Desgraciat»: the round a break follows. */
function after(round: NightFacts['throws'][number]['after'], plan: GamePlan | null): string {
  if (round.kind === 'desgraciat') return 'del Desgraciat';
  return plan && quinaNumber(round, plan.rounds) !== null ? `de la ${roundTitle(round, plan)}` : "de l'Especial";
}
