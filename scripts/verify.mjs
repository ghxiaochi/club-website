#!/usr/bin/env node
/* =========================================================
   上线前自检（npm test）
   ---------------------------------------------------------
   仓库没有测试，而「访客到底拿不拿得到新代码」由两套纯手工
   机制决定：bundle 的文件名，以及页面里的 ?v= 版本串。这两样
   任何一处漏改，页面就一直静静地跑旧代码，没有任何东西会报错。

   这里只断言三件事，都是几分钟内就会踩到的真坑：

   1. 每个页面的 ?v= 必须等于 sw.js 的 VERSION。
      Service Worker 对带 ?v= 的请求是缓存优先，版本串对不上，
      回访用户就永远拿不到新包。

   2. 页面引用的每个 css/b-*.min.css 与 js/j-*.min.js 都必须
      真的存在。bundle 改名后页面没跟着改，整页没有样式或没有
      脚本，而且服务器会返回 404 而不是报错。

   3. bundle.mjs --check 通过：产物确实是最新的。

   用法：
     node scripts/verify.mjs        # npm test
   ========================================================= */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

let failed = 0;
const fail = (msg) => {
  failed++;
  console.error(`  ✗ ${msg}`);
};
const pass = (msg) => console.log(`  ✓ ${msg}`);

/* ---------- 1. 版本串一致 ---------- */
console.log("\n[1] ?v= 版本串");
const swMatch = /const\s+VERSION\s*=\s*["']([^"']+)["']/.exec(read("sw.js"));
if (!swMatch) {
  fail("sw.js 里找不到 const VERSION");
} else {
  const VERSION = swMatch[1];
  const pages = fs.readdirSync(ROOT).filter((f) => f.endsWith(".html")).sort();
  let skew = 0;
  for (const page of pages) {
    const found = new Set(read(page).match(/\?v=([\w.-]+)/g) || []);
    for (const hit of found) {
      const v = hit.slice(3);
      if (v !== VERSION) {
        fail(`${page} 用的是 ${v}，sw.js 是 ${VERSION}`);
        skew++;
      }
    }
  }
  /* 脚本里也有兜底版本号，漏改时新浏览器照跑、老缓存不更新，最难查 */
  for (const js of ["js/skin-boot.js", "js/skins.js", "js/term-tui.js"]) {
    const m = /(?:\?v=|["'])(\d{8}[a-z])["']/.exec(read(js));
    if (m && m[1] !== VERSION) {
      fail(`${js} 兜底版本是 ${m[1]}，sw.js 是 ${VERSION}`);
      skew++;
    }
  }
  if (!skew) pass(`${pages.length} 个页面与 3 个脚本都用 ${VERSION}`);
}

/* ---------- 2. 页面引用的产物都存在 ---------- */
console.log("\n[2] 页面引用的产物");
const refPattern = /(?:href|src)="(css\/b-[\w-]+\.min\.css|js\/j-[\w-]+\.min\.js)/g;
let refs = 0;
let missing = 0;
for (const page of fs.readdirSync(ROOT).filter((f) => f.endsWith(".html"))) {
  for (const m of read(page).matchAll(refPattern)) {
    refs++;
    const target = m[1];
    if (!fs.existsSync(path.join(ROOT, target))) {
      fail(`${page} 引用了不存在的 ${target}`);
      missing++;
    }
  }
}
if (!missing) pass(`${refs} 条 bundle 引用全部存在`);

/* ---------- 3. 产物与源码同步 ---------- */
console.log("\n[3] 产物与源码同步");
for (const script of ["compat-fallback", "minify", "bundle"]) {
  try {
    execFileSync(process.execPath, [path.join(ROOT, "scripts", `${script}.mjs`), "--check"], {
      cwd: ROOT,
      stdio: "pipe"
    });
    pass(`${script} --check`);
  } catch {
    /* 提示要让人能照抄。前两个是「没写产物」，跑一次不带 --check 就行；
       compat-fallback 不一样，它要补的是 css 源码里的回退值。 */
    const hint =
      script === "compat-fallback"
        ? "node scripts/compat-fallback.mjs && node scripts/minify.mjs && node scripts/bundle.mjs"
        : `node scripts/${script}.mjs`;
    fail(`${script} --check 未通过，跑一次 ${hint}`);
  }
}

/* ---------- 4. 页面脚本标签成对 ----------
   少一个 </script> 会把后面的 <script src> 吞成前一个脚本的正文，
   那个脚本就永远不会加载，而 HTML 看起来完全正常（20261228a 的事故）。 */
console.log("\n[4] 页面脚本标签");
let unbalanced = 0;
for (const page of fs.readdirSync(ROOT).filter((f) => f.endsWith(".html"))) {
  const html = read(page);
  const open = (html.match(/<script\b/g) || []).length;
  const close = (html.match(/<\/script>/g) || []).length;
  if (open !== close) {
    fail(`${page} 的 <script> 有 ${open} 个，</script> 只有 ${close} 个`);
    unbalanced++;
  }
}
if (!/<script src="js\/cells\.min\.js\?v=[^"]+" defer><\/script>/.test(read("cells.html"))) {
  fail("cells.html 里找不到完整闭合的 js/cells.min.js 脚本标签");
  unbalanced++;
}
if (!unbalanced) pass("所有页面的 <script> 都成对闭合，细胞回廊游戏脚本标签完整");

/* ---------- 汇总 ---------- */
if (failed) {
  console.error(`\n自检失败 ${failed} 项。`);
  process.exit(1);
}
console.log("\n自检全部通过。");
