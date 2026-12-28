/* HNYZ 触控按键布局：掌机按键可拖拽、位置持久化（归一化到视口）、可恢复默认。
   两个游戏共用同一套实现：初始化时传入按键选择器与存储键，正常游玩时加载已保存布局。 */
(function () {
  "use strict";

  var cfg = null;
  var buttons = [];
  var editing = false;
  var drag = null;
  var bar = null;
  var saved = null;
  var MARGIN = 6;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  function keyOf(el) {
    return el.getAttribute("data-pad-key") || el.getAttribute("data-cells-slot") ||
      (el.getAttribute("data-cells-touch") ? "touch-" + el.getAttribute("data-cells-touch") : "") ||
      el.getAttribute("data-action") || "";
  }

  function readSaved() {
    try {
      var raw = JSON.parse(window.localStorage.getItem(cfg.storageKey) || "null");
      if (!raw || typeof raw !== "object" || !raw.positions || typeof raw.positions !== "object") return null;
      var out = {};
      Object.keys(raw.positions).forEach(function (k) {
        var p = raw.positions[k];
        if (!p || typeof p !== "object") return;
        var x = Number(p.x), y = Number(p.y);
        if (!isFinite(x) || !isFinite(y)) return;
        out[k] = { x: clamp(x, 0, 1), y: clamp(y, 0, 1) };
      });
      return Object.keys(out).length ? out : null;
    } catch (e) { return null; }
  }

  function writeSaved() {
    try {
      if (saved) window.localStorage.setItem(cfg.storageKey, JSON.stringify({ v: 1, positions: saved }));
      else window.localStorage.removeItem(cfg.storageKey);
    } catch (e) { /* 隐私模式或存满：只影响持久化 */ }
  }

  function applyFixed(el, pct) {
    if (!el || !el.offsetWidth || !el.offsetHeight) return false; // 隐藏时量不到尺寸，等它显示后再放
    var w = el.offsetWidth, h = el.offsetHeight;
    var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    var left = clamp(pct.x * vw - w / 2, MARGIN, Math.max(MARGIN, vw - w - MARGIN));
    var top = clamp(pct.y * vh - h / 2, MARGIN, Math.max(MARGIN, vh - h - MARGIN));
    el.style.position = "fixed";
    el.style.left = Math.round(left) + "px";
    el.style.top = Math.round(top) + "px";
    el.style.right = "auto";
    el.style.bottom = "auto";
    el.style.margin = "0";
    el.style.zIndex = String((cfg && cfg.zIndex) || 45);
    el.classList.add("is-pad-custom");
    return true;
  }

  function clearFixed(el) {
    ["position", "left", "top", "right", "bottom", "margin", "zIndex"].forEach(function (p) { el.style[p] = ""; });
    el.classList.remove("is-pad-custom");
    delete el.dataset.padPct;
  }

  function currentPct(el) {
    var r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    return { x: clamp((r.left + r.width / 2) / vw, 0, 1), y: clamp((r.top + r.height / 2) / vh, 0, 1) };
  }

  function refreshButtons() {
    buttons = Array.prototype.slice.call(document.querySelectorAll(cfg.selector));
  }

  function applySaved() {
    refreshButtons();
    if (!saved) { buttons.forEach(clearFixed); return; }
    buttons.forEach(function (el) {
      var p = saved[keyOf(el)];
      if (p && applyFixed(el, p)) el.dataset.padPct = p.x.toFixed(5) + "," + p.y.toFixed(5);
    });
  }

  function captureAll() {
    var out = {};
    buttons.forEach(function (el) {
      var p = currentPct(el);
      if (p) out[keyOf(el)] = p;
    });
    if (Object.keys(out).length) saved = out;
  }

  function collides(el, left, top) {
    var w = el.offsetWidth || 48, h = el.offsetHeight || 48;
    var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    var x1 = left, y1 = top, x2 = left + w, y2 = top + h;
    for (var i = 0; i < buttons.length; i++) {
      var o = buttons[i];
      if (o === el) continue;
      var r = o.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      var ox = Math.min(x2, r.right) - Math.max(x1, r.left);
      var oy = Math.min(y2, r.bottom) - Math.max(y1, r.top);
      if (ox <= 0 || oy <= 0) continue;
      var ratio = (ox * oy) / Math.max(1, Math.min(w * h, r.width * r.height));
      if (ratio > 0.35) return true;
    }
    return false;
  }

  function ensureBar() {
    if (bar) return bar;
    bar = document.createElement("div");
    bar.className = "pad-layout-bar";
    bar.hidden = true;
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "触控按键布局");
    bar.innerHTML = '<span class="pad-layout-bar__hint">拖动按键调整位置</span>' +
      '<button type="button" data-pad-reset>恢复默认</button>' +
      '<button type="button" data-pad-done>完成</button>';
    bar.addEventListener("click", function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest("button") : null;
      if (!t) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (t.hasAttribute("data-pad-reset")) reset();
      else if (t.hasAttribute("data-pad-done")) setEditing(false);
    });
    document.body.appendChild(bar);
    return bar;
  }

  function setEditing(on) {
    if (on === editing) return;
    if (on) {
      refreshButtons();
      if (!buttons.some(function (b) { return b.offsetWidth > 0 && b.offsetHeight > 0; })) return; // 这里没有可见的掌机按键
      saved = saved || readSaved();
      captureAll();
      buttons.forEach(function (el) {
        var p = saved[keyOf(el)];
        if (p) applyFixed(el, p);
        el.classList.add("is-layout-editing");
      });
      editing = true;
      document.documentElement.classList.add("pad-layout-active");
      document.body.classList.add("pad-layout-active");
      if (ensureBar()) bar.hidden = false;
    } else {
      refreshButtons();
      var out = {};
      buttons.forEach(function (el) {
        var p = currentPct(el);
        if (p) out[keyOf(el)] = p;
        el.classList.remove("is-layout-editing");
      });
      if (Object.keys(out).length) saved = out;
      writeSaved();
      editing = false;
      document.documentElement.classList.remove("pad-layout-active");
      document.body.classList.remove("pad-layout-active");
      if (bar) bar.hidden = true;
      applySaved();
    }
    if (cfg && typeof cfg.onChange === "function") cfg.onChange(editing);
  }

  function reset() {
    saved = null;
    try { window.localStorage.removeItem(cfg.storageKey); } catch (e) { /* ignore */ }
    if (editing) {
      editing = false;
      buttons.forEach(function (el) { el.classList.remove("is-layout-editing", "is-dragging"); });
      document.documentElement.classList.remove("pad-layout-active");
      document.body.classList.remove("pad-layout-active");
      if (bar) bar.hidden = true;
      if (cfg && typeof cfg.onChange === "function") cfg.onChange(false);
    }
    refreshButtons();
    buttons.forEach(clearFixed);
  }

  function onDown(ev) {
    if (!editing) return;
    var btn = ev.target && ev.target.closest ? ev.target.closest(cfg.selector) : null;
    if (!btn) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    var r = btn.getBoundingClientRect();
    drag = { el: btn, id: ev.pointerId, dx: ev.clientX - r.left, dy: ev.clientY - r.top, left: r.left, top: r.top };
    if (btn.setPointerCapture) { try { btn.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ } }
    btn.classList.add("is-dragging");
  }

  function onMove(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    var el = drag.el;
    var w = el.offsetWidth || 48, h = el.offsetHeight || 48;
    var vw = window.innerWidth || 360, vh = window.innerHeight || 640;
    var left = clamp(ev.clientX - drag.dx, MARGIN, Math.max(MARGIN, vw - w - MARGIN));
    var top = clamp(ev.clientY - drag.dy, MARGIN, Math.max(MARGIN, vh - h - MARGIN));
    if (collides(el, left, top)) return;
    drag.left = left; drag.top = top;
    el.style.left = Math.round(left) + "px";
    el.style.top = Math.round(top) + "px";
  }

  function onUp(ev) {
    if (!drag || ev.pointerId !== drag.id) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    drag.el.classList.remove("is-dragging");
    drag = null;
  }

  function onClick(ev) {
    if (!editing) return;
    var btn = ev.target && ev.target.closest ? ev.target.closest(cfg.selector) : null;
    if (!btn) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
  }

  function onResize() {
    if (editing) return;
    applySaved();
  }

  function init(opts) {
    if (!opts || !opts.selector || !opts.storageKey) return null;
    cfg = opts;
    saved = readSaved();
    applySaved();
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("pointermove", onMove, true);
    document.addEventListener("pointerup", onUp, true);
    document.addEventListener("pointercancel", onUp, true);
    document.addEventListener("click", onClick, true);
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    // 按键可能一开始是隐藏的（如深海突围的冲刺键只在局内出现），显示后再按保存的归一化位置摆放
    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function (entries) {
        if (editing) return;
        entries.forEach(function (entry) {
          var el = entry.target;
          if (!el.offsetWidth || !el.offsetHeight) return;
          var p = saved && saved[keyOf(el)];
          var tag = p ? p.x.toFixed(5) + "," + p.y.toFixed(5) : "";
          if (p && el.dataset.padPct !== tag) {
            if (applyFixed(el, p)) el.dataset.padPct = tag;
          }
        });
      });
      refreshButtons();
      buttons.forEach(function (b) { ro.observe(b); });
    }
    return api;
  }

  function toggle() { setEditing(!editing); return editing; }
  var api = {
    init: init,
    toggle: toggle,
    setEditing: setEditing,
    isEditing: function () { return editing; },
    reset: reset,
    apply: applySaved,
    keyOf: keyOf
  };
  window.HNYZ_PAD = api;
})();
