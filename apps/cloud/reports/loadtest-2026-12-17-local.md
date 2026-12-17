# Cloud load test, 2026-12-17: PASS

400 phones against `wrangler dev` on this machine (its times are this machine's; its counts are what Cloudflare would bill), 12 rounds in 8.9 minutes, with 2 consoles and an online projector. Produced by `npm run loadtest` (loadtest/run.ts).

## The limits

| | Got | Limit | | Why this limit |
|---|---|---|---|---|
| Phones that end with exactly the cloud's state | 400 of 400 | all | ok | a phone that lost a song shows a wrong card |
| Gaps in the feed (a phone had to start again) | 0 | 0 | ok | messages to a phone never go missing on one connection |
| Requests and connections our cloud refused | 0 | 0 | ok | 0.0% of the room would have seen an error |
| Sockets dropped that nobody closed | 0 | ≤ 4 | ok | 1% allows this machine's own line a blip; more is the GameRoom's |
| Doors: QR opened → page and live state, p95 | 796 ms | ≤ 5,000 ms | ok | past 5 s people scan the QR again, which doubles the load |
| Landing → phone, p50 | 34 ms | ≤ 500 ms | ok | the phone's drum lands by itself (the Spin went ahead), and the mark should look part of it |
| Landing → phone, p95 | 54 ms | ≤ 1,000 ms | ok | under a second the mark still reads as the same moment as the projector |
| Landing → phone, p99 | 104 ms | ≤ 2,000 ms | ok | songs land 15 s or more apart, so even the slowest phones are done well before the next |
| Spin → phone, p99 | 70 ms | ≤ 2,000 ms | ok | a Spin lasts several seconds: later than this a phone joins it halfway |
| After a drop: every phone back, p95 | 962 ms | ≤ 3,000 ms | ok | the app says «connecting again» from 3 s: most of the room should never see it |
| After a drop: every phone back, p100 | 1,782 ms | ≤ 15,000 ms | ok | nobody misses more than one song |
| A presenter's press → the show, p95 | 5 ms | ≤ 1,000 ms | ok | a press that takes longer gets pressed twice |
| Journal entries in the cloud | 729 of 729 | all | ok | the cloud owns the Game |
| Journal gaps, conflicts, refusals | 0 | 0 | ok | any of them stops or delays the laptop's uploads |
| Sockets closed for flooding | 0 | 0 | ok | a normal client never nears its cap |
| Write breaker trips | 0 | 0 | ok | tripped, the projectors' rows and the activity log stop |
| Rows counted by the breaker, busiest minute | 369 | ≤ 500 | ok | half of what trips it (1,000), at a pace ten times the night's |
| GameRoom restarts | 0 | 0 | ok | each one drops every phone |

## Times (p50 / p95 / p99 / the slowest)

| | |
|---|---|
| Doors: QR opened → page and live state | 313 ms / 796 ms / 1,631 ms / 1,681 ms |
| A feed connection → its snapshot (all 2,812) | 8 ms / 201 ms / 313 ms / 543 ms |
| A page loaded again → live state | 13 ms / 36 ms / 94 ms / 349 ms |
| After a drop, back on | 531 ms / 962 ms / 1,000 ms / 1,782 ms |
| Landing → phone (27,618 heard) | 34 ms / 54 ms / 104 ms / 117 ms |
| The same landing, first phone to last | 12 ms / 18 ms / 41 ms / 41 ms |
| Spin → phone | 14 ms / 53 ms / 70 ms / 82 ms |
| A presenter's press → the show | 1 ms / 5 ms / 36 ms / 54 ms |
| The projector's clock, there and back | 1 ms / 20 ms / 60 ms / 87 ms |
| This machine's event loop, late by p99 | 13 ms |

## Requests

| | Requests | Runs our Worker | From the edge's cache | MB | p50 / p95 / p99 / the slowest |
|---|---|---|---|---|---|
| logo /media/* | 36,800 | yes | 36,616 | 1047.1 | 4 ms / 16 ms / 48 ms / 228 ms |
| /card-prices.json | 4,429 | yes | 4,020 | 0.2 | 7 ms / 249 ms / 266 ms / 290 ms |
| cover (static) | 2,700 | no |  | 39.6 | 8 ms / 61 ms / 199 ms / 1,431 ms |
| /ordering.json | 1,456 | yes | 1,383 | 0.1 | 8 ms / 336 ms / 520 ms / 578 ms |
| build file (static) | 980 | no |  | 14.7 | 403 ms / 1,154 ms / 1,331 ms / 1,419 ms |
| page /26/<card> | 800 | yes | 800 | 3.2 | 29 ms / 341 ms / 420 ms / 490 ms |
| /version.json (static) | 202 | no |  | 0.0 | 4 ms / 131 ms / 305 ms / 516 ms |
| icon (static) | 84 | no |  | 0.2 | 48 ms / 494 ms / 868 ms / 868 ms |
| /player-sw.js (static) | 43 | no |  | 0.2 | 36 ms / 265 ms / 516 ms / 516 ms |
| /cards/cards.json (static) | 43 | no |  | 2.5 | 41 ms / 534 ms / 793 ms / 793 ms |
| /cards/card-types.json (static) | 42 | no |  | 0.0 | 48 ms / 265 ms / 516 ms / 516 ms |

- Feed: 2,812 connections, 210,652 updates, 228.2 MB of JSON; the public state ends at 51 KB.
- Sockets dropped by themselves, by close code: none.
- /card-prices.json: 4,429 asked (at most 168 in one second), 409 not in the edge's cache (109), 27 reads of comandes's menu (1).
- /ordering.json: 1,456 asked (at most 192 in one second), 73 not in the edge's cache (34), 28 reads of D1 (1).
- A first visit (the 20 phones that fetch every file): 1.9 MB in the first minute, 5.3 MB in all, its last file 481–519 s in. For 400 phones opening together: 754.5 MB in the first minute, 542 Mbit/s in its worst ten seconds, 24 Mbit/s from a minute and a half to five.
- Failures: none.
- Screens: Tauleta-1 790 messages (0.4 MB), 0 drops; Tauleta-2 789 messages (0.4 MB), 0 drops; screen-1 1,027 messages (0.6 MB), 0 drops.
- GameRoom: 1,652 rows written (468 of them the rounds' fast-forwards), 1,337 read, 1,472 messages in, 239,554 out, 2,812 phones accepted.

## A whole night at this cost

400 phones for 4 hours, 12 rounds of 45 songs, each phone looked at again 12 times an hour (assumptions: loadtest/model.ts).

| | A night | Workers Paid includes, a month | Workers Free allows, a day |
|---|---|---|---|
| Worker requests | 148,560 | 10,000,000 | 100,000 **(over)** |
| GameRoom requests | 24,020 | 1,000,000 | 100,000 |
| GameRoom time, GB-s | 90 | 400,000 | 13,000 |
| Rows written | 9,648 | 50,000,000 | 100,000 |
