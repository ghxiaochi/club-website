#!/usr/bin/env python3
"""把三种敌人的贴图重排进 chars.png 的第 1~3 行（第 0 行玩家不动）。

素材来源：
  walker  -> red-demons_sheet3.png      CC0      作者 Umz      OpenGameArt "Red Demons [Animated] - Classic Hero Edit"
  flyer   -> galore-bat_full.png        CC-BY 4.0 作者 Admurin  OpenGameArt "Enemy Galore I"
  spiker  -> galore-slime-spiked_full.png CC-BY 4.0 作者 Admurin  同上

为什么要换：原来三种敌人都是玩家那张武士换色，远看是「三个换皮的主角」，
剪影没有任何区别。换成恶魔 / 蝙蝠 / 带刺史莱姆之后，一眼能分清谁是谁。

契约（js/arcade.js 的 drawChar / drawCharX 依赖，改了会全部错位）：
  chars.png = 9 列 x 4 行，每格 28x28（CHAR_CELL = 28，CHAR_FOOT = 3）
  drawCharX 的旋转/缩放支点在「格子底边中心往上 3px」，也就是脚底。
  所以走地怪和刺球按脚底对齐；蝙蝠没有脚，按外框中心对齐格子中心，
  对应的绘制端要用 hitbox 中心反推 dx/dy（见 js/arcade.js 的 flyer 分支）。

朝向：全部素材默认朝右（恶魔的角和脸在右、叉在身后；蝙蝠头朝右），
所以绘制端统一用 `flip = e.vx < 0`。

用法：python3 tools/build-enemy-sprites.py <monsters 目录>
输出：images/arcade/chars.png（252x112）
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pngio import read_png, write_rgba

CELL = 28
COLS = 9
ROWS = 4
FOOT_PAD = 3
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "images", "arcade", "chars.png")

DEMON = "red-demons_sheet3.png"
BAT = "galore-bat_full.png"
SLIME = "galore-slime-spiked_full.png"

# 素材网格：列宽 / 行高
DEMON_CW, DEMON_CH = 41, 30      # 247x181 = 6x6
BAT_CW, BAT_CH = 64, 64          # 320x320 = 5x5
SLIME_CW, SLIME_CH = 64, 64      # 384x320 = 6x5

# 第 1 行 walker：6 帧侧向跑循环 + 举叉 + 受击 + 持叉
ROW_WALKER = [
    (0, 4), (1, 4), (2, 4), (3, 4), (4, 4), (5, 4),   # C.WALK + 0..5，跑循环
    (1, 1),                                           # 举叉挥出（预警帧）
    (3, 5),                                           # 缩小（受击）
    (0, 2),                                           # 侧面持叉
]

# 第 2 行 flyer：4 帧拍翅循环 + 正面带脸 + 摊平 + 起飞
ROW_FLYER = [
    (0, 1), (0, 2), (0, 3), (0, 4),                   # C.FLY + 0..3，拍翅循环
    (0, 0),                                           # 正面带脸
    (4, 2), (4, 3),                                   # 摊平
    (4, 0), (4, 1),                                   # 起飞
]

# 第 3 行 spiker：尖刺竖起序列（第 0 帧是主帧）+ 摊平
ROW_SPIKER = [
    (0, 4),                                           # C.SPIKE：四刺全竖
    (0, 5), (0, 3), (0, 2), (0, 1), (0, 0),           # 刺逐步收起 / 竖起
    (4, 0), (4, 1), (4, 2),                           # 摊平（26x10 -> 30x5 -> 30x3）
]

# 蝙蝠原色是暗紫，在深色背景上对比度只有 1.0~1.9，基本看不见。
# 重映射到青色系（沿用原 flyer 的 #22e3e8 一族），脸改成血色做点缀。
_MAP_BAT = {
    (0x4e, 0x2e, 0x5e): (0x22, 0xe3, 0xe8),   # 身体主色 -> 青
    (0x3a, 0x19, 0x45): (0x0a, 0x8f, 0x9c),   # 暗部 -> 深青
    (0x5f, 0x40, 0x6f): (0x8f, 0xf5, 0xf7),   # 亮部 -> 亮青
    (0x2f, 0x16, 0x38): (0x06, 0x6d, 0x7a),   # 更暗 -> 墨青
    (0x25, 0x10, 0x2e): (0x08, 0x12, 0x18),   # 描边 -> 近黑
    (0xc8, 0x9f, 0x9f): (0xff, 0x2e, 0x63),   # 脸 -> 血色
}
# 恶魔和史莱姆原色在背景上够亮（奶油 11.8 / 亮绿 7.0），不动。
_MAP_NONE = {}


def bbox(px, w, h):
    x0, y0, x1, y1 = w, h, -1, -1
    for y in range(h):
        for x in range(w):
            if px[y][x][3]:
                if x < x0:
                    x0 = x
                if y < y0:
                    y0 = y
                if x > x1:
                    x1 = x
                if y > y1:
                    y1 = y
    return x0, y0, x1, y1


def foot_center(px, w, h):
    """最底部 3 行非透明像素的水平中心（走地怪/刺球用）。"""
    y1 = -1
    for y in range(h):
        if any(px[y][x][3] for x in range(w)):
            y1 = y
    if y1 < 0:
        return w / 2.0, h
    xs = []
    for y in range(max(0, y1 - 2), y1 + 1):
        for x in range(w):
            if px[y][x][3]:
                xs.append(x)
    return (min(xs) + max(xs)) / 2.0, y1


def center(px, w, h):
    """外框中心（蝙蝠用）。"""
    x0, y0, x1, y1 = bbox(px, w, h)
    return (x0 + x1) / 2.0, (y0 + y1) / 2.0


def remap(p, table):
    got = table.get((p[0], p[1], p[2]))
    if got:
        return (got[0], got[1], got[2], p[3])
    return p


def cell_of(sheet, cw, ch, rc):
    """从素材表里切出 (行, 列) 这一格，返回 (w, h, px)。"""
    r, c = rc
    out = []
    for y in range(ch):
        row = []
        for x in range(cw):
            sx, sy = c * cw + x, r * ch + y
            if sy < len(sheet) and sx < len(sheet[sy]):
                row.append(sheet[sy][sx])
            else:
                row.append((0, 0, 0, 0))
        out.append(row)
    return cw, ch, out


def main():
    if len(sys.argv) < 2:
        print("用法：python3 tools/build-enemy-sprites.py <monsters 目录>")
        return 1
    src = sys.argv[1]
    for name in (DEMON, BAT, SLIME):
        if not os.path.isfile(os.path.join(src, name)):
            print("找不到 " + os.path.join(src, name))
            return 1

    _, _, demon = read_png(os.path.join(src, DEMON))
    _, _, bat = read_png(os.path.join(src, BAT))
    _, _, slime = read_png(os.path.join(src, SLIME))

    W, H = CELL * COLS, CELL * ROWS
    # 先原样读入现有图集，第 0 行（玩家）直接保留 —— 不重新生成玩家贴图。
    if os.path.isfile(OUT):
        _, _, cur = read_png(OUT)
        buf = [[cur[y][x] for x in range(W)] for y in range(H)]
    else:
        buf = [[(0, 0, 0, 0)] * W for _ in range(H)]

    # (行号, 帧表, 素材, 列宽, 行高, 调色板, 对齐方式)
    rows = [
        (1, ROW_WALKER, demon, DEMON_CW, DEMON_CH, _MAP_NONE, "foot"),
        (2, ROW_FLYER, bat, BAT_CW, BAT_CH, _MAP_BAT, "center"),
        (3, ROW_SPIKER, slime, SLIME_CW, SLIME_CH, _MAP_NONE, "foot"),
    ]

    empty = []
    for ri, frames, sheet, cw, ch, table, mode in rows:
        # 整行先清空，避免残留上一版贴图的像素
        for y in range(ri * CELL, ri * CELL + CELL):
            for x in range(W):
                buf[y][x] = (0, 0, 0, 0)
        for ci, rc in enumerate(frames):
            w, h, px = cell_of(sheet, cw, ch, rc)
            if bbox(px, w, h)[2] < 0:
                empty.append((ri, ci, rc))
                continue
            if mode == "foot":
                ax, ay = foot_center(px, w, h)
                tx = ci * CELL + CELL / 2.0
                ty = ri * CELL + (CELL - FOOT_PAD)
            else:
                ax, ay = center(px, w, h)
                tx = ci * CELL + CELL / 2.0
                ty = ri * CELL + CELL / 2.0
            ox = int(round(tx - ax))
            oy = int(round(ty - ay))
            for y in range(h):
                for x in range(w):
                    p = px[y][x]
                    if p[3] == 0:
                        continue
                    if table:
                        p = remap(p, table)
                    dx, dy = ox + x, oy + y
                    if 0 <= dx < W and 0 <= dy < H:
                        buf[dy][dx] = (p[0], p[1], p[2], 255)

    write_rgba(OUT, W, H, lambda x, y: buf[y][x])
    print("写出 %s  %dx%d（%d 列 x %d 行，每格 %d）"
          % (os.path.relpath(OUT, ROOT), W, H, COLS, ROWS, CELL))
    if empty:
        print("空帧：" + ", ".join("row%d#%d%s" % (r, c, rc) for r, c, rc in empty))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
