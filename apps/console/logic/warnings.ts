// A hint about initial setup shouldn't interrupt play. A problem with equipment in use should.
export type WarningTarget = 'entered' | 'connections' | 'equipment';
export type WarningLevel = 'urgent' | 'warning';
export interface ConsoleWarning {
  target: WarningTarget;
  level: WarningLevel;
  icon: 'wifi' | 'ticket' | 'wii-remote';
  label: string;
  short: string;
  detail: string;
  action: string;
  duringPlay: boolean;
}

export function consoleWarnings(cards: string, remote: string, network: string, testMode: boolean): ConsoleWarning[] {
  const list: ConsoleWarning[] = [];
  if (network) {
    const cloud = network === 'cloud', locked = network === 'locked';
    const label = cloud ? 'Sense núvol' : locked ? 'So blocat' : 'Sense portàtil';
    list.push({
      target: 'connections', icon: 'wifi', level: cloud ? 'warning' : 'urgent',
      label, short: cloud ? 'Sense núvol' : locked ? 'So blocat' : 'Sense Mac',
      detail: cloud ? 'Sense núvol · El so local continua' : locked ? 'Desbloca el so al Mac' : 'Sense portàtil · Controls del joc desactivats',
      action: 'Connexions', duringPlay: !cloud || !testMode,
    });
  }
  if (cards) {
    const round = cards !== 'empty';
    list.push({
      target: 'entered', icon: 'ticket', level: round ? 'urgent' : 'warning',
      label: round ? 'Cap cartró vàlid' : 'Cap cartró en joc', short: round ? '0 vàlids' : '0 cartrons',
      detail: round ? 'Cap cartró vàlid per a aquesta ronda' : 'Cap cartró en joc',
      action: 'Afegeix cartrons', duringPlay: round,
    });
  }
  if (remote) {
    const lost = remote === 'lost', battery = remote === 'battery', drops = remote === 'drops';
    list.push({
      target: 'equipment', icon: 'wii-remote', level: lost ? 'urgent' : 'warning',
      label: battery ? 'Wii · Poca bateria' : drops ? 'Wii · Talls' : lost ? 'Wii · Connexió perduda' : 'Wii desconnectada',
      short: battery ? 'Piles Wii' : drops ? 'Talls Wii' : lost ? 'Wii perduda' : 'Sense Wii',
      detail: battery ? 'Wii · Bateria baixa' : drops ? 'Wii · Connexió inestable' : lost ? 'S’ha perdut el comandament Wii' : 'Comandament desconnectat',
      action: 'Comandament', duringPlay: remote !== 'missing',
    });
  }
  return list;
}
