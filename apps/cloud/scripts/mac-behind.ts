// The laptop's pages against the deployed ones. The console and the projector are served twice: online by this Worker,
// and on the laptop by the Mac app, each from its own build. At the 17 Dec rehearsal the site had the console's new
// prize table and the app (0.1.21) still drew the old tickets, on two screens side by side: the site had been deployed
// and the app not released. verify-live says it after a deploy, so the app's release goes with it.
import { execFileSync } from 'node:child_process';

/** The sources of the pages both serve: the console, the projector and what they share. */
const SHARED_PAGES = /^(?:apps\/(?:console|stage)|packages\/(?:ui|protocol|rules))\//u;
/** Never in a build: docs, tests and their fixtures. */
const NEVER_BUILT = /(?:\.md|\.test\.[cm]?[jt]s)$|\/tests?\//u;

/** Of the files changed since the app's release, those its console or projector would draw differently. */
export const changedPages = (files: readonly string[]): string[] => files.filter((file) => SHARED_PAGES.test(file) && !NEVER_BUILT.test(file));

/** The app's tag in its appcast's redirect (`…/releases/download/mac-v0.1.22/appcast.xml`), or null. */
export const releasedTag = (location: string | null): string | null => /\/download\/(mac-v\d+\.\d+\.\d+)\//u.exec(location ?? '')?.[1] ?? null;

/** What to say about the laptop's app, for the sources checked out here (the deployed ones, right after a deploy). */
export async function laptopNote(origin: string, timeoutMs: number): Promise<string> {
  try {
    const reply = await fetch(`${origin}/mac/appcast.xml`, { redirect: 'manual', signal: AbortSignal.timeout(timeoutMs) });
    const tag = releasedTag(reply.headers.get('location'));
    if (tag === null) return `laptop: /mac/appcast.xml names no release (it answers ${reply.status})`;
    const files = changedPages(execFileSync('git', ['diff', '--name-only', `${tag}...HEAD`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).split('\n'));
    if (!files.length) return `laptop: ${tag} draws the console and the projector as this version does`;
    const shown = files.slice(0, 4).join(', ') + (files.length > 4 ? ` and ${files.length - 4} more` : '');
    return `laptop: RELEASE THE MAC APP TOO: ${tag} lacks changes to the console or the projector (${shown}), so the laptop's screens and the online ones differ`;
  } catch (error) {
    return `laptop: couldn't compare with the Mac app's release (${error instanceof Error ? error.message.split('\n')[0] : String(error)})`;
  }
}
