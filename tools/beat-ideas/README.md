# Beat ideas: prototype, not for merging

Throwaway code behind `?demo=proto&idea=<name>` on the projector and player pages, and the tools that film it: beat-synced
motion proposals for the user to pick from. What gets approved is built again as features (ANIMATIONS.md, CSS loops on the
shared pulse); nothing here ships.

- `apps/stage/proto/`, `apps/player/proto/`: the ideas, each a frame function of the beat; `beat.ts` reads the clip's grid from the URL.
- `audio.py`: the clips' sound and grids from the prepared songs. `clips.mjs` (`record.mjs`, `clock.js`): films a page frame by
  frame on a clock it steps itself, so a busy machine drops no frame. `check.py`: the drawn motion against the beats.
  `page.sh`: today's screen beside the idea.

```sh
node apps/show/relay/server.ts --port 5206
python tools/beat-ideas/audio.py temp/beat-ideas/work/audio <folder with intro/ and celebration/>
QUINA_MEDIA=<sponsors' uploads> node tools/beat-ideas/clips.mjs --draft landing trio:today
```
