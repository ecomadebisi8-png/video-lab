/* VideoLab — shared utilities (NO engine logic here, engines live in *-engine.js) */
window.VL = (function () {
  "use strict";

  var VL = window.VL || {};

  /* ---- header/footer chrome (DRY across pages) ---- */
  VL.ui = {
    chrome: function (active) {
      var top = document.getElementById("vl-topbar");
      if (top) top.innerHTML =
        '<a class="brand" href="index.html"><span class="brand-dot">▶</span>VideoLab</a>' +
        '<nav class="topnav">' +
        '<a href="index.html"' + (active === "Hub" ? ' class="active"' : "") + ">Hub</a>" +
        '<a href="youtube.html"' + (active === "YouTube" ? ' class="active"' : "") + ">YouTube</a>" +
        '<a href="facebook.html"' + (active === "Meta" ? ' class="active"' : "") + ">Facebook/IG</a>" +
        '<a href="others.html"' + (active === "Others" ? ' class="active"' : "") + ">Others</a>" +
        "</nav>";
      // static markup only, no user data — safe innerHTML
      var f = document.getElementById("vl-footer");
      if (f) f.innerHTML = "<p>VideoLab — built by Temiloluwa · engines isolated · " +
        '<a href="index.html">hub</a> · powered by the VideoLab API worker</p>';
    },
    badge: function (text, cls) {
      var b = document.createElement("span");
      b.className = "badge" + (cls ? " " + cls : "");
      b.textContent = text;
      return b;
    }
  };

  /* ---- recent downloads (localStorage, persists across pages) ---- */
  VL.history = {
    KEY: "vl_recent_downloads",
    list: function () {
      try { return JSON.parse(localStorage.getItem(this.KEY) || "[]"); } catch (e) { return []; }
    },
    add: function (item) {
      if (!item || !item.name) return;
      var list = this.list().filter(function (x) { return !(x.name === item.name && x.size === item.size); });
      list.unshift({ name: item.name, size: item.size || null, platform: item.platform || "other", at: Date.now() });
      try { localStorage.setItem(this.KEY, JSON.stringify(list.slice(0, 8))); } catch (e) { /* storage full/blocked — history is a nice-to-have */ }
    },
    clear: function () { try { localStorage.removeItem(this.KEY); } catch (e) {} },
    ext: function (name) {
      var m = String(name || "").match(/\.([a-z0-9]{2,5})$/i);
      return m ? m[1].toUpperCase() : "FILE";
    },
    ago: function (ts) {
      var s = Math.max(1, Math.floor((Date.now() - ts) / 1000));
      if (s < 60) return s + "s ago";
      var m = Math.floor(s / 60); if (m < 60) return m + "m ago";
      var h = Math.floor(m / 60); if (h < 24) return h + "h ago";
      return Math.floor(h / 24) + "d ago";
    }
  };

  /* ---- live download tray (progress + preview + recent list) ---- */
  VL.ui.tray = {
    el: null,
    _t: null, _loaded: 0, _timer: null,
    ensure: function () {
      if (this.el) return this.el;
      var t = document.createElement("aside");
      t.id = "vl-tray";
      t.className = "dl-tray";
      t.hidden = true;
      t.innerHTML =
        '<div class="dl-head">' +
        '<img class="dl-thumb" alt="">' +
        '<div class="dl-meta"><div class="dl-title"></div><div class="dl-status"></div></div>' +
        '<button class="dl-close" title="Dismiss">&times;</button>' +
        "</div>" +
        '<div class="dl-bar"><div class="dl-fill streaming"></div></div>' +
        '<div class="dl-nums"><span class="dl-pct">0%</span><span class="dl-bytes">queued</span><span class="dl-speed"></span></div>' +
        '<div class="dl-recent">' +
        '<div class="dl-recent-head"><span>Recent</span><button class="dl-clear" type="button">clear</button></div>' +
        '<div class="dl-recent-list"></div>' +
        "</div>";
      document.body.appendChild(t);
      t.querySelector(".dl-close").onclick = function () { VL.ui.tray.hide(); };
      t.querySelector(".dl-clear").onclick = function () {
        VL.history.clear();
        VL.ui.tray.renderRecent();
        if (t.classList.contains("done")) VL.ui.tray.hide();
      };
      // hovering the tray pauses auto-hide
      t.addEventListener("mouseenter", function () { if (VL.ui.tray._timer) { clearTimeout(VL.ui.tray._timer); VL.ui.tray._timer = null; } });
      t.addEventListener("mouseleave", function () {
        if (VL.ui.tray.el && !VL.ui.tray.el.hidden && VL.ui.tray.el.classList.contains("done")) {
          VL.ui.tray._timer = setTimeout(function () { VL.ui.tray.hide(); }, 4000);
        }
      });
      this.el = t;
      this.renderRecent();
      return t;
    },
    renderRecent: function () {
      var t = this.ensure();
      var list = VL.history.list();
      var box = t.querySelector(".dl-recent-list");
      box.innerHTML = "";
      if (!list.length) { t.classList.remove("has-recent"); return; }
      t.classList.add("has-recent");
      list.slice(0, 5).forEach(function (x) {
        var row = document.createElement("div");
        row.className = "dl-recent-item";
        var ext = document.createElement("span");
        ext.className = "ri-ext p-" + x.platform;
        ext.textContent = VL.history.ext(x.name);
        var nm = document.createElement("span");
        nm.className = "ri-name";
        nm.textContent = x.name;
        nm.title = x.name;
        var meta = document.createElement("span");
        meta.className = "ri-meta";
        meta.textContent = (x.size ? VL.fmt.bytes(x.size) + " · " : "") + VL.history.ago(x.at);
        row.appendChild(ext); row.appendChild(nm); row.appendChild(meta);
        box.appendChild(row);
      });
    },
    show: function (o) {
      o = o || {};
      var t = this.ensure();
      t.hidden = false;
      t.classList.remove("done", "err");
      var thumb = t.querySelector(".dl-thumb");
      if (o.thumbnail) { thumb.src = o.thumbnail; thumb.style.display = ""; }
      else thumb.style.display = "none";
      t.querySelector(".dl-title").textContent = o.title || "Downloading…";
      t.querySelector(".dl-status").textContent = o.status || "starting…";
      t.querySelector(".dl-fill").className = "dl-fill streaming";
      t.querySelector(".dl-fill").style.width = "0%";
      t.querySelector(".dl-pct").textContent = "0%";
      t.querySelector(".dl-bytes").textContent = o.expected ? "0 B / " + VL.fmt.bytes(o.expected) : "starting…";
      t.querySelector(".dl-speed").textContent = "";
      this._t = Date.now(); this._loaded = 0;
      if (this._timer) { clearTimeout(this._timer); this._timer = null; }
    },
    update: function (o) {
      o = o || {};
      var t = this.ensure();
      var loaded = o.loaded || 0, total = o.total || 0;
      var pct = total > 0 ? Math.min(99.9, Math.floor((loaded / total) * 100)) : null;
      t.querySelector(".dl-fill").style.width = (pct == null ? 60 : pct) + "%";
      t.querySelector(".dl-pct").textContent = pct == null ? "···" : pct + "%";
      t.querySelector(".dl-bytes").textContent = total > 0
        ? VL.fmt.bytes(loaded) + " / " + VL.fmt.bytes(total)
        : VL.fmt.bytes(loaded);
      if (o.status) t.querySelector(".dl-status").textContent = o.status;
      // speed from the delta since the last update
      var now = Date.now(), dt = (now - this._t) / 1000;
      if (dt >= 0.4 && loaded > this._loaded) {
        var bps = (loaded - this._loaded) / dt;
        t.querySelector(".dl-speed").textContent = VL.fmt.bytes(Math.round(bps)) + "/s";
        this._t = now; this._loaded = loaded;
      }
    },
    done: function (msg, file) {
      var t = this.ensure();
      t.classList.add("done");
      t.querySelector(".dl-fill").className = "dl-fill done";
      t.querySelector(".dl-fill").style.width = "100%";
      t.querySelector(".dl-pct").textContent = "100%";
      t.querySelector(".dl-status").textContent = msg || "saved to your downloads";
      t.querySelector(".dl-bytes").textContent = "complete";
      t.querySelector(".dl-speed").textContent = "";
      if (file && file.name) {
        VL.history.add(file);
        this.renderRecent();
      }
      var self = this;
      this._timer = setTimeout(function () { VL.ui.tray.hide(); }, file && file.name ? 7000 : 5000);
    },
    error: function (msg) {
      var t = this.ensure();
      t.classList.add("err");
      t.querySelector(".dl-fill").className = "dl-fill err";
      t.querySelector(".dl-status").textContent = msg || "download failed";
      t.querySelector(".dl-speed").textContent = "";
      this._timer = setTimeout(function () { VL.ui.tray.hide(); }, 8000);
    },
    hide: function () {
      if (this._timer) { clearTimeout(this._timer); this._timer = null; }
      if (this.el) this.el.hidden = true;
    }
  };

  /* ---- mini player (in-card preview before download) ---- */
  VL.player = {
    mount: function (opts) {
      var v = document.getElementById(opts.videoId);
      var cta = document.getElementById(opts.previewId);
      var host = v ? v.closest(".mini-player") : null;
      function label(text) { if (cta) { var l = cta.querySelector(".pc-label"); if (l) l.textContent = text; } }
      function setSource(url, poster) {
        if (!v) return;
        if (poster) v.poster = poster;
        if (url) { v.src = VL.api.proxyUrl(url); label("Preview"); }
        else { v.removeAttribute("src"); v.load(); }
      }
      if (v) {
        v.addEventListener("play", function () { if (host) host.classList.add("playing"); });
        v.addEventListener("pause", function () { if (host) host.classList.remove("playing"); });
        v.addEventListener("ended", function () { if (host) host.classList.remove("playing"); });
      }
      if (cta) {
        cta.onclick = function () {
          if (v && v.getAttribute("src")) { var p = v.play(); if (p && p.catch) p.catch(function () {}); return; }
          if (opts.onBuild) {
            cta.disabled = true;
            opts.onBuild(function (url) { setSource(url); cta.disabled = false; var p = v.play(); if (p && p.catch) p.catch(function () {}); },
              function () { cta.disabled = false; });
          }
        };
      }
      return {
        video: v,
        setSource: setSource,
        setPoster: function (p) { if (v) v.poster = p; },
        clearSource: function () { setSource(null); },
        label: label
      };
    }
  };

  /* ---- state helpers ---- */
  VL.state = {
    show: function (el, type, msg) {
      if (!el) return;
      el.hidden = false;
      el.className = "state " + type;
      el.textContent = (type === "loading" ? "" : "") + msg;
      if (type === "loading") {
        var s = document.createElement("span");
        s.className = "spinner";
        el.insertBefore(s, el.firstChild);
      }
    },
    hide: function (el) { if (el) el.hidden = true; }
  };

  /* ---- formatters ---- */
  VL.fmt = {
    bytes: function (n) {
      if (!n && n !== 0) return "unknown size";
      var u = ["B", "KB", "MB", "GB"], i = 0;
      n = Number(n) || 0;
      while (n >= 1024 && i < 3) { n /= 1024; i++; }
      return (i === 0 ? Math.round(n) : n.toFixed(1)) + " " + u[i];
    },
    duration: function (s) {
      s = Math.round(s || 0);
      var h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
      return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(ss).padStart(2, "0");
    }
  };

  /* ---- URL validators (per platform) ---- */
  VL.validators = {
    youtube: function (u) {
      try { var p = new URL(u); } catch (e) { return false; }
      return /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/.test(p.hostname);
    },
    meta: function (u) {
      try { var p = new URL(u); } catch (e) { return false; }
      return /(^|\.)(facebook\.com|fb\.watch|fb\.com|instagram\.com)$/.test(p.hostname);
    },
    directVideo: function (u) {
      return /\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i.test(u);
    }
  };

  /* ---- resolve API (provider router, v1.1.0) ---- */
  var DEFAULT_API = "https://video-lab-api.ecomadebisi8-94e.workers.dev/api/v1/resolve";
  var API_ORIGIN = function () {
    var e = VL.api.endpoint();
    return e.replace(/\/api\/v1\/.*$/, "");
  };
  VL.api = {
    endpoint: function () {
      return localStorage.getItem("vl_api_endpoint") || DEFAULT_API;
    },
    proxyUrl: function (url) {
      // route cross-origin http(s) URLs through the worker proxy (CORS-safe + Range support)
      if (/^(blob:|data:)/.test(url)) return url;
      try { var u = new URL(url, location.href); } catch (e) { return url; }
      if (u.origin === location.origin) return url;
      return API_ORIGIN() + "/api/v1/proxy?url=" + encodeURIComponent(u.toString());
    },
    setEndpoint: function (u) { localStorage.setItem("vl_api_endpoint", u); },
    instanceName: function () {
      try { return new URL(VL.api.endpoint()).hostname; } catch (e) { return "custom"; }
    },
    resolve: function (url, opts) {
      opts = opts || {};
      return fetch(VL.api.endpoint(), {
        method: "POST",
        headers: { "Accept": "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({
          url: url,
          videoQuality: opts.videoQuality || "1080",
          downloadMode: opts.downloadMode || "auto",
          audioFormat: opts.audioFormat || "mp3"
        })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error((j && j.error) || ("API returned HTTP " + r.status));
          return j;
        });
      }).then(function (j) {
        // legacy cobalt-class shape
        if (j.status === "error") throw new Error(j.error && j.error.code ? j.error.code : "API error");
        if (j.status === "picker" && j.picker && j.picker.length) {
          var first = j.picker[0];
          return {
            url: first.url, thumbnail: first.thumb, filename: j.filename,
            title: j.filename || "video", size: null, duration: null,
            formats: j.picker.map(function (p, i) { return { tag: "Pick " + (i + 1), note: p.type || "video", url: p.url }; })
          };
        }
        // v1.1.0 normalized provider-router shape: formats picker (+ needsCreate for YouTube)
        if (j.formats) {
          var direct = j.formats.filter(function (f) { return !!f.url; });
          return {
            url: j.url || (direct.length ? direct[0].url : null),
            title: j.title || "video", filename: j.filename || null,
            thumbnail: j.thumbnail || null, size: null,
            duration: j.duration || null, author: j.author || null,
            needsCreate: !!j.needsCreate, formats: j.formats, source: j.source || null
          };
        }
        return {
          url: j.url, title: j.filename || "video", filename: j.filename,
          thumbnail: null, size: null, duration: null
        };
      });
    },
    // v1.1.0: ask the worker to BUILD a rendition (YouTube) and return a signed tunnel link
    create: function (url, quality) {
      return fetch(API_ORIGIN() + "/api/v1/create", {
        method: "POST",
        headers: { "Accept": "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ url: url, quality: quality || "720p" })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error((j && j.error) || ("API returned HTTP " + r.status));
          return j;
        });
      });
    }
  };

  /* ---- download helpers ---- */
  VL.download = {
    // streamed fetch with progress: onProgress({loaded, total}) — total from content-length or expected
    fetchBlob: function (url, onProgress, expected) {
      var lastYield = 0;
      function fire(loaded, total) {
        var now = Date.now();
        if (now - lastYield < 120 && loaded < (total || Infinity)) return;
        lastYield = now;
        if (onProgress) onProgress({ loaded: loaded, total: total });
      }
      return fetch(VL.api.proxyUrl(url)).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        var total = parseInt(r.headers.get("content-length") || "0", 10) || expected || 0;
        if (!r.body || !r.body.getReader) {
          return r.blob().then(function (b) {
            if (onProgress) onProgress({ loaded: b.size, total: total || b.size });
            return { blob: b, size: b.size, total: total || b.size };
          });
        }
        var reader = r.body.getReader();
        var parts = [], loaded = 0;
        function pump() {
          return reader.read().then(function (res) {
            if (res.done) {
              var b = new Blob(parts);
              if (onProgress) onProgress({ loaded: loaded, total: total || loaded });
              return { blob: b, size: loaded, total: total || loaded };
            }
            parts.push(res.value);
            loaded += res.value.length;
            fire(loaded, total);
            return pump();
          });
        }
        return pump();
      });
    },
    // save a URL as a file; with opts {title, thumbnail, expected} it drives the live tray
    save: function (url, filename, opts) {
      opts = opts || {};
      var useTray = !!(opts.title || opts.thumbnail || opts.expected);
      if (useTray) {
        VL.ui.tray.show({ title: opts.title || filename, thumbnail: opts.thumbnail, status: opts.status || "downloading…", expected: opts.expected });
      }
      var started = Date.now();
      return VL.download.fetchBlob(url, function (p) {
        if (useTray) VL.ui.tray.update({ loaded: p.loaded, total: p.total, status: "downloading…" });
      }, opts.expected).then(function (res) {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(res.blob);
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
        if (useTray) VL.ui.tray.done(filename + " saved (" + VL.fmt.bytes(res.size) + ")", {
          name: filename, size: res.size, platform: opts.platform || "other"
        });
      }).catch(function (e) {
        e.message = (e.message || "fetch failed") + (e.message && e.message.indexOf("HTTP 403") >= 0 ? " (host may block proxy fetches — open the link directly)" : "");
        if (useTray) VL.ui.tray.error(e.message);
        throw e;
      });
    }
  };

  /* ---- ffmpeg.wasm muxer (lazy: only loads when a video merge is needed) ---- */
  VL.mux = {
    _ffmpeg: null,
    load: function () {
      if (VL.mux._ffmpeg) return Promise.resolve(VL.mux._ffmpeg);
      return import("https://unpkg.com/@ffmpeg/ffmpeg@0.12.10/dist/esm/index.js").then(function (mod) {
        var FFmpeg = mod.FFmpeg;
        var ff = new FFmpeg();
        var toBlobURL = function (url, mime) {
          return fetch(url).then(function (r) { return r.blob(); }).then(function (b) { return URL.createObjectURL(b); });
        };
        return ff.load({
          classWorkerURL: toBlobURL("https://unpkg.com/@ffmpeg/ffmpeg@0.12.10/dist/umd/814.ffmpeg.js", "text/javascript"),
          coreURL: toBlobURL("https://unpkg.com/@ffmpeg/ffmpeg@0.12.10/dist/umd/ffmpeg-core.js", "text/javascript"),
          wasmURL: toBlobURL("https://unpkg.com/@ffmpeg/ffmpeg@0.12.6/dist/umd/ffmpeg-core.wasm", "application/wasm")
        }).then(function () { VL.mux._ffmpeg = ff; return ff; });
      });
    },
    mergeToMp4: function (videoBlob, audioBlob, audioExt) {
      return VL.mux.load().then(function (ff) {
        var vext = "mp4";
        return Promise.all([
          ff.writeFile("v." + vext, new Uint8Array(videoBlob)),
          ff.writeFile("a." + audioExt, new Uint8Array(audioBlob))
        ]).then(function () {
          return ff.exec(["-i", "v." + vext, "-i", "a." + audioExt, "-c", "copy", "-movflags", "+faststart", "out.mp4"]);
        }).then(function () {
          return ff.readFile("out.mp4");
        }).then(function (data) {
          return new Blob([data.buffer], { type: "video/mp4" });
        });
      });
    }
  };

  /* ---- metadata probing (direct links + local files) ---- */
  VL.meta = {
    probe: function (url) {
      return fetch(url, { method: "HEAD" }).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return { size: parseInt(r.headers.get("content-length") || "0", 10) || null };
      });
    },
    scanVideo: function (url) {
      function start(src, cors) {
        return new Promise(function (resolve, reject) {
          var v = document.createElement("video");
          v.preload = "metadata";
          v.muted = true;
          if (cors) v.crossOrigin = "anonymous";
          var done = false;
          v.onloadedmetadata = function () {
            done = true;
            var res = "";
            if (v.videoWidth) res = v.videoWidth + "×" + v.videoHeight;
            resolve({ el: v, duration: v.duration, resolution: res, size: null });
          };
          v.onerror = function () {
            if (!done) reject(new Error("Cannot load video metadata (unsupported format)"));
          };
          setTimeout(function () { if (!done) reject(new Error("Timed out loading metadata")); }, 20000);
          v.src = src;
        });
      }
      // blob:/data:/same-origin → load directly; cross-origin → fetch via proxy to a
      // same-origin blob first (removes every CORS edge case from the video element)
      if (/^(blob:|data:)/.test(url)) return start(url, false);
      try { var u = new URL(url, location.href); } catch (e) { return Promise.reject(new Error("Bad URL")); }
      if (u.origin === location.origin) return start(url, true);
      return fetch(VL.api.proxyUrl(url))
        .then(function (r) { if (!r.ok) throw new Error("Proxy returned HTTP " + r.status); return r.blob(); })
        .then(function (b) { return start(URL.createObjectURL(b), false); });
    },
    capture: function (videoEl) {
      return new Promise(function (resolve) {
        try {
          var c = document.createElement("canvas");
          c.width = 640; c.height = 360;
          var ctx = c.getContext("2d");
          videoEl.currentTime = Math.min(1, (videoEl.duration || 2) / 3);
          videoEl.onseeked = function () {
            ctx.drawImage(videoEl, 0, 0, 640, 360);
            resolve(c.toDataURL("image/jpeg", 0.8));
          };
          setTimeout(function () { resolve(""); }, 6000);
        } catch (e) { resolve(""); }
      });
    }
  };

  return VL;
})();