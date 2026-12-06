/* =========================================================
   HNYZ · 衡南一中编程社 — 接线分享
   ---------------------------------------------------------
   接好一桌线以后，总有人想把它发给同桌：「你就这么接」。
   截图太糊、口头说不清，所以这里给一段短码：

     HNYZ1.D:9-T:led9:a,D:GND1-T:led9:b

   把它复制走，粘到别人的页面上，那边就照原样连起来。
   没有后端、不上传、不写 localStorage —— 就是一段字符串。

   两种格式都认（省得记）：
     HNYZ1.D:9-T:led9:a,D:GND1-T:led9:b     完整
     D:9-T:led9:a,D:GND1-T:led9:b           黏在聊天里丢了前缀也行
   分隔符 - 、= 、> 都收，空白和换行忽略。
   ========================================================= */
(function (global) {
  "use strict";

  var PREFIX = "HNYZ1.";
  var MAX_WIRES = 24;

  /* 一段文字 -> 线对数组。认不出来就返回 null，让调用方去说人话 */
  function parse(text) {
    if (typeof text !== "string") return null;
    var raw = text.trim();
    if (!raw) return null;

    /* 抠出前缀右边那一段：有人会把整句「接线：HNYZ1.xxx」一起粘过来 */
    var at = raw.search(/HNYZ1\./i);
    if (at >= 0) raw = raw.slice(at + PREFIX.length);
    else if (/^接线[:：]/.test(raw)) raw = raw.replace(/^接线[:：]\s*/, "");

    raw = raw.replace(/[\u3000\s]+/g, "");
    if (!raw) return null;

    var wires = [];
    var seen = Object.create(null);
    var parts = raw.split(/[;；,，]+/);

    for (var i = 0; i < parts.length; i += 1) {
      var piece = parts[i];
      if (!piece) continue;
      /* 一根线的两端：D:9-T:led9:a / D:9=T:led9:a / D:9>T:led9:a */
      var ends = piece.split(/[-=>~]+/).filter(Boolean);
      if (ends.length !== 2) return null;
      var a = ends[0];
      var b = ends[1];
      if (!/^[A-Za-z]:[^\s]+$/.test(a) || !/^[A-Za-z]:[^\s]+$/.test(b)) return null;
      /* 端点 id 的首字母大小写不定（有人手打 D:9、有人打 d:9），统一成大写 */
      a = a.charAt(0).toUpperCase() + a.slice(1);
      b = b.charAt(0).toUpperCase() + b.slice(1);
      var key = a < b ? a + "|" + b : b + "|" + a;
      if (seen[key]) continue;
      seen[key] = 1;
      wires.push([a, b]);
      if (wires.length > MAX_WIRES) return null;
    }

    if (!wires.length) return null;
    /* 端点必须真在面包板上，否则还原出来是一堆悬空的线 */
    var known = global.HNYZ_BOARD && global.HNYZ_BOARD.PADS;
    if (known) {
      var ids = Object.create(null);
      for (var j = 0; j < known.length; j += 1) ids[known[j].id] = 1;
      for (var k = 0; k < wires.length; k += 1) {
        if (!ids[wires[k][0]] || !ids[wires[k][1]]) return null;
      }
    }
    return wires;
  }

  /* 线对数组 -> 短码 */
  function stringify(wires) {
    if (!wires || !wires.length) return "";
    var out = [];
    for (var i = 0; i < wires.length; i += 1) {
      var w = wires[i];
      if (!w || w.length < 2) continue;
      out.push(String(w[0]) + "-" + String(w[1]));
    }
    if (!out.length) return "";
    return PREFIX + out.join(",");
  }

  /* 线对数组 -> 一行一根的中文清单，给人看、给人抄。
     焊盘的中文名在 js/breadboard.js 的 PADS 里（label + kind），
     这里只负责排版，不认识 id 就原样吐回去，别让清单变成空白。 */
  function describe(wires) {
    if (!wires || !wires.length) return "";
    var pads = global.HNYZ_BOARD && global.HNYZ_BOARD.PADS;
    var byId = Object.create(null);
    if (pads) {
      for (var i = 0; i < pads.length; i += 1) byId[pads[i].id] = pads[i];
    }
    function name(id) {
      var p = byId[id];
      if (!p) return String(id);
      /* 端子上本来就有中文名（LED 正极），引脚就写「9 号脚」这种 */
      if (p.kind === "term") return p.label;
      if (p.kind === "rail") return "面包板 " + p.label + " 轨";
      if (p.kind === "pin") {
        if (p.gnd) return "GND";
        if (p.vcc) return p.label;
        return p.key + " 号脚";
      }
      return p.label || String(id);
    }
    var out = [];
    for (var j = 0; j < wires.length; j += 1) {
      var w = wires[j];
      if (!w || w.length < 2) continue;
      out.push(name(w[0]) + " → " + name(w[1]));
    }
    return out.join("\n");
  }

  global.HNYZ_WIRE_SHARE = {
    PREFIX: PREFIX,
    parse: parse,
    stringify: stringify,
    describe: describe
  };
})(window);
