#!/usr/bin/env python3
"""把复刻包图集裁帧、缩放、重打包成网页用图集 + JSON 帧表。

用法: python3 scripts/cells/build.py <repo_root> [set ...]
  不带 set 参数时构建全部；set 可选 hero fx proj enemies
"""
import sys, os, json, subprocess, math, re
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from atlas import parse

HERE = os.path.dirname(os.path.abspath(__file__))
# 来源与缓存目录都可用环境变量覆盖；默认指向共享区资料包与 /tmp 缓存
TAR = os.environ.get('CELLS_DC_TAR', '/root/share/DSHBox/deadcells_dcsim_v1.12_full.tar.xz')
DC = os.environ.get('CELLS_DC_CACHE', '/tmp/dc')
ATLAS = DC + '/artpack/assets/atlas'
PACK = os.environ.get('CELLS_DC_PACK', '/root/share/DSHBox/死亡细胞复刻资料包_v3.5_2026-12-27')
DATA_FILES = ['impl/data/tables/weapon.json', 'impl/data/tables/item.json', 'impl/data/lang/main.en.mo']


def ensure_data():
    """武器数据生成需要的表与语言文件（首次运行时从压缩包解出）。"""
    missing = [p for p in DATA_FILES if not os.path.exists(os.path.join(DC, p))]
    if missing:
        subprocess.run(['tar', '-xJf', TAR, '-C', DC] + missing, check=True)
NUM = re.compile(r'_(\d{1,4})$')


def ensure(paths):
    """解压缺失的 PNG 页面（相对 artpack/assets/atlas）。"""
    missing = [p for p in paths if not os.path.exists(os.path.join(ATLAS, p))]
    if not missing:
        return
    args = ['tar', '-xJf', TAR, '-C', DC] + ['artpack/assets/atlas/' + p for p in missing]
    subprocess.run(args, check=True)


_cache = {}


def frames_of(atlas):
    if atlas not in _cache:
        fr, pages = parse(os.path.join(ATLAS, atlas + '.atlas'))
        groups = {}
        order = []
        for p, n, v in fr:
            base = n.split('/')[-1]
            m = NUM.search(base)
            key = base[:m.start()] if m else base
            idx = int(m.group(1)) if m else None
            if key not in groups:
                groups[key] = []
                order.append(key)
            groups[key].append((idx, p, n, v))
        for k in groups:
            g = groups[k]
            if all(x[0] is not None for x in g):
                g.sort(key=lambda x: x[0])
        _cache[atlas] = (groups, order, pages)
    return _cache[atlas]


def skin_rows(name):
    path = os.path.join(ATLAS, name)
    if not os.path.exists(path):
        return None
    s = Image.open(path).convert('RGBA')
    return np.array(s)  # (rows, 256, 4)


def recolor(img, pal):
    a = np.array(img)
    out = np.zeros_like(a)
    mask = a[..., 3] > 0
    rows = np.minimum(a[..., 1] // 64, pal.shape[0] - 1)
    idx = np.minimum(a[..., 0], 255)
    out = pal[rows, idx]
    out[..., 3] = np.where(mask, a[..., 3], 0)
    return Image.fromarray(out, 'RGBA')


def scaled(crop, scale):
    w = max(1, round(crop.width * scale))
    h = max(1, round(crop.height * scale))
    return crop.convert('RGBa').resize((w, h), Image.BOX).convert('RGBA')


def pack(tiles, page_w=1024, page_h=2048):
    """tiles: [(key, i, img, dx, dy)] -> pages, placements"""
    tiles = sorted(tiles, key=lambda t: (-t[2].height, -t[2].width))
    pages = []
    cur = None
    place = {}
    for key, i, img, dx, dy in tiles:
        w, h = img.size
        if cur is not None and cur['x'] + w + 1 > page_w:
            cur['x'] = 1
            cur['y'] += cur['rowh'] + 1
            cur['rowh'] = 0
        if cur is None or cur['y'] + h + 1 > page_h:
            cur = {'img': Image.new('RGBA', (page_w, page_h), (0, 0, 0, 0)), 'x': 1, 'y': 1, 'rowh': 0}
            pages.append(cur)
        cur['img'].paste(img, (cur['x'], cur['y']))
        place[(key, i)] = (len(pages) - 1, cur['x'], cur['y'], w, h, dx, dy)
        cur['x'] += w + 1
        cur['rowh'] = max(cur['rowh'], h)
    out = []
    for pg in pages:
        bbox = pg['img'].getbbox()
        h = (bbox[3] if bbox else 1)
        h = min(page_h, ((h + 63) // 64) * 64)
        out.append(pg['img'].crop((0, 0, page_w, h)))
    return out, place


def build_set(out_dir, name, entries, scale, page_w=1024, page_h=2048, fmt='webp', tracks=None):
    """entries: [(atlas, anim, out_key, skin_or_None)]"""
    need = set()
    for atlas, anim, key, skin in entries:
        groups, order, pages = frames_of(atlas)
        if anim not in groups:
            raise SystemExit(f'{atlas}: 找不到动画 {anim}')
        for idx, p, n, v in groups[anim]:
            need.add(p)
        if skin:
            need.add(skin)
    ensure(sorted(need))
    imgs = {}
    pals = {}
    tiles = []
    anims = {}
    for atlas, anim, key, skin in entries:
        groups, order, pages = frames_of(atlas)
        pal = None
        if skin:
            if skin not in pals:
                pals[skin] = skin_rows(skin)
            pal = pals[skin]
        frames = []
        for i, (idx, p, n, v) in enumerate(groups[anim]):
            if p not in imgs:
                imgs[p] = Image.open(os.path.join(ATLAS, p)).convert('RGBA')
            flag, x, y, w, h, ox, oy, ow, oh = v
            crop = imgs[p].crop((x, y, x + w, y + h))
            if pal is not None:
                crop = recolor(crop, pal)
            img = scaled(crop, scale)
            dx = round((ox - ow / 2) * scale)
            dy = round((oy - oh / 2) * scale)
            tiles.append((key, i, img, dx, dy))
            frames.append(None)
        anims[key] = frames
    pages, place = pack(tiles, page_w, page_h)
    files = []
    for pi, pg in enumerate(pages):
        fn = f'{name}-{pi}.{fmt}' if len(pages) > 1 else f'{name}.{fmt}'
        path = os.path.join(out_dir, fn)
        if fmt == 'webp':
            pg.save(path, 'WEBP', lossless=True, quality=100, method=4)
        else:
            pg.save(path, 'PNG', optimize=True)
        files.append(fn)
    for key, frames in anims.items():
        flat = []
        for i in range(len(frames)):
            flat.extend(place[(key, i)])
        anims[key] = flat
    total = sum(os.path.getsize(os.path.join(out_dir, f)) for f in files)
    print(f'  {name}: {len(anims)} 动画 / {len(tiles)} 帧 / {len(pages)} 页 / {total/1024:.0f} KB')
    out = {'imgs': ['images/cells/' + f for f in files], 'anims': anims}
    if tracks:
        # 根位移：骨骼 Spine2 相对画布中心的水平偏移（逻辑像素），供运行时让逻辑位置跟随动画
        root = {}
        for atlas, anim, key, skin in entries:
            tr = tracks.get(anim, {}).get('Bip001 Spine2')
            fr = groups[anim]
            if not tr or len(tr) != len(fr) * 3:
                continue
            root[key] = [round((tr[i * 3] - v[7] / 2) * scale, 1) for i, (idx, p, n, v) in enumerate(fr)]
        out['root'] = root
        print(f'  {name}: 根位移 {len(root)} 组动画')
    return out


# ---------------------------------------------------------------- 配置
WEAPON_IDS = ['QuickSword', 'BackStabber', 'Burner', 'Katana', 'Spear', 'Rapier', 'DashSword', 'Whip', 'Pan', 'ParryBlade',
              'BroadSword', 'Shovel', 'StunMace', 'KingsSpear', 'PerfectHalberd', 'HeavyAxe', 'WreckingBall', 'Shark', 'AdeleScythe', 'Club',
              'FastBow', 'LongBow', 'FrostBow', 'CrossBow', 'MultiCrossBow', 'ExplosiveCrossBow', 'ThrowingKnife', 'Blowgun', 'Lightning', 'ThrowingCards']
HERO_BASE = ['idle', 'run', 'jumpUp', 'jumpTransition', 'land', 'jumpDown', 'rollStart', 'rolling', 'rollEnd', 'crouch', 'crouchIdle',
             'stun', 'dead', 'headPopStart', 'headPopLoop', 'headPopEnd', 'drink', 'castA', 'castAIdle', 'kick', 'crouchInteract',
             'interactIdle', 'lethalHit']
HERO_EXTRA = ['LoadAtkKatanaA', 'AtkKatanaA', 'BigourdinAtkAPreload', 'BigourdinAtkBPreload', 'BigourdinAtkCPreload',
              'fastBow', 'fastBowShoot', 'longBow', 'longBowShoot', 'frostBow', 'frostBowShoot', 'crossbowShoot', 'heavyCrossBowReload',
              'multiCrossbowShoot', 'explosiveCrossbowShoot', 'throw', 'blowgunAtk', 'blowgunLoad', 'blowgunAtkShoot', 'idleCastA',
              'AtkCardsA', 'AtkCardsB', 'AtkCardsC', 'AtkCardsE']
PROJ = [('gameElements', 'smallArrow'), ('gameElements', 'tinyArrow'), ('gameElements', 'amazonArrow'), ('gameElements', 'iceArrow'),
        ('gameElements', 'explosiveArrow'), ('gameElements', 'heavyArrow'), ('gameElements', 'magicArrow'), ('gameElements', 'organicArrow'),
        ('gameElements', 'smallBolt0'), ('gameElements', 'thrown_items_knife'), ('gameElements', 'kunai'), ('gameElements', 'blowdart'),
        ('gameElements', 'axeBall0'), ('gameElements', 'boomerang0'), ('gameElements', 'torchBullet0'), ('gameElements', 'alchemyBullet'),
        ('gameElements', 'magicMissile'), ('gameElements', 'shuriken'),
        ('fxCommon', 'beheadedCard'), ('fxCommon', 'SimpleArrow'), ('fxCommon', 'fxFireBall0'), ('fxCommon', 'fxIceRock0'),
        ('fxCommon', 'lightningBolts'), ('fxCommon', 'explosion'), ('fxCommon', 'fxMagicOrb'),
        ('Shark_Weapon_Thrown', 'thrown'), ('Shark_Weapon_Gnaw', 'gnaw')]
ANIM_ALIAS = {'crossbow': 'crossbowShoot', 'multiCrossbow': 'multiCrossbowShoot', 'explosiveCrossbow': 'explosiveCrossbowShoot'}
HERO_SCALE = 0.44
PROJ_SCALE = 0.44


def hero_entries():
    w = json.load(open(os.path.join(DC, 'impl/data/tables/weapon.json')))
    anims = []
    for l in w['lines']:
        if l['item'] not in WEAPON_IDS:
            continue
        for s in l.get('strikeChain') or []:
            a = s.get('animId')
            a = ANIM_ALIAS.get(a, a)
            if a and a not in anims:
                anims.append(a)
    for a in HERO_BASE + HERO_EXTRA:
        if a not in anims:
            anims.append(a)
    return [('beheaded', a, a, 'beheaded_default_s.png') for a in anims]


def fx_entries():
    w = json.load(open(os.path.join(DC, 'impl/data/tables/weapon.json')))
    ids = []
    for l in w['lines']:
        if l['item'] not in WEAPON_IDS:
            continue
        for s in l.get('strikeChain') or []:
            f = s.get('fxId')
            if f and f not in ids:
                ids.append(f)
    for f in ['fxThrow']:
        if f not in ids:
            ids.append(f)
    out = []
    for f in ids:
        base = f.split('/')[-1]
        groups, order, pages = frames_of('fxWeapon')
        if base in groups:
            out.append(('fxWeapon', base, base, None))
        else:
            print('  ! fxWeapon 缺少', f)
    return out


def proj_entries():
    return [(a, n, n, None) for a, n in PROJ]


def enemy_sets():
    """敌人/Boss：返回 {set_name: (entries, scale)}，由 enemies.json 配置驱动。"""
    cfg_path = os.path.join(HERE, 'enemies.json')
    if not os.path.exists(cfg_path):
        return {}
    cfg = json.load(open(cfg_path))
    sets = {}
    for set_name, c in cfg.items():
        entries = [(c['atlas'], a, a, c.get('skin')) for a in c['anims']]
        sets[set_name] = (entries, c['scale'])
    return sets


def main():
    repo = sys.argv[1]
    want = sys.argv[2:] or ['hero', 'fx', 'proj', 'enemies']
    out_dir = os.path.join(repo, 'images/cells')
    os.makedirs(out_dir, exist_ok=True)
    data_path = os.path.join(repo, 'js/cells-sprites.js')
    data = {}
    if os.path.exists(data_path):
        m = re.search(r'window\.CELLS_SPRITES\s*=\s*(\{.*\});\s*$', open(data_path, encoding='utf-8').read(), re.S)
        if m:
            data = json.loads(m.group(1))
    if 'hero' in want:
        tr_rel = 'artpack/assets/atlas/beheaded_tracks.json'
        if not os.path.exists(os.path.join(DC, tr_rel)):
            subprocess.run(['tar', '-xJf', TAR, '-C', DC, tr_rel], check=True)
        tracks = json.load(open(os.path.join(DC, tr_rel), encoding='utf-8'))
        data['hero'] = build_set(out_dir, 'hero', hero_entries(), HERO_SCALE, tracks=tracks)
    if 'fx' in want:
        data['fx'] = build_set(out_dir, 'fx', fx_entries(), HERO_SCALE, page_w=1024, page_h=1024)
    if 'proj' in want:
        data['proj'] = build_set(out_dir, 'proj', proj_entries(), PROJ_SCALE, page_w=512, page_h=512)
    if 'enemies' in want:
        for set_name, (entries, scale) in enemy_sets().items():
            data[set_name] = build_set(out_dir, set_name, entries, scale, page_w=1024, page_h=1024)
    with open(data_path, 'w', encoding='utf-8') as f:
        f.write('/* 细胞回廊：图集帧表（由复刻美术包离线生成，勿手改） */\n')
        f.write('window.CELLS_SPRITES = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
    print('写出', data_path, os.path.getsize(data_path) // 1024, 'KB')


if __name__ == '__main__':
    main()
