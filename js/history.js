/* VideoLab — history page logic */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  function platformLabel(p) {
    var map = { youtube: "YouTube", meta: "Meta (FB/IG)", tiktok: "TikTok", x: "X/Twitter", link: "Direct link", local: "Local file", other: "Other" };
    return map[p] || p || "—";
  }

  function extFromName(name) {
    var m = String(name || "").match(/\.([a-z0-9]{2,5})$/i);
    return m ? m[1].toUpperCase() : "FILE";
  }

  function fmtDate(ts) {
    var d = new Date(ts);
    return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  function render(list) {
    var tb = $("hist-table").querySelector("tbody");
    tb.innerHTML = "";
    var empty = $("hist-empty");
    if (!list.length) {
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    list.forEach(function (x) {
      var tr = document.createElement("tr");
      tr.innerHTML =
        '<td><span class="ri-name" style="cursor:pointer" title="' + x.name + '">' + x.name + '</span></td>' +
        '<td><span class="ri-ext p-' + x.platform + '" style="font-size:.6rem;padding:2px 6px">' + platformLabel(x.platform) + '</span></td>' +
        '<td><span class="ri-ext" style="background:var(--card2);border-color:var(--border);font-family:var(--mono)">' + extFromName(x.name) + '</span></td>' +
        '<td><span class="ri-meta" style="font-family:var(--mono)">' + (x.size ? VL.fmt.bytes(x.size) : "—") + '</span></td>' +
        '<td><span class="ri-meta" style="font-family:var(--mono)">' + fmtDate(x.at) + '</span></td>' +
        '<td><button class="jc" type="button" title="Re-download" style="min-width:auto;padding:6px 10px">↓</button></td>';
      tr.querySelector("button").onclick = function () {
        if (x.platform === "local") {
          VL.state.show($("hist-empty"), "error", "Local files cannot be re-downloaded from history — pick the file again.");
          return;
        }
        // Navigate to the appropriate engine page with the URL
        var target = "others.html";
        if (x.platform === "youtube") target = "youtube.html";
        else if (x.platform === "meta") target = "facebook.html";
        // Store the URL for the target page to pick up
        sessionStorage.setItem("vl_history_redownload", JSON.stringify({ url: x.url || "", title: x.name, platform: x.platform }));
        location.href = target;
      };
      tb.appendChild(tr);
    });
  }

  function load() {
    var list = VL.history.list();
    // Add platform info to each item for filtering (stored in the item)
    // The history stores platform in each item already
    var filtered = list;
    var search = $("hist-search").value.trim().toLowerCase();
    var plat = $("hist-platform").value;
    if (search) {
      filtered = filtered.filter(function (x) {
        return x.name.toLowerCase().includes(search) ||
          platformLabel(x.platform).toLowerCase().includes(search) ||
          extFromName(x.name).toLowerCase().includes(search);
      });
    }
    if (plat) {
      filtered = filtered.filter(function (x) { return x.platform === plat; });
    }
    render(filtered);
  }

  $("hist-search").addEventListener("input", load);
  $("hist-platform").addEventListener("change", load);
  $("hist-clear").onclick = function () {
    if (!confirm("Clear all download history?")) return;
    VL.history.clear();
    load();
  };

  // Load on page show
  load();

  // Check for re-download request from history page
  var rd = sessionStorage.getItem("vl_history_redownload");
  if (rd) {
    sessionStorage.removeItem("vl_history_redownload");
    try {
      var data = JSON.parse(rd);
      // The engine pages will handle this
      window.vlHistoryRedownload = data;
    } catch (e) {}
  }
})();