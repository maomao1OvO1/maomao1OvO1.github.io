# -*- coding: utf-8 -*-
# 《共鸣之塔》v8.15 共鸣扩充历史补丁：补齐八座塔中的缺失两两组合（由 13 扩到 21），新增 L 形三元素共鸣，
# 并把新增 8 组两两和 13 行三元素说明补入图鉴的 RESO_LIST。只处理旧版单文件 game.html；p 相对启动 cwd，不是当前 src/。
# UTF-8 整读 s，rep 以 assert 要求每块整段恰好 cnt 次命中，内存替换三次均成功后才写回；唯一性可防分支错插或说明错表。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.15 共鸣扩充补丁——补齐 8 座塔此前缺失的两两共鸣（由 13 种扩到 21 种，覆盖 7 座攻击塔的全部两两组合）；新增 L 形三元素共鸣（12 个具名 + 保底）；把新增 8 组两两与 12+1 行三元素说明补进图鉴 RESO_LIST（展示表）。
# 改了什么（共 3 次 rep()，每次 assert 旧片段恰好命中 1 次）：
#   ① 在 `/* —— 辅助塔：只给相邻的「攻击塔」增幅（自己不加，避免自环） —— */` 之前（即辅助塔分支之前，保证新 else-if 先被命中）插入 8 个两两组合：
#      fire+sniper 燃烧狙击（dmgMul +0.55、splashBurn = 6）、ice+sniper 冻结狙击（critAdd +0.20、freeze = true）、ice+poison 霜毒（dotMul = 1.6、slowMul = 1.5）、poison+thunder 电弧腐蚀（dmgMul +0.35、dotMul = 1.7）、
#      mortar+thunder 电磁爆炸（splash = max(splash||1, 1.35)、dmgMul +0.30）、poison+sniper 毒狙（dmgMul +0.45、dotMul = 2.0）、mortar+phys 破片重锤（splash = max(splash||1, 1.30)、armorBreak = 1.5）、mortar+sniper 抛射狙击（rangeMul +0.30、splash = max(splash||1, 1.25)）；
#   ② 在 `res.tags = res.tags.filter(...)` 去重行之前插入三元素共鸣：LSHAPES = [[1,1],[1,-1],[-1,1],[-1,-1]] 表示以当前塔 t 为一角、向右/向左与向上/向下各取一个正交邻格组成的 4 种 L 形；pa = towerAt(t.c + dc, t.r)、pb = towerAt(t.c, t.r + dr)；
#      要求 pa、pb 都存在且 pa !== pb，三座塔都不是 support，且三者元素两两不同；trio = 三元素按字母序 sort().join('+')；trioDone[trio] 保证当前塔的同一种三元素只结算一次；然后按 trio 分配加成（12 个具名 + 其余保底 dmgMul += 0.45 ⭐三元素共鸣）：
#      fire+ice+thunder ⭐元素风暴（dmgMul +0.90、rateMul +0.30、slowMul = max(原值, 2.5)）、fire+mortar+poison ⭐燃烧大地（splashBurn = 10、splashDot = 8、splash = max(原值, 1.40)）、
#      mortar+phys+thunder ⭐电磁风暴（pierceFull、dmgMul +0.50、splash = max(原值, 1.40)）、fire+ice+mortar ⭐冰火爆裂（dmgMul +0.40、splash = max(原值, 1.60)、splashSlow = 0.55）、
#      ice+phys+sniper ⭐破冰穿甲（pierceFull、freeze、critAdd +0.25）、fire+phys+sniper ⭐熔金狙击（armorBreak = 1.6、critAdd +0.20、dmgMul +0.30）、poison+thunder+sniper ⭐腐蚀雷狙（dotMul = 2.0、pierceFull、dmgMul +0.30）、
#      ice+mortar+poison ⭐霜毒轰炸（splashSlow = 0.60、splashDot = 9、splash = max(原值, 1.30)）、fire+ice+sniper ⭐冰火狙击（dmgMul +0.60、critAdd +0.15、freeze）、fire+poison+sniper ⭐毒火狙击（dotMul = 1.8、splashBurn = 7、dmgMul +0.35）、
#      ice+poison+thunder ⭐雷霜毒（dotMul = 1.7、slowMul = 2.0、dmgMul +0.40）、phys+poison+sniper ⭐腐蚀穿甲（pierceFull、dotMul = 1.9、dmgMul +0.35）；三元素加成叠加在已算出的两两 res 之上，不覆盖原值；
#   ③ 图鉴：在 RESO_LIST 的 `['攻击塔 + 📡', '增幅场', ...]` 之后、数组 `];` 之前追加 8 行两两说明 + 12 行具名三元素 + 1 行「任意三元素 → ⭐三元素共鸣 伤害 +45%（保底）」——只是展示表，不改 resonanceOf 结算；文案数值需与 ① ② 保持一致。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v815.py（脚本读写相对路径 p='game.html'）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含 p_a_towers（辅助塔注释锚点）、p_a3（resonanceOf 的 else-if 结构与 res 字段）、p_r_codex（RESO_LIST 尾部与增幅场行）等前序补丁。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；3 处全通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。
# 改版注意：新增两两分支必须保持在辅助塔分支之前、默认共振分支之前，else-if 顺序会影响命中；trioDone 是当前塔 res 计算的局部对象，每座参与 L 形的塔会各自获得三元素加成；三元素判定里「右/左 + 上/下」4 种 L 已覆盖网格中所有三座两两相邻的形态（网格里三座两两相邻只能是 L 形）。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 将内存 s 中匹配 cnt 次的整段 old 换成 new，label 是日志标签，无返回值。
    # 断言失败抛 AssertionError，尚不写文件；即使成功也只改文本，不执行历史 JS。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ① 补全 8 种缺失的两两共鸣（原来 13 种 → 21 种，8 座塔的所有两两组合全覆盖）
# 新分支插在辅助塔分支之前，才能让攻击塔新组合先命中；保持原有组合顺序与若都不中时的默认共振。三处联动必须一起写。
rep("""      /* —— 辅助塔：只给相邻的「攻击塔」增幅（自己不加，避免自环） —— */""",
"""      /* ===== v8.15：补全此前缺失的 8 种两两共鸣（8 座塔的 21 种非辅助两两组合现已全覆盖）===== */
      else if (pair === 'fire+sniper'){ res.dmgMul += 0.55; res.splashBurn = 6; res.tags.push('燃烧狙击'); }
      else if (pair === 'ice+sniper'){ res.critAdd = (res.critAdd || 0) + 0.20; res.freeze = true; res.tags.push('冻结狙击'); }
      else if (pair === 'ice+poison'){ res.dotMul = 1.6; res.slowMul = 1.5; res.tags.push('霜毒'); }
      else if (pair === 'poison+thunder'){ res.dmgMul += 0.35; res.dotMul = 1.7; res.tags.push('电弧腐蚀'); }
      else if (pair === 'mortar+thunder'){ res.splash = Math.max(res.splash || 1, 1.35); res.dmgMul += 0.30; res.tags.push('电磁爆炸'); }
      else if (pair === 'poison+sniper'){ res.dmgMul += 0.45; res.dotMul = 2.0; res.tags.push('毒狙'); }
      else if (pair === 'mortar+phys'){ res.splash = Math.max(res.splash || 1, 1.30); res.armorBreak = 1.5; res.tags.push('破片重锤'); }
      else if (pair === 'mortar+sniper'){ res.rangeMul += 0.30; res.splash = Math.max(res.splash || 1, 1.25); res.tags.push('抛射狙击'); }
      /* —— 辅助塔：只给相邻的「攻击塔」增幅（自己不加，避免自环） —— */""", '补全两两共鸣')

# ② 三元素共鸣（L 形相邻的三座不同元素塔）
# 在旧 tags 去重语句前插入三元素检查：中心塔 + 正交两邻格形成 L 形，要求三塔存在、非辅助、元素各不相同；
# trioDone 对以元素排序拼成的 key 去重，避免多个观察中心反复叠同一种三元素增益。具名 12 组分资源倍率，其余按保底加伤；
# 它叠加在已算出的两两 res 上，不应挪到 res 初始化前或以整对象赋值覆盖原加成。锚点必须唯一，防重复加伤或漏去重。
rep("""  res.tags = res.tags.filter(function(v, i, a){ return a.indexOf(v) === i; });""",
"""  /* ===== v8.15 三元素共鸣 =====
     网格里三座塔两两相邻只能构成 L 形（不存在三角形），所以检查「右/左 + 上/下」四种 L 即可。
     要求三座塔元素互不相同、且都不是辅助塔（辅助走增幅场，不参与三元素）。
     三元素比两两更强，是「精心布局」的回报。 */
  var LSHAPES = [[1,1],[1,-1],[-1,1],[-1,-1]], trioDone = {};
  for (var li = 0; li < 4; li++){
    var dc = LSHAPES[li][0], dr = LSHAPES[li][1];
    var pa = towerAt(t.c + dc, t.r), pb = towerAt(t.c, t.r + dr);
    if (!pa || !pb || pa === pb) continue;
    if (t.elem === 'support' || pa.elem === 'support' || pb.elem === 'support') continue;
    if (t.elem === pa.elem || t.elem === pb.elem || pa.elem === pb.elem) continue;
    var trio = [t.elem, pa.elem, pb.elem].sort().join('+');
    if (trioDone[trio]) continue;
    trioDone[trio] = 1;
    if (trio === 'fire+ice+thunder'){
      res.dmgMul += 0.90; res.rateMul += 0.30; res.slowMul = Math.max(res.slowMul || 1, 2.5); res.tags.push('⭐元素风暴');
    } else if (trio === 'fire+mortar+poison'){
      res.splashBurn = 10; res.splashDot = 8; res.splash = Math.max(res.splash || 1, 1.40); res.tags.push('⭐燃烧大地');
    } else if (trio === 'mortar+phys+thunder'){
      res.pierceFull = true; res.dmgMul += 0.50; res.splash = Math.max(res.splash || 1, 1.40); res.tags.push('⭐电磁风暴');
    } else if (trio === 'fire+ice+mortar'){
      res.dmgMul += 0.40; res.splash = Math.max(res.splash || 1, 1.60); res.splashSlow = 0.55; res.tags.push('⭐冰火爆裂');
    } else if (trio === 'ice+phys+sniper'){
      res.pierceFull = true; res.freeze = true; res.critAdd = (res.critAdd || 0) + 0.25; res.tags.push('⭐破冰穿甲');
    } else if (trio === 'fire+phys+sniper'){
      res.armorBreak = 1.6; res.critAdd = (res.critAdd || 0) + 0.20; res.dmgMul += 0.30; res.tags.push('⭐熔金狙击');
    } else if (trio === 'poison+thunder+sniper'){
      res.dotMul = 2.0; res.pierceFull = true; res.dmgMul += 0.30; res.tags.push('⭐腐蚀雷狙');
    } else if (trio === 'ice+mortar+poison'){
      res.splashSlow = 0.60; res.splashDot = 9; res.splash = Math.max(res.splash || 1, 1.30); res.tags.push('⭐霜毒轰炸');
    } else if (trio === 'fire+ice+sniper'){
      res.dmgMul += 0.60; res.critAdd = (res.critAdd || 0) + 0.15; res.freeze = true; res.tags.push('⭐冰火狙击');
    } else if (trio === 'fire+poison+sniper'){
      res.dotMul = 1.8; res.splashBurn = 7; res.dmgMul += 0.35; res.tags.push('⭐毒火狙击');
    } else if (trio === 'ice+poison+thunder'){
      res.dotMul = 1.7; res.slowMul = 2.0; res.dmgMul += 0.40; res.tags.push('⭐雷霜毒');
    } else if (trio === 'phys+poison+sniper'){
      res.pierceFull = true; res.dotMul = 1.9; res.dmgMul += 0.35; res.tags.push('⭐腐蚀穿甲');
    } else {
      res.dmgMul += 0.45; res.tags.push('⭐三元素共鸣');
    }
  }
  res.tags = res.tags.filter(function(v, i, a){ return a.indexOf(v) === i; });""", '三元素共鸣')

# ③ 图鉴共鸣页补上新组合
# 只扩展 RESO_LIST 行表用于展示，不改上面 resonanceOf 的真正结算；文案改动限于原补丁已给的内容，需与上两处数值一致。
rep("""  ['攻击塔 + 📡', '增幅场', '相邻辅助塔提供：伤害 +20%、射程 +10%']
];""",
"""  ['攻击塔 + 📡', '增幅场', '相邻辅助塔提供：伤害 +20%、射程 +10%'],
  /* ===== v8.15 补全的两两组合 ===== */
  ['🔥 + 🎯', '燃烧狙击', '伤害 +55%，命中附加持续燃烧'],
  ['❄️ + 🎯', '冻结狙击', '暴击率 +20%，命中附加冻结'],
  ['❄️ + ☠️', '霜毒', '中毒伤害 ×1.6，并附带减速'],
  ['⚡ + ☠️', '电弧腐蚀', '伤害 +35%，中毒伤害 ×1.7'],
  ['⚡ + 💥', '电磁爆炸', '溅射范围 ×1.35，伤害 +30%'],
  ['☠️ + 🎯', '毒狙', '伤害 +45%，中毒伤害 ×2'],
  ['🔨 + 💥', '破片重锤', '溅射范围 ×1.3，对有甲目标 ×1.5'],
  ['🎯 + 💥', '抛射狙击', '射程 +30%，溅射范围 ×1.25'],
  /* ===== v8.15 三元素共鸣（L 形相邻的三座不同元素塔，比两两更强）===== */
  ['🔥+❄️+⚡', '⭐元素风暴', '伤害 +90%、攻速 +30%、减速强度 ×2.5'],
  ['🔥+☠️+💥', '⭐燃烧大地', '溅射范围 ×1.4，区域内持续燃烧 + 中毒'],
  ['🔨+⚡+💥', '⭐电磁风暴', '无视全部护甲，伤害 +50%，溅射范围 ×1.4'],
  ['🔥+❄️+💥', '⭐冰火爆裂', '溅射范围 ×1.6，区域内敌人减速'],
  ['❄️+🔨+🎯', '⭐破冰穿甲', '无视护甲 + 冻结 + 暴击率 +25%'],
  ['🔥+🔨+🎯', '⭐熔金狙击', '对有甲目标 ×1.6，暴击率 +20%'],
  ['☠️+⚡+🎯', '⭐腐蚀雷狙', '无视护甲，中毒伤害 ×2'],
  ['❄️+☠️+💥', '⭐霜毒轰炸', '溅射范围内中毒 + 减速'],
  ['🔥+❄️+🎯', '⭐冰火狙击', '伤害 +60%，冻结 + 暴击率 +15%'],
  ['🔥+☠️+🎯', '⭐毒火狙击', '伤害 +35%，命中燃烧 + 中毒 ×1.8'],
  ['❄️+☠️+⚡', '⭐雷霜毒', '伤害 +40%，减速 ×2 + 中毒 ×1.7'],
  ['🔨+☠️+🎯', '⭐腐蚀穿甲', '无视护甲，中毒伤害 ×1.9'],
  ['任意三元素', '⭐三元素共鸣', '伤害 +45%（未列出的三元素组合保底收益）']
];""", '图鉴共鸣页补充')
io.open(p,'w',encoding='utf-8').write(s)
print('--- v8.15 共鸣扩充补丁完成 ---')
