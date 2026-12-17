# Cloud load test, 2026-12-17: FAIL

> **Read with two shorter runs the same evening (5 rounds, 9 min each).** Opening the page passed in both (p95 3.9 s and 3.2 s): so the slow start of the first is probably the Mac's own line, which carried 400 first visits at once. The dropped sockets came again (145 and 67): one phone at a time, at random, after the rounds were over, with no common age or silence; about one per connection every 20 to 40 minutes, not far from the laptop's own link during the rehearsal (2 of its 7 drops in two hours were not ours). The phones reconnect by themselves and nothing was missed (400 of 400 end with the cloud's state; when all of them lost their signal at once, the last was back in 4.3 s at worst). Whether our cloud, Cloudflare's edge or the line closes them isn't known; no change was made.

400 phones against https://quina-loadtest.barrakudesbegur.org, 12 rounds in 9.3 minutes, with 2 consoles and an online projector. Produced by `npm run loadtest` (loadtest/run.ts).

## The limits

| | Got | Limit | | Why this limit |
|---|---|---|---|---|
| Phones that end with exactly the cloud's state | 400 of 400 | all | ok | a phone that lost a song shows a wrong card |
| Gaps in the feed (a phone had to start again) | 0 | 0 | ok | messages to a phone never go missing on one connection |
| Requests and connections our cloud refused | 0 | 0 | ok | 0.0% of the room would have seen an error |
| Sockets dropped that nobody closed | 144 | ≤ 4 | **FAIL** | 1% allows this machine's own line a blip; more is the GameRoom's |
| Doors: QR opened → page and live state, p95 | 6,507 ms | ≤ 5,000 ms | **FAIL** | past 5 s people scan the QR again, which doubles the load |
| Landing → phone, p50 | 134 ms | ≤ 500 ms | ok | the phone's drum lands by itself (the Spin went ahead), and the mark should look part of it |
| Landing → phone, p95 | 233 ms | ≤ 1,000 ms | ok | under a second the mark still reads as the same moment as the projector |
| Landing → phone, p99 | 573 ms | ≤ 2,000 ms | ok | songs land 15 s or more apart, so even the slowest phones are done well before the next |
| Spin → phone, p99 | 331 ms | ≤ 2,000 ms | ok | a Spin lasts several seconds: later than this a phone joins it halfway |
| After a drop: every phone back, p95 | 1,744 ms | ≤ 3,000 ms | ok | the app says «connecting again» from 3 s: most of the room should never see it |
| After a drop: every phone back, p100 | 3,025 ms | ≤ 15,000 ms | ok | nobody misses more than one song |
| A presenter's press → the show, p95 | 243 ms | ≤ 1,000 ms | ok | a press that takes longer gets pressed twice |
| Journal entries in the cloud | 729 of 729 | all | ok | the cloud owns the Game |
| Journal gaps, conflicts, refusals | 0 | 0 | ok | any of them stops or delays the laptop's uploads |
| Sockets closed for flooding | 0 | 0 | ok | a normal client never nears its cap |
| Write breaker trips | 0 | 0 | ok | tripped, the projectors' rows and the activity log stop |
| Rows counted by the breaker, busiest minute | 164 | ≤ 500 | ok | half of what trips it (1,000), at a pace ten times the night's |
| GameRoom restarts | 0 | 0 | ok | each one drops every phone |

## Times (p50 / p95 / p99 / the slowest)

| | |
|---|---|
| Doors: QR opened → page and live state | 922 ms / 6,507 ms / 8,184 ms / 8,580 ms |
| A feed connection → its snapshot (all 3,005) | 274 ms / 1,152 ms / 1,400 ms / 5,351 ms |
| A page loaded again → live state | 242 ms / 980 ms / 1,933 ms / 5,372 ms |
| After a drop, back on | 1,409 ms / 1,744 ms / 1,901 ms / 3,025 ms |
| Landing → phone (27,518 heard) | 134 ms / 233 ms / 573 ms / 3,049 ms |
| The same landing, first phone to last | 135 ms / 1,637 ms / 2,928 ms / 2,928 ms |
| Spin → phone | 118 ms / 206 ms / 331 ms / 4,549 ms |
| A presenter's press → the show | 81 ms / 243 ms / 875 ms / 966 ms |
| The projector's clock, there and back | 75 ms / 188 ms / 623 ms / 998 ms |
| This machine's event loop, late by p99 | 16 ms |

## Requests

| | Requests | Runs our Worker | From the edge's cache | MB | p50 / p95 / p99 / the slowest |
|---|---|---|---|---|---|
| logo /media/* | 36,800 | yes | 36,603 | 1078.7 | 57 ms / 300 ms / 673 ms / 7,047 ms |
| /card-prices.json | 4,430 | yes | 3,925 | 0.1 | 55 ms / 375 ms / 587 ms / 2,499 ms |
| cover (static) | 2,700 | no |  | 39.6 | 39 ms / 291 ms / 511 ms / 1,481 ms |
| /ordering.json | 1,485 | yes | 1,368 | 0.0 | 74 ms / 392 ms / 643 ms / 3,183 ms |
| build file (static) | 1,160 | no |  | 14.9 | 242 ms / 623 ms / 701 ms / 767 ms |
| page /26/<card> | 840 | yes | 806 | 3.4 | 143 ms / 392 ms / 614 ms / 1,999 ms |
| /version.json (static) | 229 | no |  | 0.0 | 39 ms / 214 ms / 419 ms / 2,006 ms |
| icon (static) | 98 | no |  | 0.2 | 117 ms / 426 ms / 2,029 ms / 2,029 ms |
| /player-sw.js (static) | 50 | no |  | 0.2 | 47 ms / 361 ms / 2,013 ms / 2,013 ms |
| /cards/cards.json (static) | 50 | no |  | 4.7 | 140 ms / 2,147 ms / 7,325 ms / 7,325 ms |
| /cards/card-types.json (static) | 49 | no |  | 0.0 | 74 ms / 359 ms / 2,063 ms / 2,063 ms |

- Feed: 3,005 connections, 210,386 updates, 237.6 MB of JSON; the public state ends at 51 KB.
- Sockets dropped by themselves, by close code: 1006 × 144.
- /card-prices.json: 4,430 asked (at most 195 in one second), 505 not in the edge's cache (138), 73 reads of comandes's menu (8).
- /ordering.json: 1,485 asked (at most 202 in one second), 117 not in the edge's cache (67), 50 reads of D1 (5).
- A first visit (the 20 phones that fetch every file): 1.9 MB in the first minute, 5.5 MB in all, its last file 547–549 s in. For 400 phones opening together: 761.6 MB in the first minute, 550 Mbit/s in its worst ten seconds, 23 Mbit/s from a minute and a half to five.
- Failures: network: 0 The pending stream has been canceled (caused by: getaddrinfo ENOTFOUND quina-loadtest.barrakudesbegur.org) × 1; network: 0 getaddrinfo ENOTFOUND quina-loadtest.barrakudesbegur.org × 2.
- Screens: Tauleta-1 790 messages (0.4 MB), 0 drops; Tauleta-2 789 messages (0.4 MB), 0 drops; screen-1 1,039 messages (0.6 MB), 0 drops.
- GameRoom: 1,655 rows written (468 of them the rounds' fast-forwards), 1,363 read, 1,493 messages in, 239,252 out, 3,007 phones accepted.

## A whole night at this cost

400 phones for 4 hours, 12 rounds of 45 songs, each phone looked at again 12 times an hour (assumptions: loadtest/model.ts).

| | A night | Workers Paid includes, a month | Workers Free allows, a day |
|---|---|---|---|
| Worker requests | 148,560 | 10,000,000 | 100,000 **(over)** |
| GameRoom requests | 24,041 | 1,000,000 | 100,000 |
| GameRoom time, GB-s | 91 | 400,000 | 13,000 |
| Rows written | 9,671 | 50,000,000 | 100,000 |
