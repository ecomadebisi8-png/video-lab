/* VideoLab — YouTube engine (isolated: own state, own DOM, no cross-engine calls)
   v1.1.0 architecture:
   - metadata + quality picker: browser → VideoLab API worker (provider router, keys server-side)
   - download: if the provider returns ready URLs → proxy + (video-only? ffmpeg.wasm mux with audio)
               if the provider needs a build step (needsCreate, e.g. saveapi.org) → worker
               POST /api/v1/create returns a signed link, streamed through the CORS proxy */
(function () {
  "use strict";
  var S = { url: null, data: null, formats: [], selected: null, needsCreate: false };

  var $ = function (id) { return document.getElementById(id); };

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
    S.url = url;
    $("yt-result").hidden = true;
    setBtn(true);
    VL.state.show($("yt-state"), "loading", "Fetching video metadata from the VideoLab API…");

    VL.api.resolve(url).then(function (d) { normalize(d); })
      .catch(function (err) {
        VL.state.show($("yt-state"), "error", (err.message || "Resolve failed.") + " — the provider may be rate limited right now; retry in a minute.");
      })
      .then(function () { setBtn(false); });
  }

  function normalize(d) {
    var videos = [], audios = [];
    (d.formats || []).forEach(function (f) {
      var entry = {
        kind: f.kind === "audio" ? "audio" : "video",
        tag: f.tag || (f.kind === "audio" ? "Audio" : "Video"),
        note: f.note || "",
        url: f.url || null,
        quality: f.quality || null,
        ext: f.ext || null
      };
      if (entry.kind === "audio") audios.push(entry);
      else videos.push(entry);
    });
    if (!videos.length && !audios.length) {
      throw new Error("No downloadable streams on this video.");
    }
    S.formats = videos.concat(audios);
    S.data = {
      title: d.title || "video",
      author: d.author || "",
      duration: d.duration || null,
      thumbnail: d.thumbnail || "",
      needsCreate: d.needsCreate !== false
    };
    S.needsCreate = S.data.needsCreate && !S.formats.some(function (f) { return !!f.url; });
    S.selected = S.formats[0] || null;
    render();
    VL.state.show($("yt-state"), "success", S.data.needsCreate
      ? "Metadata loaded — pick a quality below."
      : "Metadata loaded — pick a format below.");
  }

  function render() {
    var d = S.data;
    $("yt-result").hidden = false;
    $("yt-thumb").src = d.thumbnail || "";
    $("yt-title").textContent = d.title;
    $("yt-meta").innerHTML = "";
    if (d.duration) $("yt-meta").appendChild(VL.ui.badge(VL.fmt.duration(d.duration), "good"));
    if (d.author) $("yt-meta").appendChild(VL.ui.badge("by " + d.author));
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
      el.querySelector(".fmt-tag").textContent = f.kind === "video" ? f.tag : "Audio";
      var note = f.note;
      if (f.kind === "video" && S.needsCreate) note = (note ? note + " · " : "") + "built server-side";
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
    var isAudio = S.selected && S.selected.kind === "audio";
    var ext = isAudio ? (S.selected.quality === "mp3" ? ".mp3" : ".m4a") : ".mp4";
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

    // quality-only format (no url yet): ask the worker to build the rendition
    if (!f.url) {
      b.textContent = "Building…";
      VL.state.show($("yt-state"), "loading", "Building your rendition server-side…");
      VL.api.create(S.url, f.quality).then(function (res) {
        b.textContent = "Downloading…";
        VL.state.show($("yt-state"), "loading", "Downloading " + (res.quality || f.quality) + " (" + (res.file_size_str || "…") + ")…");
        return VL.download.save(res.url, res.filename || name, {
          title: S.data.title || name, thumbnail: S.data.thumbnail,
          expected: res.file_size, platform: "youtube", status: "downloading " + (res.quality || f.quality) + "…"
        });
      }).then(function () { done("HD download started — check your browser downloads."); })
        .catch(function (e) { fail(e, "Build/download"); });
      return;
    }

    // provider returned direct URLs (fallback engine): audio is a single file
    if (f.kind === "audio") {
      b.textContent = "Downloading audio…";
      VL.download.save(f.url, name, { title: name, thumbnail: S.data.thumbnail, expected: f.size })
        .then(function () { done("Audio download started — check your browser downloads."); })
        .catch(function (e) { fail(e, "Audio download"); });
      return;
    }

    // direct video-only stream: merge with the best audio via ffmpeg.wasm when possible
    var audio = null;
    for (var i = 0; i < S.formats.length; i++) if (S.formats[i].kind === "audio" && S.formats[i].url) { audio = S.formats[i]; break; }
    if (!audio) {
      b.textContent = "Downloading video…";
      VL.download.save(f.url, name, { title: S.data.title || name, thumbnail: S.data.thumbnail, expected: f.size })
        .then(function () { done("Download started (video only, no audio stream available)."); })
        .catch(function (e) { fail(e, "Video download"); });
      return;
    }

    b.textContent = "Loading muxer…";
    VL.state.show($("yt-state"), "loading", "Downloading video + audio streams through the proxy…");
    var mv = 0, ma = 0, tv = 0, ta = 0;
    function combined() {
      var loaded = mv + ma, total = tv + ta;
      VL.ui.tray.update({ loaded: loaded, total: total > 0 ? total : 0, status: "downloading streams…" });
    }
    VL.ui.tray.show({ title: S.data.title || name, thumbnail: S.data.thumbnail, status: "downloading streams…" });
    Promise.all([
      VL.download.fetchBlob(f.url, function (p) { mv = p.loaded; tv = p.total; combined(); }, f.size),
      VL.download.fetchBlob(audio.url, function (p) { ma = p.loaded; ta = p.total; combined(); }, audio.size)
    ]).then(function (blobs) {
      b.textContent = "Merging…";
      VL.state.show($("yt-state"), "loading", "Merging video + audio (ffmpeg.wasm)…");
      VL.ui.tray.update({ loaded: tv + ta, total: tv + ta, status: "merging video + audio…" });
      return VL.mux.mergeToMp4(blobs[0].blob, blobs[1].blob, audio.quality === "mp3" || audio.ext === "mp3" ? "mp3" : "m4a");
    }).then(function (out) {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(out);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      VL.ui.tray.done(name + " saved", { name: name, size: out.size, platform: "youtube" });
      done("HD video download started — check your browser downloads.");
    })
      .catch(function (e) { fail(e, "Video merge/download"); });
  }

  $("yt-fetch").onclick = load;
  $("yt-download").onclick = download;
  $("yt-url").addEventListener("keydown", function (e) { if (e.key === "Enter") load(); });
})();