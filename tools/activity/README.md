# The activity log

What happened on the night, and who or what did it, kept for the analysis afterwards: how the app was used, to
decide next year's. The organizers asked for it on 7 Dec 2026 ("I want many info to later analyze and understand how
we used the app"), for example whether each song landed from a presenter's tap or by itself. Extra fields are
welcome; only bloat is a problem.

## Why it isn't the journal

The journal (`packages/protocol/journal.ts`) is the Game's source of truth: the show replays it to resume, and the
cloud refuses any entry it doesn't know (a new kind there stops the laptop's uploads for the night). So the activity
log is a separate, append-only record that is **never replayed** and **never read by the show**: a lost row costs
only a little analysis. Event-sourcing practice says the same (domain events rebuild state; observations go
elsewhere). Rows point at the journal with `journalSeq`, and at the command that caused them with `reqId`.

## Shape

`packages/protocol/activity.ts`. One JSON object per line (NDJSON):

| Field | |
|---|---|
| `v` | 1 |
| `src` | `engine` (the show engine's process), `relay`, `mac` (the Mac app's supervisor), `link` (the laptop's cloud link), `cloud` |
| `sessionId`, `seq` | per process start; `seq` 1, 2, 3… with no gaps. (src, sessionId, seq) is the row's id |
| `atMs` | the writer's wall clock (epoch ms) |
| `monoMs` | the writer's monotonic clock since its start: take durations from this, never from `atMs` |
| `kind` | `object.action` |
| `gameId`, `journalSeq` | when the writer knows them |
| `ctx` | engine rows: scene, status, round, roundKind, songsCounted, pace, autoAdvance, held, paused |

Readers accept unknown kinds and fields. A field is never renamed; a new meaning gets a new kind.

**How a command was given** rides in its reqId: `newReqId(prefix, via)` appends `-tap`, `-key`, `-wii`,
`-mediaKey` or `-app`, and `reqIdVia(reqId)` reads it back. No command check changes, so engines and clouds of any
age take it.

**Privacy:** anonymous only. Never winners' names or notes (`activityCommandFields` keeps them out), emails, IP
addresses, user agents, phone ids, the coming songs (`getUpcoming`'s answer), or anything that ties a card to a
person. Phones are counted, never followed: a printed QR's row says which QR, never which phone.

## Where rows are written

On the laptop, `apps/show/night/activity-log.ts` writes `<home>/activity/<src>-<start>-<sessionId>.ndjson`: the
laptop's copy is the archive. The link uploads every file there to the cloud (`apps/cloud/laptop/activity-upload.ts`:
`link.activity`, batches of 200, acked by `(src, sessionId, seq)`; an older cloud refuses the unknown message without
a seq, which the link only logs). It tails the files (a torn last line waits until it's whole), sends a batch only
while no journal upload waits and at most every 15 s, and keeps what the cloud acked in
`<home>/data/link/activity-acks.json`, so a restart doesn't send everything again. Its home is `--home`, by default the
data root (`QUINA_ROOT`, the Mac app's home). The cloud keeps them in its `activity` table (the write breaker's own
`activity` kind: skipped while tripped, at most 1,000 rows a minute, never counted towards a trip, and none once the
day's usage reaches its warning share; the cloud then answers `later` and the link sends them again) and writes rows of
its own. `GET /api/activity` gives them back as NDJSON, in key order (src, sessionId, seq), a page at a time:
`?since=<atMs>&game=<gameId>&src=<src>&limit=<≤5000>`, and `&cursor=` the page before's `x-activity-next` header (none on
the last page). People and the laptop's service token may read it.

## What is recorded

### Engine (`src: 'engine'`)

| Kind | When | Fields |
|---|---|---|
| `engine.started` | the process starts | version, repertoire, sink, deviceLatencyMs, fresh, continued (`--continue`: «Continua la partida» with a Game in the cloud) (a resumed Game's id: `engine.resumed`) |
| `engine.resumed` | a resumed Game's journal is replayed (its replay writes no other row) | gameId, resumedSeq, from (local/cloud), round, position |
| `song.undone` | Back undoes a landing | songId, position, reqId, via |
| `command.handled` | every command, applied or refused | cmd, reqId, from, client (the label before the first dash), via, fields (activityCommandFields), outcome `applied`/`refused`/`noop`, reason, handleMs, journalSeqs it wrote |
| `song.landed` | each landing | round, position, songId, trigger `command`/`auto` (autoReason `timer`/`runOut`)/`suspenseAuto` (a Suspense let go after its 30 s), delayed (the press waited for its song to decode), reqId, via, msSincePrevLanding, autoDueInMs (when auto-advance would have fired; negative if overdue), pace |
| `transition.planned` | each transition chosen | id, recipe, name, timing (mid/late/final), landing style, blend bars and BPM, durationS, landsInS, trigger |
| `transition.cancelled` | Back, Panic, a cancelled spin | id, why, reqId |
| `state.changed` | scene, status, held (Aguanta/Parlem), paused (Pausa), Suspense, phase override, auto-advance and «Auto»'s Pace (paceAuto false: a Pace picked by hand) changes | from, to, msInPrevious |
| `sound.played` | pads, sfx, fanfares, voices, throws, break music, sound tests | name, by (command/auto), reqId |
| `health.changed` | the engine's health changes (context state, memory paged out, underruns, stalls) | the health fields |
| `health.sampled` | every 60 s | the health fields, resident and decoded MB |
| `schedule.sampled` | the night's forecast (the user, 18 Dec 2026: "save snapshots of our predictions"): at each landing, each scene change and each Break's start (`reason`: landing, scene, break), else every 60 s (`timer`) | the round's and the night's ends and Drifts (roundEndMs, gameEndMs, roundDriftSec, gameDriftSec), `night` (ScheduleInfo.night: the target, the steered end, the steer, the phones' timetable), `learned` (NightLearned), pace, paceAuto, nudge, steer, phase, round, roundKind, position, scene |
| `schedule.steered` | «Auto»'s steer moves its Pace factor by 0.02 or more, or chooses a Break's countdown | what (pace, break), paceFactor (null: Auto doesn't steer, a Pace by hand), from, steer, breakAfterRound, breakSec, plannedSec, targetEndMs |

### Relay (`src: 'relay'`)

`client.connected`, `client.left` (client label, role, local or through the cloud, msConnected), `clock.sampled`
(each screen's clock offset and round trip, every 5 min).

### Mac app (`src: 'mac'`)

`app.started`, `life.changed` (starting, up, stopping, restarts and why), `show.crashed`, `show.restarted`,
`link.restarted`, `command.sent` (the app's own buttons and settings: start, stop, quit, prepare, checklist,
calibrate, setOutput, setSetting…), `remote.button` (Wii: button, held ms, the action it resolved to, reqId),
`mediaKey.pressed` (key, the action, reqId), `remote.connected`, `remote.dropped`, `remote.battery` (on change),
`preflight.result`, `breaker.tripped`, `game.started`.

### Link (`src: 'link'`)

`cloud.connected` (attempt, msOffline), `cloud.dropped` (code, msOnline), `upload.lagged` (journal entries waiting
over 30 s: pending, waitingMs, the cloud's state), `upload.caughtUp` (msLagged, once none wait again).

### Cloud (`src: 'cloud'`)

`phones.sampled` every 60 s while anything is connected (phones, phonesWithCards, cardsFollowed, distinctCards,
connects and disconnects since the last sample, countedFromMs, consoles, projectors, linkOnline). The GameRoom has no
timer of its own: it samples on its requests and messages, so with only phones connected it samples as they come and
go. Its rows are the session `gauge`, numbered by the minute (epoch ms / 60,000), so a GameRoom that wakes in a minute
already sampled writes nothing: the one session whose seq has gaps. `console.connected`/`console.left` (label, role, msConnected), `admin.action` (`action`: plan.saved, notice.set,
sounds.set, game.resumed, ordering.linkSaved, ordering.synced; `by` a role: organizer, laptop, dev, console, link; never
the email), `link.online` (the link's anonymous clientId, lastSeq, offsetMs)/`link.offline` (why, msOnline),
`breaker.tripped` (the minute's count and top statements).

`phone.qrOpened`: a phone opened one of the venue's printed QRs (`/26/t/<code>`, data/editions/2026.qr.json, D601;
U303, the user on 10 Dec 2026: "U303 yes"). The phone (apps/player/logic/qr-opened.ts) sends it on its feed socket
(`@quina/protocol` phone.ts: the only thing a phone sends), held until its connection's snapshot if it was offline and
lost if the page closes first; the cloud checks it field by field and writes one row: `edition`, `code`, `qrKind`
(table, menu, outside, spare: not `kind`, which is the row's), `label`, `tableId` (a table's comandes id, so orders join
by table), `agoMs` (how long the phone held it) and `openedAtMs` (the open on the cloud's clock), what the phone had as
it opened it (`savedData`: fresh for a first visit in that browser, kept, restored, otherEdition for last year's,
corrupt; `cards`, a count; `destination`, table, place or null, never a place's words; `sameTable`, a second scan of the
saved table), `standalone` (opened in the installed app), `installed` (Android Chrome's word that the app is
installed), `ordering` (ordering was on), and where the show was (`scene`, `round`). Only the map's codes: a link with
comandes's own table id or an unknown last part sends nothing. Never a card number, a phone id or anything that tells
phones apart. At most 3 rows per feed connection (one per page load is all a working phone sends; the address settles
on the home, so a reload sends none), and through the write guard as every other row.

Not recorded here: orders and payments live in comandes's own database, which keeps every order with its times;
export them from there and join on time.

## Analysis

`npm run activity -- export [--cloud https://…|--no-cloud] [--game <gameId>] [--home <Quina home>] [--since <time>]`
writes `data/out/activity/<date>/` with `activity.ndjson` (laptop files merged with the cloud's, each row once),
`journal.ndjson` (from the laptop's own journal copies, since `/api/export` is for people only; winners' names left
out) and `queries.sql` (this folder's), a starting set of
DuckDB queries (`duckdb -c ".read queries.sql"`): songs per round by trigger and via, the auto-advance override rate,
time in Hold/Parlem/Pausa, claims and check times, transitions used, refused commands, phones over the night, the
printed QRs opened (per code and kind, and per half hour), health problems, and the night's forecast: each sample's end
against the real one (and per round), the presenters' corrections per round (Aguanta/Parlem and Pausa with their
durations, Back, early taps, Paces by hand, the auto-advance switched, Break ends moved: frequent corrections may say
the steer isn't what they needed, read with the whole night's context), the steering applied and what the forecast
learned as each round ended. Write and check the queries against the 22 Dec rehearsal's log.

## Volume

About 5–10k laptop rows a night (2–5 MB); the night's forecast adds about 700 (`schedule.sampled` at each of about 550
landings and 70 scene changes, a minute's ones only where nothing else wrote one, about 1 KB each) and a few dozen
`schedule.steered`. The cloud adds about 300 rows (one gauge a minute), one per printed QR
opened (a few hundred), plus the laptop's uploads: a few thousand rows against the free plan's 100k a day. Nothing is
written per frame, per tick or per feed message; volume drags are recorded as their settled value (as the journal
does).
