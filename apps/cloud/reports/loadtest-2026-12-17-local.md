# Cloud load test, 2026-12-17: PASS

400 phones against `wrangler dev` on this machine (its times are this machine's; its counts are what Cloudflare would bill), 12 rounds in 6.5 minutes, with 2 consoles and an online projector. Produced by `npm run loadtest` (loadtest/run.ts).

## The limits

| | Got | Limit | | Why this limit |
|---|---|---|---|---|
| Phones that end with exactly the cloud's state | 400 of 400 | all | ok | a phone that lost a song shows a wrong card |
| Gaps in the feed (a phone had to start again) | 0 | 0 | ok | messages to a phone never go missing on one connection |
| Requests and connections our cloud refused | 0 | 0 | ok | 0.0% of the room would have seen an error |
| Sockets dropped that nobody closed | 0 | ≤ 4 | ok | 1% allows this machine's own line a blip; more is the GameRoom's |
| Doors: QR opened → page and live state, p95 | 311 ms | ≤ 5,000 ms | ok | past 5 s people scan the QR again, which doubles the load |
| Landing → phone, p50 | 36 ms | ≤ 500 ms | ok | the phone's drum lands by itself (the Spin went ahead), and the mark should look part of it |
| Landing → phone, p95 | 87 ms | ≤ 1,000 ms | ok | under a second the mark still reads as the same moment as the projector |
| Landing → phone, p99 | 144 ms | ≤ 2,000 ms | ok | songs land 15 s or more apart, so even the slowest phones are done well before the next |
| Spin → phone, p99 | 288 ms | ≤ 2,000 ms | ok | a Spin lasts several seconds: later than this a phone joins it halfway |
| After a drop: every phone back, p95 | 966 ms | ≤ 3,000 ms | ok | the app says «connecting again» from 3 s: most of the room should never see it |
| After a drop: every phone back, p100 | 1,013 ms | ≤ 15,000 ms | ok | nobody misses more than one song |
| A presenter's press → the show, p95 | 43 ms | ≤ 1,000 ms | ok | a press that takes longer gets pressed twice |
| Journal entries in the cloud | 729 of 729 | all | ok | the cloud owns the Game |
| Journal gaps, conflicts, refusals | 0 | 0 | ok | any of them stops or delays the laptop's uploads |
| Sockets closed for flooding | 0 | 0 | ok | a normal client never nears its cap |
| Write breaker trips | 0 | 0 | ok | tripped, the projectors' rows and the activity log stop |
| Rows counted by the breaker, busiest minute | 252 | ≤ 500 | ok | half of what trips it (1,000), at a pace ten times the night's |
| GameRoom restarts | 0 | 0 | ok | each one drops every phone |

## Times (p50 / p95 / p99 / the slowest)

| | |
|---|---|
| Doors: QR opened → page and live state | 187 ms / 311 ms / 759 ms / 788 ms |
| A feed connection → its snapshot (all 2,354) | 11 ms / 174 ms / 592 ms / 2,898 ms |
| A page loaded again → live state | 15 ms / 573 ms / 2,287 ms / 3,069 ms |
| After a drop, back on | 521 ms / 966 ms / 1,011 ms / 1,013 ms |
| Landing → phone (27,636 heard) | 36 ms / 87 ms / 144 ms / 154 ms |
| The same landing, first phone to last | 11 ms / 20 ms / 75 ms / 75 ms |
| Spin → phone | 15 ms / 80 ms / 288 ms / 299 ms |
| A presenter's press → the show | 1 ms / 43 ms / 64 ms / 70 ms |
| The projector's clock, there and back | 1 ms / 37 ms / 64 ms / 221 ms |
| This machine's event loop, late by p99 | 12 ms |

## Requests

| | Requests | Runs our Worker | From the edge's cache | MB | p50 / p95 / p99 / the slowest |
|---|---|---|---|---|---|
| logo /media/* | 36,800 | yes | 36,568 | 1047.1 | 121 ms / 1,333 ms / 2,948 ms / 4,542 ms |
| /card-prices.json | 9,187 | yes | 9,162 | 0.3 | 355 ms / 890 ms / 1,049 ms / 2,703 ms |
| cover (static) | 2,700 | no |  | 39.6 | 83 ms / 844 ms / 2,491 ms / 4,349 ms |
| /ordering.json | 1,134 | yes | 1,121 | 0.0 | 11 ms / 137 ms / 365 ms / 945 ms |
| build file (static) | 1,022 | no |  | 15.3 | 208 ms / 1,155 ms / 2,044 ms / 2,876 ms |
| page /26/<card> | 717 | yes | 717 | 2.9 | 67 ms / 172 ms / 630 ms / 1,717 ms |
| /version.json (static) | 152 | no |  | 0.0 | 6 ms / 270 ms / 413 ms / 442 ms |
| icon (static) | 64 | no |  | 0.1 | 92 ms / 260 ms / 358 ms / 358 ms |
| /player-sw.js (static) | 33 | no |  | 0.2 | 48 ms / 199 ms / 309 ms / 309 ms |
| /cards/card-types.json (static) | 32 | no |  | 0.0 | 68 ms / 199 ms / 309 ms / 309 ms |
| /cards/cards.json (static) | 32 | no |  | 1.8 | 122 ms / 358 ms / 420 ms / 420 ms |

- Feed: 2,354 connections, 210,668 updates, 197.8 MB of JSON; the public state ends at 51 KB.
- Sockets dropped by themselves, by close code: none.
- The prices: at most 14 requests in one second that the edge's cache didn't have. On the night each of those asks comandes for its menu.
- Failures: none.
- Screens: Tauleta-1 791 messages (0.4 MB), 0 drops; Tauleta-2 792 messages (0.4 MB), 0 drops; screen-1 957 messages (0.6 MB), 0 drops.
- GameRoom: 1,644 rows written (468 of them the rounds' fast-forwards), 1,376 read, 1,347 messages in, 239,170 out, 2,354 phones accepted.

## A whole night at this cost

400 phones for 4 hours, 12 rounds of 45 songs, each phone looked at again 12 times an hour (assumptions: loadtest/model.ts).

| | A night | Workers Paid includes, a month | Workers Free allows, a day |
|---|---|---|---|
| Worker requests | 153,360 | 10,000,000 | 100,000 **(over)** |
| GameRoom requests | 24,021 | 1,000,000 | 100,000 |
| GameRoom time, GB-s | 88 | 400,000 | 13,000 |
| Rows written | 9,588 | 50,000,000 | 100,000 |
