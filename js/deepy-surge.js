/* =========================================================
   HNYZ · Deepy 深海突围
   纯前端俯视角割草肉鸽。单个 IIFE，无全局变量泄漏。
   对象池、固定步长模拟、canvas 2D、localStorage 存档。
   ========================================================= */
(function () {
  "use strict";

  /* ---------------- 基础常量与配置 ---------------- */
  var SAVE_KEY = "hnyz:surge:v1";
  var BROKEN_KEY = SAVE_KEY + ":broken";
  var STEP = 1 / 60;
  var ARENA = 1800;
  var PLAYER_LIMIT = 1760;
  var ENEMY_CAP = 140;
  var BOSS_TIMES = [180, 360, 600, 780];

  var WEAPON_ORDER = ["inkSpike", "eelCoil", "bubbleMine", "sonarCalf", "codeBoom", "auroraLance", "shardFan"];
  var WEAPONS = {
    inkSpike: {
      name: "墨刺", glyph: "✦", price: 0,
      desc: "自动朝最近的敌人射击，初始单发，伤害 8，冷却 0.85 秒。",
      evolvedName: "墨潮喷涌", evolvedGlyph: "✹",
      evolvedDesc: "五连扇形墨弹，单发 14，穿透 2，冷却 0.65 秒。",
      evoNeed: "冷却芯片 5 级",
      evolve: "cool"
    },
    eelCoil: {
      name: "电鳗环", glyph: "⌁", price: 80,
      desc: "身边 70 范围每 0.5 秒电击，伤害 4。",
      evolvedName: "潮汐力场", evolvedGlyph: "◎",
      evolvedDesc: "半径扩大到约 98，每跳 9 伤害并把敌人轻轻拉近。",
      evoNeed: "扩张模块 5 级",
      evolve: "area"
    },
    bubbleMine: {
      name: "气泡雷", glyph: "◌", price: 160,
      desc: "每 2.4 秒在脚下投放水雷，0.55 秒后爆炸，范围 50，伤害 14。",
      evolvedName: "深渊水雷阵", evolvedGlyph: "◉",
      evolvedDesc: "爆炸后留下 2 秒高伤害水域，持续灼烧范围内敌人。",
      evoNeed: "功率放大 5 级",
      evolve: "power"
    },
    sonarCalf: {
      name: "声呐小鲸", glyph: "〜", price: 240,
      desc: "每 1.8 秒放出追踪小鲸，伤害 10。",
      evolvedName: "鲸群共鸣", evolvedGlyph: "≈",
      evolvedDesc: "一次三只小鲸，单只伤害 14，并额外弹射一次。",
      evoNeed: "磁力线圈 5 级",
      evolve: "magnet"
    },
    codeBoom: {
      name: "代码回旋镖", glyph: "⟲", price: 360,
      desc: "每 1.4 秒掷出回旋镖，去程可命中一次，单次伤害 7。",
      evolvedName: "无限递归", evolvedGlyph: "⟳",
      evolvedDesc: "一次三枚回旋镖，单枚伤害 12。",
      evoNeed: "推进器 5 级",
      evolve: "thrust"
    },
    auroraLance: {
      name: "极光长矛", glyph: "➶", price: 520,
      desc: "每 1.6 秒射出笔直长矛，伤害 16，可贯穿 4 个敌人，射速快但射界窄。",
      evolvedName: "极光裁决", evolvedGlyph: "➹",
      evolvedDesc: "每 1.2 秒并排两束长矛，单束伤害 24，穿透 7。",
      evoNeed: "暴击核心 5 级",
      evolve: "crit"
    },
    shardFan: {
      name: "碎晶散射", glyph: "✺", price: 700,
      desc: "每 1.1 秒向四周迸射 6 枚碎晶，单枚伤害 9，射程较短，贴脸极强。",
      evolvedName: "晶爆风暴", evolvedGlyph: "❋",
      evolvedDesc: "每 0.85 秒迸射 10 枚碎晶，单枚伤害 14，射程略增。",
      evoNeed: "装甲板 5 级",
      evolve: "armor"
    }
  };

  var PASSIVES = [
    { id: "cool", name: "冷却芯片", glyph: "❄", desc: "武器冷却 -8% / 级" },
    { id: "power", name: "功率放大", glyph: "⚡", desc: "伤害 +10% / 级" },
    { id: "area", name: "扩张模块", glyph: "◈", desc: "范围与爆炸半径 +10% / 级" },
    { id: "thrust", name: "推进器", glyph: "➤", desc: "移速 +6%，弹速 +8% / 级" },
    { id: "magnet", name: "磁力线圈", glyph: "◉", desc: "拾取半径 +25% / 级" },
    { id: "armor", name: "装甲板", glyph: "▣", desc: "最大生命 +15，并立即回复 15 / 级" },
    { id: "crit", name: "暴击核心", glyph: "✸", desc: "暴击率 +6%，暴击 ×1.7 / 级" },
    { id: "regen", name: "再生珊瑚", glyph: "♻", desc: "每 2 秒回复 1 点生命 / 级" },
    { id: "shield", name: "气泡护盾", glyph: "⬡", desc: "获得 10 点护盾 / 级，脱战 4.5 秒后自动充满" }
  ];

  var CHARS = [
    { id: "deepy", name: "Deepy", price: 0, weapon: "inkSpike", hp: 100, speed: 180, pickup: 60, iframe: 0.45, crit: 0, desc: "社团看板鲸。均衡，没有明显短板。" },
    { id: "xiaochao", name: "小鲸阿潮", price: 160, weapon: "sonarCalf", hp: 90, speed: 195, pickup: 72, iframe: 0.45, crit: 0, desc: "HP 90，移速 195，拾取 +20%。" },
    { id: "mech", name: "机械 Deepy", price: 420, weapon: "eelCoil", hp: 115, speed: 170, pickup: 60, iframe: 0.45, crit: 0, desc: "HP 115，移速 170，武器冷却 -10%。" },
    { id: "ghost", name: "幽灵 Deepy", price: 800, weapon: "codeBoom", hp: 85, speed: 190, pickup: 60, iframe: 0.65, crit: 0.15, desc: "HP 85，移速 190，暴击 +15%，无敌时间 +0.2s。" },
    { id: "aurora", name: "极光骑士", price: 1200, weapon: "auroraLance", hp: 95, speed: 178, pickup: 68, iframe: 0.50, crit: 0.08, desc: "HP 95，移速 178，初始武器极光长矛，暴击 +8%。" },
    { id: "shard", name: "碎晶鲸", price: 1800, weapon: "shardFan", hp: 82, speed: 200, pickup: 84, iframe: 0.55, crit: 0.04, desc: "HP 82，移速 200，拾取 +40%，初始武器碎晶散射。" }
  ];
  var CHAR_BY_ID = {};
  CHARS.forEach(function (c) { CHAR_BY_ID[c.id] = c; });

  var DIFFS = [
    { name: "潮汐 I", price: 0, hp: 1, dmg: 1, xp: 1, crystal: 1, desc: "标准深海。" },
    { name: "深渊 II", price: 120, hp: 1.35, dmg: 1.2, xp: 1.15, crystal: 1.25, desc: "敌人更硬，结晶 ×1.25。" },
    { name: "裂缝 III", price: 400, hp: 1.8, dmg: 1.45, xp: 1.3, crystal: 1.5, desc: "高压水流，结晶 ×1.5。" },
    { name: "寂海 IV", price: 1000, hp: 2.4, dmg: 1.75, xp: 1.5, crystal: 1.9, desc: "给通关三次的人准备的。结晶 ×1.9。" },
    { name: "归墟 V", price: 2000, hp: 3.2, dmg: 2.05, xp: 1.75, crystal: 2.5, desc: "给通关归墟的人准备的。敌人极硬，结晶 ×2.5。" }
  ];

  var UPGRADES = [
    { id: "hull", name: "船体加固", glyph: "▣", desc: "最大生命 +6% / 级", costs: [40, 90, 180, 320, 520] },
    { id: "engine", name: "引擎调校", glyph: "➤", desc: "移速 +3% / 级", costs: [50, 110, 220, 380, 600] },
    { id: "magnet", name: "磁力回收", glyph: "◉", desc: "拾取半径 +10% / 级", costs: [40, 90, 180, 320, 520] }
  ];

  var ENEMY_DEFS = {
    bug: { name: "BUG", hp: 12, speed: 62, dmg: 8, xp: 1, r: 10 },
    popup: { name: "弹窗广告", hp: 26, speed: 52, dmg: 8, xp: 2, r: 13 },
    notFound: { name: "404", hp: 14, speed: 110, dmg: 10, xp: 2, r: 11 },
    disconnect: { name: "断线怪", hp: 80, speed: 40, dmg: 14, xp: 5, r: 18 },
    worm: { name: "蠕虫脚本", hp: 34, speed: 88, dmg: 12, xp: 3, r: 12 }
  };

  var BOSSES = [
    { name: "内存泄漏兽", hp: 900, r: 34, dmg: 10, speed: 48, glyph: "0x" },
    { name: "404 领主", hp: 2400, r: 40, dmg: 12, speed: 35, glyph: "404" },
    { name: "断线之王", hp: 6500, r: 46, dmg: 14, speed: 30, glyph: "∞" },
    { name: "深渊母核", hp: 11000, r: 52, dmg: 16, speed: 34, glyph: "◈" }
  ];


  /* ---------------- 深海遗物 ---------------- */
  var RELICS = [
    { id: "heart", name: "珊瑚之心", glyph: "♥", cap: 5, desc: "最大生命 +20，并回复 20" },
    { id: "eye", name: "深渊之眼", glyph: "◉", cap: 3, desc: "暴击率 +8%" },
    { id: "turbine", name: "涡轮", glyph: "❂", cap: 3, desc: "武器冷却 -7%" },
    { id: "core", name: "磁暴核心", glyph: "◎", cap: 3, desc: "拾取半径 +35%" },
    { id: "scale", name: "贪婪之鳞", glyph: "◆", cap: 3, desc: "本局结晶 +20%" },
    { id: "bell", name: "潮汐钟", glyph: "⍾", cap: 3, desc: "冲刺冷却 -20%" },
    { id: "echo", name: "回声", glyph: "≋", cap: 3, desc: "每 25 秒一次全场声呐震爆" },
    { id: "fang", name: "逆流之牙", glyph: "▲", cap: 3, desc: "伤害 +10%，最大生命 -10" },
    { id: "fin", name: "疾流之鳍", glyph: "➤", cap: 3, desc: "移速 +7%" }
  ];

  /* ---------------- 深度阶段：随时间变暗变色，对齐 Boss 节点 ---------------- */
  var DEPTHS = [
    { t: 0, c1: [125, 211, 252], c2: [56, 189, 248] },
    { t: 180, c1: [129, 140, 248], c2: [99, 102, 241] },
    { t: 360, c1: [45, 212, 191], c2: [20, 184, 166] },
    { t: 600, c1: [244, 114, 182], c2: [251, 113, 133] }
  ];
  var DP = { p1: "rgba(125,211,252,", p2: "rgba(56,189,248,", rgb1: "125,211,252", rgb2: "56,189,248" };
  function setDepthPalette() {
    var t = (G && G.time) || 0;
    var i = 0;
    while (i < DEPTHS.length - 1 && t >= DEPTHS[i + 1].t) i++;
    var a = DEPTHS[i];
    var b = DEPTHS[Math.min(i + 1, DEPTHS.length - 1)];
    var k = i < DEPTHS.length - 1 ? clamp((t - a.t) / 8, 0, 1) : 0;
    var c1 = [Math.round(a.c1[0] + (b.c1[0] - a.c1[0]) * k), Math.round(a.c1[1] + (b.c1[1] - a.c1[1]) * k), Math.round(a.c1[2] + (b.c1[2] - a.c1[2]) * k)];
    var c2 = [Math.round(a.c2[0] + (b.c2[0] - a.c2[0]) * k), Math.round(a.c2[1] + (b.c2[1] - a.c2[1]) * k), Math.round(a.c2[2] + (b.c2[2] - a.c2[2]) * k)];
    DP.rgb1 = c1.join(",");
    DP.rgb2 = c2.join(",");
    DP.p1 = "rgba(" + DP.rgb1 + ",";
    DP.p2 = "rgba(" + DP.rgb2 + ",";
  }

  /* ---------------- 敌人像素精灵：启动时预渲染成小画布，绘制时一次 drawImage ---------------- */
  var ENEMY_PIX = {
    bug: {
      pal: { a: "#fb7185", b: "#450a0a", c: "#fecdd3", d: "#9f1239" },
      frames: [
        ["................", "................", "..d..........d..", "...d.aaaaaa.d...", "....aaaaaaaa....", "...aaabaaabaa...", "...aaacaaacaa...", "...aaaaaaaaaa...", "....aaaaaaaa....", ".dd.aaaaaaaa.dd.", "d...aaaaaaaa...d", "....aaaaaaaa....", "...d.aaaaaa.d...", "..d..........d..", "................", "................"],
        ["................", "................", "....d......d....", "...d.aaaaaa.d...", "....aaaaaaaa....", "...aaabaaabaa...", "...aaacaaacaa...", "...aaaaaaaaaa...", "....aaaaaaaa....", "..ddaaaaaaaadd..", ".d..aaaaaaaa..d.", "....aaaaaaaa....", "....d.aaaa.d....", "...d........d...", "................", "................"]
      ]
    },
    popup: {
      pal: { a: "#f59e0b", b: "#7c2d12", c: "#fef3c7", d: "#b45309" },
      frames: [
        ["................", "................", ".aaaaaaaaaaaaaa.", ".aaaaaaaaaaaaaa.", ".abbbbbbbbbbbba.", ".aaaaaaaaaaaaaa.", ".aaaccaaaaccaaa.", ".aaaccaaaaccaaa.", ".aaaaaaaaaaaaaa.", ".aaacccccccaaa.", ".aaaaaaaaaaaaaa.", ".aaacccccccaaa.", ".aaaaaaaaaaaaaa.", ".aaaaaaaaaaaaaa.", "................", "................"],
        ["................", "................", ".aaaaaaaaaaaaaa.", ".aaaaaaaaaaaaba.", ".abbbbbbbbbbbba.", ".aaaaaaaaaaaaaa.", ".aaaccaaaaccaaa.", ".aaaccaaaaccaaa.", ".aaaaaaaaaaaaaa.", ".aaacccccccaaa.", ".aaaaaaaaaaaaaa.", ".aaacccccccaaa.", ".aaaaaaaaaaaaaa.", ".aaaaaaaaaaaaaa.", "................", "................"]
      ]
    },
    notFound: {
      pal: { a: "#c084fc", b: "#2e1065", c: "#ede9fe", d: "#7e22ce" },
      frames: [
        ["................", ".......aa.......", "......aaaa......", ".....aaaaaa.....", "....aaaaaaaa....", "...aaabaaabaa...", "..aaacaaaacaaa..", ".aaaaaaaaaaaaaa.", ".aaaaaaaaaaaaaa.", "..aaaaaaaaaaaa..", "...aaaccccaaa...", "....aaaaaaaa....", ".....aaaaaa.....", "......aaaa......", ".......aa.......", "................"],
        ["................", ".......aa.......", "......aaaa......", ".....aaaaaa.....", "....aaaaaaaa....", "...aaaaaaaaaa...", "..aaaaaaaaaaaa..", ".aaabbaaaabbaaa.", ".aaaaaaaaaaaaaa.", "..aaaaaaaaaaaa..", "...aaaccccaaa...", "....aaaaaaaa....", ".....aaaaaa.....", "......aaaa......", ".......aa.......", "................"]
      ]
    },
    disconnect: {
      pal: { a: "#f97316", b: "#431407", c: "#fed7aa", d: "#9a3412" },
      frames: [
        ["................", ".....aaaaaa.....", "....aaaaaaaa....", "...aaaaaaaaaa...", "...aabaaaabaa...", "...aabaaaabaa...", "...aaaaaaaaaa...", "....aaaacaaa....", "....aaaacaaa....", "...aaaaaaaaaa...", "..aa.aaaaaa.aa..", ".a...aaaaaa...a.", ".....aaaaaa.....", "....aa....aa....", "....a......a....", "................"],
        ["................", ".....aaaaaa.....", "....aaaaaaaa....", "...aaaaaaaaaa...", "...aabaaaabaa...", "...aabaaaabaa...", "...aaaaaaaaaa...", "....aaaacaaa....", "....aaaacaaa....", "...aaaaaaaaaa...", "..aa.aaaaaa.aa..", ".a...aaaaaa...a.", ".....aaaaaa.....", ".....aa..aa.....", "......a..a......", "................"]
      ]
    },
    worm: {
      pal: { a: "#2dd4bf", b: "#042f2e", c: "#99f6e4", d: "#0f766e" },
      frames: [
        ["................", "................", "................", "................", "....aaaaaa......", "..aaaaaaaaaa....", ".aaaabaaaaaaa...", ".aaaabaaaaaaac..", ".aaaaaaaaaaaac..", "..aaaaaaaaaa....", "....aaaaaa......", "................", "................", "................", "................", "................"],
        ["................", "................", "................", "..........aa....", "....aaaaaa.aa...", "..aaaaaaaaaa....", ".aaaabaaaaaaa...", ".aaaabaaaaaaac..", ".aaaaaaaaaaaac..", "..aaaaaaaaaa....", "....aaaaaa......", "................", "................", "................", "................", "................"]
      ]
    }
  };
  var ELITE_PAL = { a: "#fbbf24", b: "#7c2d12", c: "#fef3c7", d: "#b45309" };
  var ENEMY_SPR = {};
  function buildEnemySprites() {
    if (typeof document === "undefined" || !document.createElement) return;
    var PX = 2;
    Object.keys(ENEMY_PIX).forEach(function (type) {
      var def = ENEMY_PIX[type];
      var make = function (pal) {
        return def.frames.map(function (rows) {
          var c = document.createElement("canvas");
          c.width = 16 * PX;
          c.height = 16 * PX;
          var g = c.getContext("2d");
          if (!g) return null;
          for (var y = 0; y < 16; y++) {
            var row = rows[y];
            for (var x = 0; x < 16; x++) {
              var ch = row.charAt(x);
              if (ch === ".") continue;
              g.fillStyle = pal[ch] || "#fff";
              g.fillRect(x * PX, y * PX, PX, PX);
            }
          }
          return c;
        });
      };
      var white = { a: "#ffffff", b: "#ffffff", c: "#ffffff", d: "#ffffff" };
      ENEMY_SPR[type] = { frames: make(def.pal), elite: make(ELITE_PAL), flash: make(white) };
    });
  }

  /* ---------------- 工具函数 ---------------- */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function clampInt(v, a, b) { return Math.floor(clamp(Number(v) || 0, a, b)); }
  function formatTime(sec) {
    var s = Math.max(0, Math.floor(sec || 0));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return (m < 10 ? "0" : "") + m + ":" + (r < 10 ? "0" : "") + r;
  }
  function todayKey() {
    var d = new Date();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + "-" + (m < 10 ? "0" : "") + m + "-" + (day < 10 ? "0" : "") + day;
  }
  function needXp(level) {
    var n = level - 1;
    return Math.max(1, Math.floor(10 + 7 * n + 0.35 * n * n));
  }
  function fnv1a(str) {
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return ("00000000" + h.toString(16)).slice(-8);
  }
  function hashSeed(str) {
    return parseInt(fnv1a(str), 16) >>> 0;
  }
  function sfc32(seed) {
    var a = (seed >>> 0) || 0x9e3779b9;
    var b = (seed ^ 0x243f6a88) >>> 0;
    var c = (seed ^ 0x85a308d3) >>> 0;
    var d = (seed ^ 0x13198a2e) >>> 0;
    return function () {
      a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
      var t = (a + b + d) >>> 0;
      d = (d + 1) >>> 0;
      a = b ^ (b >>> 9);
      b = (c + (c << 3)) >>> 0;
      c = ((c << 21) | (c >>> 11)) >>> 0;
      c = (c + t) >>> 0;
      return (t >>> 0) / 4294967296;
    };
  }
  function b64urlEncode(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }
  function b64urlDecode(str) {
    var pad = str.length % 4 ? "====".slice(0, 4 - (str.length % 4)) : "";
    var b = atob(str.replace(/-/g, "+").replace(/_/g, "/") + pad);
    var bytes = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) bytes[i] = b.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }
  function sound(name, opts) {
    if (window.HNYZ_SFX && typeof window.HNYZ_SFX.play === "function") {
      try { window.HNYZ_SFX.play(name, opts || {}); } catch (e) { /* 忽略 */ }
    }
  }

  /* ---------------- 存档 ---------------- */
  function defaultSave() {
    return {
      v: 1,
      crystals: 0,
      unlocked: { chars: ["deepy"], weapons: ["inkSpike"], difficulties: [0] },
      upgrades: { hull: 0, engine: 0, magnet: 0 },
      best: {
        score: 0, time: 0, kills: 0, level: 0, char: "deepy",
        difficulty: 0, seed: "", at: 0, victory: false, bossKills: 0
      },
      daily: { date: "", bestScore: 0, runs: 0, crystalPaid: false },
      history: [],
      shared: []
    };
  }

  function normalizeRecord(r) {
    if (!r || typeof r !== "object") return null;
    var charId = typeof r.char === "string" && CHAR_BY_ID[r.char] ? r.char : "deepy";
    var rec = {
      date: typeof r.date === "string" ? r.date.slice(0, 10) : "",
      seed: clampInt(r.seed, 0, 4294967295),
      char: charId,
      diff: clampInt(r.diff, 0, DIFFS.length - 1),
      time: Math.max(0, Math.min(86400, Number(r.time) || 0)),
      kills: clampInt(r.kills, 0, 1000000),
      level: clampInt(r.level, 1, 200),
      bosses: clampInt(r.bosses, 0, BOSSES.length),
      victory: Boolean(r.victory),
      score: clampInt(r.score, 0, 1000000000)
    };
    if (typeof r.daily === "boolean") rec.daily = r.daily;
    return rec;
  }

  function normalizeSave(obj) {
    var s = defaultSave();
    if (!obj || typeof obj !== "object") return s;
    if (obj.v !== undefined && Number(obj.v) > 1) return s;
    s.crystals = clampInt(obj.crystals, 0, 1000000000);
    if (obj.unlocked && typeof obj.unlocked === "object") {
      if (Array.isArray(obj.unlocked.chars)) {
        obj.unlocked.chars.forEach(function (id) {
          if (CHAR_BY_ID[id] && s.unlocked.chars.indexOf(id) < 0) s.unlocked.chars.push(id);
        });
      }
      if (Array.isArray(obj.unlocked.weapons)) {
        obj.unlocked.weapons.forEach(function (id) {
          if (WEAPONS[id] && s.unlocked.weapons.indexOf(id) < 0) s.unlocked.weapons.push(id);
        });
      }
      if (Array.isArray(obj.unlocked.difficulties)) {
        obj.unlocked.difficulties.forEach(function (d) {
          var n = Number(d);
          if (Number.isInteger(n) && n >= 0 && n < DIFFS.length && s.unlocked.difficulties.indexOf(n) < 0) {
            s.unlocked.difficulties.push(n);
          }
        });
      }
    }
    if (s.unlocked.chars.indexOf("deepy") < 0) s.unlocked.chars.unshift("deepy");
    if (s.unlocked.weapons.indexOf("inkSpike") < 0) s.unlocked.weapons.unshift("inkSpike");
    if (s.unlocked.difficulties.indexOf(0) < 0) s.unlocked.difficulties.unshift(0);
    if (obj.upgrades && typeof obj.upgrades === "object") {
      s.upgrades.hull = clampInt(obj.upgrades.hull, 0, 5);
      s.upgrades.engine = clampInt(obj.upgrades.engine, 0, 5);
      s.upgrades.magnet = clampInt(obj.upgrades.magnet, 0, 5);
    }
    if (obj.best && typeof obj.best === "object") {
      var b = obj.best;
      s.best = {
        score: clampInt(b.score, 0, 1000000000),
        time: Math.max(0, Math.min(86400, Number(b.time) || 0)),
        kills: clampInt(b.kills, 0, 1000000),
        level: clampInt(b.level, 0, 200),
        char: CHAR_BY_ID[b.char] ? b.char : "deepy",
        difficulty: clampInt(b.difficulty, 0, DIFFS.length - 1),
        seed: typeof b.seed === "string" ? b.seed.slice(0, 32) : "",
        at: clampInt(b.at, 0, 9999999999999),
        victory: Boolean(b.victory),
        bossKills: clampInt(b.bossKills, 0, BOSSES.length)
      };
    }
    if (obj.daily && typeof obj.daily === "object") {
      var d = obj.daily;
      s.daily = {
        date: typeof d.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? d.date : "",
        bestScore: clampInt(d.bestScore, 0, 1000000000),
        runs: clampInt(d.runs, 0, 100000),
        crystalPaid: Boolean(d.crystalPaid)
      };
    }
    if (Array.isArray(obj.history)) {
      for (var i = 0; i < obj.history.length && s.history.length < 20; i++) {
        var hr = normalizeRecord(obj.history[i]);
        if (hr) s.history.push(hr);
      }
    }
    if (Array.isArray(obj.shared)) {
      for (var j = 0; j < obj.shared.length && s.shared.length < 20; j++) {
        var sr = normalizeRecord(obj.shared[j]);
        if (sr) s.shared.push(sr);
      }
    }
    return s;
  }

  var save = defaultSave();
  var saveBroken = false;

  function loadSave() {
    var raw = null;
    try { raw = window.localStorage.getItem(SAVE_KEY); } catch (e) { return; }
    if (!raw) return;
    try {
      var obj = JSON.parse(raw);
      if (!obj || typeof obj !== "object" || (obj.v !== undefined && Number(obj.v) > 1)) {
        throw new Error("bad save version");
      }
      save = normalizeSave(obj);
    } catch (err) {
      saveBroken = true;
      try { window.localStorage.setItem(BROKEN_KEY, raw); } catch (e2) { /* 忽略 */ }
      try { window.localStorage.removeItem(SAVE_KEY); } catch (e3) { /* 忽略 */ }
      save = defaultSave();
    }
  }

  function writeSave() {
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(save));
      return true;
    } catch (e) {
      return false;
    }
  }

  /* ---------------- 对象池 ---------------- */
  function makePool(size, factory) {
    var free = [];
    for (var i = 0; i < size; i++) {
      var o = factory();
      o.active = false;
      free.push(o);
    }
    return { free: free, active: [] };
  }
  function reclaim(pool) {
    var arr = pool.active;
    for (var i = arr.length - 1; i >= 0; i--) {
      var o = arr[i];
      if (!o.active) {
        var last = arr.pop();
        if (i < arr.length) arr[i] = last;
        pool.free.push(o);
      }
    }
  }
  function spawn(pool) {
    if (!pool.free.length) reclaim(pool);
    var o = pool.free.pop();
    if (!o) return null;
    o.active = true;
    pool.active.push(o);
    return o;
  }
  function compact(pool) { reclaim(pool); }
  function resetPool(pool) {
    while (pool.active.length) {
      var o = pool.active.pop();
      o.active = false;
      pool.free.push(o);
    }
  }
  function countActive(pool) {
    var n = 0;
    for (var i = 0; i < pool.active.length; i++) if (pool.active[i].active) n++;
    return n;
  }

  function newEnemy() {
    return {
      active: false, isBoss: false, type: "bug", x: 0, y: 0, hp: 1, maxHp: 1,
      r: 10, dmg: 5, speed: 50, xp: 1, elite: false, shootCd: 0,
      chargeCd: 0, chargeT: 0, cvx: 0, cvy: 0, hitFlash: 0, boomCast: 0
    };
  }
  function newBullet() {
    return {
      active: false, kind: "ink", x: 0, y: 0, vx: 0, vy: 0, r: 4, dmg: 1,
      life: 0, maxLife: 0, pierce: 0, bounces: 0, homing: false, castId: 0,
      returning: false, outT: 0, evolved: false, target: null, lastTarget: null
    };
  }
  function newEBullet() {
    return { active: false, x: 0, y: 0, vx: 0, vy: 0, r: 5, dmg: 1, life: 8 };
  }
  function newGem() {
    return { active: false, x: 0, y: 0, value: 1 };
  }
  function newParticle() {
    return { active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0, size: 2, color: 0 };
  }
  function newZone() {
    return { active: false, x: 0, y: 0, r: 45, life: 0, dps: 40, tick: 0 };
  }

  var P = {
    enemies: makePool(160, newEnemy),
    pBullets: makePool(220, newBullet),
    eBullets: makePool(220, newEBullet),
    gems: makePool(360, newGem),
    particles: makePool(240, newParticle),
    zones: makePool(20, newZone)
  };
  function resetPools() {
    resetPool(P.enemies); resetPool(P.pBullets); resetPool(P.eBullets);
    resetPool(P.gems); resetPool(P.particles); resetPool(P.zones);
  }

  /* ---------------- 运行时状态 ---------------- */
  /* 彩蛋：任意界面依次键入 DEEPSEEK 或 HNYZ 切换开发者模式（本页有效） */
  var CHEAT_CODES = ["deepseek", "hnyz"];
  var cheatBuf = "";
  var devMode = false;
  var G = {
    phase: "menu", ambientT: 0, time: 0, kills: 0, level: 1, xp: 0, xpNeed: 10,
    pendingLevels: 0, bossKilled: 0, bossSpawned: 0, dmgBonus: 0, hyperStacks: 0,
    castSeq: 0, spawnTimer: 0, shake: 0, shakeTime: 0, finalized: false,
    daily: false, date: "", seed: 0, rng: sfc32(1), fxRng: sfc32(1),
    char: CHAR_BY_ID.deepy, charId: "deepy", difficulty: 0, diff: DIFFS[0],
    availableWeapons: ["inkSpike"],
    player: { x: 0, y: 0, r: 16, hp: 100, maxHp: 100, speed: 180, pickup: 60, iframes: 0, dirX: 0, dirY: 1 },
    weapons: [], passives: {},
    boss: { active: false, isBoss: true, index: 0, name: "", hp: 0, maxHp: 0, x: 0, y: 0, r: 34, dmg: 10, speed: 40, t: 0, shotCd: 2, summonCd: 3, spiral: 0, shield: 0, phase2: false, phase3: false, hitFlash: 0, boomCast: 0, teleCd: 0, dashCd: 0, dashT: 0, dvx: 0, dvy: 0 },
    lastRecord: null, lastCode: "", lastVictory: false,
    cardChoices: [], cardLock: false, cardPickFn: null, reduced: false,
    dashCd: 0, dashCdMax: 3.2, dashT: 0, dashDirX: 0, dashDirY: 1,
    dashSeq: 0, dashFxT: 0, dashRequest: false,
    combo: 0, comboBest: 0, comboTimer: 0, comboPulse: 0,
    crate: null, crateCd: 28, crateCount: 0,
    bounty: null, bountyCd: 32, bountyKills: 0,
    shield: 0, shieldMax: 0, shieldDelay: 0, regenT: 0
  };

  var ui = { charId: "deepy", diff: 0 };
  var keys = Object.create(null);
  var touch = { active: false, id: -1, sx: 0, sy: 0, x: 0, y: 0 };

  /* ---------------- DOM ---------------- */
  var canvas = null;
  var ctx = null;
  var stage = null;
  var els = {};
  var viewW = 0, viewH = 0, dpr = 1;
  var liteMode = 0;
  var reducedMotion = false;
  var lastTs = 0, acc = 0, lastHud = 0;
  var toastTimer = 0;
  var deepyImg = null, deepyReady = false;
  var cardLockUntil = 0;
  var sceneTransTimer = 0;
  var sceneTransEl = null;
  // 场景切换过场：只播放视觉叠层，不延迟状态切换、不拦截输入
  function playSceneTransition(kind) {
    if (!sceneTransEl) sceneTransEl = document.querySelector("[data-surge-transition]");
    if (!sceneTransEl) return;
    sceneTransEl.setAttribute("data-kind", kind || "start");
    sceneTransEl.classList.remove("is-on");
    void sceneTransEl.offsetWidth;
    sceneTransEl.classList.add("is-on");
    window.clearTimeout(sceneTransTimer);
    sceneTransTimer = window.setTimeout(function () {
      if (sceneTransEl) sceneTransEl.classList.remove("is-on");
    }, 460);
  }

  function $(sel) { return document.querySelector(sel); }
  function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function showToast(msg, ms) {
    if (!els.toast) return;
    els.toast.textContent = msg;
    els.toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () { els.toast.hidden = true; }, ms || 2200);
  }

  function toggleDevMode(force) {
    devMode = typeof force === "boolean" ? force : !devMode;
    if (devMode) {
      if (G.player && G.phase !== "menu") G.player.iframes = Math.max(G.player.iframes || 0, 0.4);
      showToast("开发者模式 ON：无敌 · 伤害×4 · 攻速×2.5 · 移速+50% · 经验×3（再输一次关闭）", 3600);
      sound("view", { volume: 0.35 });
    } else {
      showToast("开发者模式 OFF", 1800);
      sound("back", { volume: 0.25 });
    }
    if (els.hudDev) els.hudDev.hidden = !devMode;
    if (G.phase === "menu") renderMenu();
    updateHud(true);
    if (!devMode && els.dev && !els.dev.hidden) closeDevPanel();
  }

  function renderDevPanel() {
    var info = document.querySelector("[data-dev-info]");
    if (!info || !G || !G.player) return;
    info.textContent = "Lv." + G.level + " · 生命 " + Math.ceil(G.player.hp) + "/" + G.player.maxHp +
      " · 击杀 " + G.kills + " · 时间 " + formatTime(G.time) + " · " + (devMode ? "开发者模式已开启" : "开发者模式未开启");
  }

  function openDevPanel() {
    if (!devMode) { showToast("先输入 HNYZ 或 DEEPSEEK 开启开发者模式", 2400); return false; }
    if (!els.dev) return false;
    if (G.phase === "playing") { pauseGame(); els.pause.hidden = true; }
    else if (G.phase !== "paused") { showToast("先开始一局再打开开发者面板", 1800); return false; }
    els.pause.hidden = true;
    els.levelup.hidden = true;
    els.result.hidden = true;
    els.dev.hidden = false;
    renderDevPanel();
    return true;
  }

  function closeDevPanel() {
    if (!els.dev || els.dev.hidden) return;
    els.dev.hidden = true;
    if (G.phase === "paused") {
      G.phase = "playing";
      acc = 0;
      lastTs = 0;
      if (G.pendingLevels > 0) openLevelUp();
    }
  }

  function handleDevAction(name) {
    if (!devMode) return;
    if (name === "close-dev") { closeDevPanel(); return; }
    if (G.phase !== "paused") return;
    if (name === "spawn-boss") {
      var sel = document.querySelector("[data-dev-boss]");
      var idx = clampInt(sel && sel.value, 0, BOSSES.length - 1);
      spawnBoss(idx);
      closeDevPanel();
      showToast("已生成 Boss：" + BOSSES[idx].name, 1800);
      sound("boss", { volume: 0.3 });
      return;
    }
    if (name === "levelup") {
      addXp(needXp(G.level));
      closeDevPanel();
      return;
    }
    if (name === "heal") {
      if (G.player) { G.player.hp = G.player.maxHp; G.player.iframes = Math.max(G.player.iframes || 0, 0.4); }
      updateHud(true);
      renderDevPanel();
      showToast("生命已回满", 1200);
      return;
    }
    if (name === "time") {
      G.time += 60;
      updateHud(true);
      renderDevPanel();
      showToast("时间 +60 秒", 1200);
      return;
    }
    if (name === "toggle") {
      toggleDevMode(false);
      closeDevPanel();
    }
  }

  function handleCheatKey(key) {
    if (!key || key.length !== 1 || key < "a" || key > "z") { cheatBuf = ""; return false; }
    cheatBuf = (cheatBuf + key).slice(-16);
    for (var i = 0; i < CHEAT_CODES.length; i++) {
      var code = CHEAT_CODES[i];
      if (cheatBuf.slice(-code.length) === code) {
        cheatBuf = "";
        toggleDevMode();
        return true;
      }
    }
    return false;
  }

  function cacheElements() {
    canvas = document.getElementById("surge-canvas");
    ctx = canvas.getContext("2d");
    stage = document.getElementById("surge-stage");
    els.menu = document.getElementById("surge-menu");
    els.levelup = document.getElementById("surge-levelup");
    els.pause = document.getElementById("surge-pause");
    els.result = document.getElementById("surge-result");
    els.dev = document.getElementById("surge-dev");
    els.hud = $(".surge-hud");
    els.toast = $("[data-surge-toast]");
    els.cardList = $("[data-card-list]");
    els.bestSummary = $("[data-best-summary]");
    els.dailyNote = $("[data-daily-note]");
    els.charList = $("[data-char-list]");
    els.diffList = $("[data-diff-list]");
    els.arsenalList = $("[data-arsenal-list]");
    els.upgradeList = $("[data-upgrade-list]");
    els.codeInput = $("[data-code-input]");
    els.codeMsg = $("[data-code-msg]");
    els.pauseSummary = $("[data-pause-summary]");
    els.resultKicker = $("[data-result-kicker]");
    els.resultTitle = $("[data-result-title]");
    els.resultBody = $("[data-result-body]");
    els.resultCode = $("[data-result-code]");
    els.hudLevel = $('[data-hud="level"]');
    els.hudTime = $('[data-hud="time"]');
    els.hudKills = $('[data-hud="kills"]');
    els.hudCrystals = $('[data-hud="run-crystals"]');
    els.hpHud = $('[data-hud="hp-text"]');
    els.xpHud = $('[data-hud="xp-text"]');
    els.hpBar = $('[data-bar="hp"]');
    els.xpBar = $('[data-bar="xp"]');
    els.bossBox = $('[data-hud="boss"]');
    els.bossName = $('[data-hud="boss-name"]');
    els.bossBar = $('[data-bar="boss"]');
    els.comboChip = $('[data-hud="combo"]');
    els.supplyChip = $('[data-hud="supply"]');
    els.bountyChip = $('[data-hud="bounty"]');
    els.relicChip = $('[data-hud="relic"]');
    els.hudDev = $('[data-hud="dev"]');
    els.cheatHint = $("[data-cheat-hint]");
    els.dashBtn = $('[data-dash-btn]');
    els.dashLabel = $('[data-hud="dash-label"]');
    els.dashBar = $('[data-bar="dash"]');
  }

  /* ---------------- 关卡/菜单渲染 ---------------- */
  function ensureUiSelection() {
    if (save.unlocked.chars.indexOf(ui.charId) < 0) ui.charId = "deepy";
    if (save.unlocked.difficulties.indexOf(ui.diff) < 0) ui.diff = 0;
  }

  function renderMenu() {
    ensureUiSelection();
    var today = todayKey();
    var dailySeed = hashSeed("hnyz-surge-" + today);
    var dailyPaid = save.daily.date === today && save.daily.crystalPaid;
    var best = save.best;
    var bestText = best.score > 0
      ? "本地最高分 " + best.score + " · " + formatTime(best.time) + " · 击杀 " + best.kills + " · " + (CHAR_BY_ID[best.char] || CHAR_BY_ID.deepy).name + " · " + DIFFS[best.difficulty].name
      : "尚无战斗记录。先下潜一局，结晶和强化会留在这里。";
    var dailyText = save.daily.date === today && save.daily.bestScore > 0
      ? "每日最佳 " + save.daily.bestScore + "（今日已完赛 " + save.daily.runs + " 次）"
      : "今日尚未完赛";
    setText(els.bestSummary, bestText + " ｜ " + dailyText + (save.shared.length ? " ｜ 已导入成绩 " + save.shared.length + " 条" : ""));
    setText(els.dailyNote, "每日固定种子 hnyz-surge-" + today + " · 固定 Deepy · 不启用永久强化 · " + (dailyPaid ? "今日首次结晶已领取" : "今日首次完赛可领结晶"));
    setText(els.codeMsg, save.shared.length ? "已导入 " + save.shared.length + " 条外部成绩（仅展示，不影响本地最高分）。" : "导入记录只写入共享列表，不覆盖你的最高分。");
    if (els.cheatHint) {
      setText(els.cheatHint, "彩蛋：任意界面依次键入 DEEPSEEK 或 HNYZ 可切换开发者模式（无敌、伤害×4、攻速×2.5、移速 +50%、经验×3），再输入一次关闭。当前：" + (devMode ? "已开启" : "未开启"));
    }

    var charsHtml = "";
    CHARS.forEach(function (c) {
      var owned = save.unlocked.chars.indexOf(c.id) >= 0;
      var selected = ui.charId === c.id;
      charsHtml += '<div class="surge-card' + (owned ? "" : " is-locked") + '" role="button" tabindex="0" data-char="' + c.id + '" aria-pressed="' + (selected ? "true" : "false") + '">' +
        '<strong>' + c.name + '</strong>' +
        '<small>' + c.desc + '</small>' +
        (owned
          ? '<em>' + (selected ? "已选择" : "点击选择") + '</em>'
          : '<button class="surge-card__buy" type="button" data-buy-char="' + c.id + '"' + (save.crystals < c.price ? " disabled" : "") + '>解锁 · ' + c.price + ' 结晶</button>') +
        '</div>';
    });
    els.charList.innerHTML = charsHtml;

    var diffHtml = "";
    DIFFS.forEach(function (d, idx) {
      var owned = save.unlocked.difficulties.indexOf(idx) >= 0;
      if (owned) {
        diffHtml += '<button class="surge-chip" type="button" data-diff="' + idx + '" aria-pressed="' + (ui.diff === idx ? "true" : "false") + '" title="' + d.desc + '">' + d.name + '</button>';
      } else {
        diffHtml += '<button class="surge-chip" type="button" data-buy-diff="' + idx + '"' + (save.crystals < d.price ? " disabled" : "") + ' title="' + d.desc + '">解锁 ' + d.name + ' · ' + d.price + '</button>';
      }
    });
    els.diffList.innerHTML = diffHtml;

    var arsenalHtml = "";
    WEAPON_ORDER.forEach(function (id) {
      var w = WEAPONS[id];
      var owned = save.unlocked.weapons.indexOf(id) >= 0;
      arsenalHtml += '<div class="surge-arsenal__item' + (owned ? "" : " is-locked") + '">' +
        '<div class="surge-arsenal__head"><strong>' + w.glyph + " " + w.name + (w.evolvedName ? " → " + w.evolvedName : "") + '</strong><span>' +
        (owned ? "已解锁" : '<button class="surge-card__buy" type="button" data-buy-weapon="' + id + '"' + (save.crystals < w.price ? " disabled" : "") + '>解锁 · ' + w.price + ' 结晶</button>') +
        '</span></div><p>' + w.desc + ' 进化：' + w.evolvedDesc + '（需 ' + w.evoNeed + '）</p></div>';
    });
    els.arsenalList.innerHTML = arsenalHtml;

    var upHtml = "";
    UPGRADES.forEach(function (u) {
      var lv = save.upgrades[u.id] || 0;
      var maxed = lv >= 5;
      var cost = maxed ? 0 : u.costs[lv];
      upHtml += '<div class="surge-upgrade"><div><strong>' + u.glyph + " " + u.name + ' · Lv.' + lv + '</strong><small>' + u.desc + '</small></div>' +
        '<button class="surge-btn surge-btn--small" type="button" data-buy-upgrade="' + u.id + '"' + (maxed || save.crystals < cost ? " disabled" : "") + '>' +
        (maxed ? "已满级" : "强化 · " + cost + " 结晶") + '</button></div>';
    });
    els.upgradeList.innerHTML = upHtml;
  }

  function openMenu() {
    G.phase = "menu";
    G.boss.active = false;
    clearInput();
    hideOverlays();
    els.menu.hidden = false;
    els.hud.hidden = true;
    if (els.dashBtn) els.dashBtn.hidden = true;
    setText(els.codeMsg, save.shared.length ? "已导入 " + save.shared.length + " 条外部成绩（仅展示，不影响本地最高分）。" : "导入记录只写入共享列表，不覆盖你的最高分。");
    renderMenu();
    playSceneTransition("menu");
  }

  function hideOverlays() {
    if (els.levelup) els.levelup.hidden = true;
    if (els.pause) els.pause.hidden = true;
    if (els.result) els.result.hidden = true;
    if (els.dev) els.dev.hidden = true;
  }

  /* ---------------- 成绩码 ---------------- */
  function makeCode(record) {
    var payload = {
      date: record.date || "",
      seed: record.seed >>> 0,
      char: record.char,
      diff: record.diff,
      time: Math.round((record.time || 0) * 10) / 10,
      kills: record.kills | 0,
      level: record.level | 0,
      bosses: record.bosses | 0,
      victory: Boolean(record.victory),
      score: record.score | 0
    };
    var json = JSON.stringify(payload);
    return "DS1." + b64urlEncode(json) + "." + fnv1a(json);
  }

  function bestCode() {
    if (!save.best.score) return "";
    return makeCode({
      date: save.best.at ? new Date(save.best.at).toISOString().slice(0, 10) : "",
      seed: parseInt(save.best.seed, 10) || 0,
      char: save.best.char,
      diff: save.best.difficulty,
      time: save.best.time,
      kills: save.best.kills,
      level: save.best.level,
      bosses: save.best.bossKills,
      victory: save.best.victory,
      score: save.best.score,
      daily: false
    });
  }

  function copyText(text) {
    if (!text) return Promise.reject(new Error("empty"));
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (ok) resolve(); else reject(new Error("copy failed"));
      } catch (e) { reject(e); }
    });
  }

  function importCode(raw) {
    var text = (raw || "").trim();
    if (!text) { setText(els.codeMsg, "先粘贴一条 DS1. 开头的成绩码。"); return; }
    try {
      var parts = text.split(".");
      if (parts.length !== 3 || parts[0] !== "DS1") throw new Error("format");
      var json = b64urlDecode(parts[1]);
      if (fnv1a(json) !== parts[2]) throw new Error("checksum");
      var o = JSON.parse(json);
      if (!o || typeof o !== "object") throw new Error("data");
      if (typeof o.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(o.date)) throw new Error("date");
      if (!Number.isInteger(o.seed) || o.seed < 0 || o.seed > 4294967295) throw new Error("seed");
      if (!CHAR_BY_ID[o.char]) throw new Error("char");
      if (!Number.isInteger(o.diff) || o.diff < 0 || o.diff >= DIFFS.length) throw new Error("diff");
      if (typeof o.time !== "number" || !isFinite(o.time) || o.time < 0 || o.time > 86400) throw new Error("time");
      if (!Number.isInteger(o.kills) || o.kills < 0 || o.kills > 1000000) throw new Error("kills");
      if (!Number.isInteger(o.level) || o.level < 1 || o.level > 200) throw new Error("level");
      if (!Number.isInteger(o.bosses) || o.bosses < 0 || o.bosses > BOSSES.length) throw new Error("bosses");
      if (typeof o.victory !== "boolean") throw new Error("victory");
      if (!Number.isInteger(o.score) || o.score < 0 || o.score > 1000000000) throw new Error("score");
      var rec = normalizeRecord(o);
      save.shared.unshift(rec);
      if (save.shared.length > 20) save.shared.length = 20;
      writeSave();
      renderMenu();
      setText(els.codeMsg, "已导入 " + rec.score + " 分记录（" + rec.date + " · " + (CHAR_BY_ID[rec.char] || CHAR_BY_ID.deepy).name + "）。只写入共享列表，不覆盖个人最高分。");
      showToast("成绩码校验通过，已导入共享列表");
      sound("view", { volume: 0.25 });
    } catch (err) {
      setText(els.codeMsg, "导入失败：成绩码格式或校验和不正确。");
      showToast("成绩码无效");
      sound("locked", { volume: 0.25 });
    }
  }

  /* ---------------- 对局创建 ---------------- */
  function createRun(daily) {
    var charId = daily ? "deepy" : (save.unlocked.chars.indexOf(ui.charId) >= 0 ? ui.charId : "deepy");
    var diffIdx = daily ? 0 : (save.unlocked.difficulties.indexOf(ui.diff) >= 0 ? ui.diff : 0);
    var charCfg = CHAR_BY_ID[charId] || CHAR_BY_ID.deepy;
    var diff = DIFFS[diffIdx];
    var date = todayKey();
    var seed = daily ? hashSeed("hnyz-surge-" + date) : ((Date.now() & 0xffffffff) ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
    var perm = daily ? { hull: 0, engine: 0, magnet: 0 } : save.upgrades;
    var avail = [];
    if (daily) {
      avail = WEAPON_ORDER.slice();
    } else {
      save.unlocked.weapons.forEach(function (id) { if (avail.indexOf(id) < 0) avail.push(id); });
      if (avail.indexOf(charCfg.weapon) < 0) avail.push(charCfg.weapon);
    }
    return {
      phase: "playing", ambientT: G.ambientT || 0, time: 0, kills: 0, level: 1, xp: 0,
      xpNeed: needXp(1), pendingLevels: 0, bossKilled: 0, bossSpawned: 0,
      dmgBonus: 0, hyperStacks: 0, castSeq: 0, spawnTimer: 0.9, shake: 0,
      shakeTime: 0, finalized: false, daily: Boolean(daily), date: date, seed: seed,
      rng: sfc32(seed), fxRng: sfc32((seed ^ 0x9e3779b9) >>> 0),
      char: charCfg, charId: charId, difficulty: diffIdx, diff: diff,
      availableWeapons: avail,
      player: {
        x: 0, y: 0, r: 16,
        hp: Math.round(charCfg.hp * (1 + 0.06 * (perm.hull || 0))),
        maxHp: Math.round(charCfg.hp * (1 + 0.06 * (perm.hull || 0))),
        speed: charCfg.speed * (1 + 0.03 * (perm.engine || 0)),
        pickup: charCfg.pickup * (1 + 0.10 * (perm.magnet || 0)),
        iframes: 0, dirX: 0, dirY: 1
      },
      weapons: [{ id: charCfg.weapon, lv: 1, evolved: false, cd: 0 }],
      passives: {},
      boss: { active: false, isBoss: true, index: 0, name: "", hp: 0, maxHp: 0, x: 0, y: 0, r: 34, dmg: 10, speed: 40, t: 0, shotCd: 2, summonCd: 3, spiral: 0, shield: 0, phase2: false, phase3: false, hitFlash: 0, boomCast: 0, teleCd: 0, dashCd: 0, dashT: 0, dvx: 0, dvy: 0 },
      lastRecord: null, lastCode: "", lastVictory: false,
      cardChoices: [], cardLock: false, cardPickFn: null,
      reduced: reducedMotion || liteMode === 1,
      dashCd: 0, dashCdMax: 3.2, dashT: 0, dashDirX: 0, dashDirY: 1,
      dashSeq: 0, dashFxT: 0, dashRequest: false,
      combo: 0, comboBest: 0, comboTimer: 0, comboPulse: 0,
      crate: null, crateCd: 28, crateCount: 0,
      bounty: null, bountyCd: 32, bountyKills: 0,
      shield: 0, shieldMax: 0, shieldDelay: 0, regenT: 0,
      relic: null, relicCd: 40, relics: {}, relicCount: 0, relicLast: "", echoT: 0
    };
  }

  function startRun(daily) {
    resetPools();
    clearInput();
    G = createRun(daily);
    G.ambientT = G.ambientT || 0;
    acc = 0;
    els.menu.hidden = true;
    els.levelup.hidden = true;
    els.pause.hidden = true;
    els.result.hidden = true;
    els.hud.hidden = false;
    if (els.dashBtn) els.dashBtn.hidden = false;
    if (els.hudDev) els.hudDev.hidden = !devMode;
    updateHud(true);
    setTimeout(function () { if (canvas) canvas.focus(); }, 0);
    if (window.HNYZ_PAD) window.HNYZ_PAD.apply();
    playSceneTransition("start");
    sound("click", { volume: 0.28 });
  }

  function clearInput() {
    keys = Object.create(null);
    touch.active = false;
    touch.id = -1;
  }

  /* ---------------- 敌人与 Boss ---------------- */
  function spawnEnemy(type, x, y) {
    if (countActive(P.enemies) >= ENEMY_CAP) return null;
    var e = spawn(P.enemies);
    if (!e) return null;
    var def = ENEMY_DEFS[type] || ENEMY_DEFS.bug;
    var minute = G.time / 60;
    var hpM = 1 + 0.10 * minute + 0.008 * minute * minute;
    var dmgM = 1 + 0.045 * minute;
    var spM = 1 + 0.01 * minute;
    var diff = G.diff || DIFFS[0];
    var elite = false;
    if (G.time >= 240 && type !== "disconnect" && G.rng() < 0.05 + 0.005 * minute) elite = true;
    var hp = def.hp * hpM * diff.hp * (elite ? 3 : 1);
    e.isBoss = false;
    e.type = type;
    e.x = x;
    e.y = y;
    e.maxHp = Math.max(1, Math.round(hp));
    e.hp = e.maxHp;
    e.r = def.r * (elite ? 1.25 : 1);
    e.dmg = def.dmg * dmgM * diff.dmg * (elite ? 1.15 : 1);
    e.speed = def.speed * spM;
    e.xp = Math.max(1, Math.round(def.xp * diff.xp * (elite ? 3 : 1)));
    e.elite = elite;
    e.shootCd = 1 + G.rng() * 2;
    e.chargeCd = 1.5 + G.rng() * 1.5;
    e.chargeT = 0;
    e.cvx = 0; e.cvy = 0;
    e.hitFlash = 0;
    e.boomCast = 0;
    e.bounty = false;
    e.wobble = G.rng() * Math.PI * 2;
    return e;
  }

  function pickEnemyType() {
    var t = G.time;
    var bug = 52;
    var popup = t >= 50 ? 20 : 0;
    var notFound = t >= 100 ? 22 : 0;
    var worm = t >= 140 ? 14 : 0;
    var disconnect = t >= 190 ? 12 : 0;
    var total = bug + popup + notFound + worm + disconnect;
    var roll = G.rng() * total;
    if (roll < bug) return "bug";
    roll -= bug;
    if (roll < popup) return "popup";
    roll -= popup;
    if (roll < notFound) return "notFound";
    roll -= notFound;
    if (roll < worm) return "worm";
    return "disconnect";
  }

  function spawnEnemyAround(type) {
    var p = G.player;
    var ang = G.rng() * Math.PI * 2;
    var dist = 560 + G.rng() * 180;
    var x = clamp(p.x + Math.cos(ang) * dist, -ARENA + 40, ARENA - 40);
    var y = clamp(p.y + Math.sin(ang) * dist, -ARENA + 40, ARENA - 40);
    return spawnEnemy(type, x, y);
  }

  /* ---------------- 空投补给与悬赏精英 ---------------- */
  function spawnCrate() {
    var p = G.player;
    var ang = G.fxRng() * Math.PI * 2;
    var dist = 155 + G.fxRng() * 130;
    G.crate = {
      x: clamp(p.x + Math.cos(ang) * dist, -ARENA + 40, ARENA - 40),
      y: clamp(p.y + Math.sin(ang) * dist, -ARENA + 40, ARENA - 40),
      r: 15, life: 22, t: 0
    };
    G.crateCd = 68;
    showToast("空投补给已抵达附近", 1300);
    sound("locked", { volume: 0.14 });
  }

  function openCrate() {
    var p = G.player;
    if (!G.crate) return;
    G.crate = null;
    G.crateCount = (G.crateCount || 0) + 1;
    G.crateCd = 66;
    var roll = Math.floor(G.fxRng() * 5);
    var msg = "";
    if (roll === 0) {
      var heal = Math.max(25, Math.round(p.maxHp * 0.35));
      p.hp = Math.min(p.maxHp, p.hp + heal);
      msg = "急救凝胶，生命 +" + heal;
    } else if (roll === 1) {
      var arr = P.gems.active;
      var gems = 0;
      for (var i = arr.length - 1; i >= 0; i--) {
        if (arr[i].active) {
          addXp(arr[i].value);
          arr[i].active = false;
          gems++;
        }
      }
      addXp(20 + Math.floor(G.time / 30));
      spawnBurst(p.x, p.y, 12, 1.4);
      msg = "经验磁暴，回收 " + gems + " 枚经验";
    } else if (roll === 2) {
      var targets = P.enemies.active.slice();
      for (var j = 0; j < targets.length; j++) {
        if (targets[j].active) damageEnemy(targets[j], 170 + G.time * 0.9);
      }
      if (G.boss.active) damageBoss(420 + G.time * 2);
      if (!G.reduced) G.shake = Math.max(G.shake, 3);
      spawnBurst(p.x, p.y, 18, 2);
      msg = "声呐震爆，全场伤害";
    } else if (roll === 3) {
      G.dmgBonus += 0.06;
      G.hyperStacks++;
      msg = "超频芯片，伤害 +6%";
    } else {
      G.shieldMax = Math.max(G.shieldMax || 0, 20);
      G.shield = Math.max(G.shield || 0, 20);
      G.shieldDelay = 0;
      msg = "气泡护盾，护盾 +20";
    }
    showToast("空投补给：" + msg, 1700);
    sound("view", { volume: 0.3 });
    if (G.pendingLevels > 0 && G.phase === "playing") openLevelUp();
  }

  function spawnRelic() {
    var p = G.player;
    var ang = G.fxRng() * Math.PI * 2;
    var dist = 170 + G.fxRng() * 140;
    G.relic = {
      x: clamp(p.x + Math.cos(ang) * dist, -ARENA + 40, ARENA - 40),
      y: clamp(p.y + Math.sin(ang) * dist, -ARENA + 40, ARENA - 40),
      r: 14, life: 30, t: 0
    };
    G.relicCd = 58;
    showToast("深海遗物在附近出现", 1300);
    sound("locked", { volume: 0.16 });
  }
  function relicSonar() {
    var arr = P.enemies.active.slice();
    for (var i = 0; i < arr.length; i++) {
      if (arr[i].active) damageEnemy(arr[i], 60 + G.time * 0.5);
    }
    if (G.boss.active) damageBoss(160 + G.time);
    if (!G.reduced) G.shake = Math.max(G.shake, 2.4);
    spawnBurst(G.player.x, G.player.y, 16, 1.8);
    showToast("回声震爆", 900);
    sound("view", { volume: 0.22 });
  }
  function pickRelic() {
    var p = G.player;
    var pool = RELICS.filter(function (r) { return (G.relics[r.id] || 0) < r.cap; });
    if (!pool.length) {
      p.hp = Math.min(p.maxHp, p.hp + 20);
      G.relic = null;
      G.relicCd = 58;
      showToast("遗物已满，改为回复 20 生命", 1500);
      return;
    }
    var r = pool[Math.floor(G.fxRng() * pool.length)];
    G.relics[r.id] = (G.relics[r.id] || 0) + 1;
    G.relicCount = (G.relicCount || 0) + 1;
    G.relicLast = r.name;
    G.relic = null;
    G.relicCd = 58;
    if (r.id === "heart") { p.maxHp += 20; p.hp = Math.min(p.maxHp, p.hp + 20); }
    else if (r.id === "core") { p.pickup *= 1.35; }
    else if (r.id === "bell") { G.dashCdMax = Math.max(1.2, G.dashCdMax * 0.8); }
    else if (r.id === "fang") { G.dmgBonus += 0.10; p.maxHp = Math.max(20, Math.round(p.maxHp - 10)); p.hp = Math.min(p.hp, p.maxHp); }
    else if (r.id === "fin") { p.speed *= 1.07; }
    spawnBurst(p.x, p.y, 14, 1.6);
    showToast("获得遗物：" + r.name + "，" + r.desc, 2100);
    sound("view", { volume: 0.3 });
  }
  function spawnBounty() {
    var type = pickEnemyType();
    var e = spawnEnemyAround(type);
    if (!e) return;
    var minute = G.time / 60;
    var def = ENEMY_DEFS[type] || ENEMY_DEFS.bug;
    var diff = G.diff || DIFFS[0];
    e.bounty = true;
    e.elite = true;
    e.maxHp = Math.max(45, Math.round(def.hp * (1 + 0.10 * minute + 0.008 * minute * minute) * 2.8 * diff.hp));
    e.hp = e.maxHp;
    e.dmg *= 1.1;
    e.r *= 1.18;
    e.xp = Math.max(e.xp, Math.round(def.xp * 4 * diff.xp));
    G.bounty = e;
    showToast("悬赏目标出现：" + def.name, 1500);
    sound("locked", { volume: 0.22 });
  }

  function updateSupply(dt) {
    var p = G.player;
    if (G.crate) {
      G.crate.t += dt;
      G.crate.life -= dt;
      var cdx = p.x - G.crate.x;
      var cdy = p.y - G.crate.y;
      var crr = p.r + 22;
      if (cdx * cdx + cdy * cdy <= crr * crr) openCrate();
      else if (G.crate.life <= 0) {
        G.crate = null;
        G.crateCd = 64;
      }
    } else {
      G.crateCd -= dt;
      if (G.crateCd <= 0) spawnCrate();
    }
    if (G.bounty && !G.bounty.active) G.bounty = null;
    if (!G.bounty) {
      G.bountyCd -= dt;
      if (G.bountyCd <= 0) {
        spawnBounty();
        G.bountyCd = 58;
      }
    }
    if (G.relic) {
      G.relic.t += dt;
      G.relic.life -= dt;
      var rdx = p.x - G.relic.x;
      var rdy = p.y - G.relic.y;
      var rr = p.r + 22;
      if (rdx * rdx + rdy * rdy <= rr * rr) pickRelic();
      else if (G.relic.life <= 0) { G.relic = null; G.relicCd = 50; }
    } else {
      G.relicCd -= dt;
      if (G.relicCd <= 0) spawnRelic();
    }
  }

  function spawnBoss(index) {
    var def = BOSSES[index];
    var diff = G.diff || DIFFS[0];
    var p = G.player;
    var b = G.boss;
    var ang = G.rng() * Math.PI * 2;
    var hp = Math.round(def.hp * diff.hp);
    b.active = true;
    b.isBoss = true;
    b.index = index;
    b.name = def.name;
    b.hp = hp;
    b.maxHp = hp;
    b.r = def.r;
    b.x = clamp(p.x + Math.cos(ang) * 320, -ARENA + 80, ARENA - 80);
    b.y = clamp(p.y + Math.sin(ang) * 320, -ARENA + 80, ARENA - 80);
    b.dmg = def.dmg * diff.dmg;
    b.speed = def.speed;
    b.t = 0;
    b.shotCd = 1.8;
    b.summonCd = 2.5;
    b.spiral = 0;
    b.shield = 0;
    b.phase2 = false;
    b.phase3 = false;
    b.hitFlash = 0;
    b.boomCast = 0;
    b.teleCd = 0;
    b.dashCd = 2;
    b.dashT = 0;
    b.dvx = 0; b.dvy = 0;
    G.bossSpawned = index + 1;
    sound("locked", { volume: 0.35 });
    showToast("Boss 来袭：" + def.name, 1800);
  }

  function checkBossSpawn() {
    if (G.bossSpawned >= BOSS_TIMES.length) return;
    if (G.time >= BOSS_TIMES[G.bossSpawned] && !G.boss.active) spawnBoss(G.bossSpawned);
  }

  function spawnEBullet(x, y, vx, vy, dmg, r) {
    var b = spawn(P.eBullets);
    if (!b) return null;
    b.x = x; b.y = y; b.vx = vx; b.vy = vy; b.dmg = dmg; b.r = r || 5; b.life = 8;
    return b;
  }

  function spawnGem(x, y, value) {
    var g = spawn(P.gems);
    if (!g) { addXp(value); return; }
    g.x = x; g.y = y; g.value = value;
  }

  function addXp(value) {
    G.xp += value;
    while (G.xp >= G.xpNeed && G.level < 99) {
      G.xp -= G.xpNeed;
      G.level++;
      G.xpNeed = needXp(G.level);
      G.pendingLevels++;
    }
    if (G.level >= 99 && G.xp > G.xpNeed) G.xp = G.xpNeed;
  }

  function killEnemy(e) {
    if (!e.active) return;
    e.active = false;
    G.kills++;
    var prevCombo = G.combo || 0;
    G.combo = Math.min(999, prevCombo + (e.elite ? 2 : 1));
    G.comboBest = Math.max(G.comboBest || 0, G.combo);
    G.comboTimer = 2.4;
    G.comboPulse = 1;
    if (Math.floor(G.combo / 10) > Math.floor(prevCombo / 10)) {
      var pl = G.player;
      pl.hp = Math.min(pl.maxHp, pl.hp + 2);
      spawnBurst(pl.x, pl.y, 10, 1.4);
      if (!G.reduced) G.shake = Math.max(G.shake, 1.2);
      sound("view", { volume: 0.16 });
    }
    spawnGem(e.x, e.y, devMode ? e.xp * 3 : e.xp);
    spawnBurst(e.x, e.y, e.elite ? 10 : 5, e.elite ? 2 : 1);
    if (e.type === "disconnect" && countActive(P.enemies) + 2 <= ENEMY_CAP) {
      spawnEnemy("bug", clamp(e.x - 12, -ARENA, ARENA), clamp(e.y - 8, -ARENA, ARENA));
      spawnEnemy("bug", clamp(e.x + 12, -ARENA, ARENA), clamp(e.y + 8, -ARENA, ARENA));
    }
    if (e.bounty) {
      if (G.bounty === e) G.bounty = null;
      e.bounty = false;
      G.bountyKills = (G.bountyKills || 0) + 1;
      G.dmgBonus += 0.04;
      G.hyperStacks++;
      var bp = G.player;
      var bountyHeal = Math.round(bp.maxHp * 0.15);
      bp.hp = Math.min(bp.maxHp, bp.hp + bountyHeal);
      spawnBurst(e.x, e.y, 16, 1.8);
      showToast("悬赏精英击破：伤害 +4%，生命 +" + bountyHeal, 1600);
      sound("view", { volume: 0.3 });
    }
    if (!G.reduced) G.shake = Math.max(G.shake, e.elite ? 2 : 0.7);
  }

  function damageEnemy(e, dmg) {
    if (!e.active) return;
    e.hp -= dmg;
    e.hitFlash = 0.08;
    if (e.hp <= 0) { e.hp = 0; killEnemy(e); }
  }

  function killBoss() {
    var b = G.boss;
    if (!b.active) return;
    var finalBoss = b.index === BOSSES.length - 1;
    b.active = false;
    G.bossKilled++;
    G.kills++;
    G.combo = Math.min(999, (G.combo || 0) + 5);
    G.comboBest = Math.max(G.comboBest || 0, G.combo);
    G.comboTimer = 2.4;
    G.comboPulse = 1;
    if (!G.reduced) G.shake = 10;
    spawnBurst(b.x, b.y, G.reduced ? 0 : 28, 3);
    sound("locked", { volume: 0.4 });
    if (finalBoss) {
      endRun(true);
      return;
    }
    for (var i = 0; i < 12; i++) {
      var ang = (Math.PI * 2 * i) / 12;
      spawnGem(clamp(b.x + Math.cos(ang) * 46, -ARENA, ARENA), clamp(b.y + Math.sin(ang) * 46, -ARENA, ARENA), 14);
    }
    showToast("击败 " + b.name + "！", 1500);
  }

  function damageBoss(dmg) {
    var b = G.boss;
    if (!b.active) return;
    if (b.shield > 0) return;
    b.hp -= dmg;
    b.hitFlash = 0.08;
    if (b.hp <= 0) { b.hp = 0; killBoss(); }
  }

  /* ---------------- 玩家、伤害与输入 ---------------- */
  function hurtPlayer(amount) {
    var p = G.player;
    if (devMode || p.iframes > 0 || G.phase !== "playing") return;
    if (G.shield > 0) {
      var absorbed = Math.min(G.shield, amount);
      G.shield -= absorbed;
      amount -= absorbed;
      G.shieldDelay = 4.5;
      if (amount <= 0) {
        p.iframes = 0.25;
        spawnBurst(p.x, p.y, 6, 1.4);
        sound("locked", { volume: 0.2 });
        return;
      }
    }
    p.hp -= amount;
    p.iframes = G.char.iframe;
    G.combo = 0;
    G.comboTimer = 0;
    if (!G.reduced) G.shake = Math.max(G.shake, 4);
    spawnBurst(p.x, p.y, 8, 2);
    sound("locked", { volume: 0.3 });
    if (p.hp <= 0) {
      p.hp = 0;
      endRun(false);
    }
  }

  function startDash(mx, my) {
    var p = G.player;
    var dx = mx, dy = my;
    if (Math.abs(dx) + Math.abs(dy) < 0.01) {
      dx = p.dirX || 0;
      dy = p.dirY || 1;
    }
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    G.dashDirX = dx / len;
    G.dashDirY = dy / len;
    G.dashT = 0.22;
    G.dashCd = (G.dashCdMax || 3.2) * (devMode ? 0.25 : 1);
    G.dashSeq = (G.dashSeq || 0) + 1;
    G.dashFxT = 0;
    p.dirX = G.dashDirX;
    p.dirY = G.dashDirY;
    spawnBurst(p.x, p.y, 8, 1.6);
    sound("click", { volume: 0.24 });
  }

  function spawnDashTrail(x, y, dx, dy) {
    if (!G || G.reduced) return;
    for (var i = 0; i < 2; i++) {
      var pt = spawn(P.particles);
      if (!pt) break;
      pt.x = x + (G.fxRng() - 0.5) * 14;
      pt.y = y + (G.fxRng() - 0.5) * 14;
      pt.vx = dx * (20 + G.fxRng() * 40) + (G.fxRng() - 0.5) * 30;
      pt.vy = dy * (20 + G.fxRng() * 40) + (G.fxRng() - 0.5) * 30;
      pt.life = pt.maxLife = 0.22 + G.fxRng() * 0.18;
      pt.size = 2 + G.fxRng() * 2.5;
      pt.color = (i + G.dashSeq) & 1;
    }
  }

  function updatePlayer(dt) {
    var p = G.player;
    p.iframes = Math.max(0, p.iframes - dt);
    if (G.shieldMax > 0) {
      G.shieldDelay = Math.max(0, (G.shieldDelay || 0) - dt);
      if (G.shieldDelay <= 0 && G.shield < G.shieldMax) {
        G.shield = Math.min(G.shieldMax, G.shield + G.shieldMax * 0.25 * dt);
      }
    }
    var regenLv = G.passives.regen || 0;
    if (regenLv > 0) {
      G.regenT = (G.regenT || 0) + dt;
      while (G.regenT >= 2) {
        G.regenT -= 2;
        if (p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + regenLv);
      }
    } else if (G.regenT) {
      G.regenT = 0;
    }
    if (G.dashCd > 0) G.dashCd = Math.max(0, G.dashCd - dt);
    if (G.comboTimer > 0) {
      G.comboTimer -= dt;
      if (G.comboTimer <= 0) { G.combo = 0; G.comboTimer = 0; }
    }
    if (G.comboPulse > 0) G.comboPulse = Math.max(0, G.comboPulse - dt * 2.6);
    G.shakeTime += dt;
    if (G.shake > 0) G.shake = Math.max(0, G.shake - dt * 18);
    var mx = 0, my = 0;
    if (keys.a || keys.arrowleft) mx -= 1;
    if (keys.d || keys.arrowright) mx += 1;
    if (keys.w || keys.arrowup) my -= 1;
    if (keys.s || keys.arrowdown) my += 1;
    if (touch.active) {
      var dx = touch.x - touch.sx;
      var dy = touch.y - touch.sy;
      var len = Math.sqrt(dx * dx + dy * dy);
      if (len > 10) {
        var f = Math.min(1, (len - 10) / 50);
        mx += (dx / len) * f;
        my += (dy / len) * f;
      }
    }
    var mlen = Math.sqrt(mx * mx + my * my);
    if (mlen > 1) { mx /= mlen; my /= mlen; }
    if (mlen > 0.001) { p.dirX = mx; p.dirY = my; }
    if (G.dashRequest) {
      if (G.dashCd <= 0 && G.dashT <= 0 && G.phase === "playing") startDash(mx, my);
      G.dashRequest = false;
    }
    if (G.dashT > 0) {
      G.dashT = Math.max(0, G.dashT - dt);
      p.iframes = Math.max(p.iframes, 0.08);
      var dashSpeed = Math.max(620, p.speed * 3.4);
      p.x = clamp(p.x + G.dashDirX * dashSpeed * dt, -PLAYER_LIMIT, PLAYER_LIMIT);
      p.y = clamp(p.y + G.dashDirY * dashSpeed * dt, -PLAYER_LIMIT, PLAYER_LIMIT);
      G.dashFxT -= dt;
      if (G.dashFxT <= 0) {
        G.dashFxT = 0.035;
        spawnDashTrail(p.x, p.y, -G.dashDirX, -G.dashDirY);
      }
      var dashDmg = rollDamage(15 + Math.min(20, G.level * 0.6));
      var arr = P.enemies.active;
      for (var i = 0; i < arr.length; i++) {
        var e = arr[i];
        if (!e.active || e.dashSeq === G.dashSeq) continue;
        var ddx = e.x - p.x, ddy = e.y - p.y;
        var rr = p.r + e.r + 14;
        if (ddx * ddx + ddy * ddy <= rr * rr) {
          e.dashSeq = G.dashSeq;
          e.x = clamp(e.x + G.dashDirX * 16, -ARENA, ARENA);
          e.y = clamp(e.y + G.dashDirY * 16, -ARENA, ARENA);
          damageEnemy(e, dashDmg);
          spawnBurst(e.x, e.y, 4, 1);
        }
      }
      var b = G.boss;
      if (b.active && G.bossDashSeq !== G.dashSeq) {
        var bdx = b.x - p.x, bdy = b.y - p.y;
        var br = p.r + b.r + 14;
        if (bdx * bdx + bdy * bdy <= br * br) {
          G.bossDashSeq = G.dashSeq;
          damageBoss(rollDamage(20));
          spawnBurst(b.x, b.y, 8, 1.6);
        }
      }
      return;
    }
    var speed = p.speed * (1 + 0.06 * (G.passives.thrust || 0)) * (devMode ? 1.5 : 1);
    p.x = clamp(p.x + mx * speed * dt, -PLAYER_LIMIT, PLAYER_LIMIT);
    p.y = clamp(p.y + my * speed * dt, -PLAYER_LIMIT, PLAYER_LIMIT);
  }

  function rollDamage(base) {
    var mult = 1 + 0.10 * (G.passives.power || 0) + G.dmgBonus + Math.min(0.25, (G.combo || 0) * 0.005);
    var dmg = base * mult;
    var crit = 0.06 * (G.passives.crit || 0) + (G.char.crit || 0) + 0.08 * ((G.relics && G.relics.eye) || 0);
    if (devMode) { dmg *= 4; crit = Math.max(crit, 1); }
    if (crit > 0 && G.rng() < crit) dmg *= 1.7;
    return dmg;
  }

  function nearestTarget(x, y, range) {
    var best = null;
    var bestD2 = range * range;
    var arr = P.enemies.active;
    for (var i = 0; i < arr.length; i++) {
      var e = arr[i];
      if (!e.active) continue;
      var dx = e.x - x, dy = e.y - y;
      var d2 = dx * dx + dy * dy;
      if (d2 < bestD2) { bestD2 = d2; best = e; }
    }
    var b = G.boss;
    if (b.active) {
      var bx = b.x - x, by = b.y - y;
      var bd2 = bx * bx + by * by;
      if (bd2 < bestD2) best = b;
    }
    return best;
  }

  function makeBullet(kind, x, y, vx, vy, r, dmg, life, pierce, bounces, homing, evolved, castId, outT) {
    var b = spawn(P.pBullets);
    if (!b) return null;
    b.kind = kind;
    b.x = x; b.y = y; b.vx = vx; b.vy = vy; b.r = r; b.dmg = dmg;
    b.life = life; b.maxLife = life; b.pierce = pierce || 0;
    b.bounces = bounces || 0; b.homing = Boolean(homing);
    b.evolved = Boolean(evolved); b.castId = castId || 0;
    b.outT = outT || 0; b.returning = false;
    b.target = null; b.lastTarget = null;
    return b;
  }

  function weaponCooldown(w, base) {
    var cool = G.passives.cool || 0;
    var charMult = G.charId === "mech" ? 0.9 : 1;
    var turbine = (G.relics && G.relics.turbine) || 0;
    return Math.max(0.12, base * (1 - 0.08 * cool) * (1 - 0.07 * turbine) * charMult * (devMode ? 0.4 : 1));
  }

  function fireWeapon(w) {
    var p = G.player;
    var wCfg = WEAPONS[w.id];
    if (!wCfg) return 0;
    var evolved = w.evolved;
    var dmgBase = 1 + 0.12 * (w.lv - 1);
    var speedUp = 1 + 0.08 * (G.passives.thrust || 0);
    var areaUp = 1 + 0.10 * (G.passives.area || 0);

    if (w.id === "inkSpike") {
      var target = nearestTarget(p.x, p.y, evolved ? 420 : 360);
      if (!target) return 0;
      var count = evolved ? 5 : 1;
      var base = (evolved ? 14 : 8) * dmgBase;
      var aim = Math.atan2(target.y - p.y, target.x - p.x);
      for (var i = 0; i < count; i++) {
        var ang = count > 1 ? aim + (i - (count - 1) / 2) * 0.16 : aim;
        makeBullet("ink", p.x, p.y, Math.cos(ang) * 520 * speedUp, Math.sin(ang) * 520 * speedUp,
          5, rollDamage(base), 1.1, evolved ? 2 : 0, 0, false, evolved, 0, 0);
      }
      return weaponCooldown(w, evolved ? 0.65 : 0.85);
    }

    if (w.id === "eelCoil") {
      var radius = (evolved ? 98 : 70) * areaUp;
      var baseDmg = (evolved ? 9 : 4) * dmgBase;
      var arr = P.enemies.active;
      for (var j = arr.length - 1; j >= 0; j--) {
        var e = arr[j];
        if (!e.active) continue;
        var ex = e.x - p.x, ey = e.y - p.y;
        if (ex * ex + ey * ey <= (radius + e.r) * (radius + e.r)) {
          damageEnemy(e, rollDamage(baseDmg));
          if (evolved && e.active) {
            var el = Math.sqrt(ex * ex + ey * ey) || 1;
            e.x -= (ex / el) * 14;
            e.y -= (ey / el) * 14;
          }
        }
      }
      var b = G.boss;
      if (b.active) {
        var bx = b.x - p.x, by = b.y - p.y;
        if (bx * bx + by * by <= (radius + b.r) * (radius + b.r)) damageBoss(rollDamage(baseDmg));
      }
      return weaponCooldown(w, 0.5);
    }

    if (w.id === "bubbleMine") {
      var mine = makeBullet("mine", p.x, p.y, 0, 0, 8, rollDamage((evolved ? 22 : 14) * dmgBase),
        0.55, 0, 0, false, evolved, 0, 0);
      if (!mine) return 0;
      return weaponCooldown(w, 2.4);
    }

    if (w.id === "sonarCalf") {
      var t2 = nearestTarget(p.x, p.y, 560);
      if (!t2) return 0;
      var count2 = evolved ? 3 : 1;
      var base2 = (evolved ? 14 : 10) * dmgBase;
      for (var k = 0; k < count2; k++) {
        var ang2 = Math.atan2(t2.y - p.y, t2.x - p.x) + (count2 > 1 ? (k - 1) * 0.22 : 0);
        var sb = makeBullet("sonar", p.x, p.y, Math.cos(ang2) * 300 * speedUp, Math.sin(ang2) * 300 * speedUp,
          6, rollDamage(base2), 1.6, 0, evolved ? 1 : 0, true, evolved, 0, 0);
        if (sb) sb.target = t2;
      }
      return weaponCooldown(w, 1.8);
    }

    if (w.id === "codeBoom") {
      var t3 = nearestTarget(p.x, p.y, 520);
      if (!t3) return 0;
      var count3 = evolved ? 3 : 1;
      var base3 = (evolved ? 12 : 7) * dmgBase;
      for (var m = 0; m < count3; m++) {
        var ang3 = Math.atan2(t3.y - p.y, t3.x - p.x) + (count3 > 1 ? (m - 1) * 0.28 : 0);
        var cid = ++G.castSeq;
        makeBullet("boomerang", p.x, p.y, Math.cos(ang3) * 300 * speedUp, Math.sin(ang3) * 300 * speedUp,
          8, rollDamage(base3), 1.6, 999, 0, false, evolved, cid, 0.42);
      }
      return weaponCooldown(w, evolved ? 1.1 : 1.4);
    }

    if (w.id === "auroraLance") {
      var t4 = nearestTarget(p.x, p.y, 560);
      if (!t4) return 0;
      var count4 = evolved ? 2 : 1;
      var base4 = (evolved ? 24 : 16) * dmgBase;
      var aim4 = Math.atan2(t4.y - p.y, t4.x - p.x);
      for (var q4 = 0; q4 < count4; q4++) {
        var ang4 = aim4 + (count4 > 1 ? (q4 - 0.5) * 0.12 : 0);
        makeBullet("lance", p.x, p.y, Math.cos(ang4) * 700 * speedUp, Math.sin(ang4) * 700 * speedUp,
          7, rollDamage(base4), 0.85, evolved ? 7 : 4, 0, false, evolved, 0, 0);
      }
      return weaponCooldown(w, evolved ? 1.2 : 1.6);
    }

    if (w.id === "shardFan") {
      var count5 = evolved ? 10 : 6;
      var base5 = (evolved ? 14 : 9) * dmgBase;
      var baseAng = G.rng() * Math.PI * 2;
      for (var s5 = 0; s5 < count5; s5++) {
        var ang5 = baseAng + (Math.PI * 2 * s5) / count5 + (G.rng() - 0.5) * 0.25;
        var sp5 = (evolved ? 340 : 300) * speedUp * (0.85 + G.rng() * 0.3);
        makeBullet("shard", p.x, p.y, Math.cos(ang5) * sp5, Math.sin(ang5) * sp5,
          5, rollDamage(base5), evolved ? 0.62 : 0.5, 0, 0, false, evolved, 0, 0);
      }
      return weaponCooldown(w, evolved ? 0.85 : 1.1);
    }
    return 0;
  }

  function updateWeapons(dt) {
    var arr = G.weapons;
    for (var i = 0; i < arr.length; i++) {
      var w = arr[i];
      w.cd -= dt;
      if (w.cd <= 0) {
        var cd = fireWeapon(w);
        w.cd = cd > 0 ? cd : 0.08;
      }
    }
  }

  function explodeMine(b) {
    var p = G.player;
    var radius = 50 * (1 + 0.10 * (G.passives.area || 0));
    var arr = P.enemies.active;
    for (var i = arr.length - 1; i >= 0; i--) {
      var e = arr[i];
      if (!e.active) continue;
      var dx = e.x - b.x, dy = e.y - b.y;
      if (dx * dx + dy * dy <= (radius + e.r) * (radius + e.r)) damageEnemy(e, b.dmg);
    }
    var boss = G.boss;
    if (boss.active) {
      var bx = boss.x - b.x, by = boss.y - b.y;
      if (bx * bx + by * by <= (radius + boss.r) * (radius + boss.r)) damageBoss(b.dmg);
    }
    if (b.evolved) {
      var z = spawn(P.zones);
      if (z) {
        z.x = b.x; z.y = b.y; z.r = 48 * (1 + 0.10 * (G.passives.area || 0));
        z.life = 2; z.dps = 40; z.tick = 0;
      }
    }
    spawnBurst(b.x, b.y, 12, 2);
    b.active = false;
    void p;
  }

  function updatePBullets(dt) {
    var p = G.player;
    var arr = P.pBullets.active;
    for (var i = arr.length - 1; i >= 0; i--) {
      var b = arr[i];
      if (!b.active) continue;

      if (b.kind === "mine") {
        b.life -= dt;
        if (b.life <= 0) explodeMine(b);
        continue;
      }

      if (b.kind === "boomerang") {
        if (!b.returning) {
          b.outT -= dt;
          if (b.outT <= 0) b.returning = true;
        } else {
          var rdx = p.x - b.x, rdy = p.y - b.y;
          var rl = Math.sqrt(rdx * rdx + rdy * rdy) || 1;
          var sp = 320 * (1 + 0.08 * (G.passives.thrust || 0));
          b.vx += (rdx / rl * sp - b.vx) * Math.min(1, dt * 8);
          b.vy += (rdy / rl * sp - b.vy) * Math.min(1, dt * 8);
          if (rl < 24) { b.active = false; continue; }
        }
      } else if (b.kind === "sonar" && b.homing) {
        var target = b.target;
        if (!target || !target.active) {
          target = nearestTarget(b.x, b.y, 640);
          b.target = target;
        }
        if (target) {
          var tdx = target.x - b.x, tdy = target.y - b.y;
          var tl = Math.sqrt(tdx * tdx + tdy * tdy) || 1;
          var s2 = 320 * (1 + 0.08 * (G.passives.thrust || 0));
          b.vx = (tdx / tl) * s2;
          b.vy = (tdy / tl) * s2;
        }
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || Math.abs(b.x) > ARENA + 400 || Math.abs(b.y) > ARENA + 400) {
        b.active = false;
        continue;
      }

      var hitSomething = false;
      var en = P.enemies.active;
      for (var j = en.length - 1; j >= 0; j--) {
        var e = en[j];
        if (!e.active) continue;
        var dx = e.x - b.x, dy = e.y - b.y;
        var rr = e.r + b.r;
        if (dx * dx + dy * dy > rr * rr) continue;

        if (b.kind === "boomerang") {
          if (e.boomCast === b.castId) continue;
          e.boomCast = b.castId;
          damageEnemy(e, b.dmg);
          continue;
        }

        if (b.kind === "sonar" && b.bounces > 0) {
          b.bounces--;
          b.target = null;
          var next = null, nextD = 600 * 600;
          for (var n = 0; n < en.length; n++) {
            var ne = en[n];
            if (!ne.active || ne === e) continue;
            var ndx = ne.x - b.x, ndy = ne.y - b.y;
            var nd = ndx * ndx + ndy * ndy;
            if (nd < nextD) { nextD = nd; next = ne; }
          }
          if (next) {
            var nl = Math.sqrt(nextD) || 1;
            var ns = 320 * (1 + 0.08 * (G.passives.thrust || 0));
            b.vx = ((next.x - b.x) / nl) * ns;
            b.vy = ((next.y - b.y) / nl) * ns;
            b.target = next;
            damageEnemy(e, b.dmg);
          } else {
            damageEnemy(e, b.dmg);
            b.active = false;
          }
          hitSomething = true;
          break;
        }

        damageEnemy(e, b.dmg);
        if (b.pierce > 0) { b.pierce--; } else { b.active = false; }
        hitSomething = true;
        break;
      }
      if (!b.active || b.kind === "boomerang") {
        if (G.boss.active && b.active) {
          var boss = G.boss;
          var bdx = boss.x - b.x, bdy = boss.y - b.y;
          var brr = boss.r + b.r;
          if (bdx * bdx + bdy * bdy <= brr * brr) {
            if (b.kind === "boomerang") {
              if (boss.boomCast !== b.castId) {
                boss.boomCast = b.castId;
                damageBoss(b.dmg);
              }
            } else {
              damageBoss(b.dmg);
              if (b.pierce > 0) b.pierce--; else b.active = false;
            }
          }
        }
        if (b.active && b.kind === "boomerang") continue;
        continue;
      }
      if (!hitSomething && b.active) {
        var bo = G.boss;
        if (bo.active) {
          var bdx2 = bo.x - b.x, bdy2 = bo.y - b.y;
          var brr2 = bo.r + b.r;
          if (bdx2 * bdx2 + bdy2 * bdy2 <= brr2 * brr2) {
            damageBoss(b.dmg);
            if (b.pierce > 0) b.pierce--; else b.active = false;
          }
        }
      }
    }
    compact(P.pBullets);
  }

  function updateZones(dt) {
    var p = G.player;
    var arr = P.zones.active;
    for (var i = arr.length - 1; i >= 0; i--) {
      var z = arr[i];
      if (!z.active) continue;
      z.life -= dt;
      z.tick -= dt;
      if (z.tick <= 0) {
        z.tick += 0.25;
        var tickDmg = z.dps * 0.25;
        var en = P.enemies.active;
        for (var j = en.length - 1; j >= 0; j--) {
          var e = en[j];
          if (!e.active) continue;
          var dx = e.x - z.x, dy = e.y - z.y;
          if (dx * dx + dy * dy <= (z.r + e.r) * (z.r + e.r)) damageEnemy(e, tickDmg);
        }
        var b = G.boss;
        if (b.active) {
          var bx = b.x - z.x, by = b.y - z.y;
          if (bx * bx + by * by <= (z.r + b.r) * (z.r + b.r)) damageBoss(tickDmg);
        }
      }
      if (z.life <= 0) z.active = false;
    }
    compact(P.zones);
    void p;
  }

  function updateEnemies(dt) {
    compact(P.enemies);
    var p = G.player;
    var arr = P.enemies.active;
    for (var i = 0; i < arr.length; i++) {
      var e = arr[i];
      if (!e.active) continue;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);
      var dx = p.x - e.x, dy = p.y - e.y;
      var dist = Math.sqrt(dx * dx + dy * dy) || 1;
      var nx = dx / dist, ny = dy / dist;
      if (e.type === "bug") {
        e.x += nx * e.speed * dt;
        e.y += ny * e.speed * dt;
      } else if (e.type === "popup") {
        if (dist > 230) { e.x += nx * e.speed * dt; e.y += ny * e.speed * dt; }
        e.shootCd -= dt;
        if (e.shootCd <= 0 && dist < 650) {
          e.shootCd = 3;
          var spd = 150;
          spawnEBullet(e.x, e.y, nx * spd, ny * spd, 8 * (G.diff ? G.diff.dmg : 1), 5);
        }
      } else if (e.type === "notFound") {
        if (e.chargeT > 0) {
          e.chargeT -= dt;
          e.x += e.cvx * dt;
          e.y += e.cvy * dt;
        } else {
          e.chargeCd -= dt;
          if (e.chargeCd <= 0) {
            e.chargeCd = 2.5;
            e.chargeT = 0.35;
            e.cvx = nx * 330;
            e.cvy = ny * 330;
          } else {
            e.x += nx * e.speed * 0.55 * dt;
            e.y += ny * e.speed * 0.55 * dt;
          }
        }
      } else if (e.type === "worm") {
        e.wobble = (e.wobble || 0) + dt * 6;
        var sway = Math.sin(e.wobble) * 0.55;
        var swx = -ny, swy = nx;
        e.x += (nx + swx * sway) * e.speed * dt;
        e.y += (ny + swy * sway) * e.speed * dt;
      } else if (e.type === "disconnect") {
        e.x += nx * e.speed * dt;
        e.y += ny * e.speed * dt;
      }
      if (e.elite && e.type !== "popup") {
        e.shootCd -= dt;
        if (e.shootCd <= 0 && dist < 540) {
          e.shootCd = 3.2;
          var eaim = Math.atan2(p.y - e.y, p.x - e.x);
          for (var ek = -1; ek <= 1; ek++) {
            var ea = eaim + ek * 0.22;
            spawnEBullet(e.x, e.y, Math.cos(ea) * 135, Math.sin(ea) * 135, 7 * (G.diff ? G.diff.dmg : 1), 4.5);
          }
        }
      }
      e.x = clamp(e.x, -ARENA + 10, ARENA - 10);
      e.y = clamp(e.y, -ARENA + 10, ARENA - 10);
      var cdx = p.x - e.x, cdy = p.y - e.y;
      var crr = e.r + p.r;
      if (cdx * cdx + cdy * cdy <= crr * crr && p.iframes <= 0) hurtPlayer(e.dmg);
      if (G.phase !== "playing") return;
    }
    compact(P.enemies);
  }

  function updateBoss(dt) {
    var b = G.boss;
    if (!b.active) return;
    var p = G.player;
    b.t += dt;
    if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt);
    if (b.shield > 0) b.shield = Math.max(0, b.shield - dt);
    if (Math.abs(b.x) > ARENA - 60) b.x = clamp(b.x, -ARENA + 60, ARENA - 60);
    if (Math.abs(b.y) > ARENA - 60) b.y = clamp(b.y, -ARENA + 60, ARENA - 60);

    var dx = p.x - b.x, dy = p.y - b.y;
    var dist = Math.sqrt(dx * dx + dy * dy) || 1;
    var nx = dx / dist, ny = dy / dist;

    if (b.index === 0) {
      if (dist > 80) { b.x += nx * b.speed * dt; b.y += ny * b.speed * dt; }
      b.shotCd -= dt;
      if (b.shotCd <= 0) {
        b.shotCd = 4.5;
        for (var i = 0; i < 8; i++) {
          var ang = (Math.PI * 2 * i) / 8 + b.t * 0.3;
          spawnEBullet(b.x, b.y, Math.cos(ang) * 110, Math.sin(ang) * 110, b.dmg * 0.8, 5);
        }
        sound("locked", { volume: 0.12 });
      }
      b.summonCd -= dt;
      if (b.summonCd <= 0) {
        b.summonCd = 8;
        for (var s = 0; s < 4; s++) {
          var sa = (Math.PI * 2 * s) / 4 + b.t;
          spawnEnemy("bug", clamp(b.x + Math.cos(sa) * 70, -ARENA, ARENA), clamp(b.y + Math.sin(sa) * 70, -ARENA, ARENA));
        }
      }
    } else if (b.index === 1) {
      if (b.dashT > 0) {
        b.dashT -= dt;
        b.x += b.dvx * dt;
        b.y += b.dvy * dt;
      } else {
        b.x += nx * 30 * dt;
        b.y += ny * 30 * dt;
        b.dashCd -= dt;
        if (b.dashCd <= 0) {
          b.dashCd = 5;
          b.dashT = 0.35;
          b.dvx = nx * 420;
          b.dvy = ny * 420;
        }
        b.shotCd -= dt;
        if (b.shotCd <= 0) {
          b.shotCd = 5.5;
          var ta = Math.atan2(b.y - p.y, b.x - p.x) + 0.9;
          b.x = clamp(p.x + Math.cos(ta) * 180, -ARENA + 60, ARENA - 60);
          b.y = clamp(p.y + Math.sin(ta) * 180, -ARENA + 60, ARENA - 60);
          var aim = Math.atan2(p.y - b.y, p.x - b.x);
          for (var k = -2; k <= 2; k++) {
            var a2 = aim + k * 0.18;
            spawnEBullet(b.x, b.y, Math.cos(a2) * 160, Math.sin(a2) * 160, b.dmg * 0.8, 5);
          }
          sound("locked", { volume: 0.15 });
        }
      }
    } else if (b.index === 2) {
      if (dist > 110) { b.x += nx * 28 * dt; b.y += ny * 28 * dt; }
      var frac = b.hp / b.maxHp;
      if (!b.phase2 && frac <= 0.66) {
        b.phase2 = true;
        b.shield = 2.5;
        for (var q = 0; q < 8; q++) {
          var qa = (Math.PI * 2 * q) / 8 + b.t;
          spawnEnemy("bug", clamp(b.x + Math.cos(qa) * 90, -ARENA, ARENA), clamp(b.y + Math.sin(qa) * 90, -ARENA, ARENA));
        }
        sound("locked", { volume: 0.3 });
        showToast("断线之王展开护盾！", 1200);
      }
      if (!b.phase3 && frac <= 0.33) {
        b.phase3 = true;
        b.shield = 2.5;
        for (var w = 0; w < 8; w++) {
          var wa = (Math.PI * 2 * w) / 8 + b.t;
          spawnEnemy(w % 2 ? "popup" : "bug", clamp(b.x + Math.cos(wa) * 100, -ARENA, ARENA), clamp(b.y + Math.sin(wa) * 100, -ARENA, ARENA));
        }
        sound("locked", { volume: 0.3 });
        showToast("断线之王进入最后阶段！", 1200);
      }
      if (b.shield <= 0) {
        b.shotCd -= dt;
        if (b.shotCd <= 0) {
          b.shotCd = 0.13;
          var s1 = b.spiral;
          var s2 = b.spiral + Math.PI;
          spawnEBullet(b.x, b.y, Math.cos(s1) * 135, Math.sin(s1) * 135, b.dmg * 0.75, 5);
          spawnEBullet(b.x, b.y, Math.cos(s2) * 135, Math.sin(s2) * 135, b.dmg * 0.75, 5);
          b.spiral += 0.42;
        }
        b.summonCd -= dt;
        if (b.summonCd <= 0) {
          b.summonCd = 7;
          spawnEnemyAround("bug");
          spawnEnemyAround("popup");
          spawnEnemyAround("notFound");
        }
      }
    } else {
      var frac4 = b.hp / b.maxHp;
      if (!b.phase2 && frac4 <= 0.66) {
        b.phase2 = true;
        b.shield = 3;
        for (var q4 = 0; q4 < 10; q4++) {
          spawnEnemyAround(q4 % 2 ? "worm" : "notFound");
        }
        sound("locked", { volume: 0.32 });
        showToast("深渊母核展开能量护盾！", 1300);
      }
      if (!b.phase3 && frac4 <= 0.33) {
        b.phase3 = true;
        b.shield = 3;
        for (var w4 = 0; w4 < 12; w4++) {
          spawnEnemyAround(w4 % 3 === 0 ? "popup" : "worm");
        }
        sound("locked", { volume: 0.34 });
        showToast("深渊母核进入狂暴阶段！", 1300);
      }
      if (b.shield <= 0) {
        var b4speed = b.phase3 ? 52 : 36;
        if (dist > 150) { b.x += nx * b4speed * dt; b.y += ny * b4speed * dt; }
        b.shotCd -= dt;
        if (b.shotCd <= 0) {
          b.shotCd = b.phase3 ? 1.15 : 1.7;
          var ring4 = b.phase3 ? 14 : 10;
          for (var r4 = 0; r4 < ring4; r4++) {
            var ra4 = b.spiral + (Math.PI * 2 * r4) / ring4;
            spawnEBullet(b.x, b.y, Math.cos(ra4) * (b.phase3 ? 150 : 125), Math.sin(ra4) * (b.phase3 ? 150 : 125), b.dmg * 0.62, 5);
          }
          b.spiral += b.phase3 ? 0.31 : 0.23;
          if (b.phase3) {
            var aim4b = Math.atan2(p.y - b.y, p.x - b.x);
            for (var a4 = -1; a4 <= 1; a4++) {
              spawnEBullet(b.x, b.y, Math.cos(aim4b + a4 * 0.16) * 200, Math.sin(aim4b + a4 * 0.16) * 200, b.dmg * 0.7, 5);
            }
          }
          sound("locked", { volume: 0.1 });
        }
        b.summonCd -= dt;
        if (b.summonCd <= 0) {
          b.summonCd = b.phase3 ? 6 : 8;
          spawnEnemyAround("worm");
          spawnEnemyAround("notFound");
        }
      }
    }

    var cdx = p.x - b.x, cdy = p.y - b.y;
    var crr = b.r + p.r;
    if (cdx * cdx + cdy * cdy <= crr * crr && p.iframes <= 0) hurtPlayer(b.dmg * 0.75);
  }

  function updateEBullets(dt) {
    var p = G.player;
    var arr = P.eBullets.active;
    for (var i = arr.length - 1; i >= 0; i--) {
      var b = arr[i];
      if (!b.active) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0 || Math.abs(b.x) > ARENA + 300 || Math.abs(b.y) > ARENA + 300) {
        b.active = false;
        continue;
      }
      var dx = p.x - b.x, dy = p.y - b.y;
      var rr = p.r + b.r;
      if (dx * dx + dy * dy <= rr * rr) {
        if (p.iframes <= 0) hurtPlayer(b.dmg);
        b.active = false;
        if (G.phase !== "playing") return;
      }
    }
    compact(P.eBullets);
  }

  function updateGems(dt) {
    var p = G.player;
    var arr = P.gems.active;
    var pickup = p.pickup;
    for (var i = arr.length - 1; i >= 0; i--) {
      var g = arr[i];
      if (!g.active) continue;
      var dx = p.x - g.x, dy = p.y - g.y;
      var dist = Math.sqrt(dx * dx + dy * dy) || 1;
      if (dist < pickup) {
        var speed = 240 + 400 * (1 - Math.min(1, dist / pickup));
        g.x += (dx / dist) * speed * dt;
        g.y += (dy / dist) * speed * dt;
      }
      var cdx = p.x - g.x, cdy = p.y - g.y;
      if (cdx * cdx + cdy * cdy <= (p.r + 12) * (p.r + 12)) {
        addXp(g.value);
        g.active = false;
      }
    }
    compact(P.gems);
    if (G.pendingLevels > 0 && G.phase === "playing") openLevelUp();
  }

  function spawnBurst(x, y, count, scale) {
    if (G.reduced || count <= 0) return;
    for (var i = 0; i < count; i++) {
      var pt = spawn(P.particles);
      if (!pt) break;
      var ang = G.fxRng() * Math.PI * 2;
      var sp = (30 + G.fxRng() * 110) * (scale || 1);
      pt.x = x; pt.y = y;
      pt.vx = Math.cos(ang) * sp; pt.vy = Math.sin(ang) * sp;
      pt.life = pt.maxLife = 0.25 + G.fxRng() * 0.25;
      pt.size = 1.5 + G.fxRng() * 2.5;
      pt.color = Math.floor(G.fxRng() * 4);
    }
  }

  function updateParticles(dt) {
    var arr = P.particles.active;
    for (var i = arr.length - 1; i >= 0; i--) {
      var pt = arr[i];
      if (!pt.active) continue;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 1 - 2.4 * dt;
      pt.vy *= 1 - 2.4 * dt;
      pt.life -= dt;
      if (pt.life <= 0) pt.active = false;
    }
    compact(P.particles);
  }

  function updateSpawner(dt) {
    if (G.phase !== "playing") return;
    G.spawnTimer -= dt;
    if (G.spawnTimer > 0) return;
    var minute = G.time / 60;
    G.spawnTimer = Math.max(0.22, 0.90 - 0.07 * minute);
    if (countActive(P.enemies) >= ENEMY_CAP) return;
    var batch = Math.min(4, 1 + Math.floor(minute / 2.5));
    for (var i = 0; i < batch; i++) {
      if (countActive(P.enemies) >= ENEMY_CAP) break;
      var type = pickEnemyType();
      spawnEnemyAround(type);
    }
  }

  function simulate(dt) {
    G.time += dt;
    if (G.time >= 0 && G.time <= BOSS_TIMES[BOSS_TIMES.length - 1] + 120) checkBossSpawn();
    updatePlayer(dt);
    if (G.phase !== "playing") return;
    updateWeapons(dt);
    updatePBullets(dt);
    updateZones(dt);
    compact(P.pBullets);
    compact(P.zones);
    if (G.phase !== "playing") return;
    updateBoss(dt);
    compact(P.enemies);
    if (G.phase !== "playing") return;
    updateEnemies(dt);
    compact(P.enemies);
    if (G.phase !== "playing") return;
    updateEBullets(dt);
    compact(P.eBullets);
    if (G.phase !== "playing") return;
    updateGems(dt);
    if (G.phase !== "playing") return;
    updateSupply(dt);
    if (G.phase !== "playing") return;
    updateParticles(dt);
    updateSpawner(dt);
    if (G.relics.echo) {
      G.echoT = (G.echoT || 0) + dt;
      if (G.echoT >= 25) { G.echoT = 0; relicSonar(); }
    }
  }

  /* ---------------- 升级三选一 ---------------- */
  function weightedPick(cards, rng) {
    var total = 0;
    for (var i = 0; i < cards.length; i++) total += cards[i].weight || 1;
    if (total <= 0) return null;
    var roll = rng() * total;
    for (var j = 0; j < cards.length; j++) {
      roll -= cards[j].weight || 1;
      if (roll <= 0) return j;
    }
    return cards.length - 1;
  }

  function makeCard(kind, id, weight) {
    return { kind: kind, id: id, weight: weight || 1 };
  }

  function buildCardChoices() {
    var cards = [];
    var evos = [];
    var others = [];
    var owned = {};
    var ownedWeaponCount = G.weapons.length;
    var i;
    for (i = 0; i < G.weapons.length; i++) {
      var w = G.weapons[i];
      var def = WEAPONS[w.id];
      if (!w.evolved && w.lv >= 5 && (G.passives[def.evolve] || 0) >= 5) {
        evos.push(makeCard("evolution", w.id, 50));
      }
      if (w.lv < 5) others.push(makeCard("upgrade", w.id, 35));
    }
    if (ownedWeaponCount < 4) {
      for (i = 0; i < G.availableWeapons.length; i++) {
        var wid = G.availableWeapons[i];
        if (!G.weapons.some(function (x) { return x.id === wid; })) others.push(makeCard("new", wid, 35));
      }
    }
    var passiveKinds = 0;
    for (i = 0; i < PASSIVES.length; i++) {
      var p = PASSIVES[i];
      var lv = G.passives[p.id] || 0;
      if (lv > 0) passiveKinds++;
      if (lv < 5) others.push(makeCard("passive", p.id, 30));
    }
    // 重新计算被动槽位：已有 6 种时不能再拿新的被动
    var cardsOut = [];
    var first = null;
    if (evos.length > 0) {
      first = evos.shift();
      cardsOut.push(first);
    }
    var pool = evos.concat(others);
    var filtered = [];
    var existingKinds = 0;
    for (i = 0; i < PASSIVES.length; i++) if ((G.passives[PASSIVES[i].id] || 0) > 0) existingKinds++;
    for (i = 0; i < pool.length; i++) {
      var c = pool[i];
      if (c.kind === "passive" && !(G.passives[c.id] > 0) && existingKinds >= 6) continue;
      filtered.push(c);
    }
    while (cardsOut.length < 3 && filtered.length > 0) {
      var idx = weightedPick(filtered, G.rng);
      if (idx === null) break;
      cardsOut.push(filtered[idx]);
      filtered.splice(idx, 1);
    }
    var fill = 0;
    while (cardsOut.length < 3) {
      cardsOut.push(makeCard("hyper", "hyper", 1));
      fill++;
      if (fill > 5) break;
    }
    // 若只能拿补给，第二张改成修理
    if (cardsOut.length >= 2 && cardsOut[1].kind === "hyper") cardsOut[1] = makeCard("repair", "repair", 1);
    void passiveKinds;
    return cardsOut.slice(0, 3);
  }

  function cardCopy(c) {
    if (c.kind === "evolution") {
      var w = WEAPONS[c.id];
      return { tag: "进化", evo: true, name: w.evolvedName, desc: w.evolvedDesc, small: "武器永久进化 · " + w.name + " Lv.5" };
    }
    if (c.kind === "new") {
      var nw = WEAPONS[c.id];
      return { tag: "新武器", evo: false, name: nw.name, desc: nw.desc, small: "获得新武器 Lv.1" };
    }
    if (c.kind === "upgrade") {
      var up = WEAPONS[c.id];
      var cur = null;
      for (var i = 0; i < G.weapons.length; i++) if (G.weapons[i].id === c.id) cur = G.weapons[i];
      var lv = cur ? cur.lv : 1;
      return { tag: "武器升级", evo: false, name: up.name, desc: up.desc, small: "Lv." + lv + " → Lv." + (lv + 1) + " · 伤害约 +12%，冷却 -4%" };
    }
    if (c.kind === "passive") {
      var def = null;
      for (var j = 0; j < PASSIVES.length; j++) if (PASSIVES[j].id === c.id) def = PASSIVES[j];
      var plv = G.passives[c.id] || 0;
      return { tag: "被动", evo: false, name: def.name, desc: def.desc, small: "Lv." + plv + " → Lv." + (plv + 1) };
    }
    if (c.kind === "repair") {
      return { tag: "补给", evo: false, name: "应急修理", desc: "回复 15 点生命。", small: "当前 HP " + Math.ceil(G.player.hp) + " / " + G.player.maxHp };
    }
    return { tag: "补给", evo: false, name: "超频", desc: "全局伤害 +3%（本局）。", small: "已叠加 " + G.hyperStacks + " 层" };
  }

  function renderCardChoices() {
    var html = "";
    for (var i = 0; i < G.cardChoices.length; i++) {
      var c = G.cardChoices[i];
      var copy = cardCopy(c);
      html += '<button class="surge-choice" type="button" data-card-index="' + i + '">' +
        '<span class="surge-choice__tag' + (copy.evo ? " surge-choice__tag--evo" : "") + '">' + copy.tag + '</span>' +
        '<kbd>' + (i + 1) + '</kbd>' +
        '<strong>' + copy.name + '</strong>' +
        '<p>' + copy.desc + '</p>' +
        '<small>' + copy.small + '</small>' +
        '</button>';
    }
    els.cardList.innerHTML = html;
  }

  function openLevelUp() {
    if (G.phase !== "playing" || G.pendingLevels <= 0) return;
    G.phase = "levelup";
    G.cardChoices = buildCardChoices();
    renderCardChoices();
    els.levelup.hidden = false;
    els.pause.hidden = true;
    els.result.hidden = true;
    setText($("#surge-levelup-title"), "选一张强化 · Lv." + G.level);
    updateHud(true);
    sound("view", { volume: 0.22 });
    var first = els.cardList.querySelector("button");
    if (first) setTimeout(function () { try { first.focus(); } catch (e) { /* 忽略 */ } }, 0);
  }

  function applyCard(c) {
    var i;
    if (c.kind === "evolution") {
      for (i = 0; i < G.weapons.length; i++) if (G.weapons[i].id === c.id) { G.weapons[i].evolved = true; G.weapons[i].cd = 0; }
      sound("boom", { volume: 0.25 });
      showToast(WEAPONS[c.id].evolvedName + " 进化完成！", 1400);
    } else if (c.kind === "new") {
      G.weapons.push({ id: c.id, lv: 1, evolved: false, cd: 0 });
      sound("view", { volume: 0.2 });
    } else if (c.kind === "upgrade") {
      for (i = 0; i < G.weapons.length; i++) if (G.weapons[i].id === c.id) G.weapons[i].lv++;
      sound("click", { volume: 0.25 });
    } else if (c.kind === "passive") {
      G.passives[c.id] = (G.passives[c.id] || 0) + 1;
      if (c.id === "armor") {
        G.player.maxHp += 15;
        G.player.hp = Math.min(G.player.maxHp, G.player.hp + 15);
      } else if (c.id === "shield") {
        G.shieldMax = (G.shieldMax || 0) + 10;
        G.shield = G.shieldMax;
        G.shieldDelay = 0;
      } else if (c.id === "regen") {
        G.player.hp = Math.min(G.player.maxHp, G.player.hp + 1);
      }
      sound("click", { volume: 0.25 });
    } else if (c.kind === "repair") {
      G.player.hp = Math.min(G.player.maxHp, G.player.hp + 15);
      sound("view", { volume: 0.18 });
    } else {
      G.dmgBonus += 0.03;
      G.hyperStacks++;
      sound("click", { volume: 0.25 });
    }
  }

  function chooseCard(index) {
    if (G.phase !== "levelup" || G.cardLock) return;
    var now = performance.now();
    if (now < cardLockUntil) return;
    cardLockUntil = now + 160;
    var c = G.cardChoices[index];
    if (!c) return;
    applyCard(c);
    G.pendingLevels = Math.max(0, G.pendingLevels - 1);
    if (G.pendingLevels > 0) {
      G.cardChoices = buildCardChoices();
      renderCardChoices();
      updateHud(true);
    } else {
      els.levelup.hidden = true;
      G.phase = "playing";
      acc = 0;
      updateHud(true);
      sound("click", { volume: 0.22 });
    }
  }

  /* ---------------- 暂停与结算 ---------------- */
  function pauseGame() {
    if (G.phase !== "playing") return;
    G.phase = "paused";
    clearInput();
    setText(els.pauseSummary, "第 " + formatTime(G.time) + " · Lv." + G.level + " · 击杀 " + G.kills + " · 已击败 Boss " + G.bossKilled + " / " + BOSSES.length);
    els.pause.hidden = false;
    sound("back", { volume: 0.25 });
  }

  function resumeGame() {
    if (G.phase !== "paused") return;
    els.pause.hidden = true;
    G.phase = "playing";
    acc = 0;
    lastTs = 0;
    sound("click", { volume: 0.25 });
  }

  function endRun(victory) {
    if (G.finalized || G.phase === "result") return;
    G.finalized = true;
    G.phase = "result";
    clearInput();
    var win = Boolean(victory);
    var diff = G.diff || DIFFS[0];
    var bossKills = G.bossKilled;
    var crates = G.crateCount || 0;
    var bounties = G.bountyKills || 0;
    var score = Math.floor(G.time * 2 + G.kills * 8 + G.level * 60 + bossKills * 250 + (G.comboBest || 0) * 2 + crates * 40 + bounties * 150 + (win ? 1200 : 0));
    var baseCrystals = Math.floor(G.kills * 0.02 + G.time / 30 + G.level * 1.5 + bossKills * 10 + (win ? 45 : 0));
    var earned = Math.floor(baseCrystals * diff.crystal * (1 + 0.2 * ((G.relics && G.relics.scale) || 0)) * (devMode ? 2 : 1));
    var today = todayKey();
    var note = "";

    if (G.daily) {
      if (save.daily.date !== today) {
        save.daily = { date: today, bestScore: 0, runs: 0, crystalPaid: false };
      }
      save.daily.runs++;
      if (score > save.daily.bestScore) save.daily.bestScore = score;
      if (save.daily.crystalPaid) {
        earned = 0;
        note = "今日首次每日结晶已领取，本局只记录成绩。";
      } else {
        save.daily.crystalPaid = true;
        save.crystals += earned;
        note = "每日首次完赛，结算 " + earned + " 结晶。";
      }
    } else {
      save.crystals += earned;
      if (score > save.best.score) {
        save.best = {
          score: score, time: G.time, kills: G.kills, level: G.level,
          char: G.charId, difficulty: G.difficulty, seed: String(G.seed),
          at: Date.now(), victory: win, bossKills: bossKills
        };
      }
    }

    var record = {
      date: today, seed: G.seed, char: G.charId, diff: G.difficulty,
      time: G.time, kills: G.kills, level: G.level, bosses: bossKills,
      victory: win, score: score, daily: G.daily
    };
    var code = makeCode(record);
    G.lastRecord = record;
    G.lastCode = code;
    G.lastVictory = win;
    save.history.unshift(record);
    if (save.history.length > 20) save.history.length = 20;
    if (!writeSave()) note += " 存档写入失败。";

    els.levelup.hidden = true;
    els.pause.hidden = true;
    els.result.hidden = false;
    els.hud.hidden = false;
    if (els.dashBtn) els.dashBtn.hidden = true;
    setText(els.resultKicker, G.daily ? "DAILY RUN · " + today : (win ? "RUN COMPLETE · VICTORY" : "RUN COMPLETE · DEFEAT"));
    setText(els.resultTitle, win ? "深海突围成功" : "突围失败");
    var weaponList = [];
    for (var i = 0; i < G.weapons.length; i++) {
      var w = G.weapons[i];
      var wd = WEAPONS[w.id];
      weaponList.push((w.evolved ? wd.evolvedName : wd.name) + " Lv." + w.lv);
    }
    var items = [
      ["分数", String(score)],
      ["存活时间", formatTime(G.time)],
      ["击杀", String(G.kills)],
      ["最高连击", "×" + (G.comboBest || 0)],
      ["等级", "Lv." + G.level],
      ["结晶", "+" + earned],
      ["空投 / 悬赏", crates + " / " + bounties],
      ["Boss", bossKills + " / " + BOSSES.length],
      ["角色 / 难度", G.char.name + " · " + diff.name],
      ["种子", String(G.seed)]
    ];
    var bodyHtml = "";
    for (var k = 0; k < items.length; k++) {
      bodyHtml += '<div class="surge-result__item"><span>' + items[k][0] + '</span><strong>' + items[k][1] + '</strong></div>';
    }
    bodyHtml += '<div class="surge-result__item surge-result__item--wide"><span>武器</span><strong style="font-size:12px;line-height:1.6">' + (weaponList.join(" · ") || "—") + '</strong></div>';
    bodyHtml += '<div class="surge-result__item surge-result__item--wide"><span>成绩码</span><strong class="surge-result__code">' + code + '</strong></div>';
    els.resultBody.innerHTML = bodyHtml;
    setText(els.resultCode, note || "本地成绩已保存，可复制成绩码分享。");
    updateHud(true);
    sound(win ? "view" : "locked", { volume: 0.3 });
    playSceneTransition("result");
  }

  /* ---------------- HUD ---------------- */
  function updateHud(force) {
    if (!G || G.phase === "menu" || !els.hud) return;
    var now = performance.now();
    if (!force && now - lastHud < 100) return;
    lastHud = now;
    var p = G.player;
    setText(els.hudLevel, "Lv." + G.level);
    setText(els.hudTime, formatTime(G.time));
    setText(els.hudKills, "击杀 " + G.kills);
    var diff = G.diff || DIFFS[0];
    var proj = Math.floor((G.kills * 0.02 + G.time / 30 + G.level * 1.5 + G.bossKilled * 10 + (G.lastVictory ? 45 : 0)) * diff.crystal * (devMode ? 2 : 1));
    setText(els.hudCrystals, "预计 +" + proj + " 结晶");
    var hpPct = p.maxHp > 0 ? clamp((p.hp / p.maxHp) * 100, 0, 100) : 0;
    var xpPct = G.xpNeed > 0 ? clamp((G.xp / G.xpNeed) * 100, 0, 100) : 0;
    if (els.hpBar) els.hpBar.style.width = hpPct.toFixed(1) + "%";
    if (els.xpBar) els.xpBar.style.width = xpPct.toFixed(1) + "%";
    var shieldTxt = (G.shieldMax > 0 || G.shield > 0) ? " · 盾 " + Math.ceil(G.shield || 0) : "";
    setText(els.hpHud, Math.ceil(p.hp) + " / " + p.maxHp + shieldTxt);
    setText(els.xpHud, Math.floor(G.xp) + " / " + G.xpNeed);
    if (els.hudDev) els.hudDev.hidden = !devMode;
    var combo = G.combo || 0;
    if (els.comboChip) {
      els.comboChip.hidden = combo < 2;
      setText(els.comboChip, "连击 ×" + combo);
      els.comboChip.classList.toggle("is-hot", combo >= 10);
      els.comboChip.style.setProperty("--combo-pulse", (G.comboPulse || 0).toFixed(2));
    }
    if (els.supplyChip) {
      setText(els.supplyChip, G.crate ? "空投待拾取" : "空投 " + Math.max(0, Math.ceil(G.crateCd)) + "s");
      els.supplyChip.classList.toggle("is-hot", !!G.crate);
    }
    if (els.bountyChip) {
      var bountyText = G.bounty
        ? "悬赏 " + Math.max(0, Math.ceil(clamp(G.bounty.hp / Math.max(1, G.bounty.maxHp), 0, 1) * 100)) + "%"
        : "悬赏 " + Math.max(0, Math.ceil(G.bountyCd)) + "s";
      setText(els.bountyChip, bountyText);
      els.bountyChip.classList.toggle("is-hot", !!G.bounty);
    }
    if (els.relicChip) {
      var rn = G.relicCount || 0;
      els.relicChip.hidden = rn < 1;
      setText(els.relicChip, rn > 0 ? "遗物 " + rn + " · " + G.relicLast : "遗物 0");
      els.relicChip.classList.toggle("is-hot", !!G.relic);
    }
    var dashReady = G.dashCd <= 0 && G.dashT <= 0;
    if (els.dashBar) els.dashBar.style.width = (G.dashCdMax > 0 ? clamp(1 - G.dashCd / G.dashCdMax, 0, 1) * 100 : 100).toFixed(1) + "%";
    if (els.dashLabel) setText(els.dashLabel, dashReady ? "就绪" : (G.dashT > 0 ? "冲刺中" : G.dashCd.toFixed(1) + "s"));
    if (els.dashBtn) {
      els.dashBtn.disabled = !dashReady;
      els.dashBtn.classList.toggle("is-ready", dashReady);
      els.dashBtn.setAttribute("aria-label", dashReady ? "潮涌冲刺" : (G.dashT > 0 ? "潮涌冲刺中" : "潮涌冲刺冷却中"));
    }
    var b = G.boss;
    if (b && b.active) {
      els.bossBox.hidden = false;
      setText(els.bossName, b.name + (b.shield > 0 ? " · 护盾 " + b.shield.toFixed(1) + "s" : "") + " · " + Math.ceil(b.hp) + " / " + b.maxHp);
      if (els.bossBar) els.bossBar.style.width = clamp((b.hp / b.maxHp) * 100, 0, 100).toFixed(1) + "%";
    } else if (els.bossBox) {
      els.bossBox.hidden = true;
    }
  }

  /* ---------------- 绘制 ---------------- */
  var PARTICLE_COLORS = ["#7dd3fc", "#38bdf8", "#fbbf24", "#fb7185"];

  function drawSeaBubbles(w, h, T, strength) {
    if (!w || !h || reducedMotion || liteMode === 1) return;
    var count = 12;
    ctx.save();
    ctx.lineWidth = 1;
    for (var i = 0; i < count; i++) {
      var r = 2.2 + (i % 4) * 1.55;
      var speed = 12 + (i % 5) * 4.5;
      var y = h + 28 - ((T * speed + i * 97) % (h + 86));
      var x = ((i * 173.3 + T * (3.5 + (i % 3) * 1.6)) % (w + 40)) - 20 + Math.sin(T * 0.65 + i * 1.9) * (8 + (i % 4) * 4);
      var fade = y < 64 ? Math.max(0, y / 64) : 1;
      var a = (0.11 + (i % 3) * 0.035) * strength * fade;
      ctx.fillStyle = DP.p2 + ((a * 0.28).toFixed(3)) + ")";
      ctx.strokeStyle = DP.p1 + a.toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = "rgba(224,242,254," + ((a * 0.95).toFixed(3)) + ")";
      ctx.beginPath(); ctx.arc(x - r * 0.28, y - r * 0.28, Math.max(0.7, r * 0.42), Math.PI * 0.9, Math.PI * 1.45); ctx.stroke();
    }
    ctx.restore();
  }

  function drawAmbient() {
    var w = viewW, h = viewH;
    if (!w || !h) return;
    setDepthPalette();
    ctx.clearRect(0, 0, w, h);
    var T = (G && G.ambientT) || 0;
    ctx.save();
    ctx.strokeStyle = DP.p1 + "0.055)";
    ctx.lineWidth = 1;
    var spacing = 140;
    var ox = (T * 8) % spacing;
    for (var x = -ox; x < w; x += spacing) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (var y = 0; y < h; y += spacing) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    if (!reducedMotion && liteMode !== 1) {
      for (var i = 0; i < 16; i++) {
        var bx = (Math.sin(i * 12.9898 + T * 0.12) * 0.5 + 0.5) * w;
        var by = (Math.cos(i * 7.233 + T * 0.17) * 0.5 + 0.5) * h;
        var r = 2 + (i % 4);
        ctx.fillStyle = i % 3 === 0 ? DP.p1 + "0.18)" : DP.p2 + "0.10)";
        ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill();
      }
      drawSeaBubbles(w, h, T, 1.25);
    }
    ctx.restore();
  }

  function drawBackground(ox, oy, camX, camY) {
    var w = viewW, h = viewH;
    var T = G.ambientT || 0;
    ctx.save();
    ctx.strokeStyle = DP.p1 + "0.065)";
    ctx.lineWidth = 1;
    var spacing = 140;
    var startX = Math.floor((camX - w / 2) / spacing) * spacing;
    for (var gx = startX; gx <= camX + w / 2 + spacing; gx += spacing) {
      var sx = gx + ox;
      ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, h); ctx.stroke();
    }
    var startY = Math.floor((camY - h / 2) / spacing) * spacing;
    for (var gy = startY; gy <= camY + h / 2 + spacing; gy += spacing) {
      var sy = gy + oy;
      ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(w, sy); ctx.stroke();
    }
    ctx.strokeStyle = DP.p1 + "0.22)";
    ctx.lineWidth = 2;
    ctx.strokeRect(-ARENA + ox, -ARENA + oy, ARENA * 2, ARENA * 2);
    if (!G.reduced) {
      var beamCount = liteMode === 1 ? 2 : 4;
      for (var bi = 0; bi < beamCount; bi++) {
        var bx0 = w * (0.12 + bi * 0.24) + Math.sin(T * 0.22 + bi * 1.7) * 34;
        var bw0 = 38 + (bi % 2) * 22;
        var beam = ctx.createLinearGradient(bx0, 0, bx0 + 180, h);
        beam.addColorStop(0, DP.p1 + "0.085)");
        beam.addColorStop(0.6, DP.p2 + "0.025)");
        beam.addColorStop(1, DP.p2 + "0)");
        ctx.fillStyle = beam;
        ctx.beginPath();
        ctx.moveTo(bx0 - bw0 * 0.4, 0);
        ctx.lineTo(bx0 + bw0 * 0.5, 0);
        ctx.lineTo(bx0 + bw0 * 1.8 + 180, h);
        ctx.lineTo(bx0 + bw0 * 0.5 + 180, h);
        ctx.closePath();
        ctx.fill();
      }
      for (var i = 0; i < 14; i++) {
        var bx = (Math.sin(i * 12.9898 + T * 0.16) * 0.5 + 0.5) * w;
        var by = (Math.cos(i * 7.233 + T * 0.21) * 0.5 + 0.5) * h;
        var r = 2 + (i % 4);
        ctx.fillStyle = i % 3 === 0 ? DP.p1 + "0.13)" : DP.p2 + "0.07)";
        ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill();
      }
      drawSeaBubbles(w, h, T, 1);
    }
    ctx.restore();
  }

  function cellRand(cx, cy, k) {
    var v = Math.sin(cx * 127.1 + cy * 311.7 + k * 74.7) * 43758.5453;
    return v - Math.floor(v);
  }
  // 海床剪影：启动时预渲染几种海带 / 礁石 / 珊瑚，运行时按 240px 格子确定性摆放，只画可见格子
  var SEABED_SPR = { kelp: [], rock: [], coral: [] };
  function buildSeabedSprites() {
    if (typeof document === "undefined" || !document.createElement) return;
    var mk = function (w, h) {
      var c = document.createElement("canvas");
      c.width = w; c.height = h;
      var g = c.getContext("2d");
      return g ? { c: c, g: g } : null;
    };
    var kelpH = [46, 62, 78, 54];
    for (var i = 0; i < 4; i++) {
      for (var f = 0; f < 2; f++) {
        var k = mk(48, 96);
        if (!k) return;
        var lean = f === 0 ? -7 : 7;
        var h = kelpH[i];
        k.g.strokeStyle = "#031422";
        k.g.lineWidth = 5;
        k.g.lineCap = "round";
        for (var s = 0; s < 2; s++) {
          var x0 = 18 + s * 10;
          k.g.beginPath();
          k.g.moveTo(x0, 92);
          k.g.quadraticCurveTo(x0 + lean * 0.5, 92 - h * 0.5, x0 + lean, 92 - h + s * 10);
          k.g.stroke();
        }
        SEABED_SPR.kelp.push({ c: k.c, w: 48, h: 96, ax: 24, ay: 92 });
      }
    }
    var rockW = [44, 58, 72];
    for (var r = 0; r < 3; r++) {
      var rk = mk(96, 48);
      if (!rk) return;
      rk.g.fillStyle = "#031220";
      rk.g.beginPath();
      rk.g.ellipse(48, 30, rockW[r] / 2, rockW[r] * 0.23, 0, 0, Math.PI * 2);
      rk.g.fill();
      SEABED_SPR.rock.push({ c: rk.c, w: 96, h: 48, ax: 48, ay: 30 });
    }
    for (var q = 0; q < 3; q++) {
      var co = mk(64, 64);
      if (!co) return;
      co.g.strokeStyle = "#041a28";
      co.g.lineWidth = 3;
      co.g.lineCap = "round";
      for (var b = 0; b < 3; b++) {
        var ba = -Math.PI / 2 + (b - 1) * (0.45 + q * 0.08);
        co.g.beginPath();
        co.g.moveTo(32, 58);
        co.g.lineTo(32 + Math.cos(ba) * (18 + q * 3), 58 + Math.sin(ba) * (18 + q * 3));
        co.g.stroke();
      }
      SEABED_SPR.coral.push({ c: co.c, w: 64, h: 64, ax: 32, ay: 58 });
    }
  }
  var SEABED_CELLS = {};
  function drawSeabed(ox, oy, camX, camY) {
    if (liteMode === 2 || !SEABED_SPR.kelp.length) return;
    var CELL = 240;
    var T = G.ambientT || 0;
    var x0 = Math.floor((camX - viewW / 2) / CELL) - 1;
    var x1 = Math.floor((camX + viewW / 2) / CELL) + 1;
    var y0 = Math.floor((camY - viewH / 2) / CELL) - 1;
    var y1 = Math.floor((camY + viewH / 2) / CELL) + 1;
    ctx.save();
    ctx.globalAlpha = 0.42;
    for (var cy = y0; cy <= y1; cy++) {
      for (var cx = x0; cx <= x1; cx++) {
        if (cx < -12 || cx > 12 || cy < -12 || cy > 12) continue;
        var key = cx * 64 + cy;
        var d = SEABED_CELLS[key];
        if (!d) {
          var kind = cellRand(cx, cy, 3);
          d = SEABED_CELLS[key] = {
            x: cx * CELL + cellRand(cx, cy, 1) * 190,
            y: cy * CELL + cellRand(cx, cy, 2) * 190,
            kelp: kind < 0.42 ? Math.floor(cellRand(cx, cy, 4) * 4) * 2 : -1,
            other: kind < 0.42 ? null : (kind < 0.72 ? SEABED_SPR.rock[Math.floor(cellRand(cx, cy, 5) * 3)] : SEABED_SPR.coral[Math.floor(cellRand(cx, cy, 6) * 3)])
          };
        }
        var sp = d.other || SEABED_SPR.kelp[d.kelp + (G.reduced ? 0 : (Math.sin(T * 0.9 + d.x * 0.02) > 0 ? 1 : 0))];
        if (sp) ctx.drawImage(sp.c, Math.round(d.x + ox - sp.ax), Math.round(d.y + oy - sp.ay));
      }
    }
    ctx.restore();
  }
  function drawRelic(ox, oy) {
    var c = G.relic;
    if (!c) return;
    var x = c.x + ox, y = c.y + oy;
    if (x < -80 || x > viewW + 80 || y < -80 || y > viewH + 80) return;
    var T = (G.ambientT || 0) + G.time;
    var bob = G.reduced ? 0 : Math.sin(T * 2.6) * 3;
    var blink = c.life < 6 && !G.reduced && Math.floor(T * 6) % 2 === 0;
    if (blink) return;
    ctx.save();
    var rr = 24 + (G.reduced ? 0 : Math.sin(T * 3.4) * 3);
    ctx.strokeStyle = "rgba(125,211,252,0.7)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "rgba(8,32,52,0.9)";
    ctx.beginPath();
    ctx.moveTo(x, y - 16 + bob); ctx.lineTo(x + 14, y + bob); ctx.lineTo(x, y + 16 + bob); ctx.lineTo(x - 14, y + bob);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#fde68a";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = "#fde68a";
    ctx.beginPath(); ctx.arc(x, y + bob, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function drawZones(ox, oy) {
    var arr = P.zones.active;
    for (var i = 0; i < arr.length; i++) {
      var z = arr[i];
      if (!z.active) continue;
      var a = clamp(z.life / 2, 0, 1);
      ctx.fillStyle = "rgba(56,189,248," + (0.14 + a * 0.12).toFixed(3) + ")";
      ctx.beginPath(); ctx.arc(z.x + ox, z.y + oy, z.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(125,211,252,0.38)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  function drawGems(ox, oy) {
    var arr = P.gems.active;
    for (var i = 0; i < arr.length; i++) {
      var g = arr[i];
      if (!g.active) continue;
      var x = g.x + ox, y = g.y + oy;
      var r = g.value >= 5 ? 6 : 4;
      ctx.fillStyle = g.value >= 5 ? "#fbbf24" : "#86efac";
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawCrate(ox, oy) {
    var c = G.crate;
    if (!c) return;
    var x = c.x + ox, y = c.y + oy;
    if (x < -80 || x > viewW + 80 || y < -80 || y > viewH + 80) return;
    var T = (G.ambientT || 0) + G.time;
    var bob = G.reduced ? 0 : Math.sin(T * 3.2) * 3;
    var by = y + bob;
    ctx.save();
    var rr = 25 + (G.reduced ? 0 : Math.sin(T * 4) * 4);
    ctx.strokeStyle = "rgba(251,191,36,0.55)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, rr, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.moveTo(x, y - 34 + bob);
    ctx.lineTo(x - 8, y - 46 + bob);
    ctx.lineTo(x + 8, y - 46 + bob);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(x - 15, by - 12, 30, 24);
    ctx.fillStyle = "#78350f";
    ctx.fillRect(x - 15, by - 3, 30, 6);
    ctx.fillRect(x - 3, by - 12, 6, 24);
    ctx.fillStyle = "#fef3c7";
    ctx.fillRect(x - 11, by - 9, 5, 5);
    ctx.restore();
  }

  function drawEnemies(ox, oy) {
    var arr = P.enemies.active;
    for (var i = 0; i < arr.length; i++) {
      var e = arr[i];
      if (!e.active) continue;
      var x = e.x + ox, y = e.y + oy;
      var r = e.r;
      if (x < -80 || x > viewW + 80 || y < -80 || y > viewH + 80) continue;
      var flash = e.hitFlash > 0;
      if (!G.reduced) {
        ctx.fillStyle = "rgba(0,8,18,0.38)";
        ctx.beginPath(); ctx.ellipse(x, y + r * 0.85, r * 1.05, r * 0.38, 0, 0, Math.PI * 2); ctx.fill();
      }
      var sprSet = ENEMY_SPR[e.type];
      if (sprSet && sprSet.frames[0]) {
        var sframe = G.reduced ? 0 : (Math.floor((G.ambientT + G.time) * 5 + e.x * 0.013) & 1);
        var simg = flash ? sprSet.flash[sframe] : (e.elite ? sprSet.elite[sframe] : sprSet.frames[sframe]);
        var ssize = r * 2.5;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(simg, Math.round(x - ssize / 2), Math.round(y - ssize / 2), Math.round(ssize), Math.round(ssize));
      } else if (e.type === "bug") {
        ctx.fillStyle = flash ? "#fff" : (e.elite ? "#fbbf24" : "#fb7185");
        ctx.fillRect(x - r, y - r * 0.75, r * 2, r * 1.5);
        ctx.fillStyle = e.elite ? "#7c2d12" : "#450a0a";
        ctx.fillRect(x - r * 0.65, y - r * 0.25, r * 0.45, r * 0.45);
        ctx.fillRect(x + r * 0.2, y - r * 0.25, r * 0.45, r * 0.45);
        ctx.fillRect(x - r * 0.8, y + r * 0.55, r * 0.45, r * 0.35);
        ctx.fillRect(x + r * 0.35, y + r * 0.55, r * 0.45, r * 0.35);
      } else if (e.type === "popup") {
        ctx.fillStyle = flash ? "#fff" : (e.elite ? "#fde68a" : "#f59e0b");
        ctx.fillRect(x - r, y - r, r * 2, r * 1.9);
        ctx.fillStyle = "#7c2d12";
        ctx.fillRect(x - r, y - r, r * 2, r * 0.55);
        ctx.fillStyle = flash ? "#fff" : "#fef3c7";
        ctx.fillRect(x - r * 0.72, y - r * 0.15, r * 1.44, r * 0.55);
        ctx.fillStyle = "#b45309";
        ctx.fillRect(x - r * 0.45, y + r * 0.65, r * 0.9, r * 0.22);
      } else if (e.type === "notFound") {
        ctx.fillStyle = flash ? "#fff" : (e.elite ? "#fde68a" : "#c084fc");
        ctx.beginPath();
        ctx.moveTo(x, y - r);
        ctx.lineTo(x + r, y);
        ctx.lineTo(x, y + r);
        ctx.lineTo(x - r, y);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = "#2e1065";
        ctx.fillRect(x - r * 0.5, y - r * 0.25, r * 0.3, r * 0.3);
        ctx.fillRect(x + r * 0.2, y - r * 0.25, r * 0.3, r * 0.3);
        ctx.fillStyle = "#ede9fe";
        ctx.fillRect(x - r * 0.45, y + r * 0.28, r * 0.9, r * 0.18);
      } else if (e.type === "worm") {
        var wob = G.reduced ? 0 : Math.sin((G.ambientT + G.time) * 6 + e.x * 0.03) * 0.35;
        ctx.fillStyle = flash ? "#fff" : (e.elite ? "#fbbf24" : "#2dd4bf");
        ctx.beginPath(); ctx.ellipse(x, y, r * 1.2, r * 0.72, wob, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#042f2e";
        ctx.beginPath(); ctx.arc(x + r * 0.45, y - r * 0.15, r * 0.18, 0, Math.PI * 2); ctx.fill();
        ctx.fillRect(x - r * 0.7, y + r * 0.25, r * 0.9, r * 0.14);
      } else {
        ctx.fillStyle = flash ? "#fff" : (e.elite ? "#fbbf24" : "#f97316");
        ctx.fillRect(x - r, y - r * 0.85, r * 2, r * 1.7);
        ctx.fillStyle = "#431407";
        ctx.fillRect(x - r * 0.75, y - r * 0.25, r * 0.5, r * 0.5);
        ctx.fillRect(x + r * 0.25, y - r * 0.25, r * 0.5, r * 0.5);
        ctx.fillStyle = "#fed7aa";
        ctx.fillRect(x - r * 0.15, y - r * 0.1, r * 0.3, r * 0.45);
        ctx.fillStyle = "#7c2d12";
        ctx.fillRect(x - r * 0.7, y + r * 0.5, r * 0.5, r * 0.3);
        ctx.fillRect(x + r * 0.2, y + r * 0.5, r * 0.5, r * 0.3);
      }
      if (e.maxHp > 0 && (e.hp < e.maxHp || e.elite)) {
        var bw = Math.max(18, r * 2.1);
        ctx.fillStyle = "rgba(2,9,18,0.8)";
        ctx.fillRect(x - bw / 2, y - r - 8, bw, 3);
        ctx.fillStyle = e.elite ? "#fbbf24" : "#fb7185";
        ctx.fillRect(x - bw / 2, y - r - 8, bw * clamp(e.hp / e.maxHp, 0, 1), 3);
      }
      if (e.bounty) {
        var bt = (G.ambientT || 0) + G.time;
        ctx.strokeStyle = "rgba(251,191,36,0.9)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, r + 8 + (G.reduced ? 0 : Math.sin(bt * 5 + e.x * 0.01) * 2), 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#fbbf24";
        ctx.beginPath();
        ctx.moveTo(x, y - r - 22);
        ctx.lineTo(x - 6, y - r - 31);
        ctx.lineTo(x + 6, y - r - 31);
        ctx.closePath(); ctx.fill();
      }
    }
  }

  function drawBoss(ox, oy) {
    var b = G.boss;
    if (!b.active) return;
    var x = b.x + ox, y = b.y + oy;
    var r = b.r;
    var colors = b.index === 0 ? ["#c084fc", "#4c1d95"] : b.index === 1 ? ["#fbbf24", "#7c2d12"] : b.index === 2 ? ["#fb7185", "#450a0a"] : ["#2dd4bf", "#134e4a"];
    if (!G.reduced) {
      ctx.fillStyle = "rgba(0,8,18,0.45)";
      ctx.beginPath(); ctx.ellipse(x, y + r * 0.95, r * 1.25, r * 0.42, 0, 0, Math.PI * 2); ctx.fill();
      var aura = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 1.75);
      aura.addColorStop(0, colors[0] + "33");
      aura.addColorStop(1, colors[0] + "00");
      ctx.fillStyle = aura;
      ctx.beginPath(); ctx.arc(x, y, r * 1.75, 0, Math.PI * 2); ctx.fill();
    }
    if (b.hitFlash > 0) ctx.fillStyle = "#fff";
    else ctx.fillStyle = colors[0];
    ctx.fillRect(x - r, y - r * 0.85, r * 2, r * 1.7);
    ctx.fillStyle = colors[1];
    ctx.fillRect(x - r, y - r, r * 0.45, r * 1.9);
    ctx.fillRect(x + r * 0.55, y - r, r * 0.45, r * 1.9);
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(x - r * 0.55, y - r * 0.25, r * 0.32, r * 0.32);
    ctx.fillRect(x + r * 0.23, y - r * 0.25, r * 0.32, r * 0.32);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(x - r * 0.48, y - r * 0.18, r * 0.16, r * 0.16);
    ctx.fillRect(x + r * 0.3, y - r * 0.18, r * 0.16, r * 0.16);
    ctx.fillStyle = colors[1];
    ctx.fillRect(x - r * 0.3, y + r * 0.25, r * 0.6, r * 0.16);
    if (b.shield > 0) {
      ctx.strokeStyle = "rgba(125,211,252,0.75)";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, r + 10 + Math.sin(b.t * 8) * 2, 0, Math.PI * 2); ctx.stroke();
    }
    if (b.index === 2) {
      ctx.fillStyle = "#fde68a";
      ctx.fillRect(x - r * 0.4, y - r * 1.25, r * 0.8, r * 0.28);
      ctx.fillRect(x - r * 0.22, y - r * 1.45, r * 0.44, r * 0.24);
    } else if (b.index === 3) {
      ctx.strokeStyle = "rgba(45,212,191,0.8)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (var d3 = 0; d3 < 4; d3++) {
        var da3 = b.t * 1.4 + (d3 * Math.PI) / 2;
        var dx3 = x + Math.cos(da3) * (r + 16);
        var dy3 = y + Math.sin(da3) * (r + 16);
        if (d3 === 0) ctx.moveTo(dx3, dy3); else ctx.lineTo(dx3, dy3);
      }
      ctx.closePath(); ctx.stroke();
    }
  }

  function drawPlayer(ox, oy) {
    var p = G.player;
    var x = p.x + ox, y = p.y + oy;
    var blink = p.iframes > 0 && Math.floor((G.ambientT + G.time) * 20) % 2 === 0;
    var bob = G.reduced ? 0 : Math.sin((G.ambientT + G.time) * 4) * 1.5;
    ctx.save();
    if (!G.reduced) {
      ctx.fillStyle = "rgba(0,8,18,0.42)";
      ctx.beginPath(); ctx.ellipse(x, y + 16, 18 + (G.dashT > 0 ? 7 : 0), 6, 0, 0, Math.PI * 2); ctx.fill();
    }
    var combo = G.combo || 0;
    if (combo >= 10 && !G.reduced) {
      var ring = 0.35 + Math.min(0.4, combo * 0.004) + (G.comboPulse || 0) * 0.2;
      ctx.strokeStyle = "rgba(251,191,36," + ring.toFixed(3) + ")";
      ctx.lineWidth = 2 + Math.min(2, combo * 0.015);
      ctx.beginPath(); ctx.arc(x, y, 28 + (G.comboPulse || 0) * 5, 0, Math.PI * 2); ctx.stroke();
    }
    if ((G.shield || 0) > 0.5) {
      ctx.strokeStyle = "rgba(94,234,212,0.72)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, 30, 0, Math.PI * 2); ctx.stroke();
    }
    if (devMode) {
      ctx.save();
      ctx.strokeStyle = "rgba(251,191,36,0.6)";
      ctx.lineWidth = 1.5;
      if (ctx.setLineDash) ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.arc(x, y, 36, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    if (G.dashT > 0 && !G.reduced) {
      for (var di = 1; di <= 3; di++) {
        ctx.globalAlpha = 0.16 / di;
        ctx.fillStyle = "#7dd3fc";
        ctx.beginPath();
        ctx.ellipse(x - G.dashDirX * di * 15, y - G.dashDirY * di * 15 + bob, 22, 12, Math.atan2(G.dashDirY, G.dashDirX), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    if (blink) ctx.globalAlpha = 0.45;
    if (deepyReady) {
      ctx.imageSmoothingEnabled = false;
      var cid = G.charId;
      var iw = cid === "xiaochao" ? 42 : 48, ih = cid === "xiaochao" ? 30 : 34;
      if (p.dirX < -0.15) { ctx.translate(x, 0); ctx.scale(-1, 1); ctx.translate(-x, 0); }
      if (cid === "ghost") ctx.globalAlpha *= 0.66;
      ctx.drawImage(deepyImg, x - iw / 2, y - ih / 2 + bob, iw, ih);
      if (cid === "mech") {
        ctx.fillStyle = "rgba(148,163,184,0.42)";
        ctx.fillRect(x - 19, y - 13 + bob, 38, 26);
        ctx.fillStyle = "#f59e0b";
        ctx.fillRect(x + 8, y - 24 + bob, 3, 10);
        ctx.fillStyle = "#fde68a";
        ctx.fillRect(x + 7, y - 27 + bob, 5, 4);
      } else if (cid === "aurora") {
        ctx.strokeStyle = "rgba(167,139,250,0.85)";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x - 16, y + 4 + bob); ctx.lineTo(x + 20, y - 20 + bob); ctx.stroke();
      } else if (cid === "shard") {
        ctx.fillStyle = "#67e8f9";
        for (var si = 0; si < 3; si++) ctx.fillRect(x - 18 + si * 7, y - 22 + bob + si * 2, 4, 9);
      } else if (cid === "xiaochao") {
        ctx.fillStyle = "#fb7185";
        ctx.fillRect(x - 22, y + 2 + bob, 12, 4);
        ctx.fillRect(x - 26, y + 5 + bob, 8, 3);
      }
    } else {
      var px = x - 20, py = y - 13 + bob;
      ctx.fillStyle = "#7dd3fc";
      ctx.fillRect(px + 8, py + 6, 26, 18);
      ctx.fillRect(px + 3, py + 11, 8, 9);
      ctx.fillRect(px, py + 14, 5, 5);
      ctx.fillStyle = "#0ea5e9";
      ctx.fillRect(px + 10, py + 21, 16, 4);
      ctx.fillStyle = "#04111f";
      ctx.fillRect(px + 25, py + 10, 4, 4);
      ctx.fillStyle = "#f0f9ff";
      ctx.fillRect(px + 11, py + 8, 4, 4);
    }
    ctx.restore();
    if (p.iframes > 0) {
      ctx.strokeStyle = "rgba(125,211,252,0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(x, y, 24, 0, Math.PI * 2); ctx.stroke();
    }
  }

  function drawPBullets(ox, oy) {
    var arr = P.pBullets.active;
    for (var i = 0; i < arr.length; i++) {
      var b = arr[i];
      if (!b.active) continue;
      var x = b.x + ox, y = b.y + oy;
      if (b.kind === "mine") {
        var pulse = 1 + Math.sin((G.ambientT + G.time) * 16) * 0.15;
        ctx.strokeStyle = b.evolved ? "#fbbf24" : "#7dd3fc";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x, y, b.r * pulse, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = "rgba(4,17,31,0.7)";
        ctx.beginPath(); ctx.arc(x, y, b.r - 2, 0, Math.PI * 2); ctx.fill();
      } else if (b.kind === "boomerang") {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate((G.ambientT + G.time) * 9 * (b.returning ? -1 : 1));
        ctx.fillStyle = b.evolved ? "#fbbf24" : "#7dd3fc";
        ctx.fillRect(-b.r, -3, b.r * 2, 6);
        ctx.fillRect(-b.r, -3, 6, b.r * 1.6);
        ctx.restore();
      } else if (b.kind === "sonar") {
        ctx.fillStyle = b.evolved ? "#bae6fd" : "#38bdf8";
        ctx.beginPath(); ctx.ellipse(x, y, b.r + 2, b.r - 1, Math.atan2(b.vy, b.vx), 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#04111f";
        ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
      } else if (b.kind === "lance") {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(b.vy, b.vx));
        ctx.fillStyle = b.evolved ? "#fbbf24" : "#a5f3fc";
        ctx.fillRect(-b.r * 3.2, -b.r * 0.5, b.r * 6.4, b.r);
        ctx.fillStyle = "rgba(255,255,255,0.82)";
        ctx.fillRect(-b.r * 2, -1.2, b.r * 4, 2.4);
        ctx.restore();
      } else if (b.kind === "shard") {
        ctx.fillStyle = b.evolved ? "#fde68a" : "#5eead4";
        ctx.beginPath();
        ctx.moveTo(x, y - b.r);
        ctx.lineTo(x + b.r * 0.7, y);
        ctx.lineTo(x, y + b.r);
        ctx.lineTo(x - b.r * 0.7, y);
        ctx.closePath(); ctx.fill();
      } else {
        ctx.fillStyle = b.evolved ? "#fbbf24" : "#7dd3fc";
        ctx.beginPath(); ctx.arc(x, y, b.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.7)";
        ctx.beginPath(); ctx.arc(x - 1, y - 1, b.r * 0.35, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  function drawEBullets(ox, oy) {
    var arr = P.eBullets.active;
    for (var i = 0; i < arr.length; i++) {
      var b = arr[i];
      if (!b.active) continue;
      var x = b.x + ox, y = b.y + oy;
      ctx.fillStyle = "#fb7185";
      ctx.beginPath(); ctx.arc(x, y, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(251,113,133,0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x, y, b.r + 2.5, 0, Math.PI * 2); ctx.stroke();
    }
  }

  function drawParticles(ox, oy) {
    var arr = P.particles.active;
    for (var i = 0; i < arr.length; i++) {
      var pt = arr[i];
      if (!pt.active) continue;
      var a = pt.maxLife > 0 ? clamp(pt.life / pt.maxLife, 0, 1) : 1;
      ctx.globalAlpha = a;
      ctx.fillStyle = PARTICLE_COLORS[pt.color & 3] || "#7dd3fc";
      ctx.fillRect(pt.x + ox - pt.size / 2, pt.y + oy - pt.size / 2, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawJoystick() {
    if (!touch.active) return;
    var dx = touch.x - touch.sx;
    var dy = touch.y - touch.sy;
    var len = Math.sqrt(dx * dx + dy * dy);
    var max = 42;
    if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.strokeStyle = "#7dd3fc";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(touch.sx, touch.sy, 46, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "rgba(56,189,248,0.35)";
    ctx.beginPath(); ctx.arc(touch.sx + dx, touch.sy + dy, 20, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function draw() {
    if (!ctx || !viewW || !viewH) return;
    if (G.phase === "menu") { drawAmbient(); return; }
    ctx.clearRect(0, 0, viewW, viewH);
    var p = G.player;
    var camX = p.x;
    var camY = p.y;
    if (G.shake > 0 && !G.reduced) {
      camX += Math.sin(G.shakeTime * 55) * G.shake;
      camY += Math.cos(G.shakeTime * 47) * G.shake;
    }
    var ox = viewW / 2 - camX;
    var oy = viewH / 2 - camY;
    setDepthPalette();
    drawBackground(ox, oy, camX, camY);
    drawSeabed(ox, oy, camX, camY);
    drawZones(ox, oy);
    drawCrate(ox, oy);
    drawRelic(ox, oy);
    drawGems(ox, oy);
    drawEnemies(ox, oy);
    drawBoss(ox, oy);
    drawPlayer(ox, oy);
    drawPBullets(ox, oy);
    drawEBullets(ox, oy);
    drawParticles(ox, oy);
    drawJoystick();
    if (!G.reduced && p.maxHp > 0 && p.hp / p.maxHp < 0.3) {
      var low = clamp(1 - (p.hp / p.maxHp) / 0.3, 0, 1);
      var pulse = 0.16 + Math.sin((G.ambientT + G.time) * 5) * 0.05;
      var edge = ctx.createRadialGradient(viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.28, viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.7);
      edge.addColorStop(0, "rgba(251,113,133,0)");
      edge.addColorStop(0.72, "rgba(251,113,133,0)");
      edge.addColorStop(1, "rgba(251,113,133," + ((pulse + low * 0.16)).toFixed(3) + ")");
      ctx.fillStyle = edge;
      ctx.fillRect(0, 0, viewW, viewH);
    }
  }

  /* ---------------- 动画循环 ---------------- */
  function frame(ts) {
    if (!lastTs) lastTs = ts;
    var dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (dt > 0.1) dt = 0.1;
    if (dt < 0) dt = 0;
    G.ambientT = (G.ambientT || 0) + dt;
    if (G.phase === "playing") {
      acc += dt;
      var steps = 0;
      while (acc >= STEP && steps < 5 && G.phase === "playing") {
        simulate(STEP);
        acc -= STEP;
        steps++;
      }
      if (acc > STEP) acc = 0;
    } else {
      acc = 0;
    }
    draw();
    if (G.phase !== "menu") updateHud(false);
    window.requestAnimationFrame(frame);
  }

  /* ---------------- 交互 ---------------- */
  function updatePauseSummary() {
    if (els.pauseSummary) setText(els.pauseSummary, "第 " + formatTime(G.time) + " · Lv." + G.level + " · 击杀 " + G.kills);
  }

  function onClick(event) {
    var target = event.target;
    if (!target || !target.closest) return;
    var devAct = target.closest("[data-dev-action]");
    if (devAct) {
      handleDevAction(devAct.getAttribute("data-dev-action"));
      return;
    }
    if (target.closest("[data-sound-toggle]")) return;

    var cardBtn = target.closest("[data-card-index]");
    if (cardBtn && els.levelup && !els.levelup.hidden) {
      chooseCard(parseInt(cardBtn.getAttribute("data-card-index"), 10));
      return;
    }

    var buyChar = target.closest("[data-buy-char]");
    if (buyChar) {
      var cid = buyChar.getAttribute("data-buy-char");
      var ccfg = CHAR_BY_ID[cid];
      if (!ccfg) return;
      if (save.unlocked.chars.indexOf(cid) >= 0) return;
      if (save.crystals < ccfg.price) { showToast("结晶不足，还差 " + (ccfg.price - save.crystals)); sound("locked", { volume: 0.22 }); return; }
      save.crystals -= ccfg.price;
      save.unlocked.chars.push(cid);
      ui.charId = cid;
      writeSave();
      renderMenu();
      showToast("已解锁 " + ccfg.name);
      sound("view", { volume: 0.25 });
      return;
    }

    var buyDiff = target.closest("[data-buy-diff]");
    if (buyDiff) {
      var didx = parseInt(buyDiff.getAttribute("data-buy-diff"), 10);
      var dcfg = DIFFS[didx];
      if (!dcfg) return;
      if (save.unlocked.difficulties.indexOf(didx) >= 0) return;
      if (save.crystals < dcfg.price) { showToast("结晶不足，还差 " + (dcfg.price - save.crystals)); sound("locked", { volume: 0.22 }); return; }
      save.crystals -= dcfg.price;
      save.unlocked.difficulties.push(didx);
      ui.diff = didx;
      writeSave();
      renderMenu();
      showToast("已解锁难度 " + dcfg.name);
      sound("view", { volume: 0.25 });
      return;
    }

    var buyWeapon = target.closest("[data-buy-weapon]");
    if (buyWeapon) {
      var wid = buyWeapon.getAttribute("data-buy-weapon");
      var wcfg = WEAPONS[wid];
      if (!wcfg) return;
      if (save.unlocked.weapons.indexOf(wid) >= 0) return;
      if (save.crystals < wcfg.price) { showToast("结晶不足，还差 " + (wcfg.price - save.crystals)); sound("locked", { volume: 0.22 }); return; }
      save.crystals -= wcfg.price;
      save.unlocked.weapons.push(wid);
      writeSave();
      renderMenu();
      showToast("已解锁武器 " + wcfg.name);
      sound("view", { volume: 0.25 });
      return;
    }

    var buyUp = target.closest("[data-buy-upgrade]");
    if (buyUp) {
      var uid = buyUp.getAttribute("data-buy-upgrade");
      var ucfg = null;
      for (var i = 0; i < UPGRADES.length; i++) if (UPGRADES[i].id === uid) ucfg = UPGRADES[i];
      if (!ucfg) return;
      var lv = save.upgrades[uid] || 0;
      if (lv >= 5) return;
      var cost = ucfg.costs[lv];
      if (save.crystals < cost) { showToast("结晶不足，还差 " + (cost - save.crystals)); sound("locked", { volume: 0.22 }); return; }
      save.crystals -= cost;
      save.upgrades[uid] = lv + 1;
      writeSave();
      renderMenu();
      showToast(ucfg.name + " 升到 Lv." + (lv + 1));
      sound("view", { volume: 0.25 });
      return;
    }

    var charCard = target.closest("[data-char]");
    if (charCard) {
      var selId = charCard.getAttribute("data-char");
      if (save.unlocked.chars.indexOf(selId) < 0) { showToast("先解锁这个角色"); return; }
      ui.charId = selId;
      renderMenu();
      sound("click", { volume: 0.18 });
      return;
    }

    var diffBtn = target.closest("[data-diff]");
    if (diffBtn) {
      var di = parseInt(diffBtn.getAttribute("data-diff"), 10);
      if (save.unlocked.difficulties.indexOf(di) >= 0) { ui.diff = di; renderMenu(); sound("click", { volume: 0.18 }); }
      return;
    }

    if (target.closest("[data-code-copy]")) {
      var code = bestCode();
      if (!code) { showToast("还没有可复制的最高分成绩码"); return; }
      copyText(code).then(function () { showToast("最佳成绩码已复制"); sound("view", { volume: 0.2 }); })
        .catch(function () { showToast("复制失败，请手动复制成绩码"); });
      return;
    }

    if (target.closest("[data-code-import]")) {
      importCode(els.codeInput ? els.codeInput.value : "");
      return;
    }

    if (target.closest("[data-copy-result]")) {
      if (!G.lastCode) return;
      copyText(G.lastCode).then(function () { setText(els.resultCode, "成绩码已复制到剪贴板。"); showToast("成绩码已复制"); })
        .catch(function () { setText(els.resultCode, "复制失败，请手动选择成绩码。"); });
      return;
    }

    var actionBtn = target.closest("[data-action]");
    if (!actionBtn) return;
    var action = actionBtn.getAttribute("data-action");
    if (action === "dash") {
      if (G.phase === "playing" && G.dashCd <= 0 && G.dashT <= 0) G.dashRequest = true;
      return;
    } else if (action === "layout") {
      if (window.HNYZ_PAD) window.HNYZ_PAD.toggle();
      return;
    } else if (action === "close-dev") {
      closeDevPanel();
      return;
    } else if (action === "start") {
      ensureUiSelection();
      startRun(false);
    } else if (action === "daily") {
      startRun(true);
    } else if (action === "pause") {
      if (G.phase === "playing") pauseGame();
      else if (G.phase === "paused") resumeGame();
    } else if (action === "resume") {
      resumeGame();
    } else if (action === "restart") {
      startRun(G.daily);
    } else if (action === "quit") {
      openMenu();
    } else if (action === "again") {
      startRun(G.daily);
    } else if (action === "menu") {
      openMenu();
    } else if (action === "export-save") {
      if (window.HNYZ_SAVE) {
        var saveCount = window.HNYZ_SAVE.download();
        var saveStatus = document.querySelector("[data-save-status]");
        if (saveStatus) saveStatus.textContent = "已导出 " + saveCount + " 个游戏的存档";
      }
    } else if (action === "import-save") {
      if (window.HNYZ_SAVE) window.HNYZ_SAVE.pickAndImport(document.querySelector("[data-save-status]"));
    } else if (action === "reset-save") {
      if (window.confirm("确定清空 Deepy 深海突围的本地存档吗？结晶、解锁和最高分都会重置。")) {
        try { window.localStorage.removeItem(SAVE_KEY); window.localStorage.removeItem(BROKEN_KEY); } catch (e) { /* 忽略 */ }
        save = defaultSave();
        saveBroken = false;
        ui = { charId: "deepy", diff: 0 };
        writeSave();
        renderMenu();
        showToast("存档已重置");
        sound("back", { volume: 0.25 });
      }
    }
  }

  function onKeyDown(event) {
    var t = event.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
    if (event.code === "F2" || event.key === "F2") {
      event.preventDefault();
      if (els.dev && !els.dev.hidden) closeDevPanel();
      else openDevPanel();
      return;
    }
    var key = (event.key || "").toLowerCase();
    if (!event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (handleCheatKey(key)) { event.preventDefault(); return; }
    }
    if (G.phase === "levelup") {
      if (key === "1" || key === "2" || key === "3") {
        event.preventDefault();
        chooseCard(parseInt(key, 10) - 1);
      }
      return;
    }
    if (G.phase === "playing") {
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].indexOf(key) >= 0) event.preventDefault();
      if ((key === " " || key === "shift") && !event.repeat && !keys[key]) G.dashRequest = true;
      keys[key] = true;
      if (key === "escape" || key === "p") { event.preventDefault(); pauseGame(); }
    } else if (G.phase === "paused") {
      if (key === "escape" || key === "p") { event.preventDefault(); resumeGame(); }
    } else if (G.phase === "result") {
      if (key === "r") startRun(G.daily);
      if (key === "escape") openMenu();
    }
  }

  function onKeyUp(event) {
    keys[(event.key || "").toLowerCase()] = false;
  }

  function pointerPos(event) {
    var rect = canvas.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function onPointerDown(event) {
    if (G.phase !== "playing") return;
    if (window.HNYZ_PAD && window.HNYZ_PAD.isEditing()) return;
    if (touch.active) return;
    var pos = pointerPos(event);
    touch.active = true;
    touch.id = event.pointerId;
    touch.sx = pos.x; touch.sy = pos.y;
    touch.x = pos.x; touch.y = pos.y;
    try { canvas.setPointerCapture(event.pointerId); } catch (e) { /* 忽略 */ }
    event.preventDefault();
  }
  function onPointerMove(event) {
    if (!touch.active || event.pointerId !== touch.id) return;
    var pos = pointerPos(event);
    touch.x = pos.x; touch.y = pos.y;
    event.preventDefault();
  }
  function onPointerUp(event) {
    if (!touch.active || event.pointerId !== touch.id) return;
    touch.active = false;
    touch.id = -1;
    try { canvas.releasePointerCapture(event.pointerId); } catch (e) { /* 忽略 */ }
    event.preventDefault();
  }

  /* ---------------- 初始化 ---------------- */
  function resize() {
    if (!stage || !canvas) return;
    var rect = stage.getBoundingClientRect();
    viewW = Math.max(1, Math.floor(rect.width));
    viewH = Math.max(1, Math.floor(rect.height));
    var cap = liteMode === 1 ? 1.5 : 2;
    dpr = Math.min(window.devicePixelRatio || 1, cap);
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    canvas.style.width = viewW + "px";
    canvas.style.height = viewH + "px";
    if (ctx) {
      try { ctx.setTransform(dpr, 0, 0, dpr, 0, 0); } catch (e) { /* 忽略 */ }
    }
  }

  function init() {
    buildEnemySprites();
    buildSeabedSprites();
    loadSave();
    try {
      var liteRaw = window.localStorage.getItem("hnyz:lite");
      if (liteRaw === "1" || liteRaw === "2") {
        liteMode = parseInt(liteRaw, 10);
        document.documentElement.dataset.lite = String(liteMode);
      }
    } catch (e) { /* 忽略 */ }
    reducedMotion = Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    cacheElements();
    resize();
    deepyImg = new Image();
    deepyImg.onload = function () { deepyReady = true; };
    deepyImg.onerror = function () { deepyReady = false; };
    deepyImg.src = "images/deepy/idle.webp";

    ensureUiSelection();
    renderMenu();
    els.menu.hidden = false;
    els.hud.hidden = true;
    els.levelup.hidden = true;
    els.pause.hidden = true;
    els.result.hidden = true;

    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("contextmenu", function (e) { e.preventDefault(); });

    document.addEventListener("visibilitychange", function () {
      if (document.hidden && G.phase === "playing") pauseGame();
    });
    window.addEventListener("blur", function () {
      if (G.phase === "playing") pauseGame();
    });
    window.addEventListener("resize", resize);
    if (window.HNYZ_PAD) {
      window.HNYZ_PAD.init({
        selector: '[data-action="dash"]',
        storageKey: "hnyz:surge-pad-layout:v1",
        zIndex: 3,
        onChange: function (editing) { if (editing) { touch.active = false; touch.id = -1; } }
      });
    }
    if (window.ResizeObserver) {
      try { new window.ResizeObserver(resize).observe(stage); } catch (e) { /* 忽略 */ }
    }

    if (saveBroken) {
      showToast("存档损坏，已备份到 :broken 并重置", 3200);
    }
    if (window.requestAnimationFrame) window.requestAnimationFrame(frame);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
