# -*- coding: utf-8 -*-
# v8.23 适配补全：① HUD 左右安全区（横屏刘海/挖孔）② 竖屏提示条
# 留档补充：p 是启动 cwd 下的旧单文件 game.html；UTF-8 读 s，rep 以 assert 要求每块整段恰好 cnt 次命中，改完内存末尾写回。
# 本次是布局响应式修复：CSS 安全区留白、竖屏提示 DOM、resize 时切换提示、hideAll 时收起再 resize；不读取传感器或改玩法。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.23 适配补全——① 横屏刘海/挖孔屏时 HUD 左右留出安全区；② 竖屏时显示「横屏体验更好」提示条。
# 改了什么（4 次 rep()，每次断言旧片段恰好命中 1 次）：
#   ① CSS #top 的 padding 改为 calc(10px + env(safe-area-inset-right,0px)) / calc(10px + env(safe-area-inset-left,0px))：env() 读取系统安全区，第二参数 0px 是不支持时的回退；
#   ② 在 #waveInfo 之前插入初始 display:none 的 #rotHint 提示条（不阻塞操作，不替换预告栏）；
#   ③ resize() 末尾读取 #rotHint，按画布内部高度 H > W（竖屏）显示 block，否则 none；
#   ④ hideAll() 里 tutBarSync() 之后先隐藏 #rotHint 再调用 resize()，避免首页/弹层打开时提示条露在战场上。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v823b.py（脚本读写相对路径 p='game.html'）；不接收参数。当前 src/ 多文件版本不适用，不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；纯文本替换（改的是 CSS/HTML/JS 文本），不执行 JS、不读取设备方向传感器。
# 风险与副作用：rep 断言命中数后改内存，全部成功才 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）；失败不写回。
# 改版注意：H/W 是画布内部分辨率（与 DPR/布局相关），不是 window.innerWidth/innerHeight；改 HUD padding 时保留左右 env() 安全区，否则横屏刘海会挡住金币/波次。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 替换全局 s 中恰好 cnt 次的 old 为 new，label 是日志，无返回值；assert 失败立即抛错、尚未写回。
    # 需要整块旧规则/旧节点精确匹配，避免 CSS 错插或对不存在的提示条做切换。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ① HUD 左右安全区：横屏时刘海可能在左也可能在右（翻转），两侧都要躲开
# 替换 #top 的行内 padding 为 env(safe-area-inset-left/right) 计算值，保留原 flex/wrap/gap；不用 0 覆盖安全区，不改 HUD DOM。
rep('''  #top{flex:0 0 auto;display:flex;align-items:center;flex-wrap:wrap;gap:8px;row-gap:5px;padding:8px 10px;''',
'''  /* v8.23 适配：HUD 两侧躲开刘海/挖孔（横屏时刘海可能在左也可能在右，所以两边都要留）*/
  #top{flex:0 0 auto;display:flex;align-items:center;flex-wrap:wrap;gap:8px;row-gap:5px;
    padding:8px calc(10px + env(safe-area-inset-right,0px)) 8px calc(10px + env(safe-area-inset-left,0px));''',
    'HUD 左右安全区')

# ② 竖屏提示条
# 在旧 #waveInfo 之前插入 rotHint（初始隐藏），不遮战场也不替换原预告栏；后面靠 resize 的 H>W 条件显示。
rep('''  <div id="waveInfo"''',
'''  <!-- v8.23 适配：竖屏提示（非阻塞，横屏时自动隐藏；地图是 16×10 横屏比例，窄屏下战场会被压扁）-->
  <div id="rotHint" style="display:none;flex:0 0 auto;padding:4px 10px;font-size:11px;color:#ffd76a;
    background:linear-gradient(180deg,rgba(44,34,12,.95),rgba(24,18,6,.9));border-bottom:1px solid rgba(255,200,110,.3);
    text-align:center;letter-spacing:.4px;">↻ 横屏体验更好：战场是 16:10 横屏比例，竖屏会被压扁</div>
  <div id="waveInfo"''',
    '竖屏提示条 HTML')

rep('''  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  layout();
}''',
'''  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  layout();
  /* v8.23 适配：竖屏时显示提示条（横屏自动隐藏）*/
  var _rh = document.getElementById('rotHint');
  if (_rh) _rh.style.display = (H > W) ? 'block' : 'none';
}''',
    '竖屏提示切换')
# 上述将 resize() 末尾补一次高度>宽度判断；下面 hideAll 先隐藏提示再 resize，避免菜单弹层期间露出旧提示。

# 提示条也要跟着教学任务条一起收纳（避免首页/弹层时露在战场上）
rep('''  tutBarSync();          /* TUTORIAL_PATCH_V1：教学任务条随模式一起收起 / 放出 */''',
    '''  tutBarSync();          /* TUTORIAL_PATCH_V1：教学任务条随模式一起收起 / 放出 */
  var _rhh = document.getElementById('rotHint'); if (_rhh) _rhh.style.display = 'none';   /* v8.23：收起弹层时也收掉竖屏提示 */
  resize();              /* 重新按当前尺寸判定横竖屏（弹层开合会改变可用高度）*/''',
    'hideAll 收纳竖屏提示')

io.open(p,'w',encoding='utf-8').write(s)
print('v8.23 适配补全完成')
