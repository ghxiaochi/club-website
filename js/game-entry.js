/* =========================================================
   HNYZ · 首页隐藏小游戏入口
   一个低对比度像素点，点开是「Deepy 深海突围」与「社团模拟器」。
   两份游戏共用这一个入口，样式和 DOM 都由本脚本维护，不污染全局。
   ========================================================= */
(function () {
  "use strict";

  if (document.documentElement.dataset.lite === "2") return;

  var style = document.createElement("style");
  style.textContent = [
    ".secret-games__dot{position:fixed;left:14px;bottom:14px;z-index:40;width:22px;height:22px;padding:0;border:0;border-radius:50%;background:transparent;color:currentColor;opacity:.16;font:700 16px/1 monospace;cursor:pointer;transition:opacity .18s ease,transform .18s ease}",
    ".secret-games__dot:hover,.secret-games__dot:focus-visible{opacity:.85;transform:scale(1.15);outline:2px solid currentColor;outline-offset:3px}",
    ".secret-games{position:fixed;left:14px;bottom:44px;z-index:41;width:min(250px,calc(100vw - 28px));padding:12px;border:1px solid rgba(125,211,252,.35);border-radius:10px;background:#081426;color:#e2f3ff;box-shadow:0 12px 34px rgba(0,0,0,.42);font:13px/1.5 system-ui,sans-serif}",
    ".secret-games[hidden]{display:none}",
    ".secret-games__title{margin:0 0 8px;font-size:11px;letter-spacing:.14em;color:#7dd3fc;text-transform:uppercase}",
    ".secret-games__link{display:block;padding:8px 10px;border-radius:6px;color:inherit;text-decoration:none}",
    ".secret-games__link:hover,.secret-games__link:focus-visible{background:rgba(125,211,252,.14);outline:none}",
    ".secret-games__link small{display:block;color:#9bb7cc;font-size:11px}",
    'html[data-lite="1"] .secret-games__dot{transition:none}',
    "@media (prefers-reduced-motion:reduce){.secret-games__dot{transition:none}}"
  ].join("");
  document.head.appendChild(style);

  var dot = document.querySelector("[data-secret-dot]");
  if (!dot) {
    dot = document.createElement("button");
    dot.type = "button";
    dot.className = "secret-games__dot";
    dot.setAttribute("data-secret-dot", "");
    dot.setAttribute("aria-label", "隐藏小游戏");
    dot.textContent = "·";
    document.body.appendChild(dot);
  }
  dot.removeAttribute("hidden");
  dot.setAttribute("aria-haspopup", "dialog");
  dot.setAttribute("aria-expanded", "false");

  var menu = document.createElement("div");
  menu.className = "secret-games";
  menu.id = "secret-games-menu";
  menu.hidden = true;
  menu.setAttribute("role", "dialog");
  menu.setAttribute("aria-label", "隐藏小游戏");
  menu.innerHTML =
    '<p class="secret-games__title">// hidden games</p>' +
    '<a class="secret-games__link" href="surge.html">Deepy 深海突围<small>俯视角割草肉鸽 · 10 分钟一局</small></a>' +
    '<a class="secret-games__link" href="club.html">社团模拟器<small>从一间机房到星辰大海</small></a>';
  document.body.appendChild(menu);

  function sound(name) {
    if (window.HNYZ_SFX && typeof window.HNYZ_SFX.play === "function") {
      window.HNYZ_SFX.play(name, { volume: 0.22 });
    }
  }

  function setOpen(open) {
    menu.hidden = !open;
    dot.setAttribute("aria-expanded", String(open));
    if (open) {
      sound("click");
      var first = menu.querySelector("a");
      if (first) first.focus();
    }
  }

  dot.addEventListener("click", function (event) {
    event.stopPropagation();
    setOpen(menu.hidden);
  });

  document.addEventListener("click", function (event) {
    if (!menu.hidden && !menu.contains(event.target) && event.target !== dot) setOpen(false);
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !menu.hidden) {
      setOpen(false);
      dot.focus();
    }
  });
})();
