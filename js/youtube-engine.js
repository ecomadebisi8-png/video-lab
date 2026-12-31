/* VideoLab — YouTube engine (isolated: own state, own DOM, no cross-engine calls)
   v1.2.0 architecture:
   - metadata + quality picker: browser → VideoLab API worker (provider router, keys server-side)
   - preview: direct provider URLs play in-card; needsCreate formats build a 360p rendition on demand
     (the built link is cached per quality so the download reuses it and costs no extra credits)
   - download: needsCreate formats → worker POST /api/v1/create → signed link → CORS proxy
     with live tray progress; direct formats → proxy + ffmpeg.wasm mux when video+audio split */
(function () {
  "use strict";
  var S = { url: null, data: null, formats: [], selected: null, needsCreate: false, built: null, nameTouched: false };
  var P = null; // mini player controller

  var $ = function (id) { return document.getElementById(id); };

  // Handle re-download from history page
  var rd = sessionStorage.getItem("vl_history_redownload");
  if (rd) {
    sessionStorage.removeItem("vl_history_redownload");
    try {
      var rdData = JSON.parse(rd);
      if (rdData && rdData.url && rdData.platform === "youtube") {
        setTimeout(function () {
          if ($("yt-url")) {
            $("yt-url").value = rdData.url;
            VL.state.show($("yt-state"), "success", "Loaded from history — hit Inspect.");
          }
        }, 100);
      }
    } catch (e) {}
  }

  function extractId(u) {
    var m = u.match(/[?&]v=([A-Za-z0-9_-]{11})/) || u.match(/youtu\.be\/([A-Za-z0-9_-]{11})/) || u.match(/shorts\/([A-Za-z0-9_-]{11})/);
    return m ? m[1] : null;
  }

  function setBtn(busy, label) {
    var b = $("yt-fetch");
    b.disabled = busy;
    b.textContent = label || (busy ? "Inspecting…" : "Inspect");
  }

  function mountPlayer() {
    if (P) return P;
    P = VL.player.mount({
      videoId: "yt-video",
      previewId: "yt-preview",
      onBuild: function (done, fail) {
        if (S.built) { done(S.built.url); return; } // reuse the link we already built
        VL.state.show($("yt-state"), "loading", "Building a 360p preview rendition (uses a few credits)…");
        VL.api.create(S.url, "360p").then(function (res) {
          S.built = res;
          VL.state.show($("yt-state"), "success", "Preview ready — playing now. Your 360p download will reuse this build (no extra credits).");
          done(res.url);
        }).catch(function (e) {
          VL.state.show($("yt-state"), "error", "Preview build failed: " + (e.message || "unknown"));
          fail();
        });
      }
    });
    return P;
  }

  // a real playlist link has no video id: /playlist?list=..., or list= without v=
  function isPlaylist(u) {
    if (/youtube\.com\/playlist/.test(u) || /music\.youtube\.com\/playlist/.test(u)) return true;
    if (/[?&]v=/.test(u) || /youtu\.be\//.test(u) || /shorts\//.test(u)) return false;
    return /[?&]list=/.test(u);
  }

  function load() {
    var url = $("yt-url").value.trim();
    if (!VL.validators.youtube(url)) {
      VL.state.show($("yt-state"), "error", "That is not a YouTube link. Use youtube.com/watch, youtu.be or /shorts.");
      return;
    }
    if (isPlaylist(url)) {
      // playlist links: honest about what providers can and cannot do today
      $("yt-result").hidden = true;
      VL.state.show($("yt-state"), "loading", "Reading playlist link…");
      VL.api.playlist(url).then(function (d) {
        if (d.status === "success" && d.items && d.items.length) {
          VL.state.show($("yt-state"), "success", "Playlist has " + d.items.length + " items — use the search box below with the playlist title to grab them.");
          var q = document.getElementById("yt-q");
          q.value = url.match(/[?&]list=([^&]+)/) ? "playlist " + url.match(/[?&]list=([^&]+)/)[1] : "";
        } else {
          VL.state.show($("yt-state"), "error", "Playlist links are not listable by any provider yet (verified today). Save yourself the wait: search the artist or channel below and pick the videos you want.");
        }
        document.getElementById("yt-search-card").scrollIntoView({ behavior: "smooth", block: "center" });
      }).catch(function (e) {
        VL.state.show($("yt-state"), "error", "Could not read that playlist: " + (e.message || "unknown"));
      });
      return;
    }
    var id = extractId(url);
    if (!id) {
      VL.state.show($("yt-state"), "error", "Could not read a video ID from that link.");
      return;
    }
    S.url = url;
    S.built = null;
    S.nameTouched = false;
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
    mountPlayer();
    var firstVideo = videos[0];
    if (firstVideo && firstVideo.url) {
      P.setSource(firstVideo.url, d.thumbnail);
      P.label("Preview");
    } else {
      P.clearSource();
      P.setPoster(d.thumbnail || "");
      P.label("Preview 360p (builds)");
    }
    VL.state.show($("yt-state"), "success", S.needsCreate
      ? "Metadata loaded — pick a quality below."
      : "Metadata loaded — pick a format below.");
  }

  function render() {
    var d = S.data;
    $("yt-result").hidden = false;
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
        if (P) {
          if (f.url) P.setSource(f.url);
          else {
            P.clearSource();
            P.setPoster(d.thumbnail || "");
            P.label(f.kind === "video" ? "Preview " + f.tag.toLowerCase() + " (builds)" : "Preview " + f.tag);
          }
        }
      };
      box.appendChild(el);
    });
    syncName();
  }

  function syncName() {
    if (S.nameTouched) return; // the user typed their own name, we never overwrite it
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

    // quality-only format (no url yet): reuse a matching preview build, else ask the worker to build
    if (!f.url) {
      b.textContent = "Building…";
      var build = (S.built && S.built.quality === f.quality)
        ? Promise.resolve(S.built)
        : VL.api.create(S.url, f.quality);
      build.then(function (res) {
        S.built = res;
        b.textContent = "Downloading…";
        VL.state.show($("yt-state"), "loading", "Downloading " + (res.quality || f.quality) + " (" + (res.file_size_str || "…") + ")…");
        var outName = S.nameTouched ? name : (res.filename || name); // respect a custom filename
        return VL.download.save(res.url, outName, {
          title: S.data.title || outName, thumbnail: S.data.thumbnail,
          expected: res.file_size, platform: "youtube", status: "downloading " + (res.quality || f.quality) + "…"
        });
      }).then(function () { done("HD download started — check your browser downloads."); })
        .catch(function (e) { fail(e, "Build/download"); });
      return;
    }

    // provider returned direct URLs (fallback engine): audio is a single file
    if (f.kind === "audio") {
      b.textContent = "Downloading audio…";
      VL.download.save(f.url, name, { title: name, thumbnail: S.data.thumbnail, expected: f.size, platform: "youtube" })
        .then(function () { done("Audio download started — check your browser downloads."); })
        .catch(function (e) { fail(e, "Audio download"); });
      return;
    }

    // direct video-only stream: merge with the best audio via ffmpeg.wasm when possible
    var audio = null;
    for (var i = 0; i < S.formats.length; i++) if (S.formats[i].kind === "audio" && S.formats[i].url) { audio = S.formats[i]; break; }
    if (!audio) {
      b.textContent = "Downloading video…";
      VL.download.save(f.url, name, { title: S.data.title || name, thumbnail: S.data.thumbnail, expected: f.size, platform: "youtube" })
        .then(function () { done("Download started (video only, no audio stream available)."); })
        .catch(function (e) { fail(e, "Video download"); });
      return;
    }

    b.textContent = "Loading muxer…";
    VL.state.show($("yt-state"), "loading", "Downloading video + audio streams through the proxy…");
    var mv = 0, ma = 0, tv = 0, ta = 0;
    var muxId = VL.ui.tray.show({ title: S.data.title || name, thumbnail: S.data.thumbnail, status: "downloading streams…" });
    function combined() {
      VL.ui.tray.update({ loaded: mv + ma, total: (tv + ta) > 0 ? tv + ta : 0, status: "downloading streams…" }, muxId);
    }
    Promise.all([
      VL.download.fetchBlob(f.url, function (p) { mv = p.loaded; tv = p.total; combined(); }, f.size),
      VL.download.fetchBlob(audio.url, function (p) { ma = p.loaded; ta = p.total; combined(); }, audio.size)
    ]).then(function (blobs) {
      b.textContent = "Merging…";
      VL.state.show($("yt-state"), "loading", "Merging video + audio (ffmpeg.wasm)…");
      VL.ui.tray.update({ loaded: tv + ta, total: tv + ta, status: "merging video + audio…" }, muxId);
      return VL.mux.mergeToMp4(blobs[0].blob, blobs[1].blob, audio.quality === "mp3" || audio.ext === "mp3" ? "mp3" : "m4a");
    }).then(function (out) {
      var a = document.createElement("a");
      a.href = URL.createObjectURL(out);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      VL.ui.tray.done(name + " saved", { name: name, size: out.size, platform: "youtube" }, muxId);
      done("HD video download started — check your browser downloads.");
    })
      .catch(function (e) { VL.ui.tray.error(e && e.message ? e.message : "merge failed", muxId); fail(e, "Video merge/download"); });
  }

  /* ---- search + multi-select (v1.3.0) ---- */
  var picks = []; // {id, title, url, duration, thumbnail, author}

  function renderPicks(items) {
    var box = $("yt-results");
    box.innerHTML = "";
    picks = [];
    if (!items.length) {
      box.hidden = true;
      $("yt-pick-bar").hidden = true;
      return;
    }
    items.forEach(function (it) {
      if (!it.url) return;
      picks.push(it);
      var el = document.createElement("label");
      el.className = "pick";
      var safeThumb = it.thumbnail && /^https?:\/\//i.test(it.thumbnail) ? encodeURI(it.thumbnail) : "";
      el.innerHTML =
        '<input type="checkbox" checked>' +
        (safeThumb ? '<img src="' + safeThumb + '" alt="">' : '<span class="pick-noimg">▶</span>') +
        '<span class="pick-main"><span class="pick-title"></span>' +
        '<span class="pick-meta"></span></span>';
      el.querySelector(".pick-title").textContent = it.title || "video";
      var meta = [it.author || "", it.duration ? VL.fmt.duration(it.duration) : ""].filter(Boolean).join(" · ");
      el.querySelector(".pick-meta").textContent = meta;
      var cb = el.querySelector("input");
      cb.onchange = function () { updatePickCount(); };
      box.appendChild(el);
    });
    box.hidden = false;
    $("yt-pick-bar").hidden = false;
    updatePickCount();
  }

  function updatePickCount() {
    var n = Array.from(document.querySelectorAll("#yt-results .pick input:checked")).length;
    $("yt-pick-count").textContent = n + " selected";
    return n;
  }

  function selectedPicks() {
    var nodes = document.querySelectorAll("#yt-results .pick");
    var out = [];
    nodes.forEach(function (el, i) {
      if (el.querySelector("input").checked && picks[i]) out.push(picks[i]);
    });
    return out;
  }

  function runSearch() {
    var q = $("yt-q").value.trim();
    if (!q) {
      VL.state.show($("yt-search-state"), "error", "Type something to search first.");
      return;
    }
    var b = $("yt-search");
    b.disabled = true; b.textContent = "Searching…";
    VL.state.show($("yt-search-state"), "loading", "Searching YouTube…");
    VL.api.search(q, $("yt-filter").value, 25).then(function (d) {
      renderPicks(d.results || []);
      VL.state.show($("yt-search-state"), "success", (d.count || 0) + " results — tick the ones you want.");
    }).catch(function (e) {
      VL.state.show($("yt-search-state"), "error", e.message || "Search failed.");
    }).then(function () { b.disabled = false; b.textContent = "Search"; });
  }

  // download every ticked result as its own queue job (each one resolves + builds itself)
  function downloadSelected() {
    var items = selectedPicks();
    if (!items.length) {
      VL.state.show($("yt-search-state"), "error", "Tick at least one video.");
      return;
    }
    var b = $("yt-download-selected");
    b.disabled = true; b.textContent = "Queueing " + items.length + "…";
    VL.state.show($("yt-search-state"), "loading", "Queueing " + items.length + " videos — watch the tray.");
    var chain = Promise.resolve();
    items.forEach(function (it) {
      chain = chain.then(function () {
        return VL.api.resolve(it.url).then(function (d) {
          // honor the settings default; fall back to a sane mid quality, never the data-saver tier
          var want = VL.settings.get().defaultQuality;
          var quality = want || "720p";
          if (d.formats && d.formats.length && !d.formats.some(function (f) { return f.quality === quality; })) {
            quality = d.formats.filter(function (f) { return f.kind === "video"; }).map(function (f) { return f.quality; })
              .filter(function (q) { return parseInt(q) <= 720; }).pop() || d.formats[0].quality;
          }
          return VL.api.create(it.url, quality).then(function (res) {
            return VL.downloads.enqueue({
              url: res.url, filename: res.filename || (it.title || "video") + ".mp4",
              title: it.title, thumbnail: it.thumbnail, expected: res.file_size,
              platform: "youtube", status: "downloading " + (res.quality || quality) + "…"
            });
          });
        }).catch(function (e) {
          console.warn("pick failed", it.title, e);
        });
      });
    });
    chain.then(function () {
      VL.state.show($("yt-search-state"), "success", items.length + " videos queued — check the tray.");
      b.disabled = false; b.textContent = "Download selected";
    });
  }

  $("yt-fetch").onclick = load;
  $("yt-download").onclick = download;
  $("yt-url").addEventListener("keydown", function (e) { if (e.key === "Enter") load(); });
  $("yt-filename").addEventListener("input", function () { S.nameTouched = true; });
  $("yt-search").onclick = runSearch;
  $("yt-q").addEventListener("keydown", function (e) { if (e.key === "Enter") runSearch(); });
  $("yt-download-selected").onclick = downloadSelected;
  $("yt-paste").onclick = function () {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      VL.state.show($("yt-state"), "error", "Clipboard needs a secure page or a newer browser.");
      return;
    }
    navigator.clipboard.readText().then(function (t) {
      if (t) { $("yt-url").value = t.trim(); VL.state.show($("yt-state"), "success", "Pasted from clipboard — hit Inspect."); }
    }).catch(function () {
      VL.state.show($("yt-state"), "error", "Clipboard permission denied — paste manually.");
    });
  };
})();