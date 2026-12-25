# Working with Astra: Claude writes, a model listens

Claude can't hear. GPT-6.3 Astra can, through the Codex sign-in already on the Mac, so these tools play it audio and read back what it heard. **Astra only listens and judges. Claude writes all the code** and decides what to change.

## How it's reached

`astra.ts` starts `codex app-server` (inside ChatGPT.app or Codex.app, or `CODEX_BIN`), opens a throwaway read-only thread and attaches files as `localAudio`. `codex exec` takes images only, so it can't do this. An answer that used any tool is refused: it might have measured the samples instead of hearing them.

- **A call costs about 12,000 to 15,000 tokens, nearly all fixed.** Put many clips in one call.
- **Keep a call under 13 minutes of audio.** It refuses about 20.
- **A few seconds is where its times are precise** (a twentieth of a second). Over a whole song they drift. Listen twice: whole for the moment, then up close for its time.
- **The quota:** `node tools/listen/limits.ts`. The user has set aside the whole weekly Codex quota for Quina's audio.

## The tools

Run them from the repo root. `QUINA_REPERTOIRE` defaults to 2026. The renderer needs the prepared data (`data/`).

| Tool | What it does | Example |
|---|---|---|
| `astra.ts` | One question about one or more files | `node tools/listen/astra.ts "What is cut off, and when?" clip.wav` |
| `limits.ts` | How much of the quota is used, and when it resets | `node tools/listen/limits.ts` |
| `../../apps/show/tools/render-transitions.ts` | Transitions exactly as the show plays them, to WAV, with `index.json` | `node apps/show/tools/render-transitions.ts temp/listen/a --count 40 --seed 7 --lead-in --small` |
| `criteria.ts` | Marks from 0 to 10 for each clip, and a table per type | `node tools/listen/criteria.ts temp/listen/a --out temp/a.json` |
| `judge.ts` | A review of each clip, or old against new, blind | `node tools/listen/judge.ts --versus temp/listen/old temp/listen/new` |
| `hooks.ts` | Drafts a song's hooks from the whole song. `--feel`: moments unlike the ones it has | `node tools/listen/hooks.ts temp/draft.json 12 40` |
| `refine.ts` | Hears each drafted hook again up close | `node tools/listen/refine.ts temp/draft.json temp/refined.json` |
| `../../apps/show/tools/draft-hooks.ts` | Puts the drafts in the songs' free slots. `--reserves` adds more. Dry without `--write` | `node apps/show/tools/draft-hooks.ts temp/refined.json --write` |
| `settle.ts` | Starts each song where its draft lands, and moves the ones that start late or early | `node tools/listen/settle.ts temp/refined.json` |
| `lines.ts` | Where every sung sentence starts and ends. Only times are kept | `node tools/listen/lines.ts temp/lines 12` |

**A start with no song leaving** (after a failed Check, a Line's Celebration, or from nothing): add `--from fail,win,silence`, and `--type E4,E7` for some of the quick starts. `criteria.ts` and `judge.ts` see it and ask about a start instead.

**A transition the user copied** in the hook editor (C) is rendered from its text: `node apps/show/tools/render-transitions.ts temp/listen/one --take copied.txt`. The file says where everything happens, so the user's "it cuts here" becomes a second in a clip.

## To change how transitions sound

1. **Render before the change:** `--type R8,D16 --count 16 --seed 5`, or no `--type` for what the show really draws.
2. **Change the engine,** then render the same songs, types and draws with `--like <the old folder>`. Add `--free` to let the new engine draw its own type.
3. **Mark both** with `criteria.ts` and read the worst clips' `worst` and `worst_at`.
4. **Verify on pairs nobody tuned on:** new seeds, `judge.ts --versus`.

## Why the answers can be trusted

- **Calibrated first** (23 December 2026): random spoken words heard right, a sabotaged clip marked 2 of 10 three times out of three, a hidden duplicate recognised.
- **Blind:** it's never told which version is new or what changed, and each pair's order is drawn.
- **It's a judge, not the user.** Marks of single clips move by a point or two. Trust a difference over many clips, and the user's ear over all of it.
- **Read what the renderer printed, errors included.** A hook the prep hasn't seen once kept the Blend out of the renders with only an error line to say so.
