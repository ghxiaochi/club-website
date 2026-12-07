# 街机厅素材

## 角色（chars.png）—— 现在用的是武士

`chars.png` 是把 **DezrasDragons** 的 *Samurai [Animated]*
（<https://opengameart.org/content/samurai-animated>，**CC0 1.0**）
逐帧重排进来的。原作者基于 Jason-Em 的 *Classic Hero*。

- 原始素材每帧 40×29，六组动作：idle 4 / run 6 / jump 4 / attack 8 / swim 6 / x 4。
- CC0 的意思是随便用、可商用、可以不署名；我们仍然在这里写明出处，
  因为这份素材是这个页面能像「武士」的全部原因，值得留个记录。
- 重排规则：9 列 × 28px 的格子（`CHAR_CELL = 28`），四行分别是
  玩家、走地怪、飞行怪、刺球。每一帧按「最底部 3 行非透明像素的水平中心」
  对齐格子中线、底边压在 `CHAR_CELL - 3`，否则 `run_4` 那种迈腿帧会左右抖。
- 重新生成：`python3 tools/build-samurai-sprites.py <解压后的 Samurai 目录>`
  （目录里要有 `1x/`）。脚本随仓库提交，输出可逐字节复现。

换色全在调色板层面做，形状与透明通道一个像素都不动：
玩家是**骨白斗笠 + 近黑衣袍 + 血色刀鞘**（武士零那种「大面积黑白 + 一处刺红」），
走地怪转品红，飞行怪转青，刺球沿用品红但更深。

## 地形（tiles.png）—— 手画的 18×18

角色换掉之后，原来的黑底霓虹地块和新的像素密度对不上，所以整套重画了。

- 试过直接用 OpenGameArt 上的 *Industrial Zone Tileset*（OGA-BY 3.0，CraftPix），
  但它是 32×32、最小特征 2px，缩到 18px 不是整数倍，最近邻会糊掉；
  而且整张图当时钟表盘用不完。所以只借用它的配色思路，图自己画。
- 图集仍是 20 列 × 9 行 × 18px，索引位置与 `js/arcade.js` 的 `T` 表一致：
  `0` 地表 `4` 地下 `9` 用过的块 `10` 问号块 `12` 砖 `44` 满心 `46` 空心 `151` 金币。
- 重新生成：`python3 tools/build-katana-tiles.py`。

## 其它

- `*.orig.png` —— 最早的 Kenney 原图（CC0，见 `LICENSE-Kenney-CC0.txt`），
  只作对照与回退用，页面不引用、Service Worker 也不预缓存。
- `background_top/middle/bottom.png` 仍是 `tools/recolor-katana.py`
  从 Kenney 原图重映射出来的冷黑渐变。
