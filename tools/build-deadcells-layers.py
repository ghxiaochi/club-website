#!/usr/bin/env python3
"""从 Dead Cells 复刻素材包切出视差层用的拱廊与道具剪影。

素材来源（scroller/prison/）：
  archeSmallBg_0/1/2.png   256x128 三张不同构图的拱廊（石拱、铁窗、石头堆）
  archeSmallFg_0.png       256x128 前景道具（酒桶、货箱、吊绳）

为什么不用 prisonScrollerA/B：那两张才是可无缝平铺的砖墙（左右列差 3/128），
但它们是 100% 不透明的满屏砖，铺满天空会把本作的霓虹底色压成一块平板；
拱廊是「画出来的道具」，原作也按道具成排摆，更适合当前的绘制方式。

颜色：源图是紫罗兰一族（平均 RGB 30,14,42），亮度区间只有 15..30。
这里按亮度重映射到本作的墨黑青灰族，并压暗 —— 它们只当剪影用，
detail 不必保留，重要的是轮廓。

用法：python3 tools/build-deadcells-layers.py <artpack 目录>
输出：images/arcade/parallax_arch_0.png (256x128)
      images/arcade/parallax_arch_1.png (256x128)
      images/arcade/parallax_arch_2.png (256x128)
      images/arcade/parallax_near.png   (256x128)
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pngio import read_png, write_rgba

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "images", "arcade")

FAR_STOPS = [(0x11, 0x19, 0x28), (0x33, 0x4a, 0x66), (0x6a, 0x92, 0xbc)]
NEAR_STOPS = [(0x14, 0x07, 0x14), (0x4e, 0x14, 0x32), (0xb8, 0x2e, 0x5c)]

JOBS = [
    ("archeSmallBg_0.png", "parallax_arch_0.png", FAR_STOPS),
    ("archeSmallBg_1.png", "parallax_arch_1.png", FAR_STOPS),
    ("archeSmallBg_2.png", "parallax_arch_2.png", FAR_STOPS),
    ("archeSmallFg_0.png", "parallax_near.png", NEAR_STOPS),
]

def luma(p):
    return 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]


def ramp(lum, stops):
    """亮度 0..1 沿 stops 分段线性插值。"""
    t = max(0.0, min(1.0, lum))
    seg = len(stops) - 1
    pos = t * seg
    i = min(seg - 1, int(pos))
    f = pos - i
    a, b = stops[i], stops[i + 1]
    return tuple(int(round(a[k] + (b[k] - a[k]) * f)) for k in range(3))


def stretch(px, w, h):
    """原图亮度只挤在 66..87 这一小段，不拉满的话整层会糊成一色。
    按实测的 min/max 归一化到 0..1，保留原图的明暗对比。"""
    vals = [luma(px[y][x]) for y in range(h) for x in range(w) if px[y][x][3] > 8]
    lo, hi = min(vals), max(vals)
    if hi - lo < 1:
        hi = lo + 1
    return lambda p: (luma(p) - lo) / (hi - lo)


def build(artpack):
    for src, name, stops in JOBS:
        path = os.path.join(artpack, "assets", "scroller", "prison", src)
        w, h, px = read_png(path)
        norm = stretch(px, w, h)
        out = os.path.join(OUT_DIR, name)
        buf = [[(0, 0, 0, 0)] * w for _ in range(h)]
        for y in range(h):
            row = px[y]
            for x in range(w):
                p = row[x]
                if p[3] == 0:
                    continue
                r, g, b = ramp(norm(p), stops)
                buf[y][x] = (r, g, b, p[3])
        write_rgba(out, w, h, lambda x, y: buf[y][x])
        print("wrote %s (%dx%d)" % (os.path.relpath(out, ROOT), w, h))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        raise SystemExit("用法: build-deadcells-layers.py <artpack 目录>")
    build(sys.argv[1])
