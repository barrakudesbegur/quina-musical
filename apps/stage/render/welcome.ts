// The Welcome: the night's first intro before its round is named (the presenters introduce themselves and explain the
// game). The night's own name, the doors' title, alone in the middle of the sky under the round's garland, whose bulbs
// follow the music; every four bars the name does the wave (ANIMATIONS.md `welcome-wave`). The round, its sponsors and
// its prizes come with the next step (render/round-start.ts).
import { STAGE } from '../config.ts';
import { garlandLook } from '../model/garland.ts';
import { letterWave } from '../model/moves.ts';
import type { BulbPulseCss } from '../../../packages/rules/beat-glide.ts';
import { setText, h } from './dom.ts';
import { Garland } from './garland.ts';
import { Letters } from './letters.ts';
import { sceneRoot, type SceneEnv, type SceneRenderer } from './scene.ts';
import type { StageView, WelcomeView } from '../view.ts';

export class WelcomeScene implements SceneRenderer<WelcomeView> {
  readonly root = sceneRoot('welcome');
  private readonly env: SceneEnv;
  private readonly name = h('span', 'welcome__name');
  private readonly title = h('h1', { class: 'welcome__title', data: { anim: 'idle' } }, this.name);
  private readonly letters = new Letters(this.name);
  private readonly garland = new Garland(STAGE.garland);
  /** The music's grid the name moves on, and since when: a phrase that had begun before is let go by. */
  private heard: { grid: number; sinceMs: number } | null = null;

  constructor(env: SceneEnv) {
    this.env = env;
    this.root.append(this.garland.root, this.title);
  }

  render(_body: WelcomeView, view: StageView): void {
    setText(this.name, view.title);
  }

  tick(nowMs: number): void {
    this.garland.paint(garlandLook(STAGE.welcomeHeat), nowMs);
    const music = this.env.music(nowMs);
    const { up, tilt } = STAGE.letters.welcome;
    if (music?.grid !== this.heard?.grid) this.heard = music && { grid: music.grid, sinceMs: nowMs };
    if (music && this.heard && nowMs - music.at * music.stepMs >= this.heard.sinceMs) this.letters.pose((i, n) => letterWave(music.at, i, n, music.perBar), up * music.gain, tilt * music.gain);
    else this.letters.rest();
  }

  /** The garland's `bulb-beat` loop (render/garland.ts `pulse`). */
  paintPulse(css: BulbPulseCss | null): void {
    this.garland.pulse(css);
  }
}
