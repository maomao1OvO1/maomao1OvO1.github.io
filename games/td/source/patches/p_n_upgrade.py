#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v7.3 升级体系：每塔专属成长（up* 字段 + elemAt）+ 四大体系加成（sys + sysBonus）
# 目标取第一个参数或写死的旧安卓单文件路径；本文件只描述 v7.3 的旧版补丁，不用于当前 src/。
# 先用 sub 对硬替换检查唯一；UP 八塔字段通过同一函数逐项更新；末尾两处伤害/接口接入另见下方正则说明。
# 注意脚本还把正则成功项记入 hits，正则未命中只打印警告并跳过；不会回退先前硬替换，读时要区分。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v7.3 升级体系（上半份）——给 8 座塔各加「专属成长」字段（up* 与展示文案 upName）与所属体系 sys；新增按等级取成长后属性的 elemAt(elem, lv) 与四大体系等级/档位加成函数（sysLevel / sysBonus / sysDmgMul / sysRangeMul / sysCtrlMul / sysAuraMul），并先接入光环、溅射与毒伤三处。
# 改了什么（硬替换 11 次 sub()：UP 表循环 8 次 + 3 次单独 sub；末尾另有 1 次软正则）：
#   ① UP 表 8 条（每条要求旧片段全文恰好 1 次，sub 命中后记入 hits）：给 fire/ice/thunder/poison/phys/support/sniper/mortar 的 ELEMS 条目追加 sys 与专属成长字段：
#      fire → sys 'group'，upSplashR 0.06、upSplashK 0.03；ice → 'ctrl'，upSlowT 0.15、upSlowR 0.06；thunder → 'group'，upChain 0.4、upChainK 0.012；poison → 'group'，upDot 2.0、upDotR 0.08；
#      phys → 'solo'，upAntiArmor 0.06；support → 'support'，upAura 0.08；sniper → 'solo'，upRange 0.25、upHV 0.10；mortar → 'group'，upSplashR 0.15、upSplashK 0.03；每条并写入中文 upName 展示文案；
#   ② 在 function auraBonus(t){ 之前插入整块升级体系实现：elemAt(elem, lv)（lv 1 或 0 时直接返回原 ELEMS 对象；n = max(0, (lv||1) - 1)，n>0 才浅拷贝 o 并逐项累加 splashR/splashK/chain(四舍五入)/chainK/slowT/slowR/dot/dotR/antiArmor/auraDmg/auraRate）、
#      SYS_NAME（solo 单体体系 / group 群体体系 / ctrl 控场体系 / support 支援体系）、SYS_TIER 档位表（solo：Lv5 +8%、Lv10 +16%、Lv16 +25%；group：5/10/16 → +10%/+20%/+32%；ctrl：5/10/16 → +12%/+24%/+36%；support：3/6/10 → +15%/+30%/+50%）、
#      sysLevel(sys)（把属于该体系的塔的 lv 相加）、sysBonus(sys)（取达到的最后一档 bonus）、sysDmgMul（solo 塔 1+sysBonus('solo')）、sysRangeMul（group 塔）、sysCtrlMul（ctrl 塔）、sysAuraMul（support 塔），其它返回 1；
#   ③ auraBonus：od 改用 elemAt(o.elem, o.lv)，odBase 仍读原始 ELEMS[o.elem]，判定 odBase.aura，并把 k 乘上 sysAuraMul(o.elem)；
#   ④ 溅射：新增 var def2 = elemAt(t.elem, t.lv) || def; 并把 spR/spK 改为 (def2.splashR || 0) * sysRangeMul(t.elem) / def2.splashK || 0；
#   ⑤ 末尾软正则（不改 hits 的硬约定）：re.sub(r'applyDotTo\(e, def\.dot \* \(1 \+ \(t\.lv - 1\) \* 0\.4\)', 'applyDotTo(e, def2.dot * (1 + (t.lv - 1) * 0.4)', s2)——
#      正则逐段：applyDotTo\( 匹配字面「applyDotTo(」；e, def\.dot \*  匹配「e, def.dot * 」；\(1 \+ \(t\.lv - 1\) \* 0\.4\) 匹配「(1 + (t.lv - 1) * 0.4)」；
#      作用只是把 applyDotTo 里的毒伤基数 def.dot 换成按等级成长后的 def2.dot。没有传 count，若出现多处会全部替换；s2 == s 时只打印「⚠️ 毒伤处正则未命中（跳过）」，不中止、不回退先前硬替换。
# 怎么使用（历史留档）：python3 p_n_upgrade.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / sys / re；目标需已包含 p_a_towers（ELEMS 的 splashR/splashK/chain/chainK/dot/dotR/antiArmor/aura/auraDmg/auraRate 与 hitEnemy 的 def2? 注：def2 是在本文件 ④ 定义，后续 p_n_upgrade2 复用）与 p_a3（auraBonus 旧片段）等前序补丁。
# 风险与副作用：硬 sub 命中≠1 则打印并 exit(1)，此时只在内存改过、未写回；软正则未命中也照常写回，因此「日志里的警告」意味着某条专属成长没接上。
#   末尾 io.open(P, 'w') 覆盖目标（无备份、无幂等检查）。本文件只接入光环/溅射/毒伤三处；链弹/减速/毒范围/射程/面板等由 p_n_upgrade2 继续。
# 改版注意：elemAt 每个字段的 up* 增量与 UP 表配套；sysLevel 在 v7.3 是每次调用遍历全场塔的 O(塔数)，v7.5 p_p_quality 才改成缓存；读日志时要区分硬替换失败（退出）与软正则未命中（跳过）。
import io, sys, re
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
hits = []
def sub(old, new, tag):
    # 替换内存 s 的唯一片段 old 为 new 并登记 hits，无返回值。
    # tag 描述改动，命中数不为 1 时立即退出而不写回；这是硬检查，与末尾可选正则不同。
    global s
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
    s = s.replace(old, new); hits.append(tag)

UP = [
 ("fire", "splashR:1.0, splashK:0.6, role:'溅射', soloStar:2, groupStar:3,",
  "splashR:1.0, splashK:0.6, sys:'group',\n             upSplashR:0.06, upSplashK:0.03, upName:'溅射半径 +0.06 格 / 溅射伤害 +3%',\n             role:'溅射', soloStar:2, groupStar:3,"),
 ("ice", "slowR:1.0, role:'控场', soloStar:1, groupStar:2,",
  "slowR:1.0, sys:'ctrl',\n             upSlowT:0.15, upSlowR:0.06, upName:'减速时长 +0.15 秒 / 减速范围 +0.06 格',\n             role:'控场', soloStar:1, groupStar:2,"),
 ("thunder", "chain:5, chainK:0.85,\n             role:'链式', soloStar:1, groupStar:4,",
  "chain:5, chainK:0.85, sys:'group',\n             upChain:0.4, upChainK:0.012, upName:'链弹 +0.4 个目标 / 每跳衰减改善',\n             role:'链式', soloStar:1, groupStar:4,"),
 ("poison", "dotR:1.2, role:'持续', soloStar:1, groupStar:4,",
  "dotR:1.2, sys:'group',\n             upDot:2.0, upDotR:0.08, upName:'毒伤 +2/秒 / 中毒范围 +0.08 格',\n             role:'持续', soloStar:1, groupStar:4,"),
 ("phys", "antiArmor:0.35, role:'单体', soloStar:4, groupStar:1,",
  "antiArmor:0.35, sys:'solo',\n             upAntiArmor:0.06, upName:'对护甲目标加成 +6%/级',\n             role:'单体', soloStar:4, groupStar:1,"),
 ("support", "auraDmg:0.25, auraRate:0.18, role:'光环', soloStar:0, groupStar:0,",
  "auraDmg:0.25, auraRate:0.18, sys:'support',\n             upAura:0.08, upName:'光环效果 +8%/级（伤害与攻速同步增强）',\n             role:'光环', soloStar:0, groupStar:0,"),
 ("sniper", "highValue:true, role:'点杀', soloStar:5, groupStar:1,",
  "highValue:true, sys:'solo',\n             upRange:0.25, upHV:0.10, upName:'射程 +0.25 格 / 对高价值目标 +10%/级',\n             role:'点杀', soloStar:5, groupStar:1,"),
 ("mortar", "splashR:2.2, splashK:0.45, role:'范围', soloStar:1, groupStar:5,",
  "splashR:2.2, splashK:0.45, sys:'group',\n             upSplashR:0.15, upSplashK:0.03, upName:'溅射半径 +0.15 格 / 溅射伤害 +3%',\n             role:'范围', soloStar:1, groupStar:5,"),
]
for tag, old, new in UP:
    # 八条依次给每塔原有数值条目追加 sys 所属体系、专属 up* 字段和 upName；必须与旧条目完整匹配，漏塔会少成长。
    sub(old, new, tag + ' 专属')

sub("function auraBonus(t){",
"""/* ===== v7.3 升级体系：每座塔有专属成长，四大体系还有整体加成 ===== */
function elemAt(elem, lv){
  var d = ELEMS[elem]; if (!d) return null;
  var n = Math.max(0, (lv || 1) - 1);
  if (!n) return d;
  var o = {}, k;
  for (k in d) o[k] = d[k];
  o.splashR = (d.splashR || 0) + n * (d.upSplashR || 0);
  o.splashK = (d.splashK || 0) + n * (d.upSplashK || 0);
  if (d.chain) o.chain = Math.round(d.chain + n * (d.upChain || 0));
  if (d.chainK) o.chainK = d.chainK + n * (d.upChainK || 0);
  o.slowT = (d.slowT || 0) + n * (d.upSlowT || 0);
  o.slowR = (d.slowR || 0) + n * (d.upSlowR || 0);
  o.dot = (d.dot || 0) + n * (d.upDot || 0);
  o.dotR = (d.dotR || 0) + n * (d.upDotR || 0);
  o.antiArmor = (d.antiArmor || 0) + n * (d.upAntiArmor || 0);
  o.auraDmg = (d.auraDmg || 0) + n * (d.upAura || 0);
  o.auraRate = (d.auraRate || 0) + n * (d.upAura || 0);
  return o;
}
var SYS_NAME = { solo:'单体体系', group:'群体体系', ctrl:'控场体系', support:'支援体系' };
var SYS_TIER = {
  solo:    [ { lv:5, bonus:0.08 }, { lv:10, bonus:0.16 }, { lv:16, bonus:0.25 } ],
  group:   [ { lv:5, bonus:0.10 }, { lv:10, bonus:0.20 }, { lv:16, bonus:0.32 } ],
  ctrl:    [ { lv:5, bonus:0.12 }, { lv:10, bonus:0.24 }, { lv:16, bonus:0.36 } ],
  support: [ { lv:3, bonus:0.15 }, { lv:6, bonus:0.30 }, { lv:10, bonus:0.50 } ]
};
function sysLevel(sys){
  var sum = 0;
  for (var i = 0; i < towers.length; i++){
    var d = ELEMS[towers[i].elem];
    if (d && d.sys === sys) sum += (towers[i].lv || 1);
  }
  return sum;
}
function sysBonus(sys){
  var lv = sysLevel(sys), t = SYS_TIER[sys] || [], b = 0;
  for (var i = 0; i < t.length; i++) if (lv >= t[i].lv) b = t[i].bonus;
  return b;
}
function sysDmgMul(elem){ var d = ELEMS[elem]; return (d && d.sys === 'solo') ? (1 + sysBonus('solo')) : 1; }
function sysRangeMul(elem){ var d = ELEMS[elem]; return (d && d.sys === 'group') ? (1 + sysBonus('group')) : 1; }
function sysCtrlMul(elem){ var d = ELEMS[elem]; return (d && d.sys === 'ctrl') ? (1 + sysBonus('ctrl')) : 1; }
function sysAuraMul(elem){ var d = ELEMS[elem]; return (d && d.sys === 'support') ? (1 + sysBonus('support')) : 1; }
function auraBonus(t){""", 'elemAt+体系')

sub("""    var od = ELEMS[o.elem];
    if (od && od.aura){
      var k = (1 + (o.lv - 1) * 0.4) * (BUFFS.aura || 1);""",
"""    var od = elemAt(o.elem, o.lv), odBase = ELEMS[o.elem];
    if (odBase && odBase.aura){
      var k = (1 + (o.lv - 1) * 0.4) * (BUFFS.aura || 1) * sysAuraMul(o.elem);""", '光环按等级+体系')

sub("  var spR = def.splashR || 0, spK = def.splashK || 0;",
"""  var def2 = elemAt(t.elem, t.lv) || def;            // v7.3：按等级取专属成长后的属性
  var spR = (def2.splashR || 0) * sysRangeMul(t.elem), spK = def2.splashK || 0;""", '溅射按等级+体系')

# 毒伤 / 减速 / 单体伤害 / 控场：走体系与专属成长
# 这里只把 applyDotTo 内的毒伤基数由原始 def.dot 改成 def2.dot；正则是字面片段，未命中仅警示“跳过”不中止。
# 软正则的语法拆解（便于对照）：模式串 r'applyDotTo\(e, def\.dot \* \(1 \+ \(t\.lv - 1\) \* 0\.4\)' 中，\( 是字面左括号、\. 是字面点号、\* 是字面星号、\+ 是字面加号；
#   替换串 'applyDotTo(e, def2.dot * (1 + (t.lv - 1) * 0.4)' 没有分组引用，只改「def.dot」为「def2.dot」；re.sub 未传 count 时替换全部匹配，s2 与 s 不同才记 hits。
# 该处先记录旧 s 再替换，成功后记 hits；其余专属效果/面板在本补丁并未全部接入，由后续 p_n_upgrade2 等继续。
s2 = s
s2 = re.sub(r'applyDotTo\(e, def\.dot \* \(1 \+ \(t\.lv - 1\) \* 0\.4\)',
            'applyDotTo(e, def2.dot * (1 + (t.lv - 1) * 0.4)', s2)
if s2 == s: print('  ⚠️ 毒伤处正则未命中（跳过）')
else: s = s2; hits.append('毒伤按等级')
io.open(P,'w',encoding='utf-8').write(s)
print('✅ p_n_upgrade 完成，共替换 %d 处：' % len(hits))
for h in hits: print('   -', h)
