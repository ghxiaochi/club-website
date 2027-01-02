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

// ===== A. 菜单 / 设置 / 大厅交互 =====
function makeClickTarget(matchSel, attrs) {
  const node = new sandbox.Element();
  node.tagName = "BUTTON";
  node.getAttribute = (k) => (attrs && k in attrs ? attrs[k] : null);
  node.hasAttribute = (k) => !!(attrs && k in attrs);
  node.matches = (sel) => sel === matchSel;
  node.closest = (sel) => (sel === matchSel ? node : null);
  return node;
}
function clickAction(act) { doc.dispatchEvent({ type: "click", target: makeClickTarget('[data-cells-action]', { 'data-cells-action': act }), preventDefault() {} }); }
function clickAttr(matchSel, attrs) { doc.dispatchEvent({ type: "click", target: makeClickTarget(matchSel, attrs), preventDefault() {} }); }
const q = (sel) => doc.querySelector(sel);

{
  ok('菜单初始状态：state=menu / overlay=menu', D.G.state === 'menu' && D.G.overlay === 'menu', D.G.state + '/' + D.G.overlay);
  clickAction('help');
  const helpOpen = D.G.overlay === 'help';
  clickAction('close-help');
  ok('菜单「操作说明」可打开并关闭返回菜单', helpOpen && D.G.overlay === 'menu', 'open=' + helpOpen + ' back=' + D.G.overlay);
  clickAction('research');
  const metaOpen = D.G.overlay === 'meta';
  clickAction('close-meta');
  ok('菜单「细胞研究」可打开并关闭返回菜单', metaOpen && D.G.overlay === 'menu', 'open=' + metaOpen + ' back=' + D.G.overlay);
  clickAction('settings');
  const settingsOpen = D.G.overlay === 'settings';
  const listHtml = q('[data-cells-settings-list]').innerHTML;
  ok('设置面板打开并渲染全部键位行（技能槽1/2、副手、左手修复、左/中/右列槽位）',
    settingsOpen && listHtml.includes('技能槽 1') && listHtml.includes('技能槽 2') && listHtml.includes('副手武器') && listHtml.includes('左手固定') && listHtml.includes('左列上') && listHtml.includes('右列下'),
    'open=' + settingsOpen + ' len=' + listHtml.length);
  clickAttr('[data-cells-bind]', { 'data-cells-bind': 'attack' });
  const captured = D.G.bindCapture === 'attack';
  key('keydown', 'KeyK');
  ok('设置中点击键位→按新键完成绑定并存档（attack↔roll 互换）',
    captured && D.G.binds.attack[0] === 'KeyK' && D.G.binds.roll[0] === 'KeyJ' && JSON.parse(store['hnyz:cells-binds-v1']).binds.attack[0] === 'KeyK',
    'capture=' + captured + ' attack=' + D.G.binds.attack[0] + ' roll=' + D.G.binds.roll[0]);
  doc.dispatchEvent({ type: 'change', target: { matches: (s) => s === '[data-cells-touch-bind]', getAttribute: () => 'jump', value: 's4' } });
  ok('设置中触控槽位可互换：jump↔interact，按钮 data-cells-touch 同步更新并保存',
    D.G.touchMap.jump === 's4' && D.G.touchMap.interact === 's6' && slotBtns[4].getAttribute('data-cells-touch') === 'jump' && slotBtns[6].getAttribute('data-cells-touch') === 'interact' && JSON.parse(store['hnyz:cells-binds-v1']).touch.jump === 's4',
    JSON.stringify({ jump: D.G.touchMap.jump, interact: D.G.touchMap.interact }));
  clickAction('reset-binds');
  ok('重置键位：键盘与 7 个触控槽恢复默认',
    D.G.binds.attack[0] === 'KeyJ' && D.G.binds.roll[0] === 'KeyK' && D.G.touchMap.attack === 's0' && D.G.touchMap.offhand === 's1' && D.G.touchMap.skill === 's2' && D.G.touchMap.nova === 's3' && D.G.touchMap.interact === 's4' && D.G.touchMap.roll === 's5' && D.G.touchMap.jump === 's6' && slotBtns[4].getAttribute('data-cells-touch') === 'interact',
    'reset');
  clickAction('close-settings');
  ok('设置关闭后回到菜单', D.G.overlay === 'menu', 'overlay=' + D.G.overlay);
}

// ===== B. 从菜单开局 → 回廊大厅 → 触屏互动开面板 / 选副手 / 出发战斗 =====
{
  clickAction('start');
  step(3);
  ok('菜单「开始下潜」进入开局回廊大厅',
    D.G.state === 'playing' && D.G.overlay === null && !!D.G.run && D.G.run.stage === 0 && D.G.run.room.type === 'lobby',
    'state=' + D.G.state + ' stage=' + (D.G.run && D.G.run.stage));
  const r = D.G.run, p = P();
  D.G.cheat = true; D.DEV.freezeAI = true;
  p.dead = false; p.x = 170 - p.w / 2; p.y = D.groundOr(r.room, 170) - p.h; p.vx = 0; p.vy = 0; p.onGround = true; p.invuln = 0; p.rollT = 0; p.attack = null; p.castLock = 0;
  step(4);
  slotBtns[4].emit('pointerdown', { pointerId: 60 }); slotBtns[4].emit('pointerup', { pointerId: 60 });
  step(4);
  ok('触屏 s4 互动键：靠近武器架触发互动并打开切换面板', D.G.overlay === 'swap' && D.G.state === 'paused', 'overlay=' + D.G.overlay + ' state=' + D.G.state);
  const swapHtml = q('[data-cells-swap-list]').innerHTML;
  ok('切换面板渲染主/副手两栏 + 两个技能槽选择（脉冲/过载星爆）',
    swapHtml.includes('data-capsule-slot="main"') && swapHtml.includes('data-capsule-slot="offhand"') && swapHtml.includes('data-cells-skill-pick="pulse"') && swapHtml.includes('data-cells-skill-pick="nova"') && swapHtml.includes('技能槽 1') && swapHtml.includes('技能槽 2'),
    'len=' + swapHtml.length);
  clickAttr('[data-cells-swap-pick]', { 'data-cells-swap-pick': 'knife', 'data-capsule-slot': 'offhand' });
  ok('面板点击选择副手武器：只写入副手槽并立即生效、保存在存档', r.weapon2 === 'knife' && D.G.save.weapon2 === 'knife' && D.G.state === 'playing' && D.G.overlay === null, 'w2=' + r.weapon2 + ' state=' + D.G.state);
  // 再次互动打开面板，点击技能槽选择（不回关闭面板，直接返回战斗）
  p.x = 170 - p.w / 2; p.y = D.groundOr(r.room, 170) - p.h; p.vx = 0; p.vy = 0; p.onGround = true; p.invuln = 0; p.rollT = 0;
  step(6);
  slotBtns[4].emit('pointerdown', { pointerId: 62 }); slotBtns[4].emit('pointerup', { pointerId: 62 });
  step(4);
  const reopened = D.G.overlay === 'swap';
  clickAttr('[data-cells-skill-pick]', { 'data-cells-skill-pick': 'nova', 'data-skill-slot': '0' });
  clickAttr('[data-cells-skill-pick]', { 'data-cells-skill-pick': 'pulse', 'data-skill-slot': '1' });
  ok('切换面板点击技能槽按钮：槽1=过载、槽2=脉冲，面板保持打开并写入存档',
    reopened && r.skillSlots[0] === 'nova' && r.skillSlots[1] === 'pulse' && D.G.save.skillSlots[0] === 'nova' && D.G.save.skillSlots[1] === 'pulse' && D.G.overlay === 'swap' && JSON.parse(store['hnyz:cells-save-v1']).skillSlots[1] === 'pulse',
    JSON.stringify(r.skillSlots) + ' overlay=' + D.G.overlay);
  clickAction('close-swap');
  ok('切换面板「返回战斗」回到游玩状态', D.G.state === 'playing' && D.G.overlay === null, 'state=' + D.G.state + ' overlay=' + D.G.overlay);
  p.x = 810 - p.w / 2; p.y = D.groundOr(r.room, 810) - p.h; p.vx = 0; p.vy = 0; p.onGround = true; p.invuln = 0; p.rollT = 0;
  step(8);
  slotBtns[4].emit('pointerdown', { pointerId: 61 }); slotBtns[4].emit('pointerup', { pointerId: 61 });
  step(8);
  ok('大厅出发站互动（s4）→ 进入第 1 层战斗', r.stage === 1 && r.room.type === 'combat' && r.room.enemies.length > 0, 'stage=' + r.stage + ' type=' + r.room.type);
}

// ===== C. HUD 名称与冷却显示 =====
{
  const { p, r, room } = resetBattle('balanced', 'torch');
  D.G.cheat = true; D.DEV.freezeAI = true; room.enemies.length = 0;
  r.skillSlots = ['pulse', 'nova']; D.G.save.skillSlots = ['pulse', 'nova'];
  p.skillCd = 0; p.novaCd = 0; p.castLock = 0;
  D.updateHud(true);
  ok('HUD 显示正/副手武器名、默认技能名（脉冲/过载）与就绪状态',
    q('[data-cells-hud-weapon]').textContent === D.WEAPONS.balanced.name &&
    q('[data-cells-hud-weapon2]').textContent === '副：' + D.WEAPONS.torch.name &&
    q('[data-cells-skillname]').textContent === '脉冲' && q('[data-cells-novaname]').textContent === '过载' &&
    q('[data-cells-skilltext]').textContent === '就绪' && q('[data-cells-novatext]').textContent === '就绪',
    'w1=' + q('[data-cells-hud-weapon]').textContent + ' w2=' + q('[data-cells-hud-weapon2]').textContent + ' sk=' + q('[data-cells-skillname]').textContent + '/' + q('[data-cells-novaname]').textContent);
  // 槽1=过载、槽2=脉冲 → HUD 名称与释放/冷却绑定对应槽
  D.G.overlay = 'swap';
  clickAttr('[data-cells-skill-pick]', { 'data-cells-skill-pick': 'nova', 'data-skill-slot': '0' });
  clickAttr('[data-cells-skill-pick]', { 'data-cells-skill-pick': 'pulse', 'data-skill-slot': '1' });
  D.G.overlay = null;
  D.updateHud(true);
  ok('切换技能槽后 HUD 名称同步（槽1=过载、槽2=脉冲）', q('[data-cells-skillname]').textContent === '过载' && q('[data-cells-novaname]').textContent === '脉冲', q('[data-cells-skillname]').textContent + '/' + q('[data-cells-novaname]').textContent);
  // 槽2（脉冲）释放 → 槽2 冷却显示，槽1 仍就绪
  p.skillCd = 0; p.novaCd = 0; p.castLock = 0; p.attack = null;
  slotBtns[3].emit('pointerdown', { pointerId: 70 }); slotBtns[3].emit('pointerup', { pointerId: 70 });
  step(3);
  D.updateHud(true);
  const pulseText = q('[data-cells-novatext]').textContent;
  const novaText0 = q('[data-cells-skilltext]').textContent;
  ok('HUD 冷却显示：槽2（脉冲）释放后冷却文本/进度条变化，槽1（过载）仍显示就绪',
    p.skillCd > 0 && p.novaCd === 0 && /\d+\.\ds$/.test(pulseText) && novaText0 === '就绪' && parseFloat(q('[data-cells-novabar]').style.width) < 100 && q('[data-cells-skillbar]').style.width === '100.0%',
    'pulse=' + pulseText + ' nova=' + novaText0 + ' bar2=' + q('[data-cells-novabar]').style.width + ' bar1=' + q('[data-cells-skillbar]').style.width);
  // 槽1（过载）释放 → 槽1 冷却显示，槽2 冷却不受影响
  p.skillCd = 0; p.novaCd = 0; p.castLock = 0; p.attack = null;
  D.updateHud(true);
  slotBtns[2].emit('pointerdown', { pointerId: 71 }); slotBtns[2].emit('pointerup', { pointerId: 71 });
  step(3);
  D.updateHud(true);
  const novaText1 = q('[data-cells-skilltext]').textContent;
  ok('HUD 冷却显示：槽1（过载）释放后各自冷却条独立显示（槽1 变化、槽2 就绪）',
    p.novaCd > 0 && p.skillCd === 0 && /\d+\.\ds$/.test(novaText1) && q('[data-cells-novatext]').textContent === '就绪' && parseFloat(q('[data-cells-skillbar]').style.width) < 100,
    'nova=' + novaText1 + ' pulse=' + q('[data-cells-novatext]').textContent + ' bar1=' + q('[data-cells-skillbar]').style.width);
}

// ===== D. 触屏 s5 翻滚 / s6 跳跃 =====
{
  const { p } = resetBattle('balanced', 'torch');
  D.DEV.freezeAI = true; D.G.cheat = true;
  p.onGround = true; p.vy = 0; p.rollT = 0; p.rollCd = 0;
  slotBtns[5].emit('pointerdown', { pointerId: 80 }); slotBtns[5].emit('pointerup', { pointerId: 80 });
  step(3);
  ok('触屏 s5 翻滚键：按下触发翻滚（rollT>0）', p.rollT > 0, 'rollT=' + p.rollT.toFixed(2));
  const { p: p2, room } = resetBattle('balanced', 'torch');
  D.DEV.freezeAI = true; D.G.cheat = true; room.enemies.length = 0;
  p2.onGround = true; p2.onPlatform = false; p2.vy = 0; p2.airJumps = 1; p2.rollT = 0;
  p2.y = D.groundOr(room, p2.x + p2.w / 2) - p2.h;
  step(2);
  slotBtns[6].emit('pointerdown', { pointerId: 81 }); slotBtns[6].emit('pointerup', { pointerId: 81 });
  step(3);
  ok('触屏 s6 跳跃键：按下起跳（离地 / vy<0）', !p2.onGround || p2.vy < 0, 'onGround=' + p2.onGround + ' vy=' + Math.round(p2.vy));
}

// ===== E. 存档与读档（skillSlots 写读回、旧存档兼容、损坏字段归一化） =====
{
  const savedNow = JSON.parse(store['hnyz:cells-save-v1'] || '{}');
  ok('技能槽配置写入 localStorage 存档并可用 loadSave 读回', Array.isArray(savedNow.skillSlots) && savedNow.skillSlots[0] === 'nova' && savedNow.skillSlots[1] === 'pulse' && (() => { const s = D.loadSave(); return s.skillSlots && s.skillSlots[0] === 'nova' && s.skillSlots[1] === 'pulse'; })(), JSON.stringify(savedNow.skillSlots));
  const backup = store['hnyz:cells-save-v1'];
  store['hnyz:cells-save-v1'] = JSON.stringify({ v: 1, cells: 7, weapon: 'balanced' });
  const legacy = D.loadSave();
  ok('旧存档（缺 skillSlots）读档回退默认槽位 脉冲/过载星爆', legacy.skillSlots && legacy.skillSlots[0] === 'pulse' && legacy.skillSlots[1] === 'nova', JSON.stringify(legacy.skillSlots));
  store['hnyz:cells-save-v1'] = JSON.stringify({ v: 1, skillSlots: ['bad', 'pulse'] });
  const fixed = D.loadSave();
  ok('技能槽存档字段损坏/未知值读档归一化（未知值回退默认槽）', fixed.skillSlots && fixed.skillSlots[0] === 'pulse' && fixed.skillSlots[1] === 'pulse', JSON.stringify(fixed.skillSlots));
  store['hnyz:cells-save-v1'] = JSON.stringify({ v: 1, skillSlots: ['nova'] });
  const partial = D.loadSave();
  ok('技能槽存档只写了 1 项时读档补齐第 2 槽', partial.skillSlots && partial.skillSlots[0] === 'nova' && partial.skillSlots.length === 2 && partial.skillSlots[1] === 'nova', JSON.stringify(partial.skillSlots));
  if (backup) store['hnyz:cells-save-v1'] = backup;
}

// ===== G. 盾牌手键盘攻击键 = 盾牌手势；突击盾松开冲撞 =====
{
  {
    const { p } = resetBattle('exp_heavy_49', null);
    D.DEV.freezeAI = true; D.G.cheat = true;
    key('keydown', 'KeyJ'); key('keyup', 'KeyJ'); step(3);
    ok('主手为盾时键盘 J 轻触 = 招架（不再出普通攻击）', p.parryT > 0 && !p.attack, 'parryT=' + p.parryT.toFixed(2) + ' attack=' + !!p.attack);
  }
  {
    const { p } = resetBattle('balanced', 'exp_heavy_49');
    D.DEV.freezeAI = true; D.G.cheat = true;
    key('keydown', 'KeyF'); key('keyup', 'KeyF'); step(3);
    ok('副手为盾时键盘 F 轻触 = 招架（副手触发）', p.parryT > 0 && p.parryHand === 'offhand' && !p.offhandActive, 'parryT=' + p.parryT.toFixed(2) + ' hand=' + p.parryHand);
  }
  {
    const { p } = resetBattle('exp_heavy_55', null);
    D.DEV.freezeAI = true; D.G.cheat = true;
    p.x = 300; p.y = D.groundOr(D.G.run.room, 300) - p.h; p.vx = 0; p.vy = 0; p.onGround = true; p.facing = 1;
    key('keydown', 'KeyL'); step(20);
    const held = p.blocking;
    key('keyup', 'KeyL'); step(3);
    ok('突击盾（exp_heavy_55）：长按 L 举盾格挡，松开触发冲撞并附带招架窗口', held && (p.dashT > 0 || Math.abs(p.vx) > 80) && p.parryT > 0, 'held=' + held + ' dashT=' + (p.dashT || 0).toFixed(2) + ' vx=' + Math.round(p.vx) + ' parryT=' + p.parryT.toFixed(2));
  }
}

// ===== F. 版本号与压缩产物一致性 =====
{
  const swSrc = fs.readFileSync(REPO + '/sw.js', 'utf8');
  const m = /const VERSION = "([^"]+)"/.exec(swSrc);
  const ver = m ? m[1] : '';
  const html = fs.readFileSync(REPO + '/cells.html', 'utf8');
  const vs = new Set((html.match(/\?v=([\w.-]+)/g) || []).map((x) => x.slice(3)));
  const cellsMin = fs.statSync(REPO + '/js/cells.min.js').size;
  const cssMin = fs.statSync(REPO + '/css/cells.min.css').size;
  ok('sw.js 版本号与 cells.html 所有 ?v= 引用一致，且 cells 压缩产物存在',
    !!ver && vs.size === 1 && vs.has(ver) && cellsMin > 100000 && cssMin > 10000,
    'ver=' + ver + ' refs=' + [...vs].join(',') + ' js=' + cellsMin + ' css=' + cssMin);
}

console.log(out.join('\n'));
