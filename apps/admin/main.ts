// Admin's entry: the organizers' setup and fixes page (GLOSSARY: Admin). It wires the page together and
// holds no logic: the show connection (role 'admin', or the demo fixtures with `?demo=<fixture>`), the plan
// session (autosaved through the PlanStore) and the command tracker, then mounts the Svelte app.
import '../../packages/ui/tokens.css';
import '../../packages/ui/base.css';
import './manage.css';
import './print.css';
import { mount } from 'svelte';
import { createShow } from '../../packages/ui/client/show.svelte.ts';
import { followPlanPushes } from '../../packages/ui/data/plan-store.ts';
import { SAMPLE_PLAN } from '../../packages/ui/fixtures/plan.ts';
import { AdminPlanStore } from './data/admin-plan-store.ts';
import { PlanSession } from './state/plan-session.svelte.ts';
import { CommandTracker } from './state/commands.svelte.ts';
import App from './App.svelte';
import { LIVE_UPDATE, reloadNow } from '../../packages/ui/client/live-update.ts';
import { watchSiteUpdates } from '../../packages/ui/client/update-watch.ts';

const show = createShow('admin');
const store = AdminPlanStore.forPage(show.demo !== null);
// Another Admin's save (another device, the cloud) arrives as the relay's plan push; the session sees it as a
// change from elsewhere, like another tab's.
if (store.cloud) followPlanPushes(show.client, store.cloud);
// Demo pages fall back to the sample plan; a real page with nothing stored starts from a blank plan.
const session = new PlanSession(store, show.demo !== null ? SAMPLE_PLAN : null);
session.start();
const commands = new CommandTracker(show);

// Served by the cloud, Admin moves to a newer build by itself, never with an edit not yet saved (an invalid draft, or
// the autosave's moment still to come): packages/ui/client/update-watch.ts. The relay's pages aren't stamped.
const updates = watchSiteUpdates({ page: 'admin', safe: (activity) => reloadNow({ keep: session.hasUnsavedEdits() || session.status.kind === 'pending', onScreen: false }, activity, LIVE_UPDATE.quietMs) });
if (updates) {
  let connected = show.client.connected;
  show.client.onChange(() => {
    if (show.client.connected && !connected) updates.check();
    connected = show.client.connected;
  });
}

const target = document.getElementById('app');
if (!target) throw new Error('manage: #app is missing');
mount(App, { target, props: { show, session, commands } });
