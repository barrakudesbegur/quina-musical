// «Guió de la nit»: the words of the presenters' running script, in Catalan, in one place: the dialog's parts
// (scriptBlocks; NightScript.svelte) and what the left column says by itself (sayNow; SayNow.svelte). The facts come
// from the live plan (logic/night-script.ts). Short lines, to read at a glance on stage. Every button it names is taken
// from strings.ts, so the script and the console can't disagree; a name in «» is drawn heavier.
import { quinaNumber, roundTitle, type GamePlan } from '../../packages/ui/plan.ts';
import type { NightFacts, SayMoment, ScriptPart, SideRun } from './logic/night-script.ts';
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
/** Where the sold cards are entered: the menu's card. */
const SOLD = (what: string): string => `Al menú (☰), ${b(cardsAdd.title)}: escriviu ${what} i ${b(cardsAdd.add)}.`;

const quines = ({ from, to }: SideRun): string => (from === to ? `Quina\u00a0${from}` : `Quines\u00a0${from}–${to}`);
/** «cara 2», never split over two lines. */
const cara = (side: number): string => `cara\u00a0${side}`;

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
const COLLECT = 'Els premis es recullen en marxar, ensenyant el cartró.';
const BAR = 'Recordeu què hi ha a la barra.';
const TURN = (side: number): string => `que girin el cartró, ${cara(side)}.`;
const THROW = 'Animeu la sala fins que la cançó peta. Llavors, llenceu!';
const GOODBYE = ['Digueu com es recullen els premis: en marxar, ensenyant el cartró.', 'Agraïu els patrocinadors i acomiadeu-vos.'];

/** The cards: how many Quines, and which side each plays. */
const theCards = (facts: NightFacts | null): string[] =>
  facts
    ? [...(facts.sides.length ? [`Cartró normal: ${facts.sides.map((run) => `${cara(run.side)}, ${quines(run)}`).join('; ')}.`] : []), ...specialCard(facts)]
    : [];

const howToPlay = (facts: NightFacts | null, plan: GamePlan | null): string[] => [
  ...(facts ? [howMany(facts)] : []),
  ...theCards(facts),
  'Marqueu només amb blat de moro, mai amb retolador.',
  'Una fila de 4: crideu «Línia!». Tot el cartró: crideu «Quina!».',
  'Si la teniu i no la crideu, ningú us avisarà.',
  ...(facts?.throws.map((t) => `Llançament: al descans de després ${after(t.after, plan)}.`) ?? []),
  COLLECT,
  BAR,
];

const howTheDesgraciatGoes = (facts: NightFacts | null): string[] => [
  `Es juga amb el cartró especial${facts?.desgraciatSide ? `, ${cara(facts.desgraciatSide)}` : ''}.`,
  'Va al revés: tothom dret!',
  'Surt una cançó del vostre cartró? Seieu.',
  "Guanya l'últim dempeus. No hi ha línia.",
];

const howTheEspecialGoes = (facts: NightFacts | null): string[] => [
  ...(facts?.specialRules ?? []),
  ...(facts?.specialSide ? [`Juga la ${cara(facts.specialSide)} del cartró especial.`] : []),
  'La resta, com les altres: línia i quina.',
];

/**
 * What the left column says at a moment, beside the buttons it has on screen, so no line explains those. Null: nothing
 * of its own (most Quines' intros: their prizes and whom to thank are enough).
 */
export function sayNow(moment: SayMoment, facts: NightFacts | null, plan: GamePlan | null): ScriptBlock | null {
  switch (moment.at) {
    case 'doors':
      return {
        title: 'Mentre entra la gent',
        kind: 'notes',
        lines: ['Aviseu quant falta i que comprin els cartrons.', ...theCards(facts), BAR],
      };
    case 'intro': {
      const { round } = moment;
      if (round.kind === 'desgraciat') return { title: EXPLAIN, kind: 'notes', lines: howTheDesgraciatGoes(facts) };
      if (round.kind === 'special') return { title: EXPLAIN, kind: 'notes', lines: howTheEspecialGoes(facts) };
      const quina = plan ? quinaNumber(round, plan.rounds) : null;
      if (quina === 1) return { title: 'Presenteu-vos i expliqueu com es juga', kind: 'notes', lines: howToPlay(facts, plan) };
      const turned = facts?.sides.slice(1).find((run) => run.from === quina);
      return turned ? { title: EXPLAIN, kind: 'notes', lines: [`Ara toca ${TURN(turned.side)}`] } : null;
    }
    case 'break': {
      const thrown = facts?.throws.some((t) => t.after.number === moment.after?.number);
      return { title: 'Al descans', kind: 'notes', lines: [...(thrown ? [`Llançament: ${THROW.charAt(0).toLowerCase()}${THROW.slice(1)}`] : []), 'Digueu a quina hora tornem.', SOLD('els venuts')] };
    }
    case 'goodbye':
      return { title: "Abans d'acabar", kind: 'notes', lines: GOODBYE };
    case 'after':
      return { title: 'Digueu a la sala', kind: 'notes', lines: [`${S.after.thanks} ${COLLECT}`] };
  }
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
            `${b(cluster.announce)}: sona la campaneta i la música baixa. Aviseu que comencem.`,
            `${b(S.before.start)}: sona la música de la Quina 1. Sortiu i presenteu-vos.`,
            'Expliqueu com es juga.',
            `Seguiu amb la Quina 1: la pestanya ${b(SCRIPT.tabs.round)}.`,
          ],
        },
        { title: EXPLAIN, kind: 'notes', lines: howToPlay(facts, plan) },
      ];
    case 'round':
      return [
        {
          title: 'Cada quina, pas a pas',
          kind: 'steps',
          lines: [
            SOLD('els venuts (1-180)'),
            'Llegiu tots els premis i qui els dona.',
            `${b(S.roundStart.shuffle)}: les cançons entren al bombo.`,
            `${b(cluster.next)}: gira i surt la primera. Digueu-ne el títol quan s'atura.`,
            `Després van soles. Amb ${b(cluster.next)} les avanceu.`,
            `Després de la línia: ${b(cluster.next)} i la quina continua.`,
            `Després de la quina: ${b(celebration.toInterval)}.`,
          ],
        },
        {
          title: 'Mentre sonen',
          kind: 'notes',
          lines: [
            'Recordeu què es guanya: “a veure qui s\'ho emportarà…”.',
            'Sota la cançó que sona hi ha la que ve. Només la veieu vosaltres.',
            ...(facts?.sides.slice(1).map((run) => `A la Quina ${run.from}: ${TURN(run.side)}`) ?? []),
          ],
        },
      ];
    case 'claim':
      return [
        {
          title: 'Han cridat',
          kind: 'steps',
          lines: [
            `${b(cluster.claim)} de seguida: ja no surt cap cançó més.`,
            'Escriviu el número del cartró.',
            'Pregunteu en veu alta: “Algú més?”. Si n\'hi ha, ↵ i l\'altre número.',
            `${b(numpad.submit([]))}: el cartró surt al projector.`,
            `${b(check.big.reveal)}: una cançó a cada toc. Mantingut, ${b(check.big.strip)}.`,
            `És bo: ${b(check.big.celebrate)}. No ho és: ${b(check.big.fail)}.`,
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
            `${b(cluster.announce)} per avisar: sona la campaneta i la música baixa. Un altre toc i torna.`,
            `${b(interval.start)}: surt la quina següent, i els mòbils en veuen els premis.`,
          ],
        },
        {
          title: 'El llançament',
          kind: 'notes',
          lines: [
            ...(facts?.throws.map((t) => `Només al descans de després ${after(t.after, plan)} (${t.minutes} minuts).`) ?? []),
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
            SOLD('els especials venuts'),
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
          lines: [SOLD('els especials venuts'), ...howTheEspecialGoes(facts)],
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

function specialCard(facts: NightFacts): string[] {
  const uses = [
    facts.desgraciatSide !== null ? `${cara(facts.desgraciatSide)}, el\u00a0Desgraciat` : null,
    facts.specialSide !== null ? `${cara(facts.specialSide)}, l'Especial` : null,
  ].filter((x) => x !== null);
  return uses.length ? [`Cartró especial: ${uses.join('; ')}.`] : [];
}

/** «de la Quina 5», «del Desgraciat»: the round a break follows. */
function after(round: NightFacts['throws'][number]['after'], plan: GamePlan | null): string {
  if (round.kind === 'desgraciat') return 'del Desgraciat';
  return plan && quinaNumber(round, plan.rounds) !== null ? `de la ${roundTitle(round, plan)}` : "de l'Especial";
}
