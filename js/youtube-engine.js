/* VideoLab — YouTube engine (isolated: own state, own DOM, no cross-engine calls) */
(function () {
  "use strict";
  var S = { mode: "video", data: null }; // engine-private state

  var $ = function (id) { return document.getElementById(id); };

  function isYouTube(u) { return VL.validators.youtube(u); }

  function setBtn(busy, label) {
    var b = $("yt-fetch");
    b.disabled = busy;
    b.textContent = label || (busy ? "Inspecting…" : "Inspect");
  }

  function load() {
    var url = $("yt-url").value.trim();
    if (!isYouTube(url)) {
      VL.state.show($("yt-state"), "error", "That is not a YouTube link. Use youtube.com/watch, youtu.be or /shorts.");
      return;
    }
    VL.state.show($("yt-state"), "loading", "Fetching metadata from the resolve API…");
    $("yt-result").hidden = true;
    setBtn(true);
    VL.api.resolve(url).then(function (data) {
      S.data = data;
      S.mode = "video";
      render(data);
      VL.state.show($("yt-state"), "success", "Metadata loaded — pick a format below.");
    }).catch(function (err) {
      VL.state.show($("yt-state"), "error", err.message || "Resolve failed. The API instance may be down — try again or switch endpoints.");
    }).finally(function () { setBtn(false); });
  }

  function render(d) {
    $("yt-result").hidden = false;
    $("yt-thumb").src = d.thumbnail || "";
    $("yt-title").textContent = d.title || "Untitled video";
    $("yt-meta").innerHTML = "";
    if (d.duration) $("yt-meta").appendChild(VL.ui.badge(VL.fmt.duration(d.duration), "good"));
    if (d.size) $("yt-meta").appendChild(VL.ui.badge(VL.fmt.bytes(d.size)));
    $("yt-meta").appendChild(VL.ui.badge("via " + VL.api.instanceName()));

    // Quality selector: video (best) vs audio-only. Actual re-resolve happens on download.
    var box = $("yt-formats");
    box.innerHTML = "";
    [
      { tag: "Video", note: d.size ? VL.fmt.bytes(d.size) + " · MP4" : "MP4 · best available", mode: "video" },
      { tag: "Audio", note: "MP3 · audio only", mode: "audio" }
    ].forEach(function (f) {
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

    $("yt-filename").value = (d.filename || d.title || "video").replace(/[\\/:*?"<>|]+/g, "_");
    if (!/\.(mp4|mp3|webm)$/i.test($("yt-filename").value)) $("yt-filename").value += S.mode === "audio" ? ".mp3" : ".mp4";
  }

  function download() {
    var url = $("yt-url").value.trim();
    var name = $("yt-filename").value.trim() || "video.mp4";
    var b = $("yt-download");
    b.disabled = true; b.textContent = "Preparing…";
    var p = (S.mode === "video")
      ? VL.download.save(S.data.url, name)
      : VL.api.resolve(url, { downloadMode: "audio", audioFormat: "mp3" }).then(function (d) { return VL.download.save(d.url, name.endsWith(".mp3") ? name : name.replace(/\.[^.]+$/, "") + ".mp3"); });
    p.then(function () { VL.state.show($("yt-state"), "success", "Download started — check your browser downloads."); })
      .catch(function (e) { VL.state.show($("yt-state"), "error", "Download failed: " + (e.message || "unknown error")); })
      .finally(function () { b.disabled = false; b.textContent = "Download"; });
  }

  $("yt-fetch").onclick = load;
  $("yt-download").onclick = download;
  $("yt-url").addEventListener("keydown", function (e) { if (e.key === "Enter") load(); });
})();