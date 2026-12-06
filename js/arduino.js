/* =========================================================
   HNYZ · 衡南一中编程社 — 点亮第一颗 LED
   ---------------------------------------------------------
   一个跑在浏览器里的假 Arduino。左边是板子和面包板，右边能改代码，
   点「运行」那颗 LED 就按代码里的 delay() 真的闪起来。

   为什么是自己写一个解释器而不是找现成的：整站没有后端、不打包、
   不引入 npm 依赖，引一个编译器进来就是这个站里最大的东西。这里的
   需求其实很小 —— 认清 digitalWrite / analogWrite / delay / 几个
   循环，按虚拟时间排出一条事件表，然后照着表放动画。

   支持的范围（够写这八个示例，也够学生自己改着玩）：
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
     八个示例
     --------------------------------------------------------- */
  var SKETCHES = [
    {
      id: "blink",
      tab: "blink",
      title: "闪灯",
      parts: ["led13"],
      wire: [] /* 板载 LED，不用接线 */,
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
      wire: [["D:9", "T:led9:a"], ["D:GND1", "T:led9:b"]],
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
      wire: [["D:2", "T:btn2:a"], ["D:GND1", "T:btn2:b"]],
      note: "2 号引脚接按键。INPUT_PULLUP 让没按的时候读到 HIGH，按下变 LOW。接好线以后，用手按住板子上那颗按键试试。",
      code: [
        "/* 按键点灯",
        "   INPUT_PULLUP：没按读到 HIGH，按下读到 LOW",
        "   （接好线以后按住板子上的按键） */",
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
      wire: [["D:8", "T:buzzer8:a"], ["D:GND1", "T:buzzer8:b"]],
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
      wire: [["D:7", "T:servo7:a"], ["D:GND1", "T:servo7:b"]],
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
    },
    {
      id: "police",
      tab: "police",
      title: "警灯",
      parts: ["led9", "led13"],
      wire: [["D:9", "T:led9:a"], ["D:GND1", "T:led9:b"]],
      note: "外接一颗红灯在 ~9，板载那颗在 13。两边交替快闪，就是警车顶灯那个节奏。改 delay 里的数字能调快慢。",
      code: [
        "/* 警灯：红灯（9 脚）和板载灯（13 脚）交替快闪",
        "   把 delay 里的 90 改大，闪得就慢；改到 30 就是警笛节奏 */",
        "int red = 9;",
        "int onboard = 13;",
        "",
        "void setup() {",
        "  pinMode(red, OUTPUT);",
        "  pinMode(onboard, OUTPUT);",
        "}",
        "",
        "void loop() {",
        "  digitalWrite(red, HIGH);",
        "  digitalWrite(onboard, LOW);",
        "  delay(90);",
        "  digitalWrite(red, LOW);",
        "  digitalWrite(onboard, HIGH);",
        "  delay(90);",
        "}"
      ].join("\n")
    },
    {
      id: "tune",
      tab: "tune",
      title: "音阶",
      parts: ["buzzer8"],
      wire: [["D:8", "T:buzzer8:a"], ["D:GND1", "T:buzzer8:b"]],
      note: "一个 for 循环走完八个音。频率从 262（中央 C）按 map() 一路算到 523，升一个八度。右边喇叭按钮打开才听得见。",
      code: [
        "/* 音阶：一个八度八个音",
        "   262 是中央 C，523 是高一个八度的 C",
        "   用 map() 把 0~7 摊到 262~523 上，就不用抄八行 tone() */",
        "int buzzer = 8;",
        "int i = 0;",
        "int f = 0;",
        "",
        "void setup() {",
        "  pinMode(buzzer, OUTPUT);",
        "  Serial.begin(9600);",
        "  Serial.println(\"C D E F G A B C\");",
        "}",
        "",
        "void loop() {",
        "  for (i = 0; i <= 7; i++) {",
        "    f = map(i, 0, 7, 262, 523);",
        "    tone(buzzer, f);",
        "    Serial.println(f);",
        "    delay(260);",
        "  }",
        "  noTone(buzzer);",
        "  delay(600);",
        "}"
      ].join("\n")
    },
    {
      id: "speed",
      tab: "speed",
      title: "按住加速",
      parts: ["led9", "btn2"],
      wire: [["D:9", "T:led9:a"], ["D:GND1", "T:led9:b"], ["D:2", "T:btn2:a"], ["P:GND2", "T:btn2:b"]],
      note: "呼吸灯平时慢慢来；按住 2 脚那颗按键，delay 从 12 降到 2，亮暗就快起来了。松手回到慢的。两处都接好才动。",
      code: [
        "/* 按住加速：按键换挡的呼吸灯",
        "   接好以后按住板子上那颗按键，呼吸就变快 */",
        "int led = 9;",
        "int btn = 2;",
        "int i = 0;",
        "int step = 0;",
        "",
        "void setup() {",
        "  pinMode(led, OUTPUT);",
        "  pinMode(btn, INPUT_PULLUP);",
        "  Serial.begin(9600);",
        "}",
        "",
        "void loop() {",
        "  if (digitalRead(btn) == LOW) {",
        "    step = 2;",
        "  } else {",
        "    step = 12;",
        "  }",
        "  for (i = 0; i <= 255; i += 5) {",
        "    analogWrite(led, i);",
        "    delay(step);",
        "  }",
        "  for (i = 255; i >= 0; i -= 5) {",
        "    analogWrite(led, i);",
        "    delay(step);",
        "  }",
        "}"
      ].join("\n")
    },
    {
      id: "heartbeat",
      tab: "heartbeat",
      title: "心跳灯",
      parts: ["led9"],
      wire: [["D:9", "T:led9:a"], ["D:GND1", "T:led9:b"]],
      note: "两下快、一下慢。心跳的节奏不在亮的过程里，在两段之间的停顿上。把最后的 delay(700) 改小，心跳就变急。",
      code: [
        "/* 心跳灯：两下快，一下慢",
        "   节奏不在亮的过程里，在两段之间的停顿上 */",
        "int led = 9;",
        "int i = 0;",
        "",
        "void setup() {",
        "  pinMode(led, OUTPUT);",
        "}",
        "",
        "void loop() {",
        "  /* 第一下 */",
        "  for (i = 0; i <= 200; i += 20) {",
        "    analogWrite(led, i);",
        "    delay(4);",
        "  }",
        "  for (i = 200; i >= 0; i -= 20) {",
        "    analogWrite(led, i);",
        "    delay(4);",
        "  }",
        "  delay(120);",
        "  /* 第二下 */",
        "  for (i = 0; i <= 200; i += 20) {",
        "    analogWrite(led, i);",
        "    delay(4);",
        "  }",
        "  for (i = 200; i >= 0; i -= 20) {",
        "    analogWrite(led, i);",
        "    delay(4);",
        "  }",
        "  /* 长歇 */",
        "  delay(700);",
        "}"
      ].join("\n")
    },
    {
      id: "sos",
      tab: "sos",
      title: "求救信号",
      parts: ["led9", "buzzer8"],
      wire: [["D:9", "T:led9:a"], ["D:GND1", "T:led9:b"], ["D:8", "T:buzzer8:a"], ["D:GND1", "T:buzzer8:b"]],
      note: "三个短的、三个长的、三个短的，就是 SOS。灯和蜂鸣器一起发，远处也看得见。短和长各写成一个函数，主循环里就只剩九个调用。",
      code: [
        "/* SOS：三个短、三个长、三个短",
        "   长短各写成一个函数，主循环里就只剩九个调用 */",
        "int led = 9;",
        "int buzzer = 8;",
        "",
        "void dot() {",
        "  digitalWrite(led, HIGH);",
        "  tone(buzzer, 880);",
        "  delay(120);",
        "  digitalWrite(led, LOW);",
        "  noTone(buzzer);",
        "  delay(120);",
        "}",
        "",
        "void dash() {",
        "  digitalWrite(led, HIGH);",
        "  tone(buzzer, 880);",
        "  delay(360);",
        "  digitalWrite(led, LOW);",
        "  noTone(buzzer);",
        "  delay(120);",
        "}",
        "",
        "void setup() {",
        "  pinMode(led, OUTPUT);",
        "  pinMode(buzzer, OUTPUT);",
        "}",
        "",
        "void loop() {",
        "  dot();",
        "  dot();",
        "  dot();",
        "  delay(240);",
        "  dash();",
        "  dash();",
        "  dash();",
        "  delay(240);",
        "  dot();",
        "  dot();",
        "  dot();",
        "  delay(900);",
        "}"
      ].join("\n")
    },
    {
      id: "dimmer",
      tab: "dimmer",
      title: "按键调光",
      parts: ["led9", "btn2"],
      wire: [["D:9", "T:led9:a"], ["D:GND1", "T:led9:b"], ["D:2", "T:btn2:a"], ["P:GND2", "T:btn2:b"]],
      note: "每按一下换一档：灭、微亮、半亮、全亮，第四下转回灭。这里靠 last 记住上一圈按键的电平，只在「刚按下去」那一刻换档，否则按住不放会一路刷到底。亮度每圈都重写一次，跟真板一样一直保持着。",
      code: [
        "/* 按键调光：按一下换一档，四档循环",
        "   last 记住上一圈的电平，只在刚按下去那一刻换档 */",
        "int led = 9;",
        "int btn = 2;",
        "int level = 0;",
        "int last = 1;",
        "int now = 0;",
        "",
        "void setup() {",
        "  pinMode(led, OUTPUT);",
        "  pinMode(btn, INPUT_PULLUP);",
        "  Serial.begin(9600);",
        "}",
        "",
        "void loop() {",
        "  now = digitalRead(btn);",
        "  /* 只在刚按下去那一刻换档，按住不放不会一路刷过去 */",
        "  if (now == LOW && last == HIGH) {",
        "    level = level + 1;",
        "    if (level > 3) {",
        "      level = 0;",
        "    }",
        "    Serial.println(level);",
        "  }",
        "  /* 每圈都按当前档位写一次，跟真板一样一直保持着 */",
        "  if (level == 0) {",
        "    analogWrite(led, 0);",
        "  }",
        "  if (level == 1) {",
        "    analogWrite(led, 60);",
        "  }",
        "  if (level == 2) {",
        "    analogWrite(led, 150);",
        "  }",
        "  if (level == 3) {",
        "    analogWrite(led, 255);",
        "  }",
        "  last = now;",
        "  delay(40);",
        "}"
      ].join("\n")
    },
    {
      id: "march",
      tab: "march",
      title: "两只老虎",
      parts: ["buzzer8"],
      wire: [["D:8", "T:buzzer8:a"], ["D:GND1", "T:buzzer8:b"]],
      note: "给 tone() 一个频率和一段时长，就能弹曲子。写成一个 note(频率, 时长) 函数以后，整首曲子只剩一串调用。频率对照：262 是中央 C，294 是 D，330 是 E，349 是 F，392 是 G。右边喇叭按钮打开才听得见。",
      code: [
        "/* 两只老虎：一个 note() 函数弹完整首",
        "   262 中央 C，294 D，330 E，349 F，392 G",
        "   右边喇叭按钮打开才听得见 */",
        "int buzzer = 8;",
        "",
        "void note(int f, int ms) {",
        "  tone(buzzer, f);",
        "  delay(ms);",
        "  noTone(buzzer);",
        "  delay(40);",
        "}",
        "",
        "void setup() {",
        "  pinMode(buzzer, OUTPUT);",
        "}",
        "",
        "void loop() {",
        "  note(262, 300);",
        "  note(294, 300);",
        "  note(330, 300);",
        "  note(262, 300);",
        "  delay(120);",
        "",
        "  note(262, 300);",
        "  note(294, 300);",
        "  note(330, 300);",
        "  note(262, 300);",
        "  delay(120);",
        "",
        "  note(330, 300);",
        "  note(349, 300);",
        "  note(392, 600);",
        "  delay(120);",
        "",
        "  note(330, 300);",
        "  note(349, 300);",
        "  note(392, 600);",
        "  delay(700);",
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
     4. 板子：按虚拟时间实时跑 loop()，事件到了才动
     ---------------------------------------------------------
     以前是先把整段程序跑成一张事件表再放动画 —— 那样能看，
     但它不是「仿真」：按键永远按不动，接线也影响不了任何东西。
     现在改成一边跑一边放：loop() 跑一遍拿到这段时间里干了什么，
     按虚拟时间排进队列，帧循环把到点的事件应用到元件上。
     这样外面的输入（按下按键）才有机会被下一次 loop() 读到。
     --------------------------------------------------------- */
  function Player(svg, opts) {
    this.svg = svg;
    this.opt = opts || {};
    this.els = {};
    this.state = { leds: {}, tone: 0, servo: 90, pressed: false };
    this.wiring = {};
    this.queue = [];
    this.vclock = 0;
    this.lastFrame = 0;
    this.raf = 0;
    this.running = false;
    this.dirty = true;
    this.stepsThisFrame = 0;
    this.interp = null;
    this.onSerial = this.opt.onSerial || function () {};
    this.onEnd = this.opt.onEnd || function () {};
    this.audio = null;
  }

  Player.prototype.find = function (key) {
    if (!this.els[key]) this.els[key] = this.svg.querySelector('[data-part="' + key + '"]');
    return this.els[key];
  };

  /* 接线变了就重算「哪根线接的是哪个脚」，元件亮不亮看这里 */
  Player.prototype.setWiring = function (wiring) {
    this.wiring = wiring || {};
    this.dirty = true;
  };

  Player.prototype.resetHardware = function () {
    this.state.leds = {};
    this.state.tone = 0;
    this.state.servo = 90;
    this.state.pressed = false;
    this.queue = [];
    this.vclock = 0;
    this.dirty = true;
  };

  /* 事件按引脚落到元件上。没接过线的元件不会动 —— 跟真板子一样 */
  Player.prototype.apply = function (ev) {
    var st = this.state;
    if (ev.kind === "digital" || ev.kind === "pwm") {
      st.leds[ev.pin] = ev.v;
      this.dirty = true;
    } else if (ev.kind === "tone") {
      if (this.wiring.buzzer8 === String(ev.pin)) {
        st.tone = ev.v;
        this.dirty = true;
      }
    } else if (ev.kind === "servo") {
      if (this.wiring.servo7 === String(ev.pin)) {
        st.servo = ev.v;
        this.dirty = true;
      }
    }
  };

  Player.prototype.paint = function () {
    var st = this.state;
    var wiring = this.wiring;
    var leds = this.svg.querySelectorAll("[data-led]");
    var i;
    for (i = 0; i < leds.length; i += 1) {
      var pin = leds[i].getAttribute("data-led");
      var level = 0;
      /* 13 号那颗焊在板子上；其余的要真的接到那个脚才认 */
      if (pin === "13" || wiring.led9 === pin) level = st.leds[pin] || 0;
      var alpha = 0.12 + level * 0.88;
      leds[i].style.opacity = alpha.toFixed(3);
      var glow = leds[i].querySelector(".led-glow");
      if (glow) glow.style.opacity = (level * 0.9).toFixed(3);
    }

    var servo = this.svg.querySelector("[data-part-servo]");
    if (servo) {
      var angle = wiring.servo7 ? st.servo : 90;
      servo.setAttribute("transform", "rotate(" + (angle - 90) + " 0 0)");
    }

    var buz = this.svg.querySelector("[data-buzzer-wave]");
    if (buz) {
      var on = st.tone > 0 && !!wiring.buzzer8;
      buz.style.opacity = on ? "1" : "0";
      if (on) buz.style.animationDuration = Math.max(0.18, Math.min(1.2, 900 / st.tone)) + "s";
    }
    var btn = this.svg.querySelector("[data-btn-cap]");
    if (btn) btn.setAttribute("data-pressed", st.pressed ? "1" : "0");

    /* 声音：只有用户自己点开喇叭才响 */
    if (this.opt.audioOn && st.tone > 0 && wiring.buzzer8) this.startTone(st.tone);
    else this.stopTone();
  };

  Player.prototype.startTone = function (freq) {
    if (this.toneFreq === freq && this.osc) return;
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
      try { this.osc.stop(); } catch (err) { /* 已经停了 */ }
      this.osc = null;
    }
  };

  /* 跑一遍 loop()，把这段里发生的事排进队列 */
  Player.prototype.step = function () {
    var res;
    try {
      res = this.interp.stepLoop();
    } catch (err) {
      this.stop();
      this.onEnd("运行出错：" + err.message, "error");
      return false;
    }
    if (res.serial && res.serial.length) this.onSerial(res.serial);
    var base = this.vclock;
    var i;
    for (i = 0; i < res.events.length; i += 1) {
      this.queue.push({ at: base + res.events[i].t, ev: res.events[i] });
    }
    if (res.stopped) {
      this.stop();
      this.onEnd("已停止", "");
      return false;
    }
    return true;
  };

  Player.prototype.loop = function (now) {
    if (!this.running) return;
    var dt = this.lastFrame ? now - this.lastFrame : 16;
    this.lastFrame = now;
    if (dt < 0) dt = 0;
    if (dt > 120) dt = 120;          /* 切回标签页时别一口气补几十秒 */
    this.vclock += dt;
    this.stepsThisFrame = 0;

    var guard = 0;
    while (guard < 400) {
      guard += 1;
      if (this.queue.length && this.queue[0].at <= this.vclock) {
        this.apply(this.queue.shift().ev);
        continue;
      }
      if (this.queue.length) break;
      /* 队列空了，补下一遍 loop()。没 delay 的程序要限流，
         否则一帧能跑好几千遍，页面直接卡死 */
      if (this.stepsThisFrame >= 4) break;
      this.stepsThisFrame += 1;
      if (!this.step()) return;
    }

    if (this.dirty) {
      this.paint();
      this.dirty = false;
    }
    this.raf = window.requestAnimationFrame(this.boundLoop);
  };

  Player.prototype.start = function (interp) {
    this.interp = interp;
    this.running = true;
    this.lastFrame = 0;
    this.resetHardware();
    this.boundLoop = this.boundLoop || this.loop.bind(this);
    if (this.raf) window.cancelAnimationFrame(this.raf);
    this.raf = window.requestAnimationFrame(this.boundLoop);
  };

  Player.prototype.stop = function () {
    this.running = false;
    if (this.raf) window.cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.queue = [];
    this.stopTone();
    this.state.tone = 0;
    this.state.leds = {};
    this.state.servo = 90;
    this.dirty = true;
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

  var board = null;
  var player = new Player(svg, {
    audioOn: false,
    onSerial: function (lines) {
      if (!serialEl) return;
      var text = serialEl.textContent;
      if (!text || text === "（这个程序没有往串口写东西）") text = "";
      serialEl.textContent = text + lines.join("\n") + "\n";
      serialEl.scrollTop = serialEl.scrollHeight;
    },
    onEnd: function (text, cls) { setStatus(text, cls); }
  });
  var current = 0;
  var soundOn = false;

  /* ---------------------------------------------------------
     接线板：点两个焊盘连一根线，连对了元件才动
     --------------------------------------------------------- */
  var wireHint = root.querySelector("[data-wire-hint]");
  var pressCap = null;
  var autoBtn = root.querySelector("[data-wire-auto]");
  var clearBtn = root.querySelector("[data-wire-clear]");

  /* 手动按下按键：这是「元件可操作」的关键一步 ——
     以前按钮自己按自己，现在只有指针压下去才会变 LOW */
  var btnCap = svg.querySelector("[data-btn-cap]");
  if (btnCap) {
    btnCap.style.cursor = "pointer";
    btnCap.style.touchAction = "manipulation";
    var setBtn = function (down) {
      if (!player.interp) return;
      /* 只有接好线、且真的接到了 2 号脚，按键才有意义 */
      if (player.wiring.btn2 !== "2") return;
      player.interp.digitalIn["2"] = down ? 0 : 1;
      player.state.pressed = down;
      player.dirty = true;
    };
    btnCap.addEventListener("pointerdown", function (event) {
      event.preventDefault();
      /* 手指按下去要一直按着才算数：把这次指针接管过来，
         否则手指稍微划出键帽范围就被判成松手，按了个寂寞。 */
      try { btnCap.setPointerCapture(event.pointerId); } catch (error) { /* 忽略 */ }
      btnCap.setAttribute("data-pressed", "1");
      setBtn(true);
    });
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (type) {
      btnCap.addEventListener(type, function () {
        btnCap.setAttribute("data-pressed", "0");
        setBtn(false);
      });
    });
    btnCap.addEventListener("keydown", function (event) {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        setBtn(true);
      }
    });
    btnCap.addEventListener("keyup", function (event) {
      if (event.key === "Enter" || event.key === " ") setBtn(false);
    });
    btnCap.setAttribute("tabindex", "0");
    btnCap.setAttribute("role", "button");
    btnCap.setAttribute("aria-label", "按下这颗按键");
    /* 触屏上点哪儿都算「按一下」：面包板那层接收区把落在键帽上的
       落点转到这里，老实按下去再松开，跟鼠标点一样的效果。 */
    pressCap = function () {
      if (btnCap.getAttribute("data-pressed") === "1") return;
      btnCap.setAttribute("data-tap", "1");
      setBtn(true);
      setTimeout(function () {
        btnCap.setAttribute("data-tap", "0");
        setBtn(false);
      }, 140);
    };
  }

  if (window.HNYZ_BOARD && svg.querySelector("[data-pad-layer]")) {
    board = new window.HNYZ_BOARD.Board(svg, {
      hint: wireHint,
      onCapTap: function () { if (pressCap) pressCap(); },
      onChange: function (b) {
        player.setWiring(b.wiring());
        player.paint();
      }
    });
  }


  if (autoBtn) {
    autoBtn.addEventListener("click", function () {
      if (!board) return;
      board.set(SKETCHES[current].wire || []);
    });
  }
  if (clearBtn) {
    clearBtn.addEventListener("click", function () {
      if (!board) return;
      board.clear();
    });
  }

  /* ---------------------------------------------------------
     接线分享：把当前这桌线变成一段能贴给同桌的短码
     ---------------------------------------------------------
     没有后端。导出的是 board.wires 本身，还原时走 board.set()，
     跟点「照示例接好」是同一条路，所以还原出来的线和手接的一模一样。
     --------------------------------------------------------- */
  var shareBtn = root.querySelector("[data-wire-share]");
  var shareBox = root.querySelector("[data-wire-box]");
  var shareCode = root.querySelector("[data-wire-code]");
  var shareList = root.querySelector("[data-wire-list]");
  var shareListCopy = root.querySelector("[data-wire-list-copy]");
  var shareCopy = root.querySelector("[data-wire-copy]");
  var shareApply = root.querySelector("[data-wire-apply]");
  var shareNote = root.querySelector("[data-wire-note]");
  var share = window.HNYZ_WIRE_SHARE || null;

  function sayShare(text, state) {
    if (!shareNote) return;
    shareNote.textContent = text;
    if (state) shareNote.setAttribute("data-state", state);
    else shareNote.removeAttribute("data-state");
  }

  /* 当前接线 -> 码。板子上没线就清空输入框 */
  function syncShare() {
    if (!share || !shareCode) return;
    var code = board ? share.stringify(board.wires) : "";
    shareCode.value = code;
    if (shareList) {
      shareList.textContent = board ? share.describe(board.wires) : "";
    }
    if (!code) sayShare("现在一根线都没接。点两个焊盘连一根，这里就会出码。", "");
  }

  function openShare(on) {
    if (!shareBox || !shareBtn) return;
    shareBox.hidden = !on;
    shareBtn.setAttribute("aria-expanded", on ? "true" : "false");
    if (!on) return;
    syncShare();
    if (shareCode && shareCode.value) {
      shareCode.focus();
      shareCode.select();
    }
  }

  if (shareBtn) {
    shareBtn.addEventListener("click", function () {
      openShare(shareBox && shareBox.hidden);
    });
  }

  if (shareCopy) {
    shareCopy.addEventListener("click", function () {
      if (!shareCode) return;
      if (!shareCode.value) {
        sayShare("还没有线可以分享。先接两根试试。", "error");
        return;
      }
      /* navigator.clipboard 在非安全上下文和部分内核里没有；
         退了就用 select + execCommand，两条路都走不通就只选中让人自己复制 */
      var text = shareCode.value;
      shareCode.select();
      var done = function () {
        sayShare("复制好了。发给同桌，他贴进来点「还原」。", "ok");
      };
      var fail = function () {
        sayShare("这个浏览器不让直接写剪贴板，已经帮你选中了，自己按 Ctrl+C。", "");
      };
      if (window.navigator && window.navigator.clipboard && window.navigator.clipboard.writeText) {
        window.navigator.clipboard.writeText(text).then(done, fail);
        return;
      }
      try {
        if (document.execCommand("copy")) done();
        else fail();
      } catch (err) {
        fail();
      }
    });
  }

  if (shareListCopy) {
    shareListCopy.addEventListener("click", function () {
      if (!shareList || !shareList.textContent) {
        sayShare("还没有线可以列出来。先照着示例接两根。", "error");
        return;
      }
      /* 跟上面分享码一样的两条路：先试 clipboard，再退 execCommand */
      var text = shareList.textContent;
      var done = function () {
        sayShare("清单复制好了，直接粘到聊天框里就行。", "ok");
      };
      var fail = function () {
        sayShare("这个浏览器不让直接写剪贴板，已经帮你选中了，自己按 Ctrl+C。", "");
      };
      var mark = function () {
        try {
          var r = document.createRange();
          r.selectNodeContents(shareList);
          var sel = window.getSelection();
          if (sel) {
            sel.removeAllRanges();
            sel.addRange(r);
          }
        } catch (err) {
          /* 选不中也无所谓，复制已经成功了 */
        }
      };
      if (window.navigator && window.navigator.clipboard && window.navigator.clipboard.writeText) {
        window.navigator.clipboard.writeText(text).then(function () { mark(); done(); }, function () { mark(); fail(); });
        return;
      }
      mark();
      try {
        if (document.execCommand("copy")) done();
        else fail();
      } catch (err) {
        fail();
      }
    });
  }

  if (shareApply) {
    shareApply.addEventListener("click", function () {
      if (!shareCode || !board) return;
      if (!share) {
        sayShare("接线分享的脚本没加载，刷新一下再试。", "error");
        return;
      }
      var wires = share.parse(shareCode.value);
      if (!wires) {
        /* 人话提示，不说「解析失败」这种词 */
        sayShare("这段码看不懂。它应该长这样：HNYZ1.D:9-T:led9:a,D:GND1-T:led9:b", "error");
        return;
      }
      board.set(wires);
      sayShare("照这个样子接好了，一共 " + wires.length + " 根线。", "ok");
    });
  }

  /* 接完线、拔完线都刷新一次码；没打开面板就不动，省一次 DOM 写 */
  if (board && shareBox) {
    var onBoardChange = board.opt && board.opt.onChange;
    board.opt.onChange = function (b) {
      if (typeof onBoardChange === "function") onBoardChange(b);
      if (!shareBox.hidden) syncShare();
    };
  }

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
    if (board) board.set(sketch.wire || []);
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
    player.stop();
    var interp = new Interpreter({ serialMax: 200 });
    /* 先把外面已经按下的按键电平喂进去，否则第一遍 loop() 读到的是默认值 */
    if (player.wiring.btn2 === "2" && btnCap && btnCap.getAttribute("data-pressed") === "1") {
      interp.digitalIn["2"] = 0;
    }
    try {
      if (!interp.beginRun(ast)) throw new Error("没找到 loop()");
    } catch (err) {
      setStatus("运行出错：" + err.message, "error");
      return;
    }
    if (serialEl) serialEl.textContent = "（串口还没输出）";
    setStatus("运行中", "run");
    player.start(interp);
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
