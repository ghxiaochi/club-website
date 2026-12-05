/* =========================================================
   HNYZ · 衡南一中编程社 — zaco.html
   ---------------------------------------------------------
   这一页跑的是仓库里那份真的 zaco.ino，一个字没改：
     github.com/ghxiaochi/zaco-guess-number
   解释器在 js/sketch-core.js，跟 arduino.html 共用。

   「板子」在浏览器里，键盘就是串口：
     · 你打的数字塞进解释器的输入缓冲，再让它跑一轮 loop()
     · loop() 里 Serial.available()/parseInt() 把它读走
     · 解释器用虚拟时间推进，delay(1000) 不会真等一秒

   代码里那个 while(1) 不是死循环：它在等下一次按键。
   解释器把「等输入」当成挂起，记下卡在哪个节点，下次从那儿接着跑，
   所以每按一次键盘只会多挨一句数落，而不是把前面的判断重放一遍。
   ========================================================= */

(function () {
  "use strict";

  var root = document.querySelector("[data-zaco]");
  if (!root) return;

  var CORE = window.HNYZ_ARDUINO;
  if (!CORE || !CORE.tokenize || !CORE.parse || !CORE.Interpreter) {
    console.error("[zaco] 缺少 js/sketch-core.js，跳过");
    return;
  }

  /* ---------------------------------------------------------
     1. 仓库里那份代码（原样，连 ~~~ 和缩进都不动）
     --------------------------------------------------------- */
  var INO = [
    "int num = 0;",
    "int numint = 0;",
    "int cishu = 0;",
    "const int jihui = 10;",
    "",
    "int zaco = 0;",
    "",
    "void setup(){",
    "  Serial.begin(115200);",
    "  randomSeed(analogRead(0));",
    "  game();",
    "}",
    "void loop(){",
    "  if(Serial.available() > 0){",
    "    numint = Serial.parseInt();",
    "    if(numint == 0)return;",
    "    cishu++;",
    "    if(numint > num){",
    "      Serial.println(\"你牛大了\");",
    "      Serial.print(\"还有\");",
    "      Serial.print(jihui - cishu);",
    "      Serial.println(\"次机会哟~~~\");",
    "    }",
    "    else if(numint < num){",
    "      Serial.println(\"你牛小了\");",
    "      Serial.print(\"还有\");",
    "      Serial.print(jihui - cishu);",
    "      Serial.println(\"次机会哟~~~\");",
    "    }",
    "    else {",
    "      Serial.println(\"哇哦，恭喜你哦~~~\");",
    "      Serial.println(\"原来答案是\");",
    "      delay(1000);",
    "      Serial.println(\"3\");",
    "      delay(1000);",
    "      Serial.println(\"2\");",
    "      delay(1000);",
    "      Serial.println(\"1\");",
    "      delay(1000);",
    "      Serial.print(\"是\");",
    "      Serial.print(num);",
    "      Serial.println(\"哦~~~\");",
    "      delay(600);",
    "      Serial.println(\"再来一局吧~~~\");",
    "      game();",
    "      return;",
    "    }",
    "    if(cishu >= jihui){",
    "      Serial.println(\"机会用完了哦~~~\");",
    "      Serial.println(\"按est，再来一局吧\");",
    "      delay(700);",
    "      Serial.print(\"我是绝对不会告诉你答案是\");",
    "      Serial.print(num);",
    "      Serial.println(\"的哦~~~\");",
    "",
    "",
    "      while(1){",
    "        if(Serial.available() > 0){",
    "          zaco++; ",
    "          Serial.parseInt();",
    "",
    "          while(Serial.available() > 0) {Serial.read();}",
    "",
    "          for(int a = 0;a < zaco;a++){",
    "            Serial.println(\"zaco,不能再猜了哦~~~\"); ",
    "          }",
    "          delay(100);",
    "        }",
    "      }",
    "    }",
    "  }",
    "}",
    "void game(){",
    "  num = random(1,101);",
    "  cishu = 0; ",
    "  Serial.println(\"猜猜是1到100中的哪个呢~~~\");  ",
    "  Serial.println(\"只给你十次机会哟~~~\"); ",
    "}"
  ].join("\n");

  /* 源码抽屉里那一栏：直接把上面这份贴进去，免得两处不一致 */
  var srcBox = root.querySelector("[data-zaco-source]");
  if (srcBox) srcBox.textContent = INO;

  /* ---------------------------------------------------------
     2. 元素
     --------------------------------------------------------- */
  var logEl = root.querySelector("[data-zaco-log]");
  var formEl = root.querySelector("[data-zaco-form]");
  var inputEl = root.querySelector("[data-zaco-input]");
  var againEl = root.querySelector("[data-zaco-again]");
  var chipsEl = root.querySelector("[data-zaco-chips]");
  var chipsNoteEl = root.querySelector("[data-zaco-chips-note]");
  var guessesEl = root.querySelector("[data-zaco-guesses]");
  var statGuessEl = root.querySelector("[data-zaco-stat-guess]");
  var statRoundEl = root.querySelector("[data-zaco-stat-round]");
  var statBestEl = root.querySelector("[data-zaco-stat-best]");
  var statZacoEl = root.querySelector("[data-zaco-stat-zaco]");

  if (!logEl || !formEl || !inputEl) return;

  /* ---------------------------------------------------------
     3. 往屏幕上写字
     --------------------------------------------------------- */
  var painted = 0;   /* 已经画到 serial 的第几条 */
  var it = null;
  var ast = null;
  var guesses = [];
  var round = 0;
  var best = 0;
  var over = false;  /* 这一局没机会了（或已经猜中） */

  /* 这台机器说话的语气。认不出来的按普通输出处理，
     就算有人把代码改得面目全非也只是少点颜色，不会崩。 */
  function kindOf(text) {
    if (text.indexOf("zaco,不能再猜了") === 0) return "zaco";
    if (text.indexOf("机会用完了") === 0) return "zaco";
    if (text.indexOf("按est") === 0) return "zaco";
    if (text.indexOf("我是绝对不会告诉") === 0) return "zaco";
    if (text.indexOf("哇哦") === 0) return "big";
    if (text.indexOf("原来答案是") === 0) return "big";
    if (text.indexOf("再来一局吧") === 0) return "big";
    if (text.indexOf("是") === 0 && text.slice(-3) === "哦~~~") return "big";
    if (text.indexOf("你牛大") === 0) return "hint";
    if (text.indexOf("你牛小") === 0) return "hint";
    if (text.indexOf("还有") === 0 && text.indexOf("次机会") > 0) return "hint";
    if (text.indexOf("猜猜是") === 0) return "sys";
    if (text.indexOf("只给你十次") === 0) return "sys";
    return "";
  }

  function addLine(text, kind, echo) {
    var p = document.createElement("p");
    p.className = "zc__line" +
      (echo ? " zc__line--you" : "") +
      (!echo && kind ? " zc__line--" + kind : "");
    p.textContent = text;
    logEl.appendChild(p);
    return p;
  }

  /* 把 serial 里新增的几条画出来，返回这次新增的文本（用来判断发生了什么事） */
  function flush() {
    var lines = it ? it.serial : [];
    if (lines.length <= painted) return [];
    var fresh = lines.slice(painted);
    for (var i = 0; i < fresh.length; i += 1) {
      addLine(fresh[i], kindOf(fresh[i]), false);
    }
    painted = lines.length;
    logEl.scrollTop = logEl.scrollHeight;
    return fresh;
  }

  /* ---------------------------------------------------------
     4. 开局
     --------------------------------------------------------- */
  function boot() {
    var parsed;
    try {
      parsed = CORE.parse(CORE.tokenize(INO));
    } catch (err) {
      logEl.textContent = "";
      addLine("程序没能编译：" + err.message, "big", false);
      return false;
    }
    ast = parsed;
    it = new CORE.Interpreter({ serialMax: 400, input: "" });
    painted = 0;
    logEl.textContent = "";
    guesses = [];
    over = false;
    best = best; /* 保留历史最好成绩 */
    if (guessesEl) guessesEl.textContent = "";
    if (statGuessEl) statGuessEl.textContent = "0";
    root.dataset.state = "live";

    var hasLoop;
    try {
      hasLoop = it.boot(ast);
    } catch (err) {
      addLine("开工就出事了：" + err.message, "big", false);
      return false;
    }
    flush();
    round += 1;
    if (statRoundEl) statRoundEl.textContent = String(round);
    if (!hasLoop) addLine("（这段代码里没有 loop，跑完 setup 就结束了）", "sys", false);
    syncSide();
    return true;
  }

  /* 一次按键 = 一次 loop()。
     把还没被读走的那段输入接上新打的内容，游标拨回 0，
     免得 input 字符串每轮越攒越长。 */
  function submit(text) {
    if (!it) return;
    var rest = it.input ? it.input.slice(it.cursor) : "";
    it.input = rest + text;
    it.cursor = 0;

    var res;
    try {
      res = it.cycle();
    } catch (err) {
      addLine("跑的时候出错了：" + err.message, "big", false);
      logEl.scrollTop = logEl.scrollHeight;
      return;
    }

    /* 先记下这次猜的数，再统一看新增的输出 */
    var guess = parseInt(text, 10);
    var answer = it.vars.num;
    if (!isNaN(guess)) {
      guesses.push(guess);
      paintGuesses();
    }

    var fresh = flush();
    var joined = fresh.join("\n");

    if (joined.indexOf("哇哦，恭喜你哦") >= 0) {
      /* 猜中了：game() 已经重开一局，次数也归零了 */
      over = false;
      var used = guesses.length || it.vars.cishu;
      if (!best || used < best) {
        best = used;
        if (statBestEl) statBestEl.textContent = best + " 次";
      }
      guesses = [];
      if (guessesEl) guessesEl.textContent = "";
      if (statGuessEl) statGuessEl.textContent = "0";
      root.dataset.state = "live";
    } else if (joined.indexOf("机会用完了") >= 0) {
      over = true;
      root.dataset.state = "over";
    } else if (over) {
      /* 已经在 while(1) 的耍赖模式里，每按一次就多一句 */
      root.dataset.state = "over";
    } else {
      root.dataset.state = res && res.stopped ? "live" : "live";
    }

    /* 进 while(1) 之后它自己会数 zaco，侧栏跟着它 */
    if (statZacoEl) statZacoEl.textContent = String(it.vars.zaco || 0);
    paintChips();
  }

  /* 侧栏那一排十个格子 */
  function paintChips() {
    if (!chipsEl) return;
    var total = (it && it.vars.jihui) || 10;
    var used = (it && it.vars.cishu) || 0;
    if (chipsEl.children.length !== total) {
      chipsEl.textContent = "";
      for (var i = 0; i < total; i += 1) {
        var s = document.createElement("i");
        s.className = "zc__chip";
        chipsEl.appendChild(s);
      }
    }
    for (var j = 0; j < chipsEl.children.length; j += 1) {
      chipsEl.children[j].setAttribute("data-used", j < used ? "1" : "0");
    }
    if (chipsNoteEl) {
      chipsNoteEl.textContent = over
        ? "机会用完了 —— 它开始耍赖了"
        : "还剩 " + Math.max(0, total - used) + " 次";
    }
  }

  /* 猜过的数：偏大偏小用颜色区分 */
  function paintGuesses() {
    if (!guessesEl) return;
    var answer = it ? it.vars.num : 0;
    guessesEl.textContent = "";
    for (var i = 0; i < guesses.length; i += 1) {
      var value = guesses[i];
      var tag = document.createElement("span");
      tag.className = "zc__guess";
      tag.setAttribute("data-hi", value > answer ? "1" : value < answer ? "0" : "2");
      tag.textContent = String(value);
      guessesEl.appendChild(tag);
    }
    if (statGuessEl) statGuessEl.textContent = String(guesses.length);
  }

  function syncSide() {
    paintChips();
    if (statZacoEl) statZacoEl.textContent = String((it && it.vars.zaco) || 0);
  }

  /* ---------------------------------------------------------
     5. 交互
     --------------------------------------------------------- */
  formEl.addEventListener("submit", function (event) {
    event.preventDefault();
    if (!it) return;
    var raw = String(inputEl.value || "").trim();
    if (!raw) return;
    addLine(raw, "", true);
    logEl.scrollTop = logEl.scrollHeight;
    inputEl.value = "";
    if (!/^-?\d+$/.test(raw)) {
      addLine("（这不是整数，Serial.parseInt() 会读成 0，代码里直接 return 了）", "sys", false);
      logEl.scrollTop = logEl.scrollHeight;
      inputEl.focus();
      return;
    }
    submit(raw + "\n");
    inputEl.focus();
  });

  /* 「再来一局」：世界清空，代码重跑一遍 setup */
  if (againEl) {
    againEl.addEventListener("click", function () {
      boot();
      inputEl.focus();
    });
  }

  /* 手机键盘上的「换行」等于发送 */
  inputEl.addEventListener("keydown", function (event) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (formEl.requestSubmit) formEl.requestSubmit();
    else formEl.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
  });

  /* 切到别的标签页就别攒键了，回来清掉缓冲 */
  document.addEventListener("visibilitychange", function () {
    if (document.hidden || !it) return;
    it.input = "";
    it.cursor = 0;
  });

  boot();
  if (inputEl.focus) {
    try { inputEl.focus({ preventScroll: true }); } catch (e) { /* 老内核 */ }
  }
})();
