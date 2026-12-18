/*!
 * HNYZ · kaze 皮肤运行逻辑 —— 漫画分镜格墙
 *
 * kaze 不沿用其他皮肤的上下滚动，也不沿用横向翻页：整页是一张漫画分镜格墙，
 * 每一格是一块内容；点一格（或方向键选中后回车）把它放大成整页阅读，
 * 其余格退场。底部一条分镜条是索引，站点自己的像素小恐龙站在当前那一格上。
 *
 * 独立实现：只用 css/skin-kaze.css、html[data-style="kaze"]、.kaze- 前缀；
 * 不引用其他任何皮肤的样式、模板或规则。
 *
 * 像素恐龙的位图逐字取自 js/dino.js 的 DINO_FRAMES（44×47，两帧），
 * 保证和站点页脚跑道是同一只恐龙。
 */
(function () {
  "use strict";

  var doc = document;
  var root = doc.documentElement;
  var STYLE = "kaze";

  /* ------------------------------------------------------------------
     一、像素素材（与 js/dino.js 一致）
     ------------------------------------------------------------------ */
  var DINO_FRAMES = [
    [
      "............................................",
      "............................................",
      "........................################....",
      "........................################....",
      "......................####################..",
      "......................####..##############..",
      "......................####..##############..",
      "......................####################..",
      "......................####################..",
      "......................####################..",
      "......................####################..",
      "......................####################..",
      "......................####################..",
      "......................##########............",
      "......................##########............",
      "......................################......",
      "......................################......",
      "..##................##########..............",
      "..##................##########..............",
      "..##.............#############..............",
      "..##.............#############..............",
      "..####........####################..........",
      "..####........####################..........",
      "..######....##################..##..........",
      "..######....##################..##..........",
      "..############################..............",
      "..############################..............",
      "..############################..............",
      "..############################..............",
      "....##########################..............",
      "....########################................",
      "......######################................",
      "......######################................",
      "........##################..................",
      "........##################..................",
      "..........##############....................",
      "..........##############....................",
      "............######..####....................",
      "............######..####....................",
      "............####......##....................",
      "............####......##....................",
      "............##........##....................",
      "............##........##....................",
      "............####......####..................",
      "............####......####..................",
      "............................................",
      "............................................",
    ],
    [
      "............................................",
      "............................................",
      "........................################....",
      "........................################....",
      "......................####################..",
      "......................####..##############..",
      "......................####..##############..",
      "......................####################..",
      "......................####################..",
      "......................####################..",
      "......................####################..",
      "......................####################..",
      "......................####################..",
      "......................##########............",
      "......................##########............",
      "......................################......",
      "......................################......",
      "..##................##########..............",
      "..##................##########..............",
      "..##.............#############..............",
      "..##.............#############..............",
      "..####........####################..........",
      "..####........####################..........",
      "..######....##################..##..........",
      "..######....##################..##..........",
      "..############################..............",
      "..############################..............",
      "..############################..............",
      "..############################..............",
      "....##########################..............",
      "....########################................",
      "......######################................",
      "......######################................",
      "........##################..................",
      "........##################..................",
      "..........##############....................",
      "..........##############....................",
      "............######..####....................",
      "............######..####....................",
      "............####......##....................",
      "............####......##....................",
      "............##........####..................",
      "............####............................",
      "............####............................",
      "............####............................",
      "............................................",
      "............................................",
    ],
  ];


  var DINO_W = DINO_FRAMES.length ? DINO_FRAMES[0][0].length : 44;
  var DINO_H = DINO_FRAMES.length ? DINO_FRAMES[0].length : 47;

  /* ------------------------------------------------------------------
     二、分镜规则
     ------------------------------------------------------------------ */
  /* 内页里各自成格的大块 */
  var MAJOR =
    ".archive-head, #member-hero, #project-groups, #member-projects, " +
    ".gallery-board, .char-stage, article.ard, article.zc, article.df, " +
    ".ard-faq, .zc-faq, .df-fn";
  /* 自己不成格、跟着下一块走的块 */
  var ATTACH_NEXT = ".project-toolbar, .member-projects-head, .gallery-filters, #render-note";
  /* 跑道之外、要在 kaze 下搬进分镜墙各自成格的块（数组顺序即页序） */
  var MOVED = ["[data-dino-run]", "footer.site-footer"];
  var SKIP_TAGS = ["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "LINK"];
  /* 刻度上的短名字：优先用固定叫法 */
  var NAME_FIX = [
    { sel: "section.hero", name: "首屏" },
    { sel: ".hnyz-ticker", name: "首屏" },
    { sel: ".gallery-entry-row", name: "作品集" },
    { sel: ".char-stage", name: "角色" },
    { sel: "[data-dino-run]", name: "小恐龙" },
    { sel: ".site-footer", name: "页脚" },
    { sel: ".archive-head", name: "归档" },
    { sel: "#member-hero", name: "成员" },
    { sel: "#project-groups", name: "项目" },
    { sel: "#member-projects", name: "作品" },
    { sel: ".gallery-board", name: "画廊" },
    { sel: "article.ard", name: "接线" },
    { sel: "article.zc", name: "装置" },
    { sel: "article.df", name: "绘图" },
    { sel: ".ard-faq", name: "问答" },
    { sel: ".zc-faq", name: "问答" },
    { sel: ".df-fn", name: "函数" },
    { sel: ".ladder-play", name: "跑一局" },
    { sel: ".ladder-board", name: "天梯" }
  ];

  /* 十二列网格上每一行的格宽分配（各行之和恒为 12），按行号轮换，版面才像漫画 */
  var GRID_COLS = 12;
  var SPAN_PATTERNS = {
    1: [[12]],
    2: [[7, 5], [5, 7], [6, 6]],
    3: [[5, 4, 3], [4, 5, 3], [3, 5, 4], [6, 3, 3]],
    4: [[3, 3, 3, 3], [4, 3, 2, 3], [3, 2, 4, 3], [2, 3, 3, 4]],
    5: [[3, 2, 2, 2, 3], [2, 3, 3, 2, 2], [2, 2, 3, 3, 2]],
    6: [[2, 2, 2, 2, 2, 2], [3, 2, 2, 2, 2, 1]]
  };

  var SFX = { open: "啪", close: "嗒", next: "唰", prev: "嗖", jump: "咚" };

  var state = null;
  var listeners = [];
  var themeObserver = null;
  var savedTheme = null;

  /* ------------------------------------------------------------------
     三、小工具
     ------------------------------------------------------------------ */
  function reduceMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  /* kaze 只有浅色一套稿：进去时把深浅色钉成浅色，出来时还回去 */
  function forceLight() {
    if (root.dataset.theme !== "light") root.dataset.theme = "light";
    var meta = doc.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", "#fffdf6");
  }

  function watchTheme() {
    if (themeObserver || !window.MutationObserver) return;
    themeObserver = new MutationObserver(function () {
      if (state && root.dataset.theme !== "light") forceLight();
    });
    themeObserver.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  }

  function releaseTheme() {
    if (themeObserver) {
      themeObserver.disconnect();
      themeObserver = null;
    }
    if (savedTheme) root.dataset.theme = savedTheme;
    savedTheme = null;
  }

  function clean(text) {
    return String(text || "").replace(/\s+/g, " ").trim();
  }

  function on(target, type, handler, options) {
    var opts = options || false;
    target.addEventListener(type, handler, opts);
    listeners.push({ t: target, y: type, h: handler, o: opts });
  }

  function offAll() {
    while (listeners.length) {
      var l = listeners.pop();
      l.t.removeEventListener(l.y, l.h, l.o);
    }
  }



  /* 位图转内联 SVG：同一行连续的像素合并成一条 rect */
  function artToSvg(rows, cls, fill) {
    var w = rows.length ? rows[0].length : 1;
    var h = rows.length || 1;
    var parts = [];
    var y;
    var x;
    for (y = 0; y < h; y++) {
      var line = rows[y];
      x = 0;
      while (x < w) {
        if (line.charAt(x) !== "#") { x += 1; continue; }
        var run = 1;
        while (line.charAt(x + run) === "#") run += 1;
        parts.push('<rect x="' + x + '" y="' + y + '" width="' + run + '" height="1"/>');
        x += run;
      }
    }
    return (
      '<svg class="' + cls + '" viewBox="0 0 ' + w + " " + h + '" aria-hidden="true" ' +
      'focusable="false" shape-rendering="crispEdges" fill="' + fill + '">' +
      parts.join("") +
      "</svg>"
    );
  }

  /* ------------------------------------------------------------------
     四、分镜：把页面拆成「格」
     ------------------------------------------------------------------ */
  function pageName(group, index) {
    var i;
    var j;
    var t;
    for (i = 0; i < NAME_FIX.length; i++) {
      for (j = 0; j < group.length; j++) {
        if (group[j].matches(NAME_FIX[i].sel)) return NAME_FIX[i].name;
      }
    }
    for (j = 0; j < group.length; j++) {
      var label = group[j].querySelector(".section-label");
      if (label) {
        t = clean(label.textContent).replace(/^[0-9]+\s*[\/·|]\s*/, "");
        if (t) return t;
      }
    }
    for (j = 0; j < group.length; j++) {
      var head = group[j].querySelector("h1, h2, h3");
      if (head) {
        t = clean(head.textContent);
        if (t) return t.length > 10 ? t.slice(0, 10) + "…" : t;
      }
    }
    return "第 " + (index + 1) + " 格";
  }

  function collectGroups(main) {
    var groups = [];
    var tops = [];
    var i;
    var el;

    for (i = 0; i < main.children.length; i++) {
      el = main.children[i];
      if (SKIP_TAGS.indexOf(el.tagName) >= 0) continue;
      tops.push(el);
    }

    if (tops.length >= 2) {
      /* 首页：main 的每个直接子块各成一格；跑马灯只是首屏的装饰，跟着上一格走 */
      for (i = 0; i < tops.length; i++) {
        el = tops[i];
        if (el.classList.contains("hnyz-ticker")) {
          if (groups.length) groups[groups.length - 1].push(el);
          else groups.push([el]);
          continue;
        }
        groups.push([el]);
      }
    } else {
      /* 内页：main 只有一个外壳，往里找 .container，再按 MAJOR 拆格 */
      var scope = tops[0] || main;
      var inner = scope.querySelector(":scope > .container") || scope;
      var pending = [];
      for (i = 0; i < inner.children.length; i++) {
        el = inner.children[i];
        if (SKIP_TAGS.indexOf(el.tagName) >= 0) continue;
        if (el.matches(MAJOR)) {
          groups.push(pending.concat([el]));
          pending = [];
        } else if (el.matches(ATTACH_NEXT)) {
          pending.push(el);
        } else if (groups.length) {
          groups[groups.length - 1].push(el);
        } else {
          pending.push(el);
        }
      }
      if (pending.length) {
        if (groups.length) groups[groups.length - 1] = groups[groups.length - 1].concat(pending);
        else groups.push(pending);
      }
    }

    /* 跑道之外的块：只要还没被算进某一格，就各自成格 */
    MOVED.forEach(function (sel) {
      var node = doc.querySelector(sel);
      if (!node) return;
      for (var k = 0; k < groups.length; k++) {
        if (groups[k].indexOf(node) >= 0) return;
      }
      if (node.closest && node.closest("[data-kaze-wall]")) return;
      groups.push([node]);
    });

    return groups.filter(function (g) { return g.length > 0; });
  }

  /* ------------------------------------------------------------------
     五、分镜条（索引）+ 小恐龙
     ------------------------------------------------------------------ */
  function buildStrip(panels) {
    var nav = doc.createElement("nav");
    nav.className = "kaze-strip";
    nav.setAttribute("aria-label", "分镜导航");
    nav.setAttribute("data-kaze-strip", "");

    var prev = doc.createElement("button");
    prev.type = "button";
    prev.className = "kaze-strip__arrow";
    prev.setAttribute("data-kaze-step", "-1");
    prev.setAttribute("aria-label", "上一格");
    prev.textContent = "‹";

    var next = doc.createElement("button");
    next.type = "button";
    next.className = "kaze-strip__arrow";
    next.setAttribute("data-kaze-step", "1");
    next.setAttribute("aria-label", "下一格");
    next.textContent = "›";

    var rail = doc.createElement("div");
    rail.className = "kaze-strip__rail";
    rail.setAttribute("data-kaze-rail", "");

    var inner = doc.createElement("div");
    inner.className = "kaze-strip__inner";

    var list = doc.createElement("ol");
    list.className = "kaze-strip__list";

    var cells = [];
    panels.forEach(function (p, index) {
      var item = doc.createElement("li");
      item.className = "kaze-strip__item";

      var cell = doc.createElement("button");
      cell.type = "button";
      cell.className = "kaze-strip__cell";
      cell.setAttribute("data-kaze-goto", String(index));
      cell.setAttribute("aria-label", "第 " + (index + 1) + " 格：" + p.name);

      var no = doc.createElement("span");
      no.className = "kaze-strip__no";
      no.setAttribute("aria-hidden", "true");
      no.textContent = String(index + 1);

      var name = doc.createElement("span");
      name.className = "kaze-strip__name";
      name.setAttribute("aria-hidden", "true");
      name.textContent = p.name;

      cell.appendChild(no);
      cell.appendChild(name);
      item.appendChild(cell);
      list.appendChild(item);
      cells.push(cell);
    });

    /* 小恐龙：两帧跑动，站点页脚那只的同一份位图 */
    var dino = doc.createElement("div");
    dino.className = "kaze-dino";
    dino.setAttribute("aria-hidden", "true");
    var body = doc.createElement("span");
    body.className = "kaze-dino__body";
    body.innerHTML =
      artToSvg(DINO_FRAMES[0], "kaze-dino__frame kaze-dino__frame--a", "currentColor") +
      artToSvg(DINO_FRAMES[1], "kaze-dino__frame kaze-dino__frame--b", "currentColor");
    dino.appendChild(body);

    /* 速度线：只在恐龙跑的时候出现 */
    var speed = doc.createElement("span");
    speed.className = "kaze-speed";
    speed.setAttribute("aria-hidden", "true");
    dino.appendChild(speed);

    var say = doc.createElement("p");
    say.className = "kaze-say";
    say.setAttribute("aria-hidden", "true");
    var sayText = doc.createElement("span");
    sayText.className = "kaze-say__text";
    say.appendChild(sayText);

    var sfx = doc.createElement("p");
    sfx.className = "kaze-sfx";
    sfx.setAttribute("aria-hidden", "true");

    var status = doc.createElement("p");
    status.className = "kaze-strip__status";
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");

    inner.appendChild(list);
    inner.appendChild(dino);
    inner.appendChild(sfx);
    rail.appendChild(inner);
    nav.appendChild(prev);
    nav.appendChild(rail);
    nav.appendChild(next);
    nav.appendChild(status);
    /* 气泡挂在分镜条上、向上溢出到画面里，不会被轨道裁掉 */
    nav.appendChild(say);

    return {
      nav: nav,
      rail: rail,
      inner: inner,
      cells: cells,
      dino: dino,
      say: say,
      sayText: sayText,
      sfx: sfx,
      status: status
    };
  }

  /* ------------------------------------------------------------------
     六、状态
     ------------------------------------------------------------------ */
  function say(text, word) {
    if (!state) return;
    var strip = state.strip;
    strip.sayText.textContent = text;

    /* 气泡跟着恐龙走：以分镜条为坐标系，夹在条的宽度之内 */
    var x = typeof state.lastX === "number" ? state.lastX : 0;
    var base = strip.rail.offsetLeft + (strip.rail.scrollLeft || 0) + x;
    var room = strip.nav.clientWidth - strip.say.offsetWidth - 6;
    strip.say.style.left = Math.max(4, Math.min(base, room)) + "px";

    strip.say.classList.remove("is-on");
    void strip.say.offsetWidth;
    strip.say.classList.add("is-on");
    clearTimeout(state.sayTimer);
    state.sayTimer = setTimeout(function () {
      if (state) state.strip.say.classList.remove("is-on");
    }, 2600);

    if (!word) return;
    strip.sfx.textContent = word;
    strip.sfx.style.left = Math.round(x + DINO_W + 6) + "px";
    strip.sfx.classList.remove("is-on");
    void strip.sfx.offsetWidth;
    strip.sfx.classList.add("is-on");
    clearTimeout(state.sfxTimer);
    state.sfxTimer = setTimeout(function () {
      if (state) state.strip.sfx.classList.remove("is-on");
    }, 760);
  }

  function setIndex(index, opts) {
    if (!state) return;
    opts = opts || {};
    var n = state.panels.length;
    if (index < 0) index = 0;
    if (index > n - 1) index = n - 1;
    state.index = index;

    state.panels.forEach(function (p, i) {
      var current = i === index;
      p.el.classList.toggle("is-current", current);
      p.cell.classList.toggle("is-current", current);
      p.cell.setAttribute("aria-current", current ? "true" : "false");
    });

    var cell = state.panels[index].cell;
    var x = cell.offsetLeft + cell.offsetWidth / 2 - DINO_W / 2;
    var dino = state.strip.dino;

    if (!opts.silent && !reduceMotion()) {
      dino.classList.add("is-running");
      clearTimeout(state.runTimer);
      state.runTimer = setTimeout(function () {
        if (state) state.strip.dino.classList.remove("is-running");
      }, 560);
    }
    if (typeof state.lastX === "number") {
      dino.classList.toggle("is-flip", x < state.lastX - 1);
    }
    state.lastX = x;
    dino.style.transform = "translate3d(" + Math.round(x) + "px,0,0)";

    say(state.panels[index].name, opts.sfx || "");

    state.strip.status.textContent =
      "第 " + (index + 1) + " 格，共 " + n + " 格：" + state.panels[index].name;

    var rail = state.strip.rail;
    if (rail.scrollWidth > rail.clientWidth + 1) {
      var target = cell.offsetLeft + cell.offsetWidth / 2 - rail.clientWidth / 2;
      rail.scrollTo({
        left: Math.max(0, target),
        behavior: reduceMotion() ? "auto" : "smooth"
      });
    }
  }

  /* 墙模式里按方向找最近的一格：按几何位置算，格大小不一时也不会走错 */
  function nearest(from, dir) {
    var a = state.panels[from].el.getBoundingClientRect();
    var ax = a.left + a.width / 2;
    var ay = a.top + a.height / 2;
    var best = -1;
    var bestD = Infinity;
    var horizontal = dir === "left" || dir === "right";

    state.panels.forEach(function (p, i) {
      if (i === from) return;
      var b = p.el.getBoundingClientRect();
      var dx = b.left + b.width / 2 - ax;
      var dy = b.top + b.height / 2 - ay;
      if (dir === "right" && dx <= 4) return;
      if (dir === "left" && dx >= -4) return;
      if (dir === "down" && dy <= 4) return;
      if (dir === "up" && dy >= -4) return;
      var primary = horizontal ? Math.abs(dx) : Math.abs(dy);
      var cross = horizontal ? Math.abs(dy) : Math.abs(dx);
      var d = primary + cross * 2.2;
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  }

  function focusPanel(index) {
    var p = state.panels[index];
    if (!p) return;
    try { p.open.focus({ preventScroll: true }); } catch (error) { p.open.focus(); }
  }

  function step(delta) {
    if (!state) return;
    var n = state.panels.length;
    var next = state.index + delta;
    if (next < 0) next = 0;
    if (next > n - 1) next = n - 1;
    if (next === state.index) return;
    if (state.mode === "read") {
      open(next);
    } else {
      setIndex(next, { sfx: delta > 0 ? SFX.next : SFX.prev });
      focusPanel(next);
    }
  }

  /* ------------------------------------------------------------------
     七、放大读格 / 回到分镜墙
     ------------------------------------------------------------------ */
  function enterRead(index) {
    var p = state.panels[index];
    var first = p.el.getBoundingClientRect();

    state.mode = "read";
    state.wall.classList.add("is-reading");
    root.classList.add("kaze-reading");
    state.panels.forEach(function (q, i) {
      var active = i === index;
      q.el.classList.toggle("is-active", active);
      if (active) q.body.removeAttribute("inert");
      else q.body.setAttribute("inert", "");
    });
    p.body.scrollTop = 0;

    if (reduceMotion() || state.fresh) return;
    var last = p.el.getBoundingClientRect();
    var dx = first.left - last.left;
    var dy = first.top - last.top;
    var sx = first.width / Math.max(1, last.width);
    var sy = first.height / Math.max(1, last.height);
    p.el.style.transformOrigin = "0 0";
    p.el.style.transition = "none";
    p.el.style.transform =
      "translate(" + dx + "px," + dy + "px) scale(" + sx + "," + sy + ")";
    void p.el.offsetWidth;
    p.el.style.transition = "transform .46s var(--kaze-ease)";
    p.el.style.transform = "none";
    clearTimeout(state.flipTimer);
    state.flipTimer = setTimeout(function () {
      if (!state) return;
      p.el.style.transition = "";
      p.el.style.transform = "";
      p.el.style.transformOrigin = "";
    }, 520);
  }

  function open(index) {
    if (!state) return;
    if (index < 0 || index >= state.panels.length) return;

    if (state.mode === "read") {
      if (state.index === index) return;
      setIndex(index, { sfx: SFX.next });
      state.panels.forEach(function (q, i) {
        var active = i === index;
        q.el.classList.toggle("is-active", active);
        if (active) q.body.removeAttribute("inert");
        else q.body.setAttribute("inert", "");
      });
      state.panels[index].body.scrollTop = 0;
      return;
    }

    setIndex(index, { sfx: SFX.open });
    enterRead(index);
    state.fresh = false;
  }

  function close() {
    if (!state || state.mode !== "read") return;
    var p = state.panels[state.index];
    var last = p.el.getBoundingClientRect();

    state.mode = "wall";
    state.wall.classList.remove("is-reading");
    root.classList.remove("kaze-reading");
    state.panels.forEach(function (q) {
      q.el.classList.remove("is-active");
      q.body.setAttribute("inert", "");
    });

    say(p.name, SFX.close);
    void p.el.offsetWidth;
    focusPanel(state.index);

    if (reduceMotion()) return;
    var first = p.el.getBoundingClientRect();
    var dx = last.left - first.left;
    var dy = last.top - first.top;
    var sx = last.width / Math.max(1, first.width);
    var sy = last.height / Math.max(1, first.height);
    p.el.style.transformOrigin = "0 0";
    p.el.style.transition = "none";
    p.el.style.transform =
      "translate(" + dx + "px," + dy + "px) scale(" + sx + "," + sy + ")";
    void p.el.offsetWidth;
    p.el.style.transition = "transform .4s var(--kaze-ease)";
    p.el.style.transform = "none";
    clearTimeout(state.flipTimer);
    state.flipTimer = setTimeout(function () {
      if (!state) return;
      p.el.style.transition = "";
      p.el.style.transform = "";
      p.el.style.transformOrigin = "";
    }, 460);
  }

  function jumpTo(target) {
    if (!state) return;
    var panel = target.closest ? target.closest("[data-kaze-panel]") : null;
    if (!panel) {
      if (state.mode === "read") close();
      return;
    }
    var index = -1;
    for (var i = 0; i < state.panels.length; i++) {
      if (state.panels[i].el === panel) { index = i; break; }
    }
    if (index < 0) return;

    if (state.mode !== "read" || state.index !== index) open(index);

    var body = state.panels[index].body;
    var top =
      target.getBoundingClientRect().top -
      body.getBoundingClientRect().top +
      body.scrollTop;
    body.scrollTo({
      top: Math.max(0, top - 18),
      behavior: reduceMotion() ? "auto" : "smooth"
    });
    if (!target.matches("a,button,input,select,textarea,[tabindex]")) {
      target.setAttribute("tabindex", "-1");
    }
    try { target.focus({ preventScroll: true }); } catch (error) { /* 忽略 */ }
  }

  /* ------------------------------------------------------------------
     八、事件
     ------------------------------------------------------------------ */
  function onClick(event) {
    if (!state) return;
    var t = event.target;
    if (!t || !t.closest) return;

    var openBtn = t.closest("[data-kaze-open]");
    if (openBtn) {
      event.preventDefault();
      open(Number(openBtn.getAttribute("data-kaze-open")));
      return;
    }

    var backBtn = t.closest("[data-kaze-back]");
    if (backBtn) {
      event.preventDefault();
      close();
      return;
    }

    var gotoBtn = t.closest("[data-kaze-goto]");
    if (gotoBtn) {
      event.preventDefault();
      var gi = Number(gotoBtn.getAttribute("data-kaze-goto"));
      if (state.mode === "read") open(gi);
      else setIndex(gi, { sfx: SFX.jump });
      return;
    }

    var stepBtn = t.closest("[data-kaze-step]");
    if (stepBtn) {
      event.preventDefault();
      step(Number(stepBtn.getAttribute("data-kaze-step")));
      return;
    }

    var link = t.closest("a[href]");
    if (!link) return;
    var href = link.getAttribute("href") || "";
    if (href.charAt(0) !== "#" || href.length < 2) return;
    var id;
    try { id = decodeURIComponent(href.slice(1)); } catch (error) { id = href.slice(1); }
    var target = doc.getElementById(id);
    if (!target) return;
    event.preventDefault();
    jumpTo(target);
  }

  function onKeyDown(event) {
    if (!state) return;
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    var t = event.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" ||
        t.tagName === "SELECT" || t.isContentEditable)) return;

    if (state.mode === "read") {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
        return;
      }
      if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
        if (t && t.closest && t.closest("pre, code, .code-line, table")) return;
        event.preventDefault();
        step(event.key === "ArrowRight" ? 1 : -1);
      }
      return;
    }

    var dir = null;
    if (event.key === "ArrowRight") dir = "right";
    else if (event.key === "ArrowLeft") dir = "left";
    else if (event.key === "ArrowDown") dir = "down";
    else if (event.key === "ArrowUp") dir = "up";
    else if (event.key === "Home") {
      event.preventDefault();
      setIndex(0, { sfx: SFX.jump });
      focusPanel(0);
      return;
    } else if (event.key === "End") {
      event.preventDefault();
      setIndex(state.panels.length - 1, { sfx: SFX.jump });
      focusPanel(state.panels.length - 1);
      return;
    }
    if (!dir) return;
    event.preventDefault();
    var next = nearest(state.index, dir);
    if (next < 0) return;
    setIndex(next, { sfx: dir === "right" || dir === "down" ? SFX.next : SFX.prev });
    focusPanel(next);
  }

  function onResize() {
    if (!state) return;
    clearTimeout(state.resizeTimer);
    state.resizeTimer = setTimeout(function () {
      if (!state) return;
      layout();
      setIndex(state.index, { silent: true });
    }, 120);
  }

  function applyHash() {
    if (!state) return;
    var raw = (window.location.hash || "").replace(/^#/, "");
    if (!raw) return;
    var id;
    try { id = decodeURIComponent(raw); } catch (error) { id = raw; }
    var target = doc.getElementById(id);
    if (target) jumpTo(target);
  }

  /* 读格时的左右滑动：只在内容本身不能横向滚动时才算翻格 */
  function onTouchStart(event) {
    if (!state || state.mode !== "read") return;
    var touch = event.changedTouches && event.changedTouches[0];
    if (!touch) return;
    state.touch = { x: touch.clientX, y: touch.clientY };
  }

  function onTouchEnd(event) {
    if (!state || state.mode !== "read" || !state.touch) return;
    var touch = event.changedTouches && event.changedTouches[0];
    var start = state.touch;
    state.touch = null;
    if (!touch) return;
    var dx = touch.clientX - start.x;
    var dy = touch.clientY - start.y;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 2.2) return;
    var body = state.panels[state.index].body;
    if (body.scrollWidth > body.clientWidth + 2) return;
    step(dx < 0 ? 1 : -1);
  }

  /* ------------------------------------------------------------------
     九、版面
     ------------------------------------------------------------------ */
  function layout() {
    if (!state) return;
    var n = state.panels.length;
    var box = state.wall.getBoundingClientRect();
    var aspect = box.width / Math.max(1, box.height);
    var rows;

    if (n <= 1) rows = 1;
    else if (n === 2) rows = aspect >= 1 ? 1 : 2;
    else rows = Math.max(2, Math.ceil(Math.sqrt(n / aspect)));
    if (rows > n) rows = n;

    var perRow = [];
    var i;
    var base = Math.floor(n / rows);
    var rem = n % rows;
    for (i = 0; i < rows; i++) perRow.push(base + (i < rem ? 1 : 0));

    state.wall.style.setProperty("--kaze-rows", String(rows));

    var idx = 0;
    for (var r = 0; r < rows; r++) {
      var count = perRow[r];
      var patterns = SPAN_PATTERNS[count];
      var spans = patterns ? patterns[r % patterns.length] : null;
      if (!spans) {
        spans = [];
        var b = Math.floor(GRID_COLS / count);
        var rm = GRID_COLS % count;
        for (i = 0; i < count; i++) spans.push(b + (i < rm ? 1 : 0));
      }
      var col = 1;
      for (i = 0; i < count; i++) {
        var panel = state.panels[idx];
        idx += 1;
        if (!panel) break;
        panel.el.style.gridColumn = col + " / span " + spans[i];
        panel.el.style.gridRow = String(r + 1);
        col += spans[i];
      }
    }
  }

  /* ------------------------------------------------------------------
     十、挂载 / 卸载
     ------------------------------------------------------------------ */
  function mount() {
    if (state) return;
    var main = doc.querySelector("main");
    if (!main) return;

    var groups = collectGroups(main);
    if (!groups.length) return;

    var wall = doc.createElement("div");
    wall.className = "kaze-wall";
    wall.setAttribute("data-kaze-wall", "");

    var panels = [];
    groups.forEach(function (group, index) {
      var name = pageName(group, index);

      var section = doc.createElement("section");
      section.className = "kaze-panel";
      section.setAttribute("data-kaze-panel", String(index));
      section.setAttribute("aria-label", "第 " + (index + 1) + " 格：" + name);

      var openBtn = doc.createElement("button");
      openBtn.type = "button";
      openBtn.className = "kaze-panel__open";
      openBtn.setAttribute("data-kaze-open", String(index));
      openBtn.setAttribute(
        "aria-label",
        "第 " + (index + 1) + " 格：" + name + "，点击放大阅读"
      );

      var head = doc.createElement("header");
      head.className = "kaze-panel__head";

      var no = doc.createElement("span");
      no.className = "kaze-panel__no";
      no.setAttribute("aria-hidden", "true");
      no.textContent = String(index + 1);

      var nm = doc.createElement("span");
      nm.className = "kaze-panel__name";
      nm.setAttribute("aria-hidden", "true");
      nm.textContent = name;

      var back = doc.createElement("button");
      back.type = "button";
      back.className = "kaze-panel__back";
      back.setAttribute("data-kaze-back", "");
      back.setAttribute("aria-label", "回到分镜墙");
      back.textContent = "← 分镜";

      head.appendChild(no);
      head.appendChild(nm);
      head.appendChild(back);

      var body = doc.createElement("div");
      body.className = "kaze-panel__body";

      var home = [];
      group.forEach(function (el) {
        home.push({
          el: el,
          parent: el.parentNode,
          index: Array.prototype.indexOf.call(el.parentNode.children, el)
        });
        body.appendChild(el);
      });

      section.appendChild(openBtn);
      section.appendChild(head);
      section.appendChild(body);
      wall.appendChild(section);

      panels.push({
        el: section,
        open: openBtn,
        back: back,
        body: body,
        name: name,
        home: home,
        cell: null
      });
    });

    main.appendChild(wall);

    var strip = buildStrip(panels);
    panels.forEach(function (p, i) { p.cell = strip.cells[i]; });
    doc.body.appendChild(strip.nav);

    state = {
      wall: wall,
      panels: panels,
      strip: strip,
      index: 0,
      mode: "wall",
      fresh: true,
      lastX: null,
      touch: null,
      runTimer: 0,
      sayTimer: 0,
      sfxTimer: 0,
      flipTimer: 0,
      resizeTimer: 0
    };

    root.classList.add("kaze-on");
    panels.forEach(function (p) { p.body.setAttribute("inert", ""); });

    /* kaze 只有浅色稿：先记下用户原来的深浅色，再钉成浅色 */
    savedTheme = root.dataset.theme || null;
    forceLight();
    watchTheme();

    on(doc, "click", onClick);
    on(doc, "keydown", onKeyDown);
    on(doc, "touchstart", onTouchStart, { passive: true });
    on(doc, "touchend", onTouchEnd, { passive: true });
    on(window, "resize", onResize);
    on(window, "hashchange", applyHash);

    layout();
    setIndex(0, { silent: true });
    applyHash();
    state.fresh = false;
  }

  function unmount() {
    if (!state) return;
    offAll();
    clearTimeout(state.runTimer);
    clearTimeout(state.sayTimer);
    clearTimeout(state.sfxTimer);
    clearTimeout(state.flipTimer);
    clearTimeout(state.resizeTimer);

    state.panels.forEach(function (p) {
      p.el.style.transform = "";
      p.el.style.transition = "";
      p.el.style.transformOrigin = "";
      p.body.removeAttribute("inert");
      p.body.scrollTop = 0;
    });

    if (state.strip.nav.parentNode) state.strip.nav.parentNode.removeChild(state.strip.nav);
    if (state.wall.parentNode) state.wall.parentNode.removeChild(state.wall);

    /* 把搬走的块按原序号插回原父节点 */
    var buckets = [];
    state.panels.forEach(function (p) {
      p.home.forEach(function (h) {
        var bucket = null;
        for (var i = 0; i < buckets.length; i++) {
          if (buckets[i].parent === h.parent) bucket = buckets[i];
        }
        if (!bucket) { bucket = { parent: h.parent, list: [] }; buckets.push(bucket); }
        bucket.list.push(h);
      });
    });
    buckets.forEach(function (bucket) {
      bucket.list.sort(function (a, b) { return a.index - b.index; });
      bucket.list.forEach(function (h) {
        var ref = bucket.parent.children[h.index] || null;
        bucket.parent.insertBefore(h.el, ref);
      });
    });

    root.classList.remove("kaze-on");
    root.classList.remove("kaze-reading");
    releaseTheme();
    state = null;
  }

  function sync() {
    var active = root.dataset.style === STYLE;
    if (active && !state) mount();
    else if (!active && state) unmount();
  }

  function boot() {
    sync();
    /* hnyz:stylechange 由 skins.js 在 document 上派发，必须挂在 document 上 */
    doc.addEventListener("hnyz:stylechange", sync);
  }

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", boot);
  else boot();
})();
