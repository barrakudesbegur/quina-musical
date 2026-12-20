# Release coordination

Codex agents share one production rollout across the linked worktrees of this checkout. Development and testing can run in parallel.

1. Before choosing a Mac version, pushing main (including docs), tagging a release or deploying, run `sh tools/git/release.sh claim` from the repository root. This installs the local guard if needed. Use `sh tools/git/release.sh status` to see the owning thread. A busy release means keep working separately and wait for the owner to finish. Coordinate a combined release or a handoff with the owner when authorized to message them.
2. After claiming, fetch origin and check recent CI and Mac release runs, existing tags, and the live Worker and appcast. A different clone or a manual release can also be active. Wait for any earlier deployment and live verification. Integrate the latest published changes and test the exact revision. Never publish another agent’s unfinished work.
3. Keep ownership through the main push, CI, signed Mac release, Worker deployment, live verification and rollout log. Push the exact tested commit. Run `npm run build` on that revision immediately before publishing because the cloud deploy copies the existing build. Use `QUINA_REPERTOIRE=2026 npm run deploy -w @quina/cloud` for this edition. A newer published version takes precedence. Do not deploy over it.
4. Run `sh tools/git/release.sh finish` when done or when abandoning a release after pending operations have settled. For a handoff, the next agent claims after the previous owner finishes. Never bypass the guard or take over based on age. If the owner has gone, first verify the thread, runs and live deployment have stopped changing, then use `sh tools/git/release.sh recover <previous-thread-id>` and claim again.

The lock is local to this Git checkout. It is not shared across separate clones. Keep unrelated work intact.

If an interrupted claim or cleanup left an empty directory, `sh tools/git/release.sh recover-empty` removes only an empty reservation. To update the installed hook, verify the existing pre-push file is identical to a known prior version of `tools/git/release.sh`, verify no active rollout, and back it up outside the hooks directory before claiming with the current script. Preserve any custom hooks. Update older worktrees to include the deploy guard before using them to publish.
