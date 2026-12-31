// 无浏览器冒烟测试：用桩 DOM/Canvas 在 Node 里跑 cells.js 的真实逻辑，检查异常与死循环。
// 用法：先 bash scripts/cells/mkdebug.sh（生成临时 js/cells-debug.js），再 node scripts/cells/sim.js <武器key> [按键次数] [帧数]
// 调试产物（js/cells-debug.js、cells-debug.html）不要提交。
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..', '..');
function makeEl() {
  const el = {
    addEventListener() {}, removeEventListener() {}, setAttribute() {}, removeAttribute() {},
    getAttribute() { return null; }, hasAttribute() { return false; },
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    style: {}, dataset: {}, hidden: false, textContent: '', innerHTML: '', value: '',
    focus() {}, blur() {}, click() {}, closest() { return null; },
    querySelector() { return makeEl(); }, querySelectorAll() { return []; },
    getBoundingClientRect() { return { width: 960, height: 540, left: 0, top: 0 }; },
    getContext() { return makeCtx(); }, width: 960, height: 540, children: [], appendChild() {}, removeChild() {},
    setPointerCapture() {}, contains() { return false; }
  };
  return el;
}
function uni() {
  const f = function () {};
  return new Proxy(f, {
    get(t, k) { if (k === 'then' || k === Symbol.toPrimitive) return undefined; return uni(); },
    apply() { return uni(); },
    set() { return true; }
  });
}
function makeCtx() {
  const t = {
    globalAlpha: 1, lineWidth: 1, fillStyle: '#000', strokeStyle: '#000', font: '10px sans-serif',
    textAlign: 'left', textBaseline: 'alphabetic', globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: false, shadowBlur: 0, shadowColor: '', lineCap: 'butt', lineJoin: 'miter', filter: 'none'
  };
  return new Proxy(t, {
    get(o, k) {
      if (k in o) return o[k];
      if (typeof k === 'symbol') return undefined;
      return function () { return uni(); };
    },
    set(o, k, v) { o[k] = v; return true; }
  });
}

const listeners = {};
const doc = {
  readyState: 'complete',
  documentElement: Object.assign(makeEl(), { dataset: {} }),
  addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
  removeEventListener() {},
  dispatchEvent(ev) { (listeners[ev.type] || []).forEach((fn) => fn(ev)); return true; },
  querySelector() { return makeEl(); }, querySelectorAll() { return []; },
  getElementById() { return makeEl(); }, createElement() { return makeEl(); },
  activeElement: null, hidden: false, body: makeEl()
};
let rafCb = null;
const store = {};
const sandbox = {
  console, Math, JSON, Date, Object, Array, String, Number, Boolean, RegExp, Error, isFinite, parseInt, parseFloat,
  setTimeout, clearTimeout, setInterval, clearInterval, Promise,
  document: doc,
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
  performance: { now: () => Date.now() },
  navigator: { userAgent: 'node', maxTouchPoints: 0 },
  location: { hash: '', href: 'http://x/cells.html' },
  requestAnimationFrame(cb) { rafCb = cb; return 1; },
  cancelAnimationFrame() {},
  addEventListener() {}, removeEventListener() {},
  matchMedia() { return { matches: false, addEventListener() {}, removeEventListener() {} }; },
  innerWidth: 1280, innerHeight: 800, devicePixelRatio: 1, scrollX: 0, scrollY: 0
};
sandbox.window = sandbox;
sandbox.self = sandbox;
sandbox.globalThis = sandbox;
class Element {}
sandbox.Element = Element;
sandbox.HTMLElement = Element;
class ImageStub {
  constructor() { this.complete = true; this.naturalWidth = 1024; this.naturalHeight = 2048; }
  set src(v) { this._src = v; if (this.onload) this.onload(); }
  get src() { return this._src; }
}
sandbox.Image = ImageStub;
class KeyboardEventStub { constructor(type, init) { this.type = type; Object.assign(this, init || {}); this.preventDefault = () => {}; } }
sandbox.KeyboardEvent = KeyboardEventStub;

vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(REPO + '/js/cells-sprites.js', 'utf8'), sandbox, { filename: 'cells-sprites.js' });
vm.runInContext(fs.readFileSync(REPO + '/js/cells-weapon-atlases.js', 'utf8'), sandbox, { filename: 'cells-weapon-atlases.js' });
vm.runInContext(fs.readFileSync(REPO + '/js/cells-debug.js', 'utf8'), sandbox, { filename: 'cells-debug.js' });

const D = sandbox.__CELLS_DEBUG;

// 攻击方式覆盖测试：逐个敌人强制打出每一招，逐个 Boss 打出每个新增招式，检查无异常、动作能正常结束、动画确实播放
const key = (type, code) => doc.dispatchEvent(new KeyboardEventStub(type, { code, bubbles: true }));
let ts = 0;
const step = (n) => { for (let i = 0; i < n; i++) { ts += 1000 / 60; rafCb(ts); } };
const P = () => D.getPlayer();
const run = () => D.G.run;
let checked = 0;
const problems = [];
const animsSeen = new Set();

function place(e, dx) {
  const p = P();
  e.x = Math.max(20, Math.min(D.G.run.room.worldW - 60, p.x + dx));
  e.y = e.fly ? 90 : D.GY - e.h;
  e.facing = -1;
  e.hp = e.maxHp = 99999;
  e.stunT = 0;
  e.invuln = 0;
  e.actionCd = 0;
}

D.beginRun('balanced');
D.G.cheat = true;
step(30);
const room = D.G.run.room;

// 普通敌人：每个敌人都拥有独立签名攻击与独立 Canvas 动画，逐个强制触发并验证能结束
const enemyTypes = Object.keys(D.ENEMY_BASE);
if (enemyTypes.length !== 52) problems.push(`普通敌人数量不是 52：${enemyTypes.length}`);
if (Object.keys(D.ENEMY_SIGN).length !== 52) problems.push(`ENEMY_SIGN 数量不是 52：${Object.keys(D.ENEMY_SIGN).length}`);
if (new Set(Object.values(D.ENEMY_SIGN).map((x) => x.label)).size !== 52) problems.push('存在重复的敌人预警文案');
if (new Set(Object.values(D.ENEMY_SIGN_ATK)).size !== 52) problems.push('存在共用攻击函数的敌人');
if (new Set(Object.values(D.ENEMY_SIGN_DRAW)).size !== 52) problems.push('存在共用动画函数的敌人');
for (const type of enemyTypes) {
  room.enemies.length = 0; room.marks.length = 0; room.zones.length = 0;
  const e = D.makeEnemy(type, 200, 3, false);
  room.enemies.push(e);
  place(e, 20);
  e.signCd = 0;
  e.y = e.fly ? 90 : D.GY - e.h;
  const started = D.tryStartEnemySign(e, P(), room);
  let frames = 0;
  const beforeX = e.x;
  D.sprLogClear();
  while (e.sign && frames < 420) { step(1); frames++; }
  checked++;
  if (!started) problems.push(`${type} 签名招没能触发（range=${D.ENEMY_SIGN[type].range}）`);
  else if (e.sign) problems.push(`${type} 签名招 420 帧内没结束`);
  else if (frames <= 1) problems.push(`${type} 签名招瞬间结束`);
  else animsSeen.add(`${type}:sign:${D.ENEMY_SIGN[type].label}`);
}
const bossStages = [5, 10, 15, 20, 25];
const bossVariants = [];
const bossAttackFns = [], bossDrawFns = [], bossFrameFns = [];
for (const stage of bossStages) {
  const b = D.makeBoss(300, stage);
  const variant = b.variant;
  bossVariants.push(variant);
  const attacks = D.BOSS_ATTACKS[variant] || {};
  const ids = Object.keys(attacks);
  const fw = D.BOSS_FRAMEWORKS[variant];
  const dr = D.BOSS_DRAW[variant];
  if (typeof fw !== 'function') problems.push(`boss ${variant} 没有独立战斗框架函数`);
  if (typeof dr !== 'function') problems.push(`boss ${variant} 没有独立绘制函数`);
  if (ids.length < 14) problems.push(`boss ${variant} 招式不足 14 个（${ids.length}）`);
  if (fw) bossFrameFns.push(fw);
  if (dr) bossDrawFns.push(dr);
  let minY = Infinity;
  for (const id of ids) {
    const fn = attacks[id];
    if (typeof fn !== 'function') { problems.push(`boss ${variant} ${id} 招式不是函数`); continue; }
    bossAttackFns.push(fn);
    for (const ph of [1, 2, 3]) {
      room.enemies.length = 0; room.enemies.push(b); room.marks.length = 0;
      b.hp = b.maxHp = 99999;
      b.phase = ph;
      b.stunT = 0; b.t = 0; b.vx = 0; b.onGround = true; b.y = D.GY - b.h; b.vy = 0;
      b.x = 300; b.mode = 'idle'; b.bossAtk = null; b.bossData = {};
      D.bossSetAtk(b, id);
      let frames = 0;
      while (b.bossAtk && frames < 420) { step(1); frames++; minY = Math.min(minY, b.y); }
      checked++;
      if (b.bossAtk) problems.push(`boss ${variant} ${id} 阶段${ph} 420 帧内没结束`);
    }
  }
  if (minY > D.GY - b.h - 30) problems.push(`boss ${variant} 缺少跳起/腾空动作（minY=${minY}）`);
  else animsSeen.add(`${variant}:air`);
}
if (new Set(bossVariants).size !== 5) problems.push(`Boss 种类不是 5：${bossVariants.join('/')}`);
if (new Set(bossFrameFns).size !== 5) problems.push('存在共用战斗框架函数的 Boss');
if (new Set(bossDrawFns).size !== 5) problems.push('存在共用绘制函数的 Boss');
if (new Set(bossAttackFns).size !== bossAttackFns.length) problems.push('存在共用招式函数的 Boss');
if (new Set(bossAttackFns.map((f) => f.toString())).size !== bossAttackFns.length) problems.push('存在源码相同的 Boss 招式函数');
if (new Set(bossDrawFns.map((f) => f.toString())).size !== 5) problems.push('存在源码相同的 Boss 绘制函数');
// 每个 Boss 至少保留能识别的专属机制形状（非仅改数值/配色）
const mech = [
  ['warden.shieldwall 防御架势', D.BOSS_ATTACKS.warden.shieldwall.toString().includes('e.block = true')],
  ['warden.javelin 往返飞盾', D.BOSS_ATTACKS.warden.javelin.toString().includes('kind: "shield"')],
  ['oracle.starcage 矩形星笼', D.BOSS_ATTACKS.oracle.starcage.toString().includes('overlap(')],
  ['oracle.timeslow 减速领域', D.BOSS_ATTACKS.oracle.timeslow.toString().includes('p.stickyT')],
  ['mother.poisoncloud 毒雾区域', D.BOSS_ATTACKS.mother.poisoncloud.toString().includes('zones.push')],
  ['mother.crosswave 双向夹潮', D.BOSS_ATTACKS.mother.crosswave.toString().includes('a.wl')],
  ['artificer.overload 原地自爆', D.BOSS_ATTACKS.artificer.overload.toString().includes('esCircle')],
  ['artificer.roller 滚轮齿轮', D.BOSS_ATTACKS.artificer.roller.toString().includes('kind: "gear"')],
  ['origin.orbitguard 环绕星卫', D.BOSS_ATTACKS.origin.orbitguard.toString().includes('a.ang')],
  ['origin.sweepbeam 全宽光束', D.BOSS_ATTACKS.origin.sweepbeam.toString().includes('room.worldW')],
  ['origin.mirrorcollapse 镜位坍缩', D.BOSS_ATTACKS.origin.mirrorcollapse.toString().includes('a.cx')],
  ['warden.doublecharge 连携盾冲', D.BOSS_ATTACKS.warden.doublecharge.toString().includes('a.dir')],
  ['oracle.lightspeed 光速冲刺', D.BOSS_ATTACKS.oracle.lightspeed.toString().includes('620')],
  ['mother.downstrike 下击刺', D.BOSS_ATTACKS.mother.downstrike.toString().includes('bossLandX')],
  ['artificer.sidecut 双侧收束光束', D.BOSS_ATTACKS.artificer.sidecut.toString().includes('midX')],
  ['origin.skylance 天罚光柱', D.BOSS_ATTACKS.origin.skylance.toString().includes('kx')],
  ['warden.bombflurry 连环炸弹', D.BOSS_ATTACKS.warden.bombflurry.toString().includes('bombs')],
  ['warden.bannerblast 爆炸军旗', D.BOSS_ATTACKS.warden.bannerblast.toString().includes('planted')],
  ['warden.royalsummon 召唤卫兵', D.BOSS_ATTACKS.warden.royalsummon.toString().includes('makeEnemy')],
  ['warden.spearrain 落矛阵', D.BOSS_ATTACKS.warden.spearrain.toString().includes('sxs')],
  ['warden.royalslam 跃砸连环', D.BOSS_ATTACKS.warden.royalslam.toString().includes('landTop')],
  ['oracle.hookslash 钩锁牵引斩', D.BOSS_ATTACKS.oracle.hookslash.toString().includes('pullT')],
  ['oracle.shurikenfan 手里剑连射', D.BOSS_ATTACKS.oracle.shurikenfan.toString().includes('n * 0.11')],
  ['oracle.shurikenshield 护盾齐射', D.BOSS_ATTACKS.oracle.shurikenshield.toString().includes('a.rel')],
  ['oracle.swordrain 剑雨', D.BOSS_ATTACKS.oracle.swordrain.toString().includes('a.sw')],
  ['oracle.multislash 三段突进斩', D.BOSS_ATTACKS.oracle.multislash.toString().includes('stepT')],
  ['oracle.mirrorlance 镜光贯穿', D.BOSS_ATTACKS.oracle.mirrorlance.toString().includes('- 300')],
  ['mother.firewave 火浪', D.BOSS_ATTACKS.mother.firewave.toString().includes('zones.push')],
  ['mother.fireaura 火焰光环', D.BOSS_ATTACKS.mother.fireaura.toString().includes('zones.push')],
  ['mother.grabthrow 抓取投掷', D.BOSS_ATTACKS.mother.grabthrow.toString().includes('vy')],
  ['mother.realityslash 现实斩击', D.BOSS_ATTACKS.mother.realityslash.toString().includes('a.sl')],
  ['mother.acidspray 酸液喷吐', D.BOSS_ATTACKS.mother.acidspray.toString().includes('gravity: 230')],
  ['mother.gluepuddle 黏滩', D.BOSS_ATTACKS.mother.gluepuddle.toString().includes('a.ps')],
  ['artificer.punchline 重拳横贯', D.BOSS_ATTACKS.artificer.punchline.toString().includes('300')],
  ['artificer.energysalvo 能量齐射', D.BOSS_ATTACKS.artificer.energysalvo.toString().includes('a.burst')],
  ['artificer.slamfist 砸地重拳', D.BOSS_ATTACKS.artificer.slamfist.toString().includes('spawnShock')],
  ['artificer.crystalrain 水晶崩落', D.BOSS_ATTACKS.artificer.crystalrain.toString().includes('cxs')],
  ['artificer.multislam 多重砸地拳', D.BOSS_ATTACKS.artificer.multislam.toString().includes('a.ms')],
  ['artificer.roar 咆哮震退', D.BOSS_ATTACKS.artificer.roar.toString().includes('380')],
  ['origin.syringelunge 三连突刺', D.BOSS_ATTACKS.origin.syringelunge.toString().includes('stepT')],
  ['origin.syringespin 旋转冲撞', D.BOSS_ATTACKS.origin.syringespin.toString().includes('a.bn')],
  ['origin.groundsmash 砸地爆弹', D.BOSS_ATTACKS.origin.groundsmash.toString().includes('a.bs')],
  ['origin.orbshot 能量球连射', D.BOSS_ATTACKS.origin.orbshot.toString().includes('a.n')],
  ['origin.doubleray 双向星波', D.BOSS_ATTACKS.origin.doubleray.toString().includes('spawnShock')],
  ['origin.starfield 星屑领域', D.BOSS_ATTACKS.origin.starfield.toString().includes('a.sf')]
];
for (const [name, okk] of mech) { checked++; if (!okk) problems.push(`缺少专属机制：${name}`); }

// Boss 房腾空招式：落点跟随目标地块高度（Boss 不踏空、不落坑）
D.G.cheat = true;
const airAtk = { warden: 'leap', oracle: 'eclipse', mother: 'crush', artificer: 'jetdive', origin: 'ascend' };
for (const stage of bossStages) {
  D.startRoom(stage, 'boss'); step(2);
  const room = run().room;
  const b = room.enemies.find((e) => e.type === 'boss');
  const p = P();
  b.hp = b.maxHp = 99999; b.stunT = 0; b.invuln = 0;
  const blocks = room.blocks || [];
  const target = blocks.find((bl) => bl.y < D.GY && bl.w >= 40) || null;
  p.x = target ? target.x + target.w / 2 - p.w / 2 : p.x;
  p.y = target ? target.y - p.h : D.GY - p.h;
  p.vx = 0; p.vy = 0; p.onGround = true;
  b.mode = 'idle'; b.bossAtk = null; b.bossData = {};
  D.bossSetAtk(b, airAtk[b.variant]);
  let frames = 0;
  while (b.bossAtk && frames < 420) { step(1); frames++; }
  checked++;
  const gy = D.groundAt(room, b.x + b.w / 2);
  if (b.bossAtk) problems.push(`boss ${b.variant} 真实 Boss 房腾空招式未结束`);
  else if (gy == null || Math.abs(b.y + b.h - gy) > 0.7) problems.push(`boss ${b.variant} 腾空落点没跟随地形（foot=${(b.y + b.h).toFixed(1)} ground=${gy}）`);
  else if (!target) problems.push(`boss ${b.variant} 的 Boss 房缺少可落脚的抬升地块`);
}

// Boss 整场对局：训练房里开无敌挂机 50 秒，定期压血逼出阶段切换，检查不异常、弹道与标记不堆积
for (const stage of bossStages) {
  D.beginRun('balanced');
  D.G.cheat = true;
  step(5);
  D.lobbyAction('training');
  D.lobbyAction('train');
  D.startDuel('boss', D.makeBoss(300, stage).variant);
  const b = run().room.enemies[0];
  let maxProj = 0, maxMarks = 0, phases = new Set([b.phase]);
  for (let f = 0; f < 3000; f++) {
    // 开无敌时伤害 ×4 且必暴击，所以每次只压约 20% 血
    if (f % 240 === 239 && b.hp > b.maxHp * 0.25 && !b.dead) D.hitEnemy(b, Math.round(b.maxHp * 0.03), {});
    step(1);
    if (b.phase) phases.add(b.phase);
    maxProj = Math.max(maxProj, run().projectiles.length);
    maxMarks = Math.max(maxMarks, run().room.marks.length);
  }
  checked++;
  if (phases.size < 3) problems.push(`boss ${b.variant} 整场对局没有走完三个阶段（${[...phases].join('/')}）`);
  if (maxProj > 500) problems.push(`boss ${b.variant} 弹道堆积 ${maxProj}`);
  if (maxMarks > 80) problems.push(`boss ${b.variant} 地面标记堆积 ${maxMarks}`);
}

// 招式差异：每个 Boss 必须保留各自专属的机制形状（不只是换数值/配色）
D.beginRun('balanced'); D.G.cheat = true; step(5);
D.lobbyAction('training'); D.lobbyAction('train'); step(2);
D.startDuel('boss', 'warden'); step(2);
const trialRoom = run().room, trialP = P();
function trialBoss(variant) {
  trialRoom.enemies.length = 0; trialRoom.zones.length = 0; trialRoom.marks.length = 0;
  run().projectiles.length = 0;
  const b = D.makeBoss(300, { warden: 5, oracle: 10, mother: 15, artificer: 20, origin: 25 }[variant]);
  b.variant = variant;
  trialRoom.enemies.push(b);
  b.hp = b.maxHp = 99999; b.stunT = 0; b.phase = 1; b.t = 0; b.mode = 'idle'; b.bossAtk = null; b.bossData = {};
  b.x = 320; b.y = D.GY - b.h; b.onGround = true; b.vx = 0; b.vy = 0;
  return b;
}
function putPlayer(x) {
  const gx = D.groundFlatX(trialRoom, x, trialP.w + 10) - trialP.w / 2;
  trialP.x = gx; trialP.y = D.groundOr(trialRoom, gx + trialP.w / 2) - trialP.h;
  trialP.vx = 0; trialP.vy = 0; trialP.onGround = true; trialP.onPlatform = false;
}
function runAtk(b, id, maxFrames) {
  D.bossSetAtk(b, id);
  let f = 0, minY = Infinity;
  while (b.bossAtk && f < (maxFrames || 420)) { step(1); f++; minY = Math.min(minY, b.y); }
  return { frames: f, minY };
}
// warden：回旋飞盾（往返盾弹而非一次性弹幕）
let tb = trialBoss('warden'); putPlayer(180);
D.bossSetAtk(tb, 'javelin');
let sawShield = false;
for (let f = 0; f < 260 && tb.bossAtk; f++) { step(1); if (run().projectiles.some((pr) => pr.kind === 'shield')) sawShield = true; }
checked++;
if (!sawShield) problems.push('warden 飞盾没有生成往返盾弹（kind=shield）');
// oracle：浮空星雨（原地升空 + 放射星弹）
tb = trialBoss('oracle'); putPlayer(380);
D.bossSetAtk(tb, 'eclipse');
let oracleOrbs = 0, oracleMinY = Infinity;
for (let f = 0; f < 420 && tb.bossAtk; f++) {
  step(1);
  oracleMinY = Math.min(oracleMinY, tb.y);
  oracleOrbs = Math.max(oracleOrbs, run().projectiles.filter((pr) => !pr.friendly && pr.kind === 'orb').length);
}
checked++;
if (oracleMinY > D.GY - tb.h - 40 || oracleOrbs < 6) problems.push(`oracle 浮空星雨不符合形状（minY=${oracleMinY.toFixed(1)} orbs=${oracleOrbs}）`);
// mother：跃落留下持续泥潭（zone）
tb = trialBoss('mother'); putPlayer(400);
runAtk(tb, 'crush');
checked++;
if (!trialRoom.zones.some((z) => z.color === '#ff8fb8' && z.t > 0)) problems.push('mother 跃落没有留下泥潭区域');
// artificer：站桩锥形吐息（不位移、正面锥内命中）
tb = trialBoss('artificer');
const bxc0 = tb.x;
putPlayer(tb.x + tb.w + 36);
run().hp = D.maxHp(run()); trialP.invuln = 0; trialP.rollT = 0;
D.G.cheat = false;
const hpConeBefore = run().hp;
runAtk(tb, 'breach', 300);
D.G.cheat = true;
checked++;
if (Math.abs(tb.x - bxc0) > 2) problems.push(`artificer 吐息不应冲撞位移（dx=${(tb.x - bxc0).toFixed(1)}）`);
if (run().hp >= hpConeBefore) problems.push('artificer 锥形吐息没有命中正前方玩家');
// origin：原地升空垂直压下的天坠体
tb = trialBoss('origin'); putPlayer(tb.x + tb.w / 2 - trialP.w / 2);
const oRes = runAtk(tb, 'ascend');
checked++;
if (oRes.minY > D.GY - tb.h - 60) problems.push(`origin 天坠没有升到足够高度（minY=${oRes.minY.toFixed(1)}）`);
// 五个 Boss 招式函数源码互不相同且没有共用招式名提示（提示只在绘制层用“!”）
const allAtkSrc = Object.values(D.BOSS_ATTACKS).map((o) => Object.values(o).map((f) => f.toString()).join('\n')).join('\n');
const labels = ['盾墙', '裂地', '跃击', '掷矛', '坠星', '镜斩', '陨落', '横潮', '孵卵', '压地', '喷火冲撞', '熔柱', '熔炉跃击', '光轮', '坍缩', '坠临'];
checked++;
if (labels.some((n) => allAtkSrc.includes(n))) problems.push('Boss 招式函数里仍残留招式名文字');
const bossDrawSrc2 = Object.values(D.BOSS_DRAW).map((f) => f.toString()).join('\n');
checked++;
if (labels.some((n) => bossDrawSrc2.includes(n)) || !bossDrawSrc2.includes('bossAlert')) problems.push('Boss 绘制仍输出招式名或缺少起手式告警');
D.toggleCheat(false);

console.log(`checked ${checked} problems ${problems.length}`);
problems.slice(0, 20).forEach((x) => console.log('  ! ' + x));
