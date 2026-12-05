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

  /* ---------------------------------------------------------
     1~3 段（词法 / 语法 / 解释器）在 js/sketch-core.js 里，
     那一份同时给 zaco.html 的猜数字用，别在这里再抄一遍。
     --------------------------------------------------------- */
  var CORE = window.HNYZ_ARDUINO || {};
  var tokenize = CORE.tokenize;
  var parse = CORE.parse;
  var Interpreter = CORE.Interpreter;

  if (!tokenize || !parse || !Interpreter) {
    /* 核心没到（脚本顺序错了或被拦了）：安静退出，别在页面上留半个坏控件 */
    console.error("[arduino] 缺少 js/sketch-core.js，跳过");
    return;
  }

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
      var interp = new Interpreter({ serialMax: 80 });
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
