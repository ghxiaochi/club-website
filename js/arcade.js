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
  const stickzone = document.querySelector("[data-arcade-stickzone]");
  const stick = document.querySelector("[data-arcade-stick]");
  const nub = document.querySelector("[data-arcade-nub]");
  const exitBar = document.querySelector("[data-arcade-exitbar]");
  const exitText = document.querySelector("[data-arcade-exittext]");
  const exitGo = document.querySelector("[data-arcade-exitgo]");
  const exitBack = document.querySelector("[data-arcade-exitback]");
  const levelLabel = document.querySelector("[data-arcade-ver]");

  /* ---------------------------------------------------------
     0. 常量
     --------------------------------------------------------- */
  const TILE = 18;
/* 角色格子：char s 图集是 9 列 x 28px。武士素材每帧 40x29，
   重排进 28x28 的格子（见 tools/build-samurai-sprites.py）。 */
const CHAR_CELL = 28;
/* 角色格子里脚底离格底留几像素：素材每一帧都按「最底 3 行像素的
   水平中心」对齐到这一行，见 tools/build-samurai-sprites.py。 */
const CHAR_FOOT = 3;
  const VIEW_W = 576;
  const VIEW_H = 324;
  const GROUND_ROW = 15;
  const ROWS = 18;

  /* ---------------------------------------------------------
     0b. UI 配色与字体
     ---------------------------------------------------------
     HUD、结算页、标题画面、选关大殿全都从这一组取色 ——
     以前每处各写各的十六进制，改一次要满文件找。 */
  const UI = {
    ink: "#05070b",     /* 最底的墨黑：整屏底色 */
    plate: "#0b111a",   /* 面板底 */
    plate2: "#111722",  /* 面板高一层（选中、悬停） */
    line: "#1d2a3a",    /* 面板描边 */
    cyan: "#22e3e8",    /* 主强调：刀光、进度、选中 */
    red: "#ff2e63",     /* 危险：受击、GAME OVER、BOSS */
    gold: "#ffc233",    /* 奖励：通关、金币、打过的那关 */
    bone: "#ece6dc",    /* 正文白。不用纯白：暗底上纯白会刺眼 */
    dim: "#6b7f99"      /* 次要文字 */
  };
  const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";

  /* 「这份脚本是被页面加载的，还是被测试 eval 进来的」。
     真页面走 <script src>，执行期 document.currentScript 指向那个标签；
     测试一律用 window.eval()，那里 currentScript 恒为 null。
     标题画面只在真页面里出现 —— 测试直接落在关卡里，
     20 套既有用例「boot 完之后就在关卡里」的前提不用改一个字。 */
  const REAL_LOAD = !!document.currentScript;

  const SPEED = 150;
  const ACCEL_GROUND = 1500;
  const ACCEL_AIR = 980;
  const JUMP = -392;
  const GRAVITY = 980;
  const FALL_MAX = 470;
  const COYOTE = 0.11;
  const BUFFER = 0.15;
  const STOMP_BOUNCE = -258;
  const SPRING_VY = -640;
  const MAX_PARTICLES = 220;

  /* 翻滚（roll）：死亡细胞那个动作 —— 贴着地面滚过去，全程无敌。
     起点是「按下方向键 + 斩」，不是单独的按键：手不用离开两个键。
     落地重置，斩中敌人也重置 —— 所以「滚进去一刀、再滚出来」是主节奏；
     空中只能用一次，不能靠连滚飞越整关。
     ROLL_TIME 比原来的冲刺长（0.15 → 0.34），因为是「滚过去」不是「闪过去」，
     0.15 秒在 60fps 下只有 9 帧，眼睛跟不上，看着像瞬移。
     ROLL_HEIGHT 是滚起来之后身体压扁到的高度比例。 */
  const ROLL_SPEED = 430;
  const ROLL_TIME = 0.34;
  const ROLL_COOLDOWN = 0.16;
  const ROLL_SQUASH = 0.55;
  /* 空中翻滚的重力倍率：1 = 和平常下落一样重。
     打过折（0.55）的话空中滚起来是飘的，滚完一圈人还悬在半空，
     看着像「空中二段跳」而不是「团起身往下掉」。 */
  const ROLL_AIR_GRAVITY = 1;
  /* 命中顿帧：砍中人的那一瞬把整场冻住几十毫秒。
     武士零那种「一刀切进去」的手感九成来自这一下，
     没有它，刀光和掉血就是两张图叠着放。 */
  const HIT_STOP = 0.052;
  /* 伤害管线：参数照抄 Dead Cells 逆向材料 §2.4.1 的表，一个不取整。
     材料里生命是几百上千的连续值，这里沿用「1 格 = 1 点」，
     所以乘子和阈值都照原样留着，靠单位的 maxLife 决定生效位置。 */
  const DMG = {
    itemBonus: 0.25,       /* ItemDamageBonus：每 itemLevel +25% */
    weaponDR: 0.01,        /* WeaponActiveDamageReduction：每级减 1% */
    talismanDR: 0.05,      /* TalismanDamageReduction：每级减 5% */
    maxDR: 0.3,            /* MaxDamageReduction：减伤封顶 30% */
    critMul: 2,            /* CriticalHitMul */
    truePct: 0.2,          /* TrueDamagePct：这一份回不了血 */
    rally: 0.12,           /* RallyEffect：每次命中进回复池的比例 */
    rallyCap: 0.2,         /* RallyEffectCap：回复池上限（占最大生命） */
    rallyDelay: 0.3,       /* RallyEffectLoss[0]：停手多久后开始流失 */
    rallyLoss: 0.08,       /* RallyEffectLoss[1]：每秒扣最大生命的 8% */
    breachThreshold: 100,  /* BreachThreshold：固定阈值，不吃等级缩放 */
    breachDecay: 20,       /* BreachDecay /s */
    breachStun: 1.4,       /* BreachStun 秒 */
    softCapBoss: [0, 0.15] /* §2.4.4 Boss 默认档：[min, max] × 最大生命 */
  };
  /* 斩击（slash）：身前一个判定框，持续时间极短，一刀必杀。
     玩家自己仍是 3 条命。 */
  const SLASH_TIME = 0.13;
  const SLASH_COOLDOWN = 0.22;
  const SLASH_REACH = 30;
  const SLASH_HEIGHT = 30;
  /* 连斩（chain）：连续砍死不断档，每命中一次刷新计时。
     连得越久斩击越短，这就是「越打越快」的来源 ——
     不靠加伤害，靠把出手的间隔压掉，手感才对得上武士零。
     CHAIN_WINDOW 是两个击杀之间允许的空档，超时归零。 */
  /* 瞄准：斩击按推的方向出刀（万向）。没推方向就按朝向横斩。 */
  const AIM_DEAD = 0.28;
  /* 出刀带一小段位移：沿刀的方向往前送；斜着或往上砍再带一点起跳。 */
  const SLASH_LUNGE = 170;
  const SLASH_HOP = 210;
  /* 拔刀起手：刀从鞘里抽出来的那一下。连斩时不重复。 */
  const DRAW_TIME = 0.09;
  /* 落地帧的播放时长：2 帧（land_00/01）刚好一小段，再长就拖沓了 */
  const HERO_LAND_TIME = 0.11;
  const CHAIN_WINDOW = 2.2;
  const CHAIN_LEVELS = [
    { at: 0, cd: SLASH_COOLDOWN },   /* 0~2 连：原速 */
    { at: 3, cd: 0.16 },             /* 3 连：快一档 */
    { at: 6, cd: 0.11 },             /* 6 连：再快 */
    { at: 10, cd: 0.075 }            /* 10 连：几乎不停 */
  ];
  /* 每跨过一个里程碑给一枚币，屏幕中央弹一句。
     里程碑取 3 / 6 / 10，和上面提速的档位对齐，玩家能猜到「快了」和「有奖励」是同一件事。 */
  const CHAIN_MILESTONES = { 3: "连斩 ×3", 6: "连斩 ×6", 10: "连斩 ×10" };
  /* 空中下劈：空中按斩，人直直砸下去，砸到的东西一并劈开。
     PLOW_SPEED 比自由落体快得多，所以看着是「人主动砸下来」而不是掉下来。 */
  const PLOW_SPEED = 760;
  const PLOW_TIME = 0.55;
  /* 下砸：空中按住下再按斩，原地砸到底，落地震出一圈冲击波。
     比下劈更快更直（下劈还留着水平余速，下砸把水平速度几乎清零），
     代价是砸完有一小段硬直 —— 开团的起手，不是赶路的位移。
     SLAM_SHOCK 是冲击波的横向半径，砸地那一下把范围内的怪全掀翻。 */
  const SLAM_SPEED = 980;
  const SLAM_TIME = 0.6;
  const SLAM_SHOCK = 66;
  const SLAM_LOCK = 0.16;

  /* BOSS：每个动作只有一份数据。
     wind 是预告时长，active 是判定真正生效的时长，recover 是收招窗口。
     预告画的那个矩形（boss.box）就是用这里的数值算出来的，
     判定也读同一个框 —— 看得到的危险区和真的会打到的区域永远一致。 */
  const BOSS_CFG = {
    hp: 6,
    w: 40,
    h: 46,
    walk: 34,
    think: 1.15,
    phaseAt: [4, 2],          /* 血降到 4 / 2 时换阶段 */
    swap: 0.9,                /* 换阶段的停顿，玩家读新规则的时间 */
    die: 1.9,
    sweep: { wind: 0.55, active: 0.18, recover: 1.75, reach: 58, tall: 40 },
    charge: { wind: 0.72, active: 0.5, recover: 1.95, reach: 150, tall: 40, speed: 300 },
    /* 第三招：举刀砸地，在身前立起一根通到头顶的柱子。
       sweep 是低扫（跳过去）、charge 是走廊（上窄台）、slam 是立柱（只能滚过去）。
       三招各封一条解法，躲法才不是「一直跳」这一招通吃。
       tall 96 是量出来的：玩家跳最高约 78px（JUMP 392² / 2G），
       立柱必须高过它，否则这招又变成一次跳跃就能过。 */
    slam: { wind: 0.68, active: 0.26, recover: 1.55, reach: 74, tall: 96 }
  };

  /* 阶段越靠后，收招窗口越短 —— 不改伤害、不改预告，只把「白给的惩罚时间」收走。
     第一阶段给满（让人学会看预告），第二阶段收 15%，第三阶段收 30%：
     0.7 是下限，再短下去玩家砍完一刀还没退出硬直就又挨打，等于不给机会。 */
  function bossRecoverScale() {
    return boss.phase >= 3 ? 0.7 : boss.phase === 2 ? 0.85 : 1;
  }
  /* 出招的犹豫时间也按阶段压：第三阶段几乎没有站着不动的时候 */
  function bossThinkScale() {
    return boss.phase >= 3 ? 0.62 : boss.phase === 2 ? 0.82 : 1;
  }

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
  const MAIN = {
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
      { col: 79, level: 4 },
      { col: 44, level: 1 },
      { col: 86, level: 2 },
      { col: 116, level: 5 },
      { col: 150, level: 3 },
      /* 最后一根：通向 BOSS 竞技场。
         放 188：避开 183 那个问号块（水管立起来会把人卡在管子里顶不到砖），
         也避开 186/187 两只怪的出生点。 */
      { col: 188, level: 6 }
    ],

    checkpoint: 100
  };

  /* ---------------------------------------------------------
     2. 方块里的一行字
     ---------------------------------------------------------
     撞开问号方块，不弹窗、不暂停，只在方块上方浮出一行字。
     玩家可以接着跑、接着跳 —— 介绍不该把人钉在原地。
     按出现顺序对应，12 个问号方块各拿一句。
     --------------------------------------------------------- */
  const LINES = [
    "欢迎来到衡南一中编程社官网",
    "做完比完美更重要",
    "零基础也能来，从点亮第一颗 LED 开始",
    "作品都在 GitHub 上，每天早上更新",
    "每周两次，每次一小时",
    "不知道从哪开始，就去资源墙",
    "零基础能来，也不用自己带电脑",
    "留一句话给下一个人看",
    "QQ 群 1098931492，来坐坐",
    "一块能自己接线的板子",
    "十次机会，猜中以后数 3-2-1",
    "圆屏描点画函数"
  ];

  /* 浮字：一次只留一条，新的顶掉旧的。
     打字机慢慢浮出来，停一会儿，再淡掉 —— 全程不暂停游戏。 */
  const FLOAT_LIFE = 3.2;
  const FLOAT_CHARS_PER_SEC = 30;
  const floatText = { text: "", life: 0, total: FLOAT_LIFE, x: 0, y: 0, shown: 0, len: 0 };

  function showFloat(text, col, row) {
    floatText.text = text;
    floatText.len = text.length;
    floatText.shown = 0;
    floatText.life = FLOAT_LIFE;
    floatText.total = FLOAT_LIFE;
    floatText.x = col * TILE + TILE / 2;
    floatText.y = row * TILE - 10;
    say(text);
  }

  function stepFloat(dt) {
    if (floatText.life <= 0) return;
    floatText.life = Math.max(0, floatText.life - dt);
    floatText.shown = Math.min(floatText.len, floatText.shown + dt * FLOAT_CHARS_PER_SEC);
  }

  function drawFloatText(camX) {
    if (floatText.life <= 0 || !floatText.text) return;
    const age = floatText.total - floatText.life;
    /* 慢慢浮现：前 0.3s 淡入并上浮，末 0.6s 淡出 */
    const fadeIn = Math.min(1, age / 0.3);
    const fadeOut = Math.min(1, floatText.life / 0.6);
    const alpha = Math.min(fadeIn, fadeOut);
    const lift = (1 - Math.min(1, age / 0.45)) * 8;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";

    const shown = floatText.text.slice(0, Math.round(floatText.shown));
    const full = ctx.measureText ? ctx.measureText(floatText.text).width : floatText.len * 11;
    const w = Math.ceil(full) + 18;
    const h = 22;
    let bx = floatText.x - camX - w / 2;
    bx = Math.max(4, Math.min(VIEW_W - w - 4, bx));
    const by = Math.max(4, floatText.y - h - lift);

    /* 硬边小标签：深底浅字，和机台其它像素块一致 */
    ctx.fillStyle = "#080c14";
    ctx.fillRect(bx, by, w, h);
    ctx.fillStyle = "#ffc233";
    ctx.fillRect(bx, by, w, 2);
    /* 指向方块的小尖角 */
    const tipX = Math.max(bx + 6, Math.min(bx + w - 6, floatText.x - camX));
    ctx.fillStyle = "#080c14";
    ctx.fillRect(tipX - 3, by + h, 6, 3);

    ctx.fillStyle = "#bfb8c9";
    ctx.fillText(shown, bx + 9, by + h / 2 + 1);
    ctx.restore();
  }

  /* ---------------------------------------------------------
     3. 世界
     --------------------------------------------------------- */
  const SCALE = 2; /* 内部按 2 倍分辨率画：像素块仍然对齐，文字才不糊 */

  /* ---------------------------------------------------------
     1b. 三根水管各通的短关
     ---------------------------------------------------------
     每关 60~64 格：够放一段路、一个坑、几只怪、几枚币，
     关底是旗杆 —— 到了旗杆，这一关的出口链接才出现。
     短关里没有水管（不会套娃），pipes 留空数组。

     exit 是关底给出的出口：点它或按 Enter 走人，指向该关对应的试玩页。
     --------------------------------------------------------- */
  function makeSub(opts) {
    return {
      cols: opts.cols,
      flagX: opts.flagX,
      zones: [[0, opts.zone || "day"]],
      pits: opts.pits || [],
      bricks: opts.bricks || [],
      floats: opts.floats || [],
      coins: opts.coins || [],
      springs: opts.springs || [],
      hazards: opts.hazards || [],
      movers: opts.movers || [],
      walkers: opts.walkers || [],
      flyers: opts.flyers || [],
      spikers: opts.spikers || [],
      pipes: [],
      checkpoint: opts.checkpoint || Math.floor(opts.cols / 2),
      /* 竞技场关：没有旗杆判定，打赢 BOSS 才算过 */
      boss: !!opts.boss,
      name: opts.name,
      exit: opts.exit,
      /* 这一关的问号块说这一关的话；不给就用主页那十二句 */
      lines: opts.lines || null
    };
  }

  /* 关 A：Arduino 仿真器 —— 入门难度，宽路、少怪 */
  const SUB_A = makeSub({
    name: "WORLD 1-A",
    zone: "dawn",
    cols: 62,
    flagX: 58,
    pits: [[24, 26]],
    bricks: [
      [11, 8, "?"], [11, 9, "B"],
      [11, 16, "$"], [11, 17, "B"], [11, 18, "?"],
      [10, 30, "b"], [10, 31, "B"], [10, 32, "?"], [10, 33, "B"], [10, 34, "b"],
      [11, 44, "?"], [11, 45, "$"],
      [11, 52, "B"], [11, 53, "?"]
    ],
    floats: [[12, 23, 27], [12, 38, 41]],
    coins: [
      [9, 8], [9, 9],
      [10, 16], [10, 17], [10, 18],
      [11, 23], [11, 24], [11, 25], [11, 26], [11, 27],
      [9, 31], [9, 32],
      [11, 38], [11, 39], [11, 40], [11, 41],
      [10, 44], [10, 45],
      [9, 53]
    ],
    springs: [],
    hazards: [],
    movers: [],
    walkers: [14, 36, 48],
    flyers: [[40, 9]],
    spikers: [],
    checkpoint: 30,
    exit: { href: "arduino.html", label: "进 Arduino 仿真器" },
    lines: [
      "这一关通向一块能自己接线的板子",
      "线要接对：信号脚一头，地一头",
      "按钮按下是低电平，松开才是高",
      "示例改改就能跑，不用怕弄坏",
      "仿真器里跑通了，再烧进真板子"
    ]
  });

  /* 关 B：杂鱼猜数字 —— 中等难度，坑多一格、有移动踏板 */
  const SUB_B = makeSub({
    name: "WORLD 1-B",
    zone: "day",
    cols: 64,
    flagX: 60,
    pits: [[20, 22], [34, 37]],
    bricks: [
      [11, 7, "?"],
      [11, 13, "B"], [11, 14, "$"], [11, 15, "?"],
      [10, 26, "b"], [10, 27, "?"], [10, 28, "b"],
      [11, 42, "?"], [11, 43, "B"], [11, 44, "$"],
      [11, 52, "?"], [11, 53, "b"]
    ],
    floats: [[12, 19, 23], [12, 33, 38]],
    coins: [
      [10, 7],
      [10, 14], [10, 15],
      [11, 19], [11, 20], [11, 21], [11, 22], [11, 23],
      [9, 27],
      [11, 33], [11, 34], [11, 35], [11, 36], [11, 37], [11, 38],
      [10, 42], [10, 43], [10, 44],
      [10, 52]
    ],
    springs: [47],
    hazards: [[30, 32]],
    movers: [
      { col: 56, row: 11, w: 54, h: 10, axis: "x", range: 42, speed: 1.1 }
    ],
    walkers: [11, 29, 41, 51],
    flyers: [[24, 9], [45, 8]],
    spikers: [38],
    checkpoint: 32,
    exit: { href: "zaco.html", label: "去猜一次数字" },
    lines: [
      "这一关通向一个猜数字的小游戏",
      "只有十次机会，猜中会数 3-2-1",
      "它是用真的 Arduino 代码跑的",
      "杂鱼～猜不中会一直笑你",
      "机会用完了，它就不让你再猜了"
    ]
  });

  /* 关 C：描点画函数 —— 最难，尖刺 + 弹簧 + 窄台 */
  const SUB_C = makeSub({
    name: "WORLD 1-C",
    zone: "dusk",
    cols: 66,
    flagX: 62,
    pits: [[18, 20], [31, 34], [48, 51]],
    bricks: [
      [11, 6, "?"],
      [10, 12, "b"], [10, 13, "?"], [10, 14, "b"],
      [11, 24, "?"], [11, 25, "$"],
      [10, 38, "B"], [10, 39, "?"], [10, 40, "B"],
      [11, 55, "?"], [11, 56, "b"],
      [11, 45, "$"]
    ],
    floats: [[12, 17, 21], [12, 30, 35], [12, 47, 52]],
    coins: [
      [10, 6],
      [9, 13],
      [11, 17], [11, 18], [11, 19], [11, 20], [11, 21],
      [10, 24], [10, 25],
      [11, 30], [11, 31], [11, 32], [11, 33], [11, 34], [11, 35],
      [9, 39],
      [11, 47], [11, 48], [11, 49], [11, 50], [11, 51], [11, 52],
      [10, 55], [10, 56]
    ],
    springs: [27, 43],
    hazards: [[22, 23], [36, 38]],
    movers: [
      { col: 42, row: 10, w: 44, h: 10, axis: "y", range: 50, speed: 1.3 }
    ],
    walkers: [10, 26, 37, 54],
    flyers: [[28, 9], [44, 8], [58, 9]],
    spikers: [16, 46],
    checkpoint: 33,
    exit: { href: "drawfunc.html", label: "去画一条函数" },
    lines: [
      "这一关通向一块圆屏",
      "写一条式子，它就照着描点",
      "显函数、极坐标、参数方程都行",
      "sin 和 cos 在圆上最好看",
      "拖一下能平移，滚一下能缩放"
    ]
  });

  /* 关 D：光场 —— 灯与硬件那一面 */
  const SUB_D = makeSub({
    name: "WORLD 1-D",
    zone: "day",
    cols: 60,
    flagX: 56,
    pits: [[16, 18], [30, 32], [44, 46]],
    bricks: [
      [11, 10, "?"], [11, 11, "b"],
      [10, 22, "B"], [10, 23, "?"], [10, 24, "B"],
      [11, 38, "?"], [11, 39, "$"],
      [11, 50, "?"],
      [12, 33, "b"], [12, 49, "b"]
    ],
    floats: [[12, 15, 19]],
    coins: [
      [10, 10], [9, 11],
      [11, 15], [11, 16], [11, 17], [11, 18], [11, 19],
      [9, 22], [9, 24], [9, 26],
      [11, 33],
      [10, 38],
      [11, 41], [11, 42],
      [10, 50], [10, 55]
    ],
    springs: [22, 48],
    hazards: [[35, 36], [42, 43]],
    movers: [
      { col: 20, row: 9, w: 44, h: 10, axis: "x", range: 40, speed: 1.1 }
    ],
    walkers: [8, 9, 24, 25, 38, 39, 52, 53],
    flyers: [[20, 8], [36, 9], [50, 8]],
    spikers: [12, 26, 40],
    checkpoint: 28,
    exit: { href: "halo.html", label: "去看光场" },
    lines: [
      "这一关通向一块光场",
      "灯是编程里最直观的输出",
      "一根线，一个亮度，一次呼吸",
      "硬件那一面，从这里开始看",
      "光场里的灯是社团自己点的"
    ]
  });

  /* 关 E：小恐龙天梯 —— 跑和跳的手感，跟这一关是通的 */
  const SUB_E = makeSub({
    name: "WORLD 1-E",
    zone: "dusk",
    cols: 68,
    flagX: 64,
    pits: [[14, 17], [28, 31], [42, 45], [56, 59]],
    bricks: [
      [11, 9, "?"],
      [11, 22, "B"], [11, 23, "?"], [11, 24, "B"],
      [10, 36, "b"], [10, 37, "?"], [10, 38, "b"],
      [11, 50, "$"], [11, 51, "?"],
      [12, 62, "b"]
    ],
    floats: [[12, 13, 18], [12, 41, 46]],
    coins: [
      [10, 9],
      [11, 13], [11, 14], [11, 15], [11, 16], [11, 17], [11, 18],
      [9, 22], [9, 24],
      [11, 28], [11, 29], [11, 30], [11, 31],
      [9, 37],
      [11, 41], [11, 42], [11, 43], [11, 44], [11, 45], [11, 46],
      [10, 50],
      [10, 62]
    ],
    springs: [20, 47],
    hazards: [[23, 24], [37, 38]],
    movers: [
      { col: 33, row: 9, w: 44, h: 10, axis: "y", range: 56, speed: 1.3 }
    ],
    walkers: [6, 7, 21, 22, 36, 37, 50, 51],
    flyers: [[20, 8], [34, 9], [48, 8], [62, 9]],
    spikers: [10, 25, 39, 53],
    checkpoint: 32,
    exit: { href: "dino.html", label: "去爬小恐龙天梯" },
    lines: [
      "这一关通向小恐龙天梯",
      "跑一局，看你能排到第几",
      "分数存在浏览器里，不用登录",
      "手感跟这一关是通的",
      "再往上就是别人的记录了"
    ]
  });

  /* 关 F：BOSS 竞技场
     ---------------------------------------------------------
     这一关不长（44 格），也没有旗杆判定：打赢才算过。
     两边各一段窄台，是给「横冲」留的躲法 —— 冲过来时跳上去就躲开了。
     台子放在第 11 行（离地 4 格），站在地面起跳刚好够得着。 */
  const BOSS_ARENA = makeSub({
    name: "WORLD 1-F",
    zone: "dusk",
    cols: 46,
    flagX: 44,
    pits: [],
    bricks: [],
    floats: [[11, 4, 8], [11, 36, 40]],
    /* 金币撒在两头窄台上方和场地中间：
       躲横冲的时候顺手吃，打完 BOSS 再看一眼数字。
       竞技场不放问号块 —— 打 BOSS 的中途冒出一行介绍会散神。 */
    coins: [
      [10, 4], [10, 5], [10, 6], [10, 7], [10, 8],
      [10, 36], [10, 37], [10, 38], [10, 39], [10, 40],
      [13, 18], [13, 22], [13, 26]
    ],
    springs: [],
    hazards: [],
    movers: [],
    walkers: [],
    flyers: [],
    spikers: [],
    checkpoint: 4,
    boss: true,
    exit: { href: "projects.html", label: "去作品墙看看" },
    lines: []
  });

  /* 关卡表。第 0 关是主关（原来的 LEVEL），1~5 是五根水管各通的短关，
     第 6 关是 BOSS 竞技场。
     短关比主关短：cols 60 上下，够放一段路 + 一个关底。 */
  let level = MAIN;
  let levelIndex = 0;
  const LEVELS = [MAIN, SUB_A, SUB_B, SUB_C, SUB_D, SUB_E, BOSS_ARENA];
  let solid = new Uint8Array(level.cols * ROWS);
  const world = {
    blocks: [],
    coins: [],
    springs: [],
    hazards: [],
    movers: [],
    pipes: [],
    enemies: [],
    /* 斩线：命中瞬间往身后甩的一道短线，0.2s 内淡掉 */
    bolts: [],
    /* 打击火花：命中点炸开的一条 9 帧序列（fx_hit.png），0.16s 播完 */
    fx: [],
    /* 冲击波：下砸落地震出的扩散环，0.3s 内从中心推到 SLAM_SHOCK 并淡掉 */
    shocks: [],
    ground: null
  };

  function idx(col, row) { return row * level.cols + col; }

  /* 换关：solid 数组长度随 cols 变，不能沿用旧的 */
  function resetWorld() {
    solid = new Uint8Array(level.cols * ROWS);
    world.blocks.length = 0;
    world.coins.length = 0;
    world.springs.length = 0;
    world.hazards.length = 0;
    world.movers.length = 0;
    world.bolts.length = 0;
    world.fx.length = 0;
    world.shocks.length = 0;
    world.pipes.length = 0;
    world.enemies.length = 0;
    world.ground = null;
  }
  function setSolid(col, row, v) {
    if (col < 0 || col >= level.cols || row < 0 || row >= ROWS) return;
    solid[idx(col, row)] = v;
  }
  /* 越界左右算实心：防止跑出关卡；上下不算：掉下去就是掉下去 */
  function isSolid(col, row) {
    if (col < 0 || col >= level.cols) return true;
    if (row < 0 || row >= ROWS) return false;
    return solid[idx(col, row)] === 1;
  }
  function pitAt(col) {
    for (let i = 0; i < level.pits.length; i++) {
      if (col >= level.pits[i][0] && col <= level.pits[i][1]) return true;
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
    SPIKE: 168,
    HEART: 44,
    HEART_EMPTY: 46
  };
  /* 角色图集 9 列 x 4 行，来源见 tools/build-samurai-sprites.py：
       第 0 行 0..8   玩家（跑 6 + 站 3）
       第 1 行 9..17  走地怪（跑 3 + 站 2 + 挥刀 2 + 跳 2）
       第 2 行 18..26 飞行怪（青绿幽灵）
       第 3 行 27..35 刺球（重甲血色）
     PLAYER 取 0（跑循环的第一帧，站定时也用它），
     WALK 是走地怪跑循环的起点，WALK_COUNT 是循环长度。 */
  const C = {
    PLAYER: 0,
    RUN_COUNT: 6,
    IDLE: 6,
    IDLE_COUNT: 2,
    ATTACK: 8,
    WALK: 9,
    WALK_COUNT: 6,
    FLY: 18,
    FLY_COUNT: 4,
    SPIKE: 27
  };

  /* 把一只地面怪挪到最近的「身体不在墙里、脚下有地」的位置。
     关卡数据里写的是列号，而水管会占两列、砖块会占单列 ——
     怪正好落进这些格子里时，stepEnemies 的 wall 判定每帧都恒真，
     于是每帧换一次向，看着就是原地抽搐。
     返回 true 表示真的挪过位置。 */
  function snapEnemyToFree(e) {
    const footRow = Math.floor((e.y + e.h + 2) / TILE);
    const midRow = Math.floor((e.y + e.h / 2) / TILE);
    const topRow = Math.floor(e.y / TILE);
    function free(x) {
      const c0 = Math.floor(x / TILE);
      const c1 = Math.floor((x + e.w - 1) / TILE);
      for (let c = c0; c <= c1; c++) {
        if (isSolid(c, midRow) || isSolid(c, topRow)) return false;
      }
      return isSolid(Math.floor((x + e.w / 2) / TILE), footRow);
    }
    if (free(e.x)) return false;
    const base = e.x;
    const limit = level.cols * TILE - e.w;
    for (let d = 1; d <= 16; d++) {
      for (let s = -1; s <= 1; s += 2) {
        const x = base + s * d * TILE;
        if (x < 0 || x > limit) continue;
        if (free(x)) { e.x = x; return true; }
      }
    }
    return false;
  }

  function buildWorld() {
    resetWorld();
    /* 地面 */
    for (let col = 0; col < level.cols; col++) {
      if (pitAt(col)) continue;
      for (let row = GROUND_ROW; row < ROWS; row++) setSolid(col, row, 1);
    }

    /* 砖与问号方块 */
    level.bricks.forEach(function (item) {
      const row = item[0], col = item[1], kind = item[2];
      setSolid(col, row, 1);
      world.blocks.push({ col: col, row: row, kind: kind, used: false, bump: 0, content: -1 });
    });

    /* 浮空台：整段都是实心砖，顶面可以站 */
    level.floats.forEach(function (f) {
      const row = f[0];
      for (let col = f[1]; col <= f[2]; col++) {
        setSolid(col, row, 1);
        world.blocks.push({ col: col, row: row, kind: "F", used: true, bump: 0, content: -1 });
      }
    });

    /* 金币 */
    level.coins.forEach(function (item) {
      world.coins.push({ col: item[1], row: item[0], got: false, phase: Math.random() * 6.28 });
    });

    /* 弹簧 */
    level.springs.forEach(function (col) {
      world.springs.push({ col: col, row: GROUND_ROW - 1, compress: 0 });
    });

    /* 地面尖刺 */
    level.hazards.forEach(function (span) {
      for (let col = span[0]; col <= span[1]; col++) {
        world.hazards.push({ col: col, row: GROUND_ROW - 1 });
      }
    });

    /* 会动的踏板 */
    level.movers.forEach(function (m) {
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
    level.pipes.forEach(function (p) {
      const col = p.col;
      const top = GROUND_ROW - 2;
      world.pipes.push({ col: col, top: top, level: p.level });
      setSolid(col, top, 1);
      setSolid(col + 1, top, 1);
      setSolid(col, top + 1, 1);
      setSolid(col + 1, top + 1, 1);
    });

    /* 怪 */
    level.walkers.forEach(function (col) {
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
        /* 血量：§2.3 的 enemy life 在这里统一按「1 格」记。
           本作没有材料里的 tier 体系，数值照抄会凭空改平衡，
           所以只接结构（hp / maxLife 两个字段），
           一格血仍然是「一刀一个」。 */
        hp: 1,
        maxLife: 1,
        anim: Math.random() * 3
      });
    });
    level.flyers.forEach(function (item) {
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
        hp: 1,
        maxLife: 1,
        anim: 0
      });
    });
    level.spikers.forEach(function (col) {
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
        hp: 1,
        maxLife: 1,
        anim: 0
      });
    });

    /* 地面怪出生后先挪出墙里：水管占两列、砖块占单列，
       落在里面会每帧换向（原地抽搐）。挪不动就留着，测试会报出来。 */
    for (let i = 0; i < world.enemies.length; i++) {
      const e = world.enemies[i];
      if (e.kind !== "flyer") snapEnemyToFree(e);
    }

    resetBoss();
    bakeGround();
  }

  /* 地面整条预渲染：每帧只画一次，省掉上百次 drawImage */
  function bakeGround() {
    const w = level.cols * TILE;
    const h = (ROWS - GROUND_ROW) * TILE;
    const off = document.createElement("canvas");
    off.width = w;
    off.height = h;
    const c = off.getContext("2d");
    if (!c || !atlas.tiles) return;
    c.imageSmoothingEnabled = false;
    for (let col = 0; col < level.cols; col++) {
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
        /* 往下每一层压一档暗：地表只留一条亮边，越深越黑。
           不压的话整块地都是同一个亮度，画面下半张会糊成一片。 */
        if (!top) {
          c.fillStyle = "rgba(4,3,8," + Math.min(0.62, (row - GROUND_ROW) * 0.3) + ")";
          c.fillRect(col * TILE, (row - GROUND_ROW) * TILE, TILE, TILE);
        }
      }
    }
    world.ground = off;
  }

  /* ---------------------------------------------------------
     4. 图集
     --------------------------------------------------------- */
  const atlas = { tiles: null, chars: null, hero: null, fx: null };

  /* 主角与打击特效：Dead Cells 复刻包切出来的真帧（tools/build-deadcells-hero.py）。
     和背景层同一个口径 —— 单独加载、单独兜底：缺了就只有玩家一个人退回
     chars.png 第 0 行的旧样子，不会把整台机子判成 failed。 */
  const HERO = {
    IDLE: 0, IDLE_COUNT: 4,
    RUN: 9, RUN_COUNT: 6,
    ATK: 18, ATK_COUNT: 4,
    ROLL: 27, ROLL_COUNT: 6,
    JUMP: 36, JUMP_COUNT: 3,
    LAND: 45, LAND_COUNT: 2,
    DASH: 54, DASH_COUNT: 3
  };
  /* 打击特效条：9 帧 48×32，命中瞬间顺着刀的方向甩出去 */
  const FX_CELL_W = 48;
  const FX_CELL_H = 32;
  const FX_COUNT = 9;

  /* 视差背景层：单独加载、单独兜底。
     tiles/chars 缺任何一张都会把整台机子判成 failed，背景层不该有这种权力 ——
     缺了就直接退回下面画折线山的老路子。 */
  /* 视差道具：三张拱廊 + 一张近景道具。全部缺失时 drawParallax 返回 false，
     drawBackground 退回折线山，绝不参与 tiles/chars 的失败判据。 */
  const bg = { arch: [], near: null };

  function loadBackground() {
    Promise.all([
      loadImage("images/arcade/parallax_arch_0.png"),
      loadImage("images/arcade/parallax_arch_1.png"),
      loadImage("images/arcade/parallax_arch_2.png"),
      loadImage("images/arcade/parallax_near.png")
    ]).then(function (imgs) {
      bg.arch = [imgs[0], imgs[1], imgs[2]].filter(function (m) { return !!m; });
      bg.near = imgs[3];
    });
  }

  /* 主角与打击特效单独一档加载。失败即 null，绘制端各自退回旧素材。 */
  function loadActorArt() {
    Promise.all([
      loadImage("images/arcade/hero.png"),
      loadImage("images/arcade/fx_hit.png")
    ]).then(function (imgs) {
      atlas.hero = imgs[0];
      atlas.fx = imgs[1];
    });
  }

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
    const cell = CHAR_CELL;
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

  /* 带变形的角色绘制：绕「脚底中心」旋转 + 压扁/拉长 + 抖动。
     所有的动作动画都走这里，而不是给每个动作新画一套贴图 ——
     24×24 的像素小人一共就那几帧，硬画出来反而糊。
     绕脚底转是关键：绕中心转会让人在半空打转，绕脚底才会像「贴地翻」。
     opts: { rot, sx, sy, lift, alpha }
     （sx/sy 是缩放，lift 是额外的向上位移，alpha 缺省 1） */
  function drawCharX(index, dx, dy, flip, opts) {
    if (!atlas.chars) return;
    const o = opts || {};
    const cell = CHAR_CELL;
    const sx = (index % 9) * cell;
    const sy = Math.floor(index / 9) * cell;
    const kx = o.sx == null ? 1 : o.sx;
    const ky = o.sy == null ? 1 : o.sy;
    const rot = o.rot || 0;
    const lift = o.lift || 0;
    if (o.alpha != null) ctx.globalAlpha = o.alpha;
    ctx.save();
    /* 支点放在脚底正中。软件要求：x 交给 dx、脚底交给 dy + CHAR_CELL - CHAR_FOOT，
       所以这里的 (px, py) 就是「这个角色站在哪」。 */
    const px = dx + cell / 2;
    /* o.center：没有脚的飞行怪按格子中心缩放/旋转。
       默认支点是脚底（地面怪、刺球、玩家都靠它踩在地上）。 */
    const py = o.center ? dy + cell / 2 : dy + cell - CHAR_FOOT;
    ctx.translate(px, py - lift);
    if (rot) ctx.rotate(rot);
    ctx.scale((flip ? -1 : 1) * kx, ky);
    ctx.drawImage(atlas.chars, sx, sy, cell, cell,
      -cell / 2, o.center ? -cell / 2 : -cell + CHAR_FOOT, cell, cell);
    ctx.restore();
    if (o.alpha != null) ctx.globalAlpha = 1;
  }

  /* 主角图集绘制。几何和 drawCharX 完全一致（同一套 CHAR_CELL / CHAR_FOOT、
     同一个支点、同一个 flip），区别只在取帧来源：hero.png 是 9 列的真帧表，
     每行一种动作，不像 chars.png 那样靠旋转压扁硬演。
     opts 里的 rot / sx / sy / lift 都还照旧生效 —— 翻滚、下砸、硬直这些
     「形变」仍在做，只是不再用它来假扮动作。 */
  function drawHero(index, dx, dy, flip, opts) {
    const img = atlas.hero;
    if (!img) return false;
    const o = opts || {};
    const cell = CHAR_CELL;
    const sx = (index % 9) * cell;
    const sy = Math.floor(index / 9) * cell;
    /* 图集高度未知（还没 decode 完）时不做越界判断，交给 drawImage 自己裁 */
    if (typeof img.height === "number" && sy + cell > img.height) return false;
    const kx = o.sx == null ? 1 : o.sx;
    const ky = o.sy == null ? 1 : o.sy;
    const rot = o.rot || 0;
    const lift = o.lift || 0;
    if (o.alpha != null) ctx.globalAlpha = o.alpha;
    ctx.save();
    const px = dx + cell / 2;
    const py = dy + cell - CHAR_FOOT;
    ctx.translate(px, py - lift);
    if (rot) ctx.rotate(rot);
    ctx.scale((flip ? -1 : 1) * kx, ky);
    ctx.drawImage(img, sx, sy, cell, cell,
      -cell / 2, -cell + CHAR_FOOT, cell, cell);
    ctx.restore();
    if (o.alpha != null) ctx.globalAlpha = 1;
    return true;
  }

  /* 打击火花：命中瞬间在命中点放一条 9 帧序列，朝刀的方向甩出去。
     没加载到 fx_hit.png 时 spawnFx 直接不记事 —— 绘制端也就不画，
     老的三层粒子还在，反馈不会因此断掉。 */
  const FX_TIME = 0.16;

  function spawnFx(x, y, ang) {
    if (!atlas.fx) return;
    world.fx.push({
      x: x, y: y,
      /* 火花条默认朝右画，这里按刀的来向镜像，横砍就是正反两个方向 */
      dir: Math.cos(ang) < 0 ? -1 : 1,
      life: 0,
      max: FX_TIME
    });
  }

  function stepFx(dt) {
    for (let i = world.fx.length - 1; i >= 0; i--) {
      const f = world.fx[i];
      f.life += dt;
      if (f.life >= f.max) world.fx.splice(i, 1);
    }
  }

  function drawFx(camX) {
    if (!atlas.fx) return;
    for (let i = 0; i < world.fx.length; i++) {
      const f = world.fx[i];
      const k = f.life / f.max;
      const fi = Math.min(FX_COUNT - 1, Math.floor(k * FX_COUNT));
      const sx = fi * FX_CELL_W;
      const dx = Math.round(f.x - camX) - FX_CELL_W / 2;
      const dy = Math.round(f.y) - FX_CELL_H / 2;
      ctx.globalAlpha = 0.95 * (1 - k * 0.35);
      if (f.dir < 0) {
        ctx.save();
        ctx.translate(dx + FX_CELL_W, dy);
        ctx.scale(-1, 1);
        ctx.drawImage(atlas.fx, sx, 0, FX_CELL_W, FX_CELL_H, 0, 0, FX_CELL_W, FX_CELL_H);
        ctx.restore();
      } else {
        ctx.drawImage(atlas.fx, sx, 0, FX_CELL_W, FX_CELL_H, dx, dy, FX_CELL_W, FX_CELL_H);
      }
      ctx.globalAlpha = 1;
    }
  }

  /* 把「碰撞盒」换算成「角色贴图的左上角」。
     以前每个调用点都写死 -5 / -6 这种魔法数，换一次格子尺寸就得全改一遍；
     统一成「脚底中心对齐碰撞盒底边中心」，换素材只改 CHAR_CELL/CHAR_FOOT 两处。 */
  /* 角度插值走最短的那一侧，刀身才不会绕远路。 */
  function lerpAng(a, b, t) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  function charOrigin(bx, by, bw, bh) {
    return {
      dx: Math.round(bx + bw / 2 - CHAR_CELL / 2),
      dy: Math.round(by + bh - (CHAR_CELL - CHAR_FOOT))
    };
  }

  /* 飞行怪版：让贴图中心对上碰撞盒中心（蝙蝠贴图在格子里是居中摆的）。 */
  function charCenterOrigin(bx, by, bw, bh) {
    return {
      dx: Math.round(bx + bw / 2 - CHAR_CELL / 2),
      dy: Math.round(by + bh / 2 - CHAR_CELL / 2)
    };
  }

  /* 管子：图集里没有正对立管，按同一套色板自己画 */
  function drawPipe(pipe, camX, rowTop) {
    const x = pipe.col * TILE - camX;
    const w = TILE * 2;
    const topY = pipe.top * TILE;
    const height = (GROUND_ROW - pipe.top) * TILE;

    ctx.fillStyle = "#2a243c";
    ctx.fillRect(x - 2, topY, w + 4, height);
    ctx.fillStyle = "#22e3e8";
    ctx.fillRect(x, topY + 4, w, height - 4);
    ctx.fillStyle = "#8ff5f7";
    ctx.fillRect(x + 3, topY + 8, 4, height - 12);

    /* 管口 */
    ctx.fillStyle = "#2a243c";
    ctx.fillRect(x - 4, topY - 2, w + 8, 8);
    ctx.fillStyle = "#22e3e8";
    ctx.fillRect(x - 2, topY, w + 4, 4);

    /* 洞口 */
    ctx.fillStyle = "#080c14";
    ctx.fillRect(x + 2, topY - 4, w - 4, 3);

    /* 管口的「深呼吸」：一圈随呼吸涨落的光。
       水管是关卡的入口，得让人在远处就知道那儿能钻 ——
       静态的管道在深色背景里跟装饰没区别。 */
    if (!calm) {
      const now = performance.now();
      const breath = 0.5 + Math.sin(now / 520 + pipe.col) * 0.5;
      ctx.globalAlpha = 0.16 + breath * 0.3;
      ctx.fillStyle = "#8ff5f7";
      ctx.fillRect(x - 3, topY - 5, w + 6, 2);
      ctx.globalAlpha = 0.10 + breath * 0.16;
      ctx.fillRect(x + 1, topY + 5, w - 2, 2);
      ctx.globalAlpha = 1;
    }
    /* 管内向上飘的气泡：三颗，相位按列错开，免得一排管子同频抽动 */
    if (!calm) {
      const now = performance.now() / 1000;
      for (let i = 0; i < 3; i++) {
        const ph = (now * 0.55 + i * 0.37 + pipe.col * 0.11) % 1;
        const bx = x + 4 + ((i * 7 + pipe.col * 3) % (w - 8));
        const by = topY + 10 + (height - 14) * (1 - ph);
        ctx.globalAlpha = 0.5 * ph;
        ctx.fillStyle = "#8ff5f7";
        ctx.fillRect(bx, by, 2, 2);
      }
      ctx.globalAlpha = 1;
    }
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
  const keys = { left: false, right: false, jump: false, up: false, down: false, dash: false, slash: false };

  /* 瞄准方向：键盘方向键与摇杆各给一个轴，取绝对值大的那个。
     方向键的上/下不再管跳 —— 它们现在只负责「刀往哪砍」。
     跳只认空格（触屏是右下角那个键），想跳就按跳，不用先摆好方向。 */
  const aim = { x: 0, y: 0 };
  /* 鼠标瞄准：指针在舞台里的位置（舞台像素，576x324 的逻辑坐标）。
     用鼠标时 aim 指向「指针相对人物」的方向；指针没进过舞台就退回键盘/摇杆。 */
  const mouse = { on: false, x: 0, y: 0 };
  /* 瞄准方向：推着方向键（或摇杆）时刀跟着键走；没推方向才用鼠标。
     以前是鼠标优先 —— 只要指针进过画布，方向键就再也夺不回刀的方向，
     「按着下往上砍」这类操作在鼠标停在画布上时完全失效。
     现在反过来：键/摇杆的合向量过了死区就用键，够不着才问鼠标。 */
  function syncAim() {
    const kx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const ky = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
    const sx = stickAxis.x;
    /* 摇杆的 y 向下为正（屏幕坐标），键盘的上是 +1。统一成「上为正」。 */
    const sy = -stickAxis.y;
    const ax = Math.abs(sx) > Math.abs(kx) ? sx : kx;
    const ay = Math.abs(sy) > Math.abs(ky) ? sy : ky;
    if (ax * ax + ay * ay >= AIM_DEAD * AIM_DEAD) {
      aim.x = ax;
      aim.y = ay;
      return;
    }
    if (mouse.on) {
      const cx = player.x + player.w / 2 - camera.x;
      const cy = player.y + player.h / 2;
      const dx = mouse.x - cx;
      const dy = mouse.y - cy;
      if (dx * dx + dy * dy > 36) {
        aim.x = dx;
        aim.y = -dy;
        const m = Math.sqrt(aim.x * aim.x + aim.y * aim.y);
        aim.x /= m;
        aim.y /= m;
        return;
      }
    }
    aim.x = ax;
    aim.y = ay;
  }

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

  /* 当前的水平输入：键盘是开关量，摇杆是连续量。
     先各取各的，再取绝对值大的那个 —— 两边同时推不会互相吃掉，
     松开一边另一边立刻接管。
     抽成函数是因为 tryRoll 也要用：翻滚方向必须取「此刻的输入」，
     不能取 player.dir —— 那个值要等下一帧 step() 才更新，
     按下方向键和按下翻滚在同一帧时，翻滚会拿着上一帧的旧朝向往反方向滚。 */
  function inputAxis() {
    syncAim();
    const kb = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    return Math.abs(stickAxis.x) > Math.abs(kb) ? stickAxis.x : kb;
  }

  function setKey(name, on) {
    if (!(name in keys)) return;
    const was = keys[name];
    keys[name] = on;
    /* 大厅里按键只管选关：左右上下挪光标，跳/斩确认。
       不走下面那套「重开 / 下砸 / 进水管」—— 大厅里没有关卡可打。 */
    if (scene.lobby) {
      if (on && !was) lobbyKey(name);
      return;
    }
    if (on && !was && tryRestart()) return;
    /* 按住下再按跳 = 下砸（空中）。在地上按跳仍是正常起跳，
       在空中按下 + 跳才是砸地 —— 同一个键，靠「有没有按着下」分流。 */
    if (name === "jump" && on && !was) {
      if (keys.down && !player.onGround && trySlam()) return;
      player.buffer = BUFFER;
    }
    if (name === "down" && on && !was) tryEnterPipe();
    if (name === "dash" && on && !was) tryRoll();
    if (name === "slash" && on && !was) trySlash();
  }

  /* ---------------------------------------------------------
     6b. 大厅（选关）
     ---------------------------------------------------------
     默认进来是选关，不是直接开打 —— 上一版直接进 1-1，
     想回短关只能靠「选关」键一轮一轮轮换，七关要按六次才回得来。

     大厅用同一块画布画，不另开页面：左边是一排关卡牌，
     高亮的那张用刀光描边；右边一句关名和「按跳进入」。
     光标停在「上一把打到哪儿」（scene.held），所以死了重开不会把人弹回第 0 关。 */
  function enterLobby() {
    scene.lobby = true;
    scene.t = 0;
    scene.cursor = scene.held;
    scene.enter.t = 1;
    scene.outro.t = 1;
    scene.fail.t = 1;
    /* 进大厅就把按键松开：按住方向键死掉的话，方向会一直粘着 */
    for (const k in keys) keys[k] = false;
    stickAxis.x = 0; stickAxis.y = 0;
    syncLevelLabel();
    say("选关：← → 挑，↑ 或 跳 进入");
  }

  function leaveLobby(index) {
    scene.lobby = false;
    scene.held = index;
    scene.cursor = index;
    if (!loadLevel(index)) { scene.lobby = true; return false; }
    scene.enter.t = 0;
    sound.play("jump", { volume: 0.3, rate: 1.1 });
    say(level.name || "WORLD 1-1");
    return true;
  }

  function lobbyKey(name) {
    const n = LEVELS.length;
    const before = scene.cursor;
    if (name === "left") scene.cursor = (scene.cursor + n - 1) % n;
    else if (name === "right") scene.cursor = (scene.cursor + 1) % n;
    else if (name === "up" || name === "jump" || name === "slash") { leaveLobby(scene.cursor); return; }
    else if (name === "down") { leaveLobby(0); return; }
    /* 翻滚键在大殿里什么都不做：它和「进入」放在一起容易误触，
       误触的结果是直接被踢回主关。 */
    else return;
    if (scene.cursor !== before) sound.play("pat", { volume: 0.25, rate: 1.2 });
  }

  /* 大厅里点画布：点左半边往左挪，点右半边往右挪，点中间进入。 */
  function lobbyClick(pt) {
    if (!pt) return;
    const n = LEVELS.length;
    if (pt.y > 200) { leaveLobby(scene.cursor); return; }
    if (pt.x < VIEW_W / 2 - 40) scene.cursor = (scene.cursor + n - 1) % n;
    else if (pt.x > VIEW_W / 2 + 40) scene.cursor = (scene.cursor + 1) % n;
    else leaveLobby(scene.cursor);
    sound.play("pat", { volume: 0.25, rate: 1.2 });
  }

  /* 关卡名（去掉 WORLD 前缀） */
  function levelShortName(i) {
    const s = String(LEVELS[i].name || "").replace(/^WORLD\s+/i, "").trim();
    return s || "1-" + (i + 1);
  }

  /* 翻滚：贴着地面滚过去，全程无敌。
     这是死亡细胞式的闪避 —— 它是「穿过去」而不是「跳过去」，
     所以翻滚期间既不吃伤害、也不受重力影响（空中滚是平飞一小段）。
     落地重置、斩中敌人也重置，于是「滚进去砍一刀、再滚出来」成了主节奏。 */
  function tryRoll() {
    if (scene.mode !== "play" || player.dead) return false;
    /* 斩击后摇里按翻滚：直接滚出去，冷却不算数 —— 刀光还没散人已经滚走了。
       但「落地才能再滚」的额度照旧要花，否则空中可以靠斩→滚无限悬停。 */
    const chaining = player.slashT > 0;
    if (!chaining && (player.rollCd > 0 || player.rollT > 0)) return false;
    if (!player.rollReady) return false;
    if (chaining) player.slashT = 0;
    /* 翻滚朝「此刻按的方向」走，不是朝 player.dir 走。
       player.dir 要等这一帧末尾的 step() 才根据 axis 更新，
       而 setKey 里的 tryRoll() 是立刻执行的 —— 同一帧「按左 + 按滚」，
       拿着上一帧的 dir=1 就往右滚了，人明明在按左。
       没按方向时保留原朝向（原地起滚照旧朝脸朝的那边）。 */
    const rollAxis = inputAxis();
    if (rollAxis !== 0) player.dir = rollAxis > 0 ? 1 : -1;
    player.rollT = ROLL_TIME;
    player.rollCd = ROLL_COOLDOWN;
    player.rollReady = false;
    /* 翻滚吃重力：地上滚贴地走，空中滚会往下掉。
       起跳的那股上升速度只留一小截 —— 翻滚不该变成「二段跳」。 */
    player.vy = Math.max(player.vy, -120);
    player.rollAir = !player.onGround;
    /* 全程无敌：比动作本身长一点点，收尾那两帧也不该被蹭到 */
    player.invuln = Math.max(player.invuln, ROLL_TIME + 0.05);
    camera.shake = Math.max(camera.shake, 0.16);
    sound.play("jump", { volume: 0.32, rate: 0.8 });
    /* 脚底扬尘：翻滚是「蹭着地过去」，尘应该从脚下往后扫，不是从身上炸开 */
    for (let i = 0; i < 9; i += 1) {
      spawn(player.x + player.w / 2 - player.dir * (4 + i * 4),
        player.y + player.h - 3, 1, i % 3 === 0 ? "#22e3e8" : "#3d3553", 40, 0.34);
    }
    say("翻滚");
    return true;
  }

  /* 下砸：空中按住下再按跳，人直着砸到地面，落地震出一圈冲击波。
     这是死亡细胞里「跳起来砸地」的那一下 —— 用来开团，不是用来赶路，
     所以砸完有一小段落地硬直（SLAM_LOCK），不能当作位移手段连发。 */
  function trySlam() {
    if (scene.mode !== "play" || player.dead) return false;
    if (player.onGround) return false;
    if (player.slamT > 0) return false;
    player.slamT = SLAM_TIME;
    player.slamHit = 0;
    player.plowT = 0;
    player.vy = SLAM_SPEED;
    player.vx *= 0.15;
    player.slashT = SLASH_TIME;
    player.slashCd = chainCooldown();
    player.slashHit = 0;
    camera.shake = Math.max(camera.shake, 0.12);
    sound.play("jump", { volume: 0.45, rate: 0.7 });
    say("下砸");
    return true;
  }

  /* 斩击：身前一个判定框，一刀必杀。
     命中后冲刺立刻恢复 —— 冲上去斩掉再冲，是这套动作的主节奏。 */
  function trySlash() {
    if (scene.mode !== "play" || player.dead) return false;
    /* 翻滚中按斩：斩击直接接上，不等翻滚走完。
       翻滚的余速不改写，人物会带着原来的速度出刀 —— 「滚进去一刀」
       因此只有一下的感觉，不会先刹住再挥。 */
    const chaining = player.rollT > 0;
    if (!chaining && (player.slashCd > 0 || player.slashT > 0)) return false;
    if (chaining) player.rollT = 0;

    /* 斩击方向：推着方向就按推的方向出刀（万向），没推就按朝向横斩。 */
    syncAim();
    let ax = aim.x;
    let ay = aim.y;
    const mag = Math.sqrt(ax * ax + ay * ay);
    const noAim = mag < AIM_DEAD;
    if (noAim) { ax = player.dir; ay = 0; } else { ax /= mag; ay /= mag; }
    if (Math.abs(ax) > 0.3) player.dir = ax > 0 ? 1 : -1;
    /* aim.y 是「上为正」，slashAng 用的是屏幕角度（sin > 0 表示往下），
       所以这里要把 y 取反 —— 不取反的话往上瞄会往下砍。 */
    player.slashAng = Math.atan2(-ay, ax);
    player.slashSeed = Math.random() * 100;
    /* 拔刀起手只在「这是一刀新的」时做：连斩到第二刀以后、翻滚接斩，都跳过。 */
    player.drawT = (chaining || player.chain >= 2) ? 0 : DRAW_TIME;

    /* 人在空中、而且是往下砍（或根本没推方向）= 下劈（斜着往下劈穿）。
       下砸不在这条路上 —— 那是「按住下 + 跳」，见 trySlam()。 */
    if (!chaining && !player.onGround && (ay < -0.5 || noAim)) {
      player.plowT = PLOW_TIME;
      player.vy = PLOW_SPEED;
      player.vx *= 0.3;
      player.slashT = SLASH_TIME;
      player.slashCd = chainCooldown();
      player.slashHit = 0;
      camera.shake = Math.max(camera.shake, 0.14);
      sound.play("jump", { volume: 0.4, rate: 1.3 });
      spawn(player.x + player.w / 2, player.y + player.h, 8, "#8ff5f7", 110, 0.3);
      say("下劈");
      return true;
    }
    player.slashT = SLASH_TIME;
    player.slashCd = chainCooldown();
    player.slashHit = 0;
    /* 出刀带一小段位移：沿着刀的方向往前送。
       翻滚接斩要保住翻滚的速度，不然「滚进去」那一下就变成原地挥刀了。 */
    player.vx = ax * (chaining ? ROLL_SPEED : SLASH_LUNGE);
    if (ay > 0.35) {
      /* 往上砍：在地上就带一点起跳，在空中就把上升速度补上 */
      if (player.onGround) { player.vy = -SLASH_HOP; player.onGround = false; }
      else player.vy = Math.min(player.vy, -SLASH_HOP * 0.6);
    }
    sound.play("stomp", { volume: 0.45, rate: 1.8 });
    return true;
  }

  /* 连斩数对应的斩击冷却。连斩断了就回原速。 */
  function chainCooldown() {
    let cd = SLASH_COOLDOWN;
    for (let i = 0; i < CHAIN_LEVELS.length; i++) {
      if (player.chain >= CHAIN_LEVELS[i].at) cd = CHAIN_LEVELS[i].cd;
    }
    return cd;
  }

  /* 断连：受伤、掉坑、重开都走这里。
     返回断掉之前的数字，好让调用方决定要不要提示。 */
  function breakChain() {
    const had = player.chain;
    player.chain = 0;
    player.chainT = 0;
    return had;
  }

  /* 记一刀。只在「斩死」时调用，踩死不记 ——
     连斩要奖励的是主动进攻，不是站在地上等人撞过来。 */
  function addChain(n) {
    const before = player.chain;
    player.chain += n;
    player.chainT = CHAIN_WINDOW;
    const cut = Math.floor(before / 3);
    const now = Math.floor(player.chain / 3);
    if (now > cut) {
      const hit = CHAIN_MILESTONES[player.chain];
      if (hit) {
        player.coins += 1;
        say(hit + "！");
        camera.shake = Math.max(camera.shake, 0.22);
        spawn(player.x + player.w / 2, player.y, 8, "#22e3e8", 90, 0.5);
      }
    }
  }

  /* 斩击判定框：贴着身前，上下比人略高一点 */
  function slashBox() {
    if (player.plowT > 0) {
      return { x: player.x - 6, y: player.y + player.h - 4, w: player.w + 12, h: SLASH_HEIGHT + 18 };
    }
    /* 万向斩的判定框：沿着刀的方向往外伸一个矩形。
       横向砍就是原来那个横条，竖着砍就是一根竖条，斜着砍在两者之间。 */
    const ux = Math.cos(player.slashAng);
    const uy = Math.sin(player.slashAng);
    const cx = player.x + player.w / 2 + ux * SLASH_REACH * 0.55;
    const cy = player.y + player.h / 2 + uy * SLASH_REACH * 0.55;
    const bw = Math.max(16, Math.abs(ux) * SLASH_REACH + Math.abs(uy) * 18);
    const bh = Math.max(16, Math.abs(uy) * SLASH_REACH + Math.abs(ux) * 18);
    return { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
  }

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
      /* 下劈走伤害管线：hp 归零才算死 */
      const plowHit = applyDamage(playerStats(), e);
      e.hp = plowHit.defender.hp;
      if (e.hp > 0) continue;
      e.alive = false;
      e.dying = 0;
      player.kills += 1;
      player.coins += 1;
      n += 1;
      /* 命中：三层粒子 + 一道斩线，红白黄分开飞，看上去才有「断」的感觉 */
      spawn(e.x + e.w / 2, e.y + e.h / 2, 22, "#ff2e63", 180, 0.5);
      spawn(e.x + e.w / 2, e.y + e.h / 2, 10, "#ffc233", 110, 0.4);
      spawn(e.x + e.w / 2, e.y + e.h / 2, 6, "#ece6dc", 60, 0.28);
      world.bolts.push({
        x: e.x + e.w / 2, y: e.y + e.h / 2,
        dir: player.dir, life: 0, max: 0.2,
        len: 26 + Math.random() * 10
      });
      /* 打击火花：刀来的方向炸一下，比粒子更「实」 */
      spawnFx(e.x + e.w / 2, e.y + e.h / 2, player.slashAng);
    }
    if (n > 0) addChain(n);
    if (n > 0 && player.slashHit <= 0) {
      player.slashHit = 1;
      player.rollReady = true;
      player.rollCd = 0;
      camera.shake = Math.max(camera.shake, 0.34);
      /* 整屏闪一下：刀砍实了要有一记「白」，
         只有震屏没有闪，在手机上（看不清抖动）等于没有反馈。 */
      scene.flash = Math.max(scene.flash, 0.5);
      /* 顿帧：把接下来的这一小段挤成近乎静止，一刀的手感全在这里 */
      player.hitStop = HIT_STOP;
      sound.play("stomp", { volume: 0.7 });
      say("斩 " + n + (n > 1 ? " 个" : " 个"));
    }
    return n;
  }

  /* ---------------------------------------------------------
     8b. BOSS
     ---------------------------------------------------------
     一条硬规则：**预告画出来的那个框，就是判定用的那个框**。
     bossBox() 是唯一算危险区的地方，预告和判定都调它，
     所以不会出现「看着没打到你、实际打到了」。

     另一个硬规则：出手前一定先有 wind（起势）。wind 期间它不动、
     不造成伤害，只把危险带亮出来。玩家能看着它亮、然后躲。

     收招（recover）是玩家的机会窗：这段时间它不攻击、可以被打。
     脚下那圈绿环和「能被打」是同一个判断，不是两套代码。
     --------------------------------------------------------- */
  const boss = {
    active: false,
    max: BOSS_CFG.hp,
    hp: BOSS_CFG.hp,
    x: 0,
    y: 0,
    w: BOSS_CFG.w,
    h: BOSS_CFG.h,
    dir: -1,
    phase: 1,
    /* idle / wind / active / recover / swap / dead */
    state: "idle",
    t: 0,
    think: 1.4,
    act: "sweep",
    chargeFrom: 0,
    box: null,
    hurt: 0,
    dieT: 0,
    combo: 0
  };

  function resetBoss() {
    boss.active = !!level.boss;
    boss.max = BOSS_CFG.hp;
    boss.hp = BOSS_CFG.hp;
    boss.w = BOSS_CFG.w;
    boss.h = BOSS_CFG.h;
    /* 从场地正中出场：两头的窄台在它两侧，哪边都能躲 */
    boss.x = (level.cols >> 1) * TILE;
    boss.y = GROUND_ROW * TILE - boss.h;
    boss.dir = -1;
    boss.phase = 1;
    boss.state = "idle";
    boss.t = 0;
    boss.think = 1.4;
    boss.act = "sweep";
    boss.chargeFrom = boss.x;
    boss.box = null;
    boss.hurt = 0;
    boss.dieT = 0;
    boss.combo = 0;
  }

  /* 危险区。横冲用的是「出发点到落脚点」整条走廊（不是它当前那一格），
     因为预告里画的就是整条走廊 —— 躲法只有跳起来或站到两边窄台上。 */
  function bossBox() {
    if (!boss.active) return null;
    const c = BOSS_CFG[boss.act];
    const y = boss.y + boss.h - c.tall;
    if (boss.act === "charge") {
      const from = boss.chargeFrom;
      const x = boss.dir > 0 ? from + boss.w - 6 : from + 6 - c.reach;
      return { x: x, y: y, w: c.reach, h: c.tall };
    }
    /* 从身前齐平开始算，不要往身内压 6px ——
       压进去的话危险带会盖住本体的一小半，看着像「站在自己刀里」。 */
    const x = boss.dir > 0 ? boss.x + boss.w : boss.x - c.reach;
    return { x: x, y: y, w: c.reach, h: c.tall };
  }

  /* 选招：按「玩家站哪儿」选，不按随机数选。
     随机出招的 BOSS 只有一种读法 —— 等它出完再说；按距离选招，
     玩家能靠走位主动逼它出想要的招，竞技场才变成一道能解的题。
     三招的封堵方向各不同，所以距离段就是这三招的分界：
       贴身（< 62）sweep 低扫，跳过去
       中距（62~108）slam 立柱，只能滚过去
       远距（> 108）charge 走廊，站两边窄台
     第二阶段起三招全开，第三阶段把分段收窄（0.78 倍），
     让同一段距离上更难找到「安全的那一招」。 */
  function pickBossAct() {
    if (boss.phase <= 1) return "sweep";
    const gap = Math.abs((player.x + player.w / 2) - (boss.x + boss.w / 2));
    /* 第三阶段的距离门槛整体收紧：原本 108 外才冲，现在 84 就冲，
       原本 62 外才砸，现在 48 就砸 —— 玩家的容错带被压窄。 */
    const k = boss.phase >= 3 ? 0.78 : 1;
    const near = 62 * k;
    const far = 108 * k;
    if (gap < near) return "sweep";
    if (gap < far) return "slam";
    return "charge";
  }

  function bossWindTime(act) {
    /* 第三阶段不是加伤害，是把起势压短 —— 同一套预告语汇，只改时长 */
    return BOSS_CFG[act].wind * (boss.phase >= 3 ? 0.78 : 1);
  }

  function stepBoss(dt) {
    if (!boss.active) return;
    if (boss.hurt > 0) boss.hurt = Math.max(0, boss.hurt - dt);

    if (boss.state === "dead") {
      boss.dieT += dt;
      if (boss.dieT >= BOSS_CFG.die && !flags.clear) {
        flags.clear = true;
        flags.clearAt = 0;
        spawn(boss.x + boss.w / 2, boss.y + boss.h / 2, 40, "#ffc233", 220, 1.1);
      }
      return;
    }

    /* 换阶段：它无敌、不动，专门腾出时间让玩家把新规则看明白 */
    if (boss.state === "swap") {
      boss.t = Math.max(0, boss.t - dt);
      if (boss.t <= 0) {
        boss.state = "idle";
        boss.think = BOSS_CFG.think * 0.6 * bossThinkScale();
      }
      return;
    }

    /* 吃刀：靠 player.slashHit 这个门保证「一次挥刀只掉一格」 */
    if (player.slashT > 0 && player.slashHit <= 0) {
      const box = slashBox();
      scratch.x = boss.x;
      scratch.y = boss.y;
      scratch.w = boss.w;
      scratch.h = boss.h;
      if (overlap(box, scratch)) {
        player.slashHit = 1;
        /* 伤害走 §2.4 的管线。BOSS 是 6 格血，软上限区间 [0, 0.15]×6 = 0.9，
           普通一刀 1 点没超过 2 倍跨度（1.8），所以仍然正好掉 1 格；
           要吃满 buff 的大爆发才会被压。 */
        const dealt = applyDamage(playerStats(), defenderStats(boss.hp, boss.max, {
          softCap: DMG.softCapBoss
        }));
        boss.hp = dealt.defender.hp;
        boss.hurt = 0.16;
        player.rollReady = true;
        player.rollCd = 0;
        player.hitStop = HIT_STOP;
        camera.shake = Math.max(camera.shake, 0.36);
        spawn(boss.x + boss.w / 2, boss.y + boss.h / 3, 20, "#ff2e63", 170, 0.5);
        spawn(boss.x + boss.w / 2, boss.y + boss.h / 3, 8, "#ece6dc", 70, 0.3);
        world.bolts.push({
          x: boss.x + boss.w / 2, y: boss.y + boss.h / 3,
          dir: player.dir, life: 0, max: 0.22, len: 34
        });
        spawnFx(boss.x + boss.w / 2, boss.y + boss.h / 3, player.slashAng);
        sound.play("stomp", { volume: 0.7 });

        if (boss.hp <= 0) {
          boss.state = "dead";
          boss.dieT = 0;
          camera.shake = 0.7;
          spawn(boss.x + boss.w / 2, boss.y + boss.h / 2, 60, "#ffc233", 240, 1.2);
          sound.play("clear");
          if (sound.bgm) sound.bgm.volume = 0.12;
          say("打赢了。");
          return;
        }
        /* 掉到阈值就换阶段。阈值判断放在「掉血之后」，
           所以一次砍到 4 血和两次砍到 4 血走的是同一条路。 */
        if (boss.phase < 3 && boss.hp <= BOSS_CFG.phaseAt[boss.phase - 1]) {
          boss.phase += 1;
          boss.state = "swap";
          boss.t = BOSS_CFG.swap;
          boss.box = null;
          camera.shake = 0.5;
          spawn(boss.x + boss.w / 2, boss.y + boss.h / 2, 30, "#22e3e8", 200, 0.9);
          say(boss.phase === 2 ? "它换了架势 —— 还会横冲。" : "最后一段。它起势更快了。");
        } else {
          say("砍中了，还剩 " + boss.hp);
        }
        return;
      }
    }

    if (boss.state === "idle") {
      const gap = (player.x + player.w / 2) - (boss.x + boss.w / 2);
      boss.dir = gap < 0 ? -1 : 1;
      /* 逼近速度也按阶段涨：第三阶段它几乎是压着玩家走，
         站着不动就会被逼到墙角 —— 竞技场因此有了「必须换边」的压力。 */
      const walk = BOSS_CFG.walk * (boss.phase >= 3 ? 1.45 : boss.phase === 2 ? 1.18 : 1);
      if (Math.abs(gap) > 78) boss.x += boss.dir * walk * dt;
      boss.x = Math.max(TILE, Math.min(level.cols * TILE - boss.w - TILE, boss.x));
      boss.think = Math.max(0, boss.think - dt);
      if (boss.think <= 0) {
        boss.act = pickBossAct();
        /* 连段：收招之后不给喘息，直接起第二势。
           仍然是「先起势再出手」，只是中间那段空闲被拿掉了。
           第二阶段偶尔连一下（0.25），第三阶段过半都会连（0.6）。 */
        const comboChance = boss.phase >= 3 ? 0.6 : boss.phase === 2 ? 0.25 : 0;
        boss.combo = Math.random() < comboChance ? 1 : 0;
        boss.state = "wind";
        boss.t = bossWindTime(boss.act);
        boss.chargeFrom = boss.x;
        /* 进 wind 的这一帧就把危险带算出来。不在这里算的话，
           起势的第一帧 state 已经是 wind、box 还是 null，
           屏幕上就出现一帧「它开始蓄力了但没说要打哪」——
           预告缺一帧，玩家就少一次反应机会。 */
        boss.box = bossBox();
      }
      return;
    }

    if (boss.state === "wind") {
      boss.t = Math.max(0, boss.t - dt);
      boss.box = bossBox();
      if (boss.t <= 0) {
        boss.state = "active";
        boss.t = BOSS_CFG[boss.act].active;
        boss.box = bossBox();
        /* slam 是「砸下来」的招，出手这一帧必须有落地反馈：
           没有冲击的话，立柱看起来只是「凭空出现的一块红」，
           玩家读不出它是被砸出来的。这里刻意不复用 impactShock()——
           那是玩家的下砸，会连坐清掉周围的小怪；BOSS 的招不该替玩家清场。 */
        if (boss.act === "slam") {
          const cx = boss.box.x + boss.box.w / 2;
          const cy = GROUND_ROW * TILE;
          camera.shake = Math.max(camera.shake, 0.5);
          sound.play("stomp", { volume: 0.75, rate: 0.55 });
          spawn(cx, cy, 20, "#ff2e63", 180, 0.4);
          spawn(cx, cy, 12, "#ece6dc", 120, 0.32);
        }
      }
      return;
    }

    if (boss.state === "active") {
      boss.t = Math.max(0, boss.t - dt);
      if (boss.act === "charge") {
        boss.x += boss.dir * BOSS_CFG.charge.speed * dt;
        boss.x = Math.max(TILE, Math.min(level.cols * TILE - boss.w - TILE, boss.x));
      }
      boss.box = bossBox();
      /* 冲刺本身就是无敌（dashT 期间不该被撞），所以这里显式跳过 */
      if (player.rollT <= 0 && !player.dead && overlap(player, boss.box)) {
        hurtPlayer("boss");
      }
      if (boss.t <= 0) {
        boss.state = "recover";
        boss.t = BOSS_CFG[boss.act].recover * bossRecoverScale();
        boss.box = null;
      }
      return;
    }

    if (boss.state === "recover") {
      boss.t = Math.max(0, boss.t - dt);
      if (boss.t > 0) return;
      if (boss.combo > 0) {
        boss.combo -= 1;
        /* 连段的第二下换一种招式，不能是「同一招再来一次」：
           同一招重复时躲法不变，等于只多了一次抬手；
           换招才会逼玩家在半个身位内改判（跳 → 滚 / 滚 → 跳）。 */
        const other = boss.act === "sweep" ? "charge" : boss.act === "charge" ? "slam" : "sweep";
        boss.act = other;
        boss.state = "wind";
        boss.t = bossWindTime(boss.act);
        boss.chargeFrom = boss.x;
        boss.box = bossBox();
        return;
      }
      boss.state = "idle";
      boss.think = BOSS_CFG.think * bossThinkScale();
    }
  }


  /* 键位表：action → 物理键码。
     改键界面只改这张表并写进 localStorage，别的代码一律不动。
     鼠标左键斩、右键滚是固定的（写在 canvas 的监听里），不进这张表。 */
  const DEFAULT_KEYS = {
    left: ["KeyA", "ArrowLeft"],
    right: ["KeyD", "ArrowRight"],
    up: ["KeyW", "ArrowUp"],
    down: ["KeyS", "ArrowDown"],
    jump: ["Space"],
    slash: ["KeyJ", "KeyX"],
    dash: ["ShiftLeft", "ShiftRight", "KeyK"]
  };
  const ACTIONS = ["left", "right", "up", "down", "jump", "slash", "dash"];
  const ACTION_LABEL = {
    left: "左移", right: "右移", up: "瞄上", down: "下蹲 / 瞄下",
    jump: "跳", slash: "斩击", dash: "翻滚"
  };
  const KEY_STORE = "hnyz-arcade-keys-v1";
  let keyBinds = {};
  function resetKeys() {
    keyBinds = {};
    for (let i = 0; i < ACTIONS.length; i++) keyBinds[ACTIONS[i]] = DEFAULT_KEYS[ACTIONS[i]].slice();
  }
  function loadKeys() {
    resetKeys();
    let raw = null;
    try { raw = window.localStorage.getItem(KEY_STORE); } catch (err) { return; }
    if (!raw) return;
    let saved = null;
    try { saved = JSON.parse(raw); } catch (err) { return; }
    if (!saved || typeof saved !== "object") return;
    /* 只认已知动作与字符串键码；被占用的键从别处摘掉，保证一键只干一件事 */
    const used = {};
    for (let i = 0; i < ACTIONS.length; i++) {
      const act = ACTIONS[i];
      const list = saved[act];
      if (!Array.isArray(list)) continue;
      const keep = [];
      for (let j = 0; j < list.length; j++) {
        const code = list[j];
        if (typeof code !== "string" || !code || used[code]) continue;
        used[code] = true;
        keep.push(code);
      }
      keyBinds[act] = keep;
    }
  }
  function saveKeys() {
    try { window.localStorage.setItem(KEY_STORE, JSON.stringify(keyBinds)); } catch (err) {}
  }
  /* 把 code → action 摊平成查表用的形状 */
  let KEYMAP = {};
  function rebuildKeymap() {
    KEYMAP = {};
    for (let i = 0; i < ACTIONS.length; i++) {
      const act = ACTIONS[i];
      const list = keyBinds[act] || [];
      for (let j = 0; j < list.length; j++) KEYMAP[list[j]] = act;
    }
  }
  function bindKey(act, code) {
    if (!(act in keyBinds)) return false;
    for (let i = 0; i < ACTIONS.length; i++) {
      const other = ACTIONS[i];
      if (other === act) continue;
      const at = keyBinds[other].indexOf(code);
      if (at >= 0) keyBinds[other].splice(at, 1);
    }
    if (keyBinds[act].indexOf(code) < 0) keyBinds[act].push(code);
    rebuildKeymap();
    saveKeys();
    return true;
  }
  function keyLabel(code) {
    const named = { Space: "空格", ShiftLeft: "左 Shift", ShiftRight: "右 Shift", Enter: "回车" };
    if (named[code]) return named[code];
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit[0-9]$/.test(code)) return code.slice(5);
    if (/^Arrow/.test(code)) return { ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→" }[code] || code;
    return code;
  }
  loadKeys();
  rebuildKeymap();

  /* 改键界面打开时，下一次按键被吃掉当新键位 */
  let rebinding = null;

  window.addEventListener("keydown", function (event) {
    if (rebinding) {
      event.preventDefault();
      const act = rebinding;
      rebinding = null;
      /* Esc 取消；其余键码就绑上去。一个键只干一件事，绑重复了会从别处摘掉。 */
      if (event.code !== "Escape") bindKey(act, event.code);
      renderKeysPanel();
      return;
    }
    const name = KEYMAP[event.code];
    if (name) {
      event.preventDefault();
      setKey(name, true);
      sound.start();
    }
  }, { passive: false });

  window.addEventListener("keyup", function (event) {
    const name = KEYMAP[event.code];
    if (name) setKey(name, false);
  });

  /* ---------- 改键面板 ---------- */
  const keysBtn = document.querySelector("[data-arcade-keys]");
  const keysPanel = document.querySelector("[data-arcade-keyspanel]");
  const keysList = document.querySelector("[data-arcade-keylist]");
  const keysReset = document.querySelector("[data-arcade-keysreset]");
  const keysClose = document.querySelector("[data-arcade-keysclose]");

  function renderKeysPanel() {
    if (!keysList) return;
    keysList.textContent = "";
    for (let i = 0; i < ACTIONS.length; i++) {
      const act = ACTIONS[i];
      const row = document.createElement("div");
      row.className = "arc__bind";
      const name = document.createElement("span");
      name.className = "arc__bind-name";
      name.textContent = ACTION_LABEL[act];
      row.appendChild(name);
      const chips = document.createElement("span");
      chips.className = "arc__bind-chips";
      const list = keyBinds[act] || [];
      for (let j = 0; j < list.length; j++) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "arc__bind-chip";
        chip.setAttribute("data-arcade-unbind", act + ":" + list[j]);
        chip.textContent = keyLabel(list[j]) + " ×";
        chip.title = "点一下删掉这个键";
        chips.appendChild(chip);
      }
      const add = document.createElement("button");
      add.type = "button";
      add.className = "arc__bind-add";
      add.setAttribute("data-arcade-bind", act);
      add.textContent = rebinding && rebinding === act ? "按一个键…" : "+ 加键";
      chips.appendChild(add);
      row.appendChild(chips);
      keysList.appendChild(row);
    }
  }
  function openKeysPanel() {
    if (!keysPanel) return;
    keysPanel.hidden = false;
    if (keysBtn) keysBtn.setAttribute("aria-expanded", "true");
    renderKeysPanel();
  }
  function closeKeysPanel() {
    if (!keysPanel) return;
    keysPanel.hidden = true;
    rebinding = null;
    if (keysBtn) keysBtn.setAttribute("aria-expanded", "false");
  }
  if (keysBtn) keysBtn.addEventListener("click", function () {
    if (keysPanel && !keysPanel.hidden) closeKeysPanel(); else openKeysPanel();
  });
  if (keysClose) keysClose.addEventListener("click", closeKeysPanel);
  if (keysReset) keysReset.addEventListener("click", function () {
    resetKeys(); rebuildKeymap(); saveKeys(); renderKeysPanel();
  });
  if (keysList) keysList.addEventListener("click", function (event) {
    const t = event.target;
    if (!t || !t.getAttribute) return;
    const act = t.getAttribute("data-arcade-bind");
    if (act) {
      rebinding = act;
      renderKeysPanel();
      return;
    }
    const un = t.getAttribute("data-arcade-unbind");
    if (un) {
      const cut = un.split(":");
      const at = keyBinds[cut[0]] ? keyBinds[cut[0]].indexOf(cut[1]) : -1;
      if (at >= 0) { keyBinds[cut[0]].splice(at, 1); rebuildKeymap(); saveKeys(); renderKeysPanel(); }
    }
  });

  /* 掌机中间的两粒小键：开始（死了或通关了就是重开）、选关（回选关大殿）。 */
  const startBtn = document.querySelector("[data-arcade-start]");
  const selBtn = document.querySelector("[data-arcade-sel]");
  if (startBtn) startBtn.addEventListener("click", function () {
    sound.start();
    if (scene.lobby) { leaveLobby(scene.cursor); return; }
    if (isOver()) restart();
  });
  if (selBtn) selBtn.addEventListener("click", function () {
    sound.start();
    enterLobby();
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

  /* 自由摇杆：底座跟着落点走。
     老做法是底盘固定 118px、手必须按在那一小块里；拇指真正舒服的位置
     是落指区里的任意一点，所以改成「按在哪儿，底座就在哪儿冒出来」。
     半径固定，跟手指到原点的距离比，所以底盘挪位置不影响手感。 */
  const STICK_RADIUS = 46;   /* 摇杆从中心到满量程的像素半径 */
  const STICK_KNOB = 26;     /* 握把半径：握把最多能偏出去这么远 */
  let stickOrigin = { x: 0, y: 0 };

  /* 上下要到 0.55 才算「推上去 / 推下去」：
     拇指推斜向时总会带一点纵向漂移，阈值太低就会在只想跑的时候误跳。 */
  const STICK_V_TRIGGER = 0.55;

  /* 把底盘摆到 (clientX, clientY)：相对落指区定位，再夹到区内，
     免得按在边缘时底座有一半跑到外面去。 */
  function stickPlace(clientX, clientY) {
    if (!stick || !stickzone) return;
    const zone = stickzone.getBoundingClientRect();
    const zx = clientX - zone.left;
    const zy = clientY - zone.top;
    const padX = Math.min(STICK_RADIUS, Math.max(0, zone.width - STICK_RADIUS));
    const padY = Math.min(STICK_RADIUS, Math.max(0, zone.height - STICK_RADIUS));
    const lx = Math.min(Math.max(zx, padX), Math.max(padX, zone.width - padX));
    const ly = Math.min(Math.max(zy, padY), Math.max(padY, zone.height - padY));
    stick.style.left = lx + "px";
    stick.style.top = ly + "px";
    /* 原点记在页面坐标系里，后续 pointermove 直接用，不再反复读 rect */
    stickOrigin.x = zone.left + lx;
    stickOrigin.y = zone.top + ly;
  }

  function stickSet(clientX, clientY) {
    if (!stick) return;
    const half = STICK_RADIUS;
    const rawX = (clientX - stickOrigin.x) / half;
    const rawY = (clientY - stickOrigin.y) / half;
    const dead = 0.16;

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
    if (wantUp !== stickAxis.up) { stickAxis.up = wantUp; setKey("up", wantUp); }
    if (wantDown !== stickAxis.down) { stickAxis.down = wantDown; setKey("down", wantDown); }

    if (nub) {
      const reach = STICK_RADIUS - STICK_KNOB / 2;
      nub.style.transform =
        "translate(" + (stickAxis.x * reach).toFixed(1) + "px, " + (stickAxis.y * reach).toFixed(1) + "px)";
    }
  }

  function stickRelease() {
    stickAxis.x = 0;
    stickAxis.y = 0;
    stickAxis.id = null;
    if (stickAxis.up) { stickAxis.up = false; setKey("up", false); }
    if (stickAxis.down) { stickAxis.down = false; setKey("down", false); }
    if (stick) stick.classList.remove("is-live");
    /* 和 stickSet 用同一种写法，别写 translate(0, 0)：
       有的内核会把它归一化成 translate(0px)，握把复位后和推出时的格式就对不上了。 */
    if (nub) nub.style.transform = "translate(0.0px, 0.0px)";
  }

  /* 落指区接管 pointerdown：整个左半块都算，
     不在那 118px 圆里也能起手。 */
  if (stickzone) {
    stickzone.addEventListener("pointerdown", function (event) {
      event.preventDefault();
      stickAxis.id = event.pointerId;
      stickPlace(event.clientX, event.clientY);
      if (stick) stick.classList.add("is-live");
      if (stickzone.setPointerCapture) {
        try { stickzone.setPointerCapture(event.pointerId); } catch (err) {}
      }
      buzz();
      sound.start();
      stickSet(event.clientX, event.clientY);
    });
    stickzone.addEventListener("pointermove", function (event) {
      if (stickAxis.id !== event.pointerId) return;
      event.preventDefault();
      stickSet(event.clientX, event.clientY);
    });
    /* 抬起 / 取消 / 被系统抢走：都要归位，否则人物会一直跑 */
    ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (type) {
      stickzone.addEventListener(type, function (event) {
        if (stickAxis.id !== null && event.pointerId !== stickAxis.id) return;
        stickRelease();
      });
    });
    stickzone.addEventListener("contextmenu", function (e) { e.preventDefault(); });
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
    /* 把指针位置换成舞台的逻辑坐标（576x324），人物坐标也在这个坐标系里。 */
    function pointerToStage(event) {
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      return {
        x: ((event.clientX - r.left) / r.width) * VIEW_W,
        y: ((event.clientY - r.top) / r.height) * VIEW_H
      };
    }
    canvas.addEventListener("pointermove", function (event) {
      /* 只有鼠标走瞄准：触屏的手指在摇杆和按键上，不该把刀拽过去 */
      if (event.pointerType && event.pointerType !== "mouse") return;
      const pt = pointerToStage(event);
      if (!pt) return;
      mouse.on = true;
      mouse.x = pt.x;
      mouse.y = pt.y;
    });
    canvas.addEventListener("pointerleave", function () { mouse.on = false; });
    canvas.addEventListener("contextmenu", function (event) { event.preventDefault(); });
    canvas.addEventListener("pointerdown", function (event) {
      event.preventDefault();
      sound.start();
      /* 大厅里点画布是选关，不是斩击 —— 必须在 tryRestart 之前判，
         否则大厅里点一下会直接开打。 */
      if (scene.lobby) { lobbyClick(pointerToStage(event)); return; }
      /* 死局时点画面也重开：手指不一定正好落在「跳」键上 */
      if (tryRestart()) return;
      const pt = pointerToStage(event);
      if (pt && (!event.pointerType || event.pointerType === "mouse")) {
        mouse.on = true;
        mouse.x = pt.x;
        mouse.y = pt.y;
      }
      /* 键鼠方案：左键斩击，右键翻滚。 */
      if (event.button === 2) { setKey("dash", true); setKey("dash", false); }
      else if (event.button === 0 && (!event.pointerType || event.pointerType === "mouse")) {
        setKey("slash", true); setKey("slash", false);
      }
    });
  }

  /* ---------------------------------------------------------
     7. 粒子
     --------------------------------------------------------- */
  const particles = [];

  /* 下砸的冲击波：一圈扩散环 + 把范围内的怪掀翻。
     判定用「水平距离 + 竖直距离」两条都够近才算，
     不能只比中心点 —— 站在边缘的怪也该被震到，
     站在上面一层台子的不该被隔空打死。 */
  function impactShock(cx, cy) {
    world.shocks.push({ x: cx, y: cy, life: 0, max: 0.3 });
    camera.shake = Math.max(camera.shake, 0.42);
    sound.play("stomp", { volume: 0.6, rate: 0.65 });
    spawn(cx, cy, 18, "#22e3e8", 210, 0.42);
    spawn(cx, cy, 10, "#ece6dc", 130, 0.3);
    spawn(cx, cy - 4, 6, "#ffc233", 90, 0.26);
    let n = 0;
    for (let i = 0; i < world.enemies.length; i += 1) {
      const e = world.enemies[i];
      if (!e.alive || e.dying != null) continue;
      const dx = Math.abs(e.x + e.w / 2 - cx);
      const dy = Math.abs(e.y + e.h / 2 - cy);
      if (dx > SLAM_SHOCK || dy > 26) continue;
      const slamHit = applyDamage(playerStats(), e);
      e.hp = slamHit.defender.hp;
      if (e.hp > 0) continue;
      e.alive = false;
      e.dying = 0;
      n += 1;
      player.coins += 1;
    }
    if (n > 0) {
      player.kills += n;
      addChain(n);
      player.rollReady = true;
      player.rollCd = 0;
      player.hitStop = HIT_STOP * 1.6;
      say("砸翻 " + n + " 个");
    }
    return n;
  }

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
        color: color || "#ffc233",
        size: Math.random() < 0.4 ? 3 : 2
      });
    }
  }

  /* 冲击波扩散：life 走满 max 就删掉 */
  function stepShocks(dt) {
    for (let i = world.shocks.length - 1; i >= 0; i -= 1) {
      const s2 = world.shocks[i];
      s2.life += dt;
      if (s2.life >= s2.max) world.shocks.splice(i, 1);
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
    /* 斩线只活 0.2s，跟着粒子一起推进 */
    for (let i = world.bolts.length - 1; i >= 0; i--) {
      const b = world.bolts[i];
      b.life += dt;
      if (b.life >= b.max) world.bolts.splice(i, 1);
    }
    stepFx(dt);
  }

  /* 斩线：从命中点往角色身后甩的一道短线，越往后越细越淡。
     一条弧是「挥」，一条线是「切进去」，两种一起才有断的感觉。 */
  function drawBolts(camX) {
    for (let i = 0; i < world.bolts.length; i++) {
      const b = world.bolts[i];
      const k = b.life / b.max;
      const len = b.len * (1 - k * 0.5);
      const x = Math.round(b.x - camX);
      const y = Math.round(b.y);
      ctx.globalAlpha = 0.9 * (1 - k);
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3 * (1 - k) + 1;
      ctx.beginPath();
      ctx.moveTo(x - b.dir * 4, y - 14);
      ctx.lineTo(x - b.dir * (4 + len), y + 14);
      ctx.stroke();
      ctx.globalAlpha = 0.7 * (1 - k);
      ctx.strokeStyle = "#ff2e63";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - b.dir * 2, y - 18);
      ctx.lineTo(x - b.dir * (2 + len * 1.15), y + 18);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1;
    }
  }

  /* 冲击波：一圈从落点往外推的椭圆，越推越淡。
     贴地画（压扁成 0.34 的椭圆），看着才像「地面被砸了一圈」，
     画成正圆就是一颗在空中飘的光球。 */
  function drawShocks(camX) {
    for (let i = 0; i < world.shocks.length; i += 1) {
      const s2 = world.shocks[i];
      const k = s2.life / s2.max;
      const r = 8 + k * SLAM_SHOCK;
      const a = (1 - k) * 0.9;
      const x = Math.round(s2.x - camX);
      const y = Math.round(s2.y);
      ctx.globalAlpha = a * 0.5;
      ctx.fillStyle = "#22e3e8";
      ctx.fillRect(x - r, y - 3, r * 2, 3);
      ctx.globalAlpha = a;
      ctx.fillStyle = "#ece6dc";
      ctx.fillRect(x - r * 0.72, y - 2, r * 1.44, 2);
      ctx.globalAlpha = a * 0.8;
      ctx.fillStyle = "#ffc233";
      ctx.fillRect(x - r * 0.34, y - 1, r * 0.68, 1);
      /* 两侧往上翻的碎石 */
      ctx.globalAlpha = a * 0.7;
      ctx.fillStyle = "#3d3553";
      ctx.fillRect(x - r + 2, y - 6 - k * 10, 3, 3);
      ctx.fillRect(x + r - 5, y - 5 - k * 12, 3, 3);
      ctx.globalAlpha = 1;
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
    rollT: 0,
    rollCd: 0,
    rollReady: true,
    slashT: 0,
    slashCd: 0,
    slashHit: 0,
    /* 这一刀往哪个方向砍（弧度，0 = 正右，π/2 = 正下）与刀光形状的种子 */
    slashAng: 0,
    slashSeed: 0,
    /* 落地缓冲：刚着地的那一小段播放落地帧，走路不会一落地就急着跑 */
    landT: 0,
    /* 这次翻滚是在空中起的：落地那一下要扬尘，也用来画下落速度线 */
    rollAir: false,
    /* 拔刀起手还剩多少时间 */
    drawT: 0,
    hitStop: 0,
    kills: 0,
    /* 连斩：手上还连着几刀、还剩多少时间断档 */
    chain: 0,
    chainT: 0,
    /* 空中下劈：悬在空中按斩触发，落地或超时结束。
       这不是新按键 —— 斩键在空中就是下劈，地上就是横扫。 */
    plowT: 0,
    /* 下砸：空中按住下再按斩。slamT 是本动作剩余时间，
       slamHit 记这一砸有没有结算过（防止落地那一帧重复震）。
       slamLock 是砸完之后的落地硬直，动不了但也不吃伤害。 */
    slamT: 0,
    slamHit: 0,
    slamLock: 0
  };

  const camera = { x: 0, shake: 0 };
  const scene = {
    mode: "play", ready: false, failed: false, paused: false,
    /* 大厅：默认进来是选关，不是直接开打。
       cursor 是高亮的那一关；held 记录「上一把打到哪儿」，下次回来就停在那儿。 */
    lobby: false, cursor: 0, held: 0, t: 0,
    /* 标题画面（开始大厅）：真页面进来先停在这一屏，两个入口 ——
       「开始」进选关大殿，「操作说明」就地翻一页键位表。
       help 是标题画面里的二级页，不单独成一个场景。 */
    /* 打击反馈：整屏闪光的强度。击杀 / 受击把它推高，逐帧衰减，
       画在所有图层之上。它只是个数字，不掷随机数。 */
    flash: 0,
    /* 过场：进关的黑幕、过关的刀光收束、失败的断线。
       每一段都是纯时间函数（只读 t），所以截图停在任意一帧都画得出来。 */
    enter: { t: 1, dur: 0.9 },
    outro: { t: 1, dur: 1.3 },
    fail: { t: 1, dur: 1.1 }
  };

  /* ---------------------------------------------------------
     10b. 武士零式画面后期（扫描线 / 故障带 / 色差）
     ---------------------------------------------------------
     三层都叠在「已经画完的整帧」上，所以要在离屏画布上先合成，
     再一次性盖回可见画布 —— 直接对可见画布 getImageData 会每帧
     拷贝 576×324×4 字节，手机上必掉帧。

     降级：document.documentElement.dataset.lite === "2" 时整层不生效
     （和站内其它「极致档」同一套开关）；用户也能用机台上的
     [data-arcade-crt] 按钮单独关掉。 */
  const crt = {
    on: !lite2,
    /* 故障带只在「有时候」出现：一直抖就成了噪声，看不出是故障 */
    glitchT: 0,
    nextGlitch: 2.4,
    bands: []
  };

  let post = null;      /* 离屏合成画布 */
  let postCtx = null;
  let scanCache = null; /* 扫描线图案：按当前画布分辨率生成一次，之后只贴 */

  function postInit() {
    if (post || !canvas) return;
    post = document.createElement("canvas");
    post.width = canvas.width;
    post.height = canvas.height;
    postCtx = post.getContext("2d");
    if (postCtx) postCtx.imageSmoothingEnabled = false;
    scanCache = null;
  }

  /* 扫描线：每 SCAN_EVERY 个设备像素一条 SCAN_THICK 像素的黑线。
     用一张 1×n 的图案平铺，比每帧画几百条 fillRect 便宜得多。 */
  const SCAN_EVERY = 3;
  function scanPattern() {
    if (scanCache) return scanCache;
    const h = SCAN_EVERY;
    const c = document.createElement("canvas");
    c.width = 1;
    c.height = h;
    const g = c.getContext("2d");
    if (!g) return null;
    g.fillStyle = "rgba(0,0,0,0.38)";
    g.fillRect(0, 0, 1, 1);
    try {
      scanCache = ctx.createPattern(c, "repeat");
    } catch (e) {
      scanCache = null;
    }
    return scanCache;
  }
  const flags = { checkpoint: false, clear: false, clearAt: 0 };

  /* ---------------------------------------------------------
     7c. 伤害管线（材料 §2.4）
     ---------------------------------------------------------
     材料里生命是几百上千的连续值，这里是「1 格 = 1 点」：
     乘子与阈值照抄，单位交给 maxLife 决定，所以普通一刀仍然等于 1 格。
     三条顺序约束是材料里唯一写死的：
       ① TrueDamagePct 作用在最终伤害上（不是打在减伤前的 base 上）；
       ② 回血池只吃 dmg - trueDmg；
       ③ 减伤在暴击之后还是之前是无所谓的（材料明确说「减伤必须在暴击之前」是错的），
          这里按材料给的式子写，不额外排序。 */
  function damageReduction(attacker, defender) {
    const dr = DMG.weaponDR * (attacker.weaponLevel || 0)
      + DMG.talismanDR * (defender.talismanLevel || 0);
    return Math.min(DMG.maxDR, dr);
  }

  function computeDamage(attacker, defender) {
    let base = attacker.power === undefined ? 1 : attacker.power;
    base *= 1 + DMG.itemBonus * (attacker.gearLevel || 0);
    if (attacker.crit) base *= DMG.critMul;
    const dmg = base * (1 - damageReduction(attacker, defender));
    const trueDmg = dmg * DMG.truePct;
    return { total: dmg, trueDmg: trueDmg, rallyDmg: dmg - trueDmg };
  }

  /* §2.4.4 软上限：capped = lo + span * x / (x + span)，最后 round。
     lo = min * maxLife，span = max * maxLife - lo，x = dmg - lo。
     min 全为 0，所以是纯饱和：小伤害几乎无感，大伤害压到 span 附近。 */
  function softCapDamage(dmg, maxLife, band) {
    if (!band || !(maxLife > 0)) return dmg;
    const lo = band[0] * maxLife;
    const span = band[1] * maxLife - lo;
    if (!(span > 0)) return dmg;
    const x = dmg - lo;
    if (x <= 0) return dmg;
    /* :1505 r = x/(x+span) → :1507 over = x*(1-r) → :1513 lo+over。
       化简就是 lo + x*span/(x+span)：伤害越大越贴近 span，饱和而不是放大。 */
    const r = x / (x + span);
    const over = x * (1 - r);
    return Math.round(lo + over);
  }

  /* 把一次伤害落到具体的受击者身上。
     A1（假定，材料未覆盖）：软上限是为几百点的血池设计的，
     本项目 BOSS 只有 6 格、一刀 1 格，直接套会把一刀压成 0.47 格，
     BOSS 战时长凭空翻倍 —— 那属于改包外数值。所以只有「单次伤害超过
     2 倍饱和跨度」时才真的封顶：6 格血池的跨度是 0.9 格，普通一刀不触发，
     真正的大爆发仍然会被压。 */
  function applyDamage(attacker, defender) {
    const hit = computeDamage(attacker, defender);
    let dmg = hit.total;
    if (defender.softCap) {
      /* 软上限照 §2.4.4 的 14 条算术原样走，只补一条保底：
         材料的血池是几千点、伤害几百点，round() 抹不掉零头；
         本作 BOSS 6 格、一刀 1 点，同一式子会 round 成 0，
         等于 BOSS 打不死 —— 那不是「更还原」，是坏掉。
         所以封顶结果只允许落在 (0, dmg] 之间：至少 1 点，且绝不放伤。 */
      const capped = softCapDamage(dmg, defender.maxLife, defender.softCap);
      if (dmg > 0) dmg = Math.min(dmg, Math.max(1, capped));
      else dmg = capped;
    }
    defender.hp = (defender.hp === undefined ? 0 : defender.hp) - dmg;

    /* ---- 副作用（§2.4.2 第 4 段）----
       回血池与破防只在 defender 带对应字段时才跑。本作是 3 颗心 /
       敌人 1 格 / BOSS 6 格，没有「几百点」的连续血池，所以默认不挂；
       机制与数值按材料原样移植且可单测，但在本作尺度下不触发。
       见报告「与原作的差异」。 */
    if (defender.rally !== undefined) {
      const cap = DMG.rallyCap * (defender.maxLife || 1);
      defender.rally = Math.min(cap, defender.rally + DMG.rally * hit.rallyDmg);
      defender.rallyHold = 0;
    }
    if (defender.breach !== undefined) {
      defender.breach += dmg;
      if (defender.breach >= DMG.breachThreshold) {
        defender.breach = 0;
        defender.stun = Math.max(defender.stun || 0, DMG.breachStun);
      }
    }
    return { dmg: dmg, trueDmg: hit.trueDmg, rallyDmg: hit.rallyDmg, defender: defender };
  }

  /* 回血池的漏：停手 rallyDelay 秒后，每秒扣 maxLife 的 rallyLoss。
     材料 RallyEffectLoss {0.3, 0.08}。 */
  function stepRally(defender, dt) {
    if (!defender.rally) return;
    const before = Math.max(0, (defender.rallyHold || 0) - DMG.rallyDelay);
    defender.rallyHold = (defender.rallyHold || 0) + dt;
    /* 只流失「越过 0.3s 停手期之后」的那一段：停手期本身不扣血。
       直接乘 dt 会把停手那 0.3s 也算进去，池子漏得比材料快。 */
    const after = Math.max(0, defender.rallyHold - DMG.rallyDelay);
    const lost = after - before;
    if (lost <= 0) return;
    defender.rally = Math.max(0, defender.rally - DMG.rallyLoss * (defender.maxLife || 1) * lost);
  }

  /* 破防槽按 BreachDecay 每秒漏；硬直计时同时走。 */
  function stepBreach(defender, dt) {
    if (defender.breach > 0) defender.breach = Math.max(0, defender.breach - DMG.breachDecay * dt);
    if (defender.stun > 0) defender.stun = Math.max(0, defender.stun - dt);
  }

  function playerStats() {
    return {
      power: 1,
      gearLevel: player.gearLevel || 0,
      weaponLevel: player.weaponLevel || 0,
      crit: false
    };
  }

  function defenderStats(hp, maxLife, extra) {
    const out = { hp: hp, maxLife: maxLife, talismanLevel: 0 };
    if (!extra) return out;
    if (extra.softCap) out.softCap = extra.softCap;
    /* 只有显式传了池子才挂：见 applyDamage 里的说明 */
    if (extra.rally !== undefined) { out.rally = extra.rally; out.rallyHold = 0; }
    if (extra.breach !== undefined) { out.breach = extra.breach; out.stun = extra.stun || 0; }
    return out;
  }

  function resetPlayer(atCheckpoint) {
    const x = atCheckpoint && flags.checkpoint ? level.checkpoint * TILE : 2 * TILE;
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
    player.rollT = 0;
    player.rollCd = 0;
    player.rollReady = true;
    player.slashT = 0;
    player.slashCd = 0;
    player.slashHit = 0;
    player.slashAng = 0;
    player.drawT = 0;
    player.rollAir = false;
    player.chain = 0;
    player.chainT = 0;
    player.plowT = 0;
    player.slamT = 0;
    player.slamHit = 0;
    player.slamLock = 0;
    camera.x = Math.max(0, Math.min(level.cols * TILE - VIEW_W, player.x - VIEW_W * 0.42));
  }

  function hurtPlayer(cause) {
    if (player.invuln > 0 || player.dead) return;
    player.lives -= 1;
    player.invuln = 1.6;
    player.hurt = 0.4;
    camera.shake = 0.5;
    scene.flash = Math.max(scene.flash, 0.85);
    sound.play("stomp", { volume: 0.7 });
    spawn(player.x + player.w / 2, player.y + player.h / 2, 16, "#ff2e63", 130, 0.6);
    breakChain();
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
     9. 切关
     --------------------------------------------------------- */
  function loadLevel(index) {
    const next = LEVELS[index];
    if (!next) return false;
    level = next;
    levelIndex = index;
    buildWorld();
    if (atlas.tiles) bakeGround();
    /* 浮字别带到新关去 */
    floatText.life = 0;
    /* 切关时把命和币原样带过去：短关是奖励关，不是重新投胎 */
    flags.checkpoint = false;
    flags.clear = false;
    flags.clearAt = 0;
    /* 过关过场不在这里放：那是「走到旗杆」才触发的。
       刚进关就收幕会把关卡整个盖住。 */
    scene.outro.t = 1;
    scene.fail.t = 1;
    resetPlayer(false);
    syncExitBar();
    syncLevelLabel();
    return true;
  }

  /* 机台右上角那行关名。
     它原来是写死的「// WORLD 1-1」，进了水管去短关也还挂着 1-1，
     看着像没进去。这里跟着 level 走。 */
  function syncLevelLabel() {
    if (!levelLabel) return;
    const name = String(level.name || "").replace(/^WORLD\s+/i, "").trim();
    levelLabel.textContent = "// WORLD " + (name || "1-1");
  }

  function goBackToMain() {
    if (levelIndex === 0) return false;
    return loadLevel(0);
  }

  /* 通关时盖在画面上的那行字。
     主关没有编号（它自己就是 1-1），写「主关通关」；
     短关按自己的关卡名走，「WORLD 1-A」→「1-A 通关」。 */
  function clearTitle() {
    const name = String(level.name || "").replace(/^WORLD\s+/i, "").trim();
    if (!level.exit && (!name || name === "1-1")) return "主关通关";
    return (name || "关卡") + " 通关";
  }

  /* 关底出口条：只有带 exit 的短关、且真过了旗杆才亮 */
  function syncExitBar() {
    if (!exitBar) return;
    const exit = level.exit;
    const show = !!(exit && flags.clear && !player.dead);
    exitBar.hidden = !show;
    if (!show) return;
    if (exitText) exitText.textContent = level.name + " 通关 · 出口在这儿";
    if (exitGo) {
      exitGo.setAttribute("href", exit.href);
      exitGo.textContent = exit.label;
    }
  }

  /* 站到管子上按 ↓：进这根管子通向的那一关 */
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
        const target = typeof pipe.level === "number" ? pipe.level : 0;
        if (target === levelIndex) continue;
        sound.play("coin", { volume: 0.5 });
        loadLevel(target);
        say("进了水管 —— " + (level.name || "新的一关"));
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
        spawn(col * TILE + TILE / 2, row * TILE + TILE / 2, 12, "#ff2e63", 120, 0.55);
        sound.play("stomp", { volume: 0.5 });
        return;
      }
      b.used = true;
      if (b.kind === "$") {
        player.coins += 1;
        sound.play("coin", { volume: 0.5 });
        spawn(col * TILE + TILE / 2, row * TILE, 8, "#ffc233", 90, 0.5);
        return;
      }
      /* 问号方块：按出现顺序取一句，浮在方块上方 —— 不暂停、不弹窗 */
      const next = world.blocks.filter(function (x) { return x.kind === "?"; });
      const order = next.indexOf(b);
      const pool = level.lines && level.lines.length ? level.lines : LINES;
      const line = pool[order >= 0 ? order % pool.length : 0];
      sound.play("coin", { volume: 0.5 });
      showFloat(line, col, row);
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
      spawn(scratch.x + scratch.w / 2, scratch.y + scratch.h / 2, 10, "#ffc233", 80, 0.45);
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
      spawn(s.col * TILE + TILE / 2, s.row * TILE + 8, 10, "#8ff5f7", 90, 0.4);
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
      if (e.x > level.cols * TILE - e.w) e.x = level.cols * TILE - e.w;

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
        spawn(e.x + e.w / 2, e.y + e.h / 2, 10, "#221b30", 100, 0.45);
      } else {
        /* 挥刀格挡：刀还在挥，而且是正面撞上来的，就把这只拨掉。
           这就是「刀既是攻也是守」—— 站在怪堆里按准时机，不用跑，
           一刀能把贴上来的那只当盾使。背面撞上来不挡：得转身。 */
        const facing = (e.x + e.w / 2 - (player.x + player.w / 2)) * player.dir > 0;
        if (player.slashT > 0 && player.slashHit <= 0 && facing) {
          const slashDealt = applyDamage(playerStats(), e);
          e.hp = slashDealt.defender.hp;
          if (e.hp > 0) {
            /* 还没死：这一刀照样算命中，但不吃 kill / 连斩 */
            player.slashHit = 1;
            player.hitStop = HIT_STOP;
            camera.shake = Math.max(camera.shake, 0.3);
            continue;
          }
          e.alive = false;
          e.dying = 0;
          player.kills += 1;
          player.coins += 1;
          addChain(1);
          player.slashHit = 1;
          player.rollReady = true;
          player.rollCd = 0;
          player.hitStop = HIT_STOP;
          camera.shake = Math.max(camera.shake, 0.3);
          sound.play("stomp", { volume: 0.75, rate: 1.2 });
          spawn(e.x + e.w / 2, e.y + e.h / 2, 18, "#22e3e8", 170, 0.45);
          spawn(e.x + e.w / 2, e.y + e.h / 2, 8, "#ece6dc", 90, 0.3);
          world.bolts.push({
            x: e.x + e.w / 2, y: e.y + e.h / 2,
            dir: player.dir, life: 0, max: 0.22,
            len: 30 + Math.random() * 8
          });
          say("挡下一刀");
          continue;
        }
        /* 冲刺中撞到怪不算受伤 —— 冲刺本来就该是「穿过去」 */
        if (player.rollT <= 0) hurtPlayer("enemy");
      }
    }
  }

  /* ---------------------------------------------------------
     11. 每帧推进
     --------------------------------------------------------- */
  function step(dt) {
    /* 过场计时器：和逻辑同一根轴，冻住（hitStop / dead）时照样走。
       纯累加，绘制端只读它 —— 这样截图停在任意一帧都画得出来。 */
    /* 打击闪光：任何场景都衰减，标题画面里也一样（不会有人点，但保持一致） */
    if (scene.flash > 0) scene.flash = Math.max(0, scene.flash - dt * 4.2);
    if (scene.lobby) {
      scene.t += dt;
      return;
    }
    if (scene.enter.t < 1) scene.enter.t = Math.min(1, scene.enter.t + dt / scene.enter.dur);
    if (scene.outro.t < 1) scene.outro.t = Math.min(1, scene.outro.t + dt / scene.outro.dur);
    if (scene.fail.t < 1) scene.fail.t = Math.min(1, scene.fail.t + dt / scene.fail.dur);

    /* 浮字不该被死局冻住：人已经倒了，字照样飘完 */
    stepFloat(dt);

    /* 命中顿帧：这一小段时间里整个世界几乎停住，只把计时器走掉。
       粒子照常飞（stepParticles 在外面单独跑），所以看上去是
       「人停住、血花还在炸」—— 一刀切进去的顿挫感就是这么来的。 */
    if (player.hitStop > 0) {
      player.hitStop = Math.max(0, player.hitStop - dt);
      player.slashT = Math.max(0, player.slashT - dt * 0.35);
      camera.shake = Math.max(camera.shake, 0.12);
      return;
    }

    if (player.dead) {
      player.invuln = Math.max(0, player.invuln - dt);
      return;
    }

    const accel = player.onGround ? ACCEL_GROUND : ACCEL_AIR;
    /* 键盘是开关量，摇杆是连续量：先各取各的，再取绝对值大的那个。
       两边同时推不会互相吃掉，松开一边另一边立刻接管。 */
    const axis = inputAxis();
    const target = axis * SPEED;

    player.rollCd = Math.max(0, player.rollCd - dt);
    player.slashCd = Math.max(0, player.slashCd - dt);
    player.slashT = Math.max(0, player.slashT - dt);
    player.drawT = Math.max(0, player.drawT - dt);
    player.landT = Math.max(0, player.landT - dt);
    /* 下劈：按着 PLOW_SPEED 往下砸，时间到或落地就收 */
    if (player.plowT > 0) {
      player.plowT = Math.max(0, player.plowT - dt);
      if (player.onGround) {
        player.plowT = 0;
        camera.shake = Math.max(camera.shake, 0.26);
        spawn(player.x + player.w / 2, player.y + player.h, 14, "#8ff5f7", 140, 0.4);
        spawn(player.x + player.w / 2, player.y + player.h, 8, "#ece6dc", 80, 0.3);
        sound.play("stomp", { volume: 0.5, rate: 0.8 });
      }
    }

    /* 下砸：一路怼到底，落地那一帧只结算一次。
       slamHit 是那道「只结算一次」的闸 —— 落地后还会在 onGround 待很多帧，
       没有它就会每帧都震一次，把整屏的怪反复掀翻、连斩也一路虚涨。 */
    /* 落地硬直：动不了，也不吃伤害。
       递减放在结算之前 —— 结算刚设上的那一帧不该被立刻扣掉一帧，
       否则「落地瞬间能不能动」在结算和物理两处会给出不同答案。 */
    if (player.slamLock > 0) player.slamLock = Math.max(0, player.slamLock - dt);

    if (player.slamT > 0) {
      player.slamT = Math.max(0, player.slamT - dt);
      if (player.onGround && !player.slamHit) {
        player.slamHit = 1;
        player.slamT = 0;
        player.slamLock = SLAM_LOCK;
        impactShock(player.x + player.w / 2, player.y + player.h);
      }
    }

    /* 连斩断档：手停下来超过 CHAIN_WINDOW 就归零 */
    if (player.chainT > 0) {
      player.chainT = Math.max(0, player.chainT - dt);
      if (player.chainT === 0) breakChain();
    }

    if (player.slamT > 0) {
      /* 下砸：竖直速度锁死在 SLAM_SPEED，水平几乎不动。
         砸到底由上面那段结算，这里只管把人往下怼。 */
      player.vy = SLAM_SPEED;
      player.vx *= 0.5;
    } else if (player.slamLock > 0) {
      /* 落地硬直：动不了，但站住（开团的收尾不该被自己滑走） */
      player.vx = 0;
      player.vy = 0;
    } else if (player.rollT > 0) {
      /* 翻滚中：速度恒定、无视重力、不能转向。
         撞墙由 resolveX 收掉；resolveY 仍然照跑，撞到天花板会停下。 */
      const before = player.rollT;
      player.rollT = Math.max(0, player.rollT - dt);
      /* 冷却从「滚完」那一刻才开始计时 —— 从起手算的话，
         0.34s 的动作早就把 0.16s 的冷却吃干净了，等于没有冷却。 */
      if (before > 0 && player.rollT === 0) player.rollCd = ROLL_COOLDOWN;
      /* 翻滚结束那一帧把速度收回「当前输入」，不是无条件给跑速。
         无条件给 player.dir * SPEED 的后果：松手滚完还会自己往前飘
         8~11px（430 的余速被一次性换成 150 的跑速），
         而且飘的方向是旧朝向 —— 滚完想立刻往回走，人会先被顶出去一段。 */
      player.vx = player.rollT > 0 ? player.dir * ROLL_SPEED : axis * SPEED;
      /* 翻滚中照样吃重力：空中是全额（和普通下落一样重），
         地上不累加 —— 贴地滚的时候垂直速度该一直是 0。
         所以空中滚会明显往下掉，落地就接着滚。 */
      if (player.onGround) player.vy = 0;
      else player.vy = Math.min(FALL_MAX, player.vy + GRAVITY * dt * ROLL_AIR_GRAVITY);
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
        spawn(player.x + player.w / 2, player.y + player.h, 6, "#8ff5f7", 60, 0.3);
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
    /* 空中翻滚落地：砸起一圈尘，告诉人「这一下是有重量的」 */
    if (player.onGround && player.rollAir) {
      player.rollAir = false;
      for (let i = 0; i < 10; i += 1) {
        spawn(player.x + player.w / 2 + (i - 5) * 3, player.y + player.h - 2,
          1, i % 3 === 0 ? "#22e3e8" : "#3d3553", 70, 0.32);
      }
      camera.shake = Math.max(camera.shake, 0.12);
      sound.play("stomp", { volume: 0.3, rate: 1.5 });
    }
    /* 落地帧：从空中落到地上的那一帧起播，land 行只有 2 帧，
       播完就回 idle。滑墙、贴地走都不算落地。 */
    if (player.onGround && !wasGround) player.landT = HERO_LAND_TIME;
    /* 落地恢复冲刺：站在地上就随时能再冲 */
    if (player.onGround && player.rollT <= 0) player.rollReady = true;

    stepPipes();
    stepMovers(dt);
    stepCoins();
    stepSprings();
    stepHazards();
    stepSlash();
    stepEnemies(dt);
    stepBoss(dt);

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
    if (!flags.checkpoint && player.x > level.checkpoint * TILE) {
      flags.checkpoint = true;
      say("到检查点了");
      spawn(player.x, player.y, 14, "#22e3e8", 90, 0.6);
    }

    /* 终点 */
    const flagPx = level.flagX * TILE;
    /* 竞技场没有旗杆：通关只认打赢 BOSS，走过去不算 */
    if (!level.boss && !flags.clear && player.x + player.w > flagPx) {
      flags.clear = true;
      flags.clearAt = 0;
      scene.outro.t = 0;
      sound.play("clear");
      if (sound.bgm) sound.bgm.volume = 0.12;
      spawn(flagPx, (GROUND_ROW - 5) * TILE, 26, "#ffc233", 150, 0.9);
    }
    if (flags.clear) flags.clearAt = Math.min(1, flags.clearAt + dt * 0.8);
    syncExitBar();

    /* 相机 */
    const want = player.x + player.w / 2 - VIEW_W * 0.42;
    camera.x += (want - camera.x) * Math.min(1, dt * 8);
    camera.x = Math.max(0, Math.min(level.cols * TILE - VIEW_W, camera.x));
    if (camera.shake > 0) camera.shake = Math.max(0, camera.shake - dt * 2);
  }

  /* ---------------------------------------------------------
     12. 绘制
     --------------------------------------------------------- */
  /* 黑底霓虹：三段天色都不再是「白天」，而是三种夜。
     dawn = 破晓前的冷青，day = 深蓝夜深，dusk = 紫罗兰夜。 */
  /* 三种天都压到近乎全黑，差别只在最后一档的偏色：
     清晨偏冷青、白天偏蓝紫、黄昏偏血红 —— 武士零那种「天是黑的，
     颜色只从灯和血里来」的调子。 */
  const SKY = {
    dawn: ["#040309", "#080b14", "#0d1622"],
    day: ["#03030a", "#070714", "#12102a"],
    dusk: ["#08040c", "#150719", "#2e0a1c"]
  };

  function zoneAt(col) {
    let name = "dawn";
    for (let i = 0; i < level.zones.length; i++) {
      if (col >= level.zones[i][0]) name = level.zones[i][1];
    }
    return name;
  }

  /* 视差层。公式照 deadcells_逆向分析.md §2.11.2：
       fx = (1 - kx) * scrollX + kx
       px = round(x * fx)                 —— 必须取整，不取整像素会抖
     这里没有关卡宽度，用「层速度」直接代替 kx：相机位移 * 速度 = 偏移量，
     再 round 到整数像素。

     排布方式照 §2.11.1 的洗牌袋（libs.RandDeck）：袋里装的是拱门下标，
     抽完一整袋才重洗，所以同一屏里三种拱门出现的次数几乎相等、相邻两个不重样。
     原作那条袋由种子驱动；这里必须每帧画出同一结果（ui 回归会比对两次绘制），
     所以种子是固定常数，走 MINSTD（§1.4.1 的 seed*16807%2147483647）。

     为什么是「成排的道具」而不是铺满整屏的墙：素材里的拱门是 256x128 的独立
     拱廊（archeSmallBg_0/1/2），左右列逐行差 122/128 —— 它是画出来的连续拱廊，
     不是可平铺的砖块，横向硬拼会每隔 256px 出现一道接缝。原作也是按道具摆的。
     而源图亮度只在 15..30 之间（Dead Cells 的地牢本来就极暗），铺满天空会把
     本作的霓虹底色压成一块平板，所以只让它当接地线附近的一道剪影。
     返回 false 表示图还没到位（或加载失败），调用方退回折线山。 */
  const PARALLAX_FAR_SPEED = 0.18;
  const PARALLAX_NEAR_SPEED = 0.3;
  const PARALLAX_GROUND = GROUND_ROW * TILE;
  const ARCH_SPACING = 256;      /* 拱门间距 = 素材宽，横向紧邻成墙 */
  const ARCH_COUNT = 4;          /* 起铺数量，够盖满一屏 + 两侧余量 */

  /* MINSTD：seed = seed*16807 % 2147483647，取 30 位再模 n。 */
  function minstdNext(seed) {
    return (seed * 16807) % 2147483647;
  }

  /* 洗牌袋：按固定种子洗一遍下标，抽完一袋再洗。
     袋长 = 素材种类数，所以三张拱门时序列是 A B C | A' B' C'，绝不 A A。 */
  function deckOrder(count, seed) {
    const a = [];
    for (let i = 0; i < count; i++) a.push(i);
    let st = seed % 2147483647;
    for (let i = 0; i < count - 1; i++) {
      st = minstdNext(st);
      const j = (st & 0x3fffffff) % (count - i);
      const t = a[i]; a[i] = a[i + j]; a[i + j] = t;
    }
    return a;
  }

  /* 一排道具：按 spacing 等距摆 count 个，整排随相机平移。
     起点用模运算回到「相机的绝对位置」，所以拉远拉近不会累积误差，
     同一 camX 画两次结果完全一致。 */
  function propBand(imgs, camX, speed, spacing, groundY, alpha, seed, scale, target) {
    const g = target || ctx;
    if (!imgs || !imgs.length) return false;
    const ok = imgs.filter(function (m) { return m && m.width; });
    if (!ok.length) return false;
    const order = deckOrder(ok.length, seed);
    const shift = Math.round(camX * speed);
    const first = Math.floor(shift / spacing);
    const sc = scale || 1;
    const prevAlpha = g.globalAlpha;
    g.globalAlpha = alpha;
    for (let i = 0; i < ARCH_COUNT + 1; i++) {
      const idx = first + i;
      const img = ok[order[((idx % order.length) + order.length) % order.length]];
      const x = idx * spacing - shift;
      const dw = Math.round(img.width * sc);
      const dh = Math.round(img.height * sc);
      if (x > VIEW_W + 64 || x + dw < -64) continue;
      /* 底边贴接地线：素材缩放后高度会变，用底对齐而不是顶对齐算 dy */
      g.drawImage(img, Math.round(x), Math.round(groundY - dh), dw, dh);
    }
    g.globalAlpha = prevAlpha;
    return true;
  }

  /* 拱廊需要是「剪影」而不是「受光的石墙」：源图平均色 (52,76,104) 比天空
     (20,21,31) 还亮，直接贴上去会在天空里浮出一排浅蓝方块。
     素材不改 —— 先画进离屏画布，再在离屏上用 source-atop 只对已落笔的像素
     压一层墨色，天空（离屏透明处）完全不受影响。 */
  function silhouetteBand(imgs, camX, speed, spacing, y, alpha, seed, scale, ink, tint) {
    if (!bg.buf) {
      bg.buf = document.createElement("canvas");
      bg.buf.width = VIEW_W;
      bg.buf.height = VIEW_H;
      bg.bufCtx = bg.buf.getContext("2d");
    }
    const b = bg.bufCtx;
    b.clearRect(0, 0, VIEW_W, VIEW_H);
    if (!propBand(imgs, camX, speed, spacing, y, 1, seed, scale, b)) return false;
    b.save();
    b.globalCompositeOperation = "source-atop";
    b.fillStyle = ink;
    b.fillRect(0, 0, VIEW_W, VIEW_H);
    /* 源素材是 100% 不透明的整块砖墙（实测 alpha 0 像素数为 0），
       直接摆就是一整条实心方块。用 destination-in 给顶边做渐隐，
       让它从天空里淡出来，读成「接地线附近一排拱廊」而不是一堵墙。 */
    const dh = Math.round(128 * (scale || 1));
    const top = y - dh;
    const mask = b.createLinearGradient(0, top, 0, top + dh * 0.72);
    mask.addColorStop(0, "rgba(0,0,0,0)");
    mask.addColorStop(0.45, "rgba(0,0,0,0.55)");
    mask.addColorStop(1, "rgba(0,0,0,1)");
    b.globalCompositeOperation = "destination-in";
    b.fillStyle = mask;
    b.fillRect(0, 0, VIEW_W, VIEW_H);
    b.restore();
    const prev = ctx.globalAlpha;
    ctx.globalAlpha = alpha * tint;
    ctx.drawImage(bg.buf, 0, 0);
    ctx.globalAlpha = prev;
    return true;
  }

  function drawParallax(camX, palette) {
    if (!bg.arch.length && !bg.near) return false;
    /* 原作是「拱门成排摆在接地线附近」，不是一整面墙 —— 所以压到 0.72 倍高、
       底边贴着地平线，中间留出天空，主角才不会被同色调的背景吃掉。
       分区染色不用整块 fillRect（会在没有拱门的地方留下硬边色带），
       改成把剪影整体透明度按当前区间的天色深浅浮动。 */
    const tint = zoneTint(palette);
    silhouetteBand(bg.arch, camX, PARALLAX_FAR_SPEED, ARCH_SPACING,
                   PARALLAX_GROUND + 4, 0.92, 20261209, 0.72, "rgba(4,6,13,0.62)", tint);
    /* 近层：酒桶货箱的剪影，比远层更低，速度快一倍、墨色带一点品红 */
    if (bg.near) {
      silhouetteBand([bg.near], camX, PARALLAX_NEAR_SPEED, Math.round(ARCH_SPACING * 0.78),
                     PARALLAX_GROUND + 4, 0.95, 7, 0.48, "rgba(10,4,12,0.58)", tint);
    }
    return true;
  }

  /* 按天空底色的亮度算一个 0.78..1.12 的系数：天色越冷越暗，拱门压得越沉。
     纯查表，不引入随机数，同一 camX 画两次结果一致。 */
  function zoneTint(palette) {
    const c = palette[2] || "#1a1426";
    const r = parseInt(c.slice(1, 3), 16);
    const g2 = parseInt(c.slice(3, 5), 16);
    const b = parseInt(c.slice(5, 7), 16);
    const lum = (0.299 * r + 0.587 * g2 + 0.114 * b) / 255;
    return 1.12 - lum * 0.34;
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

    /* 视差层：Dead Cells 复刻包里的石墙与吊笼，按 §2.11.2 的公式错位。
       远层贴满地面以上当墙，近层压暗当吊笼 —— 素材是原作的紫罗兰色，
       tools/build-deadcells-layers.py 已经按亮度重映射到本作的黑底霓虹。
       没有这两张图时退回原来的折线山，观感不掉太多。 */
    if (drawParallax(camX, palette)) {
      /* 视差层已经占了远景，跳过折线山 */
    } else {
      /* 视差远山：两层，速度不同。
         压得很暗 —— 武士零的背景不抢人，山只是地上方的一道轮廓。 */
      const far = -(camX * 0.18) % (VIEW_W + 120);
      ctx.fillStyle = "rgba(30,24,46,0.55)";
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
      ctx.fillStyle = "rgba(14,26,30,0.65)";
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
    }

    /* 云：像素块拼的，跟着最慢一层走 */
    const cloud = -(camX * 0.1) % 260;
    ctx.fillStyle = "rgba(120,150,175,0.10)";
    for (let i = 0; i < 5; i++) {
      const bx = Math.round(cloud + i * 172 - 40);
      const by = 34 + (i % 3) * 26;
      ctx.fillRect(bx, by, 34, 8);
      ctx.fillRect(bx + 6, by - 6, 22, 8);
      ctx.fillRect(bx + 12, by - 11, 12, 6);
    }

    /* 地平线霓虹：贴着地面那一条淡光。
       武士零的夜景里，城里所有的灯最后都在地面附近糊成一条亮线。 */
    const hg = ctx.createLinearGradient(0, 190, 0, 240);
    hg.addColorStop(0, "rgba(255,46,99,0)");
    hg.addColorStop(0.7, "rgba(255,46,99,0.10)");
    hg.addColorStop(1, "rgba(34,227,232,0.16)");
    ctx.fillStyle = hg;
    ctx.fillRect(0, 190, VIEW_W, 50);

    /* 雨：不许用随机数 —— 每帧重掷会让雨点抽搐。
       位置全部由「下标 + 时间」算出来，斜着往下落，落到地面高度就重来。
       雨是武士零最认得出的背景元素，成本只有几十条短线。 */
    if (!calm) {
      const t = performance.now() / 1000;
      ctx.strokeStyle = "rgba(150,190,215,0.30)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < 46; i++) {
        /* 用两个互质的步长铺开，避免雨点排成一条条竖线 */
        const seedX = (i * 137.5) % VIEW_W;
        const speed = 210 + (i % 5) * 26;
        const span = VIEW_H + 40;
        const ry = (i * 53.3 + t * speed) % span - 20;
        const rx = seedX - camX * 0.12;
        const x = ((rx % VIEW_W) + VIEW_W) % VIEW_W;
        ctx.moveTo(x, ry);
        ctx.lineTo(x - 3, ry + 11 + (i % 3) * 3);
      }
      ctx.stroke();
    }
  }

  function drawMovers(camX) {
    for (let i = 0; i < world.movers.length; i++) {
      const m = world.movers[i];
      const x = Math.round(m.x - camX);
      const y = Math.round(m.y);
      ctx.fillStyle = "#2a243c";
      ctx.fillRect(x, y, m.w, m.h);
      ctx.fillStyle = "#1f1a2b";
      ctx.fillRect(x + 1, y + 1, m.w - 2, m.h - 3);
      ctx.fillStyle = "#221b30";
      ctx.fillRect(x + 2, y + 2, m.w - 4, 2);
      ctx.fillStyle = "#24182c";
      ctx.fillRect(x + 4, y + m.h - 3, 4, 3);
      ctx.fillRect(x + m.w - 8, y + m.h - 3, 4, 3);
    }
  }

  function drawSpikes(camX) {
    for (let i = 0; i < world.hazards.length; i++) {
      const h = world.hazards[i];
      const x = h.col * TILE - camX;
      const base = (h.row + 1) * TILE;
      ctx.fillStyle = "#2a243c";
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(x + k * 6, base);
        ctx.lineTo(x + k * 6 + 3, base - 9);
        ctx.lineTo(x + k * 6 + 6, base);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = "#8ff5f7";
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
      ctx.fillStyle = "#2a243c";
      ctx.fillRect(x + 2, base - 3, TILE - 4, 3);
      ctx.fillStyle = "#ff2e63";
      ctx.fillRect(x + 3, base - h, TILE - 6, 3);
      ctx.fillStyle = "#ffc233";
      ctx.fillRect(x + 4, base - h + 3, TILE - 8, 2);
      ctx.fillStyle = "#3d3553";
      ctx.fillRect(x + 5, base - h + 5, 2, Math.max(0, h - 5));
      ctx.fillRect(x + TILE - 7, base - h + 5, 2, Math.max(0, h - 5));
      /* 弹簧一直被压着，得有点「憋着劲」的动静：
         压缩量越大抖得越厉害，让人一眼看出这玩意儿马上要弹。 */
      const strain = s.compress > 0 ? s.compress : 0;
      const jit = calm ? 0 : Math.round(Math.sin(performance.now() / 90 + s.col) * (1 + strain * 3));
      if (jit) {
        ctx.fillStyle = "#ff2e63";
        ctx.fillRect(x + 3 + jit, base - h - 2, TILE - 6, 2);
      }
      /* 待机时顶面一下一下地亮，像在喘气 */
      if (!calm) {
        const pulse = 0.25 + Math.sin(performance.now() / 460 + s.col * 0.7) * 0.2;
        ctx.globalAlpha = Math.max(0, pulse);
        ctx.fillStyle = "#ffe08a";
        ctx.fillRect(x + 3, base - h, TILE - 6, 1);
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawCoins(camX, now) {
    for (let i = 0; i < world.coins.length; i++) {
      const c = world.coins[i];
      if (c.got) continue;
      const wob = calm ? 0 : Math.sin(now * 4 + c.phase);
      const x = c.col * TILE - camX;
      const y = c.row * TILE + 2 + wob;
      /* 金币翻面：横向宽度按 cos 收放，看着是在转，不是一个贴图在上下飘。
         少于 3px 宽时会「消失」一瞬，所以夹到 3 —— 像素游戏里宁可抖动也别闪没。 */
      const spin = calm ? 1 : Math.abs(Math.cos(now * 3 + c.phase));
      ctx.globalAlpha = 0.9;
      drawTile(T.COIN, Math.round(x), Math.round(y));
      if (!calm) {
        /* 翻到最窄那一刻给一道竖高光，像真的在反光 */
        ctx.globalAlpha = (1 - spin) * 0.85;
        ctx.fillStyle = "#ffe08a";
        ctx.fillRect(Math.round(x) + TILE / 2 - 1, Math.round(y) + 3, 2, TILE - 6);
      }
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
        /* 死亡：不是「啪」地消失，而是先被压成一张饼再淡掉。
           同时甩一圈碎屑，让人看出是「被打散了」而不是「没画出来」。 */
        if (e.dying > 0.5) continue;
        const k = Math.min(1, e.dying / 0.5);
        const squash = 1 - k * 0.7;
        ctx.globalAlpha = Math.max(0, 1 - k);
        ctx.fillStyle = "#221b30";
        ctx.fillRect(x + 2, Math.round(e.y + e.h - 4 * squash), e.w - 4, 4 * squash);
        ctx.globalAlpha = Math.max(0, (1 - k) * 0.75);
        ctx.fillStyle = e.kind === "flyer" ? "#22e3e8" : e.kind === "spiker" ? "#62be73" : "#ff2e63";
        ctx.fillRect(x + 2, Math.round(e.y + e.h - 3 * squash), e.w - 4, 2 * squash);
        if (k < 0.45) {
          ctx.globalAlpha = Math.max(0, (0.45 - k) * 1.6);
          ctx.fillStyle = "#ece6dc";
          const spread = k * 26;
          ctx.fillRect(x + 1 - spread, Math.round(e.y + 4 - spread * 0.5), 2, 2);
          ctx.fillRect(x + e.w - 3 + spread, Math.round(e.y + 6 - spread * 0.4), 2, 2);
          ctx.fillRect(x + e.w / 2, Math.round(e.y - 2 - spread * 0.7), 2, 2);
        }
        ctx.globalAlpha = 1;
        continue;
      }
      /* 三种怪现在各用各的素材（恶魔 / 蝙蝠 / 带刺史莱姆），剪影完全分得开。
         素材默认都朝右，所以「向左走」才翻面 —— 之前是反的，怪一直倒着走。 */
      const flip = e.vx < 0;
      const eT = e.anim || 0;
      if (e.kind === "walker") {
        /* 走地怪：恶魔 6 帧侧向跑循环，素材自带的迈腿，不再是「换皮的主角」 */
        /* 支点必须用「屏幕坐标」x（已经减过 camX），不是世界坐标 e.x。
           漏减 camX 会让贴图固定画在屏幕右侧 e.x 处，跟碰撞盒彻底脱节 ——
           相机一动怪就漂，滚过去的时候人和怪的位置看着全是乱的。 */
        const eo = charOrigin(x, e.y, e.w, e.h);
        const frame = C.WALK + (Math.floor(eT * 10) % C.WALK_COUNT);
        const bob = calm ? 0 : Math.abs(Math.sin(eT * 8)) * 1.2;
        drawCharX(frame, eo.dx, eo.dy, flip, { lift: bob, sy: 1 - bob * 0.015 });
      } else if (e.kind === "spiker") {
        /* 刺球：史莱姆的刺一伸一缩（素材 6 帧来回播），顶刺直接来自贴图，
           不再用代码画三根红条。碰撞盒没动，手感不变。 */
        const eo = charOrigin(x, e.y, e.w, e.h);
        /* 第 3 行 col0..col5 是刺「全竖 -> 全收」的 6 帧，col6 起是摊平帧，
           所以来回播必须锁在 0..5 以内，撞到 6 就会闪成一张饼。 */
        const step = calm ? 0 : Math.floor(eT * 7) % 10;
        const frame = C.SPIKE + (step < 5 ? step : 10 - step);
        drawCharX(frame, eo.dx, eo.dy, flip, {});
      } else {
        /* 飞行怪：蝙蝠 4 帧拍翅。贴图在格子里是居中摆的（它没有脚），
           所以支点用格子中心、原点用碰撞盒中心。 */
        const eo = charCenterOrigin(x, e.y, e.w, e.h);
        const frame = C.FLY + (Math.floor(eT * 10) % C.FLY_COUNT);
        const bob = calm ? 0 : Math.sin(eT * 5) * 2;
        drawCharX(frame, eo.dx, eo.dy + bob, flip, { center: true });
      }
    }
  }

  /* 玩家：永远是同一帧，只翻方向。
     图集里 index 0 是绿宇航员、index 2 是橙色小人 —— 换成两帧交替
     看起来不是「跑步」，是「两个人在闪」，所以不换帧。
     跑动的体感交给速度本身，不靠换图。 */
  function drawPlayer(camX) {
    if (player.dead) return;
    if (player.invuln > 0 && player.rollT <= 0 && Math.floor(player.invuln * 14) % 2 === 0) return;
    /* 原点走 charOrigin，和敌人、和判定盒用同一套换算。
       以前这里写死 -5 / -6（24px 时代留下的魔法数），
       换成 28px 的武士素材后脚底悬空 5px，跑步帧还会左右抖。 */
    const po = charOrigin(Math.round(player.x - camX), Math.round(player.y), player.w, player.h);
    const x = po.dx;
    const y = po.dy;

    /* 翻滚的拖尾：三条往身后淡出的剪影 + 一道贴地扫过的色带。
       剪影用和本体一样的旋转，不然会变成「三个人在滚」。 */
    if (player.rollT > 0) {
      const rk = 1 - player.rollT / ROLL_TIME;
      const trail = Math.round(player.dir * (10 + rk * 40));
      const gB = ctx.createLinearGradient(x + 12, 0, x + 12 - trail, 0);
      gB.addColorStop(0, "rgba(34,227,232,0.40)");
      gB.addColorStop(0.55, "rgba(255,46,99,0.20)");
      gB.addColorStop(1, "rgba(255,46,99,0)");
      ctx.globalAlpha = 1;
      ctx.fillStyle = gB;
      /* 色带画在身体中段：格子顶端留了 3px，所以从脚底往上量 */
      ctx.fillRect(x + 12 - (trail > 0 ? trail : 0), y + 10, Math.abs(trail), 12);
      /* 拖尾帧跟着本体走：有 hero 图集时用同一张翻滚帧（它本身就是滚的姿态，
         再绕脚底转一整圈会变成「球在打滚」），没有时退回老的两圈硬转。 */
      const rollFrame = atlas.hero
        ? HERO.ROLL + Math.min(HERO.ROLL_COUNT - 1, Math.floor(rk * HERO.ROLL_COUNT))
        : C.PLAYER;
      for (let i = 1; i <= 3; i++) {
        const trailOpt = {
          sy: ROLL_SQUASH,
          lift: 2,
          alpha: 0.30 - i * 0.07
        };
        /* 老素材是一张站姿图硬演翻滚，必须靠旋转才有「滚」的意思 */
        if (!atlas.hero) trailOpt.rot = player.dir * rk * Math.PI * 2;
        if (atlas.hero) drawHero(rollFrame, x - player.dir * i * 11, y, player.dir < 0, trailOpt);
        else drawCharX(rollFrame, x - player.dir * i * 11, y, player.dir < 0, trailOpt);
      }
      ctx.globalAlpha = 1;
      /* 空中翻滚的下落速度线：只在真的在往下掉时画，
         线越长说明掉得越快 —— 重力是看得见的。 */
      if (player.rollAir && player.vy > 40) {
        const fall = Math.min(1, player.vy / FALL_MAX);
        const lineLen = Math.round(6 + fall * 16);
        ctx.globalAlpha = 0.35 + fall * 0.4;
        ctx.fillStyle = "#8ff5f7";
        for (let i = 0; i < 3; i += 1) {
          const lx = x + 3 + i * 6;
          ctx.fillRect(lx, y - 4 - lineLen, 1, lineLen);
        }
        ctx.globalAlpha = 1;
      }
      /* 翻滚全程无敌，给一层贴地光环当作「现在打不到我」的明确提示 */
      const ringA = 0.28 * (1 - Math.abs(rk - 0.5) * 1.2);
      ctx.globalAlpha = Math.max(0, ringA);
      ctx.fillStyle = "#22e3e8";
      /* 光环必须贴地：y 是格子顶端，脚底在格子底往上 CHAR_FOOT 的地方 */
      ctx.fillRect(x + 4, Math.round(player.y) + player.h - 3, player.w + 8, 3);
      ctx.globalAlpha = 1;
    }
    /* 姿态：人物那 24×24 的贴图只有一张，动作全靠这一层变形做出来。
       优先级从上往下 —— 一个动作在演，就不该同时被另一个动作的变形叠上。
       k 用统一口径：动作刚从 0 走到 1，方便各姿态各自取用。 */
    const flip = player.dir < 0;
    let pose = null;
    if (player.rollT > 0) {
      /* 翻滚。hero 图集自带 6 帧真滚姿，所以只压扁、不再绕脚底转一整圈 ——
         帧已经在滚了，再转一圈会变成「球在打滚」，落地那帧还会甩头。
         老素材只有一张站姿，才需要靠旋转硬演。 */
      const k = 1 - player.rollT / ROLL_TIME;
      pose = atlas.hero
        ? { sy: ROLL_SQUASH, lift: 2 }
        : { rot: player.dir * k * Math.PI * 2, sy: ROLL_SQUASH, lift: 2 };
    } else if (player.slamT > 0) {
      /* 下砸：身体拉长、头朝下憋着劲 */
      pose = { sy: 1.14, sx: 0.86 };
    } else if (player.slamLock > 0) {
      /* 落地硬直：压扁成一坨，慢慢站回原样 */
      const k = player.slamLock / SLAM_LOCK;
      pose = { sy: 1 - k * 0.34, sx: 1 + k * 0.24 };
    } else if (player.slashT > 0 && player.plowT <= 0) {
      /* 挥刀分两段：起手先反向蓄力，出手才顺着刀的方向压过去。
         蓄力与发力的方向都跟着刀的方向走 —— 往下砍先踮脚举刀，
         往上砍先蹲下去，横砍先往后仰。 */
      const k = 1 - player.slashT / SLASH_TIME;
      const uy = Math.sin(player.slashAng);
      if (player.drawT > 0) {
        const dk = 1 - player.drawT / DRAW_TIME;
        if (uy > 0.5) pose = { sy: 1 + dk * 0.14, sx: 1 - dk * 0.08, lift: dk * 3 };
        else if (uy < -0.5) pose = { sy: 1 - dk * 0.14, sx: 1 + dk * 0.1 };
        else pose = { rot: -player.dir * dk * 0.2, sx: 1 - dk * 0.05 };
      } else {
        const swing = Math.sin(Math.min(1, k * 1.4) * Math.PI);
        if (uy > 0.5) pose = { rot: player.dir * swing * 0.42, sx: 1.06, sy: 1 - swing * 0.06 };
        else if (uy < -0.5) pose = { rot: -player.dir * swing * 0.14, sx: 1.04, sy: 1 + swing * 0.08 };
        else pose = { rot: player.dir * swing * 0.26, sx: 1.06 };
      }
    } else if (!player.onGround) {
      /* 空中：起跳拉长、下落压扁，这是最便宜也最有效的「有重量」提示 */
      const vy = player.vy;
      if (vy < -80) { pose = { sy: 1.12, sx: 0.92 }; }
      else if (vy > 220) { pose = { sy: 1.1, sx: 0.9 }; }
    } else if (Math.abs(player.vx) > 20) {
      /* 跑：上下颠两像素 + 左右轻微摆，节奏跟着速度走。
         只做 2px 的颠簸 —— 像素游戏里幅度大了就变成抽搐。 */
      const t = performance.now() / 1000;
      const bob = Math.sin(t * 15) * 1.4;
      pose = { lift: Math.abs(bob) * 1.6, sy: 0.97 + Math.abs(bob) * 0.03 };
    }
    /* 选帧。两条路：有 hero.png 就走真帧表（每个动作各有一组帧），
       没有就退回 chars.png 第 0 行那套「一张图硬演所有动作」。
       优先级和上面的姿态一致：一个动作在演，就不该被另一个动作的帧盖住。 */
    let frame, hasHero = !!atlas.hero;
    const nowS = performance.now() / 1000;
    if (hasHero) {
      if (player.rollT > 0) {
        /* 翻滚：6 帧真翻滚，按进度取整，转完正好是最后一帧 */
        const rk = 1 - player.rollT / ROLL_TIME;
        frame = HERO.ROLL + Math.min(HERO.ROLL_COUNT - 1, Math.floor(rk * HERO.ROLL_COUNT));
      } else if (player.slashT > 0 && player.plowT <= 0 && player.slamT <= 0) {
        /* 出刀：4 帧，起手 drawT 期间停在第一帧（举刀），出手才往后走 */
        const k = 1 - player.slashT / SLASH_TIME;
        const kk = player.drawT > 0 ? 0 : k;
        frame = HERO.ATK + Math.min(HERO.ATK_COUNT - 1, Math.floor(kk * HERO.ATK_COUNT));
      } else if (!player.onGround) {
        /* 空中：上升用 jump_00/01，下落用 jump_02 —— 素材就是这么分的 */
        if (player.vy < -60) frame = HERO.JUMP;
        else if (player.vy < 60) frame = HERO.JUMP + 1;
        else frame = HERO.JUMP + 2;
      } else if (player.landT > 0) {
        const lk = 1 - player.landT / HERO_LAND_TIME;
        frame = HERO.LAND + Math.min(HERO.LAND_COUNT - 1, Math.floor(lk * HERO.LAND_COUNT));
      } else if (Math.abs(player.vx) > 20) {
        frame = HERO.RUN + (Math.floor(nowS * 14) % HERO.RUN_COUNT);
      } else {
        frame = HERO.IDLE + (Math.floor(nowS * 4) % HERO.IDLE_COUNT);
      }
    } else {
      frame = C.IDLE;
      if (player.slashT > 0 && player.plowT <= 0 && player.slamT <= 0) {
        frame = C.ATTACK;
      } else if (!player.onGround || Math.abs(player.vx) > 20) {
        const rate = 9;
        frame = C.PLAYER + (Math.floor(nowS * rate * 1.6) % C.RUN_COUNT);
      } else {
        frame = C.IDLE + (Math.floor(nowS * 2.2) % C.IDLE_COUNT);
      }
    }
    /* 翻滚的拖尾剪影必须跟本体用同一组帧，否则拖出来的是另一个人的动作 */
    if (hasHero) {
      if (pose) drawHero(frame, x, y, flip, pose);
      else drawHero(frame, x, y, flip, null);
    } else {
      if (pose) drawCharX(frame, x, y, flip, pose);
      else drawChar(frame, x, y, flip);
    }

    /* 斩击：三层弧叠在一起。
       最外层是往两边甩开的冷白刃光，中间一道黄边，最里面一道粉色余辉；
       三层半径、角宽、线宽都随 k 各自变化，所以看着是「一道刃张开」，
       而不是一根线粗了一下。 */
    if (player.slashT > 0 && (player.plowT > 0 || player.slamT > 0)) {
      /* 下劈 / 下砸：一道竖直刃光从脚下往下拖，越接近落地越亮。
         下砸比下劈更亮更宽 —— 它是重击，视觉上该压过轻劈。 */
      const slam = player.slamT > 0;
      const k2 = slam ? 1 - player.slamT / SLAM_TIME : 1 - player.plowT / PLOW_TIME;
      const wide = slam ? 1.5 : 1;
      const px2 = Math.round(player.x - camX) + player.w / 2;
      const py2 = Math.round(player.y) + player.h;
      ctx.globalAlpha = 0.35 + k2 * 0.45;
      ctx.fillStyle = "#22e3e8";
      ctx.fillRect(px2 - 10 * wide, py2, 20 * wide, 6 + k2 * 14 * wide);
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = "#ece6dc";
      ctx.fillRect(px2 - 4 * wide, py2, 8 * wide, 8 + k2 * 10 * wide);
      ctx.globalAlpha = 0.7 * (1 - k2 * 0.5);
      ctx.fillStyle = "#ffc233";
      ctx.fillRect(px2 - 1 * wide, py2, 2 * wide, 10 + k2 * 16 * wide);
      ctx.globalAlpha = 1;
    } else if (player.slashT > 0) {
      const k = 1 - player.slashT / SLASH_TIME;
      const cx = Math.round(player.x - camX) + player.w / 2;
      const cy = Math.round(player.y) + player.h / 2;
      const ang = player.slashAng;
      const ux = Math.cos(ang);
      const uy = Math.sin(ang);
      const seed = player.slashSeed;

      /* 起手角分三档，刀光因此是「从哪儿来、到哪儿去」的一条划痕，
         而不是一条原地张开的弧：
         往下砍 —— 从头顶划下来（从上往下一下子）；
         往上砍 —— 从腰间的鞘里抽上去；
         横着砍 —— 从上后方斜着划到身前。 */
      let aStart, aEnd;
      if (uy > 0.5) { aStart = ang - Math.PI; aEnd = ang + 0.3; }
      else if (uy < -0.5) { aStart = ang + Math.PI; aEnd = ang - 0.3; }
      else { aStart = ang - player.dir * 2.0; aEnd = ang + player.dir * 0.35; }
      /* 刀光是「划过去」的：扫过的角度随时间张开，不是整条弧一起亮。 */
      const p = Math.min(1, k * 2.4);
      const a1 = aStart + (aEnd - aStart) * p;
      const ccw = aEnd < aStart;

      /* 拔刀起手：往哪个方向砍，起手就不一样。连斩时不重复。 */
      if (player.drawT > 0) {
        const dk = 1 - player.drawT / DRAW_TIME;
        const ease = dk * dk * (3 - 2 * dk);
        ctx.lineCap = "round";
        if (uy > 0.5) {
          /* 往下砍：先把刀举过头顶、手臂伸直，再一刀劈下来 */
          const sx = cx + player.dir * 3;
          const sy = cy - 5;
          const hx = cx + player.dir * (2 + ease * 2);
          const hy = cy - 12 - ease * 5;
          ctx.globalAlpha = 0.95;
          ctx.strokeStyle = "#574c74";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(hx, hy);
          ctx.stroke();
          /* 刀身：起手竖直朝上，出手时转到刀的方向 */
          const ba = lerpAng(-Math.PI / 2, ang, ease);
          const len = 5 + ease * 20;
          ctx.strokeStyle = "#ece6dc";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(hx, hy);
          ctx.lineTo(hx + Math.cos(ba) * len, hy + Math.sin(ba) * len);
          ctx.stroke();
          /* 头顶蓄力的一点光 */
          ctx.globalAlpha = 0.9 * (1 - dk);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(hx - 2, hy - 2, 4, 4);
        } else if (uy < -0.5) {
          /* 往上砍：反手握刀，从腰后的鞘里往上抽 */
          const hx = cx - player.dir * 6;
          const hy = cy + 7;
          ctx.globalAlpha = 0.9;
          ctx.strokeStyle = "#b8143f";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(hx - player.dir * 10, hy + 2);
          ctx.lineTo(hx, hy);
          ctx.stroke();
          /* 刀身：先顺着鞘的斜度，再转到刀的方向 */
          const sa = Math.atan2(-2, player.dir * 10);
          const ba = lerpAng(sa, ang, ease);
          const len = 4 + ease * 22;
          ctx.strokeStyle = "#ece6dc";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(hx, hy);
          ctx.lineTo(hx + Math.cos(ba) * len, hy + Math.sin(ba) * len);
          ctx.stroke();
          ctx.globalAlpha = 0.9 * (1 - dk);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(hx - 2, hy - 2, 4, 4);
        } else {
          /* 横砍：正手拔刀，刀尖先朝后，从头顶上方甩到身前 */
          const hx = cx - player.dir * 6;
          const hy = cy + 6;
          ctx.globalAlpha = 0.9;
          ctx.strokeStyle = "#b8143f";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(hx - player.dir * 9, hy + 3);
          ctx.lineTo(hx, hy);
          ctx.stroke();
          /* 刀身：绕上半圈甩过来（走上方，不走脚下） */
          const ba = ang + player.dir * Math.PI * (1 + ease);
          const len = 6 + ease * 22;
          ctx.strokeStyle = "#ece6dc";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.moveTo(hx, hy);
          ctx.lineTo(hx + Math.cos(ba) * len, hy + Math.sin(ba) * len);
          ctx.stroke();
          ctx.globalAlpha = 0.9 * (1 - dk);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(hx - 2, hy - 2, 4, 4);
        }
      }

      /* 刀光不是规整的圆弧，是一道抛物线月牙：
         两端收尖、中段外鼓，外缘按种子一节一节抖出缺口，
         所以每一刀的形状都不一样（一刀之内不抖）。
         画法：外缘走一遍抛物线，内缘收回来填成一片。 */
      const SEG = 12;
      const env = function (t) { const d = t * 2 - 1; return 1 - d * d; };
      const jit = function (i) {
        const j = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453;
        return Math.abs(j % 1);
      };
      /* 月牙：base 是内缘半径，bulge 是中段比两端多出去多少，thick 是最厚处的宽度 */
      const crescent = function (base, bulge, thick, wob) {
        ctx.beginPath();
        for (let i = 0; i <= SEG; i += 1) {
          const t = i / SEG;
          const ang2 = aStart + (a1 - aStart) * t;
          const e = env(t);
          const r = base + bulge * e + jit(i) * wob * e;
          const px = cx + Math.cos(ang2) * r;
          const py = cy + Math.sin(ang2) * r;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        for (let i = SEG; i >= 0; i -= 1) {
          const t = i / SEG;
          const ang2 = aStart + (a1 - aStart) * t;
          const r = base + bulge * env(t) - thick * env(t);
          ctx.lineTo(cx + Math.cos(ang2) * r, cy + Math.sin(ang2) * r);
        }
        ctx.closePath();
      };

      /* 外辉：一圈发虚的青，比刀身宽一圈 */
      ctx.globalAlpha = 0.42 * (1 - k * 0.7);
      ctx.fillStyle = "#22e3e8";
      crescent(SLASH_REACH - 12, 14, 16, 5);
      ctx.fill();

      /* 主刃：骨白，中段最厚 */
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#ece6dc";
      crescent(SLASH_REACH - 9, 12, 10 * (1 - k * 0.6), 3);
      ctx.fill();

      /* 刃口：琥珀色的一道细边，沿着外缘走 */
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = "#ffc233";
      ctx.lineWidth = 2.2 - k * 1.4;
      ctx.beginPath();
      for (let i = 0; i <= SEG; i += 1) {
        const t = i / SEG;
        const ang2 = aStart + (a1 - aStart) * t;
        const e = env(t);
        const r = SLASH_REACH - 9 + 12 * e + jit(i) * 3 * e;
        const px = cx + Math.cos(ang2) * r;
        const py = cy + Math.sin(ang2) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();

      /* 外圈：品红锯齿，抛物线再往外一档，缺口比主刃更明显 */
      ctx.globalAlpha = 0.75 * (1 - k);
      ctx.strokeStyle = "#ff2e63";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i <= SEG; i += 1) {
        const t = i / SEG;
        const ang2 = aStart + (a1 - aStart) * t;
        const e = env(t);
        const r = SLASH_REACH - 4 + 14 * e + jit(i + 40) * 8 * e;
        const px = cx + Math.cos(ang2) * r;
        const py = cy + Math.sin(ang2) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();

      /* 残心：刀光扫完之后，刀尖前头留一道细白线，像抖掉刀上的血。 */
      if (k > 0.72) {
        const zk = (k - 0.72) / 0.28;
        const tx = cx + ux * (SLASH_REACH + 6);
        const ty = cy + uy * (SLASH_REACH + 6);
        ctx.globalAlpha = 0.85 * (1 - zk);
        ctx.strokeStyle = "#ece6dc";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tx - uy * 8, ty + ux * 8);
        ctx.lineTo(tx + uy * 8, ty - ux * 8);
        ctx.stroke();
      }

      ctx.lineCap = "butt";
      ctx.globalAlpha = 1;
      ctx.lineWidth = 1;
    }
  }

  function drawPipes(camX) {
    for (let i = 0; i < world.pipes.length; i++) drawPipe(world.pipes[i], camX);
  }

  function drawFlag(camX) {
    /* 竞技场没有旗杆，画出来会让人以为跑过去就算过 */
    if (level.boss) return;
    const x = level.flagX * TILE - camX;
    if (x < -40 || x > VIEW_W + 40) return;
    const base = GROUND_ROW * TILE;
    ctx.fillStyle = "#2a243c";
    ctx.fillRect(x, base - 130, 4, 130);
    ctx.fillStyle = "#3d3553";
    ctx.fillRect(x - 2, base - 134, 8, 6);
    /* 旗面不是一块硬三角：下沿用两条正弦叠出「被风扯着」的边。
       三角只有三个顶点，动起来像在平移；多切几段才有布的感觉。 */
    const now = performance.now();
    const cx0 = x + 4;
    const top = base - 128;
    const bot = base - 104;
    const tip = x + 40;
    ctx.fillStyle = flags.clear ? "#22e3e8" : "#ff2e63";
    ctx.beginPath();
    ctx.moveTo(cx0, top);
    const SEG = 5;
    for (let i = 1; i <= SEG; i++) {
      const t = i / SEG;
      const w = calm ? 0 : Math.sin(now / 260 - t * 2.4) * (3 + t * 4);
      ctx.lineTo(cx0 + (tip - cx0) * t, top + 10 * t - w * 0.35);
    }
    for (let i = SEG; i >= 0; i--) {
      const t = i / SEG;
      const w = calm ? 0 : Math.sin(now / 210 - t * 3.1) * (2 + t * 3);
      ctx.lineTo(cx0 + (tip - cx0) * t, bot - 14 * (1 - t) + w * 0.4);
    }
    ctx.closePath();
    ctx.fill();
    /* 旗面中缝：一条比旗面更深的窄带，让飘动有层次而不是一整片纯色 */
    if (!calm) {
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = flags.clear ? "#8ff5f7" : "#8a0f45";
      ctx.beginPath();
      for (let i = 0; i <= SEG; i++) {
        const t = i / SEG;
        const w = Math.sin(now / 240 - t * 2.8) * (2 + t * 3);
        const yy = top + (bot - top) * 0.5 + w;
        if (i === 0) ctx.moveTo(cx0 + 2, yy);
        else ctx.lineTo(cx0 + (tip - cx0) * t, yy);
      }
      ctx.strokeStyle = flags.clear ? "#8ff5f7" : "#8a0f45";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    /* 旗杆顶端一圈常亮的微光，远处也能一眼看到终点在哪 */
    ctx.globalAlpha = 0.55 + Math.sin(now / 380) * 0.18;
    ctx.fillStyle = flags.clear ? "#8ff5f7" : "#ffc233";
    ctx.fillRect(x - 1, base - 136, 6, 3);
    ctx.globalAlpha = 1;
  }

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
    drawBoss(camX);
    drawBossTelegraph(camX);
    drawPlayer(camX);
    drawShocks(camX);
    drawFx(camX);
    drawBolts(camX);
    drawParticles(camX);
  }


  /* BOSS 的绘制
     ---------------------------------------------------------
     wind 阶段的危险带直接用 boss.box 画 —— 和判定同一个矩形，
     所以「亮出来哪儿会挨打」是字面意义上的实话。

     姿态也和状态挂钩：wind 时压低后仰（蓄力），active 时前倾（出手），
     recover 时塌下去（破绽）。姿态和判定都由 boss.state 派生，
     不会出现「看着还在收招，其实已经能打你」。 */
  /* 危险带单独一层：本体画完再叠，避免「品红的本体 + 品红的带」糊成一块，
     也避免带把本体盖住看不见轮廓。 */
  /* 危险带单独一层：本体画完再叠，避免「品红的本体 + 品红的带」糊成一块，
     也避免带把本人盖住、看不见轮廓。 */
  function drawBossTelegraph(camX) {
    if (!boss.active || !boss.box) return;
    if (boss.state !== "wind" && boss.state !== "active") return;
    const bx = Math.round(boss.x - camX);
    if (bx < -220 || bx > VIEW_W + 220) return;

    const k = boss.state === "active" ? 1 : 1 - boss.t / Math.max(0.01, bossWindTime(boss.act));
    const bx0 = Math.round(boss.box.x - camX);
    const by0 = Math.round(boss.box.y);
    const w = Math.round(boss.box.w);
    const h = Math.round(boss.box.h);

    /* 底纹。黑底上太淡就等于没画，所以起势期就给到 0.20，
       出手那一下直接 0.42 —— 用户要第一时间看出「就是这儿」。
       注意别用 0.52 以上：会和品红的本体糊成一块。 */
    ctx.fillStyle = boss.state === "active" ? "rgba(255,46,99,0.42)" : "rgba(255,46,99,0.20)";
    ctx.fillRect(bx0, by0, w, h);
    /* 上下边线 */
    ctx.fillStyle = boss.state === "active" ? "#ece6dc" : "#ff2e63";
    ctx.fillRect(bx0, by0, w, 2);
    ctx.fillRect(bx0, by0 + h - 2, w, 2);
    ctx.fillRect(bx0, by0, 2, h);
    /* 危险带纹理。sweep/charge 是横向推进的招，所以画竖条纹（像推进的齿）；
       slam 是从上砸下来的招，改画横条纹 —— 纹理方向本身就是招式方向，
       玩家不用读字也能分出「这次要跳还是要滚」。 */
    ctx.fillStyle = boss.state === "active" ? "rgba(236,230,220,0.62)" : "rgba(255,46,99,0.55)";
    if (boss.act === "slam") {
      const gap = 12;
      for (let i = 6; i < h - 4; i += gap) {
        ctx.fillRect(bx0 + 3, by0 + i, w - 6, 3);
      }
      /* 顶上一排向下的箭头，明示「从上面下来」 */
      const ax = bx0 + Math.round(w / 2) - 5;
      for (let j = 0; j < 3; j += 1) {
        const ay = by0 + 4 + j * 9;
        ctx.fillRect(ax, ay, 11, 2);
        ctx.fillRect(ax + 2, ay + 2, 7, 2);
        ctx.fillRect(ax + 4, ay + 4, 3, 2);
      }
    } else {
      const step = 12;
      const stripeH = Math.max(4, Math.min(h - 4, Math.round(h * 0.5)));
      for (let i = 6; i < w - 4; i += step) {
        ctx.fillRect(bx0 + i, by0 + Math.round((h - stripeH) / 2), 3, stripeH);
      }
    }
    /* 起势进度：底下一道从 0 走到满的亮线，走到头就出手 */
    if (boss.state === "wind") {
      ctx.fillStyle = "#ffc233";
      ctx.fillRect(bx0, by0 + h, Math.round(w * Math.min(1, k)), 2);
    }
  }

  function drawBoss(camX) {
    if (!boss.active) return;
    if (boss.state === "dead" && boss.dieT > BOSS_CFG.die) return;
    const bx = Math.round(boss.x - camX);
    const by = Math.round(boss.y);
    if (bx < -120 || bx > VIEW_W + 120) return;

    /* 收招窗口的绿环：能被打的信号，和「能不能被砍中」是同一个判断 */
    if (boss.state === "recover") {
      const cx = bx + boss.w / 2;
      const cy = by + boss.h / 2;
      const r = 30 + Math.sin(performance.now() / 120) * 3;
      ctx.strokeStyle = "#22e3e8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, 6.2832);
      ctx.stroke();
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.arc(cx, cy, r - 6, 0, 6.2832);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    /* 换阶段：一圈向外推的青光，表示「这段时间打不动」 */
    if (boss.state === "swap") {
      const k = 1 - boss.t / BOSS_CFG.swap;
      const cx = bx + boss.w / 2;
      const cy = by + boss.h / 2;
      ctx.strokeStyle = "#8ff5f7";
      ctx.globalAlpha = 1 - k;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 26 + k * 90, 0, 6.2832);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    /* 待机呼吸：不动的时候也要活着。
       幅度只有 1~2px，但在深色背景里足以让人看出「它在站着」而不是「贴图」。 */
    if (boss.state === "idle" && !calm) {
      const now = performance.now() / 1000;
      const breath = Math.sin(now * 2.2) * 1.6;
      const cx = bx + boss.w / 2;
      const cy = by + boss.h + 2;
      ctx.globalAlpha = 0.16 + Math.abs(breath) * 0.05;
      ctx.fillStyle = boss.phase >= 3 ? "#ff2e63" : "#22e3e8";
      ctx.fillRect(cx - 18, cy - 1, 36, 2);
      ctx.globalAlpha = 1;
      /* 脚下拖一道影子：boss 一旦离地（跳砸）影子跟着缩小，重心一目了然 */
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = "#080c14";
      ctx.fillRect(bx + 2, GROUND_ROW * TILE - 3, boss.w - 4, 3);
      ctx.globalAlpha = 1;
    }

    /* 本体。第一版是一整块矩形，缩到 318px 宽的画面里就是一块板，
       分不出「人」和「墙」。改成用几块拼一个人形：
       头盔（比躯干宽）+ 躯干 + 两条腿 + 持刀的手臂。
       所有块都从 dx/dy/w/h 推，所以姿态（lean/squash）一变，整个轮廓跟着变。 */
    let lean = 0;
    let squash = 1;
    if (boss.state === "wind") { lean = -boss.dir * 4; squash = 0.94; }
    else if (boss.state === "active") { lean = boss.dir * 7; squash = 0.98; }
    else if (boss.state === "recover") { lean = 0; squash = 0.9; }
    else if (boss.state === "swap") { lean = 0; squash = 1.04; }

    const w = boss.w;
    const h = Math.round(boss.h * squash);
    const dx = bx + lean;
    const dy = by + (boss.h - h);

    const flash = boss.hurt > 0 && Math.floor(boss.hurt * 40) % 2 === 0;
    const CORE = flash ? "#ece6dc" : "#3b3355";
    const PLATE = flash ? "#ece6dc" : "#574c74";
    const DARK = flash ? "#ece6dc" : "#191423";

    /* 描边光。第一版是整个剪影外刷一层亮色，但人形各块比 w 窄，
       那层亮色就露出一圈方框 —— 截图里看着像个盒子，不像人。
       改成逐块描边：每块先画比它大 2px 的亮色，再把本体压上去。 */
    const rim = boss.state === "wind" ? "rgba(34,227,232,0.85)"
              : boss.state === "active" ? "rgba(255,46,99,0.95)"
              : "rgba(34,227,232,0.75)";

    /* 描边分两趟：先把所有块整体外扩 2px 刷一遍亮色，再把各块本体盖回去。
       逐块描边会在块与块之间画出一圈圈粉线，拼成网格；
       整体描边只留外轮廓一圈，才像「发光的边」。 */
    const B = 2;
    const plates = [];
    function plate(x, y, pw, ph, fill) {
      plates.push([x, y, pw, ph, fill]);
    }

    /* 依次落笔，后画的压住先画的，靠顺序形成「甲片接缝」的层次 */
    /* 比例是这张图能不能读出来的关键：
       躯干窄、肩宽、头小 —— 三段宽度依次递减，剪影才有「人」的形状。
       第一版躯干 0.78w、头盔整宽，两块一样宽，缩到 318px 就是一根柱子。 */
    const legH = Math.round(h * 0.22);
    const legW = Math.round(w * 0.2);
    const legGap = Math.round(w * 0.06);
    plate(dx + Math.round(w * 0.24), dy + h - legH, legW, legH, DARK);
    plate(dx + Math.round(w * 0.24) + legW + legGap, dy + h - legH, legW, legH, DARK);

    /* 躯干：最窄的一段，居中 */
    const tw = Math.round(w * 0.56);
    const tx = dx + Math.round((w - tw) / 2);
    const ty = dy + Math.round(h * 0.3);
    const th = Math.round(h * 0.52);
    plate(tx, ty, tw, th, CORE);

    /* 胸甲：正中一条竖缝，靠明度差表现甲片，不是挖洞 */
    plate(tx + Math.round(tw * 0.34), ty + 3, Math.round(tw * 0.32), Math.round(th * 0.62), PLATE);

    /* 肩：最宽的一段，比躯干宽出一截，位置略高于躯干顶端 */
    const shW = Math.round(w * 0.34);
    const shY = dy + Math.round(h * 0.26);
    const shH = Math.round(h * 0.2);
    plate(dx, shY, shW, shH, PLATE);
    plate(dx + w - shW, shY, shW, shH, PLATE);

    /* 头：最小的一段，坐在肩线之上的中间，和躯干之间留一道暗缝当脖子 */
    const hw = Math.round(w * 0.52);
    const hh = Math.round(h * 0.26);
    const hx = dx + Math.round((w - hw) / 2);
    const hy = dy + Math.round(h * 0.06);
    ctx.fillStyle = DARK;
    ctx.fillRect(hx - 1, hy + hh - 1, hw + 2, Math.max(2, Math.round(h * 0.05)));
    plate(hx, hy, hw, hh, PLATE);
    /* 头顶的角：从头的两个上角往上挑，一眼看出「守关的」 */
    plate(hx + 2, hy - 5, 3, 6, PLATE);
    plate(hx + hw - 5, hy - 5, 3, 6, PLATE);

    /* 手臂：从肩下沿往外伸，出手时甩到身前 */
    const armY = dy + Math.round(h * 0.46);
    const armW = Math.round(w * 0.4);
    const armX = boss.dir > 0
      ? (boss.state === "wind" ? dx - armW + 14 : dx + w - 14)
      : (boss.state === "wind" ? dx + w - 14 - armW : dx - armW + 14);
    plate(armX, boss.state === "wind" ? armY - 8 : armY + (boss.state === "active" ? 0 : 7), armW, 5, CORE);

    /* 刀：细长一条冷青，比刀刃本身长，像「光」。
       三种招式的刀位各不同 —— 这是玩家在空中唯一能读到的第二线索
       （第一线索是地上那条危险带；抬头看刀举得多高，就知道该跳还是该滚）。 */
    ctx.fillStyle = "#8ff5f7";
    if (boss.act === "slam" && boss.state === "wind") {
      /* 举刀：刀竖着立在头顶正上方，越举越高，蓄满时刀尖顶到画面外 */
      const k = 1 - boss.t / Math.max(0.01, bossWindTime("slam"));
      const bl = 20 + k * 16;
      const bx2 = dx + Math.round(w / 2) - 1;
      ctx.fillRect(bx2, dy - bl, 3, bl);
      ctx.fillStyle = "#ece6dc";
      ctx.fillRect(bx2 - 1, dy - bl - 3, 5, 3);
    } else if (boss.act === "slam" && boss.state === "active") {
      /* 砸下：刀插进地面，刀身还在抖 */
      const bx2 = boss.dir > 0 ? dx + w - 6 : dx + 2;
      ctx.fillRect(bx2, armY, 4, GROUND_ROW * TILE - armY);
      ctx.fillStyle = "#ece6dc";
      ctx.fillRect(bx2 - 2, GROUND_ROW * TILE - 4, 8, 4);
    } else if (boss.state === "active") {
      const bx2 = boss.dir > 0 ? dx + w + armW - 10 : dx - armW + 10;
      ctx.fillRect(bx2, armY - 2, boss.dir > 0 ? 26 : -26, 3);
    } else if (boss.state === "wind") {
      /* 起势：刀举在头顶斜后方，和危险带方向一致 */
      const bx2 = boss.dir > 0 ? dx + w + 4 : dx - 30;
      ctx.fillRect(bx2, dy - 10, 26, 3);
    } else {
      const bx2 = boss.dir > 0 ? dx + w + 2 : dx - 6;
      ctx.fillRect(bx2, armY + 16, 3, 20);
    }

    /* 两趟落笔：外扩刷亮色 → 各块盖本体 */
    ctx.fillStyle = rim;
    for (let i = 0; i < plates.length; i++) {
      const p = plates[i];
      ctx.fillRect(p[0] - B, p[1] - B, p[2] + B * 2, p[3] + B * 2);
    }
    for (let i = 0; i < plates.length; i++) {
      const p = plates[i];
      ctx.fillStyle = p[4];
      ctx.fillRect(p[0], p[1], p[2], p[3]);
    }
    /* 面罩与眼描在最后，避免被胸甲之类的块盖回去 */
    const visH = Math.max(3, Math.round(hh * 0.34));
    ctx.fillStyle = DARK;
    ctx.fillRect(hx + 2, hy + hh - visH, hw - 4, visH);
    ctx.fillStyle = boss.phase >= 3 ? "#ff2e63" : "#ffc233";
    const eyeW = Math.round(hw * 0.36);
    const eyeH = Math.max(2, Math.round(hh * 0.18));
    ctx.fillRect(boss.dir > 0 ? hx + hw - 2 - eyeW : hx + 2,
                 hy + hh - visH + Math.round((visH - eyeH) / 2), eyeW, eyeH);

    /* 血条：贴在头顶，阶段刻度也在上面 */
    if (boss.state !== "dead") {
      const barW = 96;
      const barX = bx + Math.round((boss.w - barW) / 2);
      const barY = by - 16;
      ctx.fillStyle = "rgba(4,6,10,0.92)";
      ctx.fillRect(barX - 2, barY - 2, barW + 4, 11);
      ctx.fillStyle = "#080c14";
      ctx.font = "9px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = "#ff2e63";
      ctx.fillText("守关的 " + (boss.phase === 1 ? "♠" : boss.phase === 2 ? "♠♠" : "♠♠♠"), barX + barW / 2, barY - 13);
      ctx.textAlign = "left";
      ctx.fillStyle = "#2a243c";
      ctx.fillRect(barX, barY, barW, 6);
      const fill = Math.max(0, boss.hp) / boss.max;
      ctx.fillStyle = boss.phase >= 3 ? "#ff2e63" : "#ffc233";
      ctx.fillRect(barX, barY, Math.round(barW * fill), 6);
      /* 阶段刻度 */
      ctx.fillStyle = "#080c14";
      for (let i = 0; i < BOSS_CFG.phaseAt.length; i++) {
        ctx.fillRect(barX + Math.round(barW * (BOSS_CFG.phaseAt[i] / boss.max)) - 1, barY, 2, 6);
      }
    }
  }


  /* ---------------------------------------------------------
     12. HUD 与结算页
     ---------------------------------------------------------
     三块共用同一套「面板」语汇，和标题画面、选关大殿一致：
     深墨底 + 一圈细描边 + 左上角一道强调色小切角，
     文字一律等宽、字距拉开、只在大写处加粗。

     面板不画圆角：武士零那套 UI 全是硬边直角，
     圆角在这套像素画面里会显得像另一套系统的东西。
     唯一的圆是「刀光环」，它属于画面不属于 UI。 */

  /* 一块 UI 面板。accent 只用来点左上角那一道，不整框染色 ——
     整框染色会让画面里同时出现三四种高饱和边框，读不出主次。 */
  function uiPanel(x, y, w, h, accent) {
    ctx.fillStyle = "rgba(5,7,11,0.86)";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = UI.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    if (accent) {
      ctx.fillStyle = accent;
      /* 左上角切一刀：3 段递减的短横，读起来像刀口的锯齿 */
      ctx.fillRect(x, y, 10, 2);
      ctx.fillRect(x, y + 2, 6, 1);
      ctx.fillRect(x, y + 3, 3, 1);
    }
  }

  /* 一行等宽字。weight 只有 normal / bold 两档：
     像素字重多了在 2x 缩放下会糊成一片。 */
  function uiText(text, x, y, size, color, align, bold) {
    ctx.font = (bold ? "bold " : "") + size + "px " + MONO;
    ctx.fillStyle = color;
    ctx.textAlign = align || "left";
    ctx.textBaseline = "top";
    ctx.fillText(text, x, y);
  }

  /* 一条进度 / 血量槽。底槽是挖空的，填充左端带一道亮头，
     亮头就是「现在到哪儿了」，比纯色块好读。 */
  function uiBar(x, y, w, h, k, color) {
    const p = Math.max(0, Math.min(1, k));
    ctx.fillStyle = "rgba(29,42,58,0.9)";
    ctx.fillRect(x, y, w, h);
    const fw = Math.round(w * p);
    if (fw > 0) {
      ctx.fillStyle = color;
      ctx.fillRect(x, y, fw, h);
      if (fw > 1) {
        ctx.fillStyle = "rgba(236,230,220,0.75)";
        ctx.fillRect(x + fw - 1, y, 1, h);
      }
    }
  }

  function drawHud() {
    /* ---- 左上：命 + 币 ---- */
    /* 三颗心。空壳画在下层、实心画在上层，掉一颗就是少一颗，
       不做「灰掉」—— 灰心在暗底上和空壳分不出来。 */
    uiPanel(6, 6, 104, 26, UI.red);
    for (let i = 0; i < 3; i++) {
      const t = i < player.lives ? T.HEART : T.HEART_EMPTY;
      drawTile(t, 12 + i * 20, 11);
    }
    /* 币：图标在数字左边，数字右对齐到面板右沿 */
    drawTile(T.COIN, 74, 11);
    uiText(String(player.coins).padStart(2, "0"), 104, 13, 12, UI.bone, "right", true);

    /* ---- 连斩：三连起才出现 ---- */
    /* 放在命下面、独立一块窄面板：它是「正在发生的事」，
       不该和「还剩几条命」挤在同一块里。 */
    if (player.chain >= 2) {
      const hot = player.chain >= 10;
      const cw = 74;
      uiPanel(6, 38, cw, 24, hot ? UI.red : UI.cyan);
      uiText("×" + player.chain, 14, 42, 15, hot ? UI.red : UI.cyan, "left", true);
      /* 断档倒计时：槽底 + 一根随剩余时间缩短的亮条 */
      uiBar(14, 56, cw - 16, 2, player.chainT / CHAIN_WINDOW,
        hot ? UI.red : UI.cyan);
    }

    /* ---- 右上：进度 ---- */
    /* 条子在右沿对齐，左边留出关名。
       关名不写「WORLD」—— 机台顶上那行已经写了，这里重复等于浪费。 */
    const barW = 132;
    const barX = VIEW_W - barW - 10;
    const p = Math.max(0, Math.min(1, player.x / (level.flagX * TILE)));
    uiPanel(barX - 8, 6, barW + 16, 26, UI.cyan);
    uiText(levelShortName(levelIndex), barX - 2, 10, 10, UI.dim, "left", false);
    uiBar(barX - 2, 22, barW - 6, 4, p, UI.cyan);
    /* 游标：一个小三角压在条上，比 3px 竖线更认得出来 */
    const tip = barX - 2 + Math.round((barW - 6) * p);
    ctx.fillStyle = UI.bone;
    ctx.fillRect(tip - 1, 19, 3, 10);
    ctx.fillRect(tip - 3, 19, 7, 2);
  }

  /* 结算页：三种结局共用一套骨架 ——
     整屏压暗、正中一块面板、上面一行大字、下面一行提示。
     以前三块各写各的坐标，字号和留白都不一样，看着像三个页面。 */
  function drawOverlay() {
    ctx.textBaseline = "top";

    if (scene.failed) {
      ctx.fillStyle = "rgba(5,7,11,0.94)";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      uiPanel(112, 108, VIEW_W - 224, 92, UI.red);
      uiText("图集没加载出来", VIEW_W / 2, 124, 16, UI.bone, "center", true);
      uiText("下面把整关的内容用文字列出来了。", VIEW_W / 2, 150, 11, UI.dim, "center");
      uiText("刷新一次通常就好", VIEW_W / 2, 170, 11, UI.dim, "center");
      ctx.textAlign = "left";
      return;
    }

    if (player.dead) {
      ctx.fillStyle = "rgba(5,7,11,0.90)";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      /* 一条横贯的红线当分隔：GAME OVER 压在线上面 */
      const cy = 128;
      uiPanel(96, cy - 34, VIEW_W - 192, 104, UI.red);
      uiText("GAME OVER", VIEW_W / 2, cy - 24, 26, UI.red, "center", true);
      ctx.fillStyle = UI.red;
      ctx.fillRect(96, cy + 12, VIEW_W - 192, 1);
      uiText("本局击杀 " + player.kills + " · 金币 " + player.coins,
        VIEW_W / 2, cy + 22, 11, UI.dim, "center");
      /* 文案不能只写「按 R」：触屏没有 R 键 */
      uiText(coarse ? "按「跳」或点画面，从头再来" : "按 R / 回车 / 空格，从头再来",
        VIEW_W / 2, cy + 42, 12, UI.bone, "center", true);
      ctx.textAlign = "left";
    }

    if (flags.clear) {
      const a = flags.clearAt;
      ctx.fillStyle = "rgba(5,7,11," + (0.86 * a).toFixed(3) + ")";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.globalAlpha = a;
      const cy = 126;
      uiPanel(88, cy - 36, VIEW_W - 176, 108, UI.gold);
      uiText(clearTitle(), VIEW_W / 2, cy - 26, 22, UI.gold, "center", true);
      ctx.fillStyle = UI.gold;
      ctx.fillRect(88, cy + 6, VIEW_W - 176, 1);
      uiText("金币 " + player.coins + " · 击杀 " + player.kills,
        VIEW_W / 2, cy + 16, 11, UI.dim, "center");
      uiText(coarse ? "按「跳」再跑一次" : "按 R / 回车 / 空格 再跑一次",
        VIEW_W / 2, cy + 38, 12, UI.bone, "center", true);
      ctx.globalAlpha = 1;
      ctx.textAlign = "left";
    }
    /* 三段过场叠在最后：它们盖住整屏，文字盖不住它们 */
    drawEnterCut();
    drawOutroCut();
    drawFailCut();
    /* 打击闪光压在最上面：它是「这一刀砍实了」的即时反馈，
       连过场都该被它盖一下。强度由 scene.flash 逐帧衰减，不掷随机数。 */
    if (scene.flash > 0.001) {
      ctx.fillStyle = "rgba(236,230,220," + (0.30 * scene.flash).toFixed(3) + ")";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
  }

  /* ---------------------------------------------------------
     12b. 大厅与过场
     ---------------------------------------------------------
     大厅：七张关卡牌横排，高亮的那张用刀光描边。
     过场三段（进关黑幕 / 过关收刀 / 失败断线）都只读各自那个 t，
     是纯时间函数 —— 不依赖任何随机数或上一帧的状态，
     所以截图、后台推帧、暂停后单独 paint() 都能画出同一张图。 */

  function easeOut(k) { const u = 1 - k; return 1 - u * u; }

  function drawLobby(now) {
    const t = scene.t;
    ctx.fillStyle = UI.ink;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    /* 底纹：斜向的暗色刀痕，间隔固定，不用随机数 */
    ctx.strokeStyle = "rgba(34,227,232,0.06)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = -6; i < 26; i++) {
      const x = i * 30 + ((t * 14) % 30);
      ctx.moveTo(x, VIEW_H);
      ctx.lineTo(x + 96, 0);
    }
    ctx.stroke();

    /* 顶栏：和标题画面同一套写法 —— 主标题贴左，副标题压在它下面，
       右边挂一块「已打过」的计数。 */
    ctx.textBaseline = "top";
    uiText("选  关", 24, 18, 17, UI.bone, "left", true);
    ctx.fillStyle = UI.cyan;
    ctx.fillRect(24, 40, 34, 2);
    uiText("KATANA ZERO STYLE · 7 关", 24, 46, 10, UI.dim, "left");

    /* 右上角：这一把打到哪儿。数字用金色，和「打过的那关」脚下那条线同色。 */
    uiText("上一把 " + levelShortName(scene.held), VIEW_W - 24, 20, 10, UI.dim, "right");
    uiText("金币 " + player.coins, VIEW_W - 24, 34, 10, UI.gold, "right", true);

    /* 七张牌：每张 64 宽、96 高，间距 10，总宽 7*64+6*10 = 508。
       几何尺寸不动 —— 这组数是回归用例按像素核对的。 */
    const n = LEVELS.length;
    const cardW = 64, cardH = 96, gap = 10;
    const total = n * cardW + (n - 1) * gap;
    const x0 = Math.round((VIEW_W - total) / 2);
    const y0 = 84;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * (cardW + gap);
      const on = i === scene.cursor;
      /* 高亮的那张往上浮 6px，并且有一道从左划到右的刀光 */
      const lift = on ? 6 + Math.sin(t * 3.2) * 1.5 : 0;
      const y = y0 - Math.round(lift);
      /* 牌底：选中比未选中亮一层；BOSS 关整张压一层品红底，
         不用读文字也知道最后一张不一样。 */
      if (LEVELS[i].boss) ctx.fillStyle = on ? "#2a1020" : "#1c0a14";
      else ctx.fillStyle = on ? UI.plate2 : UI.plate;
      ctx.fillRect(x, y, cardW, cardH);
      ctx.strokeStyle = on ? UI.cyan : UI.line;
      ctx.lineWidth = on ? 2 : 1;
      ctx.strokeRect(x + 0.5, y + 0.5, cardW - 1, cardH - 1);

      /* 关号：主关写 1-1，短关写 1-A，BOSS 关写 1-F */
      ctx.textAlign = "center";
      ctx.font = (on ? "bold " : "") + "13px " + MONO;
      ctx.fillStyle = on ? UI.bone : UI.dim;
      ctx.textBaseline = "top";
      ctx.fillText(levelShortName(i), x + cardW / 2, y + 12);

      /* 牌面：BOSS 关画一个品红方块，其余画关卡里的怪数当「内容预览」 */
      if (LEVELS[i].boss) {
        ctx.fillStyle = UI.red;
        ctx.fillRect(x + cardW / 2 - 12, y + 38, 24, 24);
        ctx.fillStyle = UI.ink;
        ctx.fillRect(x + cardW / 2 - 5, y + 45, 4, 4);
        ctx.fillRect(x + cardW / 2 + 2, y + 45, 4, 4);
      } else {
        const lv = LEVELS[i];
        const cnt = (lv.walkers || []).length + (lv.flyers || []).length + (lv.spikers || []).length;
        ctx.fillStyle = on ? UI.cyan : UI.line;
        for (let k = 0; k < Math.min(6, cnt); k++) {
          ctx.fillRect(x + 10 + (k % 3) * 16, y + 38 + Math.floor(k / 3) * 16, 10, 10);
        }
        if (cnt === 0) ctx.fillRect(x + cardW / 2 - 5, y + 44, 10, 10);
      }

      /* 牌底一条细线：把「牌面」和「牌脚」分开，牌脚留给状态点 */
      ctx.fillStyle = "rgba(29,42,58,0.9)";
      ctx.fillRect(x + 8, y + cardH - 16, cardW - 16, 1);

      /* 打过的那一关脚下垫一条亮线 */
      if (i === scene.held) {
        ctx.fillStyle = UI.gold;
        ctx.fillRect(x, y0 + cardH + 6, cardW, 2);
      }
      ctx.textAlign = "left";
    }

    /* 选中的关卡：名字 + 操作提示。
       名字用金色、比牌面大一号，是这一屏唯一的「结论」。 */
    const cx = x0 + scene.cursor * (cardW + gap) + cardW / 2;
    ctx.textAlign = "center";
    ctx.font = "bold 17px " + MONO;
    ctx.fillStyle = UI.gold;
    ctx.textBaseline = "top";
    ctx.fillText(levelShortName(scene.cursor), cx, 200);
    ctx.font = "11px " + MONO;
    ctx.fillStyle = UI.bone;
    ctx.fillText(coarse ? "点左右两侧换关 · 点下面进入" : "← → 换关 · ↑ / 空格 / 左键 进入", VIEW_W / 2, 232);
    ctx.fillStyle = UI.dim;
    ctx.fillText(coarse ? "「选关」键回主关" : "↓ 或 右键 直接回主关", VIEW_W / 2, 252);
    ctx.textAlign = "left";

    /* 选中牌的刀光：一条从左上划到右下的亮线，随时间来回扫 */
    const sy = y0 - 6;
    const sweep = (t * 1.4) % 1;
    ctx.strokeStyle = "rgba(236,230,220,0.85)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - cardW / 2 - 6 + sweep * 30, sy - 4);
    ctx.lineTo(cx + cardW / 2 + 6 - (1 - sweep) * 30, sy + cardH + 4);
    ctx.stroke();
    ctx.strokeStyle = "rgba(34,227,232,0.5)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - cardW / 2 - 12, sy + cardH * 0.5);
    ctx.lineTo(cx + cardW / 2 + 12, sy + cardH * 0.5);
    ctx.stroke();
  }

  /* 进关：黑幕从上下两片往中间收，然后上下拉开露出关卡。
     t 从 0 到 1：前一半合上、后一半拉开。 */
  function drawEnterCut() {
    const k = scene.enter.t;
    if (k >= 1) return;
    const half = VIEW_H / 2;
    /* 合上阶段盖满（0→0.45），拉开阶段从满到 0（0.45→1） */
    const cover = k < 0.45 ? easeOut(k / 0.45) : 1 - easeOut((k - 0.45) / 0.55);
    const h = Math.round(half * cover);
    if (h <= 0) return;
    ctx.fillStyle = "#05070b";
    ctx.fillRect(0, 0, VIEW_W, h);
    ctx.fillRect(0, VIEW_H - h, VIEW_W, h);
    /* 幕沿各一道青线：合上时是「刀口」，拉开时是「刀痕」 */
    ctx.fillStyle = "#22e3e8";
    ctx.fillRect(0, h - 1, VIEW_W, 1);
    ctx.fillRect(0, VIEW_H - h, VIEW_W, 1);
    if (k < 0.45) {
      /* 合上的一瞬：正中一道横向白刃 */
      const a = 1 - k / 0.45;
      ctx.fillStyle = "rgba(236,230,220," + (0.9 * a).toFixed(3) + ")";
      ctx.fillRect(0, half - 1, VIEW_W, 2);
    }
  }

  /* 过关：一道斜向刀光从左下划到右上，随后从两侧往中间收成一条线。 */
  function drawOutroCut() {
    const k = scene.outro.t;
    if (k >= 1) return;
    const cx = VIEW_W / 2, cy = VIEW_H / 2;
    /* 刀光：前 0.35 划过去 */
    const p = Math.min(1, k / 0.35);
    ctx.strokeStyle = "rgba(236,230,220," + (0.95 * (1 - p * 0.6)).toFixed(3) + ")";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-20, VIEW_H + 20);
    ctx.lineTo(-20 + (VIEW_W + 40) * p, VIEW_H + 20 - (VIEW_H + 40) * p);
    ctx.stroke();
    ctx.strokeStyle = "rgba(34,227,232," + (0.7 * (1 - p * 0.6)).toFixed(3) + ")";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-20, VIEW_H + 26);
    ctx.lineTo(-20 + (VIEW_W + 40) * p, VIEW_H + 26 - (VIEW_H + 40) * p);
    ctx.stroke();
    /* 两侧往中间收：0.35→1 */
    if (k > 0.35) {
      const q = easeOut((k - 0.35) / 0.65);
      const w = Math.round(cx * q);
      if (w > 0) {
        ctx.fillStyle = "rgba(5,7,11,0.94)";
        ctx.fillRect(0, 0, w, VIEW_H);
        ctx.fillRect(VIEW_W - w, 0, w, VIEW_H);
        ctx.fillStyle = "#ffc233";
        ctx.fillRect(w - 1, 0, 1, VIEW_H);
        ctx.fillRect(VIEW_W - w, 0, 1, VIEW_H);
      }
    }
  }

  /* 失败：整屏先闪一下品红，再被几道横向故障带撕开。 */
  function drawFailCut() {
    const k = scene.fail.t;
    if (k >= 1) return;
    const flash = Math.max(0, 1 - k / 0.22);
    if (flash > 0) {
      ctx.fillStyle = "rgba(255,46,99," + (0.55 * flash).toFixed(3) + ")";
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    }
    /* 故障带：位置由「带号」算出来，不用随机数，重复画结果一致 */
    const bands = 7;
    for (let i = 0; i < bands; i++) {
      const y = Math.round(((i * 53 + 17) % VIEW_H));
      const h = 3 + ((i * 7) % 9);
      const off = Math.round(Math.sin(k * 14 + i * 2.1) * 22 * (1 - k));
      ctx.fillStyle = i % 2 ? "rgba(34,227,232,0.55)" : "rgba(255,46,99,0.55)";
      ctx.fillRect(off, y, VIEW_W, h);
    }
    /* 断线：一条从左到右逐段熄灭的横线 */
    const seg = 24;
    const lit = Math.round(seg * (1 - k));
    for (let i = 0; i < seg; i++) {
      if (i >= lit) break;
      ctx.fillStyle = "#ece6dc";
      ctx.fillRect(Math.round(i * VIEW_W / seg), 162, Math.ceil(VIEW_W / seg) - 2, 2);
    }
  }

  /* ---------------------------------------------------------
     13. 主循环
     --------------------------------------------------------- */
  const calm = !!(reduce && reduce.matches);
  let frameCount = 0;
  let last = 0;
  let raf = 0;

  /* 把一整帧画到可见画布上（逻辑坐标 576×324）。 */
  function renderScene(now) {
    ctx.save();
    if (camera.shake > 0) {
      const s = camera.shake * 6;
      ctx.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    }
    if (scene.lobby) {
      drawLobby(now);
    } else {
      drawWorld(now);
      /* 浮字画在 HUD 之上：方块头顶的字不该被金币数压住 */
      drawFloatText(Math.round(camera.x));
      drawHud();
      drawOverlay();
    }
    ctx.restore();
  }

  /* 色差：把整帧染成一种颜色当剪影，再用 lighter 偏移叠回去。
     亮度低的底不会被推爆，只有边缘和亮部会泛出色边 —— 正是想要的效果。 */
  function tintCopy(color) {
    if (!postCtx) return null;
    postCtx.save();
    postCtx.setTransform(1, 0, 0, 1, 0, 0);
    postCtx.globalCompositeOperation = "source-over";
    postCtx.clearRect(0, 0, post.width, post.height);
    postCtx.drawImage(canvas, 0, 0);
    postCtx.globalCompositeOperation = "source-in";
    postCtx.fillStyle = color;
    postCtx.fillRect(0, 0, post.width, post.height);
    postCtx.restore();
    return post;
  }

  /* 故障带：几帧之内把画面横着切成几条，每条整体错位一点点。
     条数、位置、位移都随机，但幅度压在 ±4px，不至于认不出画面。 */
  function rollGlitch(dt) {
    if (crt.glitchT > 0) {
      crt.glitchT -= dt;
      return;
    }
    crt.nextGlitch -= dt;
    if (crt.nextGlitch > 0) return;
    crt.nextGlitch = 2.2 + Math.random() * 4.5;
    crt.glitchT = 0.06 + Math.random() * 0.12;
    const n = 3 + Math.floor(Math.random() * 3);
    crt.bands = [];
    for (let i = 0; i < n; i++) {
      crt.bands.push({
        y: Math.random(),
        h: 0.02 + Math.random() * 0.05,
        dx: (Math.random() * 8 - 4) | 0
      });
    }
  }

  function applyPost(dt) {
    if (!crt.on || lite2) return;
    postInit();
    if (!post || !postCtx) return;
    if (post.width !== canvas.width || post.height !== canvas.height) {
      post.width = canvas.width;
      post.height = canvas.height;
      scanCache = null;
    }

    const W = canvas.width, H = canvas.height;
    const dpr = W / VIEW_W;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);

    /* 1) 色差重影：品红往左、青往右。
          tintCopy 给的是整帧的剪影，用 lighter 叠上去等于给每个像素
          都加一份同样的亮度 —— 大面积平色会被整体抬灰，黑底就不黑了。
          所以强度压到 0.055、偏移给到 2px：只在边缘留一道彩边，
          平铺块几乎不动。 */
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.055;
    const off = Math.round(dpr * 2);
    const pink = tintCopy("#ff2e63");
    if (pink) ctx.drawImage(pink, -off, 0);
    const cyan = tintCopy("#22e3e8");
    if (cyan) ctx.drawImage(cyan, off, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";

    /* 2) 故障带：从干净帧上抠一条贴回去，只改横坐标 */
    rollGlitch(dt);
    if (crt.glitchT > 0 && postCtx) {
      postCtx.save();
      postCtx.setTransform(1, 0, 0, 1, 0, 0);
      postCtx.globalCompositeOperation = "source-over";
      postCtx.clearRect(0, 0, W, H);
      postCtx.drawImage(canvas, 0, 0);
      postCtx.restore();
      crt.bands.forEach(function (b) {
        const y = Math.round(b.y * H);
        const h = Math.max(2, Math.round(b.h * H));
        ctx.drawImage(post, 0, y, W, h, b.dx, y, W, h);
      });
    }

    /* 3) 扫描线压在最上面，每 3 个设备像素一条 */
    const pat = scanPattern();
    if (pat) {
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  /* 画面效果开关：默认开；lite2 下没有效果可关，按钮也不摆出来 */
  const crtBtn = document.querySelector("[data-arcade-crt]");
  if (crtBtn) {
    crtBtn.hidden = !!lite2;
    crtBtn.setAttribute("aria-pressed", crt.on ? "true" : "false");
    crtBtn.textContent = crt.on ? "画面 开" : "画面 关";
    crtBtn.addEventListener("click", function () {
      crt.on = !crt.on;
      crtBtn.setAttribute("aria-pressed", crt.on ? "true" : "false");
      crtBtn.textContent = crt.on ? "画面 开" : "画面 关";
      if (!crt.on) {
        /* 关掉时把上一帧的残留擦干净，不然扫描线会留在屏幕上 */
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.restore();
        renderScene(last || 0);
      }
    });
  }

  function frame(now) {
    raf = window.requestAnimationFrame(frame);
    try {
      if (!last) last = now;
      let dt = (now - last) / 1000;
      last = now;
      if (dt > 0.05) dt = 0.05;
      if (dt <= 0) return;

      if (!document.hidden && !scene.paused) {
        step(dt);
        stepParticles(dt);
      }

      /* 计数放在最后：走到这儿说明这一帧真的跑完了。
         以前放在 step 之前，step 一炸就永远是 frames=0，还看不到原因。 */
      frameCount += 1;
      renderScene(now);
      applyPost(dt);
    } catch (err) {
      frameErrNote("frame", err);
    }
  }

  function frameErrNote(where, err) {
    if (window.__frameErr) return;
    var text = err && err.stack ? err.stack : String(err);
    window.__frameErr = where + ": " + text.slice(0, 400);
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
    /* 画框（舞台）的内径，抠掉边框和 padding */
    const play = stage.querySelector("[data-arcade-play]");
    const box = stage.querySelector("[data-arcade-stage]");
    const rect = box
      ? { width: box.clientWidth || 0, height: box.clientHeight || 0 }
      : canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);

    /* 按 16:9 在框里「contain」出最大可用尺寸。
       以前靠 CSS 的 height:100% + aspect-ratio 反推宽度，框比 16:9 高
       （竖屏就是这样）时高度吃满、宽度被 max-width 截断，画面就被纵向
       拉长。改成在这里算，两种朝向都对得上。 */
    const availW = Math.max(1, Math.floor(rect.width));
    const availH = Math.max(1, Math.floor(rect.height));
    let w = availW;
    let h = Math.round((w * VIEW_H) / VIEW_W);
    if (h > availH) {
      h = availH;
      w = Math.round((h * VIEW_W) / VIEW_H);
    }

    canvas.style.width = w + "px";
    canvas.style.height = h + "px";

    /* 16:9 的画面在比它更宽的舞台里居中，左右必然各空一条。
       把这条空带的宽度写成 CSS 变量，操作台（摇杆落指区与三个键）
       就正好贴在这条空带里，一点不压画面。 */
    const sidePad = Math.max(0, Math.floor((availW - w) / 2));
    if (play) play.style.setProperty("--side", sidePad + "px");
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(canvas.width / VIEW_W, 0, 0, canvas.width / VIEW_W, 0, 0);
    ctx.imageSmoothingEnabled = false;
    if (post) {
      post.width = canvas.width;
      post.height = canvas.height;
      if (postCtx) postCtx.imageSmoothingEnabled = false;
    }
    scanCache = null;
    if (world.ground) bakeGround();
  }

  function restart() {
    player.lives = 3;
    player.coins = 0;
    player.kills = 0;
    player.dead = false;
    player.rollT = 0;
    player.rollCd = 0;
    player.rollReady = true;
    player.slashT = 0;
    player.slashCd = 0;
    player.slashHit = 0;
    player.slashAng = 0;
    player.drawT = 0;
    player.rollAir = false;
    player.chain = 0;
    player.chainT = 0;
    player.plowT = 0;
    player.slamT = 0;
    player.slamHit = 0;
    player.slamLock = 0;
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
    resetBoss();
    resetPlayer(false);
    syncExitBar();
    scene.fail.t = 0;
    say("重新开始");
  }

  if (exitBack) {
    exitBack.addEventListener("click", function () {
      if (goBackToMain()) {
        if (canvas && canvas.focus) canvas.focus();
      }
    });
  }
  if (exitGo) {
    exitGo.addEventListener("click", function () {
      /* 走之前把 BGM 收掉，别让新页面还响着 */
      if (sound.bgm && sound.bgm.pause) sound.bgm.pause();
    });
  }

  window.addEventListener("keydown", function (event) {
    if (event.code === "KeyR" && (player.dead || flags.clear)) {
      event.preventDefault();
      restart();
    }
    if (event.code === "Enter") {
      /* 死了 / 通关了，回车是「重来」，先吃掉，别让它再落到标题分支上 */
      if (tryRestart()) { event.preventDefault(); return; }
    }
  });

  window.addEventListener("resize", fit);

  function boot() {
    buildWorld();
    syncLevelLabel();
    loadBackground();
    loadActorArt();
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
      /* 进来直接站在选关大厅，可以立刻操作 —— 中间不再有标题屏那一层。
         测试走的是 w.eval，eval 里 boot 完之后仍然停在关卡里，
         既有 20 套用例的前提一个字都不用改。 */
      if (REAL_LOAD) enterLobby();
      raf = window.requestAnimationFrame(frame);
    }).catch(function (err) {
      /* boot 里的异常原本会被 Promise 静默吞掉：页面停在 LOADING、画布全黑、
         控制台一句都不报。这里显式接住并写进状态，排错时一眼能看到。 */
      scene.failed = true;
      stage.classList.add("arcade--failed");
      frameErrNote("boot", err);
      if (statusEl) statusEl.textContent = "启动失败：" + (err && err.message ? err.message : String(err));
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
    /* 调试口：手动画一帧。
       页面被切到后台时浏览器会暂停 requestAnimationFrame，
       frames 永远是 0、画布全黑，截图和排错都没法做。
       这个口子不依赖 rAF，直接从外部推一帧画出来。 */
    paint: function (now) {
      renderScene(typeof now === "number" ? now : performance.now());
      applyPost(1 / 60);
      frameCount += 1;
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
      camera.x = Math.max(0, Math.min(level.cols * TILE - VIEW_W, player.x - VIEW_W * 0.42));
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
      if (wantUp !== stickAxis.up) { stickAxis.up = wantUp; setKey("up", wantUp); }
      if (wantDown !== stickAxis.down) { stickAxis.down = wantDown; setKey("down", wantDown); }
      stickAxis.y = clamp(y);
    },
    /* 调试口的 loadLevel = 「现在就在这一关里」，所以要先退出大殿。
       内部真正的 loadLevel 不动 —— 进关时大殿状态由 leaveLobby 管。 */
    loadLevel: function (i) { scene.lobby = false; return loadLevel(i); },
    /* 测试用：直接进某一关，跳过大殿；传 undefined / null 只退出大殿 */
    startLevel: function (i) {
      if (i === undefined || i === null) { scene.lobby = false; return true; }
      return leaveLobby(i);
    },
    /* 测试用：回到选关大殿 */
    enterLobby: enterLobby,
    /* 测试用：回到标题画面。真页面 boot 完自己就在这一屏，
       但测试走 eval，得显式叫一声 —— 和 enterLobby 同一个路数。 */
    /* 测试用：标题画面里切到 / 退出操作说明页 */
    isLobby: function () { return !!scene.lobby; },
    /* 测试用：只画三段过场（不含世界和 HUD）。
       世界里有按 performance.now() 走的呼吸/雨/金币翻面，两次绘制必然不同，
       所以要验「过场是纯时间函数」得把过场单独拎出来画。 */
    paintCuts: function () {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      drawEnterCut();
      drawOutroCut();
      drawFailCut();
      ctx.restore();
    },
    /* 给测试查格子用：这一格是不是实心的 */
    isSolidAt: function (col, row) { return isSolid(col, row); },
    /* 调试口：伤害管线（§2.4）的纯函数。
       移植过来的公式要能被单测逐项复算，所以单独开一个口，
       和 state 一样只读、不改游戏内任何东西。 */
    dmg: {
      consts: DMG,
      compute: function (atk, def) { return computeDamage(atk, def); },
      /* 打到一个假目标上，返回这次的结算与打完之后的目标 */
      apply: function (atk, def) { return applyDamage(atk, def); },
      softCap: function (d, maxLife, band) { return softCapDamage(d, maxLife, band); },
      stepRally: function (def, dt) { stepRally(def, dt); return def; },
      stepBreach: function (def, dt) { stepBreach(def, dt); return def; },
      /* 造一份受击者：本作敌人默认不挂池子，这里显式传才有 */
      target: function (hp, maxLife, extra) { return defenderStats(hp, maxLife, extra); },
      attack: function (opt) {
        const o = opt || {};
        return {
          power: o.power === undefined ? 1 : o.power,
          gearLevel: o.gearLevel || 0,
          weaponLevel: o.weaponLevel || 0,
          crit: !!o.crit
        };
      }
    },
    /* 调试口：扣一条命。结算页的回归要真的把人打死才验得到，
       以前只能「有 kill 就验、没有就跳过」，等于没验。 */
    hurt: function (cause) { hurtPlayer(cause || "hit"); },
    backToMain: goBackToMain,
    restart: restart,
    rotate: function () { landscape.toggle(); },
    get state() {
      syncAim();
      return {
        ready: scene.ready,
        failed: scene.failed,
        paused: scene.paused,
        mode: scene.mode,
        lives: player.lives,
        dead: player.dead,
        coins: player.coins,
        x: player.x,
        y: player.y,
        onGround: player.onGround,
        axis: stickAxis.x,
        axisY: stickAxis.y,
        stickUp: stickAxis.up,
        stickDown: stickAxis.down,
        dir: player.dir,
        rolling: player.rollT > 0,
        rollAir: player.rollAir,
        rollVy: player.vy,
        rollReady: player.rollReady,
        rollCd: player.rollCd,
        /* 旧名保留：老测试与外部脚本按 dashing / dashReady / dashCd 读，
           这里一并给出同一个值，省得所有调用点都得改一遍。 */
        dashing: player.rollT > 0,
        dashReady: player.rollReady,
        dashCd: player.rollCd,
        slamming: player.slamT > 0 || player.slamLock > 0,
        shockCount: world.shocks ? world.shocks.length : 0,
        slamLock: player.slamLock,
        plowing: player.plowT > 0,
        slashing: player.slashT > 0,
        slashT: player.slashT,
        drawT: player.drawT,
        slashAng: player.slashAng,
        drawing: player.drawT > 0,
        aimX: aim.x,
        aimY: aim.y,
        hasStart: !!startBtn,
        hasSel: !!selBtn,
        keyBinds: JSON.parse(JSON.stringify(keyBinds)),
        keymap: JSON.parse(JSON.stringify(KEYMAP)),
        mouseAim: mouse.on,
        mouseX: mouse.x,
        mouseY: mouse.y,
        slashCd: player.slashCd,
        kills: player.kills,
        chain: player.chain,
        chainT: player.chainT,
        chainCd: chainCooldown(),
        invuln: player.invuln,
        enemiesAlive: world.enemies.filter(function (e) { return e.alive; }).length,
        /* 给测试定位用：每只怪的位置与种类 */
        enemyList: world.enemies.map(function (e) {
          return {
            kind: e.kind, x: e.x, y: e.y, w: e.w, h: e.h, alive: e.alive, vx: e.vx,
            /* 伤害管线落地后敌人有了血量，排错口要能看见 */
            hp: e.hp, maxLife: e.maxLife
          };
        }),
        blocks: world.blocks.length,
        contents: world.blocks.filter(function (b) { return b.kind === "?"; }).length,
        coinsInLevel: world.coins.length,
        enemies: world.enemies.length,
        pipes: world.pipes.map(function (p) { return { col: p.col, level: p.level, solid: isSolid(p.col, p.top) }; }),
        floatText: floatText.life > 0
          ? { text: floatText.text, life: floatText.life, shown: floatText.shown, len: floatText.len }
          : null,
        landscape: landscape.on,
        rotateSupported: landscape.supported,
        /* 关卡：index 0 是主关，1~3 是三根水管各通的短关 */
        levelIndex: levelIndex,
        levelName: level.name || "WORLD 1-1",
        /* 大殿：是否在选关、当前光标、上一把打到哪儿 */
        lobby: !!scene.lobby,
        lobbyCursor: scene.cursor,
        lobbyHeld: scene.held,
        /* 标题画面：在不在标题、光标停在哪一项、说明页开没开 */
        /* 打击闪光强度（0~1），测试用来核对「砍实了有反馈」 */
        flash: scene.flash,
        /* 三段过场的进度（0→1），测试用 */
        enterT: scene.enter.t,
        outroT: scene.outro.t,
        failT: scene.fail.t,
        /* 旗杆所在列：过关过场要靠它触发 */
        flagX: level.flagX,
        /* HUD 画的那一格图集下标：给测试核对「心真的画得出来」 */
        heartTile: T.HEART,
        heartEmptyTile: T.HEART_EMPTY,
        /* 后期效果：默认开，lite2 下恒为关 */
        crt: crt.on,
        frames: frameCount,
        crtAvailable: !lite2,
        /* 通关横幅上写的字：主关「主关通关」，短关「1-A 通关」 */
        clearTitle: clearTitle(),
        levelCols: level.cols,
        levelCount: LEVELS.length,
        checkpoint: flags.checkpoint,
        clear: flags.clear,
        /* BOSS：测试与排错要能读到它现在在干什么、还剩多少血 */
        boss: boss.active ? {
          hp: boss.hp,
          max: boss.max,
          phase: boss.phase,
          state: boss.state,
          x: boss.x,
          y: boss.y,
          w: boss.w,
          h: boss.h,
          dir: boss.dir,
          t: boss.t,
          act: boss.act,
          /* 危险区：和画出来、判定用的都是同一个框 */
          box: boss.box,
          /* 「现在能不能砍到它」—— 和绿环同一个判断 */
          hittable: boss.state !== "dead" && boss.state !== "swap"
        } : null,
        isBossLevel: !!level.boss,
        exit: level.exit ? { href: level.exit.href, label: level.exit.label } : null,
        exitBarShown: !!(exitBar && !exitBar.hidden)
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
