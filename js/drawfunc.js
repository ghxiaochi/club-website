/* =========================================================
   HNYZ · 衡南一中编程社 — drawfunc.html（f(x) 绘图）
   ---------------------------------------------------------
   这一页跑的是 vveyin 那个为安卓手表写的函数绘图 App 的思路：
   输入一个式子，把曲线画出来，再裁成一块圆屏看看戴在手上什么样。

   表达式不用 eval：这里自带一份小的求值器（词法 → 递归下降 → AST），
   支持 + - * / ^ %、括号、隐式乘法（2x、3sin(x)、(x+1)(x-1)）、
   三角/对数/指数等常见函数，以及 pi、e 两个常数。

   三种模式：
     · 显函数    y = f(x)
     · 极坐标    r = f(θ)
     · 参数方程  x = f(t), y = g(t)

   所有颜色走 css/style.css 的变量，五套皮肤都不会跳出去。
   ========================================================= */

(function () {
  "use strict";

  var root = document.querySelector("[data-drawfunc]");
  if (!root) return;

  /* ---------------------------------------------------------
     1. 表达式求值
     --------------------------------------------------------- */

  /* 常量和函数表。key 全是小写，识别时统一转小写再查 */
  var CONSTS = { pi: Math.PI, e: Math.E, tau: Math.PI * 2 };

  var FUNCS = {
    sin: Math.sin, cos: Math.cos, tan: Math.tan,
    asin: Math.asin, acos: Math.acos, atan: Math.atan,
    sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh,
    ln: Math.log, log: Math.log10, log2: Math.log2,
    sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs,
    exp: Math.exp, floor: Math.floor, ceil: Math.ceil, round: Math.round,
    sign: Math.sign,
    atan2: Math.atan2, pow: Math.pow, min: Math.min, max: Math.max,
    hypot: Math.hypot, mod: function (a, b) { return a % b; },
    /* 反双曲和几个偶尔用得上的 */
    asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
    log1p: Math.log1p, expm1: Math.expm1,
    /* 让画图更有意思的两个：一个阶梯、一个方波 */
    step: function (a) { return a >= 0 ? 1 : 0; },
    saw: function (a) { return a - Math.floor(a); }
  };

  var FUNC_NAMES = Object.keys(FUNCS).sort(function (a, b) { return b.length - a.length; });

  function tokenizeExpr(src) {
    var out = [];
    var i = 0;
    var n = src.length;
    var prev = null; /* 上一个 token，用来判断是不是隐式乘法 */

    function push(type, value) {
      var tk = { t: type, v: value };
      out.push(tk);
      prev = tk;
    }

    /* 上一个 token 后面能不能紧跟一个因子（数字/常量/函数/左括号）→ 就是隐式乘法 */
    function afterValue() {
      if (!prev) return false;
      if (prev.t === "num" || prev.t === "const") return true;
      if (prev.t === "id") return true;
      if (prev.t === "rp") return true;       /* (x+1)(x-1) */
      return false;
    }

    while (i < n) {
      var c = src.charAt(i);

      if (c === " " || c === "\t" || c === "\n") { i += 1; continue; }

      /* 数字：支持 1.5、.5、1e-3 */
      if ((c >= "0" && c <= "9") || (c === "." && /[0-9]/.test(src.charAt(i + 1)))) {
        if (afterValue()) push("op", "*");
        var start = i;
        while (i < n && /[0-9.]/.test(src.charAt(i))) i += 1;
        if (src.charAt(i) === "e" || src.charAt(i) === "E") {
          var save = i;
          i += 1;
          if (src.charAt(i) === "+" || src.charAt(i) === "-") i += 1;
          if (/[0-9]/.test(src.charAt(i))) {
            while (i < n && /[0-9]/.test(src.charAt(i))) i += 1;
          } else {
            i = save;
          }
        }
        var numText = src.slice(start, i);
        var num = parseFloat(numText);
        if (!isFinite(num)) throw new Error("看不懂这个数：" + numText);
        push("num", num);
        continue;
      }

      /* 标识符：函数名 / 常数 / 变量 */
      if (/[A-Za-z_\u0391-\u03c9]/.test(c)) {
        if (afterValue()) push("op", "*");
        var s2 = i;
        while (i < n && /[A-Za-z0-9_\u0391-\u03c9]/.test(src.charAt(i))) i += 1;
        var word = src.slice(s2, i);
        var lower = word.toLowerCase();
        /* θ 和 π 直接按 Unicode 认，免得手机上打不出来 */
        if (word === "θ" || word === "Θ") lower = "theta";
        if (word === "π" || word === "Π") lower = "pi";
        if (lower === "x" || lower === "t" || lower === "theta") push("var", lower);
        else if (Object.prototype.hasOwnProperty.call(CONSTS, lower)) push("const", CONSTS[lower]);
        else if (FUNCS[lower]) push("id", lower);
        else throw new Error("不认识 " + word + "（变量只有 x / θ / t，函数见下面那张表）");
        continue;
      }

      /* 运算符 */
      if (c === "+" || c === "-") {
        /* 一元正负号：在开头、在左括号后、在运算符后 */
        var unary = !prev ||
          prev.t === "op" || prev.t === "lp" || prev.t === "comma";
        push("op", unary ? (c === "-" ? "u-" : "u+") : c);
        i += 1;
        continue;
      }
      if (c === "*" || c === "/" || c === "%" || c === "^") {
        /* ** 当成 ^ */
        if (c === "*" && src.charAt(i + 1) === "*") { push("op", "^"); i += 2; continue; }
        push("op", c);
        i += 1;
        continue;
      }
      if (c === "(") { push("lp", "("); i += 1; continue; }
      if (c === ")") { push("rp", ")"); i += 1; continue; }
      if (c === ",") { push("comma", ","); i += 1; continue; }

      throw new Error("这个符号用不了：" + c);
    }
    return out;
  }

  /* 递归下降。优先级：逗号 < 加减 < 乘除模 < 一元 < 幂 < 后缀(函数/括号) */
  function parseExpr(tokens) {
    var pos = 0;

    function peek() { return tokens[pos]; }
    function eat() { return tokens[pos++]; }

    function parseComma() {
      var node = parseAdd();
      while (peek() && peek().t === "comma") {
        eat();
        node = { t: "comma", a: node, b: parseAdd() };
      }
      return node;
    }

    function parseAdd() {
      var node = parseMul();
      while (peek() && peek().t === "op" && (peek().v === "+" || peek().v === "-")) {
        var op = eat().v;
        node = { t: "bin", op: op, a: node, b: parseMul() };
      }
      return node;
    }

    function parseMul() {
      var node = parseUnary();
      while (peek() && peek().t === "op" && (peek().v === "*" || peek().v === "/" || peek().v === "%")) {
        var op = eat().v;
        node = { t: "bin", op: op, a: node, b: parseUnary() };
      }
      return node;
    }

    function parseUnary() {
      if (peek() && peek().t === "op" && (peek().v === "u-" || peek().v === "u+")) {
        var op = eat().v;
        return { t: "un", op: op, a: parseUnary() };
      }
      return parsePow();
    }

    function parsePow() {
      /* 右结合：2^3^2 = 2^(3^2) */
      var base = parseAtom();
      if (peek() && peek().t === "op" && peek().v === "^") {
        eat();
        return { t: "bin", op: "^", a: base, b: parseUnary() };
      }
      return base;
    }

    function parseAtom() {
      var tk = peek();
      if (!tk) throw new Error("式子在末尾断了");

      if (tk.t === "num") { eat(); return { t: "num", v: tk.v }; }
      if (tk.t === "const") { eat(); return { t: "num", v: tk.v }; }
      if (tk.t === "var") { eat(); return { t: "var", v: tk.v }; }

      if (tk.t === "lp") {
        eat();
        var inner = parseComma();
        if (!peek() || peek().t !== "rp") throw new Error("括号没关上");
        eat();
        return inner;
      }

      if (tk.t === "id") {
        eat();
        var name = tk.v;
        if (!peek() || peek().t !== "lp") {
          throw new Error(name + " 后面要跟一对括号，比如 " + name + "(x)");
        }
        eat();
        var args = [];
        if (peek() && peek().t !== "rp") {
          args.push(parseAdd());
          while (peek() && peek().t === "comma") { eat(); args.push(parseAdd()); }
        }
        if (!peek() || peek().t !== "rp") throw new Error(name + "(...) 的括号没关上");
        eat();
        return { t: "call", name: name, args: args };
      }

      throw new Error("这里应该是个数字、变量或括号");
    }

    var ast = parseComma();
    if (pos < tokens.length) throw new Error("多出来一截没看懂");
    return ast;
  }

  function compile(src) {
    var text = String(src || "").trim();
    if (!text) throw new Error("式子还是空的");
    var ast = parseExpr(tokenizeExpr(text));
    /* 预编译成一个闭包，画图时每点调用一次，不重复走树 */
    return function (env) {
      return evalNode(ast, env);
    };
  }

  function evalNode(node, env) {
    switch (node.t) {
      case "num": return node.v;
      case "var": return env[node.v] || 0;
      case "un": {
        var v0 = evalNode(node.a, env);
        return node.op === "u-" ? -v0 : v0;
      }
      case "bin": {
        var a = evalNode(node.a, env);
        var b = evalNode(node.b, env);
        switch (node.op) {
          case "+": return a + b;
          case "-": return a - b;
          case "*": return a * b;
          case "/": return a / b;
          case "%": return a % b;
          case "^": return Math.pow(a, b);
          default: return NaN;
        }
      }
      case "comma": return evalNode(node.b, env);
      case "call": {
        var fn = FUNCS[node.name];
        if (!fn) return NaN;
        var args = [];
        for (var i = 0; i < node.args.length; i += 1) args.push(evalNode(node.args[i], env));
        return fn.apply(null, args);
      }
      default: return NaN;
    }
  }

  /* ---------------------------------------------------------
     2. 界面上要用的元素
     --------------------------------------------------------- */
  var canvas = root.querySelector("[data-df-canvas]");
  var watch = root.querySelector("[data-df-watch]");
  var formEl = root.querySelector("[data-df-form]");
  var modeEls = root.querySelectorAll("[data-df-mode]");
  var inputA = root.querySelector("[data-df-input-a]");
  var inputB = root.querySelector("[data-df-input-b]");
  var labelA = root.querySelector("[data-df-label-a]");
  var labelB = root.querySelector("[data-df-label-b]");
  var rowB = root.querySelector("[data-df-row-b]");
  var errEl = root.querySelector("[data-df-error]");
  var presetsEl = root.querySelector("[data-df-presets]");
  var rangeEls = root.querySelectorAll("[data-df-range]");
  var zoomEl = root.querySelector("[data-df-zoom]");
  var resetBtn = root.querySelector("[data-df-reset]");
  var statsEl = root.querySelector("[data-df-stats]");

  if (!canvas || !canvas.getContext) return;
  var ctx = canvas.getContext("2d");
  if (!ctx) return;
  var wctx = null;
  if (watch && watch.getContext) wctx = watch.getContext("2d");

  /* ---------------------------------------------------------
     3. 状态
     --------------------------------------------------------- */
  var state = {
    mode: "fn",
    view: { x0: -10, x1: 10, y0: -6, y1: 6 },   /* 视野 */
    zoom: 1,
    fnA: null,
    fnB: null,
    points: [],        /* 上一次画出来的采样点，圆屏直接复用 */
    presetKey: "wave"
  };

  var PRESETS = {
    wave: { mode: "fn", a: "sin(x)", b: "", zoom: 1, label: "sin(x)" },
    parabola: { mode: "fn", a: "x^2/6 - 4", b: "", zoom: 1, label: "x²/6 − 4" },
    rose: { mode: "polar", a: "6cos(3θ)", b: "", zoom: 1, label: "r = 6cos(3θ)" },
    spiral: { mode: "polar", a: "θ/3", b: "", zoom: 1, label: "r = θ/3" },
    lissajous: { mode: "param", a: "7sin(3t)", b: "7sin(4t)", zoom: 1, label: "利萨茹 3:4" },
    heart: { mode: "param", a: "8sin(t)^3", b: "6cos(t)-3cos(2t)-2cos(3t)-cos(4t)", zoom: 1, label: "心形线" },
    bounded: { mode: "fn", a: "sin(x)*cos(x/2)*3", b: "", zoom: 1, label: "sin(x)·cos(x/2)·3" },
    teeth: { mode: "fn", a: "saw(x/2)*4-2", b: "", zoom: 1, label: "锯齿" }
  };

  var MODE_META = {
    fn: { a: "y = f(x)", la: "y =", lb: "", hint: "x 的范围" },
    polar: { a: "r = f(θ)", la: "r =", lb: "", hint: "θ 的范围（弧度）" },
    param: { a: "x = f(t)", la: "x =", lb: "y =", hint: "t 的范围" }
  };

  /* ---------------------------------------------------------
     4. 画图
     --------------------------------------------------------- */
  var DPR = Math.min(window.devicePixelRatio || 1, 2);
  var palette = null;

  function readPalette() {
    /* 从页面根上取色，五套皮肤各有一组变量 */
    var cs = getComputedStyle(document.documentElement);
    function pick(name, fallback) {
      var v = cs.getPropertyValue(name);
      return v && v.trim() ? v.trim() : fallback;
    }
    palette = {
      line: pick("--blue", "#2563eb"),
      line2: pick("--violet", "#6d28d9"),
      axis: pick("--border-strong", "#b9cde8"),
      grid: pick("--border", "#d7e3f4"),
      ink: pick("--text", "#0f2744"),
      dim: pick("--dim", "#58718f"),
      bg: pick("--panel", "#fcfdff"),
      glow: pick("--green", "#0369a1")
    };
    /* term 皮肤的 --blue 是终端蓝，深色下太亮，换成主题自带的强调色 */
    var style = document.documentElement.dataset.style;
    if (style === "term" || style === "hacker") {
      palette.line = pick("--t-accent", palette.line) || palette.line;
    }
  }

  function resize() {
    var rect = canvas.getBoundingClientRect();
    var w = Math.max(220, Math.round(rect.width || 320));
    var h = Math.max(160, Math.round(rect.height || 240));
    canvas.width = Math.round(w * DPR);
    canvas.height = Math.round(h * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    canvas.__w = w;
    canvas.__h = h;

    if (watch) {
      var wr = watch.getBoundingClientRect();
      var ws = Math.max(120, Math.round(wr.width || 180));
      watch.width = Math.round(ws * DPR);
      watch.height = Math.round(ws * DPR);
      if (wctx) wctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      watch.__s = ws;
    }
  }

  function toScreen(x, y, w, h) {
    var v = state.view;
    return {
      x: ((x - v.x0) / (v.x1 - v.x0)) * w,
      y: h - ((y - v.y0) / (v.y1 - v.y0)) * h
    };
  }

  /* 取一个整齐的网格步长：1 / 2 / 5 × 10^n */
  function niceStep(span, target) {
    var raw = span / (target || 8);
    var mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var norm = raw / mag;
    var step = norm < 1.5 ? 1 : norm < 3.5 ? 2 : norm < 7.5 ? 5 : 10;
    return step * mag;
  }

  function drawGrid(w, h) {
    var v = state.view;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, w, h);

    var stepX = niceStep(v.x1 - v.x0, 8);
    var stepY = niceStep(v.y1 - v.y0, 6);

    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.grid;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    var gx = Math.ceil(v.x0 / stepX) * stepX;
    for (; gx <= v.x1; gx += stepX) {
      var p1 = toScreen(gx, v.y0, w, h);
      ctx.moveTo(Math.round(p1.x) + 0.5, 0);
      ctx.lineTo(Math.round(p1.x) + 0.5, h);
    }
    var gy = Math.ceil(v.y0 / stepY) * stepY;
    for (; gy <= v.y1; gy += stepY) {
      var p2 = toScreen(v.x0, gy, w, h);
      ctx.moveTo(0, Math.round(p2.y) + 0.5);
      ctx.lineTo(w, Math.round(p2.y) + 0.5);
    }
    ctx.stroke();

    /* 坐标轴 */
    ctx.globalAlpha = 1;
    ctx.strokeStyle = palette.axis;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    var ox = toScreen(0, 0, w, h);
    if (ox.x >= 0 && ox.x <= w) { ctx.moveTo(ox.x, 0); ctx.lineTo(ox.x, h); }
    if (ox.y >= 0 && ox.y <= h) { ctx.moveTo(0, ox.y); ctx.lineTo(w, ox.y); }
    ctx.stroke();

    /* 刻度数字：只在轴上还有空的时候标 */
    ctx.fillStyle = palette.dim;
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.globalAlpha = 0.9;
    if (ox.y >= 12 && ox.y <= h - 4) {
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (var tx = Math.ceil(v.x0 / stepX) * stepX; tx <= v.x1; tx += stepX) {
        if (Math.abs(tx) < stepX / 2) continue;
        var px = toScreen(tx, 0, w, h);
        ctx.fillText(fmtNum(tx), px.x, Math.min(h - 12, ox.y + 4));
      }
    }
    if (ox.x >= 28 && ox.x <= w - 8) {
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (var ty = Math.ceil(v.y0 / stepY) * stepY; ty <= v.y1; ty += stepY) {
        if (Math.abs(ty) < stepY / 2) continue;
        var py = toScreen(0, ty, w, h);
        ctx.fillText(fmtNum(ty), Math.min(w - 4, ox.x - 6), py.y);
      }
    }
    ctx.globalAlpha = 1;
  }

  function fmtNum(v) {
    if (!isFinite(v)) return "";
    var r = Math.round(v * 1000) / 1000;
    if (Math.abs(r) >= 1000) return String(Math.round(r));
    return String(r);
  }

  /* 采样：显函数按 x 扫，极坐标按 θ 扫，参数方程按 t 扫。
     遇到 NaN / Infinity / 跳变就断线（不画那条竖线）。 */
  var SAMPLES = 1400;

  function sampleCurve() {
    var pts = [];
    var v = state.view;
    var spanY = v.y1 - v.y0;
    var i;
    var env = { x: 0, theta: 0, t: 0 };

    try {
      if (state.mode === "fn") {
        if (!state.fnA) return pts;
        var ax = v.x0;
        var bx = v.x1;
        for (i = 0; i <= SAMPLES; i += 1) {
          var x = ax + ((bx - ax) * i) / SAMPLES;
          env.x = x;
          var y = state.fnA(env);
          pts.push({ x: x, y: y, pen: isFinite(y) ? 1 : 0 });
        }
        return pts;
      }

      if (state.mode === "polar") {
        if (!state.fnA) return pts;
        var t0 = -Math.PI * 2;
        var t1 = Math.PI * 2;
        for (i = 0; i <= SAMPLES; i += 1) {
          var th = t0 + ((t1 - t0) * i) / SAMPLES;
          env.theta = th;
          var r = state.fnA(env);
          var px = r * Math.cos(th);
          var py = r * Math.sin(th);
          pts.push({ x: px, y: py, pen: isFinite(px) && isFinite(py) ? 1 : 0 });
        }
        return pts;
      }

      /* 参数方程 */
      if (!state.fnA || !state.fnB) return pts;
      var s0 = -Math.PI * 2;
      var s1 = Math.PI * 2;
      var lastX = NaN;
      var lastY = NaN;
      for (i = 0; i <= SAMPLES; i += 1) {
        var tt = s0 + ((s1 - s0) * i) / SAMPLES;
        env.t = tt;
        var cx = state.fnA(env);
        var cy = state.fnB(env);
        var ok = isFinite(cx) && isFinite(cy);
        /* 参数方程可能画得很大，跳变就断线，免得连出一条乱七八糟的长线 */
        if (ok && i > 0 && (Math.abs(cx - lastX) > (v.x1 - v.x0) || Math.abs(cy - lastY) > spanY)) {
          ok = false;
        }
        pts.push({ x: cx, y: cy, pen: ok ? 1 : 0 });
        if (ok) { lastX = cx; lastY = cy; }
      }
      return pts;
    } catch (err) {
      return pts;
    }
  }

  function drawCurve(w, h, points) {
    if (!points.length) return;
    var v = state.view;
    var spanY = v.y1 - v.y0;

    function stroke(color, alpha, width) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      ctx.beginPath();
      var pen = false;
      var lastY = NaN;
      for (var i = 0; i < points.length; i += 1) {
        var p = points[i];
        if (!p.pen) { pen = false; continue; }
        var s = toScreen(p.x, p.y, w, h);
        /* 超出视野太多的地方不画，省得画布外堆一堆路径 */
        if (s.y < -h * 2 || s.y > h * 3) { pen = false; continue; }
        /* 相邻两点跳得比整个视野还高：渐近线，断开 */
        if (isFinite(lastY) && Math.abs(p.y - lastY) > spanY * 1.6) { pen = false; }
        if (!pen) { ctx.moveTo(s.x, s.y); pen = true; }
        else ctx.lineTo(s.x, s.y);
        lastY = p.y;
      }
      ctx.stroke();
      ctx.restore();
    }

    stroke(palette.glow, 0.16, 6);
    stroke(palette.line, 1, 2.1);
  }

  /* ---------------------------------------------------------
     5. 圆屏预览：把手表那块屏抠出来
     --------------------------------------------------------- */
  function drawWatch(points) {
    if (!wctx || !watch) return;
    var s = watch.__s || 180;
    var r = s / 2;
    var v = state.view;

    wctx.clearRect(0, 0, s, s);

    /* 圆屏底色 */
    wctx.save();
    wctx.beginPath();
    wctx.arc(r, r, r - 1, 0, Math.PI * 2);
    wctx.closePath();
    wctx.fillStyle = palette.bg;
    wctx.fill();
    wctx.clip();

    /* 网格：按同样的视野等比缩进圆里 */
    function w2s(x, y) {
      return {
        x: ((x - v.x0) / (v.x1 - v.x0)) * s,
        y: s - ((y - v.y0) / (v.y1 - v.y0)) * s
      };
    }

    wctx.strokeStyle = palette.grid;
    wctx.globalAlpha = 0.6;
    wctx.lineWidth = 1;
    var step = niceStep(v.x1 - v.x0, 5);
    wctx.beginPath();
    for (var gx = Math.ceil(v.x0 / step) * step; gx <= v.x1; gx += step) {
      var a = w2s(gx, v.y0);
      wctx.moveTo(a.x, 0);
      wctx.lineTo(a.x, s);
    }
    var stepY = niceStep(v.y1 - v.y0, 5);
    for (var gy = Math.ceil(v.y0 / stepY) * stepY; gy <= v.y1; gy += stepY) {
      var b = w2s(v.x0, gy);
      wctx.moveTo(0, b.y);
      wctx.lineTo(s, b.y);
    }
    wctx.stroke();

    /* 轴 */
    wctx.globalAlpha = 1;
    wctx.strokeStyle = palette.axis;
    wctx.lineWidth = 1.2;
    var o = w2s(0, 0);
    wctx.beginPath();
    wctx.moveTo(o.x, 0); wctx.lineTo(o.x, s);
    wctx.moveTo(0, o.y); wctx.lineTo(s, o.y);
    wctx.stroke();

    /* 曲线 */
    if (points && points.length) {
      wctx.strokeStyle = palette.line;
      wctx.lineWidth = 2;
      wctx.lineJoin = "round";
      wctx.lineCap = "round";
      wctx.beginPath();
      var pen = false;
      var lastY = NaN;
      var spanY = v.y1 - v.y0;
      for (var i = 0; i < points.length; i += 1) {
        var p = points[i];
        if (!p.pen) { pen = false; continue; }
        if (isFinite(lastY) && Math.abs(p.y - lastY) > spanY * 1.6) pen = false;
        var q = w2s(p.x, p.y);
        if (!pen) { wctx.moveTo(q.x, q.y); pen = true; }
        else wctx.lineTo(q.x, q.y);
        lastY = p.y;
      }
      wctx.stroke();
    }
    wctx.restore();

    /* 表圈 */
    wctx.beginPath();
    wctx.arc(r, r, r - 1, 0, Math.PI * 2);
    wctx.strokeStyle = palette.axis;
    wctx.lineWidth = 2;
    wctx.stroke();
  }

  /* ---------------------------------------------------------
     6. 渲染一次
     --------------------------------------------------------- */
  var raf = 0;

  function render() {
    if (raf) return;
    raf = window.requestAnimationFrame(function () {
      raf = 0;
      var w = canvas.__w;
      var h = canvas.__h;
      if (!w || !h) { resize(); w = canvas.__w; h = canvas.__h; }
      drawGrid(w, h);
      state.points = sampleCurve();
      drawCurve(w, h, state.points);
      drawWatch(state.points);
      if (statsEl) {
        var n = 0;
        for (var i = 0; i < state.points.length; i += 1) if (state.points[i].pen) n += 1;
        statsEl.textContent = n + " 个采样点 · 视野 " +
          fmtNum(state.view.x1 - state.view.x0) + " × " + fmtNum(state.view.y1 - state.view.y0);
      }
    });
  }

  /* ---------------------------------------------------------
     7. 读输入
     --------------------------------------------------------- */
  function showError(msg) {
    if (!errEl) return;
    if (!msg) {
      errEl.textContent = "";
      errEl.hidden = true;
      return;
    }
    errEl.textContent = msg;
    errEl.hidden = false;
  }

  function applyInputs() {
    showError("");
    try {
      state.fnA = inputA && inputA.value.trim() ? compile(inputA.value) : null;
      state.fnB = state.mode === "param" && inputB && inputB.value.trim()
        ? compile(inputB.value)
        : null;
      if (!state.fnA) throw new Error("左边那个式子还是空的");
      if (state.mode === "param" && !state.fnB) throw new Error("参数方程要两个式子");
    } catch (err) {
      showError(err.message);
      state.fnA = null;
      state.fnB = null;
    }
    render();
  }

  function setMode(mode) {
    state.mode = mode;
    for (var i = 0; i < modeEls.length; i += 1) {
      var on = modeEls[i].getAttribute("data-df-mode") === mode;
      modeEls[i].setAttribute("aria-selected", on ? "true" : "false");
      modeEls[i].tabIndex = on ? 0 : -1;
    }
    if (rowB) rowB.hidden = mode !== "param";
    var meta = MODE_META[mode] || MODE_META.fn;
    if (labelA) labelA.textContent = meta.la;
    if (labelB) labelB.textContent = meta.lb;
    if (rangeEls[0]) rangeEls[0].parentNode.setAttribute("data-hint", meta.hint);
    /* 换模式时视野回到一个合适的默认值 */
    if (mode === "polar") state.view = { x0: -10, x1: 10, y0: -10, y1: 10 };
    else if (mode === "param") state.view = { x0: -9, x1: 9, y0: -9, y1: 9 };
    else state.view = { x0: -10, x1: 10, y0: -6, y1: 6 };
    applyInputs();
  }

  function applyPreset(key) {
    var p = PRESETS[key];
    if (!p) return;
    state.presetKey = key;
    if (inputA) inputA.value = p.a;
    if (inputB) inputB.value = p.b || "";
    if (modeEls.length) setMode(p.mode);
    else applyInputs();
    if (presetsEl) {
      var btns = presetsEl.querySelectorAll("[data-df-preset]");
      for (var i = 0; i < btns.length; i += 1) {
        btns[i].setAttribute("aria-pressed",
          btns[i].getAttribute("data-df-preset") === key ? "true" : "false");
      }
    }
  }

  /* 缩放与复位 */
  function setZoom(z) {
    var next = Math.min(8, Math.max(0.25, z));
    var cx = (state.view.x0 + state.view.x1) / 2;
    var cy = (state.view.y0 + state.view.y1) / 2;
    var hw = ((state.view.x1 - state.view.x0) / 2) * (next / state.zoom);
    var hh = ((state.view.y1 - state.view.y0) / 2) * (next / state.zoom);
    state.zoom = next;
    state.view = { x0: cx - hw, x1: cx + hw, y0: cy - hh, y1: cy + hh };
    if (zoomEl) zoomEl.textContent = "×" + (Math.round(state.zoom * 100) / 100);
    render();
  }

  /* ---------------------------------------------------------
     8. 交互
     --------------------------------------------------------- */
  for (var m = 0; m < modeEls.length; m += 1) {
    modeEls[m].addEventListener("click", function (event) {
      setMode(event.currentTarget.getAttribute("data-df-mode"));
    });
  }

  if (formEl) {
    formEl.addEventListener("submit", function (event) {
      event.preventDefault();
      applyInputs();
    });
  }

  if (presetsEl) {
    presetsEl.addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-df-preset]") : null;
      if (!btn) return;
      applyPreset(btn.getAttribute("data-df-preset"));
    });
  }

  for (var z = 0; z < rangeEls.length; z += 1) {
    rangeEls[z].addEventListener("click", function (event) {
      var dir = event.currentTarget.getAttribute("data-df-range");
      setZoom(state.zoom * (dir === "in" ? 1.35 : 1 / 1.35));
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      state.zoom = 1;
      if (zoomEl) zoomEl.textContent = "×1";
      setMode(state.mode);
    });
  }

  /* 拖动平移 */
  var drag = null;
  canvas.addEventListener("pointerdown", function (event) {
    if (event.button !== undefined && event.button !== 0 && event.pointerType === "mouse") return;
    drag = {
      x: event.clientX,
      y: event.clientY,
      view: { x0: state.view.x0, x1: state.view.x1, y0: state.view.y0, y1: state.view.y1 },
      w: canvas.__w,
      h: canvas.__h
    };
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(event.pointerId); } catch (e) { /* 老内核 */ }
    }
  });

  canvas.addEventListener("pointermove", function (event) {
    if (!drag) return;
    var dx = event.clientX - drag.x;
    var dy = event.clientY - drag.y;
    var spanX = drag.view.x1 - drag.view.x0;
    var spanY = drag.view.y1 - drag.view.y0;
    var shiftX = (dx / drag.w) * spanX;
    var shiftY = (dy / drag.h) * spanY;
    state.view = {
      x0: drag.view.x0 - shiftX,
      x1: drag.view.x1 - shiftX,
      y0: drag.view.y0 + shiftY,
      y1: drag.view.y1 + shiftY
    };
    render();
  });

  function endDrag(event) {
    if (!drag) return;
    drag = null;
    if (canvas.releasePointerCapture && event && event.pointerId !== undefined) {
      try { canvas.releasePointerCapture(event.pointerId); } catch (e) { /* 老内核 */ }
    }
  }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("pointerleave", endDrag);

  /* 滚轮缩放：以指针位置为中心 */
  canvas.addEventListener("wheel", function (event) {
    event.preventDefault();
    var rect = canvas.getBoundingClientRect();
    var fx = (event.clientX - rect.left) / rect.width;
    var fy = 1 - (event.clientY - rect.top) / rect.height;
    var v = state.view;
    var cx = v.x0 + (v.x1 - v.x0) * fx;
    var cy = v.y0 + (v.y1 - v.y0) * fy;
    var k = event.deltaY > 0 ? 1.12 : 1 / 1.12;
    state.view = {
      x0: cx + (v.x0 - cx) * k,
      x1: cx + (v.x1 - cx) * k,
      y0: cy + (v.y0 - cy) * k,
      y1: cy + (v.y1 - cy) * k
    };
    render();
  }, { passive: false });

  /* 双指缩放：触屏上比滚轮顺手 */
  var pinch = null;
  canvas.addEventListener("touchstart", function (event) {
    if (event.touches.length !== 2) { pinch = null; return; }
    var a = event.touches[0];
    var b = event.touches[1];
    pinch = {
      dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1,
      view: { x0: state.view.x0, x1: state.view.x1, y0: state.view.y0, y1: state.view.y1 }
    };
    drag = null;
  }, { passive: true });

  canvas.addEventListener("touchmove", function (event) {
    if (!pinch || event.touches.length !== 2) return;
    event.preventDefault();
    var a = event.touches[0];
    var b = event.touches[1];
    var dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1;
    var k = pinch.dist / dist;
    var v = pinch.view;
    var cx = (v.x0 + v.x1) / 2;
    var cy = (v.y0 + v.y1) / 2;
    state.view = {
      x0: cx + (v.x0 - cx) * k,
      x1: cx + (v.x1 - cx) * k,
      y0: cy + (v.y0 - cy) * k,
      y1: cy + (v.y1 - cy) * k
    };
    render();
  }, { passive: false });

  canvas.addEventListener("touchend", function () { pinch = null; }, { passive: true });

  /* ---------------------------------------------------------
     9. 启动
     --------------------------------------------------------- */
  var resizeTimer = 0;
  window.addEventListener("resize", function () {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () { resize(); render(); }, 120);
  });

  document.addEventListener("hnyz:theme", function () {
    readPalette();
    render();
  });

  readPalette();
  resize();
  applyPreset("wave");
  if (zoomEl) zoomEl.textContent = "×1";
})();
