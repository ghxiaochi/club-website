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

/* 按内容取名字。一开始用的是 bundle-<页名>-<run>.min.css，结果九页里
   六个页面的第一组是同一批基础样式，同样的字节被存成了六个不同文件名：
   浏览器认文件名做缓存键，等于让每个访客为同一份内容重复下载，
   预缓存清单也被撑到 1.36MB。改成内容哈希后，同一份内容只有一个文件名，
   跨页自然复用。 */
function bundleName(buf) {
  const hash = createHash("sha256").update(buf).digest("hex").slice(0, 10);
  return `css/b-${hash}.min.css`;
}

function main() {
  const stale = [];
  let savedReq = 0;

  for (const page of PAGES) {
    const file = path.join(ROOT, page);
    let html = fs.readFileSync(file, "utf8");

    /* 先摘掉 noscript / 注释，避免把兜底条目当成正常引用。
       用等长占位替换，保证后面算出的下标仍指向原文位置。 */
    const masked = html
      .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, (m) => " ".repeat(m.length))
      .replace(/<!--[\s\S]*?-->/g, (m) => " ".repeat(m.length));

    /* 收集所有 <link>，标出哪些是阻塞首屏的普通样式表 */
    const links = [];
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
    if (links.length < 2) continue;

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

      const ver = (run[0].href.match(/\?v=([^&"]*)/) || [])[1] || "";
      const merged = `<link rel="stylesheet" href="${target}${ver ? "?v=" + ver : ""}">`;
      edits.push({ start: run[0].start, end: run[run.length - 1].end, merged, n: run.length });
      savedReq += run.length - 1;
    }

    if (!edits.length) continue;

    /* 从后往前替换，前面算好的下标才不会失效 */
    let next = html;
    for (const e of edits.sort((a, b) => b.start - a.start)) {
      next = next.slice(0, e.start) + e.merged + next.slice(e.end);
    }
    if (next !== html) {
      stale.push(`${page}（link 改写）`);
      if (!CHECK) fs.writeFileSync(file, next);
      const desc = edits.map((e) => `${e.n}→1`).join(" + ");
      console.log(`html   ${page}  ${desc}`);
    }
  }

  /* 清掉不再被任何页面引用的旧 bundle。改名之后旧文件会积在
     css/ 里，它们不进 sw.js 的预缓存，但会被 git 一直带着。 */
  const used = new Set();
  for (const page of PAGES) {
    const html = fs.readFileSync(path.join(ROOT, page), "utf8");
    for (const m of html.matchAll(/css\/(b-[0-9a-f]+\.min\.css)/g)) used.add(m[1]);
  }
  const stray = fs.readdirSync(path.join(ROOT, "css"))
    .filter((n) => /^(b-[0-9a-f]+\.min\.css|bundle-.+\.min\.css)$/.test(n) && !used.has(n));
  for (const n of stray) {
    stale.push("css/" + n + "（已无页面引用）");
    if (!CHECK) fs.unlinkSync(path.join(ROOT, "css", n));
  }

  console.log(`\n首屏样式请求合计少 ${savedReq} 次`);

  if (CHECK) {
    if (stale.length) {
      console.error(`\n以下产物不是最新的，跑一次 node scripts/bundle.mjs：\n  ${stale.join("\n  ")}`);
      process.exit(1);
    }
    console.log("\nbundle 都是最新的。");
  }
}

main();
