/* VideoLab — admin log viewer (bearer token, sessionStorage only) */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }
  var SKEY = "vl_admin_token";

  function token() { try { return sessionStorage.getItem(SKEY) || ""; } catch (e) { return ""; } }
  function setToken(t) { try { t ? sessionStorage.setItem(SKEY, t) : sessionStorage.removeItem(SKEY); } catch (e) { /* private mode */ } }

  function call(path, opts) {
    opts = opts || {};
    return fetch(VL.api.origin() + path, {
      headers: Object.assign({ Authorization: "Bearer " + token() }, opts.headers || {}),
    }).then(function (r) {
      if (r.status === 401) { setToken(""); showGate("Token rejected — locked."); throw new Error("unauthorized"); }
      return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || "HTTP " + r.status); return j; });
    });
  }

  function showGate(msg) {
    $("adm-panel").hidden = true;
    $("gate").hidden = false;
    if (msg) {
      var h = $("gate").querySelector(".hint");
      h.textContent = msg;
      h.style.color = "var(--danger, #f66)";
    }
  }

  // innerHTML is only ever built from esc()'d values below (plain text, no markup allowed through)
  function esc(s) {
    var amp = String.fromCharCode(38); // &
    var lt = String.fromCharCode(60), gt = String.fromCharCode(62);
    var quot = String.fromCharCode(34), apos = String.fromCharCode(39);
    return String(s == null ? "" : s)
      .split(amp).join(amp + "amp;")
      .split(lt).join(amp + "lt;")
      .split(gt).join(amp + "gt;")
      .split(quot).join(amp + "quot;")
      .split(apos).join(amp + "#39;");
  }

  function rows(box, cols, items) {
    var tb = $(box).querySelector("tbody");
    tb.innerHTML = "";
    if (!items.length) {
      tb.innerHTML = '<tr><td class="hint">nothing in this window</td></tr>';
      return;
    }
    items.forEach(function (it) {
      var tr = document.createElement("tr");
      cols.forEach(function (c) {
        var td = document.createElement("td");
        td.textContent = (c.value ? c.value(it) : it[c.key] ?? "—");
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
  }

  function loadSummary() {
    return call("/api/v1/admin/summary?days=" + ($("adm-days").value || "7")).then(function (d) {
      $("adm-panel").hidden = false;
      $("adm-window").textContent = "last " + d.window_days + " days · " + d.totals.requests + " requests · " + d.totals.unique_ips + " unique IPs";
      $("adm-totals").innerHTML =
        statCard(d.totals.requests, "requests") + statCard(d.totals.unique_ips, "unique IPs") +
        statCard(d.totals.ok, "ok") + statCard(d.totals.errors, "failures");
      rows("adm-platforms", [{ key: "platform" }, { key: "requests" }], d.by_platform);
      rows("adm-routes", [{ key: "route" }, { key: "requests" }, { key: "ok" }, { key: "avg_ms", value: function (r) { return (r.avg_ms || 0) + " ms"; } }], d.by_route);
      rows("adm-ips", [{ key: "ip" }, { key: "requests" }, { key: "ok" }], d.top_ips);
      rows("adm-daily", [
        { key: "day" },
        { key: "resolves" }, { key: "creates" }, { key: "cache_hits" },
        { key: "credits_est", value: function (r) { return r.credits_est; } },
        { key: "by_provider", value: function (r) { return Object.entries(r.by_provider || {}).map(function (e) { return e[0] + " " + e[1]; }).join(", "); } },
      ], d.daily_rollups);
      // fill the route filter with what actually got hit
      var sel = $("adm-f-route");
      if (sel.options.length === 1) {
        d.by_route.forEach(function (r) {
          var o = document.createElement("option");
          o.value = r.route; o.textContent = r.route;
          sel.appendChild(o);
        });
      }
    });
  }

  function statCard(value, label) {
    return '<div class="stat"><b>' + esc(value) + "</b><span>" + esc(label) + "</span></div>";
  }

  function loadLogs() {
    var q = new URLSearchParams();
    if ($("adm-f-route").value) q.set("route", $("adm-f-route").value);
    if ($("adm-f-platform").value) q.set("platform", $("adm-f-platform").value);
    if ($("adm-f-ip").value.trim()) q.set("ip", $("adm-f-ip").value.trim());
    if ($("adm-f-err").checked) q.set("ok", "0");
    q.set("limit", "200");
    return call("/api/v1/admin/logs?" + q.toString()).then(function (d) {
      var tb = $("adm-logs").querySelector("tbody");
      tb.innerHTML = "";
      if (!d.logs.length) { tb.innerHTML = '<tr><td colspan="7" class="hint">no rows match</td></tr>'; return; }
      d.logs.forEach(function (l) {
        var tr = document.createElement("tr");
        tr.innerHTML =
          "<td>" + esc(l.at.replace("T", " ").slice(0, 19)) + "</td>" +
          "<td>" + esc(l.ip) + "</td>" +
          "<td>" + esc(l.route) + "</td>" +
          "<td>" + esc(l.platform || "—") + "</td>" +
          "<td>" + esc(l.provider || "—") + "</td>" +
          '<td class="' + (l.ok ? "" : "log-bad") + '">' + esc(l.code) + "</td>" +
          "<td>" + esc(l.ms) + "</td>";
        tb.appendChild(tr);
      });
    });
  }

  function unlock() {
    var raw = $("adm-token").value.trim();
    if (!raw) return;
    // Support multiple tokens (comma-separated) - try each until one works
    var tokens = raw.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
    tryNext(0);

    function tryNext(i) {
      if (i >= tokens.length) {
        showGate("Unlock failed: none of the provided tokens worked");
        return;
      }
      var t = tokens[i];
      setToken(t);
      fetch(VL.api.origin() + "/api/v1/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + t },
        body: JSON.stringify({ token: t }),
      }).then(function (r) { return r.json(); }).then(function (j) {
        if (j.status !== "ok") throw new Error(j.error || "rejected");
        $("gate").hidden = true;
        return Promise.all([loadSummary(), loadLogs()]);
      }).catch(function (e) {
        // Try next token
        tryNext(i + 1);
      });
    }
  }

  $("adm-open").onclick = unlock;
  $("adm-token").addEventListener("keydown", function (e) { if (e.key === "Enter") unlock(); });
  $("adm-refresh").onclick = function () { loadSummary().then(loadLogs); };
  $("adm-days").onchange = loadSummary;
  $("adm-lock").onclick = function () { setToken(""); showGate("Locked — token cleared from this tab."); };
  $("adm-f-apply").onclick = loadLogs;

  // Auto-unlock on page load: try each stored token (comma-separated)
  var stored = token();
  if (stored) {
    var storedTokens = stored.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
    tryStored(0);
  }

  function tryStored(i) {
    if (i >= storedTokens.length) return; // give up silently, user will enter manually
    var t = storedTokens[i];
    setToken(t);
    fetch(VL.api.origin() + "/api/v1/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + t },
      body: JSON.stringify({ token: t }),
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (j.status === "ok") {
        $("gate").hidden = true;
        Promise.all([loadSummary(), loadLogs()]);
      } else {
        tryStored(i + 1);
      }
    }).catch(function () { tryStored(i + 1); });
  }
})();