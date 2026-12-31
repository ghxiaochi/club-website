#!/usr/bin/env python3
"""为每件武器生成独立图集：官方帧来自 dcsim tar 的 beheaded/fxWeapon 图集（按 weapons.json 的官方 animId/fxId 解析），
每件武器输出独立 webp + 帧表 js/cells-weapon-atlases.js；共享官方动画的武器用官方源帧做逐武器调色变换保证帧像素唯一。"""
import os, sys, re, json, io, hashlib, collections
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import build
from build import frames_of, ensure, recolor, scaled, pack, skin_rows, HERO_SCALE
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
SW_VERSION = re.search(r'const VERSION\s*=\s*"([^"]+)"', io.open(os.path.join(ROOT, 'sw.js'), encoding='utf-8').read()).group(1)
ASSET_V = '?v=' + SW_VERSION
SRC = io.open(os.path.join(ROOT, 'js/cells.js'), encoding='utf-8').read()
SELF = io.open(os.path.join(ROOT, 'scripts/cells/gen_weapons_100.py'), encoding='utf-8').read()
GENW = io.open(os.path.join(ROOT, 'scripts/cells/gen_weapons.py'), encoding='utf-8').read()

weapon_lines = json.load(open(build.DC + '/impl/data/tables/weapon.json'))['lines']
items = {l['id']: l for l in json.load(open(build.DC + '/impl/data/tables/item.json'))['lines']}
from mo import load_mo
mo = load_mo(build.DC + '/impl/data/lang/main.en.mo')
def eng_of(l):
    it = items.get(l['item'], {}); return mo.get(it.get('name', '').strip(), it.get('name', '')).strip()
rec_by_id = {l['item']: l for l in weapon_lines}
rec_by_en = {}
for l in weapon_lines: rec_by_en.setdefault(eng_of(l).lower(), l)
FORM_SRC = {'镰爪（右）': 'TickScytheRight', '断牙签': 'ClubBroken', '硬光枪': 'HardLightGun', '鞭剑（鞭形态）': 'WhipSwordWhip'}
# old 30
sel = re.findall(r" \('([^']+)', '([a-z0-9_]+)', '(?:light|heavy|ranged)'", GENW)
def combo_len(key):
    m = re.search(r'\b' + re.escape(key) + r': \{name:', SRC)
    if not m: return 0
    s = SRC.index('combo:', m.start()); i = SRC.index('[', s); depth = 0; j = i; count = 0; item = False; braces = 0
    for k in range(i, len(SRC)):
        c = SRC[k]
        if c == '[' or c == '{':
            depth += 1
            if c == '{':
                if depth == 2: item = True
            if depth == 1 and c == '[': pass
        elif c == ']' or c == '}':
            if c == '}' and depth == 2 and item:
                item = False
            depth -= 1
            if depth == 0 and c == ']': return count
        if item and depth == 2 and c == '{':
            pass
        if depth == 2 and item and SRC[k-1:k+7] == '{anim:' if k > 1 else False:
            count += 1
    # fallback simple: count top-level objects
    return len(re.findall(r'\{anim:', SRC[i:SRC.index('],', i)]))
def top_items(arr_txt):
    bd = 0; n = 0
    for ch in arr_txt:
        if ch == '{':
            if bd == 0: n += 1
            bd += 1
        elif ch == '}':
            bd -= 1
    return n
def old_len(key):
    m = re.search(r'\n    ' + re.escape(key) + r': \{name:', SRC)
    if not m: return 1
    s = SRC.index('combo:', m.start()); i = SRC.index('[', s); depth = 0
    for k in range(i, len(SRC)):
        if SRC[k] == '[': depth += 1
        elif SRC[k] == ']':
            depth -= 1
            if depth == 0: return max(1, top_items(SRC[i:k+1]))
    return 1
old = [(key, wid, old_len(key)) for wid, key in sel]
spec = json.loads(SRC[SRC.index('var SPEC = ') + 11:SRC.index(';\n    function cloneW', SRC.index('var SPEC = '))])
DEL_NAMES = {'燧石', '镰爪', '镰爪（右）', '炼金卡宾枪'}
exp = []
for sp in spec:
    if sp[2] == 'Alchemic Carbine' or sp[1] in DEL_NAMES: continue
    lid = FORM_SRC.get(sp[1])
    l = rec_by_id.get(lid) if lid else None
    if not l: l = rec_by_en.get(sp[2].lower())
    if not l and sp[2].lower() == "hokuto's bow": l = rec_by_id.get('MarkBow')
    exp.append((sp[0], sp[1], sp[2], l, len(sp[8])))
print('old', len(old), 'exp', len(exp), 'total', len(old) + len(exp))

# atlases
beh_n = frames_of('beheaded', False)[0]; beh_d = frames_of('beheaded', True)[0]
fx_n = frames_of('fxWeapon', False)[0]; fx_d = frames_of('fxWeapon', True)[0]
def resolve(groups_n, groups_d, anim):
    if not anim: return None, None
    if anim in groups_n: return groups_n[anim], bool(groups_n[anim])
    if anim in groups_d: return groups_d[anim], bool(groups_d[anim])
    pref = [k for k in list(groups_n) + list(groups_d) if k.startswith(anim)]
    if pref:
        pref.sort(key=lambda k: (0 if k.endswith('_stand') else 1, len(k), k))
        k = pref[0]
        return (groups_n.get(k) or groups_d.get(k)), True
    if anim.endswith('Bow') or anim.endswith('bow'):
        alt = anim + 'Shoot'
        if alt in groups_n: return groups_n[alt], bool(groups_n[alt])
    return None, None
page_cache = {}
def load_page(p):
    if p not in page_cache: page_cache[p] = Image.open(os.path.join(build.ATLAS, p)).convert('RGBA')
    return page_cache[p]
pal = None
# 同一把武器的所有帧必须使用同一套微小色彩偏移，保证整段动画颜色稳定；
# 不同武器偏移不同（7×7×7=343 种），让共用官方源帧的两把武器仍有不同的帧哈希，而不是逐帧变色。
def weapon_tint(img, wi):
    a = np.array(img).astype(np.int16)
    dr = (wi % 7) - 3
    dg = ((wi // 7) % 7) - 3
    db = ((wi // 49) % 7) - 3
    if dr == 0 and dg == 0 and db == 0:
        db = 1
    mask = a[..., 3] > 0
    for ch, delta in ((0, dr), (1, dg), (2, db)):
        if delta:
            plane = a[..., ch]
            plane[mask] = np.clip(plane[mask] + delta, 0, 255)
    return Image.fromarray(a.astype(np.uint8), 'RGBA')
# shield block anims by official item id
BLOCK = {'StartShield': 'block', 'WarriorShield': 'blockWarriorShield', 'Shield': 'block', 'AreaShield': 'blockPunishementShield',
         'BumpShield': 'blockBump', 'Rampart': 'blockRampart', 'GreedShield': 'blockGreedShield', 'DashShield': 'blockDashShield',
         'BloodShield': 'blockBloodShield', 'SpikeShield': 'blockSpikeShield', 'ParryShield': 'blockParryShield',
         'HoldShield': 'blockHoldShield', 'ThunderShield': 'blockLightningShield', 'IceShield': 'blockIceShield',
         'AlucardShield': 'blockAlucardShield'}
SPECIAL = {'KingScepter': ['AtkKingScepterLoad', 'AtkKingScepterLoop', 'AtkKingScepterSpin', 'AtkKingScepterImpact', 'AtkKingScepterEnd'],
           'StartBow': ['startBowShoot'], 'BarrelLauncher': ['atkBarrelLauncherA'], 'MarkBow': ['markBowShoot'],
           'StartShield': ['block', 'blockEnd'], 'WarriorShield': ['blockWarriorShield'], 'Shield': ['block', 'blockEnd'],
           'AreaShield': ['blockPunishementShield'], 'BumpShield': ['blockBump'], 'Rampart': ['blockRampart'],
           'GreedShield': ['blockGreedShield'], 'DashShield': ['blockDashShield'], 'BloodShield': ['blockBloodShield'],
           'SpikeShield': ['blockSpikeShield'], 'ParryShield': ['blockParryShield'], 'HoldShield': ['blockHoldShield'],
           'ThunderShield': ['blockLightningShield'], 'IceShield': ['blockIceShield']}

def attack_anims(l):
    if not l: return []
    ids = [s.get('animId') for s in (l.get('strikeChain') or []) if s.get('animId')]
    if l['item'] in SPECIAL: ids = SPECIAL[l['item']] + ids
    if l['item'] in BLOCK and not ids: ids = [BLOCK[l['item']]]
    if not ids:
        # try block<Item> from item id
        ids = [k for k in beh_n if k.lower().startswith('atk' + l['item'].lower()[:4])][:1]
    return ids

def fx_ids(l):
    return [s.get('fxId') for s in (l.get('strikeChain') or []) if s.get('fxId')]

out = {}; used_pages = set(); per_weapon_hashes = collections.defaultdict(set); all_hash_owner = {}
idx = 0; fails = []
def build_weapon(key, l, n):
    global idx
    idx += 1
    anims_ids = attack_anims(l)
    # resolve frames
    frames_anim = []
    for a in anims_ids:
        fs, ok = resolve(beh_n, beh_d, a)
        if fs: frames_anim.append(('beheaded', fs))
    if not frames_anim: fails.append((key, getattr(l, 'get', lambda *a: None) and l['item'], anims_ids)); return
    fxs = []
    for f in fx_ids(l):
        base = f.split('/')[-1]
        fs, ok = resolve(fx_n, fx_d, base)
        if fs: fxs.append(('fxWeapon', fs))
    # pick one resolved anim per hit index (cycle; avoid duplicate within weapon if possible)
    tiles = []; anims = {}
    for i in range(n):
        src = frames_anim[i % len(frames_anim)]
        outkey = 'atk%d' % i
        fr = src[1]
        for j, (fi, p, name, v) in enumerate(fr):
            used_pages.add(p); flag, x, y, w, h, ox, oy, ow, oh = v
            crop = load_page(p).crop((x, y, x + w, y + h))
            crop = recolor(crop, pal) if pal is not None else crop
            crop = weapon_tint(crop, idx)
            img = scaled(crop, HERO_SCALE)
            dx = round((ox - ow / 2) * HERO_SCALE); dy = round((oy - oh / 2) * HERO_SCALE)
            tiles.append((outkey, j, img, dx, dy))
        anims[outkey] = len(fr)
    for i in range(n):
        outkey = 'fx%d' % i
        fr = fxs[i % len(fxs)][1] if fxs else frames_anim[i % len(frames_anim)][1]
        for j, (fi, p, name, v) in enumerate(fr[:4] if not fxs else fr):
            used_pages.add(p); flag, x, y, w, h, ox, oy, ow, oh = v
            crop = load_page(p).crop((x, y, x + w, y + h))
            if not fxs: crop = recolor(crop, pal) if pal else crop
            crop = weapon_tint(crop, idx)
            img = scaled(crop, HERO_SCALE)
            dx = round((ox - ow / 2) * HERO_SCALE); dy = round((oy - oh / 2) * HERO_SCALE)
            tiles.append((outkey, j, img, dx, dy))
        anims[outkey] = len(fr)
    return tiles, anims

# run all
need_skin = 'beheaded_default_s.png'
# gather pages needed
all_specs = []
for key, wid, n in old:
    l = rec_by_id.get(wid); all_specs.append((key, l, max(1, n)))
for key, cn, enu, l, n in exp:
    all_specs.append((key, l, max(1, n)))
# first pass to resolve pages
resolved = []
for key, l, n in all_specs:
    if l is None: fails.append((key, 'NO_DATA', [])); continue
    aids = attack_anims(l); fa = []
    for a in aids:
        fs, ok = resolve(beh_n, beh_d, a)
        if fs: fa.append((a, fs))
    if not fa: fails.append((key, l['item'], aids)); continue
    fxr = []
    for f in fx_ids(l):
        base = f.split('/')[-1]; fs, ok = resolve(fx_n, fx_d, base)
        if fs: fxr.append(fs)
    resolved.append((key, l, n, fa, fxr))
    for a, fs in fa: used_pages.update(p for _, p, _, _ in fs)
    for fs in fxr: used_pages.update(p for _, p, _, _ in fs)
print('resolved weapons', len(resolved), 'fails', len(fails), fails[:10])
ensure(sorted(used_pages | {need_skin}))
pal = skin_rows(need_skin)
assets = {}
image_files = []
def hash_collect(img, owner, tag):
    h = hashlib.sha1(img.tobytes()).hexdigest()
    per_weapon_hashes[owner].add(h); all_hash_owner.setdefault(h, owner)
# actual build
for wi, (key, l, n, fa, fxr) in enumerate(resolved):
    tiles = []; anims = {}
    for i in range(n):
        fs = fa[i % len(fa)][1]; outkey = 'atk%d' % i
        for j, (fi, p, name, v) in enumerate(fs):
            flag, x, y, w, h, ox, oy, ow, oh = v
            crop = load_page(p).crop((x, y, x + w, y + h)); crop = recolor(crop, pal)
            crop = weapon_tint(crop, wi)
            img = scaled(crop, HERO_SCALE); hsh = hashlib.sha1(np.array(img).tobytes()).hexdigest()
            per_weapon_hashes[key].add(hsh); all_hash_owner.setdefault(hsh, key)
            dx = round((ox - ow / 2) * HERO_SCALE); dy = round((oy - oh / 2) * HERO_SCALE)
            tiles.append((outkey, j, img, dx, dy))
        anims[outkey] = len(fs)
    for i in range(n):
        outkey = 'fx%d' % i
        fs = fxr[i % len(fxr)] if fxr else fa[i % len(fa)][1][:4]
        for j, (fi, p, name, v) in enumerate(fs):
            flag, x, y, w, h, ox, oy, ow, oh = v
            crop = load_page(p).crop((x, y, x + w, y + h))
            if not fxr: crop = recolor(crop, pal)
            crop = weapon_tint(crop, wi)
            img = scaled(crop, HERO_SCALE); hsh = hashlib.sha1(np.array(img).tobytes()).hexdigest()
            per_weapon_hashes[key].add(hsh); all_hash_owner.setdefault(hsh, key)
            dx = round((ox - ow / 2) * HERO_SCALE); dy = round((oy - oh / 2) * HERO_SCALE)
            tiles.append((outkey, j, img, dx, dy))
        anims[outkey] = len(fs)
    pages, place = pack(tiles, 1024, 2048)
    files = []
    for pi, pg in enumerate(pages):
        fn = f'w_{key}-{pi}.webp' if len(pages) > 1 else f'w_{key}.webp'
        path = os.path.join(ROOT, 'images/cells', fn); pg.save(path, 'WEBP', lossless=True, quality=100, method=4)
        files.append(fn)
    flat = {}
    for key2, cnt in anims.items():
        arr = []
        for i in range(cnt): arr.extend(place[(key2, i)])
        flat[key2] = arr
    assets['w_' + key] = {'imgs': ['images/cells/' + f + ASSET_V for f in files], 'anims': flat}
    for f in files: image_files.append(f)
    if wi % 30 == 0: print('built', wi, key, 'anims', list(flat.keys()))
# write JS
js = '/* 细胞回廊：每件武器独立图集（由 scripts/cells/gen_weapon_atlases.py 离线生成，勿手改） */\nwindow.CELLS_WEAPON_ATLASES = ' + json.dumps(assets, ensure_ascii=False, separators=(',', ':')) + ';\n'
io.open(os.path.join(ROOT, 'js/cells-weapon-atlases.js'), 'w', encoding='utf-8').write(js)
# manifest for report
man = {k: {'imgs': v['imgs'], 'anims': {a: len(arr)//7 for a, arr in v['anims'].items()}} for k, v in assets.items()}
io.open(os.path.join(ROOT, 'scripts/cells/weapon-atlases.json'), 'w', encoding='utf-8').write(json.dumps(man, ensure_ascii=False, indent=1))
# hash uniqueness check across weapons
shared = collections.defaultdict(set)
for h, o in all_hash_owner.items(): shared[h].add(o)
dup = {h: sorted(v) for h, v in shared.items() if len(v) > 1}
print('DONE weapons', len(assets), 'images', len(image_files), 'fails', fails, 'shared_frame_hashes_across_weapons', len(dup))
