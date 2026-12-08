# 街机厅素材

## 角色（chars.png）—— 武士 + 三种真正不同的怪

`chars.png` 是 9 列 × 4 行、每格 28×28 的图集（`CHAR_CELL = 28`）。
第 0 行是玩家，第 1~3 行是三种敌人。**每一行来自不同素材**，
所以三种怪的剪影完全分得开，不再是「玩家换色换三次」。

### 第 0 行：玩家（武士）

来自 **DezrasDragons** 的 *Samurai [Animated]*
（<https://opengameart.org/content/samurai-animated>，**CC0 1.0**），
原作者基于 Jason-Em 的 *Classic Hero*。授权见 `LICENSE-Samurai-CC0.txt`。

- 原始素材每帧 40×29，六组动作：idle 4 / run 6 / jump 4 / attack 8 / swim 6 / x 4。
- 换色全在调色板层面做，形状与透明通道一个像素都不动：
  **骨白斗笠 + 近黑衣袍 + 血色刀鞘**（武士零那种「大面积黑白 + 一处刺红」）。
- 重新生成：`python3 tools/build-samurai-sprites.py <解压后的 Samurai 目录>`
  （目录里要有 `1x/`）。脚本只写第 0 行，不动敌人。

### 第 1~3 行：敌人

| 行 | 敌人 | 素材 | 作者 | 授权 |
|---|---|---|---|---|
| 1 | 走地怪 | `red-demons_sheet3.png`（*Red Demons [Animated] - Classic Hero Edit*） | Umz | **CC0 1.0** |
| 2 | 飞行怪 | `galore-bat_full.png`（*Enemy Galore I*） | Admurin | **CC-BY 4.0** |
| 3 | 刺球 | `galore-slime-spiked_full.png`（*Enemy Galore I*） | Admurin | **CC-BY 4.0** |

CC-BY 4.0 必须署名，署名全文见 `LICENSE-Galore-CC-BY-4.0.txt`。

- 出处：<https://opengameart.org/content/red-demons-animated-classic-hero-edit>、
  <https://opengameart.org/content/enemy-galore-i>
- 重新生成：`python3 tools/build-enemy-sprites.py <monsters 目录>`。
  脚本先原样读入现有 `chars.png`、只重排第 1~3 行，所以玩家那 9 帧
  不会被重新生成（实测第 0 行改动像素数 = 0）。

### 排布

```
第 0 行  玩家      0..8
第 1 行  走地怪    9..14 恶魔 6 帧侧向跑循环   15 举叉  16 缩小(受击)  17 侧面持叉
第 2 行  飞行怪   18..21 蝙蝠 4 帧拍翅         22 正面带脸  23/24 摊平  25/26 起飞
第 3 行  刺球     27..32 史莱姆 6 帧「刺全竖→全收」  33..35 摊平
```

`js/arcade.js` 的 `C` 表只引用走地怪 `9..14`、飞行怪 `18..21`、刺球 `27..32`
（刺球在这 6 帧里来回播，所以不会闪到 33 起的摊平帧）。

### 对齐规则（改素材必须照做，否则角色会抖）

- **走地怪 / 刺球**：按「最底部 3 行非透明像素的水平中心」对齐格子中线，
  底边压在 `CHAR_CELL - CHAR_FOOT`（= 25）。`drawCharX` 的缩放/旋转支点在
  脚底，不这么做迈腿帧会左右抖。
- **飞行怪**：蝙蝠没有脚，按**外框中心**对齐格子中心，绘制端用
  `charCenterOrigin` + `drawCharX(..., { center: true })`，支点在格子中心。
- **朝向**：三份素材默认都朝右（恶魔的角和眼在右、叉在身后；蝙蝠头朝右），
  所以绘制端统一 `flip = e.vx < 0` —— 向左走才翻面。
  （旧图集用的是 `e.vx > 0`，那时怪一直是倒着走的。）

### 蝙蝠换色

蝙蝠原色是暗紫（`#4e2e5e` 主色、`#3a1945` 暗部），在深色背景上
WCAG 对比度只有 1.0~1.9，基本看不见。所以在调色板层面重映射成青系
（`#22e3e8` / `#8ff5f7` / `#0a8f9c` / `#066d7a`），脸改成血色 `#ff2e63`。
恶魔（奶油 `#edde8d` 对比度 11.8）和史莱姆（亮绿 `#62be73` 对比度 7.0）
原色够亮，没有动。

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
