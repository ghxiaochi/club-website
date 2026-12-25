/* =========================================================
   HNYZ · 终端风的四板块工作台（HNYZ TTY）
   ---------------------------------------------------------
   把首页当成一块 12 列的方块矩阵，而不是一页可以滚的网页：

     · 顶栏    品牌 + 会话名 + 实时时钟，右侧是原顶栏的按钮区；
     · 左栏    四个板块（概览 / 关于 / 作品 / 加入），竖排、编号 0-3；
     · 中区    当前板块的方块矩阵：每个方块是一块面板，
               大小按 12 列切（7+5、5+4+3 这类），内容全部落在方块里；
     · 右栏    本板块的方块索引（点一下滚到那块）+ 上下板块 + 会话状态；
     · 底栏    一条真的能敲的 shell，和 dsh 的输入行 / 状态条同构。

   切板块的动效是「旧矩阵缩小淡出、新矩阵从略大缩回并淡入」，
   方块再按顺序错峰浮起，不做整页跳转。

   交互参照 ccch1mneyyy/dsh-TUI 的界面结构：左侧 rail 选会话、
   中间主区、右侧 contextual panel、底部输入行与状态条。
   几何为零，全是排版。

   只在终端风首页由 js/skins.js 的 syncTerm() 调 HNYZTUI.sync()。
   内页维持琥珀纸带不动。
   ========================================================= */
(function () {
  "use strict";

  /* ---------------------------------------------------------
     四个板块：顺序就是侧栏顺序，cmd 是命令行里能敲的名字
     --------------------------------------------------------- */
  var INDEX_BLOCKS = [
    { id: "overview", cmd: "overview", en: "OVERVIEW", zh: "概览", title: "launchpad", sub: "社团速览 · 会话入口" },
    { id: "about",    cmd: "about",    en: "ABOUT",    zh: "关于", title: "man hnyz(1)", sub: "这是个什么样的社团" },
    { id: "work",     cmd: "work",     en: "WORK",     zh: "作品", title: "git log ~/repos", sub: "做出来的东西 · 能用的资源" },
    { id: "join",     cmd: "join",     en: "JOIN",     zh: "加入", title: "ssh newmember@hnyz", sub: "怎么来 · 问什么 · 在哪聊" }
  ];

  /* 内页会换成自己那套板块，所以这里是可变的 */
  var BLOCKS = INDEX_BLOCKS;

  var QQ = "1098931492";
  var MAIL = "483677268@qq.com";

  /* ---------------------------------------------------------
     小工具
     --------------------------------------------------------- */
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c];
    });
  }

  function pad(n) { return ("0" + n).slice(-2); }

  /* 数据文件的版本号跟着「自己这个脚本的 ?v=」走。
     以前这里写死了一串旧版本号，发版时忘了同步，取回来的是旧快照，
     还会被 SW 当成「非版本化资源」按另一套缓存策略处理。 */
  var VER = (function () {
    /* 打包之后这个脚本被并进 j-xxx.min.js，currentScript 指着 bundle，
       文件名的 ?v= 还是同一个值。合并脚本时 bundle 开头塞了 HNYZ_V，
       优先用那个；单独加载时退回读自己的 src。 */
    var ver = window.HNYZ_V;
    if (!ver) {
      var src = document.currentScript && document.currentScript.src;
      var hit = src && /[?&]v=([^&]+)/.exec(src);
      ver = hit && hit[1];
    }
    return "?v=" + (ver || "20261226a");
  })();

  var mq = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  function motionOK() { return !(mq && mq.matches); }

  /* 行构建器：给每一行编个号，入场时按 34ms 错峰打印 */
  var lineIdx = 0;
  function L(html, cls) {
    return '<p class="tty-ln' + (cls ? " " + cls : "") + '" style="--i:' + (lineIdx++) + '">' + html + "</p>";
  }

  /* 仪表条（btop 味）：label + 方条 + 读数 */
  function meter(label, ratio, value, note) {
    var pct = Math.round(ratio * 100);
    return '<div class="tty-meter" style="--i:' + (lineIdx++) + '">' +
      '<span class="tty-meter__label">' + esc(label) + "</span>" +
      '<span class="tty-bar" aria-hidden="true"><i style="width:' + pct + '%"></i></span>' +
      '<span class="tty-meter__val">' + esc(value) + (note ? ' <em>' + esc(note) + "</em>" : "") + "</span>" +
      "</div>";
  }

  function copyBtn(text, label) {
    return '<button type="button" class="tty-cp" data-copy="' + esc(text) + '">' + esc(label) + "</button>";
  }

  /* ---------------------------------------------------------
     形象：dsh-TUI 的 Deepy（42×30 像素鲸鱼）
     原素材是按调色板索引的帧，这里换成 canvas 播放，
     静态首帧仍走 <img>，脚本没跑到也不会留一块空白。
     --------------------------------------------------------- */
  var DEEPY_W = 42;
  var DEEPY_H = 30;
  var DEEPY_SRC = "images/deepy/idle.webp";
  var DEEPY_IDLE = "idle";
  var deepyData = null;
  var deepyLoading = false;
  var deepyWaiters = [];
  var deepyCtx = null;
  var deepyAnim = DEEPY_IDLE;
  var deepyStart = 0;
  var deepyFrame = 0;
  var deepyTimer = 0;
  var deepyNext = 0;
  var deepyCache = {};

  function deepyBox(cell, label, interactive) {
    return '<span class="tty-deepy"' + (cell ? ' style="--cell:' + cell + 'px"' : "") +
      (label ? ' role="img"' + (interactive ? ' tabindex="0"' : "") + ' aria-label="' + esc(label) + '"' : ' aria-hidden="true"') + ">" +
      '<img class="tty-deepy__img" src="' + DEEPY_SRC + '" width="' + DEEPY_W * 4 + '" height="' + DEEPY_H * 4 +
      '" alt="" decoding="async"' + (interactive ? "" : ' loading="lazy"') + ">" +
      (interactive ? '<canvas class="tty-deepy__cv" width="' + DEEPY_W + '" height="' + DEEPY_H + '"></canvas>' : "") +
      "</span>";
  }

  function deepyFrames(anim) {
    if (deepyCache[anim]) return deepyCache[anim];
    if (!deepyData || !deepyData.animations[anim]) return null;
    var pal = deepyData.palette;
    var list = deepyData.animations[anim].map(function (f) {
      var c = document.createElement("canvas");
      c.width = DEEPY_W;
      c.height = DEEPY_H;
      var g = c.getContext("2d");
      for (var y = 0; y < DEEPY_H; y += 1) {
        for (var x = 0; x < DEEPY_W; x += 1) {
          var ch = f.p.charAt(y * DEEPY_W + x);
          if (!ch || ch === ".") continue;
          var hex = pal[ch];
          if (!hex) continue;
          g.fillStyle = hex;
          g.fillRect(x, y, 1, 1);
        }
      }
      return { d: f.d, c: c };
    });
    deepyCache[anim] = list;
    return list;
  }

  function paintDeepy(anim, index) {
    if (!deepyCtx) return;
    var frames = deepyFrames(anim);
    if (!frames || !frames[index]) return;
    deepyCtx.clearRect(0, 0, DEEPY_W, DEEPY_H);
    deepyCtx.drawImage(frames[index].c, 0, 0);
  }

  /* 一帧一帧按原素材的 dur 走；idle 循环，互动动画播完自动回 idle */
  function stepDeepy(now) {
    if (!deepyCtx) return;
    var frames = deepyFrames(deepyAnim) || deepyFrames(DEEPY_IDLE);
    if (!frames) return;
    if (!deepyStart) deepyStart = now;
    var wait = frames[deepyFrame] ? frames[deepyFrame].d : 400;
    if (now - deepyStart >= wait) {
      deepyStart = now;
      deepyFrame += 1;
      if (deepyFrame >= frames.length) {
        deepyFrame = 0;
        if (deepyAnim !== DEEPY_IDLE) {
          deepyAnim = DEEPY_IDLE;
          frames = deepyFrames(DEEPY_IDLE);
        }
      }
      paintDeepy(deepyAnim, deepyFrame);
    }
    /* 待机不能真的一动不动：每 9–16 秒插一段喷水或游动，再回待机 */
    if (deepyAnim === DEEPY_IDLE && now > deepyNext) {
      deepyNext = now + 9000 + Math.random() * 7000;
      playDeepy(Math.random() < 0.55 ? "idle-spout" : "swim");
    }
    deepyTimer = window.requestAnimationFrame(stepDeepy);
  }

  function playDeepy(anim) {
    if (!deepyCtx || !deepyData || !deepyData.animations[anim] || deepyAnim === anim) return;
    deepyAnim = anim;
    deepyFrame = 0;
    deepyStart = 0;
    paintDeepy(anim, 0);
  }

  function loadDeepy() {
    if (deepyData || deepyLoading || !window.fetch) return;
    deepyLoading = true;
    window.fetch("data/deepy.json" + VER)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        deepyData = d;
        deepyWaiters.forEach(function (fn) { fn(d); });
        deepyWaiters = [];
      })
      .catch(function () { deepyWaiters = []; })
      .then(function () { deepyLoading = false; });
  }

  /* 概览方块里那只：静态图先站着，数据到了再换成会动的 canvas */
  function mountDeepy(el) {
    if (!el) return;
    var cv = el.querySelector(".tty-deepy__cv");
    if (!cv || !cv.getContext) return;
    deepyCtx = cv.getContext("2d");
    paintDeepy(DEEPY_IDLE, 0);
    el.classList.add("is-live");

    var start = function () {
      if (!deepyData) {
        deepyWaiters.push(start);
        loadDeepy();
        return;
      }
      if (deepyTimer) return;
      deepyNext = (window.performance ? performance.now() : Date.now()) + 8000;
      deepyTimer = window.requestAnimationFrame(stepDeepy);
    };

    /* 极致档：只留这一张静态首帧，不取 deepy.json、不开 rAF。
       这条 rAF 是终端里唯一一直在跑的东西，停掉它才叫真省 */
    if (motionOK() && document.documentElement.dataset.lite !== "2") {
      /* 首屏先让位给文字，鲸鱼等浏览器闲下来再动 */
      if (window.requestIdleCallback) window.requestIdleCallback(start, { timeout: 1600 });
      else window.setTimeout(start, 900);
    }

    el.addEventListener("click", function () {
      if (!deepyData) return;
      /* 正常档：整只游出去兜一圈；轻量档 / 极致档 / 减弱动效：
         只换个表情，别在省电的机器上跑一整屏 canvas */
      if (crossWhale(el)) return;
      var pool = ["happy", "poke-left", "poke-right", "idle-spout"];
      playDeepy(pool[Math.floor(Math.random() * pool.length)]);
    });
    el.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      el.click();
    });
  }

  function stopDeepy() {
    if (deepyTimer) { window.cancelAnimationFrame(deepyTimer); deepyTimer = 0; }
    deepyCtx = null;
    deepyNext = 0;
    deepyAnim = DEEPY_IDLE;
    deepyFrame = 0;
    deepyStart = 0;
  }

  /* ---------------------------------------------------------
     巡游：点一下 Deepy，它从格子里游出去，绕过整块矩阵，
     掠过标题条，再从左上角回到自己的格子。
     路径：Catmull-Rom 转三次贝塞尔，借一条离屏 SVG path
     量长度取点，速度按缓动走；身后拖几颗上浮的气泡。
     --------------------------------------------------------- */
  var WHALE_SWIM = "swim";
  var WHALE_ROWS = 27;
  var whaleCv = null;
  var whaleCtx = null;
  var whaleRaf = 0;
  var whaleDpr = 1;
  var whalePathEl = null;
  var whaleBubbles = [];
  var whaleBubbleAt = 0;
  var whaleTiles = [];
  var whaleKickTimers = [];
  var whaleBusy = false;

  /* 只有正常档画这条线：轻量档给个表情，极致档连 canvas 都不该有 */
  function whaleAllowed() {
    if (!motionOK()) return false;
    var tier = document.documentElement.dataset.lite;
    return tier !== "1" && tier !== "2";
  }

  function ensureWhaleLayer() {
    if (!root) return;
    if (!whaleCv) {
      whaleCv = document.createElement("canvas");
      whaleCv.className = "tty-whale";
      whaleCv.setAttribute("aria-hidden", "true");
      root.appendChild(whaleCv);
      whaleCtx = whaleCv.getContext("2d");
    }
    if (!whalePathEl) {
      var svg = document.createElementNS(SVG_NS, "svg");
      svg.setAttribute("class", "tty-whale-path");
      svg.setAttribute("aria-hidden", "true");
      whalePathEl = document.createElementNS(SVG_NS, "path");
      svg.appendChild(whalePathEl);
      root.appendChild(svg);
    }
  }

  /* 一串点 → 一条不会在拐弯处顿一下的曲线 */
  function whaleCurve(pts) {
    if (pts.length < 2) return "";
    var d = "M" + pts[0][0] + " " + pts[0][1];
    for (var i = 0; i < pts.length - 1; i += 1) {
      var p0 = pts[i - 1] || pts[i];
      var p1 = pts[i];
      var p2 = pts[i + 1];
      var p3 = pts[i + 2] || p2;
      var c1x = p1[0] + (p2[0] - p0[0]) / 6;
      var c1y = p1[1] + (p2[1] - p0[1]) / 6;
      var c2x = p2[0] - (p3[0] - p1[0]) / 6;
      var c2y = p2[1] - (p3[1] - p1[1]) / 6;
      d += "C" + c1x + " " + c1y + "," + c2x + " " + c2y + "," + p2[0] + " " + p2[1];
    }
    return d;
  }

  /* 画布铺在 .tty 的 padding box 上：iPhone 有安全区时，
     原点和 root 的 border box 差一截，所以一律以画布自身为坐标原点 */
  function whaleSurface() {
    if (!whaleCtx || !whaleCv) return null;
    var cr = whaleCv.getBoundingClientRect();
    if (!cr.width || !cr.height) return null;
    whaleDpr = Math.min(2, window.devicePixelRatio || 1);
    var w = Math.round(cr.width * whaleDpr);
    var h = Math.round(cr.height * whaleDpr);
    if (whaleCv.width !== w || whaleCv.height !== h) {
      whaleCv.width = w;
      whaleCv.height = h;
    }
    whaleCtx.setTransform(whaleDpr, 0, 0, whaleDpr, 0, 0);
    whaleCtx.imageSmoothingEnabled = false;
    return { w: cr.width, h: cr.height, left: cr.left, top: cr.top };
  }

  function clearWhaleKicks() {
    whaleKickTimers.forEach(function (id) { window.clearTimeout(id); });
    whaleKickTimers = [];
    whaleTiles.forEach(function (t) { t.el.classList.remove("is-kicked"); });
  }

  function stopWhale(restore) {
    whaleBusy = false;
    if (whaleRaf) { window.cancelAnimationFrame(whaleRaf); whaleRaf = 0; }
    if (whaleCv) {
      whaleCv.classList.remove("is-on");
      if (whaleCtx) whaleCtx.clearRect(0, 0, whaleCv.width, whaleCv.height);
    }
    whaleBubbles = [];
    clearWhaleKicks();
    if (restore) {
      var live = root ? root.querySelector(".tty-deepy.is-away") : null;
      if (live) live.classList.remove("is-away");
    }
  }

  function crossWhale(el) {
    if (whaleBusy || !root || !stageEl || !whaleAllowed()) return false;
    var frames = deepyFrames(WHALE_SWIM);
    if (!frames) return false;

    ensureWhaleLayer();
    var box = whaleSurface();
    if (!box) return false;

    var sr = stageEl.getBoundingClientRect();
    var wr = el.getBoundingClientRect();
    if (!wr.width) return false;

    var ww = wr.width;
    var wh = wr.height;
    var sx = wr.left - box.left + ww / 2;
    var sy = wr.top - box.top + wh / 2;
    var stageL = sr.left - box.left;
    var stageR = sr.right - box.left;
    var stageT = sr.top - box.top;
    var stageB = sr.bottom - box.top;
    /* 别盖上顶栏：时钟和那排按钮被鲸鱼压住会像画错了，
       所以整条路径的上限压在顶栏下沿再往下半个身子 */
    var topEl = root.querySelector(".tty__top");
    var tr = topEl ? topEl.getBoundingClientRect() : null;
    var topSafe = Math.max((tr ? tr.bottom - box.top : 0) + wh * 0.52, stageT + wh * 0.46);

    /* 每次点击都重新掷一条路线：走法、环心、绕行方向、拐点数量、
       绕多少度、每个拐点的远近都重新随机 —— 同一只鲸鱼不该两次
       走同一条线。所有点都夹在内容区的可用框里，鲸鱼不会出画布，
       也不会被顶栏切掉半截 */
    var x0 = stageL + ww * 0.72;
    var x1 = stageR - ww * 0.72;
    var y0 = Math.max(topSafe, stageT + wh * 0.58);
    var y1 = stageB - wh * 0.58;
    if (x1 - x0 < ww * 1.4 || y1 - y0 < wh * 1.4) return false;

    function clampX(v) { return Math.max(x0, Math.min(x1, v)); }
    function clampY(v) { return Math.max(y0, Math.min(y1, v)); }
    function rand(a, b) { return a + Math.random() * (b - a); }

    var pts = [[sx, sy]];
    var mode = Math.random();

    if (mode < 0.62) {
      /* 一、兜圈子：环心不固定在正中（每回偏一点），从鲸鱼所在方位
         起算，2~6 个拐点，只绕 0.55~1.15 圈 —— 所以有时是半个 C，
         有时会绕过头再多兜一段；顺逆时针都可能 */
      var cx = (x0 + x1) / 2 + (Math.random() - 0.5) * (x1 - x0) * 0.24;
      var cy = (y0 + y1) / 2 + (Math.random() - 0.5) * (y1 - y0) * 0.2;
      var rx = (x1 - x0) / 2;
      var ry = (y1 - y0) / 2;
      var n = 2 + Math.floor(Math.random() * 5);
      var spin = Math.random() < 0.5 ? 1 : -1;
      var sweep = rand(0.55, 1.15) * Math.PI * 2 * spin;
      var a0 = Math.atan2((sy - cy) / (ry || 1), (sx - cx) / (rx || 1)) + rand(-0.7, 0.7);
      for (var k = 1; k <= n; k += 1) {
        var a = a0 + (sweep / n) * k + rand(-0.18, 0.18);
        var rr = rand(0.55, 1);
        pts.push([clampX(cx + Math.cos(a) * rx * rr),
                  clampY(cy + Math.sin(a) * ry * rr)]);
      }
    } else {
      /* 二、贴着一条水线横穿：先兜到右上，沿随机高度横过去，
         再落到左下绕回格子；横穿高度与两端落点都随机 */
      var band = y0 + (y1 - y0) * rand(0.02, 0.34);
      pts.push([clampX(sx + ww * rand(1.1, 2)),
                clampY(sy - wh * rand(0.55, 1.3))]);
      pts.push([clampX(x1 - (x1 - x0) * rand(0, 0.14)), clampY(band)]);
      pts.push([clampX(x0 + (x1 - x0) * rand(0.2, 0.55)),
                clampY(band + (y1 - y0) * rand(-0.08, 0.08))]);
      pts.push([clampX(x0 + (x1 - x0) * rand(0.02, 0.18)),
                clampY(y1 - (y1 - y0) * rand(0.3, 0.7))]);
    }

    pts.push([sx, sy]);

    var d = whaleCurve(pts);
    if (!d) return false;

    whalePathEl.setAttribute("d", d);
    var len = 0;
    try { len = whalePathEl.getTotalLength(); } catch (e) { len = 0; }
    if (!len) return false;

    /* 缓存一次方块位置：飞行途中每帧去量 rect 会一直触发布局 */
    whaleTiles = [];
    var grid = grids[active];
    if (grid) {
      Array.prototype.forEach.call(grid.children, function (node) {
        var r = node.getBoundingClientRect();
        whaleTiles.push({
          el: node,
          x: r.left - box.left + r.width / 2,
          y: r.top - box.top + r.height / 2,
          w: r.width,
          h: r.height,
          hit: false
        });
      });
    }

    /* 路线长短每次都不一样，时长按总长给：短线不至于一闪而过，
       绕大圈也别拖成十几秒 */
    var dur = Math.max(1600, Math.min(3400, Math.round(len * 1.5)));
    var bubbleGap = 150;
    var t0 = 0;
    var lastPaint = -1;

    whaleBusy = true;
    whaleBubbles = [];
    whaleBubbleAt = 0;
    el.classList.add("is-away");
    whaleCv.classList.add("is-on");

    function paint(now) {
      if (!whaleBusy || !whaleCtx) { whaleRaf = 0; return; }
      if (!t0) t0 = now;
      var p = Math.min(1, (now - t0) / dur);
      /* 起手就有速度，收尾软着地：线走完刚好把鲸鱼送回格子 */
      var e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      var at = len * e;
      var pt = whalePathEl.getPointAtLength(at);
      var ahead = whalePathEl.getPointAtLength(Math.min(len, at + 10));
      var vx = ahead.x - pt.x;
      /* 素材朝左：往右游时镜像 */
      var flip = vx > 0.4 ? -1 : 1;
      var grow = 1 + 0.18 * Math.sin(Math.PI * p);
      var bob = Math.sin(now / 260) * 2.4;
      var dw = ww * grow;
      var dh = wh * grow;
      var cx = pt.x;
      var cy = pt.y + bob;

      whaleCtx.clearRect(0, 0, box.w, box.h);

      /* 尾迹：身后 160px 的路径上画一条渐隐的线。
         整段一条路径 + 线性渐变，别分小段描：圆头叠在一起会糊成一条块 */
      var wakeLen = Math.min(at, 160);
      /* 收到鲸鱼身后一点：素材尾巴和背之间有透明缝，
         线一直画到中心会从缝里透出来，像划在身上的划痕 */
      var wakeEnd = Math.max(0, at - ww * 0.34);
      if (wakeLen > 10 && wakeEnd - (at - wakeLen) > 10) {
        var wFrom = whalePathEl.getPointAtLength(at - wakeLen);
        var wTo = whalePathEl.getPointAtLength(wakeEnd);
        var wGrad = whaleCtx.createLinearGradient(wFrom.x, wFrom.y, wTo.x, wTo.y);
        wGrad.addColorStop(0, "rgba(63, 108, 196, 0)");
        wGrad.addColorStop(1, "rgba(63, 108, 196, 0.42)");
        whaleCtx.beginPath();
        for (var wi = 0; wi <= 10; wi += 1) {
          var q = whalePathEl.getPointAtLength(at - wakeLen + ((wakeEnd - (at - wakeLen)) / 10) * wi);
          if (wi === 0) whaleCtx.moveTo(q.x, q.y);
          else whaleCtx.lineTo(q.x, q.y);
        }
        whaleCtx.lineCap = "round";
        whaleCtx.lineJoin = "round";
        whaleCtx.strokeStyle = wGrad;
        whaleCtx.lineWidth = 2;
        whaleCtx.stroke();
      }

      /* 气泡：从尾巴的位置吐出来，自己往上飘 */
      if (now - whaleBubbleAt > bubbleGap && p > 0.04 && p < 0.96) {
        whaleBubbleAt = now;
        whaleBubbles.push({
          x: cx - vx * 1.6 + (Math.random() - 0.5) * 10,
          y: cy + (Math.random() - 0.5) * 14 + dh * 0.18,
          r: 1.4 + Math.random() * 1.8,
          vy: -16 - Math.random() * 14,
          drift: (Math.random() - 0.5) * 9,
          life: 1,
          born: now
        });
      }
      for (var bi = whaleBubbles.length - 1; bi >= 0; bi -= 1) {
        var bb = whaleBubbles[bi];
        var age = (now - bb.born) / 900;
        if (age >= 1) { whaleBubbles.splice(bi, 1); continue; }
        var bx = bb.x + bb.drift * age;
        var by = bb.y + bb.vy * age;
        whaleCtx.globalAlpha = (1 - age) * 0.8;
        whaleCtx.fillStyle = "#7FA8DC";
        whaleCtx.fillRect(Math.round(bx), Math.round(by), Math.max(2, Math.round(bb.r)), Math.max(2, Math.round(bb.r)));
      }
      whaleCtx.globalAlpha = 1;

      /* 被蹭到的方块轻轻沉一下：只在它从方块正上方掠过时触发一次 */
      for (var ti = 0; ti < whaleTiles.length; ti += 1) {
        var tl = whaleTiles[ti];
        if (tl.hit) continue;
        if (Math.abs(cx - tl.x) < tl.w / 2 + ww * 0.3 && Math.abs(cy - tl.y) < tl.h / 2 + wh * 0.35) {
          tl.hit = true;
          tl.el.classList.add("is-kicked");
          (function (node) {
            whaleKickTimers.push(window.setTimeout(function () {
              node.classList.remove("is-kicked");
            }, 470));
          })(tl.el);
        }
      }

      var idx = Math.floor((now - t0) / 160) % frames.length;
      if (idx !== lastPaint || true) {
        whaleCtx.save();
        whaleCtx.translate(Math.round(cx), Math.round(cy));
        whaleCtx.scale(flip, 1);
        /* swim 帧底下三行是水面线：在格子里是「浮在水上」，
           飞出来就成了一块横板，只画到第 27 行（保留肚皮和两侧水花） */
        whaleCtx.drawImage(
          frames[idx].c, 0, 0, DEEPY_W, WHALE_ROWS,
          -Math.round(dw / 2), -Math.round(dh / 2), Math.round(dw), Math.round(dh * WHALE_ROWS / DEEPY_H)
        );
        whaleCtx.restore();
        lastPaint = idx;
      }

      if (p < 1) {
        whaleRaf = window.requestAnimationFrame(paint);
      } else {
        whaleRaf = 0;
        whaleBusy = false;
        whaleCv.classList.remove("is-on");
        whaleCtx.clearRect(0, 0, box.w, box.h);
        el.classList.remove("is-away");
        clearWhaleKicks();
        playDeepy("happy");
      }
    }

    whaleRaf = window.requestAnimationFrame(paint);
    return true;
  }

  /* ---------------------------------------------------------
     视差：鼠标在终端里走，整块矩阵跟着轻轻偏一点，
     像一块有厚度的玻璃板；指针离开就慢慢回正。
     只在「精确指针 + 正常档 + 没要求减弱动效」时开。
     --------------------------------------------------------- */
  var tiltTX = 0;
  var tiltTY = 0;
  var tiltX = 0;
  var tiltY = 0;
  var tiltRaf = 0;

  function tiltAllowed() {
    if (!motionOK() || !stageEl) return false;
    var tier = document.documentElement.dataset.lite;
    if (tier === "1" || tier === "2") return false;
    return !!(window.matchMedia && window.matchMedia("(hover: hover) and (pointer: fine)").matches);
  }

  function paintTilt() {
    if (!stageEl) return;
    stageEl.style.setProperty("--tx", tiltX.toFixed(3));
    stageEl.style.setProperty("--ty", tiltY.toFixed(3));
  }

  /* 阻尼跟随：直接绑在 pointermove 上会一格一格跳，这里补一层缓动 */
  function tiltStep() {
    if (!stageEl) { tiltRaf = 0; return; }
    tiltX += (tiltTX - tiltX) * 0.12;
    tiltY += (tiltTY - tiltY) * 0.12;
    if (Math.abs(tiltTX - tiltX) < 0.002 && Math.abs(tiltTY - tiltY) < 0.002) {
      tiltX = tiltTX;
      tiltY = tiltTY;
      paintTilt();
      tiltRaf = 0;
      if (!tiltX && !tiltY) stageEl.classList.remove("is-tilting");
      return;
    }
    paintTilt();
    tiltRaf = window.requestAnimationFrame(tiltStep);
  }

  function kickTilt() {
    if (!tiltRaf) tiltRaf = window.requestAnimationFrame(tiltStep);
  }

  function resetTilt() {
    tiltTX = 0;
    tiltTY = 0;
    tiltX = 0;
    tiltY = 0;
    if (tiltRaf) { window.cancelAnimationFrame(tiltRaf); tiltRaf = 0; }
    if (stageEl) {
      stageEl.classList.remove("is-tilting");
      stageEl.style.removeProperty("--tx");
      stageEl.style.removeProperty("--ty");
    }
  }

  /* 每块离画面中心多远 → 视差位移的系数。用 offsetLeft/offsetTop，
     量的是布局位置，不受 transform 影响，切板块时也读得到 */
  function stampDepth() {
    grids.forEach(function (g) {
      if (!g || g.hidden) return;
      var w = g.clientWidth;
      var h = g.clientHeight;
      if (!w || !h) return;
      Array.prototype.forEach.call(g.children, function (n) {
        if (!n.style) return;
        var mx = ((n.offsetLeft + n.offsetWidth / 2) / w - 0.5) * 2;
        var my = ((n.offsetTop + n.offsetHeight / 2) / h - 0.5) * 2;
        mx = Math.max(-1, Math.min(1, mx));
        my = Math.max(-1, Math.min(1, my));
        n.style.setProperty("--mx", (mx * 4).toFixed(2));
        n.style.setProperty("--my", (my * 3).toFixed(2));
      });
    });
  }

  function bindTilt() {
    if (!root || !stageEl) return;

    root.addEventListener("pointermove", function (e) {
      if (!tiltAllowed()) return;
      var r = stageEl.getBoundingClientRect();
      if (!r.width || !r.height) return;
      var nx = ((e.clientX - r.left) / r.width) * 2 - 1;
      var ny = ((e.clientY - r.top) / r.height) * 2 - 1;
      tiltTX = Math.max(-1, Math.min(1, nx));
      tiltTY = Math.max(-1, Math.min(1, ny));
      stageEl.classList.add("is-tilting");
      kickTilt();
    }, { passive: true });

    root.addEventListener("pointerleave", function () {
      tiltTX = 0;
      tiltTY = 0;
      kickTilt();
    });
  }

  var GLYPH = {    H: ["101", "101", "111", "101", "101"],
    N: ["1001", "1101", "1011", "1001", "1001"],
    Y: ["101", "101", "010", "010", "010"],
    Z: ["1111", "0001", "0010", "1000", "1111"]
  };

  function wordmark() {
    var rows = ["", "", "", "", ""];
    ["H", "N", "Y", "Z"].forEach(function (ch, wi) {
      var g = GLYPH[ch];
      for (var r = 0; r < 5; r += 1) {
        rows[r] += (wi ? "0" : "") + g[r];
      }
    });
    var px = rows.map(function (row) {
      var out = "";
      for (var c = 0; c < row.length; c += 1) {
        out += "<i" + (row[c] === "1" ? ' class="on"' : "") + "></i>";
      }
      return out;
    }).join("");
    return '<span class="tty-pixel" role="img" aria-label="HNYZ">' + px + "</span>";
  }

  /* ---------------------------------------------------------
     方块：一块面板 = 标题条 + 正文，大小按 12 列切
     body 传函数，是为了让每块内部的行号从 0 重新错峰
     --------------------------------------------------------- */
  var tileSeq = 0;
  function tile(no, name, span, meta, body, cls) {
    lineIdx = 0;
    var ti = tileSeq++;
    return '<section class="tile' + (cls ? " " + cls : "") + '" style="--c:' + span + ";--ti:" + ti +
      '" data-tile="' + no + '" data-name="' + esc(name) + '">' +
      '<header class="tile__hdr">' +
      '<span class="tile__no">' + no + "</span>" +
      '<span class="tile__name">' + esc(name) + "</span>" +
      (meta ? '<span class="tile__meta">' + esc(meta) + "</span>" : "") +
      "</header>" +
      '<div class="tile__bd">' + body() + "</div>" +
      "</section>";
  }

  /* ---------------------------------------------------------
     板块 0 · 概览
     --------------------------------------------------------- */
  function gridOverview() {
    tileSeq = 0;
    var d = new Date();
    var date = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());

    return tile("0.1", "launchpad", 7, "42×30", function () {
      var h = [];
      h.push('<div class="tty-hero" style="--i:' + (lineIdx++) + '">' +
        deepyBox(0, "Deepy 像素鲸鱼，点一下它会动", true) + wordmark() + "</div>");
      h.push('<div class="tty-meta" style="--i:' + (lineIdx++) + '">' +
        "<span>hnyz-tty <b>7.2.0</b> · 雾蓝主题 · 访客登录</span>" +
        "<span>~/hnyz · 上次登录 " + date + " · 教学楼机房</span>" +
        "<span>提示：输入 <b>help</b> 看命令，<b>0-3</b> 换板块，<b>[ ]</b> 前后翻</span>" +
        "</div>");
      h.push(L('<span class="t-dim">#</span> 各页入口在 0.4；也可以直接敲 <span class="t-cyn">projects</span> / <span class="t-cyn">gallery</span> / <span class="t-cyn">member</span>', "t-dim"));
      return h.join("");
    }) +

    tile("0.2", "一句话", 5, "intro", function () {
      return '<p class="tty-tag" style="--i:' + (lineIdx++) + '">把想法，<span>写成代码</span>。</p>' +
        L("衡南一中编程社 · 全校学生都能参加", "t-cyn") +
        L("主线是 Arduino 硬件：从点亮第一颗 LED 开始，学接线、写程序、查问题，再组队做一个小装置。零基础也能来。", "t-mut") +
        '<ul class="tty-tags" style="--i:' + (lineIdx++) + '">' +
        "<li><span>01</span>零基础友好</li>" +
        "<li><span>02</span>Arduino 主线</li>" +
        "<li><span>03</span>每周两小时</li>" +
        "<li><span>04</span>做完比完美更重要</li>" +
        "</ul>";
    }) +

    tile("0.3", "节奏", 5, "meters", function () {
      return '<div class="tty-meters">' +
        meter("活动频率", 2 / 7, "每周 2 次") +
        meter("单次时长", 60 / 60, "60 分钟") +
        meter("入门要求", 0, "零基础") +
        meter("项目周期", 5 / 10, "一学期") +
        "</div>";
    }) +

    tile("0.4", "入口", 4, "4 个入口", function () {
      return '<ul class="tty-entries">' +
        '<li><a href="projects.html"><b>projects</b><span>全部仓库与项目卡片</span><i>↗</i></a></li>' +
        '<li><a href="gallery.html"><b>gallery</b><span>活动的照片与作品图</span><i>↗</i></a></li>' +
        '<li><a href="member.html"><b>member</b><span>社团成员与各自的仓库</span><i>↗</i></a></li>' +
        '<li><a href="https://github.com/ghxiaochi" target="_blank" rel="noopener noreferrer"><b>github</b><span>源码、问题讨论与提交记录</span><i>↗</i></a></li>' +
        "</ul>";
    }) +

    tile("0.5", "联系", 3, "contact", function () {
      return '<div class="tty-contact tty-contact--flat">' +
        '<div class="tty-contact__row"><span class="t-dim">QQ 群</span><b>' + QQ + "</b>" + copyBtn(QQ, "复制") + "</div>" +
        '<div class="tty-contact__row"><span class="t-dim">邮箱</span><b>' + MAIL + "</b>" + copyBtn(MAIL, "复制") + "</div>" +
        '<div class="tty-contact__row"><span class="t-dim">位置</span><span>教学楼机房</span></div>' +
        '<p class="tty-contact__note t-dim">加群请备注「班级 + 姓名」。</p>' +
        "</div>";
    });
  }

  /* ---------------------------------------------------------
     板块 1 · 关于
     --------------------------------------------------------- */
  function gridAbout() {
    tileSeq = 0;

    return tile("1.1", "man hnyz", 7, "man 1", function () {
      var h = [];
      h.push(L('<span class="t-dim">$</span> man hnyz <span class="t-dim">(1)</span>'));
      h.push(L('<b class="t-yel">名称</b>　hnyz — 衡南一中编程社 / HNYZ CS CLUB'));
      h.push(L('<b class="t-yel">加入</b>　加 QQ 群，备注「班级 + 姓名」'));
      h.push(L('<b class="t-yel">时间</b>　每周两次，每次 60 分钟；具体见 QQ 群公告'));
      h.push(L('<b class="t-yel">简介</b>'));
      h.push(L("一个把好奇心变成作品的地方。不用先学完什么才能来：从点亮第一颗 LED、读按钮和传感器开始，学数字/模拟输入输出、串口和简单的控制逻辑，再组队完成一个完整的硬件小项目。ESP32 会作为进阶平台接触。", "t-mut tty-indent"));
      h.push(L('<b class="t-yel">另见</b>　右侧「作品」「加入」两栏'));
      return h.join("");
    }) +

    tile("1.2", "文化", 5, "3 条", function () {
      return '<ol class="tty-rules">' +
        '<li><b>做完比完美更重要。</b><span>先跑起来，再改好。</span></li>' +
        '<li><b>提问不需要理由。</b><span>卡住就喊，没人会笑。</span></li>' +
        '<li><b>不是只有写代码。</b><span>设计、文案、测试、组织，都是项目的一部分。</span></li>' +
        "</ol>";
    }) +

    tile("1.3", "课表", 7, "crontab", function () {
      var h = [];
      h.push(L('<span class="t-dim">$</span> crontab -l <span class="t-dim">| grep hnyz</span>'));
      h.push(L('<span class="t-dim"># 每周两次 · 每次 60 分钟 · 时间地点以 QQ 群公告为准，考试周会减量</span>'));
      h.push(L('<b class="t-grn">每周第一次</b>　主题分享 + 结对开发　<span class="t-dim"># 讲一个小主题，讲完就动手</span>'));
      h.push(L('<b class="t-grn">每周第二次</b>　自由开发 + 问题排查　<span class="t-dim"># 带项目来，报错现场修</span>'));
      h.push(L('<b class="t-grn">每月一次　</b>　Demo Day 展示　　　<span class="t-dim"># 展示这个月做的东西</span>'));
      h.push('<div class="tty-timeline" style="--i:' + (lineIdx++) + '" aria-label="一次活动 60 分钟的时间分配">' +
        '<i style="width:16.7%"></i><i style="width:41.6%"></i><i style="width:25%"></i><i style="width:16.7%"></i></div>' +
        '<p class="tty-timeline__cap t-dim" style="--i:' + (lineIdx++) + '">' +
        '<span class="t-cyn">分享 10’</span> · <span class="t-grn">自由开发 25’</span> · <span class="t-yel">进度同步 15’</span> · <span class="t-mgt">提问/结对 10’</span></p>');
      return h.join("");
    }) +

    tile("1.4", "资源墙", 5, "ls -la", function () {
      var h = [];
      h.push('<div class="tty-wall" style="--i:' + (lineIdx++) + '">');
      h.push('<a class="tty-wall__row" href="https://www.runoob.com/cplusplus/cpp-tutorial.html" target="_blank" rel="noopener noreferrer">' +
        '<b class="t-cyn">CPP/</b><span>C++ 菜鸟教程</span><span class="tty-wall__host t-dim">runoob ↗</span></a>');
      h.push('<a class="tty-wall__row" href="https://www.waveshare.net/wiki/ESP32-S3-DEV-KIT-N8R8" target="_blank" rel="noopener noreferrer">' +
        '<b class="t-cyn">ESP32/</b><span>微雪 ESP32-S3 Wiki</span><span class="tty-wall__host t-dim">waveshare ↗</span></a>');
      h.push('<a class="tty-wall__row" href="https://docs.arduino.cc/" target="_blank" rel="noopener noreferrer">' +
        '<b class="t-cyn">ARDUINO/</b><span>官方文档与示例</span><span class="tty-wall__host t-dim">arduino.cc ↗</span></a>');
      h.push('<a class="tty-wall__row" href="https://oshwhub.com/" target="_blank" rel="noopener noreferrer">' +
        '<b class="t-cyn">OSHWHUB/</b><span>立创开源硬件平台</span><span class="tty-wall__host t-dim">oshwhub ↗</span></a>');
      h.push("</div>");
      h.push(L("# C++ 基础配合 Arduino 项目一起看；ESP32 统一看微雪的 Wiki。", "t-dim"));
      h.push(L("# 想推荐教程、工具或项目，丢进 QQ 群，这面墙会一直补。", "t-dim"));
      return h.join("");
    });
  }

  /* ---------------------------------------------------------
     板块 2 · 作品
     --------------------------------------------------------- */
  function gridWork() {
    tileSeq = 0;

    return tile("2.1", "git log", 8, "全部", function () {
      return L('<span class="t-dim">$</span> git log --oneline <span class="t-dim">~/repos --all</span>') +
        '<div class="tty-repos" data-repos><p class="t-dim" style="--i:' + (lineIdx++) + '">正在读取仓库数据…</p></div>';
    }) +

    tile("2.2", "全部项目", 4, "→", function () {
      return '<p class="tty-note">卡片按成员分组，标了语言、star 和最近推送时间。点右上角的刷新按钮，可以跳过每日快照直接问 GitHub。</p>' +
        '<a class="tty-btn tty-btn--block" href="projects.html">全部项目 →</a>';
    }, "tile--spread") +

    tile("2.3", "图集", 4, "→", function () {
      return '<p class="tty-note">活动的照片、作品实物，还有社团的日常。点开看大图，方向键翻页。</p>' +
        '<a class="tty-btn tty-btn--block" href="gallery.html">图集 →</a>';
    }, "tile--spread") +

    tile("2.4", "技术栈", 4, "4 项", function () {
      return '<ul class="tty-stack">' +
        '<li><b>Arduino</b><span>主线平台</span></li>' +
        '<li><b>C++</b><span>配合硬件</span></li>' +
        '<li><b>ESP32</b><span>进阶方向</span></li>' +
        '<li><b>Figma</b><span>界面与海报</span></li>' +
        "</ul>";
    }) +

    tile("2.5", "参与", 4, "3 步", function () {
      return '<ol class="tty-rules tty-rules--tight">' +
        '<li><b>先读代码</b><span>从最近一次提交看起。</span></li>' +
        '<li><b>发现问题就提 issue</b><span>说清复现步骤就够。</span></li>' +
        '<li><b>想动手就来活动</b><span>现场结对，不用预约。</span></li>' +
        "</ol>";
    }, "tile--spread");
  }

  /* ---------------------------------------------------------
     板块 3 · 加入
     --------------------------------------------------------- */
  function gridJoin() {
    tileSeq = 0;

    return tile("3.1", "ssh newmember", 7, "join", function () {
      var h = [];
      h.push(L('<span class="t-dim">$</span> ssh newmember@hnyz.club'));
      h.push(L("▸ 第一次来不用准备任何东西，直接来坐坐。", "t-mut"));
      h.push(L("▸ 带电脑更好，没有也能先听分享、参与设计和讨论。", "t-mut"));
      h.push('<div class="tty-contact" style="--i:' + (lineIdx++) + '">');
      h.push('<div class="tty-contact__row"><span class="t-dim">QQ 群</span><b class="t-cyn">' + QQ + "</b>" + copyBtn(QQ, "复制群号") + "</div>");
      h.push('<div class="tty-contact__row"><span class="t-dim">邮箱</span><b>' + MAIL + "</b>" + copyBtn(MAIL, "复制邮箱") + "</div>");
      h.push('<div class="tty-contact__row"><span class="t-dim">备注</span><span>班级 + 姓名</span></div>');
      h.push('<p class="tty-contact__note t-dim">零基础可以 · 非技术方向也可以 · 考试周活动会减量</p>');
      h.push("</div>");
      return h.join("");
    }) +

    tile("3.2", "faq", 5, "5 问", function () {
      var h = [];
      h.push(L('<span class="t-dim">$</span> faq --list <span class="t-dim">（点问题展开）</span>'));
      var qa = [
        ["零基础可以加入吗？", "可以。社团里很多人也是从零开始的。你不需要先学完某门课再来，带着问题和兴趣来就够了。"],
        ["社团主要教什么？", "以 Arduino 为主线：从点亮 LED、读按钮和传感器开始，学数字/模拟输入输出、串口、简单控制逻辑，再完成一个完整的硬件小项目。ESP32 作为进阶平台接触。"],
        ["需要自己带电脑吗？", "有电脑会更方便，但不是硬性要求。没有电脑也可以先来听分享、参与讨论和设计，之后再决定怎么参与项目。"],
        ["不是技术方向也能加入吗？", "可以。一个项目除了写代码，还需要设计、文案、测试和活动组织。先认领一件小事，再慢慢找到自己擅长的部分。"],
        ["活动时间是什么时候？", "常规活动每周两次，每次一小时：一次主题分享 + 结对开发，一次自由开发 + 问题排查。具体时间地点在 QQ 群公告里，考试周会适当调整。"]
      ];
      qa.forEach(function (p, i) {
        h.push('<details class="tty-faq" style="--i:' + (lineIdx++) + '"' + (i === 0 ? " open" : "") + ">" +
          "<summary><span class='t-dim'>" + pad(i + 1) + " ▸</span> " + esc(p[0]) + "</summary>" +
          "<p>" + esc(p[1]) + "</p></details>");
      });
      return h.join("");
    }) +

    tile("3.3", "留言", 5, "tail -f", function () {
      var h = [];
      h.push(L('<span class="t-dim">$</span> tail -f <span class="t-dim">~/hnyz/guestbook.log</span>'));
      h.push(L("▌ 留言走 GitHub Discussions：公开、不设匿名、没有第三方服务器——删库才会消失。", "t-mut"));
      h.push(L('▌ <span class="t-dim">正在等待新留言…</span>'));
      h.push(L('<button type="button" class="tty-btn" data-open-guestbook>打开留言板 →</button>　<span class="t-dim tty-inline-note">需要 GitHub 账号；没有就进群说一声</span>'));
      return h.join("");
    }, "tile--spread") +

    tile("3.4", "一句", 7, "motd", function () {
      return '<p class="tty-quote">"不用很厉害才开始，<br>开始了才会很厉害。"</p>' +
        L('<span class="t-dim">#</span> 衡南一中编程社 · 教学楼机房 · 每周两次', "t-dim") +
        '<div class="tty-cta">' +
        '<a class="tty-btn" href="member.html">看看成员</a>' +
        '<a class="tty-btn tty-btn--ghost" href="projects.html">先看作品</a>' +
        '<button type="button" class="tty-btn tty-btn--ghost" data-copy="' + QQ + '">复制群号</button>' +
        "</div>";
    }, "tile--spread");
  }

  var INDEX_GRIDS = { overview: gridOverview, about: gridAbout, work: gridWork, join: gridJoin };
  var GRIDS = INDEX_GRIDS;

  /* ---------------------------------------------------------
     内页：同一套方块矩阵，内容换成那一页的东西
     ---------------------------------------------------------
     首页那四个板块讲的是社团本身（概览 / 关于 / 作品 / 加入）。
     内页不是这个意思：projects 讲仓库、gallery 讲图、member 讲人。
     所以这里按文件名换一份 BLOCKS + GRIDS，形状完全一样，
     方块、右栏索引、键盘切换、命令行全部照旧能用。

     内容不重画：.project-toolbar / #project-groups / .gallery-board /
     #member-hero 这些节点本来就是 main.js / gallery.js / member.js
     在往里写东西，整块搬进方块里最省事 —— 搬进去的照旧会被它们更新，
     切走或关掉时原样放回。见 SLOT_SEL 与 fillSlots()。
     --------------------------------------------------------- */

  /* 槽位：方块里留一个空 div，建好之后再把这些节点搬进去 */
  var SLOT_SEL = {
    head: ".archive .archive-head",
    toolbar: ".archive .project-toolbar",
    note: "#render-note",
    groups: "#project-groups",
    filters: "[data-gallery-filters]",
    board: ".gallery-board",
    memberHero: "#member-hero",
    memberHead: ".member-projects-head",
    memberWorks: "#member-projects"
  };

  function slot(key) {
    return '<div class="tile-slot" data-slot="' + key + '"></div>';
  }

  /* ---- 共用的小数据整理 ---- */
  function memberIndex() {
    var list = Array.isArray(window.HNYZ_MEMBERS) ? window.HNYZ_MEMBERS : [];
    var profiles = window.HNYZ_PROFILES || {};
    var order = [];
    var counts = {};
    list.forEach(function (m) {
      if (!m || !m.user) return;
      if (!counts[m.user]) { counts[m.user] = 0; order.push(m.user); }
      counts[m.user] += 1;
    });
    return order.map(function (u) {
      return { user: u, n: counts[u], profile: profiles[u] || {} };
    });
  }

  function galleryStats() {
    var items = Array.isArray(window.HNYZ_GALLERY) ? window.HNYZ_GALLERY : [];
    var tags = {};
    var order = [];
    items.forEach(function (it) {
      var t = it && it.tag ? it.tag : "未分类";
      if (!tags[t]) { tags[t] = 0; order.push(t); }
      tags[t] += 1;
    });
    return { total: items.length, tags: tags, order: order };
  }

  /* ---- projects.html ---- */
  function gridProjectsAll() {
    tileSeq = 0;
    return tile("0.1", "全部项目", 12, "--all-members", function () {
      return slot("head") + slot("toolbar") + slot("note") + slot("groups");
    }, "tile--wide");
  }

  function gridProjectsPeople() {
    tileSeq = 0;
    var rows = memberIndex();

    return tile("1.1", "成员", 7, rows.length + " 人", function () {
      if (!rows.length) {
        return L("没读到成员数据。<span class=\"t-dim\">js/members.js 里加一条就有了。</span>", "t-dim");
      }
      return '<ul class="tty-stack">' + rows.map(function (r) {
        var note = r.profile.title || r.profile.kicker || "—";
        return '<li>' +
          '<b><a class="tty-link" href="member.html?u=' + encodeURIComponent(r.user) + '">@' + esc(r.user) + "</a></b>" +
          "<span>" + esc(note) + " · " + r.n + " 个仓库</span>" +
          "</li>";
      }).join("") + "</ul>" + L("点名字进他的主页，那边有头像、项目和来处。", "t-dim");
    }) +

    tile("1.2", "怎么读这一页", 5, "hint", function () {
      return '<ol class="tty-rules">' +
        "<li><b>一个成员一组。</b><span>点开才去拉他的仓库，省得一次打十几个请求。</span></li>" +
        "<li><b>卡片上的数字是真的。</b><span>星数、仓库数来自 GitHub，每天刷一次快照。</span></li>" +
        "<li><b>没盘点的成员</b><span>只显示他自己写的那句简介。</span></li>" +
        "</ol>" + L("顶栏那排按钮还在右上角，刷新快照在那一排里。", "t-dim");
    });
  }

  function gridProjectsMore() {
    tileSeq = 0;
    return tile("2.1", "回首页", 6, "cd ~", function () {
      return L('<span class="t-dim">$</span> cd ~') +
        '<div class="tty-cta">' +
        '<a class="tty-btn" href="index.html">首页</a>' +
        '<a class="tty-btn tty-btn--ghost" href="index.html#join">加入我们</a>' +
        "</div>" +
        L("终端主页里还能敲 <span class=\"t-cyn\">overview / about / work / join</span> 换板块。", "t-dim");
    }) +

    tile("2.2", "看看别的", 6, "ls", function () {
      return '<div class="tty-wall">' +
        '<a class="tty-wall__row" href="gallery.html"><b class="t-cyn">GALLERY/</b><span>图集 · 梗图与日常</span><span class="tty-wall__host t-dim">→</span></a>' +
        '<a class="tty-wall__row" href="member.html"><b class="t-cyn">MEMBER/</b><span>成员主页</span><span class="tty-wall__host t-dim">→</span></a>' +
        '<a class="tty-wall__row" href="index.html#wall"><b class="t-cyn">WALL/</b><span>首页资源墙</span><span class="tty-wall__host t-dim">→</span></a>' +
        "</div>" +
        L("命令行也能去：<span class=\"t-cyn\">gallery</span> / <span class=\"t-cyn\">member</span>。", "t-dim");
    });
  }

  /* ---- gallery.html ---- */
  function gridGalleryAll() {
    tileSeq = 0;
    return tile("0.1", "图集", 12, "ls -1", function () {
      return slot("head") + slot("toolbar") + slot("filters") + slot("board");
    }, "tile--wide");
  }

  function gridGalleryTags() {
    tileSeq = 0;
    var st = galleryStats();

    return tile("1.1", "分类", 7, st.total + " 张", function () {
      if (!st.total) return L("图集数据没读到。<span class=\"t-dim\">js/gallery-data.js。</span>", "t-dim");
      return '<div class="tty-meters">' +
        st.order.map(function (t) {
          return meter(t, st.total ? st.tags[t] / st.total : 0, st.tags[t] + " 张");
        }).join("") + "</div>" +
        L("筛选按钮在 0.1 里，切回去点一下就只留那一类。", "t-dim");
    }) +

    tile("1.2", "怎么看图", 5, "hint", function () {
      return '<ol class="tty-rules tty-rules--tight">' +
        "<li><b>点开看大图。</b><span>先上缩略图，原图到了再换，不白屏。</span></li>" +
        "<li><b>左右翻页。</b><span>键盘 ← → 也行，手机上横着划。</span></li>" +
        "<li><b>Esc 关掉。</b><span>关掉后焦点回到原来那张图。</span></li>" +
        "</ol>";
    });
  }

  function gridGalleryMore() {
    tileSeq = 0;
    return tile("2.1", "怎么加图", 7, "README", function () {
      return L('<span class="t-dim">$</span> cat ~/hnyz/gallery/README.md') +
        L("把图放进 <b class=\"t-cyn\">images/gallery/</b>，缩略图放进 <b class=\"t-cyn\">images/gallery/thumbs/</b>，", "t-mut") +
        L("再到 <b class=\"t-cyn\">js/gallery-data.js</b> 里加一条：src / thumb / title / tag。", "t-mut") +
        L("tag 只有两种：<b>梗图</b> 和 <b>社团</b>，筛选按钮就是按它分的。", "t-dim");
    }) +

    tile("2.2", "出口", 5, "cd ~", function () {
      return '<div class="tty-cta">' +
        '<a class="tty-btn" href="index.html">回首页</a>' +
        '<a class="tty-btn tty-btn--ghost" href="index.html#wall">资源墙</a>' +
        "</div>" +
        L("加图、报错、想投稿，都在 QQ 群里说一声。", "t-dim");
    });
  }

  /* ---- member.html ---- */
  function gridMemberWho() {
    tileSeq = 0;
    return tile("0.1", "这个人", 12, "whoami", function () {
      return slot("memberHero");
    }, "tile--wide");
  }

  function gridMemberWorks() {
    tileSeq = 0;
    return tile("1.1", "作品", 12, "ls ~/repos", function () {
      return slot("memberHead") + slot("memberWorks");
    }, "tile--wide");
  }

  function gridMemberMore() {
    tileSeq = 0;
    var rows = memberIndex();
    var current = "";
    try {
      current = new URLSearchParams(window.location.search).get("u") || "";
    } catch (e) {
      current = "";
    }

    return tile("2.1", "换个人看", 7, rows.length + " 人", function () {
      if (!rows.length) return L("成员数据没读到。", "t-dim");
      return '<ul class="tty-stack">' + rows.map(function (r) {
        var mark = r.user === current ? '<span class="t-grn">· 当前</span>' : "";
        return "<li>" +
          '<b><a class="tty-link" href="member.html?u=' + encodeURIComponent(r.user) + '">@' + esc(r.user) + "</a></b>" +
          "<span>" + esc(r.profile.title || r.profile.kicker || "—") + " " + mark + "</span>" +
          "</li>";
      }).join("") + "</ul>";
    }) +

    tile("2.2", "出口", 5, "cd ~", function () {
      return '<div class="tty-cta">' +
        '<a class="tty-btn" href="projects.html">全部项目</a>' +
        '<a class="tty-btn tty-btn--ghost" href="index.html">回首页</a>' +
        "</div>" +
        L("成员主页的地址带参数：<span class=\"t-cyn\">member.html?u=用户名</span>，可以直接发给别人。", "t-dim");
    });
  }

  var PAGES = {
    projects: {
      blocks: [
        { id: "all", cmd: "all", en: "ALL", zh: "全部", title: "gh repo list --all-members", sub: "每个成员一组，点开才加载他的项目" },
        { id: "people", cmd: "people", en: "PEOPLE", zh: "成员", title: "ls ~/hnyz/members", sub: "谁在写，写了什么" },
        { id: "more", cmd: "more", en: "MORE", zh: "相关", title: "cd ..", sub: "回首页 · 看图集 · 换个地方" }
      ],
      grids: { all: gridProjectsAll, people: gridProjectsPeople, more: gridProjectsMore }
    },
    gallery: {
      blocks: [
        { id: "all", cmd: "all", en: "ALL", zh: "全部", title: "ls ~/hnyz/gallery", sub: "点开看大图，左右键翻页" },
        { id: "tags", cmd: "tags", en: "TAGS", zh: "分类", title: "grep -c tag", sub: "梗图和社团，各有多少" },
        { id: "more", cmd: "more", en: "MORE", zh: "说明", title: "cat README.md", sub: "怎么加图 · 怎么回去" }
      ],
      grids: { all: gridGalleryAll, tags: gridGalleryTags, more: gridGalleryMore }
    },
    member: {
      blocks: [
        { id: "who", cmd: "who", en: "WHO", zh: "成员", title: "whoami", sub: "这个人是谁" },
        { id: "works", cmd: "works", en: "WORKS", zh: "作品", title: "ls ~/repos", sub: "他做出来的东西" },
        { id: "more", cmd: "more", en: "MORE", zh: "相关", title: "cd ..", sub: "换个人看 · 回首页" }
      ],
      grids: { who: gridMemberWho, works: gridMemberWorks, more: gridMemberMore }
    }
  };

  /* 当前是哪个页面：带不带 .html、在不在子路径下都认 */
  function pageKey() {
    var seg = window.location.pathname.split("/").pop() || "";
    seg = seg.replace(/\.html?$/i, "");
    return seg ? seg.toLowerCase() : "index";
  }

  /* 关掉时把搬走的节点还回去（顺序：倒着还，嵌套的也对） */
  var adopted = [];

  function fillSlots() {
    if (!root || adopted.length) return;
    var nodes = root.querySelectorAll(".tile-slot[data-slot]");
    for (var i = 0; i < nodes.length; i += 1) {
      var key = nodes[i].getAttribute("data-slot");
      var sel = SLOT_SEL[key];
      if (!sel) { nodes[i].parentNode.removeChild(nodes[i]); continue; }
      var el = document.querySelector(sel);
      if (!el) { nodes[i].className = "tile-slot is-empty"; continue; }
      adopted.push({ node: el, parent: el.parentNode, next: el.nextSibling });
      nodes[i].appendChild(el);
    }
  }

  function returnSlots() {
    for (var i = adopted.length - 1; i >= 0; i -= 1) {
      var a = adopted[i];
      if (!a || !a.node || !a.parent) continue;
      if (a.next && a.next.parentNode === a.parent) a.parent.insertBefore(a.node, a.next);
      else a.parent.appendChild(a.node);
    }
    adopted = [];
  }

  /* ---------------------------------------------------------
     仓库数据：本地缓存优先，静态快照兜底
     --------------------------------------------------------- */
  function renderRepos(box, data) {
    if (!box) return;
    lineIdx = 0;
    var h = [];
    var repos = data && data.repos ? Object.keys(data.repos).map(function (k) { return data.repos[k]; }) : [];
    if (!repos.length) {
      h.push(L("没取到仓库数据，去「全部项目」页看实时版。", "t-dim"));
    } else {
      repos.sort(function (a, b) { return String(b.pushed_at || "").localeCompare(String(a.pushed_at || "")); });
      /* 仓库没写 About 时，用 members.js 里的本地简介兜底，别留一行空话 */
      var localDesc = {};
      (window.HNYZ_MEMBERS || []).forEach(function (m) {
        if (m && m.repo && m.desc) localDesc[m.repo] = m.desc;
      });

      repos.forEach(function (r) {
        var raw = String(r.description || "").trim();
        if (/^(没有简介|暂无简介|无|no description\.?|n\/a)$/i.test(raw)) raw = "";
        var desc = raw
          ? esc(raw)
          : (localDesc[r.name] ? esc(localDesc[r.name]) : '<span class="t-dim">（还没有描述）</span>');
        h.push(L(
          '<span class="t-dim">*</span> <a class="tty-link" href="' + esc(r.html_url || "#") + '" target="_blank" rel="noopener noreferrer">' + esc(r.name || "") + "</a> " +
          '<span class="t-mgt">[' + esc(r.language || "—") + "]</span> " +
          '<span class="t-yel">★' + (r.stargazers_count || 0) + "</span><br>" +
          '<span class="t-mut tty-desc">' + desc + "</span>"
        ));
      });
    }
    box.innerHTML = h.join("");
  }

  function readCachedRepos() {
    try {
      var raw = window.localStorage.getItem("hnyz:github-repo-cache:v1");
      var cache = raw ? JSON.parse(raw) : null;
      if (!cache || typeof cache !== "object") return null;
      var repos = {};
      var newest = 0;
      Object.keys(cache).forEach(function (k) {
        var entry = cache[k];
        if (!entry || !entry.data) return;
        repos[k] = entry.data;
        if (entry.savedAt > newest) newest = entry.savedAt;
      });
      return Object.keys(repos).length ? { repos: repos, newest: newest } : null;
    } catch (e) {
      return null;
    }
  }

  /* 先把缓存画出来（有的话），再拿快照比一次时间：
     快照更老就不动，免得把刚刷新过的数据盖回去 */
  function paintRepos(box) {
    if (!box) return;
    var cached = readCachedRepos();
    if (cached) renderRepos(box, { repos: cached.repos });

    window.fetch("data/repos.json" + VER)
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (store) {
        if (!store || !store.repos) {
          if (!cached) renderRepos(box, null);
          return;
        }
        var generatedAt = Date.parse(store.generatedAt || "") || 0;
        if (!cached || generatedAt > cached.newest) renderRepos(box, store);
      })
      .catch(function () {
        if (!cached) renderRepos(box, null);
      });
  }

  /* 顶部按钮同步完：作品板块里那份也得换 */
  window.addEventListener("hnyz:repos-synced", function () {
    if (!built) return;
    var box = root && root.querySelector("[data-repos]");
    if (!box) return;
    var cached = readCachedRepos();
    if (cached) renderRepos(box, { repos: cached.repos });
  });

  /* ---------------------------------------------------------
     模块级状态
     --------------------------------------------------------- */
  var root = null;
  var railEl = null, stageEl = null, sideEl = null;
  var stageNoEl = null, stageTtlEl = null, stageSubEl = null, stageStatEl = null;
  var echoEl = null, inputEl = null;
  var clockEl = null, upEl = null;
  var grids = [];
  var sideListEl = null;
  var active = 0;
  var built = false;
  var isOpen = false;
  var openedAt = 0;
  var tickTimer = 0;
  var swapTimer = 0;
  var swapToken = 0;
  var scrollRaf = 0;
  /* 板块切换的走线层：一条主线 + 一层光晕 + 一段彗尾 + 一个方块光标 */
  var pathSvg = null;
  var pathGlow = null;
  var pathLine = null;
  var pathTail = null;
  var pathDot = null;
  var pathMark = null;
  var pathBeam = null;
  var pathBeamStop = [];
  var pathRaf = 0;
  var pathHideTimer = 0;
  var pathClearTimer = 0;
  var pathMarkTimer = 0;
  var SVG_NS = "http://www.w3.org/2000/svg";

  var savedActionsParent = null;
  var savedActionsNext = null;

  /* 时钟与 uptime */
  function fmtUptime(ms) {
    var s = Math.floor(ms / 1000);
    return pad(Math.floor(s / 3600)) + ":" + pad(Math.floor((s % 3600) / 60)) + ":" + pad(s % 60);
  }

  function tick() {
    if (!isOpen) return;
    var d = new Date();
    if (clockEl) clockEl.textContent = pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
    if (upEl) upEl.textContent = "v7.2.0 · UP " + fmtUptime(Date.now() - openedAt);
  }

  /* ---------------------------------------------------------
     右栏：当前板块的方块索引
     --------------------------------------------------------- */
  function paintSide(index) {
    if (!sideListEl) return;
    var grid = grids[active];
    var items = grid ? grid.querySelectorAll(".tile") : [];
    var frag = [];
    Array.prototype.forEach.call(items, function (el, i) {
      frag.push('<li><button type="button" data-goto-tile="' + i + '"' + (i === (index || 0) ? ' class="is-current"' : "") + ">" +
        '<span class="side-item__no">' + esc(el.getAttribute("data-tile")) + "</span>" +
        '<span class="side-item__name">' + esc(el.getAttribute("data-name")) + "</span>" +
        '<span class="side-item__w">' + esc(el.style.getPropertyValue("--c")) + " 栏</span>" +
        "</button></li>");
    });
    sideListEl.innerHTML = frag.join("");
    if (stageStatEl) stageStatEl.textContent = items.length + " 块 · 12 栏";
  }

  function markSide(index) {
    if (!sideListEl) return;
    Array.prototype.forEach.call(sideListEl.children, function (li, j) {
      var b = li.firstChild;
      if (!b) return;
      b.classList.toggle("is-current", j === index);
    });
  }

  /* 左栏高亮 + 中区标题 + 右栏索引，一次画齐 */
  function paintChrome() {
    var blk = BLOCKS[active];
    if (railEl) {
      Array.prototype.forEach.call(railEl.children, function (b, j) {
        if (j >= BLOCKS.length) return;
        b.classList.toggle("is-active", j === active);
        b.setAttribute("aria-selected", j === active ? "true" : "false");
      });
    }
    if (stageNoEl) stageNoEl.textContent = active + ":" + blk.id;
    if (stageTtlEl) stageTtlEl.textContent = blk.title;
    if (stageSubEl) stageSubEl.textContent = blk.sub;
    paintSide(grids[active] ? nearestTile(grids[active]) : 0);
  }

  function nearestTile(grid) {
    if (!grid) return 0;
    var top = grid.scrollTop + 12;
    var best = 0, bestTop = -1;
    /* 同一行会有几块 offsetTop 相同，取这一行里的第一块 */
    Array.prototype.forEach.call(grid.children, function (el, i) {
      if (el.offsetTop <= top && el.offsetTop > bestTop) {
        bestTop = el.offsetTop;
        best = i;
      }
    });
    return best;
  }

  /* 内容比一屏高时给底部铺一层渐隐。滚到底就摘掉，
     否则「这里还有」的暗示会一直挂着，反而像没加载完 */
  function updateOverflow() {
    if (!stageEl) return;
    var bd = stageEl.querySelector(".tty-stage__bd");
    var grid = grids[active];
    if (!bd || !grid) return;
    var left = grid.scrollHeight - grid.clientHeight - grid.scrollTop;
    bd.classList.toggle("is-more", left > 8);
  }

  /* ---------------------------------------------------------
     板块切换：沿一条走线推进
     ---------------------------------------------------------
     一条线直接从**新编号**上出发：跨出导航栏、拐进标题条、
     贴着标题条下沿横走，最后向下扎进内容区；线跨出导航栏那一刻，
     新矩阵开始从左往右被「打印」出来。旧编号不参与这条线，
     换板块的落点始终是新标签本身。
     线条分三层叠着画 —— 9px 淡光晕、1.8px 主线、3px 彗尾 ——
     光标是 8px 方块，到终点会炸开一个小方框。
     --------------------------------------------------------- */
  function ensurePathLayer() {
    if (pathSvg || !root) return;
    pathSvg = document.createElementNS(SVG_NS, "svg");
    pathSvg.setAttribute("class", "tty-path");
    pathSvg.setAttribute("aria-hidden", "true");
    pathSvg.setAttribute("focusable", "false");

    /* 扫描光带：一条竖向的淡蓝渐变，跟着光标走，
       让「线扫过的地方」有被照亮的感觉 */
    var defs = document.createElementNS(SVG_NS, "defs");
    var grad = document.createElementNS(SVG_NS, "linearGradient");
    grad.setAttribute("id", "ttyBeamGrad");
    grad.setAttribute("x1", "0");
    grad.setAttribute("y1", "0");
    grad.setAttribute("x2", "1");
    grad.setAttribute("y2", "0");
    [0, 0.12, 0].forEach(function (opacity) {
      var stop = document.createElementNS(SVG_NS, "stop");
      stop.setAttribute("offset", String(pathBeamStop.length / 2));
      stop.setAttribute("stop-opacity", String(opacity));
      grad.appendChild(stop);
      pathBeamStop.push(stop);
    });
    defs.appendChild(grad);
    pathSvg.appendChild(defs);

    pathBeam = document.createElementNS(SVG_NS, "rect");
    pathBeam.setAttribute("class", "tty-path__beam");
    pathBeam.setAttribute("fill", "url(#ttyBeamGrad)");
    pathBeam.setAttribute("width", "56");
    pathSvg.appendChild(pathBeam);

    pathGlow = document.createElementNS(SVG_NS, "path");
    pathGlow.setAttribute("class", "tty-path__glow");
    pathLine = document.createElementNS(SVG_NS, "path");
    pathLine.setAttribute("class", "tty-path__line");
    pathTail = document.createElementNS(SVG_NS, "path");
    pathTail.setAttribute("class", "tty-path__tail");
    /* 位置放在 <g> 上，缩放动画放在 rect 上：
       CSS transform 会盖掉 SVG 的 transform 属性，混在一层会跳位 */
    pathMark = document.createElementNS(SVG_NS, "g");
    pathMark.setAttribute("class", "tty-path__mark");
    var markBox = document.createElementNS(SVG_NS, "rect");
    markBox.setAttribute("width", "16");
    markBox.setAttribute("height", "16");
    markBox.setAttribute("rx", "1");
    markBox.setAttribute("class", "tty-path__mark-box");
    /* 第二圈涟漪：方框先张开一次，紧跟着再散一圈，
       一次扩张看着像「闪了一下」，两圈才像「落下去了」 */
    var markRing = document.createElementNS(SVG_NS, "rect");
    markRing.setAttribute("width", "16");
    markRing.setAttribute("height", "16");
    markRing.setAttribute("rx", "1");
    markRing.setAttribute("class", "tty-path__mark-ring");
    pathMark.appendChild(markRing);
    pathMark.appendChild(markBox);
    pathDot = document.createElementNS(SVG_NS, "rect");
    pathDot.setAttribute("class", "tty-path__dot");
    pathDot.setAttribute("width", "8");
    pathDot.setAttribute("height", "8");
    pathDot.setAttribute("rx", "1");

    pathSvg.appendChild(pathGlow);
    pathSvg.appendChild(pathLine);
    pathSvg.appendChild(pathTail);
    pathSvg.appendChild(pathMark);
    pathSvg.appendChild(pathDot);
    /* 挂在 .tty 上而不是中区：线要能跨过左栏和中区之间的边界，
       挂在中区里会被裁掉一半 */
    root.appendChild(pathSvg);
  }

  function clearPath() {
    if (pathRaf) { window.cancelAnimationFrame(pathRaf); pathRaf = 0; }
    if (pathHideTimer) { window.clearTimeout(pathHideTimer); pathHideTimer = 0; }
    if (pathClearTimer) { window.clearTimeout(pathClearTimer); pathClearTimer = 0; }
    if (pathMarkTimer) { window.clearTimeout(pathMarkTimer); pathMarkTimer = 0; }
    if (!pathSvg) return;
    pathSvg.classList.remove("is-on");
    pathMark.classList.remove("is-hit");
    [pathGlow, pathLine, pathTail].forEach(function (el) {
      el.style.transition = "none";
      el.style.strokeDasharray = "";
      el.style.strokeDashoffset = "";
    });
    pathDot.style.opacity = "";
    if (pathBeam) pathBeam.style.opacity = "0";
  }

  /* 折线 → 带小圆角的路径。拐角半径 7px，线拐弯时不会戳出一个尖 */
  function roundedPath(pts, radius) {
    var clean = [pts[0]];
    for (var i = 1; i < pts.length; i += 1) {
      var prev = clean[clean.length - 1];
      if (Math.abs(pts[i][0] - prev[0]) > 0.5 || Math.abs(pts[i][1] - prev[1]) > 0.5) {
        clean.push(pts[i]);
      }
    }
    if (clean.length < 2) return "";

    var d = "M" + clean[0][0] + " " + clean[0][1];
    for (var j = 1; j < clean.length - 1; j += 1) {
      var a = clean[j - 1], c = clean[j], b = clean[j + 1];
      var v1x = c[0] - a[0], v1y = c[1] - a[1];
      var v2x = b[0] - c[0], v2y = b[1] - c[1];
      var l1 = Math.sqrt(v1x * v1x + v1y * v1y);
      var l2 = Math.sqrt(v2x * v2x + v2y * v2y);
      if (!l1 || !l2) { d += "L" + c[0] + " " + c[1]; continue; }
      var r = Math.min(radius, l1 / 2, l2 / 2);
      var ax = c[0] - (v1x / l1) * r, ay = c[1] - (v1y / l1) * r;
      var bx = c[0] + (v2x / l2) * r, by = c[1] + (v2y / l2) * r;
      d += "L" + ax + " " + ay + "Q" + c[0] + " " + c[1] + " " + bx + " " + by;
    }
    var last = clean[clean.length - 1];
    return d + "L" + last[0] + " " + last[1];
  }

  /* 量栏位，从**新编号本身**出发走一条线进新板块的内容区。
     线不再从旧编号绕过来：换板块的落点一直是新标签，
     所以起点直接放在新标签上（竖栏取右缘中点、横栏取底边中点），
     一拍之内就跨出导航、拐进标题条、扎进内容区。
     返回 { lead, total }：lead 是线跨出导航栏那一刻，
     调用方用它安排新内容开始落位 —— 先看见「选中」，再看见「换页」 */
  function playPath(toIndex, token) {
    if (!railEl || !stageEl || !root) return null;
    var b = railEl.children[toIndex];
    if (!b) return null;

    ensurePathLayer();
    if (!pathSvg) return null;

    /* 以 SVG 自身左上角为原点：.tty 有安全区 padding 时，
       border box 和 SVG 的定位起点会差一截 */
    var pr = pathSvg.getBoundingClientRect();
    if (!pr.width || !pr.height) return null;

    var br = b.getBoundingClientRect();
    var sr = stageEl.getBoundingClientRect();
    var hdr = stageEl.querySelector(".tty-stage__hdr");
    var hr = hdr ? hdr.getBoundingClientRect() : null;
    var railBox = railEl.getBoundingClientRect();
    var verticalRail = railBox.height >= railBox.width;

    /* 走在标题条下沿往上 4px：压着边框线会看不出是「线」，
       再往上又会蹭到标题文字 */
    var hdrBottom = (hr ? hr.bottom - 4 : sr.top + 30) - pr.top;
    var stageLeft = sr.left - pr.left;
    var stageRight = sr.right - pr.left;
    var gateX = Math.round(stageLeft + 14);
    var endX = Math.round(Math.min(stageRight - 32, stageLeft + sr.width * 0.5));
    var endY = Math.round(hdrBottom + 22);
    var pts;

    if (verticalRail) {
      /* 竖栏：从新标签右缘中点出发 —— 这一点就贴在「选中的那一格」上，
         往内容区左边缘走、沿边缘下到标题条、再横进去落到内容第一行 */
      var sx = Math.round(br.right - pr.left - 6);
      var sy = Math.round(br.top + br.height / 2 - pr.top);
      pts = [
        [sx, sy],
        [gateX, sy],
        [gateX, Math.round(hdrBottom)],
        [endX, Math.round(hdrBottom)],
        [endX, endY]
      ];
    } else {
      /* 横栏：线从新标签底边中点垂下去、贴着栏底横进内容区左边，
         再下到标题条、横走一小段、最后落进内容第一行 */
      var nx = Math.round(br.left + br.width / 2 - pr.left);
      var railBottom = Math.round(railBox.bottom - pr.top + 2);
      var nLow = Math.round(br.bottom - pr.top - 8);
      pts = [
        [nx, nLow],
        [nx, railBottom],
        [gateX, railBottom],
        [gateX, Math.round(hdrBottom)],
        [endX, Math.round(hdrBottom)],
        [endX, endY]
      ];
    }

    var d = roundedPath(pts, 7);
    if (!d) return null;

    if (pathGlow) pathGlow.setAttribute("d", d);
    pathLine.setAttribute("d", d);
    pathTail.setAttribute("d", d);
    pathSvg.classList.add("is-on");
    pathMark.classList.remove("is-hit");

    var len = 0;
    try { len = pathLine.getTotalLength(); } catch (e) { len = 0; }
    if (!len) return null;

    /* 一条线走完，中途不落地：起步稍慢、收尾稍快 */
    var total = Math.max(320, Math.min(540, Math.round(len * 0.62)));

    /* 导航段有多长：从新标签出发、拐进内容区左边那一小截。
       它决定「线什么时候算跨出导航、进到内容里」 */
    var gateAt = verticalRail ? 1 : 2;
    var dNav = roundedPath(pts.slice(0, gateAt + 1), 7);
    var lenNav = 0;
    if (dNav) {
      pathLine.setAttribute("d", dNav);
      try { lenNav = pathLine.getTotalLength(); } catch (e) { lenNav = 0; }
      pathLine.setAttribute("d", d);
    }
    var leadLen = Math.min(len * 0.6, Math.max(26, lenNav || len * 0.28));

    var dash = len + " " + len;

    [pathGlow, pathLine].forEach(function (el) {
      if (!el) return;
      el.style.transition = "none";
      el.style.strokeDasharray = dash;
      el.style.strokeDashoffset = String(len);
    });
    /* 彗尾：20px 一段，跟着光标走；9999 的第二段保证只剩这一段可见 */
    pathTail.style.transition = "none";
    pathTail.style.strokeDasharray = "20 9999";
    pathTail.style.strokeDashoffset = "20";

    /* 光带只铺在内容区（标题条下沿到中区底部） */
    if (pathBeam) {
      var beamTop = hdrBottom + 2;
      var beamH = Math.max(0, sr.bottom - pr.top - beamTop);
      pathBeam.setAttribute("y", String(beamTop));
      pathBeam.setAttribute("height", String(beamH));
      pathBeam.style.opacity = "0";
    }

    var p0 = pathLine.getPointAtLength(0);
    pathDot.setAttribute("transform", "translate(" + (p0.x - 4) + "," + (p0.y - 4) + ")");
    pathDot.style.opacity = "1";
    pathMark.setAttribute("transform", "translate(" + (endX - 8) + "," + (endY - 8) + ")");
    void pathLine.getBoundingClientRect();

    /* 收尾快、起步慢，和终端里敲完命令光标跳到下一行的节奏一致 */
    function ease(t) {
      return 1 - Math.pow(1 - t, 3);
    }

    /* 某一刻已经走过的长度：从新编号到内容区，一条 ease 走完不落地 */
    function lenAt(t) {
      var p = Math.min(1, Math.max(0, t / total));
      return len * ease(p);
    }

    /* 线跨出导航栏的时刻：用它决定内容什么时候换，
       正好接上「线到哪儿、页面换到哪儿」 */
    function easeInv(y) {
      return 1 - Math.pow(1 - Math.max(0, Math.min(1, y)), 1 / 3);
    }

    var t0 = 0;
    function follow(now) {
      if (token !== swapToken) { pathRaf = 0; return; }
      if (!t0) t0 = now;
      var t = now - t0;
      var at = lenAt(t);

      pathLine.style.strokeDashoffset = String(len - at);
      if (pathGlow) pathGlow.style.strokeDashoffset = String(len - at);
      pathTail.style.strokeDashoffset = String(20 - at);

      var pt = pathLine.getPointAtLength(at);
      pathDot.setAttribute("transform", "translate(" + (pt.x - 4) + "," + (pt.y - 4) + ")");

      /* 光带只在进了内容区才亮：还在导航栏那几像素里，没什么可照的 */
      if (pathBeam) {
        var beamOn = at > leadLen + 1 && t < total - 24;
        pathBeam.style.opacity = beamOn ? "1" : "0";
        if (beamOn) pathBeam.setAttribute("x", String(Math.round(pt.x - 28)));
      }

      if (t < total) {
        pathRaf = window.requestAnimationFrame(follow);
      } else {
        pathRaf = 0;
        /* 光标不立刻消失：停在落点上，等整层一起淡出，
           否则线到了、头没了，像中途断掉 */
        if (pathBeam) pathBeam.style.opacity = "0";
        pathMark.classList.add("is-hit");
        pathMarkTimer = window.setTimeout(function () {
          pathMark.classList.remove("is-hit");
          pathMarkTimer = 0;
        }, 340);
        /* 线在终点多留一小会儿，再整层淡出：给眼睛一个「走到了」的落点 */
        pathHideTimer = window.setTimeout(function () {
          if (token !== swapToken) return;
          pathSvg.classList.remove("is-on");
          pathHideTimer = 0;
        }, 320);
      }
    }
    pathRaf = window.requestAnimationFrame(follow);
    /* lead 夹在 60–190ms：太短看不出「先选中」，太长又像卡了一下 */
    var lead = Math.round(total * easeInv(leadLen / len));
    lead = Math.max(60, Math.min(190, lead));
    return { lead: lead, total: total };
  }

  function goto(i, opts) {
    if (!built) return;
    var n = BLOCKS.length;
    var next = ((i % n) + n) % n;
    var instant = !!opts && opts.instant;

    if (next === active) {
      /* 首次打开也走这里：把当前板块显示出来并画好两栏 */
      grids[active].hidden = false;
      stampDepth();
      paintChrome();
      updateOverflow();
      try { grids[active].focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
      return;
    }

    var from = grids[active];
    var to = grids[next];

    active = next;
    swapToken += 1;
    var token = swapToken;

    paintChrome();

    if (swapTimer) { window.clearTimeout(swapTimer); swapTimer = 0; }
    if (pathClearTimer) { window.clearTimeout(pathClearTimer); pathClearTimer = 0; }

    if (!motionOK() || instant || document.documentElement.dataset.lite) {
      clearPath();
      from.hidden = true;
      from.classList.remove("is-out");
      to.hidden = false;
      stampDepth();
      to.classList.remove("is-in", "is-fresh");
      to.scrollTop = to.scrollTop || 0;
      markSide(nearestTile(to));
      updateOverflow();
      return;
    }

    /* 连按数字键时上一段可能还没收尾，先把别的矩阵清干净 */
    clearPath();
    for (var gi = 0; gi < grids.length; gi += 1) {
      if (grids[gi] === from || grids[gi] === to) continue;
      grids[gi].classList.remove("is-in", "is-fresh", "is-out");
      grids[gi].hidden = true;
    }
    from.classList.remove("is-in", "is-fresh");
    to.classList.remove("is-in", "is-fresh", "is-out");

    var railItem = railEl ? railEl.children[next] : null;
    if (railItem) {
      railItem.classList.remove("is-flash");
      void railItem.offsetWidth;
      railItem.classList.add("is-flash");
      window.setTimeout(function () { railItem.classList.remove("is-flash"); }, 700);
    }

    var geo = playPath(next, token);

    /* 线先从新标签出发（这几十毫秒里旧内容还在），
       等它跨出导航栏、进到内容区，新的方块再逐块打印出来 ——
       「选中」和「换页」分成先后两拍，不会一起抢眼 */
    var lead = geo ? geo.lead : 0;

    function swapIn() {
      if (token !== swapToken) return;
      from.classList.add("is-out");
      to.hidden = false;
      stampDepth();
      to.classList.add("is-fresh");
      void to.offsetWidth;

      swapTimer = window.setTimeout(function () {
        if (token !== swapToken) return;
        from.hidden = true;
        from.classList.remove("is-out");
        to.classList.remove("is-fresh");
        markSide(nearestTile(to));
        updateOverflow();
        swapTimer = 0;
      }, 360);

      try { to.focus({ preventScroll: true }); } catch (e) { /* 忽略 */ }
    }

    if (lead) {
      swapTimer = window.setTimeout(swapIn, lead);
    } else {
      swapIn();
    }
  }

  function step(dir) {
    goto(active + dir);
  }

  /* ---------------------------------------------------------
     命令行
     --------------------------------------------------------- */
  function echo(html, isErr) {
    if (!echoEl) return;
    var p = document.createElement("p");
    p.className = "tty-echo__ln" + (isErr ? " is-err" : "");
    p.innerHTML = html;
    echoEl.appendChild(p);
    while (echoEl.children.length > 4) echoEl.removeChild(echoEl.firstChild);
    echoEl.scrollTop = echoEl.scrollHeight;
  }

  var ALIAS = {
    main: "overview", index: "overview", start: "overview",
    man: "about", sched: "about", schedule: "about",
    build: "work", git: "work", repos2: "work",
    ssh: "join", faq: "join", msg: "join", guestbook: "join"
  };

  /* 「删库」彩蛋：逐行打删除进度，最后揭穿。
     真删是不存在的 —— 这个站连后端都没有，删哪门子库。 */
  function rmRf() {
    var lines = [
      "rm: 正在删除 / —— 请稍候",
      "  removing /index.html",
      "  removing /projects.html",
      "  removing /gallery.html",
      "  removing /member.html",
      "  removing /arduino.html",
      "  removing /js/term-tui.js",
      "  removing /css/style.css"
    ];
    var i = 0;
    var timer = window.setInterval(function () {
      if (i >= lines.length) {
        window.clearInterval(timer);
        window.setTimeout(function () {
          echo("好了，删完了。");
          window.setTimeout(function () {
            echo("<span class='t-grn'>骗你的。</span>这是浏览器，文件根本不在你手上。");
            window.setTimeout(function () {
              echo("<span class='t-dim'>不过刚才那几秒，你是不是真信了。</span>");
            }, 700);
          }, 800);
        }, 400);
        return;
      }
      echo("<span class='t-dim'>" + lines[i] + "</span>");
      i += 1;
    }, 260);
  }

  function runCommand(raw) {
    /* 按 : 聚焦时个别输入法/合成事件会把冒号留在框里，先剥掉 */
    var c = String(raw || "").trim().replace(/^[:/>]+\s*/, "");
    echo('<span class="t-dim">guest@hnyz:~$</span> ' + esc(c));
    var k = c.toLowerCase().replace(/\s+/g, "");
    if (!k) return;

    for (var i = 0; i < BLOCKS.length; i += 1) {
      if (k === BLOCKS[i].cmd) { goto(i); return; }
      if (k === String(i)) { goto(i); return; }
    }
    if (ALIAS[k]) {
      for (var j = 0; j < BLOCKS.length; j += 1) {
        if (BLOCKS[j].id === ALIAS[k]) { goto(j); return; }
      }
    }

    /* 极致档只留终端主页：跳页命令没有去处，直接说清楚 */
    if (document.documentElement.dataset.lite === "2" &&
        (k === "gallery" || k === "member" || k === "members" || k === "projects" || k === "repos" ||
         k === "arduino" || k === "led" || k === "zaco" || k === "guess" ||
         k === "draw" || k === "drawfunc" || k === "fx" || k === "surge" || k === "dive" || k === "club" ||
         k === "cells" || k === "rogue")) {
      echo("极致模式：只保留终端主页。项目与作品在这个终端的 <span class='t-cyn'>work</span> 板块。");
      return;
    }

    switch (k) {
      case "help":
      case "?":
        echo("可用命令：<br>" +
          "　<span class='t-cyn'>overview about work join</span>　切到对应板块<br>" +
          "　<span class='t-cyn'>0-" + (BLOCKS.length - 1) + "</span>　切板块　<span class='t-cyn'>ls</span>　列出板块<br>" +
          (document.documentElement.dataset.lite === "2"
            ? ""
            : "　<span class='t-cyn'>gallery member projects arduino</span>　打开对应页面<br>" +
              "　<span class='t-cyn'>zaco draw</span>　猜数字 / 画曲线<br>" +
              "　<span class='t-cyn'>surge club cells</span>　深海突围 / 社团模拟器 / 细胞回廊<br>") +
          "　<span class='t-cyn'>whoami clear</span>　我是谁 / 清屏");
        return;
      case "ls":
        echo(BLOCKS.map(function (b, j) { return "<span class='t-dim'>" + j + "</span>:" + b.cmd; }).join("　"));
        return;
      case "whoami":
        echo("guest — 衡南一中编程社的访客。输入 <span class='t-cyn'>join</span> 看怎么加入。");
        return;
      case "clear":
        echoEl.innerHTML = "";
        return;
      case "gallery":
        echo("→ opening gallery.html");
        window.setTimeout(function () { window.location.href = "gallery.html"; }, 240);
        return;
      case "member":
      case "members":
        echo("→ opening member.html");
        window.setTimeout(function () { window.location.href = "member.html"; }, 240);
        return;
      case "projects":
      case "repos":
        echo("→ opening projects.html");
        window.setTimeout(function () { window.location.href = "projects.html"; }, 240);
        return;
      case "arduino":
      case "led":
        echo("→ opening arduino.html");
        window.setTimeout(function () { window.location.href = "arduino.html"; }, 240);
        return;
      case "zaco":
      case "guess":
        echo("→ opening zaco.html");
        window.setTimeout(function () { window.location.href = "zaco.html"; }, 240);
        return;
      case "draw":
      case "drawfunc":
      case "fx":
        echo("→ opening drawfunc.html");
        window.setTimeout(function () { window.location.href = "drawfunc.html"; }, 240);
        return;
      case "surge":
      case "dive":
        echo("→ opening surge.html");
        window.setTimeout(function () { window.location.href = "surge.html"; }, 240);
        return;
      case "club":
        echo("→ opening club.html");
        window.setTimeout(function () { window.location.href = "club.html"; }, 240);
        return;
      case "cells":
      case "rogue":
        echo("→ opening cells.html");
        window.setTimeout(function () { window.location.href = "cells.html"; }, 240);
        return;
      /* ---------------------------------------------------
         没写进 help 的那几个。别在文档里列它们 —— 列出来就不叫彩蛋了。
         --------------------------------------------------- */
      case "sudo":
      case "sudorm-rf/":
      case "sudorm-rf/*":
        if (k === "sudo") {
          echo("guest 不在 sudoers 文件里。此事将被上报。", true);
          return;
        }
        rmRf();
        return;
      case "make":
        echo("make: *** 没有指明目标，也找不到 makefile。停。", true);
        return;
      case "sandwich":
      case "makemesandwich":
        echo("好的。<br><span class='t-dim'>（你想要一个三明治。你说「做一个三明治」。于是你得到了一个三明治。）</span>");
        return;
      case "whale":
      case "deepy":
        if (crossWhale(grids[active])) echo("↑ 它游过去了。", "t-dim");
        else echo("这会儿它不想动（可能是极致档，或者在减少动效）。");
        return;
      case "konami":
        echo("↑↑↓↓←→←→BA —— 在页面上按，不是在终端里按。");
        return;
      case "credits":
        echo("衡南一中编程社 · 2026<br>HTML / CSS / JavaScript，没有构建服务器，没有后端。<br><span class='t-dim'>它只是一堆文件，放在一个会返还文件的服务器上。</span>");
        return;
      case "exit":
      case "logout":
        echo("退不出去的。这里就是全部了。");
        return;
      case "rm":
        echo("rm: 缺少操作数", true);
        return;
      default:
        echo("tty: command not found: " + esc(k) + "　<span class='t-dim'>(try: help)</span>", true);
    }
  }

  /* ---------------------------------------------------------
     复制（带老内核回退）
     --------------------------------------------------------- */
  function flash(btn, ok) {
    if (!btn) return;
    var old = btn.getAttribute("data-copy-label") || btn.textContent;
    btn.setAttribute("data-copy-label", old);
    btn.textContent = ok ? "已复制 ✓" : "复制失败";
    btn.classList.add("is-done");
    window.setTimeout(function () {
      btn.textContent = old;
      btn.classList.remove("is-done");
    }, 1400);
  }

  function doCopy(btn) {
    var text = btn.getAttribute("data-copy") || "";
    function legacy() {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      document.body.removeChild(ta);
      flash(btn, ok);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { flash(btn, true); }, legacy);
    } else {
      legacy();
    }
  }

  /* ---------------------------------------------------------
     事件：根上走一遍委托，切换皮肤拆 DOM 时一起消失
     --------------------------------------------------------- */
  function bindRoot() {
    /* 左栏板块 */
    railEl.addEventListener("click", function (e) {
      var b = e.target.closest("button[data-block]");
      if (!b) return;
      goto(parseInt(b.getAttribute("data-block"), 10) || 0);
    });

    /* 右栏：方块索引 / 上下板块 */
    sideEl.addEventListener("click", function (e) {
      var t = e.target.closest("button[data-goto-tile]");
      if (t) {
        var grid = grids[active];
        var idx = parseInt(t.getAttribute("data-goto-tile"), 10);
        var el = grid && grid.children[idx];
        if (!el) return;
        grid.scrollTo({ top: Math.max(0, el.offsetTop - 6), behavior: motionOK() ? "smooth" : "auto" });
        markSide(idx);
        /* 内容不满一屏时滚不动，给目标方块闪一下边框，否则点了像没反应 */
        el.classList.add("is-ping");
        window.setTimeout(function () { el.classList.remove("is-ping"); }, 900);
        return;
      }
      var p = e.target.closest("button[data-step]");
      if (p) step(parseInt(p.getAttribute("data-step"), 10) || 1);
    });

    /* 方块内的复制 / 留言板 */
    stageEl.addEventListener("click", function (e) {
      var cp = e.target.closest("[data-copy]");
      if (cp) { doCopy(cp); return; }
      if (e.target.closest("[data-open-guestbook]")) {
        /* 极致档：关掉终端就等于把纸带层放出来，和「只留终端」冲突。
           这里只解释一句，不真的跳走 */
        if (document.documentElement.dataset.lite === "2") {
          echo("极致模式：只保留终端主页。留言板要回到轻量模式才能打开。");
          return;
        }
        close();
        window.setTimeout(function () {
          var el = document.getElementById("guestbook");
          if (!el) return;
          el.scrollIntoView({ behavior: motionOK() ? "smooth" : "auto", block: "start" });
        }, 90);
      }
    });

    /* 滚动时把右栏索引跟着挪（rAF 节流，不逐帧算） */
    stageEl.addEventListener("scroll", function (e) {
      var grid = e.target;
      if (!grid || !grid.classList || !grid.classList.contains("tty-grid")) return;
      if (scrollRaf) return;
      scrollRaf = window.requestAnimationFrame(function () {
        scrollRaf = 0;
        if (grid === grids[active]) {
          markSide(nearestTile(grid));
          updateOverflow();
        }
      });
    }, true);

    /* 手机：内容区左右滑切换板块。终端没有侧滑菜单，
       手势是最快的入口；纵向位移更大时立刻让给滚动 */
    var swipeX = 0, swipeY = 0, swipeOn = false;
    stageEl.addEventListener("touchstart", function (e) {
      if (e.touches.length !== 1) { swipeOn = false; return; }
      swipeX = e.touches[0].clientX;
      swipeY = e.touches[0].clientY;
      swipeOn = true;
    }, { passive: true });

    stageEl.addEventListener("touchmove", function (e) {
      if (!swipeOn || e.touches.length !== 1) return;
      var dy = Math.abs(e.touches[0].clientY - swipeY);
      var dx = Math.abs(e.touches[0].clientX - swipeX);
      if (dy > 16 && dy > dx) swipeOn = false;
    }, { passive: true });

    stageEl.addEventListener("touchend", function (e) {
      if (!swipeOn) return;
      swipeOn = false;
      var t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      var dx = t.clientX - swipeX;
      var dy = t.clientY - swipeY;
      /* 横着走过 56px、且明显比纵向多，才算一次翻页 */
      if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
      step(dx < 0 ? 1 : -1);
    }, { passive: true });

    /* 输入行 */
    var form = root.querySelector(".tty__prompt");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      runCommand(inputEl.value);
      inputEl.value = "";
    });
    inputEl.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { inputEl.blur(); e.stopPropagation(); }
    });
  }

  /* 这些监听绑在 document 上，模块加载时只绑一次：
     TUI 是「切走就拆、切回重建」的，绑在 build() 里会一路累积 */
  var resizeRaf = 0;
  window.addEventListener("resize", function () {
    if (resizeRaf) return;
    resizeRaf = window.requestAnimationFrame(function () {
      resizeRaf = 0;
      if (isOpen) { updateOverflow(); stampDepth(); }
    });
  });

  /* 切到轻量/极致：视差当场停下，别在省电的档位上继续跟着指针算。
     看事件里的 tier 而不是属性：属性的写入顺序将来若有调整，这里也不会漏 */
  document.addEventListener("hnyz:lite", function (e) {
    var tier = e && e.detail ? e.detail.tier : 0;
    if (tier !== 0 || !tiltAllowed()) resetTilt();
  });

  document.addEventListener("keydown", function (e) {
    if (!isOpen) return;
    if (e.target === inputEl) return; /* 输入行里让 shell 自己处理 */

    var k = e.key;
    if (k >= "0" && k <= String(Math.min(9, BLOCKS.length - 1))) {
      e.preventDefault();
      goto(parseInt(k, 10));
      return;
    }
    if (k === "[" || k === "h" || k === "ArrowLeft") { e.preventDefault(); step(-1); return; }
    if (k === "]" || k === "l" || k === "ArrowRight") { e.preventDefault(); step(1); return; }
    if (k === ":" || k === "/") { e.preventDefault(); try { inputEl.focus(); } catch (err) { /* 忽略 */ } return; }
    if (k === "?") { e.preventDefault(); runCommand("help"); return; }
    if (k === "Escape") { return; }

    var grid = grids[active];
    if (!grid) return;
    if (k === "j" || k === "ArrowDown") { e.preventDefault(); grid.scrollTop += 72; return; }
    if (k === "k" || k === "ArrowUp") { e.preventDefault(); grid.scrollTop -= 72; return; }
  });

  window.addEventListener("hashchange", function () {
    /* 从别处带 #guestbook 这类锚点进来时，让位给真正的页面内容。
       极致档没有「真正的页面内容」可让，终端继续占着 */
    if (document.documentElement.dataset.lite === "2") return;
    if (isOpen && window.location.hash) close();
  });

  /* ---------------------------------------------------------
     顶栏按钮：把原顶栏的 .header-actions 整块搬进 TUI，
     关掉时再搬回去——监听器都在元素上，搬家不影响功能
     --------------------------------------------------------- */
  function adoptActions() {
    var ha = document.querySelector(".header-actions");
    if (!ha) return;
    /* 已经搬进来了就别再搬一次：反复 open 会把「原来的位置」
       记成终端顶栏，关闭时按钮被插进已拆掉的节点里 */
    var dock = root.querySelector(".tty__actions");
    if (dock && ha.parentNode === dock) return;
    savedActionsParent = ha.parentNode;
    savedActionsNext = ha.nextSibling;
    root.querySelector(".tty__actions").appendChild(ha);
  }

  function returnActions() {
    if (!document.querySelector(".tty") || !savedActionsParent) return;
    var ha = document.querySelector(".header-actions");
    if (ha) {
      try { savedActionsParent.insertBefore(ha, savedActionsNext); } catch (e) { savedActionsParent.appendChild(ha); }
    }
    savedActionsParent = null;
    savedActionsNext = null;
  }

  /* ---------------------------------------------------------
     开 / 关
     --------------------------------------------------------- */
  function open() {
    if (!built) return;
    isOpen = true;
    openedAt = Date.now();
    adoptActions();
    root.classList.add("is-on");
    root.setAttribute("aria-hidden", "false");
    document.documentElement.classList.add("tty-on");
    document.body.classList.add("tty-on");
    fillSlots();
    window.scrollTo(0, 0);
    goto(active, { instant: true });
    tick();
    if (tickTimer) window.clearInterval(tickTimer);
    /* 极致档：时钟停在打开那一刻，不再每秒重绘一次整行 */
    if (document.documentElement.dataset.lite !== "2") {
      tickTimer = window.setInterval(tick, 1000);
    }
  }

  function close() {
    isOpen = false;
    if (tickTimer) { window.clearInterval(tickTimer); tickTimer = 0; }
    returnSlots();
    if (root) {
      root.classList.remove("is-on");
      root.setAttribute("aria-hidden", "true");
    }
    returnActions();
    document.documentElement.classList.remove("tty-on");
    document.body.classList.remove("tty-on");
  }

  /* ---------------------------------------------------------
     构建（只建一次；切走皮肤时拆掉）
     --------------------------------------------------------- */
  function build() {
    var rail = BLOCKS.map(function (b, i) {
      return '<button type="button" role="tab" data-block="' + i + '" aria-selected="false">' +
        '<span class="rail__no">' + i + "</span>" +
        '<span class="rail__txt"><b>' + b.en + "</b><i>" + b.zh + "</i></span>" +
        '<span class="rail__dot" aria-hidden="true"></span>' +
        "</button>";
    }).join("") +
      '<div class="rail__games" aria-label="小游戏">' +
      '  <span class="rail__games-hdr">GAMES / 游戏</span>' +
      '  <a class="rail__game" href="./surge.html"><span class="rail__no">G1</span><span class="rail__txt"><b>DEEPY</b><i>深海突围</i></span><span class="rail__dot" aria-hidden="true"></span></a>' +
      '  <a class="rail__game" href="./club.html"><span class="rail__no">G2</span><span class="rail__txt"><b>CLUB</b><i>社团模拟器</i></span><span class="rail__dot" aria-hidden="true"></span></a>' +
      '  <a class="rail__game" href="./cells.html"><span class="rail__no">G3</span><span class="rail__txt"><b>CELLS</b><i>细胞回廊</i></span><span class="rail__dot" aria-hidden="true"></span></a>' +
      "</div>";

    var gridHtml = BLOCKS.map(function (b) {
      return '<div class="tty-grid" role="tabpanel" tabindex="-1" aria-label="' + esc(b.en + " · " + b.zh) + '" hidden>' +
        GRIDS[b.id]() + "</div>";
    }).join("");

    root = document.createElement("div");
    root.className = "tty";
    root.setAttribute("role", "application");
    root.setAttribute("aria-label", "HNYZ 终端");
    root.setAttribute("aria-hidden", "true");
    root.innerHTML =
      '<div class="tty__top">' +
      '  <span class="tty__logo" aria-hidden="true"></span>' +
      '  <span class="tty__brand">HNYZ<i>//TTY</i></span>' +
      '  <span class="tty__sess">hnyz@club · tty1 · <b>雾蓝</b></span>' +
      '  <span class="tty__clock" aria-hidden="true"></span>' +
      '  <span class="tty__actions"></span>' +
      "</div>" +
      '<div class="tty__shell">' +
      '  <nav class="tty__rail" role="tablist" aria-label="板块" aria-orientation="vertical">' + rail + "</nav>" +
      '  <div class="tty__stage">' +
      '    <div class="tty-stage__hdr">' +
      '      <span class="tty-stage__no">0:overview</span>' +
      '      <b class="tty-stage__ttl">launchpad</b>' +
      '      <span class="tty-stage__sub"></span>' +
      '      <span class="tty-stage__stat"></span>' +
      "    </div>" +
      '    <div class="tty-stage__bd">' + gridHtml + "</div>" +
      "  </div>" +
      '  <div class="tty__side" role="group" aria-label="板块索引">' +
      '    <div class="side__hdr"><span>BLOCKS</span><i class="side__hint">点一行滚过去</i></div>' +
      '    <ol class="side__list"></ol>' +
      '    <div class="side__nav">' +
      '      <button type="button" data-step="-1" aria-label="上一个板块">←</button>' +
      '      <span class="side__nav-txt">上一 / 下一</span>' +
      '      <button type="button" data-step="1" aria-label="下一个板块">→</button>' +
      "    </div>" +
      '    <div class="side__meta">' +
      '      <div><span>主题</span><b>雾蓝</b></div>' +
      '      <div><span>布局</span><b>12 栏</b></div>' +
      '      <div><span>板块</span><b>' + BLOCKS.length + ' 个</b></div>' +
      "    </div>" +
      "  </div>" +
      "</div>" +
      '<div class="tty__echo" aria-live="polite"></div>' +
      '<form class="tty__prompt">' +
      '  <label class="tty__prompt-label" for="tty-cmd-input">guest@hnyz:~$</label>' +
      '  <input id="tty-cmd-input" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" aria-label="输入命令，help 查看可用命令">' +
      "</form>" +
      '<footer class="tty__legend" aria-hidden="true">' +
      '  <span class="tty-legend__path"><b>~/hnyz</b> · ' + BLOCKS.length + ' 个板块</span>' +
      '  <span class="tty-legend__keys"><kbd>0-' + (BLOCKS.length - 1) + '</kbd> 换板块 · <kbd>[ ]</kbd> 前后 · <kbd>↑↓</kbd>/<kbd>j k</kbd> 滚动 · <kbd>:</kbd> 命令 · <kbd>?</kbd> 帮助</span>' +
      '  <span class="tty__up"></span>' +
      "</footer>";

    document.body.appendChild(root);

    railEl = root.querySelector(".tty__rail");
    stageEl = root.querySelector(".tty__stage");
    sideEl = root.querySelector(".tty__side");
    sideListEl = root.querySelector(".side__list");
    stageNoEl = root.querySelector(".tty-stage__no");
    stageTtlEl = root.querySelector(".tty-stage__ttl");
    stageSubEl = root.querySelector(".tty-stage__sub");
    stageStatEl = root.querySelector(".tty-stage__stat");
    echoEl = root.querySelector(".tty__echo");
    inputEl = root.querySelector("#tty-cmd-input");
    clockEl = root.querySelector(".tty__clock");
    upEl = root.querySelector(".tty__up");

    grids = Array.prototype.slice.call(root.querySelectorAll(".tty-grid"));

    /* 顶栏的小鲸鱼：Deepy 的首帧，1px 一格刚好压在 46px 的顶栏里 */
    var logoEl = root.querySelector(".tty__logo");
    if (logoEl) logoEl.innerHTML = deepyBox(1, "", false);

    /* 概览那块：等方块都插好再挂 canvas */
    mountDeepy(root.querySelector(".tty-grid .tty-deepy"));

    bindRoot();
    bindTilt();
    stampDepth();
    built = true;

    /* 作品板块：本地缓存优先，静态快照兜底 */
    var box = root.querySelector("[data-repos]");
    if (box && window.fetch) {
      paintRepos(box);
    } else if (box) {
      renderRepos(box, null);
    }
  }

  function teardown() {
    close();
    stopDeepy();
    stopWhale(false);
    resetTilt();
    if (swapTimer) { window.clearTimeout(swapTimer); swapTimer = 0; }
    clearPath();
    swapToken += 1;
    if (root && root.parentNode) root.parentNode.removeChild(root);
    root = null; railEl = null; stageEl = null; sideEl = null;
    echoEl = null; inputEl = null; clockEl = null; upEl = null;
    sideListEl = null; grids = [];
    pathSvg = null; pathLine = null; pathDot = null;
    built = false;
    active = 0;
  }

  /* ---------------------------------------------------------
     对外：只有 sync 一个口子
     --------------------------------------------------------- */
  /* 换页配置：首页四个板块，projects / gallery / member 各一套。
     不认识的页面（dino.html 之类）返回 null —— 那边维持原样。 */
  function usePage() {
    var key = pageKey();
    var page = Object.prototype.hasOwnProperty.call(PAGES, key) ? PAGES[key] : null;
    if (page) {
      BLOCKS = page.blocks;
      GRIDS = page.grids;
    } else if (key === "index" || document.querySelector("section.hero")) {
      BLOCKS = INDEX_BLOCKS;
      GRIDS = INDEX_GRIDS;
    } else {
      return false;
    }
    active = 0;
    return true;
  }

  /* 在手机上 TUI 会接管整个视口，而且没有为触屏设计。窄屏时只记住
     “想打开”，不建 DOM；宽度回到桌面后再恢复。 */
  var narrow = window.matchMedia ? window.matchMedia("(max-width: 900px), (hover: none) and (pointer: coarse)") : null;
  var wantOpen = false;

  function sync(on) {
    if (on) {
      /* 先定板块，再建：build() 是一次性拼好整棵树的 */
      if (!usePage()) return;
      wantOpen = true;
      if (narrow && narrow.matches) {
        if (built && isOpen) close();
        return;
      }
      if (!built) build();
      /* 已经开着就不要再 open 一次：adoptActions 与 goto 都会重跑 */
      if (!isOpen) open();
    } else {
      wantOpen = false;
      if (built) {
        if (isOpen) close();
        teardown();
        BLOCKS = INDEX_BLOCKS;
        GRIDS = INDEX_GRIDS;
      }
    }
  }

  if (narrow) {
    var onNarrowChange = function () {
      if (!wantOpen) return;
      if (narrow.matches) {
        if (built && isOpen) close();
      } else if (!built || !isOpen) {
        sync(true);
      }
    };
    if (narrow.addEventListener) narrow.addEventListener("change", onNarrowChange);
    else if (narrow.addListener) narrow.addListener(onNarrowChange);
  }

  window.HNYZTUI = { sync: sync, goto: goto, run: runCommand };

  /* 直接带 style=term 打开首页时，skins.js 会调 sync(true)，这里不用抢跑 */
})();
