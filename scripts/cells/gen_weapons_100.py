#!/usr/bin/env python3
"""从复刻资料包 weapons.csv 生成扩容 100 件武器的官方数据块（名称/伤害序列/节奏/机制），动画与特效复用既有武器类别的图集帧。"""
import csv, io, re, json, os, sys
CSV = os.environ.get('CELLS_WEAPONS_CSV', '/root/share/DSHBox/死亡细胞复刻资料包_v3.5_2026-12-30/weapons.csv')
SRC = os.environ.get('CELLS_CELLS_JS', os.path.join(os.path.dirname(__file__), '..', '..', 'js', 'cells.js'))
rows = list(csv.DictReader(io.open(CSV, encoding='utf-8-sig')))
src = io.open(SRC, encoding='utf-8').read()
existing = set(re.findall(r'name:"([^"]+)", en:"([^"]+)"', src))
ex_cn = {a for a, b in existing}; ex_en = {b for a, b in existing}
by_cn = {}
all_by_cn = {}
melee, ranged, shields = [], [], []
for r in rows:
    all_by_cn[r['中文译名'].strip()] = r
    cat = r['官方类别']; cn = r['中文译名'].strip(); en = r['英文原名'].strip()
    if not cn or cn in ex_cn or en in ex_en: continue
    by_cn[cn] = r
    if '盾' in cat: shields.append((cn, en))
    elif '远程' in cat: ranged.append((cn, en))
    else: melee.append((cn, en))
forms = [('镰爪（右）', 'Right Scythe Claw', '镰爪'), ('断牙签', 'Broken Toothpick', '牙签'),
         ('硬光枪', 'Hard Light Gun', '硬光剑'), ('鞭剑（鞭形态）', 'Whip Sword, whip form', '鞭剑（剑形态）')]
light = melee[:34]; heavy = melee[34:] + shields + [(a, b) for a, b, _ in forms]; rng = ranged[:33]
form_src = {a: all_by_cn.get(s) for a, b, s in forms}
PAL = ["#9fe8ff", "#ff9db3", "#ffb05c", "#b6ffd0", "#ffd166", "#ff8a8a", "#cfd8dc", "#ffc6e8", "#a8c7ff", "#c79bff", "#7ef0ff", "#e6c79c"]

def fam_melee(cn, en):
    s = (cn + ' ' + en).lower()
    if '盾' in cn or 'shield' in s: return ('shovel', 'heavy')
    if 'whip' in s or '鞭' in cn: return ('whip', 'light')
    if any(k in s for k in ['spear', 'trident', 'lance', 'staff', 'scepter', 'pitchfork', 'halberd']) or any(k in cn for k in ['矛', '三叉戟', '长戟', '铁棍', '权杖', '纯粹之钉']): return ('spear' if 'heavy' not in s else 'lance', 'light')
    if any(k in s for k in ['boots', 'sandals', 'gauntlet', 'knuckle']): return ('rapier', 'light')
    if any(k in s for k in ['dagger', 'stiletto', 'rapier', 'needle', 'nail']): return ('assassin', 'light')
    if any(k in s for k in ['axe', 'hammer', 'mace', 'club', 'bat', 'comb', 'shears', 'tombstone', 'cleaver', 'oven']): return ('broadsword', 'heavy')
    if any(k in s for k in ['scythe', 'reaper', 'tentacle']): return ('reaper', 'heavy')
    if any(k in s for k in ['bow', 'flute']): return ('rapier', 'light')
    if any(k in s for k in ['sword', 'katana', 'blade', 'knife', 'claw', 'fangs', 'bone', 'pan', 'fans', 'flint']):
        return ('katana' if 'katana' in s else 'balanced', 'light')
    return ('balanced', 'light')

def fam_ranged(cn, en):
    s = (cn + ' ' + en).lower()
    if 'crossbow' in s or '弩' in cn:
        if '冰' in cn or 'ice' in s: return 'icebow'
        if '爆' in cn or 'explosive' in s: return 'explosive'
        if '连发' in cn or 'repeater' in s: return 'repeater'
        return 'heavycross'
    if 'bow' in s or '弓' in cn:
        if '冰' in cn or 'ice' in s or 'frost' in s: return 'icebow'
        if any(k in s for k in ['marksman', 'long', 'nerve', 'hokuto', 'gilded', 'infantry', 'magic']) or any(k in cn for k in ['神射', '北斗', '钢铁神经', '镀金', '魔法之弓', '步兵']): return 'marksman'
        return 'quickbow'
    if any(k in s for k in ['lightning', 'electric', '电']): return 'lightning'
    if any(k in s for k in ['card', 'deck']): return 'cards'
    if any(k in s for k in ['poison', 'venom', 'alchemic', '毒']): return 'blowgun'
    if any(k in s for k in ['explosive', 'grenade', 'bomb', 'fire', 'pyro', 'flame', '爆', '火', '烟']): return 'explosive'
    return 'knife'

def parse_hits(r):
    seq = r.get('伤害序列', '')
    hits = []
    for seg in re.split('[；;]', seq):
        m = re.search(r'第\s*\d+\s*击\s*([\d.]+)', seg)
        if not m: continue
        base = float(m.group(1))
        crit = None
        pm = re.search(r'\(([^)]*)\)', seg)
        if pm:
            cm = re.search(r'([\d.]+)', pm.group(1))
            if cm: crit = float(cm.group(1))
        hits.append((base, crit))
    if not hits:
        m = re.search(r'([\d.]+)', seq)
        if m: hits = [(float(m.group(1)), None)]
    return hits[:8]

def parse_total(r, n):
    s = r.get('官方连击说明', '') + ' ' + r.get('攻速与前后摇', '')
    m = re.search(r'every\s+([\d.]+)\s*seconds', s, re.I)
    if not m: m = re.search(r'总时长\s*([\d.]+)s', s)
    if m: return max(0.25, float(m.group(1)))
    return max(0.3, n * 0.42)

def build(cn, en, kind, key, idx, src_cn=None):
    r = all_by_cn.get(src_cn or cn) if src_cn else by_cn.get(cn)
    if not r:
        r = {'伤害序列': '第1击 30；第2击 40；第3击 55', '官方连击说明': 'One 3-hit combo every 1.0 seconds', '暴击与特殊机制': '', '官方描述（英文原文）': '', '基础DPS': '120', '官方连击说明2': ''}
    cn2 = cn
    hits = parse_hits(r)
    if not hits: hits = [(30.0, None)]
    n = len(hits)
    total = parse_total(r, n)
    per = total / n
    hitF = int(max(3, min(22, round(per * 60 * 0.5))))
    ch = round(max(0.12, per * 0.45), 2); cd = round(max(0.0, per * 0.3), 2); lock = 0.25 if per > 0.5 else 0.14
    mech = r.get('暴击与特殊机制', '') + ' ' + r.get('官方描述（英文原文）', '')
    ml = mech.lower()
    hts = []
    if kind in ('light', 'heavy'):
        baseKey, famKind = fam_melee(cn, en)
        if kind == 'heavy' and baseKey in ('balanced', 'rapier', 'assassin', 'whip', 'spear', 'katana'):
            baseKey = 'lance' if baseKey == 'spear' else ('broadsword' if baseKey != 'whip' else 'whip')
        trait = None; extra_flags = {}
        if '背刺' in mech or 'behind' in ml or 'back stab' in ml or 'in the back' in ml: trait = 'back'
        elif '正面' in mech or 'facing you' in ml: trait = 'front'
        elif '翻滚' in mech or 'roll' in ml: trait = 'rollParry'
        elif '招架' in mech or 'parry' in ml: trait = 'parryBuff'
        elif '眩晕' in mech or 'stun' in ml: trait = 'stunned'
        elif '多' in mech and '敌' in mech: trait = 'multi'
        elif '无伤' in mech or 'no damage' in ml: trait = 'noHurt'
        effect = None
        if '燃烧' in mech or 'burn' in ml: effect = {'type': 'burn', 'dps': 3.0, 'dur': 2.4}
        elif '流血' in mech or 'bleed' in ml: effect = {'type': 'bleed', 'dps': 2.4, 'dur': 2.6}
        elif '中毒' in mech or 'poison' in ml: effect = {'type': 'poison', 'dps': 2.2, 'dur': 2.4}
        stun = 0.6 if ('眩晕' in mech or 'stun' in ml) else 0
        always = ('always crit' in ml) or ('必定暴击' in mech)
        for i, (d, c) in enumerate(hits):
            critMul = round(c / d, 2) if (c and d and c / d > 1.05) else (1.75 if (trait or always) else 0)
            flags = {}
            if always: flags['alwaysCrit'] = True
            if (idx % 5 == 0 or idx % 7 == 0) and i == 1: flags['both'] = True
            h = {'dmg': max(5, int(round(d))), 'hitF': hitF, 'cd': cd, 'ch': ch, 'lock': lock, 'critMul': critMul, 'flags': flags}
            if effect: h['effect'] = effect
            if stun: h['stun'] = stun
            hts.append(h)
        extra = {}
        if trait: extra['trait'] = trait
    else:
        baseKey = fam_ranged(cn, en)
        shot = {}
        if '背刺' in mech or 'from behind' in ml: shot['critBack'] = True; extra_trait = 'back'
        if '定身' in mech or 'root' in ml or 'immobil' in ml: shot['root'] = 1.5; shot['critRooted'] = True
        if '冰冻' in mech or '冻结' in mech or 'freeze' in ml: shot['freeze'] = 1.2
        if '中毒' in mech or 'poison' in ml: shot['poison'] = True
        if '流血' in mech or 'bleed' in ml: shot['bleed'] = True
        if '爆炸' in mech or 'explode' in ml or 'explosive' in ml: shot['explode'] = True; shot['explodeR'] = 46
        if '穿透' in mech or 'pierc' in ml: shot['pierce'] = 3
        if '眩晕' in mech or 'stun' in ml: shot['stun'] = 0.5
        always = ('always crit' in ml) or ('必定暴击' in mech)
        if shot.get('explode') and baseKey not in ('explosive',): baseKey = 'explosive'
        for i, (d, c) in enumerate(hits):
            critMul = round(c / d, 2) if (c and d and c / d > 1.05) else (1.75 if always else 0)
            flags = {}
            if always: flags['alwaysCrit'] = True
            hts.append({'dmg': max(5, int(round(d))), 'hitF': hitF, 'cd': cd, 'ch': ch, 'lock': lock, 'critMul': critMul, 'flags': flags})
        extra = {}
        if shot: extra['shot'] = shot
        if locals().get('extra_trait'): extra['trait'] = extra_trait
    # role/desc from official data
    speed_s = r.get('官方连击说明', '').strip()
    role = (speed_s[:22] if speed_s else ('官方 ' + str(n) + ' 段'))
    desc = ('官方%d段连击，总时长%.2fs；伤害按官方表取值。' % (n, total)) + ((' | ' + re.sub(r'\s+', ' ', r.get('暴击与特殊机制', '')).strip()) if r.get('暴击与特殊机制', '').strip() else '')
    if len(desc) > 160: desc = desc[:158] + '…'
    return [key, cn2, en, role, desc, PAL[idx % len(PAL)], kind, baseKey, hts, extra]

spec = []
for j, (cn, en) in enumerate(light):
    spec.append(build(cn, en, 'light', 'exp_light_' + str(j + 1), j))
for j, (cn, en) in enumerate(heavy):
    fsrc = forms[j - (len(heavy) - 4)][2] if j >= len(heavy) - 4 else None
    spec.append(build(cn, en, 'heavy', 'exp_heavy_' + str(34 + j + 1), 34 + j, fsrc))
for j, (cn, en) in enumerate(rng):
    spec.append(build(cn, en, 'ranged', 'exp_ranged_' + str(67 + j + 1), 67 + j))
assert len(spec) == 100, len(spec)
block = '''  /* ===== 扩容武器库 +100：名称/命中序列/伤害/节奏/机制来自复刻资料包 weapons.csv 官方表；动画与特效按武器类别复用既有图集帧 ===== */
  (function () {
    var SPEC = ''' + json.dumps(spec, ensure_ascii=False, separators=(',', ':')) + ''';
    function cloneW(o) { return JSON.parse(JSON.stringify(o)); }
    SPEC.forEach(function (sp) {
      var key = sp[0], base = WEAPONS[sp[7]];
      if (!base) return;
      var w = cloneW(base), hits = sp[8], extra = sp[9] || {};
      w.name = sp[1]; w.en = sp[2]; w.role = sp[3]; w.desc = sp[4]; w.color = sp[5]; w.kind = sp[6]; w.exp = true;
      if (extra.trait) w.trait = extra.trait;
      if (extra.shot) { w.shot = w.shot || {}; Object.keys(extra.shot).forEach(function (k) { w.shot[k] = extra.shot[k]; }); }
      var bc = base.combo || [];
      w.combo = hits.map(function (h, i) {
        var t = cloneW(bc[i % bc.length]);
        t.dmg = h.dmg; t.hitF = h.hitF; t.spd = 1; t.cd = h.cd; t.ch = h.ch; t.lock = h.lock;
        if (h.critMul) t.critMul = h.critMul;
        if (h.effect) t.effect = h.effect;
        if (h.stun) t.stun = h.stun;
        if (h.flags) Object.keys(h.flags).forEach(function (k) { t[k] = h.flags[k]; });
        return t;
      });
      delete w.cards; delete w.cast;
      if (base.cards) w.cards = true;
      if (base.cast) w.cast = base.cast;
      WEAPONS[key] = w;
    });
  })();

'''
k = src.find('扩容武器库')
assert k > 0
_a = src.rfind('\n  /*', 0, k)
a = _a + 1
b = src.index('  var SCROLLS = [', a)
io.open(SRC, 'w', encoding='utf-8').write(src[:a] + block + src[b:])
print('generated 100 weapons from official CSV; light/heavy/ranged =', len(light), len(heavy), len(rng), 'forms src ok:', all(all_by_cn.get(x[2]) for x in forms))
