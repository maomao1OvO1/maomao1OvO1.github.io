# -*- coding: utf-8 -*-
# v8.22 修毛毛报的两个 bug：
#   ① 双入口地图只有一条路有流动光点（流动能量带只画了 WAYPOINTS，漏了 WAYPOINTS2）
#   ② 冷启动首页缺战绩胶囊与提示行（初始化从没调用 renderHome，只有 hideAll 里调）
# 留档补充：p 为启动 cwd 下旧单页 game.html；UTF-8 读 s，rep 用 assert 精确计次后改内存，全部通过才统一写回。
# 三处都是绘制/初绘修复：双入口两条流动带与两个起点标记，以及启动收尾补 renderHome；不改路径或寻路逻辑。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.22 修复两个 bug——① 双入口地图只有一条路有流动光点（流动能量带动画画了 WAYPOINTS，漏了第二入口 WAYPOINTS2）；② 冷启动首页缺战绩胶囊与提示行（初始化从没调用 renderHome，只有 hideAll 里调，导致「直接进入游戏」与「选一关再返回」首页不同）。
# 改了什么（共 3 次 rep()，每次 assert 旧片段恰好命中 1 次）：
#   ① 整块替换流动能量带绘制：保留外层 ctx.save()、虚线 setLineDash([CELL*0.5, CELL*0.62])、lineDashOffset = -(gameT * CELL * 1.5) % (CELL * 1.12) 与 restore()；新增 _pathN = WAYPOINTS2 ? 2 : 1，对 _pn = 0.._pathN-1 取 _plist = (_pn === 1) ? WAYPOINTS2 : WAYPOINTS（不存在则 continue），遍历 _plist 用 waypointPx(wi, _pn) 取坐标（返回空则 continue），每条路先画 lineWidth 8 / rgba(120,220,255,.22) 的宽淡线，再画 lineWidth 2.4 / rgba(180,240,255,.7) 的窄亮线；
#   ② 起点/终点标记：保留终点 s1 = waypointPx(WAYPOINTS.length - 1) 只算一次（终点共用基地），起点改为循环 _sp = 0..(WAYPOINTS2 ? 2 : 1) 用 waypointPx(0, _sp) 取两条路各自的起点，画半径 CELL * 0.35 的半透明圆（rgba(120,200,255,.25)）；
#   ③ 启动 IIFE 末尾在 `applyLowFX(LOW_FX); syncSetBtns(); })();` 的 syncSetBtns(); 之后调用 renderHome();，让冷启动首页也渲染战绩胶囊（最高波次 / 无尽 / 已解锁 / 星数）与无尽存档提示行。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v822.py（脚本读写相对路径 p='game.html'）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含 p_d_render（v5.4 把流动能量带改成双层描边的旧文本）、p_i_home / p_v818c（renderHome 与首页结构）、p_a5（启动尾部的 applyLowFX / syncSetBtns 行）以及双入口地图相关补丁（WAYPOINTS2、waypointPx(i, pi) 第二参数、静态层两条路径）。p_v822 旧注释里没有提到路径逻辑本身有任何改动。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；3 处全通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。渲染改动只影响画面，不改路径、寻路、伤害或存档。
# 改版注意：WAYPOINTS2 不存在时 _pathN 为 1，行为与单入口一致；waypointPx 的第二个参数 pi 0/1 是入口下标；新增静态层绘制路径时也要像这里一样同时遍历两条路（静态层此前已支持两条，只有动画段漏了）；renderHome 依赖 #homeStats/#homeEndlessBtn/#homeDailyBtn/#homeHint 等 DOM（来自 v5.8/8.18c）。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 用 new 替换全局 s 中恰好 cnt 次出现的 old，label 仅日志，无返回值；assert 不满足不写回。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ① 流动能量带：两条路都画
# 整块替换流动能量带动画：_pathN 依 WAYPOINTS2 是否存在取 1/2，逐条用 waypointPx(wi,_pn) 取坐标并描两层线；
# 保持外层 save/虚线/restore，不按 WAYPOINTS 单路遍历；漏掉第二路时只是视觉缺光点，但显示与实际双入口不一致。
rep('''  // 流动能量带
  ctx.save();
  ctx.setLineDash([CELL*0.5, CELL*0.62]);
  ctx.lineDashOffset = -(gameT * CELL * 1.5) % (CELL * 1.12);
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(120,220,255,.22)';
  ctx.beginPath();
  for (var wi = 0; wi < WAYPOINTS.length; wi++){
    var wp2 = waypointPx(wi);
    if (wi === 0) ctx.moveTo(wp2.x, wp2.y); else ctx.lineTo(wp2.x, wp2.y);
  }
  ctx.stroke();
  ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(180,240,255,.7)';
  ctx.stroke();
  ctx.restore();''',
'''  /* 流动能量带
     v8.22 修 bug（毛毛报「两条路只有一条路会有点点」）：
     原来这里只遍历了 WAYPOINTS —— 双入口地图的第二条入口路完全没有流动光点，
     看起来像是「画了但没通电」。坐标函数 waypointPx(i, pi) 本来就支持 pi=1 走第二条，
     静态层的路径也是两条都画的，只有这段动画漏了。 */
  ctx.save();
  ctx.setLineDash([CELL*0.5, CELL*0.62]);
  ctx.lineDashOffset = -(gameT * CELL * 1.5) % (CELL * 1.12);
  var _pathN = WAYPOINTS2 ? 2 : 1;
  for (var _pn = 0; _pn < _pathN; _pn++){
    var _plist = (_pn === 1) ? WAYPOINTS2 : WAYPOINTS;
    if (!_plist) continue;
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(120,220,255,.22)';
    ctx.beginPath();
    for (var wi = 0; wi < _plist.length; wi++){
      var wp2 = waypointPx(wi, _pn);
      if (!wp2) continue;
      if (wi === 0) ctx.moveTo(wp2.x, wp2.y); else ctx.lineTo(wp2.x, wp2.y);
    }
    ctx.stroke();
    ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(180,240,255,.7)';
    ctx.stroke();
  }
  ctx.restore();''',
    '流动能量带支持双入口')

# 起点标记：两个入口都标（终点共用基地，保持一次）
# 替换旧起点圆圈代码：保留唯一终点 s1，改循环画 0/1 入口的起点圆；不要把终点一起放进两路循环导致重复。
rep('''  // 起点 / 终点
  var s0 = waypointPx(0), s1 = waypointPx(WAYPOINTS.length - 1);
  ctx.fillStyle = 'rgba(120,200,255,.25)'; ctx.beginPath(); ctx.arc(s0.x, s0.y, CELL*0.35, 0, 6.3); ctx.fill();''',
'''  // 起点 / 终点（v8.22：双入口地图有两个起点，都要标出来；终点共用基地所以只标一次）
  var s1 = waypointPx(WAYPOINTS.length - 1);
  for (var _sp = 0; _sp < (WAYPOINTS2 ? 2 : 1); _sp++){
    var s0 = waypointPx(0, _sp);
    if (!s0) continue;
    ctx.fillStyle = 'rgba(120,200,255,.25)'; ctx.beginPath(); ctx.arc(s0.x, s0.y, CELL*0.35, 0, 6.3); ctx.fill();
  }''',
    '两个入口起点都标记')

# ② 冷启动调用 renderHome（否则首页缺战绩胶囊、缺无尽存档提示）
# 在启动 IIFE 里 syncSetBtns 后补 renderHome；必须位于旧监听绑定收尾附近，且只补首次读档展示，不提前开启游戏。
# 若放错进 hideAll，冷启动仍空白；唯一锚点用于区分该启动尾与其它 API 调用。
rep('''  applyLowFX(LOW_FX);
  syncSetBtns();
})();''',
'''  applyLowFX(LOW_FX);
  syncSetBtns();
  /* v8.22 修 bug（毛毛报「直接进入游戏和选一关再进入游戏的主页面 UI 不一样」）：
     renderHome() 原来只在 hideAll() 里被调用 —— 也就是说**冷启动那一次首页从来没渲染过**，
     战绩胶囊（最高波次/无尽/已解锁/星数）和「继续 N 波」提示行都是空的；
     而只要进过一关再返回首页（走 hideAll）就会补上 → 两个场景看起来不一样。
     启动这里补一次即可。 */
  renderHome();
})();''',
    '冷启动调用 renderHome')

io.open(p,'w',encoding='utf-8').write(s)
print('v8.22 两个 bug 已修')
