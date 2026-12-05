/* =========================================================
   HNYZ · 街机厅（arcade.html）
   ---------------------------------------------------------
   一个真能跑的横版跳跃：跑、跳、踩怪、顶方块、钻水管。

   · 像素素材来自 Kenney 的 Pixel Platformer（CC0），
     放在 images/arcade/，许可证随图一起提交。
   · 关卡是代码里用几张表拼出来的，不读外部数据，
     改关卡只动下面的 LEVEL 常量。
   · 9 个问号方块对应首页的 9 个板块；3 根水管通往
     另外三个试玩页。撞开方块只是弹面板，不打断游戏。
   · 整个模块自己管生命周期：页面不可见就暂停，
     没有画布或图片加载失败就整体退出，页面上不会留半截残骸。
   ========================================================= */

(() => {
  "use strict";

  const stage = document.querySelector("[data-arcade]");
  const canvas = document.querySelector("[data-arcade-canvas]");
  if (!stage || !canvas) return;

  /* ---------------------------------------------------------
     0. 基础常量
     --------------------------------------------------------- */
  const TILE = 18;
  const VIEW_W = 576;
  const VIEW_H = 324;
  const GROUND_ROW = 15;
  const ROWS = 18;

  /* 手感：这三个数决定跳起来像不像那么回事，别随手改。
     实测这套值跳起来 4.3 格高、滞空 0.80 秒、水平 110px，
     正好够跨过 4 格宽的坑（72px），也够把头顶进第 10、11 行的砖块，
     但站不上第 10 行——所以浮空台统一放在第 12 行。 */
  const SPEED = 138;
  const JUMP = -390;
  const GRAVITY = 980;
  const FALL_MAX = 460;
  const COYOTE = 0.09;
  const BUFFER = 0.12;
  const STOMP_BOUNCE = -250;

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const lite2 = document.documentElement.dataset.lite === "2";

  const sfx = () => window.HNYZ_SFX || { play() {}, stop() {} };
  const sound = (name) => {
    try {
      sfx().play(name, { volume: 0.24 });
    } catch (error) { /* 音效坏了不该影响操作 */ }
  };

  /* ---------------------------------------------------------
     1. 关卡
     ---------------------------------------------------------
     x 都用格坐标。地面在第 15 行，下面两行是土。
     坑是一段没有地面的 x 区间，掉下去算失误一次。
     --------------------------------------------------------- */
  const LEVEL = {
    cols: 168,
    pits: [[29, 32], [61, 64], [94, 97], [128, 131]],

    /* 悬空砖块：B 是砖、? 是问号方块。
       实测过的可撞高度：站在地面起跳，头顶最高到第 10 行，
       所以砖块只放 10 / 11 两行，再高就撞不到了。 */
    bricks: [
      [11, 10, "?"],
      [11, 18, "B"], [11, 19, "?"], [11, 20, "B"], [11, 21, "?"], [11, 22, "B"],
      [10, 50, "B"], [10, 51, "B"], [10, 52, "?"], [10, 53, "B"], [10, 54, "B"], [10, 55, "B"],
      [11, 71, "?"],
      [11, 75, "B"], [11, 76, "?"], [11, 77, "?"], [11, 78, "B"],
      [10, 103, "B"], [10, 104, "B"], [10, 105, "?"], [10, 106, "B"], [10, 107, "B"],
      [11, 112, "?"],
      [11, 119, "B"], [11, 120, "?"], [11, 121, "B"]
    ],

    /* 跨坑用的浮空砖台：只放第 12 行。
       从地面起跳，脚底最低到 208px，而第 12 行台面在 216px，
       正好落得上去；再高一行就只能是撞一下、站不住。 */
    floats: [
      [12, 35, 38], [12, 66, 68], [12, 99, 102], [12, 133, 135], [12, 146, 149]
    ],

    coins: [
      [9, 19], [9, 20], [9, 21],
      [12, 35], [12, 36], [12, 37], [12, 38],
      [9, 52], [9, 53],
      [11, 66], [11, 67], [11, 68],
      [9, 105], [9, 106],
      [11, 99], [11, 100], [11, 101],
      [11, 133], [11, 134], [11, 135],
      [12, 146], [12, 147], [12, 148]
    ],

    walkers: [24, 25, 45, 57, 80, 81, 90, 108, 124, 142, 143],
    flyers: [[38, 9], [67, 8], [101, 9], [120, 8], [152, 9]],

    /* 水管：x, 通往哪，面板里显示什么 */
    pipes: [
      [44, "arduino.html", "Arduino 仿真器", "点这里进去，拿一块真能接线的板子。"],
      [86, "zaco.html", "杂鱼猜数字", "zaco.ino 那个程序的原文，跑在浏览器里。"],
      [150, "drawfunc.html", "描点画函数", "圆屏预览，显函数、极坐标、参数方程都能画。"]
    ],

    flagX: 162
  };

  /* 9 个问号方块的内容，顺序与关卡里的位置一致 */
  const CONTENT = [
    {
      tag: "HOME // 00",
      title: "衡南一中编程社",
      text: "把想法写成代码的地方。主线是 Arduino 硬件：从点亮第一颗 LED 开始，学会接线、写程序、查问题。",
      href: "index.html#top",
      label: "回首页看看"
    },
    {
      tag: "ABOUT // 01",
      title: "关于社团",
      text: "一个把好奇心变成作品的地方。我们做真东西：校园小工具、硬件程序，或者纯粹好玩的装置。做完比完美重要。",
      href: "index.html#about",
      label: "读第一节"
    },
    {
      tag: "DOING // 02",
      title: "我们做什么",
      text: "写程序、接电路、做结构、写文档、拍照片，都算参与。会多少都能找到自己的位置。",
      href: "index.html#what-we-do",
      label: "看看五个方向"
    },
    {
      tag: "PROJECTS // 03",
      title: "从仓库里长出来的作品",
      text: "这些仓库的描述、语言和 star 都直接从 GitHub 读，每天早上自动更新一次。",
      href: "index.html#projects",
      label: "看项目卡片"
    },
    {
      tag: "SCHEDULE // 04",
      title: "每周两次 每次一小时",
      text: "一次讲一个小主题、讲完就结对动手；一次带来自己的项目、集中解决问题。考试周会减量。",
      href: "index.html#schedule",
      label: "看活动安排"
    },
    {
      tag: "WALL // 05",
      title: "墙上的学习入口",
      text: "不知道从哪开始就点这些链接。C++ 语法、ESP32、Arduino 官方文档，都在这儿。",
      href: "index.html#wall",
      label: "去资源墙"
    },
    {
      tag: "FAQ // 06",
      title: "加入之前你可能想知道",
      text: "零基础可以加入吗？需要自己带电脑吗？答案都写在 FAQ 里，看完还有问题就在群里问。",
      href: "index.html#faq",
      label: "看常见问题"
    },
    {
      tag: "GUESTBOOK // 07",
      title: "留一句话给下一个人看",
      text: "留言用 GitHub 账号发表，存在仓库的 Discussions 里。不设匿名，也没有第三方服务器。",
      href: "index.html#guestbook",
      label: "去留言板"
    },
    {
      tag: "JOIN // 08",
      title: "下一次活动 来坐坐",
      text: "不限年级和班级，零基础也欢迎。先进群看看大家在做什么，再决定要不要一起做点什么。",
      href: "index.html#join",
      label: "看怎么加入"
    }
  ];

  /* ---------------------------------------------------------
     2. 碰撞世界
     --------------------------------------------------------- */
  const solid = [];
  const blocks = [];
  const coins = [];
  const enemies = [];
  const pipes = [];

  function isPit(x) {
    for (let i = 0; i < LEVEL.pits.length; i += 1) {
      const p = LEVEL.pits[i];
      if (x >= p[0] && x <= p[1]) return true;
    }
    return false;
  }

  function setSolid(x, y) {
    if (x < 0 || x >= LEVEL.cols || y < 0 || y >= ROWS) return;
    solid[y * LEVEL.cols + x] = 1;
  }

  function isSolid(x, y) {
    if (x < 0 || x >= LEVEL.cols) return true;
    if (y < 0) return false;
    if (y >= ROWS) return false;
    return solid[y * LEVEL.cols + x] === 1;
  }

  (function build() {
    for (let x = 0; x < LEVEL.cols; x += 1) {
      if (isPit(x)) continue;
      setSolid(x, GROUND_ROW);
      for (let y = GROUND_ROW + 1; y < ROWS; y += 1) setSolid(x, y);
    }

    LEVEL.floats.forEach((row) => {
      for (let x = row[1]; x <= row[2]; x += 1) {
        setSolid(x, row[0]);
        blocks.push({ x, y: row[0], kind: "B", used: false, bump: 0, content: -1 });
      }
    });

    let contentIndex = 0;
    LEVEL.bricks.forEach((row) => {
      setSolid(row[1], row[0]);
      const isQ = row[2] === "?";
      blocks.push({
        x: row[1],
        y: row[0],
        kind: isQ ? "?" : "B",
        used: false,
        bump: 0,
        content: isQ && contentIndex < CONTENT.length ? contentIndex++ : -1
      });
    });

    LEVEL.coins.forEach((c) => {
      coins.push({ x: c[1] * TILE + 3, y: c[0] * TILE + 3, got: false, t: Math.random() * 6 });
    });

    LEVEL.walkers.forEach((x) => {
      enemies.push({
        type: "walk",
        x: x * TILE + 3,
        y: GROUND_ROW * TILE - 20,
        w: 20,
        h: 20,
        dir: -1,
        alive: true,
        t: 0
      });
    });

    LEVEL.flyers.forEach((f) => {
      enemies.push({
        type: "fly",
        x: f[0] * TILE,
        y: f[1] * TILE,
        homeY: f[1] * TILE,
        w: 22,
        h: 22,
        dir: -1,
        alive: true,
        t: Math.random() * 6
      });
    });

    LEVEL.pipes.forEach((p) => {
      pipes.push({ x: p[0] * TILE, top: GROUND_ROW * TILE - TILE * 2, w: TILE * 2, href: p[1], title: p[2], text: p[3] });
    });
  })();

  /* ---------------------------------------------------------
     3. 玩家与相机
     --------------------------------------------------------- */
  const player = {
    x: 2 * TILE,
    y: GROUND_ROW * TILE - 24,
    w: 14,
    h: 24,
    vx: 0,
    vy: 0,
    dir: 1,
    onGround: false,
    coyote: 0,
    buffer: 0,
    hurt: 0,
    invuln: 0,
    lives: 3,
    coins: 0,
    dead: false
  };

  const camera = { x: 0 };

  /* ---------------------------------------------------------
     4. 图集
     --------------------------------------------------------- */
  const sheet = { tiles: null, chars: null };
  const T = { GROUND: 0, DIRT: 4, BRICK: 12, Q: 10, QUSED: 9, COIN: 151, HEART: 44, HEART_HALF: 45, HEART_EMPTY: 46 };
  const C = { PLAYER: 0, WALK_A: 4, WALK_B: 5, FLY: 9 };

  let ready = false;
  let failed = false;

  function loadImage(src) {
    return new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  Promise.all([loadImage("images/arcade/tiles.png"), loadImage("images/arcade/chars.png")])
    .then((list) => {
      if (!list[0] || !list[1]) {
        failed = true;
        stage.classList.add("arcade--failed");
        return;
      }
      sheet.tiles = list[0];
      sheet.chars = list[1];
      coinBox = tileIndex(sheet.tiles, T.COIN, TILE);
      groundStrip = bakeGroundStrip();
      ready = true;
      stage.classList.add("arcade--ready");
      requestAnimationFrame(frame);
    });

  /* 金币的源矩形是固定的，算一次就够；之前每帧每枚都重算一遍 */
  let coinBox = [0, 0];

  function tileIndex(img, index, cell) {
    const cols = Math.floor(img.width / cell);
    return [(index % cols) * cell, Math.floor(index / cols) * cell];
  }

  function drawTile(index, dx, dy, scale) {
    const box = tileIndex(sheet.tiles, index, TILE);
    ctx.drawImage(sheet.tiles, box[0], box[1], TILE, TILE, dx, dy, TILE * (scale || 1), TILE * (scale || 1));
  }

  function drawChar(index, dx, dy, flip) {
    const cell = 24;
    const box = tileIndex(sheet.chars, index, cell);
    if (flip) {
      ctx.save();
      ctx.translate(dx + cell, dy);
      ctx.scale(-1, 1);
      ctx.drawImage(sheet.chars, box[0], box[1], cell, cell, 0, 0, cell, cell);
      ctx.restore();
    } else {
      ctx.drawImage(sheet.chars, box[0], box[1], cell, cell, dx, dy, cell, cell);
    }
  }

  const ctx = canvas.getContext("2d");
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  ctx.imageSmoothingEnabled = false;

  /* ---------------------------------------------------------
     5. 输入
     --------------------------------------------------------- */
  const keys = { left: false, right: false, jump: false };

  function setKey(name, on) {
    if (keys[name] === on) return;
    keys[name] = on;
    if (name === "jump" && on) player.buffer = BUFFER;
  }

  const KEYMAP = {
    ArrowLeft: "left", KeyA: "left",
    ArrowRight: "right", KeyD: "right",
    ArrowUp: "jump", KeyW: "jump", Space: "jump"
  };

  window.addEventListener("keydown", (event) => {
    const name = KEYMAP[event.code];
    if (!name) return;
    /* 只在焦点落在画布或游戏区内时抢键，别把整页的滚动弄坏 */
    if (!stage.contains(document.activeElement) && document.activeElement !== document.body) return;
    event.preventDefault();
    setKey(name, true);
  }, { passive: false });

  window.addEventListener("keyup", (event) => {
    const name = KEYMAP[event.code];
    if (!name) return;
    setKey(name, false);
  });

  canvas.addEventListener("pointerdown", () => {
    canvas.focus({ preventScroll: true });
  });

  document.querySelectorAll("[data-arcade-key]").forEach((button) => {
    const name = button.dataset.arcadeKey;
    const down = (event) => {
      event.preventDefault();
      button.setPointerCapture && event.pointerId !== undefined && button.setPointerCapture(event.pointerId);
      setKey(name, true);
      button.classList.add("is-down");
    };
    const up = () => {
      setKey(name, false);
      button.classList.remove("is-down");
    };
    button.addEventListener("pointerdown", down, { passive: false });
    button.addEventListener("pointerup", up);
    button.addEventListener("pointercancel", up);
    button.addEventListener("pointerleave", up);
  });

  /* ---------------------------------------------------------
     6. 面板
     --------------------------------------------------------- */
  const panel = document.querySelector("[data-arcade-panel]");
  const panelTag = document.querySelector("[data-arcade-panel-tag]");
  const panelTitle = document.querySelector("[data-arcade-panel-title]");
  const panelText = document.querySelector("[data-arcade-panel-text]");
  const panelGo = document.querySelector("[data-arcade-panel-go]");
  const live = document.querySelector("[data-arcade-live]");
  let lastFocus = null;

  function announce(text) {
    if (live) live.textContent = text;
  }

  function openPanel(tag, title, text, href, label) {
    if (!panel) return;
    lastFocus = document.activeElement;
    panelTag.textContent = tag;
    panelTitle.textContent = title;
    panelText.textContent = text;
    panelGo.textContent = label;
    panelGo.href = href;
    panel.hidden = false;
    paused = true;
    announce(title + "。" + text);
    const close = panel.querySelector("[data-arcade-panel-close]");
    if (close) close.focus({ preventScroll: true });
  }

  function closePanel() {
    if (!panel || panel.hidden) return;
    panel.hidden = true;
    paused = false;
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    else canvas.focus({ preventScroll: true });
  }

  document.querySelectorAll("[data-arcade-panel-close]").forEach((button) => {
    button.addEventListener("click", closePanel);
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && panel && !panel.hidden) closePanel();
  });

  /* ---------------------------------------------------------
     7. 主循环
     --------------------------------------------------------- */
  let paused = false;
  let last = 0;
  let elapsed = 0;

  function resetPlayer(full) {
    player.x = 2 * TILE;
    player.y = GROUND_ROW * TILE - player.h;
    player.vx = 0;
    player.vy = 0;
    player.onGround = true;
    player.hurt = 0;
    player.invuln = full ? 1.4 : 0;
    player.dead = false;
  }

  function hurtPlayer() {
    if (player.invuln > 0 || player.dead) return;
    player.lives -= 1;
    player.hurt = 0.5;
    sound("locked");
    announce(player.lives > 0 ? "被撞了一下，还剩 " + player.lives + " 条命。" : "没命了，回到起点。");
    if (player.lives <= 0) {
      player.lives = 3;
      player.coins = 0;
      coins.forEach((c) => { c.got = false; });
      enemies.forEach((e) => { e.alive = true; });
      blocks.forEach((b) => { if (b.kind === "?") { b.used = false; } });
      resetPlayer(true);
      return;
    }
    player.invuln = 1.1;
    player.vy = -160;
  }

  function step(dt) {
    elapsed += dt;

    /* --- 水平 --- */
    const left = keys.left ? 1 : 0;
    const right = keys.right ? 1 : 0;
    const want = right - left;
    if (want !== 0) player.dir = want;
    const target = want * SPEED;
    const accel = player.onGround ? 1400 : 900;
    if (player.vx < target) player.vx = Math.min(target, player.vx + accel * dt);
    else if (player.vx > target) player.vx = Math.max(target, player.vx - accel * dt);

    /* --- 跳 --- */
    if (player.buffer > 0) player.buffer -= dt;
    if (player.coyote > 0) player.coyote -= dt;
    if (player.buffer > 0 && (player.onGround || player.coyote > 0)) {
      player.vy = JUMP;
      player.onGround = false;
      player.coyote = 0;
      player.buffer = 0;
      sound("jump");
    }
    if (!keys.jump && player.vy < 0) player.vy += GRAVITY * 1.6 * dt;

    player.vy = Math.min(FALL_MAX, player.vy + GRAVITY * dt);

    /* --- 移动：先横后竖，分开解算 --- */
    player.x += player.vx * dt;
    resolveX();
    const wasGround = player.onGround;
    player.onGround = false;
    player.y += player.vy * dt;
    resolveY(wasGround);

    if (player.invuln > 0) player.invuln -= dt;
    if (player.hurt > 0) player.hurt -= dt;

    /* --- 掉坑 --- */
    if (player.y > VIEW_H + 40) {
      sound("locked");
      if (player.lives > 1) {
        player.lives -= 1;
        announce("掉下去了，还剩 " + player.lives + " 条命。");
        resetPlayer(false);
      } else {
        player.lives = 3;
        player.coins = 0;
        coins.forEach((c) => { c.got = false; });
        enemies.forEach((e) => { e.alive = true; });
        resetPlayer(true);
        announce("掉下去了。回到起点，重来一次。");
      }
    }

    /* --- 金币 --- */
    coins.forEach((c) => {
      if (c.got) return;
      c.t += dt * 5;
      scratch.x = c.x; scratch.y = c.y; scratch.w = 12; scratch.h = 12;
      if (hit(player, scratch)) {
        c.got = true;
        player.coins += 1;
        sound("view");
      }
    });

    /* --- 敌人 --- */
    enemies.forEach((e) => {
      if (!e.alive) return;
      e.t += dt;
      if (e.type === "walk") {
        e.x += e.dir * 34 * dt;
        const footY = e.y + e.h + 2;
        const aheadX = e.dir > 0 ? e.x + e.w + 1 : e.x - 1;
        const wallAhead = isSolid(Math.floor(aheadX / TILE), Math.floor((e.y + e.h * 0.5) / TILE));
        const floorAhead = isSolid(Math.floor(aheadX / TILE), Math.floor(footY / TILE));
        if (wallAhead || !floorAhead) e.dir *= -1;
      } else {
        e.x += e.dir * 40 * dt;
        e.y = e.homeY + Math.sin(e.t * 2) * 16;
        if (e.x < 0 || e.x > LEVEL.cols * TILE - e.w) e.dir *= -1;
      }

      if (player.dead) return;
      if (hit(player, e)) {
        const stomp = player.vy > 0 && player.y + player.h - player.vy * dt <= e.y + 8;
        if (stomp) {
          e.alive = false;
          player.vy = STOMP_BOUNCE;
          sound("click");
          announce("踩掉了一只。");
        } else {
          hurtPlayer();
        }
      }
    });

    /* --- 水管 --- */
    pipes.forEach((p) => {
      scratch.x = p.x + 4; scratch.y = p.top; scratch.w = p.w - 8; scratch.h = TILE * 2;
      if (hit(player, scratch)) {
        if (!p.armed) {
          p.armed = true;
          openPanel("WARP // 传送", p.title, p.text, p.href, "走进去");
          sound("back");
        }
      } else {
        p.armed = false;
      }
    });

    /* --- 问号方块 --- */
    blocks.forEach((b) => {
      if (b.bump > 0) b.bump = Math.max(0, b.bump - dt * 4);
    });

    /* --- 终点 --- */
    if (player.x > LEVEL.flagX * TILE && !player.dead) {
      player.dead = true;
      sound("view");
      openPanel(
        "CLEAR // 通关",
        "你跑完了这 168 格",
        "金币 " + player.coins + " 枚。真正的站点在首页，游戏只是它的一个入口。",
        "index.html",
        "回首页"
      );
    }

    /* --- 相机 --- */
    const targetCam = player.x + player.w / 2 - VIEW_W * 0.42;
    const maxCam = LEVEL.cols * TILE - VIEW_W;
    camera.x += (Math.max(0, Math.min(maxCam, targetCam)) - camera.x) * Math.min(1, dt * 8);
  }

  function hit(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  /* 每帧都要拿金币和水管跟玩家比一次碰撞。复用同一个临时对象，
     免得一秒钟抛出上千个短命对象让 GC 跟着忙。 */
  const scratch = { x: 0, y: 0, w: 0, h: 0 };

  function resolveX() {
    const top = Math.floor(player.y / TILE);
    const bottom = Math.floor((player.y + player.h - 1) / TILE);
    if (player.vx > 0) {
      const col = Math.floor((player.x + player.w - 1) / TILE);
      for (let y = top; y <= bottom; y += 1) {
        if (isSolid(col, y)) {
          player.x = col * TILE - player.w;
          player.vx = 0;
          break;
        }
      }
    } else if (player.vx < 0) {
      const col = Math.floor(player.x / TILE);
      for (let y = top; y <= bottom; y += 1) {
        if (isSolid(col, y)) {
          player.x = (col + 1) * TILE;
          player.vx = 0;
          break;
        }
      }
    }
    if (player.x < 0) {
      player.x = 0;
      player.vx = 0;
    }
  }

  function resolveY(wasGround) {
    const left = Math.floor(player.x / TILE);
    const right = Math.floor((player.x + player.w - 1) / TILE);

    if (player.vy > 0) {
      const row = Math.floor((player.y + player.h) / TILE);
      for (let x = left; x <= right; x += 1) {
        if (isSolid(x, row)) {
          player.y = row * TILE - player.h;
          player.vy = 0;
          player.onGround = true;
          break;
        }
      }
    } else if (player.vy < 0) {
      const row = Math.floor(player.y / TILE);
      for (let x = left; x <= right; x += 1) {
        if (isSolid(x, row)) {
          player.y = (row + 1) * TILE;
          player.vy = 0;
          bumpBlock(x, row);
          break;
        }
      }
    }

    if (player.onGround) {
      player.coyote = COYOTE;
    } else if (wasGround) {
      player.coyote = COYOTE;
    }
  }

  function bumpBlock(x, row) {
    for (let i = 0; i < blocks.length; i += 1) {
      const b = blocks[i];
      if (b.x !== x || b.y !== row) continue;
      b.bump = 1;
      if (b.used) {
        sound("click");
        return;
      }
      if (b.content >= 0) {
        b.used = true;
        b.kind = "?";
        const item = CONTENT[b.content];
        sound("click");
        openPanel(item.tag, item.title, item.text, item.href, item.label);
      } else {
        b.used = true;
        player.coins += 1;
        sound("view");
      }
      return;
    }
  }

  /* ---------------------------------------------------------
     8. 绘制
     --------------------------------------------------------- */
  function drawBackground() {
    ctx.fillStyle = "#dff6f5";
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    /* 远景三层，视差各不相同 */
    const layers = [
      { color: "rgba(190, 222, 241, 0.55)", speed: 0.15, y: GROUND_ROW * TILE - 54, h: 54 },
      { color: "rgba(160, 205, 232, 0.5)", speed: 0.3, y: GROUND_ROW * TILE - 34, h: 34 }
    ];
    layers.forEach((layer) => {
      const offset = -camera.x * layer.speed;
      ctx.fillStyle = layer.color;
      for (let i = -1; i < 14; i += 1) {
        const bx = Math.floor(offset / 96 + i) * 96;
        ctx.fillRect(bx, layer.y, 64, layer.h);
      }
    });

    /* 云 */
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    const cloudOffset = -camera.x * 0.12;
    for (let i = 0; i < 8; i += 1) {
      const bx = Math.floor(cloudOffset / 180 + i) * 180;
      const by = 26 + (i % 3) * 22;
      ctx.fillRect(bx, by, 42, 10);
      ctx.fillRect(bx + 8, by - 7, 26, 8);
    }
  }

  /* 地面是整片重复的，只有「这一列有没有地」在变。
     启动时把每列的地面行数算好，绘制时就不用每帧跑一遍 isSolid。 */
  const groundDepth = new Array(LEVEL.cols);
  const groundTop = new Array(LEVEL.cols);
  (function bakeGround() {
    for (let x = 0; x < LEVEL.cols; x += 1) {
      let n = 0;
      for (let y = GROUND_ROW; y < ROWS; y += 1) {
        if (isSolid(x, y)) n += 1;
        else break;
      }
      groundDepth[x] = n;
      groundTop[x] = n ? GROUND_ROW : -1;
    }
  })();

  /* 地面整条预渲染成一张离屏画布：3024×54 的小图，一帧只画一次。
     之前是每列每行各 drawImage 一次，光是地面一帧就要一百来次调用。 */
  let groundStrip = null;

  function bakeGroundStrip() {
    const strip = document.createElement("canvas");
    strip.width = LEVEL.cols * TILE;
    strip.height = (ROWS - GROUND_ROW) * TILE;
    const g = strip.getContext("2d");
    if (!g) return null;
    g.imageSmoothingEnabled = false;
    for (let x = 0; x < LEVEL.cols; x += 1) {
      const depth = groundDepth[x];
      if (!depth) continue;
      const box = tileIndex(sheet.tiles, T.GROUND, TILE);
      g.drawImage(sheet.tiles, box[0], box[1], TILE, TILE, x * TILE, 0, TILE, TILE);
      const dirt = tileIndex(sheet.tiles, T.DIRT, TILE);
      for (let i = 1; i < depth; i += 1) {
        g.drawImage(sheet.tiles, dirt[0], dirt[1], TILE, TILE, x * TILE, i * TILE, TILE, TILE);
      }
    }
    return strip;
  }

  function drawWorld() {
    const startCol = Math.max(0, Math.floor(camera.x / TILE) - 1);
    const endCol = Math.min(LEVEL.cols - 1, Math.ceil((camera.x + VIEW_W) / TILE) + 1);

    if (groundStrip) {
      const sx = startCol * TILE;
      const sw = Math.min(groundStrip.width - sx, (endCol - startCol + 3) * TILE);
      if (sw > 0) {
        ctx.drawImage(groundStrip, sx, 0, sw, groundStrip.height,
          sx - camera.x, GROUND_ROW * TILE, sw, groundStrip.height);
      }
    } else {
      /* 离屏画布建不出来（极少数环境）就退回逐格画 */
      for (let x = startCol; x <= endCol; x += 1) {
        const depth = groundDepth[x];
        if (!depth) continue;
        const dx = Math.round(x * TILE - camera.x);
        drawTile(T.GROUND, dx, GROUND_ROW * TILE);
        for (let i = 1; i < depth; i += 1) drawTile(T.DIRT, dx, (GROUND_ROW + i) * TILE);
      }
    }

    const calm = reduce.matches;
    blocks.forEach((b) => {
      const sx = Math.round(b.x * TILE - camera.x);
      if (sx < -TILE || sx > VIEW_W) return;
      /* 减少动效时方块被顶起来也不再弹一下 */
      const lift = calm ? 0 : b.bump * 6;
      const index = b.kind === "?" ? (b.used ? T.QUSED : T.Q) : T.BRICK;
      drawTile(index, sx, b.y * TILE - lift);
    });

    coins.forEach((c) => {
      if (c.got) return;
      const sx = Math.round(c.x - camera.x);
      if (sx < -TILE || sx > VIEW_W) return;
      const wobble = calm ? 1 : Math.abs(Math.cos(c.t));
      ctx.save();
      ctx.translate(sx + 6, c.y + 6);
      ctx.scale(0.35 + wobble * 0.65, 1);
      ctx.drawImage(sheet.tiles, coinBox[0], coinBox[1], TILE, TILE, -9, -9, TILE, TILE);
      ctx.restore();
    });

    pipes.forEach((p) => {
      const sx = Math.round(p.x - camera.x);
      if (sx < -p.w || sx > VIEW_W) return;
      drawPipe(sx, p.top, p.w, GROUND_ROW * TILE - p.top);
    });

    /* 终点旗杆 */
    const flagX = Math.round(LEVEL.flagX * TILE - camera.x);
    if (flagX > -40 && flagX < VIEW_W + 40) {
      ctx.fillStyle = "#6f3e43";
      ctx.fillRect(flagX, 96, 3, GROUND_ROW * TILE - 96);
      ctx.fillStyle = "#f4b41b";
      ctx.fillRect(flagX - 24, 100, 24, 16);
      ctx.fillStyle = "#cb815e";
      ctx.fillRect(flagX - 20, 104, 16, 3);
    }

    enemies.forEach((e) => {
      if (!e.alive) return;
      const sx = Math.round(e.x - camera.x);
      if (sx < -40 || sx > VIEW_W + 40) return;
      if (e.type === "walk") {
        const frame = Math.floor(e.t * 4) % 2 === 0 ? C.WALK_A : C.WALK_B;
        drawChar(frame, sx - 2, e.y - 2, e.dir > 0);
      } else {
        drawChar(C.FLY, sx - 1, e.y - 1, e.dir > 0);
      }
    });

    /* 玩家：受击闪烁，跳跃时轻微压扁 */
    const blink = player.invuln > 0 && Math.floor(elapsed * 16) % 2 === 0;
    if (!blink) {
      const sx = Math.round(player.x - camera.x) - 5;
      const sy = Math.round(player.y) - 0;
      drawChar(C.PLAYER, sx, sy, player.dir < 0);
    }
  }

  /* 水管是画出来的：图集里没有正对镜头的立管，
     照着同一套配色自己拼一个，边缘硬、无圆角。 */
  function drawPipe(x, y, w, h) {
    const NAVY = "#434a5f";
    const BODY = "#2cc5f6";
    const LITE = "#8cdefa";

    ctx.fillStyle = BODY;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = LITE;
    ctx.fillRect(x + 3, y, 4, h);

    ctx.fillStyle = NAVY;
    ctx.fillRect(x, y, 2, h);
    ctx.fillRect(x + w - 2, y, 2, h);
    ctx.fillRect(x - 2, y, w + 4, 3);
    ctx.fillRect(x - 2, y + TILE - 3, w + 4, 3);
    ctx.fillStyle = LITE;
    ctx.fillRect(x + 3, y + 3, 4, TILE - 6);
    ctx.fillStyle = NAVY;
    ctx.fillRect(x, y + TILE, 2, h - TILE);
    ctx.fillRect(x + w - 2, y + TILE, 2, h - TILE);
  }

  function drawHud() {
    const hearts = [T.HEART, T.HEART_HALF, T.HEART_EMPTY];
    for (let i = 0; i < 3; i += 1) {
      const index = i < player.lives ? hearts[0] : hearts[2];
      drawTile(index, 8 + i * 20, 8, 1);
    }

    ctx.save();
    ctx.fillStyle = "rgba(67, 74, 95, 0.92)";
    ctx.font = "bold 13px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textBaseline = "top";
    ctx.fillText("COIN " + String(player.coins).padStart(2, "0"), 76, 10);

    const total = LEVEL.cols * TILE;
    const pct = Math.min(100, Math.round((player.x / total) * 100));
    ctx.fillText(pct + "%", VIEW_W - 44, 10);
    ctx.restore();
  }

  function frame(now) {
    if (!ready || failed) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;

    if (!paused && !document.hidden) step(dt);

    drawBackground();
    drawWorld();
    drawHud();

    requestAnimationFrame(frame);
  }

  /* 页面不可见时别空转；回来时重置时间基准，免得一次补上几秒 */
  document.addEventListener("visibilitychange", () => {
    last = 0;
  });

  /* 给测试和调试留的口子：state 只读，press 用来模拟按键 */
  window.HNYZ_ARCADE = {
    press(name, on) { setKey(name, !!on); },
    /* 测试用：直接把人放到某一格上方，省得为了走到某处写一堆跳跃脚本 */
    place(col, row) {
      player.x = col * TILE;
      player.y = (row === undefined ? GROUND_ROW : row) * TILE - player.h;
      player.vx = 0;
      player.vy = 0;
      player.onGround = true;
      player.dead = false;
      camera.x = 0;
    },
    tick(dt) { step(dt); drawBackground(); drawWorld(); drawHud(); },
    get state() {
      return {
        ready,
        failed,
        paused,
        lives: player.lives,
        coins: player.coins,
        x: player.x,
        y: player.y,
        blocks: blocks.length,
        contents: blocks.filter((b) => b.content >= 0).length,
        coinsInLevel: coins.length,
        enemies: enemies.length,
        pipes: pipes.length
      };
    },
    closePanel
  };

  if (lite2) {
    /* 极致档不跑 rAF：这一页在极致档本来就被弹回首页，
       这里只是兜一层，免得有人手动去掉那段脚本后撞上死循环 */
    paused = true;
  }
})();
