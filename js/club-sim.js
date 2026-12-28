/* =========================================================
   HNYZ · 社团经营模拟器
   ---------------------------------------------------------
   纯前端、无依赖。数据来自 data/club-sim.json，进度存 localStorage。
   ========================================================= */

(function () {
  "use strict";

  /* 极致档只有终端主页，这一页会被首帧脚本送回首页；这里再兜一道 */
  if (document.documentElement.dataset.lite === "2") return;

  var SAVE_KEY = "hnyz:club:v1";
  var BROKEN_KEY = SAVE_KEY + ":broken";
  var DEV_KEY = "hnyz:club:dev:v1";
  var ROLE_ORDER = ["code", "art", "weld"];
  var ROLE_LABEL = { code: "代码", art: "画图", weld: "焊板" };
  var ASSIGNMENTS = ["off", "code", "art", "weld"];

  var CFG = null;
  var state = null;
  var modal = null;            /* 运行时弹窗：event / offline / help */
  var activeEvent = null;
  var offlineReport = null;
  var speed = 1;
  var devMode = false;
  var cheatBuffer = "";

  var acc = 0;
  var lastFrame = 0;
  var lastRender = 0;
  var needsRender = true;
  var interacting = false;
  var lastSave = 0;
  var lastHidden = 0;
  var saveWarned = false;

  var dom = {};

  /* ---------------------------------------------------------
     基础工具
     --------------------------------------------------------- */
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function num(v, lo, hi, fallback) {
    var n = Number(v);
    if (!isFinite(n)) return fallback;
    return clamp(n, lo, hi);
  }

  function int(v, lo, hi, fallback) {
    return Math.floor(num(v, lo, hi, fallback));
  }

  function esc(v) {
    return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function safeColor(v) {
    return /^#[0-9a-fA-F]{3,8}$/.test(String(v || "")) ? v : "#2563eb";
  }

  /* 像素头像与房间场景：纯内联 SVG，不依赖外部图片或主题变量 */
  var AVATAR_PALETTE = {
    ghxiaochi: { bg: "#0c4a6e", glow: "#38bdf8", skin: "#fde3c8", hair: "#1e293b", shirt: "#38bdf8", dark: "#0f172a", accent: "#fde68a" },
    vveyin: { bg: "#422006", glow: "#fbbf24", skin: "#fde3c8", hair: "#7c2d12", shirt: "#f59e0b", dark: "#431407", accent: "#fef3c7" },
    "dongfang-maye": { bg: "#3b0764", glow: "#c084fc", skin: "#e9d5ff", hair: "#581c87", shirt: "#a855f7", dark: "#2e1065", accent: "#fde68a" },
    deepy: { bg: "#082f49", glow: "#7dd3fc", skin: "#7dd3fc", hair: "#0369a1", shirt: "#0ea5e9", dark: "#04111f", accent: "#f0f9ff" },
    linxi: { bg: "#500724", glow: "#f472b6", skin: "#fde3c8", hair: "#831843", shirt: "#ec4899", dark: "#3b0a1e", accent: "#fce7f3" },
    ahan: { bg: "#052e2b", glow: "#34d399", skin: "#fde3c8", hair: "#064e3b", shirt: "#10b981", dark: "#022c22", accent: "#d1fae5" },
    zhouye: { bg: "#1e1b4b", glow: "#a78bfa", skin: "#e0e7ff", hair: "#312e81", shirt: "#8b5cf6", dark: "#0f0a2e", accent: "#ede9fe" }
  };

  function avatarSvg(def, mood) {
    var id = (def && def.id) || "";
    var p = AVATAR_PALETTE[id] || {
      bg: "#1e3a5f", glow: "#7dd3fc", skin: "#fde3c8", hair: "#1e293b",
      shirt: "#2563eb", dark: "#0f172a", accent: "#fde68a"
    };
    var s = '<svg class="club-avatar" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true" focusable="false">';
    s += '<rect width="16" height="16" fill="' + p.bg + '"/>';
    s += '<rect x="1" y="2" width="1" height="1" fill="' + p.glow + '" opacity=".55"/>';
    s += '<rect x="13" y="3" width="1" height="1" fill="' + p.glow + '" opacity=".45"/>';
    s += '<rect x="2" y="12" width="1" height="1" fill="' + p.glow + '" opacity=".3"/>';
    s += '<rect x="12" y="13" width="1" height="1" fill="' + p.glow + '" opacity=".35"/>';
    if (id === "deepy") {
      s += '<rect x="7" y="2" width="1" height="2" fill="' + p.glow + '"/>';
      s += '<rect x="5" y="1" width="1" height="1" fill="' + p.glow + '" opacity=".8"/>';
      s += '<rect x="9" y="1" width="1" height="1" fill="' + p.glow + '" opacity=".8"/>';
      s += '<rect x="2" y="6" width="10" height="6" fill="' + p.skin + '"/>';
      s += '<rect x="3" y="5" width="8" height="1" fill="' + p.skin + '"/>';
      s += '<rect x="4" y="12" width="7" height="1" fill="' + p.hair + '"/>';
      s += '<rect x="0" y="3" width="2" height="2" fill="' + p.skin + '"/>';
      s += '<rect x="1" y="5" width="2" height="2" fill="' + p.skin + '"/>';
      s += '<rect x="1" y="7" width="2" height="2" fill="' + p.hair + '"/>';
      s += '<rect x="4" y="10" width="7" height="2" fill="' + p.accent + '"/>';
      s += '<rect x="7" y="9" width="3" height="2" fill="' + p.shirt + '"/>';
      s += '<rect x="9" y="7" width="1" height="1" fill="' + p.dark + '"/>';
      s += '<rect x="10" y="9" width="2" height="1" fill="' + p.dark + '"/>';
    } else if (def && def.kind === "mascot") {
      s += '<rect x="5" y="1" width="1" height="2" fill="' + p.accent + '"/>';
      s += '<rect x="10" y="1" width="1" height="2" fill="' + p.accent + '"/>';
      s += '<rect x="3" y="2" width="2" height="3" fill="' + p.hair + '"/>';
      s += '<rect x="11" y="2" width="2" height="3" fill="' + p.hair + '"/>';
      s += '<rect x="4" y="3" width="1" height="1" fill="' + p.accent + '"/>';
      s += '<rect x="11" y="3" width="1" height="1" fill="' + p.accent + '"/>';
      s += '<rect x="2" y="8" width="2" height="3" fill="' + p.hair + '"/>';
      s += '<rect x="12" y="8" width="2" height="3" fill="' + p.hair + '"/>';
      s += '<rect x="4" y="5" width="8" height="7" fill="' + p.skin + '"/>';
      s += '<rect x="6" y="7" width="1" height="2" fill="' + p.accent + '"/>';
      s += '<rect x="9" y="7" width="1" height="2" fill="' + p.accent + '"/>';
      s += '<rect x="7" y="9" width="2" height="1" fill="' + p.dark + '"/>';
      s += '<rect x="4" y="12" width="8" height="3" fill="' + p.shirt + '"/>';
      s += '<rect x="7" y="12" width="2" height="2" fill="' + p.accent + '"/>';
    } else {
      s += '<rect x="3" y="12" width="10" height="4" fill="' + p.shirt + '"/>';
      s += '<rect x="6" y="12" width="4" height="1" fill="' + p.accent + '" opacity=".85"/>';
      s += '<rect x="7" y="10" width="2" height="2" fill="' + p.skin + '"/>';
      s += '<rect x="4" y="6" width="1" height="2" fill="' + p.skin + '"/>';
      s += '<rect x="11" y="6" width="1" height="2" fill="' + p.skin + '"/>';
      s += '<rect x="5" y="4" width="6" height="6" fill="' + p.skin + '"/>';
      s += '<rect x="4" y="2" width="8" height="3" fill="' + p.hair + '"/>';
      s += '<rect x="4" y="4" width="1" height="2" fill="' + p.hair + '"/>';
      s += '<rect x="11" y="4" width="1" height="2" fill="' + p.hair + '"/>';
      s += '<rect x="6" y="5" width="2" height="1" fill="' + p.hair + '"/>';
      s += '<rect x="6" y="7" width="1" height="1" fill="' + p.dark + '"/>';
      s += '<rect x="9" y="7" width="1" height="1" fill="' + p.dark + '"/>';
      if (typeof mood === "number" && mood >= 70) {
        s += '<rect x="6" y="9" width="4" height="1" fill="' + p.dark + '"/><rect x="5" y="8" width="1" height="1" fill="' + p.dark + '"/><rect x="10" y="8" width="1" height="1" fill="' + p.dark + '"/>';
      } else if (typeof mood === "number" && mood < 40) {
        s += '<rect x="6" y="10" width="4" height="1" fill="' + p.dark + '"/><rect x="5" y="11" width="1" height="1" fill="' + p.dark + '"/><rect x="10" y="11" width="1" height="1" fill="' + p.dark + '"/>';
      } else {
        s += '<rect x="7" y="9" width="2" height="1" fill="' + p.dark + '"/>';
      }
      if (id === "ghxiaochi") {
        s += '<rect x="4" y="2" width="8" height="1" fill="' + p.glow + '"/>';
        s += '<rect x="3" y="6" width="1" height="3" fill="' + p.glow + '"/>';
        s += '<rect x="12" y="6" width="1" height="3" fill="' + p.glow + '"/>';
      } else if (id === "vveyin") {
        s += '<rect x="4" y="1" width="8" height="2" fill="' + p.shirt + '"/>';
        s += '<rect x="7" y="1" width="2" height="1" fill="' + p.accent + '"/>';
        s += '<rect x="4" y="3" width="2" height="1" fill="' + p.shirt + '"/>';
      }
    }
    return s + "</svg>";
  }

  function roomScene(room) {
    var id = (room && room.id) || "";
    var a = '<rect width="320" height="110" fill="#061a2e"/>' +
      '<rect x="0" y="80" width="320" height="30" fill="#092238"/>' +
      '<rect x="0" y="80" width="320" height="2" fill="#1e4e6b"/>' +
      '<rect x="14" y="10" width="292" height="1" fill="#123c57"/>';
    if (id === "machine-room") {
      a += '<rect x="24" y="20" width="38" height="60" fill="#0a2a43" stroke="#1e5c7c"/>';
      a += '<rect x="28" y="25" width="30" height="12" fill="#0e3a55"/><rect x="28" y="43" width="30" height="12" fill="#0e3a55"/><rect x="28" y="61" width="30" height="12" fill="#0e3a55"/>';
      a += '<rect class="club-scene__led" x="31" y="29" width="4" height="4" fill="#7dd3fc"/><rect class="club-scene__led club-scene__led--gold" x="48" y="29" width="4" height="4" fill="#fbbf24"/>';
      a += '<rect class="club-scene__led" x="31" y="47" width="4" height="4" fill="#39d98a"/><rect class="club-scene__led club-scene__led--rose" x="49" y="47" width="4" height="4" fill="#fb7185"/>';
      a += '<rect class="club-scene__led club-scene__led--gold" x="31" y="65" width="4" height="4" fill="#fbbf24"/><rect class="club-scene__led" x="48" y="65" width="4" height="4" fill="#7dd3fc"/>';
      a += '<rect x="252" y="24" width="44" height="56" fill="#0a2a43" stroke="#1e5c7c"/><rect x="257" y="30" width="34" height="16" fill="#0e3a55"/><rect x="257" y="52" width="34" height="16" fill="#0e3a55"/>';
      a += '<rect class="club-scene__led" x="260" y="34" width="3" height="3" fill="#7dd3fc"/><rect class="club-scene__led club-scene__led--gold" x="283" y="58" width="3" height="3" fill="#fbbf24"/>';
      a += '<rect x="100" y="68" width="130" height="8" fill="#123c55"/><rect x="108" y="76" width="6" height="11" fill="#0d2d44"/><rect x="216" y="76" width="6" height="11" fill="#0d2d44"/>';
      a += '<rect x="126" y="34" width="54" height="31" fill="#0f3550" stroke="#38bdf8" stroke-opacity=".5"/><rect x="131" y="40" width="28" height="2" fill="#7dd3fc"/><rect x="131" y="46" width="40" height="2" fill="#39d98a" opacity=".8"/><rect x="131" y="52" width="20" height="2" fill="#fbbf24"/><rect x="149" y="65" width="8" height="4" fill="#1e5c7c"/>';
      a += '<rect x="132" y="65" width="42" height="3" fill="#1e5c7c"/><rect x="12" y="68" width="10" height="10" fill="#0d2d44"/>';
      a += '<rect class="club-scene__float" x="82" y="62" width="9" height="6" fill="#f8fafc" opacity=".85"/><rect x="187" y="63" width="8" height="5" fill="#fbbf24" opacity=".7"/>';
    } else if (id === "activity-room") {
      a += '<rect x="28" y="17" width="176" height="50" fill="#dbeafe" stroke="#7dd3fc" stroke-width="2"/>';
      a += '<rect x="38" y="24" width="24" height="18" fill="#fde68a" transform="rotate(-3 50 33)"/><rect x="70" y="23" width="28" height="20" fill="#fbcfe8"/><rect x="108" y="25" width="22" height="17" fill="#bae6fd"/>';
      a += '<path d="M138 56 L154 42 L168 47 L188 28" fill="none" stroke="#2563eb" stroke-width="2"/><circle cx="154" cy="42" r="2" fill="#fb7185"/><circle cx="188" cy="28" r="2" fill="#f59e0b"/>';
      a += '<rect x="38" y="48" width="18" height="2" fill="#64748b"/><rect x="72" y="48" width="22" height="2" fill="#64748b"/><rect x="108" y="46" width="14" height="2" fill="#64748b"/><rect x="128" y="44" width="18" height="2" fill="#64748b"/>';
      a += '<rect x="56" y="73" width="208" height="8" fill="#164e63"/><rect x="66" y="81" width="7" height="11" fill="#0d2d44"/><rect x="247" y="81" width="7" height="11" fill="#0d2d44"/>';
      a += '<rect x="82" y="64" width="22" height="10" fill="#0e3a55"/><rect x="114" y="66" width="30" height="7" fill="#f8fafc" opacity=".8"/><rect x="166" y="64" width="18" height="9" fill="#fde68a"/><rect x="214" y="65" width="14" height="9" fill="#fb7185" opacity=".7"/>';
      a += '<rect x="224" y="24" width="66" height="46" fill="#0a2a43" stroke="#1e5c7c"/><rect x="233" y="32" width="48" height="5" fill="#7dd3fc"/><rect x="233" y="42" width="32" height="4" fill="#39d98a"/><rect x="233" y="50" width="40" height="4" fill="#fbbf24"/>';
      a += '<circle class="club-scene__float" cx="60" cy="12" r="4" fill="#fde68a"/><circle class="club-scene__float club-scene__float--late" cx="130" cy="10" r="3" fill="#fbcfe8"/><circle class="club-scene__float" cx="198" cy="12" r="4" fill="#7dd3fc"/>';
    } else if (id === "maker-space") {
      a += '<rect x="20" y="18" width="132" height="46" fill="#0b3048" stroke="#1e5c7c"/>';
      a += '<rect x="32" y="28" width="26" height="5" fill="#94a3b8"/><rect x="32" y="32" width="5" height="20" fill="#94a3b8"/><circle cx="34" cy="52" r="4" fill="#0b3048" stroke="#94a3b8" stroke-width="2"/>';
      a += '<rect x="70" y="31" width="8" height="20" fill="#fbbf24"/><rect x="72" y="24" width="4" height="8" fill="#cbd5e1"/><rect x="96" y="27" width="5" height="24" fill="#fb7185"/><rect x="104" y="29" width="5" height="18" fill="#fb7185"/><rect x="112" y="38" width="16" height="4" fill="#fb7185"/>';
      a += '<rect x="20" y="54" width="10" height="26" fill="#0d2d44"/><rect x="22" y="56" width="6" height="4" fill="#7dd3fc" opacity=".6"/><rect x="22" y="64" width="6" height="4" fill="#fbbf24" opacity=".6"/>';
      a += '<rect x="214" y="28" width="76" height="52" fill="#0a2a43" stroke="#38bdf8" stroke-opacity=".55"/><rect x="222" y="34" width="60" height="4" fill="#7dd3fc" opacity=".7"/><rect x="246" y="38" width="8" height="22" fill="#94a3b8"/><rect x="228" y="58" width="46" height="5" fill="#1e5c7c"/>';
      a += '<rect x="244" y="48" width="14" height="10" fill="#fb923c"/><rect x="242" y="46" width="18" height="3" fill="#fdba74"/><rect class="club-scene__float" x="198" y="30" width="12" height="8" fill="#94a3b8"/><rect x="196" y="36" width="16" height="12" fill="#fbbf24" opacity=".6"/>';
      a += '<rect x="160" y="64" width="52" height="8" fill="#123c55"/><rect x="164" y="72" width="6" height="12" fill="#0d2d44"/><rect x="204" y="72" width="6" height="12" fill="#0d2d44"/>';
      a += '<rect x="176" y="60" width="24" height="4" fill="#fb7185" opacity=".65"/><circle class="club-scene__float" cx="190" cy="54" r="3" fill="#7dd3fc" opacity=".4"/><circle class="club-scene__float club-scene__float--late" cx="184" cy="48" r="4" fill="#7dd3fc" opacity=".25"/>';
    } else if (id === "cloud-lab") {
      a += '<rect x="18" y="14" width="122" height="52" fill="#08243e" stroke="#1e5c7c"/><rect x="26" y="22" width="2" height="2" fill="#fff" opacity=".8"/><rect x="46" y="30" width="2" height="2" fill="#fff" opacity=".6"/><rect x="72" y="20" width="2" height="2" fill="#fff" opacity=".7"/><rect x="108" y="28" width="2" height="2" fill="#fff" opacity=".65"/><rect x="122" y="40" width="2" height="2" fill="#fff" opacity=".5"/>';
      a += '<circle cx="88" cy="42" r="17" fill="#0e7490" opacity=".35"/><rect x="76" y="40" width="26" height="7" fill="#0ea5e9" opacity=".85"/><rect x="82" y="34" width="14" height="8" fill="#38bdf8" opacity=".8"/>';
      a += '<rect x="218" y="28" width="36" height="52" fill="#0a2a43" stroke="#1e5c7c"/><rect x="264" y="28" width="36" height="52" fill="#0a2a43" stroke="#1e5c7c"/>';
      a += '<rect x="223" y="34" width="26" height="8" fill="#0e3a55"/><rect x="223" y="48" width="26" height="8" fill="#0e3a55"/><rect x="269" y="34" width="26" height="8" fill="#0e3a55"/><rect x="269" y="48" width="26" height="8" fill="#0e3a55"/>';
      a += '<rect class="club-scene__led" x="226" y="37" width="3" height="3" fill="#7dd3fc"/><rect class="club-scene__led club-scene__led--gold" x="272" y="37" width="3" height="3" fill="#fbbf24"/><rect class="club-scene__led club-scene__led--rose" x="248" y="51" width="3" height="3" fill="#fb7185"/><rect class="club-scene__led" x="294" y="51" width="3" height="3" fill="#39d98a"/>';
      a += '<rect x="98" y="64" width="122" height="8" fill="#123c55"/><rect x="106" y="72" width="6" height="12" fill="#0d2d44"/><rect x="206" y="72" width="6" height="12" fill="#0d2d44"/>';
      a += '<path d="M158 56 L132 66 M158 56 L184 66" stroke="#38bdf8" stroke-opacity=".35" stroke-width="2"/>';
      a += '<circle class="club-scene__glow" cx="158" cy="46" r="16" fill="#38bdf8" opacity=".18"/><rect x="148" y="42" width="24" height="8" fill="#7dd3fc"/><rect x="153" y="37" width="14" height="8" fill="#bae6fd"/><rect x="144" y="48" width="8" height="3" fill="#7dd3fc"/><rect x="166" y="48" width="8" height="3" fill="#7dd3fc"/>';
    } else if (id === "studio") {
      a += '<rect x="16" y="12" width="288" height="6" fill="#0d2d44"/>';
      a += '<circle class="club-scene__float" cx="36" cy="26" r="4" fill="#fde68a"/><circle class="club-scene__float club-scene__float--late" cx="72" cy="30" r="3" fill="#fbcfe8"/><circle class="club-scene__float" cx="112" cy="24" r="4" fill="#a5f3fc"/><circle class="club-scene__float club-scene__float--late" cx="152" cy="28" r="3" fill="#fde68a"/><circle class="club-scene__float" cx="192" cy="24" r="4" fill="#fbcfe8"/><circle class="club-scene__float club-scene__float--late" cx="236" cy="28" r="3" fill="#a5f3fc"/><circle class="club-scene__float" cx="276" cy="24" r="4" fill="#fde68a"/>';
      a += '<rect x="38" y="40" width="112" height="34" fill="#0b3048" stroke="#38bdf8" stroke-opacity=".45"/><rect x="46" y="47" width="42" height="20" fill="#0e3a55" stroke="#1e5c7c"/><rect x="96" y="47" width="42" height="20" fill="#0e3a55" stroke="#1e5c7c"/><rect x="49" y="51" width="24" height="2" fill="#7dd3fc"/><rect x="49" y="56" width="30" height="2" fill="#39d98a" opacity=".8"/><rect x="99" y="51" width="20" height="2" fill="#fbbf24"/><rect x="99" y="57" width="30" height="2" fill="#fbcfe8" opacity=".8"/>';
      a += '<rect x="44" y="74" width="110" height="8" fill="#123c55"/><rect x="52" y="82" width="6" height="10" fill="#0d2d44"/><rect x="140" y="82" width="6" height="10" fill="#0d2d44"/>';
      a += '<rect x="192" y="52" width="66" height="26" rx="6" fill="#1e3a5f"/><rect x="192" y="44" width="12" height="20" rx="5" fill="#1e3a5f"/><rect x="246" y="44" width="12" height="20" rx="5" fill="#1e3a5f"/><rect x="204" y="44" width="42" height="14" rx="5" fill="#2b4c72"/>';
      a += '<rect x="268" y="36" width="30" height="46" fill="#0a2a43" stroke="#1e5c7c"/><rect x="273" y="42" width="20" height="7" fill="#0e3a55"/><rect x="273" y="53" width="20" height="7" fill="#0e3a55"/><rect x="273" y="64" width="20" height="7" fill="#0e3a55"/>';
      a += '<rect class="club-scene__led" x="276" y="44" width="3" height="3" fill="#7dd3fc"/><rect class="club-scene__led club-scene__led--gold" x="276" y="55" width="3" height="3" fill="#fbbf24"/><rect class="club-scene__led club-scene__led--rose" x="276" y="66" width="3" height="3" fill="#fb7185"/>';
      a += '<rect class="club-scene__float" x="162" y="52" width="8" height="8" fill="#fde68a" opacity=".8"/><rect x="170" y="56" width="10" height="5" fill="#fbbf24" opacity=".6"/>';
    } else if (id === "innovation-hub") {
      a += '<rect x="16" y="14" width="128" height="54" fill="#08243e" stroke="#1e5c7c"/><rect x="22" y="20" width="38" height="17" fill="#0e3a55"/><rect x="64" y="20" width="38" height="17" fill="#0e3a55"/><rect x="106" y="20" width="32" height="17" fill="#0e3a55"/><rect x="22" y="41" width="38" height="17" fill="#0e3a55"/><rect x="64" y="41" width="74" height="17" fill="#0e3a55"/>';
      a += '<rect x="26" y="24" width="20" height="2" fill="#7dd3fc"/><rect x="26" y="28" width="28" height="2" fill="#39d98a" opacity=".8"/><rect x="68" y="24" width="28" height="2" fill="#fbbf24"/><rect x="68" y="29" width="18" height="2" fill="#38bdf8"/><rect x="110" y="25" width="22" height="2" fill="#fbcfe8"/><rect x="26" y="46" width="30" height="2" fill="#fbbf24"/><rect x="68" y="46" width="44" height="2" fill="#7dd3fc"/><rect x="68" y="52" width="26" height="2" fill="#39d98a"/>';
      a += '<rect x="160" y="24" width="56" height="52" fill="#0a2a43" stroke="#1e5c7c"/>';
      a += '<rect x="170" y="30" width="10" height="26" fill="#94a3b8"/><rect x="166" y="36" width="18" height="6" fill="#cbd5e1"/><rect x="192" y="34" width="16" height="18" fill="#fbbf24" opacity=".85"/><rect x="196" y="54" width="8" height="14" fill="#1e5c7c"/><circle cx="178" cy="60" r="5" fill="#0e3a55" stroke="#38bdf8" stroke-width="2"/>';
      a += '<rect class="club-scene__float" x="188" y="20" width="10" height="8" fill="#94a3b8"/><rect x="186" y="26" width="14" height="6" fill="#38bdf8" opacity=".5"/>';
      a += '<rect x="232" y="28" width="34" height="56" fill="#0a2a43" stroke="#1e5c7c"/><rect x="272" y="28" width="34" height="56" fill="#0a2a43" stroke="#1e5c7c"/><rect x="237" y="34" width="24" height="8" fill="#0e3a55"/><rect x="237" y="48" width="24" height="8" fill="#0e3a55"/><rect x="277" y="34" width="24" height="8" fill="#0e3a55"/><rect x="277" y="48" width="24" height="8" fill="#0e3a55"/>';
      a += '<rect class="club-scene__led" x="240" y="37" width="3" height="3" fill="#7dd3fc"/><rect class="club-scene__led club-scene__led--gold" x="280" y="37" width="3" height="3" fill="#fbbf24"/><rect class="club-scene__led club-scene__led--rose" x="240" y="51" width="3" height="3" fill="#fb7185"/><rect class="club-scene__led" x="280" y="51" width="3" height="3" fill="#39d98a"/>';
      a += '<rect x="244" y="66" width="52" height="12" fill="#0e3a55" stroke="#1e5c7c"/><rect x="252" y="60" width="14" height="10" fill="#fbbf24"/><rect x="264" y="62" width="6" height="8" fill="#fde68a"/><rect x="274" y="60" width="14" height="10" fill="#cbd5e1"/>';
      a += '<rect x="20" y="74" width="122" height="8" fill="#123c55"/><rect x="28" y="82" width="6" height="10" fill="#0d2d44"/><rect x="128" y="82" width="6" height="10" fill="#0d2d44"/>';
      a += '<circle class="club-scene__glow" cx="88" cy="50" r="18" fill="#38bdf8" opacity=".14"/>';
    } else {
      a += '<rect x="54" y="34" width="212" height="46" fill="#0c304a" stroke="#1e5c7c"/><rect x="72" y="48" width="40" height="18" fill="#38bdf8" opacity=".55"/><rect x="128" y="44" width="40" height="22" fill="#fbbf24" opacity=".45"/><rect x="184" y="48" width="40" height="18" fill="#fb7185" opacity=".45"/>';
    }
    // 昼夜：一周刻数映射成 24 小时，傍晚偏暖、夜里压暗，时段写在右上角
    var hour = state && state.weekTick != null ? Math.floor((state.weekTick % CFG.constants.weekTicks) / CFG.constants.weekTicks * 24) : 12;
    var shade = hour >= 20 || hour < 6 ? "rgba(2,6,23,0.42)" : hour >= 17 ? "rgba(251,146,60,0.12)" : hour < 9 ? "rgba(253,224,71,0.07)" : "";
    var label = hour >= 20 || hour < 6 ? "夜晚" : hour >= 17 ? "傍晚" : hour < 9 ? "清晨" : "白天";
    if (shade) a += '<rect width="320" height="110" fill="' + shade + '"/>';
    a += '<text x="312" y="14" text-anchor="end" font-size="9" fill="#9bb7cc">' + label + "</text>";
    return '<svg class="club-scene" viewBox="0 0 320 110" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">' + a + "</svg>";
  }

  function fmtNum(v) {
    var n = Math.round(Number(v) || 0);
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }

  function fmtMoney(v) {
    return "¥" + fmtNum(v);
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function fmtClock(sec) {
    var total = Math.max(0, Math.ceil(Number(sec) || 0));
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    return h > 0 ? h + ":" + pad2(m) + ":" + pad2(s) : pad2(m) + ":" + pad2(s);
  }

  function fmtDuration(sec) {
    var total = Math.max(0, Math.floor(Number(sec) || 0));
    if (total >= 3600) {
      var h = Math.floor(total / 3600);
      var m = Math.floor((total % 3600) / 60);
      return h + " 小时" + (m ? " " + m + " 分钟" : "");
    }
    if (total >= 60) {
      var mm = Math.floor(total / 60);
      var ss = total % 60;
      return mm + " 分钟" + (ss ? " " + ss + " 秒" : "");
    }
    return total + " 秒";
  }

  function sfx(name, opts) {
    if (window.HNYZ_SFX && typeof window.HNYZ_SFX.play === "function") {
      try { window.HNYZ_SFX.play(name, opts); } catch (e) { /* 忽略 */ }
    }
  }

  function memberDef(id) {
    return CFG ? CFG.members.find(function (m) { return m.id === id; }) : null;
  }
  function projectDef(id) {
    return CFG ? CFG.projects.find(function (p) { return p.id === id; }) : null;
  }
  function equipDef(id) {
    return CFG ? CFG.equipment.find(function (e) { return e.id === id; }) : null;
  }
  function roomDef(id) {
    return CFG ? CFG.rooms.find(function (r) { return r.id === id; }) : null;
  }
  function legacyDef(id) {
    return CFG ? CFG.legacyShop.find(function (l) { return l.id === id; }) : null;
  }
  function policyDef(id) {
    return CFG ? CFG.policies.find(function (p) { return p.id === id; }) : null;
  }
  function goalDef(id) {
    return CFG ? CFG.goals.find(function (g) { return g.id === id; }) : null;
  }

  function currentRoom() {
    return (state && roomDef(state.roomId)) || CFG.rooms[0];
  }

  function memberName(id) {
    var def = memberDef(id);
    return def ? def.name : id;
  }

  function policyName(id) {
    var def = policyDef(id);
    return def ? def.name : "";
  }

  /* ---------------- 彩蛋 / 开发者模式 ---------------- */
  function loadDevFlag() {
    try { return window.localStorage.getItem(DEV_KEY) === "1"; } catch (e) { return false; }
  }

  function saveDevFlag() {
    try { window.localStorage.setItem(DEV_KEY, devMode ? "1" : "0"); } catch (e) { /* 忽略 */ }
  }

  function devGain(kind, value) {
    var v = Number(value) || 0;
    if (!devMode) return v;
    if (kind === "xp") return Math.round(v * 3);
    return Math.round(v * 5);
  }

  function setDevMode(on, quiet) {
    var next = !!on;
    if (devMode === next) {
      if (!quiet) toast(next ? "开发者模式已经开启了。" : "开发者模式已经关闭了。", "info");
      return;
    }
    devMode = next;
    saveDevFlag();
    if (state) {
      if (devMode) {
        state.members.forEach(function (m) { m.energy = 100; m.mood = 100; });
      }
      addLog(devMode ? "彩蛋触发：开发者模式开启" : "开发者模式关闭");
      state.lastSeen = Date.now();
      saveState();
      render();
    }
    updateDevBanner();
    if (!quiet) {
      toast(devMode
        ? "开发者模式已开启：产出 / 经费 / 声望 ×5，精力心情锁定，行动必成。再次按 HNYZ 可关闭。"
        : "开发者模式已关闭，游戏恢复正常规则。", devMode ? "good" : "info");
      sfx(devMode ? "view" : "back");
    }
  }

  function toggleDevMode() {
    setDevMode(!devMode);
  }

  function devGrant() {
    if (!state) return;
    state.money = Math.max(0, state.money) + 100000;
    state.rep += 999;
    state.legacyPoints += 50;
    CFG.equipment.forEach(function (e) {
      if (state.equipment.indexOf(e.id) < 0) state.equipment.push(e.id);
    });
    CFG.members.forEach(function (m) {
      if (!state.members.some(function (x) { return x.id === m.id; })) addMemberToState(state, m.id);
    });
    var lastRoom = CFG.rooms[CFG.rooms.length - 1];
    if (lastRoom) state.roomId = lastRoom.id;
    CFG.legacyShop.forEach(function (item) { state.legacy[item.id] = item.maxLv; });
    addLog("开发者补给：全员到齐、设备齐全、经费 +100,000、声望 +999");
    checkAchievements(true);
    state.lastSeen = Date.now();
    saveState();
    render();
    toast("开发者补给已发放：经费 +100,000、声望 +999，全员、设备与最高活动室全部解锁。", "good");
    sfx("view");
  }

  function applyCheatInput() {
    if (!dom.cheatInput) return;
    var raw = String(dom.cheatInput.value || "").trim().toUpperCase().replace(/\s+/g, " ");
    dom.cheatInput.value = "";
    if (!raw) return;
    var isOn = raw === "HNYZ" || raw === "HNYZ ON" || raw === "HNYZ 开" || raw === "HNYZ 开启" || raw === "DEEPSEEK" || raw === "DEEPSEEK ON";
    var isOff = raw === "HNYZ OFF" || raw === "HNYZ 关" || raw === "HNYZ 关闭" || raw === "DEEPSEEK OFF";
    var isRich = raw === "HNYZ RICH" || raw === "HNYZ 暴富" || raw === "HNYZ 补给" || raw === "DEEPSEEK RICH";
    if (isOn) { setDevMode(true); return; }
    if (isOff) { setDevMode(false); return; }
    if (isRich) { setDevMode(true, true); devGrant(); return; }
    toast("彩蛋码不对，再想想？", "warn");
    sfx("locked");
  }

  function onCheatKey(event) {
    if (!event || event.ctrlKey || event.metaKey || event.altKey || event.isComposing) return;
    var t = event.target;
    if (t && t.tagName && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    if (typeof event.key !== "string" || event.key.length !== 1) return;
    if (!/[a-zA-Z]/.test(event.key)) { cheatBuffer = ""; return; }
    cheatBuffer = (cheatBuffer + event.key.toLowerCase()).slice(-8);
    if (cheatBuffer.indexOf("hnyz") >= 0 || cheatBuffer.indexOf("deepseek") >= 0) {
      cheatBuffer = "";
      toggleDevMode();
    }
  }

  function updateDevBanner() {
    if (dom.devbar) dom.devbar.hidden = !devMode;
    if (document.body) document.body.classList.toggle("club-dev-on", devMode);
  }

  /* ---------------- 成员特长 / 成就与称号 ---------------- */
  function memberTrait(m) {
    var def = memberDef(m.id);
    return def && def.trait && typeof def.trait === "object" ? def.trait : null;
  }

  function traitWorkMul(m, role) {
    var t = memberTrait(m);
    if (!t) return 1;
    if (t.role === role || t.role === "all") return 1 + (Number(t.bonus) || 0);
    return 1;
  }

  function traitChillMul(m) {
    var t = memberTrait(m);
    return t ? 1 + (Number(t.chill) || 0) : 1;
  }

  function roomIndex() {
    return CFG && state ? CFG.rooms.findIndex(function (r) { return r.id === state.roomId; }) : -1;
  }

  function achievementStatValue(def) {
    var c = (def && def.condition) || {};
    switch (c.stat) {
      case "totals.projects": return state.totals.projects || 0;
      case "totals.events": return state.totals.events || 0;
      case "totals.duelWins": return state.totals.duelWins || 0;
      case "totals.moneyEarned": return state.totals.moneyEarned || 0;
      case "members": return state.members.length;
      case "roomLevel": return roomIndex() + 1;
      case "equipment": return state.equipment.length;
      case "semester": return state.semester;
      case "maxLevel": return state.members.reduce(function (mx, m) { return Math.max(mx, m.level || 1); }, 1);
      case "codexProjects": return state.codex.projects.length;
      default: return 0;
    }
  }

  function achievementMet(def) {
    var c = (def && def.condition) || {};
    var v = achievementStatValue(def);
    if (c.ratio != null) {
      var total = c.stat === "codexProjects" && CFG && Array.isArray(CFG.projects) ? CFG.projects.length : 0;
      return total > 0 && v >= Math.ceil(total * Number(c.ratio));
    }
    return v >= (Number(c.gte) || 0);
  }

  function currentTitle() {
    var list = (CFG && Array.isArray(CFG.achievements)) ? CFG.achievements : [];
    var title = "新社长";
    for (var i = 0; i < list.length; i++) {
      if (list[i] && state.achievements.indexOf(list[i].id) >= 0 && list[i].title) title = list[i].title;
    }
    return title;
  }

  function checkAchievements(silent) {
    if (!state || !CFG) return [];
    var list = Array.isArray(CFG.achievements) ? CFG.achievements : [];
    var unlocked = [];
    list.forEach(function (def) {
      if (!def || !def.id) return;
      if (state.achievements.indexOf(def.id) >= 0) return;
      if (!achievementMet(def)) return;
      state.achievements.push(def.id);
      unlocked.push(def);
      addLog("解锁成就「" + def.name + "」" + (def.ending ? "，达成结局「" + def.ending + "」" : "") +
        "，称号：" + currentTitle());
    });
    if (!unlocked.length) return unlocked;
    if (!silent) {
      var lastOne = unlocked[unlocked.length - 1];
      if (lastOne.ending) {
        toast("达成结局「" + lastOne.ending + "」：" + (lastOne.desc || lastOne.name), "good");
      } else {
        toast("解锁成就「" + lastOne.name + "」" + (unlocked.length > 1 ? " 等 " + unlocked.length + " 项" : "") +
          " · 称号：" + currentTitle(), "good");
      }
      sfx("view");
    }
    saveState();
    return unlocked;
  }

  function effectSummary(effects) {
    var labels = {
      code: "代码", art: "画图", weld: "焊板", offline: "离线效率",
      chill: "摸鱼恢复", startupMoney: "开学经费", output: "全体产出",
      rep: "项目声望", deadline: "项目工期", offlineHours: "离线上限"
    };
    var pctKeys = { code: 1, art: 1, weld: 1, offline: 1, chill: 1, output: 1, rep: 1, deadline: 1 };
    var keys = Object.keys(effects || {});
    if (!keys.length) return "无额外加成";
    return keys.map(function (k) {
      var v = Number(effects[k]) || 0;
      var label = labels[k] || k;
      if (pctKeys[k] && Math.abs(v) < 1) {
        return label + " " + (v >= 0 ? "+" : "") + Math.round(v * 100) + "%";
      }
      return label + " " + (v >= 0 ? "+" : "") + fmtNum(v);
    }).join(" · ");
  }

  /* ---------------------------------------------------------
     数据读取与存档
     --------------------------------------------------------- */
  function randEventTicks() {
    var c = CFG && CFG.constants ? CFG.constants : {};
    var lo = num(c.eventMinTicks, 1, 10000000, 900);
    var hi = num(c.eventMaxTicks, lo, 10000000, 1500);
    return Math.floor(lo + Math.random() * (hi - lo));
  }

  function validateConfig(data) {
    if (!data || typeof data !== "object") throw new Error("配置为空");
    var needed = ["members", "projects", "equipment", "rooms", "events", "policies", "legacyShop", "goals"];
    needed.forEach(function (k) {
      if (!Array.isArray(data[k]) || !data[k].length) throw new Error("配置缺少 " + k);
    });
    if (!data.duel || typeof data.duel !== "object") data.duel = {};
    if (!data.constants || !data.rooms[0]) throw new Error("配置缺少 constants / rooms");
    return data;
  }

  function makeMember(id) {
    return {
      id: id,
      level: 1,
      xp: 0,
      points: 0,
      bonus: { code: 0, art: 0, weld: 0 },
      energy: 100,
      mood: 70,
      assign: "off"
    };
  }

  function addMemberToState(st, id) {
    var def = memberDef(id);
    if (!def) return;
    if (st.members.some(function (m) { return m.id === id; })) return;
    st.members.push(makeMember(id));
    if (st.codex && st.codex.members.indexOf(id) < 0) st.codex.members.push(id);
  }

  function freshState() {
    var now = Date.now();
    var st = {
      v: 1,
      phase: "intro",
      clock: 0,
      semester: 1,
      week: 1,
      weekTick: 0,
      money: 200,
      rep: 0,
      stock: { code: 0, art: 0, weld: 0 },
      legacyPoints: 0,
      legacy: {},
      policy: null,
      nextPolicy: null,
      roomId: CFG.rooms[0].id,
      equipment: [],
      members: [],
      active: [],
      completedCounts: {},
      codex: { projects: [], members: [] },
      achievements: [],
      semesterRep: 0,
      semesterMoneyEarned: 0,
      semesterProjects: 0,
      semesterDuelWins: 0,
      goalId: null,
      goalDone: false,
      duelDoneKey: "",
      totals: { projects: 0, failed: 0, events: 0, duelWins: 0, duelPlays: 0, moneyEarned: 0 },
      pendingSummary: null,
      nextEventTick: 0,
      log: [],
      lastSeen: now
    };

    CFG.legacyShop.forEach(function (item) { st.legacy[item.id] = 0; });
    CFG.equipment.forEach(function (e) {
      if (e.initial) st.equipment.push(e.id);
    });
    CFG.members.forEach(function (m) {
      if ((m.cost || 0) === 0 && (m.repReq || 0) === 0) addMemberToState(st, m.id);
    });
    st.nextEventTick = randEventTicks();
    return st;
  }

  function computeProjectSpec(project, repeatIndex, st) {
    var s = st || state;
    var rep = Math.max(0, Math.min(repeatIndex || 0, 5));
    var reqScale = Math.pow(1.2, rep) * (1 + 0.25 * (s.semester - 1));
    var rewScale = Math.pow(1.15, rep) * (1 + 0.12 * (s.semester - 1));
    var requirements = {};
    ROLE_ORDER.forEach(function (role) {
      var base = project.requirements && Number(project.requirements[role]) || 0;
      requirements[role] = Math.ceil(base * reqScale);
    });
    var reward = {
      money: Math.floor((project.reward && Number(project.reward.money) || 0) * rewScale),
      rep: Math.floor((project.reward && Number(project.reward.rep) || 0) * rewScale * (1 + 0.1 * (s.legacy.rep || 0))),
      xp: Math.floor((project.reward && Number(project.reward.xp) || 0) * rewScale)
    };
    var deadline = Math.max(60, Math.round((project.deadlineTicks || 1500) * (1 + 0.1 * (s.legacy.deadline || 0))));
    return { requirements: requirements, reward: reward, deadline: deadline };
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== "object" || raw.v !== 1) throw new Error("存档版本不对");
    if (!Array.isArray(raw.members) || !raw.members.length) throw new Error("成员数据损坏");

    var st = {
      v: 1,
      phase: "running",
      clock: int(raw.clock, 0, 1e12, 0),
      semester: int(raw.semester, 1, 999, 1),
      week: 1,
      weekTick: 0,
      money: int(raw.money, 0, 1e12, 200),
      rep: int(raw.rep, 0, 1e9, 0),
      stock: { code: 0, art: 0, weld: 0 },
      legacyPoints: int(raw.legacyPoints, 0, 1e9, 0),
      legacy: {},
      policy: null,
      nextPolicy: null,
      roomId: CFG.rooms[0].id,
      equipment: [],
      members: [],
      active: [],
      completedCounts: {},
      codex: { projects: [], members: [] },
      achievements: [],
      semesterRep: int(raw.semesterRep, 0, 1e12, 0),
      semesterMoneyEarned: int(raw.semesterMoneyEarned, 0, 1e12, 0),
      semesterProjects: int(raw.semesterProjects, 0, 1e9, 0),
      semesterDuelWins: int(raw.semesterDuelWins, 0, 1e9, 0),
      goalId: raw.goalId && goalDef(raw.goalId) ? raw.goalId : null,
      goalDone: false,
      duelDoneKey: typeof raw.duelDoneKey === "string" ? raw.duelDoneKey.slice(0, 32) : "",
      totals: { projects: 0, failed: 0, events: 0, duelWins: 0, duelPlays: 0, moneyEarned: 0 },
      pendingSummary: null,
      nextEventTick: 0,
      log: [],
      lastSeen: int(raw.lastSeen, 0, Date.now() + 60000, Date.now())
    };

    st.week = int(raw.week, 1, CFG.constants.semesterWeeks, 1);
    st.weekTick = int(raw.weekTick, 0, Math.max(0, CFG.constants.weekTicks - 1), 0);
    st.goalDone = st.goalId ? Boolean(raw.goalDone) : false;

    var room = roomDef(raw.roomId) || CFG.rooms[0];
    st.roomId = room.id;
    var cap = room.storageCap;

    var rawStock = raw.stock && typeof raw.stock === "object" ? raw.stock : {};
    ROLE_ORDER.forEach(function (role) {
      st.stock[role] = num(rawStock[role], 0, cap, 0);
    });

    CFG.legacyShop.forEach(function (item) {
      st.legacy[item.id] = int(raw.legacy && raw.legacy[item.id], 0, item.maxLv, 0);
    });

    var eqList = Array.isArray(raw.equipment) ? raw.equipment : [];
    eqList.forEach(function (id) {
      if (equipDef(id) && st.equipment.indexOf(id) < 0) st.equipment.push(id);
    });
    CFG.equipment.forEach(function (e) {
      if (e.initial && st.equipment.indexOf(e.id) < 0) st.equipment.push(e.id);
    });

    if (raw.policy && policyDef(raw.policy)) st.policy = raw.policy;
    if (raw.nextPolicy && policyDef(raw.nextPolicy)) st.nextPolicy = raw.nextPolicy;

    raw.members.forEach(function (item) {
      if (!item || typeof item !== "object") return;
      var def = memberDef(item.id);
      if (!def || st.members.some(function (m) { return m.id === def.id; })) return;
      var bonus = item.bonus && typeof item.bonus === "object" ? item.bonus : {};
      st.members.push({
        id: def.id,
        level: int(item.level, 1, 99, 1),
        xp: int(item.xp, 0, 1e9, 0),
        points: int(item.points, 0, 999, 0),
        bonus: {
          code: int(bonus.code, 0, 99, 0),
          art: int(bonus.art, 0, 99, 0),
          weld: int(bonus.weld, 0, 99, 0)
        },
        energy: num(item.energy, 0, 100, 100),
        mood: num(item.mood, 0, 100, 70),
        assign: ASSIGNMENTS.indexOf(item.assign) >= 0 ? item.assign : "off"
      });
    });
    if (!st.members.length) throw new Error("没有可用成员");

    var rawActive = Array.isArray(raw.active) ? raw.active : [];
    var activeSeen = {};
    for (var ai = 0; ai < rawActive.length; ai++) {
      if (st.active.length >= room.projectSlots) break;
      var entry = rawActive[ai];
      if (!entry || typeof entry !== "object") continue;
      var pdef = projectDef(entry.id) || projectDef(entry.projectId);
      if (!pdef || activeSeen[pdef.id]) continue;
      var repeatIndex = int(entry.repeatIndex, 0, 999, 0);
      var spec = computeProjectSpec(pdef, repeatIndex, st);
      var er = entry.requirements && typeof entry.requirements === "object" ? entry.requirements : null;
      var rw = entry.reward && typeof entry.reward === "object" ? entry.reward : null;
      var requirements = er ? {
        code: int(er.code, 0, 1e9, spec.requirements.code),
        art: int(er.art, 0, 1e9, spec.requirements.art),
        weld: int(er.weld, 0, 1e9, spec.requirements.weld)
      } : spec.requirements;
      var reward = rw ? {
        money: int(rw.money, 0, 1e9, spec.reward.money),
        rep: int(rw.rep, 0, 1e9, spec.reward.rep),
        xp: int(rw.xp, 0, 1e9, spec.reward.xp)
      } : spec.reward;
      var deadlineTicks = int(entry.deadlineTicks, 60, 1e9, spec.deadline);
      st.active.push({
        uid: typeof entry.uid === "string" && entry.uid ? entry.uid.slice(0, 48) : "p" + st.clock + "-" + ai,
        id: pdef.id,
        repeatIndex: repeatIndex,
        startedAt: int(entry.startedAt, 0, 1e12, st.clock),
        deadlineTick: int(entry.deadlineTick, 0, 1e15, st.clock + deadlineTicks),
        deadlineTicks: deadlineTicks,
        requirements: requirements,
        reward: reward
      });
      activeSeen[pdef.id] = true;
    }

    var rawCounts = raw.completedCounts && typeof raw.completedCounts === "object" ? raw.completedCounts : {};
    CFG.projects.forEach(function (p) {
      var c = int(rawCounts[p.id], 0, 999, 0);
      if (c > 0) st.completedCounts[p.id] = c;
    });

    var rawCodex = raw.codex && typeof raw.codex === "object" ? raw.codex : {};
    (Array.isArray(rawCodex.projects) ? rawCodex.projects : []).forEach(function (id) {
      if (projectDef(id) && st.codex.projects.indexOf(id) < 0) st.codex.projects.push(id);
    });
    (Array.isArray(rawCodex.members) ? rawCodex.members : []).forEach(function (id) {
      if (memberDef(id) && st.codex.members.indexOf(id) < 0) st.codex.members.push(id);
    });
    st.members.forEach(function (m) {
      if (st.codex.members.indexOf(m.id) < 0) st.codex.members.push(m.id);
    });

    var achIds = Array.isArray(CFG.achievements) ? CFG.achievements.map(function (a) { return a && a.id; }) : [];
    (Array.isArray(raw.achievements) ? raw.achievements : []).forEach(function (id) {
      if (typeof id === "string" && achIds.indexOf(id) >= 0 && st.achievements.indexOf(id) < 0) {
        st.achievements.push(id);
      }
    });

    if (raw.pendingSummary && typeof raw.pendingSummary === "object") {
      var ps = raw.pendingSummary;
      var gps = ps.goal && typeof ps.goal === "object" ? ps.goal : null;
      st.pendingSummary = {
        semester: int(ps.semester, 1, 999, st.semester),
        points: int(ps.points, 0, 1e9, 0),
        rep: int(ps.rep, 0, 1e12, 0),
        moneyEarned: int(ps.moneyEarned, 0, 1e12, 0),
        projects: int(ps.projects, 0, 1e9, 0),
        unshipped: int(ps.unshipped, 0, 99, 0),
        goal: gps ? {
          name: typeof gps.name === "string" ? gps.name.slice(0, 40) : "学期期望",
          done: Boolean(gps.done),
          progress: int(gps.progress, 0, 1e12, 0),
          target: int(gps.target, 1, 1e12, 1)
        } : null,
        offlineNote: typeof ps.offlineNote === "string" ? ps.offlineNote.slice(0, 300) : ""
      };
    }

    if (raw.phase === "intro") st.phase = "intro";
    else if (raw.phase === "summary" && st.pendingSummary) st.phase = "summary";
    else st.phase = "running";

    st.nextEventTick = int(raw.nextEventTick, 0, 1e15, st.clock + randEventTicks());
    if (st.nextEventTick < st.clock) st.nextEventTick = st.clock + randEventTicks();

    var rawLog = Array.isArray(raw.log) ? raw.log : [];
    st.log = rawLog.filter(function (item) {
      return item && typeof item === "object" && typeof item.text === "string";
    }).slice(-40).map(function (item) {
      return { t: int(item.t, 0, 1e15, 0), text: item.text.slice(0, 180) };
    });

    var rawTotals = raw.totals && typeof raw.totals === "object" ? raw.totals : {};
    st.totals = {
      projects: int(rawTotals.projects, 0, 1e12, 0),
      failed: int(rawTotals.failed, 0, 1e12, 0),
      events: int(rawTotals.events, 0, 1e12, 0),
      duelWins: int(rawTotals.duelWins, 0, 1e12, 0),
      duelPlays: int(rawTotals.duelPlays, 0, 1e12, 0),
      moneyEarned: int(rawTotals.moneyEarned, 0, 1e12, 0)
    };

    return st;
  }

  function loadState() {
    var raw = null;
    try { raw = window.localStorage.getItem(SAVE_KEY); } catch (e) { raw = null; }
    if (!raw) return { state: freshState(), corrupted: false, hadSave: false };
    try {
      return { state: normalizeState(JSON.parse(raw)), corrupted: false, hadSave: true };
    } catch (e) {
      try { window.localStorage.setItem(BROKEN_KEY, raw); } catch (ignore) { /* 忽略 */ }
      return { state: freshState(), corrupted: true, hadSave: true };
    }
  }

  function saveState(keepSeen) {
    if (!state) return;
    if (!keepSeen) state.lastSeen = Date.now();
    try {
      window.localStorage.setItem(SAVE_KEY, JSON.stringify(state));
    } catch (e) {
      if (!saveWarned) {
        saveWarned = true;
        toast("本地存储不可用，进度不会被保存。", "warn");
      }
    }
  }

  /* ---------------------------------------------------------
     数值
     --------------------------------------------------------- */
  function xpNeeded(level) {
    return 80 + 60 * Math.max(0, (level || 1) - 1);
  }

  function memberStat(m, role) {
    var def = memberDef(m.id);
    var base = def && def.stats ? Number(def.stats[role]) || 0 : 0;
    return base + (m.bonus && Number(m.bonus[role]) || 0);
  }

  function energyFactor(e) {
    if (devMode) return 1;
    return e >= 30 ? 1 : 0.4 + 0.02 * e;
  }

  function moodFactor(m) {
    if (devMode) return 1.1;
    return 0.9 + 0.2 * (m / 100);
  }

  function chillFactor() {
    var bonus = 0;
    state.equipment.forEach(function (id) {
      var eq = equipDef(id);
      if (eq && eq.effects && typeof eq.effects.chill === "number") bonus += eq.effects.chill;
    });
    return 1 + bonus;
  }

  function effectMultiplier(role) {
    var bonus = 0;
    var room = currentRoom();
    if (room.effects && typeof room.effects[role] === "number") bonus += room.effects[role];
    state.equipment.forEach(function (id) {
      var eq = equipDef(id);
      if (eq && eq.effects && typeof eq.effects[role] === "number") bonus += eq.effects[role];
    });
    if (state.policy) {
      var pol = policyDef(state.policy);
      if (pol && pol.effects && typeof pol.effects[role] === "number") bonus += pol.effects[role];
    }
    bonus += 0.05 * (state.legacy.output || 0);
    var mult = 1 + bonus;
    return devMode ? mult * 5 : mult;
  }

  /* ---------------- 学期期望与校际交流赛 ---------------- */
  function goalTarget(def) {
    var round = Math.max(1, Number(def.round) || 1);
    var raw = Math.max(1, Number(def.base) || 1) +
      Math.max(0, state.semester - 1) * Math.max(0, Number(def.step) || 0);
    return Math.max(round, Math.round(raw / round) * round);
  }

  function goalProgress(def) {
    if (!def || !state) return 0;
    return Math.max(0, Math.floor(Number(state[def.stat]) || 0));
  }

  function goalValueText(def, value) {
    return def && def.stat === "semesterMoneyEarned" ? fmtMoney(value) : fmtNum(value);
  }

  function goalDesc(def) {
    return String(def.desc || "").replace("{target}", goalValueText(def, goalTarget(def)));
  }

  function goalRewardText(def) {
    var r = (def && def.reward) || {};
    var parts = [];
    if (Number(r.legacyPoints)) parts.push("传承 +" + fmtNum(Number(r.legacyPoints)));
    if (Number(r.money)) parts.push("经费 " + fmtMoney(Number(r.money)));
    if (Number(r.xp)) parts.push("全员经验 +" + fmtNum(Number(r.xp)));
    return parts.join(" · ") || "无额外奖励";
  }

  function chooseGoal(id) {
    if (!state || state.phase !== "running" || state.goalId) return;
    var def = goalDef(id);
    if (!def) return;
    state.goalId = def.id;
    state.goalDone = false;
    state.lastSeen = Date.now();
    addLog("本学期期望：「" + def.name + "」");
    saveState();
    sfx("select");
    render();
    toast("已定下本学期期望：" + def.name, "good");
  }

  function checkGoal(silent) {
    if (!state || !state.goalId || state.goalDone) return false;
    var def = goalDef(state.goalId);
    if (!def) return false;
    var target = goalTarget(def);
    if (goalProgress(def) < target) return false;
    state.goalDone = true;
    var r = def.reward || {};
    if (Number(r.legacyPoints)) state.legacyPoints += Math.max(0, Number(r.legacyPoints));
    if (Number(r.money)) {
      var gm = devGain("money", Math.max(0, Number(r.money)));
      state.money += gm;
      state.totals.moneyEarned += gm;
    }
    if (Number(r.xp)) {
      var gx = devGain("xp", Number(r.xp));
      state.members.forEach(function (m) { awardXp(m, gx); });
    }
    addLog("学期期望「" + def.name + "」达成：" + goalRewardText(def));
    if (!silent) {
      sfx("view");
      toast("学期期望达成：「" + def.name + "」 " + goalRewardText(def), "good");
    }
    return true;
  }

  function duelConfig() {
    var c = (CFG && CFG.duel && typeof CFG.duel === "object") ? CFG.duel : {};
    var names = Array.isArray(c.names) ? c.names.filter(function (n) { return typeof n === "string" && n; }) : [];
    if (!names.length) names = ["隔壁社团"];
    return {
      names: names,
      energyCost: num(c.energyCost, 5, 80, 20),
      baseScore: num(c.baseScore, 1, 99, 3.4),
      scorePerSemester: num(c.scorePerSemester, 0, 50, 0.85),
      scorePerWeek: num(c.scorePerWeek, 0, 20, 0.36),
      spread: num(c.spread, 0, 20, 2.4),
      winMoney: num(c.winMoney, 0, 1e6, 90),
      winMoneyPerWeek: num(c.winMoneyPerWeek, 0, 1e6, 10),
      winMoneyPerSemester: num(c.winMoneyPerSemester, 0, 1e6, 25),
      winRep: num(c.winRep, 0, 1e6, 4),
      winXp: num(c.winXp, 0, 1e6, 35),
      loseMoney: num(c.loseMoney, 0, 1e6, 25),
      loseRep: num(c.loseRep, 0, 1e6, 0),
      loseXp: num(c.loseXp, 0, 1e6, 10)
    };
  }

  function duelHash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function duelWeekKey() {
    return state.semester + ":" + state.week;
  }

  function duelOpponent() {
    var c = duelConfig();
    var name = c.names[(state.semester * 5 + state.week * 3) % c.names.length];
    var base = c.baseScore + c.scorePerSemester * (state.semester - 1) + c.scorePerWeek * (state.week - 1);
    var scores = {};
    ROLE_ORDER.forEach(function (role) {
      var frac = (duelHash(name + "|" + state.semester + "|" + state.week + "|" + role) % 997) / 996;
      scores[role] = Math.max(2, Math.round(base * (0.8 + 0.4 * frac)));
    });
    return { name: name, scores: scores };
  }

  function duelMemberScore(m, role) {
    return Math.max(1, Math.round(
      (memberStat(m, role) + 0.4 * m.level) *
      effectMultiplier(role) *
      energyFactor(m.energy) *
      (0.85 + 0.15 * (m.mood / 100)) *
      traitWorkMul(m, role)
    ));
  }

  function bestDuelMember(role) {
    var cost = duelConfig().energyCost;
    var best = null;
    var bestScore = -1;
    state.members.forEach(function (m) {
      if (!devMode && m.energy < cost) return;
      var score = duelMemberScore(m, role);
      if (!best || score > bestScore || (score === bestScore && m.energy > best.energy)) {
        best = m;
        bestScore = score;
      }
    });
    return best ? { member: best, score: bestScore } : null;
  }

  function playDuel(role) {
    if (!state || state.phase !== "running" || modal !== null) return;
    if (ROLE_ORDER.indexOf(role) < 0) return;
    if (!devMode && state.duelDoneKey === duelWeekKey()) {
      toast("本周已经参加过校际交流赛。", "warn");
      sfx("locked");
      return;
    }
    var c = duelConfig();
    var pick = bestDuelMember(role);
    if (!pick) {
      toast("全员精力不足，交流赛至少需要 " + c.energyCost + " 精力。", "warn");
      sfx("locked");
      return;
    }
    var opp = duelOpponent();
    var mine = pick.score;
    var theirs = opp.scores[role];
    var win = devMode || mine >= theirs;
    var baseMoney = win
      ? Math.round(c.winMoney + c.winMoneyPerWeek * (state.week - 1) + c.winMoneyPerSemester * (state.semester - 1))
      : Math.round(c.loseMoney);
    var baseRep = win ? Math.round(c.winRep + Math.floor((state.semester - 1) / 2)) : Math.round(c.loseRep);
    var baseXp = Math.round(win ? c.winXp : c.loseXp);
    var money = devGain("money", baseMoney);
    var rep = devGain("rep", baseRep);
    var xp = devGain("xp", baseXp);
    state.money += money;
    state.semesterMoneyEarned += money;
    state.totals.moneyEarned += Math.max(0, money);
    if (rep > 0) {
      state.rep += rep;
      state.semesterRep += rep;
    }
    state.totals.duelPlays += 1;
    if (win) {
      state.totals.duelWins += 1;
      state.semesterDuelWins += 1;
    }
    if (devMode) {
      pick.member.energy = 100;
      pick.member.mood = 100;
    } else {
      pick.member.energy = Math.max(0, pick.member.energy - c.energyCost);
      pick.member.mood = Math.max(0, Math.min(100, pick.member.mood + (win ? 4 : -2)));
    }
    awardXp(pick.member, xp);
    if (!devMode) state.duelDoneKey = duelWeekKey();
    addLog("校际交流赛对 " + opp.name + "：" + ROLE_LABEL[role] + " " + mine + " 对 " + theirs +
      (win ? (devMode ? "，开发者模式判定获胜" : "，获胜") : "，落败") + "；经费 +" + fmtMoney(money) +
      (rep > 0 ? "，声望 +" + rep : "") + "，经验 +" + xp);
    var goalHit = checkGoal(true);
    checkAchievements();
    state.lastSeen = Date.now();
    saveState();
    sfx(win ? "view" : "locked");
    render();
    toast((win ? "交流赛获胜！" : "交流赛惜败，下次换个岗位试试") + (goalHit ? " · 学期期望达成" : ""), win ? "good" : "warn");
  }

  function memberRatePerMin(m) {
    if (m.assign === "off" || ROLE_ORDER.indexOf(m.assign) < 0) return 0;
    return memberStat(m, m.assign) * energyFactor(m.energy) * moodFactor(m.mood) *
      effectMultiplier(m.assign) * traitWorkMul(m, m.assign);
  }

  function offlineFactor() {
    var bonus = 0;
    var room = currentRoom();
    if (room.effects && typeof room.effects.offline === "number") bonus += room.effects.offline;
    state.equipment.forEach(function (id) {
      var eq = equipDef(id);
      if (eq && eq.effects && typeof eq.effects.offline === "number") bonus += eq.effects.offline;
    });
    var base = CFG.constants.offlineEfficiency != null ? CFG.constants.offlineEfficiency : 0.65;
    return Math.min(0.8, base + bonus);
  }

  function offlineCapTicks() {
    var base = CFG.constants.offlineCap != null ? CFG.constants.offlineCap : 28800;
    return base + 3600 * (state.legacy.offline || 0);
  }

  function canDeliver(p) {
    if (devMode) return true;
    for (var i = 0; i < ROLE_ORDER.length; i++) {
      var r = ROLE_ORDER[i];
      if ((p.requirements[r] || 0) > state.stock[r] + 1e-7) return false;
    }
    return true;
  }

  function addLog(text) {
    if (!state) return;
    state.log.push({ t: state.clock, text: String(text).slice(0, 180) });
    if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
  }

  function awardXp(m, amount) {
    var gain = Math.max(0, Math.floor(Number(amount) || 0));
    if (!gain) return;
    m.xp += gain;
    var levels = 0;
    while (m.level < 99 && m.xp >= xpNeeded(m.level)) {
      m.xp -= xpNeeded(m.level);
      m.level += 1;
      m.points += 1;
      levels += 1;
    }
    if (m.level >= 99) m.xp = 0;
    if (levels > 0) {
      addLog(memberName(m.id) + " 升到 Lv." + m.level + "，获得 " + levels + " 点技能点");
      if (levels > 1) toast(memberName(m.id) + " 升到 Lv." + m.level + "（+" + levels + " 技能点）", "good");
    }
  }

  /* ---------------------------------------------------------
     模拟
     --------------------------------------------------------- */
  function finishSemester(offline) {
    if (!state || state.phase !== "running") return;
    var points = Math.max(
      1,
      Math.floor(state.semesterRep / 25) +
        Math.floor(state.semesterMoneyEarned / 2500) +
        state.semesterProjects
    );
    var gd = state.goalId ? goalDef(state.goalId) : null;
    state.legacyPoints += points;
    state.pendingSummary = {
      semester: state.semester,
      points: points,
      rep: state.semesterRep,
      moneyEarned: state.semesterMoneyEarned,
      projects: state.semesterProjects,
      unshipped: state.active.length,
      goal: gd ? {
        name: gd.name,
        done: !!state.goalDone,
        progress: goalProgress(gd),
        target: goalTarget(gd)
      } : null,
      offlineNote: ""
    };
    state.phase = "summary";
    state.week = CFG.constants.semesterWeeks;
    state.weekTick = 0;
    state.nextPolicy = state.nextPolicy || state.policy || (CFG.policies[0] && CFG.policies[0].id) || null;
    modal = null;
    activeEvent = null;
    addLog("第 " + state.semester + " 学期结束，获得 " + points + " 传承点");
    if (!offline) sfx("view");
    saveState();
    renderSummary();
    refreshModal();
  }

  function triggerEvent() {
    var week = state.week;
    var pool = CFG.events.filter(function (ev) {
      return (ev.minRep || 0) <= state.rep && (ev.minWeek || 1) <= week;
    });
    if (!pool.length) {
      state.nextEventTick = state.clock + randEventTicks();
      return false;
    }
    var total = 0;
    pool.forEach(function (ev) { total += Math.max(1, ev.weight || 1); });
    var roll = Math.random() * total;
    var picked = pool[0];
    for (var i = 0; i < pool.length; i++) {
      roll -= Math.max(1, pool[i].weight || 1);
      if (roll <= 0) { picked = pool[i]; break; }
    }
    activeEvent = picked;
    modal = "event";
    state.nextEventTick = state.clock + randEventTicks();
    renderEvent();
    refreshModal();
    sfx("hover");
    saveState();
    return true;
  }

  function stepTick(offline, offlineEff) {
    var constants = CFG.constants;
    state.clock += 1;
    state.weekTick += 1;

    var room = currentRoom();
    var cap = room.storageCap;
    var mult = {
      code: effectMultiplier("code"),
      art: effectMultiplier("art"),
      weld: effectMultiplier("weld")
    };
    var chill = chillFactor();

    for (var mi = 0; mi < state.members.length; mi++) {
      var m = state.members[mi];
      if (devMode) {
        m.energy = 100;
        m.mood = 100;
      }
      if (m.assign === "off") {
        if (!devMode) {
          m.energy = Math.min(100, m.energy + 0.25 * chill * traitChillMul(m));
          m.mood = Math.min(100, m.mood + 0.012);
        }
        continue;
      }
      if (ROLE_ORDER.indexOf(m.assign) < 0) {
        m.assign = "off";
        if (!devMode) {
          m.energy = Math.min(100, m.energy + 0.25 * chill * traitChillMul(m));
          m.mood = Math.min(100, m.mood + 0.012);
        }
        continue;
      }
      if (state.stock[m.assign] >= cap - 1e-9) continue;
      var gain = memberStat(m, m.assign) * energyFactor(m.energy) * moodFactor(m.mood) *
        mult[m.assign] * traitWorkMul(m, m.assign) * (offline ? offlineEff : 1) / 60;
      state.stock[m.assign] = Math.min(cap, state.stock[m.assign] + gain);
      if (!devMode) {
        m.energy = Math.max(0, m.energy - 0.03);
        m.mood = Math.max(0, m.mood - 0.006);
      }
    }

    /* 项目期限：超时扣声望并释放委托位 */
    for (var pi = state.active.length - 1; pi >= 0; pi--) {
      var p = state.active[pi];
      if (!devMode && state.clock >= p.deadlineTick) {
        var pdef = projectDef(p.id);
        state.active.splice(pi, 1);
        state.rep = Math.max(0, state.rep - 5);
        state.totals.failed += 1;
        addLog("项目「" + (pdef ? pdef.name : p.id) + "」超时，声望 -5");
        if (!offline) {
          toast("项目超时：" + (pdef ? pdef.name : p.id) + "，声望 -5", "bad");
          sfx("locked");
        }
      }
    }

    /* 周推进 */
    if (state.weekTick >= constants.weekTicks) {
      state.weekTick = 0;
      state.week += 1;
      if (state.week > constants.semesterWeeks) {
        finishSemester(offline);
        return false;
      }
      if (!offline) addLog("进入第 " + state.week + " 周");
    }

    if (!offline && state.clock >= state.nextEventTick) {
      if (triggerEvent()) return false;
    }
    return true;
  }

  function applyEffects(effects) {
    if (!effects || typeof effects !== "object") return;
    var room = currentRoom();
    if (typeof effects.money === "number") {
      var dm = devMode ? (effects.money > 0 ? devGain("money", effects.money) : 0) : effects.money;
      state.money = Math.max(0, state.money + dm);
      if (dm > 0) state.totals.moneyEarned += dm;
    }
    if (typeof effects.rep === "number") {
      var dr = devMode ? (effects.rep > 0 ? devGain("rep", effects.rep) : 0) : effects.rep;
      state.rep = Math.max(0, state.rep + dr);
    }
    ROLE_ORDER.forEach(function (role) {
      if (typeof effects[role] === "number") {
        var dv = devMode ? (effects[role] > 0 ? effects[role] * 5 : 0) : effects[role];
        state.stock[role] = clamp(state.stock[role] + dv, 0, room.storageCap);
      }
    });
    state.members.forEach(function (m) {
      if (devMode) {
        m.energy = 100;
        m.mood = 100;
      } else {
        if (typeof effects.allEnergy === "number") m.energy = clamp(m.energy + effects.allEnergy, 0, 100);
        if (typeof effects.allMood === "number") m.mood = clamp(m.mood + effects.allMood, 0, 100);
      }
      if (typeof effects.allXp === "number") awardXp(m, devGain("xp", effects.allXp));
    });
  }

  function settleOffline(elapsedSec) {
    if (!state || state.phase !== "running") return null;
    var rawSec = Math.max(0, Math.floor(Number(elapsedSec) || 0));
    if (rawSec < 1) { state.lastSeen = Date.now(); return null; }
    var capSec = offlineCapTicks();
    var useSec = Math.min(rawSec, capSec);
    var before = {
      stock: { code: state.stock.code, art: state.stock.art, weld: state.stock.weld },
      failed: state.totals.failed
    };
    var eff = offlineFactor();
    var done = 0;
    for (var i = 0; i < useSec; i++) {
      if (state.phase !== "running") break;
      done++;
      if (!stepTick(true, eff)) break;
    }
    state.lastSeen = Date.now();
    if (state.nextEventTick <= state.clock) state.nextEventTick = state.clock + randEventTicks();

    var gained = {};
    ROLE_ORDER.forEach(function (role) {
      gained[role] = state.stock[role] - before.stock[role];
    });
    var report = {
      rawSec: rawSec,
      useSec: done,
      capSec: capSec,
      capped: rawSec > capSec,
      gained: gained,
      failed: state.totals.failed - before.failed,
      semesterEnded: state.phase === "summary",
      eff: eff
    };
    if (state.phase === "summary" && state.pendingSummary) {
      state.pendingSummary.offlineNote =
        "离线 " + fmtDuration(done) + "，库存新增 代码 " + Math.floor(gained.code) +
        " / 画图 " + Math.floor(gained.art) + " / 焊板 " + Math.floor(gained.weld) +
        (report.failed ? "；超时项目 " + report.failed + " 个" : "") + "。";
      renderSummary();
    }
    return report;
  }

  /* ---------------------------------------------------------
     动作
     --------------------------------------------------------- */
  function spendSkill(id, role) {
    if (ROLE_ORDER.indexOf(role) < 0) return;
    var m = state.members.find(function (x) { return x.id === id; });
    if (!m || m.points <= 0) return;
    m.points -= 1;
    m.bonus[role] = (m.bonus[role] || 0) + 1;
    addLog(memberName(id) + " 完成了" + ROLE_LABEL[role] + "特训");
    state.lastSeen = Date.now();
    saveState();
    sfx("click");
    render();
    toast(memberName(id) + " " + ROLE_LABEL[role] + " +1", "good");
  }

  function recruitMember(id) {
    var def = memberDef(id);
    if (!def || state.members.some(function (m) { return m.id === id; })) return;
    var room = currentRoom();
    if (!devMode && state.members.length >= room.desks) {
      toast("工位已满，先升级活动室。", "warn");
      sfx("locked");
      return;
    }
    if (!devMode && state.rep < (def.repReq || 0)) {
      toast("声望不够，招新需要 " + def.repReq + " 声望。", "warn");
      sfx("locked");
      return;
    }
    if (!devMode && state.money < (def.cost || 0)) {
      toast("经费不够。", "warn");
      sfx("locked");
      return;
    }
    if (!devMode) state.money -= def.cost || 0;
    addMemberToState(state, id);
    addLog("招新：" + def.name + " 加入社团");
    checkAchievements();
    state.lastSeen = Date.now();
    saveState();
    sfx("select");
    render();
    toast(def.name + " 加入了社团。", "good");
  }

  function startProject(id) {
    var def = projectDef(id);
    if (!def) return;
    var completed = state.completedCounts[id] || 0;
    if (!def.repeatable && completed > 0) return;
    if (state.active.some(function (p) { return p.id === id; })) {
      toast("这个项目已经在进行中了。", "warn");
      sfx("locked");
      return;
    }
    if (!devMode && state.rep < (def.repReq || 0)) {
      toast("声望不够，需要 " + def.repReq + " 声望。", "warn");
      sfx("locked");
      return;
    }
    var room = currentRoom();
    if (state.active.length >= room.projectSlots) {
      toast("委托位已满，先交付项目或升级活动室。", "warn");
      sfx("locked");
      return;
    }
    var spec = computeProjectSpec(def, completed, state);
    state.active.push({
      uid: "p" + state.clock + "-" + Math.random().toString(36).slice(2, 7),
      id: id,
      repeatIndex: completed,
      startedAt: state.clock,
      deadlineTick: state.clock + spec.deadline,
      deadlineTicks: spec.deadline,
      requirements: spec.requirements,
      reward: spec.reward
    });
    addLog("接下项目「" + def.name + "」，期限 " + fmtClock(spec.deadline));
    state.lastSeen = Date.now();
    saveState();
    sfx("click");
    render();
    toast("已承接：" + def.name, "good");
  }

  function deliverProject(uid) {
    var idx = -1;
    for (var i = 0; i < state.active.length; i++) {
      if (state.active[i].uid === uid) { idx = i; break; }
    }
    if (idx < 0) return;
    var p = state.active[idx];
    var def = projectDef(p.id);
    if (!canDeliver(p)) {
      toast("库存还不够，再攒一会儿。", "warn");
      sfx("locked");
      return;
    }
    var moneyGain = devGain("money", p.reward.money);
    var repGain = devGain("rep", p.reward.rep);
    var xpGain = devGain("xp", p.reward.xp);
    if (!devMode) {
      ROLE_ORDER.forEach(function (role) {
        state.stock[role] = Math.max(0, state.stock[role] - (p.requirements[role] || 0));
      });
    }
    state.money += moneyGain;
    state.rep += repGain;
    state.semesterMoneyEarned += moneyGain;
    state.semesterRep += repGain;
    state.totals.moneyEarned += Math.max(0, moneyGain);
    state.semesterProjects += 1;
    state.totals.projects += 1;
    state.active.splice(idx, 1);
    state.completedCounts[p.id] = (state.completedCounts[p.id] || 0) + 1;
    if (state.codex.projects.indexOf(p.id) < 0) state.codex.projects.push(p.id);
    state.members.forEach(function (m) { awardXp(m, xpGain); });
    addLog("交付「" + (def ? def.name : p.id) + "」：+" + fmtMoney(moneyGain) +
      "，声望 +" + repGain + "，经验 +" + xpGain);
    var goalHit = checkGoal(true);
    checkAchievements();
    state.lastSeen = Date.now();
    saveState();
    sfx("view");
    render();
    toast("项目交付：" + (def ? def.name : p.id) + "，+" + fmtMoney(moneyGain) +
      (goalHit ? " · 学期期望达成！" : ""), "good");
  }

  function abandonProject(uid) {
    var idx = -1;
    for (var i = 0; i < state.active.length; i++) {
      if (state.active[i].uid === uid) { idx = i; break; }
    }
    if (idx < 0) return;
    var p = state.active[idx];
    var def = projectDef(p.id);
    if (!window.confirm("确定放弃「" + (def ? def.name : p.id) + "」？会扣 3 点声望。")) return;
    state.active.splice(idx, 1);
    state.rep = Math.max(0, state.rep - 3);
    state.totals.failed += 1;
    addLog("放弃项目「" + (def ? def.name : p.id) + "」，声望 -3");
    state.lastSeen = Date.now();
    saveState();
    sfx("back");
    render();
    toast("已放弃项目，声望 -3", "warn");
  }

  function upgradeRoom() {
    var idx = CFG.rooms.findIndex(function (r) { return r.id === state.roomId; });
    var cur = CFG.rooms[idx];
    var next = CFG.rooms[idx + 1];
    if (!cur || !next) return;
    if (!devMode && state.rep < (next.repReq || 0)) {
      toast("声望不够，升级需要 " + next.repReq + " 声望。", "warn");
      sfx("locked");
      return;
    }
    if (!devMode && state.money < (next.cost || 0)) {
      toast("经费不够。", "warn");
      sfx("locked");
      return;
    }
    if (!devMode) state.money -= next.cost || 0;
    state.roomId = next.id;
    addLog("活动室升级为「" + next.name + "」");
    checkAchievements();
    state.lastSeen = Date.now();
    saveState();
    sfx("view");
    render();
    toast("活动室升级：「" + next.name + "」", "good");
  }

  function buyEquipment(id) {
    var def = equipDef(id);
    if (!def || state.equipment.indexOf(id) >= 0) return;
    if (!devMode && state.money < (def.cost || 0)) {
      toast("经费不够。", "warn");
      sfx("locked");
      return;
    }
    if (!devMode) state.money -= def.cost || 0;
    state.equipment.push(id);
    addLog("购买了设备「" + def.name + "」");
    checkAchievements();
    state.lastSeen = Date.now();
    saveState();
    sfx("view");
    render();
    toast("设备到位：" + def.name, "good");
  }

  function buyLegacy(id) {
    var def = legacyDef(id);
    if (!def) return;
    var lv = state.legacy[id] || 0;
    if (lv >= def.maxLv) return;
    var cost = def.costs[lv];
    if (!devMode && state.legacyPoints < cost) {
      toast("传承点不够。", "warn");
      sfx("locked");
      return;
    }
    if (!devMode) state.legacyPoints -= cost;
    state.legacy[id] = lv + 1;
    addLog("传承升级：「" + def.name + "」Lv." + (lv + 1));
    checkAchievements();
    state.lastSeen = Date.now();
    saveState();
    sfx("view");
    render();
    toast("传承升级：" + def.name + " Lv." + (lv + 1), "good");
  }

  function chooseEventOption(index) {
    if (!activeEvent) return;
    var opt = activeEvent.options && activeEvent.options[index];
    if (!opt) return;
    applyEffects(opt.effects);
    state.totals.events += 1;
    addLog("事件「" + activeEvent.title + "」：" + opt.label);
    checkAchievements();
    activeEvent = null;
    modal = null;
    state.nextEventTick = state.clock + randEventTicks();
    state.lastSeen = Date.now();
    saveState();
    refreshModal();
    render();
    sfx("select");
    toast("已选择：" + opt.label + (opt.hint ? "（" + opt.hint + "）" : ""), "info");
  }

  function finishIntro() {
    if (state.phase !== "intro") return;
    state.phase = "running";
    state.nextEventTick = state.clock + randEventTicks();
    state.lastSeen = Date.now();
    modal = null;
    saveState();
    resumeClock();
    refreshModal();
    render();
    sfx("select");
    toast("开学！先给成员分配岗位，再接一个项目。", "good");
  }

  function startNextSemester() {
    if (state.phase !== "summary") return;
    state.semester += 1;
    state.week = 1;
    state.weekTick = 0;
    state.money = 200 + 150 * (state.legacy.startup || 0);
    state.rep = 0;
    state.stock = { code: 0, art: 0, weld: 0 };
    state.active = [];
    state.semesterRep = 0;
    state.semesterMoneyEarned = 0;
    state.semesterProjects = 0;
    state.semesterDuelWins = 0;
    state.goalId = null;
    state.goalDone = false;
    state.duelDoneKey = "";
    state.members.forEach(function (m) {
      m.energy = 100;
      m.mood = devMode ? 100 : 70;
      m.assign = "off";
    });
    state.policy = state.nextPolicy || state.policy || (CFG.policies[0] && CFG.policies[0].id) || null;
    state.nextPolicy = null;
    state.pendingSummary = null;
    state.phase = "running";
    state.nextEventTick = state.clock + randEventTicks();
    state.lastSeen = Date.now();
    modal = null;
    activeEvent = null;
    addLog("第 " + state.semester + " 学期开学，方针：" + (policyName(state.policy) || "未制定"));
    checkAchievements();
    saveState();
    resumeClock();
    refreshModal();
    render();
    sfx("select");
    toast("新学期开始：开局经费 " + fmtMoney(state.money), "good");
  }

  function resetGame() {
    if (!window.confirm("确定重置社团存档？当前进度、图鉴和传承都会清空。")) return;
    try {
      window.localStorage.removeItem(SAVE_KEY);
      window.localStorage.removeItem(BROKEN_KEY);
    } catch (e) { /* 忽略 */ }
    state = freshState();
    modal = null;
    activeEvent = null;
    offlineReport = null;
    speed = 1;
    acc = 0;
    cheatBuffer = "";
    resumeClock();
    updateSpeedButtons();
    refreshModal();
    render();
    toast(devMode ? "存档已重置（开发者模式保持开启，可在顶部横幅关闭）。" : "存档已重置。", "info");
  }

  /* ---------------------------------------------------------
     弹窗 / 提示
     --------------------------------------------------------- */
  function refreshModal() {
    if (!state) return;
    var introOpen = state.phase === "intro";
    var summaryOpen = state.phase === "summary" && state.pendingSummary;
    var eventOpen = !introOpen && !summaryOpen && modal === "event";
    var offlineOpen = !introOpen && !summaryOpen && modal === "offline";
    var helpOpen = !introOpen && !summaryOpen && modal === "help";

    if (dom.intro) dom.intro.hidden = !introOpen;
    if (dom.summary) dom.summary.hidden = !summaryOpen;
    if (dom.event) dom.event.hidden = !eventOpen;
    if (dom.offline) dom.offline.hidden = !offlineOpen;
    if (dom.help) dom.help.hidden = !helpOpen;
    document.body.classList.toggle("club-modal-open", introOpen || summaryOpen || eventOpen || offlineOpen || helpOpen);
  }

  function resumeClock() {
    lastFrame = performance.now();
    acc = 0;
    lastRender = 0;
    lastSave = performance.now();
  }

  function openHelp() {
    if (!state || state.phase !== "running") return;
    modal = "help";
    state.lastSeen = Date.now();
    refreshModal();
  }

  function openOfflineModal(report) {
    offlineReport = report;
    modal = "offline";
    state.lastSeen = Date.now();
    saveState();
    renderOffline(report);
    refreshModal();
    sfx("view");
  }

  function closeModal(kind) {
    if (!state) return;
    if (kind === "intro") {
      finishIntro();
      return;
    }
    if (kind === "offline" || kind === "help") {
      modal = null;
      offlineReport = null;
      state.lastSeen = Date.now();
      saveState();
      resumeClock();
      refreshModal();
      render();
      sfx("click");
    }
  }

  function toast(text, type) {
    if (!dom.toasts) return;
    while (dom.toasts.children.length >= 4) dom.toasts.removeChild(dom.toasts.firstChild);
    var el = document.createElement("div");
    el.className = "club-toast" + (type ? " club-toast--" + type : "");
    el.textContent = text;
    dom.toasts.appendChild(el);
    window.setTimeout(function () {
      el.classList.add("is-leaving");
      window.setTimeout(function () {
        if (el.parentNode) el.parentNode.removeChild(el);
      }, 230);
    }, 2800);
  }

  /* ---------------------------------------------------------
     渲染
     --------------------------------------------------------- */
  function setHTML(el, html, protectFocus) {
    if (!el) return;
    if (protectFocus && el.contains(document.activeElement)) return;
    if (el.__clubHTML === html) return;
    el.__clubHTML = html;
    el.innerHTML = html;
  }

  var lastHud = {};

  function setHudValue(el, key, text) {
    if (!el) return;
    if (lastHud[key] !== undefined && lastHud[key] !== text) {
      el.classList.remove("is-bump");
      void el.offsetWidth;
      el.classList.add("is-bump");
      window.clearTimeout(el.__clubBump);
      el.__clubBump = window.setTimeout(function () { el.classList.remove("is-bump"); }, 420);
    }
    lastHud[key] = text;
    el.textContent = text;
  }

  function renderHud() {
    var room = currentRoom();
    setHudValue(dom.money, "money", fmtMoney(state.money));
    setHudValue(dom.rep, "rep", fmtNum(state.rep));
    setHudValue(dom.legacyPoints, "legacy", fmtNum(state.legacyPoints));
    setHudValue(dom.capLabel, "cap", "上限 " + room.storageCap);
    setHudValue(dom.stockCode, "stockCode", fmtNum(Math.floor(state.stock.code)));
    setHudValue(dom.stockArt, "stockArt", fmtNum(Math.floor(state.stock.art)));
    setHudValue(dom.stockWeld, "stockWeld", fmtNum(Math.floor(state.stock.weld)));
    var weeks = CFG.constants.semesterWeeks;
    var week = Math.min(state.week, weeks);
    if (dom.weekLabel) {
      dom.weekLabel.textContent = "第 " + state.semester + " 学期 · 第 " + week + " / " + weeks + " 周";
    }
    if (dom.weekBar) {
      var ratio = state.phase === "summary" ? 1 :
        Math.min(1, ((week - 1) + state.weekTick / CFG.constants.weekTicks) / weeks);
      dom.weekBar.style.width = (ratio * 100).toFixed(1) + "%";
    }
    if (dom.policyLabel) {
      dom.policyLabel.textContent = "方针：" + (policyName(state.policy) || "未制定");
    }
    if (dom.titleChip) {
      dom.titleChip.textContent = "称号 · " + currentTitle();
    }
  }

  function renderMembers() {
    var room = currentRoom();
    if (dom.seatInfo) dom.seatInfo.textContent = "座位 " + state.members.length + " / " + room.desks;
    var html = state.members.map(function (m) {
      var def = memberDef(m.id) || { name: m.id, stats: {}, accent: "#2563eb" };
      var assign = ASSIGNMENTS.indexOf(m.assign) >= 0 ? m.assign : "off";
      var trait = memberTrait(m);
      var traitHtml = trait ? '<span class="club-tag club-tag--blue" title="' + esc(trait.desc || "") + '">' +
        esc(trait.name || "特长") + "</span>" : "";
      var statHtml = ROLE_ORDER.map(function (r) {
        return ROLE_LABEL[r] + " <b>" + fmtNum(memberStat(m, r)) + "</b>";
      }).join(" · ");
      var status;
      if (assign === "off") {
        status = "摸鱼中 · 精力恢复 " + (15 * chillFactor() * traitChillMul(m)).toFixed(1) + "/分";
      } else if (state.stock[assign] >= room.storageCap - 1e-6) {
        status = ROLE_LABEL[assign] + "库存已满 · 暂停产出";
      } else {
        status = ROLE_LABEL[assign] + "约 " + memberRatePerMin(m).toFixed(1) + "/分";
      }
      var options = [["off", "摸鱼（恢复）"], ["code", "产出代码"], ["art", "产出画图"], ["weld", "产出焊板"]]
        .map(function (pair) {
          return '<option value="' + pair[0] + '"' + (assign === pair[0] ? " selected" : "") + ">" + pair[1] + "</option>";
        }).join("");
      var skillHtml = m.points > 0 ? (
        '<span class="club-member__skills">技能点 ' + m.points + "：" +
        ROLE_ORDER.map(function (r) {
          return '<button type="button" data-skill="' + esc(m.id) + ":" + r + '">' + ROLE_LABEL[r] + "+1</button>";
        }).join("") + "</span>"
      ) : '<span class="club-tag">技能点 0</span>';
      var energy = Math.round(m.energy);
      var mood = Math.round(m.mood);
      var need = xpNeeded(m.level);
      return '<article class="club-member" data-member="' + esc(m.id) + '">' +
        '<div class="club-member__top">' +
          '<div class="club-member__who">' +
            '<span class="club-member__avatar">' + avatarSvg(def, m.mood) + "</span>" +
            '<span class="club-member__dot" style="background:' + safeColor(def.accent) + '"></span>' +
            '<span class="club-member__name" title="' + esc(def.quote || "") + '">' + esc(def.name) + "</span>" +
            traitHtml +
            '<span class="club-tag" title="经验 ' + m.xp + " / " + need + '">Lv.' + m.level + "</span>" +
            '<span class="club-tag' + (m.points > 0 ? " club-tag--gold" : "") + '">技能点 ' + m.points + "</span>" +
          "</div>" +
          '<label class="club-member__assign">岗位 ' +
            '<select data-assign="' + esc(m.id) + '" aria-label="' + esc(def.name) + ' 的岗位">' + options + "</select>" +
          "</label>" +
        "</div>" +
        '<div class="club-member__meters">' +
          '<div class="club-meter">' +
            '<div class="club-meter__head"><span>精力</span><b>' + energy + "</b></div>" +
            '<div class="club-meter__track"><i class="club-meter__fill club-meter__fill--energy' + (energy < 30 ? " club-meter__fill--low" : "") + '" style="width:' + clamp(energy, 0, 100) + '%"></i></div>' +
          "</div>" +
          '<div class="club-meter">' +
            '<div class="club-meter__head"><span>心情</span><b>' + mood + "</b></div>" +
            '<div class="club-meter__track"><i class="club-meter__fill club-meter__fill--mood' + (mood < 30 ? " club-meter__fill--low" : "") + '" style="width:' + clamp(mood, 0, 100) + '%"></i></div>' +
          "</div>" +
        "</div>" +
        '<div class="club-member__bottom">' +
          '<span class="club-member__stats">' + statHtml + ' <span class="club-member__rate">· ' + esc(status) + "</span></span>" +
          skillHtml +
        "</div>" +
      "</article>";
    }).join("");
    setHTML(dom.membersList, html || '<div class="club-empty">没有成员。重置存档或刷新页面。</div>', true);
  }

  function renderRecruits() {
    var room = currentRoom();
    var recruits = CFG.members.filter(function (def) {
      return !state.members.some(function (m) { return m.id === def.id; });
    });
    if (!recruits.length) {
      setHTML(dom.recruits, '<div class="club-empty">所有成员都已加入社团。</div>');
      return;
    }
    var html = recruits.map(function (def) {
      var seatOk = devMode || state.members.length < room.desks;
      var repOk = devMode || state.rep >= (def.repReq || 0);
      var moneyOk = devMode || state.money >= (def.cost || 0);
      var reason = !seatOk ? "工位已满" : !repOk ? "声望不足" : !moneyOk ? "经费不足" : "";
      var disabled = !!reason;
      var stats = ROLE_ORDER.map(function (r) {
        return ROLE_LABEL[r] + " " + fmtNum(def.stats ? def.stats[r] || 0 : 0);
      }).join(" · ");
      return '<div class="club-recruit-row">' +
        '<span class="club-recruit-row__avatar">' + avatarSvg(def) + "</span>" +
        '<div class="club-recruit-row__info">' +
          '<div class="club-recruit-row__name">' + esc(def.name) +
            '<span class="club-tag">' + (def.kind === "mascot" ? "吉祥物" : "成员") + "</span>" +
            (def.trait && def.trait.name ? '<span class="club-tag club-tag--blue" title="' + esc(def.trait.desc || "") + '">' +
              esc(def.trait.name) + "</span>" : "") +
          "</div>" +
          '<span class="club-recruit-row__stats">' + stats +
            " · " + (devMode ? "开发者免费" : fmtMoney(def.cost || 0)) + " · 声望 " + fmtNum(def.repReq || 0) +
            (reason ? " · " + reason : "") + "</span>" +
          (def.quote ? '<span class="club-recruit-row__quote">“' + esc(def.quote) + '”</span>' : "") +
        "</div>" +
        '<button type="button" class="club-small-btn" data-recruit="' + esc(def.id) + '"' +
          (disabled ? ' disabled title="' + esc(reason) + '"' : "") + ">招新</button>" +
      "</div>";
    }).join("");
    setHTML(dom.recruits, html);
  }

  function requirementHtml(requirements) {
    var parts = [];
    ROLE_ORDER.forEach(function (role) {
      var need = requirements[role] || 0;
      if (!need) return;
      var have = state.stock[role];
      var ok = devMode || have + 1e-7 >= need;
      parts.push('<span class="club-req ' + (ok ? "club-req--ok" : "club-req--no") + '">' +
        "<b>" + ROLE_LABEL[role] + "</b> " + fmtNum(Math.floor(have)) + " / " + fmtNum(need) +
        '<span class="club-req__stock">' + (devMode ? "DEV 免库存" : ok ? "✓ 足够" : "待凑") + "</span></span>");
    });
    if (!parts.length) parts.push('<span class="club-req club-req--ok">无需资源</span>');
    return parts.join("");
  }

  function renderActive() {
    var room = currentRoom();
    if (dom.slotInfo) dom.slotInfo.textContent = "委托 " + state.active.length + " / " + room.projectSlots;
    if (!state.active.length) {
      setHTML(dom.activeProjects, '<div class="club-empty">还没有进行中的项目。在下面的「项目委托」里接一个吧。</div>');
      return;
    }
    var list = state.active.slice().sort(function (a, b) { return a.deadlineTick - b.deadlineTick; });
    var html = list.map(function (p) {
      var def = projectDef(p.id) || { name: p.id, source: "" };
      var remaining = Math.max(0, p.deadlineTick - state.clock);
      var urgent = !devMode && remaining <= 180;
      var ok = canDeliver(p);
      var reward = {
        money: devGain("money", p.reward.money),
        rep: devGain("rep", p.reward.rep),
        xp: devGain("xp", p.reward.xp)
      };
      return '<article class="club-project" data-uid="' + esc(p.uid) + '">' +
        '<div class="club-project__head">' +
          "<h3>" + esc(def.name) +
            (def.source ? '<span class="club-project__source">' + esc(def.source) + "</span>" : "") + "</h3>" +
          '<span class="club-project__deadline' + (urgent ? " is-urgent" : "") + '">' +
            (devMode ? "开发者模式 · 不限时" : "剩余 " + fmtClock(remaining)) + "</span>" +
        "</div>" +
        (def.desc ? '<p class="club-project__desc">' + esc(def.desc) + "</p>" : "") +
        '<div class="club-req-list">' + requirementHtml(p.requirements) + "</div>" +
        '<div class="club-project__foot">' +
          '<span class="club-rewards"><b>' + fmtMoney(reward.money) + "</b>" +
            "<span>声望 +" + fmtNum(reward.rep) + "</span>" +
            "<span>经验 +" + fmtNum(reward.xp) + "</span></span>" +
          '<span class="club-project__actions">' +
            '<button type="button" class="club-small-btn club-small-btn--primary" data-deliver="' + esc(p.uid) + '"' +
              (ok ? "" : " disabled") + ">" + (ok ? "交付项目" : "库存不足") + "</button>" +
            '<button type="button" class="club-small-btn club-small-btn--danger" data-abandon="' + esc(p.uid) + '">放弃</button>' +
          "</span>" +
        "</div>" +
      "</article>";
    }).join("");
    setHTML(dom.activeProjects, html);
  }

  function renderCatalog() {
    var room = currentRoom();
    var slotsFull = state.active.length >= room.projectSlots;
    var list = CFG.projects.filter(function (def) {
      return def.repeatable || !((state.completedCounts[def.id] || 0) > 0);
    });
    if (!list.length) {
      setHTML(dom.catalog, '<div class="club-empty">所有项目都已完成。</div>');
      return;
    }
    var html = list.map(function (def) {
      var completed = state.completedCounts[def.id] || 0;
      var spec = computeProjectSpec(def, completed, state);
      var active = state.active.some(function (p) { return p.id === def.id; });
      var repReq = def.repReq || 0;
      var locked = !devMode && state.rep < repReq;
      var reason = active ? "进行中" : locked ? "声望不足" : slotsFull ? "委托位已满" : "";
      var label = active ? "进行中" : locked ? "声望不足" : slotsFull ? "委托位已满" : "承接";
      var repeatTag = def.repeatable && completed > 0 ? " · 第 " + (completed + 1) + " 次" : "";
      var rewardMoney = devGain("money", spec.reward.money);
      var rewardRep = devGain("rep", spec.reward.rep);
      var rewardXp = devGain("xp", spec.reward.xp);
      return '<article class="club-catalog-item">' +
        '<div class="club-catalog-item__head">' +
          "<h3>" + esc(def.name) + repeatTag + "</h3>" +
          '<span class="club-catalog-item__tag">' + esc(def.source || "站内事务") + "</span>" +
        "</div>" +
        (def.desc ? '<p class="club-catalog-item__desc">' + esc(def.desc) + "</p>" : "") +
        '<div class="club-req-list">' + requirementHtml(spec.requirements) + "</div>" +
        '<div class="club-catalog-item__foot">' +
          '<span class="club-catalog-item__meta">' +
            "<b>" + fmtMoney(rewardMoney) + "</b> · 声望 +" + fmtNum(rewardRep) +
            " · 经验 +" + fmtNum(rewardXp) + "<br>" + (devMode ? "开发者模式 · 不限时" : "工期 " + fmtClock(spec.deadline)) +
            (repReq > 0 ? ' · <span class="' + (locked ? "club-catalog-item__need" : "") + '">需要声望 ' + fmtNum(repReq) + "</span>" : "") +
          "</span>" +
          '<button type="button" class="club-small-btn" data-start="' + esc(def.id) + '"' +
            (reason ? ' disabled title="' + esc(reason) + '"' : "") + ">" + label + "</button>" +
        "</div>" +
      "</article>";
    }).join("");
    setHTML(dom.catalog, html);
  }

  function renderRoom() {
    var idx = CFG.rooms.findIndex(function (r) { return r.id === state.roomId; });
    var room = CFG.rooms[idx] || CFG.rooms[0];
    var next = CFG.rooms[idx + 1];
    if (dom.roomLevel) dom.roomLevel.textContent = "Lv." + (idx + 1);
    var html = roomScene(room) + '<div class="club-room-name">' + esc(room.name) +
      '<span class="club-room-badge">' + esc(effectSummary(room.effects)) + "</span></div>" +
      '<p class="club-room-desc">' + esc(room.desc || "") + "</p>" +
      '<div class="club-room-stats">' +
        "<span>工位 " + room.desks + "</span>" +
        "<span>委托位 " + room.projectSlots + "</span>" +
        "<span>库存上限 " + room.storageCap + "</span>" +
        "<span>" + esc(effectSummary(room.effects)) + "</span>" +
      "</div>";
    if (next) {
      var repOk = devMode || state.rep >= (next.repReq || 0);
      var moneyOk = devMode || state.money >= (next.cost || 0);
      var can = repOk && moneyOk;
      var reason = !repOk ? "声望不足" : !moneyOk ? "经费不足" : "";
      html += '<div class="club-room-next">' +
        "<p><b>下一级：" + esc(next.name) + "</b> · " + esc(next.desc || "") + "<br>" +
          "工位 " + next.desks + " · 委托位 " + next.projectSlots + " · 库存上限 " + next.storageCap +
          " · " + esc(effectSummary(next.effects)) + "</p>" +
        '<div class="club-room-next__row">' +
          '<span class="club-room-next__cost">' + (devMode ? "开发者免费" : fmtMoney(next.cost || 0)) +
            " · 声望 " + fmtNum(next.repReq || 0) +
            (reason ? "（" + reason + "）" : "") + "</span>" +
          '<button type="button" class="club-small-btn" data-room-upgrade' +
            (can ? "" : ' disabled title="' + esc(reason) + '"') + ">升级</button>" +
        "</div>" +
      "</div>";
    } else {
      html += '<p class="club-card__hint">已经是最高级活动室。</p>';
    }
    setHTML(dom.roomBody, html);
  }

  function renderEquipment() {
    var html = CFG.equipment.map(function (eq) {
      var owned = state.equipment.indexOf(eq.id) >= 0;
      var can = devMode || state.money >= (eq.cost || 0);
      var label = owned ? "已拥有" : can ? (devMode ? "开发者免费领取" : "购买 " + fmtMoney(eq.cost || 0)) : "经费不足";
      return '<div class="club-equip' + (owned ? " club-equip--owned" : "") + '">' +
        '<div class="club-equip__info">' +
          '<div class="club-equip__name">' + esc(eq.name) +
            '<span class="club-tag">' + (owned ? "已拥有" : fmtMoney(eq.cost || 0)) + "</span></div>" +
          '<p class="club-equip__desc">' + esc(eq.desc || "") + " · " + esc(effectSummary(eq.effects)) + "</p>" +
        "</div>" +
        '<button type="button" class="club-small-btn" data-buy-equipment="' + esc(eq.id) + '"' +
          (owned || !can ? " disabled" : "") + ">" + label + "</button>" +
      "</div>";
    }).join("");
    setHTML(dom.equipmentList, html);
  }

  function renderLegacy() {
    var html = CFG.legacyShop.map(function (item) {
      var lv = state.legacy[item.id] || 0;
      var maxed = lv >= item.maxLv;
      var cost = maxed ? 0 : item.costs[lv];
      var can = !maxed && (devMode || state.legacyPoints >= cost);
      var label = maxed ? "已满级" : can ? (devMode ? "开发者免费升级" : "升级（" + cost + " 点）") : "需要 " + cost + " 点";
      return '<div class="club-legacy-row">' +
        '<div class="club-legacy-row__info">' +
          '<div class="club-legacy-row__name">' + esc(item.name) +
            '<span class="club-tag' + (lv > 0 ? " club-tag--gold" : "") + '">Lv.' + lv + " / " + item.maxLv + "</span></div>" +
          '<p class="club-legacy-row__desc">' + esc(item.desc || "") + " · 每级 " + esc(effectSummary(item.perLv)) + "</p>" +
        "</div>" +
        '<button type="button" class="club-small-btn" data-legacy-buy="' + esc(item.id) + '"' +
          (maxed || !can ? " disabled" : "") + ">" + label + "</button>" +
      "</div>";
    }).join("");
    setHTML(dom.legacyList, html);
  }

  function renderCodex() {
    if (dom.codexSummary) {
      dom.codexSummary.textContent = state.codex.projects.length + " / " + CFG.projects.length;
    }
    var projectChips = CFG.projects.map(function (p) {
      var done = state.codex.projects.indexOf(p.id) >= 0;
      return '<span class="club-codex-chip ' + (done ? "club-codex-chip--done" : "club-codex-chip--todo") + '">' +
        esc(p.name) + (done ? " ✓" : "") + "</span>";
    }).join("");
    var memberChips = CFG.members.map(function (m) {
      var got = state.codex.members.indexOf(m.id) >= 0;
      return '<span class="club-codex-chip ' + (got ? "club-codex-chip--done" : "club-codex-chip--todo") + '">' +
        esc(m.name) + (got ? " ✓" : "") + "</span>";
    }).join("");
    var achs = Array.isArray(CFG.achievements) ? CFG.achievements : [];
    var unlockedCount = achs.filter(function (a) { return state.achievements.indexOf(a.id) >= 0; }).length;
    var achChips = achs.map(function (a) {
      var got = state.achievements.indexOf(a.id) >= 0;
      return '<span class="club-ach' + (got ? " club-ach--done" : "") + '" title="' + esc(a.desc || "") + '">' +
        (got ? "★ " : "☆ ") + esc(a.name) + (got && a.title ? " · " + esc(a.title) : "") + "</span>";
    }).join("");
    var ending = null;
    achs.forEach(function (a) {
      if (a.ending && state.achievements.indexOf(a.id) >= 0) ending = a;
    });
    setHTML(dom.codexList,
      '<div class="club-codex-chips">' + projectChips + "</div>" +
      '<p class="club-card__hint" style="margin:12px 0 6px">成员图鉴</p>' +
      '<div class="club-codex-chips">' + memberChips + "</div>" +
      '<p class="club-card__hint club-ach-head">成就 ' + unlockedCount + " / " + achs.length +
        " · 当前称号 <b>" + esc(currentTitle()) + "</b></p>" +
      '<div class="club-codex-chips club-ach-list">' +
        (achChips || '<span class="club-codex-chip club-codex-chip--todo">暂无成就</span>') + "</div>" +
      (ending ? '<p class="club-ending">达成结局「' + esc(ending.ending) + "」：" + esc(ending.desc || "") + "</p>" : ""));
  }

  function renderLog() {
    if (!state.log.length) {
      setHTML(dom.logList, "<li><span>还没有动态。</span></li>");
      return;
    }
    var html = state.log.slice(-10).reverse().map(function (entry) {
      return "<li><time>" + fmtClock(entry.t) + "</time><span>" + esc(entry.text) + "</span></li>";
    }).join("");
    setHTML(dom.logList, html);
  }

  function renderEvent() {
    if (!activeEvent) return;
    if (dom.eventTitle) dom.eventTitle.textContent = activeEvent.title;
    if (dom.eventBody) dom.eventBody.textContent = activeEvent.body;
    if (dom.eventOptions) {
      dom.eventOptions.innerHTML = (activeEvent.options || []).map(function (opt, i) {
        return '<button type="button" class="club-event-option" data-event-option="' + i + '">' +
          "<b>" + esc(opt.label) + "</b>" + (opt.hint ? "<span>" + esc(opt.hint) + "</span>" : "") +
        "</button>";
      }).join("");
    }
  }

  function renderGoal() {
    if (!dom.goalBody) return;
    var def = state.goalId ? goalDef(state.goalId) : null;
    if (!def) {
      if (dom.goalMeta) dom.goalMeta.textContent = CFG.goals.length + " 选一";
      var picks = CFG.goals.map(function (g) {
        var target = goalTarget(g);
        var desc = String(g.desc || "").replace("{target}", goalValueText(g, target));
        return '<button type="button" class="club-goal-pick" data-goal-pick="' + esc(g.id) + '">' +
          "<b>" + esc(g.name) + "</b>" +
          "<span>" + esc(desc) + "</span>" +
          "<small>" + esc(goalRewardText(g)) + "</small>" +
        "</button>";
      }).join("");
      setHTML(dom.goalBody,
        '<p class="club-card__hint">为本学期定一个期望，达成后立即领取奖励。</p>' +
        '<div class="club-goal-list">' + picks + "</div>");
      return;
    }
    var target = goalTarget(def);
    var progress = Math.min(target, goalProgress(def));
    var pct = target > 0 ? Math.round(progress / target * 100) : 0;
    if (dom.goalMeta) dom.goalMeta.textContent = state.goalDone ? "已达成" : "进行中";
    setHTML(dom.goalBody,
      '<div class="club-goal-active' + (state.goalDone ? " is-done" : "") + '">' +
        '<div class="club-goal-head"><b>' + esc(def.name) + "</b>" +
          "<span>" + esc(goalValueText(def, progress)) + " / " + esc(goalValueText(def, target)) + "</span></div>" +
        '<p class="club-goal-desc">' + esc(goalDesc(def)) + "</p>" +
        '<div class="club-goal-bar"><i style="width:' + pct + '%"></i></div>' +
        '<p class="club-goal-reward">' + (state.goalDone ? "奖励已领取：" : "奖励：") + esc(goalRewardText(def)) + "</p>" +
      "</div>");
  }

  function renderDuel() {
    if (!dom.duelBody) return;
    var c = duelConfig();
    var opp = duelOpponent();
    var done = !devMode && state.duelDoneKey === duelWeekKey();
    if (dom.duelMeta) dom.duelMeta.textContent = devMode ? "开发者模式 · 无限挑战" : done ? "本周已完成" : "本周可挑战 1 次";
    var html = '<p class="club-card__hint">每周挑战一次外校对手。选择岗位，用当前最合适的成员比拼；消耗 ' +
      fmtNum(c.energyCost) + " 精力，获胜拿经费、声望和经验。</p>" +
      '<div class="club-duel__opp"><span>本周对手</span><b>' + esc(opp.name) + "</b></div>";
    ROLE_ORDER.forEach(function (role) {
      var pick = bestDuelMember(role);
      var their = opp.scores[role];
      var mine = pick ? pick.score : null;
      var can = !done && !!pick;
      var label = done ? "已出战" : pick ? (devMode ? "必胜出战" : "出战") : "精力不足";
      var mark = pick ? ((devMode || mine >= their) ? " club-duel__score--win" : " club-duel__score--lose") : "";
      html += '<div class="club-duel__row">' +
        '<div class="club-duel__role"><b>' + ROLE_LABEL[role] + "</b>" +
          '<span class="club-duel__score' + mark + '">我方 ' + (pick ? mine : "—") + " · 对方 " + their +
            (devMode ? " · DEV 必胜" : "") + "</span></div>" +
        '<button type="button" class="club-small-btn club-small-btn--primary" data-duel-role="' + role + '"' +
          (can ? "" : " disabled") + ">" + label + "</button>" +
      "</div>";
    });
    setHTML(dom.duelBody, html);
  }

  function renderSummary() {
    if (!state || !state.pendingSummary) return;
    var ps = state.pendingSummary;
    var opening = 200 + 150 * (state.legacy.startup || 0);
    var body =
      '<div class="club-summary-grid">' +
        '<div class="club-summary-item"><span>本学期交付</span><b>' + fmtNum(ps.projects) + "</b></div>" +
        '<div class="club-summary-item"><span>声望收入</span><b>' + fmtNum(ps.rep) + "</b></div>" +
        '<div class="club-summary-item"><span>经费收入</span><b>' + fmtMoney(ps.moneyEarned) + "</b></div>" +
        '<div class="club-summary-item club-summary-item--gold"><span>获得传承点</span><b>+' + fmtNum(ps.points) + "</b></div>" +
      "</div>" +
      (ps.goal ? '<p class="club-summary-text">本学期期望「' + esc(ps.goal.name) + "」：" +
        (ps.goal.done ? "已达成 ✓" : "未完成（" + fmtNum(ps.goal.progress) + " / " + fmtNum(ps.goal.target) + "）") + "</p>" : "") +
      '<p class="club-summary-text">第 ' + ps.semester + " 学期结束。" +
        (ps.unshipped ? "有 " + ps.unshipped + " 个在途项目尚未交付，将随换届清空。" : "所有在途项目都已处理完。") +
        (ps.offlineNote ? " " + esc(ps.offlineNote) : "") + "</p>" +
      '<p class="club-summary-text">换届后经费、声望、库存与在途项目清空；新学期开局经费 <b>' + fmtMoney(opening) +
        "</b>。成员等级、技能点、设备、活动室、图鉴与传承保留。</p>";
    setHTML(dom.summaryBody, body);
    var policies = CFG.policies.map(function (p) {
      return '<button type="button" class="club-policy' + (state.nextPolicy === p.id ? " is-active" : "") +
        '" data-policy="' + esc(p.id) + '">' +
        "<b>" + esc(p.name) + "</b><span>" + esc(p.desc) + "</span></button>";
    }).join("");
    setHTML(dom.summaryPolicies, policies);
  }

  function renderOffline(report) {
    if (!report || !dom.offlineBody) return;
    var gainedText = "代码 +" + fmtNum(Math.floor(report.gained.code)) +
      " · 画图 +" + fmtNum(Math.floor(report.gained.art)) +
      " · 焊板 +" + fmtNum(Math.floor(report.gained.weld));
    var head = report.capped
      ? "你离开了 " + fmtDuration(report.rawSec) + "，按离线上限结算了 " + fmtDuration(report.useSec) +
        "（上限 " + fmtDuration(report.capSec) + "，效率 " + Math.round(report.eff * 100) + "%）。"
      : "你离开了 " + fmtDuration(report.rawSec) + "，按离线效率 " + Math.round(report.eff * 100) + "% 结算了 " +
        fmtDuration(report.useSec) + "。";
    var html = "<p>" + head + "</p>" +
      '<p><b>库存新增：</b>' + gainedText + "</p>" +
      (report.failed ? '<p style="color:var(--red)">期间有 ' + report.failed + " 个项目超时，已扣声望。</p>" : "") +
      '<p class="club-modal__note">离线期间不触发随机事件，项目仍需要你回来手动交付。项目倒计时和学期进度已按离线时间推进。</p>';
    dom.offlineBody.innerHTML = html;
  }

  function render() {
    if (!state || !CFG) return;
    needsRender = false;
    updateDevBanner();
    renderHud();
    renderGoal();
    renderDuel();
    renderMembers();
    renderRecruits();
    renderActive();
    renderCatalog();
    renderRoom();
    renderEquipment();
    renderLegacy();
    renderCodex();
    renderLog();
    if (state.phase === "summary") renderSummary();
    syncModalVisuals();
  }

  function syncModalVisuals() {
    /* 速度按钮状态在 updateSpeedButtons 里更新，这里只处理滚动锁 */
    if (!state) return;
    var anyOpen = state.phase === "intro" || (state.phase === "summary" && !!state.pendingSummary) ||
      modal === "event" || modal === "offline" || modal === "help";
    document.body.classList.toggle("club-modal-open", anyOpen);
  }

  /* ---------------------------------------------------------
     主循环
     --------------------------------------------------------- */
  function frame(now) {
    window.requestAnimationFrame(frame);
    if (!state) return;
    var dt = Math.min(200, Math.max(0, now - lastFrame));
    lastFrame = now;

    if (state.phase === "running" && modal === null) {
      acc += dt * speed;
      var steps = 0;
      while (acc >= 1000 && steps < 96) {
        acc -= 1000;
        steps += 1;
        var keep = stepTick(false, 1);
        if (!keep || modal !== null) break;
      }
      if (steps > 0) needsRender = true;
      if (acc > 5000) acc = 0;
      if (now - lastSave > 5000) {
        saveState();
        lastSave = now;
      }
    } else {
      acc = 0;
    }

    if (needsRender && !interacting && now - lastRender > 250) {
      render();
      lastRender = now;
    }
  }

  function updateSpeedButtons() {
    var buttons = document.querySelectorAll("[data-speed]");
    for (var i = 0; i < buttons.length; i++) {
      var b = buttons[i];
      var v = Number(b.getAttribute("data-speed")) || 1;
      var on = v === speed;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-pressed", on ? "true" : "false");
    }
  }

  /* ---------------------------------------------------------
     离线 / 可见性
     --------------------------------------------------------- */
  function handleOfflineOnLoad() {
    if (!state || state.phase !== "running") {
      refreshModal();
      return;
    }
    var now = Date.now();
    var elapsed = Math.floor((now - state.lastSeen) / 1000);
    if (elapsed < 2) {
      state.lastSeen = now;
      refreshModal();
      render();
      return;
    }
    var report = settleOffline(elapsed);
    if (!report) {
      refreshModal();
      render();
      return;
    }
    if (state.phase === "summary") {
      saveState();
      renderSummary();
      refreshModal();
      render();
      return;
    }
    if (elapsed >= 15 && report.useSec >= 5) {
      openOfflineModal(report);
    } else {
      saveState();
      refreshModal();
      render();
    }
  }

  function onVisibilityChange() {
    if (!state) return;
    if (document.hidden) {
      if (state.phase === "running" && modal === null) {
        lastHidden = Date.now();
        state.lastSeen = lastHidden;
        saveState(true);
      } else {
        lastHidden = 0;
      }
      return;
    }
    if (!lastHidden) return;
    var elapsed = Math.floor((Date.now() - lastHidden) / 1000);
    lastHidden = 0;
    if (state.phase !== "running" || modal !== null) {
      resumeClock();
      return;
    }
    if (elapsed >= 2) {
      var report = settleOffline(elapsed);
      if (report) {
        if (state.phase === "summary") {
          saveState();
          renderSummary();
          refreshModal();
          render();
        } else if (elapsed >= 15 && report.useSec >= 5) {
          openOfflineModal(report);
          render();
        } else {
          saveState();
          render();
        }
      }
    }
    resumeClock();
  }

  function onPageHide() {
    if (!state) return;
    if (document.hidden && lastHidden) {
      state.lastSeen = lastHidden;
      saveState(true);
    } else if (state.phase === "running" && modal === null) {
      saveState();
    }
  }

  /* ---------------------------------------------------------
     事件
     --------------------------------------------------------- */
  function onClick(event) {
    var target = event.target instanceof Element ? event.target : null;
    if (!target) return;

    if (target.closest("[data-save-export]")) {
      if (window.HNYZ_SAVE) {
        var saveCount = window.HNYZ_SAVE.download();
        var saveStatus = document.querySelector("[data-save-status]");
        if (saveStatus) saveStatus.textContent = "已导出 " + saveCount + " 个游戏的存档";
      }
      return;
    }
    if (target.closest("[data-save-import]")) {
      if (window.HNYZ_SAVE) window.HNYZ_SAVE.pickAndImport(document.querySelector("[data-save-status]"));
      return;
    }
    if (target.closest("#club-reload")) {
      window.location.reload();
      return;
    }

    var speedBtn = target.closest("[data-speed]");
    if (speedBtn) {
      var v = Number(speedBtn.getAttribute("data-speed")) || 1;
      if (v > 0) {
        speed = v;
        acc = 0;
        updateSpeedButtons();
        sfx("click");
      }
      return;
    }

    if (target.closest("[data-sound-toggle]")) return;

    var helpBtn = target.closest("[data-open-help]");
    if (helpBtn) {
      openHelp();
      sfx("click");
      return;
    }

    if (target.closest("[data-dev-off]")) {
      setDevMode(false);
      return;
    }

    if (target.closest("[data-dev-grant]")) {
      if (!devMode) setDevMode(true, true);
      devGrant();
      return;
    }

    var closeBtn = target.closest("[data-modal-close]");
    if (closeBtn) {
      closeModal(closeBtn.getAttribute("data-modal-close"));
      return;
    }

    if (target.closest("[data-summary-next]")) {
      startNextSemester();
      return;
    }

    var policyBtn = target.closest("[data-policy]");
    if (policyBtn && state && state.phase === "summary") {
      var pid = policyBtn.getAttribute("data-policy");
      if (policyDef(pid)) {
        state.nextPolicy = pid;
        saveState();
        renderSummary();
        sfx("click");
      }
      return;
    }

    var eventBtn = target.closest("[data-event-option]");
    if (eventBtn) {
      chooseEventOption(Number(eventBtn.getAttribute("data-event-option")));
      return;
    }

    if (!state || state.phase === "intro" || state.phase === "summary") return;

    var goalBtn = target.closest("[data-goal-pick]");
    if (goalBtn) {
      chooseGoal(goalBtn.getAttribute("data-goal-pick"));
      return;
    }

    var duelBtn = target.closest("[data-duel-role]");
    if (duelBtn) {
      playDuel(duelBtn.getAttribute("data-duel-role"));
      return;
    }

    var skillBtn = target.closest("[data-skill]");
    if (skillBtn) {
      var bits = String(skillBtn.getAttribute("data-skill") || "").split(":");
      if (bits.length === 2) spendSkill(bits[0], bits[1]);
      return;
    }

    var recruitBtn = target.closest("[data-recruit]");
    if (recruitBtn) {
      recruitMember(recruitBtn.getAttribute("data-recruit"));
      return;
    }

    var startBtn = target.closest("[data-start]");
    if (startBtn) {
      startProject(startBtn.getAttribute("data-start"));
      return;
    }

    var deliverBtn = target.closest("[data-deliver]");
    if (deliverBtn) {
      deliverProject(deliverBtn.getAttribute("data-deliver"));
      return;
    }

    var abandonBtn = target.closest("[data-abandon]");
    if (abandonBtn) {
      abandonProject(abandonBtn.getAttribute("data-abandon"));
      return;
    }

    if (target.closest("[data-room-upgrade]")) {
      upgradeRoom();
      return;
    }

    var equipBtn = target.closest("[data-buy-equipment]");
    if (equipBtn) {
      buyEquipment(equipBtn.getAttribute("data-buy-equipment"));
      return;
    }

    var legacyBtn = target.closest("[data-legacy-buy]");
    if (legacyBtn) {
      buyLegacy(legacyBtn.getAttribute("data-legacy-buy"));
      return;
    }

    if (target.closest("[data-reset]")) {
      resetGame();
    }
  }

  function onChange(event) {
    var target = event.target;
    if (!target || !target.matches || !target.matches("select[data-assign]")) return;
    if (!state || state.phase !== "running") return;
    var id = target.getAttribute("data-assign");
    var m = state.members.find(function (x) { return x.id === id; });
    if (!m) return;
    var val = target.value;
    m.assign = ASSIGNMENTS.indexOf(val) >= 0 ? val : "off";
    state.lastSeen = Date.now();
    saveState();
    sfx("click");
    interacting = false;
    render();
  }

  function bindEvents() {
    document.addEventListener("click", onClick);
    document.addEventListener("change", onChange);
    document.addEventListener("keydown", onCheatKey);
    document.addEventListener("submit", function (event) {
      if (event.target && event.target.id === "club-cheat-form") {
        event.preventDefault();
        applyCheatInput();
      }
    });
    var fieldFocused = function () {
      var ae = document.activeElement;
      return !!(ae && ae.matches && ae.matches("select, input, textarea"));
    };
    document.addEventListener("pointerdown", function (e) {
      if (e.target && e.target.closest && e.target.closest("#club-shell")) interacting = true;
    }, true);
    window.addEventListener("pointerup", function () {
      interacting = fieldFocused();
      needsRender = true;
    });
    window.addEventListener("pointercancel", function () { interacting = fieldFocused(); needsRender = true; });
    document.addEventListener("focusin", function (e) {
      if (e.target && e.target.matches && e.target.matches("select, input, textarea")) interacting = true;
    });
    document.addEventListener("focusout", function () {
      window.setTimeout(function () { interacting = fieldFocused(); needsRender = true; }, 0);
    });
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("beforeunload", function () {
      if (state && !document.hidden && state.phase === "running" && modal === null) saveState();
    });
  }

  function cacheDom() {
    var id = function (x) { return document.getElementById(x); };
    dom = {
      loading: id("club-loading"),
      loadError: id("club-load-error"),
      reload: id("club-reload"),
      shell: id("club-shell"),
      money: id("club-money"),
      rep: id("club-rep"),
      legacyPoints: id("club-legacy-points"),
      capLabel: id("club-cap-label"),
      stockCode: id("club-stock-code"),
      stockArt: id("club-stock-art"),
      stockWeld: id("club-stock-weld"),
      weekLabel: id("club-week-label"),
      weekBar: id("club-week-bar"),
      policyLabel: id("club-policy-label"),
      seatInfo: id("club-seat-info"),
      membersList: id("club-members-list"),
      recruits: id("club-recruits"),
      slotInfo: id("club-slot-info"),
      activeProjects: id("club-active-projects"),
      catalog: id("club-catalog"),
      roomLevel: id("club-room-level"),
      roomBody: id("club-room-body"),
      goalMeta: id("club-goal-meta"),
      goalBody: id("club-goal-body"),
      duelMeta: id("club-duel-meta"),
      duelBody: id("club-duel-body"),
      equipmentList: id("club-equipment-list"),
      legacyList: id("club-legacy-list"),
      codexSummary: id("club-codex-summary"),
      codexList: id("club-codex-list"),
      logList: id("club-log-list"),
      intro: id("club-intro"),
      event: id("club-event"),
      eventTitle: id("club-event-title"),
      eventBody: id("club-event-body"),
      eventOptions: id("club-event-options"),
      summary: id("club-summary"),
      summaryBody: id("club-summary-body"),
      summaryPolicies: id("club-summary-policies"),
      offline: id("club-offline"),
      offlineBody: id("club-offline-body"),
      help: id("club-help"),
      devbar: id("club-devbar"),
      cheatInput: id("club-cheat-input"),
      cheatForm: id("club-cheat-form"),
      titleChip: id("club-title-chip"),
      toasts: id("club-toasts")
    };
  }

  function startGame() {
    var loaded = loadState();
    state = loaded.state;
    devMode = loadDevFlag();
    if (devMode) {
      state.members.forEach(function (m) { m.energy = 100; m.mood = 100; });
    }
    checkAchievements(true);
    if (dom.loading) dom.loading.hidden = true;
    if (dom.loadError) dom.loadError.hidden = true;
    if (dom.shell) dom.shell.hidden = false;

    updateSpeedButtons();
    render();
    refreshModal();

    if (state.phase === "intro") {
      /* 开场弹窗已由 refreshModal 打开 */
    } else if (state.phase === "summary") {
      renderSummary();
      refreshModal();
    } else {
      handleOfflineOnLoad();
    }

    if (loaded.corrupted) {
      toast("存档损坏，已备份到 " + BROKEN_KEY + " 并重置。", "warn");
    }
    if (devMode) {
      toast("开发者模式已开启（按 HNYZ 或点顶部横幅的「关闭」可退出）。", "good");
    }
    updateDevBanner();
    resumeClock();
    window.requestAnimationFrame(frame);
  }

  function boot() {
    cacheDom();
    bindEvents();
    window.fetch("data/club-sim.json")
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        CFG = validateConfig(data);
        startGame();
      })
      .catch(function (err) {
        if (window.console && console.error) console.error("[club-sim]", err);
        if (dom.loading) dom.loading.hidden = true;
        if (dom.loadError) dom.loadError.hidden = false;
        if (dom.shell) dom.shell.hidden = true;
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
