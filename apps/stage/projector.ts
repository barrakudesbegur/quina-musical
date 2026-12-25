// The projector page's own parts (D348, D349, D355), around the stage: the drum drawn in the stage's band from the
// engine's `drum` snapshots (each re-solved, packages/rules/drum-motion.ts `load`, so it lands on the same tile at the
// same time as the engine), the clock against the relay's (round trips, `clock.ping`), this screen's delay, «Identifica»
// and the calibration flash. Display only: it never sends a command.
//
// Times: the show's are sound-out epoch ms on the laptop's clock. The page reads that clock as its own plus the round
// trips' offset (packages/rules/time.ts RoundTripClock) and draws at that clock minus its delay (`relay.screens`,
// positive = the picture later, D372): each snapshot is taken when the picture reaches the moment it was sent, so the
// drum shows what the engine's did, that much later. A new delay is taken only while the drum stands still or as a new
// motion starts, never mid-Spin. The flash ignores that rule: it is the calibration, so the delay just typed shows at
// once.
import { PROTOCOL_VERSION, readClockPong, readRelayIdentify, readRelayScreens, type ClockPing, type DrumSnapshot, type IncomingEvent, type ScreenDelay } from '@quina/protocol';
import { DrumMotion, type DrumSpin } from '../../packages/rules/drum-motion.ts';
import { RoundTripClock } from '../../packages/rules/time.ts';
import type { ShowClient } from '../../packages/ui/client/show-client.ts';
import { DrumView, fillDrumBand, type DrumCard } from './render/drum.ts';
import { h } from './render/dom.ts';
import type { DrumPose } from './model/song-dance.ts';
import { PROJECTOR } from './config.ts';
import './projector.css';

/** A landing as this page drew it (`?measure=1`): when its frame came against when it was due. */
export interface LandingFrame {
  screenId: string;
  targetId: number | null;
  restId: number | undefined;
  /** The engine's landing, sound-out epoch ms. */
  landMs: number;
  /** This screen's delay then. */
  delayMs: number;
  /** The show clock at the frame that drew it. */
  frameMs: number;
  /** frameMs − (landMs + delayMs): how late that frame was (a frame's length at most, at 60 Hz 16.7 ms). */
  lateMs: number;
  /** Cards between the wheel and its rest at the landing (render/drum.ts). */
  offCenterAtT: number;
}

/** A calibration flash as this page drew it. */
export interface FlashFrame {
  screenId: string;
  atMs: number;
  delayMs: number;
  frameMs: number;
  lateMs: number;
}

export interface ProjectorOptions {
  /** This screen's client id, `screen-N`. */
  screenId: string;
  /** Its name until the Mac app says («Projector N»). */
  defaultName: string;
  client: ShowClient;
  reducedMotion: boolean;
  /** `?measure=1`: log each landing's and flash's frame. */
  measure: boolean;
}

/** This page's clock, epoch ms with sub-ms steps (the relay's is the same kind, relay/clock-ping.ts). */
const pageMs = (): number => performance.timeOrigin + performance.now();

/** The drum's clock in seconds from a fixed epoch near now, so its sums keep their precision. */
const BASE_MS = Math.floor(performance.timeOrigin);
const toDrumSec = (ms: number): number => (ms - BASE_MS) / 1000;

/** A card on this page's drum: its cover only (the stage names a song only from its landing). */
export const cardOf = (id: number): DrumCard => ({ id, title: '', artist: '', cover: `/covers/${id}.jpg` });

export class Projector {
  readonly screenId: string;
  readonly landings: LandingFrame[] = [];
  readonly flashes: FlashFrame[] = [];
  private readonly clock = new RoundTripClock(PROJECTOR.clock.keep);
  private readonly motion: DrumMotion<DrumCard>;
  /** Drawn once the stage gives it its band (`drawIn`). */
  private drum: DrumView | null = null;
  private readonly reducedMotion: boolean;
  private readonly client: ShowClient;
  private readonly measure: boolean;
  private readonly identifyEl: HTMLElement;
  private readonly identifyName: HTMLElement;
  private readonly flashEl: HTMLElement;
  private screens: ScreenDelay[] = [];
  /** The snapshots heard and not yet drawn: each is taken when the picture reaches its `atMs`. */
  private pending: DrumSnapshot[] = [];
  private readonly defaultName: string;
  /** The delay the drum is drawn with, and the one the Mac app gave last. */
  private appliedDelayMs = 0;
  private identifyUntilMs: number | null = null;
  /** The flash due (show clock) and when it ends. */
  private flash: { atMs: number; dueMs: number; endMs: number; shown: boolean } | null = null;
  private frameShowMs = 0;
  /** A motion this page took after its landing was due (it joined late): its landing is no frame of ours to log. */
  private joinedLate: DrumSpin | null = null;
  private pingId = 0;
  /** Pings sent since the last pong. The cloud answers none while the laptop's link is away (it has no show clock), so
   * after a burst's worth with no answer the page pings only every PROJECTOR.clock.unansweredEveryMs until a pong comes. */
  private unanswered = 0;
  private pingTimer: ReturnType<typeof setTimeout> | null = null;
  private frame = 0;
  private readonly offs: (() => void)[] = [];

  constructor({ screenId, defaultName, client, reducedMotion, measure }: ProjectorOptions) {
    this.screenId = screenId;
    this.defaultName = defaultName;
    this.client = client;
    this.measure = measure;
    this.reducedMotion = reducedMotion;
    this.motion = new DrumMotion<DrumCard>({ reducedMotion });
    this.identifyName = h('p', 'projector-identify__name');
    this.identifyEl = h('div', { class: 'projector-identify', hidden: true, attrs: { role: 'status' } }, this.identifyName);
    this.flashEl = h('div', { class: 'projector-flash', hidden: true, attrs: { 'aria-hidden': 'true' } });
    document.body.append(this.identifyEl, this.flashEl);
    this.offs.push(
      client.on((event) => this.onEvent(event)),
      client.bus.on((message, { local }) => {
        if (!local) this.onRelay(message);
      }),
    );
    this.ping();
  }

  /** Draw the drum in the stage's band (`StageHandle.drumSlot`), from now on every frame. */
  drawIn(band: HTMLElement): void {
    const holder = h('div', 'drum-band');
    band.append(holder);
    this.drum = new DrumView({ ...fillDrumBand(holder), motion: this.motion, reducedMotion: this.reducedMotion, onLand: (spin) => this.landed(spin) });
    this.drum.sync();
    this.loop();
  }

  /** The drum's dance, from the stage. */
  pose(pose: DrumPose | null): void {
    if (this.drum) this.drum.pose = pose;
  }

  /** The show clock now (the laptop's, epoch ms). */
  now(): number {
    return this.clock.now(pageMs());
  }

  /** The show clock as this screen draws it now: its delay later. The stage's scenes follow it too. */
  drawNow(): number {
    return this.now() - this.appliedDelayMs;
  }

  /** This screen's delay as the Mac app last gave it (0 until it does). */
  get delayMs(): number {
    return this.screens.find((s) => s.id === this.screenId)?.delayMs ?? 0;
  }

  /** The best round trip to the relay so far (debugging and the measure log). */
  get clockInfo(): { samples: number; rttMs: number | null; offsetMs: number } {
    return { samples: this.clock.count, rttMs: this.clock.best?.rttMs ?? null, offsetMs: this.clock.offsetMs };
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    if (this.pingTimer) clearTimeout(this.pingTimer);
    for (const off of this.offs.splice(0)) off();
    this.identifyEl.remove();
    this.flashEl.remove();
  }

  // ------------------------------------------------------------------------------------------- input
  private onEvent(event: IncomingEvent): void {
    if (event.type === 'drum') {
      this.pending.push(event);
    } else if (event.type === 'calibrate.tick' && event.screenId === this.screenId) {
      this.flash = { atMs: event.atMs, dueMs: event.atMs + this.delayMs, endMs: event.atMs + this.delayMs + PROJECTOR.flashMs, shown: false };
    }
  }

  private onRelay(message: unknown): void {
    const pong = readClockPong(message);
    if (pong) {
      const slowed = this.unanswered >= PROJECTOR.clock.burst;
      this.unanswered = 0;
      this.clock.add(pong.sentMs, pong.relayMs, pageMs());
      // The first pong after the unanswered wait (the link is back): the next ping at the usual cadence from now, a
      // burst while the clock has few round trips, not at the end of the 10 s wait.
      if (slowed) this.nextPing();
      return;
    }
    const screens = readRelayScreens(message);
    if (screens) {
      this.screens = screens;
      if (!this.motion.spin) this.appliedDelayMs = this.delayMs;
      return;
    }
    const identify = readRelayIdentify(message);
    if (identify && identify.screenId === this.screenId) this.identifyUntilMs = identify.untilMs;
  }

  /**
   * Round trips to the relay: a quick burst until there are a few, then one now and then (the clock may drift). The
   * burst only while pongs come back: a projector page on the cloud with the link away used to ping every 120 ms for as
   * long as it stayed open (its clock never got its samples), about 1,500 GameRoom requests an hour (the cloud review
   * after the 30 Nov outage). After a burst's worth with no pong it pings every 10 s: every message to the cloud is
   * billed (20 make a request) and nothing comes back until the link does. A ping that wasn't sent (the socket down)
   * costs nothing and waits for no answer. The relay on the LAN answers every one, so there it never slows.
   */
  private ping(): void {
    const message: ClockPing = { v: PROTOCOL_VERSION, type: 'clock.ping', id: ++this.pingId, sentMs: pageMs() };
    if (this.client.bus.sendRemote(message)) this.unanswered++;
    this.nextPing();
  }

  /** The next ping, from now: every 10 s while pings go unanswered, else the burst until the clock has its round
   * trips, then every 2 s. */
  private nextPing(): void {
    const { burst, burstEveryMs, everyMs, unansweredEveryMs } = PROJECTOR.clock;
    if (this.pingTimer) clearTimeout(this.pingTimer);
    const waitMs = this.unanswered >= burst ? unansweredEveryMs : this.clock.count < burst ? burstEveryMs : everyMs;
    this.pingTimer = setTimeout(() => this.ping(), waitMs);
  }

  // ------------------------------------------------------------------------------------------ render
  private loop(): void {
    this.frame = requestAnimationFrame((ts) => {
      this.step(performance.timeOrigin + ts);
      this.loop();
    });
  }

  /** One frame at `framePageMs` (the frame's time on this page's clock). */
  private step(framePageMs: number): void {
    const show = this.clock.now(framePageMs);
    if (!this.motion.spin) this.appliedDelayMs = this.delayMs;
    while (this.pending.length && this.pending[0]!.atMs <= show - this.appliedDelayMs) {
      const snapshot = this.pending.shift()!;
      // A new motion starts with the delay given last (never one changed mid-Spin).
      if (snapshot.motion) this.appliedDelayMs = this.delayMs;
      this.motion.load(snapshot, cardOf, toDrumSec);
      if (snapshot.motion && snapshot.motion.landMs + this.appliedDelayMs < show) this.joinedLate = this.motion.spin;
      this.drum?.sync();
    }
    this.frameShowMs = show;
    this.drum?.render(toDrumSec(show - this.appliedDelayMs));

    const identifying = this.identifyUntilMs !== null && show < this.identifyUntilMs;
    if (identifying) this.identifyName.textContent = this.screens.find((s) => s.id === this.screenId)?.name ?? this.defaultName;
    if (this.identifyEl.hidden === identifying) this.identifyEl.hidden = !identifying;
    if (!identifying) this.identifyUntilMs = null;

    const flash = this.flash;
    if (flash && show >= flash.dueMs && !flash.shown) {
      flash.shown = true;
      this.flashEl.hidden = false;
      if (this.measure) this.log('flash', this.flashes, { screenId: this.screenId, atMs: flash.atMs, delayMs: flash.dueMs - flash.atMs, frameMs: show, lateMs: show - flash.dueMs });
    }
    if (flash && show >= flash.endMs) {
      this.flashEl.hidden = true;
      this.flash = null;
    }
  }

  private landed(spin: DrumSpin): void {
    if (!this.measure || spin.kind !== 'spin' || spin === this.joinedLate) return;
    const landing = this.drum?.lastLanding;
    const landMs = spin.landAt * 1000 + BASE_MS;
    this.log('landing', this.landings, {
      screenId: this.screenId,
      targetId: spin.targetId,
      restId: landing?.restId,
      landMs,
      delayMs: this.appliedDelayMs,
      frameMs: this.frameShowMs,
      lateMs: this.frameShowMs - (landMs + this.appliedDelayMs),
      offCenterAtT: landing?.offCenterAtT ?? 0,
    });
  }

  private log<T>(what: string, list: T[], entry: T): void {
    list.push(entry);
    console.info(`[projector] ${what}`, JSON.stringify(entry));
  }
}
