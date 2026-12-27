#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v7.5 质量修复：修复无人机满血转护盾 + 护盾抵挡 + 体系加成缓存（去 O(n²)）+ elemAt 缓存
# 目标来自第一个参数或默认的旧手机端 game.html；这是接在 v7.4 卡池/体系之后的单文件历史补丁。
# 先以 UTF-8 读入内存 s：通用字段替换只要求至少命中一次并全量替换，其余 sub 要求恰好一次，末尾才写回。
# 补丁涉及每波经济资源（修复/护盾）和每帧性能缓存，失败时未落盘，改错则可能出现白盾或加成过期。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v7.5 质量修复（接在 v7.4 卡池/体系之后）——修复无人机满血时也能转成护盾、护盾先于基地血量抵挡漏怪伤害、HUD 显示护盾值、体系加成与 elemAt 结果加缓存以消除每帧重复遍历/分配。
# 改了什么（10 次硬 sub() + 2 次按计数的 s.replace）：
#   ① BUFFS 字段：把 `costCut:0, interest:0, regen:0, bossDmg:0, pierceAdd:0, slowAdd:0,` 全量替换为在末尾追加 `shieldHP:0,`（s.count(old_b) 要求 ≥1，不验证恰好两处；初始定义与开局重置两处的缩进/前缀正好都含这一行）；
#   ② 修复无人机（startWave 每波开始）：外层条件改为 if (BUFFS.regen > 0)：hp < MAXHP 时照旧回血+飘字；否则（满血）BUFFS.shieldHP = (BUFFS.shieldHP || 0) + BUFFS.regen 并飘「满血 → 护盾 +N」；分支后统一 updateHud()；
#   ③ 敌人到基地：先读 _sh = BUFFS.shieldHP || 0，若 >0 取 _used = Math.min(_sh, baseDmg)，shieldHP 减 _used、baseDmg 减 _used，飘「护盾 -N（剩 X）」；只有 baseDmg > 0 才扣基地血量 / flashHurt / SFX.hurt / 自爆兵 -2 飘字；随后照旧移除越线敌人、updateHud()、hp<=0 触发 gameOver()；
#   ④ HUD 护盾显示（4 次 sub）：updateHud 开头读 #shieldTxt，BUFFS.shieldHP > 0 时写入 '🛡' + shieldHP，否则清空；在 #hpbar 内追加 <span id="shieldTxt">（绝对定位 right:5px; top:-2px; 11px 蓝字发光）；#hpbar 的 CSS 加 position:relative 作为定位参照；修复无人机卡片 desc 文案由「每波开始回复 2 点基地血量」改为「每波开始回 2 血（满血时转成等量护盾）」；
#   ⑤ 体系加成缓存（2 次 sub）：把 p_n_upgrade 的 sysBonus（每次调用遍历全场塔 sysLevel → O(塔数²)）替换为 sysCache = { solo:0, group:0, ctrl:0, support:0 }、refreshSysCache()（遍历 towers 一次按 d.sys 累加 lv，套 SYS_TIER 阈值写入 sysCache）与只读缓存的 sysBonus(sys) { return sysCache[sys] || 0; }；
#      并在 recalcResonance() 单行末尾追加 refreshSysCache();（建塔/卖塔/升级/读档等会调用 recalcResonance 的路径都会刷新）；
#   ⑥ elemAt 缓存（2 次 sub）：新增 var elemCache = {}；elemAt 在 n>0 且非 1 级时先算 ck = elem + '#' + (lv || 1)，命中直接返回缓存对象；未命中才复制字段与累加 up* 成长，末尾把 o 存入 elemCache[ck]。
# 怎么使用（历史留档）：python3 p_p_quality.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / sys；目标需已包含 p_o_cards（regen 介入块旧文本与 BUFFS 字段列表）、p_n_upgrade（sysBonus 旧函数、elemAt 原实现、SYS_TIER）与 p_n_upgrade2 等前序补丁。
# 风险与副作用：sub 命中≠1 立即 exit(1) 且未写回；全部通过后 io.open(P, 'w') 覆盖目标（无备份、无幂等检查）。
#   读提示（仅按代码可见行为）：elemCache 的键是 elem + '#' + (lv || 1)，任何 ≥2 的等级都会新增一项，旧注释「8 座塔 × 6 级，最多 48 项」是设计估算而非硬上限；缓存返回的是共享对象，调用方不可原地修改其属性，否则会污染同元素同等级的所有塔。
#   体系缓存 sysCache 只在 recalcResonance（与后续补丁中开新局初始化）时刷新；如果直接改 towers 数组而不重算共鸣，加成会停留在旧值；读档/开局若未调用刷新，也会读到上一局缓存。
# 改版注意：#shieldTxt 的绝对定位依赖 #hpbar 的 position:relative；满血转护盾的时机是每波开始（startWave → 修复无人机分支），不是每帧；护盾只抵挡敌人走到终点时的基地扣血（含自爆兵 2 点、可部分抵消），不影响其它扣血路径。
import io, sys
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
hits = []
def sub(old, new, tag):
    # 替换内存 s 中唯一的旧片段 old 为 new，tag 是日志标签，无返回值。
    # 命中数不是 1 即 exit(1)，防止护盾/HUD/缓存钩子错插或重复；成功只改内存，写回由文件末尾统一完成。
    global s
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
    s = s.replace(old, new); hits.append(tag)

# ① BUFFS 加护盾字段（两处）
# 两处带 costCut/interest 的初始化都应加 shieldHP；直接 replace 全部命中，只要求至少一次，不验证恰好两次。
# 如果漏了重置处，新局可能沿用上局护盾；如果连初始定义也没接上，下面读 BUFFS.shieldHP 就没有基础字段。
old_b = "costCut:0, interest:0, regen:0, bossDmg:0, pierceAdd:0, slowAdd:0,"
new_b = "costCut:0, interest:0, regen:0, bossDmg:0, pierceAdd:0, slowAdd:0, shieldHP:0,"
c = s.count(old_b)
if c < 1: print('❌ BUFFS 字段未找到'); sys.exit(1)
s = s.replace(old_b, new_b); hits.append('BUFFS 护盾字段 ×%d' % c)

# ② 修复无人机：满血转护盾
# 旧卡效果只允许 hp<MAXHP 时回血；新条件 regen>0 覆盖满血：未满回血+飘字，已满则把数值累计到 shieldHP。
# 保留原回血上限夹紧，并在分支后 updateHud 更新护盾显示。每波只在开局 startWave 规则调用，不该改到每帧。
sub("""  if (BUFFS.regen > 0 && hp < MAXHP){                          // v7.4 修复无人机
    hp = Math.min(MAXHP, hp + BUFFS.regen);
    addFloat(W / 2, H * 0.5, '修复 +' + BUFFS.regen, '#7cf5c0');
  }""",
"""  if (BUFFS.regen > 0){                                       // v7.5 满血时转成护盾（永远有用，不再"看起来没用"）
    if (hp < MAXHP){
      hp = Math.min(MAXHP, hp + BUFFS.regen);
      addFloat(W / 2, H * 0.5, '修复 +' + BUFFS.regen, '#7cf5c0');
    } else {
      BUFFS.shieldHP = (BUFFS.shieldHP || 0) + BUFFS.regen;
      addFloat(W / 2, H * 0.5, '满血 → 护盾 +' + BUFFS.regen, '#8fe4ff');
    }
    updateHud();
  }""", '修复无人机满血转护盾')

# ③ 敌人到基地：护盾先挡（支持自爆兵 2 点，可部分抵挡）
# 在旧漏怪判定内部，先取 shieldHP 并最多吸收本次 baseDmg，更新剩余盾值，再把未抵消的伤害扣 hp。
# 只有还有伤害才闪红/播受击音；若护盾全挡，仍移除越线敌人并刷新 HUD/判负。用 min 才能正确吸收自爆兵 2 点及残盾。
sub("""    if (!tgt){
      var baseDmg = e.bomb ? 2 : 1;                // v5.5 自爆兵：突破防线扣 2 点基地血量
      hp -= baseDmg; flashHurt(); SFX.hurt();
      if (baseDmg > 1) addFloat(e.x, e.y, '-' + baseDmg, '#ff6a3a');
      enemies.splice(i, 1); updateHud();
      if (hp <= 0){ gameOver(); return; }""",
"""    if (!tgt){
      var baseDmg = e.bomb ? 2 : 1;                // v5.5 自爆兵：突破防线扣 2 点基地血量
      var _sh = BUFFS.shieldHP || 0;
      if (_sh > 0){                                // v7.5 护盾先抵挡（可部分抵挡）
        var _used = Math.min(_sh, baseDmg);
        BUFFS.shieldHP = _sh - _used;
        baseDmg -= _used;
        addFloat(e.x, e.y, '护盾 -' + _used + (BUFFS.shieldHP > 0 ? '（剩 ' + BUFFS.shieldHP + '）' : ''), '#8fe4ff');
      }
      if (baseDmg > 0){
        hp -= baseDmg; flashHurt(); SFX.hurt();
        if (baseDmg > 1) addFloat(e.x, e.y, '-' + baseDmg, '#ff6a3a');
      }
      enemies.splice(i, 1); updateHud();
      if (hp <= 0){ gameOver(); return; }""", '护盾抵挡')

# ④ HUD 显示护盾
# 在 updateHud 开头找可选 shieldTxt，仅盾>0 显示，然后走原金币更新；四段分别改逻辑、血条 DOM、CSS 定位与卡牌说明，
# 缺 DOM/CSS 不会引致报错（有 if），但玩家看不到盾值；修改提示文字属于原补丁范围，不是本轮修改。
sub("""function updateHud(){
  document.getElementById('gold').textContent = gold;""",
"""function updateHud(){
  var _shEl = document.getElementById('shieldTxt');
  if (_shEl) _shEl.textContent = (BUFFS && BUFFS.shieldHP > 0) ? ('🛡' + BUFFS.shieldHP) : '';
  document.getElementById('gold').textContent = gold;""", 'HUD 护盾值')
sub("""    <div id="hpbar"><div id="hpfill"></div></div>""",
"""    <div id="hpbar"><div id="hpfill"></div><span id="shieldTxt" style="position:absolute;right:5px;top:-2px;font-size:11px;color:#8fe4ff;font-weight:700;text-shadow:0 0 6px rgba(120,200,255,.8);"></span></div>""", 'HUD 护盾元素')
sub("""  #hpbar{flex:1;height:12px;border-radius:6px;background:rgba(30,20,30,.8);""",
"""  #hpbar{flex:1;position:relative;height:12px;border-radius:6px;background:rgba(30,20,30,.8);""", '血条定位')
sub("desc:'每波开始回复 2 点基地血量'", "desc:'每波开始回 2 血（满血时转成等量护盾）'", '卡片描述')

# ⑤ 性能：体系加成改缓存（原来每次开火都遍历全场塔 → O(塔数²)）
# 用 sysCache{solo,group,ctrl,support} 与 refreshSysCache() 取代 sysBonus 每调用重算：遍历一次塔，按每塔 d.sys 累计等级，
# 再套用 SYS_TIER 阈值存加成，sysBonus 纯读缓存。另把 refreshSysCache 挂在 recalcResonance 末尾，阵容变化后立即刷新；
# 若漏挂，新建/升级/拆除后仍有旧加成；若直接改 towers 不重算，缓存也会过期——这是原补丁的依赖边界。
sub("""function sysBonus(sys){
  var lv = sysLevel(sys), t = SYS_TIER[sys] || [], b = 0;
  for (var i = 0; i < t.length; i++) if (lv >= t[i].lv) b = t[i].bonus;
  return b;
}""",
"""/* v7.5 性能：体系加成缓存 —— 原来每次开火都遍历全场塔算等级（O(塔数²)），
   现在只在「棋盘变化」时刷新一次（recalcResonance 末尾 + 开新局），开火时直接读缓存 */
var sysCache = { solo:0, group:0, ctrl:0, support:0 };
function refreshSysCache(){
  var sum = { solo:0, group:0, ctrl:0, support:0 }, i, k;
  for (i = 0; i < towers.length; i++){
    var d = ELEMS[towers[i].elem];
    if (d && sum[d.sys] !== undefined) sum[d.sys] += (towers[i].lv || 1);
  }
  for (k in sum){
    var t = SYS_TIER[k] || [], b = 0;
    for (i = 0; i < t.length; i++) if (sum[k] >= t[i].lv) b = t[i].bonus;
    sysCache[k] = b;
  }
}
function sysBonus(sys){ return sysCache[sys] || 0; }""", '体系加成缓存')
sub("function recalcResonance(){ for (var i = 0; i < towers.length; i++) towers[i].res = resonanceOf(towers[i]); }",
    "function recalcResonance(){ for (var i = 0; i < towers.length; i++) towers[i].res = resonanceOf(towers[i]); refreshSysCache(); }", '刷新缓存钩子')

# ⑥ 性能：elemAt 结果缓存（每帧几十次对象分配 → 缓存到 8×6=48 项）
# 先按“元素#等级”生成 ck 并命中即返回旧对象，未命中才走原复制和逐字段加成；末尾将副本写入缓存。
# 一级直接返回原 ELEMS 对象（无 n 的早退），缓存键未归一化，其他级别/未知键走不同结果；不要把返回对象拿来原地改属性，
# 否则共享缓存会污染以后所有同等级塔。它并不让原攻速/金币等每塔可变状态进缓存。
sub("""function elemAt(elem, lv){
  var d = ELEMS[elem]; if (!d) return null;
  var n = Math.max(0, (lv || 1) - 1);
  if (!n) return d;
  var o = {}, k;""",
"""var elemCache = {};                                  // v7.5 缓存：8 座塔 × 6 级，最多 48 项，构造一次后重复使用
function elemAt(elem, lv){
  var d = ELEMS[elem]; if (!d) return null;
  var n = Math.max(0, (lv || 1) - 1);
  if (!n) return d;
  var ck = elem + '#' + (lv || 1);
  if (elemCache[ck]) return elemCache[ck];
  var o = {}, k;""", 'elemAt 缓存头')
sub("""  o.auraRate = (d.auraRate || 0) + n * (d.upAura || 0);
  return o;
}""",
"""  o.auraRate = (d.auraRate || 0) + n * (d.upAura || 0);
  elemCache[ck] = o;
  return o;
}""", 'elemAt 缓存写入')
io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_p_quality 完成，共 %d 项：' % len(hits))
for h in hits: print('   -', h)
