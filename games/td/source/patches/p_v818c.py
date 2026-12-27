# -*- coding: utf-8 -*-
# v8.18 (3) 主界面 UI 重做：大标题 + 主按钮 + 图标网格 + 纯 CSS 动效
# 留档补充：改旧版单文件 p='game.html'（相对启动时的 cwd）；整读 s 后 rep 逐段 assert 精确计数、只替换内存，
# 末尾一次写回。此次重排首页按钮、加重力呼吸/Logo 辉光/网格样式、补继续无尽与每日状态以及首页入口绑定；
# 不自行改游戏数值。版本占位 v__VERSION__ 属于旧版文本，不在本轮任务中改版本号或缓存值。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.18 (3) 主界面 UI 重做——大标题光效（Logo 辉光呼吸）、主按钮、三列图标网格（选关 / 无尽 / 每日挑战 / 图鉴 / 设置 / 玩法）与两列副行（新手教学 / 检查更新），首页入口带上动态状态（继续无尽第 N 波、每日已完成打勾、教学提示），全程纯 CSS 动效零图片。
# 改了什么（共 6 次 rep()，每次 assert 旧片段恰好命中 1 次）：
#   ① CSS 主界面样式重做：把旧 .home-menu（两列）与 .home-menu .btn、.home-foot 三段替换为：.home-aura（径向渐变呼吸光环 + auraBreath 6.5 秒 scale 1→1.05、opacity .5→1）、.home-menu（repeat(3,1fr) 三列、gap 8px、max-width 400px）、.home-menu .btn（纵向 flex：图标 .ti 22px 在上、文字在下，margin-top 0 !important、圆角 14px、padding 10px 4px !important、字号 12px !important、:active scale(.94)、.hot 金色高亮、.pink 粉色高亮）、.home-menu2（两列副行）、.home-hint（min-height 14px 绿色提示）、.home-foot（不变）；
#      注释提醒：#bookBtn 的 class 必须是「btn」本身（旧测试 deep11 有断言），所以新样式不能靠额外类名挂，而是写在 .home-menu .btn 上；
#   ② Logo 辉光：.logo 的 animation 由单个 logoFloat 改为 `logoFloat 4.6s …, logoGlow 5.2s …`，并新增 @keyframes logoGlow（两段 drop-shadow 在 14px/45% 与 28px/80% 之间呼吸）；
#   ③ 首页结构整块替换 #startOv 内部：新增 <div class="home-aura"></div> 与 <div class="home-hint" id="homeHint"></div>；logo-tag 改为带空格的「元 素 共 鸣 · 塔 防」；主按钮 #startBtn 独占一行；.home-menu 改为六个图标瓦片（每个按钮内是 <span class="ti">图标</span><span>文字</span>）——#levelsBtn（🗺 选关）、#homeEndlessBtn（♾ 无尽，带 hot 类）、#homeDailyBtn（📅 每日挑战，带 pink 类）、#bookBtn（📖 图鉴）、#setBtn1（⚙ 设置）、#helpBtn（❓ 玩法）；
#      原来在主按钮下方的 #updCheckBtn（🔄 检查更新）与 #tutBtn（🎓 新手教学）移到下方 .home-menu2 两列副行；#homeVer 里的 v__VERSION__ 是旧版占位文本（历史上由发布流程替换，本轮不改）；
#   ④ renderHome：在原有四格战绩输出之后追加动态状态：try loadEndlessSave() 取 sv；#homeEndlessBtn 文案（有存档时显示「继续 N 波」，否则「无尽」）；#homeDailyBtn 文案（dailyDoneToday() 为真时「每日 ✓」否则「每日挑战」）；#homeHint 文案（有存档提示「上次的无尽进度还在 · 点继续接着打」；否则若 prog.tutorialDone 为空；否则提示先过新手教学「6 波、5 步引导」）；只读不改存档；
#   ⑤ 在 function startEndless(){ 之前插入 enterEndless()：若 !endlessUnlocked() → showTip('♾ 无尽模式要先通关第 1 关')、try SFX.click()、return false；否则 loadEndlessSave() 为真走 resumeEndless()，否则 startEndless()；return true（与选关页无尽入口同一套判定）；
#   ⑥ 在 on('wxBox', …) 之后绑定 on('homeEndlessBtn', function(){ enterEndless(); }); 与 on('homeDailyBtn', function(){ startDaily(true); });。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v818c.py（脚本读写相对路径 p='game.html'，不是脚本目录）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含 p_i_home（home-bg/home-wrap/logo 等首页基础）、p_h_tutorial（#tutBtn 布局）、p_v818a（wxBox 行）、p_v80a/p_v81/p_v814（renderHome 的四格输出、loadEndlessSave/resumeEndless、dailyDoneToday/startDaily/updCheckBtn 等更早或并行的补丁文本）。注意 #startOv 旧 HTML 锚点是一大段逐字符匹配，含注释里的「选关列表仍为 15 关 + 无尽 + 每日」等历史文案。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；6 处全通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。
# 改版注意：网页 DOM id 与事件绑定必须一一对应（#homeEndlessBtn → enterEndless、#homeDailyBtn → startDaily(true)、#homeHint 由 renderHome 写、#homeEndlessBtn/#homeDailyBtn 的 innerHTML 也由 renderHome 重写）；home-menu 的三列布局与 .home-menu .btn 的 !important 覆盖依赖旧 .btn 样式；改样式时保留 #bookBtn 的 class="btn" 约束。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 替换全局 s 中匹配 cnt 次的整段文本，label 用于定位，无返回值；失败assert 抛错不落盘。
    # 首页 DOM 的按钮 id 要对应事件绑定，样式/状态/入口错配会让玩家看到按钮却点不开或状态不刷新。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ---------- 1. 样式：图标网格 + 呼吸光环 + Logo 辉光 ----------
# 将旧两列主页菜单替换为三列瓦片和大标题光效；保留 btn 本体类与既有 #bookBtn 等 id，不把 id 换掉或只加无关类名。
rep('''  .home-menu{display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%;max-width:340px;}
  .home-menu .btn{margin-top:0 !important;width:100%;border-radius:12px !important;letter-spacing:2px !important;}
  .home-foot{font-size:10px;color:#4d678f;letter-spacing:1px;}''',
'''  /* ===== v8.18 主界面重做：大标题 + 主按钮 + 图标网格（纯 CSS 动效，零图片资源）===== */
  .home-aura{position:absolute;inset:0;pointer-events:none;z-index:1;
    background:radial-gradient(circle at 50% 36%,rgba(110,190,255,.20),rgba(150,110,255,.10) 38%,transparent 64%);
    animation:auraBreath 6.5s ease-in-out infinite;}
  @keyframes auraBreath{0%,100%{opacity:.5;transform:scale(1);}50%{opacity:1;transform:scale(1.05);}}
  .home-menu{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;width:100%;max-width:400px;}
  /* 图标网格瓦片：图标在上、名字在下（横屏压缩时也保持堆叠）。
     注意：#bookBtn 的 class 必须是「btn」本身（deep11 有断言），所以样式不能靠额外类名挂，只能落在 .home-menu .btn 上 */
  .home-menu .btn{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;
    margin-top:0 !important;width:100%;border-radius:14px;letter-spacing:1px;
    padding:10px 4px !important;font-size:12px !important;
    border-color:rgba(120,180,255,.34);background:rgba(22,34,58,.88);
    box-shadow:none;transition:transform .12s,border-color .18s,box-shadow .18s;}
  .home-menu .btn .ti{font-size:22px;line-height:1.05;}
  .home-menu .btn:active{transform:scale(.94);}
  .home-menu .btn.hot{border-color:rgba(255,200,110,.6);box-shadow:0 0 14px rgba(255,180,60,.22);background:linear-gradient(180deg,rgba(58,44,16,.92),rgba(36,26,8,.92));}
  .home-menu .btn.pink{border-color:rgba(255,140,200,.55);background:linear-gradient(180deg,rgba(52,20,40,.92),rgba(34,12,26,.92));}
  .home-menu2{display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%;max-width:400px;}
  .home-menu2 .btn{margin-top:0 !important;width:100%;border-radius:12px;letter-spacing:1px;
    padding:9px 4px !important;font-size:13px !important;box-shadow:none;}
  .home-hint{min-height:14px;font-size:11px;color:#7cf5c0;letter-spacing:.5px;}
  .home-foot{font-size:10px;color:#4d678f;letter-spacing:1px;}''',
    '主界面样式重做')

rep('''    filter:drop-shadow(0 0 16px rgba(90,200,255,.55)) drop-shadow(0 3px 0 rgba(8,16,34,.85));
    animation:logoFloat 4.6s ease-in-out infinite;}''',
'''    filter:drop-shadow(0 0 16px rgba(90,200,255,.55)) drop-shadow(0 3px 0 rgba(8,16,34,.85));
    animation:logoFloat 4.6s ease-in-out infinite, logoGlow 5.2s ease-in-out infinite;}
  @keyframes logoGlow{
    0%,100%{filter:drop-shadow(0 0 14px rgba(90,200,255,.45)) drop-shadow(0 3px 0 rgba(8,16,34,.85));}
    50%{filter:drop-shadow(0 0 28px rgba(130,205,255,.8)) drop-shadow(0 3px 0 rgba(8,16,34,.85));}}''',
    'Logo 辉光呼吸')

# ---------- 2. 首页结构 ----------
# 首页网格拆成三列图标入口（选关/无尽/每日/图鉴/设置/玩法）与副行（教学/更新）；需要与旧 HTML 已含的教学、更新按钮全匹配。
# 首页的 homeStats、homeHint、homeVer 等 id 供既有渲染/状态同步读取；不改变对应按钮原本的菜单行为。
rep('''<div class="ov" id="startOv">
  <div class="home-bg"></div>
  <div class="home-wrap">
    <div class="home-top"><span>MAOMAO · TOWER DEFENSE</span><span id="homeVer">v__VERSION__</span></div>
    <div class="home-logo">
      <h1 class="logo">共鸣之塔</h1>
      <div class="logo-tag">元素共鸣 · 塔防</div>
    </div>
    <div class="home-stats" id="homeStats"></div>
    <button class="btn btn-hero" id="startBtn">▶ 开始防御</button>
    <button class="btn" id="updCheckBtn" style="margin-top:6px;padding:10px 30px;font-size:13px;background:rgba(40,60,100,.85);border-color:rgba(140,200,255,.45)">🔄 检查更新</button>
    <!-- TUTORIAL_PATCH_V1：新手教学入口（仅首页，不进选关页 → 选关列表仍为 5 关 + 无尽 = 6 项）-->
    <button class="btn" id="tutBtn" style="margin-top:6px;padding:12px 40px;font-size:15px;letter-spacing:2px;background:rgba(40,60,100,.85)">🎓 新手教学</button>
    <div class="home-menu">
      <button class="btn" id="bookBtn" style="margin-top:0;padding:11px 0;font-size:14px;background:rgba(40,60,100,.85)">📖 图鉴</button>
      <button class="btn" id="setBtn1" style="margin-top:0;padding:11px 0;font-size:14px;background:rgba(40,60,100,.85)">⚙ 设置</button>
      <button class="btn" id="helpBtn" style="margin-top:0;padding:11px 0;font-size:14px;background:rgba(40,60,100,.85)">❓ 玩法</button>
      <button class="btn" id="levelsBtn" style="margin-top:0;padding:11px 0;font-size:14px;background:rgba(40,60,100,.85)">🗺 选关</button>
    </div>
    <div class="home-foot">守住基地 · 元素相邻触发共鸣</div>
  </div>
</div>''',
'''<div class="ov" id="startOv">
  <div class="home-bg"></div>
  <div class="home-aura"></div>
  <div class="home-wrap">
    <div class="home-top"><span>MAOMAO · TOWER DEFENSE</span><span id="homeVer">v__VERSION__</span></div>
    <div class="home-logo">
      <h1 class="logo">共鸣之塔</h1>
      <div class="logo-tag">元 素 共 鸣 · 塔 防</div>
    </div>
    <div class="home-stats" id="homeStats"></div>
    <div class="home-hint" id="homeHint"></div>
    <button class="btn btn-hero" id="startBtn">▶ 开始防御</button>
    <!-- v8.18：入口从「竖向堆叠」改成图标网格（3 列，两行），主按钮独占一行 → 一眼看清有什么可点 -->
    <div class="home-menu">
      <button class="btn" id="levelsBtn"><span class="ti">🗺</span><span>选关</span></button>
      <button class="btn hot" id="homeEndlessBtn"><span class="ti">♾</span><span>无尽</span></button>
      <button class="btn pink" id="homeDailyBtn"><span class="ti">📅</span><span>每日挑战</span></button>
      <button class="btn" id="bookBtn" style="background:rgba(40,60,100,.85)"><span class="ti">📖</span><span>图鉴</span></button>
      <button class="btn" id="setBtn1" style="background:rgba(40,60,100,.85)"><span class="ti">⚙</span><span>设置</span></button>
      <button class="btn" id="helpBtn" style="background:rgba(40,60,100,.85)"><span class="ti">❓</span><span>玩法</span></button>
    </div>
    <!-- TUTORIAL_PATCH_V1：新手教学入口（仅首页，不进选关页 → 选关列表仍为 15 关 + 无尽 + 每日）-->
    <div class="home-menu2">
      <button class="btn" id="tutBtn" style="background:rgba(40,60,100,.85)">🎓 新手教学</button>
      <button class="btn" id="updCheckBtn" style="background:rgba(40,60,100,.85);border-color:rgba(140,200,255,.45)">🔄 检查更新</button>
    </div>
    <div class="home-foot">守住基地 · 元素相邻触发共鸣</div>
  </div>
</div>''',
    '首页结构重做')

# ---------- 3. renderHome：补网格入口的动态状态 ----------
# 保留既有四格战绩输出；新的状态只读 loadEndlessSave 的波次与 dailyDoneToday() 标记，把继续入口与每日勾选拼入标题；
# 提示优先显示存档，其次教学完成则不提示，否则引导先过教学；没有写存档，也不改局内运行状态。
rep('''  el.innerHTML =
    '<span class="st">🏆 最高波次 <b>' + (best || '—') + '</b></span>' +
    '<span class="st">♾ 无尽 <b>' + (eBest || '—') + '</b></span>' +
    '<span class="st">🗺 已解锁 <b>' + unl + '/' + LEVELS.length + '</b></span>' +
    '<span class="st">⭐ 星数 <b>' + stars + '/' + (LEVELS.length * 3) + '</b></span>';
}''',
'''  el.innerHTML =
    '<span class="st">🏆 最高波次 <b>' + (best || '—') + '</b></span>' +
    '<span class="st">♾ 无尽 <b>' + (eBest || '—') + '</b></span>' +
    '<span class="st">🗺 已解锁 <b>' + unl + '/' + LEVELS.length + '</b></span>' +
    '<span class="st">⭐ 星数 <b>' + stars + '/' + (LEVELS.length * 3) + '</b></span>';
  /* v8.18：网格入口写上「当前是什么状态」——无尽有存档就写第几波、每日打过就打勾 */
  var sv = null;
  try { sv = loadEndlessSave(); } catch (e) { sv = null; }
  var eBtn = document.getElementById('homeEndlessBtn');
  if (eBtn) eBtn.innerHTML = '<span class="ti">♾</span><span>'
    + (sv ? ('继续 ' + sv.wave + ' 波') : '无尽') + '</span>';
  var dBtn = document.getElementById('homeDailyBtn');
  if (dBtn) dBtn.innerHTML = '<span class="ti">📅</span><span>'
    + (dailyDoneToday() ? '每日 ✓' : '每日挑战') + '</span>';
  var hint = document.getElementById('homeHint');
  if (hint){
    if (sv) hint.textContent = '💾 上次的无尽进度还在 · 点「继续 ' + sv.wave + ' 波」接着打';
    else if (prog && prog.tutorialDone) hint.textContent = '';
    else hint.textContent = '🎓 第一次玩？先过一遍新手教学（6 波、5 步引导）';
  }
}''',
    'renderHome 动态状态')

# ---------- 4. 无尽入口：抽成函数，首页网格用 ----------
# enterEndless 先查解锁条件，不通过则提示/点击音并返回 false；有存档走 resumeEndless，否则 startEndless，成功返回 true。
# 该函数不改条件本身；与选关入口同一套判定，必须插在 startEndless 定义前且锚点唯一，避免入口引用不到新函数。
rep('''function startEndless(){''',
'''/* v8.18 主界面「无尽」入口：有存档就续玩、没有就从第 1 波开始（与选关页 ♾ 节点同一套判定） */
function enterEndless(){
  if (!endlessUnlocked()){
    showTip('♾ 无尽模式要先通关第 1 关');
    try { SFX.click(); } catch (e) {}
    return false;
  }
  if (loadEndlessSave()) resumeEndless(); else startEndless();
  return true;
}
function startEndless(){''',
    'enterEndless 函数')

# ---------- 5. 绑定新入口 ----------
# 在已有 wxBox 监听后追加首页无尽、每日两个监听；若首页 DOM 未换成上面那版，则会绑定不到节点或沿用旧逻辑。
rep('''  on('wxBox', function(){ showWeatherHelp(); });      /* v8.18：点 HUD 天气框看完整说明 */''',
    '''  on('wxBox', function(){ showWeatherHelp(); });      /* v8.18：点 HUD 天气框看完整说明 */
  on('homeEndlessBtn', function(){ enterEndless(); });        /* v8.18：首页直接进无尽 */
  on('homeDailyBtn', function(){ startDaily(true); });        /* v8.18：首页直接进每日挑战 */''',
    '绑定首页新入口')

io.open(p,'w',encoding='utf-8').write(s)
print('v8.18c 主界面 UI 补丁完成')
