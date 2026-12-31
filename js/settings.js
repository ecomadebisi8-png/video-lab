/* VideoLab — settings card wiring (hub page) */
(function () {
  "use strict";
  function $(id) { return document.getElementById(id); }

  function load() {
    var s = VL.settings.get();
    $("set-quality").value = s.defaultQuality;
    $("set-audio").value = s.audioFormat;
    $("set-provider").value = s.provider;
    $("set-theme").value = s.theme || "dark";
    $("set-endpoint").value = localStorage.getItem("vl_api_endpoint") || "";
  }

  function save() {
    VL.settings.set({
      defaultQuality: $("set-quality").value,
      audioFormat: $("set-audio").value,
      provider: $("set-provider").value,
      theme: $("set-theme").value,
    });
    var ep = $("set-endpoint").value.trim();
    if (ep) VL.api.setEndpoint(ep);
    var note = $("set-note");
    if (note) {
      note.textContent = "Saved ✓";
      setTimeout(function () { note.textContent = ""; }, 2000);
    }
  }

  var btn = document.createElement("button");
  btn.className = "btn primary";
  btn.type = "button";
  btn.textContent = "Save settings";
  btn.style.marginTop = "14px";
  btn.onclick = save;
  var card = $("vl-settings");
  if (card) {
    card.appendChild(btn);
    var note = document.createElement("span");
    note.id = "set-note";
    note.className = "hint";
    note.style.marginLeft = "10px";
    card.appendChild(note);
  }
  if ($("set-quality")) load();
})();