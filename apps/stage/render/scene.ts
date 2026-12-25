// The contract between the stage controller and each scene's renderer.
import type { AnimDetail } from '../model/moments.ts';
import { CA } from '../../../packages/ui/i18n/ca.ts';
import type { SceneView, StageView } from '../view.ts';
import type { MusicSteps } from '../model/music-steps.ts';
import type { DrumPose } from '../model/song-dance.ts';

export interface SceneEnv {
  /** Random source for purely visual choices (Shuffle order, confetti, twinkle). */
  random: () => number;
  reducedMotion: () => boolean;
  /** The box the scenes are laid out in, in box px: the whole screen (1440 × 1080 at 4:3, 1920 × 1080 at 16:9; F7). */
  box: () => { width: number; height: number };
  /** Nothing may dance: Parlem, Pausa, reduced motion. */
  still: () => boolean;
  /** The music heard at `nowMs`, for what moves on the beat (ANIMATIONS.md › On the beat); null: none, or `still`. */
  music: (nowMs: number) => MusicSteps | null;
  /** The Heat on screen at `nowMs`. */
  heat: (nowMs: number) => number;
  /** The drum's dance, null at rest. */
  dance: (pose: DrumPose | null) => void;
}

/**
 * One scene. `render` runs when the view changes, `tick` on every frame while the scene is on screen (for
 * what depends on the clock), `onAnim` when a moment of the scene happens. They only touch their own nodes.
 */
export interface SceneRenderer<V extends SceneView> {
  readonly root: HTMLElement;
  render(body: V, view: StageView): void;
  tick(nowMs: number): void;
  onAnim?(detail: AnimDetail): void;
}

/** A scene's root: a section with `data-scene`, hidden until shown. */
export function sceneRoot(scene: SceneView['scene']): HTMLElement {
  const el = document.createElement('section');
  el.className = `scene scene--${scene}`;
  el.dataset.scene = scene;
  el.setAttribute('aria-label', CA.scene[scene]);
  el.hidden = true;
  return el;
}
