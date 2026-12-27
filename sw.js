/* =========================================================
   HNYZ · Service Worker
   ---------------------------------------------------------
   目标：学校 WiFi 抽风、或者干脆断网的时候，
   官网还能打开、资源墙还能看、小恐龙还能玩。

   预缓存分两批，装得快、离线也全：
     核心（安装时）—— 六个页面、全部 CSS/JS、字体、图标、数据。
                      这些不齐，离线就是白屏，必须等它下完。
     扩展（激活后）—— 角色立绘、贴纸、音频。少一张不影响打开，
                      放后台慢慢补，不拖慢安装。

   运行时三条策略，按资源类型分工：
     1. 页面（HTML）   —— 网络优先。发版后用户第一次打开就是新的；
                          网络 4.5 秒没回应就先给缓存，不让人对着白屏。
     2. 带 ?v= 的资源  —— 先问网络，3.5 秒没回应才按同路径回缓存救急。
                          URL 变内容必变，能问到就一定是新版；
                          问不到时才用旧版顶着，绝不把旧内容写进新地址。
     3. 其余静态资源   —— 先给缓存，同时后台拉一份新的（stale-while-revalidate），
                          下次打开生效。图片、音频、字体都属于这类。

   换版时不再把旧缓存一把火烧掉：
     上一次发版留下的那份要留着。最常见的故障是新 HTML 还没送到，
     旧页面问的是 ?v=旧版本，而新缓存里只有新版本号——旧的一删，
     这个请求就无处可去，网络一慢整页就退成没有样式的裸 HTML。
     现在保留最近两版，并且允许跨缓存按「同路径、忽略版本号」找一份
     救急；找到的那份只用来顶这一下，绝不写进新版本号的地址，
     免得旧内容把新地址占住、以后永远拿不到新版。

   跨域请求（giscus、api.github.com）一律放行，不进缓存：
   第三方的响应头我们控制不了，缓存下来只会制造难以排查的怪问题。
   音频拖进度条会带 Range 头，也不进缓存——缓存整段响应喂不了分段请求。

   发版时改 VERSION，更老的缓存在 activate 里被清掉。
   ========================================================= */

const VERSION = "20261227c";
const CACHE = `hnyz-v${VERSION}`;

/* 站内根路径：用 "./" 就地解析，
   不管挂在自定义域名的根目录，还是 ghxiaochi.github.io/club-website/ 子目录，
   都不用改这一行 */
const ROOT = new URL("./", self.location.href).href;

/* 预缓存的 URL 必须和页面里引用的一模一样（连 ?v= 一起），
   否则 cache.match 精确匹配不到，离线时还是一张白页。
   所以版本号只在这里写一次，下面统一拼上去。 */
const V = `?v=${VERSION}`;

/* 保留几版缓存。2 = 当前 + 上一版：
   上一版是旧页面请求旧 ?v= 时的唯一救命稻草，再往前就没用了。 */
const KEEP_VERSIONS = 2;

/* 页面等网络的时间。GitHub Pages 的 CDN 正常 1 秒内就回，
   4.5 秒还没回多半是线路问题，先把缓存给出去，页面不至于空着。 */
const PAGE_TIMEOUT = 4500;

/* 单个静态资源的最长等待。比页面宽松：字体、音频大一点正常。 */
const ASSET_TIMEOUT = 12000;

/* 带 ?v= 的资源问网络时等多久。这类文件都是 CSS/JS，几十 KB，
   正常一秒内就回；3.5 秒还没回就别让首屏干等了，拿上一版顶上。 */
const VERSIONED_TIMEOUT = 3500;

/* 安装时一次并发下载几个。全并发 60 个会把首屏请求挤到后面。 */
const INSTALL_BATCH = 8;

/* 第一批：打开任何一页都需要的骨架 */
const CORE = [
  "./",
  "./index.html",
  "./projects.html",
  "./gallery.html",
  "./member.html",
  "./dino.html",
  "./404.html",
  "./arduino.html",
  "./zaco.html",
  "./drawfunc.html",
  "./surge.html",
  "./club.html",
  "./cells.html",
  "./manifest.webmanifest",
  "./data/repos.json",
  "./data/ladder.json",
  "./data/club-sim.json",
  /* media="print" 延迟加载的那两个（dino / guestbook）不在 bundle 里 */
  `./css/dino.min.css${V}`,
  `./css/guestbook.min.css${V}`,
  `./css/surge.min.css${V}`,
  `./css/cells.min.css${V}`,
  `./js/cells.min.js${V}`,
  `./js/cells-sprites.min.js${V}`,
  "./images/cells/grad/keep.png",
  "./images/cells/grad/fungi.png",
  "./images/cells/grad/clock.png",
  "./images/cells/grad/ember.png",
  "./images/cells/grad/throne.png",
  "./images/cells/grad/frost.png",
  "./images/cells/grad/forge.png",
  "./images/cells/grad/mire.png",
  "./images/cells/grad/core.png",
  "./images/cells/grad/brine.png",
  "./images/cells/grad/mirror.png",
  "./images/cells/grad/storm.png",
  "./images/cells/grad/dream.png",
  "./images/cells/grad/astral.png",
  "./images/cells/grad/myco.png",
  "./images/cells/grad/amber.png",
  "./images/cells/grad/frostbell.png",
  "./images/cells/grad/gale.png",
  "./images/cells/grad/starforge.png",
  "./images/cells/grad/lotus.png",
  "./images/cells/grad/bone.png",
  "./images/cells/grad/void.png",
  "./images/cells/grad/blight.png",
  "./images/cells/grad/genesis.png",
  "./images/cells/fog.png",
  "./images/cells/glow.png",
  "./images/cells/godray-0.png",
  "./images/cells/godray-1.png",
  "./images/cells/godray-2.png",
  "./images/cells/smoke-red.png",
  "./images/cells/smoke-amber.png",
  "./images/cells/trame.png",
  /* BUNDLES:BEGIN —— 这一区间由 scripts/bundle.mjs 自动维护，别手改 */
  `./css/b-048714be41.min.css${V}`,
  `./css/b-137163e3e6.min.css${V}`,
  `./css/b-184b0d5892.min.css${V}`,
  `./css/b-1b2e6e131b.min.css${V}`,
  `./css/b-2280119b29.min.css${V}`,
  `./css/b-9cd62fc64f.min.css${V}`,
  `./css/b-a1039401a7.min.css${V}`,
  `./css/b-ac1a00eced.min.css${V}`,
  `./css/b-c1e8ed943d.min.css${V}`,
  `./css/b-c314329936.min.css${V}`,
  `./css/b-c7368ef352.min.css${V}`,
  `./css/b-ca659cc998.min.css${V}`,
  `./js/j-0c27cbd0ec.min.js${V}`,
  `./js/j-716ae1c9c5.min.js${V}`,
  `./js/j-759e52904d.min.js${V}`,
  `./js/j-9efbddf5a7.min.js${V}`,
  `./js/j-b11f5b6e7b.min.js${V}`,
  `./js/j-e49a1b764f.min.js${V}`,
  `./js/j-eb1271c013.min.js${V}`,
  `./js/j-f0849ab3c7.min.js${V}`,
  `./js/j-fa8d1feca3.min.js${V}`,
  `./js/j-fe3ca8860f.min.js${V}`,
  /* BUNDLES:END */
  /* 这个不能并：它是 <head> 里的同步脚本，必须在渲染前跑 */
  `./js/skin-boot.min.js${V}`,
  /* 光场是整页 iframe，地址里带同一个版本号；预缓存要连 ?v= 一起写 */
  `./halo.html${V}`,
  "./fonts/anim-title.woff2",
  "./fonts/anim-pixel.woff2",
  "./images/favicon.svg",
  "./images/icon-192.png",
  "./images/icon-512.png",
  "./images/icon-maskable-512.png"
];

/* 第二批：装完再补，失败无所谓。离线看图集/角色排/听音效时才用到。
   逐个串行 fetch，不一次并发几十个请求，免得装完 SW 就把带宽占满。

   立绘（art-*）和图集原图（gallery/*）不在这里：它们加起来八百多 KB，
   而且只在点开角色卡/灯箱时才用。装完 SW 就把这些拉一遍，等于替每个
   访客预付了流量。现在交给 fetch 里的运行时缓存，看过哪张留哪张。 */
const EXTRA = [
  /* 细胞回廊的图集：只在玩游戏时用，激活后后台补，不拖慢安装 */
  "./images/cells/b_artificer.webp",
  "./images/cells/b_mother.webp",
  "./images/cells/b_oracle.webp",
  "./images/cells/b_origin.webp",
  "./images/cells/b_warden.webp",
  "./images/cells/e_AgressiveZombi_21.webp",
  "./images/cells/e_AgressiveZombia_24.webp",
  "./images/cells/e_Blowgunner_47.webp",
  "./images/cells/e_Blowgunnera_53.webp",
  "./images/cells/e_Bomber_20.webp",
  "./images/cells/e_Bombera_23.webp",
  "./images/cells/e_Bomberb_50.webp",
  "./images/cells/e_BoneThrower_25.webp",
  "./images/cells/e_Cat_44.webp",
  "./images/cells/e_CrossbowMan_34.webp",
  "./images/cells/e_Curser_28.webp",
  "./images/cells/e_DoomBringer_52.webp",
  "./images/cells/e_FatZombie_55.webp",
  "./images/cells/e_Hardy_30.webp",
  "./images/cells/e_HauntedArmor_37.webp",
  "./images/cells/e_Imp_46.webp",
  "./images/cells/e_Librarian_60.webp",
  "./images/cells/e_Merman_20.webp",
  "./images/cells/e_Mimic_36.webp",
  "./images/cells/e_Necromant_40.webp",
  "./images/cells/e_axeKnight_44.webp",
  "./images/cells/e_bonePillar_41.webp",
  "./images/cells/e_buer_20.webp",
  "./images/cells/e_buera_27.webp",
  "./images/cells/e_buerb_32.webp",
  "./images/cells/e_comboter_29.webp",
  "./images/cells/e_deathMage_46.webp",
  "./images/cells/e_deathMagea_54.webp",
  "./images/cells/e_defender_36.webp",
  "./images/cells/e_flyZombie_20.webp",
  "./images/cells/e_guillainThief_30.webp",
  "./images/cells/e_hooker_22.webp",
  "./images/cells/e_hookera_35.webp",
  "./images/cells/e_kunai_27.webp",
  "./images/cells/e_pirate_27.webp",
  "./images/cells/e_rockLauncher_31.webp",
  "./images/cells/e_skeletonArcher_39.webp",
  "./images/cells/e_soreLooser_45.webp",
  "./images/cells/e_soreLoosera_56.webp",
  "./images/cells/e_stomper_33.webp",
  "./images/cells/e_stompera_38.webp",
  "./images/cells/e_stomperb_52.webp",
  "./images/cells/e_unstableWorm_24.webp",
  "./images/cells/e_unstableWorma_40.webp",
  "./images/cells/e_zombieShield_48.webp",
  "./images/cells/fx.webp",
  "./images/cells/hero.webp",
  "./images/cells/proj.webp",
  /* 皮肤与按需脚本：不切这套皮肤就不下载 */
  `./css/skin-halo.min.css${V}`,
  `./css/skin-term.min.css${V}`,
  `./css/term-tui.min.css${V}`,
  `./js/term-tui.min.js${V}`,
  `./js/matrix.min.js${V}`,
  `./js/dino.min.js${V}`,
  /* 装饰性动效：页面要等 load 之后空闲了才去拉，预缓存也不该在装 SW 时
     就先抢一趟带宽。放这一批，激活后补，极致档直接跳过 */
  `./js/pet.min.js${V}`,
  `./js/avatar-pet.min.js${V}`,
  `./js/click-fx.min.js${V}`,
  `./js/ink-slot.min.js${V}`,
  `./js/cursor-trail.min.js${V}`,
  "./images/characters/unit-alpha-hit.webp",
  "./images/characters/unit-alpha.webp",
  "./images/characters/unit-crawler-hit.webp",
  "./images/characters/unit-crawler.webp",
  "./images/characters/unit-mono-hit.webp",
  "./images/characters/unit-mono.webp",
  "./images/characters/unit-oct-hit.webp",
  "./images/characters/unit-oct.webp",
  "./images/characters/unit-oxynoe-hit.webp",
  "./images/characters/unit-oxynoe.webp",
  "./images/characters/unit-quad-hit.webp",
  "./images/characters/unit-quad.webp",
  "./images/characters/unit-sei-hit.webp",
  "./images/characters/unit-sei.webp",
  "./images/characters/unit-zenith-hit.webp",
  "./images/characters/unit-zenith.webp",
  "./images/personal/sticker-2.webp",
  "./images/personal/sticker-3.webp",
  "./images/personal/sticker-4.webp",
  "./images/decor/animdustry.webp",
  /* 首页背景那三颗气泡（深色另有三张）：一张不到 1KB，顺手收进来 */
  "./images/decor/bubble-a.svg",
  "./images/decor/bubble-b.svg",
  "./images/decor/bubble-c.svg",
  "./images/decor/bubble-a-dark.svg",
  "./images/decor/bubble-b-dark.svg",
  "./images/decor/bubble-c-dark.svg",
  "./images/decor/icon-arduino.webp",
  "./images/decor/icon-badge.webp",
  "./images/decor/icon-token.webp",
  "./images/deepy/idle.webp",
  "./images/pet/badge-school-hd.webp",
  "./images/pet/ghxiaochi-avatar.webp",
  "./images/project-fx.svg",
  "./images/project-website.svg",
  "./images/project-zaco.svg",
  "./assets/moon-sun-sprite.webp",
  "./audio/back.mp3",
  "./audio/hit.mp3",
  "./audio/jump.mp3",
  "./audio/pat.mp3",
  "./audio/view.mp3"
];

/* 离线时用来兜底的页面：优先首页，其次是缓存里任意一页 */
const OFFLINE_FALLBACK = ["./index.html", "./"];

/* 运行时缓存最多留多少条图片，超了从最早放的开始删 */
const IMAGE_CACHE_LIMIT = 120;

/* 清理不必每次写入都做：遍历上千条 key 是要花时间的。
   30 秒内重复写入只清一次。 */
const TRIM_INTERVAL = 30000;

/* ---------- 小工具 ---------- */
function abs(path) {
  return new URL(path, self.location.href).href;
}

function isCacheName(name) {
  return name.startsWith("hnyz-v");
}

/* 从缓存名里取版本号：hnyz-v20261211a → 20261211a */
function versionOf(name) {
  return name.replace(/^hnyz-v/, "");
}

/* 按名字挑出要保留的缓存：当前这版优先，其余按版本号从新到旧，
   只留 KEEP_VERSIONS - 1 个。旧格式（不是 hnyz-v 开头）不认识，
   交给 activate 一并清掉。 */
function pickKeep(keys) {
  const others = keys
    .filter((key) => key !== CACHE)
    .sort((a, b) => versionOf(b).localeCompare(versionOf(a)));
  return [CACHE, ...others.slice(0, KEEP_VERSIONS - 1)];
}

async function putSafe(cache, url, request) {
  try {
    const res = await fetch(request || url, { cache: "reload" });
    /* 只回收 200 的完整响应；opaque / 206 一律不要 */
    if (res && res.status === 200) await cache.put(url, res);
    return res;
  } catch (error) {
    return null;
  }
}

/* 写入缓存。带 ?r= 这种纯时间戳的地址先摘掉参数，
   否则样式表自愈重挂一次就多一条重复条目。 */
async function cachePut(cache, request, res) {
  try {
    if (!res || res.status !== 200) return;
    let key = request;
    const url = new URL(request.url);
    const params = Array.from(url.searchParams.keys());
    if (params.length === 1 && params[0] === "r") {
      url.searchParams.delete("r");
      key = new Request(url.href, { method: "GET" });
    }
    await cache.put(key, res);
  } catch (error) {
    /* 配额满、响应已被消费，都不影响这次请求 */
  }
}

/* 跨缓存找一份能用的：当前版本优先，然后从新到旧翻上一版。
   先按原地址精确匹配，再按「同路径、忽略 ?v=」找。 */
async function findInCaches(request) {
  const keys = (await caches.keys()).filter(isCacheName);
  const keep = pickKeep(keys);
  const ordered = keep.concat(keys.filter((key) => !keep.includes(key)));

  for (const name of ordered) {
    let cache;
    try {
      cache = await caches.open(name);
    } catch (error) {
      continue;
    }
    const exact = await cache.match(request);
    if (exact) return exact;
    const loose = await cache.match(request, { ignoreSearch: true });
    if (loose) return loose;
  }
  return null;
}

/* 图片缓存无限长会把存储撑爆（十几张帖子、头像、截图），
   超过上限就按放入顺序删最老的一批。 */
let lastTrim = 0;

async function trimCache(cache, force) {
  const now = Date.now();
  if (!force && now - lastTrim < TRIM_INTERVAL) return;
  lastTrim = now;

  try {
    const keys = await cache.keys();
    const images = keys.filter((req) => /\.(png|jpe?g|webp|avif|gif|svg)$/i.test(new URL(req.url).pathname));
    if (images.length <= IMAGE_CACHE_LIMIT) return;
    await Promise.all(images.slice(0, images.length - IMAGE_CACHE_LIMIT).map((req) => cache.delete(req)));
  } catch (error) {
    /* 清理失败不影响返回结果 */
  }
}

async function offlineDocument(cache, request) {
  for (const path of OFFLINE_FALLBACK) {
    const hit = await cache.match(abs(path));
    if (hit) return hit;
  }
  const hit = await cache.match(request, { ignoreSearch: true });
  if (hit) return hit;
  return new Response("离线，且这一页还没被缓存。", {
    status: 503,
    headers: { "Content-Type": "text/plain; charset=utf-8" }
  });
}

/* ---------- 档位：极致（2）不在后台预取扩展资源 ----------
   注意：极致档仍然正常加载它要用的图片、字体和音频，
   这里跳过的只是「装完 SW 主动替用户先下一遍」的那一批。
   页面在切档时把当前档位写进 hnyz-state 缓存，并 postMessage 一份。
   SW 激活时读一次：极致档的机器只看终端主页，没必要替图集、立绘、
   音效预付那几百 KB 到几 MB。 */
const STATE_CACHE = "hnyz-state";
const STATE_KEY = "./__hnyz_lite";
let liteTier = "0";

/* wait=true 时反复等一会儿：全新访客的第一次加载，页面里的 lite.js
   还没把档位写进 hnyz-state，SW 就已经激活。读不到就当成完整档，
   会把整批扩展资源预取下来；等最多 1 秒比猜错更划算 */
async function readTier(wait) {
  const tries = wait ? 4 : 1;
  for (let i = 0; i < tries; i += 1) {
    try {
      const store = await caches.open(STATE_CACHE);
      const hit = await store.match(abs(STATE_KEY));
      if (hit) {
        liteTier = (await hit.text()).trim() || "0";
        return liteTier;
      }
    } catch (error) {
      /* 读不到就当完整档 */
    }
    if (i < tries - 1) await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return liteTier;
}

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "lite") liteTier = String(data.tier || "0");
});

/* ---------- 安装：预缓存核心资源 ---------- */
self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);

    /* 分批 add，而不是 addAll：
       addAll 是「一个失败全部作废」，某个文件改名或 404 会让整个 SW
       装不上，也就没有离线能力。分批则允许个别失败，能缓多少缓多少；
       每批 8 个，也不至于一装就占满带宽、把首屏挤在后面。 */
    let ok = 0;
    for (let i = 0; i < CORE.length; i += INSTALL_BATCH) {
      const slice = CORE.slice(i, i + INSTALL_BATCH);
      const results = await Promise.all(slice.map((path) => putSafe(cache, abs(path))));
      ok += results.filter((res) => res && res.status === 200).length;
    }

    /* 一大半都下不到，说明这会儿网络根本不通。宁可这次装失败、
       继续用旧的 SW（缓存是完整的），也不要装一个空壳进来接管页面——
       空壳 + 弱网 = 满屏 504。 */
    if (ok < CORE.length / 3) {
      throw new Error(`precache failed: ${ok}/${CORE.length}`);
    }

    /* 新版本装好立即接管，不用等用户关掉所有标签页 */
    await self.skipWaiting();
  })());
});

/* 换版时把旧缓存里还能用的条目搬过来。
   带 ?v= 的是版本化资源，旧版内容不能混进新版本；
   图片、音频、字体这些没有版本号，文件本身没变，直接复制，
   省掉几十兆的重复下载，也让离线能力在新版装好的一瞬间就是完整的。 */
async function carryOver(cache, oldName) {
  let old;
  try {
    old = await caches.open(oldName);
    const keys = await old.keys();
    for (const req of keys) {
      const url = new URL(req.url);
      if (url.search) continue;
      if (await cache.match(req)) continue;
      const res = await old.match(req);
      if (res && res.status === 200) await cache.put(req, res);
    }
  } catch (error) {
    /* 旧缓存读不出来就算了，扩展预热会补上 */
  }
}

/* ---------- 激活：只清更老的版本 ---------- */
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const keep = pickKeep(keys);
    const older = keys.filter((key) => keep.includes(key) && key !== CACHE);

    const cache = await caches.open(CACHE);
    for (const name of older) await carryOver(cache, name);

    await Promise.all(
      keys
        /* 只清旧版本缓存。以前这里是 startsWith("hnyz-")，
           hnyz-state（档位小本子）不匹配 hnyz-v，会被一起删掉，
           激活后就再也读不到档位了 */
        .filter((key) => isCacheName(key) && !keep.includes(key))
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();

    /* 第二批不阻塞激活：激活完才有离线能力，图片晚几秒到没关系。
       失败也不影响已经装好的核心。串行 + 30ms 间隔，
       别和用户正在看的页面抢带宽。 */
    (async () => {
      await readTier(true);
      /* 极致档一张图、一段音频都不预取；中途切档也会在这里停下 */
      if (liteTier === "2") return;
      for (const path of EXTRA) {
        if (liteTier === "2") return;
        const url = abs(path);
        const hit = await cache.match(url);
        if (!hit) {
          await putSafe(cache, url);
          await new Promise((resolve) => setTimeout(resolve, 30));
        }
      }
    })().catch(() => {});
  })());
});

/* ---------- 工具 ---------- */
function isHTML(request, url) {
  if (request.mode === "navigate" || request.destination === "document") return true;
  return url.pathname.endsWith("/") || url.pathname.endsWith(".html");
}

function withTimeout(promise, ms) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      () => { clearTimeout(timer); resolve(null); }
    );
  });
}

/* ---------- 请求拦截 ---------- */
self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch (error) {
    return;
  }

  /* 跨域：giscus、GitHub API、外部图片，全部原样放行 */
  if (url.origin !== self.location.origin) return;

  /* 站内但不在作用域里的路径（理论上不该有），也放行 */
  if (!url.href.startsWith(ROOT)) return;

  /* 音频拖进度条会带 Range；缓存里是整段响应，喂不了分段请求，直接走网络 */
  if (request.headers.has("range")) return;

  /* 1. 页面：网络优先，弱网超时回退缓存 */
  if (isHTML(request, url)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const network = fetch(request).then((res) => {
        if (res && res.ok) cachePut(cache, request, res.clone());
        return res;
      }).catch(() => null);

      const fresh = await withTimeout(network, PAGE_TIMEOUT);
      if (fresh && fresh.ok) return fresh;

      /* 超时或失败：缓存里的页面立刻顶上。跨版本找，
         是因为换版后旧页面可能还在问旧地址。 */
      const cached = (await cache.match(request, { ignoreSearch: true })) ||
        (await findInCaches(request));
      if (cached) return cached;

      return (await network) || offlineDocument(cache, request);
    })());
    return;
  }

  /* 2. 带版本号的资源：缓存优先，URL 变即内容变 */
  if (url.search.includes("v=")) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const hit = await cache.match(request);
      if (hit) return hit;

      /* 这个版本号缓存里没有，只有两种可能：
         a. 刚发版，新 HTML 已经在问新地址 —— 必须问网络，不能拿旧版顶；
         b. 页面是旧的，问的是 ?v=老版本 —— 新缓存里当然没有。

         以前这里先跨版本捞同路径的旧文件顶上去，看似聪明，实际是
         2026-11 那次「顶栏挤成一团」的元凶：新 HTML 配上了上一版的
         style.css，按钮还是旧的尺寸，菜单键被挤出屏幕。
         版本号就是内容指纹，捞到别的版本等于给了份错的。

         所以现在改成：先问网络（3 秒），拿不到才用旧版救急。
         弱网/断网时行为跟以前一样，正常网络下永远不会新旧混搭。 */
      const fresh = await withTimeout(
        fetch(request)
          .then((res) => {
            if (res && res.ok) cachePut(cache, request, res.clone());
            return res;
          })
          .catch(() => null),
        VERSIONED_TIMEOUT
      );
      if (fresh && fresh.ok) return fresh;

      /* 网络不行了才跨版本捞。捞到只返回、不写回这个地址：
         旧 URL 每换一版就多一个，写进去只会堆一串永远用不上的副本。 */
      const rescue = await findInCaches(request);
      if (rescue) return rescue;

      /* 真没缓存也没网：给一个明确的失败，而不是空白 200 */
      return new Response("", { status: 504, statusText: "offline" });
    })());
    return;
  }

  /* 3. 其余静态资源：先给缓存，后台更新 */
  const isStatic = /\.(png|jpe?g|webp|avif|svg|gif|mp3|ogg|mp4|webm|ttf|otf|woff2?|json|xml|txt|webmanifest)$/i.test(url.pathname);
  if (!isStatic) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    /* 同样允许忽略查询串：样式表兜底重挂时会带 ?r=时间戳，
       这里能直接吃到缓存里那份，不用再赌一次网络 */
    const hit = (await cache.match(request)) ||
      (await cache.match(request, { ignoreSearch: true }));

    const network = fetch(request).then((res) => {
      /* data/repos.json 每天更新一次，也走这条：本次给旧值，下次给新值 */
      if (res && res.ok) {
        cachePut(cache, request, res.clone());
        trimCache(cache);
      }
      return res;
    }).catch(() => null);

    if (hit) return hit;

    const fresh = await withTimeout(network, ASSET_TIMEOUT);
    if (fresh && fresh.ok) return fresh;

    /* 缓存里没有、网络又慢：跨版本再找一次（上一版留下的大图、
       字体都在这里），还是不行才认输 */
    const rescue = await findInCaches(request);
    if (rescue) return rescue;

    /* 必须有兜底响应：返回 null 的话 respondWith(null) 会抛 TypeError，
       控制台里是一串看不懂的报错 */
    return new Response("", { status: 504, statusText: "offline" });
  })());
});
