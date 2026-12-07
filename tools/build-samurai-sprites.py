#!/usr/bin/env python3
"""把 DezrasDragons 的 Samurai 帧重新排成游戏用的角色图集。

素材来源（CC0 1.0，作者 DezrasDragons，OpenGameArt）：
  https://opengameart.org/content/samurai-animated
  Samurai.zip 里的 1x/*.png，每帧 40x29，共 6 组动作
  （idle 4 / run 6 / jump 4 / attack 8 / swim 6 / x 4）。
  授权：CC0，可商用、可不署名；仍然在这里写明出处，方便以后追溯。

为什么要重排：游戏当前的 chars.png 是 9 列 x 24px 网格，drawChar/drawCharX
按 (index % 9) * cell 取图。换素材必须保持「9 列 + 固定格子」这个契约，
否则 js/arcade.js 里所有角色 index 全部错位。

脚底对齐：每帧按「最底部 3 行非透明像素的水平中心」把它摆进格子正中，
底边统一压在 CELL-3。不这么干的话 run_4 这种迈腿帧会左右抖。

用法：python3 tools/build-samurai-sprites.py <解压后的 Samurai 目录>
      （目录里要有 1x/）
输出：images/arcade/chars.png（252x112 = 9 列 x 4 行，每格 28x28）
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pngio import read_png, write_rgba

CELL = 28
COLS = 9
ROWS = 4
FOOT_PAD = 3          # 底边离格子底多远
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "images", "arcade", "chars.png")

# 第 0 行：玩家（武士零式配色：骨白斗笠 + 近黑衣袍，只有刀鞘是血色）
ROW_PLAYER = ["run_0", "run_1", "run_2", "run_3", "run_4", "run_5",
              "idle_0", "idle_2", "attack_5"]
# 第 1 行：走地怪（walker）—— 斗笠换成血色
ROW_WALKER = ["run_0", "run_2", "run_4", "idle_0", "idle_2",
              "attack_2", "attack_5", "jump_1", "jump_3"]
# 第 2 行：飞行怪（flyer）—— 换成青绿幽灵色
ROW_FLYER = ["idle_0", "run_1", "run_3", "idle_2", "swim_1",
             "swim_3", "jump_0", "jump_2", "x_1"]
# 第 3 行：刺球（spiker）—— 重甲血色，带挥刀帧当「撞上来」的预警
ROW_SPIKER = ["attack_0", "attack_2", "attack_4", "attack_6",
              "idle_0", "jump_0", "run_2", "x_2", "x_0"]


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
    """最底部 3 行非透明像素的水平中心。"""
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


# 敌人换色：按素材原始调色板逐色映射，绝不动像素形状。
# 素材一共 18 色（斗笠黄绿 3 档、肤色 2 档、白衣 2 档、刀鞘红线、黑边）。
# 玩家：斗笠提成骨白、衣袍压成近黑、刀鞘改成血色。
# 武士零的识别特征是「大面积黑白 + 一处刺眼红」，
# 原素材的黄色草帽 + 白袍会把剪影冲淡，所以整块重映射。
_MAP_PLAYER = {
    (0xd9, 0xd3, 0x7c): (0xec, 0xe6, 0xdc),   # 斗笠主色 -> 骨白
    (0xf2, 0xec, 0x8b): (0xff, 0xff, 0xff),   # 斗笠亮部 -> 纯白
    (0xa7, 0xa2, 0x5f): (0x9a, 0x92, 0xad),   # 斗笠暗部 -> 冷灰
    (0xfd, 0xfd, 0xee): (0x2a, 0x24, 0x3c),   # 白袍 -> 近黑紫
    (0xcd, 0xad, 0x8c): (0x3d, 0x35, 0x53),   # 袍影
    (0xff, 0xd4, 0xa8): (0xff, 0xd4, 0xa8),   # 肤色保留（唯一暖色）
    (0xef, 0x96, 0x62): (0xef, 0x96, 0x62),
    (0xa6, 0x00, 0x00): (0xff, 0x2e, 0x63),   # 刀鞘 -> 血色
    (0xcb, 0xcb, 0xc2): (0xbf, 0xb8, 0xc9),   # 腰带
    (0x19, 0x0e, 0x0e): (0x0b, 0x08, 0x12),   # 描边 -> 全黑
    (0x48, 0x3e, 0x3e): (0x6a, 0x1f, 0x47),
}

_MAP_BLOOD = {
    (0xd9, 0xd3, 0x7c): (0xff, 0x2e, 0x63),   # 斗笠 -> 品红
    (0xf2, 0xec, 0x8b): (0xff, 0x7b, 0xa0),   # 斗笠亮部 -> 亮粉
    (0xa7, 0xa2, 0x5f): (0x8a, 0x0f, 0x45),   # 斗笠暗部
    (0xfd, 0xfd, 0xee): (0x1a, 0x14, 0x24),   # 衣 -> 更黑
    (0xcd, 0xad, 0x8c): (0x2a, 0x20, 0x33),
    (0xff, 0xd4, 0xa8): (0xb8, 0x8e, 0x9a),   # 肤色 -> 死灰
    (0xef, 0x96, 0x62): (0x8e, 0x64, 0x70),
    (0xa6, 0x00, 0x00): (0xff, 0x7b, 0xa0),   # 刀鞘 -> 亮粉
    (0xcb, 0xcb, 0xc2): (0x9a, 0x92, 0xad),
    (0x19, 0x0e, 0x0e): (0x0b, 0x08, 0x12),
    (0x48, 0x3e, 0x3e): (0x4a, 0x14, 0x30),
}
_MAP_GHOST = {
    (0xd9, 0xd3, 0x7c): (0x22, 0xe3, 0xe8),   # 斗笠 -> 青
    (0xf2, 0xec, 0x8b): (0x8f, 0xf5, 0xf7),   # 斗笠亮部
    (0xa7, 0xa2, 0x5f): (0x0a, 0x8f, 0x9c),   # 斗笠暗部
    (0xfd, 0xfd, 0xee): (0x14, 0x1c, 0x26),
    (0xcd, 0xad, 0x8c): (0x24, 0x30, 0x3e),
    (0xff, 0xd4, 0xa8): (0x9a, 0xb8, 0xc4),   # 肤色 -> 冷灰
    (0xa6, 0x00, 0x00): (0x8f, 0xf5, 0xf7),
    (0xef, 0x96, 0x62): (0x5e, 0x94, 0xa0),
    (0xcb, 0xcb, 0xc2): (0x9a, 0x92, 0xad),
    (0x19, 0x0e, 0x0e): (0x08, 0x12, 0x18),
    (0x48, 0x3e, 0x3e): (0x10, 0x3a, 0x44),
}


def remap(p, table):
    r, g, b = p[0], p[1], p[2]
    got = table.get((r, g, b))
    if got:
        return (got[0], got[1], got[2], p[3])
    return p


def main():
    if len(sys.argv) < 2:
        print("用法：python3 tools/build-samurai-sprites.py <解压后的 Samurai 目录>")
        return 1
    src = os.path.join(sys.argv[1], "1x")
    if not os.path.isdir(src):
        print("找不到 " + src)
        return 1

    rows = [
        (ROW_PLAYER, _MAP_PLAYER),
        (ROW_WALKER, _MAP_BLOOD),
        (ROW_FLYER, _MAP_GHOST),
        (ROW_SPIKER, _MAP_BLOOD),
    ]
    W, H = CELL * COLS, CELL * ROWS
    buf = [[(0, 0, 0, 0)] * W for _ in range(H)]
    missing = []

    for ri, (names, table) in enumerate(rows):
        for ci, name in enumerate(names):
            path = os.path.join(src, name + ".png")
            if not os.path.isfile(path):
                missing.append(name)
                continue
            w, h, px = read_png(path)
            fc, fy = foot_center(px, w, h)
            # 目标：脚中心对齐格子中线，底边对齐 CELL-FOOT_PAD
            cx = ci * CELL + CELL / 2.0
            cy = ri * CELL + (CELL - FOOT_PAD)
            ox = int(round(cx - fc))
            oy = int(round(cy - fy))
            for y in range(h):
                for x in range(w):
                    p = px[y][x]
                    if p[3] == 0:
                        continue
                    if table:
                        p = remap(p, table)
                    tx, ty = ox + x, oy + y
                    if 0 <= tx < W and 0 <= ty < H:
                        buf[ty][tx] = (p[0], p[1], p[2], 255)

    write_rgba(OUT, W, H, lambda x, y: buf[y][x])
    print("写出 %s  %dx%d（%d 列 x %d 行，每格 %d）"
          % (os.path.relpath(OUT, ROOT), W, H, COLS, ROWS, CELL))
    if missing:
        print("缺帧：" + ", ".join(missing))
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
