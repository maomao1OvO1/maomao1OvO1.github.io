# -*- coding: utf-8 -*-
# 《共鸣之塔》v8.2a 历史补丁：新增每塔随机词条池与「随机词条＋Lv3 互斥精通分支」：建塔时 rollAffix 抽词条，
# statAt 加词条/专精乘区，hitEnemy 接暴击/破甲/王伤/减速/毒伤/溅射，面板展示并按 data-spec 点击选一次分支。
# p 是启动 cwd 下旧单文件 game.html，不是当前 src/；UTF-8 整读 s，各 rep 先 assert 整段恰好 cnt 次命中后只改内存，末尾写回。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.2a 补丁——给每座塔加「随机词条」（建成时从 9 种里抽 1 个）与「Lv3 解锁的互斥精通分支」（强化弹头：伤害 +40% 或 超载循环：攻速 +35%，选定不可改），让同一种塔也不再千篇一律。
# 改了什么（共 13 次 rep()，每次 assert 旧片段恰好命中 1 次）：
#   ① 在 var SHOP_POOL = [ 之前插入 AFFIX_POOL 9 个词条与 rollAffix()：sharp 锐利 dmg+0.12、rapid 迅捷 rate+0.10、long 远视 range+0.12、critA 致命 crit+0.08、pierceA 穿透 pierce+0.12、splashA 扩散 splashR+0.20 格、
#      dotA 蚀骨 dot+0.25、slowA 霜纹 slowT+0.15、bossA 猎王 boss+0.20；rollAffix() 只随机返回池中一项对象，不直接改塔；
#   ② addTower 的塔对象字面量末尾加 `affix: rollAffix(), spec: null`（建塔即抽词条、精通未选）；
#   ③ statAt：取 af = t.affix || null、sp = t.spec || null；twD *= 1 + (af.dmg || 0)、twG *= 1 + (af.range || 0)、twS *= 1 + (af.rate || 0)；若 sp === 'dmg' 则 twD *= 1.40（强化弹头），若 sp === 'rate' 则 twS *= 1.35（超载循环）；
#   ④ hitEnemy 接入词条（均为「这一座塔」级别，不改全局 BUFFS）：取 af = t.affix；pierceAll = Math.min(1, (BUFFS.pierceAdd || 0) + (af.pierce || 0))，armor 公式非 pierceFull 分支改为 (1 - (e.armor || 0) * (1 - pierceAll))；
#      crit 概率加 (af.crit || 0)；bossMul 加 (af.boss || 0)；slowS 改为（原公式含 tw.slowT）再整体乘 (1 + (af.slowT || 0))；dotD1 末尾乘 (1 + (af.dot || 0))；spR 在 (def2.splashR || 0) * sysRangeMul(t.elem) 之后加 (af.splashR || 0)；
#   ⑤ 升级面板（openTower）：在 sel.innerHTML 赋值前构造 affixHtml（有词条时显示「✨ 词条：名称（desc）」紫色行）与 specHtml（光环塔不显示；lv < 3 提示「升到 Lv3 解锁」；lv >= 3 且未选时显示两个按钮 data-spec="dmg"「🔥 强化弹头 伤害 +40%」与 data-spec="rate"「⚡ 超载循环 攻速 +35%」，注明互斥、选定不可改；已选显示对应效果行），同时存 sel._px = px; sel._py = py；
#      然后在拼 HTML 的 dmgBox 与 buffTxt 之间插入 affixHtml + specHtml；
#   ⑥ 面板点击处理：在 `} else if (b.dataset.refund){` 之前插入 `} else if (b.dataset.spec){` 分支：t5 = sel._tower；若 t5 && t5.lv >= 3 && !t5.spec 则 t5.spec = b.dataset.spec，随后 recalcResonance(); updateHud(); SFX.upgrade()；飘字「精通：伤害 +40%」或「精通：攻速 +35%」；showTip('精通分支已选定（互斥，不可更改）')；并用 openTower(t5, sel._px || 30, sel._py || 30) 重开面板（不扣金币、不改其它塔）。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v82a.py（脚本读写相对路径 p='game.html'）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含 p_a5 + p_a9（塔对象字面量同时含 fresh: FRESH_TIME 与 paid: cost）、p_a_towers / p_scaling 等（hitEnemy 旧公式含 pierceFull 与 BUFFS.pierceAdd、spR、bossMul）、p_n_upgrade/p_n_upgrade2/p_o_cards/p_p_quality（def2、ctrlK、upLine、sysTxt）以及中间 v7.8 补丁（tw = twOf(t.elem) 专属强化、bossMul、slowS/dotD1 的多段乘区）等。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；13 处全通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。注意 v8.2a 的锚点 `var SHOP_POOL = [` 与 v8.19 的 showEndlessIntro、v8.0 的 PACT_POOL 等补丁在同一带插入，历史重放顺序决定最终顺序。
# 改版注意：词条在建成时抽一次、不会随升级重抽；精通的 dmg/rate 只作用于 statAt 的 twD/twS，一旦写入 t.spec 没有重置入口；光环塔（d.aura）不显示精通分支；穿透词条与全局 pierceAdd 相加但封顶 1；新增词条字段时要同时在 statAt/hitEnemy 对应位置消费。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 把全局 s 中匹配 cnt 次的 old 换成 new，label 仅用于日志，无返回值；断言失败不写回。
    # 词条池/塔字段/每处乘区/UI/事件有配套关系，命中错可能让数值面板显示与实际不符或改动别的塔逻辑。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ① 随机词条池（每座塔建成时抽一个 → 同一种塔也不再千篇一律）
# 在 SHOP_POOL 前插 AFFIX_POOL 九项（dmg/rate/range/crit/pierce/splashR/dot/slowT/boss）及 rollAffix；
# rollAffix 只返池中一项，不直接改塔；实际只抽一个词条，建塔处同时新增 affix/spec 字段，spec 初始 null。
rep("var SHOP_POOL = [",
"""/* ===== v8.2 随机词条：每座塔建成时随机获得一个词条 =====
   目的：破除「固定一套点满」，同一局里两座火焰塔也可能强弱不同 → 逼玩家按手里的牌打。 */
var AFFIX_POOL = [
  { id:'sharp',   name:'锐利', desc:'伤害 +12%',        dmg:0.12 },
  { id:'rapid',   name:'迅捷', desc:'攻速 +10%',        rate:0.10 },
  { id:'long',    name:'远视', desc:'射程 +12%',        range:0.12 },
  { id:'critA',   name:'致命', desc:'本塔暴击率 +8%',   crit:0.08 },
  { id:'pierceA', name:'穿透', desc:'无视护甲 +12%',    pierce:0.12 },
  { id:'splashA', name:'扩散', desc:'溅射半径 +0.2 格', splashR:0.20 },
  { id:'dotA',    name:'蚀骨', desc:'中毒伤害 +25%',    dot:0.25 },
  { id:'slowA',   name:'霜纹', desc:'减速时长 +15%',    slowT:0.15 },
  { id:'bossA',   name:'猎王', desc:'对 BOSS +20%',     boss:0.20 }
];
function rollAffix(){ return AFFIX_POOL[Math.floor(Math.random() * AFFIX_POOL.length)]; }
var SHOP_POOL = [""", '词条池')

# ② 建塔时抽词条 + 专精字段
rep("var t = { c: c, r: r, elem: elem, lv: 1, exp: 0, cd: 0, ang: -Math.PI/2, res: null, buildT: 0.45, flash: 0, fresh: FRESH_TIME, paid: cost };",
    "var t = { c: c, r: r, elem: elem, lv: 1, exp: 0, cd: 0, ang: -Math.PI/2, res: null, buildT: 0.45, flash: 0, fresh: FRESH_TIME, paid: cost,\n            affix: rollAffix(), spec: null };   /* v8.2 随机词条 + 精通分支（互斥） */", '建塔抽词条')

# ③ statAt：词条与精通分支的乘区
# 在 tw 塔专属乘区后叠加本塔词条的伤害/射程/攻速，并把 spec 的 dmg/rate 改为互斥乘区（伤害×1.4 或攻速×1.35）；
# 这里只加本塔数值，不直接增加金币/卡牌；其它词条在 hitEnemy 各自处理。
rep("""  var tw = twOf(t.elem);
  var twD = 1 + ((tw && tw.dmg)  || 0),
      twG = 1 + ((tw && tw.range) || 0),
      twS = 1 + ((tw && tw.rate) || 0);""",
"""  var tw = twOf(t.elem);
  var twD = 1 + ((tw && tw.dmg)  || 0),
      twG = 1 + ((tw && tw.range) || 0),
      twS = 1 + ((tw && tw.rate) || 0);
  /* v8.2 随机词条 + 互斥精通分支（都是「这一座塔」级别） */
  var af = t.affix || null, sp = t.spec || null;
  twD *= 1 + ((af && af.dmg)   || 0);
  twG *= 1 + ((af && af.range) || 0);
  twS *= 1 + ((af && af.rate)  || 0);
  if (sp === 'dmg')       twD *= 1.40;      /* 精通「强化弹头」：伤害 +40% */
  else if (sp === 'rate') twS *= 1.35;      /* 精通「超载循环」：攻速 +35% */""", 'statAt 词条与精通')

# ④ hitEnemy：词条对暴击/穿透/溅射/毒/减速/BOSS 的影响
# 以下各段在原公式上分别加 af 的暴击/王伤概率、穿透率上限1、减速时长、毒伤乘区和溅射半径；减速与其它倍率改为先合成再乘，
# 不能把“穿透/扩散”变成全局 BUFF；各旧公式的特殊缩进与注释都属整段锚点，不唯一就停止。
rep("""  var tw = twOf(t.elem);                                   // v7.8 本塔专属强化（无则 null）""",
"""  var tw = twOf(t.elem);                                   // v7.8 本塔专属强化（无则 null）
  var af = t.affix || null;                                // v8.2 本塔随机词条""", 'hitEnemy 取词条')

rep("""  var armor = (res && res.pierceFull) ? 1
            : (1 - (e.armor || 0) * (1 - (BUFFS.pierceAdd || 0)));   // v7.4 穿甲弹芯：无视部分护甲""",
"""  var pierceAll = Math.min(1, (BUFFS.pierceAdd || 0) + ((af && af.pierce) || 0));   // v8.2 词条「穿透」也计入
  var armor = (res && res.pierceFull) ? 1
            : (1 - (e.armor || 0) * (1 - pierceAll));   // v7.4 穿甲弹芯：无视部分护甲""", '词条穿透')

rep("  var crit = Math.random() < (BUFFS.crit + ((res && res.critAdd) || 0) + ((tw && tw.crit) || 0));",
    "  var crit = Math.random() < (BUFFS.crit + ((res && res.critAdd) || 0) + ((tw && tw.crit) || 0) + ((af && af.crit) || 0));   // v8.2 词条「致命」", '词条暴击')

rep("  var bossMul = e.boss ? (1 + (BUFFS.bossDmg || 0) + ((tw && tw.boss) || 0)) : 1;",
    "  var bossMul = e.boss ? (1 + (BUFFS.bossDmg || 0) + ((tw && tw.boss) || 0) + ((af && af.boss) || 0)) : 1;   // v8.2 词条「猎王」", '词条BOSS')

rep("""  var slowS = (def2 ? def2.slowT : def.slowT) * (res && res.freeze ? 1.8 : 1) * ctrlK * (1 + (BUFFS.slowAdd || 0))
            + ((tw && tw.slowT) || 0);   // v7.4 绝对零度 ｜ v7.8 冰霜专属卡""",
"""  var slowS = ((def2 ? def2.slowT : def.slowT) * (res && res.freeze ? 1.8 : 1) * ctrlK * (1 + (BUFFS.slowAdd || 0))
            + ((tw && tw.slowT) || 0)) * (1 + ((af && af.slowT) || 0));   // v7.4 绝对零度 ｜ v7.8 专属卡 ｜ v8.2 词条「霜纹」""", '词条减速')

rep("""  var dotD1 = def.dot ? ( (def2 ? def2.dot : def.dot) * (1 + (t.lv - 1) * 0.4) * dotK * (1 + (BUFFS.dotAdd || 0))
                         + ((tw && tw.dotFlat) || 0) ) * (1 + ((tw && tw.dotMul) || 0)) : 0;""",
"""  var dotD1 = def.dot ? ( (def2 ? def2.dot : def.dot) * (1 + (t.lv - 1) * 0.4) * dotK * (1 + (BUFFS.dotAdd || 0))
                         + ((tw && tw.dotFlat) || 0) ) * (1 + ((tw && tw.dotMul) || 0)) * (1 + ((af && af.dot) || 0)) : 0;   /* v8.2 词条「蚀骨」 */""", '词条毒伤')

rep("""  var spR = (def2.splashR || 0) * sysRangeMul(t.elem),""",
"""  var spR = (def2.splashR || 0) * sysRangeMul(t.elem) + ((af && af.splashR) || 0),   /* v8.2 词条「扩散」加半径 */""", '词条溅射')

# ⑤ 面板：显示词条 + Lv3 精通分支选择
# 在 sel.innerHTML 前组织 affixHtml/specHtml：低于 Lv3 仅显示提示，满 Lv3 未选给两个 data-spec 按钮，已选显示对应效果；光环塔不显示分支。
# 保留原 res/upLine/sysTxt 内容，并把两段变量追加到原 dmgBox/buffTxt 之间；这一段是待写入 HTML 的 JS 字符串，不在字符串内加注释。
rep("""  sel.innerHTML = '<div class="t">⏸ ' + d.icon + ' ' + d.name + ' Lv' + t.lv + '</div>' + res + upLine + sysTxt""",
"""  /* ===== v8.2 面板新增：随机词条 + 精通分支（互斥，Lv3 解锁）===== */
  var affixHtml = t.affix
    ? ('<div class="ce" style="margin:3px 0 0;padding:3px 7px;border-radius:8px;background:rgba(185,140,255,.12);'
       + 'border:1px solid rgba(185,140,255,.35)">✨ 词条：<b style="color:#c9a4ff">' + t.affix.name + '</b>（' + t.affix.desc + '）</div>')
    : '';
  var specHtml = '';
  if (!d.aura){
    if (t.lv < 3){
      specHtml = '<div class="ce" style="margin:3px 0 0;color:#7d8ba3">🔀 精通分支：升到 Lv3 解锁（伤害 / 攻速 二选一，互斥）</div>';
    } else if (!t.spec){
      specHtml = '<div class="ce" style="margin:3px 0 0;color:#ffd76a">🔀 选择精通分支（<b>互斥</b>，选定不可改）</div>'
        + '<div class="row" style="margin-top:4px">'
        + '<button data-spec="dmg" style="padding:8px">🔥 强化弹头<br><span style="font-size:11px;color:#9fc4f0">伤害 +40%</span></button>'
        + '<button data-spec="rate" style="padding:8px">⚡ 超载循环<br><span style="font-size:11px;color:#9fc4f0">攻速 +35%</span></button>'
        + '</div>';
    } else {
      specHtml = '<div class="ce" style="margin:3px 0 0;color:#8ff0ff">🔀 精通：' +
        (t.spec === 'dmg' ? '🔥 强化弹头（伤害 +40%）' : '⚡ 超载循环（攻速 +35%）') + '</div>';
    }
  }
  sel._px = px; sel._py = py;
  sel.innerHTML = '<div class="t">⏸ ' + d.icon + ' ' + d.name + ' Lv' + t.lv + '</div>' + res + upLine + sysTxt""", '面板词条与精通')

rep("""    + dmgBox
    + buffTxt""",
"""    + dmgBox
    + affixHtml
    + specHtml
    + buffTxt""", '面板插入词条/精通块')

# ⑥ 精通分支点击处理
# 在旧退款分支前插入 dataset.spec 的点击分支：只允许 Lv3 且未选过的塔写入一次 spec，随后重算/刷 HUD/特效并重开面板；
# 不扣金币、不改其它塔，目标锁定 dmg 或 rate；如果锚点错误会令选择按钮不生效或被错误归入退款。
rep("""  } else if (b.dataset.refund){""",
"""  } else if (b.dataset.spec){
    /* v8.2：Lv3 起选精通分支（互斥） */
    var t5 = sel._tower;
    if (t5 && t5.lv >= 3 && !t5.spec){
      t5.spec = b.dataset.spec;
      recalcResonance(); updateHud(); SFX.upgrade();
      addFloat(cx(t5.c), cy(t5.r) - CELL * 0.4,
        (t5.spec === 'dmg' ? '精通：伤害 +40%' : '精通：攻速 +35%'), '#ffd76a');
      showTip('精通分支已选定（互斥，不可更改）');
      openTower(t5, sel._px || 30, sel._py || 30);
    }
  } else if (b.dataset.refund){""", '精通点击处理')
io.open(p,'w',encoding='utf-8').write(s)
print('--- v8.2a 词条+专精补丁完成 ---')
