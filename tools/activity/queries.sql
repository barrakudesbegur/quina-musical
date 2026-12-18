-- The Quina Musical's activity log: a starting set of DuckDB queries (tools/activity/README.md › Analysis).
-- `npm run activity -- export` writes this file next to activity.ndjson and journal.ndjson. In that folder:
--   duckdb -c ".read queries.sql"          (every query, one table after another)
--   duckdb                                  then .read queries.sql, and query the views `activity` and `journal` yourself
-- Rows are read as JSON objects, so a field a night's rows don't have reads NULL, never an error (writers add fields and
-- kinds freely). Times: `at_ts` is the writer's wall clock; take durations from mono_ms (or the rows' own *Ms fields).

CREATE OR REPLACE VIEW activity AS
SELECT
  j->>'src' AS src,
  j->>'sessionId' AS session_id,
  CAST(j->>'seq' AS BIGINT) AS seq,
  CAST(j->>'atMs' AS DOUBLE) AS at_ms,
  to_timestamp(CAST(j->>'atMs' AS DOUBLE) / 1000) AS at_ts,
  CAST(j->>'monoMs' AS DOUBLE) AS mono_ms,
  j->>'kind' AS kind,
  j->>'gameId' AS game_id,
  CAST(j->>'journalSeq' AS BIGINT) AS journal_seq,
  j->'ctx' AS ctx,
  j
FROM read_ndjson_objects('activity.ndjson') AS t(j);

CREATE OR REPLACE VIEW journal AS
SELECT
  j->>'gameId' AS game_id,
  CAST(j->>'seq' AS BIGINT) AS seq,
  CAST(j->>'atMs' AS DOUBLE) AS at_ms,
  to_timestamp(CAST(j->>'atMs' AS DOUBLE) / 1000) AS at_ts,
  j->>'kind' AS kind,
  j
FROM read_ndjson_objects('journal.ndjson') AS t(j);

-- What the log holds: rows per writer and kind.
SELECT src, kind, count(*) AS n_rows, min(at_ts) AS first_at, max(at_ts) AS last_at
FROM activity
GROUP BY ALL
ORDER BY src, n_rows DESC;

-- Songs per round, by what landed them (trigger: command, auto, resume…) and how the command was given (via: tap, key,
-- wii, mediaKey, app; none for an automatic landing).
SELECT game_id, CAST(j->>'round' AS INTEGER) AS round, j->>'trigger' AS trigger, coalesce(j->>'via', '-') AS via, count(*) AS songs
FROM activity
WHERE kind = 'song.landed'
GROUP BY ALL
ORDER BY game_id, round, songs DESC;

-- The auto-advance override rate: of the landings while auto-advance was on, how many a person brought (and how early,
-- by autoDueInMs: when auto-advance would have fired; negative if it was overdue).
SELECT
  game_id,
  CAST(j->>'round' AS INTEGER) AS round,
  count(*) AS landings,
  count(*) FILTER (WHERE j->>'trigger' = 'auto') AS by_itself,
  count(*) FILTER (WHERE j->>'trigger' = 'command') AS by_a_person,
  round(100.0 * count(*) FILTER (WHERE j->>'trigger' = 'command') / count(*), 1) AS override_pct,
  round(median(CAST(j->>'autoDueInMs' AS DOUBLE)) FILTER (WHERE j->>'trigger' = 'command') / 1000, 1) AS median_s_before_auto
FROM activity
WHERE kind = 'song.landed' AND CAST(ctx->>'autoAdvance' AS BOOLEAN)
GROUP BY ALL
ORDER BY ALL;

-- Time held (Aguanta or Parlem) and paused (Pausa), per round: each engine row's state lasts until the session's next row
-- (state.changed writes one at every change), by the monotonic clock.
WITH spans AS (
  SELECT
    game_id,
    CAST(ctx->>'round' AS INTEGER) AS round,
    CAST(ctx->>'held' AS BOOLEAN) AS held,
    CAST(ctx->>'paused' AS BOOLEAN) AS paused,
    lead(mono_ms) OVER (PARTITION BY session_id ORDER BY seq) - mono_ms AS ms
  FROM activity
  WHERE src = 'engine' AND ctx IS NOT NULL
)
SELECT
  game_id,
  round,
  round(sum(ms) FILTER (WHERE held) / 60000, 1) AS minutes_held,
  round(sum(ms) FILTER (WHERE paused) / 60000, 1) AS minutes_paused,
  round(sum(ms) / 60000, 1) AS minutes_logged
FROM spans
WHERE ms IS NOT NULL
GROUP BY ALL
ORDER BY game_id, round NULLS FIRST;

-- Each kind of state change, and how long the state it left had lasted (msInPrevious): Aguanta and Parlem apart, Pausa,
-- Suspense, scenes, statuses. The engine names the changed state in `field` (scene, status, held, paused, suspense, phaseOverride, musicAlert,
-- autoAdvance, paceAuto: false while a Pace picked by hand plays).
SELECT
  coalesce(j->>'what', j->>'field', j->>'state', '?') AS what,
  j->>'from' AS "from",
  j->>'to' AS "to",
  count(*) AS times,
  round(sum(CAST(j->>'msInPrevious' AS DOUBLE)) / 60000, 1) AS minutes_in_from,
  round(median(CAST(j->>'msInPrevious' AS DOUBLE)) / 1000, 1) AS median_s_in_from
FROM activity
WHERE kind = 'state.changed'
GROUP BY ALL
ORDER BY what, times DESC;

-- Claims and their Checks (the journal): when each was made, its verdict, and how long until it.
SELECT
  o.game_id,
  CAST(o.j->>'round' AS INTEGER) AS round,
  o.at_ts AS claimed_at,
  o.j->>'winKind' AS win_kind,
  CAST(o.j->>'cardId' AS INTEGER) AS card,
  d.j->>'verdict' AS verdict,
  coalesce(d.j->>'manual', 'false') AS manual,
  round((d.at_ms - o.at_ms) / 1000, 1) AS seconds_to_verdict
FROM journal o
LEFT JOIN journal d ON d.game_id = o.game_id AND d.kind = 'claim.decided' AND d.j->>'claimId' = o.j->>'claimId'
WHERE o.kind = 'claim.opened'
ORDER BY o.at_ms;

-- Transitions used: how often each recipe and timing was chosen, and their length.
SELECT
  j->>'recipe' AS recipe,
  j->>'name' AS name,
  j->>'timing' AS timing,
  count(*) AS times,
  round(avg(CAST(j->>'durationS' AS DOUBLE)), 1) AS avg_duration_s
FROM activity
WHERE kind = 'transition.planned'
GROUP BY ALL
ORDER BY times DESC;

-- Transitions cancelled, and why.
SELECT j->>'why' AS why, count(*) AS times
FROM activity
WHERE kind = 'transition.cancelled'
GROUP BY ALL
ORDER BY times DESC;

-- Who gave which commands, and how (the console's label, tap/key/wii/mediaKey/app), and what became of them.
SELECT
  j->>'cmd' AS cmd,
  coalesce(j->>'client', '-') AS client,
  coalesce(j->>'via', '-') AS via,
  count(*) FILTER (WHERE j->>'outcome' = 'applied') AS applied,
  count(*) FILTER (WHERE j->>'outcome' = 'noop') AS noop,
  count(*) FILTER (WHERE j->>'outcome' = 'refused') AS refused,
  round(median(CAST(j->>'handleMs' AS DOUBLE)), 1) AS median_handle_ms
FROM activity
WHERE kind = 'command.handled'
GROUP BY ALL
ORDER BY count(*) DESC;

-- Refused commands: which, why, from where.
SELECT j->>'cmd' AS cmd, j->>'reason' AS reason, coalesce(j->>'client', '-') AS client, coalesce(j->>'via', '-') AS via, count(*) AS times
FROM activity
WHERE kind = 'command.handled' AND j->>'outcome' = 'refused'
GROUP BY ALL
ORDER BY times DESC;

-- Sounds played: pads, effects, fanfares, voices, by a person or by the show.
SELECT j->>'name' AS name, coalesce(j->>'by', '-') AS by_whom, count(*) AS times
FROM activity
WHERE kind = 'sound.played'
GROUP BY ALL
ORDER BY times DESC;

-- Phones over the night: the cloud's gauge, once a minute (counts only).
SELECT
  at_ts,
  CAST(j->>'phones' AS INTEGER) AS phones,
  CAST(j->>'phonesWithCards' AS INTEGER) AS with_cards,
  CAST(j->>'cardsFollowed' AS INTEGER) AS cards_followed,
  CAST(j->>'distinctCards' AS INTEGER) AS distinct_cards,
  CAST(j->>'connects' AS INTEGER) AS connects,
  CAST(j->>'disconnects' AS INTEGER) AS disconnects,
  CAST(j->>'consoles' AS INTEGER) AS consoles_in_the_cloud,
  CAST(j->>'linkOnline' AS BOOLEAN) AS laptop_online
FROM activity
WHERE kind = 'phones.sampled'
ORDER BY at_ts;

-- The printed QRs opened (U303): per code and kind, how many opens, how many from phones new to the app (nothing saved:
-- a first visit in that browser) and from last year's, in the installed app, with ordering on, and when.
SELECT
  j->>'code' AS code,
  j->>'qrKind' AS qr_kind,
  j->>'label' AS label,
  count(*) AS opens,
  count(*) FILTER (WHERE j->>'savedData' = 'fresh') AS new_phones,
  count(*) FILTER (WHERE j->>'savedData' = 'otherEdition') AS from_last_year,
  count(*) FILTER (WHERE CAST(j->>'cards' AS INTEGER) = 0) AS without_cards,
  count(*) FILTER (WHERE CAST(j->>'sameTable' AS BOOLEAN)) AS same_table_again,
  count(*) FILTER (WHERE CAST(j->>'standalone' AS BOOLEAN)) AS in_the_app,
  count(*) FILTER (WHERE CAST(j->>'ordering' AS BOOLEAN)) AS ordering_on,
  min(to_timestamp(CAST(j->>'openedAtMs' AS DOUBLE) / 1000)) AS first_open,
  max(to_timestamp(CAST(j->>'openedAtMs' AS DOUBLE) / 1000)) AS last_open
FROM activity
WHERE kind = 'phone.qrOpened'
GROUP BY ALL
ORDER BY qr_kind, opens DESC;

-- The printed QRs opened over the night: per half hour and kind, with where the show was.
SELECT
  time_bucket(INTERVAL 30 MINUTE, to_timestamp(CAST(j->>'openedAtMs' AS DOUBLE) / 1000)) AS half_hour,
  j->>'qrKind' AS qr_kind,
  string_agg(DISTINCT j->>'scene', ', ') AS scenes,
  count(*) AS opens,
  count(*) FILTER (WHERE j->>'savedData' = 'fresh') AS new_phones
FROM activity
WHERE kind = 'phone.qrOpened'
GROUP BY ALL
ORDER BY half_hour, qr_kind;

-- The laptop's connection to the cloud: drops, how long it was up, journal uploads that lagged, the cloud's own view.
SELECT at_ts, src, kind, j->>'code' AS code, j->>'why' AS why,
  round(CAST(coalesce(j->>'msOnline', j->>'msOffline', j->>'waitingMs', j->>'msLagged') AS DOUBLE) / 1000, 1) AS seconds,
  j->>'pending' AS pending
FROM activity
WHERE kind IN ('cloud.connected', 'cloud.dropped', 'upload.lagged', 'upload.caughtUp', 'link.online', 'link.offline', 'breaker.tripped')
ORDER BY at_ts;

-- Consoles through the cloud, and Admin's actions (who as a role only).
SELECT at_ts, kind, coalesce(j->>'label', j->>'action') AS what, coalesce(j->>'role', j->>'by') AS who, j->>'ok' AS ok,
  round(CAST(j->>'msConnected' AS DOUBLE) / 60000, 1) AS minutes_connected
FROM activity
WHERE kind IN ('console.connected', 'console.left', 'admin.action')
ORDER BY at_ts;

-- Health problems: every change of the engine's health, and the Mac app's crashes and restarts.
SELECT at_ts, src, kind, j
FROM activity
WHERE kind IN ('health.changed', 'show.crashed', 'show.restarted', 'link.restarted', 'remote.dropped')
ORDER BY at_ts;

-- The night's forecast against what happened (schedule.sampled, the user on 18 Dec 2026: "save snapshots of our
-- predictions"): each sample's end (the console's, with the steer as it stood; the phones'; the target) against the
-- night's real end (the journal's move to `after`), by how long before it. + = it said later than it was.
WITH real_end AS (
  SELECT game_id, max(at_ms) AS end_ms FROM journal WHERE kind = 'scene.changed' AND j->>'scene' = 'after' GROUP BY ALL
)
SELECT
  a.game_id, a.at_ts, CAST(a.j->>'round' AS INTEGER) AS round, a.j->>'scene' AS scene, a.j->>'reason' AS reason,
  round((r.end_ms - a.at_ms) / 60000, 1) AS min_to_end,
  round((CAST(a.j->'night'->>'steeredEndMs' AS DOUBLE) - r.end_ms) / 60000, 1) AS console_err_min,
  round((CAST(a.j->'night'->'public'->>'endMs' AS DOUBLE) - r.end_ms) / 60000, 1) AS phones_err_min,
  round((CAST(a.j->'night'->>'targetEndMs' AS DOUBLE) - r.end_ms) / 60000, 1) AS target_err_min,
  CAST(a.j->'night'->'steer'->>'paceFactor' AS DOUBLE) AS pace_factor,
  CAST(a.j->'learned'->>'slotFactor' AS DOUBLE) AS learned_slot_factor
FROM activity a JOIN real_end r USING (game_id)
WHERE a.kind = 'schedule.sampled'
ORDER BY a.game_id, a.at_ts;

-- The forecast's error per round (the same samples): how far off its end was, on average and at worst, while each round
-- (and the Break after it) went on.
WITH real_end AS (
  SELECT game_id, max(at_ms) AS end_ms FROM journal WHERE kind = 'scene.changed' AND j->>'scene' = 'after' GROUP BY ALL
), err AS (
  SELECT a.game_id, CAST(a.j->>'round' AS INTEGER) AS round,
    (CAST(a.j->'night'->>'steeredEndMs' AS DOUBLE) - r.end_ms) / 60000 AS console_min,
    (CAST(a.j->'night'->'public'->>'endMs' AS DOUBLE) - r.end_ms) / 60000 AS phones_min
  FROM activity a JOIN real_end r USING (game_id)
  WHERE a.kind = 'schedule.sampled' AND (a.j->>'night') IS NOT NULL AND (a.j->>'night') <> 'null'
)
SELECT game_id, round, count(*) AS samples,
  round(avg(abs(console_min)), 1) AS console_mae_min, round(avg(console_min), 1) AS console_bias_min, round(max(abs(console_min)), 1) AS console_worst_min,
  round(avg(abs(phones_min)), 1) AS phones_mae_min, round(avg(phones_min), 1) AS phones_bias_min
FROM err
GROUP BY ALL
ORDER BY ALL;

-- The presenters' corrections per round (the user: "track on what moments the presenters did more holds or skips"):
-- Aguanta/Parlem and Pausa (how many, how long), Back, taps more than a second before the auto-advance was due, Paces
-- picked by hand, the auto-advance switched, a Break's end moved. A round's Break counts with it (ctx.round).
SELECT
  game_id, CAST(ctx->>'round' AS INTEGER) AS round,
  count(*) FILTER (WHERE kind = 'state.changed' AND j->>'field' = 'held' AND j->>'to' IS NOT NULL AND coalesce(j->>'reason', '') <> 'claim') AS holds_not_claims,
  count(*) FILTER (WHERE kind = 'state.changed' AND j->>'field' = 'held' AND j->>'reason' = 'claim') AS claims_held,
  round(sum(CAST(j->>'msInPrevious' AS DOUBLE)) FILTER (WHERE kind = 'state.changed' AND j->>'field' = 'held' AND j->>'from' IS NOT NULL) / 1000) AS held_s_with_checks,
  count(*) FILTER (WHERE kind = 'state.changed' AND j->>'field' = 'paused' AND j->>'to' = 'true') AS pausas,
  round(sum(CAST(j->>'msInPrevious' AS DOUBLE)) FILTER (WHERE kind = 'state.changed' AND j->>'field' = 'paused' AND j->>'from' = 'true') / 1000) AS paused_s,
  count(*) FILTER (WHERE kind = 'song.undone') AS backs,
  count(*) FILTER (WHERE kind = 'song.landed' AND j->>'trigger' = 'command' AND CAST(j->>'autoDueInMs' AS DOUBLE) > 1000) AS early_taps,
  round(median(CAST(j->>'autoDueInMs' AS DOUBLE)) FILTER (WHERE kind = 'song.landed' AND j->>'trigger' = 'command' AND CAST(j->>'autoDueInMs' AS DOUBLE) > 1000) / 1000, 1) AS early_by_s,
  count(*) FILTER (WHERE kind = 'command.handled' AND j->>'cmd' = 'setPace' AND j->>'outcome' = 'applied') AS pace_changes,
  count(*) FILTER (WHERE kind = 'state.changed' AND j->>'field' = 'autoAdvance') AS auto_advance_switches,
  count(*) FILTER (WHERE kind = 'command.handled' AND j->>'cmd' = 'intervalEnd' AND j->>'outcome' = 'applied') AS break_ends_moved
FROM activity
WHERE src = 'engine'
GROUP BY ALL
ORDER BY ALL;

-- The steering applied (schedule.steered): each move of Auto's Pace factor (by 0.02 or more) and each Break countdown it
-- chose, against the planned one; with the round and scene it happened in.
SELECT
  game_id, at_ts, CAST(ctx->>'round' AS INTEGER) AS round, ctx->>'scene' AS scene, j->>'what' AS what,
  CAST(j->>'from' AS DOUBLE) AS from_factor, CAST(j->>'paceFactor' AS DOUBLE) AS pace_factor,
  CAST(j->>'breakAfterRound' AS INTEGER) AS break_after_round, CAST(j->>'breakSec' AS INTEGER) AS break_s, CAST(j->>'plannedSec' AS INTEGER) AS planned_s
FROM activity
WHERE kind = 'schedule.steered'
ORDER BY game_id, at_ts;

-- What the forecast learned, as each round ended (the last sample of each round): the slots' factor, the Line's stop, the
-- Check, the Celebration, the intro, the Breaks' overrun and the stops, against the allowances it started from.
SELECT game_id, round, at_ts, learned
FROM (
  SELECT game_id, CAST(j->>'round' AS INTEGER) AS round, at_ts, j->'learned' AS learned,
    row_number() OVER (PARTITION BY game_id, CAST(j->>'round' AS INTEGER) ORDER BY at_ms DESC) AS k
  FROM activity
  WHERE kind = 'schedule.sampled'
)
WHERE k = 1
ORDER BY game_id, round;
