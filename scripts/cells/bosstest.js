// BOSS 招式回归：逐招核对「判定时刻画面上是攻击帧」「动画铺满出招全程（不卡末帧、不被截断）」，并核对判定/时长表与招式逻辑一致。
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
const P = () => D.getPlayer();
const run = () => D.G.run;
let ts = 0;
const step = (n) => { for (let i = 0; i < n; i++) { ts += 1000 / 60; rafCb(ts); } };
const DT = 1 / 60;
const out = [];
const ok = (name, cond, extra) => out.push((cond ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
function setup(variant, playerDx, phase) {
  D.G.cheat = false; D.DEV.freezeAI = true;
  D.beginRun('balanced'); D.G.cheat = true; step(3);
  const r = run(), p = P(), room = r.room;
  const stage = D.STAGES.findIndex((s) => s.bossVariant === variant) + 1;
  room.enemies.length = 0;
  const boss = D.makeBoss(300, stage);
  boss.x = 300; boss.y = D.groundOr(room, 300 + boss.w / 2) - boss.h; boss.mode = 'idle'; boss.t = 0; boss.facing = 1; boss.phase = phase; boss.summonLeft = 0;
  room.enemies.push(boss);
  D.G.cheat = false;
  p.dead = false; p.x = Math.max(8, Math.min(room.worldW - 40, 300 + boss.w / 2 + playerDx - p.w / 2)); p.y = D.groundOr(room, p.x + p.w / 2) - p.h; p.vx = 0; p.vy = 0; p.onGround = true; p.invuln = 0;
  r.hp = 100000; D.G.pending = null; D.G.state = 'playing'; D.G.overlay = null; D.G.hitstop = 0;
  return { r, p, room, boss };
}
function runMove(variant, id, playerDx, phase) {
  const { r, p, room, boss } = setup(variant, playerDx, phase);
  D.bossSetAtk(boss, id);
  const stepFn = D.SKILLS.boss[variant][id].step;
  const cfg = D.BOSS_SPR[variant], set = cfg.set;
  const rec = { tJ: null, tE: null, jFrame: null, jAnim: null, n: 0, f: 0, loop: false, reached: -1, lastFrom: null, tEnd: null, invisible: 0, err: null, same: false };
  let prevProj = r.projectiles.length, atkAnim = null, maxIdx = -1, lastReachedT = null, prevIdx = -1, back = 0;
  let seen = new Set(r.projectiles);
  for (let i = 0; i < 400; i++) {
    boss.bossAtk.t += DT;
    const t = boss.bossAtk.t;
    const hp0 = r.hp;
    let done = false;
    try { done = stepFn(boss, DT, p, room); } catch (err) { rec.err = String(err && err.message); break; }
    const hp1 = r.hp;
    ts += 1000 / 60;
    D.update(DT);
    let projNow = false;
    for (const pr of r.projectiles) if (!seen.has(pr)) { projNow = true; break; }
    seen = new Set(r.projectiles);
    D.draw(ts / 1000);
    const anim = boss.sprAnim, idx = Math.floor(boss.sprIdx || 0), loop = boss.sprLoop !== false;
    const n = anim ? Math.floor(((D.SPR[set].anims[anim]) || []).length / 7) : 0;
    if (anim && !n) rec.invisible++;
    const jt = D.BOSS_JUDGE[variant][id];
    const tjT = jt && jt[phase - 1] != null ? jt[phase - 1] : -1;
    if (anim && !loop && t >= tjT - 1e-6) {
      if (atkAnim == null) { atkAnim = anim; rec.same = false; }
      if (anim === atkAnim) {
        rec.n = n; rec.loop = false;
        if (idx < prevIdx) back++;
        prevIdx = idx;
        if (idx > maxIdx) { maxIdx = idx; rec.reached = idx; }
        if (idx >= n - 1 && lastReachedT == null) lastReachedT = t;
      }
    } else if (loop) { rec.loop = true; }
    if ((hp1 < hp0 || projNow) && rec.tJ == null) { rec.tJ = t; rec.jFrame = idx; rec.jAnim = anim; rec.f = anim ? Math.min(Math.max(0, n - 1), (D.BOSS_ATK_FRAME[set] && D.BOSS_ATK_FRAME[set][anim]) || 0) : 0; rec.tjT = tjT; }
    if (done) { rec.tE = t; break; }
  }
  rec.tEnd = rec.tE;
  rec.lastFrom = lastReachedT;
  rec.back = back;
  return rec;
}
const variants = ['warden', 'oracle', 'mother', 'artificer', 'origin'];
let moves = 0, phases = 0, tableBad = [], alignBad = [], stuckBad = [], cutBad = [], invisBad = [], errBad = [], checked = 0, alignChecked = 0, pinned = 0;
for (const v of variants) {
  for (const id of Object.keys(D.SKILLS.boss[v])) {
    moves++;
    for (const ph of [1, 2, 3]) {
      phases++;
      const rs = [runMove(v, id, 46, ph), runMove(v, id, 300, ph)];
      if (rs[0].err) { errBad.push(v + '.' + id); continue; }
      const tJ = rs[0].tJ != null ? rs[0].tJ : (rs[1].tJ != null ? rs[1].tJ : null);
      const tE = Math.max(rs[0].tE || 0, rs[1].tE || 0);
      const jt = D.BOSS_JUDGE[v][id], lt = D.BOSS_LIFE[v][id];
      if (tJ != null && jt[ph - 1] != null && tJ < jt[ph - 1] - 0.02) tableBad.push(v + '.' + id + ' p' + ph + ' 最早判定 ' + tJ.toFixed(3) + ' 早于表 ' + jt[ph - 1]);
      if (lt[ph - 1] != null && Math.abs(tE - lt[ph - 1]) > 0.02) tableBad.push(v + '.' + id + ' p' + ph + ' tE ' + tE.toFixed(3) + '≠' + lt[ph - 1]);
      for (const r of rs) {
        if (r.invisible) invisBad.push(v + '.' + id);
        if (r.loop || !r.n) continue;
        checked++;
        if (r.reached < r.n - 1) cutBad.push(v + '.' + id + ' p' + ph + ' 只播到 ' + r.reached + '/' + (r.n - 1));
        if (r.lastFrom != null && r.tEnd != null && r.tEnd - r.lastFrom > 0.2) stuckBad.push(v + '.' + id + ' p' + ph + ' 末帧停了 ' + (r.tEnd - r.lastFrom).toFixed(2) + 's');
        if (r.jFrame != null && r.f > 0 && r.tjT != null && r.tJ != null && Math.abs(r.tJ - r.tjT) <= 0.05) { alignChecked++; if (Math.abs(r.jFrame - r.f) > 1) alignBad.push(v + '.' + id + ' p' + ph + ' 判定时在第 ' + r.jFrame + ' 帧，攻击帧是 ' + r.f + '/' + r.n); }
      }
    }
  }
}
ok('BOSS 招式覆盖：5 个 BOSS 共 ' + moves + ' 招 × 3 阶段全部跑通（' + phases + ' 次）', errBad.length === 0, errBad.join(','));
ok('BOSS 判定/时长表与招式逻辑实测一致（改招式后重跑会提示改表）', tableBad.length === 0, tableBad.slice(0, 8).join(' | '));
ok('BOSS 判定对齐：首次判定时画面上都是该攻击动画的攻击帧（±1 帧，实测核对 ' + alignChecked + ' 次）', alignBad.length === 0 && alignChecked > 0, alignBad.slice(0, 8).join(' | '));
ok('BOSS 动画铺满出招全程：都播到最后一帧（不被截断，实测 ' + checked + ' 次）', cutBad.length === 0 && checked > 0, cutBad.slice(0, 8).join(' | '));
ok('BOSS 动画不卡在末帧（末帧停留 ≤ 0.2 秒）', stuckBad.length === 0, stuckBad.slice(0, 8).join(' | '));
ok('BOSS 出招动画图集都存在（不出现整招看不见）', invisBad.length === 0, invisBad.slice(0, 8).join(','));
console.log(out.join('\n'));
