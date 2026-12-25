// A name whose letters leave their line (ANIMATIONS.md `title-wave`, `quina-party`, the Welcome): while they move, a copy
// of it in letters, each at its own place, over the name itself, which is there unseen and takes over again as they rest.
// Two layers, all the outlines and drops under all the fills, as the name is painted: one letter's outline never covers
// its neighbour. The letters' places are measured from the name as drawn, so the swap shows nothing.
import type { LetterPose } from '../model/moves.ts';
import { h, setHidden } from './dom.ts';

/** What the copy takes from the name's own look. */
const LOOK = ['font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-transform'] as const;

interface Letter {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export class Letters {
  private readonly name: HTMLElement;
  /** What turns the name (the shout's tilt), or itself: straight while it is measured. */
  private readonly turned: HTMLElement;
  private readonly root = h('span', { class: 'letters', hidden: true, attrs: { 'aria-hidden': 'true' } });
  private letters: { under: HTMLElement; over: HTMLElement }[] = [];
  private made: string | null = null;

  /** `name`: the element whose words they are; its parent is their box (`position` set). */
  constructor(name: HTMLElement, turned: HTMLElement = name) {
    this.name = name;
    this.turned = turned;
    // Another size: measured again as they next move.
    new ResizeObserver(() => this.rest()).observe(name);
  }

  /** The letters where `each` has them, `up` ems and `tilt` degrees at most; all at rest, the name itself. */
  pose(each: (index: number, count: number) => LetterPose, up: number, tilt: number): void {
    const text = this.name.textContent ?? '';
    const count = this.made === text ? this.letters.length : [...text].filter((c) => c.trim()).length;
    const poses = Array.from({ length: count }, (_, i) => each(i, count));
    if (poses.every((p) => p.up === 0 && p.tilt === 0)) return this.rest();
    if (this.made !== text) this.make(text);
    this.letters.forEach(({ under, over }, i) => {
      const pose = poses[i];
      if (!pose) return;
      const transform = pose.up || pose.tilt ? `translateY(${(-pose.up * up).toFixed(4)}em) rotate(${(pose.tilt * tilt).toFixed(2)}deg)` : '';
      if (under.style.transform !== transform) under.style.transform = over.style.transform = transform;
    });
    if (this.root.hidden) {
      setHidden(this.root, false);
      this.name.style.opacity = '0';
    }
  }

  /** The name itself again. */
  rest(): void {
    if (this.root.hidden) return;
    setHidden(this.root, true);
    this.name.style.opacity = '';
    this.made = null;
  }

  private make(text: string): void {
    this.made = text;
    if (!this.root.parentElement) this.name.after(this.root);
    const style = getComputedStyle(this.name);
    for (const key of LOOK) this.root.style.setProperty(key, style.getPropertyValue(key));
    const outline = style.getPropertyValue('-webkit-text-stroke');
    const drop = style.textShadow;
    const layer = (cls: string, letters: readonly Letter[]) => {
      const spans = letters.map((l) => {
        const el = h('span', cls, l.text);
        Object.assign(el.style, { left: `${l.x}px`, top: `${l.y}px`, width: `${l.width}px`, height: `${l.height}px`, lineHeight: `${l.height}px` });
        return el;
      });
      if (cls === 'letters__under') for (const el of spans) Object.assign(el.style, { color: style.webkitTextStrokeColor, webkitTextStroke: outline, textShadow: drop });
      else for (const el of spans) el.style.color = style.color;
      return spans;
    };
    const letters = this.measure();
    const under = layer('letters__under', letters);
    const over = layer('letters__over', letters);
    this.root.replaceChildren(...under, ...over);
    this.letters = under.map((el, i) => ({ under: el, over: over[i]! }));
  }

  /** Each letter's own box in the parent's px, from the words as drawn. */
  private measure(): Letter[] {
    const box = this.name.parentElement!;
    const rotate = this.turned.style.rotate;
    this.turned.style.rotate = 'none';
    const own = box.getBoundingClientRect();
    const scale = box.offsetWidth > 0 ? own.width / box.offsetWidth : 1;
    const letters: Letter[] = [];
    const range = document.createRange();
    const walker = document.createTreeWalker(this.name, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      let at = 0;
      for (const c of node.textContent ?? '') {
        range.setStart(node, at);
        range.setEnd(node, (at += c.length));
        if (!c.trim()) continue;
        const r = range.getBoundingClientRect();
        letters.push({ text: c, x: (r.left - own.left) / scale, y: (r.top - own.top) / scale, width: r.width / scale, height: r.height / scale });
      }
    }
    this.turned.style.rotate = rotate;
    return letters;
  }
}
