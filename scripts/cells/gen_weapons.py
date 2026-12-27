#!/usr/bin/env python3
"""从复刻包 weapon.json + weapons.csv 生成 cells.js 里的 WEAPONS 数据块（30 件真实武器，原值伤害与暴击倍率）。"""
import json, sys, csv, io, math, os, re, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from mo import load_mo

DC = os.environ.get('CELLS_DC_CACHE', '/tmp/dc')
TAR = os.environ.get('CELLS_DC_TAR', '/root/share/DSHBox/deadcells_dcsim_v1.12_full.tar.xz')
PACK = os.environ.get('CELLS_DC_PACK', '/root/share/DSHBox/死亡细胞复刻资料包_v3.5_2026-12-27')
DATA_FILES = ['impl/data/tables/weapon.json', 'impl/data/tables/item.json', 'impl/data/lang/main.en.mo']
missing = [f for f in DATA_FILES if not os.path.exists(os.path.join(DC, f))]
if missing:
    os.makedirs(DC, exist_ok=True)
    subprocess.run(['tar', '-xJf', TAR, '-C', DC] + missing, check=True)
en = load_mo(DC + '/impl/data/lang/main.en.mo')
W = {l['item']: l for l in json.load(open(DC + '/impl/data/tables/weapon.json'))['lines']}
ITEMS = {l['id']: l for l in json.load(open(DC + '/impl/data/tables/item.json'))['lines']}
CSV = {r['英文原名']: r for r in csv.DictReader(io.open(PACK + '/weapons.csv', encoding='utf-8-sig'))}
ALIAS = {'crossbow': 'crossbowShoot', 'multiCrossbow': 'multiCrossbowShoot', 'explosiveCrossbow': 'explosiveCrossbowShoot'}

# id, key, kind, role, color, desc, 额外配置
SEL = [
 ('QuickSword', 'balanced', 'light', '六连击 / 叠伤', '#9fe8ff', '六段快剑连击，连续命中每段伤害 +9%（上限 +90%），叠满 10 击后必定暴击；受到伤害清空累计。',
  {'trait': 'chain', 'perHit': 0.09, 'max': 0.9, 'critAt': 10}),
 ('BackStabber', 'assassin', 'light', '背刺暴击', '#ff9db3', '两段短刺，从敌人背后命中必定暴击。', {'trait': 'back'}),
 ('Burner', 'torch', 'light', '四连 / 灼烧', '#ffb05c', '四段火把连击，命中使敌人燃烧。', {'effect': {'type': 'burn', 'dps': 3.2, 'dur': 2.7}}),
 ('Katana', 'katana', 'light', '三连 / 居合突进', '#e8f4ff', '三段快斩，第四段蓄力后居合突进穿过敌人并暴击。',
  {'strike4': {'anim': 'AtkKatanaA', 'pre': 'LoadAtkKatanaA', 'preDur': 0.3, 'hitF': 6, 'spd': 1, 'dash': 78, 'alwaysCrit': True}}),
 ('Spear', 'spear', 'light', '长距突刺', '#ffd166', '三段长矛突刺，距离远；一击同时命中多个敌人时暴击。', {'trait': 'multi'}),
 ('Rapier', 'rapier', 'light', '四连刺 / 翻滚暴击', '#ffe28a', '四段极速突刺，翻滚或招架成功后 0.8 秒内必定暴击。', {'trait': 'rollParry'}),
 ('DashSword', 'skewer', 'light', '穿刺位移', '#ff8a8a', '第一段穿刺并闪到敌人身后，随后两段暴击。', {'trait': 'skewer'}),
 ('Whip', 'whip', 'light', '中距 / 拉近', '#ffac6b', '长鞭横扫并把敌人拉到身前，无视护盾；鞭梢命中暴击。', {'trait': 'tip', 'pull': 52, 'breaksGuard': True}),
 ('Pan', 'vorpan', 'light', '四连 / 眩晕', '#cfd8dc', '四段平底锅连击，敌人面向你时暴击，第三段眩晕。', {'trait': 'front', 'stunAt': 2, 'stun': 0.7}),
 ('ParryBlade', 'fans', 'light', '招架后暴击', '#ffc6e8', '三段双扇回旋，成功招架后 8 秒内必定暴击。', {'trait': 'parryBuff'}),

 ('BroadSword', 'broadsword', 'heavy', '三段重斩', '#a8c7ff', '三段沉重斩击，后两段必定暴击。', {'alwaysCrit': [1, 2], 'breaksGuard': True}),
 ('Shovel', 'shovel', 'heavy', '击退 / 大范围', '#b8c4cc', '三段铁锹重击，击退敌人，第三段范围极大。', {'breaksGuard': True}),
 ('StunMace', 'nutcracker', 'heavy', '眩晕 / 追伤', '#ffb454', '三段重锤，对眩晕、冰冻或定身的目标暴击。', {'trait': 'stunned', 'stun': 0.5, 'breaksGuard': True}),
 ('KingsSpear', 'lance', 'heavy', '超长横扫', '#9fd7ff', '三段长戟，第二段范围极长；一击多敌或 1.5 秒内连杀 2 敌后暴击。', {'trait': 'multiKill'}),
 ('PerfectHalberd', 'flawless', 'heavy', '无伤暴击', '#fff3c4', '四段长戟，15 秒内未受伤时必定暴击。', {'trait': 'noHurt'}),
 ('HeavyAxe', 'ovenaxe', 'heavy', '四段 / 旋转斩', '#ff8a6b', '四段巨斧，第四段回旋斩；连续打出第三、四段时暴击。', {'trait': 'repeatLast', 'breaksGuard': True}),
 ('WreckingBall', 'wrecking', 'heavy', '拉近 / 抛球', '#c79bff', '四段链球：第二段打身后，第三段抛出铁球，第四段收回并拉近敌人。',
  {'back': [1], 'breaksGuard': True, 'strike3': {'shot': {'spr': 'axeBall0', 'speed': 260, 'life': 0.55, 'pull': 46, 'knock': 60, 'big': True}}, 'pull': 40}),
 ('Shark', 'shark', 'heavy', '撕咬 / 定身', '#7ef0ff', '两段撕咬，第三段投出鲨鱼：咬住目标使其定身并流血，对定身目标暴击。',
  {'trait': 'rooted', 'strike3': {'shot': {'spr': 'thrown', 'speed': 300, 'life': 0.9, 'root': 1.6, 'bleed': True, 'knock': 40, 'big': True}}}),
 ('AdeleScythe', 'reaper', 'heavy', '大范围 / 幽灵', '#b6ffd0', '四段巨镰横扫；被击杀的敌人化为幽灵，撞上敌人时自爆。', {'trait': 'ghost'}),
 ('Club', 'toothpick', 'heavy', '蓄力重击', '#e6c79c', '三段蓄力重击，前摇极长、伤害极高。', {'pre': True, 'breaksGuard': True}),

 ('FastBow', 'quickbow', 'ranged', '速射', '#b6ffd0', '快速单发短弓；目标身上嵌着 3 支以上箭矢时暴击。',
  {'shot': {'spr': 'smallArrow', 'speed': 430, 'life': 1.1, 'knock': 26, 'critStuck': 3}, 'draw': 'fastBow', 'shoot': 'fastBowShoot'}),
 ('LongBow', 'marksman', 'ranged', '远距暴击', '#ffe6a8', '神射手之弓，箭矢穿透敌人；远距离命中暴击。',
  {'shot': {'spr': 'heavyArrow', 'speed': 560, 'life': 1.4, 'knock': 80, 'pierce': 3, 'critFar': 150}, 'draw': 'longBow', 'shoot': 'longBowShoot'}),
 ('FrostBow', 'icebow', 'ranged', '冰冻', '#c9f5ff', '冰弓，命中冻结敌人 1.2 秒，解冻后减速。',
  {'shot': {'spr': 'iceArrow', 'speed': 430, 'life': 1.2, 'knock': 30, 'freeze': 1.2, 'chill': True}, 'draw': 'frostBow', 'shoot': 'frostBowShoot'}),
 ('CrossBow', 'heavycross', 'ranged', '多矢 / 破盾', '#8ef0d2', '重型弩，一次射出 5 支短射程弩箭，可破盾；装填缓慢。',
  {'shot': {'spr': 'smallBolt0', 'speed': 380, 'life': 0.34, 'knock': 46, 'pellets': 5, 'spread': 0.5, 'pelletMul': 0.42, 'breaksGuard': True}, 'post': 'heavyCrossBowReload'}),
 ('MultiCrossBow', 'repeater', 'ranged', '按住连射', '#ffd166', '连发弩，按住攻击键快速连射；对定身目标暴击。',
  {'shot': {'spr': 'smallBolt0', 'speed': 450, 'life': 0.9, 'knock': 14, 'critRooted': True}, 'auto': True}),
 ('ExplosiveCrossBow', 'explosive', 'ranged', '爆炸 / 暴击伤口', '#ff8a4a', '爆炸弩，弩箭命中后范围爆炸；被直接命中的敌人留下暴击伤口。',
  {'shot': {'spr': 'explosiveArrow', 'speed': 400, 'life': 1.2, 'knock': 60, 'explode': True, 'explodeR': 50, 'wound': 3}}),
 ('ThrowingKnife', 'knife', 'ranged', '瞬发 / 流血', '#ff9db3', '瞬发飞刀，自动瞄准最近的敌人，命中造成流血。',
  {'shot': {'spr': 'thrown_items_knife', 'speed': 470, 'life': 1.0, 'knock': 18, 'aim': True, 'spin': True, 'bleed': True}, 'anim': 'throw', 'hitF': 5, 'spd': 1.5}),
 ('Blowgun', 'blowgun', 'ranged', '毒镖 / 背刺', '#a8ff3d', '吹箭筒，命中使目标中毒；从背后命中暴击。',
  {'shot': {'spr': 'blowdart', 'speed': 520, 'life': 0.9, 'knock': 12, 'poison': True, 'critBack': True}, 'anim': 'blowgunAtk', 'hitF': 4, 'spd': 1}),
 ('Lightning', 'lightning', 'ranged', '连锁闪电', '#8fd7ff', '引导闪电，在最多 3 个敌人之间连锁并使其感电。',
  {'cast': 'chain', 'anim': 'idleCastA', 'hitF': 15, 'spd': 2}),
 ('ThrowingCards', 'cards', 'ranged', '四段 / 收牌暴击', '#f0e6ff', '四段牌组：单牌、前后双牌、七张扇形，第四段收回全部卡牌并暴击。',
  {'cards': True}),
]


def csv_crit_mul(row, k, n):
    """从 weapons.csv 的「伤害序列」取第 k 击的暴击倍率（括号内暴击伤害 ÷ 基础伤害）。"""
    if not row:
        return None
    segs = [x for x in re.split('[；;]', row.get('伤害序列', '')) if x.strip()]

    def parse(seg):
        m = re.search(r'(\d+(?:\.\d+)?)(?:\s*-\s*\d+(?:\.\d+)?)?\s*(?:×\s*\d+)?\s*\(([^)]*)\)', seg)
        if not m:
            return None
        inner = m.group(2)
        if re.search(r'tick|effect|DPS|shock|charged', inner, re.I):
            return None
        c = re.search(r'(\d+(?:\.\d+)?)', inner)
        if not c:
            return None
        return round(float(c.group(1)) / float(m.group(1)), 2)

    cands = [x for x in segs if f'第{k + 1}击' in x]
    if not cands and (n == 1 or k == 0):
        cands = [x for x in segs if '单次' in x]
    return parse(cands[0]) if cands else None


def csv_base_dmg(row, k, n):
    """weapons.csv「伤害序列」里第 k 击的基础伤害（区间取下限）。"""
    if not row:
        return None
    segs = [x for x in re.split('[；;]', row.get('伤害序列', '')) if x.strip()]
    cands = [x for x in segs if f'第{k + 1}击' in x]
    if not cands and (n == 1 or k == 0):
        cands = [x for x in segs if '单次' in x]
    if not cands:
        return None
    m = re.search(r'(?:第\d+击|单次)\s*(\d+(?:\.\d+)?)', cands[0])
    return round(float(m.group(1))) if m else None


def num(v, d=0):
    return d if v is None else v


def strike_base(s, cfg):
    out = {
        'anim': ALIAS.get(s.get('animId'), s.get('animId')),
        'fx': (s.get('fxId') or '').split('/')[-1] or None,
        'hitF': num(s.get('hitFrame'), 0),
        'spd': abs(num(s.get('animSpd'), 1)) or 1,
        'cd': num(s.get('coolDown'), 0),
        'ch': num(s.get('charge'), 0),
        'lock': num(s.get('lockCtrlAfter'), 0),
    }
    a = s.get('area') or {}
    out['aw'] = num(a.get('width'), 0)
    out['ah'] = num(a.get('height'), 0)
    out['ox'] = num(a.get('offsetCaseX'), 0)
    out['oy'] = num(a.get('offsetCaseY'), 0)
    p = s.get('power')
    out['power'] = sum(p) if isinstance(p, list) else num(p, 10)
    return out


def js(v):
    return json.dumps(v, ensure_ascii=False, separators=(',', ':'))


def build():
    out = []
    for iid, key, kind, role, color, desc, cfg in SEL:
        w = W[iid]
        it = ITEMS.get(iid, {})
        fr = it.get('name', '')
        en_n = en.get(fr, fr)
        row = CSV.get(en_n, {})
        strikes = [strike_base(s, cfg) for s in w['strikeChain']]
        # 覆盖：动画别名 / 手动招式
        if cfg.get('strike4'):
            strikes = strikes[:3]
            s4 = dict(strikes[-1])
            s4.update({k: v for k, v in cfg['strike4'].items() if k != 'preDur'})
            if cfg['strike4'].get('pre'):
                s4['pre'] = {'anim': cfg['strike4']['pre'], 'dur': cfg['strike4']['preDur']}
            s4['power'] = max(x['power'] for x in strikes) * 2.6
            strikes.append(s4)
        if cfg.get('anim'):  # 手动指定动画（飞刀/吹箭/闪电）
            strikes = strikes[:1]
            strikes[0].update({'anim': cfg['anim'], 'hitF': cfg['hitF'], 'spd': cfg['spd']})
        if cfg.get('draw'):  # 弓：拉弓 → 放箭
            strikes = strikes[:1]
            s = strikes[0]
            s['pre'] = {'anim': cfg['draw'], 'dur': s['ch']}
            s['anim'] = cfg['shoot']
            s['hitF'] = 0
            s['spd'] = 1
        if cfg.get('post'):
            strikes[0]['post'] = {'anim': cfg['post'], 'dur': strikes[0]['cd'] or 0.5}
        if cfg.get('pre'):  # 牙签：蓄力动画挂在正式招式前
            names = {'BigourdinAtkA': 'BigourdinAtkAPreload', 'BigourdinAtkB': 'BigourdinAtkBPreload', 'BigourdinAtkC': 'BigourdinAtkCPreload'}
            pre_ch = {s['anim']: s['ch'] for s in strikes if s['anim'] in names.values()}
            keep = []
            for s in strikes:
                if s['anim'] in names:
                    s['pre'] = {'anim': names[s['anim']], 'dur': max(0.2, pre_ch.get(names[s['anim']], 0.4) - 0.1)}
                    keep.append(s)
            strikes = keep
            cfg = dict(cfg, pre=False)
        if kind == 'ranged':
            for s in strikes:
                if s['hitF'] == 0 and s['ch'] > 0.05 and 'pre' not in s:
                    s['pre'] = {'anim': s['anim'], 'dur': s['ch']}
        # 伤害取资料包原值（weapon.json 的 power）；暴击倍率取 weapons.csv 括号里的暴击伤害 ÷ 基础伤害
        for k, s in enumerate(strikes):
            raw = csv_base_dmg(row, k, len(strikes))
            s['dmg'] = max(1, raw if raw else round(s['power']))
            s.pop('power')
            s['heavy'] = bool(kind == 'heavy' or s['lock'] >= 0.3)
            s['knock'] = int(min(210, 40 + s['dmg'] * 3.2))
            s['lift'] = -int(min(120, 20 + s['dmg'] * 2.2)) if (s['heavy'] or k == len(strikes) - 1) else 0
            if cfg.get('alwaysCrit') and k in cfg['alwaysCrit']:
                s['alwaysCrit'] = True
            if cfg.get('stunAt') == k:
                s['stun'] = cfg['stun']
            if cfg.get('back') and k in cfg['back']:
                s['back'] = True
            if cfg.get('strike3') and k == 2:
                s['shot'] = cfg['strike3']['shot']
            for name in ('effect', 'pull', 'breaksGuard'):
                if cfg.get(name) is not None and name not in ('pull', 'breaksGuard'):
                    s[name] = cfg[name]
            cm = csv_crit_mul(row, k, len(strikes))
            if cm:
                s['critMul'] = cm
        if iid == 'Katana' and len(strikes) == 4:
            strikes[3]['dmg'] = 179
            strikes[3]['critMul'] = 1
        entry = {
            'name': row.get('中文译名') or it.get('name') or key,
            'en': (en_n or key).upper(),
            'role': role, 'color': color, 'desc': desc, 'kind': kind,
            'combo': strikes,
        }
        for name in ('trait', 'perHit', 'max', 'critAt', 'pull', 'breaksGuard', 'stun', 'shot', 'cast', 'cards', 'auto'):
            if cfg.get(name) is not None:
                entry[name] = cfg[name]
        out.append((key, entry))
    return out


def main():
    data = build()
    lines = ['  var WEAPONS = {']
    for key, e in data:
        combo = []
        for s in e['combo']:
            parts = []
            for k, v in s.items():
                if v is None or v == '':
                    continue
                parts.append(f'{k}:{js(v)}')
            combo.append('{' + ','.join(parts) + '}')
        head = ', '.join(f'{k}:{js(v)}' for k, v in e.items() if k != 'combo')
        lines.append(f'    {key}: {{{head},')
        lines.append('      combo: [')
        for c in combo:
            lines.append('        ' + c + ',')
        lines.append('      ]')
        lines.append('    },')
    lines.append('  };')
    out = os.path.join(HERE, 'weapons.generated.js')
    open(out, 'w', encoding='utf-8').write('\n'.join(lines) + '\n')
    print('写出', out, len(lines), '行')
    for key, e in data:
        print(key, e['name'], e['kind'], [s['dmg'] for s in e['combo']], [s['anim'] for s in e['combo']])


if __name__ == '__main__':
    main()
