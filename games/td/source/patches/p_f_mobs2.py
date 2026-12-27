#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v5.5 怪物特性重做：医疗兵变成真奶妈 + 全怪特性文案进图鉴
# 目标路径取第一个参数，否则为写死的旧安卓单文件 game.html；是 v5.5 补丁组里承接怪物特性的历史存档。
# 先读整份 HTML，TR 逐条验证唯一再改内存 s，其余的 sub 同样唯一匹配；末尾才 UTF-8 写回，不备份。
# 这一版以医疗兵新光环、护罩文案和相关绘制为主，旧医疗兵逻辑的整块替换要求源码已包含前序补丁。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v5.5 怪物特性重做——把医疗兵从「只治已受伤的怪、几乎不触发」改成常驻回血光环 + 爆发治疗/护罩；同时把 11 种怪的特性与应对建议文案写进 ENEMIES（fx / tip），供图鉴直接读取。
# 改了什么（TR 表 11 条 + 1 次 import re as _re + 9 次 sub()）：
#   ① TR：对 normal / fast / armor / shield / boss / healer / splitter / spawn2 / bomber / elite / charger 逐一在旧 ENEMIES 行尾花括号前插入 fx 与 tip 字段；
#      生成新行的公式 newline = line[:-2] + ", " + extra + " }," 即砍掉旧行末尾的 ' },'、补 ', fx:…, tip:… },'；替换前要求旧行尾片段全文恰好出现 1 次；
#   ② bookMobTraits 开头优先 return [d.fx]（有 fx 就用），bookMobCounter 开头优先 return [d.tip]（缺失才走旧推导）；
#   ③ 医疗兵 healers 分支整块替换：新增常驻回血光环 healAuraT（每 0.6 秒给半径 2 格内 hp<maxhp 的其他怪回 maxhp 的 1.5%，并置 healGlow=0.35）与爆发治疗 healT（每 3.0 秒选半径内除自己外血量比例最低的怪：未满血回 15% 并画 addHealBeam / 飘字 / healFx=0.7 / healGlow=0.8；若最残的也已满血则给它 shieldBuffT=2.0 的 2 秒减伤护罩并飘「护罩」）；
#   ④ 新增 addHealBeam（0.45 秒浅绿光束）并在 hitEnemy 中加 shieldBuffT>0 时 dmg *= 0.80（医疗兵护罩减伤 20%）；
#      同组还把 spawnEnemy 的出生护盾写成 shieldT: d.boss ? 1.5 : 3.0、新增 healAuraT:0.6 / healGlow:0 / shieldBuffT:0，并把医疗兵初始 healT 由 4.0 改为 3.0；
#   ⑤ updateEnemies 在 shieldT 递减之后追加 healGlow 与 shieldBuffT 的按 dt 递减（夹到 0）；⑥ draw 给医疗兵加半径 CELL*2 的淡绿虚线治疗范围圈，并给 healGlow>0 的怪加淡绿描边（alpha = min(0.9, healGlow*1.6)）。
# 重要背景：本补丁锚点里的旧出生护盾文本是「shieldT: d.boss ? 1.5 : 3.0」「dmg *= 0.15 // 减伤 85%」，与 p_e_shield.py（v5.4）写入的 1.2/2.2 与 0.25（减伤 75%）不同，说明两者之间还有一次未单独留档的护盾数值调整；
#   不要把本文件前面旧片段字符串里的数值当成当时实际生效值，以被替换的目标 HTML 为准。
# 【2026-12-27 注】原文说 TR「第一遍逐条只校验，第二次才逐条替换」，但按代码实际是同一个 for 循环内逐条「先 count 校验、随即 replace」；
#   若中途某条不唯一会 exit(1)，此时前面几条已在内存改动但还没有写回磁盘（写回只在文件末尾一次），所以磁盘上的目标仍保持原样。
# 怎么使用（历史留档）：python3 p_f_mobs2.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / sys（另有一行未使用的 import re as _re）；要求目标已按历史顺序应用过 p_c_mobs、p_e_shield 及中间护盾调整等前序补丁。
# 风险与副作用：TR 或 sub 任一处命中≠1 打印并 exit(1)、尚未写回；全部成功后 io.open(P, 'w') 覆盖目标（无备份、无幂等检查、文本模式写出）。
# 改版注意：医疗兵光环/爆发冷却 healAuraT(0.6)、healT(3.0)、1.5% / 15% / 2 秒护罩、shieldBuffT 减伤 0.80 相互配套；shieldBuffT 也必须在 updateEnemies 递减、在 draw 之外不残留。fx/tip 只是图鉴文案，不影响战斗逻辑。
import io, sys
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
def sub(old, new, tag):
    # 替换一处唯一的旧片段，无返回值；tag 是失败时日志定位。
    # 命中不是 1 就打印并 exit(1)，此时 s 的先前替换尚未写盘；命中则修改全局 s。
    global s
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
    s = s.replace(old, new); print('  [OK]', tag)

# ── ① 每种怪补上 fx（特性）与 tip（应对建议），图鉴直接读 ──
# TR 中每行用稳定的独有字段尾巴定位 ENEMIES 条目，替换为去掉原尾花括号、追加 fx/tip 的新行。
# 第一遍逐条只校验，第二次才逐条替换；任一条不唯一会在首次替换前退出。文案只供图鉴展示，不是战斗逻辑。
TR = [
 ("normal",  "color:'#7ea8d8', r:11 },",
  "fx:'普通单位，没有特殊能力，胜在数量', tip:'任意元素塔都能处理'"),
 ("fast",    "color:'#7cf5c0', r:9 },",
  "fx:'移动极快，血量很低', tip:'冰霜塔减速 / 雷电塔链式一次清一片'"),
 ("armor",   "r:13, armor:0.35 },",
  "fx:'护甲减伤 35%，走得慢但非常耐打', tip:'物理塔穿甲 / 电磁炮无视护甲'"),
 ("shield",  "r:12, immuneSlow:true },",
  "fx:'免疫减速，冰霜塔对它完全无效', tip:'别只堆冰霜，改用火/雷/物理硬输出'"),
 ("boss",    "r:18, boss:true, armor:0.2 },",
  "fx:'超高血量 + 20% 减伤，每 10 波登场；会【狂暴】提速、【召唤】步兵、【沉默】最近的 2 座塔', tip:'别把主力塔堆在它旁边（会被沉默）；全屏冻结 + 集火'"),
 ("healer",  "color:'#2fd66b', r:11, heal:true },",
  "fx:'奶妈：半径 2 格内友军持续回血，每 3 秒再给最残血的友军回一大口（满血则套减伤护罩）', tip:'必须优先集火！它不死，这波怪就打不死'"),
 ("splitter","color:'#a35cff', r:13, split:true },",
  "fx:'被击杀时裂成 2 只快速幼体继续前进', tip:'留溅射（热震/扩散）火力收尾，别让它在你后方爆开'"),
 ("spawn2",  "color:'#c98cff', r:8,  spawnOnly:true },",
  "fx:'分裂虫爆开的残片，血量低但速度很快', tip:'溅射或链式一次带走一片'"),
 ("bomber",  "color:'#ff7a2f', r:11, bomb:true },",
  "fx:'走过路径 70% 后进入冲刺（速度 ×2.2），抵达基地直接扣 2 点血', tip:'必须在中前段拦下，别放它过半程'"),
 ("elite",   "r:15, aura:true, dblGold:true },",
  "fx:'指挥光环：半径 2.5 格内友军 +30% 速度；击杀掉落双倍金币', tip:'优先点掉它，光环一散整波都会慢下来'"),
 ("charger", "color:'#9aa7b8', r:15, armor:0.5, charge:true }",
  "fx:'50% 护甲；每 5 秒冲锋 1.5 秒（冲锋期间提速 80% 且免疫减速）', tip:'物理塔穿甲；趁它冲锋结束的间隙集火'"),
]
import re as _re
for key, line, extra in TR:
    if s.count(line) != 1:
        print('❌ [ENEMIES %s] 命中 %d 次，未写入' % (key, s.count(line))); sys.exit(1)
    newline = line[:-2] + ", " + extra + " },"
    s = s.replace(line, newline)
print('  [OK] 11 种怪特性/应对文案已写入 ENEMIES')

# ── ② 图鉴优先读 fx / tip（字段缺失时回退到旧推导）──
sub("""function bookMobTraits(d){
  var t = [];""",
"""function bookMobTraits(d){
  if (d.fx) return [d.fx];                       // 数据里写了完整特性文案就优先用它
  var t = [];""", '图鉴特性优先 fx')
sub("""function bookMobCounter(d){
  var a = [];""",
"""function bookMobCounter(d){
  if (d.tip) return [d.tip];
  var a = [];""", '图鉴应对优先 tip')

# ── ③ 医疗兵重做：常驻回血光环 + 爆发治疗/护罩（原来是「只治已受伤的怪」，实战几乎不触发）──
# 同一个 updateMobSkills 内替换 healers 分支：常驻光环每 0.6 秒治疗 1.5% 最大生命，爆发治疗每 3 秒判定一次；
# 爆发优先选半径 2 格内除自己外生命比例最低者，未满血回 15%；连它也已满血才给这个目标套 2 秒减伤护罩。
# 修改了全局计时与每次 dt 的节拍，计时递减和多字段初始化必须同时应用；不要直接每帧加血导致倍速下失真。
sub("""  if (healers.length){
    var hr = CELL * 2, hr2 = hr * hr;
    for (i = 0; i < healers.length; i++){
      var h = healers[i];
      if (h.hp <= 0) continue;
      h.healT -= dt;
      if (h.healT > 0) continue;
      h.healT = 4.0;
      var healed = 0;
      for (var j = 0; j < n; j++){
        var o = enemies[j];
        if (o === h || o.hp <= 0 || o.hp >= o.maxhp) continue;
        var ox = o.x - h.x, oy = o.y - h.y;
        if (ox * ox + oy * oy > hr2) continue;
        var amt = o.maxhp * 0.08;                 // 各自的最大血量 8%，不超上限
        o.hp = Math.min(o.maxhp, o.hp + amt);
        addBeam(h.x, h.y, o.x, o.y, 'rgba(140,255,180,.9)');   // 浅绿细线
        addFloat(o.x, o.y - o.r - 6, '+' + Math.round(amt), '#8cffb4');
        healed++;
      }
      if (healed > 0) h.healFx = 0.5;
    }
  }""",
"""  if (healers.length){
    var hr = CELL * 2, hr2 = hr * hr;
    for (i = 0; i < healers.length; i++){
      var h = healers[i];
      if (h.hp <= 0) continue;
      /* ① 常驻回血光环：半径内友军持续小量回血（每 0.6 秒 1.5% 最大血）—— 肉眼可见
         ② 爆发治疗：每 3 秒给「血量百分比最低」的友军回 15%；若它满血则改套 2 秒减伤护罩 */
      h.healAuraT = (h.healAuraT || 0) - dt;
      var auraTick = false;
      if (h.healAuraT <= 0){ h.healAuraT = 0.6; auraTick = true; }
      h.healT -= dt;
      var burst = false;
      if (h.healT <= 0){ h.healT = 3.0; burst = true; }
      if (!auraTick && !burst) continue;
      var worst = null, worstPct = 2;
      for (var j = 0; j < n; j++){
        var o = enemies[j];
        if (o === h || o.hp <= 0) continue;
        var ox = o.x - h.x, oy = o.y - h.y;
        if (ox * ox + oy * oy > hr2) continue;
        if (auraTick && o.hp < o.maxhp){                       // 持续回血
          o.hp = Math.min(o.maxhp, o.hp + o.maxhp * 0.015);
          o.healGlow = 0.35;
        }
        var pct = o.hp / o.maxhp;
        if (pct < worstPct){ worstPct = pct; worst = o; }
      }
      if (burst && worst){
        if (worst.hp < worst.maxhp){                           // 爆发治疗
          var amt = worst.maxhp * 0.15;
          worst.hp = Math.min(worst.maxhp, worst.hp + amt);
          addHealBeam(h.x, h.y, worst.x, worst.y);
          addFloat(worst.x, worst.y - worst.r - 8, '+' + Math.round(amt), '#8cffb4');
          h.healFx = 0.7; worst.healGlow = 0.8;
        } else {                                               // 全员满血：给最前面的友军套护罩
          worst.shieldBuffT = 2.0;
          addHealBeam(h.x, h.y, worst.x, worst.y);
          addFloat(worst.x, worst.y - worst.r - 8, '护罩', '#8cffb4');
          h.healFx = 0.5; worst.healGlow = 0.8;
        }
      }
    }
  }""", '医疗兵重做')

# ── ④ 治疗光束（寿命更长，看得见）＋ 护罩减伤 ──
# addHealBeam 只追加淡绿 0.45 秒光束，原 addBeam 不变；hitEnemy 在已有的护罩判定后加 0.80 乘区。
# 后续数字是这版补丁接上的出生护盾设置（BOSS 1.5 秒/普通 3.0 秒，受盾只吃 15% 伤害），不要拿本文件前面
# 的旧版文本字符串当当前生效值；补丁按历史顺序串联，改错锚点会让 shieldT 或 buffT 永不递减。
sub("function addBeam(x1, y1, x2, y2, color){ beams.push({ x1:x1, y1:y1, x2:x2, y2:y2, color:color, life:0.13, max:0.13 }); }",
    "function addBeam(x1, y1, x2, y2, color){ beams.push({ x1:x1, y1:y1, x2:x2, y2:y2, color:color, life:0.13, max:0.13 }); }\n"
    "function addHealBeam(x1, y1, x2, y2){ beams.push({ x1:x1, y1:y1, x2:x2, y2:y2, color:'rgba(140,255,180,.95)', life:0.45, max:0.45 }); }", '治疗光束')
sub("  if (e.shieldT > 0) dmg *= 0.15;             // 出生护盾：减伤 85%",
    "  if (e.shieldT > 0) dmg *= 0.15;             // 出生护盾：减伤 85%\n"
    "  if (e.shieldBuffT > 0) dmg *= 0.80;         // 医疗兵护罩：减伤 20%", '护罩减伤')
sub("    shieldT: d.boss ? 1.5 : 3.0,   // 出生护盾：刚落地 3 秒内受伤仅 15%，逼它走出起点区（治「被压在出生点打」）",
    "    shieldT: d.boss ? 1.5 : 3.0,   // 出生护盾：刚落地 3 秒内受伤仅 15%，逼它走出起点区（治「被压在出生点打」）\n"
    "    healAuraT: 0.6, healGlow: 0, shieldBuffT: 0,   // 医疗兵光环计时 / 被治疗的绿光标记 / 护罩计时", '医疗兵新字段')
sub("    heal: !!d.heal, healT: d.heal ? 4.0 : 0,                    // 医疗兵：治疗冷却（秒，每 4 秒一次）",
    "    heal: !!d.heal, healT: d.heal ? 3.0 : 0,                    // 医疗兵：爆发治疗冷却（每 3 秒一次）", '治疗冷却 3 秒')

# ── ⑤ 计时递减 ──
# 在原有 hitFlash/shieldT 计时处续加被治疗绿光与护罩的倒计时，均按 dt 并夹底到 0，防止负值延长视觉/减伤。
sub("    if (e.shieldT > 0){ e.shieldT -= dt; if (e.shieldT < 0) e.shieldT = 0; }",
    "    if (e.shieldT > 0){ e.shieldT -= dt; if (e.shieldT < 0) e.shieldT = 0; }\n"
    "    if (e.healGlow > 0){ e.healGlow -= dt; if (e.healGlow < 0) e.healGlow = 0; }\n"
    "    if (e.shieldBuffT > 0){ e.shieldBuffT -= dt; if (e.shieldBuffT < 0) e.shieldBuffT = 0; }", '计时递减')

# ── ⑥ 视觉：治疗范围虚线圈 + 被治疗者的绿光描边 ──
# 仅扩展医疗兵绘制：用 save/restore 限定虚线设置，画半径 2 格的治疗范围；被治疗者的绿边强度由 healGlow 衰减决定；
# 最后的旧绿色十字保留。不能覆盖或挪走其它新怪标记的判断。
sub("""    if (e.heal){                                   // 医疗兵：绿色十字""",
"""    if (e.heal){                                   // 医疗兵：治疗范围（淡绿虚线圈）
      ctx.save();
      ctx.setLineDash([CELL * 0.12, CELL * 0.14]);
      ctx.strokeStyle = 'rgba(120,255,170,.26)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(e.x, e.y, CELL * 2, 0, 6.3); ctx.stroke();
      ctx.restore();
    }
    if (e.healGlow > 0){                           // 刚被治疗：淡绿描边
      ctx.strokeStyle = 'rgba(140,255,180,' + Math.min(0.9, e.healGlow * 1.6) + ')';
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(e.x, e.y, e.r + 2.5, 0, 6.3); ctx.stroke();
    }
    if (e.heal){                                   // 医疗兵：绿色十字""", '治疗视觉')
io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_f_mobs2 完成')
