/* HNYZ 存档终端：把站内三个游戏的存档导出成一个 JSON 文件，或从文件导入。
   只认白名单里的三个存档键，值必须是 JSON 对象，导入前由用户确认覆盖。 */
(function () {
  "use strict";
  var KEYS = ["hnyz:cells-save-v1", "hnyz:surge:v1", "hnyz:club:v1"];
  var NAMES = { "hnyz:cells-save-v1": "细胞回廊", "hnyz:surge:v1": "深海突围", "hnyz:club:v1": "社团模拟器" };
  var MAX_BYTES = 2 * 1024 * 1024;

  function exportText() {
    var saves = {};
    KEYS.forEach(function (k) {
      try { var v = window.localStorage.getItem(k); if (v != null) saves[k] = v; } catch (e) { /* 读不到就跳过 */ }
    });
    return JSON.stringify({ app: "hnyz", version: 1, exportedAt: new Date().toISOString(), saves: saves }, null, 2);
  }

  function download() {
    var text = exportText();
    var blob = new Blob([text], { type: "application/json" });
    var url = URL.createObjectURL(blob);
    var d = new Date();
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    var a = document.createElement("a");
    a.href = url;
    a.download = "hnyz-save-" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + pad(d.getHours()) + pad(d.getMinutes()) + ".json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    return Object.keys(JSON.parse(text).saves).length;
  }

  function parse(text) {
    if (typeof text !== "string" || !text || text.length > MAX_BYTES) return { ok: false, error: "文件过大或不是文本" };
    var obj;
    try { obj = JSON.parse(text); } catch (e) { return { ok: false, error: "不是有效的 JSON 文件" }; }
    if (!obj || typeof obj !== "object" || obj.app !== "hnyz" || !obj.saves || typeof obj.saves !== "object") return { ok: false, error: "不是 HNYZ 存档文件" };
    var saves = {};
    var names = [];
    KEYS.forEach(function (k) {
      var v = obj.saves[k];
      if (typeof v !== "string" || v.length > MAX_BYTES) return;
      try {
        var inner = JSON.parse(v);
        if (!inner || typeof inner !== "object" || Array.isArray(inner)) return;
      } catch (e) { return; }
      saves[k] = v;
      names.push(NAMES[k]);
    });
    if (!names.length) return { ok: false, error: "文件里没有可导入的存档" };
    return { ok: true, saves: saves, names: names };
  }

  function importText(text) {
    var r = parse(text);
    if (!r.ok) return r;
    try {
      Object.keys(r.saves).forEach(function (k) { window.localStorage.setItem(k, r.saves[k]); });
    } catch (e) { return { ok: false, error: "写入本地存储失败" }; }
    return r;
  }

  function say(el, text) {
    if (el) el.textContent = text;
    else if (window.alert) window.alert(text);
  }

  // 选文件 → 校验 → 确认覆盖 → 导入 → 刷新页面
  function pickAndImport(statusEl) {
    var input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json,.json";
    input.addEventListener("change", function () {
      var f = input.files && input.files[0];
      if (!f) return;
      if (f.size > MAX_BYTES) { say(statusEl, "文件过大"); return; }
      var reader = new FileReader();
      reader.onload = function () {
        var text = String(reader.result || "");
        var r = parse(text);
        if (!r.ok) { say(statusEl, r.error); return; }
        if (!window.confirm("将覆盖以下存档：" + r.names.join("、") + "。确定导入吗？")) { say(statusEl, "已取消"); return; }
        var w = importText(text);
        if (!w.ok) { say(statusEl, w.error); return; }
        say(statusEl, "已导入 " + w.names.join("、") + "，正在刷新…");
        setTimeout(function () { window.location.reload(); }, 600);
      };
      reader.readAsText(f);
    });
    input.click();
  }

  window.HNYZ_SAVE = { KEYS: KEYS, exportText: exportText, download: download, parse: parse, importText: importText, pickAndImport: pickAndImport };
})();
