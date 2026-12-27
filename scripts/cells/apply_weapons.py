#!/usr/bin/env python3
"""把 scripts/cells/weapons.generated.js 里的 WEAPONS 数据块写回 js/cells.js（先运行 gen_weapons.py）。"""
import io, os

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
gen = io.open(os.path.join(HERE, 'weapons.generated.js'), encoding='utf-8').read()
p = os.path.join(REPO, 'js', 'cells.js')
src = io.open(p, encoding='utf-8').read()
a = src.index('  var WEAPONS = {')
b = src.index('  var SCROLLS = [', a)
io.open(p, 'w', encoding='utf-8').write(src[:a] + gen + '\n' + src[b:])
print('js/cells.js 的 WEAPONS 已更新')
