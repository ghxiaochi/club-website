/* 手机端底部快捷导航：只在 ≤900px 由 mobile.css 显示，桌面端完全不可见。 */
(function () {
  if (document.querySelector(".mobile-dock")) return;

  var file = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  if (!/\.html$/.test(file)) file = "index.html";
  var isIndex = file === "index.html";
  var active = "index";
  if (/^(projects|arduino|zaco|drawfunc)\.html$/.test(file)) active = "projects";
  else if (file === "gallery.html") active = "gallery";
  else if (file === "member.html") active = "member";
  else if (/^(cells|surge|club|dino)\.html$/.test(file)) active = "games";

  var items = [
    {
      id: "index",
      label: "首页",
      href: isIndex ? "#top" : "index.html#top",
      icon: '<path d="M3.5 10.8 12 3.6l8.5 7.2v8.7a1 1 0 0 1-1 1h-5.2v-6.1H9.7v6.1H4.5a1 1 0 0 1-1-1z"/>'
    },
    {
      id: "projects",
      label: "项目",
      href: isIndex ? "#projects" : "projects.html",
      icon: '<path d="M4 7.2 12 3l8 4.2v9.6L12 21l-8-4.2z"/><path d="M4 7.2 12 11.4l8-4.2M12 11.4V21"/>'
    },
    {
      id: "gallery",
      label: "相册",
      href: "gallery.html",
      icon: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="m4.5 17 4.7-4.4 3.2 3 2.6-2.3 4.5 3.7"/>'
    },
    {
      id: "member",
      label: "成员",
      href: "member.html",
      icon: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3.5 19c.6-3.3 2.6-5 5.5-5s4.9 1.7 5.5 5"/><path d="M15.4 5.7a3 3 0 0 1 0 5.4M17.2 14.2c1.8.6 2.8 2 3.2 4.1"/>'
    },
    {
      id: "games",
      label: "游戏",
      href: "cells.html",
      icon: '<path d="M7.2 8.5h9.6a4.2 4.2 0 0 1 4.1 5l-.8 3.7a2.4 2.4 0 0 1-4.2 1.1l-1.5-1.8H9.6l-1.5 1.8a2.4 2.4 0 0 1-4.2-1.1l-.8-3.7a4.2 4.2 0 0 1 4.1-5Z"/><path d="M8.2 11v3.2M6.6 12.6h3.2M15.5 11.6h.1M17.8 13.7h.1"/>'
    }
  ];

  var nav = document.createElement("nav");
  nav.className = "mobile-dock";
  nav.setAttribute("aria-label", "移动端快捷导航");
  nav.innerHTML = items.map(function (it) {
    var current = it.id === active;
    return '<a class="mobile-dock__item' + (current ? " is-active" : "") + '" href="' + it.href + '"' +
      (current ? ' aria-current="page"' : "") + '>' +
      '<span class="mobile-dock__icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' + it.icon + "</svg></span>" +
      '<span class="mobile-dock__label">' + it.label + "</span></a>";
  }).join("");
  document.body.appendChild(nav);
})();
