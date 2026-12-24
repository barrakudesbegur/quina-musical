// The Welcome: the night's first intro before its round is named (the presenters introduce themselves and explain the
// game). The night's own name, the doors' title, alone in the middle of the sky; the round, its sponsors and its prizes
// come with the next step (render/round-start.ts).
import { setText, h } from './dom.ts';
import { sceneRoot, type SceneRenderer } from './scene.ts';
import type { StageView, WelcomeView } from '../view.ts';

export class WelcomeScene implements SceneRenderer<WelcomeView> {
  readonly root = sceneRoot('welcome');
  private readonly title = h('h1', { class: 'welcome__title', data: { anim: 'idle' } });

  constructor() {
    this.root.append(this.title);
  }

  render(_body: WelcomeView, view: StageView): void {
    setText(this.title, view.title);
  }

  tick(): void {}
}
