// Which scene the projector draws, and whether the drum shows through. Pure.
import type { FlowFields } from '../../../packages/ui/flow.ts';
import type { StageScene } from '../view.ts';
import type { ShufflePhase } from './shuffle.ts';

/**
 * The scene to draw for a show flow. It follows `flow.scene`, except that a scene missing its data falls
 * back to play: a Check without `check` (the claim is queued, nothing to show yet) and a Celebration without
 * `celebration`, and that the night's first intro has a scene of its own while it is at its Welcome. A Hold shows no visible change, so it is never a scene of its own.
 */
export function stageScene(flow: Pick<FlowFields, 'scene' | 'check' | 'celebration' | 'intro'>): StageScene {
  if (flow.scene === 'check' && !flow.check) return 'play';
  if (flow.scene === 'celebration' && !flow.celebration) return 'play';
  if (flow.scene === 'roundStart' && flow.intro?.welcome) return 'welcome';
  return flow.scene;
}

/**
 * Whether the drum's band is open at this moment. The drum shows in play. Not in a Celebration (F9, 29 Nov: it draws on
 * the plain night sky, and after a Line the drum slides back down into its band, `celebrate-end`, as after a Check). At a round's start
 * it shows only once the Shuffle is over (`done`): during the intro the drum still holds the last round's songs, its last
 * landing in the window, and the new round has nothing landed yet (whats-left 3.4), so the band is the empty night, and
 * the Shuffle's own vortex ends as this very drum (render/vortex.ts), in play too if it starts a moment before. A technical pause covers everything.
 */
export function drumShown(scene: StageScene, shuffle: ShufflePhase | null, paused: boolean): boolean {
  if (paused) return false;
  if (scene === 'play') return shuffle === null || shuffle === 'done';
  if (scene === 'roundStart') return shuffle === 'done';
  return false;
}
