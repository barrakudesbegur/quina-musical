# Decision log

Every decision about the Quina Musical, with an ID, a date, a status, what it replaced, and where the rule lives now. The log keeps the history and the reasons; the current rules are in [requirements/](requirements), and [event.md](event.md) is the root they come from.

- **The two interviews are frozen records.** [mixer-design-decisions.md](mixer-design-decisions.md) (23 Nov) and [show-ui-and-platform-decisions.md](show-ui-and-platform-decisions.md) (24 Nov, with its "Changes" section) stay as written. This log is the index over them and over everything decided since.
- **The big architectural decisions** are the [ADRs](adr). Each has an entry here that links to it.
- Terms follow [GLOSSARY.md](../GLOSSARY.md).

## IDs

- **R1-Q1 … R1-Q38:** the first interview (23 Nov, the mixer).
- **R2-Q1 … R2-Q38 and P1 … P15:** the second interview (23–24 Nov, the screens, the player app and hosting). It restarted the Q numbering, so every Q number exists in both interviews. P numbers exist only in the second, so they need no prefix.
- **Sub-IDs** are kept as asked: R2-Q1a–f, R2-Q2b, R2-Q3b, R2-Q5b, P3b. A question asked again in a revised version keeps its plain ID, and its entry records the final answer (the user asked never to mark revisions with ′ or ″).
- **D1, D2 …:** decisions made after or outside the interviews, in date order.
- **ADR-0001 … ADR-0003:** the ADRs.
- **U1, U2 …** are the open questions in [open-questions.md](open-questions.md), not decisions. When one is answered, its answer gets a D number here.
- **Bare numbers elsewhere:** "Q12" and "Q26" in other docs mean R2-Q12 and R2-Q26. "Q34" for the Wii remote mapping means its final version, R2-Q38.
- **The interviews' own "Round 1", "Round 2" headings** are batches of questions inside one interview. They are not the R in these IDs.

## Statuses

- **Active:** in force as recorded.
- **Amended by X:** in force, with X changing part of it. Read both.
- **Superseded by X:** replaced. Read X instead.
- **Pending (Un):** waiting on the user; the default in force is stated.
- **Retired:** dropped, or a one-off action that is done.

## Adding an entry

1. Take the next free D number. IDs are never reused or renumbered.
2. Write the heading as `ID · title · date · status`, then one to three sentences, then the trailer line: who decided, the source, what it supersedes, and where it lives in the requirements.
3. **By** is "the user", "the user via canvas", "the orchestrator", or "the sessions, agreed". Only log real decisions: the user's, or a role's within its remit. An unconfirmed proposal is Pending, or left out.
4. Update the status of every entry it amends or supersedes.
5. When a decision answers an open question, name the U number and move the question to "Answered" in open-questions.md.
6. Dates are the venue's local date; transcript times are UTC (Z). The repo is public: no people's names, no emails, no secrets; businesses' names are fine, logos stay out of git (D307).

---

## The first interview (23 Nov): the mixer

Recorded in [mixer-design-decisions.md](mixer-design-decisions.md). The user answered in four batches: 19:11Z (Q1–Q7), 20:33Z (Q8–Q16), 21:02Z (Q17–Q27), 21:24Z (Q28–Q32) and 21:44Z (Q33–Q38).

### R1-Q1 · The Queue decides, the drum reveals · 2026-11-23 · Active
A shuffle fixes each round's order at its start; the drum only stages the reveal of the next song in the Queue.
By: the user. Source: mixer-design-decisions.md › Order and drum; transcript 2026-11-23T19:11Z. ADR: [ADR-0001](#adr-0001--the-queue-decides-the-drum-reveals--2026-11-23--active). Lives in: requirements/show-and-music.md › The Shuffle and the Queue.

### R1-Q2 · Auto-advance · 2026-11-23 · Superseded by R1-Q8
The user leaned towards songs advancing by themselves, with the presenters setting how fast and holding when they need to talk. It became the Pace model of R1-Q8.
By: the user. Source: transcript 2026-11-23T19:11Z. Lives in: requirements/show-and-music.md › Auto-advance, Pace and Drift.

### R1-Q3 · Where the music plays · 2026-11-23 · Superseded by R1-Q14
Not answered directly: the user described the venue (speakers on stage, projector far away, the Wii remote's range at its limit) to inform R1-Q14.
By: the user. Source: transcript 2026-11-23T19:11Z. Lives in: requirements/operations.md › Where things run.

### R1-Q4 · Teases of the next song · 2026-11-23 · Active
Rejected the "low-pass only, last 1–2 bars" rule. Teases are welcome with whatever filtering suits the pair, like a real DJ layering tracks. Recognising a song early is fine. Bluffs come later and must resolve clearly, so nobody thinks a tease counted.
By: the user. Source: mixer-design-decisions.md › Transitions; transcript 2026-11-23T19:11Z. Lives in: requirements/show-and-music.md › Teases, Signatures and Decoys.

### R1-Q5 · Songs land on a Hook · 2026-11-23 · Amended by R2-Q33
Every song lands on a Hook, never at a random point, and "Hook" is the term. Last year's hand tags are approximate starting points that need adjusting.
By: the user. Source: mixer-design-decisions.md › Transitions; transcript 2026-11-23T19:11Z. Lives in: requirements/songs-and-cards.md › Hooks.

### R1-Q6 · Transition, Spin, Landing · 2026-11-23 · Active
The three terms for the moving parts.
By: the user. Source: transcript 2026-11-23T19:11Z. Lives in: GLOSSARY.md.

### R1-Q7 · Lines matter too · 2026-11-23 · Active
The proposal to build only towards the full card was turned down: the show builds towards the Line as well, even though Line predictions are less exact. On a claim the songs pause, but the music never stops.
By: the user. Source: transcript 2026-11-23T19:11Z. Lives in: requirements/show-and-music.md › Phase, Heat and the Final Lap.

### R1-Q8 · Pace and Hold · 2026-11-23 · Active
Songs auto-advance at a Pace set from the tablet with presets and fine steps; Next skips at once; Hold stops landings and ducks the music. The console also shows when the round and the night will end and the Drift, counting claims and Intervals. Defaults from last year: about 22 s in the first round, about 14 s after.
By: the user. Source: mixer-design-decisions.md › Pace, auto-advance and schedule; transcript 2026-11-23T20:33Z. Supersedes: R1-Q2. Lives in: requirements/show-and-music.md › Auto-advance, Pace and Drift.

### R1-Q9 · The Spin overlaps the playing song · 2026-11-23 · Active
The Spin takes about half the Pace (3–11 s) while the landed song keeps playing, and late fancy transitions may stretch a slot by about 50%. The user added the goal: the night, not only the mixing. The presenters must keep control and get moments like last year's "eh eh eh".
By: the user. Source: mixer-design-decisions.md › The goal is a great night; transcript 2026-11-23T20:33Z. Lives in: requirements/show-and-music.md › The drum and the Landing.

### R1-Q10 · Round, Line, Bingo · 2026-11-23 · Active
The internal terms. The user asked for more terms (the set of rounds, the in-between time, a fake tease), answered in R1-Q17.
By: the user. Source: transcript 2026-11-23T20:33Z. Lives in: GLOSSARY.md.

### R1-Q11 · A claim puts the show in Hold · 2026-11-23 · Active
On a claim no song lands, the music keeps playing underneath, and the round resumes whatever the result. The user also asked for a public Check, built later as R1-Q24.
By: the user. Source: transcript 2026-11-23T20:33Z. Lives in: requirements/game-rules.md › Claims.

### R1-Q12 · Phase from the next win · 2026-11-23 · Amended by R1-Q20
The Phase is computed from the cards in play and the Queue, climbs to the Line, resets once a Line is confirmed valid, then climbs to the Bingo. The Line may reach final too. The user asked for Heat and a "pre-final".
By: the user. Source: mixer-design-decisions.md › Phase and Heat; transcript 2026-11-23T20:33Z. Lives in: requirements/show-and-music.md › Phase, Heat and the Final Lap.

### R1-Q13 · Real DJ layering · 2026-11-23 · Amended by D7, D13
Overlaps, stems, tempo matching up to about ±8%, key checks, offline preparation, plus outside sounds, iconic isolated parts and mashups. This replaced the research's "effect bridge, no stretching".
By: the user. Source: mixer-design-decisions.md › Transitions; transcript 2026-11-23T20:33Z. Lives in: requirements/show-and-music.md › Transitions.

### R1-Q14 · Audio and drum on the laptop, split mode supported · 2026-11-23 · Amended by R2-Q1d
The laptop plays both by default, and the system must also support audio on a separate device. The "own router" part is gone: there is no router (R2-Q1d).
By: the user. Source: mixer-design-decisions.md › Devices; transcript 2026-11-23T20:33Z. Supersedes: R1-Q3. ADR: [ADR-0002](#adr-0002--audio-and-drum-may-run-on-different-devices--2026-11-23--active). Lives in: requirements/operations.md › Where things run.

### R1-Q15 · The presenters' tablet · 2026-11-23 · Amended by R1-Q25, D27
The tablet shows the playing and next songs, Pace, Next, Hold, Claims, round start and end, and effects. The user added a prize cheat sheet with each prize's sponsor, and kept the Wii remote. Prizes in the Interval were later replaced by prize secrecy (D27).
By: the user. Source: transcript 2026-11-23T20:33Z. Lives in: requirements/screens.md › Console, Cheat sheet.

### R1-Q16 · Record R1-Q1 as an ADR; the order is immutable · 2026-11-23 · Active
Yes to the ADR. Nobody, not even an admin, may move songs once the order is decided, and a Shuffle animation shows the grid going into the drum.
By: the user. Source: mixer-design-decisions.md › Order and drum; transcript 2026-11-23T20:33Z. Lives in: requirements/show-and-music.md › The Shuffle and the Queue.

### R1-Q17 · Game, Interval, Decoy · 2026-11-23 · Amended by D42
Three more terms. A Decoy is now only what a Suspense teases (D42).
By: the user. Source: transcript 2026-11-23T21:02Z. Lives in: GLOSSARY.md.

### R1-Q18 · Suspense · 2026-11-23 · Amended by D10, R2-Q38
The presenters hold a transition open while it builds; Release lands on the phrase; it releases by itself after about 30 s and never starts by itself. The user flagged it as experimental.
By: the user. Source: mixer-design-decisions.md › Presenter-controlled moments; transcript 2026-11-23T21:02Z. Lives in: requirements/show-and-music.md › The presenters' actions.

### R1-Q19 · Schedule and Drift · 2026-11-23 · Amended by R1-Q30
The Schedule and the Drift, with claim and Interval times from last year. The user wanted the system to catch up gently by itself, not only suggest a Pace.
By: the user. Source: transcript 2026-11-23T21:02Z. Lives in: requirements/show-and-music.md › Auto-advance, Pace and Drift.

### R1-Q20 · Phase from the chance of a win · 2026-11-23 · Active
The Phase comes from a blurred probability, its thresholds scale with the cards in play, late starts 3–8 songs early and sometimes falsely, final covers the last 1–3 songs. This year's pool size may differ; the user is open to the system suggesting it.
By: the user. Source: mixer-design-decisions.md › Phase and Heat; transcript 2026-11-23T21:02Z. Lives in: requirements/show-and-music.md › Phase, Heat and the Final Lap.

### R1-Q21 · Heat on the projector · 2026-11-23 · Active
Heat follows the Phase with some randomness and never shows how many songs are left. Its design is iterated with the user later.
By: the user. Source: transcript 2026-11-23T21:02Z. Lives in: requirements/show-and-music.md › Phase, Heat and the Final Lap.

### R1-Q22 · Signatures and outside sounds · 2026-11-23 · Amended by R2-Q27, D9
Signatures, stems and outside sounds can be layered. The user can install tools such as MIDI software or ArtCraft.
By: the user. Source: mixer-design-decisions.md › Transitions; transcript 2026-11-23T21:02Z. Lives in: requirements/show-and-music.md › Teases, Signatures and Decoys.

### R1-Q23 · Prizes · 2026-11-23 · Amended by D27, D31
Each round has Line and Bingo prizes, each item with a Sponsor, reassignable until the round is played, with generated images. Not part of the first build.
By: the user. Source: transcript 2026-11-23T21:02Z. Lives in: requirements/game-rules.md › Prizes and bundles.

### R1-Q24 · The public Check · 2026-11-23 · Amended by R2-Q11, D49
The card shows as a grid, its songs play as hook snippets with ✓, or "broken" with ✗. The user adds looping video-game Hold music while the round waits to resume.
By: the user. Source: mixer-design-decisions.md › Claims, Check and Celebration; transcript 2026-11-23T21:02Z. Lives in: requirements/game-rules.md › The Check; requirements/show-and-music.md › Hold music and the Check's sound.

### R1-Q25 · The Wii remote stays, optional · 2026-11-23 · Amended by R2-Q1f, R2-Q38
The remote stays, but it is optional: the tablet must do everything it can. The spare stage laptop as a bridge was not needed once the laptop sits near the stage (R2-Q1f).
By: the user. Source: mixer-design-decisions.md › Devices; transcript 2026-11-23T21:02Z. Lives in: requirements/screens.md › Wii remote.

### R1-Q26 · Interval music is local · 2026-11-23 · Active
The Interval playlist is downloaded like the songs and played by the same engine.
By: the user. Source: mixer-design-decisions.md › Interval; transcript 2026-11-23T21:02Z. Lives in: requirements/show-and-music.md › The Interval and the throw breaks.

### R1-Q27 · The presenters have the final word · 2026-11-23 · Active
Every automatic behaviour can be overridden live; when the presenters do nothing, the show goes on by itself.
By: the user. Source: mixer-design-decisions.md › The goal is a great night; transcript 2026-11-23T21:02Z. Lives in: requirements/show-and-music.md › The presenters' actions.

### R1-Q28 · No double presses · 2026-11-23 · Active
Next is ignored while a transition runs. The proposed "Back as Replay" was turned down: Back undoes a landing (R1-Q33). The user also asked that auto-advance stop near a probable win (R1-Q34).
By: the user. Source: transcript 2026-11-23T21:24Z. Lives in: requirements/show-and-music.md › The presenters' actions.

### R1-Q29 · When Hold music plays; the Pool · 2026-11-23 · Active
Hold music after a Check and on a long Hold; "Pool" names the songs the cards are printed from. The user added the Celebration music choice (R1-Q36) and "the music never stops, unless silence is intended".
By: the user. Source: transcript 2026-11-23T21:24Z. Lives in: requirements/show-and-music.md › Hold music and the Check's sound.

### R1-Q30 · Catch-up up to ±20% · 2026-11-23 · Amended by D471 (no lock: «Auto» or a Pace picked by hand), D672 (down to 70%)
The Pace is nudged by up to ±20% to recover Drift, only in the early and mid Phases; the presenters can lock it.
By: the user. Source: transcript 2026-11-23T21:24Z. Lives in: requirements/show-and-music.md › Auto-advance, Pace and Drift.

### R1-Q31 · A pool-size report · 2026-11-23 · Active
Card generation reports the expected songs to the first Line and Bingo, and the round length, for a pool size and a number of cards sold.
By: the user. Source: mixer-design-decisions.md › Proof-of-concept scope (Later); transcript 2026-11-23T21:24Z. Lives in: requirements/songs-and-cards.md › The pool's size.

### R1-Q32 · The first build's scope · 2026-11-23 · Superseded by R2-Q29, D42
MIDI and ArtCraft in a later milestone; Decoys as a separate experiment after the main build. Since R2-Q29 nothing is a proof of concept, and D42 retired the Decoys experiment.
By: the user. Source: mixer-design-decisions.md › Proof-of-concept scope; transcript 2026-11-23T21:24Z. Lives in: (none; history only).

### R1-Q33 · Back undoes a landing · 2026-11-23 · Active
The last song stops counting and becomes the next song again; the drum turns back one card; the show goes into Hold. It can be pressed several times, and during a Spin it cancels the Spin.
By: the user. Source: mixer-design-decisions.md › Presenter-controlled moments; transcript 2026-11-23T21:44Z. Lives in: requirements/show-and-music.md › The presenters' actions; requirements/game-rules.md › Ties, late claims and going back.

### R1-Q34 · Manual control at the end · 2026-11-23 · Partly superseded by D387 (the longer slot stands)
In the final Phase auto-advance is off by default, with a switch to keep it on; if on, a probable winning landing gets a slot about 50% longer.
By: the user. Source: mixer-design-decisions.md › Pace, auto-advance and schedule; transcript 2026-11-23T21:44Z. Lives in: requirements/show-and-music.md › Auto-advance, Pace and Drift.

### R1-Q35 · Possible winners, privately · 2026-11-23 · Superseded by D15
The tablet privately lists cards that now have a Line or a Bingo, marked "possible". It became the Futur tab.
By: the user. Source: mixer-design-decisions.md › Claims, Check and Celebration; transcript 2026-11-23T21:44Z. Lives in: requirements/screens.md › Console.

### R1-Q36 · The Celebration · 2026-11-23 · Amended by D394, D456 (the Winning song plays on)
An impact and a victory lap; the Winning song for a Line and a victory track into the Interval for a Bingo by default. There is no prize ceremony: winners are noted and collect their prizes later.
By: the user. Source: mixer-design-decisions.md › Claims, Check and Celebration; transcript 2026-11-23T21:44Z. Lives in: requirements/show-and-music.md › The Celebration's music; requirements/game-rules.md › Winners.

### R1-Q37 · Cards in play count per round · 2026-11-23 · Amended by R2-Q36
The cards in play are entered once, together, and each round counts only the cards valid for it. The single game-wide list was a bug.
By: the user. Source: mixer-design-decisions.md › Cards in play; transcript 2026-11-23T21:44Z. Lives in: requirements/game-rules.md › Cards in play.

### R1-Q38 · Commit the glossary and ADRs, brief the builder · 2026-11-23 · Retired
A one-off action, done.
By: the user. Source: transcript 2026-11-23T21:44Z.

### ADR-0001 · The Queue decides, the drum reveals · 2026-11-23 · Active
[adr/0001-queue-decides-drum-reveals.md](adr/0001-queue-decides-drum-reveals.md). From R1-Q1 and R1-Q16.
By: the user. Lives in: requirements/show-and-music.md › The Shuffle and the Queue, The drum and the Landing.

### ADR-0002 · Audio and drum may run on different devices · 2026-11-23 · Active
[adr/0002-audio-and-drum-may-run-on-different-devices.md](adr/0002-audio-and-drum-may-run-on-different-devices.md). From R1-Q14.
By: the user. Lives in: requirements/operations.md › Where things run.

---

## The second interview (23–24 Nov): screens, the player app and hosting

Recorded in [show-ui-and-platform-decisions.md](show-ui-and-platform-decisions.md). The questions were asked from 2026-11-23T22:39Z; the answers came from 23:25Z on 23 Nov to 17:35Z on 24 Nov, all on 24 Nov local time.

### R2-Q1 · A local game store · 2026-11-24 · Superseded by R2-Q1e
A store on the laptop owning the Game was proposed; the user asked to reconsider it with Cloudflare hosting.
By: the user. Source: transcript 2026-11-23T23:25Z.

### R2-Q1a · Local first, the laptop as authority · 2026-11-24 · Superseded by R2-Q1e
Rejected: the user felt too exposed with everything on one laptop, wanted an online server with a laptop Plan B, and ruled out a router.
By: the user. Source: transcript 2026-11-24T00:47Z.

### R2-Q1b · Cloudflare, free tier first · 2026-11-24 · Active
Cloudflare for the cloud. Try the free tier and upgrade on the spot only if a limit is hit; a load test of 400 phones before the night, usage checked at the rehearsal, no heavy testing on the day. (Asked twice; the second version was accepted.)
By: the user. Source: show-ui-and-platform-decisions.md › Hosting and architecture; transcript 2026-11-24T00:47Z, 01:35Z. Lives in: requirements/operations.md › The free tier.

### R2-Q1c · Game data in SQLite on the laptop · 2026-11-24 · Superseded by R2-Q1e
The cloud became the source of truth instead, and the laptop keeps a local copy for offline running.
By: the user. Source: transcript 2026-11-24T00:47Z.

### R2-Q1d · Connectivity in the tent · 2026-11-24 · Active
No router. The laptop is tethered by USB to a phone, with a second phone on another carrier as a backup hotspot; the tablet uses that hotspot. (Asked twice; the second version was accepted.)
By: the user. Source: show-ui-and-platform-decisions.md › Hosting and architecture; transcript 2026-11-24T00:47Z, 01:35Z. Supersedes: R1-Q14's router. Lives in: requirements/operations.md › Where things run.

### R2-Q1e · The cloud owns the Game, the laptop owns playback · 2026-11-24 · Active
The cloud is the single source of truth; the laptop plays, journals every landing and carries on alone offline; any prepared device resumes from the cloud.
By: the user. Source: show-ui-and-platform-decisions.md › Hosting and architecture; transcript 2026-11-24T01:35Z. Supersedes: R2-Q1, R2-Q1a, R2-Q1c. ADR: [ADR-0003](#adr-0003--the-cloud-owns-the-game-the-laptop-owns-playback--2026-11-24--active). Lives in: requirements/operations.md › Where things run.

### R2-Q1f · A simple Plan B when 5G drops · 2026-11-24 · Amended by D281 (the laptop's place)
The laptop sits in the front row or at the side of the stage, so its keys and the Wii remote are in reach, and a console on the laptop's hotspot loads from the laptop and talks to it directly. The user asked to keep it simple. (Asked in three versions; this is the final one.)
By: the user. Source: show-ui-and-platform-decisions.md › Hosting and architecture (Plan B); transcript 2026-11-24T01:35Z. Lives in: requirements/operations.md › Plan B and resume codes, Fallbacks.

### R2-Q2 · What the screens are built with · 2026-11-24 · Superseded by R2-Q2b
The user wanted typed code (never untyped JS), no React, and to confirm the framework.
By: the user. Source: transcript 2026-11-23T23:25Z.

### R2-Q2b · TypeScript, Vite and Svelte 5 · 2026-11-24 · Active
TypeScript everywhere with Vite, Svelte 5 for the console, Admin and player app, plain TypeScript for the projector scenes. The engine was converted to `.ts` too. Never React.
By: the user. Source: show-ui-and-platform-decisions.md › Stack; transcript 2026-11-24T00:24Z. Supersedes: R2-Q2. Lives in: docs/team.md.

### R2-Q3 · "Ronda" and "Partida" on screen · 2026-11-24 · Superseded by R2-Q3b
Rejected: in the town "quina" means both the round and the game, so new words would confuse people.
By: the user. Source: transcript 2026-11-23T23:41Z.

### R2-Q3b · The words on screen · 2026-11-24 · Amended by D24
Rounds are "Quina 3", a Line is "Línia", the full-card win is "Quina!" ("premi de quina"), and the night is just "Quina Musical". The user's "q3d yes" was read as Q3b.
By: the user. Source: show-ui-and-platform-decisions.md › Rules of the game; transcript 2026-11-24T01:05Z. Supersedes: R2-Q3. Lives in: requirements/screens.md › Every screen.

### R2-Q4 · One shared tablet · 2026-11-24 · Active
Not two tablets: the presenters share one.
By: the user. Source: transcript 2026-11-23T23:41Z. Lives in: requirements/screens.md › Console.

### R2-Q5 · Several winners · 2026-11-24 · Amended by D48
Winners on the same landing agree on the split; an unclaimed win is lost. "Not registered as sold" is a warning, not a rejection; a card of the wrong type is invalid. The user proposed the tie-free Shuffle (R2-Q5b).
By: the user. Source: show-ui-and-platform-decisions.md › Rules of the game; transcript 2026-11-23T23:41Z. Lives in: requirements/game-rules.md › Ties, late claims and going back, The Check.

### R2-Q5b · The tie-free Shuffle · 2026-11-24 · Active
The Shuffle reshuffles deterministically from the same seed until neither the first Line nor the first Quina is shared by two cards in play. The rule is public.
By: the user. Source: show-ui-and-platform-decisions.md › Rules of the game (Shuffle); transcript 2026-11-24T01:05Z. Lives in: requirements/game-rules.md › Ties, late claims and going back.

### R2-Q6 · A 4:3 projector, far away · 2026-11-24 · Active
Only big elements; ready for 16:9 too.
By: the user. Source: show-ui-and-platform-decisions.md › Projector; transcript 2026-11-23T23:41Z. Lives in: requirements/screens.md › Projector.

### R2-Q7 · Design before code · 2026-11-24 · Active
Every screen and animation starts as a mockup artifact for the user's feedback.
By: the user. Source: show-ui-and-platform-decisions.md › Who builds what; transcript 2026-11-23T23:41Z. Lives in: docs/team.md; requirements/screens.md › Every screen.

### R2-Q8 · The console opens on the tech's phone too · 2026-11-24 · Active
The same console page opens on the admin phone, and several consoles at once must work. No separate admin version of the controls.
By: the user. Source: show-ui-and-platform-decisions.md › Console; transcript 2026-11-23T23:41Z. Lives in: requirements/screens.md › Console.

### R2-Q9 · A new player app · 2026-11-24 · Active
The phone app is built completely new.
By: the user. Source: transcript 2026-11-23T23:45Z. Lives in: requirements/screens.md › Player app.

### R2-Q10 · Juicy for players, simpler inside · 2026-11-24 · Amended by P8
The projector and player app get a juicy video-game style; the console and Admin can be simpler, but the console's layout must be planned in advance.
By: the user. Source: show-ui-and-platform-decisions.md › Style and assets; transcript 2026-11-23T23:45Z. Lives in: requirements/screens.md › Every screen.

### R2-Q11 · Who decides a Check · 2026-11-24 · Amended by D33, D49
A number outside the printed cards is invalid. "Not sold" is only a private warning. A presenter confirms or invalidates every card, and both are recorded. Forgeries are assumed not to happen.
By: the user. Source: show-ui-and-platform-decisions.md › Rules of the game (Validity); transcript 2026-11-24T00:10Z. Lives in: requirements/game-rules.md › The Check.

### R2-Q12 · Late claims · 2026-11-24 · Amended by D50
The first to claim wins; claims on the same landing share. A late claimer wins if nobody else claimed. The user's own view on the other late cases (the late claimer shouldn't take the prize alone) needed the team's confirmation.
By: the user. Source: show-ui-and-platform-decisions.md › Rules of the game (Claims); transcript 2026-11-24T00:10Z. Lives in: requirements/game-rules.md › Ties, late claims and going back.

### R2-Q13 · Several claims at once · 2026-11-24 · Active
Every claimed card is checked before the round moves on.
By: the user. Source: transcript 2026-11-24T00:10Z. Lives in: requirements/game-rules.md › Claims.

### R2-Q14 · The Shuffle, with no fairness proof · 2026-11-24 · Active
The presenters start the round and the Shuffle runs, with an item-box style sound; the covers fly in an order unrelated to the Queue. No fairness code on screen: a code the organizers show proves nothing. Trust comes from familiar animations, and anyone curious can have an AI read the public code. The seeds are kept for debugging. (A revised fairness-code proposal was rejected.)
By: the user. Source: show-ui-and-platform-decisions.md › Rules of the game (Shuffle); transcript 2026-11-24T00:10Z, 00:35Z. Lives in: requirements/show-and-music.md › The Shuffle and the Queue.

### R2-Q15 · What the Interval shows · 2026-11-24 · Superseded by D27, D32
Next prizes in rotation and last round's winning card numbers were dropped by prize secrecy and by "no winning card numbers". The countdown, progress and sponsor thanks stay.
By: the user. Source: transcript 2026-11-24T00:10Z. Lives in: requirements/screens.md › Projector.

### R2-Q16 · Prize and sponsor data · 2026-11-24 · Amended by D31, R2-Q28
Entered in bulk by an AI agent, and logos need cleaning (many are JPEGs with white backgrounds or padding).
By: the user. Source: show-ui-and-platform-decisions.md › Admin; transcript 2026-11-24T00:10Z. Lives in: requirements/screens.md › Admin; requirements/game-rules.md › Sponsors.

### R2-Q17 · The cheat sheet, printed too · 2026-11-24 · Active
The cheat sheet is on the tablet and as a basic printable PDF, loaded from the organizers' spreadsheet by an agent. Little effort on the paper version.
By: the user. Source: show-ui-and-platform-decisions.md › Who builds what; transcript 2026-11-24T00:10Z. Lives in: requirements/screens.md › Cheat sheet.

### R2-Q18 · "Final Lap!" at late · 2026-11-24 · Active
The fanfare plays when the Phase first reaches late, once per climb, and is also on the pad, with a console switch to turn it off. Playing it at final would give the ending away.
By: the user. Source: show-ui-and-platform-decisions.md › Style and assets (Audio); transcript 2026-11-24T00:12Z. Lives in: requirements/show-and-music.md › Phase, Heat and the Final Lap.

### R2-Q19 · Names for the screens · 2026-11-24 · Amended by D14
Projector, Console, Admin, Player app.
By: the user. Source: transcript 2026-11-24T01:05Z. Lives in: GLOSSARY.md.

### R2-Q20 · What the console contains · 2026-11-24 · Amended by D15, D34
The content list by moment, with the user's changes: risky buttons need a long press with an animation, and a tap shows a "hold to confirm" popover; possible winners hidden until asked for; the Celebration music is only a suggested default; a winner-name field plus notes; the Interval countdown is only a guide, because a round never starts by itself.
By: the user. Source: show-ui-and-platform-decisions.md › Console; transcript 2026-11-24T01:05Z. Lives in: requirements/screens.md › Console.

### R2-Q21 · The console's shape · 2026-11-24 · Active
Landscape on the tablet, portrait on a phone, with Next, Hold and Claim in the same places in both.
By: the user. Source: show-ui-and-platform-decisions.md › Console; transcript 2026-11-24T01:05Z. Lives in: requirements/screens.md › Console.

### R2-Q22 · One owner for the whole console · 2026-11-24 · Active
The UI/UX role builds the whole console, show controls included; the engine role owns the engine and the protocol.
By: the user. Source: show-ui-and-platform-decisions.md › Who builds what; transcript 2026-11-24T01:14Z. Lives in: docs/team.md.

### R2-Q23 · What Admin contains · 2026-11-24 · Amended by R2-Q36, D22
Setup (cards in play as ranges, the rounds plan, prizes and sponsors with bulk JSON import and export, the Schedule), the night (start and end, Plan B resume, winners, cards opened on phones), player-app settings and tools.
By: the user. Source: show-ui-and-platform-decisions.md › Admin; transcript 2026-11-24T01:35Z. Lives in: requirements/screens.md › Admin.

### R2-Q24 · The projector during a round · 2026-11-24 · Amended by D2, D32
The drum, the current song big, only the last 3 songs, the round name and the Heat; no QR or URL during play. The user asked for the other states too (R2-Q25).
By: the user. Source: show-ui-and-platform-decisions.md › Projector; transcript 2026-11-24T01:35Z. Lives in: requirements/screens.md › Projector.

### R2-Q25 · The show's states · 2026-11-24 · Amended by D21, D26, D27, D32, D34
The states table for the projector and phones: before the Game, round start, in play, Hold, Claim and Check, Celebration, Interval, after the Game, technical pause.
By: the user. Source: show-ui-and-platform-decisions.md › Projector, Player app; transcript 2026-11-24T01:53Z. Lives in: requirements/screens.md › Projector, Player app.

### R2-Q26 · Where the show runs: A+ · 2026-11-24 · Active; amended by D324, D326
An installed show laptop (repo, Node, the local relay, the cloud link) with its media pulled from the cloud, so any laptop is show-ready with one setup command. The offline hotspot console and the best-quality blends stay. "Nothing installed" is deferred until after this year's event.
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T17:35Z. Lives in: requirements/operations.md › Where things run, The spare laptop.

### R2-Q27 · Signatures picked automatically · 2026-11-24 · Amended by D9
The best candidate above a quality score is used, with a veto per song; no approval of every candidate by hand.
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T08:53Z. Lives in: requirements/show-and-music.md › Teases, Signatures and Decoys.

### R2-Q28 · A private logo library, in JPEG XL · 2026-11-24 · Active
Logos are other businesses' artwork: kept privately in the cloud, cleaned in bulk keeping the originals, picked from Admin. Images are JPEG XL with a PNG or JPEG fallback, never WebP.
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T08:53Z. Lives in: requirements/screens.md › Every screen, Admin.

### R2-Q29 · The repo layout; not a proof of concept · 2026-11-24 · Active
apps/, packages/, tools/prep, data/ and legacy/2025. The user: the new code is this year's app, not a POC.
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T08:49Z, 08:53Z. Supersedes: R1-Q32. Lives in: docs/team.md.

### R2-Q30 · The Desgraciat round · 2026-11-24 · Amended by D43, D44, D57, D62
The round the user introduced at 09:25Z: a card is out as soon as any of its songs lands; the last standing wins; the console privately shows the cards still standing and the presenters call the winner; the Shuffle avoids a tie at the end; the Check shows none of its songs landed; Phase and Heat climb as fewer cards stand; phones show "Dempeus" or "Assegut"; one per night, movable. Which card type it uses was left open here.
By: the user. Source: show-ui-and-platform-decisions.md › Changes (The Desgraciat round); transcript 2026-11-24T09:25Z, 17:15Z. Lives in: requirements/game-rules.md › The Quina del Desgraciat.

### R2-Q31 · The presenters' eight actions · 2026-11-24 · Amended by D34
Següent, Parlem (Hold, ducked), Aguanta (new: no landing, full volume, from the user's request), Suspens, Enrere (long press), Comprovar cartró, Efectes, Ritme. The user asked to define the Wii mapping (R2-Q38).
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T11:59Z, 12:06Z. Lives in: requirements/show-and-music.md › The presenters' actions.

### R2-Q32 · A subtle near-win cue · 2026-11-24 · Active
The missing song is gently highlighted on that card's grid. No banner, and no win is ever announced.
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T12:06Z. Supersedes: P3, P14. Lives in: requirements/screens.md › Player app.

### R2-Q33 · This year's hooks are detected automatically · 2026-11-24 · Amended by D47
Detected from the song's structure, an energy jump and the vocals coming in, snapped to phrases; the user approves, rejects or nudges each one on the audition page.
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T12:06Z. Lives in: requirements/songs-and-cards.md › Hooks.

### R2-Q34 · The Wii mapping, first version · 2026-11-24 · Superseded by R2-Q37
The user asked to iterate: A only as a hold button, HOME for auto-advance, Claim off the remote.
By: the user. Source: transcript 2026-11-24T17:15Z.

### R2-Q35 · A round's prizes unlock at its intro · 2026-11-24 · Active
Not in the Interval, as proposed: a round's bundle appears on the projector and phones at the round's intro, when the presenters present it.
By: the user. Source: show-ui-and-platform-decisions.md › Changes (Prize secrecy); transcript 2026-11-24T17:15Z. Lives in: requirements/game-rules.md › Prize secrecy.

### R2-Q36 · Card types come from the card generation · 2026-11-24 · Active
Type, colour, title and price come from the generated cards' files, not from Admin. Admin only chooses which type each round uses.
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T17:15Z. Lives in: requirements/songs-and-cards.md › Card types; requirements/game-rules.md › The night's rounds.

### R2-Q37 · The Wii mapping, second version · 2026-11-24 · Superseded by R2-Q38
The user changed it again: − and + both Parlem, 1 and 2 held for Enrere, B held for Aguanta with a shake into Suspens, A for Següent, and a dialog showing the mapping.
By: the user. Source: transcript 2026-11-24T17:33Z.

### R2-Q38 · The Wii mapping · 2026-11-24 · Amended by D34, D36
A Següent; B held Aguanta; B held plus 3 strong shakes becomes Suspens, letting go lands; − or + Parlem; 1 or 2 held 1.5 s Enrere; HOME auto-advance on/off with different rumbles; D-pad 4 effects; Claim on the console only. Every action rumbles. An accidental A is safe, since Parlem and Aguanta cancel a running transition. A "Comandament" dialog shows the mapping.
By: the user. Source: show-ui-and-platform-decisions.md › Changes (Wii remote mapping); transcript 2026-11-24T17:33Z. Supersedes: R2-Q34, R2-Q37. Lives in: requirements/show-and-music.md › The presenters' actions; requirements/screens.md › Wii remote.

### P1 · Adding cards on the phone · 2026-11-24 · Active
Scan more QRs or type on a big "Afegir cartró" pad; each card has a colour and an optional name; removing asks first; cards stay on the phone, with no account; special cards show only in the special round.
By: the user. Source: show-ui-and-platform-decisions.md › Player app; transcript 2026-11-24T00:24Z. Lives in: requirements/screens.md › Player app.

### P2 · The latest song is never flagged · 2026-11-24 · Superseded by D17
Option (a): the phone never marked or flagged the latest song. Gone with the grace rule.
By: the user. Source: transcript 2026-11-24T00:24Z.

### P3 · The "1 song away" banner · 2026-11-24 · Superseded by R2-Q32
The user changed the marking rule here: the latest song is marked for a Line, never for a Bingo, and the app never says a Line is complete.
By: the user. Source: transcript 2026-11-24T00:24Z.

### P3b · The quiet grace rule · 2026-11-24 · Superseded by D17
The latest song stays unmarked only when it would complete a card, as an unexplained pleasant surprise; the app never says it gets marked later.
By: the user. Source: transcript 2026-11-24T01:14Z.

### P4 · The phone's five tabs · 2026-11-24 · Superseded by D19
Accepted for now, to be revisited after seeing the design. The reel stays generic until the landing, because a phone may only learn a song at its landing.
By: the user. Source: transcript 2026-11-24T00:24Z.

### P5 · Interface sounds, on by default · 2026-11-24 · Active
Interface sounds only, on by default. Admins can change the default for everyone remotely, but a player's own choice wins.
By: the user. Source: show-ui-and-platform-decisions.md › Player app; transcript 2026-11-24T00:24Z. Lives in: requirements/screens.md › Player app, Admin.

### P6 · Catalan only · 2026-11-24 · Active
No Spanish option.
By: the user. Source: transcript 2026-11-24T00:24Z. Lives in: requirements/screens.md › Every screen.

### P7 · Grandmother-proof · 2026-11-24 · Active
No install or account, big targets, high contrast, large text, one thumb, at most 2 taps away, plain words.
By: the user. Source: show-ui-and-platform-decisions.md › Player app; transcript 2026-11-24T00:24Z. Lives in: requirements/screens.md › The grandmother test.

### P8 · One game style everywhere · 2026-11-24 · Active
One mobile-game, Christmas design system for every screen. Barrakudes colours and the ninos are a starting point the user may drop.
By: the user. Source: show-ui-and-platform-decisions.md › Style and assets; transcript 2026-11-24T00:24Z. Lives in: requirements/screens.md › Every screen.

### P9 · The ninos in the repo · 2026-11-24 · Active
They may be committed, organised in a better place (now `brand/ninos/`). Only family-friendly ones are used.
By: the user. Source: show-ui-and-platform-decisions.md › Style and assets; transcript 2026-11-24T00:24Z. Lives in: requirements/screens.md › Every screen.

### P10 · A year-tagged QR · 2026-11-24 · Active
This year's cards are new, with a new paper colour and title, and their QR uses a link with the year (`/26/123`). Last year's `?c=` links show "Aquest cartró és de l'any passat". (First answered "same format"; the revised question was accepted.)
By: the user. Source: show-ui-and-platform-decisions.md › Player app; transcript 2026-11-24T00:35Z, 01:35Z. Lives in: requirements/songs-and-cards.md › The printed QR.

### P11 · Cards opened on phones · 2026-11-24 · Active
Admin sees which card numbers have been opened on phones, anonymously.
By: the user. Source: transcript 2026-11-24T00:35Z. Lives in: requirements/screens.md › Admin.

### P12 · Clearing last year's data on phones · 2026-11-24 · Amended by D4
The new app clears last year's service worker, caches and storage, and has an "Esborrar dades" button. Cards are kept per edition, so a rehearsal or a new Game never wipes them (D4).
By: the user, who asked that old phone data be cleaned up. Source: show-ui-and-platform-decisions.md › Player app; transcript 2026-11-24T00:35Z, 01:14Z. Lives in: requirements/game-rules.md › The Game and its edition; requirements/screens.md › Player app.

### P13 · Don't prepare the draft playlist yet · 2026-11-24 · Active
Work with last year's songs, enough to test everything and especially the effects; prepare the cards and songs once the playlist is final.
By: the user. Source: transcript 2026-11-24T01:14Z. Lives in: requirements/songs-and-cards.md › The pool.

### P14 · The banner names the missing song · 2026-11-24 · Superseded by R2-Q32
Option (a), until the banner was dropped.
By: the user. Source: transcript 2026-11-24T01:35Z.

### P15 · No hints from the screen · 2026-11-24 · Amended by D17, R2-Q32
A completed Line shows plain marks, with no glow or row highlight. The banner and end-of-round reveal parts no longer apply.
By: the user. Source: show-ui-and-platform-decisions.md › Player app; transcript 2026-11-24T01:35Z. Lives in: requirements/screens.md › Player app.

### ADR-0003 · The cloud owns the Game, the laptop owns playback · 2026-11-24 · Active
[adr/0003-cloud-owns-the-game-laptop-owns-playback.md](adr/0003-cloud-owns-the-game-laptop-owns-playback.md). From R2-Q1e, with the free tier of R2-Q1b. Its offline resume uses the round's resume code (D4); R2-Q26 keeps the laptop installed.
By: the user. Lives in: requirements/operations.md › Where things run, Plan B and resume codes, The free tier.

---

## Later decisions

### D1 · Animations are features · 2026-11-24 · Active
Every animation is planned and described (trigger, timing, sound, fallback) before it's coded, because animations are features.
By: the user. Source: transcript 2026-11-24T02:35Z; packages/ui/ANIMATIONS.md. Lives in: requirements/screens.md › Every screen.

### D2 · The first look at the mockups · 2026-11-24 · Active
The style is approved. The projector's drum goes big from side to side, outside any box, with the last 3 songs in a row under it; the Check uses less padding for a bigger card; the console gets icons on its buttons, the next song's cover, and a light theme (keeping both themes for the console only).
By: the user. Source: transcript 2026-11-24T02:35Z. Lives in: requirements/screens.md › Projector, Console.

### D3 · Generated song data stays out of git · 2026-11-24 · Active
What can't go in git goes to the private bucket and the database, so any laptop can run the Quina without files from one person's laptop.
By: the user. Source: show-ui-and-platform-decisions.md › Changes (Resolved); transcript 2026-11-24T08:49Z. Lives in: requirements/songs-and-cards.md › Song preparation; requirements/operations.md › Privacy.

### D4 · The overnight defaults accepted · 2026-11-24 · Active
The user approved the rest of the overnight defaults: the visual direction, the default console words (except Hold, see D6), the QR library, the admin login helper, phones keeping cards per edition, rehearsals on another day than the show (they share the free quota), Plan B resume codes, and the overnight screen behaviours.
By: the user. Source: show-ui-and-platform-decisions.md › Changes (Resolved from the open questions); transcript 2026-11-24T08:49Z. Lives in: requirements/operations.md › Plan B and resume codes, Rehearsals; requirements/game-rules.md › The Game and its edition.

### D5 · An icon per card · 2026-11-24 · Active
Each followed card gets its own icon and colour, always corn first, and marks its songs with its own icon. Ten in all: corn (yellow), then cyan, red, green, pink (a heart), orange, purple (grapes), white, black (a top hat) and brown (the Tió).
By: the user, then via canvas. Source: transcript 2026-11-24T08:49Z; canvas 2026-11-24T11:58Z, 13:22Z, 15:30Z. Lives in: requirements/screens.md › Player app.

### D6 · The Hold button reads "Parlem" · 2026-11-24 · Active
Not "Espera": "Parlem", with a microphone icon.
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T08:49Z, 09:36Z. Lives in: requirements/show-and-music.md › The presenters' actions.

### D7 · Lighter early, impacts rare · 2026-11-24 · Active
Not every transition should be intense: light, quick, well-made ones at the start of a round, growing with the Phase, always produced DJ moves and never bare fades. The orchestra hit played too often: impacts are rare early, and the orchestra hit only comes late or in final, with a cooldown.
By: the user. Source: mixer-design-decisions.md › Changes after the first listen; transcript 2026-11-24T09:15Z. Lives in: requirements/show-and-music.md › Transitions.

### D8 · Vocal entries and call and response · 2026-11-24 · Active
A song whose lyrics start suddenly gets a quick, clean move into the voice. When both songs have vocals, they can feel continuous: a line of one answered by a line of the other.
By: the user. Source: mixer-design-decisions.md › Changes after the first listen; transcript 2026-11-24T09:15Z. Lives in: requirements/show-and-music.md › Transitions.

### D9 · Signatures are instrumental teases before the landing · 2026-11-24 · Active
Signatures were often lyrics played after the landing, which felt repetitive. They are instrumental pieces (an intro riff, the part before the chorus) teased before the next song lands.
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T09:15Z. Amends: R1-Q22, R2-Q27. Lives in: requirements/show-and-music.md › Teases, Signatures and Decoys.

### D10 · Suspense keeps the current song · 2026-11-24 · Active; amended by D457 (no phrase loop under the build), D683 (three songs; the song stops)
The playing song keeps going during a Suspense. The drum hovers over about 3 pending songs while their Decoys tease, then resolves to the real next song.
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T09:25Z. Amends: R1-Q18. Lives in: requirements/show-and-music.md › The presenters' actions.

### D11 · The drum holds only pending songs · 2026-11-24 · Active
Landed songs leave the drum; Back puts one back.
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T09:25Z. Lives in: requirements/show-and-music.md › The drum and the Landing.

### D12 · The round order can change live · 2026-11-24 · Active
Admin edits upcoming rounds during the event, for example to move the Desgraciat, and the laptop picks the changes up.
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T09:25Z. Lives in: requirements/game-rules.md › The night's rounds.

### D13 · Landings on the phrase · 2026-11-24 · Active
Songs "end at any moment and start at any moment". The playing song leaves at the end of a 4- or 8-bar phrase and the next lands on its downbeat; a presenter's Next waits up to about 11 s for a boundary; over 90% of landings on a phrase.
By: the user. Source: mixer-design-decisions.md › Changes after the first listen; transcript 2026-11-24T09:29Z. Lives in: requirements/show-and-music.md › Transitions.

### D14 · No device label in the console header · 2026-11-24 · Active
"Tauleta" in the header adds nothing; the device's name is in the menu.
By: the user via canvas. Source: canvas 2026-11-24T11:28Z; show-ui-and-platform-decisions.md › Changes. Amends: R2-Q19, R2-Q20. Lives in: requirements/screens.md › Console.

### D15 · The console's crystal ball, "Futur" · 2026-11-24 · Active
A tab hidden until a presenter taps "Mirar el futur": a chart of how many cards have each number of marked songs, the songs left to the first possible Line and Quina, and the possible winners. Private: never on phones or the projector.
By: the user via canvas. Source: canvas 2026-11-24T11:37Z; show-ui-and-platform-decisions.md › Changes. Supersedes: R1-Q35. Lives in: requirements/screens.md › Console.

### D16 · Times in am/pm · 2026-11-24 · Active
One setting, easy to change back. Where it would wrap, the am/pm can go, since the night is all pm.
By: the user via canvas. Source: canvas 2026-11-24T11:40Z, 14:06Z. Lives in: requirements/screens.md › Every screen.

### D17 · No grace rule · 2026-11-24 · Active
The rule not to mark the last song overcomplicated the design. Phones mark every landed song, the latest included, but never announce or celebrate a Line or a Quina: players must claim.
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T11:59Z. Supersedes: P2, P3b; amends P15. Lives in: requirements/screens.md › Player app.

### D18 · Only the current round's history · 2026-11-24 · Active
Players don't see earlier rounds' songs.
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T11:59Z. Lives in: requirements/screens.md › Player app.

### D19 · The player app's three tabs · 2026-11-24 · Active (U10 may replace it); amended by D530 (the view after adding a card is saved)
Ara (the drum on top, then a Historial | Cartrons switch, remembered per device), Premis and Horari, plus a menu screen with the player's cards, sounds, last year's card and "Esborrar dades". The 4-tab alternative was dropped.
By: the user, then via canvas. Source: transcript 2026-11-24T11:59Z; canvas 2026-11-24T13:28Z; show-ui-and-platform-decisions.md › Changes. Supersedes: P4. Lives in: requirements/screens.md › Player app.

### D20 · Phones offline keep their screens · 2026-11-24 · Active
Offline, the phone shows its normal screens, visibly marked as offline, rather than a full-screen notice.
By: the user via canvas. Source: canvas 2026-11-24T13:31Z. Lives in: requirements/screens.md › Player app.

### D21 · The night's preview before the Game · 2026-11-24 · Amended by D61, D526
Before the Game, the projector and phones show the night's rounds (regular, Desgraciat, Especial) and each card type with its colour, making clear which card is only for the Especial.
By: the user via canvas. Source: canvas 2026-11-24T13:59Z, 16:12Z. Amends: R2-Q25. Lives in: requirements/screens.md › Projector, Player app.

### D22 · The edition's name is set in Admin · 2026-11-24 · Active; amended by D280
This year "Quina Quina 3".
By: the user via canvas. Source: canvas 2026-11-24T14:00Z. Lives in: requirements/game-rules.md › The Game and its edition.

### D23 · Round icons · 2026-11-24 · Active
The Quina Especial uses a star and the Desgraciat a sad face (eyes and mouth, no circle).
By: the user via canvas. Source: canvas 2026-11-24T14:05Z. Lives in: requirements/screens.md › Projector.

### D24 · Names on screen · 2026-11-24 · Active
The special round is "Quina Especial", with no number; numbering appears only as "Quina X de Y". The schedule is "Horari" ("Programa" sounds like software). Card numbers are written "#123".
By: the user via canvas. Source: canvas 2026-11-24T14:11Z, 14:15Z, 14:23Z. Amends: R2-Q3b, P4. Lives in: requirements/screens.md › Every screen; requirements/game-rules.md › The night's rounds.

### D25 · Horari off schedule · 2026-11-24 · Active
Real times for what has happened, and "~" predictions for what's next.
By: the sessions, agreed, answering the user's canvas question. Source: canvas 2026-11-24T14:13Z; show-ui-and-platform-decisions.md › Changes. Lives in: requirements/screens.md › Player app.

### D26 · No how-to-play text · 2026-11-24 · Active
Not on the projector or phones: the presenters explain the game.
By: the user via canvas. Source: canvas 2026-11-24T14:33Z, 15:08Z. Amends: R2-Q25. Lives in: requirements/screens.md › Projector, Player app.

### D27 · Prize secrecy · 2026-11-24 · Active; amended by D580 (three reveal options), D590 (round 1 hidden until its intro)
Prizes stay secret until the presenters disclose them: future rounds show locked, game-style. Round 1's are visible before the night, so a new player sees what the page holds, and an "everything secret" option exists. The cloud enforces it, so locked prizes never reach the public feed. The moment of the reveal is R2-Q35.
By: the user via canvas. Source: canvas 2026-11-24T14:48Z, 16:06Z; show-ui-and-platform-decisions.md › Changes. Supersedes: R2-Q15's prizes; amends R1-Q15, R1-Q23. Lives in: requirements/game-rules.md › Prize secrecy.

### D28 · Adding a card asks before leaving · 2026-11-24 · Active
Leaving the add-card pad with a number typed asks first.
By: the user via canvas. Source: canvas 2026-11-24T14:56Z. Lives in: requirements/screens.md › Player app.

### D29 · The card-stacking scroll · 2026-11-24 · Pending (U11)
Cards stack on each other as you scroll (the user: "I will need to confirm this"). Default: specced in ANIMATIONS.md, not built.
By: the user via canvas (proposal). Source: canvas 2026-11-24T15:28Z. Lives in: requirements/screens.md › Player app.

### D30 · The player drawers · 2026-11-24 · Pending (U10)
The user's proposal: one "now" home screen, two corner buttons (Premis, Horari) opening stacked drawers with native-quality gestures; the user also suggested calling "Ara" "songs". Default: the three tabs (D19).
By: the user via canvas (proposal). Source: canvas 2026-11-24T13:31Z, 15:48Z, 15:50Z. Lives in: requirements/screens.md › Player app.

### D31 · Prizes come in bundles · 2026-11-24 · Active
Each Line and Quina has many prizes, usually with one or two headline ones. Screens show the bundle, headline prizes first, never a single prize.
By: the user via canvas. Source: canvas 2026-11-24T16:40Z; show-ui-and-platform-decisions.md › Changes. Amends: R1-Q23, R2-Q16. Lives in: requirements/game-rules.md › Prizes and bundles.

### D32 · No winning card numbers; no QR in the Interval · 2026-11-24 · Active; amended by D315
"People don't care who won unless it's them": no winning card numbers on the projector or phones. They aren't secret (the Check shows the card), so the feed keeps them, and a phone celebrates when a confirmed winner is one of its own cards. No QR in the Interval: by then everyone has the app open.
By: the user via canvas. Source: canvas 2026-11-24T16:42Z, 16:53Z. Amends: R2-Q15, R2-Q24, R2-Q25. Lives in: requirements/screens.md › Projector, Player app; requirements/game-rules.md › Winners.

### D33 · A wrong card type fails the Check · 2026-11-24 · Active
The Check first checks the card's type for the round, and a wrong type fails as its own reason.
By: the user via canvas. Source: canvas 2026-11-24T16:52Z. Amends: R2-Q11. Lives in: requirements/game-rules.md › The Check; requirements/screens.md › Projector.

### D34 · "Pausa", and two levels per button · 2026-11-24 · Active
For a very long break mid-round: no song lands, the Interval music plays, and the projector and phones show a pause screen. Holding Parlem on the console enters it, and holding − or + on the Wii. Each button has two levels: Parlem → Pausa, Aguanta → Suspens, shown visually. On the console's bottom row, Enrere takes a quarter to a third, with a very short "hold it" hint inside, and Comprovar cartró the rest.
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T17:47Z. Amends: R2-Q31, R2-Q38. Lives in: requirements/show-and-music.md › The presenters' actions; requirements/screens.md › Console.

### D35 · The Efectes pads are icons · 2026-11-24 · Active
Icons, not words. The word version is kept as a separate board.
By: the user via canvas. Source: canvas 2026-11-24T17:58Z. Lives in: requirements/screens.md › Console.

### D36 · Wii A follows the default action · 2026-11-24 · Active
A always means "go ahead with the default action": during a Check, approve when it passed and reject when it failed; elsewhere, the console's primary button. Every console control a Wii button triggers shows a badge for it, and holds are shown as holds.
By: the user. Source: show-ui-and-platform-decisions.md › Changes; transcript 2026-11-24T18:08Z. Amends: R2-Q38. Lives in: requirements/show-and-music.md › The presenters' actions; requirements/screens.md › Console.

### D37 · Pause reuses the pause state · 2026-11-24 · Active
Pausa reuses the existing pause command and state; during a pause the engine plays the Interval music instead of Hold music, and the round resumes with a normal transition.
By: the orchestrator. Source: apps/show/docs/HANDOFF.md › Decided since the pause; commit a11a224. Lives in: requirements/show-and-music.md › The presenters' actions.

### D38 · The Suspense release lands on the phrase · 2026-11-24 · Pending (U13); amended by D683
The release lands on the outgoing song's phrase boundary, up to about 9 s later. The alternative is a 2-bar boundary, about twice as fast. Default: the phrase.
By: the Sound engine session (default). Source: open-questions.md › U13. Lives in: requirements/show-and-music.md › The presenters' actions.

### D39 · Signatures stay rare · 2026-11-24 · Pending (U13)
Instrumental-only Signatures play in about 5% of transitions. Default: keep it, and pick more by hand while reviewing this year's songs.
By: the Sound engine session (default). Source: open-questions.md › U13. Lives in: requirements/show-and-music.md › Teases, Signatures and Decoys.

### D40 · Cards drawn as the printed grid · 2026-11-24 · Pending (U21)
Each card is the 3×4 printed grid, with titles of about 12–13 px. Default: the grid stays; a "Lletra gran" list view is possible.
By: the Frontend session (default). Source: open-questions.md › U21. Lives in: requirements/screens.md › Player app.

### D41 · The printed cards' songs are public · 2026-11-24 · Pending (U22)
Phones need every card's songs, so the cards file is public. A per-card secret in the QR would make adding a card by number much harder. Default: public; the orchestrator agrees.
By: the Backend session and the orchestrator (default). Source: open-questions.md › U22. Lives in: requirements/operations.md › Privacy.

### D42 · The old Decoys experiment is retired · 2026-11-25 · Active
The separate Decoys experiment is gone. A Decoy is now only what a Suspense teases.
By: the orchestrator. Source: apps/show/docs/HANDOFF.md; commit fd07f2e. Supersedes: R1-Q32's Decoys experiment; amends R1-Q17. Lives in: requirements/show-and-music.md › Teases, Signatures and Decoys.

### D43 · The Desgraciat's standing set is the cards in play · 2026-11-25 · Active
The standing cards are the round's cards in play of its card type, since the ranges can't tell sold from unsold. Its thresholds come from the count alone.
By: the orchestrator. Source: apps/show/docs/HANDOFF.md › Decided since the pause. Amends: R2-Q30. Lives in: requirements/game-rules.md › The Quina del Desgraciat.

### D44 · The Desgraciat's details · 2026-11-25 · Amended by D62
Auto-advance stops at one card standing. There's no Line: the only prize is the last standing card's bundle. A standing Check stops at the first landed song (the card has fallen). The Celebration title "DEMPEUS!" was proposed here.
By: the sessions, agreed. Source: show-ui-and-platform-decisions.md › Changes (The Desgraciat round); packages/ui/HANDOFF.md. Amends: R2-Q30. Lives in: requirements/game-rules.md › The Quina del Desgraciat; requirements/show-and-music.md › Auto-advance, Pace and Drift.

### D45 · Two Desgraciat board points · 2026-11-25 · Pending (U7)
Defaults: the projector shows no standing count (console only, since it includes unsold cards), and a fallen card shows the sitting nino.
By: the Frontend session (default). Source: open-questions.md › U7. Lives in: requirements/screens.md › Projector.

### D46 · Today's storage format stays · 2026-11-25 · Active
About 68 MB a song: the draft's 86 songs fit R2's free 10 GB once last year's pool is pruned. A lighter format (about 20 MB a song) is measured and kept as a contingency if the playlist grows past about 100 songs.
By: the orchestrator, with the Sound engine session. Source: apps/cloud/docs/HANDOFF.md, apps/show/docs/HANDOFF.md; docs/timeline.md › Risks. Lives in: requirements/operations.md › Storage.

### D47 · Provisional bulk hook approval, for tests only · 2026-11-25 · Active
Each song's top automatic hook can be approved in bulk, marked provisional everywhere with a preflight warning, so a new pool can be rehearsed before the user's approval pass ends. It never replaces that pass.
By: the orchestrator. Source: apps/show/docs/HANDOFF.md › The next queue. Amends: R2-Q33. Lives in: requirements/songs-and-cards.md › Hooks.

### D48 · Only one Line per round · 2026-11-25 · Active
By: the user. Source: event.md › One round; transcript 2026-11-25T00:41Z. Amends: R2-Q5. Lives in: requirements/game-rules.md › A regular round.

### D49 · The Check's result decides · 2026-11-25 · Amended by D109, D121
In a strange case the presenters can still reject a card that passed, but they can never accept a card that failed. The console never offers to accept a failed card.
By: the user (event.md). Source: event.md › Claims and checks; commits ff13a81, 233e3a3. Amends: R2-Q11, R1-Q24. Lives in: requirements/game-rules.md › The Check; requirements/screens.md › Console.

### D50 · Other late claims are decided on the spot · 2026-11-25 · Active
A late claimer still wins if nobody else claimed. Any other late case is decided by the team on the spot, helped by the console's "complete since song N". No further rule to settle.
By: the user (event.md). Source: event.md › Claims and checks; show-ui-and-platform-decisions.md › Changes. Amends: R2-Q12. Lives in: requirements/game-rules.md › Ties, late claims and going back.

### D51 · Winners by name or by slip · 2026-11-25 · Active
A winner is noted by their name, or by a numbered slip handed to them, and collects the prize later with their card or slip.
By: the user (event.md). Source: event.md › Claims and checks. Lives in: requirements/game-rules.md › Winners.

### D52 · An optional slip number on the winner form · 2026-11-25 · Active
The console's winner form gets an optional numbered-slip field, next to the name and notes.
By: the orchestrator. Source: packages/ui/HANDOFF.md › The next queue. Lives in: requirements/game-rules.md › Winners; requirements/screens.md › Console.

### D53 · Throw breaks ("parón") · 2026-11-25 · Active
Between some rounds, a break of about 5 minutes for throws to the crowd. The Schedule plans them, and the expected ends include them.
By: the user (event.md). Source: event.md › The night, step by step. Lives in: requirements/show-and-music.md › The Interval and the throw breaks.

### D54 · Fallbacks are requirements · 2026-11-25 · Active
If the presenters reject the tablet, the tech drives the whole show from the laptop and they advance by hand. The Wii remote is the intended controller, with the tablet as its plan B. Both iPad and Android tablets must work.
By: the user (event.md). Source: event.md › The presenters, What must never fail. Lives in: requirements/operations.md › Fallbacks.

### D55 · "The tech" · 2026-11-25 · Active
"El tècnic" is the organizer who runs the laptop; "Admin" names only the page.
By: the user. Source: event.md › Barrakudes and the team; transcript 2026-11-25T00:43Z. Lives in: GLOSSARY.md.

### D56 · Card prices aren't printed, and they drop · 2026-11-25 · Active
A price list hangs at the bar. A normal card's price drops with each regular round played (2025: 1.50 € per regular round still to play; the Desgraciat doesn't count); a special card has a fixed price.
By: the user (event.md). Source: event.md › The cards (Prices); transcript 2026-11-25T00:32Z. Lives in: requirements/songs-and-cards.md › Prices.

### D57 · The Desgraciat: a shared win, normal cards · 2026-11-25 · Active
If the last players standing all sit on the same song, they share the win; "nobody left standing" can't happen while anyone plays. The Desgraciat uses normal cards ("as far as we remember").
By: the user (event.md). Source: event.md › The special rounds, The cards; transcript 2026-11-25T00:41Z. Amends: R2-Q30. Lives in: requirements/game-rules.md › The Quina del Desgraciat; requirements/songs-and-cards.md › Card types.

### D58 · Every sponsor is mentioned · 2026-11-25 · Active
Every prize and its sponsor is read out before each round, money donors included, and every sponsor appears somewhere on the projector during the night.
By: the user (event.md). Source: event.md › Prizes and sponsors (Mention everyone). Lives in: requirements/game-rules.md › Sponsors; requirements/screens.md › Every sponsor appears.

### D59 · The dates · 2026-11-25 · Active; the rehearsal dates Superseded by D82
The night is Sunday 27 December 2026; the playlist is final on 1 December; rehearsals happen before the night, never on the day itself. The rehearsal dates written here (13 and 19 December) were the orchestrator's defaults, which the user doesn't recognise: pending U27.
By: the user (event.md). Source: event.md › When and where, The songs, Timing. Lives in: requirements/operations.md › Rehearsals; docs/timeline.md.

### D60 · No card prices on the projector, for now · 2026-11-25 · Superseded by D61
The default while U5 was open.
By: the orchestrator. Source: commit ff13a81.

### D61 · Card prices on the projector · 2026-11-25 · Active; amended by D518 (comandes's prices, every card type before the Game)
Only the price for the coming round, on that round's Interval screen; the before-the-start screen is round 1's. A normal card is the per-round price × the regular rounds still to play, the coming one included, not counting the Desgraciat; before the Quina Especial, the special card's fixed price. From setup data, never hard-coded. Answers U5.
By: the user. Source: open-questions.md › Answered (U5); transcript 2026-11-25T00:56Z. Supersedes: D60; amends D21. Lives in: requirements/songs-and-cards.md › Prices; requirements/screens.md › Projector.

### D62 · The Desgraciat's Celebration has no title · 2026-11-25 · Amended by D186, D190
"DEMPEUS!" is dropped, and so is the phone's "Dempeus fins al final!". The rest of the Celebration stays, and so do the per-card "Dempeus" / "Assegut" labels. Answers U6. Built in 6857f31; the console keeps a presenters-only label, "Últim cartró dempeus".
By: the user. Source: open-questions.md › Answered (U6); transcript 2026-11-25T00:56Z. Supersedes: D44's "DEMPEUS!" proposal (agreed between the sessions, not by the user). Lives in: requirements/game-rules.md › The Quina del Desgraciat; requirements/screens.md › Projector, Player app.

### D63 · Where "the Check decides" is enforced · 2026-11-25 · Amended by D121
The engine refuses to accept a failed Check (reason `failedCheck`), and the console never offers it. The cloud only flags such a decision in the journal and never refuses it, so the show never stalls on a cloud check.
By: the sessions, agreed. Source: commit 233e3a3; the orchestrator's brief of 2026-11-25. Implements: D49. Lives in: requirements/game-rules.md › The Check.

### D64 · Where the card price rule lives · 2026-11-25 · Active
Each card type in card-types.json carries a `priceRule` (a per-round price for normal cards, a fixed price for special cards), and the protocol's `roundCardPrice` helper gives the price for the coming round, so every screen computes it the same way.
By: the sessions, agreed (Sound engine and Frontend). Source: the orchestrator's brief of 2026-11-25. Implements: D61. Lives in: requirements/songs-and-cards.md › Prices.

### D65 · A new journal value reaches the deployed cloud first · 2026-11-25 · Active
A journal entry the cloud refuses stops the laptop's uploads, and with them every phone update for the rest of the night. So a new value in the journal (a round kind, a win kind, a Check outcome) lands in three steps: the protocol change, then the cloud's acceptance and a redeploy, then the engine journaling it. The cloud also accepts what the engine journals and only flags oddities.
By: the sessions, agreed (Sound engine and Backend). Source: card type per round and the Desgraciat (steps A, B, C); Backend's report of 2026-11-25. Lives in: requirements/operations.md › Where things run.

### D66 · How the songs are downloaded · 2026-11-25 · Active
The download method is the Sound engine's call: any method that passes the quality check without much work for the user. The user downloads by hand only the few songs it can't get. The bot check came from the Mac's VPN, since YouTube asks VPN addresses to sign in. With the VPN paused, last year's spotDL method works again, keeping YouTube's own Opus audio. Answers U1.
By: the user. Source: open-questions.md › Answered (U1); the user's answers of 2026-11-25. Lives in: requirements/songs-and-cards.md › Preparing the songs.

### D67 · This year's printed card, provisionally · 2026-11-25 · Active
The title is "QUINA QUINA! 3", with last year's colours. Both may still change at print time; not a blocker. Answers U2.
By: the user. Source: open-questions.md › Answered (U2). Lives in: requirements/songs-and-cards.md › The card.

### D68 · Card types and amounts, provisionally · 2026-11-25 · Active; amended by D585 (450 and 348)
As in 2025: normal and especial, 399 and 300. May change at print time. Answers U3.
By: the user. Source: open-questions.md › Answered (U3). Lives in: requirements/songs-and-cards.md › Card types, Numbers and amounts.

### D69 · This year's card prices · 2026-11-25 · Active; amended by D518 (screens show comandes's prices)
The same as 2025: a normal card is 1.50 € for each regular round still to play (15 € before round 1), a special card 5 €. Answers U25.
By: the user. Source: open-questions.md › Answered (U25); the 2025 price sheet. Implements: D61, D64. Lives in: requirements/songs-and-cards.md › Prices.

### D70 · In 2025 the special card also played the Desgraciat · 2026-11-25 · Active
The 2025 price sheet lists the special card (5 €) for "Quina especial i quina del desgraciat". It corrects event.md's "the Desgraciat uses normal cards too, as far as we remember". Whether one special card plays both rounds in 2026 is pending U26; meanwhile the plan's Desgraciat plays special cards.
By: the user (a 2025 fact). Source: the 2025 price sheet (organizers' files); the user's answers of 2026-11-25. Lives in: event.md › The cards; requirements/songs-and-cards.md › Card types; requirements/game-rules.md › The Quina del Desgraciat.

### D71 · Cards are sold on the night · 2026-11-25 · Amended by D403
Cards are sold only on the night: at the start, and during it. Printing takes a few hours at a local print shop. The timeline's "sold from about 12 December, printed in about a week" was the orchestrator's assumption, never the user's. Answers U4; the print date is pending U28.
By: the user. Source: open-questions.md › Answered (U4). Supersedes: the timeline's default for U4. Lives in: event.md › The cards; requirements/songs-and-cards.md › Generating and printing; docs/timeline.md.

### D72 · The Desgraciat's board points · 2026-11-25 · Active
The projector doesn't show how many cards still stand (the count includes unsold cards); the console does. A fallen card shows the sitting nino; the squashed nino stays for a failed Check. Answers U7.
By: the user. Source: open-questions.md › Answered (U7). Lives in: requirements/screens.md › Projector, Player app.

### D73 · The player app is one home screen with two corner buttons and drawers · 2026-11-25 · Amended by D401, D530
The tabs go away, and no fallback layout stays in the code. The drawers' current content breaks the visual hierarchy and the prizes drawer isn't liked: the designer (Frontend) makes several proposals for the drawers' content, the prizes drawer and the corner buttons' style, and the user picks. The corner icons must share one style: the best so far is the sky-blue box with a pink ribbon (option C) with a taller lid skirt, and the Horari button needs a better icon. Answers U10 and U8; the pick is U30.
By: the user. Source: open-questions.md › Answered (U8, U10). Lives in: requirements/screens.md › Player app.

### D74 · The effect when the landed song is yours · 2026-11-25 · Active
The stage spotlights with the flashes, without the lightning-bolt drawing. Inside the flash the background turns from dark blue to gold, the spotlights loop on the gold, and the particles are option A's: the shooting-star streak and rising corn and hearts. Two of your songs in a row play it again. The whole effect fades out smoothly when the drum starts spinning, and it never plays in the Desgraciat, where the card falls instead. Answers U9.
By: the user, in chat and a canvas comment (25 Nov, 01:02Z), relayed by Frontend. Source: open-questions.md › Answered (U9). Lives in: requirements/screens.md › Player app; packages/ui/ANIMATIONS.md.

### D75 · No card-stacking scroll · 2026-11-25 · Active
Discarded for now: the cards keep the previous mockups' look. It may be tried once the UI is built. Answers U11.
By: the user. Source: open-questions.md › Answered (U11). Lives in: requirements/screens.md › Player app.

### D76 · The QR domain switches now · 2026-11-25 · Active
`quina.barrakudesbegur.org` can point at the new app now: nobody uses last year's app. Answers U15.
By: the user. Source: open-questions.md › Answered (U15). Lives in: requirements/songs-and-cards.md › The printed QR; apps/cloud/docs/deploy-plan.md (step 7).

### D77 · Card text size on phones · 2026-11-25 · Active
The card styles in the current design are fine; no "Lletra gran" switch. Answers U21.
By: the user. Source: open-questions.md › Answered (U21). Lives in: requirements/screens.md › Player app.

### D78 · Public unless there's a reason · 2026-11-25 · Amended by D98
Every card's songs stay public. Anything may be public unless there's a reason to hide it; the code stays simple. Answers U22.
By: the user. Source: open-questions.md › Answered (U22). Lives in: requirements/operations.md › Privacy.

### D79 · A song keeps its id when the playlist changes · 2026-11-25 · Amended by D103
A song's id follows its Spotify track, not its playlist position. The draft grew from 86 to 151 songs and 83 moved, so ids by position would have moved every hook approval, cache and download onto another song. Hook approvals made on the draft carry over to the final pool.
By: the sessions (Sound engine, within its remit). Source: commit fb321f4; Sound engine's report of 2026-11-25. Lives in: requirements/songs-and-cards.md › Hooks.

### D80 · No work on this year's songs until the playlist is handed over · 2026-11-25 · Amended by D99
Until the user hands over the playlist, the team works with last year's data: no downloads, prep or uploads of the draft. Files already downloaded stay. The final playlist will almost surely have fewer than 100 songs, so today's format fits R2's free storage. A study proposes the pool size, with candidate schedules to choose from. Answers U32; withdraws U33.
By: the user. Source: open-questions.md › Answered (U32); the user's answers of 2026-11-25. Amends: D66 (no downloads until then). Lives in: requirements/songs-and-cards.md › The Pool; docs/timeline.md.

### D81 · One special card plays both the Desgraciat and the Especial · 2026-11-25 · Active
A special card bought before the Desgraciat also plays the Quina Especial. The projector shows its 5 € before each of the two rounds, for players who don't have one yet. Answers U26.
By: the user. Source: open-questions.md › Answered (U26). Amends: D70. Lives in: requirements/game-rules.md › Cards in play.

### D82 · Rehearsals have no fixed dates · 2026-11-25 · Amended by D404, D605
The user runs a tech rehearsal when everything feels ready. A presenters' rehearsal, if there is one, is a day or two before the night or on the day itself. Answers U27.
By: the user. Source: open-questions.md › Answered (U27). Supersedes: D59's rehearsal dates. Lives in: requirements/operations.md › Rehearsals; docs/timeline.md.

### D83 · The cards are made on 4–5 December · 2026-11-25 · Active
If the playlist is ready, the user makes the cards on 4–5 December. So the pool is downloaded, prepared and quality-checked between 1 and 4 December, with any swaps done before the cards are made. Answers U28.
By: the user. Source: open-questions.md › Answered (U28). Lives in: requirements/songs-and-cards.md › Generating and printing; docs/timeline.md.

### D84 · No fallback versions in the code; the operational plan Bs stay · 2026-11-25 · Active
No alternative versions of a screen or feature are kept in the code. The operational plan Bs stay, because they're the night's safety net: the tablet for the Wii remote, the laptop's own keys for the tablet, and the laptop running without the cloud. Answers U29.
By: the user. Source: open-questions.md › Answered (U29). Amends: D73, D78. Lives in: requirements/operations.md › Fallbacks.

### D85 · A new title each edition; the colour may stay · 2026-11-25 · Active
The new title, with the faint year stamp, tells this year's cards from last year's; the paper colour may stay the same. Answers U31.
By: the user. Source: open-questions.md › Answered (U31). Amends: event.md's "a new paper colour and title". Lives in: event.md › The cards; requirements/songs-and-cards.md › The card.

### D86 · Last year's API is gone · 2026-11-25 · Active
The user deleted the `quina-api` record: last year's API, a tunnel to the 2025 server that was already down, used only by last year's app.
By: the user. Source: Backend's report of 2026-11-25. Lives in: apps/cloud/docs/deploy-plan.md.

### D87 · The corner buttons' style and the drawers' hierarchy · 2026-11-25 · Active; amended by D523 (bigger corner icons)
Corner-button style B, with its matching icons, and drawer hierarchy J2. The menu drawer's title "Menu" changes to a settings word. The prizes drawer isn't chosen yet: the user needs P1–P3 drawn with real prizes and logos, and P3's dashed circle and left corners fixed (U30 stays open for it).
By: the user. Source: open-questions.md › U30; the user's answers of 2026-11-25. Implements: D73. Lives in: requirements/screens.md › Player app.

### D88 · The print shop gets the PDF as last year · 2026-11-25 · Active
They need the same as last year: just the PDF (A4, 3 cards a page, no bleed or crop marks). Answers U35.
By: the user. Source: open-questions.md › Answered (U35). Lives in: requirements/songs-and-cards.md › Generating and printing.

### D89 · The night's settings live in a file that agents edit · 2026-11-25 · Amended by D111
The organizers keep their prizes and sponsors in a spreadsheet however they like; the user hands it over, and the orchestrator parses it into the plan. The whole night's settings should live in one JSON file tracked by git, so agents can edit every setting and the laptop uses it too. Admin's UI is only for last-minute edits on a phone, and even those the user would rather make through an agent on the laptop. Answers U40.
By: the user. Source: open-questions.md › Answered (U40); the user's answers of 2026-11-25. Amends: the requirement that prizes and sponsors are entered in Admin. Lives in: requirements/game-rules.md › Sponsors; requirements/screens.md › Admin.

### D90 · Effects and Celebrations over open drawers · 2026-11-25 · Active
A Celebration closes the Premis, Horari and Ajustos drawers, but not the add-card pad while a number is being typed. The flashes and particles of the your-song effect (D74) play on top of everything, so a player inside any drawer still sees them. Answers U41.
By: the user. Source: open-questions.md › Answered (U41). Amends: D73, D74. Lives in: requirements/screens.md › Player app; packages/ui/ANIMATIONS.md.

### D91 · The console's Wii badges and holds look like the real remote · 2026-11-25 · Active
The console's Wii badges look like the remote's own buttons: A a big circle, B a rectangular trigger, HOME round with a house, and −, +, 1 and 2 each their own round key, never merged ("−/+", "1/2"). The play buttons carry no "mantén" word: a hold shows as a pressed-in key (1 2 on Enrere, B on Aguanta, − + on the Pausa strip) or a pressed-in strip (Pausa, Suspens), and tap keys stay raised. Designs first; the built console has them in part (Frontend, 28 Nov).
By: the user via canvas (comments of 24 Nov, sent to Claude on 25 Nov). Source: the "Quina Musical look" canvas v55, "Consola · en joc". Lives in: requirements/screens.md › Console, Wii remote.

### D92 · Every remote-triggered control shows its button · 2026-11-25 · Active
Every console control a Wii button triggers shows that button's hint whenever it's on screen: A on the Check's "Rebutjar" for a failed card, the D-pad arm on the four effects, A on Dempeus' "Comprovar #57". Suspens shows a shaking-remote icon. The menu's rare holds (Pànic, Acabar la nit, Confirmar la línia sense comprovació) keep "Mantén premut" as a tag beside the label; play buttons keep the pressed look (D91). Answers U44. Designs only.
By: the user via canvas (25 Nov). Source: the "Quina Musical look" canvas v56. Amends: D91. Lives in: requirements/screens.md › Console, Wii remote.

### D93 · The console's remote board explains each button in place · 2026-11-25 · Active
On "Consola · comandament Wii", each explanation sits beside its button with a leader line, led by the button's own key icon (raised for a tap, pressed for a hold, the cross arm for each effect). B + shake shows with the shake icon (pending U45). The remote has squarer corners and a softer cross, and B comes out of the main drawing, with no separate side view. Designs only.
By: the user via canvas (25 Nov). Source: the "Quina Musical look" canvas v57. Amends: D91, D92. Lives in: requirements/screens.md › Wii remote.

### D94 · The shake icon · 2026-11-25 · Active
Option C: a remote with a motion trail plus a smaller, medium-weight "×3" (size and weight option 2 of 1–4 on the options board, until the user says otherwise; canvas v60), with no frame and a remote with small corners. It's used on the console's Suspens strip and in the remote's legend (B + shake → Suspens). On the console's two-level buttons, the hold strips (Pausa, Suspens) keep their label centred, with the remote hint at the strip's right edge. Answers U45. Designs only.
By: the user via canvas (25 Nov). Source: the "Quina Musical look" canvas v59. Lives in: requirements/screens.md › Console, Wii remote.

### D95 · One save button when adding a card · 2026-11-25 · Active
The add-card drawer has one save button: full width, square corners, with a tick icon. "Desar i afegir-ne un altre" is removed. Designs only (canvas v61); the built pad still has the old buttons.
By: the user via canvas (comment #14 on `Mobil-B-J2`, 25 Nov). Source: the "Quina Musical look" canvas v61. Lives in: requirements/screens.md › Player app.

### D96 · Londrina is always in capitals · 2026-11-25 · Amended by D114, D479 (no Londrina on small text)
Every text set in Londrina is in capitals, on every screen: titles, buttons, names and numbers, as the design system says. Frontend checked all 59 boards: no place reads better in lowercase, and capitals cause no new overflow. Designs only (canvas v61).
By: the user via canvas (comment #4 on `Mobil-B-J2`, 25 Nov). Source: the "Quina Musical look" canvas v61. Lives in: requirements/screens.md › Every screen.

### D97 · The night's settings file lives in this public repo · 2026-11-25 · Superseded by D111
The settings file (D89) is tracked in this repo, every prize included. There's no private repo and no clone step on the laptops. Answers U42. Which copy wins on the night is still U43; whether sponsors' names may be in it is U48.
By: the user (to Backend, 25 Nov). Source: open-questions.md › Answered (U42). Amends: D89. Lives in: requirements/operations.md › Privacy.

### D98 · Hiding prizes is for the show's hype · 2026-11-25 · Amended by D112
Prizes are hidden for the hype, on the players' screens: the projector and phones show a round's prizes only once it's revealed. Anything only a developer reading the public repo could find, like every prize in the settings file, may be committed: nobody will look, and finding a prize early harms nothing. The user: "we just keep it secret for the show hype". What must stay private is unchanged: people's names (winners, who keeps a prize), resume codes, Shuffle seeds (they'd give away the Queue), tokens and keys, and audio.
By: the user (to Backend, 25 Nov: "it is part of the model"). Source: Backend's report of 25 Nov. Amends: D78. Lives in: requirements/operations.md › Privacy.

### D99 · The playlist is down to 80 songs · 2026-11-25 · Active
The organizers have filtered the playlist down to 80 songs. It's not the final count: about 10 are cut later that day, probably to 70, which the user is discussing with the organizers (U34). Meanwhile Sound engine may download the 80 songs and make temporary cards from them. When fetched, the playlist held 76 (the organizers may be removing songs), and the user said to go with whatever it holds.
By: the user. Source: the user's message of 25 Nov. Amends: D80. Lives in: requirements/songs-and-cards.md › The Pool; docs/timeline.md.

### D100 · 70 songs is the final count · 2026-11-25 · Active
Each pool has 70 songs. Playlist 1 is filtered to its final 70; playlist 2 is being filled and will be filtered to 70 too (D101). Answers U34.
By: the user. Source: open-questions.md › Answered (U34); the user's message of 25 Nov. Amends: D99. Lives in: requirements/songs-and-cards.md › The pool's size.

### D101 · Two pools of 70, one for each half of the regular rounds · 2026-11-25 · Amended by D105, D171
The night has two playlists of 70 songs each, with different songs: Quines 1–5 play pool 1 and Quines 6–10 play pool 2. Pool 1 is final; the organizers are adding songs to pool 2 before filtering it to 70. Which pool the Quina Especial and the Desgraciat play isn't decided; assume a third one (U49).
By: the user. Source: the user's message of 25 Nov. Amends: D99; event.md's "every round plays a shuffle of the whole pool" (now: of its own pool). Lives in: requirements/songs-and-cards.md › The pool; requirements/game-rules.md › The night's rounds.

### D102 · The normal card is printed on both sides · 2026-11-25 · Amended by D171
Side 1 plays Quines 1–5 (pool 1) and side 2 plays Quines 6–10 (pool 2), with the same card number on both sides. Side 2 has its own design, and each side carries a new mark showing the rounds it's for; the user designs both with Frontend, so nobody changes the card's design before then. The presenters explain it in rounds 1 and 6 and keep reminding people during the round.
By: the user. Source: the user's message of 25 Nov. Lives in: requirements/songs-and-cards.md › The card; event.md › The cards.

### D103 · A final Part's song ids are alphabetical · 2026-11-25 · Active; Part 2's numbering Pending (U57)
Once a Part is final, the user sorts its Spotify playlist alphabetically by hand (with an online tool), and the song ids follow that order. Leading articles count: "The …" sorts under T, unlike Spotify's own sort, which ignores "The". Sound engine checks the order before using it, and reports any song out of place to the user rather than fixing the playlist. Until a Part is final, ids follow the Spotify track (D79).
By: the user. Source: the user's message of 25 Nov. Amends: D79. Lives in: requirements/songs-and-cards.md › Hooks.

### D104 · The Interval music comes from a new playlist · 2026-11-26 · Amended by D129
The Interval's music, which Pausa plays too, now comes from the Spotify playlist 0XTlZPUpt7xPoPxk4AUU3O, which has more songs. It replaces 0SsuXelEzN8gsS7WufySOg. The old files stay (D80).
By: the user. Source: the user's message of 26 Nov. Lives in: requirements/show-and-music.md › The Interval and the throw breaks.

### D105 · The special rounds play their own playlist · 2026-11-26 · Superseded by D171 (the special card's back still Pending, U59)
The Quina Especial and the Desgraciat both play a third set of songs, the Spotify playlist 79G8VcNrkih9GGjIzb47Gt, on the special card (D81). It's empty for now, so until it's final the special card uses Part 1's songs. Once final, it's sorted and numbered like the others (D103). Answers U49's pool question.
By: the user. Source: open-questions.md › Answered (U49); the user's message of 26 Nov. Amends: D101. Lives in: requirements/songs-and-cards.md › The pool.

### D106 · An Interval track we can't get is left out · 2026-11-26 · Active
"It is fine if some songs can't be downloaded": the Interval plays the 37 tracks it has, without #15 and #22, and nobody downloads them by hand. Answers U60. Whether this also covers a Part's songs, which are printed on the cards, is U61.
By: the user (to Sound engine, 26 Nov). Source: open-questions.md › Answered (U60). Amends: D66, for the Interval. Lives in: requirements/show-and-music.md › The Interval and the throw breaks.

### D107 · The presenters pace the Check · 2026-11-26 · Active
A presenter reveals each of the card's songs with a tap, or the Wii remote's A. Holding A reveals them one after another for as long as it's held. On the tablet, a toggle does the same, like "Parlem" or the auto-advance. The songs are revealed in the card's grid order, so a mistake shows early, and the presenter can name the next song before pressing. Answers the Check's Q1 and Q4 (chat, 25–26 Nov).
By: the user. Source: the Check's redesign in chat, 26 Nov. Amends: the Check's self-running steps (show-and-music › the Check's sound). Lives in: requirements/game-rules.md › The Check; requirements/screens.md › Console.

### D108 · The presenters see the Check's result first · 2026-11-26 · Active
As soon as the number is in, the tablet shows the whole card already marked, privately, with its warnings ("not registered as sold", "complete since song 34"). The projector reveals it one song at a time. Answers the Check's Q2.
By: the user. Source: the Check's redesign in chat, 26 Nov. Lives in: requirements/screens.md › Console.

### D109 · A pass needs no confirmation; a quiet way to stop the Check · 2026-11-26 · Amended by D117, D319
A card that passes is valid by itself: there's no "Confirmar". The fanfare and the Celebration start only on the presenters' cue, never by themselves, so they don't land over the presenters' voices. A smaller button stops the Check at any time before that cue, showing neither a pass nor a fail, for when the organizers suspect something and want to check the card by hand. Answers the Check's Q3.
What a stop does (the orchestrator, as the user asked): the claim stays undecided, kept in the console's list as stopped. The round goes back to the Hold it was in before the Check ("Parlem", the music under the voices); no fanfare or effect plays. The projector's card fades out with no mark and no text, back to the round's screen; phones show nothing about it. Afterwards the presenters either check the card again (publicly, from the start; its result decides as usual) or drop the claim, and the round goes on. This replaces rejecting a card that passed.
By: the user; the stop's details by the orchestrator at the user's request. Source: the Check's redesign in chat, 26 Nov. Amends: D49 (rejecting a passed card becomes stopping the Check). Lives in: requirements/game-rules.md › The Check; requirements/screens.md › Console, Projector.

### D110 · "Algú més?" is asked while taking the number · 2026-11-26 · Active
A presenter asks for other cards while walking to the player. The claim pad takes one number or several ("+ Un altre") before checking. The list of claimed cards only appears when there are 2 or more, and someone who shouts during a Check can still be added. Answers the Check's Q5.
By: the user. Source: the Check's redesign in chat, 26 Nov. Lives in: requirements/game-rules.md › Claims; requirements/screens.md › Console.

### D111 · The cloud is always the source of truth for the night's plan · 2026-11-26 · Amended by D116
One rule, whatever the date: the cloud's plan wins. There's no git-tracked settings file and no prizes or sponsors in git. A local copy an agent edits is only a working copy, pushed back to the cloud. Development has no cloud, so it runs on a test plan. Answers U43.
By: the user. Source: open-questions.md › Answered (U43); the user's message of 26 Nov. Supersedes: D97. Amends: D89 (the organizers' spreadsheet is parsed into the cloud's plan, not into a git file). Lives in: requirements/operations.md › Privacy; requirements/game-rules.md › Sponsors.

### D112 · No sponsors, prizes or money in git · 2026-11-26 · Amended by D116, D307
Businesses' names and prizes change every year, so they don't belong in git. Money amounts live only in the organizers' spreadsheet. Answers U48.
By: the user. Source: open-questions.md › Answered (U48). Lives in: requirements/operations.md › Privacy.

### D113 · Songs go to R2 as soon as they're ready · 2026-11-26 · Active
R2 storage may go past the free 10 GB, at a few cents a month. Each set of songs is uploaded as soon as its files are ready, not a week before the night, and pruned after the night. Answers U53.
By: the user. Source: open-questions.md › Answered (U53). Lives in: requirements/operations.md; docs/timeline.md › Risks.

### D114 · Londrina's two lowercase exceptions · 2026-11-26 · Active
Unit symbols next to a number stay lowercase ("9 s", "25 m", "10:14 pm"), and Nunito text inside a Londrina button keeps its normal case. Answers U46.
By: the user. Source: open-questions.md › Answered (U46). Amends: D96. Lives in: requirements/screens.md › Every screen.

### D115 · The card icon picker is style A · 2026-11-26 · Superseded by D131
On "Afegir cartró", the icon picker is framed, with the icons already taken pressed in, as on `Mobil-B-J2`. The QR icon feels too sharp next to the others and gets softened on the boards. Designs only. Answers U47.
By: the user. Source: open-questions.md › Answered (U47). Lives in: requirements/screens.md › Player app.

### D116 · One JSON per edition, in git, sent to the cloud by hand · 2026-11-26 · Active, amended by D307; the details Pending (Backend's and Sound engine's proposal)
Each edition keeps one JSON in git with all the info it needs: the plan and its rounds, prizes and sponsors (businesses' names included), the songs and the cards. Local seeding uses it. On the day, or for a rehearsal, the user or an agent uploads it by hand to configure everything or reset all data, and an upload always saves the old settings first, so nothing is lost. Git isn't read at runtime: the cloud stays the source of truth while running (D111). Logos stay separate, in the bucket. Money amounts stay in the organizers' spreadsheet (D112). The user: "you assumed that being in git meant also being used at runtime in production, no, i (or an agent) would send it to prod manually."
By: the user. Source: the user's message of 26 Nov. Amends: D111 (it read "no git file" into the user's answer), D112 (names and prizes in git are fine). Lives in: requirements/operations.md › Privacy; requirements/game-rules.md › Sponsors.

### D117 · The Check's details · 2026-11-26 · Amended by D118
Stopping a Check puts the round into Pausa (the Interval music; the projector and phones show "Tornem de seguida"), not back into Parlem. Automatic reveal (holding A, or the toggle) runs through the cue too, the fanfare or the fail moment, and goes no further. The rest of U62 stands: the reveals stop at the first ✗; several cards are checked in turn; a stopped claim holds the round until it's checked again or dropped; the Desgraciat has the same controls; Parlem works in the Celebration. Answers U62.
By: the user. Source: open-questions.md › Answered (U62); the user's message of 26 Nov. Amends: D109 (the stop's Parlem, and the cue only by hand). Lives in: requirements/game-rules.md › The Check; requirements/screens.md › Console; requirements/show-and-music.md › the Check's sound.

### D118 · A stopped Check has its own screen and keeps the music · 2026-11-26 · Active; the screens' content Pending (U76–U79)
A stopped Check is a state of its own, with a new screen on the projector and on the tablet. Whatever was already playing keeps playing. Pausa happens only if a presenter turns it on, as usual with the remote or the tablet's buttons, which that screen also offers. The user: "during stop we should keep playing whatever was already playing, only put pause if presenter enables it, like he normally does with the remote or buttons in tablet, also in that screen." The rest of D117 stands, including that the round can't move on until the claim is checked again or dropped.
By: the user. Source: the user's message of 26 Nov. Amends: D117 (the orchestrator had read "back to the quina but in pause" as an automatic Pausa). Lives in: requirements/game-rules.md › The Check; requirements/screens.md › Console, Projector; requirements/show-and-music.md › the Check's sound.

### D119 · A stopped Check is "under review" · 2026-11-26 · Active
"Stopped" sounded like the end, and the user wants a name that feels temporary. A claim whose Check the presenters interrupt is **under review**: on the tablet "En revisió", with the button "Revisió manual". "Dropped" ("Descartat") stays. Answers U80.
By: the user. Source: open-questions.md › Answered (U80). Amends: D109, D118 (their "stop"). Lives in: GLOSSARY.md › Review; requirements/game-rules.md › The Check; requirements/screens.md › Console.

### D120 · The code calls it `reviewing` · 2026-11-26 · Active
The Claim status for "under review" is `reviewing`, like `checking`; the commands and log entries use the same word. Answers U81.
By: the user. Source: open-questions.md › Answered (U81). Lives in: packages/protocol (Sound engine).

### D121 · What the organizers decide after a review · 2026-11-26 · Active; where Discard leads: D122
While a claim is under review, the organizers pick one of four:
- **Continue the Check** from where it was interrupted.
- **Win, by hand:** the remaining songs are skipped and the fanfare and Celebration play straight away, even if the card doesn't pass. The tablet warns when it doesn't.
- **Lose, by hand:** the same, with the fail moment. The tablet warns when the card would have passed.
- **Discard:** like losing, but with no fanfare and no failure music. The round waits, ready to resume.

This replaces checking it again from the start and "drop". A win by hand on a card that doesn't pass is the one exception to "never accept a card that failed", and only a review allows it. The log marks every hand decision. Why: it's a plan B. If the system has an error, or something has to be done by hand, the night is never blocked.
By: the user. Source: the user's message of 26 Nov. Amends: D49 and D63 (a review may declare a win by hand), D109 and D118 (the review's outcomes). Lives in: event.md › Claims and checks; requirements/game-rules.md › The Check; requirements/screens.md › Console.

### D122 · After a discard, the round is back in Parlem · 2026-11-26 · Amended by D125
A discard doesn't show "Tornem de seguida", since everyone is already there and the presenters are probably explaining what happened. The music that was playing before the Check comes back, with Parlem on and the auto-advance off. As soon as a presenter presses "Següent", Parlem goes away and the auto-advance returns to whatever it was. Answers U82.
By: the user. Source: open-questions.md › Answered (U82). Amends: D121. Lives in: requirements/game-rules.md › The Check; requirements/show-and-music.md › the Check's sound.

### D123 · The projector shows "Revisió manual" during a review · 2026-11-26 · Active
While a claim is under review, the projector stays on the Check screen and shows "Revisió manual". Answers U76.
By: the user. Source: open-questions.md › Answered (U76). Lives in: requirements/screens.md › Projector.

### D124 · The code calls it `discarded` · 2026-11-26 · Active
The status for a discarded claim is `discarded`, matching the user's word and the label "Descartat". Answers U83.
By: the user. Source: open-questions.md › Answered (U83). Lives in: packages/protocol (Sound engine).

### D125 · After a discard, the "aturat" mode, not the auto-advance off · 2026-11-26 · Superseded by D142
After a discard, the round uses the console's existing "aturat" mode ("Avanç automàtic aturat: prem Següent"), the override of the auto-advance, instead of switching the auto-advance setting off and remembering it. The music from before the Check still comes back in Parlem. On "Següent", Parlem goes away and the auto-advance is back to whatever it was. The user: "you should have told me that we already have the aturat mode wich is a override of the auto-advance, and more suitable for this."
Sound engine's facts (26 Nov): in today's code "Avanç automàtic aturat" is the auto-advance setting itself switched off, and "Següent" doesn't clear it. The override is the Hold: Parlem already suspends the auto-advance, and "Següent" ends it with the auto-advance as set. Which one the user means is U84.
By: the user. Source: the user's message of 26 Nov. Amends: D122. Lives in: requirements/show-and-music.md › the Check's sound.

### D126 · An unknown card number is refused privately · 2026-11-26 · Active
The claim pad refuses a number that doesn't exist ("Aquest número no existeix"), so the presenter retypes it and nothing goes public. A real card of the wrong type still fails publicly (D33). Answers U86.
By: the user. Source: open-questions.md › Answered (U86). Lives in: requirements/game-rules.md › The Check; requirements/screens.md › Console.

### D127 · "Enrere" inside a Check · 2026-11-26 · Amended by D134
A claim is an instant, so before a Check "Enrere" is the normal Back. If a presenter undoes a song there, the Check may fail; they press "Següent" again, and no extra logic is needed. During a Check, a single press (no 1+2 hold) steps back one revealed song, down to none. At none, the song that was playing before the Check plays again, while the card stays on the Check screen; "Enrere" never closes the Check. The button hints sit on the right buttons. Answers U87.
By: the user. Source: open-questions.md › Answered (U87); the user's message of 26 Nov. Lives in: requirements/show-and-music.md › The presenters' actions.

### D128 · Pausa resumes what was playing · 2026-11-26 · Amended by D135; more details Pending (U105–U114)
Pausa is available at any time, and the playback in progress is saved when it starts. While it's on, the remote's A turns Pausa off (its hint glides to the new place), and the tablet's "Següent" still plays the transition into the next song. Parlem shows as on and can't be turned off: the Pausa music plays low, as if in Parlem. When Pausa ends, whatever was playing before resumes, with Parlem still on: a round's song, the win or fail music, or any other. Then A goes back to normal. During a Check, the −/+ hold sends the Check to review instead of pausing; the hints move, and A's action changes once the screen shows the review.
By: the user. Source: the user's message of 26 Nov. Amends: "the round resumes with a normal transition" (show-and-music › The presenters' actions). Lives in: requirements/show-and-music.md › The presenters' actions.

### D129 · Music for each moment · 2026-11-26 · Active; the details Pending (U96–U100)
- **Pausa:** the lofi and silly-core playlist (0XTlZPUpt7xPoPxk4AUU3O).
- **Breaks and after the game:** pop, from the playlist 0fvoRGCC8zXqDyj5uLhJVg.
- **Separate moods:** the beginning, each break and the end each get their own music. The end's songs play in a fixed order, so the first song after the close is planned.
- **Round intros:** the user picks each round's intro music. For now it's "5-12. Parasail Minigame" (Zelda: Breath of the Wild), looping cleanly, played low as if in Parlem.
- **Throws:** each throw gets an energetic song of the user's choosing. For now both play "Pont aeri", from a hook chosen in advance.
By: the user. Source: the user's message of 26 Nov. Amends: D104 (that playlist is now Pausa's, not the Interval's). Lives in: requirements/show-and-music.md › Music for each moment; event.md › The night, step by step.

### D130 · A volume for each kind of sound · 2026-11-26 · Active; the list and the place Pending (U101–U102)
A master volume plus one each for the win, the fail, breaks, Pausa, intros, songs, songs in Parlem and effects. All start at 100%, except songs in Parlem and effects, which may start lower.
By: the user. Source: the user's message of 26 Nov. Lives in: requirements/show-and-music.md › Volumes.

### D131 · The card icon picker mixes B and C · 2026-11-26 · Active
The picker on "Afegir cartró" takes B's labels and B's background opacity for an icon that's already taken, and C's circular shape, frame and border. The QR icon is softened (D115). Designs only until built (D132).
By: the user. Source: the user's message of 26 Nov. Supersedes: D115. Lives in: requirements/screens.md › Player app.

### D132 · Build the phone's drawers to match the design · 2026-11-26 · Active
The user's go to implement: the player app's home, corner buttons and drawers (D73, D87) are built to match the agreed canvas boards (`Mobil-B-J2` and the add-card drawer, v61 onwards), so the work isn't left half done. This lifts the UI freeze for the player app's drawers only. `71caa9c` is already pushed and stays as the starting point. The prizes drawer isn't designed yet (U30), so it's not part of this.
By: the user. Source: the user's message of 26 Nov. Lives in: requirements/screens.md › Player app.

### D133 · "Següent" doesn't end Parlem; Aguanta and Suspens block it · 2026-11-26 · Amended by D142, D408 (Aguanta), D409 (the Hold's display)
"Següent" no longer ends Parlem in general (today's code ends it). While Aguanta or Suspens is on, "Següent" is disabled: holding B and pressing A plays no next song. A Parlem or an Aguanta that will end at the next "Següent" (an "expirable" one, as after a discard) shows a discreet badge on its button, with no text or very short text. Every Hold mode shows that it's on (today the Parlem and Aguanta buttons show pressed, and the "Ara sona" ring shows a "Parlem" badge and a "Parlem · des de fa…" chip). Answers U84 with (b).
By: the user. Source: open-questions.md › Answered (U84); the user's message of 26 Nov. Lives in: requirements/show-and-music.md › The presenters' actions.

### D134 · "Enrere" inside a Check, the details · 2026-11-26 · Active
On the projector the last revealed mark disappears, and that cell is next again (U90). A step back replays the previous song's snippet, and it turns off that Check's automatic reveal if it was on, for that Check only (U91). It works only while songs are being revealed: not in a review, and not after the cue (U92).
By: the user. Source: open-questions.md › Answered (U90–U92). Amends: D127. Lives in: requirements/show-and-music.md › The presenters' actions.

### D135 · Pausa, the screens, the resume and a review · 2026-11-26 · Active
"Tornem de seguida" shows on the projector and phones only during a round, a Check or a Celebration; at the doors, in a break and at the end, the screens stay as they are (U93). The playback resumes exactly where it was, fading in (U94). During a review, the −/+ hold is Pausa as usual, and A does nothing: the review's four choices are tablet-only (U95).
By: the user. Source: open-questions.md › Answered (U93–U95). Amends: D128. Lives in: requirements/show-and-music.md › The presenters' actions.

### D136 · "Break" for the time between rounds; "Throw" on its own · 2026-11-26 · Active
The user prefers "break" to "Interval" for the time between two rounds; if "interval" is too embedded in the code, it can stay there. "Throw break" is a poor name, since a throw is independent of the break: it's just a **Throw**. Answers U96 (by "break" the user meant every Interval). The code keeps `interval`, per the user's condition. Sound engine counted about 700 lines in 90 files, and the word is stored in data: every night's log, the cloud's database, the plan's `schedule.intervalMinutes`, and the commands. New throw code is called `throw`.
By: the user. Source: open-questions.md › Answered (U96). Lives in: GLOSSARY.md.

### D137 · No DJ after the quina; a Spotify Jam while taking down · 2026-11-26 · Active
There's no DJ set after the quina this year. After the close the end music plays from the laptop. At some point during the take-down, the tech disconnects the laptop from the sound system, and a phone connects for a Spotify Jam, where people add songs as they like, so the laptop can be packed. Answers U98.
By: the user. Source: open-questions.md › Answered (U98). Lives in: event.md › The night, step by step.

### D138 · The throw song and its "Llançament" button · 2026-11-26 · Active; whether it can stay on the cards Pending (U103); amended by D407 (the rise)
The throw song is "Flying Free" by Pont Aeri and Marian Dacal, the one in last year's playlist (id 24 in the default pool, Spotify 1cpIInDCM09St4ajfPvPPZ), already downloaded with hooks. It gets a hook of its own for throws, a bit before the drop, so the presenters can build the hype before the throwing starts. The "Llançament" button starts it from that hook at full volume, and the break music fades back in when it ends. A tap stops it, and a later tap resumes where it stopped; a long press plays it again from the hook. Answers U100.
By: the user. Source: open-questions.md › Answered (U100). Lives in: requirements/show-and-music.md › Music for each moment.

### D139 · Every slider, on the tablet · 2026-11-26 · Active
All the sliders Sound engine listed (U101 (a)), in the tablet's settings, saved in the cloud and the edition file (U102 (a)).
By: the user. Source: open-questions.md › Answered (U101, U102). Amends: D130. Lives in: requirements/show-and-music.md › Volumes.

### D140 · Start designing and building the new things · 2026-11-26 · Active
The user's go: "you can ask the sessions to start designing and implementing the new things, most of it is sorted out". The sessions design and build what's decided: the presenter-paced Check and its review (D107–D126), "Enrere" inside a Check (D127, D134), Pausa (D128, D135), the Hold rules (D133), the music for each moment and the throws (D129, D138), and the volumes (D139). This lifts the UI freeze for those parts of the console, the projector and the phones. It also covers the console's two labels (U67 (a)) and publishing the Check boards (U66). Parts still open with the user stay out until answered.
By: the user. Source: the user's message of 26 Nov. Lives in: docs/status.md.

### D141 · The add-card QR button scans inside the app · 2026-11-26 · Active
"Escanejar el QR del cartró" opens the camera in the drawer and reads the card's QR. The number is filled in, and the name and icon already picked are kept. It needs a board for the camera view first, a camera permission prompt, and a small QR-reading library, since iPhones' Safari can't read QR codes on its own. Answers U115.
By: the user. Source: open-questions.md › Answered (U115). Lives in: requirements/screens.md › Player app.

### D142 · What Parlem and Pausa are for; "Següent" ends Parlem · 2026-11-26 · Active; amended by D318, D408 («Següent» in Aguanta)
The user's reasons, recorded so they aren't lost again:
- **Parlem:** the presenters normally talk over the music at full volume. Parlem is for when something important needs saying: it gets the crowd's attention and makes the message easier to hear. It isn't meant to be switched on and off for every remark. While it's on the game doesn't move on (nothing lands by itself, even with the auto-advance on), and "Següent" ends it, because while saying something important they never want the game to carry on in the background.
- **Pausa:** the next level. The sudden change of mood gets even more attention and makes it clear the normal flow has stopped for a while. Soft music plays, because complete silence would feel like an error or a bug.

So "Següent" ends Parlem, as today (D133 reversed on this point; U116 needs no answer). There's no "expirable" Parlem or Aguanta badge: every Parlem ends at "Següent", and "Següent" is disabled during Aguanta (U117 (a)). After a discard it's just Parlem (U118 needs no answer).
By: the user. Source: the user's messages of 26 Nov. Amends: D133. Supersedes: D125. Lives in: event.md › The presenters; GLOSSARY.md › Hold, Pause.

### D143 · "Avanç manual" instead of "aturat" · 2026-11-26 · Active
When the auto-advance is switched off, the console says "Avanç manual", not "Avanç automàtic aturat". "Aturat" was confusing.
By: the user. Source: the user's message of 26 Nov. Lives in: GLOSSARY.md › Manual advance.

### D144 · Suspens with A on the remote; the shake becomes optional · 2026-11-26 · Amended by D147, D148
While B is held (Aguanta), holding A too starts Suspens. It works if A goes down slightly before B, or at any time after B is held. Letting go of A alone, with B still held, cancels the Suspens: the build backs out and fades, and the song is back in Aguanta. The engine can cancel a Suspense already: Pausa does. A toggle in the settings and in the remote's mapping turns the shake gesture on or off, and each shake gives one vibration.
By: the user. Source: the user's message of 26 Nov. Lives in: requirements/show-and-music.md › The presenters' actions.

### D145 · With manual advance, holding B starts Suspens · 2026-11-26 · Amended by D148
With the advance manual, holding B starts a Suspens straight away. Three evenly spaced vibrations follow, and letting go of B before the third cancels it. After the third it can't be undone: a gentler vibration, oscillating or below full power, lasts as long as the Suspens, and letting go of B lands it. With the auto-advance on, B stays Aguanta. Answers U119 with (b).
By: the user. Source: open-questions.md › Answered (U119). Lives in: requirements/show-and-music.md › The presenters' actions.

### D146 · No special style for the playing song · 2026-11-26 · Active
In the phone's Historial, the song playing now has no style of its own: "we dont need a special style for the playing song". Done in the code and on 22 boards (canvas v66).
By: the user via canvas (26 Nov). Source: the "Quina Musical look" canvas v66; Frontend's report. Lives in: requirements/screens.md › Player app.

### D147 · A Suspens started with B + A works like the manual one · 2026-11-26 · Active
Letting go of B lands it (U120 (a)). Entering it follows the manual advance's logic (D145): three evenly spaced vibrations follow, and letting go of A before the third cancels it back to Aguanta. After the third it can't be undone: a gentler vibration lasts while it's on, and letting go of B lands it.
By: the user. Source: open-questions.md › Answered (U120). Amends: D144 (letting go of A cancels only inside the window). Lives in: requirements/show-and-music.md › The presenters' actions.

### D148 · The shake stays on; the window is 1.5 s · 2026-11-26 · Active
The shake gesture is on by default (U121 (a)). The cancel window is about 1.5 s, a vibration every half second (U122 (a)); it may change once the user tries the remote.
By: the user. Source: open-questions.md › Answered (U121, U122). Amends: D144, D145. Lives in: requirements/show-and-music.md › The presenters' actions.

### D149 · "Descans" on every screen · 2026-11-26 · Active
The screens say "Descans" for a break, not "Mitja part". Answers U123.
By: the user. Source: open-questions.md › Answered (U123). Lives in: GLOSSARY.md › Break; requirements/screens.md.

### D150 · Horari's rows · 2026-11-26 · Amended by D192, D535
The phone's Horari starts with the card-selling time ("the welcome is actually the ticket buying time"), then the rounds with "Primer descans" and "Segon descans" among them, then "Fi". The plan needs the doors' time. Answers U125 with (b).
By: the user. Source: open-questions.md › Answered (U125). Lives in: requirements/screens.md › Player app.

### D151 · A button for the corn-seed storm at the end · 2026-11-26 · Amended by D153, D155
After last year's last round, the crowd went wild and threw corn seeds all around, a fun, chaotic moment like the throws. If it happens again, the tech turns on a song by hand, from a hook of its own right at the drop, since nobody controls when the throwing starts.
By: the user. Source: the user's message of 26 Nov. Lives in: event.md › The night, step by step; requirements/show-and-music.md › Music for each moment.

### D152 · Horari's first row is "Venda de cartrons" · 2026-11-26 · Active
Answers U131.
By: the user. Source: open-questions.md › Answered (U131). Amends: D150. Lives in: requirements/screens.md › Player app.

### D153 · The corn-seed storm plays "Flying Free" from the drop, for now · 2026-11-26 · Active
"Flying Free" (Pont Aeri) straight from its drop; the user may pick another song closer to the date. Answers U132's song.
By: the user. Source: open-questions.md › U132. Amends: D151. Lives in: requirements/show-and-music.md › Music for each moment.

### D154 · The two chaotic moments are louder than the songs · 2026-11-26 · Amended by D157
The throws and the corn-seed storm play louder than the usual songs.
By: the user. Source: the user's message of 26 Nov. Amends: D139. Lives in: requirements/show-and-music.md › Volumes.

### D155 · Where the corn-seed storm's button appears · 2026-11-26 · Active; amended by D642
In more places than after the last round, but not everywhere: on the tablet's normal screen during the night's last round, inside its Check, and after it, on the end screen. Answers U132.
By: the user. Source: open-questions.md › Answered (U132). Amends: D151. Lives in: requirements/screens.md › Console.

### D156 · The orchestrator's relays are the user's decisions · 2026-11-26 · Active
When the orchestrator relays a decision from the user, the sessions take it as the user's own, a lifted freeze included. The user told Frontend so, after Frontend held back the console's labels: "He took the code freeze too seriously." A session's own permission check may still need the user's OK in that session; that's for the user, never worked around.
By: the user (to Frontend, 26 Nov). Source: Frontend's report of 26 Nov. Lives in: docs/team.md.

### D157 · Every slider goes above 100%, with hidden room · 2026-11-26 · Amended by D158
The chaotic moments get louder through their slider going above 100%, while the engine plays the whole show lower inside, so the limiter has room (U133 (a)). The user extends it: every slider runs from 0% to about 140–150%, with its default at 100%. The tech turns the sound system up once, at the sound check, by the internal trim.
By: the user. Source: open-questions.md › Answered (U133). Amends: D139, D154. Lives in: requirements/show-and-music.md › Volumes.

### D158 · Noticeably louder, set by ear · 2026-11-26 · Active; amended by D563 (the fail songs at the songs' level)
The chaotic moments must sound noticeably louder than the songs. The amount is set by ear once the user hears it, not decided in advance. Starting point: +6 dB (about 141%), with a −6 dB internal trim so it stays clean, both one-line settings, tuned at the listening pass or the sound check. Answers U134's trim and default.
By: the user (the amount by ear); the starting point by the orchestrator, as a tunable setting. Source: the user's message of 26 Nov. Amends: D157. Lives in: requirements/show-and-music.md › Volumes.

### D159 · One slider for both chaotic moments · 2026-11-26 · Active
The throws and the corn-seed storm share one volume slider. Answers U135.
By: the user. Source: open-questions.md › Answered (U135). Lives in: requirements/show-and-music.md › Volumes.

### D161 · The Desgraciat ends on stage · 2026-11-26 · Amended by D166–D169 and the [finalist order rule](requirements/game-rules.md#the-quina-del-desgraciat)

The original numeric stage order below has been superseded. Both screens now follow entry order, with an optional mirror on each console.

The user, on the canvas: "In desgraciat we probably dont need to do the check show because the remaining players go up in stage and their card gets checked before going up." When about 5–10 cards still stand, their players come up on stage, and each card is checked privately on the way. The presenters enter every finalist's number. The projector shows one nino per finalist, with its card number inside or under it, in ascending order so the players can line up. As soon as a landed song is on a finalist's card, that nino is marked out, and it fades when the next Spin starts. When one is left, that's the winner, with no public Check. The tablet shows the ninos too, with a toggle that reverses their order (the tablet faces the audience), at the presenters' choice. This changes "the standing cards never reach the projector" for the finalists on stage, and it lets the system end the round, since the finalists are known.
By: the user via canvas (26 Nov, "Tell the orchestrator and i solve the unknowns with him"). Source: Frontend's report of 26 Nov. Amends: game-rules › The Quina del Desgraciat (its Check; "the presenters call the winner by looking at the room"). Lives in: requirements/game-rules.md › The Quina del Desgraciat; requirements/screens.md › Projector, Console.

### D162 · A private song lookup for the presenters · 2026-11-26 · Amended by D170
Usable at any time in a round, on the tablet only:
- the round's played songs, newest first;
- a fuzzy search by title or artist that accepts typos and highlights the matches ("tetadar" finds "Tenia Tanto Que Darte");
- a button that also shows the future: every upcoming song in order, keeping the scroll, plus a toggle for how many songs ahead each one is and what it would take to win. All hidden until a presenter presses "view future", like Futur;
- a card preview: type a card number to see which of its songs have played and which haven't, as a private quick check.

Maybe a tab at the bottom left, as a list or a grid; Frontend draws the options.
By: the user via canvas (26 Nov). Source: Frontend's report of 26 Nov. Lives in: requirements/screens.md › Console.

### D163 · The Check shows the card's type and side in one label · 2026-11-26 · Active
The Check's projector screen and the tablet show one label for the card's type and side: "Normal 1-5", "Normal 6-10" or "Especial", not two separate pills. So a player can see that the side checked is the round's side.
By: the user via canvas (26 Nov). Source: Frontend's report of 26 Nov. Lives in: requirements/screens.md › Projector, Console.

### D164 · The claim pad's close button is "Torna a la quina" · 2026-11-26 · Active
"Cancel·la" scared the presenters and sounded like it cancelled something else. The button only closes the number pad and goes back to the round's normal screen, so it's "Torna a la quina", the pad's larger button. Agreed by the orchestrator and Frontend, as the user asked ("Talk to orchestrator to agree on a term").
By: the orchestrator and Frontend, at the user's request. Source: the canvas thread on `Consola-Comprovacio-Ritme`. Lives in: requirements/screens.md › Console.

### D165 · The user's own canvas edits to the Check · 2026-11-26 · Active
The user worked with the canvas's own assistant: "Un altre" becomes "+ Candidat", buttons come in three sizes defined in the component, the next song sits inside "Destapa", and there are no "només vosaltres" tags. The canvas has two pages, "Disseny actual" and "Proves i opcions". Answers U140.
By: the user via canvas (26 Nov). Source: open-questions.md › Answered (U140). Lives in: the "Quina Musical look" canvas.

### D166 · The finale replaces the Desgraciat's public Check · 2026-11-26 · Active; amended by D279
Answers U142 with (a).
By: the user. Source: open-questions.md › Answered (U142). Amends: D161. Lives in: requirements/game-rules.md › The Quina del Desgraciat.

### D167 · The finale's button takes the claim button's place, and grows · 2026-11-26 · Active; amended by D417 (two sizes)
The presenters start the finale by hand (U143 (a)), not from the "Dempeus" tab. In the Desgraciat, the slot of today's "Comprovar" button becomes the finale's button, with its own label and icon. It grows as fewer players stand, because the larger button is the main, recommended action.
By: the user. Source: open-questions.md › Answered (U143). Amends: D161. Lives in: requirements/screens.md › Console.

### D168 · Entering a finalist shows the card privately · 2026-11-26 · Amended by D183
Entering a finalist's number shows that card privately, like the Check screen, with each song marked ✓ or ✗. A card that has already fallen shows its ✗ and isn't added (U144 (a)). The presenters can remove a finalist, or bring one back, by hand (U145 (a)).
By: the user. Source: open-questions.md › Answered (U144, U145). Amends: D161. Lives in: requirements/game-rules.md › The Quina del Desgraciat; requirements/screens.md › Console.

### D169 · The finale is decided by the song, not the card · 2026-11-26 · Superseded by D180
The user: "if the last 2 finalist have the same song, we already know they both won. so the moment that we know who wins is dependent on the song, not the individual card. in the projector and tablet they should show together, because they win or get eliminated together." Proposed handling, by the orchestrator at the user's request:
1. At each landing, the finalists with that song on their card fall together, shown together as one group on the projector and the tablet.
2. If one finalist is left, they win.
3. If the landing would take every remaining finalist, nobody is out: they all win together (a shared win, as today's rule; U149 (a)), shown together.
4. "Enrere" on that landing brings the whole group back.
5. Removing a finalist by hand that leaves one standing makes that one the winner.
6. The fanfare waits for the presenters' cue (D109's reason: not over their voices).
By: the user (the rule); the orchestrator (the handling, to be confirmed). Source: open-questions.md › U146, U149, U151. Amends: D161.

### D170 · The lookup, the game's state and the future, as three tabs · 2026-11-26 · Active; amended by D414 (Estat's chart)
- **The lookup** is a tab of its own, for a quick private check (U147): a song search, and a card check whose "show future" button also tells whether the card can still win.
- **Today's "Futur" becomes the game's state,** always visible with no button: how close everyone is to winning. The histogram of cards by songs missing moves to its left, since it isn't future information, and the round's song history, scrolling, goes on its right.
- **A new "Futur" tab:** the possible winners and the songs to the first possible Line and Quina on the left, and the upcoming songs on the right, each with how far ahead it is and how many more songs until any card can win (U148 (b)). It stays hidden until "Mirar el futur", so the presenters stay intrigued (event.md). So the song history needs no future button.
By: the user. Source: open-questions.md › Answered (U147, U148). Amends: D162. Lives in: requirements/screens.md › Console.

### D171 · Part 1 plays Quines 1–4 and the special rounds; Part 2 plays Quines 5–10 · 2026-11-26 · Superseded by D193 (the specials' pool still stands, pending U167)
The Especial and the Desgraciat use Part 1's playlist, so Part 1 covers Quines 1–4 and Part 2 covers Quines 5–10, and both play about the same number of rounds (six each). The normal card's side 1 is Quines 1–4 and side 2 is Quines 5–10. The presenters explain the sides in rounds 1 and 5. The special card is printed from Part 1, and no third playlist is needed. The user still has to confirm this with the other organizers and may change it.
By: the user. Source: the user's message of 26 Nov. Supersedes: D105. Amends: D101, D102. Lives in: event.md › The cards, The songs; requirements/songs-and-cards.md; requirements/game-rules.md › The night's rounds.

### D172 · The finale's groups use the group ninos · 2026-11-26 · Superseded by D180
D169's handling is confirmed. Finalists who fall or win together are shown with the ninos that already come in groups: two kissing, two dancing (one flipped horizontally), three stacked as a human castle. Answers U151.
By: the user. Source: open-questions.md › Answered (U151); the user's message of 26 Nov. Amends: D169. Lives in: requirements/screens.md › Projector, Console.

### D173 · The game's-state tab is "Estat" · 2026-11-26 · Active
"Something like 'Estat de la quina' but shorter." Answers U152.
By: the user. Source: open-questions.md › Answered (U152). Amends: D170. Lives in: requirements/screens.md › Console.

### D174 · A song plays longer the first time it's heard · 2026-11-26 · Active; amended by D672 (18 s)
The slower pace isn't about the first round: "the first time any song plays it plays for longer, no matter the round that happens. and the first time that plays must be a main hook." A song's first play of the night gets the longer slot (about 22 s today) and starts at its main hook; later plays get the usual slot (about 14 s). This covers round 1, Part 2's first rounds, and any song new to the night, and it means the special rounds, which replay Part 1, mostly run at the shorter slot. Answers U51.
By: the user. Source: open-questions.md › Answered (U51). Supersedes: the "first round of the night" rule (show-and-music › Auto-advance, Pace and Drift). Lives in: requirements/show-and-music.md › Auto-advance, Pace and Drift; requirements/songs-and-cards.md › Hooks.

### D175 · A first play keeps 22 s · 2026-11-26 · Superseded by D672 (18 s)
The longer slot for a song's first play stays at about 22 s, accepting a night about 12 minutes longer (rounds ending about 9:46 pm, bad case 9:58 pm). Answers U154.
By: the user. Source: open-questions.md › Answered (U154). Amends: D174. Lives in: requirements/show-and-music.md › Auto-advance, Pace and Drift.

### D176 · A then B turns the starting transition into a Suspens · 2026-11-26 · Active
There's no delay on "Següent". A down starts the transition straight away, and the Spin takes a few seconds before its landing. If B goes down while A is still held, that transition becomes a Suspens, a transition held open (the glossary's own definition). If that can't be done smoothly, the transition is cancelled and a Suspens starts from the current song. A down and up, then B, is a normal Aguanta, which cancels the transition, as today. The 3-vibration window (D147) counts from the moment both are down. Answers U156, after the user's "think deeper".
By: the user. Source: open-questions.md › Answered (U156). Amends: D144. Lives in: requirements/show-and-music.md › The presenters' actions.

### D177 · How a Spin becomes a Suspens, at each moment · 2026-11-26 · Active
From Sound engine's measurements of 288 transitions, applying the user's D176 rule ("smoothly, else cancel and start a Suspens"):
- **Before A's exit move starts** (about the first 65% of the Spin): the build fades, and A's phrase loops as in any Suspens. This covers almost every A-then-B press.
- **After A's exit has started:** A's exit plays out, and the rest becomes a Suspens on B's grid without A, which is smooth at every point. Cancelling into Hold music would be audible, so it isn't used.
- **In the last 0.15 s:** nothing can stop the landing. B lands, and since B is held, the new song goes into Aguanta.
No new command: `suspense { on: true }` during a Spin converts it.
By: the orchestrator, applying the user's D176 to Sound engine's facts. Source: Sound engine's report of 26 Nov. Amends: D176. Lives in: requirements/show-and-music.md › The presenters' actions.

### D178 · Each set of 70 songs is a pool · 2026-11-26 · Active
Each set of 70 songs is its own **pool** (Pool 1, Pool 2), not a "Part". A round plays one pool, and a card's side is printed from one pool, as the glossary already says. The tools still prepare all of the night's songs together, as a **repertoire** (named by Sound engine and Backend, 26 Nov: `Repertoire`, `loadRepertoire`, `data/repertoires/`, `QUINA_REPERTOIRE`, the media sync's `--repertoire`, `repertoires/<name>/` in R2), and the per-song field becomes `pool`. Answers U54 with (b).
By: the user. Source: open-questions.md › Answered (U54). Amends: D171's wording ("Part"). Lives in: GLOSSARY.md › Pool; requirements/songs-and-cards.md › The pool.

### D179 · "+ Candidat" adds another claimed card · 2026-11-26 · Active; amended by D391 (the claim pad's ↵)
Answers U153.
By: the user. Source: open-questions.md › Answered (U153). Amends: D110's "+ Un altre". Lives in: requirements/screens.md › Console.

### D180 · The Desgraciat goes on until one card is left · 2026-11-26 · Active
D169's grouping was wrong, and the orchestrator should have pushed back: each card has its own 12 songs, so two finalists sharing one song don't share a fate. The rule now:
- A landing can knock out several finalists at once. Each falls on their own card, shown as individual ninos, not merged into a group.
- If a landing would knock out every finalist left, it doesn't count for them: they all stay in, and the songs go on until exactly one is left. "We're trying to find the most unlucky."
- So the Desgraciat has no shared win any more, in the finale or before it.
- No group ninos (D172).
The user: "when we only have 2 people we alway have to keep playing song until one is eliminated. in case they both have the same song, we should keep going until only one is left".
By: the user. Source: the user's message of 26 Nov. Supersedes: D169, D172, and the shared win (game-rules › The Quina del Desgraciat; event.md). Lives in: event.md › The special rounds; requirements/game-rules.md › The Quina del Desgraciat; GLOSSARY.md › Last standing.

### D181 · "Salvats!" · 2026-11-26 · Active
When a landing would knock out every finalist left, so it counts for none of them (D180), the moment is "Salvats!": they share the song, and the coincidence saves them. The user: "i prefer the concept of «Salvats!» because they got the same song and they are saved because of the coincidence. and the light effect should originate from the text". The light is larger and comes from the text, with the spotlights from the phone's "your song" effect, and confetti from the same particle library the phones use. Answers U162.
By: the user via canvas (26 Nov). Source: Frontend's report of 26 Nov. Lives in: requirements/screens.md › Projector.

### D182 · A fallen finalist keeps their own nino, faded · 2026-11-26 · Active
In the finale, a fallen finalist keeps the nino they had, with less opacity and saturation, plus the ✗, on the projector and the tablet. They don't become the sitting nino. The phones' sitting nino for a fallen card (D72) is unchanged.
By: the user via canvas (26 Nov). Source: Frontend's report of 26 Nov. Lives in: requirements/screens.md › Projector, Console.

### D183 · No bringing a finalist back; an edit mode to remove · 2026-11-26 · Active
A fallen finalist can't be brought back by hand ("No. this would break the rules"); only "Enrere" undoes a landing. Removing a finalist is done in an edit mode, off by default. "Editar" shows an × on each finalist (no confirmation) and an add button that does what "+ Finalista" does.
By: the user via canvas (26 Nov). Source: Frontend's report of 26 Nov. Amends: D168 (bringing one back by hand). Lives in: requirements/game-rules.md › The Quina del Desgraciat; requirements/screens.md › Console.

### D184 · The finale's button and stage · 2026-11-26 · Active; amended by D417 (two sizes)
Two buttons (corrected the same day from Frontend's report: the first wording merged them):
- The claim slot's "Final a l'escenari" opens the finalists' pad. It grows as fewer stand, up to a limit, while "Enrere" stays small, aligned at the top. Its name stays as drawn on the boards until the user says otherwise.
- Inside the pad, "Començar final" starts the finale once there are at least 2 finalists. It was renamed from "Comença la final", on one line, with its icon on top.

On the stage, the ninos get larger as fewer remain. The outdated board Consola-Dempeus is removed; the finale board's Dempeus tab replaces it.
By: the user via canvas (26 Nov). Source: Frontend's report of 26 Nov. Lives in: requirements/screens.md › Console, Projector.

### D185 · Confetti falls very slowly · 2026-11-26 · Active
"the confeti falls too fast, should fall very slow": the phones' confetti is a slow, 6-second paper drift instead of 1.8 s (593fef2). The finale's "Salvats!" and the projector reuse the same particles.
By: the user via canvas (26 Nov). Source: Frontend's report of 26 Nov. Lives in: packages/ui/ANIMATIONS.md.

### D186 · The Desgraciat's Celebration reads "QUINA POTRA!" · 2026-11-26 · Superseded by D331
On the canvas the user asked for a title after all: "it is better something related to being lucky or unlucky. in informal funny catalan". From the candidates on canvas v95 they picked "QUINA POTRA!", already drawn on the projector board. The console's presenters-only label "Últim cartró dempeus" stays. The winner's phone is left to U165. Answers U164 with (a).
By: the user. Source: open-questions.md › Answered (U164). Amends: D62. Lives in: requirements/game-rules.md › The Quina del Desgraciat; requirements/screens.md › Projector; GLOSSARY.md › Last standing.

### D187 · The finale and the new tabs, as drawn on canvas v95 · 2026-11-26 · Active; amended by D414 (Cerca's switch), D512 (no tabs at the doors)
The user confirmed all five points:
- The remote's A stays "Següent", so the finale opens from the tablet only.
- Once started, the finalists' view lives in the Dempeus tab.
- The tabs go Estat, Cerca, Futur, Premis, Efectes. One "Cerca" tab has a "Cançons / Cartró" switch.
- The names "Al revés" and "+ Finalista" stay. They were placeholders.
- Frontend's own details are confirmed too:
  - "Editar" keeps its label while on, rather than "Fet";
  - "+ Afegir" sits in the panel's header;
  - the × shows only on standing finalists;
  - "Enrere" grows at most from 84 to 100 px.
Answers U155 with (a).
By: the user. Source: open-questions.md › Answered (U155). Lives in: requirements/screens.md › Console.

### D188 · The phone's add-card pad: "+ Cartró" and clearer buttons · 2026-11-26 · Active
The user's comments on the canvas board Mobil-Afegir-Estats:
- **The button:** "Simply + cartró": the home button reads "+ Cartró", not "Afegir cartró".
- **"Desar":** "this should be sticky, so if screen is small still visible".
- **Leaving with unsaved changes:** "if question is: Descartar? and answer is: Continuar. I understand that the discarding continues". Each button now says what happens, e.g. "Sortir sense desar?" with "Descarta els canvis" / "Segueix editant".
- **"Descartar"** "doesnt look like a button": it's redrawn as one.
The corner buttons on that board were outdated, so they're redrawn.
By: the user via canvas (26 Nov). Source: Frontend's report of 26 Nov. Lives in: requirements/screens.md › Player app.

### D189 · Buttons are fully round only when floating · 2026-11-26 · Active
The user: "buttons should not be fully round unless they are floating". A design-system rule for every screen: pills only for floating buttons, rounded rectangles otherwise. It was made on a phone board and stated generally, so it applies to the phones, the console, the projector and Admin. Frontend lists the boards and components that still have non-floating pills, then fixes the boards and the code after the finale and tab builds.
By: the user via canvas (26 Nov). Source: Frontend's report of 26 Nov. Lives in: requirements/screens.md › Every screen.

### D190 · The Desgraciat's winner phone says "Quina potra!" · 2026-11-26 · Active; amended by D315, D316
The phone holding the last standing card says "Quina potra!" too, like the projector (D186), with the glowing card, the nino and the confetti. The user: "i dont care. a seems fine". Answers U165 with (a).
By: the user. Source: open-questions.md › Answered (U165). Amends: D62 (the phone's part). Lives in: requirements/screens.md › Player app.

### D191 · Under review, the music stays far down · 2026-11-26 · Active
While a Check is under review, the music from before the Check keeps playing (D118) at the level it had during the Check, far down. It doesn't come back to the claim's level. The engine already does this: the Check's duck stays during a review. Answers U78 with (a).
By: the user. Source: open-questions.md › Answered (U78). Lives in: requirements/show-and-music.md › The Check's sound.

### D192 · The 2026 night's order · 2026-11-26 · Active; amended by D535 (Horari's «Descans · 10 min»)
Decided by the organizers. The Quina Especial is the last round, not the Desgraciat.
1. 🎫 Card sales, from 5 pm.
2. 🎉 The start, at 6 pm.
3. 1️⃣ Quines 1–5.
4. ✴️ The Quina del Desgraciat.
5. ☕️ One "Descans" with the throw, 10 minutes.
6. 2️⃣ Quines 6–10.
7. ✴️ The Quina Especial.
8. 🏁 The end, about 10 pm.

So the night has one Descans, not two: Horari's "Primer descans" and "Segon descans" (D150) become one "Descans". It has one planned throw, in that Descans; 2025 had three. The corn-seed storm's "last round" (D155) is now the Especial.
By: the user and the organizers. Source: the user's message of 26 Nov. Amends: D150. Lives in: event.md › When and where, The night, step by step; requirements/game-rules.md › The night's rounds; requirements/screens.md › Player app.

### D193 · Side 1 plays Quines 1–5, side 2 Quines 6–10 · 2026-11-26 · Active
The organizers settled the split: pool 1 plays Quines 1–5 and pool 2 Quines 6–10. The normal card's side 1 is for Quines 1–5 and side 2 for Quines 6–10, labelled "Normal 1-5" and "Normal 6-10" (D163). The presenters explain the sides in rounds 1 and 6. D171's split was provisional and is replaced. Its other part, the special rounds playing pool 1, stays until U167: with five normal rounds a pool, it no longer balances the pools at six rounds each, which was D171's reason.
By: the user and the organizers. Source: the user's message of 26 Nov. Supersedes: D171's split. Lives in: event.md › The cards, The songs; requirements/game-rules.md; requirements/songs-and-cards.md; requirements/screens.md › Projector.

### D194 · No "Llançament" on the end screen · 2026-11-26 · Active
The user on the canvas: "Why is llancament an option here? we dont have a llancament planned on the quina end". The end screen keeps "Tempesta" (D155) and drops "Llançament". The only planned throw is in the Descans (D192).
By: the user via canvas (26 Nov). Source: Frontend's report of 26 Nov. Amends: where the throw button shows (D138; the engine also allowed it after the Game). Lives in: requirements/screens.md › Console.

### D195 · At the doors and in a break, "Comença la quina" is the main action · 2026-11-26 · Active; amended by D411 (the Break)
"«Comença la quina» is a main action and should be on the right panel. it can be kept as a line when llançament is available. enrere and comprovar can be removed to make room, they are always disabled right?" They are: the engine accepts no claim and no Enrere in a break, and before the night has nothing to undo or claim. So, at the doors and in a break:
- "Comença la quina" takes the right column's big slot;
- "Llançament", when available, becomes a slimmer button;
- "Enrere" and "Comprovar" aren't shown.
By: the user via canvas (26 Nov). Source: Frontend's report of 26 Nov; protocol scenes.ts (claim and back). Amends: D138's layout (Llançament as the big button). Lives in: requirements/screens.md › Console.

### D196 · The console's playback is always at the top of the left column · 2026-11-26 · Active
The user on the canvas, again: "I told you a thousand times in comments! the song should be up on the left sidepanel!", and on the review board: the right side is only for action buttons. On every console screen, the playback ("Ara sona") sits at the top of the left column, and the right column holds only action buttons. Frontend checks every console board, and the code follows.
By: the user via canvas (26 Nov). Source: Frontend's reports of 26 Nov. Lives in: requirements/screens.md › Console.

### D197 · A planned throw's minutes are its break's length · 2026-11-26 · Active
The plan's throw entry (`schedule.throws: [{ afterRound, minutes }]`) means: "the break after that round lasts `minutes`, with a throw in it". It isn't time added on top of the usual break. The organizers wrote "Descans + llançament (10min)", the break's total, so Admin takes 10 for 2026. The engine's estimate and the countdown follow it, and so does Admin's label (e.g. "Descans de N min, amb llançament"). It agrees with the glossary: a Break is the time between two rounds, and a Throw usually happens inside one. With it, the night ends about 9:45 pm.
By: the orchestrator, applying the user's D192 to Sound engine's facts. Source: Sound engine's report of 26 Nov. Lives in: packages/protocol plan.ts (Sound engine); Admin (Frontend).

### D198 · Automatic cues and voice-overs · 2026-11-26 · Superseded by D560 (no recorded voices)
New in 2026: short sound effects and voice-overs that play by themselves at chosen moments, "without being anoying". The user makes the voices with ElevenLabs. The ones the user named:
- **A short fanfare when a break ends,** "so the presenters dont start talking suddenly". A round never starts by itself, so it plays when a presenter presses "Comença la quina".
- **The doors' countdown:** a chime, then "La Quina Musical començarà en …", at 1 hour, 45, 30, 15 and 5 minutes before the start.
- **The start:** music or a fanfare to kick off the show, and maybe a voice-over with a funny story that ends with the presenters coming on stage doing something funny, then carrying on from there.
By: the user. Source: the user's message of 26 Nov. Lives in: event.md › The night, step by step; requirements/show-and-music.md › Music for each moment.

### D199 · D195 and D196 on the other screens · 2026-11-26 · Active
These follow from the user's own reasons. They can change them on the canvas.
- **The end screen:** "Enrere" and "Comprovar" go there too, since nothing can act there (the engine takes no claim and no Enrere after the night). "Tempesta" gets the room.
- **D196 is "always":** where a pad or tab covers the left column (the claim pad, the finalists' pad, an open Cerca), a compact "Ara sona" line stays at its top. In play, the presenters need the playing song to name it on the hit.
- **The Check screens** get the same compact line as the review board ("Ara sona · baixa, d'abans de la comprovació · …"), at the top of the left column, leaving room for the card's grid.
By: the orchestrator, applying the user's D195 and D196 to Frontend's questions. Source: Frontend's report of 26 Nov (canvas v99). Lives in: requirements/screens.md › Console.

### D200 · The phone asks whether to add another card · 2026-11-26 · Superseded by D241
After a player adds a card, a banner over the cards list asks whether they want to add another, with "No" and "Sí" ("Vols afegir un altre cartró?"). "Sí" opens the add-card pad. Why: "i worry users dont know they can add more than 1 card", and most people buy several cards and follow their relatives' (event.md › The cards). The pad still has one save button (D95). The choice comes after the save, on the list, instead of D95's removed "Desar i afegir-ne un altre".
By: the user. Source: the user's message of 26 Nov. Lives in: requirements/screens.md › Player app.

### D201 · The design system's points that follow from earlier decisions · 2026-11-26 · Active
From Frontend's design-system spec (26 Nov), the points that need no new choice:
- **D189 is about buttons.** Floating buttons stay round: the phone's corner discs and «+ Cartró». So do things that aren't buttons: switch tracks, status chips, the Wii remote's keys, ✓/✗ badges, the icon picker's circles (D131) and the ✕ over a finalist's nino. The non-floating pills become rounded rectangles: «Afegir cartró» in Ajustos and the empty states, «Escriure el número», «+ Afegir el d'enguany», the dialog's «Continuar», the prizes drawer's round chips and ‹ ›, and the ✕ beside typed numbers.
- **«+ Cartró» everywhere a card is added** (D188), Ajustos included.
- **The card marks' order follows D5,** corn first; today's picker shows the bauble first.
- **Labels the log already fixes:**
  - «Pausa», not «Pausa tècnica» (the glossary's Pause);
  - the review dialog's «Cancel·la» becomes «Torna a la revisió» (D164 retired «Cancel·la»);
  - the Desgraciat's chip reads «Últim cartró dempeus» (D186).
- **The side labels** are written with an en dash, «Normal 1–5» / «Normal 6–10», as in the code.
- **No «Cancel·la» / «Cancel·lar» anywhere** (D164, D188: a button says what happens). One that only closes says «Tanca». One that throws edits away says «Descarta els canvis». A confirm sheet's «no» names what it keeps, e.g. «Mantén el cartró».
The rest is U175.
By: the orchestrator, applying earlier decisions to Frontend's spec. Source: Frontend's report of 26 Nov (temp/design-canvas/ds/components.md, board-audit.md). Lives in: packages/ui (Frontend); requirements/screens.md.

### D202 · The automatic cues' moments · 2026-11-26 · Superseded by D560 (no recorded voices)
The user's answers to U171:
1. **Each doors line carries one tip**, still at 1 hour, 45, 30, 15 and 5 minutes: the cards on sale, the phones' QR, the bar, "aneu seient!". The user also said "repeat we're selling tickets at 3min" (U176).
2. **The round fanfare says the round's name**, like a ring announcer ("Quina… tres!"), with lines of their own for the Desgraciat and the Especial.
3. **"Tornem en dos minuts" in the Descans**, 2 minutes before its planned end, calling people back from the bar, with the reminder to turn the card over for the second half (D193).
4. **A goodbye at the end** leads into the end music's first song. The user: "i may end up not doing at the end if we want to give presenters the last word".
5. **No voice lines on the presenters' pad.** Instead, a drum roll on the remote's D-pad (D203).
By: the user. Source: open-questions.md › Answered (U171). Amends: D198. Lives in: requirements/show-and-music.md › Music for each moment.

### D203 · A drum roll on the remote's D-pad · 2026-11-26 · Active; the vibration Pending (U177)
One of the D-pad's four effects becomes a drum roll with depth:
- **It plays as long as the direction is held.**
- **It follows the beat** of whatever music is playing.
- **Shaking the remote while holding** makes it a more intense roll. While a D-pad direction is held, shakes go to the effect and never count as Suspens's shake gesture.
- **Held longer than a threshold,** letting go lands it with a hit. Shorter, it stops smoothly. The threshold starts at about 2 seconds, tuned by ear (U13).
- **The remote marks the threshold,** with one vibration or the 3 vibrations of the other holds (U177).
- **The tablet stays the remote's plan B:** holding the effect's icon does the same, and sliding the finger up while holding stands in for the shake.
The user asked for more D-pad effects with this kind of depth (U178).
By: the user. Source: the user's message of 26 Nov. Lives in: requirements/show-and-music.md › The presenters' actions.

### D204 · The automatic voices' rules · 2026-11-26 · Superseded by D560 (no recorded voices)
U172 as proposed, with the user's correction to the first rule: "the mic is not conected to the computer, it goes directly to the mixing table, so we cannot know when they speak. what we should do is simply only play when it is unlikely they are speaking. and sentences are short, so if they have to stop for a second is fine altough not ideal". So:
- automatic voices play only when the presenters are unlikely to be talking: at the doors, in the Descans, and on a presenter's own press, before they speak;
- a chime comes first, and the music dips under the voice;
- each is one or two sentences;
- the tablet has a "Veus" slider, a switch to turn the automatic voices off for the night, and a way to skip one while it plays;
- the doors' countdown follows the plan's start time.
By: the user. Source: open-questions.md › Answered (U172). Lives in: requirements/show-and-music.md › Music for each moment.

### D205 · Design-system props describe what they produce · 2026-11-27 · Active
A component's props name the visual result (a colour, a size), not a domain concept. Today the cyan button is `tone='talk'`; it becomes a colour. Consistency between concepts and looks comes from another layer, such as a registry or preset wrappers. Frontend researches how design systems shape props and redoes them.
By: the user (to Frontend). Source: Frontend's report of 27 Nov. Lives in: packages/ui (Frontend's design-system spec).

### D206 · Interface sounds like Josh Comeau's button sounds · 2026-11-27 · Active; the details Pending (Frontend's spec)
The user wants small UI sounds on presses, in the style of Josh Comeau's `button-sounds`. Frontend specs them first and sends the open choices. Today only the phones have interface sounds, on by default (screens.md › Player app).
By: the user (to Frontend). Source: Frontend's report of 27 Nov. Lives in: requirements/screens.md (once specified).

### D207 · The interface sounds' settled parts · 2026-11-27 · Active
From Frontend's spec for D206 (temp/design-canvas/ds/ui-sounds.md), the parts that need no new choice:
- **The phones** keep their synthesised game sounds. Recorded clicks replace only the "tap blip". They stay on by default, Admin sets the default for everyone, and a player's own choice wins (screens.md › Player app).
- **The show laptop is always silent,** since its output is the PA.
- **Our own small Web Audio player** plays them, not the `button-sounds` package with howler: the package loads from a CDN at version 0.0.0 by default, uses howler's private internals, and names files inconsistently. The sounds are MIT, and the notice stays next to our trimmed copies. About 350–400 KB for the phone, served by the relay and the cloud.
- **Their level** starts at a gain of 0.3 on normalised samples, tuned by ear at the rehearsal (U13).
The rest is U182–U186.
By: the orchestrator, applying screens.md and D206 to Frontend's spec. Source: Frontend's report of 27 Nov. Lives in: packages/ui ANIMATIONS.md (once applied); requirements/screens.md › Player app.

### D208 · The interface sounds' choices · 2026-11-27 · Active
The user's answers to U182–U186:
- **The tablet:** on by default, with a switch in the settings. That's against ANIMATIONS.md's principle 4 (the tablet is near the presenters' microphones), so the sound check confirms the mics don't pick the clicks up.
- **Admin:** no sounds.
- **The phones:** one «Sons» switch for the touch sounds and the game sounds.
- **A tap on something that can't be used:** a dull thud, with a small "no" motion.
- **The sounds:** "you can pick for me, if i dont like i will ask changing. i like wobly and bouncy sounds for the app". Frontend picks them from Josh Comeau's set, leaning wobbly and bouncy for the player app.
By: the user. Source: open-questions.md › Answered (U182–U186). Amends: ANIMATIONS.md principle 4 (the tablet's silence). Lives in: requirements/screens.md › Console, Player app, Admin.

### D209 · The modern-web audit's technical calls · 2026-11-27 · Active
Frontend's calls from the audit (scratchpad/mwg/audit.md). The orchestrator had no objection:
- **Reduced motion:** the colour and opacity fades that carry meaning stay (the connection chip, the switch track, the backdrops). The looping animations move behind `prefers-reduced-motion: no-preference`, instead of every duration dropping to zero. ANIMATIONS.md's fallbacks are updated first.
- **The finale button's growing row** (D167) stays a documented exception to "never animate layout".
- **Not done for now:**
  - view transitions, which would freeze the ring's animation;
  - `oklab` colour mixing, with no visible gain;
  - `closedby="any"`, which Safari lacks;
  - dropping the page scroll lock, since iPhones would scroll behind a drawer.
- **Waiting on U187:** `@starting-style` exits and container queries.
- **Later, with design:** the phone's Celebration as a real `<dialog>`, since it affects the open pad (D90).
By: Frontend, noted by the orchestrator. Source: Frontend's report of 27 Nov. Lives in: packages/ui ANIMATIONS.md.

### D210 · The design system's props, as Frontend's v2 · 2026-11-27 · Active
The user accepted all four recommendations of the props rework (temp/design-canvas/ds/components-v2.md):
1. **The palette is named by colour:** `ice` → `cyan`, `lilac` → `purple`, and the new `pink`, `navy`, `grey` and `periwinkle`, so the prop, the token and the spoken word match.
2. **A concept's whole look lives in one plain-data registry:** colour, icon, label, note, sound and Wii key. Shared concepts go in `packages/ui/concepts.ts`, and each app's controls in `apps/<app>/actions.ts`. There are no wrapper components per concept.
3. **Each kind of control has a default UI sound,** which a preset can override or silence. Admin silences them all (D208).
4. **The concept colour tokens** (`--action-talk`, `--color-calm`…) are deleted, so the registry is the only place that says the Hold is cyan.
Generic components take only what they draw (`color`, `variant`, `size`, `floating`, `ring`, the slots, `sound`), never a game concept. One `ring` prop means two rings can't stack.
By: the user. Source: open-questions.md › Answered (U190). Amends: D205. Lives in: packages/ui (Frontend).

### D211 · The design system is approved, and goes into code now · 2026-11-27 · Active
The user finished commenting on the canvas's Design system page and part of the Player app page. They said the design system "is correct" and told Frontend to put the components and the design system into code now. That lifts D210's step 3, where the code waited until they'd seen the regenerated boards. U175 is answered through those comments. Frontend applies them in creation order and reports any of U175's items they changed. The user comments on the screen pages today and tomorrow, and comments that arrive later wait for their next "read the comments". To Frontend: "Work autonomously and use agents."
By: the user (to Frontend). Source: Frontend's report of 27 Nov. Amends: D210 (the order). Lives in: packages/ui (Frontend).

### D212 · The player app on desktops and tablets · 2026-11-27 · Active
The player app must look decent on a desktop or a tablet. It's not a responsive redesign, just a maximum width, so the screen doesn't stretch.
By: the user (to Frontend). Source: Frontend's report of 27 Nov. Lives in: requirements/screens.md › Player app.

### D213 · U175's items the canvas comments changed · 2026-11-27 · Active; amended by D410 (where the ring goes)
From the user's comments on the Design system page (read by Frontend, 27 Nov). Everything else in U175 stands as recommended.
- **Item 5:** "recommended" and "suggested" are design resources, not a component. RecommendedMark is dropped, and components take `ring`, `ribbon` and `dashed` props. The dashed "suggested" look gets a dashed 3D edge too (it had a solid bottom).
- **Item 14:** use many more ninos from brand/ninos/figures (49), preferring the newer set. Never nino-sexe, and think twice about the drinking ones.
By: the user via canvas. Source: Frontend's report of 27 Nov (temp/design-canvas/ds/comments-27nov.md). Amends: D211 (U175). Lives in: packages/ui.

### D214 · Design-system details the user left to Frontend · 2026-11-27 · Active
The user said "take a decision" on these, and Frontend decided:
- FloatingButton becomes a `floating` prop on Button.
- No `hidden` prop: parents use `{#if}`, and the native attribute passes through.
- Inputs have no `state` prop; they derive their look from value, validity and disabled. IconPicker options are generic `{icon, disabled, tag}`, so "owned" is the player app's preset.
- Chip: a `color`, plus a separate `glow` prop.
- Text inside an input is never highlighted; match highlighting is only for result rows.
- Tabs: when narrow, inactive tabs collapse to icons, and the active one shows its icon, label and extra control (the user's own pick of two options).
- A compact `xs` size for small buttons.
- Alternatives on the remote are joined by «/» (shake ×3 / B+A).
- SoundPad becomes a grid component.
- The Slider gets −/+ buttons (1 % steps), full keyboard control, and «80%» with no space.
- Sheet and Dialog are native `<dialog>`, with a native-feeling drag.
- The ticket's side holes are drawn with a CSS mask.
By: Frontend, delegated by the user. Source: Frontend's report of 27 Nov. Lives in: packages/ui.

### D215 · Project-wide UI rules · 2026-11-27 · Active
Stated by the user on the canvas, for every app, Admin included:
- **Focus:** never `:focus`, only `:focus-visible`. A test fails on a bare `:focus`.
- **Text wrap:** headings use `balance` and body text `pretty`. This answers U189 with (a).
- **Presses:** every interactive element gets a satisfying press, with travel, sound and haptics. Haptics is `navigator.vibrate` on Android phones; iPhones and iPads have no Vibration API, so they get sound and motion. Admin's presses are silent (D208). This is separate from the remote's vibrations (U177).
- **"On":** a temporary active state is always animated panning stripes and never on by default. A locked state is never striped.
- **Corners:** a control in a corner sits at equal distance from both edges. The user had to repeat it "a thousand times".
- **Rings:** one even gap all round, the 3D edge included.
By: the user via canvas. Source: Frontend's report of 27 Nov. Lives in: docs/team.md; requirements/screens.md › Every screen.

### D216 · The sponsors, redone · 2026-11-27 · Active
- **Projector:** much bigger logos, in a strip that pans slowly so every sponsor shows, starting at a random point so it isn't always the same ones first. It replaces the page of 8 at a time.
- **Phone:** big logos in a scrolling list; a tap opens a logo larger in a dialog.
- **The QR panel:** pure white, with more padding.
UI only; the sponsor data doesn't change.
By: the user via canvas. Source: Frontend's report of 27 Nov. Lives in: requirements/screens.md › Every sponsor appears, Projector, Player app.

### D217 · The special card stays one-sided, from pool 1, for now · 2026-11-27 · Superseded by D226
What the team agreed so far: the special card has one side, with pool 1's songs, and both special rounds play it. The user likes U167's two-sided card (the Desgraciat on pool 1, the Especial on pool 2) and will ask the team (U192). Until then the agreement is built. Answers U167 for now with (a).
By: the user and the team. Source: open-questions.md › Answered (U167). Lives in: requirements/songs-and-cards.md; requirements/game-rules.md; event.md › The songs.

### D218 · Build the phone's home as the canvas draws it · 2026-11-27 · Active
The corner buttons and the floating «+ Cartró», built now. The user's caution: "some pages in the artifact dont use the latest components from the design system". So the build follows the design system's components, and a board's outdated parts don't win. Answers U180 with (a).
By: the user. Source: open-questions.md › Answered (U180). Lives in: requirements/screens.md › Player app.

### D219 · The latest browsers only · 2026-11-27 · Active; amended by D293
"dont care for backwards compatibility in tablet nor admin, i use latest. and for the player app they most likely have chrome latest and ios latest, so compatibility is not a concern". The screens target the latest Chrome and Safari, with no fallbacks for older versions: container queries, `@starting-style` and the like can be used freely. The game works fully with paper, so a phone that can't update loses only the companion. Answers U187, beyond its options.
By: the user. Source: open-questions.md › Answered (U187). Supersedes: the 15.4 floor in packages/ui/HANDOFF.md. Lives in: requirements/screens.md › Every screen.

### D220 · The player app after the user's Android test · 2026-11-27 · Active; amended by D528 (the sky fixed to the device), D594 (Historial's snap)
The user tried the production player on their Android phone and asked for:
- **It feels like an app:**
  - no blue tap highlight and no pull-to-refresh. `overscroll-behavior: none` is on every app, so the console can't reload from a stray swipe mid-show either;
  - no text selection outside the text fields;
  - the offline and your-song layers sized to the large viewport, so no bright strip shows while Android's URL bar hides;
  - typing with the phone's keyboard plays the keypad's sounds.
- **Drawers:**
  - one can be dragged closed from any point once its content is at the top, not only by the handle;
  - the glitch when a second drawer closes over Ajustos is fixed;
  - the QR scanner opens as its own stacked drawer.
- **Pressed buttons:** the 3D edge shrinks as the face sinks.
- **Editing a card:** the title is just «Editar», the number is the usual field with the QR button, and «Desar» is green.
- **«+ Cartró» floats** (D218), with less contrast, in a colour closer to the background.
- **The drum:** while idle it can be tugged sideways. It's very stiff and springs back on release, with no interaction while it spins.
- **The history's covers** get radii concentric with their card.
- **The home:**
  - Historial and Cartrons also switch by a horizontal swipe, one axis at a time; the indicator follows the swipe, each tab keeps its scroll, and the switch is always animated;
  - the drum morphs between tabs only when its look differs;
  - scrolling down collapses the drum into the compact look, stuck to the top on both tabs, while the tab switch doesn't stick;
  - Historial's rows shrink and fade very slightly at the bottom edge, where the corner buttons are.
By: the user (to Frontend). Source: Frontend's report of 27 Nov; the quick ones in cca19f4. Lives in: requirements/screens.md › Player app.

### D221 · The player app is an installable PWA · 2026-11-27 · Active; the button's place D463; «App instal·lada» D538
- **The home:** where the cards list shows the add-card button when a player has no cards, an install button can show instead. It appears only when the browser can install the app and the add-card button isn't showing there (U193 confirms the reading).
- **Ajustos** also offers the install, or says the app is already installed.
- **iPhones:** no install button on the home, only the one in Ajustos, which opens a drawer explaining how to install it. "If iOS has a way to trigger the install on one click, we can show the button, but I think apple hasn't done that yet" (research, 27 Nov).
By: the user. Source: the user's message of 27 Nov. Lives in: requirements/screens.md › Player app.

### D222 · The service worker is network-first and updates aggressively · 2026-11-27 · Active; amended by D539 (the night's images precached), D565 (every page moves to a new deploy by itself)
"If you make a service worker make sure that it always uses network first and has a very aggressive auto update policy. I don't want issues of users having a old version." Last year's app was a PWA whose worker kept serving an old cached app at the same address; this year's app already removes it (apps/player/logic/cleanup.ts), and must recognise the new worker as its own. The cache is only the offline fallback: offline, the app keeps its normal screens, marked as offline.
By: the user. Source: the user's message of 27 Nov. Lives in: requirements/screens.md › Player app.

### D223 · The app icons from the afro nino · 2026-11-27 · Active
A maskable app icon and a monochrome badge icon (for Android's notifications in the status bar), from brand/ninos/figures/nino-afro.svg: only his head and hand, simple and funny. Frontend makes them.
By: the user. Source: the user's message of 27 Nov. Lives in: requirements/screens.md › Player app.

### D224 · The QR opens the right platform flow directly · 2026-11-27 · Active; how Pending (research)
The printed QR must take each player straight into the right flow for their phone, grandma-proof. The QR's URL is fixed when the cards are printed on 4–5 Dec (`/26/<number>`), so the routing works with it as it is. Research on 27 Nov covers iPhones (a one-tap install, an App Clip) and Android (a TWA on Play, the install prompt), and separately whether push notifications are worth it.
By: the user. Source: the user's message of 27 Nov. Lives in: requirements/screens.md › Player app; docs/research/reports/ (ios-install-and-app-clip.md, android-twa-and-install.md, push-notifications.md).

### D225 · The phone's reload and home details · 2026-11-27 · Active; amended by D427 (a phone with no state)
The user to Frontend:
- **A reload must not flash the welcome screen** (built in 8912640):
  - the tab keeps its last public state in sessionStorage, for 5 minutes at most, and a reload opens on it;
  - with no state yet, the phone shows an empty sky;
  - the first paint has no fades, so the offline overlay shows from the load instead of fading in;
  - a phone that opened with no feed at all says «Sense connexió» after 20 s.
- **«En aquesta quina només juga el …» is irrelevant,** and is removed from the home: the drum panel and the cards list.
- **A card with no name** shows only its number, never a predefined or generated name.
- **A seated card's tilt** must not cover the «No juguen en aquesta quina» label or throw it off centre. Rotations never hurt the layout.
By: the user (to Frontend). Source: Frontend's report of 27 Nov. Lives in: requirements/screens.md › Player app.

### D226 · The special card has two sides: the Desgraciat on pool 1, the Especial on pool 2 · 2026-11-27 · Active
Confirmed with the team. The special card is printed on both sides, like the normal one. Side 1 has pool 1's songs and plays the Desgraciat, and side 2 has pool 2's songs and plays the Especial. "so the pool change happens on the break": Quines 1–5 and the Desgraciat play pool 1, the Descans comes, then Quines 6–10 and the Especial play pool 2. Six rounds per pool, which was D171's reason. One special card still plays both special rounds (D81). The Descans's "turn the card over" line (D202) now covers both cards. Answers U192 and U59, and supersedes D217.
By: the user and the team. Source: the user's message of 27 Nov. Supersedes: D217. Lives in: requirements/game-rules.md › The night's rounds; requirements/songs-and-cards.md; event.md › The songs.

### D227 · A temporary 2026 night in production, for a full manual test today · 2026-11-27 · Active; the edition file's details Pending (U68–U75)
Pool 2's playlist has 64 of its 70 songs. "we can already download them and generate a temporary set of cards, to put into production something similar to the actual quina for this year. and build the settigns json. when i have the full playlist we generate again and update. it is because i would like to do a manual test of all the pieces later today". So:
- **Pool 2:** download its 64 songs now, numbered and sorted by U57's and U58's defaults. They're regenerated when the playlist is final.
- **Temporary cards:** from both pools, with the normal card's two sides (D193) and the special card's two sides (D226).
- **Production:** the cloud gets a plan like this year's night (D192), the cards and the songs, so the user can test every piece by hand.
- **The edition file (D116):** built now. Its open details are U68–U75.
- **Hooks** (the orchestrator's reading, so the test can play at all): songs play with automatic hooks marked provisional, until the user's approval pass (U14).
Also asked: a short "how to run it" section in the README for humans, an SVG diagram of the setup showing what runs on each screen and device, and a short explanation of how Admin manages production (resetting a game, starting, sending messages).
By: the user. Source: the user's message of 27 Nov. Lives in: event.md › The songs; requirements/operations.md (once built).

### D228 · In the Descans, the presenters pick the break set or the Pausa set · 2026-11-27 · Active
"in descans i would like to be able to pick if i want the descans pool or the pause pool". The console offers the choice during the Descans, and the engine plays the chosen set.
By: the user. Source: the user's message of 27 Nov. Lives in: requirements/screens.md › Console; requirements/show-and-music.md › Music for each moment.

### D229 · A sound test for setting up the PA · 2026-11-27 · Active; the design Pending (Sound engine, Frontend)
"I need a functionality somewhere that i can do a sound test to adjust all volumes and make sure everything sounds right on the day of the event. i would do it whens eting up the sound system." A console mode plays each kind of sound in turn at its slider's level: songs, songs in Parlem, the effects, the drum's ticks, the Check's sounds, Hold, the win, the fail, the stinger, intros, breaks, Pausa, the throw and the storm, the doors, the end and the voices.
By: the user. Source: the user's message of 27 Nov. Lives in: requirements/screens.md › Console; requirements/operations.md › Rehearsals.

### D230 · Both playlists are final and sorted · 2026-11-27 · Active (checked: D269, D296)
"Now the playlists are final, and sorted." The organizers edited pool 1 too. Sound engine re-fetches both, checks 70 songs each, the order (U58) and any repeats between them, and numbers pool 1 1–70 and pool 2 71–140 (U57). This is earlier than the planned 1 Dec.
By: the user. Source: the user's message of 27 Nov. Lives in: timeline.md; event.md › The songs.

### D231 · A sticker circle and a name space on the cards · 2026-11-27 · Active; the word and the sides Pending (U200, U201)
"on the printed cards, we can leave a ~19mm dotted circle with the word "GUMET" inside. and i buy colored shape stickers to put in it with the same colors we support. and on the tables we leave sticker sheets spread arround. we can also leave some markers and leave a space if they want to put the name as well." The sticker matches the card's mark on the phone (D5), so a player can tell which paper card is which in the app.
By: the user. Source: the user's message of 27 Nov. Lives in: event.md › The cards; requirements/songs-and-cards.md › The card.

### D232 · No permanent marks; a spoilt card is exchanged between rounds · 2026-11-27 · Active
"We have to make sure we make it clear to the people that they can't mark the songs permanently (with stickers or markers), or they woant be able to reuse the card for the following rounds." Kids are with adults, so it shouldn't happen much. A spoilt card can be exchanged for a new one if any are left, only between rounds, to keep it fair. The new card's number joins the cards in play (the console's in-game admin, D234).
By: the user. Source: the user's message of 27 Nov. Lives in: event.md › The cards; requirements/game-rules.md › Cards in play.

### D233 · Song covers on the cards, printed in colour · 2026-11-27 · Amended by D295 (the A3 test sheets only)
"to help players find the song faster we can add the song cover. but that would mean printing in colour, and therefore we should update the rest of the elements to take advantage of that. To make the cards, i want to first do the design with an agent/session." The user opened a fresh session for this task only (quina-musical-d1). The card design comes before the cards are made on 4–5 Dec.
By: the user. Source: the user's message of 27 Nov. Lives in: requirements/songs-and-cards.md › The card.

### D234 · The console does the night's admin, and every console stays in sync · 2026-11-27 · Active; the list Pending (U202, U203); amended by D452 («Treu»)
- **In-game admin:** "in the presenter i should be able to add the cards in game and other admin things that will likely be needed during the game." Adding sold cards to the cards in play comes first. The rest of the list is U202.
- **The tech's console:** "i forsee that maybe me (tech) also keep the presenter screen in the laptop in case the presenters want my help, so the info should be synced in realtime (the entire state." What "the entire state" covers is U203.
- **Holds lock the other consoles:** "the hold gestures may be problematic, but we have a button lock state that it can be locked while someone is holding a button." While one console holds a two-level button, the others show it locked.
By: the user. Source: the user's message of 27 Nov. Lives in: requirements/screens.md › Console.

### D235 · The realistic run · 2026-11-27 · Active; the schedule's time Pending (U204)
D227 grows: "Please prepare everythign so i can run a more realistic run (actual schedule, songs, prizes...)".
- **Prizes:** from the organizers' Col·laboradors sheet (the newest found, temp/wip prizes, 25 Nov). The orchestrator made example bundles from it for the 12 rounds, in temp/wip prizes/2026-example-bundles.json:
  - 58 sponsors, 47 of them with prizes;
  - money donors are thanked, with no prize and no amounts (D112);
  - the headline items with no sponsor are the organizers' own purchases.
- **Logos:** from temp/Logos 2 (the organizers' Google Drive folder). "dont worry about editing logos, i will do it later, just make sure it at least shows something."
- **Songs:** the final playlists (D230).
- **The schedule:** D192's order with the 10-minute Descans.
By: the user. Source: the user's message of 27 Nov. Amends: D227. Lives in: the cloud's plan; the edition file (D116).

### D236 · Every change lands in code, the mockups and the design system · 2026-11-27 · Active
A standing rule from the user (to Frontend): every change lands in the code, the mockups and the design system together. Nothing from earlier reviews may be lost.
By: the user (to Frontend). Source: Frontend's report of 27 Nov. Lives in: docs/team.md.

### D237 · From the user's production test (to Frontend) · 2026-11-27 · Active; amended by D278
The list is in temp/design-canvas/ds/comments-27nov.md §8. The main points:
- **The phone's drum matches the projector's:** the same cover order, the same landing, the same effects, blur included. Sound engine says what the phones need.
- **Automatic sounds:** the phone's drum stops clicking while it spins. The console switches each automatic sound (the drum's click and others) on or off; Sound engine defines the commands and state.
- **Wake lock** on the player, the console and the projector.
- **The your-song state:** particles from the card marks, yellow gradients, the theme colour, legible tabs and collapsed drum, and a vibration when your song lands.
- **Cards:** the playing song marked very clearly; the "last song for a line" marking removed.
- **The home:**
  - a sticky garland and lower corner buttons;
  - no «?» while the drum spins, and no layout shift;
  - a tap on the drum scrolls to the card, and arrows point to off-screen cards.
- **Drawers and forms:** the QR-close bug fixed; drag-to-close stays stiff on forms; the "add another card" flow researched and redone; toasts restyled; reordering fixed.
- **A collapsed view of the cards:** boards only, no code.
By: the user (to Frontend). Source: Frontend's report of 27 Nov. Lives in: requirements/screens.md; packages/ui.

### D238 · Song ids follow the playlists' letter-by-letter order · 2026-11-27 · Active
The user sorts the playlists with an online tool, and asked to "check the order is right and use that for the ids". That tool sorts letter by letter, ignoring spaces and punctuation, and both final playlists are exactly in its order (Sound engine, 27 Nov). So the ids follow the playlists as they are, and U58's convention is letter by letter, not the word-by-word default. Pool 1 is 1–70 and pool 2 starts at 71.
By: the orchestrator, applying the user's instruction of 25 Nov. Source: Sound engine's report of 27 Nov. Amends: D103. Lives in: requirements/songs-and-cards.md › The pool.

### D239 · A song the presenters let play loops; it never hands over by itself · 2026-11-27 · Active; amended by D318, D456 (a Repeat, not a loop)
"When the presenter lets a song play it should always loop and not switch to pause music." The user's test ran a 25 Nov build, but Sound engine found the rule broken in today's code in two places, now being fixed:
- Aguanta on a song with no 4- or 8-bar phrase in reach;
- manual advance with no Hold, at the song's end.
In both, the song loops its last phrase, or its last 4 bars when it has no phrase, until a presenter moves on. Parlem's 40 s switch to Hold music is gone (D318). The other two things the user heard were the old build: Pausa as agreed (D128, D135) and Pausa playing the throw song or the intro.
By: the user. Source: the user's message of 27 Nov; Sound engine's check of 27 Nov. Lives in: requirements/show-and-music.md › The presenters' actions.

### D240 · Sessions delegate the work to subagents · 2026-11-27 · Active
The user (to Backend), for every future session: "i want you to make more subagents and do less work. for futire sessions". Subagents do the work: features with their tests, docs, investigations, sweeps and long verify runs. The session plans and briefs, reviews each result before committing, commits, pushes and deploys, and talks to peers and the user. Subagents never push, deploy or message peers. Effort follows the existing rule. A limit the user sets on parallel agents (Frontend's two, 27 Nov) wins.
By: the user (to Backend). Source: Backend's report of 27 Nov. Lives in: docs/team.md; the shared memory (feedback-delegate-to-subagents).

### D241 · "Add another card" becomes a step inside the drawer · 2026-11-27 · Active; amended by D527 (the icon's morph)
The user asked for the "add another card" flow to be researched and redone (D237). Frontend followed government "add another" patterns: after «Desar», the drawer shows the card's mark with a ✓, «Cartró #N afegit!», the phone's cards, and «Vols afegir un altre cartró?» with «+ Un altre» (a fresh form) and «Fet» (closes, and rings the new card on the home), with a quiet cue and haptics. It replaces D200's banner over the cards list, so U174 is moot. Built in 3e3cb154, with the drawers' and forms' other fixes.
By: Frontend, as the user asked (D237). Source: Frontend's report of 27 Nov. Supersedes: D200. Lives in: requirements/screens.md › Player app.

### D242 · No prize panel in a Line's Celebration, for now · 2026-11-27 · Active; amended by D285, D311, D315
On the canvas: the projector's and the phones' Line Celebration lose their prize panel («Premis de línia · Entrada al spa…»). Frontend draws proposals for how a Celebration shows its prize, for the user to pick.
By: the user via canvas. Source: Frontend's report of 27 Nov. Lives in: requirements/screens.md › Projector, Player app.

### D243 · The "Before the Game" screen names each card's rounds · 2026-11-27 · Active
The normal card plays Quines 1–10, and the special card plays the Desgraciat and the Especial. The prices shown were out of date. They're D69's, from card-types.json: 1.50 € a regular round still to play, so 15 € before Quina 1 (the Desgraciat doesn't count), and 5 € for the special card before each special round (D81).
By: the user via canvas. Source: Frontend's report of 27 Nov. Lives in: requirements/screens.md › Projector.

### D244 · The player's prizes drawer · 2026-11-27 · Active; amended by D534, D536, D570
The round selector from board P1 and the content from P2. A locked round shows «Premis sorpresa» with its sponsors under it. The sponsor cards are bigger, and the drawer scrolls. Answers U30. How prizes really work (U36–U39) is still open.
By: the user via canvas. Source: Frontend's report of 27 Nov. Lives in: requirements/screens.md › Player app.

### D245 · The Llançament and Tempesta icons · 2026-11-27 · Active
Llançament option A and Tempesta option A, redrawn from scratch in the design system's outline style. Answers U170 once drawn.
By: the user via canvas. Source: Frontend's report of 27 Nov. Lives in: packages/ui icons.

### D246 · Last year's files in R2 are deleted; nothing else expires · 2026-11-27 · Active
"delete the old stuff now and leave the new files without expiring". An R2 lifecycle rule (`pools-before-d178`) expires `pools/` after one day: about 1,711 objects and 7.6 GB, last year's songs and the first copy of the Hold and Interval music. `repertoires/2026/` is untouched. Backend removes the rule once `pools/` is gone (28–29 Nov), so nothing else ever expires. It supersedes D113's "pruned after the night" for 2026's files.
By: the user (to Backend). Source: Backend's report of 27 Nov. Amends: D113. Lives in: apps/cloud/docs/deploy-plan.md (step 6.5).

### D247 · Last year's R2 copy is deleted today · 2026-11-27 · Active
"can't you simply delete everything that is not needed now?", and "i would like to not have to wait until tomorrow". Backend deletes the old `pools/default/` keys from their own manifest (1,906 files, 7.74 GB) instead of waiting for D246's one-day rule. The rule goes once `pools/` is shown empty.
By: the user (to Backend). Source: Backend's report of 27 Nov. Amends: D246.

### D248 · R2 stores each file once, by its content · 2026-11-27 · Active
"i dont think it is a good idea to use pool folders because we have songs shared, so we should only store the files and know wat each is in our code", and "build it now, and you can make that my laptop has the same filenames anf folder structure so it is easier to work with".
- R2 keeps each file once under its SHA-256, immutable.
- Each repertoire has a private manifest mapping its readable paths to `{size, sha256}`. The shared Hold, Interval, voice, fx and stinger music is stored once for every repertoire.
- A push uploads only the missing fingerprints, and a pull rebuilds the laptop's readable folders, checking every hash.
- Prune deletes only the fingerprints no manifest names, after a dry run. Nothing expires by date (D246).
- One deploy, with no second version kept beside it. 2026 is re-pushed, and its old copy is deleted after a test pull passes.

**The laptop's side:** the user left it to Backend ("whatever is best long term"). The laptops keep today's readable folders, so Sound engine's layout and the relay's paths don't change. Only R2 stores by fingerprint, and a pull rebuilds the readable folders, as git does with its store and working tree. Last year's `pools/` is fully gone (D247, 27 Nov), and the one-day rule is removed.
By: the user (to Backend). Source: Backend's report of 27 Nov. Lives in: apps/cloud/docs (Backend); requirements/operations.md › Storage.

### D249 · After a Back or a cancelled Spin, the drum returns the card to its place · 2026-11-27 · Active
So the phone's drum stays the same as the projector's (D237), the projector returns the card to its drumOrder place instead of wherever its drum stops:
- a Back turns the shortest way onto the card's place, at most half a lap and about 1.6 s. It's usually the neighbouring card, as today;
- a cancelled Spin brakes naturally, as today, then glides onto the card's place with the Back's timing, 0.8 s for one card up to 1.6 s for half a lap. Sound engine's change from "at most about 1 s": that cap made a half-lap glide whip round at about 54 cards a second, faster than a Spin. Now it peaks at about 34, like a Back.
There are no speed-ups and no long brakes. Built in 7ec0b6af and 39a39f01. The motion is specced in ANIMATIONS.md before it's built, and the phone follows it. Sound engine held a subagent's working fix that changed the motion more (nearly a full lap back, brakes up to 4 s, some speed-ups) until it was specced.
By: the orchestrator, within D237. Source: Sound engine's report of 27 Nov. Lives in: packages/ui ANIMATIONS.md; apps/show/engine/src/wheel/drum.ts.

### D250 · The printed cards: last year's style, with covers · 2026-11-27 · Active; the special card's labels Pending (the user)
The user's decisions with the card design session (canvas https://claude.ai/code/artifact/8af06588-238f-4095-8d67-a594d91c7392):
1. **Last year's style:** "It is a printed document, not a website!!!! dont use the web components. i want the same style as last year". The card is last year's (apps/cards/dist/cards-normal.pdf) plus the covers. The app-style colour panels are rejected.
2. **No event name:** "the event name is unnecessary, remove it, and put "1a part" and "Quines 1-5". and the other side part 2 and 6-10." This replaces D67's printed title. D85's edition marker is now the faint «2026» stamp and the new look. For the special card, the design session asked about «1a PART · QUINA DESGRACIADA» and «2a PART · QUINA ESPECIAL»; not yet decided.
3. **The corn-seeds line is very short, with no corn icon:** "make it very short, just a few words. and remove the corn icon". Drawn as «MARCA NOMÉS AMB BLAT DE MORO».
4. **No name field:** "Remove the name field". The sticker circle stays.
5. **A faded «#» before the card number:** "in front of the cartro number add a faded #".
Still open: U200, U201, U52 (the paper), U198, and whether the design is final by 1 Dec (Frontend estimates 2 days of building plus a proof round).
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov. Amends: D67, D231, D233. Lives in: requirements/songs-and-cards.md › The card.

### D251 · The round is "Quina del Desgraciat" · 2026-11-27 · Active; amended by D581 (the phone's header always short)
"\"Quina Desgraciada\" is not the name. i want \"Quina del Desgraciat\", or simply desgraciat in some places." Every screen, label and voice line that says «Desgraciada» changes: the round's name, the side label in card-types.json, and the Desgraciat's round voice.
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov. Lives in: requirements/screens.md › Every screen; requirements/game-rules.md › The night's rounds.

### D252 · The special card has no parts: «DESGRACIAT» and «ESPECIAL» · 2026-11-27 · Active
"on the special cards there are no parts. it is Quina del desgraciat, and quina especial", then "skip the quina word", since it may not fit. So side 1 says «DESGRACIAT» and side 2 «ESPECIAL». It replaces the design session's reading «1a PART · …» in D250.
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov. Amends: D250. Lives in: requirements/songs-and-cards.md › The card.

### D253 · «GOMET», in a circle of about 15 mm · 2026-11-27 · Active
U200 answered (a): «GOMET». The circle is "less than 20mm, 15mm for example", with the word centred in it (D231 said about 19 mm).
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov. Amends: D231. Lives in: requirements/songs-and-cards.md › The card.

### D254 · The cards' titles and branding · 2026-11-27 · Active
The user's picks from the card design session's tests (Proposal 5 on its canvas):
1. **Titles:** "i want the proposal 4 titles, quina 1-5 and withour quina on the especials". The normal card says «QUINES 1–5» on side 1 and «QUINES 6–10» on side 2, white on black. The special card says «DESGRACIAT» and «ESPECIAL» (D252).
2. **Branding:** "i want the option with event name in the brandign, but just put "QUINA QUINA!" without the 3. and in barrakudes put . 2026 after it". Beside the logo, «QUINA QUINA!», with «BARRAKUDES · 2026» under it, replacing «BARRAKUDES / JOVES • BEGUR».
3. **The stamp:** "we can remove the 2026 from the bg stamp". The faint background stamp keeps only the logo, and the year lives in the branding line.
4. **Centring:** "the title should be centered to the page", on the card's width, not in the space between the side blocks.
Answers U209. Amends D67 (no «3» in the printed name) and D250 (the event name is back, in the branding).
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov. Lives in: requirements/songs-and-cards.md › The card.

### D255 · No corn-seeds line on the cards · 2026-11-27 · Active
"remove the disclaimer at the bottom". The cards no longer say «MARCA NOMÉS AMB BLAT DE MORO». D232's message, that songs are marked only with corn seeds so the card serves every round, is now said by the presenters at the welcome and by the table setup. Drawn as Proposal 6. The design session also made a page of the four sides (normal 1 and 2, special 1 and 2), captioned in Catalan, for the user to show the other organizers.
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov. Amends: D232, D250. Lives in: event.md › The night, step by step; requirements/songs-and-cards.md › The card.

### D256 · Six cards on an A3 sheet, portrait · 2026-11-27 · Amended by D295 (the A3 test sheets only)
"I want vertical a3. decided." The card layout is A3 portrait with 6 cards a sheet: 2 columns by 3 rows, each card about 149 × 140 mm, printed duplex on the long edge. Each back row is mirrored so the back lines up with the front, and a light-table overlay on the card design canvas shows the grids coinciding. Amounts now fill whole sheets, a multiple of 6: the special card's 300 fits, and the normal card's 399 becomes 402 or 396 (U211). The generator's 3-a-page assumption becomes 6 a page (Frontend, apps/cards). Answers U210.
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov. Amends: D68 (the amounts), songs-and-cards' three cards a page. Lives in: requirements/songs-and-cards.md › The card, Numbers and amounts.

### D257 · The A3 card's header, in one line · 2026-11-27 · Active; the year stamp Pending (the card design session)
"make the a3 2x3 vertical also the same edits in the header. but on the right of the gomet put the nino from branding." The header is one line: the GOMET circle on the left, the Barrakudes figure from the branding beside it, the heading centred on the card (about 28 pt), then «CARTRÓ #n» and the QR. The covers sit above the songs' titles. «QUINA QUINA!» and «BARRAKUDES · 2026» leave the card. With the year also gone from the faint stamp (D254), nothing on the card names the edition any more, which was D85's way to spot last year's cards. The design session is asking whether «2026» goes back into the stamp, and whether this header is final.
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov. Amends: D254. Lives in: requirements/songs-and-cards.md › The card.

### D258 · The card's QR and heading never shrink · 2026-11-27 · Active
Two rules for the printed cards:
- "qr code cannot be made smaller, it is already hard to scan. it is not negotiable": the QR is never smaller than last year's 45 pt (16 mm);
- "no, dont make the text smaller": the side's heading stays at 38 pt.
And "if doesnt fit remove the nino". And "card number has to go next to the qr code because it is the content of the qr". So the order stays: the GOMET (and the figure), the heading, then the number with the QR. The design session's option A, with the QR on the left, is rejected. The user picks between C (with the figure, the heading centred between the side blocks, about 5 mm left of the card's centre) and B (without the figure, about 11 mm).
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov. Amends: D257 (its 28 pt). Lives in: requirements/songs-and-cards.md › The card.

### D259 · The A3 card's header is option C · 2026-11-27 · Amended by D295 (the A3 test sheets only)
"okay i want the option c you made". The header is the GOMET circle, the Barrakudes figure, the 38 pt heading centred in the space between, then «CARTRÓ #n» next to its 16 mm QR, with no branding text. Then the user made covers an organizers' choice: "add another option that is the one we agreed before but without album covers. (so they choose if they want albums · color or no albums · b&w)". So D233 and D256's A3 layout hold only if the organizers pick covers (U212). The other option is the 21 × 9.9 cm card they saw before, three to an A4 page, in black and white on coloured paper.
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov. Amends: D257, D258; puts D233 and D256 up to the organizers. Lives in: requirements/songs-and-cards.md › The card.

### D260 · Clean song names on paper and screens · 2026-11-27 · Active
"i also want you to clean the song titles, and also artists (many times it is fine to not put all, it is just for reference doesnt need to be fully accurate)", then "Okay on the other name changes". Spotify's tags come off the titles (" - Remix", "(feat. X)", " - 2012 Remaster"…), and the artist becomes the main one. Three duets keep both names: #70 Travolta & Newton-John, #97 Carlos Vives & Shakira, #129 Pitbull & Kesha. Hand fixes: #6 «Bailando por Ahí», #22 «El Último Vals», #24 «Fashion Girl», #50 «Comando Tiburón», #55 and #106 «La Quinta Estación», #90 «En el Amor Todo Es Empezar», #93 «Hay Que Venir al Sur». 38 of 136 songs change. The names are the same on the cards and the screens. The data field is Sound engine's, with the rules in tools/card-mockup/print-titles.py.
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov. Lives in: requirements/songs-and-cards.md › The card.

### D261 · «Aserejé», for now on both of its songs · 2026-11-27 · Active
"Asereje should just be called asereje, not the ketchup song. Grupo Arenas seems like a cover, i thing who put it got confused, i will ask them. but for now keep asereje in both." #5 (Grupo Arenas, pool 1) and #128 (Las Ketchup, pool 2) both print «Aserejé». The user is asking the organizers about #5. No other song repeats by title across the two playlists.
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov.

### D262 · Both card options are built, covers first · 2026-11-27 · Retired (D295: the organizers picked)
"they havent picked yet, but assume we do a. and you can code both so i decide the final later." Until the organizers choose (U212), the working default is covers in colour (the A3 card, six a sheet, header C). Both options are built into apps/cards behind one switch.
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov.

### D263 · «2026» goes back into the faint stamp · 2026-11-27 · Active
"keep the year in the stamp yes, as the old code did." The background stamp carries the year again, as last year's did, so a 2025 card stays easy to spot (D85). Amends D254 and D257.
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov.

### D264 · The amounts stay 399 and 300, with sample cards on the spare places · 2026-11-27 · Amended by D295, D585
"i liked that tat the specials started on a round number, so based on the first digit i can know what card type it is. we can make that shose spaces simply repeat the last cards so we can use them as samples, please put a watermark, like a diagonal big word, like the stamp." Normal cards stay #1–399 and special cards #400–699 (D68), so the first digit tells the type. With six a sheet, the last normal sheet's 3 spare places repeat the last cards (#397–399), with a big faint diagonal «MOSTRA» on both sides. The 300 special cards fill 50 sheets exactly: 117 A3 sheets in all. Answers U211, and amends D256's "a multiple of 6".
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov.

### D265 · The sticker circle on both sides · 2026-11-27 · Active
"yes both sides. if a player makes the mistake to put a diferent sticker on each side, they simply edit the card in the app when necessary." Answers U201.
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov. Lives in: event.md › The cards; requirements/songs-and-cards.md › The card.

### D266 · The screens' special-card labels are «Desgraciat» and «Especial» · 2026-11-27 · Active
Answers U198 with (a). During the Check the label is just those words. Frontend builds it from each side's `checkLabel` in card-types.json, with no join (30f7e61b).
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov. Lives in: requirements/screens.md › Projector.

### D267 · Last year's coloured paper, printed in colour · 2026-11-27 · Amended by D295
Blue for normal cards, pink for special ones, printed in colour, with a proof sheet first. Answers U52.
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov. Lives in: requirements/songs-and-cards.md › The card.

### D268 · One repertoire holds every song once; pools only list them · 2026-11-27 · Active
"it is wrong to think about the pools in a way they cannot share songs. they may want to repeat songs it is fine. our architecure and data model should account for it. we should simply save songs and we have have what pool has wat song but all songs are avilable in a shared pool, including the music from pause or break." A song may be in both pools, so pool 2 keeps its full 70, the 4 shared songs included, and the repertoire holds 136 songs. The Pausa and break music lives in the same repertoire. D248 already stores each file once, by its content. The plan (Sound engine, 27 Nov): songs.json's `pool` becomes `pools: [...]`, a shared song keeps its one id (pool 1's) and pool 2 lists it; Backend's readers move first; then the temporary cards are remade. Moving the music sets into the repertoire comes later, before the rehearsals, as a design agreed with Backend. The data model (songs, pools, ids, pools.py dropping the 4) is Sound engine's and Backend's to change. Answers U199, and amends D101 and D193 ("different songs").
By: the user (to the card design session). Source: quina-musical-d1's report of 27 Nov. Amends: D101, D193, D238 (a shared song keeps one id). Lives in: GLOSSARY.md › Pool, Repertoire; requirements/songs-and-cards.md › The pool.

### D269 · The playlists' last changes: one «Aserejé», two original recordings · 2026-11-27 · Active
The user, through the card design session, around 23:55: "i already replaced the cover with the original. and songs moved in the playlist. tell the agent so the changes can propagate", then "i think part 1 was in the wrong order. now they should be in alphaetical order". Sound engine's fetch of both playlists, 70 + 70:
- **Removed:** Grupo Arenas' «Aserejé» (old #5). Las Ketchup's «Aserejé» (old #128) is now in both pools, with one id, 62, and prints «Aserejé». That settles D261.
- **Pool 2's #93:** Raffaella Carrà's «Hay Que Venir al Sur» now comes from her own «Sensational Hits», replacing a Various Artists compilation.
- **Pool 2's #112:** «No Rompas Mi Corazón» is now Coyote Dax's original, the 2001 Spanish number one, replacing Trip Band's 2015 cover.
- **The order:** both playlists are in exact letter-by-letter order (D238), so 66 songs change id.
- **The result:** 135 songs. Pool 1 has ids 1–70. Pool 2 has 65 of its own (71–135) plus 5 shared: 5, 44, 46, 54 and 62.
- **The covers:** U213's #5, #93 and #112 are moot, and #117 is still open.
- **The three retired tracks' files** are moved aside, not deleted.
Deploys wait until the renumbered covers, indexes, new songs and remade cards are all in place.
By: the user (via the card design session). Source: Sound engine's report of 28 Nov. Amends: D230, D261, D268 (the counts). Lives in: event.md › The songs; requirements/songs-and-cards.md › The pool.

### D270 · #117's print names and cover · 2026-11-28 · Active
Spotify has #117's title and artist swapped. Title «Els Segadors Remix» ("it is the correct song, a makina remix of the catalonia athem"), artist «Pont Aeri-Chasis» ("q20 yes"). Its «?» disc is the record's real 1996 art, and it stays. Answers U213. #100's nearly white cover goes on the proof sheet's checklist. The card generator with both layouts, the print names, the pools and the «MOSTRA» samples is on main as 7092e216, and apps/cards is Frontend's again.
By: the user (to the card design session). Source: quina-musical-d1's report of 28 Nov. Lives in: requirements/songs-and-cards.md › The card.

### D271 · Three card options for the organizers; smaller covers; #60's artist · 2026-11-28 · Active
- **The organizers choose among three (U212):** "the options are: flat without albums, square with albums, flat with albums". The third, the 21 × 9.9 cm card with 16 mm covers beside the titles, is only in the mockup (`3x1-h`), not in the generator yet. The card design session made the organizers an image and a short message in Catalan.
- **The square card's covers are 17 mm** (from 18.6 mm): "make the cover a little smaller on the square version". The titles now fit at 11–16 pt (acd8f1a9).
- **#60 Summercat prints «Billie The Vision»:** "summercat has a very long artist name" (Spotify has «Billie The Vision & The Dancers»). Sound engine adds it to print-names.json.
By: the user (to the card design session). Source: quina-musical-d1's report of 28 Nov. Lives in: requirements/songs-and-cards.md › The card.

### D272 · Two card options again; the year stamp exactly as last year's · 2026-11-28 · Active
- "third option is discarded. keep square for now as default, but that i can also generate the pdf for the other." The organizers choose between «Quadrat amb portades» (the A3 card, the default) and «Apaïsat sense portades» (21 × 9.9 cm, black and white). The generator makes both: `CARD_LAYOUT` 'a3-6', or `--layout a4-3`. «Apaïsat amb portades» is dropped. Amends D271.
- "the year in the stamp is broken! you had to bring the exact old code." The port had centred «2026» 4 pt lower than last year's code. It's now exactly as last year's: flush with the stamp's top, 5 pt in from its right, 18 pt. The stamp is drawn over the songs at 9 % ink, so the square card's corner cover never hides it (4e4c0fe2).
By: the user (to the card design session). Source: quina-musical-d1's report of 28 Nov.

### D273 · A 5G drop isn't a design concern · 2026-11-28 · Active
Answers U219 with (b): "A 5G drop is so unlikely it is absurd to care about. i'm in begur a town in girona, spain." New designs may rely on the internet: losing the tablet until 5G returns is acceptable. What's built for a drop (the relay, the hotspot Console, the laptop's journal, R2-Q26) stays as it is. ADR-0003's reason for rejecting the cloud as the live show's hub no longer weighs on later designs, such as the browser-only setup (U218). **Congestion is the one real risk:** when the whole tent loads the player app at once (the start, the Celebrations), the cell can saturate. The user: "good point 5g congestion is a possible danger. unlikely but exists". So the built offline paths keep their purpose, and a later design that relies on the internet must say what congestion does to it.
By: the user. Source: the user's message of 28 Nov, after docs/research/reports/browser-only-show.md. Lives in: requirements/operations.md › Where things run.

### D274 · No stick at the projector; the audio on another device is only a nice-to-have · 2026-11-28 · Active
- **The projector stick is dropped:** "the projector stick was just a random idea, we see it is very bad so we discard it. a wireless hdmi is a better option if laptop needs to be far from projector."
- **The audio on another device** (a phone at the mixer, ADR-0002's split mode) "is also just an idea that i didnt consider important, it would be nice it worked, but if not it is not a dealbreaker. the mixing table can be placed almost anywhere." Split mode is no longer required. Amends ADR-0002.
- **The real problem is the presenters' control:** "the main issue to figure out is a reliable way for the presenter to control the game. a screen is not nice because needs his eyes to be on it, and he should look at the public." Research: docs/research/reports/presenter-remote.md.
- **Where the laptop sits:** "my preference is to keep the laptop on the table, near the projector, with the mixer with me as well. but i can adapt. the audio source is not the issue, the issue is the remote connectivity, and the slight inconvenience of wires." U221 waits on the remote's research.
By: the user. Source: the user's message of 28 Nov. Amends: ADR-0002. Lives in: requirements/operations.md › Where things run.

### D275 · The Wii remote stays, paired with the Mac; a backup remote too · 2026-11-28 · Active; amended by D325
Answers U226: "i want the wii remote but using the mac software is fine, we dont need the adapter. and as a backup i think i will buy a presenter remote, or maybe a mini gamepad so i can use it for something else." The genuine Wii remote stays the presenters' main control, paired with the Mac by MacWiiPair (U220) and read by the Console's WebHID driver, as built. No 8BitDo adapter. The user buys a backup: a presenter remote or a mini gamepad (U229).
By: the user. Source: the user's message of 28 Nov, after docs/research/reports/presenter-remote.md. Lives in: requirements/operations.md › Fallbacks.

### D276 · A second projector, if one is found: inside for the back tables, the same image · 2026-11-28 · Amended by D300
- Answers U227 with (a): inside the tent, about 12–14 m from the stage, on the long wall away from the open area, angled 30–45° to the back tables.
- Answers U228 with (a): the same image as the first screen, from a 1-in, 2-out HDMI splitter on the laptop. No new code.
- **The projector scenes support the most common projector formats:** "we should support most frequent vendor formats": 4:3, 16:10 and 16:9. With a splitter both projectors get one signal, so it's set to suit both (a 4:3 signal keeps the text's size on a 16:9 projector).
- The open area beside the tent needs no screen: people there "can, probably" play, "but they have the app".
By: the user. Source: the user's message of 28 Nov, after docs/research/reports/two-projectors.md. Lives in: requirements/screens.md › Projector; requirements/operations.md › Where things run.

### D277 · The Spin's target may reach the phones early, shown only at the landing · 2026-11-28 · Active
Answers U206, beyond (a): "sending the landing early is fine as long as it's revealed at the right time." Reading the internals gives no advantage: everyone still waits for the others to mark, no cards are sold during a round, and cards are sold in order. "I want whatever implementation gives the best user experience and simpler internals." So the public Spin carries its target (the landing tile in the drum's order) from the Spin's start, the phone runs the projector's exact trajectory, and the song shows only at the landing. The Queue and the songs after the current Spin stay private. Frontend builds it with Sound engine (the protocol) and Backend (the feed). Amends the public feed's rule (team.md, operations.md) and "motion never tells a secret" (screens.md): the motion still shows nothing before the landing.
By: the user (to Frontend). Source: Frontend's report of 28 Nov. Lives in: requirements/operations.md › The public feed's privacy; requirements/screens.md › Every screen.

### D278 · The near-win sound and buzz stay, without the marking · 2026-11-28 · Active
Answers U208 with (b). Only the card's indicator was meant to go (D237); the near-win chime and the 30-40-30 buzz "seem like a nice idea", which may change after hearing them. Frontend restores them.
By: the user (to Frontend). Source: Frontend's report of 28 Nov. Amends: D237. Lives in: requirements/screens.md › Player app.

### D279 · The Check's side labels, the Desgraciat's fallback Check, and two console looks · 2026-11-28 · Active
- **U216 (a):** the Check's chip and badge always name the side being checked, so a special card wrongly claimed in Quines 1–5 reads «Desgraciat».
- **U217 (b):** in the Desgraciat round the side chip hides when it repeats the round's name.
- **U222 (b):** the standing Check stays as a fallback, for one card left standing with no finale started. Amends D166.
- **U224:** the user: "decide yourself". Frontend's pick: smaller pads, keeping the approved grid.
- **The locked padlock:** the board's look, a bare padlock with no frame, at 0.5 opacity.
- **A two-level button's second level:** the board's look, the body pans stripes and the strip fills.
- **U188, the menu:** the user reported "the console menu doesn't close when tapping its backdrop" as a bug, so the menu closes on a tap outside. The Wii dialog's part stays open (U188).
By: the user (to Frontend). Source: Frontend's report of 28 Nov. Amends: D166. Lives in: requirements/screens.md › Console.

### D280 · The edition's name is «Quina Quina! 3» · 2026-11-28 · Active
Answers U223: the official name is «Quina Quina! 3», the third edition of «Quina Quina!». The event is a quina musical at Christmas («Nadal» appears too), and other contexts may use other names. The printed card leaves out the 3, so players don't think its back counts for Quina 3. The 2026 plan's title becomes «Quina Quina! 3». Amends D22.
By: the user (to Frontend). Source: Frontend's report of 28 Nov. Lives in: requirements/game-rules.md › The Game and its edition.

### D281 · The laptop at the tech's table; the backup remote is the user's pick · 2026-11-28 · Active
- **Answers U221 with (b):** "my preference is to keep the laptop on the table, near the projector, with the mixer with me as well." The laptop and the mixer sit at the tech's table next to the projector, 6–7 m from the stage. The Wii remote pairs with the laptop (D275); the runbook's range test stays.
- **Answers U229:** the user buys the backup, "a presenter remote, or maybe a mini gamepad". The Console supports whichever is bought: a presenter remote does Següent today (PageDown); a mini gamepad's mapping is built when it's bought.
By: the user. Source: the user's messages of 28 Nov ("i already told you before"). Lives in: requirements/operations.md › Where things run.

### D282 · A Mac app with a control page starts the night · 2026-11-28 · Active; amended by D325, D338, D348, D350
Answers U215: the user wants "a mac app that i open and has a basic ui that has buttons", and for the buttons, "yes, whatever is relevant". Backend builds one `npm run night` command (keep awake, the relay with `--lan`, the link, the show page and the laptop's Console in Chrome with their profiles, the preflight) and a small Mac app that runs it and opens a control page on the laptop: start and stop, open the show page and the Console, run the preflight, the QR codes and addresses for the tablet and phones (hotspot and cloud), and status lights (relay, link, cloud, Wii remote and battery, sound output). Pairing stays with MacWiiPair. Frontend draws the control page as a board before any code. Ready before the tech rehearsal, so the rehearsal runs what the night runs. U218 is moot: the projector stick and the audio phone are dropped (D274), so this year runs on the laptop, and "nothing installed" stays after the night (R2-Q26).
By: the user. Source: the user's messages of 28 Nov. Lives in: requirements/operations.md › Where things run; docs/night-runbook.md.

### D283 · The projector Check's marks are thick · 2026-11-28 · Active
Answers U225: "the projector check has to be thick, I explicitly asked it". The ✓ and ✗ discs on the projector Check's song cells take the same thick style as S1's verdict ✗. The console's cells stay as they are.
By: the user (to Frontend). Source: Frontend's report of 28 Nov. Lives in: requirements/screens.md › Projector.

### D284 · A stopped audio clock is detected and shown on the consoles · 2026-11-28 · Active; the alert's steps for the Mac app, and a stall that lasts restarting the show, in D443
On 28 Nov this Mac's Chrome audio clock stopped: an `AudioContext` "running" whose time moved 0.005 s in 2 s, so a Shuffle never ended and no Spin started, with nothing on screen to say why. It's the only failure that stops the whole show silently. The show page checks every second that the audio clock advances; if it moves under half of wall time for 2 s while running, it tries `resume()` once, then reports `audioStalled { sinceMs }` in the private state (not journaled, not public), which clears when the clock recovers. The consoles show it in their existing alert banner, with the runbook's steps (quit Chrome, then `sudo killall coreaudiod`, then a reboot), and the preflight FAILs on it. Nothing shows on the projector: it's the public screen. Backend's e2e runs Chrome with `--disable-audio-output` (057ff2a), so it no longer depends on the Mac's audio.
By: the orchestrator, on Sound engine's proposal (Sound engine: the check and the state; Frontend: the banner and its board; Backend: the preflight). Source: Sound engine's report of 28 Nov. Lives in: requirements/operations.md › What must never fail; docs/night-runbook.md › When something goes wrong.

### D285 · A Celebration shows its prize's sponsors as logos; the Quina's fireworks · 2026-11-28 · Active; amended by D287, D309, D312, D311, D315; the boards Pending
- **How a Celebration shows its prize (D242):** none of the proposals A–D. Taking D's idea, the Line's and the Quina's Celebrations show only the logos of the sponsors whose gifts make up that prize: no prize text and no «Gentilesa de» label. Logos as stickers: not now. Frontend draws examples first (boards only). Until the board is approved, "no prize panel for now" stays on the projector and the phones. The prize model does: each round keeps its Line and Quina prize lists, and every prize has its own sponsor; a Celebration's logos are that list's distinct sponsors, in plan order, and a prize with no sponsor brings none. Consequences, not questions: an unrevealed round's Celebration shows no logos (D27, R2-Q35); «QUINA POTRA!» takes the logos too, as it shows its bundle like a Quina today (a default the user can overrule); the phones change with the projector (D242). Left for the user, on the board: a bundle with no sponsor at all shows nothing or the gift sticker.
- **The Quina Celebration's fireworks** (ANIMATIONS.md `celebrate`, board Projector-Focs-Propostes): C, shells going off behind «QUINA!», and animated. An animated board first, then the ANIMATIONS.md row; not a go to build yet.
- **Not decided:** the phone's collapsed cards (§8 Y2). A leads, but the user wants more variants first: a card with 1 song left, with all, with none; a card with a Line, before and after the prize is given; cards that don't match the round's type (Especial). The user thinks the remaining-songs counts on the proposals are wrong, and worries players won't know they can tap a card. Frontend draws affordance options. No code.
By: the user (to Frontend). Source: Frontend's report of 28 Nov. Amends: D242. Lives in: requirements/screens.md › Projector, Player app.

### D286 · The collapsed cards: A leads, with the user's details · 2026-11-28 · Active; amended by D289
Boards only; not a go to build. A (§8 Y2) is polished before the final decision; B, C and D aren't iterated unless A is dropped.
- **The tile:** no card number at its foot; the map fills the tile with equal margins on every side.
- **A Line:** the «Línia» badge sits on the line itself, only until the presenters validate it; after that, nothing special.
- **A full card:** a «QUINA!» card replaces the map in the same space. If a song passes before the claim, the animated header stays.
- **The count pill:** no running ring in A. An icon-only pill is a full circle.
- **Cards not playing this round:** 3 columns, the header only, an ✗ instead of the count pill.
- **One card only:** the phone shows the full card (confirmed).
- **Showing that a card opens:** T3, it opens once by itself, but with a hand-drawn scribble, an arrow and a few words instead of a tooltip.
- **New proposal:** an animated fire under a card with 1 song left, on the mini card and the full card.
- **Undecided:** whether the phone announces a Line or a Quina, or only marks the card as usual. The user's worry: players get lazy and let the app play for them. The boards show both. Also open: the pill's count rule (the fewest songs a line needs until a Line is given, then every song left; or always every song left).
- **Canvas fixes, in code now:** the phone's Check ribbon moves off the now-playing card and gets smaller; the winner's «Quina potra!» card header fits on one line.
By: the user (to Frontend, on canvas v123). Source: Frontend's report of 28 Nov. Lives in: requirements/screens.md › Player app.

### D287 · The sponsor logos are stickers, packed around «QUINA!» · 2026-11-28 · Active; amended by D309, D312, D315, D321, D328, D394; not a go to build
After seeing the board: "i really like the sponsor stickers, and they should also show in the player app. would be nice you use some kind of library/algorythm that places them together dynamically based on their sizes and space available (including around the QUINA! in the projector, not just under it), and within some rotation and size thresholds". So a Celebration's sponsor logos are die-cut stickers, on the projector and the phones, packed as a collage by a layout algorithm that uses the free space (around «QUINA!» on the projector, not only under it), within rotation and size limits. Frontend builds a shared, tested packing module and boards rendered from it, and plans how stickers are made from the real logos (it may touch Admin's logo import or Backend's storage: owners reported, nothing wired). Not wired into the live Celebrations until the user says build. Still open: a bundle with no sponsor at all shows nothing or the gift sticker. Amends D285 ("logos as stickers: not now").
By: the user (to Frontend, on the canvas). Source: Frontend's report of 28 Nov. Lives in: requirements/screens.md › Projector, Player app.

### D288 · Today's production test: its start, and a plain show window · 2026-11-28 · Active
- **Answers U204 with (b):** today's production test starts 30 minutes after the deploy and the laptop setup are live. Backend uploads the plan with `--start`, the doors an hour before; afterwards a plain upload puts back 27 Dec's times (doors 17:00, start 18:00).
- **The test's show page opens as a plain window,** not kiosk: the show profile and flags without `--kiosk`. The night still runs in kiosk (runbook step 5, unchanged).
- The test carries Frontend's collapsed cards and the beat bob, and Sound engine's `game.announceWins` and `state.beat`, projected to phones as `PublicState.announceWins?` and `PublicState.beat?`.
By: the user (to Backend; the test's contents through Frontend). Source: Backend's report of 28 Nov. Lives in: requirements/operations.md › Rehearsals.

### D289 · The collapsed cards are approved to build; Line and Quina announced; the beat bob · 2026-11-28 · Active; amended by D521 (the marks glide through a Spin), D532 (the part-by-part morph)
After canvas v126, the user approved A with these edits: "Make those changes and i approve directly, so it can be coded. no need to review the changes you make." Boards Mobil-Plegats-A-Graella, -A-Estats v2 and -A-Toc v2. B, C and D stay archived. The count keeps today's rule (`songsToGo`): the fewest songs any line needs until a Line is given, then every song left.
- **Line and Quina are announced:** "I decided that Line and quina will be shown, but it is an option presenters can disable in the settings." A big «LÍNIA!» or «QUINA!» card fills the tile's map space, with no card icon (the header has it), never on the expanded card, and the tile goes once the winning song passes. Presenters can turn it off in the console's settings, on by default (`game.announceWins`, public as `PublicState.announceWins`). Answers D286's open point.
- **The playing song on several tiles** gets the full card's running dashes (`cell-playing`), in step on every tile: Frontend's reading of "zig zag", to confirm with the user. Built: ac3b54d2, 3edc252b. Frontend's defaults: a self-opening card holds 2.4 s so its closing ring can be read (a tunable); the Desgraciat round keeps full cards (to confirm with the user); «LÍNIA!» only while the round has no validated Line, as there's one Line per round.
- **The beat bob:** "the song marks on the card rotate at sync with the beat. the motion should be as if they were a head moving side to side (movement starts fast and ends slower)." The marks swing one side per beat (a full left-right cycle every two beats), at half time above 140 sides a minute (two beats a side in 4/4 or 2/4, a bar a side in 3/4), from `PublicState.beat`. They stay still when `beat` is null, outside play, in a Pausa or a Celebration, offline or with the laptop's link down, and with reduced motion. Measured on the relay within 1–4 ms of the engine's grid; on the night about ±50 ms against the room's sound (22ebef22).
- **The count icon:** an icon-only count shows the bare icon with a subtle sticker effect, no frame, on the tiles and the full card (replaces D286's full circle).
- **Cards not playing this round:** no ✗ on the count ("i changed my mind"; amends D286).
- **The tap hint (T3):** the scribble stays until a tile is tapped, stays visible on a tile turned yellow by a song, and with more than 4 cards sits above the first row, pointing at the second tile; its text sits lower and its arrow ends higher, off the card and the text. When a card opens by itself, a closing arc with a word shows the time until it closes, with no number.
- **The fire under a card with 1 song left:** discarded ("in the future i may try other animations, for now not needed").
By: the user (to Frontend). Source: Frontend's report of 28 Nov, the user's message quoted verbatim. Amends: D286. Lives in: requirements/screens.md › Player app.

### D290 · A phone with no cards: a heading and two floating buttons · 2026-11-28 · Active; amended by D522, D524
"The "encara no tens cap cartro" banner should change completely. i dont want a banner, but simply 2 floating buttons centered and a text. Like: Afegir cartrons" (notice the plural, so we teach users they can have more) and 2 buttons, scan qr and using card number (manual). QR is the main button. It is you job to also pick what labels to use." Frontend's labels: the heading «Afegir cartrons»; the main button «Escanejar el QR», which opens the add-card drawer straight into the QR scanner; the second «Escriure el número», which opens it on the number pad. The bottom «+ Cartró» hides while the phone has no cards. A phone whose cards all sit out the round isn't empty. Code, boards (Mobil-Inici-Buit-*) and the design system together.
By: the user (to Frontend; the labels delegated to Frontend). Source: Frontend's report of 28 Nov. Lives in: requirements/screens.md › Player app.

### D291 · Enrere on a round's first song undoes the round's start · 2026-11-28 · Active; to model and build later
After today's production test: "if it is the first song, change the enrere button to go back to before the round started, it is like an undo round start button." To settle when it's modelled: the Shuffle's order is set in front of everyone and never changes (event.md › Fairness), so a restarted round keeps its Queue; and prizes already unlocked on phones at the intro stay unlocked. Not now: "we can do this after the frontend finishes what he is doing, dont make him lose focus now".
By: the user. Source: the user's message of 28 Nov. Lives in: requirements/show-and-music.md › The presenters' actions (when modelled).

### D292 · A test-only «Proves» section in the console · 2026-11-28 · Active
"for doing test runs i would like to have a non-prod only that lets me reset, or go to specific moments of the quina. nothing too crazy, you can deploy directly and re run the local thing." Where: "i dont know, you decide what is best, but i expected in the console". Which moments: "for now you decide, and dont add many. later i will think better what i need". Backend's proposal, which the user answered "yes":
- A «Proves» section in the console's menu with three controls: «Nova partida» (a new Game: the show page reloads with `fresh=1`; phones clear their rounds but keep their cards), «Anar a la ronda N» (round N's intro), and «Ronda N, després de K cançons» (round N in play with K songs played).
- It shows only when the relay is started with `--test`, and only on local consoles (the laptop and the LAN tablet), never on the cloud console. The cloud refuses `testReset`, and `relay.mode` isn't forwarded by the link. The night never uses `--test`.
- Plain, with no design board: it's a test tool.
- Sound engine: `--test`, `relay.mode`, `testReset` and the jumps mid-show. Frontend: the console section. Backend: the cloud refusal, the deploy, and the laptop restarted with `--test`.
- The list of moments is the user's to extend later.
By: the user (to Backend). Source: Backend's report of 28 Nov. Lives in: requirements/operations.md › Rehearsals; docs/night-runbook.md (a line when it lands).

### D293 · A browser floor: Safari 18 and Chrome 131 · 2026-11-28 · Active; the user may overrule
D219's premise, "they most likely have chrome latest and ios latest", didn't hold in today's production test: the user's own iPhone (iOS 18.6.2, Safari 18) showed a blank Historial. So the phone and the console now have a floor of Safari 18.0 (iOS and iPadOS 18) and Chrome 131, written once in packages/ui/baseline.ts (`FLOOR`). A lint fails on any newer feature outside a `@supports` or JS feature test, which must keep a visible fallback. It found three more Safari 18 bugs, fixed in 7f28fa9e: the console's «Cançons / Cartró» control over the first tab on iPadOS 18, the SegmentedControl's selection not showing, and the reduced-motion view switch throwing on iOS 18.0–18.1. The game still works fully with paper. Amends D219.
By: Frontend, after the user's live test; the user may overrule. Source: Frontend's report of 28 Nov. Lives in: requirements/screens.md › Every screen.

### D294 · The projector's agreed in-play look is the pre-redraw board · 2026-11-28 · Active; amended by D393 (the garland's height)
"«Before the redraw (28 Nov) · Projector · in play» is the correct one". The agreed main play screen is `Abans-28nov-Projector-Joc`, back on the canvas's Projector page (v131) as "THE AGREED LOOK"; the as-built Projector-Joc is archived as "NOT the agreed look". The Desgraciat's play screen follows it. The other projector scenes have pre-redraw boards too (Abans, Comprovacio, -Fallida, -Revisio, Desgraciat-Dempeus, Desgraciat-Final, Linia, MitjaPart), but some later agreed changes live only in the redrawn ones (D283's thick Check marks), so each scene's agreed look is asked of the user before it's built.
By: the user (to Frontend). Source: Frontend's report of 28 Nov. Lives in: requirements/screens.md › Projector; the canvas's Projector page.

### D295 · The cards are «Apaïsat sense portades» · 2026-11-28 · Active
Answers U212 with (b). The user: "for the cards the organizers decided to use the horizontal without cover images". The 2026 card is the 21 × 9.9 cm card, three to an A4 page (the generator's `3x1-h-bw`, tools/card-mockup/README.md › Option 2): no covers, in black and white on last year's coloured paper (blue normal, pink special), with last year's 16 pt titles and the header the organizers saw. The print shop gets the PDF, as last year (D88). Both amounts fill whole A4 pages (133 + 100 sheets, both sides), so the A3 sheet's «MOSTRA» samples aren't needed. **The A3 square layout with covers stays in the generator** (`--layout a3-6`): "despite having picked that style, dont remove the code from the other format, because i'll probably print 1/2 sheets on the alternative format, so i can do a test the day of the events on real players to find out wich one is more useful, despite the aesthetic (because i think the other organizers are not valueing enough that images are faster to find than texts)", and "1/2 i meant one or 2, not half": one or two A3 sheets for the test. The cards are still made on 4–5 Dec, after a proof sheet (D267).
By: the user (the organizers' pick; keeping the A3 layout is the user's). Source: the user's messages of 28 Nov. Amends D233, D256, D259 (they hold only for the A3 test sheets); retires D262; amends D264, D267. Lives in: requirements/songs-and-cards.md › The card, Numbers and amounts.

### D296 · The organizers confirm the playlists are final; unchanged since D269 · 2026-11-28 · Active
The user: "they told me the playlist is final now, check if it changed from last time i fetched". The orchestrator's check at 5:58 pm compared both Spotify playlists with D269's fetch (data/media/2026/pool{1,2}/output/playlist-raw.json, just after midnight on 28 Nov) and with the prepared data/repertoires/2026/songs.json: the same Spotify revision ids, the same 70 + 70 tracks in the same order, the same 5 shared songs (#5, #44, #46, #54, #62). No download, prep, R2 push or new cards needed. The check reads Spotify's data only, not the audio in data/.
By: the organizers, through the user. Source: the user's message of 28 Nov; the orchestrator's read-only fetch. Lives in: event.md › The songs; timeline.md.

### D297 · The projector before the night: the pre-redraw board · 2026-11-28 · Active; amended by D393 (the garland's height)
Answers U231 with (a): `Abans-28nov-Projector-Abans`, with the blue-bulb garland across the top, is the agreed look before the night; the Desgraciat's sad face has no circle (D23). Frontend puts it back on the canvas's Projector page as the agreed look and archives the current board as as-built, as for D294.
By: the user. Source: the user's message of 28 Nov. Lives in: requirements/screens.md › Projector; the canvas's Projector page.

### D298 · The transitions wait until the app works better · 2026-11-28 · Active
"i will take care of transitions latter, when the app works better". The listening session (U13), the listening reel and the transitions' tuning come after the night's start, the console and the projector work. Until then Sound engine works on the engine's start and the presenter actions, not on transitions.
By: the user. Source: the user's message of 28 Nov. Lives in: whats-left.md › 5; timeline.md.

### D299 · The night starts from the console; the projector's «Start show» goes unless something needs it · 2026-11-28 · Active; amended by D313
"the start button in the projector screen is confusing, it seems it is used to start the event. if it starts the event should be in console. only keep it if it is needed for something to work. otherwise i think it is an unecesary step." The show page's «START SHOW» overlay is the browser's audio unlock: with the night's launch flag (`--autoplay-policy=no-user-gesture-required`) it shouldn't be needed, yet it always shows (verified 28 Nov), and with the runbook's `autostart=1` its click also starts round 1. So nothing on the projector starts the event; the night starts only from the console (U173 settles where). The click stays only if the audio can't start without it, and then it never starts anything. The user's setup session designs it, with D282.
By: the user. Source: the user's message of 28 Nov. Lives in: requirements/operations.md › Setting up; screens.md › Projector.

### D300 · The projector screen can also open from a website · 2026-11-28 · Active; the design with the user's setup session
"the projector screen should also be able to be opened via a website (not in the same hotspot), (because i may want to add a second projector)". Besides the laptop's own show page, a projector screen can open from the cloud's address, on another computer on another network. Amends D276 (a second projector from an HDMI splitter, "no new code"). To settle in the design: such a screen has no audio and follows the cloud like the phones, so its landings must still meet the PA's sound (the phones' drum does it with D277's target from the Spin's start), and it gets only what the projector shows, never the Queue.
By: the user. Source: the user's message of 28 Nov. Amends: D276. Lives in: requirements/screens.md › Projector; requirements/operations.md.

### D301 · The Desgraciat's finale: the current board · 2026-11-28 · Active
Answers U234 with (a): `Projector-Desgraciat-Final`, a costume pose per finalist, the bulb garland, the flat finale band, paper rain. Picked on the side-by-side page (https://claude.ai/code/artifact/91dfbce3-8e64-4d2a-b289-e87f4dc50506).
By: the user. Source: the user's message of 28 Nov. Lives in: requirements/screens.md › Projector.

### D302 · The Line's Celebration: the current board, «LÍNIA!» nearer the centre, the drum behind fixed · 2026-11-28 · Active; amended by D330, D394
Answers U233 with (a), `Projector-Linia`: "u233 a, but the drum in the bg looks bad, i assume it is a mistake in the bg, not the intended design. and linea text should be moved more to the center." So «LÍNIA!» sits nearer the screen's centre, and the drum's victory lap behind it must look right: the user takes the board's background drum for a mistake, not the design. Frontend draws the drum behind properly (as the agreed drum, D294) and shows the user before building.
By: the user. Source: the user's message of 28 Nov. Lives in: requirements/screens.md › Projector.

### D303 · The Check: the current boards, with the squashed nino and its new head drawing · 2026-11-28 · Active; drawn and approved (D332)
Answers U232 with (a): `Projector-Comprovacio`, `-Fallida` and `-Revisio` (thick centred ✓s, D283; the running ring and ▷ on the playing song; reveals stopping at the ✗, D117). One change: "i want the nino from b but with the drawing iver the head the new version iof it has in the design system". The failed Check shows (b)'s squashed nino, not the falling one, with the drawing over its head that the design system's newer version of that nino has.
By: the user. Source: the user's message of 28 Nov. Lives in: requirements/screens.md › Projector.

### D304 · The doors' big button starts the night, by a tap only · 2026-11-28 · Active
Answers U173 with (a): at the doors, the console's big slot shows «Començar la nit», and only a tap on a console starts it; the remote's A does nothing before the night ("an A pressed while testing the remote mustn't start the show"). The menu item goes. With D299, the night starts nowhere else.
By: the user. Source: the user's message of 28 Nov. Lives in: requirements/screens.md › Console; operations.md › The day itself.

### D305 · No round total on any screen · 2026-11-28 · Active
U163 asked what "Quina 4 de N" counts. The user: "here we have an issue because the quina played on the 6th place is not quina 6, it is quina desgraciat. so that count is unecesary, presenter already knows how many rounds are there. if you check the schedule it is like that". So no screen shows a total ("de 12", "de 5"): a round shows its name only, as in the schedule: «Quina 1»…, «Quina Especial», «Quina del Desgraciat» (D251). The engine still takes the number of rounds from the plan, for what comes after the last one (whats-left 1.2). Answers U163 with neither option.
By: the user. Source: the user's message of 28 Nov. Lives in: requirements/game-rules.md, screens.md.

### D306 · The A3 test cards: the last numbers, kept off sale, for buyers of two cards · 2026-11-28 · Active; amended by D585 (the numbers #445–450, #842–847)
Answers U239 with (a): "those are off sale. my test will be that if a known person wants to try it, it has to be a person that buys 2 cards, and i will ofer him that the 2nd card uses the alternative design. so he can see in realtime how easy it is to find songs side to side (the 2 cards he looks at have different numbers and each has a diferent style), if he wants to go back to normal, i get the design with covers and hand him the same but with no covers. i will keep track of who has the special cards, so no worries about selling them to different people". The one or two A3 sheets repeat the last numbers of each run; the A4 cards with those numbers stay off sale and with the user, who hands out one or the other and tracks who holds them.
By: the user. Source: the user's message of 28 Nov. Amends: D295. Lives in: requirements/songs-and-cards.md › Numbers and amounts.

### D307 · Businesses' names are fine in git; logos stay out · 2026-11-28 · Active
The user: "i dont think there's any issue in haveing their names, just the logos i will keep out from git". Businesses' names (sponsors, shops, venues) may appear anywhere in the public repo: docs, commit messages, the edition file. Sponsor logos stay out of git. The decision log's own rule still said "no businesses' names", from D112 ("Businesses' names and prizes change every year, so they don't belong in git"), which D116 had already amended for the edition's JSON. People's names, emails, money, secrets and seeds stay out (operations.md › Privacy).
By: the user. Source: the user's message of 28 Nov. Amends: D112, D116. Lives in: requirements/operations.md › Privacy; this log's "Adding an entry".

### D308 · The projector's Break: the current board, with a timeline of the night · 2026-11-28 · Active; amended by D333
Answers U235 with (a), `Projector-Descans`, changed: "remove the "Tornem d'aqui...". instead of seguend button, i preffer you make a horizontal timeline like progrss bar that marks the progress and the progress is in between the dots (exept in the break that is the break dot), and the name of the quina is standalone without seguent nor count. use the inspiration form the schedule tab. inside the balls you can put the quina number. the card prixe should be also a big element like the countdown and next to it. ninos may need to be adjusted, i dont like the sardanes nino here. and sponsors should use the new stickers format we're making."
- No «Tornem d'aquí…».
- No «Següent» plate: a horizontal timeline of the night, like a progress bar, with a dot per round (its Quina number inside) and the Break as its own dot. The progress sits between the dots, except during a Break, when it's on the Break's dot. Inspired by the phone's Horari.
- The coming round's name stands alone: no «Següent», no total (D305).
- The card's price is a big element like the countdown, beside it.
- Other ninos: not the sardanes nino here.
- The sponsors as stickers (D309).
Frontend draws it (side by side with today's board) before building.
By: the user. Source: the user's message of 28 Nov. Lives in: requirements/screens.md › Projector.

### D309 · Every sponsor, everywhere, as a sticker · 2026-11-28 · Active; amended by D328
"sponsors should use the new stickers format we're making. (all sponsors should always use the sticker format)". Wherever sponsors show to the public, on the projector and the phones (before the night, the Break, the end of the night's credits, the phones' Premis drawer, a Celebration), they're die-cut stickers from D287's module and the sticker logos being prepared now (the logos session). Amends D285 ("logos as stickers: not now") and D287 (stickers only in the Celebrations).
By: the user. Source: the user's message of 28 Nov. Amends: D285, D287. Lives in: requirements/screens.md › Projector, Player app.

### D310 · «QUINA POTRA!»: the current board, as the Line's · 2026-11-28 · Superseded by D331
Answers U236 with (a), `Projector-Desgraciat-Potra`: "same logic as U233", read as D302's changes: the title nearer the centre, and the drum behind fixed. Its prize card goes (D311).
By: the user. Source: the user's message of 28 Nov. Lives in: requirements/screens.md › Projector.

### D311 · No prizes on the projector, for now; how to show prizes is a later task · 2026-11-28 · Active
"i dont want to show the prixes in the projector because i dont like the designs we have, and i need to think about it better. remove them all in the projector (unless you should push back because doent make sense or it is important in there). note it as a task to do later on: figure out how to display prizes and shwo them in the projector and other places that makes sense. btw note all locations that had prizes and you rmeoved them, so when we want to add them back we have a starting point."
- **Removed from the projector, the starting point for later:**
  1. A round's intro: the Line's and the Quina's prize cards (apps/stage/render/round-start.ts, two `PrizeBlock`s; board Projector-Presentacio; screens.md › Projector, "A round's intro").
  2. The Especial's intro: its prize cards (same code; the special prize, a TV and a helmet in the 2026 example plan).
  3. The Desgraciat's intro: «PREMI DE L'ÚLTIM DEMPEUS» and its prize (same code).
  4. The Quina's Celebration: the prize bundle (apps/stage/render/celebration.ts, `PrizeBlock`; board Projector-Quina; screens.md, "Celebration").
  5. «QUINA POTRA!»: the PrizeCard with «Gentilesa de» (celebration.ts; boards Projector-Desgraciat-Potra, -Dempeus).
  6. The proposals for showing a Celebration's prize: Projector-Celebracio-Premi-Propostes (D242), and D285's sponsors' logos for the prize (Projector-Celebracio-Logos, -Stickers): whether those sponsors stay is U240.
  7. The shared pieces: `PrizeBlock` (apps/stage/render/parts.ts:40), the design system's PrizeCard (C2; packages/ui/recipes/prizes.ts, prizes.css).
  Already none: the Line's Celebration (D242), the Break, before the night, the end.
- **Not touched:** the phones' Premis drawer, the console's prizes for the presenters to announce, the cheat sheet, Admin.
- **Removed on 28 Nov (56d45198), file:line on e2250cd6, for putting them back:** a round's intro, the Especial's and the Desgraciat's: apps/stage/render/round-start.ts:12, :26, :43–47, :61, and stage.css:871–875 (the Desgraciat's single prize centred), :891–895 (`.round-start__prizes`); the Quina's Celebration: celebration.ts:20, :56, :82, :105, stage.css:2940–2944, :2965–2987 (its rise), :3345 (reduced motion), :2851–2862 (the Quina's ninos shrunk beside it); «QUINA POTRA!»: the same celebration.ts code and stage.css:2779–2800 (its place and `.prize__*` text); the shared code: apps/stage/render/parts.ts:12, :39–78 (`PrizeBlock`), view.ts:25–37, :72, :99, :158–187, :275, :286–288 (`PrizeView`, `prizeView`, `openRounds`, `prizesOf`), stage.ts:20–21 (the PrizeCard styles), strings.ts:55–57. The intros now centre the round's name under the drum's band; the Quina's Celebration has the Line's layout; «QUINA POTRA!» keeps its title, plate and three ninos until D310's board is answered. The design system's PrizeCard stays (the phone's Celebration uses it, until D315 removes that screen).
- **The orchestrator's view, given once:** a round's intro is where the room learns what it plays for. Removing the cards for now works, since the presenters read the prizes from the console and the cheat sheet, and phones have Premis; the new design should come before the tech rehearsal.
- **Later task (the user):** how to show prizes, on the projector and wherever else it makes sense.
By: the user. Source: the user's message of 28 Nov. Amends: D242, D285. Lives in: requirements/screens.md › Projector; whats-left.md.

### D312 · A Celebration shows only the stickers of the sponsors who gave its prize; money sponsors spread through the rounds · 2026-11-28 · Active; amended by D315, D317, D394
Answers U240 with (a): "i think i asked a session to make a design where the sponsor sticker logos were used in the celebration pages, including player app. i like that idea more than the entire prize, only the sponsors that participated. the sponsors that just gave money we spread them throug the rounds." That's D287's sticker collage: a Celebration, on the projector and the phones, shows as stickers only the sponsors whose gifts make up that prize, with no prize. Sponsors who only gave money (a sponsor with no gift in the plan) are spread through the rounds; where they show is U241.
By: the user. Source: the user's message of 28 Nov. Amends: D285, D287. Lives in: requirements/screens.md › Projector, Player app.

### D313 · If the audio unlock stays, it's a completely different button · 2026-11-28 · Active
The user, to the setup session: "in case we keep it, it has to be a diferent button completely". If the show page's audio unlock is needed at all (being settled in that session), it's a completely different button from today's «Start show»: it only unlocks the audio, never reads as starting the event, and never starts anything. The setup session's finding: the overlay is hidden only by a click, and the page never checks whether the AudioContext is already running, as it should be with `--autoplay-policy=no-user-gesture-required` (apps/show/engine/src/main.ts:1283–1290), which is likely why it always shows.
By: the user (to the setup session, quina-musical-79). Source: its report of 28 Nov. Amends: D299. Lives in: requirements/screens.md › Projector.

### D314 · No silence in a Check: the revealed song plays on and loops; Aguanta always loops · 2026-11-28 · Active; amended by D319, D456 (a Repeat)
After the realistic test: "in the test i did, i noticed that during the card check, when presener taps next, the song only plays for some seconds and stops. it makes a silence, and silences are not allowed unless intentional. the song should keep playing, and even loop if it ends", then "also ensure how the other song playing works when auto advance is disabled or player is aguantant, they should also loop the song". Built by the Check's song session (quina-musical-f5): 3a83ff0, 20b6a6e, f2b6dda.
- A ✓ reveal starts at the hook's pickup, then hands over to the full song at the same sample and level, and plays until the next reveal, a step back or the Check's end; near its end it loops its last phrase, as in Aguanta (D239). Under review it keeps playing (D118); when the Check ends it fades out over 0.5 s.
- A Pausa mid-Check saves the revealed song and resumes it with the rest of the music (D128, D135); before, it was cancelled and the −32 dB duck stayed over silence.
- Aguanta pressed late, or auto-advance turned off late, now always loops; Aguanta during a Spin brings the outgoing song back from its exit and loops it, instead of Hold music.
- A song that still runs out (Parlem, which never loops, U205) hands over 2 s before its audio dies, not 2.5 s before the file's end (YMCA had 11.5 s of digital silence); Hold music crossfades in.
- Measured in headless Chrome with real songs: no 100 ms window under −60 dBFS in the failing cases. **Nobody has listened by ear yet.**
- **Pending the user:** the ✗ case: "it should have the same vehaveour, it should simply play in loop". The session's reading, not confirmed: the needle scratch plays once, then the record keeps skipping in a loop until the cue. Not built.
- **For Frontend:** the projector's "playing" mark per reveal still lasts 2.5 s, while the song now plays on. **To listen for:** `LOOP.tailDropDb` (−12 dB under the hook) marks some soft endings as dead, so those songs hand over or auto-advance up to 20 s early (Viva La Vida).
By: the user (to quina-musical-f5). Source: its report of 28 Nov. Lives in: requirements/show-and-music.md › The Check, The presenters' actions.

### D315 · No Celebration screen on the phones; the Check's ribbon shows the result · 2026-11-28 · Active; amended by D316, D334
Answers U237, after the screenshots of what's built: "the text comprovant el cartro can simply be comprobant #332. okay so i think we should not have a celebration screen. and in the ribbon when check fails we should change the color and content to "Quina incorrecte!" quina/linea in red bg and the card number on the right, and the ribon goes away when the next spin starts. if the line is correct, we do like the fail but with green and correcte. and it it is a quina correcte, we do like the line correct, but it goes away when the screen changes to the interval or break or whatever."
- **No Celebration screen on any phone**, for a Line or a Quina, whoever won.
- **The Check's ribbon:** «Comprovant #332» while the card is checked (was «Comprovant el cartró #332»).
- **A failed Check:** the ribbon turns red, reads «Línia incorrecta!» or «Quina incorrecta!» with the card number on the right, and goes when the next Spin starts.
- **A correct Line:** the same, green, «Línia correcta!»; it goes when the next Spin starts.
- **A correct Quina:** green, «Quina correcta!»; it stays until the screen changes to the Break, or whatever comes next.
- The user wrote "incorrecte"/"correcte"; línia and quina are feminine, so the words are logged as «incorrecta»/«correcta»: the user may overrule.
- The card number on the phone's ribbon is the user's explicit choice (amends D32's "no winning card numbers on phones").
- Consequences: the phones' prize panel goes (whats-left 4.3) and D312's stickers apply to the projector's Celebrations only. Frontend draws the ribbon's states, side by side with today's, before building.
By: the user. Source: the user's message of 28 Nov. Amends: D32, D190, D242, D285, D287, D312. Lives in: requirements/screens.md › Player app.

### D316 · The same ribbon on every phone; the Desgraciat's ends with «Tenim desgraciat!» · 2026-11-28 · Active
Answers U242 and U243: "same for every phone. WTF dotn say quina potra, i dont want that text say "Tenim desgraciat!"". The winner's phone gets the same ribbon as every other phone. At the Desgraciat's end every phone's ribbon reads «Tenim desgraciat!», green, with the card number, until the screen changes, as a correct Quina (D315). The projector's «QUINA POTRA!» (D186, D310) isn't part of this answer.
By: the user. Source: the user's message of 28 Nov. Amends: D190, D315. Lives in: requirements/screens.md › Player app.

### D317 · Money-only sponsors show in their round's Celebrations (the orchestrator's default) · 2026-11-28 · Active; the user may overrule
U241, decided as the obvious default after the user said follow-ups with obvious answers shouldn't be asked: the sponsors who gave only money are spread evenly through the rounds in plan order and show as stickers in their round's Celebrations on the projector, beside the sponsors who gave the prize (D312). Admin shows the result.
By: the orchestrator. Source: D312. Lives in: requirements/screens.md › Projector.

### D318 · Parlem never switches to Hold music: the ducked song loops · 2026-11-28 · Active; amended by D456 (a Repeat)
Answers U205 with (a), to quina-musical-f5: "I consider this a bug: Under Parlem, today's engine lets the ducked song give way to Hold music after 40 s («Música d'espera»), if presenters want to pause, they have the button to pause, parlem should not put pause mode. puting pause music while it is not pause mode is wrong! in any case it should enable pause, not simply put pause music without being paused. but i dont want auto pause in this case."
- Under Parlem the ducked song keeps playing and loops near its end, as Aguanta does (D239). The 40 s switch to Hold music goes, and Parlem never starts Pausa by itself.
- The «Música d'espera» setting (`game.holdMusicOn`, `holdMusicAfterSec`) has nothing left to control and is removed from the engine, the protocol, the console and Admin; old journals stay restorable.
- The same rule, no Hold music outside Pausa unless a presenter asks for it: Parlem or Enrere during a Spin whose exit has started brings the outgoing song back, as Aguanta does since f2b6dda. The other paths that still play Hold music outside Pausa (Enrere from rest after its rewind, a failed Check's error Hold music, a Hold with no song) go to the user next, through f5.
- Being built by quina-musical-f5; a protocol change, so the console, Admin and the cloud's fixtures must still typecheck (f5 tells Backend first if it reaches apps/cloud).
By: the user (to quina-musical-f5). Source: its report of 28 Nov. Amends: D239, D142. Lives in: requirements/show-and-music.md › The presenters' actions, Hold music and the Check's sound.

### D319 · A ✗ reveal plays the song on, "broken", until the presenters' cue · 2026-11-28 · Active; amended by D432 (the fail song after the fanfare), D456 (a Repeat)
Settles D314's ✗ case, to quina-musical-f5: "when it is an x, it plays the special version wich is the normal song and after a couple of seconds sounds "broken" or bad or sad, i dont know some effect like that. and it keeps in a loop with that effect. no volume down, simply plays. and if the song ends, it starts again (if possible smoothly, dont spend much time on this since wont hapen). the presenter will simply press a again and the fanfare for fail will play along with the fail song and then everything continues." A ✗ reveal plays the song that hasn't landed from its hook, at the ✓ level; after about 2 s a "broken" or sad effect comes in and stays, and it loops like a ✓ (restarting if it ends, without much effort on a smooth seam). The presenters' next press is the cue: the Failure fanfare with the fail music (today's error Hold music after a fail, f5's reading), and the round goes on. Replaces the short synthesized "broken record". Being built by f5.
By: the user (to quina-musical-f5). Source: its report of 28 Nov. Amends: D314, D109. Lives in: requirements/show-and-music.md › Hold music and the Check's sound.

### D320 · Each sponsor's logo is kept three ways, with a comparison sheet, for the organizers' Drive · 2026-11-28 · Active
"would be nice to save also the transparent version of the logo, i'll want to save both versions in drive when we finish with correct file names and a folder per style. and also keep the original. so i can compare the sticker vs original vs transparent for each one when we finish. and i also like your comparison of all in one file with stycker and original". The three versions are original/, transparent/ and sticker/, one file per sponsor named by its plan id, plus comparison.png, made by tools/logos/prepare.py from data/editions/2026.logos.json into temp/logos-2026/, so the logo files stay out of git (D307). The sticker files come from die-cut.ts itself, so they're what the screens show; the transparent ones were first what got uploaded to the plan (`npm run edition -- logos`); since D309 the sticker files are uploaded, for 2026 at a common factor of 0.6, which the screens size away (D343's phone zoom works in the prepared files' units).
By: the user (to quina-musical-e0). Source: its report of 28 Nov. Lives in: event.md › Prizes and sponsors; open-questions U16.

### D321 · A logo printed in white on a box is cut out and recoloured · 2026-11-28 · Active; the colour confirmed by D329
Asked "Logos with white lettering on a box: (a) keep the box, and the sticker is the box with a white rim; (b) cut the logo out and recolour it dark", the user answered (b). The colour (the session's reading of "dark", shown on the comparison sheet, not confirmed): the box's own colour, darkened only as far as it takes to read on white at 4.5:1, its hue kept. So DO2's orange becomes burnt orange and Brava's teal a deeper teal; Can Pol, Tocineria Mario, El Farolillo, Soho, Hotel Rosa, Platillos and Bravos keep their exact colour; pale gold on a dark box (Gourmet, El Taller's foil) becomes dark gold. It amends D287's "a logo's pixels are never changed" for the logos' preparation only; die-cut.ts still changes no pixels.
By: the user (to quina-musical-e0). Source: its report of 28 Nov. Amends: D287. Lives in: tools/logos.

### D322 · Last year's logo stands in when a sponsor sent none this year · 2026-11-28 · Active
"last year logos can be used when missing this year." It covers La Palma, Nèpoca, Cactus Begur, La Bugada, Soho and Verdures Andreu.
By: the user (to quina-musical-e0). Source: its report of 28 Nov. Lives in: open-questions U16.

### D323 · The logos: the session's first pass, the user's hand fixes in ArtCraft, online finds with the user's OK · 2026-11-28 · Active
"2 a. i dont have photoshop, i use artcraft, they are basically the same" and "3 a". The session prepares every logo; the user fixes some by hand in ArtCraft, in temp/logos-2026-edited/<id>.png, which the manifest points at. Logos found online are used only with the user's OK; the user searches too and drops finds in temp/.
By: the user (to quina-musical-e0). Source: its report of 28 Nov. Lives in: tools/logos.

### D324 · Rubber Band moves to WebAssembly this year · 2026-11-28 · Active
Answers the setup session's T1: "t1 this year". The Blend's time-stretch runs on Rubber Band built for WebAssembly, reversing Sound engine's "No WASM or browser time-stretcher" under R2-Q26 A+ (apps/show/docs/HANDOFF.md). Measured on the show laptop on 28 Nov: a real Blend (song 11, 8+1 bars, all 5 parts) in 2.0–2.2 s on 8 workers in Node or Chrome (native 1.33 s), 6.7–7.1 s on one thread (native 4.25 s); the output is sample-identical to native at 16 bits, so it needs no new listening pass. Best builds: @ainsej/rubberband-wasm 4.0.1 or @echogarden/rubberband-wasm 0.2.0 (both Rubber Band 4.0.0, R3, key-frame map). The port is about 300–450 lines of TypeScript. Rubber Band is GPL: served to a browser counts as distributing it, so a line in the README (the repo is MIT, GPL-compatible). Order: after the engine's night start and presenter actions (D298), before the tech rehearsal.
By: the user (to quina-musical-79). Source: its report of 28 Nov; docs/research/reports/rubberband-wasm.md. Amends: R2-Q26 (its "no browser time-stretcher" only; the laptop stays installed). Lives in: requirements/show-and-music.md; operations.md › Setting up.

### D325 · The Mac app keeps the Wii remote connected · 2026-11-28 · Active
Answers the setup session's T2: "t2 mac. i dont have the wii mote with me until the 22nd dec. so i cannot test with the real one." The Mac app (the night supervisor behind D282's control page) reads the paired remote through HID in Node (node-hid), with no Chrome chooser: no Console window on the laptop and no Comandament → Connectar; it reconnects by itself and reports the remote's status and battery to the control page and the consoles. Pairing stays MacWiiPair, once at home (D275). It was the user's own idea of 28 Nov ("the mac app would also handle the wii remote pairing and connection… this way i dont have to open the console page"). With D84 the Console's WebHID path goes; the button mapping stays one copy, in the Console's TypeScript, run headless, so the Console's logic files stay free of Svelte and the DOM. **The user has no Wii remote until 22 Dec:** nothing can be tried with the real one before then (U220's pairing, macOS's Input Monitoring prompt for the Node reader, the reconnect after a drop, the range), so it's built and tested on fake HID reports first, and the tech rehearsal includes the remote only on or after 22 Dec. The setup session's pushback, made once: the first real test is 5 days before the night; it suggested a cheap second-hand genuine Wii remote now, also a spare (the user's call).
By: the user (to quina-musical-79). Source: its report of 28 Nov; docs/research/reports/wii-remote-mac.md §3. Amends: D275 ("read by the Console's WebHID driver, as built"), D282. Lives in: requirements/operations.md › Fallbacks; timeline.md.

### D326 · The WebAssembly Rubber Band runs in the show page · 2026-11-28 · Amended by D348 (it follows the engine into Node)
Answers the setup session's T3: "wherever is easier to implement and more convinent and add less complecity to code", then "t3 ok" to its pick. The Blend renders in the show page, in Web Workers: the engine already holds B's decoded mix and its stems around the hooks (audio/stems.ts), so no FLAC decoding, no render cache, no `/api/stretch` route and no Python process; only drums, bass and vocals are rendered (blend.ts's PARTS), about 2 s on 3 workers. The relay's spawn of stretch.py (relay/server.ts ~285–323) goes, and with it Python, uv and Homebrew's Rubber Band on the night laptop (setup:laptop, the preflight and the Mac app get shorter); tools/prep keeps its native Rubber Band and verify() for offline QA. The stem windows decoded before each hook may need to cover the Blend's 8+1 bars.
By: the user (to quina-musical-79). Source: its report of 28 Nov. Amends: R2-Q26. Lives in: requirements/show-and-music.md; operations.md › Setting up.

### D327 · The A3 test sheets: one per card type, its last six numbers (the orchestrator's default) · 2026-11-28 · Active; the user may overrule; amended by D585 (the numbers)
D306's "the last numbers of each run", read as the obvious default: one A3 sheet per card type, each holding that type's last 6 cards (normal #394–399 on blue, special #694–699 on pink), since each type prints on its own colour of paper; both sides, as the A3 layout prints. They're the same numbers, songs and QR codes as those A4 cards, which stay off sale with the user (D306). The generator makes them with their own option, beside the A4 run.
By: the orchestrator. Source: D306. Lives in: requirements/songs-and-cards.md › Numbers and amounts.

### D328 · The screens show the prepared sticker files, all at one common scale · 2026-11-28 · Active
The logos session asked whether the screens should keep cutting stickers in the browser (D287's die-cut) or show the stickers prepared in tools/logos. The user first leaned dynamic ("i like it is dynamic, but i dont want to make a complex logic, with a custom svg filter would be nice"); after a live SVG-filter demo of all 64 logos: "the svg filter looks very bad. lets use the prepared stickers and make them in a way that they are always proportional to each other. so you also need to adjust the sizes of each so they look visually uniform".
- Every sponsor's sticker is a prepared file (tools/logos/prepare.py → temp/logos-2026/sticker/<id>.png), all at one scale: the same 20 px rim, a white shape of about 160 000 px², a long logo given elongation^0.25 more area so its letters don't get tiny. The screens show them all at one zoom, with no die-cut in the browser (the hull from the image's alpha).
- The outlines the user approved per logo are baked into the files (Zig Zag convex; Cambra Clinic, La Petite, DO2 and Galena smoothed more; El Farolillo without two stray edge lines; La Lluna cut round).
- Consequences: the collage sizes every sticker by one zoom; whether its ×1.3 favour and ±7 % variety stay is with the user (through the logos session); `npm run edition -- logos` must shrink all sticker files by one common factor (today each on its own, ≤ 512 px / 300 KB), and the plan's sponsor points at its sticker image; a logo added later in Admin needs its sticker made the same way.
By: the user (to quina-musical-e0). Source: its report of 28 Nov. Amends: D287 (the browser's die-cut), D309 (how the stickers are made). Lives in: requirements/screens.md › Projector, Player app; tools/logos.

### D329 · The 2026 sponsor logos are approved; tools/logos is part of every edition's preparation · 2026-11-28 · Active; amended by D462 (Pàdel Indians' text)
Answers U16. After the last hand fixes (Motos V. Roses, Ricard Cuadrado, Poch): "Okay when you fix those, i consider them approved, dont ask me confirmation. make sure we can also process future logos the same way, it has to be in the repo commited, it is part of the preparation before the event". 64 of 70 sponsors have their three versions (D320) in temp/logos-2026/; the approval confirms D321's recolouring (each box's colour darkened only until it reads on white at 4.5:1, hue kept). Still without a logo, shown as name plates until one arrives: 1701, Arran de Mar, Estanc Begur, LocadeAmor, Pet Love, S&S. Each edition prepares its logos with `npm run logos -- data/editions/<year>.logos.json`, following tools/logos/README.md (collect the files, the sponsors in the plan first, the manifest, run, check the two sheets, hand fixes in ArtCraft, deliver to the Drive and the plan; a logo that arrives later).
By: the user (to quina-musical-e0). Source: its report of 28 Nov. Confirms: D321. Lives in: event.md › Before the night; tools/logos/README.md.

### D330 · The Line's Celebration as drawn, its light's source moving with «LÍNIA!» · 2026-11-28 · Amended by D394
On the side-by-side page (https://claude.ai/code/artifact/392d0bf3-eee6-42d7-b647-4b66b9840fe8), pair 1: "D302 okay, but you also have to move the light effect source aling with the linia text". The proposal is approved (the title and its plate in the middle, the agreed drum behind on its victory lap, dimmed), and the rays' origin moves down with «LÍNIA!».
Built 28 Nov (b2b5189f): the drum behind is the live one until whats-left 3.2 builds D294's.
By: the user. Source: the user's message of 28 Nov. Amends: D302. Lives in: requirements/screens.md › Projector.

### D331 · No «QUINA POTRA!» anywhere: the Desgraciat's end is a Quina's Celebration · 2026-11-28 · Active
Pair 2 (the user labelled it "d301"; the content is pair 2's): "i dont like "quina potra", i would remove it from everywhere. here just pus QUINA!, like the normal quina celebration, but only the quina name label changes". The Desgraciat's end on the projector is the Quina's Celebration, «QUINA!», with its plate reading the round's name («QUINA DEL DESGRACIAT»); «QUINA POTRA!» goes from every screen, string and document. The phones' «Tenim desgraciat!» (D316) stays.
Built 28 Nov on the projector (b2b5189f); the winner's phone still says «Quina potra!» until D334's ribbon replaces its Celebration screen.
By: the user. Source: the user's message of 28 Nov. Supersedes: D186, D310. Lives in: requirements/screens.md › Projector; game-rules.md › The Desgraciat.

### D332 · The failed Check's squashed nino as drawn · 2026-11-28 · Active
Pair 3: "d303 ok". The squashed nino with the dizzy drawing over its head, at 90 % of option (b)'s size, as on the page.
Built 28 Nov (b2b5189f).
By: the user. Source: the user's message of 28 Nov. Lives in: requirements/screens.md › Projector.

### D333 · The Break's board needs another round · 2026-11-28 · Active; amended by D339
Pair 4: "no. it needs more iterations. remove the ninus, they clutter the page. i dont like how the card looks like, try to put the price like now, and under it Cartro, and no card svg. make thetimeline simpler, with h=less borders and details. instead of the cofee circle, simply make that space larger. and we can make each ball larged, and make a pill that wraps the past balls, the upcoming is white and the future are transparent. remove quina 4 title, it is not that important and the info is alsready in another way. the countdown also hass to many borders and arround the ring".
- No ninos on the Break.
- The price as today's (the gold price text), with «Cartró» under it; no card drawing.
- A simpler timeline: fewer borders and details; bigger balls; a pill wrapping the played balls; the coming one white; those to come transparent; the long Descans a wider gap between its two balls, not a cup.
- No «QUINA 4» title: the timeline already says it.
- The countdown with fewer borders around its ring.
By: the user. Source: the user's message of 28 Nov. Amends: D308. Lives in: requirements/screens.md › Projector.

### D334 · The phone's Check ribbon: plain text, no badge or dots · 2026-11-28 · Active; amended by D340
Pair 5: "add more letter spacing and less weight. remove the quina correcte ninos. the badge should be a bit wider, and the tails are not counted so they overflow outside. Dont use the bage linia or quina, i just want normal text, also remove the dots when checking. now the component is simpler and more generic". The ribbon's text gets more letter spacing and a lighter weight; no small nino on the green states; the ribbon a bit wider, with its tails counted in its width so they stay inside the screen; no «Línia»/«Quina» badge, plain text; no stepping dots while checking.
By: the user. Source: the user's message of 28 Nov. Amends: D315, D316. Lives in: requirements/screens.md › Player app.

### D335 · Without cards in play the Phase stays early; the console's warning opens the sold cards · 2026-11-28 · Active
Answers U244 with (a), and pair 6: "U244 ok and clicking should open the dialog and scroll and highlight the section, put also a fix button (or link button, whatever looks best) on the banner [...] despite having a button inside, the whole banner is the button, the button inside is internally decoration". Without cards in play the engine makes no guess: the Phase stays early and the Heat meter shows «Sense cartrons en joc», switched off. The console's red banner «Cap cartró en joc per a aquesta quina» is one button as a whole: a tap opens the menu, scrolls to «Cartrons venuts» and highlights it; a fix button drawn inside it is decoration. (The user noted the fonts didn't load on the proposal's image; the build must show the real fonts.)
Built 28 Nov (8aae4b5b, 5f0b87f0, 16a1a700 as pushed in c63dcb76): `songsUntilWinner` is gone; with no cards the meter is switched off and the banner opens «Cartrons venuts». The orchestrator's defaults, given to the user: a Phase fixed from the menu with no cards still shows «Sense cartrons en joc» on the meter; the banner hides in Celebrations and Intervals and shows again at the next round's intro.
By: the user. Source: the user's message of 28 Nov. Lives in: requirements/screens.md › Console; show-and-music.md › Phase, Heat and the Final Lap.

### D336 · The sponsor collage: every sticker exactly in proportion · 2026-11-28 · Active
The logos session showed the user six stickers three ways: (a) as today (the headline sponsor ×1.3, ±7 % random sizes), (b) only the headline sponsor bigger, (c) every sticker exactly in proportion. The user: "c". The collage shows each sponsor's prepared sticker at one zoom (D328), the first sponsor no bigger than the rest, with no random size jitter: sticker-collage.ts's favour 1.3 and variety 0.07 go, on the projector and the phones. The prepared stickers' relative sizes follow the published "logo soup" normalisation (width = ratio^0.5 × base × (0.35 / density)^0.25), at the user's request to research how to make logos look uniform; the rim stays 20 px on all.
By: the user (to quina-musical-e0). Source: its report of 28 Nov. Amends: D287, D328. Lives in: tools/logos; requirements/screens.md › Projector.

### D337 · One cloud name: quina.barrakudesbegur.org; quina-dev goes · 2026-11-28 · Active; done 29 Nov (quina-dev retired, deploy-plan 7.6)
The user, to the setup session (its T7): "Okay i would like to delete quina-dev and use only quina." quina-dev isn't a test site: it's the same Worker and the same GameRoom under a second name, kept because Cloudflare Access (the Console, Admin, `/api`, `/ws/console`, `/ws/show`, the laptop's link) was set up only on it (deploy-plan step 7.4 was left optional). So: Access goes on quina.barrakudesbegur.org's protected paths (the players' pages, `/feed` and the covers stay free of any login); the laptop's link (`.env.link`'s `QUINA_CLOUD_URL`), the e2e and live runs, the docs and the organizers' links move to quina.barrakudesbegur.org; then the quina-dev route goes from wrangler.jsonc, with its Access destinations. Checked by a deploy: `/26/123` and `/feed` open with no login, `/console/` and `/admin/` redirect to the login.
By: the user (to quina-musical-79). Source: its report of 28 Nov. Lives in: requirements/operations.md › Where things run; apps/cloud/docs/deploy-plan.md step 7.4.

### D338 · The Mac app's control page: open, copy and a QR for every address · 2026-11-28 · Active
The user, to the setup session: "and the link buttons i also want one that opens a QR". Each address on the Mac app's control page (the projector's and the Console's, local and online) has three buttons: open, copy, and one that shows its QR code.
By: the user (to quina-musical-79). Source: its report of 28 Nov. Amends: D282. Lives in: requirements/operations.md › Setting up.

### D339 · The Break, third round: the timeline on top, no title, a wall of sponsor stickers · 2026-11-29 · Active; amended by D342
On the second drawing (D333): "move the timeline to the top. then desgraciat is done, it has to be inverted, a black circle with the face transparent. when in the break, the pill does not end at the center of the gap, it simply wraps the last ball, so it doesnt cover the gap. change the style of the label cartro completely, make larger, diferent font, white. and i think we can even remove the descans title, and use the extra room to add a 2nd layer of sponsors. make that sponsors are placed like briks in a wall, the top layer centered on the touching points on the ones below. and for every round they shuffle order. if you implement the logos change coordinate with the logo stickers session, maybe he can do the change".
- The timeline at the top of the screen; no «DESCANS» title.
- The Desgraciat's ball, once played, inverted: a black circle with its face cut out.
- In the long Descans the pill wraps the last played ball and stops there, not in the gap.
- «Cartró» restyled: larger, another font, white.
- The freed room holds a second row of sponsor stickers: two rows laid like bricks in a wall, each top sticker centred over the joint of the two below; their order shuffled for every round.
- The sticker wall is built with the logos session's sticker work (D328, D336).
By: the user. Source: the user's message of 29 Nov. Amends: D308, D333. Lives in: requirements/screens.md › Projector.

### D340 · The phone's ribbon: today's tails, the face aligned with the boxes; build it · 2026-11-29 · Active
On the ribbon's second drawing (D334): "the ribbon you didnt understand what i meant, undo the change to the tips. what i want is simply a negative margin on the ribbon, so the boxes align. you can implement after you have the fis, no need to show me a proposal". The tails keep today's length and shape; the ribbon gets a negative margin so its face lines up with the edges of the boxes above and below it, the tails hanging outside that line. The rest of D334 stands (lighter, more spaced plain text, the card number on the right, «Comprovant» with the number on the right while checking, no badge, no dots, no nino). Built without another drawing.
By: the user. Source: the user's message of 29 Nov. Amends: D334. Lives in: requirements/screens.md › Player app.

### D341 · The sold cards belong to the Game: a new Game starts with none (the orchestrator's default) · 2026-11-29 · Active; the user may overrule
The night-start verify (29 Nov) found the cards in play kept in the show page's browser storage (`mixer.2026.cardsInPlay`), outside the Game: a `?fresh=1` Game at the doors already had the rehearsal's 1-699 in play, so on the night the rehearsal's cards would carry into the night's Game (a wrong Heat, Phase and possible winners, and D335's «Cap cartró en joc» warning hidden), against the runbook's "enter the sold cards again". The obvious default: the cards in play are the Game's (its journal); a new Game starts with none; a reload or a resume of the same Game keeps them.
Built 29 Nov (pushed with the Check-reload fixes): the show page keeps no copy of the cards in play; a new Game starts with none; a reload or resume takes them from the journal.
By: the orchestrator. Source: the verify of e4302c0b. Lives in: requirements/game-rules.md › The cards in play; night-runbook.md.

### D342 · The Break, fourth round: «Cartró» as big as the price, a seamless two-row wall, the icons · 2026-11-29 · Active; approved by D359
On the third drawing (D339): "cartro has to be bigger font size and londrina same size as the number. notice that the top row of logos has unused space on the left, it should show a logo there as well, and can be half outside the screen, it is fine because they should pan seamlesly, and when gets to the end user should notice it wrapped again. be careful when the count of sponsors is odd, find a way to not have a empty slot. also make the y gap same as x hap between stickers (move the top row down), and the countdowns and card prixe can also be moved a bit down becaude there's more room and they can stay verticaly centered. the desgraciat circle arround the face should be smaller. and for the especial star, remove its black border so it is just the star (and round its spikes). make desgraciat face and star icons a bit larger".
- «Cartró» in Londrina, the same size as the price's number.
- The sticker wall fills both rows edge to edge: a sticker may sit half outside the screen; the rows pan seamlessly and wrap with no visible seam; an odd number of sponsors never leaves an empty slot.
- The gap between the rows equals the gap between stickers in a row (the top row moves down).
- The countdown and the price move down, centred vertically in the room above the wall.
- The played Desgraciat's ink circle is smaller around its face; the Especial's star has no black border and rounded points; both icons a bit larger.
By: the user. Source: the user's message of 29 Nov. Amends: D339. Lives in: requirements/screens.md › Projector.

### D343 · The Premis drawer's sponsors as stickers · 2026-11-29 · Active; amended by D536 (the club's logo)
The user, on the logos session's options (canvas v133, Mobil-Premis-Adhesius-Propostes): "b and c. keep in mind some logos are very long, they should have a max width. lgtm no need to make another proposal".
- (b) «Col·laboren aquesta nit» is a centred wrapping flow of the prepared stickers at one phone zoom (×0.145, a round sticker about 66 px).
- (c) A revealed round's prize rows show each prize's sponsor sticker beside it, at the same zoom; a headline prize with a sponsor carries it on its card; a sponsorless prize keeps the gift.
- Very long logos get a maximum width (starting at 112 px in the rows and 176 px in the flow, tuned by eye); only those scale down, keeping their aspect.
- Built without another drawing, by the logos session's helper.
By: the user (to quina-musical-e0). Source: its report of 29 Nov. Amends: D244 (Mobil-Premis-D244's 32 px round icons and 4:3 tiles), D309. Lives in: requirements/screens.md › Player app.

### D344 · Long song titles in play shrink to fit one line (the orchestrator's default) · 2026-11-29 · Active; the user may overrule; the intro's empty band asked as U292
With the agreed look built (a9ea68b3), the title under the drum's window is 112 px Londrina, and about 6–10 of 2026's titles don't fit one line («All I Want for Christmas Is You», «Busco un centro de gravedad permanente», «You'll Always Find Your Way Back Home», «Marta, Sebas, Guille y los demás»); today they end in «…», which hides the song. The default: the title shrinks until it fits one line, down to a floor that still reads from the back of the tent; below that floor it wraps to two lines at the floor's size. Never «…». A round's intro shows no drum before the Shuffle (the band is starry sky), as built.
Built 29 Nov (6be398e7): from 112 px down to a 72 px floor (about 12 cm capitals on a ~2.5 m screen read from 25 m), then two balanced lines at 72 px; the artist the same from 52 px (floor 40 px). In 2026 five titles shrink, the smallest «Busco un centro de gravedad permanente» at 78 px; none wraps.
The intro's band (30 Nov): the canvas's agreed board for the intro (Projector-Presentacio-D311) still drew the drum at rest above the round's name, and the as-built board flagged its absence as a possible regression. It is this decision's last sentence, built in a9ea68b3 for whats-left 3.4: during the intro the engine's drum still holds the round before (the Especial's intro showed «Pan y mantequilla» in the window), and the new round has no Queue until «Barreja», so a drum at rest would need covers that aren't the round's. The drum appears with the round's covers as the Shuffle ends. The canvas's intro boards now say so; whether the user wants a drum at rest there instead is U292.
By: the orchestrator. Source: the projector build's report of 29 Nov. Lives in: requirements/screens.md › Projector.

### D345 · Back plays the previous song again, never the fail music · 2026-11-29 · Active
The user, to quina-musical-f5, on the paths that play Hold music outside Pausa: "1 b. i think that when i back, it plays a fail music, but this is not what should happen, i want it simply plays the previous song." After the undone song rewinds out, the previous song (the one the drum turns back to) comes back from its hook, ducked as in Parlem (Back's Hold), and loops until «Següent». No fail music after Back. f5's reading, not asked: on the round's first landing, with no previous song, Back puts back what played before that landing (the bed the first Spin built out of).
Built 29 Nov (faea30d6, quina-musical-f5): the previous song comes back from its landing's hook (`replaySong`, 0.3 s fade-in), ducked, looping; repeated Backs step back one song each; Back of the round's first landing puts back the intro or Interval set; the fail music plays only in a failed Check's Hold. The console must be deployed with it (an old console's «Reprèn» sends `hold {on:false}`).
By: the user (to quina-musical-f5). Source: its report of 29 Nov. Amends: D318, D291. Lives in: requirements/show-and-music.md › The presenters' actions, Hold music.

### D346 · A show page restarted mid-round keeps Hold music until «Següent» · 2026-11-29 · Superseded by D366 (Pausa mode instead)
The same questions, item 2: "(a)". A show page restarted mid-round or mid-Check plays Hold music until a presenter presses «Següent», as today.
By: the user (to quina-musical-f5). Source: its report of 29 Nov. Lives in: requirements/show-and-music.md › Hold music.

### D347 · Parlem off only ends Parlem; it is not «Reprèn» · 2026-11-29 · Active; amended by D409 («Reprèn» gone)
The same questions, item 3: "(b)". Parlem tapped off while Hold music or the fail music plays only ends Parlem: the music keeps playing and the next song waits for «Següent» or «Reprèn». So Parlem-off and «Reprèn» stop being the same command. With D345, the fail music plays only after a failed Check's cue (until «Reprèn»), when the presenters press «Música d'espera» in that Hold, and in the sound test. Kept as they are: the «Música d'espera» button, Hold music picked as a Celebration's music, the sound test, the cases with no song at all (Hold with nothing playing, a song that fails to decode with nothing playing, the 2 s silence watchdog). From D318's rule, also built: Back or Parlem during an open Suspense whose outgoing song has already left brings it back ducked, like a cancelled Spin.
Built 29 Nov (faea30d6): Parlem off with no song only ends Parlem; «Reprèn» sends `next`; the Suspense case brings A back on its own clock.
By: the user (to quina-musical-f5). Source: its report of 29 Nov. Amends: D318. Lives in: requirements/show-and-music.md › The presenters' actions.

### D348 · The engine moves into the Mac app; every projector becomes a display page · 2026-11-29 · Active
The user, to the setup session (its T6), after the orchestrator's view (the benefits real; the drum's sync on a display page, the PA output from Node and the test harness to measure first): "YEs, i decided i want to move the engine into the Mac app. coordinate well with other sessions to not step onto each other." The engine and its audio move out of the Chrome show page into the Mac app's Node process (node-web-audio-api); every projector, local or online, is a display-only page. The Blend's WebAssembly Rubber Band follows the engine into Node (amends D326: "wherever is easier… less complecity", the inputs decoded where the engine runs). The one-day check is the port's first step, not a gate the user decides again: the real graph (a Blend, a Spin, a Check's reveals) against Chrome; the drum's landing on a display page; the PA output through CoreAudio, chosen and checked by the preflight; a blocker goes back to the user. One switch: the Chrome engine path is removed once Node passes the full e2e and a rehearsal (D84). The orchestrator sequences it with the rest of the build.
By: the user (to quina-musical-79). Source: its report of 29 Nov. Amends: D326, D282, D300, R2-Q26. Lives in: requirements/operations.md › Where things run; show-and-music.md.

### D349 · Each projector screen has its own delay, set in the Mac app at any time · 2026-11-29 · Active
The user approved the setup session's design ("okay"), with: "for seting the picture lag, the rehersal is not the right moment. i should be able to do it at any moment" and "make a button to identify the screens that shows their name on the screen for some seconds". The Mac app has a Screens list, one row per projector screen: its name («Projector 1», «Projector 2» or the user's own, also in its address, `/projector/?screen=2`); its delay (a saved projector preset or typed ms, plus the distance from the speakers, 12 m ≈ 35 ms by default); open, copy and QR for its local and online addresses; a calibrate button (that screen flashes, the PA clicks, ± in the app), only when the PA may click (before the doors, a Break); an identify button (each screen shows its name for a few seconds). The app sends every screen's delay with the show's updates (the relay locally, the cloud online; a delay is public); each page applies its own from the next Spin, never mid-Spin. A preset holds only the projector's own lag (a splitter or wireless HDMI kit is part of the entry); presets live in a tracked file in the repo, each laptop's choices in its own settings.
By: the user (to quina-musical-79). Source: its report of 29 Nov. Amends: D276, D300. Lives in: requirements/operations.md › Setting up.

### D350 · The Mac app keeps running with its window closed, from the menu bar · 2026-11-29 · Active
The user: "the app should keep runing if main window is closed, with a button on the menubar." That rules out the osacompile/shell .app of D282's note; the app's form (for example Electron, or a small native shell around the Node process) is to be proposed.
By: the user (to quina-musical-79). Source: its report of 29 Nov. Amends: D282. Lives in: requirements/operations.md › Setting up.

### D351 · The Mac app's screens are designed before any code · 2026-11-29 · Active
The user: "i would like to design the mac ui mockup so we know what butthons will be like and the diferent states of the app." The setup session drafts the content spec (every state and button, from D282, D325, D338, D349, D350), the user approves it, then the mockups per state are drawn; the app's code waits for them. Open with the user: the project's look or the native macOS look.
By: the user (to quina-musical-79). Source: its report of 29 Nov. Lives in: requirements/operations.md › Setting up.

### D352 · The drum's spinning ticks fall on the beat, as its subdivisions; after the engine move · 2026-11-29 · Active; scheduled
The user: "i would like that the tick sounds of the [drum] spinning align with the beat and are subdivisions of it. it is not important to do now, so if it is something that difficults the sound engine you can shedule to do it after it is done." The ticks a Spin makes as covers pass the pointer land on the playing song's beat grid, at subdivisions of the beat, instead of wherever a cover happens to pass. It touches the Spin's sound scheduling, which moves to Node with the engine (D348), so it's scheduled after the engine move, before the tech rehearsal; how the ticks and the drum's motion stay together (the motion fitted to the grid, or the ticks quantized and the motion left free) is part of that design.
The user: "i may not like the new ticking method when i hear it, so make the commit easy to then undo, in case i dont want it". So it lands as one self-contained commit (nothing else mixed in, its tests included), so `git revert <sha>` restores today's ticks cleanly; no switch kept in the code (D84).
By: the user. Source: the user's message of 29 Nov. Lives in: requirements/show-and-music.md › The Spin.

### D353 · The Mac app prepares a spare laptop's no-terminal steps itself · 2026-11-29 · Amended by D362
The setup session's T9, the user: "t9 a". The Mac app shows one button per missing preparation step that needs no terminal: pull the repertoire's media (about 7 GB, resumable), fetch the Game plan, and whatever else setup.ts does without an install. Installing the software and getting `.env.link` stay written instructions and a developer's job (R2-Q26 unchanged).
By: the user (to quina-musical-79). Source: its report of 29 Nov. Amends: D282. Lives in: requirements/operations.md › The spare laptop.

### D354 · With the window closed, a notification for each new failure · 2026-11-29 · Active; amended by D436 (E1b and E2b notify on their own)
T10, the user: "t10 recommendation" (b). With the Mac app's window closed, each new FALLA (never an AVÍS) raises a macOS notification, besides the menu-bar icon showing the level.
By: the user (to quina-musical-79). Source: its report of 29 Nov. Lives in: requirements/operations.md.

### D355 · «Identifica» only before the start and in a Break · 2026-11-29 · Active
T11, the user: "T11 recommendation" (b). A screen's «Identifica» (its name shown on it for a few seconds, D349) works only before the start and in a Break, like «Calibra»; never mid-round on a public screen.
By: the user (to quina-musical-79). Source: its report of 29 Nov. Amends: D349. Lives in: requirements/operations.md.

### D356 · The laptop's Plan B keys move to its Console; the Mac's media keys drive the show · 2026-11-29 · Active
T12, the user: "the media buttons in the keyboard, and your recommendation". With every projector display-only (D348) the show page's keys (→, ←, Space, S, M, Esc…, D84) have no page: they move to the Console on this laptop, and the Mac's media keys also drive the show. The setup session's proposal, being confirmed with the user: ⏭ the default action (as the remote's A and PageDown), ⏯ Parlem / «Reprèn» (as Space today), ⏮ nothing (Enrere needs a long press). The setup session's default, not asked: the test mode (D292) is a switch in the app's Configuració, only while stopped, off at every launch, with «Proves» on the header and the icon.
Confirmed by the user ("t12 ok"): ⏭ the Console's default action (as the Wii remote's A and PageDown, usually «Següent»); ⏯ Parlem / «Reprèn» (as Space today); ⏮ nothing (Enrere needs a long press); they work while another app is in front.
By: the user (to quina-musical-79); the test-mode switch is the session's default. Source: its report of 29 Nov. Amends: D84, D292. Lives in: requirements/operations.md › Fallbacks.

### D357 · The Mac app looks like a plain macOS app · 2026-11-29 · Active; amended by D569
The setup session's T8, the user: "i dont want any design in it, i just want a boring normal macos app with no fancy graphics". The Mac app uses the native macOS look: standard system windows, lists, buttons, toggles and the menu-bar menu; no custom design and no design-system work. So D350's form is a native app (SwiftUI or AppKit) with the engine as a Node child process; Electron and Tauri are out (a web look). D351's mockups show the native look. The setup session's pushback, made once: Swift becomes a second language in the repo, for the app's window only; the engine stays TypeScript. To check: whether the local projector and the laptop's Console can open in WebKit windows inside the app instead of Chrome (the pages already target Safari 18, D293), which would remove Chrome from the night laptop.
By: the user (to quina-musical-79). Source: its report of 29 Nov. Amends: D350, D351. Lives in: requirements/operations.md › Setting up.

### D358 · The Mac app's mockups follow Apple's guidelines, read again at every screen · 2026-11-29 · Active
The user, to the setup session: "to make the macos design the agent has to read the mac design guidelines multiple times as he works, and other online resources to make the best mac ui". The agent that draws the Mac app's mockups (D351, D357) reads Apple's Human Interface Guidelines for macOS before it starts and again at each screen it draws (at least: designing for macOS, windows, the menu bar and menu bar extras, sidebars, lists and tables, toolbars, buttons, toggles, sheets, alerts, notifications, status and progress indicators, SF Symbols, accessibility), checks each mockup against them before it's shown, reads other good references on Mac UI (well-regarded Mac apps' patterns, Apple's sample apps), and cites what it followed. The orchestrator's choice, from the setup session's suggestion: the mockups are throwaway SwiftUI views rendered to images (Xcode's previews), mockups for the user's approval, never the app's code.
By: the user (to quina-musical-79); the rendering method is the orchestrator's. Source: its report of 29 Nov. Amends: D351. Lives in: requirements/operations.md › Setting up.

### D359 · The Break approved, with the card's price about 50 % larger · 2026-11-29 · Active
On the fourth drawing (D342): "make the card price arround 50% larger and i approve, no need to confirm such a little change, it is aproved now." The Break is built as the fourth drawing, with the price (the number and «CARTRÓ» under it) about 50 % larger, without another drawing.
By: the user. Source: the user's message of 29 Nov. Amends: D342. Lives in: requirements/screens.md › Projector.

### D360 · The Mac app: an AppKit shell with SwiftUI content around one Node supervisor · 2026-11-29 · Active
The setup session's T14, the user: "T14 a", on docs/research/reports/mac-app-form.md: an AppKit shell with SwiftUI content (the System Settings look), built by `npm run mac` from a Package.swift (no Xcode project); one long-lived Node supervisor (engine, relay, link, Wii remote, preflight, every rule and Catalan label) over a Unix socket; Swift a dumb view. The laptop's projector screens and Console open in WebKit windows inside the app (Chrome off the night laptop), after a half-day check of the drum in WebKit on a real second display; if it fails, those pages stay in Chrome.
By: the user (to quina-musical-79). Source: its report of 29 Nov. Settles: D350. Lives in: requirements/operations.md › Setting up; docs/research/reports/mac-app-form.md.

### D361 · The Mac app manages the Wii remote's connection both ways · 2026-11-29 · Active
The user: "the mac app should also connect to the wii remote and manage the connection from and to it, is that also planed? i assume so". Yes (D325): the app reads the buttons and shakes, sends rumble, LEDs and status requests, and reconnects by itself.
By: the user (to quina-musical-79). Source: its report of 29 Nov. Confirms: D325. Lives in: requirements/operations.md › Fallbacks.

### D362 · The Mac app installs everything it needs with one button · 2026-11-29 · Active
The user: "And it should make it super easy to install everything it needs, including the wii remote tool so mac can connect to it, and any other lib". One «Prepara aquest portàtil» button: the runtime (Node, ideally bundled inside the app), the packages, MacWiiPair (downloaded, verified, moved to Applications, opened for the one-time SYNC), the media (~7 GB, resumable), the Game plan, each step ticked as it's done. By hand only: the link's secret `.env.link` (from the organizers' password manager), pressing SYNC, and getting the app onto the laptop the first time. Amends D353 ("installs stay a developer's job" was option text, not the user's words). The app's spec: temp/mac-app/mac-app-spec.md (git-ignored); the device map: temp/mac-app/device-map.md.
By: the user (to quina-musical-79). Source: its report of 29 Nov. Amends: D353, R2-Q26. Lives in: requirements/operations.md › The spare laptop.

### D363 · The claim pad: no «Algú més?», Parlem and Pausa through the whole Check, «Seguides» on the reveal · 2026-11-29 · Active; drawn and approved (D368); amended by D391
Answers U245 with none of the options: "they will usually press parlem, but i dont want to force them to be inn parlem mode. the "algu mes?" panel is unnecesary, get rid of it. and the rest of the check flow should also show the parlem/pause button, and consider what to do with the seguides on too, i think seguides is already on second level of reveal, so maybe we can move the add card there. please think well the consequences of this, i guess the destapa label should change when seguides is enabled and also have the animated bg."
- Opening the claim pad doesn't turn Parlem on: the presenters usually press it themselves.
- The «Algú més?» panel goes.
- Parlem (and its hold, Pausa) shows through the rest of the Check flow.
- «Seguides» (the reveals in a row) is on the reveal button's second level; «+ Candidat» (add a card) may take its old place. With «Seguides» on, the «Destapa» button's label changes and it gets the animated background (on = panning stripes).
- The consequences (several claims at once, D110; a late claim during the Check; the Desgraciat's claims; the remote's buttons) are worked through and drawn, side by side with today's, before building.
By: the user. Source: the user's message of 29 Nov. Amends: D110, D164. Lives in: requirements/screens.md › Console; game-rules.md › Claims.

### D364 · «Acabar la nit» on the last Celebration's big button · 2026-11-29 · Active
Answers U246 with (b): after the night's last round (the Especial), its Celebration's big button becomes «Acabar la nit», with a long press so a stray tap can't end the night; the menu keeps it too.
Built 29 Nov (cd917871 in f12853d8): in Següent's place, orange like «Començar la nit»; only after the last round's Quina (a Line's Celebration keeps «Següent»); the Wii's A does nothing there.
By: the user ("u246 your recomendation"). Source: the user's message of 29 Nov. Lives in: requirements/screens.md › Console.

### D365 · After the night, the console shows nothing round-specific · 2026-11-29 · Active
Answers U247 with (b): after «Acabar la nit», the console's header reads «Quina Musical» with an empty meter as at the doors, no drift chip, and Estat shows no round's histogram; it amends the end frame of the agreed board Consola-Llancament-Tempesta.
Built 29 Nov (f12853d8): «Quina Musical», the empty meter, no drift chip (nor in the menu's «Final previst»); Estat shows only «La nit s'ha acabat: ja no es compta res.», no histogram and no «Han sonat» list.
By: the user ("u247 your recommnedation"). Source: the user's message of 29 Nov. Lives in: requirements/screens.md › Console.

### D366 · No chiptune: Pause music only in Pausa mode; the break playlist for the break, the start and the end · 2026-11-29 · Active; built 6b0e62d5; amended by D593 (one order for the doors and every Break)
The user, to quina-musical-f5, after hearing where the engine starts the synthesized chiptune by itself: "Cheaptune = Pause music. We had the cheaptune before I had the playlist, now it should use pause. And when pause music plays, PAUSE MODE MUST BE ENABLED. Break is only for the break, start and end." Earlier in the same exchange: "the 3 songs you showed are meant for when a check fails, thats it. i think there's an option to pick a pool of songs manually, but that should never get enabled automatically".
- The chiptune placeholder goes.
- Wherever it played by itself, real Pausa mode comes on, with the pause playlist and «Tornem de seguida» on the screens: a show page restarted mid-round or mid-Check, the 2 s silence watchdog, the next song failing to load with nothing playing, the rare Back cases, a song too short to loop.
- The pause playlist never plays outside Pausa mode. The three fail songs play only after a failed Check. A manually picked pool is never enabled automatically.
- The playlists: Pool 1 and Pool 2 for the rounds; «pause» (Spotify 0XTlZPUpt7xPoPxk4AUU3O) in Pausa; «break» (Spotify 0fvoRGCC8zXqDyj5uLhJVg) for the Break, the doors (start) and the end; Zelda's «Parasail Minigame» (Breath of the Wild) for a round's intro.
- Proposed by f5, pending the user: remove «Música d'espera» (it would do what Pausa does); Parlem with nothing playing only turns Parlem on, with no music; D228 (picking the pause set in the Descans) conflicts and is asked.
By: the user (to quina-musical-f5). Source: its report of 29 Nov. Supersedes: D346. Amends: D318, D345, D347, D268 (part C), U97. Lives in: requirements/show-and-music.md › Hold music, Pausa; event.md › The songs.

### D367 · D366's details: Parlem alone stays silent, the Descans keeps the pause set, Back puts back what played · 2026-11-29 · Active; built 6b0e62d5
The user's answers to quina-musical-f5 on D366's pending parts:
- Parlem pressed with nothing playing: "(a) Parlem only turns Parlem on, and the silence stays, as after Panic."
- D228: "(b) Keep the choice as an exception": the Descans can still play the pause set without Pausa mode.
- The silence watchdog entering Pausa: rejected ("I dont think thi is a good idea"), and the next song failing to load is an error like it ("maybe this should also be an exeption because it is an error"); both pending one question with the user: (a) put the music back (in a round, the last landed song looping, ducked under Parlem; elsewhere the break set) plus a console alert (f5's recommendation); (b) an alert only; (c) nothing.
- The rare Back cases and a song too short to loop (the user asked "Should this be an exeption:?"; f5 answered and builds unless the user objects): Back puts back what played before the landing (D345): a pause-set start brings Pausa mode back with it, a Celebration's music comes back, a Suspense what it started from; a song too short to loop loops back to its hook.
- «Música d'espera» is removed (no objection). So Pausa comes on by itself only after a restarted show page and when Back restores a pause-set start.
The last part, answered (to quina-musical-f5): "(a) Put the music back. but also make a toggle in console settings that lets me disable this safety neet, in case it causes issues or i dont want any audio." On an unasked silence (the watchdog) or the next song failing to load with nothing playing: in a round the last landed song comes back from its hook, looping (ducked under Parlem); at the doors, in the Descans and at the end the break set restarts; the console shows an alert; a game setting (on by default), a switch in the console's settings, turns the music part off (the alert still shows). A protocol field, optional in the cloud's journal check.
By: the user (to quina-musical-f5). Source: its report of 29 Nov. Amends: D366, D228, D345. Lives in: requirements/show-and-music.md › Hold music, Pausa.

### D368 · The claim pad and the Check as drawn · 2026-11-29 · Active; built (console 23a06e9e, bbdeac74; engine d5346c43); amended by D390, D391
On the drawing of D363 (section 7 of https://claude.ai/code/artifact/392d0bf3-eee6-42d7-b647-4b66b9840fe8): "I accept the proposal". So: the pad without «Algú més?», Parlem in its row (not turned on by opening the pad); the Check keeps the play screen's places (Parlem in Parlem's, «+ Candidat» in Aguanta's, the big button in Següent's); «Destapa» a two-level button (a tap reveals one; held, «Seguides» latches on, «Destapant…» with panning stripes, a tap stops it); the phone console's cluster pinned at the bottom of the pad and the Check. With the page's defaults: «Destapa» ends Parlem; Parlem stops «Seguides»; the pad shows Parlem alone; the finalists' pad gets the same change later. The page's one choice, the Wii remote's − / + held during a Check, taken as its recommendation (a): Pausa, as everywhere, «Revisió manual» becoming tablet-only (the user may overrule). The «Algú més?» reminder moves to the cheat sheet and the runbook.
By: the user. Source: the user's message of 29 Nov. Settles: D363. Amends: D110, D107, D128, D135, D164. Lives in: requirements/screens.md › Console; game-rules.md › Claims.

The first verify found «Seguides» stalled on the next card's Check when Parlem was off: the console read «Destapant…» and nothing was revealed. Fixed 29 Nov (038473cc) as the orchestrator read D107 and D117 (each card's Check is paced by the presenters; «Seguides» goes no further than the cue): «Seguides» goes off whenever the Check waits for a press (the next card's Check, Pausa, a Review continued), so each card starts at «Destapa». The user may overrule.
### D369 · The Mac app's mockups, with five plain-macOS defaults (the orchestrator's) · 2026-11-29 · Active; the user may overrule; amended by D569
The mockups (D351, D357, D358) are drawn: every state S1–S11, E1–E13, the panes, sheets, alerts, the Settings window, the menu-bar menu and notifications, as real macOS windows from throwaway SwiftUI (page: https://claude.ai/code/artifact/b28f8858-a230-42e6-8ac5-78194b50258c; the images and their index in the orchestrator's scratchpad, macmock/final). Where the spec asked for something macOS doesn't have, or Apple's guidelines differ, the orchestrator took the plain-macOS answer, following "a boring normal macos app" (D357): (1) stopping, quitting, taking over and removing a screen open a standard alert with «Cancel·la» (the caution symbol and a red button during a round), not the spec's held «Mantén premut» button; (2) the window is a sidebar with six panes like System Settings (Estat, Pantalles, Adreces, Comandament, So, Comprovacions), start and stop in the toolbar, the state in the subtitle, a mark on a pane with a problem; (3) Configuració is the app's Settings window (⌘,); (4) the menu-bar icon is a template image (a note with a badge per level), never coloured; a FALLA also notifies (D354); (5) the first close of the window gives a one-time notification. Added beyond the spec: «Configuració…» in the menu-bar menu, «Retard del projector» when a delay is «A mà», «Atura la preparació», an alert before changing «Sortida» in a round, «Copiat al porta-retalls.».
The user, on the first captures: "the menu bar icon I think is not using the correct fill color, all my icons where white except yours that was black". The icon must be a template image so macOS draws it like the other menu-bar icons (white on that bar); the renderer had forced the button's look, now fixed in the mockups.
By: the orchestrator (defaults); the icon, the user. Source: the user's message of 29 Nov. Amends: D350, D351. Lives in: requirements/operations.md › Setting up.

### D370 · The Mac app, with the engine inside, built now; "ready" means the user's test from scratch passed first · 2026-11-29 · Active
The user: "I expect that when you finish, you leave everything deployed and the new Mac app ready so I can make a new test from scratch, and I want it to not be a fail like the previous one." So the engine move (D348: the engine core in Node, display-only projector pages, D349's delays) and the Mac app (D360's AppKit shell and SwiftUI content around one Node supervisor, D361, D362, the mockups with D369's defaults) are built now, ahead of whats-left §13's "after the cards". Nothing is reported ready until a verify agent has run the user's test from scratch on the built app (prepare a laptop with «Prepara aquest portàtil», start the app, a whole night with the Console, the projector screens and phones), screen by screen against the agreed boards and the requirements, with a list of what an agent can't check (the sound by ear, a real second display, the real Wii remote before 22 Dec). The Chrome engine path stays until that test and a rehearsal pass (D348's one switch).
By: the user. Source: the user's message of 29 Nov. Amends: D348's order (whats-left §13). Lives in: whats-left.md §13.

### D371 · After a restart mid-Check, the restart itself puts the song back, with no alert (the orchestrator's default) · 2026-11-29 · Active; the user may overrule; built 34759da1
From quina-musical-f5's build of D366/D367: after a show page restarts mid-Check, Pausa comes on by itself (D367); when Pausa ends, nothing plays until the first reveal, so the safety net fires, brings the last song back ducked and shows «La música s'ha aturat» on what was a routine restart. f5 recommended that the restart put that song back itself, with no alert; the orchestrator took it: the alert is for a silence nobody caused, and a restart's is expected. Built with D368's engine part.
By: the orchestrator, on quina-musical-f5's question. Source: its report of 29 Nov. Amends: D367. Lives in: requirements/show-and-music.md › Pausa.

### D372 · The Mac app's supervisor, as built: a screen's delay is the one applied, the remote optional (the orchestrator's defaults) · 2026-11-29 · Active; the user may overrule
From the M1 build (the socket contract and the supervisor core). (1) A screen's «Total» is the delay the projector page applies: the distance's sound travel minus the projector's own lag (12 m ≈ 35 ms, a 48 ms projector: −13 ms, the picture drawn 13 ms early), so the ±5 ms calibration moves the number that's applied. The mockups' «83 ms» added the two, which was the wrong sign (D349's "plus the distance" read as a sum). (2) MacWiiPair and the remote's pairing are optional steps: a laptop without them reaches «Preparat» (the Console does all the remote does, and the remote is back on 22 Dec); the menu still counts them in «Falten N passos». (3) A «Pàgines del show» step (the built pages) joins S1, since the relay won't start without them. (4) A screen's «Connexió» is a pop-up (local on a named display, or online). (5) The media and the plan steps wait for `.env.link` (both need its token), so the mockup s01c's order can't happen.
By: the orchestrator, on the M1 agent's questions. Source: its report of 29 Nov. Amends: D349, D362, D369. Lives in: requirements/operations.md › Setting up.

### D373 · Pausa's end inside a Check turns the Check's Parlem on, as in a round (the orchestrator's default) · 2026-11-29 · Active; the user may overrule
From D368's engine build: when Pausa ends inside a Check, the Check's own Parlem comes back on (the revealed song stays ducked until a presenter goes on), as D128 does in a round, rather than the song returning at full level. The builder's recommendation, taken: Pausa means the presenters are about to talk, so the room shouldn't get a full-level song first.
By: the orchestrator, on the build agent's question. Source: its report of 29 Nov. Amends: D368. Lives in: requirements/show-and-music.md › Hold music and the Check's sound.

### D374 · The Mac app: the show outlives a crashed supervisor; the login item; a test socket for verify runs (the orchestrator's defaults) · 2026-11-29 · Active; the user may overrule
From the M2 build (the Swift app). (1) As M1 built it, a crashed supervisor takes its show child with it: the music stops mid-night and someone must press start again. That contradicts "the music never stops", so the show process (relay and engine, M4b) runs detached from the supervisor and talks to it over its own socket; a respawned supervisor reattaches to the running show, as the app reattaches to the supervisor (built in M8). (2) «Obre l'app en iniciar la sessió» is registered by the app itself as a login item, only in the person's build, never in a verify build (built in M8). (3) The app's `--test-socket` (state, snapshot, press, menu, pane, quit) stays, for verify runs only: the live window opens on another Space where Accessibility can't reach it, and driving it by Accessibility would take the person's focus.
By: the orchestrator, on the M2 agent's report and question. Source: its report of 29 Nov. Amends: D360, D372. Lives in: requirements/operations.md › Setting up.

### D375 · The engine in Node, as built: a −1 dBFS ceiling on both hosts, a new Game restarts the show process (the orchestrator's defaults) · 2026-11-29 · Active; the user may overrule
From the M4b build. (1) The one-day check's limiter must-fix (Node's compressor reached 0 dBFS) is a ceiling stage after the master compressor: unchanged up to −3 dBFS, bent to −1 dBFS above; the compressor isn't retuned (that would change every sound, D298). It sits in the Chrome page's graph too, so peaks between −3 and −1.65 dBFS are bent slightly there as well. Measured: the Blend scene peaks at −1.21 dBFS, the Spin at −1.35. (2) The console's «Proves» new Game (testReset): the Chrome page reloads itself; the show process asks the supervisor, which restarts it with `--fresh` (built in M8). (3) The Blend's stretch keeps 8 threads until the soak says otherwise.
By: the orchestrator, on the M4b agent's questions. Source: its report of 29 Nov. Amends: D348, D298's scope (a safety ceiling, not a transition change). Lives in: requirements/show-and-music.md; whats-left §13.

### D376 · The online projector is public and hears only what the stage draws (as built; U249 open) · 2026-11-29 · Active; the user may overrule (U249)
From the M6 build, on the orchestrator's default for U249 (a): a projector screen away from the laptop opens `/projector/?screen=N` from the cloud with no login (socket `/ws/projector`), like the phones' feed. It hears exactly what a local projector page hears, through one function for the relay and the cloud (`projectorMessage`): the redacted state (`projectorState`), the events the stage draws, the drum snapshots, its delay (`relay.screens`), «Identifica», the calibration ticks, and the plan as `projectorPlan` (title, rounds, sponsors and their stickers, the schedule; no prize words, pictures or counts, no cheat sheet, no volumes) and "is the show on" for the client list. It never sends anything to the show. Its clock follows the laptop's through the link (calibrate an online screen with its flash). Checked on a local cloud: 128 frames, none private.
By: the orchestrator (U249's default, built). Source: the M6 agent's report of 29 Nov. Amends: D300, D311. Lives in: requirements/operations.md › Where things run.

### D377 · The laptop's screens and Console in the app's WebKit windows: timing passed, the drum's look waits for one look by eye (D360's check) · 2026-11-29 · Active; the user's look passed
From the M8b build. D360's half-day check, on this Mac's built-in display: the projector page in the app's WKWebView landed 11 Spins on the same cards as Chrome, each within one 60 Hz frame (0.1–17.3 ms against Chrome's 1.0–12.0), and a killed web process reloaded in 82 ms with the next Spin on time. WebKit's snapshots (takeSnapshot, and Playwright's WebKit) draw 3D transforms flat, so the drum's curve can only be judged on a screen: the app's compositing layers are 3D (a perspective, a transform layer, each card its own rotated layer), but nobody has looked. So the orchestrator's default: the screens and the Console open in the app's windows (the pages stay in Chrome only if the user's look finds the drum flat), after two things: the user looks at the drum's curve for a minute (the app's projector window, or Safari, which is the same WebKit), and the doors' QR card is fixed (62 px taller in WebKit than in Chrome, `.before__qr-spot`). At login the app opens with its window, as a normal launch (no login-launch detection, the simpler way). The second display is the user's to try.
By: the orchestrator, on the M8b agent's questions. Source: its report of 29 Nov. Amends: D360, D374. Lives in: requirements/operations.md › Setting up.

The user's look (29 Nov, before leaving in the morning): "Before leaving I looked at the drum amb the 3d effect was fine." The drum's 3D curve in the app's WebKit window passes.
### D378 · The Mac app runs the real show, as built (the orchestrator's defaults) · 2026-11-29 · Active; the user may overrule; E1's restarts amended by D438 (a hung show, the cap)
From the M8a build. (1) The show process (relay and engine) runs on its own, with its socket and pid file in the app's home, and stops only when told (D374): a crashed supervisor leaves the music playing and the next one reattaches; a crashed show restarts without a new Game and comes back in Pausa (D367). (2) «Sortida» lists the engine's own devices; «Cap: sense so» is an extra choice only in test mode, never kept. (3) E1's «Represa» speaks per scene (a round comes back in Pausa, D366; the doors, the Descans, the end say what applies there). (4) Comprovacions keeps a «Música d'error i de celebració» row beside the pause and break playlists. (5) Calibrating: «Desa» stores the measured lag on that screen as «A mà»; «Desa com a projector…» saves a preset and switches that screen to it. (6) «Prepara aquest portàtil» runs its steps with the app's own Node and npm; MacWiiPair 0.2.3 is pinned by its SHA-256. (7) After a «Proves» new Game the cloud link follows the new Game at once.
By: the orchestrator, on the M8a agent's questions. Source: its report of 29 Nov. Amends: D349, D362, D369, D372, D374. Lives in: requirements/operations.md › Setting up.

### D379 · The Mac app ships as a signed, notarized .dmg built by GitHub Actions, updated by Sparkle, downloaded from Admin · 2026-11-29 · Active; details to settle
U248, the user: "U248 yes" (to "should the app be signed for the spare laptop?"), so (b): notarized with an Apple Developer account. And: "To distribute the mac app should we setup github actions to build it and make a release? (that makes a .dmg, with a dmg icon and the app inside to drag to apps) and then in the console or admin (or wherever makes sense) have a download button. and we can also use sparkle to manage updates." The orchestrator's view, with it: yes. A GitHub Actions job on a macOS runner (free on a public repo) builds the app from a tag, signs it with the Developer ID certificate, notarizes and staples it, and publishes a .dmg (the app and an Applications link to drag onto, the app's icon) as a GitHub release. So the app must be self-contained: the show's code, its built pages and its packages (native ones included) inside the app, not a path to a repo checkout; «Prepara aquest portàtil» then keeps only the media, the plan, MacWiiPair and `.env.link` (amends D362's packages and pages steps for released builds; `npm run mac` stays for developers). Sparkle checks for updates only while the show is stopped, never during a night; its appcast is published with each release. The download button lives in Admin (the organizers' tool; one link to the latest release). Needs from the user: the Apple Developer account's Developer ID Application certificate and a notarization key, put in the repository's GitHub secrets; and an app icon (designed with the user, D357's plain look).
The user, on the account: "now i'm using my individual apple account, but next year i will apply for apple ngo free dev account and use that to sign". So this year's releases are signed by the user's individual team; the workflow reads the team and the certificate only from GitHub secrets, so next year's NGO account is a change of secrets, not of code. The signing material is made by an agent and backed up by the user in Proton Pass (labels «Quina Musical · …»). Made 29 Nov: a Developer ID Application certificate of its own for Quina Musical (not the team's other apps' one, so it can be revoked alone; expires 29 Dec 2027) and an App Store Connect API key «Quina Musical notarization» (Developer); both checked, backed up, and set as the six secrets of the repo's GitHub Actions environment `mac-release` (only `mac-v*` tags). The Sparkle key comes with R5.
By: the user (U248, the distribution); the details the orchestrator's. Source: the user's message of 29 Nov. Answers: U248. Amends: D362, D360. Lives in: requirements/operations.md › Setting up.

The first release (29 Nov, `mac-v0.1.0`, run 46281438610): the Developer ID build, the smoke, the notarization and stapling of the app and the dmg, Gatekeeper and the signed appcast all passed; the publish failed because this repository has GitHub's immutable releases on (a published release's assets can't be added or changed), so the fixed `mac-latest` release can't be updated. mac-v0.1.0 exists with its notarized dmg; mac-latest is an empty immutable prerelease. The orchestrator's fix: the stable URLs come from our cloud, `https://quina.barrakudesbegur.org/mac/QuinaMusical.dmg` and `/mac/appcast.xml`, redirects to the newest `mac-vX.Y.Z` release (its version read from apps/mac/package.json when the Worker is built), each release made with its dmg and appcast at once; the cloud is deployed after each release. 0.1.1 is the first version people get (0.1.0's feed points at the empty mac-latest; nobody installed it).
### D380 · The Wii remote can be hosted by any console with WebHID, not only the Mac app · 2026-11-29 · Active; amended by D470 (A presses an open pad's button)
The user: "we have to support the use case where the remote is connected to another device, such as the console in front of the presentors, or a console in a windows laptop next to them that lets the wii remote connect to it, so my mac doesnt have to be near the stage". The console's WebHID driver (apps/console/wii, Chrome on a laptop: Windows, macOS or Linux) stays and is not removed at the engine switch (amends the plan's M10); it shares apps/console/wii/session.ts with the Mac app (M7), so the remote behaves the same whoever hosts it, and the relay passes a host's `remote.status` (battery, drops) to every console and to the Mac app's Comandament pane. One host at a time (the remote pairs with one Bluetooth device). A tablet can't host it (no WebHID on iPad or Android browsers), so the console in front of the presenters hosts it only when it's a laptop with Chrome. Pairing on Windows is the user's to try with the real remote (22 Dec).
By: the user. Source: the user's message of 29 Nov. Amends: D325, D361. Lives in: requirements/operations.md › Fallbacks.

### D381 · Running the Mac app is opening it: no env vars, no repo, no command line · 2026-11-29 · Active
The user: "note that in order to run the app, i want to simly open the .app file and thats it, no filling env vars, not needing to clone repo, not needing to run comandline comands...". So the released app (D379) carries everything (D362's runtime and code inside), «Prepara aquest portàtil» does every remaining step from inside the app (the media, the plan, MacWiiPair), and the laptop's cloud credentials (today the `.env.link` file with the Access service token) come through the app itself, never a file or a variable the person fills; how is proposed to the user (the token can't be built into a public release). `npm run mac` and `.env.link` stay only for developers.
By: the user. Source: the user's message of 29 Nov. Amends: D362 (the by-hand `.env.link` step), D379. Lives in: requirements/operations.md › Setting up.

### D382 · The Mac app gets its cloud key from one organizers' sign-in · 2026-11-29 · Active
The user: "q1 a". The first time (and on a spare laptop), the app asks for one sign-in with the organizers' Google account, the same login as Admin (Cloudflare Access); behind that login the cloud hands the app the laptop's key, which the app keeps in the Mac's Keychain. Nothing is typed or copied, and no key ships inside the public release. `.env.link` stays only for developers.
By: the user. Source: the user's message of 29 Nov. Amends: D362, D381. Lives in: requirements/operations.md › Setting up.

### D383 · The projector's Check result names the win; the Desgraciat's Check never shows on the projector · 2026-11-29 · Active; built (cbf566bb, 2493b4ba)
The user, watching the verify run: "It showed "cartro correcte" when it should have been "linea correcte". and in desgraciat it did a check (wich is not hot it is meant to be done in general), in desgaciat we should do the finale, instead of check, the check is done in the console not shown in the projector screen." So: (1) the projector's passing Check plaque says what was won, as the phones' ribbon does (D315, D316): «Línia correcta!» for a Line, «Quina correcta!» for a Quina, not «Cartró correcte!». (2) In the Desgraciat round the projector never shows a Check: the finale on stage is the public moment (D166); a claim checked in that round (D279's fallback for one card left standing) is checked on the console only, and the projector stays on the round.
By: the user. Source: the user's message of 29 Nov. Amends: D166, D279 (U222's fallback Check: console only), D303. Lives in: requirements/screens.md › Projector; game-rules.md › The Quina del Desgraciat.

### D384 · A claim checked in the Desgraciat round keeps its sounds · 2026-11-29 · Active; as built
Answers U251 with (a): "U251 a". A claim checked in the Desgraciat round (D279's fallback) is on the console only (D383), and it still plays its sounds in the room: each revealed song's snippet, then the fanfare if it passes. Nothing changes in the engine.
By: the user. Source: the user's message of 29 Nov. Settles: U251. Lives in: requirements/show-and-music.md › The Check's sound.

### D385 · R3, the cloud key by one organizers' sign-in, as the orchestrator sees best · 2026-11-29 · Active
The user, asked for the OK to store the laptop's cloud access token as Worker secrets: "R3 you can decide what is best and do it. It's fine for me. Let me know what you end up doing". So the orchestrator builds R3 as the release plan has it (D382): the app opens one organizers' sign-in (the same login as Admin) in an ephemeral web session; a Worker endpoint behind that login hands back the existing laptop service token (stored as two Worker secrets, no new token made); the app keeps it in the Keychain and passes it to the supervisor, so no `.env.link` is needed; «Desvincula aquest portàtil…» in Settings removes it. The orchestrator reports what it built.
By: the user (the go), the orchestrator (the how). Source: the user's message of 29 Nov. Builds: D382. Lives in: requirements/operations.md › Setting up.

### D386 · The app icon: the ninos' disco ball as a ball of covers, on gold (the Mac app, the .dmg, the phone app) · 2026-11-29 · Active; amended by D422 (the Android icon's framing)
Answers U252 (options on https://claude.ai/code/artifact/a1908388-18bc-4f39-9592-7d78320b79b0) with (b): "I like B and C. I prefer B. But make that the disco ball is centered (the round ball in the center) and that the line on top should go all the way up (in the maskable). And in the badge, make the lines inside the ball a bit thicker. You can make the changes and use B, no more confirmation needed". So: brand/ninos/objects/objecte-bola-discoteca.svg as drawn, as a sticker (white rim) whose mirror tiles are the drum's cover colours, on gold with light rays, in macOS 26's layered finish; the ball centred, its hanger reaching the top edge, the badge's grid lines thicker. The Mac app and its .dmg take it (R7), and the phone app takes it for all five of its icon files.
By: the user. Source: the user's message of 29 Nov. Settles: U252. Lives in: requirements/operations.md › Setting up; apps/player's manifest.
The user, on the final: "B final LGTM. On the DMG also make a custom icon that is the normal MacOS DMG icon with our icon on it. No need for my approval". So the mounted disk's icon is macOS's standard disk-image icon with this icon on it (dmgbuild's badge_icon). Built in the phone app 29 Nov (b9ac6328).

### D387 · The final Phase keeps auto-advance as the presenters set it · 2026-11-29 · Active
The user's notes from testing the Mac app (F6): "I dont like that when a line or quina is about to land, it stops autoadvancing, because the presentor dosnt have any way to know auto advanced got disabled. moreover autoadvanced still shows as enabled. anyways, i think we can remove this feature. please check why it was added and before removing tell me if we should keep it or not." Asked, with R1-Q34's reason for it (so the player has time to notice and shout), the user answered "1 a": the final Phase no longer turns auto-advance off, and auto-advance stays as the presenters set it in every Phase. The console's «Avanç automàtic a la fase final» switch and the ring's manual-in-final state go; the ring's «Fase final» badge stays only for the Desgraciat's end (its last card standing, the finale's winner). Kept: a landing that probably completes a card still gets a slot about 50% longer, which keeps serving R1-Q34's reason, and the Desgraciat's stop when one card stands. `GameSettings.autoAdvanceFinal` was removed in 0.1.9 (e7b339cc): the cloud's journal check takes it as optional, so every stored journal still replays, and the cloud was deployed with that check (version 46155dc4) before the Mac app release that stops writing it (D65's order).
By: the user. Source: the user's message of 29 Nov. Supersedes: R1-Q34's first half (auto-advance off by default in the final Phase, with a switch to keep it on). Lives in: requirements/show-and-music.md › Auto-advance, Pace and Drift.

### D388 · No slip number: a winner is noted by the card's number · 2026-11-29 · Active
Answers U159 with (b), for the software. On «Número de butlleta (opcional)» after a passed Check (F10): "it already knows the card number. i expect that field to be there in the situations where we", then: "situation where we need it thinking about manual checks, but I think nothing like this exists. Check if it is possible to reach that UI without a card number being entered before. If none, you can delete it". None exists: every Winner comes from a Claim, and every Claim carries its card number (the claim pad's numbers, a Review's win by hand, the Desgraciat's last card standing, the finale's cue on a finalist entered by number, a reload replaying the claim), and the winner form shows it. So the slip goes from the software everywhere: the winner form and the winners list, the `winnerInfo` command, the journal's `winner.noted`, the projector state, the engine and the cloud's journal check. A winner is noted by the card's number, with an optional name and notes, and collects the prize by showing the card. Journals stored before still load (the slip dropped, never public). A console page from before this sends `slip` and the new engine refuses it, so the cloud's console and the Mac app are deployed together and open console tabs reloaded.
By: the user. Source: the user's message of 29 Nov. Answers: U159. Lives in: requirements/game-rules.md › Winners; requirements/screens.md › Console; GLOSSARY.md › Winner.

### D389 · The setup checklist lives in the Mac app's Comprovacions · 2026-11-29 · Active; amended by D453 (the wording) and D465 (one list); the reset kept (U254, D476)
The user (F1), on the console's «Preparació» list: "In console there's this list, shouldnt that be now in the mac app?" So the night's setup checklist (the hotspot's auto-off disabled, the hotspot phone on its charger, the tablet's Auto-Lock never, laptop and tablet tried on the real hotspot, the resume code noted at each Shuffle, the tablet's clicks not heard on open microphones) is the first section of the Mac app's Comprovacions, above the checks the app runs itself: six checkboxes ticked by hand, in the console's words and order, as the user quoted them. It left the console (the before panel and «Xuleta del pla B»); Admin's printed cheat sheet keeps its own «Abans de començar» list. The orchestrator's defaults, open as U254 and U253: the ticks are kept in the laptop's settings.json until the show is stopped, which unticks them all (a new Game comes after the evening's preparation and would wipe them); the list is informational, so an unticked item never blocks «Engegar el show», lights nothing and marks no pane; two items keep «menú ›» for the console's menu.
By: the user (the place); the orchestrator (the reset, the readiness, the wording; U253, U254). Source: the user's message of 29 Nov. Lives in: requirements/operations.md › Setting up.

### D390 · The console's main action and the Now ring · 2026-11-29 · Active; amended by D400 (the «+N s»), D454 (the compact strip), D467 (no state chip)
The user's notes from testing the Mac app:
- **The big button (F2, F22):** "the barrejar button should be where the next is, and be the recomendedaction (A button)"; "«Passa al descans» should also be in the main action on the right". «Barreja», while a round is introduced, and «Passa al descans», in a Bingo's or the last card standing's Celebration, are the cluster's big button in Següent's place and the default action (the Wii's A, the clicker, the Mac's media key); the left panels lose them. The last round's Celebration keeps «Acabar la nit» (D364); a Line's keeps «Següent».
- **The Spin's countdown is in the ring (F17):** "it should instead show the seconds in the now playing. and when the song is playing (not spinign yet), on the bottom right of the circular progress it should show the seconds the transition will last, lile "+7s", and when it starts the transition, the 7s move to the center of the circular progres and become the coutdown". So while a song plays in a round and no Spin runs, «+7 s» at the ring's bottom-right says how long the coming Spin will last; when the Spin starts it flies into the ring's centre and counts down to the landing (the spinning record goes); «Següent» shows no «N s per aterrar». As first built the «+N s» was the Pace's target (`pace.spinSec`), not the Spin a press plays, which the planner picked only at the press (seen in 0.1.4: «+11 s» before a 4.3 s Spin); D400 makes it the Spin the press then plays.
- **Less on «Ara sona» (F14, F15, F16, F21):** no «Girant · aterra en N s» chip ("unnecesary because the there's the countdown next to it"); no «Últim gir: …» ("is lying … anyways it is useless information"); no «Ara sona» or «Següent» labels on the song panels (kept for screen readers; the one-line «Ara sona» over the pads and the Check board keeps its label, U255); «Destapant» without «…», since the button animates its own dots.
By: the user. Source: the user's message of 29 Nov. Extends: D195, D364 (the main action in the big slot). Amends: D368 («Destapant…»). Lives in: requirements/screens.md › Console; requirements/show-and-music.md › The drum and the Landing.

### D391 · The claim pad and the console's forms · 2026-11-29 · Active; amended by D469 («Següent» greyed while a pad is open)
The user's notes from testing the Mac app:
- **No song lands while the claim pad is open (F8):** "When comnsole taps comprovar cartro and is entering the numbers, the songs should not keep advancing." The console holds the round in Aguanta, the existing Stay (nothing lands, the music at full volume, a Spin or Suspens in flight cancelled), not Parlem (D363: opening the pad doesn't turn Parlem on). «Torna a la quina» lets the pad's Aguanta go; a Parlem pressed since, or a Hold already on before the pad opened, stays. It asks for nothing in Parlem, Aguanta, Pausa, a Check or a Celebration.
- **The pad never asks the kind (F13):** "it shouldn ask for "QUI HA CANTAT?" because the app already knows if a linea was claimed before or not". Its heading says it: «Han cantat línia», «Han cantat quina», «Últim cartró dempeus». A Line until the round's Line is won, then a Bingo; in a Check, the prize of the card on screen; in a Line's Celebration, one more Line (the same landing shares the prize); in the Desgraciat, the last card standing. A Bingo on the very landing of the round's Line can't be claimed from the pad any more; it can after the next landing, since a full card stays full.
- **↵ under the 9 (F20):** "the add candicate should not be on the top right, it should be an enter button under the 9 key". The pad is a phone keypad, 1-2-3 / 4-5-6 / 7-8-9 / ⌫-0-↵; ↵ adds the typed number as a candidate, «+ Candidat» leaves the pad's top row, and «Torna a la quina» takes that row. The laptop's Enter stays «Comprovar» (U256).
- **Forms keep what's typed (F11):** ""Música de celebració" when i change it, it clears the rest of the form... please make sure this doesnt happen in other places as well". The cause was Svelte 5's writable deriveds, recalculated by every snapshot; the typed text is now the console's own, per claim. The sweep of every console form found only the winner form with it.
- **Autosave (F12):** "It should autosave, not save on click. this should be in as many places as possible in the console." The winner form and the device label save 700 ms after the last key, at once on leaving the field or on Enter, with «Desant…», «Desat» or «Sense connexió: es desarà quan torni» where «Desa» was. Kept on an explicit press, because they act at once or can't be undone: «Afegeix» (the cards in play: a half-typed «400-» would add the wrong cards), «Comprovar», «Començar final», plan B's resume, «Proves», «Acabar la nit».
By: the user. Source: the user's message of 29 Nov. Amends: D179, D363, D368 (the pad's rows). Lives in: requirements/screens.md › Console; requirements/game-rules.md › Claims; requirements/show-and-music.md › The presenters' actions.

### D392 · The drum at a Spin: it starts from the covers on screen, the title becomes the newest card, some Spins fake out · 2026-11-29 · Active; the fake-out's rule amended by D418
The user's notes from testing the Mac app:
- **The covers stay put at the start (F24):** "on the drumb, when a spin starts it replaces the covers. it should start with the same ones in the same positions visible on the start of the animation". The order and the solver are unchanged (D237: the same tiles and the same landing on every screen); only the picture keeps the old order until the landing's place has turned out of view, on the projector and the phones.
- **The title becomes the newest card (F3):** "when a spin starts the song on the title should animate to become the new card, ideally the album also would move, and the other card should also animate to their new positions. the title would be gone while spinning and when lands the new one shows up". From a Spin's (or a Suspense's) start the current song is the newest of the last 3: its words fly down from the title and its cover from the drum's window, and the other cards slide one place, the oldest leaving. No title shows until the landing, when the new one slams in; a cancelled Spin flies it back.
- **A last-second change (F4):** "I would like that the drumb sometimes makes a last second song change, like it passes out making it seem like the song about to land is one, but it corrects last moment, not always". A fake-out: the drum comes to rest on the card beside the song 1.2 s before the landing, lingers, then moves onto the song, at rest on it exactly at the landing time; the landing and the reveal never move, and its only sound is the drum's existing tick. The rule, the build agent's default taken by the orchestrator: decided from the Spin's public seed and the drum's card count, so every screen does the same; only on an even card count (never two Spins in a row); 30% with 60 or more cards left, rising to 70% at 28 or fewer; never with 5 or fewer, in a calm Spin or in a Suspense. About 1 Spin in 7 early in a round, 1 in 3 late.
By: the user; the fake-out's rates, the orchestrator (the build's default; the user may tune them). Source: the user's message of 29 Nov. Lives in: requirements/screens.md › Projector; requirements/show-and-music.md › The drum and the Landing; GLOSSARY.md › Fake-out.

### D393 · The projector fills every screen; the garland hangs in view · 2026-11-29 · Active
The user's notes from testing the Mac app:
- **The whole screen (F7):** "in projector, it doesnt make a good use of diferent screen sizes. the logos dont use full width, and the mask gradient on the edges is unecesary because should be all the screen". The scenes fill the screen on every shape, with no letterbox or pillarbox: the boards' 1440 × 1080 is scaled to the screen's height and the box is as wide as the screen (1728 at 16:10, 1920 at 16:9). What the boards put against an edge stays there, what they centre stays centred at its size (the doors' row with its QR, the Check's card, the finale's row), and what spans the board spans the screen (the drum's band, the garland's wings, the sticker walls, the last-3 row, the Shuffle's grid, the Break's timeline, the credits). Nothing fades at the screen's edges: the sticker walls lose their edge mask, and the credits fade only under their title.
- **The garland (F5):** "the light bulbs in presentator are a bit hidden, pull them down. maybe it is an issue with the screen ratios". It wasn't the ratio: the agreed boards hung the garland's hooks just off the screen's top, which cut the bulbs by the hooks. It now hangs from the screen's top edge, every bulb whole.
By: the user. Source: the user's message of 29 Nov. Builds on: D276 (its three formats, each now filled). Amends: D294, D297 (the garland's height). Lives in: requirements/screens.md › Projector.

### D394 · The Celebration on the plain stage: no drum, no ninos, its sponsors spread, the fanfare on «Celebrem!» · 2026-11-29 · Active; amended by D433 (a victory track with its own fanfare), D455 (the slide after a failed Check too)
The user (F9): "when the celebration screen shows in the projector it is caotic, and the fanfare and sounds didnt play at the moment i clicked celebrate. i think it may be because the background is swaped, we should not show any bg in the celebration screen, and when it ends we smoothly bring the next screen, in the case of a line: drum (slides down) and recently played (sliides up); in case of quina, whatever comes next. also in the celebration screen i dont want ninos, only sponsors. and try that they get more spread out, they tend to get as close as possible". So:
- **The plain stage:** the Celebration draws on the night sky with no drum behind it (D302 and D330's dimmed victory lap go) and no ninos; with motion, the scene before it goes at once under its flash, with nothing cross-fading behind.
- **Only the prize's sponsors, spread:** their stickers spread over the free space round the title instead of packing together: about a quarter of the free space covered, at least 48 px apart, on both sides of the title, whole on the screen, seeded so every screen of one shape draws the same, and laid out again if the screen changes shape.
- **Its end:** the next screen comes in from its edges. After a Line the drum slides down into its band and the last-3 row slides up; after a Quina the Break's timeline drops in, its countdown and price grow in and its sticker wall rises; at the night's end «Gràcies» drops in and the credits rise. Reduced motion fades.
- **The fanfare on the press:** the impact and the Clear fanfare sound on «Celebrem!» itself, measured 58 ms after the press (2058 ms before). The cause was the engine, which held them for the last card's 2 s plaque («Línia correcta!», D383). The plaque still shows, then the Celebration and its music. The build agent asked whether the Celebration screen should come at the press instead (no plaque); the user's own words, "the fanfare and sounds at the moment i clicked celebrate", ask for the sound, which this does, so it isn't a question.
By: the user. Source: the user's message of 29 Nov. Amends: R1-Q36 (the victory lap), D302, D330 (the drum behind), D287, D312 (packed → spread). Lives in: requirements/screens.md › Projector; requirements/show-and-music.md › The Celebration's music; GLOSSARY.md › Celebration.

### D395 · Every music track keeps its cover · 2026-11-29 · Active
The user (F23): "would be nice that also the break and pause songs had covers. (all songs should save the cover if avilable, even if unused)". The prep saves every music track's cover beside its audio, the picture in its file else its playlist's cover: the break and Pausa sets (all 87 tracks have one) and the Hold, intro, Celebration and throw tracks (4 of the 6 hold-folder tracks have one). The relay serves them, the state names the playing track's cover, and the console's «Ara sona» shows it for the break and Pausa sets (at the doors, in the Descans, in Pausa, at the end); a track without one keeps the music note. The projector's Break names no track (D333, D342), so nothing changes there. The covers reach the laptops after a prep run and a media push and pull.
By: the user. Source: the user's message of 29 Nov. Lives in: requirements/songs-and-cards.md › Song preparation; requirements/screens.md › Console.

### D396 · The Check keeps up with quick presses, on the projector and the console · 2026-11-29 · Active
The user's later notes from testing the Mac app (F25): "When doing a check, if presenter rapidly presses destapa, the song advances fine, but the check or fail animation does not resolve quickly." Each revealed song's ✓ or ✗ waited for its own snippet's end (about 2.5 s), so quick presses left the marks trailing the sound. Now a song's snippet ends at its own end or at the next song's reveal, whichever comes first: a press marks the song before it at once as the next one starts, so the card is never more than one song behind the presses, and the cue shows every mark and the result at once. The console's Check board follows the same rule. Spaced presses are as before. The engine wasn't the cause: it reveals and cues at once.
By: the user. Source: the user's message of 29 Nov. Lives in: requirements/screens.md › Projector (Claim and Check), Console (During a Check).

### D397 · The console's header counts the round's played songs · 2026-11-29 · Active; its Break clause superseded by D413 and D426
The user (F29): "in consolee would be usefull to show the played sounfs count". The header's round panel shows the count under the round's name («12 cançons»): in view on every console screen and in both orientations, next to the round it counts, so it needs no new place. It counts the round's landings (Enrere takes one off), in play, its Checks and Celebrations, and in the Break after it (that round's total); nothing at the doors, at a round's intro before its Shuffle, or after the night. Console only: the projector and the phones show no count, since nothing public may reveal how many songs are left. Estat's «Han sonat · N» stays.
By: the user. Source: the user's message of 29 Nov. Lives in: requirements/screens.md › Console.

### D398 · The Break's end: moved from the console; «1», then «ARA», on the projector · 2026-11-29 · Active; «ARA» kept (U265, D476); the console's controls amended by D411
The user (F31): "On the break screen, dont show "<1" simply "1" min. and when time runs out, we should show something special, i think we already agreed on it and is not coded. something like "Ara" inside the circle. and in console i should be able to edit the hour that the break will end, or to add/substract minutes."
- **The console moves the end:** −5, −1, +1 and +5 beside «Compte enrere orientatiu», and «Acaba a les» with the end on the 12-hour clock (hour, minutes, am/pm), which also picks an exact time. Each press or pick sends at once (an explicit press, D391). Once the Break has run over, a later end counts from now (+1 is a minute from now); an earlier end never goes before now; a clock time takes the moment nearest the current end, so past midnight is tomorrow. The engine takes a new command, `intervalEnd`, only in the Break, after its start and within 3 hours: the projector's, the phones' and the consoles' countdowns and the «Tornem en dos minuts» cue follow it at once, a plan pushed later keeps it, and the next Break starts on the plan's own length. It is journaled (`interval.end`) and a restarted show restores it; the cloud must be deployed before an engine that writes it.
- **The projector's countdown:** whole minutes rounded up all the way, so the last minute reads «1», never «<1» (the before-the-night chip likewise: «Comencem d'aquí a un minut»). A moved end shows at once.
- **When the time runs out:** nothing had been agreed (the decision log, screens.md, the Break's boards and ANIMATIONS.md say nothing of the ring's end). The orchestrator's default, open as U265: the ring reads «ARA», its arc empty, and breathes calmly until the round's intro starts (still with reduced motion).
By: the user; «ARA»'s look, the orchestrator (U265). Source: the user's message of 29 Nov. Lives in: requirements/screens.md › Projector (Interval), Console (During the Interval); requirements/show-and-music.md › The Interval and the throw breaks.

### D399 · Parlem in the Break ducks the Break's music; Aguanta stays refused there · 2026-11-29 · Active; amended by D459 (the doors and the end too), D561 (the set plays on)
The user (F32): "In break parlem button doesnt work, it doesnt do anything". The scene rules refused Parlem in the Break, so a tap (and the remote's − / +) sent nothing, while the button still looked usable because holding it could enter Pausa; no decision said Parlem must not act there. Now, as GLOSSARY › Hold has it and as a Celebration's Parlem does (D117), Parlem in the Break only ducks the Break's music, on Parlem's slider, and a tap again brings it back. It ducks whichever set plays (the break set, or Pausa's set when the presenters picked it, D228) and holds through a set picked, a slider moved, a Pausa ended and the safety net's restart; each Break starts without it. Aguanta stays refused in the Break: nothing lands there and its music already plays at full volume. The doors and the end screen still refuse Parlem (U266).
By: the user. Source: the user's message of 29 Nov. Lives in: requirements/show-and-music.md › The presenters' actions; requirements/screens.md › Console.

### D400 · The «+N s» is the Spin the press then plays · 2026-11-29 · Active
D390's «+N s» (F17: "the seconds the transition will last") showed the Pace's target, `pace.spinSec`, because the planner picked the transition only at the press: in 0.1.4 «+11 s» came before a 4.3 s Spin. So the engine draws the next transition's seed once, ahead, and at every tick plans the coming Spin as the press would, with the same seed; the state carries it (`comingSpin`: the press time and where it lands, for auto-advance's press or for a press now, whose landing moves on as the song plays). The console's «+N s» reads it from its press, rounded up as the countdown counts, and shows nothing until the engine has planned it. Which transitions are picked and how they sound are unchanged (D298); only when the seed is drawn moved. Seen on the Node host: 8 presses by hand and 5 auto-advanced Spins, each «+N s» the number its countdown started from. Left as it is: during the Spin the ring's fill still spans the Pace's target, so the fill can start partly empty or full while the number is right.
By: the user (F17's rule); the orchestrator (the how, on the build agent's report). Source: the user's message of 29 Nov; the build agent's report of 29 Nov. Amends: D390. Lives in: requirements/screens.md › Console.

### D401 · Ordering from the tables: a separate app, comandes, called by quina's player app · 2026-11-29 · Active; being built (D440 lifted «design first» for ordering); amended by D538 («Avisa'm» in Ajustos)
The organizers' request of 27 Nov (until now in ideas.md), the user on 29 Nov: "i want to build a separate app, that quina-musical connects to via a gRPC or fully typed rest api", for "this year", the night of 27 Dec 2026. **comandes** is its own repo and stack (github.com/barrakudesbegur/comandes), for every Barrakudes event, designed by the session comandes-98; its decisions are in its GLOSSARY.md and docs/adr, its spec in docs/spec. Its API is REST with OpenAPI 3.1 (its ADR 0002), with a typed TS client, SSE and webhooks. quina's part:
- **The player's ordering screens live in quina's player app** (the user's (a)): the menu, the cart and checkout, and the player's orders, calling comandes's API.
- **Players stay anonymous:** a per-event customer token kept on the phone, in localStorage plus a cookie copy. No account.
- **Paying from the phone:** Stripe's Express Checkout Element (Apple Pay, Google Pay) with a card form on the same page, on the Barrakudes association's Stripe account, with no redirect.
- **Push for orders:** quina's cloud sends it with quina's own key, acting on comandes's webhooks; comandes never pushes to the player app. It shares its setup with U194's push, which stays open.
- **The two corner buttons** become one for orders and one for the game's info, with the prizes and the schedule inside (the user's idea of 27 Nov, now planned).
- **Design first:** boards for the user before any code.
- **Still open:** how cards bought through comandes reach the cards in play. Until the user decides, the tech keeps entering the ranges (D234).
By: the user (to quina-musical-f4); the API's shape is comandes-98's. Source: the user's messages of 27 and 29 Nov; comandes's docs/spec (30 Nov). Amends: D73 (the corner buttons, once built). Lives in: requirements/screens.md › Player app (Ordering); requirements/operations.md › Ordering through comandes; event.md › Money.

### D402 · The table link: `quina.barrakudesbegur.org/26/t/<label>` · 2026-11-30 · Superseded by D406
The user's pick of 30 Nov. Relayed by comandes-98, the user: "we will make another type of qr, it has the table as arguments and saves it in the player data on browser (he can edit it in settings), and it is pre-selected when placing orders." The table has its own path (`/t/`), so a numeric label is never read as a card (`/26/123`). A label is short free text and may hold emojis (comandes's Table). The phone keeps it with the player's data, Ajustos edits it, and an order preselects it. The 3D-printed corn-seed bowls with the table's QR are only an idea, with no print deadline.
By: the user. Source: the user's message of 30 Nov; comandes-98's relay of 30 Nov. Implements: D401. Lives in: requirements/screens.md › Player app (Ordering); requirements/songs-and-cards.md › The printed QR; GLOSSARY.md (Table link).

### D403 · Cards are off sale while a round of their type is played · 2026-11-30 · Active; amended by D495 (the menu's order) and D496 (players only; staff sell any time)
The user, 30 Nov: "cards cannot be sold during rounds (exept if the card type is from a different round)". The reading of it (quina-musical-f4's, sent to comandes-98): while a round is being played, the card type that plays it can't be sold; another type can; between rounds, a type sells at the coming round's price (D61). With D192's order (Quines 1–5, the Desgraciat, the Descans, Quines 6–10, the Especial):
- during Quina 3, normal cards are off sale and special cards sell at 5 €;
- during the Desgraciat, special cards are off sale and normal cards sell at 7.50 € (Quina 6's price);
- normal cards stop after Quina 10 (off sale during it, and no regular round is left after it); special cards stop once the Especial starts.
quina's cloud sets each card entry's price and availability in comandes (D401, D404), so ordered cards follow the same rule. **It covers every sale, not only orders:** paper cards at the bar and between the tables follow it too (the user's "yes", 30 Nov, when asked).
By: the user; the reading quina-musical-f4's, its scope confirmed by the user. Source: the user's message of 30 Nov. Amends: D71 ("at the start, and during it"). Lives in: event.md › The cards (Sales); requirements/songs-and-cards.md › Prices.

### D404 · comandes's dates, and the tech rehearsal on Tue 22 Dec on a separate «Assaig» event · 2026-11-30 · Amended by D605 (no rehearsal on 22 Dec: it was the online one of 17 Dec)
Relayed by comandes-98 on 30 Nov; the user: "I don't care about the dates, I will adjust later, those are fine."
- **Mon 14 Dec:** comandes's API spec frozen; quina builds against a mock of it.
- **Thu 17 Dec:** comandes's staging runs in Stripe test mode, for development and quina's end-to-end tests.
- **Tue 22 Dec:** the joint tech rehearsal of quina and comandes, on the real comandes server in Stripe live mode, on a separate «Assaig» event. Its small real payments are refunded afterwards.
So quina's setup data names the comandes event and its two card entries («Cartró normal», «Cartró especial») per Game: the rehearsal's Game points at «Assaig», the night's at the Quina's event. The tech rehearsal now has a date, tentative; the presenters' rehearsal stays as D82 says.
By: the user. Source: comandes-98's relay of 30 Nov. Amends: D82 ("no fixed dates", for the tech rehearsal). Lives in: docs/timeline.md; requirements/operations.md › Rehearsals, Ordering through comandes.

### D405 · Apple Pay's domain file is served from quina's Worker now · 2026-11-30 · Active; built (70e14fb9, live as version 88109992), Stripe's re-verify is the user's
The user's pick of 30 Nov: quina's Worker serves Apple's domain-association file (`/.well-known/apple-developer-merchantid-domain-association`) now, so Apple Pay works on `quina.barrakudesbegur.org`, which is registered with Stripe as a payment-method domain. On 30 Nov the address returned index.html, so Apple Pay is verified again in Stripe once the file is served. quina-dev was retired on 29 Nov (D337), so only the QR domain is registered.
By: the user (to quina-musical-f4). Source: the user's message of 30 Nov. Implements: D401 (paying). Lives in: requirements/operations.md › Ordering through comandes.

### D406 · The table link carries comandes's table id, not its label · 2026-11-30 · Active; built (5e7a95bc, 7cdeffd9), live since 9a924757; on the venue map since 32db2e50
The user, correcting D402 on 30 Nov: "The table link /26/t/<label> this is wrong. we should use the table id. labels can change and an id is short and ascii". So:
- the table link is `quina.barrakudesbegur.org/26/t/<tableId>`, with comandes's table id, for example `/26/t/k7m2q`;
- the phone saves the table id, and shows the table's label from comandes's table list;
- the player changes the table in Ajustos by picking from that list;
- an order sends the table id: a delivery is `handover: { kind: "delivery", tableId }`, or `{ kind: "delivery", place }` for free text. comandes keeps the label the order had when placed.
The path stays `/t/`, so the link is never read as a card (`/26/123`). A label is still short free text that may hold emojis (comandes's Table), but it's only what the phone shows, never the link. **The id, as comandes-98 settled it (30 Nov):** 5 lowercase Crockford base32 characters with no i, l, o or u, such as `k7m2q`, with no prefix. It's unique within an event and kept when the venue map is copied, so the QRs printed for the Quina also work at the «Assaig» rehearsal and at later events that copy the map. Labels can change; ids never do. The list is comandes's `GET /events/{id}/tables` (`{ id, label, areaId }`): the phone shows the label from it, and Ajustos picks from it.
By: the user; the id's shape comandes-98's. Source: the user's message of 30 Nov; comandes-98's relay of 30 Nov. Supersedes: D402. Lives in: requirements/screens.md › Player app (Ordering); requirements/songs-and-cards.md › The printed QR; GLOSSARY.md (Table link).

### D407 · «Llançament» and the storm rise slowly, and the music under them always ducks · 2026-11-30 · Active; the lengths kept (U269, D476)
The user's notes from testing the Mac app 0.1.5 (F33): "The llancament and storm should fade in the volume slower, not so sudden." Both reached full volume 0.15 s after the tap. Now «Llançament» rises over 4 s and the corn-seed storm over 3 s, on a squared curve (−24 dB a quarter of the way, −12 dB halfway, −5 dB at three quarters), and the scene's music fades out under the song over the same time (it took 1.5 s), coming back over 3 s as before. A tap's resume rises the same way; a resume out of Pausa takes Pausa's own 1.5 s. Why these lengths: the throw starts 16 s before its drop, so at 4 s it is at full volume about 12 s before it; the storm starts at the drop, so at 3 s it is up within the drop's first phrase. Found while checking it, and fixed: the doors' music didn't duck at all under a throw at the doors, and a throw song that ended while Pausa held it (Next out of Pausa, Panic, the Game's end) left the music at −80 dB.
By: the user; the lengths, the build agent's (U269). Source: the user's message of 30 Nov. Amends: D138 ("at full volume"). Lives in: requirements/show-and-music.md › Music for each moment.

### D408 · «Següent» plays the next song during Aguanta, and ends it · 2026-11-30 · Active; another console's «Següent» while the remote holds B kept (U268, D476); amended by D469 (an open pad)
The user (F41): "when aguanta is enabled, i should still be able to press seguent button in the ui, and it disables aguanta. aguanta stops the auto-advance, not the manual advance. be careful with the wii A+B gesture, it should not be afected". So Aguanta (Stay) stops only the auto-advance. The console's «Següent» stays enabled; a press ends Aguanta and its phrase loop and starts the Spin a press in play would, and the auto-advance runs again after the landing, as «Següent» already ends Parlem (D142). Still refused: during a Suspense, and in a Check. The remote is unchanged: with B held, A only ever enters the Suspens. The build's reading of "be careful with the wii A+B gesture": the default action (the Wii's A alone, the laptop's → and PageDown, the Mac's ⏭) still waits through Aguanta; only the screen's button advances. D234's lock is unchanged: «Següent» is no two-level button's, so a console's «Següent» advances while the remote holds B, and the remote's Aguanta off at B's release is then refused quietly (U268).
By: the user; the default action and the lock, the build agents' reading. Source: the user's message of 30 Nov. Amends: D133, D142 ("«Següent» is disabled during Aguanta"). Lives in: requirements/show-and-music.md › The presenters' actions; GLOSSARY.md › Stay.

### D409 · The Hold's time is in its button: no «En espera» panel, no «Reprèn» · 2026-11-30 · Active; amended by D467 (no chip) and D468 (the time after a failed Check)
The user (F39, F39b): "Delete this panel: «En espera / Els presentadors parlen / des de fa 2:19 / Reprèn» and put the past time inside the parlem button (without making layout shift, position absolute)"; "when aguanta is enabled it shows the "En espera" panel and it is wrong, do like we said earlier, remove that panel and put the time in the button." The panel goes, for Parlem and for Aguanta. While a Hold is on in play, its button shows how long it has been on («0:14») in a small pill in its top-left corner, placed so nothing moves; not while its second level is on (Pausa and Suspens have their own time). A Check's, a Celebration's and the Break's Parlem show no time: the state has no start time for them. «Reprèn» went with the panel: a tap on the active Parlem or Aguanta ends the Hold, and with no song playing (the fail music after a failed Check's cue, D347) «Següent» starts the next song, so the ring and «Ara sona» say «prem «Següent»».
By: the user. Source: the user's message of 30 Nov. Amends: D347 («Reprèn»), D133 (how a Hold shows it's on). Lives in: requirements/show-and-music.md › The presenters' actions, Hold music and the Check's sound; requirements/screens.md › Console.

### D410 · No orange ring on the console's big buttons; every button's words balanced · 2026-11-30 · Active
The user (F35): "I dont like that the recommended action has a ring arround. the recomended action design pattern we made was for then there are multiple options to know the recomended onw, not to use in the big buttons on the console, those bug buttons dont count." A big button that is the default action gets only its A badge (while a remote is connected), never the ring: «Següent», «Barreja», «Passa al descans», «Introducció», «Celebrem!», the Check's «Destapa» and cues, the pads' «Comprovar» and «Començar final». The orange ring stays only where A picks one control among several: a panel's button that A presses instead of the big one («Acaba la pausa», «Comprovar #57»). A cue's own ring (gold, red) stays, and what A, → and ⏭ send is unchanged. And (F36): "make sure all buttons with centered text use text-balance": one rule in the design system's base styles, so every app's buttons balance their lines; text lined up at the start keeps its own wrapping.
By: the user. Source: the user's message of 30 Nov. Amends: D213 (where the "recommended" ring goes). Lives in: requirements/screens.md › Console; packages/ui (R6, R11).

### D411 · The console in the Break · 2026-11-30 · Active; amended by D464 (no tab bar) and D466 (no notes), D568 (⏮ ⏭; U289 answered (a)), D579 (taller «Anunci» and «Llançament»)
The user's notes on the console during a Break (F46–F55):
- **«Ara sona» (F48, F49):** "Some songs still dont show cover, for example when playing llancament the pont aeri cover doesnt show"; "the name and artist max 1 line, and elipsis; remove this "Música del descans · cançó 10 de 50 · el llançament, aturat a 0:00"; salta canco can be just a button, and at the right of the pool selector, not over it; salta canco, when clicked should: show some indication while the transition is happening; the cover should crossfade (opacity effect)". The throw song's cover shows while «Llançament» or «Tempesta» plays (the state now carries it); the title and the artist are one line each, cut with an ellipsis; no line names the set, the track's number or a stopped throw. «Salta la cançó» is a plain button at the right of «Descans | Pausa» (both go under the song where the panel is narrow), busy from the press until the next track takes over (15 s at most), its dots in its icon's place so it never changes size. The cover crossfades over 400 ms.
- **The time (F50, F51):** "Split the current descans panel in 2: the time management (small height), and the same panel as shown in the next screen"; ""Acaba a les" should use native date time selector, styled for our app. and the buttons should be in this order: -5 -1 [input] +1 +5; show a circular progress with the remaining minutes at the right, like in the projector, but smaller. when 0min, shows "ara" as well." One short row: −5 −1 [«Acaba a les», the device's own time field in the design system's field look] +1 +5, and at its right a 64 px ring with the minutes left, counted as the projector's («1» in the last minute, «Ara» breathing once the time is up). The 12-hour selects, «Compte enrere orientatiu» and the overrun line go.
- **The prizes (F53):** "the descans panel should have the prizes directly, no titles and no other info": the next round's Line and Quina tickets alone, the same panel as at its intro. A long list fades out at its edge and never shrinks below 6rem.
- **The throw buttons (F46):** "the llancament and storm buttons dont need to show a player": no time bar, drop mark or length, wherever they show.
- **The tabs (F54):** "the bottom panel tabs shouls all exept the effects be disabled, and collapsed": only Efectes can be chosen; the others are faded and the bar collapses to icons (U275).
- **The cluster (F55):** "The parlem and llancament move side to side and shorter height. where the parlem and aguanta buttons are: put the effects panel." Parlem and «Llançament» side by side and short, the Efectes pads below, then the big button. No Aguanta (D399), Enrere or Comprovar.
- **The big button (F47):** "Rename "Comenca la quina" for "Introduccio seguent quina". make the "seguent quina" part below and with sligtly smaller, as a subtitle, maybe the beneric button can have it as a new prop, check if maybe we already do something similar". The similar thing was the two-level button's subtitle («Tempesta» / «de blat de moro»), so the design system's Button gets the same subtitle: «Introducció» / «següent quina». Its note «primer anuncieu els premis» goes, since the intro's «Barreja» already says «quan hàgiu anunciat els premis» (U279).
The doors keep their layout (D195).
By: the user; the note dropped, the build agent's (U279). Source: the user's message of 30 Nov. Amends: D195 (the Break's cluster and big button), D398 (the console's end controls). Lives in: requirements/screens.md › Console (During the Interval).

### D412 · The next round's intro and its Shuffle on the console; Enrere goes back to the Break · 2026-11-30 · Active
The user, at the next round's intro (F56–F59): "The enrere button should be enabled and when holded, goes back to the break."; "Remove this text "Quina 4\n Premis per anunciar""; "The bottom left panel with thabs is removed, we dont need it in this moment. and the premis panel becomes larger."; "The big buttons on the right need changes: all disabled buttons are removed; The parlem button is gone; we make a hold button for pause, where comprovar cartro button is; in the space where there are now the parlem and aguanta: the effects". And during the Shuffle (F60): "the screen should be the same a after the barrega. this should not be a diferent".
- **Enrere back to the Break:** at a round's intro that came out of a Break, before its Shuffle, Enrere (held) returns to that Break as it was: its start (so its countdown and the «Tornem en dos minuts» cue), the end the presenters set (D398) and its music set (D228). The intro's voice stops; the round's prizes stay revealed, since the phones have seen them. It is journaled, so it also works after a restart at the intro. Round 1's intro (from the doors) and a round whose Shuffle is drawn have no Enrere.
- **The intro's screen:** the prizes alone and larger, with no «Quina 4 / Premis per anunciar» heading and no tabs; the cluster is Enrere and a held Pausa (where «Comprovar» was; while Pausa is on, «Acaba la pausa» there, a tap), the Efectes pads, then «Barreja». No Parlem, Aguanta or Comprovar.
- **The Shuffle:** from «Barreja» until the first song the console is the play screen («Ara sona» with its ring, the next song, Ritme, the tabs, the play cluster); the round's start panel and its «Barrejant… 7 s» lines go. The projector still draws the Shuffle.
By: the user. Source: the user's message of 30 Nov. Builds on: D390 («Barreja» as the intro's big button). Lives in: requirements/screens.md › Console; requirements/show-and-music.md › The presenters' actions; GLOSSARY.md › Back.

### D413 · Between rounds, the header names only the coming round · 2026-11-30 · Active; amended by D437 (the engine models it)
The user (F52, F67): "On the top left panel, where the quina name and thermometer is: Show the upcoming quina, not the previous"; then "in the break: on top left panel, the thermometer and played songs dont make sense, remove them. i will later think what to put in that panel, for now just the upcoming quina name larger fotn size." In the Break the header's round panel shows only the next round's name (its kind from the plan: «Quina 4», «Desgraciat»…), a size larger, with no Heat meter and no played count; the same at that round's intro before its Shuffle, which the user counts as part of the Break ("In the break, while in the next quina intro"). From the Shuffle on: the round, its meter and «0 cançons», as in play. What else the panel shows there is the user's to think about. The engine still reports the ended round between rounds; D426 models that.
By: the user. Source: the user's message of 30 Nov. Supersedes: D397's Break clause ("in the Break after it (that round's total)"). Lives in: requirements/screens.md › Console.

### D414 · The console's tabs: Premis, Futur, Cerca, Estat and a steady tab bar · 2026-11-30 · Active; the printed claim rules kept (D461)
The user's notes on the tab panel:
- **Premis (F34):** "Remove "NORMES PER CANTAR"". The tab keeps the prizes, «Revelar premis» and the special round's rules. The claim rules stay on Admin's printed cheat sheet (U271) and in its rules editor.
- **Futur (F37, F44):** "only show the switch without visible label nor icon. Remove this text "Qui pot guanyar i les cançons que vindran, en ordre. Amagat perquè també us agafi per sorpresa.""; ""Primera línia CONFIRMADA" confirmada overflows, better use an icon. and when "D'AQUÍ A 14", simply put the number". The switch is its track alone (its label still its accessible name), the hidden Futur is «Mirar el futur» alone, a confirmed Line is a ✓ in a green disc, and the distances are bare numbers («14», «1» for the next song), spoken in full.
- **Cerca (F38):** "the song/card selector should be at the right of the search query input". «Cançons / Cartró» moves off the tab into the panel, at the search box's right, with the box's label above it so the switch stays put when the mode changes; on a narrow Cerca (the phone) it shows its icons only.
- **Estat (F45):** "the title is too long. rotate it to be more like a bar chart. on the x axis Just the number of Falta, and in the y the amount. avobe every bar the count. y shows full range: quina 0..12, linea 0..4 (+4 doesnt make sense in linea of 4)." A column chart: along the bottom every number of songs missing, 0–4 for the Line and 0–12 for the Quina (no «4+»), each bar as tall as its cards with the count above it, titled «Falten per a línia» or «per a quina». The heat colours stay as a second cue.
- **The tab bar (F40):** "when i press the tab from the tab panel in console, it jitters because the height changes during the animation. it should stay the same. and the tab on the left should have a bit more padding, now it is haging on the corner radius." The bar is always the chosen tab's height, so the panel never moves, and its insets are 16 px at both ends.
By: the user. Source: the user's message of 30 Nov. Amends: D187 (Cerca's switch on the tab), D170 (Estat's histogram). Lives in: requirements/screens.md › Console, Cheat sheet.

### D415 · The Check's claimed cards per kind; the console's smart keypads; «Torna a la quina» · 2026-11-30 · Active; amended by D434 («Torna a la quina» in the compact layout)
- **«Cartrons cantats» (F64):** "when checking a quina, it shows the one we checked on the line. linea and quina are diferent checks, card cannot be counted together". The strip, its counts and its «1 de 2» cover only the claims of the Check's own kind and round.
- **Smart keypads (F43):** "the card number input keypad in console (everywhere), should be like the one in the app that disables the buttons that dont lead to a valid card number". The claim pad, the finalists' pad and Cerca's card keypad use the phone's rule, now in the design system: a digit that can't lead to a printed card's number is disabled, and so is ⌫ with nothing typed; the laptop's keyboard types nothing for a disabled key.
- **«Torna a la quina» (F42):** ""torna a la quina" button inside check has tiny text." On the claim pad and the finalists' pad its words are the size of the top-row buttons it stands in for (30 px on the tablet, was 22).
By: the user. Source: the user's message of 30 Nov. Lives in: requirements/screens.md › Console.

### D416 · The header's links panel hugs its chips, in CSS; Pretext is not adopted · 2026-11-30 · Active; amended by D460 (the upright Drift pill)
The user (F68): "there is a empty space between the pills and the menu button, wich looks bad. make it snug better. pretext library may be useful, and we could use it in other places (that we need to add a box arround a text that may have multiple lines) if it is a good candidate". The gap (53–121 px in landscape; overlapping chips with the tablet upright) came from the header's third column being a share of the width. It is now as wide as its chips and the menu, the menu 8 px after them, with room for a three-digit phones count so it never resizes; where the panels stack (under 48rem) the chips share the panel's width. **Pretext (@chenglou/pretext) is not adopted:** it measured our strings exactly in both engines, but the pills needed no measuring, and a box that must hug wrapped lines gets the same widths from `text-wrap: balance` plus the browser's widest line (a Range), with no 41 KB dependency, no canvas font string kept in step with the tokens, and the CSS text features Pretext lacks (text-transform, tabular numbers, hyphens, balance). It would pay off only for many boxes per frame or text laid out before it's on the page, which the screens don't have.
By: the user (the gap); the orchestrator, on the build agent's evaluation (Pretext). Source: the user's message of 30 Nov; the build agent's report of 30 Nov. Lives in: requirements/screens.md › Console.

### D417 · «Final a l'escenari» has two sizes · 2026-11-30 · Active
The user (F75): "I changed my mind about the grow. i want it to grow only when it becomes recomended (10 or less), and has the same size (so it has 2 sizes only, not a range). when grown, the icon should keep the original size". The Desgraciat's claim slot keeps its usual size while more than 10 cards stand. At 10 or fewer it grows in one step (250 ms) as it becomes the recommended action (its gold ring, «Recomanat»), its words larger on two lines and the podium icon at its usual size. The middle step (grown from 20) and its «en queden N» note go.
By: the user. Source: the user's message of 30 Nov. Amends: D167, D184 ("grows as fewer stand, up to a limit"). Lives in: requirements/game-rules.md › The Quina del Desgraciat.

### D418 · The fake-out by Phase: 10 %, 20 %, 35 %, 50 % · 2026-11-30 · Active; independent draws kept (U274, D476)
The user (F61): "Make that the drum doing a last second change happens more often the more temperature there is in the quina, maybe do it by segments, i want that in final it has 50% chance. tell me the % and segments you use." The segments are the round's Phase as the Spin starts: 10 % early, 20 % mid, 35 % late, 50 % in the final Phase, each Spin drawn on its own. They follow the transitions' rule (light early, growing with the Phase), the final being the user's 50 %. On the 2026 cards a round with a Line and a Quina (about 50 Spins) has about 10 fake-outs: 3 of about 28 early Spins, 2 of 9 mid, 3 of 9 late, 2 of 4 final. D392's "never two in a row" (its even-card-count rule) goes: it would hold the final to 25 %, or to a third with a no-repeat rule (U274). Never with 5 or fewer cards, in a calm Spin or in a Suspense, as before. The Phase stays secret: the engine draws the fake-out from the Spin's private plan seed and the Phase, never the public seed, and the Spin carries only the outcome (the decoy's side), so every screen fakes out together and none can tell the Phase. Online phones fake out with the projector since the cloud carrying the field was deployed (4e559116, 30 Nov).
By: the user; the rates and the independent draws, the build agent's (U274). Source: the user's message of 30 Nov. Amends: D392 (the fake-out's rule). Lives in: requirements/show-and-music.md › The drum and the Landing; requirements/screens.md › Projector.

### D419 · The projector's played cards: bigger words; the oldest pushed off to the right · 2026-11-30 · Active
- **F62:** "the song title and artist in the projector that are on the bottom cards, can have a slightly bigger font size". The last-3 row's tiles fit their words with the title's own rule (D344): the title from 36 px down to a 32 px floor, then two balanced lines (it was 30 px, two lines cut with «…»), the artist from 26 px down to 23 (it was 22, one line with «…»); never «…» and never a broken word, and the tiles keep their height. Measured on the 77 songs: at 16:9, 68 titles fit at 36 px on one line; at 4:3 only two go under the floor. A tile whose cover is missing gives its column to the words.
- **F71:** "the out animation for the 3rd last played song in the projecror is not what i want, i want it to simply move to the right, no opacity change, it simply goes off screen and disapears there". The tile pushed out of the row moves right with the row's own slide (650 ms), at its opacity in the row, until it is past the screen's right edge, and goes there. With reduced motion it fades where it stands.
By: the user. Source: the user's message of 30 Nov. Extends: D344 (to the played cards). Lives in: requirements/screens.md › Projector.

### D420 · The round leaves the projector as it comes back, backwards · 2026-11-30 · Active; at the Check's start, kept (U277, D476)
The user (F65): "same way we made a smooth animation to show the projector elements after the celebration, we should also do an animation for when they hide and celebration comes. same animation in reverse". In a regular round a Check always comes between play and a Celebration, so the round leaves as the Check starts (and, in the Desgraciat's finale, as its Celebration starts): the drum slides up out of its band (700 ms), the last-3 row slides down off the bottom at full opacity (600 ms), and the plate, the title and the garland fade where they stand, all accelerating out; the round's screen is gone at 760 ms. The Check or the Celebration comes in at once over it, its flash, slam, stickers and fanfare at their times. After a failed Check or at a new Shuffle the drum is put back in place under its band's cover. With reduced motion it never plays.
By: the user; when it plays, the build agent's (U277). Source: the user's message of 30 Nov. Extends: D394 (the Celebration's end). Lives in: requirements/screens.md › Projector.

### D421 · The projector's look: no flames with the party colours, a larger Break ring, a sky with no grid · 2026-11-30 · Active; no flames on the phone either (U278, D476)
- **F66:** "When light bulbs show the rainbow effect in celebration, remove the fire because doesnt look good with that effect". The garland keeps its flames only in the Heat's own very-hot pattern; the Celebration's rainbow and the phone's your-song rainbow (the same colours) never burn (U278).
- **F69:** "the circular progress and time remaining count in projector during break can be made larger, there's space. maybe 50% larger". × 1.31, the most that fits: the box is always 1080 px high and the room between the timeline and the sticker wall is 479 px, so the ring goes from 336 to 440 px with about 15 px clear above and below (313 px on a 1024 × 768 screen); its minutes, unit, clock time and «ARA» scale with it.
- **F63:** "the background we use for stars is too small, make it dynamic or larger so the pattern is not so clearly visible". The stars stood in rows (one per 120 px square, one per 76). Each sky layer is now a tile of stars scattered at random, seeded so every projector and phone draws the same sky, in tiles of different prime sizes so it never visibly repeats; the dots, their brightness and their number per area are the old ones. The tiles are inline in the tokens: nothing to fetch, nothing per frame.
By: the user; the ring's × 1.31, measured by the build agent. Source: the user's message of 30 Nov. Lives in: requirements/screens.md › Projector; packages/ui (tokens).

### D422 · The phone app's Android icon: the ball at Material's circle keyline · 2026-11-30 · Active; the size kept (U272, D476)
The user (F70): "The maskable icon needs to be zoomed in, so the ball, has the same size as the other apps that have a circle in the icon (for example watch app circle)", then "i meant android icon". Only the maskable icon changes (the app icon, the apple-touch and the «any» icons stay): the ball's white edge goes from 39 dp to 52 dp of the 72 dp a launcher shows, Material's circle keyline (Chrome's circle is 49.5 dp, Clock's 54 dp), all of it inside the 66 dp safe zone, its hanger still to the top edge; the two loose sparkles go. The Pixel Watch's face is 37 dp, Material's small keyline (U272). The pixel change is 9.65 %, under Chrome's 11 %, so an installed Android app should take it silently at its next manifest check.
By: the user; the 52 dp keyline, the build agent's reading (U272). Source: the user's messages of 30 Nov. Amends: D386 (the maskable's framing). Lives in: requirements/screens.md › Player app; apps/player/README.md.

### D423 · Workers Paid for December, back to Free after the night · 2026-11-30 · Superseded by D424
At 00:00 UTC on 30 Nov the GameRoom's usage counter looped on its own save: 514,324 rows written in 15 minutes, five times the Free plan's 100,000 a day, so the room refused every request until the reset at 00:00 UTC on 1 Dec and phones showed nothing (fixed in 730bb9de, live as a45b7f53). The user: "can we have some safety net that prevents something similar from happening again? and also maybe doing a review to fins other places that may make similar errors". Asked "Workers Paid for December? (a) Yes, and downgrade after the night. (b) Stay on Free", the user answered "q1 a" (quina-musical-4b's recommendation: on Workers Paid a runaway bills instead of shutting the room, and 50 million rows written a month are included). Later the same day the user changed it (D424).
By: the user (to quina-musical-4b). Source: the user's messages of 30 Nov. Lives in: requirements/operations.md › The free tier (as D424 has it).

### D424 · No Workers Paid for now: upgrade when the free tier stops being enough · 2026-11-30 · Superseded by D442
The user, to the ordering session (quina-musical-f4) on the morning of 30 Nov: "I will pay $5 a month for Workers Paid whenever the free tier is not enough, not needed for now". So the cloud stays on the Free plan and the «Free plan only» guard-rail stays (team.md); the upgrade waits until the free tier stops being enough, as R2-Q1b has it. A fact to keep in mind (seen live on 30 Nov): on the Free plan, once a day's rows written are spent, Cloudflare refuses the room's reads too, so the whole GameRoom (phones, remote consoles, the link) stays down until 00:00 UTC (01:00 in Catalonia in winter); only Workers Paid prevents that. So the protection is the write breaker and the write-budget test (D425) and the clients' retry and polling fixes from the cloud review (0.1.7). Later the same day the user moved the account to Workers Paid (D442).
By: the user. Source: the user's message to quina-musical-f4 of 30 Nov, relayed by the orchestrator. Supersedes: D423. Lives in: requirements/operations.md › The free tier.

### D425 · No outside watchdog: the write breaker and the write-budget test · 2026-11-30 · Active; built (c9be04f8 from 82ce7c7f)
The same incident's second question: "Outside watchdog? (a) Yes, and you create the read-only token. (b) No, the breaker and the test are enough", and the user answered "q2 b". So no Cloudflare analytics token, and no laptop polling Cloudflare's count. The net lives in the cloud's own code: a circuit breaker where every GameRoom write goes (it trips at 1,000 rows a minute, about 40 times the measured night's busiest minute; skips optional writes and spaces out feed-only snapshots, always keeps the journal, logs what is writing, and shows in /api/stats and the preflight), and a write-budget test that plays a whole night across 00:00 UTC through the real GameRoom and fails above its row budget (it fails on the code from before the fix). The review the user asked for (loops, metered usage, retry storms, time boundaries) found client-side fixes too, built for 0.1.7.
By: the user (to quina-musical-4b). Source: the user's message of 30 Nov. Lives in: requirements/operations.md › The free tier; apps/cloud/docs/deploy-plan.md.

### D426 · The Break's model: no round is in play between rounds · 2026-11-30 · Active; the orchestrator's, on the user's delegation; built in 0.1.8 (D437); its four details D471, D472, D476 (U287) and D473; amended by D445 (no round after the night)
The user (F73): "I think that internally, when we're in a break it still thinks it is in the previous round, check it and decide what is the best way to model a break." It was so: the engine had no Break of its own, only a scene laid over the round that had just ended, so between rounds it reported that round's Phase, Heat, played count, Futur, Dempeus and resume code, its end flag and Drift slid with the clock, and cards sold in a Break counted against it (25 such leaks). The orchestrator decided, as asked, the model «out of play»:
- a round is **in play** from its Shuffle until the Game leaves its Celebration;
- no round is in play at the doors, in a Break, at a round's intro before its Shuffle (Enrere's return to the Break included) or after the night. There the Game knows the round before (its Winners kept) and the round after (its name, card type, side, price, countdown and the cards sold for it), and there is no Phase, Heat or Drift;
- the Break belongs to the Game: it follows the round before and leads to the round after.
What the record and the journal mean is unchanged (the round is the last one started), so every journal replays the same and no cloud deploy has to come first; the state gains a derived view of the round before and after. Rejected: making the state's round the round after (about 60 readers, a phantom round on the LAN feed) and opening the next round at the Break (it changes the shared replay, and "the Break after Quina 3" would be Quina 4's). Built after 0.1.6, without the parts that wait on the user: a Pace set in a Break (U285), the resume code in a Break (U286), the header's end flag (U287) and the phones' Cartrons (U288). An ADR is offered.
By: the orchestrator, on the user's delegation ("decide what is the best way"). Source: the user's message of 30 Nov; the design study of 30 Nov. Lives in: GLOSSARY.md › Round, In play, Break, Intro, Heat, Phase; requirements/screens.md › Console; requirements/game-rules.md › A regular round, Cards in play; event.md › One round; requirements/show-and-music.md › The night's running order.

### D427 · A phone with no state shows its cards from the static card data while its feed doesn't answer · 2026-11-30 · Active; built (8e247ed7), in 0.1.7
Seen in production on 30 Nov, with 0.1.6 deployed and the GameRoom out of its day's quota (/feed answering 503): a phone opening its card's link showed «Reconnectant…» over an empty sky, with no card, although the cards and the covers are static files. Now a phone that never had a state, and whose feed doesn't answer, shows its cards from the static card data: side 1, the covers, greyed under the strip, with no marks, no round and nothing in the drum's place, while it keeps retrying. Asked about two details, the user answered "1a 2b": (1a) nothing goes in the drum's place, not even the before-the-night welcome, which could claim the night hasn't started; (2b) the cards come at 3 s, not after D225's 20 s. So a phone with no state says «Sense connexió» after 3 s (was 20 s) and shows its cards from the static card data then; D225's empty sky holds only for those 3 s. A phone with a state is unchanged («Reconnectant…» after 3 s, offline after 20 s). Built as 8e247ed7, in 0.1.7.
By: the user (the two details); the orchestrator (the fix, after the production check). Source: the user's message of 30 Nov. Amends: D225. Lives in: requirements/screens.md › Player app.

### D428 · quina keeps its own typed client of comandes · 2026-11-30 · Active; built (e1159d33's batch)
The ordering session (quina-musical-f4) weighed comandes's own typed client (`packages/client`, at comandes 5f73dc1) against quina's on 30 Nov, and quina keeps its own, `packages/comandes`: the part of comandes's contract that quina uses, vendored from the contract's pinned commit (`tools/comandes-sync`), mirrored in zod/mini and held to it field by field by a test, with one fetch method per operation, the two SSE streams, comandes's pure rules for the phone, and the Standard Webhooks signer and verifier for the cloud and the local mock. The reasons:
- comandes's client rejects a whole answer on any new enum value or union member, so a phone already in use would break on comandes's next additive change;
- it costs 73–141 KB gzipped in a browser, against about 18 KB;
- it retries POSTs by itself, where the order button has to decide when to retry.
The method names stay the contract's operationIds and the types its component names, so a switch stays possible. It would be worth it once comandes has open enums, a customer-only entry point on zod/mini and no automatic retries on unsafe methods. The cloud's requests to comandes go through it (D429), and the player's ordering screens will.
By: the ordering session (quina-musical-f4), within its remit. Source: its docs lines of 30 Nov; packages/comandes/README.md (6bf544f6). Implements: D401 ("a typed TS client"). Lives in: requirements/operations.md › Ordering through comandes; packages/comandes/README.md.

### D429 · For card sales a round is played from its Intro to its confirmed win; each Game has its own comandes link · 2026-11-30 · Active; built (4a4c06b6, e40c5ca6, 91d69812), live since version da84c065; amended by D496 (the cards off sale to players only)
D403's boundary and D404's link, as the ordering session built them:
- **When a round is being played (D403):** from its Intro («Introducció», or «Començar la nit» for round 1) until its Bingo, or in the Desgraciat its last card standing, is confirmed. While it is, its card type is off sale («Durant la quina»). Otherwise a type sells at the coming round's price until no round left plays it, and after the night nothing sells. This starts earlier than D426's «in play», which starts at the Shuffle: a round's cards stop selling as soon as the presenters start presenting it.
- **A link per Game (D404):** each Game has its own link to a comandes event and its two card entries, set for the current Game in Admin's new «Comandes» tab. A Game the cloud first hears of starts with a copy of the link of the Game it was on, so the rehearsal's «Assaig» link carries on until the tech points the night's Game at the Quina's event. Admin names comandes's event («Esdeveniment a comandes: Assaig») so that is never missed, and resuming an older Game brings its own link back.
- **The sync:** the GameRoom sends each card entry's whole price and availability to comandes only when they change, one sync at a time, with the latest values. A failure that may pass (no answer, 408, 425, 429, 5xx) is retried on the GameRoom's alarm, from about 2 s doubling to a minute; any other 4xx waits for a person (Admin's «Sincronitza ara»). Members can still set both by hand in comandes.
By: the ordering session (quina-musical-f4), building D403 and D404. Source: its docs lines of 30 Nov. Implements: D403, D404. Lives in: requirements/operations.md › Ordering through comandes; apps/cloud/README.md.

### D430 · Order pushes follow a comandes customer at an event; their rows live in D1 only · 2026-11-30 · Active; built (65d7aea2, 68c041d3, e5e52c6c), the database live since e1159d33 (version da84c065)
comandes's order webhooks reach quina's cloud, which pushes to the players' phones with quina's own key (D401):
- **Who gets a push:** a phone follows a comandes customer at an event (comandes names each order's customer; the player is one anonymous customer per event, D401), at most 3 phones per customer and 3 customers per phone. It gets «ready», «on its way», a cancelled order, and an order back to being prepared; never a change older than its push's lifetime. A phone's link lapses 24 h after its last use, or when the push service says the subscription is gone.
- **Where the rows go:** the orders' last updates and the phones' links live in their own D1 database, `quina-ordering` (EU jurisdiction), never in the GameRoom, so ordering never spends the GameRoom's Durable Object rows, whose spent quota took the whole room down on 30 Nov (D424). A phone's link is 2 rows written and an order's webhooks 4 (pickup) or 5 (delivery), within D1's own free 100,000 a day: about 3,000–4,000 rows on the night.
- **How:** Web Push sent by the Worker itself on WebCrypto (VAPID and the push encryption, no library), with quina's VAPID key pair; the webhooks are verified as Standard Webhooks with comandes's signing secret, and duplicates and stale updates are dropped.
U194 (pushes for the game itself) stays open.
By: the ordering session (quina-musical-f4), within its remit. Source: its docs lines of 30 Nov. Implements: D401 (the order pushes). Lives in: requirements/operations.md › Ordering through comandes; apps/cloud/README.md.

### D431 · comandes's secret key goes only to comandes's own hosts · 2026-11-30 · Active; built (023b111c)
The user's answer "(b)" on 30 Nov to the ordering session's question (its agent B's third): the cloud sends `COMANDES_SECRET_KEY` (comandes's `csk_` key, a Worker secret, never stored and never in git) only to an API base over https on a host under barrakudesbegur.org (comandes.barrakudesbegur.org, comandes-staging.barrakudesbegur.org), or over plain http on localhost or 127.0.0.1 for the local mock. The build's reason: every card entry's update carries the key, and a Game's link is typed in Admin, so a mistake or a look-alike host must never receive it.
- A link with any other host is refused when it's saved: another domain, a look-alike such as barrakudesbegur.org.evil.example, the bare domain, http on Barrakudes's hosts, https on localhost, a LAN address. Admin says «Només https a *.barrakudesbegur.org (o http a localhost).».
- The cloud checks again before every request, so a link stored before the rule never sends the key either: the request isn't made, and Admin's status says why.
By: the user (to quina-musical-f4). Source: the user's answer of 30 Nov, in 023b111c. Lives in: requirements/operations.md › Ordering through comandes.

### D432 · «Música d'error»: a random fail song after the fanfare, never the one heard last · 2026-11-30 · Active; built (2dbbdb0d, b362e697, ced7e04f), in 0.1.7; amended by D433 (a fail song with its own fanfare), D458 (the fail songs' loops)
The user (F72): "Música d'error only plays the mario kart song, but i also have the "windows error remix" and the" directed by"... a random one should play after the fanfare". The three fail songs were always there. The engine picked them in a fixed rotation that started again with every show process, and sent nothing new while a fail song already played, so on the user's night one Mario Kart loop ran on under three fanfares in a row. Now:
- each failed Check picks a fail song at random (a secure random on the night), never the one heard last when there's another, even over the fail song of a fail before;
- it comes in as the Failure fanfare ends (about 4.6 s after the cue), not under it; what played under the Check washes out under the fanfare, a fail song from a fail before included;
- a Pausa in the ✗ moment keeps Pausa's music, and the pick waits for Pausa's end;
- with «Fanfàrria de fallada» off (D237) the pick comes in on the cue, with no wait for the muted fanfare;
- "heard last" means heard: a pick cut before it came in (by Enrere, a Spin, or «Següent» out of Pausa) doesn't count;
- a track that fails to load is tried again later, not dropped for the night, and each track started writes a «hold music:» line in the log.
The victory and intro tracks are picked by the same rule (one each today). Left: switching the fail fanfare off while it plays still waits for that one's end, one 3.5 s silence.
By: the user. Source: the user's message of 30 Nov. Amends: D319 ("the fanfare for fail will play along with the fail song"). Lives in: requirements/show-and-music.md › Hold music and the Check's sound.

### D433 · A fail song or victory track can carry its own fanfare · 2026-11-30 · Active; built (0d888d33, f60eaf4e), in 0.1.7; the Mario Kart victory track marked; the low-place fail song marked (D474); amended by D444 (a victory track that comes back, or is chosen in an opened Celebration, starts past its intro)
The user (F77): "when we celebrate, the mario kart song already has the fanfare, so it plays 2 times and sounds bad. lets make that the success or fail soncs have a boolean that indicates if they want the fanfare to play or not, because some may already have a fanfare."
- **The flag:** a small file beside the track in data/media, with the track's name plus `.json`, holding `{"fanfare": false}`; `true`, or no file, means the app's fanfare plays, as before. The hold prep copies it into the prepared data on every run, so an edit needs no new analysis, and stops on a typo; the media sync carries it. The build agent's design, as the smallest thing that works: the user sees the file beside the mp3 in Finder, and nothing changes in the UI or the protocol.
- **Decided on the track that will play:** the show picks the track first (D432's rule), then reads its flag.
- **A failed Check** whose fail song has its own fanfare plays no Failure fanfare: the song comes in on the presenters' cue at its level, and the music under the Check comes back up as fast.
- **A Celebration** whose victory track has its own fanfare plays no Clear fanfare and no impact: the impact belongs to the app's fanfare («Fanfàrria de victòria» switches "la fanfàrria i el cop"), and the track's own intro is its hit. The track starts on «Celebrem!» at the fanfare's usual offset, and the Celebration 2 s later keeps it playing. A Celebration over a victory track that is already playing keeps it, so the Clear fanfare plays.
- **The switches still win (D237):** with either fanfare switched off, nothing takes its place, and the track comes in when it always did. The sound test's win and fail follow the same rule.
- **The data (done at 0.1.7's release):** `data/media/celebration/mkwii-grand-prix-1st-place.json` says `{"fanfare": false}`; the new hold prep wrote the flag into the hold data (false on that track only), and the media push sent it (7 blobs and manifests/2026.json). Whether the low-place fail song gets the flag too is U290.
Measured on the Node host: the victory track audible 0.053 s after «Celebrem!», with no fanfare sounding. Nobody has listened to it yet, and the track's own fanfare plays at the victory level (−6 dB), not at the app fanfare's.
By: the user; the file beside the track, the build agent's design. Source: the user's message of 30 Nov. Amends: D394 (the fanfare on «Celebrem!», for such a track), D432 (the Failure fanfare before the fail song, for such a song). Lives in: requirements/show-and-music.md › Hold music and the Check's sound, The Celebration's music; apps/show/README.md.

### D434 · The finalists' pad holds the songs and lists the standing cards · 2026-11-30 · Active; built (097999d5, dce2098e in 0.1.7; 69ed1638, 73db31fa in 0.1.8); amended by D469 («Següent» greyed elsewhere) and D470 (the Mac app's Wii A)
The user's Desgraciat notes (F74, F76): "when i click "final a l'escenari" the song should not auto-advance."; "In "FINALISTES A L'ESCENARI": i should have the standing up cards handy to tap and autofill. maybe they can be avobe the keypad"; ""torna a la quina" has too small font size label".
- **No song lands while the finalists' pad is open (F74):** the claim pad's mechanism (D391), unchanged. From «Final a l'escenari» (or «+ Finalista» during the finale) the pad holds the round in Aguanta, with the song playing on at full volume. «Torna a la quina», Escape, or sending the finalists («Començar final», «Afegir a la final») lets it go, whether by the pad's button, the remote's A or the laptop's key. Then the round plays on, with auto-advance as the presenters set it (D387), until one finalist is left (D180).
- **The standing cards above the keys (F76):** between the number field and the keypad, «Dempeus · N» and the cards still standing in number order (the engine sends the list from 60 down). A tap types the card's number, and ↵ checks and adds it as a typed one, its card shown privately. A finalist is a gold tile with a ✓ in its own place, never tapped again, so the grid never moves under the finger. Above 60 standing it says «Quan en quedin 60 o menys, hi veuràs els números.».
- **«Torna a la quina» (F76):** 30 px in every layout, the compact one (the tablet upright, the phone) included, where it was 17 px (0.1.8); the standing cards' focus ring has room at the scroller's edges.
By: the user. Source: the user's message of 30 Nov. Builds on: D391 (the claim pad's Aguanta). Amends: D415 («Torna a la quina»'s size, in the compact layout). Lives in: requirements/screens.md › Console; requirements/game-rules.md › The Quina del Desgraciat, Claims.

### D435 · The clients' retry and polling limits after the 30 Nov outage · 2026-11-30 · Active; built in 0.1.7
The review the user asked for after the outage (D425: "doing a review to fins other places that may make similar errors") found clients that would spend a Free day's quota by themselves while the cloud was down or dropping them. The rules now, for every client of the cloud:
- **Pages toward the cloud** (a console, Admin or a projector on the cloud) reconnect from 0.5 s doubling to 30 s with equal jitter (between half the wait and all of it), and start the waits again only after a connection stayed up a minute: a down cloud gets about 165 tries an hour from a page, not 720 (89f47ba0). Toward the laptop's relay they stay quick: 0.5 s to 5 s, again on every open.
- **Phones** retry with full jitter up to 30 s, then up to 3 min after 10 failed tries in a row (a61d1a3c), and a connection that ends within a minute of its snapshot counts as a failure (a18acf28): against a room that accepts and drops, an hour is 49 connections a phone, not 6,546. Coming back to the foreground still tries within 0–2 s.
- **A flood close** (4429, the cloud's per-socket message caps, part of D425's net): pages wait their longest (15–30 s), phones up to 30 s, and the laptop's link at least its fifth attempt's wait, however long it was up (76bd79d0, b0cadd8e).
- **An online projector with no pong** (the laptop's link away) stops its burst after 8 pings and then pings every 10 s until pongs come back (1bac8b60, da9fa9bd). It used to ping 8 times a second for as long as it stayed open.
- **The Mac app's supervisor** asks /api/stats only while the show runs, at most every 60 s; while the cloud fails it waits 20 s, doubling to 2 min (22107666). The cloud link's restarts wait 1, 2, 4 and 8 s, and after five runs in a row that never worked for 30 s it waits for «Torna a engegar» (E2b; b41fdc02, af103b62). A full disk no longer stops the supervisor (b7245ab2), and the Swift app counts a supervisor that dies within 30 s of connecting as a failed spawn (030e705c).
- **The console's volume slider** sends at most one setVolume every 100 ms, the latest value, and the last one on release (afe2c500).
- **The cloud's projection** sends a Pausa's or a Break's times to phones again only when they moved 10 ms or more, not on each 1 ms step of the clock offset (9cd121fc).
Left as they are, the orchestrator's calls: the phones' «Fi» changes about 25 times an hour on a realistic night as the estimate crosses a 5-minute boundary (cheap), and E2 notifies again on each of the link's restarts before E2b.
By: the orchestrator, on the review the user asked for (D425) and quina-musical-4b's findings. Source: the cloud review of 30 Nov; the build agents' reports. Lives in: requirements/operations.md › The free tier.

### D436 · The Mac app's write-breaker warning (E4c), and notifications of their own for E1b and E2b · 2026-11-30 · Active; built (5696a47f, 5cb7a5e9, fff7287c), in 0.1.7
- **E4c:** while the cloud's write breaker (D425) is tripped, the Mac app's Núvol light is AVÍS «Escrivia massa: s'ha frenat», and its banner says «El núvol escrivia massa i s'ha frenat.»: «Ara se salta les escriptures que no calen. La partida és desada i els mòbils continuen funcionant. No cal fer res: digueu-ho al desenvolupador.», then, for the developer, when it tripped and what writes most. No button and no notification, as for any AVÍS. Never the quota's «passeu a Workers Paid» (E4b), which is the wrong advice for a write loop; a real FALLA quota keeps E4b first, with E4c beside it. The app reads the breaker from /api/stats (`writes`); an older cloud without it reads as unknown.
- **E1b and E2b notify on their own:** D354's notifications were one per light, and E1 (the show restarting by itself) and E1b (it gave up and waits for «Torna a engegar»), like E2 and E2b for the cloud link, are FALLA on the same light, so the one that needs a person raised no notification. Now E1b and E2b each raise their own, even right after E1's or E2's; every other FALLA stays one per light.
By: the orchestrator (E1b on the build agent's question); E4c with quina-musical-4b's write breaker. Source: the build agents' reports of 30 Nov. Amends: D354 (one notification per light). Lives in: requirements/operations.md › Setting up, The free tier; night-runbook.md › When something goes wrong.

### D437 · The Break's model as built · 2026-11-30 · Active; built (7d38d43f, 14921b54, 20cfa510, 5bfd2228, 12b9631f, 88797e75, 6c112f17, 07601df1), in 0.1.8; amended by D445 (no round after the night), D475 (the coming round's first plays)
D426, built in 0.1.8 without the parts that wait on the user: the Pace (U285), the resume code in a Break (U286) and the phones' Cartrons (U288). The header's flag is kept as it was, which is U287's (a) in effect.
- **The state says it:** `outOfPlay { previous, next }`, sent by the engine and worked out from an older engine's state (that fallback goes after 27 Dec), and `round.ended` for a won round still in its Celebration. What the journal records is unchanged, so every journal replays the same.
- **Out of play:** no Heat, no Phase but one the presenters forced, and no Futur, Dempeus, finale or possible winners. The cards' valid count is the coming round's, and cards entered then count for it: especial cards sold in the Break before the Desgraciat count for the Desgraciat, not for the round that ended. The engine prepares and decodes nothing once a round's Queue has nothing left to come.
- **The Schedule:** a won round's flag stops at its win and its Drift freezes there. Out of play the coming round counts from when it can start: at the doors from the plan's start, in a Break from its end as the presenters set it (D398), counting a Throw once, at an intro from the Shuffle. So the moon, the flag and the phones' «Fi» stand still through a Break until its end, then move with the clock. No Drift out of play. The coming round counts no first plays (D174), as round 1 at the doors always did, so the doors' times are unchanged (U291).
- **The screens:** the console's header, Admin («Quina actual» in play, «Propera quina» out of play), the Mac app («Comença la Quina 4» at an intro) and the stage all name the round the same way, through the protocol's helpers. Out of play the header has no played count, no Heat meter and no Drift chip.
- **The cloud:** a Game switched to, or resumed in Admin, during a Break keeps its next round and its end on the phones; deploy the cloud with 0.1.8.
- **Enrere at an intro:** an intro counts as coming out of a Break only when it is that Break's next round, so a test jump to another round's intro has no Enrere back.
By: the orchestrator, on the user's delegation (D426). Source: the build agent's report of 30 Nov. Implements: D426. Amends: D413 ("the engine still reports the ended round between rounds"). Lives in: GLOSSARY.md › Round, In play, Break, Intro, Heat, Phase; requirements/screens.md › Console; requirements/game-rules.md › Cards in play; apps/show/docs/protocol.md.

### D438 · The Mac app restarts a hung show by itself: 8 s of silence, SIGKILL 2 s later · 2026-11-30 · Active; built (54053c9b), in 0.1.8; node-web-audio-api stays 2.3.0; amended by D443 (a stalled audio clock)
On 30 Nov the 0.1.7 candidate's show process hung after a failed Check, under memory pressure: its audio clock froze, its socket and HTTP went silent, SIGTERM was ignored, and only a restart by hand brought it back. The cause, as far as the process sample and the sources show: node-web-audio-api 2.3.0's render thread ended silently (the binding installs an empty panic hook), its 256-message control channel stopped draining, and the next message, a node dropped by the garbage collector, blocked the main thread for good. Nothing inside the process can bring that thread back, so the process has to go. The numbers:
- the show says `heartbeat` on its socket every 1 s, and any line from it counts as a sign of life;
- **8 s** with nothing from a running show means it's hung: the app stops it (SIGTERM, then SIGKILL **2 s** later) and restarts it from its journal through E1, the round coming back in Pausa. A supervisor tick more than 2 s late (the Mac slept, or the supervisor was paged out) starts the count again;
- «Torna a engegar el so» (E8) unanswered for **5 s** does the same;
- **the cap:** a restart that ends before it has run 30 s now counts toward E1b («El show no s'ha pogut tornar a engegar», after two). Before, only restarts that never came up counted, so a show that came up and hung again was restarted for ever.
The restart takes about 10 s plus the show's own start, not yet measured on the real show. No release fixes the thread: 2.3.0 is the latest, and 2.2.0 has the same design without fixes our loops need. So the show stays on 2.3.0 and watches upstream's open fix (web-audio-api-rs PR #635, or a 2.4.0). The build agent asked whether a stalled audio clock on the test sink should make the show exit at once; the orchestrator's call is no, not for now, since only test runs use that sink. Not covered: 0.1.8's combined verify saw a render thread stall while the main thread lived on for about 3 minutes (heartbeats on, «Torna a engegar el so» answering ok, the clock still stalled); 0.1.9 restarts that case too, and rewords E8's Chrome-era steps for the Mac app (D443).
By: the orchestrator, on the build agent's report. Source: the 0.1.7 verify's hang of 30 Nov; the build agent's report. Amends: D378 (E1's restarts and their cap). Lives in: requirements/operations.md › Setting up; night-runbook.md › When something goes wrong; apps/show/README.md.

### D439 · The console names what the room hears · 2026-11-30 · Active; built (1723809f, 17aebe94, e2e73689), in 0.1.8; amended by D444 (the Celebration's music after a cancelled Spin; no «baixa» in Pausa)
The orchestrator's rule for the build agent's two questions, both answered (b): «Ara sona» names the music the room hears, with its title, artist and cover, from the moment it is heard and at its real level, never what the state happens to call it.
- **In a Check** (`check.music`: its mood, its track, and whether it's low): the Hold music that plays with the Check instead of a round's song. That is the victory track a cue started on the last card's plaque (D433), the fail song with its own fanfare on its fail cue, or the music from before the Check (the victory track of a Celebration a late Claim interrupted, an earlier fail's fail song). Unnamed, it says its kind («Música de celebració», «Música d'error»), never «Música d'espera»; «baixa» only while the Check's duck holds it far down, from the first reveal to the cue.
- **In the round's Hold** (`holdMusicTrack`): the fail song by its title, «Música d'error» only until it is heard. None in Pausa, where Pausa's own set plays, and named again after it.
- **A track is named once it is heard:** the runtime names a track as it comes in, not as it is scheduled (a fail song after the Failure fanfare used to be named about 4.6 s before anyone heard it), and a pick replaced or stopped before it comes in is never named.
Before: «No sona cap cançó» while the Mario Kart track played on the plaque, and «Música d'espera» or «Música d'error» for a fail song the room could hear by name.
By: the orchestrator, on the build agent's questions. Source: the build agent's reports of 30 Nov. Builds on: D390 (the Now ring), D395 (every music track keeps its cover), D433. Lives in: requirements/screens.md › Console; apps/show/docs/protocol.md.

### D440 · Quina's side of comandes is built now; the phone's left corner is «Info» · 2026-11-30 · Active; building (the ordering session: e1159d33, c9b50aed and after); the corners live since version 6e33cdef (D448)
The user to the ordering session (quina-musical-f4) on 30 Nov, relayed to the orchestrator: build all of quina's side of comandes now, autonomously, with as many agents as needed. That is the go to implement the ordering screens: D401's "design first, nothing built" is lifted for ordering. And: "Instead of Joc use the label Info": the phone's left corner button is «Info» and holds Premis and Horari (the user's ask of 27 Nov); the right corner becomes the orders button.
- Ordering's data lives in its own D1 database (quina-ordering), never in the GameRoom's rows (D424 keeps the Free plan).
- The ordering session builds and deploys it, gated like every push (the Mac app's tests included) and deploying only from the latest main.
By: the user (to quina-musical-f4). Source: the ordering session's relay of 30 Nov. Amends: D401 (its status). Lives in: requirements/screens.md › Player app (Ordering); apps/player/ordering/UX.md.

### D441 · Old song data: the 2026-before-final set and the draft dry run's prep output are deleted · 2026-11-30 · Active; done (quina-musical-3d, 30 Nov)
The user's answer to U55, through quina-musical-3d's disk cleanup on 30 Nov: "(b)", delete the 2026-before-final set only, and explicitly also the 24–25 Nov draft-playlist dry run's prep output. Deleted: data/cache/repertoires/2026-before-final, data/out/repertoires/2026-before-final, data/cache/repertoires/draft and data/out/repertoires/draft (4 songs from data/media/draft/songs4.json, prepared 25 Nov; no data/repertoires/draft.json). Kept: last year's 77 test songs, and data/media/draft (its pool.json, overrides and audio): if that pool is prepared again it gets a new repertoire and a fresh prep.
By: the user (to quina-musical-3d). Source: quina-musical-3d's relay of 30 Nov. Answers: U55. Lives in: data/ only (gitignored).

### D442 · Workers Paid until after the night · 2026-11-30 · Active; the user's own action
The user moved the Cloudflare account to Workers Paid (5 USD a month) on the afternoon of 30 Nov, relayed by comandes-98. It renews every 30 days; the advice given with it is to cancel only after the night (27 Dec), for example on 28 Dec, so that it covers the rehearsals and the night. On Workers Paid a day's rows written no longer run out: a runaway is billed instead of shutting the GameRoom, and 50 million rows written a month are included (D423's reasoning), so the protection D424 left to the code alone now has the plan behind it. The switch came while the Free day's rows were spent: right after it `/feed` still answered 503 (a phone on /26/123 listed card #123's songs from the static card data, D427), and a few minutes later the GameRoom answered again: the production check found no errors and the phone showed the live Game (Quina 4's prizes, card #123). That is the phone check the deploys since 0.1.6 were waiting on. The write breaker, the write-budget test (D425) and the clients' limits (D435) stay: on Workers Paid they keep a loop from running up the bill.
By: the user. Source: comandes-98's relay of 30 Nov; the production check that followed. Supersedes: D424. Lives in: requirements/operations.md › The free tier; night-runbook.md › When something goes wrong; apps/cloud/docs/deploy-plan.md.

### D443 · A stalled audio clock is a hung show: the Mac app restarts the sound after 15 s, the show 10 s later (the orchestrator's defaults) · 2026-11-30 · Active; built (7b90b483, bdabf62e), in 0.1.9
0.1.8's combined verify (30 Nov) saw node-web-audio-api's render thread stall (the decoded audio paged out, the Mac short of memory) while the show's main thread lived on: for about 3 minutes the show answered everything, its heartbeat every second and HTTP included, while its audio clock stood still and the Check never ended. E8's «Torna a engegar el so» answered «restarted, now no device» and changed nothing, and D438's 8 s watchdog fired only once the main thread blocked. So a stall that lasts is a hang too:
- **The show says its stall:** `audioStall {sinceMs}` on its socket while the engine reports one (D284), null once the clock advances again, and to a supervisor that connects during one. The engine says a stall about 3 s after its clock slows (its 2 s window, a `resume()`, one more sample) and takes it back after 2 s of a running clock.
- **Stalled for 15 s:** the supervisor sends «Torna a engegar el so» itself, as E8's button does. 15 s rides out the stalls that ended by themselves in the 29–30 Nov soaks and verify runs (memory pressure, the clock at 2–45 % of wall time, said for about 10 s at most); a device that stops pulling audio already moves to no device within 2 s.
- **Still stalled 10 s after a restart of the sound** (the supervisor's own, or a person's press of E8's button, which then takes its place): the show is hung and goes D438's way (SIGTERM, SIGKILL 2 s later, a restart from its journal, the round back in Pausa; the cap and E1b). 10 s: the restart's answer takes up to 5 s, then the 2 s window and its 1 s samples, and 2 s of margin. A frozen show nobody touches is stopped about 28 s into its stall; sooner after a press.
- **The cap counts a restart as working only once it has run 30 s with its audio clock advancing then** (a clock stalled at 30 s waits until it runs). A show restarted into the same stall is stopped again about 28 s after it comes up, just under D438's 30 s, so without this it counted as working and E1 restarted it for ever. The log says «the show's restart ended before it had run 30 s with its audio clock advancing (n)».
- **The words, for the Mac app:** E8's banner and the consoles' alert no longer give Chrome's steps (quit every Chrome, `sudo killall coreaudiod`, restart the Mac), which don't reach the app's own process. E8: «L'app torna a engegar el so tota sola i, si així no avança, el show: la partida continua on era. No cal esperar: el botó ho fa ara.» / «Si torna a passar: tanqueu les altres apps i, al proper descans, reinicieu el Mac i «Engegar el show».»; the console's alert says the same from the tablet's side. The Chrome show page, kept until D348's switch, shows these words too; the runbook keeps Chrome's steps for it.
The orchestrator's calls on the build agent's two questions, both (a): the alert speaks for the Mac app only, since the night runs on the app; and 15 s and 10 s stay, since shorter would kill the memory-pressure stalls that recover by themselves. Seen in the 0.1.9 verify on the real show, starved by signals: the supervisor's restart of the sound at 15.0 s, the stop 10.0 s later, the restart from the journal back in Pausa; a stall that cleared by itself was left alone. A stall said for 15 s that clears within 10 s of the restart is covered by the fake show's tests only.
By: the orchestrator, on the build agent's numbers and questions. Source: 0.1.8's combined verify of 30 Nov; the build agent's report; the 0.1.9 verify. Amends: D438 (a stalled clock with the main thread alive is a hang; the cap's working restart), D284 (the alert's steps, for the Mac app). Lives in: requirements/operations.md › Setting up; night-runbook.md › When something goes wrong; apps/show/README.md.

### D444 · A restart in a Check or a Celebration comes back where the presenters can go on; a victory track's own fanfare never plays twice · 2026-11-30 · Active; built (13bdc8d9, d7f7963e, 37d4e40b, 89586549, 4da90814), in 0.1.9; a restored Line's music kept (U293, D476)
0.1.8's combined verify found a show restarted after a Check's last cue stranded in an empty Check («Cap cartró a la pantalla…», Next and the Break refused, only a dummy failing claim got out), and the Mario Kart victory track unnamed and playing its own fanfare again (F77) after a cancelled Spin; the 0.1.9 verify found the same second fanfare after a restart. The rules, as built:
- **A restart after a Check's last cue** (the restart's Pausa, D366): with a card passed, its Celebration waits for «Celebrem!» from the restart on, as after a last card's ✗ (the Line's plaque, the shared Celebration); with none passed, the Check ends when the restart's Pausa ends, as its last ✗'s moment would have: the round's Hold with a fail song (plain Parlem after a discard), or the Celebration a late Claim interrupted, with no song put back first (D371). The Check board with no card on screen says «Tots els cartrons estan comprovats.» Nothing new is journaled. Mid-reveal, after a cue with a card still to check, and a Review already came back; they are now tested too.
- **A victory track that comes back starts past its intro,** so a track with its own fanfare (D433) never plays it twice: after a cancelled Spin, Suspense or Back out of a Celebration (D367's rule: the same track the machine picked, from its loop, not picking up where it was; the build agent's reading of D367 with F77); a show restarted in a Celebration, or in a late Claim's Check over one whose card then fails; and «Victòria» chosen in any Celebration that has opened, with or without a restart (89586549 widened d268f9ea's restart-only rule). A Celebration's opening is unchanged: the music picked during the Check, or the default at the opening (a Bingo's victory track), starts from its top, its own fanfare in the app's place.
- **The console names it:** `celebrationMusicPlaying` (not journaled, not the projector's) is a Celebration's music playing with no Celebration on and no song (after a cancelled Spin or Back, a Line's «Següent» until its Spin starts, a late Claim's Check over a Celebration, the plaque's victory track); «Ara sona» names the victory track with its cover once heard («Música de celebració» until then), or the Winning song's loop as that song; none in Pausa. Before, it said «No sona cap cançó».
- **No «baixa» in Pausa:** in a Check during Pausa, «Ara sona» names the Pausa set's track without «baixa, d'abans de la comprovació», which comes back when Pausa ends.
The Celebration's music isn't journaled, so a restored Line's Celebration comes back on its Winning song even if the presenters had chosen «Victòria»: one press brings it back, now with no second fanfare. Journaling the choice is U293.
By: the orchestrator, on the verifies' findings and the user's F77 («the mario kart song already has the fanfare, so it plays 2 times and sounds bad»). Source: the 0.1.8 and 0.1.9 combined verifies of 30 Nov; the build agent's reports. Amends: D433 (a victory track switched to in an opened Celebration, or brought back, starts past its intro), D439 («Ara sona» after a cancelled Spin; no «baixa» in Pausa). Lives in: requirements/show-and-music.md › The Celebration's music; requirements/screens.md › Console; apps/show/docs/protocol.md.

### D445 · After the night there is no round after · 2026-11-30 · Active; built (10221dfc), in 0.1.9
0.1.8's combined verify: after the night was ended early («Acabar», `endGame`), the state's `outOfPlay.next` was still the plan's next round, so Admin's «Estat del show» read «Propera quina · Quina 2» after the night. The Break model's build (0.1.8) had read D426's «the round after» that way after the night too; the orchestrator overrules that reading: after the night, ended early or not, there is no round after, and the cards count for none. An `endGame` by mistake is still undone by introducing the next round, which is then the round after again. Admin reads «Propera quina —».
By: the orchestrator. Source: 0.1.8's combined verify of 30 Nov; the build agent's report. Amends: D426, D437 (out of play after the night). Lives in: GLOSSARY.md › In play; apps/show/docs/protocol.md.

### D446 · workers.dev is off: the Worker answers only on quina.barrakudesbegur.org · 2026-11-30 · Active; built (2733977c), live since version 6e33cdef
The ordering session's security review found the Worker still answering on its workers.dev address beside quina.barrakudesbegur.org. Nothing used it (the laptop's link points at `wss://quina.barrakudesbegur.org`, D337), so the orchestrator gave the go: `workers_dev: false`, and https://quina-cloud.barrakudes.workers.dev answers 404 since version 6e33cdef (30 Nov).
By: the orchestrator, after the ordering session's security review. Source: the ordering session's review and deploy of 30 Nov. Lives in: requirements/operations.md › Privacy; apps/cloud/docs/deploy-plan.md.

### D447 · A browser's cross-site request never changes anything behind Access · 2026-11-30 · Active; built (786bf7ff), live since version 6e33cdef
The security review's L2, done centrally as the orchestrator asked: every route behind Access first checks a request that changes something (POST, PUT, DELETE). A `Sec-Fetch-Site` that is present and not same-origin, or an `Origin` that is present and isn't the request's own (`null` included), is refused (403) before any other check, the dev bypass included (OWASP's CSRF cheat sheet: Fetch Metadata, then Origin). GET and HEAD change nothing and pass. A request with neither header isn't a browser's (the laptop's link, the Mac app and the tools, with the service token) and passes as before.
By: the orchestrator, on the ordering session's security review. Source: the ordering session's review and deploy of 30 Nov. Lives in: requirements/operations.md › Privacy; apps/cloud/docs/deploy-plan.md.

### D448 · The player's corners are «Info» and «Barra», live · 2026-11-30 · Active; built (5e7a95bc), live since version 6e33cdef; amended by D494 («Info»'s clock icon), D523 (bigger icons), D534 («Horari | Premis»)
D440's corners, built and deployed by the ordering session: the phone's left corner is «Info», one drawer with «Premis | Horari» (a round tapped in Horari turns to its prizes; `?open=premis` and `?open=horari` still open it on that tab), and the right corner is «Barra», the orders button, drawn only while ordering is on, that is while the current Game has a comandes link saved (`/ordering.json` isn't `{enabled:false}`). No link is saved today, so phones show «Info» alone.
By: the user (D440); built by the ordering session. Source: the ordering session's deploy of 30 Nov, relayed by the orchestrator. Implements: D440. Lives in: requirements/screens.md › Player app (Ordering); apps/player/ordering/README.md.

### D449 · quina's cloud holds comandes's staging and production keys side by side; the Game's link picks the environment · 2026-11-30 · Active; built (e858ccb7), live since version 8ed819ee
comandes runs two environments (staging for development and quina's tests, production for the 22 Dec «Assaig» and the 27 Dec «Quina Musical»), each with its own keys for quina's API client. The cloud keeps production's under `COMANDES_SECRET_KEY`, `COMANDES_WEBHOOK_SECRET` and `COMANDES_PROOF_KEY`, and staging's under `COMANDES_STAGING_SECRET_KEY`, `COMANDES_STAGING_WEBHOOK_SECRET` and `COMANDES_STAGING_PROOF_KEY`, all set from comandes's handoff files on 30 Nov. The current Game's link (D404, D429) picks the environment by its API base's host, exactly `comandes.barrakudesbegur.org` or `comandes-staging.barrakudesbegur.org`; `/hooks/comandes` takes either environment's webhooks. So switching to the rehearsal or the night is picking the event in Admin › Comandes, never swapping secrets; Admin shows the environment and whether each of its keys is set.
By: the ordering session (quina-musical-f4), agreed with comandes-98. Source: comandes production's handoff of 30 Nov. Implements: D404. Lives in: apps/cloud/README.md (secrets); requirements/operations.md › Ordering through comandes.

### D450 · Ordering from the phone is built and live, off until a comandes link is saved · 2026-11-30 · Active; built (dd643187), live since version 9a924757
D440's ordering, the whole player side: the «Barra» drawer's Menú (stickers, live availability, the cards «Durant la quina» per D403), the product page, the cart bar, the Cistella with handover (table, bar, a place), the name, paying now (Apple Pay and Google Pay through Stripe's Express Checkout Element, a card form, comandes's card-only payment method configuration) or at handover, the legal lines, every refusal comandes sends; «Comandes» with each order live, cancelling (a paid one refunded by comandes), «Repeteix», «Afegeix el cartró», «Avisa'm» (Web Push through the cloud, with comandes's customer proof); the table link `/26/t/<id>`; haptics, sounds and the specced animations (apps/player/ordering/UX.md, packages/ui/ANIMATIONS.md › Ordering). Checked on 30 Nov against the local comandes mock (66 end-to-end tests, `npm run test:e2e:ordering`), Stripe's sandbox (4242, a decline, 3-D Secure, a refund) and comandes staging's «Quina Musical (prova)» (paid at handover; 4242 and 3-D Secure paid, then cancelled and refunded). Players see none of it until a Game's comandes link is saved in Admin. Still to check on real phones: the Apple Pay and Google Pay sheets, the iPhone's tap haptic, pushes from a Home Screen app.
By: the user (D440); built by the ordering session. Source: the ordering session's deploy of 30 Nov. Implements: D401, D440. Lives in: apps/player/ordering/README.md, UX.md; requirements/screens.md › Player app (Ordering).

### D451 · The normal card starts at 15 € · 2026-12-02 · Active
A menu draft of 1 Dec had «Cartró normal 12 (−1,50 each Quina)», which reached 0 € before Quina 9 of the 10 regular Quines, against D69's 15 €. The user: "the card prize starts at 15, everything that has 12 is wrong, fix it". So D69 stands: 15 € before Quina 1, then 1,50 € less after each regular Quina, down to 1,50 € before Quina 10; the special card 5 €. The organizers' Drive (2 Dec) plans 10 regular Quines too: 12 hampers for 12 rounds, and D193's two sides. Fixed the same day: the Instagram carousel's slides and its 4 Canva designs; quina's comandes mock (its seed and tests); comandes's own seed and fakes, by its session (the user asked it).
By: the user. Source: the user's message of 2 Dec. Confirms: D69. Lives in: requirements/songs-and-cards.md › Prices; the cards' card-types.json.

### D452 · «Cartrons venuts» gets «Treu» beside «Afegeix» · 2026-11-30 · Active; built (d0942c7d), in 0.1.10 (920740dd)
The user to quina-musical-29, about 10 pm: "In CARTRONS VENUTS in console i dont have any way to remove cards. maybe a remove button that instead of adding, removes the number entered would be nice. deploy as soon as you fix it". «Treu» takes out the cards entered by mistake, by number or range as «Afegeix» takes them (`removeCardsInPlay`, `cards.lastRemove`), with no confirmation: «Afegeix» puts one back. Released as mac-v0.1.10 and deployed by quina-musical-29 on the user's direct ask; the design system page shows it, the canvas («Quina Musical look») not yet.
By: the user. Source: quina-musical-29's report of 30 Nov (docs/HANDOFF.md). Amends: D234 (the console's in-game admin). Lives in: requirements/screens.md › Console (In-game admin).

### D453 · «menú de la consola ›» in the setup checklist · 2026-12-03 · Active; built (6c9141fb), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
The Mac app's «Comprovacions» › «Preparació» items that point at the console's menu say «menú de la consola › Recuperar el show» and «menú de la consola › Sons de la tauleta», the printed cheat sheet's words, so nobody looks for them in the app's own menu. The same words on the paper (D465).
By: the user. Source: the questions page's Q1 (U253), 3 Dec: (b). Amends: D389 (its wording, the orchestrator's default). Lives in: requirements/operations.md › Setting up.

### D454 · The compact «Ara sona» strip: no label, two lines, a state indicator instead of «baixa» · 2026-12-03 · Active; built (4f8ee619), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
The compact song strip over the claim pad, a Check, the finalists' pad and «Cerca» loses its «ARA SONA» label and may use two lines (title, artist). The «baixa» chip and its «d'abans la comprovació» go: an indicator on the right shows the playing state, like the play-status indicator of the big «Ara sona» panel in play, for this strip and its states (for example playing low under the Check), with no text. The user: "b. They can use 2 lines now that theres no label. an also the "baixa, d'abans la comprovacio" is bad UI. we could show a indicator on the right, like the play status on the normal playing now, but for this version and state. no text needed".
By: the user. Source: the questions page's Q3 (U255), 3 Dec. Amends: D390 (the compact line kept its label), D439 and D444 (the «baixa» words). Lives in: requirements/screens.md › Console.

### D455 · After a failed Check the drum slides back as after a Line · 2026-12-03 · Active; built (72cdf4d8), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
When «Següent» brings the round back after a failed Check, the projector's drum slides down into its band and the row of the last 3 songs slides up, exactly as after a Line's Celebration, instead of today's cross-fade in place.
By: the user. Source: the questions page's Q5 (U258), 3 Dec: (a). Amends: D394 (the slide only after a Celebration). Lives in: requirements/screens.md › Projector.

### D456 · A song left playing is a Repeat: to its real end, then again from its start, over a trimmed seam · 2026-12-03 · Active; built (ae865baf, dc8c591a, 52b4d42a), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
Everywhere a song is left playing (Aguanta, Parlem, the claim pad's and the finalists' pad's hold, auto-advance off, Enrere, the safety net that brings the last song back, the Check's ✓ and ✗ reveals, a Line's Celebration with its Winning song) it plays to its real end and then starts again: a **Repeat** (GLOSSARY.md). No more phrase loop in its last 40 s, and a Line's Celebration no longer loops 8 bars of the chorus: the Winning song plays on from where it is. The seam is a trimmed restart: cut once the ending gets quiet, then a 0.15 s crossfade into where the song's sound starts (after the file's leading silence). On the page's clips: Mamma Mia cut 4.6 s before its end at 3:26.5; YMCA at 3:15.8, 2.2 s before its sound ends. This is what the user asked on 29 Nov (F27): "i want the song to play to the end, and then start again, not loop a segment of the song". U257 (end loops reaching into a quieter ending) is moot with it.
**As built (4 Dec):** the cut is the end of the last 0.25 s window within 12 dB of the song's best-hook level, the start the first 10 ms window within 40 dB of it, and the seam an equal-power 0.15 s crossfade (plan/repeat.ts, replacing plan/loop.ts and plan/hookloop.ts). A fail, celebration or intro track plays whole only when marked `{"repeat": true}` beside it (D458). The state's `current.posSec` is clamped at 0 while a Repeat's next pass is cued (52b4d42a).
By: the user. Source: the questions page's Q7 (U260) and Q8 (U261), 3 Dec: (a), (a). Supersedes: D239's and D318's loop near the end, D314's and D319's loops in a Check, the Line's chorus loop (R1-Q36's default). Lives in: requirements/show-and-music.md › The presenters' actions, Hold music and the Check's sound, The Celebration's music; GLOSSARY.md › Repeat, Stay.

### D457 · Suspense: no phrase loop under the build · 2026-12-03 · Active, when three songs can't play (D683); built (ae865baf), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
Under a Suspense the playing song simply plays on while the build grows, and starts again with D456's seam only if it reaches its end (rare within its 30 s). The next song still lands when the Suspense is released, where the engine lands a release today, minus the loop.
**As built (4 Dec):** the build's bars sit on the outgoing song's own downbeats as it plays, across its Repeat's seam if it reaches its end, and the release lands the next song on the first of its phrase ends with room.
By: the user. Source: the questions page's Q9 (U262), 3 Dec: (b). Amends: D10 (Suspense keeps the current song), D38 (the release on the phrase stays). Lives in: requirements/show-and-music.md › The presenters' actions; GLOSSARY.md › Suspense.

### D458 · The game tracks keep their game loop; the other two fail songs Repeat whole; a new Windows Error Remix · 2026-12-03 · Active; built (41f2bae9, 2f14f35e; the tracks in R2 since the 4 Dec media push), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d; amended by D561 (no Repeat outside a round), D564 (the Windows song removed)
Grand Prix - Low Place (a fail song), Grand Prix - 1st Place («Victòria») and Parasail Minigame (a round's intro) keep the composer's loop the prep marks (their intro once, then the body again). The two fail songs that aren't game music Repeat whole with D456's seam: Directed by Robert B. Weide, and Windows Error Remix, whose file is replaced by the YouTube video dkVcdZZfyek (today it repeats 14 s from 3:41 of a 7-minute three-remix file). The user: "for windows song use this one https://www.youtube.com/watch?v=dkVcdZZfyek&list=PLEFD05C2D2DBA1BD8&index=2 it is just the one i like from the begining".
**As built (4 Dec):** a fail, celebration or intro track plays whole only when marked `{"repeat": true}` beside it in data/media (tools/prep/hold.py), since the prep can't tell game music: the new Windows file has a 9.6 s exact repeat. Windows Error Remix is now «DJ Titon - Windows» (YouTube dkVcdZZfyek, 1:31); Directed by Robert B. Weide is marked too; the old 7-minute file is kept in data/media/hold-rejected/. The consoles name the two from their files' tags, «Windows» · DJ Titon and «Directed by Robert B. Weide» · Luciano Michelini (2f14f35e, the combined verify).
By: the user. Source: the questions page's Q10 (U263), 3 Dec: (a). Amends: D432 (the fail songs). Lives in: requirements/show-and-music.md › Hold music and the Check's sound; GLOSSARY.md › Game loop.

### D459 · «Parlem» lowers the music at the doors and on the end screen too · 2026-12-03 · Active; built (0241d65c), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d; amended by D561 (the set plays on)
At the doors and on the end screen a tap on «Parlem» lowers the music by 14 dB and a second tap brings it back, as in the Break; holding it still starts «Pausa».
**As built (4 Dec):** a timed voice cue waits while the scenes' Parlem is on (the doors, the Break, the end), as in a round (the orchestrator's default; the user, 4 Dec: "defaults ok"). `ShowState.sceneParlem` replaces `interval.parlem`.
By: the user. Source: the questions page's Q13 (U266), 3 Dec: (a). Amends: D399 (the Break only). Lives in: requirements/show-and-music.md › The presenters' actions; requirements/screens.md › Console.

### D460 · The upright tablet's Drift pill goes under the end time · 2026-12-03 · Active; built (7d96dd81), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
On the tablet held upright (820 × 1180) the clock panel's red Drift pill («+2 min») sits under the end time, inside the clock panel, instead of sliding under the links panel. No panel moves to a second row. The user: "none. the pill can be placed under the end time."
By: the user. Source: the questions page's Q17 (U270), 3 Dec: neither option. Amends: D416. Lives in: requirements/screens.md › Console.

### D461 · «Normes per cantar» stays on paper; the cheat sheet's keys lose «M · Música d'espera» · 2026-12-03 · Active; built (df7dc993, 52b4d42a), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
The printed cheat sheet keeps «Normes per cantar», the one place the claim rules still appear. Its «Tecles del portàtil» drops «M · Música d'espera», a key the console no longer has since D366 removed «Música d'espera».
By: the user (the rules); the orchestrator (the stale key, noted on the questions page). Source: the questions page's Q18 (U271), 3 Dec: (a). Confirms: D414. Lives in: requirements/screens.md › Cheat sheet.

### D462 · The faint sponsor logos: Pàdel Indians' text turns black; Blauet and LeBagú stay · 2026-12-03 · Active; built (a8e9cb8b; the sticker in the plan uploaded 4 Dec, 5132cd38), live in the plan since 4 Dec, 02:01 UTC
On their white stickers, Blauet stays as it is; Pàdel Indians' text turns black, nothing else of it; LeBagú's contrast is fine and its colours stay, but it looked squashed on the page's picture: if the real sticker or the projector draws it squashed, that is fixed. The user: "blauet is okay, paddel indians only change the color of the text to black. lebagu, is squashed, i hope it is just an error in the mockup. but it seems to have good contrast to me."
**As built (4 Dec):** Pàdel Indians' lettering is black through tools/logos's `ink.boxes`; the sticker was uploaded at factor 0.6 with its JPEG XL and the plan uploaded at 02:01 UTC (backup data/link/backups/quina.barrakudesbegur.org-plan-20261204T020152Z.json). LeBagú was never squashed: the page's picture was.
By: the user. Source: the questions page's Q21 (U273), 3 Dec: (a). Amends: D329 (the approved logos). Lives in: requirements/screens.md › Every sponsor appears; tools/logos.

### D463 · «Instal·la l'app» after the cards, fully rounded, and the player can hide it · 2026-12-03 · Active; built (716db2c6), live since cloud 6a7c5c9d (4 Dec)
The phone offers «Instal·la l'app» on the home once it has a card, as built (U230's (a)), but the player can dismiss it: hidden from the home screen for good on that phone, while «Ajustos» keeps its «Instal·la l'app» row. It is a floating button, so it is fully rounded (the design system's rule). The user: "but how does user dismiss it? maybe someone doesnt want to install, we should allow to hide the button in the homescreen for him. moreover you didnt follow the design system rules, floating buttons have to be fully rounded".
By: the user. Source: the questions page's Q22 (U230), 3 Dec: (a). Amends: D221 (the button's place). Lives in: requirements/screens.md › Player app.

### D464 · The console in the Break has no tab bar · 2026-12-03 · Active; built (2a1630ea), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
In the Break the console shows no bottom tab bar at all: the prizes panel takes the whole height, as the next round's intro already does (D412). The effect pads stay in the right-hand cluster. The user: "When i gave you the instructions i meant b. you shouldnt have asked me again. it makes nos ense to have the tabs when nothing can open". Their earlier instruction (F54, F58) already meant this; the 0.1.6 rebuild misread it as a collapsed bar with only Efectes, and the question shouldn't have been asked.
By: the user. Source: the questions page's Q25 (U275), 3 Dec: (b). Supersedes: D411's tab-bar clause. Lives in: requirements/screens.md › Console.

### D465 · One setup checklist, in the Mac app and on paper · 2026-12-03 · Active; built (6c9141fb), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
The Mac app's «Preparació» and Admin › «Xuleta» › «Abans de començar» get the same items in the same words. The app gains the backup phone («Segon mòbil, d'una altra companyia…») and the address («Adreça de la consola… o el QR del portàtil a mà»); the paper gains the test that the tablet's clicks aren't heard; the resume-code item gets one wording; the paper keeps its blanks to write on. Both say «menú de la consola ›» (D453).
By: the user. Source: the questions page's Q26 (U276), 3 Dec: (a). Amends: D389 (the paper kept its own list). Lives in: requirements/operations.md › Setting up; requirements/screens.md › Cheat sheet.

### D466 · No «anunciar els premis» notes on «Introducció» or «Barreja» · 2026-12-03 · Active; built (b563f972), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
The Break's «Introducció» / «següent quina» button stays without «primer anuncieu els premis», and the intro's «Barreja» loses its «quan hàgiu anunciat els premis» too. The user: "Also remove from barreja."
By: the user. Source: the questions page's Q29 (U279), 3 Dec: (a). Confirms: D411 (the dropped note). Lives in: requirements/screens.md › Console.

### D467 · No state chip in «Ara sona»: the play status already says it · 2026-12-03 · Active; built (d9d3acc3, a7cd2945), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
«Ara sona» loses its state chip («Parlem · des de fa 0:14», «Aguanta…»), and every other state chip that repeats what the play status already shows. The Hold's time stays in the «Parlem» or «Aguanta» button's corner (D409). The user: "dotn do B, not A. Remove the chip. they play status already shows that it is in parlem. Do the same for other states that are already in the play status."
**As built (4 Dec):** the «Següent» panel no longer says «Suspens obert» either (a7cd2945), the user's Q30 rule carried to the other panels.
By: the user. Source: the questions page's Q30 (U280), 3 Dec: neither option. Amends: D409 (the time shown twice). Lives in: requirements/screens.md › Console.

### D468 · After a failed Check, «Parlem»'s time starts again from 0:00 · 2026-12-03 · Active; built (17276247), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
When the round comes back in «Parlem» with the fail music after a failed Check, the time in «Parlem»'s corner counts from that return, not from the claim (which included the whole Check).
**As built (4 Dec):** the time also starts again after a discarded «Revisió manual» (the orchestrator's default; the user, 4 Dec: "defaults ok").
By: the user. Source: the questions page's Q32 (U282), 3 Dec: (b). Amends: D409. Lives in: requirements/screens.md › Console.

### D469 · «Següent» is greyed on every console while the tablet has a pad open · 2026-12-03 · Active; built (9eb23227, b94749a6, 478bdbfb), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
While the tablet has the claim pad («Comprovar cartró») or the finalists' pad («Final a l'escenari») open, holding the round in «Aguanta» so no song lands, «Següent» is greyed and refused on every console: the laptop, the show page's → key and the Wii remote's A (but see D470). Before, a press elsewhere started the build-up and the tablet cancelled it at once, so the room heard it start and fade.
**As built (4 Dec):** the keypads across consoles are D503; while a pad is open no other console lets the Hold go and no Suspens opens (D505).
By: the user. Source: the questions page's Q33 (U283), 3 Dec: (b). Amends: D391, D434 (the pads' hold), D408 (only for an open pad). Lives in: requirements/screens.md › Console; requirements/show-and-music.md › The presenters' actions.

### D470 · The Mac app's Wii A presses the open pad's big button · 2026-12-03 · Active; built (9eb23227), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
With the remote paired to the Mac app, while the tablet has a pad open, A presses that pad's big button («Comprovar el #57» on the claim pad, «Començar final» on the finalists' pad), as it did when the remote was paired with the tablet.
**As built (4 Dec):** see D503: A and the Mac's ⏭ send `padPress`; the laptop's → key and the clicker never press another console's pad.
By: the user. Source: the questions page's Q34 (U284), 3 Dec: (a). Amends: D380 (the remote follows the console). Lives in: requirements/screens.md › Wii remote.

### D471 · «Ritme»: «Auto» is one of the options; «Bloquejar» goes; a Pace picked between rounds carries into the next round · 2026-12-03 · Active; built (09a9e3eb, 889c9587, 782ee0d0), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d; amended by D519 («Ritme» only on the round's screen)
A Pace picked in a Break or at the doors is the one the next round starts with (today the Shuffle resets it unless «Bloquejar»). «Bloquejar» is removed. «Auto» becomes one more option in the Pace picker, which the presenters select like the others; the selected Pace looks different when Auto picked it (it can change by itself, to recover Drift) from when a presenter picked it by hand (it won't change). The user: "Remove bloqueja. it is unneded. moreover it is confusing: what is meant to be bloquejat on and auto on? it is a contraciction. and auto should look like one more option, that user selects, and then the selected song should show in a different style when selected by auto vs when selected manually. because when auto it can change, and manually wont change".
**As built (4 Dec):** the auto-advance switch is renamed «Avança sol» (it was also «Auto»); «Ritme» shows in the Break and at the next round's intro, at the foot of the left column, since the user's answer assumes picking a Pace in the Break; the console's + / − keys step the Pace (they didn't exist on the console) (the orchestrator's defaults; the user, 4 Dec: "defaults ok"). After the combined verify: «Auto» picked during a round from a Pace picked by hand sets the round's target again, its expected end from that moment at Auto's own Pace, so the Drift is 0 then; journaled as `settings.changed.targetEndMs` (optional), which the cloud's journal check accepts (782ee0d0, the orchestrator's (b)).
By: the user. Source: the questions page's Q35 (U285), 3 Dec: (a). Amends: R1-Q30 (the presenters' lock becomes a Pace picked by hand), D426 (a Pace set in a Break). Lives in: requirements/show-and-music.md › The presenters' actions, Auto-advance, Pace and Drift; GLOSSARY.md › Pace.

### D472 · No resume code in a Break · 2026-12-03 · Active; built (2316dba7, f5f2e176), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
«Recuperar el show» in a Break shows no code and says there is none: a replacement laptop starts the next round by hand with «Introducció». Today it shows the finished round's code at its last song, which would bring that round back. The same in Admin and the Mac app wherever the code shows.
**As built (4 Dec):** between rounds the resume box points to the cloud take-over («Engegar el show» › «Continua la partida» in the Mac app, or Admin's «Fes-la servir al portàtil»), since a fresh laptop offline can only start round 1. The user (4 Dec): "i think it would be a very rare situation, so i wouldnt waste more time on recovery, just make something that is decent". `resume` and `/api/games`' resumePoint exist only while a round is in play.
By: the user. Source: the questions page's Q36 (U286), 3 Dec: (b). Implements: D426. Lives in: requirements/operations.md › Plan B and resume codes; requirements/screens.md › Console.

### D473 · The phone in a Break: a full-screen Break page, no tabs · 2026-12-03 · Active; built (a1729e1b, 35e1dc24, 6710f2ba), live since cloud 6a7c5c9d (4 Dec); amended by D531 (the later Intros)
In a Break the phone shows no «Historial» or «Cartrons» tabs but a full-screen, well-designed Break page with the projector's Break information: the minutes left, the next round's name, about when it starts, the sponsors' logos, the card price and type. It never says the prizes are hidden. It may list which of the player's cards play in the next round and which don't, all collapsed. The user: "While in a break we should not show the history/cards tabs. we should show a full screen, well designed, page about the break. show: remaining minutes, next round name, time it starts aprox, sponsors logos card price and type (same info as in the projector). dont show that the prizes are hidden. you could show what card will play and which not, but all collapsed."
**As built (4 Dec):** the Break's ring empties from the Break's start (the public interval's `sinceMs`), «+ Cartró» stays in its slot, and the page shows no prizes or last winners (the orchestrator's defaults).
By: the user. Source: the questions page's Q38 (U288), 3 Dec: (b). Implements: D426. Lives in: requirements/screens.md › Player app.

### D474 · Grand Prix - Low Place plays with no app fail fanfare before it · 2026-12-03 · Active; built (41f2bae9), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
The Mario Kart low-place fail song opens with its own jingle, so it gets D433's own-fanfare mark (`{"fanfare": false}` beside it, F77): no Failure fanfare before it; its own jingle is the fanfare.
By: the user. Source: the questions page's Q39 (U290), 3 Dec: (a). Amends: D433 (the low-place fail song). Lives in: requirements/show-and-music.md › Hold music and the Check's sound.

### D475 · The coming round's estimate counts its first plays · 2026-12-03 · Active; built (8ab38777, 9ef6789e), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
At the doors and in a Break, the coming round's estimate (the console's flag and moon, the phones' «Fi») counts the longer first plays (D174) as the estimates of a round in play do. The doors' flag moves about 6 min later and the moon about 2 min, once. The user: "The time predictions have to be accurate".
**As built (4 Dec), the calibration:** the Schedule counts the engine's measured landing gaps (`SCHEDULE_GAPS` per Pace and Auto, for repeats, first plays and the Desgraciat, with and without cards) and, before a Queue exists, the songs to the Bingo (64.4 − 3.57·ln cards) and to the last card standing (1.75 + 3.85·ln cards). Simulated 2026 nights (Auto, held-out seeds): the doors' moon went from −21.9 / −16.3 / −12.8 min to +3.4 / +1.9 / +1.6 min at 161 / 331 / 600 cards; the Break flags within ±2 min in 30/33, 30/33 and 27/33 (were 14, 23, 25). Refit after any change to the Pace timing, the phrase alignment or the pools.
By: the user. Source: the questions page's Q40 (U291), 3 Dec: (b). Amends: D437 (the coming round without first plays). Lives in: requirements/show-and-music.md › Auto-advance, Pace and Drift.

### D476 · The questions page's answers that keep what's built · 2026-12-03 · Active
The user's answers of 3 Dec that keep things as built: Q2 (U254) (a), the «Preparació» ticks clear when the show is stopped; Q4 (U256) (a), the laptop's Enter stays «Comprovar» in the claim pad; Q6 (U259) (a), the «Quina Especial»'s stickers on a 4:3 projector; Q11 (U264) (a), the 2 s plaque after «Celebrem!»; Q12 (U265) (a), «ARA» at the Break's end; Q14 (U267) (b), the console's Heat bar keeps its dips, the user "open to decide wat is better in the future"; Q15 (U268) (a), another console's «Següent» while the remote holds Aguanta plays the next song; Q16 (U269) (a), «Llançament» over 4 s and the storm over 3 s; Q19 (U272) (a), the Android icon's ball at 52 dp; Q23 (U179) (a), no volume slider on the Break's music panel, only the menu's sliders; Q24 (U274) (a), each Spin's Fake-out drawn on its own; Q27 (U277) (a), the round leaves the projector at the Check's start; Q28 (U278) (a), no flames on the phone's rainbow; Q31 (U281) (a), «Revelar premis» and a special round's rules stay in Premis; Q37 (U287) (a), the header's flag in a Break is the next round's end, as D437 already does; Q41 (U292) (a), the empty starry band at a round's intro; Q42 (U293) (a), a restored Line's Celebration comes back on its Winning song. Q20 (the phone's garland over «QUINA 3») was a check, not a question. U289 («Salta la cançó» while busy) wasn't on the page and stays open.
By: the user. Source: the questions page's answer line, 3 Dec. Confirms: D389, D391, D394, D398, D407, D408, D411, D418, D420, D421, D422, D437, D344, D444. Lives in: the requirements as they stand.

### D477 · Orders in parts, built for a great experience · 2026-12-03 · Active; built (2a172d80), live as cloud version def6ba4f
comandes's new model lets an order come in parts (comandes ADR 0010). The user, through comandes-3e, asked quina to implement everything it needs "with a great user experience", and to the ordering session directly: "also make the flow good when only a part of an order is comming, and more items pending, etc". Built: the Order page groups lines only while they differ, «Afegeix el cartró» per card line, the corner and the pill per part, cancelling closed once a part is the player's, and one push per order that rings only for a pickup part ready and a delivery part taken.
By: the user (through the ordering session). Source: apps/player/ordering/HANDOFF.md › Next (3 Dec). Lives in: apps/player/ordering/UX.md § 4.7.1, § 9; requirements/screens.md › Player app (Ordering).

### D478 · No ID wording: alcohol shows only the «+18» mark · 2026-12-03 · Active; built (d3aaa2f8), live as cloud version 88f1baa4; amended by D542 (the «no one under eighteen» sign)
«Tingues el DNI a punt.» goes everywhere, and so does the product page's «Et podem demanar el DNI.»; alcohol lines on the Order page carry the «+18» chip instead, and a waiter asks if needed. The user: "it sounds as if we dont trust our customers, and we dont want their DNI. simply they should have the +18 icon in the order screen, and if the waiter thinks is under age, the waiter will ask for it". The menu's legal «+18 · No venem alcohol a menors.» and a removed line's «Treta: no s'ha pogut comprovar l'edat» stay for now (UX.md § 14 Q16, open).
By: the user (through the ordering session). Source: apps/player/ordering/HANDOFF.md › Next; UX.md § 14 Q14 (neither), 3 Dec. Lives in: apps/player/ordering/UX.md § 4.7.

### D479 · No Londrina on small text · 2026-12-03 · Active; built in ordering (d3aaa2f8's line); small buttons pending UX.md § 14 Q15; amended by D574 (small figures in Londrina's regular cut)
The user: "londrina should not be used in small texts". Londrina is for headings and big words; small text uses the text face. Whether small buttons' labels (Londrina capitals since D96) follow is UX.md § 14 Q15, built keeping Londrina until the user says.
By: the user (through the ordering session). Source: apps/player/ordering/HANDOFF.md › Next, 3 Dec. Amends: D96 (for small text). Lives in: apps/player/ordering/UX.md § 1.8; the design system's recurring rules.

### D480 · Order lines show their stickers; «Falta 1 Estrella» · 2026-12-03 · Active; built (d3aaa2f8's line)
Every order line shows its product's sticker, and an order in parts says what's missing («Falta 1 Estrella», «Falten 3 productes») instead of «Ja tens 2 de 3».
By: the user (through the ordering session). Source: apps/player/ordering/HANDOFF.md › Next, 3 Dec. Lives in: apps/player/ordering/UX.md § 4.7, § 4.7.1.

### D481 · The add-card button is a text link with no «Escaneja'l…» line, everywhere · 2026-12-03 · Active; built (d3aaa2f8's line)
The order's add-card button is a TextLink with no «Escaneja'l…» line under it. The user: "remove that text from all add card buttons".
By: the user (through the ordering session). Source: apps/player/ordering/HANDOFF.md › Next, 3 Dec. Lives in: apps/player/ordering/UX.md.

### D482 · An order line is one line: a specific name, plural per thing ordered · 2026-12-03 · Active; built (comandes ADR 0011, adopted at comandes 6aebd48)
The user asked for a specific name with its plural per thing ordered, "this way the uis that show order items, can be just 1 line". comandes built it (`lineName`, `otherPicks`, a per-line `taken`, so only what a member carries reads «De camí»; webhooks' `data.change`). A line is its name and «+18» on one row, the picks or a card's price label on a quiet second row.
By: the user (through the ordering session); built by comandes. Source: apps/player/ordering/HANDOFF.md › Next, 3 Dec. Lives in: apps/player/ordering/UX.md § 4.7.

### D483 · A card on the menu: «Des de la Quina N»; a card left in the cart carries on · 2026-12-03 · Active; built (d3aaa2f8's line)
comandes keeps one entry per card type, repriced (its ADR 0013), with a `priceLabel` quina's cloud sends in the same PATCH: «Des de la Quina N», the user's pick (c); the special card's has none yet. A card left in the cart carries on to the next Quinas, the user's (a), highlighted with «El teu cartró ara és des de la Quina 4, i costa menys.» (how long the note stays is UX.md § 14 Q17, open).
By: the user (through the ordering session). Source: apps/player/ordering/HANDOFF.md › Next, 3 Dec. Implements: D403, D451. Lives in: apps/player/ordering/UX.md; requirements/songs-and-cards.md › Prices.

### D484 · The home's order pill, the corner badge, the drawers' banner · 2026-12-03 · Active; built (d3aaa2f8's line); amended by D555, D557, D573
The user: "think of this as apple does with the dynamic island and live activities". While an order is live a pill (OrderPill) takes «+ Cartró»'s slot between the corners, replacing it (their (b)); the «Barra» corner's badge is the cart's count only (their (a)); the drawers' banner is flat information with «Veure ›» (their (a): "this is a alert/banner not a clickable button"). The pill says «digues l'1» / «l'11» by the order's number.
By: the user (through the ordering session). Source: apps/player/ordering/HANDOFF.md › Next, 3 Dec. Lives in: apps/player/ordering/UX.md; packages/ui/ANIMATIONS.md › Ordering.

### D485 · The ordering session may tell comandes what it needs · 2026-12-03 · Active; amended 3 Dec, late (the Orchestrator too)
The user lifted the no-peer-messages rule for comandes on 3 Dec: "tell the comandes session to implement whatever you need". Other sessions still don't message each other.
By: the user (through the ordering session). Source: apps/player/ordering/HANDOFF.md › Next, 3 Dec. Lives in: the sessions' handoffs.
Amended 3 Dec, late: the user also allowed the ordering session to reply to and coordinate with the Orchestrator (deploys, overlaps). By: the user (through the ordering session); relayed by the Orchestrator on 4 Dec.

### D486 · A product's sticker crossfades quickly, never scales · 2026-11-30 · Active; built (06d1ada9), live
When the picks change on a product page, its sticker crossfades to the new one (`sticker-swap`, 160 ms) instead of shrinking and growing back. The user: «crossfade opacity quickly, not scale down and up».
By: the user (through the ordering session). Source: apps/player/ordering/HANDOFF.md › Next, «For the Orchestrator's decision log» (30 Nov, late). Lives in: apps/player/ordering/UX.md § 4.3; packages/ui/ANIMATIONS.md › Ordering.

### D487 · «Com pagues?»: the player picks the method, and the footer shows that method's own button · 2026-11-30 · Active; built (06d1ada9), live; remembering the method pending U299, the wallet button's words pending U300; amended by D546, D552
«Com pagues?» is one flat list (Apple Pay or Google Pay where the phone has it, «Targeta», «En rebre-ho»), and the footer shows the picked method's own button: the wallet's own button from Stripe's Express Checkout Element, which opens its sheet at once, or our green «Demana» for «Targeta» and «En rebre-ho». The brands forbid restyling their buttons beyond height, radius and the white theme, and only Stripe's element can open the wallet sheet. Built with the first answer while the user decides: the method is kept only while the app is open (UX.md § 14 Q10, U299), and the wallet button shows the mark alone (Q11, U300).
By: the user (through the ordering session). Source: apps/player/ordering/HANDOFF.md › Next (30 Nov, late); UX.md § 7.1, § 14. Lives in: apps/player/ordering/UX.md § 4.5, § 7.1.

### D488 · Admin's comandes address is «Proves» or «Producció» · 2026-11-30 · Active; built (06d1ada9), live; a new link's default pending U301
Admin's API address for a Game's comandes link is a «Proves» / «Producció» choice (a cloud with `ORDERING_DEV_HOSTS` adds «Local»), never a typed URL, so the 30 Nov mistake (production's URL with staging's key: HTTP 401 «Unknown `Comandes-Client`») can't happen again. Admin's «Entorn» names the environment and whether each of its keys is set (D449). A brand-new link starts at «Proves» until the user says (U301).
By: the user (through the ordering session). Source: apps/player/ordering/HANDOFF.md › Now, Next (30 Nov, late). Implements: D449. Lives in: apps/cloud/README.md; requirements/operations.md › Ordering through comandes.

### D489 · The venue: five long tables of five, A1 to E5 · 2026-12-01 · Active; built (quina 32db2e50, cloud 355242da; comandes 2a89b89), live
On 30 Nov the user described the venue: "on the top (full width) the stage, on bottom (full width) the bar. on the center 3 vertical long rectangles that have 4 segments each, each segment is a table", named by "a matrix naming system: ABC (left, center, right) for columns and 1234 for rows, examples: A4 B1 C3". With the 1 Dec go (D492) the venue became five long tables of five, A1 to E5: columns A to E from left to right, rows 1 to 5 from the top (row 1 along the prizes and the stage), «Premis» across the top left and «Escenari» across the top right, «Barra» full width along the bottom. comandes's venue script saved it in production's «Quina Musical» and staging's «Quina Musical (prova)»; before the 22 Dec rehearsal «Assaig» is reopened and copies the map, so both events share the table ids.
By: the user (through the ordering session). Source: apps/player/ordering/HANDOFF.md › Next («Also for the Orchestrator: the table map», «The table map is live»); UX.md § 2.4. Lives in: apps/player/ordering/UX.md § 2.4, § 4.9; event.md › The venue (for the Orchestrator to add).

### D490 · The table picker is a map · 2026-12-01 · Active; built (32db2e50), live
The user's decisions of 30 Nov and their "1234 yes" of 1 Dec:
- the table picker is a map drawn from comandes's venue map; the map goes into comandes too: "it is the one we'll use";
- «Un altre lloc» is a text field in the picker, saved as typed with no save button, a check on its left (empty while the field is empty, marked once it holds words) instead of a colour change; a place saves as it's typed, so ✕ doesn't undo it, and one typed while ordering becomes the phone's default too;
- no table is offered only in Ajustos, as a subtle «Treu la taula» that keeps its space and fades in (no layout shift), never when ordering; it also clears a typed place;
- the picked table has no ✓ ("he may be sitting left. and we dont care");
- landmark icons sit on both sides of the label, quieter; «Escenari»'s icon is the design system's `music`, not a studio mic; no hint line under the picker's title.
By: the user (through the ordering session). Source: apps/player/ordering/HANDOFF.md › Next («Also for the Orchestrator: the table map»). Builds on: D406 (the table link). Lives in: apps/player/ordering/UX.md § 2.4, § 4.9.

### D491 · The Cistella: «Te la portem» with a destination line, or «A la barra» · 2026-12-01 · Active; built (32db2e50), live; amended by D549, D550
«Com t'ho donem?» offers «Te la portem», with a destination line that opens the table map (the same picker as Ajustos), and «A la barra». «En un altre lloc», «A una taula» and «Canviar taula» go: one place to say where you are.
By: the user (through the ordering session): UX.md § 14 Q12, (a), in their "1234 yes" of 1 Dec. Source: apps/player/ordering/HANDOFF.md › Next; UX.md § 14 Q12. Builds on: D490. Lives in: apps/player/ordering/UX.md § 4.5.

### D492 · The go to build the table map, in quina and in comandes · 2026-12-01 · Active; done (quina 32db2e50, cloud 355242da; comandes 2a89b89 and its APIs and apps), live
The user, 1 Dec: "You can code directly, i accept all", with the 5×5 venue (D489). The ordering session builds comandes's side too, in comandes's repo (the user's answer 4 of "1234 yes"): the venue map drawn, a landmark's optional width and height, a public read of the map's geometry, `venue_map.updated` on the public stream (checked first against customer apps already open), the staff map's landmark icons on both sides. Lifts the table map's "design only until the user says implement".
By: the user (through the ordering session). Source: the Orchestrator's relay of the ordering session's report, 4 Dec; apps/player/ordering/HANDOFF.md › Next. Lives in: apps/player/ordering/UX.md § 4.9; comandes's repo.

### D493 · The order pill: larger, and sticky with sound and vibration for what needs the player · 2026-12-04 · Active; built (1694b593), live since cloud 1b708886; amended by D555, D556, D557
The user: "the pill when folded is too small, there's more space to use. and the illustration could be larger. when there's something that requires attention the phone should bibrate and make sound, and the order pill stay expanded until user aknowlages (and sound and vibration also stop), so no auto close on important things such as ready to pick up. the other info about the order, can expand and auto close shortly. different shounds for the events and vibrations are also nice." Being built as:
- the folded pill uses more of its slot, with a larger sticker;
- sticky for a pickup ready (a part or the whole order) and for a cancel or a reject: it stays expanded and repeats its sound and vibration now, then every 10 s for 1 min, then every 30 s, the repeats stopping at 5 min, until the player acknowledges it; the quiet windows are respected; it ends by itself if staff take the order or turn it into a delivery (D497);
- the rest expands and closes by itself after about 3 s;
- a sound and an Android vibration of its own per event.
By: the user (through the ordering session). Source: the Orchestrator's relay, 4 Dec. Amends: D484 (the pill). Lives in: apps/player/ordering/UX.md; packages/ui/ANIMATIONS.md › Ordering.

### D494 · The «Info» corner's icon is a clock · 2026-12-04 · Active; built (1694b593), live since cloud 1b708886
The user: "In info corner button i prefer the clock icon instead of the gift."
By: the user (through the ordering session). Source: the Orchestrator's relay, 4 Dec. Amends: D448, UX.md § 14 Q3 (the gift). Lives in: requirements/screens.md › Player app; apps/player/ordering/UX.md.

### D495 · The «Barra» menu's categories: Begudes, Menjar, Cartrons · 2026-12-04 · Active; built (341d2fb5), live since cloud 2b1370c0
The user: "in barra menu, the category pills should be: Begudes, Menjar, Cartrons." comandes makes the Quina events' catalog exactly those three categories, in that order (data), and adds an additive `MenuEntry.tone`; quina drops its rule that puts «Cartrons» first.
By: the user (through the ordering session). Source: the Orchestrator's relay, 4 Dec. Amends: D403 as UX.md § 3.11 built it (the cards' category first). Lives in: apps/player/ordering/UX.md § 3.11; comandes's catalog data.

### D496 · Players can't buy the card type a round plays while it's on; staff can sell any time · 2026-12-04 · Active; built (341d2fb5), live since cloud 2b1370c0
The user: "the cards should not be avilable during the round to buy from the player app … the staff can sell it any moment." comandes's `unavailable` gains `audience: 'customers'`, and quina's cloud sends it at a round's Intro, so the player app shows the card type that plays the round off sale while it's on, as D403's rule says (the user, 30 Nov: "cards cannot be sold during rounds (exept if the card type is from a different round)"; between rounds it sells at the coming round's price), while the members' apps sell any type any time. Only the channel changes.
Amended 4 Dec (the user, through the ordering session): "after the last round of its kind". As built (341d2fb5), the lead's reading of that and "staff can sell it any moment": during a type's last round and after it, nobody can buy it, staff included, since it plays nothing more; before that, players can't buy it while a round of its type plays and staff can.
By: the user (through the ordering session). Source: the Orchestrator's relay, 4 Dec. Amends: D403 (its "every sale, not only orders"), D429 (the off-sale window now binds players only). Lives in: requirements/songs-and-cards.md › Prices; apps/player/ordering/UX.md § 3.11.

### D497 · A pickup carries the player's destination; staff can turn it into a delivery · 2026-12-04 · Active; built (341d2fb5), live since cloud 2b1370c0; the location asked on every order since D499
The user: "even if a player asks to pick up the order in the bar, the waites recieve anyway the table location he has set by default. in case he doesnt come, we can bring to him. maybe we should ask for the location always … and we should also have the actions/notifications to mark that we're bringingit in case the food is waiting and he doesnt show up, and also in case we directly want to bring it to him without prompting him to come. (of course we respect user prefference generally)". Decided and being built: a pickup carries the phone's `destination`; a member-only command turns it into a delivery (`fromPickup`), announced as `order.handover_changed`, and the player's order and pill follow. Whether the Cistella asks the location on every order is U294.
By: the user (through the ordering session). Source: the Orchestrator's relay, 4 Dec. Amends: D491. Lives in: apps/player/ordering/UX.md § 4.5, § 4.7; comandes's API.

### D498 · The ordering session's open questions Q13 and Q15–Q17: as built · 2026-12-04 · Active; built
The user: "q13-17 recommended" (Q14 was already D478). So (a) for each: an order in parts shows one row of steps that follows the rest, headed «La resta» with what's missing beside it (U295); buttons keep Londrina capitals, small ones too, so D96 stands beside D479 (U296); the Menú's «+18 · No venem alcohol a menors.» and a removed line's «Treta: no s'ha pogut comprovar l'edat» both stay (U297); the carried card's note «El teu cartró ara és des de la Quina 4, i costa menys.» stays on the Cistella line until the order (U298).
By: the user (through the ordering session). Source: the ordering session's relay, 4 Dec. Confirms: D96, D477, D478, D483. Lives in: apps/player/ordering/UX.md § 14.

### D499 · The Cistella asks where the player is on every order · 2026-12-04 · Active; built (341d2fb5), live since cloud 2b1370c0; amended by D550
Every order asks the location, pickups included, prefilled from the phone's saved table or place; under «A la barra» it says «Si no vens, te la portem a la taula B3», and when staff bring a pickup the phone says «Te la portem a…» or «No t'hem vist: te la portem a…». The user: "Always ask".
By: the user (through the ordering session). Source: the ordering session's relay, 4 Dec (U294 (a)). Implements: D497. Lives in: apps/player/ordering/UX.md.

### D500 · The phone remembers the way to pay · 2026-12-04 · Active; built (341d2fb5), live since cloud 2b1370c0
The payment method picked in «Com pagues?» is saved on the phone like the name and the table, not only while the app is open: the next order starts on it.
By: the user (through the ordering session). Source: the ordering session's relay, 4 Dec (UX.md § 14 Q10; U299). Amends: D487. Lives in: apps/player/ordering/UX.md.

### D501 · The wallet's button is Stripe's worded one, in Catalan where the wallet has it, else Spanish · 2026-12-04 · Active; built (341d2fb5), live since cloud 2b1370c0
The user: "Spanish as a fallback if fine. or we make the button with our style and in catalan, whatever is easier to make". A button in our own style can't open the wallet's sheet (only Stripe's element can, and Apple's and Google's rules forbid restyling theirs), so the button is Stripe's worded wallet button («Paga amb…» / «Pay with…»), in Catalan if Stripe and the wallet support it, else Spanish.
As built: Spanish wallet words for now; Catalan needs a Stripe beta flag.
By: the user (through the ordering session). Source: the ordering session's relay, 4 Dec (UX.md § 14 Q11; U300). Amends: D487. Lives in: apps/player/ordering/UX.md.

### D502 · A new comandes link in Admin starts on «Producció» · 2026-12-04 · Active; built (341d2fb5), live since cloud 2b1370c0
The user: "I dont understand this question. why woulnt it use production while we're in production?" Read by the ordering session as: a brand-new link in Admin › Comandes starts on «Producció», since staging is for development only (30 Nov) and even the rehearsal runs on production's «Assaig»; «Proves» stays a choice.
By: the user (through the ordering session). Source: the ordering session's relay, 4 Dec (U301). Amends: D488. Lives in: apps/admin (Comandes); requirements/operations.md › Ordering through comandes.

### D503 · A pad open on one console holds the round for every console: `padOpen` and `padPress` · 2026-12-04 · Active; built (9eb23227), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
How D469 and D470 work across consoles. The console with the claim pad or the finalists' pad open says so (`padOpen { pad, ready }`, quietly, as D234's mirror) as it opens, when its big button can send, as it closes, and again every 15 s while it stays open. The engine keeps one open pad in the state (`ShowState.padOpen`: which pad, whose, ready, presses; private, not journaled) and clears it when that console closes it, disconnects, or goes 45 s unheard, so a vanished tablet never keeps «Següent» refused for long. It refuses `next` from every sender, the show page's → key included, with the reason `padOpen` («hi ha un teclat obert en una consola»), and the consoles grey «Següent» with «teclat obert a Tauleta». The Wii remote's A and the Mac's ⏭ send `padPress` once the pad can send (nothing, and no rumble, before a number is typed), and the pad's console presses its own big button once per press. The laptop's → key and the clicker never press another console's pad.
By: the orchestrator's defaults, on the user's Q33 and Q34; the user, 4 Dec: "defaults ok". Source: the batch's build report; 9eb23227. Implements: D469, D470. Lives in: apps/show/docs/protocol.md; requirements/screens.md › Console.

### D504 · One press is one step: a 700 ms settle after the default action changes · 2026-12-04 · Active; built (3541d25b), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
The combined verify of 4 Dec: a Bingo's Celebration passed to the Break by itself after 60 s, and a «Passa al descans» pressed 207 ms later landed on «Introducció», which had just taken its place, so round 3's intro started and the Break never showed. When the default action changes from one step to another, a press within 700 ms of the change is ignored, wherever it comes from: the big button, the laptop's → and the clicker, the Wii remote's A (on the console's WebHID remote and the Mac app's supervisor), the Mac's ⏭. Each «Destapa» is the same step, so reveals go as fast as the presenters like; from nothing to press (the Shuffle's countdown into «Següent», the pad's first number) no wait starts.
By: the orchestrator, on the combined verify. Source: the combined verify of 4 Dec; 3541d25b. Lives in: requirements/screens.md › Console; apps/show/README.md.

### D505 · While a pad is open, no other console lets the Hold go, and no Suspens opens · 2026-12-04 · Active; built (b94749a6, 478bdbfb), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and cloud 6a7c5c9d
The combined verify: the laptop's «Aguanta» showed «prem per reprendre» while the tablet's pad held the round, and a tap let the Hold go for under 250 ms. Now, in play, while another console has a pad open, the Hold that is on shows locked as D234's lock does («la manté Tauleta», its time still in the corner); the other Hold button still switches the Hold in place, and the engine refuses the release from any other console (`padOpen`), so the Wii remote, the show page's Space and a race get the same answer. The pad's own console still lets its Hold go when it closes with no claim. And no Suspens opens from any console while a pad is open (the same `padOpen`), since a Suspens lands a song when it is let go: Aguanta's hold no longer reaches Suspens there («teclat obert a Tauleta»), and the remote's B, B + A and the shake stay Aguanta. A Suspens already open can still be let go.
By: the orchestrator (the lock); the user's (a), 4 Dec, after the combined verify (no Suspens). Source: the combined verify of 4 Dec; b94749a6, 478bdbfb. Amends: D469. Lives in: apps/show/docs/protocol.md; requirements/screens.md › Console.

### D506 · The Mac app checks the plan's logos and images: Comprovacions › Repertori › «Logos i imatges» · 2026-12-04 · Active; built (3b0924be), in Mac app 0.1.11 (mac-v0.1.11 on 64128475)
The user, 4 Dec: "the logos are not in the checks to start the mac game". Every /media/ image the served plan names (sponsor stickers, prize pictures) must be in the link's copy, data/link/media, which the relay serves to the projector, so the show has them all with no internet. The row says FALLA for a missing PNG or JPEG and AVÍS for a JPEG XL not fetched (the projector then gets the PNG, the same picture; the orchestrator's default). The link fetches failed images again every minute while the cloud is online; «Prepara aquest portàtil» fetches the missing ones again; a `.jxl` the cloud answers with the fallback leaves `<key>.no-jxl` beside it. A missing logo never blocks «Engegar el show».
By: the user; the levels the orchestrator's default. Source: the user's message of 4 Dec; 3b0924be. Lives in: requirements/operations.md › Setting up; apps/cloud/README.md.

### D507 · The tab icon is circular on every page · 2026-12-04 · Active; built (0a02ff7b, 52b4d42a), in Mac app 0.1.11 (mac-v0.1.11 on 64128475) and live since cloud 6a7c5c9d
The user, 4 Dec: "the quina favicon i would like it was circular, not square". tools/ninos/app-icons.ts cuts app.svg (D386's ball of covers on gold) to a disc of radius 440 of 1024, transparent outside, as favicon.svg, with 32 and 48 px PNGs, and every page (player, console, admin, projector, the design system, the show's pages, the cloud's placeholder) links them. The home-screen, maskable, apple-touch and Mac icons stay square.
By: the user. Source: the user's message of 4 Dec; 0a02ff7b. Amends: D386 (the tab icon). Lives in: requirements/screens.md › Player app.

### D508 · The recorded voices: only the doors' six, the opening and the goodbye · 2026-12-04 · Superseded by D560
The user recorded the voices with ElevenLabs on the night of 3–4 Dec: "I will only do these voices only. the others will be done by the presenters". So the show played only the doors' six announcements, the opening (`start`) and the goodbye; the round names and the Descans's «Tornem en dos minuts» went ("lets remove the voices on those moments"). U176 was answered by the recording: a 3-minute line existed, explaining the phones' app. A day later the organizers dropped every recorded voice (D560).
By: the user (to session e0008a33). Source: apps/show/docs/HANDOFF.md › For the Orchestrator (4 Dec), item 1; 5282092d, 345e74bc; shipped in Mac app 0.1.12 (mac-v0.1.12 on 762fb409) and cloud 929b7c6e. Amends: D198, D202 (the round names, the Descans line). Lives in: nowhere since D560.

### D509 · The opening voice over round 1's intro music, once a night · 2026-12-04 · Superseded by D560
The `start` voice, introducing the two presenters, played on «Començar la nit» over round 1's intro music, once a night: "it should play right before the first round explanation (opening). and they have dedicated opening music (for now the zelda parasailing)".
By: the user (to session e0008a33). Source: apps/show/docs/HANDOFF.md › For the Orchestrator (4 Dec), item 2; 5282092d; in Mac app 0.1.12. Amends: D198 (the start). Lives in: nowhere since D560 (the presenters introduce themselves live).

### D510 · No fanfare before a round's intro or the night's opening · 2026-12-04 · Active; built (5282092d), in Mac app 0.1.12 (mac-v0.1.12 on 762fb409)
«Introducció» (and «Començar la nit») starts the round's intro music with nothing over it. The user: "We dont need a fanfare before the intro. it is a nice idea, but ihavent found any sound i like. if i find some, i may add it. for now, the intro song itslef has a nice start".
By: the user (to session e0008a33). Source: apps/show/docs/HANDOFF.md › For the Orchestrator (4 Dec), item 3. Amends: D198, D202 (the round fanfare). Lives in: requirements/show-and-music.md › Music for each moment («Anunci»).

### D511 · The chime is never trimmed; the voice came in over its tail · 2026-12-04 · Amended by D560 (no voice follows it), D588 (its level)
The chime is the user's ElevenLabs sound, played whole: "dont trim the chime sound, simply overlap them on the right time". The voice came in 2.4 s into it, one beat after its last hit (the session's pick, to tune by ear). Since D560 no voice follows it: «Anunci» rings the whole chime under Parlem's duck.
By: the user (to session e0008a33); the 2.4 s the session's. Source: apps/show/docs/HANDOFF.md › For the Orchestrator (4 Dec), item 4; 5282092d. Amends: D204 (a chime first). Lives in: apps/show/docs/protocol.md › `hold` («Anunci»).

### D512 · No tabs at the doors on the console · 2026-12-04 · Active; built (d82720a8), in Mac app 0.1.12 (mac-v0.1.12 on 762fb409) and cloud 929b7c6e
The user: "Before starting the night, remove the tabs panel". At the doors the doors panel takes the left column, with round 1's prizes scrolling inside it, as the Break's do (D464). The effect pads go with the tabs there; the remote still plays effects.
By: the user (to session e0008a33). Source: apps/show/docs/HANDOFF.md › For the Orchestrator (4 Dec), item 5. Amends: D187 (the tabs, at the doors). Lives in: requirements/screens.md › Console (Tabs, At the doors).

### D513 · The doors panel counts down to the start · 2026-12-04 · Active; built (d82720a8), in Mac app 0.1.12; amended by D560 (the voices' parts gone), D591 (in words)
The user: "Before the show starts, in the console, i want to see the time until the next voice anoucement. and also the time until the quina starts (6pm). And i want to be able to play them earlier, or repeat". Built: «Inici previst: 6:00 pm» and «d'aquí a 42 min» (whole minutes rounded up, «Ara» at the start, then «+3 min» in the Drift chip's red); the next voice with «Fes-la sonar ara» and «Repeteix» (`voicePlay`). The voice parts went with D560; the start's countdown stays.
By: the user (to session e0008a33). Source: apps/show/docs/HANDOFF.md › For the Orchestrator (4 Dec), item 6; d82720a8. Lives in: requirements/screens.md › Console (At the doors).

### D514 · The final-lap fanfare never before a climb's 7th song · 2026-12-04 · Active; built (d86d1f5d), in Mac app 0.1.12 (mac-v0.1.12 on 762fb409); the number to confirm by ear (U13)
The user: "the mario kart last round sound played on the 2nd or 3rd song, it was too early. set a minimum it can show". The "Final Lap!" fanfare («Última volta») now waits for 6 songs landed since the round's start, the Line's confirmation or the Desgraciat's start (`ENGINE.finalLapMinSongs`). The minimum is the user's; the number 6 is the sound session's, to confirm with the user at the listening pass.
By: the user; the number the sound session's default. Source: apps/show/docs/HANDOFF.md › For the Orchestrator (4 Dec), item 7. Amends: R2-Q18's fanfare (when it may play). Lives in: requirements/show-and-music.md › Phase, Heat and the Final Lap.

### D515 · The Windows fail song: no Failure fanfare before it, and louder · 2026-12-04 · Superseded by D563 (the level), D564 (removed)
The user: "it was i too low bolume, and also the fail fanfare shouldnt play, because the windows song already has a fanfare". Its sidecar became `{"repeat": true, "fanfare": false, "gainDb": 6}` (the +6 dB the session's, measured 6.5 dB under the other fail songs). On 5 Dec every fail song was levelled at the cause (D563, `gainDb` gone) and the song itself removed (D564).
By: the user (to session e0008a33). Source: apps/show/docs/HANDOFF.md › For the Orchestrator (4 Dec), item 8; 675c85fd; in Mac app 0.1.12. Amends: D458 (the new Windows file). Lives in: nowhere since D564.

### D516 · The voices louder, the music lower under them · 2026-12-04 · Superseded by D560
The user, after the 4 Dec test game: "voices should vave a way higher volume"; "when voices play, the background song is too loud, either make it way les loud". Every voice cue +7 dB, the music −18 dB under it (0.3 s down, 1.5 s up). Gone with the voices on 5 Dec.
By: the user. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 1; fb3d6729, in Mac app 0.1.13 (mac-v0.1.13 on 1e886705). Amends: D204 (the duck's depth). Lives in: nowhere since D560.

### D517 · The projector's start screen shows every logo whole and bigger · 2026-12-04 · Active; built (c4764671), live since cloud 7a519d21 (from 1e886705)
The user: "The farmacia sinia torreslogo looks cutt off at the bottom on the projector starting screen"; "we can make the logos a bit larger if the top pading is made smaller." Every sticker whole, 210 px, the top padding 32 px, the gaps 24 px. D309 and D336 stand.
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 2. Lives in: requirements/screens.md › Projector (Before the Game).

### D518 · Every card price on a screen is comandes's; before the Game, every card type's · 2026-12-04 · Active; built (211e5a5a, c4764671, 7b8d4ff6, 8140749e), in Mac app 0.1.13 (mac-v0.1.13 on 1e886705) and cloud 7a519d21
The user: "Only the normal card shows the price. in the start the especial should also show the price. and make sure they use the prices from comandes." Before the Game the projector shows each card type's price; the Break (projector and phone) shows the coming round's card at its comandes price. Every screen asks `/card-prices.json` at its own origin: the cloud's public route, or on the laptop the relay, which forwards to the cloud its link is connected to. No price shows while comandes isn't linked or reachable, or while that card is off sale. card-types.json's price rules only set comandes's prices (D403).
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 3. Amends: D61 and U5's answer (only the coming round's price), D69's wording on screens. Lives in: requirements/screens.md › Projector (Card prices); requirements/operations.md › Ordering through comandes.

### D519 · «Ritme» only on the round's screen · 2026-12-04 · Active; built (221bc97d), in Mac app 0.1.13 (mac-v0.1.13 on 1e886705) and cloud 7a519d21
The user: "the ritme panel is not needed when outside a round. remove it, and only show in round screen." «Ritme» shows in play and its Shuffle, never at the doors, in the Break or at an Intro; a Pace picked stays (D471), and the console's + / − keys step it in any scene.
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 4. Amends: D471 (its placement in the Break and at the Intro). Lives in: requirements/show-and-music.md › The presenters' actions.

### D520 · The garland's bulbs pulse on the beat, on the projector and the phones · 2026-12-04 · Active; built (1e6c8093), in Mac app 0.1.13 (mac-v0.1.13 on 1e886705) and cloud 7a519d21
The user: "the light bulbs can be made animated to the beat? everywhere in projector and player app." `bulb-beat`: the bulbs' halos pulse on the playing song's beat (a slow idle pulse with no song), on top of the Heat's pattern, on the projector's round and Celebration garlands and the phone's. On 5 Dec, asked about the garland behind open drawers: "keep animating, of course".
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decisions 5 and 38. Lives in: requirements/screens.md › Projector, Player app; packages/ui/ANIMATIONS.md › bulb-beat.

### D521 · The beat never stops: it glides through a change of song · 2026-12-04 · Active; built (1e6c8093, 090dd80f), in Mac app 0.1.13 (mac-v0.1.13 on 1e886705) and cloud 7a519d21
The user: "the beat animations (all in general) suddenly stop when a song is transitioning. please keep them moving and smothly adjust the speed and timing when a change happens." `beat-glide`: the marks and the bulbs glide to the next song's grid in 1.6 s, and to a 50-a-minute idle pulse with no beat; a page opened mid-song takes the beat at once. The pure module is packages/rules/beat-glide.ts.
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 6. Amends: D289 (the marks stood still through a Spin), ANIMATIONS.md's `mark-bob`. Lives in: requirements/screens.md › Player app (Collapsed cards); packages/ui/ANIMATIONS.md › beat-glide.

### D522 · One still «Afegir cartrons» across Historial and Cartrons · 2026-12-04 · Active; built (928611f9), live since cloud 7a519d21 (from 1e886705)
The user: "when i switch between history and cartrons, the «agegir cartrons» and 2 buttons, make layout shift when the animation ends. Can we make that that content is fixed and changing tab doesnt move it?" With no cards and nothing sounded, one «Afegir cartrons» sits outside the sliding views and stays still while they slide.
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 7. Amends: D290. Lives in: requirements/screens.md › Player app.

### D523 · Bigger icons in the phone's corner buttons · 2026-12-04 · Active; built (928611f9, 4d4ed5f3), live since cloud 7a519d21 (from 1e886705)
The user: "the corner buttons icons can be made larger". A 60 px sticker on a 14rem disc, the sticker and the word 15 px from the side and the bottom, measured to the ink.
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 8. Amends: D87, D448 (the corners' size). Lives in: apps/player/README.md; the DS page.

### D524 · A teaching empty Historial · 2026-12-04 · Active; built (928611f9, 61c7fb23, 0d62518d), live since cloud 7a519d21 (from 1e886705)
The user: "on the history tab, instead of showing «Encara no ha sonat cap canco», use that space to teach the user what that screen will have … a svg with the drum, a short text under it, and on the bottom, 2 arrows … pointing to the info and barra. and also a big add card button floating in the center." With cards and no song yet: the drum sticker, «Aquí veuràs les cançons a mesura que sonin», a big «Afegir cartró», and two notes over the corners, «Horari i premis» to Info and «Demana a la barra» to Barra while it shows. On short phones the drum goes first, then the notes, then the words: nothing overlaps (the lead's review).
By: the user, after the 4 Dec test game; the no-overlap rule the lead's. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 9 and its Lines for docs/. Amends: D290 (Historial's empty case). Lives in: requirements/screens.md › Player app.

### D525 · The afro nino in the welcome · 2026-12-04 · Active; built (928611f9), live since cloud 7a519d21 (from 1e886705)
The user: "i dont like the nino siting in top right. use another one. i want the afro."
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 10. Lives in: apps/player (the welcome).

### D526 · The phone's header counts down to the start · 2026-12-04 · Active; built (928611f9), live since cloud 7a519d21; amended by D591 (in words)
The user: "where usually the round name is here is empty. we can use that sapce to show a countdown remaining to start the game." Before the Game the header shows the countdown in the round name's place, «Comencem de seguida!» at zero; the welcome's plate shows «Comencem cap a les …» alone. Built as «Falten 24:55»; since D591 in words («Falten 25 min»).
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 11. Amends: D21, D61 (the preview before the Game). Lives in: requirements/screens.md › Player app (Before the Game).

### D527 · «Cartró #n afegit»: the picked icon morphs into its disc · 2026-12-04 · Active; built (60fe725e, f4d82c15), live since cloud 7a519d21 (from 1e886705)
The user: "the selected icon should move and scale from the form to the big check on the center of the screen". The picked icon morphs into the big disc (a view transition), and «Desar» fades out before «+ Un altre» and «Fet» fade in. (The screen's scroll was a bug: D559.)
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 12. Amends: D241 (the screen's motion). Lives in: requirements/screens.md › Player app; packages/ui/ANIMATIONS.md.

### D528 · The sky and the bottom fade stay fixed to the device · 2026-12-04 · Active; built (928611f9), live since cloud 7a519d21; amended by D595 (the bottom fade, being redone)
The user: "on android, when the vh changes, the bg is fixed to the top edge … can we make that it is fixed on the device?"; "the gradient on the bottom edge … suddenly hides … we dont need to hide it." The sky, the your-song layers and the offline veil are fixed to the device (the large viewport, by the bottom edge), and the bottom fade never hides.
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 13. Amends: D220 (full-screen layers). Lives in: requirements/screens.md › Player app.

### D529 · Android's status and gesture bars stay as they are · 2026-12-04 · Active
The user: "on android PWA, can we make that the status bar and gesture bar … is transparent?", then "for the edge-to-edge did the agent search online? tell him to research more." Researched again: not possible on stable Chrome (`WebAppShortEdgesCutoutMode` is off by default at Chromium's head); the app is ready for it, and apps/player/README.md says how to try the flag. On 5 Dec: "android bars still the same, but we can't do anything about."
By: the user. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decisions 14 and 38; 1d147cfe. Lives in: apps/player/README.md.

### D530 · The phone remembers the view shown after adding a card · 2026-12-04 · Active; built (928611f9), live since cloud 7a519d21 (from 1e886705)
The user: "it should remember the open tab and go back to it." The view shown after adding a card is saved on the device as a tap or a swipe would be.
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 15. Amends: D19 ("remembered per device"), D73 ("for this visit only"). Lives in: requirements/screens.md › Player app.

### D531 · A round's Intro on the phone: no prizes, «Parlen els presentadors» · 2026-12-04 · Active; built (928611f9, 08be6021), live since cloud 7a519d21 (from 1e886705)
The user: "dont show the prizes. remove that. on the first round you can simply keep showing what was before, with the top part updated. and in the other rounds, same as the break." and "on the top where we ususally have the roud number, we can show something that tells players presenters are speaking/telling the prizes". In an Intro the home shows no prizes and the header says «Parlen els presentadors» (with a mic). The night's first round keeps the welcome with Historial | Cartrons; every later round keeps the Break page, titled with the round being introduced («Quina 4»), with no countdown card, until its Shuffle. Info › Premis still unlocks at the Intro (D244).
By: the user, after the 4 Dec test game; the later Intros' title the lead's call after the verify. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 16. Amends: D473 (its page also covers the later Intros). Lives in: requirements/screens.md › Player app.

### D532 · A tile and its open card morph part by part · 2026-12-04 · Active; built (dd6cd695), live since cloud 7a519d21 (from 1e886705)
The user: "The expand/collapse card animation, uses generic fade scale. i want that the elements actually morph so they are the same: song slots, frame, icon, header, label, number." Opening and closing a card morphs its frame, header, mark, label, count and the 12 slots, replacing the fade-scale.
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 17. Amends: D289 (`tile-open` "grows out of its tile"). Lives in: requirements/screens.md › Player app (Collapsed cards); packages/ui/ANIMATIONS.md.

### D533 · No words on the phone's drum before the round's first landing · 2026-12-04 · Active; built (928611f9), live since cloud 7a519d21 (from 1e886705)
The user: "on the now playing/drum. there's no need to say «encara no ha sonat cap canco», simply remove that text." The drum shows no words before the first landing, except «Quina sonarà?» while the first Spin waits.
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 18. Lives in: requirements/screens.md › Player app.

### D534 · Info: «Horari | Premis», a clock and a trophy, the last tab remembered · 2026-12-04 · Active; built (5a215fc3), live since cloud 7a519d21 (from 1e886705)
The user: "the info corner button should show the tabs in this order: Horari and then Premis. Horari should be the default one. and it should remember the one you had open before closing, so opening again goes tot he same (session storage)."; "the info tabs should have icons, a clock and a trophy". The last tab is kept for the visit (sessionStorage).
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 20. Amends: D244, D448 («Premis | Horari»). Lives in: requirements/screens.md › Player app (Ordering's corner buttons); apps/player/ordering/UX.md § 2.2.

### D535 · Horari: «Benvinguda», live predictions, real start times, the Descans with its minutes · 2026-12-04 · Active; amended by D637, D640; built (d7395bd0, d94bf4f1), live since cloud 7a519d21 (from 1e886705)
The user: "on the schedule, before quina 1, add the opening … pick the best one", then "«Benvinguda» is fien"; "th schedule should update in realtime with predictions. and the past events have the actual time they started, withut the ~. it is always updating, even if the game starts late."; "in schedule rename primer descans to simply descans, and indicate how many minutes". Horari's rows: the doors, «Benvinguda», the rounds, «Descans · 10 min» (numbered only when a night has several), «Fi». Past rows show their real start; the rest a live «~» at one pace for every round still to play (8–40 min, the Desgraciat half), with a 5-minute opening before Quina 1's Shuffle and «Fi» at the walk's end. On 5 Dec the user asked for «Benvinguda» at 6 pm and Quina 1 five minutes later, moving when late ("i think benbinguda in shcedule doesnt show a time. it should be 6pm, and the first quina start 5 min later"): that is how it works on the live plan; the blank was the 4 Dec test game on the live feed. Answers U168.
By: the user, after the 4 Dec test game; the pace model the lead's (H's d94bf4f1). Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decisions 21–23 and 54. Amends: D150, D192 (Horari's rows and words). Lives in: requirements/screens.md › Player app; event.md › Rounds per night.

### D536 · Premis: every prize a row in the organizers' order, the club's logo, a pager that stays put · 2026-12-04 · Active; built (b8005f88, a5012725, 503c8894, 9e4a795b), live since cloud 7a519d21; amended by D570, D575, D576
The user: "the prizes provided by barrakudes use the barrakudes logo, not the gift box."; "I dont like having a prize highlighted, remove the white card that shows the main prize, and simply put it in the list."; "the prizes should be ordered form most valuable/cool to least. this order will be decided by organizers."; "no need to show the prize count"; "make a component that is full width and is the title linia o quina, so it is a title and also a separator"; "when i scroll down the quina stepper also scrolls a bit, but it should be fized as part of the header." Built: one list per bundle under the new DS TitleRule, in the plan's order, none highlighted, no count; a prize with no sponsor (or the `barrakudes` sponsor) shows the club's logo; the round selector stays put as part of the header (and its arrows no longer freeze the page, D559).
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decisions 24–27. Amends: D244, D343. Lives in: requirements/screens.md › Player app.

### D537 · Song pushes, opt-in in Ajustos · 2026-12-04 · Active; built (c1dc20db, 1901f5bf), live since cloud 7a519d21 (D1 migration 0005 first); amended by D562 (cover and words)
The user: "If the player wants, When player has a song and is not in the app, would be nice we showed a push notification. this can be configured in setttings. dont prompt the user, simply leave it in settings…". Ajustos › «Cançons dels teus cartrons», off by default and never prompted. Delivery (the lead's design): each matching phone gets each push once, in landing order; the GameRoom queues each landing and drains six phones at a time with a saved cursor, at most 2,000 of Workers Paid's 10,000 subrequests per drain (D442); retried only after a 429 or 5xx, dropped 5 minutes after the landing. Answers U194: not (a), (b) or (c) as asked, but a push per landed song on the phone's own cards, opt-in.
By: the user, after the 4 Dec test game; the delivery the lead's. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 28 and its Lines for docs/. Lives in: apps/show/docs/protocol.md (Song pushes); requirements/screens.md › Player app.

### D538 · Ajustos › Avisos: the orders' switch, the iPhone install gate, «App instal·lada» · 2026-12-04 · Active; built (1901f5bf, 47c183b3, afde4d34), live since cloud 7a519d21; amended by D571 («Notificacions»)
The user: "we should also show the notifications settings in the settings menu."; "for ios users, when we have notifications toggles, we should tell them that the app has to be installed, and show him how to do it."; on the Order page, "when user accepts getting order notifications, we can move that option to settings and clean space on the order page."; "\"Ja tens l'app\" i preffer \"App instalada\"". Ajustos › Avisos has «Cançons dels teus cartrons» (D537) and «Comandes»; on an iPhone's Safari tab both wait for the installed app, with «Com s'instal·la»; the Order page's «Avisa'm» folds away once on; «App instal·lada».
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decisions 29–30; apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), row 24. Amends: D401 (UX.md § 9), D221 («Ja tens l'app»). Lives in: requirements/screens.md › Player app; apps/player/ordering/UX.md § 9.

### D539 · The night's images are precached; JPEG XL in a `<picture>` · 2026-12-04 · Active; built (b446173e, 27a787a0), live since cloud 7a519d21 (from 1e886705)
The user: "it should download the covers in the background … i preffer jpeg XL.", then "chrome does support jpeg xl, so we're fine https://caniuse.com/jpegxl", then "does he simply use a <picture> element? that's how i expect it". The service worker fetches every cover and the plan's logos at idle, low priority; every image on screen is a `<picture>` with JPEG XL first and JPEG or PNG after. Never WebP.
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 31. Amends: D222 (the worker cached only the shell). Lives in: requirements/screens.md › Every screen, Player app.

### D540 · A 3D edge is paint, never room · 2026-12-04 · Active; built (2e17eafa), live since cloud 7a519d21 (from 1e886705)
The user, on the order pill: "the slight white shade on the bottom of the pill takes space and moves everythig slightly up … that element should not be part of the layout … this mistake may happen in other components." Every design-system component centres its content on its whole face, as Button does: RadioCard, MiniCard, SummaryBar, ChoiceChips, QuantityStepper and DestinationLine had padded theirs above the edge.
By: the user, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 32; apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), row 27. Lives in: the design system's recurring rules (packages/ui/README.md).

### D541 · `npm run gate`: every push check side by side · 2026-12-04 · Active; built (3434bc86, 53f8fbed)
The user (to another session): "i think it is too much time what we have to wait every time we want to push a change". `npm run gate` runs the show's, cloud's, tools', ordering's and Mac app's tests, the lint, pytest and the e2e side by side, about 250 s (it was about 550 s), and fixes flaky tests at their cause.
By: the user. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 33. Lives in: the root package.json; the handoffs' gates.

### D542 · Alcohol shows comandes's «no one under eighteen» sign · 2026-12-04 · Active; built (8bca0a42, ba04a28b), live since cloud 7a519d21 (from 1e886705)
The user: "for the over 18 age items, use No One Under Eighteen circle icon, The number eighteen with a red stroke through it."; then "the 🔞 is vertically missaligned in has demanat, and maybe more places". comandes's `sign-18.svg` (`AdultsMark`, «Només per a majors d'edat») replaces «+18» on the menu's rows, the product page, the Order page's lines and before «No venem alcohol a menors.», centred on its text's line everywhere; still no ID words (D478).
By: the user, after the 4 Dec test game. Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), row 1. Amends: D478 (its «+18» mark). Lives in: requirements/screens.md › Player app (Ordering); apps/player/ordering/UX.md.

### D543 · The Menú: no category chips, a wrapping «Esgotat», the stepper with «›» · 2026-12-04 · Active; built (8bca0a42), live since cloud 7a519d21 (from 1e886705)
The user: "we have few itens, so we dont need the shortcut pills at the top. remove them in the player app"; "when a item has run out … the esgotat banner looks ugly and is cut"; "I want a button that looks like the other + buttons, but with a > icon instead … the number shows like on the normal [- n +] component, it simply doesnt have the - button." No category chips and no scroll-spy; the off-sale note wraps; a row with choices shows the stepper with «›»: «›», «− n ›» (one configuration), «n ›» (several).
By: the user, after the 4 Dec test game. Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), rows 2, 4 and 5. Amends: apps/player/ordering/UX.md § 4.3 (the chips, «Tria ▸»). Lives in: apps/player/ordering/UX.md § 4.3.

### D544 · comandes's data: fewer sublines, the Xarrup's shot glass, names without «amb» · 2026-12-04 · Active; done in comandes (7eb5906, 567e44e, ca85eca), live on staging and production
The user: "i like having the option to add a subline to the items but we can remove some. the clara and palitos are not needed"; "i dont like the xarrup illustration … just in case you know a xarrup is a shot", then "I want (a) Classic shot glass"; "vodka amb llimona i preffer simply vodka llimona (without amb), same for when redbull". comandes's data: no subline on Clara and «Palitos, fuet i formatge» (the feature stays); the Xarrup and the Jägerbomb's glass drawn as a classic shot glass; «Vodka llimona», «Vodka Red Bull», «Jäger Red Bull» and their plurals. quina's mock and e2e follow.
By: the user, after the 4 Dec test game. Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), rows 3, 7 and 8. Lives in: comandes's catalog data.

### D545 · The product page: picture cards, one option group at a time, illustrated quick picks · 2026-12-04 · Active; built (8bca0a42), live since cloud 7a519d21 (from 1e886705)
The user: "inside the item page, i want to show the ilustrations of the options, so using pills is not suitable", then "I want (e) The grid, one group at a time. but on the suggestion chips: chips with a small illustration." DS `ChoiceCards`: a done group folds into its pick with «Canvia», a later one waits («Primer tria l'alcohol»); grids of 2, 3, 2×2 or rows of 3 with 96, 80 or 72 px pictures; the `group-fold` view transition; quick picks with the combination's own sticker.
By: the user, after the 4 Dec test game. Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), row 6. Amends: UX.md § 4.4 (option chips). Lives in: apps/player/ordering/UX.md § 4.4.

### D546 · The Cistella's footer is the pay button with the amount; the total sits under the lines · 2026-12-04 · Active; built (8bca0a42, e556d597, 3b4f90e4), live since cloud 7a519d21 (from 1e886705)
The user: "The bottom part with the total and pay, has scroll inside and should not."; "maybe on the bottom part we dont need to thos the total and info about us … the pay button already has the total amount. make sure it alwaysshows the amount … if we just have the button we can use a gradient or nothing under the button."; "iva inclos, i preffer it has lower visual hyerarchy than the title total". No inner scroll; the footer is the pay button alone over a fade, always with the amount (a blocked button: the reason, then «Demana i paga 7,50 €»; a wallet: the amount beside Stripe's button); the total, with a small muted «IVA inclòs», under the lines. A payment's trouble is a red Notice in «Com pagues?».
By: the user, after the 4 Dec test game. Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), rows 10 and 11. Amends: D487 (the footer's total and legal lines). Lives in: apps/player/ordering/UX.md § 4.5.

### D547 · «Qui ven i condicions» opens comandes's legal texts in a drawer · 2026-12-04 · Active; built (5a03f44d, 8bca0a42; comandes pin 64e6ac4), live since cloud 7a519d21 (from 1e886705)
The user: "we can simply put a info link button that moves that info to a separate drawer … the legal texts should also be provided via api so we can display them in the quina app without leaving." A `LegalDrawer` («Condicions») with comandes's `GET /events/{id}/legal` (comandes c84b762).
By: the user, after the 4 Dec test game. Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), row 13. Amends: UX.md § 8 (the footer's legal lines, the «Qui ven» Dialog). Lives in: apps/player/ordering/UX.md § 8.

### D548 · The Cistella's lines: one row, tap the item to change it · 2026-12-04 · Active; built (5929de80), live since cloud 7a519d21 (from 1e886705)
The user: "the line items are missaligned"; "instead of "canvia" link button, i preffer you put the generic item name under … make a button next to the delete button, that is a pencil and has the same shape."; "prize in line may be a little too small."; then "the cistella items are wrong. they are too high and too much whitespace"; "for the cart items, tell the agent to search online best practices, and maybe we have to do a very diferent approach. i can see the options (as mokups, not code) and decide the best"; then "(b) One row, tap the item to change it" (https://claude.ai/artifact/NpMrX28ua8jEwMLKD4Gtyb). One row of about 55 px: the sticker, the name with the generic name faded under it, the stepper, the total; the sticker, the name and a small pencil are one button that opens the product page; − at 1 is the bin; names wrap to 2 lines, then an ellipsis.
By: the user, after the 4 Dec test game. Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), row 14. Lives in: apps/player/ordering/UX.md § 4.5.

### D549 · «Com t'ho donem?»: two cards side by side with line drawings, R3-S1 · 2026-12-04 · Active; built (8bca0a42, ba04a28b, 70097850), live since cloud 4824fbfb (from 70097850)
The user: "the selector to pick if we bring it or they come, should be 2 options side to side, each with a better, medium svg … waiter bringing it or you taking it."; then "t'ho portem ilustrations, i like what they display, but i dont like the style nor the hand on the right one. i expected somethign monocolor"; then, from the third round of drawings, «R3-S1, but make the serve gand less long. make it directly in the code». Two cards side by side, drawn as monocolour line icons in the card's ink: `tray-hand` («Te la portem»: a pint and a small glass on a tray, on an open hand) and `pint-hand` («A la barra»: a fist lifting a pint off the bar), the beer the one solid part. The pending A/B/C pick of the pickup drawing is closed by R3-S1.
By: the user, after the 4 Dec test game. Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), row 15, and Waiting on the user, item 2; apps/cloud/docs/deploy-plan.md's 5 Dec row for 4824fbfb. Amends: D491 (RadioCards). Lives in: apps/player/ordering/UX.md § 4.5; COMPONENTS.md.

### D550 · «On et trobem?» under both handover cards · 2026-12-04 · Active; built (8bca0a42), live since cloud 7a519d21 (from 1e886705)
The user: "the location now doesnt need to be indented, nor a label for then a la barra is picked. dont present the question as "where you want the order" but rather "where are you sitting" or "where can we find you"". The location line is its own section, «On et trobem?», under both cards, with no kicker.
By: the user, after the 4 Dec test game; «On et trobem?» the session's pick (alternative «On seus?», which doesn't fit a typed place or standing players). Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), row 16. Amends: D499 (the line under the picked card), D491. Lives in: apps/player/ordering/UX.md § 4.5.

### D551 · The Cistella's small looks: one section-title look, a gold checked card, «En rebre-ho»'s banknote · 2026-12-04 · Active; built (cca0cd7c, 155e3156, 8bca0a42), live since cloud 7a519d21 (from 1e886705)
The user: "the com et cridem title looks diferent from the other titles."; "a radio button … have a glitched selected state."; "the en rebre-ho icon i dotn like. it looks like stop hand gesture." One SectionTitle look across ordering (DS B17), «COM ET CRIDEM? · opcional» included; a checked RadioCard has a gold face, ink words and a gold edge; «En rebre-ho» has a `banknote-coin` icon.
By: the user, after the 4 Dec test game. Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), rows 17–19. Lives in: apps/player/ordering/UX.md § 4.5; COMPONENTS.md.

### D552 · «Com pagues?»: one slim row of the methods that work, with no hint of the others · 2026-12-04 · Active; built (8bca0a42, ba04a28b, fd8beabc, e780af1d), live since cloud 5c4af2b5 (from f96a49d4)
The user: "the com pagues options feel too fat/big. can we use a more elegant UI?"; "i guess apple pay and google pay ar enot shown because they are disabled in the test … check why"; then "remove the "Perque no surt apple pay..." that was a question i was making you. the user should nt event know it is an option if he doesnt get it." One slim row of cards showing only the methods known to work; a wallet joins once its element says yes, and the row is drawn once every wallet has answered (5 s at most). The cause of the missing wallets was quina's own: each wallet's Express Checkout Element was `auto`, which hid it unless the browser confirmed a saved card; now `always`.
By: the user, after the 4 Dec test game. Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), rows 20 and 21, and The wallet finding. Amends: D487 (the stacked list; each method's own button stays). Lives in: apps/player/ordering/UX.md § 7.1.

### D553 · A mistake at «Paga» scrolls to it · 2026-12-04 · Active; built (8bca0a42, e556d597), live since cloud 7a519d21 (from 1e886705)
The user: "when i click paga, if there's a mistake it should scroll to the wrong inputs (for example wrong card)". A card error scrolls to Stripe's field and focuses it; the blocked «Paga» stays tappable and scrolls to what's wrong, «On et trobem?» included.
By: the user, after the 4 Dec test game. Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), row 22. Lives in: apps/player/ordering/UX.md § 4.5.

### D554 · The order's confetti fills the screen · 2026-12-04 · Active; built (e2784dca, c1a9fe42), live since cloud 7a519d21 (from 1e886705)
The user: "the order animation confeti looskbad. it is tiny. please use a proper confeti/particle library". `canvas-confetti` 1.9.4 over the whole screen (packages/ui/motion/confetti-burst.ts), loaded by a dynamic import.
By: the user, after the 4 Dec test game. Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), row 23. Lives in: apps/player/ordering/UX.md § 4.7; packages/ui/ANIMATIONS.md.

### D555 · The order pill's look: a status word on a solid colour with stripes; ✓ and ✕ solid · 2026-12-04 · Active; built (e7fa8fa9, 8a367c1f), live since cloud 7a519d21 (from 1e886705)
The user: "It is very empty in the center. We could show the status "Preparant", "venint"... (dont use those exact words, think what are the best ones, mine are just an example)"; "the animated crcle on the product image is a good idea, but i dont like execution. i think would be better to make a solid color pill and a animated bg, like the hold buttons in console."; "in the order pill when it has a icon such as check or x, i dont like how it looks because it has transparency. think about a diferent method". A status word in the middle («Per pagar», «En marxa», «A la barra!», «A punt», «De camí», «Gaudeix!», «Cancel·lada», «Caducada»; the session's words); a solid fill in the moment's colour (orange to pay and while made, green once ready, slate when cancelled), panning R3's stripes while the bar works on it, the sticker's ring gone; ✓ and ✕ in a solid disc in the sticker's place.
By: the user, after the 4 Dec test game; the words and colours the session's. Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), rows 25, 26 and 33. Amends: D484, D493 (the pill). Lives in: apps/player/ordering/UX.md § 5.2.

### D556 · The order pill's motion: it rises and sinks on a spring, an effect per event; its drawer opens from the bottom's centre · 2026-12-04 · Active; built (e7fa8fa9, 217fb054, 2f997c92, 8a367c1f), live since cloud 7a519d21 (from 1e886705)
The user: "when we show the pill, elements inside should nto move arround (now the order number slides left). thepill should slide up from the bottom of the screen. and to hide, same, slide under it. use a elastic easing"; "when order changes state or the pill elements change. we should have joyful ,and meaningful animations. also using particles or light beams … (the effect should end automatically if user is not required to do an action)."; then "a-05-home-part-ready-alert make the beams way longer"; "when i tap it, the animation to open the order drawer should not be the same as when i tap the corner button. in this case it should come from the bottom center". The pill rises from under the screen's edge on `--ease-bounce` and sinks with a back-in, nothing inside it moving; an effect per event (`PILL_EFFECT`: big or small confetti, a pop, a shake, a shine); a pickup waiting at the bar turns gold beams behind the pill (twice the screen's longer side, on the home only) with a confetti puff every 4 s until the player looks; a tap opens the bar drawer out of the bottom's centre.
By: the user, after the 4 Dec test game. Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), rows 28, 31 and 32. Amends: D493 (adds the beams and confetti to the sticky alert). Lives in: apps/player/ordering/UX.md § 5.2; packages/ui/ANIMATIONS.md › Ordering.

### D557 · The pill stays under the drawers; the drawers' banner is back · 2026-12-04 · Active; built (1f6409a8), live since cloud 7a519d21 (from 1e886705); the banner's look D573
The user first said "The pill showuld not hide when a drawer is opened. it should stay there and keep updating", read as the pill drawn over every drawer; then "why did you change the order pill to be always on top? is there a reason? I thought it wasnt that important, and it could be just in the homescreen", and: "i literally meant that when a drawer opened the pill did a hide animation. what i did not mean is that i wanted the pill to overlap the draewer. i want the drawer to cover (so it becomes hidden) the order pill. so the pill is in the same place when i open the drawer and when i close it (exept if it expanded, or finished fo course)". The pill is the home's only: the drawers' sheets cover it with no motion of its own; while covered it keeps its look, and what changed meanwhile plays when the home shows again (beams and puffs wait). The drawers' banner is restored as it was on 3 Dec (the user's choice (a)).
By: the user, after the 4 Dec test game. Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), row 30 and Waiting on the user, item 1; 1f6409a8; packages/ui/HANDOFF.md › Waiting on the user ("the pill under drawers (b)"). Amends: D484 (the banner), D493 (where the sticky alert shows). Lives in: apps/player/ordering/UX.md § 5.2.

### D558 · «Número de comanda» · 2026-12-04 · Active; built (8eada455), live since cloud 7a519d21 (from 1e886705)
The user: "dont say "El teu numero" it is too general, number of what? it should be shorter and clearer". «Número de comanda» over the order's number on the Order page and «Ara».
By: the user, after the 4 Dec test game; the words the session's (the lead had suggested «Comanda»). Source: apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), row 34. Lives in: apps/player/ordering/UX.md § 13.7.

### D559 · The 4 Dec test game's bug reports, fixed · 2026-12-04 · Active; built, live since cloud 7a519d21 (from 1e886705)
Reports that set no new rule, each fixed at its cause: "the «cartro #n afegit» screen has scroll and it shouldnt" (it fits); "when a card glows on the player app, the glow is cutted of, like overflow hidden." (only the waiting view clips; e8b2d963); "when i tap the arrows, the page freezes …" (Premis's name plates fitted together, the logo scale read once; a5012725); "the cart button, the left of the Cistell atext is cut, may be an overflow hidden." (cca0cd7c); "the Qui ven dialog has no ope animation, only close." (every Dialog pops in again; cca0cd7c); "when the drawer is opened, the list items move from outside the screen, it is glitched" (the Order page's lines are in place; afde4d34).
By: the user's reports, after the 4 Dec test game. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decisions 12, 19 and 27; apps/player/ordering/HANDOFF.md › For the Orchestrator (4 Dec), rows 9, 12 and 29. Lives in: the code and its tests.

### D560 · No recorded voices; «Anunci» is Parlem with the chime · 2026-12-05 · Active; built (9d307e8d, 6f2e043c), in Mac app 0.1.14 (mac-v0.1.14 on 158968aa) and cloud c554e6a4; amended by D567 (Parlem's mode, not a button)
The user: "I spoke with other organizers and we agreed that we wont use the voice off recordings, and our presenters will do it themselves. so you can remove them and instead make a anouncement button, that plays the chime and enters parlem mode. so basically we have parlem without chime and parlem with chime, think what is the best way to put that in the console, and do it." No voice-over at any moment: the voice cues, their commands (`voicePlay`, `voiceSkip`), state and console parts are gone, and the presenters announce the time to the start, introduce themselves and call people back from the bar. «Anunci» is Parlem with the chime (6.0 s, its slider «Campaneta», `chime`; old plans' `volumes.voices` read as `chime`); in Pausa the chime alone. With the show laptop on 0.1.14 ("1 yes"), the eight prepared voices left the media and R2, the chime kept. The drum roll (D203) stays. U176 and U181 are moot.
By: the user (with the other organizers). Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decisions 34 and 43, and its Lines for docs/ (5 Dec, no recorded voices). Supersedes: D198, D202, D204, D508, D509, D516; amends D511. Lives in: requirements/show-and-music.md › Music for each moment («Anunci»); event.md › The night, step by step; GLOSSARY.md › Announcement.

### D561 · Outside a round Parlem holds no track: the set plays on · 2026-12-05 · Active; built (2ce8c2d2), in Mac app 0.1.14 (mac-v0.1.14 on 158968aa) and cloud c554e6a4
The user: "When in parlem during a break (or start and end), the songs dont need to loop. the loop is only meant for the round songs that cannot be disclosed if presenter is not expecting it, but the other music pools they can play normally." At the doors, in the Break and on the end screen Parlem only lowers the set, which plays on from track to track under it: no Repeat. The reason: a Repeat exists so a round's song never lands unheard while the presenters talk.
By: the user. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 35. Amends: D458 (the Repeat's list), D399, D459. Lives in: requirements/show-and-music.md › The presenters' actions; GLOSSARY.md › Repeat; apps/show/docs/protocol.md › `hold`.

### D562 · A song push shows the song's cover, its name first · 2026-12-05 · Active; built (95877337, 04dc561a), live since cloud 307947ec (from 04dc561a)
The user: "can we put the album photo in th enotification? and in the notification content i preffer the first thing is the important data, so the title starts with the song name, and the description with the card label (and if no label, card number)". The title is the song's name, the body starts with the card's label, else its number («Àvia la té», «#123 la té»), with no quotes; the cover is the `icon`; `mutable`, so iOS 26.2+ shows labels.
By: the user. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 36. Amends: D537. Lives in: apps/show/docs/protocol.md (Song pushes).

### D563 · The fail songs play as loud as the songs · 2026-12-05 · Active; built (9c05ed82, 22bb9307, 63d62552), in Mac app 0.1.14 (mac-v0.1.14 on 158968aa); the hold data in R2
The user: "the windoes error remix song is in too low volume, rise it. the other fail songs may also need it, i dont know if the directors song is also at the right volume". Each fail song plays its first half-minute, as the engine plays it, at the songs' loudness (`HOLD.holdMusicLevelDb` −12 → 0 dB; the hold prep trims by those 30 s); `gainDb` goes. Each throw song plays at the trim of the hook it starts from, as a song does. Asked whether a failed Check's Parlem should now duck the fail song: "i told you i wanted them louder. why do you ask again? of course i want": it plays on at the songs' level under Parlem.
By: the user. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decisions 37 and 41, and its Lines for docs/ (5 Dec, the fail songs). Amends: D158 (the reference level), D515. Lives in: requirements/show-and-music.md › Hold music and the Check's sound.

### D564 · The Windows song is no longer a fail song · 2026-12-05 · Active; built (b9812ed4), in Mac app 0.1.14; the media pushed (manifest 2026, 2856 files)
The user: "i decided i dont like how the windows song is, remove it". Its file moved to data/media/hold-rejected/; the fail songs are Directed by Robert B. Weide and Grand Prix - Low Place.
By: the user. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 39. Amends: D458 (its new Windows Error Remix), D515. Lives in: requirements/show-and-music.md › Hold music and the Check's sound; GLOSSARY.md › Hold music.

### D565 · Every open page moves to a new deploy by itself · 2026-12-05 · Active; built (737b9cdb, 91cc52db, 2e65eee3, 7fd18f09, c5baf8c0), live since cloud a63118e7 (from 07bef685)
The user: "i want the cache and service worker to update as soon as theres an update, if they have to reload the site, they must do it. … if we make a hotfix during the event ALL phones must get the update as soon as possible, even if the players dont refresh the screen, updates should come anyways." Every page is stamped with its build, and `/version.json` says which the cloud serves (the phone snapshot carries `build` too); pages check every 60 s and on visible, online, pageshow and reconnect. The player reloads at once unless typing, paying or mid-gesture (drawers restored after); the projector, the consoles and Admin have holds of their own. A rollback reaches open pages once it stays served half a minute. The GameRoom updates `immediate`, so every deploy drops every socket (phones, projector, consoles, the laptop's link), which reconnect with their jitter. The hotfix drill is in the gate's e2e.
By: the user. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 40. Amends: D222 (its reload gate). Lives in: requirements/screens.md › Player app; requirements/operations.md › Where things run; apps/cloud/docs/deploy-plan.md.

### D566 · The narrow order pill keeps its ✓ or ✕ disc · 2026-12-05 · Active; built (8c94d6fe), live since cloud 307947ec (from 04dc561a)
From real screenshots of the pill on narrow phones, A or B (https://claude.ai/artifact/28M2cN4utJbhprMuzsfN4K), the user: "A · live now". The ✓ or ✕ disc stays and the word drops where both can't fit; the word fits the same whatever came before.
By: the user. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 42. Amends: apps/player/ordering/UX.md § 5.2's 4 Dec narrow-slot rule. Lives in: apps/player/ordering/UX.md § 5.2.

### D567 · «Anunci» is Parlem's mode: a chime switch on Parlem's corner · 2026-12-05 · Active; built (311492df, 5e8273e4), in Mac app 0.1.15 (mac-v0.1.15 on ee609eeb) and cloud f8b67ec1; amended by D587 (a tap off while it rings)
The user: "i dont like how the anunci button looks, it feels not like a button from the design system. And makes all other buttons smaller. I think that while not in a round, every time we click parlem, we want the chime. shange the button icon and label to be anunci while not in a round. and remove the current anunci button. In case they dont want the chime, can you add a small switch with an icon (or 1 word label) that enables/disables the chime, on the button corner itself. it changes the icon and label when toggled. if need more vertical room, you can make them taller". A small switch on Parlem's top-left corner (`setAnnounce`, the state's `announce`; a bell, «Campaneta»), on by default at the doors, the Break and the end, off in a round, back to its default when the scene crosses round↔not and at every round's intro. On, Parlem reads «Anunci» with the bell, and a tap that turns Parlem on (from off or from Aguanta) rings the chime; letting Parlem go, Pausa and its end never ring; D234's lock covers the switch. One engine state, so every console, the Wii's − / + and the Mac's ⏯ follow it. On every Parlem button (the cluster, the Check's board, the claim pad, the review); the buttons are taller (a phone's row about 160 px, was about 105).
By: the user. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 44, and its Lines for docs/ (5 Dec batch). Amends: D560 (its separate «Anunci» button, 9d307e8d). Lives in: apps/show/docs/protocol.md › `setAnnounce`, `hold`; requirements/screens.md › Console; packages/ui/ANIMATIONS.md › announce-switch, announce-ring, rolling-swap; GLOSSARY.md › Announcement.

### D568 · The Break's music panel: ⏮ and ⏭ under a smaller «Descans | Pausa» · 2026-12-05 · Active; built (6a9a9086, fd5ec0f4, f830cc44), in Mac app 0.1.15 (mac-v0.1.15 on ee609eeb) and cloud f8b67ec1
The user: "in breaks there's a next song button, can you also add a prev song button? it would have no lavel, just the icon, and it disables when there's no prev song. … move the song pool selector to the right of the panel, make the selector smaller … put the prev & next buttons under the selector using same width. cover song height should be the same as [selector + next] button height". ⏮ «Cançó anterior» (`intervalBack`, off when `intervalMusic.track.previous` isn't true) and ⏭ «Cançó següent», icons only, under «Descans | Pausa» (SegmentedControl xs), together its width, on the panel's right, the cover as tall as the two. ⏮ covers the set's run in its scene (a set picked again in its Break keeps its history). The doors and the end get the same buttons with no picker. Closes U289 as (a): the skip's busy dots in the icon's place.
By: the user. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 45, and its Lines for docs/ (5 Dec batch). Amends: D411. Lives in: requirements/screens.md › Console; apps/show/docs/protocol.md › `intervalBack`.

### D569 · The Mac app: one capsule for the start button, «Preparat»'s green check, «aturat», each address's two symbols · 2026-12-05 · Active; built (03628329, 27dfae39, 4498eb19, c16a2f9d), in Mac app 0.1.15 (mac-v0.1.15 on ee609eeb)
The user: "the engega el show button in mac, when i click shows a darker pill inside the button … and the horizontal padding is non-existent. please do that button properly (and also fix others that may have the same issue)"; "add a creen check next to the word preparat"; "the So nivell slider is weird that is empty when i open the page"; "in adreces , in mac, please add an icon (or icons: console/admin and device/online/local) for each option". The toolbar's button is one glass capsule of its own (`ToolbarButtonStyle`, 37 pt, words 16 pt from each end, the whole capsule pressed), the Estat header's buttons all large at one width; «Preparat» with a green check (subtitle and header; none under a FALLA, on «Preparant» or «No preparat»); So › Nivell says «aturat» while the show doesn't run; Adreces and Pantalles show two symbols per address: what it opens (Console slider.vertical.3, Admin gearshape, screen display) and where (tablet ipad.landscape, this laptop laptopcomputer, online globe). A local `swift build` shows the old look; CI's release build has Liquid Glass (`swift build --build-system native` to see what the user sees).
By: the user. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decisions 46 and 47, and its Lines for docs/ (5 Dec batch). Amends: D357, D369. Lives in: requirements/operations.md › Setting up.

### D570 · The Barra drawer: tab icons, an open-order count, one row per order; Premis's pager · 2026-12-05 · Active; built (60bd67c7, f75c6ae8, f719cddd, fb6a4fbe, 641cb504), live since cloud f8b67ec1 (from ee609eeb)
The user: "in barra drawer, also use icons for the tabs. comandes number can be a filled circle with number inside … in comandes … it looks bad … maybe just aa label is fine", then "it may not need to look like a button … because the coomanda itself is already a button"; "In barra, there's a small pill with the table location. we can remove it, since it is already in the checkout"; "in premis, when it is the next round, remove the pill that says seguent, it is unnecessary"; "aand for desgraciat and especial, they can skip the word quina, so their lables stay similar length as the other roudns"; "you didnt use the correct barrakudes logo. i want the … logo-cercle-taronja.svg . moreover the sticker you made has the wrong size". The tabs have icons («Menú» a glass, «Comandes» a receipt) and the open-order count as an orange disc on «Comandes»'s corner (replacing «Comandes (n)»); Comandes lists each order as one row (OrderRow: number, the state's label in the pill's words, a what-to-do line, up to 3 stickers; «Repeteix» under «Abans» rows; the products only on the Order page); Menú's table chip goes. Premis: no «La següent»; «Desgraciat» and «Especial» in its pager only (Horari and the headers keep the full names); the club's prizes wear logo-cercle-taronja as a die-cut sticker the size of a sponsor's round one (67 px). The rows' alternatives B and C were shown as mockups only.
By: the user. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decisions 48–51, and its Lines for docs/ (5 Dec batch). Amends: UX.md § 4.6 (OrderCard), UX.md § 14 Q5 (a) (the table chip), D244, D536. Lives in: apps/player/ordering/UX.md § 4.6; requirements/screens.md › Player app.

### D571 · Ajustos says «Notificacions», not «Avisos» · 2026-12-05 · Active; built (3abc6c5c), live since cloud f8b67ec1 (from ee609eeb)
The user: "in settongs dont say "avisos" say notifications". Ajustos's section is «Notificacions», and so is the iPhone's line.
By: the user. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 53. Amends: D538. Lives in: requirements/screens.md › Player app.

### D572 · The 5 Dec batch goes out without a review wait · 2026-12-05 · Retired (done)
The user: "when you finish, you can publis the changes directly". The batch was pushed, deployed and released with no review wait; its screenshot page is for the record.
By: the user. Source: packages/ui/HANDOFF.md › For the Orchestrator (4–5 Dec), decision 52. Lives in: the session's handoff.

### D573 · The drawers' order banner is a design-system Notice · 2026-12-05 · Active; built (77eaa692), in Mac app 0.1.16 (mac-v0.1.16 on ff4d512c) and cloud b62d0895
The user, on the green banner above Barra's tabs: "the banner has different border colors on each side. it looks as if it was a unstyled html button.just to clarify in case you didnt: you should use components fromt he design system, and if not make new ones or edit existing. and thatt banner needs to be redesigned to have vetter information hyerarchy and layout." The banner is the DS's E4 Notice (one even outline; it gains `sub` and a `leading` slot): the order's number on a green NumberDisc, then the one thing to do or expect, big («Passa a la barra i digues el 23», «Te la portem a la taula B3»), what it's about quieter under it («Llest: …»), «Veure ›» its only action.
By: the user, on the 5 Dec page. Source: 77eaa692; packages/ui/HANDOFF.md › Before (5 Dec, midday), round 2. Amends: D484, D557 (the banner's look). Lives in: apps/player/ordering/UX.md § 5.2; COMPONENTS.md (E4).

### D574 · Small figures in Londrina's regular cut; a bank card where an order has no number · 2026-12-05 · Active; built (cdb8a274), live since cloud b62d0895 (from ff4d512c)
The user: "use a font weight thinner, the number in bold is hard toread on that font when small", and "When order pill has !, i preffer you use a icon, not a "!" character". NumberDisc's xs and s sizes draw their figures at 400 (`--font-weight-display-small`) with a thinner ink outline; l and xl keep the 900; the cart bar's count and the pill's number follow. An order to pay shows the bank card (`card-pay`) in the number's place, on Comandes's row and in the pill.
By: the user, on the 5 Dec page. Source: cdb8a274; packages/ui/HANDOFF.md › Before (5 Dec, midday), round 2. Amends: D479 (small figures stay Londrina, in its regular cut). Lives in: apps/player/ordering/UX.md § 4.6, § 5.2; COMPONENTS.md (G6).

### D575 · Premis says nothing when somebody else won a prize · 2026-12-05 · Active; built (7d670b8e), live since cloud b62d0895 (from ff4d512c)
The user, on Premis: "Also remove the "ja te guanyador"". The generic «Ja té guanyador» goes; the phone's own win stays, highlighted.
By: the user, on the 5 Dec page. Source: 7d670b8e. Amends: D536. Lives in: requirements/screens.md › Player app.

### D576 · The club's small prizes are one prize · 2026-12-05 · Active; the production plan already so; the sample plan follows (bf9a5827)
The user: "our prizes should be in 1 item when they are small things (medium/big get separated)". A bundle lists the club's small things as one prize («Ampolla de vi, fuet i neules»; «Lot de Nadal», with its detail), and its medium and big prizes one by one. The data is grouped, as the organizers' sheet is: no grouping logic.
By: the user, on the 5 Dec page. Source: bf9a5827. Lives in: requirements/game-rules.md › Prizes and bundles.

### D577 · Parlem and Aguanta keep their words centred on a phone · 2026-12-05 · Active; built (346be282), in Mac app 0.1.16 (mac-v0.1.16 on ff4d512c) and cloud b62d0895
The user, on the phone console at the doors: "the button contents is missaligned and has uneven whitespace". On a button with a corner row (Parlem, Aguanta) the padlock takes the icon's place, and the time sits on the icon's left, so no row is kept for them; a phone's narrow pair keeps the icon over the words, all centred. «Anunci»'s note is «toca: sona la campaneta».
By: the user, on the 5 Dec page. Source: 346be282. Lives in: requirements/screens.md › Console; packages/ui/ANIMATIONS.md › rolling-swap.

### D578 · «Avís als mòbils» from the console's menu and the laptop's Admin · 2026-12-05 · Active; built (39daa988, 0b8f5f31, fa6e745b), in Mac app 0.1.17 (mac-v0.1.17 on 31d78516) and cloud 72acb71f
The user, on the phones' «Avís: …»: "a message from the presenters … I like this, i didnt know we had this feature. can you make that in the console i can add an avis? it can be inside the menu"; then yes to both follow-ups (Admin's field named as the console's, and Admin on the laptop sending it too). A card in the console menu's second column: what the phones show now, a field (200 characters), «Publica» and «Treu», with no confirmation; through the cloud (`notice.set`, `notice.now`) or the laptop's link (`link.notice`, `cloud.notice`). Admin's field is «Avís als mòbils» too.
By: the user. Source: 39daa988, 0b8f5f31, fa6e745b; packages/ui/HANDOFF.md › Before (5 Dec, midday), round 3. Lives in: requirements/screens.md › Console (The menu), Admin; apps/show/docs/protocol.md.

### D579 · The console's Break: «Anunci» and «Llançament» taller, «Introducció» smaller · 2026-12-05 · Active; built (dc3dd1e0), in Mac app 0.1.17 (mac-v0.1.17 on 31d78516) and cloud 72acb71f
The user: "the anunci and llancament buttons can be made taller, and the introuduccio a bit smaller." At 1194×834 Parlem («Anunci») and «Llançament» grow from 142 to 194 px and «Introducció» shrinks from 282 to 228 px; the doors follow, as the same pieces.
By: the user. Source: dc3dd1e0. Amends: D411's cluster. Lives in: requirements/screens.md › Console (During the Interval).

### D580 · Admin's prize reveal: «Una quina a la vegada», «Tots públics» or «Manual» · 2026-12-05 · Active; built (a7d6c6c3), in Mac app 0.1.17 (mac-v0.1.17 on 31d78516) and cloud 72acb71f
The user, on Admin's «Tots secrets»: "same way we have tots secrets, we should also have all public as an option, or manual." `allPublic` (protocol, additive): every planned round revealed from the start, so Premis shows no lock and the console never offers «Revelar premis». «Tots secrets» shows as «Manual» (its id stays `allSecret`). An older Mac app or cloud refuses a plan with `allPublic`: the Mac app and the cloud ship before anyone picks it.
By: the user. Source: a7d6c6c3. Amends: D27 (the "everything secret" option). Lives in: requirements/game-rules.md › Prize secrecy; requirements/screens.md › Admin.

### D581 · The phone's header names the special rounds «Desgraciat» and «Especial» · 2026-12-05 · Active; built (3bc95d5b), live since cloud 72acb71f (from 31d78516)
The user, of the header's «QUINA DEL DESGRACIAT»: "there we can use the short name". The header always shows Premis's pager names; screen readers still hear the full names. The console, Horari, Premis's titles, the projector and Admin keep the full names.
By: the user. Source: 3bc95d5b. Amends: D251 (the swap only when the full name is too wide). Lives in: requirements/screens.md › Every screen.

### D582 · «En preparació», not «Es prepara» · 2026-12-05 · Active; built (f60d5dd3; comandes ba3f78e), live since cloud 72acb71f (from 31d78516)
The user: ""Es prepara" is incorrect and confusing, i prefer "Fent-se" o "En preparacio" o "Preaparant-ho" you know, something on those lines." A part's stage reads «En preparació» («En preparació: Bikini de pernil.»), a late part «Encara en preparació: …», an undone ready «De nou en preparació: …»; the pill's word stays «En marxa». comandes matched it.
By: the user. Source: f60d5dd3. Lives in: apps/player/ordering/UX.md.

### D583 · The phone after the night shows only the sponsors · 2026-12-05 · Active; built (384c3d18, c9e4636c), live since cloud 4b058cfa (from c9e4636c), in Mac app 0.1.18 (mac-v0.1.18 on acc9e0b5)
The user: "Also remove the "Phone · end-of-night summary (Resum de la nit)" only leave the sponsors.", then "Remove the end-of-night summary on the player app. he should simply see the sponsors when it ends." In the scene `after` the home gives way to EndPage: «Gràcies als col·laboradors» and every sponsor's sticker, nothing else (no tabs, no «+ Cartró», no «Gràcies per venir!» or «Fins l'any que ve!»). Info › Premis is unchanged.
By: the user. Source: 384c3d18, c9e4636c. Lives in: requirements/screens.md › Player app.

### D584 · The places page is closed: every place the user didn't change stays as it is · 2026-12-05 · Active
After the user's 5 Dec ask, "when i tell you something i may not know all the places and variations it has. show me the places", a page listed every place showing won states, «Següent» tags, «avís» wording and the special rounds' full names (https://claude.ai/artifact/PVHfHaoJjpy7BCm6EPzUwR). The user acted on places 2, 3, 14, 22, 23 and 24; every other place stays as it is, and isn't asked again.
By: the user. Source: packages/ui/HANDOFF.md › Before (5 Dec, midday), round 3 (250fb11b). Lives in: the code as built.

### D585 · The 2026 cards: 450 normal (#1–450) and 348 especial (#500–847), drawn balanced · 2026-12-05 · Active; built (b5ce72bf), the cards the cloud serves since cloud ed3d5108 (aaa2e09c, 9 Dec; the user: "cards lgtm. i confirm them")
The user: "we decided to make 450 normal card and 350 special cards (actually 348 so we fit them in 116 sheets of 3) … make sure they are well done distribution wise for example no duplicates … and they have same chance of winning … also that minimizes the linea tie chance, at least on the firstly sold cards". Normal #1–450, especial #500–847: the especial cards start on a round number, so a card's first digit still tells its type (1–4 normal, 5–8 especial, D264). A4, three a sheet: 150 + 116 = 266 sheets, no samples; the A3 test sheets hold #445–450 and #842–847. The draw (apps/cards/src/balance.ts) takes each type's side as one group in number order, since cards are sold from the lowest number up. Hard rules: 12 different songs, no line sharing 3 songs with another, no two cards sharing more than 5, no repeated card or line across types. Soft: every song on as many cards as the others at every number (gap at most 2), pairs already in a line or a card avoided. `npm run fairness` measures it against a plain random draw: with 50 sold on Normal 1–5 a Line tie 9.4 % → 6.0 % and a Quina tie 11.6 % → 8.6 %; the cards' chances spread no more than chance alone.
By: the user (with the organizers; to the cards session). Source: b5ce72bf. Amends: D68, D264 (the amounts and numbers), D306, D327 (the test sheets' numbers). Lives in: requirements/songs-and-cards.md › Card types, Numbers and amounts, Generating and printing; event.md › The cards.

### D586 · The 6–7 Dec production test, undone; the 29 Nov journal copied to the cloud · 2026-12-07 · Retired (done)
On the user's direct asks, session quina-musical-1f ran and then undid the production test of 6–7 Dec:
- the plan's start was moved to 6 Dec 23:19 (Begur) for the test and put back early on 7 Dec (doors 27 Dec 17:00, start 18:00; the content identical to the plan before; backup data/link/backups/quina.barrakudesbegur.org-plan-20261206T221635Z-before-2319-test.json);
- the test ran as Game g-2026-12-06-mxcdzjq6 (279 entries), which stays in the history; comandes stayed on staging «prova»;
- the current Game is g-2026-12-04-mx8vsu2j again, on the cloud and on the laptop (the user's choice (b));
- the cloud lacked entries 352–655 of g-2026-11-29-mx24oha6 (stopped 30 Nov 00:51): the user said to copy it as a backup, so the laptop uploaded them and the cloud acked 655;
- all 21 Games' journals on the cloud match the laptop's (a hash per Game).
Seen in the test's show.log: about 60 «decoded audio is paged out» memory warnings.
By: the user (to quina-musical-1f). Source: quina-musical-1f's hand-off note to the Orchestrator, 7 Dec. Lives in: the cloud and the laptop's data.

### D587 · «Anunci»: a tap turns Parlem off while the chime rings, fading it · 2026-12-07 · Active; built (895af6eb), in Mac app 0.1.19 (mac-v0.1.19 on cc737b44) and cloud 012c9897
The user: "tap anuci, i should be able to toggle off at any point, even before the chime finihes. it should simply fade the chime." A tap on Parlem while the chime rings lets Parlem go from every input (the consoles, the remote's − / +, the Mac's ⏯, the keys) and fades the chime out over 0.5 s (`CHIME.fadeSec`) as the music comes back. Aguanta, «Següent» and Pausa still let it ring.
By: the user, after the 6–7 Dec test. Source: packages/ui/HANDOFF.md › For the Orchestrator (7 Dec), row 1. Amends: D567 ("a tap while it rings is ignored"). Lives in: apps/show/docs/protocol.md › `hold`; requirements/show-and-music.md › Music for each moment («Anunci»).

### D588 · The chime is 12 dB louder · 2026-12-07 · Active; built (465168b4), in Mac app 0.1.19 (mac-v0.1.19 on cc737b44)
The user: "the chime is too low, should play way louder"; then, on the morning page's renders: "2 soudns good". +12 dB at load with a 2 ms look-ahead limiter whose peak puts «Campaneta» at 150% on the −1 dBFS ceiling: its hits went from 7.5 dB under a full song to 2.1 dB over it (15 dB over the ducked song). Kept at +12 dB (not +9). Not yet heard over the PA.
By: the user, after the 6–7 Dec test; the morning page's pick 2 on 7 Dec. Source: packages/ui/HANDOFF.md › For the Orchestrator (7 Dec), row 2; the lead's 7 Dec evening notes. Amends: D511, D560 (the chime's level). Lives in: apps/show/engine/src/config.ts › CHIME.level.

### D589 · Premis' locked round says when its prizes show, by name · 2026-12-07 · Active; built (b242f320), live since cloud 012c9897 (from cc737b44)
The user: "sentence when prize is locked is confusing". «Els veuràs quan comenci la Quina 4.» (the round's own name), and in a «Manual» plan «Els veuràs quan els presentadors els revelin.».
By: the user, after the 6–7 Dec test. Source: packages/ui/HANDOFF.md › For the Orchestrator (7 Dec), row 3. Lives in: requirements/screens.md › Player app.

### D590 · Round 1's prizes stay hidden until its intro · 2026-12-07 · Active; built (95d9a2c2), live since cloud 012c9897 (from cc737b44)
The user: "the first round prizes should not show until thepresenters starty the introduction". Under «Una quina a la vegada», round 1's bundle unlocks at «Començar la nit», like every round's at its intro; before the night no bundle is public. The console still shows them to the presenters at the doors.
By: the user, after the 6–7 Dec test. Source: packages/ui/HANDOFF.md › For the Orchestrator (7 Dec), row 4. Amends: D27 ("Round 1's are visible before the night"). Lives in: requirements/game-rules.md › Prize secrecy; requirements/screens.md › Player app; event.md › Prizes and sponsors.

### D591 · Countdowns to a start read in words · 2026-12-07 · Active; built (0081ec53), in Mac app 0.1.19 (mac-v0.1.19 on cc737b44) and cloud 012c9897
The user: "before start: falten xx:xx should say minutes or somethijgn". Whole minutes rounded up, no seconds: «Falten 25 min», «Falten 1 h 20 min», «Falten 2 h»; under a minute «Falten 1 min», then «Comencem de seguida!»; Horari's «Comença d'aquí a 3 min»; the console's doors «d'aquí a 1 h 20 min». The projector already counted in words.
By: the user, after the 6–7 Dec test. Source: packages/ui/HANDOFF.md › For the Orchestrator (7 Dec), row 5. Amends: D526, D513. Lives in: requirements/screens.md › Player app.

### D592 · The Heat goes out at once on a Line and a Check; the phones show the projector's · 2026-12-07 · Active; built (d3407e82, 0f8b404c, a4a7ceb6, d8b49fab, 29e8f5dd, fed4cdf4), in Mac app 0.1.19 (mac-v0.1.19 on cc737b44) and cloud 012c9897
The user: "lights still have the old tempetature after a check on the first song"; "on the player app the light bulbs show always blue, they should have same temperature as projector (exept when player has song)". The engine sends the cooler Heat at once on a confirmed Line and as a claim's Check takes the screen (it waited 4–15 s since the sound session's 4 Dec fix for "the bulbs fire animation stoped one sonl late", eaa0913e), and the screens settle any ease on the way back, so the round comes back from a Check or a Celebration at its current Heat; each round starts from the calm glow (`HEAT_CALM` 0.2). The cloud forwards the engine's `heat.sample` to the phones (it never did, so phones sat at the idle cyan), and one tone mapping (`garlandTones`) serves both screens. The night's write budget goes from 5,700 to 7,700 rows (one snapshot row per Spin; Workers Paid).
By: the user, after the 6–7 Dec test. Source: packages/ui/HANDOFF.md › For the Orchestrator (7 Dec), rows 6 and 7; apps/show/docs/HANDOFF.md › For the Orchestrator (4 Dec), item 9. Lives in: requirements/show-and-music.md › Phase, Heat and the Final Lap; requirements/screens.md › Player app.

### D593 · One Descans order for the whole night; a track cut short counts as played · 2026-12-07 · Active; built (d90a08bb, 19049fa0), in Mac app 0.1.19 (mac-v0.1.19 on cc737b44) and cloud 012c9897 (the cloud first)
The user: "the descans shuffle should be kept during intervals, so the same song doesnt play again until all other played, among all breaks". The doors and every Break share one shuffled order for the night (Pausa's set its own); no track plays again until every other has, and a new pass never opens with the track that just ended. The place is journaled (`music.track` `{set, place}`, `GameRecord.musicNext`), so a restarted or replacement laptop goes on from it; the old cursor in local storage is gone. The cause: the doors played the Descans set from the same seed on their own counter, so every Break replayed them (in a simulation of the 2026 plan, 20 distinct songs a night with 19 twice before, 34 with none twice after). On the morning page's pick 3 the user chose "3 a": a track counts once it has come in, so one cut short by a Break's end counts as played (as built).
By: the user, after the 6–7 Dec test; pick 3 on 7 Dec. Source: packages/ui/HANDOFF.md › For the Orchestrator (7 Dec), row 8; the lead's 7 Dec evening notes. Amends: D366 (the doors share the Descans order, not only its playlist). Lives in: requirements/show-and-music.md › Music for each moment; apps/show/docs/protocol.md (journal).

### D594 · Historial snaps to the top or to «open» · 2026-12-07 · Active; built (d79b3404), live since cloud 012c9897 (from cc737b44)
The user: "when scrolling doen historial … it should snap to top or open, but not end in the middle". CSS scroll snap with two rests, the top and the end of the drum's collapse («open»); below «open» the list scrolls free (`drum-settle`).
By: the user, after the 6–7 Dec test. Source: packages/ui/HANDOFF.md › For the Orchestrator (7 Dec), row 9. Amends: D220 (the drum's collapse on scroll). Lives in: requirements/screens.md › Player app; packages/ui/ANIMATIONS.md › drum-settle.

### D595 · The 6–7 Dec test's bug reports · 2026-12-07 · Active; built (the bottom fade in 35c42a52, in Mac app 0.1.21)
- "scroll up moves the bottom gradient. it should be fixed even when android vh changes": `bar-follow` (7aafa5f8, live since cloud 012c9897) wrote the fade's offset from `innerHeight` while Android's URL bar slid. On 7 Dec evening: "This is still not fixed. it only happens on android chrome. and the gradient snaps to correct position on touch up … But the corner buttons stay fixed, simply use the same approach". A helper is redoing it with the corners' anchoring (a fixed layer anchored by its bottom alone carries the fade's mask), proven in Android Chrome in the emulator. Done in 35c42a52: `.player__fade`, a fixed layer anchored by its bottom alone like the corners, carries the fade's mask, and bar-follow is removed (Chrome doesn't change `innerHeight` until the finger lifts). Proven with the finger down in Android Chrome 133 on the emulator, and confirmed on the user's own phone (10 Dec: "android fade now works").
- "on mobile the drum has low frametate at the end of the animation": the beat glide restyled the whole home through a Spin; its properties now sit on the smallest box (c3e089ed, 5ac682fe; at 4× CPU the end of a Spin went from 20 to 60 fps). One heavy frame is left at each landing.
- The user's phones showed Cartrons' «Toca per veure'l!» note flipping above and under the tiles every frame: fixed (fafce96c, live since cloud a95c2248).
By: the user's reports. Source: packages/ui/HANDOFF.md › For the Orchestrator (7 Dec), rows 10 and 11; the lead's 7 Dec evening notes; apps/cloud/docs/deploy-plan.md's 7 Dec rows. Amends: D528 (how the fade stays put). Lives in: the code and its tests.

### D596 · The add-card pad after a QR: every digit off until ⌫ · 2026-12-07 · Active; built (15e6d095), in Mac app 0.1.20 (mac-v0.1.20 on 11278b4d)
On the morning page's options A, B and C for the pad after a QR, the user: "NO. i do not want this ui. i really dislike it. I think we should simply make the numebr keys disabled as if it was the last possible card id, and if he uses the backspace button, then it works normally. so for example if the scaned card is the 10, the keys are all disabled except backspace, and when backpace is taped, the input says 1, and all the other ones are unlocked (because there are more cards stargitn with 1), and if he presses 0, the input marks 10, and the keys are still unloked., so they only look disabled when comming from qr, and dont do any other visual indicator". After a card's QR fills the number in, no digit works and ⌫ does; from the first key the keys follow the number as if typed. The keys take the dashed, disabled look a typed number past the last card gives them, and nothing else is added (the existing `qr-found` ring still fades out). Replaces the options A, B and C.
By: the user, 7 Dec (the morning page's pick 1). Source: 15e6d095; the lead's 7 Dec evening notes. Builds on: D415 (keys that can't lead to a printed number are off). Lives in: requirements/screens.md › Player app (Getting in); packages/ui/ANIMATIONS.md › qr-found.

### D597 · comandes: a shared tablet goes back to «Ningú» by itself; the bar can mark a delivery «De camí» · 2026-12-07 · Active; built in comandes (90a60dc; member web production 9b7c44de), no API change
On comandes's page (https://claude.ai/artifact/7hGs9NVqms7jAuCm5PK8u8), the user: "go back to «Ningú» by itself" yes, and "tablet should be able to mark a delivery «De camí», yes. so in case a waiter has the phone away, the bar can mark as de cami". The tablet asks «Qui se l'emporta?» and sends comandes's existing take in that waiter's name. What quina must know: the player shows «De camí» for a take made from the bar as for one made from a waiter's phone; nothing changes in quina's subset of the API. («De camí» shows only after a member's take, comandes ADR 0012 and 0014.)
By: the user. Source: the lead's 7 Dec evening notes; comandes-19. Lives in: comandes's docs; apps/player/ordering/UX.md (the pill's «De camí»).

### D598 · The activity log: a separate, never-replayed record of how the app was used · 2026-12-07 · Active; built (ded37848..4f897c3e), in Mac app 0.1.20 (mac-v0.1.20 on 11278b4d)
The organizers want to analyse afterwards how the app was used, to decide next year's: "I want many info to later analyze and understand how we used the app", for example whether each song landed from a presenter's tap or by itself. The user also said to decide what to log without asking, and: "if you add some info i didnt want, it is fine i simply ignore it, so more info is not harmful (unless it generates some problem like bloating excessively the file)". The engine, the relay, the link and the Mac app's supervisor write NDJSON rows to <home>/activity/; the link uploads them as `link.activity` to the GameRoom's `activity` table (created on its next wake; no migration), and `npm run activity -- export` merges them for DuckDB. The journal is untouched; how a command was given rides in its reqId (`-tap`, `-key`, `-wii`, `-mediaKey`, `-app`), so no command check changes. Anonymous only: never winners' names or notes, emails, addresses, user agents, phone ids, the coming songs, or anything tying a card to a person. The cloud first, so the night's laptop uploads from the start; an older cloud refuses the message harmlessly. The write budget's test allows 6,400 rows a night. First real check: the 22 Dec rehearsal.
By: the user; what to log quina-musical-1f's call, as the user asked. Source: tools/activity/README.md; quina-musical-1f's hand-off note, 7 Dec. Lives in: tools/activity/README.md; requirements/operations.md › Where things run.

### D599 · quina-musical-76 is the main Orchestrator; sessions report to it and it publishes their changes · 2026-12-07 · Active
The user, to session quina-musical-76: "you are the main orchestrator, another sesion asked you during the night"; and to quina-musical-1f: "you have another orchestrator, he is the main one, you report to him and he publishes your changes with the other changes he's making". Sessions build and test in their own worktrees and report their commits, deploy order and the user's decisions to the Orchestrator, which pushes and deploys them together with its own and keeps docs/. Production operations done on the user's direct ask are reported to it at once.
By: the user. Source: the lead's 7 Dec evening notes; quina-musical-1f's memory of 7 Dec. Builds on: D156 (relayed decisions are the user's), D485. Lives in: docs/HANDOFF.md › How the orchestrator works here; docs/team.md.

### D600 · The four quality-flagged songs: #18 and #83 kept, #90 the Spanish version, #117 without its silence · 2026-12-07 · Active; done (a7311122), in R2 (36 blobs, 7 Dec)
The user, 7 Dec: "18, 83 ok"; "90 is completely wrong, it is in another language … this is the correct one we have in the playlist" (Spotify 4bE1OpWxbtFOdNDF7rJMta); "117, the song itself has a silence until around second 24. and i think the volume is also lower. please fix it". #90 «En el Amor Todo Es Empezar» (Raffaella Carrà) was the Italian «A far l'amore comincia tu»: it is now YouTube Music's official Spanish version. #117 «Els Segadors Remix» (Pont Aeri-Chasis) starts without its 24.2 s of digital silence; its level needs no change, since every song plays at the loudness target (it measures −9.8 LUFS, louder than the target like the rest). Both were prepared again, with new provisional hooks (#90 at 73.00 s, #117 at 22.04 s, the same moment as before the cut), and pushed to R2. The songs, titles and artists are unchanged, so the cards stay as they are. Answers U238.
By: the user (to the cards session, quina-musical-be). Source: a7311122. Lives in: data/repertoires/2026/overrides/90.json, 117.json; requirements/songs-and-cards.md › Song preparation.

### D601 · The printed QRs carry a code; a map says what each opens · 2026-12-09 · Active; built (cb6a0baa, 1a4f7213; the outside QRs and eight spares 85c259c9, 10 Dec)
The user, 9 Dec, preparing the printed QRs: "the qrs should not use the table ids directly, but we should have a mapping of what each qr references, and ideally they match the table slug. for example we may have bar-1 bar-2 that are not tables per se, but we're able to make different things happen when they are opened, for now it would not do anything special. … they are meant to be used for users to discover/open the app and also to order." And: "on the barra i also want a QR to order from the phone". So:
- Each printed QR links to `quina.barrakudesbegur.org/26/t/<code>`, lowercase. The code is never comandes's table id: it is the table's label in lowercase (`a1`…`e5`), `fora-1`…`fora-3`, or `extra-1`…`extra-8` (spares for places improvised on the night).
- `data/editions/2026.qr.json` maps each code to a kind: `table`, with comandes's `tableId` at quina-2026 (the «Assaig» event shares the ids once it copies the map); `outside`; `spare`; `menu`.
- A table's code does exactly what a table link with its id does (D406). An outside or spare code opens the app's home, saves nothing, and never says «No trobem aquesta taula».
- Outside the tent, three QRs of kind `outside` (`fora-1`…`fora-3`, label «Exterior», the open area beside the tent (first «Fora»; renamed by the user on 10 Dec)) replace the bar's, which were never printed (the user, 10 Dec: "simply replace the barra qrs with \"FORA\" for the people out the venue"); like the spares they only open the app for now. There are eight spares, `extra-1`…`extra-8` ("4 is too little, 8 is okay").
- The bar's price poster has a QR of its own, `preus-barra`, of kind `menu` (the user, 9 Dec): with ordering on it opens the bar's menu, as a table's QR does, but saves no table; with ordering off it opens the home.
- The player looks a code up before reading the last part as comandes's id, so `/26/t/<tableId>` still works (comandes builds those links). No code may have the id's shape; a test guards that.
- The map is bundled into the player, so changing what a code opens means a deploy. A printed code is never reused for another place.
- `npm run edition -- qr` checks the table codes against comandes's live table list.
By: the user (through quina-musical-51). Source: quina-musical-51's hand-off to the Orchestrator, 9 Dec; cb6a0baa, 1a4f7213. Amends: D406 (the printed QRs carry a code, not the id). Lives in: data/editions/2026.qr.json; apps/player/logic/venue-qr.ts, router.ts; requirements/songs-and-cards.md › The printed QR; screens.md › Player app (Ordering).

### D602 · The 2026 sponsors from the organizers' 9 Dec sheet; the copy shop's print set · 2026-12-09 · Active; built (0d318e23, 2731f1a8, 8ccbdfa1)
The user asked quina-musical-51 (9 Dec) to update the sponsors from the organizers' 9 Dec Drive download and to make the copy shop's print files: the logo sheets, the bar's and the cards' price lists, and the QR cards for the tables. Six more businesses take part and join the plan (ivan-gastronomic, somnis-estetica, perruqueria-styl, fusteria-pascual, cales-begur, pintures-vicens-costa; 84 sponsors; no prize changed); new logo files for arran-de-mar, 1701, verdures-andreu, ivan-gastronomic and pintures-vicens-costa. Four businesses are still «Esperant» (Clara Begur, Turandot, CasaBegur, Domus): printed at the end of the logo PDF, to discard if they don't confirm. Peixos Arnau's PARTICIPA is empty in the sheet though it gives two prizes in the plan (asked of the user). tools/print makes every sheet as an HTML page printed to PDF (temp/print-2026/); the posters are titled «Preus barra» and «Preus cartrons»; nothing printed for the venue carries the event footer (the user's rule); the cards' price poster is still being picked by the user (three proposals).
By: the user (through quina-musical-51). Source: quina-musical-51's hand-off, 9 Dec. Lives in: data/businesses.json, data/editions/2026.plan.json; tools/print; event.md › What gets printed.

### D603 · Which printed QR a phone opened goes to the activity log · 2026-12-10 · Active; built (187eee2f, 2b5713e0, 9dd33549), live since cloud 6a6bea41
The user, on U303 ("Count which printed QR a phone opened?"): "U303 yes", so (b).
- The player, opened on a code of the QR map (D601), sends the cloud one `phone.qrOpened` on its feed socket once connected. If offline it waits in memory; a page closed first loses it. comandes's own `/26/t/<tableId>` links and unknown codes send nothing.
- The cloud stores one activity row (D598) per message: the code, `qrKind`, the label, a table's comandes id, when it was opened; counts and kinds about the phone (what it had saved, how many cards, a table or place saved and whether it was this table, the installed app, ordering on); the show's scene and round. Never a card number, a typed place, a phone id or an IP.
- At most 3 rows per connection, within the write guard's activity budget. `tools/activity/queries.sql` counts opens per code and kind, and per half hour.
By: the user. Source: the user's message of 10 Dec to the Orchestrator. Answers: U303. Amends: D598. Builds on: D601. Lives in: packages/protocol/phone.ts; apps/player/logic/qr-opened.ts, feed/cloud-feed.ts; apps/cloud/src/game-room.ts, domain/activity.ts; tools/activity/README.md.

### D604 · The live ordering is switched on on the event day · 2026-12-10 · Active
The user: "live ordering will be enabled on the event day, this is not a thinkg for me to do now." Until then the live /ordering.json keeps pointing at comandes staging's «prova» event, so the printed table QRs (a1–e5) say «No trobem aquesta taula» until that day; the outside, spare and preus-barra QRs work now (D601).
By: the user. Source: the user's message of 10 Dec to the Orchestrator. Lives in: the night runbook (the day's switch).


### D605 · No rehearsal on 22 Dec: tonight's is the rehearsal; the equipment is tested in the venue on the morning of 27 Dec · 2026-12-17 · Active
The user: "There wont be a 22 dec rehesal, today is the rehersal. on the morning of the day of the event i can do some tests in the vebnue before we open to the public."
- The tech rehearsal of Tue 22 Dec is off. The online staff rehearsal of 17 Dec, on comandes production's «Assaig 17 desembre», is the rehearsal.
- What waited for 22 Dec with the real equipment is tried for the first time on the morning of 27 Dec, in the venue, before the public comes in: the projector and its delay, the PA and the chime over it, the hotspot, the tablet, the Wii remote (its range, and its pairing unless it's done at home once the remote is back, D325), real phones, and the swap to a spare laptop. The runbook has it as one ordered list, with what to do if each thing fails.
- So the runbook is written for the Mac app (D282, D370) and for an organizer who isn't a developer. The terminals and the Chrome windows are out of it (D84).
- **No code freeze came with it.** The user, the same day, about deploying: "i dont care about deploying now, we have railguards, something very big would have to happen to miss them, so i'm chill". Deploys go on as before, each after its checks.
By: the user. Source: the user's message of 17 Dec to the Orchestrator. Amends: D404, D82, D325 (the first test with the real remote). Lives in: night-runbook.md › The morning of the 27th, in the venue; requirements/operations.md › Rehearsals; timeline.md; event.md › Before the night.

### D606 · The copy shop has finished the prints · 2026-12-17 · Done
The user: "the copy shop has finished the prints and a volunteer is picking them up now, so that task is done." That is the print set of 10 Dec (D585, D601, D602): the cards, the logo sheets, the price lists and the tables' QR cards. The cards are printed, so no song can change any more, and the printed QR codes stay as they are.
By: the user. Source: the user's message of 17 Dec to the Orchestrator. Closes: the print left open in D585 and D602. Lives in: timeline.md; status.md; event.md › Before the night.

### D607 · The hooks are reviewed now · 2026-12-17 · Active; being built, not done
The user: "hooks are worth doing now". The user reviews this year's hooks (U14) before the night. To make it faster, the quick-review mode (U56's (a)) and a playground to hear the transitions are being built. Every song keeps playing on its provisional hook until its own is approved. After the review the songs are prepared again, go up to R2, and both laptops download them.
By: the user. Source: the user's message of 17 Dec to the Orchestrator. Builds on: D227. Lives in: open-questions.md › U14, U56; timeline.md; requirements/songs-and-cards.md › Hooks.

### D608 · PAYCOMET is dropped; phones pay through Redsys, with Stripe behind it · 2026-12-17 · Active
The user decided it in comandes's session, because of PAYCOMET's fixed monthly fee. No event ever used it. In quina nothing that players read names it. The contract's `paycomet` values and the player's code for them stay until comandes removes them in January; its session sends the diff first.
By: the user, relayed by the comandes session on 17 Dec. Amends: the PAYCOMET half of P6. Lives in: apps/player/ordering (logic/bank-pay.ts).

### D609 · «Quina Musical» opens in comandes on the morning of 27 Dec, with the customers' orders paused until the doors · 2026-12-17 · Active
The user agreed to it in comandes's session. The event opens that morning so that the venue's test orders can be made from the real table QRs. Then the customers' orders are paused until the doors at 17:00, with the message «La barra encara no ha obert. Obrim a les 17:00.» (`customerOrdering.message`; resuming clears it). When the bar is full there is no message, and phones show our own words.
By: the user, relayed by the comandes session on 17 Dec. Lives in: night-runbook.md › The morning of the 27th, Starting the night; apps/player/ordering/UX.md § 3.10.

### D610 · The presenters' script on the console, the words for the moment in the left panel, and the prizes as a table · 2026-12-17 · Active; built, live since cloud e06d9935 (17 Dec); on the laptop with Mac app 0.1.22
The user asked for the presenters' script in the console, then: "on the left panel we have moments where it is empty so it has a guio of what to say (before start, on round intro, maybe more). currently i dont like how the prizes are displayed, make it a simple bullet list/table with the sponsor and prize, so the presenters can read it easily." Their corrections to the text, the same day:
- **A card's sides go by their printed names,** never «cara 1» or «cara 2»: "als cartrons no posa cara 1 o 2 en cap lloc [...] al cartro diu "quines 1-5" "quines 6-10" "especial" "desgraciat", han de indicar aixo". This holds for the script and the app.
- **The Llançament is a surprise:** the presenters don't announce it ("no. aixo es sorpresa").
- **The announcements at the doors are several,** and the script says which and when.
- **The sold cards aren't entered at every round,** since the show keeps them; they matter before the Desgraciat and the Especial, whose cards many people buy at the last moment.
- **The presenters say each song's name out loud** as it plays.
- **Turning the card over belongs to Quina 6's intro,** where they can't miss it.
- **The prizes must be quick to read,** with little or no scrolling.
By: the user. Source: the user's messages of 17 Dec to the Orchestrator. Amends: D464, D512 (the panels' content at the doors and in the Break), D304 (the doors' line about the button). Lives in: apps/console/script-text.ts; requirements/screens.md › Console, once built.

### D611 · A Line's Celebration shows no sponsors · 2026-12-17 · Active; built, on the laptop with Mac app 0.1.22
After the rehearsal: "on the linea animation, remove the sponsors logos (for example in the projector) because they only participate in the quinas, not the lineas". A Line draws none, whatever its prize in the plan says, on every projector; with nothing round them, «LÍNIA!» and its plate sit 70 px lower. The lists of a round's prizes (the phone's Premis, the console's table) still name who gives each one.
By: the user, 17 Dec. Amends: D285, D312, D317 (the Line's half); board Projector-Linia-D302. Lives in: packages/ui/plan.ts `celebrationSponsors`; apps/stage.

### D612 · The phones' light bulbs cool down when a round ends · 2026-12-17 · Active; built
After the rehearsal: "when a round ends and i'm in the break or end, the light bulbs still show fire, they should cool down animation". Out of a round (the Break, an Intro, the end) the bulbs go back to the calm glow in 6 s and the flames die down; the next round heats up by itself. The projector shows no garland there.
By: the user, 17 Dec. Lives in: packages/ui/ANIMATIONS.md `heat-cool`; apps/player/logic/heat.ts.

### D613 · The console shows no bottom tabs after the night · 2026-12-17 · Active; built, on the laptop with Mac app 0.1.22
After the rehearsal: "at the end, on the console, the bottom tabs panel should not show". As at the doors, at an Intro and in the Break: the goodbye and the winners take the column.
By: the user, 17 Dec. Amends: D365 (Estat after the night). Lives in: apps/console/logic/scene.ts `hasTabs`.

### D614 · A claim goes through during a round's Pausa, and ends it · 2026-12-18 · Active; built
From the 17 Dec rehearsal: "when i fast forwarded to last round, there was a bug and in the card checking keypad i couldnt click check because it was disabled [...] this is probably not going to happen during the real event so i'm not concerned. but check it anyways." It could happen: a round picked up again (a restarted or swapped laptop, or the test jump) has no song playing, the pad opened during its first Spin cancels that Spin and Pausa comes back, where claims were refused. Now «Comprovar» works there: the claim ends the Pausa and its Check comes on. The Desgraciat's finalists can be entered during Pausa too; that Pausa stays until the presenters end it.
By: the Orchestrator, on the user's ask to check it. Amends: D128 (what goes through in Pausa). Lives in: requirements/show-and-music.md › The controls; packages/protocol/scenes.ts; apps/show/engine/src/show/show.ts `claim`.

### D615 · The Mac app's Configuració is a pane of its window, with the updates inside · 2026-12-18 · Active; built (6bc8f87a)
After the rehearsal: "In the macos app i expected to have settings as a tab on the main window, not a separate window. and updates as well inside it. (the mebubar items can be kept)". So: «Configuració» is the main window's last sidebar pane, one more row in the same list as the show's six (the user, 18 Dec, on 0.1.23's, set apart after a gap: its place in the sidebar was wrong); ⌘, and the menus' «Configuració…» open it. Its first section, «Actualitzacions», shows the installed version, what Sparkle is doing and the one button for it; no Sparkle window opens (Sparkle's installer may still show its own small window while the app is closed, if replacing the app takes long). A version found by the 6-hourly check marks the pane in the sidebar. The rules of D379 stay: never during the show, the supervisor quits before the install; while the show runs, a check or download under way is cancelled and a ready update dropped.
By: the user, 17 Dec. Amends: D369 (3) (the Settings window), D379 (Sparkle's standard windows). Lives in: requirements/operations.md › Setting up; night-runbook.md; apps/mac/Sources/QuinaMusical/UpdateModel.swift.

### D616 · After the night, the phone's sponsors drift in an endless list · 2026-12-18 · Active; built (9e2cec3b)
After the rehearsal: "on the end, i would like that the logos also move automatically on the phone. would be cool to make the effect as if the scroll was infinite and it loops, but it has to have inertia and feel native." The stickers drift up at 24 px/s; the list loops with no seam both ways; the finger and the fling are the browser's own scrolling, and the drift eases back in, in the fling's direction, as the fling dies down. A tap opens a sticker as before. Reduced motion, Data Saver or a list that fits: the plain list, still. The Break's row of stickers is unchanged.
By: the user, 17 Dec. Amends: D583 (the page after the night). Lives in: requirements/screens.md › Player app; packages/ui/components/SponsorLoop.svelte; ANIMATIONS.md `logo-drift`.

### D617 · The Desgraciat's small view on phones: tiles with each card's nino · 2026-12-18 · Active; built (882010c0)
After the rehearsal: "On the desgraciat round, player app, i was a bit confused when i had many cards, because all of them showed in big and i couldnt see well what cards were already lost. and the cards weren't sorted in ahelpfull, dynamic, way. can we make the small view, but instead of the songs grid inside the mini card, something else?" Of four working options (https://claude.ai/artifact/P1bFeQrZcAbfpqhxkDeLfV) the user picked A: "I like "A · ninos" but use multiple nino assets, like we do on the projector finale." So, from 2 cards that play the round: a count on top («Te'n queden 5 de 8 dempeus»), the standing cards as tiles in the player's order, each with its own nino pose (the finale's poses) in the card's colour; a card falls in place, then glides to «Asseguts», the latest first, smaller, three to a row, beside the cover of the song that sank it. One card still shows in full. Every standing card has the same odds, so their order stays the player's.
By: the user, 17–18 Dec. Amends: ANIMATIONS.md `card-fall` ("Cards never reorder"), D289 (no tiles in the Desgraciat). Lives in: requirements/screens.md › Player app, once built.

### D618 · The ninos' fills follow their doodles · 2026-12-18 · Active; built (f6d0fbca, 1795a683)
The user: "many of the ninos have small glitches when it comes to the filling color". 20 of the 27 stickers were fixed in tools/ninos/stickers.ts's specs (white wedges where an open line was filled, dark holes, fills hiding lines, props in the body colour), shown on https://claude.ai/artifact/3PWTncERjH3RFU2XxCcSzw. The user: "all ninos look good. just a detail, the ballet one the t-shirt and shoes should be white filled. dont make me confirm, publish them directly". Left as drawn: the gaps between arm and head in afro and rosa, the overlaps in basket and caiguent, two marks in the doodles themselves.
By: the user, 18 Dec. Lives in: tools/ninos/stickers.ts; packages/ui/assets/ninos.

### D619 · Effects drawn from a card's colour stay visible on all ten colours · 2026-12-18 · Active; built (961976b0)
The user, on the white card's rays: "the white color card, the light beams efect, should be dark instead of light, because itis not visible and shows solid white", then: "maybe other effects that depend on the color thorugh the app also need adjusting". Every effect drawn from a card's identity colour was checked on all ten colours and every ground; seven were invisible or wrong (the white card's header stripes and marked cells, the black card's glows and its edge in Ajustos, the corn, black and brown glows on «your song»'s gold, the white pad disc's ring). One shared rule fixes them: per-identity tokens in packages/ui/tokens.css (`--card-effect`, `--card-glow`, `--card-tint`, `--card-line`), the other colours unchanged to the pixel. The Desgraciat view's rays keep their own lightness rule (they sit on a pale, where the gold needs ink too).
By: the user, 18 Dec. Lives in: packages/ui/tokens.css; the DS page's «Card colours» section.

### D620 · An unpaid order can change how it's paid; «Com pagues?» is comandes's shared design · 2026-12-18 · Active; built
After the rehearsal: "when i did this [left the bank's page], i couldnt mark edit the order to pay later or change payment method. i expected to be able to do so. tell the comandes part to also do this, and you do your part". Then, on the first screens: "i had the options in horizontal using the payment logos ... the pay later option has too much text. i preffer to split it into efectiu and targeta despres ... must be very easy to use and understand for any customer. bizum must be preselected and number phone input there as well" and, on asking for cash: "i preffer something they can pikc the amount of each, and maybe coins too". And on my sending comandes a proposal: "it is his job to figure out the solution ... with the appropiate research". So comandes designed it for both apps after research (iFood, Telepizza, Domino's, PedidosYa, Rappi, Baymard, NN/g): picture cards in two groups by when it's paid, «Ara, amb el mòbil» (Bizum, Targeta) and «Quan te la portem» (Efectiu, Datàfon); the picked card's panel under its group; Bizum on a phone's first order, the way used last after (the user, through comandes); «Amb què pagaràs?» with a tile per note and coin, only the total sent, where the event's `askCashAmount` says (the user, through comandes). Any open order that still owes offers the same, and «Efectiu» or «Datàfon» sends it to the bar (pay-at-handover). The bar can hold an order until it's paid (`payFirst`, above 50 € by default, the user through comandes), with a «Pagada» step ("When the order needs paying in advance we could add a step on the customer stepper"). The unpaid limits are gone (the user to comandes).
By: the user, 17–18 Dec, partly through comandes's session. Lives in: apps/player/ordering (UX.md § 4.5, § 4.7); comandes 21f4993.

### D621 · A round's intro shows its sponsors; a Quina's Celebration shows all of the round's · 2026-12-18 · Active; built (4ce9766e)
The user: "on the projector during the round intros we should show the sponsors of those rounds. and on quina we should show all of the sponsors for that round". A round's sponsors are who gives its Quina's and its Line's prizes, then the money-only sponsors spread to it (D317), each once (packages/ui/plan.ts `roundSponsors`). Every round's intro (regular, Desgraciat, Especial) shows them as the Celebration's stickers round the round's name, which moves to the screen's middle while they show; smaller than a Celebration's (never under the 240 × 150 floor), one or two in a band under the name; they slap on after the name rises and go as the Shuffle's grid comes up; more than fit turn pages every 6 s. A Quina's Celebration shows the same set; a Line's still none (D611). Still no prizes on the projector (D311). The phones and the console's script are unchanged.
By: the user, 18 Dec. Amends: D312, D317. Lives in: requirements/screens.md › Projector; packages/ui/ANIMATIONS.md `scene-enter` (the round's intro), `celebrate`.

### D622 · A named card's mini cards show its name and «#123» · 2026-12-18 · Reverted (18 Dec)
Asked: named cards on the mini cards (every round), (a) the name only, as before, or (b) the name and «#123». The user: "1 b, recommneded". The number stays whole; a long name is what shortens. One place: `S.tileLabel` in apps/player/strings.ts.
Built twice and undone: «#123» under the name made the header taller (the user: "this is not what i asked for. you made the header taller with this change and i dont want it. it was okay if we kept the id on the right end of the header, and maybe using another text style"); at the header's right end it made names shorten to «MA…» (the user: "No, i really dislike it. now the name gets elipsed. undo the change and leave as it was initially"). So a named card's mini cards show its name only, as before (2eab0fbf and 69eb1256 reverted).
By: the user, 18 Dec. Lives in: apps/player/strings.ts.

### D623 · The preparation tools open from the Mac app's window; the menu bar is the night's, with the disco ball · 2026-12-18 · Active; built (ea3e67f7, Mac app 0.1.29)
Asked: «Revisa els hooks» and «Prova transicions» in the Mac app (starting the hooks server if it's down). The user: "yes, but the menubar may not be the best place for those, they are only for preparing the quina, not for duuring the quina (i expect the menubar items to be for the quina day)", and "if you edit the mac app use for the menubar the icon from pwa badge (the monochrome icon of the disco ball)". So: a place in the window (a sidebar row before «Configuració», named «Cançons» because «Preparació» is already the night's checklist in Comprovacions), shown only on a Mac with the repo's `hooks` worktree; the status item draws apps/player/icons/badge.svg as its template image, with the state badges over it.
By: the user, 18 Dec. Amends: D615. Lives in: apps/mac.

### D624 · The Signatures are redone, after the hooks · 2026-12-18 · Active; waiting
Asked: redo the Signatures after the hooks (14 songs have one, about 65 would). The user: "we have to do it, but leave it for a bit later".
By: the user, 18 Dec.

### D625 · The transition player: another A, a new pair, verdicts with comments, what each type is for · 2026-12-18 · Active; built (e298ec63; streaming follow-up 4c12c7e8)
The user: "in transitions i would like to be able to get another A, and both. and i would also need a way to mark when they dont sond good and maybe include a comment, or approve. add pills (or icons with tooltips) to the transitions on the list so i know a bit better what they are meant/used for", and the elements that change instantly should animate ("it desorients me a lot … also in the transitions"). The verdicts are lines in `data/repertoires/<repertoire>/transition-notes.jsonl`, each enough to replay what played, for the transition fixes.
Then the user: "in general picking songs in hooks or transitions should be quick. maybe streaming is a nice thing to look at": both pages fetch only the seconds about to play (HTTP Range on the FLAC, audio/flac-window.ts), sample-identical to a whole decode; a pick plays in 0.2–0.6 s (was up to 6 s). The show still decodes whole songs.
By: the user, 18 Dec. Lives in: apps/show/engine/src/transitions/, apps/show/README.md › The transition playground.

### D626 · The hooks review: the beat nudge, drag on the wave, animations, covers · 2026-12-18 · Active; built (4d9dae62)
The user: "only bar back/on work, beat back/on doesnt do anything. and please animate the audiowaves and elements moving, because now they instantly change and it desorients me a lot … we also need better controls, i expect to be able to click and hold and drag on the audio wave and get some feedback like the wave move or the sound change as i drag", and "the songs in the list should also show the covers".
By: the user, 18 Dec. Lives in: apps/show/engine/src/audition/, apps/show/README.md › The quick review of the hooks.

### D627 · The phone doesn't scroll before the quina starts · 2026-12-18 · Active; built (69eb1256, live f04c39a4)
The user: "when quina hasnt started theres a small scroll, i would expect to not have scroll it is happening now in prod".
By: the user, 18 Dec. Lives in: apps/player.

### D628 · The prizes follow «Premis paneres» of 18 Dec · 2026-12-18 · Active; built (the cloud's plan, 18 Dec)
The user: "we have the prizes almost definitive here. please use them" (the organizers' document, 12 paneres). It replaces the 16 Dec paneres in data/editions/2026.plan.json, in the plan's wording, still with no voucher amounts in the titles.
Then: Quina 4 gets the dog groomer's «Lot de productes» (the document's «Perruqueria Claudia», D629); Quina 7 gets 1701's «Joies», to be confirmed; La Palma stays out (in the sheet and the document with nothing given yet). «Col·laboradors (3)» checked against the document and the plan: every business is in the app (the 20 money-only ones too), Ajuntament de Begur is the only sponsor not in the sheet (the user added it on 2 Dec). 130 prizes; volumes.master kept at Admin's 34.
By: the user, 18 Dec. Amends: f9490e3a's prizes. Lives in: data/editions/2026.plan.json, the cloud's plan.

### D629 · The dog groomer is «Perruqueria Canina Clàudia Caballero», with its own green box and pink letters · 2026-12-18 · Active; built (5eff4a7f, the cloud's plan and sticker)
The user: "pet-love filename is wrong. the bussines changed names, now it is called "Perruqueria Canina Clàudia Caballero", perrurqueria claudia was the wort name we use internally. and the owner asked me to keep the green bg and pink letters because it is part of the brand, but the original image was too wide, we can adjust that"; then "Paw at the RIGHT as it is in the logo...", "2 lines, as it is in the logo", "corners can be rounded to not be so sharp". Id `perruqueria-canina-claudia-caballero` (was `pet-love`). The sticker keeps the logo's layout (two lines, the paw on the right), the brand's colours (no D321 cut-out), the original's parts moved closer and the photo smudge gone, a rounded box with the white rim: 3.3 : 1 (was 4.2 : 1).
By: the user, 18 Dec. Amends: D321 for this sponsor. Lives in: data/editions/2026.plan.json, data/businesses.json, temp/logos-2026-edited/perruqueria-canina-claudia-caballero.py (git-ignored).

### D630 · The Mac app works completely standalone: the hooks review and the transition player from its own data, saved to the cloud · 2026-12-18 · Active; building
Asked (Q13): (a) the Mac app serves both pages from its own data and saves decisions and comments to the cloud, or (b) as D623 built them, only on this Mac with the repo. The user: "q13 a. i think i havent made it clear. the mac app should work completely standalone without the repo. it is a GUI for me to not have to run commands in the console, and tho help me manage the quina (in a sense it is very similar to admin, i think now they have some overlap that is not clear who owns what and who shoudld do what)". So no Mac app feature needs a checkout, a dev server or a command; what the user decides in it is saved to the cloud, and agents pull it into the repo (`edition review pull`) for the prep. The overlap with Admin gets a clear ownership split, proposed to the user (D631 when agreed).
By: the user, 18 Dec. Amends: D623 (the repo's hooks server and its path setting go). Lives in: apps/mac, apps/cloud, apps/show (the review pages), tools/edition.

### D631 · Hand-made work survives a bug: plan history by edit bursts, hourly backups, no silent overwrites · 2026-12-18 · Active; building
The user: "be careful a bug cannot loose hours of work. (Maybe something useful is some version control or backups, just ideas). May apply to more areas of the quina Mac app and admin". The plan's history keeps one row per editing burst and thins by age (the last 20, one an hour for 14 days, one a day for 60); the cloud writes an hourly backup to R2 (30 days) and the README says how to restore it or use the Durable Object's point-in-time recovery; the laptop keeps a dropped offline plan; the Mac app's settings and presets keep a .bak and set a broken file aside; Admin's «Historial» restores an earlier plan as a new version. The review store (D630) is append-only with a copy on the Mac.
By: the user, 18 Dec. Lives in: apps/cloud (game-room.ts, README › Backups and restoring), apps/cloud/laptop/link.ts, apps/mac/supervisor/kept-file.ts, apps/admin.

### D632 · «Com pagues?» in two steps, a plain panel, Bizum's symbol, the Datàfon redrawn: comandes's redesign, matched · 2026-12-18 · Active; building
The user's words relayed to comandes ("it looks like a warning with so much yellow"; the Bizum button "has no label and the logo is not centered"; the Datàfon icon "cramed up"; later purchases "simply showed the payment method in a simple line (with the saved details), and that the other options are collapsed"). comandes decided (db291d9): pick first (nothing preselected on a first order, «Tria com pagues»), then one row of small cards and one plain panel; later orders open on the last way used. Remembering a card without the checkbox isn't lawful (EDPB 02/2021, CJEU Planet49, the card schemes' stored-credential rules): the box stays, unticked, one line, only under Targeta.
By: the user through comandes, 18 Dec. Amends: D620. Lives in: apps/player/ordering.

### D633 · One rule for the Mac app and Admin: the laptop and the show vs the shared data · 2026-12-18 · Active; building
The rule (ADR 0003's "the cloud owns the Game, the laptop owns playback"): the Mac app owns this laptop and the night's show; Admin owns the shared data in the cloud, from any device. The plan is edited only in Admin; the dead hooks link leaves Admin › Eines. The user's answers: "q14 b" (the laptop's Admin stays as the night's Plan B without internet, labelled so), "q15 a" (the Mac app's start picks a new, continued or cloud Game and ends it; Admin only shows which plays), "q16 a" (Admin's «Start» goes: the console starts the rounds), "q17 a" (the plan names its repertoire; the Mac app follows it). Page: https://claude.ai/artifact/WYBYfv3mGAaqY7HuSgLgVs. The user then: "admin and console may also have overlaps and unclear ownership": surveyed next.
By: the user, 18 Dec. Amends: D630, the Mac app's Configuració, Admin's GameControls and ManualResume. Lives in: apps/mac, apps/admin, packages/protocol plan.ts.

### D634 · Admin and the console: live on the console, before and after in Admin · 2026-12-18 · Active; building
The rule (D633's, one step further): the console is what the presenters do live during the night, on the show; Admin is the shared data before and after, from any device (plus the laptop's Admin as the backup without internet); the Mac app picks which Game this laptop runs. The user: "q18-21 all recommended": Q18 (a) Admin's cards-in-play field adds and removes like the console's (never replaces the list), under «La nit»; Q19 (a) upcoming rounds change only in Admin; Q20 (a) the Xuleta and «Guió de la nit» stay two documents, their shared parts (Plan B keys, special rules, money-only sponsors) from one source; Q21 (b) the console only shows the resume code, which is typed in the Mac app's start. Also: winners are entered in the console, Admin lists and corrects them after (read-only while a Game is live); Admin's End goes, the console keeps «Acaba la nit». **The resume code stays one per round:** the user asked for one per Game, to note once in the morning and recover a spare laptop without the cloud, then saw why not: "if we do that i may know what cards would win in future rounds". A round's code reveals only that round's Queue, noted at its Shuffle (the checklist's item).
By: the user, 18 Dec. Page: https://claude.ai/artifact/WYBYfv3mGAaqY7HuSgLgVs. Lives in: apps/admin, apps/console, apps/mac, packages/ui.

### D635 · «Com pagues?» in our style: the console-like tabs (C), the total without a box (B) · 2026-12-18 · Active; built (5bd04d5c), live cloud 5e797b3c
comandes's second round (Bizum first, the ways as tabs, the kept card as rows, cash as notes and coins, one total line) is its design; how it looks in our app is ours. The user, on comandes's look built as is: "that doesnt match our visual style. but our visual language has flaws and maybe would clutter too much the ui, please think well and come up with new components and patterns ... consider both options" (boxed and not), and "also explore using a tab component similar to the one used in console". Three looks were drawn with new components (OptionTabs, Tray, ListRow, CardFace, MoneyToken, TotalLine; the 3D edge kept for the main button), reviewed in context ("i need to see also the context where they are"), with the coins' bigger numbers, «Ho tinc just» as a button, evenly spaced tabs, comandes's Datàfon and Efectiu drawings and no icon on the change line. The user: "i want C for everything exept the «7 · The total and the small print»", so states 1–6 are C (the folder tabs joined to the outlined box) and the total is B's (no box). Also "american express has white bars arround (probably comandes app too)": fixed in CardFace; to tell comandes (no comandes session was online, 18 Dec evening).
By: the user, 18 Dec. Amends: D632. Page: https://claude.ai/artifact/G7AaBZ6LE7ByW8FXzidY16. Lives in: apps/player/ordering, packages/ui/components.

### D636 · Each round is planned at 16 minutes, not 25 · 2026-12-18 · Superseded by D672 (the end is 10:00 pm, each round its own length)
The user: "in admin > Horari > Durada de cada quina (minuts). it says 25 mins. but 25min * 12 rounds = 5h ... we expect to finish at 10pm". 25 was the code's default and had never been chosen. Asked (a) 16 minutes (planned end 9:52 pm) or (b) 17 (10:04 pm): (a). data/editions/2026.plan.json's `schedule.roundMinutes` is 16, and the cloud's plan was uploaded with only that key changed (undo file …-plan-20261218T191632Z.json in worktree int-0128's data/link/backups). Still open in the same session: how the forecast learns the night's pace and whether Auto wins back lost time (page https://claude.ai/artifact/TPrGbkXKaGDqDCjkWZKc1e).
By: the user, 18 Dec, in the «Durada de cada quina» session. Lives in: data/editions/2026.plan.json; requirements/screens.md › Player app (Horari).

### D637 · Horari: a past row never shows «~», «Venda de cartrons» included · 2026-12-18 · Active; built (33e83194), live cloud 87ef41b5
The user: "the times that are in the past should not have «~», only the future ones". Every row already did (D535) except «Venda de cartrons», which kept its «~» until «Benvinguda» began; it now shows its real time once past.
By: the user, 18 Dec, in the «Durada de cada quina» session. Amends: D535. Lives in: requirements/screens.md › Player app (Horari).

### D638 · Auto wins back lost time over the whole night: the Pace and the Breaks' countdowns · 2026-12-18 · Active; amended by D672 (songs down to 70%, Breaks planned at 2 min); built (4a23b426 … 7ccc7836), live: cloud bf3ab74a, Mac app 0.1.35
The forecast learns tonight's times as the night goes (recent rounds weigh most); the night's target is the plan's «Final previst»; Auto steers towards it over all the rounds left, not one round at a time. Q1 (a): Auto may change the Pace (±20 %, only in the early and mid Phases of normal rounds, as today) and the normal Breaks' countdowns (1–5 minutes instead of 3). A throw's Descans keeps its 10 minutes. Pausa time counts as lost and is won back over the night. Q2 (a): build it now; the phones' Horari follows that plan. The console's part (the night's Drift and what Auto is doing) goes to mockups first.
By: the user, 18 Dec, in the «Durada de cada quina» session. Page: https://claude.ai/artifact/TPrGbkXKaGDqDCjkWZKc1e. Amends: D471 (the Drift's catch-up); U114's built default (Pausa time counts as lost) now spread over the night. Lives in: requirements/show-and-music.md › Auto-advance, Pace and Drift.

### D639 · Auto never steers the Desgraciat or the Especial; the Especial has its own, longer Pace · 2026-12-18 · Active; built (4a23b426 … 7ccc7836), live: cloud bf3ab74a, Mac app 0.1.35; the 17 s confirmed (19 Dec)
The user: "in especial round we do more show and songs should play longer … it would be a pitty if we rushed through it … i preffer to end late than to not take advantage of the special round exitement … same for desgraciat". Auto changes nothing in those two rounds, and the Especial's Auto Pace is longer than the other rounds'. The value, 17 s (2025's Especial), was the session's proposal; the user confirmed it on 19 Dec: "The Especial's 17 seconds a song OK".
By: the user, 18 Dec, in the «Durada de cada quina» session. Page: https://claude.ai/artifact/TPrGbkXKaGDqDCjkWZKc1e. Lives in: requirements/show-and-music.md › Auto-advance, Pace and Drift.

### D640 · The phones' «Fi»: a steady 10 pm before the night, the live minute once it has begun · 2026-12-18 · Active; amended by D672 (5 minutes of slack); built (4a23b426 … 7ccc7836), live: cloud bf3ab74a, Mac app 0.1.35
The user: "show the users a consistent 10pm. at least before the show starts, then we may show the exact time even if before 10pm". Before the night begins, Horari's «Fi» shows the plan's end rounded up to the quarter hour (10:00 pm); once it has begun, the live minute. "i'm fine with the player app to not hesitate much on changing the times, of course prevent quick flickers, but dont delay the info much", and "discreately indicate that the sehcdule prediction updates in real time".
By: the user, 18 Dec, in the «Durada de cada quina» session. Page: https://claude.ai/artifact/TPrGbkXKaGDqDCjkWZKc1e. Amends: D535. Lives in: requirements/screens.md › Player app (Horari).

### D641 · The activity log keeps the night's predictions and the presenters' holds and skips · 2026-12-18 · Active; built (4a23b426 … 7ccc7836), live: cloud bf3ab74a, Mac app 0.1.35
The user: "save snapshots of our predictions throigh the actual game night … and also track on what moments the presenters did more holds or skips … the data will have to be analyzed understanding the whole context". New activity rows `schedule.sampled` (the forecast as it stood) and `schedule.steered` (what Auto changed), with queries for the analysis.
By: the user, 18 Dec, in the «Durada de cada quina» session. Amends: D598. Lives in: requirements/operations.md › The activity log; tools/activity/README.md.

### D642 · «Tempesta» in the last round's Celebration too · 2026-12-18 · Active; built (513d6405), Mac app 0.1.34
The corn-seed storm usually starts right after the last Bingo, during that round's Celebration, where the console had no «Tempesta»: the tech had to long-press «Acabar la nit» first and then use the end screen's button. Asked again as Q23: (a) also show it in the last round's Celebration, (b) keep D155's places. The user: "of course "q32 a" means " Q23 (a), showing «Tempesta» in the last round's celebration too"". «Tempesta» is now on the console during the last round's play, its Check, its Celebration and the end screen.
By: the user, 18 Dec. Answers U138. Amends: D155. Lives in: requirements/screens.md › Console; apps/console.

### D643 · Best, alternate and reserve hooks: the best when a win may be near, fresh ones otherwise · 2026-12-18 · Active; built (23a12c4f, 8c3850eb, 68b178bb), Mac app 0.1.34
Asked as Q4 (U304): (a) only each song's best hook, (b) a second one where a song has a clearly different strong moment. The user: "i think that if we do a it will be borring. i would like a system that when the temperature is hot it only plays best (to prevent anticlimatic situations), but on other temperatures, after the first play, it can play the other hooks. and i liked that it tryed to prevent repeating the past hooks so it sounds fresh when possible. each playlist plays for 6 rounds, last year was 1 playlist for 12 rounds, we also have to consider this in the decision." A round plays about 51 songs of its pool's 70, so a song is heard about 4 times over its pool's 6 rounds (2025: about 8 over 12); after its first play and its landings near a win, it has about 2–3 landings left, so two alternate hooks give each one a different moment. On more: "2 extras is fine, but i wouldnt make it a hard limit … if i have a song i may add a 3rd or 4th … used after the extras run out". "Hot" is the late and final Phases, not the Heat, which lags and wanders on purpose (the user: "i'm not sure about hot. maybe it causes confusion?"; no new term).
Which hook a song lands on: its best hook on its first play of the night, in the late and final Phases, and out of a Suspense; otherwise (early and mid) whichever of its best and alternate hooks it landed on longest ago tonight (one it hasn't landed on yet first); its reserve hooks join once each alternate has had a turn. A song with no alternates always lands on its best hook. The review: Enter approves the best hook as before; «M» marks the candidate playing as an alternate hook (a song's first two marks; later ones are reserve hooks), Shift+M moves a hook between alternate and reserve, «M» on a marked hook unmarks it. Today's rule goes: early landed only on the best, mid and late on the best or last year's `main` hooks, weighted 2:1 towards the best, avoiding only the last one used. Glossary: Best hook, Alternate hook, Reserve hook (the user's "extra extras" was only to explain, not a name).
By: the user, 18 Dec. Answers U304. Amends: D174 (its "main hook" is the best hook), U56 (b). Lives in: GLOSSARY.md; requirements/songs-and-cards.md › Hooks; apps/show/engine (plan/hooks.ts, audition).

### D644 · A storm started in the last round's Celebration carries on into the end screen · 2026-12-18 · Active; built (f5d63eb1, ade0ff0a), Mac app 0.1.34
Building D642 showed that any scene change ends a throw song: a storm started in the last round's Celebration faded out within 2 s when «Acabar la nit» ended the night, the end music started, and the end screen's «Tempesta» restarted it from its drop. Asked as Q24: (a) the storm carries on into the end screen, the end music starting when it ends or is stopped (recommended: the corn is still flying), (b) keep it. The user: "q24 a, recommended". The end screen's «Tempesta» shows that storm playing and its taps act on it. Every other scene change still ends a throw song.
By: the user, 18 Dec. Amends: D642. Lives in: requirements/show-and-music.md › The corn-seed storm; apps/show/engine.


### D645 · The console's night Drift and Pace: one night chip, «Avança sol» on Següent, a Pace slider · 2026-12-18 · Active; amended by D672 (Auto's limit is ×0.7); built (b1a80689, 544820ec, 54d42b53), live: cloud 46a59c32, Mac app 0.1.36
The user approved the console's design after thirteen mockup rounds (page https://claude.ai/artifact/6S9pyaf6YamwRAv7XM215w, the final one options-13): "Perfect, we can release it".
- **Header:** one chip for the night's Drift beside the moon, in place of the round's chip, in every scene with a target: «a l'hora» within ±2 min, gold late, cyan early; red only when more than 10 min late with Auto out of room (a Pace by hand, or songs at ×0.8 and the next Break at 1 min or none). The orange «Recuperant l'horari» note is gone ("presentors dont have time to read, the info should be displayed visually").
- **«Avança sol»** is a switch on Següent's top-left corner, like Parlem's chime, with the loop arrows; only while the big button is Següent ("if all good, no confirmation needed"). HOME still toggles it.
- **The Pace** is one row with no frame, `[Auto] ‹ rail ›`: Lucide's snail 30 s, turtle 21, walker 17, rabbit 14, rocket 11 (ISC licence) on a faded line, slow on the left. Stops 11·14·17·21·30 s (the user's (a)), sub-steps 25·19·15 s not drawn; ‹ › step to the next one; a tap or drag settles on the nearest and turns Auto off. A solid white handle with the nearest icon, the same height as the buttons; Auto's exact Pace is a navy triangle drawn behind the handle's V dent; the ring, in the rail's colour, only by hand, on the stop the triangle sits on. «Auto» is navy on, white off (no green: "the black text doesnt have good contrast"), and always shows its recommendation, coloured (↑ % gold, ↓ % cyan, the lock in the Especial). A tick (the keypad's `digit`) when a presenter's tap, drag, ‹ › or arrow lands on a stop, never when Auto moves it (the user's (a), an exception to D139). The laptop's + and − step the same way (the build's choice, matching ‹ ›).
- **A Break Auto steered** reads «Descans de 2:25: anem tard.» (or «d'hora»), exact seconds (D646), until the presenters move it.
By: the user, 18–19 Dec, in the «Durada de cada quina» session. Amends: D471 (the Pace picker), D139 (a slider's tick). Lives in: requirements/screens.md › Console; requirements/show-and-music.md › Auto-advance, Pace and Drift.
### D646 · Auto lands on exact values; a steered Break can start at any second · 2026-12-18 · Active; built (the engine already did), live: Mac app 0.1.35
The user: "auto doesnt have to move to snap points, it can land in precise values. same for the break time it can start at a non hole number". Auto's Pace is the exact steered value (e.g. 14 × 0.94 = 13.2 s) and a Break's steered countdown any whole second (e.g. 2:25), shown as such.
By: the user, 18 Dec, in the «Durada de cada quina» session. Lives in: requirements/show-and-music.md › Auto-advance, Pace and Drift.

### D647 · Show what the winner receives · 2026-12-19 · Active
A voucher's face value or a discount belongs in the prize title, including La Bugada's «Val de 10 €». Monetary donations to the club stay private. Use digits for quantities and name the prize directly when it is a meal, service or product. The public menu for Carbó is «Menú per a 2». Keep the 19 December basket assignments. Admin can separate a prize's contents with spaced middle dots. The phone renders them as a list under the prize, so each «Lot de Nadal» retains its own contents and one logo.
By the user, 19 Dec. Amends D628. See data/editions/2026.plan.json and apps/player/components/PrizeBundle.svelte.

### D648 · A scroll on the phone is silent · 2026-12-19 · Active
In scrolling lists on the phone, wait for a confirmed touch or pen click before the sound and vibration. This covers the menu, Horari and card tiles, including a finger that rests before it scrolls. A mouse press or a finger on a fixed button still sounds immediately. When the product page opens, the page transition supplies the release.
By the user, 19 Dec. See packages/ui/ANIMATIONS.md and apps/player/device/touch-rules.ts.

### D649 · Keep the shuffle going at closing · 2026-12-19 · Active
Doors, every Descans and closing share the shuffled pop playlist throughout one Game. A track advances the journal cursor when it starts playing. Closing continues after the furthest track heard, even after a restart. Its volume control and back button remain local to closing. Pausa keeps its own playlist. Older journal entries for the separate ordered closing playlist do not advance the shuffle.
By the user, 19 Dec. Resolves U97 and amends D129 and D593. See requirements/show-and-music.md.

### D650 · Time the phone and projector against the show · 2026-12-19 · Active
A live phone measures its round trip to the cloud. The room independently measures its round trip to the Mac. Both use the shortest recent trip, with the previous one-way estimate on older connections. The phone draws a published target and caption on the scheduled landing, even if its confirmation is still on the way. Only confirmed landings change history, marks and prizes.

The two screens pin halo peaks, moving lights and victory colours to the music, including the actual loop playing in a Celebration when it has a grid. The upper limit is 178 pulses per minute so Flying Free and Shin Chan Dance run on every beat. Info and Barra sway during play at the two hottest public Heat levels. The Phase stays private. Besos has a measured 105 bpm grid anchored at 30.05 s in the 2026 mix.
By the user, 19 Dec. See packages/ui/ANIMATIONS.md and the 2026 song 10 override.

### D651 · Undo, discard and hear the original Correcte · 2026-12-19 · Active
With no marks left, Enrere silently discards the current card through the manual-review path. It carries the claim ID and a distinct step so a delayed undo cannot discard a card. Remaining claims and earlier winners keep their order. A successful reveal uses the existing Correcte sample, including when a presenter advances early. An immediate Celebrem cancels a pending reveal sound and starts only the fanfare. The existing exception for music with its own fanfare still applies.
By the user, 19 Dec. Amends D127 and the spoken check flow.

### D652 · Phone notification preferences · 2026-12-19 · Active
Song notifications list the matching cards above the song. Card nicknames stay on the device. Opening the player clears only its song notifications. Comandes can be enabled in settings before the first order. The browser asks for permission on the tap, and the cloud receives the subscription for orders only after the device has a customer proof.
By the user, 19 Dec.

### D653 · Share sponsor visibility across visits · 2026-12-19 · Active

Descans uses the round heading slot. PlayerSponsors gives each sponsor a random position on each visit and keeps that order across plan refreshes. Descans, locked Premis and the end screen share the interactive logo loop. Reduced motion and Data Saver keep the shuffled list without movement. A touch on any sponsor sticker waits for a confirmed tap before making a sound. Named prizes stay in the organizers’ order.

### D654 · Verify timing against the recording · 2026-12-19 · Active

Run `tools/prep/.venv/bin/python tools/prep/audit_beats.py --repertoire 2026` after preparing the drums. Inspect the first 30 seconds from each hook for uneven spacing, local tempo disagreement and a repeated offset from the drum attacks. Compare the mix and more than one passage. Syncopation and free-time intros can flag good grids. For a steady recording with a verified anchor, use `fixedGrid`. For isolated false or missing detections in a changing tempo, `beatEdits.omitSec` and `beatEdits.insertSec` edit the raw peaks before smoothing and tempo folding. Derive the analysis again and refresh snippets and stems, including the per-bar levels used for transitions.

### D655 · Keep the player responsive through a long round · 2026-12-19 · Active

CardPopover animates the live card, its header pieces and one shared map with native transforms. This replaces the full-screen capture and each slot’s separate transition. Near-viewport observers limit decorative SVG work while preserving labels, buttons, layout and marked cell state throughout the list. Hidden history has no scroll timelines. A small backing on the sticky drum replaces the moving full-list mask. Taps between the pre-song tabs slide only the track.

SongMarks shares the arrangement between the strip and Historial, stacking a pair in the strip. Marks follow the beat, resting in scrolling rows until the scroll settles. The two hottest public bulb levels add four seconds of movement to corner icons and a single wave down the visible history on each new arrival. Keep labels still, preserve the reader’s place and respect reduced motion.

### D656 · Make both start paths visible · 2026-12-19 · Active; the guide opens on «Horari» since D690

When a normal click resumes a recent game, the Mac toolbar offers **Opcions…** beside **Engegar el show**. It opens the existing chooser, also reachable from the menu bar. If the main button already opens that sheet there is only one button. A secondary click can open the system toolbar menu.

At the doors, the top button opens **Guió de la nit** on the welcome section. It shares the menu’s dialog. **Llançament** stays in the break controls.

### D657 · Return to the doors before the first shuffle · 2026-12-19 · Active

The first introduction can return to the opening screen with **Enrere** until the first shuffle. The engine tells the console when that path is available. Returning clears the introduction clock, including on replay, and preserves sold cards, the music queue and prizes already announced. As with later introductions, leave **Pausa** first.

The projector keeps every scene in its own stacking context. Sticker order controls the collage inside the scene while the pause screen covers the entire scene.

### D658 · Release closed cards and sponsor lists · 2026-12-19 · Active

In Chrome 159 a JPEG XL source assigned inside a detached template kept its image and every ancestor alive after removal. Reopening the same card repeatedly retained one whole dialog each time. The shared Cover and LogoTile components now create the picture after mount, with both candidates together so the browser still selects the format. Plain JPEGs and the retry after an image failure work as before.

The phone regression test serves the local demo under an isolated hostname with a JPEG XL sample, because localhost exercises only JPEG. It reopens a card and checks that old dialogs are collectable. Keep this check alongside the long-list scroll and motion tests.

### D659 · A buzzer on a wrong reveal and room for the fanfare · 2026-12-19 · Active

Use the red buzzer from the pad for a wrong reveal and Correcte for a right one. Preload both, route reveals through the Check volume, and keep the verdict separate. In Desgraciat the losing reveal is a song that has played.

The music falls by 6 dB over 75 ms for a win or failure fanfare, returning over 450 ms after its decoded end. The adjustment is relative to the music, Parlem and their current settings. Muted fanfares leave the music alone. Overlapping cues share one dip through the last end time.

### D660 · Let presenters see the suspense plan · 2026-12-19 · Amended by D673

Use a 1.55-second buildup with three paired heartbeats before either outcome. Choose one position for a line and up to three for a full card, favouring less-played songs away from the latest draws. Always include a wrong reveal. The tablet marks the planned positions. The projector receives only the timing of the current reveal. The phone receives no reveal plan.

Pressing A during the heartbeat resolves that song immediately. A separate press advances or gives the verdict. The correct sound and hook confirm a regular hit. Both outcomes have identical heartbeats until resolution. A miss plays the red buzzer with the song. An unplayed song bends after 2 seconds and continues with the original broken-tape filter, including on loop and after Pausa. In Desgraciat the losing song has played and sounds clean. A failed check that returns to the round keeps the short failure fanfare, followed by Directed by Robert B. Weide. The longer Mario Kart track remains in the media library outside the active selection.

An outgoing round song stays quiet during a verdict. Its gain carries over to its fade and reverb so neither swells as the check ends. Discarding a card can still restore the round song.

### D661 · «Val de N €» for every voucher, and Croack's prize · 2026-12-21 · Active

Croack gives a «Val de 100 €». It joins Quina 1, where Croack was already thanked, right after the headline prize. Croack is now a prize donor and leaves the financial thanks.

«15 € de descompte» and «Val de 15 €» mean the same. Every euro discount is titled «Val de N €» (Can Ribas, Nèpoca, La Petite, Abril). Begur Jewellery's «20 % de descompte en tallers» stays, as it is a percentage.
By the user, 21 Dec. Amends D647. The Quina and the position are the session's reading. See data/editions/2026.plan.json and packages/ui/edition-thanks.ts.

### D662 · The Line gives wine and a fuet, and El Taller gives «Producte» · 2026-12-22 · Active

The Line's bag has no neules, so its prize is «Ampolla de vi i fuet» in every Quina, and the presenters' script says the same. Something may take their place once the organizers know. The «Lot de Nadal» kept its neules here (D663 removes them).

El Taller's «Pack de productes» is «Producte» in its three Quinas. Begu.u's «Botes i complement» is confirmed. La Palma's prize is still pending, so it stays thanked in Quina 8 with no prize.
By the user, 22 Dec. See data/editions/2026.plan.json and apps/console/script-text.ts.

### D663 · Every «Lot de Nadal» holds the same 18 things · 2026-12-22 · Active

The organizers' draft of «Premis paneres» (21 Dec) gives all 12 hampers one list: chocolate, panettone, turrón, white wine, red wine, cava, oranges, rice, chickpeas, sweets, «palitos», olives, galets, broth, sardines, tomatoes, a fuet and the Barrakudes T-shirt. The neules, the Raffaello and the pineapple are gone, so the two alternating lists become one.

The sponsors' prizes match the plan. Croack stays a prize donor (D661), though the draft still lists it as money. Begu.u stays «Botes i complement» (D662), though the draft says «Botes + mocador».
Source: the draft the user gave on 22 Dec. Amends D662. See data/editions/2026.plan.json.

### D664 · Everyone meets at 10 am on the 27th to prepare and rehearse, and the prize list is definitive that day · 2026-12-22 · Active

Amends D605, which planned only equipment tests for that morning. The team meets at 10:00 in the venue, prepares everything and rehearses with the presenters. The night's Game starts fresh afterwards.

The user gets the definitive prizes that same day. Until then Croack keeps its «Val de 100 €» in Quina 1, though the staff may change it, and La Palma stays pending. If La Palma gives no prize in time, it's removed from the sponsors. Both changes are plan data and need no app release. If Croack turns out to give money, only the phones' financial thanks and the tablet's opening thanks need a code change (packages/ui/edition-thanks.ts).
By the user, 22 Dec. See night-runbook.md › The 27th at a glance and The definitive prize list.

### D665 · One hook editor, for the hooks and the transitions into them · 2026-12-23 · Active
The user, on the hooks review and the transition playground: "Please remove most of the things we did … I want the same UX [as video editors' keyframes] but for our hooks … This is a complete refactor, every button and feature has to earn staying in." Asked for a grilling session first; agreed over two rounds the same day.
- **One page** (`/show/audition.html`), styled as a one-off, no design system ("this is an internal tool I only use"). The transition playground, the song page and their notes, verdicts, suggestions and preview controls are gone.
- **Marks** are quick guides dropped while listening («M»). Last year's hooks of the 31 returning recordings start as marks, with last year's fade-in as their lead-in.
- **Slots:** the best hook, two alternates, a reserve, and one more once it's taken, always visible, each with its own icon and colour. A digit makes the hook at the playhead or plays from it (a trial the user may reverse); ⇧ and a digit, or a drag, swaps two.
- **A hook is one object:** where the song lands and its lead-in. Moving one never moves another; it snaps to beats, or not with ⌘. The song's bars follow its best hook.
- **T** plays the next transition at once, **R** the same one with the change just made, **X** never uses this type into this hook again.
- **Undo and redo** cover every edit of the song, and survive a reload.
- **A song is done** when its best hook is the user's: placed, moved, or accepted with Enter.
- **Drafts** (the user: "maybe astra can already draft the hooks with all their variants for me"): every song starts with its slots drafted, hollow until accepted: the 31 returning songs from the user's own 2025 hooks, the others from Astra's listening. Enter takes the whole song. A draft that isn't accepted never plays, but for a best hook, so the song always has one.
By: the user, 23 Dec. Amends: D607, D623, D625, D630 (the pages; the store stays), D643 (the review's keys). Lives in: apps/show/README.md; GLOSSARY.md; apps/show/engine/src/hooks.

### D666 · The next song comes in over its hook's lead-in, and the room never loses the beat · 2026-12-23 · Active
The user: "so far it feels like it is always the same and doesnt sound good in all songs", and "the transitons should also care bout the next song, not only doing the efect on the current playing … the sound plays for too short and cuts abruptly". Measured first: in 92% of 3,975 simulated transitions the next song opened in 20 ms or less, and 75% of hooks had no pickup. In 2025, 73% of the hand-set hooks faded in over a second or more.
- **The lead-in:** the next song rises over it with its bass (and its drums, while another beat plays) held back for the hook: over the outgoing song when their tempos agree, else on its own after a beat of overlap.
- **A beat through every gap:** the next song's own drums under a build, the hook's groove looping, or a plain kick and clap; the outgoing song's drums alone through a gap. Hard cuts ring out in the reverb.
- **Tempo matching** reaches ±15% (it was ±8%): 49% of 2026's pairs instead of 28%. The Blend and the drum swap are drawn more, the stops and gags less. The trans gate only pumps, and a brake never comes before a build.
- **The voice cue of 21 Dec is removed:** the user never asked for it.
- **How it was judged:** GPT-6.3 Astra, through the user's Codex sign-in, comparing old and new blind, in random order. On 44 pairs of songs not used for tuning, the new one won 39.
- **Two types left the draw,** by the user's own rule ("we can delete the ones that dont play well such as one that cuts the song and has too much akward silence"): the fake drop (overall 4.6 of 10, "flow" 3.2) and the stop-time hits (5.6 and 4.2). On 12 fresh pairs, blind, what the show draws instead won all 12. The drum swap stays, drawn half as much (6.4; the new song often arrives out of nowhere).
- **The user has heard them:** "So far i think this is a great improvement. we can release what we made once you finish". The suggested lead-ins on the night are D670.
By: the user, 23 Dec (the aim, the lead-in, Astra as the listener); the engine's rules are Claude's. Lives in: apps/show/engine/src/plan/entrance.ts; tools/prep/steps/lead_in.py; tools/listen.

### D667 · The outgoing song finishes its sentence before a transition takes it · 2026-12-23 · Active
The user, on a transition that cut «'Cos I can—» instead of «'Cos I can't resist it no more»: "this is a general advice".
- **Every sung sentence's start and end** is heard by ear (Astra, whole songs in overlapping pieces; only times are kept, never words) and set on the voice's own breaths: 7,474 in the 135 songs.
- **The landing search** prefers a moment where the voice goes between two sentences. When a sentence ends up to 2.4 s after that, the outgoing voice alone finishes it over the transition. When neither fits, up to 5 other types are tried.
- **Marked by ear,** 92 transitions of the same pairs and draws before and after: "finishes" 6.0 → 6.8 of 10, overall 6.6 → 6.9, bad ones (4 or less) 8 → 5. As the show draws them now, with D666's changes, on 40 fresh transitions: finishes 7.1, no silences 7.5, overall 7.1, 2 bad.
By: the user, 23 Dec (the rule); how it's built is Claude's. Lives in: apps/show/engine/src/plan/lines.ts; data/repertoires/2026/lines.json; tools/prep/steps/lines.py; tools/listen/lines.ts.

### D668 · Drafts for every song, with reserves that feel different · 2026-12-23 · Active; the drafts wait for the user
Every one of the 135 songs has its hooks drafted: 135 best, 255 alternates and 476 reserves. Astra heard each song whole, heard each moment again up close, and heard it start exactly where it lands; the ones that started late or early were moved. 2025's own hooks come first for the 31 songs that return.
- **The reserves are the moments with another feel:** a rap, a breakdown, a bridge, a chant, another groove. A song heard for the fourth time sounds like something new.
- **Nothing changes hands by itself.** They are the computer's (`provisional`) until the user accepts, moves or replaces them. Until then only the drafted best hook plays (D665).
By: the user, 23 Dec (the drafts and the reserves' different feel); the choice of moments is Astra's. Amends: D665. Lives in: data/repertoires/2026/overrides; tools/listen/hooks.ts, refine.ts, settle.ts; apps/show/tools/draft-hooks.ts.

### D669 · The Desgraciat and the Especial always land on the best hook; reserves have no limit elsewhere · 2026-12-23 · Active
The user: "one note about the reserves: we can use no limit, exept on the desgraciat an especial that they play best always".
- **Normal rounds:** D643 as it is. A song's reserves join once each alternate has had a turn, however close to another song's reserve.
- **The Desgraciat and the Especial:** every song lands on its best hook, in every Phase, a song already heard tonight included.
By: the user, 23 Dec. Amends: D643. Lives in: requirements/songs-and-cards.md › Hooks; GLOSSARY.md; apps/show/engine/src/config.ts (BEST_HOOK_ROUNDS), show/show.ts (hookFor).

### D670 · On the night, a hook nobody set a lead-in for plays the suggested one · 2026-12-23 · Active; applied by Claude on its own recommendation
Q13 left the lead-ins of untouched hooks for after the user had heard about ten. The user then heard the editor's transitions ("So far i think this is a great improvement") and asked for the release with no more confirmations, so Claude applied what it had recommended. The night plays what the editor draws dashed: from the hook's sung line, the last bar before a drop, or one second. A lead-in set by hand always wins, zero included.
By: Claude, 23 Dec. Amends: D666 (Q13). Lives in: tools/prep/steps/lead_in.py (fill), tools/prep/analyze.py.

### D671 · The card is typed on our own page, in our own box · 2026-12-23 · Active; off in production until the bank lists our site
The user: "can we have the card form in our page, and skip redsys?", then "using our components for the inputs, with [our] ui style, but we send it to redsys of course", in comandes's app and here alike. The fields are Redsys's own frame inside a text field of ours, so the card's number never reaches us.
- **One frame with the three fields.** On a real iPhone, three separate ones never filled the expiry; the user: "autofill is very important".
- **It follows comandes:** the box shows while the event says `redsys.cardForm`. With it off, or where the frame can't be shown, «Targeta» is the bank's page as before, by itself. Nothing to release here to turn it on or off.
- **The card is checked before the order is placed**, so a mistyped number leaves no order waiting.
- **A card to keep, or one its bank wants to check,** still goes to the bank's own screen and back.
By: the user, 23 Dec. Amends: D632 («Una altra targeta» is typed here). Lives in: apps/player/ordering (logic/card-frame.ts, pay/typed-card.svelte.ts, components/TypedCardBox.svelte; UX.md § 4.5, § 7.5); comandes ADR 0021.

### D672 · The night is planned to end at 10:00 pm, and each round at its own real length · 2026-12-24 · Active; built, not released
The user, after a whole-night run that ended 38 minutes late with Auto at its limit from round 2: "how would be the ideal plan? if we made the calculations, why we where 26mins off? we cannot remove 1 round because we have the prizes already distributed. for me auto can be allowed to be faster, but the schedule should be well done", and "maybe the first song play is too long". The plan gave every round a flat 16 minutes, while the engine's own timing needed about 36 minutes more, so Auto was at its limit before anything went wrong and could win nothing back.
- **The end is 10:00 pm** (it was 9:52 pm). Nobody waits for it: there's no DJ, only Spotify while everyone takes down (D137).
- **A song's first play lasts 18 s, not 22 s,** at the default Pace. D174's reason stays: a song nobody has heard tonight plays longer than a repeat. D175 had accepted a night 12 minutes longer for the 22 s; the measured nights could not afford it.
- **Auto may shorten the normal rounds' songs to 70%** (it was 80%), so 14 s becomes 9.8 s at the most. It still never touches the Desgraciat, the Especial or the Descans (D639).
- **Normal Breaks are planned at 2 minutes,** not 3 (plan data, set in Admin). Auto still moves them between 1 and 5.
- **Each round has its own planned length,** worked out by one shared function from its songs, its first plays, its Checks and the welcome. The plan's data keeps its shape, because an older Mac app refuses a plan with a key it doesn't know: `roundMinutes` is now the rounds' average (17.5), and Admin works it out from «Final previst».
- **Before the night, «Fi» allows a forecast up to 5 minutes past the plan's end** (Claude's detail): with an end at 10:00 pm on the dot, a forecast of 10:01 would have shown 10:15 pm.
- **The forecast's allowances stay** (an intro of 60 s, no stops). In 2025 a Break and the intro after it took 2.3 minutes together, against 3 now, and a round's Line stop and other stops took 91 s, against the 100 s allowed.
- **Measured** on simulated whole nights of this year's songs, cards and plan, five seeds each, the presenters taking what the forecast allows: no delays, 0.8 min early to 1.7 late; 12 minutes lost early, 2.2 early to 1.1 late; 25 lost through the night, 2.3 to 5.8 late.
By: the user, 24 Dec (the end, the first play, Auto's limit, the Breaks, the real lengths); the shared function and how it's kept in the plan are Claude's. Supersedes: D175, D636. Amends: R1-Q30, D174, D638, D640, D645. Lives in: requirements/show-and-music.md › Auto-advance, Pace and Drift; requirements/screens.md › Admin, Player app (Horari); night-runbook.md › The night's schedule; packages/protocol/planned-times.ts; apps/show/README.md.

### D673 · The Check's suspense builds, in time with the music, and lasts longer when more is at stake · 2026-12-24 · Active

The user: "the suspense effect in the check could be improved, use astra to make something that sounds right, and the length doesnt have to be fixed, and have a little bettertransition". The first one chopped the music off, thumped softly three times (nearly all of it below 150 Hz, the first pair still under Parlem) and jumped to the answer. Blind, Astra called it "an accidental gap".
- **The song before sinks** under it: dark and low in 0.7 s, but still there. At a card's first song the round's own music goes far down over the same time.
- **A heart beats in its time**, with a chord behind it that doesn't resolve, then a drum roll and a short breath. The answer comes on the beat.
- **It lasts 1.4 to 5 s:** about 2 s at a card's first song, 3.2 s at a Line's last, 4.2 s at a full card's last, then fitted to the music's beat. Only what the room knows already decides it (how many songs are right, how many it needs, the music), so its length is no hint.
- **A press still ends it at once.** Another within 0.35 s of the answer does nothing, however the suspense ended: a double tap, two presenters at once, or a press on its way as it ran out would skip an answer nobody has heard. The hold (Seguides) isn't affected.
- **A projector isn't sent the answer until it's out.** It used to get it as the suspense began.
- **Chosen by ear, blind:** a heart alone, a roll alone, strings with a clock, and a heart with a roll. The last one won every time, then beat the first one in 28 of 28 pairs, most of them moments it wasn't tuned on.
By: the user, 24 Dec; the sound is Claude's, judged by Astra, and waits for the user's ear. Amends: D660 (the 1.55 s and its three pairs). Lives in: requirements/show-and-music.md › Hold music and the Check's sound; apps/show/engine/src/plan/check-suspense.ts, audio/synth/check-suspense.ts, config.ts (FLOW.check.suspense).

### D674 · The night's first intro has two steps, and each intro its own music · 2026-12-24 · Active

The user: "in the first round to have a 2 steps: intro and quina rules, and 2nd the prizes of the round. we could use diferent songs. and also for each round intro we could have a diferent song".
- **The Welcome** comes first, on «Començar la nit»: the projector shows only the night's name, and round 1's prizes stay locked on the phones. «Premis de la Quina 1» goes on to round 1's intro, as it was. Enrere goes back a step.
- **Music by the round's place in the plan,** in `data/repertoires/2026/intro-music.json`, which ships with the media. For now: Mii Channel for the Welcome, Coconut Mall for round 1, Parasail Minigame for the rest, until the user goes through the suggestions.
- **A second tap** on «Començar la nit» is ignored for a moment: it would unlock the prizes for good.
By: the user, 24 Dec (the two steps, the music, the three tracks for now); the details are Claude's. Amends: D129, D510, D531. Lives in: requirements/screens.md; requirements/show-and-music.md › Music for each moment; GLOSSARY.md › Welcome.

### D675 · The Shuffle goes down a drain and comes out as the drum · 2026-12-25 · Active

The user: "the shuffle animation is borring. i would like something cooler like the covers move into a vortex and end up makign the drum, instead of the dum fading in from nowhere", and on the first version: "simple start spining without aligning to 3 spyrals", with no cover leaving the vortex, "as if they were flished on a toliet".
- The covers rise onto a wall and all start to turn at once from where they are, one way and only inwards, faster near the middle. They come out round the edge as the drum, each in its own place in the public drum order. The speeds do the mixing, with a whoosh and a clack of its own.
- **Time to see the songs** ("i want it doesnt move immediatelly to the vortex"): the wall stays about 2.3 s while a wave lights each cover in turn, then draws back before the plug comes out. 7.7 s in all.
- **«Barreja a cada quina»,** in the console's settings, on by default. Off, only the night's first round has the animation; in the others «Barreja» draws the Queue in public as always and the drum is there in 0.8 s.
By: the user, 24 and 25 Dec. Amends: D344. Lives in: packages/ui/ANIMATIONS.md › `shuffle`; packages/rules/shuffle-motion.ts.

### D676 · A song that starts from silence in mid-round lands in 3 to 5.5 s, out of its own sound · 2026-12-25 · Active

The user: "after a failed check, that the music starts from silence, the transition doesnt need to be 9s long, we can save a bit of time on there. and we can make some transitions from silence". Of fourteen starts tried in two rounds, "only the voices ones sound good. I like the one that played in the vorted video, it used a psrt of the song for it".
- With no song leaving in mid-round (a failed Check above all), the next song lands 3 to 5.5 s after the press, whatever the Pace.
- **Made of the song itself, never of effects:** «Voice alone» (its singer, up to the hook; 55 songs) and «Its own groove» (its hook's own drums looping up under a light build; 127 songs). The 8 songs with neither come in from their own bars just before the hook.
- Rejected: claps and stomps, a gramophone, a drum rumble, a cut to drums and bass, one hit and a breath, and the rest of the first nine.
- A round's first song keeps its long build. No fake-out in a Spin under 4.8 s, and the final-lap fanfare waits for the next Spin.
By: the user, 24 and 25 Dec. Lives in: apps/show/docs/dj-techniques.md; apps/show/engine/src/plan/starts.ts.

### D677 · Every cover on the phone has a tiny picture from the first second · 2026-12-24 · Active

The user, on an iPhone: "many songs in the drum show the placeholder, they shold have very loq quality at first a,d then load higher quality later".
- One 28 KB image with every cover comes with the page, and each cover shows its square of it until its own file is here. The drum asks only for the cover it will rest on and two on each side; the rest trickle in as before, to spare the venue's network.
- **The switch under the drum** on iPhones, reported with it: the drum's size now reaches Safari (packages/ui, inherit-lint.test.ts keeps the pattern out).
By: the user, 24 Dec. Lives in: apps/player/README.md; packages/ui/data/cover-index.ts.

### D678 · The screens move with the music, one thing at a time · 2026-12-25 · Active

The user chose from 16 filmed ideas, and on the first: "should not happen always. because if we have many animations it may be oberwealming".
- **The projector while a song plays:** each 4-bar phrase gives the window's beat, the title's wave, the drum's dance (hot rounds only, another move each bar) or rest, by the Heat, never two together besides the bulbs. Still for 4 s after a landing, before a Spin, and under Parlem, Pausa and a Check.
- **Elsewhere on it:** the intro's stickers land on its music's beats, from the first one; the Quina's letters and logos, the Desgraciat's finalists and the Welcome's name dance.
- **On the phone:** the small card that holds the song hops; on a whole card the song's cell beats. «LÍNIA!» and «QUINA!» stamp only while the song that completed them plays, then rest.
- **A landing knocks the whole ring** on its own beat, with weaker echoes on the bar's other beats (within 2 s), not on the Desgraciat's finale.
- **Not built:** the Break's wave, the drum's steps and wind-up in a Suspense, the phones' common glow (it could be mistaken for the song on your card).
By: the user, 25 Dec. Lives in: packages/ui/ANIMATIONS.md; apps/stage/model/song-dance.ts; apps/player/logic/dance.ts.

### D679 · «Animacions» on the phone: Totes, Poques, Cap · 2026-12-25 · Active

The user: "in player app, what do you think in settings to have an option to redude animations? i'm thinking about a tab options with 3 options: Cap (same as redudec motion), Poques, Normal. you're expected to figure out the best solution", and then "bulbs on the beat, can stay in poques, they are important".
- **«Totes»** by default. **«Poques»** keeps what tells something (the drum, the landing, a mark coming on, your song, «LÍNIA!», drawers) and the bulbs on the beat; what loops for atmosphere stops. **«Cap»** is reduced motion.
- The phone's own request (reduced motion, Data Saver) wins, and Ajustos says so.
- **The marks dance** in a hot round: another move every four beats, not while your own song plays.
By: the user, 25 Dec; the split is Claude's. Lives in: requirements/screens.md › Player app; packages/ui/ANIMATIONS.md, principle 8; apps/player/calm.css.

### D680 · The phone page rests when it can, and steps down on a phone that can't keep up · 2026-12-25 · Active; the step down undone by D682

The user: "i want perfectly smooth framerate in any phone. and also not much battery usage".
- **A loop moves only transform or opacity, and rests when it can.** Three loops had the page restyled 60 times a second for as long as they showed (the dashes round the song playing now, the Break's ring, the hint's arrow). At 4x CPU slowdown the main thread went from 440–527 ms a second to 13–17 while your song plays.
- **«Poques» by itself, for the visit,** when a phone keeps missing frames or is held at 30 a second (low power mode). A pick by hand always wins, and Ajustos says why.
- **Known limits,** never measured on a real phone: at 6x slowdown in «Poques» a Spin still loses about 9 % of its frames, and opening a card or a drawer takes one 80–90 ms task at 4x.
By: the user, 25 Dec. Lives in: packages/ui/ANIMATIONS.md, principle 9; apps/player/README.md; tools/e2e/phone-rest.spec.ts; tools/e2e/perf/phone.ts.

### D681 · A Pace by hand lasts its round, and Auto has a second gear for a very late night · 2026-12-25 · Active

The user, after a full test night that ended 19 minutes late: "this is a problem. 19min is too much. where was time lost and why? please figure out solutions", and then "yes" to these three.
- **Where the 19 minutes went,** against the plan: 12 lost on purpose, 23 of stops (one Pausa of 5), 9 of intros longer than the minute allowed, 6 in a round with its Pace by hand, 1 in the welcome; Auto won back about 32. The robot stopped for half an hour; 2025's presenters made four long stops all night. Nights like 2025's end within 2 minutes of 10:00 pm.
- **A Pace picked by hand lasts its round.** «Auto» comes back by itself as the round's Break starts (or at the next intro). Picked in a Break or an intro, it's the next round's. Before, one touch turned Auto off for the rest of the night, and nothing could win time back: 12 minutes lost and the Pace touched once in Quina 4 ended 17 minutes late, and now on time.
- **A second gear,** only once Auto is at its limit (songs at 70%, Breaks at a minute) and the night would still end late: the normal rounds' last songs lose their extra length (17.5 s → 14 s), and the Descans shrinks from 10 minutes to 6 at the least. A landing that probably completes a card keeps its 21 s, so people have time to shout. The Desgraciat and the Especial are still never touched (D639).
- **What it wins:** about 2 minutes in the songs and up to 4 in the Descans. A copy of the test night ends 9 minutes late, not 14.
- **Tried and left out:** Auto hurrying earlier, with some minutes in hand, or aiming at 9:50 pm. On a bad night it wins 0 to 4 minutes, since what it lacks is room, not time to react, and a calm night would end at 9:50.
By: the user, 25 Dec; the numbers are Claude's, from whole simulated nights (three seeds each). Amends: Q35 (D471), D638, D639 (the Descans), D672. Lives in: requirements/show-and-music.md › Auto-advance, Pace and Drift; apps/show/engine/src/plan/night.ts; apps/show/tests/night.test.ts; night-runbook.md.

### D682 · «Totes» on every phone: the app never turns the animations down by itself · 2026-12-25 · Active

The user, during a test with people: "animations should be at "Totes" by default, also release that asap". «Totes» was the default, but a slow phone, or one in low power mode, went down to «Poques» by itself (D680). That is gone. A phone that asks for less itself (reduced motion, Data Saver) still gets it, and a pick in Ajustos still wins.
By: the user, 25 Dec. Amends: D680. Lives in: apps/player/logic/motion.ts; packages/ui/ANIMATIONS.md, principle 8.

### D683 · A Suspens is three songs, and the window jumps between them · 2026-12-25 · Active; its second of silence replaced by D686, its cuts by D687

The user, during a test with people: "please release the 3 song animation and the best suspense sound you have, i will later decide if i want another. and release asap so we can try it".
- **What the room sees and hears:** the song stops on its next beat. Three covers stand where the drum was, and the gold window jumps from one to another; each is heard from its chorus, without its own drums, over the drums of the song that will land. A first look at each, then shorter and faster ones. Letting go starts a last race (about 5 s), a second of silence, and the song lands, a little louder than the rest.
- **The other two are real songs still to come** that go at the next one's tempo (within 8 %, or 15 % when few are left), prepared while the song before plays: a few seconds of each, so nothing waits at the press. Which place the real one has, and when the window first reaches it, are drawn each time. The last look of the race is never the real one: the song just heard would land with no surprise.
- **The buttons are the same:** «Suspens», the remote, letting go, the way out with «Enrere», Parlem or Aguanta (the song that stopped comes back where it would be), and the 30 s after which it lets go by itself. Blind listening found it best held for 8 to 12 s; past 15 it sags.
- **The build of D457 stays for when three songs can't play:** right after a landing, with few songs left, a song in 3/4 or with an uneven beat at its chorus, or a Spin whose song has already begun to leave.
- **The sound is the lab's** (#68, closed that morning), judged by Astra; through the show it scored 8, 9 and 7 out of 10 on three draws, with no clicks and no holes. The picture is the prototype's idea 14.
By: the user, 25 Dec (the picture and the sound); the numbers are Claude's. Amends: D10, D38, D457. Lives in: requirements/show-and-music.md › The presenters' controls; GLOSSARY.md › Trio; packages/ui/ANIMATIONS.md › `trio`; apps/show/engine/src/plan/trio.ts; apps/stage/model/trio.ts; apps/show/tests/trio.test.ts.

### D684 · The tablet's console over https, so its screen stays on; http stays, and is the way back · 2026-12-25 · Active

The user, of the tablet's `http://` address: "can you make it https?... an agent can work on it". A browser keeps a screen on only for a page it considers secure, and `http://<the laptop's address>` isn't one.
- **A name for each address.** `172-20-10-2.quina-lan.barrakudesbegur.org` says 172.20.10.2, for a day in every cache and for good. A name just made waits half a minute before anything asks for it: a router told it doesn't exist keeps saying so for 30 minutes (seen at home on 26 Dec). The laptop serves the same pages and the same socket under it, one port up (5175), with a certificate every browser trusts.
- **The app's address and QR for the tablet are the https one while it works** (the user, 26 Dec: "the mac app still shows http in consola a la tauleta"), with http beside it, «sense internet». The laptop takes it back within half a minute of the phone losing its data. A console opened at http still works, and offers «Mantén-la encesa» at the doors, in a Break and in Pausa (in a round, in ☰ → «Aquest dispositiu») only when the laptop has proved its https address and **this tablet has too**: some networks refuse names that say a private address, and only the tablet knows what it finds. It never moves by itself.
- **The risk is the name, not the encryption.** With the phone's data gone an open console goes on, but one that must connect again needs the name found again. So after 20 s without the laptop (a show starting again takes less) an https console offers the http address, and a reload that finds nothing shows a page with the same button, never the browser's error. The pairing, the device's name and its sounds go along both ways.
- **Each laptop has its own certificate and key.** It asks Let's Encrypt itself, the first time as soon as it's online (a playing show takes it up within seconds; it waited for the show to stop, and the first real try started the show at once), and again in the certificate's last third while no show runs. The key never leaves that Mac. The cloud (`/api/lan-dns`, the laptop's token only) does the two DNS changes and holds the one secret. Without that secret nothing here exists and everything is as before.
- **Safari gives a page the screen only during a tap,** so asking as it loads never worked on an iPad or an iPhone, the players' included. It is asked again on each tap now.
- **Compared:** *a CA of our own on the tablet and a `.local` name:* needs no internet, but every tablet must install and trust it by hand, and whoever has that key can pose as any site. *An invisible video over http:* no DNS and no certificate. Chrome keeps the screen on for a muted one that fills the page (measured), Safari only for one with sound (its code). *A public wildcard DNS (sslip.io, nip.io):* a certificate for someone else's domain isn't ours to ask for, and the night would hang on their servers.
- **An independent review** found that Spotify's panel was missing over https, that failed orders could use up the week's certificates, and that two laptops asking at once undid each other's proof; all fixed. The cloud reads a DNS record's name again before it deletes it: the zone has the association's mail.
- **Tried that night for real:** Cloudflare made the name and Let's Encrypt gave the certificate in 28 s; over an Android phone's hotspot the laptop's name is found.
- **Not measured:** an iPhone's hotspot (its DNS isn't published) and an iPad.
By: the user, 25 Dec ("i want to test everything now and release"; the DNS token made that night, with no expiry); the design is Claude's. Lives in: packages/protocol/lan-address.ts; apps/show/relay/secure.ts; apps/console/address.svelte.ts; apps/mac/supervisor/lan-https.ts; apps/cloud/src/lan-dns.ts; [deploy-plan.md](../apps/cloud/docs/deploy-plan.md), step 8; night-runbook.md, step 6.

### D685 · A hotfix on the day skips the queue, and always has a way back · 2026-12-25 · Active

The user, after a feature took two hours to reach them: "it took too much time from when i messaged you until it was deployed. if in the day of the event we have to make a hotfix, how should we do it? we should have somethign planed just in case".
- **Where the time goes** in the ordinary release: about 14 minutes of checks, a queue for GitHub's Mac (4 s to 42 min in December), 5 to 6 minutes of signing and Apple, 4 of live checks. A flaky test costs the 14 again.
- **On the day:** the laptop's app is built, signed and tried on the show laptop itself in about 30 s (3 to 6 min while a show plays, on the slow cores), and put under the show at a Break, which is back in about 6 s in the same Game. The website goes out in under a minute. Both keep what was there and go back with one command.
- **Tried for real the same night:** the website in 48 s; the user's own app in 3 s, after a build of 47 s. The first try failed because Apple's timestamp server didn't answer, so a hotfix no longer asks it: the app's needs no internet.
- **What it gives up:** the full tests, the review and the notarization. So first the runbook's table, then going back, and only then a fix; and one small change at a time.
- **No code freeze.** Proposed for Saturday evening; the user: "I dont want a code freeze". The spare laptop is best left on the version before a hotfix: it is the last way back.
By: the user, 25 Dec (the plan, and no freeze); the way is Claude's. Lives in: night-runbook.md › A hotfix on the day; tools/git/hotfix.ts.

### D686 · Before a Suspens lands there is a short breath, never a silence · 2026-12-26 · Active

The user, on the three-song Suspens: "the silence feels too long. i would remove it, make it shorter, or not make it absolute silence. because it feels "broken"". It was 1.1 to 1.4 s of nothing at all (−100 dB).
- **Now:** the records stop after the race, the last one rings away in an echo of half its beat, and the coming song's own drums, the ones that lead into its chorus in the record, bring it in. It lasts one or two beats: 0.3 to 1 s before anything of the coming song.
- **When its singer comes in before the chorus** (50 of the 135 songs) there is always that breath before the singer too, so on a slow song the chorus itself can take up to 1.5 s.
- **A song with no drums before its chorus** gets a bar of its groove instead, soft: at full level the beat that goes on took the surprise away.
- **How it was picked:** four ways and the old silence, heard blind by Astra. The old one felt "as if the sound had failed"; no gap at all had no surprise; the drums at full level were safe but plain. The final one against the old, on the night's own data and six songs of 83 to 158 a minute: better in all six (8.8 of 10 against 6.5; "broken" 0.7 against 6.7). It gives up a little shock (7.5 against 9.0).
- **The picture is the same:** the lights go down and nothing moves, for less time.
By: the user, 26 Dec (no dead silence); the way is Claude's. Amends: D683. Lives in: requirements/show-and-music.md › The presenters' controls; packages/ui/ANIMATIONS.md › `trio`; apps/show/engine/src/plan/trio.ts (`releaseTrio`), config.ts (`TRIO.breath…`); apps/show/tests/trio.test.ts, tests/node-audio/trio.test.ts.

### D687 · In a Suspens the three songs flow into each other · 2026-12-26 · Active

The user, after hearing D686's clips: "when the clips play, they are very sharp start and feels choppy, not smooth. and they should feel a bit more integrated into each other, not as clips placed next to each other"; and of the breath: "the silence thing is fixed, that sounded good", so that stays as it was.
- **Overlaps, not cuts:** each record comes in under the one before and takes over round the beat the window arrives on, with equal power: a beat each side of it in the long looks, a quarter of a beat in the last ones. The first comes in over the song that stops. It was a cut of 4 ms.
- **A calmer race:** 5 to 7 looks of two beats and then one, where it was 11 or 12 down to half a beat. Shorter than a beat they are syllables, and sound like buttons being pressed.
- **How it was picked:** ten ways, heard blind by Astra with the user's own words as the question. **Left out:** the records going on unheard so each comes back further on (voices start mid-sentence, and clash), only one bass at a time and songs in the same key (no difference heard), more echo (the voices blur when it's strong; no difference when it's soft).
- **It gives up a little:** the last seconds are less frantic.
By: the user, 26 Dec (smooth, and in one piece); the way is Claude's. Amends: D683. Lives in: requirements/show-and-music.md › The presenters' controls; packages/ui/ANIMATIONS.md › `trio`; apps/show/engine/src/plan/trio.ts (`Look.over`), config.ts (`TRIO.over`, `race`); audio/trio.ts (`playLook`); apps/show/tests/trio.test.ts.

### D688 · With no cards, a handwritten note points at the two buttons · 2026-12-26 · Active

The user, after a test with their family: "when the player app is empty, it shows a message to add cards … they tryed to click the "add a card" text that is a title, instead of the buttons below. i think using arrows (and matching text style), would help them undersntand that is the label and what is the button".
- **Why they tapped it:** «AFEGIR CARTRONS» had the buttons' own lettering (Londrina, capitals, the ink outline) and a button's words.
- **Now** it's the app's handwritten note, in gold, «Afegeix els teus cartrons», with one arrow to «Escanejar el QR» and one round its side to «Escriure el número». Only the buttons look like something to tap.
- **Everywhere it shows:** the welcome, Cartrons, the empty Historial, and a Break (a short arrow on each side of the words). On a small phone it's one line and one arrow, so the buttons stay where they were.
By: the user, 26 Dec (the arrows and the matching text); the words and the drawing are Claude's. Amends: D290 (its heading). Lives in: requirements/screens.md › Player app; packages/ui/ANIMATIONS.md › `tile-scribble`; apps/player/components/EmptyCards.svelte; packages/ui/components/ScribbleArrow.svelte.

### D689 · Hooks by what they do to the room, planned over the whole round · 2026-12-26 · Active

The user: "the hooks you made with astra are really good … what i want to change is the logic that decides whan to play each and what are the types. because i feel many hooks in reserves are cool and would be a pity they never plated, because the best and 2 alternates usually feel very similar and dont give variety … consider that we know the song order of the round and that may let us make a better algorythm". On a page with three questions, tried on four simulated nights: "lets do your recommendations for the hooks".
- **Before:** with every hook accepted, D643 would land on a reserve in 35 of 528 landings, and 56 % of the times a song came back the room would hear a moment it had already heard that night. 104 of the 255 alternates are a chorus.
- **Three types,** from how well the room knows a hook and how much energy it has: anthem (444), twist (287), breather (135). The slots stay in «Cançons», where the user places and swaps hooks.
- **The round is planned as a whole,** over its known Queue: something new for each song, unlike its neighbours, never two breathers in a row, and the energy climbing to the next win.
- **Near a win,** only the song that completes a card must land on its best hook. The others in the late and final Phases may use any anthem.
- **Measured** on whole nights of the engine: 144 landings on reserves and 31 % of returns on a moment heard before.
- **Memory:** a song's separated parts were decoded round every hook it has, 23 MB each. Now only round the one it lands on and its best, never in a landing's own second, and they go once it plays from its lanes.
- **Never too loud, never cut short:** a hook that starts bare is trimmed so that nothing in its first 20 s goes more than 3 dB over the target (one went 11 over, when the band came in), and a hook with under 20 s of the song left to hear isn't used, as the next song would come early. No best hook changes.
- **Quiet moments now and then:** heard on the show's own mixer, a landing on a breather is the ear's least liked, so it has a cost: about 11 a night, where the plan alone gave 24, with as many reserves and as few repeats. Ten intros that start more than 8 dB under a best hook are left out (`disableHooks`): nobody would hear the song begin.
- **Every hook has its own stems:** an alternate or a reserve from 14.5 s before it to 22 s after, in files of its own, so the laptops only download what is new (1.7 GB).
- **The bars stay as they were heard.** Accepting a best hook moves its song's bars onto it (D665); done for all at once, it left the other hooks of a third of those songs off the bar. They move in seven songs only, where most hooks agree on another beat.
- **The projector is no longer told a landing's hook:** the best hook of a song heard before can only mean that somebody is about to complete a card.
By: the user, 26 Dec (the three picks); the costs and how it's built are Claude's. Amends: D643 (the turns, and the best in all of the late and final Phases), D665 (every draft is accepted). Keeps: D174, D669. Lives in: requirements/songs-and-cards.md › Hooks; GLOSSARY.md; data/repertoires/2026/moments.json; tools/prep/steps/moments.py; apps/show/engine/src/plan/round-hooks.ts, config.ts (`HOOK_PLAN`); apps/show/tests/round-hooks.test.ts.

### D690 · The next song can be hidden behind a record, and the guide opens on «Horari» · 2026-12-26 · Active

The user: "i also want a switch on the console next song that collapses/expands it. in case the presenters dont want to know it. maybe when collapsed it can just be a button/switch on the right of the [Pace], and when expanded a small corner top-right switch on the next song panel. and it has a morph animation"; and "when guio de la nit opens i want it uses the schedule by default, and it remembers in the session storage the one that was open".
- **The next song:** a small switch in the panel's top-right corner folds it into a button at the end of the Pace's row, and back. The panel itself turns into the button, and a second press halfway turns it back. Each device keeps its own choice; shown by default.
- **The button is a record.** The user, on seeing a crossed-out eye there: "the icon butto when collapsed i want it to be like a music disk, or a fortue teller ball". The record, because the crystal ball is already Futur's, right under it, and two would read as the same thing. It rolls in as the panel folds and then stays still, so nothing on the console draws the eye from the show. Its label is orange, «Següent»'s colour, whatever the song.
- **Hidden means hidden:** the song isn't in the page at all, a landing doesn't fly in from the button, and the alert for a song that didn't load leaves its name out. Futur and Cerca, the technician's, still say it.
- **The guide:** opens on «Horari», then on the tab it was left on, reloads included; a new browser tab starts on «Horari». It used to open on the moment the night was in, and at the doors on the welcome.
By: the user, 26 Dec (the switch, its two places, the morph, a record or a crystal ball on the button; the guide's default and what it remembers). Claude's: the record of the two, an eye beside the panel's switch, how the morph goes, the button's place in a Line's Celebration, which has no Pace (the winners' title row), the unnamed alert, and that it stays after a reload. Amends: D656 (where the guide opens). Lives in: requirements/screens.md › Console; packages/ui/ANIMATIONS.md › `next-fold`; packages/ui/icons/StickerIcon.svelte (`record`); apps/console/components/NextSong.svelte, NightScript.svelte, logic/next-song.ts, logic/night-script.ts (`guideTab`); apps/show/tests/ui/console/next-song.test.ts, night-script.test.ts.

### D691 · La Palma gives three bags of sweets, in Quina 8 · 2026-12-26 · Active

The user: "Palma provides 3 bosses de dolços, they will hand them to us tomorrow". The prize is «3 bosses de dolços», with the sponsors' other prizes of Quina 8, just before the «Lot de Nadal». La Palma is now a prize donor, so it leaves that round's general thanks by itself: plan data, no app release.
By: the user, 26 Dec. Claude's: all three bags in Quina 8, the only hamper where the organizers' draft lists La Palma. Amends: D662 and D664 (La Palma pending). Lives in: data/editions/2026.plan.json; night-runbook.md › The definitive prize list.

### D692 · Croack gave money, and the organizers' draft is the final prize list · 2026-12-26 · Active

The user: "croak gave cash, no boucher, confirmed. they told me that [Borrador] Premis paneres is the final [...] so any doubts should be answered there". Croack's «Val de 100 €» leaves Quina 1, and Croack joins that round's financial thanks with VillasBegur. Begu.u's prize is «Botes i mocador», as the final list says. Everything else in it already matched the plan, except La Palma, blank there (D691). La Palma's bags may still be spread over several Quines.
The prizes are plan data. Croack's name in the phones' and the tablet's financial thanks is code, so it needs a release.
By: the user, 26 Dec. Claude's: reading «any doubts» as covering Begu.u's wording. Amends: D661 (Croack), D662 (Begu.u). Lives in: data/editions/2026.plan.json; packages/ui/edition-thanks.ts.
