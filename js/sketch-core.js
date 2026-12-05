/* =========================================================
   HNYZ · 衡南一中编程社 — Arduino 代码解释器（核心）
   ---------------------------------------------------------
   只用浏览器，不打包、不引依赖。给站里几处「跑一段真代码」的地方
   共用：arduino.html 的八个示例、zaco.html 的猜数字小游戏。

   它是一个很小的 C 子集：
     · 变量：int / long / float / byte / bool / char 声明与赋值
     · 运算：+ - * / %、比较、&& || !
     · 语句：if / else、for、while、break、continue、{}
     · 函数：setup() / loop() 以及自己写的函数
     · 内置：pinMode digitalWrite digitalRead analogWrite analogRead
             delay delayMicroseconds millis tone noTone servoWrite
             random randomSeed constrain map abs max min
             Serial.begin/print/println/available/read/parseInt
   不支持（写了会提示，不会崩）：数组、指针、结构体、类、递归。

   用法：
     var ast = tokenize(src);            // -> tokens
     ast = parse(ast);                   // -> 语法树（语法错会抛 err.syntax）
     var it = new Interpreter({ input: ... });
     var out = it.run(ast);              // { events, serial, duration }

   虚拟时间：delay() 推进 this.time，事件按时间记进 events，
   播放器照着表放动画。攒够 MAX_TIME 或步数用完就停。

   input 用来喂 Serial 的输入（猜数字那种要读键盘的）；
   给了 input 时，取不到数据的那一次 read 会返回 -1，程序自己会再等。
   ========================================================= */

(function (global) {
  "use strict";

  /* 虚拟时间的上限：攒够这么多毫秒就停，够循环放好几遍了 */
  var MAX_TIME = 12000;
  var MAX_STEPS = 80000;
  var MAX_EVENTS = 6000;

  /* ---------------------------------------------------------
     1. 词法
     --------------------------------------------------------- */
  var TYPE_WORDS = [
    "int", "long", "float", "double", "byte", "char", "bool", "boolean",
    "unsigned", "void", "const", "static", "String"
  ];

  function tokenize(src) {
    var out = [];
    var i = 0;
    var n = src.length;
    while (i < n) {
      var c = src.charAt(i);
      /* 注释 */
      if (c === "/" && src.charAt(i + 1) === "/") {
        while (i < n && src.charAt(i) !== "\n") i += 1;
        continue;
      }
      if (c === "/" && src.charAt(i + 1) === "*") {
        i += 2;
        while (i < n && !(src.charAt(i) === "*" && src.charAt(i + 1) === "/")) i += 1;
        i += 2;
        continue;
      }
      /* 预处理器（#include 之类）整行丢掉 */
      if (c === "#") {
        while (i < n && src.charAt(i) !== "\n") i += 1;
        continue;
      }
      if (c === " " || c === "\t" || c === "\n" || c === "\r") {
        i += 1;
        continue;
      }
      /* 标识符 */
      if (/[A-Za-z_$]/.test(c)) {
        var s = i;
        while (i < n && /[A-Za-z0-9_$]/.test(src.charAt(i))) i += 1;
        out.push({ k: "id", v: src.slice(s, i) });
        continue;
      }
      /* 数字 */
      if (/[0-9]/.test(c)) {
        var s2 = i;
        while (i < n && /[0-9.]/.test(src.charAt(i))) i += 1;
        out.push({ k: "num", v: parseFloat(src.slice(s2, i)) });
        continue;
      }
      /* 字符串 */
      if (c === '"' || c === "'") {
        var q = c;
        i += 1;
        var str = "";
        while (i < n && src.charAt(i) !== q) {
          if (src.charAt(i) === "\\") {
            i += 1;
            var esc = src.charAt(i);
            str += esc === "n" ? "\n" : esc === "t" ? "\t" : esc;
          } else {
            str += src.charAt(i);
          }
          i += 1;
        }
        i += 1;
        out.push({ k: "str", v: str });
        continue;
      }
      /* 运算符 */
      var three = src.substr(i, 3);
      if (three === "<<=" || three === ">>=") {
        out.push({ k: "op", v: three });
        i += 3;
        continue;
      }
      var two = src.substr(i, 2);
      if ("== != <= >= && || ++ -- += -= *= /= %= << >>".split(" ").indexOf(two) >= 0) {
        out.push({ k: "op", v: two });
        i += 2;
        continue;
      }
      /* 单字符运算符也标成 op：下面 assignExpr / unary 只认 op，
         要是把 "=" 当 punc，`int led = 13;` 就会报「看不懂这个符号」 */
      if ("=+-*/%<>!~&|".indexOf(c) >= 0) {
        out.push({ k: "op", v: c });
        i += 1;
        continue;
      }
      out.push({ k: "punc", v: c });
      i += 1;
    }
    return out;
  }

  /* ---------------------------------------------------------
     2. 语法
     --------------------------------------------------------- */
  function parse(tokens) {
    var p = 0;

    function peek(off) {
      return tokens[p + (off || 0)];
    }
    function atPunc(v) {
      var x = peek();
      return !!x && x.k === "punc" && x.v === v;
    }
    function atOp(v) {
      var x = peek();
      return !!x && x.k === "op" && x.v === v;
    }
    function eat() {
      return tokens[p++];
    }
    function expect(v) {
      var x = eat();
      if (!x || x.v !== v) throw synErr("这里应该是 " + v + "，实际读到 " + (x ? x.v : "结尾"));
      return x;
    }
    function synErr(msg) {
      var err = new Error(msg);
      err.syntax = true;
      return err;
    }

    /* --- 表达式 --- */
    function assignExpr() {
      var left = ternaryExpr();
      var x = peek();
      if (x && x.k === "op" && "= += -= *= /= %= <<= >>=".split(" ").indexOf(x.v) >= 0) {
        eat();
        return { t: "assign", op: x.v, target: left, value: assignExpr() };
      }
      return left;
    }

    function ternaryExpr() {
      var cond = orExpr();
      if (atPunc("?")) {
        eat();
        var a = assignExpr();
        expect(":");
        var b = assignExpr();
        return { t: "ternary", cond: cond, a: a, b: b };
      }
      return cond;
    }

    function binary(next, ops) {
      return function () {
        var left = next();
        for (;;) {
          var x = peek();
          if (x && (x.k === "op" || x.k === "punc") && ops.indexOf(x.v) >= 0) {
            eat();
            left = { t: "binary", op: x.v, a: left, b: next() };
            continue;
          }
          return left;
        }
      };
    }

    function unary() {
      var x = peek();
      if (x && x.k === "op" && "! - + ++ --".split(" ").indexOf(x.v) >= 0) {
        eat();
        return { t: "unary", op: x.v, a: unary() };
      }
      return postfix();
    }

    function postfix() {
      var node = primary();
      for (;;) {
        if (atOp("++") || atOp("--")) {
          node = { t: "update", op: eat().v, a: node };
          continue;
        }
        if (atPunc("(")) {
          eat();
          var args = [];
          if (!atPunc(")")) {
            for (;;) {
              args.push(assignExpr());
              if (atPunc(",")) {
                eat();
                continue;
              }
              break;
            }
          }
          expect(")");
          node = { t: "call", callee: node, args: args };
          continue;
        }
        if (atPunc(".")) {
          eat();
          node = { t: "member", object: node, name: eat().v };
          continue;
        }
        return node;
      }
    }

    function primary() {
      var x = eat();
      if (!x) throw synErr("代码没写完");
      if (x.k === "num") return { t: "num", v: x.v };
      if (x.k === "str") return { t: "str", v: x.v };
      if (x.k === "id") {
        if (x.v === "true") return { t: "num", v: 1 };
        if (x.v === "false") return { t: "num", v: 0 };
        if (x.v === "HIGH") return { t: "num", v: 1 };
        if (x.v === "LOW") return { t: "num", v: 0 };
        /* pinMode 的第二个参数在真板子上是 0/1/2 三个宏。
           这里保留字符串本身 —— digitalRead 要靠它分辨「上拉输入」，
           落成数字以后就再也分不出来了。 */
        if (x.v === "INPUT") return { t: "str", v: "INPUT" };
        if (x.v === "OUTPUT") return { t: "str", v: "OUTPUT" };
        if (x.v === "INPUT_PULLUP") return { t: "str", v: "INPUT_PULLUP" };
        if (x.v === "INPUT_PULLDOWN") return { t: "str", v: "INPUT_PULLDOWN" };
        return { t: "id", name: x.v };
      }
      if (x.k === "punc" && x.v === "(") {
        var e = assignExpr();
        expect(")");
        return e;
      }
      if (x.k === "punc" && x.v === "-") return { t: "unary", op: "-", a: unary() };
      throw synErr("看不懂这个符号：" + x.v);
    }

    var mulExpr = binary(unary, ["*", "/", "%"]);
    var addExpr = binary(mulExpr, ["+", "-"]);
    var relExpr = binary(addExpr, ["<", ">", "<=", ">="]);
    var eqExpr = binary(relExpr, ["==", "!="]);
    var andExpr = binary(eqExpr, ["&&"]);
    var orExpr = binary(andExpr, ["||"]);

    /* --- 语句 --- */
    function block() {
      expect("{");
      var body = [];
      while (!atPunc("}")) {
        if (p >= tokens.length) throw synErr("少了一个 }");
        body.push(statement());
      }
      expect("}");
      return { t: "block", body: body };
    }

    function isTypeWord(x) {
      return !!x && x.k === "id" && TYPE_WORDS.indexOf(x.v) >= 0;
    }

    function declaration() {
      while (isTypeWord(peek()) || (peek() && peek().v === "unsigned")) eat();
      var names = [];
      for (;;) {
        var nameTok = eat();
        if (!nameTok || nameTok.k !== "id") throw synErr("变量名不对");
        var init = null;
        if (atOp("=")) {
          eat();
          init = assignExpr();
        }
        names.push({ name: nameTok.v, init: init });
        if (atPunc(",")) {
          eat();
          continue;
        }
        break;
      }
      if (atPunc(";")) eat();
      return { t: "decl", names: names };
    }

    function statement() {
      if (atPunc("{")) return block();
      if (atPunc(";")) {
        eat();
        return { t: "empty" };
      }
      var x = peek();
      if (x && x.k === "id") {
        if (x.v === "if") {
          eat();
          expect("(");
          var cond = assignExpr();
          expect(")");
          var then = statement();
          var alt = null;
          if (peek() && peek().v === "else") {
            eat();
            alt = statement();
          }
          return { t: "if", cond: cond, then: then, alt: alt };
        }
        if (x.v === "for") {
          eat();
          expect("(");
          var init = null;
          if (!atPunc(";")) {
            init = isTypeWord(peek()) ? declaration() : exprStmt();
          } else {
            eat();
          }
          var test = atPunc(";") ? null : assignExpr();
          expect(";");
          var step = atPunc(")") ? null : assignExpr();
          expect(")");
          return { t: "for", init: init, test: test, step: step, body: statement() };
        }
        if (x.v === "while") {
          eat();
          expect("(");
          var wc = assignExpr();
          expect(")");
          return { t: "while", test: wc, body: statement() };
        }
        if (x.v === "return") {
          eat();
          var val = atPunc(";") ? null : assignExpr();
          if (atPunc(";")) eat();
          return { t: "return", value: val };
        }
        if (x.v === "break" || x.v === "continue") {
          eat();
          if (atPunc(";")) eat();
          return { t: x.v };
        }
        /* 声明：int x…… 或者 Servo myservo; 这种「类型名 变量名」 */
        if (isTypeWord(x)) return declaration();
        var y = peek(1);
        if (y && y.k === "id") return declaration();
      }
      return exprStmt();
    }

    function exprStmt() {
      var e = assignExpr();
      if (atPunc(";")) eat();
      return { t: "expr", expr: e };
    }

    /* --- 顶层：函数定义 + 全局变量 --- */
    function program() {
      var items = [];
      while (p < tokens.length) {
        var x = peek();
        if (!x) break;
        if (isTypeWord(x) || (peek(1) && peek(1).k === "id" && peek(2) && peek(2).k === "punc" && peek(2).v === "(")) {
          /* 记下位置，先试着当函数定义读 */
          var save = p;
          try {
            while (isTypeWord(peek())) eat();
            var nameTok = eat();
            if (!nameTok || nameTok.k !== "id") throw synErr("不对");
            if (!atPunc("(")) throw synErr("不是函数");
            eat();
            var params = [];
            if (!atPunc(")")) {
              for (;;) {
                while (isTypeWord(peek())) eat();
                var pn = eat();
                if (pn && pn.k === "id") params.push(pn.v);
                if (atPunc(",")) {
                  eat();
                  continue;
                }
                break;
              }
            }
            expect(")");
            if (!atPunc("{")) throw synErr("不是函数");
            var body = block();
            items.push({ t: "func", name: nameTok.v, params: params, body: body });
            continue;
          } catch (err) {
            if (!err.syntax) throw err;
            p = save;
          }
        }
        items.push(statement());
      }
      return { t: "program", items: items };
    }

    return program();
  }

  /* ---------------------------------------------------------
     3. 执行
     --------------------------------------------------------- */
  var STOP = { stop: true };
  /* 卡在 while(1) 里等串口输入：这不是死循环，是程序在等外面按键盘。
     交互式跑法把它当成「挂起」，不要让宿主看到一条报错 */
  var WAIT = { wait: true };

  function Interpreter(opts) {
    var o = opts || {};
    this.vars = Object.create(null);
    this.events = [];
    this.serial = [];
    this.serialLine = "";
    this.time = 0;
    this.steps = 0;
    this.funcs = Object.create(null);
    this.pinModes = Object.create(null);
    this.toneOn = null;
    this.pressed = false;
    /* 外面来的电平：宿主（那个板子界面）在用户按下按键、拧电位器时写这里。
       有值就以这里为准，没值就按 pinMode 推一个默认值。
       有了它，digitalRead() 才是「真的在读」，而不是自己按自己。 */
    this.digitalIn = Object.create(null);
    this.analogIn = Object.create(null);
    /* 串口输入：猜数字那类要等键盘的示例把按键塞进 input，
       解释器用 cursor 往下吃；吃空了一次就返回 -1，程序自己会再等 */
    this.input = o.input || null;
    this.cursor = 0;
    this.serialMax = o.serialMax || 60;
    this.idle = false;
    /* 卡在某个 while/for 里等输入时，记下那个循环节点与作用域，
       下一轮从这里接着跑，而不是回到 loop() 开头 */
    this.park = null;
  }

  Interpreter.prototype.note = function (pin, kind, value) {
    if (this.events.length >= MAX_EVENTS) throw STOP;
    this.events.push({ t: this.time, pin: pin, kind: kind, v: value });
  };

  Interpreter.prototype.tick = function () {
    this.steps += 1;
    if (this.steps > MAX_STEPS) throw STOP;
    if (this.time > MAX_TIME) throw STOP;
  };

  Interpreter.prototype.run = function (ast) {
    var i;
    var self = this;
    for (i = 0; i < ast.items.length; i += 1) {
      var item = ast.items[i];
      if (item.t === "func") this.funcs[item.name] = item;
      /* 全局变量落到 this.vars 上：exec 按「作用域链的最后一层」写变量，
         所以这里要把 vars 当作最外层传进去，否则 chain 是空的 */
      else this.exec(item, [this.vars]);
    }
    var setup = this.funcs.setup;
    var loop = this.funcs.loop;
    try {
      if (setup) this.callFunc(setup, []);
      if (!loop) throw new Error("没找到 loop()");
      var rounds = 0;
      while (rounds < 5000) {
        rounds += 1;
        this.callFunc(loop, []);
        if (this.time > MAX_TIME) break;
      }
    } catch (err) {
      if (err !== STOP) throw err;
    }
    /* 没用 println 收尾的半行也要留下 */
    if (this.serialLine && this.serial.length < this.serialMax) this.serial.push(this.serialLine);
    this.serialLine = "";

    /* 时间轴末尾补一格，播放时好收尾 */
    if (!self.events.length || self.events[self.events.length - 1].t < this.time) {
      self.events.push({ t: this.time, pin: -1, kind: "end", v: 0 });
    }
    return { events: this.events, serial: this.serial, duration: Math.max(1, this.time) };
  };

  /* 读一个数字脚。外面设了电平就用外面的；
     没设就看 pinMode —— 上拉输入没接地时读到 HIGH，其余读到 LOW。 */
  Interpreter.prototype.readDigital = function (pin) {
    var key = String(pin);
    var v;
    if (Object.prototype.hasOwnProperty.call(this.digitalIn, key)) {
      v = this.digitalIn[key] ? 1 : 0;
    } else {
      v = this.pinModes[key] === "INPUT_PULLUP" ? 1 : 0;
    }
    this.pressed = v === 0;
    return v;
  };

  /* 读一个模拟脚：0~1023。外面没接东西就是 0 */
  Interpreter.prototype.readAnalog = function (pin) {
    var key = String(pin);
    var raw = this.analogIn[key];
    if (typeof raw !== "number") return 0;
    return Math.max(0, Math.min(1023, Math.round(raw)));
  };

  /* 实时模式：beginRun() 只跑全局与 setup()，之后由宿主按自己的节奏
     调 stepLoop()，一次跑一遍 loop() 并把这段时间里发生的事交回去。
     按键、电位器这类「外面动一下」的输入，只有这样才有意义。 */
  Interpreter.prototype.beginRun = function (ast) {
    var i;
    for (i = 0; i < ast.items.length; i += 1) {
      var item = ast.items[i];
      if (item.t === "func") this.funcs[item.name] = item;
      else this.exec(item, [this.vars]);
    }
    if (this.funcs.setup) this.callFunc(this.funcs.setup, []);
    this.flushSerial();
    this.time = 0;
    this.steps = 0;
    this.cursor = 0;
    this.park = null;
    this.events = [];
    return !!this.funcs.loop;
  };

  /* 跑一遍 loop()。返回这一遍花了多少虚拟毫秒、期间对引脚做了什么、
     以及这期间新写出来的串口行（宿主拿走，内部清空）。 */
  Interpreter.prototype.stepLoop = function () {
    this.time = 0;
    this.steps = 0;
    this.idle = false;
    this.events = [];
    var stopped = false;
    var waiting = false;
    var park = this.park;
    this.park = null;
    try {
      if (park) this.exec(park.node, park.chain);
      else this.callFunc(this.funcs.loop, []);
    } catch (err) {
      if (err === STOP) stopped = true;
      else if (err === WAIT) waiting = true;
      else throw err;
    }
    var events = this.events;
    var serial = this.serial;
    this.events = [];
    this.serial = [];
    return {
      events: events,
      serial: serial,
      duration: Math.max(1, this.time),
      stopped: stopped,
      waiting: waiting
    };
  };

  /* 把半行输出收尾。run() 与 cycle() 都要用 */
  Interpreter.prototype.flushSerial = function () {
    if (this.serialLine && this.serial.length < this.serialMax) {
      this.serial.push(this.serialLine);
    }
    this.serialLine = "";
  };

  /* 交互式跑法（猜数字那种要等键盘的）：
     boot() 只跑一遍全局变量和 setup()，之后由宿主决定什么时候
     cycle() 一次 loop()。每轮把虚拟时间清零，这样卡在 while(1) 里
     的程序不会因为时间预算用完而再也跑不动。 */
  Interpreter.prototype.boot = function (ast) {
    var i;
    for (i = 0; i < ast.items.length; i += 1) {
      var item = ast.items[i];
      if (item.t === "func") this.funcs[item.name] = item;
      else this.exec(item, [this.vars]);
    }
    if (this.funcs.setup) this.callFunc(this.funcs.setup, []);
    this.flushSerial();
    this.time = 0;
    this.steps = 0;
    this.cursor = 0;
    this.park = null;
    return !!this.funcs.loop;
  };

  Interpreter.prototype.cycle = function () {
    if (!this.funcs.loop) return { stopped: false, waiting: false, time: 0 };
    this.time = 0;
    this.steps = 0;
    this.idle = false;
    var stopped = false;
    var waiting = false;
    var park = this.park;
    this.park = null;
    try {
      if (park) this.exec(park.node, park.chain);
      else this.callFunc(this.funcs.loop, []);
    } catch (err) {
      /* 时间/步数用尽 = 这一轮跑完了，等下一次输入再继续 */
      if (err === STOP) stopped = true;
      /* 卡在 while(1) 等串口 = 挂起，不是错误 */
      else if (err === WAIT) waiting = true;
      else throw err;
    }
    this.flushSerial();
    return { stopped: stopped, waiting: waiting, time: this.time, steps: this.steps };
  };

  Interpreter.prototype.callFunc = function (fn, args) {
    var scope = Object.create(null);
    var i;
    for (i = 0; i < fn.params.length; i += 1) scope[fn.params[i]] = args[i] || 0;
    this.exec(fn.body, [scope]);
  };

  /* 作用域链：数组，最后一个是当前作用域 */
  Interpreter.prototype.lookup = function (name, chain) {
    var i;
    for (i = chain.length - 1; i >= 0; i -= 1) {
      if (name in chain[i]) return chain[i];
    }
    if (name in this.vars) return this.vars;
    return null;
  };

  Interpreter.prototype.getVar = function (name, chain) {
    var holder = this.lookup(name, chain);
    if (!holder) throw new Error("变量 " + name + " 没有定义");
    return holder[name];
  };

  Interpreter.prototype.setVar = function (name, value, chain) {
    var holder = this.lookup(name, chain);
    if (holder) holder[name] = value;
    else this.vars[name] = value;
    return value;
  };

  /* 返回 undefined / "break" / "continue" / {ret: v} */
  Interpreter.prototype.exec = function (node, chain) {
    if (!node) return undefined;
    var self = this;
    var i;
    switch (node.t) {
      case "empty":
        return undefined;

      case "block": {
        var inner = Object.create(null);
        var full = chain.concat([inner]);
        for (i = 0; i < node.body.length; i += 1) {
          var sig = this.exec(node.body[i], full);
          if (sig !== undefined) return sig;
        }
        return undefined;
      }

      case "decl":
        for (i = 0; i < node.names.length; i += 1) {
          var val = node.names[i].init ? this.evalExpr(node.names[i].init, chain) : 0;
          chain[chain.length - 1][node.names[i].name] = val;
        }
        return undefined;

      case "expr":
        this.evalExpr(node.expr, chain);
        return undefined;

      case "if":
        this.tick();
        if (this.truthy(this.evalExpr(node.cond, chain))) return this.exec(node.then, chain);
        if (node.alt) return this.exec(node.alt, chain);
        return undefined;

      case "for": {
        var loopScope = Object.create(null);
        var loopChain = chain.concat([loopScope]);
        if (node.init) this.exec(node.init, loopChain);
        var guard = 0;
        try {
          for (;;) {
            guard += 1;
            this.tick();
            if (guard > 4000) {
              if (this.idle) throw WAIT;
              throw new Error("循环次数太多，检查一下退出条件");
            }
            if (node.test && !this.truthy(this.evalExpr(node.test, loopChain))) break;
            var bodySig = this.exec(node.body, loopChain);
            if (bodySig === "break") break;
            if (bodySig && bodySig.ret !== undefined) return bodySig;
            if (node.step) this.evalExpr(node.step, loopChain);
          }
        } catch (loopErr) {
          /* 卡在这里等键盘：记下节点和作用域，下次从这一句接着跑。
             真板子遇到 while(1) 会永远停在里面，不会回到 loop() 开头；
             不这么做的话，用户每按一次键都会多看到一遍前面的判断结果。 */
          if (loopErr === WAIT) this.park = { node: node, chain: loopChain };
          throw loopErr;
        }
        return undefined;
      }

      case "while": {
        var wguard = 0;
        try {
          for (;;) {
            wguard += 1;
            this.tick();
            if (wguard > 4000) {
              if (this.idle) throw WAIT;
              throw new Error("循环次数太多，检查一下退出条件");
            }
            if (!this.truthy(this.evalExpr(node.test, chain))) break;
            var wsig = this.exec(node.body, chain);
            if (wsig === "break") break;
            if (wsig && wsig.ret !== undefined) return wsig;
          }
        } catch (wErr) {
          if (wErr === WAIT) this.park = { node: node, chain: chain };
          throw wErr;
        }
        return undefined;
      }

      case "return":
        return { ret: node.value ? this.evalExpr(node.value, chain) : 0 };

      case "break":
        return "break";

      case "continue":
        return "continue";

      case "func":
        this.funcs[node.name] = node;
        return undefined;

      default:
        /* 顶层声明之类 */
        return undefined;
    }
  };

  Interpreter.prototype.truthy = function (v) {
    return !!v;
  };

  Interpreter.prototype.evalExpr = function (node, chain) {
    if (!node) return 0;
    var a;
    var b;
    switch (node.t) {
      case "num":
        return node.v;
      case "str":
        return node.v;
      case "id": {
        var holder = this.lookup(node.name, chain);
        if (!holder) {
          /* 不认识的标识符：多半是常量，当成 0，别把整段跑崩 */
          return 0;
        }
        return holder[node.name];
      }
      case "unary":
        a = this.evalExpr(node.a, chain);
        if (node.op === "!") return a ? 0 : 1;
        if (node.op === "-") return -a;
        if (node.op === "+") return a;
        if (node.op === "++") return this.assignTo(node.a, a + 1, chain);
        if (node.op === "--") return this.assignTo(node.a, a - 1, chain);
        return a;
      case "update":
        a = this.evalExpr(node.a, chain);
        return this.assignTo(node.a, node.op === "++" ? a + 1 : a - 1, chain);
      case "binary":
        a = this.evalExpr(node.a, chain);
        if (node.op === "&&") return a && this.evalExpr(node.b, chain) ? 1 : 0;
        if (node.op === "||") return a || this.evalExpr(node.b, chain) ? 1 : 0;
        b = this.evalExpr(node.b, chain);
        switch (node.op) {
          case "+": return a + b;
          case "-": return a - b;
          case "*": return a * b;
          case "/": return b === 0 ? 0 : a / b;
          case "%": return b === 0 ? 0 : a % b;
          case "<<": return a << b;
          case ">>": return a >> b;
          case "<": return a < b ? 1 : 0;
          case ">": return a > b ? 1 : 0;
          case "<=": return a <= b ? 1 : 0;
          case ">=": return a >= b ? 1 : 0;
          case "==": return a === b ? 1 : 0;
          case "!=": return a !== b ? 1 : 0;
          default: return 0;
        }
      case "ternary":
        return this.truthy(this.evalExpr(node.cond, chain))
          ? this.evalExpr(node.a, chain)
          : this.evalExpr(node.b, chain);
      case "assign": {
        var cur = node.op === "=" ? 0 : this.evalExpr(node.target, chain);
        var rhs = this.evalExpr(node.value, chain);
        var next;
        switch (node.op) {
          case "=": next = rhs; break;
          case "+=": next = cur + rhs; break;
          case "-=": next = cur - rhs; break;
          case "*=": next = cur * rhs; break;
          case "/=": next = rhs === 0 ? 0 : cur / rhs; break;
          case "%=": next = rhs === 0 ? 0 : cur % rhs; break;
          case "<<=": next = cur << rhs; break;
          case ">>=": next = cur >> rhs; break;
          default: next = rhs;
        }
        return this.assignTo(node.target, next, chain);
      }
      case "call":
        return this.evalCall(node, chain);
      case "member":
        return 0;
      default:
        return 0;
    }
  };

  Interpreter.prototype.assignTo = function (target, value, chain) {
    if (target.t === "id") return this.setVar(target.name, value, chain);
    return value;
  };

  Interpreter.prototype.evalCall = function (node, chain) {
    var args = [];
    var i;
    for (i = 0; i < node.args.length; i += 1) args.push(this.evalExpr(node.args[i], chain));

    /* Serial.println(x) / Serial.print(x)
       print 不换行、println 换行。用一行缓冲来记：
       缓冲区里攒到换行才推进 serial 数组，否则 "i=" 会和下一行粘在一起 */
    if (node.callee.t === "member" && node.callee.object.t === "id" &&
        node.callee.object.name === "Serial") {
      var method = node.callee.name;
      if (method === "available") {
        if (!this.input) return 0;
        var left = Math.max(0, this.input.length - this.cursor);
        if (!left) this.idle = true;
        return left;
      }
      if (method === "read") {
        if (!this.input || this.cursor >= this.input.length) return -1;
        return this.input.charAt(this.cursor++).charCodeAt(0);
      }
      if (method === "parseInt") {
        /* 跳过空白，读一串数字；读不到返回 0（和真板上行为一致） */
        if (!this.input) return 0;
        var raw = this.input;
        var j = this.cursor;
        while (j < raw.length && /\s/.test(raw.charAt(j))) j += 1;
        var start = j;
        var sign = 1;
        if (raw.charAt(j) === "-") { sign = -1; j += 1; }
        else if (raw.charAt(j) === "+") { j += 1; }
        var digitsFrom = j;
        while (j < raw.length && raw.charAt(j) >= "0" && raw.charAt(j) <= "9") j += 1;
        if (j === digitsFrom) { this.cursor = j; return 0; }
        var parsed = parseInt(raw.slice(digitsFrom, j), 10) * sign;
        this.cursor = j;
        return isNaN(parsed) ? 0 : parsed;
      }
      if (method === "begin") {
        /* Serial.begin(115200)：只是速率，浏览器里没有意义，认下就行 */
        return 0;
      }
      if (method === "println" || method === "print") {
        var text = args.length ? String(args[0]) : "";
        this.serialLine += text;
        if (method === "println") {
          if (this.serial.length < this.serialMax) this.serial.push(this.serialLine);
          this.serialLine = "";
        }
        return 0;
      }
      /* 其他 Serial.xxx：认下不做事，别把程序跑崩 */
      return 0;
    }

    var name = node.callee.t === "id" ? node.callee.name : "";
    this.tick();

    switch (name) {
      case "pinMode":
        this.pinModes[args[0]] = args[1];
        return 0;
      case "digitalWrite":
        this.note(args[0], "digital", args[1] ? 1 : 0);
        return 0;
      case "analogWrite":
        this.note(args[0], "pwm", Math.max(0, Math.min(255, args[1] || 0)) / 255);
        return 0;
      case "delay":
        this.time += Math.max(0, args[0] || 0);
        this.tick();
        return 0;
      case "delayMicroseconds":
        return 0;
      case "digitalRead":
        return this.readDigital(args[0]);
      case "analogRead":
        return this.readAnalog(args[0]);
      case "millis":
        return this.time;
      case "tone":
        this.toneOn = args[1] || 440;
        this.note(args[0], "tone", this.toneOn);
        return 0;
      case "noTone":
        this.toneOn = null;
        this.note(args[0], "tone", 0);
        return 0;
      case "servoWrite":
        this.note(args[0], "servo", Math.max(0, Math.min(180, args[1] || 0)));
        return 0;
      case "constrain":
        return Math.max(args[1], Math.min(args[2], args[0]));
      case "map":
        return Math.round(((args[0] - args[1]) * (args[4] - args[3])) / (args[2] - args[1] || 1) + args[3]);
      case "abs":
        return Math.abs(args[0]);
      case "max":
        return Math.max(args[0], args[1]);
      case "min":
        return Math.min(args[0], args[1]);
      case "random":
        return Math.floor(Math.random() * (args.length > 1 ? args[1] : args[0] || 1));
      case "randomSeed":
        /* 真板上是拿悬空引脚的噪声播种；浏览器里没必要，直接忽略 */
        return 0;
      default:
        break;
    }

    /* 用户自己写的函数（含递归保护） */
    if (this.funcs[name]) {
      this.callFunc(this.funcs[name], args);
      return 0;
    }
    /* 不认识的函数：静默略过，别把整段跑崩 */
    return 0;
  };

  global.HNYZ_ARDUINO = {
    tokenize: tokenize,
    parse: parse,
    Interpreter: Interpreter,
    MAX_TIME: MAX_TIME,
    MAX_STEPS: MAX_STEPS,
    MAX_EVENTS: MAX_EVENTS
  };
})(window);
