// The projector page (D348): `/projector/?screen=N` on the relay and on the cloud (the online screens, D300), display only. Client
// id `screen-N`, role `drum`: it hears the show's events (the state redacted, packages/protocol/projector.ts), draws the
// stage's scenes and, in their band, the drum from the engine's `drum` snapshots (projector.ts), at this screen's delay
// (D349). It never sends a command. `?demo=<fixture>` shows a fixture instead (development; the band holds a
// placeholder, as fixtures have no drum but the Shuffle's; `&prices=<url>` its cards' prices); `?debug` logs every animation moment; `?measure=1` logs each landing's and
// calibration flash's frame against when it was due. In today's show page the stage is mounted over the engine's own
// drum with `mountStage(el, { bus })` instead (see README.md).
import { relayTokenForPage } from '../../packages/ui/client/pairing.ts';
import '../../packages/ui/tokens.css';
import '../../packages/ui/base.css';
import { ShowClient } from '../../packages/ui/client/show-client.ts';
import { DemoTransport, demoNameFromLocation } from '../../packages/ui/client/demo.ts';
import { drumOrder, screenClientId } from '@quina/protocol';
import { ANIM_EVENT, mountStage, type AnimDetail, type StageHandle } from './stage.ts';
import { Projector, cardOf } from './projector.ts';
import { DrumMotion } from '../../packages/rules/drum-motion.ts';
import { DrumView, fillDrumBand, type DrumCard } from './render/drum.ts';
import { LIVE_UPDATE, reloadNow } from '../../packages/ui/client/live-update.ts';
import { watchSiteUpdates } from '../../packages/ui/client/update-watch.ts';
import { projectorHolds } from './model/update-holds.ts';

const root = document.getElementById('stage');
if (!root) throw new Error('stage: #stage is missing from the page');

const params = new URLSearchParams(location.search);
const demo = demoNameFromLocation();
/** This screen's number (`?screen=N`; 1 when absent or not a number). */
const screen = Math.max(1, Math.min(9999, Math.trunc(Number(params.get('screen'))) || 1));
const screenId = screenClientId(screen);

let stage: StageHandle;
let projector: Projector | null = null;
if (demo) {
  const client = new ShowClient({ role: 'drum', token: null, transport: new DemoTransport(demo) });
  // A demo asks no cloud for the cards' prices: `&prices=<url>` names a /card-prices.json to show (a data: URL will do).
  stage = mountStage(root, { client }, { cardPricesUrl: params.get('prices') });
  // The Shuffle's fixture has a drum to end in: its round's, at rest, as the engine's waits for the first Spin.
  const offDrum = client.on((event) => {
    if (event.type !== 'state' || !event.shuffle) return;
    offDrum();
    const { songIds, round } = event.shuffle;
    const motion = new DrumMotion<DrumCard>({ reducedMotion: false });
    motion.setCards(drumOrder(songIds, event.round.drumSeed ?? round).map(cardOf));
    const holder = document.createElement('div');
    stage.drumSlot.replaceChildren(holder);
    new DrumView({ ...fillDrumBand(holder), motion, reducedMotion: false }).sync();
  });
  client.start();
  document.title = `${document.title} · demo ${demo}`;
} else {
  const client = new ShowClient({ role: 'drum', clientId: screenId, token: relayTokenForPage() });
  const own = new Projector({
    screenId,
    defaultName: `Projector ${screen}`,
    client,
    reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
    measure: params.get('measure') === '1',
  });
  stage = mountStage(root, { projector: { client, now: () => own.drawNow() } }, { drumPose: (pose) => own.pose(pose) });
  own.drawIn(stage.drumSlot);
  projector = own;
  client.start();
  document.title = `${document.title} · ${screen}`;
  // A page the cloud serves moves to a newer build by itself, outside the room's big moments (model/update-holds.ts):
  // it looks when its socket comes back (a deploy drops it) as well as on its own (packages/ui/client/update-watch.ts).
  // The relay's pages aren't stamped: they update with the Mac app.
  const updates = watchSiteUpdates({ page: 'projector', safe: (activity) => reloadNow(projectorHolds(client.state), activity, LIVE_UPDATE.quietMs) });
  if (updates) {
    let connected = client.connected;
    client.onChange(() => {
      if (client.connected && !connected) updates.check();
      connected = client.connected;
    });
  }
}

// Debugging and the tests: `window.quinaStage` (the scene on screen), `window.quinaProjector` (the drum's clock, its
// delay and, with ?measure=1, the landing and flash log).
Object.assign(window, { quinaStage: stage, quinaProjector: projector });
if (params.has('debug')) {
  root.addEventListener(ANIM_EVENT, (event) => console.debug('[stage]', (event as CustomEvent<AnimDetail>).detail));
}
