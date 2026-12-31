/* VideoLab — Meta engine (Facebook + Instagram) — isolated
   v1.1.0: metadata + real formats come from the VideoLab API worker (provider router) */
(function () {
  "use strict";
  var S = { mode: "video", data: null, selected: null, P: null };

  var $ = function (id) { return document.getElementById(id); };

  // Handle re-download from history page
  var rd = sessionStorage.getItem("vl_history_redownload");
  if (rd) {
    sessionStorage.removeItem("vl_history_redownload");
    try {
      var rdData = JSON.parse(rd);
      if (rdData && rdData.url && rdData.platform === "meta") {
        setTimeout(function () {
          if ($("fb-url")) {
            $("fb-url").value = rdData.url;
            VL.state.show($("fb-state"), "success", "Loaded from history — hit Inspect.");
          }
        }, 100);
      }
    } catch (e) {}
  }

  function isMeta(u) { return VL.validators.meta(u); }

  function load() {
    var url = $("fb-url").value.trim();
    if (!isMeta(url)) {
      VL.state.show($("fb-state"), "error", "Unsupported link. Use facebook.com/watch, /reel, fb.watch, or instagram.com/p, /reel.");
      return;
    }
    var b = $("fb-fetch");
    b.disabled = true; b.textContent = "Inspecting…";
    $("fb-result").hidden = true;
    VL.state.show($("fb-state"), "loading", "Fetching metadata from the VideoLab API…");
    VL.api.resolve(url).then(function (d) {
      S.data = d; S.mode = "video";
      render(d);
      VL.state.show($("fb-state"), "success", "Metadata loaded.");
    }).catch(function (err) {
      var msg = err.message || "Resolve failed.";
      if (/private|login|not.*found|unsupported/i.test(msg)) msg = "This content is private, deleted, or needs a login — the API cannot fetch it.";
      VL.state.show($("fb-state"), "error", msg);
    }).finally(function () { b.disabled = false; b.textContent = "Inspect"; });
  }

  function realFormats(d) {
    return (d.formats || []).filter(function (f) { return !!f.url; });
  }

  function render(d) {
    $("fb-result").hidden = false;
    $("fb-title").textContent = d.title || "Untitled clip";
    $("fb-meta").innerHTML = "";
    if (d.duration) $("fb-meta").appendChild(VL.ui.badge(VL.fmt.duration(d.duration), "good"));
    $("fb-meta").appendChild(VL.ui.badge("via " + (d.source || VL.api.instanceName())));

    var box = $("fb-formats");
    box.innerHTML = "";
    var fmts = realFormats(d);
    if (!fmts.length) {
      fmts = [{ tag: "Video", note: "MP4 · best available", kind: "video", url: d.url }];
    }
    S.selected = fmts[0];
    if (!S.P) S.P = VL.player.mount({ videoId: "fb-video", previewId: "fb-preview" });
    if (S.selected.url) S.P.setSource(S.selected.url, d.thumbnail || "");
    else S.P.clearSource();
    fmts.forEach(function (f) {
      var el = document.createElement("div");
      el.className = "fmt" + (S.selected === f ? " selected" : "");
      el.innerHTML = '<span class="fmt-tag"></span><span class="fmt-note"></span>';
      el.querySelector(".fmt-tag").textContent = f.kind === "audio" ? "Audio" : (f.tag || "Video");
      el.querySelector(".fmt-note").textContent = f.note || "";
      el.onclick = function () {
        S.selected = f;
        box.querySelectorAll(".fmt").forEach(function (n) { n.classList.remove("selected"); });
        el.classList.add("selected");
        if (S.P && f.url) S.P.setSource(f.url);
      };
      box.appendChild(el);
    });

    $("fb-filename").value = (d.filename || d.title || "meta-video").replace(/[\\/:*?"<>|]+/g, "_");
    if (!/\.(mp4|mp3|webm|m4a)$/i.test($("fb-filename").value)) {
      $("fb-filename").value += S.selected.kind === "audio" ? ".mp3" : ".mp4";
    }
  }

  function download() {
    var name = $("fb-filename").value.trim() || "video.mp4";
    var b = $("fb-download");
    b.disabled = true; b.textContent = "Preparing…";
    var target = S.selected && S.selected.url ? S.selected.url : (S.data && S.data.url);
    if (!target) {
      VL.state.show($("fb-state"), "error", "No direct file on this result — inspect the link again.");
      b.disabled = false; b.textContent = "Download";
      return;
    }
    var isAudio = S.selected && S.selected.kind === "audio";
    if (isAudio && !/\.(mp3|m4a)$/i.test(name)) name = name.replace(/\.[^.]+$/, "") + ".mp3";
    VL.download.save(target, name, { title: S.data.title || name, thumbnail: S.data.thumbnail, platform: "meta" })
      .then(function () { VL.state.show($("fb-state"), "success", "Download started — check your browser downloads."); })
      .catch(function (e) { VL.state.show($("fb-state"), "error", "Download failed: " + (e.message || "unknown error")); })
      .finally(function () { b.disabled = false; b.textContent = "Download"; });
  }

  $("fb-fetch").onclick = load;
  $("fb-download").onclick = download;
  $("fb-url").addEventListener("keydown", function (e) { if (e.key === "Enter") load(); });
})();