#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v5.2 数值精调 2：塔伤害 +10% / 怪强度回落 / 经济放松
# 目标路径为第一个参数或旧手机端 game.html；这是基于当时单文件版本的数值调参记录。
# R 中每行是 (旧片段, 新片段, 标签)；先整表检查唯一命中，确认无误才逐项替换并最终 UTF-8 写回。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v5.2 数值精调 2（紧接 p_a7_balance 的第二轮数值回调）：小幅提高塔伤害、再降怪物成长、继续放宽金币。
# 改了什么（R 共 17 行 (旧, 新, 标签)，两遍循环：第一遍检查每条旧片段全篇出现 1 次，第二遍才逐条 replace）：
#   塔伤害：火 16→18、冰 8→9、雷 13→15、毒 6→7、物理 24→27（以各自 color/cost 字段作为定位锚点）；造价字段未变；
#   怪物成长：血量系数 0.36→0.30、速度成长上限 0.55→0.45 且系数 0.028→0.022；
#   关卡初始金币：L1 140→165、L2 128→150、L3 118→138、L4 106→124、L5 96→112；
#   怪物掉落：步兵 10→11、疾行 9→10、装甲 16→18、护盾 18→20；清波奖励 18 + wave*4 → 22 + wave*5。
# 怎么使用（历史留档）：python3 p_a8_balance2.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。不要对当前 src/ 或当前 game.html 运行。
# 依赖：Python 3 标准库 io / sys；只做字符串替换，不执行 JS。
# 风险与副作用：第一遍只要有一条命中≠1 就打印标签、exit(1) 且不写回，避免留下半套数值；第二遍不再重复校验。
#   全部通过后 io.open(P, 'w') 覆盖目标（无备份、无幂等检查、文本模式写出可能统一换行）。
# 改版注意：替换锚点刻意包含颜色/字段名来区分不同塔和关卡，别把锚点缩短成裸数字；当前平衡请改 src/ 数据表。
import io, sys
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
R = [
 ("color:'#ff5a2a', cost:72,  dmg:16,", "color:'#ff5a2a', cost:72,  dmg:18,", '火 16→18'),
 ("color:'#7fe4ff', cost:68,  dmg:8,",  "color:'#7fe4ff', cost:68,  dmg:9,",  '冰 8→9'),
 ("color:'#ffd21a', cost:100, dmg:13,", "color:'#ffd21a', cost:100, dmg:15,", '雷 13→15'),
 ("color:'#4fe060', cost:88, dmg:6,",   "color:'#4fe060', cost:88, dmg:7,",   '毒 6→7'),
 ("color:'#cfd8e8', cost:78,  dmg:24,", "color:'#cfd8e8', cost:78,  dmg:27,", '物理 24→27'),
 ("  var mul = 1 + (wave - 1) * 0.36;", "  var mul = 1 + (wave - 1) * 0.30;", '血量成长 0.36→0.30'),
 ("(1 + Math.min(0.55, (wave - 1) * 0.028))", "(1 + Math.min(0.45, (wave - 1) * 0.022))", '速度成长回落'),
 ("waves:10, gold:140,", "waves:10, gold:165,", 'L1 金币 165'),
 ("waves:12, gold:128,", "waves:12, gold:150,", 'L2 金币 150'),
 ("waves:14, gold:118,", "waves:14, gold:138,", 'L3 金币 138'),
 ("waves:16, gold:106,", "waves:16, gold:124,", 'L4 金币 124'),
 ("waves:18, gold:96,",  "waves:18, gold:112,", 'L5 金币 112'),
 ("speed:1.05, gold:10,", "speed:1.05, gold:11,", '步兵掉落 11'),
 ("speed:2.00, gold:9,",  "speed:2.00, gold:10,", '疾行掉落 10'),
 ("speed:0.74, gold:16,", "speed:0.74, gold:18,", '装甲掉落 18'),
 ("speed:1.02, gold:18,", "speed:1.02, gold:20,", '护盾掉落 20'),
 ("        var bonus = 18 + wave * 4; gold += bonus;", "        var bonus = 22 + wave * 5; gold += bonus;", '波次奖励 22+5w'),
]
for old, new, tag in R:
    # 第一遍只检查、不改 s：任一标签不是唯一命中就报实际次数并退出，保证不会留下部分调参。
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
for old, new, tag in R:
    # 第二遍不再校验个数，因为上一步已保证每个旧串在原始文本中各出现一次；按表顺序更新内存文本。
    s = s.replace(old, new); print('  [OK]', tag)
io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_a8_balance2 完成')
