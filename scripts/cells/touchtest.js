// 触屏交互回归测试：可记录事件的 DOM 桩 + 真实 pointer 事件派发（Node，无浏览器）。
// 用法：先 bash scripts/cells/mkdebug.sh（生成临时 js/cells-debug.js），再 node scripts/cells/touchtest.js
// 覆盖：右手 7 个交互位、左手修复键、副手槽可用、盾牌轻触招架 / 长按防御、无盾不可招架、技能槽独立选择与混搭、固定摇杆。
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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

const docListeners = {};
const winListeners = {};
const doc = {
  readyState: 'complete',
  documentElement: Object.assign(makeEl(), { dataset: {} }),
  addEventListener(type, fn) { (docListeners[type] = docListeners[type] || []).push(fn); },
  removeEventListener() {},
  dispatchEvent(ev) { (docListeners[ev.type] || []).forEach((fn) => fn(ev)); return true; },
  querySelector(sel) {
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
const ptr = (type, el, props) => el.emit(type, props);

function resetBattle(weapon, weapon2) {
  D.G.cheat = false; D.DEV.freezeAI = false;
  D.beginRun(weapon); D.G.cheat = true; step(3); D.G.cheat = false;
  const r = run(), p = P();
  if (weapon2 !== undefined) { r.weapon2 = weapon2; D.G.save.weapon2 = weapon2; }
  r.room.enemies.length = 0;
  p.dead = false; p.x = 300; p.y = D.groundOr(r.room, p.x + p.w / 2) - p.h; p.vx = 0; p.vy = 0; p.onGround = true; p.facing = 1;
  p.invuln = 0; p.rollT = 0; p.parryT = 0; p.parryCd = 0; p.parryFlash = 0; p.attack = null; p.castLock = 0;
  p.blocking = false; p.skillCd = 0; p.novaCd = 0; p.comboStep = 0; p.comboTimer = 0;
  r.hp = D.maxHp(r); D.G.pending = null; D.G.state = 'playing'; D.G.overlay = null; D.G.hitstop = 0;
  return { r, p, room: r.room };
}

// ===== 1. 标记：右手恰为 7 个交互位，旧招架/确认按钮已移除，修复键在左手 =====
{
  const html = fs.readFileSync(REPO + '/cells.html', 'utf8');
  const padStart = html.indexOf('<div class="cells-pad"');
  const padEnd = html.indexOf('<footer class="cells-foot">');
  const pad = html.slice(padStart, padEnd);
  const slots = (pad.match(/data-cells-slot="s\d"/g) || []);
  ok('右手恰有 7 个交互位（data-cells-slot s0..s6）', slots.length === 7 && ['s0','s1','s2','s3','s4','s5','s6'].every((s) => pad.includes('data-cells-slot="' + s + '"')), 'n=' + slots.length);
  ok('右手 7 键为两个武器槽 + 两个技能槽 + 互动/翻滚/跳跃', ['attack','offhand','skill','nova','interact','roll','jump'].every((a) => pad.includes('data-cells-touch="' + a + '"')) && !pad.includes('data-cells-touch="parry"') && !pad.includes('data-cells-touch="confirm"'), 'acts');
  const leftPart = pad.slice(pad.indexOf('cells-pad__left'), pad.indexOf('cells-pad__right'));
  ok('修复键位于左手，确认键已删除', leftPart.includes('data-cells-touch="flask"') && !pad.includes('confirm'), 'left');
  const css = fs.readFileSync(REPO + '/css/cells.css', 'utf8');
  ok('右手 7 键默认三列排布：左列上下武器、中列上下技能、右列上中下互动/翻滚/跳跃',
    css.includes('.cells-pad__keys') && css.includes('[data-cells-slot="s0"] { grid-area: 1 / 1; }') && css.includes('[data-cells-slot="s1"] { grid-area: 2 / 1; }') &&
    css.includes('[data-cells-slot="s2"] { grid-area: 1 / 2; }') && css.includes('[data-cells-slot="s3"] { grid-area: 2 / 2; }') &&
    css.includes('[data-cells-slot="s4"] { grid-area: 1 / 3; }') && css.includes('[data-cells-slot="s5"] { grid-area: 2 / 3; }') &&
    css.includes('[data-cells-slot="s6"] { grid-area: 3 / 3; }'), 'grid');
  ok('HTML 参数默认值：7 槽映射到新动作且修复=flask', D.G.touchMap.attack === 's0' && D.G.touchMap.offhand === 's1' && D.G.touchMap.skill === 's2' && D.G.touchMap.nova === 's3' && D.G.touchMap.interact === 's4' && D.G.touchMap.roll === 's5' && D.G.touchMap.jump === 's6', JSON.stringify(D.G.touchMap));
}

// ===== 2. 无盾时主手槽 = 普通攻击；键盘 L 不能招架 =====
{
  const { p } = resetBattle('balanced', null);
  slotBtns[0].emit('pointerdown', { pointerId: 11 }); slotBtns[0].emit('pointerup', { pointerId: 11 });
  step(3);
  ok('非盾主手槽轻触 = 普通攻击', !!p.attack && p.parryT === 0, 'attack=' + !!(p.attack) + ' parryT=' + p.parryT);
  resetBattle('balanced', null);
  key('keydown', 'KeyL'); key('keyup', 'KeyL'); step(3);
  ok('两手都没有盾牌：轻触 L 无法招架', p.parryT === 0 && p.parryCd === 0 && p.parryFlash === 0, 'parryT=' + p.parryT);
  key('keydown', 'KeyL'); step(20);
  ok('两手都没有盾牌：长按 L 无法防御', !p.blocking, 'blocking=' + p.blocking);
  key('keyup', 'KeyL'); step(2);
}

// ===== 3. 副手槽：触屏可装备并攻击 =====
{
  const { p, r } = resetBattle('balanced', 'torch');
  slotBtns[1].emit('pointerdown', { pointerId: 12 }); slotBtns[1].emit('pointerup', { pointerId: 12 });
  let seen = false;
  for (let i = 0; i < 8 && !seen; i++) { step(1); if (p.offhandActive || (p.attack && p.attack.offhand)) seen = true; }
  ok('副手为武器时：副手键轻触触发副手攻击（装备/切换副手武器可用）', seen, 'off=' + r.weapon2 + ' offhandActive=' + !!p.offhandActive);
}

// ===== 4. 盾牌手势：轻触招架、长按防御（主手 / 副手） =====
{
  for (const [hand, idx] of [['main', 0], ['offhand', 1]]) {
    {
      const { p } = resetBattle(hand === 'main' ? 'exp_heavy_49' : 'balanced', hand === 'offhand' ? 'exp_heavy_49' : undefined);
      slotBtns[idx].emit('pointerdown', { pointerId: 20 }); slotBtns[idx].emit('pointerup', { pointerId: 20 });
      step(3);
      ok((hand === 'main' ? '主手' : '副手') + '盾牌槽轻触 = 招架（parryT>0，不进入格挡）', p.parryT > 0 && !p.blocking, 'parryT=' + p.parryT.toFixed(2) + ' hand=' + p.parryHand);
      if (hand === 'offhand') ok('副手盾牌招架记录触发手为副手', p.parryHand === 'offhand', 'hand=' + p.parryHand);
    }
    {
      const { p, r, room } = resetBattle(hand === 'main' ? 'exp_heavy_49' : 'balanced', hand === 'offhand' ? 'exp_heavy_49' : undefined);
      slotBtns[idx].emit('pointerdown', { pointerId: 21 });
      step(20);
      const blocking = p.blocking && p.parryT === 0;
      const foe = D.makeEnemy('husk', p.x + p.w / 2 + 34, 1, false);
      foe.x = p.x + p.w / 2 + 34; foe.y = D.groundOr(room, foe.x + foe.w / 2) - foe.h; foe.hp = foe.maxHp = 5000; foe.stunT = 0; room.enemies.push(foe);
      const hpB = r.hp; D.hurtPlayer(40, foe.x + foe.w / 2, {});
      ok((hand === 'main' ? '主手' : '副手') + '盾牌槽长按 = 防御（旧木盾吸收 50%，40→20，不触发招架）', blocking && r.hp === hpB - 20, 'blocking=' + blocking + ' dmg=' + (hpB - r.hp));
      slotBtns[idx].emit('pointerup', { pointerId: 21 });
      step(8);
      ok((hand === 'main' ? '主手' : '副手') + '盾牌槽松开后防御结束、长按不触发招架', !p.blocking && p.parryT === 0, 'blocking=' + p.blocking + ' parryT=' + p.parryT);
    }
  }
}

// ===== 5. 技能槽：各自独立选择 脉冲/过载星爆，并与武器混搭 =====
{
  const { p, r, room } = resetBattle('exp_heavy_49', 'torch');
  D.G.overlay = 'swap';
  D.chooseSkillSlot(0, 'nova');
  D.chooseSkillSlot(1, 'pulse');
  D.G.overlay = null;
  ok('两个技能槽可独立选择：槽1=过载星爆、槽2=脉冲，并写入存档', r.skillSlots[0] === 'nova' && r.skillSlots[1] === 'pulse' && D.G.save.skillSlots[0] === 'nova' && D.G.save.skillSlots[1] === 'pulse', JSON.stringify(r.skillSlots));
  const near = D.makeEnemy('husk', p.x + p.w / 2 + 24, 1, false);
  near.x = p.x + p.w / 2 + 24; near.y = D.groundOr(room, near.x + near.w / 2) - near.h; near.hp = near.maxHp = 5000; room.enemies.push(near);
  p.skillCd = 0; p.novaCd = 0; p.castLock = 0; p.attack = null;
  slotBtns[2].emit('pointerdown', { pointerId: 30 }); slotBtns[2].emit('pointerup', { pointerId: 30 });
  step(3);
  ok('技能槽 1 选中过载后：槽 1 键触发过载星爆（novaCd 进入冷却，脉冲冷却不动）', p.novaCd > 0 && p.skillCd === 0, 'novaCd=' + p.novaCd.toFixed(2) + ' skillCd=' + p.skillCd.toFixed(2));
  p.skillCd = 0; p.novaCd = 0; p.castLock = 0; p.attack = null;
  slotBtns[3].emit('pointerdown', { pointerId: 31 }); slotBtns[3].emit('pointerup', { pointerId: 31 });
  step(3);
  ok('技能槽 2 选中脉冲后：槽 2 键触发脉冲（skillCd 进入冷却，过载冷却不动）', p.skillCd > 0 && p.novaCd === 0, 'novaCd=' + p.novaCd.toFixed(2) + ' skillCd=' + p.skillCd.toFixed(2));
  ok('武器与技能可混搭：主手盾 + 副手火把 + 槽1过载 + 槽2脉冲同时成立', r.weapon === 'exp_heavy_49' && r.weapon2 === 'torch' && r.skillSlots[0] === 'nova' && r.skillSlots[1] === 'pulse', 'mix');
  ok('技能槽选择持久化到 localStorage', (() => { try { return JSON.parse(store['hnyz:cells-save-v1'] || '{}').skillSlots && JSON.parse(store['hnyz:cells-save-v1']).skillSlots[0] === 'nova'; } catch (e) { return false; } })(), 'save');
}

// ===== 6. 左手修复键（触屏） =====
{
  const { r, p } = resetBattle('balanced', null);
  r.flasks = 3; r.hp = D.maxHp(r) - 30;
  flaskBtn.emit('pointerdown', { pointerId: 40 }); flaskBtn.emit('pointerup', { pointerId: 40 });
  step(3);
  ok('左手修复键轻触使用 1 瓶修复液并回血', r.flasks === 2 && r.hp > D.maxHp(r) - 30, 'flasks=' + r.flasks + ' hp=' + r.hp);
}

// ===== 7. 固定摇杆：切换后位于左侧、可推、可自定义位置、可切回浮动 =====
{
  delete store['hnyz:cells-stick-mode:v1']; delete store['hnyz:cells-stick-pos:v1'];
  const { p } = resetBattle('balanced', null);
  D.setStickMode('fixed', { silent: true });
  const inLeft = leftHost.children.indexOf(stick) !== -1;
  ok('固定模式：摇杆位于左侧掌机区并显示（is-fixed）', stick.classList.contains('is-fixed') && inLeft, 'inLeft=' + inLeft);
  // 按住摇杆底座向左拖
  stick.emit('pointerdown', { pointerId: 50, clientX: 70, clientY: 445 });
  step(2);
  const leftX = D.getTouch().stickX;
  sandbox.dispatchEvent({ type: 'pointermove', pointerId: 50, clientX: 60, clientY: 445, preventDefault() {} });
  step(2);
  const movedX = D.getTouch().stickX;
  sandbox.dispatchEvent({ type: 'pointerup', pointerId: 50 });
  step(2);
  ok('固定模式：按住底座拖动可控制移动（向左推 stickX<-0.28）且松手回中', leftX < -0.28 && movedX < -0.28 && D.getTouch().stickX === 0, 'leftX=' + leftX.toFixed(2) + ' moved=' + movedX.toFixed(2) + ' rest=' + D.getTouch().stickX);
  // 自定义位置：保存归一化坐标 → 移到 body 并定位；拖动 ✥ 保存新位置
  D.saveStickPos(0.25, 0.75);
  D.setStickMode('fixed', { silent: true });
  ok('固定模式自定义位置：摇杆移到 body 并按归一化坐标定位', stick.classList.contains('is-custom') && stick.parentNode === body && stick.style.left === '98px' && stick.style.top === '633px', 'left=' + stick.style.left + ' top=' + stick.style.top);
  handle.emit('pointerdown', { pointerId: 51, clientX: 98, clientY: 633 });
  sandbox.dispatchEvent({ type: 'pointermove', pointerId: 51, clientX: 120, clientY: 600, preventDefault() {} });
  sandbox.dispatchEvent({ type: 'pointerup', pointerId: 51 });
  const savedPos = JSON.parse(store['hnyz:cells-stick-pos:v1'] || '{}');
  ok('固定模式：拖动 ✥ 把手改位置并保存（归一化坐标变化）', savedPos.x !== 0.25 || savedPos.y !== 0.75, JSON.stringify(savedPos));
  // 切回浮动并验证全屏任意处按下拖动
  D.setStickMode('float', { silent: true });
  const freeTarget = makeEl();
  sandbox.dispatchEvent({ type: 'pointerdown', pointerId: 52, clientX: 200, clientY: 300, pointerType: 'touch', button: 0, target: freeTarget, preventDefault() {} });
  sandbox.dispatchEvent({ type: 'pointermove', pointerId: 52, clientX: 232, clientY: 300, preventDefault() {} });
  step(2);
  const fx = D.getTouch().stickX;
  sandbox.dispatchEvent({ type: 'pointerup', pointerId: 52 });
  step(2);
  ok('切回浮动模式后屏幕任意处按下拖动仍可移动（stickX>0.28）且松手回中', !stick.classList.contains('is-fixed') && fx > 0.28 && D.getTouch().stickX === 0, 'fx=' + fx.toFixed(2));
}

console.log(out.join('\n'));
