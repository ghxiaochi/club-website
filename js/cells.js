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
  var BUFFER_TIME = 0.28;
  var PARRY_WINDOW = 0.28;
  var PARRY_CD = 0.9;
  var PARRY_INVULN = 0.28;
  var PARRY_HEAL = 3;
  var PARRY_RADIUS = 58;
  var BINDS_KEY = "hnyz:cells-binds-v1";
  var DEFAULT_BINDS = {
    left: ["KeyA", "ArrowLeft"], right: ["KeyD", "ArrowRight"], down: ["KeyS", "ArrowDown"],
    jump: ["Space"], attack: ["KeyJ"], roll: ["KeyK"], parry: ["KeyL"],
    skill: ["KeyU"], nova: ["KeyR"], offhand: ["KeyF"], flask: ["KeyI"], interact: ["KeyO"], swap: ["KeyC"]
  };
  var BIND_ACTIONS = [
    { id: "left", name: "向左移动", hint: "左手方向" },
    { id: "right", name: "向右移动", hint: "左手方向" },
    { id: "down", name: "下蹲 / 下平台", hint: "左手方向 + 跳跃" },
    { id: "jump", name: "跳跃 / 二段跳", hint: "右手动作" },
    { id: "attack", name: "正手武器", hint: "触屏武器槽（盾牌：轻触招架 / 长按防御）" },
    { id: "offhand", name: "副手武器", hint: "触屏武器槽（盾牌：轻触招架 / 长按防御）" },
    { id: "roll", name: "翻滚 / 空中翻滚", hint: "右手动作" },
    { id: "parry", name: "招架 / 防御（盾牌）", hint: "轻触招架，长按防御" },
    { id: "skill", name: "技能槽 1", hint: "默认脉冲" },
    { id: "nova", name: "技能槽 2", hint: "默认过载星爆" },
    { id: "flask", name: "使用修复液", hint: "左手固定键" },
    { id: "interact", name: "互动", hint: "右手动作" },
    { id: "swap", name: "更换武器 / 技能", hint: "右手功能" }
  ];
  var SKILL_POOL = ["pulse", "nova"];
  var SKILL_SHORT = { pulse: "脉冲", nova: "过载" };
  var SKILL_FULL = { pulse: "脉冲", nova: "过载星爆" };
  var TOUCH_SLOTS = ["s0", "s1", "s2", "s3", "s4", "s5", "s6"];
  var TOUCH_POS = { s0: "左列上", s1: "左列下", s2: "中列上", s3: "中列下", s4: "右列上", s5: "右列中", s6: "右列下" };
  var DEFAULT_TOUCH = { attack: "s0", offhand: "s1", skill: "s2", nova: "s3", interact: "s4", roll: "s5", jump: "s6" };
  var TOUCH_ACTIONS = ["attack", "offhand", "skill", "nova", "interact", "roll", "jump"];
  var ACTION_SHORT = { jump: "跳跃", attack: "正手", offhand: "副手", roll: "翻滚", parry: "招架", skill: "技能1", nova: "技能2", flask: "修复", interact: "互动", swap: "换武" };
  function normalizeSkillSlots(arr) {
    var out = SKILL_POOL.slice();
    if (arr && typeof arr === "object") {
      for (var i = 0; i < 2; i++) if (SKILL_POOL.indexOf(arr[i]) !== -1) out[i] = arr[i];
    }
    return out;
  }
  function skillSlotId(idx) {
    var src = (G.run && G.run.skillSlots) || (G.save && G.save.skillSlots) || SKILL_POOL;
    var id = src[idx];
    return SKILL_POOL.indexOf(id) !== -1 ? id : SKILL_POOL[idx];
  }
  function actionShortLabel(act) {
    if (act === "skill") return SKILL_SHORT[skillSlotId(0)];
    if (act === "nova") return SKILL_SHORT[skillSlotId(1)];
    return ACTION_SHORT[act] || act;
  }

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
  /* unit 是纯函数：整数 (i, salt) 的结果按 key 缓存，表达式与旧实现完全一致 */
  var UNIT_CACHE = new Map();
  function unit(i, salt) {
    if ((i | 0) === i && (salt | 0) === salt && i > -4096 && i < 4096 && salt >= 0 && salt < 1024) {
      var k = (i + 4096) * 1024 + salt;
      var v = UNIT_CACHE.get(k);
      if (v === undefined) {
        v = Math.sin((i + 1) * 12.9898 + salt * 78.233) * 43758.5453;
        v -= Math.floor(v);
        if (UNIT_CACHE.size > 65536) UNIT_CACHE.clear();
        UNIT_CACHE.set(k, v);
      }
      return v;
    }
    var w = Math.sin((i + 1) * 12.9898 + salt * 78.233) * 43758.5453;
    return w - Math.floor(w);
  }
  /* rgba 的十六进制前缀按颜色缓存；alpha 不变时连整串一起复用（输出与旧实现逐字相同） */
  var RGBA_CACHE = Object.create(null);
  function rgba(hex, alpha) {
    var key = hex || "#ffffff";
    var c = RGBA_CACHE[key];
    if (c === undefined) {
      var h = String(key).replace("#", "");
      if (h.length === 3) h = h.replace(/(.)/g, "$1$1");
      var n = parseInt(h, 16);
      c = { pre: isNaN(n) ? "" : "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + ",", a: NaN, full: "" };
      RGBA_CACHE[key] = c;
    }
    if (!c.pre) return "rgba(255,255,255," + alpha + ")";
    if (c.a !== alpha) { c.a = alpha; c.full = c.pre + alpha + ")"; }
    return c.full;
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
    { id: "abyss", name: "深潜残域", short: "深潜", en: "DROWNED DEPTHS", sub: "旧日回廊最深处遗留的梦魇" },
    { id: "garden", name: "千相庭院", short: "庭院", en: "MYRIAD COURT", sub: "人工群系与活体奇观交织的庭园" },
    { id: "origin", name: "原初天穹", short: "原初", en: "PRIMORDIAL FIRMAMENT", sub: "回廊尽头的星海与第一颗细胞" }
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
    { name: "深潜王座", en: "THE DROWNED CROWN", biome: "core", target: 0, boss: true, bossName: "深渊织母", bossSub: "THE DROWNED CROWN", bossVariant: "mother" },
    { name: "菌丝回廊", en: "MYCELIUM GALLERY", biome: "myco", target: 62, hazard: "bloom", hazardTune: { warn: 1.08, active: 1.0, rest: 0.85 }, pool: ["sporeling", "puffcap", "tendril", "mycoshell", "capmatron", "sporeling", "puffcap"] },
    { name: "蜜蜡圣所", en: "AMBER SANCTUM", biome: "amber", target: 64, hazard: "crush", hazardTune: { warn: 1.25, active: 0.8, rest: 0.75 }, pool: ["waxguard", "dripper", "stinger", "honeykeeper", "waxguard", "stinger"] },
    { name: "霜钟回廊", en: "FROSTBELL CLOISTER", biome: "frostbell", target: 66, hazard: "frost", hazardTune: { warn: 0.9, active: 1.1, rest: 0.6 }, pool: ["snowflea", "icicle", "bellwraith", "rimeshield", "icicle", "bellwraith"] },
    { name: "风蚀高塔", en: "GALE-SCOURED SPIRE", biome: "gale", target: 68, hazard: "wind", hazardTune: { warn: 0.85, active: 1.5, rest: 0.7 }, pool: ["galedancer", "duster", "kitehawk", "stormmonk", "duster", "kitehawk"] },
    { name: "熔星工坊", en: "STARFORGE WORKS", biome: "starforge", target: 0, boss: true, hazard: "beam", hazardTune: { warn: 0.7, active: 0.9, rest: 0.55 }, pool: ["slagbeast", "furnace", "sparkimp", "magmacannon", "furnace", "sparkimp"], bossName: "铸星匠", bossSub: "THE STARFORGER", bossVariant: "artificer" },
    { name: "幽兰水庭", en: "LOTUS BASIN", biome: "lotus", target: 72, hazard: "tide", hazardTune: { warn: 1.2, active: 1.3, rest: 1.05 }, pool: ["lotusleaper", "mireeel", "petalbomber", "pondshield", "mireeel", "lotusleaper"] },
    { name: "骸骨花厅", en: "OSSUARY HALL", biome: "bone", target: 74, hazard: "gravity", hazardTune: { warn: 1.15, active: 1.2, rest: 0.9 }, pool: ["boneknight", "ribarcher", "marrowhound", "skullmancer", "ribarcher", "marrowhound"] },
    { name: "虚空书库", en: "VOID ARCHIVE", biome: "void", target: 76, hazard: "void", hazardTune: { warn: 1.05, active: 1.45, rest: 1.1 }, pool: ["voidlurker", "gazerspawn", "riftstalker", "singularity", "gazerspawn", "riftstalker"] },
    { name: "腐沼祭坛", en: "BLIGHT ALTAR", biome: "blight", target: 78, hazard: "blight", hazardTune: { warn: 1.0, active: 1.0, rest: 0.65 }, pool: ["blighttick", "biletoad", "rotwarden", "mireweaver", "plaguebearer", "blighttick"] },
    { name: "原初圣所", en: "THE PRIMORDIAL COURT", biome: "genesis", target: 0, boss: true, final: true, hazard: "storm", hazardTune: { warn: 0.75, active: 0.85, rest: 0.6 }, pool: ["primordialsprout", "starwhale", "geneleaper", "suncaller", "titanmaw", "originherald"], bossName: "原初之核", bossSub: "THE PRIMORDIAL CORE", bossVariant: "origin" }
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
    astral: { kind: "astral", sky: "#040511", sky2: "#0b0e28", far: "#131a46", mid: "#1c2862", near: "#27357c", tile: "#1b234b", tileTop: "#ffe0a0", tileDark: "#0c1028", edge: "#7586da", accent: "#ffe6a8", glow: "#9aa8ff", fog: "rgba(48,58,120,.28)" },
    myco: { kind: "myco", sky: "#0b0715", sky2: "#1c0f35", far: "#2b1d4d", mid: "#3b2a68", near: "#4b3a82", tile: "#2d234d", tileTop: "#d7a8ff", tileDark: "#160f28", edge: "#9379c9", accent: "#ffe7ff", glow: "#ff79d8", fog: "rgba(106,60,156,.30)" },
    amber: { kind: "amber", sky: "#150a07", sky2: "#2f1707", far: "#51260d", mid: "#713913", near: "#8d4b18", tile: "#4d2b12", tileTop: "#ffc05a", tileDark: "#24130a", edge: "#bc7a27", accent: "#ffe9a8", glow: "#ff9d2e", fog: "rgba(150,84,22,.28)" },
    frostbell: { kind: "frostbell", sky: "#05131c", sky2: "#0e2c3d", far: "#183f57", mid: "#245972", near: "#32718c", tile: "#1b4659", tileTop: "#c9f5ff", tileDark: "#0b2636", edge: "#86d5eb", accent: "#ffffff", glow: "#7fdcff", fog: "rgba(76,151,180,.30)" },
    gale: { kind: "gale", sky: "#07120f", sky2: "#102a23", far: "#1c4238", mid: "#295d4c", near: "#35735b", tile: "#204439", tileTop: "#a9e7c2", tileDark: "#0f261f", edge: "#69b995", accent: "#e8fff4", glow: "#b2ffd6", fog: "rgba(61,126,99,.28)" },
    starforge: { kind: "starforge", sky: "#12060b", sky2: "#2b0b17", far: "#4a1226", mid: "#6a1a33", near: "#862440", tile: "#431525", tileTop: "#ff9c74", tileDark: "#1f0a12", edge: "#b8544e", accent: "#ffd0a3", glow: "#ff4e72", fog: "rgba(136,42,63,.30)" },
    lotus: { kind: "lotus", sky: "#06111a", sky2: "#0e2835", far: "#18434f", mid: "#235b63", near: "#2f7377", tile: "#1b4449", tileTop: "#9de6d6", tileDark: "#0b2228", edge: "#5eb2aa", accent: "#ffd8f4", glow: "#ff8fd6", fog: "rgba(57,127,130,.28)" },
    bone: { kind: "bone", sky: "#0d0c0a", sky2: "#211e17", far: "#363026", mid: "#4c4436", near: "#625747", tile: "#3f392e", tileTop: "#d9d0b4", tileDark: "#1c1914", edge: "#9c9178", accent: "#f6efd9", glow: "#ffdca0", fog: "rgba(93,85,67,.28)" },
    void: { kind: "void", sky: "#04030a", sky2: "#0f0b20", far: "#1d1640", mid: "#2c2160", near: "#3a2b80", tile: "#231b4a", tileTop: "#9e8cff", tileDark: "#0e0a1f", edge: "#6b5fc2", accent: "#f0dcff", glow: "#8d6bff", fog: "rgba(65,47,136,.32)" },
    blight: { kind: "blight", sky: "#090b05", sky2: "#1a2309", far: "#2d3910", mid: "#404e16", near: "#54631d", tile: "#354014", tileTop: "#b8d957", tileDark: "#171d09", edge: "#7c9a37", accent: "#eaffb0", glow: "#a8ff3d", fog: "rgba(90,112,31,.30)" },
    genesis: { kind: "genesis", sky: "#070714", sky2: "#131438", far: "#23245f", mid: "#343584", near: "#4646a8", tile: "#2a2a60", tileTop: "#d3d6ff", tileDark: "#10102a", edge: "#8a8de0", accent: "#fff3c4", glow: "#ffe27a", fog: "rgba(74,75,167,.32)" }
  };

  /* ---------- 美术素材：取自共享区《死亡细胞》复刻包 1G 压缩包内的 artpack ----------
     - gradients/*.png：每张地图的天空色带（按原始色相压暗后转为竖向渐变）
     - textures/fog.png、scroller/cliff/godray_*.png、glow1.png：雾、体积光与月轮辉光
     - scroller/ancientTemple/smokeA/B.png：暖色地图的贴地烟霭
     - textures/trame.png：界面细点阵
     角色 / 敌人 / 武器仍使用本作原创代码像素造型，不从图集直接取图。 */
  var CELL_ART = {};
  var CELL_ART_SRC = {};
  var CELL_TINT = {};
  var CELL_ART_STARTED = false;
  function loadCellArt() {
    if (CELL_ART_STARTED) return;
    CELL_ART_STARTED = true;
    // 只登记路径；当前地图/背景真正用到某张图时才发起请求（23 张渐变与本地图专属雾/光不再首屏全下）
    Object.keys(BIOMES).forEach(function (k) {
      CELL_ART_SRC["grad:" + k] = "images/cells/grad/" + k + ".png";
    });
    CELL_ART_SRC["fog"] = "images/cells/fog.png";
    CELL_ART_SRC["glow"] = "images/cells/glow.png";
    CELL_ART_SRC["godray-0"] = "images/cells/godray-0.png";
    CELL_ART_SRC["godray-1"] = "images/cells/godray-1.png";
    CELL_ART_SRC["godray-2"] = "images/cells/godray-2.png";
    CELL_ART_SRC["smoke-red"] = "images/cells/smoke-red.png";
    CELL_ART_SRC["smoke-amber"] = "images/cells/smoke-amber.png";
  }
  function cellArt(key) {
    var img = CELL_ART[key];
    if (!img) {
      var src = CELL_ART_SRC[key];
      if (!src) return null;
      try {
        img = new Image();
        img.src = src;
        CELL_ART[key] = img;
      } catch (err) { return null; }
      return null;
    }
    return img && img.complete && img.naturalWidth ? img : null;
  }
  function cellTinted(key, color) {
    var img = cellArt(key);
    if (!img) return null;
    var cacheKey = key + "|" + color;
    if (CELL_TINT[cacheKey]) return CELL_TINT[cacheKey];
    try {
      var c = document.createElement("canvas");
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      var g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      g.globalCompositeOperation = "source-in";
      g.fillStyle = color;
      g.fillRect(0, 0, c.width, c.height);
      CELL_TINT[cacheKey] = c;
      return c;
    } catch (err) {
      return null;
    }
  }

  var WEAPONS = {
    balanced: {name:"平衡之刃", en:"BALANCED BLADE", role:"六连击 / 叠伤", color:"#9fe8ff", desc:"六段快剑连击，连续命中每段伤害 +9%（上限 +90%），叠满 10 击后必定暴击；受到伤害清空累计。", kind:"light", trait:"chain", perHit:0.09, max:0.9, critAt:10,
      combo: [
        {anim:"atkBackStabberA",fx:"fxAtkBackstabberA",hitF:5,spd:1.5,cd:0,ch:0.1,lock:0.05,aw:2.7,ah:0,ox:0,oy:0,dmg:25,heavy:false,knock:120,lift:0,critMul:1.56},
        {anim:"atkBackStabberB",fx:"fxAtkBackstabberB",hitF:5,spd:1.5,cd:0,ch:0.1,lock:0.15,aw:2.7,ah:0,ox:0,oy:0,dmg:34,heavy:false,knock:148,lift:0,critMul:1.56},
        {anim:"atkBackStabberA",fx:"fxAtkBackstabberA",hitF:5,spd:2,cd:0,ch:0.07,lock:0.05,aw:2.7,ah:0,ox:0,oy:0,dmg:34,heavy:false,knock:148,lift:0,critMul:1.56},
        {anim:"atkBackStabberB",fx:"fxAtkBackstabberB",hitF:5,spd:2,cd:0,ch:0.07,lock:0.15,aw:2.7,ah:0,ox:0,oy:0,dmg:34,heavy:false,knock:148,lift:0,critMul:1.56},
        {anim:"atkKnifeB",fx:"fxKnifeB",hitF:7,spd:2,cd:0,ch:0.07,lock:0.05,aw:2.7,ah:0,ox:0,oy:0,dmg:34,heavy:false,knock:148,lift:0,critMul:1.56},
        {anim:"atkSaberA",fx:"fxSaberA",hitF:9,spd:1,cd:0,ch:0.3,lock:0.3,aw:2.85,ah:0,ox:0,oy:-0.65,dmg:54,heavy:true,knock:210,lift:-120,critMul:1.56},
      ]
    },
    assassin: {name:"刺客匕首", en:"ASSASSIN'S DAGGER", role:"背刺暴击", color:"#ff9db3", desc:"两段短刺，从敌人背后命中必定暴击。", kind:"light", trait:"back",
      combo: [
        {anim:"atkKnifeA",fx:"fxKnifeA",hitF:7,spd:1,cd:0,ch:0.2,lock:0,aw:2.5,ah:3.5,ox:0,oy:0,dmg:32,heavy:false,knock:142,lift:0,critMul:3.0},
        {anim:"atkKnifeB",fx:"fxKnifeB",hitF:7,spd:1,cd:0,ch:0.2,lock:0.1,aw:2.7,ah:0,ox:0,oy:-0.5,dmg:35,heavy:false,knock:152,lift:-97,critMul:3.0},
      ]
    },
    torch: {name:"火把", en:"TORCH", role:"四连 / 灼烧", color:"#ffb05c", desc:"四段火把连击，命中使敌人燃烧。", kind:"light",
      combo: [
        {anim:"atkTorchA",fx:"fxTorchAtkA",hitF:7,spd:2,cd:0,ch:0.21,lock:0.1,aw:3,ah:0,ox:0,oy:0,dmg:40,heavy:false,knock:168,lift:0,effect:{"type":"burn","dps":3.2,"dur":2.7}},
        {anim:"atkTorchB",fx:"fxTorchAtkB",hitF:19,spd:2,cd:0,ch:0.32,lock:0.1,aw:3.6,ah:3.7,ox:0,oy:-0.5,dmg:45,heavy:false,knock:184,lift:0,effect:{"type":"burn","dps":3.2,"dur":2.7}},
        {anim:"atkTorchA",fx:"fxTorchAtkA",hitF:7,spd:1.66,cd:0,ch:0.25,lock:0.1,aw:3,ah:0,ox:0,oy:0,dmg:50,heavy:false,knock:200,lift:0,effect:{"type":"burn","dps":3.2,"dur":2.7}},
        {anim:"atkTorchB",fx:"fxTorchAtkB",hitF:19,spd:1.66,cd:0,ch:0.39,lock:0.3,aw:3.6,ah:3.7,ox:0,oy:-0.5,dmg:55,heavy:true,knock:210,lift:-120,effect:{"type":"burn","dps":3.2,"dur":2.7}},
      ]
    },
    katana: {name:"服部武士刀", en:"HATTORI'S KATANA", role:"三连 / 居合突进", color:"#e8f4ff", desc:"三段快斩，第四段蓄力后居合突进穿过敌人并暴击。", kind:"light",
      combo: [
        {anim:"AtkKatanaB2",fx:"fxBeheadedKatanaB2",hitF:6,spd:1,cd:0.1,ch:0.2,lock:0,aw:4,ah:2,ox:0.5,oy:0,dmg:45,heavy:false,knock:184,lift:0},
        {anim:"AtkKatanaB3",fx:"fxBeheadedKatanaB3",hitF:5,spd:1,cd:0.3,ch:0.2,lock:0,aw:4,ah:2,ox:0.5,oy:0,dmg:55,heavy:false,knock:210,lift:0},
        {anim:"AtkKatanaB4",fx:"fxBeheadedKatanaB",hitF:3,spd:1,cd:0.4,ch:0.2,lock:0.3,aw:4,ah:2,ox:0.5,oy:0,dmg:65,heavy:true,knock:210,lift:-120},
        {anim:"AtkKatanaA",fx:"fxBeheadedKatanaB",hitF:6,spd:1,cd:0.4,ch:0.2,lock:0.3,aw:4,ah:2,ox:0.5,oy:0,pre:{"anim":"LoadAtkKatanaA","dur":0.3},dash:78,alwaysCrit:true,dmg:179,heavy:true,knock:210,lift:-120,critMul:1},
      ]
    },
    spear: {name:"战争长矛", en:"WAR SPEAR", role:"长距突刺", color:"#ffd166", desc:"三段长矛突刺，距离远；一击同时命中多个敌人时暴击。", kind:"light", trait:"multi",
      combo: [
        {anim:"atkSpear2A",fx:"fxSpearA",hitF:13,spd:1.33,cd:0,ch:0.38,lock:0,aw:6,ah:0.5,ox:0.2,oy:0,dmg:70,heavy:false,knock:210,lift:0,critMul:1.7},
        {anim:"atkSpear2B",fx:"fxSpearB",hitF:2,spd:1,cd:0,ch:0.1,lock:0,aw:6,ah:1,ox:0,oy:0.3,dmg:75,heavy:false,knock:210,lift:0,critMul:1.71},
        {anim:"atkSpear2C",fx:"fxSpearC",hitF:2,spd:1,cd:0,ch:0.2,lock:0.2,aw:6,ah:1,ox:0,oy:0,dmg:80,heavy:false,knock:210,lift:-120,critMul:1.7},
      ]
    },
    rapier: {name:"细剑", en:"RAPIER", role:"四连刺 / 翻滚暴击", color:"#ffe28a", desc:"四段极速突刺，翻滚或招架成功后 0.8 秒内必定暴击。", kind:"light", trait:"rollParry",
      combo: [
        {anim:"atkRapierA",fx:"fxRapierA",hitF:6,spd:1,cd:0,ch:0.2,lock:0.1,aw:3,ah:0.8,ox:0.5,oy:-0.1,dmg:37,heavy:false,knock:158,lift:0,critMul:3.0},
        {anim:"atkRapierB",fx:"fxRapierB",hitF:2,spd:1,cd:0,ch:0.1,lock:0,aw:3,ah:0.8,ox:1,oy:-0.2,dmg:32,heavy:false,knock:142,lift:0,critMul:2.0},
        {anim:"atkRapierB",fx:"fxRapierC",hitF:2,spd:1,cd:0,ch:0.1,lock:0,aw:3,ah:0.8,ox:1,oy:-0.1,dmg:32,heavy:false,knock:142,lift:0,critMul:2.0},
        {anim:"atkRapierB",fx:"fxRapierA",hitF:2,spd:1,cd:0,ch:0.1,lock:0.25,aw:3,ah:0.8,ox:1,oy:-0.1,dmg:32,heavy:false,knock:142,lift:-90,critMul:2.0},
      ]
    },
    skewer: {name:"肉串", en:"MEAT SKEWER", role:"穿刺位移", color:"#ff8a8a", desc:"第一段穿刺并闪到敌人身后，随后两段暴击。", kind:"light", trait:"skewer",
      combo: [
        {anim:"atkDashSwordA",fx:"fxDashSwordA",hitF:9,spd:1,cd:0,ch:0.2,lock:0.1,aw:7.5,ah:0.5,ox:0.5,oy:0,dmg:40,heavy:false,knock:168,lift:0},
        {anim:"atkDashSwordB",fx:"fxDashSwordB",hitF:6,spd:0.75,cd:0,ch:0.2,lock:0.06,aw:3.5,ah:2.4,ox:0.5,oy:-0.85,dmg:45,heavy:false,knock:184,lift:0,critMul:1.8},
        {anim:"atkDashSwordC",fx:"fxDashSwordC",hitF:6,spd:1,cd:0,ch:0.1,lock:0.06,aw:3.5,ah:2,ox:0.5,oy:0,dmg:45,heavy:false,knock:184,lift:-119,critMul:1.8},
      ]
    },
    whip: {name:"瓦尔蒙特之鞭", en:"VALMONT'S WHIP", role:"中距 / 拉近", color:"#ffac6b", desc:"长鞭横扫并把敌人拉到身前，无视护盾；鞭梢命中暴击。", kind:"light", trait:"tip", pull:52, breaksGuard:true,
      combo: [
        {anim:"atkWhip",fx:"fxWhip",hitF:10,spd:1,cd:0.25,ch:0.3,lock:0.1,aw:6,ah:3,ox:0,oy:-0.7,dmg:60,heavy:false,knock:210,lift:-120,critMul:2.8},
      ]
    },
    vorpan: {name:"平底锅", en:"VORPAN", role:"四连 / 眩晕", color:"#cfd8dc", desc:"四段平底锅连击，敌人面向你时暴击，第三段眩晕。", kind:"light", trait:"front", stun:0.7,
      combo: [
        {anim:"atkPanA",fx:"fxPanHitA",hitF:8,spd:1,cd:0,ch:0.25,lock:0.1,aw:2.5,ah:0,ox:0,oy:0,dmg:35,heavy:false,knock:152,lift:0,critMul:1.6},
        {anim:"atkPanB",fx:"fxPanHitB",hitF:5,spd:1,cd:0,ch:0.2,lock:0.1,aw:2.5,ah:0,ox:0,oy:0,dmg:45,heavy:false,knock:184,lift:0,critMul:1.6},
        {anim:"atkPanC",fx:"fxPanHitC",hitF:6,spd:1,cd:0,ch:0.3,lock:0.05,aw:2.7,ah:3,ox:0,oy:-0.25,dmg:65,heavy:false,knock:210,lift:0,stun:0.7,critMul:1.8},
        {anim:"atkPanD",fx:"fxPanHitC",hitF:9,spd:1,cd:0,ch:0.3,lock:0.1,aw:2.7,ah:3,ox:0,oy:-0.25,dmg:80,heavy:false,knock:210,lift:-120,critMul:2.0},
      ]
    },
    fans: {name:"闪击双扇", en:"FLASHING FANS", role:"招架后暴击", color:"#ffc6e8", desc:"三段双扇回旋，成功招架后 8 秒内必定暴击。", kind:"light", trait:"parryBuff",
      combo: [
        {anim:"atkFanA",fx:"fxAtkFanA",hitF:5,spd:1.25,cd:0,ch:0.18,lock:0.15,aw:4,ah:0,ox:0,oy:0,dmg:50,heavy:false,knock:200,lift:0,critMul:1.7},
        {anim:"atkFanB",fx:"fxAtkFanB",hitF:12,spd:1.5,cd:0,ch:0.4,lock:0.2,aw:4,ah:0,ox:0,oy:0,dmg:90,heavy:false,knock:210,lift:0,critMul:1.7},
        {anim:"atkFanC",fx:"fxAtkFanC",hitF:7,spd:2,cd:0,ch:0.25,lock:0.2,aw:4,ah:0,ox:0,oy:0,dmg:60,heavy:false,knock:210,lift:-120,critMul:1.7},
      ]
    },
    broadsword: {name:"阔剑", en:"BROADSWORD", role:"三段重斩", color:"#a8c7ff", desc:"三段沉重斩击，后两段必定暴击。", kind:"heavy", breaksGuard:true,
      combo: [
        {anim:"atkBroadSwordA",fx:"fxAtkBroadSwordA",hitF:8,spd:1,cd:0,ch:0.4,lock:0.2,aw:4.1,ah:2,ox:0,oy:0,dmg:104,heavy:true,knock:210,lift:-120},
        {anim:"atkBroadSwordB",fx:"fxAtkBroadSwordB",hitF:12,spd:1,cd:0,ch:0.5,lock:0.25,aw:4.5,ah:0,ox:-1,oy:-1,dmg:168,heavy:true,knock:210,lift:-120,alwaysCrit:true},
        {anim:"atkBroadSwordC",fx:"fxAtkBroadSwordC",hitF:16,spd:1,cd:0,ch:0.5,lock:0.4,aw:6.5,ah:0,ox:-2,oy:-0.2,dmg:360,heavy:true,knock:210,lift:-120,alwaysCrit:true},
      ]
    },
    shovel: {name:"铁锹", en:"SHOVEL", role:"击退 / 大范围", color:"#b8c4cc", desc:"三段铁锹重击，击退敌人，第三段范围极大。", kind:"heavy", breaksGuard:true,
      combo: [
        {anim:"atkShovelA",fx:"fxShovelA",hitF:13,spd:1,cd:0,ch:0.4,lock:0.15,aw:4,ah:2,ox:0,oy:0,dmg:75,heavy:true,knock:210,lift:-120},
        {anim:"atkShovelB",fx:"fxShovelB",hitF:6,spd:1,cd:0,ch:0.2,lock:0.15,aw:5,ah:0,ox:-1,oy:-1,dmg:52,heavy:true,knock:206,lift:-120},
        {anim:"atkShovelC",fx:"fxShovelC",hitF:9,spd:1,cd:0,ch:0.4,lock:0.3,aw:6,ah:0,ox:-2,oy:-1,dmg:125,heavy:true,knock:210,lift:-120},
      ]
    },
    nutcracker: {name:"胡桃夹子", en:"NUTCRACKER", role:"眩晕 / 追伤", color:"#ffb454", desc:"三段重锤，对眩晕、冰冻或定身的目标暴击。", kind:"heavy", trait:"stunned", breaksGuard:true, stun:0.5,
      combo: [
        {anim:"AtkHammerA",fx:"fxHammerA",hitF:12,spd:1,cd:0,ch:0.5,lock:0.2,aw:5,ah:0,ox:0,oy:-0.15,dmg:70,heavy:true,knock:210,lift:-120,critMul:1.8},
        {anim:"AtkHammerB",fx:"fxAtkBroadSwordA",hitF:15,spd:1,cd:0,ch:0.4,lock:0.2,aw:4,ah:0,ox:0.5,oy:-0.5,dmg:85,heavy:true,knock:210,lift:-120,critMul:2.2},
        {anim:"AtkHammerC",fx:"fxHammerC",hitF:15,spd:1,cd:0,ch:0.5,lock:0.1,aw:5,ah:0,ox:0,oy:-1,dmg:140,heavy:true,knock:210,lift:-120,critMul:3.0},
      ]
    },
    lance: {name:"对称长矛", en:"SYMMETRICAL LANCE", role:"超长横扫", color:"#9fd7ff", desc:"三段长戟，第二段前后双向超长横扫；一击多敌或 1.5 秒内连杀 2 敌后暴击。", kind:"heavy", trait:"multiKill",
      combo: [
        {anim:"halberdAtkA",fx:"halberdFxAtkA",hitF:18,spd:1,cd:0,ch:0.6,lock:0.2,aw:6.5,ah:1.5,ox:0.5,oy:0,dmg:80,heavy:true,knock:210,lift:-120,critMul:1.5},
        {both:true,anim:"halberdAtkB",fx:"halberdFxAtkB",hitF:5,spd:1,cd:0,ch:0.17,lock:0.2,aw:13,ah:2,ox:-6.5,oy:0,dmg:105,heavy:true,knock:210,lift:-120,critMul:1.5},
        {anim:"halberdAtkC",fx:"halberdFxAtkC",hitF:9,spd:1,cd:0,ch:0.3,lock:0.35,aw:8,ah:1.5,ox:0.5,oy:0,dmg:165,heavy:true,knock:210,lift:-120,critMul:1.5},
      ]
    },
    flawless: {name:"无瑕", en:"FLAWLESS", role:"无伤暴击", color:"#fff3c4", desc:"四段长戟，15 秒内未受伤时必定暴击。", kind:"heavy", trait:"noHurt",
      combo: [
        {anim:"perfectHalberdAtkA",fx:"fxPerfectHalberdAtkA",hitF:13,spd:1,cd:0,ch:0.45,lock:0.2,aw:4.2,ah:0,ox:-0.5,oy:-1,dmg:50,heavy:true,knock:200,lift:-120,critMul:1.7},
        {anim:"perfectHalberdAtkB",fx:"fxPerfectHalberdAtkB",hitF:6,spd:1,cd:0,ch:0.15,lock:0.2,aw:5.5,ah:1.5,ox:0,oy:0,dmg:55,heavy:true,knock:210,lift:-120,critMul:1.71},
        {anim:"perfectHalberdAtkC",fx:"fxPerfectHalberdAtkC",hitF:18,spd:1,cd:0,ch:0.55,lock:0.2,aw:4.6,ah:0,ox:-1,oy:-0.25,dmg:60,heavy:true,knock:210,lift:-120,critMul:2.2},
        {anim:"perfectHalberdAtkD",fx:"fxPerfectHalberdAtkD",hitF:5,spd:1,cd:0,ch:0.15,lock:0.4,aw:6.5,ah:1.5,ox:0,oy:0,dmg:100,heavy:true,knock:210,lift:-120,critMul:3.3},
      ]
    },
    ovenaxe: {name:"炉火之斧", en:"OVEN AXE", role:"四段 / 旋转斩", color:"#ff8a6b", desc:"四段巨斧，第四段回旋斩；连续打出第三、四段时暴击。", kind:"heavy", trait:"repeatLast", breaksGuard:true,
      combo: [
        {anim:"AtkOvenAxeA",hitF:18,spd:0.9,cd:0,ch:0.6,lock:0.2,aw:5,ah:2,ox:0,oy:0,dmg:200,heavy:true,knock:210,lift:-120},
        {anim:"AtkOvenAxeB",hitF:27,spd:0.9,cd:0,ch:0.75,lock:0.25,aw:5.5,ah:3,ox:-0.5,oy:0,dmg:230,heavy:true,knock:210,lift:-120},
        {anim:"AtkOvenAxeC",hitF:29,spd:1,cd:0,ch:0.8,lock:0.46,aw:6,ah:2,ox:-1,oy:0,dmg:250,heavy:true,knock:210,lift:-120},
        {anim:"AtkOvenAxeSPIN",hitF:36,spd:1,cd:0,ch:0.8,lock:0.46,aw:6,ah:2,ox:-1,oy:0,dmg:250,heavy:true,knock:210,lift:-120,critMul:2.0},
      ]
    },
    wrecking: {name:"破坏球", en:"WRECKING BALL", role:"拉近 / 抛球", color:"#c79bff", desc:"四段链球：第二段前后双向横扫并各自判定，第三段抛出铁球，第四段收回并拉近敌人。", kind:"heavy", pull:40, breaksGuard:true,
      combo: [
        {anim:"AtkWreckingballA",hitF:21,spd:1.3,cd:0,ch:0.7,lock:0.4,aw:4,ah:2,ox:0,oy:0,dmg:200,heavy:true,knock:210,lift:-120},
        {anim:"AtkWreckingballB",hitF:29,spd:1.5,cd:0,ch:0.62,lock:0.25,aw:4.5,ah:3,ox:0,oy:0,dmg:180,heavy:true,knock:210,lift:-120,both:true},
        {anim:"AtkWreckingballC",hitF:21,spd:1,cd:0,ch:0.7,lock:0.1,aw:6,ah:2,ox:-1,oy:0,dmg:120,heavy:true,knock:210,lift:-120,shot:{"spr":"axeBall0","speed":260,"life":0.55,"pull":46,"knock":60,"big":true}},
        {anim:"AtkWreckingballD",hitF:36,spd:1.2,cd:0,ch:0.6,lock:0.2,aw:6,ah:2,ox:-1,oy:0,dmg:500,heavy:true,knock:210,lift:-120},
      ]
    },
    shark: {name:"深渊之口", en:"MAW OF THE DEEP", role:"撕咬 / 定身", color:"#7ef0ff", desc:"两段撕咬，第三段投出鲨鱼：咬住目标使其定身并流血，对定身目标暴击。", kind:"heavy", trait:"rooted",
      combo: [
        {anim:"AtkSharkA",fx:"fxSharkA",hitF:14,spd:1.3,cd:0,ch:0.48,lock:0.35,aw:5,ah:0,ox:0,oy:-0.15,dmg:135,heavy:true,knock:210,lift:-120,critMul:2.0},
        {anim:"AtkSharkB",fx:"fxSharkB",hitF:15,spd:1.3,cd:0,ch:0.54,lock:0.3,aw:4,ah:0,ox:0.5,oy:-0.5,dmg:150,heavy:true,knock:210,lift:-120,critMul:2.0},
        {anim:"AtkSharkC",hitF:16,spd:1,cd:0,ch:0.54,lock:0.35,aw:0,ah:0,ox:0,oy:0,dmg:120,heavy:true,knock:210,lift:-120,shot:{"spr":"thrown","speed":300,"life":0.9,"root":1.6,"bleed":true,"knock":40,"big":true}},
      ]
    },
    reaper: {name:"死神镰刀", en:"DEATH'S SCYTHE", role:"大范围 / 幽灵", color:"#b6ffd0", desc:"四段巨镰横扫；被击杀的敌人化为幽灵，撞上敌人时自爆。", kind:"heavy", trait:"ghost",
      combo: [
        {anim:"AtkReaperToolA",fx:"FXAtkReaperToolA",hitF:9,spd:1,cd:0,ch:0.3,lock:0.3,aw:7,ah:2.7,ox:-1,oy:0,dmg:75,heavy:true,knock:210,lift:-120},
        {anim:"AtkReaperToolB",fx:"FXAtkReaperToolB",hitF:3,spd:1,cd:0,ch:0.1,lock:0.18,aw:8,ah:5,ox:-2,oy:-1,dmg:90,heavy:true,knock:210,lift:-120},
        {anim:"AtkReaperToolC",fx:"FXAtkReaperToolC",hitF:13,spd:1,cd:0,ch:0.43,lock:0.4,aw:7.5,ah:2.6,ox:-1,oy:0,dmg:110,heavy:true,knock:210,lift:-120},
        {anim:"AtkReaperToolD",hitF:5,spd:1,cd:0,ch:0.16,lock:0.37,aw:8.5,ah:6.5,ox:-3.7,oy:-1,dmg:240,heavy:true,knock:210,lift:-120},
      ]
    },
    toothpick: {name:"牙签", en:"TOOTHPICK", role:"蓄力重击", color:"#e6c79c", desc:"三段蓄力重击，前摇极长、伤害极高。", kind:"heavy", breaksGuard:true,
      combo: [
        {anim:"BigourdinAtkA",fx:"fxAtkBigourdinA",hitF:2,spd:1,cd:0,ch:0.06667,lock:0.3,aw:5,ah:0,ox:0,oy:0,pre:{"anim":"BigourdinAtkAPreload","dur":0.4},dmg:150,heavy:true,knock:210,lift:-120,critMul:4.0},
        {anim:"BigourdinAtkB",fx:"fxAtkBigourdinB",hitF:3,spd:1,cd:0,ch:0.1,lock:0.3,aw:5,ah:0,ox:0,oy:0,pre:{"anim":"BigourdinAtkBPreload","dur":0.5670000000000001},dmg:200,heavy:true,knock:210,lift:-120,critMul:4.0},
        {anim:"BigourdinAtkC",fx:"fxAtkBigourdinC",hitF:3,spd:1,cd:0,ch:0.1,lock:0.3,aw:5.5,ah:0,ox:0,oy:0,pre:{"anim":"BigourdinAtkCPreload","dur":0.65},dmg:250,heavy:true,knock:210,lift:-120,critMul:4.0},
      ]
    },
    quickbow: {name:"迅捷之弓", en:"QUICK BOW", role:"速射", color:"#b6ffd0", desc:"快速单发短弓；目标身上嵌着 3 支以上箭矢时暴击。", kind:"ranged", shot:{"spr":"smallArrow","speed":430,"life":1.1,"knock":26,"critStuck":3},
      combo: [
        {anim:"fastBowShoot",hitF:0,spd:1,cd:0.1,ch:0.1,lock:0.1,aw:0,ah:0,ox:0,oy:0,pre:{"anim":"fastBow","dur":0.1},dmg:15,heavy:false,knock:88,lift:-53,critMul:2.73},
      ]
    },
    marksman: {name:"神射手之弓", en:"MARKSMAN'S BOW", role:"远距暴击", color:"#ffe6a8", desc:"神射手之弓，箭矢穿透敌人；远距离命中暴击。", kind:"ranged", shot:{"spr":"heavyArrow","speed":560,"life":1.4,"knock":80,"pierce":3,"critFar":150},
      combo: [
        {anim:"longBowShoot",hitF:0,spd:1,cd:0.35,ch:0.2,lock:0.2,aw:0,ah:0,ox:0,oy:0,pre:{"anim":"longBow","dur":0.2},dmg:32,heavy:false,knock:142,lift:-90,critMul:6.0},
      ]
    },
    icebow: {name:"冰弓", en:"ICE BOW", role:"冰冻", color:"#c9f5ff", desc:"冰弓，命中冻结敌人 1.2 秒，解冻后减速。", kind:"ranged", shot:{"spr":"iceArrow","speed":430,"life":1.2,"knock":30,"freeze":1.2,"chill":true},
      combo: [
        {anim:"frostBowShoot",hitF:0,spd:1,cd:0.4,ch:0.19,lock:0.2,aw:0,ah:0,ox:0,oy:0,pre:{"anim":"frostBow","dur":0.19},dmg:27,heavy:false,knock:126,lift:-79},
      ]
    },
    heavycross: {name:"重型弩", en:"HEAVY CROSSBOW", role:"多矢 / 破盾", color:"#8ef0d2", desc:"重型弩，一次射出 5 支短射程弩箭，可破盾；装填缓慢。", kind:"ranged", shot:{"spr":"smallBolt0","speed":380,"life":0.34,"knock":46,"pellets":5,"spread":0.5,"pelletMul":0.42,"breaksGuard":true},
      combo: [
        {anim:"crossbowShoot",hitF:0,spd:0.8,cd:0.5,ch:0.57,lock:0.5,aw:0,ah:0,ox:0,oy:0,post:{"anim":"heavyCrossBowReload","dur":0.5},pre:{"anim":"crossbowShoot","dur":0.57},dmg:300,heavy:true,knock:210,lift:-120,critMul:2.0},
      ]
    },
    repeater: {name:"连发弩", en:"REPEATER CROSSBOW", role:"按住连射", color:"#ffd166", desc:"连发弩，按住攻击键快速连射；对定身目标暴击。", kind:"ranged", shot:{"spr":"smallBolt0","speed":450,"life":0.9,"knock":14,"critRooted":true}, auto:true,
      combo: [
        {anim:"multiCrossbowShoot",hitF:0,spd:0.2,cd:0,ch:0.08,lock:0.05,aw:0,ah:0,ox:0,oy:0,pre:{"anim":"multiCrossbowShoot","dur":0.08},dmg:15,heavy:false,knock:88,lift:-53,critMul:2.8},
      ]
    },
    explosive: {name:"爆炸弩", en:"EXPLOSIVE CROSSBOW", role:"爆炸 / 暴击伤口", color:"#ff8a4a", desc:"爆炸弩，弩箭命中后范围爆炸；被直接命中的敌人留下暴击伤口。", kind:"ranged", shot:{"spr":"explosiveArrow","speed":400,"life":1.2,"knock":60,"explode":true,"explodeR":50,"wound":3},
      combo: [
        {anim:"explosiveCrossbowShoot",hitF:0,spd:1.4,cd:0.2,ch:0.5,lock:0.1,aw:0,ah:0,ox:0,oy:0,pre:{"anim":"explosiveCrossbowShoot","dur":0.5},dmg:100,heavy:false,knock:210,lift:-120,critMul:1.7},
      ]
    },
    knife: {name:"飞刀", en:"THROWING KNIFE", role:"瞬发 / 流血", color:"#ff9db3", desc:"瞬发飞刀，自动瞄准最近的敌人，命中造成流血。", kind:"ranged", shot:{"spr":"thrown_items_knife","speed":470,"life":1.0,"knock":18,"aim":true,"spin":true,"bleed":true},
      combo: [
        {anim:"throw",fx:"fxThrow",hitF:5,spd:1.5,cd:0.25,ch:0.1,lock:0,aw:0,ah:0,ox:0,oy:0,dmg:5,heavy:false,knock:56,lift:-31},
      ]
    },
    blowgun: {name:"吹箭筒", en:"BLOWGUN", role:"毒镖 / 背刺", color:"#a8ff3d", desc:"吹箭筒，命中使目标中毒；从背后命中暴击。", kind:"ranged", shot:{"spr":"blowdart","speed":520,"life":0.9,"knock":12,"poison":true,"critBack":true},
      combo: [
        {anim:"blowgunAtk",hitF:4,spd:1,cd:0,ch:0.15,lock:0.2,aw:0,ah:0,ox:0,oy:0,dmg:20,heavy:false,knock:104,lift:-64,critMul:6.0},
      ]
    },
    lightning: {name:"闪电箭", en:"LIGHTNING BOLT", role:"连锁闪电", color:"#8fd7ff", desc:"引导闪电，在最多 3 个敌人之间连锁并使其感电。", kind:"ranged", cast:"chain",
      combo: [
        {anim:"idleCastA",hitF:15,spd:2,cd:0,ch:0.2,lock:0.25,aw:11,ah:3,ox:0,oy:0,dmg:30,heavy:false,knock:136,lift:-86,critMul:3.1},
      ]
    },
    cards: {name:"杀戮牌组", en:"KILLING DECK", role:"四段 / 收牌暴击", color:"#f0e6ff", desc:"四段牌组：单牌、前后双牌、七张扇形，第四段收回全部卡牌并暴击。", kind:"ranged", cards:true,
      combo: [
        {anim:"AtkCardsA",hitF:8,spd:1,cd:0,ch:0.27,lock:0.2,aw:6,ah:1,ox:0,oy:0.3,dmg:45,heavy:false,knock:184,lift:0},
        {anim:"AtkCardsB",hitF:8,spd:1,cd:0,ch:0.27,lock:0.2,aw:6,ah:1,ox:0,oy:0,dmg:40,heavy:false,knock:168,lift:0},
        {anim:"AtkCardsC",hitF:8,spd:1,cd:0,ch:0.27,lock:0.2,aw:6,ah:1,ox:0,oy:0,dmg:24,heavy:false,knock:116,lift:0},
        {anim:"AtkCardsE",hitF:6,spd:1,cd:0,ch:0.27,lock:0.2,aw:6,ah:1,ox:0,oy:0,dmg:48,heavy:false,knock:193,lift:-120},
      ]
    },
  };

  /* ===== 扩容武器库 +100：名称/命中序列/伤害/节奏/机制来自复刻资料包 weapons.csv 官方表；动画与特效按武器类别复用既有图集帧 ===== */
  (function () {
    var SPEC = [["exp_light_1","锈剑","Rusty Sword","One 3-hit combo every ","官方3段连击，总时长0.69s；伤害按官方表取值。 | 初始剑，无特殊机制。","#9fe8ff","light","balanced",[{"dmg":25,"hitF":7,"cd":0.07,"ch":0.12,"lock":0.14,"critMul":0,"flags":{}},{"dmg":30,"hitF":7,"cd":0.07,"ch":0.12,"lock":0.14,"critMul":0,"flags":{"both":true}},{"dmg":40,"hitF":7,"cd":0.07,"ch":0.12,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_light_2","怨恨之剑","Spite Sword","One 4-hit combo every ","官方4段连击，总时长1.35s；伤害按官方表取值。 | 受伤后的8秒内，或自身处于诅咒状态时，攻击为暴击（1.77倍）。","#ff9db3","light","balanced",[{"dmg":50,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":1.6,"flags":{}},{"dmg":55,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":1.6,"flags":{}},{"dmg":10,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":1.6,"flags":{}},{"dmg":80,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":2.0,"flags":{}}],{}],["exp_light_3","血之剑","Blood Sword","One 2-hit combo every ","官方2段连击，总时长0.41s；伤害按官方表取值。 | 命中造成流血（3.5 DPS，持续12秒）。","#ffb05c","light","balanced",[{"dmg":25,"hitF":6,"cd":0.06,"ch":0.12,"lock":0.14,"critMul":0,"flags":{},"effect":{"type":"bleed","dps":2.4,"dur":2.6}},{"dmg":25,"hitF":6,"cd":0.06,"ch":0.12,"lock":0.14,"critMul":0,"flags":{},"effect":{"type":"bleed","dps":2.4,"dur":2.6}}],{}],["exp_light_4","双匕首","Twin Daggers","One 3-hit combo every ","官方3段连击，总时长1.07s；伤害按官方表取值。 | 第3段为暴击。","#b6ffd0","light","assassin",[{"dmg":40,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":0,"flags":{}},{"dmg":55,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":0,"flags":{}},{"dmg":180,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_light_5","诅咒之剑","Cursed Sword","One 3-hit combo every ","官方3段连击，总时长0.76s；伤害按官方表取值。 | 持有此武器期间玩家永久处于诅咒状态（自身被诅咒）。","#ffd166","light","balanced",[{"dmg":135,"hitF":8,"cd":0.08,"ch":0.12,"lock":0.14,"critMul":0,"flags":{}},{"dmg":135,"hitF":8,"cd":0.08,"ch":0.12,"lock":0.14,"critMul":0,"flags":{}},{"dmg":200,"hitF":8,"cd":0.08,"ch":0.12,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_light_6","施虐者细剑","Sadist's Stiletto","One 4-hit combo every ","官方4段连击，总时长1.15s；伤害按官方表取值。 | 对处于流血或中毒状态的目标暴击（2.04倍）。","#ff8a8a","light","assassin",[{"dmg":25,"hitF":9,"cd":0.09,"ch":0.13,"lock":0.14,"critMul":1.8,"flags":{},"effect":{"type":"bleed","dps":2.4,"dur":2.6}},{"dmg":25,"hitF":9,"cd":0.09,"ch":0.13,"lock":0.14,"critMul":1.8,"flags":{"both":true},"effect":{"type":"bleed","dps":2.4,"dur":2.6}},{"dmg":25,"hitF":9,"cd":0.09,"ch":0.13,"lock":0.14,"critMul":1.8,"flags":{},"effect":{"type":"bleed","dps":2.4,"dur":2.6}},{"dmg":50,"hitF":9,"cd":0.09,"ch":0.13,"lock":0.14,"critMul":2.4,"flags":{},"effect":{"type":"bleed","dps":2.4,"dur":2.6}}],{}],["exp_light_7","迅捷之剑","Swift Sword","One 3-hit combo every ","官方3段连击，总时长1.20s；伤害按官方表取值。 | 拥有移动速度增益效果期间伤害×1.5。","#cfd8dc","light","balanced",[{"dmg":45,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":1.4,"flags":{}},{"dmg":50,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":1.5,"flags":{}},{"dmg":70,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":1.6,"flags":{}}],{}],["exp_light_8","巨人杀手","Giantkiller","One 4-hit combo per 2.","官方4段连击，总时长2.45s；伤害按官方表取值。 | 对精英敌人与Boss造成暴击（3.66倍）。","#ffc6e8","light","balanced",[{"dmg":25,"hitF":18,"cd":0.18,"ch":0.28,"lock":0.25,"critMul":3.6,"flags":{}},{"dmg":35,"hitF":18,"cd":0.18,"ch":0.28,"lock":0.25,"critMul":3.4,"flags":{"both":true}},{"dmg":100,"hitF":18,"cd":0.18,"ch":0.28,"lock":0.25,"critMul":4.5,"flags":{}},{"dmg":150,"hitF":18,"cd":0.18,"ch":0.28,"lock":0.25,"critMul":3.2,"flags":{}}],{}],["exp_light_9","破片斧","Shrapnel Axes","One 5-hit combo per 2.","官方5段连击，总时长2.55s；伤害按官方表取值。 | 近战同时向前方射出金属碎片（130伤害）。","#a8c7ff","light","broadsword",[{"dmg":56,"hitF":15,"cd":0.15,"ch":0.23,"lock":0.25,"critMul":0,"flags":{}},{"dmg":62,"hitF":15,"cd":0.15,"ch":0.23,"lock":0.25,"critMul":0,"flags":{}},{"dmg":72,"hitF":15,"cd":0.15,"ch":0.23,"lock":0.25,"critMul":0,"flags":{}},{"dmg":85,"hitF":15,"cd":0.15,"ch":0.23,"lock":0.25,"critMul":0,"flags":{}},{"dmg":202,"hitF":15,"cd":0.15,"ch":0.23,"lock":0.25,"critMul":0,"flags":{}}],{}],["exp_light_10","震地重击","Seismic Strike","One 3-hit combo every ","官方3段连击，总时长1.91s；伤害按官方表取值。 | 定身2秒并释放沿地面传播的震波。","#c79bff","light","balanced",[{"dmg":60,"hitF":19,"cd":0.19,"ch":0.29,"lock":0.25,"critMul":0,"flags":{}},{"dmg":60,"hitF":19,"cd":0.19,"ch":0.29,"lock":0.25,"critMul":0,"flags":{}},{"dmg":130,"hitF":19,"cd":0.19,"ch":0.29,"lock":0.25,"critMul":0,"flags":{}}],{}],["exp_light_11","穿刺者","Impaler","One 2-hit combo every ","官方2段连击，总时长0.60s；伤害按官方表取值。 | 把敌人顶在墙上时暴击。","#7ef0ff","light","balanced",[{"dmg":45,"hitF":9,"cd":0.09,"ch":0.14,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":60,"hitF":9,"cd":0.09,"ch":0.14,"lock":0.14,"critMul":3.0,"flags":{"both":true}}],{}],["exp_light_12","斯巴达凉鞋","Spartan Sandals","One 3-hit combo every ","官方3段连击，总时长1.40s；伤害按官方表取值。 | 击退并可踢飞（0.5秒）；撞墙造成90伤害；可反弹炸弹。","#e6c79c","light","rapier",[{"dmg":14,"hitF":14,"cd":0.14,"ch":0.21,"lock":0.14,"critMul":0,"flags":{}},{"dmg":14,"hitF":14,"cd":0.14,"ch":0.21,"lock":0.14,"critMul":0,"flags":{}},{"dmg":17,"hitF":14,"cd":0.14,"ch":0.21,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_light_13","尖刺战靴","Spiked Boots","One 4-hit combo every ","官方4段连击，总时长1.43s；伤害按官方表取值。 | 打断敌人攻击时暴击（3.09倍）。","#9fe8ff","light","rapier",[{"dmg":35,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":2.8,"flags":{}},{"dmg":30,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":2.6,"flags":{}},{"dmg":35,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":2.8,"flags":{}},{"dmg":50,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":3.8,"flags":{}}],{}],["exp_light_14","隼之靴","Hayabusa Boots","One 3-hit combo every ","官方3段连击，总时长1.21s；伤害按官方表取值。 | 连击末段造成200范围伤害，并可反弹手雷。","#ff9db3","light","rapier",[{"dmg":55,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}},{"dmg":65,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}},{"dmg":75,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_light_15","隼之护手","Hayabusa Gauntlets","One 6-hit combo every ","官方6段连击，总时长2.13s；伤害按官方表取值。 | 目标生命<40%时暴击。","#ffb05c","light","rapier",[{"dmg":20,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":1.6,"flags":{}},{"dmg":30,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":2.0,"flags":{"both":true}},{"dmg":30,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":30,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":40,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":40,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":2.0,"flags":{}}],{}],["exp_light_16","绞拧长鞭","Wrenching Whip","One 3-hit combo every ","官方3段连击，总时长1.20s；伤害按官方表取值。 | 无视护盾；前2段把敌人拉近，末段踢开并必为暴击（推拉力每段限2.5格）。","#b6ffd0","light","whip",[{"dmg":45,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}},{"dmg":40,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{"both":true}},{"dmg":140,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_light_17","涂油之剑","Oiled Sword","One 2-hit combo every ","官方2段连击，总时长0.71s；伤害按官方表取值。 | 命中给敌人附油（20秒）；对处于燃烧状态的敌人攻击时暴击（持续10秒）。","#ffd166","light","balanced",[{"dmg":45,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":1.71,"flags":{},"effect":{"type":"burn","dps":3.0,"dur":2.4}},{"dmg":45,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":1.71,"flags":{},"effect":{"type":"burn","dps":3.0,"dur":2.4}}],{}],["exp_light_18","狂暴之剑","Frantic Sword","One 5-hit combo every ","官方5段连击，总时长1.71s；伤害按官方表取值。 | 自身生命≤50%，或Malaise（腐败值）≥50%时暴击（2.08倍）。","#ff8a8a","light","balanced",[{"dmg":40,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":1.6,"flags":{}},{"dmg":40,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":1.8,"flags":{}},{"dmg":50,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":35,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":70,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":2.4,"flags":{}}],{}],["exp_light_19","燧石","Flint","One hit every 0.5 seco","官方1段连击，总时长0.50s；伤害按官方表取值。 | 按住可蓄力；蓄满后释放为暴击，并在落点留下火痕（70伤害）。","#cfd8dc","light","balanced",[{"dmg":112,"hitF":15,"cd":0.15,"ch":0.23,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_light_20","触手","Tentacle","One 3-hit combo every ","官方3段连击，总时长1.20s；伤害按官方表取值。 | 无视护盾；命中后把玩家拉向目标；利用拉拽撞上敌人后再按攻击为暴击。","#ffc6e8","light","reaper",[{"dmg":45,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}},{"dmg":10,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":2.4,"flags":{}},{"dmg":65,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":2.0,"flags":{}}],{}],["exp_light_21","镰爪","Scythe Claw","【Scythe Claw】One 2-hit","官方2段连击，总时长1.64s；伤害按官方表取值。 | 【Scythe Claw】左右爪成对（双手武器）：若上一次使用的是另一只爪，则本次攻击暴击。 ｜ 【Right Scythe Claw】左右爪成对（双手武器）：若上一次使用的是另一只爪，则本次攻击暴击。","#a8c7ff","light","reaper",[{"dmg":50,"hitF":22,"cd":0.25,"ch":0.37,"lock":0.25,"critMul":3.0,"flags":{}},{"dmg":90,"hitF":22,"cd":0.25,"ch":0.37,"lock":0.25,"critMul":4.0,"flags":{"both":true}}],{}],["exp_light_22","节奏布祖基","Rhythm n' Bouzouki","One 3-hit combo every ","官方3段连击，总时长2.00s；伤害按官方表取值。 | 按节拍命中时暴击；连击末段可无限重复。","#c79bff","light","balanced",[{"dmg":55,"hitF":20,"cd":0.2,"ch":0.3,"lock":0.25,"critMul":2.0,"flags":{}},{"dmg":80,"hitF":20,"cd":0.2,"ch":0.3,"lock":0.25,"critMul":2.0,"flags":{"both":true}},{"dmg":130,"hitF":20,"cd":0.2,"ch":0.3,"lock":0.25,"critMul":3.0,"flags":{}}],{}],["exp_light_23","撬棍","Crowbar","One 3-hit combo every ","官方3段连击，总时长1.15s；伤害按官方表取值。 | 对兽类敌人，或击破门之后的15秒内，攻击为暴击。","#7ef0ff","light","balanced",[{"dmg":42,"hitF":12,"cd":0.11,"ch":0.17,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":72,"hitF":12,"cd":0.11,"ch":0.17,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":92,"hitF":12,"cd":0.11,"ch":0.17,"lock":0.14,"critMul":2.8,"flags":{}}],{}],["exp_light_24","蛇牙","Snake Fangs","One 2-hit combo every ","官方2段连击，总时长0.64s；伤害按官方表取值。 | 命中时传送至最近敌人；命中使目标中毒（4 DPS，15秒）；目标中毒层数>5时暴击。","#e6c79c","light","balanced",[{"dmg":27,"hitF":10,"cd":0.1,"ch":0.14,"lock":0.14,"critMul":1.59,"flags":{},"effect":{"type":"poison","dps":2.2,"dur":2.4}},{"dmg":33,"hitF":10,"cd":0.1,"ch":0.14,"lock":0.14,"critMul":1.61,"flags":{},"effect":{"type":"poison","dps":2.2,"dur":2.4}}],{}],["exp_light_25","铁棍","Iron Staff","One 3-hit combo every ","官方3段连击，总时长1.78s；伤害按官方表取值。 | 第1段可招架近战攻击；招架成功后的攻击为暴击。","#9fe8ff","light","spear",[{"dmg":60,"hitF":18,"cd":0.18,"ch":0.27,"lock":0.25,"critMul":3.6,"flags":{}},{"dmg":80,"hitF":18,"cd":0.18,"ch":0.27,"lock":0.25,"critMul":2.8,"flags":{}},{"dmg":100,"hitF":18,"cd":0.18,"ch":0.27,"lock":0.25,"critMul":2.8,"flags":{}}],{"trait":"parryBuff"}],["exp_light_26","墓碑","Tombstone","One 3-hit combo every ","官方3段连击，总时长1.80s；伤害按官方表取值。 | 末段击杀敌人时立起墓碑（doom 160伤害）。","#ff9db3","light","broadsword",[{"dmg":70,"hitF":18,"cd":0.18,"ch":0.27,"lock":0.25,"critMul":0,"flags":{}},{"dmg":80,"hitF":18,"cd":0.18,"ch":0.27,"lock":0.25,"critMul":0,"flags":{"both":true}},{"dmg":300,"hitF":18,"cd":0.18,"ch":0.27,"lock":0.25,"critMul":0,"flags":{}}],{}],["exp_light_27","砍刀与手枪","Machete and Pistol","One 3-hit combo every ","官方3段连击，总时长1.41s；伤害按官方表取值。 | 3段砍刀连击后，第4段改为手枪射击（暴击并点火）。","#ffb05c","light","balanced",[{"dmg":45,"hitF":14,"cd":0.14,"ch":0.21,"lock":0.14,"critMul":0,"flags":{}},{"dmg":55,"hitF":14,"cd":0.14,"ch":0.21,"lock":0.14,"critMul":0,"flags":{}},{"dmg":130,"hitF":14,"cd":0.14,"ch":0.21,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_light_28","纯粹之钉","Pure Nail","One 2-hit combo every ","官方2段连击，总时长0.80s；伤害按官方表取值。 | 可移动中攻击、可上挑；空中下劈为暴击，命中后玩家弹起。","#b6ffd0","light","spear",[{"dmg":45,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}},{"dmg":55,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_light_29","骨棒","Bone","One 3-hit combo every ","官方3段连击，总时长2.20s；伤害按官方表取值。 | 第1段普通；第2段之后转入旋风连击（共7段），旋风段为暴击（36）。","#ffd166","light","balanced",[{"dmg":50,"hitF":22,"cd":0.22,"ch":0.33,"lock":0.25,"critMul":0,"flags":{}},{"dmg":60,"hitF":22,"cd":0.22,"ch":0.33,"lock":0.25,"critMul":0,"flags":{"both":true}},{"dmg":252,"hitF":22,"cd":0.22,"ch":0.33,"lock":0.25,"critMul":0,"flags":{}}],{}],["exp_light_30","深渊三叉戟","Abyssal Trident","未确认","官方3段连击，总时长2.32s；伤害按官方表取值。 | 3段连击：第1段普通攻击，第2段为持续突刺（最多命中20次，前5次普通伤害、其后转为暴击）并将敌人推开；突刺期间再按攻击键可中断并打出第3段（暴击）。","#ff8a8a","light","spear",[{"dmg":65,"hitF":22,"cd":0.23,"ch":0.35,"lock":0.25,"critMul":1.75,"flags":{}},{"dmg":30,"hitF":22,"cd":0.23,"ch":0.35,"lock":0.25,"critMul":1.75,"flags":{}},{"dmg":120,"hitF":22,"cd":0.23,"ch":0.35,"lock":0.25,"critMul":1.75,"flags":{}}],{"trait":"multi"}],["exp_light_31","铁手钩","Hand Hook","One 2-hit combo every ","官方2段连击，总时长0.66s；伤害按官方表取值。 | 末段将敌人甩向身后，撞墙时造成1.4倍伤害。","#cfd8dc","light","balanced",[{"dmg":40,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":1.75,"flags":{}},{"dmg":30,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":1.75,"flags":{"both":true}}],{"trait":"back"}],["exp_light_32","利刃双拐","Bladed Tonfas","One 4-hit combo every ","官方4段连击，总时长1.62s；伤害按官方表取值。 | 第1段为前跃攻击；该段命中后，本次连击余下各段均变为暴击。","#ffc6e8","light","balanced",[{"dmg":88,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}},{"dmg":35,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":2.2,"flags":{}},{"dmg":35,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":2.2,"flags":{}},{"dmg":60,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":2.2,"flags":{}}],{}],["exp_light_33","女王细剑","Queen's Rapier","One 3-hit combo every ","官方3段连击，总时长1.50s；伤害按官方表取值。 | 每段攻击在原地留下空间裂隙，敌人再次触碰裂隙时受到暴击伤害（裂隙可穿透护盾）。","#a8c7ff","light","assassin",[{"dmg":35,"hitF":15,"cd":0.15,"ch":0.23,"lock":0.14,"critMul":3.2,"flags":{}},{"dmg":25,"hitF":15,"cd":0.15,"ch":0.23,"lock":0.14,"critMul":2.2,"flags":{}},{"dmg":25,"hitF":15,"cd":0.15,"ch":0.23,"lock":0.14,"critMul":2.2,"flags":{}}],{}],["exp_light_34","逐利匕首","Dagger of Profit","One 4-hit combo every ","官方4段连击，总时长1.52s；伤害按官方表取值。 | 拾取金币后的3秒内攻击为暴击。","#c79bff","light","assassin",[{"dmg":30,"hitF":11,"cd":0.11,"ch":0.17,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":35,"hitF":11,"cd":0.11,"ch":0.17,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":50,"hitF":11,"cd":0.11,"ch":0.17,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":45,"hitF":11,"cd":0.11,"ch":0.17,"lock":0.14,"critMul":2.0,"flags":{}}],{}],["exp_heavy_35","淘金者","Gold Digger","A 3-hit combo every 2.","官方3段连击，总时长2.20s；伤害按官方表取值。 | 击杀使敌人掉落10（强化形态15）金币；持有金币>12000时进入强化形态：常驻暴击、第3段冲击波范围更大。","#7ef0ff","heavy","broadsword",[{"dmg":80,"hitF":22,"cd":0.22,"ch":0.33,"lock":0.25,"critMul":2.0,"flags":{}},{"dmg":90,"hitF":22,"cd":0.22,"ch":0.33,"lock":0.25,"critMul":2.0,"flags":{}},{"dmg":90,"hitF":22,"cd":0.22,"ch":0.33,"lock":0.25,"critMul":1.62,"flags":{}}],{}],["exp_heavy_36","双节锅铲","Panchaku","One 10-hit combo every","官方8段连击，总时长3.20s；伤害按官方表取值。 | 共10段连击；敌人面向玩家时暴击；第2段可命中2次，第8段可反弹手雷。","#e6c79c","heavy","broadsword",[{"dmg":30,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":1.4,"flags":{}},{"dmg":60,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":1.4,"flags":{"both":true}},{"dmg":55,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":1.4,"flags":{}},{"dmg":30,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":1.4,"flags":{}},{"dmg":45,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":1.4,"flags":{}},{"dmg":28,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":1.39,"flags":{}},{"dmg":28,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":1.39,"flags":{}},{"dmg":126,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":1.39,"flags":{}}],{"trait":"front"}],["exp_heavy_37","棒球棒","Baseball Bat","4 hits every 1.31 seco","官方5段连击，总时长1.31s；伤害按官方表取值。 | 范围内有处于眩晕或定身状态的敌人时，预备攻击会改为快速上劈（暴击，约每0.21秒一次）；否则为普通4段连击。","#9fe8ff","heavy","broadsword",[{"dmg":30,"hitF":8,"cd":0.08,"ch":0.12,"lock":0.14,"critMul":1.75,"flags":{},"stun":0.6},{"dmg":40,"hitF":8,"cd":0.08,"ch":0.12,"lock":0.14,"critMul":1.75,"flags":{},"stun":0.6},{"dmg":60,"hitF":8,"cd":0.08,"ch":0.12,"lock":0.14,"critMul":1.75,"flags":{},"stun":0.6},{"dmg":75,"hitF":8,"cd":0.08,"ch":0.12,"lock":0.14,"critMul":1.75,"flags":{},"stun":0.6},{"dmg":100,"hitF":8,"cd":0.08,"ch":0.12,"lock":0.14,"critMul":1.75,"flags":{},"stun":0.6}],{"trait":"stunned"}],["exp_heavy_38","国王权杖","King Scepter","One hit every 0.6s","官方1段连击，总时长0.42s；伤害按官方表取值。 | 单段：向前冲撞，命中敌人后弹起空中旋转；弹中敌人造成暴击，并可再次冲撞。","#ff9db3","heavy","lance",[{"dmg":45,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":2.0,"flags":{}}],{}],["exp_heavy_39","星光之怒","Starfury","One hit every 0.35 sec","官方1段连击，总时长0.35s；伤害按官方表取值。 | 命中时生成2颗流星追踪敌人（可打屏幕外目标），流星伤害为暴击。","#ffb05c","heavy","broadsword",[{"dmg":20,"hitF":10,"cd":0.1,"ch":0.16,"lock":0.14,"critMul":3.6,"flags":{}}],{}],["exp_heavy_40","阿鲁卡多之剑","Alucard's Sword","One 4-hit combo every ","官方4段连击，总时长1.72s；伤害按官方表取值。 | 4段连击；中距离内有敌人时自动瞬移到其身旁并造成暴击。","#b6ffd0","heavy","broadsword",[{"dmg":45,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":2.2,"flags":{}},{"dmg":60,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":2.2,"flags":{}},{"dmg":45,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":2.2,"flags":{}},{"dmg":60,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":2.2,"flags":{}}],{}],["exp_heavy_41","晨星锤","Morning Star","One 2-hit combo every ","官方2段连击，总时长0.75s；伤害按官方表取值。 | 按住可让武器随移动方向旋转；旋转时尖刺球命中为暴击（2段连击）。","#ffd166","heavy","broadsword",[{"dmg":65,"hitF":11,"cd":0.11,"ch":0.17,"lock":0.14,"critMul":0,"flags":{}},{"dmg":10,"hitF":11,"cd":0.11,"ch":0.17,"lock":0.14,"critMul":2.0,"flags":{"both":true}}],{}],["exp_heavy_42","圣典","Bible","One 3-hit combo every ","官方3段连击，总时长1.73s；伤害按官方表取值。 | 第2段命中目标后抛出一本沿圆形轨迹飞行的书；对该书订阅的目标每多命中一次，暴击伤害递增。","#ff8a8a","heavy","broadsword",[{"dmg":95,"hitF":17,"cd":0.17,"ch":0.26,"lock":0.25,"critMul":0,"flags":{}},{"dmg":105,"hitF":17,"cd":0.17,"ch":0.26,"lock":0.25,"critMul":0,"flags":{}},{"dmg":20,"hitF":17,"cd":0.17,"ch":0.26,"lock":0.25,"critMul":2.0,"flags":{}}],{}],["exp_heavy_43","鞭剑（变形形态）","Transformation","未确认","官方1段连击，总时长2.40s；伤害按官方表取值。 | Whip Sword 的变形（副手）形态条目：使 Whip Sword 在接下来的1.5秒内造成暴击。","#cfd8dc","heavy","whip",[{"dmg":30,"hitF":22,"cd":0.72,"ch":1.08,"lock":0.25,"critMul":0,"flags":{}}],{}],["exp_heavy_44","鞭剑（剑形态）","Whip Sword, sword form","【Whip Sword, sword for","官方4段连击，总时长1.43s；伤害按官方表取值。 | 【Whip Sword, sword form】4段连击；可在两次攻击之间变形（切到副手 Transformation），变形后接下来的1.5秒内暴击。 ｜ 【Whip Sword, whip form】4段连击；可在两次攻击之间变形（切到副手 Transfo…","#ffc6e8","heavy","whip",[{"dmg":50,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":65,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":95,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":100,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":2.0,"flags":{}}],{}],["exp_heavy_45","吸血鬼杀手","Vampire Killer","One 3-hit combo every ","官方3段连击，总时长1.60s；伤害按官方表取值。 | 无视护盾；对处于燃烧状态的目标暴击；被其击杀的敌人脚下留下火焰。","#a8c7ff","heavy","broadsword",[{"dmg":55,"hitF":16,"cd":0.16,"ch":0.24,"lock":0.25,"critMul":2.6,"flags":{},"effect":{"type":"burn","dps":3.0,"dur":2.4}},{"dmg":75,"hitF":16,"cd":0.16,"ch":0.24,"lock":0.25,"critMul":2.6,"flags":{},"effect":{"type":"burn","dps":3.0,"dur":2.4}},{"dmg":95,"hitF":16,"cd":0.16,"ch":0.24,"lock":0.25,"critMul":2.8,"flags":{},"effect":{"type":"burn","dps":3.0,"dur":2.4}}],{}],["exp_heavy_46","缝纫剪刀","Sewing Scissors","One 2-hit combo every ","官方2段连击，总时长1.39s；伤害按官方表取值。 | 攻击无视护盾；一次攻击若击杀其中一名敌人，则该击命中的其他普通敌人同时被秒杀（迷你Boss与Boss除外）。","#c79bff","heavy","broadsword",[{"dmg":80,"hitF":21,"cd":0.21,"ch":0.31,"lock":0.25,"critMul":0,"flags":{}},{"dmg":175,"hitF":21,"cd":0.21,"ch":0.31,"lock":0.25,"critMul":0,"flags":{"both":true}}],{}],["exp_heavy_47","巨型梳子","Giant Comb","One 4-hit combo every ","官方4段连击，总时长1.52s；伤害按官方表取值。 | 第1段将敌人挑空（浮空高度取决于敌人自身「重量」）；攻击处于浮空（未落地）的目标为暴击。","#7ef0ff","heavy","broadsword",[{"dmg":30,"hitF":11,"cd":0.11,"ch":0.17,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":80,"hitF":11,"cd":0.11,"ch":0.17,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":85,"hitF":11,"cd":0.11,"ch":0.17,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":90,"hitF":11,"cd":0.11,"ch":0.17,"lock":0.14,"critMul":2.0,"flags":{}}],{}],["exp_heavy_48","慈悲匕首","Misericorde","Two hits every 0.7 sec","官方2段连击，总时长0.70s；伤害按官方表取值。 | 目标生命<50%时暴击；未打出暴击时自身获得1层诅咒（即使该击一击致死也照样获得）。","#e6c79c","heavy","broadsword",[{"dmg":25,"hitF":10,"cd":0.1,"ch":0.16,"lock":0.14,"critMul":6.0,"flags":{}},{"dmg":35,"hitF":10,"cd":0.1,"ch":0.16,"lock":0.14,"critMul":6.0,"flags":{}}],{}],["exp_heavy_49","旧木盾","Old Wooden Shield","未确认","官方1段连击，总时长0.42s；伤害按官方表取值。 | 初始盾：按住吸收部分伤害，点按招架全部伤害；招架近战攻击使攻击者眩晕0.8秒。","#9fe8ff","heavy","shovel",[{"dmg":20,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.75,"flags":{},"stun":0.6}],{"trait":"parryBuff"}],["exp_heavy_50","前线之盾","Front Line Shield","未确认","官方1段连击，总时长0.42s；伤害按官方表取值。 | 招架或格挡成功后的6秒内，近战攻击伤害+50%。","#ff9db3","heavy","shovel",[{"dmg":25,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.75,"flags":{}}],{"trait":"parryBuff"}],["exp_heavy_51","短棍","Cudgel","未确认","官方1段连击，总时长0.42s；伤害按官方表取值。 | 格挡使近战攻击者眩晕3.5秒，招架则眩晕5.5秒；招架投射物也会眩晕敌人。","#ffb05c","heavy","broadsword",[{"dmg":20,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.75,"flags":{},"stun":0.6}],{"trait":"parryBuff"}],["exp_heavy_52","惩罚","Punishment","未确认","官方1段连击，总时长0.42s；伤害按官方表取值。 | 成功格挡或招架时对周围造成范围伤害（招架时为暴击）；不能穿墙或平台。","#b6ffd0","heavy","broadsword",[{"dmg":40,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.75,"flags":{}}],{"trait":"parryBuff"}],["exp_heavy_53","击退盾","Knockback Shield","未确认","官方1段连击，总时长0.42s；伤害按官方表取值。 | 格挡把近战攻击者大幅击退（招架时击退距离翻倍）；被击退者撞墙+80伤害。","#ffd166","heavy","shovel",[{"dmg":40,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.75,"flags":{}}],{"trait":"parryBuff"}],["exp_heavy_54","壁垒","Rampart","未确认","官方1段连击，总时长0.42s；伤害按官方表取值。 | 吸收更多伤害；近战招架成功后生成2秒无敌力场。","#ff8a8a","heavy","broadsword",[{"dmg":20,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.75,"flags":{}}],{"trait":"parryBuff"}],["exp_heavy_55","突击盾","Assault Shield","未确认","官方1段连击，总时长0.42s；伤害按官方表取值。 | 按住为普通格挡；松开按键向前冲撞（等同招架判定）。","#cfd8dc","heavy","shovel",[{"dmg":33,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.75,"flags":{}}],{"trait":"parryBuff"}],["exp_heavy_56","嗜血盾","Bloodthirsty Shield","未确认","官方1段连击，总时长0.42s；伤害按官方表取值。 | 格挡使近战攻击者流血（15 DPS，3秒；正文写作 20 基础 DPS/s）；招架则把流血施加到周围敌人。","#ffc6e8","heavy","shovel",[{"dmg":15,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.75,"flags":{},"effect":{"type":"bleed","dps":2.4,"dur":2.6}}],{"trait":"parryBuff"}],["exp_heavy_57","贪婪之盾","Greed Shield","未确认","官方1段连击，总时长0.42s；伤害按官方表取值。 | 招架近战攻击敲下敌人金牙（每名敌人每10秒1颗）；招架远程投射物则把其变成金箭。","#a8c7ff","heavy","shovel",[{"dmg":50,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.75,"flags":{}}],{"trait":"parryBuff"}],["exp_heavy_58","尖刺盾","Spiked Shield","未确认","官方1段连击，总时长0.42s；伤害按官方表取值。 | 格挡近战攻击造成90基础伤害；招架则造成2.4倍（216）暴击伤害。","#c79bff","heavy","shovel",[{"dmg":90,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.75,"flags":{}}],{"trait":"parryBuff"}],["exp_heavy_59","招架盾","Parry Shield","未确认","官方1段连击，总时长0.42s；伤害按官方表取值。 | 无法举盾格挡；招架的手雷与投射物被强化反弹（多数投射物额外分裂出4个）。","#7ef0ff","heavy","shovel",[{"dmg":52,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.75,"flags":{}}],{"trait":"parryBuff"}],["exp_heavy_60","力场盾","Force Shield","未确认","官方1段连击，总时长0.42s；伤害按官方表取值。 | 举盾时生成力场（3秒，0.3秒/发）；未举盾时每3.5秒回复1发，招架额外加速0.5秒。","#e6c79c","heavy","shovel",[{"dmg":40,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.75,"flags":{}}],{"trait":"parryBuff"}],["exp_heavy_61","雷霆盾","Thunder Shield","未确认","官方1段连击，总时长0.42s；伤害按官方表取值。 | 举盾时对身前敌人造成32电击 DPS（8秒）；招架后改为周身范围电击；再次使用可眩晕附近所有敌人。","#9fe8ff","heavy","shovel",[{"dmg":40,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.75,"flags":{},"stun":0.6}],{"trait":"parryBuff"}],["exp_heavy_62","寒冰盾","Ice Shield","未确认","官方1段连击，总时长0.42s；伤害按官方表取值。 | 招架冻结附近敌人；反弹的投射物冻结其命中目标。","#ff9db3","heavy","shovel",[{"dmg":20,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.75,"flags":{}}],{"trait":"parryBuff"}],["exp_heavy_63","阿鲁卡多之盾","Alucard's Shield","One 3-hit combo every ","官方3段连击，总时长1.41s；伤害按官方表取值。 | 可近战攻击（3段连击）；招架成功后攻击为暴击。","#ffb05c","heavy","shovel",[{"dmg":35,"hitF":14,"cd":0.14,"ch":0.21,"lock":0.14,"critMul":3.0,"flags":{}},{"dmg":50,"hitF":14,"cd":0.14,"ch":0.21,"lock":0.14,"critMul":3.0,"flags":{}},{"dmg":70,"hitF":14,"cd":0.14,"ch":0.21,"lock":0.14,"critMul":3.0,"flags":{}}],{"trait":"parryBuff"}],["exp_heavy_64","镰爪（右）","Right Scythe Claw","【Scythe Claw】One 2-hit","官方2段连击，总时长1.64s；伤害按官方表取值。 | 【Scythe Claw】左右爪成对（双手武器）：若上一次使用的是另一只爪，则本次攻击暴击。 ｜ 【Right Scythe Claw】左右爪成对（双手武器）：若上一次使用的是另一只爪，则本次攻击暴击。","#b6ffd0","heavy","reaper",[{"dmg":50,"hitF":22,"cd":0.25,"ch":0.37,"lock":0.25,"critMul":3.0,"flags":{}},{"dmg":90,"hitF":22,"cd":0.25,"ch":0.37,"lock":0.25,"critMul":4.0,"flags":{"both":true}}],{}],["exp_heavy_65","断牙签","Broken Toothpick","【Toothpick】One 3-hit c","官方3段连击，总时长3.08s；伤害按官方表取值。 | 【Toothpick】双手武器：蓄力重击后武器折断，进入6秒不可用。 ｜ 【Broken Toothpick】双手武器：蓄力重击后武器折断，进入6秒不可用。","#ffd166","heavy","broadsword",[{"dmg":150,"hitF":22,"cd":0.31,"ch":0.46,"lock":0.25,"critMul":4.0,"flags":{}},{"dmg":200,"hitF":22,"cd":0.31,"ch":0.46,"lock":0.25,"critMul":4.0,"flags":{}},{"dmg":250,"hitF":22,"cd":0.31,"ch":0.46,"lock":0.25,"critMul":4.0,"flags":{}}],{}],["exp_heavy_66","硬光枪","Hard Light Gun","【Hard Light Sword】One ","官方3段连击，总时长1.28s；伤害按官方表取值。 | 【Hard Light Sword】与副手 Hard Light Gun 成对（双手武器）：剑命中叠加印记、按印记层数提高伤害，并为枪充能。 ｜ 【Hard Light Gun】与副手 Hard Light Gun 成对（双手武器）：剑命中叠加印记、按印记层数…","#ff8a8a","heavy","broadsword",[{"dmg":40,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.1,"flags":{}},{"dmg":50,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.1,"flags":{"both":true}},{"dmg":60,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.1,"flags":{}}],{}],["exp_heavy_67","鞭剑（鞭形态）","Whip Sword, whip form","【Whip Sword, sword for","官方4段连击，总时长1.43s；伤害按官方表取值。 | 【Whip Sword, sword form】4段连击；可在两次攻击之间变形（切到副手 Transformation），变形后接下来的1.5秒内暴击。 ｜ 【Whip Sword, whip form】4段连击；可在两次攻击之间变形（切到副手 Transfo…","#cfd8dc","heavy","whip",[{"dmg":50,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":65,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":95,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":2.0,"flags":{}},{"dmg":100,"hitF":11,"cd":0.11,"ch":0.16,"lock":0.14,"critMul":2.0,"flags":{}}],{}],["exp_ranged_68","摆渡人的灯笼","Ferryman's Lantern","【Ferryman's Lantern】On","官方3段连击，总时长1.65s；伤害按官方表取值。 | 【Ferryman's Lantern】击杀敌人可收魂；连击末段可夺取Boss的灵魂。 ｜ 【Soul Shot】击杀敌人可收魂；连击末段可夺取Boss的灵魂。","#ffc6e8","ranged","knife",[{"dmg":80,"hitF":16,"cd":0.16,"ch":0.25,"lock":0.25,"critMul":0,"flags":{}},{"dmg":90,"hitF":16,"cd":0.16,"ch":0.25,"lock":0.25,"critMul":0,"flags":{}},{"dmg":100,"hitF":16,"cd":0.16,"ch":0.25,"lock":0.25,"critMul":0,"flags":{}}],{}],["exp_ranged_69","硬光剑","Hard Light Sword","【Hard Light Sword】One ","官方3段连击，总时长1.28s；伤害按官方表取值。 | 【Hard Light Sword】与副手 Hard Light Gun 成对（双手武器）：剑命中叠加印记、按印记层数提高伤害，并为枪充能。 ｜ 【Hard Light Gun】与副手 Hard Light Gun 成对（双手武器）：剑命中叠加印记、按印记层数…","#a8c7ff","ranged","knife",[{"dmg":40,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.1,"flags":{}},{"dmg":50,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.1,"flags":{}},{"dmg":60,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":1.1,"flags":{}}],{}],["exp_ranged_70","初学者之弓","Beginner's Bow","One 3-hit combo every ","官方3段连击，总时长1.20s；伤害按官方表取值。 | 3段连击；箭矢在击杀敌人后回收。","#c79bff","ranged","quickbow",[{"dmg":35,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}},{"dmg":40,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}},{"dmg":60,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_ranged_71","多重箭之弓","Multiple-nocks Bow","One 3-hit combo every ","官方3段连击，总时长1.62s；伤害按官方表取值。 | 每轮同时射出3支箭（单支伤害为整轮伤害的1/3）；第3轮射出伤害大幅提高的红箭。","#7ef0ff","ranged","quickbow",[{"dmg":60,"hitF":16,"cd":0.16,"ch":0.24,"lock":0.25,"critMul":0,"flags":{}},{"dmg":90,"hitF":16,"cd":0.16,"ch":0.24,"lock":0.25,"critMul":0,"flags":{}},{"dmg":220,"hitF":16,"cd":0.16,"ch":0.24,"lock":0.25,"critMul":0,"flags":{}}],{}],["exp_ranged_72","无尽箭袋之弓","Bow and Endless Quiver","One 3-hit combo every ","官方3段连击，总时长1.20s；伤害按官方表取值。 | 无限弹药；3段连击，第3段为暴击（仍会把箭留在敌人体内）。","#e6c79c","ranged","quickbow",[{"dmg":40,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}},{"dmg":52,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}},{"dmg":144,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_ranged_73","音波卡宾枪","Sonic Carbine","One hit every 0.47 sec","官方1段连击，总时长0.47s；伤害按官方表取值。 | 按住持续连发并穿透敌人；命中第1个敌人之后的敌人受到暴击。","#9fe8ff","ranged","knife",[{"dmg":30,"hitF":14,"cd":0.14,"ch":0.21,"lock":0.14,"critMul":0,"flags":{}}],{"shot":{"pierce":3}}],["exp_ranged_74","步兵之弓","Infantry Bow","One hit every 0.4 seco","官方1段连击，总时长0.40s；伤害按官方表取值。 | 近距离命中时暴击。","#ff9db3","ranged","marksman",[{"dmg":31,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_ranged_75","冰弩","Ice Crossbow","【Ice Crossbow】One hit ","官方1段连击，总时长0.40s；伤害按官方表取值。 | 【Ice Crossbow】命中冻结敌人。 ｜ 【Piercing Shot】命中冻结敌人。","#ffb05c","ranged","icebow",[{"dmg":24,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}}],{"shot":{"freeze":1.2,"pierce":3}}],["exp_ranged_76","炼金卡宾枪","Alchemic Carbine","One hit every 1.1 seco","官方1段连击，总时长1.10s；伤害按官方表取值。 | 投出烧瓶造成接触伤害，并在飞行路径与碎裂处扩散毒云（13 DPS，4秒）。","#b6ffd0","ranged","blowgun",[{"dmg":10,"hitF":22,"cd":0.33,"ch":0.5,"lock":0.25,"critMul":0,"flags":{}}],{"shot":{"poison":true}}],["exp_ranged_77","回旋镖","Boomerang","One hit every 0.4 seco","官方1段连击，总时长0.40s；伤害按官方表取值。 | 掷出后自动返回；去程穿透敌人，回程不再穿透而会被敌人弹开。","#ffd166","ranged","knife",[{"dmg":42,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}}],{"shot":{"pierce":3}}],["exp_ranged_78","大出血","Hemorrhage","One hit every 0.75 sec","官方1段连击，总时长0.75s；伤害按官方表取值。 | 命中造成流血（25 DPS，3秒）；对流血或中毒目标暴击。","#ff8a8a","ranged","knife",[{"dmg":35,"hitF":22,"cd":0.22,"ch":0.34,"lock":0.25,"critMul":0,"flags":{}}],{"shot":{"poison":true,"bleed":true}}],["exp_ranged_79","少年之斧","The Boy's Axe","One hit every 0.32 sec","官方1段连击，总时长0.32s；伤害按官方表取值。 | 掷向最近敌人并定身；再次使用召回，召回时额外造成80基础伤害。","#cfd8dc","ranged","knife",[{"dmg":50,"hitF":10,"cd":0.1,"ch":0.14,"lock":0.14,"critMul":0,"flags":{}}],{"shot":{"root":1.5,"critRooted":true}}],["exp_ranged_80","战争标枪","War Javelin","One hit every 0.5 seco","官方1段连击，总时长0.50s；伤害按官方表取值。 | 穿透并击退路径上所有敌人；需回收（不回收会自动返回），再次按攻击可传送到标枪落点；敌人被顶在墙边时额外受90伤害。","#ffc6e8","ranged","knife",[{"dmg":55,"hitF":15,"cd":0.15,"ch":0.23,"lock":0.14,"critMul":0,"flags":{}}],{"shot":{"pierce":3}}],["exp_ranged_81","北斗之弓","Hokuto's Bow","One hit every 0.4 seco","官方1段连击，总时长0.40s；伤害按官方表取值。 | 命中标记敌人，使其从所有来源额外承受52 DPS（15秒）；被标记者死亡时标记向周围扩散。","#a8c7ff","ranged","marksman",[{"dmg":10,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_ranged_82","钢铁神经","Nerves of Steel","One hit every 0.4 seco","官方1段连击，总时长0.40s；伤害按官方表取值。 | 按住蓄力（最短0.3秒）；在蓄满的瞬间释放（有音效与闪光提示）为暴击。","#c79bff","ranged","knife",[{"dmg":32,"hitF":12,"cd":0.12,"ch":0.18,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_ranged_83","电鞭","Electric Whip","One 3-hit combo every ","官方3段连击，总时长0.76s；伤害按官方表取值。 | 无视护盾并自动瞄准（含门与可破坏暗格）；对目标附近敌人造成50%基础伤害，并附25电击 DPS（3秒）。","#7ef0ff","ranged","lightning",[{"dmg":15,"hitF":8,"cd":0.08,"ch":0.12,"lock":0.14,"critMul":1.53,"flags":{}},{"dmg":20,"hitF":8,"cd":0.08,"ch":0.12,"lock":0.14,"critMul":1.5,"flags":{}},{"dmg":50,"hitF":8,"cd":0.08,"ch":0.12,"lock":0.14,"critMul":2.0,"flags":{}}],{}],["exp_ranged_84","火焰投矛","Firebrands","One hit every 0.65 sec","官方1段连击，总时长0.65s；伤害按官方表取值。 | 投出火焰点燃地面（19 DPS，3秒）。","#e6c79c","ranged","explosive",[{"dmg":20,"hitF":20,"cd":0.2,"ch":0.29,"lock":0.25,"critMul":0,"flags":{}}],{}],["exp_ranged_85","冰棱","Ice Shards","One hit every 0.38 sec","官方1段连击，总时长0.38s；伤害按官方表取值。 | 命中减速3秒；对站在水中或身上有油的目标暴击（约1.28倍）。","#9fe8ff","ranged","knife",[{"dmg":20,"hitF":11,"cd":0.11,"ch":0.17,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_ranged_86","烟火术","Pyrotechnics","One 4-hit combo every ","官方4段连击，总时长1.36s；伤害按官方表取值。 | 4段连击掷出火球，命中爆炸并点燃地面（1秒，24 DPS）；对沾油目标暴击。","#ff9db3","ranged","explosive",[{"dmg":7,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":1.29,"flags":{}},{"dmg":25,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":1.32,"flags":{}},{"dmg":7,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":1.29,"flags":{}},{"dmg":100,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":2.0,"flags":{}}],{"shot":{"explode":true,"explodeR":46}}],["exp_ranged_87","火焰喷射","Fire Blast","One hit every 0.51 sec","官方1段连击，总时长0.51s；伤害按官方表取值。 | 按住喷射火焰（前摇0.26秒，停止后0.25秒无法行动）；点燃地面；场上有油时暴击。","#ffb05c","ranged","explosive",[{"dmg":12,"hitF":15,"cd":0.15,"ch":0.23,"lock":0.25,"critMul":0,"flags":{}}],{}],["exp_ranged_88","霜冻冲击","Frost Blast","One hit every 0.73 sec","官方1段连击，总时长0.73s；伤害按官方表取值。 | 前摇0.4秒后向前喷出冰霜：冻结前方敌人3秒（含持盾敌人），解冻后减速0.9秒；对已冻结目标不造成伤害。","#b6ffd0","ranged","knife",[{"dmg":35,"hitF":22,"cd":0.22,"ch":0.33,"lock":0.25,"critMul":0,"flags":{}}],{"shot":{"freeze":1.2}}],["exp_ranged_89","魔法飞弹","Magic Missiles","One 5-hit combo every ","官方5段连击，总时长1.22s；伤害按官方表取值。 | 自动瞄准最近敌人的5连发。","#ffd166","ranged","knife",[{"dmg":25,"hitF":7,"cd":0.07,"ch":0.12,"lock":0.14,"critMul":0,"flags":{}},{"dmg":25,"hitF":7,"cd":0.07,"ch":0.12,"lock":0.14,"critMul":0,"flags":{}},{"dmg":35,"hitF":7,"cd":0.07,"ch":0.12,"lock":0.14,"critMul":0,"flags":{}},{"dmg":50,"hitF":7,"cd":0.07,"ch":0.12,"lock":0.14,"critMul":0,"flags":{}},{"dmg":65,"hitF":7,"cd":0.07,"ch":0.12,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_ranged_90","木桶发射器","Barrel Launcher","One hit every 0.7 seco","官方1段连击，总时长0.70s；伤害按官方表取值。 | 发射会爆炸的木桶（碰到敌人/尖刺或延时爆炸）；木桶撞墙反弹后爆炸为暴击。","#ff8a8a","ranged","explosive",[{"dmg":120,"hitF":21,"cd":0.21,"ch":0.32,"lock":0.25,"critMul":0,"flags":{}}],{"shot":{"explode":true,"explodeR":46}}],["exp_ranged_91","镀金和弓","Gilded Yumi","One 2-hit combo every ","官方2段连击，总时长1.30s；伤害按官方表取值。 | 射出巨箭拖拽敌人；把目标顶到墙上或另一名敌人时暴击并眩晕。","#cfd8dc","ranged","marksman",[{"dmg":45,"hitF":20,"cd":0.2,"ch":0.29,"lock":0.25,"critMul":3.0,"flags":{}},{"dmg":45,"hitF":20,"cd":0.2,"ch":0.29,"lock":0.25,"critMul":3.0,"flags":{}}],{"shot":{"stun":0.5}}],["exp_ranged_92","金钱射手","Money Shooter","One 2-hit combo every ","官方2段连击，总时长0.90s；伤害按官方表取值。 | 2段连击；每发消耗150金币并造成暴击，金币不足则无法射击。","#ffc6e8","ranged","knife",[{"dmg":300,"hitF":14,"cd":0.14,"ch":0.2,"lock":0.14,"critMul":0,"flags":{}},{"dmg":300,"hitF":14,"cd":0.14,"ch":0.2,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_ranged_93","魔法之弓","Magic Bow","One hit every 1.2 seco","官方1段连击，总时长1.20s；伤害按官方表取值。 | 一次齐射5支追踪箭；对同一目标每多命中1支伤害+7%（最多5支）。","#a8c7ff","ranged","marksman",[{"dmg":25,"hitF":22,"cd":0.36,"ch":0.54,"lock":0.25,"critMul":0,"flags":{}}],{}],["exp_ranged_94","险境符文","Peril Glyphs","One 7-hit combo every ","官方7段连击，总时长2.28s；伤害按官方表取值。 | 连击长度随已损失生命增加：每损失10%生命多1段（91-100%时1段，最低血量时约7段）；第3段起为暴击。","#c79bff","ranged","knife",[{"dmg":42,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":0,"flags":{}},{"dmg":37,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":0,"flags":{}},{"dmg":68,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":0,"flags":{}},{"dmg":74,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":0,"flags":{}},{"dmg":94,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":0,"flags":{}},{"dmg":130,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":0,"flags":{}},{"dmg":190,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_ranged_95","可投掷物","Throwable Objects","One hit every 0.17s","官方1段连击，总时长0.42s；伤害按官方表取值。 | 命中眩晕敌人；每次击杀回复1发弹药。","#7ef0ff","ranged","knife",[{"dmg":65,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":0,"flags":{}}],{"shot":{"stun":0.5}}],["exp_ranged_96","激光战轮","Laser Glaive","One hit every 1.2s","官方6段连击，总时长2.52s；伤害按官方表取值。 | 在附近目标间弹射（最多6次）；每次弹射伤害+25%、速度+10%；第2次弹射起暴击。","#e6c79c","ranged","knife",[{"dmg":42,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":0,"flags":{}},{"dmg":42,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":0,"flags":{}},{"dmg":84,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":0,"flags":{}},{"dmg":105,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":0,"flags":{}},{"dmg":131,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":0,"flags":{}},{"dmg":164,"hitF":13,"cd":0.13,"ch":0.19,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_ranged_97","十字架","Cross","One hit every 0.06 sec","官方1段连击，总时长0.25s；伤害按官方表取值。 | 向前掷出十字架；原地旋转阶段与返回途中造成暴击。","#9fe8ff","ranged","knife",[{"dmg":19,"hitF":8,"cd":0.07,"ch":0.12,"lock":0.14,"critMul":2.0,"flags":{}}],{}],["exp_ranged_98","投掷斧","Throwing Axe","One hit every 0.58 sec","官方1段连击，总时长0.58s；伤害按官方表取值。 | 抛物线投出；下落阶段命中为暴击。","#ff9db3","ranged","knife",[{"dmg":52,"hitF":17,"cd":0.17,"ch":0.26,"lock":0.25,"critMul":3.6,"flags":{}}],{}],["exp_ranged_99","美杜莎之首","Medusa's Head","One 2-hit combo every ","官方2段连击，总时长0.65s；伤害按官方表取值。 | 沿地面滚出，命中使敌人石化；停下或被再次触发时发出尖叫，把附近敌人震起浮空。","#ffb05c","ranged","knife",[{"dmg":20,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":0,"flags":{}},{"dmg":45,"hitF":10,"cd":0.1,"ch":0.15,"lock":0.14,"critMul":0,"flags":{}}],{}],["exp_ranged_100","绝罚","Anathema","One hit every 0.85 sec","官方1段连击，总时长0.85s；伤害按官方表取值。 | 发射沿弧线偏移的间接弹道（133范围伤害）；一次命中≥1名敌人时自身获得1层诅咒。","#b6ffd0","ranged","knife",[{"dmg":195,"hitF":22,"cd":0.26,"ch":0.38,"lock":0.25,"critMul":0,"flags":{}}],{}]];
    function cloneW(o) { return JSON.parse(JSON.stringify(o)); }
    SPEC.forEach(function (sp) {
      var key = sp[0], base = WEAPONS[sp[7]];
      if (!base) return;
      if (sp[1] === "燧石" || sp[1] === "镰爪" || sp[1] === "镰爪（右）" || sp[1] === "炼金卡宾枪") return;
      var w = cloneW(base), hits = sp[8], extra = sp[9] || {};
      w.name = sp[1]; w.en = sp[2]; w.role = sp[3]; w.desc = sp[4]; w.color = sp[5]; w.kind = sp[6]; w.exp = true;
      if (extra.trait) w.trait = extra.trait;
      if (extra.shot) { w.shot = w.shot || {}; Object.keys(extra.shot).forEach(function (k) { w.shot[k] = extra.shot[k]; }); }
      var bc = base.combo || [];
      w.combo = hits.map(function (h, i) {
        var t = cloneW(bc[i % bc.length]);
        t.dmg = h.dmg; t.hitF = h.hitF; t.spd = 1; t.cd = h.cd; t.ch = h.ch; t.lock = h.lock;
        if (h.critMul) t.critMul = h.critMul;
        if (h.effect) t.effect = h.effect;
        if (h.stun) t.stun = h.stun;
        if (h.flags) Object.keys(h.flags).forEach(function (k) { t[k] = h.flags[k]; });
        return t;
      });
      delete w.cards; delete w.cast;
      if (base.cards) w.cards = true;
      if (base.cast) w.cast = base.cast;
      WEAPONS[key] = w;
    });
  })();

  /* 每件武器独立图集：动画/特效帧改为各自 w_<key> 图集（官方源帧派生，跨武器帧哈希唯一） */
  (function () {
    var WAT = window.CELLS_WEAPON_ATLASES || {};
    Object.keys(WEAPONS).forEach(function (key) {
      var w = WEAPONS[key], setKey = "w_" + key, a = WAT[setKey];
      if (!a) return;
      w.atlas = setKey;
      var nA = 0, nX = 0;
      for (var k in a.anims) { if (k.indexOf("atk") === 0) nA++; else if (k.indexOf("fx") === 0) nX++; }
      (w.combo || []).forEach(function (s, i) {
        var ai = Math.min(i, Math.max(0, nA - 1)), fi = Math.min(i, Math.max(0, nX - 1));
        s.anim = "atk" + ai;
        if (s.fx) s.fx = "fx" + fi;
        if (s.pre && s.pre.anim) s.pre.anim = "atk" + ai;
        if (s.post && s.post.anim) s.post.anim = "atk" + ai;
      });
    });
  })();

  /* 15 面盾的官方格挡参数（blockMul: 格挡吸收后仍承受的比例；canBlock:false=招架盾不可举盾） */
  var SHIELD_IDS = ["exp_heavy_49", "exp_heavy_50", "exp_heavy_51", "exp_heavy_52", "exp_heavy_53", "exp_heavy_54", "exp_heavy_55",
    "exp_heavy_56", "exp_heavy_57", "exp_heavy_58", "exp_heavy_59", "exp_heavy_60", "exp_heavy_61", "exp_heavy_62", "exp_heavy_63"];
  SHIELD_IDS.forEach(function (sk) {
    var w = WEAPONS[sk]; if (!w) return;
    w.shieldId = sk;
    w.isShield = true;
    w.shield = { canBlock: sk !== "exp_heavy_59", blockMul: sk === "exp_heavy_54" ? 0.25 : (sk === "exp_heavy_59" ? 1 : 0.5), force: sk === "exp_heavy_60" };
  });

  /* 126 件武器原版机制（按 weapons.csv 官方「暴击与特殊机制」逐项实现） */
  (function () {
    function W(k) { return WEAPONS[k]; }
    function all(k, fn) { var w = W(k); if (w) (w.combo || []).forEach(fn); }
    function shot(k, fn) { var w = W(k); if (w && w.shot) fn(w.shot, w); }
    function critIf(k, tok) { var w = W(k); if (w) w.mechCritIf = tok; }
    function critMul(k, m) { all(k, function (s) { if (!s.critMul || s.critMul < 1.02) s.critMul = m; }); }
    function effect(k, eff) { all(k, function (s) { s.effect = eff; }); }
    var w;
    if ((w = W("exp_light_2"))) { w.mechCritSelf = function (p, run) { return (p.noHurtT || 0) < 8 || (run.curse || 0) > 0; }; critMul("exp_light_2", 1.77); }
    if ((w = W("exp_light_5"))) { w.mechTick = function (p, run) { run.curse = Math.max(run.curse || 0, 1); }; }
    if ((w = W("exp_light_6"))) { critIf("exp_light_6", "bleedOrPoison"); critMul("exp_light_6", 2.04); }
    if ((w = W("exp_light_7"))) { w.mechDmgMul = function (p, run) { return (run.swift || 0) > 0 ? 1.5 : 1; }; }
    if ((w = W("exp_light_8"))) { critIf("exp_light_8", "bossOrElite"); critMul("exp_light_8", 3.66); }
    if ((w = W("exp_light_15"))) { critIf("exp_light_15", "lowHp40"); critMul("exp_light_15", 1.75); }
    if ((w = W("exp_light_17"))) { effect("exp_light_17", { type: "oil", dur: 20 }); critIf("exp_light_17", "burning"); }
    if ((w = W("exp_light_18"))) { w.mechCritSelf = function (p, run) { return run.hp <= maxHp(run) * 0.5; }; critMul("exp_light_18", 2.08); }
    if ((w = W("exp_light_3"))) { effect("exp_light_3", { type: "bleed", dps: 3.5, dur: 12 }); }
    if ((w = W("exp_light_24"))) {
      effect("exp_light_24", { type: "poison", dps: 4, dur: 15 });
      critIf("exp_light_24", "poisonStacks"); critMul("exp_light_24", 1.75);
      w.mechAfterHit = function (p, run, room, ww, idx, hits) {
        if (!hits) return;
        var near = null, bd = 260, pcx = p.x + p.w / 2;
        for (var i = 0; i < room.enemies.length; i++) { var e = room.enemies[i]; if (e.dead) continue; var d = Math.abs(e.x + e.w / 2 - pcx); if (d < bd) { bd = d; near = e; } }
        if (near) { var nx = near.x + (near.x + near.w / 2 >= pcx ? -p.w - 4 : near.w + 4); p.x = clamp(nx, 12, room.worldW - 12 - p.w); var gy = groundOr(room, p.x + p.w / 2); if (gy != null) p.y = gy - p.h; }
      };
    }
    if ((w = W("exp_light_29"))) { all("exp_light_29", function (s, i) { if (i >= 1) s.alwaysCrit = true; }); }
    if ((w = W("exp_light_16"))) {
      var ww16 = W("exp_light_16"); ww16.breaksGuard = true;
      all("exp_light_16", function (s, i) { if (i < 2) s.pull = 60; else { s.alwaysCrit = true; s.knock = 260; } });
    }
    if ((w = W("exp_light_10"))) {
      effect("exp_light_10", { type: "root", dur: 2 });
      w.mechAfterHit = function (p, run, room, ww, idx, hits) {
        if (!hits) return;
        var gy = groundOr(room, p.x + p.w / 2);
        spawnShock(p.x + p.w / 2 - 10, -1, 220, 8, gy); spawnShock(p.x + p.w / 2 + 10, 1, 220, 8, gy);
      };
    }
    if ((w = W("exp_light_34"))) { w.mechCritSelf = function (p) { return (p.goldPickT || 0) > 0; }; critMul("exp_light_34", 1.75); }
    if ((w = W("exp_heavy_35"))) {
      w.mechCritSelf = function (p, run) { return run.gold > 12000; }; critMul("exp_heavy_35", 1.75);
      w.mechOnKill = function (e, p, run) { run.gold += run.gold > 12000 ? 15 : 10; p.goldPickT = 3; updateHud(true); };
    }
    if ((w = W("exp_heavy_45"))) { critIf("exp_heavy_45", "burning"); w.breaksGuard = true; critMul("exp_heavy_45", 1.75); }
    if ((w = W("exp_heavy_48"))) {
      critIf("exp_heavy_48", "lowHp50"); critMul("exp_heavy_48", 1.75);
      w.mechAfterHit = function (p, run, room, ww, idx, hits, targets, preHp) {
        if (!hits) return;
        for (var i = 0; i < preHp.length; i++) if (preHp[i] > 0.5) { run.curse = (run.curse || 0) + 1; updateHud(true); break; }
      };
    }
    if ((w = W("exp_heavy_36"))) { critIf("exp_heavy_36", "front"); }
    if ((w = W("exp_ranged_72"))) { all("exp_ranged_72", function (s, i) { if (i >= 2) s.alwaysCrit = true; }); }
    if ((w = W("exp_ranged_78"))) { shot("exp_ranged_78", function (sh) { sh.effect = { type: "bleed", dps: 25, dur: 3 }; sh.critIf = "bleedOrPoison"; }); }
    if ((w = W("exp_ranged_85"))) { shot("exp_ranged_85", function (sh) { sh.effect = { type: "chill", dur: 3, mul: 0.6 }; sh.critIf = "wetOrOiled"; }); }
    if ((w = W("exp_ranged_86"))) { shot("exp_ranged_86", function (sh) { sh.critIf = "oiled"; sh.explode = true; sh.explodeR = sh.explodeR || 48; sh.effect = { type: "burn", dps: 9, dur: 2 }; }); }
    if ((w = W("exp_ranged_92"))) {
      w.mechBeforeAttack = function (p, run, idx) {
        if ((run.gold || 0) < 150) { spawnFloater(p.x + p.w / 2, p.y - 10, "金币不足", "#ffd166", 9); sfx("deny"); return false; }
        run.gold -= 150; updateHud(true);
      };
      all("exp_ranged_92", function (s) { s.alwaysCrit = true; });
    }
    effect("torch", { type: "burn", dps: 15, dur: 2.7 });
    shot("knife", function (sh) { sh.effect = { type: "bleed", dps: 22, dur: 3 }; });
    shot("blowgun", function (sh) { sh.effect = { type: "poison", dps: 15, dur: 2 }; });
    // —— 特殊弹道 / 地面区域 / 召唤物批次 ——
    Object.keys(WEAPONS).forEach(function (k) { WEAPONS[k].key = k; });
    if ((w = W("torch"))) { w.mechAfterHit = function (p, run, room, ww, idx, hits, targets) { if (!hits || !targets.length) return; var t0 = targets[0]; spawnAllyZone(room, t0.x + t0.w / 2, null, { r: 26, t: 2.2, dps: 8, color: "#ff9c4a" }); }; }
    if ((w = W("exp_ranged_84"))) { shot("exp_ranged_84", function (sh) { sh.groundFire = { r: 28, t: 3, dps: 19, color: "#ff9c4a" }; sh.effect = { type: "burn", dps: 15, dur: 2 }; }); }
    if ((w = W("exp_ranged_86"))) { shot("exp_ranged_86", function (sh) { sh.critIf = "oiled"; sh.explode = true; sh.explodeR = 48; sh.groundFire = { r: 30, t: 1, dps: 24, color: "#ffb05c" }; }); }
    if ((w = W("exp_ranged_87"))) {
      w.mechNoAttack = true;
      w.mechTick = function (p, run, room, dt, ww) {
        var held = isDown("attack") && !p.attack && p.rollT <= 0 && !p.dead && p.castLock <= 0;
        if (held) {
          if (!p.sprayOn) { p.sprayOn = true; p.sprayT = 0; }
          p.sprayT += dt;
          if (p.sprayT >= 0.26) {
            p.sprayShotT = Math.max(0, (p.sprayShotT || 0) - dt);
            if (p.sprayShotT <= 0) {
              p.sprayShotT = 0.08;
              var s0 = ww.combo[0] || { dmg: 20 };
              G.run.projectiles.push({ friendly: true, kind: "spore", x: p.x + p.w / 2 + p.facing * 12, y: p.y + p.h * 0.5 - 2, vx: p.facing * 330, vy: (Math.random() - 0.5) * 40, dmg: Math.max(3, Math.round((s0.dmg || 20) * 0.45)), knock: 12, lift: 0, pierce: 0, life: 0.24, color: "#ff9c4a", hitList: [], delay: 0, gravity: 0, homing: false, effect: { type: "burn", dps: 8, dur: 1.5 }, age: 0, spin: 0, heavy: false, wkey: "exp_ranged_87" });
              if (!p.sprayGroundT || p.sprayGroundT <= 0) { p.sprayGroundT = 0.3; spawnAllyZone(room, p.x + p.w / 2 + p.facing * 70, null, { r: 24, t: 0.9, dps: 10, color: "#ff9c4a" }); }
            }
            p.sprayGroundT = Math.max(0, (p.sprayGroundT || 0) - dt);
          }
        } else if (p.sprayOn) { p.sprayOn = false; p.sprayT = 0; p.castLock = Math.max(p.castLock || 0, 0.25); }
      };
    }
    if ((w = W("exp_ranged_77"))) { shot("exp_ranged_77", function (sh) { sh.boomerang = true; sh.pierce = 50; sh.homing = false; sh.spin = true; }); }
    if ((w = W("exp_ranged_89"))) { shot("exp_ranged_89", function (sh) { sh.pellets = 5; sh.aim = true; sh.homing = true; sh.speed = 360; sh.life = 1.3; }); }
    if ((w = W("exp_ranged_93"))) {
      shot("exp_ranged_93", function (sh) { sh.pellets = 5; sh.aim = true; sh.homing = true; sh.spread = 0.55; sh.speed = 380; sh.life = 1.2; });
      w.mechProjDmg = function (pr, e, room) { var nowT = (G.run && G.run.time) || 0; if (nowT - (e.magicBowT || -99) > 1.2) e.magicBowN = 0; return Math.round(pr.dmg * (1 + Math.min(4, e.magicBowN || 0) * 0.07)); };
      w.mechOnProjHit = function (pr, e) { var nowT = (G.run && G.run.time) || 0; if (nowT - (e.magicBowT || -99) > 1.2) e.magicBowN = 0; e.magicBowT = nowT; e.magicBowN = Math.min(5, (e.magicBowN || 0) + 1); };
    }
    if ((w = W("exp_heavy_39"))) {
      w.mechOnProjHit = function (pr, e, room) {
        if (pr.meteorDone || !e || e.dead) return;
        pr.meteorDone = 1;
        var md = Math.max(4, Math.round((WEAPONS.exp_heavy_39.combo[0].dmg || 30) * 0.55));
        for (var mi = 0; mi < 2; mi++) G.run.projectiles.push({ friendly: true, kind: "spore", x: e.x + e.w / 2 + (mi ? 18 : -18), y: e.y - 30 - mi * 12, vx: (mi ? 60 : -60), vy: -160, dmg: md, knock: 30, lift: 0, pierce: 0, life: 1.0, color: "#ffe27a", hitList: [], delay: 0, gravity: 0, homing: true, alwaysCrit: true, effect: null, age: 0, spin: 0, heavy: false });
      };
    }
    if ((w = W("exp_light_26"))) {
      w.mechOnKill = function (e, p, run, room) { spawnAllyZone(room, e.x + e.w / 2, null, { r: 44, t: 0.6, delay: 0.55, once: true, dmg: 160, color: "#e0e0e0", knock: 110, alwaysCrit: false, propagate: (WEAPONS.exp_light_26.affixHas("连锁末日") ? 1 : 0) }); };
    }
    if ((w = W("exp_ranged_79"))) {
      w.mechTick = function (p, run, room, dt) { if (p.axeT > 0) p.axeT = Math.max(0, p.axeT - dt); if (p.axeT <= 0) p.axeStick = null; };
      w.mechBeforeAttack = function (p, run, room) {
        if (p.axeStick && p.axeT > 0) {
          var ax = p.axeStick.x, ay = p.axeStick.y;
          room.enemies.slice().forEach(function (e) { if (!e.dead && dist(ax, ay, e.x + e.w / 2, e.y + e.h / 2) <= 44 + Math.max(e.w, e.h) * 0.4) hitEnemy(e, 80, { kind: "ranged", knock: 90, srcX: ax, srcY: ay, color: "#ffd166" }); });
          spawnParticles(ax, ay, 12, { color: "#ffd166", speed: 160, life: 0.35, gravity: 80 });
          p.axeStick = null; p.axeT = 0; return false;
        }
        return true;
      };
      w.mechOnProjHit = function (pr, e, room, p) { if (p && pr.axeDone) return; if (p) { pr.axeDone = 1; p.axeStick = { x: e.x + e.w / 2, y: e.y + e.h / 2 }; p.axeT = 3; } };
      shot("exp_ranged_79", function (sh) { sh.root = 1.5; sh.aim = true; sh.speed = 420; sh.life = 1.1; });
    }
    if ((w = W("exp_ranged_80"))) {
      w.mechTick = function (p, run, room, dt) { if (p.spearT > 0) p.spearT = Math.max(0, p.spearT - dt); if (p.spearT <= 0) p.spearStick = null; };
      w.mechBeforeAttack = function (p, run, room) {
        if (p.spearStick && p.spearT > 0) {
          var sx = p.spearStick.x, sy = p.spearStick.y;
          var nx = clamp(sx - p.w / 2, 12, room.worldW - 12 - p.w), gy = groundOr(room, nx + p.w / 2);
          if (gy != null) { p.x = nx; p.y = gy - p.h; }
          spawnParticles(sx, sy, 12, { color: "#9fd7ff", speed: 170, life: 0.3, gravity: 120 });
          p.spearStick = null; p.spearT = 0; return false;
        }
        return true;
      };
      w.mechOnProjHit = function (pr, e, room, p) { if (pr.spearDone) return; pr.spearDone = 1; if (p) { p.spearStick = { x: e.x + e.w / 2, y: e.y + e.h / 2 }; p.spearT = 4; } };
      shot("exp_ranged_80", function (sh) { sh.pierce = 9; sh.knock = 180; sh.speed = 460; sh.life = 1.3; });
    }
    if ((w = W("exp_ranged_91"))) {
      shot("exp_ranged_91", function (sh) { sh.pull = 70; sh.big = true; sh.pierce = 1; sh.knock = 120; sh.critIf = "bossOrElite"; });
      w.mechOnProjHit = function (pr, e, room, p) {
        if (!e || e.dead) return;
        var nearWall = e.x <= 44 || e.x + e.w >= room.worldW - 44;
        var nearFoe = false;
        for (var i = 0; i < room.enemies.length; i++) { var o = room.enemies[i]; if (o === e || o.dead) continue; if (Math.abs((o.x + o.w / 2) - (e.x + e.w / 2)) <= 30 && Math.abs((o.y + o.h / 2) - (e.y + e.h / 2)) <= 34) { nearFoe = true; break; } }
        if (nearWall || nearFoe) {
          hitEnemy(e, Math.max(1, Math.round((pr.dmg || 20) * 0.9)), { kind: "ranged", alwaysCrit: true, knock: 30, srcX: pr.x, srcY: pr.y, color: "#ffd166" });
          if (!e.dead) applyStatus(e, { type: "stun", dur: 1.0 });
          spawnFloater(e.x + e.w / 2, e.y - 12, "撞墙暴击!", "#ffd166", 8);
        }
      };
    }
    if ((w = W("exp_ranged_73"))) { w.auto = true; shot("exp_ranged_73", function (sh) { sh.pierce = 9; sh.critAfterFirst = true; sh.speed = 520; sh.life = 0.9; sh.knock = 10; }); }
    function wrapAfter(k, fn) { var ww = WEAPONS[k]; if (!ww) return; var old = ww.mechAfterHit; ww.mechAfterHit = function () { if (old) old.apply(null, arguments); fn.apply(null, arguments); }; }
    if ((w = W("exp_ranged_68"))) {
      wrapAfter("exp_ranged_68", function (p, run, room, ww, idx, hits) {
        if (!hits || idx !== ww.combo.length - 1) return;
        var s68 = ww.combo[idx] || ww.combo[0];
        G.run.projectiles.push({ friendly: true, kind: "spore", x: p.x + p.w / 2 + p.facing * 10, y: p.y + p.h * 0.5, vx: p.facing * 300, vy: -20, dmg: Math.max(4, Math.round((s68.dmg || 20) * 0.7)), knock: 20, lift: 0, pierce: 0, life: 1.2, color: "#b6ffd0", hitList: [], delay: 0, gravity: 0, homing: true, effect: null, age: 0, spin: 0, heavy: false, wkey: "exp_ranged_68" });
      });
    }
    if ((w = W("exp_heavy_45"))) {
      w.affixVampRoot = true;
      wrapAfter("exp_heavy_45", function (p, run, room, ww, idx, hits, targets) { if (!hits || !targets) return; targets.forEach(function (e) { if (!e.dead) { e.rootT = Math.max(e.rootT || 0, 1.2); e.stunT = Math.max(e.stunT || 0, 1.2); } }); });
    }
    if ((w = W("exp_light_29"))) {
      wrapAfter("exp_light_29", function (p, run, room, ww, idx, hits) { if (hits && idx >= 1) p.whirlT = Math.min(8, Math.max((p.whirlT || 0), 0.9)); });
    }
    if ((w = W("exp_ranged_70"))) {
      w.mechOnKill = function (e, p, run) { run.ammo = run.ammo || {}; var mx = ammoMaxFor(w); if ((run.ammo.exp_ranged_70 == null ? mx : run.ammo.exp_ranged_70) < mx) run.ammo.exp_ranged_70 = (run.ammo.exp_ranged_70 == null ? mx : run.ammo.exp_ranged_70) + 1; };
    }
    if ((w = W("exp_ranged_82"))) {
      w.mechCharge = { min: 0.3, perfect: 0.44 };
      w.mechTick = function (p, run, room, dt) {
        var held = isDown("attack") && !p.attack && p.rollT <= 0 && !p.dead && p.castLock <= 0 && p.offCd <= 0;
        if (held) { p.chargeT = (p.chargeT || 0) + dt; }
        else if ((p.chargeT || 0) > 0) {
          var ct = p.chargeT; p.chargeT = 0;
          if (ct >= 0.3) {
            p.chargeRelease = true; p.chargeCrit = (ct <= 0.44);
            if (p.chargeCrit) spawnFloater(p.x + p.w / 2, p.y - 12, "完美蓄力!", "#ffe27a", 9);
            buf.attack = 0.3;
          }
        }
      };
    }
    if ((w = W("exp_ranged_94"))) {
      w.mechTick = function (p, run, room, dt, ww) {
        if (!ww._baseHit) ww._baseHit = JSON.parse(JSON.stringify(ww.combo[0]));
        var lost = 1 - clamp(run.hp / maxHp(run), 0, 1);
        var n = clamp(Math.floor(lost * 10) + 1, 1, 7);
        if (ww.combo.length !== n) {
          var nc = [];
          for (var i = 0; i < n; i++) { var c = JSON.parse(JSON.stringify(ww._baseHit)); if (i >= 2) c.alwaysCrit = true; nc.push(c); }
          ww.combo = nc;
        } else if (n > 2) { for (var j = 2; j < ww.combo.length; j++) ww.combo[j].alwaysCrit = true; }
      };
    }
    if ((w = W("exp_ranged_95"))) {
      shot("exp_ranged_95", function (sh) { sh.stun = 0.8; });
      w.mechBeforeAttack = function (p, run) {
        if ((p.throwAmmo || 0) <= 0) { spawnFloater(p.x + p.w / 2, p.y - 10, "无弹药", "#ffd166", 9); sfx("deny"); return false; }
        p.throwAmmo = Math.max(0, (p.throwAmmo || 0) - 1);
        return true;
      };
      w.mechOnKill = function (e, p) { p.throwAmmo = Math.min(4, (p.throwAmmo || 0) + 1); };
    }
    if ((w = W("toothpick"))) {
      w.mechBeforeAttack = function (p) { if ((p.toothBreakT || 0) > 0) { spawnFloater(p.x + p.w / 2, p.y - 10, "折断中", "#ffd166", 9); sfx("deny"); return false; } return true; };
      w.mechAfterHit = function (p, run, room, ww, idx, hits) { if (hits) p.toothBreakT = 6; };
      w.mechTick = function (p, run, room, dt) { if (p.toothBreakT > 0) p.toothBreakT = Math.max(0, p.toothBreakT - dt); };
    }
    if ((w = W("icebow"))) { shot("icebow", function (sh) { sh.freeze = 1.2; }); }
    if ((w = W("exp_ranged_75"))) { shot("exp_ranged_75", function (sh) { sh.freeze = 1.2; }); }
  })();

  var WEAPON_AFFIXES = {"balanced":["暴击加速"],"assassin":["超级暴击"],"torch":["双倍层数"],"katana":["Deflect Bullets"],"spear":["暴击加速"],"rapier":["暴击加速"],"skewer":["超级背刺"],"whip":["超级暴击"],"vorpan":["命中点燃"],"fans":["命中流血"],"broadsword":["击杀护盾"],"shovel":["更佳秘密"],"nutcracker":["死亡定身"],"lance":["Quad Damage Free and Ignore Global Shield"],"flawless":["几乎完美"],"ovenaxe":["末段连击"],"wrecking":["速度球"],"shark":["三倍弹幕"],"reaper":["连锁幽灵"],"toothpick":["Heavy Stun","Rebuild on Kill"],"quickbow":["神射手"],"marksman":["重击眩晕"],"icebow":["强力冰冻"],"heavycross":["Super Pierce","Global Shield on Use"],"repeater":["Super Pierce","Pierce"],"explosive":["Super Pierce","Death Freeze"],"knife":["流血传播"],"blowgun":["命中毒云"],"lightning":["使用护盾"],"cards":["随机效果"],"exp_light_2":["毒肤范围"],"exp_light_3":["双倍层数"],"exp_light_4":["暴击加速"],"exp_light_5":["真邪恶"],"exp_light_6":["超级背刺"],"exp_light_7":["击杀加速"],"exp_light_8":["弑神者"],"exp_light_9":["火焰弹"],"exp_light_10":["死亡定身"],"exp_light_11":["超级背刺"],"exp_light_12":["超级击退"],"exp_light_13":["暴击加速"],"exp_light_14":["超级击退"],"exp_light_15":["你已经死了"],"exp_light_16":["网斗士"],"exp_light_17":["击杀涂油"],"exp_light_18":["半血治疗"],"exp_light_20":["命中中毒"],"exp_light_22":["命中点燃"],"exp_light_23":["超级背刺"],"exp_light_24":["双倍层数"],"exp_light_25":["Frost Shield"],"exp_light_26":["连锁末日"],"exp_light_27":["末段连击"],"exp_light_28":["Death Worm"],"exp_light_29":["旋风"],"exp_light_30":["暴击加速"],"exp_light_31":["命中流血"],"exp_light_32":["撕裂者"],"exp_light_33":["超级斩击"],"exp_light_34":["金币雨"],"exp_heavy_35":["富可敌国"],"exp_heavy_36":["命中点燃"],"exp_heavy_37":["血腥暴力"],"exp_heavy_38":["旋转制胜"],"exp_heavy_39":["双倍弹幕"],"exp_heavy_40":["Full Set"],"exp_heavy_41":["反击子弹"],"exp_heavy_42":["双倍弹幕"],"exp_heavy_43":["Super On Crit"],"exp_heavy_44":["Longer window","Mega Crit"],"exp_heavy_45":["on Hit"],"exp_heavy_46":["斩斩斩"],"exp_heavy_47":["恶魔连击"],"exp_heavy_48":["超级暴击"],"exp_heavy_50":["反击"],"exp_heavy_51":["延长眩晕"],"exp_heavy_52":["惩罚连击"],"exp_heavy_53":["超级击退"],"exp_heavy_54":["镜面涂层"],"exp_heavy_55":["蓄力冲刺"],"exp_heavy_56":["双倍层数"],"exp_heavy_57":["金币增伤"],"exp_heavy_58":["超级暴击"],"exp_heavy_59":["Stun Shield"],"exp_heavy_60":["Frost Shield"],"exp_heavy_61":["Poison Shield"],"exp_heavy_62":["强力冰冻"],"exp_heavy_63":["Full Set"],"exp_ranged_68":["Fire on Hit","Fire Bullet"],"exp_ranged_69":["Mega Crit","Double Stack"],"exp_ranged_71":["双倍弹幕"],"exp_ranged_72":["莫比乌斯弦"],"exp_ranged_73":["毒弹"],"exp_ranged_74":["命中流血"],"exp_ranged_75":["Strong Ice","Death Freeze"],"exp_ranged_77":["少量额外弹药"],"exp_ranged_78":["流血传播"],"exp_ranged_79":["少量额外弹药"],"exp_ranged_80":["火焰弹"],"exp_ranged_81":["超级穿透"],"exp_ranged_82":["超级暴击"],"exp_ranged_83":["超级背刺"],"exp_ranged_84":["双倍层数"],"exp_ranged_85":["弹跳"],"exp_ranged_86":["火焰吸取"],"exp_ranged_87":["使用护盾"],"exp_ranged_88":["强力冰冻"],"exp_ranged_89":["超级穿透"],"exp_ranged_90":["三倍弹幕"],"exp_ranged_91":["火焰弹"],"exp_ranged_92":["付费取胜"],"exp_ranged_93":["双倍弹幕"],"exp_ranged_94":["暴击过量护盾"],"exp_ranged_95":["深口袋"],"exp_ranged_96":["少量额外弹药"],"exp_ranged_97":["少量额外弹药"],"exp_ranged_98":["双倍弹幕"],"exp_ranged_99":["不稳定头颅"],"exp_ranged_100":["使用护盾"],"exp_heavy_65":["Heavy Stun","Rebuild on Kill"],"exp_heavy_66":["Mega Crit","Double Stack"],"exp_heavy_67":["Longer window","Mega Crit"]};
  /* 固定传奇词缀：从 weapons.csv「固定传奇词缀」逐件读取并接入原型机制 */
  (function () {
    function hasAny(w, list) { if (!w || !w.affixes) return false; for (var i = 0; i < list.length; i++) if (w.affixes.indexOf(list[i]) >= 0) return true; return false; }
    function wrapAfter(w, fn) { var old = w.mechAfterHit; w.mechAfterHit = function () { if (old) old.apply(null, arguments); fn.apply(null, arguments); }; }
    function wrapProj(w, fn) { var old = w.mechOnProjHit; w.mechOnProjHit = function () { if (old) old.apply(null, arguments); fn.apply(null, arguments); }; }
    Object.keys(WEAPONS).forEach(function (k) {
      var w = WEAPONS[k]; if (!w) return;
      w.affixes = (WEAPON_AFFIXES[k] || []).slice();
      w.affixHas = function (n) { return this.affixes.indexOf(n) >= 0; };
      var FIXON = { vorpan: "命中点燃", fans: "命中流血", blowgun: "命中毒云", exp_light_20: "命中中毒", exp_light_22: "命中点燃", exp_light_31: "命中流血", exp_heavy_36: "命中点燃", exp_ranged_74: "命中流血" };
      if (w.affixHas("on Hit")) {
        w.affixes = w.affixes.filter(function (n) { return n !== "on Hit"; });
        if (k === "exp_heavy_45") w.affixes.push("命中定身");
        if (FIXON[k] && w.affixes.indexOf(FIXON[k]) < 0) w.affixes.push(FIXON[k]);
      }
      if (k === "exp_heavy_45") { w.affixBarrierRoot = true; }
      if (k === "exp_heavy_43") { w.affixBarrierStun = true; }
    });
    Object.keys(WEAPONS).forEach(function (k) {
      var w = WEAPONS[k]; if (!w.affixes.length) return;
      if (hasAny(w, ["超级暴击", "Mega Crit"])) {
        (w.combo || []).forEach(function (s) { s.critMul = (s.critMul && s.critMul > 1.01 ? s.critMul : 2) * 1.5; });
        if (w.shot) w.shot.critMul = ((w.shot.critMul || w.combo[0].critMul || 2)) * 1.5;
      }
      if (hasAny(w, ["双倍层数", "Double Stack"])) {
        var dbl = function (eff) { if (eff && (eff.type === "burn" || eff.type === "bleed" || eff.type === "poison")) return { type: eff.type, dps: (eff.dps || 2) * 2, dur: eff.dur || 2 }; return eff; };
        (w.combo || []).forEach(function (s) { if (s.effect) s.effect = dbl(s.effect); });
        if (w.shot && w.shot.effect) w.shot.effect = dbl(w.shot.effect);
      }
      if (hasAny(w, ["命中点燃", "Fire on Hit"])) { (w.combo || []).forEach(function (s) { if (!s.effect) s.effect = { type: "burn", dps: 8, dur: 2.5 }; }); if (w.shot && !w.shot.effect) w.shot.effect = { type: "burn", dps: 8, dur: 2.5 }; }
      if (hasAny(w, ["命中流血", "Bleed on Hit"])) { (w.combo || []).forEach(function (s) { if (!s.effect) s.effect = { type: "bleed", dps: 12, dur: 2.5 }; }); if (w.shot && !w.shot.effect) w.shot.effect = { type: "bleed", dps: 12, dur: 2.5 }; }
      if (hasAny(w, ["命中中毒", "Poison on Hit"])) { (w.combo || []).forEach(function (s) { if (!s.effect) s.effect = { type: "poison", dps: 9, dur: 2.5 }; }); if (w.shot && !w.shot.effect) w.shot.effect = { type: "poison", dps: 9, dur: 2.5 }; }
      if (hasAny(w, ["超级背刺", "Super Back Damage"])) w.affixBackBonus = 1.75;
      if (hasAny(w, ["超级击退", "Super Bump"])) { (w.combo || []).forEach(function (s) { s.knock = Math.round((s.knock || 0) * 1.6); }); if (w.shot) w.shot.knock = Math.round((w.shot.knock || 0) * 1.6); w.affixBump = 1.6; }
      if (hasAny(w, ["重击眩晕", "Heavy Stun"])) wrapAfter(w, function (p, run, room, ww, idx, hits, targets) { if (!hits || !targets) return; targets.forEach(function (e) { if (!e.dead) e.stunT = Math.max(e.stunT || 0, 1.2); }); });
      if (hasAny(w, ["延长眩晕", "Long Stun"])) w.affixStunMul = 1.5;
      if (hasAny(w, ["金币增伤", "Gold Damage Buff"])) w.affixGoldDmg = true;
      if (hasAny(w, ["Quad Damage Free and Ignore Global Shield", "真邪恶"])) { w.affixQuad = true; w.breaksGuard = true; }
      if (hasAny(w, ["反击", "Counter Attack"])) w.affixCounter = true;
      if (hasAny(w, ["暴击加速", "Run Speed on Crit", "Run Speed On Crit"])) w.affixRunCrit = true;
      if (hasAny(w, ["击杀加速", "Run Speed on Kill"])) w.affixRunKill = true;
      if (hasAny(w, ["击杀护盾", "Global Shield on Kill"])) w.affixShieldKill = true;
      if (hasAny(w, ["使用护盾", "Global Shield on Use", "Global Shield On Use"])) w.affixShieldUse = true;
      if (hasAny(w, ["暴击过量护盾", "Overshield On Crit"])) w.affixShieldCrit = true;
      if (hasAny(w, ["流血传播", "Bleed Propagation"])) w.affixBleedProp = true;
      if (hasAny(w, ["命中毒云", "Poison Cloud on Hit"])) wrapProj(w, function (pr, e, room) { if (e && !e.dead) spawnAllyZone(room, e.x + e.w / 2, null, { r: 26, t: 2.0, dps: 6, color: "#b6ff7a" }); });
      if (hasAny(w, ["随机效果", "Random Effect"])) wrapProj(w, function (pr, e) { if (!e || e.dead) return; var pool = [{ type: "burn", dps: 8, dur: 2.5 }, { type: "bleed", dps: 8, dur: 2.5 }, { type: "poison", dps: 7, dur: 2.5 }, { type: "chill", dur: 2, mul: 0.6 }]; applyStatus(e, pool[Math.floor(Math.random() * pool.length)]); });
      if (hasAny(w, ["强力冰冻", "Strong Ice"])) { wrapAfter(w, function (p, run, room, ww, idx, hits, targets) { if (hits && targets) targets.forEach(function (e) { if (!e.dead) e.strongIceT = 1; }); }); wrapProj(w, function (pr, e) { if (e && !e.dead) e.strongIceT = 1; }); }
      if (hasAny(w, ["火焰弹", "Fire Bullet"])) { if (w.shot && !w.shot.groundFire) w.shot.groundFire = { r: 20, t: 1.5, dps: 8, color: "#ff9c4a" }; }
      if (hasAny(w, ["付费取胜", "Pay to Win"])) { if (w.shot) w.shot.pierce = 99; var ok0 = w.mechOnKill; w.mechOnKill = function (e, p, run) { if (ok0) ok0.apply(null, arguments); run.gold += 150; p.goldPickT = 3; updateHud(true); }; }
      if (hasAny(w, ["半血治疗", "Heal Mid Life"])) wrapAfter(w, function (p, run, room, ww, idx, hits) { if (!hits) return; var max = maxHp(run); if (run.hp < max * 0.5) run.hp = Math.min(max * 0.5, run.hp + Math.max(1, Math.round(max * 0.01))); });
      if (hasAny(w, ["撕裂者", "Lacerator"])) { if (w.combo.length > 1) w.combo = [w.combo[0]]; }
      if (hasAny(w, ["末段连击", "Last Cycle Spam"])) { if (w.combo.length > 1) w.combo = [w.combo[w.combo.length - 1]]; }
      if (hasAny(w, ["Deflect Bullets", "反击子弹"])) w.affixDeflect = true;
      if (hasAny(w, ["超级穿透", "Super Pierce", "Pierce"])) { if (w.shot) w.shot.pierce = 99; }
      if (hasAny(w, ["双倍弹幕", "Double Bullets"])) { if (w.shot) { w.shot.pellets = (w.shot.pellets || 1) * 2; if (!w.shot.spread) w.shot.spread = 0.18; } }
      if (hasAny(w, ["三倍弹幕", "Triple Bullets"])) { if (w.shot) { w.shot.pellets = (w.shot.pellets || 1) * 3; if (!w.shot.spread) w.shot.spread = 0.3; } }
      if (hasAny(w, ["富可敌国", "Filthy Rich"])) w.affixGoldCrit = true;
      if (hasAny(w, ["金币雨", "Gold Rain"])) w.affixGoldRain = true;
      if (hasAny(w, ["血腥暴力", "Graphic Violence"])) w.affixGore = true;
      if (hasAny(w, ["死亡定身", "Death Root"])) wrapAfter(w, function (p, run, room, ww, idx, hits, targets) { if (!hits || !targets) return; targets.forEach(function (e) { if (!e.dead) return; room.enemies.forEach(function (o) { if (o !== e && !o.dead && Math.abs((o.x + o.w / 2) - (e.x + e.w / 2)) <= 70) { o.rootT = Math.max(o.rootT || 0, 2); o.stunT = Math.max(o.stunT || 0, 2); } }); }); });
      if (hasAny(w, ["恶魔连击", "Devil May Comb"])) { var oldCS = w.mechCritSelf; w.mechCritSelf = function (p, run, idx, ww) { return !p.onGround || (oldCS ? oldCS(p, run, idx, ww) : false); }; }
      if (hasAny(w, ["蓄力冲刺", "Charged Dash"])) w.affixBlockHold = true;
      if (hasAny(w, ["镜面涂层", "Mirror Coating"])) w.affixReflect = true;
      if (hasAny(w, ["Stun Shield"])) w.affixStunShield = true;
      if (hasAny(w, ["Poison Shield"])) w.affixPoisonShield = true;
      if (hasAny(w, ["Frost Shield"])) w.affixFrostShield = true;
      if (hasAny(w, ["惩罚连击", "Punish Combo"])) w.affixPunishCombo = true;
      if (hasAny(w, ["少量额外弹药", "Extra Ammo Few"])) w.affixAmmoPlus = 1;
      if (hasAny(w, ["深口袋", "Deep Pockets"])) w.affixDeepPockets = true;
      if (hasAny(w, ["Death Freeze"])) w.affixDeathFreeze = true;
      if (hasAny(w, ["Rebuild on Kill"])) w.affixRebuild = true;
      if (hasAny(w, ["你已经死了", "Omae Wa Mou"])) w.affixOmae = true;
      if (hasAny(w, ["斩斩斩", "Cut cut cut"])) w.affixCutCutCut = true;
      if (hasAny(w, ["几乎完美", "Almost Perfect"])) w.affixAlmostPerfect = true;
      if (hasAny(w, ["Death Worm"])) w.affixDeathWorm = true;
      if (hasAny(w, ["毒弹", "Poison Bullet"])) { var oldPB = w.mechOnProjHit; w.mechOnProjHit = function (pr, e, room) { if (oldPB) oldPB.apply(null, arguments); if (e && !e.dead) spawnAllyZone(room, e.x + e.w / 2, null, { r: 26, t: 2.2, dps: 8, color: "#b6ff7a" }); }; }
      if (hasAny(w, ["火焰吸取", "Fire Vacuum"])) { w.mechBeforeAttack = function (p, run, idx, ww) { if (idx === ww.combo.length - 1 && run.room && run.room.az) { var cnt = 0; for (var zi = run.room.az.length - 1; zi >= 0; zi--) { var z = run.room.az[zi]; if (!z.once && z.dps > 0 && Math.abs(z.x - (p.x + p.w / 2)) <= 140) { cnt++; run.room.az.splice(zi, 1); } } p.fireVacBonus = 1 + Math.min(3, cnt) * 0.15; } return true; }; var oldFA = w.mechAfterHit; w.mechAfterHit = function (p, run, room, ww, idx, hits, targets, preHp, pcx, pcy) { if (oldFA) oldFA.apply(null, arguments); p.fireVacBonus = 1; }; }
      if (hasAny(w, ["超强斩击", "Super Slice", "超级斩击"])) { (w.combo || []).forEach(function (s) { s.dmg = Math.round((s.dmg || 10) * 1.15); if (s.aw) s.aw = +(s.aw * 1.2).toFixed(2); }); }
      if (hasAny(w, ["网斗士", "Retiarus"])) { w.mechAfterHit = function (p, run, room, ww, idx, hits) { if (idx !== 0) return; var s0 = ww.combo[0] || { dmg: 10 }; for (var ri = 0; ri < 3; ri++) { var ra = (ri - 1) * 0.28; G.run.projectiles.push({ friendly: true, kind: "spore", x: p.x + p.w / 2 + p.facing * 10, y: p.y + p.h * 0.5, vx: Math.cos(ra) * 380 * p.facing, vy: -120 + Math.sin(ra) * 40, dmg: Math.max(2, Math.round((s0.dmg || 10) * 0.4)), knock: 20, lift: 0, pierce: 0, life: 0.55, color: "#cfd8dc", hitList: [], delay: 0, gravity: 300, homing: false, effect: null, age: 0, spin: 0, heavy: false, wkey: w.key }); } }; }
      if (hasAny(w, ["弑神者", "God Slayer"])) { var oldGod = w.mechAfterHit; w.mechAfterHit = function (p, run, room, ww, idx, hits) { if (oldGod) oldGod.apply(null, arguments); if (idx === 2 && hits) { p.godStacks = Math.min(8, (p.godStacks || 0) + 1); p.godT = 30; } }; }
      if (hasAny(w, ["Bouncy", "弹跳"])) { if (w.shot) w.shot.bounces = 2; }
      if (hasAny(w, ["毒弹", "Poison Bullet"])) { if (w.shot) w.shot.effect = { type: "poison", dps: 8, dur: 2.5 }; }
      if (w.key === "exp_heavy_42") { var oldBk = w.mechProjDmg; w.mechProjDmg = function (pr, e) { return Math.round((pr.dmg || 10) * (1 + Math.min(5, pr.bookCount || 0) * 0.15)); }; var oldHP = w.mechOnProjHit; w.mechOnProjHit = function (pr, e, room) { if (oldHP) oldHP.apply(null, arguments); pr.bookCount = Math.min(6, (pr.bookCount || 0) + 1); }; }
      if (hasAny(w, ["深口袋", "Deep Pockets"]) && w.key === "exp_ranged_95") { var oldPK = w.mechOnKill; w.mechOnKill = function (e, p) { if (oldPK) oldPK.apply(null, arguments); p.throwAmmo = 4; }; }
      if (hasAny(w, ["少量额外弹药", "Extra Ammo Few"]) && w.key === "exp_ranged_95") { w.affixAmmoMax = 5; }
      if (w.key === "exp_light_22") { w.mechCritSelf = function (p, run) { var ph = ((run.time || 0) % 0.6); return ph < 0.14 || ph > 0.46; }; }
      if (w.key === "exp_heavy_37") {
        w.mechBeforeAttack = function (p, run, idx, ww) {
          var room = run.room;
          var hasStun = false;
          for (var i = 0; i < room.enemies.length; i++) { var e = room.enemies[i]; if (e.dead) continue; if ((e.stunT || 0) > 0 || (e.rootT || 0) > 0) { var dx = (e.x + e.w / 2) - (p.x + p.w / 2); if (Math.abs(dx) <= 130 && dx * p.facing >= -20) { hasStun = true; break; } } }
          if (!hasStun) return true;
          p.attackCd = 0.21;
          var s0 = ww.combo[0] || { dmg: 20 };
          room.enemies.slice().forEach(function (e2) { if (e2.dead) return; var dx2 = (e2.x + e2.w / 2) - (p.x + p.w / 2); if (Math.abs(dx2) <= 74 && dx2 * p.facing >= -20) hitEnemy(e2, s0.dmg, { kind: "melee", alwaysCrit: true, critMul: 2, knock: 120, srcX: p.x + p.w / 2, srcY: p.y + p.h / 2, color: "#ffd166" }); });
          spawnParticles(p.x + p.w / 2 + p.facing * 26, p.y + p.h * 0.4, 8, { color: "#ffe27a", speed: 150, life: 0.24, gravity: 0 });
          sfx("swing");
          return false;
        };
      }
      if (w.key === "exp_heavy_40" || w.key === "exp_heavy_63") {
        w.mechTick = function (p, run, room, dt, ww) {
          if (run.fullSetGranted) return;
          var mate = ww.key === "exp_heavy_40" ? "exp_heavy_63" : "exp_heavy_40";
          if (run.weapon2 !== mate && WEAPONS[mate]) {
            run.weapon2 = mate; G.save.weapon2 = mate; loadWeaponAtlas(mate); writeSave();
            run.fullSetGranted = true; addToast("Full Set：已获得 " + WEAPONS[mate].name); updateHud(true);
          }
        };
      }
      if (w.affixHas("毒肤范围")) w.affixPoisonSkin = true;
      if (w.affixBarrierRoot) w.affixVampRoot = true;
      if (w.affixBarrierStun) w.affixCritStun = true;
      if (hasAny(w, ["速度球", "Speed Ball"])) { (w.combo || []).forEach(function (s) { s.hitF = Math.max(3, Math.round((s.hitF || 10) * 0.82)); s.cd = +( (s.cd || 0) * 0.8 ).toFixed(2); s.lock = +((s.lock || 0) * 0.8).toFixed(2); }); }
      if (hasAny(w, ["连锁末日", "Cascading Tomb"])) w.affixCascadingTomb = true;
      if (hasAny(w, ["莫比乌斯弦", "Mobius String"])) { w.affixMobius = true; }
      if (hasAny(w, ["不稳定头颅", "Unstable Head"])) { var w99 = WEAPONS.exp_ranged_99; if (w99 && w99.shot) w99.shot.knock = Math.round((w99.shot.knock || 40) * 1.8); }
    });
  })();

  /* 剩余原版武器机制（第 8 轮） */
  (function () {
    var WP = WEAPONS;
    function W(k) { return WP[k]; }
    function wrapAfter(k, fn) { var w = WP[k]; if (!w) return; var old = w.mechAfterHit; w.mechAfterHit = function () { if (old) old.apply(null, arguments); fn.apply(null, arguments); }; }
    function wrapProj(k, fn) { var w = WP[k]; if (!w) return; var old = w.mechOnProjHit; w.mechOnProjHit = function () { if (old) old.apply(null, arguments); fn.apply(null, arguments); }; }
    function wrapTick(k, fn) { var w = WP[k]; if (!w) return; var old = w.mechTick; w.mechTick = function () { if (old) old.apply(null, arguments); fn.apply(null, arguments); }; }
    var w;
    if ((w = W("exp_light_4"))) { if (w.combo[2]) w.combo[2].alwaysCrit = true; }
    if ((w = W("exp_light_9"))) {
      wrapAfter("exp_light_9", function (p, run, room, ww, idx, hits) {
        if (!hits) return;
        var s0 = ww.combo[idx] || ww.combo[0];
        room = run.room;
        fireSprProjectile(room, p, { spr: "smallArrow", speed: 430, life: 0.5, knock: 20, pierce: 1 }, { dmg: Math.max(4, Math.round((s0.dmg || 20) * 0.8)) }, ww, p.x + p.w / 2 + p.facing * 12, p.y + p.h * 0.5, 0, p.facing, {});
      });
    }
    if ((w = W("exp_light_11"))) { w.mechCritIf = "nearWall"; }
    if ((w = W("exp_light_12"))) {
      (w.combo || []).forEach(function (s) { s.knock = Math.round((s.knock || 200) * 1.5); s.lift = Math.min(s.lift == null ? -300 : s.lift, -300); });
      wrapAfter("exp_light_12", function (p, run, room, ww, idx, hits, targets) {
        if (!hits || !targets) return;
        targets.forEach(function (e) { if (e.dead || e._wallBumped) return; if (e.x <= 46 || e.x + e.w >= room.worldW - 46) { e._wallBumped = 1; hitEnemy(e, 90, { kind: "melee", knock: 40, srcX: p.x + p.w / 2, color: "#e6c79c" }); } });
      });
    }
    if ((w = W("exp_light_13"))) { w.mechCritIf = "windup"; if (w.combo[0] && w.combo[0].critMul < 3.09) w.combo.forEach(function (s) { s.critMul = 3.09; }); }
    if ((w = W("exp_light_14"))) {
      var n14 = (w.combo || []).length;
      wrapAfter("exp_light_14", function (p, run, room, ww, idx, hits) {
        if (idx !== ww.combo.length - 1) return;
        room = run.room;
        room.enemies.slice().forEach(function (e) { if (!e.dead && dist(p.x + p.w / 2, p.y + p.h / 2, e.x + e.w / 2, e.y + e.h / 2) <= 46 + Math.max(e.w, e.h) * 0.4) hitEnemy(e, 200, { kind: "melee", knock: 160, srcX: p.x + p.w / 2, srcY: p.y + p.h / 2, color: "#ffd166" }); });
        spawnParticles(p.x + p.w / 2, p.y + p.h / 2, 14, { color: "#ffd166", speed: 190, life: 0.35, gravity: 0 });
      });
    }
    if ((w = W("exp_light_20"))) {
      w.breaksGuard = true;
      w.mechCritSelf = function (p) { return (p.tentacleT || 0) > 0; };
      wrapAfter("exp_light_20", function (p, run, room, ww, idx, hits, targets) {
        if (!hits || !targets) return;
        var e0 = targets[0];
        if (e0 && !e0.dead) {
          var dir = (e0.x + e0.w / 2) >= (p.x + p.w / 2) ? 1 : -1;
          var wantX = clamp(e0.x + (dir > 0 ? -p.w - 16 : e0.w + 16), 12, room.worldW - 12 - p.w);
          p.x = approach(p.x, wantX, Math.min(60, Math.abs(wantX - p.x)));
          p.tentacleT = 0.5;
        }
      });
      wrapTick("exp_light_20", function () {});
    }
    if ((w = W("exp_light_23"))) {
      w.mechCritSelf = function (p, run) { return (run.crowbarT || 0) > 0; };
      w.mechCritIf = "bossOrElite";
    }
    if ((w = W("exp_light_25"))) {
      wrapAfter("exp_light_25", function (p, run, room, ww, idx, hits) { if (idx === 0 && hits) p.parryBuffT = Math.max(p.parryBuffT || 0, 6); });
    }
    if ((w = W("exp_light_28"))) {
      w.mechCritSelf = function (p) { return !p.onGround; };
      wrapAfter("exp_light_28", function (p, run, room, ww, idx, hits) { if (hits && !p.onGround) { p.vy = -320; p.onGround = false; } });
    }
    if ((w = W("exp_light_33"))) {
      wrapAfter("exp_light_33", function (p, run, room, ww, idx, hits) {
        var s0 = ww.combo[idx] || ww.combo[0];
        spawnAllyZone(run.room, clamp(p.x + p.w / 2 + p.facing * 46, 16, run.room.worldW - 16), null, { r: 22, t: 2.4, dps: Math.max(4, Math.round((s0.dmg || 20) * 0.35)), tick: 0.45, color: "#ffd9f0", alwaysCrit: true, knock: 40 });
      });
    }
    if ((w = W("exp_heavy_38"))) {
      if (w.combo[0]) { w.combo[0].dash = w.combo[0].dash || 70; }
      w.mechCritSelf = function (p) { return (p.kingspinT || 0) > 0; };
      wrapAfter("exp_heavy_38", function (p, run, room, ww, idx, hits) {
        if (!hits) return;
        p.onGround = false; p.vy = -260; p.kingspinT = 0.8;
        spawnParticles(p.x + p.w / 2, p.y + p.h / 2, 12, { color: "#ffd166", speed: 170, life: 0.32, gravity: 60 });
      });
    }
    if ((w = W("exp_heavy_40"))) {
      w.mechCritSelf = function (p) { return !!p.alucardCrit; };
      w.mechBeforeAttack = function (p, run, idx) {
        var near = null, bd = 130, pcx = p.x + p.w / 2;
        for (var i = 0; i < run.room.enemies.length; i++) { var e = run.room.enemies[i]; if (e.dead) continue; var d = Math.abs((e.x + e.w / 2) - pcx); if (d <= bd && d >= 12) { bd = d; near = e; } }
        if (near) {
          var dir = (near.x + near.w / 2) >= pcx ? -1 : 1;
          p.x = clamp(near.x + (dir > 0 ? near.w + 8 : -p.w - 8), 12, run.room.worldW - 12 - p.w);
          p.facing = (near.x + near.w / 2) >= (p.x + p.w / 2) ? 1 : -1;
          var gy = groundOr(run.room, p.x + p.w / 2); if (gy != null) p.y = gy - p.h;
          p.alucardCrit = true;
        }
        return true;
      };
      wrapAfter("exp_heavy_40", function (p) { p.alucardCrit = false; });
    }
    if ((w = W("exp_heavy_44")) || (w = W("exp_heavy_67")) || (w = W("exp_heavy_43"))) {
      ["exp_heavy_43", "exp_heavy_44", "exp_heavy_67"].forEach(function (kk) { var ww = WP[kk]; if (!ww) return; ww.mechCritSelf = function (p) { return (p.whipCritT || 0) > 0; }; });
    }
    if ((w = W("exp_heavy_46"))) {
      w.breaksGuard = true;
      wrapAfter("exp_heavy_46", function (p, run, room, ww, idx, hits, targets) {
        if (!hits || !targets || targets.length < 2) return;
        var killed = targets.some(function (e) { return e.dead; });
        if (!killed) return;
        targets.forEach(function (e) { if (!e.dead && e.type !== "boss" && !e.elite) hitEnemy(e, e.hp + 1, { kind: "melee", knock: 80, srcX: p.x + p.w / 2, color: "#e8f4ff" }); });
      });
    }
    if ((w = W("exp_heavy_47"))) {
      if (w.combo[0]) w.combo[0].lift = Math.min(w.combo[0].lift == null ? -420 : w.combo[0].lift, -420);
      w.mechCritIf = "airborne";
    }
    if ((w = W("exp_ranged_71"))) {
      if (w.shot) { w.shot.pellets = 3; w.shot.pelletMul = 0.34; w.shot.spread = 0.24; }
      if (w.combo[2]) { w.combo[2].dmg = Math.round((w.combo[2].dmg || 20) * 1.8); w.combo[2].alwaysCrit = true; }
    }
    if ((w = W("exp_ranged_74"))) { if (w.shot) { w.shot.critNear = 95; } }
    if ((w = W("exp_ranged_81"))) { if (w.shot) { w.shot.mark = true; w.shot.pierce = 1; } }
    if ((w = W("exp_ranged_83"))) {
      w.breaksGuard = true;
      wrapProj("exp_ranged_83", function () {});
    }
    if ((w = W("exp_ranged_88"))) { if (w.shot) { w.shot.freeze = 3; w.shot.pierce = 2; } if (w.combo[0]) w.combo[0].pre = { anim: "atk0", dur: 0.4 }; }
    if ((w = W("exp_ranged_90"))) { if (w.shot) { w.shot.explode = true; w.shot.explodeR = 44; } }
    if ((w = W("exp_ranged_96"))) { if (w.shot) { w.shot.homing = true; w.shot.bounceChains = 6; w.shot.pierce = 0; w.shot.life = 1.4; } }
    if ((w = W("exp_ranged_97"))) { if (w.shot) { w.shot.boomerang = true; w.shot.pierce = 40; w.shot.critOnReturn = true; w.shot.life = 1.6; } }
    if ((w = W("exp_ranged_98"))) { if (w.shot) { w.shot.gravity = 360; w.shot.critOnFall = true; w.shot.speed = 380; w.shot.life = 1.6; } }
    if ((w = W("exp_ranged_99"))) { if (w.shot) { w.shot.root = 1.6; w.shot.pierce = 3; w.shot.speed = 300; w.shot.life = 1.4; } }
    if ((w = W("exp_ranged_100"))) { if (w.shot) { w.shot.explode = true; w.shot.explodeR = 42; w.shot.curseOnHit = true; w.shot.gravity = 220; w.shot.speed = 330; w.shot.life = 1.4; } }
    if ((w = W("exp_ranged_90"))) { if (w.shot) { w.shot.bounceWalls = 1; } }
    if ((w = W("exp_light_30"))) {
      if (w.combo[2]) w.combo[2].alwaysCrit = true;
      wrapAfter("exp_light_30", function (p, run, room, ww, idx, hits) {
        if (idx !== 1) return;
        var s1 = ww.combo[1] || ww.combo[0];
        G.run.projectiles.push({ friendly: true, kind: "wave", x: p.x + p.w / 2 + p.facing * 46, y: p.y + p.h * 0.5, vx: p.facing * 0.001, vy: 0, dmg: Math.max(2, Math.round((s1.dmg || 20) * 0.22)), knock: 12, lift: 0, pierce: 0, life: 1.05, color: ww.color, hitList: [], delay: 0, gravity: 0, homing: false, hitEvery: 0.12, critAfter: 5, critAfterHitsFlag: true, effect: null, age: 0, spin: 0, heavy: false, wkey: ww.key });
      });
    }
    if ((w = W("exp_heavy_41"))) {
      w.mechNoAttack = true;
      w.mechTick = function (p, run, room, dt, ww) {
        var held = isDown("attack") && !p.attack && p.rollT <= 0 && !p.dead && p.castLock <= 0;
        if (!held || (p.flailCd || 0) > 0) return;
        p.flailCd = 0.18;
        var s0 = ww.combo[1] || ww.combo[0];
        room.enemies.slice().forEach(function (e) { if (!e.dead && dist(p.x + p.w / 2, p.y + p.h / 2, e.x + e.w / 2, e.y + e.h / 2) <= 50 + Math.max(e.w, e.h) * 0.4) hitEnemy(e, Math.max(3, Math.round((s0.dmg || 20) * 0.55)), { kind: "melee", alwaysCrit: true, critMul: 2, knock: 120, srcX: p.x + p.w / 2, srcY: p.y + p.h / 2, color: ww.color }); });
        spawnParticles(p.x + p.w / 2, p.y + p.h * 0.45, 10, { color: ww.color, speed: 170, life: 0.3, gravity: 0 });
        sfx("swing");
      };
    }
    if ((w = W("exp_light_25"))) { w.mechBeforeAttack = function (p, run, idx) { if (idx === 0) { p.parryT = Math.max(p.parryT || 0, 0.2); p.parryCd = 0; } return true; }; }
    if ((w = W("exp_heavy_44")) || (w = W("exp_heavy_43")) || (w = W("exp_heavy_67"))) { WP.exp_heavy_44 && WP.exp_heavy_44.mechCritSelf && (WP.exp_heavy_44.mechCritSelf = function (p) { return (p.whipCritT || 0) > 0; }); }
    if ((w = W("exp_ranged_72"))) {
      w.mechProjDmg = function (pr) { return Math.round((pr.dmg || 10) * (1 + 0.1 * Math.min(50, (player && player.mobiusStacks) || 0))); };
      wrapProj("exp_ranged_72", function (pr, e, room, p2) { var pl = p2 || player; if (pl) { pl.mobiusStacks = Math.min(50, (pl.mobiusStacks || 0) + 1); pl.mobiusT = 2; } });
    }
  })();

  var SCROLLS = [
    { id: "power", name: "赤印 · 力", tag: "BRUTALITY", color: "#ff7a6a", desc: "所有伤害 +14%。", key: "power" },
    { id: "tactics", name: "湛印 · 巧", tag: "TACTICS", color: "#7ef0ff", desc: "脉冲伤害 +12%，冷却 -7%，暴击率 +6%。", key: "tactics" },
    { id: "body", name: "翠印 · 体", tag: "SURVIVAL", color: "#8ff0b0", desc: "最大生命 +18，并回复 18 点生命。", key: "body" },
    { id: "swift", name: "风印 · 迅", tag: "TEMPO", color: "#b9ffe6", desc: "移动速度 +6%，翻滚冷却 -15%。", key: "swift" }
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
    gravity: { name: "超重场", short: "超重", color: "#c18cff" },
    crush: { name: "琥珀压顶", short: "压顶", color: "#ffc05a" },
    frost: { name: "霜潮", short: "霜潮", color: "#c9f5ff" },
    wind: { name: "蚀风", short: "蚀风", color: "#a9e7c2" },
    void: { name: "虚引", short: "虚引", color: "#9e8cff" },
    blight: { name: "腐池", short: "腐池", color: "#b8d957" }
  };

  // 武器伤害改用资料包原值后，敌人血量按「资料包 Boss 血量 ÷ 现有 Boss 血量」的中位数（≈4.8）上调
  var HP_SCALE = 4.8;
  // 开发者模式可调的玩家 / 敌人成长参数（正常游玩时保持这些初值）
  var TUNE = {
    baseHp: 100, moveSpeed: 132, jumpV: 388, doubleJumpV: 352, rollSpeed: 244, rollAirSpeed: 230,
    flaskHeal: 0.36, hurtIframe: 0.85,
    enemyHpGrowth: 0.27, enemyDmgGrowth: 0.13, enemySpdGrowth: 1.5
  };
  // 难度：只影响敌人生命、伤害与 Boss 招式密度；任何一档都能直接选
  var DIFFS = [
    { name: "轻松", hp: 0.8, dmg: 0.75, tempo: 1.25, desc: "敌人更脆、伤害更低，Boss 出招更慢。" },
    { name: "标准", hp: 1, dmg: 1, tempo: 1, desc: "原版数值。" },
    { name: "硬核", hp: 1.25, dmg: 1.25, tempo: 0.85, desc: "敌人更硬更痛，Boss 出招更密。" },
    { name: "噩梦", hp: 1.55, dmg: 1.5, tempo: 0.72, desc: "留给熟悉每个 Boss 的人。" },
    { name: "炼狱", hp: 1.9, dmg: 1.8, tempo: 0.6, desc: "极限压力，Boss 几乎不休息。" }
  ];

  var ENEMY_BASE = {
    husk: { shape: "husk", w: 12, h: 18, hp: 28, dmg: 12, speed: 26, color: "#78493b", accent: "#ffb454", glow: "#ffb454" },
    guard: { shape: "knight", w: 16, h: 22, hp: 62, dmg: 16, speed: 22, color: "#3d5864", accent: "#d7edf2", glow: "#8fe6ff", block: true },
    spitter: { shape: "mushroom", w: 12, h: 18, hp: 24, dmg: 11, speed: 30, color: "#6b3aa8", accent: "#c994ff", glow: "#c994ff" },
    bat: { shape: "wasp", w: 12, h: 8, hp: 16, dmg: 10, speed: 52, color: "#6b4630", accent: "#e8b26b", glow: "#ffd166", fly: true },
    hound: { shape: "hound", w: 16, h: 12, hp: 26, dmg: 12, speed: 48, color: "#7c3a34", accent: "#ffb454", glow: "#ffb454" },
    totem: { shape: "crystal", w: 16, h: 24, hp: 46, dmg: 11, speed: 0, color: "#5c4a34", accent: "#ffd166", glow: "#ffb454" },
    wisp: { shape: "wraith", w: 12, h: 12, hp: 22, dmg: 12, speed: 38, color: "#5b3f96", accent: "#d9b6ff", glow: "#d9b6ff", fly: true },
    brute: { shape: "titan", w: 24, h: 30, hp: 96, dmg: 18, speed: 16, color: "#7a4e3c", accent: "#ffb454", glow: "#ffb454" },
    sporeling: { name: "芽孢爬虫", shape: "bug", w: 11, h: 9, hp: 20, dmg: 9, speed: 64, color: "#b86bff", accent: "#ffe7ff", ai: "swarm", atk: "claw", trait: "deathBurst", minion: true },
    puffcap: { name: "毒雾喷菇", shape: "mushroom", w: 16, h: 18, hp: 30, dmg: 11, speed: 0, color: "#8ef0d2", accent: "#ff79d8", ai: "sentry", atk: "shoot", range: 185, cool: 1.7, bullet: "spore" },
    tendril: { name: "缠魂藤", shape: "tentacle", w: 12, h: 22, hp: 34, dmg: 13, speed: 34, color: "#6d57a8", accent: "#b6ffd0", ai: "stalker", atk: "hook", range: 95, cool: 1.9 },
    mycoshell: { name: "菌甲卫", shape: "shell", w: 19, h: 22, hp: 58, dmg: 15, speed: 24, color: "#4b3a82", accent: "#d7a8ff", ai: "wall", atk: "shieldBash", block: true },
    capmatron: { name: "巨伞母株", shape: "matron", w: 28, h: 34, hp: 96, dmg: 17, speed: 12, color: "#b86bff", accent: "#ffe7ff", ai: "juggernaut", atk: "summon", summon: "sporeling", cool: 3.2, trait: "deathBurst", enrage: true },
    waxguard: { name: "蜡甲兵", shape: "knight", w: 17, h: 23, hp: 54, dmg: 16, speed: 24, color: "#d9962d", accent: "#ffe9a8", ai: "wall", atk: "spin", block: true },
    dripper: { name: "滴蜡兽", shape: "blob", w: 18, h: 18, hp: 42, dmg: 14, speed: 34, color: "#ffc05a", accent: "#8d4b18", ai: "weaver", atk: "cone", range: 82, cool: 1.7, bullet: "wax" },
    stinger: { name: "蜜刺蜂", shape: "wasp", w: 13, h: 10, hp: 26, dmg: 12, speed: 74, color: "#ffd166", accent: "#2f1707", ai: "flyer", atk: "lunge", fly: true, range: 125 },
    honeykeeper: { name: "守巢者", shape: "hive", w: 26, h: 30, hp: 88, dmg: 16, speed: 18, color: "#bc7a27", accent: "#ffe9a8", ai: "orbit", atk: "burst", range: 150, cool: 2.2, bullet: "wax" },
    snowflea: { name: "雪跳蚤", shape: "flea", w: 11, h: 9, hp: 22, dmg: 10, speed: 46, color: "#c9f5ff", accent: "#86d5eb", ai: "hopper", atk: "lunge", range: 105 },
    icicle: { name: "冰锥哨", shape: "crystal", w: 14, h: 22, hp: 32, dmg: 12, speed: 0, color: "#9de6f7", accent: "#ffffff", ai: "sentry", atk: "rain", range: 190, cool: 2.4, bullet: "icicle" },
    bellwraith: { name: "霜钟魂", shape: "wraith", w: 15, h: 21, hp: 38, dmg: 13, speed: 36, color: "#a8e6ff", accent: "#ffffff", ai: "drifter", atk: "ring", range: 135, cool: 2.1, bullet: "bell", fly: true },
    rimeshield: { name: "霜盾卫", shape: "shell", w: 21, h: 24, hp: 72, dmg: 18, speed: 20, color: "#5e9fb8", accent: "#e9fcff", ai: "juggernaut", atk: "stomp", block: true, range: 120 },
    galedancer: { name: "风舞者", shape: "dancer", w: 15, h: 20, hp: 36, dmg: 13, speed: 58, color: "#a9e7c2", accent: "#e8fff4", ai: "orbit", atk: "spin", range: 98 },
    duster: { name: "尘卷怪", shape: "duster", w: 14, h: 16, hp: 28, dmg: 11, speed: 50, color: "#69b995", accent: "#d7f8e8", ai: "swarm", atk: "cone", range: 78, cool: 1.9, bullet: "gust" },
    kitehawk: { name: "纸鸢鹰", shape: "hawk", w: 20, h: 11, hp: 34, dmg: 14, speed: 82, color: "#35735b", accent: "#e8fff4", ai: "swooper", atk: "charge", fly: true, range: 145 },
    stormmonk: { name: "风僧", shape: "monk", w: 14, h: 22, hp: 46, dmg: 14, speed: 32, color: "#9de0c6", accent: "#ffe46b", ai: "skirmisher", atk: "beam", range: 190, cool: 2.5, bullet: "galeBeam" },
    slagbeast: { name: "熔渣兽", shape: "beast", w: 20, h: 16, hp: 62, dmg: 17, speed: 36, color: "#b83a3a", accent: "#ffb454", ai: "charger", atk: "charge", range: 165, trait: "deathBurst" },
    furnace: { name: "炉心守卫", shape: "furnace", w: 24, h: 28, hp: 86, dmg: 16, speed: 16, color: "#862440", accent: "#ff9c74", ai: "wall", atk: "ring", range: 130, cool: 2.5, bullet: "ember", trait: "deathBurst" },
    sparkimp: { name: "火星小鬼", shape: "imp", w: 12, h: 12, hp: 22, dmg: 10, speed: 68, color: "#ff7a3a", accent: "#fff2b0", ai: "swarm", atk: "burst", range: 130, cool: 1.8, bullet: "ember" },
    magmacannon: { name: "熔岩炮", shape: "cannon", w: 22, h: 20, hp: 58, dmg: 18, speed: 0, color: "#5d1828", accent: "#ff9c74", ai: "sentry", atk: "mortar", range: 210, cool: 2.8, bullet: "magma" },
    lotusleaper: { name: "莲叶蛙", shape: "frog", w: 16, h: 12, hp: 38, dmg: 13, speed: 44, color: "#58b89a", accent: "#ffd8f4", ai: "hopper", atk: "spin", range: 90 },
    mireeel: { name: "池鳗", shape: "eel", w: 21, h: 9, hp: 30, dmg: 14, speed: 50, color: "#1e746e", accent: "#9de6d6", ai: "ambusher", atk: "lunge", range: 115 },
    petalbomber: { name: "莲瓣妖", shape: "petal", w: 14, h: 14, hp: 28, dmg: 12, speed: 42, color: "#ff9dd8", accent: "#fff1fb", ai: "drifter", atk: "rain", range: 170, cool: 2.3, bullet: "petal", fly: true },
    pondshield: { name: "龟甲卫", shape: "turtle", w: 22, h: 18, hp: 74, dmg: 15, speed: 22, color: "#1b4449", accent: "#9de6d6", ai: "skirmisher", atk: "hook", block: true, range: 105 },
    boneknight: { name: "骸骨骑士", shape: "knight", w: 16, h: 24, hp: 50, dmg: 16, speed: 44, color: "#d9d0b4", accent: "#3f392e", ai: "chaser", atk: "combo", range: 34 },
    ribarcher: { name: "肋弓手", shape: "archer", w: 14, h: 20, hp: 32, dmg: 14, speed: 26, color: "#9c9178", accent: "#f6efd9", ai: "sentry", atk: "burst", range: 200, cool: 2.0, bullet: "boneArrow" },
    marrowhound: { name: "髓犬", shape: "hound", w: 19, h: 12, hp: 36, dmg: 13, speed: 78, color: "#625747", accent: "#f6efd9", ai: "charger", atk: "lunge", range: 140 },
    skullmancer: { name: "颅骨巫", shape: "mancer", w: 16, h: 23, hp: 46, dmg: 13, speed: 30, color: "#4c4436", accent: "#ffdca0", ai: "orbit", atk: "summon", summon: "bat", cool: 3.4, bullet: "boneOrb" },
    voidlurker: { name: "虚空潜伏者", shape: "shade", w: 14, h: 18, hp: 40, dmg: 15, speed: 48, color: "#3a2b80", accent: "#f0dcff", ai: "ambusher", atk: "claw", range: 34 },
    gazerspawn: { name: "凝视崽", shape: "eye", w: 14, h: 14, hp: 26, dmg: 14, speed: 30, color: "#8d6bff", accent: "#ffffff", ai: "drifter", atk: "beam", range: 185, cool: 2.6, bullet: "voidBeam", fly: true },
    riftstalker: { name: "裂界猎手", shape: "stalker", w: 15, h: 21, hp: 44, dmg: 15, speed: 60, color: "#2c2160", accent: "#9e8cff", ai: "flanker", atk: "charge", range: 135 },
    singularity: { name: "奇点核", shape: "orb", w: 22, h: 22, hp: 78, dmg: 16, speed: 12, color: "#0e0a1f", accent: "#e0ccff", ai: "sentry", atk: "quake", range: 125, cool: 2.8, trait: "deathBurst", fly: true },
    blighttick: { name: "腐沼蜱", shape: "bug", w: 10, h: 8, hp: 20, dmg: 10, speed: 72, color: "#7c9a37", accent: "#eaffb0", ai: "swarm", atk: "claw", trait: "deathBurst", minion: true },
    biletoad: { name: "胆汁蟾", shape: "toad", w: 20, h: 14, hp: 46, dmg: 14, speed: 34, color: "#6f8a2e", accent: "#d7f564", ai: "hopper", atk: "mortar", range: 170, cool: 2.3, bullet: "bile" },
    rotwarden: { name: "腐沼看守", shape: "warden", w: 21, h: 27, hp: 82, dmg: 18, speed: 20, color: "#404e16", accent: "#b8d957", ai: "wall", atk: "combo", block: true, range: 38, enrage: true },
    mireweaver: { name: "织沼蛛", shape: "spider", w: 20, h: 14, hp: 40, dmg: 13, speed: 52, color: "#54631d", accent: "#eaffb0", ai: "weaver", atk: "hook", range: 115 },
    plaguebearer: { name: "疫病背负者", shape: "bearer", w: 24, h: 30, hp: 96, dmg: 18, speed: 26, color: "#2d3910", accent: "#c9ff4a", ai: "charger", atk: "summon", summon: "blighttick", cool: 3.0, trait: "deathBurst", enrage: true },
    primordialsprout: { name: "原初芽体", shape: "sprout", w: 12, h: 14, hp: 26, dmg: 11, speed: 66, color: "#d3d6ff", accent: "#ffe27a", ai: "swarm", atk: "lunge", minion: true },
    starwhale: { name: "吞星灵鳐", shape: "whale", w: 30, h: 18, hp: 76, dmg: 17, speed: 28, color: "#343584", accent: "#ffe27a", ai: "flyer", atk: "beam", range: 210, cool: 2.5, bullet: "starBeam", fly: true },
    geneleaper: { name: "基因跃迁者", shape: "leaper", w: 15, h: 20, hp: 44, dmg: 15, speed: 66, color: "#8a8de0", accent: "#d3d6ff", ai: "flanker", atk: "ring", range: 120, cool: 2.2, bullet: "starOrb" },
    suncaller: { name: "日冕祭司", shape: "priest", w: 16, h: 24, hp: 52, dmg: 16, speed: 22, color: "#4646a8", accent: "#fff3c4", ai: "sentry", atk: "beam", range: 220, cool: 2.7, bullet: "sunBeam" },
    titanmaw: { name: "巨口泰坦", shape: "titan", w: 34, h: 38, hp: 130, dmg: 22, speed: 18, color: "#23245f", accent: "#ffe27a", ai: "juggernaut", atk: "quake", range: 110, cool: 2.9, trait: "deathBurst", enrage: true },
    originherald: { name: "原初先驱", shape: "herald", w: 18, h: 26, hp: 64, dmg: 17, speed: 42, color: "#6a6de0", accent: "#fff3c4", ai: "skirmisher", atk: "summon", summon: "primordialsprout", cool: 3.5, range: 145, bullet: "starOrb" }
  };

  var DEFAULT_SAVE = {
    v: 1, cells: 0, difficulty: 1,
    upgrades: { vital: 0, flask: 0, edge: 0 },
    weapon: "balanced", skillSlots: ["pulse", "nova"], wins: 0, bestDepth: 0, bestTime: 0, runs: 0, totalKills: 0
  };

  /* ---------- 存档、音效、状态 ---------- */

  function loadSave() {
    var out = JSON.parse(JSON.stringify(DEFAULT_SAVE));
    try {
      var raw = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
      if (raw && typeof raw === "object") {
        out.cells = clamp(Math.floor(Number(raw.cells) || 0), 0, 999999);
        if (WEAPONS[raw.weapon]) out.weapon = raw.weapon;
        out.skillSlots = normalizeSkillSlots(raw.skillSlots);
        if (raw.difficulty != null) out.difficulty = clamp(Math.floor(Number(raw.difficulty) || 0), 0, DIFFS.length - 1);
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
    core: [110, 165, 0.3, "sawtooth"],
    myco: [277, 415, 0.2, "triangle"],
    amber: [233, 311, 0.26, "sawtooth"],
    frostbell: [784, 1047, 0.22, "sine"],
    gale: [349, 466, 0.18, "triangle"],
    starforge: [147, 220, 0.28, "sawtooth"],
    lotus: [392, 587, 0.24, "sine"],
    bone: [185, 247, 0.26, "square"],
    void: [82, 123, 0.34, "sine"],
    blight: [208, 277, 0.24, "sawtooth"],
    genesis: [523, 784, 0.3, "triangle"]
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
      " · 跳 " + keyLabel(G.binds.jump[0]) + " · 正手 " + keyLabel(G.binds.attack[0]) +
      " · 副手 " + keyLabel(G.binds.offhand[0]) + " · 翻滚 " + keyLabel(G.binds.roll[0]) +
      " · 招架 " + keyLabel(G.binds.parry[0]) + " · 技能1 " + keyLabel(G.binds.skill[0]) +
      " · 技能2 " + keyLabel(G.binds.nova[0]) + " · 修复 " + keyLabel(G.binds.flask[0]) +
      " · 互动 " + keyLabel(G.binds.interact[0]) + " · 换武 " + keyLabel(G.binds.swap && G.binds.swap[0]);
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
        var label = actionShortLabel(act);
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
          var fixedLabel = (a.id === "left" || a.id === "right" || a.id === "down") ? "摇杆" : (a.id === "flask" ? "左手固定" : "—");
          touchCell = '<span class="cells-bind-row__fixed">' + fixedLabel + "</span>";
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
      status.textContent = G.cheat ? "开发者模式状态：已开启（无敌 / 伤害×4 / 必暴击 / 冷却缩减 / 移速提升）。按 F2 或点下方按钮打开数值面板。" : "开发者模式状态：未开启";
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
  /* ---------------- 开发者模式 ----------------
     在原有作弊开关（G.cheat）上扩展：开启时记下所有可调项的原值，面板里改的是游戏实际读取的对象；
     关闭时逐项写回原值并清掉所有开关，改动不写入存档。 */
  var DEV = { orig: null, timeScale: 1, freezeAI: false, showBoxes: false, showStats: false, fps: 60 };
  function devGroups() {
    var num = function (label, get, set, min, max, step) { return { label: label, get: get, set: set, min: min, max: max, step: step }; };
    var t = function (key, label, min, max, step) {
      return num(label, function () { return TUNE[key]; }, function (v) { TUNE[key] = v; }, min, max, step);
    };
    var v = function (label, get, set, min, max, step) { return num(label, get, set, min, max, step); };
    var groups = [];
    groups.push({ name: "玩家", rows: [
      t("baseHp", "基础生命", 1, 999, 1), t("moveSpeed", "移动速度", 20, 600, 1),
      t("jumpV", "跳跃初速", 100, 900, 1), t("doubleJumpV", "二段跳初速", 100, 900, 1),
      t("rollSpeed", "翻滚速度", 60, 700, 1), t("rollAirSpeed", "空中翻滚速度", 60, 700, 1),
      v("重力", function () { return GRAV; }, function (x) { GRAV = x; }, 100, 3000, 10),
      t("flaskHeal", "修复液回复比例", 0, 1, 0.01), t("hurtIframe", "受击无敌时间", 0, 5, 0.05),
      v("招架窗口", function () { return PARRY_WINDOW; }, function (x) { PARRY_WINDOW = x; }, 0.02, 1, 0.01),
      v("招架冷却", function () { return PARRY_CD; }, function (x) { PARRY_CD = x; }, 0.1, 5, 0.05),
      v("输入缓冲", function () { return BUFFER_TIME; }, function (x) { BUFFER_TIME = x; }, 0.05, 1, 0.01)
    ] });
    groups.push({ name: "敌人成长", rows: [
      v("生命倍率 HP_SCALE", function () { return HP_SCALE; }, function (x) { HP_SCALE = x; }, 0.1, 50, 0.1),
      t("enemyHpGrowth", "每层生命成长", 0, 2, 0.01), t("enemyDmgGrowth", "每层伤害成长", 0, 2, 0.01), t("enemySpdGrowth", "每层移速成长", 0, 20, 0.1)
    ] });
    Object.keys(ENEMY_BASE).forEach(function (k) {
      var b = ENEMY_BASE[k];
      groups.push({ name: "敌人 · " + enemyName(k), rows: [
        v("生命", function () { return b.hp; }, function (x) { b.hp = x; }, 1, 9999, 1),
        v("伤害", function () { return b.dmg; }, function (x) { b.dmg = x; }, 0, 999, 1),
        v("移速", function () { return b.speed; }, function (x) { b.speed = x; }, 0, 400, 1)
      ] });
    });
    Object.keys(BOSS_CFG).forEach(function (k) {
      var c = BOSS_CFG[k];
      var st = STAGES.find(function (s) { return s.bossVariant === k; });
      groups.push({ name: "Boss · " + ((st && st.bossName) || k), rows: [
        v("生命", function () { return c.hp; }, function (x) { c.hp = x; }, 1, 999999, 10),
        v("伤害", function () { return c.dmg; }, function (x) { c.dmg = x; }, 0, 999, 1),
        v("移速", function () { return c.speed; }, function (x) { c.speed = x; }, 0, 400, 1),
        v("召唤次数", function () { return c.summon; }, function (x) { c.summon = x; }, 0, 20, 1)
      ] });
    });
    Object.keys(WEAPONS).forEach(function (k) {
      var w = WEAPONS[k];
      var rows = w.combo.map(function (s, i) {
        return v("第 " + (i + 1) + " 段伤害", function () { return s.dmg; }, function (x) { s.dmg = x; }, 0, 99999, 1);
      });
      rows.push(v("暴击倍率", function () { return w.combo[0].critMul; }, function (x) { w.combo.forEach(function (s) { s.critMul = x; }); }, 1, 20, 0.01));
      rows.push(v("出手速度", function () { return w.combo[0].spd; }, function (x) { w.combo.forEach(function (s) { s.spd = x; }); }, 0.2, 4, 0.05));
      groups.push({ name: "武器 · " + w.name, rows: rows });
    });
    DIFFS.forEach(function (d) {
      groups.push({ name: "难度 · " + d.name, rows: [
        v("敌人生命倍率", function () { return d.hp; }, function (x) { d.hp = x; }, 0.1, 10, 0.05),
        v("敌人伤害倍率", function () { return d.dmg; }, function (x) { d.dmg = x; }, 0.1, 10, 0.05),
        v("Boss 密度倍率", function () { return d.tempo; }, function (x) { d.tempo = x; }, 0.2, 3, 0.01)
      ] });
    });
    return groups;
  }
  var DEV_ROWS = null;
  function devRows() {
    if (!DEV_ROWS) {
      DEV_ROWS = [];
      devGroups().forEach(function (g) { g.rows.forEach(function (r) { r.group = g.name; DEV_ROWS.push(r); }); });
    }
    return DEV_ROWS;
  }
  function devSnapshot() {
    DEV.orig = devRows().map(function (r) { return r.get(); });
  }
  function devRestore() {
    if (!DEV.orig) return;
    var rows = devRows();
    for (var i = 0; i < rows.length; i++) rows[i].set(DEV.orig[i]);
    DEV.orig = null;
  }
  // 场内已有的敌人 / Boss 按新数值重算（按当前生命比例保留血量），玩家生命不超过新上限
  function devApplyLive() {
    var run = G.run;
    if (!run || !run.room) return;
    var df = run.diff || DIFFS[1];
    run.room.enemies.forEach(function (e) {
      if (e.dead) return;
      var st = e.stageRef || 1;
      var max;
      if (e.type === "boss") {
        var c = BOSS_CFG[e.variant];
        if (!c) return;
        max = Math.round(c.hp * (1 + Math.max(0, st - 1) * 0.025) * df.hp);
        e.dmg = Math.max(1, Math.round(c.dmg * (1 + Math.max(0, st - 1) * 0.015) * df.dmg));
        e.speed = c.speed;
      } else {
        var b = ENEMY_BASE[e.type];
        if (!b) return;
        max = Math.max(1, Math.round(b.hp * HP_SCALE * (1 + (st - 1) * TUNE.enemyHpGrowth) * (e.elite ? 1.55 : 1) * df.hp));
        e.dmg = Math.max(1, Math.round(b.dmg * (1 + (st - 1) * TUNE.enemyDmgGrowth) * (e.elite ? 1.2 : 1) * df.dmg));
        e.speed = b.speed + st * TUNE.enemySpdGrowth + (e.elite ? 5 : 0);
      }
      e.hp = Math.max(1, Math.min(max, Math.round((e.hp / Math.max(1, e.maxHp)) * max)));
      e.maxHp = max;
    });
    var m = maxHp(run);
    if (run.hp > m) run.hp = m;
    updateHud(true);
  }
  function devSet(index, value) {
    if (!G.cheat) return false;
    var row = devRows()[index];
    if (!row || !isFinite(value)) return false;
    var v = clamp(value, row.min, row.max);
    row.set(v);
    devApplyLive();
    return true;
  }
  function devResetAll() {
    if (!G.cheat) return;
    devRestore();
    devSnapshot();
    devApplyLive();
    renderDevBody();
    addToast("已恢复默认数值");
  }
  function devTool(name, arg) {
    var run = G.run;
    if (!G.cheat || !run || !player) return;
    var room = run.room;
    if (name === "goto") {
      var stage = clamp(Math.floor(Number(arg && arg.stage)) || 1, 1, STAGES.length);
      var type = ROOM_INFO[arg && arg.type] ? arg.type : "combat";
      startRoom(stage, type);
      closePanel();
      return;
    } else if (name === "spawn-enemy") {
      if (!ENEMY_BASE[arg]) { addToast("未知敌人：" + arg); return; }
      var needE = duelSpriteSets("enemy", arg);
      if (!sprSetsReady(needE)) { waitSpriteSets(needE, function () { if (G.run === run) devTool(name, arg); }); return; }
      var sb = ENEMY_BASE[arg];
      var sx = clamp(player.x + player.facing * 110, 20, room.worldW - 40);
      sx = groundFlatX(room, sx + sb.w / 2, sb.w + 12) - sb.w / 2;
      var e = makeEnemy(arg, sx, Math.max(1, run.stage), false);
      room.enemies.push(e);
      addToast("生成 " + enemyName(arg));
      closePanel();
      return;
    } else if (name === "spawn-boss") {
      var needB = duelSpriteSets("boss", arg);
      if (!sprSetsReady(needB)) { waitSpriteSets(needB, function () { if (G.run === run) devTool(name, arg); }); return; }
      var st = DUEL_BOSS_STAGE[arg] || 5;
      var bc = BOSS_CFG[arg] || BOSS_CFG.warden;
      var bxc = groundFlatX(room, clamp(player.x + player.facing * 150 + bc.w / 2, 20, room.worldW - 60), bc.w + 24) - bc.w / 2;
      room.enemies.push(makeBoss(bxc, st));
      addToast("生成 " + ((STAGES[st - 1] || {}).bossName || arg));
      closePanel();
      return;
    } else if (name === "gold") { run.gold += 100; }
    else if (name === "cells") { run.cells += 10; }
    else if (name === "heal") { run.hp = maxHp(run); player.healFlash = 0.5; }
    else if (name === "flasks") { run.flasks = maxFlasks(); }
    else if (name === "scroll") { closePanel(); openScroll("play"); return; }
    else if (name === "clear") { room.enemies.slice().forEach(function (en) { if (!en.dead) killEnemy(en); }); }
    else if (name === "phase") {
      room.enemies.forEach(function (en) {
        if (en.type !== "boss" || en.dead) return;
        en.phase = arg;
        en.mode = "idle"; en.t = 0; en.cool = 0.2;
        addToast(en.name + " → 阶段 " + arg);
      });
    }
    updateHud(true);
  }
  function renderDevTools() {
    var wrap = $("[data-cells-dev-tools]");
    if (!wrap) return;
    var opt = function (v, label, cur) { return '<option value="' + v + '"' + (v === cur ? " selected" : "") + ">" + label + "</option>"; };
    var btn = function (label, action, extra) { return '<button type="button" class="cells-btn cells-btn--small" data-cells-action="' + action + '"' + (extra || "") + ">" + label + "</button>"; };
    var flag = function (key, label) {
      return '<label class="cells-dev-flag"><input type="checkbox" data-dev-flag="' + key + '"' + (DEV[key] ? " checked" : "") + "> " + label + "</label>";
    };
    var html = '<div class="cells-dev-row"><b>时间流速</b>' +
      [0.25, 0.5, 1, 2, 4].map(function (s) {
        return '<button type="button" class="cells-btn cells-btn--small' + (DEV.timeScale === s ? " is-active" : "") + '" data-dev-speed="' + s + '">×' + s + "</button>";
      }).join("") + "</div>";
    html += '<div class="cells-dev-row">' + flag("freezeAI", "冻结敌人 AI") + flag("showBoxes", "显示判定框") + flag("showStats", "显示帧率与实体数") + "</div>";
    html += '<div class="cells-dev-row"><b>跳关</b><select data-dev-stage aria-label="目标层">' +
      STAGES.map(function (s, i) { return opt(i + 1, "第 " + (i + 1) + " 层 " + s.name, 1); }).join("") + "</select>" +
      '<select data-dev-type aria-label="房间类型">' + Object.keys(ROOM_INFO).map(function (t) { return opt(t, ROOM_INFO[t].label, "combat"); }).join("") + "</select>" +
      btn("前往", "dev-goto") + "</div>";
    html += '<div class="cells-dev-row"><b>召唤</b><select data-dev-enemy aria-label="敌人">' +
      Object.keys(ENEMY_BASE).map(function (k) { return opt(k, enemyName(k), "husk"); }).join("") + "</select>" + btn("生成敌人", "dev-spawn-enemy") +
      '<select data-dev-boss aria-label="Boss">' + Object.keys(DUEL_BOSS_STAGE).map(function (k) { return opt(k, STAGES[DUEL_BOSS_STAGE[k] - 1].bossName, "warden"); }).join("") + "</select>" +
      btn("生成 Boss", "dev-spawn-boss") + "</div>";
    html += '<div class="cells-dev-row"><b>给予</b>' + btn("金币 +100", "dev-gold") + btn("细胞 +10", "dev-cells") + btn("满血", "dev-heal") + btn("灌满修复液", "dev-flasks") + btn("三选一卷轴", "dev-scroll") + btn("清空房间", "dev-clear") + "</div>";
    html += '<div class="cells-dev-row"><b>Boss 阶段</b>' + [1, 2, 3].map(function (n) { return btn("阶段 " + n, "dev-phase", ' data-dev-phase="' + n + '"'); }).join("") + "</div>";
    wrap.innerHTML = html;
  }
  function renderDevBody() {
    var wrap = $("[data-cells-dev-body]");
    if (!wrap) return;
    var idx = 0;
    var html = "";
    devGroups().forEach(function (g) {
      html += '<h3 class="cells-dev-group">' + g.name + "</h3>";
      g.rows.forEach(function (r) {
        html += '<label class="cells-dev-item"><span>' + r.label + '</span><input type="number" data-dev-idx="' + idx + '" value="' + r.get() + '" min="' + r.min + '" max="' + r.max + '" step="' + r.step + '"></label>';
        idx++;
      });
    });
    wrap.innerHTML = html;
  }
  function openDevPanel() {
    if (!G.cheat) { addToast("先开启开发者模式（HNYZ / DEEPSEEK）"); sfx("deny"); return false; }
    if (!G.run || !player) { addToast("先开始一局再打开开发者面板"); sfx("deny"); return false; }
    if (G.state !== "playing" && G.state !== "paused") return false;
    if (G.state === "playing") {
      if (G.pending || player.dead) return false;
      G.state = "paused";
      resetInput();
      dom.prompt.hidden = true;
    }
    renderDevTools();
    renderDevBody();
    showOverlay("dev");
    focusOverlay("cells-dev");
    sfx("ui");
    return true;
  }
  function devPick(sel, attr) {
    var el = $(sel);
    if (!el) return null;
    if (attr === "value") return el.value;
    return el.getAttribute(attr);
  }
  function toggleCheat(force) {
    var next = typeof force === "boolean" ? force : !G.cheat;
    if (next === G.cheat) return;
    G.cheat = next;
    if (next) {
      devSnapshot();
    } else {
      devRestore();
      DEV.timeScale = 1; DEV.freezeAI = false; DEV.showBoxes = false; DEV.showStats = false;
      if (G.overlay === "dev") closePanel();
    }
    addToast(G.cheat ? "开发者模式已开启 · 按 F2 打开面板" : "开发者模式已关闭 · 数值已恢复");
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
  var CELL_VIEW = { bw: 960, bh: 540, dpr: 1, scale: 2, ox: 0, oy: 0 };

  var buf = { jump: 0, attack: 0, roll: 0, skill: 0, nova: 0, offhand: 0, flask: 0, interact: 0, parry: 0, swap: 0 };
  var keys = {};
  var touch = { left: false, right: false, down: false, jump: false, attack: false, roll: false, skill: false, nova: false, offhand: false, flask: false, interact: false, parry: false, stickX: 0, stickY: 0 };
  var activeStickPointer = null;
  /* 盾牌手势：武器槽/键盘 L 按下后计时，短按松开=招架，长按=格挡（防御） */
  var SHIELD_HOLD_S = 0.25;
  var shieldPress = { main: false, offhand: false, key: false };
  var shieldLong = { main: false, offhand: false, key: false };
  var shieldHoldT = { main: 0, offhand: 0, key: 0 };
  var shieldHand = { main: null, offhand: null, key: null };
  var pendingParryHand = null;
  /* 触控移动键：浮动（全屏触点出现）/ 固定（可拖动✥保存位置），偏好存 localStorage */
  var STICK_MODE_KEY = "hnyz:cells-stick-mode:v1";
  var STICK_POS_KEY = "hnyz:cells-stick-pos:v1";
  var stickMode = "float";
  var stickPos = null;
  var stickDrag = null;
  function loadStickPrefs() {
    try {
      var m = localStorage.getItem(STICK_MODE_KEY);
      if (m === "fixed" || m === "float") stickMode = m;
      var raw = localStorage.getItem(STICK_POS_KEY);
      var p = raw ? JSON.parse(raw) : null;
      if (p && isFinite(Number(p.x)) && isFinite(Number(p.y))) stickPos = { x: clamp(Number(p.x), 0, 1), y: clamp(Number(p.y), 0, 1) };
      else stickPos = null;
    } catch (err) { stickPos = null; }
  }
  function saveStickMode(mode) {
    stickMode = mode === "fixed" ? "fixed" : "float";
    try { localStorage.setItem(STICK_MODE_KEY, stickMode); } catch (err) { /* ignore */ }
  }
  function saveStickPos(nx, ny) {
    stickPos = { x: clamp(Number(nx) || 0, 0, 1), y: clamp(Number(ny) || 0, 0, 1) };
    try { localStorage.setItem(STICK_POS_KEY, JSON.stringify({ x: +stickPos.x.toFixed(4), y: +stickPos.y.toFixed(4) })); } catch (err) { /* ignore */ }
  }
  function updateStickModeButton() {
    var el = dom && dom.stickModeBtn;
    if (!el) return;
    var fixed = stickMode === "fixed";
    el.setAttribute("aria-pressed", fixed ? "true" : "false");
    el.setAttribute("aria-label", "移动键模式：" + (fixed ? "固定移动键" : "浮动移动键") + "，点击切换");
    el.setAttribute("title", "移动键模式：" + (fixed ? "固定（拖动✥改位置）" : "浮动（屏幕任意处按下）"));
    el.textContent = fixed ? "固定" : "浮动";
    el.classList.toggle("is-active", fixed);
  }
  function applyStickPosition() {
    var pad = document.querySelector("[data-cells-stick]");
    if (!pad || !stickPos) return;
    var vw = window.innerWidth || 0, vh = window.innerHeight || 0;
    if (vw < 2 || vh < 2) return;
    var r = pad.getBoundingClientRect ? pad.getBoundingClientRect() : null;
    var hw = Math.max(20, ((r && r.width) || pad.offsetWidth || 78) / 2);
    var hh = Math.max(20, ((r && r.height) || pad.offsetHeight || 78) / 2);
    var x = clamp(stickPos.x * vw, hw + 4, Math.max(hw + 4, vw - hw - 4));
    var y = clamp(stickPos.y * vh, hh + 4, Math.max(hh + 4, vh - hh - 4));
    pad.style.left = Math.round(x) + "px";
    pad.style.top = Math.round(y) + "px";
  }
  function stickHostShown(host) {
    if (!host || !host.getBoundingClientRect) return false;
    var r = host.getBoundingClientRect();
    return !!(r && r.width > 0 && r.height > 0);
  }
  function applyStickDefault() {
    var pad = document.querySelector("[data-cells-stick]");
    var vw = window.innerWidth || 0, vh = window.innerHeight || 0;
    if (!pad || vw < 2 || vh < 2) return;
    var w = pad.offsetWidth || 78, h = pad.offsetHeight || 78;
    // 掌机区不显示时固定键仍要出现：默认贴在画面左侧偏下
    pad.style.left = Math.round(clamp(vw * 0.16, w / 2 + 8, Math.max(w / 2 + 8, vw - w / 2 - 8))) + "px";
    pad.style.top = Math.round(clamp(vh * 0.74, h / 2 + 8, Math.max(h / 2 + 8, vh - h / 2 - 8))) + "px";
  }
  function applyStickLayout() {
    var pad = document.querySelector("[data-cells-stick]");
    var knob = document.querySelector("[data-cells-stick-knob]");
    if (!pad) return;
    var fixed = stickMode === "fixed";
    pad.classList.toggle("is-fixed", fixed);
    pad.classList.remove("is-float", "is-down", "is-dragging");
    pad.style.left = "";
    pad.style.top = "";
    if (!fixed) {
      pad.classList.remove("is-custom");
      pad.classList.remove("is-free");
      if (document.body && pad.parentNode !== document.body && document.body.appendChild) document.body.appendChild(pad);
    } else if (stickPos) {
      pad.classList.add("is-custom");
      pad.classList.remove("is-free");
      if (document.body && pad.parentNode !== document.body && document.body.appendChild) document.body.appendChild(pad);
      applyStickPosition();
    } else {
      pad.classList.remove("is-custom");
      var host = document.querySelector(".cells-pad__left");
      if (host && stickHostShown(host)) {
        pad.classList.remove("is-free");
        if (host.firstChild !== pad) {
          if (host.insertBefore) host.insertBefore(pad, host.firstChild || null);
          else if (host.appendChild) host.appendChild(pad);
        }
      } else {
        // 掌机区当前不显示（非触屏设备等）：固定键直接挂在 body 上按视口定位，模式照常生效
        pad.classList.add("is-free");
        if (document.body && pad.parentNode !== document.body && document.body.appendChild) document.body.appendChild(pad);
        applyStickDefault();
      }
    }
    if (knob) knob.style.transform = "";
  }
  function setStickMode(mode, opts) {
    if (mode !== "float" && mode !== "fixed") return false;
    var changed = stickMode !== mode;
    saveStickMode(mode);
    touch.stickX = 0; touch.stickY = 0;
    activeStickPointer = null;
    stickDrag = null;
    applyStickLayout();
    updateStickModeButton();
    if (changed && !(opts && opts.silent)) addToast(mode === "fixed" ? (G.overlay ? "移动键：固定模式 · 进入游戏后显示在左侧（可拖动 ✥ 改位置）" : "移动键：固定模式（拖动右上角 ✥ 可改位置）") : "移动键：浮动模式（屏幕任意处按下拖动）");
    return true;
  }
  function toggleStickMode() { return setStickMode(stickMode === "fixed" ? "float" : "fixed"); }

  function isDown(action) {
    if (keys[action] || touch[action]) return true;
    if (action === "left") return touch.stickX < -0.28;
    if (action === "right") return touch.stickX > 0.28;
    if (action === "down") return touch.stickY > 0.55;
    return false;
  }
  function mainWeaponKey(run, p) {
    return (p && p.offhandActive && p.offhandActive.main) ? p.offhandActive.main : (run && run.weapon);
  }
  function weaponOfHand(hand) {
    var run = G.run;
    if (!run) return null;
    if (hand === "main") return WEAPONS[mainWeaponKey(run, player)] || null;
    if (hand === "offhand") return run.weapon2 ? WEAPONS[run.weapon2] || null : null;
    return null;
  }
  function handHasShield(hand) {
    var w = weaponOfHand(hand);
    return !!(w && w.shield);
  }
  function handCanBlock(hand) {
    var w = weaponOfHand(hand);
    return !!(w && w.shield && w.shield.canBlock !== false);
  }
  function pickShieldHand(needBlock) {
    var test = needBlock ? handCanBlock : handHasShield;
    if (test("main")) return "main";
    if (test("offhand")) return "offhand";
    return null;
  }
  function shieldGestureDown(kind, hand) {
    if (G.state !== "playing" || G.overlay || G.pending) return;
    if (!hand || shieldPress[kind] || !handHasShield(hand)) return;
    shieldPress[kind] = true;
    shieldLong[kind] = false;
    shieldHoldT[kind] = 0;
    shieldHand[kind] = hand;
  }
  function shieldGestureUp(kind) {
    if (!shieldPress[kind]) return;
    var wasLong = shieldLong[kind];
    var hand = shieldHand[kind];
    shieldPress[kind] = false; shieldLong[kind] = false; shieldHoldT[kind] = 0; shieldHand[kind] = null;
    if (!wasLong && hand && G.state === "playing" && handHasShield(hand)) {
      pendingParryHand = hand;
      queueAction("parry");
    }
  }
  function updateShieldHeld(dt) {
    for (var i = 0; i < 3; i++) {
      var kind = i === 0 ? "main" : (i === 1 ? "offhand" : "key");
      if (!shieldPress[kind] || shieldLong[kind]) continue;
      shieldHoldT[kind] += dt;
      var hand = shieldHand[kind];
      if (hand && handCanBlock(hand) && shieldHoldT[kind] >= SHIELD_HOLD_S) shieldLong[kind] = true;
    }
  }
  function activeBlockHand() {
    if (shieldPress.main && shieldLong.main && handCanBlock("main")) return "main";
    if (shieldPress.offhand && shieldLong.offhand && handCanBlock("offhand")) return "offhand";
    if (shieldPress.key && shieldLong.key) {
      var h = shieldHand.key;
      if (h && handCanBlock(h)) return h;
      if (handCanBlock("main")) return "main";
      if (handCanBlock("offhand")) return "offhand";
    }
    return null;
  }
  function resetShieldGestures() {
    shieldPress.main = shieldPress.offhand = shieldPress.key = false;
    shieldLong.main = shieldLong.offhand = shieldLong.key = false;
    shieldHoldT.main = shieldHoldT.offhand = shieldHoldT.key = 0;
    shieldHand.main = shieldHand.offhand = shieldHand.key = null;
    pendingParryHand = null;
  }
  function jumpHeld() { return !!(keys.jump || touch.jump); }
  function queueAction(action) {
    if (Object.prototype.hasOwnProperty.call(buf, action)) buf[action] = BUFFER_TIME;
  }
  function resetStickInput() {
    touch.stickX = 0;
    touch.stickY = 0;
    activeStickPointer = null;
    stickDrag = null;
    var pad = document.querySelector("[data-cells-stick]");
    var knob = document.querySelector("[data-cells-stick-knob]");
    if (pad) {
      pad.classList.remove("is-down", "is-float", "is-dragging");
      if (stickMode === "fixed" && stickPos) applyStickPosition();
      else if (!(stickMode === "fixed" && pad.classList.contains("is-free"))) { pad.style.left = ""; pad.style.top = ""; }
    }
    if (knob) knob.style.transform = "";
  }
  function resetInput() {
    keys = {};
    touch.left = touch.right = touch.down = touch.jump = false;
    touch.attack = touch.roll = touch.skill = touch.nova = touch.offhand = touch.flask = touch.interact = touch.parry = false;
    buf.jump = buf.attack = buf.roll = buf.skill = buf.nova = buf.offhand = buf.flask = buf.interact = buf.parry = buf.swap = 0;
    resetShieldGestures();
    resetStickInput();
    $$("[data-cells-slot], [data-cells-touch='flask']").forEach(function (b) { b.classList.remove("is-down"); });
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
    dom.weapon = $("[data-cells-hud-weapon]");
    dom.weapon2 = $("[data-cells-hud-weapon2]");
    dom.offhandHint = $("[data-cells-offhand-hint]");
    dom.weaponHint = $("[data-cells-weapon-hint]");
    dom.swapList = $("[data-cells-swap-list]");
    dom.skillBar = $("[data-cells-skillbar]");
    dom.skillText = $("[data-cells-skilltext]");
    dom.skillName = $("[data-cells-skillname]");
    dom.novaName = $("[data-cells-novaname]");
    dom.parryBar = $("[data-cells-parrybar]");
    dom.novaBar = $("[data-cells-novabar]");
    dom.novaText = $("[data-cells-novatext]");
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
    dom.rotateBtn = $("[data-cells-rotate]");
    dom.pauseBtn = $("[data-cells-pause]");
    dom.helpBtn = $('[data-cells-action="help"]');
    dom.stickModeBtn = $('[data-cells-action="stick-mode"]');
  }

  function setText(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  function showOverlay(id) {
    var target = id ? (id.indexOf("cells-") === 0 ? id : "cells-" + id) : null;
    $$(".cells-overlay").forEach(function (o) { o.hidden = o.id !== target; });
    G.overlay = id || null;
    if (document.documentElement && document.documentElement.classList) document.documentElement.classList.toggle("cells-has-overlay", !!id);
  }
  function hideOverlays() {
    $$(".cells-overlay").forEach(function (o) { o.hidden = true; });
    G.overlay = null;
    if (document.documentElement && document.documentElement.classList) document.documentElement.classList.remove("cells-has-overlay");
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

  /* ---------- 图集精灵（复刻美术包） ---------- */
  var SPR = window.CELLS_SPRITES || null;
  if (SPR && window.CELLS_WEAPON_ATLASES) Object.keys(window.CELLS_WEAPON_ATLASES).forEach(function (k) { SPR[k] = window.CELLS_WEAPON_ATLASES[k]; });
  var SPR_IMG = {};
  var SPR_READY = false;
  var SPR_TINT = document.createElement("canvas");
  SPR_TINT.width = 320;
  SPR_TINT.height = 320;
  var SPR_TINT_CTX = SPR_TINT.getContext("2d");

  /* 图集加载状态：0 未请求 / 1 加载中 / 2 就绪 / 3 失败待重试。
     绘制某套图集前必须先确认它已就绪（sprSetsReady / waitSpriteSets）：
     未就绪时不画占位图、不拿别的图集顶替；加载失败按退避自动重试，
     不再像以前那样一次失败（弱网下 SW 返回 504 等）就永久卡在“已加载”。 */
  var SPR_STATE = {};
  var SPR_TRIES = {};
  var SPR_RETRY_TIMER = {};
  var SPR_WAITERS = [];
  var SPR_PENDING = 0;
  var SPR_IMG_TIMEOUT = 12000;   // 单张图集图请求超过这么久既不成功也不失败，就按失败处理（弱网/Service Worker 挂起）
  var SPR_START_WAIT = 15000;    // 开局等图集最多等这么久，到点先进入游戏（图集后台继续重试，补齐后自动显示）
  function sprSetReady(set) {
    if (!SPR || !SPR[set]) return true; // 没有这套图集：对应实体本来就没有精灵层
    return SPR_STATE[set] === 2;
  }
  function sprSetsReady(sets) {
    for (var i = 0; i < sets.length; i++) if (!sprSetReady(sets[i])) return false;
    return true;
  }
  function flushSprWaiters() {
    for (var i = 0; i < SPR_WAITERS.length;) {
      var w = SPR_WAITERS[i];
      if (sprSetsReady(w.sets)) { SPR_WAITERS.splice(i, 1); try { w.cb(); } catch (e) { if (window.console && console.error) console.error(e); } }
      else i++;
    }
  }
  function waitSpriteSets(sets, cb) {
    var need = [];
    (sets || []).forEach(function (s) { if (s && SPR && SPR[s] && need.indexOf(s) < 0) need.push(s); });
    if (!need.length) { cb(); return; }
    if (sprSetsReady(need)) { cb(); return; }
    // 先把等待者登记上，再发起加载：图片可能同步命中（内存/测试桩）并在 loadSpriteSet 内立刻回调 flush
    SPR_WAITERS.push({ sets: need, cb: cb });
    need.forEach(function (s) { if (!sprSetReady(s)) loadSpriteSet(s); });
  }
  function loadSpriteSet(set) {
    if (!SPR || !SPR[set]) return;
    // 1 加载中 / 2 就绪 / 3 失败待重试：都不再另起一次加载（3 交给重试定时器，避免两路加载互相覆盖状态）
    if (SPR_STATE[set] === 1 || SPR_STATE[set] === 2 || SPR_STATE[set] === 3) return;
    SPR_STATE[set] = 1;
    SPR_IMG[set] = [];
    var srcs = SPR[set].imgs, total = srcs.length, done = 0, failed = false;
    if (!total) { SPR_STATE[set] = 2; if (set === "hero") SPR_READY = true; flushSprWaiters(); return; }
    SPR_PENDING += total;
    var bust = (SPR_TRIES[set] || 0) > 0;
    srcs.forEach(function (src, i) {
      var img = new Image();
      var settled = false, timer = null;
      function doneOne(ok) {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        done++;
        SPR_PENDING = Math.max(0, SPR_PENDING - 1);
        if (ok) SPR_IMG[set][i] = img;
        else failed = true;
        if (done < total) return;
        if (failed) { SPR_STATE[set] = 3; scheduleSprRetry(set); return; }
        SPR_STATE[set] = 2;
        SPR_TRIES[set] = 0;
        if (set === "hero") SPR_READY = true;
        flushSprWaiters();
      }
      img.onload = function () { doneOne(img.naturalWidth > 0); };
      img.onerror = function () { doneOne(false); };
      timer = setTimeout(function () {
        if (settled) return;
        img.onload = img.onerror = null;
        try { img.src = ""; } catch (err) { /* ignore */ }
        doneOne(false);
      }, SPR_IMG_TIMEOUT);
      // 失败过一次后带时间戳重新取图：绕过 Service Worker / 浏览器缓存里可能损坏的旧条目
      img.src = bust ? src + (src.indexOf("?") >= 0 ? "&" : "?") + "r=" + Date.now() : src;
    });
  }
  function scheduleSprRetry(set) {
    if (SPR_RETRY_TIMER[set]) return;
    var tries = SPR_TRIES[set] = (SPR_TRIES[set] || 0) + 1;
    var delay = Math.min(3000, 250 * Math.pow(2, Math.min(tries - 1, 4)));
    SPR_RETRY_TIMER[set] = setTimeout(function () {
      SPR_RETRY_TIMER[set] = 0;
      if (SPR_STATE[set] === 2 || SPR_STATE[set] === 1) return;
      SPR_IMG[set] = null;
      SPR_STATE[set] = 0;
      loadSpriteSet(set);
    }, delay);
  }
  // 打开页面只加载主角与当前武器图集；其余图集按需加载（由房间/出招前的就绪门控发起）
  function loadSprites() {
    if (!SPR) return;
    loadSpriteSet("hero");
    loadWeaponAtlas(G.save && G.save.weapon ? G.save.weapon : "balanced");
  }
  function loadWeaponAtlas(key) {
    if (!SPR || !WEAPONS[key] || !WEAPONS[key].atlas) return;
    loadSpriteSet(WEAPONS[key].atlas);
  }
  function loadEnemySprites() {
    // 兼容旧调用：不再一次性加载所有敌人/Boss 图集，改由房间/对战生成时按需加载
  }
  /* 出招需要的图集：武器自己的图集 +（有投射物的武器）proj */
  function weaponNeedsProj(w) {
    if (!w) return false;
    if (w.shot && w.shot.spr) return true;
    if (w.cards) return true;
    if (w.key === "exp_heavy_42") return true;
    for (var i = 0; i < (w.combo || []).length; i++) if (w.combo[i].shot && w.combo[i].shot.spr) return true;
    return false;
  }
  function attackSpriteSets(w) {
    var out = [];
    if (w && w.atlas && SPR && SPR[w.atlas]) out.push(w.atlas);
    if (w && weaponNeedsProj(w) && SPR && SPR.proj) out.push("proj");
    return out;
  }
  function ensureAttackSprites(w) {
    attackSpriteSets(w).forEach(function (s) { loadSpriteSet(s); });
    return sprSetsReady(attackSpriteSets(w));
  }
  /* 敌人 / Boss 图集与召唤物图集：房间首次显示前必须全部就绪 */
  function enemySprCfg(e) { return e && (e.type === "boss" ? BOSS_SPR[e.variant] : ENEMY_SPR[e.type]); }
  function enemySprSet(e) {
    var cfg = enemySprCfg(e);
    return cfg && SPR && SPR[cfg.set] ? cfg.set : null;
  }
  var SUMMON_SETS = { originherald: ["primordialsprout"], warden: ["guard"], mother: ["mireeel", "sporeling"] };
  function entitySpriteSets(e) {
    var out = [];
    var cfg = enemySprCfg(e);
    if (cfg && SPR && SPR[cfg.set]) out.push(cfg.set);
    var adds = e && (e.type === "boss" ? SUMMON_SETS[e.variant] : SUMMON_SETS[e.type]);
    if (adds) adds.forEach(function (t) { var c2 = ENEMY_SPR[t]; if (c2 && SPR && SPR[c2.set] && out.indexOf(c2.set) < 0) out.push(c2.set); });
    return out;
  }
  function preloadEnemyAtlas(e) {
    // 生成时就发起图集请求，给加载留出时间；真正显示前由房间门控确保就绪
    entitySpriteSets(e).forEach(function (s) { loadSpriteSet(s); });
  }
  function roomSpriteSets(room) {
    var out = [];
    ((room && room.enemies) || []).forEach(function (e) {
      entitySpriteSets(e).forEach(function (s) { if (out.indexOf(s) < 0) out.push(s); });
    });
    if (out.length && SPR && SPR.proj) out.push("proj");
    return out;
  }
  function sprCount(set, anim) {
    var a = SPR && SPR[set] && SPR[set].anims[anim];
    return a ? Math.floor(a.length / 7) : 0;
  }
  function sprFrame(set, anim, idx) {
    // 任何图集按需加载：第一次真正绘制某套图时才发起图片请求（敌人/Boss/武器/特效共用）
    if (SPR && SPR[set] && SPR_STATE[set] !== 2) loadSpriteSet(set);
    var a = SPR && SPR[set] && SPR[set].anims[anim];
    if (!a) return null;
    var n = Math.floor(a.length / 7);
    if (n <= 0) return null;
    var f = Math.floor(idx);
    if (!(f >= 0)) f = 0; // NaN/负索引按首帧，绝不画错帧
    if (f > n - 1) f = n - 1;
    var i = f * 7;
    var img = SPR_IMG[set] && SPR_IMG[set][a[i]];
    if (!img || !img.complete || !img.naturalWidth) return null;
    return { img: img, x: a[i + 1], y: a[i + 2], w: a[i + 3], h: a[i + 4], dx: a[i + 5], dy: a[i + 6] };
  }
  function drawSpr(set, anim, idx, ax, ay, facing, tint) {
    // 内联帧查表：每帧绘制数百次精灵时不再为每一帧分配 {img,x,y,w,h,dx,dy} 临时对象
    if (SPR && SPR[set] && SPR_STATE[set] !== 2) loadSpriteSet(set);
    var a = SPR && SPR[set] && SPR[set].anims[anim];
    if (!a) return false;
    var n = Math.floor(a.length / 7);
    if (n <= 0) return false;
    var f = Math.floor(idx);
    if (!(f >= 0)) f = 0; // NaN/负索引按首帧，绝不画错帧
    if (f > n - 1) f = n - 1;
    var i = f * 7;
    var img = SPR_IMG[set] && SPR_IMG[set][a[i]];
    if (!img || !img.complete || !img.naturalWidth) return false;
    var src = img, sx = a[i + 1], sy = a[i + 2], w = a[i + 3], h = a[i + 4], dx = a[i + 5], dy = a[i + 6];
    if (tint) {
      var c = SPR_TINT_CTX;
      c.globalCompositeOperation = "source-over";
      c.clearRect(0, 0, 320, 320);
      c.drawImage(img, sx, sy, w, h, 0, 0, w, h);
      c.globalCompositeOperation = "source-atop";
      c.globalAlpha = 0.7;
      c.fillStyle = tint;
      c.fillRect(0, 0, w, h);
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
      src = SPR_TINT; sx = 0; sy = 0;
    }
    ax = Math.round(ax); ay = Math.round(ay);
    if (facing < 0) {
      ctx.save();
      ctx.translate(ax, ay);
      ctx.scale(-1, 1);
      // 镜像时帧框也要以锚点为中心翻转：右向画在 ax+dx，左向就必须画在 ax-(dx+w)，
      // 也就是放大坐标里从 dx 开始；写成 -dx-w 会把帧框留在原处，朝左时人物/武器整体偏移
      ctx.drawImage(src, sx, sy, w, h, dx, dy, w, h);
      ctx.restore();
    } else {
      ctx.drawImage(src, sx, sy, w, h, ax + dx, ay + dy, w, h);
    }
    return true;
  }
  function spawnSprFx(room, anim, x, y, facing, color, dur, set) {
    set = set || "fx";
    if (!room || !anim || !sprCount(set, anim)) return;
    room.sprFx = room.sprFx || [];
    if (room.sprFx.length > 16) room.sprFx.shift();
    room.sprFx.push({ anim: anim, set: set, x: x, y: y, facing: facing, color: color, t: 0, dur: dur || 0.2 });
  }
  function drawSprFx(room) {
    if (!room.sprFx || !room.sprFx.length) return;
    room.sprFx.forEach(function (f) {
      var fset = f.set || "fx";
      var n = sprCount(fset, f.anim);
      if (!n) return;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      drawSpr(fset, f.anim, clamp(f.t / f.dur, 0, 0.999) * n + 1e-6, f.x, f.y, f.facing, f.color);
      ctx.restore();
    });
  }

  /* ---------- 敌人 / Boss 图集精灵层（复刻美术包） ---------- */
  var ENEMY_SPR = {
    husk: { set: "e_AgressiveZombi_21", idle: "idle", move: "walk", wind: "atkLoadA", atk: "atkA", hit: "hit", stun: "stunIdle", windDur: 0.34, atkDur: 0.2, actLen: 0.5, alt: ["atkLoadB", "atkB"], altDur: [0.5, 0.26, 0.5] },
    guard: { set: "e_zombieShield_48", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", stun: "stunIdle", windDur: 0.42, atkDur: 0.22, actLen: 0.55, alt: ["atkLoad", "breach"], altDur: [0.55, 0.34, 0.6] },
    spitter: { set: "e_Blowgunnera_53", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", hit: "hit", stun: "stunIdle", windDur: 0.46, atkDur: 0, actLen: 0.4 },
    bat: { set: "e_macFly_27", idle: "fly", move: "fly", wind: "atkLoad", atk: "atk", windDur: 0.32, atkDur: 0.48, actLen: 0.8 },
    hound: { set: "e_Cat_44", idle: "Idle", move: "run", wind: "LoadAtkA", atk: "AtkA", windDur: 0.28, atkDur: 0.3, actLen: 0.6, alt: ["LoadAtkA", "AtkB"], altDur: [0.4, 0.22, 0.6] },
    totem: { set: "e_bonePillar_41", idle: "bonePillarIdle", wind: "bonePillarAnticipRight", atk: "bonePillarAtkRight", windDur: 0.62, atkDur: 0, actLen: 0.3, rest: "idle", alt: ["bonePillarAnticipLeft", "bonePillarAtkLeft"], altDur: [0.4, 0, 0.3] },
    wisp: { set: "e_Minimoth_31", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", hit: "hit", stun: "stun", windDur: 0.46, atkDur: 0, actLen: 0.4, alt: ["atkLoad", "roll"], altDur: [0.3, 0.26, 0.56] },
    brute: { set: "e_FatZombie_55", idle: "idle", move: "walk", wind: "loadAtkA", atk: "atkA", hit: "hit", stun: "stunIdle", windDur: 0.64, atkDur: 0.55, actLen: 0.8, alt: ["loadAtkB", "atkB"], altDur: [0.8, 0.6, 0.9] },
    sporeling: { set: "e_unstableWorm_24", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", hit: "hit" },
    puffcap: { set: "e_Blowgunnera_53", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", hit: "hit", stun: "stunIdle" },
    tendril: { set: "e_GardenerRonce_41", idle: "Atk", idleStill: true, wind: "Atk", atk: "Atk" },
    mycoshell: { set: "e_defender_36", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", hit: "hit", stun: "stunIdle" },
    capmatron: { set: "e_Necromant_40", idle: "idle", move: "walk", wind: "loadAtkA", atk: "atkA", hit: "hit", stun: "stunIdle" },
    waxguard: { set: "e_comboter_29", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", hit: "hit", stun: "stunIdle" },
    dripper: { set: "e_blobby_38", idle: "idle", move: "walk", wind: "loadAtkA", atk: "atkA", hit: "hit", stun: "stun" },
    stinger: { set: "e_flyZombie_20", idle: "idle", move: "walk", wind: "atkLoadA", atk: "atkA", hit: "hit", stun: "stunIdle" },
    honeykeeper: { set: "e_GoldGorgerMiddle_44", idle: "Idle", move: "Walk", wind: "LoadAtkA", atk: "AtkA", stun: "Stun" },
    snowflea: { set: "e_Hardy_30", idle: "idle", move: "run", wind: "chargeload", atk: "charge", stun: "stunIdle" },
    icicle: { set: "e_bonePillar_41", idle: "bonePillarIdle", wind: "bonePillarAnticipRight", atk: "bonePillarAtkRight" },
    bellwraith: { set: "e_Librarian_52", idle: "idle", wind: "loadAtk", atk: "atk", hit: "hit", stun: "stun" },
    rimeshield: { set: "e_stomper_33", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", stun: "stunIdle" },
    galedancer: { set: "e_kunai_27", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", hit: "hit" },
    duster: { set: "e_Blowgunner_47", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", hit: "hit", stun: "stunIdle" },
    kitehawk: { set: "e_Harpy_17", idle: "idle", move: "walk", wind: "loadAtkDash", atk: "atkDash", hit: "hit", stun: "stun" },
    stormmonk: { set: "e_deathMage_46", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", hit: "hit", stun: "stunIdle" },
    slagbeast: { set: "e_soreLooser_45", idle: "idle", move: "run", atk: "atkA", hit: "hit", stun: "stunIdle" },
    furnace: { set: "e_stompera_38", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", stun: "stunIdle" },
    sparkimp: { set: "e_Imp_46", idle: "Idle", move: "Run", wind: "Jump", atk: "Jump" },
    magmacannon: { set: "e_CrossbowMan_34", idle: "idle", move: "walk", wind: "loadAtkShoot", atk: "atkShoot" },
    lotusleaper: { set: "e_Merman_22", idle: "idle", move: "walk", wind: "idleJump", atk: "AtkA", hit: "hit", stun: "stunIdle" },
    mireeel: { set: "e_Merman_20", idle: "idle", move: "walk", atk: "AtkA", hit: "hit", stun: "stunIdle" },
    petalbomber: { set: "e_GardenerMushroom_33", idle: "bounce", move: "bounce", wind: "appear", atk: "throw" },
    pondshield: { set: "e_pirate_27", idle: "idle", move: "walk", wind: "bashLoad", atk: "bash", stun: "stunIdle" },
    boneknight: { set: "e_HauntedArmor_37", idle: "idle", move: "walk", wind: "loadAtk", atk: "atk", hit: "hit", stun: "stun" },
    ribarcher: { set: "e_skeletonArcher_39", idle: "idle", move: "walk", atk: "shoot", hit: "hit", stun: "stunIdle" },
    marrowhound: { set: "e_Cat_44", idle: "Idle", move: "run", wind: "LoadAtkA", atk: "AtkA" },
    skullmancer: { set: "e_Curser_28", idle: "idle", move: "walk", wind: "atkLoadProjectile", atk: "atkProjectile", stun: "stunIdle" },
    voidlurker: { set: "e_guillainThief_30", idle: "idle", move: "walk", wind: "atkLoadA", atk: "atkA", stun: "stunIdle" },
    gazerspawn: { set: "e_morpher_28", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", hit: "hit", stun: "stun" },
    riftstalker: { set: "e_AgressiveZombia_24", idle: "idle", move: "walk", wind: "atkLoadC", atk: "atkC", hit: "hit", stun: "stunIdle" },
    singularity: { set: "e_boilerroom_45", idle: "idle", wind: "load", atk: "idle", hit: "hit", stun: "stun" },
    blighttick: { set: "e_unstableWorm_24", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", hit: "hit" },
    biletoad: { set: "e_spitter_18", idle: "idle", move: "walk", wind: "SpitLoad", atk: "spit", stun: "stunIdle" },
    rotwarden: { set: "e_axeKnight_44", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", hit: "hit", stun: "stunIdle" },
    mireweaver: { set: "e_Tick_11", idle: "idle", move: "walk", wind: "loadAtk", atk: "atk", hit: "hit", stun: "stunIdle" },
    plaguebearer: { set: "e_DoomBringer_52", idle: "idle", move: "walk", atk: "AtkA", hit: "hit", stun: "stun" },
    primordialsprout: { set: "e_unstableWorma_40", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", hit: "hit" },
    starwhale: { set: "e_Demon_24", idle: "idle", move: "walk", wind: "atkALoad", atk: "atkA", hit: "hit", stun: "stunIdle" },
    geneleaper: { set: "e_soreLoosera_56", idle: "idle", move: "run", atk: "atkA", hit: "hit", stun: "stunIdle" },
    suncaller: { set: "e_mago360_31", idle: "idle", move: "walk", wind: "idle", atk: "cast", hit: "hit", stun: "stun" },
    titanmaw: { set: "e_stomperb_52", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", stun: "stunIdle" },
    originherald: { set: "e_deathMagea_54", idle: "idle", move: "walk", wind: "atkLoad", atk: "atk", hit: "hit", stun: "stunIdle" }
  };
  // 普通敌人签名招式元数据：每个敌人一把独立攻击函数 + 独立绘制函数（见下方 ENEMY_SIGN_ATK / ENEMY_SIGN_DRAW）
  // 旧 ENEMY_ATK / claw / lunge / shoot / ring 等共享模板已全部移除
  var ENEMY_SIGN = {
    husk: { wd: 0.55, dur: 1.05, range: 105, cd: 2.8, label: "锈牙！", color: "#d08b4a" },
    guard: { wd: 0.7, dur: 1.15, range: 95, cd: 3.4, label: "盾旋！", color: "#9fd0e0" },
    spitter: { wd: 0.6, dur: 1.25, range: 190, cd: 3.2, label: "酸囊连吐", color: "#c58bff" },
    bat: { wd: 0.45, dur: 1.1, range: 150, cd: 3.0, label: "声波！", color: "#8fe6ff" },
    hound: { wd: 0.42, dur: 1.0, range: 120, cd: 2.8, label: "咬住！", color: "#ffb454" },
    totem: { wd: 0.65, dur: 1.2, range: 170, cd: 3.6, label: "符文禁锢", color: "#ffd166" },
    wisp: { wd: 0.55, dur: 1.1, range: 150, cd: 3.2, label: "穿魂！", color: "#b6a8ff" },
    brute: { wd: 0.85, dur: 1.55, range: 110, cd: 4.0, label: "碎地！", color: "#ffb454" },
    sporeling: { wd: 0.5, dur: 1.45, range: 130, cd: 3.0, label: "滚孢！", color: "#b86bff" },
    puffcap: { wd: 0.55, dur: 1.2, range: 185, cd: 3.4, label: "毒泡浮雷", color: "#8ef0d2" },
    tendril: { wd: 0.6, dur: 1.35, range: 125, cd: 3.3, label: "地脉缠根", color: "#b6ffd0" },
    mycoshell: { wd: 0.65, dur: 1.2, range: 85, cd: 3.6, label: "菌丝地雷", color: "#d7a8ff" },
    capmatron: { wd: 0.8, dur: 1.5, range: 130, cd: 4.2, label: "伞盖闭合", color: "#b86bff" },
    waxguard: { wd: 0.7, dur: 1.15, range: 90, cd: 3.5, label: "熔蜡爆甲", color: "#ffc05a" },
    dripper: { wd: 0.6, dur: 1.2, range: 150, cd: 3.4, label: "蜡泪粘连", color: "#ffc05a" },
    stinger: { wd: 0.5, dur: 1.25, range: 140, cd: 3.2, label: "三连俯冲", color: "#ffe46b" },
    honeykeeper: { wd: 0.75, dur: 1.35, range: 125, cd: 3.8, label: "蜂巢震荡", color: "#ffc05a" },
    snowflea: { wd: 0.45, dur: 1.25, range: 115, cd: 3.0, label: "冰晶连跳", color: "#c9f5ff" },
    icicle: { wd: 0.65, dur: 1.3, range: 150, cd: 3.7, label: "冰棱风车", color: "#bfeaff" },
    bellwraith: { wd: 0.7, dur: 1.45, range: 150, cd: 3.8, label: "丧钟三响", color: "#e8f5ff" },
    rimeshield: { wd: 0.75, dur: 1.3, range: 115, cd: 3.8, label: "冰墙推进", color: "#9de6f7" },
    galedancer: { wd: 0.5, dur: 1.3, range: 140, cd: 3.4, label: "风步四连", color: "#a9e7c2" },
    duster: { wd: 0.65, dur: 1.75, range: 150, cd: 4.2, label: "沙暴追踪", color: "#69b995" },
    kitehawk: { wd: 0.55, dur: 1.15, range: 145, cd: 3.2, label: "折翼俯冲", color: "#35735b" },
    stormmonk: { wd: 0.75, dur: 1.25, range: 180, cd: 3.7, label: "雷鞭横扫", color: "#ffe46b" },
    slagbeast: { wd: 0.65, dur: 1.35, range: 140, cd: 3.6, label: "熔壳滚冲", color: "#ffb454" },
    furnace: { wd: 0.8, dur: 1.4, range: 140, cd: 4.0, label: "炉门喷流", color: "#ff9c74" },
    sparkimp: { wd: 0.45, dur: 1.05, range: 130, cd: 3.0, label: "火花链爆", color: "#ff7a3a" },
    magmacannon: { wd: 0.85, dur: 1.45, range: 190, cd: 4.2, label: "熔岩喷泉", color: "#ff9c74" },
    lotusleaper: { wd: 0.55, dur: 1.35, range: 125, cd: 3.4, label: "莲叶弹射", color: "#ffd8f4" },
    mireeel: { wd: 0.6, dur: 1.3, range: 140, cd: 3.5, label: "电鳗潜游", color: "#9de6d6" },
    petalbomber: { wd: 0.55, dur: 1.45, range: 160, cd: 3.8, label: "花瓣卫星", color: "#ff9dd8" },
    pondshield: { wd: 0.6, dur: 1.35, range: 150, cd: 3.6, label: "龟甲弹射", color: "#9de6d6" },
    boneknight: { wd: 0.65, dur: 1.25, range: 110, cd: 3.4, label: "骨墙突刺", color: "#d9d0b4" },
    ribarcher: { wd: 0.6, dur: 1.2, range: 190, cd: 3.4, label: "骨弓回旋", color: "#f6efd9" },
    marrowhound: { wd: 0.5, dur: 1.15, range: 130, cd: 3.2, label: "噬髓扑咬", color: "#c9ff8a" },
    skullmancer: { wd: 0.7, dur: 1.35, range: 165, cd: 4.0, label: "骨牢", color: "#ffdca0" },
    voidlurker: { wd: 0.55, dur: 1.2, range: 140, cd: 3.4, label: "暗影替身", color: "#9e8cff" },
    gazerspawn: { wd: 0.65, dur: 1.35, range: 185, cd: 3.8, label: "石化凝视", color: "#d8c8ff" },
    riftstalker: { wd: 0.6, dur: 1.25, range: 150, cd: 3.6, label: "裂隙夹击", color: "#b69cff" },
    singularity: { wd: 0.7, dur: 1.3, range: 160, cd: 4.2, label: "重力脉冲", color: "#e0ccff" },
    blighttick: { wd: 0.45, dur: 1.1, range: 100, cd: 3.0, label: "寄生叮咬", color: "#d7f564" },
    biletoad: { wd: 0.6, dur: 1.3, range: 160, cd: 3.6, label: "胆汁喷射", color: "#b8d957" },
    rotwarden: { wd: 0.7, dur: 1.35, range: 120, cd: 3.9, label: "回旋腐斧", color: "#8fe06a" },
    mireweaver: { wd: 0.65, dur: 1.3, range: 145, cd: 3.7, label: "天罗地网", color: "#dff08a" },
    plaguebearer: { wd: 0.75, dur: 1.5, range: 150, cd: 4.2, label: "疫云追踪", color: "#c9ff4a" },
    primordialsprout: { wd: 0.5, dur: 1.2, range: 100, cd: 3.1, label: "原初荆棘", color: "#ffe27a" },
    starwhale: { wd: 0.85, dur: 1.6, range: 200, cd: 4.4, label: "星落", color: "#ffe27a" },
    geneleaper: { wd: 0.55, dur: 1.25, range: 140, cd: 3.5, label: "基因重组", color: "#d3d6ff" },
    suncaller: { wd: 0.8, dur: 1.5, range: 195, cd: 4.2, label: "日珥扫射", color: "#fff3c4" },
    titanmaw: { wd: 0.75, dur: 1.45, range: 125, cd: 4.2, label: "吞地巨口", color: "#ffe27a" },
    originherald: { wd: 0.75, dur: 1.45, range: 160, cd: 4.2, label: "原初之门", color: "#8fe6ff" }
  };

  /* Boss 图集映射：使用 2fced35 旧美术包（b_*.webp 单页图集）里的动画名 */
  var BOSS_SPR = {
    warden: { set: "b_warden", idle: "idle", move: "walk", hit: "hit", stun: "stunIdle", act: { charge: ["atkLoad", "walk"], slam: ["atkLoad", "atkA"], volley: ["atkLoad", "atkB"], ring: ["atkLoad", "atkC"], melee: ["atkLoad", "atkA"] } },
    oracle: { set: "b_oracle", idle: "idle", move: "run", stun: "stun", act: { cast: ["cast", "cast"], teleport: ["dashLoad", "atkB"], air: ["atkLoadA", "atkB"], star: ["throwShurikenLoad", "throwShuriken"], slow: ["cast", "cast"], cage: ["atkLoadB", "atkB"], rush: ["dashLoad", "spartanKick"] } },
    mother: { set: "b_mother", idle: "idle", move: "idle", stun: "stun", act: { wave: ["loadFirewave", "firewave"], brood: ["loadShockWave", "shockWave"], stomp: ["loadGroundStomp", "groundStomp"], lunge: ["loadLunge", "lunge"], poison: ["loadPoisonCloud", "poisonCloud"], spin: ["loadAllAround", "allAround"], throw: ["loadThrowBullets", "throwBullets"] } },
    artificer: { set: "b_artificer", idle: "behemothWalkIdleA", move: "behemothWalkIdleA", stun: "stunIdle", act: { fire: ["behemothCast", "behemothCast"], pillars: ["behemothShout", "behemothShout"], jump: ["behemothAtkLoadB", "breach"], cannon: ["behemothAtkLoadA", "behemothAtkA"], gear: ["behemothAtkLoadB", "behemothAtkB"], overload: ["behemothShout", "behemothShout"], sweep: ["behemothAtkLoadA", "behemothAtkB"] } },
    origin: { set: "b_origin", idle: "idle", stun: "stun", act: { charge: ["atkLoad", "dash"], slam: ["atkLoad", "atk"], volley: ["atkLoad", "atk"], ring: ["spinLoad", "spin"], beam: ["laserLoad", "laserBeam"], summon: ["atkLoad", "atk"] } }
  };


  /* BOSS 招式动画与判定对齐（数值由 scripts/cells/fixtest.js 逐招实测核对，改招式逻辑后重跑即可发现）：
     - BOSS_ATK_FRAME[图集][动画]：该攻击动画里“攻击生效”的那一帧（武器/肢体伸到最远，或投射物出手的帧）
     - BOSS_JUDGE[招式][阶段]：首次判定（命中 / 投射物出手）时刻；BOSS_LIFE[招式][阶段]：招式总时长
     攻击动画把这一帧钉在判定时刻：之前的帧从起手播到判定，之后的帧从判定播到收招。
     动画正好铺满出招全程——判定时画面上一定是攻击帧，既不卡在末帧也不被截断；招式数值与判定时间不变。 */
  var BOSS_ATK_FRAME = {
    b_warden: { atkA: 3, atkB: 8, atkC: 0 },
    b_oracle: { cast: 0, atkB: 8, throwShuriken: 5, spartanKick: 5 },
    b_mother: { firewave: 2, shockWave: 16, groundStomp: 0, lunge: 0, poisonCloud: 17, allAround: 0, throwBullets: 13 },
    b_artificer: { behemothCast: 9, behemothShout: 14, breach: 5, behemothAtkA: 3, behemothAtkB: 2 },
    b_origin: { atk: 6, dash: 0, spin: 0, laserBeam: 5 }
  };
  var BOSS_JUDGE = {
    warden: {
      bulwark: [0.7, 0.7, 0.7],
      quake: [0.8, 0.8, 0.8],
      leap: [1.1, 1.1, 1.1],
      javelin: [0.75, 0.75, 0.75],
      shieldwall: [1.517, 1.517, 1.517],
      banner: [0.75, 0.75, 0.75],
      chargeback: [0.517, 0.517, 0.517],
      doublecharge: [0.55, 0.55, 0.55],
      bombflurry: [0.867, 0.867, 0.867],
      spearjab: [0.35, 0.35, 0.35],
      bannerblast: [1.367, 1.367, 1.367],
      royalsummon: [0.6, 0.6, 0.6],
      spearrain: [0.767, 0.767, 0.767],
      royalslam: [0.883, 0.883, 0.883]
    },
    oracle: {
      comet: [1.183, 1.183, 1.183],
      cross: [0.817, 0.817, 0.817],
      eclipse: [0.917, 0.917, 0.917],
      startrail: [1.1, 1.1, 1.1],
      timeslow: [null, null, null],
      starcage: [0.933, 0.933, 0.933],
      blinkstrike: [0.55, 0.55, 0.55],
      lightspeed: [0.683, 0.683, 0.683],
      hookslash: [0.517, 0.517, 0.517],
      shurikenfan: [0.467, 0.467, 0.467],
      shurikenshield: [0.55, 0.55, 0.55],
      swordrain: [1.033, 1.033, 1.033],
      multislash: [0.417, 0.417, 0.417],
      mirrorlance: [0.55, 0.55, 0.55]
    },
    mother: {
      tide: [0.733, 0.733, 0.733],
      brood: [0.7, 0.7, 0.7],
      crush: [1.283, 1.283, 1.283],
      lunge: [0.517, 0.517, 0.517],
      poisoncloud: [1.25, 1.25, 1.25],
      tentacle: [0.55, 0.55, 0.55],
      crosswave: [0.75, 0.75, 0.75],
      downstrike: [0.717, 0.717, 0.717],
      firewave: [0.967, 0.967, 0.967],
      fireaura: [0.55, 0.55, 0.55],
      grabthrow: [0.55, 0.55, 0.55],
      realityslash: [0.55, 0.55, 0.55],
      acidspray: [0.517, 0.517, 0.517],
      gluepuddle: [1.1, 1.1, 1.1]
    },
    artificer: {
      breach: [0.8, 0.8, 0.8],
      pillars: [0.967, 0.967, 0.967],
      jetdive: [1.5, 1.5, 1.5],
      cannon: [1.3, 1.3, 1.3],
      overload: [1, 1, 1],
      sweep: [0.467, 0.467, 0.467],
      roller: [0.65, 0.65, 0.65],
      sidecut: [1.417, 1.417, 1.417],
      punchline: [0.7, 0.7, 0.7],
      energysalvo: [0.65, 0.65, 0.65],
      slamfist: [0.75, 0.75, 0.75],
      crystalrain: [null, null, null],
      multislam: [1.033, 1.033, 1.033],
      roar: [0.6, 0.6, 0.6]
    },
    origin: {
      laser: [0.733, 0.733, 0.733],
      collapse: [0.917, 0.917, 0.917],
      ascend: [1.817, 1.817, 1.817],
      orbital: [0.6, 0.6, 0.6],
      sweepbeam: [0.55, 0.55, 0.55],
      orbitguard: [0.85, 0.85, 0.85],
      mirrorcollapse: [0.7, 0.7, 0.7],
      skylance: [0.833, 0.833, 0.833],
      syringelunge: [0.517, 0.517, 0.517],
      syringespin: [0.617, 0.617, 0.617],
      groundsmash: [0.6, 0.6, 0.6],
      orbshot: [0.517, 0.517, 0.517],
      doubleray: [0.6, 0.6, 0.6],
      starfield: [0.65, 0.65, 0.65]
    }
  };
  var BOSS_LIFE = {
    warden: {
      bulwark: [1.25, 1.25, 1.25],
      quake: [1.717, 1.717, 2],
      leap: [1.433, 1.433, 1.433],
      javelin: [2.5, 2.5, 2.5],
      shieldwall: [1.867, 1.867, 1.867],
      banner: [2.517, 2.517, 2.517],
      chargeback: [1.15, 1.15, 1.15],
      doublecharge: [1.817, 1.817, 1.817],
      bombflurry: [1.867, 1.867, 1.867],
      spearjab: [1.017, 1.017, 1.017],
      bannerblast: [1.717, 1.717, 1.717],
      royalsummon: [1.1, 1.1, 1.1],
      spearrain: [1.333, 1.333, 1.333],
      royalslam: [1.833, 1.833, 1.833]
    },
    oracle: {
      comet: [1.533, 1.533, 1.533],
      cross: [1.483, 1.483, 1.483],
      eclipse: [1.983, 1.983, 1.983],
      startrail: [1.583, 1.583, 1.8],
      timeslow: [3.117, 3.117, 3.117],
      starcage: [1.333, 1.333, 1.333],
      blinkstrike: [1.283, 1.283, 1.283],
      lightspeed: [1.1, 1.1, 1.1],
      hookslash: [1.35, 1.35, 1.35],
      shurikenfan: [1.4, 1.4, 1.633],
      shurikenshield: [2.117, 2.117, 2.117],
      swordrain: [1.517, 1.517, 1.833],
      multislash: [1.167, 1.167, 1.167],
      mirrorlance: [1, 1, 1]
    },
    mother: {
      tide: [2.233, 2.233, 2.233],
      brood: [1.967, 2.167, 2.367],
      crush: [1.617, 1.617, 1.617],
      lunge: [0.8, 0.8, 0.8],
      poisoncloud: [1.567, 1.567, 1.567],
      tentacle: [0.95, 0.95, 0.95],
      crosswave: [2.317, 2.317, 2.317],
      downstrike: [1.1, 1.1, 1.1],
      firewave: [2.167, 2.167, 2.167],
      fireaura: [1.867, 1.867, 1.867],
      grabthrow: [1.1, 1.1, 1.1],
      realityslash: [1.433, 1.433, 1.433],
      acidspray: [0.95, 0.95, 0.95],
      gluepuddle: [1.417, 1.417, 1.417]
    },
    artificer: {
      breach: [1.917, 1.917, 1.917],
      pillars: [1.7, 1.967, 2.217],
      jetdive: [2.3, 2.3, 2.3],
      cannon: [1.617, 1.617, 1.617],
      overload: [1.467, 1.467, 1.467],
      sweep: [0.8, 0.8, 0.8],
      roller: [2.667, 2.667, 2.667],
      sidecut: [2.033, 2.033, 2.033],
      punchline: [1.2, 1.2, 1.2],
      energysalvo: [1.4, 1.4, 1.4],
      slamfist: [1.467, 1.467, 1.467],
      crystalrain: [1.483, 1.483, 1.483],
      multislam: [1.683, 1.683, 1.683],
      roar: [1.1, 1.1, 1.1]
    },
    origin: {
      laser: [1.783, 1.783, 1.783],
      collapse: [1.983, 1.983, 1.983],
      ascend: [2.117, 2.117, 2.117],
      orbital: [2.033, 2.033, 2.583],
      sweepbeam: [0.9, 0.9, 0.9],
      orbitguard: [2.767, 2.767, 2.767],
      mirrorcollapse: [1.517, 1.517, 1.517],
      skylance: [1.9, 1.9, 1.9],
      syringelunge: [1.233, 1.233, 1.233],
      syringespin: [2.467, 2.467, 2.467],
      groundsmash: [1.733, 1.733, 1.733],
      orbshot: [1.517, 1.517, 1.517],
      doubleray: [1.917, 1.917, 1.917],
      starfield: [1.733, 1.733, 1.733]
    }
  };
  function bossAtkPlan(e, a, pair, wind, dur, loop) {
    var v = e.variant, id = a.id, cfg = BOSS_SPR[v], set = cfg && cfg.set;
    var ph = clamp((e.phase || 1) - 1, 0, 2);
    var jt = BOSS_JUDGE[v] && BOSS_JUDGE[v][id], lt = BOSS_LIFE[v] && BOSS_LIFE[v][id];
    var tj = jt && jt[ph] != null ? jt[ph] : wind;
    var te = lt && lt[ph] != null ? lt[ph] : wind + dur;
    te = Math.max(tj + 0.05, te - STEP); // 收招那一帧 bossAtk 已清掉不再绘制：动画提前一步播到末帧
    var atk = pair[1] || pair[0], load = pair[0] || pair[1];
    var n = sprCount(set, atk);
    var f = Math.min(Math.max(0, n - 1), (BOSS_ATK_FRAME[set] && BOSS_ATK_FRAME[set][atk]) || 0);
    var plan = { anim: load, idx: 0, loop: false, pre: true };
    if (loop) {
      // 冲撞类：前摇播蓄力，出招阶段循环播放位移动画
      if (a.t >= wind) { plan.anim = atk; plan.loop = true; plan.pre = false; }
      else plan.idx = clamp(a.t / wind, 0, 0.999) * sprCount(set, load) + 1e-6;
      return plan;
    }
    if (load === atk) {
      // 同一段动画既当前摇又当出招：整招连续播一遍，不再在判定时刻从头重播
      plan.anim = atk; plan.pre = a.t < tj;
      plan.idx = (a.t <= tj ? f * clamp(a.t / Math.max(1e-6, tj), 0, 1) : f + (n - 1 - f) * clamp((a.t - tj) / Math.max(1e-6, te - tj), 0, 1)) + 1e-6;
      return plan;
    }
    var ts = Math.max(0, tj - dur * f / Math.max(1, n));
    if (a.t < ts) { plan.idx = clamp(a.t / Math.max(1e-6, ts), 0, 0.999) * sprCount(set, load) + 1e-6; return plan; }
    plan.anim = atk; plan.pre = a.t < tj;
    if (a.t <= tj) plan.idx = f * clamp((a.t - ts) / Math.max(1e-6, tj - ts), 0, 1) + 1e-6;
    else plan.idx = f + (n - 1 - f) * clamp((a.t - tj) / Math.max(1e-6, te - tj), 0, 1) + 1e-6;
    return plan;
  }

  // Boss 前摇 mode 的时长 [phase1, phase2+] 与 mode→招式映射（与 updateBoss 一致）
  var BASE_WIND_RE = /^(windup|aim|charge|slam_wind)$/;
  var BASE_ATK_RE = /^(lunge|bash|dash|dive|slam|roll)$/;

  // 帧表锚点是原始画布中心：按动画取中位数，换算成「脚底 / 身体中心」相对锚点的偏移
  var SPR_OFF = {};
  function sprOff(set, anim, col, mid) {
    var key = set + "|" + anim + "|" + (col ? 1 : 0) + (mid ? 1 : 0);
    if (key in SPR_OFF) return SPR_OFF[key];
    var a = SPR && SPR[set] && SPR[set].anims[anim];
    var v = 0;
    if (a) {
      var n = a.length / 7, arr = [];
      for (var i = 0; i < n; i++) arr.push(col ? a[i * 7 + 5] + a[i * 7 + 3] / 2 : a[i * 7 + 6] + a[i * 7 + 4] / (mid ? 2 : 1));
      arr.sort(function (x, y) { return x - y; });
      v = arr[n >> 1];
    }
    return (SPR_OFF[key] = v);
  }

  function drawEnemySpr(e, time) {
    var cfg = e.type === "boss" ? BOSS_SPR[e.variant] : ENEMY_SPR[e.type];
    if (!cfg || !SPR) return false;
    var set = cfg.set;
    if (!sprCount(set, cfg.idle)) return false;
    var fl = e.facing < 0 ? -1 : 1;
    var ph = (e.homeX != null ? e.homeX : e.w * 7 + e.h * 13) * 0.013;
    var mode = e.mode || "";
    var anim = null, idx = 0, loop = true, n, pair, wd;
    if (e.stunT > 0 && cfg.stun && sprCount(set, cfg.stun)) {
      anim = cfg.stun;
      idx = (time + ph) * 12;
    } else if (e.hitFlash > 0.06 && cfg.hit && sprCount(set, cfg.hit)) {
      n = sprCount(set, cfg.hit);
      anim = cfg.hit;
      idx = clamp((0.15 - e.hitFlash) / 0.15, 0, 0.999) * n + 1e-6;
      loop = false;
    } else if (e.type === "boss") {
      if (e.sprAnim) { anim = e.sprAnim; idx = e.sprIdx || 0; loop = e.sprLoop !== false; }
    } else if (cfg.windDur != null) {
      var tau = -1;
      var bW = e.sprAlt && cfg.alt ? cfg.alt[0] : cfg.wind;
      var bA = e.sprAlt && cfg.alt ? cfg.alt[1] : cfg.atk;
      var bWd = e.sprAlt && cfg.altDur ? cfg.altDur[0] : cfg.windDur;
      var bAd = e.sprAlt && cfg.altDur ? cfg.altDur[1] : cfg.atkDur;
      var bAl = e.sprAlt && cfg.altDur ? cfg.altDur[2] : cfg.actLen;
      if (BASE_WIND_RE.test(mode)) {
        e.sprArmed = true;
        if (bW && sprCount(set, bW)) { anim = bW; idx = clamp(e.t / bWd, 0, 0.999) * sprCount(set, anim) + 1e-6; loop = false; }
        else if (bA && sprCount(set, bA)) { anim = bA; idx = 0; loop = false; }
      } else if (BASE_ATK_RE.test(mode)) tau = e.t;
      else if (mode === "recover" || mode === "retreat") tau = (bAd || 0) + e.t;
      else if (cfg.rest && mode === cfg.rest) {
        // 出手后直接回到待机 mode 的敌人（如石柱）：前摇播完才允许接攻击动画，避免出生时误播
        if (e.sprArmed && e.t < cfg.actLen) tau = e.t;
        else e.sprArmed = false;
      }
      if (tau >= 0 && bA && sprCount(set, bA)) {
        anim = bA;
        idx = clamp(tau / bAl, 0, 0.999) * sprCount(set, anim) + 1e-6;
        loop = false;
      }
    }
    if (!anim) {
      if (Math.abs(e.vx) > 6 && cfg.move && sprCount(set, cfg.move)) { anim = cfg.move; idx = (time + ph) * 12 * clamp(Math.abs(e.vx) / 40, 0.7, 1.4); }
      else { anim = cfg.idle; idx = cfg.idleStill ? 0 : (time + ph) * 10; }
    }
    n = sprCount(set, anim);
    if (!n) return false;
    if (loop) idx = ((idx % n) + n) % n;
    var arr = SPR[set].anims[anim];
    var cx = Math.round(e.x + e.w / 2), by = Math.round(e.y + e.h);
    var bsc = e.type === "boss" ? (e.sprScale || 1) : 1;
    var ax = cx - fl * sprOff(set, cfg.idle, true, false) * bsc;
    var ay = (e.fly ? e.y + e.h / 2 - sprOff(set, anim, false, true) : by - sprOff(set, cfg.idle, false, false) * bsc);
    var ok;
    if (e.type === "boss" && bsc !== 1) {
      ctx.save();
      ctx.translate(ax, ay);
      ctx.scale(bsc * (e.sprSqX || 1), bsc * (e.sprSqY || 1));
      if (e.sprRot) ctx.rotate(e.sprRot * fl);
      ok = drawSpr(set, anim, idx, 0, 0, fl);
      ctx.restore();
    } else if (e.elite) {
      ctx.save();
      ctx.translate(ax, ay);
      ctx.scale(1.08, 1.08);
      ok = drawSpr(set, anim, idx, 0, 0, fl);
      ctx.restore();
    } else ok = drawSpr(set, anim, idx, ax, ay, fl);
    if (!ok) return false;
    // 预警 / 状态光晕与原有叠加层（盾、蓄力环、精英光环、灼烧/中毒/减速/眩晕）
    var winding = e.type === "boss" ? !!e.sprWind : BASE_WIND_RE.test(mode);
    var accent = e.accent || "#fff2c4";
    if (e.slowT > 0) glow(cx, by - e.h * 0.5, e.w * 0.8, "#8fd7ff", 0.16);
    if (e.burnT > 0) glow(cx, by - e.h * 0.4, e.w * 0.65, "#ff8a4d", 0.18 + 0.08 * Math.sin(time * 17));
    var deep = (e.elite ? 1.08 : 1) * (Math.max(e.w, e.h) <= 14 ? 1.26 : 1);
    ctx.save();
    ctx.translate(cx, by);
    ctx.scale(fl * deep, deep);
    drawMorphEnemyFx(e, time, e.w, e.h, e.seed || 0, winding ? 0.7 + 0.3 * Math.sin(time * 10) : 0);
    ctx.restore();
    return true;
  }

  /* ---------- 招式时序：前摇 / 命中帧 / 后摇 / 冷却 ---------- */
  var SPR_FPS = 30;
  function strikeInfo(s, w) {
    // 帧数必须取实际播放的那套图集：武器图集的 atkN 不在 hero 里，按固定 12 帧算会让
    // 长动画播到第 12 帧就停住（卡在末帧直到命中/收招），命中帧也对不上画面
    var set = (w && w.atlas && SPR && SPR[w.atlas]) ? w.atlas : "hero";
    var n = sprCount(set, s.anim) || sprCount("hero", s.anim) || 12;
    var base = 1 / (SPR_FPS * (s.spd || 1));
    var ft = base;
    var pre = s.pre ? s.pre.dur : 0;
    var hitF = s.hitF || 0;
    // 官方命中帧超出图集帧数时，把这 n 帧均匀铺到命中帧上：动画一直播到命中，不会提前停在末帧
    // （只改帧间隔；命中/硬直/收招时间仍按官方帧间隔算，出招节奏不变）
    if (hitF > n && n > 1) ft = base * hitF / n;
    var main = n * ft;
    var hitAt = pre + hitF * base;
    var lockEnd = hitAt + (s.lock || 0);
    var animEnd = pre + main;
    var post = s.post ? s.post.dur : 0;
    return { ft: ft, pre: pre, n: n, hitAt: hitAt, lockEnd: lockEnd, animEnd: animEnd, post: post, dur: Math.max(lockEnd, animEnd) + post };
  }

  /* ---------- 数值 ---------- */

  function maxHp(run) {
    return TUNE.baseHp + G.save.upgrades.vital * 18 + run.body * 18 + run.bonusHp;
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
  function rollDamage(base, force, mul) {
    var run = G.run;
    var crit = !!force || Math.random() < critChance(run);
    var amount = base * damageMultiplier(run) * (crit ? (mul || 1.65) : 1);
    return { amount: Math.max(1, Math.round(amount)), crit: crit };
  }

  /* ---------- 菜单与研究 ---------- */

  function renderMenu() {
    if (dom.best) {
      var bestText = G.save.runs
        ? "最佳：第 " + G.save.bestDepth + "/" + STAGES.length + " 层 · 通关 " + G.save.wins + " 次" + (G.save.bestTime ? " · 最快 " + fmtTime(G.save.bestTime) : "")
        : "最佳：尚未下潜";
      setText(dom.best, bestText);
    }
    if (dom.menuCells) setText(dom.menuCells, fmtNum(G.save.cells));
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
      x: 34, y: GY - 20, w: 12, h: 20, vx: 0, vy: 0, safeX: 34, safeY: GY - 20, safePlat: false,
      facing: 1, onGround: true, onPlatform: false, coyote: 0, airJumps: 1,
      airRolls: 1, dropT: 0, rollT: 0, rollDir: 1, rollCd: 0, rollTrailT: 0, rollSpeed: 238,
      parryT: 0, parryCd: 0, parryFlash: 0, parryDir: 1, novaCd: 0, novaFlash: 0, offCd: 0, offhandActive: null, blocking: false, blockFxT: 0, shieldFieldT: 0, shieldBuffT: 0, shieldChargeT: 0, thunderTickT: 0, goldPickT: 0, chargeT: 0, chargeCrit: false, chargeRelease: false, throwAmmo: 4, toothBreakT: 0, justParryT: 0, globalShieldT: 0, speedBuffT: 0, blockHoldT: 0, lastHitCrit: false, pairCd: 0, souls: 0, fireVacBonus: 1, godStacks: 0, godT: 0, tentacleT: 0, kingspinT: 0, alucardCrit: false, whipCritT: 0, mobiusStacks: 0, mobiusT: 0, flailCd: 0, ammoTick: 0, whirlT: 0, stickyT: 0, parasiteT: 0, parasiteDps: 0, parasiteTick: 0,
      terrainCd: 0, terrainT: 0,
      attack: null, comboStep: 0, comboTimer: 0, castLock: 0,
      skillCd: 0, invuln: 0, hurtFlash: 0, healFlash: 0,
      animT: 0, dead: false, deadT: 0,
      dashT: 0, dashVx: 0, rootPrev: 0, hz: null, hzImmune: 0,
      attackCd: 0, chainHits: 0, rollParryT: 0, parryBuffT: 0, lanceBuffT: 0, noHurtT: 0, landT: 0, skewerCrit: 0, lastStrike: null, killN: 0, killT: 0
    };
  }

  var runPending = null, runPendingSeq = 0;
  function beginRun(weaponKey, force) {
    loadEnemySprites();
    var key = WEAPONS[weaponKey] ? weaponKey : "balanced";
    G.save.weapon = key;
    if (!WEAPONS[G.save.weapon2]) G.save.weapon2 = G.save.weapon2 && WEAPONS[G.save.weapon2] ? G.save.weapon2 : null;
    if (!G.save.skills) G.save.skills = { pulse: true, parry: true, nova: true };
    if (G.save.skills.nova === undefined) G.save.skills.nova = true;
    G.save.skillSlots = normalizeSkillSlots(G.save.skillSlots);
    loadSpriteSet("hero");
    loadWeaponAtlas(key);
    if (G.save.weapon2) loadWeaponAtlas(G.save.weapon2);
    // 主角与当前武器图集就绪后才真正开局：避免首帧/首次出招按缺失图集回退成程序化小人
    var need = ["hero"];
    if (WEAPONS[key] && WEAPONS[key].atlas) need.push(WEAPONS[key].atlas);
    if (G.save.weapon2 && WEAPONS[G.save.weapon2] && WEAPONS[G.save.weapon2].atlas) need.push(WEAPONS[G.save.weapon2].atlas);
    if (!force && !sprSetsReady(need)) {
      if (runPending === null) addToast("图集载入中…");
      runPending = key;
      var seq = ++runPendingSeq;
      waitSpriteSets(need, function () {
        if (seq !== runPendingSeq || runPending === null) return;
        var k = runPending; runPending = null;
        beginRun(k);
      });
      setTimeout(function () { if (seq === runPendingSeq && runPending !== null) addToast("图集载入较慢，正在自动重试…"); }, 3000);
      // 兜底：图集迟迟不就绪（弱网、缓存损坏）也不能把玩家一直挡在菜单外，到点先开局
      setTimeout(function () {
        if (seq !== runPendingSeq || runPending === null) return;
        var k = runPending; runPending = null;
        beginRun(k, true);
        addToast("图集仍在加载，先进入游戏（画面补齐后自动显示）");
      }, SPR_START_WAIT);
      return;
    }
    runPending = null; runPendingSeq++;
    writeSave();
    G.selected = key;
    var seed = (Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0;
    G.run = {
      seed: seed,
      weapon: key,
      weapon2: G.save.weapon2 || null,
      skillSlots: G.save.skillSlots.slice(),
      diff: DIFFS[G.save.difficulty] || DIFFS[1],
      training: false,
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
    startLobby();
    focusGame();
    updateHud(true);
  }

  // 9 种基础敌人在数值表里没有名字，这里补上显示名（训练房、开发者面板、对战提示共用）
  var BASE_ENEMY_NAMES = { husk: "枯壳卒", guard: "盾卫", spitter: "吐酸者", bat: "飞蝠", hound: "猎犬", totem: "骨图腾", wisp: "鬼火", brute: "巨躯" };
  function enemyName(k) { return (ENEMY_BASE[k] && ENEMY_BASE[k].name) || BASE_ENEMY_NAMES[k] || k; }
  function resetPlayerPose(x) {
    var p = player;
    var prm = G.run && G.run.room;
    p.x = x; p.y = groundOr(prm, x + p.w / 2) - p.h; p.vx = 0; p.vy = 0; p.facing = 1;
    p.safeX = p.x; p.safeY = p.y; p.safePlat = false;
    p.onGround = true; p.onPlatform = false; p.coyote = 0; p.airJumps = 1; p.airRolls = 1;
    p.dropT = 0; p.rollT = 0; p.rollCd = 0; p.parryT = 0; p.parryCd = 0; p.parryFlash = 0;
    p.blocking = false; p.blockHand = null; p.blockFxT = 0; p.shieldFieldT = 0; p.shieldBuffT = 0; p.shieldChargeT = 0; p.thunderTickT = 0; p.goldPickT = 0; p.chargeT = 0; p.chargeCrit = false; p.chargeRelease = false; p.throwAmmo = 4; p.toothBreakT = 0; p.justParryT = 0; p.globalShieldT = 0; p.speedBuffT = 0; p.blockHoldT = 0; p.lastHitCrit = false; p.pairCd = 0; p.souls = 0; p.fireVacBonus = 1; p.godStacks = 0; p.godT = 0; p.tentacleT = 0; p.kingspinT = 0; p.alucardCrit = false; p.whipCritT = 0; p.mobiusStacks = 0; p.mobiusT = 0; p.flailCd = 0; p.ammoTick = 0; p.whirlT = 0;
    p.stickyT = 0; p.parasiteT = 0; p.parasiteDps = 0; p.parasiteTick = 0; p.terrainCd = 0; p.terrainT = 0;
    if (p.offhandActive && G.run) restoreOffhand(G.run, p);
    p.offCd = 0; p.offhandActive = null;
    p.attack = null; p.comboStep = 0; p.comboTimer = 0; p.castLock = 0;
    p.dead = false; p.deadT = 0; p.hurtFlash = 0; p.healFlash = 0; p.invuln = 0; p.hz = null; p.dashT = 0;
    resetInput();
  }
  // 大厅与训练房共用：先生成一间无敌人的房间，再改成目标类型并摆上交互装置
  function enterSpecialRoom(type, name, worldW, stations) {
    var run = G.run;
    startRoom(1, "rest");
    var room = run.room;
    room.type = type; room.name = name; room.worldW = worldW; room.fire = null; room.hazard = null;
    room.blocks = [{ x: 0, y: GY, w: worldW }]; room.pits = [];
    room.nextChoices = null; room.portals = [];
    room.stations = stations;
    run.stage = 0; run.roomType = type; run.roomTime = 0;
    run.roomsCleared = Math.max(0, run.roomsCleared - 1);
    return room;
  }
  function startLobby() {
    var run = G.run;
    enterSpecialRoom("lobby", "回廊大厅", 920, [
      { kind: "weapon", x: 170, label: "武器架" },
      { kind: "difficulty", x: 330, label: "难度装置" },
      { kind: "save", x: 490, label: "存档终端 · 导出 / 导入" },
      { kind: "training", x: 650, label: "进入训练房" },
      { kind: "start", x: 810, label: "出发 · 第 1 层" }
    ]);
    run.training = false;
    addToast("回廊大厅 · 选好武器和难度再出发");
    updateHud(true);
  }
  function enterTraining() {
    var run = G.run;
    enterSpecialRoom("training", "训练房", 760, [
      { kind: "train", x: 210, label: "选择对战目标" },
      { kind: "lobby", x: 690, label: "返回大厅" }
    ]);
    run.training = true;
    run.duelTarget = null;
    run.hp = maxHp(run);
    run.flasks = maxFlasks();
    addToast("训练房 · 满血、无奖励");
    updateHud(true);
  }
  function openPanel(id) {
    if (G.state !== "playing" || !player || player.dead || G.pending) return false;
    G.state = "paused";
    resetInput();
    dom.prompt.hidden = true;
    showOverlay(id);
    focusOverlay("cells-" + id);
    sfx("ui");
    return true;
  }
  function closePanel() {
    if (G.state !== "paused") return;
    G.state = "playing";
    hideOverlays();
    resetInput();
    focusGame();
    updateHud(true);
  }
  function renderDiffPanel() {
    var wrap = $("[data-cells-diff-list]");
    if (!wrap) return;
    wrap.innerHTML = DIFFS.map(function (d, i) {
      var on = i === G.save.difficulty;
      return '<button type="button" class="cells-weapon-card' + (on ? " is-active" : "") + '" data-cells-diff-pick="' + i + '" aria-pressed="' + on + '">' +
        "<b>" + d.name + "</b><small>敌人生命 ×" + d.hp + " · 伤害 ×" + d.dmg + " · Boss 密度 ×" + d.tempo + "</small>" +
        '<span class="cells-weapon-card__desc">' + d.desc + "</span></button>";
    }).join("");
  }
  function openDiffPanel() {
    renderDiffPanel();
    return openPanel("diff");
  }
  function chooseDifficulty(i) {
    var d = DIFFS[i];
    if (!d || !G.run || G.overlay !== "diff") return;
    G.save.difficulty = i;
    writeSave();
    G.run.diff = d;
    addToast("难度：" + d.name);
    sfx("buy");
    renderDiffPanel();
    updateHud(true);
  }
  var DUEL_BOSS_STAGE = {};
  STAGES.forEach(function (s, i) { if (s.bossVariant && !DUEL_BOSS_STAGE[s.bossVariant]) DUEL_BOSS_STAGE[s.bossVariant] = i + 1; });
  function duelStage(type) {
    for (var i = 0; i < STAGES.length; i++) {
      if (STAGES[i].pool && STAGES[i].pool.indexOf(type) >= 0) return i + 1;
    }
    return 1;
  }
  function openTrainingPanel() {
    var wrap = $("[data-cells-train-list]");
    if (!wrap) return false;
    var keys = Object.keys(ENEMY_BASE);
    var btn = function (kind, id, name, sub) {
      return '<button type="button" class="cells-weapon-card" data-cells-train-pick="' + kind + ":" + id + '"><b>' + name + "</b><small>" + sub + "</small></button>";
    };
    var html = '<div class="cells-weapon-group"><h3>Boss</h3><div class="cells-weapon-group__grid">' +
      Object.keys(DUEL_BOSS_STAGE).map(function (v) {
        return btn("boss", v, STAGES[DUEL_BOSS_STAGE[v] - 1].bossName, "第 " + DUEL_BOSS_STAGE[v] + " 层");
      }).join("") + '</div></div>';
    [["基础敌人", function (k) { return !ENEMY_BASE[k].ai; }], ["变异敌人", function (k) { return !!ENEMY_BASE[k].ai; }]].forEach(function (grp) {
      html += '<div class="cells-weapon-group"><h3>' + grp[0] + '</h3><div class="cells-weapon-group__grid">' +
        keys.filter(grp[1]).map(function (k) { return btn("enemy", k, enemyName(k), "第 " + duelStage(k) + " 层"); }).join("") + "</div></div>";
    });
    wrap.innerHTML = html;
    return openPanel("training");
  }
  var duelWait = null;
  function duelSpriteSets(kind, id) {
    if (kind === "boss" ? !DUEL_BOSS_STAGE[id] : !ENEMY_BASE[id]) return [];
    var e = kind === "boss" ? { type: "boss", variant: id } : { type: id };
    var out = entitySpriteSets(e);
    if (out.length && SPR && SPR.proj) out.push("proj");
    return out;
  }
  function startDuel(kind, id) {
    var run = G.run;
    var room = run.room;
    if (!run.training || G.overlay !== "training") return;
    // 对战目标图集就绪后再上场，避免第一次显示时画占位图
    var need = duelSpriteSets(kind, id);
    if (!sprSetsReady(need)) {
      var key = kind + ":" + id;
      if (duelWait && duelWait.run === run && duelWait.key === key) return;
      duelWait = { run: run, key: key };
      waitSpriteSets(need, function () {
        if (!duelWait || duelWait.run !== run || duelWait.key !== key) return;
        duelWait = null;
        if (G.run === run && G.overlay === "training") startDuel(kind, id);
      });
      return;
    }
    duelWait = null;
    var e = null;
    if (kind === "boss" && DUEL_BOSS_STAGE[id]) e = makeBoss(room.worldW - 170, DUEL_BOSS_STAGE[id]);
    else if (kind === "enemy" && ENEMY_BASE[id]) e = makeEnemy(id, room.worldW - 150, duelStage(id), false);
    if (!e) { sfx("deny"); return; }
    room.enemies.length = 0;
    run.projectiles.length = 0;
    room.marks.length = 0;
    room.zones.length = 0;
    room.enemies.push(e);
    run.duelTarget = e;
    run.hp = maxHp(run);
    run.flasks = maxFlasks();
    G.pending = null;
    resetPlayerPose(60);
    closePanel();
    addToast("对战：" + (kind === "boss" ? e.name : enemyName(id)));
    sfx("boss");
  }
  function duelReset() {
    var run = G.run;
    if (!run || !run.training) return;
    var room = run.room;
    room.enemies.length = 0;
    run.projectiles.length = 0;
    room.marks.length = 0;
    room.zones.length = 0;
    room.beams.length = 0;
    room.pickups.length = 0;
    run.duelTarget = null;
    run.hp = maxHp(run);
    run.flasks = maxFlasks();
    G.pending = null;
    resetPlayerPose(60);
    openTrainingPanel();
    updateHud(true);
  }
  function lobbyAction(kind) {
    if (kind === "weapon") { openSwap(); return true; }
    if (kind === "difficulty") return openDiffPanel();
    if (kind === "save") return openPanel("save");
    if (kind === "training") { sfx("portal"); enterTraining(); return true; }
    if (kind === "start") { sfx("portal"); startRoom(1, "combat"); return true; }
    if (kind === "train") return openTrainingPanel();
    if (kind === "lobby") { sfx("portal"); startLobby(); return true; }
    return false;
  }
  var roomWait = null;
  function startRoom(stage, type) {
    var run = G.run;
    var nextIndex = run.roomIndex + 1;
    var room = generateRoom(stage, type, run, nextIndex);
    // 房间图集就绪前不切换房间：先加载，期间保持当前画面与状态不动。
    // 这样敌人/Boss 第一次出现时绘制的一定是自己的帧，而不是程序化占位图。
    var need = roomSpriteSets(room);
    if (!sprSetsReady(need)) {
      var key = stage + "|" + type + "|" + nextIndex;
      if (roomWait && roomWait.run === run && roomWait.key === key) return;
      roomWait = { run: run, key: key };
      waitSpriteSets(need, function () {
        if (!roomWait || roomWait.run !== run || roomWait.key !== key) return;
        roomWait = null;
        // 等待期间玩家可能已经死亡/离开对局：这时不再切房
        if (G.run === run && G.state !== "result" && G.state !== "menu" && player && !player.dead) startRoom(stage, type);
      });
      return;
    }
    roomWait = null;
    run.training = false;
    run.duelTarget = null;
    run.stage = stage;
    run.roomType = type;
    run.roomIndex++;
    run.roomTime = 0;
    run.room = room;
    run.projectiles = [];
    camera.x = 0;
    G.pending = null;
    G.hitstop = 0;
    G.shake = 0;
    player.x = 34;
    player.y = groundOr(room, player.x + player.w / 2) - player.h;
    player.safeX = player.x; player.safeY = player.y; player.safePlat = false;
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
    player.rootSync = false;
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
    playSceneTransition("room");
  }

  function finishRun(victory, reason) {
    var run = G.run;
    if (!run) return;
    if (run.stage < 1) { quitToMenu(); return; }   // 大厅 / 训练房里没有可结算的本局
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
      stageName: STAGES[run.stage - 1] ? STAGES[run.stage - 1].name : "回廊大厅"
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
    playSceneTransition("result");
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
      "<div><span>抵达</span><b>第 " + r.stage + "/" + STAGES.length + " 层 · " + world.name + " · " + r.stageName + "</b></div>" +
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
        icon: world.id === "eclipse" ? "☄" : world.id === "abyss" ? "◈" : world.id === "garden" ? "❖" : world.id === "origin" ? "✹" : "✦",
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

  /* 地形起伏：在原有平台之外叠加「山峰阶梯 + 山间峡谷」平台组，让可行走地形有上下层次 */
  function layoutRidges(list, worldW, rng) {
    function free(x, y, w) {
      for (var i = 0; i < list.length; i++) {
        var o = list[i];
        if (!(x + w + 22 < o.x || x > o.x + o.w + 22) && Math.abs(y - o.y) < 26) return false;
      }
      return true;
    }
    function put(x, y, w) {
      x = clamp(Math.round(x), 72, worldW - 104 - w);
      if (!free(x, y, w)) return;
      list.push({ x: x, y: Math.round(y), w: Math.round(w), seed: Math.floor(rng() * 100000), ridge: 1 });
    }
    var peaks = 3 + (worldW > 1300 ? 1 : 0);
    for (var c = 0; c < peaks; c++) {
      var cx = worldW * (0.13 + (c + 0.5) / peaks * 0.7) + (rng() * 36 - 18);
      var peakH = 138 + Math.floor(rng() * 16);
      // 山峰三段阶梯：左坡、峰顶、右坡
      put(cx - 64, 196, 34); put(cx - 40, 170, 36); put(cx - 18, peakH, 34);
      put(cx + 28, 168, 36); put(cx + 58, 194, 30);
      // 山间峡谷：两侧高、中间低的凹谷
      if (c % 2 === 0) { put(cx + 96, 198, 24); put(cx + 112, 178, 24); put(cx + 134, 202, 28); }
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
    } else if (b === "myco") {
      add(0.1, 194, 44, 1); add(0.26, 168, 34, 2); add(0.43, 148, 32, 3); add(0.6, 168, 34, 4); add(0.76, 190, 44, 5); add(0.9, 152, 34, 6);
    } else if (b === "amber") {
      add(0.2, 186, 72, 1); add(0.5, 154, 62, 2); add(0.8, 186, 72, 3); add(0.35, 118, 48, 4); add(0.65, 118, 48, 5);
    } else if (b === "frostbell") {
      add(0.15, 190, 64, 1); add(0.38, 162, 38, 2); add(0.62, 162, 38, 3); add(0.85, 190, 64, 4); add(0.5, 122, 46, 5);
    } else if (b === "gale") {
      add(0.12, 188, 48, 1); add(0.28, 154, 44, 2); add(0.46, 124, 46, 3); add(0.64, 154, 44, 4); add(0.82, 184, 48, 5); add(0.7, 196, 40, 6);
    } else if (b === "starforge") {
      add(0.16, 190, 56, 1); add(0.32, 146, 46, 2); add(0.5, 112, 42, 3); add(0.68, 146, 46, 4); add(0.84, 184, 56, 5);
    } else if (b === "lotus") {
      add(0.2, 194, 92, 1); add(0.5, 168, 72, 2); add(0.78, 194, 92, 3); add(0.34, 136, 44, 4); add(0.66, 136, 44, 5);
    } else if (b === "bone") {
      add(0.12, 182, 52, 1); add(0.36, 152, 46, 2); add(0.6, 124, 40, 3); add(0.8, 164, 48, 4); add(0.84, 190, 44, 5);
    } else if (b === "void") {
      add(0.25, 188, 40, 1); add(0.42, 150, 38, 2); add(0.58, 150, 38, 3); add(0.75, 188, 40, 4); add(0.5, 112, 36, 5); add(0.1, 164, 36, 6);
    } else if (b === "blight") {
      add(0.14, 196, 46, 1); add(0.34, 174, 40, 2); add(0.56, 160, 44, 3); add(0.78, 178, 40, 4); add(0.9, 150, 34, 5); add(0.46, 128, 36, 6);
    } else if (b === "genesis") {
      add(0.18, 190, 78, 1); add(0.4, 150, 54, 2); add(0.6, 150, 54, 3); add(0.82, 190, 78, 4); add(0.5, 106, 48, 5);
    }
    if (out.length) {
      layoutRidges(out, worldW, rng);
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
    layoutRidges(room.platforms, worldW, rng);
  }

  /* ---------- 地形系统：15 种地形分属 5 张大地图，每图 3 种专属地形，全部程序化绘制 ---------- */
  var TERRAIN_DEFS = {
    oil: { name: "油污滑地", color: "#5fa88a", hint: "低摩擦，停不住" },
    rivet: { name: "铆钉传送带", color: "#d8a35a", hint: "持续向一侧推送" },
    steam: { name: "蒸汽泄压阀", color: "#bfe9ff", hint: "周期性向上喷射" },
    glass: { name: "碎镜地面", color: "#c8eaff", hint: "久站后碎裂伤害" },
    star: { name: "星砂地", color: "#9e8cff", hint: "低重力，落得慢" },
    prism: { name: "棱镜光带", color: "#ffe8ff", hint: "周期性竖直光束" },
    current: { name: "暗流", color: "#4fb8c8", hint: "方向来回推拉" },
    bubble: { name: "气泡泉", color: "#8fe6ff", hint: "持续向上托举" },
    barnacle: { name: "藤壶礁", color: "#d6b38a", hint: "接触伤害与击退" },
    moss: { name: "回春苔", color: "#8ef0a8", hint: "缓慢恢复生命" },
    thorn: { name: "荆棘藤", color: "#b6ff7a", hint: "伤害并黏住脚" },
    pollen: { name: "花粉雾", color: "#ffd166", hint: "减速并随机漂移" },
    gravity: { name: "重力晶", color: "#9d8cff", hint: "重力显著增强" },
    crystal: { name: "晶簇跳板", color: "#7ef0ff", hint: "落地弹起" },
    rune: { name: "虚空符文", color: "#f0c8ff", hint: "踩上后在符文间传送" }
  };
  var TERRAIN_WORLDS = [
    ["oil", "rivet", "steam", "oil"],
    ["glass", "star", "prism", "star"],
    ["current", "bubble", "barnacle", "current"],
    ["moss", "thorn", "pollen", "moss"],
    ["gravity", "crystal", "rune", "rune"]
  ];
  function terrainWorldIndex(stage) { return clamp(Math.floor((stage - 1) / 5), 0, 4); }
  /* ---------- 分块实体地面：地块顶面即站立面，块与块之间是可掉落的峡谷 ---------- */
  var STEP_UP = 12;            // 玩家 / Boss 能直接迈上的台阶高度
  var PIT_FALL_Y = H + 16;     // 坠入峡谷的判定线（掉出屏幕底部）
  function groundAt(room, x) {
    if (!room || !room.blocks || !room.blocks.length) return GY;
    for (var i = 0; i < room.blocks.length; i++) {
      var b = room.blocks[i];
      if (x >= b.x && x <= b.x + b.w) return b.y;
    }
    return null;
  }
  function groundOr(room, x) { var y = groundAt(room, x); return y == null ? GY : y; }
  // 找离目标 x 最近的、顶面为 GY 的实心平地块中心（保证小怪/地形贴片站在可站立的平地面）
  function groundFlatX(room, x, span) {
    if (!room || !room.blocks || !room.blocks.length) return x;
    var half = (span || 16) / 2, best = null, bestD = 1e9;
    for (var i = 0; i < room.blocks.length; i++) {
      var b = room.blocks[i];
      if (b.y !== GY || b.w < span + 8) continue;
      var cx = clamp(x, b.x + half + 4, b.x + b.w - half - 4);
      var d = Math.abs(cx - x);
      if (d < bestD) { bestD = d; best = cx; }
    }
    return best == null ? clamp(x, 20, room.worldW - 20) : best;
  }

  function layoutGround(room, rng, worldW, type) {
    room.blocks = [];
    room.pits = [];
    var blocks = room.blocks;
    function put(x, y, w) { w = Math.round(w); if (w <= 0) return; blocks.push({ x: Math.round(x), y: Math.round(y), w: w }); }
    function hill(x, w) {
      var peak = 20 + Math.floor(rng() * 10);
      var top = Math.round(w * 0.34);
      var sw = (w - top) / 4;
      var seq = [8, 16, peak, 16, 8];
      for (var s = 0; s < 5; s++) { put(x, GY - seq[s], s === 2 ? top : sw); x += s === 2 ? top : sw; }
    }
    if (type === "shop" || type === "rest" || type === "treasure") { put(0, GY, worldW); return; }
    if (type === "boss") {
      // Boss 场地：连续缓坡，无坑；两端平石板保证入场与 Boss 初始位稳定
      var endPad = 190, startX = 210, endX = worldW - endPad;
      var segs = [0, 8, 16, 8, 0, 8, 14, 8, 0];
      put(0, GY, startX);
      var stepW = (endX - startX) / segs.length, bx = startX;
      for (var si = 0; si < segs.length; si++) { put(bx, GY - segs[si], stepW); bx += stepW; }
      put(endX, GY, worldW - endX);
      blocks.sort(function (a, b) { return a.x - b.x; });
      return;
    }
    // 普通房间：平地面 + 山脊阶梯 + 峡谷（坑）；中心与两端保持平地（宝箱/传送门/出生区）
    var startPad = 300, endPad = 190;
    var center = worldW * 0.5, centerHalf = 66;
    put(0, GY, startPad);
    put(center - centerHalf, GY, centerHalf * 2);
    put(worldW - endPad, GY, endPad);
    var spans = [[startPad, center - centerHalf], [center + centerHalf, worldW - endPad]];
    for (var sp = 0; sp < spans.length; sp++) {
      var x0 = spans[sp][0], x1 = spans[sp][1], len = x1 - x0;
      if (len < 90) { if (len > 0) put(x0, GY, len); continue; }
      var withPit = len > 230;
      var hillW = Math.min(104, Math.max(0, Math.floor(len * 0.34)));
      var pitW = withPit ? clamp(Math.floor(len * 0.16), 50, 70) : 0;
      if (hillW + pitW > len - 60) hillW = Math.max(0, len - pitW - 60);
      if (hillW < 60) hillW = 0;
      if (hillW + pitW > len - 40) pitW = 0;
      var flat = len - hillW - pitW;
      var x = x0;
      if (hillW > 0) {
        var pre = Math.floor(flat * 0.3);
        put(x, GY, pre); x += pre;
        hill(x, hillW); x += hillW;
        var post = flat - pre;
        if (pitW > 0) {
          var p1 = Math.max(0, Math.min(Math.floor(post * 0.55), post - 30));
          put(x, GY, p1); x += p1;
          x += pitW;
          if (x1 - x > 0) put(x, GY, x1 - x);
        } else {
          put(x, GY, post); x += post;
        }
      } else if (pitW > 0) {
        var left = Math.floor(flat * 0.5);
        put(x, GY, left); x += left + pitW;
        if (x1 - x > 0) put(x, GY, x1 - x);
      } else {
        put(x, GY, len);
      }
      var last = blocks[blocks.length - 1];
      if (last && last.x + last.w < x1) put(last.x + last.w, GY, x1 - (last.x + last.w));
    }
    blocks.sort(function (a, b) { return a.x - b.x; });
    // 取整造成的 1~2px 缝隙并回相邻地块，避免误判成坑
    for (var bi = 1; bi < blocks.length; bi++) {
      var prev = blocks[bi - 1], cur = blocks[bi], pe = prev.x + prev.w;
      if (cur.x > pe && cur.x - pe <= 2) prev.w += cur.x - pe;
    }
    room.pits = [];
    for (var pi = 1; pi < blocks.length; pi++) {
      var pb = blocks[pi - 1], cb = blocks[pi], px = pb.x + pb.w;
      if (cb.x > px + 1) room.pits.push({ x: px, w: cb.x - px });
    }
  }

  function buildTerrain(room, rng, stage) {
    room.terrain = [];
    if (!(room.type === "combat" || room.type === "elite" || room.type === "cursed" || room.type === "treasure" || room.type === "boss")) return;
    var types = TERRAIN_WORLDS[terrainWorldIndex(stage)];
    var fxs = [0.08, 0.25, 0.42, 0.58, 0.75, 0.92];
    var ws = [88, 66, 96, 68, 90, 70];
    var blocks = (room.blocks || []).slice().sort(function (a, b) { return a.x - b.x; });
    var used = [];
    function clash(a, b) { return !(a.x + a.w + 6 <= b.x || a.x >= b.x + b.w + 6); }
    for (var i = 0; i < 6; i++) {
      var w = ws[i], type = types[i % 4];
      var want = room.worldW * fxs[i] - w / 2;
      var best = null, bestScore = 1e9;
      for (var bi = 0; bi < blocks.length; bi++) {
        var b = blocks[bi];
        if (b.w < w + 12) continue;
        var cands = [clamp(want, b.x + 6, b.x + b.w - w - 6), Math.round(b.x + (b.w - w) / 2)];
        for (var ci = 0; ci < cands.length; ci++) {
          var cand = { x: Math.round(cands[ci]), w: w, y: b.y };
          var bad = false;
          for (var ui = 0; ui < used.length; ui++) if (clash(cand, used[ui])) { bad = true; break; }
          if (bad) continue;
          var score = Math.abs(cand.x - want) + (b.y === GY ? 0 : 40);
          if (score < bestScore) { bestScore = score; best = cand; }
        }
      }
      if (!best) {
        for (var bj = 0; bj < blocks.length && !best; bj++) {
          var bb = blocks[bj];
          if (bb.w < 44) continue;
          var w2 = Math.min(w, bb.w - 10);
          for (var off = 0; off + w2 <= bb.w - 8; off += 16) {
            var c2 = { x: bb.x + 5 + off, w: w2, y: bb.y }, ok2 = true;
            for (var uj = 0; uj < used.length; uj++) if (clash(c2, used[uj])) { ok2 = false; break; }
            if (ok2) { best = c2; break; }
          }
        }
      }
      if (!best) continue;
      used.push(best);
      room.terrain.push({ type: type, x: best.x, w: best.w, y: best.y, phase: rng() * 6.283, dir: i % 2 ? 1 : -1 });
    }
  }
  function terrainAt(room, p) {
    if (!room || !room.terrain || !p || !p.onGround || p.onPlatform) return null;
    var cx = p.x + p.w / 2;
    for (var i = 0; i < room.terrain.length; i++) {
      var tr = room.terrain[i];
      if (cx >= tr.x && cx <= tr.x + tr.w) return { type: tr.type, entry: tr };
    }
    return null;
  }

  function generateRoom(stage, type, run, roomIndex) {
    var info = STAGES[stage - 1];
    var rng = mulberry32((run.seed + Math.imul(stage + 1, 2654435761) + Math.imul(roomIndex + 1, 40503) + hashStr(type) * 31) >>> 0);
    var boss = type === "boss";
    var worldW = boss ? 800 : type === "shop" ? 620 : type === "rest" ? 600 : type === "treasure" ? 700 : (1080 + stage * 28 + (type === "elite" ? 80 : 0));
    var room = {
      stage: stage,
      type: type,
      biome: info.biome,
      name: info.name,
      worldW: worldW,
      seed: (run.seed + Math.imul(stage + 1, 7919) + Math.imul(roomIndex + 1, 104729) + hashStr(type) * 17) >>> 0,
      platforms: [],
      blocks: [],
      pits: [],
      terrain: [],
      enemies: [],
      pickups: [],
      particles: [],
      floaters: [],
      bolts: [],
      marks: [],
      zones: [],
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
      hazardTune: info.hazardTune || null,
      beams: [],
      hazardTick: 0,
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
    layoutGround(room, rng, worldW, type);
    buildTerrain(room, rng, stage);

    if (type === "shop") room.vendor = { x: Math.round(worldW * 0.46) };
    if (type === "rest") room.fire = { x: Math.round(worldW * 0.46), used: false };
    if (type === "treasure") room.pedestal = { x: Math.round(worldW * 0.46), used: false, treasure: true };
    if (type === "cursed") room.chest = { x: Math.round(worldW * 0.5), opened: false };

    if (boss) {
      room.enemies.push(makeBoss(worldW - 180, stage));
    } else if (type === "combat" || type === "elite" || type === "cursed") {
      var defs = [];
      if (type === "elite") {
        if (stage >= 16 && info.pool) {
          var eliteMap = {
            myco: "capmatron", amber: "honeykeeper", frostbell: "rimeshield", gale: "stormmonk",
            starforge: "furnace", lotus: "pondshield", bone: "skullmancer", void: "singularity",
            blight: "plaguebearer", genesis: "titanmaw"
          };
          var eliteT2 = eliteMap[info.biome] || info.pool[0];
          defs.push({ t: eliteT2, elite: true });
          var eliteCount = 3 + Math.min(2, Math.floor((stage - 16) / 3));
          for (var eci = 1; eci < eliteCount; eci++) {
            defs.push({ t: info.pool[(eci + stage) % info.pool.length] });
          }
        } else {
          var eliteT = stage <= 2 ? (stage === 1 ? "guard" : "spitter") : stage <= 4 ? (stage === 3 ? "guard" : "totem") : stage <= 6 ? (stage === 5 ? "guard" : "brute") : stage === 7 ? "hound" : stage === 8 ? "totem" : "brute";
          defs.push({ t: eliteT, elite: true });
          defs.push({ t: stage >= 5 ? "hound" : "husk" });
          defs.push({ t: "bat" });
          if (stage >= 2) defs.push({ t: stage >= 7 ? "wisp" : "spitter" });
          if (stage >= 4) defs.push({ t: stage >= 7 ? "totem" : "guard" });
          if (stage >= 6) defs.push({ t: stage >= 8 ? "brute" : "hound" });
        }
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
        var ew = (ENEMY_BASE[d.t] && ENEMY_BASE[d.t].w) || 16;
        x = groundFlatX(room, x + ew / 2, ew + 14) - ew / 2;
        x = clamp(x, 80, worldW - 20 - ew);
        room.enemies.push(makeEnemy(d.t, x, stage, !!d.elite));
      });
    }

    return room;
  }

  function makeEnemy(type, x, stage, elite) {
    var base = ENEMY_BASE[type];
    var hp = Math.round(base.hp * HP_SCALE * (1 + (stage - 1) * TUNE.enemyHpGrowth) * (1 + (elite ? 0.55 : 0)));
    var dmg = Math.round(base.dmg * (1 + (stage - 1) * TUNE.enemyDmgGrowth) * (elite ? 1.2 : 1));
    var df = (G.run && G.run.diff) || DIFFS[1];
    hp = Math.max(1, Math.round(hp * df.hp));
    dmg = Math.max(1, Math.round(dmg * df.dmg));
    var fly = !!base.fly || type === "bat" || type === "wisp";
    var e = {
      type: type,
      stageRef: stage,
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
      speed: base.speed + stage * TUNE.enemySpdGrowth + (elite ? 5 : 0),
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
      shieldUp: type === "guard" || !!base.block,
      shieldBreakT: 0,
      shieldWear: 0,
      shieldFlash: 0,
      hitOnce: false,
      bob: Math.random() * TAU,
      baseY: 0,
      burstT: 0,
      homeX: Math.max(20, x),
      name: base.name || "",
      shape: base.shape || "",
      color: base.color || "",
      accent: base.accent || "",
      ai: base.ai || "",
      atk: base.atk || "",
      block: !!base.block,
      trait: base.trait || "",
      enrage: !!base.enrage,
      enraged: false,
      summon: base.summon || "",
      bullet: base.bullet || "",
      fly: !!fly,
      minion: !!base.minion,
      range: base.range || 0,
      coolMax: base.cool || 1.8,
      morph: !!base.ai,
      aiT: Math.random() * 2,
      stateT: 0,
      actionCd: 0.4 + Math.random() * 0.8,
      sign: null,
      signCd: 0.8 + Math.random() * 1.1,
      actionT: 0,
      actionKind: "",
      actionHit: false,
      actionX: 0,
      actionY: 0,
      facingLock: 0,
      bleedT: 0, bleedDps: 0,
      burnT: 0, burnDps: 0,
      poisonT: 0, poisonDps: 0,
      slowT: 0, slowMul: 1,
      dotTick: 0,
      invuln: 0,
      hidden: false,
      anchorY: (fly ? 96 + Math.random() * 42 : GY - base.h)
    };
    e.baseY = e.y;
    e.anchorY = e.y;
    if (type === "spitter") e.mode = "move";
    preloadEnemyAtlas(e);
    return e;
  }

  /* 血量取资料包对应 Boss 的 0 BSC 基础血量；origin（收藏家）原包未给出，取其余四个的中位 4950 */
  var BOSS_CFG = {
      /* 血量取资料包对应 Boss 的 0 BSC 基础血量；origin（收藏家）原包未给出，取其余四个的中位 4950 */
      warden: { w: 52, h: 68, hp: 5900, dmg: 16, speed: 40, summon: 2 },
      oracle: { w: 50, h: 66, hp: 2500, dmg: 17, speed: 38, summon: 2 },
      mother: { w: 58, h: 78, hp: 12000, dmg: 20, speed: 44, summon: 3 },
      artificer: { w: 54, h: 72, hp: 4000, dmg: 21, speed: 36, summon: 3 },
      origin: { w: 60, h: 80, hp: 4950, dmg: 24, speed: 42, summon: 4 }
    };
  function makeBoss(x, stage) {
    var info = STAGES[(stage || 5) - 1] || STAGES[4];
    var variant = info.bossVariant || "warden";
    var finalBoss = !!info.final;
    var bossCfg = BOSS_CFG[variant] || BOSS_CFG.warden;
    var scale = 1 + Math.max(0, stage - 1) * 0.025;
    var dfb = (G.run && G.run.diff) || DIFFS[1];
    scale *= dfb.hp;
    var boss = {
      type: "boss", stageRef: stage, x: x, y: GY - bossCfg.h, w: bossCfg.w, h: bossCfg.h, vx: 0, vy: 0,
      facing: -1, hp: Math.round(bossCfg.hp * scale), maxHp: Math.round(bossCfg.hp * scale), dmg: Math.max(1, Math.round(bossCfg.dmg * (1 + Math.max(0, stage - 1) * 0.015) * dfb.dmg)), speed: bossCfg.speed,
      mode: "intro", t: 0, phase: 1, invuln: 0, hitFlash: 0,
      dead: false, deadT: 0, elite: false, onGround: true,
      shieldUp: false, hitOnce: false, lastAction: "", summonLeft: bossCfg.summon,
      variant: variant, finalBoss: finalBoss, name: info.bossName || "回廊看守者",
      stunT: 0, shieldT: 0, bleedT: 0, bleedDps: 0, burnT: 0, burnDps: 0, poisonT: 0, poisonDps: 0,
      slowT: 0, slowMul: 1, dotTick: 0, fly: false, specialT: 2.5, specialKind: "", actionT: 0,
      bossAtk: null, bossData: {}, bossOrbit: 0
    };
    preloadEnemyAtlas(boss);
    return boss;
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
    var room = G.run && G.run.room;
    if (!room) return;
    var arr = room.particles;
    if (arr.length > 280) arr.splice(0, arr.length - 280);
    var speed = opts.speed || 120;
    var baseLife = opts.life || 0.4;
    var baseSize = opts.size;
    var color = opts.color || "#ffffff";
    var gravity = opts.gravity == null ? 260 : opts.gravity;
    var up = opts.up || 0;
    for (var i = 0; i < count; i++) {
      var a = Math.random() * TAU;
      var sp = speed * (0.35 + Math.random() * 0.75);
      var life = baseLife * (0.65 + Math.random() * 0.5);
      arr.push({
        x: x + (Math.random() * 6 - 3), y: y + (Math.random() * 6 - 3),
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - up,
        life: life, maxLife: life,
        size: baseSize || (Math.random() < 0.3 ? 2 : 1),
        color: color, gravity: gravity, bounce: true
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
      player.vy = -TUNE.doubleJumpV;
      player.airJumps = 0;
      spawnParticles(player.x + player.w / 2, player.y + player.h, 6, { color: "#7ef0ff", speed: 85, life: 0.24, gravity: 0, size: 1 });
      sfx("dbljump");
    } else {
      player.vy = -TUNE.jumpV;
      player.onGround = false;
      player.onPlatform = false;
      player.coyote = 0;
      player.airJumps = 1;
      player.airRolls = 1;
      spawnDust(player.x + player.w / 2, GY, 4);
      sfx("jump");
    }
  }

  /* 统一弹药系统（已确认默认值）：投掷类 1 发，弓类（quickbow/初学者之弓）6 发；每 3 秒回 1 发 */
  function ammoBase(key) {
    if (key === "exp_ranged_77" || key === "exp_ranged_79" || key === "exp_ranged_96" || key === "exp_ranged_97") return 1;
    if (key === "quickbow" || key === "exp_ranged_70") return 6;
    return 0;
  }
  function ammoMaxFor(w) { var b = ammoBase(w && w.key); if (!b) return 0; return b + (w.affixAmmoPlus || 0); }
  function getAmmo(run, w) { var b = ammoBase(w.key); if (!b) return Infinity; run.ammo = run.ammo || {}; if (run.ammo[w.key] == null) run.ammo[w.key] = ammoMaxFor(w); return run.ammo[w.key]; }

  function startAttack(idx) {
    var run = G.run;
    var w = WEAPONS[run.weapon];
    // 武器图集（以及带投射物武器的 proj 图集）没就绪就不开始这一招：
    // 动画只用该武器自己的帧，绝不打到一半退回共享的程序化小人
    if (!sprSetsReady(attackSpriteSets(w))) { ensureAttackSprites(w); return false; }
    idx = idx % w.combo.length;
    if (w.mechNoAttack) return false;
    if (w.mechCharge && !player.chargeRelease) return false;
    if (player.chargeRelease) player.chargeRelease = false;
    if (w.mechBeforeAttack && w.mechBeforeAttack(player, run, idx, w) === false) return false;
    if (ammoBase(w.key)) {
      var amNow = getAmmo(run, w);
      if (amNow <= 0) { spawnFloater(player.x + player.w / 2, player.y - 10, "弹药耗尽", "#ffd166", 9); sfx("deny"); return false; }
      run.ammo[w.key] = amNow - 1;
    }
    var s = w.combo[idx];
    var tm = strikeInfo(s, w);
    player.attack = { t: 0, dur: tm.dur, hitAt: tm.hitAt, lockEnd: tm.lockEnd, animEnd: tm.animEnd, pre: tm.pre, ft: tm.ft, n: tm.n, post: tm.post, idx: idx, s: s, hitDone: false, queued: false };
    if (player.offhandActive) player.attack.offhand = true;
    player.attackCd = s.cd || 0;
    if ((w.affixShieldUse || (w.affixHas && w.affixHas("使用护盾"))) && player) player.globalShieldT = Math.max(player.globalShieldT || 0, 1.0);
    player.comboTimer = 0;
    player.lastStrike = { idx: idx, t: player.animT };
    if (w.kind !== "ranged") sfx(s.heavy ? "heavy" : "swing");
    return true;
  }

  function applyStatus(e, eff) {
    if (!eff || !e || e.dead) return;
    if (eff.type === "bleed") {
      e.bleedT = Math.max(e.bleedT || 0, eff.dur || 2);
      e.bleedDps = Math.max(e.bleedDps || 0, eff.dps || 2);
    } else if (eff.type === "burn") {
      e.burnT = Math.max(e.burnT || 0, eff.dur || 2);
      e.burnDps = Math.max(e.burnDps || 0, eff.dps || 2);
    } else if (eff.type === "poison") {
      e.poisonT = Math.max(e.poisonT || 0, eff.dur || 2);
      e.poisonDps = Math.max(e.poisonDps || 0, eff.dps || 2);
      e.poisonStacks = Math.min(9, (e.poisonStacks || 0) + 1);
    } else if (eff.type === "oil") {
      e.oiledT = Math.max(e.oiledT || 0, eff.dur || 20);
    } else if (eff.type === "wet") {
      e.wetT = Math.max(e.wetT || 0, eff.dur || 6);
    } else if (eff.type === "root") {
      var rd = eff.dur || 2; if (e.type === "boss") rd = Math.min(rd, 0.8);
      e.rootT = Math.max(e.rootT || 0, rd); e.stunT = Math.max(e.stunT || 0, rd);
    } else if (eff.type === "chill") {
      e.slowT = Math.max(e.slowT || 0, eff.dur || 2);
      e.slowMul = Math.min(e.slowMul == null ? 1 : e.slowMul, eff.mul || 0.6);
    } else if (eff.type === "stun" || eff.type === "shock") {
      var st = eff.dur || 0.4;
      if (e.type === "boss") st = Math.min(st, 0.28);
      e.stunT = Math.max(e.stunT || 0, st);
      if (e.type !== "boss") { e.actionT = 0; e.actionKind = ""; }
    }
  }

  /* 玩家侧地面区域（火池/油池/延迟落点/墓碑等）：与敌方 room.zones 分开，只伤害敌人 */
  function spawnAllyZone(room, x, y, spec) {
    if (!room || !spec) return;
    room.az = room.az || [];
    var gy = y == null ? groundOr(room, x) : y;
    room.az.push({
      x: x, y: gy == null ? GY : gy, r: spec.r || 26, t: spec.t || 2, maxT: spec.t || 2,
      delay: spec.delay || 0, once: !!spec.once, dps: spec.dps || 0, dmg: spec.dmg || 0,
      tick: spec.tick || 0.35, tickT: 0, color: spec.color || "#ff9c4a", knock: spec.knock == null ? 80 : spec.knock,
      alwaysCrit: !!spec.alwaysCrit, fired: false, propagate: spec.propagate || 0, depth: spec.depth || 0
    });
  }
  function updateAllyZones(room, dt) {
    if (!room || !room.az || !room.az.length) return;
    var keep = [];
    for (var i = 0; i < room.az.length; i++) {
      var z = room.az[i];
      if (z.once) {
        z.delay -= dt;
        if (z.delay <= 0 && !z.fired) {
          z.fired = true;
          var zKilled = [];
          room.enemies.slice().forEach(function (e) {
            if (e.dead) return;
            if (dist(z.x, z.y, e.x + e.w / 2, e.y + e.h / 2) <= z.r + Math.max(e.w, e.h) * 0.4) { var wasDead = e.dead; hitEnemy(e, z.dmg, { kind: "skill", knock: z.knock, srcX: z.x, srcY: z.y, color: z.color, alwaysCrit: z.alwaysCrit }); if (!wasDead && e.dead) zKilled.push(e); }
          });
          if (z.propagate && (z.depth || 0) < 2) zKilled.forEach(function (ke) { spawnAllyZone(room, ke.x + ke.w / 2, null, { r: 36, t: 0.45, delay: 0.35, once: true, dmg: z.dmg, color: z.color, knock: z.knock || 80, propagate: z.propagate, depth: (z.depth || 0) + 1 }); });
          spawnParticles(z.x, z.y, 14, { color: z.color, speed: 180, life: 0.4, gravity: 120 });
          G.shake = Math.max(G.shake, 1.8);
        }
        if (!z.fired) keep.push(z);
      } else {
        z.t -= dt; z.tickT -= dt;
        if (z.tickT <= 0) {
          z.tickT = z.tick;
          var tickDmg = Math.max(1, Math.round(z.dps * z.tick));
          room.enemies.slice().forEach(function (e2) {
            if (e2.dead) return;
            if (dist(z.x, z.y, e2.x + e2.w / 2, e2.y + e2.h / 2) <= z.r + Math.max(e2.w, e2.h) * 0.4) hitEnemy(e2, tickDmg, { kind: "skill", knock: 8, srcX: z.x, srcY: z.y, color: z.color, alwaysCrit: !!z.alwaysCrit });
          });
        }
        if (z.t > 0) keep.push(z);
      }
    }
    room.az = keep;
  }
  function drawAllyZones(room, time) {
    if (!room || !room.az || !room.az.length) return;
    for (var i = 0; i < room.az.length; i++) {
      var z = room.az[i];
      var prog = z.once ? clamp(1 - z.delay / 0.6, 0, 1) : clamp(z.t / (z.maxT || 2), 0, 1);
      ctx.save();
      ctx.strokeStyle = rgba(z.color, 0.35 + 0.2 * Math.sin(time * 7 + i));
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(z.x, z.y - 3, z.r * (z.once ? 0.6 + 0.4 * prog : 1), z.r * 0.3, 0, 0, TAU); ctx.stroke();
      ctx.fillStyle = rgba(z.color, 0.08 + 0.06 * Math.sin(time * 6 + i));
      ctx.fill();
      if (z.once) { ctx.strokeStyle = rgba(z.color, 0.8); ctx.beginPath(); ctx.ellipse(z.x, z.y - 3, z.r * prog, z.r * 0.3 * prog, 0, 0, TAU); ctx.stroke(); }
      ctx.restore();
    }
  }

  function chainLightning(srcX, srcY, source, count, dmg, color) {
    var run = G.run;
    var room = run && run.room;
    if (!room || count <= 0) return;
    var hitSet = [];
    if (source) hitSet.push(source);
    var px = srcX;
    var py = srcY;
    for (var c = 0; c < count; c++) {
      var best = null;
      var bestD = 150;
      for (var i = 0; i < room.enemies.length; i++) {
        var e = room.enemies[i];
        if (!e || e.dead || hitSet.indexOf(e) >= 0) continue;
        var ex = e.x + e.w / 2;
        var ey = e.y + e.h / 2;
        var dd = dist(px, py, ex, ey);
        if (dd < bestD) { bestD = dd; best = e; }
      }
      if (!best) break;
      hitSet.push(best);
      var bx = best.x + best.w / 2;
      var by = best.y + best.h / 2;
      spawnBolt(px, py, bx, by, color || "#ffe28a", 0.2);
      spawnParticles(bx, by, 4, { color: color || "#ffe28a", speed: 85, life: 0.22, gravity: 0, size: 1 });
      sfx("parry_hit");
      hitEnemy(best, dmg || 7, { kind: "chain", srcX: px, srcY: py, noChain: true, knock: 10 });
      px = bx;
      py = by;
    }
  }

  function performAttackHit(s, idx) {
    var run = G.run;
    var p = player;
    var room = run.room;
    var w = WEAPONS[run.weapon];
    var pcx = p.x + p.w / 2;
    var pcy = p.y + p.h / 2;
    var trait = w.trait || "";
    var alwaysCrit = !!s.alwaysCrit;
    var critIf = "";
    var dmgMul = 1;
    if (trait === "chain") {
      dmgMul = 1 + w.perHit * Math.min(Math.round(w.max / w.perHit), p.chainHits || 0);
      if ((p.chainHits || 0) >= w.critAt) alwaysCrit = true;
    } else if (trait === "back") critIf = "back";
    else if (trait === "front") critIf = "front";
    else if (trait === "stunned") critIf = "stunned";
    else if (trait === "rooted") critIf = "rooted";
    else if (trait === "multi" || trait === "multiKill") critIf = "multi";
    else if (trait === "rollParry") { if (p.rollParryT > 0) alwaysCrit = true; }
    else if (trait === "parryBuff") { if (p.parryBuffT > 0) alwaysCrit = true; }
    else if (trait === "noHurt") { if ((p.noHurtT || 0) >= 15) alwaysCrit = true; }
    else if (trait === "repeatLast") {
      var ls = p.lastStrike;
      if (idx === 3 && ls && ls.idx === 2 && p.animT - ls.t < 1.6) alwaysCrit = true;
    } else if (trait === "skewer") { if (idx > 0 && (p.skewerCrit || 0) > 0) alwaysCrit = true; }
    if (trait === "multiKill" && (p.lanceBuffT || 0) > 0) alwaysCrit = true;
    if (!critIf && w.mechCritIf) critIf = w.mechCritIf;
    if (w.mechCritSelf && w.mechCritSelf(p, run, idx, w)) alwaysCrit = true;
    if (w.mechDmgMul) dmgMul *= w.mechDmgMul(p, run, idx, w);
    if (s.fx && p.attack) {
      spawnSprFx(room, s.fx, pcx, p.y + p.h, p.facing, w.color, Math.max(0.16, p.attack.animEnd - p.attack.hitAt + 0.06), w.atlas);
      if (s.both) spawnSprFx(room, s.fx, pcx, p.y + p.h, -p.facing, w.color, Math.max(0.16, p.attack.animEnd - p.attack.hitAt + 0.06), w.atlas);
    }

    if ((w.key === "exp_ranged_69" || w.key === "exp_heavy_66") && (p.pairCd || 0) <= 0) {
      var pMate = w.key === "exp_ranged_69" ? "exp_heavy_66" : "exp_ranged_69";
      var pMain = (p.offhandActive && p.offhandActive.main) ? p.offhandActive.main : run.weapon;
      var pairedHL = (pMain === "exp_ranged_69" && run.weapon2 === "exp_heavy_66") || (pMain === "exp_heavy_66" && run.weapon2 === "exp_ranged_69");
      if (pairedHL) { var mwHL = WEAPONS[pMate]; if (mwHL) { p.pairCd = 0.22; if (mwHL.shot) fireSprProjectile(room, p, mwHL.shot, { dmg: Math.max(3, Math.round((mwHL.combo[0].dmg || 20) * 0.5)) }, mwHL, pcx + p.facing * 10, pcy - 2, 0, p.facing, {}); } }
    }
    if (w.key === "exp_ranged_88") {
      var gy88 = groundOr(room, pcx);
      room.enemies.slice().forEach(function (e) {
        if (e.dead) return;
        var dx = (e.x + e.w / 2) - pcx;
        if (dx * p.facing < -10 || Math.abs(dx) > 132) return;
        if (Math.abs((e.y + e.h / 2) - pcy) > 46) return;
        if ((e.freezeT || 0) > 0) return;
        hitEnemy(e, s.dmg, { kind: "ranged", freeze: 3, knock: 20, srcX: pcx, srcY: pcy, color: w.color });
      });
      spawnParticles(pcx + p.facing * 34, pcy, 14, { color: "#c9f5ff", speed: 160, life: 0.36, gravity: 0 });
      sfx("shoot");
      return;
    }
    if (w.kind === "ranged") { performRangedHit(w, s, idx, pcx, pcy); return; }

    var reach = s.aw > 0 ? Math.min(112, s.aw * 11.5) : 30;
    var topY = -9;
    var botY = 22;
    if (s.ah > 0) {
      var hh = s.ah * 11;
      var mid = p.h * 0.5 + (s.oy || 0) * 11;
      topY = mid - hh / 2;
      botY = mid + hh / 2;
    }
    var bothSides = !!s.both;
    var frontBoxX = p.x + 2, backBoxX = p.x + p.w - 2 - reach;
    var boxY = p.y + topY;
    var boxH = botY - topY;
    var targets = [];
    room.enemies.forEach(function (e) {
      if (e.dead) return;
      if (bothSides) {
        // 前后两个方向分别做命中判定：同一敌人只结算一次，所在方向决定击退/暴击方向
        if (overlap(frontBoxX, boxY, reach, boxH, e.x, e.y, e.w, e.h) || overlap(backBoxX, boxY, reach, boxH, e.x, e.y, e.w, e.h)) targets.push(e);
      } else {
        var dir = s.back ? -p.facing : p.facing;
        var boxX = dir > 0 ? frontBoxX : backBoxX;
        if (overlap(boxX, boxY, reach, boxH, e.x, e.y, e.w, e.h)) targets.push(e);
      }
    });
    var multi = targets.length >= 2;
    var hits = 0;
    var preHp = targets.map(function (e) { return e.maxHp ? e.hp / e.maxHp : 0; });
    targets.forEach(function (e) {
      var o = {
        knock: s.knock, lift: s.lift, heavy: !!s.heavy, srcX: pcx, srcY: p.y - 6, kind: "melee",
        breaksGuard: !!(w.breaksGuard || s.breaksGuard), effect: s.effect || null, stun: s.stun || 0,
        pull: w.pull || s.pull || 0, alwaysCrit: alwaysCrit || (multi && critIf === "multi"), critIf: critIf,
        dmgMul: dmgMul, color: w.color, critMul: s.critMul || 0
      };
      if (trait === "tip" && Math.abs((e.x + e.w / 2) - pcx) >= reach * 0.62) o.alwaysCrit = true;
      hitEnemy(e, s.dmg, o);
      hits++;
    });
    if (trait === "chain" && hits) p.chainHits = (p.chainHits || 0) + hits;
    if (trait === "skewer") {
      if (idx === 0) {
        var skDist = 34;
        if (targets.length) {
          var t = targets[0];
          skDist = Math.max(34, Math.abs((t.x + (p.facing > 0 ? t.w + 3 : -p.w - 3)) - p.x));
          p.skewerCrit = 2;
          spawnParticles(t.x + t.w / 2, t.y + t.h / 2, 8, { color: w.color, speed: 120, life: 0.24, gravity: 0 });
        }
        startDash(p, skDist, 0.14);
      } else if (p.skewerCrit > 0) p.skewerCrit--;
    }
    if (w.affixDeflect || (w.affixHas && (w.affixHas("Deflect Bullets") || w.affixHas("反击子弹")))) {
      for (var di = run.projectiles.length - 1; di >= 0; di--) {
        var dpr = run.projectiles[di];
        if (!dpr || dpr.friendly === true) continue;
        if (Math.abs(dpr.x - pcx) <= reach + 34 && Math.abs(dpr.y - pcy) <= 44) { spawnParticles(dpr.x, dpr.y, 6, { color: "#b9ffe6", speed: 110, life: 0.24, gravity: 0, size: 1 }); run.projectiles.splice(di, 1); }
      }
    }
    if (w.key === "exp_ranged_69" || w.key === "exp_heavy_66") {
      var mateKey = w.key === "exp_ranged_69" ? "exp_heavy_66" : "exp_ranged_69";
      var mainK = (p.offhandActive && p.offhandActive.main) ? p.offhandActive.main : run.weapon;
      var offK = run.weapon2;
      var paired = (mainK === "exp_ranged_69" && offK === "exp_heavy_66") || (mainK === "exp_heavy_66" && offK === "exp_ranged_69");
      if (paired && (p.pairCd || 0) <= 0) { p.pairCd = 0.22; var mwP = WEAPONS[mateKey]; if (mwP && mwP.shot) fireSprProjectile(room, p, mwP.shot, { dmg: Math.max(3, Math.round((mwP.combo[0].dmg || 20) * 0.5)) }, mwP, pcx + p.facing * 10, pcy - 2, 0, p.facing, {}); }
    }
    if (w.key === "exp_heavy_42" && idx === 1 && hits) { var bw = w; var bs = w.combo[1] || w.combo[0]; G.run.projectiles.push({ friendly: true, kind: "spr", spr: "beheadedCard", x: pcx, y: pcy, vx: 0, vy: 0, dmg: Math.max(4, Math.round((bs.dmg || 20) * 0.5)), knock: 20, pierce: 99, life: 2.6, color: "#e8f4ff", hitList: [], delay: 0, gravity: 0, orbit: true, orbitR: 46, orbitSpd: 4.2, orbitA: 0, alwaysCrit: true, bookCount: 0, wkey: "exp_heavy_42", age: 0, spin: 0 }); }
    if (w.key === "exp_light_27" && idx === 3) { fireSprProjectile(room, p, { spr: "smallBolt0", speed: 460, life: 1.1, knock: 30 }, { dmg: s.dmg }, w, pcx + p.facing * 10, pcy - 2, 0, p.facing, { alwaysCrit: true, effect: { type: "burn", dps: 10, dur: 2.5 } }); }
    if (room.secret && !room.secret.found && Math.abs((pcx + p.facing * 30) - room.secret.x) <= 44) revealSecret(run, room, p);
    if (w.mechAfterHit) w.mechAfterHit(p, run, room, w, idx, hits, targets, preHp, pcx, pcy);
    if (s.dash) {
      startDash(p, s.dash, 0.12);
      spawnDust(p.x + p.w / 2, p.y + p.h, 6);
    }
    if (s.shot) fireSprProjectile(room, p, s.shot, s, w, pcx + p.facing * 10, pcy - 2, 0, p.facing);
    if (hits) {
      G.hitstop = Math.max(G.hitstop, s.heavy ? 0.06 : 0.03);
      G.shake = Math.max(G.shake, s.heavy ? 1.8 : 0.8);
      sfx(s.heavy ? "heavy" : "hit");
    }
  }

  // 冲刺位移：按速度在一小段时间内走完，不直接改坐标（不瞬移）；期间无敌
  function startDash(p, dist, dur) {
    p.dashT = dur;
    p.dashVx = p.facing * dist / dur;
    p.invuln = Math.max(p.invuln, dur + 0.08);
    p.vx = 0;
  }

  function fireSprProjectile(room, p, shot, s, w, ox, oy, ang, facing, extra) {
    var sp = shot.speed || 400;
    var pr = {
      friendly: true, kind: "spr", spr: shot.spr, x: ox, y: oy,
      vx: Math.cos(ang) * sp * facing, vy: Math.sin(ang) * sp,
      dmg: Math.max(1, Math.round(s.dmg * (shot.pelletMul || 1))), knock: shot.knock != null ? shot.knock : s.knock, lift: 0,
      pierce: shot.pierce || 0, life: shot.life || 1.1, color: w.color, hitList: [], delay: 0, gravity: 0,
      effect: shot.effect || (shot.bleed ? { type: "bleed", dps: 2.6, dur: 3 } : shot.poison ? { type: "poison", dps: 2.4, dur: 2.6 } : null),
      breaksGuard: !!shot.breaksGuard, explode: !!shot.explode, explodeR: shot.explodeR || 0,
      explodeDmg: shot.explode ? Math.round(s.dmg * 0.6) : 0, heavy: !!s.heavy, age: 0, spin: shot.spin ? 0.001 : 0,
      returning: false, travel: 0, critFar: shot.critFar || 0, critStuck: shot.critStuck || 0, critRooted: !!shot.critRooted,
      critIf: shot.critIf || (shot.critBack ? "back" : ""), freeze: shot.freeze || 0, root: shot.root || 0, wound: shot.wound || 0,
      stuck: shot.critStuck ? 1 : 0, pull: shot.pull || 0, big: !!shot.big, critMul: shot.critMul || s.critMul || 0,
      boomerang: !!shot.boomerang, homing: !!shot.homing, groundFire: shot.groundFire || null, wkey: w.key || "",
      stun: shot.stun || 0, critAfterFirst: !!shot.critAfterFirst, bounceLeft: shot.bounces || 0, gravity: shot.gravity || 0,
      critNear: shot.critNear || 0, critOnReturn: !!shot.critOnReturn, critOnFall: !!shot.critOnFall, mark: !!shot.mark,
      bounceChains: shot.bounceChains || 0, chainCount: 0, curseOnHit: !!shot.curseOnHit,
      bounceWalls: shot.bounceWalls || 0, critAfterBounce: false,
      orbit: shot.orbit || false, orbitR: shot.orbitR || 44, orbitSpd: shot.orbitSpd || 4.2, orbitA: Math.random() * TAU, bookCount: 0
    };
    if (extra) for (var k in extra) pr[k] = extra[k];
    if (player && player.chargeCrit) { pr.alwaysCrit = true; player.chargeCrit = false; }
    G.run.projectiles.push(pr);
    return pr;
  }

  function performRangedHit(w, s, idx, pcx, pcy) {
    var run = G.run;
    var p = player;
    var room = run.room;
    var shot = w.shot || s.shot;
    var ox = pcx + p.facing * 8;
    var oy = p.y + 9;
    if (w.cast === "chain") {
      if (w.key === "exp_ranged_83") {
        var eFirst = null, ebd = 230, epcx = p.x + p.w / 2, epcy = p.y + p.h / 2;
        for (var ei = 0; ei < room.enemies.length; ei++) { var eo = room.enemies[ei]; if (!eo || eo.dead) continue; var edd = dist(epcx, epcy, eo.x + eo.w / 2, eo.y + eo.h / 2); if (edd < ebd) { ebd = edd; eFirst = eo; } }
        if (!eFirst) { sfx("shoot"); return; }
        var efx = eFirst.x + eFirst.w / 2, efy = eFirst.y + eFirst.h / 2;
        spawnBolt(epcx, epcy - 6, efx, efy, w.color, 0.24);
        var eShock = { type: "burn", dps: 25, dur: 3, shock: true };
        hitEnemy(eFirst, s.dmg, { kind: "ranged", knock: s.knock, srcX: epcx, srcY: epcy, effect: eShock, color: w.color, breaksGuard: true });
        room.enemies.slice().forEach(function (o) { if (o === eFirst || !o || o.dead) return; if (dist(efx, efy, o.x + o.w / 2, o.y + o.h / 2) <= 92) { spawnBolt(efx, efy, o.x + o.w / 2, o.y + o.h / 2, w.color, 0.18); hitEnemy(o, Math.round(s.dmg * 0.5), { kind: "ranged", knock: 10, srcX: efx, srcY: efy, effect: eShock, color: w.color, breaksGuard: true }); } });
        sfx("parry_hit");
        return;
      }
      var first = null;
      var bd = 230;
      room.enemies.forEach(function (e) {
        if (e.dead) return;
        var d = dist(pcx, pcy, e.x + e.w / 2, e.y + e.h / 2);
        if (d < bd) { bd = d; first = e; }
      });
      if (!first) { sfx("shoot"); return; }
      var fx = first.x + first.w / 2;
      var fy = first.y + first.h / 2;
      spawnBolt(pcx, pcy - 6, fx, fy, w.color, 0.24);
      hitEnemy(first, s.dmg, { kind: "ranged", knock: s.knock, srcX: pcx, srcY: pcy, effect: { type: "shock", dur: 0.35 }, color: w.color, breaksGuard: true });
      chainLightning(fx, fy, first, 2, Math.round(s.dmg * 0.7), w.color);
      sfx("parry_hit");
      G.shake = Math.max(G.shake, 1.2);
      return;
    }
    if (w.cards) {
      var cardShot = { spr: "beheadedCard", speed: 360, life: 0.5, knock: 20, pierce: 1, spin: true };
      if (idx === 3) {
        run.projectiles.forEach(function (pr) {
          if (!pr.card || !pr.lingering) return;
          pr.lingering = false;
          pr.returning = true;
          pr.alwaysCrit = true;
          pr.dmg = Math.round(pr.dmg * 1.6);
          pr.hitList = [];
          pr.life = 1.1;
          var a = Math.atan2(pcy - pr.y, pcx - pr.x);
          pr.vx = Math.cos(a) * 420;
          pr.vy = Math.sin(a) * 420;
        });
        fireSprProjectile(room, p, { spr: "beheadedCard", speed: 330, life: 0.7, knock: 30, pierce: 9, spin: true }, s, w, ox, oy, 0, p.facing, { card: true, boomerang: true, alwaysCrit: true });
      } else {
        var n = idx === 0 ? 1 : idx === 1 ? 2 : 7;
        for (var ci = 0; ci < n; ci++) {
          var ang = n === 1 ? 0 : n === 2 ? (ci === 0 ? 0 : Math.PI) : (ci / (n - 1) - 0.5) * 0.9;
          fireSprProjectile(room, p, cardShot, s, w, ox, oy, ang, p.facing, { card: true, linger: 1.5 });
        }
      }
      p.vx -= p.facing * 14;
      sfx("shoot");
      return;
    }
    if (!shot) return;
    var pellets = shot.pellets || 1;
    var aim = null;
    if (shot.aim) {
      var best = null;
      var bd2 = 260;
      room.enemies.forEach(function (e) {
        if (e.dead) return;
        var d = dist(pcx, pcy, e.x + e.w / 2, e.y + e.h / 2);
        if (d < bd2) { bd2 = d; best = e; }
      });
      if (best) aim = Math.atan2(best.y + best.h / 2 - oy, best.x + best.w / 2 - ox);
    }
    for (var pi = 0; pi < pellets; pi++) {
      var a2 = pellets === 1 ? 0 : (pi / (pellets - 1) - 0.5) * (shot.spread || 0);
      if (aim != null) fireSprProjectile(room, p, shot, s, w, ox, oy, aim, 1);
      else fireSprProjectile(room, p, shot, s, w, ox, oy + (pellets > 1 ? (pi - (pellets - 1) / 2) * 1.5 : 0), a2, p.facing);
    }
    p.vx -= p.facing * (s.heavy ? 48 : 18);
    spawnParticles(ox + p.facing * 2, oy, 3, { color: w.color, speed: 70, life: 0.16, gravity: 0, size: 1 });
    if (s.heavy) G.shake = Math.max(G.shake, 1.1);
    sfx("shoot");
  }

  function novaCooldown() { return 2.0; }
  function castNova() {
    var run = G.run, p = player, room = run.room;
    if (!skillStart(p, "player", "nova")) return false;
    p.novaCd = novaCooldown(); p.novaFlash = 0.25; p.castLock = Math.max(p.castLock || 0, 0.08);
    var w = WEAPONS[run.weapon] || {};
    var base = (w.combo && w.combo[0] && w.combo[0].dmg) || 30;
    var dmg = Math.max(1, Math.round(base * 0.6));
    var cx = p.x + p.w / 2, cy = p.y + p.h * 0.5;
    room.enemies.forEach(function (e) {
      if (e.dead) return;
      var ex = e.x + e.w / 2, ey = e.y + e.h / 2;
      if (dist(cx, cy, ex, ey) <= 92 + Math.max(e.w, e.h) * 0.5) hitEnemy(e, dmg, { knock: 240, srcX: cx, srcY: cy, kind: "skill", color: "#ffd166" });
    });
    room.skillFx = { x: cx, y: cy, t: 0, dur: 0.32 };
    spawnParticles(cx, cy, 20, { color: "#ffd166", speed: 240, life: 0.4, gravity: 0 });
    G.shake = Math.max(G.shake, 2.6); sfx("heavy");
    updateHud(true);
    return true;
  }

  function castSkill() {
    var run = G.run;
    var p = player;
    var room = run.room;
    if (!skillStart(p, "player", "pulse")) return;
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
    var heal = Math.round(max * TUNE.flaskHeal) + 5;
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

  function startParry(hand) {
    var p = player;
    if (!p || !hand || !handHasShield(hand)) return;
    if (!skillStart(p, "player", "parry")) return;
    p.parryHand = hand;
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

  function resolveParry(foe, pr, sourceX) {
    var p = player;
    var run = G.run;
    var room = run && run.room;
    if (!p || !run) return false;
    p.parryT = 0;
    p.parryFlash = 0.36;
    p.parryDir = p.facing;
    p.rollParryT = 0.8;
    p.parryBuffT = 8;
    p.justParryT = 0.4;
    p.invuln = Math.max(p.invuln, PARRY_INVULN);
    p.attack = null;
    p.comboStep = 0;
    p.comboTimer = 0;
    p.castLock = 0;
    var pcx = p.x + p.w / 2;
    var pcy = p.y + p.h / 2;
    var before = run.hp;
    var healAmt = PARRY_HEAL;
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
    var parryHand = p.parryHand || pickShieldHand(false) || "main";
    var sw2 = weaponOfHand(parryHand) || WEAPONS[mainWeaponKey(run, p)];
    if (sw2 && sw2.shield && room) shieldOnParry(sw2, p, run, room, foe, pr, sourceX);
    updateHud(true);
    return true;
  }

  function shieldFindFoe(sourceX, opts) {
    if (opts && opts.attacker && !opts.attacker.dead) return opts.attacker;
    var run = G.run, room = run && run.room, p = player;
    if (!room || !p) return null;
    var best = null, bd = 85;
    for (var i = 0; i < room.enemies.length; i++) {
      var e = room.enemies[i];
      if (!e || e.dead) continue;
      var cy = e.y + e.h / 2, py = p.y + p.h / 2;
      if (Math.abs(cy - py) > Math.max(48, e.h)) continue;
      var d = Math.abs((e.x + e.w / 2) - sourceX);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }
  function shieldStun(foe, sec) { var swA = G.run && WEAPONS[G.run.weapon]; if (swA && (swA.affixStunMul || (swA.affixHas && swA.affixHas("延长眩晕")))) sec *= 1.5; if (foe && !foe.dead) { foe.stunT = Math.max(foe.stunT || 0, sec); foe.vx = 0; } }
  function shieldFx(p, color) {
    p.blockFxT = 0.25;
    spawnParticles(p.x + p.w / 2 + p.facing * 10, p.y + p.h * 0.5, 8, { color: color || "#7ef0ff", speed: 130, life: 0.32, gravity: 0 });
  }
  function shieldOnBlock(mw, p, run, room, sourceX, opts, foe) {
    var id = mw && mw.shieldId; if (!id || !room) return;
    if (id === "exp_heavy_49") { p.invuln = Math.max(p.invuln, 0.16); }
    else if (id === "exp_heavy_50") { p.shieldBuffT = 6; spawnFloater(p.x + p.w / 2, p.y - 14, "前线 +50%", "#ffd166", 9); }
    else if (id === "exp_heavy_51") { shieldStun(foe, 3.5); if (foe) spawnFloater(foe.x + foe.w / 2, foe.y - 12, "眩晕", "#ffe27a", 8); }
    else if (id === "exp_heavy_52") {
      var pcx = p.x + p.w / 2, pcy = p.y + p.h / 2, pd = Math.max(1, Math.round((mw.combo[0].dmg || 30) * 0.5));
      room.enemies.slice().forEach(function (e) { if (e.dead) return; if (dist(pcx, pcy, e.x + e.w / 2, e.y + e.h / 2) <= 72 + Math.max(e.w, e.h) * 0.4) hitEnemy(e, pd, { knock: 120, kind: "parry", color: "#ffe27a" }); });
      spawnParticles(pcx, pcy, 12, { color: "#ffe27a", speed: 160, life: 0.32, gravity: 0 });
    }
    else if (id === "exp_heavy_53") {
      if (foe && !foe.dead) {
        hitEnemy(foe, 4, { knock: 420, kind: "parry", srcX: p.x + p.w / 2, color: "#cfd8dc" });
        var nearWall = (foe.x <= 28 || foe.x + foe.w >= room.worldW - 28);
        if (nearWall && !foe.dead) hitEnemy(foe, 80, { knock: 120, kind: "parry", srcX: p.x + p.w / 2, color: "#ffd166" });
      }
    }
    else if (id === "exp_heavy_56") { if (foe && !foe.dead) applyStatus(foe, { type: "bleed", dps: 15, dur: 3 }); }
    else if (id === "exp_heavy_58") { if (foe && !foe.dead) hitEnemy(foe, 90, { knock: 70, kind: "parry", srcX: p.x + p.w / 2, color: "#e9f3ef" }); }
    else if (id === "exp_heavy_60") { p.shieldChargeT = Math.max(0, (p.shieldChargeT || 0)); }
    else if (id === "exp_heavy_62") { if (foe && !foe.dead) applyStatus(foe, { type: "chill", dur: 2, dps: 0, mul: 0.55 }); }
    shieldFx(p, "#7ef0ff");
  }
  function shieldOnParry(mw, p, run, room, foe, pr, sourceX) {
    var id = mw && mw.shieldId; if (!id) return;
    var pcx = p.x + p.w / 2, pcy = p.y + p.h / 2;
    if (id === "exp_heavy_49") { shieldStun(foe, 0.8); }
    else if (id === "exp_heavy_50") { p.shieldBuffT = 6; spawnFloater(pcx, p.y - 14, "前线 +50%", "#ffd166", 9); }
    else if (id === "exp_heavy_51") { shieldStun(foe, 5.5); if (!foe && pr) { var pf = shieldFindFoe(pcx + p.facing * 30, null); shieldStun(pf, 5.5); } }
    else if (id === "exp_heavy_52") {
      var pd = Math.max(1, Math.round((mw.combo[0].dmg || 30) * 0.7));
      room.enemies.slice().forEach(function (e) { if (e.dead) return; if (dist(pcx, pcy, e.x + e.w / 2, e.y + e.h / 2) <= 78 + Math.max(e.w, e.h) * 0.4) hitEnemy(e, pd, { knock: 140, kind: "parry", alwaysCrit: true, srcX: pcx, srcY: pcy, color: "#ffe27a" }); });
    }
    else if (id === "exp_heavy_53") {
      if (foe && !foe.dead) {
        hitEnemy(foe, 6, { knock: 840, kind: "parry", srcX: pcx, color: "#cfd8dc" });
        if ((foe.x <= 36 || foe.x + foe.w >= room.worldW - 36) && !foe.dead) hitEnemy(foe, 80, { knock: 120, kind: "parry", srcX: pcx, color: "#ffd166" });
      }
    }
    else if (id === "exp_heavy_54") { p.shieldFieldT = 2.0; spawnFloater(pcx, p.y - 16, "壁垒力场 2s", "#7ef0ff", 9); }
    else if (id === "exp_heavy_56") {
      room.enemies.slice().forEach(function (e) { if (!e.dead && dist(pcx, pcy, e.x + e.w / 2, e.y + e.h / 2) <= 92 + Math.max(e.w, e.h) * 0.4) applyStatus(e, { type: "bleed", dps: 15, dur: 3 }); });
    }
    else if (id === "exp_heavy_57") {
      if (pr) { pr.friendly = true; pr.vx = -pr.vx * 1.3; pr.vy = -pr.vy * 1.3; pr.dmg = Math.round(pr.dmg * 1.5); pr.color = "#ffd166"; pr.hitList = []; pr.friendly = false; }
      else if (foe && !foe.dead) {
        var nowT = (G.run && G.run.time) || 0;
        if (!foe.goldToothT || nowT - foe.goldToothT >= 10) { foe.goldToothT = nowT; run.gold += 5; spawnFloater(foe.x + foe.w / 2, foe.y - 12, "+5 金牙", "#ffd166", 8); updateHud(true); }
      }
    }
    else if (id === "exp_heavy_58") { if (foe && !foe.dead) hitEnemy(foe, 216, { knock: 90, kind: "parry", alwaysCrit: true, srcX: pcx, color: "#fff3c4" }); }
    else if (id === "exp_heavy_59") {
      if (pr) {
        for (var si = 0; si < 4; si++) {
          var an = Math.atan2(-(pr.vy || -100), -(pr.vx || 100)) + (si - 1.5) * 0.22;
          fireSprProjectile(room, p, { spr: "smallArrow", speed: 420, life: 0.9, knock: 30, pierce: 1 }, { dmg: Math.max(4, Math.round((pr.dmg || 10) * 0.55)) }, mw, pcx, pcy - 4, an, p.facing, { color: "#ffd166" });
        }
      }
    }
    else if (id === "exp_heavy_60") { p.shieldChargeT = Math.min(3, (p.shieldChargeT || 0) + 0.5); }
    else if (id === "exp_heavy_61") {
      room.enemies.slice().forEach(function (e) { if (e.dead) return; if (dist(pcx, pcy, e.x + e.w / 2, e.y + e.h / 2) <= 95 + Math.max(e.w, e.h) * 0.4) { hitEnemy(e, 24, { knock: 60, kind: "parry", srcX: pcx, srcY: pcy, color: "#8fd7ff" }); shieldStun(e, 1.2); } });
      spawnParticles(pcx, pcy, 16, { color: "#8fd7ff", speed: 220, life: 0.35, gravity: 0 });
    }
    else if (id === "exp_heavy_62") {
      room.enemies.slice().forEach(function (e) { if (e.dead) return; if (dist(pcx, pcy, e.x + e.w / 2, e.y + e.h / 2) <= 90 + Math.max(e.w, e.h) * 0.4) hitEnemy(e, 6, { knock: 30, kind: "parry", srcX: pcx, color: "#c9f5ff", freeze: 1.5 }); });
      if (pr) { pr.iceReflect = 1; }
      spawnParticles(pcx, pcy, 14, { color: "#c9f5ff", speed: 180, life: 0.35, gravity: 0 });
    }
    if (mw.affixHas) {
      if (mw.affixStunShield || mw.affixHas("Stun Shield")) room.enemies.forEach(function (e) { if (!e.dead && dist(pcx, pcy, e.x + e.w / 2, e.y + e.h / 2) <= 95 + Math.max(e.w, e.h) * 0.4) shieldStun(e, 1.2); });
      if (mw.affixPoisonShield || mw.affixHas("Poison Shield")) room.enemies.forEach(function (e) { if (!e.dead && dist(pcx, pcy, e.x + e.w / 2, e.y + e.h / 2) <= 95 + Math.max(e.w, e.h) * 0.4) { applyStatus(e, { type: "poison", dps: 10, dur: 3 }); } });
      if (mw.affixFrostShield || mw.affixHas("Frost Shield")) room.enemies.forEach(function (e) { if (!e.dead && dist(pcx, pcy, e.x + e.w / 2, e.y + e.h / 2) <= 95 + Math.max(e.w, e.h) * 0.4) hitEnemy(e, 4, { kind: "parry", freeze: 1.5, knock: 20, srcX: pcx, color: "#c9f5ff" }); });
    }
  }
  function hurtPlayer(amount, sourceX, opts) {
    opts = opts || {};
    var run = G.run;
    var p = player;
    if (!run || !p || p.dead || G.state !== "playing" || G.pending) return;
    if (G.cheat) return;
    if (p.invuln > 0 || p.rollT > 0) return;
    var hurtFoe = shieldFindFoe(sourceX, opts);
    var spinW = WEAPONS[run.weapon];
    if (spinW && spinW.affixHas && spinW.affixHas("旋转制胜") && p.attack) { p.invuln = Math.max(p.invuln, 0.1); return; }
    if ((p.globalShieldT || 0) > 0 && !opts.hazard) {
      p.invuln = Math.max(p.invuln, 0.12);
      spawnFloater(p.x + p.w / 2, p.y - 6, "护盾", "#8fd7ff", 9);
      return;
    }
    if ((p.shieldFieldT || 0) > 0 && !opts.hazard) {
      p.invuln = Math.max(p.invuln, 0.15);
      spawnFloater(p.x + p.w / 2, p.y - 6, "力场格挡", "#7ef0ff", 9);
      shieldFx(p, "#7ef0ff");
      var mwF = WEAPONS[(p.offhandActive && p.offhandActive.main) ? p.offhandActive.main : run.weapon];
      if (mwF && (mwF.affixReflect || (mwF.affixHas && mwF.affixHas("镜面涂层"))) && hurtFoe && !hurtFoe.dead) hitEnemy(hurtFoe, Math.max(1, Math.round(amount * 0.5)), { kind: "parry", srcX: p.x + p.w / 2, srcY: p.y + p.h / 2, color: "#7ef0ff" });
      return;
    }
    if (p.parryT > 0 && !opts.hazard) {
      // 招架方向只认当前朝向（与图集精灵/备用像素的朝向完全一致）；不再用可能过期的 parryDir 判定
      var pdir = p.facing;
      if ((sourceX - (p.x + p.w / 2)) * pdir >= -4) {
        p.parryDir = pdir;
        resolveParry(hurtFoe, opts.attackerPr || null, sourceX);
        return;
      }
      p.parryT = 0;
      p.parryFlash = 0;
    }
    // 盾牌按住格挡：正面来袭按 blockMul 吸收部分伤害并触发官方格挡效果
    var blockW = null;
    var curShieldW = p.blocking ? weaponOfHand(p.blockHand || "main") : null;
    if (curShieldW && curShieldW.shield && curShieldW.shield.canBlock !== false && !opts.hazard) {
      if ((sourceX - (p.x + p.w / 2)) * p.facing >= -4) {
        if (curShieldW.shield.force && (p.shieldChargeT || 0) > 0) {
          p.shieldChargeT = Math.max(0, p.shieldChargeT - 0.35);
          p.invuln = Math.max(p.invuln, 0.2);
          spawnFloater(p.x + p.w / 2, p.y - 6, "力场", "#7ef0ff", 9);
          shieldOnBlock(curShieldW, p, run, run.room, sourceX, opts, hurtFoe);
          updateHud(true);
          return;
        }
        blockW = curShieldW;
        amount = amount * (curShieldW.shield.blockMul == null ? 0.5 : curShieldW.shield.blockMul);
      }
    }
    var dmg = Math.max(1, Math.round(amount));
    var curseBurst = false;
    if (run.curse > 0 && !opts.ignoreCurse) {
      run.curse = 0;
      dmg = Math.round(dmg * 1.35) + 2;
      curseBurst = true;
    }
    run.hp = Math.max(0, run.hp - dmg);
    p.chainHits = 0;
    if ((p.mobiusStacks || 0) > 0) { p.mobiusStacks = 0; p.mobiusT = 0; }
    p.noHurtT = 0;
    p.invuln = TUNE.hurtIframe;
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
    if (blockW) shieldOnBlock(blockW, p, run, run.room, sourceX, opts, hurtFoe);
    var skinW = WEAPONS[(p.offhandActive && p.offhandActive.main) ? p.offhandActive.main : run.weapon];
    if (skinW && skinW.affixHas && skinW.affixHas("毒肤范围") && run.room) spawnAllyZone(run.room, p.x + p.w / 2, null, { r: 42, t: 2.6, dps: 8, color: "#b6ff7a" });
    if ((p.godStacks || 0) > 0) { p.godStacks = 0; p.godT = 0; }
    updateHud(true);
    if (run.hp <= 0) die();
  }

  function die() {
    var p = player;
    var run = G.run;
    if (p.dead || G.pending) return;
    if (run.training) {   // 训练房：倒下不结算，回选择界面
      p.dead = true; p.deadT = 0; p.attack = null; p.parryT = 0; p.parryFlash = 0; p.rollT = 0; p.vx = 0; p.vy = 0;
      resetInput();
      dom.prompt.hidden = true;
      G.pending = { duel: true, delay: 1.0 };
      return;
    }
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

  /* ---------- 副手武器槽：F 键独立出招（换入副手武器走同一攻击管线，结束还原主手与连段状态） ---------- */
  function restoreOffhand(run, p) {
    if (!p.offhandActive) return;
    run.weapon = p.offhandActive.main;
    p.comboStep = p.offhandActive.comboStep || 0;
    p.comboTimer = p.offhandActive.comboTimer || 0;
    p.offhandActive = null;
    // 副手独立冷却从换回主手这一刻起算：连段打完/被打断后都要再等 0.7 秒才能再出副手
    p.offCd = Math.max(p.offCd || 0, 0.7);
    updateHud(true);
  }
  function startOffhandAttack(run, p) {
    if (p.offhandActive || !run.weapon2 || !WEAPONS[run.weapon2]) return false;
    p.offhandActive = { main: run.weapon, comboStep: p.comboStep, comboTimer: p.comboTimer };
    run.weapon = run.weapon2;
    p.offCd = 0.7; p.comboStep = 0; p.comboTimer = 0; p.attack = null;
    var _wmain = WEAPONS[p.offhandActive.main], _woff = WEAPONS[run.weapon2];
    if (_wmain && _woff && ((_wmain.key === "exp_heavy_44" && _woff.key === "exp_heavy_43") || (_wmain.key === "exp_heavy_43" && _woff.key === "exp_heavy_44") || (_wmain.key === "exp_heavy_43" && _woff.key === "exp_heavy_67") || (_wmain.key === "exp_heavy_67" && _woff.key === "exp_heavy_43"))) p.whipCritT = ((_wmain.affixHas && _wmain.affixHas("Longer window")) || (_woff.affixHas && _woff.affixHas("Longer window"))) ? 2.4 : 1.5;
    startAttack(0);
    if (p.attack) { p.attack.offhand = true; updateHud(true); return true; }
    restoreOffhand(run, p);
    return false;
  }

  function updatePlayer(dt) {
    var run = G.run;
    var p = player;
    // 副手连段窗口内（上一段已收招、comboTimer 未走完）先不换回主手，等下一次副手键接下一段
    if (p.offhandActive && !p.attack && !(p.comboTimer > 0)) restoreOffhand(run, p);
    var room = run.room;
    var terr = terrainAt(room, p);
    var tType = terr ? terr.type : "";
    var gravScale = room.hazard === "gravity" && room.hazardActive > 0 ? 1.7 : 1;
    if (tType === "star") gravScale *= 0.55;
    else if (tType === "gravity") gravScale *= 1.78;
    p.invuln = Math.max(0, p.invuln - dt);
    p.hurtFlash = Math.max(0, p.hurtFlash - dt);
    p.healFlash = Math.max(0, p.healFlash - dt);
    p.castLock = Math.max(0, p.castLock - dt);
    p.skillCd = Math.max(0, p.skillCd - dt);
    p.rollCd = Math.max(0, p.rollCd - dt);
    p.parryCd = Math.max(0, p.parryCd - dt);
    p.novaCd = Math.max(0, (p.novaCd || 0) - dt);
    p.novaFlash = Math.max(0, (p.novaFlash || 0) - dt);
    p.offCd = Math.max(0, (p.offCd || 0) - dt);
    p.blockFxT = Math.max(0, (p.blockFxT || 0) - dt);
    p.shieldFieldT = Math.max(0, (p.shieldFieldT || 0) - dt);
    p.shieldBuffT = Math.max(0, (p.shieldBuffT || 0) - dt);
    p.thunderTickT = Math.max(0, (p.thunderTickT || 0) - dt);
    p.goldPickT = Math.max(0, (p.goldPickT || 0) - dt);
    p.justParryT = Math.max(0, (p.justParryT || 0) - dt);
    p.globalShieldT = Math.max(0, (p.globalShieldT || 0) - dt);
    p.speedBuffT = Math.max(0, (p.speedBuffT || 0) - dt);
    p.pairCd = Math.max(0, (p.pairCd || 0) - dt);
    p.tentacleT = Math.max(0, (p.tentacleT || 0) - dt);
    p.kingspinT = Math.max(0, (p.kingspinT || 0) - dt);
    p.whipCritT = Math.max(0, (p.whipCritT || 0) - dt);
    if ((p.mobiusT || 0) > 0) { p.mobiusT -= dt; if (p.mobiusT <= 0) p.mobiusStacks = 0; }
    p.flailCd = Math.max(0, (p.flailCd || 0) - dt);
    p.whirlT = Math.max(0, (p.whirlT || 0) - dt);
    p.ammoTick = (p.ammoTick || 0) + dt;
    if (p.ammoTick >= 3) {
      p.ammoTick = 0; run.ammo = run.ammo || {};
      [run.weapon, run.weapon2].forEach(function (ak) { if (!ak || !WEAPONS[ak]) return; var aw = WEAPONS[ak], b0 = ammoBase(ak); if (!b0) return; var mx = ammoMaxFor(aw); run.ammo[ak] = Math.min(mx, (run.ammo[ak] == null ? mx : run.ammo[ak]) + 1); });
    }
    if ((p.godT || 0) > 0) { p.godT -= dt; if (p.godT <= 0) { p.godStacks = 0; p.godT = 0; } }
    var mechW = WEAPONS[(p.offhandActive && p.offhandActive.main) ? p.offhandActive.main : run.weapon];
    if (mechW && mechW.mechTick) mechW.mechTick(p, run, room, dt, mechW);
    updateShieldHeld(dt);
    var blockHandNow = activeBlockHand();
    var shieldW = blockHandNow ? weaponOfHand(blockHandNow) : null;
    var prevBlocking = !!p.blocking;
    var prevBlockHand = p.blockHand || null;
    p.blocking = !!(blockHandNow && shieldW && shieldW.shield && shieldW.shield.canBlock !== false && p.parryT <= 0 && p.rollT <= 0 && !p.dead);
    p.blockHand = p.blocking ? blockHandNow : null;
    if (p.blocking) p.blockHoldT = Math.min(2, (p.blockHoldT || 0) + dt);
    if (prevBlocking && !p.blocking && prevBlockHand && p.parryT <= 0 && p.rollT <= 0 && !p.dead) {
      var relW = weaponOfHand(prevBlockHand);
      if (relW && relW.shieldId === "exp_heavy_55") {
        var cdash = 110 + (relW.affixHas && relW.affixHas("蓄力冲刺") ? Math.min(130, (p.blockHoldT || 0) * 140) : 0);
        p.blockHoldT = 0;
        startDash(p, cdash, 0.16); p.parryT = Math.max(p.parryT, 0.08); spawnDust(p.x + p.w / 2, p.y + p.h, 6); sfx("swing");
      }
    }
    var forceShieldEquipped = (shieldW && shieldW.shieldId === "exp_heavy_60") || (function () {
      var mw = weaponOfHand("main"), ow = weaponOfHand("offhand");
      return !!((mw && mw.shieldId === "exp_heavy_60") || (ow && ow.shieldId === "exp_heavy_60"));
    })();
    if (forceShieldEquipped) { if (!p.blocking) p.shieldChargeT = Math.min(3, (p.shieldChargeT || 0) + dt * (3 / 3.5)); }
    if (p.blocking && shieldW && shieldW.shieldId === "exp_heavy_61" && p.thunderTickT <= 0) {
      p.thunderTickT = 0.2;
      var tcx = p.x + p.w / 2, tcy = p.y + p.h * 0.5;
      room.enemies.forEach(function (e) {
        if (e.dead) return;
        var ecx = e.x + e.w / 2, ecy = e.y + e.h / 2;
        if (Math.abs(ecx - tcx) <= 58 && Math.abs(ecy - tcy) <= 30 && (ecx - tcx) * p.facing >= -12) hitEnemy(e, 6, { knock: 20, kind: "parry", color: "#8fd7ff" });
      });
    }
    p.parryT = Math.max(0, p.parryT - dt);
    p.parryFlash = Math.max(0, p.parryFlash - dt);
    p.stickyT = Math.max(0, p.stickyT - dt);
    p.terrainCd = Math.max(0, (p.terrainCd || 0) - dt);
    if (tType === "glass" && p.onGround) p.terrainT = (p.terrainT || 0) + dt;
    else p.terrainT = 0;
    if (p.onGround && !p.dead && p.terrainCd <= 0) {
      if (tType === "steam") {
        p.vy = -430; p.onGround = false; p.terrainCd = 1.25;
        spawnParticles(p.x + p.w / 2, p.y + p.h, 10, { color: "#bfe9ff", speed: 120, life: 0.4, gravity: -80 });
      } else if (tType === "glass" && p.terrainT >= 0.7) {
        p.terrainT = 0; p.terrainCd = 0.85;
        hurtPlayer(6, p.x + p.w / 2, { hazard: true, knock: 120 });
        spawnParticles(p.x + p.w / 2, p.y + p.h, 14, { color: "#c8eaff", speed: 150, life: 0.42, gravity: 180 });
      } else if (tType === "prism") {
        p.terrainCd = 1.3;
        hurtPlayer(6, p.x + p.w / 2, { hazard: true, knock: 100 });
        spawnBolt(p.x + p.w / 2, 0, p.x + p.w / 2, GY, "#ffe8ff", 0.25);
      } else if (tType === "barnacle") {
        p.terrainCd = 0.85; hurtPlayer(4, p.x + p.w / 2, { hazard: true, knock: 110 });
      } else if (tType === "moss") {
        if (run.hp < maxHp(run)) {
          var hb = run.hp; run.hp = Math.min(maxHp(run), run.hp + 2);
          if (run.hp > hb) { spawnFloater(p.x + p.w / 2, p.y - 7, "+" + (run.hp - hb), "#8ef0a8", 7); updateHud(true); }
          p.terrainCd = 1.5;
        } else p.terrainCd = 0.6;
      } else if (tType === "thorn") {
        p.terrainCd = 0.8; p.stickyT = Math.max(p.stickyT || 0, 0.7);
        hurtPlayer(5, p.x + p.w / 2, { hazard: true, knock: 60 });
      } else if (tType === "pollen") {
        p.terrainCd = 1.05; p.vx += (Math.sin(run.roomTime * 2 + terr.entry.phase) >= 0 ? 1 : -1) * 90;
        spawnParticles(p.x + p.w / 2, p.y + p.h - 4, 5, { color: "#ffd166", speed: 60, life: 0.4, gravity: -20 });
      } else if (tType === "rune") {
        var other = null;
        for (var ti = 0; ti < room.terrain.length; ti++) if (room.terrain[ti] !== terr.entry && room.terrain[ti].type === "rune") { other = room.terrain[ti]; break; }
        if (other) {
          var oldX = p.x; p.x = clamp(other.x + other.w / 2 - p.w / 2, 6, room.worldW - 6 - p.w);
          p.vx = 0; p.terrainCd = 2.4;
          spawnParticles(oldX + p.w / 2, p.y + p.h / 2, 10, { color: "#f0c8ff", speed: 130, life: 0.36, gravity: 0 });
          spawnParticles(p.x + p.w / 2, p.y + p.h / 2, 12, { color: "#f0c8ff", speed: 150, life: 0.4, gravity: 0 });
        }
      }
    }
    if (p.parasiteT > 0) {
      p.parasiteT = Math.max(0, p.parasiteT - dt);
      p.parasiteTick = Math.max(0, p.parasiteTick - dt);
      if (p.parasiteTick <= 0 && !p.dead) {
        p.parasiteTick = 0.5;
        hurtPlayer(Math.max(1, Math.round(p.parasiteDps || 2)), p.x + p.w / 2 + p.facing * 8, { knock: 20 });
        if (p.dead) return;
      }
    }
    p.comboTimer = Math.max(0, p.comboTimer - dt);
    p.attackCd = Math.max(0, (p.attackCd || 0) - dt);
    p.hzImmune = Math.max(0, (p.hzImmune || 0) - dt);
    if (p.hz) {
      p.hz.t += dt;
      if (buf.roll > 0 || buf.jump > 0) {
        buf.roll = 0;
        buf.jump = 0;
        clearHazardLock(p, "escape");
        p.invuln = Math.max(p.invuln, 0.3);
      } else if (p.hz.t >= p.hz.max || p.dead || p.hz.room !== room || room.cleared || !(room.hazardActive > 0)) {
        clearHazardLock(p, "end");
      } else {
        buf.attack = buf.skill = buf.nova = buf.offhand = buf.flask = buf.parry = buf.interact = buf.swap = 0;
      }
    }
    p.rollParryT = Math.max(0, (p.rollParryT || 0) - dt);
    p.parryBuffT = Math.max(0, (p.parryBuffT || 0) - dt);
    p.lanceBuffT = Math.max(0, (p.lanceBuffT || 0) - dt);
    p.landT = Math.max(0, (p.landT || 0) - dt);
    if (!p.dead) p.noHurtT = (p.noHurtT || 0) + dt;
    p.dropT = Math.max(0, p.dropT - dt);
    if (p.comboTimer <= 0 && !p.attack && (p.whirlT || 0) <= 0) p.comboStep = 0;
    p.animT += dt;

    if (buf.interact > 0) {
      buf.interact = 0;
      var interacted = handleInteract();
      if (interacted) return;
    }

    if (p.dead) return;

    if (buf.swap > 0 && p.rollT <= 0) {
      buf.swap = 0;
      openSwap();
      return;
    }

    var mx = (isDown("right") ? 1 : 0) - (isDown("left") ? 1 : 0);
    // 朝向在攻击/招架中同样实时跟随输入：招式起手与判定都以当前朝向为准，
    // 攻击中换向时只切换朝向与判定，不重置连段进度和已发生的命中
    if (mx !== 0 && p.castLock <= 0 && p.rollT <= 0) {
      if (p.facing !== mx) {
        p.facing = mx;
        if (p.parryT > 0) p.parryDir = mx;
        if (p.attack) {
          p.rootSync = true;
          if (p.dashT > 0 && p.dashVx) p.dashVx = mx * Math.abs(p.dashVx);
        }
      }
    }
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

    if (buf.parry > 0) {
      if (!pendingParryHand) pendingParryHand = pickShieldHand(false);
      var parryHand2 = pendingParryHand;
      if (!parryHand2 || !handHasShield(parryHand2)) {
        buf.parry = 0; pendingParryHand = null;
      } else if (skillReady(p, "player", "parry")) {
        buf.parry = 0; pendingParryHand = null;
        startParry(parryHand2);
      }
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
        p.rollParryT = 0.8;
        p.rollSpeed = airRoll ? TUNE.rollAirSpeed : TUNE.rollSpeed;
        p.attack = null;
        p.comboStep = 0;
        p.comboTimer = 0;
        p.parryT = 0;
        p.parasiteT = 0; p.parasiteDps = 0; p.stickyT = 0;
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
      // 副手连段窗口内按主手攻击：立刻换回主手，再按主手处理（不让主手输入被副手吞掉）
      if (p.offhandActive && !p.attack && buf.attack > 0) restoreOffhand(run, p);
      if (!p.offhandActive) {
        if (WEAPONS[run.weapon].auto && isDown("attack") && !p.attack && p.attackCd <= 0) buf.attack = 0.05;
        if (buf.attack > 0) {
          if (!p.attack) {
            if (p.attackCd <= 0) {
              var atkW = WEAPONS[run.weapon];
              if (!sprSetsReady(attackSpriteSets(atkW))) {
                // 图集还在加载：保留这次按键，加载完成后自动出招（不丢输入、不画占位帧）
                ensureAttackSprites(atkW);
                buf.attack = Math.max(buf.attack, 0.06);
              } else {
                startAttack((p.comboTimer > 0 || (p.whirlT || 0) > 0) ? p.comboStep : 0);
                buf.attack = 0;
              }
            }
          } else if (!p.attack.queued && p.attack.t >= p.attack.hitAt) {
            p.attack.queued = true;
            buf.attack = 0;
          }
        }
      }
      if (buf.offhand > 0 && run.weapon2 && WEAPONS[run.weapon2]) {
        var offW = WEAPONS[run.weapon2];
        if (!p.offhandActive) {
          if (!p.attack && p.offCd <= 0 && p.castLock <= 0) {
            if (!sprSetsReady(attackSpriteSets(offW))) {
              ensureAttackSprites(offW);
              buf.offhand = Math.max(buf.offhand, 0.06);
            } else {
              buf.offhand = 0;
              startOffhandAttack(run, p);
            }
          }
        } else if (p.attack) {
          // 副手连段：命中帧之后再按一次副手键 → 预输入下一段（与主手同一套节奏）
          if (!p.attack.queued && p.attack.t >= p.attack.hitAt) { p.attack.queued = true; buf.offhand = 0; }
        } else if (p.comboTimer > 0 && p.attackCd <= 0 && p.castLock <= 0) {
          // 上一段已收招、仍在连段窗口内：直接接副手下一段
          if (!sprSetsReady(attackSpriteSets(offW))) {
            ensureAttackSprites(offW);
            buf.offhand = Math.max(buf.offhand, 0.06);
          } else if (startAttack(p.comboStep)) {
            buf.offhand = 0;
          }
        }
      }
      if (buf.skill > 0) {
        var sid1 = skillSlotId(0);
        if (skillReady(p, "player", sid1)) { buf.skill = 0; if (sid1 === "nova") castNova(); else castSkill(); }
      }
      if (buf.nova > 0) {
        var sid2 = skillSlotId(1);
        if (skillReady(p, "player", sid2)) { buf.nova = 0; if (sid2 === "nova") castNova(); else castSkill(); }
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
          performAttackHit(a.s, a.idx);
        }
        var comboW = WEAPONS[run.weapon].combo;
        var next = (a.idx + 1) % comboW.length;
        if (a.queued && a.t >= a.lockEnd && p.attackCd <= 0) {
          startAttack(next);
        } else if (a.t > a.dur + STEP + 1e-9) {
          // 多留一步：动画索引按 a.t - 一步 起算，末帧要到 a.t = (n-1)·ft + 一步 才出现，不能在它画出来之前收招
          p.attack = null;
          p.comboStep = next;
          p.comboTimer = comboW.length > 1 ? 0.5 : 0.3;
        }
      }

      var speed = TUNE.moveSpeed * (1 + 0.06 * run.swift) * (p.stickyT > 0 ? 0.55 : 1) * ((p.speedBuffT || 0) > 0 ? 1.25 : 1);
      if (tType === "pollen") speed *= 0.62;
      var accel = p.onGround ? 1500 : 1100;
      if (tType === "oil") accel *= 0.16;
      if (tType === "pollen") accel *= 0.6;
      if (mx !== 0 && p.vx * mx < 0) accel *= 2.2;
      var targetVx = mx * speed * moveScale;
      if (tType === "rivet") targetVx += (terr.entry.dir || 1) * 175;
      else if (tType === "current") targetVx += Math.sin(run.roomTime * 1.3 + terr.entry.phase) * 210;
      if (p.hz) {
        targetVx = p.hz.kind === "void" ? clamp((room.hazardX - (p.x + p.w / 2)) * 3, -120, 120)
          : (p.hz.kind === "wind" || p.hz.kind === "tide") ? (room.hazardDir || 0) * 90 : 0;
      }
      if (p.attack && p.attack.t < p.attack.lockEnd) {
        var wkind = WEAPONS[run.weapon].kind;
        targetVx *= wkind === "ranged" ? 0.62 : wkind === "heavy" ? 0.3 : 0.5;
      }
      if (p.castLock > 0) targetVx *= 0.65;
      if (p.parryT > 0) targetVx *= 0.5;
      p.vx = approach(p.vx, targetVx, accel * dt);
      if (mx !== 0 && p.castLock <= 0) {
        p.facing = mx;
        if (p.parryT > 0) p.parryDir = mx;
      }
      p.vy = Math.min(680, p.vy + GRAV * gravScale * dt);
      if (tType === "bubble") p.vy -= 680 * dt;
    }

    if (p.dashT > 0) {
      p.dashT = Math.max(0, p.dashT - dt);
      p.x = clamp(p.x + p.dashVx * dt, 4, room.worldW - 4 - p.w);
      p.vx = 0;
    }
    var prevBottom = p.y + p.h;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.x < 4) { p.x = 4; if (p.vx < 0) p.vx = 0; }
    if (p.x + p.w > room.worldW - 4) { p.x = room.worldW - 4 - p.w; if (p.vx > 0) p.vx = 0; }

    /* 实体地块横向碰撞：小台阶（<= STEP_UP）直接迈上去，更高的台阶侧面挡住 */
    if (room.blocks && room.blocks.length) {
      for (var gbi = 0; gbi < room.blocks.length; gbi++) {
        var gb = room.blocks[gbi];
        if (p.x + p.w <= gb.x + 0.5 || p.x >= gb.x + gb.w - 0.5) continue;
        var footY = p.y + p.h;
        if (footY <= gb.y + 0.5) continue;
        if (prevBottom <= gb.y + 0.5 + STEP_UP && p.vy >= 0) {
          p.y = gb.y - p.h; p.vy = 0;
          continue;
        }
        if (p.x + p.w / 2 < gb.x + gb.w / 2) { p.x = gb.x - p.w; if (p.vx > 0) p.vx = 0; }
        else { p.x = gb.x + gb.w; if (p.vx < 0) p.vx = 0; }
      }
    }

    var wasGrounded = p.onGround;
    var landY = null;
    var onPlat = false;
    if (p.vy >= 0) {
      if (room.blocks && room.blocks.length) {
        for (var gi = 0; gi < room.blocks.length; gi++) {
          var bl = room.blocks[gi];
          if (p.x + p.w <= bl.x + 1 || p.x >= bl.x + bl.w - 1) continue;
          if (prevBottom <= bl.y + 0.5 && p.y + p.h >= bl.y) {
            if (landY === null || bl.y < landY) { landY = bl.y; onPlat = false; }
          }
        }
      } else if (prevBottom <= GY + 0.5 && p.y + p.h >= GY) landY = GY;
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
      p.onPlatform = onPlat;
      p.airJumps = 1;
      p.airRolls = 1;
      p.coyote = 0.1;
      var landTerr = terrainAt(room, p);
      if (landTerr && landTerr.type === "crystal" && p.terrainCd <= 0) {
        p.vy = -350; p.onGround = false; p.terrainCd = 0.35;
        spawnParticles(p.x + p.w / 2, landY, 10, { color: "#7ef0ff", speed: 130, life: 0.36, gravity: 150 });
      }
      if (!wasGrounded && impact > 240) {
        p.landT = 0.12;
        spawnDust(p.x + p.w / 2, landY, impact > 420 ? 8 : 4);
      }
    } else {
      p.coyote = Math.max(0, p.coyote - dt);
    }

    // 站在安全地面上时记住回退点（平台也算安全）
    if (p.onGround && !p.dead) { p.safeX = p.x; p.safeY = p.y; p.safePlat = p.onPlatform; }

    // 掉入峡谷：扣少量血并传送回最近的安全地面
    if (!p.dead && p.y > PIT_FALL_Y) {
      var pitDmg = Math.max(4, Math.round(maxHp(run) * 0.06));
      p.invuln = 0; p.rollT = 0;
      hurtPlayer(pitDmg, p.x + p.w / 2, { hazard: true, knock: 0 });
      if (p.dead || G.pending) return;
      p.x = clamp(p.safeX, 4, room.worldW - 4 - p.w);
      p.y = p.safeY;
      p.vx = 0; p.vy = 0;
      p.onGround = true; p.onPlatform = !!p.safePlat;
      p.invuln = Math.max(p.invuln, 0.7);
      p.dashT = 0; p.attack = null; p.rootSync = false;
      p.castLock = Math.max(p.castLock, 0.3);
      spawnParticles(p.x + p.w / 2, p.y + p.h / 2, 14, { color: "#ffd166", speed: 130, life: 0.42, gravity: -30 });
      addToast("坠入峡谷 · 回到安全地面");
      updateHud(true);
    }

    // 根位移跟随：复刻包骨骼轨迹里的水平位移逐帧作用到逻辑位置，
    // 绘制时再把锚点补回去，于是判定框、身体和动画位移始终重合。
    // 不再按每帧上限截断——轨迹帧间本来就会跳 8~17px（细剑/肉串的突刺），
    // 截断会丢掉位移，动作结束回不到位（实测细剑朝右残差 -4.3px、朝左 +4.3px）
    var hst2 = heroAnimState(p);
    var hrx = p.attack ? sprRoot(hst2.anim, hst2.idx) : 0;
    if (p.rootSync) { // 攻击中途换向：把根位移基准对齐到当前帧，避免朝切换时再次叠加位移
      p.rootSync = false;
      p.rootPrev = hrx;
    }
    var rdx = (hrx - p.rootPrev) * p.facing;
    if (rdx) p.x = clamp(p.x + rdx, 4, room.worldW - 4 - p.w);
    p.rootPrev = hrx;
  }

  /* ---------- 战斗 ---------- */

  /* 目标状态类原版暴击条件（weapons.csv「暴击与特殊机制」）：统一供近战/投射物/技能复用 */
  function critConditionMet(e, tok, fromFront) {
    if (!tok || !e) return false;
    if (tok === "back") return !fromFront;
    if (tok === "front") return !!fromFront;
    if (tok === "stunned") return ((e.stunT || 0) > 0 || (e.rootT || 0) > 0 || (e.freezeT || 0) > 0);
    if (tok === "rooted") return (e.rootT || 0) > 0;
    if (tok === "burning") return (e.burnT || 0) > 0;
    if (tok === "bleedOrPoison") return ((e.bleedT || 0) > 0 || (e.poisonT || 0) > 0);
    if (tok === "oiled") return (e.oiledT || 0) > 0;
    if (tok === "wetOrOiled") return ((e.oiledT || 0) > 0 || (e.wetT || 0) > 0);
    if (tok === "lowHp40") return e.hp <= e.maxHp * 0.4;
    if (tok === "lowHp50") return e.hp <= e.maxHp * 0.5;
    if (tok === "bossOrElite") return (e.type === "boss" || !!e.elite);
    if (tok === "poisonStacks") return (e.poisonStacks || 0) > 5;
    if (tok === "nearWall") { var rm = G.run && G.run.room; return !!rm && (e.x <= 46 || e.x + e.w >= rm.worldW - 46); }
    if (tok === "airborne") return !e.onGround;
    if (tok === "windup") return !!((e.sign && !e.sign.lk && e.sign.t < e.sign.wd) || /windup|charge|slam_wind|lunge|bash|dash|dive|slam|aim|attack|shoot|spit|volley|teleport_in|charge_wind/.test(e.mode || ""));
    return false;
  }

  function hitEnemy(e, baseDmg, opts) {
    opts = opts || {};
    if (!e || e.dead) return;
    if (e.invuln > 0) {
      spawnFloater(e.x + e.w / 2, e.y - 7, "免疫", "#b9c6d6", 7);
      return;
    }
    if (!isFinite(e.hp)) e.hp = 0;
    if (e.hp <= 0) { killEnemy(e); return; }
    if (!isFinite(baseDmg) || baseDmg < 0) baseDmg = 1;
    var run = G.run;
    var ecx = e.x + e.w / 2;
    var ecy = e.y + e.h / 2;
    var blocked = false;
    var hasShield = (e.type === "guard" && e.shieldUp) || (e.block && e.shieldUp !== false);
    var fromFront = ((opts.srcX == null ? ecx - e.facing * 30 : opts.srcX) - ecx) * e.facing >= -2;
    var breaksGuard = !!opts.breaksGuard;
    var wpnCur = run && WEAPONS[run.weapon];
    if (wpnCur) {
      if (wpnCur.affixBackBonus && !fromFront) baseDmg *= wpnCur.affixBackBonus;
      if (wpnCur.affixQuad) baseDmg *= 4;
      if (wpnCur.affixGoldDmg) baseDmg += Math.round(((run && run.gold) || 0) * 0.01);
      if (wpnCur.affixGoldCrit) opts.critMul = (opts.critMul || 2) * (1 + Math.min(2, ((run && run.gold) || 0) / 20000));
      if (wpnCur.affixCounter && player && (player.justParryT || 0) > 0) opts.bonusPct = (opts.bonusPct || 0) + 3;
      if (player && (player.fireVacBonus || 1) > 1) baseDmg *= player.fireVacBonus;
      if (player && (player.godStacks || 0) > 0) baseDmg *= (1 + 0.25 * player.godStacks);
    }
    if (hasShield && !breaksGuard && fromFront) blocked = true;
    var forceCrit = !!opts.alwaysCrit || critConditionMet(e, opts.critIf, fromFront) || (e.woundT || 0) > 0;
    var roll = rollDamage(baseDmg * (opts.dmgMul || 1), forceCrit, opts.critMul);
    var dmg = roll.amount;
    if (player) {
      player.lastHitCrit = !!(roll.crit && !blocked);
      if (roll.crit && !blocked && wpnCur) {
        if (wpnCur.affixRunCrit) player.speedBuffT = 5;
        if (wpnCur.affixShieldCrit) player.globalShieldT = Math.max(player.globalShieldT || 0, 0.8);
        if (wpnCur.affixCritStun && !e.dead) e.stunT = Math.max(e.stunT || 0, 1.2);
        if (wpnCur.key === "quickbow" && wpnCur.affixHas && wpnCur.affixHas("神射手") && run) { run.ammo = run.ammo || {}; var qm = ammoMaxFor(wpnCur); run.ammo.quickbow = Math.min(qm, (run.ammo.quickbow == null ? qm : run.ammo.quickbow) + 1); }
      }
    }
    if (e.woundT > 0) e.woundT = 0;
    if (!isFinite(dmg) || dmg < 1) dmg = 1;
    if (opts.bonusBelow && e.type !== "boss" && e.hp / e.maxHp <= opts.bonusBelow) {
      dmg = Math.round(dmg * (1 + (opts.bonusPct || 0)));
    }
    if (blocked) {
      dmg = Math.max(1, Math.round(roll.amount * 0.34));
      roll.crit = false;
    }
    e.hp -= dmg;
    e.hitFlash = 0.15;
    if (opts.stuck) e.stuck = (e.stuck || 0) + 1;
    if (opts.root) { e.rootT = Math.max(e.rootT || 0, opts.root); e.vx = 0; }
    if (opts.freeze) {
      e.freezeT = opts.freeze;
      e.stunT = Math.max(e.stunT || 0, opts.freeze);
      e.actionKind = "";
      e.actionT = 0;
      applyStatus(e, { type: "chill", mul: 0.55, dur: 2.4 });
    }
    if (opts.wound) e.woundT = opts.wound;
    var col = e.color || "#ff9f6e";
    var dir = (opts.srcX == null ? ecx - e.facing * 30 : opts.srcX) <= ecx ? 1 : -1;
    if (!isFinite(e.hp)) e.hp = 0;
    if (e.hp <= 0) {
      spawnFloater(ecx, e.y - 6, blocked ? "格挡" : "-" + dmg + (roll.crit ? "!" : ""), blocked ? "#9fb4c8" : roll.crit ? "#ffe16a" : "#fff3d6", roll.crit ? 9 : 8);
      if (opts.ghost && e.type !== "boss" && run) G.run.projectiles.push({ friendly: true, kind: "spr", spr: "fxMagicOrb", x: e.x + e.w / 2, y: e.y + e.h / 2, vx: -e.facing * 40, vy: -70, dmg: 6, knock: 60, lift: 0, pierce: 0, life: 2.4, color: "#b6ffd0", hitList: [], delay: 0.25, gravity: 0, homing: true, explode: true, explodeR: 42, explodeDmg: Math.max(8, Math.round(e.maxHp * 0.5)), heavy: false, age: 0, spin: 0.001, returning: false, travel: 0, ghostChain: true, wkey: "reaper" });
      killEnemy(e);
      return;
    }
    if (blocked) {
      e.shieldFlash = 0.22;
      e.shieldWear = (e.shieldWear || 0) + 1;
      spawnFloater(ecx, e.y - 6, "-" + dmg + " 格挡", "#bfe9ff", 8);
      spawnParticles(ecx + e.facing * 8, e.y + 10, 5, { color: "#bfe9ff", speed: 90, life: 0.22, gravity: 160 });
      sfx("block");
      if (opts.knock && e.type !== "boss") e.vx += dir * opts.knock * 0.18;
      if (e.shieldWear >= 4 || (opts.heavy && roll.amount >= e.maxHp * 0.18)) breakEnemyGuard(e);
      return;
    }
    if (hasShield && breaksGuard && fromFront) breakEnemyGuard(e, true);
    if (opts.pull && e.type !== "boss") {
      // 拉拽改成一小段匀速位移，不直接改坐标（避免敌人瞬移）
      var pullDist = Math.min(opts.pull, Math.abs((opts.srcX || ecx) - ecx) * 0.82);
      e.pullT = 0.16;
      e.pullVx = dir * -1 * pullDist / 0.16;
      e.vx = 0;
    } else if (opts.pull && e.type === "boss") {
      e.vx += dir * -1 * Math.min(opts.pull, 40) * 0.08;
    }
    if (opts.knock) {
      if (e.type !== "boss") {
        var factor = (e.elite ? 0.55 : 1) * (e.block ? 0.6 : 1);
        e.vx += dir * opts.knock * factor;
        if (opts.lift && !e.fly && e.trait !== "heavy") {
          e.vy = opts.lift * (e.elite ? 0.55 : 1);
          e.onGround = false;
        } else if (opts.lift && e.fly) {
          e.vy += opts.lift * 0.25;
        }
      } else {
        e.vx += dir * opts.knock * 0.06;
      }
    }
    if (!blocked) {
      if (opts.kind === "melee" && player && (player.shieldBuffT || 0) > 0) opts.bonusPct = (opts.bonusPct || 0) + 0.5;
    if (opts.kind === "melee" || opts.kind === "skill" || opts.kind === "parry" || opts.kind === "chain") {
        if (opts.kind === "parry" && e.type === "boss") {
          e.stunT = Math.max(e.stunT || 0, 0.42);
          e.mode = "stun";
          e.t = 0;
          e.vx = 0;
        } else if (e.type !== "boss" && (e.type !== "bat" || opts.kind === "parry" || opts.kind === "skill")) {
          e.stunT = Math.max(e.stunT || 0, opts.kind === "skill" ? 0.55 : opts.kind === "parry" ? 0.42 : (opts.heavy ? 0.34 : 0.16));
          e.actionT = 0;
          e.actionKind = "";
        }
      }
      if (opts.stun) {
        var st = e.type === "boss" ? Math.min(opts.stun, 0.28) : opts.stun;
        e.stunT = Math.max(e.stunT || 0, st);
        if (e.type !== "boss") { e.actionT = 0; e.actionKind = ""; }
      }
      if (opts.effect) {
        applyStatus(e, opts.effect);
        if (wpnCur && wpnCur.affixBleedProp && opts.effect.type === "bleed" && run && run.room) run.room.enemies.forEach(function (o) { if (o !== e && !o.dead && Math.abs((o.x + o.w / 2) - ecx) <= 56 && Math.abs((o.y + o.h / 2) - ecy) <= 52) applyStatus(o, opts.effect); });
      }
      if (opts.healOnHit && run && player && run.hp < maxHp(run)) {
        var beforeHeal = run.hp;
        run.hp = Math.min(maxHp(run), run.hp + opts.healOnHit);
        if (run.hp > beforeHeal) spawnFloater(player.x + player.w / 2, player.y - 9, "+" + (run.hp - beforeHeal), "#8ff0b0", 7);
      }
      if (opts.chain && !opts.noChain) {
        chainLightning(ecx, ecy, e, opts.chain, opts.chainDmg || Math.round(dmg * 0.5), opts.color || col);
      }
    }
    spawnFloater(ecx, e.y - 6, "-" + dmg + (roll.crit ? "!" : ""), roll.crit ? "#ffe16a" : "#fff3d6", roll.crit ? 9 : 8);
    spawnParticles(ecx, ecy, opts.kind === "skill" ? 8 : (opts.heavy ? 8 : 6), {
      color: opts.color || col, speed: 60 + (opts.heavy ? 60 : 0), life: 0.28, gravity: 220
    });
    if (opts.effect && opts.effect.type) {
      spawnFloater(ecx, e.y - 16, ({ bleed: "流血", burn: "灼烧", poison: "中毒", chill: "冰缓", shock: "感电" })[opts.effect.type] || "", opts.effect.type === "burn" ? "#ffb05c" : opts.effect.type === "poison" ? "#b6ff7a" : opts.effect.type === "chill" ? "#8fd7ff" : "#ff8f8f", 7);
    }
    if (e.type === "boss" && e.hp > 0) {
      if (e.phase === 1 && e.hp <= e.maxHp * 0.66) startBossPhase(e, 2);
      else if (e.phase === 2 && e.hp <= e.maxHp * 0.33) startBossPhase(e, 3);
    }
  }


  function breakEnemyGuard(e, silent) {
    if (!e || e.dead || e.type === "boss") return;
    e.shieldBreakT = 2.4;
    e.shieldUp = false;
    e.shieldWear = 0;
    e.shieldFlash = 0;
    e.stunT = Math.max(e.stunT || 0, 0.55);
    e.actionKind = "";
    e.actionT = 0;
    spawnFloater(e.x + e.w / 2, e.y - 13, "破防!", "#ffe16a", 9);
    spawnParticles(e.x + e.w / 2 + e.facing * 7, e.y + e.h * 0.5, 10, { color: "#bfe9ff", speed: 130, life: 0.38, gravity: 240 });
    if (!silent) sfx("block");
  }

  function killEnemy(e) {
    if (e.dead) return;
    e.dead = true;
    e.deadT = 0;
    e.hp = 0;
    e.vx = 0;
    e.vy = 0;
    e.stunT = 0;
    e.shieldUp = false;
    e.shieldBreakT = 0;
    e.actionKind = "";
    e.actionT = 0;
    e.hidden = false;
    var run = G.run;
    if (run && run.training) {   // 训练房：无掉落、无计数；只有对战目标倒下才结束，召唤的小兵不算
      spawnParticles(e.x + e.w / 2, e.y + e.h / 2, 16, { color: e.color || "#c18cff", speed: 160, life: 0.5, gravity: 240 });
      sfx("die");
      if (e === run.duelTarget) G.pending = { duel: true, delay: 1.0 };
      return;
    }
    var room = run.room;
    var wpn = run && WEAPONS[run.weapon];
    if (e.markT > 0 && room) { room.enemies.forEach(function (o) { if (o !== e && !o.dead && Math.abs((o.x + o.w / 2) - (e.x + e.w / 2)) <= 110) o.markT = Math.max(o.markT || 0, 15); }); }
    if (wpn && player && wpn.mechOnKill) wpn.mechOnKill(e, player, run, room, wpn);
    if (wpn && player && wpn.affixHas) {
      if (wpn.key === "exp_light_29" && (player.whirlT || 0) > 0) player.whirlT = Math.min(8, player.whirlT + 2);
      if (wpn.affixRunKill || wpn.affixHas("击杀加速")) player.speedBuffT = 5;
      if (wpn.affixShieldKill || wpn.affixHas("击杀护盾")) player.globalShieldT = Math.max(player.globalShieldT || 0, 1.0);
      if ((wpn.affixGoldRain || wpn.affixHas("金币雨")) && player.lastStrike && player.lastStrike.idx === (wpn.combo.length - 1) && run) { run.gold += 100; player.goldPickT = 3; spawnFloater(e.x + e.w / 2, e.y - 10, "+100 金币雨", "#ffd166", 9); updateHud(true); }
      if (wpn.affixDeathFreeze || wpn.affixHas("Death Freeze")) { if (run && run.room) run.room.enemies.forEach(function (o) { if (o !== e && !o.dead && Math.abs((o.x + o.w / 2) - (e.x + e.w / 2)) <= 85) hitEnemy(o, 2, { kind: "ranged", freeze: 1.8, knock: 10, srcX: e.x + e.w / 2, color: "#c9f5ff" }); }); }
      if (wpn.affixRebuild || wpn.affixHas("Rebuild on Kill")) player.toothBreakT = 0;
      if (wpn.affixOmae || wpn.affixHas("你已经死了")) { if (run && run.room) spawnAllyZone(run.room, e.x + e.w / 2, null, { r: 38, t: 0.2, delay: 0.05, once: true, dmg: 70, color: "#ffb05c", knock: 100 }); }
      if (wpn.affixCutCutCut || wpn.affixHas("斩斩斩")) { run.kills += 2; }
      if (wpn.affixAlmostPerfect || wpn.affixHas("几乎完美")) { if ((player.noHurtT || 0) < 1) player.noHurtT = 16; }
      if (wpn.affixDeathWorm || wpn.affixHas("Death Worm")) { if (run && run.room) for (var dwi = 0; dwi < 2; dwi++) run.projectiles.push({ friendly: true, kind: "spore", x: e.x + e.w / 2, y: e.y + e.h / 2, vx: (dwi ? 80 : -80), vy: -80, dmg: 10, knock: 30, lift: 0, pierce: 0, life: 1.6, color: "#b6ffd0", hitList: [], delay: 0, gravity: 0, homing: true, effect: null, age: 0, spin: 0, heavy: false, wkey: wpn.key }); }
      if (wpn.key === "exp_ranged_68") { player.souls = Math.min(9, (player.souls || 0) + 1); spawnFloater(e.x + e.w / 2, e.y - 12, "收魂 " + player.souls, "#b6ffd0", 8); }
      if (wpn.affixGoldRain || wpn.affixHas("金币雨")) { /* handled below */ }
      if ((wpn.affixGore || wpn.affixHas("血腥暴力")) && player.lastHitCrit && run && run.room) { run.room.enemies.forEach(function (o) { if (o !== e && !o.dead && Math.abs((o.x + o.w / 2) - (e.x + e.w / 2)) <= 95 && Math.abs((o.y + o.h / 2) - (e.y + e.h / 2)) <= 75) shieldStun(o, 1.5); }); player.lastHitCrit = false; }
    }
    if (wpn && player) {
      if (wpn.trait === "ghost" && e.type !== "boss") {
        run.projectiles.push({
          friendly: true, kind: "spr", spr: "fxMagicOrb", x: e.x + e.w / 2, y: e.y + e.h / 2, vx: -e.facing * 40, vy: -70,
          dmg: 6, knock: 60, lift: 0, pierce: 0, life: 2.4, color: wpn.color, hitList: [], delay: 0.25, gravity: 0,
          homing: true, explode: true, explodeR: 42, explodeDmg: Math.max(8, Math.round(e.maxHp * 0.5)), heavy: false, ghostChain: true, wkey: "reaper",
          age: 0, spin: 0.001, returning: false, travel: 0
        });
      }
      if (wpn.trait === "multiKill") {
        if (player.animT - (player.killT || 0) < 1.5) player.killN = (player.killN || 0) + 1;
        else player.killN = 1;
        player.killT = player.animT;
        if (player.killN >= 2) { player.lanceBuffT = 6; player.killN = 0; }
      }
    }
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
    var col = e.color || (e.type === "guard" ? "#9ac0cf" : e.type === "spitter" ? "#c59bff" : e.type === "bat" ? "#ffcf7a" : "#ff9f6e");
    spawnParticles(e.x + e.w / 2, e.y + e.h / 2, e.elite ? 18 : 9, { color: col, speed: 130, life: 0.5, gravity: 280 });
    if (e.trait === "deathBurst") {
      var bcx = e.x + e.w / 2;
      var bcy = e.y + e.h / 2;
      var bdmg = Math.max(4, Math.round((e.dmg || 8) * 0.45));
      for (var q = 0; q < 6; q++) {
        var qa = (q / 6) * TAU + 0.3;
        run.projectiles.push({
          friendly: false, kind: "orb", x: bcx, y: bcy,
          vx: Math.cos(qa) * 135, vy: Math.sin(qa) * 135,
          dmg: bdmg, life: 1.4, color: e.accent || col, r: 3
        });
      }
      spawnParticles(bcx, bcy, 12, { color: e.accent || col, speed: 150, life: 0.4, gravity: 40 });
    }
    sfx("hit");
    var goldCount = e.elite ? 4 : (1 + (Math.random() < 0.5 ? 1 : 0));
    var goldVal = 1 + (e.elite ? 2 : 0) + Math.floor(run.stage / 2);
    for (var i = 0; i < goldCount; i++) {
      addPickup("gold", e.x + e.w / 2, e.y + e.h / 2 - 4, goldVal);
    }
    var cellChance = e.elite ? 1 : (e.block || e.kind === "heavy" || e.type === "guard" || e.type === "spitter" ? 0.28 : 0.14) + run.stage * 0.02;
    if (Math.random() < cellChance) addPickup("cell", e.x + e.w / 2, e.y + e.h / 2 - 4, 1);
    if (Math.random() < 0.07) addPickup("heart", e.x + e.w / 2, e.y + e.h / 2 - 4, 1);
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
    var room = G.run && G.run.room;
    if (e.onGround) {
      var gt = room ? groundAt(room, e.x + e.w / 2) : GY;
      if (gt == null) { e.onGround = false; e.vy = 0; }
      else { e.y = gt - e.h; e.vy = 0; }
    } else {
      e.vy += GRAV * dt;
      e.y += e.vy * dt;
      var gy = room ? groundAt(room, e.x + e.w / 2) : GY;
      if (gy != null && e.vy >= 0 && e.y + e.h >= gy) {
        e.y = gy - e.h;
        e.vy = 0;
        e.onGround = true;
        e.vx *= 0.6;
      } else if (room && e.y > PIT_FALL_Y && e.type !== "boss" && !e.dead) {
        killEnemy(e);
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
      e.shieldFlash = Math.max(0, (e.shieldFlash || 0) - dt);
      if (e.shieldBreakT > 0) {
        e.shieldBreakT = Math.max(0, e.shieldBreakT - dt);
        e.shieldUp = false;
      }
      if (e.invuln > 0) e.invuln = Math.max(0, e.invuln - dt);
      if (e.pullT > 0) {
        e.pullT = Math.max(0, e.pullT - dt);
        e.x = clamp(e.x + e.pullVx * dt, 8, Math.max(8, room.worldW - e.w - 8));
        e.vx = 0;
      }
      if (e.dead) { e.deadT = (isFinite(e.deadT) ? e.deadT : 0) + dt; continue; }
      if (e.stunT > 0) e.stunT = Math.max(0, e.stunT - dt);
      if (e.rootT > 0) { e.rootT = Math.max(0, e.rootT - dt); e.vx = 0; }
      if (e.freezeT > 0) { var _ft = e.freezeT; e.freezeT = Math.max(0, e.freezeT - dt); if (_ft > 0 && e.freezeT <= 0) { e.slowT = Math.max(e.slowT || 0, e.strongIceT ? 2.2 : 1.05); e.slowMul = Math.min(e.slowMul == null ? 1 : e.slowMul, e.strongIceT ? 0.5 : 0.6); e.strongIceT = 0; } }
      if (e.woundT > 0) e.woundT = Math.max(0, e.woundT - dt);
      if (e.slowT > 0) {
        e.slowT = Math.max(0, e.slowT - dt);
        if (e.slowT === 0) e.slowMul = 1;
      }
      if (e.type !== "boss") {
        var ticked = false;
        var dotDmg = 0;
        if (e.oiledT > 0) e.oiledT = Math.max(0, e.oiledT - dt);
        if (e.wetT > 0) e.wetT = Math.max(0, e.wetT - dt);
        if (e.poisonT <= 0) e.poisonStacks = 0;
        if (e.markT > 0) { e.markT = Math.max(0, e.markT - dt); dotDmg += 52 * dt; ticked = true; }
        if (e.bleedT > 0) { e.bleedT = Math.max(0, e.bleedT - dt); dotDmg += (e.bleedDps || 0) * dt; ticked = true; }
        if (e.burnT > 0) { e.burnT = Math.max(0, e.burnT - dt); dotDmg += (e.burnDps || 0) * dt; ticked = true; }
        if (e.poisonT > 0) { e.poisonT = Math.max(0, e.poisonT - dt); dotDmg += (e.poisonDps || 0) * dt; ticked = true; }
        if (ticked) {
          e.dotTick = (e.dotTick || 0) + dotDmg;
          if (e.dotTick >= 1) {
            var dd = Math.floor(e.dotTick);
            e.dotTick -= dd;
            e.hp -= dd;
            e.hitFlash = Math.max(e.hitFlash, 0.08);
            spawnFloater(e.x + e.w / 2, e.y - 3, "-" + dd, e.poisonT > 0 ? "#b6ff7a" : e.burnT > 0 ? "#ffb05c" : "#ff8f8f", 6);
            if (e.hp <= 0) { killEnemy(e); continue; }
          }
        }
      }
      if (e.type !== "boss" && ENEMY_SIGN[e.type]) {
        if (e.sign && e.stunT > 0) e.sign = null;
        if (e.sign) { stepEnemySign(e, dt, p, room); continue; }
        e.signCd = Math.max(0, e.signCd - dt);
        if (!e.signRage && e.hp > 0 && e.hp <= e.maxHp * 0.4) { e.signRage = 1; e.signCd = Math.min(e.signCd, 0.2); }
        if (e.signCd <= 0 && tryStartEnemySign(e, p, room)) { stepEnemySign(e, dt, p, room); continue; }
      }
      if (e.type === "husk") updateHusk(e, dt, p, room);
      else if (e.type === "guard") updateGuard(e, dt, p, room);
      else if (e.type === "spitter") updateSpitter(e, dt, p, room);
      else if (e.type === "bat") updateBat(e, dt, p, room);
      else if (e.type === "hound") updateHound(e, dt, p, room);
      else if (e.type === "totem") updateTotem(e, dt, p, room);
      else if (e.type === "wisp") updateWisp(e, dt, p, room);
      else if (e.type === "brute") updateBrute(e, dt, p, room);
      else if (e.type === "boss") updateBossVariant(e, dt, p, room);
      else if (e.morph) updateMorphEnemy(e, dt, p, room);
    }
    var keepN = 0;
    for (var li = 0; li < list.length; li++) {
      var en = list[li];
      if (!(en.dead && (!isFinite(en.deadT) || en.deadT >= 0.34))) list[keepN++] = en;
    }
    list.length = keepN;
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
      if (e.t >= (e.sprAlt ? 0.5 : 0.34)) { e.mode = "lunge"; e.t = 0; e.hitOnce = false; e.vx = e.facing * (e.sprAlt ? 70 : 126); }
    } else if (e.mode === "lunge") {
      e.t += dt;
      e.vx = e.facing * (e.sprAlt ? 70 : 126);
      var hx = e.sprAlt ? (e.facing > 0 ? e.x : e.x - 16) : e.x;
      if (!e.hitOnce && overlap(hx, e.y, e.w + (e.sprAlt ? 16 : 0), e.h, p.x, p.y, p.w, p.h)) {
        e.hitOnce = true;
        if (e.sprAlt) hurtPlayer(Math.round(e.dmg * 1.3), e.x + e.w / 2, { knock: 150 });
        else hurtPlayer(e.dmg, e.x + e.w / 2);
      }
      if (e.t >= (e.sprAlt ? 0.26 : 0.2)) { e.mode = "recover"; e.t = 0; e.vx = 0; }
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
        e.sprAlt = Math.random() < 0.45;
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
      e.shieldUp = (e.shieldBreakT || 0) <= 0;
      e.t += dt;
      e.vx = 0;
      if (e.t >= (e.sprAlt ? 0.55 : 0.42)) { e.mode = "bash"; e.t = 0; e.hitOnce = false; e.shieldUp = false; e.vx = e.facing * (e.sprAlt ? 230 : 170); }
    } else if (e.mode === "bash") {
      e.shieldUp = false;
      e.t += dt;
      e.vx = e.facing * (e.sprAlt ? 230 : 150);
      if (!e.hitOnce && overlap(e.x, e.y, e.w, e.h, p.x, p.y, p.w, p.h)) {
        e.hitOnce = true;
        hurtPlayer(e.sprAlt ? Math.round(e.dmg * 1.2) : e.dmg, e.x + e.w / 2, { knock: e.sprAlt ? 230 : 170 });
      }
      if (e.t >= (e.sprAlt ? 0.34 : 0.22)) { e.mode = "recover"; e.t = 0; e.vx = 0; }
    } else if (e.mode === "recover") {
      e.shieldUp = false;
      e.t += dt;
      e.vx = approach(e.vx, 0, 600 * dt);
      if (e.t >= 0.58) { e.mode = "walk"; e.t = 0; e.shieldUp = (e.shieldBreakT || 0) <= 0; }
    } else {
      e.mode = "walk";
      e.shieldUp = (e.shieldBreakT || 0) <= 0;
      e.facing = dx >= 0 ? 1 : -1;
      if (Math.abs(dx) > 34) e.vx = approach(e.vx, e.facing * e.speed, 220 * dt);
      else e.vx = approach(e.vx, 0, 300 * dt);
      if (Math.abs(dx) < 56 && Math.abs((p.y + p.h) - (e.y + e.h)) < 40 && p.rollT <= 0) {
        e.mode = "windup";
        e.t = 0;
        e.vx = 0;
        e.sprAlt = Math.random() < 0.4;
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
      if (e.t >= (e.sprAlt ? 0.4 : 0.28)) {
        e.mode = "dash";
        e.t = 0;
        e.hitOnce = false;
        e.vx = e.facing * (e.sprAlt ? 120 : 215 + room.stage * 4);
        sfx("telegraph");
      }
    } else if (e.mode === "dash") {
      e.t += dt;
      if (!e.hitOnce && overlap(e.x, e.y, e.w, e.h, p.x, p.y, p.w, p.h)) {
        e.hitOnce = true;
        hurtPlayer(e.sprAlt ? Math.round(e.dmg * 1.25) : e.dmg, e.x + e.w / 2, { knock: e.sprAlt ? 150 : 125 });
      }
      if (e.t >= (e.sprAlt ? 0.22 : 0.3) || Math.abs(e.vx) < 50) {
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
        e.sprAlt = Math.random() < 0.4;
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
      if (e.t >= (e.sprAlt ? 0.4 : 0.62)) {
        var cx = e.x + e.w / 2;
        var cy = e.y + 8;
        if (e.sprAlt) {
          spawnShock(cx, -1, 90, e.dmg);
          spawnShock(cx, 1, 90, e.dmg);
        } else {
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
        e.sprAlt = Math.random() < 0.4;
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
    if (e.mode === "roll") {
      e.t += dt;
      if (!e.hitOnce && overlap(e.x, e.y, e.w, e.h, p.x, p.y, p.w, p.h)) {
        e.hitOnce = true;
        hurtPlayer(e.dmg, cx, { knock: 140 });
      }
      if (e.t >= 0.26) { e.mode = "recover"; e.t = 0; e.cool = 1.1 + Math.random() * 0.6; }
      integrateBat(e, room, dt);
      return;
    }
    if (e.mode === "windup") {
      e.t += dt;
      e.vx = approach(e.vx, 0, 420 * dt);
      e.vy = approach(e.vy, 0, 420 * dt);
      if (e.t >= (e.sprAlt ? 0.3 : 0.46)) {
        if (e.sprAlt) {
          e.mode = "roll";
          e.t = 0;
          e.hitOnce = false;
          e.vx = (pcx >= cx ? 1 : -1) * 260;
          e.vy = clamp((pcy - cy) * 2.2, -160, 160);
          sfx("roll");
          integrateBat(e, room, dt);
          return;
        }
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
        e.sprAlt = Math.random() < 0.4;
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
      if (e.t >= (e.sprAlt ? 0.8 : 0.64)) {
        e.mode = "slam";
        e.t = 0;
        G.shake = Math.max(G.shake, 2.4);
        var cx = e.x + e.w / 2;
        spawnParticles(cx, GY - 3, 18, { color: "#ffcf7a", speed: 200, life: 0.45, gravity: 360 });
        if (e.sprAlt) {
          var bx = e.facing > 0 ? cx : cx - 66;
          if (overlap(bx, e.y - 8, 66, e.h + 8, p.x, p.y, p.w, p.h)) hurtPlayer(Math.round(e.dmg * 1.25), cx, { knock: 220 });
        } else {
          spawnShock(cx, -1, 125, Math.round(e.dmg * 0.68));
          spawnShock(cx, 1, 125, Math.round(e.dmg * 0.68));
          if (overlap(cx - 30, GY - 20, 60, 20, p.x, p.y, p.w, p.h)) {
            hurtPlayer(e.dmg, cx, { knock: 190 });
          }
        }
        sfx("slam");
      }
    } else if (e.mode === "slam") {
      e.t += dt;
      e.vx = approach(e.vx, 0, 800 * dt);
      if (e.t >= (e.sprAlt ? 0.6 : 0.55)) { e.mode = "walk"; e.t = 0; }
    } else {
      e.mode = "walk";
      e.facing = dx >= 0 ? 1 : -1;
      if (e.cool <= 0 && Math.abs(dx) < 94 && Math.abs((p.y + p.h) - (e.y + e.h)) < 44) {
        e.mode = "slam_wind";
        e.t = 0;
        e.vx = 0;
        e.sprAlt = Math.random() < 0.4;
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
    if (!e.fly && room && room.blocks && room.blocks.length) {
      var ox = e.x;
      e.x += e.vx * dt;
      if (e.x < 8) { e.x = 8; e.vx = 0; }
      if (e.x + e.w > room.worldW - 8) { e.x = room.worldW - 8 - e.w; e.vx = 0; }
      // 抬升的山脊是墙：普通小怪不攀爬，撞到就停在崖边；平地块照常走（可走进峡谷掉落）
      var gy = groundAt(room, e.x + e.w / 2);
      if (gy != null && gy < GY - 1 && gy < e.y + e.h - 1) {
        e.x = ox; e.vx = 0;
      }
      return;
    }
    e.x += e.vx * dt;
    if (e.x < 8) { e.x = 8; e.vx = 0; }
    if (e.x + e.w > room.worldW - 8) { e.x = room.worldW - 8 - e.w; e.vx = 0; }
  }

  /* ---------------- Boss 招式表 ----------------
     每个 Boss 11 招：ph 是解锁阶段（1 起），wind / dur 与各项参数按 [阶段1, 阶段2, 阶段3] 给值。
     anim 指向该 Boss 图集里已有的攻击动画；kind 是执行器里的招式类型。 */
  var BOSS_ORB = { warden: "#ffb05c", oracle: "#c9a6ff", mother: "#b6ff7a", artificer: "#ff8a4c", origin: "#9e8cff" };
  function mvVal(v, ph) { return Array.isArray(v) ? v[Math.min(ph, v.length - 1)] : v; }
  function M(id, name, kind, anim, ph, wind, dur, extra) {
    var m = { id: id, name: name, kind: kind, anim: anim, ph: ph, wind: wind, dur: dur || 0.3 };
    for (var k in extra) m[k] = extra[k];
    return m;
  }
  function updateBossMarks(room, dt) {
    if (!room.marks || !room.marks.length) return;
    var keep = [];
    for (var i = 0; i < room.marks.length; i++) {
      var mk = room.marks[i];
      mk.t -= dt;
      if (mk.t > 0) { keep.push(mk); continue; }
      if (mk.kind === "rain") {
        G.run.projectiles.push({ friendly: false, kind: "orb", x: mk.x, y: 30, vx: 0, vy: 300, dmg: mk.dmg, life: 1.0, color: mk.color, r: 4, spin: 0 });
      } else if (mk.kind === "warn") {
        spawnParticles(mk.x, GY - 4, 8, { color: mk.color || "#ffffff", speed: 110, life: 0.3, gravity: 180 });
      } else {
        spawnParticles(mk.x, GY - 4, 12, { color: mk.color, speed: 150, life: 0.4, gravity: 200 });
        if (player && !player.dead && Math.abs(player.x + player.w / 2 - mk.x) <= mk.r + 6 && player.y + player.h > GY - 26) {
          hurtPlayer(mk.dmg, mk.x, mk.hazard ? { knock: 160, hazard: true } : { knock: 160 });
        }
        sfx("slam");
      }
    }
    room.marks = keep;
  }
  // 普通敌人的持续区域（蜡池/毒雾/蛛网等）：到时消失，站在区域内按节奏受伤；跳跃或离开区域可躲开
  function updateEnemyZones(room, dt) {
    if (!room.zones || !room.zones.length) return;
    var keep = [];
    for (var i = 0; i < room.zones.length; i++) {
      var z = room.zones[i];
      z.t -= dt;
      if (z.t <= 0) continue;
      z.tick -= dt;
      if (z.tick <= 0) {
        z.tick = 0.45;
        var zgy2 = z.y == null ? GY : z.y;
        if (player && !player.dead && player.onGround && Math.abs(player.x + player.w / 2 - z.x) <= z.r && Math.abs(player.y + player.h - zgy2) < 36) {
          hurtPlayer(z.dmg, z.x, { knock: 70, hazard: true });
        }
      }
      keep.push(z);
    }
    room.zones = keep;
  }
  function drawBossMarks(room, time) {
    if (!room.marks || !room.marks.length) return;
    room.marks.forEach(function (mk) {
      var a = clamp(1 - mk.t / 1.2, 0.25, 1);
      ctx.save();
      ctx.strokeStyle = rgba(mk.color, a);
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(mk.x, GY - 2, mk.r, 4, 0, 0, TAU); ctx.stroke();
      ctx.fillStyle = rgba(mk.color, a * 0.18);
      ctx.fill();
      ctx.restore();
    });
  }
  function drawEnemyZones(room, time) {
    if (!room.zones || !room.zones.length) return;
    room.zones.forEach(function (z) {
      var p = clamp(z.t / (z.maxT || 3), 0, 1);
      var zgy = z.y == null ? GY : z.y;
      ctx.save();
      ctx.strokeStyle = rgba(z.color, 0.34 + 0.2 * Math.sin(time * 6));
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(z.x, zgy - 2, z.r, z.r * 0.28, 0, 0, TAU); ctx.stroke();
      ctx.fillStyle = rgba(z.color, 0.1 + 0.05 * Math.sin(time * 5));
      ctx.fill();
      ctx.strokeStyle = rgba(z.color, 0.72);
      ctx.beginPath(); ctx.ellipse(z.x, zgy - 2, z.r * 0.68, z.r * 0.19, 0, -Math.PI / 2, -Math.PI / 2 + TAU * p); ctx.stroke();
      ctx.restore();
    });
  }
  function startBossPhase(e, n) {
    e.mode = "phase";
    e.t = 0;
    e.invuln = 1.05;
    e.vx = 0;
    e.phase = n;
    G.shake = 2.6;
    spawnParticles(e.x + e.w / 2, e.y + e.h / 2, 26, { color: "#ff5d8a", speed: 210, life: 0.7, gravity: 100 });
    spawnParticles(e.x + e.w / 2, e.y + e.h / 2, 16, { color: "#c18cff", speed: 150, life: 0.8, gravity: 0 });
    sfx("boss");
    addToast((e.name || "世界首领") + (n >= 3 ? " 濒死暴走 · 新招式解禁" : " 进入狂怒 · 注意弹幕与冲撞"));
    updateHud(true);
  }

  function spawnBossOrb(x, y, vx, vy, dmg) {
    G.run.projectiles.push({
      friendly: false, kind: "orb", x: x, y: y, vx: vx, vy: vy,
      dmg: dmg == null ? 12 : dmg, life: 4.5, color: "#ff7ad1", r: 3.5
    });
  }

  function spawnShock(x, dir, speed, dmg, gy) {
    var sy = gy == null ? groundOr(G.run && G.run.room, x) : gy;
    G.run.projectiles.push({
      friendly: false, kind: "shock", x: x, y: sy - 9,
      vx: dir * speed, vy: 0, dmg: dmg == null ? 12 : dmg,
      life: 1.45, color: "#ffb454"
    });
  }

  /* ---------- 通用新敌人 AI ---------- */

  var BULLET_COLORS = {
    spore: "#c58bff", wax: "#ffc05a", icicle: "#bfeaff", bell: "#e8f5ff", gust: "#a9e7c2",
    ember: "#ff9c74", magma: "#ff9c74", petal: "#ff9dd8", boneArrow: "#e9e2c8", boneOrb: "#e9e2c8",
    voidBeam: "#9e8cff", starBeam: "#ffe27a", starOrb: "#ffe27a", sunBeam: "#fff3c4", bile: "#b8d957"
  };

  function morphBulletColor(e) {
    return BULLET_COLORS[e.bullet] || e.accent || e.color || "#ffb454";
  }

  var ENEMY_SIGN_ATK = {};
  var ENEMY_SIGN_DRAW = {};
  function esHurt(e, dmg, opts, srcX) {
    var before = G.run.hp;
    hurtPlayer(dmg, srcX == null ? e.x + e.w / 2 : srcX, opts || {});
    return G.run.hp < before;
  }
  function esGround(e, room, dt, vx) {
    e.vx = vx;
    stepGroundEnemy(e, dt);
    applyEnemyX(e, room, dt);
  }
  function esFly(e, room, dt, vx, vy) {
    e.vx = approach(e.vx, vx, 620 * dt);
    e.vy = approach(e.vy, vy, 620 * dt);
    integrateBat(e, room, dt);
  }
  function esFace(e, p) {
    e.facing = (p.x + p.w / 2) >= (e.x + e.w / 2) ? 1 : -1;
    return e.facing;
  }
  function tryStartEnemySign(e, p, room) {
    var meta = ENEMY_SIGN[e.type];
    var sk = skillDef("enemy", e.type);
    if (!meta || !sk || !skillReady(e, "enemy", e.type) || e.stunT > 0 || e.dead) return false;
    // 首批 8 个敌人仍走各自原有的基础战斗状态机；正在出基础招时不插入签名招
    if (!e.morph && /windup|charge|slam_wind|lunge|bash|dash|dive|slam|roll|aim|attack|shoot|spit|volley|teleport_in|charge_wind/.test(e.mode || "")) return false;
    var pcx = p.x + p.w / 2;
    var dx = pcx - (e.x + e.w / 2);
    if (Math.abs(dx) > meta.range) return false;
    if (meta.min && Math.abs(dx) < meta.min) return false;
    e.sign = {
      sk: e.type, t: 0, wd: sk.windup != null ? sk.windup : meta.wd, dur: sk.active != null ? sk.active : meta.dur,
      hit: 0, s1: 0, s2: 0, s3: 0,
      x: e.x, y: e.y, face: dx >= 0 ? 1 : -1, px: pcx, py: p.y + p.h / 2,
      tx: pcx, ty: p.y + p.h / 2
    };
    e.facing = e.sign.face;
    e.vx = 0;
    if (e.fly) e.vy = 0;
    sfx("telegraph");
    // 技能衔接：顺带拉一名附近的同伴跟进，形成夹击/轮流出手的节奏
    var ally = null, ad = 240;
    for (var ai = 0; ai < room.enemies.length; ai++) {
      var o = room.enemies[ai];
      if (!o || o === e || o.dead || o.type === "boss" || !ENEMY_SIGN[o.type] || o.sign) continue;
      var od = Math.abs((o.x + o.w / 2) - (e.x + e.w / 2));
      if (o.signCd > 0.3 && od < ad) { ad = od; ally = o; }
    }
    if (ally) ally.signCd = Math.min(ally.signCd, 0.28);
    return true;
  }
  /* 普通敌人签名招的「余招」：按敌人类型/武器分为远程散射、近身突进、飞行俯冲、范围重击四种衔接 */
  var ENEMY_SIGN_LINK = {};
  function enemyLinkKind(e) {
    var base = ENEMY_BASE[e.type] || {};
    if (base.bullet || e.type === "spitter" || e.type === "wisp") return "fan";
    if (base.summon || e.ai === "juggernaut" || e.ai === "wall" || base.block || e.type === "totem" || e.type === "brute" || e.type === "guard") return "slam";
    if (base.fly || e.fly) return "dive";
    return "dash";
  }
  ENEMY_SIGN_LINK.fan = function (e, dt, p, room) {
    var a = e.sign, lk = a.lk, t = lk.t; lk.t += dt;
    if (t < 0.16) {
      if (e.fly) esFly(e, room, dt, -lk.face * 70, 0); else esGround(e, room, dt, -lk.face * 70);
      return false;
    }
    if (!lk.fired) {
      lk.fired = 1;
      var cx = e.x + e.w / 2, cy = e.y + e.h * 0.45;
      var base = Math.atan2((p.y + p.h / 2) - cy, (p.x + p.w / 2) - cx);
      var col = morphBulletColor(e);
      var shots = 3 + (room.stage >= 12 ? 1 : 0);
      for (var i = 0; i < shots; i++) {
        var an = base + (i - (shots - 1) / 2) * 0.24;
        G.run.projectiles.push({ friendly: false, kind: "orb", x: cx, y: cy, vx: Math.cos(an) * 150, vy: Math.sin(an) * 150, dmg: Math.max(4, Math.round(e.dmg * 0.62)), life: 3.2, color: col, r: 3.5 });
      }
      sfx("orb");
    }
    if (e.fly) esFly(e, room, dt, -lk.face * 35, 0); else esGround(e, room, dt, -lk.face * 55);
    return lk.t >= 0.62;
  };
  ENEMY_SIGN_LINK.dash = function (e, dt, p, room) {
    var a = e.sign, lk = a.lk, t = lk.t; lk.t += dt;
    if (t < 0.2) {
      if (e.fly) esFly(e, room, dt, 0, 0); else esGround(e, room, dt, 0);
      return false;
    }
    if (!lk.hit) {
      lk.hit = 1;
      lk.dir = (p.x + p.w / 2) >= (e.x + e.w / 2) ? 1 : -1;
      lk.vx = lk.dir * Math.min(300, 180 + (e.speed || 30) * 0.9);
      sfx("dash");
    }
    var sp = lk.vx * (1 - clamp((t - 0.2) / 0.32, 0, 1) * 0.55);
    if (e.fly) esFly(e, room, dt, sp, 0); else esGround(e, room, dt, sp);
    if (!lk.dmg && esBox(e, p, e.x - 3, e.y - 2, e.w + 6, e.h + 5, Math.max(5, Math.round(e.dmg * 0.7)), { knock: 120 }, e.x + e.w / 2)) lk.dmg = 1;
    return t >= 0.54;
  };
  ENEMY_SIGN_LINK.dive = function (e, dt, p, room) {
    var a = e.sign, lk = a.lk, t = lk.t; lk.t += dt;
    if (t < 0.18) { esFly(e, room, dt, 0, -90); return false; }
    if (!lk.hit) {
      lk.hit = 1;
      lk.px = p.x + p.w / 2; lk.py = p.y + p.h / 2;
      lk.sx = e.x + e.w / 2; lk.sy = e.y + e.h / 2;
      sfx("dash");
    }
    var q = clamp((t - 0.18) / 0.28, 0, 1);
    e.x = clamp(lk.sx - e.w / 2 + (lk.px - lk.sx) * q, 6, Math.max(6, room.worldW - e.w - 6));
    e.y = lk.sy - e.h / 2 + (lk.py - lk.sy) * q;
    if (!lk.dmg && esBox(e, p, e.x - 2, e.y - 2, e.w + 4, e.h + 4, Math.max(5, Math.round(e.dmg * 0.75)), { knock: 120 }, e.x + e.w / 2)) lk.dmg = 1;
    if (q >= 1) { e.vx = 0; e.vy = 0; }
    return t >= 0.58;
  };
  ENEMY_SIGN_LINK.slam = function (e, dt, p, room) {
    var a = e.sign, lk = a.lk, t = lk.t; lk.t += dt;
    if (!lk.mk) {
      lk.mk = 1;
      var tx = clamp(p.x + p.w / 2 + (p.vx || 0) * 0.18, 20, room.worldW - 20);
      room.marks = room.marks || [];
      room.marks.push({ x: tx, r: 44, dmg: Math.max(5, Math.round(e.dmg * 0.8)), color: morphBulletColor(e), t: 0.62, maxT: 0.62 });
      sfx("telegraph");
    }
    if (e.fly) esFly(e, room, dt, 0, 0); else esGround(e, room, dt, 0);
    return t >= 0.8;
  };
  function stepEnemySign(e, dt, p, room) {
    if (!e.sign) return false;
    e.sign.t += dt;
    if (!e.sign.lk) {
      var done = skillStep(e, "enemy", e.type, dt, p, room);
      if (done || e.sign.t >= e.sign.dur + 0.5) {
        e.sign.lk = { kind: enemyLinkKind(e), t: 0, face: (p.x + p.w / 2) >= (e.x + e.w / 2) ? 1 : -1 };
        sfx("telegraph");
      }
    } else {
      var linkTable = (skillDef("enemy", e.type) && skillDef("enemy", e.type).link) || ENEMY_SIGN_LINK;
      var lfn = linkTable[e.sign.lk.kind] || ENEMY_SIGN_LINK.dash;
      var ldone = lfn(e, dt, p, room);
      if (ldone || e.sign.lk.t >= 1.3) {
        e.sign = null;
        var skd = skillDef("enemy", e.type);
        e.signCd = ((skd && skd.cooldown) || (ENEMY_SIGN[e.type] || {}).cd || 3) * 0.82 + Math.random() * 0.4;
      }
    }
    return true;
  }
  function drawEnemySign(e, time) {
    var dr = ENEMY_SIGN_DRAW[e.type];
    if (e.sign && dr) dr(e, time);
  }

  function updateMorphEnemy(e, dt, p, room) {
    var pcx = p.x + p.w / 2;
    var pcy = p.y + p.h / 2;
    var ecx = e.x + e.w / 2;
    var ecy = e.y + e.h / 2;
    var dx = pcx - ecx;
    var adx = Math.abs(dx);
    var dirx = dx >= 0 ? 1 : -1;
    var slowFactor = e.slowT > 0 ? (e.slowMul || 0.6) : 1;
    var spd = e.speed * slowFactor;
    if (enemyStunned(e, dt)) {
      e.vx = approach(e.vx, 0, 500 * dt);
      if (e.fly) { e.vy = approach(e.vy, 0, 400 * dt); integrateBat(e, room, dt); }
      else { stepGroundEnemy(e, dt); applyEnemyX(e, room, dt); }
      return;
    }
    if (e.block) e.shieldUp = (e.shieldBreakT || 0) <= 0;
    e.facing = dirx;
    var range = e.range || (e.atk === "summon" ? 160 : 34);
    var targetVx = 0, targetVy = 0;
    var ai = e.ai || "chaser";
    if (e.fly) {
      if (ai === "orbit") {
        var orbA = e.aiT + dt * 1.5; e.aiT = orbA;
        targetVx = clamp((pcx + Math.cos(orbA) * 88 - ecx) * 2.4, -spd * 1.6, spd * 1.6);
        targetVy = clamp((p.y - 46 + Math.sin(orbA * 1.3) * 36 - ecy) * 2.4, -spd * 1.6, spd * 1.6);
      } else if (ai === "swooper") {
        targetVx = clamp(((pcx - dirx * 50) - ecx) * 2.5, -spd * 2, spd * 2);
        targetVy = clamp(((p.y - 65) - ecy) * 2.4, -spd * 1.8, spd * 1.8);
      } else if (ai === "drifter") {
        e.aiT += dt;
        targetVx = clamp((dx + Math.cos(e.aiT * 1.1) * 58) * 0.9, -spd, spd);
        targetVy = clamp((pcy - ecy - 24 + Math.sin(e.aiT * 1.5) * 24) * 1.4, -spd, spd);
      } else if (ai === "swarm") {
        e.aiT += dt; targetVx = dirx * spd;
        targetVy = clamp((p.y - 16 + Math.sin(e.aiT * 7) * 22 - ecy) * 2.1, -spd * 1.5, spd * 1.5);
      } else {
        targetVx = dirx * spd * (adx > range ? 1 : 0.25);
        targetVy = clamp((dyConst(p, ecy) - 8) * 1.8, -spd * 1.3, spd * 1.3);
      }
      e.vx = approach(e.vx, targetVx, 310 * dt);
      e.vy = approach(e.vy, targetVy, 310 * dt);
    } else {
      if (ai === "hopper") {
        e.aiT += dt; targetVx = dirx * spd;
        if (e.onGround && e.aiT >= 0.72) { e.aiT = 0; e.vy = -330; e.onGround = false; e.vx = dirx * (spd + 70); }
      } else if (ai === "swarm") {
        e.aiT += dt; targetVx = dirx * spd;
        if (e.onGround && e.aiT >= 0.85) { e.aiT = 0; e.vy = -255; e.onGround = false; }
      } else if (ai === "orbit" || ai === "flanker") {
        e.aiT += dt;
        var side = p.facing >= 0 ? 1 : -1;
        targetVx = clamp((pcx + side * (ai === "orbit" ? 66 : 52) + Math.sin(e.aiT * 2.2) * 12 - ecx) * 2.6, -spd * 1.25, spd * 1.25);
      } else if (ai === "sentry" || ai === "wall") {
        if (e.homeX != null) {
          var hx = clamp(e.homeX, 12, room.worldW - e.w - 12);
          if (ecx < hx - 14) targetVx = spd * 0.75; else if (ecx > hx + 14) targetVx = -spd * 0.75;
        }
      } else if (ai === "skirmisher" || ai === "weaver") {
        targetVx = adx > range ? dirx * spd : (adx < range * 0.55 ? -dirx * spd * 0.85 : Math.sin(e.aiT * 3) * spd * 0.7);
        e.aiT += dt;
      } else if (ai === "stalker" || ai === "ambusher") {
        targetVx = adx > range ? dirx * spd * (ai === "ambusher" ? 1.35 : 0.9) : 0;
      } else if (ai === "charger" || ai === "juggernaut") {
        targetVx = adx > range ? dirx * spd : 0;
      } else {
        targetVx = adx > range - 4 ? dirx * spd : 0;
      }
      e.vx = approach(e.vx, targetVx, (ai === "juggernaut" || ai === "wall" ? 130 : 260) * dt);
    }
    if (e.fly) { e.aiT += dt * 0.7; integrateBat(e, room, dt); }
    else { stepGroundEnemy(e, dt); applyEnemyX(e, room, dt); }
  }
  function dyConst(p, ecy) { return (p.y + p.h / 2) - ecy; }
  function esBox(e, p, x, y, w, h, dmg, opts, srcX) {
    if (!overlap(x, y, w, h, p.x, p.y, p.w, p.h)) return false;
    return esHurt(e, dmg, opts, srcX == null ? (x + w / 2) : srcX);
  }
  function esCircle(e, p, x, y, r, dmg, opts, srcX) {
    var dx = (p.x + p.w / 2) - x, dy = (p.y + p.h / 2) - y;
    if (Math.sqrt(dx * dx + dy * dy) > r + Math.max(p.w, p.h) * 0.35) return false;
    return esHurt(e, dmg, opts, srcX == null ? x : srcX);
  }
  ENEMY_SIGN_ATK.sporeling = function (e, dt, p, room) {
    var a = e.sign, t = a.t;
    if (t < a.wd) { esGround(e, room, dt, 0); return false; }
    if (!a.hit) { a.hit = 1; a.vx = a.face * 235; a.lastHit = -1; }
    esGround(e, room, dt, a.vx);
    if ((e.x <= 8 || e.x + e.w >= room.worldW - 8) && !a.s1) {
      a.s1 = 1; a.vx = -a.vx; e.facing = -e.facing; a.face = -a.face; G.shake = Math.max(G.shake, 1.2);
      spawnParticles(e.x + e.w / 2, e.y + e.h / 2, 8, { color: "#b86bff", speed: 120, life: 0.3, gravity: 100 });
    }
    if (t - a.lastHit > 0.32 && esBox(e, p, e.x - 2, e.y - 2, e.w + 3, e.h + 3, Math.round(e.dmg * 0.85), { knock: 130 }, e.x + e.w / 2)) a.lastHit = t;
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.sporeling = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#b86bff";
    if (a.t < a.wd) {
      ctx.save(); ctx.strokeStyle = rgba(col, 0.45 + 0.35 * k); ctx.lineWidth = 1.5;
      for (var j = 0; j < 5; j++) { ctx.beginPath(); ctx.arc(cx, cy, 5 + j * 2.2 + k * 3, j * 1.3 + time * 4, j * 1.3 + time * 4 + 2); ctx.stroke(); }
      ctx.restore(); drawLabel("滚孢!", cx, e.y - 8, col, 8);
    } else {
      ctx.save(); ctx.translate(cx, cy); ctx.rotate((a.t - a.wd) * 14 * a.face);
      for (var i = 0; i < 4; i++) { ctx.strokeStyle = rgba("#e4c4ff", 0.6); ctx.beginPath(); ctx.arc(0, 0, 8, i * 1.57, i * 1.57 + 1.1); ctx.stroke(); }
      ctx.fillStyle = rgba(col, 0.22); ctx.beginPath(); ctx.arc(0, 0, 12, 0, TAU); ctx.fill();
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.puffcap = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t >= a.wd && !a.hit) {
      a.hit = 1; a.bx = e.x + e.w / 2; a.by = e.y + 4; a.bt = 0.85;
    }
    if (a.hit && !a.s1) {
      a.bt -= dt;
      a.bx += ((p.x + p.w / 2) - a.bx) * dt * 2.2;
      a.by += ((p.y + p.h * 0.45) - a.by) * dt * 1.6;
      if (a.bt <= 0) {
        a.s1 = 1; a.ex = a.bx; a.ey = a.by;
        esCircle(e, p, a.ex, a.ey, 38, e.dmg + 1, { knock: 120 }, a.ex);
        spawnParticles(a.ex, a.ey, 16, { color: "#8ef0d2", speed: 140, life: 0.42, gravity: 60 });
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.puffcap = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#8ef0d2";
    if (a.t < a.wd) {
      drawLabel("毒泡浮雷", cx, e.y - 10, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.4 + 0.35 * k); ctx.lineWidth = 1.5;
      for (var j = 0; j < 3; j++) { ctx.beginPath(); ctx.arc(cx, e.y + 2, 4 + j * 2 + k * 4, 0, TAU); ctx.stroke(); }
      ctx.restore();
    }
    if (a.hit && !a.s1) {
      ctx.save(); glow(a.bx, a.by, 20, col, 0.25);
      ctx.strokeStyle = rgba("#e8fff8", 0.85 - (0.85 - a.bt) * 0.5); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(a.bx, a.by, 11 + Math.sin(time * 14) * 1.5, 0, TAU); ctx.stroke();
      ctx.fillStyle = rgba(col, 0.22); ctx.beginPath(); ctx.arc(a.bx, a.by, 8, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba(col, 0.7); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(a.bx, a.by, 15, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(1 - a.bt / 0.85, 0, 1)); ctx.stroke();
      ctx.restore();
    }
    if (a.s1 && a.ex != null) {
      var q = clamp((a.t - a.wd - 0.85) / 0.4, 0, 1);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.8 * (1 - q)); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(a.ex, a.ey, 12 + q * 48, 6 + q * 28, 0, 0, TAU); ctx.stroke(); ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.tendril = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t >= a.wd && !a.hit) { a.hit = 1; a.rx = a.tx; a.rt = 0.5; }
    if (a.hit) {
      a.rt -= dt;
      if (a.rt <= 0 && !a.s1) {
        a.s1 = 1;
        if (Math.abs((p.x + p.w / 2) - a.rx) < 30 && p.y + p.h > GY - 32) {
          esHurt(e, e.dmg + 1, { knock: 70 }, a.rx); p.castLock = Math.max(p.castLock || 0, 0.35); p.vx = 0;
        }
        spawnParticles(a.rx, GY - 4, 12, { color: "#b6ffd0", speed: 130, life: 0.42, gravity: 180 });
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.tendril = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, k = clamp(a.t / a.wd, 0, 1), col = "#b6ffd0";
    if (a.t < a.wd) {
      drawLabel("地脉缠根", cx, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.3 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx, GY - 2); ctx.quadraticCurveTo(cx + (a.tx - cx) * 0.5, GY - 8 - Math.sin(time * 12) * 3, cx + (a.tx - cx) * k, GY - 2); ctx.stroke();
      ctx.restore();
    }
    if (a.hit) {
      var q = clamp(1 - a.rt / 0.5, 0, 1), tx = a.rx;
      ctx.save(); ctx.strokeStyle = rgba("#dfffe8", 0.5 + 0.3 * q); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx, GY - 2); ctx.lineTo(cx + (tx - cx) * q, GY - 2); ctx.stroke();
      ctx.restore();
      for (var j = 0; j < 5; j++) {
        var h = 8 + q * 22 + j * 3;
        line(tx - 12 + j * 6, GY - 2, tx - 12 + j * 6 + Math.sin(time * 7 + j) * 4, GY - h, rgba(col, 0.65 * q), 2);
      }
    }
  };
  ENEMY_SIGN_ATK.mycoshell = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t >= a.wd && !a.hit) { a.hit = 1; a.m1 = e.x - 18; a.m2 = e.x + e.w + 18; a.mt = 0.48; }
    if (a.hit && !a.s1) {
      a.mt -= dt;
      if (a.mt <= 0) {
        a.s1 = 1;
        esCircle(e, p, a.m1 + 4, GY - 6, 21, Math.round(e.dmg * 0.8), { knock: 110 }, a.m1 + 4);
        esCircle(e, p, a.m2 - 4, GY - 6, 21, Math.round(e.dmg * 0.8), { knock: 110 }, a.m2 - 4);
        spawnParticles(a.m1 + 4, GY - 5, 10, { color: "#d7a8ff", speed: 130, life: 0.35, gravity: 160 });
        spawnParticles(a.m2 - 4, GY - 5, 10, { color: "#d7a8ff", speed: 130, life: 0.35, gravity: 160 });
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.mycoshell = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, col = "#d7a8ff";
    if (a.t < a.wd) {
      ctx.save(); ctx.strokeStyle = rgba(col, 0.55 + 0.25 * Math.sin(time * 16)); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, e.y + e.h / 2, 22, 10, 0, 0, TAU); ctx.stroke(); ctx.restore();
      drawLabel("菌丝地雷", cx, e.y - 12, col, 8);
    }
    if (a.hit) {
      [a.m1 + 4, a.m2 - 4].forEach(function (x, i) {
        if (x == null) return;
        ctx.save(); glow(x, GY - 3, 18, col, 0.25);
        ctx.strokeStyle = rgba(col, 0.7); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(x, GY - 2, 12 + Math.sin(time * 12 + i) * 2, 4, 0, 0, TAU); ctx.stroke();
        ctx.restore();
      });
      if (a.s1) {
        ctx.save(); ctx.strokeStyle = rgba("#f0e0ff", 0.7); ctx.lineWidth = 1.5;
        for (var j = 0; j < 7; j++) { var x = a.m1 + 4 + (a.m2 - a.m1 - 8) * j / 6; ctx.beginPath(); ctx.moveTo(x, GY - 2); ctx.lineTo(x + Math.sin(time * 9 + j) * 2, GY - 16 - (j % 2) * 8); ctx.stroke(); }
        ctx.restore();
      }
    }
  };
  ENEMY_SIGN_ATK.capmatron = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t >= a.wd && !a.hit) { a.hit = 1; e.shieldUp = true; e.invuln = Math.max(e.invuln || 0, 0.45); }
    if (t >= a.wd + 0.5 && !a.s1) {
      a.s1 = 1; e.shieldUp = false;
      esCircle(e, p, e.x + e.w / 2, e.y + e.h / 2, 48, e.dmg + 2, { knock: 150 }, e.x + e.w / 2);
      spawnParticles(e.x + e.w / 2, e.y + e.h / 2, 24, { color: "#b86bff", speed: 190, life: 0.5, gravity: 30 });
      G.shake = Math.max(G.shake, 1.8); sfx("heavy");
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.capmatron = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#b86bff";
    if (a.t < a.wd) {
      drawLabel("伞盖闭合", cx, e.y - 16, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.45 + 0.35 * k); ctx.lineWidth = 2;
      for (var j = 0; j < 3; j++) { ctx.beginPath(); ctx.arc(cx, e.y - 2, 16 + j * 6 + k * 5, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke(); }
      ctx.restore();
    } else if (!a.s1) {
      ctx.save(); ctx.strokeStyle = rgba("#e4c4ff", 0.7); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, e.y + e.h * 0.45, 24, 14 - k * 4, 0, 0, TAU); ctx.stroke();
      for (var q = 0; q < 8; q++) { var an = q * TAU / 8; ctx.fillStyle = rgba(col, 0.55); ctx.fillRect(cx + Math.cos(an) * 18 - 1, e.y + e.h * 0.45 + Math.sin(an) * 8 - 1, 2, 2); }
      ctx.restore();
    } else {
      var p = clamp((a.t - a.wd - 0.5) / 0.3, 0, 1);
      ctx.save(); ctx.strokeStyle = rgba("#d9b6ff", 0.75 * (1 - p)); ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(cx, cy, 16 + p * 62, 0, TAU); ctx.stroke(); ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.waxguard = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t >= a.wd + 0.28 && !a.s1) {
      a.s1 = 1;
      esCircle(e, p, e.x + e.w / 2, e.y + e.h / 2, 40, e.dmg + 2, { knock: 150 }, e.x + e.w / 2);
      for (var i = 0; i < 9; i++) { var an = i / 9 * TAU; spawnParticles(e.x + e.w / 2 + Math.cos(an) * 18, e.y + e.h * 0.5 + Math.sin(an) * 12, 3, { color: "#ffc05a", speed: 150, life: 0.38, gravity: 160 }); }
      G.shake = Math.max(G.shake, 1.6); sfx("heavy");
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.waxguard = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#ffc05a";
    if (a.t < a.wd) {
      drawLabel("熔蜡爆甲", cx, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.45 + 0.4 * k); ctx.lineWidth = 2;
      for (var j = 0; j < 4; j++) { var an = j * 1.57 + 0.4; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * (8 + k * 10), cy + Math.sin(an) * (8 + k * 10)); ctx.lineTo(cx + Math.cos(an) * (16 + k * 12), cy + Math.sin(an) * (16 + k * 12)); ctx.stroke(); }
      ctx.restore();
    } else if (!a.s1) {
      ctx.save(); ctx.fillStyle = rgba("#ffe9a8", 0.35); ctx.beginPath(); ctx.ellipse(cx, cy, 16 + k * 10, 14 + k * 8, 0, 0, TAU); ctx.fill(); ctx.restore();
    } else {
      var q = clamp((a.t - a.wd - 0.28) / 0.35, 0, 1);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.8 * (1 - q)); ctx.lineWidth = 2;
      for (var i = 0; i < 9; i++) { var an2 = i / 9 * TAU; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an2) * (20 + q * 40), cy + Math.sin(an2) * (20 + q * 32)); ctx.lineTo(cx + Math.cos(an2) * (28 + q * 48), cy + Math.sin(an2) * (28 + q * 40)); ctx.stroke(); }
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.dripper = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t >= a.wd && !a.hit) { a.hit = 1; a.sx = e.x + e.w / 2; a.sy = e.y + 4; a.t2 = 0; }
    if (a.hit && !a.s1) {
      a.t2 += dt;
      var q = clamp(a.t2 / 0.42, 0, 1);
      a.bx = a.sx + (a.tx - a.sx) * q; a.by = a.sy + (GY - 4 - a.sy) * q - Math.sin(q * Math.PI) * 24;
      if (q >= 1) {
        a.s1 = 1; a.lx = a.tx;
        if (Math.abs((p.x + p.w / 2) - a.lx) < 34 && p.y + p.h > GY - 30) {
          esHurt(e, e.dmg, { knock: 60 }, a.lx);
          p.stickyT = Math.max(p.stickyT || 0, 2.2);
          spawnFloater(p.x + p.w / 2, p.y - 8, "黏住", "#ffc05a", 8);
        }
        spawnParticles(a.lx, GY - 4, 14, { color: "#ffc05a", speed: 100, life: 0.5, gravity: 220 });
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.dripper = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#ffc05a";
    if (a.t < a.wd) {
      drawLabel("蜡泪粘连", cx, e.y - 10, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx, cy - 6); ctx.quadraticCurveTo(cx + 6, cy + 4 + k * 8, cx, cy + 10 + k * 10); ctx.stroke(); ctx.restore();
    } else if (!a.s1 && a.bx != null) {
      ctx.save(); ctx.strokeStyle = rgba(col, 0.45); ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(a.bx, a.by); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = rgba("#ffe7b0", 0.85); ctx.beginPath(); ctx.arc(a.bx, a.by, 6, 0, TAU); ctx.fill(); ctx.restore();
    }
    if (a.s1) {
      var q = clamp((a.t - a.wd - 0.42) / 0.5, 0, 1);
      ctx.save(); ctx.fillStyle = rgba(col, 0.24 * (1 - q * 0.5));
      ctx.beginPath(); ctx.ellipse(a.lx, GY - 2, 30, 8, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba("#ffe9a8", 0.7 * (1 - q)); ctx.lineWidth = 1.5;
      for (var j = 0; j < 5; j++) { var x = a.lx - 18 + j * 9; ctx.beginPath(); ctx.moveTo(x, GY - 2); ctx.lineTo(x + Math.sin(time * 6 + j) * 3, GY - 8 - q * 10); ctx.stroke(); }
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.stinger = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esFly(e, room, dt, 0, 0);
    if (t < a.wd) return false;
    var step = Math.floor((t - a.wd) / 0.22);
    if (step !== a.s1) {
      a.s1 = step;
      if (step < 3) {
        a.dx = clamp(((p.x + p.w / 2) - (e.x + e.w / 2)) * 0.35, -46, 46);
        a.dy = clamp(((p.y + p.h / 2) - (e.y + e.h / 2)) * 0.35, -30, 30);
        a.hit = 0;
      }
    }
    if (step < 3) {
      var q = ((t - a.wd) % 0.22) / 0.22;
      if (q < 0.55) {
        e.x = clamp(e.x + (a.dx || 0) * dt * 6, 10, room.worldW - e.w - 10);
        e.y = clamp(e.y + (a.dy || 0) * dt * 6, 12, GY - e.h - 4);
        if (!a.hit && esBox(e, p, e.x - 2, e.y - 3, e.w + 3, e.h + 5, Math.round(e.dmg * 0.8), { knock: 90 }, e.x + e.w / 2)) a.hit = 1;
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.stinger = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#ffe46b";
    if (a.t < a.wd) {
      drawLabel("三连俯冲", cx, e.y - 9, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.45 + 0.3 * k); ctx.lineWidth = 1.5;
      for (var j = 0; j < 3; j++) { ctx.beginPath(); ctx.ellipse(cx, cy, 8 + j * 4, 12 + j * 3, 0, 0, TAU); ctx.stroke(); }
      ctx.restore();
    } else {
      var st = Math.floor((a.t - a.wd) / 0.22);
      for (var i = 0; i < Math.min(st + 1, 3); i++) {
        ctx.save(); ctx.strokeStyle = rgba(col, 0.35); ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(cx - (a.face || 1) * (10 + i * 6), cy - 4); ctx.lineTo(cx - (a.face || 1) * (52 + i * 8), cy + 12); ctx.stroke(); ctx.restore();
      }
      glow(cx, cy, 12, col, 0.20);
    }
  };

  ENEMY_SIGN_ATK.honeykeeper = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    var idx = Math.floor((t - a.wd) / 0.26);
    if (idx !== a.s1 && idx < 3) {
      a.s1 = idx; a.pulse = idx; a.pulseT = 0;
      a.pr = 10;
    }
    if (a.pulse != null) {
      a.pulseT += dt; a.pr += 190 * dt;
      var d = Math.abs(Math.hypot((p.x + p.w / 2) - (e.x + e.w / 2), (p.y + p.h / 2) - (e.y + e.h / 2)) - a.pr);
      if (!a["hp" + a.pulse] && d < 10) { a["hp" + a.pulse] = 1; esHurt(e, Math.round(e.dmg * 0.8), { knock: 105 }, e.x + e.w / 2); }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.honeykeeper = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#ffc05a";
    if (a.t < a.wd) {
      drawLabel("蜂巢震荡", cx, e.y - 13, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.45 + 0.35 * k); ctx.lineWidth = 2;
      for (var j = 0; j < 4; j++) { var an = j * 1.57; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * 10, cy + Math.sin(an) * 8); ctx.lineTo(cx + Math.cos(an) * 16, cy + Math.sin(an) * 12); ctx.stroke(); }
      ctx.restore();
    }
    if (a.pulse != null) {
      ctx.save(); ctx.strokeStyle = rgba("#ffe8a8", 0.7); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, a.pr, 0, TAU); ctx.stroke();
      ctx.strokeStyle = rgba(col, 0.35); ctx.lineWidth = 1;
      for (var q = 0; q < 10; q++) { var an2 = q * TAU / 10 + time * 2; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an2) * (a.pr - 5), cy + Math.sin(an2) * (a.pr - 5)); ctx.lineTo(cx + Math.cos(an2) * (a.pr + 5), cy + Math.sin(an2) * (a.pr + 5)); ctx.stroke(); }
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.snowflea = function (e, dt, p, room) {
    var a = e.sign, t = a.t;
    if (t < a.wd) { esGround(e, room, dt, 0); return false; }
    if (!a.hit) { a.hit = 1; a.hops = 0; a.hopT = 0; a.lastX = e.x; }
    a.hopT -= dt;
    if (a.hops < 3 && a.hopT <= 0) {
      a.hops++; a.hopT = 0.28; a.dx = clamp(((p.x + p.w / 2) - (e.x + e.w / 2)) * 0.5, -54, 54);
      e.vy = -250; e.onGround = false; e.vx = a.face * 70;
    }
    esGround(e, room, dt, e.vx);
    if (e.onGround && a.hops > 0 && !a["land" + a.hops]) {
      a["land" + a.hops] = 1; a["lx" + a.hops] = e.x + e.w / 2; a["lt" + a.hops] = 0.35;
      if (esCircle(e, p, e.x + e.w / 2, GY - 4, 23, Math.round(e.dmg * 0.8), { knock: 90 }, e.x + e.w / 2)) a.s1 = 1;
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.snowflea = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#c9f5ff";
    if (a.t < a.wd) {
      drawLabel("冰晶连跳", cx, e.y - 9, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.3 * k); ctx.lineWidth = 1.5;
      for (var j = 0; j < 3; j++) { ctx.beginPath(); ctx.ellipse(cx, GY - 2, 10 + j * 6 + k * 4, 3.5, 0, 0, TAU); ctx.stroke(); }
      ctx.restore();
    }
    for (var i = 1; i <= 3; i++) {
      var lx = a["lx" + i];
      if (lx != null) {
        ctx.save(); ctx.strokeStyle = rgba("#eaffff", 0.6); ctx.lineWidth = 1.5;
        for (var q = 0; q < 6; q++) { var an = q * TAU / 6 + i; ctx.beginPath(); ctx.moveTo(lx, GY - 3); ctx.lineTo(lx + Math.cos(an) * 12, GY - 3 + Math.sin(an) * 4); ctx.stroke(); }
        ctx.restore();
      }
    }
    if (a.hops > 0) {
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5); ctx.lineWidth = 1; ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx - a.face * 40, GY - 6); ctx.stroke(); ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.icicle = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.ang = 0; a.rad = 38; a.lastHit = -1; }
    a.ang += dt * 4.2;
    if (t - a.lastHit > 0.28) {
      for (var i = 0; i < 4; i++) {
        var an = a.ang + i * TAU / 4, bx = e.x + e.w / 2 + Math.cos(an) * a.rad, by = e.y + e.h / 2 + Math.sin(an) * a.rad * 0.65;
        if (Math.abs((p.x + p.w / 2) - bx) < 12 && Math.abs((p.y + p.h / 2) - by) < 16) {
          a.lastHit = t; esHurt(e, e.dmg, { knock: 120 }, bx); break;
        }
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.icicle = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#bfeaff";
    if (a.t < a.wd) {
      drawLabel("冰棱风车", cx, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.55 + 0.3 * k); ctx.lineWidth = 2;
      for (var j = 0; j < 4; j++) { var an = j * 1.57 + time * 2; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * 10, cy + Math.sin(an) * 7); ctx.lineTo(cx + Math.cos(an) * (26 + k * 8), cy + Math.sin(an) * (18 + k * 5)); ctx.stroke(); }
      ctx.restore();
    } else {
      ctx.save();
      for (var i = 0; i < 4; i++) {
        var an2 = a.ang + i * TAU / 4, x = cx + Math.cos(an2) * a.rad, y = cy + Math.sin(an2) * a.rad * 0.65;
        ctx.save(); ctx.translate(x, y); ctx.rotate(an2);
        ctx.fillStyle = rgba("#eaffff", 0.8); ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-6, -4); ctx.lineTo(-3, 0); ctx.lineTo(-6, 4); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.bellwraith = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esFly(e, room, dt, 0, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.rings = 0; a.next = 0; }
    if (a.rings < 3 && t >= a.wd + a.rings * 0.2) {
      a.rings++; a["rt" + a.rings] = 0; a["rr" + a.rings] = 8; a["rh" + a.rings] = 0;
    }
    for (var i = 1; i <= a.rings; i++) {
      a["rt" + i] += dt; a["rr" + i] += 170 * dt;
      if (!a["rh" + i]) {
        var d = Math.abs(Math.hypot((p.x + p.w / 2) - (e.x + e.w / 2), (p.y + p.h / 2) - (e.y + e.h / 2)) - a["rr" + i]);
        if (d < 10) { a["rh" + i] = 1; esHurt(e, Math.round(e.dmg * 0.75), { knock: 80 }, e.x + e.w / 2); }
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.bellwraith = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#e8f5ff";
    if (a.t < a.wd) {
      drawLabel("丧钟三响", cx, e.y - 12, col, 8);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(Math.sin(time * 18) * (0.15 + 0.25 * k));
      ctx.fillStyle = rgba(col, 0.55); ctx.beginPath(); ctx.moveTo(-7, -10); ctx.lineTo(7, -10); ctx.lineTo(9, 6); ctx.lineTo(-9, 6); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = rgba("#ffffff", 0.7); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-4, 7); ctx.lineTo(4, 7); ctx.stroke(); ctx.restore();
    }
    for (var i = 1; i <= (a.rings || 0); i++) {
      var rr = a["rr" + i]; if (rr == null) continue;
      ctx.save(); ctx.strokeStyle = rgba(i % 2 ? "#ffffff" : col, 0.6); ctx.lineWidth = i === 1 ? 2 : 1.3;
      ctx.beginPath(); ctx.arc(cx, cy, rr, 0, TAU); ctx.stroke();
      for (var q = 0; q < 12; q++) { var an = q * TAU / 12; ctx.fillStyle = rgba(col, 0.35); ctx.fillRect(cx + Math.cos(an) * rr - 1, cy + Math.sin(an) * rr - 1, 2, 2); }
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.rimeshield = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t >= a.wd && !a.hit) { a.hit = 1; a.wx = e.x + a.face * (e.w + 10); a.wt = 0; }
    if (a.hit) {
      a.wt += dt;
      if (a.wt < 1.0) {
        a.wx += a.face * 42 * dt;
        if (!a.s1 && Math.abs((p.x + p.w / 2) - a.wx) < 24 && p.y + p.h > GY - 38) {
          a.s1 = 1; esHurt(e, e.dmg + 1, { knock: 170 }, a.wx);
        }
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.rimeshield = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#9de6f7";
    if (a.t < a.wd) {
      drawLabel("冰墙推进", cx, e.y - 13, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx + a.face * 10, cy - 8); ctx.lineTo(cx + a.face * (34 + k * 18), cy - 8); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + a.face * 10, cy + 8); ctx.lineTo(cx + a.face * (34 + k * 18), cy + 8); ctx.stroke(); ctx.restore();
    }
    if (a.hit) {
      for (var j = 0; j < 4; j++) {
        var x = a.wx + (j - 1.5) * 11, h = 18 + (j % 2) * 12 + Math.sin(time * 8 + j) * 3;
        ctx.save(); ctx.fillStyle = rgba("#eaffff", 0.55); ctx.beginPath(); ctx.moveTo(x - 5, GY); ctx.lineTo(x + 5, GY); ctx.lineTo(x + 2, GY - h); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = rgba(col, 0.8); ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
      }
    }
  };
  ENEMY_SIGN_ATK.galedancer = function (e, dt, p, room) {
    var a = e.sign, t = a.t;
    if (t < a.wd) { esGround(e, room, dt, 0); return false; }
    var idx = Math.floor((t - a.wd) / 0.22);
    if (idx !== a.s1 && idx < 4) {
      a.s1 = idx; a["sx" + idx] = e.x; a["sy" + idx] = e.y; a["sl" + idx] = 0;
      var pcx = p.x + p.w / 2, side = idx % 2 ? 1 : -1;
      var nx = clamp(pcx + side * (idx < 2 ? 46 : 60), 12, room.worldW - e.w - 12);
      var ny = clamp(GY - e.h - (idx < 2 ? 0 : 26), 12, GY - e.h);
      e.x = nx; e.y = ny; e.facing = pcx >= nx + e.w / 2 ? 1 : -1;
      e.shieldUp = false;
      a["lx" + idx] = nx; a["ly" + idx] = ny;
    }
    for (var i = 0; i < (a.s1 || 0) + 1; i++) {
      if (a["sl" + i] != null) {
        a["sl" + i] += dt;
        if (a["sl" + i] >= 0.18 && a["sl" + i] < 0.32) {
          if (Math.abs((p.x + p.w / 2) - (a["lx" + i] + e.w / 2)) < 28 && Math.abs((p.y + p.h / 2) - (a["ly" + i] + e.h / 2)) < 34) {
            if (!a["sh" + i]) { a["sh" + i] = 1; esHurt(e, Math.round(e.dmg * 0.7), { knock: 90 }, a["lx" + i]); }
          }
        }
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.galedancer = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#a9e7c2";
    if (a.t < a.wd) {
      drawLabel("风步四连", cx, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      for (var j = 0; j < 4; j++) { var an = j * 1.57 + time; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * 12, cy + Math.sin(an) * 8); ctx.lineTo(cx + Math.cos(an) * (24 + k * 8), cy + Math.sin(an) * (16 + k * 5)); ctx.stroke(); }
      ctx.restore();
    }
    for (var i = 0; i < (a.s1 || 0) + 1; i++) {
      var sx = a["sx" + i], sy = a["sy" + i], lx = a["lx" + i], ly = a["ly" + i];
      if (sx == null || lx == null) continue;
      ctx.save(); ctx.strokeStyle = rgba(col, 0.55); ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(sx + e.w / 2, sy + e.h / 2); ctx.lineTo(lx + e.w / 2, ly + e.h / 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = rgba("#e8fff4", 0.65); ctx.beginPath(); ctx.arc(lx + e.w / 2, ly + e.h / 2, 20, -0.8, 0.8); ctx.stroke(); ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.duster = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.cx = e.x + e.w / 2; a.ct = 1.6; a.last = -1; }
    if (a.hit) {
      a.ct -= dt;
      a.cx += clamp(((p.x + p.w / 2) - a.cx) * 1.6, -62, 62) * dt;
      e.x = clamp(a.cx - e.w / 2, 10, room.worldW - e.w - 10);
      if (t - a.last > 0.3 && Math.abs((p.x + p.w / 2) - a.cx) < 26) { a.last = t; esHurt(e, Math.round(e.dmg * 0.8), { knock: 85 }, a.cx); }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.duster = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#69b995";
    if (a.t < a.wd) {
      drawLabel("沙暴追踪", cx, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.3 * k); ctx.lineWidth = 2;
      for (var j = 0; j < 3; j++) { ctx.beginPath(); ctx.ellipse(cx, cy - j * 4, 8 + j * 3 + k * 4, 12, time * (1 + j * 0.4), 0, TAU); ctx.stroke(); }
      ctx.restore();
    } else {
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5); ctx.lineWidth = 1.5;
      for (var q = 0; q < 7; q++) { var yy = GY - 4 - q * 7; var xx = cx + Math.sin(time * 6 + q * 0.7) * (8 + q * 1.5); ctx.beginPath(); ctx.ellipse(xx, yy, 12 - q, 4, 0, 0, TAU); ctx.stroke(); }
      ctx.fillStyle = rgba(col, 0.18); ctx.beginPath(); ctx.ellipse(cx, GY - 2, 26, 8, 0, 0, TAU); ctx.fill(); ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.kitehawk = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esFly(e, room, dt, 0, -20);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.sx = e.x + e.w / 2; a.sy = e.y + e.h / 2; a.tx2 = p.x + p.w / 2; a.ty2 = p.y + p.h / 2; a.dived = 0; e.vy = 0; }
    var q = clamp((t - a.wd) / 0.42, 0, 1);
    e.x = clamp(a.sx - e.w / 2 + (a.tx2 - a.sx) * q, 8, room.worldW - e.w - 8);
    e.y = clamp(a.sy - e.h / 2 + (GY - e.h - (a.sy - e.h / 2)) * q, 8, GY - e.h);
    if (!a.s1 && q > 0.7 && esBox(e, p, e.x, e.y, e.w, e.h, e.dmg + 1, { knock: 140 }, e.x + e.w / 2)) { a.s1 = 1; a.dived = 1; }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.kitehawk = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#35735b";
    if (a.t < a.wd) {
      drawLabel("折翼俯冲", cx, e.y - 10, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.55 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx - 12, cy); ctx.lineTo(cx + 12, cy - 3); ctx.lineTo(cx, cy + 6); ctx.closePath(); ctx.stroke(); ctx.restore();
    } else if (a.sx != null) {
      ctx.save(); ctx.strokeStyle = rgba("#1e4f3b", 0.55); ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(a.tx2, GY - 4); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = rgba("#e8fff4", 0.6); ctx.beginPath(); ctx.ellipse(a.tx2, GY - 2, 24, 6, 0, 0, TAU); ctx.stroke(); ctx.restore();
    }
  };

  ENEMY_SIGN_ATK.stormmonk = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.whip = 0; a.whipT = 0; a.hitDone = 0; }
    a.whipT += dt;
    if (a.whipT < 0.55) {
      a.whip = a.whipT / 0.55;
      var wx = e.x + e.w / 2 + a.face * (18 + a.whip * 180);
      if (!a.hitDone && Math.abs((p.x + p.w / 2) - wx) < 20 && Math.abs((p.y + p.h / 2) - (e.y + e.h * 0.5)) < 46) {
        a.hitDone = 1; esHurt(e, e.dmg + 2, { knock: 160 }, wx);
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.stormmonk = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#ffe46b";
    if (a.t < a.wd) {
      drawLabel("雷鞭横扫", cx, e.y - 13, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx + a.face * 8, cy, 10 + k * 8, -1, 1); ctx.stroke();
      ctx.restore();
    } else if (a.whip != null) {
      var wx = cx + a.face * (18 + a.whip * 180);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.8); ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(cx, cy);
      for (var j = 1; j <= 6; j++) { var xx = cx + (wx - cx) * j / 6, yy = cy + Math.sin(time * 50 + j * 2.1) * 8; ctx.lineTo(xx, yy); }
      ctx.stroke(); ctx.strokeStyle = rgba("#fffbe0", 0.65); ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.slagbeast = function (e, dt, p, room) {
    var a = e.sign, t = a.t;
    if (t < a.wd) { esGround(e, room, dt, 0); return false; }
    if (!a.hit) { a.hit = 1; a.vx = a.face * 250; a.trail = []; a.last = -1; }
    if (t < a.wd + 0.65) {
      esGround(e, room, dt, a.vx);
      if (t - a.last > 0.15) { a.last = t; a.trail.push({ x: e.x + e.w / 2, y: GY - 2, t: 0.55 }); }
      if (esBox(e, p, e.x - 2, e.y - 2, e.w + 3, e.h + 3, e.dmg + 2, { knock: 170 }, e.x + e.w / 2)) a.s1 = 1;
    } else {
      esGround(e, room, dt, approach(e.vx, 0, 500 * dt));
      if (!a.s2) { a.s2 = 1; spawnParticles(e.x + e.w / 2, e.y + e.h / 2, 18, { color: "#ff9c74", speed: 160, life: 0.45, gravity: 120 }); G.shake = Math.max(G.shake, 1.8); }
    }
    for (var i = 0; i < (a.trail || []).length; i++) {
      var tr = a.trail[i]; tr.t -= dt;
      if (tr.t > 0 && !tr.hit && Math.abs((p.x + p.w / 2) - tr.x) < 14 && p.onGround) { tr.hit = 1; esHurt(e, Math.round(e.dmg * 0.6), { knock: 70 }, tr.x); }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.slagbeast = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#ffb454";
    if (a.t < a.wd) {
      drawLabel("熔壳滚冲", cx, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.4 * k); ctx.lineWidth = 2;
      for (var j = 0; j < 4; j++) { ctx.beginPath(); ctx.arc(cx, cy, 10 + j * 4 + k * 4, j * 1.4 + time * 3, j * 1.4 + time * 3 + 1.6); ctx.stroke(); }
      ctx.restore();
    } else {
      (a.trail || []).forEach(function (tr, i) {
        ctx.save(); ctx.fillStyle = rgba("#ff9c74", 0.32 * tr.t / 0.55);
        ctx.beginPath(); ctx.ellipse(tr.x, GY - 3, 13, 4, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba("#ffd0a0", 0.6); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(tr.x - 6, GY - 3); ctx.lineTo(tr.x + 6, GY - 3); ctx.stroke(); ctx.restore();
      });
      ctx.save(); ctx.translate(cx, cy); ctx.rotate((a.t - a.wd) * 12);
      ctx.strokeStyle = rgba("#ffd0a0", 0.8); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, 12, 0, 4.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, 7, 2, 6.2); ctx.stroke(); ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.furnace = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t >= a.wd && !a.hit) { a.hit = 1; a.p1 = a.tx; a.p2 = clamp(a.tx - a.face * 56, 24, room.worldW - 24); a.f1 = 0.55; a.f2 = 0.32; }
    if (a.hit) {
      a.f1 -= dt;
      if (a.f1 <= 0 && !a.s1) { a.s1 = 1; esCircle(e, p, a.p1, GY - 8, 25, Math.round(e.dmg * 0.9), { knock: 130 }, a.p1); }
      if (a.s1) { a.f2 -= dt; if (a.f2 <= 0 && !a.s2) { a.s2 = 1; esCircle(e, p, a.p2, GY - 8, 25, Math.round(e.dmg * 0.9), { knock: 130 }, a.p2); } }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.furnace = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#ff9c74";
    if (a.t < a.wd) {
      drawLabel("炉门喷流", cx, e.y - 13, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.45 + 0.4 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx - 10, cy - 6); ctx.lineTo(cx + 10, cy - 6); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx - 8, cy + 6); ctx.lineTo(cx + 8, cy + 6); ctx.stroke(); ctx.restore();
    }
    [a.p1, a.p2].forEach(function (x, i) {
      if (x == null) return;
      var active = i === 0 ? (a.s1 || 1) : a.s2;
      var q = active ? 1 : 0;
      ctx.save(); ctx.fillStyle = rgba("#ffb05c", 0.16 + 0.14 * q);
      ctx.fillRect(x - 12, GY - 4 - (34 + i * 14) * (q ? 1 : 0.3), 24, (34 + i * 14) * (q ? 1 : 0.3));
      ctx.strokeStyle = rgba("#ffe0a0", 0.7 * (q ? 1 : 0.4)); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(x, GY - 2, 18, 5, 0, 0, TAU); ctx.stroke(); ctx.restore();
    });
  };
  ENEMY_SIGN_ATK.sparkimp = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.nodes = []; a.nx = e.x + e.w / 2; a.ny = e.y + e.h * 0.5; a.goalX = p.x + p.w / 2; }
    if (a.hit && !a.s1) {
      var elapsed = t - a.wd, idx = Math.floor(elapsed / 0.14);
      while (a.nodes.length <= idx && a.nodes.length < 6) {
        var i = a.nodes.length, q = (i + 1) / 6;
        a.nodes.push({ x: a.nx + (a.goalX - a.nx) * q + (i % 2 ? 18 : -18), y: GY - 6, at: i * 0.14 });
      }
      for (var j = 0; j < a.nodes.length; j++) {
        var n = a.nodes[j];
        if (!n.hit && elapsed >= n.at + 0.14) {
          n.hit = 1;
          if (Math.abs((p.x + p.w / 2) - n.x) < 25 && p.onGround) esHurt(e, Math.round(e.dmg * 0.65), { knock: 70 }, n.x);
        }
      }
      if (elapsed > 0.95) a.s1 = 1;
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.sparkimp = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#ff7a3a";
    if (a.t < a.wd) {
      drawLabel("火花链爆", cx, e.y - 9, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cx, cy, 6 + k * 5, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (a.nodes) {
      ctx.save(); ctx.strokeStyle = rgba(col, 0.65); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx, cy);
      a.nodes.forEach(function (n) { ctx.lineTo(n.x, n.y + Math.sin(time * 25 + n.x) * 2); });
      ctx.stroke();
      a.nodes.forEach(function (n) {
        glow(n.x, n.y, 10, col, 0.22); ctx.fillStyle = rgba("#fff3b0", 0.8); ctx.beginPath(); ctx.arc(n.x, n.y, 3, 0, TAU); ctx.fill();
      });
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.magmacannon = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.gx1 = clamp(p.x + p.w / 2, 30, room.worldW - 30); a.gx2 = clamp(a.gx1 - a.face * 62, 30, room.worldW - 30); a.gt = 0; }
    if (a.hit) {
      a.gt += dt;
      if (!a.s1 && a.gt >= 0.38) { a.s1 = 1; esCircle(e, p, a.gx1, GY - 8, 27, e.dmg + 2, { knock: 150 }, a.gx1); }
      if (!a.s2 && a.gt >= 0.8) { a.s2 = 1; esCircle(e, p, a.gx2, GY - 8, 27, e.dmg + 2, { knock: 150 }, a.gx2); }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.magmacannon = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#ff9c74";
    if (a.t < a.wd) {
      drawLabel("熔岩喷泉", cx, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.45 + 0.4 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, 8 + 8 * k, 0, TAU); ctx.stroke();
      ctx.fillStyle = rgba("#ffe0a0", 0.6); ctx.beginPath(); ctx.arc(cx, cy, 3 + 2 * k, 0, TAU); ctx.fill(); ctx.restore();
    }
    [[a.gx1, a.s1], [a.gx2, a.s2]].forEach(function (pair, i) {
      var x = pair[0], hit = pair[1]; if (x == null) return;
      ctx.save(); ctx.strokeStyle = rgba(col, 0.6); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(x, GY - 2, 30, 8, 0, 0, TAU); ctx.stroke();
      if (hit) {
        var h = 44 + i * 8;
        ctx.fillStyle = rgba("#ffb05c", 0.34);
        ctx.beginPath(); ctx.moveTo(x - 12, GY - 2); ctx.lineTo(x, GY - h); ctx.lineTo(x + 12, GY - 2); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = rgba("#ffe8b0", 0.8); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, GY - 2); ctx.lineTo(x, GY - h); ctx.stroke();
      }
      ctx.restore();
    });
  };
  ENEMY_SIGN_ATK.lotusleaper = function (e, dt, p, room) {
    var a = e.sign, t = a.t;
    if (t < a.wd) { esGround(e, room, dt, 0); return false; }
    if (!a.hit) { a.hit = 1; a.padX = e.x + e.w / 2; e.vy = -300; e.onGround = false; e.vx = clamp(((p.x + p.w / 2) - (e.x + e.w / 2)) * 0.9, -90, 90); }
    esGround(e, room, dt, e.vx);
    if (e.onGround && !a.s1) {
      a.s1 = 1; a.lx = e.x + e.w / 2;
      esCircle(e, p, a.lx, GY - 6, 29, e.dmg + 1, { knock: 130 }, a.lx);
      spawnParticles(a.lx, GY - 3, 16, { color: "#ffd8f4", speed: 140, life: 0.45, gravity: 120 });
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.lotusleaper = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#ffd8f4";
    if (a.t < a.wd) {
      drawLabel("莲叶弹射", cx, e.y - 10, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, GY - 2, 16 + 8 * k, 5, 0, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (a.hit && !a.s1) {
      ctx.save(); ctx.strokeStyle = rgba(col, 0.55); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(a.padX, GY - 2, 22, 6, 0, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(a.padX, GY - 2, 13, 4, 0, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (a.s1) {
      var q = clamp((a.t - a.wd - 0.4) / 0.5, 0, 1);
      ctx.save(); ctx.strokeStyle = rgba("#e8fff4", 0.7 * (1 - q)); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(a.lx, GY - 2, 26 + q * 40, 7 + q * 5, 0, 0, TAU); ctx.stroke(); ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.mireeel = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.sx = e.x; a.invulnStart = true; e.invuln = Math.max(e.invuln || 0, a.dur); a.emergeT = 0.42; a.ex = clamp(p.x + p.w / 2, 14, room.worldW - 14); }
    if (a.hit) {
      a.emergeT -= dt;
      if (a.emergeT <= 0 && !a.s1) {
        a.s1 = 1; e.x = clamp(a.ex - e.w / 2, 8, room.worldW - e.w - 8); e.y = GY - e.h;
        esCircle(e, p, e.x + e.w / 2, e.y + e.h / 2, 32, e.dmg + 2, { knock: 160 }, e.x + e.w / 2);
        spawnParticles(e.x + e.w / 2, GY - 4, 18, { color: "#9de6d6", speed: 160, life: 0.42, gravity: 100 });
        G.shake = Math.max(G.shake, 1.4); sfx("heavy");
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.mireeel = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, k = clamp(a.t / a.wd, 0, 1), col = "#9de6d6";
    if (a.t < a.wd) {
      drawLabel("电鳗潜游", cx, e.y - 10, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.55 + 0.35 * k); ctx.lineWidth = 1.5;
      for (var j = 0; j < 3; j++) { ctx.beginPath(); ctx.ellipse(cx, GY - 2, 10 + j * 6 + k * 5, 3.5, 0, 0, TAU); ctx.stroke(); }
      ctx.restore();
    } else if (!a.s1 && a.ex != null) {
      ctx.save(); ctx.strokeStyle = rgba(col, 0.6); ctx.lineWidth = 2; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(a.sx + e.w / 2, GY - 2); ctx.quadraticCurveTo((a.sx + a.ex) / 2, GY - 18, a.ex, GY - 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = rgba("#eaffff", 0.6); ctx.beginPath(); ctx.ellipse(a.ex, GY - 2, 18, 5, 0, 0, TAU); ctx.fill(); ctx.restore();
    } else if (a.s1 && a.ex != null) {
      ctx.save(); ctx.strokeStyle = rgba("#eaffff", 0.75); ctx.lineWidth = 2;
      for (var q = 0; q < 6; q++) { var an = q * TAU / 6 + time * 5; ctx.beginPath(); ctx.moveTo(a.ex + Math.cos(an) * 16, GY - 8 + Math.sin(an) * 8); ctx.lineTo(a.ex + Math.cos(an) * 30, GY - 12 + Math.sin(an) * 16); ctx.stroke(); }
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.petalbomber = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esFly(e, room, dt, 0, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.rad = 54; a.ang = 0; }
    a.ang += dt * 4.6; a.rad = Math.max(10, a.rad - 42 * dt);
    if (a.rad <= 12 && !a.s1) {
      a.s1 = 1;
      esCircle(e, p, e.x + e.w / 2, e.y + e.h / 2, 38, e.dmg + 1, { knock: 140 }, e.x + e.w / 2);
      G.shake = Math.max(G.shake, 1.5);
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.petalbomber = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#ff9dd8";
    if (a.t < a.wd) {
      drawLabel("花瓣卫星", cx, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.55 + 0.3 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, 18 + 8 * k, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (a.hit) {
      ctx.save();
      for (var i = 0; i < 6; i++) {
        var an = a.ang + i * TAU / 6, x = cx + Math.cos(an) * a.rad, y = cy + Math.sin(an) * a.rad * 0.7;
        ctx.fillStyle = rgba(col, 0.65); ctx.beginPath(); ctx.ellipse(x, y, 7, 3.5, an + time, 0, TAU); ctx.fill();
      }
      if (a.s1) { var q = clamp((a.t - a.wd - 1.0) / 0.35, 0, 1); ctx.strokeStyle = rgba("#ffe8ff", 0.7 * (1 - q)); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, 14 + q * 44, 0, TAU); ctx.stroke(); }
      ctx.restore();
    }
  };

  ENEMY_SIGN_ATK.pondshield = function (e, dt, p, room) {
    var a = e.sign, t = a.t;
    if (t < a.wd) { esGround(e, room, dt, 0); return false; }
    if (!a.hit) { a.hit = 1; a.vx = a.face * 210; a.bounces = 0; }
    esGround(e, room, dt, a.vx);
    if ((e.x <= 8 || e.x + e.w >= room.worldW - 8) && a.bounces < 2) { a.bounces++; a.vx = -a.vx; e.facing = -e.facing; e.shieldUp = false; }
    if (esBox(e, p, e.x - 1, e.y - 1, e.w + 2, e.h + 2, e.dmg + 1, { knock: 150 }, e.x + e.w / 2)) a.s1 = 1;
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.pondshield = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#9de6d6";
    if (a.t < a.wd) {
      drawLabel("龟甲弹射", cx, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, 16, 10, 0, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(cx, cy, 10, 6, 0, 0, TAU); ctx.stroke(); ctx.restore();
    } else {
      ctx.save(); ctx.translate(cx, cy); ctx.rotate((a.t - a.wd) * 16 * a.face);
      ctx.fillStyle = rgba("#d7f8e8", 0.55); ctx.beginPath(); ctx.ellipse(0, 0, 14, 10, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba("#2f6f68", 0.8); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.moveTo(0, -7); ctx.lineTo(0, 7); ctx.stroke();
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.boneknight = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.n = 0; a.dir = a.face; a.startX = e.x + e.w / 2; a.dist = Math.abs(a.tx - a.startX); }
    var idx = Math.floor((t - a.wd) / 0.12);
    if (idx >= a.n && a.n < 6) {
      a.n++; a.sx = a.startX + a.dir * (a.n * Math.min(24, Math.max(14, a.dist / 6)));
    }
    if (a.sx != null && !a["h" + a.n]) {
      a["h" + a.n] = 1;
      if (Math.abs((p.x + p.w / 2) - a.sx) < 18 && p.onGround) esHurt(e, Math.round(e.dmg * (a.n === 6 ? 1.15 : 0.8)), { knock: 130 }, a.sx);
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.boneknight = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#d9d0b4";
    if (a.t < a.wd) {
      drawLabel("骨墙突刺", cx, e.y - 13, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + a.face * (24 + k * 12), cy); ctx.stroke(); ctx.restore();
    }
    if (a.sx != null) {
      for (var i = 1; i <= (a.n || 0); i++) {
        var x = a.startX + a.dir * (i * Math.min(24, Math.max(14, a.dist / 6)));
        var h = 14 + i * 4 + Math.sin(time * 8 + i) * 2;
        ctx.save(); ctx.fillStyle = rgba("#f6efd9", 0.75); ctx.beginPath(); ctx.moveTo(x - 5, GY); ctx.lineTo(x + 5, GY); ctx.lineTo(x + 2, GY - h); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = rgba("#8f856b", 0.8); ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
      }
    }
  };
  ENEMY_SIGN_ATK.ribarcher = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.phase = 0; a.px = e.x + e.w / 2; a.py = e.y + e.h * 0.45; a.tx2 = p.x + p.w / 2; a.ty2 = p.y + p.h * 0.45; a.u = 0; }
    if (a.phase < 2) {
      a.u += dt * (a.phase ? 2.4 : 1.6);
      if (a.u >= 1) { a.u = 0; a.phase++; if (a.phase < 2) { a.px2 = a.px; a.py2 = a.py; a.px = a.tx2; a.py = a.ty2; } }
      var q = clamp(a.u, 0, 1);
      var bx = a.phase === 0 ? a.px + (a.tx2 - a.px) * q : a.tx2 + (a.px2 - a.tx2) * q;
      var by = a.phase === 0 ? a.py + (a.ty2 - a.py) * q - Math.sin(q * Math.PI) * 18 : a.ty2 + (a.py2 - a.ty2) * q - Math.sin(q * Math.PI) * 10;
      a.bx = bx; a.by = by;
      if (Math.abs((p.x + p.w / 2) - bx) < 16 && Math.abs((p.y + p.h / 2) - by) < 16) {
        if (!a["h" + a.phase]) { a["h" + a.phase] = 1; esHurt(e, Math.round(e.dmg * 0.85), { knock: 110 }, bx); }
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.ribarcher = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#f6efd9";
    if (a.t < a.wd) {
      drawLabel("骨弓回旋", cx, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.55 + 0.3 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx + a.face * 10, cy, 12 + k * 6, -1.2, 1.2); ctx.stroke(); ctx.restore();
    } else if (a.bx != null) {
      ctx.save(); ctx.translate(a.bx, a.by); ctx.rotate(a.u * 12 * a.face);
      ctx.strokeStyle = rgba("#e9e2c8", 0.85); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-10, 0); ctx.quadraticCurveTo(0, -7, 10, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(7, 0); ctx.stroke();
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.marrowhound = function (e, dt, p, room) {
    var a = e.sign, t = a.t;
    if (t < a.wd) { esGround(e, room, dt, 0); return false; }
    if (!a.hit) { a.hit = 1; e.vy = -270; e.onGround = false; e.vx = clamp(((p.x + p.w / 2) - (e.x + e.w / 2)) * 1.2, -150, 150); }
    esGround(e, room, dt, e.vx);
    if (!e.onGround) return false;
    if (!a.s1) {
      a.s1 = 1;
      if (esBox(e, p, e.x - 1, e.y - 1, e.w + 2, e.h + 2, e.dmg + 2, { knock: 140 }, e.x + e.w / 2)) {
        a.heal = 1; e.hp = Math.min(e.maxHp, e.hp + Math.round(e.dmg * 0.8)); spawnFloater(e.x + e.w / 2, e.y - 12, "+" + Math.round(e.dmg * 0.8), "#c9ff8a", 8);
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.marrowhound = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, by = e.y + e.h, k = clamp(a.t / a.wd, 0, 1), col = "#c9ff8a";
    if (a.t < a.wd) {
      drawLabel("噬髓扑咬", cx, e.y - 10, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.45 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, by - 6, 10 + k * 8, 0.2, 2.9); ctx.stroke(); ctx.restore();
    } else if (a.s1) {
      ctx.save(); ctx.strokeStyle = rgba("#b6ff7a", 0.7); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, by - 10, 18, 0, TAU); ctx.stroke();
      ctx.fillStyle = rgba("#eaffb0", 0.5); for (var j = 0; j < 4; j++) ctx.fillRect(cx + Math.sin(time * 8 + j) * 12 - 1, by - 22 + Math.cos(time * 6 + j) * 8, 2, 2);
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.skullmancer = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t >= a.wd && !a.hit) { a.hit = 1; a.cx = a.tx; a.ct = 0.5; }
    if (a.hit) {
      a.ct -= dt;
      if (a.ct <= 0 && !a.s1) {
        a.s1 = 1;
        if (Math.abs((p.x + p.w / 2) - a.cx) < 36 && p.onGround) {
          esHurt(e, e.dmg + 1, { knock: 40 }, a.cx); p.castLock = Math.max(p.castLock || 0, 0.8); p.vx = 0;
          spawnFloater(p.x + p.w / 2, p.y - 10, "骨牢", "#ffdca0", 8);
        }
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.skullmancer = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, col = "#ffdca0", k = clamp(a.t / a.wd, 0, 1);
    if (a.t < a.wd) {
      drawLabel("骨牢", cx, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(a.tx, GY - 2, 22 + 12 * k, 6, 0, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (a.cx != null) {
      var q = a.s1 ? 1 : clamp(1 - a.ct / 0.5, 0, 1);
      for (var j = 0; j < 7; j++) {
        var x = a.cx - 30 + j * 10, h = 12 + q * (j % 2 ? 26 : 18);
        line(x, GY, x + (j % 2 ? 2 : -2), GY - h, rgba("#e9e2c8", 0.7), 2.2);
        if (j % 2 === 0) rect(x - 3, GY - h - 4, 6, 4, rgba("#fff3c4", 0.55));
      }
      if (a.s1) drawLabel("骨牢!", a.cx, GY - 34, col, 7);
    }
  };
  ENEMY_SIGN_ATK.voidlurker = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t >= a.wd && !a.hit) {
      a.hit = 1; a.cloneX = e.x; a.cloneY = e.y; e.invuln = Math.max(e.invuln || 0, a.dur); a.away = true;
    }
    if (a.hit && t >= a.wd + 0.18 && !a.s1) {
      a.s1 = 1;
      var side = p.facing >= 0 ? -1 : 1;
      e.x = clamp((p.x + p.w / 2) + side * 42 - e.w / 2, 8, room.worldW - e.w - 8);
      e.y = p.y + p.h - e.h; e.facing = side > 0 ? -1 : 1;
    }
    if (a.hit && t >= a.wd + 0.42 && !a.s2) {
      a.s2 = 1;
      esBox(e, p, a.cloneX - 12, a.cloneY - 4, e.w + 24, e.h + 8, e.dmg + 1, { knock: 150 }, a.cloneX + e.w / 2);
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.voidlurker = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#9e8cff";
    if (a.t < a.wd) {
      drawLabel("暗影替身", cx, e.y - 11, col, 8);
      ctx.save(); ctx.fillStyle = rgba(col, 0.25 + 0.2 * k); ctx.beginPath(); ctx.ellipse(cx, cy, 12 + k * 6, 16 + k * 5, 0, 0, TAU); ctx.fill(); ctx.restore();
    }
    if (a.hit) {
      var q = clamp((a.t - a.wd) / 0.4, 0, 1);
      ctx.save(); ctx.fillStyle = rgba("#2a2358", 0.55); ctx.beginPath(); ctx.ellipse(a.cloneX + e.w / 2, a.cloneY + e.h / 2, 14, 18, 0, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba("#d8c8ff", 0.7); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(a.cloneX + e.w / 2, a.cloneY + e.h / 2, 16 + q * 24, Math.PI * 0.6, Math.PI * 1.4); ctx.stroke(); ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.gazerspawn = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esFly(e, room, dt, 0, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.ang = Math.atan2((p.y + p.h / 2) - (e.y + e.h / 2), (p.x + p.w / 2) - (e.x + e.w / 2)); a.cone = 0; }
    a.cone = Math.min(0.55, a.cone + dt * 0.8);
    if (!a.s1) {
      var dx = (p.x + p.w / 2) - (e.x + e.w / 2), dy = (p.y + p.h / 2) - (e.y + e.h / 2);
      var an = Math.atan2(dy, dx), da = Math.abs(Math.atan2(Math.sin(an - a.ang), Math.cos(an - a.ang)));
      if (Math.hypot(dx, dy) < 190 && da < a.cone) { a.s1 = 1; esHurt(e, e.dmg + 1, { knock: 80 }, e.x + e.w / 2); p.castLock = Math.max(p.castLock || 0, 0.45); }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.gazerspawn = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#d8c8ff";
    if (a.t < a.wd) {
      drawLabel("石化凝视", cx, e.y - 11, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, 10 + k * 5, 6 + k * 3, 0, 0, TAU); ctx.stroke(); ctx.restore();
    } else {
      var ang = a.ang || 0, r = 190;
      ctx.save(); ctx.fillStyle = rgba(col, 0.14); ctx.beginPath(); ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, ang - a.cone, ang + a.cone); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = rgba("#ffffff", 0.45); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r); ctx.stroke(); ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.riftstalker = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t >= a.wd && !a.hit) { a.hit = 1; a.lx = clamp((p.x + p.w / 2) - 62, 16, room.worldW - 16); a.rx = clamp((p.x + p.w / 2) + 62, 16, room.worldW - 16); a.rt = 0.42; }
    if (a.hit) {
      a.rt -= dt;
      if (a.rt <= 0 && !a.s1) {
        a.s1 = 1;
        esBox(e, p, a.lx - 9, p.y - 3, 18, p.h + 8, Math.round(e.dmg * 0.85), { knock: 120 }, a.lx);
        esBox(e, p, a.rx - 9, p.y - 3, 18, p.h + 8, Math.round(e.dmg * 0.85), { knock: 120 }, a.rx);
        G.shake = Math.max(G.shake, 1.5);
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.riftstalker = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#b69cff";
    if (a.t < a.wd) {
      drawLabel("裂隙夹击", cx, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, 10 + k * 7, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (a.lx != null) {
      [a.lx, a.rx].forEach(function (x, i) {
        ctx.save(); ctx.strokeStyle = rgba(col, 0.65); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(x, cy, 8, 26, 0, 0, TAU); ctx.stroke();
        if (a.s1) { ctx.strokeStyle = rgba("#f0e8ff", 0.75); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x - 12, cy + 20 * (i ? -1 : 1)); ctx.lineTo(x + 12, cy - 20 * (i ? -1 : 1)); ctx.stroke(); }
        ctx.restore();
      });
    }
  };
  ENEMY_SIGN_ATK.singularity = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esFly(e, room, dt, 0, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.rad = 6; a.s1 = 0; }
    if (!a.s1) {
      a.rad += 78 * dt;
      if (a.rad >= 46) { a.s1 = 1; a.rad = 46; a.out = 0; }
      if (esCircle(e, p, e.x + e.w / 2, e.y + e.h / 2, a.rad, Math.round(e.dmg * 0.7), { knock: 90 }, e.x + e.w / 2)) a.burstHit = 1;
    } else {
      a.out += 260 * dt;
      var dx = (p.x + p.w / 2) - (e.x + e.w / 2);
      p.vx += clamp(dx, -180, 180) * dt * 3;
      if (esCircle(e, p, e.x + e.w / 2, e.y + e.h / 2, a.out, e.dmg + 2, { knock: 190 }, e.x + e.w / 2)) a.s2 = 1;
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.singularity = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#e0ccff";
    if (a.t < a.wd) {
      drawLabel("重力脉冲", cx, e.y - 13, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.4 * k); ctx.lineWidth = 2;
      for (var j = 0; j < 4; j++) { var an = j * 1.57 + time * 3; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * 20, cy + Math.sin(an) * 14); ctx.lineTo(cx + Math.cos(an) * (8 + k * 4), cy + Math.sin(an) * (5 + k * 3)); ctx.stroke(); }
      ctx.restore();
    } else if (!a.s1 && a.rad != null) {
      ctx.save(); ctx.strokeStyle = rgba("#ffffff", 0.65); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, a.rad, 0, TAU); ctx.stroke();
      ctx.strokeStyle = rgba(col, 0.45); ctx.beginPath(); ctx.arc(cx, cy, a.rad * 0.6, 0, TAU); ctx.stroke(); ctx.restore();
    } else if (a.out != null) {
      ctx.save(); ctx.strokeStyle = rgba("#f4e8ff", 0.75); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, a.out, 0, TAU); ctx.stroke();
      for (var q = 0; q < 10; q++) { var an2 = q * TAU / 10 + time; ctx.fillStyle = rgba(col, 0.5); ctx.fillRect(cx + Math.cos(an2) * a.out - 1, cy + Math.sin(an2) * a.out - 1, 2, 2); }
      ctx.restore();
    }
  };

  ENEMY_SIGN_ATK.blighttick = function (e, dt, p, room) {
    var a = e.sign, t = a.t;
    if (t < a.wd) { esGround(e, room, dt, 0); return false; }
    if (!a.hit) { a.hit = 1; e.vy = -230; e.onGround = false; e.vx = clamp(((p.x + p.w / 2) - (e.x + e.w / 2)) * 1.2, -145, 145); }
    esGround(e, room, dt, e.vx);
    if (e.onGround && !a.s1) {
      a.s1 = 1;
      if (esBox(e, p, e.x - 1, e.y - 1, e.w + 2, e.h + 2, e.dmg + 1, { knock: 60 }, e.x + e.w / 2)) {
        p.parasiteT = Math.max(p.parasiteT || 0, 3.2);
        p.parasiteDps = Math.max(e.dmg * 0.35, 2);
        a.attached = 1; spawnFloater(p.x + p.w / 2, p.y - 10, "寄生!", "#d7f564", 8);
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.blighttick = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#d7f564";
    if (a.t < a.wd) {
      drawLabel("寄生叮咬", cx, e.y - 8, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(cx, cy, 7 + k * 4, 5 + k * 3, time * 4, 0, TAU); ctx.stroke(); ctx.restore();
    } else if (a.attached) {
      ctx.save(); ctx.strokeStyle = rgba("#eaffb0", 0.7); ctx.lineWidth = 1.5;
      for (var j = 0; j < 4; j++) { ctx.beginPath(); ctx.arc(player.x + player.w / 2, player.y + player.h / 2, 10 + j * 4 + Math.sin(time * 10 + j) * 2, 0, Math.PI * 1.2); ctx.stroke(); }
      ctx.restore();
    } else if (!a.s1) {
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5); ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(player.x + player.w / 2, player.y + player.h / 2); ctx.stroke(); ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.biletoad = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; }
    if (!a.s1 && t >= a.wd + 0.28) {
      a.s1 = 1;
      var sx = e.x + e.w / 2, sy = e.y + e.h * 0.45;
      var hit = esBox(e, p, a.face > 0 ? sx : sx - 100, sy - 24, 100, 46, e.dmg + 1, { knock: 120 }, sx);
      if (hit) { p.stickyT = Math.max(p.stickyT || 0, 2.4); spawnFloater(p.x + p.w / 2, p.y - 8, "腐蚀黏着", "#b8d957", 8); }
      spawnParticles(sx + a.face * 34, sy, 18, { color: "#b8d957", speed: 150, life: 0.48, gravity: 180 });
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.biletoad = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#b8d957";
    if (a.t < a.wd) {
      drawLabel("胆汁喷射", cx, e.y - 11, col, 8);
      ctx.save(); ctx.fillStyle = rgba(col, 0.22 + 0.2 * k); ctx.beginPath(); ctx.ellipse(cx, cy, 12 + k * 5, 10 + k * 4, 0, 0, TAU); ctx.fill();
      for (var j = 0; j < 4; j++) { ctx.strokeStyle = rgba("#eaffb0", 0.6); ctx.beginPath(); ctx.arc(cx - 10 + j * 7, cy - 4 - (j % 2) * 5, 3 + k * 2, 0, TAU); ctx.stroke(); }
      ctx.restore();
    } else {
      var q = clamp((a.t - a.wd) / 0.28, 0, 1), sx = cx, sy = e.y + e.h * 0.45;
      ctx.save(); ctx.fillStyle = rgba(col, q < 1 ? 0.3 * q : 0.22);
      ctx.beginPath(); ctx.moveTo(sx, sy);
      var x1 = sx + (a.face > 0 ? 125 : -125);
      ctx.lineTo(x1, sy - 34); ctx.lineTo(x1, sy + 34); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = rgba("#eaffb0", 0.55); ctx.lineWidth = 1.5;
      for (var i = 0; i < 7; i++) { var px = sx + (a.face > 0 ? 1 : -1) * (20 + i * 16), py = sy - 18 + (i % 3) * 14 + Math.sin(time * 6 + i) * 3; ctx.beginPath(); ctx.arc(px, py, 4 + (i % 2) * 2, 0, TAU); ctx.stroke(); }
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.rotwarden = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.ang = 0; a.rad = 42; a.last = -1; }
    a.ang += dt * 5.4;
    if (t - a.last > 0.25) {
      var ax = e.x + e.w / 2 + Math.cos(a.ang) * a.rad, ay = e.y + e.h / 2 + Math.sin(a.ang) * a.rad * 0.55;
      if (Math.abs((p.x + p.w / 2) - ax) < 16 && Math.abs((p.y + p.h / 2) - ay) < 20) {
        a.last = t; esHurt(e, Math.round(e.dmg * 0.9), { knock: 120 }, ax);
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.rotwarden = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#8fe06a";
    if (a.t < a.wd) {
      drawLabel("回旋腐斧", cx, e.y - 13, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, 26 + 14 * k, 16 + 9 * k, 0, 0, TAU); ctx.stroke(); ctx.restore();
    } else if (a.ang != null) {
      var ax = cx + Math.cos(a.ang) * a.rad, ay = cy + Math.sin(a.ang) * a.rad * 0.55;
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(a.ang + Math.PI / 2);
      ctx.strokeStyle = rgba("#b8d957", 0.8); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(0, 12); ctx.stroke();
      ctx.fillStyle = rgba("#d7f564", 0.65); ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(-9, -20); ctx.lineTo(4, -25); ctx.closePath(); ctx.fill();
      ctx.restore();
      ctx.save(); ctx.strokeStyle = rgba(col, 0.25); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(cx, cy, a.rad, a.rad * 0.55, 0, 0, 6.1); ctx.stroke(); ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.mireweaver = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t >= a.wd && !a.hit) { a.hit = 1; a.wx = a.tx; a.wt = 0.55; }
    if (a.hit) {
      a.wt -= dt;
      if (a.wt <= 0 && !a.s1) {
        a.s1 = 1;
        if (Math.abs((p.x + p.w / 2) - a.wx) < 36 && p.onGround) {
          esHurt(e, e.dmg + 1, { knock: 50 }, a.wx); p.castLock = Math.max(p.castLock || 0, 0.65); p.vx = 0;
          spawnFloater(p.x + p.w / 2, p.y - 10, "缠网", "#dff08a", 8);
        }
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.mireweaver = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, col = "#dff08a", k = clamp(a.t / a.wd, 0, 1);
    if (a.t < a.wd) {
      drawLabel("天罗地网", cx, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(a.tx, 0); ctx.lineTo(a.tx - 20, 28 + k * 12); ctx.lineTo(a.tx + 20, 28 + k * 12); ctx.stroke(); ctx.restore();
    }
    if (a.wx != null) {
      var q = a.s1 ? 1 : clamp(1 - a.wt / 0.55, 0, 1), top = 8 + (1 - q) * 60;
      ctx.save(); ctx.strokeStyle = rgba("#eaffb0", 0.65); ctx.lineWidth = 1.5;
      for (var j = -2; j <= 2; j++) { ctx.beginPath(); ctx.moveTo(a.wx + j * 14, top); ctx.lineTo(a.wx, GY - 2); ctx.stroke(); }
      for (var yy = top + 8; yy < GY - 4; yy += 12) { ctx.beginPath(); ctx.ellipse(a.wx, yy, 24 * (1 - (yy - top) / GY), 4, 0, 0, Math.PI); ctx.stroke(); }
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.plaguebearer = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.cx = e.x + e.w / 2; a.cy = e.y + 8; a.last = -1; a.ct = 1.5; }
    if (a.hit) {
      a.ct -= dt;
      a.cx += clamp(((p.x + p.w / 2) - a.cx) * 1.1, -34, 34) * dt;
      a.cy += clamp(((p.y + p.h / 2) - a.cy) * 1.0, -12, 12) * dt;
      if (t - a.last > 0.35 && Math.hypot((p.x + p.w / 2) - a.cx, (p.y + p.h / 2) - a.cy) < 30) {
        a.last = t; esHurt(e, Math.round(e.dmg * 0.65), { knock: 65 }, a.cx);
        p.stickyT = Math.max(p.stickyT || 0, 0.9);
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.plaguebearer = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#c9ff4a";
    if (a.t < a.wd) {
      drawLabel("疫云追踪", cx, e.y - 13, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      for (var j = 0; j < 3; j++) { ctx.beginPath(); ctx.arc(cx, cy - 4, 12 + j * 5 + k * 4, j * 0.7, j * 0.7 + 4.2); ctx.stroke(); }
      ctx.restore();
    } else if (a.hit && a.cx != null) {
      ctx.save(); ctx.fillStyle = rgba(col, 0.18 + 0.06 * Math.sin(time * 4));
      for (var q = 0; q < 5; q++) { ctx.beginPath(); ctx.arc(a.cx + Math.sin(time * 2 + q * 1.7) * 12, a.cy + Math.cos(time * 1.7 + q) * 8, 14 - q * 2, 0, TAU); ctx.fill(); }
      ctx.strokeStyle = rgba("#eaffb0", 0.5); ctx.lineWidth = 1;
      for (var i = 0; i < 6; i++) { ctx.beginPath(); ctx.moveTo(a.cx + Math.sin(time * 3 + i) * 16, a.cy + Math.cos(time * 2 + i) * 10); ctx.lineTo(a.cx + Math.sin(time * 3 + i) * 20, a.cy + Math.cos(time * 2 + i) * 12); ctx.stroke(); }
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.primordialsprout = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.r1 = 10; a.r2 = 10; a.s1 = 0; a.s2 = 0; }
    if (!a.s1) {
      a.r1 += 120 * dt;
      if (esCircle(e, p, e.x + e.w / 2, e.y + e.h / 2, a.r1, Math.round(e.dmg * 0.7), { knock: 90 }, e.x + e.w / 2)) a.h1 = 1;
      if (a.r1 >= 38) a.s1 = 1;
    } else if (!a.s2) {
      a.r2 += 120 * dt;
      if (esCircle(e, p, e.x + e.w / 2, e.y + e.h / 2, a.r2, Math.round(e.dmg * 0.8), { knock: 120 }, e.x + e.w / 2)) a.h2 = 1;
      if (a.r2 >= 72) a.s2 = 1;
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.primordialsprout = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#ffe27a";
    if (a.t < a.wd) {
      drawLabel("原初荆棘", cx, e.y - 9, col, 8);
      ctx.save(); ctx.fillStyle = rgba(col, 0.35 + 0.25 * k); ctx.beginPath(); ctx.ellipse(cx, GY - 2, 10 + k * 6, 4, 0, 0, TAU); ctx.fill(); ctx.restore();
    }
    [a.r1, a.r2].forEach(function (r, idx) {
      if (r == null) return;
      var active = idx === 0 ? !a.s2 : true;
      if (!active) return;
      ctx.save(); ctx.strokeStyle = rgba(idx ? "#d8ffb0" : col, 0.65); ctx.lineWidth = 2;
      for (var j = 0; j < 8; j++) {
        var an = j * TAU / 8 + idx * 0.4, x = cx + Math.cos(an) * r, y = GY - 2 + Math.sin(an) * r * 0.3;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(an) * 6, y - 8 - (j % 2) * 4); ctx.stroke();
      }
      ctx.restore();
    });
  };
  ENEMY_SIGN_ATK.starwhale = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esFly(e, room, dt, 0, -30);
    if (t >= a.wd && !a.hit) { a.hit = 1; a.starX = clamp(a.tx, 30, room.worldW - 30); a.starY = 40; a.st = 0; }
    if (a.hit) {
      a.st += dt;
      a.starY += (GY - 48 - a.starY) * Math.min(1, dt * 4);
      if (a.st < 0.55) return false;
      if (!a.s1) {
        a.s1 = 1;
        esCircle(e, p, a.starX, GY - 8, 35, e.dmg + 3, { knock: 190 }, a.starX);
        spawnParticles(a.starX, GY - 4, 26, { color: "#ffe27a", speed: 210, life: 0.55, gravity: 160 });
        G.shake = Math.max(G.shake, 2.5); sfx("heavy");
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.starwhale = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#ffe27a";
    if (a.t < a.wd) {
      drawLabel("星落", cx, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, 24 + k * 14, 8 + k * 4, 0, 0, TAU); ctx.stroke(); ctx.restore();
    } else if (!a.s1 && a.starX != null) {
      ctx.save(); ctx.strokeStyle = rgba(col, 0.45); ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.ellipse(a.starX, GY - 3, 38, 10, 0, 0, TAU); ctx.stroke();
      glow(a.starX, a.starY || 80, 26, col, 0.25);
      ctx.fillStyle = rgba("#fff3c4", 0.85); ctx.beginPath(); ctx.arc(a.starX, a.starY || 80, 8, 0, TAU); ctx.fill();
      for (var q = 0; q < 5; q++) { ctx.fillStyle = rgba(col, 0.6); ctx.fillRect(a.starX - 18 + q * 9, (a.starY || 80) + Math.sin(time * 8 + q) * 6, 2, 2); }
      ctx.restore();
    } else if (a.s1 && a.starX != null) {
      ctx.save(); ctx.strokeStyle = rgba("#fff6c8", 0.75); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(a.starX, GY - 3, 46, 12, 0, 0, TAU); ctx.stroke(); ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.geneleaper = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.hx = e.x; a.hy = e.y; a.lx = clamp((p.x + p.w / 2) - 56, 10, room.worldW - 30); a.rx = clamp((p.x + p.w / 2) + 56, 10, room.worldW - 30); a.s1 = 0; }
    var q = clamp((t - a.wd) / 0.36, 0, 1);
    if (q > 0.25 && q < 0.8) {
      a.alx = a.hx + (a.lx - a.hx) * q; a.arx = a.hx + (a.rx - a.hx) * q;
      if (!a[("hl" + Math.floor(q * 4))] && esBox(e, p, a.alx, e.y, e.w, e.h, Math.round(e.dmg * 0.75), { knock: 100 }, a.alx)) a.s1 = 1;
      if (!a[("hr" + Math.floor(q * 4))] && esBox(e, p, a.arx, e.y, e.w, e.h, Math.round(e.dmg * 0.75), { knock: 100 }, a.arx)) a.s1 = 1;
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.geneleaper = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#d3d6ff";
    if (a.t < a.wd) {
      drawLabel("基因重组", cx, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      for (var j = 0; j < 3; j++) { ctx.beginPath(); ctx.moveTo(cx - 12, cy - 12 + j * 8); ctx.quadraticCurveTo(cx, cy - 22 + j * 8 + k * 5, cx + 12, cy - 12 + j * 8); ctx.stroke(); }
      ctx.restore();
    } else if (a.hx != null) {
      var q = clamp((a.t - a.wd) / 0.36, 0, 1);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.45); ctx.lineWidth = 1.5;
      for (var i = 0; i < 2; i++) {
        var x = a.hx + (i ? a.rx : a.lx) * 0 + (i ? a.rx - a.hx : a.lx - a.hx) * q + a.hx;
        ctx.strokeStyle = rgba(i ? "#b0b8ff" : "#d3d6ff", 0.55); ctx.beginPath(); ctx.ellipse(x + e.w / 2, e.y + e.h / 2, 10, 15, 0, 0, TAU); ctx.stroke();
        ctx.fillStyle = rgba("#fff", 0.2); ctx.beginPath(); ctx.ellipse(x + e.w / 2, e.y + e.h / 2, 7, 11, 0, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.suncaller = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.rays = [0, 2.09, 4.19]; a.ang = 0; a.last = -1; }
    a.ang += dt * 1.7;
    if (t - a.last > 0.3) {
      var cx = e.x + e.w / 2, cy = e.y + e.h / 2, dx = (p.x + p.w / 2) - cx, dy = (p.y + p.h / 2) - cy;
      var dist = Math.hypot(dx, dy), pan = Math.atan2(dy, dx);
      for (var i = 0; i < 3; i++) {
        var an = a.ang + i * 2.0944, da = Math.abs(Math.atan2(Math.sin(pan - an), Math.cos(pan - an)));
        if (dist < 190 && da < 0.16) { a.last = t; esHurt(e, Math.round(e.dmg * 0.8), { knock: 100 }, cx); break; }
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.suncaller = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#fff3c4";
    if (a.t < a.wd) {
      drawLabel("日珥扫射", cx, e.y - 13, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      for (var j = 0; j < 3; j++) { ctx.beginPath(); ctx.arc(cx + Math.cos(j * 2.09) * 14, cy + Math.sin(j * 2.09) * 8, 4 + k * 3, 0, TAU); ctx.stroke(); }
      ctx.restore();
    } else if (a.ang != null) {
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(a.ang);
      ctx.fillStyle = rgba(col, 0.22); ctx.beginPath(); ctx.arc(0, 0, 16, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba("#ffe9a8", 0.65); ctx.lineWidth = 2;
      for (var i = 0; i < 3; i++) { var an = i * 2.0944; ctx.beginPath(); ctx.moveTo(Math.cos(an) * 12, Math.sin(an) * 12); ctx.lineTo(Math.cos(an) * 190, Math.sin(an) * 190); ctx.stroke(); }
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.titanmaw = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t >= a.wd && !a.hit) { a.hit = 1; a.jx = clamp(a.tx, 50, room.worldW - 50); a.jt = 0.55; }
    if (a.hit) {
      a.jt -= dt;
      if (a.jt <= 0 && !a.s1) {
        a.s1 = 1;
        if (Math.abs((p.x + p.w / 2) - a.jx) < 46 && p.onGround) {
          esHurt(e, e.dmg + 4, { knock: 50 }, a.jx); p.castLock = Math.max(p.castLock || 0, 0.85); p.vx = 0;
          spawnFloater(p.x + p.w / 2, p.y - 12, "咬住!", "#ffe27a", 9);
        }
        G.shake = Math.max(G.shake, 2.2); sfx("slam");
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.titanmaw = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#ffe27a";
    if (a.t < a.wd) {
      drawLabel("吞地巨口", cx, e.y - 13, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(a.tx, GY - 2, 26 + 12 * k, 7, 0, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (a.jx != null) {
      var q = a.s1 ? 1 : clamp(1 - a.jt / 0.55, 0, 1), open = a.s1 ? 0.2 : 1 - q * 0.4;
      ctx.save(); ctx.strokeStyle = rgba("#fff6b0", 0.7); ctx.lineWidth = 2;
      for (var j = 0; j < 7; j++) {
        var x = a.jx - 42 + j * 14, h = 14 + (j % 3) * 6;
        ctx.beginPath(); ctx.moveTo(x, GY - 2); ctx.lineTo(x + (j < 3.5 ? 4 : -4), GY - 2 - h * (1 - (1 - open) * 0.6)); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(a.jx - 46, GY - 2); ctx.quadraticCurveTo(a.jx, GY - 10 - q * 18, a.jx + 46, GY - 2); ctx.stroke();
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.originherald = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.px2 = clamp(a.tx, 36, room.worldW - 36); a.count = 0; a.next = 0.15; }
    if (a.hit && a.count < 3 && t >= a.wd + a.next) {
      a.count++; a.next += 0.28;
      if (room.enemies.length < 14) {
        var mw = (ENEMY_BASE.primordialsprout && ENEMY_BASE.primordialsprout.w) || 14;
        var scx = groundFlatX(room, a.px2 + (a.count - 2) * 22, mw + 12);
        var m = makeEnemy("primordialsprout", scx - mw / 2, Math.max(1, (G.run && G.run.stage) || 1), false);
        m.y = groundOr(room, scx) - m.h; m.invuln = 0.7; room.enemies.push(m);
        spawnParticles(m.x + m.w / 2, m.y + m.h / 2, 8, { color: "#8fe6ff", speed: 90, life: 0.4, gravity: 0 });
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.originherald = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#8fe6ff";
    if (a.t < a.wd) {
      drawLabel("原初之门", cx, e.y - 13, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, cy, 14 + k * 6, 22 + k * 6, 0, 0, TAU); ctx.stroke(); ctx.restore();
    }
    if (a.px2 != null) {
      ctx.save(); ctx.strokeStyle = rgba("#d3fff2", 0.7); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(a.px2, GY - 24, 18, 28, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = rgba(col, 0.45); ctx.lineWidth = 1;
      for (var j = 0; j < 3; j++) { ctx.beginPath(); ctx.ellipse(a.px2, GY - 24, 7 + j * 4, 12 + j * 5, 0, 0, TAU); ctx.stroke(); }
      var q = clamp((a.t - a.wd) / a.dur, 0, 1);
      ctx.fillStyle = rgba("#e8fff8", 0.4); ctx.beginPath(); ctx.ellipse(a.px2, GY - 24, 15, 24, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
  };

  /*__ENEMY_SIGN_IMPL__*/
  ENEMY_SIGN_ATK.husk = function (e, dt, p, room) {
    var a = e.sign, t = a.t;
    if (t < a.wd) { esGround(e, room, dt, 0); return false; }
    if (!a.hit) { a.hit = 1; a.x = e.x; a.y = e.y; e.vx = a.face * 190; }
    if (t < a.wd + 0.3) {
      esGround(e, room, dt, e.vx);
      if (esBox(e, p, e.x - 2, e.y - 2, e.w + 3, e.h + 4, e.dmg + 2, { knock: 150 }, e.x + e.w / 2)) a.s1 = 1;
    } else {
      esGround(e, room, dt, approach(e.vx, 0, 600 * dt));
      if (!a.s1 && !a.s2) { a.s2 = 1; e.stunT = Math.max(e.stunT || 0, 0.5); spawnFloater(e.x + e.w / 2, e.y - 12, "扑空!", "#d08b4a", 8); }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.husk = function (e, time) {
    var a = e.sign, k = clamp(a.t / a.wd, 0, 1), cx = e.x + e.w / 2, by = e.y + e.h, col = "#d08b4a";
    if (a.t < a.wd) {
      ctx.save(); ctx.strokeStyle = rgba(col, 0.45 + 0.4 * k); ctx.lineWidth = 2;
      for (var i = 0; i < 5; i++) {
        var an = -1.1 + i * 0.55, r0 = 7 + 9 * k;
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * r0, by - 7 + Math.sin(an) * r0);
        ctx.lineTo(cx + Math.cos(an) * (r0 + 9), by - 7 + Math.sin(an) * (r0 + 9)); ctx.stroke();
      }
      ctx.restore(); drawLabel("锈牙!", cx, e.y - 9, col, 8);
    } else {
      ctx.save(); ctx.strokeStyle = rgba("#ffe1ad", 0.85); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx + a.face * 6, by - 8, 12 + (a.t - a.wd) * 34, a.face > 0 ? -0.95 : Math.PI - 0.95, a.face > 0 ? 0.95 : Math.PI + 0.95); ctx.stroke(); ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.guard = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t >= a.wd && !a.hit) { a.hit = 1; e.shieldUp = true; }
    if (t >= a.wd + 0.16 && !a.s1) {
      a.s1 = 1;
      esCircle(e, p, e.x + e.w / 2, e.y + e.h / 2, 31, e.dmg + 1, { knock: 190 }, e.x + e.w / 2);
      G.shake = Math.max(G.shake, 1.2); sfx("heavy");
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.guard = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#9fd0e0";
    if (a.t < a.wd) {
      drawLabel("盾旋!", cx, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.55 + 0.3 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, 20 + 8 * k, 0, TAU); ctx.stroke(); ctx.restore();
    } else {
      var ang = (a.t - a.wd) * 12 * a.face;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(ang);
      for (var j = 0; j < 4; j++) {
        ctx.rotate(TAU / 4); ctx.fillStyle = rgba("#d7edf2", 0.75);
        ctx.beginPath(); ctx.ellipse(24, 0, 10, 5, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba(col, 0.7); ctx.stroke();
      }
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.spitter = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t < a.wd) return false;
    if (a.n < 3 && t >= a.wd + a.n * 0.16) {
      var idx = a.n++; a["gx" + idx] = e.x + e.w / 2 + a.face * 8; a["gy" + idx] = e.y + e.h * 0.45;
      a["vx" + idx] = a.face * (170 + idx * 26); a["vy" + idx] = -80 + idx * 55;
    }
    for (var i = 0; i < a.n; i++) {
      var gx = a["gx" + i], gy = a["gy" + i];
      if (gx == null) continue;
      gx += a["vx" + i] * dt; gy += a["vy" + i] * dt; a["vy" + i] += 150 * dt;
      a["gx" + i] = gx; a["gy" + i] = gy;
      if (!a["h" + i] && Math.abs(gx - (p.x + p.w / 2)) < 10 && Math.abs(gy - (p.y + p.h / 2)) < 12) {
        a["h" + i] = 1; esHurt(e, Math.round(e.dmg * 0.75), { knock: 95 }, gx);
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.spitter = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#c58bff";
    if (a.t < a.wd) {
      drawLabel("酸囊连吐", cx, e.y - 9, col, 8);
      ctx.save(); ctx.fillStyle = rgba(col, 0.28 + 0.25 * k);
      for (var j = 0; j < 3; j++) { ctx.beginPath(); ctx.arc(cx, cy - 3, 8 + j * 3 + k * 5, 0, TAU); ctx.stroke(); }
      ctx.restore(); return;
    }
    for (var i = 0; i < (a.n || 0); i++) {
      var gx = a["gx" + i], gy = a["gy" + i]; if (gx == null) continue;
      ctx.save(); ctx.strokeStyle = rgba(col, 0.35); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(gx, gy); ctx.stroke();
      glow(gx, gy, 9, col, 0.25);
      ctx.fillStyle = rgba("#e9d5ff", 0.85); ctx.beginPath(); ctx.arc(gx, gy, 4, 0, TAU); ctx.fill();
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.bat = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esFly(e, room, dt, 0, -10);
    if (t >= a.wd && !a.s1) { a.s1 = 1; a.r = 8; sfx("telegraph"); }
    if (a.s1 && t < a.wd + 0.45) {
      var oldR = a.r; a.r += 210 * dt;
      var d = Math.abs(Math.hypot((p.x + p.w / 2) - (e.x + e.w / 2), (p.y + p.h / 2) - (e.y + e.h / 2)) - a.r);
      if (!a.s2 && d < 12) { a.s2 = 1; esHurt(e, e.dmg, { knock: 105 }, e.x + e.w / 2); }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.bat = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#8fe6ff";
    if (a.t < a.wd) {
      drawLabel("声波!", cx, e.y - 10, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.5 + 0.3 * Math.sin(time * 30)); ctx.lineWidth = 1.5;
      for (var j = 0; j < 2; j++) { ctx.beginPath(); ctx.ellipse(cx, cy, 8 + j * 5 + k * 8, 12 + j * 5 + k * 5, 0, 0, TAU); ctx.stroke(); }
      ctx.restore(); return;
    }
    if (a.r) {
      ctx.save(); ctx.strokeStyle = rgba(col, 0.8); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, a.r, 0, TAU); ctx.stroke();
      ctx.strokeStyle = rgba("#ffffff", 0.35); ctx.lineWidth = 1;
      for (var q = 0; q < 8; q++) { var an = q * TAU / 8 + time; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * (a.r - 6), cy + Math.sin(an) * (a.r - 6)); ctx.lineTo(cx + Math.cos(an) * (a.r + 6), cy + Math.sin(an) * (a.r + 6)); ctx.stroke(); }
      ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.hound = function (e, dt, p, room) {
    var a = e.sign, t = a.t;
    if (t < a.wd) { esGround(e, room, dt, 0); return false; }
    if (!a.hit) { a.hit = 1; e.vx = a.face * 240; }
    if (t < a.wd + 0.34) {
      esGround(e, room, dt, e.vx);
      if (!a.s1 && esBox(e, p, e.x - 1, e.y - 1, e.w + 2, e.h + 4, e.dmg + 1, { knock: 80 }, e.x + e.w / 2)) {
        a.s1 = 1; a.biteX = p.x + p.w / 2; a.biteY = p.y + p.h / 2;
      }
    } else if (a.s1 && t < a.wd + 0.62) {
      var d = a.biteX - (p.x + p.w / 2); p.x = clamp(p.x + d * Math.min(1, dt * 7), 4, room.worldW - 4 - p.w);
      esGround(e, room, dt, -a.face * 45);
    } else esGround(e, room, dt, approach(e.vx, 0, 600 * dt));
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.hound = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, by = e.y + e.h, k = clamp(a.t / a.wd, 0, 1), col = "#ffb454";
    if (a.t < a.wd) {
      drawLabel("咬住!", cx, e.y - 9, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.35 + 0.3 * k); ctx.lineWidth = 2;
      for (var j = 0; j < 3; j++) { ctx.beginPath(); ctx.ellipse(cx - a.face * (6 + j * 5), by - 2, 6 + j * 3, 2.5, 0, 0, TAU); ctx.stroke(); }
      ctx.restore();
    } else if (a.s1) {
      ctx.save(); ctx.strokeStyle = rgba("#ffe1ad", 0.85); ctx.lineWidth = 2; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(cx, e.y + e.h * 0.5); ctx.lineTo(a.biteX, a.biteY); ctx.stroke(); ctx.restore();
    }
  };
  ENEMY_SIGN_ATK.totem = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esGround(e, room, dt, 0);
    if (t >= a.wd && !a.hit) { a.hit = 1; a.rx = a.tx; a.rt = 0.55; }
    if (a.hit) {
      a.rt -= dt;
      if (a.rt <= 0 && !a.s1) {
        a.s1 = 1;
        if (Math.abs((p.x + p.w / 2) - a.rx) < 34 && p.onGround) {
          esHurt(e, e.dmg + 2, { knock: 40 }, a.rx); p.castLock = Math.max(p.castLock || 0, 0.8); p.vx = 0;
          spawnFloater(p.x + p.w / 2, p.y - 10, "禁锢", "#ffd166", 8);
        }
      }
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.totem = function (e, time) {
    var a = e.sign, k = clamp(a.t / a.wd, 0, 1), col = "#ffd166";
    if (a.t < a.wd) {
      drawLabel("符文禁锢", e.x + e.w / 2, e.y - 12, col, 8);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.45 + 0.35 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(a.tx, GY - 2, 28, 7, 0, 0, TAU); ctx.stroke();
      ctx.restore(); return;
    }
    if (a.rx != null) {
      ctx.save(); ctx.translate(a.rx, GY - 3); ctx.rotate(time * 1.8);
      ctx.strokeStyle = rgba(col, 0.75); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(0, 0, 30, 8, 0, 0, TAU); ctx.stroke();
      for (var j = 0; j < 6; j++) { ctx.rotate(TAU / 6); ctx.fillStyle = rgba("#fff3b0", 0.7); ctx.fillRect(24, -1, 6, 2); }
      ctx.restore(); drawLabel("禁锢", a.rx, GY - 28, col, 7);
    }
  };
  ENEMY_SIGN_ATK.wisp = function (e, dt, p, room) {
    var a = e.sign, t = a.t; esFly(e, room, dt, 0, 0);
    if (t < a.wd) return false;
    if (!a.hit) { a.hit = 1; a.y0 = e.y; a.sx = e.x; e.invuln = Math.max(e.invuln || 0, a.dur); }
    var prog = clamp((t - a.wd) / 0.55, 0, 1);
    e.x = a.sx + (a.tx - a.sx) * prog * 1.2;
    e.y = a.y0 - Math.sin(prog * Math.PI) * 18;
    if (!a.s1 && Math.abs((p.x + p.w / 2) - (e.x + e.w / 2)) < 16 && Math.abs((p.y + p.h / 2) - (e.y + e.h / 2)) < 26) {
      a.s1 = 1; esHurt(e, e.dmg, { knock: 90 }, e.x + e.w / 2);
    }
    return t >= a.dur;
  };
  ENEMY_SIGN_DRAW.wisp = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, cy = e.y + e.h / 2, k = clamp(a.t / a.wd, 0, 1), col = "#b6a8ff";
    ctx.save();
    if (a.t < a.wd) {
      ctx.strokeStyle = rgba(col, 0.4 + 0.4 * k); ctx.lineWidth = 2;
      for (var j = 0; j < 3; j++) { ctx.beginPath(); ctx.arc(cx, cy, 10 + j * 4 + Math.sin(time * 10 + j) * 2, 0, TAU); ctx.stroke(); }
      drawLabel("穿魂!", cx, e.y - 10, col, 8);
    } else {
      for (var q = 0; q < 4; q++) { var ox = -a.face * (q * 8 + 4); ctx.fillStyle = rgba(col, 0.35 - q * 0.06); ctx.beginPath(); ctx.ellipse(cx + ox, cy + Math.sin(time * 16 + q) * 2, 9 - q, 5, 0, 0, TAU); ctx.fill(); }
      glow(cx, cy, 16, col, 0.3);
    }
    ctx.restore();
  };
  ENEMY_SIGN_ATK.brute = function (e, dt, p, room) {
    var a = e.sign, t = a.t;
    if (t < a.wd) { esGround(e, room, dt, 0); return false; }
    if (!a.hit) { a.hit = 1; e.vy = -390; e.onGround = false; e.vx = clamp((p.x - e.x) * 1.25, -130, 130); }
    if (!e.onGround) { esGround(e, room, dt, e.vx); return false; }
    if (!a.s1) {
      a.s1 = 1; e.vx = 0;
      esCircle(e, p, e.x + e.w / 2, e.y + e.h / 2, 44, e.dmg + 3, { knock: 210 }, e.x + e.w / 2);
      spawnParticles(e.x + e.w / 2, GY - 4, 28, { color: "#ffb454", speed: 210, life: 0.5, gravity: 280 });
      G.shake = Math.max(G.shake, 2.8); sfx("slam");
    }
    return t >= a.dur || (a.s1 && t > a.wd + 0.7);
  };
  ENEMY_SIGN_DRAW.brute = function (e, time) {
    var a = e.sign, cx = e.x + e.w / 2, by = e.y + e.h, col = "#ffb454";
    if (a.t < a.wd) {
      var k = clamp(a.t / a.wd, 0, 1);
      ctx.save(); ctx.strokeStyle = rgba(col, 0.35 + 0.4 * k); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(cx, GY - 2, 22 + 18 * k, 6 + 3 * k, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = rgba("#ffd9a0", 0.65); ctx.lineWidth = 1;
      for (var j = 0; j < 4; j++) { var an = j * TAU / 4 + 0.4; ctx.beginPath(); ctx.moveTo(cx, GY - 2); ctx.lineTo(cx + Math.cos(an) * (16 + 20 * k), GY - 2 + Math.sin(an) * 5); ctx.stroke(); }
      ctx.restore(); drawLabel("碎地!", cx, e.y - 14, col, 9);
    } else if (!e.onGround) {
      ctx.save(); ctx.fillStyle = rgba(col, 0.22); ctx.beginPath(); ctx.ellipse(cx, GY - 2, 44, 12, 0, 0, TAU); ctx.fill(); ctx.restore();
    } else if (a.s1 && a.t < a.wd + 0.6) {
      ctx.save(); ctx.strokeStyle = rgba("#ffe8c0", 0.8); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(cx, GY - 3, 60 + (a.t - a.wd) * 80, 14, 0, 0, TAU); ctx.stroke(); ctx.restore();
    }
  };

  /* ---------- 五位 Boss 的独立战斗框架、独立招式函数与独立程序化绘制（地面落点跟随实体地形） ---------- */
  var BOSS_FRAMEWORKS = {};
  var BOSS_ATTACKS = {};
  var BOSS_DRAW = {};
  function bossSetAtk(e, id) {
    e.bossAtk = { id: id, t: 0, hit: 0, hit2: 0, hit3: 0, x: e.x, y: e.y, cx: 0, cy: 0, sx: 0, sy: 0, rad: 0, ang: 0, marks: 0, n: 0 };
    e.vx = 0;
    sfx("telegraph");
  }
  function bossFace(e, p) { e.facing = (p.x + p.w / 2) >= (e.x + e.w / 2) ? 1 : -1; }
  function bossGroundY(e, room) { return groundOr(room, e.x + e.w / 2); }
  function bossSnapGround(e, room) { e.y = bossGroundY(e, room) - e.h; e.vy = 0; }
  /* 落地/传送目标校验：只接受有实体地面且在场地内的 x，必要时向两侧最近的安全地面搜索 */
  function bossLandX(room, tx, w, search) {
    tx = clamp(tx, 8, Math.max(8, room.worldW - 8 - w));
    if (groundAt(room, tx + w / 2) != null) return tx;
    var m = search || 80;
    for (var d = 6; d <= m; d += 6) {
      for (var s = -1; s <= 1; s += 2) {
        var nx = tx + s * d;
        if (nx < 8 || nx > room.worldW - 8 - w) continue;
        if (groundAt(room, nx + w / 2) != null) return nx;
      }
    }
    return null;
  }
  function bossTeleportX(e, room, goalX, maxStep, search) {
    var gx = clamp(goalX, 8, Math.max(8, room.worldW - 8 - e.w));
    gx = e.x + clamp(gx - e.x, -(maxStep || 300), (maxStep || 300));
    return bossLandX(room, gx, e.w, search || 80);
  }
  function bossMoveX(e, room, nx) {
    nx = clamp(nx, 8, Math.max(8, room.worldW - 8 - e.w));
    if (room.blocks && room.blocks.length) {
      var cur = e.x, dist = nx - cur, steps = Math.max(1, Math.ceil(Math.abs(dist) / 8));
      for (var i = 1; i <= steps; i++) {
        var px = cur + dist * i / steps;
        var gy = groundAt(room, px + e.w / 2);
        if (gy == null || Math.abs(gy - (e.y + e.h)) > 24) return cur + dist * (i - 1) / steps; // 不踏入峡谷、不翻越悬崖
      }
    }
    return nx;
  }
  function bossStunPhase(e, dt, p, room) {
    if (e.stunT > 0) {
      e.mode = "stun"; e.t += dt;
      bossSnapGround(e, room);
      e.vx = approach(e.vx, 0, 900 * dt);
      e.x = bossMoveX(e, room, e.x + e.vx * dt);
      if (e.stunT <= 0 || e.t > 2.2) { e.mode = "idle"; e.t = 0; e.stunT = 0; }
      return true;
    }
    return false;
  }
  function bossPhaseCommon(e, dt) {
    if (e.mode === "phase") {
      e.t += dt; e.vx = 0; e.invuln = Math.max(e.invuln || 0, 0.02);
      if (e.t >= 0.72) { e.mode = "idle"; e.t = 0; e.invuln = 0.15; }
      return true;
    }
    return false;
  }
  function bossBeginAttack(e, p, id) {
    bossFace(e, p); bossSetAtk(e, id);
    e.block = false; e.shieldUp = false;
    e.bossData = e.bossData || {};
    e.bossData.attacks = (e.bossData.attacks || 0) + 1;
  }

  /* ---- 1. 看守者（盾卫）：盾墙冲撞、裂地、盾跃、回旋飞盾、盾墙架势、战旗震波、后撤横扫 共 7 招；慢重节奏 ---- */
  function updateBossWarden(e, dt, p, room) {
    if (bossStunPhase(e, dt, p, room) || bossPhaseCommon(e, dt)) return;
    if (e.mode === "intro") { e.t += dt; if (e.t >= 1.05) { e.mode = "idle"; e.t = 0; } return; }
    if (e.bossAtk) {
      var wa = BOSS_ATTACKS.warden;
      e.bossAtk.t += dt;
      var wid = e.bossAtk.id;
      var wdone = skillStep(e, "boss", "warden." + wid, dt, p, room);
      if (wdone) { e.bossAtk = null; e.mode = "recover"; e.t = 0; e.vx = 0; e.block = false; e.shieldUp = false; bossSnapGround(e, room); e.bossData.cd = [0.5, 0.4, 0.32][e.phase - 1] || 0.4; }
      return;
    }
    if (e.mode === "recover") { e.t += dt; e.vx = approach(e.vx, 0, 900 * dt); if (e.t >= (e.bossData.cd || 0.4)) { e.mode = "idle"; e.t = 0; } return; }
    bossFace(e, p);
    var pcx = p.x + p.w / 2, ecx = e.x + e.w / 2;
    var dxw = pcx - ecx;
    e.bossData.stepCd = Math.max(0, (e.bossData.stepCd || 0) - dt);
    if (e.bossData.stepT > 0) {
      e.bossData.stepT -= dt;
      e.vx = approach(e.vx, (e.bossData.stepDir || 1) * 170, 900 * dt);
    } else if (Math.abs(dxw) < 58 && e.bossData.stepCd <= 0) {
      e.bossData.stepT = 0.26; e.bossData.stepDir = dxw >= 0 ? -1 : 1; e.bossData.stepCd = 1.6;
      e.vx = (e.bossData.stepDir || 1) * 170;
    } else {
      e.vx = approach(e.vx, Math.abs(dxw) > 96 ? Math.sign(dxw) * (92 + e.phase * 12) : 0, 300 * dt);
    }
    e.x = bossMoveX(e, room, e.x + e.vx * dt);
    bossSnapGround(e, room);
    e.t += dt;
    var wait = [0.62, 0.5, 0.4][e.phase - 1];
    if (e.t >= wait) {
      e.t = 0;
      var seq = Object.keys(BOSS_ATTACKS.warden);
      bossBeginAttack(e, p, seq[(e.bossData.attacks || 0) % seq.length]);
    }
  }
  BOSS_ATTACKS.warden = {};
  BOSS_ATTACKS.warden.bulwark = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.7;
    bossFace(e, p);
    if (t < wind) { e.vx = approach(e.vx, 0, 900 * dt); bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; e.vx = e.facing * (320 + e.phase * 30); a.ax = e.x; }
    var bx0 = e.x;
    e.x = bossMoveX(e, room, e.x + e.vx * dt);
    bossSnapGround(e, room);
    var gy = bossGroundY(e, room);
    if (!a.hit2 && esBox(e, p, e.x + e.w / 2 + e.facing * 4 - 34, gy - e.h * 0.86, 68, e.h * 0.78, e.dmg + 4, { knock: 235 }, e.x + e.w / 2)) {
      a.hit2 = 1; G.shake = Math.max(G.shake, 3); spawnParticles(e.x + e.w / 2 + e.facing * 28, gy - e.h * 0.5, 18, { color: "#ffd166", speed: 180, life: 0.45, gravity: 120 });
    }
    if (t >= wind + 0.55 || (a.ax != null && Math.abs(e.x - a.ax) < 2 && t >= wind + 0.25) || (t >= wind + 0.2 && Math.abs(e.x - bx0) < 0.02)) { e.vx = 0; return true; }
    return false;
  };
  BOSS_ATTACKS.warden.quake = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.8;
    if (t < wind) { e.vx = approach(e.vx, 0, 900 * dt); bossSnapGround(e, room); return false; }
    var gy = bossGroundY(e, room);
    if (!a.hit) { a.hit = 1; a.n = 0; }
    var want = e.phase >= 3 ? 3 : 2;
    if (a.n < want && t >= wind + a.n * 0.28) {
      a.n++;
      spawnParticles(e.x + e.w / 2, gy - 3, 20, { color: "#ffd166", speed: 200, life: 0.45, gravity: 250 });
      G.shake = Math.max(G.shake, 2.8); sfx("slam");
      var rr = 46 + a.n * 22;
      if (!a["h" + a.n] && esCircle(e, p, e.x + e.w / 2, gy - 8, rr, Math.round(e.dmg * (0.62 + a.n * 0.06)), { knock: 170 }, e.x + e.w / 2)) a["h" + a.n] = 1;
    }
    if (a.n >= want && t >= wind + want * 0.28 + 0.35) return true;
    return false;
  };
  BOSS_ATTACKS.warden.leap = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.45, air = 0.42, fall = 0.22;
    var baseY = bossGroundY(e, room) - e.h;
    if (a.tx == null) {
      var rawX = clamp(p.x + p.w / 2 - e.w / 2, 8, room.worldW - 8 - e.w);
      var reachX = e.x + clamp(rawX - e.x, -240, 240);
      var safeX = bossLandX(room, reachX, e.w, 72);
      a.tx = safeX == null ? e.x : safeX;
    }
    if (t < wind) { e.vx = approach(e.vx, 0, 900 * dt); e.y = baseY; return false; }
    if (!a.hit) { a.hit = 1; a.jumpX0 = e.x; a.jumpY0 = baseY; sfx("jump"); }
    var landTop = groundAt(room, a.tx + e.w / 2);
    if (landTop == null) { a.tx = e.x; landTop = bossGroundY(e, room); }
    if (t < wind + air) {
      var q = (t - wind) / air;
      e.y = a.jumpY0 - Math.sin(q * Math.PI * 0.5) * 110;
      e.x = clamp(a.jumpX0 + (a.tx - a.jumpX0) * q, 8, room.worldW - 8 - e.w);
      return false;
    }
    if (!a.hit2) { a.hit2 = 1; e.x = a.tx; e.vx = 0; }
    var f = clamp((t - wind - air) / fall, 0, 1);
    var landY = landTop - e.h;
    e.y = (a.jumpY0 - 110) + (landY - (a.jumpY0 - 110)) * f;
    if (f < 1) return false;
    e.y = landY;
    if (!a.hit3) {
      a.hit3 = 1; a.landY = landTop;
      var lx = e.x + e.w / 2;
      esCircle(e, p, lx, landTop - 8, 56, e.dmg + 3, { knock: 200 }, lx);
      spawnShock(lx - 14, -1, 235, Math.round(e.dmg * 0.55), landTop);
      spawnShock(lx + 14, 1, 235, Math.round(e.dmg * 0.55), landTop);
      spawnParticles(lx, landTop - 4, 26, { color: "#ffd166", speed: 215, life: 0.5, gravity: 240 });
      G.shake = Math.max(G.shake, 3.8); sfx("slam");
    }
    return t >= wind + air + fall + 0.34;
  };
  BOSS_ATTACKS.warden.javelin = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.75;
    bossFace(e, p);
    if (t < wind) { e.vx = approach(e.vx, 0, 900 * dt); bossSnapGround(e, room); return false; }
    if (!a.hit) {
      a.hit = 1;
      var gy = bossGroundY(e, room);
      G.run.projectiles.push({
        friendly: false, kind: "shield", x: e.x + e.w / 2 + e.facing * 28, y: gy - Math.max(15, e.h * 0.28),
        vx: e.facing * 330, vy: 0, dmg: Math.round(e.dmg * 0.85), life: 1.55, turnAt: 0.58,
        color: "#ffe27a", r: 12, knock: 170
      });
      sfx("shoot");
    }
    if (e.phase >= 2 && !a.hit2 && t >= wind + 0.24) {
      a.hit2 = 1;
      var gyJ = bossGroundY(e, room);
      G.run.projectiles.push({
        friendly: false, kind: "shield", x: e.x + e.w / 2 + e.facing * 28, y: gyJ - Math.max(15, e.h * 0.28),
        vx: e.facing * 330, vy: 0, dmg: Math.round(e.dmg * 0.85), life: 1.55, turnAt: 0.58,
        color: "#ffe27a", r: 12, knock: 170
      });
      sfx("shoot");
    }
    return t >= wind + 1.74;
  };
  /* 盾墙架势：举盾格挡正面伤害 0.8s，随后向前盾推（宽 96），是防守反击型招式 */
  BOSS_ATTACKS.warden.shieldwall = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.7, hold = 0.8, release = 0.35;
    bossFace(e, p);
    if (t < wind) { e.vx = approach(e.vx, 0, 900 * dt); bossSnapGround(e, room); return false; }
    if (t < wind + hold) {
      e.block = true; e.shieldUp = true; e.vx = 0; bossSnapGround(e, room);
      return false;
    }
    e.block = false; e.shieldUp = false;
    if (!a.hit) { a.hit = 1; G.shake = Math.max(G.shake, 2.2); }
    var gy = bossGroundY(e, room);
    if (!a.hit2 && esBox(e, p, e.x + e.w / 2 + e.facing * 6 - 48, gy - e.h * 0.62, 96, e.h * 0.62, e.dmg + 3, { knock: 260 }, e.x + e.w / 2)) a.hit2 = 1;
    return t >= wind + hold + release;
  };
  /* 战旗震波：在玩家脚下插旗，随后从旗位向外连放 3 圈逐渐扩大的地面脉冲 */
  BOSS_ATTACKS.warden.banner = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.65, gap = 0.5;
    if (a.bx == null) { a.bx = clamp(p.x + p.w / 2, 60, room.worldW - 60); a.by = groundOr(room, a.bx); }
    if (t < wind) { e.vx = approach(e.vx, 0, 900 * dt); bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; a.n = 0; sfx("slam"); spawnParticles(a.bx, a.by - 10, 16, { color: "#ffd166", speed: 160, life: 0.45, gravity: 180 }); }
    if (a.n < 3 && t >= wind + 0.1 + a.n * gap) {
      a.n++;
      var rr2 = 30 + a.n * 20;
      esCircle(e, p, a.bx, a.by - 8, rr2, Math.round(e.dmg * 0.5), { knock: 170 }, a.bx);
      G.shake = Math.max(G.shake, 2.4);
    }
    return t >= wind + 0.1 + 3 * gap + 0.25;
  };
  /* 后撤横扫：先后撤一步拉开身位，随即回身盾扫 */
  BOSS_ATTACKS.warden.chargeback = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.5, back = 0.3, sweep = 0.35;
    bossFace(e, p);
    if (t < wind) { e.vx = approach(e.vx, 0, 900 * dt); bossSnapGround(e, room); return false; }
    if (t < wind + back) {
      if (!a.hit) { a.hit = 1; a.ax = e.x; e.vx = -e.facing * 320; }
      e.x = bossMoveX(e, room, e.x + e.vx * dt);
      bossSnapGround(e, room);
      return false;
    }
    e.vx = 0; bossSnapGround(e, room);
    if (!a.hit2) { a.hit2 = 1; sfx("telegraph"); }
    var gy = bossGroundY(e, room);
    if (!a.hit3 && esBox(e, p, e.x + e.w / 2 + e.facing * 6 - 46, gy - e.h * 0.72, 92, e.h * 0.72, e.dmg + 3, { knock: 230 }, e.x + e.w / 2)) a.hit3 = 1;
    return t >= wind + back + sweep;
  };

  /* 连携盾冲：向面向方向冲一次，短暂停顿后回身再冲一次（参考资料包 BS063 Charge / BS066 Double charge 的后跳回冲连携） */
  BOSS_ATTACKS.warden.doublecharge = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.55, leg = 0.42, gap = 0.2;
    bossFace(e, p);
    if (t < wind) { e.vx = approach(e.vx, 0, 900 * dt); bossSnapGround(e, room); return false; }
    if (!a.h1) { a.h1 = 1; a.dir = e.facing; }
    var gy = bossGroundY(e, room);
    if (t < wind + leg) {
      e.vx = a.dir * (360 + e.phase * 20);
      e.x = bossMoveX(e, room, e.x + e.vx * dt); bossSnapGround(e, room);
      if (!a.hit1 && esBox(e, p, e.x + e.w / 2 + e.facing * 4 - 32, gy - e.h * 0.82, 64, e.h * 0.76, e.dmg + 3, { knock: 220 }, e.x + e.w / 2)) a.hit1 = 1;
      return false;
    }
    if (t < wind + leg + gap) {
      e.vx = 0; bossSnapGround(e, room);
      if (!a.h2) { a.h2 = 1; bossFace(e, p); a.dir = e.facing; }
      return false;
    }
    if (t < wind + leg * 2 + gap) {
      e.vx = a.dir * (380 + e.phase * 20);
      e.x = bossMoveX(e, room, e.x + e.vx * dt); bossSnapGround(e, room);
      if (!a.hit2 && esBox(e, p, e.x + e.w / 2 + e.facing * 4 - 32, gy - e.h * 0.82, 64, e.h * 0.76, e.dmg + 3, { knock: 250 }, e.x + e.w / 2)) a.hit2 = 1;
      return false;
    }
    e.vx = 0;
    return t >= wind + leg * 2 + gap + 0.22;
  };
  BOSS_ATTACKS.warden.bombflurry = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.5;
    if (a.pcx == null) a.pcx = clamp(p.x + p.w / 2, 24, room.worldW - 24);
    if (t < wind) { e.vx = approach(e.vx, 0, 900 * dt); bossSnapGround(e, room); return false; }
    if (!a.bombs) a.bombs = [];
    while ((a.bn || 0) < 6 && t >= wind + 0.04 + Math.floor((a.bn || 0) / 2) * 0.24) {
      var side = (a.bn % 2) ? 1 : -1;
      var bx = clamp(a.pcx + side * 34, 24, room.worldW - 24);
      a.bombs.push({ x: bx, y: groundOr(room, bx), t: 0.32, done: false });
      a.bn = (a.bn || 0) + 1;
    }
    for (var i = 0; i < a.bombs.length; i++) {
      var bm = a.bombs[i];
      if (bm.done) continue;
      bm.t -= dt;
      if (bm.t <= 0) { bm.done = true; esCircle(e, p, bm.x, bm.y - 8, 34, Math.round(e.dmg * 0.6), { knock: 130 }, bm.x); spawnParticles(bm.x, bm.y - 4, 12, { color: "#ffd166", speed: 150, life: 0.35, gravity: 200 }); }
    }
    return t >= wind + 0.04 + 3 * 0.24 + 0.32 + 0.28;
  };
  BOSS_ATTACKS.warden.spearjab = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.35;
    bossFace(e, p);
    if (a.pcx == null) a.pcx = clamp(p.x + p.w / 2, 30, room.worldW - 30);
    if (t < wind) { e.vx = approach(e.vx, 0, 900 * dt); bossSnapGround(e, room); return false; }
    var gy = bossGroundY(e, room);
    if (!a.hit) { a.hit = 1; esBox(e, p, e.x + e.w / 2 + e.facing * 6 - 60, gy - 34, 120, 26, e.dmg + 2, { knock: 170 }, e.x + e.w / 2); sfx("shoot"); }
    if (!a.hit2 && t >= wind + 0.28) { a.hit2 = 1; var ty = groundOr(room, a.pcx); esCircle(e, p, a.pcx, ty - 8, 46, Math.round(e.dmg * 0.7), { knock: 190 }, a.pcx); spawnParticles(a.pcx, ty - 4, 16, { color: "#ffd166", speed: 180, life: 0.45, gravity: 200 }); G.shake = Math.max(G.shake, 2.6); }
    return t >= wind + 0.66;
  };
  BOSS_ATTACKS.warden.bannerblast = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.6;
    if (a.pcx == null) a.pcx = clamp(p.x + p.w / 2, 26, room.worldW - 26);
    if (t < wind) { e.vx = approach(e.vx, 0, 900 * dt); bossSnapGround(e, room); return false; }
    if (!a.planted) {
      a.planted = 1; a.bs = [];
      for (var i = 0; i < 3; i++) { var bx = clamp(a.pcx + (i - 1) * 74, 26, room.worldW - 26); a.bs.push({ x: bx, y: groundOr(room, bx), t: 0.78, done: false }); }
    }
    for (var j = 0; j < a.bs.length; j++) {
      var bn = a.bs[j];
      if (bn.done) continue;
      bn.t -= dt;
      if (bn.t <= 0) { bn.done = true; esCircle(e, p, bn.x, bn.y - 8, 42, Math.round(e.dmg * 0.6), { knock: 170 }, bn.x); spawnParticles(bn.x, bn.y - 4, 16, { color: "#ffd166", speed: 190, life: 0.45, gravity: 200 }); G.shake = Math.max(G.shake, 2.4); }
    }
    return t >= wind + 1.1;
  };
  BOSS_ATTACKS.warden.royalsummon = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.6;
    if (t < wind) { e.vx = approach(e.vx, 0, 900 * dt); bossSnapGround(e, room); return false; }
    if (!a.hit) {
      a.hit = 1;
      var l1 = bossLandX(room, e.x - 46, 16, 60), l2 = bossLandX(room, e.x + e.w + 46, 16, 60);
      for (var i = 0; i < 2; i++) {
        if (room.enemies.length >= 20) break;
        var gx = i ? l2 : l1;
        if (gx == null) continue;
        var m = makeEnemy("guard", gx, Math.max(1, (G.run && G.run.stage) || 15), false);
        m.y = groundOr(room, gx + m.w / 2) - m.h; m.invuln = 0.6; m.minion = true; room.enemies.push(m);
        spawnParticles(gx + m.w / 2, m.y + m.h * 0.4, 12, { color: "#ffd166", speed: 120, life: 0.4, gravity: 60 });
      }
      G.shake = Math.max(G.shake, 2);
    }
    return t >= wind + 0.5;
  };
  BOSS_ATTACKS.warden.spearrain = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.5;
    if (a.sxs == null) {
      var pc = clamp(p.x + p.w / 2, 24, room.worldW - 24);
      a.sxs = [];
      for (var i = 0; i < 5; i++) a.sxs.push(clamp(pc + (i - 2) * 48, 24, room.worldW - 24));
      a.shit = [];
    }
    if (t < wind) { e.vx = approach(e.vx, 0, 900 * dt); bossSnapGround(e, room); return false; }
    for (var j = 0; j < 5; j++) {
      if (!a.shit[j] && t >= wind + j * 0.13) {
        a.shit[j] = 1;
        var sx = a.sxs[j], gy = groundOr(room, sx);
        esBox(e, p, sx - 9, gy - e.h * 1.35, 18, e.h * 1.35, Math.round(e.dmg * 0.75), { knock: 170 }, sx);
        spawnParticles(sx, gy - 6, 12, { color: "#ffd166", speed: 160, life: 0.4, gravity: 160 });
      }
    }
    return t >= wind + 4 * 0.13 + 0.3;
  };
  BOSS_ATTACKS.warden.royalslam = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.5, air = 0.22, fall = 0.16;
    var baseY = bossGroundY(e, room) - e.h;
    if (a.tx == null) {
      var raw = clamp(p.x + p.w / 2 - e.w / 2, 8, room.worldW - 8 - e.w);
      var reach = e.x + clamp(raw - e.x, -150, 150);
      var safe = bossLandX(room, reach, e.w, 70);
      a.tx = safe == null ? e.x : safe; a.x0 = e.x; a.jumpY0 = baseY;
    }
    if (t < wind) { e.vx = 0; e.y = baseY; return false; }
    if (t < wind + air) { var q = (t - wind) / air; e.y = a.jumpY0 - Math.sin(q * Math.PI * 0.5) * 72; e.x = clamp(a.x0 + (a.tx - a.x0) * q, 8, room.worldW - 8 - e.w); return false; }
    if (!a.hit) { a.hit = 1; e.x = a.tx; a.landTop = bossGroundY(e, room); a.n = 0; }
    if (t < wind + air + fall) { var f = (t - wind - air) / fall; e.y = (a.jumpY0 - 72) + (a.landTop - e.h - (a.jumpY0 - 72)) * f; return false; }
    e.y = a.landTop - e.h;
    var lt = t - (wind + air + fall);
    if (!a.hit3) { a.hit3 = 1; var lx = e.x + e.w / 2; esCircle(e, p, lx, a.landTop - 8, 46, e.dmg + 2, { knock: 190 }, lx); G.shake = Math.max(G.shake, 3); sfx("slam"); }
    if (a.n < 3 && lt >= 0.2 + a.n * 0.22) { a.n++; var rr = 68 + a.n * 26; esCircle(e, p, e.x + e.w / 2, a.landTop - 8, rr, Math.round(e.dmg * 0.5), { knock: 170 }, e.x + e.w / 2); spawnParticles(e.x + e.w / 2, a.landTop - 4, 12, { color: "#ffd166", speed: 180, life: 0.35, gravity: 160 }); }
    return lt >= 0.2 + 2 * 0.22 + 0.3;
  };
  /* ---- 2. 星蚀观测者：坠星、瞬移横斩、浮空星雨、连环坠星、时滞领域、星笼、瞬影十字斩 共 7 招；瞬移快节奏 ---- */
  function updateBossOracle(e, dt, p, room) {
    if (bossStunPhase(e, dt, p, room) || bossPhaseCommon(e, dt)) return;
    if (e.mode === "intro") { e.t += dt; if (e.t >= 0.9) { e.mode = "idle"; e.t = 0; } return; }
    if (e.bossAtk) {
      var oa = BOSS_ATTACKS.oracle;
      e.bossAtk.t += dt;
      var oid = e.bossAtk.id;
      var odone = skillStep(e, "boss", "oracle." + oid, dt, p, room);
      if (odone) { e.bossAtk = null; e.mode = "recover"; e.t = 0; e.vx = 0; bossSnapGround(e, room); e.bossData.cd = [0.3, 0.24, 0.18][e.phase - 1] || 0.24; }
      return;
    }
    if (e.mode === "recover") { e.t += dt; e.vx = approach(e.vx, 0, 700 * dt); if (e.t >= (e.bossData.cd || 0.24)) { e.mode = "idle"; e.t = 0; } return; }
    bossFace(e, p);
    var dxo = (p.x + p.w / 2) - (e.x + e.w / 2);
    var gapO = Math.abs(dxo);
    e.bossData.blinkT = Math.max(0, (e.bossData.blinkT || 0) - dt);
    e.bossData.dashCd = Math.max(0, (e.bossData.dashCd || 0) - dt);
    var blinkO = function () {
      var sideB = dxo > 0 ? -1 : 1;
      var goal = clamp(p.x + p.w / 2 + sideB * 132 - e.w / 2, 8, room.worldW - 8 - e.w);
      var nx = bossTeleportX(e, room, goal, 300, 84);
      if (nx != null && Math.abs(nx - e.x) > 20) {
        spawnParticles(e.x + e.w / 2, e.y + e.h * 0.5, 14, { color: "#ffe8ff", speed: 150, life: 0.4, gravity: 0 });
        e.x = nx; e.y = (groundAt(room, nx + e.w / 2) == null ? bossGroundY(e, room) : groundAt(room, nx + e.w / 2)) - e.h;
        e.vx = 0; e.vy = 0; e.onGround = true;
        e.bossData.blinkT = 1.6;
        spawnParticles(e.x + e.w / 2, e.y + e.h * 0.5, 16, { color: "#ffe8ff", speed: 170, life: 0.45, gravity: 0 });
      } else e.bossData.blinkT = 0.4;
    };
    if (e.bossData.dashT > 0) {
      e.bossData.dashT -= dt;
      e.vx = 220 * (e.bossData.dashDir || 1);
    } else {
      e.vx = 0;
      if (gapO < 96 && e.bossData.dashCd <= 0) {
        e.bossData.dashT = 0.3; e.bossData.dashDir = dxo >= 0 ? -1 : 1; e.bossData.dashCd = 1.5;
        e.vx = 220 * e.bossData.dashDir;
      } else if ((gapO < 96 || gapO > 165) && e.bossData.blinkT <= 0) blinkO();
    }
    var ox0 = e.x;
    e.x = bossMoveX(e, room, e.x + e.vx * dt);
    if (e.bossData.dashT > 0 && Math.abs(e.x - ox0) < 0.05) { e.bossData.dashT = 0; e.bossData.dashCd = 1.2; }
    bossSnapGround(e, room);
    e.t += dt;
    var wait = [0.42, 0.32, 0.22][e.phase - 1];
    if (e.t >= wait) {
      e.t = 0;
      var seq2 = Object.keys(BOSS_ATTACKS.oracle);
      bossBeginAttack(e, p, seq2[(e.bossData.marks || 0) % seq2.length]);
      e.bossData.marks = ((e.bossData.marks || 0) + 1);
    }
  }
  BOSS_ATTACKS.oracle = {};
  BOSS_ATTACKS.oracle.comet = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.85;
    if (a.tx == null) a.tx = clamp(p.x + p.w / 2, 30, room.worldW - 30);
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; a.starT = 0; a.hitDone = 0; }
    a.starT += dt;
    if (!a.hitDone && a.starT >= 0.35) {
      a.hitDone = 1;
      var ty = groundOr(room, a.tx);
      esCircle(e, p, a.tx, ty - 8, 44, e.dmg + 5, { knock: 190 }, a.tx);
      spawnParticles(a.tx, ty - 5, 28, { color: "#ffe8ff", speed: 210, life: 0.55, gravity: 140 });
      G.shake = Math.max(G.shake, 3);
    }
    return a.starT >= 0.7;
  };
  BOSS_ATTACKS.oracle.cross = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.72;
    if (t < 0.2) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) {
      a.hit = 1;
      var side = p.facing >= 0 ? -1 : 1;
      var pcx = p.x + p.w / 2;
      var nxC = bossTeleportX(e, room, pcx + side * 150 - e.w / 2, 360, 92);
      if (nxC == null) nxC = bossTeleportX(e, room, pcx - side * 150 - e.w / 2, 360, 92);
      if (nxC == null) nxC = e.x;
      spawnParticles(e.x + e.w / 2, e.y + e.h * 0.5, 12, { color: "#ffe8ff", speed: 150, life: 0.35, gravity: 0 });
      e.x = nxC;
      bossSnapGround(e, room);
      e.facing = side > 0 ? -1 : 1;
      a.sx = e.x + e.w / 2; a.sy = e.y + e.h * 0.4; a.cx = pcx;
      spawnParticles(e.x + e.w / 2, e.y + e.h * 0.5, 14, { color: "#ffe8ff", speed: 170, life: 0.4, gravity: 0 });
    }
    if (t < wind) return false;
    var q = clamp((t - wind) / 0.22, 0, 1);
    if (!a.hit2 && q > 0.4) {
      a.hit2 = 1;
      var x0 = Math.min(a.sx, a.cx), x1 = Math.max(a.sx, a.cx);
      var gy = groundOr(room, a.cx);
      esBox(e, p, x0 - 16, gy - 30, x1 - x0 + 32, 28, Math.round(e.dmg * 0.9), { knock: 150 }, a.cx);
      spawnBolt(a.sx, a.sy, a.cx, gy - 14, "#ffe8ff", 0.25);
    }
    return t >= wind + 0.75;
  };
  BOSS_ATTACKS.oracle.eclipse = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.5, rise = 0.35, hover = 0.65, fall = 0.22;
    var baseY = bossGroundY(e, room) - e.h;
    if (t < wind) { e.vx = 0; e.y = baseY; return false; }
    if (!a.hit) { a.hit = 1; a.jumpY0 = baseY; a.volleys = 0; sfx("jump"); }
    var topY = a.jumpY0 - 96;
    if (t < wind + rise) {
      var q = (t - wind) / rise;
      e.y = a.jumpY0 + (topY - a.jumpY0) * Math.sin(q * Math.PI * 0.5);
      return false;
    }
    if (t < wind + rise + hover) {
      e.y = topY;
      var maxV = e.phase >= 3 ? 3 : 2;
      while (a.volleys < maxV && t >= wind + rise + 0.06 + a.volleys * 0.3) {
        a.volleys++;
        var cnt = e.phase >= 3 ? 8 : 6;
        var off = a.volleys * 0.35;
        var cx0 = e.x + e.w / 2, cy0 = e.y + e.h * 0.5;
        for (var i = 0; i < cnt; i++) {
          var an = off + i * TAU / cnt;
          G.run.projectiles.push({
            friendly: false, kind: "orb", x: cx0 + Math.cos(an) * 16, y: cy0 + Math.sin(an) * 12,
            vx: Math.cos(an) * 150, vy: Math.sin(an) * 150,
            dmg: Math.round(e.dmg * 0.55), life: 2.8, color: "#ffe8ff", r: 4.5
          });
        }
        spawnParticles(cx0, cy0, 10, { color: "#ffe8ff", speed: 120, life: 0.3, gravity: 0 });
      }
      return false;
    }
    var landTop = groundOr(room, e.x + e.w / 2);
    var landY = landTop - e.h;
    var f = clamp((t - wind - rise - hover) / fall, 0, 1);
    e.y = topY + (landY - topY) * f;
    if (f < 1) return false;
    e.y = landY;
    if (!a.hit3) {
      a.hit3 = 1; a.landY = landTop;
      var lx = e.x + e.w / 2;
      esCircle(e, p, lx, landTop - 8, 40, Math.round(e.dmg * 0.8), { knock: 180 }, lx);
      spawnParticles(lx, landTop - 4, 18, { color: "#ffe8ff", speed: 180, life: 0.45, gravity: 150 });
      G.shake = Math.max(G.shake, 2.6); sfx("slam");
    }
    return t >= wind + rise + hover + fall + 0.25;
  };
  /* 连环坠星：锁定玩家位置，左右错开依次落下 3/4 颗小星 */
  BOSS_ATTACKS.oracle.startrail = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.6, gap = 0.22, fallT = 0.28;
    if (!a.cx) a.cx = clamp(p.x + p.w / 2, 60, room.worldW - 60);
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    var count = e.phase >= 3 ? 4 : 3;
    for (var i = 0; i < count; i++) {
      var tx = clamp(a.cx + (i - (count - 1) / 2) * 46, 30, room.worldW - 30);
      var hitAt = wind + i * gap + fallT;
      if (t >= hitAt && !a["h" + i]) {
        a["h" + i] = 1;
        var ty = groundOr(room, tx);
        esCircle(e, p, tx, ty - 8, 32, Math.round(e.dmg * 0.7), { knock: 160 }, tx);
        spawnParticles(tx, ty - 5, 14, { color: "#ffe8ff", speed: 160, life: 0.4, gravity: 140 });
      }
    }
    return t >= wind + (count - 1) * gap + fallT + 0.25;
  };
  /* 时滞领域：在玩家脚下展开静滞星阵，场内玩家移动变慢（无直接伤害） */
  BOSS_ATTACKS.oracle.timeslow = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.65, dur = 2.2;
    if (a.fx == null) { a.fx = clamp(p.x + p.w / 2, 70, room.worldW - 70); a.fy = groundOr(room, a.fx); }
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (t < wind + dur) {
      e.vx = 0; bossSnapGround(e, room);
      if (Math.abs((p.x + p.w / 2) - a.fx) < 82 && Math.abs((p.y + p.h) - a.fy) < 70) {
        p.stickyT = Math.max(p.stickyT || 0, 0.25);
      }
      return false;
    }
    return t >= wind + dur + 0.25;
  };
  /* 星笼：在玩家四周锚定四角星，收束成矩形光框（框线伤害、框内安全） */
  BOSS_ATTACKS.oracle.starcage = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.7;
    if (!a.init) {
      a.init = 1;
      a.cx = clamp(p.x + p.w / 2, 90, room.worldW - 90);
      a.cy = groundOr(room, a.cx) - 42;
      a.hw = 58; a.hh = 42;
    }
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit && t >= wind + 0.22) {
      a.hit = 1;
      var x0 = a.cx - a.hw, x1 = a.cx + a.hw, y0 = a.cy - a.hh, y1 = a.cy + a.hh;
      var hitP = overlap(x0 - 5, y0 - 5, x1 - x0 + 10, 10, p.x, p.y, p.w, p.h) ||
        overlap(x0 - 5, y1 - 5, x1 - x0 + 10, 10, p.x, p.y, p.w, p.h) ||
        overlap(x0 - 5, y0, 10, y1 - y0 + 5, p.x, p.y, p.w, p.h) ||
        overlap(x1 - 5, y0, 10, y1 - y0 + 5, p.x, p.y, p.w, p.h);
      if (hitP) esHurt(e, Math.round(e.dmg * 0.8), { knock: 150 }, a.cx);
      G.shake = Math.max(G.shake, 2.2);
    }
    return t >= wind + 0.62;
  };
  /* 瞬影十字斩：闪现两侧各斩一次，第一斩贴地横扫、第二斩原地竖劈，形成十字 */
  BOSS_ATTACKS.oracle.blinkstrike = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.55, gap = 0.38;
    if (!a.init) { a.init = 1; a.xs = clamp(p.x + p.w / 2, 40, room.worldW - 40); }
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.b1 && t >= wind - 0.1) {
      a.b1 = 1;
      var nx1 = bossTeleportX(e, room, a.xs - 210 - e.w / 2, 360, 92);
      if (nx1 != null) e.x = nx1;
      bossSnapGround(e, room);
    }
    if (!a.b2 && t >= wind + gap - 0.15) {
      a.b2 = 1;
      var nx2 = bossTeleportX(e, room, a.xs + 210 - e.w / 2, 360, 92);
      if (nx2 != null) e.x = nx2;
      bossSnapGround(e, room);
    }
    var gy = groundOr(room, a.xs);
    if (!a.h1 && t >= wind) {
      a.h1 = 1;
      esBox(e, p, a.xs - 150, gy - 30, 300, 28, Math.round(e.dmg * 0.8), { knock: 170 }, a.xs);
      spawnBolt(a.xs - 150, gy - 16, a.xs + 150, gy - 16, "#ffe8ff", 0.22);
    }
    if (!a.h2 && t >= wind + gap) {
      a.h2 = 1;
      esBox(e, p, a.xs - 14, gy - 120, 28, 120, Math.round(e.dmg * 0.8), { knock: 170 }, a.xs);
      spawnBolt(a.xs, gy - 120, a.xs, gy, "#ffe8ff", 0.22);
    }
    return t >= wind + gap + 0.35;
  };

  /* 光速冲刺：闪现到场地一侧后高速横穿，附带贴身斩击（参考资料包 BS035/BS040 Lightspeed） */
  BOSS_ATTACKS.oracle.lightspeed = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.55;
    if (t < 0.2) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) {
      a.hit = 1;
      var pcx = p.x + p.w / 2;
      var startLeft = (e.x + e.w / 2) > room.worldW / 2;
      var goal = startLeft ? clamp(pcx - 260, 8, room.worldW - 8 - e.w) : clamp(pcx + 260, 8, room.worldW - 8 - e.w);
      var nx = bossTeleportX(e, room, goal, 420, 100);
      if (nx == null) nx = e.x;
      spawnParticles(e.x + e.w / 2, e.y + e.h * 0.5, 12, { color: "#ffe8ff", speed: 150, life: 0.35, gravity: 0 });
      e.x = nx; bossSnapGround(e, room);
      a.dir = pcx >= e.x + e.w / 2 ? 1 : -1;
      spawnParticles(e.x + e.w / 2, e.y + e.h * 0.5, 14, { color: "#ffe8ff", speed: 170, life: 0.4, gravity: 0 });
    }
    if (t >= wind) {
      e.vx = a.dir * 620;
      e.x = bossMoveX(e, room, e.x + e.vx * dt);
      bossSnapGround(e, room);
      if (!a.hit2 && esBox(e, p, e.x - 4, e.y + e.h * 0.1, e.w + 8, e.h * 0.75, Math.round(e.dmg * 0.9), { knock: 190 }, e.x + e.w / 2)) a.hit2 = 1;
      return t >= wind + 0.55;
    }
    e.vx = 0; bossSnapGround(e, room);
    return false;
  };
  BOSS_ATTACKS.oracle.hookslash = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.5;
    bossFace(e, p);
    if (a.pcx == null) a.pcx = clamp(p.x + p.w / 2, 20, room.worldW - 20);
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; a.pullT = Math.abs((p.x + p.w / 2) - (e.x + e.w / 2)) <= 320 ? 0.3 : 0; }
    if (a.pullT > 0) {
      a.pullT -= dt;
      var want = e.x + e.w / 2 + e.facing * (e.w * 0.5 + 18);
      p.x = approach(p.x, want - p.w / 2, 520 * dt); p.vx = 0;
      return false;
    }
    if (!a.hit2) {
      a.hit2 = 1;
      var gy = bossGroundY(e, room);
      esBox(e, p, e.x + e.w / 2 + e.facing * (e.w * 0.5 + 20) - 44, gy - e.h * 0.62, 88, e.h * 0.62, e.dmg, { knock: 180 }, e.x + e.w / 2);
    }
    return t >= wind + 0.3 + 0.55;
  };
  BOSS_ATTACKS.oracle.shurikenfan = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.45;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    var n = e.phase >= 3 ? 7 : 5;
    while ((a.n || 0) < n && t >= wind + (a.n || 0) * 0.11) {
      var i = a.n || 0; a.n = i + 1;
      var cx = e.x + e.w / 2, cy = e.y + e.h * 0.42;
      var base = Math.atan2((p.y + p.h / 2) - cy, (p.x + p.w / 2) - cx) + (i % 2 ? 0.12 : -0.12);
      G.run.projectiles.push({ friendly: false, kind: "orb", x: cx + Math.cos(base) * 12, y: cy + Math.sin(base) * 8, vx: Math.cos(base) * 260, vy: Math.sin(base) * 260, dmg: Math.round(e.dmg * 0.5), life: 2.0, color: "#ffe8ff", r: 3.2 });
    }
    return t >= wind + n * 0.11 + 0.4;
  };
  BOSS_ATTACKS.oracle.shurikenshield = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.55, hold = 1.1;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (t < wind + hold) {
      e.vx = 0; bossSnapGround(e, room);
      var cx = e.x + e.w / 2, cy = e.y + e.h * 0.5;
      a.ang = (a.ang || 0) + dt * 4.2; a.cd = Math.max(0, (a.cd || 0) - dt);
      if (a.cd <= 0) {
        var px = p.x + p.w / 2, py = p.y + p.h / 2;
        var d = Math.hypot(px - cx, py - cy);
        if (d > 34 && d < 58) { a.cd = 0.45; esHurt(e, Math.round(e.dmg * 0.6), { knock: 110 }, cx); }
      }
      return false;
    }
    if (!a.rel) {
      a.rel = 1;
      var cx2 = e.x + e.w / 2, cy2 = e.y + e.h * 0.5;
      for (var i = 0; i < 6; i++) {
        var an = (a.ang || 0) + i * TAU / 6;
        G.run.projectiles.push({ friendly: false, kind: "orb", x: cx2 + Math.cos(an) * 40, y: cy2 + Math.sin(an) * 28, vx: Math.cos(an) * 200, vy: Math.sin(an) * 200, dmg: Math.round(e.dmg * 0.55), life: 2.4, color: "#ffe8ff", r: 3.5 });
      }
      sfx("orb");
    }
    return t >= wind + hold + 0.45;
  };
  BOSS_ATTACKS.oracle.swordrain = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.55;
    if (a.sw == null) {
      var n = e.phase >= 3 ? 7 : 5; a.sw = []; a.sd = [];
      var pc = p.x + p.w / 2;
      for (var i = 0; i < n; i++) {
        var rx = i < 2 ? pc + (i ? 46 : -46) : 50 + unit(i, 91 + (room.stage || 0) * 7) * (room.worldW - 100);
        a.sw.push(clamp(rx, 26, room.worldW - 26));
      }
    }
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    for (var j = 0; j < a.sw.length; j++) {
      if (!a.sd[j] && t >= wind + j * 0.16) {
        a.sd[j] = 1;
        var x = a.sw[j], gy = groundOr(room, x);
        esCircle(e, p, x, gy - 8, 26, Math.round(e.dmg * 0.65), { knock: 150 }, x);
        spawnParticles(x, gy - 5, 12, { color: "#ffe8ff", speed: 150, life: 0.35, gravity: 130 });
      }
    }
    return t >= wind + (a.sw.length - 1) * 0.16 + 0.32;
  };
  BOSS_ATTACKS.oracle.multislash = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.4, stepT = 0.16;
    bossFace(e, p);
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    var idx = Math.floor((t - wind) / stepT);
    if (idx < 3) {
      if (a.step !== idx) { a.step = idx; bossFace(e, p); a.hitS = 0; }
      e.vx = e.facing * 300;
      e.x = bossMoveX(e, room, e.x + e.vx * dt); bossSnapGround(e, room);
      var gy = bossGroundY(e, room);
      if (!a.hitS && esBox(e, p, e.x + e.w / 2 + e.facing * (e.w * 0.5 + 6) - 34, gy - e.h * 0.66, 68, e.h * 0.66, Math.round(e.dmg * 0.7), { knock: 150 }, e.x + e.w / 2)) a.hitS = 1;
      return false;
    }
    e.vx = 0; bossSnapGround(e, room);
    return t >= wind + 3 * stepT + 0.28;
  };
  BOSS_ATTACKS.oracle.mirrorlance = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.55;
    bossFace(e, p);
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) {
      a.hit = 1;
      var gy = bossGroundY(e, room);
      var x0 = e.facing > 0 ? e.x + e.w / 2 : e.x + e.w / 2 - 300;
      esBox(e, p, x0, gy - e.h * 0.52 - 8, 300, 16, Math.round(e.dmg * 0.85), { knock: 160 }, e.x + e.w / 2);
      sfx("shoot");
    }
    return t >= wind + 0.45;
  };
  /* ---- 3. 深渊织母：横潮、延迟孵化、跃落泥潭、突刺、毒雾弹、触手旋扫、双向夹潮 共 7 招；慢速产卵/毒/水压迫 ---- */
  function updateBossMother(e, dt, p, room) {
    if (bossStunPhase(e, dt, p, room) || bossPhaseCommon(e, dt)) return;
    if (e.mode === "intro") { e.t += dt; if (e.t >= 1.2) { e.mode = "idle"; e.t = 0; } return; }
    if (e.bossAtk) {
      var ma = BOSS_ATTACKS.mother;
      e.bossAtk.t += dt;
      var mid = e.bossAtk.id;
      var mdone = skillStep(e, "boss", "mother." + mid, dt, p, room);
      if (mdone) { e.bossAtk = null; e.mode = "recover"; e.t = 0; e.vx = 0; bossSnapGround(e, room); e.bossData.cd = [0.45, 0.36, 0.28][e.phase - 1] || 0.36; }
      return;
    }
    if (e.mode === "recover") { e.t += dt; e.vx = approach(e.vx, 0, 700 * dt); if (e.t >= (e.bossData.cd || 0.36)) { e.mode = "idle"; e.t = 0; } return; }
    bossFace(e, p);
    var dxm = (p.x + p.w / 2) - (e.x + e.w / 2);
    e.bossData.stepCd = Math.max(0, (e.bossData.stepCd || 0) - dt);
    if (e.bossData.stepT > 0) {
      e.bossData.stepT -= dt;
      e.vx = approach(e.vx, (e.bossData.stepDir || 1) * 160, 900 * dt);
    } else if (Math.abs(dxm) < 62 && e.bossData.stepCd <= 0) {
      e.bossData.stepT = 0.28; e.bossData.stepDir = dxm >= 0 ? -1 : 1; e.bossData.stepCd = 1.8;
      e.vx = (e.bossData.stepDir || 1) * 160;
    } else {
      e.vx = approach(e.vx, Math.abs(dxm) > 108 ? Math.sign(dxm) * (74 + e.phase * 8) : 0, 260 * dt);
    }
    e.x = bossMoveX(e, room, e.x + e.vx * dt);
    bossSnapGround(e, room);
    e.t += dt;
    var wait = [0.7, 0.55, 0.42][e.phase - 1];
    if (e.t >= wait) {
      e.t = 0;
      var seq3 = Object.keys(BOSS_ATTACKS.mother);
      bossBeginAttack(e, p, seq3[(e.bossData.attacks || 0) % seq3.length]);
    }
  }
  BOSS_ATTACKS.mother = {};
  BOSS_ATTACKS.mother.tide = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.72;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; a.wave = 1; a.dir = e.facing; a.wx = e.dir > 0 ? e.x - 40 : e.x + e.w + 40; a.hitDone = 0; }
    a.wx += a.dir * 280 * dt;
    var wy = groundOr(room, a.wx);
    if (!a.hitDone && Math.abs((p.x + p.w / 2) - a.wx) < 24 && p.y + p.h > wy - 34 && p.y + p.h < wy + 34) { a.hitDone = 1; esHurt(e, e.dmg + 2, { knock: 180 }, a.wx); }
    if (a.wx < -60 || a.wx > room.worldW + 60) a.wave = 0;
    return t >= wind + 1.5;
  };
  BOSS_ATTACKS.mother.brood = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.7;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; a.eggs = []; a.n = 0; a.count = e.phase >= 3 ? 3 : (e.phase === 2 ? 2 : 1); }
    while (a.n < a.count && t >= wind + 0.12 + a.n * 0.2) {
      a.n++;
      var mx = groundFlatX(room, clamp(p.x + p.w / 2 + (a.n - (a.count + 1) / 2) * 64, 24, room.worldW - 30), 28);
      a.eggs.push({ x: mx, t: 0.75, hatched: false });
      spawnParticles(mx, groundOr(room, mx) - 8, 10, { color: "#ff8fb8", speed: 100, life: 0.4, gravity: 0 });
    }
    for (var i = 0; i < a.eggs.length; i++) {
      var egg = a.eggs[i];
      if (egg.hatched) continue;
      egg.t -= dt;
      if (egg.t <= 0) {
        egg.hatched = true;
        var who = (i + 1) % 2 ? "mireeel" : "sporeling";
        var mw = (ENEMY_BASE[who] && ENEMY_BASE[who].w) || 14;
        var ex = groundFlatX(room, egg.x, mw + 12);
        if (room.enemies.length < 14) {
          var m = makeEnemy(who, ex - mw / 2, Math.max(1, (G.run && G.run.stage) || 15), false);
          m.y = groundOr(room, ex) - m.h; m.invuln = 0.6; m.minion = true; room.enemies.push(m);
        }
        spawnParticles(egg.x, groundOr(room, egg.x) - 10, 14, { color: "#ff8fb8", speed: 120, life: 0.45, gravity: 60 });
      }
    }
    return t >= wind + 0.85 + a.count * 0.2 + 0.2;
  };
  BOSS_ATTACKS.mother.crush = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.55, rise = 0.5, fall = 0.22;
    var baseY = bossGroundY(e, room) - e.h;
    if (a.tx == null) {
      var rawM = clamp(p.x + p.w / 2 - e.w / 2, 8, room.worldW - 8 - e.w);
      var reachM = e.x + clamp(rawM - e.x, -260, 260);
      var safeM = bossLandX(room, reachM, e.w, 80);
      a.tx = safeM == null ? e.x : safeM;
      a.x0 = e.x;
    }
    if (t < wind) { e.vx = 0; e.y = baseY; return false; }
    if (!a.hit) { a.hit = 1; a.jumpY0 = baseY; sfx("jump"); }
    var landTop = groundAt(room, a.tx + e.w / 2);
    if (landTop == null) { a.tx = e.x; landTop = bossGroundY(e, room); }
    if (t < wind + rise) {
      var q = (t - wind) / rise;
      e.y = a.jumpY0 - Math.sin(q * Math.PI * 0.5) * 96;
      e.x = clamp(a.x0 + (a.tx - a.x0) * q, 8, room.worldW - 8 - e.w);
      return false;
    }
    if (!a.hit2) { a.hit2 = 1; e.x = a.tx; e.vx = 0; }
    var f = clamp((t - wind - rise) / fall, 0, 1);
    var landY = landTop - e.h;
    e.y = (a.jumpY0 - 96) + (landY - (a.jumpY0 - 96)) * f;
    if (f < 1) return false;
    e.y = landY;
    if (!a.hit3) {
      a.hit3 = 1; a.landY = landTop;
      var lx = e.x + e.w / 2;
      esCircle(e, p, lx, landTop - 8, 50, e.dmg + 2, { knock: 200 }, lx);
      room.zones.push({ x: lx, r: 56, dmg: Math.max(2, Math.round(e.dmg * 0.25)), t: 2.2, maxT: 2.2, tick: 0, color: "#ff8fb8", hazard: true, y: landTop });
      spawnParticles(lx, landTop - 4, 24, { color: "#ff8fb8", speed: 200, life: 0.5, gravity: 230 });
      G.shake = Math.max(G.shake, 3.6); sfx("slam");
    }
    return t >= wind + rise + fall + 0.34;
  };
  /* 黏液突刺：短蓄力后高速前冲一段，前端长条判定，命中附加黏足减速 */
  BOSS_ATTACKS.mother.lunge = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.5;
    bossFace(e, p);
    if (t < wind) { e.vx = approach(e.vx, 0, 900 * dt); bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; e.vx = e.facing * 480; a.ax = e.x; }
    e.x = bossMoveX(e, room, e.x + e.vx * dt);
    bossSnapGround(e, room);
    var gy = bossGroundY(e, room);
    if (!a.hit2) {
      var fx = e.facing > 0 ? e.x + e.w - 6 : e.x - 150;
      if (esBox(e, p, fx, gy - 44, 144, 30, e.dmg + 2, { knock: 190 }, e.x + e.w / 2)) {
        a.hit2 = 1; p.stickyT = Math.max(p.stickyT || 0, 1.1);
      }
    }
    if (t >= wind + 0.3 || (a.ax != null && Math.abs(e.x - a.ax) < 2 && t >= wind + 0.15)) { e.vx = 0; return true; }
    return false;
  };
  /* 毒雾弹：抛射酸液弹落到锁定位置，砸出毒雾区域 */
  BOSS_ATTACKS.mother.poisoncloud = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.6, flight = 0.65;
    if (a.tx == null) { a.tx = clamp(p.x + p.w / 2, 40, room.worldW - 40); a.sx = e.x + e.w / 2; a.sy = e.y + e.h * 0.35; a.ty = groundOr(room, a.tx); }
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; sfx("shoot"); }
    if (!a.hit2 && t >= wind + flight) {
      a.hit2 = 1;
      var ty = a.ty;
      esCircle(e, p, a.tx, ty - 8, 32, Math.round(e.dmg * 0.5), { knock: 120 }, a.tx);
      room.zones.push({ x: a.tx, r: 48, dmg: Math.max(2, Math.round(e.dmg * 0.22)), t: 2.6, maxT: 2.6, tick: 0, color: "#b6ff7a", hazard: true, y: ty });
      spawnParticles(a.tx, ty - 6, 18, { color: "#b6ff7a", speed: 140, life: 0.5, gravity: 60 });
    }
    return t >= wind + flight + 0.3;
  };
  /* 触手旋扫：短暂蜷缩后 360° 近身横扫（半径 82，高击退），需拉开或翻滚穿帧 */
  BOSS_ATTACKS.mother.tentacle = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.55;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    var gy = bossGroundY(e, room);
    if (!a.hit) { a.hit = 1; sfx("slam"); G.shake = Math.max(G.shake, 2.8); esCircle(e, p, e.x + e.w / 2, gy - 14, 82, e.dmg + 2, { knock: 230 }, e.x + e.w / 2); spawnParticles(e.x + e.w / 2, gy - 10, 22, { color: "#ff8fb8", speed: 200, life: 0.45, gravity: 120 }); }
    return t >= wind + 0.4;
  };
  /* 双向夹潮：左右两侧同时推出两道潮浪向中间夹击 */
  BOSS_ATTACKS.mother.crosswave = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.75;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; a.wl = -30; a.wr = room.worldW + 30; a.hl = 0; a.hr = 0; }
    a.wl += 230 * dt; a.wr -= 230 * dt;
    var wy1 = groundOr(room, a.wl), wy2 = groundOr(room, a.wr);
    if (!a.hl && Math.abs((p.x + p.w / 2) - a.wl) < 22 && p.y + p.h > wy1 - 34 && p.y + p.h < wy1 + 34) { a.hl = 1; esHurt(e, e.dmg + 2, { knock: 180 }, a.wl); }
    if (!a.hr && Math.abs((p.x + p.w / 2) - a.wr) < 22 && p.y + p.h > wy2 - 34 && p.y + p.h < wy2 + 34) { a.hr = 1; esHurt(e, e.dmg + 2, { knock: 180 }, a.wr); }
    return t >= wind + 1.55;
  };

  /* 下击刺：向前跃起后垂直下刺，落点窄覆盖面（参考资料包 BS097 Down-Strike / BS099 Dashing-Strike） */
  BOSS_ATTACKS.mother.downstrike = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.45, rise = 0.26, fall = 0.14;
    var baseY = bossGroundY(e, room) - e.h;
    if (a.tx == null) {
      var raw = clamp(p.x + p.w / 2 - e.w / 2, 8, room.worldW - 8 - e.w);
      var reach = e.x + clamp(raw - e.x, -190, 190);
      var safe = bossLandX(room, reach, e.w, 80);
      a.tx = safe == null ? e.x : safe;
      a.x0 = e.x; a.jumpY0 = baseY;
    }
    bossFace(e, p);
    if (t < wind) { e.vx = 0; e.y = baseY; return false; }
    if (t < wind + rise) {
      var q = (t - wind) / rise;
      e.y = a.jumpY0 - Math.sin(q * Math.PI * 0.5) * 64;
      e.x = clamp(a.x0 + (a.tx - a.x0) * q, 8, room.worldW - 8 - e.w);
      return false;
    }
    if (!a.hit) { a.hit = 1; e.x = a.tx; e.vx = 0; a.landTop = bossGroundY(e, room); }
    if (t < wind + rise + fall) {
      var f = (t - wind - rise) / fall;
      e.y = (a.jumpY0 - 64) + (a.landTop - e.h - (a.jumpY0 - 64)) * f;
      return false;
    }
    e.y = a.landTop - e.h;
    if (!a.hit2) {
      a.hit2 = 1;
      var lx = e.x + e.w / 2;
      esBox(e, p, lx - 20, a.landTop - e.h * 0.95, 40, e.h * 0.95, e.dmg + 2, { knock: 210 }, lx);
      spawnParticles(lx, a.landTop - 4, 16, { color: "#ff8fb8", speed: 180, life: 0.4, gravity: 180 });
      G.shake = Math.max(G.shake, 2.6);
    }
    return t >= wind + rise + fall + 0.24;
  };
  BOSS_ATTACKS.mother.firewave = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.65;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; a.dir = e.facing; a.wx = a.dir > 0 ? e.x - 30 : e.x + e.w + 30; a.ht = 0; }
    a.wx += a.dir * 250 * dt;
    var wy = groundOr(room, a.wx);
    if (Math.abs((p.x + p.w / 2) - a.wx) < 24 && p.y + p.h > wy - 32 && p.y + p.h < wy + 32) esHurt(e, e.dmg + 1, { knock: 170 }, a.wx);
    a.ht -= dt;
    if (a.ht <= 0) {
      a.ht = 0.24;
      room.zones.push({ x: clamp(a.wx, 14, room.worldW - 14), r: 24, dmg: Math.max(2, Math.round(e.dmg * 0.2)), t: 1.0, maxT: 1.0, tick: 0, color: "#ff9c4a", hazard: true, y: wy });
    }
    return t >= wind + 1.5;
  };
  BOSS_ATTACKS.mother.fireaura = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.55;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) {
      a.hit = 1;
      var gy = bossGroundY(e, room), cx = e.x + e.w / 2;
      esCircle(e, p, cx, gy - 10, 82, e.dmg + 1, { knock: 180 }, cx);
      room.zones.push({ x: cx, r: 70, dmg: Math.max(2, Math.round(e.dmg * 0.25)), t: 1.1, maxT: 1.1, tick: 0, color: "#ff9c4a", hazard: true, y: gy });
      spawnParticles(cx, gy - 8, 18, { color: "#ff9c4a", speed: 160, life: 0.4, gravity: 60 });
    }
    return t >= wind + 1.3;
  };
  BOSS_ATTACKS.mother.grabthrow = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.55;
    bossFace(e, p);
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) {
      a.hit = 1;
      var gy = bossGroundY(e, room);
      var fx = e.facing > 0 ? e.x + e.w - 4 : e.x - 104;
      var grabbed = esBox(e, p, fx, gy - e.h * 0.7, 108, e.h * 0.7, e.dmg + 2, { knock: 340 }, e.x + e.w / 2);
      if (grabbed) p.vy = Math.min(p.vy, -240);
    }
    return t >= wind + 0.55;
  };
  BOSS_ATTACKS.mother.realityslash = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.55;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (a.sl == null) a.sl = [0, 0, 0];
    for (var i = 0; i < 3; i++) {
      if (!a.sl[i] && t >= wind + i * 0.26) {
        a.sl[i] = 1;
        var gy = groundOr(room, p.x + p.w / 2);
        var top = i === 1 ? gy - 66 : gy - 30;
        esBox(e, p, 0, top, room.worldW, 26, Math.round(e.dmg * 0.8), { knock: 170 }, p.x + p.w / 2);
        G.shake = Math.max(G.shake, 2.4);
      }
    }
    return t >= wind + 2 * 0.26 + 0.35;
  };
  BOSS_ATTACKS.mother.acidspray = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.5;
    bossFace(e, p);
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) {
      a.hit = 1;
      var cx = e.x + e.w / 2, cy = e.y + e.h * 0.35;
      for (var i = 0; i < 5; i++) {
        var an = -0.62 + i * 0.16;
        var sp = 250 + i * 12;
        G.run.projectiles.push({ friendly: false, kind: "orb", x: cx + e.facing * 10, y: cy, vx: Math.cos(an) * sp * e.facing, vy: Math.sin(an) * sp, dmg: Math.round(e.dmg * 0.55), life: 2.6, color: "#b6ff7a", r: 4.2, gravity: 230 });
      }
      sfx("shoot");
    }
    return t >= wind + 0.45;
  };
  BOSS_ATTACKS.mother.gluepuddle = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.55;
    if (a.pcx == null) a.pcx = clamp(p.x + p.w / 2, 26, room.worldW - 26);
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.ps) {
      a.ps = [];
      for (var i = 0; i < 3; i++) a.ps.push({ x: clamp(a.pcx + (i - 1) * 62, 26, room.worldW - 26), t: 0.55, done: false });
    }
    for (var j = 0; j < a.ps.length; j++) {
      var pl = a.ps[j];
      if (pl.done) continue;
      pl.t -= dt;
      if (pl.t <= 0) {
        pl.done = true;
        var gy = groundOr(room, pl.x);
        esCircle(e, p, pl.x, gy - 8, 30, Math.round(e.dmg * 0.45), { knock: 120 }, pl.x);
        room.zones.push({ x: pl.x, r: 42, dmg: Math.max(2, Math.round(e.dmg * 0.22)), t: 2.4, maxT: 2.4, tick: 0, color: "#b6ff7a", hazard: true, y: gy });
      }
    }
    return t >= wind + 0.55 + 0.3;
  };
  /* ---- 4. 熔炉巨像：锥形喷火、延迟熔柱、悬停投弹、抛射熔炉炮、过载自爆、重锤横扫、滚轮齿轮 共 7 招；站桩炮台节奏 ---- */
  function updateBossArtificer(e, dt, p, room) {
    if (bossStunPhase(e, dt, p, room) || bossPhaseCommon(e, dt)) return;
    if (e.mode === "intro") { e.t += dt; if (e.t >= 1.05) { e.mode = "idle"; e.t = 0; } return; }
    if (e.bossAtk) {
      var fa = BOSS_ATTACKS.artificer;
      e.bossAtk.t += dt;
      var fid = e.bossAtk.id;
      var fdone = skillStep(e, "boss", "artificer." + fid, dt, p, room);
      if (fdone) {
        e.bossAtk = null; e.mode = "recover"; e.t = 0; e.vx = 0; bossSnapGround(e, room); e.bossData.cd = [0.42, 0.34, 0.26][e.phase - 1] || 0.34;
        e.bossData.heat = Math.min(100, (e.bossData.heat || 0) + 22);
      }
      return;
    }
    if (e.mode === "recover") {
      e.t += dt; e.vx = approach(e.vx, 0, 700 * dt); e.bossData.heat = Math.max(0, (e.bossData.heat || 0) - 10 * dt);
      if (e.t >= (e.bossData.cd || 0.34)) { e.mode = "idle"; e.t = 0; }
      return;
    }
    bossFace(e, p);
    var dxf = (p.x + p.w / 2) - (e.x + e.w / 2);
    e.bossData.stepCd = Math.max(0, (e.bossData.stepCd || 0) - dt);
    if (e.bossData.stepT > 0) {
      e.bossData.stepT -= dt;
      e.vx = approach(e.vx, (e.bossData.stepDir || 1) * 150, 900 * dt);
    } else if (Math.abs(dxf) < 66 && e.bossData.stepCd <= 0) {
      e.bossData.stepT = 0.3; e.bossData.stepDir = dxf >= 0 ? -1 : 1; e.bossData.stepCd = 2.0;
      e.vx = (e.bossData.stepDir || 1) * 150;
    } else {
      e.vx = approach(e.vx, Math.abs(dxf) > 118 ? Math.sign(dxf) * (68 + e.phase * 8) : 0, 220 * dt);
    }
    e.x = bossMoveX(e, room, e.x + e.vx * dt);
    bossSnapGround(e, room);
    e.t += dt;
    var wait = [0.6, 0.48, 0.36][e.phase - 1];
    if (e.t >= wait) {
      e.t = 0;
      var seq4 = Object.keys(BOSS_ATTACKS.artificer);
      bossBeginAttack(e, p, seq4[(e.bossData.attacks || 0) % seq4.length]);
    }
  }
  BOSS_ATTACKS.artificer = {};
  BOSS_ATTACKS.artificer.breach = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.8, fire = 0.85;
    bossFace(e, p);
    if (t < wind) { e.vx = approach(e.vx, 0, 900 * dt); bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; sfx("shoot"); }
    if (t < wind + fire) {
      var gy = bossGroundY(e, room);
      var cx = e.x + e.w / 2, cy = gy - e.h * 0.42;
      var px = p.x + p.w / 2, py = p.y + p.h / 2;
      var dx2 = px - cx, dy2 = py - cy;
      var d2 = Math.hypot(dx2, dy2);
      if (!a.hit2 && d2 < 135 + 8 && Math.sign(dx2 || e.facing) === e.facing) {
        var ang = Math.abs(Math.atan2(dy2, Math.abs(dx2) || 0.001));
        if (ang < 0.34) { a.hit2 = 1; esHurt(e, e.dmg + 2, { knock: 150 }, cx); }
      }
      return false;
    }
    return t >= wind + fire + 0.25;
  };
  BOSS_ATTACKS.artificer.pillars = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.72, gap = 0.26;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; a.px = []; a.px.push(clamp(p.x + p.w / 2, 30, room.worldW - 30)); a.n = 0; a.count = e.phase >= 3 ? 4 : (e.phase === 2 ? 3 : 2); }
    if (a.n < a.count && t >= wind + a.n * gap) {
      a.n++;
      if (a.n > 1) a.px.push(clamp(a.px[a.px.length - 1] + (a.n % 2 ? 46 : -40), 30, room.worldW - 30));
      a["pt" + a.n] = 0.24;
    }
    for (var i = 1; i <= a.n; i++) {
      if (a["pt" + i] > 0) {
        a["pt" + i] -= dt;
        var pgy = groundOr(room, a.px[i - 1]);
        if (a["pt" + i] <= 0 && !a["ph" + i]) { a["ph" + i] = 1; esCircle(e, p, a.px[i - 1], pgy - 8, 26, Math.round(e.dmg * 0.72), { knock: 140 }, a.px[i - 1]); }
      }
    }
    return t >= wind + a.count * gap + 0.45;
  };
  BOSS_ATTACKS.artificer.jetdive = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.55, rise = 0.42, hover = 0.85, fall = 0.22;
    var baseY = bossGroundY(e, room) - e.h;
    if (a.tx == null) {
      var rawJ = clamp(p.x + p.w / 2 - e.w / 2, 8, room.worldW - 8 - e.w);
      var goalJ = e.x + clamp(rawJ - e.x, -190, 190);
      var safeJ = bossLandX(room, goalJ, e.w, 80);
      a.tx = safeJ == null ? e.x : safeJ;
    }
    if (t < wind) { e.vx = 0; e.y = baseY; return false; }
    if (!a.hit) { a.hit = 1; a.jumpY0 = baseY; a.x0 = e.x; a.bombs = []; a.dropped = 0; a.hoverY = baseY - 96; sfx("jump"); }
    if (t < wind + rise) {
      var q = (t - wind) / rise;
      e.y = a.jumpY0 + (a.hoverY - a.jumpY0) * Math.sin(q * Math.PI * 0.5);
      e.x = clamp(a.x0 + (a.tx - a.x0) * q, 8, room.worldW - 8 - e.w);
      return false;
    }
    if (t < wind + rise + hover) {
      e.y = a.hoverY;
      var wantX = clamp(p.x + p.w / 2 - e.w / 2, 8, room.worldW - 8 - e.w);
      var cur = e.x;
      var nx = clamp(approach(cur, wantX, 150 * dt), Math.max(8, a.x0 - 260), Math.min(room.worldW - 8 - e.w, a.x0 + 260));
      var cg = groundAt(room, cur + e.w / 2), ng = groundAt(room, nx + e.w / 2);
      if (ng != null && (cg == null || Math.abs(ng - cg) <= 24)) e.x = nx;
      var maxB = e.phase >= 3 ? 4 : e.phase === 2 ? 3 : 2;
      if (a.dropped < maxB && t >= wind + rise + 0.08 + a.dropped * 0.2) {
        a.dropped++;
        var bx = clamp(p.x + p.w / 2, 24, room.worldW - 24);
        a.bombs.push({ x: bx, y: groundOr(room, bx), t: 0.45, done: false });
        spawnParticles(bx, groundOr(room, bx) - 6, 6, { color: "#ffc05a", speed: 60, life: 0.3, gravity: -30 });
      }
      for (var bi = 0; bi < a.bombs.length; bi++) {
        var bm = a.bombs[bi];
        if (bm.done) continue;
        bm.t -= dt;
        if (bm.t <= 0) {
          bm.done = true;
          esCircle(e, p, bm.x, bm.y - 8, 30, Math.round(e.dmg * 0.7), { knock: 140 }, bm.x);
          spawnParticles(bm.x, bm.y - 4, 14, { color: "#ff9c74", speed: 160, life: 0.4, gravity: 200 });
        }
      }
      return false;
    }
    if (!a.hit2) { a.hit2 = 1; a.lx = e.x; }
    var landTop = groundAt(room, e.x + e.w / 2);
    if (landTop == null) {
      var safeL = bossLandX(room, e.x, e.w, 80);
      if (safeL != null) e.x = safeL;
      landTop = groundAt(room, e.x + e.w / 2);
      if (landTop == null) landTop = bossGroundY(e, room);
    }
    var landY = landTop - e.h;
    var f = clamp((t - wind - rise - hover) / fall, 0, 1);
    e.y = a.hoverY + (landY - a.hoverY) * f;
    if (f < 1) return false;
    e.y = landY;
    if (!a.hit3) {
      a.hit3 = 1; a.landY = landTop;
      var lx = e.x + e.w / 2;
      esCircle(e, p, lx, landTop - 8, 44, Math.round(e.dmg * 0.8), { knock: 200 }, lx);
      spawnParticles(lx, landTop - 4, 20, { color: "#ff9c74", speed: 200, life: 0.45, gravity: 230 });
      G.shake = Math.max(G.shake, 3.2); sfx("slam");
    }
    return t >= wind + rise + hover + fall + 0.25;
  };
  /* 熔炉炮：抬炮锁定玩家位置，抛射铁球落地爆炸（46 半径） */
  BOSS_ATTACKS.artificer.cannon = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.7, flight = 0.6;
    bossFace(e, p);
    if (a.tx == null) { a.tx = clamp(p.x + p.w / 2, 40, room.worldW - 40); a.sx = e.x + e.w / 2; a.sy = e.y + e.h * 0.35; a.ty = groundOr(room, a.tx); }
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; a.rec = 0.16; e.vx = -e.facing * 260; sfx("shoot"); }
    if (a.rec > 0) {
      a.rec -= dt;
      e.x = bossMoveX(e, room, e.x + e.vx * dt);
      bossSnapGround(e, room);
      if (a.rec <= 0) e.vx = 0;
    }
    if (!a.hit2 && t >= wind + flight) {
      a.hit2 = 1;
      esCircle(e, p, a.tx, a.ty - 8, 46, e.dmg + 3, { knock: 190 }, a.tx);
      spawnParticles(a.tx, a.ty - 4, 22, { color: "#ff9c74", speed: 200, life: 0.45, gravity: 180 });
      G.shake = Math.max(G.shake, 3);
    }
    return t >= wind + flight + 0.3;
  };
  /* 过载自爆：原地蓄热 1s（84 半径预警圈），随后以自身为中心的强力爆发 */
  BOSS_ATTACKS.artificer.overload = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 1.0;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    var gy = bossGroundY(e, room);
    if (!a.hit) {
      a.hit = 1;
      esCircle(e, p, e.x + e.w / 2, gy - 10, 84, e.dmg + 4, { knock: 240 }, e.x + e.w / 2);
      spawnParticles(e.x + e.w / 2, gy - 12, 30, { color: "#ff9c74", speed: 230, life: 0.55, gravity: 120 });
      G.shake = Math.max(G.shake, 4); sfx("slam");
    }
    return t >= wind + 0.45;
  };
  /* 重锤横扫：短前摇近身大锤挥击，高击退 */
  BOSS_ATTACKS.artificer.sweep = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.45;
    bossFace(e, p);
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    var gy = bossGroundY(e, room);
    if (!a.hit) {
      a.hit = 1;
      esBox(e, p, e.x + e.w / 2 + e.facing * 6 - 46, gy - e.h * 0.68, 92, e.h * 0.68, e.dmg + 2, { knock: 260 }, e.x + e.w / 2);
      G.shake = Math.max(G.shake, 2.8); sfx("slam");
      spawnParticles(e.x + e.w / 2 + e.facing * 34, gy - e.h * 0.45, 16, { color: "#ffc05a", speed: 180, life: 0.4, gravity: 140 });
    }
    return t >= wind + 0.35;
  };
  /* 滚轮齿轮：从身前滚出一枚大齿轮，贴地滚行并在墙上反弹一次 */
  BOSS_ATTACKS.artificer.roller = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.65;
    bossFace(e, p);
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) {
      a.hit = 1;
      var gy = bossGroundY(e, room);
      G.run.projectiles.push({
        friendly: false, kind: "gear", x: e.x + e.w / 2 + e.facing * 28, y: gy - 14,
        vx: e.facing * 200, vy: 0, dmg: e.dmg + 2, life: 3.2, color: "#ffb454", r: 14, knock: 200, bounces: 1
      });
      sfx("shoot");
    }
    if (e.phase >= 2 && !a.hit2 && t >= wind + 0.34) {
      a.hit2 = 1;
      var gy2 = bossGroundY(e, room);
      G.run.projectiles.push({
        friendly: false, kind: "gear", x: e.x + e.w / 2 + e.facing * 28, y: gy2 - 14,
        vx: e.facing * 170, vy: 0, dmg: e.dmg + 2, life: 3.4, color: "#ffb454", r: 14, knock: 200, bounces: 1
      });
    }
    return t >= wind + 2.0;
  };

  /* 双侧收束光束：左右两侧各一道竖向光束向场地中线对夹（参考资料包 BS046 Eye lasers 的场地两侧向中收拢式激光） */
  BOSS_ATTACKS.artificer.sidecut = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.75, sweep = 1.1;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; sfx("shoot"); }
    var q = clamp((t - wind) / sweep, 0, 1);
    var midX = room.worldW / 2;
    a.lx = midX * q; a.rx = room.worldW - (room.worldW - midX) * q;
    if (!a.hl && Math.abs((p.x + p.w / 2) - a.lx) < 9 + p.w / 2) { if (esHurt(e, Math.round(e.dmg * 0.8), { knock: 140 }, a.lx)) a.hl = 1; }
    if (!a.hr && Math.abs((p.x + p.w / 2) - a.rx) < 9 + p.w / 2) { if (esHurt(e, Math.round(e.dmg * 0.8), { knock: 140 }, a.rx)) a.hr = 1; }
    return t >= wind + sweep + 0.18;
  };
  BOSS_ATTACKS.artificer.punchline = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.7;
    bossFace(e, p);
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) {
      a.hit = 1;
      var gy = bossGroundY(e, room);
      var x0 = e.facing > 0 ? e.x + e.w / 2 : e.x + e.w / 2 - 300;
      esBox(e, p, x0, gy - e.h * 0.62 - 22, 300, 44, e.dmg + 3, { knock: 260 }, e.x + e.w / 2);
      G.shake = Math.max(G.shake, 3); sfx("slam");
      spawnParticles(x0 + 150, gy - e.h * 0.5, 16, { color: "#ffc05a", speed: 180, life: 0.4, gravity: 120 });
    }
    return t >= wind + 0.5;
  };
  BOSS_ATTACKS.artificer.energysalvo = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.65;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; a.burst = 0; }
    var cx = e.x + e.w / 2, cy = e.y + e.h * 0.42;
    while (a.burst < 2 && t >= wind + a.burst * 0.35) {
      var b = a.burst++;
      for (var i = 0; i < 8; i++) {
        var an = b * 0.39 + i * TAU / 8;
        G.run.projectiles.push({ friendly: false, kind: "orb", x: cx + Math.cos(an) * 14, y: cy + Math.sin(an) * 10, vx: Math.cos(an) * (150 + b * 12), vy: Math.sin(an) * (150 + b * 12), dmg: Math.round(e.dmg * 0.42), life: 2.8, color: b ? "#ffd166" : "#ff9c74", r: 4 });
      }
      var pa = Math.atan2((p.y + p.h / 2) - cy, (p.x + p.w / 2) - cx);
      for (var k = -1; k <= 1; k++) G.run.projectiles.push({ friendly: false, kind: "orb", x: cx + Math.cos(pa + k * 0.16) * 14, y: cy + Math.sin(pa + k * 0.16) * 10, vx: Math.cos(pa + k * 0.16) * 200, vy: Math.sin(pa + k * 0.16) * 200, dmg: Math.round(e.dmg * 0.5), life: 2.2, color: "#ffe0a0", r: 3.6 });
      sfx("orb");
    }
    return t >= wind + 0.35 + 0.4;
  };
  BOSS_ATTACKS.artificer.slamfist = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.75;
    if (a.tx == null) a.tx = clamp(p.x + p.w / 2, 34, room.worldW - 34);
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) {
      a.hit = 1;
      var ty = groundOr(room, a.tx);
      esCircle(e, p, a.tx, ty - 8, 44, e.dmg + 2, { knock: 200 }, a.tx);
      spawnShock(a.tx - 12, -1, 220, Math.round(e.dmg * 0.45), ty);
      spawnShock(a.tx + 12, 1, 220, Math.round(e.dmg * 0.45), ty);
      spawnParticles(a.tx, ty - 4, 18, { color: "#ff9c74", speed: 190, life: 0.45, gravity: 200 });
      G.shake = Math.max(G.shake, 3.2); sfx("slam");
    }
    return t >= wind + 0.7;
  };
  BOSS_ATTACKS.artificer.crystalrain = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.6;
    if (a.cxs == null) {
      a.cxs = []; a.cfd = [];
      var pc = p.x + p.w / 2;
      for (var i = 0; i < 5; i++) {
        var rx = i < 2 ? pc + (i ? 55 : -55) : 46 + unit(i, 131 + (room.stage || 0) * 5) * (room.worldW - 92);
        a.cxs.push(clamp(rx, 26, room.worldW - 26));
      }
    }
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    for (var j = 0; j < a.cxs.length; j++) {
      if (!a.cfd[j] && t >= wind + j * 0.14) {
        a.cfd[j] = 1;
        var x = a.cxs[j], gy = groundOr(room, x);
        esCircle(e, p, x, gy - 8, 24, Math.round(e.dmg * 0.6), { knock: 140 }, x);
        spawnParticles(x, gy - 4, 12, { color: "#ffc05a", speed: 160, life: 0.4, gravity: 180 });
      }
    }
    return t >= wind + 4 * 0.14 + 0.32;
  };
  BOSS_ATTACKS.artificer.multislam = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.55;
    if (a.ms == null) {
      a.ms = []; a.md = [];
      for (var i = 0; i < 6; i++) a.ms.push(clamp(room.worldW - 80 - i * (room.worldW - 160) / 5, 26, room.worldW - 26));
    }
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    for (var j = 0; j < 6; j++) {
      if (!a.md[j] && t >= wind + j * 0.16) {
        a.md[j] = 1;
        var x = a.ms[j], gy = groundOr(room, x);
        esCircle(e, p, x, gy - 8, 26, Math.round(e.dmg * 0.62), { knock: 160 }, x);
        spawnParticles(x, gy - 4, 12, { color: "#ff9c74", speed: 170, life: 0.4, gravity: 190 });
        G.shake = Math.max(G.shake, 2.4);
      }
    }
    return t >= wind + 5 * 0.16 + 0.32;
  };
  BOSS_ATTACKS.artificer.roar = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.6;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) {
      a.hit = 1;
      var gy = bossGroundY(e, room), cx = e.x + e.w / 2;
      if (esCircle(e, p, cx, gy - 14, 120, Math.round(e.dmg * 0.35), { knock: 380, heavy: true }, cx)) {
        var away = ((p.x + p.w / 2) >= cx ? 1 : -1);
        p.vx = away * 320; if (!p.onGround) p.vy = Math.min(p.vy, -80);
      }
      spawnParticles(cx, gy - 12, 24, { color: "#ffc05a", speed: 230, life: 0.5, gravity: 0 });
      G.shake = Math.max(G.shake, 3.4); sfx("heavy");
    }
    return t >= wind + 0.5;
  };
  /* ---- 5. 原初：旋转光束、推斥坍缩、天坠原初体、螺旋星弹、闪现全宽光束、环绕星卫、镜位坍缩 共 7 招；快速几何节奏 ---- */
  function updateBossOrigin(e, dt, p, room) {
    if (bossStunPhase(e, dt, p, room) || bossPhaseCommon(e, dt)) return;
    if (e.mode === "intro") { e.t += dt; if (e.t >= 1.0) { e.mode = "idle"; e.t = 0; } return; }
    if (e.bossAtk) {
      var ba = BOSS_ATTACKS.origin;
      e.bossAtk.t += dt;
      var bid = e.bossAtk.id;
      var bdone = skillStep(e, "boss", "origin." + bid, dt, p, room);
      if (bdone) { e.bossAtk = null; e.mode = "recover"; e.t = 0; e.vx = 0; bossSnapGround(e, room); e.bossData.cd = [0.26, 0.2, 0.14][e.phase - 1] || 0.2; }
      return;
    }
    if (e.mode === "recover") { e.t += dt; e.vx = approach(e.vx, 0, 700 * dt); if (e.t >= (e.bossData.cd || 0.2)) { e.mode = "idle"; e.t = 0; } return; }
    bossFace(e, p);
    e.bossOrbit = (e.bossOrbit || 0) + dt * 0.8;
    var dxb = (p.x + p.w / 2) - (e.x + e.w / 2);
    var gapB = Math.abs(dxb);
    if (gapB > 130) {
      e.bossData.strafeT = 0;
      e.vx = approach(e.vx, Math.sign(dxb) * (100 + e.phase * 14) + Math.sin(e.bossOrbit) * 22, 240 * dt);
    } else {
      e.bossData.strafeT = (e.bossData.strafeT || 0) - dt;
      if (e.bossData.strafeT <= 0) { e.bossData.strafeDir = (e.bossData.strafeDir || 1) * -1; e.bossData.strafeT = 1.1; }
      e.vx = approach(e.vx, (e.bossData.strafeDir || 1) * (86 + e.phase * 10), 240 * dt);
    }
    var obx = e.x;
    e.x = bossMoveX(e, room, e.x + e.vx * dt);
    if (gapB <= 130 && Math.abs(e.x - obx) < 0.05) { e.bossData.strafeDir = -(e.bossData.strafeDir || 1); e.bossData.strafeT = 0.8; e.vx = -e.vx * 0.5; }
    bossSnapGround(e, room);
    e.t += dt;
    var wait = [0.36, 0.28, 0.2][e.phase - 1];
    if (e.t >= wait) {
      e.t = 0;
      var seq5 = Object.keys(BOSS_ATTACKS.origin);
      bossBeginAttack(e, p, seq5[(e.bossData.attacks || 0) % seq5.length]);
    }
  }
  BOSS_ATTACKS.origin = {};
  BOSS_ATTACKS.origin.laser = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.72;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; a.ang = e.bossOrbit || 0; a.arm = 0; a.last = -1; }
    a.ang += dt * (2.4 + e.phase * 0.35);
    if (t - a.last > 0.26) {
      a.last = t;
      var cx = e.x + e.w / 2, cy = e.y + e.h * 0.45;
      var dx = (p.x + p.w / 2) - cx, dy = (p.y + p.h / 2) - cy, dist = Math.hypot(dx, dy), pan = Math.atan2(dy, dx);
      var arms = e.phase >= 3 ? 3 : 2;
      for (var i = 0; i < arms; i++) {
        var an = a.ang + i * Math.PI * 2 / arms, da = Math.abs(Math.atan2(Math.sin(pan - an), Math.cos(pan - an)));
        if (dist < 240 && da < 0.10) { esHurt(e, Math.round(e.dmg * 0.8), { knock: 130 }, cx); break; }
      }
    }
    return t >= wind + 1.05;
  };
  BOSS_ATTACKS.origin.collapse = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.78;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; a.r = 8; a.hitDone = 0; }
    a.r += 260 * dt;
    var cx = e.x + e.w / 2, cy = e.y + e.h / 2;
    if (!a.hitDone && Math.abs(Math.hypot((p.x + p.w / 2) - cx, (p.y + p.h / 2) - cy) - a.r) < 10) {
      a.hitDone = 1; esHurt(e, e.dmg + 3, { knock: 220 }, cx);
    }
    var dx = (p.x + p.w / 2) - cx;
    if (Math.abs(dx) < a.r + 20) p.vx += Math.sign(dx || 1) * 240 * dt;
    return a.r >= 320;
  };
  BOSS_ATTACKS.origin.ascend = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.5, rise = 0.45, hover = 0.3, fall = 0.55;
    var baseY = bossGroundY(e, room) - e.h;
    if (t < wind) { e.vx = 0; e.y = baseY; return false; }
    if (!a.hit) { a.hit = 1; a.jumpY0 = baseY; a.landTop = bossGroundY(e, room); sfx("jump"); }
    var topY = a.jumpY0 - 100;
    if (t < wind + rise) {
      var q = (t - wind) / rise;
      e.y = a.jumpY0 + (topY - a.jumpY0) * Math.sin(q * Math.PI * 0.5);
      return false;
    }
    if (t < wind + rise + hover) { e.y = topY; return false; }
    var f = clamp((t - wind - rise - hover) / fall, 0, 1);
    e.y = topY + (a.jumpY0 - topY) * f;
    if (f < 1) {
      if (!a.hit2 && overlap(e.x - 4, e.y, e.w + 8, e.h, p.x, p.y, p.w, p.h)) {
        a.hit2 = 1; esHurt(e, e.dmg + 2, { knock: 180 }, e.x + e.w / 2);
      }
      return false;
    }
    e.y = a.jumpY0;
    if (!a.hit3) {
      a.hit3 = 1; a.landY = a.landTop;
      var lx = e.x + e.w / 2;
      esCircle(e, p, lx, a.landTop - 8, 52, Math.round(e.dmg * 0.8), { knock: 205 }, lx);
      for (var sd = -1; sd <= 1; sd += 2) {
        G.run.projectiles.push({ friendly: false, kind: "wave", x: lx + sd * 16, y: a.landTop - 9, vx: sd * 230, vy: 0, dmg: Math.round(e.dmg * 0.5), life: 1.25, color: "#ffe27a" });
      }
      spawnParticles(lx, a.landTop - 4, 26, { color: "#ffe27a", speed: 215, life: 0.55, gravity: 150 });
      G.shake = Math.max(G.shake, 3.5); sfx("slam");
    }
    return t >= wind + rise + hover + fall + 0.3;
  };
  /* 螺旋星弹：以玩家方向为基准逐枚旋转偏移发射 8/12 枚星弹，形成螺旋 */
  BOSS_ATTACKS.origin.orbital = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.6;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (a.n == null) { a.n = 0; a.base = Math.atan2((p.y + p.h / 2) - (e.y + e.h / 2), (p.x + p.w / 2) - (e.x + e.w / 2)); }
    var count = e.phase >= 3 ? 12 : 8;
    if (a.n < count && t >= wind + a.n * 0.14) {
      var an = a.base + a.n * 0.42;
      var cx0 = e.x + e.w / 2, cy0 = e.y + e.h * 0.45;
      G.run.projectiles.push({ friendly: false, kind: "orb", x: cx0 + Math.cos(an) * 14, y: cy0 + Math.sin(an) * 10, vx: Math.cos(an) * 170, vy: Math.sin(an) * 170, dmg: Math.round(e.dmg * 0.5), life: 3.2, color: "#ffe27a", r: 4 });
      if (e.phase >= 2) {
        var an2 = an + Math.PI;
        G.run.projectiles.push({ friendly: false, kind: "orb", x: cx0 + Math.cos(an2) * 14, y: cy0 + Math.sin(an2) * 10, vx: Math.cos(an2) * 170, vy: Math.sin(an2) * 170, dmg: Math.round(e.dmg * 0.5), life: 3.2, color: "#ffb3f0", r: 4 });
      }
      a.n++;
    }
    return t >= wind + count * 0.14 + 0.3;
  };
  /* 闪现全宽光束：闪现到场地一侧，横向全宽胸口高度光束（跳跃/翻滚可过） */
  BOSS_ATTACKS.origin.sweepbeam = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.55;
    if (!a.side) a.side = (e.x + e.w / 2) > room.worldW / 2 ? -1 : 1;
    if (t < 0.2) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) {
      a.hit = 1;
      var tx = a.side > 0 ? 40 : room.worldW - 40 - e.w;
      var nxT = bossTeleportX(e, room, tx, 440, 110);
      if (nxT != null) e.x = nxT;
      bossSnapGround(e, room);
      var gy = bossGroundY(e, room);
      a.beamY = gy - 26;
    }
    if (!a.hit2 && t >= wind) {
      a.hit2 = 1;
      esBox(e, p, 0, a.beamY - 9, room.worldW, 18, Math.round(e.dmg * 0.85), { knock: 170 }, e.x + e.w / 2);
      G.shake = Math.max(G.shake, 2.6);
    }
    return t >= wind + 0.35;
  };
  /* 环绕星卫：3 颗星卫绕身旋转 1.8s，接触伤害（贴身防御型） */
  BOSS_ATTACKS.origin.orbitguard = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.7, dur = 1.8;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (t < wind + dur) {
      e.vx = 0; bossSnapGround(e, room);
      var cx = e.x + e.w / 2, cy = e.y + e.h * 0.5;
      a.ang = (a.ang || 0) + dt * 3.2;
      a.cd = Math.max(0, (a.cd || 0) - dt);
      if (a.cd <= 0) {
        for (var i = 0; i < 3; i++) {
          var oa = a.ang + i * TAU / 3;
          var ox = cx + Math.cos(oa) * 54, oy = cy + Math.sin(oa) * 34;
          if (Math.abs((p.x + p.w / 2) - ox) < 12 && Math.abs((p.y + p.h / 2) - oy) < 14) {
            a.cd = 0.5; esHurt(e, Math.round(e.dmg * 0.7), { knock: 100 }, cx);
            break;
          }
        }
      }
      return false;
    }
    return t >= wind + dur + 0.25;
  };
  /* 镜位坍缩：在玩家原位置张开一圈向外扩散的推斥环 */
  BOSS_ATTACKS.origin.mirrorcollapse = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.7;
    if (!a.init) { a.init = 1; a.cx = clamp(p.x + p.w / 2, 40, room.worldW - 40); a.cy = groundOr(room, a.cx) - 18; }
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; a.r = 10; a.hitDone = 0; }
    a.r += 240 * dt;
    if (!a.hitDone && Math.abs(Math.hypot((p.x + p.w / 2) - a.cx, (p.y + p.h / 2) - a.cy) - a.r) < 10) {
      a.hitDone = 1; esHurt(e, e.dmg + 2, { knock: 150 }, a.cx);
    }
    return a.r >= 210;
  };

  /* 天罚光柱：连续 3 道竖直光柱依次落在玩家脚下（参考资料包 BS123 Beam attack 的垂直连发） */
  BOSS_ATTACKS.origin.skylance = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.55, gap = 0.42, warn = 0.28;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    for (var i = 0; i < 3; i++) {
      var st = wind + i * gap;
      if (!a["k" + i] && t >= st) { a["k" + i] = 1; a["kx" + i] = clamp(p.x + p.w / 2, 24, room.worldW - 24); }
      if (a["k" + i] && !a["s" + i] && t >= st + warn) {
        a["s" + i] = 1;
        var kx = a["kx" + i];
        esBox(e, p, kx - 13, 0, 26, 820, Math.round(e.dmg * 0.75), { knock: 170 }, kx);
        spawnParticles(kx, groundOr(room, kx) - 6, 14, { color: "#ffe27a", speed: 180, life: 0.4, gravity: 120 });
        G.shake = Math.max(G.shake, 2.2);
      }
    }
    return t >= wind + 2 * gap + warn + 0.22;
  };
  BOSS_ATTACKS.origin.syringelunge = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.5, stepT = 0.14;
    bossFace(e, p);
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    var idx = Math.floor((t - wind) / stepT);
    if (idx < 3) {
      if (a.cur !== idx) { a.cur = idx; bossFace(e, p); }
      e.vx = e.facing * 320;
      e.x = bossMoveX(e, room, e.x + e.vx * dt); bossSnapGround(e, room);
      var gy = bossGroundY(e, room);
      if (!a["s" + idx] && esBox(e, p, e.x + e.w / 2 + e.facing * (e.w * 0.5 + 6) - 36, gy - 34, 72, 26, Math.round(e.dmg * 0.7), { knock: 150 }, e.x + e.w / 2)) a["s" + idx] = 1;
      return false;
    }
    e.vx = 0; bossSnapGround(e, room);
    return t >= wind + 3 * stepT + 0.3;
  };
  BOSS_ATTACKS.origin.syringespin = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.6, dur = 1.6;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) { a.hit = 1; a.dir = e.facing; a.bn = 0; a.spinHit = 0; }
    if (t < wind + dur) {
      var bx = e.x;
      e.x = bossMoveX(e, room, e.x + a.dir * (270 + e.phase * 20) * dt);
      bossSnapGround(e, room);
      if (Math.abs(e.x - bx) < 0.05) { if (a.bn < 2) { a.bn++; a.dir = -a.dir; a.spinHit = 0; } else return t >= wind + dur * 0.55; }
      else if (e.x <= 8.5 || e.x >= room.worldW - 8 - e.w - 0.5) { if (a.bn < 2) { a.bn++; a.dir = -a.dir; a.spinHit = 0; } }
      if (!a.spinHit && esBox(e, p, e.x - 3, e.y - 3, e.w + 6, e.h + 6, Math.round(e.dmg * 0.8), { knock: 190 }, e.x + e.w / 2)) a.spinHit = 1;
      return false;
    }
    e.vx = 0;
    return t >= wind + dur + 0.25;
  };
  BOSS_ATTACKS.origin.groundsmash = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.6;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) {
      a.hit = 1;
      var gy = bossGroundY(e, room), cx = e.x + e.w / 2;
      esCircle(e, p, cx, gy - 8, 58, e.dmg + 1, { knock: 200 }, cx);
      a.bs = [];
      var pc = p.x + p.w / 2;
      for (var i = 0; i < 4; i++) a.bs.push({ x: clamp(pc - 90 + i * 60, 26, room.worldW - 26), t: 0.5 + i * 0.1, done: false });
      spawnParticles(cx, gy - 6, 22, { color: "#ffe27a", speed: 200, life: 0.45, gravity: 180 });
      G.shake = Math.max(G.shake, 3.2); sfx("slam");
    }
    for (var j = 0; j < a.bs.length; j++) {
      var bm = a.bs[j];
      if (bm.done) continue;
      bm.t -= dt;
      if (bm.t <= 0) { bm.done = true; var by2 = groundOr(room, bm.x); esCircle(e, p, bm.x, by2 - 8, 30, Math.round(e.dmg * 0.6), { knock: 150 }, bm.x); spawnParticles(bm.x, by2 - 4, 14, { color: "#ffe27a", speed: 170, life: 0.4, gravity: 180 }); }
    }
    return t >= wind + 0.5 + 3 * 0.1 + 0.32;
  };
  BOSS_ATTACKS.origin.orbshot = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.5;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    var cx = e.x + e.w / 2, cy = e.y + e.h * 0.42;
    while ((a.n || 0) < 4 && t >= wind + (a.n || 0) * 0.15) {
      var i = a.n || 0; a.n = i + 1;
      var an = Math.atan2((p.y + p.h / 2) - cy, (p.x + p.w / 2) - cx) + (i - 1.5) * 0.08;
      G.run.projectiles.push({ friendly: false, kind: "orb", x: cx + Math.cos(an) * 14, y: cy + Math.sin(an) * 10, vx: Math.cos(an) * 240, vy: Math.sin(an) * 240, dmg: Math.round(e.dmg * 0.55), life: 2.6, color: "#ffe27a", r: 4.5 });
    }
    return t >= wind + 3 * 0.15 + 0.55;
  };
  BOSS_ATTACKS.origin.doubleray = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.6;
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    var gy = bossGroundY(e, room), cx = e.x + e.w / 2;
    while ((a.n || 0) < 4 && t >= wind + (a.n || 0) * 0.2) {
      a.n = (a.n || 0) + 1;
      spawnShock(cx - 18, -1, 260, Math.round(e.dmg * 0.45), gy);
      spawnShock(cx + 18, 1, 260, Math.round(e.dmg * 0.45), gy);
    }
    return t >= wind + 3 * 0.2 + 0.7;
  };
  BOSS_ATTACKS.origin.starfield = function (e, dt, p, room) {
    var a = e.bossAtk, t = a.t, wind = 0.65;
    if (a.pcx == null) a.pcx = clamp(p.x + p.w / 2, 26, room.worldW - 26);
    if (t < wind) { e.vx = 0; bossSnapGround(e, room); return false; }
    if (!a.hit) {
      a.hit = 1;
      a.sf = [];
      for (var i = 0; i < 3; i++) a.sf.push({ x: clamp(a.pcx + (i - 1) * 92, 26, room.worldW - 26), t: 0.5 + i * 0.14, done: false });
    }
    for (var j = 0; j < a.sf.length; j++) {
      var z = a.sf[j];
      if (z.done) continue;
      z.t -= dt;
      if (z.t <= 0) { z.done = true; var gy = groundOr(room, z.x); room.zones.push({ x: z.x, r: 34, dmg: Math.max(2, Math.round(e.dmg * 0.22)), t: 2.0, maxT: 2.0, tick: 0, color: "#ffe27a", hazard: true, y: gy }); spawnParticles(z.x, gy - 6, 12, { color: "#ffe27a", speed: 140, life: 0.4, gravity: 30 }); }
    }
    return t >= wind + 0.5 + 2 * 0.14 + 0.3;
  };
  /* ===== 统一技能框架：玩家 / 普通敌人 / Boss 共用同一份技能定义、触发、冷却、结算与表现通道 =====
     定义字段：scope、name、windup(前摇)、active(有效)、range、cooldown、step(结算函数)、draw(表现函数)、unlock(玩家解锁条件) */
  var SKILLS = { player: {}, enemy: {}, boss: {} };
  function registerSkill(scope, id, def) {
    def = def || {}; def.id = def.id || id; def.scope = scope;
    SKILLS[scope][id] = def; return def;
  }
  function skillDef(scope, id) { return SKILLS[scope] && SKILLS[scope][id] || null; }
  function skillUnlocked(scope, id) {
    if (scope !== "player") return true;
    var sk = (G.save && G.save.skills) || {};
    return sk[id] !== false;
  }
  function skillReady(owner, scope, id) {
    var def = skillDef(scope, id);
    if (!def || !skillUnlocked(scope, id)) return false;
    if (scope === "enemy") return (owner.signCd || 0) <= 0 && !owner.sign;
    if (scope === "boss") return !owner.bossAtk;
    if (id === "parry") return (owner.parryCd || 0) <= 0;
    if (id === "nova") return (owner.novaCd || 0) <= 0 && (owner.castLock || 0) <= 0;
    return (owner.skillCd || 0) <= 0 && (owner.castLock || 0) <= 0;
  }
  function skillCooldownOf(owner, scope, id) {
    var def = skillDef(scope, id);
    if (!def) return 0;
    return typeof def.cooldown === "function" ? def.cooldown(owner) : (def.cooldown || 0);
  }
  function skillStart(owner, scope, id) {
    var def = skillDef(scope, id);
    if (!def || !skillUnlocked(scope, id)) return null;
    if (scope === "player") {
      if (id === "parry") owner.parryCd = parryCooldown();
      else if (id === "nova") owner.novaCd = skillCooldownOf(owner, scope, id);
      else owner.skillCd = skillCooldownOf(owner, scope, id);
    }
    return def;
  }
  function skillStep(owner, scope, id, dt, p, room) {
    var def = null;
    if (scope === "boss") {
      var dot = id.indexOf(".");
      var v = dot > 0 ? id.slice(0, dot) : id, aid = dot > 0 ? id.slice(dot + 1) : "";
      def = SKILLS.boss[v] && SKILLS.boss[v][aid];
    } else def = skillDef(scope, id);
    if (!def || !def.step) return true;
    return def.step(owner, dt, p, room);
  }
  // 玩家技能：初始解锁；存档字段 G.save.skills（缺省视为解锁，已有存档兼容）
  registerSkill("player", "pulse", {
    name: "脉冲", key: "skill", unlock: "初始解锁（存档 G.save.skills.pulse）",
    cooldown: function () { return skillCooldown(G.run); },
    step: function () { return true; }
  });
  registerSkill("player", "nova", {
    name: "过载星爆", key: "nova", unlock: "初始解锁（存档 G.save.skills.nova）",
    cooldown: function () { return novaCooldown(); },
    step: function () { return true; }
  });
  registerSkill("player", "parry", {
    name: "招架", key: "parry", unlock: "初始解锁（存档 G.save.skills.parry）",
    window: function () { return PARRY_WINDOW; },
    cooldown: function () { return parryCooldown(); },
    step: function () { return true; }
  });
  // 普通敌人：每个敌人签名招注册为统一技能（前摇/有效/范围/冷却/结算/绘制/余招沿用既有表）
  Object.keys(ENEMY_SIGN).forEach(function (t) {
    var meta = ENEMY_SIGN[t];
    registerSkill("enemy", t, {
      name: (meta && meta.label) || t, windup: meta.wd, active: meta.dur, range: meta.range, cooldown: meta.cd,
      step: ENEMY_SIGN_ATK[t] || function () { return true; },
      draw: ENEMY_SIGN_DRAW[t] || null, link: ENEMY_SIGN_LINK
    });
  });
  // Boss：每个 Boss 的每一招注册为统一技能（结算/表现沿用 BOSS_ATTACKS / BOSS_DRAW）
  Object.keys(BOSS_ATTACKS).forEach(function (v) {
    SKILLS.boss[v] = {};
    Object.keys(BOSS_ATTACKS[v]).forEach(function (id) {
      SKILLS.boss[v][id] = { id: id, scope: "boss", variant: v, name: id, step: BOSS_ATTACKS[v][id], draw: BOSS_DRAW[v] };
    });
  });

  BOSS_FRAMEWORKS.warden = updateBossWarden;  BOSS_FRAMEWORKS.warden = updateBossWarden;
  BOSS_FRAMEWORKS.oracle = updateBossOracle;
  BOSS_FRAMEWORKS.mother = updateBossMother;
  BOSS_FRAMEWORKS.artificer = updateBossArtificer;
  BOSS_FRAMEWORKS.origin = updateBossOrigin;
  function updateBossVariant(e, dt, p, room) {
    var fn = BOSS_FRAMEWORKS[e.variant];
    if (fn) fn(e, dt, p, room);
  }

  function explodeShot(pr, room, x, y, skip) {
    var r = pr.explodeR || 52;
    var dmg = pr.explodeDmg || Math.round(pr.dmg * 0.7);
    for (var j = 0; j < room.enemies.length; j++) {
      var e = room.enemies[j];
      if (!e || e.dead || e === skip) continue;
      var ex = e.x + e.w / 2;
      var ey = e.y + e.h / 2;
      if (dist(x, y, ex, ey) <= r + Math.max(e.w, e.h) * 0.28) {
        hitEnemy(e, dmg, {
          knock: pr.knock ? Math.round(pr.knock * 0.7) : 70, lift: pr.lift || 0,
          heavy: true, srcX: x, srcY: y, kind: "ranged", heavy: true,
          effect: pr.effect || null, color: pr.color
        });
      }
    }
    spawnParticles(x, y, 16, { color: pr.color, speed: 180, life: 0.42, gravity: 230 });
    spawnParticles(x, y, 8, { color: "#fff1c4", speed: 110, life: 0.3, gravity: 120 });
    G.shake = Math.max(G.shake, 2.4);
    sfx("slam");
  }

  function updateProjectiles(dt) {
    var run = G.run;
    var room = run.room;
    if (room.sprFx && room.sprFx.length) {
      room.sprFx = room.sprFx.filter(function (f) { f.t += dt; return f.t < f.dur; });
    }
    var p = player;
    var arr = run.projectiles;
    var keep = [];

    if (room.beams && room.beams.length) {
      var bk = [];
      for (var bi = 0; bi < room.beams.length; bi++) {
        var bm = room.beams[bi];
        if (bm.enemy && !bm.hit) {
          var minX = Math.min(bm.x1, bm.x2);
          var maxX = Math.max(bm.x1, bm.x2);
          var minY = Math.min(bm.y1, bm.y2);
          var maxY = Math.max(bm.y1, bm.y2);
          if (p.x + p.w >= minX - 5 && p.x <= maxX + 5 && p.y + p.h >= minY - 9 && p.y <= maxY + 9) {
            bm.hit = true;
            hurtPlayer(bm.dmg || 10, bm.x1, { knock: 150 });
          }
        }
        bm.life -= dt;
        if (bm.life > 0) bk.push(bm);
      }
      room.beams = bk;
    }

    for (var i = 0; i < arr.length; i++) {
      var pr = arr[i];
      pr.life -= dt;
      if (pr.life <= 0) {
        if (pr.linger && !pr.lingering && !pr.returning) {
          pr.lingering = true;
          pr.life = pr.linger;
          pr.vx = 0;
          pr.vy = 0;
          pr.hitList = [];
        } else continue;
      }
      if (pr.delay && pr.delay > 0) {
        pr.delay -= dt;
        keep.push(pr);
        continue;
      }
      var alive = true;
      var friendly = pr.friendly === true || pr.kind === "arrow" || pr.kind === "pellet" || pr.kind === "bolt" || pr.kind === "bomb" || pr.kind === "iceShard" || pr.kind === "iceLance" || pr.kind === "chakram" || pr.kind === "bee" || pr.kind === "spark" || pr.kind === "spore" || pr.kind === "wave";
      pr.age = (pr.age || 0) + dt;
      pr.spin = (pr.spin || 0) + dt * 12;
      if (friendly) {
        if (pr.homing) {
          var ne = null;
          var nd = 390;
          for (var he = 0; he < room.enemies.length; he++) {
            var htarget = room.enemies[he];
            if (!htarget || htarget.dead) continue;
            var hd = dist(pr.x, pr.y, htarget.x + htarget.w / 2, htarget.y + htarget.h / 2);
            if (hd < nd) { nd = hd; ne = htarget; }
          }
          if (ne) {
            var ha = Math.atan2(ne.y + ne.h / 2 - pr.y, ne.x + ne.w / 2 - pr.x);
            var hsp = Math.sqrt(pr.vx * pr.vx + pr.vy * pr.vy);
            pr.vx = approach(pr.vx, Math.cos(ha) * hsp, 760 * dt);
            pr.vy = approach(pr.vy, Math.sin(ha) * hsp, 760 * dt);
          }
        }
        if (pr.boomerang && !pr.returning && pr.age >= pr.life * 0.43) {
          pr.returning = true;
          pr.vx = -pr.vx * 0.92;
          pr.vy = -pr.vy * 0.92;
          pr.hitList = [];
          pr.pierce = 0;
        }
        if (pr.orbit) {
          pr.orbitA += dt * pr.orbitSpd;
          var op = player || p;
          pr.x = (op.x + op.w / 2) + Math.cos(pr.orbitA) * pr.orbitR;
          pr.y = (op.y + op.h / 2) + Math.sin(pr.orbitA) * (pr.orbitR * 0.55);
          if (Math.floor(pr.age / 0.45) !== Math.floor((pr.age - dt) / 0.45)) pr.hitList = [];
        } else if (!pr.lingering) {
          if (pr.gravity) pr.vy += pr.gravity * dt;
          pr.x += pr.vx * dt;
          pr.y += pr.vy * dt;
          pr.travel = (pr.travel || 0) + Math.sqrt(pr.vx * pr.vx + pr.vy * pr.vy) * dt;
          if (pr.bounceLeft > 0 && pr.vy > 0 && pr.y >= groundOr(room, pr.x) - 4) { pr.y = groundOr(room, pr.x) - 4; pr.vy = -Math.abs(pr.vy) * 0.72; pr.bounceLeft--; pr.hitList = []; }
          if (pr.bounceWalls > 0 && (pr.x < 10 || pr.x > room.worldW - 10)) { pr.x = clamp(pr.x, 10, room.worldW - 10); pr.vx = -pr.vx; pr.bounceWalls--; pr.critAfterBounce = true; pr.hitList = []; }
        }

        for (var j = 0; j < room.enemies.length && alive && !pr.lingering; j++) {
          var e = room.enemies[j];
          if (!e || e.dead || e.invuln > 0) continue;
          if (pr.kind === "wave") {
            var recs = pr.hitTimes || (pr.hitTimes = []);
            var rec = null;
            for (var ri = 0; ri < recs.length; ri++) if (recs[ri].e === e) { rec = recs[ri]; break; }
            if (rec && pr.age < rec.next) continue;
            if (!overlap(pr.x - 13, pr.y - 12, 26, 24, e.x, e.y, e.w, e.h)) continue;
            if (rec) rec.next = pr.age + (pr.hitEvery || 0.28);
            else { rec = { e: e, next: pr.age + (pr.hitEvery || 0.28), n: 0 }; recs.push(rec); }
            hitEnemy(e, pr.dmg, {
              knock: pr.knock, lift: pr.lift, heavy: false, srcX: pr.x - Math.sign(pr.vx) * 8, srcY: pr.y,
              kind: "ranged", effect: pr.effect || null, color: pr.color,
              alwaysCrit: !!pr.alwaysCrit || (!!pr.critAfter && (rec.n || 0) >= pr.critAfter)
            });
            rec.n = (rec.n || 0) + 1;
            spawnParticles(pr.x, pr.y, 5, { color: pr.color, speed: 90, life: 0.22, gravity: 0, size: 1 });
            continue;
          }
          if (pr.hitList && pr.hitList.indexOf(e) !== -1) continue;
          var prad = pr.kind === "iceLance" ? 6 : 5;
          if (!overlap(pr.x - prad, pr.y - 4, prad * 2, 8, e.x, e.y, e.w, e.h)) continue;
          if (!pr.boomerang && pr.hitList) pr.hitList.push(e);
          else if (pr.hitList) pr.hitList.push(e);
          var prW = WEAPONS[pr.wkey];
          var prDmg = (prW && prW.mechProjDmg) ? prW.mechProjDmg(pr, e, room) : pr.dmg;
          hitEnemy(e, prDmg, {
            knock: pr.knock, lift: pr.lift, heavy: !!pr.heavy, srcX: pr.x, srcY: pr.y,
            kind: "ranged",
            breaksGuard: !!pr.breaksGuard, effect: pr.effect || null, stun: pr.stun,
            chain: pr.chain, chainDmg: pr.chainDmg, color: pr.color,
            alwaysCrit: !!pr.alwaysCrit || (pr.critFar > 0 && (pr.travel || 0) >= pr.critFar) ||
              (pr.critStuck > 0 && (e.stuck || 0) >= pr.critStuck) || (pr.critRooted && (e.rootT || 0) > 0) ||
              (pr.critAfterFirst && (pr.pierceCount || 0) > 0) || (pr.critNear > 0 && (pr.travel || 0) <= pr.critNear) ||
              (pr.critOnReturn && pr.returning) || (pr.critOnFall && pr.vy > 0) || pr.critAfterBounce,
            critIf: pr.critIf || "", freeze: pr.freeze || 0, root: pr.root || 0, wound: pr.wound || 0,
            stuck: pr.stuck || 0, pull: pr.pull || 0, critMul: pr.critMul || 0, ghost: !!pr.ghostChain
          });
          pr.pierceCount = (pr.pierceCount || 0) + 1;
          if (pr.mark && !e.dead) e.markT = Math.max(e.markT || 0, 15);
          if (pr.curseOnHit && !pr.cursedDone) { pr.cursedDone = true; if (G.run) { G.run.curse = (G.run.curse || 0) + 1; updateHud(true); } }
          if (pr.bounceChains > 0 && !pr.chainDone) {
            pr.chainDone = true;
            var nextT = null, nd2 = 260;
            for (var ci2 = 0; ci2 < room.enemies.length; ci2++) { var ce = room.enemies[ci2]; if (!ce || ce.dead || ce === e) continue; var cd2 = dist(pr.x, pr.y, ce.x + ce.w / 2, ce.y + ce.h / 2); if (cd2 < nd2) { nd2 = cd2; nextT = ce; } }
            if (nextT) { var csp = Math.sqrt(pr.vx * pr.vx + pr.vy * pr.vy) * 1.1; G.run.projectiles.push({ friendly: true, kind: "spore", x: pr.x, y: pr.y, vx: 0, vy: 0, dmg: Math.round((pr.dmg || 10) * 1.25), knock: 20, lift: 0, pierce: 0, life: 0.9, color: pr.color, hitList: [e], delay: 0, gravity: 0, homing: true, alwaysCrit: (pr.chainCount || 0) >= 1, effect: pr.effect || null, age: 0, spin: 0, heavy: false, bounceChains: pr.bounceChains - 1, chainCount: (pr.chainCount || 0) + 1, wkey: pr.wkey, _spd: csp }); }
          }
          if (prW && prW.mechOnProjHit) prW.mechOnProjHit(pr, e, room, player);
          spawnParticles(pr.x, pr.y, 4, { color: pr.color, speed: 85, life: 0.2, gravity: 120, size: 1 });
          if (pr.explode && !pr.exploded) {
            pr.exploded = true;
            explodeShot(pr, room, pr.x, pr.y, e);
            alive = false;
            break;
          }
          if (pr.split && !pr.splitDone) {
            pr.splitDone = true;
            var baseA = Math.atan2(pr.vy, pr.vx);
            for (var spI = 0; spI < pr.split; spI++) {
              var spA = baseA + (spI - (pr.split - 1) / 2) * 0.55;
              run.projectiles.push({
                friendly: true, kind: "spore", x: pr.x, y: pr.y,
                vx: Math.cos(spA) * 250, vy: Math.sin(spA) * 250,
                dmg: Math.max(4, Math.round(pr.dmg * 0.58)), knock: 18, lift: 0,
                pierce: 0, life: 1.25, color: pr.color, hitList: [], delay: 0,
                gravity: 0, homing: true, effect: pr.effect || null, age: 0, spin: 0, heavy: false
              });
            }
            spawnParticles(pr.x, pr.y, 8, { color: pr.color, speed: 110, life: 0.3, gravity: 60, size: 1 });
          }
          if (pr.pierce > 0) pr.pierce--;
          else { alive = false; break; }
        }
        if (alive && pr.explode && !pr.exploded && (pr.y >= GY - 2 || pr.y > H - 8)) {
          pr.exploded = true;
          explodeShot(pr, room, pr.x, Math.min(pr.y, GY - 4), null);
          alive = false;
        }
        if (pr.x < -40 || pr.x > room.worldW + 40 || pr.y > H + 90 || pr.y < -160) alive = false;
      } else if (pr.kind === "orb") {
        if (pr.gravity) pr.vy += pr.gravity * dt;
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        var rr = pr.r || 3;
        if (!p.dead && overlap(pr.x - rr, pr.y - rr, rr * 2, rr * 2, p.x, p.y, p.w, p.h)) {
          hurtPlayer(pr.dmg, pr.x, { knock: 120, attackerPr: pr });
          alive = false;
        }
        var ogy = groundOr(room, pr.x);
        if (pr.gravity && pr.y >= ogy - 2) {
          if (pr.bounce && pr.bounce > 0) { pr.bounce--; pr.y = ogy - 3; pr.vy = -Math.abs(pr.vy) * 0.68; }
          else alive = false;
        }
        if (pr.x < 4 || pr.x > room.worldW - 4 || pr.y < 10 || pr.y > ogy + 6) alive = false;
      } else if (pr.kind === "shield") {
        if (!pr.turned && pr.age >= (pr.turnAt || 0.58)) { pr.turned = true; pr.vx = -pr.vx; }
        pr.x += pr.vx * dt;
        var srr = pr.r || 12;
        if (!p.dead && overlap(pr.x - srr, pr.y - srr, srr * 2, srr * 2, p.x, p.y, p.w, p.h)) {
          var sflag = pr.turned ? "hit2" : "hit1";
          if (!pr[sflag]) { pr[sflag] = 1; hurtPlayer(pr.dmg, pr.x, { knock: pr.knock || 160, attackerPr: pr }); }
        }
        if (pr.x < 4 || pr.x > room.worldW - 4) alive = false;
      } else if (pr.kind === "gear") {
        pr.x += pr.vx * dt;
        var gr2 = pr.r || 14;
        if ((pr.x < 8 + gr2 && pr.vx < 0) || (pr.x > room.worldW - 8 - gr2 && pr.vx > 0)) {
          if (pr.bounces > 0) { pr.bounces--; pr.vx = -pr.vx * 0.9; pr.hit1 = 0; pr.x = clamp(pr.x, 8 + gr2, room.worldW - 8 - gr2); }
          else alive = false;
        }
        if (!p.dead && overlap(pr.x - gr2, pr.y - gr2, gr2 * 2, gr2 * 2, p.x, p.y, p.w, p.h)) {
          if (!pr.hit1) { pr.hit1 = 1; hurtPlayer(pr.dmg, pr.x, { knock: pr.knock || 200, attackerPr: pr }); }
        }
        if (pr.x <= 4 || pr.x >= room.worldW - 4) alive = false;
      } else if (pr.kind === "bolt") {
        var bdir = pr.vx >= 0 ? 1 : -1;
        rect(pr.x - 4 * bdir, pr.y - 1, 8, 2, "#e9f3ef");
        rect(pr.x + 2 * bdir, pr.y - 1, 3, 2, pr.color);
      } else if (pr.kind === "iceShard") {
        glow(pr.x, pr.y, 5, pr.color, 0.18);
        rect(pr.x - 2, pr.y - 2, 4, 4, pr.color);
        rect(pr.x - 1, pr.y - 3, 2, 6, "#e8fbff");
      } else if (pr.kind === "iceLance") {
        var idir = pr.vx >= 0 ? 1 : -1;
        rect(pr.x - 10 * idir, pr.y - 1, 20, 2, rgba(pr.color, 0.5));
        rect(pr.x - 4 * idir, pr.y - 2, 9, 4, pr.color);
        rect(pr.x + 4 * idir, pr.y - 1, 5, 2, "#ffffff");
      } else if (pr.kind === "bomb") {
        glow(pr.x, pr.y, 7, "#ffb454", 0.15);
        rect(pr.x - 3, pr.y - 3, 6, 6, "#3d3036");
        rect(pr.x - 2, pr.y - 2, 2, 2, "#6b5a63");
        rect(pr.x + 1, pr.y - 5, 2, 2, pr.color);
        if (pr.life > 0.2) rect(pr.x + 2, pr.y - 7 - Math.sin(time * 30) * 1.5, 2, 2, "#ffd166");
      } else if (pr.kind === "chakram") {
        ctx.save();
        ctx.translate(pr.x, pr.y);
        ctx.rotate((pr.spin || 0) * 2.2);
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.stroke();
        for (var ch = 0; ch < 3; ch++) {
          var cha = ch / 3 * TAU;
          line(0, 0, Math.cos(cha) * 8, Math.sin(cha) * 8, "#e9f3ef", 1);
        }
        ctx.restore();
      } else if (pr.kind === "bee") {
        rect(pr.x - 2, pr.y - 1, 4, 3, "#ffd166");
        rect(pr.x - 1, pr.y - 2, 2, 1, "#3f3420");
        rect(pr.x + 1, pr.y - 1, 1, 1, "#3f3420");
        var wing = Math.sin(time * 40 + pr.x) > 0 ? -2 : 0;
        rect(pr.x - 2, pr.y + wing, 4, 1, rgba("#ffffff", 0.55));
      } else if (pr.kind === "spark") {
        var sdir = pr.vx >= 0 ? 1 : -1;
        glow(pr.x, pr.y, 8, pr.color, 0.16);
        rect(pr.x - 10 * sdir, pr.y - 1, 8, 1, rgba(pr.color, 0.35));
        rect(pr.x - 5 * sdir, pr.y - 1, 10, 1, rgba(pr.color, 0.7));
        rect(pr.x - 1, pr.y - 1, 4, 2, pr.color);
        rect(pr.x, pr.y - 2, 2, 4, "#fff6cc");
      } else if (pr.kind === "spore") {
        glow(pr.x, pr.y, 5, pr.color, 0.15);
        rect(pr.x - 2, pr.y - 2, 4, 4, pr.color);
        rect(pr.x - 1, pr.y - 3, 2, 6, rgba(pr.color, 0.55));
      } else if (pr.kind === "wave") {
        var wdir = pr.vx >= 0 ? 1 : -1;
        ctx.save();
        ctx.translate(pr.x, pr.y);
        ctx.scale(wdir, 1);
        ctx.globalCompositeOperation = "lighter";
        glow(-6, 0, 16, pr.color, 0.16);
        ctx.strokeStyle = rgba(pr.color, 0.28);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(-12, 0, 12, -1.2, 1.2); ctx.stroke();
        ctx.globalCompositeOperation = "source-over";
        ctx.strokeStyle = rgba(pr.color, 0.8);
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(-4, 0, 10, -1.2, 1.2); ctx.stroke();
        ctx.strokeStyle = rgba("#ffffff", 0.55);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(-2, 0, 7, -1.0, 1.0); ctx.stroke();
        ctx.restore();
      } else if (pr.kind === "shock") {
        pr.x += pr.vx * dt;
        if (!p.dead && overlap(pr.x - 5, GY - 14, 10, 14, p.x, p.y, p.w, p.h)) {
          hurtPlayer(pr.dmg, pr.x - Math.sign(pr.vx) * 8, { knock: 160, attackerPr: pr });
          alive = false;
        }
        if (pr.x < 2 || pr.x > room.worldW - 2) alive = false;
      } else {
        alive = false;
      }
      if (!alive && friendly && pr.groundFire && !pr.gfDone) { pr.gfDone = true; var gfx = pr.groundFire; spawnAllyZone(room, pr.x, null, { r: gfx.r || 28, t: gfx.t || 2, dps: gfx.dps || 10, color: gfx.color || "#ff9c4a", tick: gfx.tick || 0.35 }); }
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
      run.gold += pk.val; if (player) player.goldPickT = 3;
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
        var pgy = groundAt(room, pk.x + 3);
        if (pgy != null && pk.y + pk.h >= pgy) {
          pk.y = pgy - pk.h;
          if (pk.vy > 50) pk.vy = -pk.vy * 0.34;
          else pk.vy = 0;
          pk.vx *= 0.72;
        } else if (pgy == null && pk.y > PIT_FALL_Y) {
          continue;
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
    var i, w;
    var ps = room.particles;
    w = 0;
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
      ps[w++] = p;
    }
    ps.length = w;
    var fs = room.floaters;
    w = 0;
    for (i = 0; i < fs.length; i++) {
      var f = fs[i];
      f.life -= dt;
      if (f.life <= 0) continue;
      f.y -= 26 * dt;
      fs[w++] = f;
    }
    fs.length = w;
    var bs = room.bolts;
    w = 0;
    for (i = 0; i < bs.length; i++) {
      var b = bs[i];
      b.life -= dt;
      if (b.life <= 0) continue;
      bs[w++] = b;
    }
    bs.length = w;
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
    if (room.stations) {
      room.stations.forEach(function (st) {
        var lab = st.label;
        if (st.kind === "weapon") lab += " · 当前：" + WEAPONS[G.run.weapon].name;
        else if (st.kind === "difficulty") lab += " · 当前：" + G.run.diff.name;
        consider(st.x, ik + " · " + lab, 30, "station", st.kind);
      });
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
    if (hit.action === "station") return lobbyAction(hit.data);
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

  /* 灾害锁定：只有会「抓住人」的灾害才触发；时长有上限，翻滚/跳跃立即挣脱，
     事件结束、被打断、角色死亡或切关时必定清除，任何情况下都不会永久锁死 */
  var HAZARD_LOCK = { tide: 0.55, frost: 0.7, crush: 0.7, wind: 0.6, void: 0.8 };
  function clearHazardLock(p, why) {
    if (!p || !p.hz) return;
    p.hz = null;
    p.hzImmune = 0.6;
    if (why === "escape") {
      spawnFloater(p.x + p.w / 2, p.y - 10, "挣脱!", "#b9ffe6", 8);
      sfx("roll");
    }
  }
  function hazardHitPlayer(amount, sourceX, knock) {
    var run = G.run;
    var p = player;
    if (!run || !p || p.dead || G.state !== "playing" || G.pending) return;
    var before = run.hp;
    hurtPlayer(amount, sourceX, { hazard: true, knock: knock || 130, ignoreCurse: false });
    var room = run.room;
    var cap = room && HAZARD_LOCK[room.hazard];
    if (cap && run.hp < before && !p.dead && !(p.hzImmune > 0)) {
      p.hz = { kind: room.hazard, t: 0, max: Math.min(cap, Math.max(0.2, room.hazardActive || cap)), room: room };
    }
  }

  function updateHazard(dt) {
    var run = G.run;
    var room = run && run.room;
    if (!room || !room.hazard || room.cleared) return;
    var p = player;
    if (!p || p.dead) return;
    var h = room.hazard;
    var tune = room.hazardTune || {};
    var pcx = p.x + p.w / 2;
    var stage = run.stage;
    room.hazardTick = Math.max(0, room.hazardTick - dt);

    if (room.hazardWarn > 0) {
      room.hazardWarn = Math.max(0, room.hazardWarn - dt);
      if (h === "storm") {
        var marks = room.hazardMarks || [];
        for (var si = 0; si < marks.length; si++) {
          var mk = marks[si];
          if (mk && !mk.struck && room.hazardWarn <= mk.at) {
            mk.struck = true;
            spawnBolt(mk.x + (mk.seed - 0.5) * 20, -8, mk.x, GY, "#ffe46b", 0.26);
            sfx("telegraph");
          }
        }
      }
      if (room.hazardWarn <= 0) {
        if (h === "tide" || h === "frost") {
          var actT = (h === "tide" ? 1.35 : 1.9) * (tune.active || 1);
          room.hazardActive = actT;
          room.hazardActiveMax = actT;
          room.hazardX = room.hazardDir > 0 ? -26 : room.worldW + 26;
        } else if (h === "beam") {
          var actB = 0.3 * (tune.active || 1);
          room.hazardActive = actB;
          room.hazardActiveMax = actB;
          room.hazardStruck = false;
          room.hazardX = groundFlatX(room, pcx, 64);
        } else if (h === "bloom") {
          var actBl = 0.68 * (tune.active || 1);
          room.hazardActive = actBl;
          room.hazardActiveMax = actBl;
          room.hazardStruck = false;
          room.hazardX = groundFlatX(room, pcx, 72);
        } else if (h === "storm") {
          var actS = 0.72 * (tune.active || 1);
          room.hazardActive = actS;
          room.hazardActiveMax = actS;
        } else if (h === "gravity") {
          var actG = 1.35 * (tune.active || 1);
          room.hazardActive = actG;
          room.hazardActiveMax = actG;
          addToast("超重场启动 · 跳跃下坠更快");
        } else if (h === "crush") {
          var actC = 0.55 * (tune.active || 1);
          room.hazardActive = actC;
          room.hazardActiveMax = actC;
          room.hazardStruck = false;
          room.hazardX = groundFlatX(room, pcx, 72);
        } else if (h === "wind") {
          var actW = 2.1 * (tune.active || 1);
          room.hazardActive = actW;
          room.hazardActiveMax = actW;
        } else if (h === "void") {
          var actV = 1.75 * (tune.active || 1);
          room.hazardActive = actV;
          room.hazardActiveMax = actV;
          room.hazardX = groundFlatX(room, pcx, 72);
        } else if (h === "blight") {
          var actBt = 1.6 * (tune.active || 1);
          room.hazardActive = actBt;
          room.hazardActiveMax = actBt;
        }
      }
      return;
    }

    if (room.hazardActive > 0) {
      room.hazardActive = Math.max(0, room.hazardActive - dt);
      var elapsed = room.hazardActiveMax - room.hazardActive;
      if (h === "tide" || h === "frost") {
        var speed = h === "tide" ? 610 : 560;
        room.hazardX += room.hazardDir * speed * dt;
        if (room.hazardX > room.worldW + 40 || room.hazardX < -40) {
          room.hazardActive = 0;
          room.hazardT = 3.2 * (tune.rest || 1);
          room.hazardDir *= -1;
        } else if (room.hazardTick <= 0 && Math.abs(pcx - room.hazardX) < 31 && (p.y + p.h) > GY - 34) {
          room.hazardTick = 0.7;
          hazardHitPlayer((h === "tide" ? 12 : 10) + Math.floor(stage * (h === "tide" ? 0.85 : 0.75)), room.hazardX, 170);
        }
      } else if (h === "beam") {
        if (!room.hazardStruck && Math.abs(pcx - room.hazardX) < 17 && p.y + p.h > 0) {
          room.hazardStruck = true;
          hazardHitPlayer(15 + Math.floor(stage * 0.8), room.hazardX, 100);
        }
        if (room.hazardActive <= 0) room.hazardT = 2.9 * (tune.rest || 1);
      } else if (h === "bloom") {
        var prog = clamp(elapsed / room.hazardActiveMax, 0, 1);
        var rad = 16 + prog * 74;
        var ddx = pcx - room.hazardX;
        var ddy = (p.y + p.h * 0.5) - GY;
        if (!room.hazardStruck && Math.sqrt(ddx * ddx + ddy * ddy) <= rad + 8) {
          room.hazardStruck = true;
          hazardHitPlayer(12 + Math.floor(stage * 0.8), room.hazardX, 135);
        }
        if (room.hazardActive <= 0) room.hazardT = 3.0 * (tune.rest || 1);
      } else if (h === "storm") {
        for (var sj = 0; sj < room.hazardMarks.length; sj++) {
          var m2 = room.hazardMarks[sj];
          if (m2 && !m2.struck && elapsed >= m2.at) {
            m2.struck = true;
            spawnBolt(m2.x + (m2.seed - 0.5) * 24, -8, m2.x, GY, "#ffe46b", 0.3);
            spawnParticles(m2.x, GY - 4, 9, { color: "#fff3b0", speed: 135, life: 0.32, gravity: 120, size: 1 });
            if (Math.abs(pcx - m2.x) < 25) {
              hazardHitPlayer(14 + Math.floor(stage * 0.75), m2.x, 90);
            }
          }
        }
        if (room.hazardActive <= 0) room.hazardT = 3.3 * (tune.rest || 1);
      } else if (h === "gravity") {
        if (room.hazardActive <= 0) room.hazardT = 3.7 * (tune.rest || 1);
      } else if (h === "crush") {
        var cp = clamp(elapsed / room.hazardActiveMax, 0, 1);
        if (!room.hazardStruck && cp >= 0.55 && Math.abs(pcx - room.hazardX) < 44) {
          room.hazardStruck = true;
          hazardHitPlayer(16 + Math.floor(stage * 0.9), room.hazardX, 70);
          spawnParticles(room.hazardX, GY - 8, 14, { color: "#ffc05a", speed: 170, life: 0.4, gravity: 260, size: 1 });
          G.shake = Math.max(G.shake, 2.6);
          sfx("slam");
        }
        if (room.hazardActive <= 0) room.hazardT = 2.6 * (tune.rest || 1);
      } else if (h === "wind") {
        p.vx += room.hazardDir * 620 * dt;
        if (p.x <= 4 || p.x + p.w >= room.worldW - 4) {
          if (room.hazardTick <= 0) {
            room.hazardTick = 0.75;
            hazardHitPlayer(6 + Math.floor(stage * 0.5), room.hazardDir > 0 ? room.worldW - 10 : 10, 110);
          }
        }
        if (room.hazardActive <= 0) room.hazardT = 2.9 * (tune.rest || 1);
      } else if (h === "void") {
        var vxgap = room.hazardX - pcx;
        p.vx += clamp(vxgap * 4.0, -230, 230) * dt;
        if (Math.abs(vxgap) < 27 && room.hazardTick <= 0) {
          room.hazardTick = 0.65;
          hazardHitPlayer(8 + Math.floor(stage * 0.65), room.hazardX, 90);
        }
        if (room.hazardActive <= 0) room.hazardT = 2.8 * (tune.rest || 1);
      } else if (h === "blight") {
        if (p.y + p.h >= GY - 12 && room.hazardMarks) {
          for (var bm = 0; bm < room.hazardMarks.length; bm++) {
            var pool = room.hazardMarks[bm];
            if (Math.abs(pcx - pool.x) < 32 && room.hazardTick <= 0) {
              room.hazardTick = 0.65;
              hazardHitPlayer(9 + Math.floor(stage * 0.65), pool.x, 85);
              break;
            }
          }
        }
        if (room.hazardActive <= 0) room.hazardT = 2.8 * (tune.rest || 1);
      }
      return;
    }

    room.hazardT -= dt;
    if (room.hazardT <= 0) {
      room.hazardStruck = false;
      if (h === "tide" || h === "frost") {
        var wT = (h === "tide" ? 0.85 : 0.92) * (tune.warn || 1);
        room.hazardWarnMax = wT;
        room.hazardWarn = wT;
        if (h === "tide") room.hazardDir = pcx > room.worldW - 200 ? -1 : 1;
        else room.hazardDir = pcx > room.worldW / 2 ? -1 : 1;
      } else if (h === "beam") {
        var wB = 0.85 * (tune.warn || 1);
        room.hazardWarnMax = wB;
        room.hazardWarn = wB;
        room.hazardX = groundFlatX(room, pcx, 64);
      } else if (h === "bloom") {
        var wBl = 0.82 * (tune.warn || 1);
        room.hazardWarnMax = wBl;
        room.hazardWarn = wBl;
        room.hazardX = groundFlatX(room, pcx, 72);
      } else if (h === "storm") {
        var wS = 0.95 * (tune.warn || 1);
        room.hazardWarnMax = wS;
        room.hazardWarn = wS;
        room.hazardMarks = [];
        var span = 58;
        var baseX = pcx;
        for (var k = 0; k < 3; k++) {
          room.hazardMarks.push({
            x: groundFlatX(room, clamp(baseX + (k - 1) * span + (Math.random() * 28 - 14), 22, room.worldW - 22), 56),
            at: wS * (0.72 - k * 0.2),
            seed: Math.random(),
            struck: false
          });
        }
      } else if (h === "gravity") {
        var wG = 0.95 * (tune.warn || 1);
        room.hazardWarnMax = wG;
        room.hazardWarn = wG;
      } else if (h === "crush") {
        var wC = 1.05 * (tune.warn || 1);
        room.hazardWarnMax = wC;
        room.hazardWarn = wC;
        room.hazardX = groundFlatX(room, pcx, 72);
      } else if (h === "wind") {
        var wW = 0.82 * (tune.warn || 1);
        room.hazardWarnMax = wW;
        room.hazardWarn = wW;
        room.hazardDir = pcx > room.worldW / 2 ? -1 : 1;
      } else if (h === "void") {
        var wV = 0.95 * (tune.warn || 1);
        room.hazardWarnMax = wV;
        room.hazardWarn = wV;
        room.hazardX = groundFlatX(room, pcx, 76);
      } else if (h === "blight") {
        var wBt = 0.95 * (tune.warn || 1);
        room.hazardWarnMax = wBt;
        room.hazardWarn = wBt;
        room.hazardMarks = [];
        for (var b = 0; b < 3; b++) {
          room.hazardMarks.push({ x: groundFlatX(room, clamp(pcx + (b - 1) * 62 + (Math.random() * 22 - 11), 26, room.worldW - 26), 70), seed: Math.random() });
        }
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

  /* 武器选择：上下左右可滚动的胶囊（按轻/重/远程分行，←→ 同行移动，↑↓ 换行，Enter/空格确认） */
  var capsuleFocus = { slot: "main", row: 0, col: 0 };
  function renderSwapList() {
    if (!dom.swapList || !G.run) return;
    var groups = [["light", "轻武器"], ["heavy", "重武器"], ["ranged", "远程"]];
    var rows = groups.map(function (grp) { return Object.keys(WEAPONS).filter(function (key) { return WEAPONS[key].kind === grp[0]; }); });
    G.capsuleKeys = { main: rows, offhand: rows };
    G.capsuleWheelAcc = 0;
    capsuleFocus.slot = "main"; capsuleFocus.row = 0; capsuleFocus.col = 0;
    for (var ri = 0; ri < rows.length; ri++) {
      var ci = rows[ri].indexOf(G.run.weapon);
      if (ci >= 0) { capsuleFocus.row = ri; capsuleFocus.col = ci; break; }
    }
    var slotDefs = [["main", "主手", G.run.weapon], ["offhand", "副手", G.run.weapon2 || null]];
    dom.swapList.className = "cells-capsules";
    dom.swapList.innerHTML = '<div class="cells-capsule-cols">' + slotDefs.map(function (sd) {
      var slot = sd[0], cur = sd[2];
      return '<section class="cells-capsule-pane" data-capsule-pane="' + slot + '">' +
        '<h3 class="cells-capsule-pane__title">' + sd[1] + (slot === "offhand" && !cur ? ' <small>未装备（选一件）</small>' : "") + "</h3>" +
        groups.map(function (grp, gi) {
          return '<div class="cells-capsule-row" data-capsule-row="' + gi + '">' +
            '<span class="cells-capsule-row__label">' + grp[1] + "</span>" +
            '<div class="cells-capsule-row__pills" role="group" aria-label="' + sd[1] + ' · ' + grp[1] + '">' + rows[gi].map(function (key, ki) {
              var w = WEAPONS[key];
              var on = key === cur;
              return '<button type="button" class="cells-capsule' + (on ? " is-active" : "") + '" data-cells-swap-pick="' + key + '" data-capsule-slot="' + slot + '" data-capsule-row="' + gi + '" data-capsule-col="' + ki + '" aria-pressed="' + on + '" title="' + w.en + '">' +
                "<b>" + w.name + "</b><small>" + w.role + "</small></button>";
            }).join("") + "</div></div>";
        }).join("") + "</section>";
    }).join("") + "</div>" +
      '<div class="cells-capsule-skills" role="group" aria-label="技能槽选择">' + [0, 1].map(function (idx) {
        return '<div class="cells-capsule-skillrow"><span class="cells-capsule-skillrow__label">技能槽 ' + (idx + 1) + "</span>" +
          SKILL_POOL.map(function (sid) {
            var on = skillSlotId(idx) === sid;
            return '<button type="button" class="cells-capsule cells-capsule--skill' + (on ? " is-active" : "") + '" data-cells-skill-pick="' + sid + '" data-skill-slot="' + idx + '" aria-pressed="' + (on ? "true" : "false") + '"><b>' + SKILL_FULL[sid] + "</b></button>";
          }).join("") + "</div>";
      }).join("") + "</div>" +
      '<p class="cells-capsule-preview" data-cells-capsule-preview></p>';
    capsulePaintFocus(false);
  }
  function capsulePaintFocus(scroll) {
    if (!dom.swapList) return;
    var reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    var btns = dom.swapList.querySelectorAll(".cells-capsule[data-capsule-slot]");
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      var on = (b.getAttribute("data-capsule-slot") || "main") === capsuleFocus.slot && (+b.getAttribute("data-capsule-row")) === capsuleFocus.row && (+b.getAttribute("data-capsule-col")) === capsuleFocus.col;
      b.classList.toggle("is-focus", on);
      if (on && scroll && b.scrollIntoView) {
        try { b.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reduce ? "auto" : "smooth" }); }
        catch (err) { try { b.scrollIntoView(false); } catch (err2) { /* 旧浏览器无滚动 API */ } }
      }
    }
    var pv = dom.swapList.querySelector("[data-cells-capsule-preview]");
    var frows = G.capsuleKeys && G.capsuleKeys[capsuleFocus.slot || "main"];
    if (pv && frows && frows[capsuleFocus.row]) {
      var key = frows[capsuleFocus.row][capsuleFocus.col];
      var w = WEAPONS[key];
      if (w) {
        pv.innerHTML = "<b>" + w.name + '</b><span class="cells-capsule-preview__en">' + w.en + "</span><span>" + w.role + " · " + w.desc + "</span>";
        // 预览切换的淡入过渡：先移除再强制回流后加类，保证重复聚焦也会重播动画
        if (pv.classList) {
          pv.classList.remove("is-swap");
          if (!reduce && pv.offsetWidth) { /* 强制重排以重启动画 */ }
          pv.classList.add("is-swap");
        }
      }
    }
  }
  function moveCapsuleFocus(dir) {
    var keys = G.capsuleKeys && G.capsuleKeys[capsuleFocus.slot || "main"];
    if (!keys || !keys.length) return;
    var r = capsuleFocus.row, c = capsuleFocus.col;
    if (dir === "left") c = (c - 1 + keys[r].length) % keys[r].length;
    else if (dir === "right") c = (c + 1) % keys[r].length;
    else if (dir === "up" || dir === "down") {
      var nr = (r + (dir === "up" ? -1 : 1) + keys.length) % keys.length;
      c = Math.min(c, keys[nr].length - 1);
      r = nr;
    }
    capsuleFocus.row = r; capsuleFocus.col = c;
    capsulePaintFocus(true);
    sfx("ui");
  }
  /* 滚轮：按“轻→重→远程”展开成一维顺序跨行移动，行尾自动跳到下一行行首，首尾循环 */
  function moveCapsuleFocusFlat(delta) {
    var keys = G.capsuleKeys && G.capsuleKeys[capsuleFocus.slot || "main"];
    if (!keys || !keys.length) return;
    var total = 0, flat = 0, i, j;
    for (i = 0; i < keys.length; i++) {
      total += keys[i].length;
      if (i < capsuleFocus.row) flat += keys[i].length;
    }
    flat += capsuleFocus.col;
    flat = (flat + delta + total) % total;
    var r = 0, c = flat;
    for (i = 0; i < keys.length; i++) {
      if (c < keys[i].length) { r = i; break; }
      c -= keys[i].length;
    }
    capsuleFocus.row = r; capsuleFocus.col = c;
    capsulePaintFocus(true);
    sfx("ui");
  }
  function confirmCapsuleFocus() {
    var keys = G.capsuleKeys && G.capsuleKeys[capsuleFocus.slot || "main"];
    var row = keys && keys[capsuleFocus.row];
    var key = row && row[capsuleFocus.col];
    if (key) chooseSwapWeapon(key, capsuleFocus.slot || "main");
  }
  function toggleCapsuleSlot() {
    if (!G.capsuleKeys || !G.capsuleKeys.offhand) return;
    capsuleFocus.slot = capsuleFocus.slot === "offhand" ? "main" : "offhand";
    capsuleFocus.row = 0; capsuleFocus.col = 0;
    var cur = capsuleFocus.slot === "offhand" ? G.run.weapon2 : G.run.weapon;
    var rows = G.capsuleKeys[capsuleFocus.slot];
    for (var ri = 0; ri < rows.length; ri++) { var ci = cur ? rows[ri].indexOf(cur) : -1; if (ci >= 0) { capsuleFocus.row = ri; capsuleFocus.col = ci; break; } }
    capsulePaintFocus(true);
    sfx("ui");
  }

  function openSwap() {
    if (!G.run || (G.state !== "playing" && G.state !== "paused")) return;
    if (G.state === "playing") {
      if (G.pending || !player || player.dead) return;
      G.state = "paused";
      resetInput();
      dom.prompt.hidden = true;
      G.swapReturn = null;
    } else {
      G.swapReturn = G.overlay || "pause";
    }
    renderSwapList();
    showOverlay("swap");
    focusOverlay("cells-swap");
    sfx("ui");
  }

  function closeSwap() {
    if (G.overlay !== "swap") return;
    var back = G.swapReturn;
    G.swapReturn = null;
    if (back) {
      showOverlay(back);
      if (back === "pause") focusOverlay("cells-pause");
      else focusOverlay(back);
    } else {
      G.state = "playing";
      hideOverlays();
      resetInput();
      focusGame();
      updateHud(true);
    }
    sfx("ui");
  }

  function chooseSwapWeapon(key, slot) {
    if (!G.run || G.overlay !== "swap" || !WEAPONS[key]) { sfx("deny"); return; }
    if (slot === "offhand") {
      if (G.run.weapon2 !== key) {
        G.run.weapon2 = key; G.save.weapon2 = key; loadWeaponAtlas(key); writeSave();
        addToast("副手已装备：" + WEAPONS[key].name); sfx("buy");
      } else sfx("ui");
      closeSwap(); return;
    }
    if (player && player.offhandActive) restoreOffhand(G.run, player);
    if (key !== G.run.weapon) {
      G.run.weapon = key;
      G.save.weapon = key;
      loadWeaponAtlas(key);
      writeSave();
      G.selected = key;
      player.attack = null;
      player.comboStep = 0;
      player.comboTimer = 0;
      player.castLock = 0;
      player.parryT = 0;
      G.run.projectiles.length = 0;
      addToast("已切换：" + WEAPONS[key].name);
      sfx("buy");
    } else {
      sfx("ui");
    }
    closeSwap();
  }

  function chooseSkillSlot(idx, id) {
    if (!G.run || G.overlay !== "swap" || (idx !== 0 && idx !== 1) || SKILL_POOL.indexOf(id) === -1) { sfx("deny"); return; }
    G.run.skillSlots = normalizeSkillSlots(G.run.skillSlots);
    if (G.run.skillSlots[idx] === id) { sfx("ui"); return; }
    G.run.skillSlots[idx] = id;
    G.save.skillSlots = normalizeSkillSlots(G.save.skillSlots);
    G.save.skillSlots[idx] = id;
    writeSave();
    $$("[data-cells-skill-pick]").forEach(function (b) {
      if (Number(b.getAttribute("data-skill-slot")) !== idx) return;
      var on = b.getAttribute("data-cells-skill-pick") === id;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    });
    applyBindings();
    updateHud(true);
    addToast("技能槽 " + (idx + 1) + "：" + SKILL_FULL[id]);
    sfx("buy");
  }

  function openHelp() {
    if (G.overlay === "help") return;
    var fromPlaying = G.state === "playing";
    if (fromPlaying) {
      if (G.pending || !player || player.dead) return;
      pauseGame();
    }
    G.helpReturn = { state: G.state, overlay: G.overlay, resume: fromPlaying };
    showOverlay("help");
    focusOverlay("cells-help");
    sfx("ui");
  }

  function closeHelp() {
    if (G.overlay !== "help") return;
    var back = G.helpReturn;
    G.helpReturn = null;
    if (back && back.resume) { resumeGame(); sfx("ui"); return; }
    var overlay = back && back.overlay ? back.overlay : (G.state === "playing" ? null : "menu");
    var target = overlay ? (overlay.indexOf("cells-") === 0 ? overlay : "cells-" + overlay) : null;
    showOverlay(overlay || null);
    if (target) focusOverlay(target);
    else focusGame();
    sfx("ui");
  }

  function openSettings() {
    if (G.overlay === "settings") return;
    var fromPlaying = G.state === "playing";
    if (fromPlaying) {
      if (G.pending || !player || player.dead) return;
      pauseGame();
    } else if (G.state !== "menu" && G.state !== "paused") {
      return;
    }
    G.settingsReturn = { state: G.state, overlay: G.overlay, resume: fromPlaying };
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
    if (back && back.resume) { resumeGame(); sfx("ui"); return; }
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
      dom.pauseSummary.textContent = pw.name + " · 第 " + run.stage + "/" + STAGES.length + " 层 · " + WEAPONS[run.weapon].name + " · 击杀 " + run.kills + " · 已肃清 " + run.roomsCleared + " 间 · 用时 " + fmtTime(run.time);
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
    playSceneTransition("menu");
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
        if (info.duel) { duelReset(); return; }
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

  /* 最小秘密房（已确认）：每间战斗房 15% 隐藏秘密；普通 50 金，更佳秘密 100 金 + 30% 细胞 */
  function initRoomSecret(run, room) {
    room._secretInit = true;
    if (!room || room.type !== "combat") return;
    var rv = unit(((run.seed || 1) % 997) + run.stage * 37 + (run.roomIndex || 0) * 11, 991);
    if (rv >= 0.15) return;
    var w = room.worldW || 760;
    var sx = clamp(140 + unit(((run.seed || 1) % 991) + run.stage * 53 + (run.roomIndex || 0) * 7, 997) * Math.max(60, w - 280), 110, w - 110);
    if (groundAt(room, sx) == null) return;
    var shovel = false;
    [run.weapon, run.weapon2].forEach(function (k) { var ww = WEAPONS[k]; if (ww && ww.affixHas && ww.affixHas("更佳秘密")) shovel = true; });
    room.secret = { x: sx, found: false, gold: shovel ? 100 : 50, cellsChance: shovel ? 0.3 : 0, better: shovel };
  }
  function revealSecret(run, room, p) {
    var sec = room && room.secret;
    if (!sec || sec.found) return;
    sec.found = true;
    run.gold += sec.gold; if (p) p.goldPickT = 3;
    var txt = "+" + sec.gold + " 秘密金币";
    if (run.cells != null && sec.cellsChance > 0 && unit((run.seed || 1) + Math.floor(sec.x), 431) < sec.cellsChance) { run.cells += 1; txt += " +1 细胞"; }
    addToast("发现秘密：" + txt);
    spawnFloater(sec.x, (groundAt(room, sec.x) || GY) - 16, txt, "#ffd166", 9);
    spawnParticles(sec.x, (groundAt(room, sec.x) || GY) - 4, 18, { color: "#ffd166", speed: 180, life: 0.5, gravity: 160 });
    updateHud(true);
  }
  function drawSecret(room) {
    var sec = room && room.secret;
    if (!sec || sec.found) return;
    var gy = groundAt(room, sec.x); if (gy == null) return;
    ctx.save();
    ctx.strokeStyle = "rgba(0,0,0,.45)"; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(sec.x - 7, gy); ctx.lineTo(sec.x - 3, gy - 5); ctx.lineTo(sec.x, gy); ctx.lineTo(sec.x + 4, gy - 4); ctx.lineTo(sec.x + 8, gy); ctx.stroke();
    if (Math.sin((G.run && G.run.time || 0) * 3 + sec.x) > 0.6) rect(sec.x - 1, gy - 3, 2, 2, "rgba(255,209,102,.55)");
    ctx.restore();
  }

  function update(dt) {
    var run = G.run;
    if (!run || !player) return;
    if (run.room && !run.room._secretInit) initRoomSecret(run, run.room);
    run.time += dt;
    run.roomTime += dt;
    updatePlayer(dt);
    if (G.state !== "playing") return;
    if (G.pending) return;
    if (!DEV.freezeAI) updateEnemies(dt);
    if (G.state !== "playing" || G.pending) return;
    updateProjectiles(dt);
    updateBossMarks(run.room, dt);
    updateEnemyZones(run.room, dt);
    updateAllyZones(run.room, dt);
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
  /* 装饰循环按世界宽度铺开，画布只画 [cam, cam + W]：draw() 里更新可见 x 区间，循环据此跳过屏幕外的元素 */
  var VIEW_X0 = -1e9, VIEW_X1 = 1e9;

  function rect(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  function dot(x, y, r, color, alpha) {
    ctx.save();
    if (alpha != null) ctx.globalAlpha *= alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.4, r), 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  function line(x1, y1, x2, y2, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width || 1;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  var LABEL_FONTS = {};
  function drawLabel(text, x, y, color, size) {
    var s = size || 8;
    ctx.font = LABEL_FONTS[s] || (LABEL_FONTS[s] = "700 " + s + "px ui-monospace, 'Cascadia Mono', 'Courier New', monospace");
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

  /* ---------- 美术工具：分层描边 / 阴影 / 高光 ---------- */
  function shade(hex, amt) {
    var h = String(hex || "#ffffff").replace("#", "");
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    if (h.length !== 6) return hex || "#ffffff";
    var n = parseInt(h, 16);
    if (!isFinite(n)) return hex || "#ffffff";
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    var f = function (v) { return Math.max(0, Math.min(255, Math.round(v + (amt >= 0 ? (255 - v) * amt : v * amt)))); };
    return "rgb(" + f(r) + "," + f(g) + "," + f(b) + ")";
  }
  function artPoly(points, fill, edge, lw) {
    if (!points || !points.length) return;
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (var i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
    ctx.closePath();
    if (edge) {
      ctx.strokeStyle = edge;
      ctx.lineWidth = lw || 1.4;
      ctx.lineJoin = "round";
      ctx.stroke();
    }
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function artEllipse(cx, cy, rx, ry, fill, edge, lw) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, Math.max(0.5, rx), Math.max(0.5, ry), 0, 0, TAU);
    if (edge) {
      ctx.strokeStyle = edge;
      ctx.lineWidth = lw || 1.4;
      ctx.stroke();
    }
    ctx.fillStyle = fill;
    ctx.fill();
  }
  function artStroke(points, color, width) {
    if (!points || points.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (var i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
    ctx.strokeStyle = color;
    ctx.lineWidth = width || 1;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
  }
  function artGlowLine(x1, y1, x2, y2, color, width, alpha) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    line(x1, y1, x2, y2, rgba(color, alpha == null ? 0.35 : alpha), width + 2);
    line(x1, y1, x2, y2, rgba("#ffffff", (alpha == null ? 0.35 : alpha) * 0.75), Math.max(1, width * 0.5));
    ctx.restore();
  }
  function drawStar4(x, y, r, color, alpha) {
    ctx.save();
    ctx.globalAlpha *= alpha == null ? 1 : alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.lineTo(x + r * 0.26, y - r * 0.26);
    ctx.lineTo(x + r, y);
    ctx.lineTo(x + r * 0.26, y + r * 0.26);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r * 0.26, y + r * 0.26);
    ctx.lineTo(x - r, y);
    ctx.lineTo(x - r * 0.26, y - r * 0.26);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawSkyFx(bio, time, camX) {
    var kind = bio.kind || "keep";
    // 云带 / 极光 / 能量幕
    for (var ci = 0; ci < 5; ci++) {
      var cw = 120 + unit(ci, 91) * 150;
      var cx = mod(ci * 137 + unit(ci, 92) * 90 - camX * 0.11 - time * (2 + ci * 0.5), W + 260) - 130;
      var cy = 22 + unit(ci, 93) * 92;
      ctx.fillStyle = rgba(ci % 2 ? bio.mid : bio.far, 0.035 + 0.018 * Math.sin(time * 0.4 + ci));
      ctx.beginPath();
      ctx.ellipse(cx, cy, cw, 8 + unit(ci, 94) * 7, 0.06 * (ci % 2 ? 1 : -1), 0, TAU);
      ctx.fill();
      ctx.fillStyle = rgba(bio.fog, 0.045);
      ctx.beginPath();
      ctx.ellipse(cx + 38, cy + 6, cw * 0.62, 4 + unit(ci, 95) * 3, 0, 0, TAU);
      ctx.fill();
    }
    // 斜向体积光柱：优先用复刻包 godray 贴图的透明通道，按群系色重新着色
    var rayN = kind === "genesis" || kind === "sanctum" ? 4 : 3;
    for (var ri = 0; ri < rayN; ri++) {
      var rx = mod(ri * 157 + 72 - camX * 0.07, W + 180) - 90;
      var rw = 26 + unit(ri, 96) * 46;
      var a = 0.045 + 0.025 * Math.sin(time * 0.55 + ri * 1.8);
      var rayArt = cellTinted("godray-" + (ri % 3), bio.accent);
      if (rayArt) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = 0.10 + 0.035 * Math.sin(time * 0.55 + ri * 1.8);
        ctx.translate(rx - 46, -42);
        ctx.rotate((ri % 2 ? -0.15 : 0.10) + Math.sin(time * 0.16 + ri) * 0.03);
        ctx.drawImage(rayArt, 0, 0, 238, 292);
        ctx.restore();
        continue;
      }
      var rg = ctx.createLinearGradient(rx, 0, rx + 82, GY * 0.86);
      rg.addColorStop(0, rgba(bio.accent, a * 2.1));
      rg.addColorStop(0.72, rgba(bio.glow, a));
      rg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(rx, 0); ctx.lineTo(rx + rw, 0); ctx.lineTo(rx + rw + 86, GY * 0.84); ctx.lineTo(rx + 46, GY * 0.84);
      ctx.closePath(); ctx.fill();
    }
    // 远景能量裂隙 / 星环
    if (kind === "void" || kind === "genesis" || kind === "amber" || kind === "chime") {
      var sx = W * 0.68 - camX * 0.05;
      var sy = 74;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.strokeStyle = rgba(bio.accent, 0.16 + 0.06 * Math.sin(time * 0.8));
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 54 + Math.sin(time * 0.45) * 2, 18, -0.28, 0, TAU);
      ctx.stroke();
      ctx.strokeStyle = rgba(bio.glow, 0.1);
      ctx.beginPath();
      ctx.ellipse(0, 0, 31, 9, 0.35, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    // 飘落粒子
    var motes = kind === "hail" ? 22 : kind === "ember" || kind === "kiln" ? 18 : 14;
    for (var mi = 0; mi < motes; mi++) {
      var mx = mod(unit(mi, 101) * 560 - camX * 0.2 + time * (kind === "hail" ? -9 : 3), W + 40) - 20;
      var my = mod(unit(mi, 102) * 200 + time * (kind === "hail" ? 34 : 5 + unit(mi, 103) * 8), GY + 12);
      var ma = 0.12 + 0.22 * unit(mi, 104);
      if (kind === "hail") line(mx, my, mx - 1.4, my + 4, rgba("#d8f4ff", ma), 0.8);
      else if (kind === "ember" || kind === "kiln") rect(mx, my, 1.5, 1.5, rgba(mi % 2 ? "#ffb454" : bio.accent, ma));
      else rect(mx, my, 1, 1 + (mi % 3 === 0 ? 1 : 0), rgba(bio.glow, ma));
    }
  }

  function drawGroundDressing(room, time) {
    var bio = BIOMES[room.biome];
    var w = room.worldW;
    // 地面苔藓/草簇与发光裂缝（跟随实体地块顶面，峡谷处跳过）
    for (var i = 0; i < 52; i++) {
      var x = 14 + i * 37 + unit(i, 131) * 18;
      if (x > w - 16) break;
      if (x + 14 < VIEW_X0 || x > VIEW_X1) continue;
      var top = groundAt(room, x + 4);
      if (top == null) continue;
      var s = unit(i, 132);
      if (s > 0.28) {
        var h = 2 + unit(i, 133) * 5;
        var sway = Math.sin(time * 1.7 + i) * 1.2;
        artStroke([[x, top], [x + sway, top - h * 0.55], [x + sway * 1.5 + 1, top - h]], rgba(bio.tileTop, 0.75), 1.1);
        if (s > 0.72) rect(x + 2, top - h * 0.6, 1.5, 1.5, rgba(bio.accent, 0.68));
      }
      if (s < 0.2) {
        artStroke([[x, top + 4], [x + 6, top + 3], [x + 11, top + 6]], rgba(bio.glow, 0.26 + 0.08 * Math.sin(time * 1.2 + i)), 0.8);
      }
    }
    drawTerrain(room, time);
    // 平台装饰：苔边、垂藤、铆钉
    room.platforms.forEach(function (pl, pi) {
      if (pl.x + pl.w < VIEW_X0 || pl.x > VIEW_X1) return;
      for (var px = pl.x + 4; px < pl.x + pl.w - 3; px += 8) {
        var ps = unit(Math.floor(px), 141 + pi);
        if (ps > 0.58) {
          var ph = 1.5 + unit(Math.floor(px) + pi, 142) * 3.5;
          var psway = Math.sin(time * 1.9 + px * 0.08) * 1.1;
          artStroke([[px, pl.y], [px + psway, pl.y - ph]], rgba(bio.tileTop, 0.8), 1);
        }
        if (ps < 0.2) {
          var vh = 5 + unit(Math.floor(px), 143) * 9;
          rect(px, pl.y + 6, 1.2, vh, rgba(bio.accent, 0.24));
          rect(px + Math.sin(time * 1.4 + px) * 1.2, pl.y + 6 + vh, 1.6, 1.6, rgba(bio.glow, 0.35));
        } else if (ps > 0.9) {
          rect(px, pl.y + 1, 1.6, 1.6, rgba("#ffffff", 0.25));
        }
      }
      // 平台底部阴影与边缘发光
      var pg = ctx.createLinearGradient(0, pl.y + 6, 0, pl.y + 19);
      pg.addColorStop(0, "rgba(0,0,0,.32)");
      pg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = pg;
      ctx.fillRect(pl.x, pl.y + 6, pl.w, 13);
      rect(pl.x + 2, pl.y, Math.min(pl.w - 4, 10), 1, rgba(bio.accent, 0.42));
    });
  }

  function drawForegroundFx(room, time) {
    var bio = BIOMES[room.biome];
    var viewX = camera.x;
    // 低处流雾：复刻包 fog.png 的云团透明通道，按群系辉光色着色
    var fogTone = cellTinted("fog", bio.glow);
    if (fogTone) {
      for (var f = 0; f < 2; f++) {
        var fx = viewX - 110 + mod(f * 248 + time * (7 + f * 4), W + 260);
        ctx.save();
        ctx.globalAlpha = f === 0 ? 0.15 : 0.09;
        ctx.drawImage(fogTone, fx, GY - 86 + f * 18, 300, 128);
        ctx.restore();
      }
    } else {
      for (var f0 = 0; f0 < 2; f0++) {
        var fy = GY - 18 + f0 * 12;
        var fg = ctx.createLinearGradient(0, fy, 0, fy + 30);
        fg.addColorStop(0, "rgba(0,0,0,0)");
        fg.addColorStop(0.55, rgba(bio.fog, f0 === 0 ? 0.16 : 0.11));
        fg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = fg;
        ctx.fillRect(0, fy, room.worldW, 30);
      }
    }
    // 暖色群系的贴地烟霭：来自复刻包 smokeA / smokeB
    var kind = bio.kind || "keep";
    var smokeKey = kind === "amber" || kind === "clock" ? "smoke-amber"
      : kind === "ember" || kind === "forge" || kind === "starforge" ? "smoke-red" : "";
    var smokeArt = smokeKey ? cellArt(smokeKey) : null;
    if (smokeArt) {
      for (var sf = 0; sf < 2; sf++) {
        var sx = viewX - 80 + mod(sf * 236 + time * (10 + sf * 5), W + 240);
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        ctx.globalAlpha = sf === 0 ? 0.18 : 0.11;
        ctx.drawImage(smokeArt, sx, GY - 88 + sf * 14, 250, 118);
        ctx.restore();
      }
    }
    // 前景草叶剪影
    for (var i = 0; i < 26; i++) {
      var x = mod(i * 53 + 11, room.worldW);
      if (x + 6 < VIEW_X0 || x > VIEW_X1) continue;
      var h = 5 + unit(i, 151) * 9;
      var sway = Math.sin(time * 1.3 + i * 0.9) * 2;
      artStroke([[x, H - 1], [x + sway * 0.4, H - h * 0.65], [x + sway, H - h]], rgba("#02080c", 0.5), 1.4);
    }
    // 漂浮光尘
    for (var m = 0; m < 22; m++) {
      var mx = mod(unit(m, 152) * 620 - time * (2 + unit(m, 153) * 5), room.worldW + 60) - 30;
      if (mx + 4 < VIEW_X0 || mx - 4 > VIEW_X1) continue;
      var my = GY - 12 - mod(unit(m, 154) * 170 + time * (4 + unit(m, 155) * 9), 170);
      var ma = 0.12 + 0.24 * (0.5 + 0.5 * Math.sin(time * (0.8 + unit(m, 156)) + m * 2.3));
      glow(mx, my, 2.5, bio.glow, ma * 0.35);
      rect(mx, my, 1.2, 1.2, rgba(bio.glow, ma));
    }
  }

  var SKY_GRADS = {};
  function drawSky(bio, time, camX) {
    var skyArt = cellArt("grad:" + bio.kind);
    if (skyArt) {
      ctx.drawImage(skyArt, 0, 0, W, GY + 16);
      var shadeGrad = SKY_GRADS["shade:" + bio.kind];
      if (!shadeGrad) {
        shadeGrad = ctx.createLinearGradient(0, 0, 0, GY + 16);
        shadeGrad.addColorStop(0, "rgba(0,0,0,.16)");
        shadeGrad.addColorStop(0.55, "rgba(0,0,0,0)");
        shadeGrad.addColorStop(1, "rgba(0,0,0,.10)");
        SKY_GRADS["shade:" + bio.kind] = shadeGrad;
      }
      ctx.fillStyle = shadeGrad;
      ctx.fillRect(0, 0, W, GY + 16);
    } else {
      var grad = SKY_GRADS["sky:" + bio.kind];
      if (!grad) {
        grad = ctx.createLinearGradient(0, 0, 0, GY + 8);
        grad.addColorStop(0, bio.sky);
        grad.addColorStop(0.55, bio.sky2);
        grad.addColorStop(1, bio.mid);
        SKY_GRADS["sky:" + bio.kind] = grad;
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, GY + 16);
    }
    // 巨大冷光/月轮
    var haloArt = cellTinted("glow", bio.accent);
    if (haloArt) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = 0.26;
      ctx.drawImage(haloArt, 18, -8, 112, 112);
      ctx.restore();
    } else {
      glow(74, 48, 34, bio.accent, 0.06);
    }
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
    drawSkyFx(bio, time, camX);
    var fog = SKY_GRADS["fog:" + bio.kind];
    if (!fog) {
      fog = ctx.createLinearGradient(0, GY - 30, 0, GY + 2);
      fog.addColorStop(0, "rgba(0,0,0,0)");
      fog.addColorStop(1, bio.fog);
      SKY_GRADS["fog:" + bio.kind] = fog;
    }
    ctx.fillStyle = fog;
    ctx.fillRect(0, GY - 30, W, 32);
  }

  function drawFarModern(bio, time, camX) {
    var kind = bio.kind;
    if (["moss", "hive", "kiln", "chime", "sanctum", "echo", "hail", "amber", "void", "genesis"].indexOf(kind) < 0) return false;
    var i, x, y, h, w, k;
    if (kind === "moss") {
      for (i = 0; i < 6; i++) {
        x = mod(i * 168 - camX * 0.2, 960) - 80;
        h = 90 + unit(i, 11) * 80;
        rect(x, GY - h, 34, h, bio.far);
        rect(x + 5, GY - h - 8, 24, 9, bio.mid);
        // 水车
        ctx.save(); ctx.translate(x + 26, GY - 62); ctx.rotate(time * 0.28 + i);
        ctx.strokeStyle = rgba(bio.mid, 0.8); ctx.lineWidth = 4;
        ctx.beginPath(); ctx.arc(0, 0, 26, 0, TAU); ctx.stroke();
        for (k = 0; k < 6; k++) line(0, 0, Math.cos(k / 6 * TAU) * 26, Math.sin(k / 6 * TAU) * 26, rgba(bio.accent, 0.35), 2);
        ctx.restore();
        // 垂苔
        for (k = 0; k < 3; k++) rect(x + 6 + k * 10, GY - h + 10 + Math.sin(time + k + i) * 2, 3, 30 + unit(i + k, 12) * 24, rgba(bio.accent, 0.25));
      }
      for (i = 0; i < 9; i++) {
        x = mod(i * 111 - camX * 0.35, 850) - 20;
        rect(x, GY - 14 - unit(i, 13) * 34 + Math.sin(time * 1.3 + i) * 3, 2, 2, rgba(bio.glow, 0.45));
      }
    } else if (kind === "hive") {
      for (i = 0; i < 9; i++) {
        x = mod(i * 108 - camX * 0.22, 900) - 50;
        y = 8 + unit(i, 21) * 80;
        h = 34 + unit(i, 22) * 44;
        ctx.save();
        ctx.translate(x, y);
        ctx.fillStyle = rgba(bio.far, 0.92);
        ctx.beginPath();
        for (k = 0; k < 6; k++) { var a = k / 6 * TAU + Math.PI / 6; var px = Math.cos(a) * 19; var py = Math.sin(a) * 19; if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = rgba(bio.glow, 0.18 + 0.08 * Math.sin(time * 2 + i));
        ctx.beginPath(); ctx.arc(0, 0, 9, 0, TAU); ctx.fill();
        ctx.restore();
        rect(x - 2, y + 18, 4, h, rgba(bio.mid, 0.55));
        for (k = 0; k < 3; k++) rect(x + (k - 1) * 11, y + 24 + k * 15, 3, 3, rgba(bio.accent, 0.42));
      }
      // 蜂群光点
      for (i = 0; i < 12; i++) {
        var bx = mod(time * (26 + i % 3 * 8) + i * 79 - camX * 0.4, 900);
        var by2 = 60 + Math.sin(time * 3 + i) * 30 + unit(i, 23) * 120;
        rect(bx, by2, 2, 1, rgba(bio.glow, 0.55));
        rect(bx + 2, by2 - 1, 1, 3, rgba(bio.accent, 0.4));
      }
    } else if (kind === "kiln") {
      for (i = 0; i < 5; i++) {
        x = mod(i * 190 - camX * 0.2, 960) - 90;
        h = 120 + unit(i, 31) * 70;
        ctx.fillStyle = bio.far;
        ctx.beginPath(); ctx.moveTo(x - 30, GY); ctx.lineTo(x, GY - h); ctx.lineTo(x + 42, GY); ctx.closePath(); ctx.fill();
        ctx.fillStyle = rgba(bio.glow, 0.26 + 0.12 * Math.sin(time * 2.3 + i));
        ctx.beginPath(); ctx.ellipse(x + 5, GY - 42, 16, 30, 0, 0, TAU); ctx.fill();
        for (k = 0; k < 4; k++) rect(x - 10 + k * 10, GY - 54 - k * 4, 4, 30, rgba(bio.mid, 0.4));
      }
      for (i = 0; i < 18; i++) {
        var kx = mod(i * 61 - camX * 0.36, 850);
        var ky = GY - 20 - mod(time * (12 + i % 5 * 6) + i * 17, 130);
        rect(kx, ky, 2, 2, rgba(bio.glow, 0.35 + 0.35 * Math.sin(time * 4 + i)));
      }
    } else if (kind === "chime") {
      for (i = 0; i < 4; i++) {
        x = mod(i * 230 - camX * 0.18, 980) - 100;
        h = 150 + unit(i, 41) * 70;
        rect(x, GY - h, 5, h, rgba(bio.far, 0.85));
        rect(x - 26, GY - h, 57, 7, bio.far);
        for (k = 0; k < 3; k++) {
          var swing = Math.sin(time * 1.8 + i + k) * 5;
          var cy = GY - h + 12 + k * 13;
          var cw = 12 - k * 3;
          ctx.fillStyle = rgba(bio.mid, 0.78 - k * 0.12);
          ctx.beginPath(); ctx.moveTo(x + swing - cw, cy); ctx.lineTo(x + swing + cw, cy); ctx.lineTo(x + swing + cw + 2, cy + 22); ctx.lineTo(x + swing - cw - 2, cy + 22); ctx.closePath(); ctx.fill();
          rect(x + swing - 1, cy + 22, 3, 5, rgba(bio.accent, 0.55));
          ctx.strokeStyle = rgba(bio.accent, 0.18);
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(x + swing, cy + 14, 18 + Math.sin(time * 3 + k) * 2, 0.2, Math.PI - 0.2); ctx.stroke();
        }
      }
    } else if (kind === "sanctum") {
      for (i = 0; i < 5; i++) {
        x = mod(i * 178 - camX * 0.19, 950) - 80;
        h = 100 + unit(i, 51) * 70;
        ctx.strokeStyle = rgba(bio.mid, 0.72);
        ctx.lineWidth = 9 + (i % 2) * 3;
        ctx.beginPath();
        ctx.arc(x + 44, GY, 46, Math.PI, Math.PI * 2);
        ctx.stroke();
        rect(x, GY - 80, 7, 80, bio.far);
        rect(x + 80, GY - 74, 7, 74, bio.far);
        for (k = 0; k < 4; k++) rect(x + 12 + k * 18, GY - 52 - (k % 2) * 22, 2, 22 + (k % 2) * 22, rgba(bio.accent, 0.2));
        glow(x + 44, GY - 58, 20, bio.glow, 0.1 + 0.05 * Math.sin(time * 2.7 + i));
      }
      for (i = 0; i < 9; i++) {
        var sx = mod(i * 97 - camX * 0.33, 860);
        var sy = 40 + unit(i, 53) * 170 + Math.sin(time * 1.6 + i) * 4;
        rect(sx, sy, 3, 3, rgba(bio.glow, 0.55));
        rect(sx - 5, sy + 1, 13, 1, rgba(bio.accent, 0.22));
      }
    } else if (kind === "echo") {
      // 拱形书架长廊
      for (i = 0; i < 6; i++) {
        x = mod(i * 160 - camX * 0.2, 960) - 40;
        h = 110 + unit(i, 61) * 80;
        rect(x, GY - h, 90, h, rgba(bio.far, 0.9));
        for (var fl = 0; fl < 5; fl++) {
          rect(x + 8, GY - h + 10 + fl * 22, 74, 4, rgba(bio.mid, 0.75));
          for (k = 0; k < 7; k++) {
            var bw = 4 + Math.floor(unit(i * 7 + fl * 3 + k, 62) * 5);
            rect(x + 11 + k * 10, GY - h + 14 + fl * 22 - bw * 2, 4, bw * 2, rgba(k % 3 === 0 ? bio.accent : bio.mid, 0.55));
          }
        }
      }
      // 回声涟漪
      ctx.save();
      for (i = 0; i < 4; i++) {
        var rx = 180 + i * 190 - camX * 0.28;
        ctx.strokeStyle = rgba(bio.glow, 0.18 + 0.1 * Math.sin(time * 1.7 + i));
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(rx, GY - 110, 24 + mod(time * 12 + i * 9, 22), -1.2, 1.2); ctx.stroke();
        ctx.beginPath(); ctx.arc(rx, GY - 110, 42 + mod(time * 12 + i * 9, 22), -0.9, 0.9); ctx.stroke();
      }
      ctx.restore();
    } else if (kind === "hail") {
      for (i = 0; i < 6; i++) {
        x = mod(i * 166 - camX * 0.22, 950) - 80;
        h = 120 + unit(i, 71) * 90;
        ctx.fillStyle = bio.far;
        ctx.beginPath(); ctx.moveTo(x - 20, GY); ctx.lineTo(x + 8, GY - h); ctx.lineTo(x + 38, GY); ctx.closePath(); ctx.fill();
        ctx.fillStyle = rgba(bio.accent, 0.18);
        ctx.beginPath(); ctx.moveTo(x + 8, GY - h); ctx.lineTo(x + 20, GY - h * 0.55); ctx.lineTo(x - 2, GY - h * 0.45); ctx.closePath(); ctx.fill();
        rect(x + 6, GY - h + 12, 4, h * 0.4, rgba("#ffffff", 0.22));
      }
      for (i = 0; i < 16; i++) {
        var hx = mod(i * 83 - camX * 0.4 - time * 40, 860);
        var hy = mod(i * 53 + time * 230, 180);
        line(hx, hy, hx - 4, hy + 12, rgba(bio.accent, 0.32), 1);
      }
    } else if (kind === "amber") {
      for (i = 0; i < 6; i++) {
        x = mod(i * 152 - camX * 0.22, 940) - 70;
        h = 100 + unit(i, 81) * 110;
        var aw = 26 + unit(i, 82) * 20;
        ctx.fillStyle = rgba(bio.mid, 0.72);
        ctx.beginPath();
        ctx.moveTo(x, GY); ctx.lineTo(x + aw * 0.35, GY - h * 0.72); ctx.lineTo(x + aw * 0.55, GY - h); ctx.lineTo(x + aw * 0.74, GY - h * 0.64); ctx.lineTo(x + aw, GY);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = rgba(bio.glow, 0.22 + 0.08 * Math.sin(time * 1.6 + i));
        ctx.beginPath(); ctx.moveTo(x + aw * 0.35, GY - h * 0.65); ctx.lineTo(x + aw * 0.55, GY - h * 0.9); ctx.lineTo(x + aw * 0.62, GY - h * 0.5); ctx.closePath(); ctx.fill();
        for (k = 0; k < 3; k++) rect(x + 4 + k * 6, GY - 24 - k * 18, 2, 18, rgba(bio.accent, 0.2));
      }
      // 悬浮琥珀
      for (i = 0; i < 8; i++) {
        var fx = mod(i * 130 - camX * 0.36, 850);
        var fy = 50 + unit(i, 83) * 140 + Math.sin(time * 1.5 + i) * 5;
        glow(fx, fy, 9, bio.glow, 0.14);
        rect(fx - 3, fy - 4, 6, 8, rgba(bio.glow, 0.38));
        rect(fx - 1, fy - 2, 2, 2, rgba("#fff5d0", 0.65));
      }
    } else if (kind === "void") {
      // 远景星云与星门碎片
      ctx.save();
      for (i = 0; i < 26; i++) {
        x = mod(i * 137 - camX * 0.12, 960);
        y = 16 + unit(i, 91) * 190;
        var tw = 0.35 + 0.45 * Math.sin(time * 2 + i * 2.3);
        rect(x, y, 2, 2, rgba(bio.accent, 0.55 * tw));
      }
      ctx.fillStyle = rgba(bio.mid, 0.35);
      ctx.beginPath(); ctx.ellipse(260 - camX * 0.12, 120, 150, 42, -0.3, 0, TAU); ctx.fill();
      ctx.fillStyle = rgba(bio.glow, 0.16);
      ctx.beginPath(); ctx.ellipse(650 - camX * 0.12, 150, 180, 52, 0.25, 0, TAU); ctx.fill();
      ctx.restore();
      for (i = 0; i < 4; i++) {
        x = mod(i * 240 - camX * 0.2, 960) - 90;
        y = GY - 90 - unit(i, 92) * 70;
        ctx.save();
        ctx.translate(x + 26, y);
        ctx.rotate(time * 0.12 + i * 0.7);
        ctx.strokeStyle = rgba(bio.far, 0.9);
        ctx.lineWidth = 5;
        ctx.strokeRect(-26, -20, 52, 40);
        ctx.fillStyle = rgba(bio.glow, 0.16);
        ctx.fillRect(-21, -15, 42, 30);
        ctx.restore();
      }
      for (i = 0; i < 6; i++) {
        x = mod(i * 170 - camX * 0.28, 900) - 50;
        rect(x, GY - 40 - unit(i, 93) * 60, 4, 40 + unit(i, 93) * 60, rgba(bio.far, 0.75));
        rect(x - 4, GY - 44 - unit(i, 93) * 60, 12, 4, rgba(bio.mid, 0.6));
      }
    } else {
      // genesis 星海巨树
      for (i = 0; i < 18; i++) {
        x = mod(i * 149 - camX * 0.1, 960);
        y = 14 + unit(i, 101) * 170;
        rect(x, y, 2, 2, rgba(bio.accent, 0.35 + 0.3 * Math.sin(time * 2.4 + i * 1.7)));
      }
      ctx.save();
      ctx.fillStyle = rgba(bio.mid, 0.42);
      ctx.beginPath(); ctx.ellipse(480 - camX * 0.1, 90, 220, 54, 0.1, 0, TAU); ctx.fill();
      ctx.restore();
      // 中央生命树
      var tx = 520 - camX * 0.17;
      rect(tx - 14, GY - 140, 28, 140, rgba(bio.far, 0.95));
      rect(tx - 44, GY - 92, 32, 8, rgba(bio.far, 0.9));
      rect(tx + 12, GY - 116, 38, 8, rgba(bio.far, 0.9));
      rect(tx - 74, GY - 150, 16, 60, rgba(bio.far, 0.75));
      rect(tx + 52, GY - 166, 14, 50, rgba(bio.far, 0.75));
      glow(tx, GY - 172, 52, bio.glow, 0.12 + 0.04 * Math.sin(time * 1.5));
      for (i = 0; i < 9; i++) {
        var pa = i / 9 * TAU + time * 0.12;
        var px2 = tx + Math.cos(pa) * (46 + (i % 3) * 20);
        var py2 = GY - 170 + Math.sin(pa) * 30;
        rect(px2 - 8, py2 - 6, 16, 12, rgba(bio.mid, 0.65));
        rect(px2 - 4, py2 - 3, 6, 4, rgba(bio.glow, 0.35));
      }
      for (i = 0; i < 3; i++) {
        x = mod(i * 340 - camX * 0.25, 960) - 80;
        h = 100 + i * 22;
        ctx.fillStyle = rgba(bio.far, 0.5);
        ctx.beginPath(); ctx.moveTo(x - 34, GY); ctx.lineTo(x, GY - h); ctx.lineTo(x + 34, GY); ctx.closePath(); ctx.fill();
      }
    }
    return true;
  }

  function drawFar(bio, time, camX) {
    if (drawFarModern(bio, time, camX)) return;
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

  function drawTorch(x, time, i, bio, gy) {
    var yy = gy == null ? GY : gy;
    rect(x - 1, yy - 22, 2, 22, "#2a2019");
    rect(x - 4, yy - 23, 8, 2, "#5a4030");
    var f = Math.sin(time * 8 + i * 2.1);
    glow(x, yy - 27, 12 + f * 1.5, bio.glow, 0.1);
    rect(x - 2, yy - 29 + f * 0.5, 4, 6, rgba(bio.glow, 0.85));
    rect(x - 1, yy - 32 - f, 2, 5, rgba("#ffe6a8", 0.85));
    rect(x - 3, yy - 20, 6, 2, "#5a4030");
  }

  /* 背景起伏：两层山脊剪影 + 牢房拱廊、二层廊桥与吊笼，形成上下层次和牢房感 */
  function drawRoomRelief(room, time) {
    var bio = BIOMES[room.biome];
    var seed = room.seed || (((room.stage || 1) * 97 + (room.worldW | 0)) >>> 0);
    ctx.save();
    for (var layer = 0; layer < 2; layer++) {
      var step = layer ? 58 : 84;
      var baseH = layer ? 96 : 54, amp = layer ? 58 : 40;
      ctx.fillStyle = rgba(layer ? bio.mid : bio.far, layer ? 0.55 : 0.4);
      ctx.beginPath();
      var x0 = Math.floor((VIEW_X0 - step * 2) / step) * step;
      ctx.moveTo(x0, GY + 2);
      for (var x = x0; x <= VIEW_X1 + step * 2; x += step) {
        var k = Math.floor(x / step) + layer * 37;
        var hh = baseH + Math.sin(k * 0.55 + (seed % 100) * 0.05 + layer * 1.7) * amp * 0.6 + (unit(k, 210 + layer) - 0.5) * amp;
        if (unit(k, 220 + layer) > 0.8) hh *= 0.42;
        ctx.lineTo(x, GY - Math.max(16, hh));
      }
      ctx.lineTo(VIEW_X1 + step * 2, GY + 2);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
    var bay = 168;
    ctx.save();
    var b0 = Math.floor(VIEW_X0 / bay) * bay;
    for (var bx = b0 - bay; bx < VIEW_X1 + bay; bx += bay) {
      var bi = Math.floor(bx / bay) + (seed % 7);
      var archTop = GY - 142 - (unit(bi, 230) > 0.5 ? 16 : 0);
      ctx.fillStyle = rgba(bio.tileDark, 0.72);
      ctx.fillRect(bx, archTop, 9, GY - archTop);
      ctx.fillStyle = rgba(bio.tileTop, 0.16);
      ctx.fillRect(bx, archTop, 2, GY - archTop);
      if (unit(bi, 231) > 0.25) {
        ctx.strokeStyle = rgba(bio.tileTop, 0.34);
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(bx + 9, archTop + 24); ctx.quadraticCurveTo(bx + bay / 2, archTop - 26, bx + bay, archTop + 24); ctx.stroke();
        for (var gx = bx + 24; gx < bx + bay - 10; gx += 15) { ctx.beginPath(); ctx.moveTo(gx, archTop + 18); ctx.lineTo(gx, GY - 2); ctx.stroke(); }
        ctx.strokeStyle = rgba(bio.tileDark, 0.8); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(bx + 12, archTop + 42); ctx.lineTo(bx + bay - 2, archTop + 42); ctx.stroke();
      }
      if (unit(bi, 232) > 0.45) {
        var walkY = GY - 178 - unit(bi, 233) * 20;
        rect(bx + 14, walkY, bay - 18, 4, rgba(bio.tile, 0.55));
        rect(bx + 14, walkY, bay - 18, 1, rgba(bio.tileTop, 0.32));
        ctx.strokeStyle = rgba(bio.tileDark, 0.65); ctx.lineWidth = 1.2;
        for (var rg = bx + 24; rg < bx + bay - 14; rg += 18) { ctx.beginPath(); ctx.moveTo(rg, walkY); ctx.lineTo(rg, walkY - 20); ctx.stroke(); }
        ctx.beginPath(); ctx.moveTo(bx + 18, walkY - 20); ctx.lineTo(bx + bay - 12, walkY - 20); ctx.stroke();
      }
      if (unit(bi, 234) > 0.58) {
        var chainX = bx + 46 + unit(bi, 235) * (bay - 92);
        var chainLen = 24 + unit(bi, 236) * 30;
        ctx.strokeStyle = rgba(bio.tileTop, 0.32); ctx.lineWidth = 1;
        for (var cy2 = 0; cy2 < chainLen; cy2 += 5) { ctx.beginPath(); ctx.ellipse(chainX, 6 + cy2, 1.6, 2.6, 0, 0, TAU); ctx.stroke(); }
        var cageY = 6 + chainLen;
        ctx.strokeRect(chainX - 9, cageY, 18, 20);
        for (var cg = -4; cg <= 4; cg += 4) { ctx.beginPath(); ctx.moveTo(chainX + cg, cageY); ctx.lineTo(chainX + cg, cageY + 20); ctx.stroke(); }
      }
    }
    ctx.restore();
  }

  var GROUND_CACHE = { sig: "", canvas: null };
  function drawGroundStatic(room) {
    var bio = BIOMES[room.biome];
    var w = room.worldW;
    // 背景侧壁
    rect(0, 0, 5, GY, bio.tileDark);
    rect(w - 5, 0, 5, GY, bio.tileDark);
    rect(5, 0, 1, GY, rgba(bio.edge, 0.55));
    rect(w - 6, 0, 1, GY, rgba(bio.edge, 0.55));
    // 峡谷底部的深渊底色（地块之间的空隙会露出）
    rect(0, GY - 2, w, H - GY + 2, "rgba(3,7,12,.94)");
    var blocks = room.blocks && room.blocks.length ? room.blocks : [{ x: 0, y: GY, w: w }];
    for (var bi = 0; bi < blocks.length; bi++) {
      var b = blocks[bi];
      if (b.x + b.w < VIEW_X0 || b.x > VIEW_X1) continue;
      // 地块主体：顶面 y 即站立面，山脊/谷地高度由地块决定
      rect(b.x, b.y, b.w, H - b.y, bio.tile);
      rect(b.x, b.y, b.w, 2, bio.tileTop);
      rect(b.x, b.y + 2, b.w, 1, bio.tileDark);
      rect(b.x, b.y, 1, H - b.y, rgba(bio.edge, 0.5));
      rect(b.x + b.w - 1, b.y, 1, H - b.y, "rgba(0,0,0,.3)");
      // 断崖侧面岩层纹理
      for (var cy3 = b.y + 10; cy3 < H; cy3 += 9) {
        var seam = unit(Math.floor((b.x + b.w) / 7) + cy3, 17);
        if (seam > 0.5) rect(b.x + 1, cy3, Math.min(4, b.w - 2), 1, rgba(bio.tileDark, 0.8));
        if (b.w > 14) rect(b.x + b.w - 4, cy3 + 3, 3, 1, rgba(bio.tileDark, 0.75));
      }
      var row, x;
      for (row = 0; row < 6; row++) {
        var y = b.y + 7 + row * 9;
        if (y > H) break;
        for (x = b.x + 2 - (row % 2) * 12; x < b.x + b.w - 10; x += 26) {
          if (x + 16 < VIEW_X0 || x > VIEW_X1) continue;
          var s = unit(Math.floor((x + row * 7) / 3), 11);
          if (s > 0.73) rect(x + 2, y, Math.min(14, b.x + b.w - x - 3), 1, bio.tileDark);
          else if (s < 0.07) rect(x + 7, y + 2, 3, 2, rgba(bio.tileTop, 0.35));
        }
      }
      for (x = b.x + 8; x < b.x + b.w - 10; x += 37) {
        if (x + 14 < VIEW_X0 || x > VIEW_X1) continue;
        var s2 = unit(x, 21);
        if (s2 > 0.55) rect(x, b.y - 1, 5 + (s2 * 9 | 0), 1, rgba(bio.accent, 0.35));
        else if (s2 < 0.24) rect(x, b.y + 3, 4, 1, bio.tileDark);
      }
      // 地块顶面边缘的苔边/高光
      rect(b.x + 2, b.y, Math.min(b.w - 4, 16), 1, rgba("#ffffff", 0.14));
      if (b.y < GY - 2) {
        ctx.strokeStyle = rgba(bio.accent, 0.22); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(b.x + 1, b.y + 1); ctx.lineTo(b.x + b.w - 1, b.y + 1); ctx.stroke();
      }
    }
    // 峡谷口的暗影与危险提示
    (room.pits || []).forEach(function (pt) {
      if (pt.x + pt.w < VIEW_X0 - 20 || pt.x > VIEW_X1 + 20) return;
      var pg = ctx.createLinearGradient(0, GY, 0, H);
      pg.addColorStop(0, "rgba(0,0,0,.7)");
      pg.addColorStop(0.55, "rgba(0,0,0,.35)");
      pg.addColorStop(1, "rgba(0,0,0,.05)");
      ctx.fillStyle = pg;
      ctx.fillRect(pt.x, GY - 2, pt.w, H - GY + 2);
      ctx.strokeStyle = "rgba(255,120,110,.18)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(pt.x + 1, GY); ctx.lineTo(pt.x + 1, H); ctx.moveTo(pt.x + pt.w - 1, GY); ctx.lineTo(pt.x + pt.w - 1, H); ctx.stroke();
    });
    // 地面最下方暗角
    rect(0, H - 8, w, 8, "rgba(0,0,0,.22)");
  }
  function drawGround(room, time) {
    var bio = BIOMES[room.biome];
    var w = room.worldW;
    drawRoomRelief(room, time);
    var blocks = room.blocks && room.blocks.length ? room.blocks : null;
    var blen = blocks ? blocks.length : 0;
    var fresh = GROUND_CACHE.owner === room && GROUND_CACHE.blocksRef === blocks && GROUND_CACHE.blocksLen === blen
      && GROUND_CACHE.pitsRef === room.pits && GROUND_CACHE.kind === bio.kind && GROUND_CACHE.w === w && GROUND_CACHE.canvas;
    if (!fresh) {
      var cv = null, octx = null;
      try { cv = document.createElement("canvas"); cv.width = Math.max(1, Math.ceil(w)); cv.height = H; octx = cv.getContext("2d"); } catch (err) { octx = null; }
      if (octx) {
        var oldCtx = ctx, oldX0 = VIEW_X0, oldX1 = VIEW_X1;
        ctx = octx; VIEW_X0 = -1e9; VIEW_X1 = 1e9;
        try { drawGroundStatic(room); } finally { ctx = oldCtx; VIEW_X0 = oldX0; VIEW_X1 = oldX1; }
        GROUND_CACHE = { owner: room, blocksRef: blocks, blocksLen: blen, pitsRef: room.pits, kind: bio.kind, w: w, canvas: cv };
      } else {
        GROUND_CACHE = { owner: room, blocksRef: blocks, blocksLen: blen, pitsRef: room.pits, kind: bio.kind, w: w, canvas: null };
      }
    }
    if (GROUND_CACHE.canvas) ctx.drawImage(GROUND_CACHE.canvas, 0, 0);
    else drawGroundStatic(room);
    var tx = [150, Math.round(w * 0.56), Math.round(w - 150)];
    for (var i = 0; i < tx.length; i++) {
      if (tx[i] > 40 && tx[i] < w - 40) {
        var ty = groundAt(room, tx[i]);
        if (ty != null) drawTorch(tx[i], time, i, bio, ty);
      }
    }
  }
  function drawPlatforms(room) {
    var bio = BIOMES[room.biome];
    room.platforms.forEach(function (pl) {
      if (pl.x + pl.w < VIEW_X0 || pl.x > VIEW_X1) return;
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
      if (pl.ridge) {
        // 山脊平台：下方岩体托座，形成山形阶梯的厚度
        ctx.fillStyle = rgba(bio.tileDark, 0.72);
        ctx.beginPath();
        ctx.moveTo(pl.x + 2, pl.y + 6); ctx.lineTo(pl.x + pl.w - 2, pl.y + 6);
        ctx.lineTo(pl.x + pl.w * 0.66, pl.y + 26); ctx.lineTo(pl.x + pl.w * 0.32, pl.y + 26);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = rgba(bio.edge, 0.35); ctx.lineWidth = 1; ctx.stroke();
      }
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
      } else if (h === "crush") {
        for (var ci = 0; ci < 3; ci++) {
          var cxx = room.hazardX + (ci - 1) * 4;
          rect(cxx - 5, 0, 10, 12 + ci * 14, rgba(col, 0.35 + ci * 0.12));
          rect(cxx - 2, 0, 4, 12 + ci * 14, rgba("#ffe8b0", 0.42));
        }
        ctx.save();
        ctx.strokeStyle = rgba(col, 0.6 + pulse * 0.3);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(room.hazardX, GY - 1, 44, 10, 0, 0, TAU); ctx.stroke();
        ctx.restore();
        drawLabel("琥珀压顶", room.hazardX, GY - 34, col, 7);
      } else if (h === "wind") {
        for (var wi = 0; wi < 6; wi++) {
          var wy = 20 + wi * 32 + Math.sin(time * 3 + wi) * 4;
          var wlen = 26 + Math.sin(time * 6 + wi) * 8;
          line(room.hazardDir > 0 ? 12 : room.worldW - 12, wy, (room.hazardDir > 0 ? 12 : room.worldW - 12) + room.hazardDir * wlen, wy - 4, rgba(col, 0.36 + pulse * 0.25), 2);
        }
        drawLabel("蚀风将至", player.x + player.w / 2, GY - 42, col, 7);
      } else if (h === "void") {
        ctx.save();
        ctx.strokeStyle = rgba(col, 0.65 + pulse * 0.25);
        ctx.lineWidth = 2;
        for (var vi = 0; vi < 3; vi++) {
          ctx.beginPath();
          ctx.ellipse(room.hazardX, GY - 18, 12 + vi * 8 + Math.sin(time * 4 + vi) * 2, 28 + vi * 8, 0, 0, TAU);
          ctx.stroke();
        }
        ctx.fillStyle = rgba("#0b0718", 0.75);
        ctx.beginPath(); ctx.arc(room.hazardX, GY - 18, 9 + pulse * 2, 0, TAU); ctx.fill();
        rect(room.hazardX - 2, 0, 4, GY, rgba(col, 0.16 + pulse * 0.12));
        ctx.restore();
        drawLabel("虚引将至", room.hazardX, GY - 52, col, 7);
      } else if (h === "blight") {
        (room.hazardMarks || []).forEach(function (mk) {
          ctx.save();
          ctx.strokeStyle = rgba(col, 0.5 + pulse * 0.3);
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(mk.x, GY - 1, 26 + pulse * 3, 8, 0, 0, TAU); ctx.stroke();
          ctx.fillStyle = rgba(col, 0.12);
          ctx.beginPath(); ctx.ellipse(mk.x, GY - 1, 24, 7, 0, 0, TAU); ctx.fill();
          ctx.restore();
        });
        drawLabel("腐池将至", player.x + player.w / 2, GY - 42, col, 7);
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
    } else if (h === "crush") {
      var cp = clamp(1 - ap, 0, 1);
      for (var ci2 = 0; ci2 < 4; ci2++) {
        var cxx2 = room.hazardX + (ci2 - 1.5) * 9;
        var chh = 26 + ci2 * 18;
        rect(cxx2 - 6, 0, 12, chh + cp * 60, rgba(col, 0.26 + ci2 * 0.06));
        rect(cxx2 - 3, 0, 6, chh + cp * 76, rgba("#ffe8b0", 0.55));
      }
      glow(room.hazardX, GY - 2, 34, col, 0.28);
      ctx.save();
      ctx.strokeStyle = rgba("#ffe8b0", 0.55 + 0.25 * pulse);
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(room.hazardX, GY - 1, 44, 10, 0, 0, TAU); ctx.stroke();
      ctx.restore();
      drawLabel("压顶!", room.hazardX, GY - 54, col, 8);
    } else if (h === "wind") {
      for (var wi2 = 0; wi2 < 12; wi2++) {
        var wy2 = 12 + wi2 * 21 + Math.sin(time * 8 + wi2) * 5;
        var wx0 = room.hazardDir > 0 ? 0 : room.worldW;
        var wl = 60 + unit(wi2, 44) * 70;
        line(wx0, wy2, wx0 + room.hazardDir * wl, wy2 - 6, rgba(col, 0.36 + 0.28 * Math.sin(time * 9 + wi2)), 2);
      }
      ctx.save();
      ctx.fillStyle = rgba(col, 0.06 + 0.04 * pulse);
      ctx.fillRect(camera.x, 0, W, GY);
      ctx.restore();
      drawLabel(room.hazardDir > 0 ? "蚀风 →" : "← 蚀风", player.x + player.w / 2, GY - 42, col, 7);
    } else if (h === "void") {
      ctx.save();
      glow(room.hazardX, GY - 18, 36, col, 0.22);
      for (var vi2 = 0; vi2 < 4; vi2++) {
        ctx.strokeStyle = rgba(col, 0.55 - vi2 * 0.09);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(room.hazardX, GY - 18, 12 + vi2 * 10 + mod(time * 18, 10), 26 + vi2 * 9, time * 0.4 + vi2, 0, TAU);
        ctx.stroke();
      }
      ctx.fillStyle = "#070512";
      ctx.beginPath(); ctx.arc(room.hazardX, GY - 18, 13 + pulse * 2, 0, TAU); ctx.fill();
      ctx.restore();
      // 牵引线
      var pdx = room.hazardX - (player.x + player.w / 2);
      if (Math.abs(pdx) < 150) {
        ctx.save();
        ctx.strokeStyle = rgba(col, 0.18 + 0.12 * pulse);
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(player.x + player.w / 2, player.y + player.h / 2); ctx.lineTo(room.hazardX, GY - 18); ctx.stroke();
        ctx.restore();
      }
      drawLabel("虚引", room.hazardX, GY - 52, col, 7);
    } else if (h === "blight") {
      (room.hazardMarks || []).forEach(function (mk) {
        var brr = 28 + Math.sin(time * 5 + mk.seed * 7) * 3;
        ctx.save();
        ctx.fillStyle = rgba(col, 0.26 + 0.1 * pulse);
        ctx.beginPath(); ctx.ellipse(mk.x, GY - 2, brr, 9, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba(col, 0.7);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(mk.x, GY - 2, brr, 9, 0, 0, TAU); ctx.stroke();
        for (var bu = 0; bu < 4; bu++) {
          var bx2 = mk.x + Math.sin(time * 3 + bu * 2 + mk.seed * 9) * (brr * 0.55);
          var bh2 = 6 + Math.abs(Math.sin(time * 5 + bu + mk.seed * 4)) * 10;
          rect(bx2 - 2, GY - 3 - bh2, 4, bh2, rgba("#eaffb0", 0.5));
          rect(bx2 - 3, GY - 4 - bh2, 6, 3, rgba(col, 0.8));
        }
        ctx.restore();
      });
      drawLabel("腐蚀", player.x + player.w / 2, GY - 42, col, 7);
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

  function drawStation(st, time) {
    var x = st.x;
    var near = player && Math.abs(player.x + player.w / 2 - x) < 30;
    var bob = Math.sin(time * 2.4 + x * 0.05) * 1.5;
    var ring = function (color) {
      glow(x, GY - 20, 22, color, near ? 0.16 : 0.08);
      ctx.strokeStyle = rgba(color, near ? 0.95 : 0.6);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, GY - 20, 11, 18, 0, 0, TAU);
      ctx.stroke();
      rect(x - 6, GY - 3, 12, 3, "#2a3a4a");
    };
    if (st.kind === "weapon") {
      rect(x - 13, GY - 26, 3, 26, "#5a3f2a");
      rect(x + 10, GY - 26, 3, 26, "#5a3f2a");
      rect(x - 13, GY - 16, 26, 2, "#7a5a3a");
      rect(x - 9, GY - 22 + bob * 0.4, 18, 3, "#c9d6e2");
      rect(x + 5, GY - 24 + bob * 0.4, 4, 7, "#ffd166");
      drawLabel("武器架", x, GY - 38, "#ffe9a8", 7);
    } else if (st.kind === "difficulty") {
      rect(x - 10, GY - 12, 20, 12, "#243447");
      rect(x - 10, GY - 13, 20, 2, "#3d5a78");
      for (var i = 0; i < 5; i++) {
        var on = i <= G.save.difficulty;
        rect(x - 8 + i * 3.4, GY - 21 - i * 2, 2.4, 8 + i * 2, on ? "#ff7a8a" : "#44586c");
      }
      drawLabel("难度 " + G.run.diff.name, x, GY - 40, "#ffb3bd", 7);
    } else if (st.kind === "save") {
      rect(x - 9, GY - 24, 18, 24, "#1d2f40");
      rect(x - 7, GY - 22, 14, 10, near ? "#7ef0ff" : "#2f8ea8");
      rect(x - 5, GY - 9, 10, 2, "#3d5a78");
      rect(x - 3, GY - 20 + bob * 0.3, 6, 2, "#06202c");
      rect(x - 3, GY - 17 + bob * 0.3, 6, 2, "#06202c");
      drawLabel("存档", x, GY - 36, "#9beeff", 7);
    } else if (st.kind === "training") {
      ring("#5eead4");
      drawLabel("训练房", x, GY - 48, "#8ff5e4", 7);
    } else if (st.kind === "start") {
      ring("#ffd166");
      drawLabel("出发", x, GY - 48, "#ffe9a8", 7);
    } else if (st.kind === "train") {
      rect(x - 10, GY - 26, 20, 26, "#3a1f2a");
      rect(x - 8, GY - 24, 16, 11, near ? "#ff9db0" : "#a8506a");
      rect(x - 6, GY - 10, 12, 2, "#6b3a4c");
      drawLabel("选择目标", x, GY - 38, "#ffc2cd", 7);
    } else if (st.kind === "lobby") {
      ring("#9e8cff");
      drawLabel("返回大厅", x, GY - 48, "#c9bcff", 7);
    }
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
    var style = w.style || "blade";
    var col = w.color || "#9fe8ff";
    var breathe = p.onGround && Math.abs(p.vx) < 12 ? Math.sin(p.animT * 2.2) * 0.6 : 0;
    var hit = p.attack ? w.combo[p.attack.idx] : null;
    var prog = p.attack ? clamp(p.attack.t / p.attack.dur, 0, 1) : 0;
    var swung = p.attack ? Math.min(1, prog * 1.75) : 0;
    if (w.kind === "ranged") {
      var rec = p.attack ? Math.max(0, 1 - prog * 2.2) : 0;
      var barrel = style === "mortar" ? 13 : style === "rail" ? 22 : style === "repeater" ? 12 : style === "froststaff" || style === "hive" ? 10 : 11;
      var stock = style === "chakram" ? "#7d6a4a" : "#6b5138";
      rect(0 - rec, -12 + breathe, barrel - 1, 2, stock);
      rect(barrel - 2 - rec, -15 + breathe, 3, 7, col);
      if (style === "mortar") {
        ctx.save();
        ctx.translate(barrel - rec, -14 + breathe);
        ctx.rotate(-0.58 - (p.attack ? prog * 0.4 : 0));
        rect(-3, -4, 16, 7, "#7b5a3d");
        rect(10, -5, 3, 9, col);
        ctx.restore();
      } else if (style === "rail") {
        rect(barrel - 2 - rec, -16 + breathe, 12, 2, "#d8e6ff");
        rect(barrel - 2 - rec, -10 + breathe, 12, 1, col);
        rect(barrel + 4 - rec, -18 + breathe, 2, 10, rgba(col, 0.65));
      } else if (style === "chakram") {
        glow(barrel, -12 + breathe, 8, col, 0.12);
        rect(barrel, -15 + breathe, 2, 8, col);
        rect(barrel - 2 + rec, -13 + breathe, 6, 4, "#e4f3ff");
      } else if (style === "hive") {
        rect(barrel - 1 - rec, -14 + breathe, 6, 5, "#e2b13c");
        rect(barrel + 2 - rec, -13 + breathe, 2, 3, col);
      } else if (style === "froststaff") {
        glow(barrel + 2 - rec, -14 + breathe, 7, col, 0.12);
        rect(barrel, -17 + breathe, 3, 11, "#d7f4ff");
        rect(barrel - 2 - rec, -15 + breathe, 2, 2, rgba("#ffffff", 0.8));
      } else if (style === "blunderbuss") {
        ctx.strokeStyle = rgba(col, 0.5);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(barrel - 1 - rec, -16 + breathe);
        ctx.lineTo(barrel + 4 - rec, -14 + breathe);
        ctx.lineTo(barrel + 4 - rec, -9 + breathe);
        ctx.stroke();
      } else if (style === "tesla") {
        for (var ti = 0; ti < 3; ti++) rect(barrel - 2 + ti * 3 - rec, -18 + breathe, 2, 5, rgba(col, 0.75));
      } else {
        rect(barrel - 1 - rec, -16 + breathe, 2, 9, "#8d6f4c");
        rect(barrel + 1 - rec, -13 + breathe, 2, 2, col);
      }
      if (p.attack) {
        rect(barrel + 3, -13 + breathe, 2, 2, rgba(col, 0.8));
        if (style !== "mortar" && style !== "rail") {
          ctx.strokeStyle = rgba(col, 0.4 * (1 - prog));
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(barrel, -17 + breathe);
          ctx.lineTo(barrel + 4, -12 + breathe);
          ctx.stroke();
        }
      }
      return;
    }
    // 近战通用：根据攻击进度绘制武器与弧光
    var both = hit && hit.both;
    var reach = hit ? hit.reach : 30;
    var heavy = hit && hit.heavy;
    var angleBase = both ? -Math.PI : -2.25;
    var sweep = both ? Math.PI * 2 : (heavy ? 3.75 : 2.05);
    var a1 = angleBase + sweep * swung;
    var bx = 4 + Math.cos(a1) * reach * 0.85;
    var by = -11 + breathe + Math.sin(a1) * reach * 0.85;
    if (p.attack) {
      ctx.save();
      ctx.strokeStyle = rgba(col, 0.82 * (1 - prog * 0.35));
      ctx.lineWidth = heavy ? 3 : 2;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(4, -11 + breathe, reach * 0.75, angleBase, a1);
      ctx.stroke();
      ctx.strokeStyle = rgba("#ffffff", 0.42 * (1 - prog));
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(4, -11 + breathe, reach * 0.86, angleBase, a1);
      ctx.stroke();
      ctx.restore();
    }
    ctx.save();
    ctx.translate(4, -11 + breathe);
    var idleAng = both ? -0.2 : (hit ? a1 - 0.15 : -1.0);
    ctx.rotate(idleAng);
    var L = hit ? Math.max(18, reach * 0.68) : 18;
    var wood = "#7a5b3c", steel = "#dce8e7";
    switch (style) {
      case "dagger":
        rect(0, -1, Math.min(L, 15), 2, steel); rect(Math.min(L, 15), -1, 3, 2, col); rect(-1, -2, 3, 4, wood); break;
      case "rapier":
        rect(0, 0, L + 6, 1, steel); rect(L + 5, 0, 3, 1, col); rect(-2, -3, 2, 7, col); rect(0, -2, 3, 2, wood); break;
      case "whip":
        for (var wi = 0; wi < 7; wi++) rect(L * 0.15 + wi * (L * 0.12), Math.sin(wi + swung * 5) * 2, 7, 2, wi > 4 ? col : "#8a5f46");
        rect(-1, -2, 4, 4, wood); break;
      case "claw":
        for (var ci = 0; ci < 3; ci++) { rect(2, -4 + ci * 3, L * 0.9, 2, col); rect(L * 0.9, -5.5 + ci * 3, 4, 2, "#ffffff"); }
        break;
      case "fan":
        ctx.fillStyle = rgba(col, p.attack ? 0.75 : 0.45);
        ctx.beginPath(); ctx.arc(0, 0, 17, -0.7, 0.7); ctx.lineTo(0, 0); ctx.fill();
        rect(0, -1, 9, 2, wood); break;
      case "baton":
        rect(0, -2, L * 0.95, 4, "#9fd7ff"); rect(L * 0.72, -3, 4, 6, "#eaf6ff"); rect(-1, -2, 4, 4, wood); break;
      case "tonfa":
        rect(0, -2, L, 4, "#ffe46b"); rect(-1, -6, 4, 12, "#cbb38a"); rect(L - 6, -3, 3, 6, "#fff6cc"); break;
      case "cutlass":
        rect(0, -1, L * 0.8, 3, steel); rect(L * 0.8, -3, 6, 4, col); break;
      case "hook":
        rect(0, -1, L, 2, "#cbb38a"); rect(L, -2, 3, 6, col); rect(L + 2, 3, 7, 2, col); rect(L + 7, 0, 2, 4, col); break;
      case "lance":
        rect(-4, -1, L + 10, 2, wood); rect(L + 6, -3, 8, 5, col); rect(L + 13, -2, 4, 2, "#fff3b0"); rect(L * 0.6, -3, 2, 6, "#e6edf0"); break;
      case "scythe":
        rect(-4, -1, L + 4, 2, wood); ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(L, -2, 12, -1.3, 1.0); ctx.stroke(); break;
      case "hammer":
      case "frostmaul":
        rect(-2, -1, L, 3, wood); rect(L, -7, 10, 13, style === "frostmaul" ? "#c9f5ff" : col); rect(L + 2, -5, 5, 9, rgba("#ffffff", 0.55)); break;
      case "greatsword":
        rect(-2, -1, 6, 3, wood); rect(4, -3, L + 3, 6, steel); rect(L + 4, -2, 4, 4, col); rect(3, -5, 2, 10, col); break;
      case "axe":
        rect(-1, -1, L, 3, wood); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(L - 2, -7); ctx.lineTo(L + 10, -9); ctx.lineTo(L + 8, 2); ctx.lineTo(L - 2, 5); ctx.closePath(); ctx.fill(); break;
      case "anchor":
        rect(0, -1, L, 2, "#8bd7c0"); rect(-2, -5, 3, 10, "#8bd7c0"); ctx.strokeStyle = "#8bd7c0"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(L, 0, 7, 0.2, Math.PI - 0.2); ctx.stroke(); break;
      case "mace":
        rect(-1, -1, L, 3, wood); rect(L - 1, -6, 9, 11, col); for (var mi = 0; mi < 4; mi++) rect(L + 1 + (mi % 2) * 4, -9 + mi * 5, 3, 3, "#fff3b0"); break;
      case "drill":
        rect(-1, -2, L * 0.6, 4, "#8d6f4c"); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(L * 0.55, -6); ctx.lineTo(L + 10, 0); ctx.lineTo(L * 0.55, 6); ctx.closePath(); ctx.fill(); rect(L * 0.4, -5, 2, 10, "#cbb38a"); break;
      case "flail":
        rect(0, -1, L * 0.5, 2, wood); for (var fi = 0; fi < 4; fi++) rect(L * 0.5 + fi * 3, 1 + (fi % 2) * 2, 3, 1, "#b28a52"); rect(L * 0.5 + 12, -4, 7, 7, col); break;
      default:
        rect(0, -1, L, 2, steel); rect(L, -2, 4, 4, col); rect(-1, -3, 3, 6, wood);
    }
    ctx.restore();
    if (hit && hit.heavy) {
      ctx.save();
      ctx.fillStyle = rgba(col, 0.24 * (1 - prog));
      ctx.beginPath();
      ctx.arc(4, -11 + breathe, reach * 0.72, angleBase, a1);
      ctx.lineTo(4, -11 + breathe);
      ctx.fill();
      ctx.restore();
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
      ctx.translate(0, -10);
      if ((parryActive ? p.facing : (p.parryDir || p.facing)) !== p.facing) ctx.scale(-1, 1);
      ctx.beginPath();
      ctx.arc(0, 0, parryRadius, -1.05, 1.05);
      ctx.stroke();
      if (parryActive) {
        ctx.globalAlpha *= 0.45;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, 9, -0.9, 0.9);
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

  // 主角当前动画与帧：逻辑（根位移跟随）与绘制共用同一份选择
  function heroAnimState(p) {
    var run = G.run;
    var anim = "idle";
    var idx = 0;
    var loop = true;
    var set = "hero";
    var a = p.attack;
    var t = p.animT;
    if (p.dead) {
      var d = p.deadT || 0;
      if (d < 0.45) { anim = "headPopStart"; idx = d / 0.45 * sprCount("hero", anim); loop = false; }
      else { anim = "headPopLoop"; idx = (d - 0.45) * 16; }
    } else if (p.rollT > 0) {
      var k = clamp(1 - p.rollT / 0.24, 0, 1);
      loop = false;
      if (k < 0.15) { anim = "rollStart"; idx = k / 0.15 * sprCount("hero", anim); }
      else if (k < 0.72) { anim = "rolling"; idx = (k - 0.15) / 0.57 * sprCount("hero", anim); }
      else { anim = "rollEnd"; idx = (k - 0.72) / 0.28 * sprCount("hero", anim) * 0.5; }
    } else if (a) {
      var s = a.s;
      loop = false;
      var wk = WEAPONS[run.weapon];
      set = (wk && wk.atlas && SPR && SPR[wk.atlas]) ? wk.atlas : "hero";
      // 起招那一步 a.t 已经加过一次 dt：索引按 a.t - 一步 起算，保证第 0 帧真的画出来（动画快于一步时也不会被吃掉）
      var at = a.t > STEP ? a.t - STEP : 0;
      // 帧边界加一点余量：正好落在整数帧上的那一步若因浮点误差算成 k-ε，会重复上一帧并跳掉第 k 帧
      if (at < a.pre) { anim = s.pre.anim; idx = at / a.pre * sprCount(set, anim) + 1e-6; }
      else if (at < a.animEnd) { anim = s.anim; idx = (at - a.pre) / a.ft + 1e-6; }
      else if (s.post) { anim = s.post.anim; idx = (at - a.animEnd) / Math.max(0.05, a.post) * sprCount(set, anim) + 1e-6; }
      else { anim = s.anim; idx = a.n - 1; }
      if (!sprCount(set, anim)) set = "hero";
    } else if (p.parryT > 0 || p.parryFlash > 0) {
      anim = "kick";
      idx = (p.parryT > 0 ? PARRY_WINDOW - p.parryT : 0.3) * 30;
      loop = false;
    } else if (p.healFlash > 0.2) {
      anim = "drink";
      idx = (0.5 - p.healFlash) / 0.3 * sprCount("hero", anim);
      loop = false;
    } else if (run.room && run.room.skillFx) {
      anim = "castA";
      idx = run.room.skillFx.t / run.room.skillFx.dur * sprCount("hero", anim);
      loop = false;
    } else if (p.hurtFlash > 0) {
      anim = "stun";
      idx = (0.32 - p.hurtFlash) / 0.32 * 8;
      loop = false;
    } else if (!p.onGround) {
      anim = "jumpUp";
      var jn = sprCount("hero", anim);
      idx = p.vy < 0 ? clamp(-p.vy / 380, 0.25, 1) * jn : jn - 1;
      loop = false;
    } else if (p.landT > 0) {
      anim = "land";
      idx = (0.12 - p.landT) / 0.12 * sprCount("hero", anim);
      loop = false;
    } else if (Math.abs(p.vx) > 25) {
      anim = "run";
      idx = t * 30 * clamp(Math.abs(p.vx) / 132, 0.6, 1.35);
    } else if (isDown("down")) {
      anim = "crouchIdle";
      idx = t * 12;
    } else {
      idx = t * 16.5;
    }
    var n = sprCount(set, anim);
    if (n && loop) idx = idx % n;
    return { set: set, anim: anim, idx: idx, loop: loop };
  }
  // 攻击动画里身体相对锚点的水平位移（由图集骨骼轨迹离线算出，单位：逻辑像素）
  function sprRoot(anim, idx) {
    var r = SPR && SPR.hero && SPR.hero.root && SPR.hero.root[anim];
    if (!r) return 0;
    return r[clamp(Math.floor(idx), 0, r.length - 1)] || 0;
  }

  function drawSpritePlayer(p, time) {
    if (!p) return;
    var run = G.run;
    var cx = Math.round(p.x + p.w / 2);
    var by = Math.round(p.y + p.h);
    var alpha = 1;
    if (p.invuln > 0 && p.rollT <= 0 && !p.dead && Math.floor(p.invuln * 24) % 2 === 0) alpha = 0.5;
    var hst = heroAnimState(p);
    var anim = hst.anim;
    var idx = hst.idx;
    var rx = p.attack ? sprRoot(anim, idx) : 0;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (!p.dead) shadowAt(cx, Math.min(GY - 1, by + 0.5), 7, 0.34);
    if (!drawSpr(hst.set || "hero", anim, idx, cx - p.facing * rx, by, p.facing)) {
      // 图集未就绪时不画程序化占位小人：出招/开局前已由就绪门控保证图集可用，
      // 这里只是兜底（宁可这一帧不画，也不把错误的图塞给玩家）
      ctx.restore();
      return;
    }
    if (p.hz) {
      ctx.globalAlpha = alpha;
      drawLabel("锁定 · 翻滚/跳跃挣脱", cx, p.y - 16, "#ffe46b", 7);
    }
    if (p.parryT > 0 || p.parryFlash > 0) {
      var active = p.parryT > 0;
      // 招架中永远跟随当前朝向；招架成功后的闪光保留当时的招架方向
      var parrySide = (active ? p.facing : (p.parryDir || p.facing)) < 0 ? -1 : 1;
      ctx.globalAlpha = alpha * (active ? 0.72 + 0.24 * Math.sin(time * 38) : Math.min(1, p.parryFlash / 0.36));
      ctx.strokeStyle = active ? "#b9ffe6" : "#ffd166";
      ctx.lineWidth = active ? 2.2 : 3;
      ctx.save();
      ctx.translate(cx, by - 10);
      if (parrySide < 0) ctx.scale(-1, 1);
      ctx.beginPath();
      ctx.arc(0, 0, active ? 14 : 15 + (0.36 - p.parryFlash) * 26, -1.05, 1.05);
      ctx.stroke();
      ctx.restore();
    }
    if (p.stickyT > 0 && !p.dead) {
      ctx.save(); ctx.fillStyle = "rgba(255,192,90,.45)";
      for (var sk = 0; sk < 3; sk++) { ctx.beginPath(); ctx.ellipse(p.x + p.w * (0.2 + sk * 0.3), p.y + p.h - 2 + Math.sin(time * 5 + sk) * 1.5, 3, 1.4, 0, 0, TAU); ctx.fill(); }
      ctx.restore();
    }
    if (p.parasiteT > 0 && !p.dead) {
      ctx.save(); ctx.strokeStyle = "rgba(215,245,100,.8)"; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(p.x + p.w * 0.5, p.y + p.h * 0.55, 5 + Math.sin(time * 9) * 1.2, 4, 0.4, 0, TAU); ctx.stroke();
      ctx.fillStyle = "rgba(215,245,100,.5)"; ctx.beginPath(); ctx.arc(p.x + p.w * 0.5, p.y + p.h * 0.55, 2, 0, TAU); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  /* ---------- 角色与武器：分层像素美术 ---------- */
  function drawHeroPlayer(p, time) {
    if (!p) return;
    var alpha = 1;
    if (p.dead) alpha = clamp(1 - (p.deadT || 0) / 0.55, 0, 1);
    if (alpha <= 0) return;
    if (p.invuln > 0 && p.rollT <= 0 && !p.dead && Math.floor(p.invuln * 24) % 2 === 0) alpha *= 0.5;
    var run = G.run;
    var w = WEAPONS[run.weapon];
    var accent = w.color || "#7ef0ff";
    var bio = (run.room && BIOMES[run.room.biome]) || BIOMES.keep;
    var cx = Math.round(p.x + p.w / 2);
    var by = Math.round(p.y + p.h);
    var ink = "#061016";
    ctx.save();
    ctx.globalAlpha = alpha;
    if (!p.dead) shadowAt(cx, Math.min(GY - 1, by + 0.5), 9, 0.42);
    if (!p.dead && (p.parryT > 0 || p.healFlash > 0 || p.buffT > 0)) {
      glow(cx, by - 14, 21, p.parryT > 0 ? "#ffd166" : "#84f0b2", 0.07 + 0.03 * Math.sin(time * 9));
    }
    if (p.rollT > 0) {
      var spin = clamp((0.24 - p.rollT) / 0.24, 0, 1);
      var dir = p.rollDir || p.facing || 1;
      // 加速残影与扬尘
      for (var ri = 0; ri < 4; ri++) {
        var rr = 7 + ri * 3.5;
        artStroke([
          [cx - dir * (5 + ri * 4 + spin * 8), by - 4 - ri * 2.2],
          [cx - dir * (10 + ri * 5 + spin * 10), by - 3 - ri * 2.6]
        ], rgba(ri % 2 ? "#ff8fba" : accent, 0.32 - ri * 0.06), 2.4 - ri * 0.35);
      }
      ctx.save();
      ctx.translate(cx, by - 10);
      ctx.rotate(dir * spin * TAU);
      glow(0, 0, 17, accent, 0.08);
      artEllipse(0, 0, 10.5, 9.5, "#102b35", ink, 1.5);
      artEllipse(-1, -1, 8, 7.2, "#1b4957", null);
      artEllipse(2.5, -2.2, 4.6, 4.2, "#ecf4ef", ink, 1.2);
      rect(-1.2, -3.2, 3.2, 1.4, "#d06a8d");
      rect(0.2, -2.8, 2.2, 0.8, accent);
      artStroke([[-7, 3], [-12, 6.5], [-16, 5]], "#ff4f8b", 2.2);
      artStroke([[-8, 5.5], [-12.5, 9], [-15.5, 8]], "#8f1e49", 1.6);
      artStroke([[4, -6], [9, -4], [11, 1]], "#2f6c78", 1.8);
      ctx.restore();
      spawnDust(cx - dir * 5, by, 2);
      drawStar4(cx - dir * (10 + spin * 6), by - 10, 3.2, rgba("#b9ffe6", 0.4 * (1 - spin)), 1);
      ctx.restore();
      return;
    }
    ctx.translate(cx, by);
    if (p.facing < 0) ctx.scale(-1, 1);
    var moving = p.onGround && Math.abs(p.vx) > 24;
    var air = !p.onGround;
    var stride = moving ? Math.sin(p.animT * 14) : 0;
    var bob = p.onGround && !moving ? Math.sin(p.animT * 2.4) * 0.65 : 0;
    var jump = air ? clamp(-p.vy / 380, -1, 1) : 0;
    var atk = p.attack;
    var prog = atk ? clamp(atk.t / Math.max(0.08, atk.dur || 0.3), 0, 1) : 0;
    var atkLean = atk ? Math.sin(prog * Math.PI) * 2.1 : 0;
    var lean = (moving ? 1.2 : 0) + atkLean;
    var hurt = p.hurtFlash > 0;
    var cloakDark = "#102631", cloakMid = "#1a4350", cloakLight = "#2b6673", cloakRim = "#6cc9c7";
    var metal = "#cbd8d5", metalDark = "#7c9194", bone = "#eef6f1", boneShade = "#a8bebb";
    var scarf = "#ff4f8b", scarfHi = "#ffa2c2", scarfDark = "#8f1d47";
    var gold = "#ffd166", goldDark = "#8d5c21";
    // 背后飘动的围巾（双层描边）
    var wave = Math.sin(time * 5.2 + p.x * 0.07) * 2.2;
    var stretch = moving ? 5 : 1.5;
    var tailPts = [
      [-4, -17.5 + bob],
      [-9, -18.2 + bob + wave * 0.45],
      [-14 - stretch * 0.55, -17 + bob + wave],
      [-20 - stretch, -15.2 + bob + wave * 1.25 + Math.sin(time * 4.1) * 1.2]
    ];
    artStroke(tailPts, ink, 4.2);
    artStroke(tailPts, scarfDark, 3.2);
    artStroke(tailPts, scarf, 2.2);
    artStroke(tailPts.slice(1), scarfHi, 0.9);
    var tail2 = [
      [-3, -15.5 + bob],
      [-8, -14.2 + bob + wave * 0.5],
      [-12 - stretch * 0.5, -12.6 + bob + wave * 0.9],
      [-17 - stretch * 0.8, -11.8 + bob + wave + Math.sin(time * 3.6 + 1) * 1.3]
    ];
    artStroke(tail2, ink, 3.2);
    artStroke(tail2, scarfDark, 2.2);
    artStroke(tail2, scarf, 1.5);
    // 飘动披风（肩部到后摆）
    var flutter = Math.sin(time * 4.4 + p.x * 0.05) * 2 + (air ? 3 : 0) + (moving ? 2.5 : 0);
    var cloakPts = [
      [-3, -18 + bob], [-8 - lean * 0.4, -16 + bob],
      [-11 - flutter, -6 + bob], [-9 - flutter * 1.3, 0.5],
      [-6 - flutter * 0.75, -2.5], [-4 - flutter * 0.5, 1.2],
      [-1, -4], [1.5, -15 + bob]
    ];
    artPoly(cloakPts, cloakMid, ink, 1.5);
    artPoly([[-4, -16.5 + bob], [-9 - flutter * 0.7, -7 + bob], [-7 - flutter, -1], [-3.5, -5.5], [-1, -14 + bob]], cloakDark, null);
    artStroke([[-4.5, -16.5 + bob], [-9 - flutter * 0.55, -9 + bob], [-8 - flutter * 0.8, -2.2]], cloakRim, 0.9);
    // 远侧手臂
    artStroke([[0, -15 + bob], [-3.5, -11 + bob], [-2.2, -8 + bob]], ink, 4.2);
    artStroke([[0, -15 + bob], [-3.5, -11 + bob], [-2.2, -8 + bob]], "#193a45", 2.8);
    artEllipse(-2.2, -7.6 + bob, 2, 1.8, "#56747c", ink, 1);
    // 腿（剪影 → 裤腿 → 护胫 → 战靴）
    var backSwing = stride * 3.2;
    var frontSwing = -stride * 3.2;
    if (air) {
      var tuck = jump > 0 ? -1.8 : 1.2;
      artStroke([[-1.5, -8 + bob], [-5.2, -5 + bob + tuck], [-3.4, -2 + bob + tuck]], ink, 4.6);
      artStroke([[-1.5, -8 + bob], [-5.2, -5 + bob + tuck], [-3.4, -2 + bob + tuck]], "#19333e", 3.1);
      artStroke([[1.8, -8 + bob], [4.4, -4.5 + bob - tuck * 0.6], [2.8, -1.8 + bob - tuck * 0.4]], ink, 4.8);
      artStroke([[1.8, -8 + bob], [4.4, -4.5 + bob - tuck * 0.6], [2.8, -1.8 + bob - tuck * 0.4]], "#224754", 3.2);
      artPoly([[-6, -2.6 + bob + tuck], [-2.2, -3.2 + bob + tuck], [-2, -0.5 + bob + tuck], [-6.4, -1 + bob + tuck]], "#6d7e83", ink, 1.2);
      artPoly([[0.8, -2.3 + bob - tuck * 0.3], [5.1, -2.9 + bob - tuck * 0.3], [5.2, -0.4 + bob - tuck * 0.3], [0.6, -0.8 + bob - tuck * 0.3]], "#7a8d91", ink, 1.2);
    } else {
      var legDraw = function (off, col, boot, far) {
        var hipX = far ? -1.6 : 1.8;
        var kneeX = hipX + off * 0.55 + (moving ? 0 : (far ? -1.2 : 1));
        var footX = hipX + off;
        var lift = Math.max(0, off) * 0.55;
        artStroke([[hipX, -8 + bob], [kneeX, -4.8 + bob - lift * 0.5], [footX, -1.4 + bob - lift]], ink, 4.5);
        artStroke([[hipX, -8 + bob], [kneeX, -4.8 + bob - lift * 0.5], [footX, -1.4 + bob - lift]], col, 3);
        artStroke([[kneeX, -4.8 + bob - lift * 0.5], [footX, -1.9 + bob - lift]], far ? "#5b767d" : "#99b0b0", 1.2);
        artPoly([[footX - 2.8, -2.3 + bob - lift], [footX + 2.8, -2.5 + bob - lift], [footX + 3.2, 0 + bob - lift], [footX - 3.1, 0.2 + bob - lift]], boot, ink, 1.2);
        rect(footX - 2.4, -1 + bob - lift, 4.2, 0.8, "#c7d6d3");
      };
      legDraw(backSwing, "#142d37", "#354b54", true);
      legDraw(frontSwing, "#1e4452", "#49636c", false);
    }
    // 腰甲与金扣
    artPoly([[-5, -10.5 + bob], [4.6, -10.5 + bob], [4.8, -7 + bob], [0.5, -5.4 + bob], [-4.8, -7.6 + bob]], "#122b35", ink, 1.3);
    rect(-4.6, -9.6 + bob, 9, 1.3, goldDark);
    rect(-1.4, -9.7 + bob, 3, 2, gold);
    rect(-0.5, -9.4 + bob, 1, 1.1, "#fff3b8");
    // 胸甲（倾斜 + 分层高光）
    ctx.save();
    ctx.rotate((lean * Math.PI) / 180);
    artPoly([[-5.7, -17.5 + bob], [5.2, -18 + bob], [6.2, -10.8 + bob], [-5.2, -10 + bob]], cloakMid, ink, 1.4);
    artPoly([[-4.4, -16.8 + bob], [3.8, -17.2 + bob], [4.3, -12 + bob], [-4.1, -11.5 + bob]], "#25505d", null);
    artPoly([[-3.8, -16 + bob], [0.2, -16.4 + bob], [-0.2, -11.7 + bob], [-3.7, -11.4 + bob]], "#3a707b", null);
    artStroke([[-4.2, -16.6 + bob], [-3.6, -11.7 + bob]], cloakRim, 0.8);
    rect(1.6, -15.1 + bob, 2.4, 2.4, accent);
    rect(2.2, -14.5 + bob, 1.2, 1.1, "#ffffff");
    // 肩甲
    artPoly([[-6.2, -18 + bob], [-2.2, -19.4 + bob], [-1.8, -15.8 + bob], [-5.8, -15.4 + bob]], metalDark, ink, 1.2);
    artPoly([[-5.7, -17.6 + bob], [-2.6, -18.6 + bob], [-2.5, -16.8 + bob], [-5.3, -16.3 + bob]], metal, null);
    rect(-5.4, -19 + bob, 2, 0.9, gold);
    // 兜帽、骨白面具与发光眼
    artPoly([[-5.6, -19 + bob], [-6.8, -24 + bob], [-2.4, -29 + bob], [3.6, -28.2 + bob], [7, -23 + bob], [5.2, -18 + bob], [0.2, -15.6 + bob]], "#0e222c", ink, 1.4);
    artPoly([[-4.4, -20.2 + bob], [-5.2, -23.8 + bob], [-1.8, -27.6 + bob], [2.8, -26.8 + bob], [5.2, -22.8 + bob], [3.8, -19.4 + bob], [0.4, -18 + bob]], cloakMid, null);
    artStroke([[-4.8, -24 + bob], [-1.2, -28 + bob], [3.4, -27.5 + bob], [5.8, -23.6 + bob]], cloakRim, 1);
    artStroke([[-6.2, -22.6 + bob], [-4.7, -19 + bob], [-4.8, -17.2 + bob]], "#08171e", 2.2);
    var maskPts = [[-3.9, -23.8 + bob], [0.4, -25 + bob], [4.2, -23.1 + bob], [4.6, -20.2 + bob], [2.4, -18.2 + bob], [-0.8, -17.5 + bob], [-3.3, -19.6 + bob]];
    artPoly(maskPts, bone, ink, 1.35);
    artPoly([[-2.9, -22.4 + bob], [0.2, -23.3 + bob], [1.1, -21 + bob], [-2.1, -19.7 + bob]], boneShade, null);
    rect(0.2, -22.4 + bob, 3.7, 2.1, "#0b2028");
    rect(0.7, -21.9 + bob, 2.6, 1.1, hurt ? "#ff6b7f" : accent);
    if (!hurt) glow(2, -21.4 + bob, 3.4, accent, 0.25);
    rect(2.7, -21.7 + bob, 0.7, 0.7, "#fff3b8");
    rect(-0.7, -19.9 + bob, 2.6, 0.8, "#4c6669");
    rect(-0.1, -18.6 + bob, 1.6, 0.8, "#b7cbc6");
    artStroke([[3.4, -23.6 + bob], [2.7, -22.4 + bob], [3.5, -21.2 + bob]], "#587476", 0.7);
    // 额前兜帽扣饰
    rect(-1.4, -27.3 + bob, 2.8, 1.1, gold);
    rect(-0.7, -27 + bob, 1.4, 0.6, "#fff3b8");
    ctx.restore();
    // 握持武器（含手臂、武器与挥砍轨迹）
    drawHeroWeapon(p, { bob: bob, lean: lean, ink: ink, accent: accent, moving: moving, time: time });
    // 招架与治疗
    if (p.parryT > 0 || p.parryFlash > 0) {
      var parryActive = p.parryT > 0;
      ctx.save();
      ctx.globalAlpha = alpha * (parryActive ? 0.82 + 0.18 * Math.sin(time * 38) : Math.min(1, p.parryFlash / 0.36));
      ctx.translate(3, -13);
      if ((parryActive ? p.facing : (p.parryDir || p.facing)) !== p.facing) ctx.scale(-1, 1);
      ctx.strokeStyle = parryActive ? "#ffe6a8" : "#ffd166";
      ctx.lineWidth = parryActive ? 2.8 : 3.4;
      var pr = parryActive ? 17 : 18 + (0.36 - p.parryFlash) * 30;
      ctx.beginPath();
      ctx.arc(0, 0, pr, -1.13, 1.13);
      ctx.stroke();
      if (parryActive) {
        ctx.strokeStyle = "rgba(255,255,255,.68)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0, 0, pr - 3.4, -0.95, 0.95);
        ctx.stroke();
        ctx.fillStyle = "rgba(255,225,150,.55)";
        for (var pk = 0; pk < 3; pk++) {
          var pa = -0.8 + pk * 0.8;
          ctx.fillRect(Math.cos(pa) * pr - 1, Math.sin(pa) * pr - 1, 2.2, 2.2);
        }
      }
      ctx.restore();
    }
    if (p.healFlash > 0) {
      ctx.globalAlpha = alpha * Math.min(1, p.healFlash * 2);
      glow(0, -13, 19, "#84f0b2", 0.18);
      for (var hi = 0; hi < 4; hi++) {
        var hxx = -7 + hi * 4.5;
        var hyy = -22 - ((time * 22 + hi * 6) % 15);
        rect(hxx, hyy, 1.4, 2.6, "#b9ffe6");
        drawStar4(hxx + 0.6, hyy - 1, 2.2, rgba("#eafff6", 0.85), 1);
      }
    }
    if (hurt) {
      ctx.globalAlpha = alpha * 0.35;
      artEllipse(0, -15, 11, 15, null, "#ff5d6c", 2);
      ctx.globalAlpha = alpha;
      drawStar4(2, -22, 4, rgba("#ffd0d5", 0.75), 1);
    }
    ctx.restore();
  }

  function drawHeroWeapon(p, pose) {
    var run = G.run;
    var w = WEAPONS[run.weapon];
    var style = w.style || "blade";
    var col = w.color || "#9fe8ff";
    var ink = pose.ink || "#061016";
    var bob = pose.bob || 0;
    var rt = pose.time || (run.time || 0);
    var gold = "#ffd166";
    var goldDark = "#8d5c21";
    var atk = p.attack;
    var hit = atk ? w.combo[atk.idx] : null;
    var prog = atk ? clamp(atk.t / Math.max(0.08, atk.dur || 0.3), 0, 1) : 0;
    var heavy = !!(hit && hit.heavy);
    var both = !!(hit && hit.both);
    var reach = hit ? hit.reach : 28;
    ctx.save();
    if (w.kind === "ranged") {
      var rec = atk ? Math.max(0, 1 - prog * 2.7) : 0;
      var barrel = style === "mortar" ? 14 : style === "rail" ? 25 : style === "repeater" ? 13 : style === "froststaff" || style === "hive" ? 11 : 12;
      var muzzleX = barrel + 2 - rec * 2;
      var muzzleY = -16 + bob;
      // 手臂
      artStroke([[1.5, -16 + bob], [4.5 + rec, -13 + bob], [5.5 + rec, -11.5 + bob]], ink, 4.4);
      artStroke([[1.5, -16 + bob], [4.5 + rec, -13 + bob], [5.5 + rec, -11.5 + bob]], "#24505d", 2.8);
      artEllipse(5.6 + rec, -11.4 + bob, 2, 1.8, "#6f898e", ink, 1.1);
      ctx.save();
      ctx.translate(4 - rec, -13 + bob);
      ctx.rotate(-0.05 - (atk ? rec * 0.16 : 0));
      ctx.shadowColor = "rgba(0,0,0,.65)";
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 1;
      ctx.shadowOffsetY = 1;
      if (style === "crossbow") {
        rect(-2, -3.5, 11, 4, "#6f4c32");
        rect(1, -3, 8, 1.2, "#b08050");
        rect(8, -4.5, 16, 1.6, "#cfdadd");
        line(9, -3.9, 24, -3.9, rgba(col, 0.85), 0.8);
        ctx.strokeStyle = "#c7b28a";
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(22, -1, 10, -1.05, 1.05); ctx.stroke();
        artStroke([[22, -10], [15 + rec * 2, -1.5], [22, 7]], "rgba(230,235,235,.55)", 0.7);
        rect(13, -2, 10, 1.1, "#e0eaeb");
        rect(14, -5.3, 5, 1.1, "#83cfd9");
      } else if (style === "blunderbuss") {
        artPoly([[-3, -1], [3, -4.5], [13, -4], [14, -1], [8, 1.5], [-2, 2]], "#6d4a30", ink, 1.1);
        artPoly([[12, -4], [26, -6], [27, -1], [13, 0]], "#8f9ea3", ink, 1.1);
        rect(14, -5, 12, 1.1, "#dbe6e4");
        rect(23, -6.7, 4.4, 6.7, "#41555b");
        rect(24, -6, 2.2, 2, rgba(col, 0.75));
        rect(4, -3.8, 3, 1.2, "#d6aa66");
      } else if (style === "repeater") {
        rect(-2, -3, 12, 4.2, "#5b4b40");
        rect(8, -5.4, 16, 2, "#9aaeb2");
        rect(8, -2.2, 18, 2, "#6f858b");
        rect(16, -6, 2.5, 7, "#d1b277");
        rect(10, -5.8, 5, 0.9, rgba(col, 0.8));
        rect(19, 0.8, 5, 2.5, "#39484c");
      } else if (style === "mortar") {
        rect(-3, -3, 10, 5, "#544237");
        rect(2, -3.5, 3, 5.5, "#e0b86c");
        ctx.save();
        ctx.translate(9, -2.6);
        ctx.rotate(-0.62);
        artPoly([[-2, -3.6], [11, -5.5], [12.5, 5.5], [-2, 3.8]], "#7a5a3d", ink, 1.1);
        rect(0, -4.7, 10.5, 1.5, "#b18957");
        rect(10.6, -5.6, 2.2, 11, rgba(col, 0.85));
        artEllipse(11.6, 0, 2.4, 4, rgba("#081014", 0.85), rgba(col, 0.8), 1);
        ctx.restore();
        rect(8.5, 2.5, 5, 2.2, "#3d4c51");
      } else if (style === "froststaff") {
        rect(-3, -1.8, 20, 2.2, "#77624d");
        rect(-3, -1.8, 20, 0.8, "#c6ad82");
        artPoly([[15, -4.8], [21, -9], [27, -4.8], [23, 0], [21, 5], [17, 0]], "#bfeeff", ink, 1.2);
        artPoly([[18, -4], [21, -6.8], [24.5, -4], [22, -0.5]], "#f4fdff", null);
        rect(20.2, -3, 1.6, 4, rgba(col, 0.9));
        glow(21, -2.8, 10, col, 0.18 + 0.06 * Math.sin(rt * 5));
        drawStar4(27.5 + Math.cos(rt * 2.4) * 2.2, -7 + Math.sin(rt * 3) * 2.2, 2.8, "#e8fbff", 0.85);
      } else if (style === "chakram") {
        rect(-3, -2.7, 10, 3.6, "#755a3e");
        rect(1, -3.2, 3, 4.6, "#d8b574");
        ctx.save();
        ctx.translate(16, -2.5);
        ctx.rotate(atk ? (1 - prog) * 7 : rt * 0.4);
        ctx.strokeStyle = ink; ctx.lineWidth = 4.6; ctx.beginPath(); ctx.arc(0, 0, 8.2, 0, TAU); ctx.stroke();
        ctx.strokeStyle = col; ctx.lineWidth = 2.7; ctx.beginPath(); ctx.arc(0, 0, 8.2, 0, TAU); ctx.stroke();
        ctx.strokeStyle = "#e8fbff"; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.arc(0, 0, 9.3, -1.2, 0.9); ctx.stroke();
        for (var ci = 0; ci < 4; ci++) {
          var ca = ci * Math.PI / 2 + Math.PI / 4;
          rect(Math.cos(ca) * 7.2 - 1, Math.sin(ca) * 7.2 - 1, 2, 2, "#e9fbff");
        }
        ctx.restore();
        glow(16, -2.5, 13, col, 0.08 + (atk ? 0.08 : 0));
      } else if (style === "hive") {
        rect(-2, -3, 12, 5, "#5f4936");
        rect(1, -3.6, 2, 6, "#d5ad63");
        artPoly([[9, -5.4], [21, -4.6], [24, -1.8], [21, 1.2], [9, 1.8]], "#c69332", ink, 1.1);
        for (var hc = 0; hc < 3; hc++) {
          ctx.fillStyle = "rgba(20,12,6,.65)";
          ctx.beginPath(); ctx.arc(12.2 + hc * 3.6, -1.9 + (hc % 2) * 3.3, 1.35, 0, TAU); ctx.fill();
          rect(11.8 + hc * 3.6, -2.4 + (hc % 2) * 3.3, 1, 1, rgba(col, 0.9));
        }
        rect(22.6, -3.3, 1.4, 2.6, rgba(col, 0.9));
        drawStar4(27 + Math.sin(rt * 5) * 2, -6 + Math.cos(rt * 4) * 2, 2, "#ffe16a", 0.8);
      } else if (style === "tesla") {
        rect(-2, -2.6, 13, 4, "#4b443d");
        rect(1, -3.2, 3, 5.2, "#d8b35c");
        rect(9, -4.6, 3, 7.6, "#7d8d95");
        artPoly([[12, -5.8], [24, -5], [24, 0.2], [12, 2.4]], "#8da0a8", ink, 1.1);
        var sparks = 3 + (atk ? 1 : 0);
        for (var ti = 0; ti < sparks; ti++) {
          var tx = 15 + ti * 3.6;
          rect(tx, -6.8 - (ti % 2) * 1.6, 1.8, 3.2, "#dce9ec");
          rect(tx + 1.1, -8.7 - (ti % 2) * 1.6, 1.2, 2.2, rgba(col, 0.95));
        }
        glow(22, -3.4, 8, col, 0.12 + 0.05 * Math.sin(rt * 14));
      } else if (style === "rail" || style === "sporegun") {
        if (style === "rail") {
          rect(-3, -3.2, 15, 5, "#3e4b56");
          rect(1, -2.4, 10, 1, "#a8b9c6");
          rect(10, -4.8, 21, 2.2, "#9fb3c4");
          rect(10, -1.3, 21, 2, "#627787");
          rect(18, -5.8, 2.2, 8, "#d2bd72");
          rect(25, -5, 2, 6, rgba(col, 0.85));
          rect(-1, 1.5, 7, 2.5, "#2e3a44");
          for (var rl = 0; rl < 3; rl++) rect(13 + rl * 4.3, -6.2, 2.6, 1.2, rgba(col, 0.8));
          glow(28, -3.4, 9 + (atk ? 7 * (1 - prog) : 0), col, 0.13 + (atk ? 0.12 : 0));
        } else {
          rect(-3, -2.8, 12, 4.2, "#4d5a48");
          rect(0, -3.4, 3, 5.4, "#c4ab69");
          artEllipse(15, -2.4, 8, 6.2, "#7e9c4e", ink, 1.1);
          artEllipse(15, -2.8, 5.8, 4.4, "#a6c563", null);
          for (var sp = 0; sp < 3; sp++) {
            artEllipse(12.5 + sp * 2.5, -2.8 + (sp % 2) * 2, 1.6 + (sp % 2) * 0.6, 1.4, "#e1f58b", "#3b4d28", 0.6);
          }
          rect(21.6, -3.5, 2.2, 2.2, rgba(col, 0.9));
          glow(15, -2.6, 10, "#c9e57a", 0.09);
        }
      } else {
        // 通用弩 / 枪
        rect(-3, -2.8, 12, 4, "#6d523b");
        rect(1, -3.4, 2.6, 5, "#d0ac6b");
        rect(8, -4.2, 15, 1.8, "#c9d5d6");
        rect(8, -2.2, 12, 1.2, "#71858b");
        rect(13, -4.8, 4, 1, rgba(col, 0.85));
        rect(19, 0.4, 3.5, 2.4, "#3f4c51");
      }
      ctx.restore();
      // 枪口焰 / 能量脉冲
      if (atk && prog < 0.34) {
        var fl = 1 - prog / 0.34;
        var fx = 4 + muzzleX, fy = -13 + bob + muzzleY + 13;
        glow(fx + 3, fy, 8 + fl * 7, col, 0.28 * fl);
        drawStar4(fx + 4, fy, 4 + fl * 5, rgba("#ffffff", 0.8 * fl), 1);
        drawStar4(fx + 7, fy, 2.5 + fl * 3, rgba(col, 0.9 * fl), 1);
        for (var fm = 0; fm < 3; fm++) {
          line(fx + 3, fy, fx + 9 + fl * 8, fy - 4 + fm * 4, rgba(col, 0.45 * fl), 1);
        }
      }
      ctx.restore();
      return;
    }
    // 近战：挥砍轨迹、手臂、武器
    var angleBase = both ? -Math.PI : heavy ? -2.35 : -2.02;
    var sweep = both ? TAU * 0.94 : heavy ? 3.7 : 2.15;
    var hitAt = atk ? Math.max(0.04, atk.hitAt || atk.dur * 0.48) : 1;
    var swingT = atk ? clamp((atk.t - hitAt * 0.35) / Math.max(0.08, atk.dur - hitAt * 0.35), 0, 1) : 0;
    var curAng = angleBase + sweep * swingT;
    var idleAng = both ? -0.3 : -0.98;
    var ang = atk ? curAng : idleAng + Math.sin(rt * 2.1) * 0.035;
    var slashA = atk ? Math.sin(clamp(atk.t / Math.max(0.1, atk.dur), 0, 1) * Math.PI) : 0;
    var tipX = Math.cos(ang) * reach * 0.9;
    var tipY = -12 + bob + Math.sin(ang) * reach * 0.9;
    if (atk && slashA > 0.02) {
      ctx.save();
      ctx.translate(3, -12 + bob);
      var rad = Math.max(14, reach * 0.86);
      var trail = clamp(0.55 + swingT * 0.5, 0, 1);
      ctx.lineCap = "round";
      // 柔和外光
      ctx.strokeStyle = rgba(col, 0.16 * slashA);
      ctx.lineWidth = heavy ? 12 : 8;
      ctx.beginPath(); ctx.arc(0, 0, rad - 1, angleBase, curAng); ctx.stroke();
      // 彩色刀光带
      ctx.strokeStyle = rgba(col, (heavy ? 0.58 : 0.48) * slashA);
      ctx.lineWidth = heavy ? 5.4 : 3.4;
      ctx.beginPath(); ctx.arc(0, 0, rad - 0.8, angleBase, curAng); ctx.stroke();
      // 内层暗影与白色高温刃口
      ctx.strokeStyle = rgba("#ffffff", 0.42 * slashA);
      ctx.lineWidth = heavy ? 2.3 : 1.5;
      ctx.beginPath(); ctx.arc(0, 0, rad + 0.3, angleBase, curAng); ctx.stroke();
      ctx.strokeStyle = rgba("#ffffff", 0.78 * slashA * trail);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(0, 0, rad + 2.1, angleBase + sweep * 0.24, curAng); ctx.stroke();
      // 拖尾残影
      for (var tr = 1; tr <= 3; tr++) {
        var trEnd = curAng - tr * 0.17;
        if (trEnd <= angleBase) continue;
        ctx.strokeStyle = rgba(tr % 2 ? "#ffffff" : col, (0.3 - tr * 0.07) * slashA);
        ctx.lineWidth = Math.max(1, (heavy ? 3 : 2) - tr * 0.45);
        ctx.beginPath(); ctx.arc(0, 0, rad - tr * 1.6, Math.max(angleBase, trEnd - 0.32), trEnd); ctx.stroke();
      }
      // 刀尖星芒与火花
      var tipX2 = Math.cos(curAng) * (rad + 2);
      var tipY2 = Math.sin(curAng) * (rad + 2);
      drawStar4(tipX2, tipY2, heavy ? 6.5 : 4.2, rgba("#ffffff", 0.75 * slashA), 1);
      drawStar4(tipX2, tipY2, heavy ? 10 : 6.5, rgba(col, 0.38 * slashA), 1);
      if (both) {
        ctx.strokeStyle = rgba(col, 0.25 * slashA);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, rad - 4, curAng, curAng + 0.7); ctx.stroke();
      }
      ctx.restore();
    }
    // 手臂与肩甲
    var handX = 4.5 + Math.cos(ang) * 5.4;
    var handY = -13.8 + bob + Math.sin(ang) * 4.9;
    artStroke([[2, -16 + bob], [handX - 1.2, handY - 1.8], [handX, handY]], ink, 4.8);
    artStroke([[2, -16 + bob], [handX - 1.2, handY - 1.8], [handX, handY]], "#24515f", 3.1);
    artStroke([[1.6, -16.4 + bob], [handX - 2.1, handY - 2.4]], "#5fa0a6", 0.9);
    artEllipse(handX, handY, 2.2, 2, "#6b878c", ink, 1.15);
    rect(handX - 0.7, handY - 1.4, 1.6, 1, "#ffd166");
    if (atk && hit && hit.lunge) {
      var dashA = Math.sin(prog * Math.PI);
      for (var li = 0; li < 3; li++) {
        line(-7 - li * 2, -9 - li * 2.5 + bob, -16 - li * 3, -9 - li * 2.5 + bob, rgba(col, 0.28 * dashA), 1.2);
      }
    }
    ctx.save();
    ctx.translate(handX, handY);
    ctx.rotate(ang);
    var L = atk && hit ? Math.max(18, reach * 0.72) : Math.max(17, reach * 0.58);
    var wood = "#6f5138", woodHi = "#b58a58", steel = "#dbe7e7", steelHi = "#f6ffff", steelDark = "#7d9499";
    ctx.shadowColor = "rgba(0,0,0,.7)";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 1;
    ctx.shadowOffsetY = 1;
    var grip = function () {
      rect(-3, -2.1, 6, 4.2, wood);
      rect(-3, -2.1, 6, 1, woodHi);
      rect(-1.4, -2.8, 1.5, 5.6, "#d7b16d");
    };
    var blade = function (len, height, edgeCol, curve) {
      var pts = curve
        ? [[3, -height / 2], [len * 0.58, -height * 0.62], [len, -height * 0.35], [len + 3, 0], [len * 0.92, height * 0.45], [len * 0.45, height * 0.62], [3, height / 2]]
        : [[3, -height / 2], [len, -height / 2], [len + 4, 0], [len, height / 2], [3, height / 2]];
      artPoly(pts, steel, ink, 1.1);
      artStroke([[5, -height * 0.28], [len - 2, -height * 0.28]], steelHi, 0.9);
      artStroke([[5, height * 0.24], [len - 1, height * 0.24]], steelDark, 0.8);
      artStroke([[len - 4, -height * 0.3], [len + 1.5, 0]], rgba(edgeCol, 0.95), 1.3);
    };
    switch (style) {
      case "dagger":
        grip();
        rect(2.4, -3.2, 1.8, 6.4, "#d9b36b");
        artPoly([[4, -1.7], [L + 2, -0.7], [L + 7, 0], [L + 2, 1.2], [4, 1.9]], steel, ink, 1.05);
        artStroke([[5, -0.5], [L + 3, 0.1]], steelHi, 0.8);
        rect(L + 4, -0.6, 2.6, 1.4, col);
        break;
      case "rapier":
        grip();
        ctx.strokeStyle = goldDark; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.arc(3, 0, 4.2, -1.1, 1.1); ctx.stroke();
        ctx.strokeStyle = gold; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(3, 0, 4.2, -1.1, 1.1); ctx.stroke();
        rect(4, -0.8, L + 12, 1.5, steel);
        rect(4, -0.8, L + 10, 0.5, steelHi);
        artPoly([[L + 14, -1.7], [L + 20, 0], [L + 14, 1.6]], steel, ink, 0.9);
        rect(L + 12, -0.6, 3, 1.2, col);
        break;
      case "whip":
        grip();
        var wp = [];
        for (var wi = 0; wi <= 11; wi++) {
          wp.push([5 + wi * 2.1, Math.sin(wi * 0.85 + rt * 5 + swingT * 5) * (2.3 + wi * 0.15)]);
        }
        artStroke(wp, ink, 3.2);
        artStroke(wp, "#9d6b46", 1.8);
        for (var wj = 2; wj < wp.length; wj += 3) rect(wp[wj][0], wp[wj][1] - 1, 1.7, 2, "#e1bc7c");
        var wt = wp[wp.length - 1];
        artPoly([[wt[0] - 1, wt[1] - 3], [wt[0] + 4, wt[1]], [wt[0] - 1, wt[1] + 4], [wt[0] - 3, wt[1]]], col, ink, 0.9);
        drawStar4(wt[0] + 1, wt[1], 3, rgba("#fff", 0.6), 1);
        break;
      case "claw":
        rect(-3, -2.6, 5, 5.2, "#44555c");
        rect(-1, -1.7, 3.2, 1.2, col);
        for (var cc = 0; cc < 3; cc++) {
          var cyy = -3.2 + cc * 3.2;
          artPoly([[1, cyy - 0.9], [L * 0.82, cyy - 1.9 - cc * 0.5], [L + 5, cyy - 1.2], [L * 0.78, cyy + 0.5], [1, cyy + 1.1]], steel, ink, 1);
          artStroke([[3, cyy - 0.4], [L + 1, cyy - 1.1]], cc === 1 ? col : steelHi, 0.9);
          rect(L + 1, cyy - 1.4, 2, 1.2, rgba("#ffffff", 0.7));
        }
        break;
      case "fan":
        grip();
        for (var fj = 0; fj < 4; fj++) {
          var fa = -0.72 + fj * 0.48;
          ctx.save(); ctx.rotate(fa);
          artPoly([[3, -0.7], [18, -2.8], [20, 0], [18, 2.8], [3, 0.7]], fj % 2 ? rgba(col, 0.72) : "#d4dfe0", ink, 1);
          if (fj === 3) artStroke([[5, -0.2], [17, -0.8]], steelHi, 0.8);
          ctx.restore();
        }
        artEllipse(3, 0, 2.5, 2.5, gold, ink, 1);
        break;
      case "baton":
        grip();
        rect(2, -2.7, L * 0.86, 5.4, "#2d4656");
        rect(2, -2.7, L * 0.86, 1.4, "#5d8ea4");
        rect(L * 0.7, -3.6, 3.2, 7.2, "#dcebf0");
        rect(L * 0.7 + 0.7, -2.4, 1.8, 4.8, col);
        for (var bi = 0; bi < 3; bi++) rect(4 + bi * 4.2, -1.4, 1.2, 2.8, "#b98952");
        break;
      case "tonfa":
        grip();
        rect(4, -2.3, L * 0.9, 4.6, "#dfe7e7");
        rect(4, -2.3, L * 0.9, 1.3, steelHi);
        rect(4, 0.7, L * 0.9, 0.7, steelDark);
        rect(10, -7, 3.8, 12.2, "#b99256");
        rect(10.8, -6.2, 1.2, 10.6, "#ffe46b");
        rect(L * 0.82, -3.2, 3.4, 6.4, "#fff6cc");
        break;
      case "cutlass":
        grip();
        ctx.strokeStyle = gold; ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(3.5, 0, 3.8, -1.25, 1.25); ctx.stroke();
        artPoly([[4, -3.2], [L * 0.6, -4.2], [L + 5, -2.4], [L + 8, 0], [L + 1, 3], [4, 3.8]], steel, ink, 1.1);
        artStroke([[5, -2.3], [L * 0.85, -2.6], [L + 6, -1.3]], steelHi, 0.9);
        artStroke([[5, 2.5], [L * 0.75, 2.2]], steelDark, 0.9);
        rect(L + 2, -1.4, 4, 1.6, col);
        break;
      case "hook":
        grip();
        rect(2, -1.4, L + 3, 2.8, "#8f6e4c");
        for (var hh = 0; hh < 4; hh++) rect(5 + hh * 4.5, -1.9, 1.3, 3.8, "#d0a66a");
        artStroke([[L + 3, 0], [L + 8, -0.5], [L + 11, 3.4], [L + 7, 7.4], [L + 2.5, 7]], ink, 4);
        artStroke([[L + 3, 0], [L + 8, -0.5], [L + 11, 3.4], [L + 7, 7.4], [L + 2.5, 7]], col, 2.3);
        artPoly([[L + 1, 5.1], [L + 4.8, 9.2], [L + 6.2, 6]], "#eaf7ff", ink, 0.8);
        break;
      case "lance":
        grip();
        rect(0, -1.2, L + 18, 2.4, "#8b6b48");
        rect(0, -1.2, L + 18, 0.8, "#d1ad76");
        artPoly([[L + 10, -4.6], [L + 21, 0], [L + 10, 4.6], [L + 13, 0]], steel, ink, 1.1);
        rect(L + 19, -0.8, 4.6, 1.6, "#fff3b0");
        artPoly([[L * 0.3, -1.1], [L * 0.3 - 6, 3.5], [L * 0.3 - 4, 0]], col, null);
        rect(L * 0.55, -3.3, 2, 6.6, "#d8b26e");
        break;
      case "scythe":
        rect(-3, -1.5, 5, 3, wood); rect(0, -1.1, L + 5, 2.2, "#7b5c43"); rect(0, -1.1, L + 5, 0.7, "#c29b67");
        artPoly([[L + 3, -2], [L + 11, -8], [L + 22, -6.5], [L + 14, -2.6], [L + 8, 0.5], [L + 3, 1]], "#d9e5e5", ink, 1.2);
        artStroke([[L + 6, -2.4], [L + 17, -5.4]], col, 1.6);
        artStroke([[L + 14, -6.3], [L + 21, -6.1]], steelHi, 0.8);
        rect(L * 0.28 + 2, -3.5, 3.2, 3.2, gold);
        break;
      case "hammer":
      case "frostmaul":
        grip();
        rect(2, -1.8, L, 3.6, wood);
        rect(2, -1.8, L, 1, woodHi);
        var hc2 = style === "frostmaul" ? "#c8f3ff" : col;
        artPoly([[L + 1, -8], [L + 12, -9.5], [L + 15.5, 0], [L + 12, 9.5], [L + 1, 8]], "#5b6d73", ink, 1.25);
        artPoly([[L + 2.5, -6.5], [L + 10.5, -7.5], [L + 12.5, 0], [L + 10.5, 7.5], [L + 2.5, 6.5]], hc2, null);
        rect(L + 4, -5.2, 6, 2.2, "rgba(255,255,255,.7)");
        rect(L + 8.5, -4.5, 2, 9, rgba("#0a1418", 0.35));
        if (style === "frostmaul") {
          artPoly([[L + 12, -6], [L + 17, -2.5], [L + 12, 5], [L + 14, 0]], "#e9fcff", ink, 0.9);
          drawStar4(L + 15, -3, 3, rgba("#ffffff", 0.7), 1);
        } else {
          rect(L + 12, -4.2, 2.4, 3.2, "#fff3b0");
        }
        break;
      case "greatsword":
        grip();
        rect(2, -4.4, 2.6, 8.8, goldDark); rect(2.5, -4.1, 1.2, 8.2, gold);
        artPoly([[5, -3.6], [L * 0.78, -3.2], [L + 7, -1.6], [L + 10, 0], [L + 7, 1.8], [L * 0.78, 3.2], [5, 3.6]], steel, ink, 1.2);
        artStroke([[7, -2.3], [L + 5, -1]], steelHi, 1.1);
        artStroke([[7, 2.2], [L + 1, 1]], steelDark, 0.9);
        rect(7, -0.65, L - 2, 1.3, rgba("#667f85", 0.65));
        rect(L - 1, -0.8, 2.4, 1.6, col);
        rect(8, -4.3, 2.2, 1.1, col);
        break;
      case "axe":
        grip();
        rect(2, -1.7, L, 3.4, wood);
        rect(2, -1.7, L, 0.9, woodHi);
        artPoly([[L * 0.62, -1.8], [L + 2, -10], [L + 9, -7], [L + 6, 0], [L + 9, 7], [L + 2, 10], [L * 0.62, 1.8]], "#9fb2b5", ink, 1.25);
        artStroke([[L + 4, -8], [L + 8, -5], [L + 6, 0]], col, 1.5);
        artStroke([[L + 6, 0], [L + 8, 5.5], [L + 4, 8]], col, 1.5);
        rect(L - 1, -2.4, 2.4, 4.8, "#d8b26e");
        break;
      case "anchor":
        grip();
        rect(2, -1.5, L, 3, "#7c8e91"); rect(2, -1.5, L, 0.8, "#c9dad9");
        rect(L - 9, -7, 3.2, 14, "#99b3b3"); rect(L - 10.2, -7.2, 5.6, 2, "#dcebea");
        ctx.strokeStyle = ink; ctx.lineWidth = 5.2; ctx.beginPath(); ctx.arc(L + 2, 0, 9.5, 0.2, Math.PI - 0.2); ctx.stroke();
        ctx.strokeStyle = "#a5c4c0"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(L + 2, 0, 9.5, 0.2, Math.PI - 0.2); ctx.stroke();
        artPoly([[L + 0, 9], [L + 2.5, 14], [L + 4.5, 9]], "#dbeceb", ink, 0.8);
        artPoly([[L - 9, 0], [L - 5.5, -3], [L - 5.5, 3]], col, null);
        break;
      case "mace":
        grip();
        rect(2, -1.6, L, 3.2, wood);
        rect(L * 0.72, -2.4, 2.2, 4.8, "#c59b5e");
        for (var ms = 0; ms < 6; ms++) {
          var ma = ms * Math.PI / 3;
          artPoly([[L + 3 + Math.cos(ma) * 6.2, Math.sin(ma) * 6.2 - 0.7], [L + 3 + Math.cos(ma) * 11.5, Math.sin(ma) * 11.5], [L + 3 + Math.cos(ma + 0.35) * 6.2, Math.sin(ma + 0.35) * 6.2 + 0.7]], "#d4b16a", ink, 0.8);
        }
        artEllipse(L + 3, 0, 6.2, 6.2, "#7f9397", ink, 1.2);
        artEllipse(L + 1.6, -1.6, 3.7, 3.7, "#c7d6d5", null);
        rect(L + 1.6, -1.3, 2.3, 2.3, col);
        break;
      case "drill":
        grip();
        rect(2, -4.2, L * 0.52, 8.4, "#5c6f75");
        rect(2, -4.2, L * 0.52, 1.5, "#9ab0b2");
        rect(6, -5.4, 2.5, 10.8, "#d2b06c");
        artPoly([[L * 0.54, -6.2], [L * 0.9, -3.4], [L + 12, 0], [L * 0.9, 3.4], [L * 0.54, 6.2]], "#c4d4d6", ink, 1.2);
        for (var dl = 0; dl < 4; dl++) {
          artStroke([[L * 0.58 + dl * 4.2, -5.2 + dl * 0.5], [L * 0.7 + dl * 4.2, 5.2 - dl * 0.5]], dl % 2 ? col : "#6f858b", 1);
        }
        rect(5, -2.3, 3.2, 4.6, rgba(col, 0.85));
        break;
      case "flail":
        grip();
        rect(2, -1.4, L * 0.44, 2.8, wood);
        var chainStart = L * 0.44 + 2;
        var flick = atk ? (swingT - 0.5) * 10 : Math.sin(rt * 2.5) * 1.8;
        for (var fli = 0; fli < 5; fli++) {
          rect(chainStart + fli * 3, Math.sin(fli * 0.9 + flick * 0.1) * 2, 2, 2, fli % 2 ? "#d4aa6c" : "#806a50");
        }
        var ballX = chainStart + 17, ballY = flick;
        artEllipse(ballX, ballY, 6.5, 6.5, "#85989b", ink, 1.2);
        for (var fb = 0; fb < 5; fb++) {
          var ba = fb * 1.25;
          artPoly([[ballX + Math.cos(ba) * 5, ballY + Math.sin(ba) * 5], [ballX + Math.cos(ba) * 10, ballY + Math.sin(ba) * 10], [ballX + Math.cos(ba + 0.45) * 5.4, ballY + Math.sin(ba + 0.45) * 5.4]], "#d1b06c", ink, 0.7);
        }
        rect(ballX - 2, ballY - 2, 4, 4, col);
        break;
      default:
        grip();
        rect(2, -3.6, 2, 7.2, gold);
        blade(L, 4.6, col, false);
        rect(L - 1, -0.7, 2.6, 1.4, col);
    }
    // 刀柄缠带与发光刃口
    artStroke([[2.5, -1.1], [L * 0.5, -1.3]], rgba("#ffffff", 0.22), 0.8);
    ctx.restore();
    // 命中时的瞬时光效
    if (atk && atk.hitDone && slashA > 0.05) {
      drawStar4(tipX, tipY - 2, heavy ? 9 : 6, rgba(col, 0.36 * slashA), 1);
      drawStar4(tipX, tipY - 2, heavy ? 4.6 : 3.4, rgba("#ffffff", 0.85 * slashA), 1);
    }
    ctx.restore();
  }

  /* 新敌人绘制：按家族分层塑形，保持手绘像素块的轮廓和清晰可读的蓄力动作 */
  function drawMorphEnemyHero(e, time) {
    var cx = Math.round(e.x + e.w / 2);
    var by = Math.round(e.y + e.h);
    var shape = e.shape || "bug";
    var col = e.color || "#8fa8b8";
    var accent = e.accent || "#fff2c4";
    var glowC = e.glow || accent;
    var ink = "#041014";
    var dark = shade(col, -0.46), mid = shade(col, -0.08), light = shade(col, 0.34), hi = shade(col, 0.76);
    var accD = shade(accent, -0.38), accL = shade(accent, 0.55);
    var seed = e.seed || 0;
    var bob = Math.sin(time * 2.8 + seed * 1.7) * (e.fly ? 2.4 : 0.65);
    var breath = Math.sin(time * 3.9 + seed * 2.3);
    var mode = e.mode || "";
    var act = e.actionKind || (/lunge|bash|dash|dive|charge_wind/.test(mode) ? "lunge" : /windup/.test(mode) ? "claw" : /slam|stomp/.test(mode) ? "stomp" : /volley|beam/.test(mode) ? "shoot" : /ring/.test(mode) ? "spin" : /summon/.test(mode) ? "summon" : "");
    var at = clamp((e.actionT || e.t || 0) / 0.42, 0, 1);
    var wind = e.mode === "windup" ? 0.7 + 0.3 * Math.sin(time * 10) : 0;
    var move = e.mode === "walk" ? Math.sin(e.t * 10 + seed) : 0;
    var hitFace = e.mode === "recover" ? 0.35 : 1;
    var deep = (e.elite ? 1.08 : 1) * (Math.max(bw, bh) <= 14 ? 1.26 : 1);
    var human = /^(matron|knight|dancer|monk|archer|mancer|warden|bearer|priest|herald|titan|imp|husk)$/.test(shape);
    var flyer = /^(hawk|wasp|flea|wraith|duster|whale|orb|eye|shade)$/.test(shape);
    var beast = /^(beast|hound|frog|toad|leaper|turtle|shell|spider|bug|stalker|tentacle|eel)$/.test(shape);
    var blob = /^(blob|mushroom|sprout|hive|furnace|cannon|petal|crystal)$/.test(shape);
    var bw = e.w, bh = e.h;
    var fl = e.facing < 0 ? -1 : 1;
    ctx.save();
    ctx.translate(cx, by + bob);
    ctx.scale(fl * deep, deep);
    // 地面接触阴影内的热源
    if (!e.fly) {
      ctx.fillStyle = rgba(glowC, 0.15 + 0.05 * breath);
      ctx.beginPath(); ctx.ellipse(0, 1, bw * 0.5, 2.2, 0, 0, TAU); ctx.fill();
    }
    // 种族基础光晕
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glow(0, -bh * 0.5, Math.max(bw, bh) * 0.72, glowC, 0.08 + 0.035 * breath);
    ctx.restore();

    /* ---------- 人形 ---------- */
    if (human) {
      var tall = shape === "titan" || shape === "matron" || shape === "warden" || shape === "priest" || shape === "herald";
      var legH = Math.max(5, bh * 0.34);
      var torsoH = Math.max(6, bh * 0.42);
      var headR = Math.max(4.2, bh * 0.22);
      var legSw = move * (tall ? 2.2 : 3);
      // 腿
      artStroke([[-bw * 0.18, -legH], [-bw * 0.22 + legSw * 0.5, -1]], ink, 3.4);
      artStroke([[bw * 0.18, -legH], [bw * 0.22 - legSw * 0.5, -1]], ink, 3.4);
      artStroke([[-bw * 0.18, -legH], [-bw * 0.22 + legSw * 0.5, -1]], mid, 2.2);
      artStroke([[bw * 0.18, -legH], [bw * 0.22 - legSw * 0.5, -1]], mid, 2.2);
      // 长袍 / 躯干
      var robe = /^(matron|mancer|priest|herald|dancer|monk|warden)$/.test(shape);
      if (robe) {
        var sway = Math.sin(time * 3 + seed) * 1.8 + move * 1.4;
        artPoly([[-bw * 0.28, -legH * 1.25], [-bw * 0.38 - sway, -1], [bw * 0.34 - sway * 0.4, -1], [bw * 0.28, -legH * 1.25]], dark, ink, 1.6);
        artPoly([[-bw * 0.2, -legH * 1.16], [-bw * 0.26 - sway * 0.6, -2], [bw * 0.2 - sway * 0.2, -2], [bw * 0.19, -legH * 1.16]], mid, null, 0);
        artStroke([[-bw * 0.08, -legH * 1.12], [-bw * 0.12 - sway * 0.4, -3]], rgba(accent, 0.72), 1.4);
        artStroke([[bw * 0.02, -legH * 1.1], [bw * 0.04 - sway * 0.2, -3]], rgba(accent, 0.35), 1);
      } else {
        artPoly([[-bw * 0.26, -legH - torsoH], [-bw * 0.31, -legH], [-bw * 0.1, -legH + 1], [-bw * 0.06, -legH - torsoH]], mid, ink, 1.7);
        artPoly([[bw * 0.06, -legH - torsoH], [bw * 0.1, -legH + 1], [bw * 0.31, -legH], [bw * 0.26, -legH - torsoH]], mid, ink, 1.7);
        artPoly([[-bw * 0.26, -legH - torsoH], [bw * 0.26, -legH - torsoH], [bw * 0.22, -legH - torsoH * 0.38], [-bw * 0.22, -legH - torsoH * 0.38]], light, ink, 1.6);
        artPoly([[-bw * 0.18, -legH - torsoH * 0.95], [bw * 0.1, -legH - torsoH * 0.95], [bw * 0.06, -legH - torsoH * 0.62], [-bw * 0.18, -legH - torsoH * 0.62]], rgba("#ffffff", 0.15), null, 0);
        rect(-bw * 0.2, -legH - 1.5, bw * 0.4, 2.5, accD);
        rect(-2.2, -legH - torsoH * 0.72, 4.4, 4.4, accent);
        rect(-1.2, -legH - torsoH * 0.72 + 1, 2.4, 2.2, "#fff8da");
      }
      // 手臂 / 武器
      var armSw = act ? -0.8 * Math.sin(at * Math.PI) : move * 1.4;
      var armX = bw * 0.32, armY = -legH - torsoH * 0.7;
      artStroke([[bw * 0.1, armY], [armX + 2, armY + 4 + armSw]], ink, 3.4);
      artStroke([[bw * 0.1, armY], [armX + 2, armY + 4 + armSw]], light, 2);
      artEllipse(armX + 2, armY + 4 + armSw, 2.4, 2.2, hi, ink, 1);
      // 头部与兜帽/头盔
      var hy = -legH - torsoH - headR * 0.72;
      if (shape === "knight" || shape === "titan") {
        artPoly([[-headR, hy + headR * 0.9], [-headR * 0.9, hy - headR * 0.4], [0, hy - headR * 1.35], [headR * 0.9, hy - headR * 0.4], [headR, hy + headR * 0.9]], light, ink, 1.7);
        artPoly([[-headR * 0.62, hy - headR * 0.2], [headR * 0.64, hy - headR * 0.2], [headR * 0.45, hy + headR * 0.45], [-headR * 0.45, hy + headR * 0.45]], ink, null, 0);
        rect(-headR * 0.4, hy + headR * 0.05, headR * 0.32, 1.9, glowC);
        rect(headR * 0.08, hy + headR * 0.05, headR * 0.32, 1.9, glowC);
        if (shape === "titan") {
          artPoly([[-headR * 0.8, hy - headR * 0.8], [-headR * 1.45, hy - headR * 1.65], [-headR * 0.5, hy - headR * 1.1]], accent, ink, 1.3);
          artPoly([[headR * 0.8, hy - headR * 0.8], [headR * 1.45, hy - headR * 1.65], [headR * 0.5, hy - headR * 1.1]], accent, ink, 1.3);
          artEllipse(0, -legH - torsoH * 0.68, 3.4, 3.4, glowC, ink, 1.2);
          ctx.save(); ctx.globalCompositeOperation = "lighter"; glow(0, -legH - torsoH * 0.68, 10, glowC, 0.35); ctx.restore();
        }
      } else if (shape === "imp") {
        artEllipse(0, hy, headR * 0.95, headR * 0.9, mid, ink, 1.6);
        artPoly([[-headR * 0.6, hy - headR * 0.55], [-headR * 1.25, hy - headR * 1.55], [-headR * 0.15, hy - headR * 0.9]], accent, ink, 1.2);
        artPoly([[headR * 0.6, hy - headR * 0.55], [headR * 1.25, hy - headR * 1.55], [headR * 0.15, hy - headR * 0.9]], accent, ink, 1.2);
        rect(-headR * 0.38, hy - 1, 2.8, 1.8, glowC); rect(headR * 0.12, hy - 1, 2.8, 1.8, glowC);
        artStroke([[0, -legH], [-bw * 0.55, -legH - 3 + Math.sin(time * 5) * 3]], accent, 1.8);
      } else {
        var hoodH = shape === "matron" || shape === "priest" || shape === "herald" ? headR * 1.5 : headR * 1.22;
        artPoly([[-headR * 1.05, hy + headR * 0.75], [-headR * 0.8, hy - hoodH * 0.5], [0, hy - hoodH], [headR * 0.8, hy - hoodH * 0.5], [headR * 1.05, hy + headR * 0.75]], dark, ink, 1.7);
        artPoly([[-headR * 0.72, hy + headR * 0.56], [-headR * 0.56, hy - hoodH * 0.35], [0, hy - hoodH * 0.76], [headR * 0.6, hy - hoodH * 0.3], [headR * 0.72, hy + headR * 0.56]], mid, null, 0);
        // 面罩
        artPoly([[-headR * 0.52, hy - headR * 0.08], [headR * 0.5, hy - headR * 0.08], [headR * 0.34, hy + headR * 0.58], [-headR * 0.34, hy + headR * 0.58]], hi, ink, 1.2);
        rect(-headR * 0.32, hy + headR * 0.08, headR * 0.25, 1.7, ink); rect(headR * 0.08, hy + headR * 0.08, headR * 0.25, 1.7, ink);
        rect(-headR * 0.28, hy + headR * 0.11, 1.1, 1.1, glowC); rect(headR * 0.12, hy + headR * 0.11, 1.1, 1.1, glowC);
        if (shape === "matron") {
          artPoly([[-headR * 0.9, hy - hoodH * 0.8], [0, hy - hoodH * 1.85], [headR * 0.9, hy - hoodH * 0.8], [0, hy - hoodH * 1.1]], accent, ink, 1.2);
          rect(0, hy - hoodH * 1.72, 2.2, 2.2, glowC);
        } else if (shape === "priest" || shape === "herald") {
          artPoly([[-headR * 0.6, hy - hoodH * 0.78], [0, hy - hoodH * 1.5], [headR * 0.6, hy - hoodH * 0.78]], accent, ink, 1.2);
          rect(-0.9, hy - hoodH * 1.36, 1.8, 1.8, glowC);
        } else if (shape === "archer") {
          ctx.strokeStyle = accent; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(armX + 3, armY + 4, 7, -1.25, 1.25); ctx.stroke();
          line(armX + 3, armY - 3, armX + 3, armY + 4, rgba("#fff", 0.35), 0.7);
          line(armX + 3, armY + 4, armX + 3, armY + 11, rgba("#fff", 0.35), 0.7);
        } else if (shape === "dancer") {
          artStroke([[-bw * 0.35, -legH - torsoH * 0.8], [-bw * 0.8 - move * 4, -legH - torsoH * 0.4]], accent, 1.6);
          artStroke([[bw * 0.35, -legH - torsoH * 0.8], [bw * 0.8 + move * 4, -legH - torsoH * 0.4]], accent, 1.6);
        } else if (shape === "mancer" || shape === "warden") {
          var stx = armX + 4, sty = armY + 4 + armSw;
          artGlowLine(stx, sty + 7, stx + 1, sty - 10, accent, 1.4, 0.45);
          artEllipse(stx + 1, sty - 12, 3.2, 3.2, accent, ink, 1);
          ctx.save(); ctx.globalCompositeOperation = "lighter"; glow(stx + 1, sty - 12, 8, glowC, 0.4 + 0.12 * breath); ctx.restore();
        }
      }
      // 攻击姿势光效
      if (act === "lunge" || act === "charge") {
        artGlowLine(bw * 0.4, -bh * 0.45, bw * 0.8 + 10 * at, -bh * 0.45, accent, 2, 0.5 * (1 - at * 0.5));
      } else if (act === "combo" || act === "claw" || act === "spin") {
        ctx.strokeStyle = rgba(accent, 0.65 * Math.sin(at * Math.PI));
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(bw * 0.15, -bh * 0.52, bw * 0.5 + 4, -0.9, 0.75); ctx.stroke();
      } else if (act === "shoot" || act === "beam") {
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        glow(bw * 0.45, -bh * 0.5, 6 + 4 * Math.sin(at * Math.PI), glowC, 0.5);
        ctx.restore();
      }
    }

    /* ---------- 飞行形 ---------- */
    else if (flyer) {
      var flap = Math.sin(time * 12 + seed) * 0.65 + (act ? 0.25 : 0);
      var wSpan = bw * (0.82 + 0.1 * Math.sin(time * 5 + seed));
      if (shape === "hawk") {
        artPoly([[-bw * 0.18, -bh * 0.55], [-wSpan - 8, -bh * 0.45 - flap * 5], [-bw * 0.05, -bh * 0.72]], dark, ink, 1.5);
        artPoly([[bw * 0.15, -bh * 0.55], [wSpan + 9, -bh * 0.36 - flap * 5], [bw * 0.08, -bh * 0.74]], mid, ink, 1.5);
        artEllipse(0, -bh * 0.52, bw * 0.42, bh * 0.28, light, ink, 1.7);
        artEllipse(-bw * 0.06, -bh * 0.64, bw * 0.2, bh * 0.18, hi, ink, 1.2);
        artPoly([[bw * 0.3, -bh * 0.6], [bw * 0.62, -bh * 0.5], [bw * 0.32, -bh * 0.46]], accent, ink, 1.1);
        rect(bw * 0.1, -bh * 0.66, 2.1, 1.6, glowC);
        artPoly([[-bw * 0.3, -bh * 0.48], [-bw * 0.72, -bh * 0.22 + flap * 2], [-bw * 0.2, -bh * 0.36]], dark, ink, 1.2);
      } else if (shape === "wasp") {
        artEllipse(0, -bh * 0.5, bw * 0.42, bh * 0.3, accent, ink, 1.6);
        artEllipse(-bw * 0.1, -bh * 0.5, bw * 0.2, bh * 0.29, mid, ink, 1.2);
        for (var ws = 0; ws < 3; ws++) rect(-bw * 0.04 + ws * 3, -bh * 0.73, 1.2, bh * 0.45, ink);
        artPoly([[-bw * 0.32, -bh * 0.42], [-bw * 0.78, -bh * 0.52 - flap * 4], [-bw * 0.34, -bh * 0.6]], rgba("#dff8ff", 0.5), ink, 1);
        artPoly([[bw * 0.24, -bh * 0.42], [bw * 0.75, -bh * 0.58 - flap * 4], [bw * 0.3, -bh * 0.58]], rgba("#dff8ff", 0.4), ink, 1);
        artStroke([[bw * 0.38, -bh * 0.5], [bw * 0.6, -bh * 0.42], [bw * 0.55, -bh * 0.34]], ink, 1.8);
        rect(bw * 0.14, -bh * 0.58, 2, 1.8, glowC);
      } else if (shape === "flea") {
        artEllipse(0, -bh * 0.55, bw * 0.34, bh * 0.3, mid, ink, 1.7);
        artEllipse(-bw * 0.16, -bh * 0.64, bw * 0.16, bh * 0.13, hi, null, 0);
        artGlowLine(-bw * 0.2, -bh * 0.35, -bw * 0.55, 0, accent, 1.5, 0.4);
        artGlowLine(bw * 0.16, -bh * 0.36, bw * 0.52, 0, accent, 1.5, 0.4);
        rect(bw * 0.08, -bh * 0.64, 2, 2, glowC);
        artStroke([[bw * 0.1, -bh * 0.78], [bw * 0.22, -bh * 0.92]], accent, 1.2);
      } else if (shape === "wraith" || shape === "shade") {
        var wave = Math.sin(time * 4 + seed) * 2;
        artPoly([[-bw * 0.32, -bh * 0.82], [0, -bh * 1.05], [bw * 0.34, -bh * 0.82], [bw * 0.26, -bh * 0.38], [bw * 0.4 + wave, -bh * 0.12], [bw * 0.08, -bh * 0.3], [-bw * 0.1, -bh * 0.08 - wave], [-bw * 0.24, -bh * 0.38]], dark, ink, 1.7);
        artPoly([[-bw * 0.22, -bh * 0.8], [0, -bh * 0.98], [bw * 0.24, -bh * 0.8], [bw * 0.16, -bh * 0.42], [0, -bh * 0.55], [-bw * 0.16, -bh * 0.42]], mid, null, 0);
        artEllipse(0, -bh * 0.76, bw * 0.22, bh * 0.17, hi, ink, 1.3);
        rect(-bw * 0.14, -bh * 0.78, 2.2, 1.8, glowC); rect(bw * 0.04, -bh * 0.78, 2.2, 1.8, glowC);
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        glow(0, -bh * 0.65, bw * 0.6, glowC, 0.16 + 0.08 * breath);
        ctx.restore();
        if (shape === "shade") artStroke([[-bw * 0.3, -bh * 0.45], [-bw * 0.7, -bh * 0.38 + wave]], accent, 1.4);
      } else if (shape === "duster") {
        for (var dr = 0; dr < 4; dr++) {
          var rr = bw * (0.45 - dr * 0.08);
          ctx.strokeStyle = rgba(dr % 2 ? accent : light, 0.5 - dr * 0.08);
          ctx.lineWidth = 2 - dr * 0.25;
          ctx.beginPath(); ctx.ellipse(0, -bh * (0.28 + dr * 0.16), rr + Math.sin(time * 5 + dr) * 2, bh * 0.13, 0.15, 0, TAU); ctx.stroke();
        }
        rect(-bw * 0.12, -bh * 0.68, 2.4, 2, glowC); rect(bw * 0.08, -bh * 0.68, 2.4, 2, glowC);
        artPoly([[-bw * 0.2, -bh * 0.52], [0, -bh * 0.35], [bw * 0.2, -bh * 0.52]], accent, ink, 1);
      } else if (shape === "whale") {
        artEllipse(0, -bh * 0.5, bw * 0.55, bh * 0.35, mid, ink, 1.8);
        artEllipse(-bw * 0.08, -bh * 0.42, bw * 0.4, bh * 0.22, light, null, 0);
        artPoly([[-bw * 0.5, -bh * 0.5], [-bw * 0.85, -bh * 0.68 - flap * 2], [-bw * 0.58, -bh * 0.35]], dark, ink, 1.4);
        artPoly([[bw * 0.36, -bh * 0.45], [bw * 0.72, -bh * 0.36 - flap * 2], [bw * 0.44, -bh * 0.3]], dark, ink, 1.2);
        rect(bw * 0.26, -bh * 0.56, 2.2, 2.2, glowC);
        artStroke([[-bw * 0.2, -bh * 0.34], [-bw * 0.03, -bh * 0.28], [bw * 0.14, -bh * 0.32]], rgba(accent, 0.55), 1.4);
        for (var wd = 0; wd < 4; wd++) dot(-bw * 0.3 + wd * bw * 0.17, -bh * 0.22 - (wd % 2) * 3, 1.1, accent, 0.65);
      } else if (shape === "orb" || shape === "eye") {
        var ringR = bw * 0.45 + Math.sin(time * 3 + seed) * 1.8;
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        glow(0, -bh * 0.52, bw * 0.85, glowC, 0.22 + 0.08 * breath);
        ctx.restore();
        artEllipse(0, -bh * 0.52, bw * 0.34, bh * 0.34, dark, ink, 1.8);
        artEllipse(0, -bh * 0.52, bw * 0.24, bh * 0.24, accent, ink, 1.2);
        if (shape === "eye") {
          artEllipse(0, -bh * 0.52, bw * 0.2, bh * 0.15, rgba("#fff8e0", 0.9), ink, 1);
          artEllipse(bw * 0.04, -bh * 0.52, bw * 0.07, bh * 0.13, glowC, ink, 1);
          ctx.strokeStyle = rgba(col, 0.8); ctx.lineWidth = 1.3;
          for (var et = 0; et < 4; et++) {
            ctx.beginPath(); ctx.arc(0, -bh * 0.52, bw * 0.3, 0.3 + et * 1.5, 0.6 + et * 1.5); ctx.stroke();
          }
        } else {
          artEllipse(0, -bh * 0.52, bw * 0.1, bh * 0.1, hi, null, 0);
        }
        ctx.strokeStyle = rgba(accent, 0.62); ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.ellipse(0, -bh * 0.52, ringR + 3, bh * 0.14, time * 1.2 + seed, 0, TAU); ctx.stroke();
      }
    }

    /* ---------- 走兽 / 虫类 ---------- */
    else if (beast) {
      var legCycle = Math.sin(time * 11 + seed) * 2.6 + move * 2;
      if (shape === "spider") {
        for (var sl = 0; sl < 4; sl++) {
          var lx = bw * (0.28 + sl * 0.08);
          var ly = -bh * (0.46 - sl * 0.04);
          artStroke([[-lx * 0.4, ly], [-lx - 4, ly - 4 - sl], [-lx - 8, -1 + sl * 2]], ink, 2.8);
          artStroke([[-lx * 0.4, ly], [-lx - 4, ly - 4 - sl], [-lx - 8, -1 + sl * 2]], mid, 1.5);
          var rx = bw * (0.32 + sl * 0.05);
          artStroke([[rx * 0.3, ly], [rx + 4, ly - 3 - sl + (sl % 2 ? legCycle * 0.35 : 0)], [rx + 8, -1 + sl * 2]], ink, 2.8);
          artStroke([[rx * 0.3, ly], [rx + 4, ly - 3 - sl], [rx + 8, -1 + sl * 2]], mid, 1.5);
        }
        artEllipse(-bw * 0.06, -bh * 0.55, bw * 0.38, bh * 0.32, accent, ink, 1.8);
        artEllipse(-bw * 0.15, -bh * 0.63, bw * 0.18, bh * 0.15, accL, null, 0);
        artEllipse(bw * 0.28, -bh * 0.56, bw * 0.2, bh * 0.21, light, ink, 1.4);
        dot(bw * 0.3, -bh * 0.6, 1.4, glowC, 1); dot(bw * 0.36, -bh * 0.55, 1.2, glowC, 0.8);
      } else if (shape === "bug") {
        artEllipse(0, -bh * 0.46, bw * 0.36, bh * 0.36, mid, ink, 1.8);
        artPoly([[-bw * 0.34, -bh * 0.45], [0, -bh * 0.88], [bw * 0.34, -bh * 0.45]], light, ink, 1.4);
        line(0, -bh * 0.85, 0, -bh * 0.12, rgba(ink, 0.85), 1.4);
        artEllipse(bw * 0.3, -bh * 0.44, bw * 0.16, bh * 0.17, dark, ink, 1.3);
        rect(bw * 0.34, -bh * 0.5, 2.2, 2.2, glowC);
        for (var bl = 0; bl < 3; bl++) {
          artStroke([[-bw * 0.28, -bh * (0.34 - bl * 0.08)], [-bw * 0.55, -1 + bl * 2]], ink, 2.2);
          artStroke([[bw * 0.1, -bh * (0.3 - bl * 0.08)], [bw * 0.22, -1 + bl * 2]], ink, 2.2);
        }
        artStroke([[bw * 0.38, -bh * 0.58], [bw * 0.6, -bh * 0.8]], accent, 1.2);
      } else if (shape === "tentacle" || shape === "eel") {
        var segs = 8;
        for (var ti = 0; ti < segs; ti++) {
          var tx = -bw * 0.35 + (ti / (segs - 1)) * bw * 0.72;
          var ty = -bh * (0.18 + Math.sin(ti * 0.9 + time * 3 + seed) * 0.09 + ti * 0.07);
          var tr = bw * (0.14 - ti * 0.008);
          artEllipse(tx, ty, tr, tr * 0.95, ti % 2 ? accent : col, ink, 1.4);
        }
        var hx = bw * 0.4, hyy = -bh * 0.72 + Math.sin(time * 3 + seed) * 2;
        artEllipse(hx, hyy, bw * 0.2, bh * 0.22, light, ink, 1.6);
        rect(hx + bw * 0.06, hyy - 1.4, 2, 2, glowC);
        for (var tt = 0; tt < 4; tt++) dot(hx - bw * 0.25 + tt * bw * 0.14, hyy + 7 + (tt % 2) * 2, 1, ink, 0.6);
      } else if (shape === "frog" || shape === "toad") {
        var hop = e.mode === "walk" && Math.abs(e.vy) > 30 ? 2 : 0;
        artEllipse(0, -bh * 0.42 - hop, bw * 0.4, bh * 0.31, mid, ink, 1.7);
        artEllipse(-bw * 0.08, -bh * 0.3 - hop, bw * 0.26, bh * 0.16, light, null, 0);
        artEllipse(-bw * 0.4, -bh * 0.2, bw * 0.18, bh * 0.14, dark, ink, 1.3);
        artEllipse(bw * 0.38, -bh * 0.2, bw * 0.2, bh * 0.14, dark, ink, 1.3);
        artEllipse(bw * 0.22, -bh * 0.7 - hop, bw * 0.17, bh * 0.16, light, ink, 1.3);
        rect(bw * 0.27, -bh * 0.74 - hop, 2, 2, glowC);
        artStroke([[-bw * 0.03, -bh * 0.37 - hop], [-bw * 0.22, -bh * 0.2 - hop]], accent, 1.4);
        for (var fs = 0; fs < 3; fs++) {
          dot(-bw * 0.2 + fs * bw * 0.2, -bh * 0.55 - hop + (fs % 2) * 3, 1.2, accent, 0.65);
          if (shape === "toad") dot(bw * 0.04 + fs * bw * 0.1, -bh * 0.38 - hop, 1.1, glowC, 0.5);
        }
      } else if (shape === "turtle" || shape === "shell") {
        if (shape === "turtle") {
          artEllipse(-bw * 0.4, -bh * 0.28, bw * 0.13, bh * 0.14, light, ink, 1.4);
          rect(-bw * 0.48, -bh * 0.33, 2, 2, glowC);
        }
        ctx.fillStyle = mid; ctx.strokeStyle = ink; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.ellipse(0, -bh * 0.45, bw * 0.43, bh * 0.4, 0, Math.PI, TAU); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = rgba(accent, 0.65); ctx.lineWidth = 1.2;
        for (var ts = 0; ts < 3; ts++) {
          ctx.beginPath(); ctx.ellipse(0, -bh * 0.42, bw * (0.16 + ts * 0.1), bh * (0.15 + ts * 0.09), 0, Math.PI, TAU); ctx.stroke();
        }
        rect(-bw * 0.24, -bh * 0.72, bw * 0.3, 2, rgba("#fff", 0.18));
        for (var tl = 0; tl < 2; tl++) artStroke([[-bw * 0.3 + tl * bw * 0.52, -bh * 0.16], [-bw * 0.34 + tl * bw * 0.6, -1]], dark, 3);
      } else {
        // 狼/豹/獾等四足兽
        var arch = shape === "beast" ? 1.15 : 1;
        artEllipse(0, -bh * 0.43, bw * 0.42, bh * 0.26 * arch, mid, ink, 1.8);
        artEllipse(-bw * 0.03, -bh * 0.54, bw * 0.3, bh * 0.1, light, null, 0);
        artPoly([[bw * 0.22, -bh * 0.61], [bw * 0.52, -bh * 0.7], [bw * 0.55, -bh * 0.43], [bw * 0.28, -bh * 0.38]], light, ink, 1.6);
        artPoly([[bw * 0.36, -bh * 0.68], [bw * 0.44, -bh * 0.92], [bw * 0.49, -bh * 0.68]], dark, ink, 1.2);
        rect(bw * 0.42, -bh * 0.63, 1.9, 1.7, glowC);
        artStroke([[bw * 0.5, -bh * 0.46], [bw * 0.64, -bh * 0.5]], ink, 2.2);
        if (shape === "beast") {
          for (var mane = 0; mane < 5; mane++) artPoly([[-bw * 0.25 - mane * 3, -bh * 0.66 + mane * 3], [-bw * 0.4 - mane * 4, -bh * 0.55 + mane * 3], [-bw * 0.22 - mane * 3, -bh * 0.5 + mane * 3]], accent, ink, 1);
        }
        var fl1 = legCycle * 0.6;
        artStroke([[-bw * 0.28, -bh * 0.28], [-bw * 0.3 + fl1, -1]], dark, 3.3);
        artStroke([[bw * 0.22, -bh * 0.28], [bw * 0.24 - fl1, -1]], dark, 3.3);
        artStroke([[-bw * 0.16, -bh * 0.25], [-bw * 0.16 - fl1, -1]], ink, 2.8);
        artStroke([[bw * 0.12, -bh * 0.25], [bw * 0.1 + fl1, -1]], ink, 2.8);
        artStroke([[-bw * 0.42, -bh * 0.52], [-bw * 0.68, -bh * 0.62 + Math.sin(time * 4 + seed) * 2.5]], accent, 1.8);
        if (shape === "flea" || shape === "leaper") artStroke([[bw * 0.2, -bh * 0.36], [bw * 0.46, -bh * 0.1]], accent, 1.6);
      }
    }

    /* ---------- 菌类 / 软体 / 晶体 / 机械 ---------- */
    else if (blob) {
      var pulse = 1 + 0.035 * Math.sin(time * 3.2 + seed);
      if (shape === "mushroom" || shape === "sprout") {
        var capW = bw * 0.56, capY = -bh * 0.62;
        artPoly([[-bw * 0.19, -bh * 0.18], [-bw * 0.14, capY + 3], [bw * 0.14, capY + 3], [bw * 0.19, -bh * 0.18]], dark, ink, 1.5);
        ctx.fillStyle = accent; ctx.strokeStyle = ink; ctx.lineWidth = 1.7;
        ctx.beginPath(); ctx.ellipse(0, capY, capW, bh * 0.3 * pulse, 0, Math.PI, TAU); ctx.closePath(); ctx.fill(); ctx.stroke();
        artEllipse(-capW * 0.28, capY - bh * 0.16, capW * 0.34, bh * 0.07, rgba("#fff", 0.18), null, 0);
        var spots = shape === "mushroom" ? 4 : 2;
        for (var sp = 0; sp < spots; sp++) dot(-capW * 0.55 + sp * capW * 0.38, capY - bh * (0.1 + (sp % 2) * 0.09), 1.7, shape === "mushroom" ? accL : glowC, 0.85);
        if (shape === "sprout") {
          artStroke([[-capW * 0.7, capY], [-capW * 0.95, capY - 6]], light, 1.5);
          artStroke([[capW * 0.72, capY], [capW * 0.96, capY - 6]], light, 1.5);
        }
        rect(-bw * 0.14, -bh * 0.36, 1.6, 2, glowC); rect(bw * 0.1, -bh * 0.36, 1.6, 2, glowC);
        artEllipse(0, -bh * 0.14, bw * 0.2, bh * 0.08, rgba(accent, 0.3), null, 0);
      } else if (shape === "hive") {
        artEllipse(0, -bh * 0.48, bw * 0.43 * pulse, bh * 0.44 * pulse, mid, ink, 1.9);
        ctx.strokeStyle = rgba(accent, 0.55); ctx.lineWidth = 1.2;
        for (var hr = 0; hr < 3; hr++) {
          ctx.beginPath(); ctx.ellipse(0, -bh * 0.48, bw * (0.36 - hr * 0.09), bh * (0.38 - hr * 0.1), 0, 0, TAU); ctx.stroke();
        }
        for (var hc = 0; hc < 4; hc++) {
          var ha = -0.6 + hc * 0.4;
          ctx.fillStyle = rgba(glowC, 0.45 + 0.2 * Math.sin(time * 4 + hc));
          ctx.beginPath(); ctx.ellipse(Math.cos(ha) * bw * 0.2, -bh * 0.48 + Math.sin(ha) * bh * 0.24, 2.2, 1.8, ha, 0, TAU); ctx.fill();
        }
        rect(-bw * 0.16, -bh * 0.86, 3, 2.4, accent);
      } else if (shape === "furnace" || shape === "cannon") {
        artPoly([[-bw * 0.38, -bh * 0.1], [-bw * 0.44, -bh * 0.74], [-bw * 0.12, -bh * 0.92], [bw * 0.3, -bh * 0.82], [bw * 0.42, -bh * 0.25], [bw * 0.34, -bh * 0.08]], dark, ink, 1.9);
        artPoly([[-bw * 0.3, -bh * 0.28], [-bw * 0.34, -bh * 0.68], [-bw * 0.08, -bh * 0.8], [bw * 0.24, -bh * 0.72], [bw * 0.32, -bh * 0.3]], mid, ink, 1.4);
        var ventCol = rgba("#ff9d58", 0.85);
        for (var vn = 0; vn < 3; vn++) {
          rect(-bw * 0.14 + vn * bw * 0.15, -bh * 0.58, bw * 0.08, bh * 0.26, ventCol);
          rect(-bw * 0.12 + vn * bw * 0.15, -bh * 0.58, bw * 0.03, bh * 0.26, rgba("#fff1b8", 0.75));
        }
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        glow(0, -bh * 0.45, bw * 0.55, "#ff9d58", 0.18 + 0.06 * breath);
        ctx.restore();
        if (shape === "cannon") {
          artPoly([[bw * 0.2, -bh * 0.62], [bw * 0.7, -bh * 0.72], [bw * 0.74, -bh * 0.58], [bw * 0.22, -bh * 0.48]], light, ink, 1.5);
          artEllipse(bw * 0.72, -bh * 0.65, 3.2, 4.4, ink, null, 0);
        } else {
          artPoly([[-bw * 0.14, -bh * 0.91], [bw * 0.16, -bh * 0.91], [bw * 0.1, -bh * 1.08], [-bw * 0.08, -bh * 1.08]], accent, ink, 1.3);
        }
        rect(-bw * 0.3, -bh * 0.24, bw * 0.12, bh * 0.18, "#0b1118");
        rect(bw * 0.14, -bh * 0.24, bw * 0.12, bh * 0.18, "#0b1118");
      } else if (shape === "crystal") {
        for (var cr = 0; cr < 5; cr++) {
          var cxo = -bw * 0.38 + cr * bw * 0.19;
          var ch = bh * (0.55 + (cr % 2 ? 0.32 : 0.12));
          artPoly([[cxo - 3, -1], [cxo, -ch], [cxo + 3, -1]], cr === 2 ? accL : accent, ink, 1.3);
          line(cxo, -1, cxo, -ch + 3, rgba("#fff", 0.32), 0.8);
        }
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        glow(0, -bh * 0.5, bw * 0.6, glowC, 0.2 + 0.08 * breath);
        ctx.restore();
        rect(-1.5, -bh * 0.55, 3, 3, "#fff");
      } else {
        var wob = Math.sin(time * 4 + seed) * bw * 0.03;
        artEllipse(0, -bh * 0.4 + wob, bw * 0.42 * pulse, bh * 0.38 * pulse, mid, ink, 1.8);
        artEllipse(-bw * 0.13, -bh * 0.56, bw * 0.17, bh * 0.12, rgba("#fff", 0.28), null, 0);
        artEllipse(0, -bh * 0.42, bw * 0.3 * pulse, bh * 0.2 * pulse, rgba(accent, 0.25), null, 0);
        if (shape === "petal") {
          for (var pt = 0; pt < 5; pt++) {
            var pa = -2.3 + pt * 0.8 + Math.sin(time * 2 + seed) * 0.08;
            artPoly([[Math.cos(pa) * bw * 0.2, -bh * 0.55 + Math.sin(pa) * bh * 0.12], [Math.cos(pa) * bw * 0.65, -bh * 0.78 + Math.sin(pa) * bh * 0.32], [Math.cos(pa) * bw * 0.32, -bh * 0.38]], accent, ink, 1.2);
          }
        }
        rect(bw * 0.08, -bh * 0.5, 2.4, 1.8, glowC); rect(bw * 0.2, -bh * 0.5, 2.4, 1.8, glowC);
      }
    }

    /* ---------- 未知形状兜底 ---------- */
    else {
      artEllipse(0, -bh * 0.48, bw * 0.38, bh * 0.38, mid, ink, 1.8);
      artEllipse(0, -bh * 0.55, bw * 0.22, bh * 0.2, light, ink, 1.2);
      rect(bw * 0.08, -bh * 0.58, 2.2, 2, glowC);
      artStroke([[-bw * 0.15, -bh * 0.2], [-bw * 0.34, -1]], dark, 3);
      artStroke([[bw * 0.15, -bh * 0.2], [bw * 0.34, -1]], dark, 3);
    }

    drawMorphEnemyFx(e, time, bw, bh, seed, wind);
    ctx.restore();
  }

  function drawMorphEnemyFx(e, time, bw, bh, seed, wind) {
    /* ---------- 防御盾 / 蓄力护环 ---------- */
    if (e.block && e.shieldUp) {
      ctx.save();
      var shX = bw * 0.4, shY = -bh * 0.48;
      var shR = Math.max(9, bh * 0.46);
      ctx.strokeStyle = rgba("#9be4ff", 0.7 + 0.1 * Math.sin(time * 6));
      ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.arc(shX, shY, shR, -1.2, 1.2); ctx.stroke();
      ctx.strokeStyle = rgba("#fff", 0.28); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(shX, shY, shR * 0.72, -0.9, 0.9); ctx.stroke();
      artPoly([[shX - 3, shY - shR * 0.55], [shX + 5, shY], [shX - 3, shY + shR * 0.55], [shX - 7, shY]], rgba("#b9f0ff", 0.35), rgba("#e6fbff", 0.6), 1);
      ctx.restore();
    }
    if (e.shieldBreakT > 0) {
      ctx.save();
      ctx.strokeStyle = rgba("#ffd37a", 0.6 + 0.2 * Math.sin(time * 12));
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(0, -bh * 0.5, bh * 0.55, -0.6, 0.6); ctx.stroke();
      drawStar4(0, -bh * 1.05, 4, "#ffd37a", 0.8);
      ctx.restore();
    }
    if (wind > 0) {
      ctx.save();
      ctx.strokeStyle = rgba("#ffdb7a", 0.32 + 0.25 * wind);
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(0, -bh * 0.45, bh * (0.62 + 0.14 * wind), -0.7, 0.7); ctx.stroke();
      ctx.restore();
    }
    // 精英装饰光环
    if (e.elite) {
      ctx.save();
      ctx.strokeStyle = rgba("#ff7cb4", 0.4 + 0.14 * Math.sin(time * 4 + seed));
      ctx.lineWidth = 1.1;
      ctx.beginPath(); ctx.ellipse(0, 0, bw * 0.62, 4, 0, 0, TAU); ctx.stroke();
      drawStar4(0, -bh - 6 + Math.sin(time * 3 + seed) * 2, 3, "#ffd3e7", 0.7);
      ctx.restore();
    }
    // 状态特效
    if ((e.burnT || 0) > 0) {
      for (var bi = 0; bi < 3; bi++) {
        var bx = (bi - 1) * bw * 0.22 + Math.sin(time * 9 + bi) * 2;
        var byf = -bh * (0.65 + 0.12 * bi) - ((time * 26 + bi * 7) % 9);
        artPoly([[bx - 2.2, byf + 4], [bx, byf - 2], [bx + 2.2, byf + 4], [bx, byf + 2]], bi === 1 ? "#ffe0a0" : "#ff8a4c", null, 0);
      }
    }
    if ((e.poisonT || 0) > 0 || (e.bleedT || 0) > 0) {
      var poc = (e.poisonT || 0) > 0 ? "#b5f060" : "#ff5a76";
      for (var pi = 0; pi < 3; pi++) {
        dot((pi - 1) * bw * 0.2, -bh * 0.75 + ((time * 18 + pi * 11) % 12), 1.4, poc, 0.7);
      }
    }
    if (e.slowT > 0) {
      ctx.save(); ctx.globalAlpha *= 0.5;
      for (var fi = 0; fi < 3; fi++) {
        var fa = time * 0.6 + fi * 2.1;
        artStroke([[Math.cos(fa) * bw * 0.5, -bh * 0.5 + Math.sin(fa) * bh * 0.3], [Math.cos(fa) * bw * 0.5 + 3, -bh * 0.5 + Math.sin(fa) * bh * 0.3 - 3]], "#c8f4ff", 1);
      }
      ctx.restore();
    }
    if (e.stunT > 0) {
      ctx.save();
      for (var si = 0; si < 3; si++) {
        var sa = time * 4 + si * TAU / 3;
        drawStar4(Math.cos(sa) * 8, -bh - 7 + Math.sin(sa) * 2.2, 2.2, "#ffe57a", 0.85);
      }
      ctx.restore();
    }
  }

  function drawTerrain(room, time) {
    if (!room || !room.terrain || !room.terrain.length) return;
    room.terrain.forEach(function (tr) {
      var def = TERRAIN_DEFS[tr.type] || { name: "地形", color: "#ffffff" };
      var col = def.color, cx = tr.x + tr.w / 2, x0 = tr.x, x1 = tr.x + tr.w;
      var gy = tr.y == null ? GY : tr.y;
      ctx.save();
      if (tr.type === "oil") {
        ctx.fillStyle = "rgba(10,30,24,.62)"; ctx.beginPath(); ctx.ellipse(cx, gy - 2, tr.w / 2, 9, 0, 0, TAU); ctx.fill();
        for (var i = 0; i < 5; i++) {
          var xx = x0 + tr.w * (i + 0.5) / 5;
          ctx.strokeStyle = rgba(col, 0.55 + 0.25 * Math.sin(time * 4 + i * 1.7)); ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.ellipse(xx, gy - 2 + Math.sin(time * 2 + i) * 1.5, 11, 3, 0, 0.2, Math.PI - 0.2); ctx.stroke();
        }
        for (var oi = 0; oi < 4; oi++) { ctx.fillStyle = rgba("#d6fff0", 0.35); ctx.beginPath(); ctx.arc(x0 + 18 + oi * (tr.w / 5), gy - 8 - Math.sin(time * 3 + oi) * 2, 1.8, 0, TAU); ctx.fill(); }
      } else if (tr.type === "rivet") {
        ctx.fillStyle = "rgba(20,26,32,.72)"; ctx.fillRect(x0, gy - 7, tr.w, 7);
        ctx.strokeStyle = rgba(col, 0.65); ctx.lineWidth = 1.2; ctx.strokeRect(x0 + 0.5, gy - 7.5, tr.w - 1, 7);
        for (var ri = 0; ri < Math.floor(tr.w / 16); ri++) {
          var rx = x0 + 10 + ri * 16, off = mod(time * 44 * (tr.dir || 1), 16);
          ctx.fillStyle = rgba("#ffe0a8", 0.7); ctx.beginPath(); ctx.moveTo(rx + off - 4, gy - 5); ctx.lineTo(rx + off + 2, gy - 3.5); ctx.lineTo(rx + off - 4, gy - 2); ctx.fill();
          ctx.fillStyle = rgba("#8a6a3d", 0.8); ctx.beginPath(); ctx.arc(rx - 5, gy - 2, 1.2, 0, TAU); ctx.fill();
        }
      } else if (tr.type === "steam") {
        ctx.fillStyle = "rgba(14,32,40,.7)"; ctx.fillRect(x0, gy - 4, tr.w, 4);
        for (var gi = 0; gi < Math.floor(tr.w / 18); gi++) { ctx.strokeStyle = rgba(col, 0.55); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x0 + 8 + gi * 18, gy - 5); ctx.lineTo(x0 + 8 + gi * 18, gy); ctx.stroke(); }
        for (var si = 0; si < 5; si++) {
          var sx = x0 + 15 + (si * 37 + time * 20) % Math.max(20, tr.w - 30), sy = gy - 6 - mod(time * 34 + si * 13, 30);
          ctx.fillStyle = rgba("#e8f8ff", 0.25 + 0.15 * Math.sin(time * 8 + si)); ctx.beginPath(); ctx.arc(sx, sy, 4 + (si % 2) * 2, 0, TAU); ctx.fill();
        }
      } else if (tr.type === "glass") {
        ctx.fillStyle = "rgba(40,80,92,.35)"; ctx.fillRect(x0, gy - 3, tr.w, 3);
        ctx.strokeStyle = rgba(col, 0.45); ctx.lineWidth = 1;
        for (var gi2 = 1; gi2 < 6; gi2++) { ctx.beginPath(); ctx.moveTo(x0 + tr.w * gi2 / 6, gy - 3); ctx.lineTo(x0 + tr.w * gi2 / 6 + 5, gy); ctx.stroke(); }
        ctx.strokeStyle = rgba("#ffffff", 0.35); for (var gj = 0; gj < 3; gj++) { ctx.beginPath(); ctx.moveTo(x0 + 12 + gj * tr.w / 3, gy - 2); ctx.lineTo(x0 + 24 + gj * tr.w / 3, gy - 2); ctx.stroke(); }
        if (player && player.onGround && !player.onPlatform && player.x + player.w / 2 >= x0 && player.x + player.w / 2 <= x1) {
          var cr = clamp((player.terrainT || 0) / 0.7, 0, 1);
          if (cr > 0.08) { ctx.strokeStyle = rgba("#ffffff", 0.5 + 0.4 * cr); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(cx - 8 * cr, gy - 2); ctx.lineTo(cx + 4, gy - 9 * cr); ctx.lineTo(cx + 10 * cr, gy - 1); ctx.stroke(); }
        }
      } else if (tr.type === "star") {
        ctx.fillStyle = "rgba(32,28,76,.35)"; ctx.fillRect(x0, gy - 3, tr.w, 3);
        for (var st = 0; st < 8; st++) {
          var sx2 = x0 + (st * 23 + 9) % Math.max(16, tr.w - 8), sy2 = gy - 4 - mod(time * 18 + st * 7, 28);
          ctx.fillStyle = rgba(col, 0.45 + 0.3 * Math.sin(time * 5 + st)); ctx.fillRect(sx2 - 1, sy2 - 1, 2, 2);
          if (st % 3 === 0) { ctx.fillRect(sx2 - 3, sy2, 6, 1); ctx.fillRect(sx2, sy2 - 3, 1, 6); }
        }
      } else if (tr.type === "prism") {
        ctx.fillStyle = "rgba(40,24,52,.45)"; ctx.fillRect(x0, gy - 3, tr.w, 3);
        var bm = 0.5 + 0.5 * Math.sin(time * 3.2 + tr.phase);
        ctx.fillStyle = rgba(col, 0.08 + 0.14 * bm); ctx.fillRect(cx - 4, 0, 8, gy);
        ctx.strokeStyle = rgba("#ffffff", 0.35 + 0.3 * bm); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, gy); ctx.stroke();
        ctx.fillStyle = rgba(col, 0.45); ctx.beginPath(); ctx.moveTo(cx, gy - 34); ctx.lineTo(cx - 12, gy); ctx.lineTo(cx + 12, gy); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = rgba("#ffffff", 0.65); ctx.beginPath(); ctx.moveTo(cx, gy - 34); ctx.lineTo(cx - 12, gy); ctx.lineTo(cx + 12, gy); ctx.stroke();
      } else if (tr.type === "current") {
        var flow = Math.sin(time * 1.4 + tr.phase);
        for (var ci = 0; ci < 6; ci++) {
          var yy = gy - 2 - ci * 2.2;
          ctx.strokeStyle = rgba(col, 0.25 + 0.2 * Math.sin(time * 2 + ci)); ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(x0 + 4, yy); ctx.quadraticCurveTo(cx, yy + flow * 3, x1 - 4, yy); ctx.stroke();
        }
        var ax = flow >= 0 ? x1 - 12 : x0 + 12;
        ctx.strokeStyle = rgba("#d9fbff", 0.55); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(ax - (flow >= 0 ? 6 : -6), gy - 12); ctx.lineTo(ax + (flow >= 0 ? 4 : -4), gy - 9); ctx.lineTo(ax - (flow >= 0 ? 6 : -6), gy - 6); ctx.stroke();
      } else if (tr.type === "bubble") {
        ctx.fillStyle = "rgba(18,52,66,.35)"; ctx.fillRect(x0, gy - 3, tr.w, 3);
        for (var bi = 0; bi < 6; bi++) {
          var bx2 = x0 + (bi * 27 + 13) % Math.max(20, tr.w - 12), by2 = gy - 5 - mod(time * 26 + bi * 11, 44);
          ctx.strokeStyle = rgba("#d6ffff", 0.35 + 0.25 * Math.sin(time * 6 + bi)); ctx.lineWidth = 1;
          ctx.beginPath(); ctx.arc(bx2, by2, 3 + (bi % 3), 0, TAU); ctx.stroke();
          ctx.fillStyle = rgba(col, 0.14); ctx.beginPath(); ctx.arc(bx2, by2, 2, 0, TAU); ctx.fill();
        }
      } else if (tr.type === "barnacle") {
        ctx.fillStyle = "rgba(30,28,22,.5)"; ctx.fillRect(x0, gy - 4, tr.w, 4);
        for (var ba = 0; ba < Math.floor(tr.w / 20); ba++) {
          var bx3 = x0 + 12 + ba * 20, hh = 8 + ((ba * 7) % 9);
          ctx.fillStyle = rgba("#d6b38a", 0.55); ctx.beginPath(); ctx.moveTo(bx3 - 6, gy); ctx.lineTo(bx3, gy - hh); ctx.lineTo(bx3 + 6, gy); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = rgba("#7c5a3f", 0.8); ctx.lineWidth = 1; ctx.stroke();
          ctx.fillStyle = rgba("#2a2018", 0.8); ctx.beginPath(); ctx.arc(bx3, gy - 2, 1.4, 0, TAU); ctx.fill();
        }
      } else if (tr.type === "moss") {
        for (var mi = 0; mi < 6; mi++) {
          var mx = x0 + (mi + 0.5) * tr.w / 6;
          ctx.fillStyle = rgba("#285a3a", 0.55); ctx.beginPath(); ctx.ellipse(mx, gy - 2, tr.w / 12, 4, 0, 0, TAU); ctx.fill();
          ctx.strokeStyle = rgba(col, 0.5 + 0.3 * Math.sin(time * 2 + mi)); ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(mx - 3, gy - 3); ctx.lineTo(mx - 2, gy - 7 - (mi % 2) * 2); ctx.moveTo(mx + 2, gy - 3); ctx.lineTo(mx + 4, gy - 8); ctx.stroke();
          if (mi % 2 === 0) { ctx.fillStyle = rgba("#eaffb0", 0.65); ctx.beginPath(); ctx.arc(mx + 4, gy - 9, 1.5, 0, TAU); ctx.fill(); }
        }
        ctx.fillStyle = rgba(col, 0.08 + 0.04 * Math.sin(time * 3)); ctx.beginPath(); ctx.ellipse(cx, gy - 5, tr.w / 2, 9, 0, 0, TAU); ctx.fill();
      } else if (tr.type === "thorn") {
        ctx.strokeStyle = rgba("#2f5a1e", 0.85); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x0 + 2, gy - 2);
        for (var ti = 1; ti <= 8; ti++) ctx.lineTo(x0 + 2 + (tr.w - 4) * ti / 8, gy - 2 - (ti % 2 ? 6 : 1));
        ctx.stroke();
        for (var tj = 0; tj < 8; tj++) {
          var tx = x0 + 8 + tj * (tr.w - 16) / 7, th = 5 + (tj % 3) * 3;
          ctx.fillStyle = rgba("#b6ff7a", 0.65); ctx.beginPath(); ctx.moveTo(tx - 2, gy - 2); ctx.lineTo(tx, gy - 2 - th); ctx.lineTo(tx + 2, gy - 2); ctx.fill();
        }
      } else if (tr.type === "pollen") {
        ctx.fillStyle = rgba("#6a5420", 0.28); ctx.fillRect(x0, gy - 3, tr.w, 3);
        for (var pi = 0; pi < 10; pi++) {
          var px = x0 + (pi * 19 + time * (10 + pi % 3 * 4)) % Math.max(20, tr.w - 8), py = gy - 5 - mod(time * 16 + pi * 9, 26);
          ctx.fillStyle = rgba(col, 0.3 + 0.25 * Math.sin(time * 4 + pi)); ctx.beginPath(); ctx.arc(px, py, 1.5 + (pi % 2), 0, TAU); ctx.fill();
        }
        ctx.strokeStyle = rgba("#ffe8a0", 0.3); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, gy - 4, 12 + Math.sin(time * 2 + tr.phase) * 3, 0, Math.PI); ctx.stroke();
      } else if (tr.type === "gravity") {
        ctx.fillStyle = "rgba(24,18,48,.55)"; ctx.fillRect(x0, gy - 4, tr.w, 4);
        for (var gi3 = 0; gi3 < 4; gi3++) {
          ctx.strokeStyle = rgba(col, 0.28 + gi3 * 0.1); ctx.lineWidth = 1.3;
          ctx.beginPath(); ctx.ellipse(cx, gy - 4, tr.w * (0.14 + gi3 * 0.1), 4 + gi3 * 2, 0, 0, TAU); ctx.stroke();
        }
        for (var gj2 = 0; gj2 < 5; gj2++) {
          var gx = x0 + 12 + gj2 * (tr.w - 24) / 4, gy = 14 + mod(time * 40 + gj2 * 17, 70);
          ctx.strokeStyle = rgba("#d8ccff", 0.35); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx, gy + 10); ctx.lineTo(gx - 3, gy + 7); ctx.moveTo(gx, gy + 10); ctx.lineTo(gx + 3, gy + 7); ctx.stroke();
        }
      } else if (tr.type === "crystal") {
        for (var ci2 = 0; ci2 < 5; ci2++) {
          var cxx = x0 + 12 + ci2 * (tr.w - 24) / 4, hh2 = 10 + (ci2 % 2) * 6;
          ctx.fillStyle = rgba("#8fe6ff", 0.35); ctx.beginPath(); ctx.moveTo(cxx - 7, gy); ctx.lineTo(cxx, gy - hh2); ctx.lineTo(cxx + 7, gy); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = rgba("#e8ffff", 0.65); ctx.lineWidth = 1; ctx.stroke();
          ctx.fillStyle = rgba("#ffffff", 0.5); ctx.fillRect(cxx - 1, gy - hh2 + 3, 2, hh2 - 5);
        }
        ctx.fillStyle = rgba(col, 0.08 + 0.05 * Math.sin(time * 4)); ctx.beginPath(); ctx.ellipse(cx, gy - 3, tr.w / 2, 7, 0, 0, TAU); ctx.fill();
      } else if (tr.type === "rune") {
        ctx.save(); ctx.translate(cx, gy - 4); ctx.rotate(time * 0.5 + tr.phase);
        ctx.strokeStyle = rgba(col, 0.65); ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.ellipse(0, 0, Math.min(28, tr.w / 2 - 4), 8, 0, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, 0, Math.min(16, tr.w / 2 - 10), 4.5, 0, 0, TAU); ctx.stroke();
        for (var rn = 0; rn < 6; rn++) { var an = rn * TAU / 6; ctx.fillStyle = rgba("#ffe8ff", 0.55 + 0.3 * Math.sin(time * 3 + rn)); ctx.fillRect(Math.cos(an) * Math.min(22, tr.w / 2 - 6) - 1.5, Math.sin(an) * 6 - 1.5, 3, 3); }
        ctx.restore();
      }
      ctx.restore();
    });
  }

  /* 普通敌人：签名招起手/余招的地面符环与受击环，画在敌人本体图层之下 */
  function drawEnemyFx(e, time) {
    var cx = Math.round(e.x + e.w / 2), by = Math.round(e.y + e.h);
    var gy = e.fly ? by : groundOr(G.run.room, cx);
    var size = Math.max(e.w, e.h);
    ctx.save();
    if (e.sign) {
      var col = (ENEMY_SIGN[e.type] && ENEMY_SIGN[e.type].color) || e.accent || "#ffb454";
      var pul = 0.5 + 0.5 * Math.sin(time * 9 + (e.seed || 0));
      ctx.strokeStyle = rgba(col, 0.35 + 0.25 * pul); ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(cx, gy - 2, size * 0.72 + 2, 3 + size * 0.12, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = rgba(col, 0.2 + 0.15 * pul);
      ctx.beginPath(); ctx.ellipse(cx, gy - 2, size * 0.95 + 3, 4 + size * 0.15, 0, 0, TAU); ctx.stroke();
      if (e.sign.lk) {
        ctx.strokeStyle = rgba("#fff3d6", 0.45); ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.ellipse(cx, gy - 2, size * 0.55, 2.5 + size * 0.09, 0, 0, TAU); ctx.stroke();
      }
    }
    if (e.hitFlash > 0.02) {
      var hk = clamp(e.hitFlash / 0.14, 0, 1);
      ctx.strokeStyle = rgba("#fff3e0", 0.55 * hk); ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(cx, gy - 2, size * (0.8 + 0.35 * (1 - hk)), 3 + size * 0.12, 0, 0, TAU); ctx.stroke();
      for (var k = 0; k < 4; k++) {
        var a = k * TAU / 4 + time * 5 + (e.seed || 0);
        rect(cx + Math.cos(a) * size * (0.75 + 0.3 * (1 - hk)) - 1, by - e.h * 0.5 + Math.sin(a) * e.h * 0.5 - 1, 2.4, 2.4, rgba("#fff3e0", 0.7 * hk));
      }
    }
    ctx.restore();
  }
  function drawBossFx(e, time, cx, by, h, w, aura, rage, p3, a) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    var pulse = 0.5 + 0.5 * Math.sin(time * 3.4 + (e.seed || 0));
    var k = a ? clamp(a.t / 0.9, 0, 1) : 0;
    ctx.strokeStyle = rgba(aura, 0.28 + 0.16 * pulse); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(cx, by - 2, w * (1.05 + 0.1 * k), 10 + 3 * k, 0, 0, TAU); ctx.stroke();
    for (var i = 0; i < 10; i++) {
      var ang = i * TAU / 10 + time * (0.6 + (rage ? 0.5 : 0));
      ctx.strokeStyle = rgba(aura, 0.22 + 0.18 * pulse); ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(ang) * w * 1.02, by - 2 + Math.sin(ang) * 9); ctx.lineTo(cx + Math.cos(ang) * w * 1.22, by - 2 + Math.sin(ang) * 13); ctx.stroke();
    }
    var n = 4 + e.phase + (p3 ? 2 : 0);
    for (var j = 0; j < n; j++) {
      var oa = time * (1.1 + (rage ? 0.5 : 0)) + j * TAU / n;
      drawStar4(cx + Math.cos(oa) * w * (1.12 + 0.05 * Math.sin(oa * 3)), by - h * 0.52 + Math.sin(oa) * (h * 0.52 + 8), 2.4 + (j % 2) * 1.1, rgba(aura, 0.5 + 0.3 * pulse), 0.9);
    }
    if (a) {
      if (a.t < 0.9) {
        var wk = clamp(a.t / 0.9, 0, 1);
        ctx.strokeStyle = rgba(aura, 0.25 + 0.4 * wk); ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.ellipse(cx, by - 2, w * (0.9 + 0.55 * wk), 8 + 5 * wk, 0, 0, TAU); ctx.stroke();
      } else if (a.t < 1.35) {
        var ak = 1 - (a.t - 0.9) / 0.45;
        ctx.strokeStyle = rgba("#fff3d6", 0.35 * ak); ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(cx, by - 2, w * (1.35 + 0.4 * (1 - ak)), 14 + 5 * (1 - ak), 0, 0, TAU); ctx.stroke();
      }
    }
    if (e.hitFlash > 0.02) {
      var hk = clamp(e.hitFlash / 0.14, 0, 1);
      ctx.strokeStyle = rgba("#fff6e0", 0.6 * hk); ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.ellipse(cx, by - h * 0.5, w * (1.25 - 0.25 * hk) + 10, h * (0.62 - 0.12 * hk), 0, 0, TAU); ctx.stroke();
      for (var s = 0; s < 6; s++) {
        var sa = s * TAU / 6 + (e.seed || 0) + time * 4;
        var sr = w * (1.15 + 0.35 * (1 - hk));
        drawStar4(cx + Math.cos(sa) * sr, by - h * 0.5 + Math.sin(sa) * h * 0.55, 2.6 * hk + 1, rgba("#fff3d6", 0.7 * hk), 0.9);
      }
    }
    ctx.restore();
  }
  function drawEnemy(e, time) {
    if (e.dead) {
      var dt = clamp((e.deadT || 0) / 0.34, 0, 1);
      if (dt >= 1) return;
      var dcx = Math.round(e.x + e.w / 2);
      var dcy = Math.round(e.y + e.h * 0.48);
      var dcol = e.type === "boss" ? "#c18cff" : (e.accent || "#ffb07a");
      ctx.save();
      ctx.globalAlpha = Math.pow(1 - dt, 1.35);
      ctx.globalCompositeOperation = "lighter";
      glow(dcx, dcy, e.w * 0.9 + dt * e.w, dcol, 0.18 * (1 - dt));
      drawStar4(dcx, dcy, Math.max(e.w, e.h) * (0.4 + dt * 0.55), rgba("#ffffff", 0.75 * (1 - dt)), 1);
      drawStar4(dcx, dcy, Math.max(e.w, e.h) * (0.65 + dt * 0.8), rgba(dcol, 0.6 * (1 - dt)), 1);
      for (var ds = 0; ds < 9; ds++) {
        var da = unit(ds, 301 + (e.seed || 0)) * TAU;
        var dv = (10 + unit(ds, 302) * 20) * dt;
        var dx = dcx + Math.cos(da) * e.w * 0.35 + Math.cos(da) * dv;
        var dy = dcy + Math.sin(da) * e.h * 0.28 - dt * (12 + unit(ds, 303) * 16) + dv * 0.25;
        var dsz = 2.6 - dt * 1.8;
        rect(dx - dsz / 2, dy - dsz / 2, dsz, dsz, rgba(ds % 3 ? dcol : "#ffffff", 0.9 * (1 - dt)));
      }
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = rgba(dcol, 0.55 * (1 - dt));
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(dcx, Math.min(GY - 1, e.y + e.h), e.w * (0.6 + dt * 0.9), 3 + dt * 4, 0, 0, TAU);
      ctx.stroke();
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
    if (e.type !== "bat" && e.type !== "wisp" && !e.fly) {
      var shy = groundOr(G.run.room, cx) - 1;
      shadowAt(cx, shy, e.type === "boss" ? e.w * 0.62 : e.w * 0.5, e.type === "boss" ? 0.42 : 0.32);
    }
    if (e.elite) {
      ctx.strokeStyle = rgba("#ff6aa8", 0.42 + 0.15 * Math.sin(time * 5));
      ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(e.x) - 2.5, Math.round(e.y) - 2.5, e.w + 5, e.h + 5);
    }
    if (e.type !== "boss") drawEnemyFx(e, time);
    if (e.type === "boss") drawBoss(e, time, bio);
    else if (drawEnemySpr(e, time)) { /* 图集精灵已绘制 */ }
    else if (!enemySprSet(e)) {
      // 只有完全没有图集配置的实体才走旧的程序化绘制；有图集的敌人只画自己的帧
      // （房间/对战第一次显示前由 roomSpriteSets + waitSpriteSets 保证图集已就绪）
      if (e.shape) drawMorphEnemyHero(e, time);
      else if (e.type === "husk") drawHusk(e, time);
      else if (e.type === "guard") drawGuard(e, time);
      else if (e.type === "spitter") drawSpitter(e, time);
      else if (e.type === "bat") drawBat(e, time);
      else if (e.type === "hound") drawHound(e, time);
      else if (e.type === "totem") drawTotem(e, time);
      else if (e.type === "wisp") drawWisp(e, time);
      else if (e.type === "brute") drawBrute(e, time);
      else if (e.morph) drawMorphEnemyHero(e, time);
    }
    if (e.type !== "boss" && e.sign) drawEnemySign(e, time);
    if (e.hitFlash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      var hf = Math.min(1, e.hitFlash * 9);
      glow(cx, by - e.h * 0.5, Math.max(e.w, e.h) * 0.85, "#fff3e0", 0.28 * hf);
      drawStar4(cx, by - e.h * 0.52, Math.max(4, e.w * 0.38), rgba("#ffffff", 0.62 * hf), 1);
      ctx.restore();
    }
    ctx.restore();
    drawEnemyUi(e, time);
  }

  function drawMorphEnemy(e, time) {
    var cx = Math.round(e.x + e.w / 2);
    var by = Math.round(e.y + e.h);
    var shape = e.shape || "bug";
    var col = e.color || "#8fa8b8";
    var accent = e.accent || "#fff2c4";
    var dark = rgba("#07120f", 0.5);
    var bob = e.fly ? Math.sin(time * 5 + e.seed * 9) * 2 : (e.actionKind && e.actionT < 0.25 ? -1 : 0);
    ctx.save();
    ctx.translate(cx, by + bob);
    if (e.facing < 0) ctx.scale(-1, 1);
    // 受击/预警光效
    var warning = !!e.actionKind && e.actionT < 0.34;
    if (warning) glow(0, -e.h * 0.5, e.w * 0.8, accent, 0.22 + 0.1 * Math.sin(time * 24));
    if (e.slowT > 0) glow(0, -e.h * 0.5, e.w * 0.8, "#8fd7ff", 0.16);
    if (e.burnT > 0) glow(0, -e.h * 0.4, e.w * 0.65, "#ff8a4d", 0.18 + 0.08 * Math.sin(time * 17));
    // 按形态分类绘制
    if (shape === "hawk" || shape === "wasp" || shape === "flea" || shape === "wraith" || shape === "shade" || shape === "whale" || shape === "orb" || shape === "eye") {
      if (shape === "whale") {
        rect(-e.w * 0.5, -e.h * 0.75, e.w, e.h * 0.55, col);
        rect(e.w * 0.45, -e.h * 0.55, e.w * 0.28, 4, accent);
        rect(-e.w * 0.22, -e.h * 0.82, e.w * 0.36, 4, rgba(accent, 0.5));
        rect(-e.w * 0.15, -e.h * 0.54, 3, 3, "#07120f");
      } else if (shape === "eye") {
        for (var oe = 0; oe < 2; oe++) {
          ctx.fillStyle = oe ? rgba(col, 0.75) : rgba(accent, 0.55);
          ctx.beginPath(); ctx.arc(0, -e.h * 0.55, e.w * (oe ? 0.5 : 0.35), 0, TAU); ctx.fill();
        }
        rect(-1, -e.h * 0.58, 2, e.h * 0.22, "#07120f");
      } else if (shape === "orb") {
        glow(0, -e.h * 0.55, e.w, col, 0.2);
        ctx.fillStyle = col; ctx.beginPath(); ctx.arc(0, -e.h * 0.55, e.w * 0.45, 0, TAU); ctx.fill();
        rect(-e.w * 0.18, -e.h * 0.62, e.w * 0.12, 3, "#07120f");
        rect(e.w * 0.08, -e.h * 0.62, e.w * 0.12, 3, "#07120f");
      } else {
        var flap = Math.sin(time * 14 + e.seed * 8) * 3;
        ctx.fillStyle = rgba(col, 0.82);
        ctx.beginPath(); ctx.moveTo(-3, -e.h * 0.55); ctx.lineTo(-e.w * 0.8, -e.h * 0.8 - flap); ctx.lineTo(-e.w * 0.2, -e.h * 0.35); ctx.fill();
        ctx.beginPath(); ctx.moveTo(3, -e.h * 0.55); ctx.lineTo(e.w * 0.8, -e.h * 0.8 - flap); ctx.lineTo(e.w * 0.2, -e.h * 0.35); ctx.fill();
        rect(-e.w * 0.25, -e.h * 0.65, e.w * 0.5, e.h * 0.45, col);
        rect(e.w * 0.12, -e.h * 0.56, 2, 2, accent);
        if (shape === "wasp") rect(-e.w * 0.12, -e.h * 0.15, 2, 5, "#ffe46b");
        if (shape === "shade" || shape === "wraith") {
          ctx.fillStyle = rgba(col, 0.35);
          ctx.beginPath(); ctx.moveTo(-e.w * 0.35, -e.h * 0.2); ctx.lineTo(-e.w * 0.45, 2); ctx.lineTo(0, -e.h * 0.1); ctx.lineTo(e.w * 0.4, 2); ctx.fill();
        }
      }
    } else if (shape === "blob" || shape === "mushroom" || shape === "sprout" || shape === "petal" || shape === "hive" || shape === "furnace" || shape === "cannon") {
      if (shape === "mushroom" || shape === "sprout") {
        rect(-e.w * 0.14, -e.h * 0.45, e.w * 0.28, e.h * 0.45, "#d7c8ad");
        rect(-e.w * 0.5, -e.h * 0.76, e.w, e.h * 0.35, col);
        rect(-e.w * 0.3, -e.h * 0.82, e.w * 0.6, e.h * 0.15, accent);
        rect(e.w * 0.15, -e.h * 0.56, 2, 2, "#07120f");
      } else if (shape === "furnace" || shape === "cannon") {
        rect(-e.w * 0.45, -e.h * 0.8, e.w * 0.9, e.h * 0.8, col);
        rect(e.w * 0.25, -e.h * 0.62, e.w * 0.35, 4, "#3b2d33");
        glow(5, -e.h * 0.42, e.w * 0.55, accent, 0.2 + 0.08 * Math.sin(time * 12));
        rect(-e.w * 0.15, -e.h * 0.52, e.w * 0.4, e.h * 0.26, rgba(accent, 0.72));
        rect(-e.w * 0.4, -e.h * 0.18, e.w * 0.8, e.h * 0.18, dark);
      } else {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.ellipse(0, -e.h * 0.45, e.w * 0.5, e.h * 0.45, 0, 0, TAU);
        ctx.fill();
        rect(-e.w * 0.25, -e.h * 0.68, e.w * 0.18, 3, accent);
        rect(e.w * 0.08, -e.h * 0.52, 3, 3, "#07120f");
        if (shape === "hive") { rect(-e.w * 0.42, -e.h * 0.9, e.w * 0.84, e.h * 0.28, rgba(col, 0.7)); }
        if (shape === "petal") { rect(-e.w * 0.55, -e.h * 0.55, e.w * 0.25, e.h * 0.2, accent); rect(e.w * 0.3, -e.h * 0.55, e.w * 0.25, e.h * 0.2, accent); }
      }
    } else if (shape === "tentacle" || shape === "eel" || shape === "spider" || shape === "stalker" || shape === "bug" || shape === "leaper" || shape === "frog" || shape === "toad" || shape === "turtle" || shape === "shell") {
      if (shape === "spider" || shape === "bug") {
        for (var li = 0; li < 4; li++) {
          rect(-e.w * 0.42, -e.h * 0.55 + li * 3, e.w * 0.3, 1, col);
          rect(4, -e.h * 0.55 + li * 3, e.w * 0.38, 1, col);
        }
        ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, -e.h * 0.48, e.w * 0.34, e.h * 0.36, 0, 0, TAU); ctx.fill();
        rect(1, -e.h * 0.56, 3, 3, accent);
      } else if (shape === "tentacle" || shape === "eel") {
        var wig = Math.sin(time * 5 + e.seed * 7) * 3;
        for (var ti2 = 0; ti2 < 4; ti2++) {
          rect(-e.w * 0.35 + ti2 * (e.w * 0.2), -e.h * 0.85 + wig * (ti2 % 2 ? 1 : -1), 4, e.h * 0.8, rgba(col, 0.82 - ti2 * 0.1));
        }
        rect(-e.w * 0.3, -e.h * 0.95, e.w * 0.6, e.h * 0.25, col);
        rect(e.w * 0.12, -e.h * 0.88, 2, 2, accent);
      } else {
        var crouch = shape === "turtle" || shape === "shell" ? 0.55 : 1;
        ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, -e.h * 0.42 * crouch, e.w * 0.5, e.h * 0.42 * crouch, 0, 0, TAU); ctx.fill();
        if (shape === "turtle" || shape === "shell") { rect(-e.w * 0.42, -e.h * 0.62, e.w * 0.84, 4, accent); rect(e.w * 0.28, -e.h * 0.45, e.w * 0.26, e.h * 0.22, col); }
        else { rect(e.w * 0.18, -e.h * 0.62 * crouch, 4, 4, accent); rect(e.w * 0.34, -e.h * 0.35, 3, 3, rgba("#07120f", 0.7)); }
        if (shape === "leaper" || shape === "frog" || shape === "toad") { rect(-e.w * 0.2, -2, e.w * 0.3, 3, rgba("#07120f", 0.55)); }
      }
    } else {
      // 人形/骑士/法师/首领侍从
      var lean = e.actionKind === "shieldBash" || e.actionKind === "spin" ? -2 : 0;
      rect(-e.w * 0.28, -e.h * 0.48, e.w * 0.22, e.h * 0.48, dark);
      rect(e.w * 0.08, -e.h * 0.45, e.w * 0.22, e.h * 0.45, dark);
      rect(-e.w * 0.38, -e.h * 0.88 + lean, e.w * 0.72, e.h * 0.42, col);
      rect(-e.w * 0.24, -e.h * 0.98 + lean, e.w * 0.46, e.h * 0.2, rgba(col, 0.8));
      rect(e.w * 0.08, -e.h * 0.8 + lean, 3, 3, accent);
      if (shape === "knight" || shape === "warden" || shape === "titan" || shape === "bearer") {
        rect(-e.w * 0.52, -e.h * 0.72 + lean, e.w * 0.2, e.h * 0.42, rgba(col, 0.7));
        rect(-e.w * 0.54, -e.h * 0.8 + lean, e.w * 0.25, 3, accent);
      } else if (shape === "archer" || shape === "mancer" || shape === "priest" || shape === "herald" || shape === "dancer" || shape === "monk" || shape === "matron") {
        ctx.strokeStyle = rgba(accent, 0.7);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(e.w * 0.55, -e.h * 0.55 + lean, 7, -1.2, 1.2); ctx.stroke();
        rect(e.w * 0.34, -e.h * 0.98 + lean, e.w * 0.22, e.h * 0.22, rgba(accent, 0.5));
        if (shape === "matron" || shape === "priest" || shape === "herald") rect(-e.w * 0.62, -e.h * 0.9, e.w * 0.25, e.h * 0.64, rgba(accent, 0.28));
      } else if (shape === "crystal") {
        ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, -e.h); ctx.lineTo(e.w * 0.5, -e.h * 0.45); ctx.lineTo(0, -2); ctx.lineTo(-e.w * 0.5, -e.h * 0.45); ctx.closePath(); ctx.fill();
        rect(-1, -e.h * 0.7, 2, e.h * 0.4, accent);
      } else if (shape === "imp" || shape === "shade" || shape === "wraith") {
        rect(-e.w * 0.42, -e.h, 4, 8, col); rect(e.w * 0.28, -e.h, 4, 8, col);
        rect(-e.w * 0.2, -e.h * 0.84, 3, 2, accent); rect(e.w * 0.14, -e.h * 0.84, 3, 2, accent);
      }
    }
    // 盾牌与动作提示
    if (e.block && e.shieldUp) {
      rect(e.facing >= 0 ? e.w * 0.12 : -e.w * 0.26, -e.h * 0.78, e.w * 0.14, e.h * 0.66, e.shieldColor || col);
      rect(e.facing >= 0 ? e.w * 0.14 : -e.w * 0.24, -e.h * 0.7, e.w * 0.1, e.h * 0.4, rgba("#ffffff", 0.25));
    }
    if (e.stunT > 0) {
      drawLabel("!", 0, -e.h - 8, "#ffd166", 9);
    }
    ctx.restore();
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

  /* 五位 Boss 各自独立的绘制函数：旧美术包图集为主，叠加代码化特征、专属起手式预警与姿态；不输出招式名 */
  var BOSS_NEW_ANIM = {
    warden: { bombflurry: ["volley", 0.5, 1.3], spearjab: ["melee", 0.35, 0.66], bannerblast: ["ring", 0.6, 1.1], royalsummon: ["ring", 0.6, 0.5], spearrain: ["volley", 0.5, 1.05], royalslam: ["slam", 0.5, 0.9] },
    oracle: { hookslash: ["cast", 0.5, 1.15], shurikenfan: ["star", 0.45, 1.2], shurikenshield: ["cast", 0.55, 1.55], swordrain: ["star", 0.55, 1.5], multislash: ["rush", 0.4, 0.76], mirrorlance: ["cage", 0.55, 0.45] },
    mother: { firewave: ["wave", 0.65, 1.5], fireaura: ["spin", 0.55, 1.3], grabthrow: ["lunge", 0.55, 0.55], realityslash: ["throw", 0.55, 1.0], acidspray: ["poison", 0.5, 0.45], gluepuddle: ["throw", 0.55, 0.85] },
    artificer: { punchline: ["sweep", 0.7, 0.5], energysalvo: ["fire", 0.65, 1.1], slamfist: ["jump", 0.75, 0.7], crystalrain: ["pillars", 0.6, 1.5], multislam: ["pillars", 0.55, 1.0], roar: ["overload", 0.6, 0.5] },
    origin: { syringelunge: ["charge", 0.5, 0.72], syringespin: ["ring", 0.6, 1.6], groundsmash: ["slam", 0.6, 1.2], orbshot: ["volley", 0.5, 1.0], doubleray: ["volley", 0.6, 1.3], starfield: ["ring", 0.65, 0.8] }
  };
  function drawBossNewWarden(e, time, cx, by, h, w, gy, a) {
    if (!a) return;
    var t = a.t, aura = e.phase >= 3 ? "#ff8a5c" : e.phase >= 2 ? "#ff5d8a" : "#ffd166";
    var room = G.run && G.run.room, ww = room ? room.worldW : 760;
    ctx.save();
    if (a.id === "bombflurry") {
      if (a.pcx != null) for (var i = 0; i < 6; i++) {
        var sx = clamp(a.pcx + (i % 2 ? 34 : -34), 24, ww - 24), sy = groundOr(room, sx), k = clamp(t / 0.5, 0, 1);
        ctx.strokeStyle = rgba(aura, 0.35 + 0.3 * k); ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.ellipse(sx, sy - 3, 22, 6, 0, 0, TAU); ctx.stroke();
        ctx.fillStyle = rgba(aura, 0.08 + 0.1 * k); ctx.fill();
      }
    } else if (a.id === "spearjab") {
      if (a.pcx != null && !a.hit2) { var sy2 = groundOr(room, a.pcx); ctx.strokeStyle = rgba(aura, 0.55); ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(a.pcx, sy2 - 3, 46, 11, 0, 0, TAU); ctx.stroke(); }
      if (t < 0.35) { var kk = clamp(t / 0.35, 0, 1); ctx.fillStyle = rgba(aura, 0.12 + 0.1 * kk); ctx.fillRect(e.facing > 0 ? cx : cx - 120, gy - 34, 120, 26); ctx.strokeStyle = rgba(aura, 0.6 + 0.25 * kk); ctx.lineWidth = 2; ctx.strokeRect(e.facing > 0 ? cx : cx - 120, gy - 34, 120, 26); }
    } else if (a.id === "bannerblast") {
      if (t < 0.6 && a.pcx != null) { var kb = clamp(t / 0.6, 0, 1); for (var j = 0; j < 3; j++) { var bx0 = clamp(a.pcx + (j - 1) * 74, 26, ww - 26); ctx.strokeStyle = rgba(aura, 0.3 + 0.25 * kb); ctx.lineWidth = 1.8; ctx.beginPath(); ctx.ellipse(bx0, groundOr(room, bx0) - 3, 42, 10, 0, 0, TAU); ctx.stroke(); } }
      if (a.bs) for (var m = 0; m < a.bs.length; m++) { var bn = a.bs[m]; if (bn.done) continue; var pb = clamp(1 - bn.t / 0.78, 0, 1); ctx.strokeStyle = rgba("#ffd166", 0.4 + 0.4 * pb); ctx.lineWidth = 2.4; ctx.beginPath(); ctx.ellipse(bn.x, bn.y - 3, 42 * pb + 6, 11 * pb + 2, 0, 0, TAU); ctx.stroke(); rect(bn.x - 2, bn.y - 34, 4, 34, "#c9a25a"); }
    } else if (a.id === "royalsummon") {
      if (t < 0.6) { var ks = clamp(t / 0.6, 0, 1); for (var q = 0; q < 2; q++) { var rx = q ? e.x + e.w + 46 : e.x - 46; ctx.strokeStyle = rgba(aura, 0.4 + 0.3 * ks); ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(rx + 8, gy - 3, 22 + ks * 6, 6 + ks, 0, 0, TAU); ctx.stroke(); } }
    } else if (a.id === "spearrain") {
      if (a.sxs) for (var r = 0; r < a.sxs.length; r++) {
        var x = a.sxs[r], sg = groundOr(room, x), hit = a.shit && a.shit[r], pr = clamp((t - r * 0.13) / 0.3, 0, 1);
        ctx.strokeStyle = rgba(hit ? "#fff3d0" : aura, 0.35 + 0.3 * pr); ctx.lineWidth = hit ? 2.6 : 1.6;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, sg); ctx.stroke();
        if (hit) { ctx.fillStyle = rgba(aura, 0.14); ctx.fillRect(x - 9, sg - e.h * 1.35, 18, e.h * 1.35); }
        ctx.beginPath(); ctx.ellipse(x, sg - 3, 13, 4, 0, 0, TAU); ctx.stroke();
      }
    } else if (a.id === "royalslam") {
      if (a.tx != null) {
        var lx = a.tx + e.w / 2, lg = groundOr(room, lx), kq = clamp(t / 0.5, 0, 1);
        if (t < 0.88) { ctx.strokeStyle = rgba(aura, 0.6 + 0.3 * kq); ctx.lineWidth = 2.4; ctx.beginPath(); ctx.ellipse(lx, lg - 3, 46, 12, 0, 0, TAU); ctx.stroke(); ctx.strokeStyle = rgba("#fff3d0", 0.45); ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.moveTo(lx, by - 100); ctx.lineTo(lx, lg - 12); ctx.stroke(); ctx.setLineDash([]); }
        if (a.hit3) for (var rr = 1; rr <= (a.n || 0); rr++) { ctx.strokeStyle = rgba(aura, 0.5); ctx.lineWidth = 2.4; ctx.beginPath(); ctx.ellipse(lx, lg - 3, 68 + rr * 26, 14 + rr * 4, 0, 0, TAU); ctx.stroke(); }
      }
    }
    ctx.restore();
  }
  function drawBossNewOracle(e, time, cx, by, h, w, gy, a) {
    if (!a) return;
    var t = a.t, aura = e.phase >= 3 ? "#ff6ad5" : e.phase >= 2 ? "#ff8ad8" : "#9ce8ff";
    var room = G.run && G.run.room, ww = room ? room.worldW : 760;
    ctx.save();
    if (a.id === "hookslash") {
      if (a.pcx != null && t < 0.5) {
        var k = clamp(t / 0.55, 0, 1), ex = e.x + e.w / 2, ey = e.y + e.h * 0.42, ty = groundOr(room, a.pcx) - 18;
        ctx.strokeStyle = rgba(aura, 0.45 + 0.35 * k); ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
        ctx.beginPath(); ctx.moveTo(ex, ey); ctx.lineTo(a.pcx, ty); ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = rgba("#ffe8ff", 0.7); ctx.lineWidth = 2.2; ctx.beginPath(); ctx.arc(a.pcx, ty, 10 + 4 * k, 0, TAU); ctx.stroke();
      }
    } else if (a.id === "shurikenfan") {
      if (t < 0.45) { var kf = clamp(t / 0.45, 0, 1); ctx.strokeStyle = rgba(aura, 0.4 + 0.3 * kf); ctx.lineWidth = 2; for (var i = 0; i < 5; i++) { var an = -0.7 + i * 0.35; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * 22, by - h * 0.55 + Math.sin(an) * 12); ctx.lineTo(cx + Math.cos(an) * (36 + kf * 14), by - h * 0.55 + Math.sin(an) * (18 + kf * 8)); ctx.stroke(); } }
    } else if (a.id === "shurikenshield") {
      if (t >= 0.55 && !a.rel) { for (var j = 0; j < 6; j++) { var an2 = (a.ang || 0) + j * TAU / 6; var ox = cx + Math.cos(an2) * 46, oy = by - h * 0.5 + Math.sin(an2) * 32; ctx.strokeStyle = rgba("#ffe8ff", 0.75); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(ox, oy, 7, 0, TAU); ctx.stroke(); } ctx.strokeStyle = rgba(aura, 0.35); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(cx, by - h * 0.5, 46, 32, 0, 0, TAU); ctx.stroke(); }
      else if (t < 0.55) { var ks2 = clamp(t / 0.55, 0, 1); ctx.strokeStyle = rgba(aura, 0.35 + 0.3 * ks2); ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(cx, by - h * 0.5, 40, 28, 0, 0, TAU); ctx.stroke(); }
    } else if (a.id === "swordrain") {
      if (a.sw) for (var r = 0; r < a.sw.length; r++) {
        var x = a.sw[r], gy2 = groundOr(room, x), hit = a.sd && a.sd[r];
        ctx.strokeStyle = rgba(hit ? "#ffffff" : aura, hit ? 0.7 : (0.3 + 0.25 * clamp(t / 0.55, 0, 1))); ctx.lineWidth = hit ? 1.6 : 1.4;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, gy2 - 8); ctx.stroke();
        if (!hit) { ctx.beginPath(); ctx.ellipse(x, gy2 - 3, 26, 7, 0, 0, TAU); ctx.stroke(); }
      }
    } else if (a.id === "multislash") {
      var dir = e.facing;
      ctx.fillStyle = rgba(aura, 0.1); ctx.fillRect(dir > 0 ? cx : cx - 64, gy - h * 0.66, 64, h * 0.66);
      ctx.strokeStyle = rgba("#ffe8ff", 0.6); ctx.lineWidth = 2; ctx.strokeRect(dir > 0 ? cx : cx - 64, gy - h * 0.66, 64, h * 0.66);
    } else if (a.id === "mirrorlance") {
      var ly = gy - h * 0.52;
      if (t < 0.55) { var kl = clamp(t / 0.55, 0, 1); ctx.strokeStyle = rgba(aura, 0.35 + 0.35 * kl); ctx.lineWidth = 2; ctx.setLineDash([9, 6]); ctx.beginPath(); ctx.moveTo(e.facing > 0 ? cx : cx - 300, ly); ctx.lineTo(e.facing > 0 ? cx + 300 : cx, ly); ctx.stroke(); ctx.setLineDash([]); }
      else { var kb = clamp(1 - (t - 0.55) / 0.3, 0, 1); ctx.globalCompositeOperation = "lighter"; ctx.fillStyle = rgba("#ffe8ff", 0.45 * kb); ctx.fillRect(e.facing > 0 ? cx : cx - 300, ly - 8, 300, 16); ctx.fillStyle = rgba("#ffffff", 0.7 * kb); ctx.fillRect(e.facing > 0 ? cx : cx - 300, ly - 2, 300, 4); ctx.globalCompositeOperation = "source-over"; }
    }
    ctx.restore();
  }
  function drawBossNewMother(e, time, cx, by, h, w, gy, a) {
    if (!a) return;
    var t = a.t, aura = e.phase >= 3 ? "#ff5d8a" : e.phase >= 2 ? "#ff7bb0" : "#c18cff";
    var room = G.run && G.run.room, ww = room ? room.worldW : 760;
    ctx.save();
    if (a.id === "firewave") {
      if (t < 0.65) { var k = clamp(t / 0.65, 0, 1); ctx.fillStyle = rgba("#ff9c4a", 0.08 + 0.1 * k); ctx.fillRect(e.facing > 0 ? cx : 0, gy - 30, e.facing > 0 ? ww - cx : cx, 30); ctx.strokeStyle = rgba("#ffb35a", 0.6 + 0.3 * k); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(e.facing > 0 ? cx : 0, gy - 30); ctx.lineTo(e.facing > 0 ? ww : cx, gy - 30); ctx.stroke(); }
      if (a.wx != null) { var wy = groundOr(room, a.wx); ctx.fillStyle = rgba("#ff9c4a", 0.35); ctx.beginPath(); ctx.moveTo(a.wx - 24, wy); ctx.quadraticCurveTo(a.wx, wy - 46, a.wx + 24, wy); ctx.closePath(); ctx.fill(); ctx.strokeStyle = rgba("#ffd166", 0.9); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(a.wx, wy - 2, 22, Math.PI, TAU); ctx.stroke(); }
    } else if (a.id === "fireaura") {
      if (t < 0.55) { var ka = clamp(t / 0.55, 0, 1); ctx.strokeStyle = rgba("#ff9c4a", 0.4 + 0.35 * ka); ctx.lineWidth = 2.6; ctx.beginPath(); ctx.ellipse(cx, gy - 6, 82 * (0.4 + 0.6 * ka), 22 * (0.4 + 0.6 * ka), 0, 0, TAU); ctx.stroke(); }
      else { var kb2 = clamp(1 - (t - 0.55) / 1.3, 0, 1); ctx.strokeStyle = rgba("#ffb35a", 0.6 * kb2); ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(cx, gy - 4, 70, 18, 0, 0, TAU); ctx.stroke(); ctx.fillStyle = rgba("#ff9c4a", 0.08 * kb2); ctx.fill(); }
    } else if (a.id === "grabthrow") {
      if (t < 0.55) { var kg = clamp(t / 0.55, 0, 1); var gx0 = e.facing > 0 ? cx + w * 0.3 : cx - w * 0.3 - 104; ctx.strokeStyle = rgba(aura, 0.5 + 0.3 * kg); ctx.lineWidth = 2.4; ctx.strokeRect(gx0, gy - h * 0.7, 104, h * 0.7); for (var i = 0; i < 3; i++) { var ax = gx0 + (e.facing > 0 ? 20 + i * 28 : 84 - i * 28); ctx.beginPath(); ctx.arc(ax, gy - h * 0.35, 9 + kg * 4, 0, TAU); ctx.stroke(); } }
    } else if (a.id === "realityslash") {
      for (var s = 0; s < 3; s++) {
        var st = 0.55 + s * 0.26, topY = (s === 1 ? gy - 66 : gy - 30), on = a.sl && a.sl[s];
        if (t < st) { var kk = clamp(t / st, 0, 1); ctx.fillStyle = rgba(aura, 0.06 + 0.1 * kk); ctx.fillRect(0, topY, ww, 26); ctx.strokeStyle = rgba("#fff0f6", 0.4 + 0.3 * kk); ctx.lineWidth = 2; ctx.strokeRect(0, topY, ww, 26); }
        else if (t < st + 0.16) { var bk = 1 - (t - st) / 0.16; ctx.fillStyle = rgba("#fff0f6", 0.3 * bk); ctx.fillRect(0, topY, ww, 26); }
      }
    } else if (a.id === "acidspray") {
      if (t < 0.5) { var kp = clamp(t / 0.5, 0, 1); for (var q = 0; q < 5; q++) { var an = -0.62 + q * 0.16; ctx.strokeStyle = rgba("#b6ff7a", 0.4 + 0.25 * kp); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx + e.facing * 12, by - h * 0.65); ctx.lineTo(cx + (e.facing * (40 + kp * 22) + e.facing * 12) * Math.cos(an), by - h * 0.65 + Math.sin(an) * (30 + kp * 18)); ctx.stroke(); } }
    } else if (a.id === "gluepuddle") {
      if (a.pcx != null) for (var r = 0; r < 3; r++) {
        var px = clamp(a.pcx + (r - 1) * 62, 26, ww - 26), pg = groundOr(room, px);
        var kq = a.ps ? clamp(1 - a.ps[r].t / 0.55, 0, 1) : clamp(t / 0.55, 0, 1);
        ctx.strokeStyle = rgba("#b6ff7a", 0.45 + 0.35 * kq); ctx.lineWidth = 2.2; ctx.beginPath(); ctx.ellipse(px, pg - 3, 30, 8, 0, 0, TAU); ctx.stroke(); ctx.fillStyle = rgba("#b6ff7a", 0.06 + 0.08 * kq); ctx.fill();
      }
    }
    ctx.restore();
  }
  function drawBossNewArtificer(e, time, cx, by, h, w, gy, a) {
    if (!a) return;
    var t = a.t, aura = e.phase >= 3 ? "#ff5d3a" : e.phase >= 2 ? "#ff8a3a" : "#ffc05a";
    var room = G.run && G.run.room, ww = room ? room.worldW : 760;
    ctx.save();
    if (a.id === "punchline") {
      if (t < 0.7) { var k = clamp(t / 0.7, 0, 1); var x0 = e.facing > 0 ? cx : cx - 300; ctx.fillStyle = rgba(aura, 0.1 + 0.12 * k); ctx.fillRect(x0, gy - h * 0.62 - 22, 300, 44); ctx.strokeStyle = rgba(aura, 0.6 + 0.3 * k); ctx.lineWidth = 2.6; ctx.strokeRect(x0, gy - h * 0.62 - 22, 300, 44); }
      else if (t < 0.95) { var kb = clamp(1 - (t - 0.7) / 0.25, 0, 1); var xb = e.facing > 0 ? cx : cx - 300; ctx.fillStyle = rgba("#fff0c0", 0.25 * kb); ctx.fillRect(xb, gy - h * 0.62 - 22, 300, 44); }
    } else if (a.id === "energysalvo") {
      if (t < 0.65) { var ke = clamp(t / 0.65, 0, 1); ctx.strokeStyle = rgba(aura, 0.4 + 0.3 * ke); ctx.lineWidth = 2; for (var i = 0; i < 8; i++) { var an = i * TAU / 8; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * 22, by - h * 0.55 + Math.sin(an) * 12); ctx.lineTo(cx + Math.cos(an) * (34 + ke * 12), by - h * 0.55 + Math.sin(an) * (18 + ke * 7)); ctx.stroke(); } }
    } else if (a.id === "slamfist") {
      if (a.tx != null) { var ty = groundOr(room, a.tx); if (t < 0.75) { var kf = clamp(t / 0.75, 0, 1); ctx.strokeStyle = rgba(aura, 0.5 + 0.3 * kf); ctx.lineWidth = 2.4; ctx.beginPath(); ctx.ellipse(a.tx, ty - 3, 44, 11, 0, 0, TAU); ctx.stroke(); ctx.strokeStyle = rgba("#fff0c0", 0.4); ctx.setLineDash([5, 5]); ctx.beginPath(); ctx.moveTo(a.tx, 0); ctx.lineTo(a.tx, ty - 14); ctx.stroke(); ctx.setLineDash([]); } else if (t < 1.0) { ctx.strokeStyle = rgba("#fff0c0", 0.65); ctx.lineWidth = 3.5; ctx.beginPath(); ctx.ellipse(a.tx, ty - 3, 50 + (t - 0.75) * 60, 13, 0, 0, TAU); ctx.stroke(); } }
    } else if (a.id === "crystalrain") {
      if (a.cxs) for (var r = 0; r < a.cxs.length; r++) {
        var x = a.cxs[r], cg = groundOr(room, x), hit = a.cfd && a.cfd[r], kc = clamp(t / 0.6, 0, 1);
        ctx.fillStyle = rgba(hit ? "#fff0c0" : aura, hit ? 0.3 : 0.16 + 0.1 * kc);
        ctx.beginPath(); ctx.moveTo(x, cg - 26); ctx.lineTo(x + 9, cg - 4); ctx.lineTo(x, cg); ctx.lineTo(x - 9, cg - 4); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = rgba("#fff0c0", 0.55 + 0.3 * kc); ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, cg - 2, 22, 6, 0, 0, TAU); ctx.stroke();
      }
    } else if (a.id === "multislam") {
      if (a.ms) for (var m = 0; m < a.ms.length; m++) {
        var mx = a.ms[m], mg = groundOr(room, mx), hit2 = a.md && a.md[m];
        ctx.strokeStyle = rgba(hit2 ? "#fff0c0" : aura, hit2 ? 0.75 : 0.45); ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.ellipse(mx, mg - 3, hit2 ? 30 : 26, 7, 0, 0, TAU); ctx.stroke();
        if (!hit2) { ctx.fillStyle = rgba(aura, 0.08); ctx.fill(); }
      }
    } else if (a.id === "roar") {
      if (t < 0.6) { var kr = clamp(t / 0.6, 0, 1); ctx.strokeStyle = rgba(aura, 0.4 + 0.35 * kr); ctx.lineWidth = 2.6; ctx.beginPath(); ctx.ellipse(cx, gy - 6, 120 * (0.35 + 0.65 * kr), 26 * (0.35 + 0.65 * kr), 0, 0, TAU); ctx.stroke(); }
      else if (t < 0.95) { var kb3 = clamp(1 - (t - 0.6) / 0.35, 0, 1); ctx.strokeStyle = rgba("#fff0c0", 0.55 * kb3); ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(cx, gy - 6, 120 + (1 - kb3) * 26, 26 + (1 - kb3) * 5, 0, 0, TAU); ctx.stroke(); }
    }
    ctx.restore();
  }
  function drawBossNewOrigin(e, time, cx, by, h, w, gy, a) {
    if (!a) return;
    var t = a.t, aura = e.phase >= 3 ? "#ff6ad5" : e.phase >= 2 ? "#ffd76a" : "#ffe27a";
    var room = G.run && G.run.room, ww = room ? room.worldW : 760;
    ctx.save();
    if (a.id === "syringelunge") {
      ctx.fillStyle = rgba(aura, 0.1); ctx.fillRect(e.facing > 0 ? cx : cx - 72, gy - 34, 72, 26);
      ctx.strokeStyle = rgba("#ffe27a", 0.55); ctx.lineWidth = 2; ctx.strokeRect(e.facing > 0 ? cx : cx - 72, gy - 34, 72, 26);
      for (var i = 0; i < 3; i++) { var ax = cx + e.facing * (26 + i * 24); drawStar4(ax, gy - 21, 3, rgba(aura, 0.7), 0.9); }
    } else if (a.id === "syringespin") {
      if (t < 0.6) { var k = clamp(t / 0.6, 0, 1); ctx.strokeStyle = rgba(aura, 0.4 + 0.3 * k); ctx.lineWidth = 2.4; for (var j = 0; j < 6; j++) { var an = j * TAU / 6 + time * 6; ctx.beginPath(); ctx.moveTo(cx + Math.cos(an) * 26, by - h * 0.5 + Math.sin(an) * 20); ctx.lineTo(cx + Math.cos(an) * (40 + k * 8), by - h * 0.5 + Math.sin(an) * (30 + k * 6)); ctx.stroke(); } }
      else { for (var q = 0; q < 3; q++) { ctx.strokeStyle = rgba(aura, 0.2 - q * 0.05); ctx.beginPath(); ctx.ellipse(cx - a.dir * (16 + q * 20), by - h * 0.45, 14, h * 0.42, 0, 0, TAU); ctx.fill(); } }
    } else if (a.id === "groundsmash") {
      var cx2 = e.x + e.w / 2;
      if (t < 0.6) { var kg = clamp(t / 0.6, 0, 1); ctx.strokeStyle = rgba(aura, 0.4 + 0.3 * kg); ctx.lineWidth = 2.4; ctx.beginPath(); ctx.ellipse(cx2, gy - 6, 58 * (0.4 + 0.6 * kg), 15 * (0.4 + 0.6 * kg), 0, 0, TAU); ctx.stroke(); }
      if (a.bs) for (var r = 0; r < a.bs.length; r++) { var bm = a.bs[r]; if (bm.done) continue; var bg = groundOr(room, bm.x), pb = clamp(1 - bm.t / 0.5, 0, 1); ctx.strokeStyle = rgba("#ffe27a", 0.45 + 0.35 * pb); ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(bm.x, bg - 3, 30 * pb + 5, 8 * pb + 2, 0, 0, TAU); ctx.stroke(); }
    } else if (a.id === "orbshot") {
      if (t < 0.5) { var ko = clamp(t / 0.5, 0, 1); for (var m = 0; m < 4; m++) { ctx.strokeStyle = rgba(aura, 0.35 + 0.25 * ko); ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(cx + (m - 1.5) * 10, by - h * 0.55, 6 + ko * 3, 0, TAU); ctx.stroke(); } }
    } else if (a.id === "doubleray") {
      if (t < 0.6) { var kd = clamp(t / 0.6, 0, 1); ctx.strokeStyle = rgba(aura, 0.4 + 0.3 * kd); ctx.lineWidth = 2; for (var sd = -1; sd <= 1; sd += 2) { ctx.beginPath(); ctx.moveTo(cx + sd * 18, gy - 10); ctx.lineTo(cx + sd * (70 + kd * 40), gy - 10); ctx.stroke(); } }
      else if (a.n) { var kk = clamp((t - 0.6) / 0.8, 0, 1); for (var sd2 = -1; sd2 <= 1; sd2 += 2) { ctx.strokeStyle = rgba("#fff3c4", 0.35 + 0.25 * kk); ctx.lineWidth = 2.4; var wx = cx + sd2 * (40 + kk * 150); ctx.beginPath(); ctx.ellipse(wx, gy - 3, 16, 6, 0, 0, TAU); ctx.stroke(); } }
    } else if (a.id === "starfield") {
      if (a.pcx != null) for (var q2 = 0; q2 < 3; q2++) {
        var zx = clamp(a.pcx + (q2 - 1) * 92, 26, ww - 26), zg = groundOr(room, zx), kz = clamp(t / 0.65, 0, 1);
        ctx.strokeStyle = rgba(aura, 0.4 + 0.3 * kz); ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(zx, zg - 3, 34, 9, 0, 0, TAU); ctx.stroke();
        for (var st = 0; st < 5; st++) { var sa = st * TAU / 5 + time * 2; drawStar4(zx + Math.cos(sa) * 25, zg - 16 + Math.sin(sa) * 8, 2.4, rgba(aura, 0.7), 0.9); }
      }
    }
    ctx.restore();
  }
  function drawBossWarden(e, time, bio) {
    var room = G.run && G.run.room;
    var cx = Math.round(e.x + e.w / 2), by = Math.round(e.y + e.h), h = e.h, w = e.w, a = e.bossAtk;
    var gy = groundOr(room, cx);
    var rage = e.phase >= 2, p3 = e.phase >= 3;
    var aura = p3 ? "#ff8a5c" : rage ? "#ff5d8a" : "#ffd166";
    e.sprScale = 1.85; e.sprAnim = null; e.sprIdx = 0; e.sprLoop = true; e.sprWind = false;
    e.sprRot = 0; e.sprSqX = 1; e.sprSqY = 1; e.bossAlert = false;
    if (e.stunT <= 0) {
      if (a) {
        var pair = null, wind = 0, dur = 0, loop = false;
        if (a.id === "bulwark") { pair = BOSS_SPR.warden.act.charge; wind = 0.7; dur = 0.5; loop = true; }
        else if (a.id === "quake") { pair = BOSS_SPR.warden.act.slam; wind = 0.8; dur = 0.8 + 0.28 * (e.phase >= 3 ? 3 : 2); }
        else if (a.id === "leap") { pair = BOSS_SPR.warden.act.slam; wind = 0.45; dur = 1.09; }
        else if (a.id === "javelin") { pair = BOSS_SPR.warden.act.volley; wind = 0.75; dur = 1.5; }
        else if (a.id === "shieldwall") { pair = BOSS_SPR.warden.act.ring; wind = 0.7; dur = 1.15; }
        else if (a.id === "banner") { pair = BOSS_SPR.warden.act.melee; wind = 0.65; dur = 1.85; }
        else if (a.id === "chargeback") { pair = BOSS_SPR.warden.act.charge; wind = 0.5; dur = 0.65; }
        else if (a.id === "doublecharge") { pair = BOSS_SPR.warden.act.charge; wind = 0.55; dur = 1.04; loop = true; }
        if (!pair && BOSS_NEW_ANIM.warden[a.id]) { var na = BOSS_NEW_ANIM.warden[a.id]; pair = BOSS_SPR.warden.act[na[0]]; wind = na[1]; dur = na[2]; loop = !!na[3]; }
        if (pair) {
          var plan = bossAtkPlan(e, a, pair, wind, dur, loop);
          e.sprAnim = plan.anim; e.sprIdx = plan.idx; e.sprLoop = plan.loop; e.sprWind = plan.pre; e.bossAlert = plan.pre;
          if (plan.pre) {
            var k0 = clamp(a.t / wind, 0, 1);
            if (a.id === "bulwark") { e.sprRot = -0.1 * k0; e.sprSqY = 1 - 0.08 * k0; e.sprSqX = 1 + 0.05 * k0; }
            else if (a.id === "quake") { e.sprSqY = 1 - 0.12 * k0; e.sprSqX = 1 + 0.08 * k0; }
            else if (a.id === "leap") { e.sprSqY = 1 - 0.15 * k0; e.sprSqX = 1 + 0.09 * k0; }
            else if (a.id === "javelin") { e.sprRot = -0.14 * k0; }
            else if (a.id === "shieldwall") { e.sprSqY = 1 - 0.1 * k0; e.sprSqX = 1 + 0.07 * k0; e.sprRot = -0.06 * k0; }
            else if (a.id === "banner") { e.sprSqY = 1 + 0.05 * k0; e.sprSqX = 1 - 0.03 * k0; }
            else if (a.id === "chargeback") { e.sprRot = 0.08 * k0; }
            else if (a.id === "doublecharge") { e.sprRot = -0.08 * k0; e.sprSqY = 1 - 0.06 * k0; }
          } else {
            if (plan.loop) { e.sprIdx = (time + (e.seed || 0)) * 14; e.sprRot = 0.18; }
            else {
              if (a.id === "leap") { var lq = clamp((a.t - wind) / 0.64, 0, 1); e.sprSqY = 1.08 - 0.16 * lq; e.sprSqX = 0.94 + 0.06 * lq; }
              else if (a.id === "javelin") { e.sprRot = 0.12; }
              else if (a.id === "shieldwall") { e.sprRot = 0.14; e.sprSqY = 0.95; }
              else if (a.id === "chargeback") { e.sprRot = (a.t > wind + 0.8 ? 0.18 : -0.06); }
            }
          }
        }
      } else if (Math.abs(e.vx) > 8) { e.sprAnim = "walk"; e.sprIdx = (time + (e.seed || 0)) * 12; }
      else { e.sprAnim = "idle"; e.sprIdx = time * 10; }
    }
    /* 阶段光环（代码环）：盾形贴地环 + 头顶旋转盾片 */
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    glow(cx, gy - h * 0.5, w * 1.15, aura, rage ? 0.14 : 0.09);
    var pulse = 0.5 + 0.5 * Math.sin(time * 3);
    ctx.strokeStyle = rgba(aura, 0.5 + pulse * 0.25); ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.ellipse(cx, gy - 2, w * 0.92 + e.phase * 4, 8 + e.phase * 2, 0, 0, TAU); ctx.stroke();
    // 盾形刻痕：环上 4 段短弧
    for (var si = 0; si < 4; si++) {
      var sa = si * TAU / 4 + 0.5 + time * 0.4;
      ctx.beginPath(); ctx.ellipse(cx, gy - 2, w * 0.92 + e.phase * 4, 8 + e.phase * 2, 0, sa, sa + 0.7); ctx.stroke();
    }
    for (var sj = 0; sj < 2 + e.phase; sj++) {
      var sna = time * (1.1 + e.phase * 0.35) + sj * TAU / (2 + e.phase);
      drawStar4(cx + Math.cos(sna) * w * 0.95, gy - h * 0.55 + Math.sin(sna) * h * 0.55, 3 + e.phase * 0.6, rgba(p3 ? "#ffe6c8" : aura, 0.85), 1);
    }
    ctx.restore();
    drawBossFx(e, time, cx, by, h, w, aura, rage, p3, a);
    if (!drawEnemySpr(e, time) && !enemySprSet(e)) {
      ctx.save(); ctx.translate(cx, by); ctx.scale(1.3, 1.3); ctx.translate(-cx, -by); drawWarden(e, time, bio); ctx.restore();
    }
    /* 当前代码化特征叠加：王冠、核心、肩甲 */
    ctx.save();
    ctx.translate(cx, by);
    glow(0, -h * 0.5, w * 0.5, aura, 0.14 + pulse * 0.08);
    rect(-5, -h * 0.58, 10, 14, rgba(aura, 0.8 + 0.15 * pulse));
    rect(-2, -h * 0.55, 4, 8, "#fff3d0");
    rect(-w * 0.44, -h * 0.74, 6, 16, "#4d3c78"); rect(-w * 0.5, -h * 0.84, 4, 12, "#9b7de0");
    rect(w * 0.44 - 6, -h * 0.74, 6, 16, "#4d3c78"); rect(w * 0.5 - 4, -h * 0.84, 4, 12, "#9b7de0");
    rect(-9, -h - 8, 3, 10, "#c18cff"); rect(-2, -h - 13, 4, 14, "#ffd6ff"); rect(7, -h - 8, 3, 10, "#c18cff");
    if (rage) { rect(-w * 0.3, -h - 4, 3, 8, "#ff5d8a"); rect(w * 0.3 - 3, -h - 4, 3, 8, "#ff5d8a"); }
    ctx.restore();
    if (!a) return;
    var t = a.t;
    if (a.id === "bulwark") {
      var swW = 0.7;
      var k = clamp(t / swW, 0, 1);
      ctx.save();
      var lane = (320 + e.phase * 30) * 0.55;
      if (t < swW) {
        ctx.fillStyle = rgba(aura, 0.13 + 0.12 * k);
        ctx.fillRect(e.facing > 0 ? cx : cx - lane, gy - h * 0.72, lane, h * 0.72);
        ctx.strokeStyle = rgba(aura, 0.6 + 0.3 * k); ctx.lineWidth = 3;
        ctx.strokeRect(e.facing > 0 ? cx : cx - lane, gy - h * 0.72, lane, h * 0.72);
        // 冲锋箭头
        for (var ai = 0; ai < 3; ai++) {
          var axx = cx + e.facing * (24 + ai * (lane - 40) / 3);
          ctx.strokeStyle = rgba("#fff3d0", 0.45 + 0.3 * k);
          ctx.beginPath(); ctx.moveTo(axx - e.facing * 8, gy - h * 0.44 - 8); ctx.lineTo(axx + e.facing * 4, gy - h * 0.44); ctx.lineTo(axx - e.facing * 8, gy - h * 0.44 + 8); ctx.stroke();
        }
        ctx.strokeStyle = rgba(aura, 0.55 + 0.3 * k); ctx.lineWidth = 4;
        ctx.beginPath(); ctx.ellipse(cx + e.facing * w * 0.46, by - h * 0.46, w * 0.44 + k * 8, h * 0.58, 0, e.facing > 0 ? -1.2 : Math.PI - 1.2, e.facing > 0 ? 1.2 : Math.PI + 1.2); ctx.stroke();
      } else {
        ctx.strokeStyle = rgba("#fff3d0", 0.5); ctx.lineWidth = 3;
        for (var mi = 0; mi < 3; mi++) rect(cx - e.facing * (18 + mi * 16), by - h * (0.3 + mi * 0.08), 10, 2, rgba(aura, 0.3 - mi * 0.08));
      }
      ctx.restore();
    } else if (a.id === "quake") {
      var q = clamp(t / 0.8, 0, 1), want = e.phase >= 3 ? 3 : 2;
      ctx.save();
      for (var i = 1; i <= want; i++) {
        var rr = 46 + i * 22;
        ctx.strokeStyle = rgba(aura, i <= (a.n || 0) ? 0.85 : 0.3 + 0.35 * q); ctx.lineWidth = i <= (a.n || 0) ? 3.4 : 2;
        ctx.beginPath(); ctx.ellipse(cx, gy - 2, rr, 10 + i * 4, 0, 0, TAU); ctx.stroke();
      }
      if (t < 0.8) {
        ctx.fillStyle = rgba(aura, 0.08 + 0.14 * q);
        ctx.beginPath(); ctx.ellipse(cx, gy - 2, 46 + want * 22, 16 + want * 5, 0, 0, TAU); ctx.fill();
        // 落点十字刻线
        ctx.strokeStyle = rgba("#fff3d0", 0.35 + 0.3 * q); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(cx - 30, gy - 2); ctx.lineTo(cx + 30, gy - 2); ctx.moveTo(cx, gy - 16); ctx.lineTo(cx, gy + 12); ctx.stroke();
      }
      ctx.restore();
    } else if (a.id === "leap") {
      ctx.save();
      if (t < 0.87) {
        var lx = (a.tx == null ? e.x : a.tx) + w / 2;
        var ly = groundOr(room, lx);
        ctx.fillStyle = rgba(aura, 0.16 + 0.07 * Math.sin(time * 18));
        ctx.beginPath(); ctx.ellipse(lx, ly - 3, 56, 15, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba(aura, 0.85); ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(lx, ly - 3, 56, 15, 0, 0, TAU); ctx.stroke();
        // 盾形落点标记（菱形）+ 天降落线
        ctx.strokeStyle = rgba("#fff3d0", 0.65); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(lx, ly - 20); ctx.lineTo(lx + 12, ly - 8); ctx.lineTo(lx, ly + 4); ctx.lineTo(lx - 12, ly - 8); ctx.closePath(); ctx.stroke();
        ctx.strokeStyle = rgba(aura, 0.45); ctx.lineWidth = 2; ctx.setLineDash([4, 5]);
        ctx.beginPath(); ctx.moveTo(lx, 0); ctx.lineTo(lx, ly - 20); ctx.stroke(); ctx.setLineDash([]);
      } else if (a.hit3) {
        ctx.strokeStyle = rgba("#fff3d0", 0.75); ctx.lineWidth = 4;
        ctx.beginPath(); ctx.ellipse(cx, gy - 2, 60, 16, 0, 0, TAU); ctx.stroke();
      }
      ctx.restore();
    } else if (a.id === "javelin") {
      ctx.save();
      var sy = gy - Math.max(15, h * 0.28);
      var dir = e.facing;
      if (t < 0.75) {
        var lk = clamp(t / 0.75, 0, 1);
        // 低空投掷走廊（可跳过）
        ctx.fillStyle = rgba(aura, 0.1 + 0.12 * lk);
        ctx.fillRect(dir > 0 ? cx : cx - 200, sy - 13, 200, 26);
        ctx.strokeStyle = rgba(aura, 0.7); ctx.lineWidth = 2.5;
        ctx.strokeRect(dir > 0 ? cx : cx - 200, sy - 13, 200, 26);
        for (var ci = 0; ci < 4; ci++) {
          var cxx = cx + dir * (34 + ci * 42);
          ctx.strokeStyle = rgba("#fff3d0", 0.4 + 0.25 * Math.sin(time * 12 + ci));
          ctx.beginPath(); ctx.moveTo(cxx - dir * 7, sy - 7); ctx.lineTo(cxx + dir * 4, sy); ctx.lineTo(cxx - dir * 7, sy + 7); ctx.stroke();
        }
        // 手中旋转的盾
        ctx.save(); ctx.translate(cx + dir * (w * 0.42 + 8), sy); ctx.rotate(time * 6 * dir);
        ctx.strokeStyle = "#ffe27a"; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.stroke();
        ctx.strokeStyle = "#fff6cc"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    } else if (a.id === "shieldwall") {
      ctx.save();
      var shx = cx + e.facing * w * 0.34, shy2 = by - h * 0.46;
      if (t < 1.5) {
        var swk = clamp(t / 0.7, 0, 1);
        ctx.fillStyle = rgba(aura, 0.1 + 0.12 * swk);
        ctx.fillRect(e.facing > 0 ? cx : cx - 88, gy - h * 0.66, 88, h * 0.66);
        ctx.strokeStyle = rgba(aura, 0.55 + 0.3 * swk); ctx.lineWidth = 2.5;
        ctx.strokeRect(e.facing > 0 ? cx : cx - 88, gy - h * 0.66, 88, h * 0.66);
        ctx.strokeStyle = rgba("#fff3d0", 0.7 + 0.25 * Math.sin(time * 16)); ctx.lineWidth = 5;
        ctx.beginPath(); ctx.arc(shx, shy2, 34 + 3 * Math.sin(time * 12), -1.15, 1.15); ctx.stroke();
        ctx.strokeStyle = rgba(aura, 0.8); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(shx, shy2, 26, -1.0, 1.0); ctx.stroke();
      } else {
        ctx.fillStyle = rgba(aura, 0.18); ctx.fillRect(e.facing > 0 ? cx : cx - 96, gy - h * 0.62, 96, h * 0.62);
        ctx.strokeStyle = rgba("#fff3d0", 0.85); ctx.lineWidth = 4; ctx.strokeRect(e.facing > 0 ? cx : cx - 96, gy - h * 0.62, 96, h * 0.62);
        ctx.beginPath(); ctx.arc(shx, shy2, 40, e.facing > 0 ? -1.2 : Math.PI - 1.2, e.facing > 0 ? 1.2 : Math.PI + 1.2); ctx.stroke();
      }
      ctx.restore();
    } else if (a.id === "banner") {
      ctx.save();
      if (a.bx != null) {
        var bTop = a.by - 58;
        rect(a.bx - 1.5, bTop, 3, 58, "#c9a25a");
        ctx.fillStyle = rgba(aura, 0.85); ctx.beginPath();
        ctx.moveTo(a.bx + 2, bTop + 2); ctx.lineTo(a.bx + 30, bTop + 12); ctx.lineTo(a.bx + 2, bTop + 22); ctx.closePath(); ctx.fill();
        rect(a.bx - 5, a.by - 4, 10, 4, "#9b7de0");
        var bn = a.n || 0;
        for (var bi2 = 1; bi2 <= 3; bi2++) {
          var rrB = 30 + bi2 * 20;
          var on = bi2 <= bn;
          ctx.strokeStyle = rgba(aura, on ? 0.85 : 0.28 + 0.25 * clamp(t / 0.65, 0, 1));
          ctx.lineWidth = on ? 3.4 : 1.8;
          ctx.beginPath(); ctx.ellipse(a.bx, a.by - 2, rrB, 9 + bi2 * 3, 0, 0, TAU); ctx.stroke();
        }
        for (var bj = 0; bj < 4; bj++) {
          var ba2 = time * 2 + bj * TAU / 4;
          drawStar4(a.bx + Math.cos(ba2) * 20, a.by - 40 + Math.sin(ba2) * 14, 2.4, rgba(aura, 0.75), 0.9);
        }
      }
      ctx.restore();
    } else if (a.id === "chargeback") {
      ctx.save();
      if (t < 0.5) {
        var ck2 = clamp(t / 0.5, 0, 1);
        for (var ci2 = 0; ci2 < 3; ci2++) {
          var ax2 = cx - e.facing * (22 + ci2 * 32);
          ctx.strokeStyle = rgba(aura, 0.4 + 0.3 * ck2); ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.moveTo(ax2 + e.facing * 6, by - h * 0.35 - 8); ctx.lineTo(ax2 - e.facing * 6, by - h * 0.35); ctx.lineTo(ax2 + e.facing * 6, by - h * 0.35 + 8); ctx.stroke();
        }
        ctx.fillStyle = rgba(aura, 0.08 + 0.1 * ck2);
        ctx.fillRect(e.facing > 0 ? cx - 80 : cx, gy - h * 0.5, 80, h * 0.5);
      } else if (t < 0.8) {
        for (var di2 = 0; di2 < 4; di2++) rect(cx - e.facing * (10 + di2 * 22), gy - 3, 8, 2, rgba(aura, 0.35 - di2 * 0.06));
      } else {
        ctx.fillStyle = rgba(aura, 0.16); ctx.fillRect(e.facing > 0 ? cx : cx - 92, gy - h * 0.72, 92, h * 0.72);
        ctx.strokeStyle = rgba("#fff3d0", 0.85); ctx.lineWidth = 3.5; ctx.strokeRect(e.facing > 0 ? cx : cx - 92, gy - h * 0.72, 92, h * 0.72);
        ctx.beginPath(); ctx.arc(cx + e.facing * w * 0.3, by - h * 0.45, 44, e.facing > 0 ? -1.2 : Math.PI - 1.2, e.facing > 0 ? 1.2 : Math.PI + 1.2); ctx.stroke();
      }
      ctx.restore();
    }
    if (a.id === "doublecharge") {
      ctx.save();
      var gyD = gy;
      var laneW = 0.42 * 360;
      if (t < 0.55) {
        var kd = clamp(t / 0.55, 0, 1);
        ctx.fillStyle = rgba(aura, 0.1 + 0.1 * kd);
        ctx.fillRect(e.facing > 0 ? cx : cx - laneW, gyD - h * 0.72, laneW, h * 0.72);
        ctx.strokeStyle = rgba(aura, 0.55 + 0.3 * kd); ctx.lineWidth = 2.6;
        ctx.strokeRect(e.facing > 0 ? cx : cx - laneW, gyD - h * 0.72, laneW, h * 0.72);
        for (var di = 0; di < 3; di++) {
          var dax = cx + e.facing * (26 + di * (laneW - 46) / 3);
          ctx.strokeStyle = rgba("#fff3d0", 0.4 + 0.3 * kd);
          ctx.beginPath(); ctx.moveTo(dax - e.facing * 8, gyD - h * 0.36 - 7); ctx.lineTo(dax + e.facing * 4, gyD - h * 0.36); ctx.lineTo(dax - e.facing * 8, gyD - h * 0.36 + 7); ctx.stroke();
        }
      } else if (t < 0.75) {
        var kp = clamp((t - 0.55) / 0.2, 0, 1);
        var lane2 = 0.42 * 380;
        ctx.fillStyle = rgba(aura, 0.08 + 0.08 * kp);
        ctx.fillRect(a.dir > 0 ? cx : cx - lane2, gyD - h * 0.72, lane2, h * 0.72);
        ctx.strokeStyle = rgba("#fff3d0", 0.5 + 0.3 * kp); ctx.lineWidth = 2.6; ctx.setLineDash([6, 5]);
        ctx.strokeRect(a.dir > 0 ? cx : cx - lane2, gyD - h * 0.72, lane2, h * 0.72); ctx.setLineDash([]);
        for (var bi = 0; bi < 2; bi++) {
          var bax = cx + a.dir * (20 + bi * 28);
          ctx.beginPath(); ctx.moveTo(bax - a.dir * 7, gyD - h * 0.36 - 7); ctx.lineTo(bax + a.dir * 4, gyD - h * 0.36); ctx.lineTo(bax - a.dir * 7, gyD - h * 0.36 + 7); ctx.stroke();
        }
      } else if (t < 1.17) {
        ctx.strokeStyle = rgba(aura, 0.5); ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(cx - a.dir * 26, gyD - h * 0.34); ctx.lineTo(cx - a.dir * 58, gyD - h * 0.34); ctx.stroke();
      }
      ctx.restore();
    }
    drawBossNewWarden(e, time, cx, by, h, w, gy, a);
  }
  function drawBossOracle(e, time, bio) {
    var room = G.run && G.run.room;
    var cx = Math.round(e.x + e.w / 2), by = Math.round(e.y + e.h), h = e.h, w = e.w, a = e.bossAtk;
    var gy = groundOr(room, cx);
    var rage = e.phase >= 2, p3 = e.phase >= 3;
    var aura = p3 ? "#ff6ad5" : rage ? "#ff8ad8" : "#9ce8ff";
    e.sprScale = 1.8; e.sprAnim = null; e.sprIdx = 0; e.sprLoop = true; e.sprWind = false;
    e.sprRot = 0; e.sprSqX = 1; e.sprSqY = 1; e.bossAlert = false;
    if (e.stunT <= 0) {
      if (a) {
        var pair = null, wind = 0, dur = 0;
        if (a.id === "comet") { pair = BOSS_SPR.oracle.act.cast; wind = 0.85; dur = 0.7; }
        else if (a.id === "cross") { pair = BOSS_SPR.oracle.act.teleport; wind = 0.72; dur = 0.75; }
        else if (a.id === "eclipse") { pair = BOSS_SPR.oracle.act.air; wind = 0.5; dur = 1.22; }
        else if (a.id === "startrail") { pair = BOSS_SPR.oracle.act.star; wind = 0.6; dur = (e.phase >= 3 ? 3 : 2) * 0.22 + 0.53; }
        else if (a.id === "timeslow") { pair = BOSS_SPR.oracle.act.slow; wind = 0.65; dur = 2.45; }
        else if (a.id === "starcage") { pair = BOSS_SPR.oracle.act.cage; wind = 0.7; dur = 0.62; }
        else if (a.id === "blinkstrike") { pair = BOSS_SPR.oracle.act.rush; wind = 0.55; dur = 0.73; }
        else if (a.id === "lightspeed") { pair = BOSS_SPR.oracle.act.rush; wind = 0.55; dur = 0.55; }
        if (!pair && BOSS_NEW_ANIM.oracle[a.id]) { var na = BOSS_NEW_ANIM.oracle[a.id]; pair = BOSS_SPR.oracle.act[na[0]]; wind = na[1]; dur = na[2]; }
        if (pair) {
          var plan = bossAtkPlan(e, a, pair, wind, dur, false);
          e.sprAnim = plan.anim; e.sprIdx = plan.idx; e.sprLoop = plan.loop; e.sprWind = plan.pre; e.bossAlert = plan.pre;
          if (plan.pre) {
            var ok0 = clamp(a.t / wind, 0, 1);
            if (a.id === "comet") { e.sprRot = -0.16 * ok0; e.sprSqY = 1 + 0.03 * ok0; }
            else if (a.id === "cross") { e.sprRot = 0.1 * ok0; }
            else if (a.id === "eclipse") { e.sprSqY = 1 + 0.08 * ok0; e.sprSqX = 1 - 0.05 * ok0; }
            else if (a.id === "startrail") { e.sprRot = -0.12 * ok0; }
            else if (a.id === "timeslow") { e.sprSqX = 1 + 0.04 * ok0; e.sprRot = -0.05 * ok0; }
            else if (a.id === "starcage") { e.sprRot = -0.08 * ok0; e.sprSqY = 1 + 0.04 * ok0; }
            else if (a.id === "blinkstrike") { e.sprRot = 0.1 * ok0; }
            else if (a.id === "lightspeed") { e.sprRot = 0.1 * ok0; e.sprSqY = 1 - 0.05 * ok0; }
          } else {
            if (a.id === "eclipse") { e.sprSqY = 1.06; e.sprSqX = 0.96; }
            else if (a.id === "cross") { e.sprRot = 0.16; }
            else if (a.id === "timeslow") { e.sprSqY = 1.04; }
            else if (a.id === "starcage") { e.sprRot = 0.06; }
            else if (a.id === "blinkstrike") { e.sprRot = 0.2; }
            else if (a.id === "lightspeed") { e.sprRot = 0.22; }
          }
        }
      } else if (Math.abs(e.vx) > 6) { e.sprAnim = BOSS_SPR.oracle.move; e.sprIdx = (time + (e.seed || 0)) * 12; }
      else { e.sprAnim = BOSS_SPR.oracle.idle; e.sprIdx = time * 10; }
    }
    /* 旋转星盘（当前星环样式 + 放大）与四角星辉 */
    ctx.save();
    ctx.translate(cx, by - h * 0.6);
    ctx.rotate(time * (rage ? 1.8 : 0.9));
    ctx.strokeStyle = rgba(rage ? "#ff8ad8" : "#ffe6a8", 0.7); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(0, 0, w * 0.72, h * 0.12, 0, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, 0, w * 0.5, h * 0.3, 0.6, 0, TAU); ctx.stroke();
    for (var oi = 0; oi < 4; oi++) {
      var oa = oi * (TAU / 4);
      drawStar4(Math.cos(oa) * w * 0.72, Math.sin(oa) * h * 0.12, 3.2, rage ? "#ffc2ef" : "#fff3c4", 0.9);
    }
    ctx.restore();
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    glow(cx, gy - h * 0.5, w * 1.25, aura, rage ? 0.13 : 0.08);
    // 星盘底座：两段交叉弧而非圆环
    ctx.strokeStyle = rgba(aura, 0.45 + 0.25 * Math.sin(time * 3)); ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(cx, gy - 2, w * 1.0 + e.phase * 4, 8 + e.phase * 2, 0.35, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx, gy - 2, w * 1.0 + e.phase * 4, 8 + e.phase * 2, -0.35, 0, TAU); ctx.stroke();
    ctx.restore();
    /* 头顶浮动的星芒（位于图集上方外围，在图集图层之下；不再用面具/镜片遮挡 Boss 贴图） */
    var topY = by - h * 1.5;
    for (var fs = 0; fs < 2 + e.phase; fs++) {
      var fsa = time * (1.2 + e.phase * 0.3) + fs * TAU / (2 + e.phase);
      drawStar4(cx + Math.cos(fsa) * (w * 0.62), topY - 4 + Math.sin(fsa * 2) * 4, 3 + e.phase * 0.5, rgba(rage ? "#ffc2ef" : "#ffe6a8", 0.85), 1);
    }
    drawBossFx(e, time, cx, by, h, w, aura, rage, p3, a);
    if (!drawEnemySpr(e, time) && !enemySprSet(e)) {
      ctx.save(); ctx.translate(cx, by); ctx.scale(1.35, 1.35); ctx.translate(-cx, -by); drawOracle(e, time); ctx.restore();
    }
    if (!a) return;
    var t = a.t;
    if (a.id === "comet") {
      var tx = a.tx;
      if (tx != null) {
        var ty = groundOr(room, tx);
        if (t < 0.85) {
          var k = clamp(t / 0.85, 0, 1);
          ctx.save();
          // 旋转星符（双正方形叠成的八芒星）+ 收缩外圈
          ctx.translate(tx, ty - 3);
          ctx.rotate(time * 1.6);
          ctx.strokeStyle = rgba(aura, 0.55 + 0.35 * k); ctx.lineWidth = 2.4;
          for (var sq = 0; sq < 2; sq++) {
            ctx.save(); ctx.rotate(sq * Math.PI / 4);
            ctx.strokeRect(-22 * k, -9 * k, 44 * k, 18 * k);
            ctx.restore();
          }
          ctx.restore();
          ctx.save();
          ctx.strokeStyle = rgba("#ffe8ff", 0.75 + 0.2 * k); ctx.lineWidth = 3;
          ctx.beginPath(); ctx.ellipse(tx, ty - 3, 44, 11, 0, 0, TAU); ctx.stroke();
          ctx.fillStyle = rgba(aura, 0.08 + 0.14 * k);
          ctx.beginPath(); ctx.ellipse(tx, ty - 3, 44, 11, 0, 0, TAU); ctx.fill();
          // 陨星天降轨迹
          ctx.strokeStyle = rgba("#ffe8ff", 0.4 + 0.3 * k); ctx.lineWidth = 3; ctx.setLineDash([6, 6]);
          ctx.beginPath(); ctx.moveTo(tx, 0); ctx.lineTo(tx, ty - 18); ctx.stroke(); ctx.setLineDash([]);
          ctx.restore();
        } else {
          var sy = 20 + clamp((a.starT || 0) / 0.35, 0, 1) * (ty - 26);
          ctx.save(); glow(tx, sy, 32, "#ffe8ff", 0.3);
          // 四角星形陨石
          ctx.fillStyle = rgba("#ffe8ff", 0.92);
          ctx.beginPath(); ctx.moveTo(tx - 14, sy); ctx.lineTo(tx, sy - 22); ctx.lineTo(tx + 14, sy); ctx.lineTo(tx, sy + 22); ctx.closePath(); ctx.fill();
          ctx.fillStyle = rgba("#ffffff", 0.85);
          ctx.beginPath(); ctx.moveTo(tx - 6, sy); ctx.lineTo(tx, sy - 11); ctx.lineTo(tx + 6, sy); ctx.lineTo(tx, sy + 11); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = rgba("#9e8cff", 0.55); ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(tx, ty - 2, 44, 11, 0, 0, TAU); ctx.stroke(); ctx.restore();
        }
      }
    } else if (a.id === "cross") {
      ctx.save();
      if (t < 0.2) {
        // 瞬移前的镜面裂纹
        var kk = clamp(t / 0.2, 0, 1);
        ctx.strokeStyle = rgba("#ffe8ff", 0.5 + 0.3 * kk); ctx.lineWidth = 2;
        for (var mi2 = 0; mi2 < 4; mi2++) {
          var mxx = cx + (mi2 - 1.5) * w * 0.34;
          ctx.beginPath(); ctx.moveTo(mxx, gy - h * 0.9); ctx.lineTo(mxx + (mi2 % 2 ? 8 : -8), gy - 2); ctx.stroke();
        }
      }
      if (a.sx != null) {
        var cyg = groundOr(room, a.cx);
        var bx0 = Math.min(a.sx, a.cx), bx1 = Math.max(a.sx, a.cx);
        var q = clamp((t - 0.72) / 0.22, 0, 1);
        // 镜面分身残影
        ctx.strokeStyle = rgba("#ffe8ff", 0.3 + 0.2 * q); ctx.lineWidth = 2;
        if (!a.hit2) {
          for (var rp = 0; rp < 2; rp++) {
            var rx = a.sx + Math.sin(time * 9 + rp * 1.7) * 10;
            ctx.beginPath(); ctx.ellipse(rx, cyg - h * 0.5, 8, h * 0.4, 0, 0, TAU); ctx.stroke();
          }
          ctx.fillStyle = rgba(aura, 0.12 + 0.18 * q); ctx.fillRect(bx0 - 16, cyg - 30, bx1 - bx0 + 32, 28);
          ctx.strokeStyle = rgba("#ffe8ff", 0.6 + 0.35 * q); ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(a.sx, cyg - 16); ctx.lineTo(bx0, cyg - 16); ctx.stroke();
        } else {
          ctx.strokeStyle = rgba("#ffffff", 0.8 * (1 - clamp((t - 0.72 - 0.09) / 0.35, 0, 1))); ctx.lineWidth = 6;
          ctx.beginPath(); ctx.moveTo(a.sx, cyg - 16); ctx.lineTo(a.cx, cyg - 16); ctx.stroke();
          // 斩击后镜片飞散
          for (var sh = 0; sh < 5; sh++) {
            var shx = bx0 + (bx1 - bx0) * sh / 4;
            rect(shx - 2, cyg - 26 - Math.sin(time * 16 + sh) * 6, 4, 4, rgba("#ffe8ff", 0.6));
          }
        }
      }
      ctx.restore();
    } else if (a.id === "eclipse") {
      ctx.save();
      if (t >= 0.5 && t < 1.72) {
        var halo = clamp((t - 0.5) / 0.35, 0, 1);
        // 浮空星辉与放射提示
        ctx.strokeStyle = rgba("#ffe8ff", 0.45 + 0.35 * halo); ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(cx, by - h * 0.9, 16 + halo * 14, 0, TAU); ctx.stroke();
        for (var rr2 = 0; rr2 < 8; rr2++) {
          var ra2 = rr2 * TAU / 8 + time * 0.8;
          ctx.strokeStyle = rgba(aura, 0.35 + 0.25 * Math.sin(time * 6 + rr2));
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(cx + Math.cos(ra2) * (w * 0.8), by - h * 0.9 + Math.sin(ra2) * (h * 0.6)); ctx.lineTo(cx + Math.cos(ra2) * (w * 0.8 + 14), by - h * 0.9 + Math.sin(ra2) * (h * 0.6 + 10)); ctx.stroke();
        }
        // 地面落点光斑（垂直落回原地）
        ctx.strokeStyle = rgba(aura, 0.5); ctx.lineWidth = 2; ctx.setLineDash([4, 5]);
        ctx.beginPath(); ctx.moveTo(cx, by - h * 0.2); ctx.lineTo(cx, gy - 4); ctx.stroke(); ctx.setLineDash([]);
      }
      if (a.hit3) { ctx.strokeStyle = rgba("#ffffff", 0.65); ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(cx, gy - 2, 44, 12, 0, 0, TAU); ctx.stroke(); }
      ctx.restore();
    } else if (a.id === "startrail") {
      ctx.save();
      var cntS = e.phase >= 3 ? 4 : 3;
      for (var si2 = 0; si2 < cntS; si2++) {
        var txS = clamp((a.cx || cx) + (si2 - (cntS - 1) / 2) * 46, 30, room.worldW - 30);
        var tyS = groundOr(room, txS);
        if (a["h" + si2]) {
          ctx.strokeStyle = rgba("#ffe8ff", 0.5); ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(txS, tyS - 2, 32, 8, 0, 0, TAU); ctx.stroke();
        } else {
          var pr2 = clamp(t / (0.6 + si2 * 0.22 + 0.28), 0, 1);
          ctx.fillStyle = rgba(aura, 0.1 + 0.14 * pr2);
          ctx.beginPath(); ctx.ellipse(txS, tyS - 2, 32, 8, 0, 0, TAU); ctx.fill();
          ctx.strokeStyle = rgba("#ffe8ff", 0.55 + 0.35 * pr2); ctx.lineWidth = 2.2;
          ctx.beginPath(); ctx.ellipse(txS, tyS - 2, 32, 8, 0, 0, TAU); ctx.stroke();
          drawStar4(txS, tyS - 16, 5 + pr2 * 3, rgba("#ffe8ff", 0.6 + 0.3 * pr2), 1);
          if (t >= 0.6 + si2 * 0.22) {
            var fp2 = clamp((t - 0.6 - si2 * 0.22) / 0.28, 0, 1);
            var syS = 20 + fp2 * (tyS - 26);
            drawStar4(txS, syS, 6, rgba("#ffe8ff", 0.95), 1);
            ctx.strokeStyle = rgba(aura, 0.45); ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(txS, syS); ctx.lineTo(txS, syS - 26); ctx.stroke();
          }
        }
      }
      ctx.restore();
    } else if (a.id === "timeslow") {
      ctx.save();
      if (a.fx != null) {
        var fx2 = a.fx, fy2 = a.fy;
        var active2 = t >= 0.65;
        ctx.strokeStyle = rgba("#9ce8ff", active2 ? 0.75 : 0.45 + 0.3 * clamp(t / 0.65, 0, 1)); ctx.lineWidth = 2.6;
        ctx.fillStyle = rgba("#9ce8ff", active2 ? 0.08 + 0.04 * Math.sin(time * 4) : 0.04 + 0.08 * clamp(t / 0.65, 0, 1));
        ctx.beginPath(); ctx.ellipse(fx2, fy2 - 2, 82, 20, 0, 0, TAU); ctx.fill(); ctx.stroke();
        for (var ti3 = 0; ti3 < 12; ti3++) {
          var ta = ti3 * TAU / 12 + (active2 ? time * 0.6 : 0);
          ctx.strokeStyle = rgba("#c8f4ff", 0.5 + 0.25 * Math.sin(time * 5 + ti3)); ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(fx2 + Math.cos(ta) * 70, fy2 - 2 + Math.sin(ta) * 70 * 0.24); ctx.lineTo(fx2 + Math.cos(ta) * 78, fy2 - 2 + Math.sin(ta) * 78 * 0.24); ctx.stroke();
        }
        if (active2) {
          var rem = clamp(1 - (t - 0.65) / 2.2, 0, 1);
          ctx.strokeStyle = rgba("#e6fbff", 0.8); ctx.lineWidth = 3;
          ctx.beginPath(); ctx.ellipse(fx2, fy2 - 2, 82 * rem, 20 * rem, 0, 0, TAU); ctx.stroke();
          var ha1 = time * 1.2, ha2 = time * 0.4;
          ctx.strokeStyle = rgba("#e6fbff", 0.75); ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(fx2, fy2 - 2); ctx.lineTo(fx2 + Math.cos(ha1) * 40, fy2 - 2 + Math.sin(ha1) * 10); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(fx2, fy2 - 2); ctx.lineTo(fx2 + Math.cos(ha2) * 58, fy2 - 2 + Math.sin(ha2) * 14); ctx.stroke();
        }
      }
      ctx.restore();
    } else if (a.id === "starcage") {
      ctx.save();
      if (a.init) {
        var x0c = a.cx - a.hw, x1c = a.cx + a.hw, y0c = a.cy - a.hh, y1c = a.cy + a.hh;
        var kc = clamp(t / 0.7, 0, 1);
        ctx.strokeStyle = rgba("#ffe8ff", 0.45 + 0.35 * kc); ctx.lineWidth = 2.4;
        ctx.strokeRect(x0c, y0c, a.hw * 2, a.hh * 2);
        var corners = [[x0c, y0c], [x1c, y0c], [x0c, y1c], [x1c, y1c]];
        for (var ci3 = 0; ci3 < 4; ci3++) drawStar4(corners[ci3][0], corners[ci3][1], 4 + kc * 2, rgba("#ffe8ff", 0.75 + 0.2 * kc), 1);
        if (t >= 0.7 && t < 0.95) {
          ctx.strokeStyle = rgba("#ffffff", 0.85 * (1 - (t - 0.7) / 0.25)); ctx.lineWidth = 6;
          ctx.strokeRect(x0c, y0c, a.hw * 2, a.hh * 2);
        }
        ctx.fillStyle = rgba(aura, 0.06 + 0.06 * Math.sin(time * 10)); ctx.fillRect(x0c + 3, y0c + 3, a.hw * 2 - 6, a.hh * 2 - 6);
      }
      ctx.restore();
    } else if (a.id === "blinkstrike") {
      ctx.save();
      var xs2 = a.xs || cx;
      var gyS = groundOr(room, xs2);
      var ph1 = t < 0.55 ? clamp(t / 0.55, 0, 1) : 1;
      ctx.fillStyle = rgba(aura, t >= 0.55 && t < 0.66 ? 0.26 : 0.1 + 0.12 * ph1);
      ctx.fillRect(xs2 - 150, gyS - 30, 300, 28);
      ctx.strokeStyle = rgba("#ffe8ff", 0.6 + 0.3 * ph1); ctx.lineWidth = 2.5;
      ctx.strokeRect(xs2 - 150, gyS - 30, 300, 28);
      var ph2 = t < 0.93 ? clamp(t / 0.93, 0, 1) : 1;
      ctx.fillStyle = rgba(aura, t >= 0.93 && t < 1.04 ? 0.28 : 0.08 + 0.12 * ph2);
      ctx.fillRect(xs2 - 14, gyS - 120, 28, 120);
      ctx.strokeStyle = rgba("#ffe8ff", 0.55 + 0.35 * ph2); ctx.lineWidth = 2.5;
      ctx.strokeRect(xs2 - 14, gyS - 120, 28, 120);
      for (var bi3 = 0; bi3 < 2; bi3++) {
        var rxi = xs2 + (bi3 ? 210 : -210);
        ctx.strokeStyle = rgba("#ffe8ff", 0.3 + 0.2 * Math.sin(time * 10 + bi3)); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(rxi, gyS - h * 0.5, 8, h * 0.42, 0, 0, TAU); ctx.stroke();
      }
      ctx.restore();
    }
    if (a.id === "lightspeed") {
      ctx.save();
      var gyLs = gy;
      if (t < 0.55) {
        var kl = clamp(t / 0.55, 0, 1);
        ctx.strokeStyle = rgba("#ffe8ff", 0.3 + 0.3 * kl); ctx.lineWidth = 2; ctx.setLineDash([10, 7]);
        ctx.beginPath(); ctx.moveTo(0, gyLs - 32); ctx.lineTo(room.worldW, gyLs - 32); ctx.stroke();
        ctx.strokeStyle = rgba(aura, 0.3 + 0.25 * kl); ctx.setLineDash([10, 7]);
        ctx.beginPath(); ctx.moveTo(0, gyLs - 8); ctx.lineTo(room.worldW, gyLs - 8); ctx.stroke();
        ctx.setLineDash([]);
        for (var li = 0; li < 5; li++) {
          var lxp = cx + (li - 2) * 110;
          if (lxp < 10 || lxp > room.worldW - 10) continue;
          ctx.strokeStyle = rgba("#ffe8ff", 0.35 + 0.25 * kl); ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(lxp + 8, gyLs - 36); ctx.lineTo(lxp - 2, gyLs - 32); ctx.lineTo(lxp + 8, gyLs - 28); ctx.stroke();
        }
      } else if (a.dir) {
        for (var ri = 0; ri < 5; ri++) {
          var rx = cx - a.dir * (16 + ri * 22);
          ctx.fillStyle = rgba(aura, 0.18 - ri * 0.03);
          ctx.beginPath(); ctx.ellipse(rx, gyLs - h * 0.42, 10, h * 0.34, 0, 0, TAU); ctx.fill();
        }
        ctx.fillStyle = rgba(aura, 0.1);
        ctx.fillRect(Math.min(cx, cx - a.dir * 150), gyLs - h * 0.72, 150, h * 0.68);
      }
      ctx.restore();
    }
    drawBossNewOracle(e, time, cx, by, h, w, gy, a);
  }
  function drawBossMother(e, time, bio) {
    var room = G.run && G.run.room;
    var cx = Math.round(e.x + e.w / 2), by = Math.round(e.y + e.h), h = e.h, w = e.w, a = e.bossAtk;
    var gy = groundOr(room, cx);
    var rage = e.phase >= 2, p3 = e.phase >= 3;
    var aura = p3 ? "#ff5d8a" : rage ? "#ff7bb0" : "#c18cff";
    e.sprScale = 1.7; e.sprAnim = null; e.sprIdx = 0; e.sprLoop = true; e.sprWind = false;
    e.sprRot = 0; e.sprSqX = 1; e.sprSqY = 1; e.bossAlert = false;
    if (e.stunT <= 0) {
      if (a) {
        var pair = null, wind = 0, dur = 0;
        if (a.id === "tide") { pair = BOSS_SPR.mother.act.wave; wind = 0.72; dur = 1.5; }
        else if (a.id === "brood") { pair = BOSS_SPR.mother.act.brood; wind = 0.7; dur = 0.85 + (e.phase >= 3 ? 3 : e.phase === 2 ? 2 : 1) * 0.2 + 0.2; }
        else if (a.id === "crush") { pair = BOSS_SPR.mother.act.stomp; wind = 0.55; dur = 1.11; }
        else if (a.id === "lunge") { pair = BOSS_SPR.mother.act.lunge; wind = 0.5; dur = 0.28; }
        else if (a.id === "poisoncloud") { pair = BOSS_SPR.mother.act.poison; wind = 0.6; dur = 0.95; }
        else if (a.id === "tentacle") { pair = BOSS_SPR.mother.act.spin; wind = 0.55; dur = 0.4; }
        else if (a.id === "crosswave") { pair = BOSS_SPR.mother.act.throw; wind = 0.75; dur = 1.55; }
        else if (a.id === "downstrike") { pair = BOSS_SPR.mother.act.lunge; wind = 0.45; dur = 0.64; }
        if (!pair && BOSS_NEW_ANIM.mother[a.id]) { var na = BOSS_NEW_ANIM.mother[a.id]; pair = BOSS_SPR.mother.act[na[0]]; wind = na[1]; dur = na[2]; }
        if (pair) {
          var plan = bossAtkPlan(e, a, pair, wind, dur, false);
          e.sprAnim = plan.anim; e.sprIdx = plan.idx; e.sprLoop = plan.loop; e.sprWind = plan.pre; e.bossAlert = plan.pre;
          if (plan.pre) {
            var k0 = clamp(a.t / wind, 0, 1);
            if (a.id === "tide") { e.sprRot = -0.12 * k0; }
            else if (a.id === "brood") { e.sprSqY = 1 - 0.12 * k0; e.sprSqX = 1 + 0.07 * k0; }
            else if (a.id === "crush") { e.sprSqY = 1 - 0.16 * k0; e.sprSqX = 1 + 0.09 * k0; }
            else if (a.id === "lunge") { e.sprSqY = 1 - 0.14 * k0; e.sprSqX = 1 + 0.08 * k0; e.sprRot = -0.06 * k0; }
            else if (a.id === "poisoncloud") { e.sprRot = -0.12 * k0; }
            else if (a.id === "tentacle") { e.sprSqY = 1 - 0.16 * k0; e.sprSqX = 1 + 0.12 * k0; }
            else if (a.id === "crosswave") { e.sprSqY = 1 - 0.08 * k0; e.sprRot = -0.06 * k0; }
            else if (a.id === "downstrike") { e.sprSqY = 1 - 0.14 * k0; e.sprSqX = 1 + 0.08 * k0; e.sprRot = -0.06 * k0; }
          } else {
            if (a.id === "tide") { e.sprRot = 0.1; }
            else if (a.id === "crush") { var lq = clamp((a.t - wind) / 0.72, 0, 1); e.sprSqY = 1.08 - 0.16 * lq; e.sprSqX = 0.93 + 0.05 * lq; }
            else if (a.id === "lunge") { e.sprRot = 0.26; }
            else if (a.id === "poisoncloud") { e.sprRot = 0.12; }
            else if (a.id === "tentacle") { e.sprSqY = 1.06; e.sprSqX = 0.95; }
            else if (a.id === "crosswave") { e.sprSqY = 1.05; }
            else if (a.id === "downstrike") { e.sprRot = 0.22; }
          }
        }
      } else if (Math.abs(e.vx) > 6) { e.sprAnim = BOSS_SPR.mother.move; e.sprIdx = time * 12; }
      else { e.sprAnim = BOSS_SPR.mother.idle; e.sprIdx = time * 10; }
    }
    /* 阶段水纹光环：双层涟漪 + 垂落水珠 */
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    glow(cx, gy - h * 0.5, w * 1.15, aura, rage ? 0.13 : 0.08);
    var pulse = 0.5 + 0.5 * Math.sin(time * 2.6);
    for (var ri2 = 0; ri2 < 2; ri2++) {
      ctx.strokeStyle = rgba(aura, (ri2 ? 0.3 : 0.55) + 0.2 * pulse); ctx.lineWidth = ri2 ? 1.6 : 2.6;
      ctx.beginPath(); ctx.ellipse(cx, gy - 2, w * (0.72 + ri2 * 0.22) + pulse * 4, 8 + ri2 * 4, 0, 0, TAU); ctx.stroke();
    }
    for (var di = 0; di < 4 + e.phase; di++) {
      var da = time * 0.9 + di * TAU / (4 + e.phase);
      var dy2 = gy - 18 - mod(time * 22 + di * 11, 26);
      rect(cx + Math.cos(da) * w * 0.9 - 1, dy2, 2.4, 4, rgba(aura, 0.55));
    }
    ctx.restore();
    /* 冠角、护符、触须位于图集图层背后；三眼冠饰浮在头顶上方外围，均不遮挡 Boss 贴图 */
    ctx.save();
    ctx.translate(cx, by);
    var bob = Math.sin(time * 2.2) * 1.6;
    var eyeY = -h * 1.48 + bob;
    rect(-12, eyeY, 24, 6, "#24102c");
    rect(-11, eyeY + 4, 7, 4, rage ? "#ff5d8a" : "#7ef0d2");
    rect(4, eyeY + 4, 7, 4, rage ? "#ff5d8a" : "#7ef0d2");
    rect(-3, eyeY + 2, 6, 6, "#ffe6a8");
    rect(-1, eyeY + 3, 2, 3, "#ffffff");
    rect(-w * 0.36, -h - 6, 4, 12, "#9a3d86"); rect(w * 0.36 - 4, -h - 6, 4, 12, "#9a3d86");
    rect(-7, -h - 9, 3, 13, rage ? "#ff5d8a" : "#c18cff"); rect(4, -h - 9, 3, 13, rage ? "#ff5d8a" : "#c18cff");
    rect(-6, -h * 0.5, 12, 3, "#ffe6a8"); rect(-3, -h * 0.47, 6, 8, rage ? "#ff5d8a" : "#7ef0d2");
    for (var ti = 0; ti < 3; ti++) {
      var sx2 = (ti - 1) * w * 0.44 + Math.sin(time * 3 + ti) * 3;
      ctx.strokeStyle = rgba("#7a234e", 0.85); ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(sx2, -4); ctx.quadraticCurveTo(sx2 + (ti - 1) * 8, 8, sx2 + Math.sin(time * 4 + ti) * 5, 12); ctx.stroke();
    }
    ctx.restore();
    drawBossFx(e, time, cx, by, h, w, aura, rage, p3, a);
    if (!drawEnemySpr(e, time) && !enemySprSet(e)) {
      ctx.save(); ctx.translate(cx, by); ctx.scale(1.3, 1.3); ctx.translate(-cx, -by); drawMother(e, time); ctx.restore();
    }
    if (!a) return;
    var t = a.t;
    if (a.id === "tide") {
      var k = clamp(t / 0.72, 0, 1);
      ctx.save();
      if (t < 0.72) {
        var far = e.facing > 0 ? room.worldW : 0;
        ctx.fillStyle = rgba(aura, 0.08 + 0.1 * k);
        ctx.fillRect(Math.min(cx, far), gy - 30, Math.abs(far - cx), 30);
        ctx.strokeStyle = rgba("#ffd6e6", 0.55 + 0.3 * k); ctx.lineWidth = 3;
        // 水花起手：面向一侧的波纹刻度
        for (var ti2 = 0; ti2 < 3; ti2++) {
          var wx0 = cx + e.facing * (20 + ti2 * 16);
          ctx.beginPath(); ctx.arc(wx0, gy - 2, 8 + ti2 * 5, Math.PI, TAU); ctx.stroke();
        }
      }
      if (a.wx != null) {
        var wy = groundOr(room, a.wx);
        ctx.fillStyle = rgba("#ffd6e6", 0.3);
        ctx.beginPath(); ctx.moveTo(a.wx - 26, wy); ctx.quadraticCurveTo(a.wx, wy - 52, a.wx + 26, wy); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = rgba("#ffd6e6", 0.95); ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(a.wx, wy - 2, 24, Math.PI, TAU); ctx.stroke();
        ctx.strokeStyle = rgba("#ff8fb8", 0.6); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(a.wx - a.dir * 10, wy - 2, 15, Math.PI, TAU); ctx.stroke();
        // 浪尖白沫
        for (var fi2 = 0; fi2 < 3; fi2++) rect(a.wx - 14 + fi2 * 12, wy - 30 - (fi2 % 2) * 5, 4, 4, rgba("#ffffff", 0.75));
      }
      ctx.restore();
    } else if (a.id === "brood") {
      ctx.save();
      var eggs = a.eggs || [];
      for (var i = 0; i < eggs.length; i++) {
        var egg = eggs[i];
        var ey = groundOr(room, egg.x);
        if (egg.hatched) {
          for (var hf = 0; hf < 3; hf++) rect(egg.x - 10 + hf * 9, ey - 6 - hf * 3, 6, 3, rgba("#ffd6e6", 0.5));
          continue;
        }
        var prog = clamp(1 - egg.t / 0.75, 0, 1);
        ctx.fillStyle = rgba("#ffb3d0", 0.28 + 0.15 * prog);
        ctx.beginPath(); ctx.ellipse(egg.x, ey - 12, 16, 21, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba("#ff8fb8", 0.9); ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.ellipse(egg.x, ey - 12, 16, 21, 0, 0, TAU); ctx.stroke();
        // 裂纹随孵化进度变多
        ctx.strokeStyle = rgba("#fff0f6", 0.75); ctx.lineWidth = 1.6;
        var cracks = 1 + Math.floor(prog * 3);
        for (var ck = 0; ck < cracks; ck++) {
          ctx.beginPath(); ctx.moveTo(egg.x - 8 + ck * 5, ey - 26 + ck * 4); ctx.lineTo(egg.x - 3 + ck * 5, ey - 18 + ck * 4); ctx.lineTo(egg.x - 7 + ck * 5, ey - 10 + ck * 4); ctx.stroke();
        }
        // 卵下湿痕
        ctx.strokeStyle = rgba(aura, 0.5); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(egg.x, ey - 2, 18, 5, 0, 0, TAU); ctx.stroke();
      }
      ctx.restore();
    } else if (a.id === "crush") {
      ctx.save();
      if (t < 1.05) {
        var wk = t < 0.55 ? t / 0.55 : 1;
        var mx = (a.tx == null ? e.x : a.tx) + w / 2, my = groundOr(room, mx);
        // 落点水纹（双层涟漪+溅点，不是硬圆环）
        ctx.fillStyle = rgba(aura, 0.14 + 0.08 * Math.sin(time * 18));
        ctx.beginPath(); ctx.ellipse(mx, my - 2, 58, 15, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba("#ffd6e6", 0.85); ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.ellipse(mx, my - 2, 58, 15, 0, 0, TAU); ctx.stroke();
        ctx.strokeStyle = rgba(aura, 0.55); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(mx, my - 2, 40 + 8 * Math.sin(time * 8), 10, 0, 0, TAU); ctx.stroke();
        for (var sp2 = 0; sp2 < 5; sp2++) {
          var spa = sp2 * 1.3 + time;
          rect(mx + Math.cos(spa) * 34, my - 8 - Math.abs(Math.sin(spa)) * 18, 2.5, 2.5, rgba("#ffd6e6", 0.7));
        }
        ctx.strokeStyle = rgba(aura, 0.45); ctx.lineWidth = 2; ctx.setLineDash([4, 5]);
        ctx.beginPath(); ctx.moveTo(mx, 0); ctx.lineTo(mx, my - 20); ctx.stroke(); ctx.setLineDash([]);
      }
      if (a.hit3) { ctx.strokeStyle = rgba("#ffffff", 0.65); ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(cx, gy - 2, 62, 16, 0, 0, TAU); ctx.stroke(); }
      ctx.restore();
    } else if (a.id === "lunge") {
      ctx.save();
      var gyL = gy;
      if (t < 0.5) {
        var lk = clamp(t / 0.5, 0, 1);
        var lx0 = e.facing > 0 ? cx + w * 0.3 : cx - w * 0.3 - 144;
        ctx.fillStyle = rgba(aura, 0.1 + 0.14 * lk);
        ctx.fillRect(lx0, gyL - 44, 144, 30);
        ctx.strokeStyle = rgba("#ffd6e6", 0.6 + 0.3 * lk); ctx.lineWidth = 2.4;
        ctx.strokeRect(lx0, gyL - 44, 144, 30);
        for (var li3 = 0; li3 < 3; li3++) {
          var lxa = lx0 + (e.facing > 0 ? (22 + li3 * 42) : (122 - li3 * 42));
          drawStar4(lxa, gyL - 29, 3.2, rgba(aura, 0.65 + 0.2 * lk), 0.9);
        }
      } else {
        for (var ri3 = 0; ri3 < 3; ri3++) {
          ctx.fillStyle = rgba(aura, 0.16 - ri3 * 0.04);
          ctx.beginPath(); ctx.ellipse(cx - e.facing * (14 + ri3 * 16), gyL - h * 0.4, 12, h * 0.34, 0, 0, TAU); ctx.fill();
        }
        ctx.strokeStyle = rgba("#ffe6f0", 0.8); ctx.lineWidth = 3;
        var lxf = e.facing > 0 ? e.x + e.w - 6 : e.x - 150;
        ctx.strokeRect(lxf, gyL - 44, 144, 30);
      }
      ctx.restore();
    } else if (a.id === "poisoncloud") {
      ctx.save();
      if (a.tx != null) {
        var tyP = a.ty;
        ctx.fillStyle = rgba("#b6ff7a", 0.1 + 0.1 * Math.sin(time * 8));
        ctx.beginPath(); ctx.ellipse(a.tx, tyP - 2, 32, 8, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba("#b6ff7a", 0.8); ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.ellipse(a.tx, tyP - 2, 32, 8, 0, 0, TAU); ctx.stroke();
        if (t >= 0.6 && t < 1.25) {
          var pp = clamp((t - 0.6) / 0.65, 0, 1);
          var bxP = a.sx + (a.tx - a.sx) * pp;
          var byP = a.sy + (tyP - 8 - a.sy) * pp - Math.sin(pp * Math.PI) * 44;
          glow(bxP, byP, 12, "#b6ff7a", 0.25);
          ctx.fillStyle = rgba("#b6ff7a", 0.9); ctx.beginPath(); ctx.arc(bxP, byP, 7, 0, TAU); ctx.fill();
          ctx.fillStyle = rgba("#e9ffd0", 0.75); ctx.beginPath(); ctx.arc(bxP - 2, byP - 2, 2.4, 0, TAU); ctx.fill();
          for (var pt2 = 0; pt2 < 3; pt2++) rect(bxP - (a.tx - a.sx) * 0.02 * (pt2 + 1), byP + 6 + pt2 * 5, 3, 3, rgba("#b6ff7a", 0.45 - pt2 * 0.1));
        }
      }
      ctx.restore();
    } else if (a.id === "tentacle") {
      ctx.save();
      if (t < 0.55) {
        var tk = clamp(t / 0.55, 0, 1);
        ctx.strokeStyle = rgba(aura, 0.45 + 0.35 * tk); ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.ellipse(cx, gy - 6, 82 * (0.7 + 0.3 * tk), 22 * (0.7 + 0.3 * tk), 0, 0, TAU); ctx.stroke();
        ctx.fillStyle = rgba(aura, 0.06 + 0.1 * tk);
        ctx.beginPath(); ctx.ellipse(cx, gy - 6, 82 * (0.7 + 0.3 * tk), 22 * (0.7 + 0.3 * tk), 0, 0, TAU); ctx.fill();
        for (var tui = 0; tui < 5; tui++) {
          var tua = tui * TAU / 5 + time * 3;
          ctx.strokeStyle = rgba("#ff8fb8", 0.55); ctx.lineWidth = 4;
          ctx.beginPath(); ctx.arc(cx + Math.cos(tua) * 34, gy - 18 + Math.sin(tua) * 10, 12, tua, tua + 1.6); ctx.stroke();
        }
      } else {
        for (var tsi = 0; tsi < 6; tsi++) {
          var tsa = tsi * TAU / 6 + time * 8;
          ctx.strokeStyle = rgba("#ffd6e6", 0.5); ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(cx, gy - 12, 78, tsa, tsa + 0.5); ctx.stroke();
        }
      }
      ctx.restore();
    } else if (a.id === "crosswave") {
      ctx.save();
      if (t < 0.75) {
        var kw = clamp(t / 0.75, 0, 1);
        for (var sidi = 0; sidi < 2; sidi++) {
          var lxw = sidi ? room.worldW - 12 : 12;
          var ddir = sidi ? -1 : 1;
          ctx.strokeStyle = rgba("#ffd6e6", 0.5 + 0.3 * kw); ctx.lineWidth = 2.5;
          for (var wi3 = 0; wi3 < 3; wi3++) {
            var wx3 = lxw + ddir * (wi3 * 10 + (t * 20) % 10);
            ctx.beginPath(); ctx.arc(wx3, gy - 2, 9 + wi3 * 6, Math.PI, TAU); ctx.stroke();
          }
          ctx.beginPath(); ctx.moveTo(lxw, gy - 30); ctx.lineTo(lxw, gy - 2); ctx.stroke();
        }
      }
      if (a.wl != null) {
        var wls = [a.wl, a.wr];
        for (var wj = 0; wj < 2; wj++) {
          var wx4 = wls[wj], wwy = groundOr(room, wx4);
          ctx.fillStyle = rgba("#ffd6e6", 0.28);
          ctx.beginPath(); ctx.moveTo(wx4 - 22, wwy); ctx.quadraticCurveTo(wx4, wwy - 46, wx4 + 22, wwy); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = rgba("#ffd6e6", 0.92); ctx.lineWidth = 3.5;
          ctx.beginPath(); ctx.arc(wx4, wwy - 2, 22, Math.PI, TAU); ctx.stroke();
        }
      }
      ctx.restore();
    }
    if (a.id === "downstrike") {
      ctx.save();
      var txD = a.tx == null ? cx : a.tx + w / 2;
      var tyD = groundOr(room, txD);
      if (t < 0.45) {
        var kdn = clamp(t / 0.45, 0, 1);
        ctx.fillStyle = rgba(aura, 0.1 + 0.12 * kdn);
        ctx.fillRect(txD - 22, tyD - h * 0.95, 44, h * 0.95);
        ctx.strokeStyle = rgba("#ffe6f0", 0.55 + 0.3 * kdn); ctx.lineWidth = 2.4;
        ctx.strokeRect(txD - 22, tyD - h * 0.95, 44, h * 0.95);
        for (var ai = 0; ai < 3; ai++) {
          ctx.strokeStyle = rgba("#ffe6f0", 0.45 + 0.25 * kdn);
          ctx.beginPath(); ctx.moveTo(txD - 7, tyD - h * (0.78 - ai * 0.2)); ctx.lineTo(txD, tyD - h * (0.86 - ai * 0.2)); ctx.lineTo(txD + 7, tyD - h * (0.78 - ai * 0.2)); ctx.stroke();
        }
        ctx.fillStyle = rgba(aura, 0.12 + 0.12 * kdn);
        ctx.beginPath(); ctx.ellipse(txD, tyD - 2, 26, 7, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba(aura, 0.8); ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.ellipse(txD, tyD - 2, 26, 7, 0, 0, TAU); ctx.stroke();
      } else if (t >= 0.71) {
        var kdc = clamp((t - 0.71) / 0.24, 0, 1);
        ctx.strokeStyle = rgba("#fff0f6", 0.8 * (1 - kdc)); ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(txD, tyD - h * 0.85); ctx.lineTo(txD, tyD); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(txD, tyD - 2, 24 + 10 * kdc, 7 + 2 * kdc, 0, 0, TAU); ctx.stroke();
      }
      ctx.restore();
    }
    drawBossNewMother(e, time, cx, by, h, w, gy, a);
  }
  function drawBossArtificer(e, time, bio) {
    var room = G.run && G.run.room;
    var cx = Math.round(e.x + e.w / 2), by = Math.round(e.y + e.h), h = e.h, w = e.w, a = e.bossAtk;
    var gy = groundOr(room, cx);
    var rage = e.phase >= 2, p3 = e.phase >= 3;
    var aura = p3 ? "#ff5d3a" : rage ? "#ff8a3a" : "#ffc05a";
    e.sprScale = 1.75; e.sprAnim = null; e.sprIdx = 0; e.sprLoop = true; e.sprWind = false;
    e.sprRot = 0; e.sprSqX = 1; e.sprSqY = 1; e.bossAlert = false;
    if (e.stunT <= 0) {
      if (a) {
        var pair = null, wind = 0, dur = 0;
        if (a.id === "breach") { pair = BOSS_SPR.artificer.act.fire; wind = 0.8; dur = 1.1; }
        else if (a.id === "pillars") { pair = BOSS_SPR.artificer.act.pillars; wind = 0.72; dur = 0.72 + (e.phase >= 3 ? 4 : e.phase === 2 ? 3 : 2) * 0.26 + 0.45; }
        else if (a.id === "jetdive") { pair = BOSS_SPR.artificer.act.jump; wind = 0.55; dur = 1.74; }
        else if (a.id === "cannon") { pair = BOSS_SPR.artificer.act.cannon; wind = 0.7; dur = 0.9; }
        else if (a.id === "overload") { pair = BOSS_SPR.artificer.act.overload; wind = 1.0; dur = 0.45; }
        else if (a.id === "sweep") { pair = BOSS_SPR.artificer.act.sweep; wind = 0.45; dur = 0.35; }
        else if (a.id === "roller") { pair = BOSS_SPR.artificer.act.gear; wind = 0.65; dur = 1.7; }
        else if (a.id === "sidecut") { pair = BOSS_SPR.artificer.act.cannon; wind = 0.75; dur = 1.3; }
        if (!pair && BOSS_NEW_ANIM.artificer[a.id]) { var na = BOSS_NEW_ANIM.artificer[a.id]; pair = BOSS_SPR.artificer.act[na[0]]; wind = na[1]; dur = na[2]; }
        if (pair) {
          var plan = bossAtkPlan(e, a, pair, wind, dur, false);
          e.sprAnim = plan.anim; e.sprIdx = plan.idx; e.sprLoop = plan.loop; e.sprWind = plan.pre; e.bossAlert = plan.pre;
          if (plan.pre) {
            var k0 = clamp(a.t / wind, 0, 1);
            if (a.id === "breach") { e.sprRot = -0.08 * k0; e.sprSqY = 1 + 0.03 * k0; }
            else if (a.id === "pillars") { e.sprSqY = 1 - 0.08 * k0; e.sprSqX = 1 + 0.05 * k0; }
            else if (a.id === "jetdive") { e.sprSqY = 1 - 0.1 * k0; e.sprSqX = 1 + 0.06 * k0; }
            else if (a.id === "cannon") { e.sprRot = -0.12 * k0; e.sprSqY = 1 + 0.04 * k0; }
            else if (a.id === "overload") { e.sprSqY = 1 - 0.14 * k0; e.sprSqX = 1 + 0.1 * k0; }
            else if (a.id === "sweep") { e.sprRot = -0.16 * k0; }
            else if (a.id === "roller") { e.sprSqY = 1 - 0.1 * k0; e.sprSqX = 1 + 0.06 * k0; }
            else if (a.id === "sidecut") { e.sprRot = -0.08 * k0; e.sprSqY = 1 + 0.04 * k0; }
          } else {
            if (a.id === "breach") { e.sprRot = 0.12; e.sprSqY = 1.04; }
            else if (a.id === "jetdive") { e.sprSqY = 1.08; e.sprSqX = 0.94; }
            else if (a.id === "cannon") { e.sprRot = 0.14; }
            else if (a.id === "sweep") { e.sprRot = 0.2; }
            else if (a.id === "roller") { e.sprRot = 0.12; }
            else if (a.id === "overload") { e.sprSqY = 1.08; e.sprSqX = 0.94; }
            else if (a.id === "sidecut") { e.sprRot = 0.08; }
          }
        }
      } else if (Math.abs(e.vx) > 6) { e.sprAnim = BOSS_SPR.artificer.move; e.sprIdx = time * 11; }
      else { e.sprAnim = BOSS_SPR.artificer.idle; e.sprIdx = time * 10; }
    }
    /* 阶段炉火齿轮环：环上齿牙 + 火星 */
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    glow(cx, gy - h * 0.5, w * 1.2, aura, rage ? 0.14 : 0.09);
    var pulse = 0.5 + 0.5 * Math.sin(time * 3.2);
    ctx.strokeStyle = rgba(aura, 0.5 + 0.25 * pulse); ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.ellipse(cx, gy - 2, w * 0.95 + e.phase * 4, 9 + e.phase * 2, 0, 0, TAU); ctx.stroke();
    for (var gi = 0; gi < 8; gi++) {
      var ga = gi * TAU / 8 + time * 0.5;
      rect(cx + Math.cos(ga) * (w * 0.98 + e.phase * 4) - 2, gy - 2 + Math.sin(ga) * (9 + e.phase * 2) - 2, 4, 4, rgba(aura, 0.75));
    }
    for (var fi = 0; fi < 4 + e.phase; fi++) {
      var fa = time * 2.1 + fi * TAU / (4 + e.phase);
      rect(cx + Math.cos(fa) * w * 0.9 - 1.5, gy - 10 - mod(time * 20 + fi * 7, 24), 3, 3, rgba("#ffd166", 0.85));
    }
    ctx.restore();
    /* 熔炉核心、目镜、齿锤位于图集图层背后；熔炉目镜与火星浮于头顶上方外围，均不遮挡 Boss 贴图 */
    ctx.save();
    ctx.translate(cx, by);
    var core = 0.5 + 0.5 * Math.sin(time * 7);
    glow(0, -h * 0.5, w * 0.42, aura, 0.14 + 0.07 * core);
    rect(-w * 0.18, -h * 0.58, w * 0.36, h * 0.22, rgba(aura, 0.65 + 0.25 * core));
    rect(-w * 0.07, -h * 0.52, w * 0.14, h * 0.13, "#fff5cf");
    rect(w * 0.16, -h * 0.82, w * 0.3, h * 0.14, "#3a2420");
    rect(w * 0.2, -h * 0.78, w * 0.16, h * 0.06, rage ? "#ff5d5d" : "#ffe27a");
    rect(-w * 0.44, -h - 4, 6, 18, "#3a2420"); rect(-w * 0.48, -h - 10, 12, 6, "#6b3b30");
    glow(0, -h * 1.55, w * 0.36, aura, 0.18 + 0.06 * core);
    rect(-w * 0.26, -h * 1.55 - 7, w * 0.52, 14, "#3a2420");
    rect(-w * 0.2, -h * 1.55 - 4, w * 0.4, 8, rage ? "#ff5d5d" : "#ffe27a");
    rect(-w * 0.08, -h * 1.55 - 2, w * 0.16, 4, "#fff5cf");
    for (var i = 0; i < 5; i++) {
      var sp = mod(time * 26 + i * 9, 26);
      rect(-w * 0.4 + Math.sin(time * 3 + i) * 6, -h * 1.45 - sp, 3, 3, rgba("#ffcf6b", 0.9 - sp / 32));
    }
    ctx.save();
    ctx.translate(w * 0.44, -h * 0.56);
    ctx.rotate(0.5 + (a && a.id === "breach" ? Math.sin(time * 15) * 0.18 : 0));
    rect(-2, -2, w * 0.3, 6, "#4b2a22");
    rect(w * 0.26, -8, 11, 19, "#c06a45");
    rect(w * 0.28, -4, 6, 11, rage ? "#ff6a5a" : "#ffd166");
    ctx.restore();
    ctx.restore();
    drawBossFx(e, time, cx, by, h, w, aura, rage, p3, a);
    if (!drawEnemySpr(e, time) && !enemySprSet(e)) {
      ctx.save(); ctx.translate(cx, by); ctx.scale(1.35, 1.35); ctx.translate(-cx, -by); drawArtificer(e, time); ctx.restore();
    }
    if (!a) return;
    var t = a.t;
    if (a.id === "breach") {
      var wind = 0.8, fire = 0.85;
      ctx.save();
      var apexX = cx + e.facing * w * 0.36, apexY = gy - h * 0.42;
      var farX = apexX + e.facing * 140;
      if (t < wind) {
        var k = clamp(t / wind, 0, 1);
        // 锥形喷火预警：低空扇形（两条射线 + 弧）
        ctx.fillStyle = rgba(aura, 0.1 + 0.14 * k);
        ctx.beginPath(); ctx.moveTo(apexX, apexY);
        ctx.lineTo(farX, gy - 34 - k * 8); ctx.lineTo(farX, gy + 2); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = rgba(aura, 0.65 + 0.3 * k); ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(apexX, apexY); ctx.lineTo(farX, gy - 34 - k * 8); ctx.moveTo(apexX, apexY); ctx.lineTo(farX, gy + 2); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(apexX + e.facing * 132, gy - 16, 8, 22, 0, 0, TAU); ctx.stroke();
        // 炉口蓄热
        glow(apexX, apexY, 12 + 10 * k, "#ff9c74", 0.25 + 0.2 * k);
      } else if (t < wind + fire) {
        var fp = clamp((t - wind) / fire, 0, 1);
        // 持续火锥
        ctx.globalCompositeOperation = "lighter";
        ctx.fillStyle = rgba("#ff9c74", 0.26 + 0.08 * Math.sin(time * 30));
        ctx.beginPath(); ctx.moveTo(apexX, apexY);
        ctx.lineTo(farX + e.facing * (8 + Math.sin(time * 26) * 6), gy - 36); ctx.lineTo(farX + e.facing * (8 + Math.sin(time * 26) * 6), gy + 2); ctx.closePath(); ctx.fill();
        ctx.fillStyle = rgba("#ffe0a0", 0.35);
        ctx.beginPath(); ctx.moveTo(apexX, apexY);
        ctx.lineTo(apexX + e.facing * (90 + Math.sin(time * 22) * 12), gy - 22); ctx.lineTo(apexX + e.facing * (90 + Math.sin(time * 22) * 12), gy); ctx.closePath(); ctx.fill();
        for (var fj2 = 0; fj2 < 6; fj2++) {
          var fx2 = apexX + e.facing * (20 + fj2 * 20 + (fp * 30 % 20));
          var fy2 = gy - 8 - (fj2 % 3) * 9 - mod(time * 40 + fj2 * 9, 12);
          rect(fx2, fy2, 3, 3, rgba(fj2 % 2 ? "#ffd166" : "#ff9c74", 0.8));
        }
        ctx.globalCompositeOperation = "source-over";
      }
      ctx.restore();
    } else if (a.id === "pillars") {
      ctx.save();
      for (var pi = 1; pi <= (a.n || 0); pi++) {
        var x = a.px && a.px[pi - 1] != null ? a.px[pi - 1] : cx;
        var py = groundOr(room, x);
        var active = a["ph" + pi] || (a["pt" + pi] > 0);
        ctx.fillStyle = rgba(aura, active ? 0.2 : 0.1);
        ctx.beginPath(); ctx.ellipse(x, py - 3, 26, 8, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba("#ffc05a", 0.85); ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, py - 3, 26, 8, 0, 0, TAU); ctx.stroke();
        // 地热喷口小三角
        ctx.strokeStyle = rgba("#ffe0a0", 0.6 + 0.3 * Math.sin(time * 20 + pi)); ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x - 8, py - 2); ctx.lineTo(x, py - 8 - Math.sin(time * 16 + pi) * 3); ctx.lineTo(x + 8, py - 2); ctx.stroke();
        if (active) {
          ctx.fillStyle = rgba("#ff9c74", 0.36); ctx.fillRect(x - 13, py - 66, 26, 64);
          ctx.fillStyle = rgba("#ffe0a0", 0.5); ctx.fillRect(x - 5, py - 66, 10, 64);
          ctx.strokeStyle = rgba("#fff0c0", 0.85); ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, py); ctx.lineTo(x, py - 66); ctx.stroke();
        }
      }
      ctx.restore();
    } else if (a.id === "jetdive") {
      ctx.save();
      var hoverW = 0.55, riseW = 0.42;
      if (t >= 0.55 && t < 0.55 + riseW + 0.85) {
        // 机身下方喷口火焰
        for (var fj = 0; fj < 3; fj++) {
          var fx = cx + (fj - 1) * w * 0.22;
          ctx.fillStyle = rgba(fj === 1 ? "#ffe0a0" : "#ff9c74", 0.65 + 0.25 * Math.sin(time * 24 + fj));
          ctx.beginPath(); ctx.moveTo(fx - 6, by); ctx.lineTo(fx, by + 20 + (fj % 2) * 8); ctx.lineTo(fx + 6, by); ctx.closePath(); ctx.fill();
        }
      }
      // 已投下的爆弹落点（收缩圈提示倒计时）
      (a.bombs || []).forEach(function (bm) {
        if (bm.done) return;
        var bk = clamp(1 - bm.t / 0.45, 0, 1);
        ctx.fillStyle = rgba("#ffc05a", 0.16 + 0.16 * bk);
        ctx.beginPath(); ctx.ellipse(bm.x, bm.y - 2, 30, 8, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba("#ffe0a0", 0.85); ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.ellipse(bm.x, bm.y - 2, 30, 8, 0, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(bm.x, bm.y - 2, 30 * (1 - bk * 0.7), 8 * (1 - bk * 0.7), 0, 0, TAU); ctx.stroke();
        // 空中落弹
        var dropY = bm.y - 70 - 120 * (1 - bk);
        rect(bm.x - 3, dropY - 3, 6, 6, "#3d3036");
        rect(bm.x - 1, dropY - 8, 2, 4, "#ffd166");
        ctx.strokeStyle = rgba("#ffc05a", 0.35); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(bm.x, dropY); ctx.lineTo(bm.x, dropY - 14); ctx.stroke();
      });
      // 悬停时地面落点/阴影提示
      if (t >= 0.55 && t < 0.55 + 1.49) {
        ctx.strokeStyle = rgba(aura, 0.4 + 0.15 * Math.sin(time * 8)); ctx.lineWidth = 2; ctx.setLineDash([4, 5]);
        ctx.beginPath(); ctx.moveTo(cx, by - h * 0.2); ctx.lineTo(cx, gy - 4); ctx.stroke(); ctx.setLineDash([]);
      }
      if (a.hit3) { ctx.strokeStyle = rgba("#fff0c0", 0.65); ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(cx, gy - 2, 48, 13, 0, 0, TAU); ctx.stroke(); }
      ctx.restore();
    } else if (a.id === "cannon") {
      ctx.save();
      if (a.tx != null) {
        var tyC = a.ty;
        ctx.fillStyle = rgba("#ffc05a", 0.1 + 0.12 * Math.sin(time * 9));
        ctx.beginPath(); ctx.ellipse(a.tx, tyC - 2, 46, 12, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba("#ffc05a", 0.85); ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.ellipse(a.tx, tyC - 2, 46, 12, 0, 0, TAU); ctx.stroke();
        ctx.strokeStyle = rgba("#fff0c0", 0.5); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(a.tx, tyC - 2, 22, 6, 0, 0, TAU); ctx.stroke();
        if (t >= 0.7 && t < 1.3) {
          var cp = clamp((t - 0.7) / 0.6, 0, 1);
          ctx.strokeStyle = rgba("#ffc05a", 0.35); ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
          ctx.beginPath();
          for (var cq = 0; cq <= 8; cq++) {
            var qq = cq / 8;
            var qx = a.sx + (a.tx - a.sx) * qq, qy = a.sy + (tyC - 8 - a.sy) * qq - Math.sin(qq * Math.PI) * 46;
            if (cq === 0) ctx.moveTo(qx, qy); else ctx.lineTo(qx, qy);
          }
          ctx.stroke(); ctx.setLineDash([]);
          var bxC = a.sx + (a.tx - a.sx) * cp, byC = a.sy + (tyC - 8 - a.sy) * cp - Math.sin(cp * Math.PI) * 46;
          glow(bxC, byC, 14, "#ffb454", 0.25);
          ctx.fillStyle = "#3d3036"; ctx.beginPath(); ctx.arc(bxC, byC, 7, 0, TAU); ctx.fill();
          ctx.strokeStyle = "#ffc05a"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(bxC, byC, 7, 0, TAU); ctx.stroke();
          rect(bxC - 2, byC - 10, 4, 4, rgba("#ffd166", 0.9));
        }
      }
      ctx.restore();
    } else if (a.id === "overload") {
      ctx.save();
      if (t < 1.0) {
        var ok2 = clamp(t / 1.0, 0, 1);
        var cxo = cx, cyo = gy - h * 0.42;
        ctx.fillStyle = rgba("#ff9c74", 0.06 + 0.22 * ok2);
        ctx.beginPath(); ctx.ellipse(cxo, gy - 8, 84 * (0.4 + 0.6 * ok2), 20 * (0.4 + 0.6 * ok2), 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba("#ffc05a", 0.55 + 0.35 * ok2); ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(cxo, gy - 8, 84 * (0.4 + 0.6 * ok2), 20 * (0.4 + 0.6 * ok2), 0, 0, TAU); ctx.stroke();
        ctx.strokeStyle = rgba("#fff0c0", 0.35 + 0.3 * Math.sin(time * 16)); ctx.lineWidth = 2; ctx.setLineDash([6, 5]);
        ctx.beginPath(); ctx.ellipse(cxo, gy - 8, 84, 20, 0, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        glow(cx, cyo, 16 + 16 * ok2, "#fff0c0", 0.25 + 0.3 * ok2);
        for (var oi2 = 0; oi2 < 6; oi2++) {
          var oa2 = oi2 * TAU / 6 + time * 5;
          rect(cx + Math.cos(oa2) * (20 + 26 * ok2), cyo + Math.sin(oa2) * (14 + 14 * ok2), 3, 3, rgba("#ffe0a0", 0.8));
        }
      } else {
        var bk2 = clamp(1 - (t - 1.0) / 0.45, 0, 1);
        ctx.strokeStyle = rgba("#fff0c0", 0.8 * bk2); ctx.lineWidth = 5;
        ctx.beginPath(); ctx.ellipse(cx, gy - 8, 84 + (1 - bk2) * 16, 20 + (1 - bk2) * 4, 0, 0, TAU); ctx.stroke();
      }
      ctx.restore();
    } else if (a.id === "sweep") {
      ctx.save();
      var gySw = gy;
      if (t < 0.45) {
        var sk = clamp(t / 0.45, 0, 1);
        ctx.fillStyle = rgba("#ffc05a", 0.1 + 0.14 * sk);
        ctx.fillRect(e.facing > 0 ? cx : cx - 92, gySw - h * 0.68, 92, h * 0.68);
        ctx.strokeStyle = rgba("#ffc05a", 0.65 + 0.3 * sk); ctx.lineWidth = 2.6;
        ctx.strokeRect(e.facing > 0 ? cx : cx - 92, gySw - h * 0.68, 92, h * 0.68);
        ctx.save(); ctx.translate(cx + e.facing * 22, by - h * 0.65 - 12 * sk); ctx.rotate(e.facing * (-0.6 - 0.5 * sk));
        rect(-3, -2, 26, 6, "#4b2a22"); rect(22, -10, 16, 20, "#c06a45"); rect(25, -6, 10, 12, "#ffd166");
        ctx.restore();
      } else {
        var shk = clamp((t - 0.45) / 0.3, 0, 1);
        ctx.strokeStyle = rgba("#fff0c0", 0.85 * (1 - shk)); ctx.lineWidth = 6;
        ctx.beginPath(); ctx.arc(cx + e.facing * w * 0.34, by - h * 0.45, 46, e.facing > 0 ? -1.2 : Math.PI - 1.2, e.facing > 0 ? 1.2 : Math.PI + 1.2); ctx.stroke();
        ctx.fillStyle = rgba("#ff9c74", 0.2 * (1 - shk));
        ctx.fillRect(e.facing > 0 ? cx : cx - 92, gySw - h * 0.68, 92, h * 0.68);
      }
      ctx.restore();
    } else if (a.id === "roller") {
      ctx.save();
      var gyR = gy;
      if (t < 0.65) {
        var grk = clamp(t / 0.65, 0, 1);
        var grx = cx + e.facing * (w * 0.42 + 8 + 14 * grk);
        ctx.strokeStyle = rgba("#ffc05a", 0.55 + 0.3 * grk); ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(grx, gyR - 14, 14, 0, TAU); ctx.stroke();
        for (var gsi = 0; gsi < 6; gsi++) {
          var gsa = gsi * TAU / 6 + time * 4;
          rect(grx + Math.cos(gsa) * 18 - 2, gyR - 14 + Math.sin(gsa) * 18 - 2, 4, 4, rgba(aura, 0.75));
        }
        ctx.strokeStyle = rgba("#ffc05a", 0.25 + 0.25 * grk); ctx.lineWidth = 2; ctx.setLineDash([4, 5]);
        ctx.beginPath(); ctx.moveTo(grx, gyR - 14); ctx.lineTo(grx + e.facing * 150, gyR - 14); ctx.stroke(); ctx.setLineDash([]);
      } else {
        for (var rji = 0; rji < 4; rji++) rect(cx + e.facing * (30 + rji * 22), gyR - 4 - (rji % 2) * 4, 4, 2, rgba("#ffcf6b", 0.5));
      }
      ctx.restore();
    }
    if (a.id === "sidecut") {
      ctx.save();
      if (t < 0.75) {
        var ks = clamp(t / 0.75, 0, 1);
        for (var sdi = 0; sdi < 2; sdi++) {
          var sx = sdi ? room.worldW - 14 : 14;
          var dd = sdi ? -1 : 1;
          var sgy = groundOr(room, sx);
          ctx.strokeStyle = rgba("#ffc05a", 0.45 + 0.3 * ks); ctx.lineWidth = 2;
          ctx.setLineDash([9, 7]);
          ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, sgy); ctx.stroke(); ctx.setLineDash([]);
          for (var si = 0; si < 4; si++) {
            var sy2 = sgy - 30 - si * 44;
            if (sy2 < 20) break;
            ctx.beginPath(); ctx.moveTo(sx + dd * 10, sy2 - 6); ctx.lineTo(sx + dd * 2, sy2); ctx.lineTo(sx + dd * 10, sy2 + 6); ctx.stroke();
          }
        }
      } else if (a.lx != null) {
        for (var bi2 = 0; bi2 < 2; bi2++) {
          var bx2 = bi2 ? a.rx : a.lx;
          var bgy = groundOr(room, bx2);
          ctx.globalCompositeOperation = "lighter";
          ctx.fillStyle = rgba("#ffc05a", 0.26); ctx.fillRect(bx2 - 9, 0, 18, bgy);
          ctx.fillStyle = rgba("#fff0c0", 0.55); ctx.fillRect(bx2 - 3, 0, 6, bgy);
          ctx.globalCompositeOperation = "source-over";
          ctx.strokeStyle = rgba("#fff0c0", 0.85); ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(bx2 - 12, bgy - 6); ctx.lineTo(bx2, bgy); ctx.lineTo(bx2 + 12, bgy - 6); ctx.stroke();
        }
        ctx.strokeStyle = rgba("#fff0c0", 0.4 + 0.3 * Math.sin(time * 16)); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(room.worldW / 2, groundOr(room, room.worldW / 2) - 2, 16, 5, 0, 0, TAU); ctx.stroke();
      }
      ctx.restore();
    }
    drawBossNewArtificer(e, time, cx, by, h, w, gy, a);
  }
  function drawBossOrigin(e, time, bio) {
    var room = G.run && G.run.room;
    var cx = Math.round(e.x + e.w / 2), by = Math.round(e.y + e.h), h = e.h, w = e.w, a = e.bossAtk;
    var gy = groundOr(room, cx);
    var p3 = e.phase >= 3, rage = e.phase >= 2;
    var aura = p3 ? "#ff6ad5" : rage ? "#ffd76a" : "#ffe27a";
    var pulse = 0.5 + 0.5 * Math.sin(time * 4);
    e.sprScale = 1.5; e.sprAnim = null; e.sprIdx = 0; e.sprLoop = true; e.sprWind = false;
    e.sprRot = 0; e.sprSqX = 1; e.sprSqY = 1; e.bossAlert = false;
    if (e.stunT <= 0) {
      if (a) {
        var pair = null, wind = 0, dur = 0;
        if (a.id === "laser") { pair = BOSS_SPR.origin.act.beam; wind = 0.72; dur = 1.05; }
        else if (a.id === "collapse") { pair = BOSS_SPR.origin.act.ring; wind = 0.78; dur = 1.25; }
        else if (a.id === "ascend") { pair = BOSS_SPR.origin.act.slam; wind = 0.5; dur = 1.6; }
        else if (a.id === "orbital") { pair = BOSS_SPR.origin.act.volley; wind = 0.6; dur = (e.phase >= 3 ? 12 : 8) * 0.14 + 0.3; }
        else if (a.id === "sweepbeam") { pair = BOSS_SPR.origin.act.charge; wind = 0.55; dur = 0.35; }
        else if (a.id === "orbitguard") { pair = BOSS_SPR.origin.act.ring; wind = 0.7; dur = 2.05; }
        else if (a.id === "mirrorcollapse") { pair = BOSS_SPR.origin.act.slam; wind = 0.7; dur = 1.0; }
        else if (a.id === "skylance") { pair = BOSS_SPR.origin.act.beam; wind = 0.55; dur = 1.3; }
        if (!pair && BOSS_NEW_ANIM.origin[a.id]) { var na = BOSS_NEW_ANIM.origin[a.id]; pair = BOSS_SPR.origin.act[na[0]]; wind = na[1]; dur = na[2]; }
        if (pair) {
          var plan = bossAtkPlan(e, a, pair, wind, dur, false);
          e.sprAnim = plan.anim; e.sprIdx = plan.idx; e.sprLoop = plan.loop; e.sprWind = plan.pre; e.bossAlert = plan.pre;
          if (plan.pre) {
            var k0 = clamp(a.t / wind, 0, 1);
            if (a.id === "collapse") { e.sprSqY = 1 - 0.08 * k0; e.sprSqX = 1 + 0.05 * k0; }
            else if (a.id === "ascend") { e.sprSqY = 1 - 0.1 * k0; e.sprSqX = 1 + 0.06 * k0; }
            else if (a.id === "orbital") { e.sprRot = -0.1 * k0; }
            else if (a.id === "orbitguard") { e.sprSqY = 1 + 0.06 * k0; }
            else if (a.id === "mirrorcollapse") { e.sprSqY = 1 - 0.1 * k0; e.sprSqX = 1 + 0.07 * k0; }
            else if (a.id === "skylance") { e.sprSqY = 1 + 0.05 * k0; }
          } else {
            if (a.id === "ascend") { e.sprSqY = 1.06; e.sprSqX = 0.96; }
            else if (a.id === "sweepbeam") { e.sprRot = 0.18; }
            else if (a.id === "orbitguard") { e.sprSqY = 1.05; }
            else if (a.id === "orbital") { e.sprRot = -0.06; }
          }
        }
      } else { e.sprAnim = "idle"; e.sprIdx = time * 10; }
    }
    /* 保留当前版本星环样式：两圈椭圆星轨，画在图集背后并放大 */
    ctx.save();
    ctx.translate(cx, by - h * 0.55);
    glow(0, 0, w * 0.75, aura, 0.14 + pulse * 0.06);
    for (var ring = 0; ring < 2; ring++) {
      ctx.strokeStyle = rgba(p3 ? "#9e8cff" : "#ffe27a", 0.55 + ring * 0.2);
      ctx.lineWidth = ring ? 4 : 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.56 + ring * 10 + pulse * 2, h * 0.16 + ring * 4, Math.sin(time * 0.7) * 0.3 + ring * 0.8, 0, TAU);
      ctx.stroke();
    }
    for (var si = 0; si < 4 + e.phase; si++) {
      var sa = time * (1.2 + e.phase * 0.3) + si * TAU / (4 + e.phase);
      drawStar4(Math.cos(sa) * (w * 0.56 + 14), Math.sin(sa) * (h * 0.16 + 6), 3, rgba(p3 ? "#ff9be8" : "#fff3c4", 0.85), 1);
    }
    ctx.restore();
    drawBossFx(e, time, cx, by, h, w, aura, rage, p3, a);
    if (!drawEnemySpr(e, time) && !enemySprSet(e)) {
      ctx.save(); ctx.translate(cx, by); ctx.scale(1.25, 1.25); ctx.translate(-cx, -by); drawOrigin(e, time); ctx.restore();
    }
    /* 当前代码化特征：棱晶核心、核心之眼、双翼碎片 */
    ctx.save();
    ctx.translate(cx, by);
    ctx.fillStyle = p3 ? "#ff6ad5" : "#ffe27a";
    ctx.beginPath(); ctx.moveTo(0, -h * 0.64); ctx.lineTo(w * 0.16, -h * 0.48); ctx.lineTo(0, -h * 0.32); ctx.lineTo(-w * 0.16, -h * 0.48); ctx.closePath(); ctx.fill();
    rect(-3, -h * 0.54, 6, h * 0.16, rgba("#ffffff", 0.75));
    rect(-7, -h * 0.72, 14, 7, "#fff8df");
    rect(-3, -h * 0.7, 6, 4, p3 ? "#ff2d9a" : "#7a5cff");
    for (var wi = 0; wi < 3; wi++) {
      var off = w * 0.56 + wi * 9 + Math.sin(time * 3 + wi) * 3;
      rect(-off - 11, -h * 0.62 + wi * 9, 11, 4, rgba(p3 ? "#ff6ad5" : "#ffe27a", 0.85));
      rect(off, -h * 0.62 + wi * 9, 11, 4, rgba(p3 ? "#ff6ad5" : "#ffe27a", 0.85));
    }
    ctx.restore();
    if (!a) return;
    var t = a.t, cy = by - h * 0.55;
    if (a.id === "laser") {
      var k = clamp(t / 0.72, 0, 1), arms = e.phase >= 3 ? 3 : 2;
      ctx.save();
      if (t < 0.72) {
        for (var j = 0; j < arms; j++) {
          var an0 = (e.bossOrbit || 0) + j * Math.PI * 2 / arms;
          ctx.strokeStyle = rgba(aura, 0.7 + 0.25 * k); ctx.lineWidth = 4;
          ctx.beginPath(); ctx.moveTo(cx + Math.cos(an0) * 20, cy + Math.sin(an0) * 20); ctx.lineTo(cx + Math.cos(an0) * (46 + k * 36), cy + Math.sin(an0) * (46 + k * 36)); ctx.stroke();
          ctx.strokeStyle = rgba(aura, 0.4); ctx.lineWidth = 2; ctx.setLineDash([5, 6]);
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(an0) * 240, cy + Math.sin(an0) * 240); ctx.stroke(); ctx.setLineDash([]);
        }
        // 旋转刻度弧
        ctx.strokeStyle = rgba("#fff3c4", 0.55); ctx.lineWidth = 2;
        for (var arcI = 0; arcI < arms; arcI++) {
          var anA = (e.bossOrbit || 0) + arcI * Math.PI * 2 / arms;
          ctx.beginPath(); ctx.arc(cx, cy, 34 + k * 10, anA - 0.25, anA + 0.25); ctx.stroke();
        }
      } else if (a.ang != null) {
        for (var li = 0; li < arms; li++) {
          var an = a.ang + li * Math.PI * 2 / arms;
          ctx.strokeStyle = rgba(li ? "#9e8cff" : "#fff3c4", 0.85); ctx.lineWidth = li ? 3 : 5;
          ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(an) * 250, cy + Math.sin(an) * 250); ctx.stroke();
        }
      }
      ctx.restore();
    } else if (a.id === "collapse") {
      var qc = clamp(t / 0.78, 0, 1);
      ctx.save(); ctx.strokeStyle = rgba("#9e8cff", 0.65 + 0.3 * qc); ctx.lineWidth = 3;
      if (t < 0.78) {
        ctx.beginPath(); ctx.arc(cx, cy, 26 - qc * 16, 0, TAU); ctx.stroke();
        ctx.fillStyle = rgba("#9e8cff", 0.1 + 0.12 * qc);
        ctx.beginPath(); ctx.ellipse(cx, gy - 2, 34 + qc * 18, 9 + qc * 3, 0, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.ellipse(cx, gy - 2, 34 + qc * 18, 9 + qc * 3, 0, 0, TAU); ctx.stroke();
      } else if (a.r != null) {
        ctx.beginPath(); ctx.arc(cx, cy, a.r, 0, TAU); ctx.stroke();
        for (var d = 0; d < 12; d++) { var ang = d * TAU / 12 + time; ctx.strokeStyle = rgba("#ffe27a", 0.6); ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(cx + Math.cos(ang) * (a.r - 6), cy + Math.sin(ang) * (a.r - 6)); ctx.lineTo(cx + Math.cos(ang) * (a.r + 12), cy + Math.sin(ang) * (a.r + 12)); ctx.stroke(); }
      }
      ctx.restore();
    } else if (a.id === "ascend") {
      ctx.save();
      var windA = 0.5, riseA = 0.45, hoverA = 0.3, fallA = 0.55;
      if (t < windA) {
        var kA = clamp(t / windA, 0, 1);
        // 原地升空预警：竖直光柱与脚下光环
        ctx.strokeStyle = rgba(aura, 0.35 + 0.25 * kA); ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
        ctx.beginPath(); ctx.moveTo(cx, gy - 4); ctx.lineTo(cx, Math.max(0, e.y - 30)); ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = rgba(aura, 0.8); ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(cx, gy - 2, 50, 13, 0, 0, TAU); ctx.stroke();
        ctx.fillStyle = rgba(aura, 0.1 + 0.1 * kA);
        ctx.beginPath(); ctx.ellipse(cx, gy - 2, 50, 13, 0, 0, TAU); ctx.fill();
      } else if (t < windA + riseA) {
        var rkA = (t - windA) / riseA;
        ctx.strokeStyle = rgba(aura, 0.55); ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(cx, e.y + e.h); ctx.lineTo(cx, e.y + e.h + 26 + rkA * 20); ctx.stroke();
      } else if (t < windA + riseA + hoverA) {
        // 悬停蓄势：星环外扩脉冲
        ctx.strokeStyle = rgba(aura, 0.6 + 0.25 * Math.sin(time * 16)); ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.ellipse(cx, e.y + e.h * 0.5, w * 0.9, h * 0.28, 0, 0, TAU); ctx.stroke();
      } else if (t < windA + riseA + hoverA + fallA) {
        // 下压本体：垂直光柱与同列地面警示
        var fkA = clamp((t - windA - riseA - hoverA) / fallA, 0, 1);
        ctx.fillStyle = rgba(aura, 0.1 + 0.12 * fkA);
        ctx.fillRect(cx - w * 0.5, e.y, w, gy - e.y + 4);
        ctx.strokeStyle = rgba(aura, 0.75); ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(cx - w * 0.5, e.y); ctx.lineTo(cx - w * 0.5, gy - 2); ctx.moveTo(cx + w * 0.5, e.y); ctx.lineTo(cx + w * 0.5, gy - 2); ctx.stroke();
        ctx.fillStyle = rgba(aura, 0.15 + 0.15 * fkA);
        ctx.beginPath(); ctx.ellipse(cx, gy - 2, 52, 14, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = rgba(aura, 0.85); ctx.lineWidth = 3;
        ctx.beginPath(); ctx.ellipse(cx, gy - 2, 52, 14, 0, 0, TAU); ctx.stroke();
      }
      if (a.hit3) { ctx.strokeStyle = rgba("#fff3c4", 0.65); ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(cx, gy - 2, 56, 15, 0, 0, TAU); ctx.stroke(); }
      ctx.restore();
    } else if (a.id === "orbital") {
      ctx.save();
      var orbK = t < 0.6 ? clamp(t / 0.6, 0, 1) : 1;
      for (var sai = 0; sai < 3; sai++) {
        ctx.strokeStyle = rgba(aura, 0.35 + 0.3 * orbK); ctx.lineWidth = 2.4;
        ctx.beginPath(); ctx.arc(cx, cy, 26 + sai * 12, time * 2.6 + sai * 2.1, time * 2.6 + sai * 2.1 + 1.7); ctx.stroke();
      }
      var ocnt = e.phase >= 3 ? 12 : 8;
      for (var oi3 = 0; oi3 < Math.min(ocnt, 8); oi3++) {
        var oa3 = (a.base || 0) + oi3 * 0.42;
        drawStar4(cx + Math.cos(oa3) * (20 + oi3 * 4), cy + Math.sin(oa3) * (16 + oi3 * 3), 2.6, rgba("#ffe27a", 0.55 + 0.25 * orbK), 0.9);
      }
      ctx.restore();
    } else if (a.id === "sweepbeam") {
      ctx.save();
      var byB = a.beamY != null ? a.beamY : gy - 26;
      if (t < 0.55) {
        var sbk = clamp(t / 0.55, 0, 1);
        ctx.strokeStyle = rgba("#ffe27a", 0.3 + 0.4 * sbk); ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
        ctx.beginPath(); ctx.moveTo(0, byB); ctx.lineTo(room.worldW, byB); ctx.stroke(); ctx.setLineDash([]);
        for (var ebi = 0; ebi < 2; ebi++) {
          var ebx = ebi ? cx : (room.worldW - cx);
          glow(ebx, byB, 14 + 8 * sbk, "#ffe27a", 0.2 + 0.15 * sbk);
        }
      } else {
        var beamK = clamp(1 - (t - 0.55) / 0.35, 0, 1);
        if (beamK > 0) {
          ctx.globalCompositeOperation = "lighter";
          ctx.fillStyle = rgba("#ffe27a", 0.28 * beamK); ctx.fillRect(0, byB - 9, room.worldW, 18);
          ctx.fillStyle = rgba("#fff8d8", 0.6 * beamK); ctx.fillRect(0, byB - 3, room.worldW, 6);
          ctx.globalCompositeOperation = "source-over";
        }
      }
      ctx.restore();
    } else if (a.id === "orbitguard") {
      ctx.save();
      if (t >= 0.7) {
        var okg = clamp((t - 0.7) / 1.8, 0, 1);
        for (var ogi = 0; ogi < 3; ogi++) {
          var oga = (a.ang || 0) + ogi * TAU / 3;
          var ogx = cx + Math.cos(oga) * 54, ogy = cy + Math.sin(oga) * 34;
          glow(ogx, ogy, 14, aura, 0.22);
          drawStar4(ogx, ogy, 6.5 + Math.sin(time * 12 + ogi) * 1.2, rgba(ogi % 2 ? "#fff3c4" : "#ffe27a", 0.92), 1);
          ctx.strokeStyle = rgba(aura, 0.35); ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.arc(ogx, ogy, 10, 0, TAU); ctx.stroke();
        }
        ctx.strokeStyle = rgba(aura, 0.35 + 0.2 * Math.sin(time * 5)); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(cx, cy, 54, 34, 0, 0, TAU); ctx.stroke();
        ctx.strokeStyle = rgba("#fff3c4", 0.55); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(cx, cy, 66, 44, 0, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - okg)); ctx.stroke();
      } else {
        var wk3 = clamp(t / 0.7, 0, 1);
        for (var ogj = 0; ogj < 3; ogj++) {
          var oga2 = ogj * TAU / 3 + time * 6;
          drawStar4(cx + Math.cos(oga2) * (30 + wk3 * 14), cy + Math.sin(oga2) * (20 + wk3 * 10), 4.5, rgba(aura, 0.6 + 0.3 * wk3), 0.9);
        }
        ctx.strokeStyle = rgba(aura, 0.4 + 0.3 * wk3); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.ellipse(cx, cy, 54, 34, 0, 0, TAU); ctx.stroke();
      }
      ctx.restore();
    } else if (a.id === "mirrorcollapse") {
      ctx.save();
      if (a.init) {
        var mcx = a.cx, mcy = a.cy;
        if (t < 0.7) {
          var mk3 = clamp(t / 0.7, 0, 1);
          ctx.strokeStyle = rgba(aura, 0.5 + 0.3 * mk3); ctx.lineWidth = 2.6;
          ctx.beginPath(); ctx.arc(mcx, mcy, 30 - 18 * mk3, 0, TAU); ctx.stroke();
          ctx.fillStyle = rgba(aura, 0.08 + 0.12 * mk3);
          ctx.beginPath(); ctx.ellipse(mcx, groundOr(room, mcx) - 4, 34 + 14 * mk3, 9 + 3 * mk3, 0, 0, TAU); ctx.fill();
          ctx.strokeStyle = rgba(aura, 0.65); ctx.lineWidth = 2.4;
          ctx.beginPath(); ctx.ellipse(mcx, groundOr(room, mcx) - 4, 34 + 14 * mk3, 9 + 3 * mk3, 0, 0, TAU); ctx.stroke();
          ctx.strokeStyle = rgba("#fff3c4", 0.5 + 0.3 * mk3); ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(mcx - 26, mcy); ctx.lineTo(mcx + 26, mcy); ctx.moveTo(mcx, mcy - 22); ctx.lineTo(mcx, mcy + 22); ctx.stroke();
        } else if (a.r != null) {
          ctx.strokeStyle = rgba(aura, 0.8); ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(mcx, mcy, a.r, 0, TAU); ctx.stroke();
          for (var md = 0; md < 10; md++) {
            var mda = md * TAU / 10 + time * 1.5;
            ctx.strokeStyle = rgba("#ffe27a", 0.55); ctx.lineWidth = 2;
            ctx.beginPath(); ctx.moveTo(mcx + Math.cos(mda) * (a.r - 5), mcy + Math.sin(mda) * (a.r - 5)); ctx.lineTo(mcx + Math.cos(mda) * (a.r + 9), mcy + Math.sin(mda) * (a.r + 9)); ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
    if (a.id === "skylance") {
      ctx.save();
      for (var li2 = 0; li2 < 3; li2++) {
        var stT = 0.55 + li2 * 0.42, hitT = stT + 0.28;
        if (a["k" + li2] && t >= stT) {
          var kx2 = a["kx" + li2];
          var kgy = groundOr(room, kx2);
          if (t < hitT) {
            var wk2 = clamp((t - stT) / 0.28, 0, 1);
            ctx.fillStyle = rgba("#ffe27a", 0.08 + 0.14 * wk2);
            ctx.fillRect(kx2 - 13, 0, 26, kgy);
            ctx.strokeStyle = rgba("#fff3c4", 0.5 + 0.35 * wk2); ctx.lineWidth = 2;
            ctx.strokeRect(kx2 - 13, 0, 26, kgy);
            drawStar4(kx2, kgy - 8, 4 + wk2 * 2, rgba("#fff3c4", 0.75), 0.9);
          } else if (t < hitT + 0.18) {
            var bk2 = 1 - (t - hitT) / 0.18;
            ctx.globalCompositeOperation = "lighter";
            ctx.fillStyle = rgba("#fff3c4", 0.5 * bk2); ctx.fillRect(kx2 - 11, 0, 22, kgy);
            ctx.fillStyle = rgba("#ffffff", 0.75 * bk2); ctx.fillRect(kx2 - 3, 0, 6, kgy);
            ctx.globalCompositeOperation = "source-over";
          }
        }
      }
      ctx.restore();
    }
    drawBossNewOrigin(e, time, cx, by, h, w, gy, a);
  }
  BOSS_DRAW.warden = drawBossWarden;
  BOSS_DRAW.oracle = drawBossOracle;
  BOSS_DRAW.mother = drawBossMother;
  BOSS_DRAW.artificer = drawBossArtificer;
  BOSS_DRAW.origin = drawBossOrigin;
  function drawBoss(e, time, bio) {
    var fn = BOSS_DRAW[e.variant] || drawBossWarden;
    fn(e, time, bio);
    /* 起手式提示：只保留感叹号（不显示招式名） */
    if (e.bossAlert) {
      var acx = Math.round(e.x + e.w / 2);
      var acy = Math.max(16, Math.round(e.y - 34 + Math.sin(time * 18) * 2));
      glow(acx, acy, 13, "#ff5d8a", 0.22);
      drawLabel("!", acx, acy, "#fff3f3", 16);
    }
  }

  function drawArtificer(e, time) {
    var cx = Math.round(e.x + e.w / 2);
    var by = Math.round(e.y + e.h);
    var wind = e.mode === "volley_wind" || e.mode === "ring_wind" || e.mode === "slam_wind" || e.mode === "beam_wind";
    var rage = e.phase >= 2;
    ctx.save();
    ctx.translate(cx, by);
    if (e.facing < 0) ctx.scale(-1, 1);
    glow(0, -24, 30, rage ? "#ff7a6b" : "#ffc05a", 0.12 + (wind ? 0.08 : 0));
    // 熔炉躯干与齿轮
    rect(-13, -30, 26, 24, "#5a2d25");
    rect(-10, -34, 20, 7, "#8a4632");
    rect(-7, -22, 14, 11, rgba("#ffc05a", 0.7 + 0.2 * Math.sin(time * 7)));
    rect(-3, -20, 6, 7, "#fff5cf");
    rect(-16, -20, 5, 12, "#3f2420");
    rect(11, -20, 5, 12, "#3f2420");
    rect(-9, -6, 7, 6, "#2b1818");
    rect(2, -6, 7, 6, "#2b1818");
    // 大臂与铸锤
    var swing = wind ? Math.sin(time * 15) * 0.3 : 0;
    ctx.save();
    ctx.translate(15, -26);
    ctx.rotate(0.5 + swing);
    rect(-2, -2, 17, 5, "#4b2a22");
    rect(14, -8, 9, 17, "#c06a45");
    rect(16, -5, 5, 10, rage ? "#ff6a5a" : "#ffd166");
    rect(19, 5, 12, 3, "#e9d8c0");
    ctx.restore();
    // 背后烟囱与火星
    rect(-25, -42, 6, 16, "#3a2420");
    rect(-27, -45, 10, 4, "#6b3b30");
    for (var i = 0; i < 5; i++) {
      var sp = mod(time * 22 + i * 9, 24);
      rect(-24 + Math.sin(time * 3 + i) * 5, -46 - sp, 2, 2, rgba("#ffcf6b", 0.8 - sp / 34));
    }
    // 头部目镜
    rect(8, -38, 11, 9, "#3a2420");
    rect(11, -36, 6, 4, rage ? "#ff5d5d" : "#ffe27a");
    rect(13, -35, 2, 2, "#fff8df");
    ctx.restore();
    if (rage) glow(cx, by - 26, 32, "#ff5d5d", 0.06);
  }

  function drawOrigin(e, time) {
    var cx = Math.round(e.x + e.w / 2);
    var by = Math.round(e.y + e.h);
    var p3 = e.phase >= 3;
    var wind = e.mode === "volley_wind" || e.mode === "ring_wind" || e.mode === "slam_wind" || e.mode === "beam_wind";
    ctx.save();
    ctx.translate(cx, by);
    if (e.facing < 0) ctx.scale(-1, 1);
    var pulse = 0.5 + 0.5 * Math.sin(time * 4);
    glow(0, -28, 36, p3 ? "#ff6ad5" : "#ffe27a", 0.14 + pulse * 0.06 + (wind ? 0.08 : 0));
    // 环状星轨
    ctx.save();
    ctx.translate(0, -28);
    for (var ring = 0; ring < 2; ring++) {
      ctx.strokeStyle = rgba(p3 ? "#9e8cff" : "#ffe27a", 0.45 + ring * 0.15);
      ctx.lineWidth = ring ? 3 : 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 22 + ring * 8 + pulse * 2, 9 + ring * 3, Math.sin(time * 0.7) * 0.3 + ring * 0.8, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
    // 棱晶主体
    ctx.fillStyle = p3 ? "#4c2d7a" : "#2d3a78";
    ctx.beginPath();
    ctx.moveTo(0, -44); ctx.lineTo(16, -24); ctx.lineTo(11, -4); ctx.lineTo(-11, -4); ctx.lineTo(-16, -24); ctx.closePath(); ctx.fill();
    ctx.fillStyle = p3 ? "#ff6ad5" : "#ffe27a";
    ctx.beginPath(); ctx.moveTo(0, -38); ctx.lineTo(8, -24); ctx.lineTo(0, -9); ctx.lineTo(-8, -24); ctx.closePath(); ctx.fill();
    rect(-2, -27, 4, 11, rgba("#ffffff", 0.7));
    // 核心之眼
    rect(-5, -36, 10, 5, "#fff8df");
    rect(-2, -35, 4, 3, p3 ? "#ff2d9a" : "#7a5cff");
    // 双翼碎片
    for (var w = 0; w < 3; w++) {
      var off = 20 + w * 9 + Math.sin(time * 3 + w) * 3;
      rect(-off - 8, -30 + w * 7, 8, 3, rgba(p3 ? "#ff6ad5" : "#ffe27a", 0.75));
      rect(off, -30 + w * 7, 8, 3, rgba(p3 ? "#ff6ad5" : "#ffe27a", 0.75));
    }
    // 底部触须
    for (var t = 0; t < 4; t++) {
      rect(-12 + t * 7, -5, 3, 5 + Math.sin(time * 5 + t) * 2, rgba("#8d7dff", 0.7));
    }
    ctx.restore();
    if (p3) glow(cx, by - 28, 42, "#ff5d9e", 0.05 + pulse * 0.03);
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

  function drawBeams(room, time) {
    if (!room.beams || !room.beams.length) return;
    room.beams.forEach(function (b) {
      var a = clamp(b.life / (b.maxLife || 0.4), 0, 1);
      var col = b.color || "#ffe46b";
      ctx.save();
      ctx.globalAlpha = 0.28 + a * 0.7;
      ctx.strokeStyle = col;
      ctx.lineWidth = (b.width || 3) + 4;
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(1, (b.width || 3) - 1);
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
      if (b.enemy) {
        var minX = Math.min(b.x1, b.x2);
        var maxX = Math.max(b.x1, b.x2);
        rect(minX, b.y1 - 1, maxX - minX, 2, rgba(col, 0.5));
      }
      ctx.restore();
    });
  }

  function drawProjectiles(room, time) {
    G.run.projectiles.forEach(function (pr) {
      if (pr.x < VIEW_X0 - 70 || pr.x > VIEW_X1 + 70) return;
      if (pr.kind === "spr") {
        if (SPR && SPR.proj && SPR_STATE.proj !== 2) loadSpriteSet("proj");
        var pa = SPR && SPR.proj && SPR.proj.anims[pr.spr];
        var pi = pa ? clamp(Math.floor(pr.spin ? pr.spin * 2 : 0), 0, pa.length / 7 - 1) * 7 : 0;
        var pimg = pa && SPR_IMG.proj && SPR_IMG.proj[pa[pi]];
        if (pa && pimg && pimg.complete && pimg.naturalWidth) {
          var pw = pa[pi + 3], ph = pa[pi + 4];
          ctx.save();
          ctx.translate(Math.round(pr.x), Math.round(pr.y));
          if (pr.spin) ctx.rotate(pr.spin * 2.2);
          else {
            var ang = Math.atan2(pr.vy, pr.vx);
            ctx.rotate(ang);
            if (Math.cos(ang) < 0) ctx.scale(1, -1);
          }
          ctx.drawImage(pimg, pa[pi + 1], pa[pi + 2], pw, ph, -pw / 2, -ph / 2, pw, ph);
          ctx.restore();
        }
        return;
      }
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
        var orbEnemy = pr.friendly !== true;
        if (orbEnemy) {
          // 敌方弹幕：拖尾光带 + 残影 + 脉动外环，提高弹幕可读性与华丽度
          for (var ti = 1; ti <= 3; ti++) {
            glow(pr.x - (pr.vx || 0) * 0.03 * ti, pr.y - (pr.vy || 0) * 0.03 * ti, Math.max(2, r + 4 - ti), pr.color, 0.12 - ti * 0.025);
          }
          ctx.strokeStyle = rgba(pr.color, 0.35); ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(pr.x, pr.y); ctx.lineTo(pr.x - (pr.vx || 0) * 0.07, pr.y - (pr.vy || 0) * 0.07); ctx.stroke();
        }
        glow(pr.x, pr.y, r + (orbEnemy ? 8 : 5) + Math.sin(time * 18 + pr.x) * 1.5, pr.color, 0.2);
        rect(pr.x - r, pr.y - r, r * 2, r * 2, rgba(pr.color, 0.92));
        rect(pr.x - Math.max(1, r - 2), pr.y - Math.max(1, r - 2), 2, 2, "#ffffff");
        if (orbEnemy) {
          ctx.strokeStyle = rgba(pr.color, 0.5); ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.arc(pr.x, pr.y, r + 3 + Math.sin(time * 14 + pr.y) * 1.2, 0, TAU); ctx.stroke();
        }
      } else if (pr.kind === "shield") {
        var shd = pr.vx >= 0 ? 1 : -1;
        ctx.save();
        ctx.translate(pr.x, pr.y);
        ctx.rotate((pr.spin || 0) * 3 * shd);
        glow(0, 0, 18, pr.color, 0.18);
        ctx.fillStyle = "rgba(30,24,12,.85)";
        ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill();
        ctx.strokeStyle = pr.color; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, 12, 0, TAU); ctx.stroke();
        ctx.strokeStyle = "#fff6cc"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.stroke();
        for (var sb = 0; sb < 4; sb++) {
          var sba = sb * TAU / 4 + 0.4;
          rect(Math.cos(sba) * 10 - 1.5, Math.sin(sba) * 10 - 1.5, 3, 3, pr.color);
        }
        ctx.restore();
        rect(pr.x - shd * 16, pr.y - 1, 16, 2, rgba(pr.color, 0.35));
      } else if (pr.kind === "gear") {
        var gdir = pr.vx >= 0 ? 1 : -1;
        ctx.save();
        ctx.translate(pr.x, pr.y);
        ctx.rotate(time * 9 * gdir);
        glow(0, 0, 22, pr.color, 0.16);
        ctx.fillStyle = "#3a2a20";
        ctx.beginPath(); ctx.arc(0, 0, 14, 0, TAU); ctx.fill();
        ctx.strokeStyle = pr.color; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, 14, 0, TAU); ctx.stroke();
        for (var gi2 = 0; gi2 < 8; gi2++) {
          var ga2 = gi2 * TAU / 8;
          rect(Math.cos(ga2) * 16 - 2.5, Math.sin(ga2) * 16 - 2.5, 5, 5, "#ffcf6b");
        }
        ctx.fillStyle = "#ffd166"; ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
        ctx.restore();
        rect(pr.x - gdir * 16, pr.y + 12, 5, 2, rgba("#ffd166", 0.7));
        rect(pr.x - gdir * 22, pr.y + 9, 4, 2, rgba("#ff9c74", 0.5));
      } else if (pr.kind === "bolt") {
        var bdir = pr.vx >= 0 ? 1 : -1;
        rect(pr.x - 4 * bdir, pr.y - 1, 8, 2, "#e9f3ef");
        rect(pr.x + 2 * bdir, pr.y - 1, 3, 2, pr.color);
      } else if (pr.kind === "iceShard") {
        glow(pr.x, pr.y, 5, pr.color, 0.18);
        rect(pr.x - 2, pr.y - 2, 4, 4, pr.color);
        rect(pr.x - 1, pr.y - 3, 2, 6, "#e8fbff");
      } else if (pr.kind === "iceLance") {
        var idir = pr.vx >= 0 ? 1 : -1;
        rect(pr.x - 10 * idir, pr.y - 1, 20, 2, rgba(pr.color, 0.5));
        rect(pr.x - 4 * idir, pr.y - 2, 9, 4, pr.color);
        rect(pr.x + 4 * idir, pr.y - 1, 5, 2, "#ffffff");
      } else if (pr.kind === "bomb") {
        glow(pr.x, pr.y, 7, "#ffb454", 0.15);
        rect(pr.x - 3, pr.y - 3, 6, 6, "#3d3036");
        rect(pr.x - 2, pr.y - 2, 2, 2, "#6b5a63");
        rect(pr.x + 1, pr.y - 5, 2, 2, pr.color);
        if (pr.life > 0.2) rect(pr.x + 2, pr.y - 7 - Math.sin(time * 30) * 1.5, 2, 2, "#ffd166");
      } else if (pr.kind === "chakram") {
        ctx.save();
        ctx.translate(pr.x, pr.y);
        ctx.rotate((pr.spin || 0) * 2.2);
        ctx.strokeStyle = pr.color;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.stroke();
        for (var ch = 0; ch < 3; ch++) {
          var cha = ch / 3 * TAU;
          line(0, 0, Math.cos(cha) * 8, Math.sin(cha) * 8, "#e9f3ef", 1);
        }
        ctx.restore();
      } else if (pr.kind === "bee") {
        rect(pr.x - 2, pr.y - 1, 4, 3, "#ffd166");
        rect(pr.x - 1, pr.y - 2, 2, 1, "#3f3420");
        rect(pr.x + 1, pr.y - 1, 1, 1, "#3f3420");
        var wing = Math.sin(time * 40 + pr.x) > 0 ? -2 : 0;
        rect(pr.x - 2, pr.y + wing, 4, 1, rgba("#ffffff", 0.55));
      } else if (pr.kind === "spark") {
        var sdir = pr.vx >= 0 ? 1 : -1;
        rect(pr.x - 5 * sdir, pr.y - 1, 10, 1, rgba(pr.color, 0.7));
        rect(pr.x - 1, pr.y - 1, 4, 2, pr.color);
        rect(pr.x, pr.y - 2, 2, 4, "#fff6cc");
      } else if (pr.kind === "spore") {
        glow(pr.x, pr.y, 5, pr.color, 0.15);
        rect(pr.x - 2, pr.y - 2, 4, 4, pr.color);
        rect(pr.x - 1, pr.y - 3, 2, 6, rgba(pr.color, 0.55));
      } else if (pr.kind === "wave") {
        var wdir = pr.vx >= 0 ? 1 : -1;
        ctx.save();
        ctx.translate(pr.x, pr.y);
        ctx.scale(wdir, 1);
        ctx.strokeStyle = rgba(pr.color, 0.8);
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(-4, 0, 10, -1.2, 1.2); ctx.stroke();
        ctx.strokeStyle = rgba("#ffffff", 0.55);
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(-2, 0, 7, -1.0, 1.0); ctx.stroke();
        ctx.restore();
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
      if (p.x < VIEW_X0 - 8 || p.x > VIEW_X1 + 8) continue;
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
      if (f.x < VIEW_X0 - 60 || f.x > VIEW_X1 + 60) continue;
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
    if (!CELL_VIEW.bw) resizeCellCanvas();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, CELL_VIEW.bw || dom.canvas.width, CELL_VIEW.bh || dom.canvas.height);
    ctx.setTransform(CELL_VIEW.scale, 0, 0, CELL_VIEW.scale, CELL_VIEW.ox, CELL_VIEW.oy);
    if (!G.run || !G.run.room) {
      drawBackdrop(time);
      return;
    }
    var run = G.run;
    var room = run.room;
    var bio = BIOMES[room.biome];
    var cam = clamp(camera.x, 0, Math.max(0, room.worldW - W));
    VIEW_X0 = cam - 40;
    VIEW_X1 = cam + W + 40;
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
    drawGroundDressing(room, time);
    drawHazard(room, time);
    drawProps(room, time);
    if (room.stations) room.stations.forEach(function (st) { drawStation(st, time); });
    room.portals.forEach(function (pt, i) { drawPortal(pt, room, time, i); });
    drawPickups(room);
    for (var _ei = 0; _ei < room.enemies.length; _ei++) { var _e = room.enemies[_ei]; if (_e.type !== 'boss' && (_e.x + _e.w < VIEW_X0 - 60 || _e.x > VIEW_X1 + 60)) continue; drawEnemy(_e, time); }
    if (G.cheat && DEV.showBoxes) {
      ctx.save();
      ctx.lineWidth = 1;
      ctx.strokeStyle = "rgba(255,80,80,0.9)";
      room.enemies.forEach(function (e) { if (!e.dead) ctx.strokeRect(e.x - cam + 0.5, e.y + 0.5, e.w, e.h); });
      ctx.strokeStyle = "rgba(80,255,160,0.9)";
      ctx.strokeRect(player.x - cam + 0.5, player.y + 0.5, player.w, player.h);
      ctx.restore();
    }
    if (G.cheat && DEV.showStats) {
      drawLabel("FPS " + Math.round(DEV.fps) + " · 敌人 " + room.enemies.length + " · 弹道 " + run.projectiles.length + " · 流速 ×" + DEV.timeScale, cam + 6, 12, "#9beeff", 7);
    }
    drawSpritePlayer(player, time);
    drawSprFx(room);
    drawBeams(room, time);
    drawProjectiles(room, time);
    drawBossMarks(room, time);
    drawEnemyZones(room, time);
    drawAllyZones(room, time);
    drawSecret(room);
    drawBolts(room, time);
    drawSkillFx(room);
    drawFloaters(room);
    drawParticles(room);
    drawForegroundFx(room, time);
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
    if (run.stage < 1) setText(dom.stageChip, run.roomType === "training" ? "训练房" : "回廊大厅");
    else setText(dom.stageChip, world.short + " " + ((run.stage - 1) % 5 + 1) + "/5 · " + STAGES[run.stage - 1].name);
    setText(dom.timer, fmtTime(run.time));
    setText(dom.gold, "◆ " + run.gold);
    setText(dom.cells, "✦ " + run.cells);
    setText(dom.kills, "击杀 " + run.kills);
    var hudMainKey = (p.offhandActive && p.offhandActive.main) ? p.offhandActive.main : run.weapon;
    setText(dom.weapon, WEAPONS[hudMainKey].name);
    setText(dom.weaponHint, keyLabel(G.binds.swap && G.binds.swap[0]) + " 切换");
    if (dom.weapon2) setText(dom.weapon2, run.weapon2 ? "副：" + WEAPONS[run.weapon2].name : "副手：未装备");
    if (dom.offhandHint) setText(dom.offhandHint, keyLabel(G.binds.offhand && G.binds.offhand[0]) + " 副手");
    var sidA = skillSlotId(0), sidB = skillSlotId(1);
    if (dom.skillName) setText(dom.skillName, SKILL_SHORT[sidA]);
    if (dom.novaName) setText(dom.novaName, SKILL_SHORT[sidB]);
    var cdA = sidA === "nova" ? (p.novaCd || 0) : p.skillCd;
    var maxCdA = sidA === "nova" ? novaCooldown() : skillCooldown(run);
    var ratio = clamp(cdA / maxCdA, 0, 1);
    dom.skillBar.style.width = ((1 - ratio) * 100).toFixed(1) + "%";
    dom.skillBar.classList.toggle("is-ready", cdA <= 0);
    setText(dom.skillText, cdA <= 0 ? "就绪" : cdA.toFixed(1) + "s");
    var parryRatio = clamp(p.parryCd / parryCooldown(), 0, 1);
    dom.parryBar.style.width = ((1 - parryRatio) * 100).toFixed(1) + "%";
    dom.parryBar.classList.toggle("is-ready", p.parryCd <= 0);
    setText(dom.parryText, p.parryT > 0 ? "招架!" : p.parryCd <= 0 ? "就绪" : p.parryCd.toFixed(1) + "s");
    var cdB = sidB === "nova" ? (p.novaCd || 0) : p.skillCd;
    var maxCdB = sidB === "nova" ? novaCooldown() : skillCooldown(run);
    if (dom.novaBar) dom.novaBar.style.width = Math.round((1 - clamp(cdB / maxCdB, 0, 1)) * 100) + "%";
    if (dom.novaBar) dom.novaBar.classList.toggle("is-ready", cdB <= 0);
    if (dom.novaText) setText(dom.novaText, cdB <= 0 ? "就绪" : cdB.toFixed(1) + "s");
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
      dom.bossBar.classList.toggle("is-rage", boss.phase >= 2);
    } else {
      dom.boss.hidden = true;
    }
  }

  /* ---------- 输入 ---------- */

  var BUFFER_ACTIONS = { jump: true, attack: true, roll: true, skill: true, nova: true, offhand: true, flask: true, interact: true, parry: true, swap: true };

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
    if (e.code === "F2") {
      e.preventDefault();
      if (G.overlay === "dev") closePanel();
      else openDevPanel();
      return;
    }
    if (G.overlay === "swap") {
      if (e.code === "Escape" || e.code === "KeyP" || e.code === "KeyC") {
        e.preventDefault();
        closeSwap();
        return;
      }
      if (e.code === "ArrowLeft") { e.preventDefault(); moveCapsuleFocus("left"); return; }
      if (e.code === "ArrowRight") { e.preventDefault(); moveCapsuleFocus("right"); return; }
      if (e.code === "ArrowUp") { e.preventDefault(); moveCapsuleFocus("up"); return; }
      if (e.code === "ArrowDown") { e.preventDefault(); moveCapsuleFocus("down"); return; }
      if (e.code === "Enter" || e.code === "NumpadEnter" || e.code === "Space") { e.preventDefault(); confirmCapsuleFocus(); return; }
      if (e.code === "Tab") { e.preventDefault(); toggleCapsuleSlot(); return; }
      return;
    }
    if (G.overlay === "help") {
      if (e.code === "Escape" || e.code === "KeyP") {
        e.preventDefault();
        closeHelp();
      }
      return;
    }
    if (e.code === "Escape" && fsFallbackOn() && G.state === "playing") { e.preventDefault(); setFsFallback(false); return; }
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
    if (action === "attack" || action === "offhand") {
      var keyHand = action === "attack" ? "main" : "offhand";
      if (handHasShield(keyHand)) {
        if (!e.repeat) shieldGestureDown(keyHand, keyHand);
        return;
      }
    }
    if (action === "parry") {
      if (!e.repeat) shieldGestureDown("key", pickShieldHand(false));
      return;
    }
    keys[action] = true;
    if (!e.repeat && BUFFER_ACTIONS[action]) queueAction(action);
  }

  function onKeyUp(e) {
    var action = actionForCode(e.code);
    if (!action) return;
    if (action === "attack" || action === "offhand") {
      var keyHandUp = action === "attack" ? "main" : "offhand";
      if (shieldPress[keyHandUp]) {
        shieldGestureUp(keyHandUp);
        if (G.state === "playing") e.preventDefault();
        return;
      }
    }
    if (action === "parry") {
      shieldGestureUp("key");
      if (G.state === "playing") e.preventDefault();
      return;
    }
    if (keys[action]) {
      keys[action] = false;
      if (G.state === "playing") e.preventDefault();
    }
  }

  var sceneTransTimer = 0;
  var sceneTransEl = null;
  // 场景切换过场：只播放视觉叠层，不延迟状态切换、不拦截输入；重复触发只重置计时
  function playSceneTransition(kind) {
    if (!sceneTransEl) sceneTransEl = document.querySelector("[data-cells-transition]");
    if (!sceneTransEl) return;
    sceneTransEl.setAttribute("data-kind", kind || "room");
    sceneTransEl.classList.remove("is-on");
    void sceneTransEl.offsetWidth;
    sceneTransEl.classList.add("is-on");
    window.clearTimeout(sceneTransTimer);
    sceneTransTimer = window.setTimeout(function () {
      if (sceneTransEl) sceneTransEl.classList.remove("is-on");
    }, 460);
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
      var action = t.closest("[data-cells-action]");
      if (action) {
        if (action.tagName === "A") ev.preventDefault();
        var act = action.getAttribute("data-cells-action");
        if (act === "start") { sfx("ui"); beginRun(G.selected); }
        else if (act === "layout") { if (window.HNYZ_PAD) window.HNYZ_PAD.toggle(); else addToast("触控布局模块未加载"); }
        else if (act === "research") openMeta();
        else if (act === "close-meta") closeMeta();
        else if (act === "swap") openSwap();
        else if (act === "nova") queueAction("nova");
        else if (act === "offhand") {
          if (handHasShield("offhand")) { shieldGestureDown("offhand", "offhand"); shieldGestureUp("offhand"); }
          else queueAction("offhand");
        }
        else if (act === "rotate") toggleLandscape();
        else if (act === "stick-mode") toggleStickMode();
        else if (act === "close-swap") closeSwap();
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
        else if (act === "close-diff" || act === "close-save" || act === "close-training" || act === "close-dev") closePanel();
        else if (act === "dev-panel") openDevPanel();
        else if (act === "dev-reset") devResetAll();
        else if (act === "dev-goto") devTool("goto", { stage: Number(devPick("[data-dev-stage]", "value")) || 1, type: devPick("[data-dev-type]", "value") || "combat" });
        else if (act === "dev-spawn-enemy") devTool("spawn-enemy", devPick("[data-dev-enemy]", "value"));
        else if (act === "dev-spawn-boss") devTool("spawn-boss", devPick("[data-dev-boss]", "value"));
        else if (act === "dev-gold") devTool("gold");
        else if (act === "dev-cells") devTool("cells");
        else if (act === "dev-heal") devTool("heal");
        else if (act === "dev-flasks") devTool("flasks");
        else if (act === "dev-scroll") devTool("scroll");
        else if (act === "dev-clear") devTool("clear");
        else if (act === "dev-phase") devTool("phase", Number(action.getAttribute("data-dev-phase")) || 1);
        else if (act === "save-export") { if (window.HNYZ_SAVE) setText($("[data-cells-save-status]"), "已导出 " + window.HNYZ_SAVE.download() + " 个游戏的存档"); }
        else if (act === "save-import") { if (window.HNYZ_SAVE) window.HNYZ_SAVE.pickAndImport($("[data-cells-save-status]")); }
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
      var devSpeed = t.closest("[data-dev-speed]");
      if (devSpeed) { if (G.cheat) { DEV.timeScale = Number(devSpeed.getAttribute("data-dev-speed")) || 1; renderDevTools(); } return; }
      var diffPick = t.closest("[data-cells-diff-pick]");
      if (diffPick) { chooseDifficulty(Number(diffPick.getAttribute("data-cells-diff-pick"))); return; }
      var trainPick = t.closest("[data-cells-train-pick]");
      if (trainPick) { var tv = trainPick.getAttribute("data-cells-train-pick").split(":"); startDuel(tv[0], tv[1]); return; }
      var swapPick = t.closest("[data-cells-swap-pick]");
      if (swapPick) { chooseSwapWeapon(swapPick.getAttribute("data-cells-swap-pick"), swapPick.getAttribute("data-capsule-slot") || "main"); return; }
      var skillPick = t.closest("[data-cells-skill-pick]");
      if (skillPick) { chooseSkillSlot(Number(skillPick.getAttribute("data-skill-slot")) || 0, skillPick.getAttribute("data-cells-skill-pick")); return; }
      var scroll = t.closest("[data-cells-scroll]");
      if (scroll) { chooseScroll(scroll.getAttribute("data-cells-scroll")); return; }
      var buy = t.closest("[data-cells-buy]");
      if (buy) { buyOffer(buy.getAttribute("data-cells-buy")); return; }
      var up = t.closest("[data-cells-upgrade]");
      if (up) { buyUpgrade(up.getAttribute("data-cells-upgrade")); return; }
    });
    document.addEventListener("change", function (ev) {
      var t0 = ev.target;
      if (t0 && t0.matches && t0.matches("[data-dev-idx]")) {
        var ok = devSet(Number(t0.getAttribute("data-dev-idx")), parseFloat(t0.value));
        if (!ok) { addToast("只有开发者模式开启时才能改数值"); sfx("deny"); }
        else if (G.overlay === "dev") renderDevTools();
        return;
      }
      if (t0 && t0.matches && t0.matches("[data-dev-flag]")) {
        var fk = t0.getAttribute("data-dev-flag");
        if (G.cheat && fk in DEV) DEV[fk] = !!t0.checked;
        else t0.checked = false;
        return;
      }
      var sel = ev.target;
      if (!sel || !sel.matches || !sel.matches("[data-cells-touch-bind]")) return;
      setTouchSlot(sel.getAttribute("data-cells-touch-bind"), sel.value);
      renderSettings();
      sfx("ui");
    });

    if (dom.swapList) {
      dom.swapList.addEventListener("mouseover", function (ev) {
        var b = ev.target && ev.target.closest ? ev.target.closest(".cells-capsule[data-capsule-slot]") : null;
        if (!b) return;
        capsuleFocus.slot = b.getAttribute("data-capsule-slot") || "main";
        capsuleFocus.row = +b.getAttribute("data-capsule-row");
        capsuleFocus.col = +b.getAttribute("data-capsule-col");
        capsulePaintFocus(false);
      });
      /* 鼠标滚轮：只移动焦点并更新预览，不切换武器；纵向为主（下=下一枚/行尾跨行，上=上一枚/行首跨行），横向滚轮沿当前行左右移动 */
      var wheelGate = 0;
      dom.swapList.addEventListener("wheel", function (ev) {
        if (G.overlay !== "swap") return;
        ev.preventDefault();
        var dy = ev.deltaY || 0, dx = ev.deltaX || 0;
        var unit = ev.deltaMode === 1 ? 16 : (ev.deltaMode === 2 ? 100 : 1);
        var now = (window.performance && performance.now) ? performance.now() : Date.now();
        if (Math.abs(dx) > Math.abs(dy)) {
          if (now - wheelGate < 80) return;
          wheelGate = now;
          moveCapsuleFocus(dx > 0 ? "right" : "left");
          return;
        }
        if (!dy) return;
        var acc = (G.capsuleWheelAcc || 0) + (dy > 0 ? 1 : -1) * Math.abs(dy) * unit;
        acc = Math.max(-120, Math.min(120, acc));
        G.capsuleWheelAcc = acc;
        if (Math.abs(acc) < 32 || now - wheelGate < 55) return;
        wheelGate = now;
        var step = acc > 0 ? 1 : -1;
        G.capsuleWheelAcc = acc - step * 32;
        moveCapsuleFocusFlat(step);
      }, { passive: false });
    }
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
      fullBtn.addEventListener("click", function () { toggleFullscreen(); });
      document.addEventListener("fullscreenchange", function () { if (fsElement()) fsSeen = true; updateFullscreenButton(); landscapeFromFsChange(); });
      document.addEventListener("webkitfullscreenchange", function () { if (fsElement()) fsSeen = true; updateFullscreenButton(); landscapeFromFsChange(); });
    }
    if (dom.pauseBtn) {
      dom.pauseBtn.addEventListener("click", function () {
        if (G.state === "playing") pauseGame();
        else if (G.state === "paused") resumeGame();
      });
    }
    $$("[data-cells-slot], [data-cells-touch='flask']").forEach(function (btn) {
      var shieldHandFor = function (act) { return act === "attack" ? "main" : (act === "offhand" ? "offhand" : null); };
      var release = function (isCancel) {
        btn.classList.remove("is-down");
        var act = btn.getAttribute("data-cells-touch");
        if (!act) return;
        var hand = shieldHandFor(act);
        if (hand && shieldPress[hand]) {
          if (isCancel === true) { shieldPress[hand] = false; shieldLong[hand] = false; shieldHoldT[hand] = 0; shieldHand[hand] = null; }
          else shieldGestureUp(hand);
          return;
        }
        if (Object.prototype.hasOwnProperty.call(touch, act)) touch[act] = false;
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
        var hand = shieldHandFor(act);
        if (hand && handHasShield(hand) && G.state === "playing" && !G.overlay && !G.pending) {
          shieldGestureDown(hand, hand);
          return;
        }
        if (Object.prototype.hasOwnProperty.call(touch, act)) touch[act] = true;
        if (BUFFER_ACTIONS[act] && G.state === "playing") queueAction(act);
      });
      btn.addEventListener("pointerup", function () { release(false); });
      btn.addEventListener("pointercancel", function () { release(true); });
      btn.addEventListener("lostpointercapture", function () { release(true); });
      btn.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
    });
    var stick = $("[data-cells-stick]");
    var knob = $("[data-cells-stick-knob]");
    var stickHandle = $("[data-cells-stick-handle]");
    applyStickLayout();
    updateStickModeButton();
    var floatSx = 0, floatSy = 0;
    var floatMove = function (ev) {
      var cdx = ev.clientX - floatSx, cdy = ev.clientY - floatSy;
      // CSS 横屏兜底时整个 .cells-app 顺时针旋转 90°：屏幕位移逆变换回游戏坐标
      var dx = LANDSCAPE_CSS ? cdy : cdx;
      var dy = LANDSCAPE_CSS ? -cdx : cdy;
      var limit = 28;
      var nx = dx / limit, ny = dy / limit;
      var nlen = Math.sqrt(nx * nx + ny * ny);
      if (nlen > 1) { nx /= nlen; ny /= nlen; }
      touch.stickX = nx;
      touch.stickY = ny;
      if (knob) {
        knob.style.transform = "translate(" + (nx * limit * 0.72).toFixed(1) + "px," + (ny * limit * 0.72).toFixed(1) + "px)";
      }
    };
    var captureStickPointer = function (el, id) {
      if (el && typeof el.setPointerCapture === "function") {
        try { el.setPointerCapture(id); } catch (err) { /* ignore */ }
      }
    };
    var isStickExcludedTarget = function (t) {
      if (!t || !t.closest) return false;
      return !!t.closest("button, a, input, select, textarea, label, [role='button'], [data-cells-action], [data-cells-touch], [data-cells-slot], [data-pad-done], [data-pad-reset], .cells-panel, .cells-overlay, .cells-stick, .pad-layout-bar");
    };
    // 浮动模式：响应范围扩展到整个屏幕（任意主体区域按下/拖动开始移动），交互控件一律不抢占
    window.addEventListener("pointerdown", function (ev) {
      if (stickMode !== "float") return;
      if (G.state !== "playing" || G.overlay || G.pending) return;
      if (window.HNYZ_PAD && window.HNYZ_PAD.isEditing()) return;
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      if (activeStickPointer !== null || stickDrag) return;
      if (isStickExcludedTarget(ev.target)) return;
      audio.ensure();
      focusGame();
      if (ev.preventDefault) ev.preventDefault();
      activeStickPointer = ev.pointerId;
      floatSx = ev.clientX;
      floatSy = ev.clientY;
      if (stick) {
        stick.classList.add("is-float", "is-down");
        stick.style.left = floatSx + "px";
        stick.style.top = floatSy + "px";
      }
      captureStickPointer(ev.target, ev.pointerId);
      floatMove(ev);
    });
    // 固定模式：直接按住摇杆底座拖动控制移动
    if (stick) {
      stick.addEventListener("pointerdown", function (ev) {
        if (stickMode !== "fixed" || G.state !== "playing" || G.overlay || G.pending) return;
        if (window.HNYZ_PAD && window.HNYZ_PAD.isEditing()) return;
        if (ev.target && ev.target.closest && ev.target.closest("[data-cells-stick-handle]")) return;
        if (activeStickPointer !== null || stickDrag) return;
        if (ev.pointerType === "mouse" && ev.button !== 0) return;
        if (ev.preventDefault) ev.preventDefault();
        if (ev.stopPropagation) ev.stopPropagation();
        audio.ensure();
        focusGame();
        activeStickPointer = ev.pointerId;
        var r = stick.getBoundingClientRect ? stick.getBoundingClientRect() : null;
        floatSx = r && r.width ? r.left + r.width / 2 : (parseFloat(stick.style.left) || 0);
        floatSy = r && r.height ? r.top + r.height / 2 : (parseFloat(stick.style.top) || 0);
        stick.classList.add("is-down");
        captureStickPointer(stick, ev.pointerId);
        floatMove(ev);
      });
      stick.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
    }
    // 固定模式：拖动右上角 ✥ 自定义移动键位置（不与移动摇杆冲突）
    if (stickHandle) {
      stickHandle.addEventListener("pointerdown", function (ev) {
        if (stickMode !== "fixed" || !stick || G.state !== "playing" || G.overlay || G.pending) return;
        if (ev.pointerType === "mouse" && ev.button !== 0) return;
        if (ev.preventDefault) ev.preventDefault();
        if (ev.stopPropagation) ev.stopPropagation();
        audio.ensure();
        touch.stickX = 0; touch.stickY = 0;
        activeStickPointer = null;
        if (knob) knob.style.transform = "";
        stick.classList.remove("is-down");
        var r = stick.getBoundingClientRect ? stick.getBoundingClientRect() : null;
        var cx = r && r.width ? r.left + r.width / 2 : (parseFloat(stick.style.left) || 0);
        var cy = r && r.height ? r.top + r.height / 2 : (parseFloat(stick.style.top) || 0);
        stick.classList.add("is-custom");
        stick.classList.remove("is-free");
        if (document.body && stick.parentNode !== document.body && document.body.appendChild) document.body.appendChild(stick);
        stick.style.left = Math.round(cx) + "px";
        stick.style.top = Math.round(cy) + "px";
        stickDrag = { id: ev.pointerId, grabX: ev.clientX - cx, grabY: ev.clientY - cy };
        stick.classList.add("is-dragging");
        captureStickPointer(stickHandle, ev.pointerId);
      });
      stickHandle.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
    }
    var onStickPointerMove = function (ev) {
      if (stickDrag && ev.pointerId === stickDrag.id) {
        if (ev.preventDefault) ev.preventDefault();
        var vw = window.innerWidth || 0, vh = window.innerHeight || 0;
        if (!stick || vw < 2 || vh < 2) return;
        var rr = stick.getBoundingClientRect ? stick.getBoundingClientRect() : null;
        var hw = Math.max(20, ((rr && rr.width) || stick.offsetWidth || 78) / 2);
        var hh = Math.max(20, ((rr && rr.height) || stick.offsetHeight || 78) / 2);
        var cx2 = clamp(ev.clientX - (stickDrag.grabX || 0), hw + 6, Math.max(hw + 6, vw - hw - 6));
        var cy2 = clamp(ev.clientY - (stickDrag.grabY || 0), hh + 6, Math.max(hh + 6, vh - hh - 6));
        stick.style.left = Math.round(cx2) + "px";
        stick.style.top = Math.round(cy2) + "px";
        return;
      }
      if (activeStickPointer === null || ev.pointerId !== activeStickPointer) return;
      if (ev.preventDefault) ev.preventDefault();
      floatMove(ev);
    };
    var finishStickDrag = function (ev) {
      if (!stickDrag) return;
      if (ev && ev.pointerId !== undefined && ev.pointerId !== stickDrag.id) return;
      var cx = parseFloat(stick && stick.style.left), cy = parseFloat(stick && stick.style.top);
      stickDrag = null;
      if (stick) stick.classList.remove("is-dragging");
      var vw = window.innerWidth || 1, vh = window.innerHeight || 1;
      if (isFinite(cx) && isFinite(cy)) {
        saveStickPos(cx / vw, cy / vh);
        applyStickPosition();
        addToast("移动键位置已保存");
      }
    };
    var onStickPointerUp = function (ev) {
      if (stickDrag && ev.pointerId === stickDrag.id) { finishStickDrag(ev); return; }
      if (activeStickPointer !== null && ev.pointerId === activeStickPointer) resetStickInput();
    };
    window.addEventListener("pointermove", onStickPointerMove, { passive: false });
    window.addEventListener("pointerup", onStickPointerUp);
    window.addEventListener("pointercancel", onStickPointerUp);
    window.addEventListener("lostpointercapture", onStickPointerUp);
    var padRoot = (dom.stage && dom.stage.parentElement) || dom.stage || dom.canvas;
    if (padRoot) padRoot.addEventListener("contextmenu", function (ev) { ev.preventDefault(); });
    if (dom.canvas) {
      dom.canvas.addEventListener("pointerdown", function () {
        if (G.state === "playing") focusGame();
        audio.ensure();
      });
    }
  }

  /* ---------- 横屏游玩：优先全屏+屏幕方向锁定，失败时 CSS 旋转兜底 ---------- */
  var LANDSCAPE_ON = false, LANDSCAPE_NATIVE = false, LANDSCAPE_CSS = false, LANDSCAPE_FS_ENTERED = false;
  function isLandscapeOn() { return LANDSCAPE_ON; }
  function applyCssLandscape(on) {
    LANDSCAPE_CSS = !!on;
    var root = document.documentElement;
    if (root && root.classList) root.classList.toggle("cells-landscape-rotate", !!on);
    resizeCellCanvas();
    window.setTimeout(resizeCellCanvas, 80);
    window.setTimeout(resizeCellCanvas, 300);
  }
  function updateRotateButton() {
    if (!dom.rotateBtn) return;
    dom.rotateBtn.setAttribute("aria-pressed", LANDSCAPE_ON ? "true" : "false");
    dom.rotateBtn.setAttribute("aria-label", LANDSCAPE_ON ? "恢复竖屏" : "横屏游玩");
    dom.rotateBtn.setAttribute("title", LANDSCAPE_ON ? "恢复竖屏" : "横屏游玩");
    dom.rotateBtn.classList.toggle("is-active", LANDSCAPE_ON);
  }
  function fallbackLandscapeCss() {
    LANDSCAPE_ON = true; LANDSCAPE_NATIVE = false;
    LANDSCAPE_FS_ENTERED = !!(document.fullscreenElement || document.webkitFullscreenElement);
    applyCssLandscape(true); updateRotateButton();
  }
  function toggleLandscape() {
    if (LANDSCAPE_ON) {
      if (LANDSCAPE_NATIVE && typeof screen !== "undefined" && screen.orientation) {
        try {
          if (typeof screen.orientation.unlock === "function") screen.orientation.unlock();
          else if (typeof screen.orientation.lock === "function") { var pr = screen.orientation.lock("portrait"); if (pr && pr.catch) pr.catch(function () {}); }
        } catch (err) { /* ignore */ }
      }
      if (LANDSCAPE_CSS) applyCssLandscape(false);
      if (LANDSCAPE_FS_ENTERED) {
        LANDSCAPE_FS_ENTERED = false;
        try {
          if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen();
          else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
        } catch (err2) { /* ignore */ }
      }
      LANDSCAPE_ON = false; LANDSCAPE_NATIVE = false;
      updateRotateButton();
      resizeCellCanvas(); window.setTimeout(resizeCellCanvas, 80); window.setTimeout(resizeCellCanvas, 300);
      return;
    }
    var canLock = (typeof screen !== "undefined" && screen.orientation && typeof screen.orientation.lock === "function");
    if (!canLock) { fallbackLandscapeCss(); return; }
    var root = dom.app || document.documentElement;
    var fsReq = null;
    if (!document.fullscreenElement && !document.webkitFullscreenElement) {
      try {
        if (root.requestFullscreen) fsReq = root.requestFullscreen();
        else if (root.webkitRequestFullscreen) root.webkitRequestFullscreen();
      } catch (err3) { fsReq = null; }
    }
    var doLock = function () {
      try {
        var lr = screen.orientation.lock("landscape");
        if (lr && typeof lr.then === "function") {
          lr.then(function () {
            LANDSCAPE_FS_ENTERED = !!(document.fullscreenElement || document.webkitFullscreenElement);
            LANDSCAPE_ON = true; LANDSCAPE_NATIVE = true;
            applyCssLandscape(false); updateRotateButton();
          }).catch(function () { fallbackLandscapeCss(); });
        } else {
          LANDSCAPE_FS_ENTERED = !!(document.fullscreenElement || document.webkitFullscreenElement);
          LANDSCAPE_ON = true; LANDSCAPE_NATIVE = true;
          updateRotateButton(); resizeCellCanvas();
        }
      } catch (err4) { fallbackLandscapeCss(); }
    };
    if (fsReq && typeof fsReq.then === "function") fsReq.then(doLock, doLock);
    else doLock();
  }
  function landscapeFromFsChange() {
    if (LANDSCAPE_ON && LANDSCAPE_NATIVE && !LANDSCAPE_CSS && !(document.fullscreenElement || document.webkitFullscreenElement)) {
      LANDSCAPE_ON = false; LANDSCAPE_NATIVE = false;
      updateRotateButton(); resizeCellCanvas();
    }
  }

  function updateSoundButton() {
    if (!dom.soundBtn) return;
    dom.soundBtn.classList.toggle("is-muted", audio.muted);
    dom.soundBtn.setAttribute("aria-pressed", audio.muted ? "false" : "true");
    dom.soundBtn.setAttribute("aria-label", audio.muted ? "打开音效" : "关闭音效");
    dom.soundBtn.setAttribute("title", audio.muted ? "打开音效" : "关闭音效");
  }
  /* 全屏：优先系统全屏；内核不支持或拒绝时退到页面内全屏（整页铺满视口）。
     两种模式的全屏元素都是 #cells-app，导航栏 .cells-top 在它里面，始终可见可操作。 */
  var FS_FALLBACK = "is-fs-fallback";
  var fsSeen = false;
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsFallbackOn() { return !!(dom.app && dom.app.classList && dom.app.classList.contains(FS_FALLBACK)); }
  function setFsFallback(on) {
    if (!dom.app || !dom.app.classList) return;
    dom.app.classList.toggle(FS_FALLBACK, !!on);
    var root = document.documentElement;
    if (root && root.classList) root.classList.toggle("cells-fs-fallback", !!on);
    if (on) { try { window.scrollTo(0, 0); } catch (err) { /* ignore */ } }
    updateFullscreenButton();
    resizeCellCanvas();
    window.setTimeout(resizeCellCanvas, 120);
  }
  function toggleFullscreen() {
    var root = dom.app;
    if (!root) return;
    if (fsFallbackOn()) { setFsFallback(false); return; }
    if (fsElement()) {
      try { if (document.exitFullscreen) document.exitFullscreen(); else if (document.webkitExitFullscreen) document.webkitExitFullscreen(); } catch (err) { /* ignore */ }
      return;
    }
    var req = root.requestFullscreen || root.webkitRequestFullscreen;
    var failed = false;
    fsSeen = false;
    var fail = function () { if (failed || fsSeen || fsElement()) return; failed = true; setFsFallback(true); };
    if (!req) { fail(); return; }
    try {
      var r = req.call(root);
      if (r && typeof r.then === "function") r.then(function () { fsSeen = true; }, fail);
    } catch (err) { fail(); return; }
    // 旧内核不返回 Promise 也不触发 fullscreenchange：超时后仍没有全屏元素就退到页面内全屏
    window.setTimeout(function () { if (!failed && !fsSeen && !fsElement()) fail(); }, 500);
  }
  /* 全屏时弹层从导航栏下沿开始（CSS 读 --cells-top-h），导航栏因此不会被弹层盖住 */
  function syncTopHeight() {
    var top = document.querySelector(".cells-top");
    if (!top || !top.getBoundingClientRect || !dom.app || !dom.app.style || !dom.app.style.setProperty) return;
    var b = top.getBoundingClientRect();
    if (!b || !isFinite(b.bottom)) return;
    dom.app.style.setProperty("--cells-top-h", Math.max(0, Math.round(b.bottom)) + "px");
  }
  function updateFullscreenButton() {
    syncTopHeight();
    if (!dom.fullBtn) return;
    var on = !!fsElement() || fsFallbackOn();
    dom.fullBtn.setAttribute("aria-label", on ? "退出全屏" : "全屏游玩");
    dom.fullBtn.setAttribute("title", on ? "退出全屏" : "全屏游玩");
    dom.fullBtn.classList.toggle("is-active", on);
  }

  function resizeCellCanvas() {
    if (!dom.canvas) return;
    var rect = dom.canvas.getBoundingClientRect();
    var cw = dom.canvas.clientWidth || (rect && rect.width) || 0;
    var ch = dom.canvas.clientHeight || (rect && rect.height) || 0;
    if (cw < 2 || ch < 2) return;
    var dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
    var bw = Math.max(1, Math.round(cw * dpr));
    var bh = Math.max(1, Math.round(ch * dpr));
    if (dom.canvas.width !== bw) dom.canvas.width = bw;
    if (dom.canvas.height !== bh) dom.canvas.height = bh;
    var scale = Math.min(bw / W, bh / H);
    CELL_VIEW.bw = bw;
    CELL_VIEW.bh = bh;
    CELL_VIEW.dpr = dpr;
    CELL_VIEW.scale = scale;
    CELL_VIEW.ox = (bw - W * scale) / 2;
    CELL_VIEW.oy = (bh - H * scale) / 2;
    if (ctx) ctx.imageSmoothingEnabled = false;
  }

  /* ---------- 主循环与初始化 ---------- */

  function frame(ts) {
    window.requestAnimationFrame(frame);
    if (!G.lastTs) G.lastTs = ts;
    var dt = (ts - G.lastTs) / 1000;
    G.lastTs = ts;
    if (dt > 0.1) dt = 0.1;
    if (G.state === "playing" && G.run && player) {
      G.acc += dt * DEV.timeScale;
      if (dt > 0) DEV.fps += (1 / dt - DEV.fps) * 0.08;
      var steps = 0;
      var stepCap = 6 * Math.max(1, Math.ceil(DEV.timeScale));
      while (G.acc >= STEP && steps < stepCap) {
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
    resizeCellCanvas();
    var scheduleResize = function () {
      resizeCellCanvas();
      window.setTimeout(resizeCellCanvas, 120);
    };
    if (window.ResizeObserver && dom.canvas) {
      var canvasObserver = new ResizeObserver(function () { resizeCellCanvas(); });
      canvasObserver.observe(dom.canvas);
    }
    window.addEventListener("resize", resizeCellCanvas);
    window.addEventListener("resize", syncTopHeight);
    window.addEventListener("orientationchange", syncTopHeight);
    var relayoutStick = function () { if (stickMode === "fixed" && !stickDrag && activeStickPointer === null) applyStickLayout(); };
    window.addEventListener("resize", relayoutStick);
    window.addEventListener("orientationchange", scheduleResize);
    window.addEventListener("orientationchange", relayoutStick);
    if (window.visualViewport) window.visualViewport.addEventListener("resize", resizeCellCanvas);
    document.addEventListener("fullscreenchange", scheduleResize);
    document.addEventListener("webkitfullscreenchange", scheduleResize);
    loadStickPrefs();
    loadCellArt();
    loadSprites();
    updateSoundButton();
    updateFullscreenButton();
    updateRotateButton();
    renderMenu();
    renderMeta();
    applyBindings();
    renderSettings();
    showOverlay("menu");
    setupInput();
    if (window.HNYZ_PAD) {
      window.HNYZ_PAD.init({
        selector: "[data-cells-slot], [data-cells-touch='flask']",
        storageKey: "hnyz:cells-pad-layout:v1",
        onChange: function (editing) { if (editing) resetInput(); }
      });
    }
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
