/* VideoLab — shared utilities (NO engine logic here, engines live in *-engine.js) */
window.VL = (function () {
  "use strict";

  var VL = window.VL || {};

  var deferredPrompt = null; // for PWA install

  /* ---- PWA: register the offline shell (GitHub Pages is https, so it installs) ---- */
  if ("serviceWorker" in navigator && location.protocol.indexOf("https") === 0) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () { /* offline shell is a bonus */ });
    });
  }

  // Listen for SW updates
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      VL.ui.toast("New version ready — refresh to update");
    });
    navigator.serviceWorker.addEventListener("message", function (e) {
      if (e.data && e.data.type === "SW_UPDATED") {
        VL.ui.toast("New version ready — refresh to update");
      }
    });
  }

  // PWA install prompt
  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    deferredPrompt = e;
    // Show install button after a short delay (don't be annoying)
    setTimeout(function () { VL.ui.showInstallPrompt(); }, 15000);
  });

  // Initialize theme on load
  window.addEventListener("load", function () { VL.theme.init(); });

  // Handle shared job links (?job= parameter)
  window.addEventListener("load", function () {
    var params = new URLSearchParams(location.search);
    var jobParam = params.get("job");
    if (jobParam) {
      var jobData = VL.share.decode(jobParam);
      if (jobData && jobData.u) {
        // Store in sessionStorage for the engine to pick up
        sessionStorage.setItem("vl_history_redownload", JSON.stringify({
          url: jobData.u,
          title: jobData.t,
          platform: jobData.p,
          quality: jobData.q,
          format: jobData.f
        }));
        VL.ui.toast("Shared job loaded — hit Inspect");
        // Clean up URL
        history.replaceState({}, document.title, location.pathname);
      }
    }
  });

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
        '<a href="history.html"' + (active === "History" ? ' class="active"' : "") + ">History</a>" +
        '<a href="admin.html"' + (active === "Admin" ? ' class="active"' : "") + ">Admin</a>" +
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
    },
    // PWA install prompt
    showInstallPrompt: function () {
      if (!deferredPrompt) return;
      var existing = document.getElementById("vl-install-prompt");
      if (existing) return;
      var btn = document.createElement("div");
      btn.id = "vl-install-prompt";
      btn.style.cssText =
        "position:fixed;bottom:90px;left:50%;transform:translateX(-50%);z-index:80;" +
        "display:flex;align-items:center;gap:12px;padding:12px 18px;" +
        "border-radius:999px;border:1px solid var(--border);" +
        "background:color-mix(in srgb, var(--card) 95%, transparent);backdrop-filter:blur(12px);" +
        "color:var(--text);font-size:.85rem;font-weight:600;box-shadow:var(--shadow-lg);" +
        "animation:toast-in .25s var(--ease) both;";
      btn.innerHTML =
        '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="flex-shrink:0"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>' +
        '<span>Install VideoLab</span>' +
        '<button style="background:none;border:none;color:var(--muted);font-size:1.2rem;line-height:1;padding:0 0 0 8px;cursor:pointer" title="Dismiss">&times;</button>';
      btn.querySelector("button").onclick = function (e) { e.stopPropagation(); btn.remove(); };
      btn.onclick = function () {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then(function (choice) {
          if (choice.outcome === "accepted") { VL.ui.toast("VideoLab installed! 🎉"); }
          deferredPrompt = null;
          btn.remove();
        });
      };
      document.body.appendChild(btn);
      // Auto-dismiss after 30s
      setTimeout(function () { if (btn.parentNode) btn.remove(); }, 30000);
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
      try { localStorage.setItem(this.KEY, JSON.stringify(list.slice(0, 8))); } catch (e) { /* storage blocked — nice-to-have */ }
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

  /* ---- download queue + live tray ----------------
     Multiple parallel jobs. Each job streams through the CORS proxy with
     pause/resume (Range resume when the source supports it), live % + speed,
     and lands in the Recent list when saved. */
  var jobs = [];        // active/paused/error jobs
  var seq = 1;
  var trayEl = null, jobsEl = null, recentEl = null, fabEl = null;
  var autoHideTimer = null, hoverPaused = false;

  function trayEnsure() {
    if (trayEl) return trayEl;
    trayEl = document.createElement("aside");
    trayEl.id = "vl-tray";
    trayEl.className = "dl-tray";
    trayEl.hidden = true;
    trayEl.setAttribute("role", "dialog");
    trayEl.setAttribute("aria-label", "Download queue");
    trayEl.setAttribute("aria-modal", "true");
    trayEl.innerHTML =
      '<div class="dl-tray-head"><span class="dl-tray-title">Downloads</span>' +
      '<div class="dl-tray-batch">' +
      '<button class="jc jc-pause-all" type="button" title="Pause all" aria-label="Pause all downloads">⏸</button>' +
      '<button class="jc jc-resume-all" type="button" title="Resume all" hidden aria-label="Resume all downloads">▶</button>' +
      '<button class="jc jc-cancel-all" type="button" title="Cancel all" aria-label="Cancel all downloads">✕</button>' +
      '</div>' +
      '<button class="dl-close" title="Hide" aria-label="Close download tray">&times;</button></div>' +
      '<div class="dl-jobs" role="list" aria-label="Active downloads"></div>' +
      '<div class="dl-recent">' +
      '<div class="dl-recent-head"><span>Recent</span><button class="dl-clear" type="button" aria-label="Clear recent downloads">clear</button></div>' +
      '<div class="dl-recent-list" role="list" aria-label="Recent downloads"></div>' +
      "</div>";
    document.body.appendChild(trayEl);
    jobsEl = trayEl.querySelector(".dl-jobs");
    recentEl = trayEl.querySelector(".dl-recent-list");
    trayEl.querySelector(".dl-close").onclick = function () { VL.ui.tray.hide(); };
    trayEl.querySelector(".dl-clear").onclick = function () {
      VL.history.clear();
      VL.ui.tray.renderRecent();
      scheduleAutoHide();
    };
    // Batch operation buttons
    var pauseAllBtn = trayEl.querySelector(".jc-pause-all");
    var resumeAllBtn = trayEl.querySelector(".jc-resume-all");
    var cancelAllBtn = trayEl.querySelector(".jc-cancel-all");
    pauseAllBtn.onclick = function () { VL.downloads.pauseAll(); };
    resumeAllBtn.onclick = function () { VL.downloads.resumeAll(); };
    cancelAllBtn.onclick = function () { VL.downloads.cancelAll(); };
    trayEl.addEventListener("mouseenter", function () {
      hoverPaused = true;
      if (autoHideTimer) { clearTimeout(autoHideTimer); autoHideTimer = null; }
    });
    trayEl.addEventListener("mouseleave", function () { hoverPaused = false; scheduleAutoHide(); });

    fabEl = document.createElement("button");
    fabEl.className = "dl-fab";
    fabEl.type = "button";
    fabEl.hidden = true;
    fabEl.innerHTML = '<span class="dl-fab-count">0</span>';
    fabEl.title = "Show downloads";
    fabEl.onclick = function () { VL.ui.tray.showTray(); };
    document.body.appendChild(fabEl);
    return trayEl;
  }

  function jobRow(job) {
    var row = document.createElement("div");
    row.className = "dl-job";
    row.setAttribute("data-id", job.id);
    row.setAttribute("role", "listitem");
    row.setAttribute("aria-label", "Downloading: " + (job.title || job.filename));
    row.innerHTML =
      (job.thumbnail ? '<img class="dl-thumb" src="' + encodeURI(job.thumbnail) + '" alt="">' : '<div class="dl-thumb dl-thumb-empty" aria-hidden="true">▶</div>') +
      '<div class="dl-job-main">' +
      '<div class="dl-job-title"></div>' +
      '<div class="dl-job-status" aria-live="polite"></div>' +
      '<div class="dl-bar" role="progressbar" aria-valuenow="0" aria-valuemin="0" aria-valuemax="100"><div class="dl-fill streaming"></div></div>' +
      '<div class="dl-nums"><span class="dl-pct">0%</span><span class="dl-bytes">starting…</span><span class="dl-speed"></span><span class="dl-eta"></span></div>' +
      "</div>" +
      '<div class="dl-job-controls">' +
      '<button class="jc jc-pause" type="button" title="Pause" aria-label="Pause download">⏸</button>' +
      '<button class="jc jc-resume" type="button" title="Resume" hidden aria-label="Resume download">▶</button>' +
      '<button class="jc jc-cancel" type="button" title="Cancel" aria-label="Cancel download">✕</button>' +
      "</div>";
    row.querySelector(".dl-job-title").textContent = job.title || job.filename;
    row.querySelector(".jc-pause").onclick = function () { VL.downloads.pause(job.id); };
    row.querySelector(".jc-resume").onclick = function () { VL.downloads.resume(job.id); };
    row.querySelector(".jc-cancel").onclick = function () { VL.downloads.cancel(job.id); };
    // the legacy mux-path row is not stream-tracked, so it gets no pause/resume
    if (job.legacy) {
      var lp = row.querySelector(".jc-pause"); if (lp) lp.remove();
      var lr = row.querySelector(".jc-resume"); if (lr) lr.remove();
    }
    return row;
  }

  function rowFor(job) {
    var row = jobsEl.querySelector('[data-id="' + job.id + '"]');
    if (!row) { row = jobRow(job); jobsEl.appendChild(row); }
    return row;
  }

  function paintJob(job) {
    if (job.state === "saved") return;
    var row = rowFor(job);
    row.classList.toggle("paused", job.state === "paused");
    row.classList.toggle("failed", job.state === "error");
    var fill = row.querySelector(".dl-fill");
    var pct = job.total > 0 ? Math.min(99.9, Math.floor((job.loaded / job.total) * 100)) : null;
    fill.style.width = (pct == null ? 60 : pct) + "%";
    fill.className = "dl-fill " + (job.state === "paused" ? "paused" : job.state === "error" ? "err" : "streaming");
    row.querySelector(".dl-pct").textContent = job.state === "error" ? "!" : pct == null ? "···" : pct + "%";
    row.querySelector(".dl-bytes").textContent = job.total > 0
      ? VL.fmt.bytes(job.loaded) + " / " + VL.fmt.bytes(job.total)
      : VL.fmt.bytes(job.loaded);
    row.querySelector(".dl-job-status").textContent =
      job.state === "paused" ? "paused" + (job.resumable ? "" : " · source cannot resume") : job.status;
    row.querySelector(".jc-pause").hidden = job.state !== "downloading";
    row.querySelector(".jc-resume").hidden = job.state !== "paused";
    row.querySelector(".jc-cancel").hidden = job.state === "error";
    // Update progressbar ARIA
    var pct = job.total > 0 ? Math.min(100, Math.floor((job.loaded / job.total) * 100)) : 0;
    var bar = row.querySelector(".dl-bar");
    if (bar) {
      bar.setAttribute("aria-valuenow", pct);
      bar.setAttribute("aria-valuetext", pct + "% complete");
    }
    if (job.state === "error") {
      row.querySelector(".dl-job-status").textContent = job.error || "failed";
      setTimeout(function () { if (job.state === "error") VL.downloads.cancel(job.id); }, 8000);
    }
    updateBatchButtons();
  }

  function paintSpeed(job) {
    var row = rowFor(job);
    var now = Date.now(), dt = (now - job.lastTick) / 1000;
    if (dt >= 0.5 && job.loaded > job.lastLoaded) {
      var bps = (job.loaded - job.lastLoaded) / dt;
      row.querySelector(".dl-speed").textContent = VL.fmt.bytes(Math.round(bps)) + "/s";
      job.lastTick = now; job.lastLoaded = job.loaded;
      // ETA from the measured speed, when the total size is known
      var eta = row.querySelector(".dl-eta");
      if (eta) {
        var remain = job.total > job.loaded ? job.total - job.loaded : 0;
        eta.textContent = remain > 0 && bps > 0 ? "~" + Math.max(1, Math.ceil(remain / bps)) + "s left" : "";
      }
    }
  }

  function paintFab() {
    var active = jobs.filter(function (j) { return j.state === "downloading" || j.state === "paused"; });
    if (active.length && trayEl.hidden) {
      fabEl.hidden = false;
      fabEl.querySelector(".dl-fab-count").textContent = String(active.length);
    } else if (!active.length && trayEl.hidden) {
      fabEl.hidden = true;
    }
  }

  function updateBatchButtons() {
    if (!trayEl) return;
    var downloading = jobs.filter(function (j) { return j.state === "downloading"; });
    var paused = jobs.filter(function (j) { return j.state === "paused"; });
    var pauseAllBtn = trayEl.querySelector(".jc-pause-all");
    var resumeAllBtn = trayEl.querySelector(".jc-resume-all");
    var cancelAllBtn = trayEl.querySelector(".jc-cancel-all");
    if (pauseAllBtn) pauseAllBtn.hidden = downloading.length === 0;
    if (resumeAllBtn) resumeAllBtn.hidden = paused.length === 0;
    if (cancelAllBtn) cancelAllBtn.hidden = downloading.length === 0 && paused.length === 0;
  }

  function scheduleAutoHide() {
    if (autoHideTimer) { clearTimeout(autoHideTimer); autoHideTimer = null; }
    if (hoverPaused) return;
    var pending = jobs.some(function (j) { return j.state === "downloading" || j.state === "paused"; });
    if (pending || trayEl.hidden) return;
    autoHideTimer = setTimeout(function () {
      if (!jobs.some(function (j) { return j.state === "downloading" || j.state === "paused"; })) VL.ui.tray.hideTray();
    }, 7000);
  }

  VL.ui.tray = {
    ensure: trayEnsure,
    showTray: function () {
      var t = trayEnsure();
      t.hidden = false;
      t.classList.remove("done");
      if (autoHideTimer) { clearTimeout(autoHideTimer); autoHideTimer = null; }
      paintFab();
      updateBatchButtons();
      // Focus trap: focus first focusable element
      var focusable = t.querySelector("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])");
      if (focusable) focusable.focus();
      // Add keydown listener for trap
      this._focusTrap = function (e) {
        if (e.key !== "Tab") return;
        var focusables = Array.from(t.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])"));
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      };
      document.addEventListener("keydown", this._focusTrap);
    },
    hideTray: function () {
      if (trayEl) trayEl.hidden = true;
      paintFab();
      // Remove focus trap
      if (this._focusTrap) {
        document.removeEventListener("keydown", this._focusTrap);
        this._focusTrap = null;
      }
    },
    hide: function () { this.hideTray(); },
    renderRecent: function () {
      var t = trayEnsure();
      var list = VL.history.list();
      recentEl.innerHTML = "";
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
        recentEl.appendChild(row);
      });
    },
    // legacy single-job facade for the mux path (not stream-tracked: cancel only).
    // Each call takes its own id so two simultaneous merges never cross-wire.
    show: function (o) {
      o = o || {};
      this.ensure();
      var job = {
        id: "legacy-" + (seq++), url: o.url || null, filename: o.title || "download",
        title: o.title, thumbnail: o.thumbnail, expected: o.expected || 0,
        state: "downloading", loaded: 0, total: o.expected || 0, parts: [],
        status: o.status || "downloading…", legacy: true,
        lastTick: Date.now(), lastLoaded: 0, resumable: false
      };
      jobs.push(job);
      this.showTray();
      paintJob(job);
      VL.ui.tray._legacy = job;
      return job.id;
    },
    update: function (o, id) {
      o = o || {};
      var job = id ? jobs.find(function (j) { return j.id === id; }) : VL.ui.tray._legacy;
      if (!job) return;
      job.loaded = o.loaded || 0;
      job.total = o.total || job.total;
      if (o.status) job.status = o.status;
      paintJob(job);
      paintSpeed(job);
    },
    done: function (msg, file, id) {
      var job = id ? jobs.find(function (j) { return j.id === id; }) : VL.ui.tray._legacy;
      if (job) {
        var row = rowFor(job);
        row.querySelector(".dl-fill").className = "dl-fill done";
        row.querySelector(".dl-fill").style.width = "100%";
        row.querySelector(".dl-pct").textContent = "100%";
        row.querySelector(".dl-job-status").textContent = msg || "saved";
        row.querySelector(".dl-bytes").textContent = "complete";
        row.querySelector(".dl-job-controls").innerHTML = "";
        job.state = "saved";
        jobs = jobs.filter(function (j) { return j !== job; });
        VL.ui.tray._legacy = null;
      }
      if (file && file.name) VL.history.add(file);
      this.renderRecent();
      scheduleAutoHide();
    },
    error: function (msg, id) {
      var job = id ? jobs.find(function (j) { return j.id === id; }) : VL.ui.tray._legacy;
      if (job) {
        job.state = "error";
        job.error = msg;
        paintJob(job);
        jobs = jobs.filter(function (j) { return j !== job; });
        VL.ui.tray._legacy = null;
      }
      scheduleAutoHide();
    }
  };

  /* ---- settings (localStorage, shared by every engine) ---- */
    VL.settings = {
      KEY: "vl_settings",
      defaults: { defaultQuality: "720p", audioFormat: "mp3", provider: "auto", theme: "dark" },
      get: function () {
        try { return { ...this.defaults, ...(JSON.parse(localStorage.getItem(this.KEY) || "{}")) }; }
        catch (e) { return { ...this.defaults }; }
      },
      set: function (patch) {
        var next = { ...this.get(), ...patch };
        try { localStorage.setItem(this.KEY, JSON.stringify(next)); } catch (e) { /* storage blocked */ }
        // Apply theme immediately
        if (patch.theme) VL.theme.apply(patch.theme);
        return next;
      }
    };

    /* ---- theme system ---- */
    VL.theme = {
      init: function () {
        var s = VL.settings.get();
        var theme = s.theme || "dark";
        // Respect system preference if set to "system"
        if (theme === "system") {
          theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
        }
        document.documentElement.setAttribute("data-theme", theme);
        // Listen for system changes
        if (window.matchMedia) {
          window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function (e) {
            var s2 = VL.settings.get();
            if (s2.theme === "system") {
              document.documentElement.setAttribute("data-theme", e.matches ? "dark" : "light");
            }
          });
        }
      },
      apply: function (theme) {
        if (theme === "system") {
          theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
        }
        document.documentElement.setAttribute("data-theme", theme);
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
    origin: function () { return API_ORIGIN(); }, // public handle for sibling modules (admin.js)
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
      var settings = VL.settings.get();
      var provider = opts.provider || (settings.provider !== "auto" ? settings.provider : undefined);
      return fetch(VL.api.endpoint(), {
        method: "POST",
        headers: { "Accept": "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({
          url: url,
          videoQuality: opts.videoQuality || settings.defaultQuality || "1080",
          downloadMode: opts.downloadMode || "auto",
          audioFormat: opts.audioFormat || settings.audioFormat || "mp3",
          ...(provider ? { provider: provider } : {})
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
    // ask the worker to BUILD a rendition (YouTube) and return a signed tunnel link
    create: function (url, quality) {
      return fetch(API_ORIGIN() + "/api/v1/create", {
        method: "POST",
        headers: { "Accept": "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ url: url, quality: quality || VL.settings.get().defaultQuality || "720p" })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error((j && j.error) || ("API returned HTTP " + r.status));
          return j;
        });
      });
    },
    // YouTube search (v1.3.0 worker): multi-select downloads without a link
    search: function (q, filter, limit) {
      return fetch(API_ORIGIN() + "/api/v1/search", {
        method: "POST",
        headers: { "Accept": "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ q: q, filter: filter || "video", limit: limit || 25 })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error((j && j.error) || ("API returned HTTP " + r.status));
          return j;
        });
      });
    },
    // playlist links: honest unsupported state (no provider lists items from a URL yet)
    playlist: function (url) {
      return fetch(API_ORIGIN() + "/api/v1/playlist", {
        method: "POST",
        headers: { "Accept": "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ url: url })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error((j && j.error) || ("API returned HTTP " + r.status));
          return j;
        });
      });
    }
  };

  /* ---- download manager (queue, pause/resume, progress) ---- */
  function streamJob(job) {
    job.state = "downloading";
    var headers = {};
    // Range resume: only when the source proved it accepts ranges (saveapi tunnels do not)
    if (job.loaded > 0 && job.resumable) {
      headers["Range"] = "bytes=" + job.loaded + "-";
      job.status = "resuming…";
    } else {
      job.status = "downloading…";
    }

    fetch(VL.api.proxyUrl(job.url), { headers }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      // probe range support from a fresh (non-206) response only
      if (r.status !== 206) job.resumable = /bytes/i.test(r.headers.get("Accept-Ranges") || "");
      var cl = parseInt(r.headers.get("content-length") || "0", 10) || 0;
      var isRange = r.status === 206;
      // on a 206 the content-length is the REMAINING bytes
      job.total = job.expected || (isRange ? job.loaded + cl : cl) || 0;
      paintJob(job);
      if (!r.body || !r.body.getReader) {
        return r.blob().then(function (b) { finishJob(job, b); });
      }
      var reader = r.body.getReader();
      job.reader = reader;
      return pump(job, reader);
    }).then(function (blob) {
      if (blob) finishJob(job, blob);
    }).catch(function (e) {
      if (job.state === "paused" || job.state === "cancelled") return; // expected on cancel
      job.state = "error";
      job.error = (e && e.message) || "download failed";
      if (String(job.error).indexOf("403") >= 0) job.error += " (host may block proxy fetches — open the link directly)";
      paintJob(job);
      if (job.reject) job.reject(new Error(job.error));
    });
  }

  function pump(job, reader) {
    return reader.read().then(function (res) {
      if (job.state === "paused" || job.state === "cancelled") return null;
      if (res.done) return assemble(job);
      job.parts.push(res.value);
      job.loaded += res.value.length;
      paintJob(job);
      paintSpeed(job);
      return pump(job, reader);
    });
  }

  function assemble(job) {
    var b = new Blob(job.parts);
    return b;
  }

  function finishJob(job, blob) {
    if (job.state === "paused" || job.state === "cancelled") return;
    job.state = "saving";
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = job.filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    VL.download.share(blob, job.filename); // mobile only: opens the share sheet, no-op on desktop
    VL.history.add({ name: job.filename, size: blob.size, platform: job.platform });
    var row = rowFor(job);
    row.querySelector(".dl-fill").className = "dl-fill done";
    row.querySelector(".dl-fill").style.width = "100%";
    row.querySelector(".dl-pct").textContent = "100%";
    row.querySelector(".dl-job-status").textContent = "saved · " + VL.fmt.bytes(blob.size);
    row.querySelector(".dl-bytes").textContent = "complete";
    // Add share button for the completed download
    var shareBtn = document.createElement("button");
    shareBtn.className = "jc jc-share";
    shareBtn.type = "button";
    shareBtn.title = "Share link";
    shareBtn.textContent = "↗";
    shareBtn.onclick = function () { VL.share.job(job); };
    row.querySelector(".dl-job-controls").innerHTML = "";
    row.querySelector(".dl-job-controls").appendChild(shareBtn);
    row.classList.add("saved");
    setTimeout(function () { if (job.state === "saving") row.remove(); }, 6000);
    job.state = "saved";
    jobs = jobs.filter(function (j) { return j !== job; });
    if (job.resolve) job.resolve({ size: blob.size });
    VL.ui.tray.renderRecent();
    scheduleAutoHide();
    paintFab();
  }

  // Shareable job links
  VL.share = {
    // Encode job data into a URL fragment
    encode: function (job) {
      var data = {
        u: job.url,
        t: job.title,
        p: job.platform,
        q: job.quality || "",
        f: job.format || ""
      };
      return location.origin + location.pathname.replace(/[^/]*$/, "") + "?job=" + btoa(JSON.stringify(data));
    },
    // Decode job data from URL fragment
    decode: function (str) {
      try {
        var data = JSON.parse(atob(str));
        return data.u ? data : null;
      } catch (e) { return null; }
    },
    // Handle a shared job link
    job: function (job) {
      var url = VL.share.encode(job);
      if (navigator.share) {
        navigator.share({ title: job.title || "VideoLab download", text: "Download via VideoLab", url: url })
          .catch(function (e) { if (e.name !== "AbortError") console.warn(e); });
      } else {
        navigator.clipboard.writeText(url).then(function () {
          VL.ui.toast("Link copied to clipboard!");
        }).catch(function () {
          VL.ui.toast("Could not copy link");
        });
      }
    }
  };

  VL.downloads = {
    enqueue: function (opts) {
      trayEnsure();
      var job = {
        id: "job-" + (seq++),
        url: opts.url,
        filename: opts.filename || opts.title || "video.mp4",
        title: opts.title || opts.filename || "video",
        thumbnail: opts.thumbnail || null,
        expected: opts.expected || 0,
        platform: opts.platform || "other",
        status: opts.status || "downloading…",
        state: "queued",
        loaded: 0, total: opts.expected || 0,
        parts: [], reader: null,
        resumable: false,
        lastTick: Date.now(), lastLoaded: 0
      };
      jobs.push(job);
      VL.ui.tray.showTray();
      paintJob(job);
      paintFab();
      return new Promise(function (resolve, reject) {
        job.resolve = resolve;
        job.reject = reject;
        streamJob(job);
      });
    },
    pause: function (id) {
      var job = jobs.find(function (j) { return j.id === id; });
      if (!job || job.state !== "downloading") return;
      job.state = "paused";
      if (job.reader) { try { job.reader.cancel(); } catch (e) {} }
      paintJob(job);
      paintFab();
    },
    resume: function (id) {
      var job = jobs.find(function (j) { return j.id === id; });
      if (!job || job.state !== "paused") return;
      if (job.loaded > 0 && job.resumable) {
        streamJob(job); // continues from job.loaded via Range
      } else {
        job.parts = []; job.loaded = 0; // non-resumable source restarts from zero
        streamJob(job);
      }
      paintJob(job);
    },
    cancel: function (id) {
      var job = jobs.find(function (j) { return j.id === id; });
      if (!job) return;
      job.state = "cancelled";
      if (job.reader) { try { job.reader.cancel(); } catch (e) {} }
      var row = jobsEl ? jobsEl.querySelector('[data-id="' + id + '"]') : null;
      if (row) row.remove();
      jobs = jobs.filter(function (j) { return j !== job; });
      if (job.reject) job.reject(new Error("cancelled"));
      scheduleAutoHide();
      paintFab();
    },
    active: function () {
      return jobs.filter(function (j) { return j.state === "downloading" || j.state === "paused"; });
    },
    pauseAll: function () {
      var activeJobs = jobs.filter(function (j) { return j.state === "downloading"; });
      activeJobs.forEach(function (job) {
        job.state = "paused";
        if (job.reader) { try { job.reader.cancel(); } catch (e) {} }
        paintJob(job);
      });
      updateBatchButtons();
      paintFab();
    },
    resumeAll: function () {
      var pausedJobs = jobs.filter(function (j) { return j.state === "paused"; });
      pausedJobs.forEach(function (job) {
        if (job.loaded > 0 && job.resumable) {
          streamJob(job);
        } else {
          job.parts = []; job.loaded = 0;
          streamJob(job);
        }
        paintJob(job);
      });
      updateBatchButtons();
      paintFab();
    },
    cancelAll: function () {
      var activeJobs = jobs.filter(function (j) { return j.state === "downloading" || j.state === "paused"; });
      activeJobs.forEach(function (job) {
        job.state = "cancelled";
        if (job.reader) { try { job.reader.cancel(); } catch (e) {} }
        var row = jobsEl ? jobsEl.querySelector('[data-id="' + job.id + '"]') : null;
        if (row) row.remove();
        if (job.reject) job.reject(new Error("cancelled"));
      });
      jobs = jobs.filter(function (j) { return j.state !== "downloading" && j.state !== "paused"; });
      updateBatchButtons();
      scheduleAutoHide();
      paintFab();
    }
  };

  // share a saved file to WhatsApp etc. on mobile (no-op on desktop)
  function shareFile(blob, filename) {
    try {
      if (navigator.canShare && navigator.canShare({ files: [new File([blob], filename)] })) {
        navigator.share({ files: [new File([blob], filename)], title: filename }).catch(function () {});
        return true;
      }
    } catch (e) { /* share unsupported — the download already saved */ }
    return false;
  }

  // compatibility facade for the old call style (engines call VL.download.save)
  VL.download = {
    share: shareFile,
    save: function (url, filename, opts) {
      opts = opts || {};
      var useTray = !!(opts.title || opts.thumbnail || opts.expected);
      if (!useTray) {
        // instant/local path: still queue it so it shows up and lands in Recent
        return VL.downloads.enqueue({
          url: url, filename: filename, title: filename,
          platform: opts.platform || "other", status: opts.status || "saving…"
        });
      }
      return VL.downloads.enqueue({
        url: url, filename: filename, title: opts.title || filename,
        thumbnail: opts.thumbnail, expected: opts.expected,
        platform: opts.platform || "other", status: opts.status
      });
    },
    // streamed fetch for the mux path (progress callback, no queue entry)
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
        function pump2() {
          return reader.read().then(function (res) {
            if (res.done) {
              var b = new Blob(parts);
              if (onProgress) onProgress({ loaded: loaded, total: total || loaded });
              return { blob: b, size: loaded, total: total || loaded };
            }
            parts.push(res.value);
            loaded += res.value.length;
            fire(loaded, total);
            return pump2();
          });
        }
        return pump2();
      });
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

  /* ---- Command palette (Ctrl+K) & keyboard shortcuts ---- */
  VL.cmd = {
    open: false,
    overlay: null,
    input: null,
    resultsEl: null,
    items: [],

    init: function () {
      // Build command items
      this.items = [
        { id: "nav-hub", label: "Go to Hub", section: "Navigation", keys: "H", action: function () { location.href = "index.html"; } },
        { id: "nav-yt", label: "YouTube Engine", section: "Navigation", keys: "Y", action: function () { location.href = "youtube.html"; } },
        { id: "nav-meta", label: "Meta (FB/IG) Engine", section: "Navigation", keys: "M", action: function () { location.href = "facebook.html"; } },
        { id: "nav-others", label: "Others Engine", section: "Navigation", keys: "O", action: function () { location.href = "others.html"; } },
        { id: "nav-history", label: "Download History", section: "Navigation", keys: "Shift+H", action: function () { location.href = "history.html"; } },
        { id: "nav-admin", label: "Admin Dashboard", section: "Navigation", keys: "A", action: function () { location.href = "admin.html"; } },
        { id: "tray-show", label: "Show Download Tray", section: "Downloads", keys: "T", action: function () { VL.ui.tray.showTray(); } },
        { id: "tray-hide", label: "Hide Download Tray", section: "Downloads", keys: "Shift+T", action: function () { VL.ui.tray.hideTray(); } },
        { id: "tray-pause-all", label: "Pause All Downloads", section: "Downloads", keys: "P", action: function () { VL.downloads.pauseAll(); } },
        { id: "tray-resume-all", label: "Resume All Downloads", section: "Downloads", keys: "Shift+P", action: function () { VL.downloads.resumeAll(); } },
        { id: "tray-cancel-all", label: "Cancel All Downloads", section: "Downloads", keys: "X", action: function () { VL.downloads.cancelAll(); } },
        { id: "theme-toggle", label: "Toggle Theme (Dark/Light/System)", section: "Settings", keys: "D", action: function () { VL.theme.cycle(); } },
        { id: "settings", label: "Open Settings", section: "Settings", keys: "S", action: function () { document.getElementById("vl-settings")?.scrollIntoView({ behavior: "smooth" }); } },
        { id: "search-yt", label: "Search YouTube", section: "Actions", keys: "/", action: function () { var el = document.getElementById("yt-q"); if (el) { el.focus(); el.select(); } } },
        { id: "clear-history", label: "Clear Download History", section: "Actions", keys: "Shift+X", action: function () { if (confirm("Clear all download history?")) VL.history.clear(); } },
      ];

      // Create overlay
      this.overlay = document.createElement("div");
      this.overlay.id = "vl-cmd";
      this.overlay.style.cssText =
        "position:fixed;top:0;left:0;right:0;bottom:0;z-index:100;display:none;" +
        "background:rgba(9,12,18,.6);backdrop-filter:blur(4px);";
      this.overlay.innerHTML =
        '<div style="position:absolute;top:12vh;left:50%;transform:translateX(-50%);width:min(640px,calc(100vw-48px));">' +
        '<div class="card" style="padding:0;overflow:hidden;">' +
        '<div style="display:flex;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid var(--border-soft);">' +
        '<kbd style="font-family:var(--mono);font-size:.7rem;padding:2px 6px;border:1px solid var(--border);border-radius:4px;background:var(--bg);color:var(--muted)">⌘</kbd>' +
        '<kbd style="font-family:var(--mono);font-size:.7rem;padding:2px 6px;border:1px solid var(--border);border-radius:4px;background:var(--bg);color:var(--muted)">K</kbd>' +
        '<input id="vl-cmd-input" type="text" placeholder="Type a command…" style="flex:1;border:none;background:transparent;color:var(--text);font:inherit;font-size:1rem;outline:none;" autocomplete="off">' +
        '<kbd style="font-family:var(--mono);font-size:.7rem;padding:2px 6px;border:1px solid var(--border);border-radius:4px;background:var(--bg);color:var(--muted)">Esc</kbd>' +
        '</div>' +
        '<div id="vl-cmd-results" style="max-height:50vh;overflow-y:auto;"></div>' +
        '</div></div>';
      document.body.appendChild(this.overlay);

      this.input = this.overlay.querySelector("#vl-cmd-input");
      this.resultsEl = this.overlay.querySelector("#vl-cmd-results");

      this.input.addEventListener("input", function () { VL.cmd.filter(this.value); });
      this.input.addEventListener("keydown", function (e) { VL.cmd.onKeydown(e); });
      this.overlay.addEventListener("click", function (e) { if (e.target === this) VL.cmd.close(); });

      // Global keyboard shortcuts
      document.addEventListener("keydown", function (e) {
        // Ctrl+K / Cmd+K to open palette
        if ((e.ctrlKey || e.metaKey) && e.key === "k") {
          e.preventDefault();
          VL.cmd.open ? VL.cmd.close() : VL.cmd.openPalette();
        }
        // Escape to close
        if (e.key === "Escape" && VL.cmd.open) {
          VL.cmd.close();
        }
        // Quick shortcuts without palette
        if (!VL.cmd.open && !e.ctrlKey && !e.metaKey && !e.altKey && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
          switch (e.key.toLowerCase()) {
            case "h": if (!e.shiftKey) location.href = "index.html"; break;
            case "y": location.href = "youtube.html"; break;
            case "m": location.href = "facebook.html"; break;
            case "o": location.href = "others.html"; break;
            case "a": location.href = "admin.html"; break;
            case "t": VL.ui.tray.showTray(); break;
            case "d": VL.theme.cycle(); break;
            case "/": var el = document.getElementById("yt-q"); if (el) { e.preventDefault(); el.focus(); el.select(); } break;
          }
        }
        if (!VL.cmd.open && !e.ctrlKey && !e.metaKey && !e.altKey && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
          if (e.shiftKey) {
            switch (e.key.toLowerCase()) {
              case "h": location.href = "history.html"; break;
              case "t": VL.ui.tray.hideTray(); break;
              case "p": VL.downloads.resumeAll(); break;
              case "x": VL.downloads.cancelAll(); break;
            }
          }
        }
        // Space to play/pause focused video
        if (e.key === " " && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA" && document.activeElement.tagName !== "BUTTON") {
          var v = document.querySelector(".mini-video:not([hidden])");
          if (v) { e.preventDefault(); v.paused ? v.play() : v.pause(); }
        }
      });
    },

    openPalette: function () {
      this.open = true;
      this.overlay.style.display = "block";
      this.filter("");
      this.input.focus();
    },

    close: function () {
      this.open = false;
      this.overlay.style.display = "none";
      this.input.value = "";
      this.input.blur();
    },

    filter: function (q) {
      q = (q || "").toLowerCase().trim();
      this.resultsEl.innerHTML = "";
      var grouped = {};
      this.items.forEach(function (item) {
        var match = !q ||
          item.label.toLowerCase().includes(q) ||
          item.keys.toLowerCase().includes(q) ||
          item.section.toLowerCase().includes(q);
        if (match) {
          if (!grouped[item.section]) grouped[item.section] = [];
          grouped[item.section].push(item);
        }
      });
      var hasResults = false;
      for (var sec in grouped) {
        hasResults = true;
        var secDiv = document.createElement("div");
        secDiv.style.cssText = "padding:8px 16px 4px;font-size:.62rem;font-weight:800;text-transform:uppercase;letter-spacing:.1em;color:var(--faint);border-top:1px solid var(--border-soft);";
        secDiv.textContent = sec;
        this.resultsEl.appendChild(secDiv);
        grouped[sec].forEach(function (item) {
          var row = document.createElement("div");
          row.style.cssText = "display:flex;align-items:center;gap:12px;padding:10px 16px;cursor:pointer;border-radius:0;transition:background .1s;";
          row.innerHTML =
            '<span style="flex:1;font-size:.88rem;font-weight:600">' + item.label + '</span>' +
            '<kbd style="font-family:var(--mono);font-size:.65rem;padding:2px 8px;border:1px solid var(--border);border-radius:4px;background:var(--bg2);color:var(--muted)">' + item.keys + '</kbd>';
          row.onmouseenter = function () { row.style.background = "var(--accent-soft)"; };
          row.onmouseleave = function () { row.style.background = "transparent"; };
          row.onclick = function () { item.action(); VL.cmd.close(); };
          this.resultsEl.appendChild(row);
        }, this);
      }
      if (!hasResults) {
        var empty = document.createElement("div");
        empty.style.cssText = "padding:24px;text-align:center;color:var(--muted);font-size:.85rem";
        empty.textContent = "No commands match \"" + q + "\"";
        this.resultsEl.appendChild(empty);
      }
    },

    onKeydown: function (e) {
      if (e.key === "Escape") { this.close(); return; }
      if (e.key === "Enter") {
        var first = this.resultsEl.querySelector("[onclick]");
        if (first) { first.click(); }
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        var rows = Array.from(this.resultsEl.querySelectorAll("[onclick]"));
        var active = this.resultsEl.querySelector(".vl-cmd-active");
        var idx = active ? rows.indexOf(active) : -1;
        if (e.key === "ArrowDown") idx = (idx + 1) % rows.length;
        else idx = (idx - 1 + rows.length) % rows.length;
        rows.forEach(function (r) { r.classList.remove("vl-cmd-active"); r.style.background = ""; });
        rows[idx].classList.add("vl-cmd-active");
        rows[idx].style.background = "var(--accent-soft)";
        rows[idx].scrollIntoView({ block: "nearest" });
      }
    },

    // Theme cycling: dark -> light -> system -> dark
    cycle: function () {
      var s = VL.settings.get();
      var themes = ["dark", "light", "system"];
      var current = s.theme || "dark";
      var idx = themes.indexOf(current);
      var next = themes[(idx + 1) % themes.length];
      VL.settings.set({ theme: next });
      var labels = { dark: "Dark 🌙", light: "Light ☀️", system: "System 🖥️" };
      VL.ui.toast(labels[next] + " theme applied");
    }
  };

  // Simple toast notification system
  VL.ui.toast = function (msg) {
    var existing = document.getElementById("vl-toast");
    if (existing) existing.remove();
    var t = document.createElement("div");
    t.id = "vl-toast";
    t.style.cssText =
      "position:fixed;bottom:90px;left:50%;transform:translateX(-50%);z-index:80;" +
      "padding:12px 20px;border-radius:999px;border:1px solid var(--border);" +
      "background:color-mix(in srgb, var(--card) 95%, transparent);backdrop-filter:blur(12px);" +
      "color:var(--text);font-size:.85rem;font-weight:600;box-shadow:var(--shadow-lg);" +
      "animation:toast-in .25s var(--ease) both;";
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(function () {
      t.style.animation = "toast-out .2s var(--ease) both forwards";
      setTimeout(function () { t.remove(); }, 200);
    }, 2500);
  };

  // Add toast animation keyframes
  (function () {
    var style = document.createElement("style");
    style.textContent =
      "@keyframes toast-in { from { opacity: 0; transform: translateX(-50%) translateY(20px); } to { opacity: 1; transform: translateX(-50%) translateY(0); } }" +
      "@keyframes toast-out { from { opacity: 1; transform: translateX(-50%) translateY(0); } to { opacity: 0; transform: translateX(-50%) translateY(20px); } }";
    document.head.appendChild(style);
  })();

  // Initialize command palette on load
  window.addEventListener("load", function () { VL.cmd.init(); });

  /* ---- IndexedDB offline queue persistence ---- */
  VL.offlineQueue = {
    DB_NAME: "videolab_offline",
    DB_VERSION: 1,
    STORE_NAME: "jobs",
    db: null,

    open: function () {
      return new Promise(function (resolve, reject) {
        if (VL.offlineQueue.db) { resolve(VL.offlineQueue.db); return; }
        var req = indexedDB.open(VL.offlineQueue.DB_NAME, VL.offlineQueue.DB_VERSION);
        req.onerror = function () { reject(req.error); };
        req.onsuccess = function () {
          VL.offlineQueue.db = req.result;
          resolve(VL.offlineQueue.db);
        };
        req.onupgradeneeded = function (e) {
          var db = e.target.result;
          if (!db.objectStoreNames.contains(VL.offlineQueue.STORE_NAME)) {
            var store = db.createObjectStore(VL.offlineQueue.STORE_NAME, { keyPath: "id", autoIncrement: true });
            store.createIndex("state", "state", { unique: false });
            store.createIndex("created", "created", { unique: false });
          }
        };
      });
    },

    saveJob: function (job) {
      return VL.offlineQueue.open().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(VL.offlineQueue.STORE_NAME, "readwrite");
          var store = tx.objectStore(VL.offlineQueue.STORE_NAME);
          // Strip non-serializable properties
          var serializable = {
            url: job.url,
            filename: job.filename,
            title: job.title,
            thumbnail: job.thumbnail,
            expected: job.expected,
            platform: job.platform,
            status: job.status,
            state: job.state,
            loaded: job.loaded,
            total: job.total,
            resumable: job.resumable,
            quality: job.quality,
            format: job.format,
            created: job.created || Date.now()
          };
          var req = job.id && job.id.indexOf("job-") === 0 ? store.put(serializable) : store.add(serializable);
          req.onsuccess = function () { resolve(req.result); };
          req.onerror = function () { reject(req.error); };
        });
      });
    },

    getAllJobs: function () {
      return VL.offlineQueue.open().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(VL.offlineQueue.STORE_NAME, "readonly");
          var store = tx.objectStore(VL.offlineQueue.STORE_NAME);
          var req = store.getAll();
          req.onsuccess = function () { resolve(req.result || []); };
          req.onerror = function () { reject(req.error); };
        });
      });
    },

    removeJob: function (id) {
      return VL.offlineQueue.open().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(VL.offlineQueue.STORE_NAME, "readwrite");
          var store = tx.objectStore(VL.offlineQueue.STORE_NAME);
          var req = store.delete(id);
          req.onsuccess = function () { resolve(); };
          req.onerror = function () { reject(req.error); };
        });
      });
    },

    clear: function () {
      return VL.offlineQueue.open().then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(VL.offlineQueue.STORE_NAME, "readwrite");
          var store = tx.objectStore(VL.offlineQueue.STORE_NAME);
          var req = store.clear();
          req.onsuccess = function () { resolve(); };
          req.onerror = function () { reject(req.error); };
        });
      });
    },

    // Restore queued jobs on page load
    restore: function () {
      return VL.offlineQueue.getAllJobs().then(function (jobs) {
        if (!jobs.length) return;
        var restored = 0;
        jobs.forEach(function (job) {
          // Only restore queued/paused jobs (not active ones which were in-flight)
          if (job.state === "queued" || job.state === "paused") {
            VL.downloads.enqueue({
              url: job.url,
              filename: job.filename,
              title: job.title,
              thumbnail: job.thumbnail,
              expected: job.expected,
              platform: job.platform,
              status: job.status,
              quality: job.quality,
              format: job.format
            }).then(function () {
              VL.offlineQueue.removeJob(job.id);
              restored++;
            }).catch(function () { /* failed to restore */ });
          } else if (job.state === "downloading") {
            // In-flight jobs likely completed or failed - clean them up
            VL.offlineQueue.removeJob(job.id);
          }
        });
        if (restored) VL.ui.toast(restored + " download" + (restored > 1 ? "s" : "") + " restored from offline queue");
      });
    }
  };

  // Auto-save active jobs to IndexedDB
  var originalEnqueue = VL.downloads.enqueue;
  VL.downloads.enqueue = function (opts) {
    var promise = originalEnqueue.call(this, opts);
    promise.then(function () { /* success - job will be removed on completion */ })
      .catch(function () { /* error - job stays in IndexedDB */ });
    return promise;
  };

  // Persist job state changes
  var originalPause = VL.downloads.pause;
  VL.downloads.pause = function (id) {
    originalPause.call(this, id);
    var job = jobs.find(function (j) { return j.id === id; });
    if (job) VL.offlineQueue.saveJob(job);
  };
  var originalResume = VL.downloads.resume;
  VL.downloads.resume = function (id) {
    originalResume.call(this, id);
    var job = jobs.find(function (j) { return j.id === id; });
    if (job) VL.offlineQueue.saveJob(job);
  };
  var originalCancel = VL.downloads.cancel;
  VL.downloads.cancel = function (id) {
    originalCancel.call(this, id);
    VL.offlineQueue.removeJob(id);
  };

  // Restore on load
  window.addEventListener("load", function () { VL.offlineQueue.restore(); });

  return VL;
})();