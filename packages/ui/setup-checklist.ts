// The night's setup checklist (F1), one list for both places that show it (Q26, U278): the Mac app's
// Comprovacions › «Preparació» (ticked by hand) and the printed cheat sheet's «Abans de començar» (Admin › Xuleta).
// The same items, in APP_CHECKLIST's order, with the same words; only the paper adds its blanks to write on.
// «menú de la consola ›» names the console's menu, as both are read away from it (Q1, U253).
import { APP_CHECKLIST, type AppChecklistId } from '@quina/protocol';

export interface SetupCheck {
  text: string;
  /** What the printed sheet adds after the text, to write on («: ____»); the app has nothing to write on. */
  blank: string | null;
}

export const SETUP_CHECKS: Readonly<Record<AppChecklistId, SetupCheck>> = {
  hotspot: { text: "Apagada automàtica del punt d'accés (hotspot) desactivada", blank: null },
  charger: { text: "Mòbil del punt d'accés connectat al carregador", blank: null },
  backupPhone: { text: "Segon mòbil, d'una altra companyia, a punt com a punt d'accés de reserva", blank: null },
  autolock: { text: 'Bloqueig automàtic de la tauleta: mai', blank: null },
  reach: { text: "Portàtil i tauleta provats al punt d'accés de debò (es veuen l'un a l'altre)", blank: null },
  address: { text: "Adreça de la consola a la xarxa local apuntada, o el QR del portàtil a mà", blank: '____________' },
  resumeCode: {
    text: 'A cada barreja, codi de recuperació apuntat (menú de la consola › Recuperar el show) i guardat com la caixa dels cartrons',
    blank: 'Q__ ________',
  },
  tabletClicks: {
    text: 'Prova de so: els clics de la tauleta no se senten pels micròfons oberts (si se senten, menú de la consola › Sons de la tauleta)',
    blank: null,
  },
};

/** The whole list as the paper prints it, in APP_CHECKLIST's order, blanks included. */
export const printedSetupChecklist = (): string[] =>
  APP_CHECKLIST.map((id) => {
    const { text, blank } = SETUP_CHECKS[id];
    return blank ? `${text}: ${blank}` : text;
  });
