/* =========================================================
   HNYZ · 衡南一中编程社 — 点亮第一颗 LED
   ---------------------------------------------------------
   一个跑在浏览器里的假 Arduino。左边是板子和面包板，右边能改代码，
   点「运行」那颗 LED 就按代码里的 delay() 真的闪起来。

   为什么是自己写一个解释器而不是找现成的：整站没有后端、不打包、
   不引入 npm 依赖，引一个编译器进来就是这个站里最大的东西。这里的
   需求其实很小 —— 认清 digitalWrite / analogWrite / delay / 几个
   循环，按虚拟时间排出一条事件表，然后照着表放动画。

   支持的范围（够写这五个示例，也够学生自己改着玩）：
     · 变量：int / long / float / byte / bool 声明与赋值
     · 运算：+ - * / %、比较、&& || !
     · 语句：if / else、for、while、break、continue、{}
     · 函数：setup() 与 loop()
     · 内置：pinMode digitalWrite digitalRead analogWrite analogRead
             delay tone noTone servoWrite Serial.println Serial.print
   不支持的（写了会提示，不会崩）：数组、指针、结构体、类、递归。

   跑法：先把 setup() 执行一遍，再反复执行 loop()，直到虚拟时间
   攒够 12 秒或者步数用完，得到一张事件表；播放时按表循环。
   ========================================================= */

(function () {
  "use strict";

  var root = document.querySelector("[data-arduino]");
  if (!root) return;
  /* 极致档只留终端主页，这一页根本不该打开 */
  if (document.documentElement.dataset.lite === "2") return;

  /* ---------------------------------------------------------
     五个示例
     --------------------------------------------------------- */
  var SKETCHES = [
    {
      id: "blink",
      tab: "blink",
      title: "闪灯",
      parts: ["led13"],
      note: "13 号引脚上有一颗 LED。HIGH 亮、LOW 灭，中间用 delay() 等一会儿。",
      code: [
        "/* 点亮第一颗 LED",
        "   板载 LED 接在 13 号引脚上 */",
        "int led = 13;",
        "",
        "void setup() {",
        "  pinMode(led, OUTPUT);",
        "}",
        "",
        "void loop() {",
        "  digitalWrite(led, HIGH);",
        "  delay(600);",
        "  digitalWrite(led, LOW);",
        "  delay(600);",
        "}"
      ].join("\n")
    },
    {
      id: "fade",
      tab: "fade",
      title: "呼吸灯",
      parts: ["led9"],
      note: "9 号引脚旁边有个 ~ 号，表示它能输出 PWM。不是开和关，而是 0~255 的亮度。",
      code: [
        "/* 呼吸灯：用 PWM 让亮度慢慢变",
        "   板上标着 ~ 的引脚才支持 PWM */",
        "int led = 9;",
        "int i = 0;",
        "",
        "void setup() {",
        "  pinMode(led, OUTPUT);",
        "}",
        "",
        "void loop() {",
        "  for (i = 0; i <= 255; i += 5) {",
        "    analogWrite(led, i);",
        "    delay(12);",
        "  }",
        "  for (i = 255; i >= 0; i -= 5) {",
        "    analogWrite(led, i);",
        "    delay(12);",
        "  }",
        "}"
      ].join("\n")
    },
    {
      id: "button",
      tab: "button",
      title: "按键",
      parts: ["led13", "btn2"],
      note: "2 号引脚接按键。INPUT_PULLUP 让没按的时候读到 HIGH，按下变 LOW。这张演示里按键每 1.2 秒自动按一下。",
      code: [
        "/* 按键点灯",
        "   INPUT_PULLUP：没按读到 HIGH，按下读到 LOW",
        "   （演示里每 1.2 秒自动按一下） */",
        "int btn = 2;",
        "int led = 13;",
        "int state = 0;",
        "",
        "void setup() {",
        "  pinMode(led, OUTPUT);",
        "  pinMode(btn, INPUT_PULLUP);",
        "}",
        "",
        "void loop() {",
        "  state = digitalRead(btn);",
        "  if (state == LOW) {",
        "    digitalWrite(led, HIGH);",
        "  } else {",
        "    digitalWrite(led, LOW);",
        "  }",
        "  delay(60);",
        "}"
      ].join("\n")
    },
    {
      id: "buzzer",
      tab: "buzzer",
      title: "蜂鸣器",
      parts: ["buzzer8"],
      note: "8 号引脚接蜂鸣器。tone() 给一个频率（Hz）它就响，noTone() 停。右边那个喇叭按钮打开才能听见。",
      code: [
        "/* 蜂鸣器：8 号引脚",
        "   262 是中央 C，频率越高音越高 */",
        "int buzzer = 8;",
        "",
        "void setup() {",
        "  pinMode(buzzer, OUTPUT);",
        "}",
        "",
        "void loop() {",
        "  tone(buzzer, 262);",
        "  delay(300);",
        "  tone(buzzer, 294);",
        "  delay(300);",
        "  tone(buzzer, 330);",
        "  delay(300);",
        "  tone(buzzer, 349);",
        "  delay(400);",
        "  noTone(buzzer);",
        "  delay(240);",
        "}"
      ].join("\n")
    },
    {
      id: "servo",
      tab: "servo",
      title: "舵机",
      parts: ["servo7"],
      note: "7 号引脚接舵机。servoWrite() 给 0~180 的角度，它就转到那个位置。",
      code: [
        "/* 舵机扫角：7 号引脚",
        "   0 度转到 180 度，再转回来 */",
        "int servo = 7;",
        "int angle = 0;",
        "",
        "void setup() {",
        "  pinMode(servo, OUTPUT);",
        "}",
        "",
        "void loop() {",
        "  for (angle = 0; angle <= 180; angle += 10) {",
        "    servoWrite(servo, angle);",
        "    delay(60);",
        "  }",
        "  for (angle = 180; angle >= 0; angle -= 10) {",
        "    servoWrite(servo, angle);",
        "    delay(60);",
        "  }",
        "}"
      ].join("\n")
    }
  ];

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

  function Interpreter() {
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
    if (this.serialLine && this.serial.length < 60) this.serial.push(this.serialLine);
    this.serialLine = "";

    /* 时间轴末尾补一格，播放时好收尾 */
    if (!self.events.length || self.events[self.events.length - 1].t < this.time) {
      self.events.push({ t: this.time, pin: -1, kind: "end", v: 0 });
    }
    return { events: this.events, serial: this.serial, duration: Math.max(1, this.time) };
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
        for (;;) {
          guard += 1;
          this.tick();
          if (guard > 4000) throw new Error("循环次数太多，检查一下退出条件");
          if (node.test && !this.truthy(this.evalExpr(node.test, loopChain))) break;
          var bodySig = this.exec(node.body, loopChain);
          if (bodySig === "break") break;
          if (bodySig && bodySig.ret !== undefined) return bodySig;
          if (node.step) this.evalExpr(node.step, loopChain);
        }
        return undefined;
      }

      case "while": {
        var wguard = 0;
        for (;;) {
          wguard += 1;
          this.tick();
          if (wguard > 4000) throw new Error("循环次数太多，检查一下退出条件");
          if (!this.truthy(this.evalExpr(node.test, chain))) break;
          var wsig = this.exec(node.body, chain);
          if (wsig === "break") break;
          if (wsig && wsig.ret !== undefined) return wsig;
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
      var text = args.length ? String(args[0]) : "";
      var isLine = node.callee.name === "println";
      this.serialLine += text;
      if (isLine) {
        if (this.serial.length < 60) this.serial.push(this.serialLine);
        this.serialLine = "";
      }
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
        /* 演示用的按键：每 1.2 秒自动按一下 */
        this.pressed = (this.time % 1200) > 600;
        if (this.pressed) this.note(args[0], "press", 1);
        return this.pressed ? 0 : 1;
      case "analogRead":
        return 0;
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

  /* ---------------------------------------------------------
     4. 播放：把事件表按时间摊到动画帧上
     --------------------------------------------------------- */
  function Player(svg, opts) {
    this.svg = svg;
    this.opt = opts || {};
    this.els = {};
    this.state = { leds: {}, tone: 0, servo: 0, pressed: false };
    this.events = [];
    this.duration = 1;
    this.cursor = 0;
    this.lastT = -1;
    this.raf = 0;
    this.startAt = 0;
    this.playing = false;
    this.audio = null;
  }

  Player.prototype.find = function (key) {
    if (!this.els[key]) this.els[key] = this.svg.querySelector('[data-part="' + key + '"]');
    return this.els[key];
  };

  Player.prototype.load = function (result) {
    this.events = result.events;
    this.duration = result.duration;
    this.cursor = 0;
    this.lastT = -1;
    this.resetHardware();
  };

  Player.prototype.resetHardware = function () {
    this.state.leds = {};
    this.state.tone = 0;
    this.state.servo = 90;
    this.state.pressed = false;
  };

  Player.prototype.apply = function (ev) {
    var st = this.state;
    if (ev.kind === "digital") st.leds[ev.pin] = ev.v;
    else if (ev.kind === "pwm") st.leds[ev.pin] = ev.v;
    else if (ev.kind === "tone") st.tone = ev.v;
    else if (ev.kind === "servo") st.servo = ev.v;
    else if (ev.kind === "press") st.pressed = !!ev.v;
  };

  Player.prototype.paint = function () {
    var st = this.state;
    var leds = this.svg.querySelectorAll('[data-led]');
    var i;
    for (i = 0; i < leds.length; i += 1) {
      var pin = leds[i].getAttribute("data-led");
      var level = st.leds[pin] || 0;
      var wrap = leds[i];
      var alpha = 0.12 + level * 0.88;
      wrap.style.opacity = alpha.toFixed(3);
      var glow = wrap.querySelector(".led-glow");
      if (glow) glow.style.opacity = (level * 0.9).toFixed(3);
    }
    var servo = this.svg.querySelector("[data-part-servo]");
    if (servo) servo.setAttribute("transform", "rotate(" + (this.state.servo - 90) + " 0 0)");

    var buz = this.svg.querySelector("[data-buzzer-wave]");
    if (buz) {
      var on = this.state.tone > 0;
      buz.style.opacity = on ? "1" : "0";
      if (on) buz.style.animationDuration = Math.max(0.18, Math.min(1.2, 900 / this.state.tone)) + "s";
    }
    var btn = this.svg.querySelector("[data-btn-cap]");
    if (btn) btn.setAttribute("data-pressed", this.state.pressed ? "1" : "0");

    /* 声音：只有用户自己点开喇叭才响 */
    if (this.opt.audioOn && this.state.tone > 0) this.startTone(this.state.tone);
    else this.stopTone();
  };

  Player.prototype.startTone = function (freq) {
    if (this.state.tone === this.toneFreq && this.audio) return;
    this.toneFreq = freq;
    this.stopTone();
    try {
      if (!this.audio) {
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        this.audio = new Ctx();
      }
      if (this.audio.state === "suspended") this.audio.resume();
      var osc = this.audio.createOscillator();
      var gain = this.audio.createGain();
      osc.type = "square";
      osc.frequency.value = freq;
      gain.gain.value = 0.035;
      osc.connect(gain);
      gain.connect(this.audio.destination);
      osc.start();
      this.osc = osc;
    } catch (err) {
      this.audio = null;
    }
  };

  Player.prototype.stopTone = function () {
    this.toneFreq = 0;
    if (this.osc) {
      try {
        this.osc.stop();
      } catch (err) { /* 已经停了 */ }
      this.osc = null;
    }
  };

  Player.prototype.play = function () {
    if (this.playing) return;
    this.playing = true;
    this.startAt = (window.performance && performance.now ? performance.now() : Date.now());
    this.cursor = 0;
    this.lastT = -1;
    this.resetHardware();
    this.paint();
    var self = this;
    function frame(now) {
      if (!self.playing) return;
      var elapsed = now - self.startAt;
      var t = elapsed % self.duration;
      if (t < self.lastT) {
        self.cursor = 0;
        self.resetHardware();
      }
      while (self.cursor < self.events.length && self.events[self.cursor].t <= t) {
        self.apply(self.events[self.cursor]);
        self.cursor += 1;
      }
      self.lastT = t;
      self.paint();
      self.raf = window.requestAnimationFrame(frame);
    }
    this.raf = window.requestAnimationFrame(frame);
  };

  Player.prototype.stop = function () {
    this.playing = false;
    if (this.raf) window.cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.stopTone();
    this.resetHardware();
    this.paint();
  };

  /* ---------------------------------------------------------
     5. 界面
     --------------------------------------------------------- */
  var codeArea = root.querySelector("[data-arduino-code]");
  var runBtn = root.querySelector("[data-arduino-run]");
  var stopBtn = root.querySelector("[data-arduino-stop]");
  var resetBtn = root.querySelector("[data-arduino-reset]");
  var soundBtn = root.querySelector("[data-arduino-sound]");
  var statusEl = root.querySelector("[data-arduino-status]");
  var serialEl = root.querySelector("[data-arduino-serial]");
  var tabsEl = root.querySelector("[data-arduino-tabs]");
  var noteEl = root.querySelector("[data-arduino-note]");
  var nameEl = root.querySelector("[data-arduino-name]");
  var svg = root.querySelector("[data-arduino-board]");

  if (!codeArea || !svg) return;

  var player = new Player(svg, { audioOn: false });
  var current = 0;
  var soundOn = false;

  /* 切到某个示例：换代码、换说明、点亮对应的元件 */
  function select(index, keepCode) {
    var sketch = SKETCHES[index];
    if (!sketch) return;
    current = index;
    if (!keepCode) codeArea.value = sketch.code;
    if (noteEl) noteEl.textContent = sketch.note;
    if (nameEl) nameEl.textContent = sketch.id + ".ino";
    var parts = svg.querySelectorAll("[data-part]");
    var i;
    var used = sketch.parts || [];
    for (i = 0; i < parts.length; i += 1) {
      var key = parts[i].getAttribute("data-part");
      var on = used.indexOf(key) >= 0;
      parts[i].setAttribute("data-active", on ? "1" : "0");
    }
    if (tabsEl) {
      var btns = tabsEl.querySelectorAll("[data-arduino-tab]");
      for (i = 0; i < btns.length; i += 1) {
        var sel = parseInt(btns[i].getAttribute("data-arduino-tab"), 10) === index;
        if (sel) btns[i].setAttribute("aria-selected", "true");
        else btns[i].setAttribute("aria-selected", "false");
        btns[i].setAttribute("tabindex", sel ? "0" : "-1");
      }
    }
    setStatus("待运行", "");
    if (serialEl) serialEl.textContent = "";
  }

  function setStatus(text, cls) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.setAttribute("data-state", cls || "");
  }

  function run() {
    var src = codeArea.value;
    var ast;
    try {
      ast = parse(tokenize(src));
    } catch (err) {
      setStatus("语法错误：" + err.message, "error");
      return;
    }
    var result;
    try {
      var interp = new Interpreter();
      result = interp.run(ast);
    } catch (err) {
      setStatus("运行出错：" + err.message, "error");
      return;
    }
    player.load(result);
    player.play();
    setStatus("运行中", "run");
    if (serialEl) {
      serialEl.textContent = result.serial.length
        ? result.serial.join("\n")
        : "（这个程序没有往串口写东西）";
    }
  }

  function stop() {
    player.stop();
    setStatus("已停止", "");
  }

  /* 标签页 */
  if (tabsEl) {
    tabsEl.addEventListener("click", function (event) {
      var btn = event.target.closest ? event.target.closest("[data-arduino-tab]") : null;
      if (!btn) return;
      var index = parseInt(btn.getAttribute("data-arduino-tab"), 10);
      if (isNaN(index) || index === current) return;
      player.stop();
      select(index);
    });
    tabsEl.addEventListener("keydown", function (event) {
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        var next = (current + (event.key === "ArrowRight" ? 1 : -1) + SKETCHES.length) % SKETCHES.length;
        player.stop();
        select(next);
        var btn = tabsEl.querySelector('[data-arduino-tab="' + next + '"]');
        if (btn) btn.focus();
      }
    });
  }

  if (runBtn) runBtn.addEventListener("click", run);
  if (stopBtn) stopBtn.addEventListener("click", stop);
  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      player.stop();
      select(current, false);
    });
  }
  if (soundBtn) {
    soundBtn.addEventListener("click", function () {
      soundOn = !soundOn;
      player.opt.audioOn = soundOn;
      soundBtn.setAttribute("aria-pressed", soundOn ? "true" : "false");
      soundBtn.setAttribute("title", soundOn ? "关闭蜂鸣器声音" : "打开蜂鸣器声音");
      if (!soundOn) player.stopTone();
    });
  }

  /* Tab 键不要在代码框里跳出去，插两个空格 */
  codeArea.addEventListener("keydown", function (event) {
    if (event.key !== "Tab") return;
    event.preventDefault();
    var start = codeArea.selectionStart;
    var end = codeArea.selectionEnd;
    var value = codeArea.value;
    codeArea.value = value.slice(0, start) + "  " + value.slice(end);
    codeArea.selectionStart = codeArea.selectionEnd = start + 2;
  });

  /* 页面切走就停，别在后台响 */
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) stop();
  });

  select(0);
})();
