#!/usr/bin/env python3
"""重画 18x18 的地块图集，让地形和角色处在同一种像素密度上。

为什么不用现成图集：
  OpenGameArt 上最接近的 Industrial Zone Tileset（OGA-BY 3.0）是 32x32，
  最小特征 2px；本作 TILE=18，32->18 不是整数缩放，最近邻会直接把
  特征糊成一团。而本作用到的地块只有 8 种，手画反而更整齐。
  参考了它的配色思路（深蓝紫底 + 一条青色顶光 + 品红描边），
  但色值对齐本作既有调色板，避免角色换新之后地形还是旧颜色。

调色板（与 js/arcade.js 里的自绘色同源）：
  INK    #0b0812  最深的描边
  DEEP   #141122
  BODY   #1f1a2b
  BODY2  #2a243c
  BODY3  #3d3553
  PLATE  #574c74
  BONE   #ece6dc  高光
  CYAN   #22e3e8
  MAGENTA#ff2e63
  AMBER  #ffc233
  AMBER2 #ffe08a

索引必须与 js/arcade.js 的 T 表一致（20 列 x 9 行，每格 18）：
  0 GROUND  4 DIRT  9 QUSED  10 Q  12 BRICK  44 HEART  46 HEART_EMPTY  151 COIN

用法：python3 tools/build-katana-tiles.py
输出：images/arcade/tiles.png（360x162）
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pngio import write_rgba

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "images", "arcade", "tiles.png")

TILE = 18
COLS = 20
ROWS = 9

INK = (0x0b, 0x08, 0x12)
DEEP = (0x14, 0x11, 0x22)
BODY = (0x1f, 0x1a, 0x2b)
BODY2 = (0x2a, 0x24, 0x3c)
BODY3 = (0x3d, 0x35, 0x53)
PLATE = (0x57, 0x4c, 0x74)
BONE = (0xec, 0xe6, 0xdc)
CYAN = (0x22, 0xe3, 0xe8)
MAGENTA = (0xff, 0x2e, 0x63)
AMBER = (0xff, 0xc2, 0x33)
AMBER2 = (0xff, 0xe0, 0x8a)
T = None  # 透明


class Cell(object):
    """一块 18x18 的小画布，坐标左上角为 (0,0)。"""

    def __init__(self):
        self.px = [[T] * TILE for _ in range(TILE)]

    def set(self, x, y, c):
        if 0 <= x < TILE and 0 <= y < TILE:
            self.px[y][x] = c + (255,)

    def rect(self, x0, y0, w, h, c):
        for y in range(y0, y0 + h):
            for x in range(x0, x0 + w):
                self.set(x, y, c)

    def hline(self, x0, x1, y, c):
        for x in range(x0, x1 + 1):
            self.set(x, y, c)

    def vline(self, x, y0, y1, c):
        for y in range(y0, y1 + 1):
            self.set(x, y, c)

    def frame(self, x0, y0, w, h, c):
        self.hline(x0, x0 + w - 1, y0, c)
        self.hline(x0, x0 + w - 1, y0 + h - 1, c)
        self.vline(x0, y0, y0 + h - 1, c)
        self.vline(x0 + w - 1, y0, y0 + h - 1, c)


def ground():
    """地面顶面：一条骨白高光 + 一条青色灯带 + 带铆钉的金属板。"""
    c = Cell()
    c.rect(0, 0, TILE, TILE, BODY)
    # 顶面：3px 的亮边（骨白 -> 青 -> 深）
    c.hline(0, TILE - 1, 0, INK)
    c.hline(0, TILE - 1, 1, BONE)
    c.hline(0, TILE - 1, 2, CYAN)
    c.hline(0, TILE - 1, 3, BODY3)
    # 板缝与铆钉
    c.hline(0, TILE - 1, 9, DEEP)
    c.hline(0, TILE - 1, 10, BODY2)
    for x in (3, 9, 15):
        c.set(x, 6, PLATE)
        c.set(x, 13, PLATE)
    c.vline(0, 4, TILE - 1, DEEP)
    c.vline(TILE - 1, 4, TILE - 1, DEEP)
    return c


def dirt():
    """地下：更暗，带一点斜向的纹理，不能抢地表。"""
    c = Cell()
    c.rect(0, 0, TILE, TILE, BODY)
    c.hline(0, TILE - 1, 0, BODY2)
    # 三块斜纹
    for i, (x0, y0) in enumerate(((2, 4), (10, 7), (5, 12))):
        for k in range(4):
            c.set(x0 + k, y0 + k, BODY3 if i != 1 else DEEP)
    c.set(14, 15, BODY3)
    c.set(1, 16, BODY3)
    c.hline(0, TILE - 1, TILE - 1, DEEP)
    return c


def brick():
    """砖块：品红描边的金属块，中间一块凸起的面板。"""
    c = Cell()
    c.rect(0, 0, TILE, TILE, BODY2)
    c.frame(0, 0, TILE, TILE, INK)
    c.frame(1, 1, TILE - 2, TILE - 2, MAGENTA)
    c.frame(2, 2, TILE - 4, TILE - 4, DEEP)
    c.rect(3, 3, TILE - 6, TILE - 6, BODY)
    c.hline(3, TILE - 4, 3, BODY3)
    c.vline(3, 3, TILE - 4, BODY3)
    c.hline(3, TILE - 4, TILE - 4, INK)
    c.vline(TILE - 4, 3, TILE - 4, INK)
    # 中央一盏小灯
    c.rect(7, 7, 4, 4, MAGENTA)
    c.rect(8, 8, 2, 2, AMBER2)
    return c


def qblock():
    """问号块：琥珀色，中间一个 ? 字形（18px 里手摆点阵）。"""
    c = Cell()
    c.rect(0, 0, TILE, TILE, BODY2)
    c.frame(0, 0, TILE, TILE, INK)
    c.frame(1, 1, TILE - 2, TILE - 2, AMBER)
    c.rect(2, 2, TILE - 4, TILE - 4, BODY)
    # 四角小灯
    for x, y in ((2, 2), (TILE - 3, 2), (2, TILE - 3), (TILE - 3, TILE - 3)):
        c.set(x, y, AMBER2)
    # ? 字形（宽 7 高 11，用点阵直接摆）
    glyph = [
        "  #### ",
        " ##  ##",
        " ##  ##",
        "     ##",
        "   ### ",
        "   ##  ",
        "   ##  ",
        "       ",
        "   ##  ",
        "   ##  ",
    ]
    ox, oy = 6, 4
    for y, row in enumerate(glyph):
        for x, ch in enumerate(row):
            if ch == "#":
                c.set(ox + x, oy + y, AMBER2)
    return c


def qused():
    """用过的块：同一套结构，颜色压到最暗，一眼能看出没内容了。"""
    c = Cell()
    c.rect(0, 0, TILE, TILE, DEEP)
    c.frame(0, 0, TILE, TILE, INK)
    c.frame(1, 1, TILE - 2, TILE - 2, BODY3)
    c.rect(2, 2, TILE - 4, TILE - 4, BODY)
    c.hline(3, TILE - 4, 3, BODY2)
    c.vline(3, 3, TILE - 4, BODY2)
    return c


def coin():
    """金币：琥珀圆环 + 骨白高光，留一圈黑边让它在哪都立得住。"""
    c = Cell()
    cx = cy = (TILE - 1) / 2.0
    r = 6.0
    for y in range(TILE):
        for x in range(TILE):
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            if d <= r:
                if d > r - 1.6:
                    c.set(x, y, AMBER)
                else:
                    c.set(x, y, AMBER2 if (x - cx) + (y - cy) < -2 else AMBER)
    # 内圈凹槽 + 高光
    for y in range(TILE):
        for x in range(TILE):
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5
            if 3.0 < d <= 3.8:
                c.set(x, y, AMBER)
    c.set(5, 6, BONE)
    c.set(6, 5, BONE)
    c.set(5, 7, BONE)
    return c


def heart(empty):
    """命的心：11x9 的心形点阵，空心的只留描边。"""
    c = Cell()
    art = [
        " .##...##. ",
        "####.####.#"[:11],
        "###########",
        "###########",
        " ######### ",
        "  #######  ",
        "   #####   ",
        "    ###    ",
        "     #     ",
    ]
    ox, oy = 3, 4
    fill = BONE if empty else MAGENTA
    edge = INK
    for y, row in enumerate(art):
        for x, ch in enumerate(row[:11]):
            if ch != "#":
                continue
            # 边缘描黑：判断四邻是否也是 #
            neighbour = False
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if not (0 <= ny < len(art) and 0 <= nx < 11 and art[ny][nx] == "#"):
                    neighbour = True
            c.set(ox + x, oy + y, edge if neighbour else fill)
    if empty:
        # 空心再加一圈内描边，避免看着像实心的
        for y, row in enumerate(art):
            for x, ch in enumerate(row[:11]):
                if ch == "#":
                    continue
                # 内部留空处描一点暗色
                near = 0
                for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    nx, ny = x + dx, y + dy
                    if 0 <= ny < len(art) and 0 <= nx < 11 and art[ny][nx] == "#":
                        near += 1
                if near >= 3:
                    c.set(ox + x, oy + y, BODY)
    return c


def main():
    W, H = TILE * COLS, TILE * ROWS
    buf = [[(0, 0, 0, 0)] * W for _ in range(H)]

    cells = {
        (0, 0): ground(),
        (4, 0): dirt(),
        (10, 0): qblock(),
        (9, 0): qused(),
        (12, 0): brick(),
        (4, 2): heart(False),
        (6, 2): heart(True),
        (11, 7): coin(),
    }
    # 索引 -> (col,row)：index = row*20 + col
    for (col, row), cell in cells.items():
        for y in range(TILE):
            for x in range(TILE):
                p = cell.px[y][x]
                if p is T:
                    continue
                buf[row * TILE + y][col * TILE + x] = p

    write_rgba(OUT, W, H, lambda x, y: buf[y][x])
    print("写出 %s  %dx%d（%d 列 x %d 行，每格 %d）"
          % (os.path.relpath(OUT, ROOT), W, H, COLS, ROWS, TILE))
    print("地块索引：" + "  ".join("%d@(%d,%d)" % (r * COLS + c, c, r) for (c, r) in sorted(cells, key=lambda k: k[1] * COLS + k[0])))
    return 0


if __name__ == "__main__":
    sys.exit(main())
