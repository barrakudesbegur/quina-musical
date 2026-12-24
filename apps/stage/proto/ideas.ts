// PROTOTYPE, NOT FOR MERGING: the projector's beat ideas, drawn by one frame loop over the real scenes
// (`/projector/?demo=proto&idea=<name>&t0=<epoch ms>&grid=[[ms,bpm,beats]…]`, `&today=1` without the idea).
// tools/beat-ideas/ records them. A shipped version would be CSS loops on the shared pulse, as `bulb-beat` is.
import NIGHT_PLAN from '../../../data/editions/2026.plan.json' with { type: 'json' };
import type { GamePlan } from '../../../packages/ui/plan.ts';
import { ShowClient } from '../../../packages/ui/client/show-client.ts';
import { DemoTransport } from '../../../packages/ui/client/demo.ts';
import { bulbPulseCss } from '../../../packages/rules/beat-glide.ts';
import { STAGE } from '../config.ts';
import { garlandLook } from '../model/garland.ts';
import { Garland } from '../render/garland.ts';
import { mountStage, type StageHandle } from '../stage.ts';
import { Projector } from '../projector.ts';
import { cardTransform, shadeAt } from '../model/drum-look.ts';
import { CARDS, CURRENT, NEXT, REST } from './fixture.ts';
import { GRID, IDEA, T0, TODAY, back, beatAt, clamp, easeOut, hit, jump, mix, smooth, type BeatAt } from './beat.ts';
import './ideas.css';

const $ = <T extends HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const all = (sel: string) => [...document.querySelectorAll<HTMLElement>(sel)];
const params = new URLSearchParams(location.search);

export function mountIdea(root: HTMLElement): { stage: StageHandle; projector: Projector } {
  const client = new ShowClient({ role: 'drum', clientId: 'screen-1', token: null, transport: new DemoTransport('proto') });
  const projector = new Projector({ screenId: 'screen-1', defaultName: 'Projector 1', client, reducedMotion: false, measure: false });
  const plan = NIGHT_PLAN as unknown as GamePlan;
  const stage = mountStage(root, { projector: { client, now: () => projector.drawNow() } }, { planStore: { load: () => plan, save() {}, subscribe: () => () => {} }, cardPricesUrl: params.get('prices') });
  projector.drawIn(stage.drumSlot);
  client.start();
  // Every number a check reads: the value each idea moves, per frame.
  const probe: Record<string, number> = {};
  Object.assign(window, { quinaProbe: probe });
  if (!TODAY && IDEA) run(projector, probe);
  return { stage, projector };
}

function run(projector: Projector, probe: Record<string, number>): void {
  const idea = IDEAS[IDEA!];
  if (!idea) return;
  const step = idea(projector, probe);
  // Just before the drum draws, so the covers and the pieces round them are of the same frame.
  const drum = projector.drum!;
  const render = drum.render.bind(drum);
  drum.render = (audible) => {
    const now = projector.drawNow();
    step(beatAt(now), now - T0);
    render(audible);
  };
}

type Step = (b: BeatAt, t: number) => void;
type Idea = (projector: Projector, probe: Record<string, number>) => Step;
const px = (v: number) => `${v.toFixed(2)}px`;
/** One board px of the drum's band on this screen. */
const unit = () => ($('.drum-band')?.clientHeight ?? 560) / 560;

/** The gold window's wave: a copy of its ring that grows out of it. */
function waves(count: number): HTMLElement[] {
  const cover = $('.stage__drum-cover')!;
  return Array.from({ length: count }, () => {
    const el = document.createElement('div');
    el.className = 'proto-wave';
    cover.after(el); // over the drum's band and not cut by it, under the title
    return el;
  });
}
const wave = (el: HTMLElement, u: number, reach: number, strength: number) => {
  el.style.scale = String(mix(1, reach, easeOut(u)));
  el.style.opacity = u <= 0 || u >= 1 ? '0' : String(strength * (1 - u) ** 1.4);
};

const IDEAS: Record<string, Idea> = {
  /** 1 · The window beats like a loudspeaker: the cover and its gold window swell on each beat; the bar's first also
   * sends a wave out. */
  window: (_p, probe) => {
    const [ring] = waves(1);
    return (b) => {
      const reticle = $('.reticle');
      const card = $('.drum .card.is-selected');
      const k = hit(b.phase);
      const strongNext = b.phase > 0.88 ? (b.inBar + 1) % 4 === 0 : b.inBar === 0;
      const amp = strongNext ? 1 : 0.5;
      probe.v = k * amp;
      if (reticle) reticle.style.scale = String(1 + 0.075 * k * amp);
      if (card) card.style.scale = String(1 + 0.06 * k * amp);
      wave(ring!, b.inBar === 0 || b.inBar === 1 ? (b.inBar + b.phase) / 1.6 : 1, 1.55, 0.85);
    };
  },

  /** 2 · The drum dances as hot as the round is: at rest, warm: the covers beside the window rock with the beat; very hot:
   * every other cover also jumps. */
  dance: (p, probe) => {
    const hotAt = Number(params.get('heatAt') ?? 1e9);
    let u = 0;
    let state: BeatAt | null = null;
    let level = 0;
    p.drum!.proto = {
      card: (_id, offset) => {
        if (!state) return null;
        const k = Math.round(offset);
        // The covers beside the window tip like heads: one side, then the other, arriving on the beat.
        const side = (n: number) => (n % 2 === 0 ? 1 : -1);
        const n = Math.floor(state.n + 1e-6);
        const swing = mix(side(n - 1), side(n), back(clamp(state.phase / 0.42), 1.4));
        const away = Math.min(1, Math.abs(k));
        const tip = away * swing * mix(3.2, 6, level);
        // Very hot: alternate covers off the floor, landing on the beat, the window's too, lower.
        const up = (((k % 2) + 2) % 2 === (n % 2 + 2) % 2 ? 1 : 0) * jump(state.phase) * level * (k === 0 ? 14 : 46);
        if (k === 1) probe.v = tip / 6;
        return { transform: `${cardTransform(offset)} translateY(${(-up * u).toFixed(2)}px) rotateZ(${tip.toFixed(3)}deg)`, shade: shadeAt(offset) * mix(1, 0.75, level) };
      },
    };
    return (b, t) => {
      u = unit();
      state = b;
      level = smooth((t - hotAt + 400) / 800);
    };
  },

  /** 3 · The landing knocks the drum: on the song's first beat the window hits, a wave runs out through the covers beside
   * it, and it echoes, smaller, on the next three beats. */
  landing: (p, probe) => {
    const rings = waves(1);
    const land = GRID[1]![0];
    let since = -1;
    let beatMs = 500;
    let u = 1;
    /** What the echoes add at `x` beats since the landing. */
    const knock = (x: number) => [1, 0.5, 0.32, 0.2].reduce((sum, a, i) => {
      const s = x - i;
      return s <= 0 ? sum : sum + a * Math.exp(-3.6 * s) * Math.min(1, s * 9) * 1.25;
    }, 0);
    p.drum!.proto = {
      card: (_id, offset) => {
        if (since < 0 || since > 5200 || Math.abs(offset - Math.round(offset)) > 0.2) return null;
        const k = Math.round(offset);
        if (k === 0) return null;
        const v = knock(since / beatMs - (Math.abs(k) - 1) * 0.17);
        const push = Math.sign(k) * v * 0.34;
        return { transform: `${cardTransform(offset + push)} translateY(${(-v * 34 * u).toFixed(2)}px) rotateZ(${(Math.sign(k) * v * 9).toFixed(2)}deg)`, shade: Math.max(0, shadeAt(offset) - v * 0.35) };
      },
    };
    return (_b, t) => {
      u = unit();
      since = t - land;
      beatMs = 60_000 / GRID[1]![1];
      const v = since < 0 ? 0 : [1, 0.5, 0.32, 0.2].reduce((sum, a, i) => sum + (since / beatMs >= i ? a * Math.exp(-3.4 * (since / beatMs - i)) : 0), 0);
      probe.v = v;
      const reticle = $('.reticle');
      const card = $('.drum .card.is-selected');
      if (reticle) reticle.style.scale = String(1 + 0.13 * v);
      if (card) card.style.scale = String(1 + 0.11 * v);
      wave(rings[0]!, since < 0 ? 1 : since / (beatMs * 1.1), 1.9, 1);
    };
  },

  /** 4 · Every four bars the title does the wave: its letters jump one after another across the phrase's first bar. */
  title: (_p, probe) => {
    let made = '';
    let pairs: HTMLElement[][] = [];
    const build = (title: HTMLElement) => {
      const text = title.textContent ?? '';
      if (!text || text === made) return;
      made = text;
      const layer = (cls: string) => {
        const el = document.createElement('span');
        el.className = `proto-title ${cls}`;
        const letters = [...text].map((c) => {
          const s = document.createElement('span');
          s.textContent = c;
          return s;
        });
        el.append(...letters);
        return { el, letters };
      };
      const under = layer('proto-title--under');
      const over = layer('proto-title--over');
      title.dataset.proto = '';
      title.replaceChildren(under.el, over.el);
      pairs = under.letters.map((l, i) => [l, over.letters[i]!]);
    };
    return (b) => {
      const title = $('.play__title');
      if (title && title.dataset.proto === undefined) build(title);
      const inPhrase = ((b.n % 16) + 16) % 16;
      let top = 0;
      pairs.forEach((pair, i) => {
        // The first letter leaves on the phrase's first beat, the last lands on its fifth: the next bar's downbeat.
        const at = (i / Math.max(1, pairs.length - 1)) * 3;
        const x = clamp(inPhrase - at);
        const y = jump(x) * 34;
        top = Math.max(top, y);
        for (const s of pair) {
          s.style.translate = `0 ${px(-y)}`;
          s.style.rotate = `${(Math.sin(x * Math.PI * 2) * -5).toFixed(2)}deg`;
        }
      });
      probe.v = top / 34;
    };
  },

  /** 5 · The round's sponsors slap on with the intro's song: one on every beat, the last two together, then the round's
   * name answers on the bar. */
  intro: (_p, probe) => (b) => {
    const stickers = all('.round-start__collage .sticker-collage__sticker').sort((a, c) => Number(a.style.getPropertyValue('--order')) - Number(c.style.getPropertyValue('--order')));
    const first = 4;
    let v = 0;
    stickers.forEach((el, i) => {
      const x = (b.n - (first + i)) * b.beatMs;
      el.style.animation = 'none';
      // The touch is on the beat: it comes down over the 90 ms before.
      const down = clamp((x + 90) / 90);
      const settle = x < 0 ? 0 : Math.exp(-x / 95) * Math.cos(x / 34);
      const s = x < 0 ? mix(1.75, 1, down * down) : 1 - 0.1 * (x < 0 ? 0 : Math.exp(-x / 90) * Math.sin(x / 32));
      const tilt = el.style.getPropertyValue('--tilt');
      el.style.opacity = String(clamp((x + 90) / 50));
      el.style.scale = String(s);
      el.style.rotate = `calc(${tilt} + ${((1 - down) * 14 + 3 * settle * (x >= 0 ? 1 : 0)).toFixed(2)}deg)`;
      if (x >= 0) v = Math.max(v, Math.exp(-x / 120));
      // Its neighbours feel it: every sticker already on gives a little with each new one.
      if (x > 400 && b.n < first + stickers.length) el.style.scale = String(1 - 0.02 * hit(b.phase, 0.05, 3));
    });
    probe.v = v;
    const title = $('.round-start__title');
    if (title && title.firstElementChild instanceof HTMLElement) {
      const done = b.n >= first + stickers.length;
      const k = hit(b.phase, 0.12, 2.4) * (done ? (b.phase > 0.88 ? (b.inBar + 1) % 4 === 0 : b.inBar === 0) ? 1 : 0 : 0);
      title.firstElementChild.style.scale = String(1 + 0.09 * k);
    }
  },

  /** 6 · The Celebration's crowd: the sponsors' stickers rock from side to side in two halves, against each other, and the
   * shout's letters take turns to jump. */
  celebration: (_p, probe) => {
    let letters: HTMLElement[][] = [];
    return (b, t) => {
      const text = $('.shout__text');
      if (text && !letters.length && text.textContent) {
        const chars = [...text.textContent];
        const layer = (cls: string) => {
          const el = document.createElement('span');
          el.className = `proto-title ${cls}`;
          const spans = chars.map((c) => Object.assign(document.createElement('span'), { textContent: c }));
          el.append(...spans);
          return { el, spans };
        };
        const under = layer('proto-title--under');
        const over = layer('proto-title--over');
        text.dataset.proto = '';
        text.replaceChildren(under.el, over.el);
        letters = under.spans.map((s, i) => [s, over.spans[i]!]);
      }
      const shoutAt = Number(params.get('shoutAt') ?? 0);
      const start = Math.ceil(((t0Beat(shoutAt + 700)) / 4)) * 4;
      const live = b.n >= start - 0.001;
      const n = Math.floor(b.n + 1e-6);
      letters.forEach((pair, i) => {
        const turn = live && ((n % letters.length) + letters.length) % letters.length === i;
        const y = turn ? jump(b.phase) * 58 : 0;
        for (const s of pair) s.style.translate = `0 ${px(-y)}`;
      });
      const side = (k: number) => (k % 2 === 0 ? 1 : -1);
      const from = live && n > start ? side(n - 1) : 0;
      const swing = live ? mix(from, side(n), back(clamp(b.phase / 0.5), 1.3)) : 0;
      probe.v = Math.abs(swing);
      all('.celebration__collage .sticker-collage__sticker').forEach((el, i) => {
        // Each page's stickers slap on as today; then they join.
        el.dataset.seen ??= String(t);
        if (t < Number(el.dataset.seen) + 1900) return;
        el.style.animation = 'none';
        el.style.rotate = `calc(var(--tilt) + ${(swing * side(i) * 5.5).toFixed(2)}deg)`;
        el.style.translate = `0 ${px(-jump(b.phase) * (side(i) === side(n) ? 20 : 0))}`;
      });
    };
  },

  /** 16 · The Welcome (the first intro's opening screen: the night's name alone for minutes): the round's garland hangs over it
   * with its bulbs on the beat, and every four bars the name does the wave. The screen itself is a stand-in here. */
  welcome: (_p, probe) => {
    const garland = new Garland(STAGE.garland);
    let pairs: HTMLElement[][] = [];
    return (b) => {
      const scene = $('.scene--roundStart');
      const title = $('.round-start__title');
      const name = title?.firstElementChild;
      if (!scene || !title || !(name instanceof HTMLElement) || scene.hidden) return;
      if (!pairs.length) {
        scene.classList.add('proto-welcome');
        scene.prepend(garland.root);
        const layer = (cls: string) => {
          const el = document.createElement('span');
          el.className = `proto-title ${cls}`;
          const spans = [...NIGHT_PLAN.title].map((c) => Object.assign(document.createElement('span'), { textContent: c }));
          el.append(...spans);
          return { el, spans };
        };
        const under = layer('proto-title--under');
        const over = layer('proto-title--over');
        // Its own element: the scene writes the round's name again on every update.
        const own = document.createElement('span');
        own.dataset.proto = '';
        own.append(under.el, over.el);
        name.style.display = 'none';
        title.append(own);
        pairs = under.spans.map((x, i) => [x, over.spans[i]!]);
        garland.pulse(bulbPulseCss({ phase: b.n, rate: 1 / b.beatMs }, performance.now()));
      }
      garland.paint(garlandLook(0.35), T0);
      const inPhrase = ((b.n % 16) + 16) % 16;
      let first = 0;
      pairs.forEach((pair, i) => {
        const x = clamp(inPhrase - (i / (pairs.length - 1)) * 3);
        const y = jump(x);
        if (i === 0) first = y;
        for (const el of pair) {
          el.style.translate = `0 ${px(-y * 64)}`;
          el.style.rotate = `${(Math.sin(x * Math.PI * 2) * -6).toFixed(2)}deg`;
        }
      });
      probe.v = first;
    };
  },

  /** 7 · The Break's stadium wave: every two bars, a wave of jumps crosses the sponsors' wall in one bar. */
  break: (_p, probe) => (b) => {
    const inPair = ((b.n % 8) + 8) % 8;
    const wide = innerWidth;
    let v = 0;
    for (const el of all('.sticker-wall__sticker')) {
      const box = el.getBoundingClientRect();
      if (box.right < -200 || box.left > wide + 200) continue;
      // The front reaches a quarter of the screen on each beat; a sticker is highest as it passes.
      const x = (box.left + box.width / 2) / wide;
      const u = clamp((inPair - x * 4) / 1.1 + 0.5);
      const up = Math.sin(u * Math.PI) ** 2;
      el.style.translate = `0 ${px(-up * 58)}`;
      el.style.transform = `rotate(${(Math.sin(u * Math.PI * 2) * -7).toFixed(2)}deg) scale(${(1 + 0.1 * up).toFixed(3)})`;
      if (Math.abs(x - 0.5) < 0.09) v = Math.max(v, up);
    }
    probe.v = v;
  },

  /** 8 · The finalists' ninos dance in line: they all step to the same side on each beat and jump together on the bar. */
  finale: (_p, probe) => (b) => {
    const n = Math.floor(b.n + 1e-6);
    const side = (k: number) => (k % 2 === 0 ? 1 : -1);
    const swing = mix(side(n - 1), side(n), back(clamp(b.phase / 0.45), 1.5));
    const fly = b.inBar === 3 ? jump(b.phase) : 0;
    const land = b.inBar === 0 ? Math.exp(-7 * b.phase) : 0;
    probe.v = Math.abs(swing);
    for (const slot of all('.finale__slot')) {
      const hop = slot.querySelector<HTMLElement>('.finale__hop');
      if (!hop || slot.dataset.fate !== 'up') continue;
      hop.style.transformOrigin = '50% 100%';
      hop.style.rotate = `${(swing * 7).toFixed(2)}deg`;
      hop.style.translate = `${px(swing * 7)} ${px(-fly * 58)}`;
      hop.style.scale = `${(1 + 0.09 * land).toFixed(3)} ${(1 - 0.12 * land + 0.05 * fly).toFixed(3)}`;
    }
  },

  // ---- the drum in a Suspense ------------------------------------------------------------------------------------------
  march: (p, probe) => march(p, probe),
  trio: (p, probe) => trio(p, probe),
  windup: (p, probe) => windup(p, probe),
};

const t0Beat = (ms: number) => (ms - GRID[0]![0]) / (60_000 / GRID[0]![1]);
/** The landing, in beats from the clip's zero. */
const landBeat = () => beatAt(T0 + GRID.at(-1)![0]).n;
const target = () => CARDS.filter((id) => id !== CURRENT).indexOf(NEXT);

/** The «?» under the drum beats with the build instead of breathing by itself. */
function question(b: BeatAt, size: number): void {
  const q = $('.play__suspense');
  if (!q) return;
  q.style.animation = 'none';
  q.style.scale = String(1 + size * hit(b.phase));
}

/** After the landing every Suspense idea ends the same: the window's knock (idea 3's), on the song's first beat. */
function landed(ring: HTMLElement, b: BeatAt, land: number): number {
  const x = b.n - land;
  const v = x < 0 ? 0 : Math.exp(-3.4 * x);
  const reticle = $('.reticle');
  const card = $('.drum .card.is-selected');
  if (x >= 0) {
    if (reticle) reticle.style.scale = String(1 + 0.15 * v);
    if (card) card.style.scale = String(1 + 0.13 * v);
  }
  wave(ring, x < 0 ? 1 : x / 1.1, 1.9, 1);
  return v;
}

/** S1 · One cover a beat: three steps and a jump on the spot, the other way every bar, twice as fast in the second half,
 * a run in the roll, the landing. */
function march(p: Projector, probe: Record<string, number>): Step {
  const [ring] = waves(1);
  const land = landBeat();
  const end = target();
  /** The steps: [beat it arrives, cards moved]. */
  const steps: [number, number][] = [];
  const claps: number[] = [];
  const half = Math.round((land - 4) / 2);
  for (let bar = 0; bar * 4 < half; bar++) {
    const way = bar % 2 === 0 ? 1 : -1;
    for (const i of [0, 1, 2]) steps.push([bar * 4 + i, way]);
    claps.push(bar * 4 + 3);
  }
  for (let bar = 0; half + bar * 4 < land - 4; bar++) {
    const way = bar % 2 === 0 ? 1 : -1;
    for (let i = 0; i < 6; i++) steps.push([half + bar * 4 + i * 0.5, way]);
    claps.push(half + bar * 4 + 3, half + bar * 4 + 3.5);
  }
  // The roll's run: sixteenths, onto the landing song.
  const before = steps.reduce((s, [, d]) => s + d, 0);
  const run = 15;
  for (let i = 0; i < run; i++) steps.push([land - 3.5 + i * 0.25, 1]);
  const start = end - before - run;
  const width = (beat: number) => (beat >= land - 4 ? 0.24 : beat >= half ? 0.34 : 0.46);
  const at = (n: number) => steps.reduce((s, [beat, d]) => s + d * back(clamp((n - beat + width(beat)) / width(beat)), 1.1), start);
  let now: BeatAt = beatAt(T0);
  let hop = 0;
  p.drum!.proto = {
    position: () => {
      if (now.n < -1) return null;
      const here = Math.min(now.n, land);
      const pos = at(here);
      return { position: pos, velocity: (at(here) - at(here - 0.02)) / (0.02 * now.beatMs / 1000) };
    },
    card: (_id, offset) => {
      const k = Math.abs(Math.round(offset));
      const v = hop * (k <= 2 ? 1 : 0.6);
      return { transform: `${cardTransform(offset)} translateY(${(-v * 40 * unit()).toFixed(2)}px)`, shade: Math.max(0, shadeAt(offset) - hop * 0.12) };
    },
  };
  return (b) => {
    now = b;
    const clap = claps.find((c) => b.n >= c - 0.5 && b.n < c + 0.5);
    // On the clap every cover jumps: off the floor half a beat before, highest on it.
    const span = clap !== undefined && clap >= half ? 0.24 : 0.42;
    hop = clap === undefined || b.n > land ? 0 : clamp(1 - Math.abs(b.n - clap) / span) ** 1.3;
    const k = b.n >= land - 4 && b.n < land ? hit((b.n * 2) % 1) : hit(b.phase);
    const reticle = $('.reticle');
    if (reticle && b.n < land) reticle.style.scale = String(1 + 0.05 * k * (b.n >= half ? 1.4 : 1));
    question(b, 0.22);
    probe.position = at(Math.min(b.n, land));
    probe.v = b.n >= land ? landed(ring!, b, land) : k;
    if (b.n < land) wave(ring!, 1, 1, 0);
  };
}

/** S2 · Three candidates: the drum opens into three covers and the gold window jumps from one to another on the beat, twice
 * as fast in the second half; in the roll it races; on the landing it is on the song, the others drop away and the drum
 * closes round it. */
function trio(p: Projector, probe: Record<string, number>): Step {
  const [ring] = waves(1);
  const land = landBeat();
  const mid = target() - 1; // The landing song is the right one of the three.
  const half = Math.round((land - 4) / 2);
  /** Where the window is, by the beat it arrives: −1, 0, 1. */
  const hops: [number, number][] = [[0, 0]];
  const pattern = [-1, 0, 1, 0, -1, 1, 0, 1];
  for (let i = 1; i < half; i++) hops.push([i, pattern[i % 8]!]);
  const quick = [0, 1, -1, 0, 1, 0, -1, 1];
  for (let i = 0; i < (land - 4 - half) * 2; i++) hops.push([half + i / 2, quick[i % 8]!]);
  const race = [-1, 0, 1, -1, 0, 1, -1, 0, 1, -1, 0, 1, 0, -1, 0, 1];
  for (let i = 0; i < 16; i++) hops.push([land - 4 + i * 0.25 + (i === 15 ? 0 : 0), race[i]!]);
  const width = (beat: number) => (beat > land - 4 ? 0.2 : beat >= half ? 0.3 : 0.38);
  const SPREAD = 432;
  let n = -9;
  let open = 0;
  let pick = 0;
  let after = 0;
  const spot = (at: number): { x: number; index: number; flight: number } => {
    let i = 0;
    while (i + 1 < hops.length && hops[i + 1]![0] <= at + 1e-6) i++;
    const next = hops[i + 1];
    const from = hops[i]![1];
    if (!next) return { x: from, index: from, flight: 0 };
    const w = width(next[0]);
    const u = clamp((at - next[0] + w) / w);
    return { x: mix(from, next[1], smooth(u)), index: u > 0.5 ? next[1] : from, flight: from === next[1] ? 0 : jump(u) };
  };
  const from = REST;
  p.drum!.proto = {
    position: () => {
      if (n < -1.2) return null;
      // Into place over the beat before the first, onto the song as it lands.
      const inU = smooth(n + 1);
      const position = n < land ? mix(from, mid, inU) : mix(mid, mid + 1, smooth(after / 0.9));
      return { position, velocity: n < 0 ? 9 * jump(clamp(n + 1)) : 0 };
    },
    card: (_id, offset) => {
      // Its place among the three, whatever the drum is doing (offset is from the window).
      const place = n < land ? Math.round(offset) : Math.round(offset + smooth(after / 0.9)) ;
      const u = unit();
      if (open <= 0) return null;
      // The two that fell come back to their places on the drum, out of the dark.
      if (n >= land && after > 1.1 && place !== 1) return { transform: cardTransform(offset), shade: shadeAt(offset), opacity: smooth((after - 1.1) / 1.2) };
      if (Math.abs(place) > 1) {
        // The rest of the drum steps out of the light.
        return { transform: cardTransform(offset * mix(1, 1.45, open)), shade: shadeAt(offset), opacity: (1 - open) ** 2 };
      }
      const flat = place * SPREAD * u;
      const angle = offset * 22 * (1 - open);
      const on = n < land && place === pick;
      const knock = on ? hit(n % 1 < 0 ? 0 : n % 1, 0.1, 3) : 0;
      const out = n >= land && place !== 1 ? easeOut(after / 0.8) : 0;
      const x = n >= land && place === 1 ? mix(flat, 0, back(clamp(after / 0.55), 1.2)) : flat;
      const R = `var(--drum-radius)`;
      const grow = n >= land && place === 1 ? 1 : on ? 1.0 + 0.05 * knock : 0.86;
      return {
        transform: `translate3d(${(x * open).toFixed(2)}px, ${(out * 620 * u).toFixed(2)}px, 0) rotateY(${angle.toFixed(3)}deg) translateZ(${R}) rotateZ(${(out * place * -26 - out * (place === 0 ? 18 : 0)).toFixed(2)}deg) scale(${mix(1, grow, open).toFixed(3)})`,
        shade: on || (n >= land && place === 1) ? 0 : mix(shadeAt(offset), 0.5, open),
      };
    },
  };
  return (b) => {
    n = b.n;
    after = Math.max(0, b.n - land);
    open = n < land ? smooth((n + 1) / 1) : 1 - smooth((after - 1.1) / 1.2);
    const s = spot(Math.min(b.n, land - 0.001));
    pick = s.index;
    const u = unit();
    const x = n < 0 ? 0 : n < land ? s.x : mix(1, 0, back(clamp(after / 0.55), 1.2));
    const y = n >= 0 && n < land ? -s.flight * 34 : 0;
    const reticle = $('.reticle');
    const flapper = $('.flapper');
    for (const el of [reticle, flapper]) if (el) el.style.transform = `translate(${px(x * SPREAD * u)}, ${px(y * u)})`;
    question(b, 0.22);
    probe.position = x;
    probe.v = b.n >= land ? landed(ring!, b, land) : 0;
    if (b.n < land && reticle) reticle.style.scale = String(1 + 0.05 * hit(b.phase, 0.1, 3));
    if (b.n < land) wave(ring!, 1, 1, 0);
  };
}

/** S3 · The wind-up: every beat winds the drum one notch back, tighter and closer each bar, shaking at the end; one beat of
 * nothing; then it lets go and runs forward through the roll onto the song. */
function windup(p: Projector, probe: Record<string, number>): Step {
  const [ring] = waves(1);
  const land = landBeat();
  const end = target();
  const free = land - 3; // It lets go here: the roll's last three beats.
  const notches = free - 1;
  const START = REST;
  const RUN = end - (START - notches);
  let n = -9;
  let ms = 0;
  /** Each notch: a card back on the beat, pulled a little past it and caught, as a ratchet. */
  const wound = (at: number) => {
    let back_ = 0;
    for (let i = 1; i <= notches; i++) back_ += back(clamp((at - i + 0.3) / 0.42), 2.6);
    return START - back_;
  };
  /** The run: a quick push, then a long brake, at rest on the song as it lands. */
  const PUSH = 0.16;
  const total = PUSH / 2 + (1 - PUSH) / 2.35;
  const runU = (x: number) => (x < PUSH ? x ** 2 / (2 * PUSH) : PUSH / 2 + ((1 - PUSH) / 2.35) * (1 - ((1 - x) / (1 - PUSH)) ** 2.35)) / total;
  const place = (at: number) => (at < free ? wound(at) : START - notches + RUN * runU(clamp((at - free) / 3)));
  const tension = () => (n < 0 ? 0 : n < free ? smooth(n / free) : 0);
  p.drum!.proto = {
    position: () => {
      if (n < -1) return null;
      const here = Math.min(n, land);
            return { position: n >= land ? end : place(here), velocity: n >= land ? 0 : (place(here) - place(here - 0.02)) / ((0.02 * ms) / 1000) };
    },
    card: (_id, offset) => {
      const t = tension();
      const shake = t > 0.45 && n < free ? Math.sin(n * 57) * (t - 0.45) * 9 : 0;
      // Wound up, the covers beside the window lean back, away from where it will go.
      const lean = -t * 8 * Math.min(1, Math.abs(offset));
      return { transform: `${cardTransform(offset)} translate(${(shake * unit()).toFixed(2)}px, 0) rotateZ(${lean.toFixed(2)}deg)`, shade: shadeAt(offset) };
    },
  };
  const pull = $('.drum-band .viewport');
  return (b) => {
    n = b.n;
    ms = b.beatMs;
    const t = tension();
    if (pull) pull.style.scale = String(n < free ? mix(1, 1.16, t) : mix(1.16, 1, easeOut((n - free) / 0.5)));
    const reticle = $('.reticle');
    const flapper = $('.flapper');
    const k = hit(b.phase, 0.1, 3);
    if (reticle && b.n < land) reticle.style.scale = String((n < free ? mix(1, 1.16, t) : 1) * (1 + 0.04 * k));
    if (flapper) flapper.style.translate = `0 ${px(-18 * t * unit())}`;
    question(b, 0.22);
    probe.position = place(Math.min(b.n, land));
    probe.v = b.n >= land ? landed(ring!, b, land) : 0;
    if (b.n < land) wave(ring!, 1, 1, 0);
  };
}
