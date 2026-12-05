// Player-app settings an admin sets for every phone (D227): whether interface sounds start on (a player's own choice
// still wins) and the phones' «Avís» (the banner), with its on/off. This device keeps the last ones
// (data/player-settings-store.ts); Admin served from the cloud sends them to the phones (data/cloud-player-settings.ts:
// PUT /api/sounds and PUT /api/notice, which the public feed carries to every phone); served by the laptop it sends the
// «Avís» as the console's menu does (protocol `notice.set` through the relay and the laptop's cloud link), and keeps
// the sounds default here. Pure: the shape, its defaults, a check that never
// throws, and the bodies the cloud takes.

export interface PlayerSettings {
  /** Interface sounds on by default (the brief's default: on). */
  soundsOnByDefault: boolean;
  /** The message for every phone, kept while it is off. */
  banner: string;
  /** The message shows on the phones (and isn't empty). */
  bannerOn: boolean;
}

export const DEFAULT_PLAYER_SETTINGS: PlayerSettings = Object.freeze({ soundsOnByDefault: true, banner: '', bannerOn: false });
/** The message's limit: the cloud's (apps/cloud config `maxNoticeLength`, which refuses longer), so Admin never cuts what the cloud takes. */
export const BANNER_MAX_LENGTH = 200;

/** Read stored settings, falling back to the defaults field by field. */
export function readPlayerSettings(json: unknown): PlayerSettings {
  const rec = typeof json === 'object' && json !== null ? (json as Record<string, unknown>) : {};
  return {
    soundsOnByDefault: typeof rec.soundsOnByDefault === 'boolean' ? rec.soundsOnByDefault : DEFAULT_PLAYER_SETTINGS.soundsOnByDefault,
    banner: typeof rec.banner === 'string' ? rec.banner.slice(0, BANNER_MAX_LENGTH) : DEFAULT_PLAYER_SETTINGS.banner,
    bannerOn: typeof rec.bannerOn === 'boolean' ? rec.bannerOn : DEFAULT_PLAYER_SETTINGS.bannerOn,
  };
}

/** What every phone has now, as the cloud tells it (GET /api/notice `{ notice }`, GET /api/sounds `{ soundsDefault }`). */
export interface CloudPlayerSettings {
  notice: string | null;
  soundsDefault: boolean;
}

/** The cloud's two answers, checked; null when either isn't what the handlers send. Never throws. */
export function readCloudSettings(noticeJson: unknown, soundsJson: unknown): CloudPlayerSettings | null {
  const notice = typeof noticeJson === 'object' && noticeJson !== null ? (noticeJson as Record<string, unknown>).notice : undefined;
  const sounds = typeof soundsJson === 'object' && soundsJson !== null ? (soundsJson as Record<string, unknown>).soundsDefault : undefined;
  if (!(notice === null || typeof notice === 'string') || typeof sounds !== 'boolean') return null;
  return { notice, soundsDefault: sounds };
}

/**
 * The form's start (§9): what the phones have now wins over what this device last sent. A message on the phones is the
 * banner, switched on; none switches it off and keeps this device's last text, ready to send again.
 */
export function fromCloud(local: PlayerSettings, cloud: CloudPlayerSettings): PlayerSettings {
  return { ...fromNotice(local, cloud.notice), soundsOnByDefault: cloud.soundsDefault };
}

/** The same start from the phones' «Avís» alone (Admin served by the laptop hears it on the relay's `link.cloud`, not
 *  the sounds default): this device's sounds choice stays. */
export function fromNotice(local: PlayerSettings, notice: string | null): PlayerSettings {
  const text = notice?.slice(0, BANNER_MAX_LENGTH) ?? '';
  return { ...local, banner: text || local.banner, bannerOn: text !== '' };
}

/** PUT /api/notice's body: the trimmed message while it's on, else null (the phones show none). */
export function noticeBody(settings: PlayerSettings): { notice: string | null } {
  const text = settings.banner.trim().slice(0, BANNER_MAX_LENGTH);
  return { notice: settings.bannerOn && text ? text : null };
}

/** PUT /api/sounds's body. */
export const soundsBody = (settings: PlayerSettings): { soundsDefault: boolean } => ({ soundsDefault: settings.soundsOnByDefault });

/** Where a send to the phones is: nothing sent since the last edit, on its way, done, or refused (`status` 0: no
 * answer from the cloud). */
export type SendState = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent' } | { kind: 'failed'; status: number };
