#!/usr/bin/env node
/* ---------------------------------------------------------------
   把每页连续的样式链接打成一个 bundle
   ---------------------------------------------------------------
   站点是 GitHub Pages 直出的纯静态文件，没有服务端可以把
   十几个 CSS 响应合成一个。每页首屏要等十几次往返才能开始
   渲染，这是当前最贵的一笔开销。

   做法：只合并**在源码里连续相邻**的那几条 <link rel=stylesheet>。
   组与组之间夹着同步 <script>（主题/轻量预置那几段），位置不能
   挪，所以不跨组合并 —— 合并后每个 run 变成一条 link，它在 DOM
   里的位置、脚本的先后、层叠的次序全都原样不变。

   为什么顺序必须保真：这几套皮肤/覆写层是靠源码顺序 + 特异性
   互相压制的（比如 apple.min.css 要排在页面自身样式之后才压得住，
   skins 的开关按钮样式又要排在 personal 之后）。bundle 就是把
   原来那几条的内容按原次序首尾相接，等价于原来那几条 link。

   刻意不做：
   - 不跨页共用大 bundle。各页需要的样式集不同（dino.html 只要 3 个），
     共用反而让每页多下用不上的字节。
   - 不碰 media="print" 那套延迟样式与 <noscript> 兜底条目，前者本来
     就不挡首屏、后者只在无 JS 时生效。
   - 不重写 url()。产物仍在 css/ 同层，相对路径含义不变。

   脚本也做同样的事：每页有 2~16 个相邻的 defer <script>，串成一条。
    defer 本来就按文档顺序执行，合并后顺序不变；所有产物都是 IIFE，
    "use strict" 在函数作用域里，顶层没有声明，所以串起来不会互相污染。

   有一处必须补：skins.js 靠 querySelector('script[src*="/skins"]') 取
   版本号来拼 halo iframe 与 matrix.js 的地址，term-tui.js 靠
   document.currentScript 取。合并后这两个都找不到原来的文件名了，
   所以在 bundle 开头塞一行 HNYZ_V —— 它在 bundle 自己执行期间读
   document.currentScript，拿到的就是 bundle 的 ?v=，值完全一样。

   用法：
     node scripts/bundle.mjs            生成 bundle 并改写页面里的 link
     node scripts/bundle.mjs --check     只检查是否最新（CI 用）
   ------------------------------------------------------- */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHECK = process.argv.includes("--check");
const gz = (b) => zlib.gzipSync(b, { level: 9 }).length;

const PAGE_RE = /\.html$/;
const PAGES = fs.readdirSync(ROOT).filter((n) => PAGE_RE.test(n)).sort();

const REL_RE = /\brel="([^"]+)"/;
const HREF_RE = /\bhref="([^"]+)"/;
const MEDIA_RE = /\bmedia="([^"]+)"/;
const BUNDLE_RE = /css\/bundle-[^"?]+\.min\.css/;

/* 上一轮把多条 link 换成了一条 bundle，这一轮如果直接读页面上的 link，
   读到的就是 bundle 自己 —— 源码改了也传不进页面。所以记一份清单：
   每页每一组原本是哪几条 href。每次开跑先展开回原始几条再从头打包。 */
const MANIFEST = path.join(ROOT, "scripts", "bundles.json");

/* 版本号只认 sw.js 里那一处：全站所有 ?v= 都从这里派生。
   清单里只存路径不存版本，展开时现拼，才不会被旧版本钉死。 */
const VERSION = (() => {
  const src = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
  const m = /const VERSION\s*=\s*"([^"]+)"/.exec(src);
  if (!m) {
    console.error("sw.js 里找不到 const VERSION，没法给展开出来的链接拼版本号");
    process.exit(1);
  }
  return m[1];
})();

/* 清单里只留路径，?v= 一律由 VERSION 现拼 */
function bare(href) {
  return href.split("?")[0];
}

function loadManifest() {
  if (!fs.existsSync(MANIFEST)) return {};
  try {
    return JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  } catch (err) {
    console.error(`scripts/bundles.json 读不出来：${err.message}`);
    process.exit(1);
  }
}

/* 把页面上已经是 bundle 的那几条展开回清单记的原始几条。
   样式 b-*.min.css 与脚本 j-*.min.js 各一套，only 用来只展开其中一侧。 */
function expandBundles(page, html, record, only) {
  const entry = record && record[page];
  if (!entry) return { html, restored: 0 };

  const groups = [
    {
      key: "css",
      re: /<link\b[^>]*href="css\/b-[0-9a-f]+\.min\.css[^"]*"[^>]*>/g,
      render: (h) => `<link rel="stylesheet" href="${bare(h)}?v=${VERSION}">`
    },
    {
      key: "js",
      re: /<script\b[^>]*src="js\/j-[0-9a-f]+\.min\.js[^"]*"[^>]*><\/script>/g,
      render: (h) => `<script src="${bare(h)}?v=${VERSION}" defer></script>`
    }
  ];

  let next = html;
  let restored = 0;

  for (const g of groups) {
    if (only && only.indexOf(g.key) < 0) continue;
    const want = entry[g.key] || [];
    if (!want.length) continue;

    const hits = [];
    for (const m of next.matchAll(g.re)) hits.push({ start: m.index, end: m.index + m[0].length });

    /* 一条 bundle 都没有 = 这页已经是展开态（上一次跑完就是展开再打包的，
       中途失败就会停在展开态）。不算错误，照常往下走。 */
    if (!hits.length) continue;

    if (hits.length !== want.length) {
      console.error(
        `${page}: 页面里有 ${hits.length} 条 ${g.key} bundle，清单记的是 ${want.length} 组。\n` +
        `  页面可能被手工改过，先 git checkout 恢复该页再跑。`
      );
      process.exit(1);
    }

    /* 从后往前替换，前面算好的下标才不会失效 */
    for (let i = hits.length - 1; i >= 0; i--) {
      /* 沿用原来那行的缩进，否则展开后整段贴到行首，diff 会全是噪音 */
      let at = hits[i].start;
      while (at > 0 && next[at - 1] !== "\n") at -= 1;
      const indent = (next.slice(at, hits[i].start).match(/^[ \t]*/) || [""])[0];
      const tag = want[i].map(g.render).join("\n" + indent);
      next = next.slice(0, hits[i].start) + tag + next.slice(hits[i].end);
      restored += 1;
    }
  }

  return { html: next, restored };
}

/* 按内容取名字。一开始用的是 bundle-<页名>-<run>.min.css，结果九页里
   六个页面的第一组是同一批基础样式，同样的字节被存成了六个不同文件名：
   浏览器认文件名做缓存键，等于让每个访客为同一份内容重复下载，
   预缓存清单也被撑到 1.36MB。改成内容哈希后，同一份内容只有一个文件名，
   跨页自然复用。 */
function bundleName(buf) {
  const hash = createHash("sha256").update(buf).digest("hex").slice(0, 10);
  return `css/b-${hash}.min.css`;
}

/* bundle 开头的版本号探针。放在最前面，趁 currentScript 还指着这个
   文件时把 ?v= 记下来，给后面那些「找自己 src」的脚本用。 */
function jsHeader() {
  return (
    "/* 本文件由 scripts/bundle.mjs 生成，不要直接改。" +
    "源码在同名的 .js 里（本行之后的每一段）。*/\n" +
    /* 必须当场求值：后面几个脚本把它当字符串用（"?v=" + HNYZ_V），
       留成函数对象的话拼出来就是一段源码。 */
    'var HNYZ_V=(function(){var s=document.currentScript&&document.currentScript.src,' +
    'm=s&&/[?&]v=([^&]+)/.exec(s);return m?decodeURIComponent(m[1]):"";})();\n'
  );
}

/* 合并相邻的 defer 脚本。跟样式一样只并**连续相邻**的几条，
   中间隔着注释或别的标签就断开 —— 注释是在解释那一段脚本，
   合并会把注释和它解释的对象分开。 */
function bundleScripts(page, file, html, masked, stale, disk) {
  // 细胞回廊不参与脚本 bundle：图集帧表/存档/触控模块与 cells.min.js 分开加载，便于预缓存与按需缓存
  if (page === "cells.html") return { html, saved: 0, names: [], removed: [], orig: [] };
  const re = /<script\b[^>]*\bsrc="(js\/[^"?]+\.min\.js)(?:\?v=([^"&]*)[^"]*)?"[^>]*\bdefer\b[^>]*>\s*<\/script>/g;
  const tags = [];
  for (const m of masked.matchAll(re)) {
    tags.push({ start: m.index, end: m.index + m[0].length, href: m[1], ver: m[2] || "" });
  }
  if (tags.length < 2) return { html, saved: 0, names: [], removed: [], orig: [] };

  const runs = [];
  let cur = [tags[0]];
  for (let i = 1; i < tags.length; i++) {
    const gap = masked.slice(cur[cur.length - 1].end, tags[i].start);
    if (/^\s*$/.test(gap)) cur.push(tags[i]);
    else {
      runs.push(cur);
      cur = [tags[i]];
    }
  }
  runs.push(cur);

  /* 只把真正打成 bundle 的组（≥2 条）记进清单：单条的在页面上还是原样，
     不参与展开，混进来会让组数对不上 */
  const orig = runs.filter((run) => run.length >= 2).map((run) => run.map((t) => bare(t.href)));
  const edits = [];
  const names = [];
  const removed = [];
  let saved = 0;
  for (const run of runs) {
    if (run.length < 2) continue;
    /* 版本号必须一致，否则合并后只有一个 ?v=，另一版的内容会配错版本 */
    const vers = new Set(run.map((t) => t.ver));
    if (vers.size > 1) {
      console.error(`${page}: 相邻脚本的 ?v= 不一致（${[...vers].join(" / ")}）`);
      process.exit(1);
    }
    const parts = run.map((t) => {
      const abs = path.join(ROOT, t.href);
      if (!fs.existsSync(abs)) {
        console.error(`${page}: 引用了不存在的 ${t.href}`);
        process.exit(1);
      }
      return fs.readFileSync(abs, "utf8").trimEnd();
    });
    const buf = Buffer.from(jsHeader() + parts.join("\n") + "\n", "utf8");
    const target = bundleName(buf).replace("css/b-", "js/j-").replace(/\.min\.css$/, ".min.js");
    const dest = path.join(ROOT, target);
    const old = fs.existsSync(dest) ? fs.readFileSync(dest) : null;
    if (!old || !old.equals(buf)) {
      stale.push(target);
      if (!CHECK) fs.writeFileSync(dest, buf);
    }
    names.push(target);
    for (const t of run) removed.push(t.href);

    const ver = run[0].ver;
    const merged = `<script src="${target}${ver ? "?v=" + ver : ""}" defer></script>`;
    edits.push({ start: run[0].start, end: run[run.length - 1].end, merged, n: run.length });
    saved += run.length - 1;
  }

  if (!edits.length) return { html, saved: 0, names: [], removed: [], orig };
  let next = html;
  for (const e of edits.sort((a, b) => b.start - a.start)) {
    next = next.slice(0, e.start) + e.merged + next.slice(e.end);
  }
  if (next !== disk) {
    stale.push(`${page}（script 改写）`);
    if (!CHECK) fs.writeFileSync(file, next);
  }
  return { html: next, saved, names, removed, orig };
}

function main() {
  const stale = [];
  let savedReq = 0;
  let savedScripts = 0;
  const bundledScripts = new Set();

  const manifest = loadManifest();
  const nextManifest = {};

  for (const page of PAGES) {
    const file = path.join(ROOT, page);
    const disk = fs.readFileSync(file, "utf8");
    let html = disk;

    /* 先把上一轮的样式 bundle 展开成原始那几条，下面才好按源码重新打包 */
    const expandCss = expandBundles(page, html, manifest, ["css"]);
    html = expandCss.html;
    /* 展开只发生在内存里：把中间态写盘会让下一次跑出来的东西和这次相反，
       bundle 与展开来回翻烧饼。最终结果统一在下面写一次。 */

    /* 先摘掉 noscript / 注释，避免把兜底条目当成正常引用。
       用等长占位替换，保证后面算出的下标仍指向原文位置。 */
    const masked = html
      .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, (m) => " ".repeat(m.length))
      .replace(/<!--[\s\S]*?-->/g, (m) => " ".repeat(m.length));

    /* 收集所有 <link>，标出哪些是阻塞首屏的普通样式表 */
    const links = [];
    /* links 为空时不能让 links[0] 炸掉，直接跳过这一页 */
    for (const m of masked.matchAll(/<link\b[^>]*>/g)) {
      const tag = m[0];
      const rel = REL_RE.exec(tag);
      if (!rel || rel[1].trim() !== "stylesheet") continue;
      const media = MEDIA_RE.exec(tag);
      if (media && media[1].trim() === "print") continue;
      const href = HREF_RE.exec(tag);
      if (!href || !href[1].startsWith("css/")) continue;
      links.push({ start: m.index, end: m.index + tag.length, tag, href: href[1] });
    }
    if (!links.length) continue;

    /* 切成连续的 run：两条 link 之间除了空白没有别的东西才算相邻 */
    const runs = [];
    let cur = [links[0]];
    for (let i = 1; i < links.length; i++) {
      const gap = masked.slice(cur[cur.length - 1].end, links[i].start);
      if (/^\s*$/.test(gap)) cur.push(links[i]);
      else {
        runs.push(cur);
        cur = [links[i]];
      }
    }
    runs.push(cur);

    /* 只处理长度 ≥2 的 run；单条的保持原样（打 bundle 没有收益） */
    const edits = [];
    const originalHrefs = [];
    for (let r = 0; r < runs.length; r++) {
      const run = runs[r];
      if (run.length < 2) continue;

      const parts = run.map((l) => {
        const rel = l.href.split("?")[0];
        const abs = path.join(ROOT, rel);
        if (!fs.existsSync(abs)) {
          console.error(`${page}: 引用了不存在的 ${rel}`);
          process.exit(1);
        }
        return fs.readFileSync(abs, "utf8");
      });

      /* 段间换行：有的产物末尾是注释，直接相接会吃掉下一段开头 */
      const buf = Buffer.from(parts.map((s) => s.trimEnd()).join("\n"), "utf8");
      const target = bundleName(buf);
      const dest = path.join(ROOT, target);
      const old = fs.existsSync(dest) ? fs.readFileSync(dest) : null;
      if (!old || !old.equals(buf)) {
        stale.push(target);
        if (!CHECK) fs.writeFileSync(dest, buf);
      }

      originalHrefs.push(run.map((l) => bare(l.href)));

      const ver = (run[0].href.match(/\?v=([^&"]*)/) || [])[1] || "";
      const merged = `<link rel="stylesheet" href="${target}${ver ? "?v=" + ver : ""}">`;
      edits.push({ start: run[0].start, end: run[run.length - 1].end, merged, n: run.length });
      savedReq += run.length - 1;
    }

    nextManifest[page] = { css: originalHrefs, js: (nextManifest[page] || {}).js || [] };
    if (!edits.length) continue;

    /* 从后往前替换，前面算好的下标才不会失效 */
    let next = html;
    for (const e of edits.sort((a, b) => b.start - a.start)) {
      next = next.slice(0, e.start) + e.merged + next.slice(e.end);
    }
    /* 与磁盘原文比较：展开只是内部动作，页面本来就是打包态 */
    if (next !== disk) {
      stale.push(`${page}（link 改写）`);
      if (!CHECK) fs.writeFileSync(file, next);
      const desc = edits.map((e) => `${e.n}→1`).join(" + ");
      console.log(`html   ${page}  ${desc}`);
    }
    html = next;
  }

  /* 脚本合并。样式写完再取一次原文，因为上面可能刚改过这个文件；
     noscript / 注释的掩码要重算，脚本标签的位置才对得上。 */
  for (const page of PAGES) {
    const file = path.join(ROOT, page);
    const disk = fs.readFileSync(file, "utf8");
    let html = disk;

    /* 脚本这边同样要先把上一轮的 j-*.min.js 展开，源码才传得进页面 */
    const expandJs = expandBundles(page, html, manifest, ["js"]);
    html = expandJs.html;
    /* 同样式那边：展开不落盘 */

    const masked = html
      .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, (m) => " ".repeat(m.length))
      .replace(/<!--[\s\S]*?-->/g, (m) => " ".repeat(m.length));
    const r = bundleScripts(page, file, html, masked, stale, disk);
    if (r.orig) {
      nextManifest[page] = { css: (nextManifest[page] || {}).css || [], js: r.orig };
    }
    if (r.saved) {
      savedScripts += r.saved;
      console.log(`js     ${page}  少 ${r.saved} 个请求 → ${r.names.map((n) => n.replace("js/", "")).join(", ")}`);
      for (const href of r.removed) bundledScripts.add(href);
    }
  }

  /* 清掉不再被任何页面引用的旧 bundle。改名之后旧文件会积在
     css/ 里，它们不进 sw.js 的预缓存，但会被 git 一直带着。 */
  const usedCss = new Set();
  const usedJs = new Set();
  for (const page of PAGES) {
    const html = fs.readFileSync(path.join(ROOT, page), "utf8");
    for (const m of html.matchAll(/css\/(b-[0-9a-f]+\.min\.css)/g)) usedCss.add(m[1]);
    for (const m of html.matchAll(/js\/(j-[0-9a-f]+\.min\.js)/g)) usedJs.add(m[1]);
  }
  const strayCss = fs.readdirSync(path.join(ROOT, "css"))
    .filter((n) => /^(b-[0-9a-f]+\.min\.css|bundle-.+\.min\.css)$/.test(n) && !usedCss.has(n));
  for (const n of strayCss) {
    stale.push("css/" + n + "（已无页面引用）");
    if (!CHECK) fs.unlinkSync(path.join(ROOT, "css", n));
  }
  const strayJs = fs.readdirSync(path.join(ROOT, "js"))
    .filter((n) => /^j-[0-9a-f]+\.min\.js$/.test(n) && !usedJs.has(n));
  for (const n of strayJs) {
    stale.push("js/" + n + "（已无页面引用）");
    if (!CHECK) fs.unlinkSync(path.join(ROOT, "js", n));
  }

  /* 清单落盘：下一轮靠它把 bundle 展开回原始的几条 */
  const manifestText = JSON.stringify(nextManifest, null, 2) + "\n";
  const oldManifestText = fs.existsSync(MANIFEST) ? fs.readFileSync(MANIFEST, "utf8") : "";
  if (oldManifestText !== manifestText) {
    stale.push("scripts/bundles.json（打包清单）");
    if (!CHECK) fs.writeFileSync(MANIFEST, manifestText);
  }

  /* 预缓存列表自动写进 sw.js 的 BUNDLES 区间。
     上一版是手动列的，bundle 名一内容变化就滞后，所以改成脚本维护。 */
  const swPath = path.join(ROOT, "sw.js");
  const swSrc = fs.readFileSync(swPath, "utf8");
  const begin = swSrc.indexOf("/* BUNDLES:BEGIN");
  const end = swSrc.indexOf("/* BUNDLES:END");
  if (begin < 0 || end < 0) {
    console.error("sw.js 里找不到 BUNDLES:BEGIN / BUNDLES:END 标记，没法自动维护预缓存列表");
    process.exit(1);
  }
  /* 页面还在等别的文件走 EXTRA（皮肤、按需脚本、图片），这里只管 bundle */
  const wanted = [...[...usedCss].map((x) => "css/" + x), ...[...usedJs].map((x) => "js/" + x)].sort();
  const block =
    "/* BUNDLES:BEGIN —— 这一区间由 scripts/bundle.mjs 自动维护，别手改 */\n" +
    wanted.map((n) => `  \`./${n}\${V}\`,`).join("\n") +
    "\n  /* BUNDLES:END */";
  const next = swSrc.slice(0, begin) + block.replace(/^/, "") + swSrc.slice(end + "/* BUNDLES:END */".length);
  if (next !== swSrc) {
    stale.push("sw.js（bundle 预缓存列表）");
    if (!CHECK) {
      fs.writeFileSync(swPath, next);
      console.log(`sw.js  预缓存列表更新 ${wanted.length} 条`);
    }
  } else {
    console.log(`预缓存列表与页面引用一致（${wanted.length} 条 bundle）`);
  }

  console.log(`\n首屏样式请求合计少 ${savedReq} 次，脚本请求少 ${savedScripts} 次`);

  if (CHECK) {
    if (stale.length) {
      console.error(`\n以下产物不是最新的，跑一次 node scripts/bundle.mjs：\n  ${stale.join("\n  ")}`);
      process.exit(1);
    }
    console.log("\nbundle 都是最新的。");
  }
}

main();
