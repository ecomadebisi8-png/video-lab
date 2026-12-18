# VideoLab 🎬

A modular, multi-page video downloader web app. Hub-and-spoke architecture: one landing hub, one **isolated engine** per platform, one shared design system.

Built by Temiloluwa. Vanilla HTML/CSS/JS — zero build step, zero dependencies.

## Live

`https://ecomadebisi8-png.github.io/video-lab/`

## Pages (engines are strictly isolated)

| File | Role |
|---|---|
| `index.html` | Hub — navigation cards only, no download logic |
| `youtube.html` + `js/youtube-engine.js` | YouTube engine (videos, Shorts, audio-only) |
| `facebook.html` + `js/facebook-engine.js` | Meta engine (Facebook + Instagram) |
| `others.html` + `js/others-engine.js` | Generic engine: direct links, TikTok/X and other platforms via the API, local files |
| `css/shared.css` | One design system (CSS variables, components, responsive) |
| `js/shared.js` | Shared utilities only: chrome injection, state helpers, formatters, URL validators, API caller (resolve + create), blob downloader, metadata probers |

## How each source works

**Local files** (Others → Local file tab) — the file never leaves your device. Metadata is read with the File API + `<video>` element; the preview frame is captured with `<canvas>`.

**Direct links** (Others → Direct link tab) — metadata is probed through the VideoLab API proxy (CORS-safe, Range/206 for seeking), the file is streamed through the same proxy, so hosts that block browsers no longer break the download.

**YouTube / Meta / TikTok / X** — all engine pages talk to the **VideoLab API worker** (`https://video-lab-api.ecomadebisi8-94e.workers.dev`), which routes each link to a configured download provider (saveapi.org → InterAPI → SaverAPI, with automatic fallback). API keys live as Cloudflare worker secrets and never reach the browser:

1. Page calls `VL.api.resolve(url)` → the worker detects the platform, resolves it, and returns one normalized JSON shape (title, thumbnail, duration, and a formats picker)
2. YouTube returns a quality picker (144p–1080p + audio) marked `needsCreate`; on Download the page calls `VL.api.create(url, quality)` and the worker builds the rendition and returns a signed link
3. Every byte (direct provider URLs and built renditions) is streamed back through the worker's CORS proxy

**Live download tray (a real queue):** downloads run in parallel and each gets its own card with thumbnail, title, percentage (0 → 100), MB / total, live speed, plus **pause**, **resume** and **cancel** buttons. Pause cancels the stream cleanly; resume continues from the exact byte with an HTTP Range request when the source supports it (TikTok, Meta CDNs, direct links), and honestly restarts from zero when it does not (YouTube builds stream from saveapi's tunnel, which has no Range support). A floating button reopens the tray when hidden while jobs run. After a save, a **Recent downloads** list (last 5, `localStorage`) stays in the tray with extension chip, size and relative time.

**Mini player:** every result card has a player next to the metadata. TikTok/Meta and direct links play instantly (streamed through the CORS proxy). YouTube shows the thumbnail with a **Preview 360p (builds)** button that builds a low-quality rendition on demand, and your later 360p download reuses that same build, so previewing costs nothing extra.

No endpoint configuration is needed in the browser anymore — the default is the live worker. (Power users can still point `vl_api_endpoint` at their own cobalt-class instance via `VL.api.setEndpoint()`.)

**If a provider is down:** the worker fails over automatically (401/402/403/429/5xx → next provider). Content that genuinely cannot be fetched (private, deleted, login-walled) returns a clear message instead of a scary error.

## Adding a new platform

1. Copy `youtube.html` → `newplat.html`, rename ids (`yt-` → `np-`)
2. Copy `js/youtube-engine.js` → `js/newplat-engine.js`, update the id prefixes and the validator
3. Add a hub card in `index.html` + a nav entry in `VL.ui.chrome()` inside `js/shared.js`

Engines must stay isolated: no shared state, no cross-engine calls. Shared code goes in `js/shared.js` only.

## Backend

The worker that powers every API engine: [video-lab-api](https://github.com/ecomadebisi8-png/video-lab-api) — Hono + TypeScript on Cloudflare Workers, free-tier, MIT. Live tests: `node tests/test-v1.mjs` (59 live checks: real resolves, cache semantics, search, playlist state, build cache, private-target refusals).

## Search, multi-select and multi-link (v1.3.0)

- **YouTube search** on the YouTube engine: type a term, pick a filter (videos / music / shorts / live), tick the ones you want, hit **Download selected**. Each one queues as its own job with the tray's pause/resume and progress
- **Multi-link paste** in Others → API tab: paste several links (one per line) and they all queue through the tray
- **Playlist links are honest**: no provider lists playlist items from a URL today (verified against saveapi.org: `INVALID_URL`), so the YouTube engine says so plainly and points you at search instead of hanging
- **Settings** on the hub: default quality, audio format, provider order (Auto / saveapi / InterAPI / SaverAPI) and the API endpoint for power users
- **ETA** appears in the tray from the measured speed ("~40s left"), and finished files offer the **mobile share sheet**
- **PWA**: the site installs to a phone home screen and the hub opens offline (manifest + service worker shell)

## Run locally

Any static server works (Pages is the same thing):

```bash
cd video-lab
python -m http.server 8000
# open http://localhost:8000
```

## Requirements

Any modern browser. No API keys in the browser — provider keys stay server-side on the worker.