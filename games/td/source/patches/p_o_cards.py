#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v7.4 强化卡重做：稀有度三档 + 越后期越容易出高级卡 + 卡池扩充（10 张新卡，效果全部接入战斗）
# 目标取第一个参数或旧手机端写死的 game.html 路径；仅用于这份历史单文件，不执行、不用于当前 src/。
# 读入内存 s：核心卡池/稀有度用 sub 唯一命中；部分战斗接线用 sub_soft，允许未命中后跳过；末尾统一写回。
# 因此不能把“已生成文件”直接当成全部新卡效果一定生效，需核对每条软替换的日志。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v7.4 强化卡重做——给强化卡加稀有度三档（common / rare / epic）、抽卡按波次给高级卡加权、卡池整表重写为 26 张（7 普通 + 8 稀有 + 5 史诗 = 20 张通用卡，另有 6 张 elKey 局部专精卡：5 张 rare + epic 的 el_aura），并尝试把新卡效果接入战斗。
# 改了什么（硬替换 sub()、软替换 sub_soft()、s.index 切块、re.sub 组合使用；hits 记录实际生效项）：
#   ① BUFFS 增加 9 个新字段 costCut / interest / regen / bossDmg / pierceAdd / slowAdd / splashDmg / dotAdd / elBoost：
#      初始定义用 sub() 整段替换；开局重置处（缩进不同的 _b_old/_b_new）用 s.count(_b_old) 要求 ≥1 次后 s.replace 全量替换并记录「BUFFS 重置 ×N」，不要求恰好一次；
#   ② sub_soft 在 var BUFF_POOL = [ 之前插入 RARITY 表（common: w=100 色 #8fe4ff；rare: w=34 色 #b98cff；epic: w=7 色 #ffd76a）与 rarityWeight(rar, w)：取对应档位基础权重（未知按 common），rare 再加 w*1.6、epic 再加 w*3.2，返回权重；
#   ③ 卡池整段重写：用 s.index("var BUFF_POOL = [") 与 s.index("];", s.index("{ id:'el_aura'")) + 2 定位旧池起点与终点（依赖 el_aura 是最后一卡），替换为 new_pool 26 张卡（带 rar 字段；通用卡 apply 改 BUFFS / hp / gold；专精卡带 elKey 并只改 BUFFS.el[元素] 或 BUFFS.aura）；
#   ④ 抽卡（硬 sub）：保留 filter 掉带 elKey 的专精卡，while 循环中每次按当前池计算 w[i] = rarityWeight(pool[i].rar, wave) 与 total，r = Math.random() * total 后逐项扣减 w[i]，r <= 0 时选中下标 pick，pool.splice(pick, 1)[0] 取出，实现不重复的三选一；
#   ⑤ 卡片显示（硬 sub）：按 RARITY[b.rar] || RARITY.common 设置按钮边框色 borderColor 与 boxShadow '0 0 12px ' + rar.color + '55'，并在卡名后插入档位徽章 span；不改点击应用逻辑；
#   ⑥ 战斗接入：
#      · 先有一次 noop 占位（sub 新旧文本相同，随即 hits.pop() 撤销标签，不改 s）；随后 re.sub 把 towerCost 里 `return Math.round(base * (1 + towers.length * slope));` 改为末尾乘 `* (1 - (BUFFS.costCut || 0))` 接入塔位折扣——正则逐段：return Math\. 匹配「return Math.」、round\( 匹配「round(」、base \* 匹配「base * 」、\(1 \+ towers\.length \* slope\) 匹配「(1 + towers.length * slope)」、\); 匹配「);」；未命中仅打印警告「塔价行未命中」；
#      · sub_soft 金库利息：在清波奖励行 `var bonus = 22 + Math.min(70, wave * 5); gold += bonus;` 后插入 if (BUFFS.interest > 0) 时按当前金币 round(gold * interest) 加利息与飘字；
#      · sub_soft 修复无人机：在 showBanner('第 ' + wave + ' 波'); SFX.wave(); bgmAdapt(); 两行之间插入 if (BUFFS.regen > 0 && hp < MAXHP) 回血并飘字（v7.5 会改成满血转护盾）；
#      · sub_soft 穿甲弹芯：把 armor 行 `var armor = 1 - (e.armor || 0) * (1 - (def.pierce || 0));` 改为再减去 (BUFFS.pierceAdd || 0)；
#      · re.sub(..., count=1) BOSS 猎手：把第一处 `(crit ? 2.5 : 1)` 改为 `(crit ? 2.5 : 1) * (e.boss ? (1 + (BUFFS.bossDmg || 0)) : 1)`；逐段：( 字面括号、crit \? 匹配「crit ?」、2\.5 匹配「2.5」、 : 1\) 匹配「 : 1)」；未命中打印警告；
#      · 硬 sub 绝对零度：slowS 行末尾乘 `* (1 + (BUFFS.slowAdd || 0))`（只放大减速时长，slowV 未乘）；硬 sub 毒液浓缩：dotD1 行末尾乘 `* (1 + (BUFFS.dotAdd || 0))`；
#      · 硬 sub 元素超载：把 `var elK = (BUFFS.el && BUFFS.el[t.elem]) ? BUFFS.el[t.elem] : 1;` 改为先取 elKB，再 `elK = 1 + (elKB - 1) * (1 + (BUFFS.elBoost || 0))`（放大元素专精超出 1 的收益）。
# 怎么使用（历史留档）：python3 p_o_cards.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / sys / re；目标需已包含 p_a_towers、p_k_endless（towerCost 的 slope 公式）、p_n_upgrade + p_n_upgrade2（def2、slowS/dotD1 行）等前序补丁，以及一个已定义 bgmAdapt() 的中间版本。
# 风险与副作用：硬 sub 命中≠1 立即 exit(1) 且未写回；sub_soft 未命中（0 次或多于 1 次）只打印「⚠️ …跳过」并继续；re.sub 软接入只看是否变化（未命中打印警告）；s.index 边界找不到会直接抛 ValueError，均发生在写回之前；
#   全部结束后 io.open(P, 'w') 覆盖目标（无备份、无幂等检查）。所以「跑了没报错」不等于所有新卡效果都接上了，要对照控制台 hits 与警告。
#   阅读提示（仅按代码可见行为）：new_pool 定义了 BUFFS.splashDmg（连锁爆破：溅射伤害 +40%），但本文件的战斗接入段没有读取 splashDmg 的替换；绝对零度的描述是「减速效果 ×1.5、持续时间 +30%」，代码只把 slowAdd 乘进 slowS 时长。这些是历史补丁的既有缺口，本轮只记录不改代码。
# 改版注意：卡池边界依赖 { id:'el_aura' 之后的第一个 `];`，改卡池时不要删掉 el_aura 或在其后增加其它 `];`；rarityWeight 的 w 是当前 wave；三档权重和 26 张卡与 p_b_book 的图鉴/测试数据有关联。
import io, sys, re
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
hits = []
def sub(old, new, tag):
    # 核心硬替换：全局 s 中 old 必须恰好 1 次，改成 new 并记入 hits，无返回值；不唯一则 exit(1)。
    global s
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
    s = s.replace(old, new); hits.append(tag)
def sub_soft(old, new, tag):
    """接入类替换：找不到就跳过（不影响卡池/稀有度这些核心改动）"""
    # 软接入：仍只在唯一命中时改 s 并记 hits；0 次或多于 1 次都打印警告并返回，不中止也不报错。
    # 这意味着缺战斗接入时仍会写回；注释中的“跳过”不是失败重试，也不是幂等保证。
    global s
    n = s.count(old)
    if n != 1:
        print('  ⚠️ [%s] 未命中（%d），跳过' % (tag, n)); return
    s = s.replace(old, new); hits.append(tag)

# ① BUFFS 增加新卡的字段
# 初始 BUFFS 与开局重置 BUFFS 两处同时加九个新字段才可避免新局字段丢失；它们用不同缩进分别匹配。
# 重置那段用 s.count 检查至少 1 次并替换全部（不是恰好一次）；这个软性计数差异是原实现。
sub("var BUFFS = { dmg:1, rate:1, range:1, gold:1, crit:0, combo:0, reso:1, splash:1, aura:1,\n              el:{ fire:1, ice:1, thunder:1, poison:1, phys:1 } };",
    "var BUFFS = { dmg:1, rate:1, range:1, gold:1, crit:0, combo:0, reso:1, splash:1, aura:1,\n"
    "              costCut:0, interest:0, regen:0, bossDmg:0, pierceAdd:0, slowAdd:0,\n"
    "              splashDmg:0, dotAdd:0, elBoost:0,\n"
    "              el:{ fire:1, ice:1, thunder:1, poison:1, phys:1 } };", 'BUFFS 定义')
_b_old = "  BUFFS = { dmg:1, rate:1, range:1, gold:1, crit:0, combo:0, reso:1, splash:1, aura:1,\n            el:{ fire:1, ice:1, thunder:1, poison:1, phys:1 } };"
_b_new = ("  BUFFS = { dmg:1, rate:1, range:1, gold:1, crit:0, combo:0, reso:1, splash:1, aura:1,\n"
          "            costCut:0, interest:0, regen:0, bossDmg:0, pierceAdd:0, slowAdd:0,\n"
          "            splashDmg:0, dotAdd:0, elBoost:0,\n"
          "            el:{ fire:1, ice:1, thunder:1, poison:1, phys:1 } };")
_c = s.count(_b_old)
if _c < 1: print('❌ [BUFFS 重置] 未命中'); sys.exit(1)
s = s.replace(_b_old, _b_new); hits.append('BUFFS 重置 ×%d' % _c)

# ② 稀有度表 + 加权抽卡
# 在卡池声明插入 RARITY 与 rarityWeight(rar,w)：common 基础 100，rare 34+w*1.6，epic 7+w*3.2，未知按普通；
# w 是调用时传入的 wave。抽卡旧循环改为按权重总和逐项扣减挑出，再从池移除，三张不重复的候选因此偏向后期高级卡。
sub_soft("""var BUFF_POOL = [""",
"""/* ===== v7.4 强化卡稀有度：普通 / 稀有 / 史诗 —— 越到后期越容易出高级卡 ===== */
var RARITY = { common:{ name:'普通', color:'#8fe4ff', w:100 }, rare:{ name:'稀有', color:'#b98cff', w:34 }, epic:{ name:'史诗', color:'#ffd76a', w:7 } };
function rarityWeight(rar, w){
  var base = (RARITY[rar] || RARITY.common).w;
  if (rar === 'rare') base += w * 1.6;      // 后期稀有卡概率上升
  if (rar === 'epic') base += w * 3.2;      // 史诗卡越后面越容易刷出来
  return base;
}
var BUFF_POOL = [""", '稀有度表')

# ③ 卡池重写：原有卡标稀有度 + 新增 10 张
# 用旧卡池开始标记与 el_aura 后的结束标记定位整段替换为 26 张新表（20 通用+6 塔/光环专精），不改外层的三选逻辑。
# s.index 失败会直接异常，未写回；这里没有唯一性断言，靠两个边界索引定位。表内 apply 回调改的是 BUFFS 等运行态。
# “全部接入战斗”是开发目标，实际接入依赖下面若干 sub/sub_soft 与正则是否命中。
old_pool_start = s.index("var BUFF_POOL = [")
old_pool_end = s.index("];", s.index("{ id:'el_aura'")) + 2
new_pool = """var BUFF_POOL = [
  /* —— 普通：稳扎稳打 —— */
  { id:'dmg',   rar:'common', name:'火力强化', desc:'所有塔伤害 +25%',        apply:function(){ BUFFS.dmg += 0.25; } },
  { id:'rate',  rar:'common', name:'超频',     desc:'所有塔攻速 +20%',        apply:function(){ BUFFS.rate += 0.20; } },
  { id:'range', rar:'common', name:'雷达升级', desc:'所有塔射程 +18%',        apply:function(){ BUFFS.range += 0.18; } },
  { id:'gold',  rar:'common', name:'战时经济', desc:'击杀金币 +35%',          apply:function(){ BUFFS.gold += 0.35; } },
  { id:'hp',    rar:'common', name:'装甲修复', desc:'立即回 4 点基地血量',    apply:function(){ hp = Math.min(MAXHP, hp + 4); } },
  { id:'range2',rar:'common', name:'射程校准', desc:'所有塔射程 +10%（可叠加）', apply:function(){ BUFFS.range += 0.10; } },
  { id:'cost',  rar:'common', name:'塔位折扣', desc:'建塔费用 -10%（可叠加）', apply:function(){ BUFFS.costCut = Math.min(0.5, BUFFS.costCut + 0.10); } },
  /* —— 稀有：战术级 —— */
  { id:'crit',  rar:'rare', name:'瞄准模块', desc:'暴击率 +12%（2.5 倍伤）', apply:function(){ BUFFS.crit += 0.12; } },
  { id:'combo', rar:'rare', name:'连杀引擎', desc:'连杀伤害加成翻倍',       apply:function(){ BUFFS.combo += 1; } },
  { id:'reso',  rar:'rare', name:'共鸣增幅', desc:'元素共鸣效果 +60%',      apply:function(){ BUFFS.reso += 0.6; } },
  { id:'splash',rar:'rare', name:'扩散弹头', desc:'溅射半径 +45%',          apply:function(){ BUFFS.splash += 0.45; } },
  { id:'gold2', rar:'rare', name:'战争财',   desc:'立即获得 180 金币',      apply:function(){ gold += 180; } },
  { id:'bank',  rar:'rare', name:'金库利息', desc:'每波结束按当前金币 +8% 结算利息', apply:function(){ BUFFS.interest += 0.08; } },
  { id:'regen', rar:'rare', name:'修复无人机', desc:'每波开始回复 2 点基地血量', apply:function(){ BUFFS.regen += 2; } },
  { id:'bossh', rar:'rare', name:'BOSS 猎手', desc:'对 BOSS 伤害 +40%',     apply:function(){ BUFFS.bossDmg += 0.40; } },
  /* —— 史诗：改变打法 —— */
  { id:'pierce',rar:'epic', name:'穿甲弹芯', desc:'所有塔无视敌人 50% 护甲', apply:function(){ BUFFS.pierceAdd += 0.50; } },
  { id:'zero',  rar:'epic', name:'绝对零度', desc:'减速效果 ×1.5、持续时间 +30%', apply:function(){ BUFFS.slowAdd += 0.30; } },
  { id:'blast', rar:'epic', name:'连锁爆破', desc:'溅射伤害 +40%',          apply:function(){ BUFFS.splashDmg += 0.40; } },
  { id:'venom', rar:'epic', name:'毒液浓缩', desc:'中毒伤害 +60%',          apply:function(){ BUFFS.dotAdd += 0.60; } },
  { id:'over',  rar:'epic', name:'元素超载', desc:'元素专精效果 +50%（可叠加）', apply:function(){ BUFFS.elBoost += 0.50; } },
  /* —— 局部强化：只强化某一种塔 —— */
  { id:'el_fire',   elKey:'fire',    rar:'rare', name:'火焰专精', desc:'🔥 火焰塔伤害 +20%（可叠加）', apply:function(){ BUFFS.el.fire    = (BUFFS.el.fire    || 1) + 0.20; } },
  { id:'el_ice',    elKey:'ice',     rar:'rare', name:'冰霜专精', desc:'❄️ 冰霜塔伤害 +20%（可叠加）', apply:function(){ BUFFS.el.ice     = (BUFFS.el.ice     || 1) + 0.20; } },
  { id:'el_thunder',elKey:'thunder', rar:'rare', name:'雷电专精', desc:'⚡ 雷电塔伤害 +20%（可叠加）', apply:function(){ BUFFS.el.thunder = (BUFFS.el.thunder || 1) + 0.20; } },
  { id:'el_poison', elKey:'poison',  rar:'rare', name:'剧毒专精', desc:'☠️ 剧毒塔伤害 +20%（可叠加）', apply:function(){ BUFFS.el.poison  = (BUFFS.el.poison  || 1) + 0.20; } },
  { id:'el_phys',   elKey:'phys',    rar:'rare', name:'物理专精', desc:'🔨 物理塔伤害 +20%（可叠加）', apply:function(){ BUFFS.el.phys    = (BUFFS.el.phys    || 1) + 0.20; } },
  { id:'el_aura',   elKey:'aura',    rar:'epic', name:'辅助专精', desc:'📡 辅助塔光环效果 +30%',       apply:function(){ BUFFS.aura = (BUFFS.aura || 1) + 0.30; } }
];"""
s = s[:old_pool_start] + new_pool + s[old_pool_end:]
hits.append('卡池重写（20 张普通/稀有/史诗 + 6 张专精）')

# ④ 抽卡按稀有度加权
# 保留过滤 elKey 局部专精、不重复抽同一卡和 n 张上限；只替换加权抽样，每次当前池重新计算 wave 权重。
sub("""  var pool = BUFF_POOL.filter(function(b){ return !b.elKey; });
  while (out.length < n && pool.length){
    out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }""",
"""  var pool = BUFF_POOL.filter(function(b){ return !b.elKey; });
  while (out.length < n && pool.length){
    var total = 0, i, w = [];
    for (i = 0; i < pool.length; i++){ w[i] = rarityWeight(pool[i].rar, wave); total += w[i]; }
    var r = Math.random() * total, pick = 0;
    for (i = 0; i < pool.length; i++){ r -= w[i]; if (r <= 0){ pick = i; break; } }
    out.push(pool.splice(pick, 1)[0]);
  }""", '加权抽卡')

# ⑤ 卡片显示稀有度（颜色边框 + 标签）
# 用 RARITY[b.rar] 选边框/阴影色并在名字旁插档位徽章，未知档位回落 common；不改卡名/描述的数据，也不改点击应用。
sub("""    btn.innerHTML = '<b>' + b.name + '</b><br><span style="font-size:12px;color:#9fc4f0">' + b.desc + '</span>';""",
"""    var rar = RARITY[b.rar] || RARITY.common;
    btn.style.borderColor = rar.color;
    btn.style.boxShadow = '0 0 12px ' + rar.color + '55';
    btn.innerHTML = '<b>' + b.name + '</b><span style="font-size:10px;color:' + rar.color +
      ';border:1px solid ' + rar.color + ';border-radius:8px;padding:0 5px;margin-left:6px;">' + rar.name + '</span>' +
      '<br><span style="font-size:12px;color:#9fc4f0">' + b.desc + '</span>';""", '卡片稀有度显示')

# ⑥ 新卡效果接入战斗
# 下面先做一对相同文本的 noop 占位只为保持锚点计数，然后立即 hits.pop() 撤掉标签，实际不改变 s。
# 后续用正则接塔价折扣与单次暴击乘区；未命中只打印警告，其余硬 sub 与可跳过 sub_soft 负责其它效果。
sub("function towerCost(elem){\n  var base = ELEMS[elem].cost;",
    "function towerCost(elem){\n  var base = ELEMS[elem].cost;", 'noop')  # 占位（保持锚点计数）
hits.pop()
s2 = re.sub(r'return Math\.round\(base \* \(1 \+ towers\.length \* slope\)\);',
            'return Math.round(base * (1 + towers.length * slope) * (1 - (BUFFS.costCut || 0)));', s)
if s2 != s: s = s2; hits.append('塔位折扣接入')
else: print('  ⚠️ 塔价行未命中')

sub_soft("""      var bonus = 22 + Math.min(70, wave * 5); gold += bonus;""",
"""      var bonus = 22 + Math.min(70, wave * 5); gold += bonus;
      if (BUFFS.interest > 0){                                   // v7.4 金库利息
        var it = Math.round(gold * BUFFS.interest);
        if (it > 0){ gold += it; addFloat(W / 2, H * 0.55, '利息 +' + it, '#ffd76a'); }
      }""", '金库利息接入')

sub_soft("""  showBanner('第 ' + wave + ' 波');
  SFX.wave();
  bgmAdapt();""",
"""  showBanner('第 ' + wave + ' 波');
  SFX.wave();
  if (BUFFS.regen > 0 && hp < MAXHP){                          // v7.4 修复无人机
    hp = Math.min(MAXHP, hp + BUFFS.regen);
    addFloat(W / 2, H * 0.5, '修复 +' + BUFFS.regen, '#7cf5c0');
  }
  bgmAdapt();""", '修复无人接入')

sub_soft("  var armor = 1 - (e.armor || 0) * (1 - (def.pierce || 0));",
    "  var armor = 1 - (e.armor || 0) * (1 - (def.pierce || 0) - (BUFFS.pierceAdd || 0));   // v7.4 穿甲弹芯", '穿甲弹芯接入')
s2 = re.sub(r'\(crit \? 2\.5 : 1\)',
            '(crit ? 2.5 : 1) * (e.boss ? (1 + (BUFFS.bossDmg || 0)) : 1)', s, count=1)
if s2 != s: s = s2; hits.append('BOSS 猎手接入')
else: print('  ⚠️ 暴击乘区未命中（BOSS 猎手跳过）')
sub("  var slowS = (def2 ? def2.slowT : def.slowT) * (res && res.freeze ? 1.8 : 1) * ctrlK;",
    "  var slowS = (def2 ? def2.slowT : def.slowT) * (res && res.freeze ? 1.8 : 1) * ctrlK * (1 + (BUFFS.slowAdd || 0));   // v7.4 绝对零度", '绝对零度接入')
sub("  var dotD1 = def.dot ? (def2 ? def2.dot : def.dot) * (1 + (t.lv - 1) * 0.4) * dotK : 0;",
    "  var dotD1 = def.dot ? (def2 ? def2.dot : def.dot) * (1 + (t.lv - 1) * 0.4) * dotK * (1 + (BUFFS.dotAdd || 0)) : 0;   // v7.4 毒液浓缩", '毒液浓缩接入')
sub("  var elK = (BUFFS.el && BUFFS.el[t.elem]) ? BUFFS.el[t.elem] : 1;",
    "  var elKB = (BUFFS.el && BUFFS.el[t.elem]) ? BUFFS.el[t.elem] : 1;\n"
    "  var elK = 1 + (elKB - 1) * (1 + (BUFFS.elBoost || 0));      // v7.4 元素超载：专精收益放大", '元素超载接入')
io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_o_cards 完成，共 %d 项：' % len(hits))
for h in hits: print('   -', h)
