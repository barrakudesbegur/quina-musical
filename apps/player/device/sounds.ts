// The phone's sounds, two kinds sharing one audio context and one switch (ANIMATIONS.md › Sound map; U184):
// - **game cues**, synthesised in WebAudio, for what the show does: short blips (under 200 ms; the celebration blip
//   0.8 s), quiet (−24 dBFS peak), never more than one at a time;
// - **touch sounds** (D206-D208), recorded clicks for this phone's own taps, from the trimmed sprite in
//   packages/ui/sounds/ (packages/ui/sounds/sprite-player.ts). A cue always wins: touches are skipped while one plays.
// Neither plays while the page is hidden, nor on the show laptop (D207: its output is the PA). ON by default (Admin
// may change the default; the player's own choice wins). Browsers start audio only after a user gesture, so
// `unlock()` runs on the first tap; that tap may be silent.
// Ordering's cues (apps/player/ordering/UX.md § 11.2) are synthesised the same way and called the same way
// (`sounds.play('paid')`), but the game's come first: an ordering cue that comes while a game cue sounds, or inside a
// window the game keeps (`quiet`, which the app sets: a landing's 1.5 s either side, your-song's flash, the Check's
// ribbon changing), waits for the quiet instead of being skipped (cue-wait.ts: `orderReady` up to 4 s, the others 1 s,
// then dropped), and a game cue that comes while an ordering cue sounds cuts it short.
import { PLAYER_CONFIG } from '../config.ts';
import type { Cue } from '../logic/feedback.ts';
import { CUE_PATIENCE_MS, cueStart, isOrderCue, type OrderCue, type QuietWindow } from './cue-wait.ts';
import { isShowLaptop, mayPlay } from '../../../packages/ui/sounds/logic.ts';
import { SpritePlayer, useAmbientAudioSession } from '../../../packages/ui/sounds/sprite-player.ts';
import { SPRITES } from '../../../packages/ui/sounds/sprites.ts';
import type { TouchSounds } from '../../../packages/ui/sounds/touch.ts';
import type { TouchClass, TouchVariant } from '../../../packages/ui/sounds/types.ts';
import spriteUrl from '../../../packages/ui/sounds/player.mp3?url';

/** The game cues ("cue" is the Shuffle's and the stand-up's blip; "added" a card saved on the pad). The drum is silent
 * (§8 Y4: the PA plays its clicks). */
export type GameBlip = Cue | 'cue' | 'added';

/** Every synthesised cue: the game's, and ordering's (which wait for the game's quiet). */
export type Blip = GameBlip | OrderCue;

export type { OrderCue, QuietWindow } from './cue-wait.ts';

/** A note: frequency (Hz), start and length (s) within the blip, waveform, the pitch it slides to (a glide), and its
 * share of the peak when it sounds with another (an overtone: the notes sounding together never pass the peak). */
type Note = [freq: number, at: number, len: number, wave?: OscillatorType, glideTo?: number | null, share?: number];

const CUE: Note[] = [[880, 0, 0.04]];

/** The Desgraciat's fall: a short descending two-note "bloop", each note sagging a little (180 ms in all). */
const FALL: Note[] = [
  [587, 0, 0.08, 'sine', 523],
  [392, 0.07, 0.11, 'sine', 330],
];

/** A note with a soft triangle an octave up at 20 % of it (the ready ding-dong's bell). */
const bell = (freq: number, at: number, len: number): Note[] => [
  [freq, at, len, 'sine', null, 1 / 1.2],
  [freq * 2, at, len, 'triangle', null, 0.2 / 1.2],
];

const BLIPS: Record<Blip, Note[]> = {
  cue: CUE,
  /** The Desgraciat round stands everyone up: the cue blip, once. */
  standUp: CUE,
  landing: [
    [520, 0, 0.05],
    [780, 0.04, 0.08],
  ],
  mark: [[300, 0, 0.06, 'triangle']],
  /** A card saved on «Afegir cartró» (`pad-saved`): two quiet rising notes, G5 then D6 (180 ms in all). */
  added: [
    [784, 0, 0.07],
    [1175, 0.07, 0.11],
  ],
  /** A card comes to one song from a Line or the Quina (`near-win`, 28 Nov): a soft rising two-note chime (190 ms). */
  nearWin: [
    [660, 0, 0.08],
    [990, 0.09, 0.1],
  ],
  /** The Desgraciat's fall. */
  fall: FALL,
  celebrate: [
    [523, 0, 0.12],
    [659, 0.12, 0.12],
    [784, 0.24, 0.12],
    [1047, 0.36, 0.44],
  ],
  // ---- ordering (UX.md § 11.2)
  /** A flying item lands in the cart bar (`add-fly`): one bright tick (40 ms). */
  cartLand: [[1320, 0, 0.04, 'triangle']],
  /** An order placed to pay at handover, at its number: `added`'s G5 → D6 (180 ms). */
  placed: [
    [784, 0, 0.07],
    [1175, 0.07, 0.11],
  ],
  /** «Pagada»: C6 E6 G6, a bright arpeggio (240 ms). */
  paid: [
    [1047, 0, 0.06],
    [1319, 0.06, 0.06],
    [1568, 0.12, 0.12],
  ],
  // The live order pill's events (UX.md § 5.3), each its own: the ones that ask for the player are bells and knocks,
  // the news softer and shorter. Repeated while an attention alert rings (every 10 s, then 30 s, up to 5 min).
  /** A pickup all ready: a doorbell's ding-dong, B5 → G5 (390 ms; with `celebrate` the only cue over 200 ms: the sound a
   *  player waits for). */
  orderReady: [...bell(988, 0, 0.16), ...bell(784, 0.17, 0.22)],
  /** Part of a pickup ready: the same doorbell, shorter (200 ms), so a part feels apart from the whole. */
  partReady: [...bell(988, 0, 0.09), ...bell(784, 0.1, 0.1)],
  /** Something ready a member will bring: one soft bell, D6 (160 ms): nothing to do yet. */
  deliveryReady: bell(1175, 0, 0.16),
  /** On its way (a member took it): a rising two-note chime, A5 → E6 (190 ms). */
  onTheWay: [...bell(880, 0, 0.07), ...bell(1319, 0.07, 0.12)],
  /** A pickup a member brings to the player instead (D497): the chime turned round, E6 → A5 → E6 (230 ms): it comes to you. */
  pickupBrought: [...bell(1319, 0, 0.06), ...bell(880, 0.06, 0.06), ...bell(1319, 0.12, 0.11)],
  /** Handed over (a part, or all of it): the soft cue blip (40 ms). */
  handedOver: CUE,
  /** A station undid «ready»: two soft falling notes, G5 → E5 (170 ms), the chime's «not yet». */
  backToMaking: [
    [784, 0, 0.07, 'triangle'],
    [659, 0.07, 0.1, 'triangle'],
  ],
  /** Cancelled or rejected by the bar: a low double knock, G4 twice sagging to D4 (180 ms). */
  orderGone: [
    [392, 0, 0.06, 'triangle', 294],
    [392, 0.11, 0.07, 'triangle', 294],
  ],
  /** Expired unpaid: the Desgraciat fall's notes (180 ms). */
  orderExpired: FALL,
  /** Ordering open again after a pause («Ja pots demanar!», `ordering-resumed`): the soft cue blip. */
  resumed: CUE,
};

/** How long a blip sounds, in s. */
export function blipLength(blip: Blip): number {
  return Math.max(0, ...BLIPS[blip].map(([, at, len]) => at + len));
}

type AudioContextCtor = new () => AudioContext;

export class Sounds implements TouchSounds {
  enabled = true;
  /** The windows the game keeps for itself, on the page's clock (Date.now()): the app sets it (cue-wait.ts). */
  quiet: () => readonly QuietWindow[] = () => [];
  private ctx: AudioContext | null = null;
  private busyUntil = 0;
  /** While an ordering cue sounds: its end (audio time), and its voices, which a game cue cuts short. */
  private orderUntil = 0;
  private orderVoices: { osc: OscillatorNode; gain: GainNode }[] = [];
  /** Ordering cues waiting for the quiet, in the order they came, each with its deadline (Date.now()). */
  private waiting: { cue: OrderCue; deadlineMs: number }[] = [];
  private waitTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly Ctor: AudioContextCtor | null;
  private readonly laptop: boolean;
  private readonly touch: SpritePlayer;

  constructor() {
    const legacy = typeof window === 'undefined' ? undefined : (window as Window & { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
    this.Ctor = typeof AudioContext !== 'undefined' ? AudioContext : (legacy ?? null);
    this.laptop = typeof location !== 'undefined' && isShowLaptop(location.hostname);
    this.touch = new SpritePlayer({
      url: spriteUrl,
      map: SPRITES.player,
      gate: () =>
        mayPlay({
          enabled: this.enabled,
          hidden: typeof document !== 'undefined' && document.hidden,
          showLaptop: this.laptop,
          ready: this.touch.ready,
          cueBusy: this.ctx !== null && this.ctx.currentTime < this.busyUntil,
        }),
    });
  }

  get supported(): boolean {
    return this.Ctor !== null;
  }

  /** Fetch the touch sounds' file once the page is idle (never on the show laptop, where nothing plays). */
  prefetch(): void {
    if (!this.laptop && this.Ctor) this.touch.prefetch();
  }

  /** Create or resume the audio context, and decode the touch sounds into it. Call from a user gesture (a tap). */
  unlock(): void {
    if (!this.Ctor || this.laptop) return;
    try {
      if (!this.ctx) {
        useAmbientAudioSession();
        this.ctx = new this.Ctor();
        void this.touch.attach(this.ctx);
      }
      if (this.ctx.state === 'suspended') void this.ctx.resume();
    } catch {
      this.ctx = null;
    }
  }

  /** A touch sound (packages/ui/sounds/touch.ts calls this for the delegate and the components). */
  play(cls: TouchClass, variant: TouchVariant): void;
  /** A cue: a game cue now (or skipped while another plays), an ordering cue when the game is quiet. */
  play(blip: Blip): void;
  play(what: TouchClass | Blip, variant?: TouchVariant): void {
    if (variant) {
      this.touch.play(this.ctx, what as TouchClass, variant);
      return;
    }
    if (isOrderCue(what)) this.wait(what);
    else this.cue(what as GameBlip);
  }

  /** Whether a cue may sound now: the switch, the page shown, an unlocked context, never the show laptop. */
  private audible(ctx: AudioContext | null): ctx is AudioContext {
    if (!this.enabled || this.laptop || !ctx || ctx.state !== 'running') return false;
    return !(typeof document !== 'undefined' && document.hidden);
  }

  private cue(blip: GameBlip): void {
    const ctx = this.ctx;
    if (!this.audible(ctx)) return;
    const now = ctx.currentTime;
    if (now < this.busyUntil) {
      // One at a time: a game cue that comes while another plays is simply skipped; an ordering cue gives way.
      if (now >= this.orderUntil) return;
      this.hush(ctx);
    }
    this.sound(ctx, BLIPS[blip]);
    this.orderVoices = [];
  }

  /** An ordering cue joins the line; it sounds when the game is quiet, or is dropped past its deadline. */
  private wait(cue: OrderCue): void {
    this.waiting.push({ cue, deadlineMs: Date.now() + CUE_PATIENCE_MS[cue] });
    this.pump();
  }

  private pump(): void {
    if (this.waitTimer !== null) return;
    const head = this.waiting[0];
    if (!head) return;
    const ctx = this.ctx;
    if (!this.audible(ctx)) {
      // Sounds off, the page hidden, or no tap yet: it's dropped (the screen still shows the moment).
      this.waiting.shift();
      this.pump();
      return;
    }
    const nowMs = Date.now();
    const gameBusy: QuietWindow = { fromMs: nowMs, toMs: nowMs + Math.max(0, this.busyUntil - ctx.currentTime) * 1000 };
    const start = cueStart(nowMs, blipLength(head.cue) * 1000, [gameBusy, ...this.quiet()], head.deadlineMs);
    if (start === null) {
      this.waiting.shift();
      this.pump();
      return;
    }
    if (start > nowMs) {
      this.waitTimer = setTimeout(() => {
        this.waitTimer = null;
        this.pump();
      }, start - nowMs);
      return;
    }
    this.waiting.shift();
    this.orderVoices = this.sound(ctx, BLIPS[head.cue]);
    this.orderUntil = this.busyUntil;
    this.pump();
  }

  /** An ordering cue cut short by a game cue: its voices fade out in 20 ms. */
  private hush(ctx: AudioContext): void {
    const now = ctx.currentTime;
    for (const { osc, gain } of this.orderVoices) {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0, now + 0.02);
      osc.stop(now + 0.03);
    }
    this.orderVoices = [];
    this.orderUntil = now;
    this.busyUntil = now;
  }

  /** Synthesise `notes` now; the cue's end is the busy time. */
  private sound(ctx: AudioContext, notes: readonly Note[]): { osc: OscillatorNode; gain: GainNode }[] {
    const now = ctx.currentTime;
    let end = now;
    const voices: { osc: OscillatorNode; gain: GainNode }[] = [];
    for (const [freq, at, len, wave = 'sine', glideTo, share = 1] of notes) {
      const start = now + at;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, start);
      if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, start + len);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(PLAYER_CONFIG.soundPeakGain * share, start + Math.min(0.01, len / 4));
      gain.gain.exponentialRampToValueAtTime(0.0001, start + len);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + len + 0.02);
      voices.push({ osc, gain });
      end = Math.max(end, start + len);
    }
    this.busyUntil = end;
    return voices;
  }
}
