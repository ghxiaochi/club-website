// 无浏览器冒烟测试：用桩 DOM/Canvas 在 Node 里跑 cells.js 的真实逻辑，检查异常与死循环。
// 用法：先 bash scripts/cells/mkdebug.sh（生成临时 js/cells-debug.js），再 node scripts/cells/sim.js <武器key> [按键次数] [帧数]
// 调试产物（js/cells-debug.js、cells-debug.html）不要提交。
import fs from 'node:fs';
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

// ---- 4. Boss 动作结束回到待机；左右冲撞对称 ----
D.G.cheat = true;
D.beginRun('balanced'); step(3);
D.lobbyAction('training'); D.openTrainingPanel(); D.startDuel('boss', 'warden'); step(2);
const b = run().room.enemies[0];
function bossTrial(facing) {
  P().x = facing > 0 ? 620 : 60; P().y = D.GY - P().h;
  b.x = 300; b.facing = facing; b.phase = 1; b.hp = b.maxHp; b.mode = 'idle'; b.t = 0; b.vx = 0; b.onGround = true; b.y = D.GY - b.h; b.move = null;
  D.sprLogClear();
  D.startBossMove(b, D.BOSS_MOVES.warden.find((m) => m.id === 'shieldCharge'));
  const xs = [b.x];
  for (let f = 0; f < 130; f++) { step(1); xs.push(b.x); }
  const anims = D.sprLog().map((l) => l[1]);
  const afterAct = anims.slice(-12);
  return { xs, end: b.x, mode: b.mode, idlePlayed: afterAct.indexOf('idle') >= 0, lastAnims: afterAct };
}
const bR = bossTrial(1), bL = bossTrial(-1);
const bMirror = bR.xs.every((x, i) => Math.abs((x - 300) + (bL.xs[i] - 300)) < 0.05);
ok('Boss 冲撞左右位移对称', bMirror && bR.end > 400 && bL.end < 200, `R ${bR.end.toFixed(1)} L ${bL.end.toFixed(1)}`);
ok('Boss 动作结束后回到待机动画', bR.mode !== 'mv_act' && bR.idlePlayed, `mode=${bR.mode} near=${JSON.stringify(bR.lastAnims)}`);
console.log(out.join('\n'));
