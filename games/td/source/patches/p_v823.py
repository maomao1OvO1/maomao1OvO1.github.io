# -*- coding: utf-8 -*-
# v8.23 ① 修主界面横屏被裁（版本号与底部按钮都显示不全）
#      ② 新增「版本信息」面板：点版本号展开，再点一下关上（方便别人反馈 bug 时提供版本/环境）
# 留档补充：p 是启动 cwd 下的旧单文件 game.html，不是当前 src/；UTF-8 读 s，rep 先 assert 每处整段恰好 cnt 次，
# 再在内存改文本，全部通过后文件尾才写回。历史脚本还从 navigator.userAgent 取设备信息，内容只读展示/复制，不写业务存档。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.23 两项——① 修主界面横屏被裁切（版本号与底部按钮显示不全）：新增 max-height:640px 的压缩档；② 新增「版本信息」面板：点主界面右上角版本号打开、再点或按关闭按钮收起，列出游戏/构建/环境和本机进度，并能一键复制以便反馈 bug。
# 改了什么（共 8 次 rep()，每次 assert 旧片段恰好命中 1 次）：
#   ① 在 .home-foot 规则后追加 @media (max-height:640px){ … }：压缩 #startOv .home-wrap 的 gap/padding、.home-top/.logo/.logo-tag/.home-stats/.home-hint/.btn-hero/.home-menu/.home-menu .btn/.home-menu .btn .ti/.home-menu2/.home-menu2 .btn 的字号与间距（多为 !important 以压过旧 .btn 规则），并隐藏 .home-foot；只压缩不隐藏菜单入口；
#   ② 首页 .home-top 中 `<span id="homeVer">v__VERSION__</span>` 换成 `<button id="homeVer" title="点这里看版本与运行环境（反馈问题时用得上）">v__VERSION__ ▾</button>`；
#   ③ .home-top 样式增加 align-items:center，并新增 #homeVer 按钮样式（padding:2px 8px; border-radius:9px; cursor:pointer; 10px 字号、蓝色描边与底色，:active scale(.96)、:hover 加深）；
#   ④ 在 <div class="ov hidden" id="helpOv"> 之前插入版本信息弹层 #verOv：h1「版本信息」、#verSub、#verBody（可滚动 max-height:56vh）、#verCopyBtn「📋 复制全部信息」、#verCloseBtn「关 闭」；
#   ⑤ 在 function updateHud(){ 之前插入版本信息 JS：verInfoRows()（见下）、verInfoText()、showVerInfo()、hideVerInfo()、toggleVerInfo()；
#   ⑥ 在 var BUILD_CODE = 69; 之后新增 `var GAME_VER = '8.23';`（注释写与 version.json 同步，是当时的版本号常量）；
#   ⑦ 在 on('wxBox', …) 之后绑定：on('homeVer') → toggleVerInfo()；on('verCloseBtn') → hideVerInfo()；on('verCopyBtn') → t = verInfoText(); try okc = saveToClipboard(t)；成功 showTip('📋 已复制版本信息，直接粘贴给对方就行')，失败则创建一个 textarea 填入文本并插入 #verBody 最前面、showTip 提示长按手动复制；
#   ⑧ hideAll 的弹层 id 数组末尾追加 'verOv'。
# verInfoRows() 细节（写进旧页面的 JS）：从 navigator.userAgent 用三个正则提取信息——/Android\s+([0-9.]+)/ 取 Android 版本、/Chrome\/([0-9.]+)/ 取 Chrome/WebView 版本、/;\s*([^;)]+)\s+Build\// 取机型，未命中回落「未知」；
#   屏幕取运行时 W × H 与 devicePixelRatio；localStorage 读 td_best 与 td_endless_best；累加 prog.stars；try achCount() 取成就数；统计 ELEMS 条目数、BUFF_POOL.length；
#   行表：游戏版本 'v' + GAME_VER + '（构建号 ' + BUILD_CODE + '）'、构建日期（写死 '2026-09-13'）、本包内容（塔数 · 关卡数 · 强化卡数 · 成就数）、许可 'MIT · 完全开源，可自由修改分发（已移除加固）'、空行、系统版本、机型、WebView、屏幕与 DPR、空行、最高波次、无尽最高、已解锁、星数、成就、空行、源码与文档（GitHub 仓库地址的 games/td/ 路径）。
#   verInfoText() 拼成「《共鸣之塔》版本信息」+ 每行「名称：值」（空行转空串），以换行连接；showVerInfo() 把行渲染到 #verBody 并显示 #verOv；hideVerInfo() 加 hidden；toggleVerInfo() 根据 #verOv 是否已隐藏在两之间切换。只读展示，不写任何存档或业务状态。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v823.py（脚本读写相对路径 p='game.html'）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含 p_v818c（.home-foot 与 .home-top、首页 #homeVer 所在结构）、p_v818a（wxBox 行）、p_a5 + 后续补丁（hideAll 列表含 'bookOv','helpOv','introOv','updOv'）、以及更早的 BUILD_CODE、GAME_VER 相关变量、achCount()、ACHIEVEMENTS、saveToClipboard、showTip 等全局。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；8 处全通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。
# 改版注意：构建日期 '2026-09-13'、GAME_VER '8.23'、BUILD_CODE 和首页的 v__VERSION__ 都是当时版本快照，发版时应由流程统一更新（本轮不改）；UA 解析只用于展示，某些浏览器 UA 不含 Android/Build 字样时显示「未知」属正常；#verOv 已加入 hideAll 统一收纳，新增弹层时注意把 id 补进该数组。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 替换全局 s 中匹配 cnt 次的 old 为 new，label 是日志，无返回值；断言失败抛错并保留原文件。
    # 版本号按钮/弹层/显示与复制/关闭/隐藏收纳是同一组 UI，必须分别唯一命中，避免新面板漏收或点击无法关闭。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ═══════ ① 横屏小高度自适应：主界面内容压扁，保证一屏放得下 ═══════
rep('''  .home-foot{font-size:10px;color:#4d678f;letter-spacing:1px;}''',
'''  .home-foot{font-size:10px;color:#4d678f;letter-spacing:1px;}
  /* v8.23 修毛毛报的「字没显示全 / 没有版本号」——
     根因其实是同一个：主界面内容（logo + 战绩 + 提示 + 主按钮 + 3 行网格 + 页脚）在横屏
     540px 高的手机上比视口还高 → 顶部那行版本号被挤出视口、底部「玩法/检查更新」被裁一半。
     原来只有 max-height:480px 一档，而横屏手机常见是 500~600px 高 → 完全不生效。
     这里补一档 640px 的压缩规则（只压缩、不隐藏内容，保证所有入口都完整可见）。 */
  @media (max-height:640px){
    #startOv .home-wrap{gap:7px;padding:10px 16px;}
    .home-top{font-size:9.5px;}
    .logo{font-size:clamp(24px,6.4vw,38px);letter-spacing:5px;}
    .logo-tag{font-size:10px;letter-spacing:3px;margin-top:1px;}
    .home-stats{gap:5px;min-height:20px;}
    .home-stats .st{padding:3px 8px;font-size:10.5px;}
    .home-hint{font-size:10px;min-height:12px;}
    .btn-hero{padding:11px 38px !important;font-size:17px !important;letter-spacing:4px !important;}
    .home-menu{gap:6px;}
    .home-menu .btn{padding:7px 4px !important;border-radius:12px;}
    .home-menu .btn .ti{font-size:17px;}
    .home-menu2{gap:6px;}
    .home-menu2 .btn{padding:6px 4px !important;font-size:12px !important;}
    .home-foot{display:none;}
  }''',
    '横屏 640px 档压缩规则')
# 在原 home-foot 样式处追加 @media(max-height:640px) 压缩档：压缩行距/按钮/标题并隐藏页脚，不删除菜单入口；
# 锚点是旧 .home-foot 唯一规则，选错位置会覆盖别的样式或使横屏仍被裁切。旧版本号 span→按钮保 id，并补按钮样式。

# ═══════ ② 版本号改成可点的「版本信息」入口 ═══════
rep('''    <div class="home-top"><span>MAOMAO · TOWER DEFENSE</span><span id="homeVer">v__VERSION__</span></div>''',
'''    <div class="home-top"><span>MAOMAO · TOWER DEFENSE</span><button id="homeVer" title="点这里看版本与运行环境（反馈问题时用得上）">v__VERSION__ ▾</button></div>''',
    '版本号改为可点入口')

rep('''  .home-top{width:100%;display:flex;justify-content:space-between;font-size:10px;color:#5f7ba6;letter-spacing:2px;}''',
'''  .home-top{width:100%;display:flex;justify-content:space-between;align-items:center;font-size:10px;color:#5f7ba6;letter-spacing:2px;}
  /* v8.23 版本号按钮：一眼看出能点（反馈 bug 时要提供的就是它） */
  #homeVer{padding:2px 8px;border-radius:9px;cursor:pointer;font-family:inherit;font-size:10px;letter-spacing:1px;
    border:1px solid rgba(120,180,255,.32);background:rgba(24,40,68,.85);color:#9fd0ff;}
  #homeVer:active{transform:scale(.96);}
  #homeVer:hover{background:rgba(36,60,100,.95);}''',
    '版本号按钮样式')

# ═══════ 版本信息弹层 ═══════
rep('''<div class="ov hidden" id="helpOv">''',
'''<!-- v8.23 版本信息面板：点主界面右上角的版本号打开，再点一下关上（方便别人反馈 bug 时报版本与环境）-->
<div class="ov hidden" id="verOv">
  <h1 style="font-size:24px">版本信息</h1>
  <div class="sub" id="verSub" style="font-size:12px">《共鸣之塔》· 反馈问题时把下面这些一起发出来</div>
  <div id="verBody" style="text-align:left;width:100%;max-width:430px;max-height:56vh;overflow-y:auto;margin:6px 0;"></div>
  <button class="btn" id="verCopyBtn" style="padding:10px 26px;font-size:14px;background:rgba(30,80,60,.9);border-color:rgba(140,240,180,.5)">📋 复制全部信息</button>
  <button class="btn" id="verCloseBtn" style="margin-top:6px;padding:10px 32px;font-size:15px;background:rgba(40,60,100,.85)">关 闭</button>
</div>
<div class="ov hidden" id="helpOv">''',
    '版本信息弹层 HTML')
# 在旧 helpOv 前添加 verOv：标题、#verSub、#verBody、复制 #verCopyBtn 与关闭 #verCloseBtn。必须保持整个旧 helpOv 开头唯一。

JS = u'''
/* ===== v8.23 版本信息面板 =====
   毛毛要求：「以后别人反馈 bug 就能看到版本之类的详细信息，点开可以查看，然后再点一下可以关上」。
   所以主界面右上角的版本号按钮就是入口：点一下弹出，点「关闭」或再点一次版本号收起。
   内容尽量把「报 bug 需要的信息」一次给全：版本 / 构建号 / 环境 / 存档进度 / 许可信息，
   并且提供一个「复制全部信息」按钮，别人一键复制就能贴出来。 */
function verInfoRows(){
  var ua = '';
  try { ua = navigator.userAgent || ''; } catch (e) { ua = ''; }
  var android = (ua.match(/Android\\s+([0-9.]+)/) || [])[1] || '未知';
  var chrome = (ua.match(/Chrome\\/([0-9.]+)/) || [])[1] || '未知';
  var model = (ua.match(/;\\s*([^;)]+)\\s+Build\\//) || [])[1] || '未知';
  var sc = (typeof W === 'number' && typeof H === 'number') ? (W + ' × ' + H) : '未知';
  var dpr = (typeof devicePixelRatio === 'number') ? devicePixelRatio : 1;
  var best = 0, ebest = 0;
  try { best = parseInt(localStorage.getItem('td_best') || '0', 10) || 0; } catch (e) {}
  try { ebest = parseInt(localStorage.getItem('td_endless_best') || '0', 10) || 0; } catch (e) {}
  var stars = 0, k;
  if (prog && prog.stars) for (k in prog.stars) stars += (prog.stars[k] || 0);
  var nAch = 0; try { nAch = achCount(); } catch (e) {}
  var nTower = 0; try { for (k in ELEMS) nTower++; } catch (e) {}
  var nCard = 0; try { nCard = BUFF_POOL.length; } catch (e) {}
  return [
    ['游戏版本',  'v' + GAME_VER + '（构建号 ' + BUILD_CODE + '）'],
    ['构建日期',  '2026-09-13'],
    ['本包内容',  nTower + ' 座塔 · ' + LEVELS.length + ' 关 · ' + nCard + ' 张强化卡 · ' + ACHIEVEMENTS.length + ' 个成就'],
    ['许可',      'MIT · 完全开源，可自由修改分发（已移除加固）'],
    ['', ''],
    ['系统版本',  'Android ' + android],
    ['机型',      model],
    ['WebView',   'Chrome/WebView ' + chrome],
    ['屏幕',      sc + ' 逻辑像素 · DPR ' + dpr],
    ['', ''],
    ['最高波次',  best || '—'],
    ['无尽最高',  (ebest || '—') + ' 波'],
    ['已解锁',    (prog && prog.unlocked ? prog.unlocked : 1) + ' / ' + LEVELS.length + ' 关'],
    ['星数',      stars + ' / ' + (LEVELS.length * 3)],
    ['成就',      nAch + ' / ' + ACHIEVEMENTS.length],
    ['', ''],
    ['源码与文档', 'github.com/maomao1OvO1/maomao1OvO1.github.io → games/td/']
  ];
}
function verInfoText(){
  var rows = verInfoRows(), out = ['《共鸣之塔》版本信息'];
  for (var i = 0; i < rows.length; i++){
    if (!rows[i][0]){ out.push(''); continue; }
    out.push(rows[i][0] + '：' + rows[i][1]);
  }
  return out.join('\\n');
}
function showVerInfo(){
  var rows = verInfoRows(), h = '';
  for (var i = 0; i < rows.length; i++){
    if (!rows[i][0]){ h += '<div style="height:7px"></div>'; continue; }
    h += '<div style="display:flex;gap:10px;justify-content:space-between;padding:6px 10px;border-radius:9px;'
      + 'background:rgba(22,32,56,.8);border:1px solid rgba(120,180,255,.2);margin-bottom:4px;">'
      + '<span style="flex:0 0 auto;font-size:11.5px;color:#8fb4dc;">' + rows[i][0] + '</span>'
      + '<span style="flex:1;text-align:right;font-size:12px;color:#eaf3ff;overflow-wrap:anywhere;">' + rows[i][1] + '</span>'
      + '</div>';
  }
  document.getElementById('verBody').innerHTML = h;
  document.getElementById('verOv').classList.remove('hidden');
  try { SFX.click(); } catch (e) {}
}
function hideVerInfo(){
  document.getElementById('verOv').classList.add('hidden');
  try { SFX.click(); } catch (e) {}
}
function toggleVerInfo(){
  var el = document.getElementById('verOv');
  if (el && !el.classList.contains('hidden')) hideVerInfo(); else showVerInfo();
}
'''
rep('function updateHud(){', JS.strip() + '\nfunction updateHud(){', '版本信息面板 JS')
# JS 是待插入的源码字符串：verInfoRows 从全局版本/关卡/塔/成就/存档与 navigator.userAgent 汇总只读报告行；
# verInfoText 串联成可复制文本；showVerInfo 拼 HTML 并打开 verOv，hideVerInfo 关闭，toggleVerInfo 按当前 hidden 状态切换。
# 它不改版本号、不发网络请求、不写进度；只读 localStorage 与运行时变量。复制失败时绑定处会插可手动复制的 textarea。

# 游戏版本号常量（从 homeVer 里取，打包时已注入）
rep("var BUILD_CODE = 69;", "var BUILD_CODE = 69;\nvar GAME_VER = '8.23';                   /* v8.23：版本信息面板显示用（与 version.json 同步）*/", 'GAME_VER 常量')
# 新增 homeVer 点击开关、关闭按钮、复制按钮绑定（后两者之后才设置）；saveToClipboard 失败就回退到可见 textarea。再向 hideAll
# 弹层 id 数组加 verOv。GAME_VER 常量取代从 homeVer 取码的假设；所有涉及旧版号/BUILD_CODE 的行需整段精确匹配。

# 绑定 + hideAll 收纳
rep("""  on('wxBox', function(){ showWeatherHelp(); });      /* v8.18：点 HUD 天气框看完整说明 */""",
    """  on('wxBox', function(){ showWeatherHelp(); });      /* v8.18：点 HUD 天气框看完整说明 */
  on('homeVer', function(){ toggleVerInfo(); });       /* v8.23：点版本号 → 开/关版本信息面板 */
  on('verCloseBtn', function(){ hideVerInfo(); });
  on('verCopyBtn', function(){
    var t = verInfoText();
    var okc = false;
    try { okc = saveToClipboard(t); } catch (e) {}
    if (okc) showTip('📋 已复制版本信息，直接粘贴给对方就行');
    else {
      var ta = document.createElement('textarea');
      ta.value = t;
      var bd = document.getElementById('verBody');
      if (bd) bd.insertBefore(ta, bd.firstChild);
      showTip('自动复制失败：请长按上面的文本框手动复制');
    }
  });""",
    '绑定版本信息交互')
rep("""  ['startOv','overOv','pauseOv','clearOv','levelsOv','setOv','bookOv','helpOv','introOv','updOv'].forEach(function(id){""",
    """  ['startOv','overOv','pauseOv','clearOv','levelsOv','setOv','bookOv','helpOv','introOv','updOv','verOv'].forEach(function(id){""",
    'hideAll 收纳版本信息弹层')

io.open(p,'w',encoding='utf-8').write(s)
print('v8.23 已写入')
