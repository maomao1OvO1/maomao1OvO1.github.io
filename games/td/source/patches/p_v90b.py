# -*- coding: utf-8 -*-
# 《共鸣之塔》v8.10 双入口历史补丁（第二批），p 为启动 cwd 下旧单文件 game.html；UTF-8 整读 s，rep 每段先 assert
# 恰好 cnt 次命中后改内存，所有都成功才写回。关键替换与风险：
# ① startLevel 设置 WAYPOINTS 后立刻 WAYPOINTS2=LEVELS[i].path2||null，startTutorial 则把 WAYPOINTS2 设为 null；
#    不重置教学会把上局双路带进来，漏读 path2 会让 p_v90 定义的次路完全不生效；
# ② 静态底图把单路循环换成 _allPaths=WAYPOINTS2?[主,次]:[主]，逐条用 cx/cy 组合画深色底和细亮线；画完每路恢复样式，
#    否则第二入口不可见；③ 缓存指纹在旧主路坐标后拼带 B 前缀的次路坐标，否则不同次路的关卡复用旧静态底图；
# ④ showLevelIntro 的“地图特征”前若 L.path2 就追加双路醒目提示（两路拐点数、需两侧布防），只读 L 不改游戏规则。
# 本任务仅注释存档，不运行该脚本，不改当前 src/、test/ 或原始 HTML。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.10 双入口历史补丁（第二批）——把 path2 真正接进游戏：加载关卡时设置 WAYPOINTS2（教学关强制 null）；静态底图同时画两条路；静态层缓存指纹加入第二路坐标；关卡开幕提示对双入口地图给出醒目提醒。
# 改了什么（共 5 次 rep()，每次 assert 旧片段恰好命中 1 次）：
#   ① startLevel：`WAYPOINTS = LEVELS[i].path;` 之后加 `WAYPOINTS2 = LEVELS[i].path2 || null;`；
#   ② startTutorial：`WAYPOINTS = TUTORIAL.path;` 之后加 `WAYPOINTS2 = null;`（教学关单入口，否则会把上一局的双路带进来）；
#   ③ drawStaticBg 的路径绘制：把原单路循环替换为 `var _allPaths = WAYPOINTS2 ? [WAYPOINTS, WAYPOINTS2] : [WAYPOINTS];`，对每条 _pl 用 `p = { x: cx(_pl[i][0]), y: cy(_pl[i][1]) }` 构建路径，先画粗底（线宽 CELL * 0.86、rgba(28,42,70,.95)）再画细亮线（线宽 2、rgba(90,160,255,.35)），每画完一条把线宽与颜色恢复为粗底样式供下一条使用；
#   ④ 静态层缓存指纹：在主路坐标序列 `for (var wk = 0; wk < WAYPOINTS.length; wk++) wpKey += WAYPOINTS[wk][0] + '_' + WAYPOINTS[wk][1] + '.';` 之后追加：若有 WAYPOINTS2，遍历它追加 `'B' + WAYPOINTS2[wk2][0] + '_' + WAYPOINTS2[wk2][1] + '.'`（前缀 B 区分主/次路，否则不同次路的关卡会复用旧底图缓存）；
#   ⑤ showLevelIntro 的「/* 地图特征 */ h += '…🗺 地图：<b>' + L.name + '</b>'」之前插入：若 L.path2 存在，追加「🛣️ 双入口地图」金色说明块（敌人会随机从两条路同时进攻（各 L.path.length / L.path2.length 个拐点），只守一边必然漏怪——注意两侧都要布防，或者把主力放在两条路的交汇处附近）。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v90b.py（脚本读写相对路径 p='game.html'）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含 p_v90（LEVELS 的 path2、WAYPOINTS2、waypointPx/pathLenToWp 第二参数）、p_q_perf（drawStaticBg 与 wpKey 缓存指纹行）、p_v84（showLevelIntro 的「地图特征」行）、p_h_tutorial（startTutorial 的 `WAYPOINTS = TUTORIAL.path;` 行）等前序补丁。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；5 处全通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。只改绘制、缓存与说明，不改敌人分配与寻路（由 p_v90 完成）。
# 改版注意：WAYPOINTS2 必须在每次开局重置（普通关卡按 path2 || null，教学关 null）；静态层缓存 key 若漏掉次路坐标，切换不同次路关卡时会画出旧底图；静态层绘制循环每轮要重置粗底样式，否则第二条路只有细亮线；后续再有新的「静态路径绘制」或缓存指纹逻辑时要和这里保持一致。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 把全局 s 中匹配 cnt 次的 old 换 new，label 是日志，无返回值；assert 失败即止于内存阶段、不写回。
    # 第二路必须在关卡装载、缓存/绘制和开场提示里一致，否则切关可能画错旧地图或漏画次路。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ① 开局设置第二路径
rep("  WAYPOINTS = LEVELS[i].path;", "  WAYPOINTS = LEVELS[i].path;\n  WAYPOINTS2 = LEVELS[i].path2 || null;                 /* v8.10 双入口关卡 */", '关卡设置第二路径')
rep("  WAYPOINTS = TUTORIAL.path;", "  WAYPOINTS = TUTORIAL.path;\n  WAYPOINTS2 = null;                                   /* 教学关单入口 */", '教学关单入口')

# ② 绘制两条路径
rep("""    g.lineWidth = CELL * 0.86; g.strokeStyle = 'rgba(28,42,70,.95)';
    g.lineJoin = 'round'; g.lineCap = 'round';
    g.beginPath();
    for (var i = 0; i < WAYPOINTS.length; i++){
      var p = waypointPx(i);
      if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
    }
    g.stroke();
    g.lineWidth = 2; g.strokeStyle = 'rgba(90,160,255,.35)';
    g.stroke();""",
"""    g.lineWidth = CELL * 0.86; g.strokeStyle = 'rgba(28,42,70,.95)';
    g.lineJoin = 'round'; g.lineCap = 'round';
    /* v8.10：双入口关卡要画两条路（样式完全一致，玩家一眼能看出「有两路要守」） */
    var _allPaths = WAYPOINTS2 ? [WAYPOINTS, WAYPOINTS2] : [WAYPOINTS];
    for (var _pi = 0; _pi < _allPaths.length; _pi++){
      var _pl = _allPaths[_pi];
      g.beginPath();
      for (var i = 0; i < _pl.length; i++){
        var p = { x: cx(_pl[i][0]), y: cy(_pl[i][1]) };
        if (i === 0) g.moveTo(p.x, p.y); else g.lineTo(p.x, p.y);
      }
      g.stroke();
      g.lineWidth = 2; g.strokeStyle = 'rgba(90,160,255,.35)';
      g.stroke();
      g.lineWidth = CELL * 0.86; g.strokeStyle = 'rgba(28,42,70,.95)';
    }""", '绘制双路径')

# ③ 静态层缓存 key 要包含第二路径（否则切关画错地图）
rep("  for (var wk = 0; wk < WAYPOINTS.length; wk++) wpKey += WAYPOINTS[wk][0] + '_' + WAYPOINTS[wk][1] + '.';",
    "  for (var wk = 0; wk < WAYPOINTS.length; wk++) wpKey += WAYPOINTS[wk][0] + '_' + WAYPOINTS[wk][1] + '.';\n  if (WAYPOINTS2) for (var wk2 = 0; wk2 < WAYPOINTS2.length; wk2++) wpKey += 'B' + WAYPOINTS2[wk2][0] + '_' + WAYPOINTS2[wk2][1] + '.';   /* v8.10 双入口也要进指纹 */", '缓存指纹含第二路径')

# ④ 关卡开幕提示标注双入口
rep("""  /* 地图特征 */
  h += '<div style="font-size:11.5px;color:#9fc4f0;margin-top:8px;line-height:1.5;">🗺 地图：<b>' + L.name + '</b>'""",
"""  /* 地图特征（双入口会额外醒目提示 —— 只堆一边必定漏怪） */
  if (L.path2){
    h += '<div style="font-size:12.5px;font-weight:700;color:#ffd76a;margin:9px 0 5px;">🛣️ 双入口地图</div>'
      + '<div style="font-size:11.5px;color:#ffe6c0;line-height:1.5;padding:6px 9px;border-radius:10px;'
      + 'background:rgba(96,62,16,.75);border:1px solid rgba(255,200,110,.45);margin-bottom:5px;">'
      + '敌人会随机从<b>两条路</b>同时进攻（各 ' + L.path.length + ' / ' + L.path2.length + ' 个拐点），'
      + '只守一边必然漏怪 —— 注意两侧都要布防，或者把主力放在两条路的交汇处附近。</div>';
  }
  h += '<div style="font-size:11.5px;color:#9fc4f0;margin-top:8px;line-height:1.5;">🗺 地图：<b>' + L.name + '</b>'""", '开幕提示双入口')
io.open(p,'w',encoding='utf-8').write(s)
print('--- v8.10 补丁第二批完成 ---')
