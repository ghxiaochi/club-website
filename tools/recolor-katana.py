#!/usr/bin/env python3
"""把 images/arcade 下 Kenney 的白天配色重新着成《武士零》那样的冷黑霓虹。

用法：
    python3 tools/recolor-katana.py          # 从 *.orig.png 生成 *.png
    python3 tools/recolor-katana.py --check  # 只检查，不写文件

武士零的取色思路和上一版（黑底霓虹）不一样：
  · 底子几乎全黑，但带一点蓝紫，不是纯黑 —— 纯黑会把像素边缘吃掉
  · 只用三种强调色：血一样的品红、冷青、灯一样的琥珀
  · 白不是白，是骨白；灰也不是灰，是冷紫灰
  · 绿色系整体收成暗青绿（草地只在画面上方一小条，不能抢）

只做 RGB 替换：形状、透明通道、尺寸一律不动，所以图集的
20 列 × 18px 网格坐标全部不变，js/arcade.js 里的 T / C 表不用改。
原始素材必须留在 *.orig.png，脚本永远从它们读、往 *.png 写。
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pngio import read_png, write_rgba  # noqa: E402

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "images", "arcade")
CHECK = "--check" in sys.argv

# 底子：蓝紫向的近黑，五档
BASE0 = (0x08, 0x06, 0x0f)
BASE1 = (0x14, 0x11, 0x1f)
BASE2 = (0x1f, 0x1a, 0x2b)
BASE3 = (0x2a, 0x24, 0x3c)
BASE4 = (0x3d, 0x35, 0x53)
BASE5 = (0x54, 0x49, 0x6d)
# 品质：冷紫灰三档
GRAY0 = (0x6b, 0x60, 0x82)
GRAY1 = (0x9a, 0x92, 0xad)
GRAY2 = (0xbf, 0xb8, 0xc9)
# 三种强调色
BONE = (0xec, 0xe6, 0xdc)
BONE2 = (0xc9, 0xc2, 0xb6)
MAGENTA = (0xff, 0x2e, 0x63)
MAGENTA_D = (0xb8, 0x14, 0x3f)
MAGENTA_L = (0xff, 0x7b, 0xa0)
CYAN = (0x22, 0xe3, 0xe8)
CYAN_D = (0x0a, 0x8f, 0x9c)
CYAN_L = (0x8f, 0xf5, 0xf7)
AMBER = (0xff, 0xc2, 0x33)
AMBER_L = (0xff, 0xe0, 0x8a)
# 草地：暗青绿，两档 + 亮边
TEAL = (0x23, 0x32, 0x3c)
TEAL_D = (0x1a, 0x26, 0x30)
TEAL_DD = (0x14, 0x1e, 0x26)
TEAL_L = (0x2f, 0xd3, 0xd8)

MAP = {
    # ---------- 泥土 / 地面主体 ----------
    (0xcb, 0x81, 0x5e): BASE2,        # 泥土主色
    (0xab, 0x61, 0x58): BASE0,        # 泥土暗部
    (0xf4, 0xac, 0x66): BASE3,        # 泥土亮部
    (0xf4, 0xcc, 0xa1): BASE4,        # 泥土最亮
    (0xee, 0xa1, 0x60): BASE1,
    (0xe2, 0x9f, 0x7b): BASE3,
    # ---------- 草地 ----------
    (0x71, 0xaa, 0x34): TEAL,
    (0xb6, 0xd5, 0x3c): TEAL_L,
    (0x34, 0x65, 0x47): TEAL_DD,
    (0x34, 0x55, 0x51): TEAL_D,
    (0x3c, 0x59, 0x56): TEAL_D,
    # ---------- 石板 / 铁 ----------
    (0x43, 0x4a, 0x5f): BASE3,
    (0x95, 0x9a, 0xb1): GRAY0,
    (0xdc, 0xe1, 0xe7): GRAY1,
    # ---------- 水 / 冰 / 机械 ----------
    (0x2c, 0xc5, 0xf6): CYAN,
    (0x14, 0x90, 0xc3): CYAN_D,
    (0x8c, 0xde, 0xfa): CYAN_L,
    (0x4c, 0xe5, 0xfd): CYAN_L,
    (0x0f, 0x68, 0x8d): (0x05, 0x4a, 0x52),
    (0xbe, 0xde, 0xf1): BONE2,
    (0xdf, 0xf6, 0xf5): BONE,
    # ---------- 砖 / 血 ----------
    (0xdd, 0x44, 0x2c): MAGENTA,
    (0x98, 0x1a, 0x2d): MAGENTA_D,
    (0xfc, 0x68, 0x3b): MAGENTA_L,
    (0xfb, 0x63, 0x38): MAGENTA_L,
    (0xfc, 0xc7, 0x82): (0xff, 0xa8, 0xbd),
    # ---------- 金 / 灯 ----------
    (0xf4, 0xb4, 0x1b): AMBER,
    (0xfe, 0xe4, 0x81): AMBER_L,
    # ---------- 描边 / 纯白 ----------
    (0x6f, 0x3e, 0x43): BASE0,
    (0xff, 0xff, 0xff): BONE,
    # ---------- 角色皮肤（绿色 → 骨白面具）----------
    (0x5a, 0xd2, 0x8c): BONE,
    (0x86, 0xf6, 0xbb): (0xf9, 0xf5, 0xee),
    (0x34, 0x99, 0x5e): TEAL,
}


def recolor(name):
    path = os.path.join(SRC, name + ".png")
    src = os.path.join(SRC, name + ".orig.png")
    w, h, px = read_png(src)
    unmapped = {}

    def get(x, y):
        p = px[y][x]
        if p[3] == 0:
            return (0, 0, 0, 0)
        key = (p[0], p[1], p[2])
        if key in MAP:
            r, g, b = MAP[key]
            return (r, g, b, p[3])
        unmapped[key] = unmapped.get(key, 0) + 1
        return p

    if not CHECK:
        write_rgba(path, w, h, get)
    return w, h, unmapped


def bg(name, stops):
    src = os.path.join(SRC, name + ".orig.png")
    w, h, px = read_png(src)
    if CHECK:
        return w, h

    def get(x, y):
        t = y / max(1, h - 1)
        seg = min(len(stops) - 2, int(t * (len(stops) - 1)))
        lt = t * (len(stops) - 1) - seg
        a, b = stops[seg], stops[seg + 1]
        return (round(a[0] + (b[0] - a[0]) * lt),
                round(a[1] + (b[1] - a[1]) * lt),
                round(a[2] + (b[2] - a[2]) * lt), 255)

    write_rgba(os.path.join(SRC, name + ".png"), w, h, get)
    return w, h


def main():
    bad = 0
    for name in ("tiles", "chars"):
        w, h, un = recolor(name)
        tag = "校验" if CHECK else "已写"
        print(f"{name}: {w}x{h} {tag}，未映射 {len(un)} 种")
        for k, v in sorted(un.items(), key=lambda kv: -kv[1])[:10]:
            print(f"    #{k[0]:02x}{k[1]:02x}{k[2]:02x}  {v}")
        bad += len(un)

    # 背景三段：压到几乎全黑，只留蓝紫
    bg("background_top", [(0x04, 0x03, 0x08), (0x0b, 0x09, 0x14)])
    bg("background_middle", [(0x06, 0x05, 0x0c), (0x10, 0x0d, 0x1a)])
    bg("background_bottom", [(0x0b, 0x09, 0x14), (0x16, 0x12, 0x24)])
    print("背景三段：冷黑渐变")

    if bad:
        print(f"\n有 {bad} 个像素没匹配上调色板 —— 说明原图变了，先补 MAP。")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
