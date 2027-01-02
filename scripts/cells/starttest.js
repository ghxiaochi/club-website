// 开局自愈回归：图集请求挂起 / 失败 / 缓存损坏时，点「开始下潜」不会被永远挡在菜单外。
// 可记录事件的 DOM 桩 + 真实 pointer/键盘事件派发（Node，无浏览器）。
// 用法：先 bash scripts/cells/mkdebug.sh（生成临时 js/cells-debug.js），再 node scripts/cells/touchtest.js
// 覆盖：右手 7 个交互位、左手修复键、副手槽可用、盾牌轻触招架 / 长按防御、无盾不可招架、技能槽独立选择与混搭、固定摇杆。
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
process.on('unhandledRejection', () => {}); // 旧实现的 requestFullscreen 被拒绝时会抛出未处理的 Promise 拒绝
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(__dirname, '..', '..');

function makeClassList() {
  const set = new Set();
  return {
    add() { for (const c of arguments) set.add(c); },
    remove() { for (const c of arguments) set.delete(c); },
    toggle(c, on) { const v = on === undefined ? !set.has(c) : !!on; if (v) set.add(c); else set.delete(c); return v; },
    contains(c) { return set.has(c); }
  };
}
function makeEl(attrs) {
  const el = {
    _attrs: Object.assign({}, attrs || {}), _listeners: {}, _rect: null, _children: [], parentNode: null,
    addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); },
    removeEventListener() {},
    emit(type, ev) {
      const e = Object.assign({ type, target: el, preventDefault() {}, stopPropagation() {}, button: 0, pointerId: 1, pointerType: 'touch', clientX: 0, clientY: 0 }, ev || {});
      (this._listeners[type] || []).forEach((fn) => fn(e));
      return e;
    },
    setAttribute(k, v) { this._attrs[k] = String(v); }, removeAttribute(k) { delete this._attrs[k]; },
    getAttribute(k) { return k in this._attrs ? this._attrs[k] : null; }, hasAttribute(k) { return k in this._attrs; },
    classList: makeClassList(), style: {}, dataset: {}, hidden: false, textContent: '', innerHTML: '', value: '',
    focus() {}, blur() {}, click() {}, closest(sel) {
      if (sel === "button" || sel === "a" || sel === "label") return null;
      return null;
    },
    querySelector() { return makeEl(); }, querySelectorAll() { return []; },
    getBoundingClientRect() { return this._rect || { width: 960, height: 540, left: 0, top: 0 }; },
    getContext() { return makeCtx(); }, width: 960, height: 540,
    get children() { return this._children; },
    get firstChild() { return this._children[0] || null; },
    appendChild(c) { const i = this._children.indexOf(c); if (i >= 0) this._children.splice(i, 1); this._children.push(c); c.parentNode = this; return c; },
    removeChild(c) { const i = this._children.indexOf(c); if (i >= 0) this._children.splice(i, 1); c.parentNode = null; return c; },
    insertBefore(c, ref) { const i = this._children.indexOf(c); if (i >= 0) this._children.splice(i, 1); const j = ref ? this._children.indexOf(ref) : -1; if (j < 0) this._children.push(c); else this._children.splice(j, 0, c); c.parentNode = this; return c; },
    setPointerCapture() {}, contains() { return false; }
  };
  return el;
}
function uni() {
  const f = function () {};
  return new Proxy(f, {
    get(t, k) { if (k === 'then' || k === Symbol.toPrimitive) return undefined; return uni(); },
    apply() { return uni(); }, set() { return true; }
  });
}
function makeCtx() {
  const t = {
    globalAlpha: 1, lineWidth: 1, fillStyle: '#000', strokeStyle: '#000', font: '10px sans-serif',
    textAlign: 'left', textBaseline: 'alphabetic', globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: false, shadowBlur: 0, shadowColor: '', lineCap: 'butt', lineJoin: 'miter', filter: 'none'
  };
  return new Proxy(t, {
    get(o, k) { if (k in o) return o[k]; if (typeof k === 'symbol') return undefined; return function () { return uni(); }; },
    set(o, k, v) { o[k] = v; return true; }
  });
}

// --- 持久元素：右手 7 槽 + 左手修复键 + 固定摇杆 ---
const slotActs = ['attack', 'offhand', 'skill', 'nova', 'interact', 'roll', 'jump'];
const slotBtns = slotActs.map((act, i) => makeEl({ 'data-cells-slot': 's' + i, 'data-cells-touch': act }));
const flaskBtn = makeEl({ 'data-cells-touch': 'flask' });
const leftHost = makeEl({ class: 'cells-pad__left' });
const knob = makeEl({ 'data-cells-stick-knob': '' });
const handle = makeEl({ 'data-cells-stick-handle': '' });
const stick = makeEl({ 'data-cells-stick': '' });
stick._rect = { left: 40, top: 400, width: 90, height: 90 };
stick.appendChild(knob); stick.appendChild(handle);
leftHost.appendChild(stick); leftHost.appendChild(flaskBtn);
const body = makeEl();
body.appendChild(leftHost);
const app = makeEl({ id: 'cells-app' });
const fullBtn = makeEl({ 'data-cells-fullscreen': '' });
const topEl = makeEl({ class: 'cells-top' });
app.appendChild(topEl);

const docListeners = {};
const winListeners = {};
const doc = {
  readyState: 'complete',
  documentElement: Object.assign(makeEl(), { dataset: {} }),
  addEventListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); },
  removeEventListener() {},
  dispatchEvent(ev) { (docListeners[ev.type] || []).forEach((fn) => fn(ev)); return true; },
  querySelector(sel) {
    if (sel === "#cells-app") return app;
    if (sel === "[data-cells-fullscreen]") return fullBtn;
    if (sel === ".cells-top") return topEl;
    if (sel === "[data-cells-stick]") return stick;
    if (sel === "[data-cells-stick-knob]") return knob;
    if (sel === "[data-cells-stick-handle]") return handle;
    if (sel === ".cells-pad__left") return leftHost;
    if (sel === "[data-cells-action=\"stick-mode\"]") return stickModeBtn;
    return qcache[sel] || (qcache[sel] = makeEl());
  },
  querySelectorAll(sel) {
    if (sel.indexOf("[data-cells-slot]") !== -1) return sel.indexOf("flask") !== -1 ? slotBtns.concat([flaskBtn]) : slotBtns.slice();
    if (sel.indexOf("[data-cells-touch='flask']") !== -1) return [flaskBtn];
    return [];
  },
  getElementById() { return makeEl(); }, createElement() { return makeEl(); },
  activeElement: null, hidden: false, body: body
};
const stickModeBtn = makeEl({ 'data-cells-action': 'stick-mode' });
const qcache = {};
let rafCb = null;
const store = {};
const sandbox = {
  console, Math, JSON, Date, Object, Array, String, Number, Boolean, RegExp, Error, isFinite, parseInt, parseFloat,
  setTimeout, clearTimeout, setInterval, clearInterval, Promise,
  document: doc,
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
  performance: { now: () => Date.now() },
  navigator: { userAgent: 'node', maxTouchPoints: 5 },
  location: { hash: '', href: 'http://x/cells.html' },
  requestAnimationFrame(cb) { rafCb = cb; return 1; },
  cancelAnimationFrame() {},
  addEventListener(type, fn) { (winListeners[type] = winListeners[type] || []).push(fn); },
  removeEventListener() {},
  dispatchEvent(ev) { (winListeners[ev.type] || []).forEach((fn) => fn(ev)); return true; },
  matchMedia() { return { matches: false, addEventListener() {}, removeEventListener() {} }; },
  innerWidth: 390, innerHeight: 844, devicePixelRatio: 2, scrollX: 0, scrollY: 0
};
sandbox.window = sandbox;
sandbox.self = sandbox;
sandbox.globalThis = sandbox;
class Element {}
sandbox.Element = Element;
sandbox.HTMLElement = Element;
const imgBehavior = { mode: 'ok', calls: [], hung: new Set(), failed: new Set() };
class ImageStub {
  constructor() { this.complete = false; this.naturalWidth = 1024; this.naturalHeight = 2048; this._src = ''; }
  set src(v) {
    this._src = v;
    if (!v) return; // 看门狗取消请求
    imgBehavior.calls.push(v);
    const base = v.split('?')[0], m = imgBehavior.mode;
    if (m === 'hang' && !imgBehavior.hung.has(base)) { imgBehavior.hung.add(base); return; } // 第一次请求永远不返回
    if (m === 'fail' || (m === 'failFirst' && !imgBehavior.failed.has(base))) { imgBehavior.failed.add(base); if (this.onerror) this.onerror(); return; }
    this.complete = true; if (this.onload) this.onload();
  }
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
const out = [];
const ok = (name, cond, extra) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
const started = () => D.G.state === 'playing' && !!D.G.run && D.G.run.room;
const fresh = (mode) => {
  imgBehavior.mode = mode; imgBehavior.hung.clear(); imgBehavior.failed.clear(); imgBehavior.calls.length = 0;
  D.resetSprites();
  D.setSprTimeouts(60, 400);
  D.G.cheat = true;
};

// 1. 图集请求挂起（弱网 / Service Worker 不返回）：看门狗超时 → 重试 → 正常开局
fresh('hang');
D.beginRun('balanced');
ok('请求挂起时：点开始后先进入等待（不直接卡死）', !started() && D.getRunPending() !== null, 'state=' + D.G.state);
await wait(900);
ok('请求挂起时：超时后自动重试并成功开局', started(), 'state=' + D.G.state + ' hero=' + D.sprState().hero);

// 2. 第一次请求失败（缓存里是损坏的旧图）：重试带时间戳绕过缓存
fresh('failFirst');
D.beginRun('balanced');
await wait(900);
const busted = imgBehavior.calls.filter((u) => /hero\.webp/.test(u) && /[?&]r=\d+/.test(u)).length;
ok('首次失败后：重试带时间戳重新取图并成功开局', started() && busted >= 1, 'state=' + D.G.state + ' busted=' + busted);

// 3. 图集一直失败（离线）：到点先进入游戏，图集后台继续重试，恢复后自动补齐
fresh('fail');
D.beginRun('balanced');
await wait(900);
ok('图集一直失败：兜底计时到点后先进入游戏（不再卡在菜单），并提示画面稍后补齐', started() && D.sprState().hero === 3 && /先进入游戏/.test(D.G.lastToast || ''), 'state=' + D.G.state + ' toast=' + D.G.lastToast + ' hero=' + D.sprState().hero);
imgBehavior.mode = 'ok';
await wait(3600);
ok('图集一直失败：恢复后后台重试成功，状态回到就绪', D.sprState().hero === 2, 'hero=' + D.sprState().hero);

console.log(out.join('\n'));
