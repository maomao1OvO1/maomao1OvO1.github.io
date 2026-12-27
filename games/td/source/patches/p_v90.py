# -*- coding: utf-8 -*-
# 《共鸣之塔》v8.10 双入口多路径历史补丁（第一批），目标 p 为启动 cwd 下旧单文件 game.html；UTF-8 整读 s，
# rep 对每块整段 assert 恰好 cnt 次命中才改内存，全部成功才写回。关键替换与影响：
# ① 只为第9/12/15关旧 LEVELS 对象追加 path2，保留原 waves/gold/diff/path；整段加唯一匹配保证没改错关卡或破坏对象逗号；
# ② 在 WAYPOINTS 初值后新增 WAYPOINTS2=null；buildPath 改局部 markPath(list)，分别把主/次路所有格标 pathSet（两条都不能建塔）；
# ③ waypointPx(i,pi) 按 pi===1 选次路否则主路，pathLenToWp(i,pi) 按同路列表算累计距离；不传 pi 的旧调用仍走主路；
# ④ spawnEnemy 有第二路时随机 pi=0/1，p0/p1、totalPath/pathIdx 都按该路；空降兵重定位也改用 _pl/pi 算 45% 路程；
# ⑤ 移动 tgt 用 e.pathIdx||0 取自己的下一航点。末尾同文替换是保留锚点计数的 no-op；召唤继承父路由 p_v826 后续补。
# 若只改寻路不改总长/初始 wp/寻路字段，次路敌人可能走错路或进度计算失真；所有入口要保持 0 主路、1 次路。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.10 双入口多路径补丁（第一批）——给第 9 / 12 / 15 关加第二条入口路径 path2；新增 WAYPOINTS2 全局、buildPath 标记两条路的路径格（都不能建塔）；waypointPx / pathLenToWp 增加入口参数 pi（0=主路，1=次路）；敌人生成时随机分配到两条入口之一并记录 pathIdx，行进/空降/长度全部沿自己的入口计算。
# 改了什么（共 12 次 rep() 调用，其中 1 次为相同文本的占位；每次 assert 旧片段恰好命中 1 次）：
#   ①–③ LEVELS：为 `9 · 阶梯`（waves 26、gold 138、diff 0.96）追加 path2:[[0,9],[5,9],[5,6],[10,6],[10,9],[15,9]]；为 `12 · 交错`（waves 32、gold 126、diff 1.10）追加 path2:[[11,0],[11,3],[15,3],[15,9]]；为 `15 · 终局`（waves 38、gold 112、diff 1.26）追加 path2:[[4,9],[4,6],[9,6],[9,2],[14,2],[14,9],[15,9]]；
#   ④ 在 `var WAYPOINTS = LEVELS[0].path;` 后新增 `var WAYPOINTS2 = null;`；⑤ buildPath 重写：把原单路循环抽成局部函数 markPath(list)（对 list 相邻航点之间的每个格写 pathSet[x + ',' + y] = true），先后调用 markPath(WAYPOINTS) 与 markPath(WAYPOINTS2)（两条路的格子都不可建塔）；
#   ⑥ waypointPx(i) 改为 waypointPx(i, pi)：list = (pi === 1) ? WAYPOINTS2 : WAYPOINTS，取 list[i]，返回 { x: cx(w[0]), y: cy(w[1]) } 或 null；不传 pi 的旧调用仍走主路；
#   ⑦ pathLenToWp(i) 改为 pathLenToWp(i, pi)：list = (pi === 1 && WAYPOINTS2) ? WAYPOINTS2 : WAYPOINTS，循环 k < i && k < list.length - 1 累加 waypointPx(k, pi) 到 waypointPx(k + 1, pi) 的直线距离；
#   ⑧ spawnEnemy：新增 `var pi = (WAYPOINTS2 && Math.random() < 0.5) ? 1 : 0;` 并用 waypointPx(0, pi)、waypointPx(1, pi) 取起点/下一航点（只有存在 WAYPOINTS2 的地图才随机二选一）；
#   ⑨ spawnEnemy 对象：在 totalPath 之前新增 pathIdx: pi，totalPath 改为 pathLenToWp((pi === 1 ? WAYPOINTS2.length - 1 : WAYPOINTS.length - 1), pi) || 1；
#   ⑩ 空降兵重定位块：_pl = (pi === 1 && WAYPOINTS2) ? WAYPOINTS2 : WAYPOINTS；total2 = pathLenToWp(_pl.length - 1, pi) || 1；wpi2 循环用 pathLenToWp(k3 + 1, pi)；pp2 = waypointPx(wpi2, pi)；eDrop.done = pathLenToWp(wpi2, pi)；
#   ⑪ 行进：`var tgt = waypointPx(e.wp + 1);` 改为 `waypointPx(e.wp + 1, e.pathIdx || 0)`；⑫ 占位 rep：`var nx2 = waypointPx((wp || 0) + 1) || { x: x, y: y };` 新旧相同，不改内容（召唤物继承父级入口由后续 p_v826 补上）。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v90.py（脚本读写相对路径 p='game.html'）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含 p_a4 / 更早版本的 LEVELS 三条关卡定义、p_v81（空降兵重定位旧块）、p_c_mobs（totalPath 字段行）、p_v80a（spawnEnemy 的 steal 字段行附近结构）、p_a3 / p_v83（pathLenToWp 原实现、waypointPx 原实现）等前序补丁；本补丁只完成第一批，还需 p_v90b 在 startLevel / 静态底图 / 开场提示里接入 path2。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；12 处全通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。
# 改版注意：入口约定始终是 0 = 主路（WAYPOINTS）、1 = 次路（WAYPOINTS2）；WAYPOINTS2 为 null 时所有查询回落主路（单入口地图与教学关行为不变）；任何按航点索引取坐标或算长度的新代码都要带上 pi/e.pathIdx，否则双入口地图会混路；两条路的 pathSet 都要标成禁建格。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 将全局 s 中恰好 cnt 次的 old 换成 new，label 供日志定位，无返回值；assert 失败不写入。
    # 两条路径的数据/可建格/寻路索引/生成字段必须配套；不唯一时无法判断位于哪个关卡或函数。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ① 三个关卡加第二入口（双入口关卡）
rep("""  { name:'9 · 阶梯',  waves:26, gold:138, diff:0.96,
    path:[[0,0],[2,0],[2,3],[5,3],[5,0],[8,0],[8,3],[11,3],[11,0],[14,0],[14,6],[15,6],[15,9]] },""",
"""  { name:'9 · 阶梯',  waves:26, gold:138, diff:0.96,
    path:[[0,0],[2,0],[2,3],[5,3],[5,0],[8,0],[8,3],[11,3],[11,0],[14,0],[14,6],[15,6],[15,9]],
    path2:[[0,9],[5,9],[5,6],[10,6],[10,9],[15,9]] },                       /* v8.10 双入口：下半区另有一条路 */""", '第9关双入口')
rep("""  { name:'12 · 交错', waves:32, gold:126, diff:1.10,
    path:[[0,3],[5,3],[5,0],[10,0],[10,5],[3,5],[3,8],[8,8],[8,6],[14,6],[14,9],[15,9]] },""",
"""  { name:'12 · 交错', waves:32, gold:126, diff:1.10,
    path:[[0,3],[5,3],[5,0],[10,0],[10,5],[3,5],[3,8],[8,8],[8,6],[14,6],[14,9],[15,9]],
    path2:[[11,0],[11,3],[15,3],[15,9]] },                                 /* v8.10 双入口：右上角直插基地 */""", '第12关双入口')
rep("""  { name:'15 · 终局', waves:38, gold:112, diff:1.26,
    path:[[0,0],[15,0],[15,9],[0,9],[0,4],[8,4],[8,7],[12,7],[12,2],[15,2],[15,9]] },""",
"""  { name:'15 · 终局', waves:38, gold:112, diff:1.26,
    path:[[0,0],[15,0],[15,9],[0,9],[0,4],[8,4],[8,7],[12,7],[12,2],[15,2],[15,9]],
    path2:[[4,9],[4,6],[9,6],[9,2],[14,2],[14,9],[15,9]] },""", '第15关双入口')

# ② 第二路径变量 + 构建（两条路都算「路径格」，都不能建塔）
rep("""var WAYPOINTS = LEVELS[0].path;""",
"""var WAYPOINTS = LEVELS[0].path;
/* ===== v8.10 多入口（双路径）=====
   毛毛方案里「多入口关卡」那一条。实现方式尽量小侵入：保留 WAYPOINTS 作为主路径，
   另外用 WAYPOINTS2 存第二入口路径；每只敌人在生成时被分配到其中一条，之后只沿自己那条走。
   两条路都通向基地，所以「只堆一边」必然漏怪 —— 这就是双入口带来的空间压力。 */
var WAYPOINTS2 = null;""", '第二路径变量')
rep("""function buildPath(){
  pathSet = {};
  for (var i = 0; i < WAYPOINTS.length - 1; i++){
    var a = WAYPOINTS[i], b = WAYPOINTS[i+1];
    var dx = Math.sign(b[0]-a[0]), dy = Math.sign(b[1]-a[1]);
    var x = a[0], y = a[1];
    pathSet[x + ',' + y] = true;
    while (x !== b[0] || y !== b[1]){ x += dx; y += dy; pathSet[x + ',' + y] = true; }
  }
}""",
"""function buildPath(){
  pathSet = {};
  var markPath = function(list){
    if (!list) return;
    for (var i = 0; i < list.length - 1; i++){
      var a = list[i], b = list[i+1];
      var dx = Math.sign(b[0]-a[0]), dy = Math.sign(b[1]-a[1]);
      var x = a[0], y = a[1];
      pathSet[x + ',' + y] = true;
      while (x !== b[0] || y !== b[1]){ x += dx; y += dy; pathSet[x + ',' + y] = true; }
    }
  };
  markPath(WAYPOINTS);
  markPath(WAYPOINTS2);          /* v8.10：第二条入口路径同样不能建塔 */
}""", 'buildPath 支持双路径')

# ③ 航点/长度查询支持路径索引
rep("function waypointPx(i){ var w = WAYPOINTS[i]; return w ? { x: cx(w[0]), y: cy(w[1]) } : null; }",
    "function waypointPx(i, pi){\n  var list = (pi === 1) ? WAYPOINTS2 : WAYPOINTS;      /* v8.10：pi=1 走第二入口 */\n  var w = list ? list[i] : null;\n  return w ? { x: cx(w[0]), y: cy(w[1]) } : null;\n}", 'waypointPx 支持路径索引')
rep("""function pathLenToWp(i){
  var s = 0;
  for (var k = 0; k < i && k < WAYPOINTS.length - 1; k++){
    var a = waypointPx(k), b = waypointPx(k + 1);""",
"""function pathLenToWp(i, pi){
  var list = (pi === 1 && WAYPOINTS2) ? WAYPOINTS2 : WAYPOINTS;   /* v8.10 */
  var s = 0;
  for (var k = 0; k < i && k < list.length - 1; k++){
    var a = waypointPx(k, pi), b = waypointPx(k + 1, pi);""", 'pathLenToWp 支持路径索引')

# ④ 生成敌人：随机分配到两条入口之一
rep("""  var p0 = waypointPx(0), p1 = waypointPx(1);""",
"""  var pi = (WAYPOINTS2 && Math.random() < 0.5) ? 1 : 0;      /* v8.10：随机从两条入口之一登场 */
  var p0 = waypointPx(0, pi), p1 = waypointPx(1, pi);""", '敌人分配入口')
rep("    totalPath: pathLenToWp(WAYPOINTS.length - 1) || 1            // 本关路径总长（像素）：自爆兵算路程进度用",
    "    pathIdx: pi,                                                // v8.10：本敌走哪条入口\n    totalPath: pathLenToWp((pi === 1 ? WAYPOINTS2.length - 1 : WAYPOINTS.length - 1), pi) || 1   // 本关路径总长（像素）：自爆兵算路程进度用", '敌人路径字段')
rep("""    var total2 = pathLenToWp(WAYPOINTS.length - 1) || 1, target2 = total2 * 0.45, wpi2 = 0;
    for (var k3 = 0; k3 < WAYPOINTS.length - 1; k3++){
      if (pathLenToWp(k3 + 1) >= target2){ wpi2 = k3 + 1; break; }
    }
    var pp2 = waypointPx(wpi2), eDrop = enemies[enemies.length - 1];
    if (pp2 && eDrop){ eDrop.x = pp2.x; eDrop.y = pp2.y; eDrop.wp = wpi2; eDrop.done = pathLenToWp(wpi2); }""",
"""    var _pl = (pi === 1 && WAYPOINTS2) ? WAYPOINTS2 : WAYPOINTS;
    var total2 = pathLenToWp(_pl.length - 1, pi) || 1, target2 = total2 * 0.45, wpi2 = 0;
    for (var k3 = 0; k3 < _pl.length - 1; k3++){
      if (pathLenToWp(k3 + 1, pi) >= target2){ wpi2 = k3 + 1; break; }
    }
    var pp2 = waypointPx(wpi2, pi), eDrop = enemies[enemies.length - 1];
    if (pp2 && eDrop){ eDrop.x = pp2.x; eDrop.y = pp2.y; eDrop.wp = wpi2; eDrop.done = pathLenToWp(wpi2, pi); }""", '空降兵按自身路径')

# ⑤ 行进：按敌人自己的路径取下一个航点
rep("""    var tgt = waypointPx(e.wp + 1);""",
"""    var tgt = waypointPx(e.wp + 1, e.pathIdx || 0);       /* v8.10：沿自己那条入口前进 */""", '行进按路径')
rep("""  var nx2 = waypointPx((wp || 0) + 1) || { x: x, y: y };""",
"""  var nx2 = waypointPx((wp || 0) + 1) || { x: x, y: y };""", '占位')
io.open(p,'w',encoding='utf-8').write(s)
print('--- v8.10 多入口补丁（第一批）完成 ---')
