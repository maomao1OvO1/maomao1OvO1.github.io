#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# v5.8 主界面美术重做：Logo + 战绩 + 大按钮 + 玩法弹窗 + 动态背景
# 目标为第一个参数指定的旧版 HTML，否则用写死的旧手机端 game.html；本文件只作历史补丁留档。
# 以 UTF-8 整读，sub 对内存文本要求精确片段恰好出现一次，全部成功后才覆盖写回；首次失败不会落盘。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v5.8 主界面美术重做——首页加 Logo（渐变文字 + 漂浮动画）、本地战绩条、大号主按钮、四宫格菜单、动态星点背景，并把原来直接摆在首页的玩法说明搬进独立的「玩法」弹窗 #helpOv。
# 改了什么（共 5 次 sub()，每次旧片段必须恰好命中 1 次）：
#   ① 首页 HTML 整块替换：旧的 #startOv 内容（标题、玩法说明、startBtn/setBtn1/bookBtn）换成 home-bg / home-wrap / home-top（含写死的版本文字 #homeVer = v5.8）/ home-logo（h1.logo 共鸣之塔 + logo-tag）/ home-stats#homeStats /
#      btn-hero #startBtn「▶ 开始防御」/ home-menu 四个按钮（#bookBtn、#setBtn1、#helpBtn、#levelsBtn）/ home-foot；玩法说明原文搬入新弹窗 #helpOv（含 #helpBackBtn、补充了新塔新怪说明）；
#   ② 在 </style> 之前追加纯 CSS 美术（无外部图片）：#startOv 居中可滚动、.home-bg 多层 radial-gradient 星点 + bgDrift 24 秒漂移、.logo 渐变裁切文字 + drop-shadow + logoFloat 上下 5px 浮动、
#      .btn-hero 的 !important 覆盖与 heroPulse 脉冲阴影、.home-menu 两列网格；③ 新增 renderHome()（紧贴 hideAll 前）：从 localStorage 读 td_best / td_endless_best，从 prog.stars 累加星数、prog.unlocked 取已解锁关数（夹到 LEVELS.length、否则 1），
#      拼 4 个统计胶囊（最高波次 / 无尽 / 已解锁 / 星数 /总星数 LEVELS.length*3），空值显示 '—'；只读展示、不写存档，异常时用 0 / 1 兜底；
#   ④ hideAll() 开头（hintBar 之后）调用 renderHome() 刷新战绩，并把 'helpOv' 加入统一隐藏的 id 列表；
#   ⑤ 事件绑定：新增 on('helpBtn'，hideAll 后显示 helpOv 并 SFX.panelOpen)、on('helpBackBtn'，hideAll 后显示 startOv 并 SFX.panelClose)、on('levelsBtn'，showLevels + SFX.click)。
# 怎么使用（历史留档）：python3 p_i_home.py [旧版 html 副本]；不传参数则读取旧安卓单文件路径。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io / sys；目标 HTML 需已按历史顺序包含 p_a4（td_best / td_endless_best / prog.stars）、p_a5（setBtn1 / setOv / hideAll）、p_b_book（bookBtn / bookOv）、p_g_audio（SFX.panelOpen / panelClose / click）等前序改动，
#   否则首页整块旧串或 hideAll 锚点不会恰好命中。
# 风险与副作用：sub 命中≠1 则打印并 exit(1)，此前只改内存未写回；5 处全通过后 io.open(P, 'w') 覆盖目标（无备份、无幂等检查）。
# 改版注意：必须保留旧 ID startBtn / setBtn1 / bookBtn，新增 helpBtn / levelsBtn / helpOv / helpBackBtn / homeStats；#homeVer 的 'v5.8' 只是旧单文件里的展示文字，当前版本号以仓库 version.json 等为准；
#   CSS 中 .btn-hero 与 .home-menu .btn 用 !important 覆盖旧 .btn 的 padding/font-size/margin，改通用 .btn 样式时注意这两处。
import io, sys
P = sys.argv[1] if len(sys.argv) > 1 else '/data/data/com.dsharnessmobile.shell/files/home/tmp/td/game.html'
s = io.open(P, encoding='utf-8').read()
def sub(old, new, tag):
    # 替换内存 s 中唯一的 old 为 new，tag 仅定位日志；无返回值。
    # 不唯一就 exit(1)，避免只换首页入口却没换 hideAll/监听绑定，或样式错插到别处。
    global s
    if s.count(old) != 1:
        print('❌ [%s] 命中 %d 次，未写入' % (tag, s.count(old))); sys.exit(1)
    s = s.replace(old, new); print('  [OK]', tag)

# ① 首页结构重做（说明文字搬进「玩法」弹窗）
# 保留 startBtn、setBtn1、bookBtn 这些旧 ID，只重排旧首页并新增首页装饰、战绩容器、选关按钮等；
# 原玩法说明完整移到单独 helpOv，故必须整块命中，否则可能留下两套首页或丢掉旧机制说明。
sub("""<div class="ov" id="startOv">
  <h1>共鸣之塔</h1>
  <div class="sub">在路径两侧布置元素塔，阻止敌人抵达终点</div>
  <div class="el">
    <b>⭐ 原创机制 · 元素共鸣</b><br>
    相邻的<b>不同元素</b>塔会触发组合：<br>
    🔥+❄️ <i>热震</i>（爆炸溅射） · 🔥+⚡ <i>等离子</i>（伤害+40%）<br>
    ❄️+⚡ <i>超导</i>（减速翻倍） · ☠️+🔥 <i>燃爆</i>（毒伤立刻结算）<br>
    <b>同元素相邻</b> → <i>共振</i>（伤害+25%）<br>
    🔨+⚡ <i>电磁炮</i>（无视护甲） · 🔨+🔥 <i>熔铁</i>（打有甲怪×1.4） · 🔨+❄️ <i>碎冰</i>（暴击+15%）<br>
    🔨+☠️ <i>腐蚀</i>（毒伤×1.8） · 攻击塔+📡 <i>增幅场</i>（伤害+20% 射程+10%）<br>
    塔杀敌会<b>升级进化</b>，敌人有护盾/BOSS 等 5 种
  </div>
  <button class="btn" id="startBtn">开始防守</button>
  <button class="btn" id="setBtn1" style="margin-top:2px;padding:11px 32px;font-size:15px;background:rgba(40,60,100,.85)">⚙ 设置</button>
  <button class="btn" id="bookBtn" style="margin-top:6px;padding:11px 32px;font-size:15px;background:rgba(40,60,100,.85)">📖 图鉴</button>
</div>""",
"""<div class="ov" id="startOv">
  <div class="home-bg"></div>
  <div class="home-wrap">
    <div class="home-top"><span>MAOMAO · TOWER DEFENSE</span><span id="homeVer">v5.8</span></div>
    <div class="home-logo">
      <h1 class="logo">共鸣之塔</h1>
      <div class="logo-tag">元素共鸣 · 塔防</div>
    </div>
    <div class="home-stats" id="homeStats"></div>
    <button class="btn btn-hero" id="startBtn">▶ 开始防御</button>
    <div class="home-menu">
      <button class="btn" id="bookBtn" style="margin-top:0;padding:11px 0;font-size:14px;background:rgba(40,60,100,.85)">📖 图鉴</button>
      <button class="btn" id="setBtn1" style="margin-top:0;padding:11px 0;font-size:14px;background:rgba(40,60,100,.85)">⚙ 设置</button>
      <button class="btn" id="helpBtn" style="margin-top:0;padding:11px 0;font-size:14px;background:rgba(40,60,100,.85)">❓ 玩法</button>
      <button class="btn" id="levelsBtn" style="margin-top:0;padding:11px 0;font-size:14px;background:rgba(40,60,100,.85)">🗺 选关</button>
    </div>
    <div class="home-foot">守住基地 · 元素相邻触发共鸣</div>
  </div>
</div>
<div class="ov hidden" id="helpOv">
  <h1>玩法说明</h1>
  <div class="sub">在路径两侧布置元素塔，阻止敌人抵达终点</div>
  <div class="el">
    <b>⭐ 原创机制 · 元素共鸣</b><br>
    相邻的<b>不同元素</b>塔会触发组合：<br>
    🔥+❄️ <i>热震</i>（爆炸溅射） · 🔥+⚡ <i>等离子</i>（伤害+40%）<br>
    ❄️+⚡ <i>超导</i>（减速翻倍） · ☠️+🔥 <i>燃爆</i>（毒伤立刻结算）<br>
    <b>同元素相邻</b> → <i>共振</i>（伤害+25%）<br>
    🔨+⚡ <i>电磁炮</i>（无视护甲） · 🔨+🔥 <i>熔铁</i>（打有甲怪×1.4） · 🔨+❄️ <i>碎冰</i>（暴击+15%）<br>
    🔨+☠️ <i>腐蚀</i>（毒伤×1.8） · 攻击塔+📡 <i>增幅场</i>（伤害+20% 射程+10%）<br>
    💥+🔥 <i>燃烧弹</i> · 💥+☠️ <i>毒气弹</i> · 💥+❄️ <i>冰爆</i> · 🎯+⚡ <i>电磁狙击</i> · 🎯+🔨 <i>破甲弹</i><br>
    <b>塔的定位</b>：🎯狙击点杀高价值目标 · 💥榴弹超大范围 · ⚡雷链式清群 · ☠️毒范围持续 · ❄️冰控场 · 🔨单体<br>
    塔杀敌会<b>升级进化</b>；敌人有步兵/疾行/装甲/护盾/BOSS/医疗兵/分裂虫/自爆兵/精英队长/重装冲锋等
  </div>
  <button class="btn" id="helpBackBtn">返 回</button>
</div>""", '首页结构')

# ② 主界面美术样式（追加在 </style> 前）
# 在旧样式末尾追加纯 CSS 首页美术；</style> 原文只能有一个，多个样式结束标签会令匹配数不为 1。
# 新规则主要绑定 #startOv .home-*、#helpOv 及按钮类，覆盖文字渐变、漂浮/脉冲动画、两列菜单；不改结算样式。
sub("</style>",
"""  /* ===== v5.8 主界面美术（纯 CSS，无外部素材） ===== */
  #startOv{justify-content:center;overflow-y:auto;overflow-x:hidden;padding:0;}
  #startOv .home-bg{position:absolute;inset:-12%;z-index:0;pointer-events:none;
    background:
      radial-gradient(circle at 18% 16%, rgba(90,190,255,.20), transparent 40%),
      radial-gradient(circle at 84% 24%, rgba(180,120,255,.18), transparent 44%),
      radial-gradient(circle at 50% 96%, rgba(60,230,200,.14), transparent 52%),
      radial-gradient(1.5px 1.5px at 12% 30%, rgba(255,255,255,.8), transparent 60%),
      radial-gradient(1.5px 1.5px at 34% 68%, rgba(180,220,255,.7), transparent 60%),
      radial-gradient(1.8px 1.8px at 58% 22%, rgba(255,255,255,.75), transparent 60%),
      radial-gradient(1.4px 1.4px at 76% 58%, rgba(200,230,255,.7), transparent 60%),
      radial-gradient(1.6px 1.6px at 88% 82%, rgba(255,255,255,.6), transparent 60%),
      linear-gradient(180deg,#060a14,#0a1122 55%,#070b16);
    animation: bgDrift 24s ease-in-out infinite alternate;}
  @keyframes bgDrift{from{transform:translate3d(-1.6%,-1.2%,0) scale(1.03);}to{transform:translate3d(1.6%,1.4%,0) scale(1.07);}}
  .home-wrap{position:relative;z-index:2;display:flex;flex-direction:column;align-items:center;gap:13px;
    width:100%;max-width:460px;padding:22px 18px;}
  .home-top{width:100%;display:flex;justify-content:space-between;font-size:10px;color:#5f7ba6;letter-spacing:2px;}
  .home-logo{text-align:center;}
  .logo{margin:0;font-size:clamp(32px,8.5vw,54px);letter-spacing:7px;font-weight:900;
    background:linear-gradient(180deg,#f2fbff 6%,#8fdcff 42%,#4f8cff 74%,#b07cff 100%);
    -webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;
    filter:drop-shadow(0 0 16px rgba(90,200,255,.55)) drop-shadow(0 3px 0 rgba(8,16,34,.85));
    animation:logoFloat 4.6s ease-in-out infinite;}
  @keyframes logoFloat{0%,100%{transform:translateY(0);}50%{transform:translateY(-5px);}}
  .logo-tag{margin-top:3px;font-size:11px;letter-spacing:5px;color:#8fb4dc;}
  .home-stats{display:flex;gap:7px;flex-wrap:wrap;justify-content:center;min-height:26px;}
  .home-stats .st{padding:4px 10px;border-radius:20px;font-size:11px;color:#9fc4f0;
    background:rgba(18,28,50,.78);border:1px solid rgba(90,140,220,.28);}
  .home-stats .st b{color:#ffd76a;}
  .btn-hero{padding:15px 46px !important;font-size:20px !important;letter-spacing:6px !important;
    background:linear-gradient(180deg,rgba(74,156,255,.96),rgba(34,82,188,.96)) !important;
    border-color:rgba(150,225,255,.6) !important;
    animation:heroPulse 2.8s ease-in-out infinite;}
  @keyframes heroPulse{
    0%,100%{box-shadow:0 0 20px rgba(60,150,255,.42),0 6px 16px rgba(0,0,0,.45);}
    50%{box-shadow:0 0 38px rgba(100,200,255,.75),0 6px 16px rgba(0,0,0,.45);}}
  .btn-hero:active{transform:scale(.97);}
  .home-menu{display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%;max-width:340px;}
  .home-menu .btn{margin-top:0 !important;width:100%;border-radius:12px !important;letter-spacing:2px !important;}
  .home-foot{font-size:10px;color:#4d678f;letter-spacing:1px;}
</style>""", '主界面样式')

# ③ 首页战绩渲染 + 玩法弹窗逻辑
# renderHome 每次从 td_best、td_endless_best、prog.stars/unlocked 读快照拼 HTML，只读展示，不主动写存档；
# 读取 localStorage 和 prog 失败时用零值/保底，不参与伤害。插在 hideAll 前，后面只需在统一关闭路径调用。
sub("""function hideAll(){""",
"""/* ===== v5.8 首页战绩（读取本地存档，给主界面"游戏感"） ===== */
function renderHome(){
  var el = document.getElementById('homeStats');
  if (!el) return;
  var best = 0, eBest = 0;
  try { best = parseInt(localStorage.getItem('td_best') || '0', 10) || 0; } catch (e) { best = 0; }
  try { eBest = parseInt(localStorage.getItem('td_endless_best') || '0', 10) || 0; } catch (e) { eBest = 0; }
  var stars = 0;
  if (prog && prog.stars){
    for (var k in prog.stars) if (prog.stars.hasOwnProperty(k)) stars += (prog.stars[k] || 0);
  }
  var unl = (prog && prog.unlocked) ? Math.min(prog.unlocked, LEVELS.length) : 1;
  el.innerHTML =
    '<span class="st">🏆 最高波次 <b>' + (best || '—') + '</b></span>' +
    '<span class="st">♾ 无尽 <b>' + (eBest || '—') + '</b></span>' +
    '<span class="st">🗺 已解锁 <b>' + unl + '/' + LEVELS.length + '</b></span>' +
    '<span class="st">⭐ 星数 <b>' + stars + '/' + (LEVELS.length * 3) + '</b></span>';
}
function hideAll(){""", '首页战绩函数')

sub("""  hintBar(false); menuPause = false;
  ['startOv','overOv','pauseOv','clearOv','levelsOv','setOv','bookOv'].forEach(function(id){""",
"""  hintBar(false); menuPause = false;
  renderHome();   // 每次收起弹窗（含返回首页）时刷新战绩
  ['startOv','overOv','pauseOv','clearOv','levelsOv','setOv','bookOv','helpOv'].forEach(function(id){""", 'hideAll 收 helpOv + 刷新战绩')

sub("""  on('lvBackBtn', function(){ hideAll(); document.getElementById('startOv').classList.remove('hidden'); });""",
"""  on('lvBackBtn', function(){ hideAll(); document.getElementById('startOv').classList.remove('hidden'); });
  on('helpBtn', function(){ hideAll(); document.getElementById('helpOv').classList.remove('hidden'); SFX.panelOpen(); });
  on('helpBackBtn', function(){ hideAll(); document.getElementById('startOv').classList.remove('hidden'); SFX.panelClose(); });
  on('levelsBtn', function(){ showLevels(); SFX.click(); });""", '玩法/选关按钮绑定')
io.open(P, 'w', encoding='utf-8').write(s)
print('✅ p_i_home 完成')
