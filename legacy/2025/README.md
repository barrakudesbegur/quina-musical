# Quina Musical 2025

This is the [2025 edition](https://github.com/barrakudesbegur/quina-musical/releases/tag/2025). For the current show, use the [project README](../../README.md).

The React client displayed the current song, history and round on the big screen and on phones. Presenters could pick a song, undo it, change rounds and control playback with the keyboard, media keys or a Wii remote. Admin included a stopwatch, a song start editor, a card checker and a chart of how many songs each card still needed.

## Run the old app

This directory has its own npm workspaces and lockfile. Run these commands from here.

```sh
npm ci
npm run dev
```

Use `npm run build` then `npm start` for the built version. Each command also has a single-workspace form, such as `npm run dev:client`, `npm run build:server` or `npm run start:server`. Keep local JSON data in `server/db/local/` private.

The 2025 deployment used GitHub Pages for `client/dist/`, a separate server on a VPS and numbered audio files in S3. To reproduce that layout, set `VITE_API_URL` to your own server before running `npm run build:client`. Build the backend with `npm run build:server` and run it with `npm run start:server`. Supply your own audio.

[Issue #27](https://github.com/barrakudesbegur/quina-musical/issues/27) tracks ideas carried over from this version.
