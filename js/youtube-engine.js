/* VideoLab — YouTube engine (isolated: own state, own DOM, no cross-engine calls)
   Architecture (verified Dec 14 2026):
   - metadata: browser → Invidious API directly (Access-Control-Allow-Origin: *)
   - streams:   browser → VideoLab API worker proxy → googlevideo.com (Range/206)
   - muxing:    video-only + audio-only streams merged client-side with ffmpeg.wasm */
(function () {
  "use strict";
  var S = { videoId: null, data: null, formats: [], selected: null };

  var $ = function (id) { return document.getElementById(id); };

  // Invidious API instance (CORS-open, no key). Configurable in one place.
  var INV = "https://yt.chocolatemoo53.com";

  function extractId(u) {
    var m = u.match(/[?&]v=([A-Za-z0-9_-]{11})/) || u.match(/youtu\.be\/([A-Za-z0-9_-]{11})/) || u.match(/shorts\/([A-Za-z0-9_-]{11})/);
    return m ? m[1] : null;
  }

  function setBtn(busy, label) {
    var b = $("yt-fetch");
    b.disabled = busy;
    b.textContent = label || (busy ? "Inspecting…" : "Inspect");
  }

  function load() {
    var url = $("yt-url").value.trim();
    if (!VL.validators.youtube(url)) {
      VL.state.show($("yt-state"), "error", "That is not a YouTube link. Use youtube.com/watch, youtu.be or /shorts.");
      return;
    }
    var id = extractId(url);
    if (!id) {
      VL.state.show($("yt-state"), "error", "Could not read a video ID from that link.");
      return;
    }
    S.videoId = id;
    $("yt-result").hidden = true;
    setBtn(true);
    VL.state.show($("yt-state"), "loading", "Fetching video metadata from the Invidious API…");

    fetch(INV + "/api/v1/videos/" + id, { headers: { "Accept": "application/json" } })
      .then(function (r) {
        if (!r.ok) throw new Error("Metadata API returned HTTP " + r.status);
        return r.json();
      })
      .then(function (j) { normalize(j); })
      .catch(function (err) {
        VL.state.show($("yt-state"), "error", (err.message || "Metadata fetch failed") + " — the public metadata API may be down; retry in a minute.");
      })
      .then(function () { setBtn(false); });
  }

  function normalize(j) {
    var videos = [], audios = [];
    (j.adaptiveFormats || []).forEach(function (f) {
      var t = String(f.type || "");
      if (!f.url) return;
      if (t.indexOf("video") === 0 && !/av01|vp9/.test(t)) {
        videos.push({ kind: "video", label: f.qualityLabel || "video", encoding: f.encoding || "h264", bitrate: f.bitrate || 0, url: f.url });
      } else if (t.indexOf("audio") === 0) {
        audios.push({ kind: "audio", label: f.encoding === "opus" ? "Audio · webm/opus" : "Audio · m4a/aac", encoding: f.encoding || "aac", bitrate: f.bitrate || 0, url: f.url, ext: f.encoding === "opus" ? ".webm" : ".m4a" });
      }
    });
    var bestV = {};
    videos.forEach(function (f) { if (!bestV[f.label] || f.bitrate > bestV[f.label].bitrate) bestV[f.label] = f; });
    var seenA = {};
    audios = audios.filter(function (f) { if (seenA[f.encoding]) return false; seenA[f.encoding] = 1; return true; });

    S.formats = Object.keys(bestV).map(function (k) { return bestV[k]; })
      .sort(function (a, b) { return b.bitrate - a.bitrate; })
      .concat(audios.sort(function (a, b) { return b.bitrate - a.bitrate; }));

    S.data = {
      title: j.title || "YouTube video",
      author: j.author || "",
      duration: j.lengthSeconds || null,
      views: j.viewCount || null,
      thumbnail: (j.videoThumbnails && j.videoThumbnails[0] && j.videoThumbnails[0].url) || ("https://i.ytimg.com/vi/" + S.videoId + "/hqdefault.jpg")
    };
    S.selected = S.formats[0] || null;
    render();
    VL.state.show($("yt-state"), "success", "Metadata loaded — pick a quality below.");
  }

  function render() {
    var d = S.data;
    $("yt-result").hidden = false;
    $("yt-thumb").src = d.thumbnail || "";
    $("yt-title").textContent = d.title;
    $("yt-meta").innerHTML = "";
    if (d.duration) $("yt-meta").appendChild(VL.ui.badge(VL.fmt.duration(d.duration), "good"));
    if (d.author) $("yt-meta").appendChild(VL.ui.badge("by " + d.author));
    if (d.views) $("yt-meta").appendChild(VL.ui.badge(d.views.toLocaleString() + " views"));
    $("yt-meta").appendChild(VL.ui.badge(S.formats.length + " streams"));

    var box = $("yt-formats");
    box.innerHTML = "";
    if (!S.formats.length) {
      box.innerHTML = '<p class="hint">No downloadable streams on this video.</p>';
      return;
    }
    S.formats.forEach(function (f) {
      var el = document.createElement("div");
      el.className = "fmt" + (S.selected === f ? " selected" : "");
      el.innerHTML = '<span class="fmt-tag"></span><span class="fmt-note"></span>';
      el.querySelector(".fmt-tag").textContent = f.kind === "video" ? f.label : "Audio";
      var note = f.kind === "video"
        ? (f.bitrate ? Math.round(f.bitrate / 1000) + " kbps · " : "") + f.encoding + " (merged with audio)"
        : f.label + (f.bitrate ? " · " + Math.round(f.bitrate / 1000) + " kbps" : "");
      el.querySelector(".fmt-note").textContent = note;
      el.onclick = function () {
        S.selected = f;
        box.querySelectorAll(".fmt").forEach(function (n) { n.classList.remove("selected"); });
        el.classList.add("selected");
        syncName();
      };
      box.appendChild(el);
    });
    syncName();
  }

  function syncName() {
    var base = (S.data && S.data.title ? S.data.title : "video").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 80);
    var ext = S.selected && S.selected.kind === "audio" ? (S.selected.ext || ".m4a") : ".mp4";
    $("yt-filename").value = base + ext;
  }

  function download() {
    if (!S.selected) return;
    var f = S.selected;
    var name = $("yt-filename").value.trim() || "video.mp4";
    var b = $("yt-download");
    b.disabled = true;

    function done(msg) {
      VL.state.show($("yt-state"), "success", msg);
      b.disabled = false; b.textContent = "Download";
    }
    function fail(e, what) {
      VL.state.show($("yt-state"), "error", what + " failed: " + (e && e.message ? e.message : "unknown"));
      b.disabled = false; b.textContent = "Download";
    }

    if (f.kind === "audio") {
      b.textContent = "Downloading audio…";
      VL.download.save(f.url, name).then(function () { done("Audio download started — check your browser downloads."); })
        .catch(function (e) { fail(e, "Audio download"); });
      return;
    }

    // video: fetch video + best audio through the worker proxy, merge with ffmpeg.wasm
    var audio = null;
    for (var i = 0; i < S.formats.length; i++) if (S.formats[i].kind === "audio") { audio = S.formats[i]; break; }
    if (!audio) {
      b.textContent = "Downloading video…";
      VL.download.save(f.url, name).then(function () { done("Download started (video only, no audio stream available)."); })
        .catch(function (e) { fail(e, "Video download"); });
      return;
    }

    b.textContent = "Loading muxer…";
    VL.state.show($("yt-state"), "loading", "Downloading video + audio streams through the proxy…");
    Promise.all([
      fetch(VL.api.proxyUrl(f.url)).then(function (r) { if (!r.ok) throw new Error("video stream HTTP " + r.status); return r.blob(); }),
      fetch(VL.api.proxyUrl(audio.url)).then(function (r) { if (!r.ok) throw new Error("audio stream HTTP " + r.status); return r.blob(); })
    ]).then(function (blobs) {
      b.textContent = "Merging…";
      VL.state.show($("yt-state"), "loading", "Merging video + audio (ffmpeg.wasm)…");
      return VL.mux.mergeToMp4(blobs[0], blobs[1], audio.encoding === "opus" ? "webm" : "m4a");
    }).then(function (out) {
      return VL.download.save(URL.createObjectURL(out), name);
    }).then(function () { done("HD video download started — check your browser downloads."); })
      .catch(function (e) { fail(e, "Video merge/download"); });
  }

  $("yt-fetch").onclick = load;
  $("yt-download").onclick = download;
  $("yt-url").addEventListener("keydown", function (e) { if (e.key === "Enter") load(); });
})();