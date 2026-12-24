# Introduction page demo clips

The three short clips on `/intro` live in this folder and are not built into the site image. The introduction page builds GitHub raw URLs for them with `web/src/demoMedia.ts`, so the files follow the `develop` branch.

| File | Shows |
|---|---|
| `practice.mp4` | Practice: open the Ode to Joy demo from the library on `/midi`, listen on the song page, play six notes in 「學（等待）」 (learn, wait mode) on the full-screen staff, then pause |
| `search.mp4` | Search: type a title, filter to 「有 MIDI 連結」 (has a MIDI link), open a video with its MIDI and download links |
| `transcribe.mp4` | Audio to MIDI: drop an audio file on 「選音檔」 (choose audio), get 「結果」 (result), play it with the original audio |

Each `.jpg` with the same name is the poster frame shown before playback. To update a clip, overwrite these files and merge into `develop`; the site does not need a redeploy. GitHub raw serves mp4 as `application/octet-stream`, so the page downloads the whole file and plays it as `video/mp4`.

## Re-recording

`pnpm --filter ./web demo:record` records all three clips with Playwright (960×540, dark theme) and encodes them here as H.264 mp4 (24 fps, no audio) plus the poster jpg. It needs `ffmpeg` on `PATH` (or set `FFMPEG` to its path).

- `web/demo/record.demo.ts` drives the pages and notes which parts of each recording to keep; `web/demo/encode.mjs` cuts and encodes them. The raw recordings go to `web/demo/out/` (ignored by git).
- The search clip uses real results: `/api` requests are forwarded to `DEMO_API` (default: the public demo site), and `/api/track` is not sent. The YouTube player is shown as the video's thumbnail, because the embedded player does not play in the recording browser.
- The practice clip follows the piano practice flow (library, song page, full-screen practice, pause menu) and plays the on-screen keyboard.
- The transcription clip runs Basic Pitch on a synthesized piano recording of Ode to Joy.
- Re-record one clip with `pnpm --filter ./web exec playwright test -c demo/playwright.config.ts -g search`, then `node demo/encode.mjs search` from `web/`.
