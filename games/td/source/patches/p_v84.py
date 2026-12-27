# -*- coding: utf-8 -*-
# 《共鸣之塔》v8.4 历史补丁：选关改为横滑地图节点（可看星数/最佳/锁定／无尽入口），关卡开赛前加 introOv 介绍新敌人，
# 并将各关敌人首次登场表与 intro 文案一起注入；把 startLevel 的收尾改为先 showLevelIntro，点“开始战斗”才继续。
# p 是启动 cwd 下旧 game.html；UTF-8 整读 s，rep 断言整段命中次数后改内存，全部通过末尾写回。只解释历史存档，不执行。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.4 补丁——① 选关界面改为 PVZ 风格可横滑的关卡节点地图（圆形节点、蜿蜒连线、星数/最佳/锁定状态、末尾无尽节点）；② 关卡开赛前新增 #introOv 开幕介绍（本关比上一关新出现的敌人、新手提示、元素天气说明），startLevel 末尾先弹它，点「开始战斗」才真正开打。
# 改了什么（共 7 次 rep()，每次 assert 旧片段恰好命中 1 次）：
#   ① 选关 HTML：把原纵向 #lvList（flex-direction:column）行替换为横滑容器 #lvMapWrap（overflow-x:auto; overflow-y:hidden; -webkit-overflow-scrolling:touch; padding:2px 0 0）包住横向 #lvList（align-items:flex-start; gap:0; padding:6px 22px 12px; min-width:max-content），说明文案改为「通关解锁下一张地图 · 每关波数与敌人配置都不同」，下方加提示「← 左右滑动查看全部 15 张地图 · 点圆形节点进入关卡 →」；
#   ② 在 #overOv 之前插入 #introOv：h1#introTitle「第 1 关」、#introSub、#introBody（max-height:46vh 可滚动）、#introBtn「⚔ 开始战斗」；
#   ③ 在 var SHOP_POOL = [ 之前插入开幕提示逻辑：ENEMY_INTRO_WAVE 手写登场波次表（normal:1、fast:2、armor:4、shield:6、healer:5、splitter:6、bomber:7、elite:8、charger:9、boss:10、thief:12、phase:14、bulwark:16、airdrop:18）；
#      ENEMY_INTRO_ORDER 展示顺序数组（同上的 key 顺序）；levelNewEnemies(idx)：prevMax = idx > 0 ? LEVELS[idx-1].waves : 0，curMax = LEVELS[idx].waves，遍历 ENEMY_INTRO_ORDER 把满足 w > prevMax && w <= curMax 的敌人收入 { key, wave }，按 wave 升序排序返回（即本关区间内首次登场、上一关还没有的怪）；
#      showLevelIntro(idx)：取 L = LEVELS[idx]，设 #introTitle = '第 ' + (idx+1) + ' 关 · ' + (L.name.split('·')[1] || '').trim()；#introSub = L.waves + ' 波 · 初始金币 ' + L.gold + ' · 难度系数 ' + L.diff；
#      #introBody 渲染「🆕 本关新出现（上一关还没有）」卡片（第 N 波、敌人名、e.fx、e.tip），无新敌人时给「本关没有新敌人 —— 但强度更高、波数更多…」；idx === 0 时追加新手提示（相邻异元素触发元素共鸣、同元素为共振、点塔看伤害与暴击）；所有关卡都追加元素天气说明（第 4 波起每 3 波切换、有得有失、切换前在下一波提示里预告）；
#      最后 running = false; paused = true; 并显示 #introOv（只读数据、不推进波次）；
#   ④ 在 on('talentBtn', …) 之后绑定 on('introBtn')：给 #introOv 加 hidden，running = true; paused = false; last = 0;；⑤ hideAll 的弹层 id 数组追加 'introOv'（旧数组为 startOv/overOv/pauseOv/clearOv/levelsOv/setOv/bookOv/helpOv）；
#   ⑥ startLevel 末尾：在 `initAudio(); startWave(); updateHud(); updateWaveInfo();` 后追加 showLevelIntro(i);（锚点带 `}` 与「/* 无尽模式：地图固定用第 1 关」注释，确保只插在 startLevel 收尾）；
#   ⑦ showLevels 的 #lvList 渲染整块替换为节点地图：对每个 LEVELS[i] 计算 locked = i >= prog.unlocked、best、st，yOff = Math.round(Math.sin(i * 0.85) * 32) 做上下蜿蜒，节点 div 宽 84、margin-top = 46 + yOff；圆形按钮 56×56（锁定灰、已得星金色、未通关绿色），文字为 🔒 或 i+1，title 带关卡名/波数/初始金币/最佳；下方依次是星数行（有星显示 starStr(st)，未通关显示「未通关」）、名字（L.name.split('·')[1] || L.name）、波数；收集进 nodes；
#      无尽节点：u = endlessUnlocked()、eb = endlessBest()、svNow = loadEndlessSave()；62×62 圆按钮 #endlessBtn（♾ 或 🔒），title「无尽模式：波次无上限」，点击：u && svNow → resumeEndless()，否则 u → startEndless()；下方显示「最高 N 波」或「存到 N 波」、名字「继续无尽」或「无尽模式」、底部「无上限」或「需先通关第 1 关」；
#      相邻节点之间插入连线 div（宽 22、高 3、margin-top = round((prevTop + curTop) / 2 + 26)、蓝色渐变）；最后 setTimeout 40ms 把 #lvMapWrap 滚到当前进度关卡：target = Math.min(Math.max(0, prog.unlocked - 1), LEVELS.length - 1)，w.scrollLeft = Math.max(0, nodes[target].offsetLeft - w.clientWidth / 2 + 40)。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v84.py（脚本读写相对路径 p='game.html'）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含 p_a4（星数/无尽基础与选关）、p_j_save（loadEndlessSave/resumeEndless）、p_h_tutorial（talentBtn 行在 p_v82b 里、开始前 state）、p_v82b（on('talentBtn', …) 行）、p_v80a/p_v81/p_v83（无尽与天气说明涉及的数据）、p_v82b（openTalents）等前序补丁。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；7 处全通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。
# 改版注意：ENEMY_INTRO_WAVE 是手写展示表，必须与 waveComp() 的登场条件同步（改波次规则时两边一起改）；introBtn 的恢复与 showLevelIntro 里的暂停必须成对，否则点「开始战斗」后游戏不跑或一直暂停；#introOv 已加入 hideAll；v8.19 的 p_v819 后来把 startLevel 收尾改为按模式分流（普通关卡 showLevelIntro，无尽 showEndlessIntro）。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 替换全局 s 中恰好 cnt 次的 old 为 new，label 仅用于日志，无返回值；assert 失败时不落盘。
    # 选关地图、intro 弹层与其按钮/hideAll/开局调用配套，漏接会造成界面卡住或看不到新敌人提示。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ① 选关界面 HTML → 横滑地图容器
# 把旧纵向 lvList 外层包进 overflow-x:auto 的 lvMapWrap，保留 id=lvList 及原弹层结构；只改 HTML/CSS 骨架，地图节点由后续 JS 重建。
rep("""  <div class="sub">通关后解锁下一张地图 · 每关波数/初始金币不同</div>
  <div id="lvList" style="display:flex;flex-direction:column;gap:8px;width:100%;max-width:320px;"></div>""",
"""  <div class="sub" style="font-size:11.5px">通关解锁下一张地图 · 每关波数与敌人配置都不同</div>
  <div id="lvMapWrap" style="width:100%;overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;padding:2px 0 0;">
    <div id="lvList" style="display:flex;align-items:flex-start;gap:0;padding:6px 22px 12px;min-width:max-content;"></div>
  </div>
  <div class="sub" style="font-size:10.5px;opacity:.72;margin-top:1px;">← 左右滑动查看全部 15 张地图 · 点圆形节点进入关卡 →</div>""", '选关容器改横滑')

# ② 关卡开幕提示 overlay
# 在 overOv 前插 introOv：#introTitle/introSub/introBody 放本关说明，#introBtn 由后面绑定开始战斗；不能改变旧弹层 id/顺序。
rep("""<div class="ov hidden" id="overOv">""",
"""<div class="ov hidden" id="introOv">
  <h1 id="introTitle" style="font-size:24px">第 1 关</h1>
  <div class="sub" id="introSub" style="font-size:12.5px">波数 / 初始金币</div>
  <div id="introBody" style="text-align:left;width:100%;max-width:420px;max-height:46vh;overflow-y:auto;margin:6px 0;"></div>
  <button class="btn" id="introBtn" style="padding:12px 40px;font-size:16px;letter-spacing:2px;border-color:rgba(140,240,180,.6);background:linear-gradient(180deg,rgba(20,90,66,.95),rgba(12,54,40,.95));color:#c8ffe4;">⚔ 开始战斗</button>
</div>
<div class="ov hidden" id="overOv">""", '开幕提示 overlay')

# ③ 关卡开幕提示：本关相对上一关新增的东西
# 在 SHOP_POOL 前插入 ENEMY_INTRO_WAVE/ORDER、levelNewEnemies、showLevelIntro。前者是按旧版生成规则手写的展示表；
# levelNewEnemies 取 (上一关波数, 本关波数] 首次出现的敌人并按波次排序；showLevelIntro 只读 LEVELS/ENEMIES 填说明并暂停，
# 首关另加新手提示，所有关卡都介绍第 4 波起天气；它不是开怪逻辑，波次数据变动时必须同步表和 waveComp。
rep("""var SHOP_POOL = [""",
"""/* ===== v8.4 关卡开幕提示 =====
   毛毛要求：每关开始前把「这一关比上一关多出来的东西」讲清楚（新敌人/新机制）。
   下面的登场波次表与 waveComp() 里的条件保持同步 —— 改那里记得同步这里。 */
var ENEMY_INTRO_WAVE = {
  normal:1, fast:2, armor:4, shield:6,
  healer:5, splitter:6, bomber:7, elite:8, charger:9,
  boss:10, thief:12, phase:14, bulwark:16, airdrop:18
};
var ENEMY_INTRO_ORDER = ['normal','fast','armor','shield','healer','splitter','bomber','elite','charger','boss','thief','phase','bulwark','airdrop'];
/* 返回「本关区间内首次登场、而上一关区间里没有」的敌人列表 */
function levelNewEnemies(idx){
  var prevMax = idx > 0 ? LEVELS[idx - 1].waves : 0;
  var curMax = LEVELS[idx].waves;
  var out = [];
  for (var i = 0; i < ENEMY_INTRO_ORDER.length; i++){
    var k = ENEMY_INTRO_ORDER[i], w = ENEMY_INTRO_WAVE[k];
    if (w > prevMax && w <= curMax) out.push({ key:k, wave:w });
  }
  out.sort(function(a, b){ return a.wave - b.wave; });
  return out;
}
function showLevelIntro(idx){
  var L = LEVELS[idx];
  document.getElementById('introTitle').textContent = '第 ' + (idx + 1) + ' 关 · ' + (L.name.split('·')[1] || '').trim();
  document.getElementById('introSub').textContent = L.waves + ' 波 · 初始金币 ' + L.gold + ' · 难度系数 ' + L.diff;
  var news = levelNewEnemies(idx), h = '';
  if (news.length){
    h += '<div style="font-size:12.5px;font-weight:700;color:#ffd76a;margin:2px 0 5px;">🆕 本关新出现（上一关还没有）</div>';
    news.forEach(function(n){
      var e = ENEMIES[n.key];
      h += '<div style="display:flex;gap:8px;align-items:flex-start;padding:7px 9px;border-radius:10px;background:rgba(22,32,56,.8);'
        + 'border:1px solid rgba(255,200,110,.28);margin-bottom:5px;">'
        + '<span style="flex:0 0 auto;font-size:11px;color:#8fb4dc;padding-top:1px;">第' + n.wave + '波</span>'
        + '<span style="flex:1;min-width:0;">'
        + '<b style="font-size:13.5px;color:' + e.color + '">' + e.name + '</b>'
        + '<span style="display:block;font-size:11.5px;color:#c8d8ee;line-height:1.45;">' + (e.fx || '') + '</span>'
        + (e.tip ? '<span style="display:block;font-size:11px;color:#7cf5c0;line-height:1.4;">→ ' + e.tip + '</span>' : '')
        + '</span></div>';
    });
  } else {
    h += '<div style="font-size:12.5px;color:#9fc4f0;padding:8px 10px;border-radius:10px;background:rgba(22,32,56,.7);">'
      + '本关没有新敌人 —— 但强度更高、波数更多，注意把塔升级和凑共鸣。</div>';
  }
  if (idx === 0){
    h += '<div style="font-size:11.5px;color:#8fb4dc;margin-top:8px;line-height:1.5;">💡 新手提示：相邻放不同元素的塔会触发<b>元素共鸣</b>；'
      + '同元素相邻则是<b>共振</b>。点已建好的塔可以看到每发伤害与暴击伤害。</div>';
  }
  h += '<div style="font-size:11.5px;color:#ffd76a;margin-top:8px;line-height:1.5;">🌤 <b>元素天气</b>：第 4 波起每 3 波切换一次，'
    + '会给战场带来「有得有失」的加成（例如灼热让火塔变强、冰塔变弱），切换前会在「下一波」提示里预告。</div>';
  document.getElementById('introBody').innerHTML = h;
  running = false; paused = true;
  document.getElementById('introOv').classList.remove('hidden');
}
var SHOP_POOL = [""", '开幕提示逻辑')

# ④ 按钮绑定 + hideAll 收纳
# introBtn 点击关闭 introOv、置运行、恢复广播/清 last；hideAll 数组追加 introOv。旧游戏原本在 startLevel 就运行，现在需点按钮才开打。
rep("  on('talentBtn', function(){ openTalents(); });   /* v8.2 转生天赋面板 */",
    "  on('talentBtn', function(){ openTalents(); });   /* v8.2 转生天赋面板 */\n  on('introBtn', function(){                          /* v8.4 关卡开幕提示 → 开始战斗 */\n    document.getElementById('introOv').classList.add('hidden');\n    running = true; paused = false; last = 0;\n  });", '开幕按钮绑定')

rep("  ['startOv','overOv','pauseOv','clearOv','levelsOv','setOv','bookOv','helpOv'].forEach(function(id){",
    "  ['startOv','overOv','pauseOv','clearOv','levelsOv','setOv','bookOv','helpOv','introOv'].forEach(function(id){", 'hideAll 收纳 introOv')

# ⑤ startLevel 末尾调用开幕提示
# 在 startLevel 的 initAudio/startWave/updateHud 后紧接 showLevelIntro(i)；旧结束括号和无尽注释含在锚点内，
# 防止插到普通/无尽之外的其它 start 函数；这里的暂停必须与 introBtn 的恢复成对。
rep("  initAudio(); startWave(); updateHud(); updateWaveInfo();\n}\n/* 无尽模式：地图固定用第 1 关",
    "  initAudio(); startWave(); updateHud(); updateWaveInfo();\n  showLevelIntro(i);                                  /* v8.4：关卡开幕提示（点「开始战斗」才真正开打） */\n}\n/* 无尽模式：地图固定用第 1 关", 'startLevel 弹开幕')

# ⑥ showLevels 改成 PVZ 风格横滑节点地图
# 整块替换旧线性列表：按 LEVELS 建蜿蜒圆节点，保留 locked/best/stars 判定和点击 startLevel；无尽最后单独一节点，
# 若有存档且解锁点击 resumeEndless，否则 startEndless；用定时器滚到 prog.unlocked 对应进度。整段必须匹配旧列表，
# 否则会破坏选关/加入第二个同名按钮；新增的是 DOM 与排版，不写 prog 或修改关卡链。
rep("""  var wrap = document.getElementById('lvList'); wrap.innerHTML = '';
  for (var i = 0; i < LEVELS.length; i++){
    (function(i){
      var L = LEVELS[i], locked = i >= prog.unlocked;
      var best = prog.best[i] || 0;
      var b = document.createElement('button');
      b.className = 'btn';
      b.style.cssText = 'padding:13px 18px;font-size:15px;letter-spacing:2px;width:100%;'
        + (locked ? 'opacity:.4;background:rgba(40,50,70,.7)' : '');
      var st = prog.stars[i] || 0;            // 已得星数（未通关不显示）
      b.textContent = L.name + '   ' + L.waves + '波' + (best ? '  ★最佳' + best : '')
        + (st > 0 ? '  ' + starStr(st) : '') + (locked ? '   🔒' : '');
      if (st > 0) b.style.color = '#ffd76a';
      if (!locked) b.addEventListener('click', function(e){ e.stopPropagation(); startLevel(i); });
      wrap.appendChild(b);
    })(i);
  }""",
"""  var wrap = document.getElementById('lvList'); wrap.innerHTML = '';
  /* ===== v8.4 关卡地图（PVZ 风格）：可左右滑动的一串关卡节点，上下蜿蜒起伏，节点之间用连线串起来 ===== */
  var nodes = [];
  for (var i = 0; i < LEVELS.length; i++){
    (function(i){
      var L = LEVELS[i], locked = i >= prog.unlocked;
      var best = prog.best[i] || 0, st = prog.stars[i] || 0;
      var yOff = Math.round(Math.sin(i * 0.85) * 32);
      var node = document.createElement('div');
      node.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:1px;width:84px;flex:0 0 auto;'
        + 'margin-top:' + (46 + yOff) + 'px;';
      var b = document.createElement('button');
      b.className = 'btn';
      b.style.cssText = 'width:56px;height:56px;border-radius:50%;padding:0;font-size:18px;font-weight:800;'
        + (locked ? 'opacity:.42;background:rgba(40,50,70,.85);border-color:rgba(120,140,170,.4);'
          : (st > 0 ? 'border-color:rgba(255,210,110,.9);background:linear-gradient(180deg,rgba(150,100,20,.96),rgba(88,54,10,.96));color:#ffe6a8;'
                    : 'border-color:rgba(140,240,180,.7);background:linear-gradient(180deg,rgba(22,86,64,.96),rgba(12,52,40,.96));color:#c8ffe4;'));
      b.textContent = locked ? '🔒' : String(i + 1);
      b.title = L.name + ' · ' + L.waves + ' 波 · 初始金币 ' + L.gold + (best ? ' · 最佳 ' + best + ' 波' : '');
      if (!locked) b.addEventListener('click', function(e){ e.stopPropagation(); startLevel(i); });
      node.appendChild(b);
      var sn = document.createElement('div');
      sn.style.cssText = 'font-size:10px;height:13px;color:#ffd76a;letter-spacing:1px;';
      sn.textContent = st > 0 ? starStr(st) : (locked ? '' : '未通关');
      node.appendChild(sn);
      var nm = document.createElement('div');
      nm.style.cssText = 'font-size:10px;color:#9fc4f0;white-space:nowrap;';
      nm.textContent = (L.name.split('·')[1] || L.name).trim();
      node.appendChild(nm);
      var wv = document.createElement('div');
      wv.style.cssText = 'font-size:9px;color:#7d8ba3;';
      wv.textContent = L.waves + '波';
      node.appendChild(wv);
      nodes.push(node);
    })(i);
  }
  /* 无尽模式作为地图末尾的「终局节点」 */
  (function(){
    var u = endlessUnlocked(), eb = endlessBest(), svNow = loadEndlessSave();
    var node = document.createElement('div');
    node.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:1px;width:92px;flex:0 0 auto;margin-top:52px;';
    var b = document.createElement('button');
    b.className = 'btn'; b.id = 'endlessBtn';
    b.style.cssText = 'width:62px;height:62px;border-radius:50%;padding:0;font-size:22px;font-weight:800;'
      + (u ? 'border-color:rgba(255,200,90,.85);background:linear-gradient(180deg,rgba(160,96,18,.96),rgba(96,54,10,.96));color:#ffe6a8;'
           : 'opacity:.42;background:rgba(40,50,70,.85);border-color:rgba(120,140,170,.4);');
    b.textContent = u ? '♾' : '🔒';
    b.title = '无尽模式：波次无上限' + (eb > 0 ? ' · 最高 ' + eb + ' 波' : '');
    if (u && svNow) b.addEventListener('click', function(e){ e.stopPropagation(); resumeEndless(); });
    else if (u) b.addEventListener('click', function(e){ e.stopPropagation(); startEndless(); });
    node.appendChild(b);
    var sn = document.createElement('div');
    sn.style.cssText = 'font-size:10px;height:13px;color:#ffd76a;';
    sn.textContent = eb > 0 ? ('最高' + eb + '波') : (svNow ? ('存到' + svNow.wave + '波') : '');
    node.appendChild(sn);
    var nm = document.createElement('div');
    nm.style.cssText = 'font-size:10.5px;color:#ffd08a;white-space:nowrap;font-weight:700;';
    nm.textContent = svNow && u ? '继续无尽' : '无尽模式';
    node.appendChild(nm);
    var wv = document.createElement('div');
    wv.style.cssText = 'font-size:9px;color:#7d8ba3;';
    wv.textContent = u ? '无上限' : '需先通关第 1 关';
    node.appendChild(wv);
    nodes.push(node);
  })();
  /* 节点之间画连线（垂直位置取两侧节点中点，形成蜿蜒路径感） */
  for (var n = 0; n < nodes.length; n++){
    if (n > 0){
      var prevTop = parseFloat(nodes[n - 1].style.marginTop) || 0;
      var curTop = parseFloat(nodes[n].style.marginTop) || 0;
      var link = document.createElement('div');
      link.style.cssText = 'flex:0 0 auto;width:22px;height:3px;border-radius:2px;margin-top:'
        + Math.round((prevTop + curTop) / 2 + 26) + 'px;'
        + 'background:linear-gradient(90deg,rgba(140,200,255,.28),rgba(140,200,255,.62));';
      wrap.appendChild(link);
    }
    wrap.appendChild(nodes[n]);
  }
  /* 打开时自动滚到「当前进度」那一关（不用手动划半天） */
  setTimeout(function(){
    var w = document.getElementById('lvMapWrap');
    if (!w) return;
    var target = Math.min(Math.max(0, prog.unlocked - 1), LEVELS.length - 1);
    if (nodes[target]) w.scrollLeft = Math.max(0, nodes[target].offsetLeft - w.clientWidth / 2 + 40);
  }, 40);""", 'PVZ 风格关卡地图')
io.open(p,'w',encoding='utf-8').write(s)
print('--- v8.4 地图与开幕提示补丁完成 ---')
