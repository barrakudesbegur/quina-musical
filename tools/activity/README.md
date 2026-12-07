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
person. Phones are counted, never followed.

## Where rows are written

On the laptop, `apps/show/night/activity-log.ts` writes `<home>/activity/<src>-<start>-<sessionId>.ndjson`: the
laptop's copy is the archive. The link uploads every file there to the cloud (`link.activity`, batches of 200,
acked by `(src, sessionId, seq)`; an older cloud refuses the unknown message without a seq, which the link only
logs). The cloud keeps them in its `activity` table (a non-essential kind for the write breaker) and writes rows of
its own. `GET /api/activity` gives them back as NDJSON.

## What is recorded

### Engine (`src: 'engine'`)

| Kind | When | Fields |
|---|---|---|
| `engine.started` | the process starts | version, repertoire, sink, deviceLatencyMs, fresh (a resumed Game's id: `engine.resumed`) |
| `engine.resumed` | a resumed Game's journal is replayed (its replay writes no other row) | gameId, resumedSeq, from (local/cloud), round, position |
| `song.undone` | Back undoes a landing | songId, position, reqId, via |
| `command.handled` | every command, applied or refused | cmd, reqId, from, client (the label before the first dash), via, fields (activityCommandFields), outcome `applied`/`refused`/`noop`, reason, handleMs, journalSeqs it wrote |
| `song.landed` | each landing | round, position, songId, trigger `command`/`auto` (autoReason `timer`/`runOut`)/`suspenseAuto` (a Suspense let go after its 30 s), delayed (the press waited for its song to decode), reqId, via, msSincePrevLanding, autoDueInMs (when auto-advance would have fired; negative if overdue), pace |
| `transition.planned` | each transition chosen | id, recipe, name, timing (mid/late/final), landing style, blend bars and BPM, durationS, landsInS, trigger |
| `transition.cancelled` | Back, Panic, a cancelled spin | id, why, reqId |
| `state.changed` | scene, status, held (Aguanta/Parlem), paused (Pausa), Suspense, phase override changes | from, to, msInPrevious |
| `sound.played` | pads, sfx, fanfares, voices, throws, break music, sound tests | name, by (command/auto), reqId |
| `health.changed` | the engine's health changes (context state, memory paged out, underruns, stalls) | the health fields |
| `health.sampled` | every 60 s | the health fields, resident and decoded MB |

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

`cloud.connected`, `cloud.dropped` (msOnline), `upload.lagged` (journal entries waiting over 30 s).

### Cloud (`src: 'cloud'`)

`phones.sampled` every 60 s while anything is connected (phones connected, accepted, cards followed, distinct cards,
connects and disconnects in the minute), `console.connected`/`console.left` (label only), `admin.action` (plan saved,
notice, sounds default, resume, ordering link or sync; never the email), `link.online`/`link.offline`,
`breaker.tripped`.

Not recorded here: orders and payments live in comandes's own database, which keeps every order with its times;
export them from there and join on time.

## Analysis

`npm run activity -- export [--cloud https://…] [--game <gameId>]` writes `data/out/activity/<date>/` with
`activity.ndjson` (laptop files merged with the cloud's), `journal.ndjson` and `queries.sql`, a starting set of
DuckDB queries (`duckdb -c ".read queries.sql"`): songs per round by trigger and via, the auto-advance override rate,
time in Hold/Parlem/Pausa, claims and check times, transitions used, refused commands, phones over the night,
health problems. Write and check the queries against the 22 Dec rehearsal's log.

## Volume

About 5–10k laptop rows a night (2–5 MB). The cloud adds about 300 rows (one gauge a minute) plus the laptop's
uploads: a few thousand rows against the free plan's 100k a day. Nothing is written per frame, per tick or per
phone message; volume drags are recorded as their settled value (as the journal does).
