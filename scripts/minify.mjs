#!/usr/bin/env node
/* ---------------------------------------------------------------
   把 css/ 与 js/ 里的源码压成同目录的 *.min.css / *.min.js
   ---------------------------------------------------------------
   站点是 GitHub Pages 直出静态文件，没有服务端可以替我们压。
   源文件本身没压缩（读得懂，注释都在），页面实际加载的是这里
   产出的 .min 版本；两边都提交，访客拿到的是压缩过的字节。

   改完源码跑一次：

       node scripts/minify.mjs

   推上去时 CI 也会跑一次并把产物提交回来，所以忘了跑也不会
   让线上停在旧产物上。

   两个刻意的克制：
   1. clean-css 只用 level 1。level 2 会重组规则（合并相邻、合并
      相同声明），而这几套皮肤/覆写层是靠源码顺序和特异性互相
      压制的，重组属于自己给自己找麻烦。实测 level 2 只比 level 1
      多省 0.5% 的 gzip 体积，不值。
   2. terser 的 mangle 关掉 toplevel。实测 28 个文件两种配置的
      体积一个字节都不差——顶层名字本来就没被压——所以直接选更
      保守的那个。

   用法：
     node scripts/minify.mjs            写产物
     node scripts/minify.mjs --check     只检查产物是否最新（CI 用）
   ------------------------------------------------------- */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CHECK = process.argv.includes("--check");

/* 依赖按需加载：没装的时候给出能直接抄的命令，而不是抛一个栈 */
async function load() {
  const pick = async (name) => {
    try {
      return await import(name);
    } catch {
      console.error(
        `缺少依赖 ${name}。装一下：\n\n  npm install\n\n` +
          `（只影响压缩这一步，站点本身不需要构建）`
      );
      process.exit(2);
    }
  };
  const CleanCSS = (await pick("clean-css")).default;
  const terser = await pick("terser");
  return { CleanCSS, terser };
}

const gz = (buf) => zlib.gzipSync(buf, { level: 9 }).length;

function listFiles(dir, ext) {
  const full = path.join(ROOT, dir);
  return fs
    .readdirSync(full)
    .filter((name) => name.endsWith(ext) && !name.endsWith(`.min${ext}`))
    .sort()
    .map((name) => `${dir}/${name}`);
}

async function main() {
  const { CleanCSS, terser } = await load();

  /* rebase:false —— 不要动 url()。css/ 里的相对路径（../images/…、
     ../fonts/…）依赖「产物和源码同在 css/ 一层」这个前提，
     重写路径只会把它们指错。 */
  const css = new CleanCSS({ level: 1, rebase: false });

  /* 增量构建缓存：源码哈希 + 工具版本 + 产物哈希。没改过的文件直接跳过
     terser/clean-css；--check 也能因此从几十秒降到亚秒级（首次无缓存仍完整校验）。 */
  const CACHE_FILE = path.join(ROOT, "scripts", ".minify-cache.json");
  const toolKey = (() => {
    const v = (name, fallback) => {
      try { return JSON.parse(fs.readFileSync(path.join(ROOT, "node_modules", name, "package.json"), "utf8")).version; }
      catch { return fallback; }
    };
    return `clean-css@${v("clean-css", "?")}|terser@${v("terser", "?")}|level1|passes2|mangle-toplevel-false`;
  })();
  let cache = { tool: "", files: {} };
  try {
    const loaded = JSON.parse(fs.readFileSync(CACHE_FILE, "utf8"));
    if (loaded && loaded.tool === toolKey && loaded.files) cache = loaded;
  } catch { /* 无缓存或损坏：本次全量构建并重建 */ }
  const nextCache = { tool: toolKey, files: {} };
  const sha = (data) => createHash("sha1").update(data).digest("hex");
  const cachedOK = (rel, srcHash, dest) => {
    const ent = cache.files[rel];
    if (!ent || ent.s !== srcHash || !fs.existsSync(dest)) return null;
    const old = fs.readFileSync(dest);
    if (sha(old) !== ent.o) return null;
    nextCache.files[rel] = ent;
    return old;
  };

  const stale = [];
  let before = { raw: 0, gz: 0 };
  let after = { raw: 0, gz: 0 };
  const countStats = (srcBuf, outBuf) => {
    before.raw += srcBuf.length;
    after.raw += outBuf.length;
    if (!CHECK) {
      before.gz += gz(srcBuf);
      after.gz += gz(outBuf);
    }
  };

  for (const rel of listFiles("css", ".css")) {
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    const srcBuf = Buffer.from(src, "utf8");
    const srcHash = sha(srcBuf);
    const target = rel.replace(/\.css$/, ".min.css");
    const dest = path.join(ROOT, target);
    const cached = cachedOK(rel, srcHash, dest);
    if (cached) { countStats(srcBuf, cached); continue; }

    const out = css.minify(src);
    if (out.errors.length) {
      console.error(`${rel}: ${out.errors.join("; ")}`);
      process.exit(1);
    }
    const buf = Buffer.from(out.styles, "utf8");
    countStats(srcBuf, buf);
    const old = fs.existsSync(dest) ? fs.readFileSync(dest) : null;
    if (!old || !old.equals(buf)) {
      stale.push(target);
      if (!CHECK) fs.writeFileSync(dest, buf);
      const b = old ? `${old.length}B → ${buf.length}B` : `新增 ${buf.length}B`;
      console.log(`css  ${target}  ${b}`);
    }
    nextCache.files[rel] = { s: srcHash, o: sha(buf) };
  }

  const jsFiles = listFiles("js", ".js");
  const jsOut = new Array(jsFiles.length);
  const jobs = [];
  for (let i = 0; i < jsFiles.length; i++) {
    const rel = jsFiles[i];
    const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
    const srcBuf = Buffer.from(src, "utf8");
    const srcHash = sha(srcBuf);
    const target = rel.replace(/\.js$/, ".min.js");
    const dest = path.join(ROOT, target);
    const cached = cachedOK(rel, srcHash, dest);
    if (cached) {
      jsOut[i] = { rel, target, srcBuf, buf: cached, cached: true };
      countStats(srcBuf, cached);
    } else {
      jobs.push(i);
      jsOut[i] = { rel, target, src, srcBuf, srcHash };
    }
  }
  const parallel = Math.max(2, Math.min(6, (os.availableParallelism && os.availableParallelism()) || os.cpus().length || 2));
  let nextJob = 0;
  const worker = async () => {
    while (true) {
      const j = nextJob++;
      if (j >= jobs.length) return;
      const i = jobs[j];
      const item = jsOut[i];
      const out = await terser.minify(item.src, {
        compress: { passes: 2 },
        mangle: { toplevel: false },
        format: { comments: false, ascii_only: false },
      });
      if (out.error) {
        console.error(`${item.rel}: ${out.error}`);
        process.exit(1);
      }
      item.buf = Buffer.from(out.code, "utf8");
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, jobs.length || 1) }, worker));
  for (let i = 0; i < jsOut.length; i++) {
    const item = jsOut[i];
    if (item.cached) continue;
    countStats(item.srcBuf, item.buf);
    const dest = path.join(ROOT, item.target);
    const old = fs.existsSync(dest) ? fs.readFileSync(dest) : null;
    if (!old || !old.equals(item.buf)) {
      stale.push(item.target);
      if (!CHECK) fs.writeFileSync(dest, item.buf);
      const b = old ? `${old.length}B → ${item.buf.length}B` : `新增 ${item.buf.length}B`;
      console.log(`js   ${item.target}  ${b}`);
    }
    nextCache.files[item.rel] = { s: item.srcHash, o: sha(item.buf) };
  }
  if (!CHECK) {
    try {
      const json = JSON.stringify(nextCache);
      const old = fs.existsSync(CACHE_FILE) ? fs.readFileSync(CACHE_FILE, "utf8") : "";
      if (json !== old) fs.writeFileSync(CACHE_FILE, json);
    } catch { /* 缓存写不进去不影响产物 */ }
  }

  const pct = (a, b) => `${((1 - b / a) * 100).toFixed(1)}%`;
  const kb = (n) => `${(n / 1024).toFixed(1)}K`;

  console.log(
    `\n合计  raw ${kb(before.raw)} → ${kb(after.raw)}（−${pct(before.raw, after.raw)}）` +
      (CHECK ? "" : `    gzip ${kb(before.gz)} → ${kb(after.gz)}（−${pct(before.gz, after.gz)}）`) +
      (jobs.length < jsFiles.length + 0 ? `    JS 复用缓存 ${jsFiles.length - jobs.length}/${jsFiles.length}` : "")
  );

  if (CHECK) {
    if (stale.length) {
      console.error(`\n有 ${stale.length} 个压缩产物不是最新的，跑一次 node scripts/minify.mjs`);
      process.exit(1);
    }
    console.log("\n压缩产物都是最新的。");
  }
}

main();
