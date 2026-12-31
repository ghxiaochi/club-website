// 用法：先 bash scripts/cells/mkdebug.sh，再 node scripts/cells/devtest.js（调试产物不要提交）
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

// 开发者模式自检：默认关闭且改不动；开启后可改并立即生效；关闭后全部恢复、存档不变
const out = [];
const ok = (name, cond, extra) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
const run = () => D.G.run;
let ts = 0;
const step = (n) => { for (let i = 0; i < n; i++) { ts += 1000 / 60; rafCb(ts); } };
const rows = D.devRows();
const snap = () => rows.map((r) => r.get());
const idx = (group, label) => rows.findIndex((r) => r.group === group && r.label === label);
const saveJson = () => JSON.stringify(D.G.save);

D.beginRun('balanced');
step(3);
const h0 = snap();
ok('默认关闭', D.G.cheat === false && D.DEV.timeScale === 1 && !D.DEV.freezeAI && !D.DEV.showBoxes && !D.DEV.showStats && D.DEV.orig === null);
ok('未开启时改不动数值', D.devSet(idx('玩家', '基础生命'), 5) === false && D.TUNE.baseHp === 100);
const cnt = (p) => new Set(rows.filter((r) => r.group.startsWith(p)).map((r) => r.group)).size;
ok('可调项覆盖玩家 / 敌人 / Boss / 武器 / 难度', ['玩家', '敌人成长', '难度 · 标准'].every((g) => rows.some((r) => r.group === g)) && cnt('敌人 · ') === 52 && cnt('Boss · ') === 5 && cnt('武器 · ') === 126 && cnt('难度 · ') === 5, `共 ${rows.length} 项：敌人 ${cnt('敌人 · ')} 组 / Boss ${cnt('Boss · ')} 组 / 武器 ${cnt('武器 · ')} 组 / 难度 ${cnt('难度 · ')} 组`);
const save0 = saveJson();
D.toggleCheat(true);
ok('开启后记录原值', D.G.cheat === true && D.DEV.orig.length === rows.length && JSON.stringify(D.DEV.orig) === JSON.stringify(h0));
const husk = D.enemyName('husk');
const eBefore = D.makeEnemy('husk', 100, 3, false);
const bBefore = D.makeBoss(100, 5);
const cfgHp0 = D.BOSS_CFG.warden.hp;
D.devSet(idx('玩家', '基础生命'), 500);
D.devSet(idx('玩家', '重力'), 2000);
D.devSet(idx('敌人 · ' + husk, '生命'), 1);
D.devSet(idx('Boss · 回廊看守者', '生命'), 1000);
D.devSet(idx('武器 · 平衡之刃', '第 1 段伤害'), 999);
D.devSet(idx('难度 · 标准', '敌人生命倍率'), 2);
const eAfter = D.makeEnemy('husk', 100, 3, false);
const bAfter = D.makeBoss(100, 5);
ok('玩家数值生效', D.maxHp(run()) === 500 && rows[idx('玩家', '重力')].get() === 2000);
ok('敌人数值生效', D.ENEMY_BASE.husk.hp === 1 && eAfter.hp === Math.round(Math.round(1 * 4.8 * (1 + 2 * 0.27)) * 2) && eBefore.hp === 207, `husk 生命 ${eBefore.hp} → ${eAfter.hp}`);
ok('Boss 数值生效', bAfter.maxHp === Math.round(1000 * 1.1 * 2) && bBefore.maxHp === Math.round(cfgHp0 * 1.1), `看守者 ${bBefore.maxHp} → ${bAfter.maxHp}`);
ok('武器数值生效', D.WEAPONS.balanced.combo[0].dmg === 999);
ok('难度数值生效', run().diff.hp === 2);
D.startRoom(1, 'combat');
const live = run().room.enemies[0];
const ratio = live.hp / live.maxHp;
const maxBefore = live.maxHp;
D.devSet(idx('敌人成长', '生命倍率 HP_SCALE'), 10);
ok('场内敌人立即按新数值重算', live.maxHp > maxBefore * 1.9 && Math.abs(live.hp / live.maxHp - ratio) < 0.05, `${maxBefore} → ${live.maxHp}`);
const t0 = run().time;
step(60);
const dt1 = run().time - t0;
D.DEV.timeScale = 4;
const t1 = run().time;
step(60);
const dt4 = run().time - t1;
ok('时间流速 ×4 生效', dt4 > dt1 * 3.2 && dt4 < dt1 * 4.8, `60 帧：×1 ${dt1.toFixed(2)}s，×4 ${dt4.toFixed(2)}s`);
D.DEV.freezeAI = true;
const ex = run().room.enemies.map((e) => e.x + ':' + e.mode);
step(60);
ok('冻结敌人 AI', JSON.stringify(run().room.enemies.map((e) => e.x + ':' + e.mode)) === JSON.stringify(ex));
ok('打开面板会暂停游戏', D.openDevPanel() === true && D.G.overlay === 'dev' && D.G.state === 'paused');
D.closePanel();
D.toggleCheat(false);
ok('关闭后数值全部恢复', D.G.cheat === false && JSON.stringify(snap()) === JSON.stringify(h0) && D.DEV.orig === null);
ok('关闭后开关复位', D.DEV.timeScale === 1 && !D.DEV.freezeAI && !D.DEV.showBoxes && !D.DEV.showStats && !D.G.overlay);
const eBack = D.makeEnemy('husk', 100, 3, false);
const bBack = D.makeBoss(100, 5);
ok('关闭后行为与改动前一致', eBack.hp === eBefore.hp && eBack.dmg === eBefore.dmg && bBack.maxHp === bBefore.maxHp && D.maxHp(run()) === 100 && D.WEAPONS.balanced.combo[0].dmg === 25);
ok('存档未被写入', saveJson() === save0);
console.log(out.join('\n'));
