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
        '<a href="index.html">hub</a> · public API endpoints configurable via your browser (localStorage)</p>';
    },
    badge: function (text, cls) {
      var b = document.createElement("span");
      b.className = "badge" + (cls ? " " + cls : "");
      b.textContent = text;
      return b;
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
      while (n >= 1024 && i < 3) { n /= 1024; i++; }
      return (i === 0 ? n : n.toFixed(1)) + " " + u[i];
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

  /* ---- resolve API (Cobalt class, configurable endpoint) ---- */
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
        if (!r.ok) throw new Error("API returned HTTP " + r.status);
        return r.json();
      }).then(function (j) {
        if (j.status === "error") throw new Error(j.error && j.error.code ? j.error.code : "API error");
        if (j.status === "picker" && j.picker && j.picker.length) {
          var first = j.picker[0];
          return {
            url: first.url, thumbnail: first.thumb, filename: j.filename,
            title: j.filename || "video", size: null, duration: null,
            formats: j.picker.map(function (p, i) { return { tag: "Pick " + (i + 1), note: p.type || "video", url: p.url }; })
          };
        }
        return {
          url: j.url, title: j.filename || "video", filename: j.filename,
          thumbnail: null, size: null, duration: null
        };
      });
    }
  };

  /* ---- download helper (fetch to blob so we can force the filename) ---- */
  VL.download = {
    save: function (url, filename) {
      var target = VL.api.proxyUrl(url);
      return fetch(target).then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.blob();
      }).then(function (blob) {
        var a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
      }).catch(function (e) {
        e.message = (e.message || "fetch failed") + " (host may block browser downloads — open the link directly)";
        throw e;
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
      return new Promise(function (resolve, reject) {
        var v = document.createElement("video");
        v.preload = "metadata";
        v.crossOrigin = "anonymous";
        v.muted = true;
        var done = false;
        v.onloadedmetadata = function () {
          done = true;
          var res = "";
          if (v.videoWidth) res = v.videoWidth + "×" + v.videoHeight;
          resolve({ el: v, duration: v.duration, resolution: res, size: null });
        };
        v.onerror = function () {
          if (!done) reject(new Error("Cannot load video metadata (CORS or unsupported format)"));
        };
        setTimeout(function () { if (!done) reject(new Error("Timed out loading metadata")); }, 15000);
        v.src = url;
      });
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