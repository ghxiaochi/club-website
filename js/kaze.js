/*!
 * HNYZ · kaze 皮肤运行逻辑
 * ---------------------------------------------------------------------------
 * 宫崎骏气质的「横向分页 + 恐龙跑道索引」：
 *   · 主体是一条横向跑道（.kaze-track），每一页是一张画页（.kaze-page）；
 *   · 页面底部固定一条恐龙跑道（.kaze-rail），刻度 = 页码，恐龙站在当前页；
 *   · 鼠标滚轮到页边会换页，触摸直接横滑，键盘 ← → 换页，刻度可点。
 *
 * 独立性：只在 html[data-style="kaze"] 期间接管排布，全部改动可逆；
 * 不读取、不依赖任何其他皮肤的样式或脚本，卸载后 DOM 回到原样。
 */
(function () {
  "use strict";

  var doc = document;
  var root = doc.documentElement;
  var STYLE = "kaze";

  /* kaze 保留站点全部内容：不收起任何区块，只把它们重排成画页 */

  /* 另起一页的块：main 的直接子 section，以及内页里的大块 */
  var MAJOR = ".archive-head, #member-hero, #project-groups, #member-projects, " +
    ".gallery-board, .char-stage, article.ard, article.zc, article.df, " +
    ".ard-faq, .zc-faq, .df-fn";
  /* 自己不成页、跟着下一块走的块 */
  var ATTACH_NEXT = ".member-projects-head";
  /* 跑道之外、但在 kaze 下要搬进跑道各自成页的块（数组顺序即页序） */
  var MOVED = ["[data-dino-run]", "footer.site-footer"];
  /* 刻度上显示的短名字：没有 section-label 的页给个固定叫法 */
  var NAME_FIX = [
    { sel: "section.hero", name: "首屏" },
    { sel: ".gallery-entry-row", name: "作品集" },
    { sel: ".char-stage", name: "角色" },
    { sel: "[data-dino-run]", name: "小恐龙" },
    { sel: ".site-footer", name: "页脚" }
  ];

  /* 像素小恐龙：15×16，轮廓与站点页脚跑道那只一致，用 kaze 的墨色重绘 */
  var DINO_A = [
    "...........####",
    "..........#####",
    "..........##.##",
    "..........#####",
    ".........####..",
    ".........###...",
    "........####...",
    "........###....",
    ".......####....",
    "...###########.",
    "..#############",
    ".##############",
    "###############",
    "..############.",
    "..###......###.",
    "..###......###."
  ];
  var DINO_B = DINO_A.slice(0, 14).concat([
    "....###...###..",
    "....##.....##.."
  ]);
  var CACTUS = ["..#..", "..#..", ".###.", "..#..", "..#..", ".###.", "..#..", "..#.."];

  var state = null;

  /* --------------------------------------------------------------- 工具 */

  function reduceMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function clean(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function pad2(n) {
    return (n < 10 ? "0" : "") + n;
  }

  function on(target, type, handler, options) {
    target.addEventListener(type, handler, options);
    state.off.push(function () {
      target.removeEventListener(type, handler, options);
    });
  }

  /* 把像素位图转成 SVG：每行合并成一条 rect，边缘保持硬朗 */
  function artToSvg(rows, className) {
    var width = rows[0].length;
    var height = rows.length;
    var parts = [];
    for (var y = 0; y < height; y++) {
      var row = rows[y];
      var x = 0;
      while (x < width) {
        if (row.charAt(x) === "#") {
          var run = 1;
          while (x + run < width && row.charAt(x + run) === "#") run++;
          parts.push('<rect x="' + x + '" y="' + y + '" width="' + run + '" height="1"/>');
          x += run;
        } else {
          x++;
        }
      }
    }
    return '<svg class="' + className + '" viewBox="0 0 ' + width + " " + height +
      '" shape-rendering="crispEdges" aria-hidden="true" focusable="false">' + parts.join("") + "</svg>";
  }

  function pageName(page, index) {
    for (var i = 0; i < NAME_FIX.length; i++) {
      if (page.querySelector(NAME_FIX[i].sel)) return NAME_FIX[i].name;
    }
    var label = page.querySelector(".section-label");
    if (label) {
      var labelText = clean(label.textContent).replace(/^\d+\s*\/\s*/, "");
      if (labelText) return labelText;
    }
    var head = page.querySelector("h1, h2");
    if (head) {
      var first = head.firstChild && head.firstChild.nodeType === 3
        ? head.firstChild.nodeValue
        : head.textContent;
      var headText = clean(first);
      if (headText) return headText.length > 8 ? headText.slice(0, 8) + "…" : headText;
    }
    return "第 " + (index + 1) + " 页";
  }

  /* --------------------------------------------------------------- 跑道索引 */

  function buildRail(pages) {
    var nav = doc.createElement("nav");
    nav.className = "kaze-rail";
    nav.setAttribute("aria-label", "页面导航");
    nav.setAttribute("data-kaze-rail", "");

    var prev = doc.createElement("button");
    prev.type = "button";
    prev.className = "kaze-rail__arrow kaze-rail__arrow--prev";
    prev.setAttribute("aria-label", "上一页");
    prev.setAttribute("data-kaze-step", "-1");
    prev.textContent = "‹";

    var next = doc.createElement("button");
    next.type = "button";
    next.className = "kaze-rail__arrow kaze-rail__arrow--next";
    next.setAttribute("aria-label", "下一页");
    next.setAttribute("data-kaze-step", "1");
    next.textContent = "›";

    var track = doc.createElement("div");
    track.className = "kaze-rail__track";

    var ground = doc.createElement("span");
    ground.className = "kaze-rail__ground";
    ground.setAttribute("aria-hidden", "true");

    var list = doc.createElement("ol");
    list.className = "kaze-rail__stops";

    var pins = [];
    pages.forEach(function (page, index) {
      var name = pageName(page, index);
      var item = doc.createElement("li");
      item.className = "kaze-rail__stop";

      var pin = doc.createElement("button");
      pin.type = "button";
      pin.className = "kaze-rail__pin";
      pin.setAttribute("data-kaze-goto", String(index));
      pin.setAttribute("aria-label", "第 " + (index + 1) + " 页：" + name);

      var cactus = doc.createElement("span");
      cactus.className = "kaze-rail__cactus";
      cactus.setAttribute("aria-hidden", "true");
      cactus.innerHTML = artToSvg(CACTUS, "kaze-rail__cactus-art");

      var label = doc.createElement("span");
      label.className = "kaze-rail__name";
      label.textContent = name;

      pin.appendChild(cactus);
      pin.appendChild(label);
      item.appendChild(pin);
      list.appendChild(item);
      pins.push(pin);
    });

    var dino = doc.createElement("div");
    dino.className = "kaze-dino";
    dino.setAttribute("aria-hidden", "true");
    dino.innerHTML =
      artToSvg(DINO_A, "kaze-dino__frame kaze-dino__frame--a") +
      artToSvg(DINO_B, "kaze-dino__frame kaze-dino__frame--b");

    var status = doc.createElement("p");
    status.className = "kaze-rail__status";
    status.setAttribute("data-kaze-status", "");
    status.setAttribute("aria-live", "polite");

    track.appendChild(ground);
    track.appendChild(list);
    track.appendChild(dino);
    nav.appendChild(prev);
    nav.appendChild(track);
    nav.appendChild(next);
    nav.appendChild(status);

    return { nav: nav, track: track, pins: pins, dino: dino, status: status, prev: prev, next: next };
  }

  function setRunning(running) {
    if (state) state.rail.dino.classList.toggle("is-running", !!running);
  }

  function updateRail() {
    if (!state) return;
    var pin = state.rail.pins[state.active];
    if (!pin) return;
    state.rail.pins.forEach(function (item, index) {
      if (index === state.active) item.setAttribute("aria-current", "true");
      else item.removeAttribute("aria-current");
    });
    var dinoWidth = state.rail.dino.offsetWidth || 40;
    var x = pin.offsetLeft + pin.offsetWidth / 2 - dinoWidth / 2;
    state.rail.dino.style.setProperty("--kaze-dino-x", Math.round(x) + "px");
    state.rail.status.textContent =
      pad2(state.active + 1) + " / " + pad2(state.pages.length) + " · " +
      pageName(state.pages[state.active], state.active);
  }

  /* --------------------------------------------------------------- 翻页 */

  function setActive(index) {
    if (!state) return;
    if (index === state.active) {
      updateRail();
      return;
    }
    state.active = index;
    state.pages.forEach(function (page, i) {
      var current = i === index;
      page.classList.toggle("is-current", current);
      if (current) page.removeAttribute("inert");
      else page.setAttribute("inert", "");
    });
    updateRail();
  }

  function goTo(index, options) {
    if (!state) return;
    options = options || {};
    var last = state.pages.length - 1;
    index = Math.max(0, Math.min(last, index));
    var page = state.pages[index];
    if (options.reset !== false) page.scrollTop = 0;

    var instant = !!(options.instant || reduceMotion());
    var left = index * state.track.clientWidth;

    window.clearTimeout(state.programmaticTimer);
    state.programmatic = true;
    state.programmaticTimer = window.setTimeout(function () {
      if (state) state.programmatic = false;
    }, instant ? 80 : 760);

    if (Math.abs(state.track.scrollLeft - left) > 1) {
      window.clearTimeout(state.runTimer);
      setRunning(!instant);
      state.track.scrollTo({ left: left, behavior: instant ? "auto" : "smooth" });
      if (instant) {
        setRunning(false);
      } else {
        state.runTimer = window.setTimeout(function () {
          setRunning(false);
        }, 700);
      }
    }

    setActive(index);
    if (options.focus) {
      try {
        page.focus({ preventScroll: true });
      } catch (error) {
        page.focus();
      }
    }
    state.wheelLock = Date.now();
  }

  function onTrackScroll() {
    if (!state || state.programmatic || state.raf) return;
    state.raf = window.requestAnimationFrame(function () {
      if (!state) return;
      state.raf = 0;
      if (state.programmatic) return;
      var width = state.track.clientWidth || 1;
      setActive(Math.round(state.track.scrollLeft / width));
    });
  }

  /* 滚轮：页内先上下滚，滚到头再换页 */
  function onWheel(event) {
    if (!state || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.deltaMode !== 0) return;
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    var target = event.target;
    if (!target || !target.closest) return;
    if (target.closest(".kaze-rail")) return;
    var page = target.closest(".kaze-page");
    if (!page) return;
    if (Date.now() - state.wheelLock < 420) return;

    var atTop = page.scrollTop <= 0;
    var atBottom = page.scrollTop + page.clientHeight >= page.scrollHeight - 1;
    if (event.deltaY > 0 && atBottom) {
      event.preventDefault();
      goTo(state.active + 1);
    } else if (event.deltaY < 0 && atTop) {
      event.preventDefault();
      goTo(state.active - 1);
    }
  }

  function onKeyDown(event) {
    if (!state || event.defaultPrevented) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (doc.querySelector("dialog[open], [aria-modal='true']")) return;
    var target = event.target;
    if (target && target.closest) {
      if (target.closest("input, textarea, select, [contenteditable='true'], [role='tablist'], " +
        ".ard__tabs, .df__modes, .gallery-filters, [data-dino-run]")) return;
    }
    if (event.key === "ArrowRight") {
      event.preventDefault();
      goTo(state.active + 1, { focus: true });
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      goTo(state.active - 1, { focus: true });
    }
  }

  function scrollTargetIntoPage(target, page) {
    var top = target.getBoundingClientRect().top - page.getBoundingClientRect().top + page.scrollTop;
    page.scrollTo({
      top: Math.max(0, top - 24),
      behavior: reduceMotion() ? "auto" : "smooth"
    });
  }

  /* 站内锚点：跳到目标所在的那一页，再在页内滚到目标 */
  function onClick(event) {
    if (!state || event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var link = event.target && event.target.closest ? event.target.closest('a[href^="#"]') : null;
    if (!link) return;
    var href = link.getAttribute("href");
    if (!href || href === "#") return;
    var id = href.slice(1);
    var target = doc.getElementById(id);
    if (!target) return;

    var page = target.closest ? target.closest(".kaze-page") : null;
    if (!page) {
      /* 跳转链接（#main）和回到顶部（#top）不在任何画页里：都落到第一页 */
      if (target === doc.body || id === "top" || id === "main") {
        event.preventDefault();
        goTo(0, { focus: true });
      }
      return;
    }

    event.preventDefault();
    var index = state.pages.indexOf(page);
    if (index < 0) return;
    goTo(index, { reset: false });
    scrollTargetIntoPage(target, page);
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, "", href);
    }
  }

  function applyHash(instant) {
    var id = (window.location.hash || "").replace(/^#/, "");
    if (!id) return;
    var target = doc.getElementById(id);
    if (!target || !target.closest) return;
    var page = target.closest(".kaze-page");
    if (!page) return;
    var index = state.pages.indexOf(page);
    if (index < 0) return;
    goTo(index, { instant: instant, reset: false });
    scrollTargetIntoPage(target, page);
  }

  /* --------------------------------------------------------------- 挂载 / 卸载 */

  function mount() {
    if (state) return;
    var main = doc.getElementById("main");
    if (!main) return;
    /* 首页的 main 直接装着各个 section；内页是 main > section > .container */
    var track = main.children.length > 1 ? main : (main.querySelector(".container") || main);
    var inner = track !== main;

    state = {
      track: track,
      pages: [],
      wrappers: [],
      moved: [],
      rail: null,
      off: [],
      active: -1,
      raf: 0,
      programmatic: false,
      programmaticTimer: 0,
      runTimer: 0,
      wheelLock: 0,
      headObserver: null
    };

    /* 1. 跑道上的块按「另起一页」的规则分成画页 */
    var groups = [];
    var current = null;
    var pending = [];
    Array.prototype.forEach.call(track.children, function (node) {
      if (node.matches(ATTACH_NEXT)) {
        pending.push(node);
        return;
      }
      if (node.matches("section") || node.matches(MAJOR)) {
        current = pending.concat([node]);
        pending = [];
        groups.push(current);
      } else if (!current) {
        current = pending.concat([node]);
        pending = [];
        groups.push(current);
      } else {
        current.push(node);
      }
    });
    if (pending.length) {
      if (current) current = current.concat(pending);
      else groups.push(pending);
    }

    groups.forEach(function (group) {
      var page = doc.createElement("div");
      page.className = inner ? "kaze-page kaze-page--inner" : "kaze-page";
      page.setAttribute("tabindex", "-1");
      track.insertBefore(page, group[0]);
      group.forEach(function (node) {
        page.appendChild(node);
      });
      state.pages.push(page);
      state.wrappers.push(page);
    });

    /* 2. 跑道之外的块（恐龙跑道、页脚）搬进来，各自成页 */
    MOVED.forEach(function (selector) {
      var element = doc.querySelector(selector);
      if (!element || track.contains(element)) return;
      var page = doc.createElement("div");
      page.className = "kaze-page kaze-page--inner";
      page.setAttribute("tabindex", "-1");
      track.appendChild(page);
      state.moved.push({
        element: element,
        parent: element.parentNode,
        next: element.nextSibling
      });
      page.appendChild(element);
      state.pages.push(page);
      state.wrappers.push(page);
    });

    if (!state.pages.length) {
      state = null;
      return;
    }

    track.classList.add("kaze-track");
    root.classList.add("kaze-on");

    /* 4. 恐龙跑道索引 */
    state.rail = buildRail(state.pages);
    doc.body.appendChild(state.rail.nav);

    /* 5. 顶栏高度：跑道要正好占满剩下的视口 */
    var header = doc.querySelector(".site-header");
    var syncHead = function () {
      root.style.setProperty("--kaze-head", (header ? header.offsetHeight : 72) + "px");
      if (state) updateRail();
    };
    syncHead();
    if (window.ResizeObserver && header) {
      state.headObserver = new ResizeObserver(syncHead);
      state.headObserver.observe(header);
    }

    /* 6. 交互 */
    on(state.track, "scroll", onTrackScroll, { passive: true });
    on(state.track, "wheel", onWheel, { passive: false });
    on(doc, "keydown", onKeyDown);
    on(doc, "click", onClick);
    on(window, "resize", function () {
      if (!state) return;
      state.track.scrollTo({ left: state.active * state.track.clientWidth, behavior: "auto" });
      updateRail();
    });
    on(state.rail.nav, "click", function (event) {
      var target = event.target;
      if (!target || !target.closest) return;
      var pin = target.closest("[data-kaze-goto]");
      if (pin) {
        event.preventDefault();
        goTo(Number(pin.getAttribute("data-kaze-goto")), { focus: true });
        return;
      }
      var step = target.closest("[data-kaze-step]");
      if (step) {
        event.preventDefault();
        goTo(state.active + Number(step.getAttribute("data-kaze-step")), { focus: true });
      }
    });

    /* 7. 首帧：先落到当前页（有锚点就落到锚点所在页） */
    setActive(0);
    applyHash(true);
    window.requestAnimationFrame(updateRail);
  }

  function unmount() {
    if (!state) return;
    var current = state;

    current.off.forEach(function (off) {
      off();
    });
    if (current.headObserver) current.headObserver.disconnect();
    if (current.raf) window.cancelAnimationFrame(current.raf);
    window.clearTimeout(current.programmaticTimer);
    window.clearTimeout(current.runTimer);

    /* 画页拆开：子节点按原顺序回到跑道上 */
    current.wrappers.forEach(function (page) {
      while (page.firstChild) page.parentNode.insertBefore(page.firstChild, page);
      page.parentNode.removeChild(page);
    });

    /* 搬进来的块放回原来的位置 */
    current.moved.forEach(function (record) {
      var next = record.next;
      record.parent.insertBefore(
        record.element,
        next && next.parentNode === record.parent ? next : null
      );
    });

    current.track.classList.remove("kaze-track");
    if (current.rail.nav.parentNode) current.rail.nav.parentNode.removeChild(current.rail.nav);
    root.classList.remove("kaze-on");
    root.style.removeProperty("--kaze-head");
    state = null;
  }

  function sync() {
    var wanted = root.dataset.style === STYLE;
    if (wanted && !state) mount();
    else if (!wanted && state) unmount();
  }

  function boot() {
    sync();
    root.addEventListener("hnyz:stylechange", sync);
    if (window.MutationObserver) {
      new MutationObserver(sync).observe(root, {
        attributes: true,
        attributeFilter: ["data-style"]
      });
    }
  }

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot);
  else boot();

  window.HNYZKAZE = {
    mount: mount,
    unmount: unmount,
    active: function () {
      return !!state;
    }
  };
})();
