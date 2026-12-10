#!/usr/bin/env python3
"""从 Dead Cells 复刻素材包切出主角图集与斩击火花图集。

素材来源（assets/atlas/）：
  beheaded.atlas + beheaded0/1/2.png   主角「无头骑士」，10234 帧
  fxWeapon.atlas + fxWeapon-0/1.png   武器特效，含 Fxhit_noblood 血花

为什么要换：现在第 0 行是 40×29 的武士，动作全靠 drawCharX 的旋转/压扁
硬做出来。包里这套主角自带 idle/run/roll/攻击/起跳/落地/冲刺 七组真帧，
翻滚不必再转一整圈，出手也不必再靠整张图歪过去。

契约（和 chars.png 一致，绘制端直接复用 drawCharX 的几何）：
  单元格 28×28（CHAR_CELL），脚底支点在格子底边往上 3px（CHAR_FOOT）
  每行一种动作，最多 9 列；index = 行 * 9 + 列
  朝向：素材默认朝右，绘制端 flip = dir < 0

缩放：原画每帧画布 150×150，主角实际可见高度约 52px。本作玩家碰撞盒
14×24，所以按 0.44 缩到约 23px 高（s = 0.44）。锚点取 idle_00 的可见框：
底边对齐格子脚线、中心对齐格子中线 —— 所有帧共用这一个仿射映射，
所以跑动/出手不会相对站姿抖动。

配色：原画的像素其实是「材质掩码」，不是成品色。实测 beheaded 全身
G 恒为 96、B 恒为 0，R 只在 222..243 之间浮动，整帧只有 22 个明度档；
直接拷过来是一坨橙色剪影（见 MANIFEST 里的原始帧）。原作靠 gradientMap.png
（256x16 的 RGB->渐变 查表）在运行时上色，这里同样按明度重映射到本作的
墨黑青灰族四档，并补一圈 1px 近黑描边 —— 原画没有暗部，不描边在深色
背景上会糊成一片。这一步是程序补的，不是原作素材。

用法：python3 tools/build-deadcells-hero.py <artpack 目录>
输出：images/arcade/hero.png   (252×196，9 列 × 7 行 × 28)
      images/arcade/fx_hit.png (432×32， 9 列 × 1 行 × 48×32)
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pngio import read_png, write_rgba

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "images", "arcade")

CELL = 28
COLS = 9
FOOT = 3

# 每行取的帧：行序与 js/arcade.js 的 HERO 常量一一对应
ROWS = [
    ("idle", ["idle_00", "idle_11", "idle_22", "idle_33"]),
    ("run", ["run_00", "run_03", "run_06", "run_09", "run_12", "run_16"]),
    ("atk", ["AtkKatanaA_00", "AtkKatanaA_07", "AtkKatanaA_13", "AtkKatanaA_19"]),
    ("roll", ["rolling_00", "rolling_03", "rolling_06", "rolling_09", "rolling_12", "rolling_14"]),
    ("jump", ["jumpUp_00", "jumpUp_02", "jumpUp_04"]),
    ("land", ["land_00", "land_01"]),
    ("dash", ["dash_00", "dash_03", "dash_05"]),
]

SCALE = 0.44
ANCHOR_FRAME = "idle_00"

# 明度四档 -> 本作色板（与 tools/recolor-katana.py 同一套常量）
TONE_STOPS = [
    (0x1f, 0x1a, 0x2b),   # BASE2  暗部
    (0x6b, 0x60, 0x82),   # GRAY0  中间调偏暗
    (0xbf, 0xb8, 0xc9),   # GRAY2  中间调
    (0xec, 0xe6, 0xdc)    # BONE   高光
]
# 分档不写死明度绝对值：原画是材质掩码（G≡96、B≡0），真实明度 = 0.299R+56.4，
# 落在 122..129 这个很窄的区间里。写死 246/248/249 那种「按 R 当明度」猜出来的
# 切点会把整只主角压进同一档，出来是一坨纯色剪影。改成按本批像素的明度分位数
# 现算：这样即使换皮肤（换一套掩码通道）也不会塌成一色。
TONE_QUANTILES = (0.22, 0.48, 0.63)
OUTLINE = (0x08, 0x06, 0x0f)  # BASE0，近黑描边

# 斩击火花：Fxhit_noblood 13 帧里取 9 帧做一条
FX_PREFIX = "Fxhit_noblood"
FX_PICK = [0, 1, 2, 3, 4, 5, 6, 8, 10]
FX_CELL_W, FX_CELL_H = 48, 32
FX_SCALE = 0.42


def load_pages(artpack):
    cache = {}

    def page(name):
        if name not in cache:
            cache[name] = read_png(os.path.join(artpack, "assets", "atlas", name))[2]
        return cache[name]

    return page


def visible_box(px, f):
    """返回帧在 150×150 画布坐标里的可见框 (x0, y0, x1, y1)，右下开区间。"""
    x0 = y0 = 10 ** 9
    x1 = y1 = -1
    for y in range(f["h"]):
        row = px[f["y"] + y]
        for x in range(f["w"]):
            if row[f["x"] + x][3] > 8:
                cx = f["dx"] + x
                cy = f["dy"] + y
                if cx < x0: x0 = cx
                if cx > x1: x1 = cx
                if cy < y0: y0 = cy
                if cy > y1: y1 = cy
    if x1 < 0:
        return None
    return x0, y0, x1, y1


def luma(p):
    return 0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]


def mask_value(p):
    """取掩码的「档位数值」。

    beheaded 全身是 G≡96 / B≡0、R 在 222..243 之间浮动的材质掩码：真正的
    22 个明度档全部记在 R 上，转成亮度只剩 123..129 七档，再按亮度分位数
    切就会四档塌成一档（实测出来整只主角只有 2 种颜色）。所以这里直接拿
    R 当档位；R 区间异常窄时再退回亮度。"""
    return p[0]


def tone(p, cuts=None):
    """把一个材质像素按档位落到本作色板上，透明像素原样返回。"""
    if p[3] <= 8:
        return p
    v = mask_value(p)
    i = 0
    for cut in (cuts or TONE_QUANTILES_CACHE["cuts"]):
        if v > cut:
            i += 1
    r, g, b = TONE_STOPS[i]
    return (r, g, b, p[3])


TONE_QUANTILES_CACHE = {"cuts": (0.0, 0.0, 0.0)}


def compute_cuts(buf, w, h):
    """按不透明像素的明度分位数算三个切点，写进 TONE_QUANTILES_CACHE。"""
    vals = []
    lums = set()
    for y in range(h):
        row = buf[y]
        for x in range(w):
            p = row[x]
            if p[3] > 8:
                vals.append(mask_value(p))
                lums.add(round(luma(p)))
    if len(set(round(v) for v in vals)) < 4 and len(lums) >= 4:
        # 掩码红通道本身没分层（例如纯白平涂的 UI 图集），退回亮度
        vals = [luma(p) for y in range(h) for p in buf[y] if p[3] > 8]
    if not vals:
        TONE_QUANTILES_CACHE["cuts"] = (0.0, 0.0, 0.0)
        return
    vals.sort()
    cuts = []
    for q in TONE_QUANTILES:
        idx = min(len(vals) - 1, int(round(q * (len(vals) - 1))))
        cuts.append(vals[idx])
    # 分位数撞车（大片同色）时拉开一档，避免四档塌成两档
    for i in range(1, 3):
        if cuts[i] <= cuts[i - 1]:
            cuts[i] = cuts[i - 1] + 0.5
    TONE_QUANTILES_CACHE["cuts"] = tuple(cuts)
    print("  明度切点 %s（样本 %d 像素，范围 %.1f..%.1f）" %
          (", ".join("%.1f" % c for c in cuts), len(vals), vals[0], vals[-1]))


def finish_cell(buf, ox, oy, size):
    """对单格做「明度映射 + 1px 近黑描边」，越界到邻格的一律不写。
    逐格做而不是整张做：整张做时，贴着格子右边的那一圈描边会渗进
    下一格最左列，变成邻帧身上的一颗黑点。"""
    for y in range(oy, oy + size):
        for x in range(ox, ox + size):
            buf[y][x] = tone(buf[y][x])
    ring = []
    for y in range(oy, oy + size):
        for x in range(ox, ox + size):
            if buf[y][x][3] > 8:
                continue
            for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                ny, nx = y + dy, x + dx
                if oy <= ny < oy + size and ox <= nx < ox + size and buf[ny][nx][3] > 8:
                    ring.append((y, x))
                    break
    for y, x in ring:
        buf[y][x] = OUTLINE + (255,)


def main():
    if len(sys.argv) < 2:
        raise SystemExit("用法: build-deadcells-hero.py <artpack 目录>")
    artpack = sys.argv[1]
    idx = json.load(open(os.path.join(artpack, "atlas_index.json")))
    # 帧名在各图集之间重复（idle_00 在十几个角色里都有），必须按 (图集, 帧名) 取
    hero = {}
    fx = {}
    for f in idx["frames"]:
        if f["atlas"] == "beheaded.atlas":
            hero[f["name"]] = f
        elif f["atlas"] == "fxWeapon.atlas":
            fx[f["name"]] = f
    page = load_pages(artpack)

    # ---- 锚点：idle_00 的可见框 ----
    a = hero[ANCHOR_FRAME]
    ax0, ay0, ax1, ay1 = visible_box(page(a["page"]), a)
    anchor_cx = (ax0 + ax1) / 2.0
    anchor_yb = ay1 + 1
    cell_cx = CELL / 2.0
    cell_fy = CELL - FOOT

    def place(frame, out, ox, oy):
        """把一帧按统一仿射映射画进 out 的 (ox, oy) 起点，越界丢弃。"""
        px = page(frame["page"])
        for y in range(frame["h"]):
            row = px[frame["y"] + y]
            for x in range(frame["w"]):
                p = row[frame["x"] + x]
                if p[3] <= 8:
                    continue
                cx = frame["dx"] + x
                cy = frame["dy"] + y
                tx = int(round(cell_cx + (cx - anchor_cx) * SCALE))
                ty = int(round(cell_fy + (cy - anchor_yb) * SCALE))
                if 0 <= tx < CELL and 0 <= ty < CELL:
                    out[oy + ty][ox + tx] = p

    W, H = COLS * CELL, len(ROWS) * CELL
    buf = [[(0, 0, 0, 0)] * W for _ in range(H)]
    missing = []
    for r, (label, names) in enumerate(ROWS):
        for c, nm in enumerate(names):
            f = hero.get(nm)
            if not f:
                missing.append(nm)
                continue
            place(f, buf, c * CELL, r * CELL)
        print("  row %-4s %d 帧" % (label, len(names)))

    compute_cuts(buf, W, H)
    for r in range(len(ROWS)):
        for c in range(COLS):
            finish_cell(buf, c * CELL, r * CELL, CELL)
    out = os.path.join(OUT_DIR, "hero.png")
    write_rgba(out, W, H, lambda x, y: buf[y][x])
    print("wrote %s (%dx%d)" % (os.path.relpath(out, ROOT), W, H))
    if missing:
        print("  缺帧:", ", ".join(missing))

    # ---- 斩击火花 ----
    fx_names = sorted([n for n in fx if n.startswith(FX_PREFIX + "/")],
                      key=lambda n: int(n.rsplit("_", 1)[1]))
    picks = [fx_names[i] for i in FX_PICK if i < len(fx_names)]
    FW, FH = len(picks) * FX_CELL_W, FX_CELL_H
    fbuf = [[(0, 0, 0, 0)] * FW for _ in range(FH)]
    for i, nm in enumerate(picks):
        f = fx[nm]
        px = page(f["page"])
        bx0, by0, bx1, by1 = visible_box(px, f)
        bcx = (bx0 + bx1) / 2.0
        bcy = (by0 + by1) / 2.0
        ox = i * FX_CELL_W
        for y in range(f["h"]):
            row = px[f["y"] + y]
            for x in range(f["w"]):
                p = row[f["x"] + x]
                if p[3] <= 8:
                    continue
                tx = int(round(FX_CELL_W / 2 + (f["dx"] + x - bcx) * FX_SCALE))
                ty = int(round(FX_CELL_H / 2 + (f["dy"] + y - bcy) * FX_SCALE))
                if 0 <= tx < FX_CELL_W and 0 <= ty < FX_CELL_H:
                    fbuf[ty][ox + tx] = p
    out2 = os.path.join(OUT_DIR, "fx_hit.png")
    write_rgba(out2, FW, FH, lambda x, y: fbuf[y][x])
    print("wrote %s (%dx%d)  %d 帧" % (os.path.relpath(out2, ROOT), FW, FH, len(picks)))


if __name__ == "__main__":
    main()
