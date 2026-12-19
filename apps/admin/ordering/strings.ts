// The «Comandes» panel's words (D401, D403, D404), in Catalan, informal and short. Round names come from ui/plan.ts
// (roundTitle), card type names from card-types.json, times from rules/time.ts (formatClock).
import type { ComandesEnvironment, SecretKind } from '../../cloud/src/ordering/secrets.ts';
import type { ApiTarget, LinkField } from './logic.ts';

/** comandes's environments, as the choice and the status line name them. */
const ENVIRONMENT_NAMES = { production: 'Producció', staging: 'Proves' } as const satisfies Record<ComandesEnvironment, string>;

/** comandes's event statuses by name (an unknown one shows as comandes spells it). */
const EVENT_STATUSES: Readonly<Partial<Record<string, string>>> = { draft: 'Esborrany', open: 'Obert', closed: 'Tancat' };

export const C = {
  title: 'Comandes',
  notCloud: 'Només des de l’Admin del núvol.',
  loading: 'Carregant…',
  loadFailed: (status: number) => (status === 0 ? 'El núvol no respon.' : `El núvol ha respost amb un error (${String(status)}).`),
  retry: 'Torna-ho a provar',

  game: (gameId: string) => `Partida: ${gameId}`,
  noGame: 'Encara no hi ha cap partida: serà l’enllaç de la primera.',

  link: {
    title: 'Enllaç d’aquesta partida',
    help: 'Una partida nova comença amb el de l’anterior.',
    enabled: 'Comandes actives',
    enabledNote: 'Apagat: els mòbils no mostren la barra i no es toquen els cartrons.',
    save: 'Desa',
    saving: 'Desant…',
    saved: 'Desat',
    unchanged: 'Sense canvis',
    failed: (status: number) => (status === 0 ? 'No s’ha desat: el núvol no respon.' : `No s’ha desat (${String(status)}).`),
    refused: 'No s’ha desat: revisa els camps en vermell.',
    /** Which comandes: its environments, and the local mock (only where the cloud takes it). */
    target: 'Entorn',
    targets: { ...ENVIRONMENT_NAMES, local: 'Local' } satisfies Record<ApiTarget, string>,
    fields: {
      localApiBase: 'Adreça local',
      clientKey: 'Clau de client',
      eventId: 'Esdeveniment',
      normal: 'Cartró normal',
      especial: 'Cartró especial',
    } satisfies Record<LinkField, string>,
    hints: {
      localApiBase: 'http://localhost:8710/v1: el simulador',
      clientKey: 'cpk_…: la pública, mai la csk_',
      eventId: 'evt_…: l’«Assaig» o el de la Quina',
      normal: 'ent_…: l’entrada del menú',
      especial: 'ent_…: l’entrada del menú',
    } satisfies Record<LinkField, string>,
    errors: {
      localApiBase: 'Ha de ser http a localhost o 127.0.0.1.',
      clientKey: 'Ha de ser cpk_ i 32 lletres o xifres.',
      eventId: 'Ha de ser evt_ i 26 lletres o xifres.',
      normal: 'Ha de ser ent_ i 26 lletres o xifres.',
      especial: 'Ha de ser ent_ i 26 lletres o xifres.',
    } satisfies Record<LinkField, string>,
  },

  /** The saved link's comandes environment (its apiBase's host) and whether the cloud has each of its secrets. */
  environment: {
    title: 'Entorn',
    names: ENVIRONMENT_NAMES,
    /** What each secret is for. */
    uses: { secretKey: 'Cartrons', webhookSecret: 'Webhooks', proofKey: 'Avisos' } satisfies Record<SecretKind, string>,
    set: 'Posat',
    missing: 'Falta',
  },

  /** The phones' /ordering.json is behind the link (D1 refused the GameRoom's copy; it retries every 30 s). */
  mirrorBehind: 'Els mòbils encara no ho veuen: reintentant',

  /** The pickers of comandes's environments: events and card entries by name. */
  picker: {
    event: 'Esdeveniment',
    choose: 'Tria’n un',
    loading: 'Carregant de comandes…',
    failed: (error: string) => `comandes no ha respost: ${error}`,
    none: 'No n’hi ha cap',
    retry: 'Torna-ho a carregar',
    statuses: EVENT_STATUSES,
  },

  event: {
    ok: (name: string) => `${name}: obert a comandes, els mòbils poden demanar.`,
    draft: (name: string) => `${name} és un esborrany a comandes: els mòbils veuen «La barra encara no ha obert». Obre’l a comandes.`,
    closed: (name: string) => `${name} està tancat a comandes: els mòbils no hi poden demanar.`,
    paused: (name: string) => `${name} és obert, però les comandes de clients estan pausades a comandes.`,
    failed: (error: string) => `No s’ha pogut comprovar l’esdeveniment: ${error}`,
  },

  now: {
    title: 'Ara',
    playing: (round: string) => `En joc: ${round}`,
    between: (round: string) => `Entre quines · ve la ${round}`,
    noneLeft: 'No queda cap quina',
    over: 'La nit s’ha acabat',
    noWindows: 'Sense pla, no es pot calcular.',
  },

  entry: {
    price: 'Preu',
    priceFor: (round: string) => `per a la ${round}`,
    noPrice: '—',
    state: 'Venda',
    onSale: 'A la venda',
    /** Off sale to everyone, staff included (a card's last round, and after it). */
    offSale: 'No es ven',
    /** Off sale to the players' phones only, while a round of its type is on: the staff still sell it (D496). */
    offPhones: 'No es ven als mòbils: la barra sí',
    sync: 'A comandes',
    off: 'Enllaç apagat',
    pending: 'Pendent d’enviar',
    sent: (time: string) => `Enviat a les ${time}`,
    failed: (time: string, error: string) => `Error a les ${time}: ${error}`,
    retryAt: (time: string) => `Ho torna a provar a les ${time}`,
    needsPerson: 'No ho torna a provar sol: revisa l’enllaç',
  },

  problems: {
    noPlan: 'No hi ha pla al núvol: no s’envia res.',
    noSecretKey: (name: string) => `Falta el secret ${name} al núvol: no s’envia res.`,
    cardTypes: 'No s’ha pogut llegir card-types.json: només s’envia la disponibilitat.',
    noPrice: (name: string) => `card-types.json no té preu del ${name}: se n’envia només la disponibilitat.`,
  },

  sync: {
    now: 'Sincronitza ara',
    syncing: 'Enviant…',
    done: 'Enviat',
    failed: (status: number) => (status === 0 ? 'El núvol no respon.' : `No s’ha pogut (${String(status)}).`),
  },
} as const;
