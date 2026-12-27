# Show and music

What the show must do, as it stands now: the Shuffle and the drum, the music, Phase and Heat, the presenters' actions, the Interval, and the night's running order.

- Every rule here comes from [event.md](../event.md). Why a rule is the way it is, and what it replaced, is in [decision-log.md](../decision-log.md).
- "(pending U13)" points to [open-questions.md](../open-questions.md); the rule states the default in force meanwhile.
- "**Not built yet.**" marks a rule the handoffs list as still to do.
- Terms follow [GLOSSARY.md](../../GLOSSARY.md). What each screen shows is in [screens.md](screens.md), and every animation in [ANIMATIONS.md](../../packages/ui/ANIMATIONS.md).

## The Shuffle and the Queue

_From event.md › One round, Fairness and trust; [ADR 0001](../adr/0001-queue-decides-drum-reveals.md)._

- After a round's intro, the presenters press "Barreja". The **Shuffle** decides the round's **Queue**, the order its songs will play, once and in public.
- **Nobody can change the Queue afterwards**, not even an admin, and nobody picks songs by hand.
- On the projector every cover rises onto a wall, and the wall goes down a drain: all the covers turn one way and inwards, faster near the middle, and come out as the drum, each in its own place, with a whoosh and a clack (D675). The drum's order is public and has nothing to do with the Queue, so filming it reveals nothing.
- **«Barreja a cada quina»** (Ajustos › Joc i celebració, on by default): every round's Shuffle has its show on the projector. Off, only the night's first round has it: in the others «Barreja» decides the Queue the same, in public, the drum is simply there and the first song can start at once. It can change mid-night and counts from the next Shuffle.
- The Shuffle applies the public no-tie rule ([game-rules.md › Ties](game-rules.md#ties-late-claims-and-going-back)), and in the Desgraciat the last-two rule.
- **No fairness code is shown.** Trust comes from an animation people find familiar. The seeds are kept privately, for debugging.
- At each Shuffle the organizers note the round's resume code ([operations.md › Plan B](operations.md#plan-b-and-resume-codes)).

## The drum and the Landing

_From event.md › One round, Fairness and trust; [ADR 0001](../adr/0001-queue-decides-drum-reveals.md), [ADR 0002](../adr/0002-audio-and-drum-may-run-on-different-devices.md)._

- **The drum** is a big reel of album covers, edge to edge across the projector. It holds only the songs still pending: a song leaves it when it lands, and Back puts it back.
- When the next song is requested, the drum **Spins** while the current song keeps playing and the Transition builds. A Spin takes about half the Pace, between 3 and 11 s.
  - **It starts from the covers on screen (D392):** the song that just landed leaves the drum's order at the press, but the picture keeps the old order until that place has turned out of view, on the projector and the phones alike.
  - **Some Spins fake out (D392):** the drum comes to rest on the card beside the song 1.2 s before the landing, lingers, then moves onto the song, at rest on it exactly at the landing time. Decided by the engine as the Spin starts, by the round's Phase: 10 % early, 20 % mid, 35 % late, 50 % final, each Spin on its own, so two in a row can happen (D418; pending U274). It is drawn from the Spin's private plan seed, and the Spin carries only the outcome, so every screen does the same and none can tell the Phase. Never with 5 or fewer cards, in a calm Spin or in a Suspense.
- **The Landing** is the instant the drum stops on a song and its Hook hits, both at once. The song counts from then.
- The drum isn't a random draw. It's staged to stop on the next song in the Queue, which lets the mixer prepare a real transition.
- The drum and the audio share one clock. Landing times are always exchanged as shared timestamps, so the audio can also run on another device.
- The presenters say each song's name right on its landing. The console shows them the next song privately; the countdown to its landing is in «Ara sona»'s ring (D390).

## Teases, Signatures and Decoys

_From event.md › Fairness and trust (Only landings count); the decisions doc › Changes._

- **A Tease** is any part of the incoming song heard before its landing. It never counts, must never feel as if it counted, and always resolves clearly.
- **A Signature** is a short instrumental piece of the incoming song, such as its intro riff, the build into its chorus or a chorus motif, teased just before it lands.
  - Signatures are picked automatically. The user can veto any, or pick more by hand, on the audition page.
  - A vocal line is never replayed after the landing.
  - They play in about 5% of transitions (pending U13). Default: keep that, and pick more by hand while reviewing this year's songs.
- **A Decoy** is a tease of a pending song that isn't the next one. Decoys play only during a Suspense.

## Transitions

_From event.md › Atmosphere and style, One round; the mixer decisions › Changes after the first listen, Transitions._

- **Every transition is a produced DJ move from the very first song.** Never a plain volume fade, never robotic or repetitive.
- **Real DJ layering:**
  - overlapping layers, stems (drums, vocals, bass) and mashups;
  - tempos matched with pitch-preserving stretch up to about ±8%; beyond that, half or double time, stems-only overlaps or effect-led cuts;
  - key checks whenever melodies overlap;
  - outside sounds: risers, impacts, drum loops.
- Since the Queue is known, everything is prepared offline.
- **On the phrase:** the playing song leaves at the end of a 4- or 8-bar phrase, and the next song lands on its downbeat. A presenter's "Següent" starts the Spin at once, and the landing waits up to about 11 s for a phrase boundary. Over 90% of landings must fall on a phrase.
- **Intensity follows the Phase.** Early transitions are light, quick and well made. They grow bigger and more suspenseful as a win gets closer, and drop back after a Line.
- **The orchestra hit is rare.** Impacts are rare early and absent from many landings. The big orchestra hit comes only late or in the final Phase, with a cooldown.
- **Vocals:**
  - a song whose vocals come in suddenly gets a quick, clean move straight into the voice;
  - when both songs have vocals, they can trade lines: the outgoing song's line, answered by the incoming one's on the downbeat.
- Variety is measured over whole simulated nights, so the same move doesn't keep coming back.
- The user hasn't heard the latest sound yet (pending U13).

## Phase, Heat and the Final Lap
- **Without cards in play** for the round (none entered, or only another card type's), there's no guess: the Phase stays early and the Heat is null until the cards are entered; the presenters' override still applies (D335).

_From event.md › One round, Atmosphere and style, Fairness and trust; the mixer decisions › Phase and Heat._

- **Phase** (early, mid, late, final) is how likely a win is within the next few songs. It decides how big the transitions are.
  - It comes from the cards in play and the known Queue, blurred on purpose. Its thresholds scale with the number of cards in play.
  - Late starts a random 3–8 songs before the expected win, and sometimes as a false alarm. Final covers about the last 1–3 songs.
  - It climbs towards the Line, resets once a Line is confirmed, and climbs again towards the Bingo. In the Desgraciat it climbs as fewer cards stand.
  - The presenters can override it.
- **Heat** is how hot the round looks on the projector.
  - It follows the Phase on its own smoothed clock, with some randomness.
  - It never jumps at a landing; it cools with a confirmed Line (sent at once, under the Celebration); the round comes back from a Check or a Celebration at its current Heat; each round starts from the calm glow; the projector and the phones show the same value and colour at the same moments; and it never reveals how many songs are left (D592).
- **The "Final Lap!" fanfare** plays when the Phase first reaches late, once per climb, but never before the climb's 7th song (`ENGINE.finalLapMinSongs`, 6 songs landed since the round's start, the Line's confirmation or the Desgraciat's start; the user, 4 Dec 2026: "too early. set a minimum"; the number to confirm with the user, D514). A console switch («Última volta», D237's automatic sounds) turns the automatic fanfare off (R2-Q18). The pad plays it by hand at any time.

## The presenters' actions

_From event.md › The presenters; the decisions doc › Changes (Wii remote mapping, R2-Q38)._

The presenters can do any of these at any time, from the console or the Wii remote. Every automatic behaviour can be overridden live (R1-Q27); when the presenters do nothing, the show keeps going by itself.

| On the console | What it does | Wii remote |
|---|---|---|
| "Següent" | The next song now. Ignored while a transition is running, so a double press does nothing. It ends Parlem and Aguanta (D142, D408). While the tablet has the claim pad or the finalists' pad open it is greyed and refused on every console (D469; built 4 Dec) | A |
| "Parlem" | **Hold:** nothing lands by itself, even with the auto-advance on, and the music ducks under the presenters' voices: for something important, not every remark (D142). The ducked song keeps playing, a Repeat if it reaches its end, as in Aguanta (D456; built 4 Dec): a Hold never switches to Hold music and never starts Pausa by itself (D318). "Següent" ends it. In the Break, at the doors and on the end screen it only ducks the music by 14 dB, and a tap again brings it back (D399; the doors and the end D459, built 4 Dec): the set plays on from track to track under it, with no Repeat (D561). Aguanta does nothing in the Break. With its chime switch on (by default outside a round) it is «Anunci»: turning Parlem on rings the chime (D567, below) | − or + (tap) |
| "Pausa" (hold "Parlem") | **Pause:** available at any time. No song lands, the Pausa music plays, and the projector and phones show "Tornem de seguida". The playback in progress is saved; when Pausa ends it resumes, with Parlem still on (D128). While it's on, A turns it off, and the tablet's "Següent" plays the transition into the next song. During a Check, this hold sends the Check to review instead. A claim during a round's Pausa ends it: the Check comes on, and what was playing comes back ducked under it (after a restart, the last landed song from its hook, with no alert); a number that isn't a printed card leaves the Pausa on. The Desgraciat's finalists can be entered during Pausa too, and the Pausa stays until the presenters end it (D614) | − or + (hold) |
| "Aguanta" | **Stay:** no song lands by itself, and the current song keeps playing at full volume, for dancing and crowd moments: a Repeat, to its real end and then again from its start over the trimmed seam (D456; built 4 Dec). Only the auto-advance stops: "Següent" on the console still plays the next song and ends Aguanta (D408; another console's too, while the remote holds B: D476). The default action (the remote's A alone, the laptop's → and PageDown, the Mac's ⏭) still waits, so B held with A stays the Suspens | B (hold) |
| "Suspens" (hold "Aguanta") | **Suspense, a Trio (D683):** the song stops on its next beat and three songs could be the next one: the drum opens into their covers and the gold window jumps from one to another, each heard as it is lit, over one beat; their records overlap and flow into each other, never cut (D687). Letting go starts a last race, then a short breath (up to 1 s) with only the coming song's drums and the last record ringing away, never a silence (D686), and the real next song lands. When three songs can't play it is the build (D457): the current song keeps playing under it, with no phrase loop, the drum hovers over about 3 pending songs while their Decoys tease, and letting go lands the next song on the phrase. Either releases by itself after about 30 s, and never starts by itself. "Següent" is disabled while it's on (D133) | B held plus A held (A first works too: B while A is still held turns the starting transition into a Suspens, D176), or (if the shake gesture is on) 3 strong shakes; 3 vibrations, and letting go of A before the third cancels it back to Aguanta; after it, letting go of B lands it (D144, D147). The shake is on by default, and the window is about 1.5 s (D148). With manual advance, holding B starts it at once: 3 vibrations, and letting go before the third cancels it, after it lands it (D145) |
| "Enrere" (long press) | **Back:** during a Check, a single press steps back one revealed song, down to none, and never closes the Check. The projector removes that mark, the previous song plays again from its hook (D314), and that Check's automatic reveal turns off. Only while revealing: not in a review or after the cue (D127, D134). Otherwise it undoes the last landing. That song stops counting, phones unmark it, and it becomes the next song again; the Queue is untouched. The drum turns back one card and the show goes into Hold. It can be pressed several times, and during a Spin it cancels the Spin. At a round's intro that came out of a Break, before its Shuffle, it goes back to that Break as it was: its start, its end and its music (D412). At the night's first intro it goes back a step: from round 1's prizes to the Welcome, and from the Welcome to the doors | 1 or 2 (hold 1.5 s) |
| "Comprovar cartró" | A Claim: a number pad for the card, then the Check. While the pad is open no song lands: the console holds the round in Aguanta (D391). Also in a round's Pausa, which the claim ends (D614) | HOME opens or dismisses the number pad in play. A submits a ready claim. |
| "Efectes" | Sound effects and fanfares, such as a horn, shown as icons. One of the D-pad's is the drum roll (D203): it plays while held, on the beat, louder when the remote is shaken, and lands if held long enough | D-pad (4 effects; the other three pending U178) |
| "Ritme" | The Pace: presets and −/+, with «Auto» as one more option; no lock (D471; built 4 Dec). Shown only on the round's screen (play and its Shuffle), never at the doors, in the Break or at an Intro (the user, 4 Dec 2026; D519); a Pace picked stays (D471), and the console's + / − keys step it in any scene | none |
| Auto-advance («Avança sol») | On, or off ("Avanç manual", D143; renamed «Avança sol» by D471) | Console switch only |

- **Two levels per button:** "Parlem" → "Pausa", and "Aguanta" → "Suspens". The console shows each pair visually. A button held on another console is locked there, on the touch screen and on the remote (D234).
- **Every Hold mode shows that it's on** (D133): the pressed button, with how long it has been on beside its icon while on in play («0:14», D409, D577), and the ring's badge. A tap on the active Parlem or Aguanta ends it; there's no «En espera» panel and no «Reprèn» (D409).
- **Pausa (D128, D135):** "Tornem de seguida" only during a round, a Check or a Celebration; it resumes exactly where it was, fading in; during a review the −/+ hold is Pausa and A does nothing.
- **The Suspense release:** a Trio lands about 5 to 9 s after letting go (the look being heard, the race and the breath). The build lands on the outgoing song's phrase boundary, up to about 9 s after (pending U13). Default: the phrase.
- **The moment to keep:** the presenters control the exact moment a song changes, to get the crowd chanting before it. Suspense is the first tool for that.
- **Safe by design:**
  - "Parlem" and "Aguanta" cancel a transition under way, so an accidental "Següent" is easily undone;
  - risky buttons, like "Enrere", need a long press with a filling ring; a short tap only shows "Mantén premut per confirmar";
  - Wii A always means "go ahead with the console's default action", for example approving or rejecting a Check by its result.
- **Panic** silences everything at once, and the Game is kept.

## Auto-advance, Pace and Drift

_From event.md › One round, Timing; the mixer decisions › Pace, auto-advance and schedule._

- **By default the songs advance by themselves** at a **Pace**, the target time from one landing to the next:
  - about 18 s for a song's first play of the night, whatever the round, always from its best hook (D174, D643, D672);
  - about 14 s for every later play of it.
- Each gap snaps to the playing song's phrases, so the Pace holds on average, not for every song.
- The presenters can take over at any time: pick a Pace by hand (it then stays as picked for its round, and «Auto» comes back by itself at that round's Break, D681; picked in a Break or an intro, it's the next round's), pick «Auto» (the show picks the Pace and may change it), or switch auto-advance off. The picker draws the selected Pace differently when Auto picked it. A Pace picked in a Break or at the doors is the one the next round starts with; «Bloquejar» is gone (D471; built 4 Dec).
- **Drift:** the console shows when the round and the Game should end, and how far ahead or behind they are. To recover Drift, the system nudges the Pace, down to 70% of a song's slot (D672) or up to 120%, only in the early and mid Phases. Only under «Auto»: a Pace picked by hand stops it (D471). It never catches up during a round's tense final moments.
  - **Over the whole night (D638; built, Mac app 0.1.35):** the forecast learns tonight's times, recent rounds weighing most, and Auto steers towards the plan's «Final previst» across all the rounds left: the Pace as above, in normal rounds only, and the normal Breaks' countdowns (1–5 minutes instead of the planned 2); a throw's Descans keeps its 10 minutes, except in the second gear. Pausa time counts as lost and is won back over the night. The console's part goes to mockups first.
  - **A second gear (D681),** only once the songs are at 70% and the Breaks at a minute and the night would still end late: the normal rounds' late and final songs lose their extra length (17.5 s → 14 s; one that probably completes a card keeps its 21 s), and the Descans gets shorter, down to 6 minutes.
  - **Never in the Desgraciat or the Especial (D639):** Auto changes nothing there, and the Especial has its own longer Auto Pace (17 s, 2025's; the user confirmed it on 19 Dec).
  - **How it learns and steers (built):** from the journal (so a restart keeps it): the songs' gaps against the slots aimed at, the Line's stop, the Check, the Celebration, the intros, the Breaks against their countdowns and long stops, the latest round weighing most; each one-off is capped (a Break's overrun ±3 min, a round's stops 1 min, each round time 2× its allowance), so one long Break or Check moves the rest a little. The welcome has its own 5-minute allowance (2025: 5.3 min). Auto spreads the gap over everything left, at most 3% a song, ignoring gaps under 2 minutes; its Pace and a steered Break's countdown are exact values, not stops (D646). The phones' timetable is worked out without the Queue, so it never hints at the Quina. Every landing, scene change and Break, and once a minute, the forecast goes to the activity log (D641).
  - **The Pace's stops (D645; built (b1a80689, 544820ec, 54d42b53), live: cloud 46a59c32, Mac app 0.1.36):** 11 · 14 · 17 · 21 · 30 s, with sub-steps 15 · 19 · 25 s; a Pace picked by hand on the console settles on one of them, and the laptop's + and − step to the next. The engine reports what Auto would do while a Pace is picked by hand (`night.wouldSteer`) and a Break's countdown while it's still Auto's (`interval.steered`). The console's Pace slider ticks when a presenter's tap, drag, ‹ › or arrow lands on a stop, never when Auto moves it (an exception to D139).
- **The final Phase:** auto-advance stays as the presenters set it (D387). If it's on, a landing that probably completes a card gets a slot about 50% longer, so the players have time to notice and shout (R1-Q34). Late, fancy transitions may stretch a song's slot by up to about 50% too.
- **In the Desgraciat,** auto-advance stops when one card stands.
- **The Schedule** is the planned timetable: the start time, each round's and each Interval's length.
  - **This year (D672):** from 18:00 to 22:00, with 2-minute Breaks and the 10-minute Descans, so the twelve rounds share 210 minutes.
  - **Each round has its own planned length,** by what it holds: Quina 1's welcome and new songs make it the longest, Quina 6 starts the second pool, the Desgraciat is the shortest. The plan keeps their average (`roundMinutes`, 17.5), which Admin works out from the end, and one shared function gives every planned time (`plannedTimes`, @quina/protocol), checked against the engine's own forecast.
  - The estimates include the Intervals and the Checks (2025: a Line Check took 1–2 minutes, a Bingo Check plus the round's end 1.5–3.5 minutes).
  - It also includes the throw breaks, and follows each remaining round's kind (a Desgraciat round is about 24 songs, with no Line).
  - At the doors and in a Break the coming round's estimate (the console's flag and moon, the phones' «Fi») counts its first plays (D174) as a round in play's does: "The time predictions have to be accurate" (D475; built 4 Dec).

## Hold music and the Check's sound

_From event.md › Claims and checks, Atmosphere and style; the decisions doc › Rules (Check, Celebration)._

- **The music never stops,** unless the silence is intended: during claims, pauses and Intervals too.
- **No Hold music (D366, D367; built 6b0e62d5):** the synthesized chiptune is gone. Pausa plays the pause playlist; the break, the doors and the end play the break playlist; the fail songs play only after a failed Check (and when Back restores them). The safety net puts music back after a silence nobody asked for (in a round the last landed song from its hook, ducked under Parlem; before a landing the intro; elsewhere the scene's break set; never Pausa), with the consoles' alert and a switch in their menu.
- **The Check's sound:**
  - the card's songs play in the card's order, each when a presenter reveals it (D107), from its hook on and into the rest of the song until the next reveal, a step back or the Check's end, a Repeat if it reaches its end, as in Aguanta (D314, D456; built 4 Dec). A Pausa saves it and brings it back;
  - each correct reveal gets one of two short success sounds with its hook. One correct song builds suspense first. Prefer the least played song outside the last five landings. An early press still sounds the success once.
  - the suspense (D673), the same before a ✓ and a ✗: the song before sinks under a heart that beats in its time, a chord and a drum roll grow, and a short breath comes before the answer. It lasts 1.4 to 5 s, longer the more songs the card has right and for a full card, never by what the answer is. A press ends it at once;
  - a song that has landed gets ✓; one that hasn't plays from its hook at the same level, turns "broken" or sad after about 2 s and plays on like that (a Repeat if it ends) until the presenters' cue (the Failure fanfare with the fail music), and gets ✗ (D319);
  - the Desgraciat has no public Check: its finale on stage replaces it (D166), and it has no shared win (D180). A claim checked in that round (D279's fallback) is on the console only, the projector staying on the round (D383), and it keeps its sounds: the reveal snippets, the fanfare if it passes (D384);
  - Parlem in a Check is the Check's own (D368; built d5346c43): it ducks the revealed song and the ✗ song and never lands. Opening a Line or Bingo claim starts Parlem silently. Its Auto switch in the check and in the menu returns to Parlem 2.5 seconds after each correct hook except the last. The setting persists across rounds. «Destapa», «Seguides» and the cue end it; Parlem stops «Seguides»; Pausa's end turns it on, as in a round (D373). «Destapa» held on one console shows locked on the others (D234);
  - after a restart mid-Check, ending the automatic Pausa brings the last landed song back ducked, with no alert (D371).
- **A failed Check:** the Failure fanfare on the presenters' cue, or at the end of an automatic reveal (D109, D117), then a fail song until the presenters press «Següent» (D409: «Reprèn» is gone). Each failed Check picks one of the fail songs at random, never the one heard last, and it comes in as the fanfare ends; a Pausa in the ✗ moment keeps Pausa's music, and with «Fanfàrria de fallada» off the pick comes in on the cue (D432). A fail song with its own fanfare plays no Failure fanfare: it comes in on the cue at its level (D433); Grand Prix - Low Place is one (D474; built 4 Dec). Grand Prix - Low Place plays its game loop; Directed by Robert B. Weide Repeats whole (D458); the Windows song is no longer a fail song (the user, 5 Dec 2026; D564). The fail songs play as loud as the songs: each one's first half-minute, as it plays, at the songs' loudness (the user, 5 Dec 2026; they played 12 dB under), also under a failed Check's Parlem (D563).
- **A Check under review:** no fanfare or effect; whatever was playing keeps playing, still far down, as during the Check (D191). Pausa only if a presenter turns it on (D118). After a discard, the music from before the Check comes back in Parlem, with the auto-advance suspended until "Següent" (D122; how, pending U84).
- More victory tracks would repeat less (pending U20); today there is 1.

## The Celebration's music

_From event.md › Claims and checks; the mixer decisions › Claims, Check and Celebration._

- A confirmed win gets an impact and the Clear fanfare, on the presenters' cue («Celebrem!») itself (D394): the last card's plaque shows, then the Celebration and its music. A victory track with its own fanfare replaces both: it starts on «Celebrem!» and the Celebration keeps it (D433; the Mario Kart victory track is one). With «Fanfàrria de victòria» off nothing takes their place.
- **Its own fanfare (D433):** a fail song or victory track that starts with its own fanfare gets a file beside it in data/media, its name plus `.json`, holding `{"fanfare": false}`; the hold prep copies it in, and the media push carries it.
- **Never twice (D444):** only a Celebration's opening plays its victory track from the top. A victory track that comes back (after a cancelled Spin, Suspense or Back, or a show restarted in a Celebration or in a late Claim's Check over one) and one chosen with «Victòria» in a Celebration that has opened start past their intro, so a track's own fanfare never sounds a second time. A restored Line's Celebration comes back on its Winning song (the choice isn't journaled; kept, D476).
- The music is a suggested default the presenters can change without being blocked:
  - after a Line, the Winning song, playing on from where it is, a Repeat if it reaches its end, with no chorus loop (D456; built 4 Dec); then the round plays on;
  - «Victòria» (Grand Prix - 1st Place) plays its game loop (D458);
  - after a Bingo or the Desgraciat's win, a victory track flowing into the Interval.

## Music for each moment

_From event.md › The night, step by step; D129._

- **The doors, the breaks and the end** share the pop playlist 0fvoRGCC8zXqDyj5uLhJVg and a single shuffle. Each has its own volume control (D649).
- **Pausa** plays the lofi and silly-core playlist 0XTlZPUpt7xPoPxk4AUU3O, low, as if in Parlem.
- **Each intro has its own music,** played low, as its game loop (D458): the Welcome's, and each round's by its place in the plan, named in `data/repertoires/2026/intro-music.json`. A round with none named plays an intro track that no intro names, never the one heard last. A named track missing on the laptop shows as a warning in its checks, and that round picks as one with none. An intro gone back to plays the same track again. The songs aren't final: for now "5-12. Parasail Minigame" (Zelda: Breath of the Wild) for the Welcome and "Coconut Mall" (Mario Kart Wii) for round 1.
- **From the Welcome to round 1's prizes** the music hands over on the playing track's next downbeat, within about 2 s of the press: its last beat echoes away under the new track, which starts at its first sound. No silence, and never two tracks at full level.
- **One order per set for the night (7 Dec 2026, D593):** the Descans set plays one shuffled order across the doors, every Break and closing. Pausa has its own order. In automatic playback, no track plays again until every other has, a new pass never opens with the track that just ended, and the place is journaled (`music.track`), so a restarted or replacement laptop goes on from it. A track counts once it has come in, so one cut short by a Break's end counts as played.
- **Each throw** has an energetic song chosen for it. This year: "Flying Free" by Pont Aeri and Marian Dacal (last year's id 24), from a hook of its own a bit before the drop. "Llançament" starts it rising over 4 s while the scene's music fades out over the same time (D407; kept, D476); a tap stops it, and the next tap resumes where it was; a long press restarts it from the hook; the break music fades back after (D138). Each throw song plays at the trim of the hook it starts from, as a song does (D563).
- **After the close,** the end music plays until the tech disconnects the laptop for a Spotify Jam (D137).
- **The corn-seed storm (D151):** if the crowd starts throwing corn seeds at the end, the tech turns on a song by hand, from a hook of its own right at the drop: "Flying Free" for now (D153). The button shows on the tablet during the last round, inside its Check and its Celebration (D155, D642), and on the end screen. A storm started in the last round's Celebration carries on into the end screen when «Acabar la nit» ends the night; the end music starts when it ends or is stopped (D644; Mac app 0.1.34). The storm rises over 3 s (D407). The throws and the storm play louder than the songs (D154; how, pending U133).
- U99 remains open for the intro music's span.
- **«Anunci» (5 Dec 2026; supersedes D198, D202, D204):** no recorded voice-over at any moment: the presenters announce the time to the start, introduce themselves, call people back from the Descans and say goodbye themselves (the user, 5 Dec 2026: "we wont use the voice off recordings, and our presenters will do it themselves"; D560). «Anunci» is Parlem with the chime, for an important message: with Parlem's chime switch on (by default at the doors, in the Break and at the end; off in a round) a tap that turns Parlem on rings the chime (the user's ElevenLabs recording, 6.0 s, never trimmed; on its slider «Campaneta», `chime`) over the music Parlem ducks (D567). A tap while it rings lets Parlem go and fades the chime out over 0.5 s (D587). The chime plays 12 dB over its file, its strikes held under the ceiling (D588). In Pausa the chime alone; letting Parlem go, Pausa and its end never ring it.
  - **Each round's start:** «Introducció» starts the round's intro music with nothing over it, and so does «Començar la nit» the Welcome's. No fanfare for now: the intro song's own start does that job (the user, 4 Dec 2026: "if i find some, i may add it"; D510).
  - **The drum roll** on the remote's D-pad stays (D203).

## Volumes

_D130._

- On the tablet's settings, saved in the cloud and the edition file (D139). A master volume, plus one each for songs, songs in Parlem, the DJ moves' effects, the presenters' effects, the drum's ticks, the Check's sounds, Hold music, the win, the fail, the final-lap stinger, intros, breaks, Pausa, throws, the doors and the end, and the chime («Campaneta», `chime`, which replaced «Veus», D560). Every slider runs from 0% to about 150%, with its default at 100%, today's tuned level. The engine plays the whole show lower inside, so going above 100% stays clean, and the sound system is turned up to match at the sound check (D157). The throws and the corn-seed storm sound noticeably louder, set by ear: they start at 140% (about +5.85 dB) with a −6 dB trim, both tunable (D158).

## The Interval and the throw breaks

_From event.md › One round, The night, step by step._

- **The Interval** is the time between rounds: relaxed music while the organizers note the winners and reset.
  - Its music is a local playlist, played by the same engine with simple transitions and no drum, so a round flows into it with no silence. Its music is the «break» playlist 0fvoRGCC8zXqDyj5uLhJVg (D129, D366: 50 tracks, all prepared), which also plays at the doors and the end. Pausa plays the «pause» playlist 0XTlZPUpt7xPoPxk4AUU3O, and only in Pausa (D366): 37 of its 39 tracks; #15 and #22 have no YouTube Music match and are left out (D106; rechecked 29 Nov).
  - The next round starts only when the presenters press «Introducció» (its intro, D411); until its Shuffle, Enrere goes back to the Break (D412). The Interval's countdown is only a guide.
  - **The presenters can move the Break's end** from the console, by minutes or to a clock time: every countdown (the projector's, the phones', the consoles') follows it at once, and the next Break starts on the plan's own length (D398).
- **The throw breaks ("parón"):** between some rounds, a break of about 5 minutes.
  - Organizers throw things to the crowd, such as fuets, sweets or chocolates, so people get up off their chairs and the night doesn't drag.
  - The presenters put on a bit of a show or go round the tables talking to people.
  - A throw break is a longer Interval.
  - The Schedule plans them, and the Interval's countdown before a break adds its minutes. Admin's editor for them: **Not built yet.**

## The night's running order

_From event.md › The night, step by step, Prizes and sponsors; 2025's running-order notes._

A template. Each edition sets its own rounds and times, and the order can change during the night. The Schedule models the rounds, Intervals and throw breaks. The cheat sheet carries the presenters' checklist for each step below.

1. **Doors and card sales** (from 17:00). Music plays and the bar opens. The projector shows the night's rounds, the card types, the scan-your-card QR and the sponsors.
2. **The Welcome** («Començar la nit», 18:00): the first step of round 1's intro. The projector shows the night's name, and round 1's prizes stay locked. The presenters introduce themselves and explain the game, since there are no written instructions anywhere:
   - how many rounds there are;
   - the Desgraciat, and how it's played;
   - which round is the Especial, and that it needs a special card;
   - the throws, and roughly when they come;
   - how winners are noted (by their card's number, D388) and how they collect their prizes (by showing the card);
   - a reminder about the bar and what it offers.

   Then «Premis de la Quina 1» goes on to round 1's prizes. The planned times count the whole intro from the Welcome.
3. **Each round:**
   - the intro: the presenters present the round and read out every prize and its sponsor, money donors included;
   - the Shuffle, then the songs, with the presenters keeping the prizes alive;
   - Claims, Checks and the Celebration.
4. **The Break,** between each two rounds: it belongs to the Game, not to either round, and no round is in play (D426). It follows the round before, whose winners are noted, and leads to the next round's intro.
5. **The throw breaks,** between some rounds through the middle of the night (2025's plans had two or three).
6. **The Quina Especial,** usually last. Members sell special cards between the tables before it.
7. **The close** (the rounds end at about 22:00):
   - the presenters explain how to collect prizes;
   - a short closing speech;
   - the sponsors are thanked;
   - no DJ set this year: the end music plays while everyone takes down, then a phone's Spotify Jam (D137).
