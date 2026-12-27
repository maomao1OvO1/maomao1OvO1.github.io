#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v6.0 无尽模式后期平衡：造价随波次递增 + 回血削弱 + 单波怪数封顶（超出转强度）
# 目标取第一个参数，否则为写死的旧手机端 game.html；仅对旧版单文件字符串生效，不改当前源码。
# UTF-8 整读后由 sub 逐段精确唯一匹配并写入内存 s，全部成功后写回；任一处缺失/重复就退出且尚未落盘。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v6.0 无尽模式后期平衡——① 塔的造价斜率随波次递增（每多建一座塔更贵，后期堆塔不再划算）；② 回血削弱（不再每波回 2 血，上限与成长都调低）；③ 单波怪物总数封顶 120，超出的数量换成「单只更硬」的血量补偿。
# 改了什么（5 次 sub()，每次旧片段必须恰好命中 1 次）：
#   ① towerCost(elem)：旧版固定斜率 towers.length * 0.040，改为 slope = 0.040 + Math.min(0.060, Math.max(0, wave - 1) * 0.0021)（每波 +0.21 个百分点，增幅最多 +0.060，约第 30 波封顶；4% → 最高 10%），仍 Math.round 后返回；
#   ② 无尽回血块：血上限 capHP 由 20 + floor(wave / 5) * 5 封顶 60 改为 20 + floor(wave / 10) * 5 封顶 50（每 10 波 +5）；回血条件加上 wave % 5 === 0（每 5 波才回 2 血）；
#   ③ 在 startWave 前新增 MAX_WAVE_MOBS = 120、packMul = 1 与 packFactor(list)：统计总怪数 total，不超 120 返回 1；否则 k = 120 / total，把每类数量改为 max(1, floor(n * k))（每类保底 1 只，BOSS 不会消失），返回 total / max(1, newTotal) 作为血量补偿；
#      startWave() 里 spawnQueue = waveComp(wave) 之后写 packMul = packFactor(spawnQueue)（只对本波生效）；
#   ④ 波次血量公式行末尾乘 * (packMul || 1)（mul 变为 (1 + (wave - 1) * 0.27 + late * late * 0.026) * lvDiff * (packMul || 1)，原公式数字不动）；
#   ⑤ updateWaveInfo() 在 var comp = waveComp(wave + 1), parts = [], isBoss = false; 之后调用 packFactor(comp) 并忽略返回值：只改这份预告副本的数据，让「下一波」名单显示封顶后的数量，不污染本波 packMul。
# 怎么使用（历史留档）：python3 p_k_endless.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / sys；目标需已包含 p_a2（updateWaveInfo 旧片段）、p_a11（无尽回血块旧文本）、p_a9 之后的造价公式版本（旧锚点是 towers.length * 0.040，不是更早的 0.055）等前序补丁。
# 风险与副作用：sub 命中≠1 则打印并 exit(1)，此前只改内存未写回；5 处全通过后 io.open(P, 'w') 覆盖目标（无备份、无幂等检查）。
# 改版注意：packFactor 会原地修改传入数组每项的 n，因此必须传真实队列（startWave 的 spawnQueue）或副本（updateWaveInfo 的 comp）；血量补偿只由 startWave 写入全局 packMul，别把预告算出的倍率写回；
#   0.040 / 0.0021 / 0.060 / 120 / wave % 5 等数字与无尽难度、奖励节奏配套，改当前版本请编辑 src/ 源文件并重跑塔防测试。
import io, sys
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
def sub(old, new, tag):
    # 在当前内存 s 中把唯一片段 old 替换为 new，tag 用于日志定位，无返回值。
    # 必须恰好命中一次；否则打印并 exit(1)，防止错误改动普通/无尽共用函数或只接入半套平衡。
    global s
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
    s = s.replace(old, new); print('  [OK]', tag)

# ① 造价斜率随波次递增（4% → 最高 10%）：后期钱有去处，堆塔不再划算
# 替换旧 towerCost 的固定斜率：每座已建塔的价格斜率随 wave 上升，增幅在 0.060 封顶，保留 Math.round。
# 返回值是这座塔此刻的购买价，不扣金币；调用方读档重置塔等也受价格公式影响，不能把倍率改成对基价硬编码。
sub("""function towerCost(elem){
  var base = ELEMS[elem].cost;
  return Math.round(base * (1 + towers.length * 0.040));
}""",
"""function towerCost(elem){
  var base = ELEMS[elem].cost;
  /* 每多建一座贵一点，且斜率随波次提高（4% → 最高 10%，第 30 波封顶）：
     后期钱多也堆不出塔海，只能去升级 / 精选位置 / 凑共鸣 */
  var slope = 0.040 + Math.min(0.060, Math.max(0, wave - 1) * 0.0021);
  return Math.round(base * (1 + towers.length * slope));
}""", '造价斜率递增')

# ② 回血削弱：每 5 波才回 2 血、血上限每 10 波 +5（上限 50）
# 在无尽每波收束分支把上限成长从每 5 波 +5/上限 60 改为每 10 波 +5/上限 50，加血从每波改为 wave%5==0。
# 回血仍只在未满血时发生；如果错改条件的归属，可能影响普通关回血或令无尽仍然无限续命。
sub("""      /* 无尽模式：基地血量随波次成长（每 5 波 +5，上限 60）并每波回 2 血
         —— 否则后期怪海一起压到终点，一波就能把 20 血掏空 */
      if (endless){
        var capHP = 20 + Math.floor(wave / 5) * 5;
        if (capHP > 60) capHP = 60;
        if (capHP > MAXHP) MAXHP = capHP;
        if (hp < MAXHP){
          hp = Math.min(MAXHP, hp + 2);
          addFloat(W / 2, H * 0.52, '基地修复 +2（上限 ' + MAXHP + '）', '#7cf5c0');
        }
      }""",
"""      /* 无尽模式：血上限每 10 波 +5（上限 50），且**每 5 波才回 2 血**
         —— 原来是每波回 2 血，导致后期血量长期满格、完全没有压力 */
      if (endless){
        var capHP = 20 + Math.floor(wave / 10) * 5;
        if (capHP > 50) capHP = 50;
        if (capHP > MAXHP) MAXHP = capHP;
        if (wave % 5 === 0 && hp < MAXHP){
          hp = Math.min(MAXHP, hp + 2);
          addFloat(W / 2, H * 0.52, '基地修复 +2（上限 ' + MAXHP + '）', '#7cf5c0');
        }
      }""", '回血削弱')

# ③ 单波怪数封顶：超出部分转成「单只更强」
# 在 startWave 前新增 MAX_WAVE_MOBS=120、packMul=1、packFactor(list)。packFactor 统计并修改传入列表的各类 n：
# 按比例向下取整，每类保底 1 只防止 BOSS 丢；返回原总数/压缩后总数给血量乘区，不改全局 packMul。
# startWave 在产生队列后记录本波 packMul，换行位置决定封顶只对本波生效，不能改成每次都复用第一个快照。
sub("""var curGroup = null;
function startWave(){
  spawnQueue = waveComp(wave);""",
"""var curGroup = null;
var MAX_WAVE_MOBS = 120;      // 单波怪物数量上限（超出部分转成强度，避免后期「排队磨时间」）
var packMul = 1;              // 本波的血量补偿系数（由 waveComp 的封顶逻辑算出）
/* 把超出上限的数量按比例压缩，返回「强度补偿系数」（怪少了但更硬） */
function packFactor(list){
  var total = 0, i;
  for (i = 0; i < list.length; i++) total += list[i].n;
  if (total <= MAX_WAVE_MOBS) return 1;
  var k = MAX_WAVE_MOBS / total;
  var newTotal = 0;
  for (i = 0; i < list.length; i++){
    list[i].n = Math.max(1, Math.floor(list[i].n * k));   // 每类至少 1 只（BOSS 不会消失）
    newTotal += list[i].n;
  }
  return total / Math.max(1, newTotal);
}
function startWave(){
  spawnQueue = waveComp(wave);
  packMul = packFactor(spawnQueue);            // 本波：数量封顶 + 血量补偿""", '单波封顶函数')

# ④ 血量补偿生效
# 在原波次/关卡血量公式末尾乘 (packMul||1)，让数量减少换来单只更硬；锚点是旧公式唯一一行，公式数值未变。
sub("""  var mul = (1 + (wave - 1) * 0.27 + late * late * 0.026) * lvDiff;""",
"""  var mul = (1 + (wave - 1) * 0.27 + late * late * 0.026) * lvDiff * (packMul || 1);""", '血量补偿生效')

# ⑤ 下一波预告也用封顶后的数量（副本计算，不污染本波 packMul）
# 紧接 updateWaveInfo 新建 comp 后调用 packFactor(comp)，它只改这个新数组的 n；忽略返回值，不覆盖本波 packMul。
sub("""  var comp = waveComp(wave + 1), parts = [], isBoss = false;""",
"""  var comp = waveComp(wave + 1), parts = [], isBoss = false;
  packFactor(comp);                            // 仅用于预告显示（在副本上算，不影响本波）""", '预告按封顶显示')
io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_k_endless 完成')
