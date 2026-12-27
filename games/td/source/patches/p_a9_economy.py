#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v5.2 经济系统：动态造价（每多建一座塔，下一座更贵）—— 让塔数自然收敛，杜绝「后期堆塔挂机」
# 目标来源：第一个参数指定的旧版 game.html 副本，不传则用默认安卓路径；脚本不参与当前 src/ 构建。
# 工作方式：先在内存按“旧串必须恰好出现一次”检查 R 中五项，再逐项替换；后面显示价与退款两处
# 用断言 s2 != s / s3 != s 确认确实改到，最后才 UTF-8 写回整份 HTML。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v5.2 经济系统补丁——引入动态造价：场上每多一座塔，下一座塔的造价在基础价上多 5.5%，让塔数自然收敛，避免后期无脑铺塔挂机。
# 改了什么（分三段应用，全部在内存字符串 s 上进行）：
#   ① R 列表 5 项（两遍处理：先全部检查唯一命中，再逐项 replace）：
#      - 新增 towerCost(elem) = Math.round(ELEMS[elem].cost * (1 + towers.length * 0.055))，addTower 改用动态价扣款；
#      - 塔对象新增 paid: cost 记录实付价；upgradeCost 与 sellValue 改以 t.paid 为基数（没有 paid 时回退 d.cost）；
#      - 建塔面板判定「买不起」时改用动态价 cost 而不是静态 d.cost；
#   ② s2：建塔面板显示的价格由 d.cost 改为 cost（towerCost 结果），并用 assert s2 != s 确认至少改到一处；
#   ③ s3：悔棋退款金额 fBack 与按钮文字金额改用 t.paid || 原名价格，并用 assert s3 != s 确认；
#      注意 s3 的断言只证明「两处替换中至少有一处生效」，不能单独证明两处都成功（旧注释已说明，需人工对照旧副本）。
# 怎么使用（历史留档）：python3 p_a9_economy.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。当前仓库的源码在 src/ 多文件，单文件 game.html 是构建产物，
#   本脚本只是历史修订记录，不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / sys；纯字符串替换，不执行 JS。
# 风险与副作用：R 中任一项未唯一命中会 exit(1) 且未写回；s2/s3 只是 s.replace 后断言有变化，replace 不会校验旧片段出现次数；
#   全部通过后 io.open(P, 'w') 覆盖目标（无备份、无幂等检查）。
# 改版注意：动态价的 0.055（5.5%）、升级/出售倍率 0.7 + lv*0.55、出售返还 60% 是配套经济公式，改一个要同时看面板显示、实付退款与测试；
#   想改当前版本请编辑 src/ 里的对应源文件再重建。
import io, sys
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
R = [
 # ① 动态造价函数
 ("function addTower(c, r, elem){\n  var def = ELEMS[elem];\n  if (gold < def.cost) return false;\n  gold -= def.cost; built++;",
  "/* 动态造价：场上塔越多，下一座越贵（每座 +5.5%）\n"
  "   —— 目的：让玩家在中后期转向「升级 / 精选位置 / 元素共鸣」，而不是无脑铺塔挂机 */\n"
  "function towerCost(elem){\n"
  "  var base = ELEMS[elem].cost;\n"
  "  return Math.round(base * (1 + towers.length * 0.055));\n"
  "}\n"
  "function addTower(c, r, elem){\n"
  "  var def = ELEMS[elem];\n"
  "  var cost = towerCost(elem);\n"
  "  if (gold < cost) return false;\n"
  "  gold -= cost; built++;", '动态造价 + addTower 扣费'),
 ("  var t = { c: c, r: r, elem: elem, lv: 1, exp: 0, cd: 0, ang: -Math.PI/2, res: null, buildT: 0.45, flash: 0, fresh: FRESH_TIME };",
  "  var t = { c: c, r: r, elem: elem, lv: 1, exp: 0, cd: 0, ang: -Math.PI/2, res: null, buildT: 0.45, flash: 0, fresh: FRESH_TIME, paid: cost };",
  '塔对象记录实付'),
 # ② 升级 / 出售 以「实付价」为基数，避免玩家吃亏
 ("function upgradeCost(t){ var d = ELEMS[t.elem]; return Math.round(d.cost * (0.7 + t.lv * 0.55)); }",
  "function upgradeCost(t){ var d = ELEMS[t.elem], base = t.paid || d.cost; return Math.round(base * (0.7 + t.lv * 0.55)); }",
  '升级费按实付价'),
 ("function sellValue(t){\n  var d = ELEMS[t.elem], spent = d.cost;\n  for (var i = 1; i < t.lv; i++) spent += Math.round(d.cost * (0.7 + i * 0.55));\n  return Math.round(spent * 0.6);\n}",
  "function sellValue(t){\n  var d = ELEMS[t.elem], base = t.paid || d.cost, spent = base;\n  for (var i = 1; i < t.lv; i++) spent += Math.round(base * (0.7 + i * 0.55));\n  return Math.round(spent * 0.6);\n}",
  '出售按实付价'),
 # ③ 面板显示实时价格
 ("  var d = ELEMS[k], dis = gold < d.cost;",
  "  var d = ELEMS[k], cost = towerCost(k), dis = gold < cost;", '面板取动态价')
]
for old, new, tag in R:
    # 先对原始内存文本检查全部锚点；动态收费若只接一半，会出现面板价与实际扣款/退款不一致。
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
for old, new, tag in R:
    s = s.replace(old, new); print('  [OK]', tag)

# ④ 面板上把价格显示成动态值（buildCard 里用的是 d.cost）
# 这里直接替换带 HTML 字符串的整段，无需构造 Python 列表；只在替换后确实变化才通过断言。
# 面板显示价改为 towerCost 的结果，避免按钮显示静态 d.cost 而实际按更贵的价格扣币。
s2 = s.replace("    + '<div class=\"ch\"><span class=\"ci\">' + d.icon + '</span><span>' + d.name + '塔</span>'\n    + '<span class=\"cp\">' + d.cost + ' 金</span></div>'",
               "    + '<div class=\"ch\"><span class=\"ci\">' + d.icon + '</span><span>' + d.name + '塔</span>'\n    + '<span class=\"cp\">' + cost + ' 金</span></div>'")
assert s2 != s, 'buildCard 价格显示未替换'
s = s2; print('  [OK] 面板价格用动态值')

# ⑤ 悔棋退款按实付价
# 两处金额都优先用建塔时记下的 t.paid：全额退款与按钮文字必须一致，否则玩家看到的返币会与实际入账不同。
# 只要任一处变了，assert 就通过；它不能单独证明两处都替换成功，需沿袭旧副本核对。
s3 = s.replace("var fBack = ELEMS[t4.elem].cost;", "var fBack = t4.paid || ELEMS[t4.elem].cost;")
s3 = s3.replace("+ '<span style=\"color:#ffe6a6\">+' + d.cost + '</span>", "+ '<span style=\"color:#ffe6a6\">+' + (t.paid || d.cost) + '</span>")
assert s3 != s, '悔棋退款未替换'
s = s3; print('  [OK] 悔棋退款/按钮金额按实付价')

io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_a9_economy 完成')
