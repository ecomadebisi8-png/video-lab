/* VideoLab — Meta engine (Facebook + Instagram) — isolated */
(function () {
  "use strict";
  var S = { mode: "video" };

  var $ = function (id) { return document.getElementById(id); };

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
    VL.state.show($("fb-state"), "loading", "Fetching metadata from the resolve API…");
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

  function render(d) {
    $("fb-result").hidden = false;
    $("fb-thumb").src = d.thumbnail || "";
    $("fb-title").textContent = d.title || "Untitled clip";
    $("fb-meta").innerHTML = "";
    if (d.duration) $("fb-meta").appendChild(VL.ui.badge(VL.fmt.duration(d.duration), "good"));
    if (d.size) $("fb-meta").appendChild(VL.ui.badge(VL.fmt.bytes(d.size)));
    $("fb-meta").appendChild(VL.ui.badge("via " + VL.api.instanceName()));
    var box = $("fb-formats");
    box.innerHTML = "";
    [{ tag: "Video", note: d.size ? VL.fmt.bytes(d.size) + " · MP4" : "MP4 · best available", mode: "video" },
     { tag: "Audio", note: "MP3 · audio only", mode: "audio" }].forEach(function (f) {
      var el = document.createElement("div");
      el.className = "fmt" + (S.mode === f.mode ? " selected" : "");
      el.innerHTML = '<span class="fmt-tag"></span><span class="fmt-note"></span>';
      el.querySelector(".fmt-tag").textContent = f.tag;
      el.querySelector(".fmt-note").textContent = f.note;
      el.onclick = function () {
        S.mode = f.mode;
        box.querySelectorAll(".fmt").forEach(function (n) { n.classList.remove("selected"); });
        el.classList.add("selected");
      };
      box.appendChild(el);
    });
    $("fb-filename").value = (d.filename || d.title || "meta-video").replace(/[\\/:*?"<>|]+/g, "_");
    if (!/\.(mp4|mp3|webm)$/i.test($("fb-filename").value)) $("fb-filename").value += S.mode === "audio" ? ".mp3" : ".mp4";
  }

  function download() {
    var url = $("fb-url").value.trim();
    var name = $("fb-filename").value.trim() || "video.mp4";
    var b = $("fb-download");
    b.disabled = true; b.textContent = "Preparing…";
    var p = (S.mode === "video")
      ? VL.download.save(S.data.url, name)
      : VL.api.resolve(url, { downloadMode: "audio", audioFormat: "mp3" }).then(function (d) { return VL.download.save(d.url, name.endsWith(".mp3") ? name : name.replace(/\.[^.]+$/, "") + ".mp3"); });
    p.then(function () { VL.state.show($("fb-state"), "success", "Download started — check your browser downloads."); })
      .catch(function (e) { VL.state.show($("fb-state"), "error", "Download failed: " + (e.message || "unknown error")); })
      .finally(function () { b.disabled = false; b.textContent = "Download"; });
  }

  $("fb-fetch").onclick = load;
  $("fb-download").onclick = download;
  $("fb-url").addEventListener("keydown", function (e) { if (e.key === "Enter") load(); });
})();