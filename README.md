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
| `others.html` + `js/others-engine.js` | Generic engine: direct links, TikTok/X via API, local files |
| `css/shared.css` | One design system (CSS variables, components, responsive) |
| `js/shared.js` | Shared utilities only: chrome injection, state helpers, formatters, URL validators, API caller, blob downloader, metadata probers |

## How each source works

**Local files** (Others → Local file tab) — the file never leaves your device. Metadata is read with the File API + `<video>` element; the preview frame is captured with `<canvas>`.

**Direct links** (Others → Direct link tab) — the page `HEAD`-fetches the URL for size/type, loads it as a `<video>` for duration/resolution, and captures a thumbnail frame. If the host does not send CORS headers, the browser blocks it and the page shows a clear error. No way around this from a static site — use a host that allows CORS, or the local file tab.

**YouTube / Meta / TikTok / X** — these platforms block direct browser access (and published videos are protected), so those pages talk to a **Cobalt-class resolve API**:

1. Page POSTs the URL to the API endpoint
2. API returns the metadata (title, filename, direct media URL, thumbnail where available)
3. Page shows the result + filename editor + quality picker
4. Download fetches the API-provided URL as a blob and saves it under your filename

## API setup (read this — verified Dec 14 2026)

The endpoint is configurable and stored in your browser (`localStorage`, key `vl_api_endpoint`).

**Reality check (tested today):** the keyless public cobalt instance era is over. Every currently-listed public instance (cobalt.directory, checked Dec 14 2026) now answers `error.api.auth.jwt.missing` — the community instances got scraped to death by bad actors (see [kwiat/instances on Codeberg](https://codeberg.org/kwiat/instances)). So:

**Option A — self-host cobalt (recommended, ~2 minutes with Docker):**
```bash
docker run -d -p 9000:9000 --name cobalt ghcr.io/imputnet/cobalt:latest
```
Then point the app at it (console on any engine page):
```js
VL.api.setEndpoint("http://localhost:9000/");   // or http://your-server:9000/
```
Running from source with Node also works: clone [imputnet/cobalt](https://github.com/imputnet/cobalt), `pnpm install && pnpm build && pnpm start`.

**Option B — use the hosted cobalt.tools API** with your own API key/JWT (request access via the cobalt project).

**Option C — skip the API engines for now:** the *Everything Else* page's **local file** and **direct link** modes need NO API and work 100% in the browser. YouTube/Meta engines show a clear error until a working endpoint is set — that's by design, not a bug. 🔒

**Later upgrade (optional):** proxy the same calls through your own backend (e.g. the Universal API Server). The engines only call `VL.api.resolve(url, opts)`, so swapping the endpoint is the only change needed.

**Later upgrade (optional):** proxy the same calls through your own backend (e.g. the Universal API Server) to avoid public instance limits. The engines only call `VL.api.resolve(url, opts)`, so swapping the endpoint is the only change needed.

## Adding a new platform

1. Copy `youtube.html` → `newplat.html`, rename ids (`yt-` → `np-`)
2. Copy `js/youtube-engine.js` → `js/newplat-engine.js`, update the id prefixes and the validator
3. Add a hub card in `index.html` + a nav entry in `VL.ui.chrome()` inside `js/shared.js`

Engines must stay isolated: no shared state, no cross-engine calls. Shared code goes in `js/shared.js` only.

## Run locally

Any static server works (Pages is the same thing):

```bash
cd video-lab
python -m http.server 8000
# open http://localhost:8000
```

## Requirements

Any modern browser. No API keys for the default configuration.