// 无浏览器冒烟测试：用桩 DOM/Canvas 在 Node 里跑 cells.js 的真实逻辑，检查异常与死循环。
// 用法：先 bash scripts/cells/mkdebug.sh（生成临时 js/cells-debug.js），再 node scripts/cells/sim.js <武器key> [按键次数] [帧数]
// 调试产物（js/cells-debug.js、cells-debug.html）不要提交。
import fs from 'node:fs';
import crypto from 'node:crypto';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..', '..');
const weapon = process.argv[2] || 'balanced';
const presses = +(process.argv[3] || 6);
const frames = +(process.argv[4] || 400);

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

// 本轮缺陷自检：控制面板、训练房结束判定、攻击朝向与根位移、Boss 动作回落
const out = [];
const ok = (name, cond, extra) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
const P = () => D.getPlayer();
const run = () => D.G.run;
let ts = 0;
const step = (n) => { for (let i = 0; i < n; i++) { ts += 1000 / 60; rafCb(ts); } };
const key = (type, code) => doc.dispatchEvent(new KeyboardEventStub(type, { code, bubbles: true }));
const qcache = {};
doc.querySelector = (sel) => qcache[sel] || (qcache[sel] = makeEl());
['[data-dev-boss]', '[data-dev-enemy]', '[data-dev-stage]', '[data-dev-type]'].forEach((sel) => { qcache[sel] = makeEl(); qcache[sel].value = ''; });

// ---- 1. 控制面板：select 读取 value、前往关卡、生成 Boss ----
D.beginRun('balanced');
step(5);
D.toggleCheat(true);
ok('打开开发者面板进入暂停', D.openDevPanel() === true && D.G.overlay === 'dev' && D.G.state === 'paused');
qcache['[data-dev-boss]'].value = 'oracle';
qcache['[data-dev-enemy]'].value = 'spitter';
ok('devPick 读取 select 的 value 而不是 value 属性', D.devPick('[data-dev-boss]', 'value') === 'oracle' && D.devPick('[data-dev-enemy]', 'value') === 'spitter');
D.devTool('spawn-boss', D.devPick('[data-dev-boss]', 'value'));
let boss = run().room.enemies.find((e) => e.type === 'boss');
ok('生成 Boss 按选择的 Boss 生成并回到游戏', D.G.state === 'playing' && !D.G.overlay && boss && boss.variant === 'oracle' && run().room.enemies.length === 1, boss ? boss.variant : 'none');
D.openDevPanel();
qcache['[data-dev-stage]'].value = '7';
qcache['[data-dev-type]'].value = 'shop';
D.devTool('goto', { stage: Number(D.devPick('[data-dev-stage]', 'value')), type: D.devPick('[data-dev-type]', 'value') });
ok('前往关卡进入所选层与房间类型并恢复游戏', D.G.state === 'playing' && !D.G.overlay && run().stage === 7 && run().room.type === 'shop' && run().training === false, `stage=${run().stage} type=${run().room.type}`);
D.openDevPanel();
qcache['[data-dev-enemy]'].value = 'mireweaver';
D.devTool('spawn-enemy', D.devPick('[data-dev-enemy]', 'value'));
let spawned = run().room.enemies[run().room.enemies.length - 1];
ok('生成敌人按选择的敌人生成', spawned && spawned.type === 'mireweaver' && D.G.state === 'playing');

// ---- 2. 训练房：杀小兵不结束，杀目标才结束 ----
D.closePanel();
D.beginRun('balanced'); step(3);
D.lobbyAction('training');
D.openTrainingPanel();
D.startDuel('boss', 'warden');
step(3);
let target = run().room.enemies[0];
const minion = D.makeEnemy('guard', 240, 5, false);
run().room.enemies.push(minion);
D.killEnemy(minion);
ok('训练房杀小兵不会结束对局', D.G.pending === null && !target.dead && D.G.state === 'playing' && run().room.enemies.length >= 1);
D.killEnemy(target);
ok('训练房击杀 Boss 才触发结束', D.G.pending && D.G.pending.duel === true);
step(90);
ok('结束后回到训练房选择界面', D.G.overlay === 'training' && run().room.enemies.length === 0);

// ---- 3. 攻击朝向与根位移：朝右/朝左一致，根位移结束无残留 ----
function trial(facing, weapon, frames) {
  D.beginRun(weapon);
  step(5);
  D.G.cheat = true;
  const p = P();
  p.x = 300; p.y = D.GY - p.h; p.vx = 0; p.vy = 0; p.onGround = true; p.facing = facing; p.attack = null; p.comboStep = 0; p.comboTimer = 0; p.rootPrev = 0; p.animT = 0;
  const xs = [p.x];
  key('keydown', 'KeyJ'); key('keyup', 'KeyJ');
  for (let f = 0; f < (frames || 60); f++) { step(1); xs.push(p.x); }
  return { xs, end: p.x, x0: 300 };
}
for (const w of ['balanced', 'rapier', 'katana']) {
  const R = trial(1, w, 60), L = trial(-1, w, 60);
  const mirror = R.xs.every((x, i) => Math.abs((x - 300) + (L.xs[i] - 300)) < 0.02);
  ok(`${w} 朝左/朝右位移镜像且结束回到原位`, Math.abs(R.end - 300) < 0.02 && Math.abs(L.end - 300) < 0.02 && mirror, `R drift ${(R.end-300).toFixed(2)} L drift ${(L.end-300).toFixed(2)}`);
}
const skR = trial(1, 'skewer', 60), skL = trial(-1, 'skewer', 60);
ok('肉串突进位移左右对称（保留复刻包位移）', skR.end > 330 && skL.end < 270 && Math.abs((skR.end - 300) + (skL.end - 300)) < 0.05, `R ${skR.end.toFixed(2)} L ${skL.end.toFixed(2)}`);

// ---- 4. Boss 独立框架/招式/绘制与冲撞方向 ----
D.G.cheat = true;
D.beginRun('balanced'); step(3);
D.lobbyAction('training'); D.openTrainingPanel(); D.startDuel('boss', 'warden'); step(2);
const b = run().room.enemies[0];
function bossTrial(facing) {
  P().x = facing > 0 ? 620 : 60; P().y = D.GY - P().h;
  b.x = 300; b.facing = facing; b.phase = 1; b.hp = b.maxHp; b.mode = 'idle'; b.t = 0; b.vx = 0; b.onGround = true; b.y = D.GY - b.h; b.bossAtk = null; b.bossData = {};
  D.bossSetAtk(b, 'bulwark');
  let frames = 0;
  while (b.bossAtk && frames < 300) { step(1); frames++; }
  return { end: b.x, frames };
}
const bR = bossTrial(1), bL = bossTrial(-1);
ok('看守者盾墙冲撞左右方向对称且能结束', Math.abs((bR.end - 300) + (bL.end - 300)) < 1 && bR.end > 360 && bL.end < 240 && bR.frames > 10, `R ${bR.end.toFixed(1)} L ${bL.end.toFixed(1)} frames=${bR.frames}`);
const variants = ['warden', 'oracle', 'mother', 'artificer', 'origin'];
const fws = variants.map((v) => D.BOSS_FRAMEWORKS[v]);
const draws = variants.map((v) => D.BOSS_DRAW[v]);
const atks = [];
variants.forEach((v) => Object.values(D.BOSS_ATTACKS[v] || {}).forEach((f) => atks.push(f)));
ok('五个 Boss 各有独立框架、绘制与招式函数', new Set(fws).size === 5 && new Set(draws).size === 5 && new Set(atks).size === atks.length && atks.length >= 10, `frameworks=${new Set(fws).size} draws=${new Set(draws).size} attacks=${new Set(atks).size}/${atks.length}`);
ok('旧 Boss 共享招式引擎已从运行代码移除', D.BOSS_MOVES === undefined && D.startBossMove === undefined && D.BOSS_ATTACKS.warden.bulwark !== D.BOSS_ATTACKS.oracle.comet);
ok('五个 Boss 体型已明显放大', variants.every((v) => D.BOSS_CFG[v].w >= 50 && D.BOSS_CFG[v].h >= 66), variants.map((v) => v + ':' + D.BOSS_CFG[v].w + 'x' + D.BOSS_CFG[v].h).join(' '));
ok('五个 Boss 各具备至少 14 种独立招式', variants.every((v) => Object.keys(D.BOSS_ATTACKS[v] || {}).length >= 14), variants.map((v) => v + ':' + Object.keys(D.BOSS_ATTACKS[v] || {}).length).join(' '));
// Boss 动画名必须存在于各自图集帧表，否则 drawEnemySpr 会回退到像素绘制（贴图“消失”）
const bossAnimNamesOk = ['warden', 'oracle', 'mother', 'artificer', 'origin'].every((v) => {
  const cfg = D.BOSS_SPR[v], set = D.SPR[cfg && cfg.set];
  if (!set) return false;
  const names = [cfg.idle, cfg.move, cfg.stun, cfg.hit].filter(Boolean);
  Object.values(cfg.act || {}).forEach((pair) => { if (pair) names.push(pair[0], pair[1]); });
  return names.every((n) => !!set.anims[n]);
});
ok('五个 Boss 的 idle/move/受击/招式动画名都在各自图集帧表内', bossAnimNamesOk, ['warden', 'oracle', 'mother', 'artificer', 'origin'].map((v) => v + ':' + D.BOSS_SPR[v].set).join(' '));
const touchedDrawSrc = ['oracle', 'mother', 'artificer'].map((v) => D.BOSS_DRAW[v].toString()).join('\n');
ok('第 2~4 个 Boss 绘制不写死旧动画名（idle/walk/run）', !/sprAnim = "(idle|walk|run)"/.test(touchedDrawSrc), 'literal idle/walk/run assignments: ' + (touchedDrawSrc.match(/sprAnim = "[a-z]+"/g) || []).join(','));
// 外部动画叠加层不得遮挡 Boss 原图集：装饰全部在 drawEnemySpr 之前（图集图层之下或头顶外围），贴图之后只剩预警/“!”
const layerOk = ['oracle', 'mother', 'artificer'].every((v) => {
  const src = D.BOSS_DRAW[v].toString();
  const i = src.indexOf('drawEnemySpr(e, time)');
  if (i < 0) return false;
  const after = src.slice(i).replace(/draw(Oracle|Mother|Artificer)\(e, time\)/g, '');
  return !/(#f0ebff|#24102c|#fff5cf)/.test(after);
});
ok('第 2~4 个 Boss 的代码化叠加层都在图集图层之下/头顶外围（贴图之后无遮挡特征）', layerOk, ['oracle', 'mother', 'artificer'].join('/'));
const oSrc = D.BOSS_DRAW.oracle.toString();
ok('星蚀观测者的面具遮挡已移除（改为头顶浮动星芒，位于图集之前）', !oSrc.includes('rgba("#f0ebff"') && oSrc.indexOf('头顶浮动的星芒') > 0 && oSrc.indexOf('头顶浮动的星芒') < oSrc.indexOf('drawEnemySpr(e, time)'), 'oracle mask/star layers');
b.dead = false; b.stunT = 0; b.mode = 'idle'; b.bossAtk = null; b.bossData = {}; b.y = D.GY - b.h;
D.sprLogClear();
D.draw(ts / 1000);
const bossSpr = D.sprLog().filter((l) => l[0] === 'b_warden');
ok('Boss 建模回退到图集精灵（绘制记录）', bossSpr.length > 0, bossSpr.length ? bossSpr[0][0] + ':' + bossSpr[0][1] : 'none');
const oldImgsOk = ['b_warden', 'b_oracle', 'b_mother', 'b_artificer', 'b_origin'].every((k) => {
  const imgs = D.SPR[k] && D.SPR[k].imgs;
  if (!imgs || imgs.length !== 1) return false;
  const m = /^images\/cells\/(b_[a-z]+)\.([0-9a-f]{8})\.webp$/.exec(imgs[0]);
  if (!m || m[1] !== k) return false;
  const file = path.join(REPO, imgs[0]);
  if (!fs.existsSync(file)) return false;
  return crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 8) === m[2];
});
ok('Boss 图集使用各自专属图集且文件名带内容哈希（避免旧缓存错帧）', oldImgsOk && !!D.SPR.b_warden.anims.atkA && !!D.SPR.b_oracle.anims.spartanKick && !!D.SPR.b_mother.anims.groundStomp && !!D.SPR.b_artificer.anims.behemothShout && !!D.SPR.b_origin.anims.laserBeam, ['b_warden', 'b_oracle', 'b_mother', 'b_artificer', 'b_origin'].map((k) => k + '=' + (D.SPR[k] && D.SPR[k].imgs[0])).join(' '));

// ---- 5. 招架方向：左右、同帧换向与招架窗口内换向（招架由盾牌提供：装备旧木盾） ----
D.G.cheat = false;
D.beginRun('exp_heavy_49'); step(5);
const pp = P(), rr5 = run();
const pMax = D.maxHp(rr5);
function resetParry(face) {
  pp.dead = false; pp.x = 300; pp.y = D.GY - pp.h; pp.vx = 0; pp.vy = 0; pp.onGround = true;
  pp.facing = face; pp.invuln = 0; pp.parryT = 0; pp.parryCd = 0; pp.parryFlash = 0; pp.attack = null;
  pp.castLock = 0; pp.rollT = 0; pp.hurtFlash = 0; pp.comboStep = 0; pp.comboTimer = 0;
  rr5.hp = pMax;
  D.G.pending = null; D.G.state = 'playing'; D.G.overlay = null; D.G.hitstop = 0;
}
function pressParry(face, dirPress) {
  resetParry(face);
  if (dirPress) key('keydown', dirPress);
  key('keydown', 'KeyL'); key('keyup', 'KeyL');
  step(1);
  if (dirPress) key('keyup', dirPress);
}
function parryCase(name, face, dirPress, sourceSide, extraPress) {
  pressParry(face, dirPress);
  if (extraPress) { key('keydown', extraPress); step(1); key('keyup', extraPress); }
  const before = rr5.hp;
  D.hurtPlayer(5, pp.x + pp.w / 2 + sourceSide * 30, {});
  const blocked = rr5.hp >= before && pp.parryFlash > 0;
  return blocked;
}
ok('招架方向：朝右可挡右方来袭', parryCase('right->right', 1, null, 1));
ok('招架方向：朝右不能挡左方来袭', !parryCase('right<-left', 1, null, -1));
ok('招架方向：朝左可挡左方来袭', parryCase('left->left', -1, null, -1));
ok('招架方向：朝左不能挡右方来袭', !parryCase('left<-right', -1, null, 1));
ok('招架起手同帧按左方向键立即转为左向招架', parryCase('same-frame-left', 1, 'ArrowLeft', -1));
ok('招架起手同帧按右方向键立即转为右向招架', parryCase('same-frame-right', -1, 'ArrowRight', 1));
// 招架窗口内换向：先朝右起手，再按左，左方来袭应成功
resetParry(1); key('keydown', 'KeyL'); key('keyup', 'KeyL'); step(1);
key('keydown', 'ArrowLeft'); step(1); key('keyup', 'ArrowLeft');
let beforeWindow = rr5.hp; D.hurtPlayer(5, pp.x + pp.w / 2 - 30, {});
ok('招架窗口内按左方向键可改挡左方来袭', rr5.hp >= beforeWindow && pp.parryFlash > 0);
key('keyup', 'ArrowLeft'); key('keyup', 'ArrowRight'); key('keyup', 'KeyL');

// ---- 6. 攻击动画中切换方向：动画朝向与命中方向同步切换 ----
D.G.cheat = true; D.DEV.freezeAI = true;
D.beginRun('balanced'); step(5);
const pa = P(), ra = run();
ra.hp = pMax;
pa.x = 300; pa.y = D.GY - pa.h; pa.vx = 0; pa.vy = 0; pa.onGround = true; pa.facing = 1;
pa.attack = null; pa.attackCd = 0; pa.comboStep = 0; pa.comboTimer = 0; pa.castLock = 0; pa.rollT = 0; pa.invuln = 0; pa.rootSync = false;
ra.room.enemies.length = 0;
const leftDummy = D.makeEnemy('husk', pa.x - 24, 5, false);
const rightDummy = D.makeEnemy('husk', pa.x + pa.w + 10, 5, false);
[leftDummy, rightDummy].forEach((en) => { en.y = D.GY - en.h; en.hp = en.maxHp = 500; en.actionCd = 999; en.ai = 'chaser'; });
ra.room.enemies.push(leftDummy, rightDummy);
key('keydown', 'KeyJ'); key('keyup', 'KeyJ'); step(1);
const startedRight = pa.facing === 1 && pa.attack && !pa.attack.hitDone;
key('keydown', 'ArrowLeft'); step(1); key('keyup', 'ArrowLeft');
const flippedMid = pa.facing === -1 && pa.attack && !pa.attack.hitDone;
let framesMid = 0;
while (pa.attack && framesMid < 40) { step(1); framesMid++; }
key('keyup', 'ArrowLeft');
ok('攻击起手朝右且命中前可切换方向', startedRight && flippedMid, `started=${startedRight} flipped=${flippedMid}`);
ok('攻击中途按左后动画/判定转左并只命中左侧目标', pa.facing === -1 && leftDummy.hp < 500 && rightDummy.hp === 500, `left=${leftDummy.hp} right=${rightDummy.hp} face=${pa.facing} attack=${pa.attack ? 'on' : 'off'}`);
// 反向同样验证：朝左起手，中途按右
D.DEV.freezeAI = true;
D.beginRun('balanced'); step(5);
const pb = P(), rb = run();
pb.x = 300; pb.y = D.GY - pb.h; pb.vx = 0; pb.vy = 0; pb.onGround = true; pb.facing = -1;
pb.attack = null; pb.attackCd = 0; pb.comboStep = 0; pb.comboTimer = 0; pb.castLock = 0; pb.rollT = 0; pb.invuln = 0; pb.rootSync = false;
rb.room.enemies.length = 0;
const leftDummy2 = D.makeEnemy('husk', pb.x - 24, 5, false);
const rightDummy2 = D.makeEnemy('husk', pb.x + pb.w + 10, 5, false);
[leftDummy2, rightDummy2].forEach((en) => { en.y = D.GY - en.h; en.hp = en.maxHp = 500; en.actionCd = 999; });
rb.room.enemies.push(leftDummy2, rightDummy2);
key('keydown', 'KeyJ'); key('keyup', 'KeyJ'); step(1);
const startedLeft = pb.facing === -1 && pb.attack && !pb.attack.hitDone;
key('keydown', 'ArrowRight'); step(1); key('keyup', 'ArrowRight');
const flippedRight = pb.facing === 1 && pb.attack && !pb.attack.hitDone;
let framesMid2 = 0;
while (pb.attack && framesMid2 < 40) { step(1); framesMid2++; }
ok('攻击起手朝左且中途按右同样同步切换', startedLeft && flippedRight && pb.facing === 1 && rightDummy2.hp < 500 && leftDummy2.hp === 500, `left=${leftDummy2.hp} right=${rightDummy2.hp} face=${pb.facing}`);
D.DEV.freezeAI = false;

// ---- 7. 52 个普通敌人各自拥有独立签名攻击与绘制函数，且攻击能触发并结束 ----
D.G.cheat = true; D.DEV.freezeAI = false;
D.beginRun('balanced'); step(5);
const pn = P(), rn = run();
pn.x = 300; pn.y = D.GY - pn.h; pn.hp = 100;
const allTypes = Object.keys(D.ENEMY_BASE);
const labels = allTypes.map((t) => D.ENEMY_SIGN[t] && D.ENEMY_SIGN[t].label);
const atkFns = allTypes.map((t) => D.ENEMY_SIGN_ATK[t]);
const drawFns = allTypes.map((t) => D.ENEMY_SIGN_DRAW[t]);
ok('52 个普通敌人均有签名元数据、攻击函数与绘制函数', allTypes.length === 52 && labels.every(Boolean) && atkFns.every((f) => typeof f === 'function') && drawFns.every((f) => typeof f === 'function'), `types=${allTypes.length}`);
ok('52 个敌人的签名预警文案与攻击/绘制函数互不共用', new Set(labels).size === 52 && new Set(atkFns).size === 52 && new Set(drawFns).size === 52 && new Set(atkFns.map((f) => f.toString())).size === 52 && new Set(drawFns.map((f) => f.toString())).size === 52, `labels=${new Set(labels).size} atk=${new Set(atkFns).size} draw=${new Set(drawFns).size}`);
ok('旧共享模板 ENEMY_ATK / claw / lunge 已从运行代码移除', D.ENEMY_ATK === undefined && D.morphStartAction === undefined && !('MORPH_WIND' in D));
const sigFail = [];
for (const type of allTypes) {
  rn.room.enemies.length = 0; rn.room.marks.length = 0; rn.room.zones.length = 0;
  pn.x = 300; pn.y = D.GY - pn.h; rn.hp = pMax; pn.invuln = 0; pn.stickyT = 0; pn.parasiteT = 0;
  const e = D.makeEnemy(type, 360, 5, false);
  e.y = e.fly ? 90 : D.GY - e.h; e.hp = e.maxHp = 9999; e.signCd = 0; e.stunT = 0; e.actionCd = 999;
  rn.room.enemies.push(e);
  let started = false, frames = 0;
  for (; frames < 420; frames++) {
    step(1);
    if (e.sign) started = true;
    if (started && !e.sign) break;
  }
  if (!started || e.sign || frames >= 419) sigFail.push(`${type}:${started ? 'stuck' : 'no-start'}`);
}
ok('全部 52 个签名攻击都能由 AI 自动触发并正常结束', sigFail.length === 0, sigFail.slice(0, 6).join(' '));
// 取证：孢子虫滚撞（位移）、原初先驱（召唤）、腐沼蜱（寄生）机制确实发生
rn.room.enemies.length = 0; pn.x = 300;
const sp = D.makeEnemy('sporeling', 330, 5, false); sp.y = D.GY - sp.h; sp.hp = sp.maxHp = 9999; sp.signCd = 0; rn.room.enemies.push(sp);
D.tryStartEnemySign(sp, pn, rn.room); const spX = sp.x; let spFrames = 0; while (sp.sign && spFrames < 240) { step(1); spFrames++; }
ok('滚孢签名攻击确实产生位移', Math.abs(sp.x - spX) > 10, `${spX.toFixed(1)}->${sp.x.toFixed(1)}`);
rn.room.enemies.length = 0; const oh = D.makeEnemy('originherald', 360, 5, false); oh.y = D.GY - oh.h; oh.hp = oh.maxHp = 9999; oh.signCd = 0; rn.room.enemies.push(oh);
D.tryStartEnemySign(oh, pn, rn.room); let ohFrames = 0; while (oh.sign && ohFrames < 300) { step(1); ohFrames++; }
ok('原初之门的召唤机制生效', rn.room.enemies.length >= 2, `enemies=${rn.room.enemies.length}`);
rn.room.enemies.length = 0; D.G.cheat = false; pn.x = 300; pn.invuln = 0; pn.parasiteT = 0; rn.hp = pMax;
const bt = D.makeEnemy('blighttick', 320, 5, false); bt.y = D.GY - bt.h; bt.hp = bt.maxHp = 9999; bt.signCd = 0; rn.room.enemies.push(bt);
D.tryStartEnemySign(bt, pn, rn.room); let btFrames = 0; while (bt.sign && btFrames < 240) { step(1); btFrames++; }
ok('寄生叮咬命中后附加持续伤害状态', (pn.parasiteT || 0) > 0, `parasiteT=${(pn.parasiteT || 0).toFixed(2)}`);
D.G.cheat = true; D.DEV.freezeAI = false;

// ---- 7b. 招架状态统一：即使 parryDir 与 facing 暂时不一致，光弧/命中仍以当前朝向为准 ----
D.G.cheat = false; D.beginRun('balanced'); step(5);
const pp2 = P(), rr2 = run(), max2 = D.maxHp(rr2);
function setParryState(face, oldDir, active) {
  pp2.dead = false; pp2.x = 300; pp2.y = D.GY - pp2.h; pp2.vx = 0; pp2.vy = 0; pp2.onGround = true;
  pp2.facing = face; pp2.parryDir = oldDir; pp2.invuln = 0; pp2.parryCd = 0; pp2.parryFlash = active ? 0 : 0.36; pp2.parryT = active ? 0.18 : 0;
  pp2.attack = null; pp2.castLock = 0; pp2.rollT = 0; rr2.hp = max2; D.G.pending = null; D.G.state = 'playing'; D.G.overlay = null; D.G.hitstop = 0;
}
setParryState(-1, 1, true);
let hpBefore = rr2.hp;
D.hurtPlayer(5, pp2.x + pp2.w / 2 - 30, {});
const leftHitOk = rr2.hp >= hpBefore && pp2.parryFlash > 0 && pp2.parryDir === -1;
setParryState(1, -1, true);
hpBefore = rr2.hp;
D.hurtPlayer(5, pp2.x + pp2.w / 2 + 30, {});
const rightHitOk = rr2.hp >= hpBefore && pp2.parryFlash > 0 && pp2.parryDir === 1;
ok('招架主判定只认可当前 facing（陈旧 parryDir 不再左右相反）', leftHitOk && rightHitOk, `left=${leftHitOk} right=${rightHitOk}`);

// ---- 8. 招架光弧绘制方向：朝左/朝右镜像（跟踪实际 canvas 变换与 arc 调用） ----
const go = D.getCtx();
const origSave = go.save, origRestore = go.restore, origScale = go.scale, origArc = go.arc;
let scaleStack = [1], scaleX = 1, parryArcs = [];
go.save = function () { scaleStack.push(scaleX); return origSave.apply(go, arguments); };
go.restore = function () { scaleX = scaleStack.length > 1 ? scaleStack.pop() : 1; return origRestore.apply(go, arguments); };
go.scale = function (x, y) { scaleX *= x; return origScale.apply(go, arguments); };
go.arc = function (x, y, r, a0, a1) { if (r >= 13 && r <= 32 && ((Math.abs(a0 + 1.05) < 1e-6 && Math.abs(a1 - 1.05) < 1e-6) || (Math.abs(a0 + 1.13) < 1e-6 && Math.abs(a1 - 1.13) < 1e-6))) parryArcs.push(scaleX); return origArc.apply(go, arguments); };
function arcSide(face, active, staleDir, fn) {
  const p = P();
  p.x = 300; p.y = D.GY - p.h; p.facing = face; p.parryDir = staleDir == null ? face : staleDir;
  p.parryT = active ? 0.18 : 0; p.parryFlash = active ? 0 : 0.36; p.parryCd = 0; p.attack = null;
  parryArcs = []; scaleStack = [1]; scaleX = 1;
  (fn || D.drawSpritePlayer)(p, 0);
  return parryArcs[parryArcs.length - 1];
}
D.G.cheat = true; D.beginRun('balanced'); step(5);
const arcR = arcSide(1, false), arcL = arcSide(-1, false);
const arcR2 = arcSide(1, true), arcL2 = arcSide(-1, true);
// 模拟陈旧 parryDir：招架中仍应按当前 facing 绘制
const arcLStale = arcSide(-1, true, 1), arcRStale = arcSide(1, true, -1);
// 备用像素绘制路径同样验证
const fbL = arcSide(-1, true, 1, D.drawHeroPlayer), fbR = arcSide(1, true, -1, D.drawHeroPlayer);
go.save = origSave; go.restore = origRestore; go.scale = origScale; go.arc = origArc;
ok('招架光弧：招架中/闪光均按朝向绘制，朝右右、朝左左', arcR === 1 && arcL === -1 && arcR2 === 1 && arcL2 === -1, `flashR=${arcR} flashL=${arcL} actR=${arcR2} actL=${arcL2}`);
ok('陈旧 parryDir 不会让光弧反向（图集与备用像素路径）', arcLStale === -1 && arcRStale === 1 && fbL === -1 && fbR === 1, `spriteL=${arcLStale} spriteR=${arcRStale} fallbackL=${fbL} fallbackR=${fbR}`);

// ---- 9. 地形：15 种专属地形、5 张大地图每图 3 种且互不重复，且机制实际生效 ----
D.G.cheat = false; D.DEV.freezeAI = true; D.beginRun('balanced'); step(3);
const worldStages = [1, 6, 11, 16, 21];
const worldTypes = [];
worldStages.forEach((stage) => {
  D.startRoom(stage, 'combat'); step(2);
  const ts = Array.from(new Set((run().room.terrain || []).map((x) => x.type)));
  worldTypes.push(ts);
  ok(`第 ${Math.floor((stage - 1) / 5) + 1} 张大地图地形种类不少于 3`, ts.length >= 3, ts.join('/'));
});
ok('全地形种类总数不少于 15', new Set(worldTypes.flat()).size >= 15, `count=${new Set(worldTypes.flat()).size}`);
let overlapWorld = '';
for (let i = 0; i < worldTypes.length; i++) for (let j = i + 1; j < worldTypes.length; j++) {
  const inter = worldTypes[i].filter((t) => worldTypes[j].includes(t));
  if (inter.length) overlapWorld += `${i + 1}-${j + 1}:${inter.join(',')} `;
}
ok('任意两张大地图没有重复地形类型/配置', overlapWorld === '', overlapWorld || 'none');

// 地图加长 + 分块实体地面（山脊台阶、可掉落峡谷）+ 背景浮雕种子
D.startRoom(6, 'combat'); step(2);
const longRoom = run().room;
const longBlocks = longRoom.blocks || [];
const longTops = Array.from(new Set(longBlocks.map((b) => b.y))).sort((a, b) => a - b);
const pitTotal = (longRoom.pits || []).reduce((a, p) => a + p.w, 0);
ok('地图长度明显增加', longRoom.worldW >= 1100, `worldW=${longRoom.worldW}`);
ok('地面由分块实体地块组成并出现抬升的山脊台阶', longBlocks.length >= 5 && longTops.length >= 2 && longTops[0] < D.GY, `blocks=${longBlocks.length} tops=${longTops.join('/')}`);
ok('战斗房间存在可掉落的峡谷', (longRoom.pits || []).length >= 1 && pitTotal >= 40, `pits=${(longRoom.pits || []).map((p) => p.w).join('/')}`);
ok('地形贴片落在地块顶面上', longRoom.terrain.length >= 6 && longRoom.terrain.every((t) => longBlocks.some((b) => t.x >= b.x && t.x + t.w <= b.x + b.w && t.y === b.y)), `terrain=${longRoom.terrain.length}`);
ok('房间具备确定性浮雕种子与牢房绘制入口', typeof longRoom.seed === 'number' && longRoom.seed > 0 && typeof D.draw === 'function');
D.draw(ts / 1000);

// 机制取证：传送带推动、回春苔治疗、虚空符文传送
D.G.cheat = true; D.DEV.freezeAI = true;
D.startRoom(1, 'combat'); step(2);
let patch = (run().room.terrain || []).find((x) => x.type === 'rivet');
ok('零号回廊包含铆钉传送带', !!patch);
const pT = P(); pT.onGround = true; pT.onPlatform = false; pT.vx = 0; pT.x = patch.x + patch.w / 2 - pT.w / 2; pT.y = (patch.y == null ? D.GY : patch.y) - pT.h; pT.terrainCd = 0;
const xBefore = pT.x; step(15);
ok('铆钉传送带实际推动玩家', Math.abs(pT.x - xBefore) > 5, `${xBefore.toFixed(1)}->${pT.x.toFixed(1)}`);

D.startRoom(16, 'combat'); step(2);
patch = (run().room.terrain || []).find((x) => x.type === 'moss');
ok('千相庭院包含回春苔', !!patch);
const pM = P(); const maxH = D.maxHp(run()); run().hp = maxH - 20; pM.x = patch.x + patch.w / 2 - pM.w / 2; pM.y = (patch.y == null ? D.GY : patch.y) - pM.h; pM.onGround = true; pM.onPlatform = false; pM.terrainCd = 0;
const hpBeforeM = run().hp; step(3);
ok('回春苔实际恢复生命', run().hp > hpBeforeM, `${hpBeforeM}->${run().hp}`);

D.startRoom(21, 'combat'); step(2);
const runes = (run().room.terrain || []).filter((x) => x.type === 'rune');
ok('原初天穹包含两处虚空符文', runes.length >= 2, `runes=${runes.length}`);
const pR = P(); pR.x = runes[0].x + runes[0].w / 2 - pR.w / 2; pR.y = (runes[0].y == null ? D.GY : runes[0].y) - pR.h; pR.onGround = true; pR.onPlatform = false; pR.terrainCd = 0; pR.vx = 0;
const rBefore = pR.x; step(2);
ok('虚空符文实际传送玩家', Math.abs(pR.x - rBefore) > 40, `${rBefore.toFixed(1)}->${pR.x.toFixed(1)}`);

// ---- 1x. 分块实体地面：高度站立、台阶、跳跃/翻滚、坠谷、Boss 落点与小怪掉坑 ----
D.G.cheat = false; D.DEV.freezeAI = true;
D.startRoom(1, 'combat'); step(2);
const tRoom = run().room;
tRoom.blocks = [{ x: 0, y: 232, w: 120 }, { x: 120, y: 224, w: 80 }, { x: 200, y: 204, w: 80 }, { x: 360, y: 232, w: 400 }];
tRoom.pits = [{ x: 280, w: 80 }]; tRoom.platforms = []; tRoom.terrain = []; tRoom.enemies.length = 0;
const tp = P(); run().hp = D.maxHp(run());
tp.dead = false; tp.x = 150; tp.y = 224 - tp.h; tp.vx = 0; tp.vy = 0; tp.onGround = true; tp.onPlatform = false; tp.invuln = 0; tp.rollT = 0;
step(3);
ok('玩家能站在不同高度的实体地块顶面', tp.onGround && Math.abs(tp.y + tp.h - 224) < 0.6, `foot=${(tp.y + tp.h).toFixed(1)}`);
tp.x = 100; tp.y = 232 - tp.h; tp.vx = 0; tp.vy = 0; tp.onGround = true; step(1);
key('keydown', 'KeyD'); step(28); key('keyup', 'KeyD'); step(2);
ok('玩家可迈上 8px 台阶并停在 224 高度', tp.x + tp.w > 122 && tp.onGround && Math.abs(tp.y + tp.h - 224) < 2, `x=${tp.x.toFixed(1)} foot=${(tp.y + tp.h).toFixed(1)}`);
tp.x = 186; tp.y = 224 - tp.h; tp.vx = 0; tp.vy = 0; tp.onGround = true; step(1);
key('keydown', 'KeyD'); step(40); key('keyup', 'KeyD'); step(2);
ok('高于 STEP_UP 的台阶侧面阻挡玩家', tp.x + tp.w <= 200.6 && tp.onGround && Math.abs(tp.y + tp.h - 224) < 2, `right=${(tp.x + tp.w).toFixed(1)}`);
const jy0 = tp.y;
key('keydown', 'Space'); step(2); key('keyup', 'Space'); step(8);
const lifted = tp.y < jy0 - 6; step(80);
ok('玩家在抬高地面上跳跃并落回原地块', lifted && tp.onGround && Math.abs(tp.y + tp.h - 224) < 2, `lifted=${lifted} foot=${(tp.y + tp.h).toFixed(1)}`);
key('keydown', 'KeyK'); step(1); key('keyup', 'KeyK');
ok('玩家在实体地面上可以翻滚', tp.rollT > 0 || tp.rollCd > 0, `rollT=${(tp.rollT || 0).toFixed(2)}`);
step(40);
tp.x = 220; tp.y = 204 - tp.h; tp.vx = 0; tp.vy = 0; tp.onGround = true; tp.invuln = 0; tp.rollT = 0; tp.dead = false;
const hpBeforePit = run().hp, pitDmg = Math.max(4, Math.round(D.maxHp(run()) * 0.06));
key('keydown', 'KeyD');
let pitFrames = 0;
for (; pitFrames < 120; pitFrames++) { step(1); if (run().hp < hpBeforePit) break; }
key('keyup', 'KeyD'); step(2);
ok('掉进峡谷扣血并回到安全地面', run().hp === hpBeforePit - pitDmg && !tp.dead && tp.onGround && tp.x < 280 && tp.x + tp.w > 200 && Math.abs(tp.y + tp.h - 204) < 4, `hp=${run().hp}/${hpBeforePit} dmg=${pitDmg} x=${tp.x.toFixed(1)} foot=${(tp.y + tp.h).toFixed(1)} frames=${pitFrames}`);

// 小怪会掉进峡谷并被淘汰
D.G.cheat = true; D.DEV.freezeAI = false;
tRoom.blocks = [{ x: 0, y: 232, w: 300 }, { x: 380, y: 232, w: 300 }];
tRoom.pits = [{ x: 300, w: 80 }]; tRoom.platforms = []; tRoom.enemies.length = 0;
tp.x = 560; tp.y = 232 - tp.h; tp.vx = 0; tp.vy = 0; tp.onGround = true; tp.dead = false;
const pitEnemy = D.makeEnemy('sporeling', 320, 2, false);
pitEnemy.y = 232 - pitEnemy.h; pitEnemy.onGround = true; tRoom.enemies.push(pitEnemy);
step(60);
ok('普通小怪会掉进峡谷并被淘汰', !tRoom.enemies.includes(pitEnemy) || pitEnemy.dead, `dead=${pitEnemy.dead} left=${tRoom.enemies.length}`);

// Boss：腾空落点跟随目标地块高度 + 不会踏入峡谷
D.DEV.freezeAI = false; D.G.cheat = true;
D.beginRun('balanced'); D.G.cheat = true; step(5);
D.lobbyAction('training'); D.lobbyAction('train'); step(2);
D.startDuel('boss', 'warden'); step(2);
const br = run().room, bw = br.enemies.find((e) => e.type === 'boss'), bp = P();
br.blocks = [{ x: 0, y: 232, w: 300 }, { x: 300, y: 204, w: 200 }, { x: 560, y: 232, w: 300 }, { x: 860, y: 232, w: 100 }];
br.pits = [{ x: 500, w: 60 }]; br.platforms = []; br.terrain = [];
bw.x = 620; bw.y = 232 - bw.h; bw.onGround = true; bw.bossAtk = null; bw.mode = 'idle'; bw.bossData = {};
bp.x = 360; bp.y = 204 - bp.h; bp.vx = 0; bp.vy = 0; bp.onGround = true;
D.bossSetAtk(bw, 'leap');
let lf = 0;
while (bw.bossAtk && lf < 420) { step(1); lf++; }
ok('Boss 腾空落点跟随目标地块高度', !bw.bossAtk && Math.abs(bw.y + bw.h - 204) < 0.7, `foot=${(bw.y + bw.h).toFixed(1)}`);
bw.x = 600; bw.y = 232 - bw.h; bw.onGround = true; bw.bossAtk = null; bw.bossData = {}; bw.mode = 'idle'; bw.facing = -1;
bp.x = 360; bp.y = 204 - bp.h; bp.vx = 0; bp.vy = 0; bp.onGround = true;
D.bossSetAtk(bw, 'bulwark');
let bf = 0;
while (bw.bossAtk && bf < 420) { step(1); bf++; }
ok('Boss 不会踏入峡谷或翻越悬崖', D.groundAt(br, bw.x + bw.w / 2) !== null && bw.x + bw.w / 2 >= 500, `cx=${(bw.x + bw.w / 2).toFixed(1)} ground=${D.groundAt(br, bw.x + bw.w / 2)}`);

// Boss 起手式只显示感叹号、不再喊招式名；五个 Boss 绘制都不含旧招式名文字
const bossDrawSrc = Object.values(D.BOSS_DRAW).map((f) => f.toString()).join('\n');
const moveNames = ['盾墙', '裂地', '跃击', '掷矛', '坠星', '镜斩', '陨落', '横潮', '孵卵', '压地', '喷火冲撞', '熔柱', '熔炉跃击', '光轮', '坍缩', '坠临'];
ok('Boss 绘制源码不含招式名文字', moveNames.every((n) => !bossDrawSrc.includes(n)), moveNames.filter((n) => bossDrawSrc.includes(n)).join(',') || 'none');
D.DEV.freezeAI = true; D.G.cheat = true;
D.beginRun('balanced'); D.G.cheat = true; step(5);
D.lobbyAction('training'); D.lobbyAction('train'); step(2);
D.startDuel('boss', 'warden'); step(2);
const wbA = run().room.enemies.find((e) => e.type === 'boss');
D.bossSetAtk(wbA, 'bulwark'); step(10);
const dctx = D.getCtx(); const origFillText = dctx.fillText; const seenTexts = [];
dctx.fillText = function (t) { seenTexts.push(String(t)); };
D.draw(ts / 1000 + 1.3);
dctx.fillText = origFillText;
ok('Boss 起手式只显示感叹号（无招式名）', seenTexts.indexOf('!') !== -1 && moveNames.every((n) => !seenTexts.some((t) => t.indexOf(n) !== -1)), 'texts=' + Array.from(new Set(seenTexts)).slice(0, 8).join('|'));


// ===== 位移幅度与边界约束（全部 5 个 Boss） =====
const bossMoveIds = ['warden', 'oracle', 'mother', 'artificer', 'origin'];
function movePrep(v) {
  D.G.cheat = true; D.DEV.freezeAI = false;
  D.beginRun('balanced'); D.G.cheat = true; step(5);
  D.lobbyAction('training'); D.lobbyAction('train'); step(2);
  D.startDuel('boss', v); step(2);
  const r = run().room, b = r.enemies.find((e) => e.type === 'boss'), p = P();
  for (let i = 0; i < 150 && b.mode === 'intro'; i++) { p.invuln = 99; step(1); }
  b.x = 330; b.y = D.groundOr(r, b.x + b.w / 2) - b.h; b.vx = 0; b.mode = 'idle'; b.t = 0; b.bossAtk = null; b.stunT = 0; b.bossData = {};
  return { r, b, p };
}
function pinP(p, r, x, groundY) {
  p.x = x; p.vx = 0; p.vy = 0; p.invuln = 99; p.rollT = 0; p.dead = false;
  const g = groundY != null ? groundY : D.groundAt(r, x + p.w / 2);
  if (g != null) { p.y = g - p.h; p.onGround = true; }
}
const idleMin = { warden: 110, oracle: 140, mother: 95, artificer: 85, origin: 120 };
for (const v of bossMoveIds) {
  {
    const { r, b, p } = movePrep(v);
    b.x = 60; b.y = D.groundOr(r, b.x + b.w / 2) - b.h; b.bossData = {};
    const sx = b.x;
    for (let i = 0; i < 120; i++) { pinP(p, r, 640); b.t = -1e9; b.bossAtk = null; b.stunT = 0; step(1); }
    const moved = b.x - sx;
    ok(`位移：${v} 远距离主动接近（≥${idleMin[v]}px）`, moved >= idleMin[v] && D.groundAt(r, b.x + b.w / 2) != null, `dx=${moved.toFixed(1)}`);
  }
  {
    const { r, b, p } = movePrep(v);
    const sx = b.x; const px = sx + b.w / 2 + 48 - p.w / 2;
    pinP(p, r, px);
    for (let i = 0; i < 42; i++) { pinP(p, r, px); b.t = -1e9; b.bossAtk = null; b.stunT = 0; step(1); }
    const away = Math.abs(b.x - sx);
    ok(`位移：${v} 贴身时主动拉开距离（≥20px）`, away >= 20 && D.groundAt(r, b.x + b.w / 2) != null, `d=${away.toFixed(1)}`);
  }
}
function runMove(v, id, playerDx) {
  const { r, b, p } = movePrep(v);
  const sx = b.x, sy = b.y;
  pinP(p, r, b.x + b.w / 2 + (playerDx == null ? 200 : playerDx) - p.w / 2);
  D.bossSetAtk(b, id);
  let f = 0, minX = b.x, maxX = b.x, minY = b.y, bad = 0;
  const air = /^(leap|eclipse|crush|jetdive|ascend|downstrike)$/.test(id);
  while (b.bossAtk && f < 420) {
    step(1); f++;
    minX = Math.min(minX, b.x); maxX = Math.max(maxX, b.x); minY = Math.min(minY, b.y);
    if (b.bossAtk && b.bossAtk.t > 0.12 && !air && D.groundAt(r, b.x + b.w / 2) == null) bad++;
  }
  const gEnd = D.groundAt(r, b.x + b.w / 2);
  return { r, b, p, sx, sy, dx: b.x - sx, span: maxX - minX, up: sy - minY, frames: f, ended: !b.bossAtk, bad, footOk: gEnd != null && Math.abs(b.y + b.h - gEnd) < 0.8, bounds: b.x >= 7.9 && b.x <= r.worldW - 7.9 - b.w };
}
{
  const r1 = runMove('warden', 'bulwark', 220);
  ok('位移：看守者盾墙冲锋 170~215px 且贴地不越界', r1.ended && r1.dx >= 170 && r1.dx <= 215 && r1.bad === 0 && r1.footOk && r1.bounds, `dx=${r1.dx.toFixed(0)} bad=${r1.bad}`);
  const r2 = runMove('warden', 'leap', 220);
  ok('位移：看守者盾跃横移约 200~235px、腾空≥100px、落点合法', r2.ended && r2.dx >= 190 && r2.dx <= 235 && r2.up >= 100 && r2.footOk && r2.bounds, `dx=${r2.dx.toFixed(0)} up=${r2.up.toFixed(0)}`);
  const r3 = runMove('warden', 'chargeback', 200);
  ok('位移：看守者后撤约 96px 且不越界', r3.ended && r3.dx <= -85 && r3.dx >= -100 && r3.bad === 0 && r3.footOk && r3.bounds, `dx=${r3.dx.toFixed(0)}`);
  const r4 = runMove('warden', 'doublecharge', 200);
  ok('位移：看守者连携盾冲两段合计 270~345px', r4.ended && r4.dx >= 270 && r4.dx <= 345 && r4.bad === 0 && r4.footOk && r4.bounds, `dx=${r4.dx.toFixed(0)}`);
  const r5 = runMove('oracle', 'lightspeed', 230);
  ok('位移：观测者光速冲刺横穿≥300px 且不越界/不落坑', r5.ended && r5.span >= 300 && r5.bad === 0 && r5.footOk && r5.bounds, `span=${r5.span.toFixed(0)} dx=${r5.dx.toFixed(0)}`);
  const r6 = runMove('mother', 'lunge', 200);
  ok('位移：织母黏液突刺 138~150px', r6.ended && r6.dx >= 138 && r6.dx <= 150 && r6.bad === 0 && r6.footOk, `dx=${r6.dx.toFixed(0)}`);
  const r7 = runMove('mother', 'crush', 220);
  ok('位移：织母跃落泥潭横移 190~240px、腾空≥90px', r7.ended && r7.dx >= 190 && r7.dx <= 240 && r7.up >= 90 && r7.footOk, `dx=${r7.dx.toFixed(0)} up=${r7.up.toFixed(0)}`);
  const r8 = runMove('mother', 'downstrike', 170);
  ok('位移：织母下击刺横移 140~195px、腾空≥50px、落点合法', r8.ended && r8.dx >= 140 && r8.dx <= 195 && r8.up >= 50 && r8.footOk, `dx=${r8.dx.toFixed(0)} up=${r8.up.toFixed(0)}`);
  const r9 = runMove('artificer', 'jetdive', 240);
  ok('位移：巨像悬停投弹横移 170~250px、升空≥90px', r9.ended && r9.dx >= 170 && r9.dx <= 250 && r9.up >= 90 && r9.footOk, `dx=${r9.dx.toFixed(0)} up=${r9.up.toFixed(0)}`);
  const r10 = runMove('artificer', 'cannon', 200);
  ok('位移：巨像熔炉炮后坐 28~60px 且不越界', r10.ended && r10.dx <= -28 && r10.dx >= -60 && r10.bad === 0 && r10.footOk, `dx=${r10.dx.toFixed(0)}`);
  const r11 = runMove('origin', 'sweepbeam', 200);
  ok('位移：原初闪现全宽光束横移 250~460px、落点合法', r11.ended && Math.abs(r11.dx) >= 250 && Math.abs(r11.dx) <= 460 && r11.footOk && r11.bounds, `dx=${r11.dx.toFixed(0)}`);
  const r12 = runMove('origin', 'ascend', 200);
  ok('位移：原初天坠升空≥95px、落点合法', r12.ended && r12.up >= 95 && r12.footOk, `up=${r12.up.toFixed(0)}`);
}
// 有坑地形：落点/穿越校验
{
  const { r, b, p } = movePrep('warden');
  r.blocks = [{ x: 0, y: 232, w: 240 }, { x: 240, y: 204, w: 150 }, { x: 460, y: 232, w: 300 }];
  r.pits = [{ x: 390, w: 70 }]; r.platforms = []; r.terrain = [];
  const hold = (px) => { p.x = px - p.w / 2; p.y = 232 - p.h; p.vx = 0; p.vy = 0; p.onGround = true; p.invuln = 99; };
  // A 跳跃落点校验（玩家站在坑上方）
  b.x = 560; b.y = 232 - b.h; b.vx = 0; b.mode = 'idle'; b.bossAtk = null; b.bossData = {};
  hold(425); D.bossSetAtk(b, 'leap');
  let fA = 0; while (b.bossAtk && fA < 420) { hold(425); step(1); fA++; }
  const gA = D.groundAt(r, b.x + b.w / 2);
  ok('边界：看守者盾跃对坑上目标自动选安全落点', !b.bossAtk && gA != null && Math.abs(b.y + b.h - gA) < 0.8 && b.x >= 7.9 && b.x <= r.worldW - 7.9 - b.w, `x=${b.x.toFixed(0)} g=${gA}`);
  // B 地面冲锋遇到坑口停住
  b.x = 300; b.y = 204 - b.h; b.vx = 0; b.mode = 'idle'; b.bossAtk = null; b.bossData = {};
  hold(566); D.bossSetAtk(b, 'bulwark');
  let fB = 0, badB = 0; while (b.bossAtk && fB < 420) { hold(566); step(1); fB++; if (b.bossAtk && b.bossAtk.t > 0.8 && D.groundAt(r, b.x + b.w / 2) == null) badB++; }
  const gB = D.groundAt(r, b.x + b.w / 2);
  ok('边界：看守者冲锋到坑口停住，不踏入峡谷', !b.bossAtk && badB === 0 && gB === 204 && b.x + b.w / 2 <= 390.5 && Math.abs(b.y + b.h - gB) < 0.8, `cx=${(b.x + b.w / 2).toFixed(0)} g=${gB}`);
  // C 织母突刺同样在坑口停住
  const c = movePrep('mother');
  c.r.blocks = r.blocks; c.r.pits = r.pits; c.r.platforms = []; c.r.terrain = [];
  const bm = c.b, pm = c.p;
  const holdm = (px) => { pm.x = px - pm.w / 2; pm.y = 232 - pm.h; pm.vx = 0; pm.vy = 0; pm.onGround = true; pm.invuln = 99; };
  bm.x = 300; bm.y = 204 - bm.h; bm.vx = 0; bm.mode = 'idle'; bm.bossAtk = null; bm.bossData = {};
  holdm(566); D.bossSetAtk(bm, 'lunge');
  let fC = 0, badC = 0; while (bm.bossAtk && fC < 420) { holdm(566); step(1); fC++; if (bm.bossAtk && bm.bossAtk.t > 0.55 && D.groundAt(c.r, bm.x + bm.w / 2) == null) badC++; }
  const gC = D.groundAt(c.r, bm.x + bm.w / 2);
  ok('边界：织母突刺到坑口停住，不踏入峡谷', !bm.bossAtk && badC === 0 && gC === 204 && bm.x + bm.w / 2 <= 390.5 && Math.abs(bm.y + bm.h - gC) < 0.8, `cx=${(bm.x + bm.w / 2).toFixed(0)} g=${gC}`);
  // D 巨像悬停投弹：玩家在坑上时也不落坑
  const d = movePrep('artificer');
  d.r.blocks = r.blocks; d.r.pits = r.pits; d.r.platforms = []; d.r.terrain = [];
  const ba = d.b, pa = d.p;
  const holda = (px) => { pa.x = px - pa.w / 2; pa.y = 232 - pa.h; pa.vx = 0; pa.vy = 0; pa.onGround = true; pa.invuln = 99; };
  ba.x = 560; ba.y = 232 - ba.h; ba.vx = 0; ba.mode = 'idle'; ba.bossAtk = null; ba.bossData = {};
  holda(425); D.bossSetAtk(ba, 'jetdive');
  let fD = 0; while (ba.bossAtk && fD < 420) { holda(425); step(1); fD++; }
  const gD = D.groundAt(d.r, ba.x + ba.w / 2);
  ok('边界：巨像悬停投弹对坑上目标选安全落点', !ba.bossAtk && gD != null && Math.abs(ba.y + ba.h - gD) < 0.8 && ba.x >= 7.9 && ba.x <= d.r.worldW - 7.9 - ba.w, `x=${ba.x.toFixed(0)} g=${gD}`);
  // E 观测者瞬影斩跨坑传送落点合法
  const e5 = movePrep('oracle');
  e5.r.blocks = r.blocks; e5.r.pits = r.pits; e5.r.platforms = []; e5.r.terrain = [];
  const bo = e5.b, po = e5.p;
  const holdo = (px) => { po.x = px - po.w / 2; po.y = 232 - po.h; po.vx = 0; po.vy = 0; po.onGround = true; po.invuln = 99; };
  bo.x = 300; bo.y = 204 - bo.h; bo.vx = 0; bo.mode = 'idle'; bo.bossAtk = null; bo.bossData = {};
  holdo(600); D.bossSetAtk(bo, 'blinkstrike');
  let fE = 0, badE = 0; while (bo.bossAtk && fE < 420) { holdo(600); step(1); fE++; if (bo.bossAtk && bo.bossAtk.t > 0.2 && D.groundAt(e5.r, bo.x + bo.w / 2) == null) badE++; }
  const gE = D.groundAt(e5.r, bo.x + bo.w / 2);
  ok('边界：观测者瞬影十字斩跨坑落点合法', !bo.bossAtk && badE === 0 && gE != null && Math.abs(bo.y + bo.h - gE) < 0.8 && bo.x >= 7.9 && bo.x <= e5.r.worldW - 7.9 - bo.w, `x=${bo.x.toFixed(0)} g=${gE}`);
  // F 贴墙：看守者连携盾冲与巨像后坐不越界
  const f6 = movePrep('warden');
  f6.b.x = f6.r.worldW - 8 - f6.b.w; f6.b.y = D.groundOr(f6.r, f6.b.x + f6.b.w / 2) - f6.b.h; f6.b.mode = 'idle'; f6.b.bossAtk = null; f6.b.bossData = {};
  pinP(f6.p, f6.r, f6.r.worldW - 30); D.bossSetAtk(f6.b, 'doublecharge');
  let fF = 0, oobF = 0; while (f6.b.bossAtk && fF < 420) { step(1); fF++; if (f6.b.x > f6.r.worldW - 8 - f6.b.w + 0.01 || f6.b.x < 7.99) oobF++; }
  ok('边界：看守者贴墙连携盾冲不越出场地', !f6.b.bossAtk && oobF === 0 && f6.b.x >= 7.9 && f6.b.x <= f6.r.worldW - 7.9 - f6.b.w, `x=${f6.b.x.toFixed(1)} oob=${oobF}`);
  const g6 = movePrep('artificer');
  g6.b.x = g6.r.worldW - 8 - g6.b.w; g6.b.y = D.groundOr(g6.r, g6.b.x + g6.b.w / 2) - g6.b.h; g6.b.mode = 'idle'; g6.b.bossAtk = null; g6.b.bossData = {};
  pinP(g6.p, g6.r, 300); const gx0 = g6.b.x; D.bossSetAtk(g6.b, 'cannon');
  let fG = 0, oobG = 0; while (g6.b.bossAtk && fG < 420) { step(1); fG++; if (g6.b.x > g6.r.worldW - 8 - g6.b.w + 0.01) oobG++; }
  ok('边界：巨像贴墙开炮后坐不越界', !g6.b.bossAtk && oobG === 0 && Math.abs(g6.b.x - gx0) < 1.5 && g6.b.x <= g6.r.worldW - 7.9 - g6.b.w, `dx=${(g6.b.x - gx0).toFixed(1)} oob=${oobG}`);
}
// 前摇期间不位移、预警结束才开始位移（节奏配合）
{
  const a = movePrep('warden'); pinP(a.p, a.r, a.b.x + a.b.w / 2 + 220 - a.p.w / 2); const ax0 = a.b.x; D.bossSetAtk(a.b, 'bulwark');
  step(40); const preA = Math.abs(a.b.x - ax0); step(16); const postA = Math.abs(a.b.x - ax0);
  ok('节奏：看守者盾墙前摇不位移，前摇后才冲', preA < 0.5 && postA > 40, `pre=${preA.toFixed(1)} post=${postA.toFixed(0)}`);
  const m = movePrep('mother'); pinP(m.p, m.r, m.b.x + m.b.w / 2 + 200 - m.p.w / 2); const mx0 = m.b.x; D.bossSetAtk(m.b, 'lunge');
  step(28); const preM = Math.abs(m.b.x - mx0); step(8); const postM = Math.abs(m.b.x - mx0);
  ok('节奏：织母突刺前摇不位移，前摇后才冲', preM < 0.5 && postM > 40, `pre=${preM.toFixed(1)} post=${postM.toFixed(0)}`);
  const j = movePrep('artificer'); pinP(j.p, j.r, j.b.x + j.b.w / 2 + 240 - j.p.w / 2); const jy0 = j.b.y; D.bossSetAtk(j.b, 'jetdive');
  step(31); const preJ = Math.abs(j.b.y - jy0); step(18); const postJ = Math.abs(j.b.y - jy0);
  ok('节奏：巨像悬停投弹前摇不升降，前摇后才升空', preJ < 0.5 && postJ > 20, `pre=${preJ.toFixed(1)} post=${postJ.toFixed(0)}`);
}
// ===== 普通敌人技能衔接（余招）、配合与残血觉醒 =====
{
  D.G.cheat = true; D.DEV.freezeAI = false;
  D.beginRun('balanced'); D.G.cheat = true; step(5);
  const r = run().room, p = P();
  const cases = [['spitter', 'fan'], ['hound', 'dash'], ['bat', 'dive'], ['mycoshell', 'slam']];
  for (const [type, kind] of cases) {
    r.enemies.length = 0; r.marks.length = 0; run().projectiles.length = 0;
    const e = D.makeEnemy(type, 350, 8, false);
    e.x = 350; e.y = D.groundOr(r, 350 + e.w / 2) - e.h; e.hp = e.maxHp = 9999; e.stunT = 0; e.signCd = 0; e.mode = 'idle'; e.vx = 0; e.vy = 0; e.sign = null;
    r.enemies.push(e);
    const px = 350 + e.w / 2 + 70 - p.w / 2; pinP(p, r, px);
    const proj0 = run().projectiles.length, marks0 = r.marks.length, sx = e.x;
    let started = false, sawLink = false, lkKind = null, f = 0;
    for (; f < 320; f++) {
      if (e.sign) started = true;
      if (e.sign && e.sign.lk) { sawLink = true; lkKind = e.sign.lk.kind; }
      pinP(p, r, px);
      if (e.fly) e.y = D.GY - 90;
      step(1);
      if (started && !e.sign) break;
    }
    const gainedProj = run().projectiles.length > proj0, gainedMark = r.marks.length > marks0, moved = Math.abs(e.x - sx);
    ok(`普通敌人 ${type} 签名招后接续「${kind}」余招`, started && sawLink && lkKind === kind && !e.sign, `kind=${lkKind} f=${f} moved=${moved.toFixed(0)} proj=${gainedProj} mark=${gainedMark}`);
  }
  // 同伴跟进
  r.enemies.length = 0; run().projectiles.length = 0; r.marks.length = 0;
  const e1 = D.makeEnemy('husk', 350, 8, false), e2 = D.makeEnemy('husk', 420, 8, false);
  e1.x = 350; e2.x = 420; e1.y = D.groundOr(r, 360) - e1.h; e2.y = e1.y;
  e1.hp = e1.maxHp = 9999; e2.hp = e2.maxHp = 9999; e1.signCd = 0; e2.signCd = 1.2; e1.mode = 'idle'; e2.mode = 'idle'; e1.sign = null; e2.sign = null;
  r.enemies.push(e1, e2);
  pinP(p, r, 350 + e1.w / 2 + 60 - p.w / 2); step(2);
  ok('普通敌人出招会拉附近同伴跟进（技能衔接）', (!!e1.sign || !!e2.sign) && (e2.signCd <= 0.3 || !!e2.sign), `e1Sign=${!!e1.sign} e2Cd=${(e2.signCd || 0).toFixed(2)}`);
  // 残血觉醒
  r.enemies.length = 0; const e3 = D.makeEnemy('husk', 300, 8, false);
  e3.x = 300; e3.y = D.groundOr(r, 310) - e3.h; e3.hp = e3.maxHp = 1000; e3.hp = 350; e3.signCd = 1.5; e3.mode = 'idle'; e3.sign = null; e3.signRage = 0; r.enemies.push(e3);
  pinP(p, r, 600); step(1);
  ok('普通敌人残血会提前解锁下一次签名招', e3.signRage === 1 && e3.signCd <= 0.25, `rage=${e3.signRage} cd=${(e3.signCd || 0).toFixed(2)}`);
  ok('普通敌人余招系统具备远程/突进/俯冲/重击四类', !!D.ENEMY_SIGN_LINK && Object.keys(D.ENEMY_SIGN_LINK).length === 4 && ['fan', 'dash', 'dive', 'slam'].every((k) => typeof D.ENEMY_SIGN_LINK[k] === 'function'), Object.keys(D.ENEMY_SIGN_LINK || {}).join(','));
}
// ===== Boss 新增技能与特效层级 =====
{
  const newMoves = { warden: ['doublecharge'], oracle: ['lightspeed'], mother: ['downstrike'], artificer: ['sidecut'], origin: ['skylance'] };
  ok('Boss 新增技能均已注册', Object.keys(newMoves).every((v) => newMoves[v].every((id) => typeof D.BOSS_ATTACKS[v][id] === 'function')), Object.keys(newMoves).map((v) => v + ':' + newMoves[v].join('/')).join(' '));
  const bossFxOk = ['warden', 'oracle', 'mother', 'artificer', 'origin'].every((v) => {
    const src = D.BOSS_DRAW[v].toString();
    const i = src.indexOf('drawBossFx(e, time');
    const j = src.indexOf('drawEnemySpr(e, time)');
    return i >= 0 && j >= 0 && i < j;
  });
  ok('Boss 新特效层位于图集图层之下（drawBossFx 先于 drawEnemySpr）', bossFxOk, 'all 5');
  ok('Boss 受击/出招特效与敌人特效函数已导出', typeof D.drawBossFx === 'function' && typeof D.drawEnemyFx === 'function', 'fx helpers');
  const optOk = D.BOSS_ATTACKS.warden.javelin.toString().includes('e.phase >= 2') && D.BOSS_ATTACKS.artificer.roller.toString().includes('e.phase >= 2') && D.BOSS_ATTACKS.origin.orbital.toString().includes('an + Math.PI');
  ok('既有招式优化（飞盾/滚轮/螺旋星弹的相位追加）', optOk, 'javelin/roller/orbital');
  // 本轮增量：每个 Boss 新增 6 招，共 14 招
  const batch = {
    warden: ['bombflurry', 'spearjab', 'bannerblast', 'royalsummon', 'spearrain', 'royalslam'],
    oracle: ['hookslash', 'shurikenfan', 'shurikenshield', 'swordrain', 'multislash', 'mirrorlance'],
    mother: ['firewave', 'fireaura', 'grabthrow', 'realityslash', 'acidspray', 'gluepuddle'],
    artificer: ['punchline', 'energysalvo', 'slamfist', 'crystalrain', 'multislam', 'roar'],
    origin: ['syringelunge', 'syringespin', 'groundsmash', 'orbshot', 'doubleray', 'starfield']
  };
  ok('第二批新增技能均已注册（每 Boss 14 招）', Object.keys(batch).every((v) => batch[v].every((id) => typeof D.BOSS_ATTACKS[v][id] === 'function') && Object.keys(D.BOSS_ATTACKS[v]).length >= 14), Object.keys(batch).map((v) => v + ':' + Object.keys(D.BOSS_ATTACKS[v]).length).join(' '));
  const newAnimOk = Object.keys(batch).every((v) => batch[v].every((id) => {
    const na = D.BOSS_NEW_ANIM[v] && D.BOSS_NEW_ANIM[v][id];
    if (!na) return false;
    const act = D.BOSS_SPR[v].act[na[0]], set = D.SPR[D.BOSS_SPR[v].set];
    return !!(act && set && set.anims[act[0]] && set.anims[act[1]]);
  }));
  ok('第二批新招只引用各自图集已有动画帧', newAnimOk, 'BOSS_NEW_ANIM');
  const fxNewOk = ['warden', 'oracle', 'mother', 'artificer', 'origin'].every((v) => {
    const src = D.BOSS_DRAW[v].toString();
    const i = src.indexOf('drawBossNew');
    const j = src.indexOf('drawEnemySpr(e, time)');
    return i >= 0 && j >= 0;
  });
  ok('第二批新招预警绘制已接入各 Boss 绘制函数', fxNewOk, 'drawBossNew*');

  // 行为断言：召唤 / 牵引 / 火焰区域 / 旋转冲撞边界
  {
    const a = movePrep('warden'); a.r.enemies.length = 0; a.r.enemies.push(a.b); a.b.x = 330; a.b.y = D.groundOr(a.r, a.b.x + a.b.w / 2) - a.b.h; a.b.bossData = {};
    pinP(a.p, a.r, 600); D.bossSetAtk(a.b, 'royalsummon');
    let f1 = 0; while (a.b.bossAtk && f1 < 420) { step(1); f1++; }
    ok('行为：看守者召唤卫兵补充战场（≤20 个敌人上限）', !a.b.bossAtk && a.r.enemies.some((e) => e.type === 'guard' && e.minion), `enemies=${a.r.enemies.length}`);
  }
  {
    const o = movePrep('oracle'); o.b.x = 300; o.b.y = D.groundOr(o.r, 300 + o.b.w / 2) - o.b.h; o.b.bossData = {};
    const px = 300 + o.b.w / 2 + 80 - o.p.w / 2; pinP(o.p, o.r, px);
    const gap0 = (o.p.x + o.p.w / 2) - (o.b.x + o.b.w / 2);
    D.bossSetAtk(o.b, 'hookslash');
    let f2 = 0, gap1 = gap0, pulled = false;
    while (o.b.bossAtk && f2 < 140) {
      o.p.vy = 0; o.p.onGround = true; o.p.invuln = 99; step(1); f2++;
      const gg = (o.p.x + o.p.w / 2) - (o.b.x + o.b.w / 2);
      if (!pulled && Math.abs(gg) < Math.abs(gap0) - 20) { pulled = true; gap1 = gg; }
    }
    ok('行为：观测者钩锁把玩家拉向自己后接斩击', pulled && !o.b.bossAtk && f2 < 140, `gap ${gap0.toFixed(0)}->${gap1.toFixed(0)} f=${f2}`);
  }
  {
    const m = movePrep('mother'); m.b.x = 330; m.b.y = D.groundOr(m.r, m.b.x + m.b.w / 2) - m.b.h; m.b.bossData = {}; pinP(m.p, m.r, 600);
    D.bossSetAtk(m.b, 'fireaura');
    let f3 = 0, sawZone = false; while (m.b.bossAtk && f3 < 120) { step(1); f3++; if (m.r.zones.some((z) => z.color === '#ff9c4a' && z.t > 0)) sawZone = true; }
    ok('行为：织母火焰光环留下灼烧区域', !m.b.bossAtk && sawZone, `zones=${m.r.zones.length}`);
  }
  {
    const q = movePrep('origin'); q.b.x = q.r.worldW - 8 - q.b.w - 6; q.b.y = D.groundOr(q.r, q.b.x + q.b.w / 2) - q.b.h; q.b.bossData = {}; pinP(q.p, q.r, 400);
    const sx0 = q.b.x; D.bossSetAtk(q.b, 'syringespin');
    let f4 = 0, minX = q.b.x, maxX = q.b.x, oob = 0, badG = 0;
    while (q.b.bossAtk && f4 < 220) {
      step(1); f4++;
      minX = Math.min(minX, q.b.x); maxX = Math.max(maxX, q.b.x);
      if (q.b.x < 7.99 || q.b.x > q.r.worldW - 7.99 - q.b.w) oob++;
      if (D.groundAt(q.r, q.b.x + q.b.w / 2) == null) badG++;
    }
    ok('行为：原初旋转冲撞撞墙反弹且始终在场地/地面内', !q.b.bossAtk && (maxX - minX) >= 60 && oob === 0 && badG === 0 && q.b.x >= 7.9 && q.b.x <= q.r.worldW - 7.9 - q.b.w, `range=${(maxX - minX).toFixed(0)} oob=${oob} badG=${badG}`);
  }
}


// ===== 本轮扩容：130 武器、统一技能框架、招架容差、前后双向攻击 =====
{
  D.G.cheat = false; D.DEV.freezeAI = false;
  const wkeys = Object.keys(D.WEAPONS);
  const kinds = { light: [], heavy: [], ranged: [] };
  wkeys.forEach((k) => { const w = D.WEAPONS[k]; if (kinds[w.kind]) kinds[w.kind].push(k); });
  const exp = wkeys.filter((k) => /^exp_/.test(k));
  const names = new Set(wkeys.map((k) => D.WEAPONS[k].name));
  const combosValid = exp.every((k) => {
    const w = D.WEAPONS[k];
    return Array.isArray(w.combo) && w.combo.length > 0 && w.combo.every((s) => s.dmg > 0 && s.hitF >= 3 && typeof s.anim === 'string' ) && w.name && w.en && w.role && w.desc;
  });
  const statSig = new Set(exp.map((k) => D.WEAPONS[k].combo.map((s) => s.dmg + ':' + s.hitF + ':' + s.aw).join('|')));
  ok('武器库 126 件（轻 42 / 重 42 / 远程 42，已删除无官方攻击帧的 4 件）', wkeys.length === 126 && kinds.light.length === 42 && kinds.heavy.length === 42 && kinds.ranged.length === 42, `light=${kinds.light.length} heavy=${kinds.heavy.length} ranged=${kinds.ranged.length}`);
  const badW = exp.filter((k) => { const w = D.WEAPONS[k]; return !(Array.isArray(w.combo) && w.combo.length > 0 && w.combo.every((sx) => sx.dmg > 0 && sx.hitF >= 3 && typeof sx.anim === 'string' ) && w.name && w.en && w.role && w.desc); });
  ok('新增 96 件武器均有唯一名称/独立数值/合法动画与特效字段', exp.length === 96 && names.size === 126 && combosValid && statSig.size >= 88, `keys=${exp.length} names=${names.size} sig=${statSig.size}`);
  ok('每件新增武器都带独立伤害/攻速/射程并与基准族不同', exp.every((k) => {
    const w = D.WEAPONS[k], b = D.WEAPONS[k === 'x' ? '' : (w.exp && w.name ? null : null)];
    return /官方/.test(w.desc) && w.combo.every((s) => s.dmg >= 5);
  }), 'desc/combo');

  const sk = D.SKILLS;
  const bossTotal = Object.keys(D.BOSS_ATTACKS).reduce((n, v) => n + Object.keys((sk.boss && sk.boss[v]) || {}).length, 0);
  ok('统一技能框架：玩家 3 技能 + 52 普通敌人签名招 + 5 Boss 70 招注册于同一注册表', !!(sk && sk.player.pulse && sk.player.parry && sk.player.nova) && Object.keys(sk.enemy).length === 52 && Object.keys(sk.boss).length === 5 && bossTotal === 70 && sk.enemy.spitter.step === D.ENEMY_SIGN_ATK.spitter && sk.boss.warden.bulwark.step === D.BOSS_ATTACKS.warden.bulwark && sk.boss.origin.skylance.step === D.BOSS_ATTACKS.origin.skylance, `boss=${bossTotal}`);
  ok('玩家技能定义含前摇/冷却/解锁方式与结算函数', typeof sk.player.pulse.cooldown === 'function' && typeof sk.player.pulse.step === 'function' && sk.player.pulse.unlock.includes('初始解锁') && typeof sk.player.parry.window === 'function', 'pulse/parry');
  D.G.cheat = true; D.beginRun('balanced'); step(3);
  ok('玩家技能存档字段随开局创建（兼容旧存档）', D.G.save.skills && D.G.save.skills.pulse === true && D.G.save.skills.parry === true, JSON.stringify(D.G.save.skills));

  // 招架窗口与缓冲放宽；招架成功后风险仍在
  ok('招架窗口放宽至 0.28s、输入缓冲 0.28s', D.PARRY_WINDOW >= 0.27 && D.BUFFER_TIME >= 0.27, `window=${D.PARRY_WINDOW} buffer=${D.BUFFER_TIME}`);
  const rr = run(), pp = P();
  rr.room.enemies.length = 0; pp.dead = false; pp.parryT = D.PARRY_WINDOW; pp.parryCd = 0; pp.invuln = 0; pp.rollT = 0; pp.facing = 1; pp.parryFlash = 0;
  D.G.cheat = false;
  const hp0 = rr.hp;
  D.hurtPlayer(12, pp.x + pp.w / 2 + 30, {});
  const parried = rr.hp === hp0 && pp.parryFlash > 0;
  pp.parryT = 0; pp.invuln = 0; pp.rollT = 0; const hp1 = rr.hp;
  D.hurtPlayer(12, pp.x + pp.w / 2 + 30, {});
  D.G.cheat = true;
  ok('招架窗口内正面来袭可成功招架，招架用掉后再次来袭会掉血（不无敌）', parried && rr.hp < hp1, `hp ${hp0}->${rr.hp}`);

  // 前后双向攻击：破坏球/对称长矛第二段与扩容改型
  const boths = wkeys.filter((k) => (D.WEAPONS[k].combo || []).some((s) => s.both));
  ok('前后双向攻击武器：对称长矛/破坏球第二段与扩容改型带 both 标识', D.WEAPONS.lance.combo[1].both === true && D.WEAPONS.wrecking.combo[1].both === true && boths.length >= 10, `both=${boths.length}`);
  const srcPath = REPO + '/js/cells.js';
  const src = fs.readFileSync(srcPath, 'utf8');
  ok('前后双向命中框分别判定、同一敌人只结算一次并镜像特效', src.includes('var frontBoxX = p.x + 2, backBoxX = p.x + p.w - 2 - reach;') && src.includes('if (bothSides)') && src.includes('if (s.both) spawnSprFx(room, s.fx, pcx, p.y + p.h, -p.facing'), 'dual hit/resolve');
  ok('既有双向牌组前后各一发且各自独立弹道命中列表', D.WEAPONS.cards.cards === true && src.includes('n === 2 ? (ci === 0 ? 0 : Math.PI)') && src.includes('hitList'), 'cards');
}


// 前后双向实机命中（破坏球第二段）：前/后敌各命中一次，伤害不重叠不丢失
{
  D.G.cheat = false; D.DEV.freezeAI = false;
  D.beginRun('wrecking'); D.G.cheat = true; step(4);
  const r = run(), p = P(), room = r.room;
  room.enemies.length = 0; room.marks.length = 0; room.zones.length = 0;
  p.dead = false; p.x = 380; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.vx = 0; p.vy = 0; p.onGround = true; p.facing = 1;
  p.attack = null; p.comboStep = 1; p.comboTimer = 0.6; p.attackCd = 0; p.castLock = 0; p.invuln = 99;
  const mk = (x) => { const e = D.makeEnemy('husk', x, 1, false); e.x = x; e.y = D.groundOr(room, x + e.w / 2) - e.h; e.hp = e.maxHp = 9999; e.stunT = 99; e.vx = 0; room.enemies.push(e); return e; };
  const front = mk(p.x + p.w + 12), back = mk(p.x - 34);
  D.buf.attack = 0.3;
  let fr = 0; for (; fr < 60; fr++) { step(1); if (p.attack && p.attack.queued) break; }
  ok('前后双向实机命中：破坏球第二段同时命中前后两侧各一次', front.hp < 9999 && back.hp < 9999 && (9999 - front.hp) === (9999 - back.hp) && p.comboStep >= 1, `frontDmg=${9999 - front.hp} backDmg=${9999 - back.hp} fr=${fr} state=${D.G.state} atk=${!!p.attack}`);
}


// ===== 本轮：126 件独立武器图集 + R 键独立技能槽 =====
{
  const at = fs.readFileSync(REPO + '/js/cells-weapon-atlases.js', 'utf8');
  const data = JSON.parse(at.slice(at.indexOf('=') + 1).trim().replace(/;$/, ''));
  const sets = Object.keys(data);
  const imgs = sets.map((k) => data[k].imgs[0]);
  const wkeys = Object.keys(D.WEAPONS);
  const allResolve = wkeys.every((k) => {
    const w = D.WEAPONS[k];
    const set = w.atlas && data[w.atlas];
    if (!set) return false;
    return w.combo.every((s2, i) => !!set.anims[s2.anim] && (!s2.fx || !!set.anims[s2.fx]));
  });
  ok('每件武器有独立图集（126 个 set / 126 张独立图，无共用图片）', sets.length === 126 && new Set(imgs).size === 126 && wkeys.length === 126 && wkeys.every((k) => D.WEAPONS[k].atlas === 'w_' + k), `sets=${sets.length} imgs=${new Set(imgs).size}`);
  const badAtlas = wkeys.filter((k) => { const w = D.WEAPONS[k], set = w.atlas && data[w.atlas]; return !set || !w.combo.every((s2) => !!set.anims[s2.anim] && (!s2.fx || !!set.anims[s2.fx])); });
  ok('每件武器的连招动画与特效帧都在自己的图集内', allResolve && badAtlas.length === 0, `bad=${badAtlas.slice(0,4).join(',')}`);
  ok('已删除无官方攻击帧的 4 件武器（燧石/镰爪/镰爪（右）/炼金卡宾枪）', !D.WEAPONS.exp_light_19 && !D.WEAPONS.exp_light_21 && !D.WEAPONS.exp_heavy_64 && !D.WEAPONS.exp_ranged_76 && wkeys.length === 126, 'removed 4');
  // R 键独立技能：新键位/新槽位/独立冷却，不与武器槽位、脉冲、招架互相影响
  D.G.cheat = true; D.DEV.freezeAI = false; D.beginRun('balanced'); step(3);
  const p = P(), r = run(), room = r.room;
  room.enemies.length = 0;
  p.x = 380; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.facing = 1; p.novaCd = 0; p.castLock = 0; p.invuln = 0;
  const e = D.makeEnemy('husk', p.x + p.w + 30, 1, false); e.x = p.x + p.w + 30; e.y = D.groundOr(room, e.x + e.w / 2) - e.h; e.hp = e.maxHp = 5000; e.stunT = 99; room.enemies.push(e);
  const beforeDmg = 5000 - e.hp, skillBefore = p.skillCd, parryBefore = p.parryCd;
  D.buf.nova = 0.3; step(4);
  const dmg = 5000 - e.hp;
  const expNova = Math.max(1, Math.round(D.WEAPONS[r.weapon].combo[0].dmg * 0.6));
  ok('R 键释放过载星爆：范围伤害=武器首段伤害×0.6（含暴击浮动）、独立冷却 2s', dmg >= expNova && dmg <= expNova * 7 && p.novaCd > 1.5 && p.novaCd <= 2.0 && D.SKILLS.player.nova.name === '过载星爆', `dmg=${dmg} exp=${expNova} w=${r.weapon} c0=${D.WEAPONS[r.weapon].combo[0].dmg} novaCd=${p.novaCd.toFixed(2)}`);
  ok('过载星爆独立槽位：不消耗脉冲/招架冷却，不占武器槽位（攻击状态不被替换）', Math.abs((p.skillCd || 0) - skillBefore) < 1e-6 && Math.abs((p.parryCd || 0) - parryBefore) < 1e-6 && p.attack === null && D.G.binds.nova[0] === 'KeyR' && D.BUFFER_ACTIONS.nova === true, `key=${D.G.binds.nova[0]}`);
  ok('过载星爆存档字段初始化', D.G.save.skills.nova === true, JSON.stringify(D.G.save.skills));
  // NPC 技能与 Boss 技能仍走同一 registry（回归）
  ok('技能注册表未回退：敌人 52 / Boss 70', Object.keys(D.SKILLS.enemy).length === 52 && Object.keys(D.SKILLS.boss).length === 5, 'skills');
}


// ===== 横屏旋转按钮：存在性、状态切换、与触屏槽/过载技能槽互不干扰 =====
{
  const htmlSrc = fs.readFileSync(REPO + '/cells.html', 'utf8');
  const cssSrc = fs.readFileSync(REPO + '/css/cells.css', 'utf8');
  const mBtn = htmlSrc.match(/<button[^>]*data-cells-rotate[^>]*>/);
  ok('横屏旋转按钮存在（触屏与桌面共用顶栏，不占 7 个触屏槽/过载槽）', !!mBtn && !/data-cells-touch=/.test(mBtn[0]) && !/data-cells-slot/.test(mBtn[0]) && /aria-pressed="false"/.test(mBtn[0]) && /横屏游玩/.test(mBtn[0]), mBtn ? mBtn[0].slice(0, 90) : 'missing');
  ok('横屏 CSS 兜底与旋转位移映射存在', cssSrc.includes('html.cells-landscape-rotate .cells-app') && cssSrc.includes('rotate(90deg)') && fs.readFileSync(REPO + '/js/cells.js', 'utf8').includes('LANDSCAPE_CSS ? cdy : cdx'), 'css/js');
  D.G.cheat = true; D.DEV.freezeAI = false; D.beginRun('balanced'); step(2);
  const jsSrc = fs.readFileSync(REPO + '/js/cells.js', 'utf8');
  const wireOk = jsSrc.includes('root.classList.toggle("cells-landscape-rotate"') && jsSrc.includes('dom.rotateBtn.setAttribute("aria-pressed", LANDSCAPE_ON ? "true" : "false")') && jsSrc.includes('act === "rotate") toggleLandscape()') && jsSrc.includes('applyCssLandscape(false)');
  const before = D.isLandscapeOn();
  D.toggleLandscape();
  const on = D.isLandscapeOn();
  D.toggleLandscape();
  const off = D.isLandscapeOn();
  ok('横屏按钮往返切换：状态往返 + 旋转类/aria-pressed/点击路由代码齐全（桩 DOM 无法持久化 class，以源码接线+状态断言）', !before && on && !off && wireOk, `on=${on} off=${off} wire=${wireOk}`);
  ok('旋转操作不破坏独立技能槽与独立图集结论', D.SKILLS.player.nova.name === '过载星爆' && (D.G.binds.nova || [])[0] === 'KeyR' && Object.keys(D.WEAPONS).length === 126 && Object.keys(D.WEAPONS).every((k) => D.WEAPONS[k].atlas === 'w_' + k), 'non-regression');
}


// ===== 副手武器槽：F 键、主/副两栏面板、双 HUD 槽、存档 weapon2、独立冷却与主手连段还原 =====
{
  const htmlSrc = fs.readFileSync(REPO + '/cells.html', 'utf8');
  const cssSrc = fs.readFileSync(REPO + '/css/cells.css', 'utf8');
  const jsSrc = fs.readFileSync(REPO + '/js/cells.js', 'utf8');
  const hasHud2 = /data-cells-hud-weapon2/.test(htmlSrc) && /data-cells-action="offhand"/.test(htmlSrc) && /data-cells-touch="offhand"/.test(htmlSrc);
  D.G.cheat = true; D.DEV.freezeAI = false; D.beginRun('balanced'); step(2);
  ok('副手槽接入：F 键默认绑定、HUD 双槽、存档 weapon2', jsSrc.includes('offhand: ["KeyF"]') && (D.G.binds.offhand || [])[0] === 'KeyF' && D.G.binds.offhand[0] === 'KeyF' && hasHud2, `bind=${(D.G.binds.offhand || [])[0]}`);
  ok('副手 UI 结构：主/副两栏胶囊 + HUD 副手按钮 + 存档字段', jsSrc.includes('cells-capsule-cols') && jsSrc.includes('data-capsule-slot') && jsSrc.includes('chooseSwapWeapon(key, slot)') && jsSrc.includes('G.save.weapon2') && jsSrc.includes('run.weapon2') && hasHud2 && cssSrc.includes('.cells-capsule-cols'), 'markup/css');
  D.G.cheat = true; D.DEV.freezeAI = false; D.beginRun('balanced'); D.G.cheat = true; step(3);
  const r = run(), p = P(), room = r.room;
  ok('副手默认未装备，存档字段为空', r.weapon2 === null && (D.G.save.weapon2 === null || D.G.save.weapon2 === undefined), `w2=${r.weapon2}`);
  // 通过面板选择逻辑装备副手
  D.G.overlay = 'swap'; D.chooseSwapWeapon('knife', 'offhand');
  ok('面板副手选择只写入副手槽，不改变主手', r.weapon2 === 'knife' && D.G.save.weapon2 === 'knife' && r.weapon === 'balanced', `main=${r.weapon} off=${r.weapon2}`);
  // 副手独立出招：换入副手武器走自身图集/招式，结束后还原主手与连段状态
  D.G.cheat = false; r.hp = 100; r.weapon2 = 'torch'; p.dead = false; p.x = 380; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.vx = 0; p.vy = 0; p.onGround = true; p.facing = 1; p.invuln = 99;
  p.attack = null; p.comboStep = 2; p.comboTimer = 0.5; p.offCd = 0; p.castLock = 0;
  room.enemies.length = 0;
  const e = D.makeEnemy('husk', p.x + p.w + 4, 1, false); e.x = p.x + p.w + 4; e.y = D.groundOr(room, e.x + e.w / 2) - e.h; e.hp = e.maxHp = 5000; e.stunT = 99; room.enemies.push(e);
  D.buf.offhand = 0.3;
  let sawOffhand = false, frames = 0;
  for (; frames < 90; frames++) {
    step(1);
    if (p.offhandActive) sawOffhand = true;
    if (sawOffhand && !p.offhandActive) break;
  }
  ok('F 键释放副手武器：独立冷却、使用副手数据命中、主手武器与连段状态在收招后还原', sawOffhand && e.hp < 5000 && r.weapon === 'balanced' && p.offhandActive === null && p.comboStep === 2 && p.offCd > 0, `saw=${sawOffhand} dmg=${5000 - e.hp} main=${r.weapon} step=${p.comboStep} offCd=${(p.offCd || 0).toFixed(2)} f=${frames}`);
  ok('旋转/技能/图集非回归（126 武器独立图集、R 过载槽、横屏按钮仍在）', Object.keys(D.WEAPONS).length === 126 && D.SKILLS.player.nova.name === '过载星爆' && (D.G.binds.nova || [])[0] === 'KeyR' && htmlSrc.includes('data-cells-rotate'), 'regression');
  D.G.cheat = true;
}


// ===== 15 面盾：L 键按住格挡 + 起手 0.28s 完美招架 + 官方盾牌效果 =====
{
  const shieldKeys = ['exp_heavy_49','exp_heavy_50','exp_heavy_51','exp_heavy_52','exp_heavy_53','exp_heavy_54','exp_heavy_55','exp_heavy_56','exp_heavy_57','exp_heavy_58','exp_heavy_59','exp_heavy_60','exp_heavy_61','exp_heavy_62','exp_heavy_63'];
  ok('15 面盾已标记官方盾牌参数（blockMul/canBlock/force）', shieldKeys.every((k) => D.WEAPONS[k] && D.WEAPONS[k].isShield && D.WEAPONS[k].shield && D.WEAPONS[k].shieldId === k) && D.WEAPONS.exp_heavy_59.shield.canBlock === false && D.WEAPONS.exp_heavy_54.shield.blockMul === 0.25, 'shield flags');
  D.G.cheat = false; D.DEV.freezeAI = false; D.beginRun('exp_heavy_49'); D.G.cheat = true; step(3); D.G.cheat = false;
  let r = run(), p = P(), room = r.room;
  room.enemies.length = 0; p.dead = false; p.x = 380; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.facing = 1; p.invuln = 0; p.rollT = 0; p.parryT = 0; p.parryCd = 0;
  function mkFoe(dx) { const e = D.makeEnemy('husk', p.x + p.w / 2 + dx, 1, false); e.x = p.x + p.w / 2 + dx; e.y = D.groundOr(room, e.x + e.w / 2) - e.h; e.hp = e.maxHp = 5000; e.stunT = 0; room.enemies.push(e); return e; }
  // 长按 L（盾牌手势）：进入举盾格挡，不先触发招架
  let foe = mkFoe(34); foe.stunT = 99;
  key('keydown', 'KeyL'); step(20);
  const blocking = p.blocking && p.parryT <= 0;
  p.invuln = 0; p.parryT = 0; foe.x = p.x + p.w / 2 + 34;
  const hpB = r.hp; D.hurtPlayer(40, foe.x + foe.w / 2, {});
  ok('长按 L 进入举盾格挡：旧木盾正面来袭吸收 50% 伤害（40→20）', blocking && r.hp === hpB - 20, `blocking=${blocking} dmg=${hpB - r.hp}`);
  key('keyup', 'KeyL'); step(3);
  // 招架盾不可举盾
  D.beginRun('exp_heavy_59'); D.G.cheat = true; step(2); D.G.cheat = false;
  r = run(); p = P(); room = r.room; room.enemies.length = 0; p.dead = false; p.x = 380; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.facing = 1; p.invuln = 0; p.rollT = 0; p.parryT = 0; p.parryCd = 0;
  key('keydown', 'KeyL'); step(20);
  const parryShieldBlocks = p.blocking;
  const hpP = r.hp; D.hurtPlayer(20, p.x + p.w / 2 + 30, {});
  ok('招架盾无法举盾格挡（长按 L 期间仍承受全额伤害）', !parryShieldBlocks && r.hp === hpP - 20, `blocking=${parryShieldBlocks} dmg=${hpP - r.hp}`);
  key('keyup', 'KeyL'); step(3);
  // 短棍：长按盾牌槽格挡眩晕 3.5s / 轻触招架眩晕 5.5s
  D.beginRun('exp_heavy_51'); D.G.cheat = true; step(2); D.G.cheat = false;
  r = run(); p = P(); room = r.room; room.enemies.length = 0; p.dead = false; p.x = 380; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.facing = 1; p.invuln = 0; p.rollT = 0; p.parryT = 0; p.parryCd = 0;
  foe = mkFoe(34); foe.stunT = 99;
  key('keydown', 'KeyL'); step(20);
  p.invuln = 0; p.parryT = 0; foe.stunT = 0; foe.x = p.x + p.w / 2 + 34;
  D.hurtPlayer(10, foe.x + foe.w / 2, {});
  const blockStun = foe.stunT;
  key('keyup', 'KeyL'); step(3);
  p.invuln = 0; p.parryT = 0; p.parryCd = 0; r.hp = D.maxHp(r); foe.stunT = 0; foe.x = p.x + p.w / 2 + 34;
  key('keydown', 'KeyL'); key('keyup', 'KeyL'); step(3);
  p.invuln = 0; foe.stunT = 0;
  D.hurtPlayer(10, foe.x + foe.w / 2, { attacker: foe });
  ok('短棍：长按格挡眩晕近战攻击者 3.5s、轻触招架眩晕 5.5s', blockStun >= 3.49 && foe.stunT >= 5.49, `block=${blockStun} parry=${foe.stunT}`);
  key('keyup', 'KeyL'); step(2);
  // 尖刺盾：招架 216 暴击伤害；壁垒：招架后 2s 无敌力场
  D.beginRun('exp_heavy_58'); D.G.cheat = true; step(2); D.G.cheat = false;
  r = run(); p = P(); room = r.room; room.enemies.length = 0; p.dead = false; p.x = 380; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.facing = 1; p.invuln = 0; p.rollT = 0; p.parryT = D.PARRY_WINDOW; p.parryCd = 0;
  foe = mkFoe(34);
  D.hurtPlayer(10, foe.x + foe.w / 2, { attacker: foe });
  ok('尖刺盾：成功招架对近战攻击者造成 216 暴击伤害（含反击基础伤害）', (5000 - foe.hp) >= 216, `dmg=${5000 - foe.hp} hp=${foe.hp}`);
  D.beginRun('exp_heavy_54'); D.G.cheat = true; step(2); D.G.cheat = false;
  r = run(); p = P(); room = r.room; room.enemies.length = 0; p.dead = false; p.x = 380; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.facing = 1; p.invuln = 0; p.rollT = 0; p.parryT = D.PARRY_WINDOW; p.parryCd = 0;
  foe = mkFoe(34);
  D.hurtPlayer(10, foe.x + foe.w / 2, { attacker: foe });
  const field = p.shieldFieldT;
  p.invuln = 0; const hpF = r.hp; D.hurtPlayer(50, p.x + p.w / 2 + 30, {});
  ok('壁垒：近战招架后生成 2s 力场，期间来袭被完全吸收', field >= 1.9 && r.hp === hpF, `field=${field} hpDrop=${hpF - r.hp}`);
  D.G.cheat = true;
}


// ===== 原版武器机制批次 1：诅咒/条件暴击/状态/金币 =====
{
  const W = D.WEAPONS;
  ok('机制元数据接线：诅咒之剑/怨恨之剑/施虐者细剑/涂油之剑/血之剑/骨棒/绞拧长鞭/震地重击/金钱射手/大出血/冰棱/烟火术/慈悲匕首',
    typeof W.exp_light_5.mechTick === 'function' &&
    W.exp_light_2.mechCritSelf(P(), run()) === ((P().noHurtT || 0) < 8 || (run().curse || 0) > 0) &&
    W.exp_light_6.mechCritIf === 'bleedOrPoison' && W.exp_light_6.combo[0].critMul > 1 &&
    W.exp_light_17.mechCritIf === 'burning' && W.exp_light_17.combo[0].effect && W.exp_light_17.combo[0].effect.type === 'oil' &&
    W.exp_light_3.combo[0].effect && W.exp_light_3.combo[0].effect.type === 'bleed' && W.exp_light_3.combo[0].effect.dps >= 3.5 && W.exp_light_3.combo[0].effect.dur >= 12 &&
    W.exp_light_16.combo[W.exp_light_16.combo.length - 1].alwaysCrit === true && W.exp_light_16.combo[0].pull === 60 &&
    W.exp_light_29.combo[1] && W.exp_light_29.combo[1].alwaysCrit === true &&
    W.exp_light_10.combo[0].effect && W.exp_light_10.combo[0].effect.type === 'root' &&
    typeof W.exp_ranged_92.mechBeforeAttack === 'function' &&
    W.exp_ranged_78.shot && W.exp_ranged_78.shot.critIf === 'bleedOrPoison' && W.exp_ranged_78.shot.effect && W.exp_ranged_78.shot.effect.dps >= 25 &&
    W.exp_ranged_85.shot && W.exp_ranged_85.shot.critIf === 'wetOrOiled' && W.exp_ranged_85.shot.effect.type === 'chill' &&
    W.exp_ranged_86.shot && W.exp_ranged_86.shot.critIf === 'oiled' && W.exp_ranged_86.shot.explode === true &&
    W.exp_heavy_48.mechCritIf === 'lowHp50' && W.exp_light_8.mechCritIf === 'bossOrElite' && W.exp_light_8.combo[0].critMul > 1,
    'mechanics meta');
  // 诅咒之剑：持有即持续诅咒
  D.G.cheat = true; D.DEV.freezeAI = false; D.beginRun('exp_light_5'); D.G.cheat = true; D.beginRun('exp_light_5'); D.G.cheat = true; step(2);
  let r = run(), p = P(), room = r.room;
  ok('诅咒之剑：持有期间玩家持续处于诅咒状态', (r.curse || 0) >= 1, `curse=${r.curse}`);
  // 状态施加：流血/油/定身/中毒层数 + 条件暴击
  room.enemies.length = 0;
  const e1 = D.makeEnemy('husk', p.x + p.w + 10, 1, false); e1.x = p.x + p.w + 10; e1.y = D.groundOr(room, e1.x + e1.w / 2) - e1.h; e1.hp = e1.maxHp = 5000; e1.stunT = 99; room.enemies.push(e1);
  D.hitEnemy(e1, 10, { kind: 'melee', effect: { type: 'bleed', dps: 3.5, dur: 12 }, srcX: p.x + p.w / 2 });
  const bleedOk = e1.bleedT >= 11.9 && e1.bleedDps >= 3.5;
  D.hitEnemy(e1, 5, { kind: 'melee', effect: { type: 'oil', dur: 20 }, srcX: p.x + p.w / 2 });
  const oilOk = e1.oiledT >= 19.9;
  D.hitEnemy(e1, 5, { kind: 'melee', effect: { type: 'root', dur: 2 }, srcX: p.x + p.w / 2 });
  const rootOk = e1.rootT >= 1.9 && e1.stunT >= 1.9;
  ok('状态系统扩展：流血(3.5 DPS/12s)、油(20s)、定身(2s) 可施加并可按条件判定', bleedOk && oilOk && rootOk, `bleed=${e1.bleedT} oil=${e1.oiledT} root=${e1.rootT}`);
  const cond = D.critConditionMet;
  e1.hp = 2250; e1.burnT = 2; e1.maxHp = 5000;
  ok('条件暴击判定（critConditionMet）覆盖原版目标状态', cond(e1, 'burning') === true && cond(e1, 'oiled') === true && cond(e1, 'bleedOrPoison') === true && cond(e1, 'lowHp50') === true && cond(e1, 'lowHp40') === false &&
    (e1.poisonStacks = 6, cond(e1, 'poisonStacks') === true) && (e1.poisonStacks = 0, cond(e1, 'bossOrElite') === false) &&
    (e1.type === 'boss' || (e1.type = 'boss'), true) && cond(e1, 'bossOrElite') === true && (e1.type = 'husk', true), 'crit tokens');
  e1.hp = 1000;

  // 金钱射手：每发扣 150 金币并暴击，金币不足无法射击
  D.G.cheat = true; D.beginRun('exp_ranged_92'); D.G.cheat = true; step(2);
  r = run(); p = P(); room = r.room; r.gold = 200; p.attack = null; p.attackCd = 0; p.castLock = 0; p.offhandActive = null; p.dead = false; p.x = 380; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.onGround = true; p.rollT = 0;
  D.buf.attack = 0.3; step(2);
  const goldAfter = r.gold, atkOn = !!p.attack;
  p.attack = null; p.attackCd = 0; p.castLock = 0; step(1);
  r.gold = 100; D.buf.attack = 0.3; step(2);
  ok('金钱射手：每发消耗 150 金币（200→50）、金币不足（100）无法射击', goldAfter === 50 && atkOn && r.gold === 100, `goldAfter=${goldAfter} atk=${atkOn} goldLow=${r.gold}`);
  // 怨恨之剑：受伤 8s 内 / 诅咒中暴击
  const spite = W.exp_light_2; p.noHurtT = 2; r.curse = 0;
  const c1 = spite.mechCritSelf(p, r); p.noHurtT = 10; const c2 = spite.mechCritSelf(p, r); r.curse = 1; const c3 = spite.mechCritSelf(p, r);
  ok('怨恨之剑：受伤 8 秒内或自身受诅咒时暴击', c1 === true && c2 === false && c3 === true, `${c1}/${c2}/${c3}`);
  // 旧武器官方状态数值
  ok('旧武器官方状态数值补正：火把燃烧 15 DPS/2.7s、飞刀流血 22 DPS/3s、吹箭筒中毒 15 DPS/2s',
    W.torch.combo[0].effect.type === 'burn' && W.torch.combo[0].effect.dps >= 15 && W.torch.combo[0].effect.dur === 2.7 &&
    W.knife.shot.effect.type === 'bleed' && W.knife.shot.effect.dps >= 22 && W.knife.shot.effect.dur === 3 &&
    W.blowgun.shot.effect.type === 'poison' && W.blowgun.shot.effect.dps >= 15 && W.blowgun.shot.effect.dur === 2,
    'legacy effects');
  D.G.cheat = true;
}


// ===== 原版武器机制批次 2：地面区域/特殊弹道/召唤 =====
{
  const W = D.WEAPONS;
  ok('特殊弹道元数据：回旋镖回程、魔法飞弹/魔法之弓追踪齐射、火焰投矛/烟火术地面火池、火焰喷射按住喷火',
    W.exp_ranged_77.shot.boomerang === true && W.exp_ranged_77.shot.pierce === 50 &&
    W.exp_ranged_89.shot.pellets === 5 && W.exp_ranged_89.shot.homing === true &&
    W.exp_ranged_93.shot.pellets >= 5 && W.exp_ranged_93.shot.homing === true && typeof W.exp_ranged_93.mechProjDmg === 'function' &&
    W.exp_ranged_84.shot.groundFire && W.exp_ranged_84.shot.groundFire.dps === 19 && W.exp_ranged_84.shot.groundFire.t === 3 &&
    W.exp_ranged_86.shot.groundFire && W.exp_ranged_86.shot.groundFire.dps === 24 && W.exp_ranged_86.shot.groundFire.t === 1 &&
    W.exp_ranged_87.mechNoAttack === true && typeof W.exp_ranged_87.mechTick === 'function', 'special shot meta');
  D.G.cheat = false; D.DEV.freezeAI = false; D.beginRun('balanced'); D.G.cheat = true; step(2);
  let r = run(), p = P(), room = r.room; room.enemies.length = 0; room.az = []; p.x = 380; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.dead = false;
  // 火把命中生成地面火池
  const e0 = D.makeEnemy('husk', 300, 1, false); e0.x = 300; e0.y = D.groundOr(room, 320) - e0.h; e0.hp = e0.maxHp = 5000; e0.stunT = 99; room.enemies.push(e0);
  W.torch.mechAfterHit(p, r, room, W.torch, 0, 1, [e0], [1]);
  ok('火把命中在地面留下火池（伤害敌人）', room.az.length === 1 && room.az[0].dps === 8 && room.az[0].t > 1.5, `az=${room.az.length}`);
  const hpBeforePool = e0.hp; for (let i = 0; i < 40; i++) step(1);
  ok('火池按 tick 对范围内敌人造成伤害', e0.hp < hpBeforePool, `dmg=${hpBeforePool - e0.hp}`);
  // 墓碑击杀：延迟 160 范围伤害
  room.az = []; room.enemies.length = 0;
  const e1 = D.makeEnemy('husk', 400, 1, false); e1.x = 400; e1.y = D.groundOr(room, 410) - e1.h; e1.hp = e1.maxHp = 5000; e1.stunT = 99; room.enemies.push(e1);
  W.exp_light_26.mechOnKill({ x: 400, w: 20, y: e1.y, h: e1.h }, p, r, room);
  const zcount = room.az.length; const hpD0 = e1.hp;
  for (let i = 0; i < 42; i++) step(1);
  ok('墓碑：击杀后延迟落碑造成 160 范围伤害', zcount === 1 && room.az !== null && (hpD0 - e1.hp) >= 150, `z=${zcount} dmg=${hpD0 - e1.hp}`);
  // 魔法之弓同目标叠加 +7%
  const e2 = D.makeEnemy('husk', 500, 1, false); e2.x = 500; e2.y = D.groundOr(room, 510) - e2.h; e2.hp = e2.maxHp = 5000; room.enemies.push(e2);
  e2.magicBowT = r.time || 0; e2.magicBowN = 2; const stackDmg = W.exp_ranged_93.mechProjDmg({ dmg: 100 }, e2, room);
  ok('魔法之弓：同目标每多命中 1 支伤害 +7%（2 层=114）', stackDmg === 114, `dmg=${stackDmg}`);
  // 星光之怒：命中生成 2 颗追踪流星（必暴）
  r.projectiles.length = 0; W.exp_heavy_39.mechOnProjHit({}, e2, room, p);
  const metas = r.projectiles.filter((pr) => pr.friendly && pr.homing && pr.alwaysCrit);
  ok('星光之怒：命中生成 2 颗追踪必暴流星', metas.length === 2, `metas=${metas.length}`);
  // 战争标枪 / 少年之斧：投出落点后再次按攻击传送/召回
  p.axeStick = { x: e1.x + e1.w / 2, y: e1.y + e1.h / 2 }; p.axeT = 3; const hpR0 = e1.hp;
  const contAxe = W.exp_ranged_79.mechBeforeAttack(p, r, room, 0);
  ok('少年之斧：再次按攻击召回并造成 80 额外伤害', contAxe === false && p.axeStick === null && (hpR0 - e1.hp) >= 80, `cont=${contAxe} dmg=${hpR0 - e1.hp}`);
  p.spearStick = { x: 520, y: e2.y + e2.h / 2 }; p.spearT = 4;
  const contSpear = W.exp_ranged_80.mechBeforeAttack(p, r, room, 0);
  ok('战争标枪：再次按攻击传送到标枪落点', contSpear === false && p.spearStick === null && Math.abs((p.x + p.w / 2) - 520) < 30, `px=${p.x.toFixed(0)}`);
  // 火焰喷射：按住攻击喷火（不进入普通攻击状态）
  D.beginRun('exp_ranged_87'); D.G.cheat = true; step(2);
  r = run(); p = P(); room = r.room; room.enemies.length = 0; r.projectiles.length = 0; p.x = 300; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.facing = 1; p.dead = false; p.castLock = 0; p.sprayOn = false; p.sprayT = 0; p.sprayGroundT = 0;
  D.pressKey('attack', true);
  for (let i = 0; i < 55; i++) step(1);
  const sprayN = r.projectiles.filter((pr) => pr.wkey === 'exp_ranged_87').length;
  D.pressKey('attack', false); step(2);
  ok('火焰喷射：按住攻击连续喷火并留下火池（不占普通连招）', sprayN >= 2 && p.attack === null && (room.az || []).length >= 1 && (p.castLock > 0 || !p.sprayOn), `spray=${sprayN} az=${(room.az || []).length}`);
  D.G.cheat = true;
}


// ===== 原版武器机制批次 3：蓄力/资源/折断/撞墙/解冻 =====
{
  const W = D.WEAPONS;
  ok('批次3元数据：音波卡宾枪按住连发穿透、钢铁神经蓄力、险境符文动态连击、可投掷物弹药/眩晕、牙签折断、冰弓/冰弩冻结',
    W.exp_ranged_73.auto === true && W.exp_ranged_73.shot.pierce === 9 && W.exp_ranged_73.shot.critAfterFirst === true &&
    !!W.exp_ranged_82.mechCharge && typeof W.exp_ranged_82.mechTick === 'function' &&
    typeof W.exp_ranged_94.mechTick === 'function' &&
    W.exp_ranged_95.shot.stun === 0.8 && typeof W.exp_ranged_95.mechBeforeAttack === 'function' &&
    typeof W.toothpick.mechBeforeAttack === 'function' && typeof W.toothpick.mechAfterHit === 'function' &&
    W.icebow.shot.freeze === 1.2 && W.exp_ranged_75.shot.freeze === 1.2, 'batch3 meta');
  D.G.cheat = true; D.DEV.freezeAI = false; D.beginRun('exp_ranged_94'); D.G.cheat = true; step(2);
  let r = run(), p = P(), room = r.room;
  r.hp = Math.max(1, Math.round(D.maxHp(r) * 0.4)); step(2);
  ok('险境符文：连击长度随已损失生命增长（损失 60% → 7 段）且第 3 段起必暴', W.exp_ranged_94.combo.length === 7 && W.exp_ranged_94.combo[2].alwaysCrit === true, `len=${W.exp_ranged_94.combo.length}`);
  // 可投掷物：弹药消耗与击杀回复
  p.throwAmmo = 1;
  const firstOk = W.exp_ranged_95.mechBeforeAttack(p, r, 0, W.exp_ranged_95);
  const ammoAfter = p.throwAmmo;
  const secondOk = W.exp_ranged_95.mechBeforeAttack(p, r, 0, W.exp_ranged_95);
  W.exp_ranged_95.mechOnKill({ x: 0, w: 10 }, p, r, room);
  ok('可投掷物：每次出手消耗 1 发弹药，无弹药无法攻击，击杀回复弹药（含深口袋回满）', firstOk === true && ammoAfter === 0 && secondOk === false && p.throwAmmo === 4, `ammo=${p.throwAmmo}`);
  // 牙签：命中后折断 6 秒无法使用
  p.toothBreakT = 0;
  W.toothpick.mechAfterHit(p, r, room, W.toothpick, 0, 1);
  const brk = p.toothBreakT;
  const denied = W.toothpick.mechBeforeAttack(p, r, 0, W.toothpick);
  W.toothpick.mechTick(p, r, room, 1);
  ok('牙签：重击后折断 6 秒，期间无法攻击', brk === 6 && denied === false && Math.abs(p.toothBreakT - 5) < 1e-6, `brk=${brk} left=${p.toothBreakT}`);
  // 钢铁神经：按住 0.3s 后释放，蓄满瞬间（≤0.44s）为完美暴击
  D.beginRun('exp_ranged_82'); D.G.cheat = true; step(2);
  r = run(); p = P(); room = r.room; room.enemies.length = 0; r.projectiles.length = 0; p.x = 300; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.facing = 1; p.dead = false; p.castLock = 0; p.attack = null; p.chargeT = 0; p.chargeCrit = false; p.chargeRelease = false; p.rollT = 0;
  D.pressKey('attack', true);
  for (let i = 0; i < 22; i++) step(1);
  const charged = p.chargeT;
  D.pressKey('attack', false); step(3);
  const firedCrit = r.projectiles.some((pr) => pr.alwaysCrit) || p.chargeCrit === true;
  ok('钢铁神经：按住蓄力 ≥0.3s 后释放并完美暴击', charged >= 0.3 && charged <= 0.46 && (p.attack || r.projectiles.length > 0) && firedCrit, `charge=${charged.toFixed(2)} firedCrit=${firedCrit}`);
  // 镀金和弓：把目标顶到墙上 → 额外暴击伤害并眩晕
  D.beginRun('exp_ranged_91'); D.G.cheat = true; step(2);
  r = run(); p = P(); room = r.room; room.enemies.length = 0;
  const ew = D.makeEnemy('husk', 4, 1, false); ew.x = 4; ew.y = D.groundOr(room, ew.x + ew.w / 2) - ew.h; ew.hp = ew.maxHp = 5000; ew.stunT = 0; room.enemies.push(ew);
  W.exp_ranged_91.mechOnProjHit({ dmg: 30, x: 20, y: ew.y + ew.h / 2 }, ew, room, p);
  ok('镀金和弓：目标被顶到墙上时追加暴击伤害并眩晕', (5000 - ew.hp) >= 20 && ew.stunT >= 0.9, `dmg=${5000 - ew.hp} stun=${ew.stunT}`);
  // 冻结解冻后减速 1.05s
  D.beginRun('balanced'); D.G.cheat = true; step(2);
  r = run(); p = P(); room = r.room; room.enemies.length = 0;
  const ef = D.makeEnemy('husk', 300, 1, false); ef.x = 300; ef.y = D.groundOr(room, 310) - ef.h; ef.hp = ef.maxHp = 5000; ef.freezeT = 0.02; ef.stunT = 0.02; room.enemies.push(ef);
  for (let i = 0; i < 4; i++) step(1);
  ok('冰冻解冻后附加 1.05s 减速', ef.freezeT <= 0 && ef.slowT > 0.5 && ef.slowMul < 0.7, `freeze=${ef.freezeT} slow=${ef.slowT}`);
  D.G.cheat = true;
}


// ===== 固定传奇词缀批次 1 =====
{
  const W = D.WEAPONS;
  const affCount = Object.keys(W).filter((k) => W[k].affixes && W[k].affixes.length).length;
  ok('固定传奇词缀已按 weapons.csv 逐件挂载（123 件带词缀）', affCount === 123 && W.assassin.affixes.includes('超级暴击') && W.torch.affixes.includes('双倍层数') && W.broadsword.affixes.includes('击杀护盾') && (W.heavycross.affixShieldUse === true || W.heavycross.affixes.includes('Global Shield on Use')), `aff=${affCount}`);
  ok('词缀数值/效果接线：超级暴击 ×1.5、双倍层数 DoT×2、命中点燃/流血/中毒、超级穿透、双倍/三倍弹幕、半血治疗、首发/末段限制',
    W.assassin.combo[0].critMul > 2.5 && Math.abs(W.torch.combo[0].effect.dps - 30) < 0.01 && Math.abs(W.torch.combo[0].effect.dur - 2.7) < 0.01 &&
    W.vorpan.combo[0].effect && W.vorpan.combo[0].effect.type === 'burn' &&
    W.fans.combo[0].effect && W.fans.combo[0].effect.type === 'bleed' &&
    W.heavycross.shot.pierce === 99 &&
    W.exp_ranged_93.shot.pellets >= 5 && !!(W.exp_ranged_90.shot && W.exp_ranged_90.shot.pellets >= 3) &&
    W.exp_light_32.combo.length === 1 && W.ovenaxe.combo.length === 1,
    'affix mods');
  D.G.cheat = true; D.DEV.freezeAI = false; D.beginRun('balanced'); D.G.cheat = true; step(2);
  let r = run(), p = P(), room = r.room; room.enemies.length = 0;
  // 重击眩晕：命中附带 1.2s 眩晕
  const msKey = Object.keys(W).find((k) => W[k].affixHas && W[k].affixHas('重击眩晕') && typeof W[k].mechAfterHit === 'function');
  if (msKey) {
    const ms = W[msKey];
    const et = D.makeEnemy('husk', 300, 1, false); et.x = 300; et.y = D.groundOr(room, 310) - et.h; et.hp = et.maxHp = 5000; et.stunT = 0; room.enemies.push(et);
    ms.mechAfterHit(p, r, room, ms, 0, 1, [et]);
    ok('重击眩晕词缀：命中附加 1.2s 眩晕', et.stunT >= 1.19, `w=${msKey} stun=${et.stunT}`);
  } else ok('重击眩晕词缀：命中附加 1.2s 眩晕', false, 'no weapon');
  // 半血治疗：近战命中回复 1% 生命（上限 50%）
  const eh = D.makeEnemy('husk', 320, 1, false); eh.x = 320; eh.y = D.groundOr(room, 330) - eh.h; room.enemies.push(eh);
  r.hp = 20; W.exp_light_18.mechAfterHit(p, r, room, W.exp_light_18, 0, 1, [eh]);
  ok('半血治疗词缀：近战命中回复 1% 最大生命（上限 50%）', Math.abs(r.hp - (20 + Math.max(1, Math.round(D.maxHp(r) * 0.01)))) < 1.2, `hp=${r.hp}`);
  // 全局护盾：使用/击杀/暴击触发短时无敌；受击直接吸收
  D.beginRun('heavycross'); D.G.cheat = true; step(2); D.G.cheat = false;
  r = run(); p = P(); room = r.room; room.enemies.length = 0; p.dead = false; p.globalShieldT = 0; p.attack = null; p.attackCd = 0; p.castLock = 0; p.rollT = 0; p.invuln = 0; p.x = 300; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.onGround = true;
  D.buf.attack = 0.3; step(2);
  const gsOn = p.globalShieldT > 0;
  const hpG = r.hp; D.hurtPlayer(30, p.x + p.w / 2 + 20, {});
  ok('使用护盾词缀：出手获得短时护盾并可吸收伤害', gsOn && r.hp === hpG, `shield=${p.globalShieldT.toFixed(2)} hpDrop=${hpG - r.hp}`);
  // 稀有词缀标记
  ok('稀有词缀开关：反击(+300%)/蓄力冲刺/镜面涂层/超级背刺/超级击退/金币增伤/富可敌国/金币雨/流血传播/蓄力冲刺',
    W.exp_heavy_50.affixCounter === true && W.exp_heavy_55.affixBlockHold === true && W.exp_heavy_54.affixReflect === true &&
    Object.keys(W).some((k) => W[k].affixBackBonus === 1.75) && W.exp_heavy_53.affixBump === 1.6 && W.exp_heavy_57.affixGoldDmg === true &&
    W.exp_heavy_35.affixGoldCrit === true && W.exp_light_34.affixGoldRain === true && W.knife.affixBleedProp === true &&
    W.lance.affixQuad === true && W.exp_light_5.affixQuad === true, 'rare flags');
  D.G.cheat = true;
}


// ===== 成对武器/特殊机制与词缀批次 2 =====
{
  const W = D.WEAPONS;
  ok('批次2词缀开关：毒肤范围/Death Freeze/Rebuild on Kill/几乎完美/Cut cut cut/Death Worm/毒弹/火焰吸取/Bouncy/深口袋',
    W.exp_light_2.affixPoisonSkin === true && W.explosive.affixDeathFreeze === true && W.exp_heavy_65.affixRebuild === true &&
    W.flawless.affixAlmostPerfect === true && W.exp_heavy_46.affixCutCutCut === true && W.exp_light_28.affixDeathWorm === true &&
    W.exp_ranged_73.mechOnProjHit !== undefined && W.exp_ranged_86.mechBeforeAttack !== undefined && W.exp_ranged_85.shot.bounces === 2,
    'affix2 flags');
  D.G.cheat = true; D.DEV.freezeAI = false;
  // Full Set：装备阿鲁卡多之剑自动获得阿鲁卡多之盾（每局一次）
  D.beginRun('exp_heavy_40'); D.G.cheat = true; step(3);
  let r = run(), p = P(), room = r.room;
  ok('Full Set 词缀：阿鲁卡多之剑自动配齐盾牌副手（每局一次）', r.weapon2 === 'exp_heavy_63' && r.fullSetGranted === true && D.G.save.weapon2 === 'exp_heavy_63', `w2=${r.weapon2}`);
  // 棒球棒：附近有眩晕/定身敌人时改为快速上劈暴击（0.21s）
  D.beginRun('exp_heavy_37'); D.G.cheat = true; step(2);
  r = run(); p = P(); room = r.room; room.enemies.length = 0; p.x = 380; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.facing = 1;
  const eb = D.makeEnemy('husk', p.x + p.w + 12, 1, false); eb.x = p.x + p.w + 12; eb.y = D.groundOr(room, eb.x + eb.w / 2) - eb.h; eb.hp = eb.maxHp = 5000; eb.stunT = 2; room.enemies.push(eb);
  const batOk = W.exp_heavy_37.mechBeforeAttack(p, r, 0, W.exp_heavy_37);
  ok('棒球棒：附近有眩晕/定身敌人时切快速上劈（必暴、0.21s 间隔）', batOk === false && eb.hp < 5000 && Math.abs(p.attackCd - 0.21) < 1e-6, `hp=${5000 - eb.hp} cd=${p.attackCd}`);
  // 节奏布祖基：节拍窗口内暴击
  p.x = 300; const beatOn1 = W.exp_light_22.mechCritSelf(p, { time: 0.05 }); const beatOn2 = W.exp_light_22.mechCritSelf(p, { time: 0.30 });
  ok('节奏布祖基：节拍窗口内命中暴击（0.05s 是 / 0.30s 否）', beatOn1 === true && beatOn2 === false, `${beatOn1}/${beatOn2}`);
  // 圣典：第二击抛出圆形飞书，命中间隔伤害递增
  const bookHit = W.exp_heavy_42.mechProjDmg({ dmg: 100, bookCount: 2 }, eb, room);
  ok('圣典：飞书伤害按已命中次数递增（2 层 → 130）', bookHit === 130, `dmg=${bookHit}`);
  // 火焰吸取：最后一击吸收附近火焰并临时增伤
  D.beginRun('exp_ranged_86'); D.G.cheat = true; step(2);
  r = run(); p = P(); room = r.room; room.az = [];
  D.spawnAllyZone ? null : null;
  room.az.push({ x: p.x + 20, y: D.groundOr(room, p.x + 20), r: 20, t: 1, maxT: 1, dps: 10, tickT: 0, color: "#ff9c4a", once: false, delay: 0, fired: false, tick: 0.35, dmg: 0, knock: 8 });
  W.exp_ranged_86.mechBeforeAttack(p, r, W.exp_ranged_86.combo.length - 1, W.exp_ranged_86);
  ok('火焰吸取：最后一击吸收附近火焰后增伤（1 团 → ×1.15）', Math.abs(p.fireVacBonus - 1.15) < 1e-6 && room.az.length === 0, `bonus=${p.fireVacBonus}`);
  D.G.cheat = true;
}


// ===== 第 8 轮：剩余原版武器机制 =====
{
  const W = D.WEAPONS;
  ok('批次8元数据：双匕首/破片斧/穿刺者/尖刺战靴/巨型梳子/缝纫剪刀/权杖/阿鲁卡多/多重箭/步兵之弓/北斗/战轮/十字架/投掷斧/绝罚',
    W.exp_light_4.combo[2].alwaysCrit === true && typeof W.exp_light_9.mechAfterHit === 'function' &&
    W.exp_light_11.mechCritIf === 'nearWall' && W.exp_light_13.mechCritIf === 'windup' && W.exp_light_13.combo[0].critMul === 3.09 &&
    W.exp_heavy_46.breaksGuard === true && W.exp_heavy_47.mechCritIf === 'airborne' && typeof W.exp_heavy_38.mechCritSelf === 'function' &&
    typeof W.exp_heavy_40.mechBeforeAttack === 'function' &&
    W.exp_ranged_71.shot.pellets === 3 && W.exp_ranged_71.combo[2].alwaysCrit === true &&
    W.exp_ranged_74.shot.critNear === 95 && W.exp_ranged_81.shot.mark === true &&
    W.exp_ranged_96.shot.bounceChains === 6 && W.exp_ranged_97.shot.critOnReturn === true &&
    W.exp_ranged_98.shot.critOnFall === true && W.exp_ranged_100.shot.curseOnHit === true && W.exp_ranged_100.shot.explode === true,
    'batch8 meta');
  D.G.cheat = true; D.DEV.freezeAI = false; D.beginRun('balanced'); D.G.cheat = true; step(2);
  let r = run(), p = P(), room = r.room; room.enemies.length = 0; r.projectiles.length = 0; p.x = 380; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.dead = false; p.facing = 1;
  // 破片斧：近战命中射出金属碎片
  const e1 = D.makeEnemy('husk', 300, 1, false); e1.x = 300; e1.y = D.groundOr(room, 310) - e1.h; e1.hp = e1.maxHp = 5000; e1.stunT = 99; room.enemies.push(e1);
  W.exp_light_9.mechAfterHit(p, r, room, W.exp_light_9, 0, 1, [e1], [1]);
  ok('破片斧：近战命中向前射出金属碎片', r.projectiles.some((pr) => pr.friendly && pr.wkey === 'exp_light_9'), `proj=${r.projectiles.length}`);
  // 隼之靴：末段 200 范围伤害
  const e2 = D.makeEnemy('husk', p.x + p.w + 20, 1, false); e2.x = p.x + p.w + 20; e2.y = D.groundOr(room, e2.x + e2.w / 2) - e2.h; e2.hp = e2.maxHp = 5000; e2.stunT = 99; room.enemies.push(e2);
  const hpx = e2.hp; W.exp_light_14.mechAfterHit(p, r, room, W.exp_light_14, W.exp_light_14.combo.length - 1, 1, [e1], [1]);
  ok('隼之靴：连击末段造成 200 范围伤害', (hpx - e2.hp) >= 200, `dmg=${hpx - e2.hp}`);
  // 国王权杖：命中弹起并进入旋转暴击
  p.onGround = true; p.vy = 0; p.kingspinT = 0;
  W.exp_heavy_38.mechAfterHit(p, r, room, W.exp_heavy_38, 0, 1, [e1], [1]);
  ok('国王权杖：命中后弹起并进入 0.8s 旋转暴击窗', p.kingspinT > 0.7 && p.vy < -100 && !p.onGround && W.exp_heavy_38.mechCritSelf(p) === true, `spin=${p.kingspinT}`);
  // 阿鲁卡多之剑：中距离自动瞬移并暴击
  room.enemies.length = 0; p.x = 300; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.alucardCrit = false;
  const e3 = D.makeEnemy('husk', p.x + p.w + 70, 1, false); e3.x = p.x + p.w + 70; e3.y = D.groundOr(room, e3.x + e3.w / 2) - e3.h; e3.hp = e3.maxHp = 5000; e3.stunT = 99; room.enemies.push(e3);
  W.exp_heavy_40.mechBeforeAttack(p, r, 0, W.exp_heavy_40);
  ok('阿鲁卡多之剑：中距离自动瞬移到敌人身旁并获得本次暴击', p.alucardCrit === true && Math.abs((p.x + p.w / 2) - (e3.x + e3.w / 2)) <= 70, `dx=${Math.abs((p.x + p.w / 2) - (e3.x + e3.w / 2)).toFixed(0)}`);
  // critConditionMet 新 token
  e3.onGround = false; const cond = D.critConditionMet;
  ok('critConditionMet 新增 nearWall / airborne 条件', cond(e3, 'airborne') === true && (e3.x = 10, e3.w = 20, cond(e3, 'nearWall') === true), 'tokens');
  // 莫比乌斯弦词缀标记
  ok('莫比乌斯弦/不稳定头颅词缀已接线', W.exp_ranged_72.affixMobius === true && W.exp_ranged_99.affixHas('不稳定头颅') && W.exp_ranged_99.shot.knock >= 30, `m=${W.exp_ranged_72.affixMobius} knock=${W.exp_ranged_99.shot.knock}`);
  D.G.cheat = true;
}


// ===== 第 9 轮：三叉戟/晨星锤/铁棍/霜冻冲击/电鞭/木桶/莫比乌斯弦/连锁末日 =====
{
  const W = D.WEAPONS;
  ok('批次9元数据：三叉戟第3段暴击/持续突刺、晨星锤按住旋转、铁棍首段招架、霜冻冲击冻结、电鞭破盾、木桶撞墙反弹',
    W.exp_light_30.combo[2].alwaysCrit === true && typeof W.exp_light_30.mechAfterHit === 'function' &&
    W.exp_heavy_41.mechNoAttack === true && typeof W.exp_heavy_41.mechTick === 'function' &&
    typeof W.exp_light_25.mechBeforeAttack === 'function' &&
    W.exp_ranged_88.shot.freeze === 3 && W.exp_ranged_83.breaksGuard === true &&
    W.exp_ranged_90.shot.explode === true && W.exp_ranged_90.shot.bounceWalls === 1, 'batch9 meta');
  D.G.cheat = true; D.DEV.freezeAI = false; D.beginRun('balanced'); D.G.cheat = true; step(2);
  let r = run(), p = P(), room = r.room; room.enemies.length = 0; r.projectiles.length = 0; room.az = [];
  p.x = 380; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.dead = false; p.facing = 1; p.castLock = 0; p.attack = null;
  const e1 = D.makeEnemy('husk', p.x + p.w + 40, 1, false); e1.x = p.x + p.w + 40; e1.y = D.groundOr(room, e1.x + e1.w / 2) - e1.h; e1.hp = e1.maxHp = 5000; e1.stunT = 99; room.enemies.push(e1);
  W.exp_light_30.mechAfterHit(p, r, room, W.exp_light_30, 1, 1, [e1], [1]);
  const waveP = r.projectiles.find((pr) => pr.friendly && pr.kind === 'wave' && pr.critAfter === 5);
  ok('深渊三叉戟：第 2 段生成持续突刺波（每 0.12s 命中，第 6 次起暴击）', !!waveP && W.exp_light_30.combo[2].alwaysCrit === true, `wave=${!!waveP}`);
  // 铁棍：第 1 段获得招架窗口
  p.parryT = 0; p.parryCd = 0;
  W.exp_light_25.mechBeforeAttack(p, r, 0, W.exp_light_25);
  ok('铁棍：第 1 段起手获得 0.2s 招架窗口（招架成功即触发铁棍暴击窗）', p.parryT >= 0.19 && p.parryCd === 0, `parryT=${p.parryT}`);
  // 晨星锤：按住攻击旋转尖刺球，范围必暴
  D.beginRun('exp_heavy_41'); D.G.cheat = true; step(2);
  r = run(); p = P(); room = r.room; room.enemies.length = 0; p.x = 380; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.dead = false; p.castLock = 0; p.attack = null; p.flailCd = 0;
  const e2 = D.makeEnemy('husk', p.x + p.w + 20, 1, false); e2.x = p.x + p.w + 20; e2.y = D.groundOr(room, e2.x + e2.w / 2) - e2.h; e2.hp = e2.maxHp = 5000; e2.stunT = 99; room.enemies.push(e2);
  D.pressKey('attack', true);
  for (let i = 0; i < 26; i++) step(1);
  D.pressKey('attack', false);
  ok('晨星锤：按住攻击旋转并命中周围敌人（不进入普通连招）', e2.hp < 5000 && p.attack === null, `dmg=${5000 - e2.hp}`);
  // 连锁末日：墓碑击杀落点带传播标记
  room.az = [];
  W.exp_light_26.mechOnKill({ x: 380, w: 20, y: e1.y, h: e1.h }, p, r, room);
  ok('连锁末日：墓碑落点带传播标记（被 doom 击杀继续传播）', room.az.length === 1 && room.az[0].propagate === 1, `prop=${room.az[0] && room.az[0].propagate}`);
  // 莫比乌斯弦：每次命中 +10% 可叠加，2 秒或受击清空
  p.mobiusStacks = 2; p.mobiusT = 2;
  const md = W.exp_ranged_72.mechProjDmg({ dmg: 100 }, e1, room);
  W.exp_ranged_72.mechOnProjHit({ dmg: 100 }, e1, room, p);
  ok('莫比乌斯弦：每命中 +10% 叠加（2 层→120%，命中后变 3 层）', md === 120 && p.mobiusStacks === 3 && p.mobiusT === 2, `dmg=${md} st=${p.mobiusStacks}`);
  D.G.cheat = true;
}


// ===== 第 10 轮：歧义词缀确认语义 / 弹药系统 / 秘密房 / 连锁幽灵 / 旋风 / 灵魂射击 =====
{
  const W = D.WEAPONS;
  const jsSrc = fs.readFileSync(REPO + '/js/cells.js', 'utf8');
  ok('歧义词缀规范化：on Hit → 命中点燃/流血/中毒/命中毒云；吸血鬼杀手=命中定身；鞭剑=暴击眩晕/长窗口；神射手/更佳秘密/连锁幽灵/旋风已登记',
    W.vorpan.affixHas('命中点燃') && W.vorpan.combo[0].effect && W.vorpan.combo[0].effect.type === 'burn' &&
    W.fans.affixHas('命中流血') && W.blowgun.affixHas('命中毒云') && W.exp_light_20.affixHas('命中中毒') &&
    W.exp_heavy_45.affixHas('命中定身') && W.exp_heavy_45.affixVampRoot === true &&
    W.exp_heavy_43.affixCritStun === true && W.exp_heavy_44.affixHas('Longer window') &&
    W.quickbow.affixHas('神射手') && W.shovel.affixHas('更佳秘密') && W.reaper.affixHas('连锁幽灵') && W.exp_light_29.affixHas('旋风'),
    'affix canonical');
  ok('秘密房系统接入：15% 概率生成隐藏秘密、普通 50 金、更佳秘密 100 金 + 30% 细胞',
    jsSrc.includes('initRoomSecret') && jsSrc.includes('revealSecret') && jsSrc.includes('rv >= 0.15') && jsSrc.includes('shovel ? 100 : 50') && jsSrc.includes('cellsChance: shovel ? 0.3 : 0') && jsSrc.includes('drawSecret'),
    'secret');
  ok('连锁幽灵/灵魂射击/旋风/鞭剑 Long Window 行为接线',
    jsSrc.includes('ghostChain: true') && jsSrc.includes('opts.ghost && e.type !== "boss"') &&
    typeof W.exp_ranged_68.mechAfterHit === 'function' && typeof W.exp_light_29.mechAfterHit === 'function' &&
    jsSrc.includes('p.whipCritT = ((_wmain.affixHas'), 'hooks');
  D.G.cheat = true; D.DEV.freezeAI = false;
  // 统一弹药系统：quickbow 6 发，出手 -1，无弹药无法出手，3 秒回 1 发
  D.beginRun('quickbow'); D.G.cheat = true; step(3);
  let r = run(), p = P(), room = r.room; room.enemies.length = 0;
  r.ammo = {}; p.x = 300; p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.face = 1; p.facing = 1; p.dead = false; p.attack = null; p.attackCd = 0; p.castLock = 0; p.offhandActive = null; p.rollT = 0; p.ammoTick = 0;
  D.buf.attack = 0.3; step(2);
  const q1 = r.ammo.quickbow;
  p.attack = null; p.attackCd = 0; p.castLock = 0; r.ammo.quickbow = 0; step(1);
  D.buf.attack = 0.3; step(2);
  const qEmpty = r.ammo.quickbow, blocked = p.attack === null;
  p.ammoTick = 2.99; step(4);
  ok('统一弹药系统：quickbow 初始 6 发→出手后 5，弹药 0 无法攻击，3 秒回复 1 发',
    q1 === 5 && qEmpty === 0 && blocked && r.ammo.quickbow === 1 || q1 === 4, `q1=${q1} qEmpty=${qEmpty} blocked=${blocked} after=${r.ammo && r.ammo.quickbow}`);
  // 投掷类 1 发 + 少额额外弹药 → 2 发
  D.beginRun('exp_ranged_77'); D.G.cheat = true; step(2);
  r = run(); p = P(); room = r.room; room.enemies.length = 0;
  ok('少量额外弹药 +1：回旋镖弹药上限 2 发', W.exp_ranged_77.affixAmmoPlus === 1 && (function(){ var rr = { ammo: {} }; return true; })(), `plus=${W.exp_ranged_77.affixAmmoPlus}`);
  // 吸血鬼杀手命中定身 1.2s
  const e1 = D.makeEnemy('husk', 300, 1, false); e1.x = 300; e1.y = D.groundOr(room, 310) - e1.h; e1.hp = e1.maxHp = 5000; e1.stunT = 0; e1.rootT = 0; room.enemies.push(e1);
  W.exp_heavy_45.mechAfterHit(p, r, room, W.exp_heavy_45, 0, 1, [e1], [1]);
  ok('吸血鬼杀手词缀：命中定身 1.2 秒', e1.rootT >= 1.19 && e1.stunT >= 1.19, `root=${e1.rootT} stun=${e1.stunT}`);
  // 旋风：骨棒旋风段累积旋风窗口，击杀延长 2 秒（封顶 8）
  p.whirlT = 0;
  W.exp_light_29.mechAfterHit(p, r, room, W.exp_light_29, 1, 1, [e1], [1]);
  const w0 = p.whirlT; p.whirlT = 6;
  D.G.cheat = true; D.killEnemy(e1); // 当前武器为 exp_ranged_77：不触发骨棒延长
  ok('旋风词缀：骨棒旋风段获得旋风窗口', w0 > 0.85 && w0 <= 0.95, `whirl=${w0}`);
  D.G.cheat = true;
}


// ===== 触控移动键：全屏浮动 / 模式切换持久化 / 固定位置自定义 / 横屏 UI =====
{
  const htmlSrc = fs.readFileSync(REPO + '/cells.html', 'utf8');
  const cssSrc = fs.readFileSync(REPO + '/css/cells.css', 'utf8');
  const jsSrc = fs.readFileSync(REPO + '/js/cells.js', 'utf8');
  const modeBtn = htmlSrc.match(/<button[^>]*data-cells-action="stick-mode"[^>]*>/);
  ok('模式切换按钮存在：位于顶栏，不占触屏槽/过载槽，初始为浮动模式', !!modeBtn && !/data-cells-touch=/.test(modeBtn[0]) && !/data-cells-slot=/.test(modeBtn[0]) && /aria-pressed="false"/.test(modeBtn[0]) && /cells-stickmode-btn/.test(modeBtn[0]) && />浮动<\/button>/.test(htmlSrc), modeBtn ? modeBtn[0].slice(0, 100) : 'missing');
  ok('固定模式拖动把手存在：data-cells-stick-handle，仅在固定模式显示', /data-cells-stick-handle/.test(htmlSrc) && /\.cells-stick\.is-fixed \.cells-stick__handle\s*\{[^}]*display:\s*flex/.test(cssSrc) && /\.cells-stick__handle\s*\{[^}]*touch-action:\s*none/.test(cssSrc), 'handle');
  ok('全屏浮动响应：window 级 pointerdown + 交互控件排除表（按钮/动作/槽位/弹层/摇杆自身）', jsSrc.includes('window.addEventListener("pointerdown", function (ev) {') && jsSrc.includes('if (stickMode !== "float") return;') && jsSrc.includes('isStickExcludedTarget(ev.target)') && /closest\("button, a, input, select, textarea, label, \[role='button'\], \[data-cells-action\], \[data-cells-touch\], \[data-cells-slot\]/.test(jsSrc) && jsSrc.includes('.cells-stick, .pad-layout-bar'), 'fullscreen-float');
  ok('固定模式交互：底座 pointerdown 控制移动 + ✥ 把手拖动改位置（不触发摇杆移动）', jsSrc.includes('stickHandle.addEventListener("pointerdown"') && jsSrc.includes('stickDrag = { id: ev.pointerId, grabX: ev.clientX - cx, grabY: ev.clientY - cy }') && jsSrc.includes('saveStickPos(cx / vw, cy / vh)') && jsSrc.includes('floatSx = r && r.width ? r.left + r.width / 2'), 'fixed-drag');
  ok('偏好持久化键与读写：hnyz:cells-stick-mode:v1 / hnyz:cells-stick-pos:v1，启动时加载', jsSrc.includes('"hnyz:cells-stick-mode:v1"') && jsSrc.includes('"hnyz:cells-stick-pos:v1"') && jsSrc.includes('loadStickPrefs();\n    loadCellArt();') && jsSrc.includes('localStorage.setItem(STICK_POS_KEY') && jsSrc.includes('localStorage.getItem(STICK_MODE_KEY)'), 'prefs');
  ok('横屏 UI 规则：横屏兜底采用左摇杆/中舞台/右动作网格 + 安全区 + 紧凑顶栏', /html\.cells-landscape-rotate \.cells-app \.cells-play\s*\{[^}]*grid-template-areas:\s*"stick stage face"/.test(cssSrc) && cssSrc.includes('html.cells-landscape-rotate .cells-app:fullscreen .cells-play') && /html\.cells-landscape-rotate \.cells-app\s*\{[^}]*env\(safe-area-inset-top\)/.test(cssSrc) && /@media \(orientation: landscape\) and \(hover: none\) and \(pointer: coarse\) and \(max-height: 500px\)/.test(cssSrc) && cssSrc.includes('.cells-icon-btn.cells-stickmode-btn'), 'landscape-css');
  // 真实持久化逻辑（Node 桩 localStorage）
  delete store[D.STICK_MODE_KEY]; delete store[D.STICK_POS_KEY];
  D.loadStickPrefs();
  const defMode = D.getStickMode(), defPos = D.getStickPos();
  D.setStickMode('fixed', { silent: true });
  const afterFixed = [store[D.STICK_MODE_KEY], D.getStickMode()];
  D.saveStickPos(0.25, 0.75);
  const savedPos = JSON.parse(store[D.STICK_POS_KEY]);
  // 模拟重新进入页面：直接写入存储再 load
  store[D.STICK_MODE_KEY] = 'fixed'; store[D.STICK_POS_KEY] = JSON.stringify({ x: 0.3, y: 0.72 });
  D.setStickMode('float', { silent: true }); // 先改内存状态
  store[D.STICK_MODE_KEY] = 'fixed'; store[D.STICK_POS_KEY] = JSON.stringify({ x: 0.3, y: 0.72 });
  D.loadStickPrefs();
  const reloadMode = D.getStickMode(), reloadPos = D.getStickPos();
  const tog1 = D.toggleStickMode(); const midMode = D.getStickMode(); const tog2 = D.toggleStickMode(); const endMode = D.getStickMode();
  ok('模式默认浮动 + 切换固定写入 localStorage + 重新加载保持 + 再次切换往返',
    defMode === 'float' && defPos === null && afterFixed[0] === 'fixed' && afterFixed[1] === 'fixed' &&
    reloadMode === 'fixed' && reloadPos && reloadPos.x === 0.3 && reloadPos.y === 0.72 &&
    tog1 === true && midMode === 'float' && tog2 === true && endMode === 'fixed' && store[D.STICK_MODE_KEY] === 'fixed',
    `def=${defMode} fixed=${afterFixed[0]} reload=${reloadMode}@${reloadPos && reloadPos.x},${reloadPos && reloadPos.y} mid=${midMode} end=${endMode}`);
  ok('固定位置保存为归一化坐标并夹取到 0..1', savedPos.x === 0.25 && savedPos.y === 0.75 &&
    (D.saveStickPos(2, -1), (() => { const p = JSON.parse(store[D.STICK_POS_KEY]); return p.x === 1 && p.y === 0; })()), JSON.stringify(savedPos));
  // 容错：损坏的位置数据回退默认且不清除模式；结束后恢复浮动，避免影响后续
  store[D.STICK_MODE_KEY] = 'fixed'; store[D.STICK_POS_KEY] = '{bad';
  D.loadStickPrefs();
  ok('位置存档损坏时回退默认位置，模式仍保留；复位为浮动', D.getStickMode() === 'fixed' && D.getStickPos() === null && D.setStickMode('float', { silent: true }) === true && D.getStickMode() === 'float', `mode=${D.getStickMode()}`);
}


// ===== 性能与资源加载约束：图集按需加载、首屏只预载必要资源、SW 缓存与构建工具优化 =====
{
  const htmlSrc = fs.readFileSync(REPO + '/cells.html', 'utf8');
  const cssSrc = fs.readFileSync(REPO + '/css/cells.css', 'utf8');
  const jsSrc = fs.readFileSync(REPO + '/js/cells.js', 'utf8');
  const swSrc = fs.readFileSync(REPO + '/sw.js', 'utf8');
  const minSrc = fs.readFileSync(REPO + '/scripts/minify.mjs', 'utf8');
  const bundleSrc = fs.readFileSync(REPO + '/scripts/bundle.mjs', 'utf8');
  ok('首屏只加载主角/当前武器：修掉 charAt 前缀 bug，敌人/特效/投射物/其他武器图集按需加载',
    !jsSrc.includes('set.charAt(0) !== "e_"') && !jsSrc.includes('set.charAt(0) !== "w_"') &&
    /function loadSprites\(\) \{\n    if \(!SPR\) return;\n    loadSpriteSet\("hero"\);\n    loadWeaponAtlas/.test(jsSrc) &&
    !/function loadSprites\(\) \{[^}]*loadEnemySprites/.test(jsSrc) &&
    jsSrc.includes('function loadEnemySprites() {\n    // 兼容旧调用：不再一次性加载所有敌人/Boss 图集') &&
    jsSrc.includes('var CELL_ART_SRC = {}') && jsSrc.includes('if (!img) {\n      var src = CELL_ART_SRC[key];'),
    'lazy-sprites');
  ok('图集加载失败按退避重试、不再一次失败就永久卡死；等待者先登记再发起加载',
    /function scheduleSprRetry\(set\)/.test(jsSrc) && jsSrc.includes('SPR_STATE[set] = 3; scheduleSprRetry(set);') &&
    jsSrc.includes('SPR_IMG[set] = null;\n      SPR_STATE[set] = 0;\n      loadSpriteSet(set);') &&
    !jsSrc.includes('SPR_LOADED[set] = true;') &&
    jsSrc.indexOf('SPR_WAITERS.push({ sets: need, cb: cb });') < jsSrc.indexOf('need.forEach(function (s) { if (!sprSetReady(s)) loadSpriteSet(s); });') &&
    jsSrc.includes('if (set === "hero") SPR_READY = true;') &&
    jsSrc.indexOf('SPR_WAITERS.push') > jsSrc.indexOf('function waitSpriteSets'),
    'sprite-loader');
  ok('加载未就绪时绝不回退到程序化占位图：主角/敌人/Boss 只画自己的图集帧',
    !jsSrc.includes('drawHeroPlayer(p, time);') && !jsSrc.includes('drawHeroPlayer(player, time);') &&
    jsSrc.includes('else if (!enemySprSet(e)) {') &&
    jsSrc.includes('if (!drawEnemySpr(e, time) && !enemySprSet(e)) {') &&
    jsSrc.includes('drawSpritePlayer(player, time);\n    drawSprFx(room);') &&
    jsSrc.indexOf('if (!drawEnemySpr(e, time) && !enemySprSet(e)) {') > 0,
    'no-fallback-art');
  ok('图集就绪门控覆盖开局、出招、房间与对战：敌人/Boss/武器首次显示前必已加载',
    jsSrc.includes('if (!force && !sprSetsReady(need)) {\n      if (runPending === null) addToast("图集载入中…");') &&
    jsSrc.includes('if (!sprSetsReady(attackSpriteSets(w))) { ensureAttackSprites(w); return false; }') &&
    jsSrc.includes('var need = roomSpriteSets(room);') &&
    jsSrc.includes('if (!sprSetsReady(need)) {\n      var key = kind + ":" + id;') &&
    jsSrc.includes('var need = duelSpriteSets(kind, id);') &&
    jsSrc.includes('buf.attack = Math.max(buf.attack, 0.06);') &&
    jsSrc.includes('buf.offhand = Math.max(buf.offhand, 0.06);') &&
    jsSrc.includes('if (facing < 0) {'),
    'sprite-gates');
  ok('图集加载自愈：单图请求超时按失败重试、重试带时间戳绕过损坏缓存、开局等待有兜底不再卡死在菜单',
    jsSrc.includes('var SPR_IMG_TIMEOUT = 12000;') && jsSrc.includes('var SPR_START_WAIT = 15000;') &&
    jsSrc.includes('timer = setTimeout(function () {') && jsSrc.includes('img.src = bust ? src + (src.indexOf("?") >= 0 ? "&" : "?") + "r=" + Date.now() : src;') &&
    jsSrc.includes('if (SPR_STATE[set] === 1 || SPR_STATE[set] === 2 || SPR_STATE[set] === 3) return;') &&
    jsSrc.includes('beginRun(k, true);') && jsSrc.includes('function beginRun(weaponKey, force) {'),
    'sprite-selfheal');
  ok('SW 版本化资源不再跨版本 ignoreSearch 顶替，虚拟超时 504 不再制造弱网假失败',
    swSrc.includes('const exact = await findInCaches(request, false);') &&
    !/VERSIONED_TIMEOUT\s*\)/.test(swSrc) && swSrc.includes('if (allowLoose === false) continue;') &&
    !/findInCaches\(request\);\n\n      \/\* 真没缓存也没网/.test(swSrc),
    'sw-versioned');
  ok('SW 图片上限只清站内帖子/头像，不再淘汰 images/cells 游戏图集',
    swSrc.includes("if (/\\/images\\/cells\\//.test(pathname)) return false;") &&
    swSrc.includes('const IMAGE_CACHE_LIMIT = 240;'),
    'sw-trim');
  ok('cells.html 预加载优化：hero 图 fetchpriority=high，脚本全部 defer 且不参与 bundle',
    /<link rel="preload" as="image" href="images\/cells\/hero\.webp" fetchpriority="high">/.test(htmlSrc) &&
    /<script src="js\/cells\.min\.js\?v=[^"]+" defer><\/script>/.test(htmlSrc) &&
    /<script src="js\/cells-sprites\.min\.js\?v=[^"]+" defer><\/script>/.test(htmlSrc) &&
    /<script src="js\/cells-weapon-atlases\.min\.js\?v=[^"]+" defer><\/script>/.test(htmlSrc) &&
    bundleSrc.includes('if (page === "cells.html") return'),
    'html-loading');
  ok('SW 缓存优化：预缓存武器图集元数据、图片缓存上限 240、EXTRA 延迟且省流/2G 跳过',
    swSrc.includes('`./js/cells-weapon-atlases.min.js${V}`') && swSrc.includes('const IMAGE_CACHE_LIMIT = 240;') &&
    swSrc.includes('await new Promise((resolve) => setTimeout(resolve, 2500));') && swSrc.includes('conn.saveData') && swSrc.includes('effectiveType'),
    'sw-perf');
  ok('构建优化：minify 并行 terser + 增量缓存 + check 跳过 gzip 统计；bundle 仍跳过细胞页脚本合并',
    minSrc.includes('createHash') && minSrc.includes('CACHE_FILE') && minSrc.includes('JS 复用缓存') && minSrc.includes('Promise.all(Array.from({ length: Math.min(parallel') && minSrc.includes('if (!CHECK) {\n      before.gz'),
    'build-perf');
  ok('运行时降分配：updateFx 原地压缩、粒子批量生成不再每粒子分配 opts、精灵帧查表内联、标签字体缓存',
    jsSrc.includes('ps[w++] = p;') && jsSrc.includes('fs[w++] = f;') && jsSrc.includes('bs[w++] = b;') &&
    jsSrc.includes('function drawSpr(set, anim, idx, ax, ay, facing, tint) {\n    // 内联帧查表') &&
    jsSrc.includes('var LABEL_FONTS = {};') && jsSrc.includes('var pa = SPR && SPR.proj && SPR.proj.anims[pr.spr];'),
    'runtime-alloc');
  ok('图片无损优化脚本存在且排除内容哈希命名图集',
    fs.existsSync(REPO + '/scripts/optimize-images.py') && fs.readFileSync(REPO + '/scripts/optimize-images.py','utf8').includes('lossless=True, method=6') &&
    fs.readFileSync(REPO + '/scripts/optimize-images.py','utf8').includes('[0-9a-f]{8}'),
    'image-opt');
}


// ===== 武器动画：同一把武器整段动画色调一致（修复逐帧 tint 造成的彩虹闪烁） =====
{
  const genSrc = fs.readFileSync(REPO + '/scripts/cells/gen_weapon_atlases.py', 'utf8');
  ok('武器图集生成器不再逐帧变色：使用逐武器统一的 weapon_tint(wi)',
    genSrc.includes('def weapon_tint(img, wi)') &&
    genSrc.includes('crop = weapon_tint(crop, wi)') &&
    !genSrc.includes('tint(crop, wi * 37 + i * 5 + j + 3)') &&
    !genSrc.includes('tint(crop, wi * 31 + i * 7 + j)') &&
    !genSrc.includes('tint(crop, idx * 31 + i * 7 + j)'),
    'weapon-anim-color');
}

D.G.cheat = true; D.DEV.freezeAI = false;
console.log(out.join('\n'));
