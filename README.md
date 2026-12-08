# HNYZ · 衡南一中编程社

一个没有后端、没有构建步骤的社团官网。纯AI写 HTML / CSS / JavaScript，部署在 GitHub Pages。

<https://hnyzbcs.de5.net/>

> **关于 `*.min.css` / `*.min.js`**
>
> 页面引用的是压缩产物，源码是旁边同名不带 `.min` 的那份。改样式或脚本请**改源码**，
> 然后跑一次 `npm run minify` 重新生成产物——否则改了不生效。
>
> 这一步不是「构建」：它只做压缩，不打包、不转译、不改模块结构，产物文件名固定，
> 没有它就退回未压缩源码也照样能跑（把页面里的 `.min` 去掉即可）。之所以把产物
> 提交进仓库，是为了让 GitHub Pages 直出压缩好的文件——静态托管不会帮你压。
>
> `npm run check` 可以核对产物是否跟源码同步（CI 和提交前跑一下）。

---

## 功能实现

### 1. 页面

| 文件 | 作用 |
| --- | --- |
| `index.html` | 首页长页：首屏、关于、项目、活动、资源墙、FAQ、留言板、加入 |
| `arcade.html` | 街机厅：一台不滚动的机台，里面是一关能真跑真跳的横版游戏，撞方块看板块、水管通向三个试玩页 |
| `projects.html` | 全部项目，按成员折叠 |
| `member.html` | 成员主页，`?u=<GitHub 用户名>` |
| `gallery.html` | 图集，筛选 + 灯箱 |
| `dino.html` | 小恐龙天梯榜 |
| `arduino.html` | 点亮第一颗 LED：浏览器里的假 Arduino，能接线、能按按钮 |
| `zaco.html` | 猜数字试玩：真跑仓库里那段 `zaco.ino` |
| `drawfunc.html` | 函数绘图器试玩：显函数 / 极坐标 / 参数方程 |
| `halo.html` | 「光场」皮肤的独立页面，被 iframe 嵌入 |
| `404.html` | 任意错误路径的兜底页 |

所有页面共用 `css/style.css`（基础层）、`css/type.css`（排版）、`css/skins.css`（皮肤层）与 `js/skins.js`（切换器）。

`css/apple.css` 是默认皮肤的覆写层，排在所有样式之后加载。每一条规则都带
`html[data-style="default"]` 前缀（特异性 0,2,1），所以它只改苹果风，碰不到
终端 / 黑客 / 光环 / 黑白四条皮肤——那些皮肤自己的规则特异性更高，照旧压过它。
想退回蓝白风：把四个页面里的那行 `<link rel="stylesheet" href="css/apple.css">`
删掉即可，其余文件一个字都不用动。

覆写层不碰按钮和背景气泡：`.button` / `.nav-cta` 仍是蓝白风那套描边方块按钮
（`apple.css` 只在按钮范围内把几个颜色变量改回原值），三颗气泡也保持原来的强度，
没有被压淡或去饱和。

`css/touch.css` 排在 `apple.css` 之后，是**触屏专属的一小层**：整份文件包在
`@media (hover: none), (pointer: coarse)` 里，只把三处手指按不准的目标抬高
（卡片里的「复制」23px → 36px、画廊筛选 32px → 38px、首屏「天梯 →」33px → 40px，
外加成员卡的「个人主页」与被涂掉那句话），再补一条按下压暗的反馈。
桌面浏览器的渲染结果与加这层之前逐像素一致。

---

### 2. 五套风格（长页 `index.html` 默认终端）

| 值 | 名称 | 实现 |
| --- | --- | --- |
| `term` | 终端（主页） | `css/skin-term.css` + `css/term-tui.css`；没存过选择的访客默认落在这一套 |
| `default` | 苹果风（原蓝白） | `style.css` + `css/apple.css` |
| `hacker` | 黑客终端 | `skins.css` + `js/matrix.js`（代码雨） |
| `halo` | 光场 | `css/skin-halo.css` + `halo.html` iframe |
| `bare` | 棍木 | `skins.css` 末尾，整页只留风格按钮 |

**切换与持久化**

- 选择存在 `localStorage` 的 `hnyz:style`，各页面共用；没有该键时用 `term`。
- `js/skins.js` 暴露 `window.HNYZ_STYLE.apply(name)`，用 `document.documentElement.dataset.style` 驱动全部样式。
- 顶栏方块按钮打开 `<dialog>` 风格面板，支持点击、方向键、滚动吸附。
- 切换时整屏向上擦除（`.style-wipe`），换肤发生在幕布盖住之后；`prefers-reduced-motion` 下直接切换。
- 切到全屏皮肤（term / halo / bare）前记录滚动位置，切回普通页面时恢复。

**按需加载**

`js/skin-boot.js` 在 `<head>` 里同步插入当前皮肤的 CSS，其余皮肤在鼠标移到风格按钮时才预取；`HNYZCSS.ensure(name)` 供切换时兜底。

`js/skins.js` 另外按需创建：黑客风的 `matrix.js`、光场的 iframe、终端风的会话状态条。离开时全部拆除，不留后台动画。

**某一张样式表没到的时候**

九张 CSS 里少一张，页面不会白屏，但会"看起来像乱码"：`skins.css` 没到，顶栏按钮退回浏览器的灰方块；`personal.css` 没到，风格/主题图标变成空格子、首屏那句 `$` 提示失去字体与间距、被当成正文挤进段落（2026-11 在 360px 的手机上真实出现过）。

三层防护：

- **内联兜底**：四个页面的 `<head>` 里各有一段 `:where()` 写的最小样式，权重为 0，正式样式一到就被全覆盖，只在缺表时生效。主题按钮另外用内联 SVG 的太阳/月亮（`mask` 上色，跟着主题色走）兜底，不依赖任何字形或外链图——雪碧图 404、被拦、弱网卡住，格子里都是一个清楚的图标，不会是空白。
- **默认就有图标，雪碧图只是加分项**：`html:not(.sprite-ok)` 先画静态太阳/月牙；`skin-boot.js` 探到 `moon-sun-sprite.webp` 真的能解码，才挂 `sprite-ok` 换回那 60 帧变形动画。顺序反过来的话（图失败才画），弱网那几秒就是一个空白格子。
- **逐文件自愈**：`skin-boot.js` 在 `load` 之后逐个 `<link>` 体检——加载失败、`sheet` 为空、或 `cssRules` 读到 0 条，就把这一张按去掉版本号的地址重挂一次（带 `?r=` 时间戳，SW 会 `ignoreSearch` 命中缓存）。只补坏的那张，补过就不再补。

**顶栏在窄屏上不换行、不溢出**

七个按钮从 720px 开始收尺寸，480px 以下让音效和全屏先退场，386px 起改用 `clamp(30px, 9vw, 38px)` 跟视口一起缩，340px 再收一档。品牌那一截是 `flex-shrink: 1` + `min-width: 0`，文字过长时省略而不是把按钮组顶出屏幕——手机把系统字号调到"特大"时，挤出去的就是菜单键，右边缘只剩半截三条横线。

**默认皮肤的底色与气泡**

- 背景是一条纯色（`--bg`），**不在 body 上平铺任何图案**：平铺在长页面上会变成一层灰噪点。
- 装饰是三张气泡图：`images/decor/bubble-a/b/c.svg`（蓝 / 青 / 紫），深色另有一套 `-dark`。圆心都压在视口外，只露一部分，正文区域永远是空的；手机缩到 220–340px。
- 为什么用 SVG 而不是位图：这种「大面积柔光 + 很淡的边」的低对比长渐变，位图的 alpha 只有几十级，放大后是一圈圈色带（WebP 更明显）；SVG 交给浏览器栅格化，渐变自己会抖，单张不到 1KB。重生成用 `scripts/make-bubbles.py`。
- 辅色收在变量里：`--cyan` / `--indigo` / `--violet` / `--mint`。它们只出现在小面积上——标题后半句、主按钮、四个统计数字、四张关键词贴纸、小节编号、封面角标；底色和卡片仍然是白。
- 换底色只改 `--bg` 和三张 SVG 里的 `stop-color`，不用动组件。
- 手机端：首屏圆环挪到右上角外沿只露一段弧，两个按钮横排，首屏能完整看到四张统计卡和四张贴纸。

**皮肤覆盖范围**

`skins.css` / `skin-term.css` 覆盖顶栏、按钮、卡片、表单、FAQ、项目卡、成员页、图集、页脚、桌宠。图集页的深蓝底板与白色卡片也各有对应版本，不会在暗色皮肤里留一块亮斑。

新增皮肤：加一个 `[data-style="xxx"]` 变量块，按现有皮肤补齐组件覆盖，在 `skins.js` 的 `STYLES` / `LABELS` / `NAMES` 和面板模板里登记；需要独立 CSS 时写进 `skin-boot.js` 的 `SKINS`。

---

### 3. 首页的终端工作台（`term`）

`js/term-tui.js` + `css/term-tui.css`。终端风下**首页与内页都用它**，其他四套皮肤完全不受影响——开关在 `js/skins.js` 的 `syncTerm()` 里，只在 `data-style="term"` 时拉起。

- **按页换板块**：首页是「概览 / 关于 / 作品 / 加入」四块；`projects` / `gallery` / `member` 各有一套三板块，由 `PAGES` 按 `location.pathname` 选；不认识的页面（`dino.html`）`usePage()` 返回 `false`，维持原排版。`BLOCKS` / `GRIDS` 是可变的，原值留在 `INDEX_BLOCKS` / `INDEX_GRIDS`，关掉时复位。
- **内页不重画内容**：`SLOT_SEL` 把 `.archive-head` / `.project-toolbar` / `#project-groups` / `.gallery-filters` / `.gallery-board` / `#member-hero` / `#member-projects` 这些**本来就在被 `main.js` / `gallery.js` / `member.js` 持续更新**的节点整块搬进方块（`fillSlots()`），关掉时按记录的原位（parent + nextSibling）放回（`returnSlots()`）。好处是数据、筛选、灯箱、骨架屏全都照旧工作，不用写第二套渲染。
- **布局**：左栏板块（首页四块、内页三块），中区 12 列方块矩阵，右栏当前板块的方块索引，底部命令行与状态条。
- **方块**：`tile(编号, 标题, 列数, 角标, 内容)`，每块用 `--c` 指定占几列（7+5、5+4+3、8+4、4+4+4），行高 `minmax(min-content, 1fr)`。
- **切换板块（路径动画）**：`js/term-tui.js` 在 `.tty` 上量**一条**带 7px 圆角的折线，起点就落在**新编号本身**——竖排取标签右缘中点、横排取标签底边中点。线从新标签出发，跨出导航栏、拐进中区标题条、贴着下沿横走，末端向下扎进内容区。**旧编号不参与这条线**：换板块的落点始终是新标签，原先「旧标签 → 新标签」那一段已经删掉，不再从旧地方起步绕过来。整条路径一条 ease 曲线走完（`len * (1 - (1-t)³)`）；「新内容什么时候换」由反解 `easeInv(lenNav / len)` 得出，夹在 60–190ms —— 线跨出导航栏的那一刻，矩阵与标题才开始换，「选中」和「换页」分成先后两拍。三层叠画：7px 淡光晕、1.5px 主线、3px 彗尾；8px 方块光标用 `getPointAtLength` 沿路径跑，到终点炸开一个 16px 方框。时长按总长算（320–540ms），`stroke-dashoffset` 由 rAF 逐帧推进而不是 CSS transition。旧矩阵 0.14s 淡出，新方块按 12–14ms 错峰从下方浮起。手机横排标签条时同样从新标签往下走，内容区支持左右滑翻板块。`prefers-reduced-motion` 与轻量模式直接切，不画线。
- **命令行**：`overview` / `about` / `work` / `join`、`0-3`、`[` `]`、`h` `l`、方向键；别名 `main` `build` `git` `man` `sched` `faq` `msg` `ssh`；还有 `ls` `whoami` `clear` `help`。
- **Deepy 鲸鱼**：`data/deepy.json` 存 42×30 的七组帧，离屏 canvas 预渲染 + `drawImage` 播放；静态首帧 `images/deepy/idle.webp` 兜底，待机随机插播。
- **点鲸鱼巡游**：正常档点一下，鲸鱼从方块里游出去，约 1.6–3.4s 再回原位。**路线每次点都重新掷**：兜圈子（环心偏移、2–6 个拐点、只绕 0.55–1.15 圈、顺逆时针随机）与贴顶横穿（横穿高度、两端落点随机）两种走法随机挑，所以同一只鲸鱼不会两次走同一条线；所有拐点都夹在内容区可用框里，不会游出画布或被顶栏切掉。曲线是 Catmull-Rom 转贝塞尔。整屏一张 `.tty-whale` canvas，身后拖 160px 渐隐尾迹和几颗上浮气泡；被它从头顶蹭过的方块会沉一下再弹回（`is-kicked`）。轻量 / 极致 / 减弱动效下不游，只换个表情。
- **矩阵视差**：指针在终端里移动时，`.tty-grid` 绕 X/Y 轴轻微倾斜（≤2.6°），每块再按离中心远近做 0–4px 的错位，像一块有厚度的板。阻尼用 rAF 补间，停下就自动停帧；`@media (hover: hover) and (pointer: fine)` 才开，轻量 / 极致 / 减弱动效一律不倾斜。方块的浮起与碰撞改用独立的 `translate` 属性，把 `transform` 留给视差，两者不打架。

---

### 4. 项目数据

**三层数据源**

1. `localStorage` 的 `hnyz:github-repo-cache:v1`（10 分钟 TTL，最多 40 条）。
2. `data/repos.json`：GitHub Actions 每天 21:17 UTC 抓一次的静态快照，不消耗访客的 API 额度。
3. `https://api.github.com/repos/{user}/{repo}`：前两层都没有这个仓库时才实时请求。

三层都失败时渲染降级卡片，页面不会空白。卡片角标说明当前来源：`每日快照` / `本地缓存` / `实时接口` / `部分降级` / `刚刚刷新`。

**项目清单**

只改 `js/members.js` 的 `HNYZ_MEMBERS`：

```js
{
  user: "ghxiaochi",          // GitHub 用户名
  repo: "club-website",       // 仓库名
  coverImg: "images/x.svg",   // 可留空，自动生成网格占位图
  title: "社团官网 HNYZ",      // 卡片标题
  desc: "本地简介",            // 仓库没写 About 时兜底
  language: "CSS",            // API 不可用时降级显示
  external: true              // 可选：外站项目，不请求 API
}
```

首页取前 6 个；`projects.html` 按 `user` 分组，展开某位成员时才请求他的仓库。

**只在成员页出现的作品**

有些项目不是自己的仓库（同学的作品），又不该跑到首页和「全部项目」里，也不该出现在别人的成员页上。这类写在 `js/members.js` 的 `HNYZ_MEMBER_EXTRAS` 里，`member.js` 会把它们追加到对应成员的仓库卡片后面：

```js
window.HNYZ_MEMBER_EXTRAS = {
  vveyin: [                                      // key 是成员页的 ?u=
    {
      owner: "someone",                          // 卡片上显示的 @作者
      repo: "some-project",                      // 仅作标识
      title: "同学的某个作品",
      coverImg: "images/project-something.webp",
      desc: "一句话介绍",
      language: "JavaScript",
      link: "https://example.github.io/some-project/"  // 有 link 就不请求 API，按钮写「打开网站」
    }
  ]
};
```

`link` 存在时会跳过 GitHub API，卡片底部只保留语言，不显示空着的星标 / fork 数。

**在成员页里直接打开（iframe 内嵌）**

有些作品更适合直接放在页面里听、直接玩，而不是让人点走。这类写在 `HNYZ_MEMBER_EMBEDS`，`member.js` 会在「这个成员的作品」之前单独排一块，外框是一条地址栏加一块视窗：

```js
window.HNYZ_MEMBER_EMBEDS = {
  ghxiaochi: [
    {
      title: "Warma 音乐放映室",
      desc: "一句话说明，会显示在区块标题下面",
      src: "https://fargoyu.github.io/warma-music-room/",   // 被内嵌的地址
      label: "fargoyu.github.io/warma-music-room",          // 地址栏文字，缺省取 src 的域名
      coverImg: "images/project-warma.webp",                // 轻量模式下盖在视窗上的封面
      height: "74vh"                                        // 可选，视窗高度；缺省桌面 84vh、手机 640px
    }
  ]
};
```

- 区块右上角留一个「新窗口打开 ↗」，想全屏看的人有出口。
- 外框的边框、圆角、底色全用站点的设计变量，四套皮肤、深浅色自动跟着变。
- `iframe` 带 `loading="lazy"`；**轻量模式**（`html[data-lite]`）下不自动下载，先盖一层封面，点一下才真正加载——播放器里是十二首歌加一堆动画数据，不该让 2G 的人替它付钱。
- 被内嵌的站点不能带 `X-Frame-Options: DENY` 或 `CSP frame-ancestors`，否则浏览器会直接拒绝显示。

**一键刷新**

`js/repo-sync.js` 监听顶栏的圆形箭头按钮：跳过快照与 10 分钟缓存，直接向 GitHub 拉全部仓库，写回同一个缓存键。

- 点下去先弹进度（`0 / 5 · 正在刷新`），不等网络；3 秒没回会补一句「网络有点慢」。
- 每个仓库同时问 `api.github.com` 和 `ungh.cc` 镜像，谁先回先用谁：镜像通常 300ms 内到，卡片立刻更新；api 后到再补 language 这类镜像没有的字段。
- 单个仓库回来就单独重画那张卡（`hnyz:repo-updated` → `patchCard`），只改文字不重建 DOM，封面不闪；全部回来后 `hnyz:repos-synced` 只补一次状态角标。
- 并发上限 10，五个仓库一次发完，不再分两批。
- 撞上 403 限流只提示，不删除已有数据。

---

### 5. 图集

`js/gallery-data.js` 是清单：

```js
{
  src: "images/gallery/meme-01.webp",          // 原图，灯箱用
  thumb: "images/gallery/thumb/meme-01.webp",  // 560px，网格用
  title: "这支笔", tag: "梗图", w: 1080, h: 1172
}
```

- 网格加载 `thumb`（长边 560px，约为原图 43%），点开灯箱才要 `src`。新图记得跑一遍 `python3 scripts/make-thumbs.py`。
- 首屏只加载前 4 张，其余用 `IntersectionObserver` 在进入视口前 300px 时再给 `src`；占位靠 `w` / `h` 撑住，不抖。
- 灯箱先显示已经缓存好的 `thumb`，原图到了再换上，中间不白屏；方向键 / 左右滑动翻页，`Esc` 关闭，底部显示「3 / 14」。
- 筛选按钮只切换 `hidden`，不重建 DOM。

---

### 6. 成员主页

`member.html?u=ghxiaochi`。`js/member.js` 从 `js/members.js` 读取：

- `HNYZ_MEMBERS`：这个人的仓库，渲染项目卡。
- `HNYZ_PROFILES`：横幅文案（`kicker` / `title` / `desc` / `intro`）、个性色 `accent`、贴纸 `sprites`、外链 `link`、点击简介才显示的 `secret`。

没有该用户时显示兜底文案与返回入口。

内嵌作品（`HNYZ_MEMBER_EMBEDS`）是一条 19.5:9 的「屏幕」：外框、地址栏、LIVE 灯都跟着皮肤走。那个第三方播放器自己就要拉十兆图，所以**三种加载策略**：

| 场景 | 行为 |
| --- | --- |
| 正常 | 先立一块深色等待层（呼吸点 +「正在准备放映室…」），页面 `load` 之后再 `requestIdleCallback` 才挂 `src`；点等待层可立即催加载 |
| 轻量 / 极致档，或 `saveData` / 2G | 盖一层封面，点一下才加载，并写明「播放器有十兆，按需加载」 |

改前它在首屏同步下载，本地 `load` 被拖到 3.6s，1.6Mbps 模拟网下要 **58.9s** 才 `load`；现在同样条件 **4.4s**，6 秒内只下 1.5MB 而不是 11.5MB。

---

### 7. 小恐龙天梯

- `dino.html` 是街机式跑道，`js/dino.js` 驱动；首页与内页的页脚也各有一条自动模式的小跑道。
- 页脚跑道只在进入视口前 600px 才注入 `dino.css` 与 `dino.js`（88KB），首屏不为它付费；**终端风首页（TUI 盖住整张纸带）不注入**，切回纸带风时再补上——恐龙在看不见的地方跑就是空转。页脚跑道也不再注册全局键盘监听。
- `dino.html` 的手动局一进来是**静止待机**，不空跑：只画一张静态画面、不起 `requestAnimationFrame`，按空格或点画布才 `resetRun()` + 启动循环，提示语同时从「开始」换成「起跳」。
- 榜单 `data/ladder.json` 由 `.github/workflows/ladder.yml` 汇总标题带 `[DINO]` 的 Issues 生成，分数有上限与去重。
- 提交入口在 `dino.html` 的说明区，按模板开 Issue 即可。
- 彩蛋全按**积分**触发，没有等级：800 分之后每 16~24 秒放一颗无敌星；2000 分天降陨石，一局只演一次，点「时间回溯」重开。

---

### 8. 留言板

`js/guestbook.js`，giscus + GitHub Discussions。

- 滚动到留言区附近才插入 giscus 的 `<script>`，首屏不加载第三方 iframe。
- 把当前皮肤 / 主题映射成 giscus 主题，切一次跟一次。
- 监听 `postMessage` 拿高度与错误；没有 Discussion 时提示「发第一条」。
- giscus 只认 GitHub 登录，所以留言框下面固定一条替代路径：复制群号或发邮件，由社团代贴。不为了留言逼人注册账号。

换仓库或分类：去 [giscus.app](https://giscus.app/zh-CN) 重新生成，替换 `guestbook.js` 顶部的 `data-repo` / `data-category-id`。

---

### 8.5 三页试玩（`arduino` / `zaco` / `drawfunc`）

这三页共用一个自己写的 C 子集解释器，没有后端、没有编译器、没有 npm 依赖：

- `js/sketch-core.js` 是那台解释器：`tokenize()` → `parse()` → `new Interpreter()`。
  支持 `setup/loop`、变量与函数、`if/else`、`for/while`、`return/break/continue`，
  以及 `pinMode/digitalWrite/analogWrite/delay/digitalRead/analogRead/millis/
  tone/noTone/servoWrite/random/map/constrain` 这些 Arduino 常用函数。
  它**不**支持指针、结构体、类、模板、数组下标以外的复合类型——写超出范围的
  语法会抛一句中文报错，页面把它显示在状态栏，不会白屏。
- `js/breadboard.js` 管接线：37 个焊盘（数字排针、电源排针、两根地轨、四个元件的
  两端），点两下连一根线，用并查集算连通性。`pinOf()` 要求「一端接信号脚、
  另一端接地」才算接对——只接一根线，灯不会亮，按钮也读不到。
- `js/arduino.js` 是那半块板子：把解释器每帧吐出来的事件写进 SVG（LED 亮度、
  蜂鸣器波纹、舵机角度）。按键**由人按**，代码里 `digitalRead()` 读的是
  `interp.digitalIn[2]`——不按就是高电平，按下去才变低。
- `js/zaco.js` 把 `ghxiaochi/zaco-guess-number` 里的 `zaco.ino` 原样嵌进来跑，
  连 `while(1)` 那个恶搞循环都照旧：机会用完以后每按一次键多一句数落。
- `js/drawfunc.js` 带一个独立的数学表达式解析器（**不用 `eval`**），支持隐式乘法、
  `^` 右结合、`sin/cos/ln/log/sqrt/...`，三种模式共用同一套采样与断线处理。
- `js/wiring-share.js` 是接线码：接好一桌线以后点「接线分享」，拿到一段
  `HNYZ1.D:9-T:led9:a,D:GND1-T:led9:b`。发给同桌，他贴进来点「还原」就连成一模一样的。
  没有后端、不上传、不写 localStorage——它只是一段字符串。`parse()` 认 `=`、`>`、`~`
  当分隔符，端点首字母大小写随意，认不出来返回 `null` 让页面说人话，不抛异常。

三页都不进 service worker 的预缓存主批次以外的地方，`lite` 极致档下直接隐藏
（`html[data-lite="2"] .ard{display:none}` 同理）。

### 8.6 街机厅（`arcade.html`）

`arcade.html` 是**单独一页**，整屏不滚动，一台机台：上面是灯箱，中间一块 16:9 画布，
下面是操作台。它不占首页，也不进任何一套皮肤 —— 长页 `index.html` 与五套风格照旧。
游戏跑在 canvas 上，没有引擎、没有 npm 依赖；长页上的每个板块都藏在关卡里。
入口有两个：导航栏的「街机厅」，以及风格面板里第六张卡（点了直接跳过去，不是第六套皮肤）。

- 关卡写在 `js/arcade.js` 的 `LEVELS` 表里：主关 200 格长、五个坑、六段浮空砖台、
  **十二个问号方块**、三十四枚金币、十四只地面怪、六只飞行怪、五根水管，
  中途第 100 格有检查点，终点旗杆在第 194 格。改关卡只动这张表，不用碰渲染与物理。
- **五根水管各通向一段短关**（`LEVELS` 里的 1-A ~ 1-E，60~68 格）：站上管口
  按 ↓ 进短关（1-A 宽路入门、1-B 有摆动踏板、1-C 坑多、1-D 灯与硬件、1-E 跑跳密集），
  短关尽头有一根出口水管，站上去按 ↓ 回到主关原地。这五段短关同时是五个试玩页的入口
  （arduino / zaco / drawfunc / halo / dino），关底给出一个按钮直接跳过去。
  加新短关只要往 `LEVELS` 里 push 一个 `makeSub({...})`，再在主关 `pipes` 里加一根指向它的水管
  —— `checkpoint` 默认取 `floor(cols/2)`、`zones` 默认整关一个天空，不写也行。
- **十二个问号方块撞开只浮一行字**，不弹窗、不暂停、不跳页：方块上方飘出一句
  该板块的摘要（前九个对应首页原本的九个板块 HOME / ABOUT / DOING / PROJECTS /
  SCHEDULE / WALL / FAQ / GUESTBOOK / JOIN），人照旧站在关卡里、照旧能动。
  原来那套「切进房间、正文逐字打出、按键回原处」的 `ROOMS` / `openRoom` /
  `dismissRoom` / `drawRoom` 已经整个删掉 —— 玩的人只想跑，不想被一段话拦住。
- 通关横幅按关区分：主关写「主关通关」，五个短关各写「1-A 通关」这种，
  由 `clearTitle()` 取 `level.name` 去掉 `WORLD ` 前缀拼出来。
- 手感参数是实测定的，不是拍的：`SPEED=150` / `ACCEL_GROUND=1500` / `JUMP=-392` /
  `GRAVITY=980` → 跳高 4.13 格（74px）、滞空 0.78 秒、水平 108px（6 格），
  正好跨过 4 格宽的坑（72px），头顶能撞到第 10、11 行的砖。
  **所以砖块只放 10/11 两行、浮空台统一放第 12 行**——放高了一格就只能是
  「跳上去撞一下、站不住」。改这几个数要连砖块行号一起改。
- 机制：可碎砖（顶碎）、给币砖、**弹簧**（`SPRING_VY=-640`）、**尖刺**（`hazards`，
  掉一条命）、**带刺怪**（`spikers`，不能踩，只能躲）、**五块摆动踏板**（`movers`，
  x/y 轴往返）、三段天空色调（`zones`：dawn / day / dusk）、检查点、通关结算。
- **水管是有碰撞体积的**：`buildWorld()` 里把每根水管的 2×2 格写进 `solid` 网格，
  所以站得住、左右撞不穿；`tryEnterPipe()` 只负责判定「人踩在管口上并按了 ↓」，
  不卡 `onGround`（刚落上去那一帧按下去也该进得去）。
- 动效：粒子池（`MAX_PARTICLES=220`，金币、踩怪、受伤、弹簧、通关各一套颜色）、
  屏震（`camera.shake`）、方块被顶的正弦位移、三层视差远山 + 像素云、
  金币浮动、旗帜摆动。
  **人物不做帧动画**：玩家只用 `C.PLAYER` 一帧，靠 `player.dir` 翻转方向
  —— 两帧交替看起来不是跑步，是两个人在闪。敌人则各有各的帧循环（见下）。
- 画面性能：整条地面（3024×54）在启动时预渲染进离屏 canvas，每帧一次 `drawImage`；
  碰撞检测复用同一个 `scratch` 对象。实测 `drawImage` 从 118.8 次/帧降到 23.8 次/帧。
- 像素素材来源（`images/arcade/`，每一行来自不同作者，许可证文件随图提交）：

  | 图集行 | 内容 | 素材 | 作者 | 授权 |
  |---|---|---|---|---|
  | `chars.png` 第 0 行 | 玩家（武士） | [Samurai [Animated]](https://opengameart.org/content/samurai-animated) | DezrasDragons | CC0 |
  | `chars.png` 第 1 行 | 走地怪（恶魔，6 帧跑循环） | [Red Demons](https://opengameart.org/content/red-demons-animated-classic-hero-edit) | Umz | CC0 |
  | `chars.png` 第 2 行 | 飞行怪（蝙蝠，4 帧拍翅） | [Enemy Galore I](https://opengameart.org/content/enemy-galore-i) | Admurin | **CC-BY 4.0** |
  | `chars.png` 第 3 行 | 刺球（史莱姆，6 帧刺伸缩） | [Enemy Galore I](https://opengameart.org/content/enemy-galore-i) | Admurin | **CC-BY 4.0** |
  | `tiles.png` | 地形 | 手画的 18×18 | 本社 | — |
  | `background_*.png` | 三段夜色 | [Kenney](https://kenney.nl/) *Pixel Platformer* 重映射 | Kenney | CC0 |

  CC-BY 4.0 的两行**必须署名**：站内 `arcade.html` 页脚已列出作者与出处，
  改动说明（裁帧、重排、蝙蝠调色板重映射）写在 `images/arcade/LICENSE-Galore-CC-BY-4.0.txt`。
  重新生成：`python3 tools/build-samurai-sprites.py`（玩家）与
  `python3 tools/build-enemy-sprites.py`（敌人，只重排第 1~3 行）。
  水管在素材里没有正对立管，是 `drawPipe()` 按同一套色板程序化画的。
- **配色换成了黑底霓虹**（原来那套是白天草原）。做法是**只换 RGB、不动尺寸和形状**：
  `images/arcade/*.png` 是线上用的，`*.orig.png` 是换色前的原件（页面不引用、
  SW 不预缓存），重新生成跑 `python3 tools/recolor-neon.py`，`--check` 只校验不写、
  有像素没映射到就返回 1。因为网格坐标一个像素都没动，`T` / `C` 两张下标表不用改。
  工具链是纯标准库：`tools/pngio.py` 读写 PNG（支持 1/2/4/8 位深），不依赖 PIL。
  画布内自绘的东西也跟着换了：三段天空改成三套夜色（dawn / day / dusk）、
  远山与云改成冷色半透明、碎砖粒子用 `#ff2e88`（否则跟地面同色看不见）、
  HUD 数字改 `#b6f5ff`。
- 声音：`audio/bgm-loop.mp3`（CC0，NES 风循环，进游戏才起）与 `audio/clear.mp3`
  （通关小号，播完即弃）。顶栏有一个「声音 开/关」按钮，写 `aria-pressed`；
  切到后台自动暂停 BGM；通关时 BGM 压低到 0.12 给小号让位，重开复原。
- 触屏：操作台**只在 `pointer: coarse` 下出现**（桌面不摆）。左手是**摇杆**
  （`[data-arcade-stick]`，118px 底盘 + 52px 握把，死区 0.22，过死区线性放大到满量程），
  右手**四键**：斩（slash）、冲刺（dash）、进（下）、跳（上）。`pointerdown` 里
  `setPointerCapture` 让手指滑出按键也不断；松手靠 `pointerup` / `pointercancel` /
  `lostpointercapture` 三个事件一起兜（少一个，人物就会一直跑）。摇杆是连续量、
  键盘是开关量，`step()` 里取绝对值大的那个，两边同时推不互相覆盖。
  按键 `touch-action:none` + `-webkit-touch-callout:none` 防误触菜单与双击缩放；
  按下给 8ms 震动（能震才震）。画布上点一下只负责「起声音」，不再抢方向。
  整机台 `.cab-body` 是 `100dvh` + `overflow:hidden`，画布高度由 flex 吃掉剩余空间、
  宽度按 16:9 反推并封顶，所以横屏矮屏、竖屏、超窄屏都是一屏装下、不出滚动条。
- **外框是纯 CSS 的街机柜**（js 一行没碰）：顶部 marquee 灯箱（`text-shadow` 做灯管）、
  两侧深色侧板（10 段横向渐变，外缘 `#05080d` 收进 `#33465c` 高光条再回到 `#0d1520`）、
  底部控制台面板把摇杆和四键托住（`linear-gradient` 顶面受光、前沿更暗、
  `inset` 高光压边），整体 `border-radius: 5px 5px 20px 13px` 的不对称圆角 +
  `box-shadow: 4px 4px 0` 的硬阴影。侧板用**固定暗色不跟主题走**——它是机柜的物理材质，
  不是 UI 表面；浅色皮肤下这块暗边正好把机台从页面里框出来。
  键帽是**浅色不透明塑料**（`#f0f4f8` → `#dbe3ec`）配 3px 硬阴影当厚度，
  按下去 `translateY(3px)` 且阴影收掉，像真按到底。
  触屏下侧板收到 9px（竖屏 390px 上 14px×2 等于画面的 7%），矮屏横屏再收到 8px
  并把屏幕边框从 6px 减到 4px。
- **CRT 三层后期**，全都每帧现算、**不用 `getImageData`**（那条路太慢）：扫描线是
  一张 1×3 的离屏图案 `createPattern` 平铺（`rgba(0,0,0,0.38)` 只占 1/3 高度，
  整幅铺的时候 `globalAlpha=0.42`，等效约 0.13）；色差是把整帧用
  `globalCompositeOperation="source-in"` 剪影染成 `#ff2e88` / `#00f0ff`
  各画一张、`lighter` 叠在 ±1 设备像素上（`globalAlpha=0.16`）；
  故障抖动每 2.2~6.7 秒抽一次、持续 0.06~0.18 秒，把当前帧拷进离屏 canvas
  再横切 3~5 条各偏移 −4~4px。
  这里要在 `renderScene()` 和 `applyPost()` 之间来回画，所以 `frame()` 被拆成
  `renderScene(now)`（原来那套 save/shake/drawWorld/drawFloatText/drawHud/drawOverlay/restore）
  加 `applyPost(dt)`，`frame()` 里顺序调用。
- 后期**可关**：顶栏「画面 开/关」按钮（`[data-arcade-crt]`）翻 `crt.on`，写
  `aria-pressed`；`lite` 极致档（`html[data-lite="2"]`）下 `applyPost()` 第一行就 return，
  按钮自己也 `hidden`。关掉时会把画布清一次再重画，否则扫描线残留在屏上。
- 无障碍：canvas 是 `role="application"` 带长 `aria-label`；碰撞与得分写进
  `aria-live` 状态行；`prefers-reduced-motion` 下金币不晃、方块不弹、粒子仍留但不抖。
  机台页不放长文说明：`arcade.html` 里的 `.arc__legend` 已删，原来的十二块内容
  现在只以「撞开方块浮一行字」的形式出现。
- 图集加载失败会加 `.arcade--failed`、收掉画布与操作台、留一句提示，不留半截残骸。
- `arcade.html`、`css/arcade.min.css`、`js/arcade.min.js`、五张图集、两条音频
  （`bgm-loop.mp3` / `clear.mp3`）**全在 `sw.js` 的 `EXTRA`** —— 街机是单独一页，
  从导航或风格面板跳进去才用得上；没进去玩的人不该为它在装 SW 时先占一趟带宽。
  真进去了会被运行时缓存接住，第二次秒开。
- 调试口：`window.HNYZ_ARCADE` 有 `press(name,on)` / `tick(dt)` / `place(col,row)` /
  `restart()` / `closePanel()` / `stick(v)` / `state`（含 `axis`），测试脚本靠它模拟按键、
  推摇杆与瞬移，不必真跑一场。
  `state.pipes[].solid` 专门用来断言「水管真的写进了碰撞网格」。

### 9. PWA 与离线

- `manifest.webmanifest`：名称、图标、主题色、`display: standalone`。
- `sw.js`：`VERSION` 控制缓存名，发版必须改。
  - 安装时分两批：`CORE`（页面、基础 CSS/JS、字体、图标、数据）与 `EXTRA`（皮肤、按需脚本、角色图、图集、音频、**街机厅整页**）。`EXTRA` 串行补，失败不影响安装。
  - 页面网络优先，4.5 秒超时回缓存；带 `?v=` 的资源缓存优先；其余静态资源 stale-while-revalidate。
  - 带 `?v=` 的资源，缓存里没有这个版本号时**先问网络（3.5 秒）**，问不到才跨版本捞旧文件救急。顺序不能反：先捞旧文件会让「新 HTML + 上一版 CSS」凑一起，顶栏按钮还是旧尺寸，菜单键被挤出屏幕——版本号就是内容指纹，借用别的版本等于借错。
  - 换版只清更老的，保留最近两版：旧页面问旧 `?v=` 时按同路径借上一版顶一下，不会退成裸 HTML。
  - 图片、音频这些不带版本号的文件在激活时从旧缓存搬过来，换版不重复下载。
  - 跨域请求（giscus、GitHub API）不缓存。
- 皮肤 CSS 与按需脚本不在 `CORE` 里，离线切到没访问过的皮肤可能缺样式；访问过一次就会被运行时缓存接住。

---

### 10. 页面级小功能

| 功能 | 实现 |
| --- | --- |
| 深浅色 | `js/theme.js`，`hnyz:theme`，黑客风强制深色 |
| 音效开关 | `js/sfx.js` + `audio/`，状态存 `hnyz:sound` |
| 全屏 | `js/fullscreen.js`，`requestFullscreen` |
| 桌宠与校徽 | `js/pet.js`、`js/avatar-pet.js`；常驻的左下角头像在 ≤560px 收起，但首页那颗「召唤」出来的照常显示。台词库 120 句，按板块分五套（首页 / 关于 / 项目 / 资源 / 成员），切页面或带 `#about` 进来就换一套，第 100 下触发暴走 → 墓碑彩蛋 |
| 染色区 | `js/ink-slot.js` + `css/ink-slot.css`：视口右侧一张竖槽小卡片（默认 36px、终端风 30px，离右边留 10px 缝，免得被当成滚动条），六格墨 + 竖排渐变 `INK` + 余量条。**默认整站没有轨迹**，指针划过（或点一下、键盘聚焦）才算蘸上墨，六格依次亮成六种颜色；墨水按秒烧，**约 12 秒**，格子一格一格灭，烧完自动回到无轨迹状态，回来再蘸一次。换页时剩余墨水写进 `sessionStorage`，翻页不会白蘸。**整块东西不带任何文字、不自己晃、不自己呼吸**：没墨时只有**六格留着六种颜色的淡影**，每 6 秒从第一格到第六格依次注满、再从第一格开始依次退回，全满后静止三秒多；余量条在空态整根收起（高度也收，卡片不留一截空底），蘸满时随墨一起长出来。**触屏（手机、平板、触摸本，按 `pointer: coarse` 判）同样显示这条槽、同样默认没有墨**：手指点一下或者从槽上划过去才蘸；视觉宽度不动，靠伪元素把**可点范围撑到 45px**（手指没那么准也点得中）；计时只在手指真的在屏幕上动的时候走，手指一抬立刻停住，没有触摸时一滴墨都不流。性能上：不挂 `backdrop-filter`（滚动时不必每帧重算背景模糊）、悬停只做 `transform: scale` 不动宽度（不触发布局）、动画只改 `opacity`、烧墨时 class 只在格数变化才写。`lite` 与 reduced-motion 下墨槽整个收掉 |
| 鼠标轨迹 | `js/cursor-trail.js`：终端风与默认皮肤下，指针走过的地方撒彩色方块（桌面 12px / 手机 10px，不透明度 0.82），**前提是墨槽里还有墨**（`window.HNYZINK.active()`），没墨时画布空转一帧就停。生成挂在帧循环里，分两档节奏：**移动中每 45ms 一块**（间距 = 速度 × 0.045s，1200px/s 时约 54px，点多才连得成轨迹），**停住后每 190ms 一块**；间隔本身带 ±30% 随机，不像节拍器。**移动中只沿轨迹法线起伏 ±4px 起、最快到 ±9px**，切向不加偏移，所以方块严格落在路径上，轨迹看得清、只有轻微上下波动；**停住时不扩散、不漂移**，只让落点在光标处 ±12px 内抖动，方块一个个从原地冒出来。上限分两档：**移动中同时 10 块、停住后收到 6 块**；到顶时最老的块标记为淡出，90ms 内从当前透明度收到 0，不硬删、不会啪一下消失。每块最长活 0.8 秒 ±16%，**消失只有一种方式——原地淡出，不缩小**；颜色取 GitHub Primer 的六个亮色（蓝紫粉绿橙青），随机取、只保证不与上一块撞色。**触摸滑动同样有**：手机上浏览器一接管滚动就发 `pointercancel`、`pointermove` 全停，另挂了一条 `touchmove` 通道。**竖划滚动也不再断墨**：iOS 在滚动接管后会停止派发 `touchmove`，横划不触发滚动所以一直正常，竖划就只剩零星几块。现在除了 `touchmove` 再挂一条 `scroll` 通道——手指按住时滚动量和手指位移是 1:1 的，用「当前 `scrollTop` − 锚点 `scrollTop`」把手指 y 反推出来；`touchmove` 新鲜（70ms 内）时仍以它为准，收不到才由 `scroll` 接管，两路不会叠加；滚到尽头、推不出位置后 220ms 停止补块，免得在边上堆成一坨。另外，手机一边滑一边滚时地址栏收起/展开会连着发 `resize`，旧实现在 `resize` 里把方块全清掉，整屏墨迹跟着一闪；现在 `resize` 压 180ms 防抖、重设画布尺寸也不清 `cells`，重设后立刻补画一帧；滚动刚被浏览器接管时有的机型会误报 `touchcancel`，改成延迟 180ms 收手，期间还有 `touchmove` 就照画；`mouseleave` 也不再认滚动时补发的合成鼠标事件 |
| 点击特效 | `js/click-fx.js`，换肤期间关闭 |
| 404 | 自包含页面，按 `data-style` 适配蓝白 / 黑客 / 终端 |
| 一键复制 | `js/main.js` 的 `[data-copy]` 按钮，QQ 群与邮箱 |
| 导航与滚动 | 移动端抽屉（遮罩 + 锁 body 滚动 + 点遮罩关闭）、顶栏滚动态、页脚年份 |

---

### 11. 性能

- **脚本按需**：`dino.js` 进视口才加载；`matrix.js` 切到黑客风才加载；`term-tui.js` 只在需要它的页面（首页 + 三个内页）；装饰脚本（pet / avatar-pet / click-fx / ink-slot / cursor-trail）等 `load` 之后空闲才注入，召唤按钮按下时提前放行。
- **样式按需**：皮肤 CSS 由 `skin-boot.js` 管理，当前皮肤同步、其余空闲预取。
- **图片**：图集视口懒加载 + 固定宽高；项目封面与成员头像 `loading="lazy"`；图片统一 WebP。
- **动画**：只动 `transform` / `opacity`；滚动监听合并到 `requestAnimationFrame`；`prefers-reduced-motion` 关闭非必要动效。
- **缓存**：仓库数据 10 分钟、Service Worker 分版本；离线优先返回缓存页面。
- **第三方 iframe 延后**：成员页的 Warma 播放器不在首屏同步下载，等 `load` + 空闲再挂（详见第 6 节）。
- **轻量模式 / 极致模式**（`js/lite.js` + `css/lite.css`）：两档减法，同一根羽毛按钮，状态是一条线：
  `正常 --点一下--> 轻量 --点一下--> 正常`；`轻量 --长按 650ms--> 极致 --长按/点一下--> 轻量`。
  - **轻量**（`data-lite="1"`）：点一下羽毛（桌面 `Shift+L`），弹一张「已进入轻量模式」的提示卡；关掉动画、毛玻璃与 canvas 特效。电脑上额外停掉鼠标光晕、卡片 3D 倾斜、背景图标与跑马灯，画布像素比降到 1。没存过偏好又检测到 2G / 内存 ≤2GB / 核心 ≤2（或 4GB + 4 核）/ 系统「减少动效」时自动开启一次。
  - **极致**（`data-lite="2"`）：长按羽毛 650ms（桌面 `Shift+Alt+L`）。**省的是性能，不是流量**：只保留终端主页 —— 皮肤锁死 `term`、纸带层整块 `display:none`、首页之外的页面在 `<head>` 就 `location.replace("index.html")`、TUI 里的跨页入口隐藏、`main.js` / `repo-sync.js` / `personal.js` / `guestbook.js` / `sfx.js` / `pet.js` 等在入口处直接 return、鲸鱼 rAF 与时钟 `setInterval` 不启动、终端内所有 `animation` / `transition` 停掉。**图片照常加载**：省的是持续动画、模糊与大块布局，不是把内容删掉；终端里的鲸鱼、头像都还在。按钮实心蓝 + 一圈静态光，是「这台机器只剩终端」的唯一标记。
  - 交互细节：长按抬手时浏览器补的那一次 click 会在捕获阶段整条吞掉（切档会重排顶栏，手指下可能已经换成别的按钮）；短按在 `pointerup` 里按实际按住时长判定，不依赖 click —— 低端机上 650ms 定时器被主线程推迟也不会漏。
  - 开关状态存在 `hnyz:lite`（`1` / `2` / 删掉），切换不刷新页面，各模块监听 `hnyz:lite` 的 `detail.tier` 自行启停；光场 iframe 会带 `lite=1` 重新加载，像素比压到 1、粒子减半。
  - **Service Worker 也看档位**：页面把档位写进 `hnyz-state` 缓存并 `postMessage` 给 SW，SW 激活后那轮串行预取在极致档下整段跳过（只是不提前下载，页面要用到的图仍然正常请求）。

- **右缘安全边距**：墨槽是 `position: fixed` 的 36px 竖条（手机 30px），视口一窄就会压住正文末尾。`≤1340px` 给 `.container` 补 20px 右内边距（手机 28px），终端风单独的 `.tty-grid` 补 40px / 34px（规则写在 `term-tui.css` 末尾，因为上面几条响应式用的是 `padding` 简写）。只让右侧，视觉中心偏 7px 左右，看不出来。
- **浅色对比度**：次级文字按 WCAG AA 校过一轮 —— 终端风 `--t-dim` `#6f7a8b → #5d687a`、`--t-green` `#4e9675 → #3a7a5c`；苹果风 `--dim` `#86868b → #6b6b70`、`--cyan` / `--indigo` 各压深一档；画廊筛选、入口角标、`LIVE` 标记单独补规则。深色主题原本合格，未动。

发版时改三处版本号：HTML 里的 `?v=`、`sw.js` 的 `VERSION`、`skin-boot.js` 的 `V`。

---

### 12. 本地运行与部署

```bash
python3 -m http.server 8080
# 打开 http://localhost:8080
```

直接双击 `index.html` 也能看，但 Service Worker 与相对路径行为不完整，建议起服务器。

部署：推到 `main`，GitHub Pages 自动发布。自定义域名写在 `CNAME`。两个 Actions：

- `refresh-repos.yml`：每天抓仓库快照，写入 `data/repos.json`。
- `ladder.yml`：汇总 Issues，写入 `data/ladder.json`。

---

### 13. 目录

```
.
├─ index.html / arcade.html（街机厅） / projects.html / member.html / gallery.html / dino.html / halo.html / 404.html
├─ css/        style · type · skins · lite · skin-term · skin-halo · term-tui · 各页面样式
├─ js/         main · skins · lite · skin-boot · term-tui · cursor-trail · ink-slot · repo-sync …
├─ data/       repos.json（仓库快照）· ladder.json（天梯）· deepy.json（鲸鱼帧）
├─ images/     项目封面、角色、图集、图标、Deepy 首帧
├─ fonts/      Animdustry 像素字体
├─ audio/      音效
├─ sw.js / manifest.webmanifest
└─ .github/workflows/  refresh-repos.yml · ladder.yml
```

---

## 致谢

**[HALOFLUX](https://github.com/Ryder191/haloflux) by Ryder191**（RYDER CODE / Ms MAIKEBAIs CAT）
「光场」皮肤的本体，Copyright (c) 2026，按 [PolyForm Noncommercial 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/) 授权，仅限非商业使用。`halo.html` 文件头保留原始声明；本站是学校社团的非营利站点，在授权范围内。转载或二创请保留声明并注明出处。

**[Animdustry](https://github.com/Anuken/animdustry) by Anuken**
「全部项目」页的角色立绘、像素字体（`fonts/anim-title.ttf`、`anim-pixel.ttf`）与部分音效取自这个游戏，仅用于社团非营利展示。原作以 GPL-3.0 发布，商用或再分发请遵守其条款。

**[dsh-TUI](https://github.com/ccch1mneyyy/dsh-TUI) by ccch1mneyyy**（MIT）
终端风的 Deepy 小鲸鱼来自这个仓库的 `assets/deepy/frames.json`（42×30，七组动画），本项目转成 `data/deepy.json` 用 canvas 播放；左侧板块栏、右侧索引、底部输入行与状态条的交互骨架也参照了它的界面，代码为重写。原仓库说明这是一份非官方粉丝作品。

**[歸藏设计](https://github.com/op7418/dsh-guizang-design) by op7418**（AGPL-3.0）
字号阶梯、间距刻度与中文排版规则参考了它的网页排版 skill；只借鉴规则与取值，没有引入任何代码、样式文件或字体，本站仍是纯手写 CSS。

**[Samurai [Animated]](https://opengameart.org/content/samurai-animated) by DezrasDragons**（CC0）
街机厅玩家的那 9 帧武士。原作者基于 Jason-Em 的 *Classic Hero*。CC0 不要求署名，这里留个记录，因为这份素材是这个页面能像「武士」的全部原因。

**[Red Demons [Animated] - Classic Hero Edit](https://opengameart.org/content/red-demons-animated-classic-hero-edit) by Umz**（CC0）
街机厅走地怪（恶魔）的 9 帧。

**[Enemy Galore I](https://opengameart.org/content/enemy-galore-i) by Admurin**（**CC-BY 4.0**）
街机厅飞行怪（蝙蝠）与刺球（史莱姆）的各 9 帧。**CC-BY 4.0 要求署名**：本站 `arcade.html` 页脚已列出作者与出处；我们做了改动（裁帧重排进 28px 格子、蝙蝠调色板由暗紫重映射为青），按 4.0 第 3(a)(1)(B) 条在 `images/arcade/LICENSE-Galore-CC-BY-4.0.txt` 里写明了改动内容。二创或转载请一并保留该文件。

**[Kenney](https://kenney.nl/) *Pixel Platformer***（CC0）
三段夜色的底图（经 `tools/recolor-katana.py` 重映射为冷黑渐变）；`*.orig.png` 保留原图作对照。

其余代码由社团成员手写。想复刻其中任何一部分，请先阅读上面各项目的授权条款。
