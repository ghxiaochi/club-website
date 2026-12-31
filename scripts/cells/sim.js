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
vm.runInContext(fs.readFileSync(REPO + '/js/cells-weapon-atlases.js', 'utf8'), sandbox, { filename: 'cells-weapon-atlases.js' });
vm.runInContext(fs.readFileSync(REPO + '/js/cells-debug.js', 'utf8'), sandbox, { filename: 'cells-debug.js' });

const D = sandbox.__CELLS_DEBUG;
if (!D) { console.log('no debug hook'); process.exit(1); }
D.beginRun(weapon);
const key = (type, code) => doc.dispatchEvent(new KeyboardEventStub(type, { code, bubbles: true }));
let ts = 0;
let last = '';
const seen = new Set();
const t0 = Date.now();
let pressed = 0;
for (let i = 0; i < frames; i++) {
  ts += 1000 / 60;
  if (i === 30) key('keydown', 'KeyJ');
  if (i === 31) key('keyup', 'KeyJ');
  if (i > 60 && i % 14 === 0 && pressed < presses) { key('keydown', 'KeyJ'); pressed++; setTimeout(() => {}, 0); }
  if (i > 60 && i % 14 === 1) key('keyup', 'KeyJ');
  if (i === 200) { key('keydown', 'KeyD'); }
  if (i === 260) { key('keyup', 'KeyD'); }
  const a = Date.now();
  rafCb(ts);
  if (Date.now() - a > 1500) { console.log('HANG at frame', i); process.exit(2); }
  const p = D.getPlayer();
  if (p && p.attack) {
    const tag = p.attack.idx + ':' + p.attack.s.anim + (p.attack.hitDone ? ':hit' : '');
    if (!seen.has(tag)) { seen.add(tag); last = tag; console.log(`f${i} strike ${p.attack.idx} ${p.attack.s.anim} pre=${p.attack.pre.toFixed(2)} hitAt=${p.attack.hitAt.toFixed(3)} lockEnd=${p.attack.lockEnd.toFixed(3)} dur=${p.attack.dur.toFixed(3)}`); }
  }
}
const run = D.G.run;
const p = D.getPlayer();
console.log('state', D.G.state, 'stage', run && run.stage, 'hp', run && run.hp, 'weapon', run && run.weapon, 'ready', D.isReady(), 'enemies', run && run.room ? run.room.enemies.length : '-', 'proj', run ? run.projectiles.length : '-', 'player', p ? [Math.round(p.x), Math.round(p.y), p.onGround, p.dead] : null, 'ms', Date.now() - t0);
if (run && run.room) console.log('enemies:', run.room.enemies.map(function (e) { return e.type + ':' + Math.round(e.hp) + '/' + Math.round(e.maxHp) + (e.dead ? ':dead' : ''); }).join(' '), 'kills', run.kills);
console.log('strikes seen:', [...seen].join(' | '));
