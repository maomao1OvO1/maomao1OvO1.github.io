#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v5.2 索敌逻辑：优先离基地最近，其次血量最低
# 运行方式：python3 p_a6_target.py [旧版 html 副本]；不传参时读取写死的旧手机端 game.html。
# 该脚本把索敌评分从“航点序号减塔距离”改为“已走累计路程减当前血量”，同时给召唤怪补齐累计路程。
# 仅演示对旧单文件的纯文本替换，不自动构建或回写当前仓库；修改、调用前都应备份到仓库外。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v5.2 索敌与路径进度补丁——让塔优先打离基地最近的怪，其次打残血怪；给中途召唤的敌人补齐已走路程。
# 改了什么（5 次 sub()，每次要求旧片段唯一命中）：
#   ① 敌人生成对象字面量里加 done: 0（「已走路径距离」，单位：路径像素）；② 移动分支到达航点时累加 dist、未到达时累加本帧 step；
#   ③ 索敌评分 prog 由「e.wp * 10000 - 塔到怪的直线距离」改为「(e.done || 0) * 1e6 - e.hp」（1e6 让路程差压过血量差，血量作次序）；
#   ④ 在 spawnEnemyAt 前新增 pathLenToWp(i) 累加前 i 个航点之间的直线距离；⑤ 召唤怪设好 e.wp 后补 e.done = pathLenToWp(e.wp)。
# 怎么使用（历史留档）：python3 p_a6_target.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。只是历史留档，不要对当前 src/ 或当前 game.html 运行。
# 依赖：Python 3 标准库 io / sys；纯文本替换，不执行 JS。
# 风险与副作用：sub(old, new, tag, expect=1) 检查命中数等于 expect（本文件只用默认 1），不等则打印后 exit(1) 且未写回；
#   全部成功后末尾 io.open(P, 'w') 覆盖目标（无备份、无幂等检查、文本模式写出）。
# 改版注意：e.done 字段、pathLenToWp 与 1e6 系数要和移动/索敌代码配套；锚点来自旧快照，不应为了匹配新源码改 OLD/NEW。
import io, sys
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
def sub(old, new, tag, expect=1):
    # 在内存中的整份 HTML 里替换一处片段，无返回值。
    # old/new 为精确片段，tag 用于日志，expect 是允许的命中数（本文件只用默认的 1）。
    # 不相等时打印实际数和期望数后 exit(1)，此时尚未写回；相等则原地修改全局 s。
    global s
    n = s.count(old)
    if n != expect:
        print('❌ [%s] 命中 %d 次（期望 %d）' % (tag, n, expect)); sys.exit(1)
    s = s.replace(old, new); print('  [OK]', tag)

# ① 敌人新增「已走路径距离」字段
# 在生成对象字面量里补 done 初值；没有这个字段后续移动与索敌仍会经过 (e.done || 0) 兜底，但排序会失真。
sub("""    wp: 0, x: p0.x + (Math.random()-0.5)*CELL*0.9, y: p0.y + (Math.random()-0.5)*CELL*0.4,""",
    """    wp: 0, done: 0, x: p0.x + (Math.random()-0.5)*CELL*0.9, y: p0.y + (Math.random()-0.5)*CELL*0.4,""", 'spawnEnemy 加 done 字段')

# ② 移动时累计已走路程
# 到达当前航点时累计剩余实际距离，未到达时累计本帧步长；两分支都要更新，否则到拐点的路程会漏计。
# 用累加而不是重新按坐标估算，是因为减速与帧步长变化不应改变怪的路径进度。
sub("""    var step = e.speed * e.slowF * dt;
    if (dist <= step){ e.x = tgt.x; e.y = tgt.y; e.wp++; }
    else { e.x += dx / dist * step; e.y += dy / dist * step; e.dir = Math.atan2(dy, dx); }""",
    """    var step = e.speed * e.slowF * dt;
    if (dist <= step){ e.done = (e.done || 0) + dist; e.x = tgt.x; e.y = tgt.y; e.wp++; }
    else { e.done = (e.done || 0) + step; e.x += dx / dist * step; e.y += dy / dist * step; e.dir = Math.atan2(dy, dx); }""", 'updateEnemies 累计路程')

# ③ 索敌：离基地近优先，其次血量低
# 先最大化 done（漏掉越危险），同路程以更小 hp 获胜。乘 1e6 把路程做成主序，血量做次序；
# 只替换这个旧评分块，别误改其他地方同名 prog 局部变量。
sub("""      var prog = e.wp * 10000 - Math.hypot(cx(t.c) - e.x, cy(t.r) - e.y);
      if (prog > bestProg){ bestProg = prog; best = e; }""",
    """      /* 索敌优先级：
         ① 先打「离基地最近」的（累计已走路程 done 越大 = 离终点越近，漏掉最危险）
         ② 路程相同时打「血量最低」的（补刀优先，防止残血怪溜过去）
         done 乘 1e6 保证路程差严格压过血量差（血量最多约 1200） */
      var prog = (e.done || 0) * 1e6 - e.hp;
      if (prog > bestProg){ bestProg = prog; best = e; }""", '索敌主逻辑')

# ④ 中途召唤出来的敌人补齐路径进度（否则会被当成「刚出生」排到最后）
# 在 spawnEnemyAt 定义前插入 pathLenToWp，并在它设好 e.wp 后写 e.done，使 Boss 召唤的怪与 Boss 同进度。
# 函数遍历航点像素坐标并累加直线路程，边界用 WAYPOINTS.length - 1；路径坐标缺失时跳过该段。
sub("""var pendingSpawn = [];
function spawnEnemyAt(type, x, y, wp){""",
    """var pendingSpawn = [];
/* 第 i 个航点之前的累计路程（像素）：给中途生成的召唤物补齐路径进度 */
function pathLenToWp(i){
  var s = 0;
  for (var k = 0; k < i && k < WAYPOINTS.length - 1; k++){
    var a = waypointPx(k), b = waypointPx(k + 1);
    if (a && b) s += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return s;
}
function spawnEnemyAt(type, x, y, wp){""", 'pathLenToWp 工具函数')

sub("""  e.wp = Math.max(0, Math.min(lastWp, wp || 0));     // 跟随 BOSS 的路径进度，避免倒着走
  e.spawnT = 0.36;""",
    """  e.wp = Math.max(0, Math.min(lastWp, wp || 0));     // 跟随 BOSS 的路径进度，避免倒着走
  e.done = pathLenToWp(e.wp);                        // 索敌排序用：与 BOSS 进度一致
  e.spawnT = 0.36;""", '召唤物补齐 done')

io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_a6_target 完成 →', P)
