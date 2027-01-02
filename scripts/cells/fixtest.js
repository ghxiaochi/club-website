// 本轮 4 项修复的回归自测：攻击动画时序、副手连段、全屏（含页面内全屏兜底）、固定按键模式。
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
const out = [];
const ok = (name, cond, extra) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
const P = () => D.getPlayer();
const run = () => D.G.run;
let ts = 0;
const step = (n) => { for (let i = 0; i < n; i++) { ts += 1000 / 60; rafCb(ts); } };
const key = (type, code) => doc.dispatchEvent(new KeyboardEventStub(type, { code, bubbles: true }));
const tap = (btn, id) => { btn.emit('pointerdown', { pointerId: id }); btn.emit('pointerup', { pointerId: id }); };
const keyTap = (code) => { key('keydown', code); key('keyup', code); };
function battle(weapon, weapon2) {
  D.G.cheat = false; D.DEV.freezeAI = false;
  D.beginRun(weapon); D.G.cheat = true; D.DEV.freezeAI = true; step(3);
  const r = run(), p = P();
  if (weapon2 !== undefined) { r.weapon2 = weapon2; D.G.save.weapon2 = weapon2; }
  r.room.enemies.length = 0;
  p.dead = false; p.x = 300; p.y = D.groundOr(r.room, p.x + p.w / 2) - p.h; p.vx = 0; p.vy = 0; p.onGround = true; p.facing = 1;
  p.invuln = 0; p.rollT = 0; p.parryT = 0; p.parryCd = 0; p.attack = null; p.castLock = 0; p.attackCd = 0;
  p.blocking = false; p.skillCd = 0; p.novaCd = 0; p.comboStep = 0; p.comboTimer = 0; p.offCd = 0; p.offhandActive = null;
  r.hp = D.maxHp(r); D.G.pending = null; D.G.state = 'playing'; D.G.overlay = null; D.G.hitstop = 0;
  return { r, p, room: r.room };
}
const atlasFrames = (set, anim) => { const a = D.SPR[set] && D.SPR[set].anims[anim]; return a ? Math.floor(a.length / 7) : 0; };

// ===== 1. 攻击动画时序：帧数取实际图集、每帧间隔均匀、不掉帧、不卡在末帧 =====
{
  const keys = Object.keys(D.WEAPONS);
  let nBad = 0, dropped = 0, stuck = 0, hitLate = 0, wrongN = 0, checked = 0;
  const badSamples = [];
  let tickTs = 0;
  const tick = () => { tickTs += 1000 / 60; D.update(1 / 60); D.draw(tickTs / 1000); };
  const strike = (keyW, idx) => {
    const { p } = battle(keyW);
    const w = D.WEAPONS[keyW];
    p.comboStep = idx; p.comboTimer = 0.5; D.buf.attack = 0.3;
    const log = D.sprLog(); D.sprLogClear();
    let seen = 0; const holds = []; let cur = -1, cnt = 0;
    tick();
    const a = p.attack;
    if (!a) return null;
    const s = a.s;
    const scan = () => {
      for (; seen < log.length; seen++) {
        const e = log[seen];
        if (e[0] !== w.atlas || e[1] !== s.anim) continue;
        if (e[2] === cur) cnt++; else { if (cur >= 0) holds.push([cur, cnt]); cur = e[2]; cnt = 1; }
      }
    };
    scan();
    for (let i = 0; i < 900 && p.attack === a; i++) { tick(); scan(); }
    if (cur >= 0) holds.push([cur, cnt]);
    return { a, w, s, holds };
  };
  for (const keyW of keys) {
    const w = D.WEAPONS[keyW];
    const idxs = w.combo.length > 3 ? [0, 1, 2] : w.combo.map((_, i) => i);
    for (const idx of idxs) {
      const res = strike(keyW, idx);
      if (!res) continue;
      checked++;
      const { a, s, holds } = res;
      const real = atlasFrames(w.atlas, s.anim);
      if (a.n !== real) wrongN++;
      const drawn = new Set(holds.map((h) => h[0]));
      // 任何一帧没画到都算掉帧（第 0 帧也不允许被起招那一步吃掉）
      const missing = []; for (let f = 0; f < real; f++) if (!drawn.has(f)) missing.push(f);
      if (missing.length) { dropped++; if (badSamples.length < 8) badSamples.push('MISS ' + keyW + '#' + idx + ' n=' + real + ' miss=' + missing.join(',') + ' ft=' + a.ft.toFixed(4) + ' dur=' + a.dur.toFixed(3) + ' animEnd=' + a.animEnd.toFixed(3) + ' pre=' + a.pre + ' post=' + a.post); }
      const k = a.ft * 60; // 每帧应停留的游戏步数（1 步 = 1/60 秒）
      let maxMid = 0, lastHold = 0;
      holds.forEach((h) => { if (h[0] === real - 1) lastHold = h[1]; else if (h[0] > 0 || !s.pre) maxMid = Math.max(maxMid, h[1]); });
      const expectLast = k + Math.max(0, a.dur - a.animEnd) * 60 + 4;
      const stuckNow = maxMid > Math.ceil(k) + 2 || lastHold > expectLast + 4;
      if (stuckNow) stuck++;
      if (a.hitAt > a.animEnd + 2 * a.ft + 1e-6 && real > 1) hitLate++;
      if (missing.length || stuckNow || a.n !== real) { nBad++; if (badSamples.length < 6) badSamples.push(keyW + '#' + idx + ' n=' + a.n + '/' + real + ' miss=' + missing.length + ' maxMid=' + maxMid + ' last=' + lastHold + '/' + Math.round(expectLast) + ' hitAt=' + a.hitAt.toFixed(2) + ' animEnd=' + a.animEnd.toFixed(2)); }
    }
  }
  ok('攻击动画：每段出招的帧数等于武器图集实际帧数（共 ' + checked + ' 段）', wrongN === 0, 'wrongN=' + wrongN + ' ' + badSamples.join(' | '));
  ok('攻击动画：每段都播完全部帧，不掉帧', dropped === 0, 'dropped=' + dropped + ' ' + badSamples.filter((x) => x.indexOf('MISS') === 0).join(' | '));
  ok('攻击动画：帧间隔均匀、没有播到一半卡在末帧', stuck === 0, 'stuck=' + stuck);
  ok('攻击动画：命中帧落在动画播放期间（不滞后于动画结束 2 帧）', hitLate === 0, 'hitLate=' + hitLate);
  ok('攻击动画：抽查一段逐帧记录（平衡之刃第 1 段 13 帧各停 2 步、无缺帧）', (() => {
    const res = strike('balanced', 0); if (!res) return false;
    const real = atlasFrames(res.w.atlas, res.s.anim);
    const seq = res.holds.map((h) => h[0]);
    return real === 13 && seq.slice(0, 13).join(',') === Array.from({ length: 13 }, (_, i) => i).join(',') && res.holds.slice(0, 12).every((h) => h[1] >= 1 && h[1] <= 3);
  })(), (() => { const res = strike('balanced', 0); return res ? 'holds=' + res.holds.map((h) => h[0] + 'x' + h[1]).join(' ') : 'none'; })());
}

// ===== 2. 副手连段：副手键连按能打出副手武器的全部段数，结束后换回主手 =====
{
  const MAIN = 'balanced', OFF = 'exp_light_1'; // 主手平衡之刃（6 段）、副手锈剑（3 段）
  const seqOf = (press) => {
    const { r, p } = battle(MAIN, OFF);
    const seq = []; let last = null, usedOff = false;
    for (let i = 0; i < 220; i++) {
      if (i % 6 === 0 && i < 60) press();
      step(1);
      if (p.attack && p.attack !== last) { last = p.attack; seq.push({ idx: p.attack.idx, w: r.weapon, off: !!p.offhandActive }); }
      if (p.offhandActive) usedOff = true;
    }
    return { seq, r, p, usedOff };
  };
  const kb = seqOf(() => keyTap('KeyF'));
  const offIdx = kb.seq.filter((x) => x.off).map((x) => x.idx);
  ok('副手连段（键盘 F 连按）：副手武器打出全部 3 段', offIdx.slice(0, 3).join(',') === '0,1,2', 'offIdx=' + offIdx.join(','));
  ok('副手连段：只按副手键时主手不出招', kb.seq.every((x) => x.off), 'mainStrikes=' + kb.seq.filter((x) => !x.off).length);
  ok('副手连段：出招期间使用副手武器，结束后换回主手', kb.seq.filter((x) => x.off).every((x) => x.w === OFF) && kb.p.offhandActive === null && kb.r.weapon === MAIN, 'weapon=' + kb.r.weapon + ' active=' + !!kb.p.offhandActive);
  const tc = seqOf(() => tap(slotBtns[1], 300));
  const offIdxT = tc.seq.filter((x) => x.off).map((x) => x.idx);
  ok('副手连段（触屏副手槽连按）：同样打出全部 3 段并换回主手', offIdxT.slice(0, 3).join(',') === '0,1,2' && tc.r.weapon === MAIN, 'offIdx=' + offIdxT.join(','));
  // 副手连段窗口内按主手攻击：立刻换回主手并出主手招
  const { r, p } = battle(MAIN, OFF);
  keyTap('KeyF'); step(4);
  let guard = 0; while (p.attack && guard++ < 200) step(1);
  ok('副手收招后处于连段窗口（副手仍生效）', !!p.offhandActive && !p.attack, 'active=' + !!p.offhandActive + ' comboTimer=' + p.comboTimer.toFixed(2));
  keyTap('KeyJ'); step(3);
  ok('连段窗口内按主手攻击：立即换回主手并出主手招', r.weapon === MAIN && p.offhandActive === null && !!p.attack, 'weapon=' + r.weapon + ' attack=' + !!p.attack);
  // 不再按副手：连段窗口结束后换回主手
  const b2 = battle(MAIN, OFF);
  keyTap('KeyF'); step(4); guard = 0; while (b2.p.attack && guard++ < 200) step(1);
  step(40);
  ok('副手一段打完后不再按：连段窗口结束自动换回主手', b2.p.offhandActive === null && b2.r.weapon === MAIN, 'weapon=' + b2.r.weapon);
}

// ===== 3. 全屏：系统全屏不可用/被拒绝时退到页面内全屏；导航栏在全屏元素内 =====
{
  const fsOn = () => app.classList.contains('is-fs-fallback');
  const label = () => fullBtn.getAttribute('aria-label');
  // (a) 没有 Fullscreen API
  delete app.requestFullscreen; delete app.webkitRequestFullscreen;
  doc.fullscreenElement = null;
  fullBtn.emit('click', {});
  ok('全屏：系统全屏不可用时点「全屏」进入页面内全屏（整页铺满视口）', fsOn() && doc.documentElement.classList.contains('cells-fs-fallback') && label() === '退出全屏', 'on=' + fsOn() + ' label=' + label());
  // Esc 退出
  D.G.state = 'playing';
  keyTap('Escape');
  ok('全屏：页面内全屏下按 Esc 退出', !fsOn() && label() === '全屏游玩', 'on=' + fsOn() + ' label=' + label());
  fullBtn.emit('click', {});
  ok('全屏：再次点击可重新进入/再点退出', fsOn() && (fullBtn.emit('click', {}), !fsOn()), 'on=' + fsOn());
  // (b) API 存在但被拒绝（document.fullscreenEnabled=false 的内核）
  app.requestFullscreen = () => Promise.reject(new TypeError('Fullscreen is not supported'));
  fullBtn.emit('click', {});
  await new Promise((res) => setTimeout(res, 0));
  ok('全屏：requestFullscreen 被拒绝（Fullscreen is not supported）时退到页面内全屏', fsOn() && label() === '退出全屏', 'on=' + fsOn() + ' label=' + label());
  fullBtn.emit('click', {});
  // (c) 系统全屏可用
  app.requestFullscreen = () => { doc.fullscreenElement = app; doc.dispatchEvent({ type: 'fullscreenchange' }); return Promise.resolve(); };
  doc.exitFullscreen = () => { doc.fullscreenElement = null; doc.dispatchEvent({ type: 'fullscreenchange' }); };
  fullBtn.emit('click', {});
  await new Promise((res) => setTimeout(res, 0));
  ok('全屏：系统全屏可用时走系统全屏，不启用兜底', !fsOn() && doc.fullscreenElement === app && label() === '退出全屏', 'on=' + fsOn() + ' label=' + label());
  fullBtn.emit('click', {});
  ok('全屏：系统全屏下再点一次退出', doc.fullscreenElement === null && label() === '全屏游玩', 'label=' + label());
  // (d) 静态结构
  const html = fs.readFileSync(REPO + '/cells.html', 'utf8');
  const css = fs.readFileSync(REPO + '/css/cells.css', 'utf8');
  const appStart = html.indexOf('id="cells-app"'), topStart = html.indexOf('<header class="cells-top">'), playStart = html.indexOf('<div class="cells-play">');
  ok('全屏：导航栏 .cells-top 位于全屏元素 #cells-app 之内（游戏画面内）', appStart > 0 && topStart > appStart && topStart < playStart, 'app=' + appStart + ' top=' + topStart + ' play=' + playStart);
  ok('全屏：兜底样式铺满视口且不裁内容（position:fixed + 100dvh + 导航栏 flex:0 0 auto / z-index:70）',
    /\.cells-app\.is-fs-fallback\s*\{[^}]*position:\s*fixed[^}]*height:\s*100dvh[^}]*overflow:\s*hidden/.test(css) &&
    /\.cells-app\.is-fs-fallback \.cells-top\s*\{[^}]*flex:\s*0 0 auto[^}]*z-index:\s*70/.test(css) &&
    css.includes('html.cells-fs-fallback, html.cells-fs-fallback body { overflow: hidden; }'), 'css');
  ok('全屏：弹层在全屏时从导航栏下沿开始（--cells-top-h），不遮导航栏', /\.cells-app\.is-fs-fallback \.cells-overlay\s*\{\s*top:\s*var\(--cells-top-h/.test(css) && /\.cells-app:fullscreen \.cells-overlay,\s*\n\.cells-app:-webkit-full-screen \.cells-overlay,\s*\n\.cells-app\.is-fs-fallback \.cells-overlay/.test(css), 'overlay');
  const need = ['.cells-app.is-fs-fallback .cells-play', '.cells-app.is-fs-fallback .cells-stage', '.cells-app.is-fs-fallback .cells-foot'];
  ok('全屏：兜底模式与系统全屏共用同一套布局规则（play/stage/foot 均已镜像）', need.every((n) => css.includes(n)), need.filter((n) => !css.includes(n)).join(','));
}

// ===== 4. 固定按键：掌机区不显示时固定键仍出现并可用；掌机区显示时回到左区 =====
{
  delete store[D.STICK_MODE_KEY]; delete store[D.STICK_POS_KEY];
  D.loadStickPrefs();
  const { p } = battle('balanced');
  // 掌机区不显示（display:none）：宿主尺寸为 0
  leftHost._rect = { left: 0, top: 0, width: 0, height: 0 };
  D.setStickMode('fixed', { silent: true });
  const cx = parseFloat(stick.style.left), cy = parseFloat(stick.style.top);
  ok('固定按键：掌机区不显示时固定键挂在 body 上并按视口定位（出现在画面内）',
    stick.parentNode === body && stick.classList.contains('is-fixed') && stick.classList.contains('is-free') && isFinite(cx) && isFinite(cy) && cx > 0 && cx < sandbox.innerWidth && cy > 0 && cy < sandbox.innerHeight,
    'left=' + stick.style.left + ' top=' + stick.style.top + ' cls=' + stick.className);
  stick.emit('pointerdown', { pointerId: 400, clientX: cx, clientY: cy });
  step(2);
  sandbox.dispatchEvent({ type: 'pointermove', pointerId: 400, clientX: cx - 30, clientY: cy, preventDefault() {} });
  step(2);
  const movedX = D.getTouch().stickX;
  sandbox.dispatchEvent({ type: 'pointerup', pointerId: 400 });
  step(2);
  ok('固定按键：兜底位置的固定键可正常推杆移动、松手回中', movedX < -0.28 && D.getTouch().stickX === 0, 'x=' + movedX.toFixed(2) + ' rest=' + D.getTouch().stickX);
  // 掌机区重新显示（转屏/窗口变化）→ 回到左区
  leftHost._rect = { left: 19, top: 269, width: 92, height: 144 };
  sandbox.dispatchEvent({ type: 'resize' });
  ok('固定按键：掌机区可见时固定键回到左侧掌机区', leftHost.children.indexOf(stick) !== -1 && !stick.classList.contains('is-free') && stick.style.left === '', 'parent=' + (stick.parentNode.className || stick.parentNode.tagName));
  // 菜单/暂停等弹层打开时提示“进入游戏后显示”
  D.setStickMode('float', { silent: true });
  D.G.overlay = 'menu';
  D.setStickMode('fixed', { silent: false });
  ok('固定按键：弹层打开时切换模式给出“进入游戏后显示”的提示', /进入游戏后显示/.test(D.G.lastToast || ''), D.G.lastToast);
  D.G.overlay = null; D.setStickMode('float', { silent: true });
}

console.log(out.join('\n'));
