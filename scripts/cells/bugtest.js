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
ok('五个 Boss 各具备至少 7 种独立招式', variants.every((v) => Object.keys(D.BOSS_ATTACKS[v] || {}).length >= 7), variants.map((v) => v + ':' + Object.keys(D.BOSS_ATTACKS[v] || {}).length).join(' '));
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

// ---- 5. 招架方向：左右、同帧换向与招架窗口内换向 ----
D.G.cheat = false;
D.beginRun('balanced'); step(5);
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

D.G.cheat = true; D.DEV.freezeAI = false;
console.log(out.join('\n'));
