/* VideoLab — Generic engine (direct links, other-API platforms, local files) — isolated */
(function () {
  "use strict";
  var S = { mode: "video", data: null, localFile: null, localURL: null, P: null };
  var $ = function (id) { return document.getElementById(id); };

  // Handle re-download from history page
  var rd = sessionStorage.getItem("vl_history_redownload");
  if (rd) {
    sessionStorage.removeItem("vl_history_redownload");
    try {
      var rdData = JSON.parse(rd);
      if (rdData && rdData.url) {
        var plat = rdData.platform || "other";
        var targetTab = "tab-api";
        var inputEl = "ot-api-url";
        if (plat === "link") { targetTab = "tab-link"; inputEl = "ot-url"; }
        else if (plat === "local") { targetTab = "tab-local"; }
        else if (["youtube", "meta"].includes(plat)) { /* handled by their engines */ }
        if (targetTab && document.getElementById(targetTab)) {
          document.querySelector('.tab[data-tab="' + targetTab.replace("tab-", "") + '"]').click();
          setTimeout(function () {
            if ($(inputEl)) {
              $(inputEl).value = rdData.url;
              VL.state.show($("ot-state"), "success", "Loaded from history — hit Inspect.");
            }
          }, 100);
        }
      }
    } catch (e) {}
  }

  // ---- tabs ----
  document.querySelectorAll(".tab").forEach(function (t) {
    t.onclick = function () {
      document.querySelectorAll(".tab").forEach(function (n) { n.classList.remove("active"); });
      document.querySelectorAll(".tab-pane").forEach(function (n) { n.classList.remove("active"); });
      t.classList.add("active");
      $("tab-" + t.dataset.tab).classList.add("active");
    };
  });

  function mountResult(d) {
    S.data = d;
    $("ot-result").hidden = false;
    if (!S.P) S.P = VL.player.mount({ videoId: "ot-video", previewId: "ot-preview" });
    var firstUrl = (d.formats && d.formats.length && d.formats[0].url) || d.url;
    if (firstUrl) S.P.setSource(firstUrl, d.thumbnail || "");
    else S.P.clearSource();
    $("ot-title").textContent = d.title || d.filename || "video";
    $("ot-meta").innerHTML = "";
    if (d.duration) $("ot-meta").appendChild(VL.ui.badge(VL.fmt.duration(d.duration), "good"));
    if (d.size) $("ot-meta").appendChild(VL.ui.badge(VL.fmt.bytes(d.size)));
    if (d.resolution) $("ot-meta").appendChild(VL.ui.badge(d.resolution));
    var box = $("ot-formats");
    box.innerHTML = "";
    var fmts = d.formats && d.formats.length ? d.formats : [{ tag: "Original", note: d.size ? VL.fmt.bytes(d.size) : "as provided", mode: "video", url: d.url }];
    fmts.forEach(function (f) {
      var el = document.createElement("div");
      el.className = "fmt" + (S.mode === (f.mode || "video") ? " selected" : "");
      el.innerHTML = '<span class="fmt-tag"></span><span class="fmt-note"></span>';
      el.querySelector(".fmt-tag").textContent = f.tag || f.resolution || "Video";
      el.querySelector(".fmt-note").textContent = f.note || "";
      el.onclick = function () {
        S.mode = f.mode || "video"; S.data.url = f.url;
        box.querySelectorAll(".fmt").forEach(function (n) { n.classList.remove("selected"); });
        el.classList.add("selected");
        if (S.P && f.url) S.P.setSource(f.url);
      };
      box.appendChild(el);
    });
    $("ot-filename").value = (d.filename || d.title || "video").replace(/[\\/:*?"<>|]+/g, "_");
  }

  $("ot-download").onclick = function () {
    var name = $("ot-filename").value.trim() || "video";
    var b = $("ot-download");
    if (!S.data || !S.data.url) { // no successful inspect yet (or it failed)
      VL.state.show($("ot-state"), "error", "Inspect a link first — the download needs metadata from a working resolve.");
      return;
    }
    b.disabled = true; b.textContent = "Preparing…";
    var plat = /^(blob:|data:)/.test(S.data.url) ? "local" : (S.fromApi ? "other" : "link");
    VL.download.save(S.data.url, name, { title: S.data.title || name, thumbnail: S.data.thumbnail, platform: plat })
      .then(function () { VL.state.show($("ot-state"), "success", "Download started — check your browser downloads."); })
      .catch(function (e) { VL.state.show($("ot-state"), "error", "Download failed: " + (e.message || "unknown error") + (e.cors ? " (host blocks browsers — use another link)" : "")); })
      .finally(function () { b.disabled = false; b.textContent = "Download"; });
  };

// ---- direct link mode ----
  function loadDirect() {
    S.fromApi = false;
    var url = $("ot-url").value.trim();
    if (!/^https?:\/\//i.test(url)) {
      VL.state.show($("ot-state"), "error", "Paste a full http(s) link.");
      return;
    }
    var b = $("ot-fetch");
    b.disabled = true; b.textContent = "Inspecting…";
    $("ot-result").hidden = true;
    VL.state.show($("ot-state"), "loading", "Probing link headers…");
    VL.meta.probe(VL.api.proxyUrl(url)).then(function (info) {
      return VL.meta.scanVideo(url).then(function (v) {
        return VL.meta.capture(v.el).then(function (thumb) {
          mountResult({
            url: url,
            title: decodeURIComponent(url.split("/").pop().split("?")[0]) || "video",
            filename: url.split("/").pop().split("?")[0] || "video.mp4",
            size: info.size || v.size || null,
            duration: v.duration,
            resolution: v.resolution,
            thumbnail: thumb
          });
          VL.state.show($("ot-state"), "success", "Link analyzed — metadata below.");
        });
      });
    }).catch(function (err) {
      VL.state.show($("ot-state"), "error", err.message || "Probe failed." + (err.cors ? " This host blocks browser fetches (CORS)." : ""));
    }).finally(function () { b.disabled = false; b.textContent = "Inspect"; });
  }

  // ---- local file mode ----
  function loadLocal(file) {
    S.fromApi = false;
    if (!file) return;
    S.localFile = file;
    if (S.localURL) URL.revokeObjectURL(S.localURL);
    S.localURL = URL.createObjectURL(file);
    VL.state.show($("ot-state"), "loading", "Reading file metadata…");
    $("ot-result").hidden = true;
    VL.meta.scanVideo(S.localURL).then(function (v) {
      return VL.meta.capture(v.el).then(function (thumb) {
        mountResult({
          url: S.localURL,
          title: file.name,
          filename: file.name,
          size: file.size,
          duration: v.duration,
          resolution: v.resolution,
          thumbnail: thumb
        });
        VL.state.show($("ot-state"), "success", "Local file analyzed — nothing left your device.");
      });
    }).catch(function (err) {
      VL.state.show($("ot-state"), "error", err.message || "Cannot read this video file.");
    });
  }

  // ---- API mode (tiktok / x / others via endpoint) ----
  function loadApi() {
    S.fromApi = true;
    var raw = $("ot-api-url").value.trim();
    var urls = raw.split(/[\s,]+/).filter(function (u) { return /^https?:\/\//i.test(u); });
    if (!urls.length) {
      VL.state.show($("ot-state"), "error", "Paste a full link (or several, one per line).");
      return;
    }
    var b = $("ot-api-fetch");
    b.disabled = true; b.textContent = "Inspecting…";
    $("ot-result").hidden = true;
    // one link: the classic rich result card
    if (urls.length === 1) {
      var url = urls[0];
      VL.state.show($("ot-state"), "loading", "Fetching metadata from the resolve API…");
      VL.api.resolve(url).then(function (d) {
        if (!d.url && d.needsCreate) {
          VL.state.show($("ot-state"), "error", "This link needs the YouTube engine (youtube.html) — it builds renditions there.");
          return;
        }
        mountResult(d);
        VL.state.show($("ot-state"), "success", "Metadata loaded.");
      }).catch(function (err) {
        VL.state.show($("ot-state"), "error", err.message || "Resolve failed (platform may be unsupported by the API).");
      }).finally(function () { b.disabled = false; b.textContent = "Inspect"; });
      return;
    }
    // many links: queue them all through the manager, then report
    VL.state.show($("ot-state"), "loading", "Queueing " + urls.length + " links — watch the tray…");
    var chain = Promise.resolve();
    var queued = 0, skipped = 0;
    urls.forEach(function (u) {
      chain = chain.then(function () {
        return VL.api.resolve(u).then(function (d) {
          var target = (d.formats && d.formats.length && d.formats[0].url) || d.url;
          if (!target) { skipped++; return; } // e.g. YouTube links: they build renditions in the YouTube engine
          queued++;
          return VL.downloads.enqueue({
            url: target, filename: (d.filename || d.title || "video").replace(/[\\/:*?"<>|]+/g, "_"),
            title: d.title || target, thumbnail: d.thumbnail, expected: d.size,
            platform: "other", status: "downloading…"
          });
        }).catch(function (e) { skipped++; console.warn("multi-link failed", u, e); });
      });
    });
    chain.then(function () {
      var msg = queued + " of " + urls.length + " links queued — check the tray.";
      if (skipped) msg += " " + skipped + " skipped (YouTube links belong in the YouTube engine, some providers refuse a link).";
      VL.state.show($("ot-state"), "success", msg);
    }).finally(function () { b.disabled = false; b.textContent = "Inspect"; });
  }

  $("ot-fetch").onclick = loadDirect;
  $("ot-api-fetch").onclick = loadApi;
  $("ot-paste").onclick = function () {
    if (!navigator.clipboard || !navigator.clipboard.readText) {
      VL.state.show($("ot-state"), "error", "Clipboard needs a secure page or a newer browser.");
      return;
    }
    navigator.clipboard.readText().then(function (t) {
      if (t) { $("ot-api-url").value = t.trim(); VL.state.show($("ot-state"), "success", "Pasted — one link inspects, several queue."); }
    }).catch(function () {
      VL.state.show($("ot-state"), "error", "Clipboard permission denied — paste manually.");
    });
  };
  $("ot-url").addEventListener("keydown", function (e) { if (e.key === "Enter") loadDirect(); });
  $("ot-api-url").addEventListener("keydown", function (e) { if (e.key === "Enter") loadApi(); });
  $("ot-file").addEventListener("change", function (e) { loadLocal(e.target.files[0]); });

  var dz = $("ot-drop");
  ["dragenter", "dragover"].forEach(function (ev) {
    dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add("over"); });
  });
  ["dragleave", "drop"].forEach(function (ev) {
    dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove("over"); });
  });
  dz.addEventListener("drop", function (e) {
    var f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f && f.type.indexOf("video") === 0) loadLocal(f);
    else VL.state.show($("ot-state"), "error", "Drop a video file (mp4, webm, mov…).");
  });
})();