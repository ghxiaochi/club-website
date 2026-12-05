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
    { id: "T:btn2:a", kind: "term", part: "btn2", term: "a", label: "按钮 1", x: 628, y: 186 },
    { id: "T:btn2:b", kind: "term", part: "btn2", term: "b", label: "按钮 2", x: 652, y: 208 },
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

    /* 点焊盘：委托到层上，省得给 36 个点各挂一个监听 */
    this.padLayer.addEventListener("click", function (event) {
      var g = event.target.closest ? event.target.closest("[data-pad]") : null;
      if (!g || self.disabled) return;
      self.toggle(g.getAttribute("data-pad"));
    });
    this.padLayer.addEventListener("keydown", function (event) {
      if (event.key !== "Enter" && event.key !== " ") return;
      var g = event.target.closest ? event.target.closest("[data-pad]") : null;
      if (!g) return;
      event.preventDefault();
      self.toggle(g.getAttribute("data-pad"));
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

  global.HNYZ_BOARD = {
    PADS: PADS,
    pad: pad,
    Board: Board
  };
})(window);
