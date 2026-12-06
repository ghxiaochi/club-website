/* =========================================================
   HNYZ ARCADE · 街机厅
   ---------------------------------------------------------
   这个文件只有一件事：把首页做成一个能跑能跳的横版关卡。

   三条设计约束，改代码时别破坏：
   1. 关卡数据只在 LEVEL / ROOMS 两张表里。改地形、改内容都只动表，
      不碰物理与绘制。
   2. 撞方块、进水管**都不弹窗**。切进一个画在同一块 canvas 上的房间，
      房间用游戏自己的像素语言展示站上真实内容（社团信息、仓库、课表、
      资源墙、FAQ…），按 Enter 或点一下就回到关卡原地。不跳页、不中断。
   3. 素材来自 Kenney 的 CC0 像素包（images/arcade/）。图集里没有正对
      镜头的立管，所以管子是 drawPipe() 按同一套色板画出来的。
   ========================================================= */
(function () {
  "use strict";

  const stage = document.querySelector("[data-arcade]");
  if (!stage) return;

  const canvas = stage.querySelector("[data-arcade-canvas]");
  const ctx = canvas && canvas.getContext("2d");
  if (!ctx) return;

  const live = document.querySelector("[data-arcade-live]");
  const statusEl = document.querySelector("[data-arcade-status]");
  const muteBtn = document.querySelector("[data-arcade-mute]");
  const rotateBtn = document.querySelector("[data-arcade-rotate]");
  const ctrlBtns = Array.prototype.slice.call(document.querySelectorAll("[data-arcade-key]"));
  const stick = document.querySelector("[data-arcade-stick]");
  const nub = document.querySelector("[data-arcade-nub]");

  /* ---------------------------------------------------------
     0. 常量
     --------------------------------------------------------- */
  const TILE = 18;
  const VIEW_W = 576;
  const VIEW_H = 324;
  const GROUND_ROW = 15;
  const ROWS = 18;

  const SPEED = 150;
  const ACCEL_GROUND = 1500;
  const ACCEL_AIR = 980;
  const JUMP = -392;
  const GRAVITY = 980;
  const FALL_MAX = 470;
  const COYOTE = 0.09;
  const BUFFER = 0.12;
  const STOMP_BOUNCE = -258;
  const SPRING_VY = -640;
  const MAX_PARTICLES = 220;

  /* 冲刺（dash）：短距离瞬移，期间无敌。
     落地重置，斩中敌人也重置 —— 所以「冲上去斩掉再冲」是主节奏，
     但空中只能用一次，不能靠连冲飞越整关。 */
  const DASH_SPEED = 520;
  const DASH_TIME = 0.16;
  const DASH_COOLDOWN = 0.22;
  /* 斩击（slash）：身前一个判定框，持续时间极短，一刀必杀。
     玩家自己仍是 3 条命。 */
  const SLASH_TIME = 0.13;
  const SLASH_COOLDOWN = 0.3;
  const SLASH_REACH = 30;
  const SLASH_HEIGHT = 30;

  const reduce = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const lite2 = document.documentElement.dataset.lite === "2";

  /* 触屏没有键盘：文案里的「按 R」对它没有意义，得换一套说法。
     这里的 coarse 只用来挑文案，真正的重开逻辑不看它 —— 两种输入都认。 */
  const coarse = !!(window.matchMedia && window.matchMedia("(hover: none), (pointer: coarse)").matches);

  /* ---------------------------------------------------------
     1. 关卡数据
     ---------------------------------------------------------
     bricks 每项 [行, 列, 种类]：
       "?" 问号方块（按出现顺序取 ROOMS 里的一条内容）
       "$" 问号方块（给币，不给内容）
       "B" 普通砖（撞不碎，只能顶一下）
       "b" 会碎的砖
     --------------------------------------------------------- */
  const LEVEL = {
    cols: 200,
    flagX: 194,

    /* 三段的天空不一样，走过去能感觉到在往前 */
    zones: [
      [0, "dawn"],
      [64, "day"],
      [132, "dusk"]
    ],

    pits: [
      [29, 32],
      [61, 64],
      [94, 97],
      [128, 131],
      [168, 171]
    ],

    /* 只放第 10 / 11 行：站在地面起跳，头顶最高到第 10 行
       再高就只剩「撞一下、站不住」。 */
    bricks: [
      [11, 10, "?"],
      [11, 18, "B"], [11, 19, "?"], [11, 20, "B"], [11, 21, "?"], [11, 22, "B"],
      [10, 50, "b"], [10, 51, "B"], [10, 52, "?"], [10, 53, "B"], [10, 54, "b"], [10, 55, "B"],
      [11, 71, "?"],
      [11, 75, "b"], [11, 76, "?"], [11, 77, "$"], [11, 78, "b"],
      [10, 103, "B"], [10, 104, "b"], [10, 105, "?"], [10, 106, "b"], [10, 107, "B"],
      [11, 112, "?"],
      [11, 119, "B"], [11, 120, "?"], [11, 121, "B"],
      [11, 141, "b"], [11, 142, "$"], [11, 143, "b"],
      [11, 158, "?"],
      [11, 182, "B"], [11, 183, "?"], [11, 184, "B"],
      [11, 126, "?"]
    ],

    /* 跨坑与登高用的浮空台，统一在第 12 行 */
    floats: [
      [12, 35, 38],
      [12, 66, 68],
      [12, 99, 102],
      [12, 133, 135],
      [12, 146, 149],
      [12, 172, 175]
    ],

    coins: [
      [9, 19], [9, 20], [9, 21],
      [11, 35], [11, 36], [11, 37], [11, 38],
      [9, 52], [9, 53],
      [11, 66], [11, 67], [11, 68],
      [9, 105], [9, 106],
      [11, 99], [11, 100], [11, 101],
      [11, 133], [11, 134], [11, 135],
      [11, 146], [11, 147], [11, 148],
      [9, 158], [9, 159],
      [11, 172], [11, 173], [11, 174], [11, 175],
      [13, 40], [13, 41], [13, 42],
      [11, 86], [11, 87]
    ],

    /* 弹簧：踩上去弹很高，够得着第 8 行的币 */
    springs: [27, 83, 157],

    /* 地面尖刺：一段列区间，踩到就掉一条命 */
    hazards: [
      [36, 38],
      [110, 112]
    ],

    /* 会动的踏板。axis 决定往哪个方向摆，range 是偏移像素 */
    movers: [
      { col: 55, row: 11, w: 54, h: 10, axis: "x", range: 58, speed: 1.15 },
      { col: 89, row: 8, w: 44, h: 10, axis: "y", range: 62, speed: 1.35 },
      { col: 121, row: 10, w: 54, h: 10, axis: "x", range: 46, speed: 1.0 },
      { col: 161, row: 10, w: 44, h: 10, axis: "y", range: 54, speed: 1.25 },
      { col: 176, row: 11, w: 60, h: 10, axis: "x", range: 38, speed: 1.2 }
    ],

    walkers: [24, 25, 40, 57, 80, 81, 90, 108, 124, 138, 155, 163, 186, 187],
    flyers: [[38, 9], [67, 8], [101, 9], [120, 8], [152, 9], [180, 8]],
    /* 头顶带刺，踩不得，只能绕或从下面过去 */
    spikers: [47, 113, 144],

    /* 水管：站上去按 ↓ 进去 */
    pipes: [
      { col: 44, room: 9 },
      { col: 86, room: 10 },
      { col: 150, room: 11 }
    ],

    checkpoint: 100
  };

  /* ---------------------------------------------------------
     2. 房间内容
     ---------------------------------------------------------
     每个房间是站上真的一段内容，不是占位文字。
     href 是可选出口：只有玩家自己按 Enter / 点按钮才走，不自动跳。
     --------------------------------------------------------- */
  const ROOMS = [
    {
      kicker: "HOME // 00",
      title: "衡南一中编程社",
      lines: [
        "把想法，写成代码。",
        "",
        "全校学生都能参加的社团。主线是 Arduino 硬件：",
        "从点亮第一颗 LED 开始，学接线、写程序、查问题，",
        "再组队做一个小装置。零基础也能来。",
        "",
        "这个页面本身就是关卡：方块里装着站点内容，",
        "三根管子通向三个能动手的试玩页。"
      ],
      foot: "方向键跑，空格跳。顶上问号方块。"
    },
    {
      kicker: "ABOUT // 01",
      title: "关于社团",
      lines: [
        "做完比完美更重要。",
        "",
        "社团名称　衡南一中编程社 · HNYZ",
        "面向对象　衡南一中全体学生",
        "活动频率　每周 2 次，每次 60 分钟",
        "加入方式　QQ 群 1098931492",
        "联系邮箱　483677268@qq.com",
        "",
        "不要求你先会写代码，也不要求带着完整项目来。",
        "每周把手上那件事往前推一点，卡住了就在群里问。"
      ],
      foot: "加群请备注「班级 + 姓名」。"
    },
    {
      kicker: "DOING // 02",
      title: "我们做什么",
      lines: [
        "会多少都能找到位置。",
        "",
        "01  Arduino 入门",
        "    点亮第一颗 LED，读按钮和传感器。",
        "02  硬件项目实战",
        "    组队做小装置、传感器互动、校园工具。",
        "03  程序与调试",
        "    变量、循环、函数、状态判断，学会看串口。",
        "04  分享与协作",
        "    主题分享、踩坑文档，代码与设计全开放。",
        "",
        "写程序、接电路、做结构、写文档、拍照片，都算参与。"
      ]
    },
    {
      kicker: "PROJECTS // 03",
      title: "从仓库里长出来的作品",
      lines: [
        "描述、语言和 star 都直接从 GitHub 读，每天早上更新。",
        "",
        "club-website      这个站本身，纯静态。",
        "zaco-guess-number 串口猜数字，恶趣味。",
        "led               LED 与传感器的入门示例。",
        "DrawFunc          圆屏描点画函数。",
        "animdustry        像素工厂，纯好玩。",
        "",
        "项目页里每张卡片都能点进去，也能直接试玩。"
      ],
      href: "projects.html",
      label: "打开项目页"
    },
    {
      kicker: "SCHEDULE // 04",
      title: "每周两次 每次一小时",
      lines: [
        "一次讲一个小主题，讲完就结对动手；",
        "一次带来自己的项目，集中解决问题。",
        "",
        "分享 10'　　自由开发 25'",
        "进度同步 15'　提问／结对 10'",
        "",
        "每月一次 Demo Day，展示这个月做的东西。",
        "考试周会减量，具体时间以群公告为准。"
      ]
    },
    {
      kicker: "WALL // 05",
      title: "墙上的学习入口",
      lines: [
        "不知道从哪开始，就点这些。",
        "",
        "→ C++ 菜鸟教程　　　runoob.com",
        "→ 微雪 ESP32-S3 Wiki　waveshare.net",
        "→ Arduino 官方文档　 docs.arduino.cc",
        "→ 立创开源硬件平台　 oshwhub.com",
        "→ 本站在 GitHub　　 github.com/ghxiaochi",
        "",
        "资源墙在项目页下面，卡片上的链接都可以直接点。"
      ],
      href: "projects.html",
      label: "去资源墙"
    },
    {
      kicker: "FAQ // 06",
      title: "加入之前你可能想知道",
      lines: [
        "零基础能来吗？",
        "  能。第一次活动就是从点亮 LED 开始的。",
        "",
        "要自己带电脑吗？",
        "  带不带都行，机房有机器；接线和板子社团出。",
        "",
        "要交作品吗？",
        "  不强制。但做出来的东西会被放到项目页上。",
        "",
        "占多少时间？",
        "  每周两次、每次一小时，跟自己想推进的程度有关。"
      ]
    },
    {
      kicker: "GUESTBOOK // 07",
      title: "留一句话给下一个人看",
      lines: [
        "留言用 GitHub 账号发表，存在仓库的 Discussions 里。",
        "不设匿名，也没有第三方服务器。",
        "",
        "项目页底部就是留言板。第一次打开需要同意",
        "GitHub 的登录，之后同一台设备不用再登。",
        "",
        "写点什么都行：一句话、一个建议、一个想法。"
      ],
      href: "projects.html#guestbook",
      label: "去留言板"
    },
    {
      kicker: "JOIN // 08",
      title: "下一次活动 来坐坐",
      lines: [
        "不限年级和班级，零基础也欢迎。",
        "",
        "QQ 群　1098931492",
        "备注　班级 + 姓名",
        "邮箱　483677268@qq.com",
        "地点　教学楼机房",
        "",
        "先进群看看大家在做什么，再决定要不要一起做点什么。"
      ]
    },
    {
      kicker: "WARP // A",
      title: "Arduino 仿真器",
      lines: [
        "一块能自己接线的板子，不是看图。",
        "",
        "37 个焊盘、点两下连一根线，用并查集算连通；",
        "一端接信号脚、一端接地，元件才会动。",
        "八个示例，代码真跑在一个 C 子集解释器里，",
        "按钮要人按，不是它自己按。",
        "",
        "接好一桌线可以生成一段接线码，发给同桌，",
        "对方贴进来点「还原」就连成一模一样的。"
      ],
      href: "arduino.html",
      label: "进仿真器"
    },
    {
      kicker: "WARP // B",
      title: "杂鱼猜数字",
      lines: [
        "ghxiaochi/zaco-guess-number 里的 zaco.ino",
        "原样嵌在页面里跑，连 while(1) 那个恶搞循环都照旧：",
        "机会用完以后，每按一次键多一句数落。",
        "",
        "十次机会，猜中以后数 3-2-1。",
        "串口输出是真的从解释器里出来的。"
      ],
      href: "zaco.html",
      label: "去猜一次"
    },
    {
      kicker: "WARP // C",
      title: "描点画函数",
      lines: [
        "圆屏预览，显函数、极坐标、参数方程都能画。",
        "",
        "带一个自己写的数学表达式解析器，不用 eval。",
        "隐式乘法、^ 右结合、sin/cos/ln/log/sqrt 都认。",
        "",
        "拖动平移、滚轮缩放、双指捏合也支持。"
      ],
      href: "drawfunc.html",
      label: "去画一条"
    }
  ];

  /* ---------------------------------------------------------
     3. 世界
     --------------------------------------------------------- */
  const SCALE = 2; /* 内部按 2 倍分辨率画：像素块仍然对齐，文字才不糊 */

  const solid = new Uint8Array(LEVEL.cols * ROWS);
  const world = {
    blocks: [],
    coins: [],
    springs: [],
    hazards: [],
    movers: [],
    pipes: [],
    enemies: [],
    ground: null
  };

  function idx(col, row) { return row * LEVEL.cols + col; }
  function setSolid(col, row, v) {
    if (col < 0 || col >= LEVEL.cols || row < 0 || row >= ROWS) return;
    solid[idx(col, row)] = v;
  }
  /* 越界左右算实心：防止跑出关卡；上下不算：掉下去就是掉下去 */
  function isSolid(col, row) {
    if (col < 0 || col >= LEVEL.cols) return true;
    if (row < 0 || row >= ROWS) return false;
    return solid[idx(col, row)] === 1;
  }
  function pitAt(col) {
    for (let i = 0; i < LEVEL.pits.length; i++) {
      if (col >= LEVEL.pits[i][0] && col <= LEVEL.pits[i][1]) return true;
    }
    return false;
  }

  const T = {
    GROUND: 0,
    DIRT: 4,
    BRICK: 12,
    Q: 10,
    QUSED: 9,
    COIN: 151,
    SPRING: 129,
    SPIKE: 168
  };
  const C = { PLAYER: 0, WALK_A: 4, WALK_B: 5, SPIKE: 2, FLY: 9 };

  function buildWorld() {
    /* 地面 */
    for (let col = 0; col < LEVEL.cols; col++) {
      if (pitAt(col)) continue;
      for (let row = GROUND_ROW; row < ROWS; row++) setSolid(col, row, 1);
    }

    /* 砖与问号方块 */
    LEVEL.bricks.forEach(function (item) {
      const row = item[0], col = item[1], kind = item[2];
      setSolid(col, row, 1);
      world.blocks.push({ col: col, row: row, kind: kind, used: false, bump: 0, content: -1 });
    });

    /* 浮空台：整段都是实心砖，顶面可以站 */
    LEVEL.floats.forEach(function (f) {
      const row = f[0];
      for (let col = f[1]; col <= f[2]; col++) {
        setSolid(col, row, 1);
        world.blocks.push({ col: col, row: row, kind: "F", used: true, bump: 0, content: -1 });
      }
    });

    /* 金币 */
    LEVEL.coins.forEach(function (item) {
      world.coins.push({ col: item[1], row: item[0], got: false, phase: Math.random() * 6.28 });
    });

    /* 弹簧 */
    LEVEL.springs.forEach(function (col) {
      world.springs.push({ col: col, row: GROUND_ROW - 1, compress: 0 });
    });

    /* 地面尖刺 */
    LEVEL.hazards.forEach(function (span) {
      for (let col = span[0]; col <= span[1]; col++) {
        world.hazards.push({ col: col, row: GROUND_ROW - 1 });
      }
    });

    /* 会动的踏板 */
    LEVEL.movers.forEach(function (m) {
      world.movers.push({
        x: m.col * TILE,
        y: m.row * TILE,
        baseX: m.col * TILE,
        baseY: m.row * TILE,
        w: m.w,
        h: m.h,
        axis: m.axis,
        range: m.range,
        speed: m.speed,
        t: Math.random() * 6.28
      });
    });

    /* 水管：真的写进 solid，站得上去、撞得到 */
    LEVEL.pipes.forEach(function (p) {
      const col = p.col;
      const top = GROUND_ROW - 2;
      world.pipes.push({ col: col, top: top, room: p.room });
      setSolid(col, top, 1);
      setSolid(col + 1, top, 1);
      setSolid(col, top + 1, 1);
      setSolid(col + 1, top + 1, 1);
    });

    /* 怪 */
    LEVEL.walkers.forEach(function (col) {
      world.enemies.push({
        kind: "walker",
        col: col,
        x: col * TILE + 2,
        y: (GROUND_ROW - 1) * TILE + 6,
        w: 14,
        h: 18,
        vx: -34,
        alive: true,
        dying: 0,
        anim: Math.random() * 3
      });
    });
    LEVEL.flyers.forEach(function (item) {
      world.enemies.push({
        kind: "flyer",
        x: item[0] * TILE + 2,
        y: item[1] * TILE,
        baseY: item[1] * TILE,
        w: 18,
        h: 14,
        vx: -42,
        phase: Math.random() * 6.28,
        alive: true,
        dying: 0,
        anim: 0
      });
    });
    LEVEL.spikers.forEach(function (col) {
      world.enemies.push({
        kind: "spiker",
        col: col,
        x: col * TILE + 2,
        y: (GROUND_ROW - 1) * TILE + 4,
        w: 14,
        h: 18,
        vx: -26,
        alive: true,
        dying: 0,
        anim: 0
      });
    });

    bakeGround();
  }

  /* 地面整条预渲染：每帧只画一次，省掉上百次 drawImage */
  function bakeGround() {
    const w = LEVEL.cols * TILE;
    const h = (ROWS - GROUND_ROW) * TILE;
    const off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    const c = off.getContext("2d");
    if (!c || !atlas.tiles) return;
    c.imageSmoothingEnabled = false;
    for (let col = 0; col < LEVEL.cols; col++) {
      if (pitAt(col)) continue;
      for (let row = GROUND_ROW; row < ROWS; row++) {
        const top = row === GROUND_ROW;
        const t = top ? T.GROUND : T.DIRT;
        c.drawImage(
          atlas.tiles,
          (t % 20) * TILE,
          Math.floor(t / 20) * TILE,
          TILE, TILE,
          col * TILE,
          (row - GROUND_ROW) * TILE,
          TILE, TILE
        );
      }
    }
    world.ground = off;
  }

  /* ---------------------------------------------------------
     4. 图集
     --------------------------------------------------------- */
  const atlas = { tiles: null, chars: null };

  function loadImage(src) {
    return new Promise(function (resolve) {
      const img = new Image();
      img.decoding = "async";
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }

  function drawTile(index, dx, dy) {
    if (!atlas.tiles) return;
    ctx.drawImage(
      atlas.tiles,
      (index % 20) * TILE,
      Math.floor(index / 20) * TILE,
      TILE, TILE,
      dx, dy, TILE, TILE
    );
  }

  function drawChar(index, dx, dy, flip) {
    if (!atlas.chars) return;
    const cell = 24;
    const sx = (index % 9) * cell;
    const sy = Math.floor(index / 9) * cell;
    if (flip) {
      ctx.save();
      ctx.translate(dx + cell, dy);
      ctx.scale(-1, 1);
      ctx.drawImage(atlas.chars, sx, sy, cell, cell, 0, 0, cell, cell);
      ctx.restore();
    } else {
      ctx.drawImage(atlas.chars, sx, sy, cell, cell, dx, dy, cell, cell);
    }
  }

  /* 管子：图集里没有正对立管，按同一套色板自己画 */
  function drawPipe(pipe, camX, rowTop) {
    const x = pipe.col * TILE - camX;
    const w = TILE * 2;
    const topY = pipe.top * TILE;
    const height = (GROUND_ROW - pipe.top) * TILE;

    ctx.fillStyle = "#434a5f";
    ctx.fillRect(x - 2, topY, w + 4, height);
    ctx.fillStyle = "#2cc5f6";
    ctx.fillRect(x, topY + 4, w, height - 4);
    ctx.fillStyle = "#8cdefa";
    ctx.fillRect(x + 3, topY + 8, 4, height - 12);

    /* 管口 */
    ctx.fillStyle = "#434a5f";
    ctx.fillRect(x - 4, topY - 2, w + 8, 8);
    ctx.fillStyle = "#2cc5f6";
    ctx.fillRect(x - 2, topY, w + 4, 4);

    /* 洞口 */
    ctx.fillStyle = "#1b2030";
    ctx.fillRect(x + 2, topY - 4, w - 4, 3);
  }

  /* ---------------------------------------------------------
     5. 声音
     --------------------------------------------------------- */
  const sound = {
    bgm: null,
    muted: false,
    started: false,
    play: function (name, options) {
      if (this.muted) return;
      if (name === "clear") {
        this.fanfare();
        return;
      }
      if (window.HNYZ_SFX && window.HNYZ_SFX.play) {
        window.HNYZ_SFX.play(name, options);
        return;
      }
      const map = { jump: "audio/jump.mp3", coin: "audio/pat.mp3", stomp: "audio/hit.mp3" };
      const src = map[name] || map.coin;
      const a = new Audio(src);
      a.volume = (options && options.volume) || 0.6;
      var pa = a.play();
      if (pa && pa.catch) pa.catch(function () {});
    },
    /* 通关小号：单独一条音轨，播完即弃 */
    fanfare: function () {
      if (this.muted) return;
      const a = new Audio("audio/clear.mp3");
      a.volume = 0.55;
      var pa = a.play();
      if (pa && pa.catch) pa.catch(function () {});
    },
    start: function () {
      if (this.started || lite2) return;
      this.started = true;
      if (!this.bgm) {
        this.bgm = new Audio("audio/bgm-loop.mp3");
        this.bgm.loop = true;
        this.bgm.volume = 0.28;
        this.bgm.preload = "auto";
      }
      var pb = this.bgm.play();
      if (pb && pb.catch) pb.catch(function () {});
      this.syncMute();
    },
    syncMute: function () {
      if (this.bgm) this.bgm.muted = this.muted;
    },
    toggle: function () {
      this.muted = !this.muted;
      this.syncMute();
      if (muteBtn) {
        muteBtn.setAttribute("aria-pressed", this.muted ? "true" : "false");
        muteBtn.textContent = this.muted ? "声音 关" : "声音 开";
      }
      if (!this.muted) this.start();
      return this.muted;
    }
  };

  if (muteBtn) {
    muteBtn.setAttribute("aria-pressed", "false");
    muteBtn.addEventListener("click", function () { sound.toggle(); });
  }

  /* ---------------------------------------------------------
     5b. 横屏按钮
     ---------------------------------------------------------
     只在这一页做：全屏 + 锁横屏。别的页面不动，锁了方向整个站都跟着转。

     现实里能指望的只有 Android Chrome 和 iPad；
     iPhone 的 Safari 不支持 orientation.lock()，PC 浏览器也没有可锁的方向。
     所以任何一步失败都不能报错、不能把按钮卡在「已横屏」上 ——
     失败就退回到「已经横着了」这个事实本身，按钮照旧给反馈。 */
  const landscape = {
    on: false,
    root: document.documentElement,
    supported: !!(document.documentElement.requestFullscreen ||
                  document.documentElement.webkitRequestFullscreen),
    setLabel: function () {
      if (!rotateBtn) return;
      rotateBtn.setAttribute("aria-pressed", this.on ? "true" : "false");
      rotateBtn.textContent = this.on ? "已横屏" : "横屏";
    },
    exit: function () {
      this.on = false;
      const doc = document;
      const fn = doc.exitFullscreen || doc.webkitExitFullscreen;
      if (fn && (doc.fullscreenElement || doc.webkitFullscreenElement)) {
        try {
          const p = fn.call(doc);
          if (p && p.catch) p.catch(function () {});
        } catch (error) { /* 已经在外面了，无所谓 */ }
      }
      if (screen.orientation && screen.orientation.unlock) {
        try { screen.orientation.unlock(); } catch (error) { /* 不支持就算了 */ }
      }
      this.setLabel();
    },
    enter: function () {
      this.on = true;
      this.setLabel();
      const el = this.root;
      const req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (!req) return;
      let p;
      try {
        p = req.call(el);
      } catch (error) {
        return;
      }
      const lock = function () {
        if (!screen.orientation || !screen.orientation.lock) return;
        try {
          const q = screen.orientation.lock("landscape");
          if (q && q.catch) q.catch(function () {});
        } catch (error) { /* 锁不了就锁不了 */ }
      };
      if (p && p.then) {
        p.then(lock, function () { /* 全屏被拒：仍按「已横屏」算 */ });
      } else {
        lock();
      }
    },
    toggle: function () {
      if (this.on) this.exit(); else this.enter();
    }
  };

  if (rotateBtn) {
    rotateBtn.setAttribute("aria-pressed", "false");
    rotateBtn.addEventListener("click", function () { landscape.toggle(); });
    /* 玩家按系统的返回键 / 侧滑退全屏时，按钮得跟着灭 */
    const onFs = function () {
      if (!document.fullscreenElement && !document.webkitFullscreenElement) {
        landscape.on = false;
        landscape.setLabel();
      }
    };
    document.addEventListener("fullscreenchange", onFs);
    document.addEventListener("webkitfullscreenchange", onFs);
  }

  /* ---------------------------------------------------------
     6. 输入
     --------------------------------------------------------- */
  const keys = { left: false, right: false, jump: false, down: false, dash: false, slash: false };

  /* 死局 / 通关之后怎么重开。
     触屏没有 R 键 —— 原来只有 keydown 里的 KeyR 能重开，手机上死了就彻底卡死，
     得手动刷新页面。所以这里统一成「死局时按跳 / 点画面都算重开」，
     键盘的 R、Enter、空格照旧也认。isOver 只在真正结束的那一帧之后才放行，
     免得刚死的那一下跳跃输入被立刻吃掉、玩家连怎么死的都没看见。 */
  function isOver() {
    return scene.mode === "play" && (player.dead || flags.clear);
  }

  function tryRestart() {
    if (!isOver()) return false;
    restart();
    return true;
  }

  function setKey(name, on) {
    if (!(name in keys)) return;
    const was = keys[name];
    keys[name] = on;
    if (on && !was && tryRestart()) return;
    if (name === "jump" && on && !was) player.buffer = BUFFER;
    if (name === "down" && on && !was) tryEnterPipe();
    if (name === "jump" && on && !was) dismissRoom();
    /* 冲刺 / 斩击在房间里整个吞掉：玩家正读内容时乱按不该把面板关掉，
       只有跳 / 方向 / Esc / Enter 才退出。 */
    if (scene.mode !== "play") return;
    if (name === "dash" && on && !was) tryDash();
    if (name === "slash" && on && !was) trySlash();
  }

  /* 冲刺：朝当前朝向瞬移一小段，期间无敌、忽略重力。
     空中只能用一次，落地或斩中敌人后恢复。 */
  function tryDash() {
    if (scene.mode !== "play" || player.dead) return false;
    if (player.dashCd > 0 || player.dashT > 0) return false;
    if (!player.dashReady) return false;
    player.dashT = DASH_TIME;
    player.dashCd = DASH_COOLDOWN;
    player.dashReady = false;
    player.vy = 0;
    player.onGround = false;
    player.invuln = Math.max(player.invuln, DASH_TIME + 0.06);    camera.shake = Math.max(camera.shake, 0.18);
    sound.play("jump", { volume: 0.35, rate: 1.5 });
    spawn(player.x + player.w / 2, player.y + player.h / 2, 10, "#f4b41b", 120, 0.35);
    say("冲刺");
    return true;
  }

  /* 斩击：身前一个判定框，一刀必杀。
     命中后冲刺立刻恢复 —— 冲上去斩掉再冲，是这套动作的主节奏。 */
  function trySlash() {
    if (scene.mode !== "play" || player.dead) return false;
    if (player.slashCd > 0 || player.slashT > 0) return false;
    player.slashT = SLASH_TIME;
    player.slashCd = SLASH_COOLDOWN;
    sound.play("stomp", { volume: 0.45, rate: 1.8 });
    return true;
  }

  /* 斩击判定框：贴着身前，上下比人略高一点 */
  function slashBox() {
    const reach = SLASH_REACH;
    const h = SLASH_HEIGHT;
    const x = player.dir > 0 ? player.x + player.w - 4 : player.x + 4 - reach;
    return { x: x, y: player.y + player.h / 2 - h / 2, w: reach, h: h };
  }

  /* 返回这一刀砍掉了几个 */
  function stepSlash() {
    if (player.slashT <= 0) return 0;
    const box = slashBox();
    let n = 0;
    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i];
      if (!e.alive) continue;
      scratch.x = e.x;
      scratch.y = e.y;
      scratch.w = e.w;
      scratch.h = e.h;
      if (!overlap(box, scratch)) continue;
      e.alive = false;
      e.dying = 0;
      player.kills += 1;
      player.coins += 1;
      n += 1;
      spawn(e.x + e.w / 2, e.y + e.h / 2, 18, "#e2574c", 160, 0.5);
      spawn(e.x + e.w / 2, e.y + e.h / 2, 8, "#f4b41b", 90, 0.4);
    }
    if (n > 0) {
      player.dashReady = true;
      player.dashCd = 0;
      camera.shake = Math.max(camera.shake, 0.3);
      sound.play("stomp", { volume: 0.7 });
      say("斩 " + n + (n > 1 ? " 个" : " 个"));
    }
    return n;
  }

  const KEYMAP = {
    ArrowLeft: "left", KeyA: "left",
    ArrowRight: "right", KeyD: "right",
    ArrowUp: "jump", KeyW: "jump", Space: "jump",
    ArrowDown: "down", KeyS: "down",
    ShiftLeft: "dash", ShiftRight: "dash", KeyK: "dash",
    KeyJ: "slash", KeyX: "slash"
  };

  window.addEventListener("keydown", function (event) {
    const name = KEYMAP[event.code];
    if (name) {
      if (scene.mode === "room") {
        if (event.code === "Escape" || event.code === "Enter" || event.code === "Space") {
          event.preventDefault();
          dismissRoom();
          return;
        }
      }
      event.preventDefault();
      setKey(name, true);
      sound.start();
      return;
    }
    if (event.code === "Enter" || event.code === "Escape") {
      if (scene.mode === "room") { event.preventDefault(); dismissRoom(); }
    }
  }, { passive: false });

  window.addEventListener("keyup", function (event) {
    const name = KEYMAP[event.code];
    if (name) setKey(name, false);
  });

  /* 触屏按下给一点点手感（能震才震，桌面静默） */
  let lastBuzz = 0;
  function buzz() {
    if (!navigator.vibrate) return;
    const now = Date.now();
    if (now - lastBuzz < 40) return;
    lastBuzz = now;
    try { navigator.vibrate(8); } catch (err) {}
  }

  /* ---------------------------------------------------------
     触屏摇杆：二维。
     上下左右都能推，握把跟着手指走。左右管移动；下推过阈 = 进水管，
     上推过阈 = 跳 —— 都走 setKey()，所以死局重开、退房间这些
     跟键盘共用的逻辑摇杆也自动有份，不用各写一遍。
     跳与进水管在右边仍各有一个大键：拇指够得着，两种习惯都照顾。
     摇杆内部不碰 keys 表：左右算出一个 -1..1 的连续轴，
     每帧在 step() 里和键盘左右做「取绝对值大者」合成，
     这样两边同时推也不会互相覆盖。
     --------------------------------------------------------- */
  const stickAxis = { x: 0, y: 0, id: null, up: false, down: false };

  /* 上下要到 0.55 才算「推上去 / 推下去」：
     拇指推斜向时总会带一点纵向漂移，阈值太低就会在只想跑的时候误跳。 */
  const STICK_V_TRIGGER = 0.55;

  function stickSet(clientX, clientY) {
    if (!stick) return;
    const rect = stick.getBoundingClientRect();
    if (!rect.width) return;
    const half = rect.width / 2;
    const cx = rect.left + half;
    const cy = rect.top + (rect.height || rect.width) / 2;
    const rawX = (clientX - cx) / half;
    const rawY = (clientY - cy) / half;
    const dead = 0.22;

    function shape(raw) {
      if (Math.abs(raw) <= dead) return 0;
      /* 过了死区就线性放大到满量程，推到一半也有反应 */
      return Math.max(-1, Math.min(1, (Math.abs(raw) - dead) / (1 - dead))) * (raw < 0 ? -1 : 1);
    }

    stickAxis.x = shape(rawX);
    stickAxis.y = shape(rawY);

    /* 纵向过阈才动按键，并且只在「刚过阈」那一下触发一次 ——
       一直按着不会连跳。 */
    const wantUp = stickAxis.y < -STICK_V_TRIGGER;
    const wantDown = stickAxis.y > STICK_V_TRIGGER;
    if (wantUp !== stickAxis.up) { stickAxis.up = wantUp; setKey("jump", wantUp); }
    if (wantDown !== stickAxis.down) { stickAxis.down = wantDown; setKey("down", wantDown); }

    if (nub) {
      const reach = half - 26;
      nub.style.transform =
        "translate(" + (stickAxis.x * reach).toFixed(1) + "px, " + (stickAxis.y * reach).toFixed(1) + "px)";
    }
  }

  function stickRelease() {
    stickAxis.x = 0;
    stickAxis.y = 0;
    stickAxis.id = null;
    if (stickAxis.up) { stickAxis.up = false; setKey("jump", false); }
    if (stickAxis.down) { stickAxis.down = false; setKey("down", false); }
    if (stick) stick.classList.remove("is-live");
    /* 和 stickSet 用同一种写法，别写 translate(0, 0)：
       有的内核会把它归一化成 translate(0px)，握把复位后和推出时的格式就对不上了。 */
    if (nub) nub.style.transform = "translate(0.0px, 0.0px)";
  }

  if (stick) {
    stick.addEventListener("pointerdown", function (event) {
      event.preventDefault();
      stickAxis.id = event.pointerId;
      stick.classList.add("is-live");
      if (stick.setPointerCapture) {
        try { stick.setPointerCapture(event.pointerId); } catch (err) {}
      }
      buzz();
      sound.start();
      stickSet(event.clientX, event.clientY);
    });
    stick.addEventListener("pointermove", function (event) {
      if (stickAxis.id !== event.pointerId) return;
      stickSet(event.clientX, event.clientY);
    });
    /* 抬起 / 取消 / 被系统抢走：都要归位，否则人物会一直跑 */
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (type) {
      stick.addEventListener(type, function (event) {
        if (stickAxis.id !== null && event.pointerId !== stickAxis.id) return;
        stickRelease();
      });
    });
    stick.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  }

  /* 触屏按键 */
  ctrlBtns.forEach(function (btn) {
    const name = btn.getAttribute("data-arcade-key");
    function down(event) {
      event.preventDefault();
      setKey(name, true);
      sound.start();
      btn.classList.add("is-down");
    }
    function up(event) {
      if (event) event.preventDefault();
      setKey(name, false);
      btn.classList.remove("is-down");
    }
    btn.addEventListener("pointerdown", function (event) {
      /* 按住后手指滑出按键也不断，直到真正抬起 */
      if (btn.setPointerCapture && event.pointerId !== undefined) {
        try { btn.setPointerCapture(event.pointerId); } catch (err) {}
      }
      buzz();
      down(event);
    });
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointercancel", up);
    btn.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  });

  /* 画布上点一下只负责「从房间里出来」。
     以前画布左三成往左、右三成往右、中间跳 —— 现在有摇杆和两个大键了，
     再留这个反而会跟摇杆抢方向（手指推着摇杆另只手点画布，人物就乱走）。 */
  if (canvas) {
    canvas.addEventListener("pointerdown", function (event) {
      event.preventDefault();
      sound.start();
      /* 死局时点画面也重开：手指不一定正好落在「跳」键上 */
      if (tryRestart()) return;
      if (scene.mode === "room") dismissRoom();
    });
  }

  /* ---------------------------------------------------------
     7. 粒子
     --------------------------------------------------------- */
  const particles = [];

  function spawn(x, y, count, color, spread, life) {
    for (let i = 0; i < count; i++) {
      if (particles.length >= MAX_PARTICLES) break;
      const a = Math.random() * 6.28;
      const s = Math.random() * (spread || 90) + 20;
      particles.push({
        x: x,
        y: y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 30,
        life: life || 0.5,
        max: life || 0.5,
        color: color || "#f4b41b",
        size: Math.random() < 0.4 ? 3 : 2
      });
    }
  }

  function stepParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.vy += 620 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  function drawParticles(camX) {
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.max));
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x - camX), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  /* ---------------------------------------------------------
     8. 玩家与场景状态
     --------------------------------------------------------- */
  const player = {
    x: 2 * TILE,
    y: (GROUND_ROW - 2) * TILE,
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
    dead: false,
    respawnX: 2 * TILE,
    /* 冲刺 / 斩击的计时器。dashReady 落地或斩中时置回 true。 */
    dashT: 0,
    dashCd: 0,
    dashReady: true,
    slashT: 0,
    slashCd: 0,
    kills: 0
  };

  const camera = { x: 0, shake: 0 };
  const scene = { mode: "play", room: -1, anim: 0, typed: 0, ready: false, failed: false, paused: false };
  const flags = { checkpoint: false, clear: false, clearAt: 0 };

  function resetPlayer(atCheckpoint) {
    const x = atCheckpoint && flags.checkpoint ? LEVEL.checkpoint * TILE : 2 * TILE;
    player.x = x;
    player.respawnX = x;
    player.y = GROUND_ROW * TILE - player.h - 0.01;
    player.vx = 0;
    player.vy = 0;
    player.dir = 1;
    player.onGround = true;
    player.coyote = 0;
    player.buffer = 0;
    player.hurt = 0;
    player.invuln = 1.2;
    player.dead = false;
    player.dashT = 0;
    player.dashCd = 0;
    player.dashReady = true;
    player.slashT = 0;
    player.slashCd = 0;
    camera.x = Math.max(0, Math.min(LEVEL.cols * TILE - VIEW_W, player.x - VIEW_W * 0.42));
  }

  function hurtPlayer(cause) {
    if (player.invuln > 0 || player.dead) return;
    player.lives -= 1;
    player.invuln = 1.6;
    player.hurt = 0.4;
    camera.shake = 0.5;
    sound.play("stomp", { volume: 0.7 });
    spawn(player.x + player.w / 2, player.y + player.h / 2, 16, "#e2574c", 130, 0.6);
    if (player.lives <= 0) {
      player.dead = true;
      say(cause === "pit" ? "掉下去了。" : "没命了。按 R 重来。");
      return;
    }
    say("撞到了，还剩 " + player.lives + " 条命");
    if (cause === "pit") resetPlayer(true);
  }

  function say(text) {
    if (live) live.textContent = text;
  }

  /* ---------------------------------------------------------
     9. 房间（站上内容，不用弹窗）
     --------------------------------------------------------- */
  function openRoom(index) {
    scene.mode = "room";
    scene.room = index;
    scene.anim = 0;
    scene.typed = 0;
    sound.play("coin", { volume: 0.5 });
    const room = ROOMS[index];
    if (room) say(room.title);
  }

  function dismissRoom() {
    if (scene.mode !== "room") return;
    scene.mode = "play";
    scene.room = -1;
    player.buffer = 0;
    say("回到关卡");
  }

  /* 站到管子上按 ↓ */
  function tryEnterPipe() {
    if (scene.mode !== "play" || player.dead) return false;
    const boxX = player.x + player.w / 2;
    for (let i = 0; i < world.pipes.length; i++) {
      const pipe = world.pipes[i];
      const left = pipe.col * TILE;
      const right = left + TILE * 2;
      const top = pipe.top * TILE;
      const feet = player.y + player.h;
      /* 不卡 onGround：刚落到管口那一帧就按 ↓ 也该进得去，只要人没在往上飞 */
      const settled = player.onGround || (player.vy >= 0 && feet > top - 2);
      if (boxX > left - 2 && boxX < right + 2 && feet > top - 6 && feet <= top + 8 && settled) {
        openRoom(pipe.room);
        return true;
      }
    }
    return false;
  }

  /* ---------------------------------------------------------
     10. 碰撞
     --------------------------------------------------------- */
  const scratch = { x: 0, y: 0, w: 0, h: 0 };

  function overlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function resolveX(dx) {
    player.x += dx;
    const rowTop = Math.floor(player.y / TILE);
    const rowBottom = Math.floor((player.y + player.h - 1) / TILE);
    if (dx > 0) {
      const col = Math.floor((player.x + player.w) / TILE);
      for (let row = rowTop; row <= rowBottom; row++) {
        if (isSolid(col, row)) {
          player.x = col * TILE - player.w - 0.01;
          player.vx = 0;
          break;
        }
      }
    } else if (dx < 0) {
      const col = Math.floor(player.x / TILE);
      for (let row = rowTop; row <= rowBottom; row++) {
        if (isSolid(col, row)) {
          player.x = (col + 1) * TILE + 0.01;
          player.vx = 0;
          break;
        }
      }
    }
  }

  function resolveY(dy) {
    player.y += dy;
    const colLeft = Math.floor(player.x / TILE);
    const colRight = Math.floor((player.x + player.w - 1) / TILE);
    if (dy > 0) {
      const row = Math.floor((player.y + player.h) / TILE);
      for (let col = colLeft; col <= colRight; col++) {
        if (isSolid(col, row)) {
          player.y = row * TILE - player.h - 0.01;
          player.vy = 0;
          player.onGround = true;
          return row;
        }
      }
    } else if (dy < 0) {
      const row = Math.floor(player.y / TILE);
      for (let col = colLeft; col <= colRight; col++) {
        if (isSolid(col, row)) {
          player.y = (row + 1) * TILE + 0.01;
          player.vy = 0;
          bumpBlock(col, row);
          return -row;
        }
      }
    }
    return 0;
  }

  /* 顶到方块 */
  function bumpBlock(col, row) {
    for (let i = 0; i < world.blocks.length; i++) {
      const b = world.blocks[i];
      if (b.col !== col || b.row !== row) continue;
      if (b.used || b.kind === "F") {
        b.bump = 1;
        sound.play("stomp", { volume: 0.35 });
        return;
      }
      b.bump = 1;
      if (b.kind === "b") {
        b.used = true;
        b.dead = true;
        setSolid(col, row, 0);
        spawn(col * TILE + TILE / 2, row * TILE + TILE / 2, 12, "#cb815e", 120, 0.55);
        sound.play("stomp", { volume: 0.5 });
        return;
      }
      b.used = true;
      if (b.kind === "$") {
        player.coins += 1;
        sound.play("coin", { volume: 0.5 });
        spawn(col * TILE + TILE / 2, row * TILE, 8, "#f4b41b", 90, 0.5);
        return;
      }
      /* 问号方块：按出现顺序取一条内容 */
      const next = world.blocks.filter(function (x) { return x.kind === "?"; });
      const order = next.indexOf(b);
      b.content = order >= 0 && order < 9 ? order : 9 + (order % 3);
      openRoom(b.content);
      return;
    }
  }

  /* 移动踏板：从上方落下才站得住，并随它一起走 */
  function stepMovers(dt) {
    for (let i = 0; i < world.movers.length; i++) {
      const m = world.movers[i];
      const prevX = m.x;
      const prevY = m.y;
      m.t += dt * m.speed;
      const wave = Math.sin(m.t) * m.range;
      if (m.axis === "x") m.x = m.baseX + wave;
      else m.y = m.baseY + wave;
      const dx = m.x - prevX;
      const dy = m.y - prevY;

      scratch.x = m.x;
      scratch.y = m.y;
      scratch.w = m.w;
      scratch.h = m.h;
      if (!overlap(player, scratch)) continue;

      const feet = player.y + player.h;
      const prevFeet = feet - player.vy * dt;
      if (player.vy >= 0 && prevFeet <= prevY + 6) {
        player.y = m.y - player.h;
        player.vy = 0;
        player.onGround = true;
        player.x += dx;
        player.y += dy;
      }
    }
  }

  /* 水管：站上去按 ↓ 已经处理；这里只做「不能在管口里卡住」 */
  function stepPipes() {
    for (let i = 0; i < world.pipes.length; i++) {
      const p = world.pipes[i];
      scratch.x = p.col * TILE;
      scratch.y = p.top * TILE;
      scratch.w = TILE * 2;
      scratch.h = (GROUND_ROW - p.top) * TILE;
      if (!overlap(player, scratch)) continue;
      /* 在管子上方：站住 */
      if (player.y + player.h > scratch.y && player.y + player.h < scratch.y + 10) {
        player.y = scratch.y - player.h;
        player.vy = 0;
        player.onGround = true;
      } else if (player.y + player.h > scratch.y + 10) {
        /* 从侧面撞进去：推出来 */
        const center = player.x + player.w / 2;
        if (center < scratch.x + scratch.w / 2) player.x = scratch.x - player.w - 0.01;
        else player.x = scratch.x + scratch.w + 0.01;
        player.vx = 0;
      }
    }
  }

  function stepCoins() {
    for (let i = 0; i < world.coins.length; i++) {
      const c = world.coins[i];
      if (c.got) continue;
      scratch.x = c.col * TILE + 2;
      scratch.y = c.row * TILE + 2;
      scratch.w = TILE - 4;
      scratch.h = TILE - 4;
      if (!overlap(player, scratch)) continue;
      c.got = true;
      player.coins += 1;
      sound.play("coin", { volume: 0.55 });
      spawn(scratch.x + scratch.w / 2, scratch.y + scratch.h / 2, 10, "#f4b41b", 80, 0.45);
    }
  }

  function stepSprings() {
    for (let i = 0; i < world.springs.length; i++) {
      const s = world.springs[i];
      s.compress = Math.max(0, s.compress - 0.05);
      scratch.x = s.col * TILE + 1;
      scratch.y = s.row * TILE + 6;
      scratch.w = TILE - 2;
      scratch.h = TILE - 6;
      if (!overlap(player, scratch)) continue;
      if (player.vy < 0) continue;
      player.vy = SPRING_VY;
      player.onGround = false;
      s.compress = 1;
      sound.play("jump", { volume: 0.6 });
      spawn(s.col * TILE + TILE / 2, s.row * TILE + 8, 10, "#bedef1", 90, 0.4);
    }
  }

  function stepHazards() {
    for (let i = 0; i < world.hazards.length; i++) {
      const h = world.hazards[i];
      scratch.x = h.col * TILE + 2;
      scratch.y = h.row * TILE + 10;
      scratch.w = TILE - 4;
      scratch.h = TILE - 10;
      if (overlap(player, scratch)) hurtPlayer("spike");
    }
  }

  function stepEnemies(dt) {
    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i];
      if (!e.alive) {
        e.dying += dt;
        continue;
      }
      e.anim += dt;
      if (e.kind === "flyer") {
        e.x += e.vx * dt;
        e.phase += dt * 2.2;
        e.y = e.baseY + Math.sin(e.phase) * 26;
      } else {
        e.x += e.vx * dt;
        const nextCol = Math.floor((e.x + (e.vx < 0 ? 0 : e.w)) / TILE);
        const row = Math.floor((e.y + e.h + 2) / TILE);
        const wall = isSolid(nextCol, Math.floor((e.y + e.h / 2) / TILE));
        const gap = !isSolid(nextCol, row);
        if (wall || gap) e.vx = -e.vx;
      }
      if (e.x < 0) e.x = 0;
      if (e.x > LEVEL.cols * TILE - e.w) e.x = LEVEL.cols * TILE - e.w;

      scratch.x = e.x;
      scratch.y = e.y;
      scratch.w = e.w;
      scratch.h = e.h;
      if (!overlap(player, scratch)) continue;

      const prevFeet = player.y + player.h - player.vy * dt;
      const stomped = player.vy > 0 && prevFeet <= e.y + 6 && e.kind !== "spiker";
      if (stomped) {
        e.alive = false;
        e.dying = 0;
        player.kills += 1;
        player.vy = STOMP_BOUNCE;
        player.onGround = false;
        sound.play("stomp", { volume: 0.6 });
        spawn(e.x + e.w / 2, e.y + e.h / 2, 10, "#f4ac66", 100, 0.45);
      } else {
        /* 冲刺中撞到怪不算受伤 —— 冲刺本来就该是「穿过去」 */
        if (player.dashT <= 0) hurtPlayer("enemy");
      }
    }
  }

  /* ---------------------------------------------------------
     11. 每帧推进
     --------------------------------------------------------- */
  function step(dt) {
    if (scene.mode === "room") {
      scene.anim = Math.min(1, scene.anim + dt * 5);
      scene.typed = Math.min(9999, scene.typed + dt * 620);
      return;
    }
    if (player.dead) {
      player.invuln = Math.max(0, player.invuln - dt);
      return;
    }

    const accel = player.onGround ? ACCEL_GROUND : ACCEL_AIR;
    /* 键盘是开关量，摇杆是连续量：先各取各的，再取绝对值大的那个。
       两边同时推不会互相吃掉，松开一边另一边立刻接管。 */
    const kb = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const axis = Math.abs(stickAxis.x) > Math.abs(kb) ? stickAxis.x : kb;
    const target = axis * SPEED;

    player.dashCd = Math.max(0, player.dashCd - dt);
    player.slashCd = Math.max(0, player.slashCd - dt);
    player.slashT = Math.max(0, player.slashT - dt);

    if (player.dashT > 0) {
      /* 冲刺中：速度恒定、无视重力、不能转向。
         撞墙由 resolveX 收掉；resolveY 仍然照跑，撞到天花板会停下。 */
      player.dashT = Math.max(0, player.dashT - dt);
      /* 冲刺结束那一帧把速度收回到跑速。
         否则 520px/s 的余速要靠地面摩擦慢慢磨掉，人会不受控地多滑出近 20px。 */
      player.vx = player.dir * (player.dashT > 0 ? DASH_SPEED : SPEED);
      player.vy = 0;
    } else {
      if (axis !== 0) {
        player.dir = target > 0 ? 1 : -1;
        player.vx += (target - player.vx) * Math.min(1, accel * dt / SPEED);
      } else {
        player.vx += (0 - player.vx) * Math.min(1, (player.onGround ? 12 : 5) * dt);
      }
      if (Math.abs(player.vx) < 2) player.vx = 0;

      /* 起跳 */
      if (player.buffer > 0 && (player.onGround || player.coyote > 0)) {
        player.vy = JUMP;
        player.buffer = 0;
        player.coyote = 0;
        player.onGround = false;
        sound.play("jump", { volume: 0.5 });
        spawn(player.x + player.w / 2, player.y + player.h, 6, "#bedef1", 60, 0.3);
      }
      player.buffer = Math.max(0, player.buffer - dt);
      player.coyote = Math.max(0, player.coyote - dt);

      player.vy = Math.min(FALL_MAX, player.vy + GRAVITY * dt);
    }

    const wasGround = player.onGround;
    player.onGround = false;

    resolveX(player.vx * dt);
    const hitRow = resolveY(player.vy * dt);
    if (hitRow === 0 && wasGround) player.coyote = COYOTE;
    /* 落地恢复冲刺：站在地上就随时能再冲 */
    if (player.onGround && player.dashT <= 0) player.dashReady = true;

    stepPipes();
    stepMovers(dt);
    stepCoins();
    stepSprings();
    stepHazards();
    stepSlash();
    stepEnemies(dt);

    /* 掉出画面 */
    if (player.y > ROWS * TILE + 40) {
      if (player.lives > 1) {
        player.lives -= 1;
        say("掉下去了，还剩 " + player.lives + " 条命");
        resetPlayer(true);
      } else {
        player.lives = 0;
        player.dead = true;
        say("掉下去了。按 R 重来。");
      }
    }

    player.invuln = Math.max(0, player.invuln - dt);
    player.hurt = Math.max(0, player.hurt - dt);

    /* 检查点 */
    if (!flags.checkpoint && player.x > LEVEL.checkpoint * TILE) {
      flags.checkpoint = true;
      say("到检查点了");
      spawn(player.x, player.y, 14, "#71aa34", 90, 0.6);
    }

    /* 终点 */
    const flagPx = LEVEL.flagX * TILE;
    if (!flags.clear && player.x + player.w > flagPx) {
      flags.clear = true;
      flags.clearAt = 0;
      sound.play("clear");
      if (sound.bgm) sound.bgm.volume = 0.12;
      spawn(flagPx, (GROUND_ROW - 5) * TILE, 26, "#f4b41b", 150, 0.9);
    }
    if (flags.clear) flags.clearAt = Math.min(1, flags.clearAt + dt * 0.8);

    /* 相机 */
    const want = player.x + player.w / 2 - VIEW_W * 0.42;
    camera.x += (want - camera.x) * Math.min(1, dt * 8);
    camera.x = Math.max(0, Math.min(LEVEL.cols * TILE - VIEW_W, camera.x));
    if (camera.shake > 0) camera.shake = Math.max(0, camera.shake - dt * 2);
  }

  /* ---------------------------------------------------------
     12. 绘制
     --------------------------------------------------------- */
  const SKY = {
    dawn: ["#dff6f5", "#bedef1", "#8cdefa"],
    day: ["#bedef1", "#8cdefa", "#2cc5f6"],
    dusk: ["#f4ac66", "#cb815e", "#6f3e43"]
  };

  function zoneAt(col) {
    let name = "dawn";
    for (let i = 0; i < LEVEL.zones.length; i++) {
      if (col >= LEVEL.zones[i][0]) name = LEVEL.zones[i][1];
    }
    return name;
  }

  function drawBackground(camX) {
    const midCol = Math.floor((camX + VIEW_W / 2) / TILE);
    const palette = SKY[zoneAt(midCol)] || SKY.day;

    const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, palette[0]);
    g.addColorStop(0.62, palette[1]);
    g.addColorStop(1, palette[2]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    /* 视差远山：两层，速度不同 */
    const far = -(camX * 0.18) % (VIEW_W + 120);
    ctx.fillStyle = "rgba(67,74,95,0.16)";
    for (let i = 0; i < 6; i++) {
      const bx = far + i * 150 - 60;
      ctx.beginPath();
      ctx.moveTo(bx, 232);
      ctx.lineTo(bx + 58, 150);
      ctx.lineTo(bx + 96, 196);
      ctx.lineTo(bx + 140, 168);
      ctx.lineTo(bx + 190, 232);
      ctx.closePath();
      ctx.fill();
    }
    const near = -(camX * 0.34) % (VIEW_W + 90);
    ctx.fillStyle = "rgba(52,85,81,0.22)";
    for (let i = 0; i < 7; i++) {
      const bx = near + i * 116 - 40;
      ctx.beginPath();
      ctx.moveTo(bx, 262);
      ctx.lineTo(bx + 44, 196);
      ctx.lineTo(bx + 78, 232);
      ctx.lineTo(bx + 116, 262);
      ctx.closePath();
      ctx.fill();
    }

    /* 云：像素块拼的，跟着最慢一层走 */
    const cloud = -(camX * 0.1) % 260;
    ctx.fillStyle = "rgba(255,255,255,0.72)";
    for (let i = 0; i < 5; i++) {
      const bx = Math.round(cloud + i * 172 - 40);
      const by = 34 + (i % 3) * 26;
      ctx.fillRect(bx, by, 34, 8);
      ctx.fillRect(bx + 6, by - 6, 22, 8);
      ctx.fillRect(bx + 12, by - 11, 12, 6);
    }
  }

  function drawMovers(camX) {
    for (let i = 0; i < world.movers.length; i++) {
      const m = world.movers[i];
      const x = Math.round(m.x - camX);
      const y = Math.round(m.y);
      ctx.fillStyle = "#434a5f";
      ctx.fillRect(x, y, m.w, m.h);
      ctx.fillStyle = "#cb815e";
      ctx.fillRect(x + 1, y + 1, m.w - 2, m.h - 3);
      ctx.fillStyle = "#f4ac66";
      ctx.fillRect(x + 2, y + 2, m.w - 4, 2);
      ctx.fillStyle = "#6f3e43";
      ctx.fillRect(x + 4, y + m.h - 3, 4, 3);
      ctx.fillRect(x + m.w - 8, y + m.h - 3, 4, 3);
    }
  }

  function drawSpikes(camX) {
    for (let i = 0; i < world.hazards.length; i++) {
      const h = world.hazards[i];
      const x = h.col * TILE - camX;
      const base = (h.row + 1) * TILE;
      ctx.fillStyle = "#434a5f";
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(x + k * 6, base);
        ctx.lineTo(x + k * 6 + 3, base - 9);
        ctx.lineTo(x + k * 6 + 6, base);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = "#bedef1";
      ctx.fillRect(x + 2, base - 8, 2, 4);
      ctx.fillRect(x + 8, base - 8, 2, 4);
      ctx.fillRect(x + 14, base - 8, 2, 4);
    }
  }

  function drawSprings(camX) {
    for (let i = 0; i < world.springs.length; i++) {
      const s = world.springs[i];
      const x = s.col * TILE - camX;
      const base = (s.row + 1) * TILE;
      const h = 10 - Math.round(s.compress * 6);
      ctx.fillStyle = "#434a5f";
      ctx.fillRect(x + 2, base - 3, TILE - 4, 3);
      ctx.fillStyle = "#e2574c";
      ctx.fillRect(x + 3, base - h, TILE - 6, 3);
      ctx.fillStyle = "#f4b41b";
      ctx.fillRect(x + 4, base - h + 3, TILE - 8, 2);
      ctx.fillStyle = "#8c8f9c";
      ctx.fillRect(x + 5, base - h + 5, 2, Math.max(0, h - 5));
      ctx.fillRect(x + TILE - 7, base - h + 5, 2, Math.max(0, h - 5));
    }
  }

  function drawCoins(camX, now) {
    for (let i = 0; i < world.coins.length; i++) {
      const c = world.coins[i];
      if (c.got) continue;
      const wob = calm ? 0 : Math.sin(now * 4 + c.phase);
      const x = c.col * TILE - camX;
      const y = c.row * TILE + 2 + wob;
      ctx.globalAlpha = 0.9;
      drawTile(T.COIN, Math.round(x), Math.round(y));
      ctx.globalAlpha = 1;
    }
  }

  function drawBlocks(camX) {
    for (let i = 0; i < world.blocks.length; i++) {
      const b = world.blocks[i];
      if (b.dead) continue;
      if (b.col * TILE < camX - TILE || b.col * TILE > camX + VIEW_W) continue;
      const x = b.col * TILE - camX;
      const lift = b.bump > 0 ? Math.sin(b.bump * Math.PI) * 5 : 0;
      const y = b.row * TILE - lift;
      let t = T.BRICK;
      if (b.kind === "?") t = b.used ? T.QUSED : T.Q;
      else if (b.kind === "$") t = b.used ? T.QUSED : T.Q;
      else if (b.kind === "b") t = T.BRICK;
      else if (b.kind === "F") t = T.GROUND;
      drawTile(t, Math.round(x), Math.round(y));
      if (b.bump > 0) b.bump = Math.max(0, b.bump - 0.06);
    }
  }

  function drawEnemies(camX) {
    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i];
      const x = Math.round(e.x - camX);
      if (x < -40 || x > VIEW_W + 40) continue;
      if (!e.alive) {
        if (e.dying > 0.5) continue;
        const squash = 1 - e.dying / 0.5;
        ctx.globalAlpha = Math.max(0, 1 - e.dying / 0.5);
        ctx.fillStyle = "#f4ac66";
        ctx.fillRect(x + 2, Math.round(e.y + e.h - 4 * squash), e.w - 4, 4 * squash);
        ctx.globalAlpha = 1;
        continue;
      }
      const flip = e.vx > 0;
      if (e.kind === "walker") {
        const frame = Math.floor(e.anim * 7) % 2 === 0 ? C.WALK_A : C.WALK_B;
        drawChar(frame, x - 5, Math.round(e.y) - 6, flip);
      } else if (e.kind === "spiker") {
        drawChar(C.SPIKE, x - 5, Math.round(e.y) - 6, flip);
        ctx.fillStyle = "#e2574c";
        ctx.fillRect(x + 2, Math.round(e.y), e.w - 4, 3);
        for (let k = 0; k < 3; k++) {
          ctx.fillRect(x + 2 + k * 5, Math.round(e.y) - 4, 2, 4);
        }
      } else {
        const bob = calm ? 0 : Math.sin(e.anim * 5) * 2;
        drawChar(C.FLY, x - 3, Math.round(e.y) + bob - 4, flip);
      }
    }
  }

  /* 玩家：永远是同一帧，只翻方向。
     图集里 index 0 是绿宇航员、index 2 是橙色小人 —— 换成两帧交替
     看起来不是「跑步」，是「两个人在闪」，所以不换帧。
     跑动的体感交给速度本身，不靠换图。 */
  function drawPlayer(camX) {
    if (player.dead) return;
    if (player.invuln > 0 && player.dashT <= 0 && Math.floor(player.invuln * 14) % 2 === 0) return;
    const x = Math.round(player.x - camX) - 5;
    const y = Math.round(player.y) - 6;

    /* 冲刺残影：三条往身后淡出的剪影，代替换帧 */
    if (player.dashT > 0) {
      for (let i = 1; i <= 3; i++) {
        ctx.globalAlpha = 0.34 - i * 0.08;
        drawChar(C.PLAYER, x - player.dir * i * 13, y, player.dir < 0);
      }
      ctx.globalAlpha = 1;
    }
    drawChar(C.PLAYER, x, y, player.dir < 0);

    /* 斩击：一道弧形刀光，朝向决定左右 */
    if (player.slashT > 0) {
      const k = 1 - player.slashT / SLASH_TIME;
      const cx = Math.round(player.x - camX) + player.w / 2 + player.dir * 12;
      const cy = Math.round(player.y) + player.h / 2;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 4 - k * 3;
      ctx.beginPath();
      if (player.dir > 0) ctx.arc(cx - 8, cy, SLASH_REACH - 4, -0.9, 0.9);
      else ctx.arc(cx + 8, cy, SLASH_REACH - 4, Math.PI - 0.9, Math.PI + 0.9);
      ctx.stroke();
      ctx.strokeStyle = "#f4b41b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      if (player.dir > 0) ctx.arc(cx - 6, cy, SLASH_REACH, -1.1, 1.1);
      else ctx.arc(cx + 6, cy, SLASH_REACH, Math.PI - 1.1, Math.PI + 1.1);
      ctx.stroke();
      ctx.lineWidth = 1;
    }
  }

  function drawPipes(camX) {
    for (let i = 0; i < world.pipes.length; i++) drawPipe(world.pipes[i], camX);
  }

  function drawFlag(camX) {
    const x = LEVEL.flagX * TILE - camX;
    if (x < -40 || x > VIEW_W + 40) return;
    const base = GROUND_ROW * TILE;
    ctx.fillStyle = "#434a5f";
    ctx.fillRect(x, base - 130, 4, 130);
    ctx.fillStyle = "#8c8f9c";
    ctx.fillRect(x - 2, base - 134, 8, 6);
    const wave = calm ? 0 : Math.sin(performance.now() / 260) * 3;
    ctx.fillStyle = flags.clear ? "#71aa34" : "#e2574c";
    ctx.beginPath();
    ctx.moveTo(x + 4, base - 128);
    ctx.lineTo(x + 40 + wave, base - 118);
    ctx.lineTo(x + 4, base - 104);
    ctx.closePath();
    ctx.fill();
  }

  function drawParticlesRoom() {}

  function drawWorld(now) {
    const camX = Math.round(camera.x);
    drawBackground(camX);

    if (world.ground) {
      ctx.drawImage(world.ground, -camX, GROUND_ROW * TILE);
    }
    drawPipes(camX);
    drawBlocks(camX);
    drawCoins(camX, now);
    drawSprings(camX);
    drawSpikes(camX);
    drawMovers(camX);
    drawFlag(camX);
    drawEnemies(camX);
    drawPlayer(camX);
    drawParticles(camX);
  }

  function drawHud() {
    /* 命：三颗心，掉了的画空壳 */
    for (let i = 0; i < 3; i++) {
      const t = i < player.lives ? T.HEART : T.HEART_EMPTY;
      drawTile(t, 8 + i * 20, 8);
    }
    /* 币 */
    drawTile(T.COIN, 78, 8);
    ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillStyle = "#434a5f";
    ctx.textBaseline = "top";
    ctx.fillText(String(player.coins).padStart(2, "0"), 62, 11);

    /* 进度条 */
    const total = LEVEL.cols * TILE;
    const barW = 150;
    const barX = VIEW_W - barW - 12;
    const p = Math.max(0, Math.min(1, player.x / (LEVEL.flagX * TILE)));
    ctx.fillStyle = "rgba(67,74,95,0.28)";
    ctx.fillRect(barX, 12, barW, 5);
    ctx.fillStyle = "#71aa34";
    ctx.fillRect(barX, 12, Math.round(barW * p), 5);
    ctx.fillStyle = "#434a5f";
    ctx.fillRect(barX + Math.round(barW * p) - 1, 9, 3, 11);
  }

  function wrap(text, max) {
    const out = [];
    let line = "";
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === "\n") { out.push(line); line = ""; continue; }
      /* 中英混排：中文按 1 格、ASCII 按 0.6 格估宽 */
      const w = line.length;
      if (w >= max && ch !== " ") { out.push(line); line = ""; }
      line += ch;
    }
    if (line) out.push(line);
    return out;
  }

  function drawRoom(now) {
    const room = ROOMS[scene.room];
    if (!room) return;

    const ease = 1 - Math.pow(1 - scene.anim, 3);
    const panelW = VIEW_W - 64;
    const panelX = 32;
    const panelY = 26 + (1 - ease) * 18;
    const panelH = VIEW_H - 56;

    /* 背景压暗 */
    ctx.fillStyle = "rgba(24,28,40," + (0.42 * ease).toFixed(3) + ")";
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    /* 框：硬边 + 4px 硬阴影，和站上其它像素块一致 */
    ctx.fillStyle = "#434a5f";
    ctx.fillRect(panelX + 5, panelY + 5, panelW, panelH);
    ctx.fillStyle = "#dff6f5";
    ctx.fillRect(panelX, panelY, panelW, panelH);
    ctx.fillStyle = "#f4b41b";
    ctx.fillRect(panelX, panelY, panelW, 4);
    ctx.fillStyle = "#434a5f";
    ctx.fillRect(panelX, panelY, 4, panelH);
    ctx.fillRect(panelX + panelW - 4, panelY, 4, panelH);
    ctx.fillRect(panelX, panelY + panelH - 4, panelW, 4);

    const padX = panelX + 18;
    let y = panelY + 18;

    ctx.textBaseline = "top";
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillStyle = "#6f3e43";
    ctx.fillText(room.kicker, padX, y);
    y += 16;

    ctx.font = "bold 17px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillStyle = "#1b2030";
    ctx.fillText(room.title, padX, y);
    y += 26;

    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillStyle = "#434a5f";
    const limit = scene.typed;
    let budget = limit;
    for (let i = 0; i < room.lines.length; i++) {
      if (budget <= 0) break;
      const raw = room.lines[i];
      const lines = wrap(raw, 46);
      for (let k = 0; k < lines.length; k++) {
        if (budget <= 0) break;
        const piece = lines[k].slice(0, Math.max(0, Math.round(budget)));
        if (y < panelY + panelH - 40) ctx.fillText(piece, padX, y);
        y += 15;
        budget -= lines[k].length + 1;
      }
      if (raw === "") y += 4;
    }

    /* 底部提示条 */
    const hintY = panelY + panelH - 26;
    ctx.fillStyle = "#434a5f";
    ctx.fillRect(padX, hintY, panelW - 36, 1);
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillStyle = "#71aa34";
    const hint = room.href
      ? "Enter 去 " + room.href + "　Esc 回关卡"
      : "Esc 或任意方向键回关卡";
    ctx.fillText(hint, padX, hintY + 8);

    if (room.foot) {
      ctx.fillStyle = "#8c8f9c";
      ctx.fillText(room.foot.slice(0, 44), padX, hintY - 16);
    }

    /* 打开时的一道光带 */
    if (scene.anim < 1) {
      ctx.fillStyle = "rgba(255,255,255," + (0.5 * (1 - ease)).toFixed(3) + ")";
      ctx.fillRect(panelX, panelY + panelH * ease - 8, panelW, 8);
    }
  }

  function drawOverlay() {
    ctx.textBaseline = "top";
    if (scene.failed) {
      ctx.fillStyle = "rgba(24,28,40,0.86)";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.font = "bold 16px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = "#dff6f5";
      ctx.fillText("图集没加载出来。", 120, 130);
      ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = "#8c8f9c";
      ctx.fillText("下面把整关的内容用文字列出来了。", 120, 156);
      return;
    }
    if (player.dead) {
      ctx.fillStyle = "rgba(24,28,40,0.82)";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.font = "bold 18px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = "#e2574c";
      ctx.fillText("GAME OVER", 218, 124);
      ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = "#dff6f5";
      /* 文案不能只写「按 R」：触屏没有 R 键 */
      ctx.fillText(coarse ? "按「跳」或点画面，从头再来" : "按 R / 回车 / 空格，从头再来", coarse ? 190 : 196, 152);
    }
    if (flags.clear) {
      const a = flags.clearAt;
      ctx.fillStyle = "rgba(24,28,40," + (0.7 * a).toFixed(3) + ")";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.globalAlpha = a;
      ctx.font = "bold 20px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = "#f4b41b";
      ctx.fillText("关卡通关", 226, 116);
      ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = "#dff6f5";
      ctx.fillText("金币 " + player.coins + (coarse ? "　按「跳」再跑一次" : "　按 R 再跑一次"), coarse ? 196 : 208, 148);
      ctx.globalAlpha = 1;
    }
  }

  /* ---------------------------------------------------------
     13. 主循环
     --------------------------------------------------------- */
  const calm = !!(reduce && reduce.matches);
  let last = 0;
  let raf = 0;

  function frame(now) {
    raf = window.requestAnimationFrame(frame);
    if (!last) last = now;
    let dt = (now - last) / 1000;
    last = now;
    if (dt > 0.05) dt = 0.05;
    if (dt <= 0) return;

    if (!document.hidden && !scene.paused) {
      step(dt);
      stepParticles(dt);
    }

    ctx.save();
    if (camera.shake > 0) {
      const s = camera.shake * 6;
      ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    }
    if (scene.mode === "room") {
      drawBackground(Math.round(camera.x));
      drawWorld(now);
      drawRoom(now);
    } else {
      drawWorld(now);
      drawHud();
      drawOverlay();
    }
    ctx.restore();
  }

  document.addEventListener("visibilitychange", function () {
    last = 0;
    if (!sound.bgm) return;
    if (document.hidden) sound.bgm.pause();
    else if (sound.started && !sound.muted) {
      var pr = sound.bgm.play();
      if (pr && pr.catch) pr.catch(function () {});
    }
  });

  /* ---------------------------------------------------------
     14. 尺寸与启动
     --------------------------------------------------------- */
  function fit() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(320, Math.round(rect.width || VIEW_W));
    const h = Math.round((w * VIEW_H) / VIEW_W);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(canvas.width / VIEW_W, 0, 0, canvas.width / VIEW_W, 0, 0);
    ctx.imageSmoothingEnabled = false;
    if (world.ground) bakeGround();
  }

  function restart() {
    player.lives = 3;
    player.coins = 0;
    player.kills = 0;
    player.dead = false;
    player.dashT = 0;
    player.dashCd = 0;
    player.dashReady = true;
    player.slashT = 0;
    player.slashCd = 0;
    flags.clear = false;
    if (sound.bgm) sound.bgm.volume = 0.28;
    flags.clearAt = 0;
    flags.checkpoint = false;
    world.coins.forEach(function (c) { c.got = false; });
    world.blocks.forEach(function (b) {
      if (b.kind === "?" || b.kind === "$") { b.used = false; b.content = -1; }
      if (b.kind === "b") { b.dead = false; b.used = false; setSolid(b.col, b.row, 1); }
    });
    world.enemies.forEach(function (e) {
      e.alive = true;
      e.dying = 0;
      if (e.col !== undefined) e.x = e.col * TILE + 2;
    });
    resetPlayer(false);
    say("重新开始");
  }

  window.addEventListener("keydown", function (event) {
    if (event.code === "KeyR" && (player.dead || flags.clear)) {
      event.preventDefault();
      restart();
    }
    if (event.code === "Enter" && tryRestart()) event.preventDefault();
  });

  window.addEventListener("resize", fit);

  function boot() {
    buildWorld();
    Promise.all([
      loadImage("images/arcade/tiles.png"),
      loadImage("images/arcade/chars.png")
    ]).then(function (imgs) {
      atlas.tiles = imgs[0];
      atlas.chars = imgs[1];
      if (!atlas.tiles || !atlas.chars) {
        scene.failed = true;
        stage.classList.add("arcade--failed");
        say("图集没加载出来，下面是文字版内容");
        if (statusEl) statusEl.textContent = "图集没加载出来";
        return;
      }
      scene.ready = true;
      if (statusEl) statusEl.textContent = "";
      const loading = document.querySelector("[data-arcade-loading]");
      if (loading) loading.remove();
      bakeGround();
      fit();
      resetPlayer(false);
      raf = window.requestAnimationFrame(frame);
    });
  }

  /* ---------------------------------------------------------
     15. 调试口（测试与排错用，不对外承诺）
     --------------------------------------------------------- */
  window.HNYZ_ARCADE = {
    press: function (name, on) { setKey(name, !!on); },
    tick: function (dt) {
      stepParticles(dt);
      step(dt);
    },
    /* 调试口：把脚底放在第 row 行的顶面，水平中心对准 col 这一列
       place(44.5, 13) → 站在水管顶上；place(6, 15) → 站在地面上 */
    place: function (col, row) {
      const r = row === undefined ? GROUND_ROW : row;
      player.x = Math.round(col * TILE + (TILE - player.w) / 2);
      player.y = r * TILE - player.h;
      player.vx = 0;
      player.vy = 0;
      player.onGround = false;
      camera.x = Math.max(0, Math.min(LEVEL.cols * TILE - VIEW_W, player.x - VIEW_W * 0.42));
    },
    /* 调试口：直接给摇杆一个轴值（-1..1），传 null 松手。
       传数字 = 只推左右；传 [x, y] = 两个轴一起给，y 会真的触发跳 / 进水管。 */
    stick: function (v) {
      if (v === null || v === undefined) { stickRelease(); return; }
      const isPair = Array.isArray(v);
      const x = isPair ? Number(v[0]) || 0 : Number(v) || 0;
      const y = isPair ? Number(v[1]) || 0 : 0;
      const clamp = (n) => Math.max(-1, Math.min(1, n));
      stickAxis.x = clamp(x);
      stickAxis.id = -1;
      /* 纵向走和真实摇杆一样的路：过阈才动按键，且只触发一次 */
      const wantUp = clamp(y) < -STICK_V_TRIGGER;
      const wantDown = clamp(y) > STICK_V_TRIGGER;
      if (wantUp !== stickAxis.up) { stickAxis.up = wantUp; setKey("jump", wantUp); }
      if (wantDown !== stickAxis.down) { stickAxis.down = wantDown; setKey("down", wantDown); }
      stickAxis.y = clamp(y);
    },
    closePanel: dismissRoom,
    restart: restart,
    rotate: function () { landscape.toggle(); },
    get state() {
      return {
        ready: scene.ready,
        failed: scene.failed,
        paused: scene.paused,
        mode: scene.mode,
        lives: player.lives,
        coins: player.coins,
        x: player.x,
        y: player.y,
        onGround: player.onGround,
        axis: stickAxis.x,
        axisY: stickAxis.y,
        stickUp: stickAxis.up,
        stickDown: stickAxis.down,
        dir: player.dir,
        dashing: player.dashT > 0,
        dashReady: player.dashReady,
        dashCd: player.dashCd,
        slashing: player.slashT > 0,
        slashCd: player.slashCd,
        kills: player.kills,
        invuln: player.invuln,
        enemiesAlive: world.enemies.filter(function (e) { return e.alive; }).length,
        /* 给测试定位用：每只怪的位置与种类 */
        enemyList: world.enemies.map(function (e) {
          return { kind: e.kind, x: e.x, y: e.y, w: e.w, h: e.h, alive: e.alive, vx: e.vx };
        }),
        blocks: world.blocks.length,
        contents: world.blocks.filter(function (b) { return b.kind === "?"; }).length,
        coinsInLevel: world.coins.length,
        enemies: world.enemies.length,
        pipes: world.pipes.map(function (p) { return { col: p.col, room: p.room, solid: isSolid(p.col, p.top) }; }),
        landscape: landscape.on,
        rotateSupported: landscape.supported
      };
    }
  };

  if (lite2) {
    scene.paused = true;
    say("极致模式下不跑游戏。右上角可以退出机台，回到长页版。");
    const loading = document.querySelector("[data-arcade-loading]");
    if (loading) loading.remove();
  } else {
    boot();
  }
})();
