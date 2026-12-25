/* 细胞回廊：原创像素动作肉鸽（无依赖，独立于站点其他脚本） */
(function () {
  "use strict";

  if (document.documentElement.dataset.lite === "2") return;

  var W = 480;
  var H = 270;
  var GY = 232;
  var STEP = 1 / 60;
  var GRAV = 980;
  var SAVE_KEY = "hnyz:cells-save-v1";
  var MUTE_KEY = "hnyz:cells-muted";
  var TAU = Math.PI * 2;
  var BUFFER_TIME = 0.2;
  var PARRY_WINDOW = 0.18;
  var PARRY_CD = 0.9;
  var PARRY_INVULN = 0.28;
  var PARRY_HEAL = 3;
  var PARRY_RADIUS = 58;
  var BINDS_KEY = "hnyz:cells-binds-v1";
  var DEFAULT_BINDS = {
    left: ["KeyA", "ArrowLeft"], right: ["KeyD", "ArrowRight"], down: ["KeyS", "ArrowDown"],
    jump: ["Space"], attack: ["KeyJ"], roll: ["KeyK"], parry: ["KeyL"],
    skill: ["KeyU"], flask: ["KeyI"], interact: ["KeyO"]
  };
  var BIND_ACTIONS = [
    { id: "left", name: "向左移动", hint: "左手方向" },
    { id: "right", name: "向右移动", hint: "左手方向" },
    { id: "down", name: "下蹲 / 下平台", hint: "左手方向 + 跳跃" },
    { id: "jump", name: "跳跃 / 二段跳", hint: "右手动作" },
    { id: "attack", name: "攻击 / 连击", hint: "右手动作" },
    { id: "roll", name: "翻滚 / 空中翻滚", hint: "右手动作" },
    { id: "parry", name: "招架", hint: "右手动作" },
    { id: "skill", name: "脉冲技能", hint: "右手动作" },
    { id: "flask", name: "使用修复液", hint: "右手动作" },
    { id: "interact", name: "互动", hint: "右手动作" }
  ];
  var TOUCH_SLOTS = ["s0", "s1", "s2", "s3", "s4", "s5", "s6"];
  var TOUCH_POS = { s0: "右上肩键", s1: "右下肩键", s2: "右侧互动", s3: "右手 ▲", s4: "右手 ◀", s5: "右手 ▶", s6: "右手 ▼" };
  var DEFAULT_TOUCH = { skill: "s0", flask: "s1", interact: "s2", parry: "s3", attack: "s4", jump: "s5", roll: "s6" };
  var TOUCH_ACTIONS = ["skill", "flask", "interact", "parry", "attack", "jump", "roll"];
  var ACTION_SHORT = { jump: "跳跃", attack: "攻击", roll: "翻滚", parry: "招架", skill: "脉冲", flask: "修复", interact: "互动" };

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function approach(v, target, step) { return v < target ? Math.min(v + step, target) : Math.max(v - step, target); }
  function overlap(ax, ay, aw, ah, bx, by, bw, bh) {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }
  function dist(x1, y1, x2, y2) {
    var dx = x2 - x1;
    var dy = y2 - y1;
    return Math.sqrt(dx * dx + dy * dy);
  }
  function pad2(n) { n = Math.floor(n); return n < 10 ? "0" + n : String(n); }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    return pad2(Math.floor(sec / 60)) + ":" + pad2(sec % 60);
  }
  function fmtNum(v) { return String(Math.max(0, Math.round(v || 0))); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function mod(n, m) { return ((n % m) + m) % m; }
  function unit(i, salt) {
    var v = Math.sin((i + 1) * 12.9898 + salt * 78.233) * 43758.5453;
    return v - Math.floor(v);
  }
  function rgba(hex, alpha) {
    var h = String(hex || "#ffffff").replace("#", "");
    if (h.length === 3) h = h.replace(/(.)/g, "$1$1");
    var n = parseInt(h, 16);
    if (isNaN(n)) return "rgba(255,255,255," + alpha + ")";
    return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + alpha + ")";
  }
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashStr(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function weightedSample(pool, weights, count, rng) {
    var left = pool.slice();
    var out = [];
    while (out.length < count && left.length) {
      var total = 0;
      var i;
      for (i = 0; i < left.length; i++) total += weights[left[i]] || 1;
      var r = rng() * total;
      var chosen = 0;
      for (i = 0; i < left.length; i++) {
        r -= weights[left[i]] || 1;
        if (r <= 0) { chosen = i; break; }
      }
      out.push(left.splice(chosen, 1)[0]);
    }
    return out;
  }

  /* ---------- 数据 ---------- */

  var WORLDS = [
    { id: "zero", name: "零号回廊", short: "零号", en: "ZERO GALLERY", sub: "锈蚀设施与失控实验体" },
    { id: "eclipse", name: "星蚀五境", short: "星蚀", en: "ECLIPSE REACH", sub: "五片被裂隙撕开的异界" },
    { id: "abyss", name: "深潜残域", short: "深潜", en: "DROWNED DEPTHS", sub: "旧日回廊最深处遗留的梦魇" }
  ];

  var STAGES = [
    { name: "锈牢", en: "RUSTED KEEP", biome: "keep", target: 32 },
    { name: "菌光地窟", en: "MYCELIUM DEPTHS", biome: "fungi", target: 34 },
    { name: "齿轮库", en: "CLOCKWORK VAULT", biome: "clock", target: 36 },
    { name: "余烬尖塔", en: "EMBER SPIRE", biome: "ember", target: 38 },
    { name: "终末王座", en: "THE WARDEN", biome: "throne", target: 0, boss: true, bossName: "回廊看守者", bossSub: "THE WARDEN", bossVariant: "warden" },
    { name: "盐雾滩涂", en: "SALTWIND FLATS", biome: "brine", target: 44, hazard: "tide", pool: ["husk", "spitter", "bat", "hound", "spitter", "husk"] },
    { name: "镜沙遗迹", en: "MIRRORED SANDS", biome: "mirror", target: 46, hazard: "beam", pool: ["guard", "spitter", "hound", "husk", "guard", "spitter"] },
    { name: "雷暴天桥", en: "THUNDER VIADUCT", biome: "storm", target: 48, hazard: "storm", pool: ["bat", "hound", "wisp", "brute", "hound", "wisp"] },
    { name: "织梦温室", en: "DREAM HARVEST", biome: "dream", target: 50, hazard: "bloom", pool: ["spitter", "bat", "wisp", "totem", "hound", "spitter"] },
    { name: "星屑观测站", en: "STARFALL OBSERVATORY", biome: "astral", target: 0, boss: true, hazard: "gravity", bossName: "星蚀观测者", bossSub: "ECLIPSE WATCHER", bossVariant: "oracle" },
    { name: "霜封回廊", en: "FROSTBOUND GALLERY", biome: "frost", target: 52, hazard: "storm", pool: ["guard", "hound", "spitter", "bat", "brute", "spitter"] },
    { name: "铸炉深处", en: "THE FORGE", biome: "forge", target: 54, hazard: "beam", pool: ["brute", "guard", "wisp", "hound", "totem", "guard"] },
    { name: "淤潮苗圃", en: "MIRE NURSERY", biome: "mire", target: 56, hazard: "bloom", pool: ["totem", "spitter", "wisp", "bat", "hound", "guard"] },
    { name: "渊核裂谷", en: "THE ABYSS RIFT", biome: "core", target: 58, hazard: "gravity", pool: ["brute", "wisp", "totem", "spitter", "hound", "guard", "wisp"] },
    { name: "终末王座", en: "THE ABYSS CROWN", biome: "core", target: 0, boss: true, final: true, bossName: "深渊织母", bossSub: "THE ABYSS CROWN", bossVariant: "mother" }
  ];

  var BIOMES = {
    keep: { kind: "keep", sky: "#050c14", sky2: "#0b1b26", far: "#0e2430", mid: "#143544", near: "#1a4252", tile: "#18313b", tileTop: "#4c7f86", tileDark: "#0e2028", edge: "#3d7a84", accent: "#7ef0ff", glow: "#ffb454", fog: "rgba(20,70,80,.28)" },
    fungi: { kind: "fungi", sky: "#080818", sky2: "#181132", far: "#221b45", mid: "#32255f", near: "#3c2b6c", tile: "#2a2148", tileTop: "#8577d6", tileDark: "#17112f", edge: "#6f61b5", accent: "#8ef0d2", glow: "#d58cff", fog: "rgba(60,40,110,.26)" },
    clock: { kind: "clock", sky: "#0c0b09", sky2: "#1e160d", far: "#2d2114", mid: "#43321d", near: "#513c23", tile: "#3a2a1b", tileTop: "#c18a4f", tileDark: "#1e150d", edge: "#8f6737", accent: "#ffd166", glow: "#ff9d4d", fog: "rgba(80,55,30,.25)" },
    ember: { kind: "ember", sky: "#120609", sky2: "#2b0d10", far: "#45171c", mid: "#632127", near: "#7a2b29", tile: "#3a1d21", tileTop: "#e07b52", tileDark: "#1e0e12", edge: "#9a4a37", accent: "#ffb454", glow: "#ff5d5d", fog: "rgba(120,40,35,.25)" },
    throne: { kind: "throne", sky: "#080512", sky2: "#17102c", far: "#241443", mid: "#341a5d", near: "#45207a", tile: "#251a45", tileTop: "#9a7be0", tileDark: "#120b25", edge: "#7257ba", accent: "#ff5d8f", glow: "#b98cff", fog: "rgba(70,35,120,.25)" },
    frost: { kind: "frost", sky: "#071018", sky2: "#102536", far: "#193a4d", mid: "#23516a", near: "#2c6784", tile: "#1f3f52", tileTop: "#a8e6ff", tileDark: "#102532", edge: "#7cc6e4", accent: "#dcf6ff", glow: "#79c9ff", fog: "rgba(72,140,175,.26)" },
    forge: { kind: "forge", sky: "#100907", sky2: "#26120c", far: "#3a1b10", mid: "#552818", near: "#6a3220", tile: "#3a2318", tileTop: "#eaa25f", tileDark: "#1d110b", edge: "#ad693d", accent: "#ffc16b", glow: "#ff6d3a", fog: "rgba(120,55,28,.28)" },
    mire: { kind: "mire", sky: "#06100c", sky2: "#0f2319", far: "#183526", mid: "#214b36", near: "#2b6045", tile: "#1e4030", tileTop: "#79d29f", tileDark: "#0f2318", edge: "#589a78", accent: "#a8ffc2", glow: "#7ef0a4", fog: "rgba(38,90,62,.28)" },
    core: { kind: "core", sky: "#090411", sky2: "#1d0a24", far: "#31123c", mid: "#461957", near: "#5b2070", tile: "#29163b", tileTop: "#d48cff", tileDark: "#130a1d", edge: "#9a5ccb", accent: "#ff73c8", glow: "#c18cff", fog: "rgba(95,40,130,.3)" },
    brine: { kind: "brine", sky: "#041318", sky2: "#0b2527", far: "#143b3a", mid: "#1e554b", near: "#2b6f5e", tile: "#193a34", tileTop: "#8bd7c0", tileDark: "#0a1d1b", edge: "#529e8b", accent: "#c4ffe6", glow: "#ffd27a", fog: "rgba(38,105,95,.3)" },
    mirror: { kind: "mirror", sky: "#0b0918", sky2: "#1c183a", far: "#2c245a", mid: "#3e327c", near: "#544494", tile: "#2c254f", tileTop: "#e4d8ff", tileDark: "#17112f", edge: "#9a83dd", accent: "#ffe8ff", glow: "#9ce8ff", fog: "rgba(85,68,145,.28)" },
    storm: { kind: "storm", sky: "#050a13", sky2: "#0c1a2c", far: "#152b45", mid: "#1d3f63", near: "#27537e", tile: "#1a2e46", tileTop: "#a6dcff", tileDark: "#0a1728", edge: "#5da2d3", accent: "#d8f5ff", glow: "#ffe46b", fog: "rgba(42,84,125,.28)" },
    dream: { kind: "dream", sky: "#0c0718", sky2: "#251335", far: "#3b1d52", mid: "#552c72", near: "#6e3a8b", tile: "#332147", tileTop: "#f1bcff", tileDark: "#1a1028", edge: "#a883cb", accent: "#b6ffd0", glow: "#ffb6e6", fog: "rgba(92,45,115,.3)" },
    astral: { kind: "astral", sky: "#040511", sky2: "#0b0e28", far: "#131a46", mid: "#1c2862", near: "#27357c", tile: "#1b234b", tileTop: "#ffe0a0", tileDark: "#0c1028", edge: "#7586da", accent: "#ffe6a8", glow: "#9aa8ff", fog: "rgba(48,58,120,.28)" }
  };

  var WEAPONS = {
    blade: {
      name: "断钢刃", en: "RIFT BLADE", role: "均衡", color: "#9fe8ff",
      desc: "三段连击，第三段挑飞并造成高伤害。",
      kind: "melee",
      combo: [
        { dmg: 9, reach: 31, y0: -9, y1: 22, knock: 70, lift: 0, dur: 0.16, hitAt: 0.05, heavy: false },
        { dmg: 9, reach: 33, y0: -9, y1: 22, knock: 80, lift: 0, dur: 0.16, hitAt: 0.05, heavy: false },
        { dmg: 15, reach: 39, y0: -13, y1: 24, knock: 170, lift: -140, dur: 0.22, hitAt: 0.08, heavy: true }
      ]
    },
    lance: {
      name: "破城矛", en: "SIEGE LANCE", role: "重击", color: "#ffd166",
      desc: "两段突刺，距离更长，可以击穿盾卫的格挡。",
      kind: "melee", breaksGuard: true,
      combo: [
        { dmg: 17, reach: 46, y0: -10, y1: 20, knock: 110, lift: 0, dur: 0.26, hitAt: 0.09, heavy: false },
        { dmg: 24, reach: 52, y0: -12, y1: 22, knock: 180, lift: -70, dur: 0.32, hitAt: 0.11, heavy: true }
      ]
    },
    arc: {
      name: "电弧弩", en: "ARC CROSSBOW", role: "远程", color: "#8ef0d2",
      desc: "发射可穿透一个目标的电弧矢，保持距离更安全。",
      kind: "ranged",
      combo: [
        { dmg: 12, dur: 0.22, hitAt: 0.04, speed: 335, knock: 50, pierce: 1, heavy: false }
      ]
    },
    scythe: {
      name: "裂空镰", en: "VOID SCYTHE", role: "横扫", color: "#c79bff",
      desc: "两段大范围横扫，第二段斩破格挡并把敌人挑飞。",
      kind: "melee", breaksGuard: true,
      combo: [
        { dmg: 12, reach: 56, y0: -12, y1: 26, knock: 70, lift: 0, dur: 0.2, hitAt: 0.07, heavy: false },
        { dmg: 20, reach: 64, y0: -16, y1: 28, knock: 180, lift: -90, dur: 0.28, hitAt: 0.1, heavy: true }
      ]
    },
    scatter: {
      name: "雷暴霰弹", en: "STORMBURST", role: "散射", color: "#8fd7ff",
      desc: "近距离喷出三枚电弧弹丸，全中时爆发惊人。",
      kind: "scatter",
      combo: [
        { dmg: 7, dur: 0.3, hitAt: 0.05, speed: 290, knock: 34, pierce: 0, pellets: 3, spread: 0.2, life: 0.3, heavy: true }
      ]
    }
  };

  var SCROLLS = [
    { id: "power", name: "赤印 · 力", tag: "BRUTALITY", color: "#ff7a6a", desc: "所有伤害 +14%。", key: "power" },
    { id: "tactics", name: "湛印 · 巧", tag: "TACTICS", color: "#7ef0ff", desc: "脉冲伤害 +12%，冷却 -7%，暴击率 +6%。", key: "tactics" },
    { id: "body", name: "翠印 · 体", tag: "SURVIVAL", color: "#8ff0b0", desc: "最大生命 +18，并回复 18 点生命。", key: "body" },
    { id: "swift", name: "风印 · 迅", tag: "TEMPO", color: "#b9ffe6", desc: "移动速度 +6%，翻滚冷却 -15%。", key: "swift" },
    { id: "leech", name: "蚀印 · 噬", tag: "LEECH", color: "#ff9db3", desc: "击败敌人回复 1 点生命，招架额外回复 1 点。", key: "leech" },
    { id: "storm", name: "雷印 · 连锁", tag: "STORM", color: "#ffe28a", desc: "攻击命中时有概率引下连锁闪电，波及附近敌人。", key: "storm" }
  ];

  var UPGRADES = [
    { id: "vital", name: "生命扩容", desc: "最大生命 +18 / 级", max: 4, costs: [3, 5, 8, 12], color: "#ff7a8a" },
    { id: "flask", name: "修复液容量", desc: "每局多带 1 瓶修复液 / 级", max: 2, costs: [4, 8], color: "#7ef0aa" },
    { id: "edge", name: "刃口打磨", desc: "所有伤害 +10% / 级", max: 4, costs: [3, 6, 9, 14], color: "#ffd166" }
  ];

  var ROOM_INFO = {
    combat: { label: "战斗", icon: "⚔", desc: "普通房间 · 清理敌人" },
    elite: { label: "精英", icon: "☠", desc: "强敌把守 · 必掉卷轴" },
    treasure: { label: "宝库", icon: "▣", desc: "宝箱卷轴 · 无战斗" },
    cursed: { label: "诅咒宝箱", icon: "◈", desc: "打开会缠上诅咒 · 奖励更好" },
    rest: { label: "篝火", icon: "♨", desc: "回复生命 · 喘口气" },
    shop: { label: "商店", icon: "¤", desc: "花金币买补给与卷轴" },
    boss: { label: "王座", icon: "♛", desc: "世界首领 · 击败后开启下一世界" }
  };

  var HAZARD_INFO = {
    tide: { name: "盐潮", short: "盐潮", color: "#7ef0ff" },
    beam: { name: "镜光", short: "镜光", color: "#ffe8ff" },
    storm: { name: "落雷", short: "落雷", color: "#ffe46b" },
    bloom: { name: "孢爆", short: "孢爆", color: "#b6ffd0" },
    gravity: { name: "超重场", short: "超重", color: "#c18cff" }
  };

  var ENEMY_BASE = {
    husk: { w: 12, h: 18, hp: 28, dmg: 12, speed: 26 },
    guard: { w: 16, h: 22, hp: 62, dmg: 16, speed: 22 },
    spitter: { w: 12, h: 18, hp: 24, dmg: 11, speed: 30 },
    bat: { w: 12, h: 8, hp: 16, dmg: 10, speed: 52 },
    hound: { w: 16, h: 12, hp: 26, dmg: 12, speed: 48 },
    totem: { w: 16, h: 24, hp: 46, dmg: 11, speed: 0 },
    wisp: { w: 12, h: 12, hp: 22, dmg: 12, speed: 38 },
    brute: { w: 24, h: 30, hp: 96, dmg: 18, speed: 16 }
  };

  var DEFAULT_SAVE = {
    v: 1, cells: 0,
    upgrades: { vital: 0, flask: 0, edge: 0 },
    weapon: "blade", wins: 0, bestDepth: 0, bestTime: 0, runs: 0, totalKills: 0
  };

  /* ---------- 存档、音效、状态 ---------- */

  function loadSave() {
    var out = JSON.parse(JSON.stringify(DEFAULT_SAVE));
    try {
      var raw = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
      if (raw && typeof raw === "object") {
        out.cells = clamp(Math.floor(Number(raw.cells) || 0), 0, 999999);
        if (WEAPONS[raw.weapon]) out.weapon = raw.weapon;
        out.wins = clamp(Math.floor(Number(raw.wins) || 0), 0, 999999);
        out.runs = clamp(Math.floor(Number(raw.runs) || 0), 0, 999999);
        out.bestDepth = clamp(Math.floor(Number(raw.bestDepth) || 0), 0, STAGES.length);
        out.bestTime = Math.max(0, Number(raw.bestTime) || 0);
        out.totalKills = clamp(Math.floor(Number(raw.totalKills) || 0), 0, 9999999);
        if (raw.upgrades && typeof raw.upgrades === "object") {
          UPGRADES.forEach(function (u) {
            out.upgrades[u.id] = clamp(Math.floor(Number(raw.upgrades[u.id]) || 0), 0, u.max);
          });
        }
      }
    } catch (err) { /* 隐私模式或旧存档 */ }
    return out;
  }

  var audio = {
    ctx: null,
    muted: false,
    last: {},
    load: function () {
      try { this.muted = localStorage.getItem(MUTE_KEY) === "1"; } catch (err) { this.muted = false; }
    },
    save: function () {
      try { localStorage.setItem(MUTE_KEY, this.muted ? "1" : "0"); } catch (err) { /* ignore */ }
    },
    ensure: function () {
      if (this.muted) return null;
      if (!this.ctx) {
        var Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return null;
        try { this.ctx = new Ctor(); } catch (err) { return null; }
      }
      if (this.ctx.state === "suspended") {
        try { this.ctx.resume().catch(function () {}); } catch (err) { /* ignore */ }
      }
      return this.ctx;
    },
    beep: function (f0, f1, dur, wave, vol, delay) {
      var ctx = this.ctx;
      if (!ctx) return;
      var t0 = ctx.currentTime + (delay || 0);
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = wave || "square";
      osc.frequency.setValueAtTime(Math.max(20, f0), t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    }
  };

  function sfx(name) {
    if (audio.muted) return;
    var now = performance.now();
    var gap = (name === "coin" || name === "cell" || name === "swing" || name === "hit" || name === "telegraph") ? 55 : 25;
    if (audio.last[name] && now - audio.last[name] < gap) return;
    audio.last[name] = now;
    var ctx = audio.ensure();
    if (!ctx) return;
    var b = function (f0, f1, dur, wave, vol, delay) { audio.beep(f0, f1, dur, wave, vol, delay); };
    switch (name) {
      case "jump": b(330, 500, 0.08, "square", 0.035); break;
      case "dbljump": b(500, 760, 0.09, "square", 0.035); b(760, 900, 0.06, "triangle", 0.025, 0.04); break;
      case "roll": b(180, 85, 0.09, "triangle", 0.035); break;
      case "swing": b(230, 120, 0.06, "sawtooth", 0.022); break;
      case "shoot": b(540, 260, 0.07, "square", 0.03); break;
      case "hit": b(170, 75, 0.08, "square", 0.045); break;
      case "heavy": b(120, 48, 0.16, "triangle", 0.075); break;
      case "block": b(920, 540, 0.06, "square", 0.03); break;
      case "parry": b(760, 980, 0.08, "triangle", 0.028); break;
      case "parry_hit": b(1080, 460, 0.12, "square", 0.045); b(520, 1240, 0.14, "triangle", 0.04, 0.035); break;
      case "hurt": b(240, 90, 0.18, "sawtooth", 0.055); break;
      case "coin": b(920, 1240, 0.05, "square", 0.022); break;
      case "cell": b(660, 1080, 0.11, "triangle", 0.035); break;
      case "heal": b(420, 740, 0.26, "sine", 0.045); b(620, 980, 0.2, "sine", 0.028, 0.08); break;
      case "skill": b(150, 430, 0.3, "sawtooth", 0.05); b(430, 180, 0.16, "square", 0.022, 0.08); break;
      case "ui": b(620, 620, 0.035, "square", 0.02); break;
      case "buy": b(480, 820, 0.1, "square", 0.03); b(820, 980, 0.08, "square", 0.022, 0.06); break;
      case "deny": b(150, 120, 0.09, "square", 0.025); break;
      case "clear": b(420, 840, 0.2, "triangle", 0.045); b(630, 960, 0.2, "sine", 0.03, 0.08); break;
      case "scroll": b(360, 760, 0.22, "triangle", 0.05); b(560, 1120, 0.22, "sine", 0.035, 0.06); break;
      case "chest": b(260, 760, 0.35, "triangle", 0.055); b(190, 90, 0.3, "sawtooth", 0.04, 0.12); break;
      case "orb": b(380, 240, 0.09, "triangle", 0.025); break;
      case "telegraph": b(280, 360, 0.05, "square", 0.018); break;
      case "boss": b(74, 48, 0.5, "sawtooth", 0.075); b(120, 60, 0.32, "triangle", 0.045, 0.08); break;
      case "slam": b(82, 35, 0.36, "triangle", 0.11); b(50, 30, 0.28, "sawtooth", 0.055, 0.03); break;
      case "die": b(220, 48, 0.5, "sawtooth", 0.06); break;
      case "portal": b(300, 700, 0.18, "sine", 0.035); b(500, 980, 0.16, "triangle", 0.025, 0.06); break;
      case "teleport": b(960, 420, 0.16, "sine", 0.035); b(220, 880, 0.18, "triangle", 0.028, 0.07); break;
      default: b(520, 520, 0.04, "square", 0.02); break;
    }
  }

  var BIOME_TONES = {
    keep: [196, 247, 0.18, "square"],
    fungi: [294, 370, 0.2, "triangle"],
    clock: [392, 523, 0.16, "square"],
    ember: [220, 165, 0.22, "sawtooth"],
    throne: [147, 220, 0.28, "triangle"],
    brine: [262, 330, 0.24, "sine"],
    mirror: [440, 660, 0.16, "triangle"],
    storm: [330, 494, 0.14, "square"],
    dream: [523, 659, 0.22, "sine"],
    astral: [392, 587, 0.24, "triangle"],
    frost: [659, 880, 0.16, "sine"],
    forge: [196, 131, 0.24, "sawtooth"],
    mire: [247, 294, 0.22, "sine"],
    core: [110, 165, 0.3, "sawtooth"]
  };
  var TONE_LAST = 0;
  function biomeTone(biome) {
    if (audio.muted) return;
    var preset = BIOME_TONES[biome] || BIOME_TONES.keep;
    var now = performance.now();
    if (now - TONE_LAST < 90) return;
    TONE_LAST = now;
    var ctx = audio.ensure();
    if (!ctx) return;
    audio.beep(preset[0], preset[0] * 1.02, preset[2], preset[3], 0.016);
    audio.beep(preset[1], preset[1] * 0.98, preset[2] * 0.85, preset[3], 0.012, preset[2] * 0.65);
  }

  function writeSave() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(G.save)); } catch (err) { /* ignore */ }
  }

  /* ---------- 键位与设置 ---------- */

  function keyLabel(code) {
    if (!code) return "—";
    if (code === "Space") return "空格";
    if (code === "ArrowLeft") return "←";
    if (code === "ArrowRight") return "→";
    if (code === "ArrowUp") return "↑";
    if (code === "ArrowDown") return "↓";
    if (code === "Enter") return "回车";
    if (code === "Tab") return "Tab";
    if (code === "Escape") return "Esc";
    if (code === "Backspace") return "退格";
    if (code === "ShiftLeft") return "左Shift";
    if (code === "ShiftRight") return "右Shift";
    if (code === "ControlLeft") return "左Ctrl";
    if (code === "ControlRight") return "右Ctrl";
    if (code === "AltLeft") return "左Alt";
    if (code === "AltRight") return "右Alt";
    if (code.indexOf("Key") === 0) return code.slice(3);
    if (code.indexOf("Digit") === 0) return code.slice(5);
    if (code.indexOf("Numpad") === 0) return "小键盘" + code.slice(6);
    if (/^F[0-9]+$/.test(code)) return code;
    return code;
  }
  function validBindCode(code) {
    if (typeof code !== "string" || !code) return false;
    if (code === "Escape" || code === "Tab" || code === "MetaLeft" || code === "MetaRight" || code === "CapsLock" || code === "ContextMenu") return false;
    if (code === "KeyH" || code === "KeyP" || /^(Digit|Numpad)[123]$/.test(code)) return false;
    return /^(Key[A-Z]|Digit[0-9]|Numpad[0-9]|F[1-4]$|F6$|F7$|F8$|F9$|F10$|Space|Arrow(Left|Right|Up|Down)|Shift(Left|Right)|Control(Left|Right)|Alt(Left|Right)|Minus|Equal|BracketLeft|BracketRight|Backslash|Semicolon|Quote|Comma|Period|Slash|Backquote)$/.test(code);
  }
  function cloneBinds(src) {
    var out = {};
    BIND_ACTIONS.forEach(function (a) {
      out[a.id] = (src && src[a.id] ? src[a.id] : DEFAULT_BINDS[a.id]).slice();
    });
    return out;
  }
  function normalizeBindState(raw) {
    var state = { binds: cloneBinds(DEFAULT_BINDS), touch: {} };
    if (raw && raw.binds && typeof raw.binds === "object") {
      BIND_ACTIONS.forEach(function (a) {
        var list = raw.binds[a.id];
        if (!Array.isArray(list)) return;
        var clean = [];
        list.forEach(function (code) {
          if (validBindCode(code) && clean.indexOf(code) < 0) clean.push(code);
        });
        if (clean.length) state.binds[a.id] = clean.slice(0, 2);
      });
    }
    // 去掉重复键位，确保每个动作至少有一个有效键
    var used = {};
    BIND_ACTIONS.forEach(function (a) {
      var src = state.binds[a.id] || [];
      var clean = [];
      src.forEach(function (code) {
        if (used[code]) return;
        if (code === "ArrowLeft" || code === "ArrowRight" || code === "ArrowUp" || code === "ArrowDown") {
          // 方向键作为可选备用，不抢占其他动作的主键
        }
        used[code] = true;
        clean.push(code);
      });
      if (!clean.length) {
        var fallback = DEFAULT_BINDS[a.id].filter(function (c) { return !used[c]; });
        if (!fallback.length) fallback = [DEFAULT_BINDS[a.id][0]];
        clean.push(fallback[0]);
        used[fallback[0]] = true;
      }
      if (a.id !== "left" && a.id !== "right" && a.id !== "down") clean = [clean[0]];
      state.binds[a.id] = clean.slice(0, 2);
    });
    var slots = {};
    if (raw && raw.touch && typeof raw.touch === "object") {
      TOUCH_ACTIONS.forEach(function (act) {
        var slot = raw.touch[act];
        if (TOUCH_SLOTS.indexOf(slot) !== -1 && !slots[slot]) {
          state.touch[act] = slot;
          slots[slot] = act;
        }
      });
    }
    TOUCH_ACTIONS.forEach(function (act) {
      if (state.touch[act]) return;
      var slot = DEFAULT_TOUCH[act];
      if (slots[slot]) {
        slot = TOUCH_SLOTS.filter(function (s) { return !slots[s]; })[0];
      }
      if (!slot) slot = DEFAULT_TOUCH[act];
      state.touch[act] = slot;
      slots[slot] = act;
    });
    return state;
  }
  function loadBindState() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(BINDS_KEY) || "null"); } catch (err) { raw = null; }
    return normalizeBindState(raw);
  }
  function saveBindState() {
    try {
      localStorage.setItem(BINDS_KEY, JSON.stringify({ binds: G.binds, touch: G.touchMap }));
    } catch (err) { /* ignore */ }
  }
  function actionForCode(code) {
    if (!G.binds) return null;
    for (var i = 0; i < BIND_ACTIONS.length; i++) {
      var a = BIND_ACTIONS[i];
      if (G.binds[a.id] && G.binds[a.id].indexOf(code) !== -1) return a.id;
    }
    return null;
  }
  function parryCooldown() { return PARRY_CD * (G.cheat ? 0.35 : 1); }
  function touchActionForSlot(slot) {
    for (var i = 0; i < TOUCH_ACTIONS.length; i++) {
      if (G.touchMap[TOUCH_ACTIONS[i]] === slot) return TOUCH_ACTIONS[i];
    }
    return null;
  }
  function updateBindSummary() {
    var txt = "方向 " + keyLabel(G.binds.left[0]) + keyLabel(G.binds.right[0]) + keyLabel(G.binds.down[0]) +
      " · 跳 " + keyLabel(G.binds.jump[0]) + " · 攻 " + keyLabel(G.binds.attack[0]) +
      " · 翻滚 " + keyLabel(G.binds.roll[0]) + " · 招架 " + keyLabel(G.binds.parry[0]) +
      " · 脉冲 " + keyLabel(G.binds.skill[0]) + " · 修复 " + keyLabel(G.binds.flask[0]) +
      " · 互动 " + keyLabel(G.binds.interact[0]);
    $$("[data-cells-bind-summary]").forEach(function (el) { setText(el, txt); });
  }
  function applyBindings() {
    if (!G.binds || !G.touchMap) return;
    $$("[data-cells-slot]").forEach(function (btn) {
      var slot = btn.getAttribute("data-cells-slot");
      var act = touchActionForSlot(slot);
      if (act) {
        btn.setAttribute("data-cells-touch", act);
        btn.removeAttribute("disabled");
        var label = ACTION_SHORT[act] || act;
        setText(btn.querySelector("[data-cells-btn-label]"), label);
        setText(btn.querySelector("[data-cells-btn-key]"), keyLabel(G.binds[act] && G.binds[act][0]));
        btn.setAttribute("aria-label", label + "（" + (TOUCH_POS[slot] || slot) + "）");
      } else {
        btn.removeAttribute("data-cells-touch");
        btn.setAttribute("disabled", "disabled");
      }
    });
    $$("[data-cells-key]").forEach(function (el) {
      var action = el.getAttribute("data-cells-key");
      var list = G.binds[action];
      setText(el, list && list.length ? list.map(keyLabel).join(" / ") : "未绑定");
    });
    updateBindSummary();
  }
  function renderSettings() {
    var list = $("[data-cells-settings-list]");
    if (list) {
      list.innerHTML = BIND_ACTIONS.map(function (a) {
        var capturing = G.bindCapture === a.id;
        var primary = G.binds[a.id] && G.binds[a.id][0];
        var alt = G.binds[a.id] && G.binds[a.id][1];
        var keyText = capturing ? "按下新键…" : keyLabel(primary) + (alt ? " / " + keyLabel(alt) : "");
        var touchCell;
        if (TOUCH_ACTIONS.indexOf(a.id) === -1) {
          touchCell = '<span class="cells-bind-row__fixed">摇杆</span>';
        } else {
          var cur = G.touchMap[a.id];
          touchCell = '<select data-cells-touch-bind="' + a.id + '" aria-label="' + a.name + ' 的触屏位置">' +
            TOUCH_SLOTS.map(function (s) {
              return '<option value="' + s + '"' + (s === cur ? " selected" : "") + ">" + TOUCH_POS[s] + "</option>";
            }).join("") + "</select>";
        }
        return '<div class="cells-bind-row' + (capturing ? " is-capturing" : "") + '">' +
          '<div class="cells-bind-row__name"><b>' + a.name + "</b><small>" + a.hint + "</small></div>" +
          '<button type="button" class="cells-key-btn' + (capturing ? " is-capturing" : "") + '" data-cells-bind="' + a.id + '">' + keyText + "</button>" +
          '<div class="cells-bind-row__touch">' + touchCell + "</div>" +
          "</div>";
      }).join("");
    }
    var status = $("[data-cells-cheat-status]");
    if (status) {
      status.textContent = G.cheat ? "开发者模式状态：已开启（无敌 / 伤害×4 / 必暴击 / 冷却缩减 / 移速提升）" : "开发者模式状态：未开启";
      status.classList.toggle("is-on", !!G.cheat);
    }
    updateBindSummary();
  }
  function setBind(action, code) {
    if (!validBindCode(code) || !G.binds[action]) return false;
    var old = G.binds[action][0];
    var owner = actionForCode(code);
    BIND_ACTIONS.forEach(function (a) {
      if (a.id === action) return;
      G.binds[a.id] = G.binds[a.id].filter(function (c) { return c !== code; });
    });
    G.binds[action][0] = code;
    var clean = [];
    G.binds[action].forEach(function (c) { if (clean.indexOf(c) < 0) clean.push(c); });
    G.binds[action] = clean.slice(0, 2);
    if (owner && owner !== action && G.binds[owner]) {
      if (G.binds[owner].length < 2 && G.binds[owner].indexOf(old) === -1) G.binds[owner].push(old);
      if (!G.binds[owner].length) G.binds[owner].push(DEFAULT_BINDS[owner][0]);
    }
    saveBindState();
    applyBindings();
    return true;
  }
  function setTouchSlot(action, slot) {
    if (!G.touchMap[action] || TOUCH_SLOTS.indexOf(slot) === -1) return;
    var other = touchActionForSlot(slot);
    var prev = G.touchMap[action];
    if (other && other !== action) G.touchMap[other] = prev;
    G.touchMap[action] = slot;
    saveBindState();
    applyBindings();
  }
  function resetBindings() {
    G.binds = cloneBinds(DEFAULT_BINDS);
    G.touchMap = {};
    TOUCH_ACTIONS.forEach(function (act) { G.touchMap[act] = DEFAULT_TOUCH[act]; });
    saveBindState();
    applyBindings();
    renderSettings();
    addToast("已恢复默认键位");
    sfx("ui");
  }
  function toggleCheat(force) {
    var next = typeof force === "boolean" ? force : !G.cheat;
    if (next === G.cheat) return;
    G.cheat = next;
    addToast(G.cheat ? "彩蛋已激活 · 回廊开发者模式" : "彩蛋已关闭 · 回到正常回廊");
    sfx(G.cheat ? "scroll" : "deny");
    if (G.run) updateHud(true);
    renderSettings();
  }
  function handleCheatInput() {
    var input = $("[data-cells-cheat-input]");
    if (!input) return;
    var code = input.value.trim().toUpperCase().replace(/\s+/g, "");
    if (code === "HNYZ" || code === "DEEPSEEK") {
      input.value = "";
      toggleCheat();
    } else {
      input.value = "";
      addToast("彩蛋码不正确");
      sfx("deny");
    }
  }

  /* ---------- 状态 ---------- */

  var G = {
    state: "menu",
    overlay: "menu",
    save: loadSave(),
    selected: "blade",
    run: null,
    result: null,
    pending: null,
    scrollCtx: "play",
    lastTs: 0,
    acc: 0,
    hitstop: 0,
    shake: 0,
    toastTimer: 0,
    hudTimer: 0,
    scrollCards: [],
    lastToast: "",
    helpReturn: null,
    settingsReturn: null,
    bindCapture: null,
    cheat: false,
    cheatBuf: ""
  };
  var bindBoot = loadBindState();
  G.binds = bindBoot.binds;
  G.touchMap = bindBoot.touch;
  G.selected = G.save.weapon;
  audio.load();

  var player = null;
  var camera = { x: 0 };

  var buf = { jump: 0, attack: 0, roll: 0, skill: 0, flask: 0, interact: 0, parry: 0 };
  var keys = {};
  var touch = { left: false, right: false, down: false, jump: false, attack: false, roll: false, skill: false, flask: false, interact: false, parry: false, stickX: 0, stickY: 0 };
  var activeStickPointer = null;

  function isDown(action) {
    if (keys[action] || touch[action]) return true;
    if (action === "left") return touch.stickX < -0.28;
    if (action === "right") return touch.stickX > 0.28;
    if (action === "down") return touch.stickY > 0.55;
    return false;
  }
  function jumpHeld() { return !!(keys.jump || touch.jump); }
  function queueAction(action) {
    if (Object.prototype.hasOwnProperty.call(buf, action)) buf[action] = BUFFER_TIME;
  }
  function resetStickInput() {
    touch.stickX = 0;
    touch.stickY = 0;
    activeStickPointer = null;
    var pad = document.querySelector("[data-cells-stick]");
    var knob = document.querySelector("[data-cells-stick-knob]");
    if (pad) pad.classList.remove("is-down");
    if (knob) knob.style.transform = "";
  }
  function resetInput() {
    keys = {};
    touch.left = touch.right = touch.down = touch.jump = false;
    touch.attack = touch.roll = touch.skill = touch.flask = touch.interact = touch.parry = false;
    buf.jump = buf.attack = buf.roll = buf.skill = buf.flask = buf.interact = buf.parry = 0;
    resetStickInput();
    $$("[data-cells-slot]").forEach(function (b) { b.classList.remove("is-down"); });
  }
  function decayBuffers(dt) {
    Object.keys(buf).forEach(function (k) {
      if (buf[k] > 0) buf[k] = Math.max(0, buf[k] - dt);
    });
  }

  /* ---------- DOM ---------- */

  var dom = {};
  function cacheDom() {
    dom.app = $("#cells-app");
    dom.stage = $("#cells-stage");
    dom.canvas = $("#cells-canvas");
    dom.ctx = dom.canvas.getContext("2d");
    dom.hud = $("[data-cells-hud]");
    dom.hpBar = $("[data-cells-hpbar]");
    dom.hpText = $("[data-cells-hptext]");
    dom.flask = $("[data-cells-flask]");
    dom.curse = $("[data-cells-curse]");
    dom.stageChip = $("[data-cells-stage]");
    dom.timer = $("[data-cells-timer]");
    dom.gold = $("[data-cells-gold]");
    dom.cells = $("[data-cells-cells]");
    dom.kills = $("[data-cells-kills]");
    dom.weapon = $("[data-cells-weapon]");
    dom.skillBar = $("[data-cells-skillbar]");
    dom.skillText = $("[data-cells-skilltext]");
    dom.parryBar = $("[data-cells-parrybar]");
    dom.parryText = $("[data-cells-parrytext]");
    dom.boss = $("[data-cells-boss]");
    dom.bossBar = $("[data-cells-bossbar]");
    dom.bossName = $(".cells-boss__name");
    dom.toast = $("[data-cells-toast]");
    dom.prompt = $("[data-cells-prompt]");
    dom.weapons = $("[data-cells-weapons]");
    dom.best = $("[data-cells-best]");
    dom.menuCells = $("[data-cells-menu-cells]");
    dom.metaCells = $("[data-cells-meta-cells]");
    dom.metaList = $("[data-cells-meta-list]");
    dom.scrollCards = $("[data-cells-scroll-cards]");
    dom.shopGold = $("[data-cells-shop-gold]");
    dom.shopList = $("[data-cells-shop-list]");
    dom.pauseSummary = $("[data-cells-pause-summary]");
    dom.resultKicker = $("[data-cells-result-kicker]");
    dom.resultTitle = $("[data-cells-result-title]");
    dom.resultBody = $("[data-cells-result-body]");
    dom.soundBtn = $("[data-cells-sound]");
    dom.fullBtn = $("[data-cells-fullscreen]");
    dom.pauseBtn = $("[data-cells-pause]");
    dom.helpBtn = $('[data-cells-action="help"]');
  }

  function setText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  function showOverlay(id) {
    var target = id ? (id.indexOf("cells-") === 0 ? id : "cells-" + id) : null;
    $$(".cells-overlay").forEach(function (o) { o.hidden = o.id !== target; });
    G.overlay = id || null;
  }
  function hideOverlays() {
    $$(".cells-overlay").forEach(function (o) { o.hidden = true; });
    G.overlay = null;
  }
  function focusOverlay(id) {
    var root = id ? document.getElementById(id) : null;
    if (!root) return;
    var first = root.querySelector("button:not([disabled]), a[href], [tabindex]");
    if (!first) return;
    try { first.focus({ preventScroll: true }); } catch (err) { first.focus(); }
  }
  function focusGame() {
    try {
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      dom.canvas.focus({ preventScroll: true });
    } catch (err) { /* ignore */ }
  }

  function addToast(text) {
    if (!text) return;
    G.lastToast = text;
    dom.toast.textContent = text;
    dom.toast.hidden = false;
    clearTimeout(G.toastTimer);
    G.toastTimer = setTimeout(function () {
      dom.toast.hidden = true;
    }, 2300);
  }

  /* ---------- 数值 ---------- */

  function maxHp(run) {
    return 100 + G.save.upgrades.vital * 18 + run.body * 18 + run.bonusHp;
  }
  function maxFlasks() {
    return 1 + G.save.upgrades.flask;
  }
  function damageMultiplier(run) {
    return (1 + G.save.upgrades.edge * 0.1) * (1 + run.power * 0.14) * (1 + (run.whet || 0) * 0.12) * (G.cheat ? 4 : 1);
  }
  function critChance(run) {
    return G.cheat ? 1 : Math.min(0.45, run.tactics * 0.06);
  }
  function skillCooldown(run) {
    return 4.6 * Math.max(0.55, 1 - run.tactics * 0.07) * (G.cheat ? 0.35 : 1);
  }
  function rollDamage(base) {
    var run = G.run;
    var crit = Math.random() < critChance(run);
    var amount = base * damageMultiplier(run) * (crit ? 1.65 : 1);
    return { amount: Math.max(1, Math.round(amount)), crit: crit };
  }

  /* ---------- 菜单与研究 ---------- */

  function renderMenu() {
    var wrap = dom.weapons;
    if (wrap) {
      wrap.innerHTML = Object.keys(WEAPONS).map(function (key) {
        var w = WEAPONS[key];
        var on = key === G.selected;
        return '<button type="button" class="cells-weapon-card' + (on ? " is-active" : "") + '" data-cells-weapon="' + key + '" aria-pressed="' + on + '">' +
          '<span class="cells-weapon-card__en">' + w.en + "</span>" +
          "<b>" + w.name + "</b>" +
          "<small>" + w.role + "</small>" +
          '<span class="cells-weapon-card__desc">' + w.desc + "</span>" +
          "</button>";
      }).join("");
    }
    if (dom.best) {
      var bestText = G.save.runs
        ? "最佳：第 " + G.save.bestDepth + "/15 层 · 通关 " + G.save.wins + " 次" + (G.save.bestTime ? " · 最快 " + fmtTime(G.save.bestTime) : "")
        : "最佳：尚未下潜";
      setText(dom.best, bestText);
    }
    if (dom.menuCells) setText(dom.menuCells, fmtNum(G.save.cells));
  }

  function selectWeapon(key) {
    if (!WEAPONS[key]) return;
    G.selected = key;
    G.save.weapon = key;
    writeSave();
    $$("[data-cells-weapon]").forEach(function (btn) {
      var on = btn.getAttribute("data-cells-weapon") === key;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    sfx("ui");
  }

  function renderMeta() {
    if (dom.metaCells) setText(dom.metaCells, fmtNum(G.save.cells));
    if (!dom.metaList) return;
    dom.metaList.innerHTML = UPGRADES.map(function (u) {
      var lv = G.save.upgrades[u.id] || 0;
      var maxed = lv >= u.max;
      var cost = maxed ? 0 : u.costs[lv];
      var can = !maxed && G.save.cells >= cost;
      var pips = "";
      for (var i = 0; i < u.max; i++) {
        pips += '<i class="' + (i < lv ? "is-on" : "") + '" style="--pip:' + u.color + '"></i>';
      }
      var label = maxed ? "已满级" : (can ? "研究 · " : "需要 ") + cost + " ✦";
      return '<div class="cells-meta-item' + (maxed ? " is-maxed" : "") + '">' +
        '<div class="cells-meta-item__top"><b>' + u.name + "</b><span>" + u.desc + "</span></div>" +
        '<div class="cells-meta-item__pips">' + pips + "</div>" +
        '<button type="button" class="cells-btn cells-btn--small" data-cells-upgrade="' + u.id + '"' + (can ? "" : " disabled") + ">" + label + "</button>" +
        "</div>";
    }).join("");
  }

  function openMeta() {
    if (G.state !== "menu") return;
    renderMeta();
    showOverlay("meta");
    focusOverlay("cells-meta");
    sfx("ui");
  }
  function closeMeta() {
    if (G.state !== "menu") return;
    renderMenu();
    showOverlay("menu");
    var research = $('[data-cells-action="research"]');
    if (research) {
      try { research.focus({ preventScroll: true }); } catch (err) { research.focus(); }
    }
  }
  function buyUpgrade(id) {
    if (G.state !== "menu") return;
    var u = UPGRADES.filter(function (x) { return x.id === id; })[0];
    if (!u) return;
    var lv = G.save.upgrades[id] || 0;
    if (lv >= u.max) return;
    var cost = u.costs[lv];
    if (G.save.cells < cost) { sfx("deny"); return; }
    G.save.cells -= cost;
    G.save.upgrades[id] = lv + 1;
    writeSave();
    sfx("buy");
    renderMeta();
    renderMenu();
    var again = $('#cells-meta [data-cells-upgrade="' + id + '"]');
    if (again && !again.disabled) {
      try { again.focus({ preventScroll: true }); } catch (err) { again.focus(); }
    } else {
      focusOverlay("cells-meta");
    }
  }

  /* ---------- 一局开始 ---------- */

  function createPlayer() {
    return {
      x: 34, y: GY - 20, w: 12, h: 20, vx: 0, vy: 0,
      facing: 1, onGround: true, onPlatform: false, coyote: 0, airJumps: 1,
      airRolls: 1, dropT: 0, rollT: 0, rollDir: 1, rollCd: 0, rollTrailT: 0, rollSpeed: 238,
      parryT: 0, parryCd: 0, parryFlash: 0, parryDir: 1,
      attack: null, comboStep: 0, comboTimer: 0, castLock: 0,
      skillCd: 0, invuln: 0, hurtFlash: 0, healFlash: 0,
      animT: 0, dead: false, deadT: 0
    };
  }

  function beginRun(weaponKey) {
    var key = WEAPONS[weaponKey] ? weaponKey : "blade";
    G.save.weapon = key;
    writeSave();
    G.selected = key;
    var seed = (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0;
    G.run = {
      seed: seed,
      weapon: key,
      stage: 1,
      roomType: "combat",
      roomIndex: 0,
      room: null,
      hp: 0,
      gold: 0,
      cells: 0,
      kills: 0,
      time: 0,
      roomTime: 0,
      power: 0,
      tactics: 0,
      body: 0,
      swift: 0,
      leech: 0,
      storm: 0,
      bonusHp: 0,
      whet: 0,
      curse: 0,
      flasks: maxFlasks(),
      roomsCleared: 0,
      scrollsTurned: 0,
      bossDown: false,
      projectiles: []
    };
    G.run.hp = maxHp(G.run);
    player = createPlayer();
    camera.x = 0;
    G.pending = null;
    G.hitstop = 0;
    G.shake = 0;
    G.state = "playing";
    hideOverlays();
    dom.hud.hidden = false;
    dom.boss.hidden = true;
    dom.prompt.hidden = true;
    resetInput();
    startRoom(1, "combat");
    focusGame();
    updateHud(true);
  }

  function startRoom(stage, type) {
    var run = G.run;
    run.stage = stage;
    run.roomType = type;
    run.roomIndex++;
    run.roomTime = 0;
    var room = generateRoom(stage, type, run, run.roomIndex);
    run.room = room;
    run.projectiles = [];
    camera.x = 0;
    G.pending = null;
    G.hitstop = 0;
    G.shake = 0;
    player.x = 34;
    player.y = GY - player.h;
    player.vx = 0;
    player.vy = 0;
    player.facing = 1;
    player.onGround = true;
    player.onPlatform = false;
    player.coyote = 0;
    player.airJumps = 1;
    player.airRolls = 1;
    player.dropT = 0;
    player.rollT = 0;
    player.rollCd = 0;
    player.parryT = 0;
    player.parryCd = 0;
    player.parryFlash = 0;
    player.parryDir = 1;
    player.attack = null;
    player.comboStep = 0;
    player.comboTimer = 0;
    player.castLock = 0;
    player.dead = false;
    player.deadT = 0;
    player.hurtFlash = 0;
    player.healFlash = 0;
    resetInput();
    if (room.enemies.length === 0) clearRoom(room);
    var roomInfo = STAGES[stage - 1];
    if (type === "boss") {
      sfx("boss");
      addToast((roomInfo.bossName || "世界守卫") + " · 苏醒了");
      biomeTone(roomInfo.biome);
    } else if ((stage - 1) % 5 === 0 && stage > 1) {
      var wi = Math.floor((stage - 1) / 5);
      addToast("踏入新世界「" + WORLDS[wi].name + "」· 第 " + stage + " 层 " + roomInfo.name + " // " + ROOM_INFO[type].label);
      biomeTone(roomInfo.biome);
    } else {
      var hz = roomInfo.hazard && HAZARD_INFO[roomInfo.hazard] ? " · 危险：" + HAZARD_INFO[roomInfo.hazard].name : "";
      addToast("第 " + stage + " 层 · " + roomInfo.name + " // " + ROOM_INFO[type].label + hz);
      if (stage % 5 === 1) biomeTone(roomInfo.biome);
    }
    updateHud(true);
  }

  function finishRun(victory, reason) {
    var run = G.run;
    if (!run) return;
    var collected = run.cells;
    var banked;
    if (victory) banked = collected + 20;
    else if (reason === "abandon") banked = Math.floor(collected * 0.75);
    else banked = Math.floor(collected * 0.5);
    G.save.cells += banked;
    G.save.runs += 1;
    G.save.totalKills += run.kills;
    G.save.bestDepth = Math.max(G.save.bestDepth, run.stage);
    if (victory) {
      G.save.wins += 1;
      if (!G.save.bestTime || run.time < G.save.bestTime) G.save.bestTime = run.time;
    }
    writeSave();
    G.result = {
      victory: victory,
      reason: reason || (victory ? "victory" : "death"),
      collected: collected,
      banked: banked,
      stage: run.stage,
      kills: run.kills,
      time: run.time,
      rooms: run.roomsCleared,
      weapon: run.weapon,
      stageName: STAGES[run.stage - 1].name
    };
    G.state = "result";
    G.pending = null;
    player.dead = true;
    hideOverlays();
    dom.hud.hidden = true;
    dom.prompt.hidden = true;
    dom.toast.hidden = true;
    clearTimeout(G.toastTimer);
    renderResult();
    showOverlay("result");
    focusOverlay("cells-result");
    if (victory) sfx("clear");
  }

  function renderResult() {
    var r = G.result;
    if (!r) return;
    if (dom.resultKicker) setText(dom.resultKicker, r.victory ? "RUN COMPLETE" : r.reason === "abandon" ? "RUN ABANDONED" : "RUN OVER");
    if (dom.resultTitle) setText(dom.resultTitle, r.victory ? "三界尽头 · 通关" : r.reason === "abandon" ? "主动撤离回廊" : "倒在了回廊里");
    if (!dom.resultBody) return;
    var w = WEAPONS[r.weapon];
    var world = WORLDS[Math.floor((r.stage - 1) / 5)] || WORLDS[0];
    var reasonLine = r.victory
      ? "深渊织母倒下了。三片回廊重归寂静，你带着 " + r.banked + " 个细胞回到大厅。"
      : r.reason === "abandon"
        ? "活着回来就是胜利。带回了 " + r.banked + " 个细胞。"
        : "只带回一半细胞。下一次，记得翻滚。";
    dom.resultBody.innerHTML =
      '<p class="cells-result__line">' + reasonLine + "</p>" +
      '<div class="cells-result__grid">' +
      "<div><span>抵达</span><b>第 " + r.stage + "/15 层 · " + world.name + " · " + r.stageName + "</b></div>" +
      "<div><span>用时</span><b>" + fmtTime(r.time) + "</b></div>" +
      "<div><span>击杀</span><b>" + r.kills + "</b></div>" +
      "<div><span>肃清房间</span><b>" + r.rooms + "</b></div>" +
      "<div><span>武器</span><b>" + w.name + "</b></div>" +
      "<div><span>细胞</span><b>" + r.collected + " → 保留 " + r.banked + "</b></div>" +
      "</div>" +
      '<p class="cells-result__bank">大厅细胞：<b>' + fmtNum(G.save.cells) + " ✦</b></p>";
  }

  /* ---------- 房间生成 ---------- */

  function chooseNext(stage) {
    var next = stage + 1;
    if (next > STAGES.length) return [];
    var info = STAGES[next - 1];
    if (stage % 5 === 0 && !STAGES[stage - 1].final) {
      var world = WORLDS[Math.floor((next - 1) / 5)] || WORLDS[0];
      return [{
        type: "world",
        label: world.name + "·" + info.name,
        icon: world.id === "eclipse" ? "☄" : world.id === "abyss" ? "◈" : "✦",
        nextStage: next,
        startType: "combat"
      }];
    }
    if (info && info.boss) return [{ type: "boss", label: info.bossName || "王座", icon: "♛", nextStage: next, startType: "boss" }];
    var types;
    if (next === 2) {
      var special = (G.run.seed % 2 === 0) ? "shop" : "treasure";
      types = [special, pick(["combat", "elite", "rest", "cursed"])];
    } else {
      types = weightedSample(
        ["combat", "elite", "treasure", "cursed", "rest", "shop"],
        { combat: 3, elite: 2, treasure: 1.3, cursed: 1.5, rest: 1.2, shop: 1.2 },
        2, Math.random
      );
    }
    if (Math.random() < 0.5) types.reverse();
    return types.map(function (t) {
      return { type: t, label: ROOM_INFO[t].label, icon: ROOM_INFO[t].icon, nextStage: next, startType: t };
    });
  }

  function setupPortals(room) {
    if (!room.nextChoices || !room.nextChoices.length || room.stage >= STAGES.length) { room.portals = []; return; }
    if (room.nextChoices.length === 1) {
      room.portals = [{ x: Math.round(room.worldW - 68), y: GY - 18, choice: room.nextChoices[0], index: 0 }];
    } else {
      room.portals = [
        { x: Math.round(room.worldW - 112), y: GY - 18, choice: room.nextChoices[0], index: 0 },
        { x: Math.round(room.worldW - 52), y: GY - 18, choice: room.nextChoices[1], index: 1 }
      ];
    }
  }

  function layoutPlatforms(room, info, rng, worldW, type) {
    if (type === "shop" || type === "rest") {
      room.platforms.push({ x: Math.round(worldW * 0.28), y: 188, w: 52, seed: 11 });
      room.platforms.push({ x: Math.round(worldW * 0.62), y: 188, w: 52, seed: 29 });
      return;
    }
    var b = info.biome;
    var out = [];
    function add(fx, y, w, salt) {
      var x = clamp(Math.round(worldW * fx - w / 2), 84, worldW - 126 - w);
      for (var i = 0; i < out.length; i++) {
        var o = out[i];
        if (Math.abs(o.x - x) < 34 && Math.abs(o.y - y) < 30) return;
      }
      out.push({ x: x, y: y, w: w, seed: 100 + salt * 13 });
    }
    if (b === "brine") {
      add(0.12, 190, 72, 1); add(0.32, 176, 58, 2); add(0.52, 194, 88, 3);
      add(0.72, 178, 66, 4); add(0.88, 190, 48, 5);
    } else if (b === "mirror") {
      add(0.22, 186, 56, 1); add(0.78, 186, 56, 2); add(0.35, 146, 50, 3);
      add(0.65, 146, 50, 4); add(0.5, 110, 42, 5);
    } else if (b === "storm") {
      add(0.12, 184, 38, 1); add(0.3, 154, 34, 2); add(0.5, 124, 32, 3);
      add(0.7, 154, 34, 4); add(0.88, 184, 38, 5);
    } else if (b === "dream") {
      add(0.1, 196, 40, 1); add(0.28, 174, 34, 2); add(0.46, 152, 32, 3);
      add(0.64, 160, 34, 4); add(0.82, 186, 42, 5);
    } else if (b === "astral") {
      add(0.16, 174, 80, 1); add(0.5, 132, 88, 2); add(0.84, 174, 80, 3);
    } else if (b === "frost") {
      add(0.2, 192, 88, 1); add(0.48, 164, 54, 2); add(0.72, 192, 88, 3); add(0.86, 146, 40, 4);
    } else if (b === "forge") {
      add(0.16, 188, 64, 1); add(0.38, 158, 46, 2); add(0.6, 182, 72, 3); add(0.82, 150, 50, 4);
    } else if (b === "mire") {
      add(0.1, 196, 42, 1); add(0.25, 172, 34, 2); add(0.4, 194, 42, 3);
      add(0.56, 170, 34, 4); add(0.72, 194, 42, 5); add(0.88, 174, 36, 6);
    } else if (b === "core") {
      add(0.18, 182, 58, 1); add(0.38, 138, 42, 2); add(0.62, 182, 58, 3); add(0.82, 138, 42, 4);
    }
    if (out.length) {
      room.platforms = out;
      return;
    }
    var pcount = 4 + (rng() < 0.35 ? 1 : 0);
    var guard = 0;
    while (room.platforms.length < pcount && guard++ < 120) {
      var pw = 44 + Math.floor(rng() * 42);
      var px = 84 + Math.floor(rng() * Math.max(1, worldW - 190 - pw));
      if (px < 88 || px + pw > worldW - 104) continue;
      var ok = true;
      for (var pi = 0; pi < room.platforms.length; pi++) {
        var pl = room.platforms[pi];
        if (!(px + pw + 24 < pl.x || px > pl.x + pl.w + 24)) { ok = false; break; }
      }
      if (!ok) continue;
      room.platforms.push({
        x: Math.round(px),
        y: rng() < 0.58 ? 184 : 136,
        w: Math.round(pw),
        seed: Math.floor(rng() * 100000)
      });
    }
  }

  function generateRoom(stage, type, run, roomIndex) {
    var info = STAGES[stage - 1];
    var rng = mulberry32((run.seed + Math.imul(stage + 1, 2654435761) + Math.imul(roomIndex + 1, 40503) + hashStr(type) * 31) >>> 0);
    var boss = type === "boss";
    var worldW = boss ? 760 : type === "shop" ? 560 : type === "rest" ? 540 : type === "treasure" ? 640 : (780 + stage * 20 + (type === "elite" ? 40 : 0));
    var room = {
      stage: stage,
      type: type,
      biome: info.biome,
      name: info.name,
      worldW: worldW,
      platforms: [],
      enemies: [],
      pickups: [],
      particles: [],
      floaters: [],
      bolts: [],
      portals: [],
      pedestal: null,
      chest: null,
      fire: null,
      vendor: null,
      shop: null,
      cleared: false,
      clearTime: 0,
      hazard: info.hazard || null,
      hazardT: 1.2 + rng() * 1.4,
      hazardWarn: 0,
      hazardActive: 0,
      hazardX: 0,
      hazardDir: rng() < 0.5 ? -1 : 1,
      hazardTick: 0,
      hazardPulse: 0,
      hazardMarks: [],
      hazardWarnMax: 0,
      hazardActiveMax: 0,
      hazardStruck: false,
      timedTarget: (!info.boss && (type === "combat" || type === "elite" || type === "cursed")) ? info.target + (type === "elite" ? 5 : 0) : 0,
      timedReward: false,
      nextChoices: null,
      interact: null,
      skillFx: null
    };

    if (!boss) {
      layoutPlatforms(room, info, rng, worldW, type);
      room.platforms.sort(function (a, b) { return a.x - b.x; });
    }

    if (type === "shop") room.vendor = { x: Math.round(worldW * 0.46) };
    if (type === "rest") room.fire = { x: Math.round(worldW * 0.46), used: false };
    if (type === "treasure") room.pedestal = { x: Math.round(worldW * 0.46), used: false, treasure: true };
    if (type === "cursed") room.chest = { x: Math.round(worldW * 0.5), opened: false };

    if (boss) {
      room.enemies.push(makeBoss(worldW - 180, stage));
    } else if (type === "combat" || type === "elite" || type === "cursed") {
      var defs = [];
      if (type === "elite") {
        var eliteT = stage <= 2 ? (stage === 1 ? "guard" : "spitter") : stage <= 4 ? (stage === 3 ? "guard" : "totem") : stage <= 6 ? (stage === 5 ? "guard" : "brute") : stage === 7 ? "hound" : stage === 8 ? "totem" : "brute";
        defs.push({ t: eliteT, elite: true });
        defs.push({ t: stage >= 5 ? "hound" : "husk" });
        defs.push({ t: "bat" });
        if (stage >= 2) defs.push({ t: stage >= 7 ? "wisp" : "spitter" });
        if (stage >= 4) defs.push({ t: stage >= 7 ? "totem" : "guard" });
        if (stage >= 6) defs.push({ t: stage >= 8 ? "brute" : "hound" });
      } else if (info.pool && info.pool.length) {
        var count = type === "cursed" ? 3 : 3 + Math.min(3, Math.floor((stage - 1) / 2));
        for (var pi2 = 0; pi2 < count; pi2++) {
          var pickType = info.pool[Math.floor(rng() * info.pool.length)];
          if (pi2 === 0) pickType = info.pool[0];
          if ((pickType === "spitter" || pickType === "bat" || pickType === "wisp" || pickType === "totem") && pi2 > 0 && pi2 % 2 === 0) {
            pickType = info.pool.filter(function (t) { return t === "hound" || t === "brute" || t === "guard" || t === "husk"; })[0] || "husk";
          }
          defs.push({ t: pickType });
        }
      } else {
        var n = type === "cursed" ? 3 : 3 + Math.min(3, Math.floor((stage - 1) / 2));
        if (stage === 1) {
          defs.push({ t: "spitter" });
          for (var hi = 1; hi < n; hi++) defs.push({ t: hi % 2 === 1 ? "husk" : "bat" });
        } else {
          defs.push({ t: "guard" });
          defs.push({ t: stage >= 7 ? "wisp" : "spitter" });
          var pool;
          if (stage === 2) pool = ["husk", "bat", "guard", "spitter"];
          else if (stage <= 4) pool = ["husk", "guard", "bat", "spitter", "hound", "husk"];
          else if (stage === 5) pool = ["husk", "guard", "bat", "spitter", "hound", "hound"];
          else if (stage <= 7) pool = ["hound", "guard", "bat", "spitter", "totem", "wisp", "husk"];
          else pool = ["hound", "guard", "bat", "wisp", "totem", "brute", "spitter"];
          for (var ei = 2; ei < n; ei++) {
            var tt = pool[Math.floor(rng() * pool.length)];
            // 避免一屋子全是远程，近战至少占一半
            if ((tt === "spitter" || tt === "bat" || tt === "wisp" || tt === "totem") && ei >= 3 && ei % 2 === 0) tt = stage >= 5 ? (ei % 4 === 0 ? "hound" : "guard") : "husk";
            defs.push({ t: tt });
          }
        }
      }
      var span = Math.max(120, worldW - 150 - 270);
      defs.forEach(function (d, i) {
        var x = defs.length === 1 ? 270 + span * 0.5 : 260 + (i / (defs.length - 1)) * span + (rng() * 24 - 12);
        x = clamp(x, 220, worldW - 130);
        room.enemies.push(makeEnemy(d.t, x, stage, !!d.elite));
      });
    }

    return room;
  }

  function makeEnemy(type, x, stage, elite) {
    var base = ENEMY_BASE[type];
    var hp = Math.round(base.hp * (1 + (stage - 1) * 0.27) * (1 + (elite ? 0.55 : 0)));
    var dmg = Math.round(base.dmg * (1 + (stage - 1) * 0.13) * (elite ? 1.2 : 1));
    var fly = type === "bat" || type === "wisp";
    var e = {
      type: type,
      x: Math.max(20, x),
      y: fly ? 96 + Math.random() * 42 : GY - base.h,
      w: base.w,
      h: base.h,
      vx: 0,
      vy: 0,
      facing: -1,
      hp: hp,
      maxHp: hp,
      dmg: dmg,
      speed: base.speed + stage * 1.5 + (elite ? 5 : 0),
      mode: type === "totem" ? "idle" : type === "wisp" ? "float" : fly ? "hover" : "walk",
      t: 0,
      cool: 0.7 + Math.random() * 1.1,
      stunT: 0,
      hitFlash: 0,
      invuln: 0,
      dead: false,
      deadT: 0,
      elite: !!elite,
      onGround: !fly,
      shieldUp: type === "guard",
      hitOnce: false,
      bob: Math.random() * TAU,
      baseY: 0,
      burstT: 0,
      homeX: Math.max(20, x)
    };
    if (type === "spitter") e.mode = "move";
    return e;
  }

  function makeBoss(x, stage) {
    var info = STAGES[(stage || 5) - 1] || STAGES[4];
    var variant = info.bossVariant || "warden";
    var finalBoss = variant === "mother";
    return {
      type: "boss", x: x, y: GY - (finalBoss ? 48 : 42), w: finalBoss ? 38 : 32, h: finalBoss ? 48 : 42, vx: 0, vy: 0,
      facing: -1, hp: finalBoss ? 920 : 540, maxHp: finalBoss ? 920 : 540, dmg: finalBoss ? 20 : 16, speed: finalBoss ? 46 : 40,
      mode: "intro", t: 0, phase: 1, invuln: 0, hitFlash: 0,
      dead: false, deadT: 0, elite: false, onGround: true,
      shieldUp: false, hitOnce: false, lastAction: "", summonLeft: finalBoss ? 3 : 2,
      variant: variant, finalBoss: finalBoss, name: info.bossName || "回廊看守者",
      stunT: 0, shieldT: 0
    };
  }

  function clearRoom(room) {
    if (room.cleared) return;
    room.cleared = true;
    room.clearTime = G.run.roomTime;
    G.run.roomsCleared++;
    if (room.timedTarget && room.clearTime <= room.timedTarget && !room.timedReward) {
      room.timedReward = true;
      var bonus = 18 + room.stage * 4;
      G.run.gold += bonus;
      addToast("速通奖励 +" + bonus + " ◆");
      spawnFloater(player.x + player.w / 2, player.y - 10, "速通 +" + bonus + "◆", "#ffd166", 8);
      sfx("coin");
    } else if (room.type !== "elite" && room.type !== "boss") {
      addToast("回廊已肃清 · 选择下一层");
    }
    if (room.type === "elite") {
      room.pedestal = { x: Math.round(room.worldW * 0.5), used: false, treasure: false };
      addToast("精英倒下 · 卷轴浮现");
    } else if (room.type === "boss") {
      room.pedestal = { x: Math.round(room.worldW * 0.5), used: false, treasure: false, bossReward: true };
      addToast("守卫倒下 · 收取秘宝并选择前路");
    }
    room.nextChoices = chooseNext(room.stage);
    setupPortals(room);
    sfx("clear");
    updateHud(true);
  }

  /* ---------- 玩家动作 ---------- */

  function spawnDust(x, y, count) {
    var n = count || 4;
    for (var i = 0; i < n; i++) {
      spawnParticle(x + (Math.random() * 10 - 5), y - 1, {
        vx: Math.random() * 50 - 25, vy: -15 - Math.random() * 35,
        life: 0.28 + Math.random() * 0.15, size: 1 + (Math.random() < 0.4 ? 1 : 0),
        color: "rgba(180,210,215,0.5)", gravity: 60
      });
    }
  }

  function spawnParticle(x, y, opts) {
    var room = G.run && G.run.room;
    if (!room) return;
    if (room.particles.length > 280) room.particles.splice(0, room.particles.length - 280);
    room.particles.push({
      x: x, y: y,
      vx: opts.vx || 0, vy: opts.vy || 0,
      life: opts.life || 0.35, maxLife: opts.life || 0.35,
      size: opts.size || 1, color: opts.color || "#ffffff",
      gravity: opts.gravity || 0, bounce: !!opts.bounce
    });
  }

  function spawnParticles(x, y, count, opts) {
    opts = opts || {};
    var speed = opts.speed || 120;
    for (var i = 0; i < count; i++) {
      var a = Math.random() * TAU;
      var s = speed * (0.35 + Math.random() * 0.75);
      spawnParticle(x + (Math.random() * 6 - 3), y + (Math.random() * 6 - 3), {
        vx: Math.cos(a) * s, vy: Math.sin(a) * s - (opts.up || 0),
        life: (opts.life || 0.4) * (0.65 + Math.random() * 0.5),
        size: opts.size || (Math.random() < 0.3 ? 2 : 1),
        color: opts.color || "#ffffff",
        gravity: opts.gravity == null ? 260 : opts.gravity,
        bounce: true
      });
    }
  }

  function spawnFloater(x, y, text, color, size) {
    var room = G.run && G.run.room;
    if (!room) return;
    if (room.floaters.length > 28) room.floaters.shift();
    room.floaters.push({ x: x, y: y, text: text, color: color || "#ffffff", size: size || 8, life: 0.72, maxLife: 0.72 });
  }

  function spawnBolt(x1, y1, x2, y2, color, life) {
    var room = G.run && G.run.room;
    if (!room) return;
    if (room.bolts.length > 24) room.bolts.shift();
    room.bolts.push({ x1: x1, y1: y1, x2: x2, y2: y2, color: color || "#ffe28a", life: life || 0.22, maxLife: life || 0.22, seed: Math.random() * 100 });
  }

  function doJump(isDouble) {
    if (isDouble) {
      player.vy = -352;
      player.airJumps = 0;
      spawnParticles(player.x + player.w / 2, player.y + player.h, 6, { color: "#7ef0ff", speed: 85, life: 0.24, gravity: 0, size: 1 });
      sfx("dbljump");
    } else {
      player.vy = -388;
      player.onGround = false;
      player.onPlatform = false;
      player.coyote = 0;
      player.airJumps = 1;
      player.airRolls = 1;
      spawnDust(player.x + player.w / 2, GY, 4);
      sfx("jump");
    }
  }

  function startAttack(idx) {
    var run = G.run;
    var w = WEAPONS[run.weapon];
    var hit = w.combo[idx % w.combo.length];
    player.attack = { t: 0, dur: hit.dur, hitAt: hit.hitAt, idx: idx % w.combo.length, hitDone: false, queued: false };
    player.comboTimer = 0;
    if (w.kind === "melee") sfx("swing");
  }

  function performAttackHit(hit, idx) {
    var run = G.run;
    var p = player;
    var room = run.room;
    var w = WEAPONS[run.weapon];
    if (w.kind === "ranged") {
      run.projectiles.push({
        friendly: true, kind: "arrow",
        x: p.x + p.w / 2 + p.facing * 8, y: p.y + 9,
        vx: p.facing * hit.speed, vy: 0,
        dmg: hit.dmg, knock: hit.knock, pierce: hit.pierce || 0,
        life: 1.5, color: w.color, hitList: []
      });
      p.vx -= p.facing * 18;
      spawnParticles(p.x + p.w / 2 + p.facing * 9, p.y + 9, 2, { color: w.color, speed: 45, life: 0.14, gravity: 0, size: 1 });
      sfx("shoot");
      return;
    }
    if (w.kind === "scatter") {
      var pellets = hit.pellets || 3;
      var spread = hit.spread || 0.2;
      for (var pi = 0; pi < pellets; pi++) {
        var ang = pellets === 1 ? 0 : (pi / (pellets - 1) - 0.5) * spread;
        run.projectiles.push({
          friendly: true, kind: "pellet",
          x: p.x + p.w / 2 + p.facing * 9, y: p.y + 10 + (pi - (pellets - 1) / 2) * 2,
          vx: p.facing * Math.cos(ang) * hit.speed,
          vy: Math.sin(ang) * hit.speed * 0.55,
          dmg: hit.dmg, knock: hit.knock, pierce: 0,
          life: hit.life || 0.3, color: w.color, hitList: []
        });
      }
      p.vx -= p.facing * 34;
      spawnParticles(p.x + p.w / 2 + p.facing * 10, p.y + 10, 7, { color: w.color, speed: 90, life: 0.2, gravity: 0, size: 1 });
      G.shake = Math.max(G.shake, 0.9);
      sfx("shoot");
      return;
    }
    var x0 = p.facing > 0 ? p.x + 2 : p.x - hit.reach;
    var x1 = p.facing > 0 ? p.x + 2 + hit.reach : p.x + p.w - 2;
    var y0 = p.y + hit.y0;
    var y1 = p.y + hit.y1;
    var any = false;
    room.enemies.forEach(function (e) {
      if (e.dead) return;
      if (overlap(x0, y0, x1 - x0, y1 - y0, e.x, e.y, e.w, e.h)) {
        any = true;
        hitEnemy(e, hit.dmg, {
          knock: hit.knock, lift: hit.lift, heavy: !!hit.heavy,
          srcX: p.x + p.w / 2, srcY: p.y - 6, kind: "melee", breaksGuard: w.breaksGuard
        });
      }
    });
    if (any) {
      G.hitstop = Math.max(G.hitstop, hit.heavy ? 0.06 : 0.032);
      G.shake = Math.max(G.shake, hit.heavy ? 1.8 : 0.8);
      sfx(hit.heavy ? "heavy" : "hit");
    }
  }

  function castSkill() {
    var run = G.run;
    var p = player;
    var room = run.room;
    p.skillCd = skillCooldown(run);
    p.castLock = 0.1;
    p.attack = null;
    p.comboStep = 0;
    p.comboTimer = 0;
    var cx = p.x + p.w / 2;
    var cy = p.y + p.h / 2;
    room.skillFx = { x: cx, y: cy, t: 0, dur: 0.34 };
    var base = (20 + run.tactics * 5) * (1 + run.tactics * 0.08);
    room.enemies.forEach(function (e) {
      if (e.dead) return;
      var ex = e.x + e.w / 2;
      var ey = e.y + e.h / 2;
      if (dist(cx, cy, ex, ey) <= 60 + Math.max(e.w, e.h) * 0.3) {
        hitEnemy(e, base, { knock: 175, lift: -55, heavy: false, kind: "skill", srcX: cx, srcY: cy, skill: true });
      }
    });
    spawnParticles(cx, cy, 16, { color: "#7ef0ff", speed: 170, life: 0.36, gravity: 0 });
    sfx("skill");
    G.shake = Math.max(G.shake, 1.5);
    updateHud(true);
  }

  function useFlask() {
    var run = G.run;
    var p = player;
    var max = maxHp(run);
    if (run.flasks <= 0 || run.hp >= max) return false;
    run.flasks--;
    var heal = Math.round(max * 0.36) + 5;
    var before = run.hp;
    run.hp = Math.min(max, run.hp + heal);
    p.castLock = 0.12;
    p.healFlash = 0.5;
    spawnParticles(p.x + p.w / 2, p.y + p.h / 2, 12, { color: "#8ff0b0", speed: 70, life: 0.55, gravity: -45 });
    spawnFloater(p.x + p.w / 2, p.y - 8, "+" + (run.hp - before), "#8ff0b0", 8);
    sfx("heal");
    updateHud(true);
    return true;
  }

  function startParry() {
    var p = player;
    p.parryT = PARRY_WINDOW;
    p.parryCd = parryCooldown();
    p.parryDir = p.facing;
    p.parryFlash = 0;
    p.attack = null;
    p.comboStep = 0;
    p.comboTimer = 0;
    p.castLock = 0;
    if (p.rollT > 0) {
      p.rollT = 0;
      p.vx *= 0.4;
    }
    if (p.onGround) p.vx *= 0.55;
    spawnParticles(p.x + p.w / 2 + p.facing * 9, p.y + p.h / 2, 5, { color: "#7ef0ff", speed: 75, life: 0.22, gravity: 0, size: 1 });
    sfx("parry");
    updateHud(true);
  }

  function resolveParry() {
    var p = player;
    var run = G.run;
    var room = run && run.room;
    if (!p || !run) return false;
    p.parryT = 0;
    p.parryFlash = 0.36;
    p.invuln = Math.max(p.invuln, PARRY_INVULN);
    p.attack = null;
    p.comboStep = 0;
    p.comboTimer = 0;
    p.castLock = 0;
    var pcx = p.x + p.w / 2;
    var pcy = p.y + p.h / 2;
    var before = run.hp;
    var healAmt = PARRY_HEAL + (run.leech > 0 ? 1 : 0);
    if (run.hp < maxHp(run)) run.hp = Math.min(maxHp(run), run.hp + healAmt);
    var healed = run.hp - before;
    spawnFloater(pcx, p.y - 10, healed > 0 ? "招架! +" + healed : "招架!", "#b9ffe6", 10);
    spawnParticles(pcx, pcy, 18, { color: "#7ef0ff", speed: 190, life: 0.38, gravity: 0 });
    spawnParticles(pcx + p.parryDir * 10, pcy, 8, { color: "#ffd166", speed: 120, life: 0.3, gravity: 180, size: 1 });
    G.shake = Math.max(G.shake, 2.2);
    G.hitstop = Math.max(G.hitstop, 0.055);
    sfx("parry_hit");
    var hitAny = false;
    if (room) {
      var foes = room.enemies.slice();
      for (var i = 0; i < foes.length; i++) {
        var e = foes[i];
        if (!e || e.dead || e.invuln > 0) continue;
        var ex = e.x + e.w / 2;
        var ey = e.y + e.h / 2;
        if (dist(pcx, pcy, ex, ey) > PARRY_RADIUS + Math.max(e.w, e.h) * 0.4) continue;
        hitAny = true;
        if (e.type === "guard") e.shieldUp = false;
        hitEnemy(e, 10 + run.tactics * 3, {
          knock: 130, lift: -30, heavy: false, kind: "parry", breaksGuard: true,
          srcX: pcx, srcY: pcy
        });
        if (!e.dead) spawnFloater(ex, e.y - 14, e.type === "guard" ? "破盾!" : "反击!", "#ffd166", 8);
      }
    }
    if (hitAny) addToast("招架成功 · 破盾反击");
    updateHud(true);
    return true;
  }

  function hurtPlayer(amount, sourceX, opts) {
    opts = opts || {};
    var run = G.run;
    var p = player;
    if (!run || !p || p.dead || G.state !== "playing" || G.pending) return;
    if (G.cheat) return;
    if (p.invuln > 0 || p.rollT > 0) return;
    if (p.parryT > 0 && !opts.hazard) {
      var pdir = p.parryDir || p.facing;
      if ((sourceX - (p.x + p.w / 2)) * pdir >= -4) {
        resolveParry();
        return;
      }
      p.parryT = 0;
      p.parryFlash = 0;
    }
    var dmg = Math.max(1, Math.round(amount));
    var curseBurst = false;
    if (run.curse > 0 && !opts.ignoreCurse) {
      run.curse = 0;
      dmg = Math.round(dmg * 1.35) + 2;
      curseBurst = true;
    }
    run.hp = Math.max(0, run.hp - dmg);
    p.invuln = 0.85;
    p.hurtFlash = 0.32;
    p.attack = null;
    p.comboStep = 0;
    p.comboTimer = 0;
    p.castLock = 0;
    p.rollT = 0;
    var dir = (p.x + p.w / 2) < sourceX ? -1 : 1;
    p.vx = dir * (opts.knock == null ? 150 : opts.knock);
    p.vy = -150;
    p.onGround = false;
    p.onPlatform = false;
    G.shake = Math.max(G.shake, curseBurst ? 2.5 : 1.7);
    G.hitstop = Math.max(G.hitstop, 0.04);
    spawnFloater(p.x + p.w / 2, p.y - 4, "-" + dmg, curseBurst ? "#ff7ac8" : "#ff8b8b", 9);
    spawnParticles(p.x + p.w / 2, p.y + p.h / 2, 10, { color: curseBurst ? "#ff7ac8" : "#ff7a7a", speed: 150, life: 0.36, gravity: 260 });
    sfx("hurt");
    if (curseBurst) addToast("诅咒反噬！缠身诅咒已解除");
    updateHud(true);
    if (run.hp <= 0) die();
  }

  function die() {
    var p = player;
    var run = G.run;
    if (p.dead || G.pending) return;
    p.dead = true;
    p.deadT = 0;
    p.hp = 0;
    run.hp = 0;
    p.attack = null;
    p.parryT = 0;
    p.parryFlash = 0;
    p.rollT = 0;
    p.vx = 0;
    p.vy = 0;
    G.shake = 2.8;
    spawnParticles(p.x + p.w / 2, p.y + p.h / 2, 26, { color: "#7ef0ff", speed: 190, life: 0.7, gravity: 220 });
    sfx("die");
    resetInput();
    dom.prompt.hidden = true;
    G.pending = { victory: false, delay: 0.95, reason: "death" };
    updateHud(true);
  }

  function updatePlayer(dt) {
    var run = G.run;
    var p = player;
    var room = run.room;
    var gravScale = room.hazard === "gravity" && room.hazardActive > 0 ? 1.7 : 1;
    p.invuln = Math.max(0, p.invuln - dt);
    p.hurtFlash = Math.max(0, p.hurtFlash - dt);
    p.healFlash = Math.max(0, p.healFlash - dt);
    p.castLock = Math.max(0, p.castLock - dt);
    p.skillCd = Math.max(0, p.skillCd - dt);
    p.rollCd = Math.max(0, p.rollCd - dt);
    p.parryCd = Math.max(0, p.parryCd - dt);
    p.parryT = Math.max(0, p.parryT - dt);
    p.parryFlash = Math.max(0, p.parryFlash - dt);
    p.comboTimer = Math.max(0, p.comboTimer - dt);
    p.dropT = Math.max(0, p.dropT - dt);
    if (p.comboTimer <= 0 && !p.attack) p.comboStep = 0;
    p.animT += dt;

    if (buf.interact > 0) {
      buf.interact = 0;
      var interacted = handleInteract();
      if (interacted) return;
    }

    if (p.dead) return;

    var mx = (isDown("right") ? 1 : 0) - (isDown("left") ? 1 : 0);
    var moveScale = 1;
    if (!keys.left && !keys.right && Math.abs(touch.stickX) > 0.28) {
      moveScale = Math.min(1, Math.max(0.35, Math.abs(touch.stickX)));
    }
    var heldJump = jumpHeld();

    if (isDown("down") && buf.jump > 0 && p.onGround && p.onPlatform && p.rollT <= 0) {
      p.dropT = 0.24;
      p.onGround = false;
      p.onPlatform = false;
      p.y += 3;
      p.vy = 40;
      buf.jump = 0;
    }

    if (buf.parry > 0 && p.parryCd <= 0) {
      buf.parry = 0;
      startParry();
    }

    if (buf.jump > 0 && (!p.attack || p.attack.hitDone)) {
      var jumped = false;
      if (p.onGround || p.coyote > 0) {
        if (p.rollT > 0) { p.rollT = 0; p.vx *= 0.45; }
        p.coyote = 0;
        doJump(false);
        jumped = true;
      } else if (p.airJumps > 0) {
        if (p.rollT > 0) { p.rollT = 0; p.vx *= 0.45; }
        p.airJumps--;
        doJump(true);
        jumped = true;
      }
      if (jumped) {
        if (p.attack) {
          var combo = WEAPONS[run.weapon].combo;
          p.comboStep = (p.attack.idx + 1) % combo.length;
          p.comboTimer = combo.length > 1 ? 0.42 : 0.26;
          p.attack = null;
        }
        p.castLock = 0;
        buf.jump = 0;
      }
    }
    if (!heldJump && p.vy < -210) p.vy = -210;

    if (buf.roll > 0 && p.rollT <= 0 && p.rollCd <= 0) {
      var airRoll = !p.onGround;
      if (!airRoll || p.airRolls > 0) {
        if (airRoll) p.airRolls--;
        p.rollT = airRoll ? 0.2 : 0.22;
        p.rollDir = mx !== 0 ? mx : p.facing;
        p.facing = p.rollDir;
        p.rollCd = Math.max(0.2, 0.5 * (1 - 0.15 * run.swift));
        p.rollSpeed = airRoll ? 230 : 244;
        p.attack = null;
        p.comboStep = 0;
        p.comboTimer = 0;
        p.parryT = 0;
        p.castLock = 0;
        p.vx = p.rollDir * p.rollSpeed;
        p.vy = airRoll ? p.vy * 0.18 : 0;
        buf.roll = 0;
        sfx("roll");
        if (airRoll) {
          spawnParticles(p.x + p.w / 2, p.y + p.h / 2, 6, { color: "#7ef0ff", speed: 70, life: 0.24, gravity: 0, size: 1 });
        } else {
          spawnDust(p.x + p.w / 2, p.y + p.h, 5);
        }
      }
    }

    if (p.rollT > 0) {
      p.rollT = Math.max(0, p.rollT - dt);
      p.vx = p.rollDir * p.rollSpeed;
      p.vy = Math.min(680, p.vy + GRAV * gravScale * dt);
      p.rollTrailT -= dt;
      if (p.rollTrailT <= 0) {
        p.rollTrailT = 0.035;
        spawnParticle(p.x + p.w / 2 - p.rollDir * 3, p.y + p.h - 6, { vx: -p.rollDir * 18, vy: -12, life: 0.2, size: 2, color: "rgba(126,240,255,0.35)", gravity: 0 });
      }
      if (p.rollT <= 0) p.vx *= 0.3;
    } else {
      if (buf.attack > 0) {
        if (!p.attack) {
          startAttack(p.comboTimer > 0 ? p.comboStep : 0);
          buf.attack = 0;
        } else if (!p.attack.queued && (p.attack.hitDone || p.attack.t >= p.attack.hitAt)) {
          p.attack.queued = true;
          buf.attack = 0;
        }
      }
      if (buf.skill > 0 && p.castLock <= 0 && p.skillCd <= 0) {
        buf.skill = 0;
        castSkill();
      }
      if (buf.flask > 0 && p.castLock <= 0) {
        buf.flask = 0;
        useFlask();
      }

      if (p.attack) {
        var a = p.attack;
        a.t += dt;
        if (!a.hitDone && a.t >= a.hitAt) {
          a.hitDone = true;
          performAttackHit(WEAPONS[run.weapon].combo[a.idx], a.idx);
        }
        if (a.t >= a.dur) {
          var comboW = WEAPONS[run.weapon].combo;
          var next = (a.idx + 1) % comboW.length;
          if (a.queued) {
            p.attack = null;
            startAttack(next);
          } else {
            p.attack = null;
            p.comboStep = next;
            p.comboTimer = comboW.length > 1 ? 0.42 : 0.26;
          }
        }
      }

      var speed = 132 * (1 + 0.06 * run.swift);
      var accel = p.onGround ? 1500 : 1100;
      if (mx !== 0 && p.vx * mx < 0) accel *= 2.2;
      var targetVx = mx * speed * moveScale;
      if (p.attack) targetVx *= WEAPONS[run.weapon].kind === "ranged" ? 0.62 : 0.45;
      if (p.castLock > 0) targetVx *= 0.65;
      if (p.parryT > 0) targetVx *= 0.5;
      p.vx = approach(p.vx, targetVx, accel * dt);
      if (mx !== 0 && !p.attack && p.castLock <= 0 && p.parryT <= 0) p.facing = mx;
      p.vy = Math.min(680, p.vy + GRAV * gravScale * dt);
    }

    var prevBottom = p.y + p.h;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.x < 4) { p.x = 4; if (p.vx < 0) p.vx = 0; }
    if (p.x + p.w > room.worldW - 4) { p.x = room.worldW - 4 - p.w; if (p.vx > 0) p.vx = 0; }

    var wasGrounded = p.onGround;
    var landY = null;
    var onPlat = false;
    if (p.vy >= 0) {
      if (prevBottom <= GY + 0.5 && p.y + p.h >= GY) landY = GY;
      if (p.dropT <= 0) {
        for (var i = 0; i < room.platforms.length; i++) {
          var pl = room.platforms[i];
          if (p.x + p.w <= pl.x + 1 || p.x >= pl.x + pl.w - 1) continue;
          if (prevBottom <= pl.y + 0.5 && p.y + p.h >= pl.y) {
            if (landY === null || pl.y < landY) {
              landY = pl.y;
              onPlat = true;
            }
          }
        }
      }
    }
    p.onGround = false;
    p.onPlatform = false;
    if (landY !== null) {
      var impact = p.vy;
      p.y = landY - p.h;
      p.vy = 0;
      p.onGround = true;
      p.onPlatform = onPlat && landY < GY;
      p.airJumps = 1;
      p.airRolls = 1;
      p.coyote = 0.1;
      if (!wasGrounded && impact > 240) {
        spawnDust(p.x + p.w / 2, landY, impact > 420 ? 8 : 4);
      }
    } else {
      p.coyote = Math.max(0, p.coyote - dt);
    }
  }

  /* ---------- 战斗 ---------- */

  function hitEnemy(e, baseDmg, opts) {
    opts = opts || {};
    if (e.dead) return;
    if (e.invuln > 0) {
      spawnFloater(e.x + e.w / 2, e.y - 7, "免疫", "#b9c6d6", 7);
      return;
    }
    var blocked = false;
    if (e.type === "guard" && e.shieldUp && !opts.breaksGuard) {
      var ecx = e.x + e.w / 2;
      if (((opts.srcX || 0) - ecx) * e.facing > 0) blocked = true;
    }
    var roll = rollDamage(baseDmg);
    var dmg = roll.amount;
    if (blocked) {
      dmg = Math.max(1, Math.round(roll.amount * 0.15));
      roll.crit = false;
    }
    e.hp -= dmg;
    e.hitFlash = 0.15;
    if (!blocked && run && run.storm > 0 && (opts.kind === "melee" || opts.kind === "ranged" || opts.kind === "pellet") && Math.random() < Math.min(0.7, 0.18 + 0.09 * run.storm)) {
      chainStorm(e);
    }
    if (e.hp <= 0) {
      spawnFloater(e.x + e.w / 2, e.y - 6, blocked ? "格挡" : "-" + dmg + (roll.crit ? "!" : ""), blocked ? "#9fb4c8" : roll.crit ? "#ffe16a" : "#fff3d6", roll.crit ? 9 : 8);
      killEnemy(e);
      return;
    }
    if (blocked) {
      spawnFloater(e.x + e.w / 2, e.y - 6, "格挡", "#bfe9ff", 8);
      spawnParticles(e.x + e.w / 2 + e.facing * 8, e.y + 10, 5, { color: "#bfe9ff", speed: 90, life: 0.22, gravity: 160 });
      sfx("block");
      return;
    }
    var dir = ((opts.srcX || 0) <= e.x + e.w / 2) ? 1 : -1;
    if (opts.knock && e.type !== "boss") {
      var factor = e.elite ? 0.55 : 1;
      e.vx += dir * opts.knock * factor;
      if (opts.lift && e.type !== "bat") {
        e.vy = opts.lift * (e.elite ? 0.55 : 1);
        e.onGround = false;
      }
    } else if (opts.knock && e.type === "boss") {
      e.vx += dir * opts.knock * 0.08;
    }
    if (opts.kind === "melee" || opts.kind === "skill" || opts.kind === "parry") {
      if (e.type === "boss" && opts.kind === "parry") {
        e.stunT = Math.max(e.stunT, 0.42);
        e.mode = "stun";
        e.t = 0;
        e.vx = 0;
      } else if (e.type !== "boss" && (e.type !== "bat" || opts.kind === "parry" || opts.kind === "skill")) {
        e.stunT = Math.max(e.stunT, opts.kind === "skill" ? 0.55 : (opts.heavy ? 0.34 : 0.16));
      }
      if (e.type === "boss") {
        // Boss 不会被普通攻击打断，但在蓄力时略有停顿反馈
      }
    }
    spawnFloater(e.x + e.w / 2, e.y - 6, "-" + dmg + (roll.crit ? "!" : ""), roll.crit ? "#ffe16a" : "#fff3d6", roll.crit ? 9 : 8);
    spawnParticles(e.x + e.w / 2, e.y + e.h / 2, opts.kind === "skill" ? 8 : 6, {
      color: blocked ? "#bfe9ff" : opts.kind === "skill" ? "#7ef0ff" : "#ffd08a",
      speed: 60 + (opts.heavy ? 60 : 0), life: 0.28, gravity: 220
    });
    if (e.type === "boss" && e.phase === 1 && e.hp <= e.maxHp * 0.5 && e.hp > 0) startBossPhase(e);
  }

  function chainStorm(source) {
    var run = G.run;
    var room = run && run.room;
    if (!room || !source) return;
    var sx = source.x + source.w / 2;
    var sy = source.y + source.h / 2;
    var targets = [];
    for (var i = 0; i < room.enemies.length; i++) {
      var e = room.enemies[i];
      if (e === source || e.dead || e.invuln > 0) continue;
      if (dist(sx, sy, e.x + e.w / 2, e.y + e.h / 2) <= 118) targets.push(e);
    }
    targets.sort(function (a, b) {
      return dist(sx, sy, a.x + a.w / 2, a.y + a.h / 2) - dist(sx, sy, b.x + b.w / 2, b.y + b.h / 2);
    });
    targets = targets.slice(0, 2);
    if (!targets.length) return;
    var dmg = 6 + run.tactics * 2 + run.storm * 3;
    var fromX = sx;
    var fromY = source.y - 2;
    targets.forEach(function (e) {
      var tx = e.x + e.w / 2;
      var ty = e.y + e.h / 2;
      spawnBolt(fromX, fromY, tx, ty, "#ffe28a", 0.22);
      spawnParticles(tx, ty, 5, { color: "#fff3b0", speed: 90, life: 0.24, gravity: 40, size: 1 });
      sfx("parry_hit");
      hitEnemy(e, dmg, { kind: "storm", srcX: fromX, srcY: fromY, knock: 18 });
    });
  }

  function killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    e.deadT = 0;
    e.hp = 0;
    var run = G.run;
    var room = run.room;
    if (e.type === "boss") {
      run.kills++;
      run.bossDown = true;
      G.shake = 3;
      spawnParticles(e.x + e.w / 2, e.y + e.h / 2, 40, { color: "#c18cff", speed: 240, life: 0.9, gravity: 160 });
      spawnParticles(e.x + e.w / 2, e.y + e.h / 2, 20, { color: "#ff5d8a", speed: 190, life: 0.8, gravity: 90 });
      sfx("die");
      sfx("slam");
      room.enemies.forEach(function (o) {
        if (o !== e && !o.dead) {
          o.dead = true;
          o.deadT = 0.12;
          o.hp = 0;
          spawnParticles(o.x + o.w / 2, o.y + o.h / 2, 8, { color: "#c18cff", speed: 110, life: 0.4, gravity: 120 });
        }
      });
      run.projectiles = run.projectiles.filter(function (pr) { return pr.friendly; });
      resetInput();
      dom.prompt.hidden = true;
      if (e.finalBoss) {
        G.pending = { victory: true, delay: 1.35, reason: "victory" };
      } else {
        var nextWorld = WORLDS[Math.floor(run.stage / 5)] || null;
        if (nextWorld) {
          addToast(e.name + " 倒下了 · 裂缝通往「" + nextWorld.name + "」");
        }
        G.pending = { bossClear: true, delay: 1.25, room: room };
      }
      updateHud(true);
      return;
    }
    run.kills++;
    var col = e.type === "guard" ? "#9ac0cf" : e.type === "spitter" ? "#c59bff" : e.type === "bat" ? "#ffcf7a" : "#ff9f6e";
    spawnParticles(e.x + e.w / 2, e.y + e.h / 2, e.elite ? 18 : 9, { color: col, speed: 130, life: 0.5, gravity: 280 });
    sfx("hit");
    var goldCount = e.elite ? 4 : (1 + (Math.random() < 0.5 ? 1 : 0));
    var goldVal = 1 + (e.elite ? 2 : 0) + Math.floor(run.stage / 2);
    for (var i = 0; i < goldCount; i++) {
      addPickup("gold", e.x + e.w / 2, e.y + e.h / 2 - 4, goldVal);
    }
    var cellChance = e.elite ? 1 : (e.type === "guard" || e.type === "spitter" ? 0.28 : 0.14) + run.stage * 0.02;
    if (Math.random() < cellChance) addPickup("cell", e.x + e.w / 2, e.y + e.h / 2 - 4, 1);
    if (Math.random() < 0.07) addPickup("heart", e.x + e.w / 2, e.y + e.h / 2 - 4, 1);
    if (run.leech > 0 && run.hp < maxHp(run)) {
      run.hp = Math.min(maxHp(run), run.hp + Math.min(3, run.leech));
    }
    if (run.curse > 0) {
      run.curse--;
      if (run.curse <= 0) {
        spawnParticles(player.x + player.w / 2, player.y + player.h / 2, 14, { color: "#8ff0b0", speed: 110, life: 0.5, gravity: -20 });
        addToast("诅咒解除 · 回廊松了一口气");
        sfx("heal");
      }
      updateHud(true);
    }
  }

  /* ---------- 敌人 AI ---------- */

  function stepGroundEnemy(e, dt) {
    if (e.onGround) {
      e.y = GY - e.h;
      e.vy = 0;
    } else {
      e.vy += GRAV * dt;
      e.y += e.vy * dt;
      if (e.y + e.h >= GY) {
        e.y = GY - e.h;
        e.vy = 0;
        e.onGround = true;
        e.vx *= 0.6;
      }
    }
  }

  function updateEnemies(dt) {
    var run = G.run;
    var room = run.room;
    var p = player;
    var list = room.enemies;
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      if (e.invuln > 0) e.invuln = Math.max(0, e.invuln - dt);
      if (e.dead) { e.deadT += dt; continue; }
      if (e.stunT > 0) e.stunT = Math.max(0, e.stunT - dt);
      if (e.type === "husk") updateHusk(e, dt, p, room);
      else if (e.type === "guard") updateGuard(e, dt, p, room);
      else if (e.type === "spitter") updateSpitter(e, dt, p, room);
      else if (e.type === "bat") updateBat(e, dt, p, room);
      else if (e.type === "hound") updateHound(e, dt, p, room);
      else if (e.type === "totem") updateTotem(e, dt, p, room);
      else if (e.type === "wisp") updateWisp(e, dt, p, room);
      else if (e.type === "brute") updateBrute(e, dt, p, room);
      else if (e.type === "boss") updateBoss(e, dt, p, room);
    }
    list = list.filter(function (en) { return !(en.dead && en.deadT >= 0.34); });
    room.enemies = list;
  }

  function enemyStunned(e, dt) {
    if (e.stunT > 0) {
      e.mode = "stun";
      e.t = 0;
      e.vx = approach(e.vx, 0, 520 * dt);
      e.shieldUp = false;
      return true;
    }
    if (e.mode === "stun") {
      e.mode = "recover";
      e.t = 0;
    }
    return false;
  }

  function updateHusk(e, dt, p, room) {
    stepGroundEnemy(e, dt);
    if (enemyStunned(e, dt)) { applyEnemyX(e, room, dt); return; }
    var dx = (p.x + p.w / 2) - (e.x + e.w / 2);
    if (e.mode === "recover" && e.t === 0 && e.shieldUp === undefined) e.shieldUp = false;
    if (e.mode === "windup") {
      e.t += dt;
      e.vx = 0;
      if (e.t >= 0.34) { e.mode = "lunge"; e.t = 0; e.hitOnce = false; e.vx = e.facing * 126; }
    } else if (e.mode === "lunge") {
      e.t += dt;
      e.vx = e.facing * 126;
      if (!e.hitOnce && overlap(e.x, e.y, e.w, e.h, p.x, p.y, p.w, p.h)) {
        e.hitOnce = true;
        hurtPlayer(e.dmg, e.x + e.w / 2);
      }
      if (e.t >= 0.2) { e.mode = "recover"; e.t = 0; e.vx = 0; }
    } else if (e.mode === "recover") {
      e.t += dt;
      e.vx = approach(e.vx, 0, 500 * dt);
      if (e.t >= 0.46) { e.mode = "walk"; e.t = 0; }
    } else {
      e.mode = "walk";
      e.facing = dx >= 0 ? 1 : -1;
      if (Math.abs(dx) < 78) e.vx = approach(e.vx, e.facing * e.speed, 240 * dt);
      else e.vx = approach(e.vx, 0, 320 * dt);
      if (Math.abs(dx) < 26 && Math.abs((p.y + p.h) - (e.y + e.h)) < 34) {
        e.mode = "windup";
        e.t = 0;
        e.vx = 0;
        sfx("telegraph");
      }
    }
    applyEnemyX(e, room, dt);
  }

  function updateGuard(e, dt, p, room) {
    stepGroundEnemy(e, dt);
    if (enemyStunned(e, dt)) { applyEnemyX(e, room, dt); return; }
    var dx = (p.x + p.w / 2) - (e.x + e.w / 2);
    if (e.mode === "windup") {
      e.shieldUp = true;
      e.t += dt;
      e.vx = 0;
      if (e.t >= 0.42) { e.mode = "bash"; e.t = 0; e.hitOnce = false; e.shieldUp = false; e.vx = e.facing * 170; }
    } else if (e.mode === "bash") {
      e.shieldUp = false;
      e.t += dt;
      e.vx = e.facing * 150;
      if (!e.hitOnce && overlap(e.x, e.y, e.w, e.h, p.x, p.y, p.w, p.h)) {
        e.hitOnce = true;
        hurtPlayer(e.dmg, e.x + e.w / 2, { knock: 170 });
      }
      if (e.t >= 0.22) { e.mode = "recover"; e.t = 0; e.vx = 0; }
    } else if (e.mode === "recover") {
      e.shieldUp = false;
      e.t += dt;
      e.vx = approach(e.vx, 0, 600 * dt);
      if (e.t >= 0.58) { e.mode = "walk"; e.t = 0; e.shieldUp = true; }
    } else {
      e.mode = "walk";
      e.shieldUp = true;
      e.facing = dx >= 0 ? 1 : -1;
      if (Math.abs(dx) > 34) e.vx = approach(e.vx, e.facing * e.speed, 220 * dt);
      else e.vx = approach(e.vx, 0, 300 * dt);
      if (Math.abs(dx) < 56 && Math.abs((p.y + p.h) - (e.y + e.h)) < 40 && p.rollT <= 0) {
        e.mode = "windup";
        e.t = 0;
        e.vx = 0;
        sfx("telegraph");
      }
    }
    applyEnemyX(e, room, dt);
  }

  function updateSpitter(e, dt, p, room) {
    stepGroundEnemy(e, dt);
    if (enemyStunned(e, dt)) { applyEnemyX(e, room, dt); return; }
    var dx = (p.x + p.w / 2) - (e.x + e.w / 2);
    var dy = (p.y + p.h / 2) - (e.y + 7);
    if (e.mode === "windup") {
      e.t += dt;
      e.vx = approach(e.vx, 0, 500 * dt);
      if (e.t >= 0.46) {
        var d = Math.sqrt(dx * dx + dy * dy) || 1;
        var sp = 118 + room.stage * 5;
        G.run.projectiles.push({
          friendly: false, kind: "orb",
          x: e.x + e.w / 2, y: e.y + 7,
          vx: dx / d * sp, vy: dy / d * sp,
          dmg: e.dmg, life: 4, color: "#c58bff", r: 3
        });
        sfx("orb");
        e.mode = "recover";
        e.t = 0;
        e.cool = 1.5 + Math.random() * 0.7;
      }
    } else if (e.mode === "recover") {
      e.t += dt;
      e.vx = approach(e.vx, 0, 420 * dt);
      if (e.t >= 0.8) { e.mode = "move"; e.t = 0; }
    } else {
      e.mode = "move";
      e.cool = Math.max(0, e.cool - dt);
      e.facing = dx >= 0 ? 1 : -1;
      var adx = Math.abs(dx);
      if (adx < 80) e.vx = approach(e.vx, (dx >= 0 ? -1 : 1) * e.speed * 0.9, 180 * dt);
      else if (adx > 155) e.vx = approach(e.vx, (dx >= 0 ? 1 : -1) * e.speed * 0.6, 180 * dt);
      else e.vx = approach(e.vx, 0, 260 * dt);
      if (e.cool <= 0 && adx < 240) {
        e.mode = "windup";
        e.t = 0;
        sfx("telegraph");
      }
    }
    applyEnemyX(e, room, dt);
  }

  function updateBat(e, dt, p, room) {
    if (enemyStunned(e, dt)) {
      e.vx = approach(e.vx, 0, 260 * dt);
      e.vy = approach(e.vy, 70, 200 * dt);
      integrateBat(e, room, dt);
      return;
    }
    var pcx = p.x + p.w / 2;
    var pcy = p.y + p.h / 2;
    var cx = e.x + e.w / 2;
    var cy = e.y + e.h / 2;
    e.cool = Math.max(0, e.cool - dt);
    if (e.mode === "aim") {
      e.t += dt;
      e.vy = approach(e.vy, 0, 300 * dt);
      e.vx = approach(e.vx, 0, 300 * dt);
      if (e.t >= 0.32) {
        var dx = pcx - cx;
        var dy = pcy - cy;
        var d = Math.sqrt(dx * dx + dy * dy) || 1;
        var sp = 150 + room.stage * 4;
        e.vx = dx / d * sp;
        e.vy = dy / d * sp;
        e.mode = "dive";
        e.t = 0;
        e.hitOnce = false;
      }
    } else if (e.mode === "dive") {
      e.t += dt;
      if (!e.hitOnce && overlap(e.x - 1, e.y - 1, e.w + 2, e.h + 2, p.x, p.y, p.w, p.h)) {
        e.hitOnce = true;
        hurtPlayer(e.dmg, e.x + e.w / 2, { knock: 110 });
      }
      if (e.t >= 0.48) { e.mode = "retreat"; e.t = 0; }
    } else if (e.mode === "retreat") {
      e.t += dt;
      e.vy = approach(e.vy, -80, 180 * dt);
      e.vx = approach(e.vx, 0, 120 * dt);
      if (e.t >= 0.55) { e.mode = "hover"; e.t = 0; e.cool = 1.3 + Math.random() * 0.7; }
    } else {
      e.mode = "hover";
      e.bob += dt * 4;
      e.facing = pcx >= cx ? 1 : -1;
      var targetX = pcx - e.facing * 26;
      var targetY = clamp(100 + Math.sin(e.bob) * 10, 64, 154);
      e.vx = approach(e.vx, clamp((targetX - cx) * 0.9, -1, 1) * e.speed, 160 * dt);
      e.vy = approach(e.vy, (targetY - cy) * 2.2, 200 * dt);
      if (e.cool <= 0 && Math.abs(pcx - cx) < 175 && p.y + p.h > 60) {
        e.mode = "aim";
        e.t = 0;
        e.vx = 0;
        e.vy = 0;
        sfx("telegraph");
      }
    }
    integrateBat(e, room, dt);
  }

  function updateHound(e, dt, p, room) {
    stepGroundEnemy(e, dt);
    if (enemyStunned(e, dt)) { applyEnemyX(e, room, dt); return; }
    var pcx = p.x + p.w / 2;
    var dx = pcx - (e.x + e.w / 2);
    e.cool = Math.max(0, e.cool - dt);
    if (e.mode === "windup") {
      e.t += dt;
      e.vx = approach(e.vx, 0, 700 * dt);
      if (e.t >= 0.28) {
        e.mode = "dash";
        e.t = 0;
        e.hitOnce = false;
        e.vx = e.facing * (215 + room.stage * 4);
        sfx("telegraph");
      }
    } else if (e.mode === "dash") {
      e.t += dt;
      if (!e.hitOnce && overlap(e.x, e.y, e.w, e.h, p.x, p.y, p.w, p.h)) {
        e.hitOnce = true;
        hurtPlayer(e.dmg, e.x + e.w / 2, { knock: 125 });
      }
      if (e.t >= 0.3 || Math.abs(e.vx) < 50) {
        e.mode = "recover";
        e.t = 0;
        e.vx *= 0.25;
      }
    } else if (e.mode === "recover") {
      e.t += dt;
      e.vx = approach(e.vx, 0, 560 * dt);
      if (e.t >= 0.5) {
        e.mode = "walk";
        e.t = 0;
        e.cool = 0.55 + Math.random() * 0.45;
      }
    } else {
      e.mode = "walk";
      e.facing = dx >= 0 ? 1 : -1;
      var adx = Math.abs(dx);
      if (e.cool <= 0 && adx < 155 && Math.abs((p.y + p.h) - (e.y + e.h)) < 38) {
        e.mode = "windup";
        e.t = 0;
        e.vx = 0;
        sfx("telegraph");
      } else if (adx > 62) {
        e.vx = approach(e.vx, e.facing * e.speed, 280 * dt);
      } else {
        e.vx = approach(e.vx, -e.facing * e.speed * 0.35, 250 * dt);
      }
    }
    applyEnemyX(e, room, dt);
  }

  function updateTotem(e, dt, p, room) {
    e.y = GY - e.h;
    e.onGround = true;
    e.vx = 0;
    if (enemyStunned(e, dt)) return;
    var pcx = p.x + p.w / 2;
    var pcy = p.y + p.h / 2;
    e.facing = pcx >= e.x + e.w / 2 ? 1 : -1;
    e.cool = Math.max(0, e.cool - dt);
    if (e.mode === "charge") {
      e.t += dt;
      if (e.t >= 0.62) {
        var cx = e.x + e.w / 2;
        var cy = e.y + 8;
        var base = Math.atan2(pcy - cy, pcx - cx);
        var n = room.stage >= 8 ? 5 : 3;
        for (var i = 0; i < n; i++) {
          var ang = base + (i - (n - 1) / 2) * 0.23;
          var sp = 100 + room.stage * 4;
          G.run.projectiles.push({
            friendly: false, kind: "orb", x: cx, y: cy,
            vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
            dmg: e.dmg, life: 4, color: "#ff9a6b", r: 3
          });
        }
        e.mode = "idle";
        e.t = 0;
        e.cool = 1.9 + Math.random() * 0.5;
        sfx("orb");
      }
    } else {
      e.mode = "idle";
      e.t += dt;
      if (e.cool <= 0 && Math.abs(pcx - (e.x + e.w / 2)) < 330) {
        e.mode = "charge";
        e.t = 0;
        sfx("telegraph");
      }
    }
  }

  function updateWisp(e, dt, p, room) {
    var pcx = p.x + p.w / 2;
    var pcy = p.y + p.h / 2;
    var cx = e.x + e.w / 2;
    var cy = e.y + e.h / 2;
    e.cool = Math.max(0, e.cool - dt);
    if (e.stunT > 0) {
      e.stunT = Math.max(0, e.stunT - dt);
      e.vx = approach(e.vx, 0, 260 * dt);
      e.vy = approach(e.vy, 70, 200 * dt);
      e.mode = "stun";
      integrateBat(e, room, dt);
      return;
    }
    if (e.mode === "stun") { e.mode = "float"; e.t = 0; }
    if (e.mode === "windup") {
      e.t += dt;
      e.vx = approach(e.vx, 0, 420 * dt);
      e.vy = approach(e.vy, 0, 420 * dt);
      if (e.t >= 0.46) {
        var base = Math.atan2(pcy - cy, pcx - cx);
        var n = room.stage >= 12 ? 4 : 3;
        for (var i = 0; i < n; i++) {
          var ang = base + (i - (n - 1) / 2) * 0.26;
          var sp = 112 + room.stage * 3;
          G.run.projectiles.push({
            friendly: false, kind: "orb", x: cx, y: cy,
            vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
            dmg: e.dmg, life: 4, color: "#b98cff", r: 3
          });
        }
        e.mode = "recover";
        e.t = 0;
        e.cool = 1.3 + Math.random() * 0.7;
        sfx("shoot");
      }
    } else if (e.mode === "recover") {
      e.t += dt;
      e.vy = approach(e.vy, -20, 160 * dt);
      e.vx = approach(e.vx, 0, 180 * dt);
      if (e.t >= 0.55) { e.mode = "float"; e.t = 0; }
    } else {
      e.mode = "float";
      e.bob += dt * 3.6;
      e.facing = pcx >= cx ? 1 : -1;
      var targetX = pcx - e.facing * 86;
      var targetY = 92 + Math.sin(e.bob) * 18 + (room.stage % 2 ? 12 : 0);
      e.vx = approach(e.vx, clamp((targetX - cx) * 1.1, -1, 1) * e.speed, 170 * dt);
      e.vy = approach(e.vy, (targetY - cy) * 2.1, 190 * dt);
      if (e.cool <= 0 && Math.abs(pcx - cx) < 270) {
        e.mode = "windup";
        e.t = 0;
        sfx("telegraph");
      }
    }
    integrateBat(e, room, dt);
  }

  function updateBrute(e, dt, p, room) {
    stepGroundEnemy(e, dt);
    if (enemyStunned(e, dt)) { applyEnemyX(e, room, dt); return; }
    var pcx = p.x + p.w / 2;
    var dx = pcx - (e.x + e.w / 2);
    e.cool = Math.max(0, e.cool - dt);
    if (e.mode === "slam_wind") {
      e.t += dt;
      e.vx = approach(e.vx, 0, 700 * dt);
      if (e.t >= 0.64) {
        e.mode = "slam";
        e.t = 0;
        G.shake = Math.max(G.shake, 2.4);
        var cx = e.x + e.w / 2;
        spawnParticles(cx, GY - 3, 18, { color: "#ffcf7a", speed: 200, life: 0.45, gravity: 360 });
        spawnShock(cx, -1, 125, Math.round(e.dmg * 0.68));
        spawnShock(cx, 1, 125, Math.round(e.dmg * 0.68));
        if (overlap(cx - 30, GY - 20, 60, 20, p.x, p.y, p.w, p.h)) {
          hurtPlayer(e.dmg, cx, { knock: 190 });
        }
        sfx("slam");
      }
    } else if (e.mode === "slam") {
      e.t += dt;
      e.vx = approach(e.vx, 0, 800 * dt);
      if (e.t >= 0.55) { e.mode = "walk"; e.t = 0; }
    } else {
      e.mode = "walk";
      e.facing = dx >= 0 ? 1 : -1;
      if (e.cool <= 0 && Math.abs(dx) < 94 && Math.abs((p.y + p.h) - (e.y + e.h)) < 44) {
        e.mode = "slam_wind";
        e.t = 0;
        e.vx = 0;
        sfx("telegraph");
      } else if (Math.abs(dx) > 34) {
        e.vx = approach(e.vx, e.facing * e.speed, 130 * dt);
      } else {
        e.vx = approach(e.vx, 0, 200 * dt);
      }
    }
    applyEnemyX(e, room, dt);
  }

  function integrateBat(e, room, dt) {
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    if (e.x < 6) { e.x = 6; e.vx = Math.abs(e.vx) * 0.3; }
    if (e.x + e.w > room.worldW - 6) { e.x = room.worldW - 6 - e.w; e.vx = -Math.abs(e.vx) * 0.3; }
    if (e.y < 48) { e.y = 48; e.vy = Math.abs(e.vy) * 0.3; }
    if (e.y + e.h > GY - 4) { e.y = GY - 4 - e.h; e.vy = -Math.abs(e.vy) * 0.3; }
  }

  function applyEnemyX(e, room, dt) {
    e.x += e.vx * dt;
    if (e.x < 8) { e.x = 8; e.vx = 0; }
    if (e.x + e.w > room.worldW - 8) { e.x = room.worldW - 8 - e.w; e.vx = 0; }
  }

  function startBossPhase(e) {
    e.mode = "phase";
    e.t = 0;
    e.invuln = 1.05;
    e.vx = 0;
    e.phase = 2;
    G.shake = 2.6;
    spawnParticles(e.x + e.w / 2, e.y + e.h / 2, 26, { color: "#ff5d8a", speed: 210, life: 0.7, gravity: 100 });
    spawnParticles(e.x + e.w / 2, e.y + e.h / 2, 16, { color: "#c18cff", speed: 150, life: 0.8, gravity: 0 });
    sfx("boss");
    addToast((e.name || "世界首领") + " 进入狂怒 · 注意弹幕与冲撞");
    updateHud(true);
  }

  function spawnBossOrb(x, y, vx, vy, dmg) {
    G.run.projectiles.push({
      friendly: false, kind: "orb", x: x, y: y, vx: vx, vy: vy,
      dmg: dmg == null ? 12 : dmg, life: 4.5, color: "#ff7ad1", r: 3.5
    });
  }

  function spawnShock(x, dir, speed, dmg) {
    G.run.projectiles.push({
      friendly: false, kind: "shock", x: x, y: GY - 9,
      vx: dir * speed, vy: 0, dmg: dmg == null ? 12 : dmg,
      life: 1.45, color: "#ffb454"
    });
  }

  function chooseBossAction(e) {
    var action;
    var variant = e.variant || "warden";
    if (e.phase === 2 && e.summonLeft > 0 && e.lastAction !== "summon" && (variant === "mother" || Math.random() < 0.32)) {
      action = "summon";
    } else {
      var opts;
      if (variant === "oracle") {
        opts = ["volley", "slam", "teleport"];
        if (e.phase === 2) opts.push("ring");
      } else if (variant === "mother") {
        opts = ["slam", "volley", "ring"];
        if (e.phase === 2) opts.push("charge");
      } else {
        opts = ["charge", "slam", "volley"];
        if (e.phase === 2) opts.push("ring");
      }
      action = pick(opts);
      if (action === e.lastAction && Math.random() < 0.7) {
        var idx = (opts.indexOf(action) + 1 + Math.floor(Math.random() * (opts.length - 1))) % opts.length;
        action = opts[idx];
      }
    }
    e.lastAction = action;
    e.t = 0;
    e.vx = 0;
    if (action === "charge") e.mode = "charge_wind";
    else if (action === "slam") e.mode = "slam_wind";
    else if (action === "volley") e.mode = "volley_wind";
    else if (action === "ring") e.mode = "ring_wind";
    else if (action === "teleport") e.mode = "teleport_out";
    else { e.mode = "summon"; e.summonLeft--; }
    sfx("telegraph");
  }

  function updateBoss(e, dt, p, room) {
    if (e.invuln > 0) e.invuln = Math.max(0, e.invuln - dt);
    if (!e.onGround) {
      e.vy += 1000 * dt;
      e.y += e.vy * dt;
      if (e.y + e.h >= GY) { e.y = GY - e.h; e.vy = 0; e.onGround = true; }
    } else {
      e.y = GY - e.h;
      e.vy = 0;
    }
    var pcx = p.x + p.w / 2;

    if (e.mode === "stun") {
      e.t += dt;
      e.vx = approach(e.vx, 0, 900 * dt);
      e.x += e.vx * dt;
      if (e.x < 8) e.x = 8;
      if (e.x + e.w > room.worldW - 8) e.x = room.worldW - 8 - e.w;
      if (e.stunT <= 0) { e.mode = "recover"; e.t = 0; }
      return;
    }

    if (e.mode === "intro") {
      e.t += dt;
      e.vx = 0;
      if (e.t >= 1.05) { e.mode = "idle"; e.t = 0; e.cool = 0.45; }
    } else if (e.mode === "phase") {
      e.t += dt;
      e.vx = 0;
      e.invuln = Math.max(e.invuln, 0.02);
      if (e.t >= 0.72) { e.mode = "idle"; e.t = 0; e.cool = 0.3; e.invuln = 0.15; }
    } else if (e.mode === "idle") {
      e.facing = pcx >= e.x + e.w / 2 ? 1 : -1;
      e.vx = approach(e.vx, 0, 680 * dt);
      e.t += dt;
      if (e.t >= (e.phase === 2 ? 0.38 : 0.62)) chooseBossAction(e);
    } else if (e.mode === "charge_wind") {
      e.t += dt;
      e.vx = 0;
      e.facing = pcx >= e.x + e.w / 2 ? 1 : -1;
      if (e.t >= (e.phase === 2 ? 0.5 : 0.66)) {
        e.mode = "charge";
        e.t = 0;
        e.hitOnce = false;
        e.vx = e.facing * (e.phase === 2 ? 305 : 255);
        sfx("boss");
      }
    } else if (e.mode === "charge") {
      e.t += dt;
      e.vx = e.facing * (e.phase === 2 ? 305 : 255);
      if (!e.hitOnce && overlap(e.x, e.y, e.w, e.h, p.x, p.y, p.w, p.h)) {
        e.hitOnce = true;
        hurtPlayer(e.dmg + 3, e.x + e.w / 2, { knock: 210 });
      }
      if (e.x <= 8 || e.x + e.w >= room.worldW - 8) {
        e.vx = 0;
        e.mode = "recover";
        e.t = 0;
        G.shake = Math.max(G.shake, 2.2);
        spawnParticles(e.facing > 0 ? room.worldW - 14 : 14, GY - 22, 14, { color: "#ffcf7a", speed: 170, life: 0.4, gravity: 240 });
        sfx("slam");
      } else if (e.t >= 1.05) {
        e.mode = "recover";
        e.t = 0;
      }
    } else if (e.mode === "slam_wind") {
      e.t += dt;
      e.vx = 0;
      e.facing = pcx >= e.x + e.w / 2 ? 1 : -1;
      if (e.t >= (e.phase === 2 ? 0.27 : 0.36)) {
        e.mode = "slam_air";
        e.t = 0;
        e.onGround = false;
        e.vy = -385;
        e.vx = clamp((p.x - e.x) * 1.55, -185, 185);
        sfx("boss");
      }
    } else if (e.mode === "slam_air") {
      e.t += dt;
      if (e.onGround) {
        e.mode = "recover";
        e.t = 0;
        e.vx = 0;
        G.shake = Math.max(G.shake, 2.8);
        sfx("slam");
        var cxs = e.x + e.w / 2;
        spawnParticles(cxs, GY - 3, 24, { color: "#ffcf7a", speed: 230, life: 0.5, gravity: 420 });
        spawnShock(cxs, -1, 150, Math.round(e.dmg * 0.72));
        spawnShock(cxs, 1, 150, Math.round(e.dmg * 0.72));
        if (overlap(cxs - 18, GY - 14, 36, 14, p.x, p.y, p.w, p.h)) {
          hurtPlayer(e.dmg + 1, cxs, { knock: 190 });
        }
        if (e.phase === 2) {
          spawnBossOrb(cxs - 24, e.y + 8, -68, 0, Math.round(e.dmg * 0.75));
          spawnBossOrb(cxs + 24, e.y + 8, 68, 0, Math.round(e.dmg * 0.75));
        }
      }
    } else if (e.mode === "volley_wind") {
      e.t += dt;
      e.vx = 0;
      e.facing = pcx >= e.x + e.w / 2 ? 1 : -1;
      if (e.t >= (e.phase === 2 ? 0.36 : 0.46)) {
        var n = e.phase === 2 ? 5 : 3;
        var base = Math.atan2((p.y + p.h / 2) - (e.y + 14), (p.x + p.w / 2) - (e.x + e.w / 2));
        for (var i = 0; i < n; i++) {
          var ang = base + (i - (n - 1) / 2) * 0.25;
          var sp = 118 + e.phase * 22;
          spawnBossOrb(e.x + e.w / 2, e.y + 14, Math.cos(ang) * sp, Math.sin(ang) * sp, e.dmg - 2);
        }
        e.mode = "recover";
        e.t = 0;
        sfx("shoot");
      }
    } else if (e.mode === "ring_wind") {
      e.t += dt;
      e.vx = 0;
      if (e.t >= (e.phase === 2 ? 0.42 : 0.54)) {
        var rn = e.variant === "mother" ? 10 : 8;
        var off = (e.phase === 2 ? 0.22 : 0) + (e.variant === "oracle" ? 0.18 : 0);
        for (var ri = 0; ri < rn; ri++) {
          var ra = off + ri * (TAU / rn);
          var rsp = (e.variant === "oracle" ? 112 : 96) + e.phase * 17;
          spawnBossOrb(e.x + e.w / 2, e.y + e.h * 0.4, Math.cos(ra) * rsp, Math.sin(ra) * rsp, e.dmg - 3);
        }
        e.mode = "recover";
        e.t = 0;
        sfx("shoot");
      }
    } else if (e.mode === "teleport_out") {
      e.t += dt;
      e.vx = 0;
      e.invuln = Math.max(e.invuln, 0.02);
      if (e.t >= 0.28) {
        spawnParticles(e.x + e.w / 2, e.y + e.h / 2, 14, { color: "#ffe8ff", speed: 150, life: 0.4, gravity: 0 });
        var nextX = pcx < room.worldW * 0.5 ? room.worldW - 128 : 62;
        e.x = clamp(nextX, 8, room.worldW - 8 - e.w);
        e.facing = (p.x + p.w / 2) >= e.x + e.w / 2 ? 1 : -1;
        e.mode = "teleport_in";
        e.t = 0;
        spawnParticles(e.x + e.w / 2, e.y + e.h / 2, 16, { color: "#ffe8ff", speed: 170, life: 0.45, gravity: 0 });
        sfx("teleport");
      }
    } else if (e.mode === "teleport_in") {
      e.t += dt;
      e.vx = 0;
      e.invuln = Math.max(e.invuln, 0.02);
      if (e.t >= 0.3) {
        e.invuln = 0.12;
        e.mode = "volley_wind";
        e.t = 0;
        sfx("telegraph");
      }
    } else if (e.mode === "summon") {
      e.t += dt;
      e.vx = 0;
      if (e.t >= 0.45) {
        var minion = e.variant === "mother" ? "wisp" : e.variant === "oracle" ? "wisp" : "bat";
        var count = e.variant === "mother" ? 3 : 2;
        for (var bi = 0; bi < count; bi++) {
          var m = makeEnemy(minion, e.x + (bi - 1) * 20 + e.w * 0.5, G.run.stage, false);
          m.y = 82 + bi * 20;
          room.enemies.push(m);
          spawnParticles(m.x + m.w / 2, m.y + m.h / 2, 6, { color: e.variant === "mother" ? "#ff5d8a" : "#c18cff", speed: 90, life: 0.35, gravity: 0 });
        }
        e.mode = "recover";
        e.t = 0;
        sfx("boss");
        addToast((e.name || "世界首领") + " 召来了援军");
      }
    } else if (e.mode === "recover") {
      e.t += dt;
      e.vx = approach(e.vx, 0, 700 * dt);
      if (e.t >= (e.phase === 2 ? 0.38 : 0.5)) { e.mode = "idle"; e.t = 0; }
    }

    if (e.mode !== "charge_wind" && e.mode !== "charge") {
      // 非蓄力时靠向中间，避免贴边
    }
    e.x += e.vx * dt;
    if (e.x < 8) e.x = 8;
    if (e.x + e.w > room.worldW - 8) e.x = room.worldW - 8 - e.w;
  }

  /* ---------- 弹道与拾取 ---------- */

  function updateProjectiles(dt) {
    var run = G.run;
    var room = run.room;
    var p = player;
    var arr = run.projectiles;
    var keep = [];
    for (var i = 0; i < arr.length; i++) {
      var pr = arr[i];
      pr.life -= dt;
      if (pr.life <= 0) continue;
      var alive = true;
      if (pr.kind === "arrow" || pr.kind === "pellet") {
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        for (var j = 0; j < room.enemies.length; j++) {
          var e = room.enemies[j];
          if (e.dead) continue;
          if (pr.hitList && pr.hitList.indexOf(e) !== -1) continue;
          if (overlap(pr.x - 4, pr.y - 2, 8, 4, e.x, e.y, e.w, e.h)) {
            pr.hitList.push(e);
            hitEnemy(e, pr.dmg, { knock: pr.knock, srcX: pr.x, srcY: pr.y, kind: pr.kind === "pellet" ? "pellet" : "ranged" });
            if (pr.pierce > 0) pr.pierce--;
            else { alive = false; break; }
          }
        }
        if (pr.x < camera.x - 30 || pr.x > camera.x + W + 30 || pr.y < -10 || pr.y > H + 10) alive = false;
      } else if (pr.kind === "orb") {
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        if (!p.dead && overlap(pr.x - 3, pr.y - 3, 6, 6, p.x, p.y, p.w, p.h)) {
          hurtPlayer(pr.dmg, pr.x, { knock: 120 });
          alive = false;
        }
        if (pr.x < 4 || pr.x > room.worldW - 4 || pr.y < 10 || pr.y > GY - 2) alive = false;
      } else if (pr.kind === "shock") {
        pr.x += pr.vx * dt;
        if (!p.dead && overlap(pr.x - 5, GY - 14, 10, 14, p.x, p.y, p.w, p.h)) {
          hurtPlayer(pr.dmg, pr.x - Math.sign(pr.vx) * 8, { knock: 160 });
          alive = false;
        }
        if (pr.x < 2 || pr.x > room.worldW - 2) alive = false;
      }
      if (alive) keep.push(pr);
    }
    run.projectiles = keep;
  }

  function addPickup(type, x, y, value) {
    var room = G.run.room;
    if (!room || room.pickups.length > 90) return;
    room.pickups.push({
      type: type, x: x - 3, y: y - 3, w: 6, h: 6,
      vx: Math.random() * 78 - 39, vy: -78 - Math.random() * 58,
      val: value || 1, t: Math.random() * 0.4, gravity: 520
    });
  }

  function collectPickup(pk) {
    var run = G.run;
    var p = player;
    if (pk.type === "gold") {
      run.gold += pk.val;
      spawnFloater(pk.x + 3, pk.y - 2, "+" + pk.val + "◆", "#ffd166", 7);
      sfx("coin");
    } else if (pk.type === "cell") {
      run.cells += pk.val;
      spawnFloater(pk.x + 3, pk.y - 2, "+" + pk.val + "✦", "#7ef0ff", 8);
      sfx("cell");
    } else if (pk.type === "heart") {
      var max = maxHp(run);
      var before = run.hp;
      run.hp = Math.min(max, run.hp + 12);
      spawnFloater(pk.x + 3, pk.y - 2, "+" + (run.hp - before) + " 生命", "#ff9aa8", 7);
      sfx("heal");
    }
    updateHud(true);
  }

  function updatePickups(dt, frozen) {
    var run = G.run;
    var room = run.room;
    var p = player;
    var arr = room.pickups;
    var keep = [];
    for (var i = 0; i < arr.length; i++) {
      var pk = arr[i];
      pk.t += dt;
      var magnet = false;
      if (!frozen && p && !p.dead) {
        var dx = (p.x + p.w / 2) - (pk.x + 3);
        var dy = (p.y + p.h / 2) - (pk.y + 3);
        var d2 = dx * dx + dy * dy;
        if (d2 < 48 * 48) {
          magnet = true;
          var d = Math.sqrt(d2) || 1;
          var pull = 430 * dt;
          pk.x += dx / d * pull;
          pk.y += dy / d * pull;
          pk.vx = 0;
          pk.vy = 0;
          if (d2 < 15 * 15) {
            collectPickup(pk);
            continue;
          }
        }
      }
      if (!magnet) {
        pk.vy += (pk.gravity || 520) * dt;
        pk.x += pk.vx * dt;
        pk.y += pk.vy * dt;
        if (pk.y + pk.h >= GY) {
          pk.y = GY - pk.h;
          if (pk.vy > 50) pk.vy = -pk.vy * 0.34;
          else pk.vy = 0;
          pk.vx *= 0.72;
        }
        if (pk.x < 6) { pk.x = 6; pk.vx = Math.abs(pk.vx) * 0.4; }
        if (pk.x + pk.w > room.worldW - 6) { pk.x = room.worldW - 6 - pk.w; pk.vx = -Math.abs(pk.vx) * 0.4; }
      }
      keep.push(pk);
    }
    room.pickups = keep;
  }

  function updateFx(dt) {
    var room = G.run && G.run.room;
    if (!room) return;
    var i;
    var ps = room.particles;
    var pk = [];
    for (i = 0; i < ps.length; i++) {
      var p = ps[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy += (p.gravity || 0) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.bounce && p.y > GY - 1) {
        p.y = GY - 1;
        p.vy *= -0.35;
        p.vx *= 0.7;
      }
      pk.push(p);
    }
    room.particles = pk;
    var fs = room.floaters;
    var fk = [];
    for (i = 0; i < fs.length; i++) {
      var f = fs[i];
      f.life -= dt;
      if (f.life <= 0) continue;
      f.y -= 26 * dt;
      fk.push(f);
    }
    room.floaters = fk;
    var bs = room.bolts;
    var bk = [];
    for (i = 0; i < bs.length; i++) {
      var b = bs[i];
      b.life -= dt;
      if (b.life <= 0) continue;
      bk.push(b);
    }
    room.bolts = bk;
    if (room.skillFx) {
      room.skillFx.t += dt;
      if (room.skillFx.t >= room.skillFx.dur) room.skillFx = null;
    }
  }

  /* ---------- 互动与房间流转 ---------- */

  function findInteraction(room) {
    var p = player;
    if (!p || p.dead || !room) return null;
    if (p.y + p.h < GY - 24) return null;
    var pcx = p.x + p.w / 2;
    var ik = keyLabel(G.binds.interact[0]);
    var best = null;
    var bestD = 1e9;
    function consider(x, label, range, action, data) {
      var dx = Math.abs(pcx - x);
      if (dx <= range && dx < bestD) {
        best = { x: x, label: label, action: action, data: data };
        bestD = dx;
      }
    }
    if (room.cleared && room.nextChoices && room.nextChoices.length) {
      room.portals.forEach(function (pt, idx) {
        var c = room.nextChoices[idx];
        if (!c) return;
        var label;
        if (c.type === "boss") label = ik + " · 踏入「" + c.label + "」· 第 " + c.nextStage + " 层";
        else if (c.type === "world") label = ik + " · 穿过世界裂缝 → " + c.label + " · 第 " + c.nextStage + " 层";
        else label = ik + " · 前往「" + c.label + "」· 第 " + c.nextStage + " 层";
        consider(pt.x, label, 27, "portal", idx);
      });
    }
    if (room.pedestal && !room.pedestal.used) {
      consider(room.pedestal.x, ik + (room.pedestal.treasure ? " · 打开宝库卷轴" : " · 读取细胞卷轴"), 28, "scroll");
    }
    if (room.chest && !room.chest.opened) {
      consider(room.chest.x, ik + " · 打开诅咒宝箱", 29, "chest");
    }
    if (room.fire && !room.fire.used) {
      consider(room.fire.x, ik + " · 在篝火旁休息", 31, "fire");
    }
    if (room.vendor) {
      consider(room.vendor.x, ik + " · 光顾流浪商人", 35, "shop");
    }
    return best;
  }

  function handleInteract() {
    if (!G.run || !player || player.dead || G.state !== "playing" || G.pending) return false;
    var room = G.run.room;
    var hit = findInteraction(room);
    if (!hit) return false;
    if (hit.action === "portal") {
      var choice = room.nextChoices[hit.data];
      if (!choice) return false;
      sfx("portal");
      startRoom(choice.nextStage || (room.stage + 1), choice.startType || choice.type);
      return true;
    }
    if (hit.action === "scroll") {
      room.pedestal.used = true;
      openScroll("play");
      return true;
    }
    if (hit.action === "chest") {
      room.chest.opened = true;
      G.run.curse = 5;
      G.run.cells += 3;
      G.run.gold += 22;
      room.pedestal = { x: clamp(room.chest.x + 40, 40, room.worldW - 80), used: false, treasure: false };
      spawnParticles(room.chest.x, GY - 12, 18, { color: "#c58bff", speed: 150, life: 0.55, gravity: 140 });
      addToast("诅咒缠身 · 连续击杀 5 个敌人解除");
      sfx("chest");
      updateHud(true);
      return true;
    }
    if (hit.action === "fire") {
      room.fire.used = true;
      var max = maxHp(G.run);
      var heal = Math.min(max - G.run.hp, Math.max(28, Math.round(max * 0.35)));
      G.run.hp += heal;
      player.healFlash = 0.6;
      spawnParticles(player.x + player.w / 2, player.y + player.h / 2, 16, { color: "#ffcf8a", speed: 85, life: 0.6, gravity: -40 });
      spawnFloater(player.x + player.w / 2, player.y - 8, "+" + heal, "#ffcf8a", 8);
      addToast("篝火旁短暂休整 · 回复 " + heal + " 生命");
      sfx("heal");
      updateHud(true);
      return true;
    }
    if (hit.action === "shop") {
      openShop();
      return true;
    }
    return false;
  }

  function openScroll(ctxName) {
    G.scrollCtx = ctxName || "play";
    G.state = "scroll";
    player.vx = 0;
    resetInput();
    dom.prompt.hidden = true;
    G.scrollCards = shuffleScrolls();
    renderScrollCards();
    showOverlay("scroll");
    focusOverlay("cells-scroll");
    sfx("ui");
  }

  function shuffleScrolls() {
    var arr = SCROLLS.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i];
      arr[i] = arr[j];
      arr[j] = t;
    }
    return arr;
  }

  function scrollCount(run, id) {
    if (id === "power") return run.power;
    if (id === "tactics") return run.tactics;
    if (id === "swift") return run.swift;
    if (id === "leech") return run.leech;
    if (id === "storm") return run.storm;
    return run.body;
  }

  function renderScrollCards() {
    if (!dom.scrollCards) return;
    var run = G.run;
    dom.scrollCards.innerHTML = G.scrollCards.map(function (s, i) {
      var have = run ? scrollCount(run, s.id) : 0;
      return '<button type="button" class="cells-scroll-card" data-cells-scroll="' + s.id + '" style="--brand:' + s.color + '">' +
        '<span class="cells-scroll-card__key">' + (i + 1) + "</span>" +
        '<span class="cells-scroll-card__tag">' + s.tag + "</span>" +
        "<b>" + s.name + "</b>" +
        '<span class="cells-scroll-card__desc">' + s.desc + "</span>" +
        '<span class="cells-scroll-card__have">已持有 ×' + have + "</span>" +
        "</button>";
    }).join("");
  }

  function applyScroll(id) {
    var run = G.run;
    if (!run) return;
    if (id === "power") run.power++;
    else if (id === "tactics") run.tactics++;
    else if (id === "swift") run.swift++;
    else if (id === "leech") run.leech++;
    else if (id === "storm") run.storm++;
    else {
      run.body++;
      run.hp = Math.min(maxHp(run), run.hp + 18);
      if (player) player.healFlash = 0.45;
    }
    run.scrollsTurned++;
    spawnFloater(player.x + player.w / 2, player.y - 9, "卷轴生效", "#ffe8b0", 8);
    updateHud(true);
  }

  function chooseScroll(id) {
    if (G.state !== "scroll") return;
    if (!SCROLLS.some(function (s) { return s.id === id; })) return;
    applyScroll(id);
    sfx("scroll");
    var fromShop = G.scrollCtx === "shop";
    G.scrollCtx = "play";
    if (fromShop) {
      G.state = "shop";
      renderShop();
      showOverlay("shop");
      focusOverlay("cells-shop");
    } else {
      G.state = "playing";
      hideOverlays();
      resetInput();
      focusGame();
      updateHud(true);
    }
  }

  function makeShopOffers() {
    var run = G.run;
    var stage = run.stage;
    var rng = mulberry32((run.seed ^ Math.imul(run.roomIndex + 3, 7919) ^ 0x9e3779b9) >>> 0);
    var util = [
      { id: "flask", name: "灌满修复液", desc: "把修复液补满。", price: 20 + stage * 4, apply: function () { run.flasks = maxFlasks(); } },
      { id: "herb", name: "回春药草", desc: "回复 40% 最大生命。", price: 24 + stage * 4, apply: function () { run.hp = Math.min(maxHp(run), run.hp + Math.round(maxHp(run) * 0.4)); } },
      { id: "whet", name: "磨刀石", desc: "本局所有伤害永久 +12%。", price: 52 + stage * 5, apply: function () { run.whet++; } },
      { id: "armor", name: "护甲片", desc: "最大生命 +15，并回复 15 点生命。", price: 42 + stage * 4, apply: function () { run.bonusHp += 15; run.hp = Math.min(maxHp(run), run.hp + 15); } }
    ];
    var shuffled = [];
    var pool = util.slice();
    while (pool.length) {
      var i = Math.floor(rng() * pool.length);
      shuffled.push(pool.splice(i, 1)[0]);
    }
    var offers = [{
      id: "scroll", name: "密封卷轴", desc: "立刻选择一枚细胞卷轴。", price: 62 + stage * 5,
      apply: function () { /* 由 openScroll 处理 */ }
    }];
    offers.push(shuffled[0]);
    offers.push(shuffled[1]);
    return offers;
  }

  function openShop() {
    var room = G.run.room;
    if (!room.shop) room.shop = { offers: makeShopOffers(), bought: {} };
    G.state = "shop";
    player.vx = 0;
    resetInput();
    dom.prompt.hidden = true;
    renderShop();
    showOverlay("shop");
    focusOverlay("cells-shop");
    sfx("ui");
  }

  function shopDisabled(offer) {
    var run = G.run;
    var st = run.room.shop;
    if (st.bought[offer.id]) return true;
    if (run.gold < offer.price) return true;
    if (offer.id === "flask" && run.flasks >= maxFlasks()) return true;
    if (offer.id === "herb" && run.hp >= maxHp(run)) return true;
    return false;
  }

  function renderShop() {
    var run = G.run;
    if (!run || !run.room || !run.room.shop) return;
    var st = run.room.shop;
    if (dom.shopGold) setText(dom.shopGold, fmtNum(run.gold));
    if (!dom.shopList) return;
    dom.shopList.innerHTML = st.offers.map(function (o) {
      var bought = !!st.bought[o.id];
      var disabled = shopDisabled(o);
      var label;
      if (bought) label = "已购买";
      else if (run.gold < o.price) label = "金币不足 · " + o.price + " ◆";
      else if (o.id === "flask" && run.flasks >= maxFlasks()) label = "修复液已满";
      else if (o.id === "herb" && run.hp >= maxHp(run)) label = "生命已满";
      else label = o.price + " ◆ 购买";
      return '<div class="cells-shop-item' + (bought ? " is-bought" : "") + '">' +
        '<div class="cells-shop-item__text"><b>' + o.name + "</b><span>" + o.desc + "</span></div>" +
        '<button type="button" class="cells-btn cells-btn--small" data-cells-buy="' + o.id + '"' + (disabled ? " disabled" : "") + ">" + label + "</button>" +
        "</div>";
    }).join("");
  }

  function buyOffer(id) {
    if (G.state !== "shop") return;
    var run = G.run;
    var st = run.room && run.room.shop;
    if (!st || st.bought[id]) return;
    var offer = st.offers.filter(function (o) { return o.id === id; })[0];
    if (!offer) return;
    if (shopDisabled(offer)) { sfx("deny"); return; }
    run.gold -= offer.price;
    st.bought[id] = true;
    sfx("buy");
    if (id === "scroll") {
      openScroll("shop");
      return;
    }
    offer.apply();
    updateHud(true);
    renderShop();
    var again = $('#cells-shop [data-cells-buy="' + id + '"]');
    if (again && !again.disabled) {
      try { again.focus({ preventScroll: true }); } catch (err) { again.focus(); }
    } else {
      focusOverlay("cells-shop");
    }
  }

  function closeShop() {
    if (G.state !== "shop") return;
    G.state = "playing";
    hideOverlays();
    resetInput();
    focusGame();
    updateHud(true);
  }

  function updatePrompt(room) {
    var hit = findInteraction(room);
    room.interact = hit;
    if (hit) {
      dom.prompt.hidden = false;
      setText(dom.prompt, hit.label);
    } else if (!dom.prompt.hidden) {
      dom.prompt.hidden = true;
    }
  }

  function hazardHitPlayer(amount, sourceX, knock) {
    var run = G.run;
    var p = player;
    if (!run || !p || p.dead || G.state !== "playing" || G.pending) return;
    hurtPlayer(amount, sourceX, { hazard: true, knock: knock || 130, ignoreCurse: false });
  }

  function updateHazard(dt) {
    var run = G.run;
    var room = run && run.room;
    if (!room || !room.hazard || room.cleared) return;
    var p = player;
    if (!p || p.dead) return;
    var h = room.hazard;
    var pcx = p.x + p.w / 2;
    room.hazardTick = Math.max(0, room.hazardTick - dt);
    if (h === "gravity") {
      // 超重场只改变重力，不造成直接伤害
    }
    if (room.hazardWarn > 0) {
      room.hazardWarn = Math.max(0, room.hazardWarn - dt);
      if (h === "storm") {
        for (var si = 0; si < room.hazardMarks.length; si++) {
          var mk = room.hazardMarks[si];
          if (mk && !mk.struck && room.hazardWarn <= mk.at) {
            mk.struck = true;
            spawnBolt(mk.x + (mk.seed - 0.5) * 20, -8, mk.x, GY, "#ffe46b", 0.26);
            sfx("telegraph");
          }
        }
      }
      if (room.hazardWarn <= 0) {
        if (h === "tide") {
          room.hazardActive = 1.35;
          room.hazardActiveMax = 1.35;
          room.hazardX = room.hazardDir > 0 ? -26 : room.worldW + 26;
        } else if (h === "beam") {
          room.hazardActive = 0.3;
          room.hazardActiveMax = 0.3;
          room.hazardStruck = false;
          room.hazardX = clamp(pcx, 24, room.worldW - 24);
        } else if (h === "bloom") {
          room.hazardActive = 0.68;
          room.hazardActiveMax = 0.68;
          room.hazardStruck = false;
          room.hazardX = clamp(pcx, 30, room.worldW - 30);
        } else if (h === "storm") {
          room.hazardActive = 0.72;
          room.hazardActiveMax = 0.72;
        } else if (h === "gravity") {
          room.hazardActive = 1.35;
          room.hazardActiveMax = 1.35;
          addToast("超重场启动 · 跳跃下坠更快");
        }
      }
      return;
    }
    if (room.hazardActive > 0) {
      room.hazardActive = Math.max(0, room.hazardActive - dt);
      var elapsed = room.hazardActiveMax - room.hazardActive;
      if (h === "tide") {
        room.hazardX += room.hazardDir * 610 * dt;
        if (room.hazardX > room.worldW + 40 || room.hazardX < -40) {
          room.hazardActive = 0;
          room.hazardT = 3.2;
          room.hazardDir *= -1;
        } else if (room.hazardTick <= 0 && Math.abs(pcx - room.hazardX) < 31 && (p.y + p.h) > GY - 34) {
          room.hazardTick = 0.7;
          hazardHitPlayer(12 + Math.floor(run.stage * 0.85), room.hazardX, 170);
        }
      } else if (h === "beam") {
        if (!room.hazardStruck && Math.abs(pcx - room.hazardX) < 17 && p.y + p.h > 0) {
          room.hazardStruck = true;
          hazardHitPlayer(15 + Math.floor(run.stage * 0.8), room.hazardX, 100);
        }
        if (room.hazardActive <= 0) {
          room.hazardT = 2.9;
        }
      } else if (h === "bloom") {
        var prog = clamp(elapsed / room.hazardActiveMax, 0, 1);
        var rad = 16 + prog * 74;
        var ddx = pcx - room.hazardX;
        var ddy = (p.y + p.h * 0.5) - GY;
        if (!room.hazardStruck && Math.sqrt(ddx * ddx + ddy * ddy) <= rad + 8) {
          room.hazardStruck = true;
          hazardHitPlayer(12 + Math.floor(run.stage * 0.8), room.hazardX, 135);
        }
        if (room.hazardActive <= 0) room.hazardT = 3.0;
      } else if (h === "storm") {
        for (var sj = 0; sj < room.hazardMarks.length; sj++) {
          var m2 = room.hazardMarks[sj];
          if (m2 && !m2.struck && elapsed >= m2.at) {
            m2.struck = true;
            spawnBolt(m2.x + (m2.seed - 0.5) * 24, -8, m2.x, GY, "#ffe46b", 0.3);
            spawnParticles(m2.x, GY - 4, 9, { color: "#fff3b0", speed: 135, life: 0.32, gravity: 120, size: 1 });
            if (Math.abs(pcx - m2.x) < 25) {
              hazardHitPlayer(14 + Math.floor(run.stage * 0.75), m2.x, 90);
            }
          }
        }
        if (room.hazardActive <= 0) room.hazardT = 3.3;
      } else if (h === "gravity") {
        if (room.hazardActive <= 0) room.hazardT = 3.7;
      }
      return;
    }
    room.hazardT -= dt;
    if (room.hazardT <= 0) {
      room.hazardStruck = false;
      if (h === "tide") {
        room.hazardWarnMax = 0.85;
        room.hazardWarn = 0.85;
        room.hazardDir = pcx > room.worldW - 200 ? -1 : 1;
      } else if (h === "beam") {
        room.hazardWarnMax = 0.85;
        room.hazardWarn = 0.85;
        room.hazardX = clamp(pcx, 24, room.worldW - 24);
      } else if (h === "bloom") {
        room.hazardWarnMax = 0.82;
        room.hazardWarn = 0.82;
        room.hazardX = clamp(pcx, 30, room.worldW - 30);
      } else if (h === "storm") {
        room.hazardWarnMax = 0.95;
        room.hazardWarn = 0.95;
        room.hazardMarks = [];
        var span = 58;
        var baseX = pcx;
        for (var k = 0; k < 3; k++) {
          room.hazardMarks.push({
            x: clamp(baseX + (k - 1) * span + (Math.random() * 28 - 14), 22, room.worldW - 22),
            at: 0.68 - k * 0.19,
            seed: Math.random(),
            struck: false
          });
        }
      } else if (h === "gravity") {
        room.hazardWarnMax = 0.95;
        room.hazardWarn = 0.95;
      }
    }
  }

  function updateRoom(dt) {
    var run = G.run;
    var room = run.room;
    if (!room.cleared && room.type !== "boss") {
      var allDead = true;
      for (var i = 0; i < room.enemies.length; i++) {
        if (!room.enemies[i].dead) { allDead = false; break; }
      }
      if (allDead) clearRoom(room);
    }
    updateHazard(dt);
    updatePrompt(room);
  }

  /* ---------- 暂停、重开、返回 ---------- */

  function openHelp() {
    if (G.overlay === "help") return;
    if (G.state === "playing") {
      if (G.pending || !player || player.dead) return;
      pauseGame();
    }
    G.helpReturn = { state: G.state, overlay: G.overlay };
    showOverlay("help");
    focusOverlay("cells-help");
    sfx("ui");
  }

  function closeHelp() {
    if (G.overlay !== "help") return;
    var back = G.helpReturn;
    G.helpReturn = null;
    var overlay = back && back.overlay ? back.overlay : (G.state === "playing" ? null : "menu");
    var target = overlay ? (overlay.indexOf("cells-") === 0 ? overlay : "cells-" + overlay) : null;
    showOverlay(overlay || null);
    if (target) focusOverlay(target);
    else focusGame();
    sfx("ui");
  }

  function openSettings() {
    if (G.overlay === "settings") return;
    if (G.state === "playing") {
      if (G.pending || !player || player.dead) return;
      pauseGame();
    } else if (G.state !== "menu" && G.state !== "paused") {
      return;
    }
    G.settingsReturn = { state: G.state, overlay: G.overlay };
    G.bindCapture = null;
    renderSettings();
    showOverlay("settings");
    focusOverlay("cells-settings");
    sfx("ui");
  }

  function closeSettings() {
    if (G.overlay !== "settings") return;
    G.bindCapture = null;
    var back = G.settingsReturn;
    G.settingsReturn = null;
    var overlay = back && back.overlay ? back.overlay : (G.state === "paused" ? "pause" : "menu");
    var target = overlay ? (overlay.indexOf("cells-") === 0 ? overlay : "cells-" + overlay) : null;
    showOverlay(overlay);
    if (target) focusOverlay(target);
    else focusGame();
    sfx("ui");
  }

  function pauseGame() {
    if (G.state !== "playing" || G.pending || !player || player.dead) return;
    G.state = "paused";
    resetInput();
    dom.prompt.hidden = true;
    var run = G.run;
    if (dom.pauseSummary) {
      var pw = WORLDS[Math.floor((run.stage - 1) / 5)] || WORLDS[0];
      dom.pauseSummary.textContent = pw.name + " · 第 " + run.stage + "/15 层 · " + WEAPONS[run.weapon].name + " · 击杀 " + run.kills + " · 已肃清 " + run.roomsCleared + " 间 · 用时 " + fmtTime(run.time);
    }
    showOverlay("pause");
    focusOverlay("cells-pause");
    sfx("ui");
  }

  function resumeGame() {
    if (G.state !== "paused") return;
    G.state = "playing";
    hideOverlays();
    resetInput();
    focusGame();
    updateHud(true);
  }

  function confirmAction() {
    if (G.bindCapture) return;
    if (G.overlay === "settings") { closeSettings(); return; }
    if (G.overlay === "help") { closeHelp(); return; }
    if (G.state === "scroll") {
      if (G.scrollCards && G.scrollCards[0]) chooseScroll(G.scrollCards[0].id);
      return;
    }
    if (G.state === "shop") { closeShop(); return; }
    if (G.state === "paused") { resumeGame(); return; }
    if (G.state === "menu") {
      if (G.overlay === "meta") { closeMeta(); return; }
      sfx("ui");
      beginRun(G.selected);
      return;
    }
    if (G.state === "result") {
      if (G.run) { sfx("ui"); beginRun(G.run.weapon); }
    }
  }

  function restartRun() {
    if (!G.run) return;
    beginRun(G.run.weapon);
  }

  function quitToMenu() {
    G.run = null;
    player = null;
    G.pending = null;
    G.result = null;
    G.acc = 0;
    G.state = "menu";
    dom.hud.hidden = true;
    dom.boss.hidden = true;
    dom.prompt.hidden = true;
    dom.toast.hidden = true;
    resetInput();
    renderMenu();
    showOverlay("menu");
    focusOverlay("cells-menu");
  }

  function updatePending(dt) {
    var run = G.run;
    if (!run) return;
    if (player && player.dead) player.deadT += dt;
    if (run.room) {
      run.room.enemies.forEach(function (e) { if (e.dead) e.deadT += dt; });
      run.room.enemies = run.room.enemies.filter(function (e) { return !(e.dead && e.deadT >= 0.4); });
      updateFx(dt);
      updatePickups(dt, true);
    }
    updateCamera(dt);
    if (G.pending) {
      G.pending.delay -= dt;
      if (G.pending.delay <= 0) {
        var info = G.pending;
        G.pending = null;
        if (info.bossClear && info.room) {
          clearRoom(info.room);
          updateHud(true);
          focusGame();
        } else {
          finishRun(info.victory, info.reason);
        }
      }
    }
  }

  function updateCamera(dt) {
    if (!G.run || !G.run.room || !player) return;
    var room = G.run.room;
    var target = player.x + player.w / 2 - W * 0.42;
    target = clamp(target, 0, Math.max(0, room.worldW - W));
    camera.x += (target - camera.x) * Math.min(1, dt * 11);
  }

  function update(dt) {
    var run = G.run;
    if (!run || !player) return;
    run.time += dt;
    run.roomTime += dt;
    updatePlayer(dt);
    if (G.state !== "playing") return;
    if (G.pending) return;
    updateEnemies(dt);
    if (G.state !== "playing" || G.pending) return;
    updateProjectiles(dt);
    if (G.state !== "playing" || G.pending) return;
    updatePickups(dt, false);
    if (G.state !== "playing" || G.pending) return;
    updateRoom(dt);
    updateCamera(dt);
    updateFx(dt);
    decayBuffers(dt);
  }

  /* ---------- 绘制 ---------- */

  var ctx = null;

  function rect(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  function line(x1, y1, x2, y2, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width || 1;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  function drawLabel(text, x, y, color, size) {
    var s = size || 8;
    ctx.font = "700 " + s + "px ui-monospace, 'Cascadia Mono', 'Courier New', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "rgba(0,0,0,.85)";
    ctx.fillText(text, Math.round(x) + 1, Math.round(y) + 1);
    ctx.fillStyle = color;
    ctx.fillText(text, Math.round(x), Math.round(y));
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
  }
  function glow(x, y, r, color, alpha) {
    ctx.fillStyle = rgba(color, alpha);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  function shadowAt(x, y, rw, alpha) {
    ctx.fillStyle = "rgba(0,0,0," + (alpha == null ? 0.35 : alpha) + ")";
    ctx.beginPath();
    ctx.ellipse(x, y, rw, Math.max(1.5, rw * 0.32), 0, 0, TAU);
    ctx.fill();
  }

  function drawSky(bio, time, camX) {
    var grad = ctx.createLinearGradient(0, 0, 0, GY + 8);
    grad.addColorStop(0, bio.sky);
    grad.addColorStop(0.55, bio.sky2);
    grad.addColorStop(1, bio.mid);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, GY + 16);
    // 巨大冷光/月轮
    glow(74, 48, 34, bio.accent, 0.06);
    glow(74, 48, 21, bio.accent, 0.08);
    ctx.fillStyle = rgba(bio.accent, 0.22);
    ctx.beginPath();
    ctx.arc(74, 48, 13, 0, TAU);
    ctx.fill();
    rect(67, 36, 14, 1, rgba("#ffffff", 0.25));
    drawFar(bio, time, camX);
    for (var i = 0; i < 22; i++) {
      var bx = unit(i, 31) * 640;
      var x = mod(bx - camX * 0.35 - time * (1.8 + unit(i, 32) * 4), W + 60) - 30;
      var y = 30 + unit(i, 33) * (GY - 44) + Math.sin(time * (0.6 + unit(i, 34)) + i) * 3;
      var a = 0.12 + 0.22 * (0.5 + 0.5 * Math.sin(time * (0.8 + unit(i, 35)) + i * 2));
      rect(x, y, unit(i, 36) > 0.82 ? 2 : 1, unit(i, 36) > 0.82 ? 2 : 1, rgba(bio.accent, Math.max(0.05, a)));
    }
    var fog = ctx.createLinearGradient(0, GY - 30, 0, GY + 2);
    fog.addColorStop(0, "rgba(0,0,0,0)");
    fog.addColorStop(1, bio.fog);
    ctx.fillStyle = fog;
    ctx.fillRect(0, GY - 30, W, 32);
  }

  function drawFar(bio, time, camX) {
    var i, x, base, h, w;
    if (bio.kind === "keep") {
      for (i = 0; i < 7; i++) {
        x = mod(i * 150 - camX * 0.22, 900) - 70;
        if (x < -90 || x > W + 50) continue;
        h = 70 + unit(i, 61) * 78;
        w = 32 + Math.floor(unit(i, 62) * 22);
        base = GY + 2;
        rect(x, base - h, w, h, bio.far);
        rect(x, base - h, w, 3, bio.mid);
        for (var b = 0; b < 4; b++) rect(x + b * (w / 4), base - h - 6, 6, 6, bio.far);
        rect(x + w * 0.28, base - h + 20, 4, 8, rgba(bio.accent, 0.18));
        if (h > 105) rect(x + w * 0.62, base - h + 42, 4, 6, rgba(bio.glow, 0.14));
        rect(x + w * 0.5 - 1, base - h * 0.45, 2, h * 0.45, rgba(bio.mid, 0.65));
      }
      // 远景拱桥
      ctx.strokeStyle = rgba(bio.mid, 0.55);
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(240 - camX * 0.16, GY - 42, 95, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
    } else if (bio.kind === "fungi") {
      for (i = 0; i < 7; i++) {
        x = mod(i * 155 - camX * 0.2, 930) - 80;
        if (x < -90 || x > W + 70) continue;
        h = 74 + unit(i, 63) * 74;
        w = 46 + Math.floor(unit(i, 64) * 30);
        base = GY + 2;
        rect(x + w * 0.42, base - h * 0.6, 8, h * 0.6, rgba(bio.far, 0.9));
        rect(x + w * 0.3, base - h * 0.7, w, h * 0.23, bio.far);
        rect(x + w * 0.18, base - h * 0.83, w * 0.78, h * 0.16, bio.far);
        rect(x + w * 0.34, base - h * 0.94, w * 0.46, h * 0.13, bio.mid);
        rect(x + w * 0.43, base - h * 0.76, 4, 3, rgba(bio.accent, 0.3));
        rect(x + w * 0.8, base - h * 0.82, 3, 3, rgba(bio.glow, 0.28));
        rect(x + w * 0.62, base - h * 0.62, 2, 3, rgba(bio.accent, 0.2));
      }
      for (i = 0; i < 8; i++) {
        x = mod(i * 123 - camX * 0.33, 780) - 40;
        if (x < -20 || x > W + 20) continue;
        var yy = GY - 12 - unit(i, 65) * 40 + Math.sin(time * 1.5 + i) * 4;
        glow(x, yy, 3, bio.accent, 0.22);
        rect(x - 1, yy, 2, 2, rgba(bio.accent, 0.55));
      }
    } else if (bio.kind === "clock") {
      for (i = 0; i < 4; i++) {
        x = mod(i * 180 - camX * 0.2 + 60, 840) - 70;
        if (x < -90 || x > W + 90) continue;
        var gy = GY - 78 - unit(i, 66) * 42;
        var r = 32 + unit(i, 67) * 28;
        ctx.save();
        ctx.translate(x, gy);
        ctx.rotate(time * (i % 2 === 0 ? 0.12 : -0.09) + i);
        ctx.strokeStyle = rgba(bio.far, 0.9);
        ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
        ctx.strokeStyle = rgba(bio.mid, 0.8);
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, r * 0.56, 0, TAU); ctx.stroke();
        for (var sp = 0; sp < 6; sp++) {
          var a = sp / 6 * TAU;
          line(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3, Math.cos(a) * r, Math.sin(a) * r, rgba(bio.mid, 0.55), 2);
        }
        ctx.restore();
        rect(x - 3, gy - 3, 6, 6, rgba(bio.accent, 0.25));
      }
      for (i = 0; i < 5; i++) {
        x = mod(i * 170 - camX * 0.3, 860) - 60;
        if (x < -100 || x > W + 100) continue;
        rect(x, 0, 5, GY - 40 - unit(i, 68) * 40, rgba(bio.far, 0.55));
        rect(x + 5, 40 + unit(i, 69) * 30, 40, 3, rgba(bio.mid, 0.45));
      }
    } else if (bio.kind === "ember") {
      for (i = 0; i < 7; i++) {
        x = mod(i * 140 - camX * 0.23, 900) - 70;
        if (x < -100 || x > W + 70) continue;
        h = 80 + unit(i, 71) * 100;
        var w2 = 42 + unit(i, 72) * 30;
        ctx.fillStyle = bio.far;
        ctx.beginPath();
        ctx.moveTo(x, GY + 2);
        ctx.lineTo(x + w2 * 0.35, GY - h * 0.55);
        ctx.lineTo(x + w2 * 0.5, GY - h);
        ctx.lineTo(x + w2 * 0.68, GY - h * 0.68);
        ctx.lineTo(x + w2, GY + 2);
        ctx.closePath();
        ctx.fill();
        line(x + w2 * 0.52, GY - h * 0.85, x + w2 * 0.42, GY - h * 0.35, rgba(bio.accent, 0.22), 2);
        line(x + w2 * 0.36, GY - h * 0.5, x + w2 * 0.62, GY - h * 0.22, rgba(bio.glow, 0.18), 2);
        glow(x + w2 * 0.5, GY - h * 0.9, 8, bio.glow, 0.09);
      }
      for (i = 0; i < 18; i++) {
        x = mod(unit(i, 73) * 640 - camX * 0.34 - time * (4 + unit(i, 74) * 8), W + 40) - 20;
        var ey = GY - mod(unit(i, 75) * 180 + time * (10 + unit(i, 76) * 16), 180);
        rect(x, ey, 2, 2, rgba(i % 2 ? "#ffb454" : "#ff5d5d", 0.3 + unit(i, 77) * 0.35));
      }
    } else if (bio.kind === "throne") {
      for (i = 0; i < 5; i++) {
        x = mod(i * 176 - camX * 0.2 + 20, 880) - 80;
        if (x < -110 || x > W + 70) continue;
        h = 92 + unit(i, 81) * 48;
        base = GY + 2;
        rect(x, base - h, 36, h, bio.far);
        rect(x - 5, base - h, 46, 7, bio.mid);
        rect(x - 3, base - 10, 42, 10, bio.mid);
        rect(x + 8, base - h + 18, 3, h - 32, rgba(bio.accent, 0.12));
        rect(x + 25, base - h + 18, 3, h - 32, rgba(bio.glow, 0.12));
        rect(x + 15, base - h + 14, 6, 16, rgba(bio.accent, 0.24));
        rect(x + 15, base - h * 0.45, 6, 2, rgba(bio.mid, 0.9));
        rect(x + 15, base - h * 0.3, 6, 2, rgba(bio.mid, 0.9));
      }
      // 悬垂锁链
      for (i = 0; i < 9; i++) {
        x = mod(i * 94 - camX * 0.12, 760) - 20;
        if (x < -10 || x > W + 10) continue;
        var len = 28 + unit(i, 82) * 46;
        for (var c = 0; c < len; c += 8) rect(x + Math.sin(time * 0.8 + c * 0.2) * 2, c, 2, 5, rgba(bio.mid, 0.5));
      }
      glow(240, GY - 95, 60, bio.accent, 0.04);
      glow(240, GY - 95, 34, bio.accent, 0.05);
    }
  }

  function drawTorch(x, time, i, bio) {
    var yy = GY;
    rect(x - 1, yy - 22, 2, 22, "#2a2019");
    rect(x - 4, yy - 23, 8, 2, "#5a4030");
    var f = Math.sin(time * 8 + i * 2.1);
    glow(x, yy - 27, 12 + f * 1.5, bio.glow, 0.1);
    rect(x - 2, yy - 29 + f * 0.5, 4, 6, rgba(bio.glow, 0.85));
    rect(x - 1, yy - 32 - f, 2, 5, rgba("#ffe6a8", 0.85));
    rect(x - 3, yy - 20, 6, 2, "#5a4030");
  }

  function drawGround(room, time) {
    var bio = BIOMES[room.biome];
    var w = room.worldW;
    // 背景侧壁
    rect(0, 0, 5, GY, bio.tileDark);
    rect(w - 5, 0, 5, GY, bio.tileDark);
    rect(5, 0, 1, GY, rgba(bio.edge, 0.55));
    rect(w - 6, 0, 1, GY, rgba(bio.edge, 0.55));
    // 地面
    rect(0, GY, w, H - GY, bio.tile);
    rect(0, GY, w, 2, bio.tileTop);
    rect(0, GY + 2, w, 1, bio.tileDark);
    var row, x;
    for (row = 0; row < 4; row++) {
      var y = GY + 7 + row * 9;
      if (y > H) break;
      for (x = -(row % 2) * 12; x < w; x += 26) {
        var s = unit(Math.floor((x + row * 7) / 3), 11);
        if (s > 0.73) rect(x + 2, y, 14, 1, bio.tileDark);
        else if (s < 0.07) rect(x + 7, y + 2, 3, 2, rgba(bio.tileTop, 0.35));
      }
    }
    for (x = 8; x < w; x += 37) {
      var s2 = unit(x, 21);
      if (s2 > 0.55) rect(x, GY - 1, 5 + (s2 * 9 | 0), 1, rgba(bio.accent, 0.35));
      else if (s2 < 0.24) rect(x, GY + 3, 4, 1, bio.tileDark);
    }
    var tx = [150, Math.round(w * 0.56), Math.round(w - 150)];
    for (var i = 0; i < tx.length; i++) {
      if (tx[i] > 40 && tx[i] < w - 40) drawTorch(tx[i], time, i, bio);
    }
    // 地面最下方暗角
    rect(0, H - 8, w, 8, "rgba(0,0,0,.22)");
  }

  function drawPlatforms(room) {
    var bio = BIOMES[room.biome];
    room.platforms.forEach(function (pl) {
      rect(pl.x, pl.y, pl.w, 6, bio.tile);
      rect(pl.x, pl.y, pl.w, 2, bio.tileTop);
      rect(pl.x + 1, pl.y + 2, pl.w - 2, 1, bio.tileDark);
      rect(pl.x - 1, pl.y, 1, 5, bio.edge);
      rect(pl.x + pl.w, pl.y, 1, 5, bio.edge);
      for (var x = pl.x + 7; x < pl.x + pl.w - 4; x += 15) {
        var s = unit(x, pl.seed % 97);
        if (s > 0.58) rect(x, pl.y + 6, 2, 2 + (s * 4 | 0), bio.tileDark);
        else if (s < 0.16) rect(x, pl.y + 6, 1, 5 + (s * 8 | 0), rgba(bio.accent, 0.3));
      }
      rect(pl.x + 3, pl.y + 1, Math.min(8, pl.w - 6), 1, rgba("#ffffff", 0.2));
    });
  }

  function drawHazard(room, time) {
    if (!room.hazard || room.cleared) return;
    var h = room.hazard;
    var hi = HAZARD_INFO[h] || { name: h, color: "#ff8a8a" };
    var col = hi.color;
    var pulse = 0.5 + 0.5 * Math.sin(time * 8);
    if (room.hazardWarn > 0) {
      var wp = clamp(room.hazardWarn / (room.hazardWarnMax || 1), 0, 1);
      if (h === "tide") {
        var sideX = room.hazardDir > 0 ? 18 : room.worldW - 18;
        for (var ti = 0; ti < 3; ti++) {
          var ax = sideX + room.hazardDir * (ti * 12 + 3 + Math.sin(time * 9 + ti) * 2);
          rect(ax - 8, GY - 22 - ti * 9, 16, 2, rgba(col, 0.75 * (1 - wp * 0.5)));
          rect(ax - 2 * room.hazardDir, GY - 25 - ti * 9, 4, 8, rgba(col, 0.75 * (1 - wp * 0.5)));
        }
        drawLabel("盐潮将至", sideX === 18 ? 58 : room.worldW - 58, GY - 74, col, 7);
      } else if (h === "beam" || h === "bloom") {
        var rw = h === "beam" ? 18 : 16 + (1 - wp) * 70;
        ctx.save();
        ctx.strokeStyle = rgba(col, 0.55 + pulse * 0.3);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(room.hazardX, GY - 1, rw, Math.max(5, rw * 0.28), 0, 0, TAU);
        ctx.stroke();
        if (h === "beam") {
          rect(room.hazardX - 1, 0, 2, GY - 2, rgba(col, 0.15 + pulse * 0.15));
          rect(room.hazardX - 10, GY - 3, 20, 2, rgba(col, 0.45));
        }
        ctx.restore();
        drawLabel(h === "beam" ? "镜光锁定" : "孢爆预警", room.hazardX, GY - 38, col, 7);
      } else if (h === "storm") {
        room.hazardMarks.forEach(function (mk) {
          var rad = 12 + (1 - wp) * 8;
          ctx.save();
          ctx.strokeStyle = rgba(col, 0.55 + pulse * 0.35);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.ellipse(mk.x, GY - 1, rad, 4, 0, 0, TAU);
          ctx.stroke();
          ctx.restore();
          rect(mk.x - 1, 0, 2, GY - 1, rgba(col, 0.12 + pulse * 0.15));
        });
        drawLabel("落雷预警", player.x + player.w / 2, GY - 42, col, 7);
      } else if (h === "gravity") {
        for (var gi = 0; gi < 5; gi++) {
          var gx = 60 + gi * (room.worldW - 120) / 4;
          rect(gx, 20 + mod(time * 70 + gi * 31, 140), 2, 12, rgba(col, 0.25 + pulse * 0.25));
        }
        drawLabel("超重场将至", player.x + player.w / 2, GY - 42, col, 7);
      }
      return;
    }
    if (room.hazardActive <= 0) return;
    var ap = clamp(room.hazardActive / (room.hazardActiveMax || 1), 0, 1);
    if (h === "tide") {
      var wx = room.hazardX;
      glow(wx, GY - 4, 30, col, 0.2);
      rect(wx - 20, GY - 34, 40, 34, rgba(col, 0.25 + pulse * 0.12));
      rect(wx - 16, GY - 32, 32, 4, rgba("#ffffff", 0.45));
      rect(wx - 22, GY - 12, 44, 4, rgba(col, 0.65));
      for (var wi = 0; wi < 5; wi++) {
        var wy = GY - 28 + wi * 6;
        rect(wx - 24 + ((wi % 2) * 5), wy, 48 - (wi % 2) * 10, 2, rgba(col, 0.32));
      }
      for (var wj = 0; wj < 6; wj++) {
        rect(wx + (wj % 3 - 1) * 12 + Math.sin(time * 18 + wj) * 3, GY - 36 - (wj % 2) * 4, 3, 3, rgba("#ffffff", 0.5));
      }
    } else if (h === "beam") {
      ctx.save();
      rect(room.hazardX - 13, 0, 26, GY, rgba(col, 0.2 + (1 - ap) * 0.2));
      rect(room.hazardX - 5, 0, 10, GY, rgba("#ffffff", 0.45 + pulse * 0.25));
      glow(room.hazardX, GY - 2, 24, col, 0.35);
      ctx.restore();
    } else if (h === "bloom") {
      var bp = 1 - ap;
      var br = 16 + bp * 74;
      ctx.save();
      ctx.fillStyle = rgba(col, 0.18 * ap + 0.05);
      ctx.beginPath();
      ctx.arc(room.hazardX, GY, br, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = rgba(col, 0.75 * ap);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(room.hazardX, GY, br, 0, TAU);
      ctx.stroke();
      for (var bi = 0; bi < 5; bi++) {
        var bxx = room.hazardX + Math.cos(bi * 1.26 + time * 3) * br * 0.7;
        var byy = GY - 12 - Math.abs(Math.sin(bi * 1.9 + time * 5)) * br * 0.45;
        rect(bxx, byy, 2, 2, rgba("#ffffff", 0.5 * ap));
      }
      ctx.restore();
    } else if (h === "storm") {
      for (var sj = 0; sj < room.hazardMarks.length; sj++) {
        var mk = room.hazardMarks[sj];
        if (!mk.struck) continue;
        glow(mk.x, GY - 2, 14, col, 0.22 * ap);
        rect(mk.x - 5, GY - 2, 10, 2, rgba("#fff6c8", 0.7 * ap));
      }
    } else if (h === "gravity") {
      ctx.save();
      ctx.fillStyle = rgba(col, 0.05 + 0.04 * pulse);
      ctx.fillRect(camera.x, 0, W, GY);
      for (var gk = 0; gk < 6; gk++) {
        var gxx = 36 + gk * (room.worldW - 72) / 5;
        var gyy = 12 + mod(time * 110 + gk * 37, 150);
        rect(gxx, gyy, 1, 20, rgba(col, 0.35 + pulse * 0.2));
        rect(gxx - 2, gyy + 17, 5, 2, rgba(col, 0.45));
      }
      ctx.restore();
      drawLabel("超重场", player.x + player.w / 2, GY - 42, col, 7);
    }
  }

  function drawPortal(pt, room, time, index) {
    var c = pt.choice;
    var col = c.type === "boss" ? "#ff5d7a" : c.type === "world" ? "#ffe28a" : c.type === "shop" ? "#ffd166" : c.type === "rest" ? "#ffb06b" : c.type === "treasure" ? "#7ef0ff" : c.type === "elite" ? "#ff7ad1" : c.type === "cursed" ? "#d68cff" : "#8ff0c8";
    var pulse = 0.5 + 0.5 * Math.sin(time * 3 + index * 1.7);
    glow(pt.x, GY - 2, 17, col, 0.12);
    rect(pt.x - 12, GY - 36, 3, 36, "#09121a");
    rect(pt.x + 9, GY - 36, 3, 36, "#09121a");
    rect(pt.x - 12, GY - 39, 24, 3, "#1a303c");
    rect(pt.x - 9, GY - 41, 18, 2, "#294c5a");
    rect(pt.x - 13, GY - 3, 26, 3, "#12242e");
    for (var i = 0; i < 5; i++) {
      var yy = GY - 31 + i * 5;
      var ww = 12 - Math.abs(i - 2) * 2 + Math.sin(time * 5 + i + index) * 1.4;
      rect(pt.x - ww / 2, yy, ww, 3, rgba(col, 0.22 + i * 0.07 + pulse * 0.18));
    }
    rect(pt.x - 2, GY - 21 + Math.sin(time * 3.4 + index) * 2, 4, 7, rgba("#ffffff", 0.55 + pulse * 0.25));
    // 粒子光点
    for (var j = 0; j < 3; j++) {
      var py = GY - 8 - mod(time * (14 + j * 5) + j * 13, 27);
      rect(pt.x - 4 + j * 4 + Math.sin(time * 2 + j) * 2, py, 1, 2, rgba(col, 0.6));
    }
    if (room.cleared) drawLabel(c.icon + " " + c.label, pt.x, GY - 47, col, 7);
  }

  function drawProps(room, time) {
    var bio = BIOMES[room.biome];
    if (room.pedestal) {
      var ped = room.pedestal;
      rect(ped.x - 9, GY - 3, 18, 3, bio.tileDark);
      rect(ped.x - 7, GY - 11, 14, 8, bio.tile);
      rect(ped.x - 7, GY - 12, 14, 2, bio.tileTop);
      rect(ped.x - 5, GY - 9, 2, 5, rgba("#ffffff", 0.15));
      if (ped.used) {
        rect(ped.x - 2, GY - 15, 4, 3, rgba("#ffffff", 0.18));
      } else {
        var bob = Math.sin(time * 2.6) * 2.2;
        var yy = GY - 25 + bob;
        glow(ped.x, GY - 18, 13, ped.treasure ? "#7ef0ff" : "#ffe4b0", 0.11 + 0.04 * Math.sin(time * 3));
        rect(ped.x - 4, yy - 7, 8, 9, "#f2e5c9");
        rect(ped.x - 5, yy - 8, 10, 2, "#8a6a44");
        rect(ped.x - 5, yy + 1, 10, 2, "#8a6a44");
        rect(ped.x - 1, yy - 5, 2, 5, ped.treasure ? "#ffd166" : "#7ef0ff");
        rect(ped.x - 2, yy - 6, 4, 1, ped.treasure ? "#ffe9a8" : "#d6fbff");
        drawLabel(ped.treasure ? "宝库卷轴" : "细胞卷轴", ped.x, GY - 39, ped.treasure ? "#7ef0ff" : "#f2e5c9", 7);
      }
    }
    if (room.chest) {
      var chest = room.chest;
      var cx = chest.x;
      if (!chest.opened) {
        var pulse = 0.5 + 0.5 * Math.sin(time * 4);
        glow(cx, GY - 8, 18, "#c58bff", 0.1 + pulse * 0.05);
        rect(cx - 11, GY - 14, 22, 3, "#3a2b50");
        rect(cx - 10, GY - 12, 20, 12, "#241a35");
        rect(cx - 10, GY - 12, 20, 2, "#6d4b8c");
        rect(cx - 9, GY - 7, 18, 2, "#4a2b6b");
        rect(cx - 9, GY - 2, 4, 2, "#4a2b6b");
        rect(cx + 5, GY - 2, 4, 2, "#4a2b6b");
        rect(cx - 2, GY - 9, 4, 4, "#ffcf5d");
        rect(cx - 1, GY - 8, 2, 2, rgba("#ffffff", 0.5 + pulse * 0.4));
        rect(cx - 3, GY - 1, 6, 1, rgba("#c58bff", 0.55));
        drawLabel("诅咒宝箱", cx, GY - 27, "#dab0ff", 7);
      } else {
        rect(cx - 11, GY - 19, 22, 3, "#3a2b50");
        rect(cx - 10, GY - 16, 20, 3, "#241a35");
        rect(cx - 10, GY - 10, 20, 10, "#1a1228");
        rect(cx - 9, GY - 10, 18, 2, "#4a2b6b");
        rect(cx - 2, GY - 10, 4, 2, "#ffcf5d");
      }
    }
    if (room.fire) {
      var fire = room.fire;
      var fx = fire.x;
      rect(fx - 9, GY - 4, 18, 3, "#3a2a20");
      rect(fx - 7, GY - 6, 14, 3, "#5a3d2a");
      ctx.save();
      ctx.translate(fx, GY - 5);
      ctx.rotate(time * 0.4);
      rect(-9, -1, 18, 2, "#6b4a30");
      rect(-2, -8, 2, 16, "#6b4a30");
      ctx.restore();
      if (!fire.used) {
        var f1 = Math.sin(time * 11) * 1.8;
        var f2 = Math.sin(time * 7 + 2) * 1.4;
        glow(fx, GY - 17, 24, "#ffb454", 0.1);
        rect(fx - 6, GY - 12, 12, 7, rgba("#ff9d4d", 0.75));
        rect(fx - 4, GY - 18 + f1 * 0.4, 8, 10, rgba("#ffb454", 0.85));
        rect(fx - 2 + f2 * 0.4, GY - 24 - f1, 5, 12, rgba("#ffe6a8", 0.82));
        rect(fx, GY - 30 - f2, 2, 8, rgba("#fff5d8", 0.7));
        rect(fx - 8, GY - 13, 2, 5, rgba("#ff9d4d", 0.5));
        rect(fx + 6, GY - 12, 2, 4, rgba("#ff9d4d", 0.45));
        drawLabel("篝火", fx, GY - 39, "#ffcf8a", 7);
      } else {
        glow(fx, GY - 9, 10, "#ff7a50", 0.05);
        rect(fx - 4, GY - 8, 2, 2, rgba("#ff7a50", 0.4));
        rect(fx + 2, GY - 9, 1, 2, rgba("#ff7a50", 0.3));
      }
    }
    if (room.vendor) {
      var vx = room.vendor.x;
      glow(vx, GY - 20, 24, "#ffd166", 0.06);
      // 摊位桌
      rect(vx - 20, GY - 12, 40, 3, "#5a3f2a");
      rect(vx - 18, GY - 9, 3, 9, "#3a2a1d");
      rect(vx + 15, GY - 9, 3, 9, "#3a2a1d");
      rect(vx - 16, GY - 17, 7, 5, "#6d57a8");
      rect(vx - 15, GY - 19, 5, 2, "#9a80d8");
      rect(vx - 6, GY - 15, 4, 3, "#3f98a8");
      rect(vx + 2, GY - 16, 4, 4, "#c96b7a");
      // 商人
      rect(vx + 11, GY - 24, 8, 12, "#2c2140");
      rect(vx + 12, GY - 29, 6, 6, "#4c3a6b");
      rect(vx + 13, GY - 27, 3, 2, "#ffd166");
      rect(vx + 17, GY - 21, 2, 9, "#20172f");
      // 灯笼
      rect(vx - 22, GY - 24, 2, 12, "#3a2a1d");
      rect(vx - 25, GY - 22, 8, 8, "#2a2018");
      rect(vx - 23, GY - 20, 4, 4, rgba("#ffd166", 0.85));
      rect(vx - 22, GY - 19, 2, 2, rgba("#fff5d0", 0.85));
      drawLabel("流浪商人", vx, GY - 37, "#ffd166", 7);
    }
  }

  function drawPlayerWeapon(p) {
    var run = G.run;
    var w = WEAPONS[run.weapon];
    var breathe = p.onGround && Math.abs(p.vx) < 12 ? Math.sin(p.animT * 2.2) * 0.6 : 0;
    if (w.kind === "ranged") {
      rect(1, -12 + breathe, 9, 2, "#6b5138");
      rect(7, -15 + breathe, 2, 7, "#8d6f4c");
      rect(8, -16 + breathe, 1, 9, "#cbb38a");
      if (p.attack) {
        var kick = Math.max(0, 1 - p.attack.t / p.attack.dur) * 2;
        rect(1 - kick, -12 + breathe, 8, 2, "#8d6f4c");
        rect(11 - kick, -12 + breathe, 3, 1, w.color);
        ctx.strokeStyle = rgba(w.color, 0.55);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(9 - kick, -16 + breathe);
        ctx.lineTo(7 - kick * 2, -12 + breathe);
        ctx.lineTo(9 - kick, -8 + breathe);
        ctx.stroke();
      } else {
        rect(9, -13 + breathe, 2, 2, w.color);
      }
      return;
    }
    if (!p.attack) {
      if (run.weapon === "lance") {
        rect(-4, -13 + breathe, 21, 2, "#7a5b3c");
        rect(17, -15 + breathe, 6, 5, w.color);
        rect(21, -14 + breathe, 3, 2, "#fff3b0");
        rect(3, -12 + breathe, 2, 2, "#e6edf0");
      } else {
        rect(4, -13 + breathe, 2, 8, "#3f5a68");
        rect(5, -19 + breathe, 2, 7, "#dfe9e5");
        rect(5, -21 + breathe, 2, 2, w.color);
        rect(2, -12 + breathe, 5, 2, "#b28a52");
      }
      return;
    }
    var hit = w.combo[p.attack.idx];
    var prog = clamp(p.attack.t / p.attack.dur, 0, 1);
    if (run.weapon === "lance") {
      var ext = Math.sin(Math.min(1, prog * 1.5) * Math.PI) * 12;
      rect(2 + ext, -14 + breathe, 23, 2, "#7a5b3c");
      rect(24 + ext, -16 + breathe, 7, 5, w.color);
      rect(29 + ext, -15 + breathe, 3, 3, "#fff3b0");
      rect(1 + ext, -13 + breathe, 4, 1, "#e6edf0");
      if (prog < 0.72) {
        rect(8 + ext, -17 + breathe, 14, 1, rgba(w.color, 0.5));
        rect(4 + ext, -10 + breathe, 11, 1, rgba(w.color, 0.32));
      }
      return;
    }
    // 断钢刃：弧光 + 刀身
    var a0 = hit.heavy ? -2.35 : -1.35;
    var sweep = hit.heavy ? 3.75 : 2.05;
    var a1 = a0 + sweep * Math.min(1, prog * 1.7);
    ctx.save();
    ctx.strokeStyle = rgba(w.color, 0.85 * (1 - prog * 0.35));
    ctx.lineWidth = hit.heavy ? 3 : 2;
    ctx.lineCap = "butt";
    ctx.beginPath();
    ctx.arc(4, -11 + breathe, hit.reach * 0.75, a0, a1);
    ctx.stroke();
    ctx.strokeStyle = rgba("#ffffff", 0.45 * (1 - prog));
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(4, -11 + breathe, hit.reach * 0.86, a0, a1);
    ctx.stroke();
    ctx.restore();
    var bx = 4 + Math.cos(a1) * hit.reach * 0.85;
    var by = -11 + breathe + Math.sin(a1) * hit.reach * 0.85;
    line(4 + Math.cos(a1) * 5, -11 + breathe + Math.sin(a1) * 5, bx, by, "#e9f3ef", hit.heavy ? 3 : 2);
    rect(2, -13 + breathe, 5, 2, "#b28a52");
    if (hit.heavy) {
      ctx.fillStyle = rgba(w.color, 0.28 * (1 - prog));
      ctx.beginPath();
      ctx.arc(4, -11 + breathe, hit.reach * 0.72, a0, a1);
      ctx.lineTo(4, -11 + breathe);
      ctx.fill();
    }
  }

  function drawPlayer(p, time) {
    if (!p) return;
    var alpha = 1;
    if (p.dead) alpha = clamp(1 - (p.deadT || 0) / 0.55, 0, 1);
    if (alpha <= 0) return;
    if (p.invuln > 0 && p.rollT <= 0 && !p.dead && Math.floor(p.invuln * 24) % 2 === 0) alpha *= 0.45;
    var run = G.run;
    var w = WEAPONS[run.weapon];
    var cx = Math.round(p.x + p.w / 2);
    var by = Math.round(p.y + p.h);
    ctx.save();
    ctx.globalAlpha = alpha;
    if (!p.dead) shadowAt(cx, Math.min(GY - 1, by + 0.5), 7, 0.34);
    if (p.rollT > 0) {
      var spin = (0.24 - p.rollT) / 0.24;
      for (var i = 0; i < 3; i++) {
        var dx = -p.rollDir * (7 + i * 5 + spin * 6);
        rect(cx + dx, by - 11 + i * 2, 5, 2, rgba("#ff5d8f", 0.45 - i * 0.12));
      }
      rect(cx - 6, by - 10, 12, 9, "#1b3140");
      rect(cx - 5, by - 13, 9, 5, "#2a4d5e");
      rect(cx - 4, by - 12, 5, 1, rgba(w.color, 0.7));
      rect(cx - 1 + (p.rollDir > 0 ? 2 : -2), by - 11, 4, 2, "#7ef0ff");
      ctx.restore();
      return;
    }
    ctx.translate(cx, by);
    if (p.facing < 0) ctx.scale(-1, 1);
    var breathe = p.onGround && Math.abs(p.vx) < 12 ? Math.sin(p.animT * 2.2) * 0.6 : 0;
    var moving = p.onGround && Math.abs(p.vx) > 25;
    var stride = moving ? Math.sin(p.animT * 13) : 0;
    var air = !p.onGround;
    // 围巾
    var flow = Math.sin(p.animT * 6 + p.x * 0.08) * 2.4 + (moving ? 2 : 0);
    rect(-12 - flow, -17 + breathe + Math.sin(p.animT * 5) * 1.2, 6, 2, "#ff5d8f");
    rect(-17 - flow * 1.25, -16 + breathe + Math.sin(p.animT * 5 + 1) * 1.8, 5, 2, rgba("#ff5d8f", 0.72));
    rect(-9, -16 + breathe, 5, 3, "#ff5d8f");
    // 腿
    if (air) {
      rect(-4, -6, 3, 4, "#1a2c39");
      rect(1, -7, 3, 5, "#1a2c39");
      rect(2, -3, 4, 2, "#4b6c7a");
      rect(-4, -3, 4, 2, "#3a5664");
    } else {
      var la = stride * 2;
      var lb = -stride * 2;
      rect(-4, -5, 3, 5 + la, "#182b38");
      rect(1, -5, 3, 5 + lb, "#182b38");
      rect(-4, -1 + la, 4, 2, "#7d8d91");
      rect(1, -1 + lb, 4, 2, "#7d8d91");
    }
    // 披风主体
    rect(-5, -16 + breathe, 10, 11, "#1b3342");
    rect(-4, -15 + breathe, 8, 8, "#244657");
    rect(2, -15 + breathe, 2, 4, "#2c586b");
    rect(-5, -7 + breathe, 10, 2, "#0f1c25");
    rect(2, -8 + breathe, 2, 2, "#ffb454");
    // 兜帽与面罩
    rect(-5, -21 + breathe, 10, 6, "#24485a");
    rect(-4, -22 + breathe, 8, 2, "#2f6074");
    rect(-6, -19 + breathe, 2, 7, "#1b3342");
    rect(-3, -19 + breathe, 7, 5, "#d7dfd6");
    rect(0, -18 + breathe, 4, 2, p.hurtFlash > 0 ? "#ff8b8b" : "#7ef0ff");
    rect(-1, -16 + breathe, 3, 1, "#8aa1a8");
    // 武器
    drawPlayerWeapon(p);
    if (p.parryT > 0 || p.parryFlash > 0) {
      var parryActive = p.parryT > 0;
      ctx.save();
      ctx.globalAlpha = alpha * (parryActive ? 0.72 + 0.24 * Math.sin(time * 38) : Math.min(1, p.parryFlash / 0.36));
      ctx.strokeStyle = parryActive ? "#b9ffe6" : "#ffd166";
      ctx.lineWidth = parryActive ? 2.2 : 3;
      var parryRadius = parryActive ? 14 : 15 + (0.36 - p.parryFlash) * 26;
      ctx.beginPath();
      ctx.arc(0, -10, parryRadius, -1.05, 1.05);
      ctx.stroke();
      if (parryActive) {
        ctx.globalAlpha *= 0.45;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, -10, 9, -0.9, 0.9);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (p.healFlash > 0) {
      ctx.globalAlpha = alpha * Math.min(1, p.healFlash * 2);
      ctx.fillStyle = "#84f0b2";
      ctx.fillRect(-6, -20, 11, 18);
      ctx.fillRect(-3, -24, 5, 4);
      ctx.globalAlpha = alpha;
    }
    ctx.restore();
  }

  function drawEnemy(e, time) {
    if (e.dead) {
      var da = clamp(1 - (e.deadT || 0) / 0.34, 0, 1);
      if (da <= 0) return;
      ctx.save();
      ctx.globalAlpha = da * 0.6;
      var c = e.type === "boss" ? "#c18cff" : "#ffb07a";
      rect(e.x + 2, e.y + 2, e.w - 4, e.h - 4, rgba(c, 0.5));
      ctx.restore();
      return;
    }
    var bio = BIOMES[G.run.room.biome];
    var cx = Math.round(e.x + e.w / 2);
    var by = Math.round(e.y + e.h);
    var alpha = 1;
    if (e.invuln > 0 && Math.floor(e.invuln * 20) % 2 === 0) alpha = 0.6;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (e.type !== "bat" && e.type !== "wisp") shadowAt(cx, GY - 1, e.type === "boss" ? 19 : e.w * 0.5, e.type === "boss" ? 0.42 : 0.32);
    if (e.elite) {
      ctx.strokeStyle = rgba("#ff6aa8", 0.42 + 0.15 * Math.sin(time * 5));
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(e.x) - 2.5, Math.round(e.y) - 2.5, e.w + 5, e.h + 5);
    }
    if (e.type === "husk") drawHusk(e, time);
    else if (e.type === "guard") drawGuard(e, time);
    else if (e.type === "spitter") drawSpitter(e, time);
    else if (e.type === "bat") drawBat(e, time);
    else if (e.type === "hound") drawHound(e, time);
    else if (e.type === "totem") drawTotem(e, time);
    else if (e.type === "wisp") drawWisp(e, time);
    else if (e.type === "brute") drawBrute(e, time);
    else if (e.type === "boss") drawBoss(e, time, bio);
    if (e.hitFlash > 0) {
      ctx.globalAlpha = Math.min(0.75, e.hitFlash * 4.5);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(Math.round(e.x) + 1, Math.round(e.y) + 1, e.w - 2, e.h - 2);
    }
    ctx.restore();
    drawEnemyUi(e, time);
  }

  function drawHusk(e) {
    var cx = Math.round(e.x + e.w / 2);
    var by = Math.round(e.y + e.h);
    ctx.save();
    ctx.translate(cx, by);
    if (e.facing < 0) ctx.scale(-1, 1);
    var lean = e.mode === "windup" ? -2 : 0;
    var lunge = e.mode === "lunge" ? 3 : 0;
    rect(-4, -6, 3, 6, "#3a2620");
    rect(1, -5, 3, 5, "#3a2620");
    rect(-4, -1, 4, 1, "#6b4a38");
    rect(-5, -15 + lean, 10, 10, "#734436");
    rect(-4, -17 + lean, 7, 4, "#8d573f");
    rect(-5, -8 + lean, 9, 2, "#3b221e");
    if (e.mode === "lunge" || e.mode === "windup") {
      rect(3 + lunge, -13 + lean, 7, 2, "#8d573f");
      rect(9 + lunge, -14 + lean, 3, 3, "#d0a57a");
    } else {
      rect(3, -13 + lean, 3, 7, "#8d573f");
    }
    rect(-3, -22 + lean, 8, 6, "#3f2a26");
    rect(-2, -21 + lean, 6, 4, "#5a3a31");
    rect(1, -19 + lean, 3, 1, "#ffd166");
    rect(2, -19 + lean, 1, 1, "#fff3b8");
    rect(-7, -10 + lean, 2, 4, "#6b6f72");
    rect(-7, -6 + lean, 2, 2, "#8a8f92");
    ctx.restore();
  }

  function drawGuard(e) {
    var cx = Math.round(e.x + e.w / 2);
    var by = Math.round(e.y + e.h);
    ctx.save();
    ctx.translate(cx, by);
    if (e.facing < 0) ctx.scale(-1, 1);
    var bob = Math.sin(e.t * 18) * 1.2;
    rect(-5, -6, 4, 6, "#24343d");
    rect(1, -6, 4, 6, "#24343d");
    rect(-5, -1, 5, 1, "#9aa9ad");
    rect(1, -1, 5, 1, "#9aa9ad");
    rect(-6, -19, 12, 13, "#3d5864");
    rect(-4, -19, 8, 4, "#547380");
    rect(-7, -20, 4, 5, "#567786");
    rect(3, -20, 4, 5, "#567786");
    rect(-6, -8, 12, 2, "#1c2a31");
    rect(-4, -25, 8, 6, "#6a8793");
    rect(-2, -29, 4, 4, "#c0394f");
    rect(0, -23, 5, 2, e.mode === "windup" || e.mode === "bash" ? "#ff8b5d" : "#ffd166");
    var shieldUp = e.shieldUp;
    if (!shieldUp) {
      rect(3, -13, 6, 8, "#56717d");
      rect(4, -12, 2, 2, "#e6edf0");
      rect(1, -15, 3, 5, "#3d5864");
    } else {
      var shake = e.mode === "windup" ? bob : 0;
      rect(2 + shake, -22, 10, 15, "#314954");
      rect(3 + shake, -21, 8, 13, "#54737f");
      rect(4 + shake, -19, 6, 1, "#7d9ca8");
      rect(4 + shake, -15, 6, 1, "#7d9ca8");
      rect(8 + shake, -21, 2, 13, "#2c434f");
      rect(6 + shake, -11, 2, 2, "#ffd166");
      rect(4 + shake, -20, 2, 2, rgba("#ffffff", 0.25));
    }
    ctx.restore();
  }

  function drawSpitter(e, time) {
    var cx = Math.round(e.x + e.w / 2);
    var by = Math.round(e.y + e.h);
    ctx.save();
    ctx.translate(cx, by);
    if (e.facing < 0) ctx.scale(-1, 1);
    var sway = Math.sin(time * 3 + e.x * 0.1) * 0.8;
    rect(-4, -5, 3, 5, "#3d3354");
    rect(1, -5, 3, 5, "#3d3354");
    rect(-4, -1, 4, 1, "#8c7bb0");
    rect(-4, -14 + sway, 8, 10, "#a595c8");
    rect(-3, -13 + sway, 5, 6, "#c2b3e0");
    rect(-6, -21 + sway, 12, 4, "#6b3aa8");
    rect(-5, -24 + sway, 10, 4, "#8a4dd0");
    rect(-2, -26 + sway, 4, 2, "#a66be0");
    rect(-4, -22 + sway, 2, 2, "#7ef0d2");
    rect(2, -23 + sway, 2, 2, "#7ef0d2");
    rect(0, -17 + sway, 3, 1, "#3a2b5a");
    rect(1, -16 + sway, 1, 1, "#ffd166");
    rect(4, -13 + sway, 3, 3, "#a595c8");
    if (e.mode === "windup") {
      var pw = 4 + Math.min(4, e.t * 9);
      glow(9, -12 + sway, pw + 4, "#c58bff", 0.16);
      rect(8 - pw / 2, -12 + sway - pw / 2, pw, pw, rgba("#d7a8ff", 0.9));
      rect(9 - pw / 4, -12 + sway - pw / 4, pw / 2, pw / 2, "#ffffff");
    }
    ctx.restore();
  }

  function drawBat(e, time) {
    var cx = Math.round(e.x + e.w / 2);
    var cy = Math.round(e.y + e.h / 2);
    ctx.save();
    ctx.translate(cx, cy);
    if (e.mode === "dive") ctx.rotate(Math.atan2(e.vy, e.vx) * 0.6);
    else if (e.facing < 0) ctx.scale(-1, 1);
    var flap = Math.sin(time * 17 + e.bob) * 2.4;
    var wingY = e.mode === "dive" ? -3 : -1 + flap;
    rect(-13, wingY, 7, 2, "#b9793d");
    rect(-9, wingY - 2, 3, 2, "#c98a41");
    rect(5, wingY, 7, 2, "#b9793d");
    rect(5, wingY - 2, 3, 2, "#c98a41");
    rect(-5, -4, 9, 7, "#5a3c25");
    rect(-4, -5, 6, 2, "#7a5435");
    rect(-3, -6, 2, 2, "#3a2618");
    rect(2, -6, 2, 2, "#3a2618");
    rect(1, -1, 2, 2, e.mode === "aim" ? "#ff8b5d" : "#7ef0ff");
    rect(2, 2, 1, 2, "#d5b07a");
    rect(-3, 3, 1, 2, "#d5b07a");
    ctx.restore();
  }

  function drawHound(e, time) {
    var cx = Math.round(e.x + e.w / 2);
    var by = Math.round(e.y + e.h);
    ctx.save();
    ctx.translate(cx, by);
    if (e.facing < 0) ctx.scale(-1, 1);
    var crouch = e.mode === "windup" ? 2 : 0;
    var stride = e.mode === "dash" ? 4 : Math.sin(time * 12 + e.x) * 1.5;
    var glow = e.mode === "windup" || e.mode === "dash";
    if (e.mode === "dash") {
      for (var d = 0; d < 3; d++) rect(-11 - d * 5, -9 + d * 2, 7, 2, rgba("#ff9d5c", 0.28));
    }
    rect(-8, -3 - crouch, 4, 3, "#3a2224");
    rect(-3, -2 - crouch, 4, 2, "#3a2224");
    rect(6, -3 - crouch, 4, 3, "#3a2224");
    // 躯干
    rect(-9, -8 - crouch, 14, 5, "#5c2d2e");
    rect(-8, -10 - crouch, 11, 3, "#7c3a34");
    rect(-7, -11 - crouch, 4, 2, "#a34e3a");
    // 尾巴
    rect(-13 - stride, -11 - crouch, 5, 2, "#7c3a34");
    rect(-15 - stride, -13 - crouch, 3, 2, "#a34e3a");
    // 头
    rect(4, -12 - crouch, 7, 5, "#7c3a34");
    rect(9, -10 - crouch, 4, 3, "#a34e3a");
    rect(10, -9 - crouch, 2, 1, "#fff0d0");
    rect(5, -12 - crouch, 2, 2, "#ffb454");
    rect(5, -11 - crouch, 1, 1, glow ? "#fff3b0" : "#ff5d5d");
    rect(2, -14 - crouch, 2, 3, "#5c2d2e");
    rect(7, -14 - crouch, 2, 3, "#5c2d2e");
    if (e.mode === "dash" || e.mode === "windup") {
      line(-10, -8, 10, -8, rgba("#ffb454", 0.35), 2);
    }
    ctx.restore();
  }

  function drawTotem(e, time) {
    var cx = Math.round(e.x + e.w / 2);
    var by = Math.round(e.y + e.h);
    ctx.save();
    ctx.translate(cx, by);
    var charge = e.mode === "charge";
    var p = charge ? clamp(e.t / 0.62, 0, 1) : 0;
    var bob = Math.sin(time * 2.2 + e.x) * 0.6;
    rect(-7, -4, 14, 4, "#2e3138");
    rect(-6, -8 + bob, 12, 4, "#3c4048");
    rect(-5, -18 + bob, 10, 10, "#4b4f59");
    rect(-4, -23 + bob, 8, 5, "#5c626e");
    rect(-7, -24 + bob, 2, 7, "#363a42");
    rect(5, -24 + bob, 2, 7, "#363a42");
    rect(-2, -20 + bob, 4, 5, rgba("#ff9a6b", 0.5 + p * 0.5));
    rect(-1, -19 + bob, 2, 3, charge ? "#fff0c8" : "#ffd166");
    rect(-4, -15 + bob, 8, 1, "#2a2d33");
    rect(-5, -12 + bob, 10, 1, rgba("#ffb454", 0.55));
    rect(-2, -9 + bob, 1, 3, "#ffd166");
    rect(2, -9 + bob, 1, 3, "#ffd166");
    if (charge) {
      glow(0, -18 + bob, 10 + p * 8, "#ff9a6b", 0.15 + p * 0.15);
      ctx.strokeStyle = rgba("#ffb454", 0.55 * p);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, -18 + bob, 9 + p * 5, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawWisp(e, time) {
    var cx = Math.round(e.x + e.w / 2);
    var cy = Math.round(e.y + e.h / 2);
    ctx.save();
    ctx.translate(cx, cy);
    var bob = Math.sin(time * 4 + e.bob) * 1.5;
    var charge = e.mode === "windup";
    glow(0, bob, 14, "#b98cff", 0.12 + (charge ? 0.12 : 0));
    // 飘带
    for (var i = 0; i < 3; i++) {
      var ox = Math.sin(time * 4 + i * 1.8) * 4;
      rect(-7 + i * 4 + ox * 0.4, 3 + bob + i * 2, 4, 2, rgba("#b98cff", 0.35 - i * 0.07));
    }
    // 核心
    rect(-5, -5 + bob, 10, 10, "#4a2d7c");
    rect(-4, -6 + bob, 8, 10, "#6d45ae");
    rect(-2, -4 + bob, 4, 4, charge ? "#fff3b0" : "#d9b6ff");
    rect(-1, -3 + bob, 2, 2, "#ffffff");
    // 兜帽角
    rect(-6, -10 + bob, 3, 5, "#3a2364");
    rect(3, -10 + bob, 3, 5, "#3a2364");
    rect(-6, -2 + bob, 2, 4, "#7f5cc4");
    rect(4, -2 + bob, 2, 4, "#7f5cc4");
    if (charge) {
      glow(0, bob, 18, "#d9b6ff", 0.14);
      ctx.strokeStyle = rgba("#ffe8ff", 0.55);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, bob, 11 + Math.sin(time * 12) * 2, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawBrute(e, time) {
    var cx = Math.round(e.x + e.w / 2);
    var by = Math.round(e.y + e.h);
    ctx.save();
    ctx.translate(cx, by);
    if (e.facing < 0) ctx.scale(-1, 1);
    var lift = e.mode === "slam_wind" ? -8 : (e.mode === "slam" ? 2 : 0);
    var anim = Math.abs(e.vx) > 8 ? Math.sin(time * 8 + e.x) * 1.5 : 0;
    // 腿
    rect(-11, -8, 6, 8, "#3c2a26");
    rect(5, -8, 6, 8, "#3c2a26");
    rect(-12, -2, 8, 2, "#9c7b57");
    rect(4, -2, 8, 2, "#9c7b57");
    // 身体
    rect(-12, -24 + anim, 24, 17, "#5d3b32");
    rect(-10, -22 + anim, 20, 11, "#7a4e3c");
    rect(-8, -26 + anim, 16, 4, "#4a2e29");
    rect(-6, -20 + anim, 12, 4, "#9c5d46");
    rect(-3, -21 + anim, 6, 6, rgba("#ffb454", 0.35));
    // 肩甲
    rect(-16, -26 + anim + lift, 7, 9, "#3a2a28");
    rect(11, -26 + anim + lift, 7, 9, "#3a2a28");
    rect(-15, -28 + anim + lift, 5, 3, "#b27a4f");
    rect(12, -28 + anim + lift, 5, 3, "#b27a4f");
    // 头
    rect(-6, -31 + anim + lift, 12, 7, "#4a2e29");
    rect(-4, -29 + anim + lift, 8, 4, "#6b4437");
    rect(-3, -28 + anim + lift, 2, 2, "#ffd166");
    rect(2, -28 + anim + lift, 2, 2, "#ffd166");
    rect(-2, -26 + anim + lift, 5, 1, "#2a1a18");
    // 巨锤
    rect(10, -22 + anim + lift, 4, 22, "#7a6045");
    rect(7, -28 + anim + lift, 12, 8, "#8a8f99");
    rect(8, -27 + anim + lift, 10, 3, "#c3cad3");
    rect(8, -22 + anim + lift, 10, 2, "#5a616b");
    if (e.mode === "slam_wind") {
      glow(0, -6, 20, "#ffb454", 0.12);
    }
    ctx.restore();
  }

  function drawBoss(e, time, bio) {
    if (e.variant === "oracle") { drawOracle(e, time); return; }
    if (e.variant === "mother") { drawMother(e, time); return; }
    drawWarden(e, time, bio);
  }

  function drawOracle(e, time) {
    var cx = Math.round(e.x + e.w / 2);
    var by = Math.round(e.y + e.h);
    ctx.save();
    ctx.translate(cx, by);
    if (e.facing < 0) ctx.scale(-1, 1);
    var bob = Math.sin(time * 2.8) * 2;
    var enraged = e.phase === 2;
    var wind = e.mode === "volley_wind" || e.mode === "ring_wind" || e.mode === "slam_wind" || e.mode === "teleport_in";
    glow(0, -24 + bob, 27, enraged ? "#ff8ad8" : "#9ce8ff", 0.09 + (wind ? 0.07 : 0));
    // 旋转星环
    ctx.save();
    ctx.translate(0, -34 + bob);
    ctx.rotate(time * (enraged ? 1.8 : 0.9));
    ctx.strokeStyle = rgba(enraged ? "#ff8ad8" : "#ffe6a8", 0.8);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 21, 6, 0, 0, TAU);
    ctx.stroke();
    for (var oi = 0; oi < 4; oi++) {
      var oa = oi * (TAU / 4);
      rect(Math.cos(oa) * 21 - 1, Math.sin(oa) * 6 - 1, 3, 3, enraged ? "#ffc2ef" : "#fff3c4");
    }
    ctx.restore();
    // 长袍
    rect(-13, -24 + bob, 26, 24, "#2a2358");
    rect(-10, -27 + bob, 20, 9, "#3c3480");
    rect(-12, -11 + bob, 24, 11, "#342c6e");
    rect(-8, -20 + bob, 16, 12, "#4a4194");
    rect(-3, -18 + bob, 6, 11, enraged ? "#ff8ad8" : "#9ce8ff");
    rect(-1, -16 + bob, 2, 7, "#ffffff");
    // 飘带
    rect(-17 + Math.sin(time * 3) * 2, -18 + bob, 5, 15, rgba("#6d61c9", 0.65));
    rect(12 - Math.sin(time * 3) * 2, -18 + bob, 5, 15, rgba("#6d61c9", 0.65));
    // 兜帽头部与面具
    rect(-9, -39 + bob, 18, 13, "#221c4a");
    rect(-7, -40 + bob, 14, 4, "#494096");
    rect(-6, -35 + bob, 12, 8, "#f0ebff");
    rect(-4, -32 + bob, 8, 2, enraged ? "#ff5d8a" : "#6b5bd1");
    rect(-3, -32 + bob, 2, 2, "#ffffff");
    rect(2, -32 + bob, 2, 2, "#ffffff");
    rect(-2, -28 + bob, 4, 1, "#a79bd9");
    // 悬浮镜片
    rect(-17, -30 + bob, 2, 9, "#ffe6a8");
    rect(15, -30 + bob, 2, 9, "#ffe6a8");
    rect(-18, -27 + bob, 4, 3, enraged ? "#ff8ad8" : "#9ce8ff");
    rect(14, -27 + bob, 4, 3, enraged ? "#ff8ad8" : "#9ce8ff");
    if (wind) {
      ctx.strokeStyle = rgba(enraged ? "#ff8ad8" : "#9ce8ff", 0.55 + 0.25 * Math.sin(time * 18));
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, -24 + bob, 15 + Math.sin(time * 9) * 3, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMother(e, time) {
    var cx = Math.round(e.x + e.w / 2);
    var by = Math.round(e.y + e.h);
    ctx.save();
    ctx.translate(cx, by);
    if (e.facing < 0) ctx.scale(-1, 1);
    var bob = Math.sin(time * 2.2) * 1.6;
    var enraged = e.phase === 2;
    var wind = e.mode === "volley_wind" || e.mode === "ring_wind" || e.mode === "slam_wind" || e.mode === "summon";
    glow(0, -26 + bob, 34, enraged ? "#ff5d8a" : "#c18cff", 0.1 + (wind ? 0.06 : 0));
    // 触手
    for (var i = 0; i < 5; i++) {
      var sway = Math.sin(time * 3 + i * 1.4) * 4;
      rect(-18 + i * 8 + sway * 0.3, -15 + bob, 6, 16, rgba("#4a1740", 0.9));
      rect(-19 + i * 8 + sway, -2, 5, 4, rgba("#7a234e", 0.9));
      rect(-17 + i * 8 + sway * 0.6, -7, 3, 5, rgba("#ff73a8", 0.45));
    }
    // 躯体与甲壳
    rect(-15, -40 + bob, 30, 28, "#2e1338");
    rect(-12, -42 + bob, 24, 20, "#421b4c");
    rect(-9, -37 + bob, 18, 15, enraged ? "#6b1e4a" : "#4d2460");
    rect(-5, -34 + bob, 10, 9, rgba(enraged ? "#ff5d8a" : "#c18cff", 0.7 + 0.2 * Math.sin(time * 6)));
    rect(-2, -32 + bob, 4, 5, "#ffffff");
    rect(-11, -40 + bob, 4, 17, rgba("#7ef0d2", 0.35));
    rect(8, -40 + bob, 4, 17, rgba("#7ef0d2", 0.35));
    // 三眼与冠角
    rect(-9, -50 + bob, 18, 11, "#24102c");
    rect(-7, -52 + bob, 14, 4, "#4b1d55");
    rect(-8, -47 + bob, 5, 3, enraged ? "#ff5d8a" : "#7ef0d2");
    rect(4, -47 + bob, 5, 3, enraged ? "#ff5d8a" : "#7ef0d2");
    rect(-2, -49 + bob, 4, 4, "#ffe6a8");
    rect(-1, -48 + bob, 2, 2, "#ffffff");
    rect(-13, -56 + bob, 3, 9, "#9a3d86");
    rect(11, -56 + bob, 3, 9, "#9a3d86");
    rect(-4, -60 + bob, 2, 9, enraged ? "#ff5d8a" : "#c18cff");
    rect(3, -60 + bob, 2, 9, enraged ? "#ff5d8a" : "#c18cff");
    // 胸前护符
    rect(-4, -24 + bob, 8, 2, "#ffe6a8");
    rect(-2, -22 + bob, 4, 5, enraged ? "#ff5d8a" : "#7ef0d2");
    if (wind) {
      ctx.strokeStyle = rgba(enraged ? "#ff5d8a" : "#c18cff", 0.45 + 0.25 * Math.sin(time * 16));
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, GY - e.y - e.h + 2, 32 + Math.sin(time * 8) * 4, 7, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawWarden(e, time, bio) {
    var cx = Math.round(e.x + e.w / 2);
    var by = Math.round(e.y + e.h);
    ctx.save();
    ctx.translate(cx, by);
    if (e.facing < 0) ctx.scale(-1, 1);
    var bob = Math.sin(time * 2.4) * 1.2;
    var enraged = e.phase === 2;
    var wind = e.mode === "charge_wind" || e.mode === "slam_wind" || e.mode === "volley_wind";
    if (e.mode === "charge") {
      for (var m = 0; m < 3; m++) rect(-26 - m * 8, -22 + m * 7, 8, 2, rgba("#ff5d8a", 0.28));
    }
    if (e.mode === "slam_air") {
      rect(-19, -17, 4, 10, rgba("#ffb454", 0.3));
      rect(15, -17, 4, 10, rgba("#ffb454", 0.3));
    }
    // 斗篷
    rect(-16, -35 + bob, 5, 23, "#22183d");
    rect(-12, -30 + bob, 3, 17, "#33245c");
    rect(9, -32 + bob, 5, 20, "#241a42");
    // 腿
    rect(-11, -12, 7, 12, "#1c1630");
    rect(3, -12, 7, 12, "#1c1630");
    rect(-12, -4, 8, 4, "#2e2548");
    rect(3, -4, 9, 4, "#2e2548");
    rect(-10, -3, 5, 1, "#8f6fd8");
    rect(4, -3, 6, 1, "#8f6fd8");
    // 肩甲尖刺
    rect(-18, -38 + bob, 6, 8, "#4d3c78");
    rect(12, -38 + bob, 6, 8, "#4d3c78");
    rect(-20, -43 + bob, 3, 7, "#9b7de0");
    rect(17, -43 + bob, 3, 7, "#9b7de0");
    // 躯干
    rect(-12, -36 + bob, 24, 25, "#2c2148");
    rect(-9, -35 + bob, 18, 18, "#3a2b60");
    rect(-6, -33 + bob, 12, 11, enraged ? "#5c1d3f" : "#472c68");
    rect(-3, -31 + bob, 6, 7, rgba(enraged ? "#ff5d8a" : "#c18cff", 0.75 + 0.15 * Math.sin(time * (enraged ? 8 : 4))));
    rect(-1, -29 + bob, 2, 3, "#fff0ff");
    // 手臂
    rect(10, -33 + bob, 7, 6, "#43326c");
    if (wind) rect(15, -39 + bob, 6, 11, "#5a448c");
    else rect(15, -28 + bob, 4, 15, "#2b2048");
    rect(15, -14 + bob, 4, 4, "#6b52a3");
    // 头部
    rect(-8, -47 + bob, 16, 10, "#201833");
    rect(-6, -49 + bob, 12, 4, "#352657");
    rect(-12, -52 + bob, 4, 8, "#8f6fd8");
    rect(8, -52 + bob, 4, 8, "#8f6fd8");
    rect(-5, -45 + bob, 11, 4, "#0e0a18");
    rect(-2, -44 + bob, 7, 2, enraged ? "#ff5d7a" : "#c18cff");
    rect(0, -44 + bob, 3, 2, "#fff0ff");
    // 王冠尖刺
    rect(-5, -55 + bob, 2, 5, "#c18cff");
    rect(-1, -57 + bob, 2, 7, "#ffd6ff");
    rect(3, -55 + bob, 2, 5, "#c18cff");
    ctx.restore();
    if (enraged) {
      glow(cx, by - 24, 26, "#ff5d8a", 0.05 + 0.02 * Math.sin(time * 5));
    }
  }

  function drawEnemyUi(e, time) {
    if (e.dead) return;
    if (e.type !== "boss" && (e.elite || e.hp < e.maxHp)) {
      var w = Math.max(14, e.w + 2);
      var x = Math.round(e.x + e.w / 2 - w / 2);
      var y = Math.round(e.y - 5);
      rect(x - 1, y - 1, w + 2, 4, "rgba(5,9,14,.75)");
      rect(x, y, Math.round(w * clamp(e.hp / e.maxHp, 0, 1)), 2, e.elite ? "#ff6aa8" : "#e25b5b");
    }
    var warning = e.mode === "windup" || e.mode === "aim" || e.mode === "charge" || e.mode === "charge_wind" || e.mode === "slam_wind" || e.mode === "volley_wind" || e.mode === "ring_wind" || e.mode === "teleport_in";
    if (warning) {
      var tx = Math.round(e.x + e.w / 2);
      var ty = Math.round(e.y - (e.type === "boss" ? 15 : 12) + Math.sin(time * 18) * 1.5);
      drawLabel("!", tx, ty, e.type === "boss" ? "#ff5d8a" : "#ffd166", e.type === "boss" ? 13 : 10);
    }
    if (e.type === "boss" && e.mode === "stun") {
      drawLabel("破防", Math.round(e.x + e.w / 2), Math.round(e.y - 15), "#ffd166", 10);
    }
  }

  function drawPickups(room) {
    room.pickups.forEach(function (pk) {
      var cx = pk.x + 3;
      var cy = pk.y + 3;
      var bob = Math.sin(pk.t * 5 + pk.x * 0.1) * 1.2;
      if (pk.type === "gold") {
        glow(cx, cy + bob, 6, "#ffd166", 0.08);
        rect(cx - 2, cy - 3 + bob, 4, 6, "#ffd166");
        rect(cx - 1, cy - 2 + bob, 2, 2, "#fff3b0");
        rect(cx - 1, cy + 2 + bob, 2, 1, "#c9963c");
      } else if (pk.type === "cell") {
        glow(cx, cy + bob, 8, "#7ef0ff", 0.12);
        rect(cx - 3, cy - 1 + bob, 6, 3, "#7ef0ff");
        rect(cx - 1, cy - 3 + bob, 3, 6, "#7ef0ff");
        rect(cx - 1, cy - 1 + bob, 2, 2, "#eaffff");
      } else if (pk.type === "heart") {
        glow(cx, cy + bob, 7, "#ff6a7a", 0.1);
        rect(cx - 4, cy - 2 + bob, 3, 3, "#ff6a7a");
        rect(cx + 1, cy - 2 + bob, 3, 3, "#ff6a7a");
        rect(cx - 3, cy + bob, 6, 3, "#ff6a7a");
        rect(cx - 2, cy + 2 + bob, 4, 2, "#ff6a7a");
        rect(cx - 1, cy + 3 + bob, 2, 1, "#ff6a7a");
        rect(cx - 2, cy - 1 + bob, 1, 2, "#ffb3bb");
      }
    });
  }

  function drawProjectiles(room, time) {
    G.run.projectiles.forEach(function (pr) {
      if (pr.kind === "arrow") {
        var dir = pr.vx >= 0 ? 1 : -1;
        rect(pr.x - pr.vx * 0.03 - 3, pr.y - 1, 6, 2, rgba(pr.color, 0.22));
        rect(pr.x - 4 * dir, pr.y - 1, 8, 2, "#e9f3ef");
        rect(pr.x + 2 * dir, pr.y - 2, 3, 4, pr.color);
        rect(pr.x - 6 * dir, pr.y - 2, 2, 1, pr.color);
        rect(pr.x - 6 * dir, pr.y + 1, 2, 1, pr.color);
      } else if (pr.kind === "pellet") {
        glow(pr.x, pr.y, 6, pr.color, 0.22);
        rect(pr.x - 2, pr.y - 2, 4, 4, "#fff6cc");
        rect(pr.x - 3, pr.y - 1, 6, 2, pr.color);
        rect(pr.x - 1, pr.y - 3, 2, 6, pr.color);
      } else if (pr.kind === "orb") {
        var r = pr.r || 3;
        glow(pr.x, pr.y, r + 5, pr.color, 0.2);
        rect(pr.x - r, pr.y - r, r * 2, r * 2, rgba(pr.color, 0.92));
        rect(pr.x - Math.max(1, r - 2), pr.y - Math.max(1, r - 2), 2, 2, "#ffffff");
      } else if (pr.kind === "shock") {
        var step = Math.sin(time * 28 + pr.x * 0.25) * 2;
        rect(pr.x - 7, GY - 4, 14, 4, rgba(pr.color, 0.35));
        rect(pr.x - 3, GY - 11 - step, 6, 9, rgba(pr.color, 0.85));
        rect(pr.x - 1, GY - 17 - step, 2, 8, "#fff2cc");
        rect(pr.x - 9, GY - 2, 4, 2, rgba(pr.color, 0.5));
        rect(pr.x + 5, GY - 2, 4, 2, rgba(pr.color, 0.5));
      }
    });
  }

  function drawBolts(room, time) {
    if (!room.bolts || !room.bolts.length) return;
    ctx.save();
    room.bolts.forEach(function (b) {
      var a = clamp(b.life / b.maxLife, 0, 1);
      var segs = 7;
      var pts = [{ x: b.x1, y: b.y1 }];
      for (var i = 1; i < segs; i++) {
        var t = i / segs;
        var nx = b.x1 + (b.x2 - b.x1) * t;
        var ny = b.y1 + (b.y2 - b.y1) * t;
        var off = ((Math.sin(b.seed + i * 12.7) * 0.5 + Math.sin(time * 42 + i * 3.3) * 0.5) * 9) * (1 - Math.abs(t - 0.5));
        var dx = b.x2 - b.x1;
        var dy = b.y2 - b.y1;
        var len = Math.sqrt(dx * dx + dy * dy) || 1;
        pts.push({ x: nx - dy / len * off, y: ny + dx / len * off });
      }
      pts.push({ x: b.x2, y: b.y2 });
      ctx.strokeStyle = rgba(b.color, 0.35 * a);
      ctx.lineWidth = 4;
      ctx.beginPath();
      pts.forEach(function (p, idx) { if (idx === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
      ctx.stroke();
      ctx.strokeStyle = rgba("#fffbe6", 0.95 * a);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      pts.forEach(function (p, idx) { if (idx === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
      ctx.stroke();
      glow(b.x2, b.y2, 9, b.color, 0.28 * a);
    });
    ctx.restore();
  }

  function drawParticles(room) {
    var ps = room.particles;
    if (!ps.length) return;
    ctx.save();
    for (var i = 0; i < ps.length; i++) {
      var p = ps[i];
      var a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      var s = Math.max(1, Math.round(p.size * (0.5 + a * 0.5)));
      ctx.fillRect(Math.round(p.x), Math.round(p.y), s, s);
    }
    ctx.restore();
  }

  function drawFloaters(room) {
    var fs = room.floaters;
    if (!fs.length) return;
    ctx.save();
    for (var i = 0; i < fs.length; i++) {
      var f = fs[i];
      var a = clamp(f.life / 0.22, 0, 1);
      ctx.globalAlpha = a;
      drawLabel(f.text, f.x, f.y, f.color, f.size);
    }
    ctx.restore();
  }

  function drawSkillFx(room) {
    if (!room.skillFx) return;
    var f = room.skillFx;
    var prog = clamp(f.t / f.dur, 0, 1);
    var r = 14 + prog * 48;
    ctx.save();
    ctx.strokeStyle = rgba("#7ef0ff", 0.85 * (1 - prog));
    ctx.lineWidth = 3 * (1 - prog) + 1;
    ctx.beginPath();
    ctx.arc(f.x, f.y, r, 0, TAU);
    ctx.stroke();
    ctx.strokeStyle = rgba("#ffffff", 0.4 * (1 - prog));
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(f.x, f.y, 8 + prog * 40, 0, TAU);
    ctx.stroke();
    ctx.restore();
  }

  function drawVignette(run, time) {
    if (!player) return;
    if (player.hurtFlash > 0) {
      ctx.fillStyle = rgba("#ff5064", player.hurtFlash * 0.22);
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = rgba("#ff5064", player.hurtFlash * 0.35);
      ctx.fillRect(0, 0, W, 2);
      ctx.fillRect(0, H - 2, W, 2);
    }
    var max = maxHp(run);
    if (!player.dead && run.hp / max <= 0.3) {
      var pulse = 0.06 + 0.05 * (0.5 + 0.5 * Math.sin(time * 5));
      ctx.fillStyle = rgba("#ff2a3d", pulse);
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = rgba("#ff2a3d", 0.35);
      ctx.fillRect(0, 0, W, 2);
      ctx.fillRect(0, H - 2, W, 2);
    }
    if (run.curse > 0) {
      ctx.fillStyle = rgba("#a75dff", 0.04 + 0.03 * Math.sin(time * 4));
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = rgba("#d68cff", 0.45);
      var c = 14;
      ctx.fillRect(0, 0, c, 1); ctx.fillRect(0, 0, 1, c);
      ctx.fillRect(W - c, 0, c, 1); ctx.fillRect(W - 1, 0, 1, c);
      ctx.fillRect(0, H - 1, c, 1); ctx.fillRect(0, H - c, 1, c);
      ctx.fillRect(W - c, H - 1, c, 1); ctx.fillRect(W - 1, H - c, 1, c);
    }
    if (player.healFlash > 0) {
      ctx.fillStyle = rgba("#84f0b2", Math.min(1, player.healFlash) * 0.12);
      ctx.fillRect(0, 0, W, H);
    }
  }

  function drawBackdrop(time) {
    var bio = BIOMES.keep;
    var cam = 20 + mod(time * 12, 520);
    drawSky(bio, time, cam);
    // 地面与地板
    rect(0, GY, W, H - GY, bio.tile);
    rect(0, GY, W, 2, bio.tileTop);
    rect(0, GY + 2, W, 1, bio.tileDark);
    for (var x = 0; x < W; x += 26) {
      var s = unit(Math.floor(x / 3), 51);
      if (s > 0.58) rect(x + 2, GY + 9, 14, 1, bio.tileDark);
      else if (s < 0.12) rect(x + 7, GY + 12, 3, 2, rgba(bio.tileTop, 0.3));
    }
    rect(0, H - 12, W, 12, "rgba(0,0,0,.3)");
    for (var i = 0; i < 12; i++) {
      var px = mod(i * 47 + time * (3 + i % 3), W + 20) - 10;
      var py = 80 + mod(i * 29 + time * 7, 140);
      rect(px, py, 1, 1, rgba(bio.accent, 0.2 + 0.13 * Math.sin(time + i)));
    }
    // 中央徽记
    ctx.save();
    ctx.translate(W / 2, 118);
    ctx.strokeStyle = rgba(bio.accent, 0.1);
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 44, 0, TAU); ctx.stroke();
    ctx.strokeStyle = rgba(bio.accent, 0.08);
    ctx.beginPath(); ctx.arc(0, 0, 31, 0, TAU); ctx.stroke();
    ctx.rotate(time * 0.1);
    for (var k = 0; k < 4; k++) {
      ctx.rotate(Math.PI / 2);
      rect(-3, -52, 6, 10, rgba(bio.accent, 0.1));
    }
    ctx.restore();
  }

  function draw(time) {
    if (!ctx) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, W, H);
    if (!G.run || !G.run.room) {
      drawBackdrop(time);
      return;
    }
    var run = G.run;
    var room = run.room;
    var bio = BIOMES[room.biome];
    var cam = clamp(camera.x, 0, Math.max(0, room.worldW - W));
    var sh = G.shake;
    var sx = sh > 0.05 ? (Math.random() * 2 - 1) * sh : 0;
    var sy = sh > 0.05 ? (Math.random() * 2 - 1) * sh : 0;
    ctx.save();
    ctx.translate(Math.round(sx), Math.round(sy));
    drawSky(bio, time, cam);
    ctx.save();
    ctx.translate(-Math.round(cam), 0);
    drawGround(room, time);
    drawPlatforms(room);
    drawHazard(room, time);
    drawProps(room, time);
    room.portals.forEach(function (pt, i) { drawPortal(pt, room, time, i); });
    drawPickups(room);
    room.enemies.forEach(function (e) { drawEnemy(e, time); });
    drawPlayer(player, time);
    drawProjectiles(room, time);
    drawBolts(room, time);
    drawSkillFx(room);
    drawFloaters(room);
    drawParticles(room);
    // 世界边缘压暗
    if (cam <= 1) rect(0, 0, 14, H, "rgba(0,0,0,.16)");
    ctx.restore();
    drawVignette(run, time);
    ctx.restore();
  }

  /* ---------- HUD ---------- */

  function updateHud(force) {
    if (!G.run || !player) return;
    var run = G.run;
    var p = player;
    var max = maxHp(run);
    var hp = Math.max(0, Math.round(run.hp));
    setText(dom.hpText, hp + " / " + max);
    var pct = clamp(hp / max, 0, 1);
    dom.hpBar.style.width = (pct * 100).toFixed(1) + "%";
    dom.hpBar.classList.toggle("is-low", pct <= 0.3);
    setText(dom.flask, "修复液 ×" + run.flasks);
    dom.flask.classList.toggle("is-empty", run.flasks <= 0);
    dom.curse.hidden = run.curse <= 0;
    if (run.curse > 0) setText(dom.curse, "诅咒 " + run.curse);
    var worldIndex = Math.floor((run.stage - 1) / 5);
    var world = WORLDS[worldIndex] || WORLDS[0];
    setText(dom.stageChip, world.short + " " + ((run.stage - 1) % 5 + 1) + "/5 · " + STAGES[run.stage - 1].name);
    setText(dom.timer, fmtTime(run.time));
    setText(dom.gold, "◆ " + run.gold);
    setText(dom.cells, "✦ " + run.cells);
    setText(dom.kills, "击杀 " + run.kills);
    setText(dom.weapon, WEAPONS[run.weapon].name);
    var maxCd = skillCooldown(run);
    var ratio = clamp(p.skillCd / maxCd, 0, 1);
    dom.skillBar.style.width = ((1 - ratio) * 100).toFixed(1) + "%";
    dom.skillBar.classList.toggle("is-ready", p.skillCd <= 0);
    setText(dom.skillText, p.skillCd <= 0 ? "就绪" : p.skillCd.toFixed(1) + "s");
    var parryRatio = clamp(p.parryCd / parryCooldown(), 0, 1);
    dom.parryBar.style.width = ((1 - parryRatio) * 100).toFixed(1) + "%";
    dom.parryBar.classList.toggle("is-ready", p.parryCd <= 0);
    setText(dom.parryText, p.parryT > 0 ? "招架!" : p.parryCd <= 0 ? "就绪" : p.parryCd.toFixed(1) + "s");
    var boss = null;
    if (run.room && run.room.enemies) {
      for (var i = 0; i < run.room.enemies.length; i++) {
        if (run.room.enemies[i].type === "boss" && !run.room.enemies[i].dead) { boss = run.room.enemies[i]; break; }
      }
    }
    if (run.room && run.room.type === "boss" && boss) {
      dom.boss.hidden = false;
      setText(dom.bossName, boss.name || STAGES[run.stage - 1].bossName || "世界首领");
      dom.bossBar.style.width = clamp(boss.hp / boss.maxHp, 0, 1) * 100 + "%";
      dom.bossBar.classList.toggle("is-rage", boss.phase === 2);
    } else {
      dom.boss.hidden = true;
    }
  }

  /* ---------- 输入 ---------- */

  var BUFFER_ACTIONS = { jump: true, attack: true, roll: true, skill: true, flask: true, interact: true, parry: true };

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var target = e.target;
    var typing = !!(target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT"));
    if (G.bindCapture) {
      e.preventDefault();
      if (e.code === "Escape") {
        G.bindCapture = null;
        renderSettings();
        sfx("deny");
        return;
      }
      if (validBindCode(e.code)) {
        var captured = G.bindCapture;
        G.bindCapture = null;
        if (setBind(captured, e.code)) {
          renderSettings();
          sfx("ui");
        }
      } else {
        addToast("该按键为系统保留键，请换一个");
        sfx("deny");
      }
      return;
    }
    if (typing) {
      if (e.code === "Enter" && target.hasAttribute("data-cells-cheat-input")) {
        e.preventDefault();
        handleCheatInput();
      } else if (e.code === "Escape") {
        target.blur();
      }
      return;
    }
    if (!e.repeat && /^Key[A-Z]$/.test(e.code)) {
      G.cheatBuf = (G.cheatBuf + e.code.slice(3)).slice(-16);
      if (G.cheatBuf.slice(-8) === "DEEPSEEK" || G.cheatBuf.slice(-4) === "HNYZ") {
        G.cheatBuf = "";
        toggleCheat();
        e.preventDefault();
        return;
      }
    } else if (!e.repeat) {
      G.cheatBuf = "";
    }
    if (G.overlay === "settings") {
      if (e.code === "Escape") {
        e.preventDefault();
        closeSettings();
      }
      return;
    }
    if (e.code === "KeyH") {
      e.preventDefault();
      if (G.overlay === "help") closeHelp();
      else openHelp();
      return;
    }
    if (G.overlay === "help") {
      if (e.code === "Escape" || e.code === "KeyP") {
        e.preventDefault();
        closeHelp();
      }
      return;
    }
    if (e.code === "Escape" || e.code === "KeyP") {
      if (G.state === "playing") { e.preventDefault(); pauseGame(); return; }
      if (G.state === "paused") { e.preventDefault(); resumeGame(); return; }
      if (G.state === "menu" && G.overlay === "meta") { e.preventDefault(); closeMeta(); return; }
      if (G.state === "shop") { e.preventDefault(); closeShop(); return; }
      return;
    }
    if (G.state === "scroll") {
      if (e.code === "Digit1" || e.code === "Numpad1") { e.preventDefault(); chooseScroll(G.scrollCards[0] && G.scrollCards[0].id); return; }
      if (e.code === "Digit2" || e.code === "Numpad2") { e.preventDefault(); chooseScroll(G.scrollCards[1] && G.scrollCards[1].id); return; }
      if (e.code === "Digit3" || e.code === "Numpad3") { e.preventDefault(); chooseScroll(G.scrollCards[2] && G.scrollCards[2].id); return; }
      return;
    }
    if (G.state !== "playing") return;
    var action = actionForCode(e.code);
    if (!action) return;
    e.preventDefault();
    keys[action] = true;
    if (!e.repeat && BUFFER_ACTIONS[action]) queueAction(action);
  }

  function onKeyUp(e) {
    var action = actionForCode(e.code);
    if (!action) return;
    if (keys[action]) {
      keys[action] = false;
      if (G.state === "playing") e.preventDefault();
    }
  }

  function setupInput() {
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        resetInput();
        if (G.state === "playing" && !G.pending) pauseGame();
      }
    });
    window.addEventListener("blur", function () { resetInput(); });

    document.addEventListener("click", function (ev) {
      var t = ev.target;
      if (!(t instanceof Element)) return;
      var weapon = t.closest("[data-cells-weapon]");
      if (weapon) { selectWeapon(weapon.getAttribute("data-cells-weapon")); return; }
      var action = t.closest("[data-cells-action]");
      if (action) {
        if (action.tagName === "A") ev.preventDefault();
        var act = action.getAttribute("data-cells-action");
        if (act === "start") { sfx("ui"); beginRun(G.selected); }
        else if (act === "research") openMeta();
        else if (act === "close-meta") closeMeta();
        else if (act === "help") openHelp();
        else if (act === "close-help") closeHelp();
        else if (act === "settings") openSettings();
        else if (act === "close-settings") closeSettings();
        else if (act === "reset-binds") resetBindings();
        else if (act === "cheat-submit") handleCheatInput();
        else if (act === "resume") resumeGame();
        else if (act === "restart") { sfx("ui"); restartRun(); }
        else if (act === "quit") { sfx("ui"); finishRun(false, "abandon"); }
        else if (act === "close-shop") closeShop();
        else if (act === "again") { sfx("ui"); if (G.run) beginRun(G.run.weapon); }
        else if (act === "menu") { sfx("ui"); quitToMenu(); }
        return;
      }
      var bind = t.closest("[data-cells-bind]");
      if (bind) {
        G.bindCapture = bind.getAttribute("data-cells-bind");
        renderSettings();
        sfx("ui");
        return;
      }
      var scroll = t.closest("[data-cells-scroll]");
      if (scroll) { chooseScroll(scroll.getAttribute("data-cells-scroll")); return; }
      var buy = t.closest("[data-cells-buy]");
      if (buy) { buyOffer(buy.getAttribute("data-cells-buy")); return; }
      var up = t.closest("[data-cells-upgrade]");
      if (up) { buyUpgrade(up.getAttribute("data-cells-upgrade")); return; }
    });
    document.addEventListener("change", function (ev) {
      var sel = ev.target;
      if (!sel || !sel.matches || !sel.matches("[data-cells-touch-bind]")) return;
      setTouchSlot(sel.getAttribute("data-cells-touch-bind"), sel.value);
      renderSettings();
      sfx("ui");
    });

    var soundBtn = dom.soundBtn;
    if (soundBtn) {
      soundBtn.addEventListener("click", function () {
        audio.muted = !audio.muted;
        audio.save();
        updateSoundButton();
        if (!audio.muted) sfx("ui");
      });
    }
    var fullBtn = dom.fullBtn;
    if (fullBtn) {
      fullBtn.addEventListener("click", function () {
        try {
          if (document.fullscreenElement) {
            if (document.exitFullscreen) document.exitFullscreen();
          } else if (dom.app.requestFullscreen) {
            dom.app.requestFullscreen();
          } else if (dom.app.webkitRequestFullscreen) {
            dom.app.webkitRequestFullscreen();
          }
        } catch (err) { /* 全屏不可用 */ }
      });
      document.addEventListener("fullscreenchange", updateFullscreenButton);
      document.addEventListener("webkitfullscreenchange", updateFullscreenButton);
    }
    if (dom.pauseBtn) {
      dom.pauseBtn.addEventListener("click", function () {
        if (G.state === "playing") pauseGame();
        else if (G.state === "paused") resumeGame();
      });
    }
    $$("[data-cells-slot], [data-cells-touch='confirm']").forEach(function (btn) {
      var release = function () {
        btn.classList.remove("is-down");
        var act = btn.getAttribute("data-cells-touch");
        if (act && Object.prototype.hasOwnProperty.call(touch, act)) touch[act] = false;
      };
      btn.addEventListener("pointerdown", function (ev) {
        var act = btn.getAttribute("data-cells-touch");
        if (!act) return;
        ev.preventDefault();
        if (btn.setPointerCapture) {
          try { btn.setPointerCapture(ev.pointerId); } catch (err) { /* ignore */ }
        }
        btn.classList.add("is-down");
        audio.ensure();
        if (act === "confirm") {
          confirmAction();
          return;
        }
        if (Object.prototype.hasOwnProperty.call(touch, act)) touch[act] = true;
        if (BUFFER_ACTIONS[act] && G.state === "playing") queueAction(act);
      });
      btn.addEventListener("pointerup", release);
      btn.addEventListener("pointercancel", release);
      btn.addEventListener("lostpointercapture", release);
      btn.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
    });
    var stick = $("[data-cells-stick]");
    var knob = $("[data-cells-stick-knob]");
    if (stick) {
      var moveStick = function (ev) {
        var r = stick.getBoundingClientRect();
        var cx = r.left + r.width / 2;
        var cy = r.top + r.height / 2;
        var limit = Math.max(18, Math.min(r.width, r.height) * 0.3);
        var dx = (ev.clientX - cx) / limit;
        var dy = (ev.clientY - cy) / limit;
        var len = Math.sqrt(dx * dx + dy * dy);
        if (len > 1) { dx /= len; dy /= len; len = 1; }
        touch.stickX = dx;
        touch.stickY = dy;
        stick.classList.toggle("is-down", len > 0.28);
        if (knob) {
          knob.style.transform = "translate(" + (dx * 0.72 * limit).toFixed(1) + "px," + (dy * 0.72 * limit).toFixed(1) + "px)";
        }
      };
      var releaseStick = function (ev) {
        if (ev && activeStickPointer !== null && ev.pointerId !== activeStickPointer) return;
        resetStickInput();
      };
      stick.addEventListener("pointerdown", function (ev) {
        ev.preventDefault();
        activeStickPointer = ev.pointerId;
        if (stick.setPointerCapture) {
          try { stick.setPointerCapture(ev.pointerId); } catch (err) { /* ignore */ }
        }
        moveStick(ev);
        audio.ensure();
      });
      stick.addEventListener("pointermove", function (ev) {
        if (activeStickPointer === null || ev.pointerId !== activeStickPointer) return;
        ev.preventDefault();
        moveStick(ev);
      });
      stick.addEventListener("pointerup", releaseStick);
      stick.addEventListener("pointercancel", releaseStick);
      stick.addEventListener("lostpointercapture", releaseStick);
      stick.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
    }
    if (dom.canvas) {
      dom.canvas.addEventListener("pointerdown", function () {
        if (G.state === "playing") focusGame();
        audio.ensure();
      });
    }
  }

  function updateSoundButton() {
    if (!dom.soundBtn) return;
    dom.soundBtn.classList.toggle("is-muted", audio.muted);
    dom.soundBtn.setAttribute("aria-pressed", audio.muted ? "false" : "true");
    dom.soundBtn.setAttribute("aria-label", audio.muted ? "打开音效" : "关闭音效");
    dom.soundBtn.setAttribute("title", audio.muted ? "打开音效" : "关闭音效");
  }
  function updateFullscreenButton() {
    if (!dom.fullBtn) return;
    var on = !!(document.fullscreenElement || document.webkitFullscreenElement);
    dom.fullBtn.setAttribute("aria-label", on ? "退出全屏" : "全屏游玩");
    dom.fullBtn.setAttribute("title", on ? "退出全屏" : "全屏游玩");
    dom.fullBtn.classList.toggle("is-active", on);
  }

  /* ---------- 主循环与初始化 ---------- */

  function frame(ts) {
    window.requestAnimationFrame(frame);
    if (!G.lastTs) G.lastTs = ts;
    var dt = (ts - G.lastTs) / 1000;
    G.lastTs = ts;
    if (dt > 0.1) dt = 0.1;
    if (G.state === "playing" && G.run && player) {
      G.acc += dt;
      var steps = 0;
      while (G.acc >= STEP && steps < 6) {
        G.acc -= STEP;
        steps++;
        if (G.hitstop > 0) {
          G.hitstop = Math.max(0, G.hitstop - STEP);
          continue;
        }
        if (G.pending) {
          updatePending(STEP);
          if (G.state !== "playing") { G.acc = 0; break; }
        } else {
          update(STEP);
        }
      }
      if (G.acc > STEP * 7) G.acc = 0;
    } else {
      G.acc = 0;
    }
    G.shake = Math.max(0, G.shake - dt * 9);
    draw(ts / 1000);
    G.hudTimer += dt;
    if (G.hudTimer >= 0.08) {
      G.hudTimer = 0;
      if (G.run && G.state !== "result") updateHud(false);
    }
  }

  function init() {
    cacheDom();
    if (!dom.canvas || !dom.ctx) return;
    ctx = dom.ctx;
    ctx.imageSmoothingEnabled = false;
    updateSoundButton();
    updateFullscreenButton();
    renderMenu();
    renderMeta();
    applyBindings();
    renderSettings();
    showOverlay("menu");
    setupInput();
    updateSoundButton();
    try {
      var first = $('#cells-menu [data-cells-action="start"]');
      if (first) first.focus({ preventScroll: true });
    } catch (err) { /* ignore */ }
    window.requestAnimationFrame(frame);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
