#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v7.3 升级体系（续）：把专属成长与体系加成接到伤害/射程/链弹/减速/毒/高价值目标 + 面板显示
# 目标来自第一个参数或默认的旧安卓单文件；这份续补丁只把前份 elemAt/sysBonus 等函数接入旧版调用点。
# 逐段 sub 均以整段命中数 == 1 为前提，任一处失败在内存阶段就退出，最终一次 UTF-8 写回；不改当前源码。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v7.3 升级体系（下半份 / 续）——把 p_n_upgrade 已定义的 elemAt 与体系加成接入战斗（伤害、射程、链弹、减速、毒伤、毒范围），并在升级面板显示专属成长与体系进度。
# 改了什么（6 次 sub()，每次旧片段必须恰好命中 1 次）：
#   ① statAt：伤害公式末尾乘 sysDmgMul(t.elem)（单体体系给 solo 塔加伤）；射程改为 (d.range + upR) * (1 + (lv - 1) * 0.08) * r.rangeMul * BUFFS.range，其中 upR = (lv - 1) * (d.upRange || 0)（狙击塔专属射程成长）；
#   ② 链弹：用 chD = elemAt(t.elem, t.lv) || def 取代原始 def 决定 chainK 与 chain - 1 的跳数上限（雷电塔每级 +0.4 链弹目标）；
#   ③ 减速：读 ctrlK = sysCtrlMul(t.elem)；slowV = def.slow ? Math.max(0.10, def.slow / resoSlowK / ctrlK) : 1（旧下限 0.12，本补丁改为 0.10）；slowS = (def2 ? def2.slowT : def.slowT) * (res.freeze ? 1.8 : 1) * ctrlK（控场体系同时加强减速幅度与时长）；
#   ④ 毒伤与毒范围：dotD1 的基数改为 (def2 ? def2.dot : def.dot)；dotR 范围判定改为 (def2 ? def2.dotR : def.dotR)；
#   ⑤ 原注释写「跳过：本版伤害计算行写法特殊（可选功能，不影响核心）」——本文件没有对高价值目标 upHV 等再做接线，只保留这条说明；
#   ⑥ 升级面板 sel.innerHTML：在原有塔名/共鸣摘要 res 之后追加 upLine（有 d.upName 时显示「📈 专属成长（每级）：…」）与 sysTxt（有 d.sys 时显示「🏷 体系名 总 Lv sl（当前 +N% · 还需 X 级 → +M% / 已满档）」，
#      下一档取 SYS_TIER[d.sys] 中第一个 sl < lv 的档位）。只读数据拼 HTML，不写存档。
# 怎么使用（历史留档）：python3 p_n_upgrade2.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / sys / re（re 在本文件中未使用）；目标需已按历史顺序应用 p_n_upgrade（elemAt、SYS_NAME、SYS_TIER、sysLevel、sysBonus、sysDmgMul/sysRangeMul/sysCtrlMul/sysAuraMul，以及 hitEnemy 中的 def2 定义）和 p_a_towers/p_a3 的相应旧行。
# 风险与副作用：sub 命中≠1 则打印并 exit(1)，此前只改内存未写回；6 处全通过后 io.open(P, 'w') 覆盖目标（无备份、无幂等检查）。
# 改版注意：0.12→0.10 的减速下限、1.8 倍超导冻结延长、每级 8% 基础射程等是当时数值；改动面板展示（upLine/sysTxt）不影响战斗，但战斗接入漏一处就会出现面板显示加成而实际没收益（原注释已提醒）。
import io, sys, re
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
hits = []
def sub(old, new, tag):
    # 用 new 替换全局 s 中唯一的 old，tag 用于说明和 hits 记录，无返回值。
    # old 是旧结算/面板行，命中异常即 exit(1) 且不写回，避免角色加成互相错配或重复乘算。
    global s
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
    s = s.replace(old, new); hits.append(tag)

# ① statAt：单体体系伤害加成 + 狙击专属射程成长
# 保留原等级/共鸣/强化/元素乘区，只给伤害末尾加 sysDmgMul，并把射程从纯比例成长扩成“基础+专属等级值”再乘原比例；
# 若漏接这行，下面的专属/体系面板会显示加成但战斗无收益；命中数必须唯一，否则不能判断哪座塔的公式。
sub("""  return { dmg:   d.dmg * lvMul * resoK * BUFFS.dmg * elK * (1 + au.dmg),
           range: d.range * (1 + (lv - 1) * 0.08) * r.rangeMul * BUFFS.range,""",
"""  var upR = (lv - 1) * (d.upRange || 0);                       // 专属射程成长（狙击塔）
  return { dmg:   d.dmg * lvMul * resoK * BUFFS.dmg * elK * (1 + au.dmg) * sysDmgMul(t.elem),
           range: (d.range + upR) * (1 + (lv - 1) * 0.08) * r.rangeMul * BUFFS.range,""", 'statAt 体系伤害+专属射程')

# ② 链弹数量按等级（雷电塔：链弹 +0.4/级）
# 用 elemAt 取本塔等级的属性副本决定链弹数/衰减，不再直接使用一级 def；同时保留原每跳距离和循环形状。
sub("""      var extra = 0, jumpK = def.chainK || 0.85;
      for (var k = 0; k < enemies.length && extra < def.chain - 1; k++){""",
"""      var chD = elemAt(t.elem, t.lv) || def;                  // v7.3：链弹数随等级提升
      var extra = 0, jumpK = chD.chainK || 0.85;
      for (var k = 0; k < enemies.length && extra < chD.chain - 1; k++){""", '链弹按等级')

# ③ 减速：时长走专属成长 + 控场体系
# ctrlK 影响减速强度/时长；强度下限从 0.12 变为 0.10，时长乘等级成长和 ctrlK，仍保留超导冻结的 1.8 延长。
# 这是历史数值变更，不能照搬为当前版本参数；锚点不唯一可能误改别的塔技能计算。
sub("""  var slowV = def.slow ? Math.max(0.12, def.slow / resoSlowK) : 1;
  var slowS = def.slowT * (res && res.freeze ? 1.8 : 1);""",
"""  var ctrlK = sysCtrlMul(t.elem);                             // 控场体系加成
  var slowV = def.slow ? Math.max(0.10, def.slow / resoSlowK / ctrlK) : 1;
  var slowS = (def2 ? def2.slowT : def.slowT) * (res && res.freeze ? 1.8 : 1) * ctrlK;""", '减速按等级+体系')

# ④ 毒伤/毒范围按专属成长
# 两处替换分别用 def2.dot 和 def2.dotR 接入范围毒；与 p_n_upgrade 内毒伤单独接线的中间状态有关，不应跳过。
sub("""  var dotD1 = def.dot ? def.dot * (1 + (t.lv - 1) * 0.4) * dotK : 0;""",
"""  var dotD1 = def.dot ? (def2 ? def2.dot : def.dot) * (1 + (t.lv - 1) * 0.4) * dotK : 0;   // 毒伤含专属成长""", '毒伤按等级')
sub("""      if (inCells(de, e, def.dotR)) applyDotTo(de, dotD1, dotT1);""",
"""      if (inCells(de, e, (def2 ? def2.dotR : def.dotR))) applyDotTo(de, dotD1, dotT1);""", '毒范围按等级')

# ⑤ 跳过：本版伤害计算行写法特殊（可选功能，不影响核心）

# ⑥ 升级面板显示：专属成长 + 体系进度
# 保留原塔名/共鸣摘要 res，在 sel.innerHTML 末尾追加专属 upName 行与当前体系等级/档位/下一档差值。
# 只读数据拼展示，不写存档；下一档取第一个尚未达到的阈值，所有阈值达到则显示已满档；锚点要锁定整个旧赋值行。
sub("""  sel.innerHTML = '<div class="t">⏸ ' + d.icon + ' ' + d.name + ' Lv' + t.lv + '</div>' + res""",
"""  var upLine = d.upName ? ('<div class="ce" style="margin:2px 0 0">📈 专属成长（每级）：' + d.upName + '</div>') : '';
  var sysTxt = '';
  if (d.sys){
    var sl = sysLevel(d.sys), sb = sysBonus(d.sys), nextT = null, tirs = SYS_TIER[d.sys] || [];
    for (var ti2 = 0; ti2 < tirs.length; ti2++) if (sl < tirs[ti2].lv){ nextT = tirs[ti2]; break; }
    sysTxt = '<div class="cs" style="margin:2px 0 0">🏷 ' + SYS_NAME[d.sys] + ' 总 Lv ' + sl +
             '（当前 +' + Math.round(sb * 100) + '%' + (nextT ? ' · 还需 ' + (nextT.lv - sl) + ' 级 → +' + Math.round(nextT.bonus * 100) + '%' : ' · 已满档') + '）</div>';
  }
  sel.innerHTML = '<div class="t">⏸ ' + d.icon + ' ' + d.name + ' Lv' + t.lv + '</div>' + res + upLine + sysTxt""", '面板显示专属+体系')
io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_n_upgrade2 完成，共 %d 处：' % len(hits))
for h in hits: print('   -', h)
