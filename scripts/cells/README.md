# 细胞回廊图集与武器数据管线

《细胞回廊》的主角、敌人、Boss、刀光与投射物来自《死亡细胞》复刻美术包，
武器数值来自复刻资料包。生成物都落在仓库里，本目录是重跑它们的脚本。

## 来源（可用环境变量覆盖）

| 变量 | 默认值 | 用途 |
|---|---|---|
| `CELLS_DC_TAR` | `/root/share/DSHBox/deadcells_dcsim_v1.12_full.tar.xz` | 图集、`weapon.json`、`item.json`、语言文件 |
| `CELLS_DC_PACK` | `/root/share/DSHBox/死亡细胞复刻资料包_v3.5_2026-12-27` | `weapons.csv`（中文名、伤害序列、暴击伤害） |
| `CELLS_DC_CACHE` | `/tmp/dc` | 解压缓存（首次运行自动解出需要的文件） |

## 脚本

| 文件 | 作用 |
|---|---|
| `atlas.py` | BATL 图集解析（帧矩形、偏移、原始画布） |
| `mo.py` | gettext `.mo` 读取（物品 id → 英文名） |
| `build.py` | 裁帧、皮肤重着色、缩放、重打包 WebP，并写出 `js/cells-sprites.js` |
| `enemies.json` | 敌人 / Boss 用到的图集、动画名与缩放 |
| `gen_weapons.py` | 由 `weapon.json` + `weapons.csv` 生成 `weapons.generated.js`（原值伤害与暴击倍率） |
| `apply_weapons.py` | 把 `weapons.generated.js` 写回 `js/cells.js` 的 `WEAPONS` 块 |
| `sim.js` | Node 桩冒烟测试（真实逻辑，无浏览器） |
| `attacktest.js` | 逐个敌人 / Boss 打出每一招，检查无异常、动作能结束、动画确实播放 |
| `lobbytest.js` | 开始大厅与训练房自检：开局进大厅、装置交互、难度倍率、对局与重置、结算保护 |
| `devtest.js` | 开发者模式自检：默认关闭且改不动、开启后可改并生效、关闭后全部恢复、存档不变 |
| `touchtest.js` | 触屏交互回归：右手 7 交互位、左手修复键、副手槽、盾牌轻触招架/长按防御、技能槽独立选择、固定摇杆 |
| `audittest.js` | 内容功能审计：菜单/设置/大厅、开局、HUD 名称与冷却、触屏翻滚/跳跃/互动、存档读档 skillSlots、版本与压缩产物、盾牌键盘手势与突击盾冲撞 |
| `fixtest.js` | 4 项修复回归：攻击动画时序（帧数/掉帧/卡末帧/命中帧）、副手连段、全屏（含页面内全屏兜底与导航栏）、固定按键兜底 |
| `starttest.js` | 开局自愈回归：图集请求挂起 / 首次失败 / 一直失败时，点「开始下潜」不会被永远挡在菜单外（超时重试、带时间戳绕过损坏缓存、兜底先开局） |
| `bosstest.js` | BOSS 招式回归：5 个 BOSS 70 招 × 3 阶段逐招核对「判定时画面是攻击帧」「动画铺满出招全程、不卡末帧、不被截断」，并核对判定/时长表与招式逻辑一致 |
| `bugtest.js` | 本轮缺陷回归：控制面板跳关/生成 Boss、训练房小兵结束判定、左右攻击与武器根位移、Boss 动作结束回落 |
| `mkdebug.sh` | 生成临时调试页 `cells-debug.html` 与 `js/cells-debug.js`（**不要提交**） |

## 重跑

```bash
cd <仓库根>
python3 scripts/cells/build.py . hero fx proj enemies   # 图集 + 帧表
python3 scripts/cells/gen_weapons.py && python3 scripts/cells/apply_weapons.py
node scripts/minify.mjs                                  # 压缩产物
bash scripts/cells/mkdebug.sh && node scripts/cells/sim.js balanced 10 420
rm -f cells-debug.html js/cells-debug.js js/cells-debug.min.js
```

改武器名单或数值：编辑 `gen_weapons.py` 里的 `SEL`；改敌人图集：编辑 `enemies.json`
与 `js/cells.js` 里的 `ENEMY_SPR` / `BOSS_SPR`。
