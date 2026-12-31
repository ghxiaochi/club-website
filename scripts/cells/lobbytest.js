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

// 用法：先 bash scripts/cells/mkdebug.sh，再 node scripts/cells/lobbytest.js（调试产物不要提交）
// 大厅与训练房自检：开局进大厅、装置交互、难度倍率、训练对局与重置、结算保护
const out = [];
const ok = (name, cond, extra) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
const P = () => D.getPlayer();
const run = () => D.G.run;
let ts = 0;
const step = (n) => { for (let i = 0; i < n; i++) { ts += 1000 / 60; rafCb(ts); } };
const qcache = {};
doc.querySelector = (sel) => qcache[sel] || (qcache[sel] = makeEl());
const at = (kind) => {
  const r = run().room;
  const st = r.stations.find((s) => s.kind === kind);
  P().x = st.x - P().w / 2; P().y = D.GY - P().h; P().vx = 0; P().vy = 0; P().onGround = true;
  return D.findInteraction(r);
};
const runs0 = D.G.save.runs;
D.beginRun('balanced');
step(5);
ok('开局进入大厅而不是战斗', D.G.state === 'playing' && run().stage === 0 && run().room.type === 'lobby' && run().room.enemies.length === 0 && run().room.stations.length === 5);
let hit = at('weapon');
ok('武器架可交互并显示当前武器', hit && hit.action === 'station' && hit.data === 'weapon' && hit.label.includes('平衡之刃'), hit ? hit.label : 'null');
D.handleInteract();
ok('武器架打开游戏内武器选择', D.G.overlay === 'swap' && D.G.state === 'paused');
D.chooseSwapWeapon('katana');
ok('选武器后立即生效并回到游戏', run().weapon === 'katana' && D.G.state === 'playing' && !D.G.overlay && D.G.save.weapon === 'katana');
hit = at('difficulty');
D.handleInteract();
ok('难度装置打开面板', D.G.overlay === 'diff' && D.G.state === 'paused');
const e1 = D.makeEnemy('husk', 100, 3, false);
D.chooseDifficulty(1);
const eStd = D.makeEnemy('husk', 100, 3, false);
D.chooseDifficulty(4);
const eHard = D.makeEnemy('husk', 100, 3, false);
ok('难度 5 档可选并影响敌人生命与伤害', D.DIFFS.length === 5 && run().diff.name === '炼狱' && D.G.save.difficulty === 4 && eHard.hp > eStd.hp && eHard.dmg > eStd.dmg && e1.hp === eStd.hp, `husk 标准 ${eStd.hp}/${eStd.dmg} → 炼狱 ${eHard.hp}/${eHard.dmg}`);
D.closePanel();
hit = at('save');
D.handleInteract();
ok('存档终端打开面板', D.G.overlay === 'save');
D.closePanel();
hit = at('training');
D.handleInteract();
ok('进入训练房', run().room.type === 'training' && run().training === true && run().room.stations.length === 2 && run().hp === D.maxHp(run()));
hit = at('train');
D.handleInteract();
const listHtml = (qcache['[data-cells-train-list]'] || {}).innerHTML || '';
const picks = (listHtml.match(/data-cells-train-pick=/g) || []).length;
const enemiesN = Object.keys(D.ENEMY_BASE).length;
ok('训练面板列出全部敌人与 Boss', D.G.overlay === 'training' && picks === enemiesN + 5, `按钮 ${picks} = 敌人 ${enemiesN} + Boss 5`);
D.startDuel('enemy', 'husk');
const t1 = run().room.enemies[0];
const kills0 = run().kills, gold0 = run().gold, cells0 = run().cells;
ok('开始 1 对 1 对局', D.G.state === 'playing' && run().room.enemies.length === 1 && t1.type === 'husk' && Math.abs(P().x - 60) < 1);
D.hitEnemy(t1, 999999, {});
ok('训练击杀无奖励', t1.dead && run().kills === kills0 && run().gold === gold0 && run().cells === cells0 && run().room.pickups.length === 0 && D.G.pending && D.G.pending.duel === true);
step(90);
ok('打完后回到选择界面并回满血', D.G.overlay === 'training' && D.G.state === 'paused' && run().room.enemies.length === 0 && run().hp === D.maxHp(run()) && !P().dead);
D.startDuel('boss', 'warden');
const b1 = run().room.enemies[0];
ok('可以单独对战 Boss', b1.type === 'boss' && b1.variant === 'warden' && D.G.state === 'playing');
D.hitEnemy(b1, 9999999, {});
step(90);
ok('Boss 战结束后同样重置且不计通关', D.G.overlay === 'training' && run().room.enemies.length === 0 && run().bossDown !== true);
D.startDuel('enemy', 'spitter');
run().hp = 1; P().invuln = 0; P().rollT = 0; P().parryT = 0;
D.hurtPlayer(50, P().x + 40);
ok('训练中倒下不结算', P().dead === true && D.G.pending && D.G.pending.duel === true && D.G.state === 'playing');
step(90);
ok('倒下后回到选择界面、复活回满血', D.G.overlay === 'training' && !P().dead && run().hp === D.maxHp(run()) && D.G.save.runs === runs0);
D.closePanel();
hit = at('lobby');
D.handleInteract();
ok('训练房可返回大厅', run().room.type === 'lobby' && run().training === false);
D.finishRun(false, 'abandon');
ok('大厅里放弃只回菜单、不记一局', D.G.state === 'menu' && D.G.save.runs === runs0);
D.beginRun('balanced');
step(3);
hit = at('start');
D.handleInteract();
ok('从大厅出发进入第 1 层战斗', run().stage === 1 && run().room.type === 'combat' && run().room.enemies.length > 0);
console.log(out.join('\n'));
