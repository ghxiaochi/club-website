/* =========================================================
   HNYZ · breadboard.js — 板子上的接线
   ---------------------------------------------------------
   这一份只管三件事：
     1. 每个可接的点在哪（坐标照着 arduino.html 里的 SVG 写）；
     2. 点两下就连一根线，线画成一根有弧度的杜邦线；
     3. 连通性算出来交给 arduino.js：哪个元件真的接到了哪个脚。

   为什么值得单开一个文件：坐标是这个模块唯一的真相来源，
   板面 SVG 改一次只要改这里一张表，不用在 HTML 里手改 path。

   线只存在于页面上，不联网、不存盘（刷新就还原）。
   ========================================================= */
(function (global) {
  "use strict";

  /* ---------------------------------------------------------
     焊盘表
     ---------------------------------------------------------
     kind = "pin"   开发板排针，key 就是引脚号（"13" / "~9" / "GND"）
     kind = "term"  面包板元件的端子，part 是元件名，key 是 a / b
     kind = "rail"  面包板两侧的电源轨
     坐标统一用 SVG 的 viewBox 坐标（760 × 520）。
     --------------------------------------------------------- */
  var PADS = [
    /* 数字排针，从左到右：AREF GND 13 12 11 10 ~9 8 ~7 ~6 ~5 4 ~3 2 ~1 0 */
    { id: "D:AREF", kind: "pin", key: "AREF", label: "AREF", x: 157, y: 63 },
    { id: "D:GND1", kind: "pin", key: "GND", label: "GND", x: 175, y: 63, gnd: true },
    { id: "D:13", kind: "pin", key: "13", label: "13", x: 193, y: 63 },
    { id: "D:12", kind: "pin", key: "12", label: "12", x: 211, y: 63 },
    { id: "D:11", kind: "pin", key: "11", label: "11", x: 229, y: 63 },
    { id: "D:10", kind: "pin", key: "10", label: "10", x: 247, y: 63 },
    { id: "D:9", kind: "pin", key: "9", label: "~9", x: 265, y: 63, pwm: true },
    { id: "D:8", kind: "pin", key: "8", label: "8", x: 283, y: 63 },
    { id: "D:7", kind: "pin", key: "7", label: "~7", x: 301, y: 63, pwm: true },
    { id: "D:6", kind: "pin", key: "6", label: "~6", x: 319, y: 63, pwm: true },
    { id: "D:5", kind: "pin", key: "5", label: "~5", x: 337, y: 63, pwm: true },
    { id: "D:4", kind: "pin", key: "4", label: "4", x: 355, y: 63 },
    { id: "D:3", kind: "pin", key: "3", label: "~3", x: 373, y: 63, pwm: true },
    { id: "D:2", kind: "pin", key: "2", label: "2", x: 391, y: 63 },
    { id: "D:1", kind: "pin", key: "1", label: "~1", x: 409, y: 63, pwm: true },
    { id: "D:0", kind: "pin", key: "0", label: "0", x: 427, y: 63 },

    /* 电源 / 模拟排针 */
    { id: "P:IOREF", kind: "pin", key: "IOREF", label: "IOREF", x: 203, y: 383 },
    { id: "P:RST", kind: "pin", key: "RST", label: "RST", x: 221, y: 383 },
    { id: "P:3V3", kind: "pin", key: "3V3", label: "3V3", x: 239, y: 383 },
    { id: "P:5V", kind: "pin", key: "5V", label: "5V", x: 257, y: 383, vcc: true },
    { id: "P:GND1", kind: "pin", key: "GND", label: "GND", x: 275, y: 383, gnd: true },
    { id: "P:GND2", kind: "pin", key: "GND", label: "GND", x: 293, y: 383, gnd: true },
    { id: "P:VIN", kind: "pin", key: "VIN", label: "VIN", x: 311, y: 383 },
    { id: "P:A0", kind: "pin", key: "A0", label: "A0", x: 329, y: 383, analog: true },
    { id: "P:A1", kind: "pin", key: "A1", label: "A1", x: 347, y: 383, analog: true },
    { id: "P:A2", kind: "pin", key: "A2", label: "A2", x: 365, y: 383, analog: true },
    { id: "P:A3", kind: "pin", key: "A3", label: "A3", x: 383, y: 383, analog: true },

    /* 面包板电源轨：上下各一条，蓝色的 − 那一排当 GND 用 */
    { id: "R:GND-TOP", kind: "rail", key: "GND", label: "−", x: 486, y: 92, gnd: true },
    { id: "R:GND-BOT", kind: "rail", key: "GND", label: "−", x: 486, y: 408, gnd: true },

    /* 元件端子：坐标挨着画出来的元件，接上去线头正好落在上面 */
    { id: "T:led9:a", kind: "term", part: "led9", term: "a", label: "LED 正极", x: 518, y: 140 },
    { id: "T:led9:b", kind: "term", part: "led9", term: "b", label: "LED 负极", x: 536, y: 170 },
    { id: "T:btn2:a", kind: "term", part: "btn2", term: "a", label: "按钮 1", x: 610, y: 186 },
    { id: "T:btn2:b", kind: "term", part: "btn2", term: "b", label: "按钮 2", x: 670, y: 208 },
    { id: "T:buzzer8:a", kind: "term", part: "buzzer8", term: "a", label: "蜂鸣器 +", x: 536, y: 310 },
    { id: "T:buzzer8:b", kind: "term", part: "buzzer8", term: "b", label: "蜂鸣器 −", x: 562, y: 340 },
    { id: "T:servo7:a", kind: "term", part: "servo7", term: "a", label: "舵机 信号", x: 640, y: 320 },
    { id: "T:servo7:b", kind: "term", part: "servo7", term: "b", label: "舵机 地", x: 684, y: 356 }
  ];

  var BY_ID = Object.create(null);
  var i;
  for (i = 0; i < PADS.length; i += 1) BY_ID[PADS[i].id] = PADS[i];

  function pad(id) {
    return Object.prototype.hasOwnProperty.call(BY_ID, id) ? BY_ID[id] : null;
  }

  /* ---------------------------------------------------------
     接线板
     ---------------------------------------------------------
     wires 里每一条是 [aId, bId]。连通性用并查集算，
     元件和引脚是不是接在一起，就是「同一个集合」。
     --------------------------------------------------------- */
  function Board(svg, opts) {
    this.svg = svg;
    this.opt = opts || {};
    this.wireLayer = svg.querySelector("[data-wire-layer]");
    this.padLayer = svg.querySelector("[data-pad-layer]");
    this.hintEl = this.opt.hint || null;
    this.wires = [];
    this.pending = null;
    this.disabled = false;
    this.coarse = false;
    this.makePads();
  }

  /* 画焊盘：一个 6px 的圆点，外圈一个 14px 的透明大圆当点击热区。
     热区比看得见的大一圈 —— 手指点不中这件事，仿真网站上也是一样的。 */
  Board.prototype.makePads = function () {
    if (!this.padLayer) return;
    var NS = "http://www.w3.org/2000/svg";
    var self = this;
    var frag = this.svg.ownerDocument.createDocumentFragment();
    for (var j = 0; j < PADS.length; j += 1) {
      var p = PADS[j];
      var g = this.svg.ownerDocument.createElementNS(NS, "g");
      g.setAttribute("class", "ard-pad");
      g.setAttribute("data-pad", p.id);
      g.setAttribute("role", "button");
      g.setAttribute("tabindex", "0");
      g.setAttribute("aria-label", p.label + " 焊盘");

      var hit = this.svg.ownerDocument.createElementNS(NS, "circle");
      hit.setAttribute("class", "ard-pad__hit");
      hit.setAttribute("cx", p.x);
      hit.setAttribute("cy", p.y);
      hit.setAttribute("r", 11);
      g.appendChild(hit);

      var dot = this.svg.ownerDocument.createElementNS(NS, "circle");
      dot.setAttribute("class", "ard-pad__dot");
      dot.setAttribute("cx", p.x);
      dot.setAttribute("cy", p.y);
      dot.setAttribute("r", 3.4);
      g.appendChild(dot);

      frag.appendChild(g);
    }
    this.padLayer.appendChild(frag);
    this.fitHits();

    /* 点焊盘：委托到层上，省得给 36 个点各挂一个监听。
       手指/粗指针时热区是叠着的，按「离落点最近的焊盘」判定，
       点歪一点也落在你想点的那颗上，不会连到隔壁去。 */
    this.padLayer.addEventListener("click", function (event) {
      if (self.disabled) return;
      var id = null;
      if (self.coarse && event.clientX) {
        id = self.nearest(event.clientX, event.clientY, 26);
      }
      if (!id) {
        var g = event.target.closest ? event.target.closest("[data-pad]") : null;
        if (!g) return;
        id = g.getAttribute("data-pad");
      }
      self.toggle(id);
    });
    /* 窗口变了、板子被缩放或转屏，热区要跟着重算 */
    if (!Board.__resizeBound) {
      Board.__resizeBound = true;
      var relayout = function () {
        for (var n = 0; n < Board.__all.length; n += 1) Board.__all[n].fitHits();
      };
      if (window.addEventListener) {
        window.addEventListener("resize", relayout);
        window.addEventListener("orientationchange", relayout);
      }
    }
    Board.__all.push(this);
    this.makeCatch();
    this.padLayer.addEventListener("keydown", function (event) {
      if (event.key !== "Enter" && event.key !== " ") return;
      var g = event.target.closest ? event.target.closest("[data-pad]") : null;
      if (!g) return;
      event.preventDefault();
      self.toggle(g.getAttribute("data-pad"));
    });
  };

  /* 热区自适应：SVG 是 760 单位宽，被缩到手机屏幕上只剩 350 多个
     CSS 像素，两个相邻焊盘之间只隔 8~9 个像素 —— 写死的 r=11 到了
     小屏上几乎点不中，稍微偏一点就点到了隔壁。这里分两种情况：

     · 鼠标（细指针）：焊盘间距够，热区按最近邻的一半给，互不重叠。
     · 手指（粗指针）：热区按「至少 22 CSS 像素半径」反算回 SVG 单位，
       必然与邻居重叠 —— 所以点选时改走 nearest() 取最近的那颗，
       叠着也不会点错。 */
  Board.prototype.fitHits = function () {
    if (!this.padLayer) return;
    var scale = 1;
    try {
      var box = this.svg.getBoundingClientRect();
      if (box && box.width > 0) scale = box.width / 760;
    } catch (error) { /* 离屏或未布局时按 1 算 */ }
    if (!(scale > 0)) scale = 1;

    var coarse = false;
    try {
      coarse = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
    } catch (error) { coarse = false; }
    this.coarse = coarse;

    var gs = this.padLayer.querySelectorAll("[data-pad]");
    for (var j = 0; j < gs.length; j += 1) {
      var id = gs[j].getAttribute("data-pad");
      var p = pad(id);
      if (!p) continue;
      var near = 1e9;
      for (var k = 0; k < PADS.length; k += 1) {
        if (PADS[k].id === id) continue;
        var dx = PADS[k].x - p.x;
        var dy = PADS[k].y - p.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < near) near = d;
      }
      /* 细指针（鼠标）：热区按最近邻的一半给，互不重叠 ——
         鼠标本来就点得准，热区只是让「差一两个像素」也能中。 */
      var r = near * 0.46;
      if (coarse) {
        /* 手指：热区放到 26 CSS 像素半径那么大，撑开 52 像素的落点。
           这种尺寸必然和邻居叠着，所以点选由 nearest() 判最近的那颗 ——
           叠着也不点错，而「糊一大片」正是手指需要的。 */
        r = Math.min(Math.max(r, 26 / scale), 46);
      }
      if (!(r > 5)) r = 5;
      var hit = gs[j].querySelector(".ard-pad__hit");
      if (hit) hit.setAttribute("r", Math.round(r * 10) / 10);
      /* 看得见的那颗点也跟着放大一点 —— 手机上 3.4 单位画出来不到 2 个
         像素，光有热区没有「看得见的目标」，还是点不准。 */
      var dot = gs[j].querySelector(".ard-pad__dot");
      if (dot) {
        var dr = coarse ? Math.max(3.4, 4.5 / scale) : 3.4;
        dot.setAttribute("r", Math.round(dr * 10) / 10);
      }
    }
  };

  /* 把一个屏幕坐标换算成 SVG 里的坐标 */
  Board.prototype.toLocal = function (clientX, clientY) {
    var pt = { x: clientX, y: clientY };
    try {
      var ctm = this.svg.getScreenCTM();
      if (ctm && ctm.inverse) {
        var m = ctm.inverse();
        return { x: m.a * pt.x + m.c * pt.y + m.e, y: m.b * pt.x + m.d * pt.y + m.f };
      }
    } catch (error) { /* 忽略 */ }
    var box = this.svg.getBoundingClientRect();
    return { x: ((clientX - box.left) / (box.width || 1)) * 760, y: ((clientY - box.top) / (box.height || 1)) * 520 };
  };

  /* 找出离这个屏幕点最近的焊盘。手指点下去总会偏一点，
     直接按「最近的一颗」判定比按图层谁在上面盖着判定可靠得多。 */
  Board.prototype.nearest = function (clientX, clientY, maxCssPx) {
    var local = this.toLocal(clientX, clientY);
    var box = this.svg.getBoundingClientRect();
    var scale = box && box.width > 0 ? box.width / 760 : 1;
    if (!(scale > 0)) scale = 1;
    var limit = (maxCssPx || 26) / scale;
    var best = null;
    var bestD = 1e9;
    for (var j = 0; j < PADS.length; j += 1) {
      var p = PADS[j];
      var dx = p.x - local.x;
      var dy = p.y - local.y;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d <= limit && d < bestD) { bestD = d; best = p.id; }
    }
    return best;
  };

  /* 按键帽占的那一块：手指落在这里是要「按下按钮」，不是要接一根线。
     两个焊盘现在已经挪到框外，但粗指针下仍然可能挨着，所以再挡一道。 */
  Board.prototype.capRect = function () {
    var cap = this.svg.querySelector(".ard-btn-hit");
    if (!cap) return null;
    var rect = {
      x: parseFloat(cap.getAttribute("x")),
      y: parseFloat(cap.getAttribute("y")),
      w: parseFloat(cap.getAttribute("width")),
      h: parseFloat(cap.getAttribute("height"))
    };
    if (!(rect.w > 0) || !(rect.h > 0)) return null;
    return rect;
  };

  Board.prototype.inCap = function (local) {
    var r = this.capRect();
    if (!r) return false;
    return local.x >= r.x && local.x <= r.x + r.w && local.y >= r.y && local.y <= r.y + r.h;
  };

  /* 一层盖在整块板子上的透明接收层：只在手指设备上生效。
     手指按下来基本都会偏，先按「最近的那颗焊盘」判定，
     落点如果落在按键帽上，就转去按按钮，不去接线。 */
  Board.prototype.makeCatch = function () {
    if (this.catchEl || !this.svg) return;
    var NS = "http://www.w3.org/2000/svg";
    var self = this;
    var rect = this.svg.ownerDocument.createElementNS(NS, "rect");
    rect.setAttribute("class", "ard-pad-catch");
    rect.setAttribute("data-pad-catch", "");
    rect.setAttribute("x", "0");
    rect.setAttribute("y", "0");
    rect.setAttribute("width", "760");
    rect.setAttribute("height", "520");
    rect.setAttribute("fill", "transparent");
    this.svg.appendChild(rect);
    this.catchEl = rect;

    rect.addEventListener("click", function (event) {
      if (self.disabled) return;
      var local = self.toLocal(event.clientX, event.clientY);
      if (self.inCap(local)) {
        /* 落点在按键帽上：交给 arduino.js 去按下按钮。
           （直接在板上伪造 pointer 事件太脆，这里给一个回调更稳。） */
        if (typeof self.opt.onCapTap === "function") self.opt.onCapTap();
        return;
      }
      var id = self.nearest(event.clientX, event.clientY, 26);
      if (id) self.toggle(id);
    });
  };

  /* 点一下选起点，再点一下连起来。点同一个点就是取消 */
  Board.prototype.toggle = function (id) {
    if (!pad(id)) return;
    if (this.pending === id) {
      this.pending = null;
      this.paintPads();
      this.say("取消了。再点一个焊盘重新开始。");
      return;
    }
    if (this.pending === null) {
      this.pending = id;
      this.paintPads();
      var p = pad(id);
      this.say("从「" + p.label + "」出发 —— 再点一个，把线拉过去。");
      return;
    }
    /* 已经有一根同样的线就别重复连 */
    if (this.has(this.pending, id)) {
      this.say("这两个焊盘之间已经有一根线了。");
      this.pending = null;
      this.paintPads();
      return;
    }
    this.wires.push([this.pending, id]);
    var a = pad(this.pending);
    var b = pad(id);
    this.pending = null;
    this.paintPads();
    this.paintWires();
    this.say("接上了：" + a.label + " → " + b.label);
    this.emit();
  };

  Board.prototype.has = function (a, b) {
    for (var j = 0; j < this.wires.length; j += 1) {
      var w = this.wires[j];
      if ((w[0] === a && w[1] === b) || (w[0] === b && w[1] === a)) return true;
    }
    return false;
  };

  Board.prototype.say = function (text) {
    if (this.hintEl) this.hintEl.textContent = text;
  };

  Board.prototype.paintPads = function () {
    if (!this.padLayer) return;
    var gs = this.padLayer.querySelectorAll("[data-pad]");
    for (var j = 0; j < gs.length; j += 1) {
      var id = gs[j].getAttribute("data-pad");
      var cls = "ard-pad";
      if (this.pending === id) cls += " is-pending";
      gs[j].setAttribute("class", cls);
    }
  };

  /* 一根线画成二次曲线，弧度按两点距离给一个固定比例。
     太多线的时候怕糊在一起，所以每根线给一点随机偏移 —— 但用 id 做种子，
     同一根线每次重画弧度都一样，不会抖。 */
  Board.prototype.paintWires = function () {
    if (!this.wireLayer) return;
    var NS = "http://www.w3.org/2000/svg";
    var doc = this.svg.ownerDocument;
    while (this.wireLayer.firstChild) this.wireLayer.removeChild(this.wireLayer.firstChild);

    for (var j = 0; j < this.wires.length; j += 1) {
      var a = pad(this.wires[j][0]);
      var b = pad(this.wires[j][1]);
      if (!a || !b) continue;
      var dx = b.x - a.x;
      var dy = b.y - a.y;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      /* 法线方向挑一个由两端 id 决定的偏移，同一根线恒定 */
      var seed = (a.id.charCodeAt(a.id.length - 1) + b.id.charCodeAt(b.id.length - 1)) % 7;
      var bend = (len * 0.16) * (seed % 2 ? 1 : -1);
      var mx = (a.x + b.x) / 2 - (dy / len) * bend;
      var my = (a.y + b.y) / 2 + (dx / len) * bend;

      var path = doc.createElementNS(NS, "path");
      path.setAttribute("class", "ard-wire");
      path.setAttribute("d", "M" + a.x + " " + a.y + " Q" + mx.toFixed(1) + " " + my.toFixed(1) + " " + b.x + " " + b.y);
      path.setAttribute("data-wire", j);
      this.wireLayer.appendChild(path);
    }
  };

  /* 连通性：把每个焊盘看成一个节点，用并查集合并 */
  Board.prototype.groups = function () {
    var parent = Object.create(null);
    function find(x) {
      if (parent[x] === undefined) parent[x] = x;
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    }
    function union(x, y) {
      var rx = find(x);
      var ry = find(y);
      if (rx !== ry) parent[rx] = ry;
    }
    for (var j = 0; j < this.wires.length; j += 1) union(this.wires[j][0], this.wires[j][1]);
    return find;
  };

  /* 某个元件端子是不是接到了某类东西上。
     want = "pin:<key>" 找引脚；want = "gnd" 找地；
     返回 true 表示「有」 */
  Board.prototype.terminalTouches = function (part, term, want) {
    var find = this.groups();
    var start = find("T:" + part + ":" + term);
    for (var j = 0; j < PADS.length; j += 1) {
      var p = PADS[j];
      if (find(p.id) !== start) continue;
      if (want === "gnd" && p.gnd) return true;
      if (want === "vcc" && p.vcc) return true;
      if (want.indexOf("pin:") === 0 && p.kind === "pin" && p.key === want.slice(4)) return true;
    }
    return false;
  };

  /* 这个元件接到了哪个引脚。
     一根线接信号、一根线接地 —— 两边都到位才算接对，返回引脚号；
     否则返回 null。这跟真面包板上的规矩一样：
     只接一根线，灯不会亮，按钮也读不到。 */
  Board.prototype.pinOf = function (part) {
    var find = this.groups();
    var startA = find("T:" + part + ":a");
    var startB = find("T:" + part + ":b");
    var pinA = null;
    var pinB = null;
    var gndA = false;
    var gndB = false;
    for (var j = 0; j < PADS.length; j += 1) {
      var p = PADS[j];
      var inA = find(p.id) === startA;
      var inB = find(p.id) === startB;
      if (!inA && !inB) continue;
      if (p.kind === "pin" && !p.gnd && !p.vcc && !p.analog) {
        if (inA) pinA = p.key;
        if (inB) pinB = p.key;
      }
      if (p.gnd) {
        if (inA) gndA = true;
        if (inB) gndB = true;
      }
    }
    /* 也允许把地接到面包板的电源轨上，那也是地 */
    if (pinA !== null && gndB) return pinA;
    if (pinB !== null && gndA) return pinB;
    return null;
  };

  /* 一次算完四个元件，主程序拿这个决定「哪个灯该亮」 */
  Board.prototype.wiring = function () {
    var out = {};
    var parts = ["led9", "btn2", "buzzer8", "servo7"];
    for (var j = 0; j < parts.length; j += 1) out[parts[j]] = this.pinOf(parts[j]);
    return out;
  };

  Board.prototype.clear = function () {
    this.wires = [];
    this.pending = null;
    this.paintPads();
    this.paintWires();
    this.say("全拔了。每个元件现在都没接。");
    this.emit();
  };

  Board.prototype.set = function (list) {
    this.wires = [];
    for (var j = 0; j < list.length; j += 1) {
      if (pad(list[j][0]) && pad(list[j][1])) this.wires.push([list[j][0], list[j][1]]);
    }
    this.pending = null;
    this.paintPads();
    this.paintWires();
    this.say("照示例接好了，一共 " + this.wires.length + " 根线。");
    this.emit();
  };

  Board.prototype.emit = function () {
    if (typeof this.opt.onChange === "function") this.opt.onChange(this);
  };

  Board.__all = [];
  Board.__resizeBound = false;

  global.HNYZ_BOARD = {
    PADS: PADS,
    pad: pad,
    Board: Board
  };
})(window);
