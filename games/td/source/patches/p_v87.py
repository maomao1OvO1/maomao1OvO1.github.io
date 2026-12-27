# -*- coding: utf-8 -*-
# 《共鸣之塔》v8.7 历史补丁，目标 p 为启动 cwd 下旧单文件 game.html；UTF-8 整读 s，rep 先 assert 整段恰好 cnt 次
# （三处新局入口重置用 cnt=2）再改内存，全部成功才写回。关键替换及原因：
# ① buffOv 标题/副标题加 buffTitle/buffSub（不改结构），结束界面在 againBtn 前加 retryBtn；
# ② 在套装块前插 ARCHETYPES 六种计分器、archetypeNow/countTowersOf、rerollLeft=3/banLeft=2、bannedIds/curPicks/banMode 与
#    resetDraftTools/addDraftTools。流派分只看现有 BUFFS/SET_COUNT/塔数，不直接改战斗；抽卡工具次数属于本局草稿，新局要清空；
# ③ pickBuffs(n,excludeIds) 的 okCard 同时滤掉本局禁卡与本次排除三张；专属池、通用池及空专属兜底分别处理，漏一处会抽到禁用卡；
# ④ showBuffChoices 记录 curPicks，卡面显示流派倾向并给三卡点击加禁卡分支（写 bannedIds、扣次数、清模式、重抽）；
# ⑤ 把原商店入口换成 toolRow 三按钮：换一批将当前三张 id 装 ex 后 showBuffChoices(ex)，禁卡仅切 banMode，商店仍 openShop；
#    同时改签名透传 excludeIds，签名与调用配套；每过5波在契约前 addDraftTools，两处开局 resetDraftTools，防止跨局继承；
# ⑥ 旧无尽奖励改为>=50 波 floor(wave/10)，低波 floor(wave/20) 且只给>0，星核只加不扣；retryBtn 按 endless 重开并 hideAll。
# p_v812 之后会修“仅切禁卡模式时又重抽”的坑；p_v826 再处理从商店返回复用原卡。本文件是历史阶段，不运行。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.7 肉鸽闭环补强——强化卡界面加入「换一批（刷新次数每局 3 次、每过 5 波补 1 次）」「禁一张（每局 2 次，本局不再出现该卡）」，顶部显示「当前流派倾向」；结束界面新增「🔁 立刻重开本关」；无尽转生星核在不足 50 波时也按每 20 波 1 颗给（失败不再白打）。
# 改了什么（共 14 次 rep() 调用，其中 1 次 cnt=2；每次 assert 旧片段恰好命中 cnt 次）：
#   ① #buffOv 的 `<h1>选择强化</h1>` 改为 `<h1 id="buffTitle">`、`<div class="sub">…</div>` 改为 `<div class="sub" id="buffSub">`（用于动态显示流派与剩余次数，不改结构、不新增子元素）；
#   ② 结束界面在 #againBtn 之前新增 #retryBtn「🔁 立刻重开本关」（绿色渐变）；
#   ③ 在 `/* ===== v8.6 元素套装卡（构筑联动）=====` 之前插入：rerollLeft = 3, banLeft = 2, bannedIds = {}, curPicks = [], banMode = false；
#      resetDraftTools()（五者恢复初值）、addDraftTools()（rerollLeft += 1）；ARCHETYPES 六种流派计分器（🔥 灼烧流：SET_COUNT.fire + SET_COUNT.poison + min(3, floor(dotAdd / 0.3)) + min(3, floor(splashDmg / 0.4))；⚡ 连锁流：SET_COUNT.thunder + countTowersOf('thunder') + min(4, floor((rate - 1) / 0.2))；
#      ❄️ 永冻流：SET_COUNT.ice + countTowersOf('ice') + min(3, floor(slowAdd / 0.3))；🎯 暴击流：min(4, floor(crit / 0.12)) + SET_COUNT.sniper + min(2, floor(bossDmg / 0.4))；💰 经济流：min(4, floor(interest / 0.08)) + min(2, floor((gold - 1) / 0.35)) + min(2, floor(costCut / 0.15))；🏰 塔海流：min(6, floor(towers.length / 6))）；
#      countTowersOf(elem)（同元素塔数，封顶 3）；archetypeNow()（遍历取最高分者，分数 <= 0 返回 { name:'未成型', … }）；只读 BUFFS / SET_COUNT / towers，不改战斗；
#   ④ pickBuffs(n) 改为 pickBuffs(n, excludeIds)：ex = excludeIds || {}；okCard = function(b){ return !bannedIds[b.id] && !ex[b.id]; }；专属池两条 filter 加 `&& okCard(b)`（最后一条兜底 `experts = BUFF_POOL.filter(function(b){ return b.elKey; })` 保持不变，保证总能抽到专属卡）；通用池 `BUFF_POOL.filter(function(b){ return !b.elKey && okCard(b); })`（freshPool 继续排除 pickedIds）；
#   ⑤ showBuffChoices 记录 curPicks = picks.slice()；顶部用 #buffTitle/#buffSub 显示标题（banMode 时「🚫 选一张禁掉（本局不再出现）」否则「选择强化」）与「🎯 当前倾向：… hint … 🔄 换一批 N 次　🚫 禁卡 M 次」；
#      卡牌点击回调在 grantCard(b) 之前插入禁卡分支：if (banMode && banLeft > 0){ bannedIds[b.id] = 1; banLeft--; banMode = false; showTip(...); SFX.upgrade(); showBuffChoices(); return; }；
#      旧单个「🛒 进波间商店」按钮块替换为一行三按钮 #rerollBtn / #banBtn / #shopBtn（flex:1）：
#      #rerollBtn 显示「🔄 换一批 剩 N 次」，点击时 rerollLeft <= 0 提示；否则 rerollLeft--，把 curPicks 的 id 收进 ex，SFX.upgrade(); showBuffChoices(ex); showTip；
#      #banBtn 显示「🚫 禁一张 剩 N 次」，点击时 banLeft <= 0 提示；否则 banMode = !banMode 后直接调用 showBuffChoices() 并 showTip（此处会重抽——就是后来 p_v812 修的「反复重抽」坑）；
#      #shopBtn 显示「🛒 商店 N 金」，点击隐藏 #buffOv 后 openShop()；
#   ⑥ 让「换一批」真的排除当前三张：showBuffChoices() 签名改 showBuffChoices(excludeIds)，`var picks = pickBuffs(3);` 改 `pickBuffs(3, excludeIds)`；#rerollBtn 里 `showBuffChoices();` 改 `showBuffChoices(ex);`；
#   ⑦ 在「/* v8.0 无尽：每 5 波先弹「无尽契约」… */」注释之前插入 addDraftTools();（每过 5 波补 1 次「换一批」）；⑧ 两处开局（cnt=2）在 `SET_COUNT = {};` 行后加 resetDraftTools();；
#   ⑨ 星核结算：旧的 `if (endless && wave >= 50){ gained = Math.floor(wave / 10); addStarcore(gained); }` 改为 `if (endless){ gained = (wave >= 50) ? Math.floor(wave / 10) : Math.floor(wave / 20); if (gained > 0) addStarcore(gained); }`；
#   ⑩ 在 on('talentBtn', …) 之后绑定 on('retryBtn')：if (endless) startEndless(); else startLevel(lvIndex | 0); hideAll();
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v87.py（脚本读写相对路径 p='game.html'）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含 p_a2（buffOv 的标题/副标题行）、p_a4（againBtn 行）、p_v86b（SET_COUNT、grantCard、套装块注释）、p_v82b（星核结算与 talentBtn 绑定）、p_v81（旧商店入口按钮块）、p_v80a（每 5 波无尽契约注释行）以及更早的 BUFF_POOL / pickBuffs（含 builtElemSet、pickedIds、freshPool）等。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；14 处全通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。草稿工具次数只存在内存变量，新局由 resetDraftTools() 重置（两处 cnt=2）。
# 改版注意：本文件的禁卡按钮在切换 banMode 时调用 showBuffChoices() 会重抽三张（p_v812 才改为 updateBuffHead()）；商店返回后的「沿用原三张」由 p_v826 的 reuse 参数处理；BANNED 列表 bannedIds 只在当前局有效，新局清空；流派分只是提示，不参与结算。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 用 new 替换全局 s 中唯一匹配 cnt 次的 old，label 定位，无返回值；AssertionError 时尚未写入。
    # 排除过滤和抽卡工具的每个路径相互关联，漏接某处会重抽、绕过禁卡或把禁用/次数字段带入下一局。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ① 弹层给标题/副标题加 id（用来显示当前流派倾向，不新增子元素以免打乱既有结构）
rep("""<div class="ov hidden" id="buffOv">
  <h1>选择强化</h1>
  <div class="sub">每通过一波就能强化一次 · 越选越强</div>""",
"""<div class="ov hidden" id="buffOv">
  <h1 id="buffTitle">选择强化</h1>
  <div class="sub" id="buffSub">每通过一波就能强化一次 · 越选越强</div>""", 'buffOv 标题加 id')

# ② 结束界面加「立刻重开」
rep("""  <button class="btn" id="againBtn">再来一局</button>""",
"""  <button class="btn" id="retryBtn" style="margin-top:6px;font-size:14px;border-color:rgba(140,240,180,.55);background:linear-gradient(180deg,rgba(20,90,66,.95),rgba(12,54,40,.95));color:#c8ffe4;">🔁 立刻重开本关</button>
  <button class="btn" id="againBtn">再来一局</button>""", '结束界面重开按钮')

# ③ 流派识别 + 抽卡可控工具（刷新 / 禁卡）
rep("""/* ===== v8.6 元素套装卡（构筑联动）=====""",
"""/* ===== v8.7 肉鸽闭环补强 =====
   ① 抽卡可控：换一批 + 禁卡（纯随机很劝退，要让玩家觉得「运气重要但我的决策也重要」）
   ② 流派识别：告诉玩家「你现在凑的是什么流派、还差多少」，给构筑一个目标感 */
var rerollLeft = 3, banLeft = 2, bannedIds = {}, curPicks = [], banMode = false;
function resetDraftTools(){ rerollLeft = 3; banLeft = 2; bannedIds = {}; curPicks = []; banMode = false; }
function addDraftTools(){ rerollLeft += 1; }                       /* 每 5 波补一次「换一批」 */
var ARCHETYPES = [
  { name:'🔥 灼烧流', hint:'火塔溅射 + 毒伤叠加',
    score:function(){ return (SET_COUNT.fire || 0) + (SET_COUNT.poison || 0)
      + Math.min(3, Math.floor((BUFFS.dotAdd || 0) / 0.3)) + Math.min(3, Math.floor((BUFFS.splashDmg || 0) / 0.4)); } },
  { name:'⚡ 连锁流', hint:'雷塔链弹 + 攻速堆叠',
    score:function(){ return (SET_COUNT.thunder || 0) + countTowersOf('thunder')
      + Math.min(4, Math.floor((BUFFS.rate - 1) / 0.2)); } },
  { name:'❄️ 永冻流', hint:'减速控场 + 暴击收割',
    score:function(){ return (SET_COUNT.ice || 0) + countTowersOf('ice')
      + Math.min(3, Math.floor((BUFFS.slowAdd || 0) / 0.3)); } },
  { name:'🎯 暴击流', hint:'暴击率堆满 + 狙击点杀',
    score:function(){ return Math.min(4, Math.floor((BUFFS.crit || 0) / 0.12)) + (SET_COUNT.sniper || 0)
      + Math.min(2, Math.floor((BUFFS.bossDmg || 0) / 0.4)); } },
  { name:'💰 经济流', hint:'利息滚雪球 + 塔位折扣',
    score:function(){ return Math.min(4, Math.floor((BUFFS.interest || 0) / 0.08))
      + Math.min(2, Math.floor((BUFFS.gold - 1) / 0.35)) + Math.min(2, Math.floor((BUFFS.costCut || 0) / 0.15)); } },
  { name:'🏰 塔海流', hint:'铺满共鸣阵 + 体系加成',
    score:function(){ return Math.min(6, Math.floor(towers.length / 6)); } }
];
function countTowersOf(elem){
  var n = 0;
  for (var i = 0; i < towers.length; i++) if (towers[i].elem === elem) n++;
  return Math.min(3, n);
}
function archetypeNow(){
  var best = null, bs = -1;
  for (var i = 0; i < ARCHETYPES.length; i++){ var sc = ARCHETYPES[i].score(); if (sc > bs){ bs = sc; best = ARCHETYPES[i]; } }
  if (!best || bs <= 0) return { name:'未成型', hint:'多抽同系卡 / 多建同系塔就会成型', score:0 };
  return { name:best.name, hint:best.hint + '（强度 ' + bs + '）', score:bs };
}
/* ===== v8.6 元素套装卡（构筑联动）=====""", '流派与抽卡工具')

# ④ pickBuffs 支持「排除列表」+ 本局禁卡过滤
rep("""function pickBuffs(n){
  var out = [], i;
  /* —— ① 保底一张炮塔专属强化：只从「玩家已经建了的塔」里抽（没建的塔抽到也白搭）—— */
  var have = builtElemSet();
  var experts = BUFF_POOL.filter(function(b){ return b.elKey && have[b.elKey]; });
  if (!experts.length) experts = BUFF_POOL.filter(function(b){ return b.elKey; });""",
"""function pickBuffs(n, excludeIds){
  var out = [], i;
  var ex = excludeIds || {};
  var okCard = function(b){ return !bannedIds[b.id] && !ex[b.id]; };   /* v8.7：本局禁掉的卡 + 本次刷新要排除的卡 */
  /* —— ① 保底一张炮塔专属强化：只从「玩家已经建了的塔」里抽（没建的塔抽到也白搭）—— */
  var have = builtElemSet();
  var experts = BUFF_POOL.filter(function(b){ return b.elKey && have[b.elKey] && okCard(b); });
  if (!experts.length) experts = BUFF_POOL.filter(function(b){ return b.elKey && okCard(b); });
  if (!experts.length) experts = BUFF_POOL.filter(function(b){ return b.elKey; });""", 'pickBuffs 排除列表')
rep("  var pool = BUFF_POOL.filter(function(b){ return !b.elKey; });\n  var freshPool = pool.filter(function(b){ return !pickedIds[b.id]; });",
    "  var pool = BUFF_POOL.filter(function(b){ return !b.elKey && okCard(b); });\n  var freshPool = pool.filter(function(b){ return !pickedIds[b.id]; });", 'pickBuffs 通用池排除')

# ⑤ 强化卡面板：流派提示 + 换一批 / 禁卡 / 商店（合并成一行，保持子元素数量不变）
rep("""function showBuffChoices(){
  running = false; paused = true;
  var _sb2 = document.getElementById('skipBuffBtn'); if (_sb2) _sb2.style.display = '';   /* 强化卡界面恢复「跳过」 */
  var picks = pickBuffs(3);
  var el = document.getElementById('buffList');
  el.innerHTML = '';""",
"""function showBuffChoices(){
  running = false; paused = true;
  var _sb2 = document.getElementById('skipBuffBtn'); if (_sb2) _sb2.style.display = '';   /* 强化卡界面恢复「跳过」 */
  var picks = pickBuffs(3);
  curPicks = picks.slice();
  var el = document.getElementById('buffList');
  el.innerHTML = '';
  /* v8.7：顶部告诉玩家「现在凑的是什么流派」+ 还剩下多少可控手段 */
  var _bt = document.getElementById('buffTitle'), _bs = document.getElementById('buffSub');
  var _ar = archetypeNow();
  if (_bt) _bt.textContent = banMode ? '🚫 选一张禁掉（本局不再出现）' : '选择强化';
  if (_bs) _bs.innerHTML = '🎯 当前倾向：<b style="color:#ffd76a">' + _ar.name + '</b>　<span style="font-size:11px;color:#9fc4f0">'
    + _ar.hint + '</span><br><span style="font-size:10.5px;color:#7d8ba3;">🔄 换一批 ' + rerollLeft + ' 次　🚫 禁卡 ' + banLeft + ' 次</span>';""", '强化卡面板顶部流派')

rep("""    btn.addEventListener('click', function(ev){
      ev.stopPropagation();
      grantCard(b);                            /* v8.6：走统一入口（含套装计数） */""",
"""    btn.addEventListener('click', function(ev){
      ev.stopPropagation();
      if (banMode && banLeft > 0){             /* v8.7 禁卡模式：点哪张就禁掉哪张，然后重抽 */
        bannedIds[b.id] = 1; banLeft--; banMode = false;
        showTip('已禁掉「' + b.name + '」，本局不再出现（还剩 ' + banLeft + ' 次）');
        SFX.upgrade(); showBuffChoices(); return;
      }
      grantCard(b);                            /* v8.6：走统一入口（含套装计数） */""", '禁卡模式点击')

rep("""  /* v8.1：强化卡界面追加「波间商店」入口（金币有出口；逛完回来继续选卡） */
  var shopBtn = document.createElement('button');
  shopBtn.className = 'btn';
  shopBtn.style.cssText = 'padding:10px 14px;font-size:13px;width:100%;margin-top:7px;';
  shopBtn.innerHTML = '🛒 进波间商店（花金币换即时战力）　<span style="color:#ffd76a">' + goldText() + ' 金</span>';
  shopBtn.addEventListener('click', function(ev){
    ev.stopPropagation();
    document.getElementById('buffOv').classList.add('hidden');
    openShop();
  });
  el.appendChild(shopBtn);""",
"""  /* v8.1 商店入口 ｜ v8.7 追加「换一批」「禁一张」（合并成一行，避免撑高面板） */
  var toolRow = document.createElement('div');
  toolRow.style.cssText = 'display:flex;gap:6px;width:100%;margin-top:7px;';
  var rerollBtn = document.createElement('button');
  rerollBtn.className = 'btn';
  rerollBtn.id = 'rerollBtn';
  rerollBtn.style.cssText = 'flex:1;padding:9px 6px;font-size:12.5px;'
    + (rerollLeft > 0 ? '' : 'opacity:.45;');
  rerollBtn.innerHTML = '🔄 换一批<br><span style="font-size:10.5px;color:#9fc4f0">剩 ' + rerollLeft + ' 次</span>';
  rerollBtn.addEventListener('click', function(ev){
    ev.stopPropagation();
    if (rerollLeft <= 0){ showTip('没有「换一批」次数了（每 5 波会补充 1 次）'); return; }
    rerollLeft--;
    var ex = {};
    curPicks.forEach(function(c){ ex[c.id] = 1; });     /* 本次刷新排除当前这 3 张，避免换了个寂寞 */
    SFX.upgrade(); showBuffChoices();
    showTip('已换一批（还剩 ' + rerollLeft + ' 次）');
  });
  var banBtn = document.createElement('button');
  banBtn.className = 'btn';
  banBtn.id = 'banBtn';
  banBtn.style.cssText = 'flex:1;padding:9px 6px;font-size:12.5px;'
    + (banLeft > 0 ? '' : 'opacity:.45;');
  banBtn.innerHTML = '🚫 禁一张<br><span style="font-size:10.5px;color:#9fc4f0">剩 ' + banLeft + ' 次</span>';
  banBtn.addEventListener('click', function(ev){
    ev.stopPropagation();
    if (banLeft <= 0){ showTip('没有「禁卡」次数了'); return; }
    banMode = !banMode;
    showBuffChoices();
    showTip(banMode ? '点一张卡把它禁掉（本局不再出现）' : '已取消');
  });
  var shopBtn = document.createElement('button');
  shopBtn.className = 'btn';
  shopBtn.style.cssText = 'flex:1;padding:9px 6px;font-size:12.5px;';
  shopBtn.innerHTML = '🛒 商店<br><span style="font-size:10.5px;color:#ffd76a">' + goldText() + ' 金</span>';
  shopBtn.addEventListener('click', function(ev){
    ev.stopPropagation();
    document.getElementById('buffOv').classList.add('hidden');
    openShop();
  });
  toolRow.appendChild(rerollBtn); toolRow.appendChild(banBtn); toolRow.appendChild(shopBtn);
  el.appendChild(toolRow);""", '工具行（换一批/禁卡/商店）')

# 换一批要真的排除当前三张 → showBuffChoices 支持排除参数
rep("""function showBuffChoices(){
  running = false; paused = true;
  var _sb2 = document.getElementById('skipBuffBtn'); if (_sb2) _sb2.style.display = '';   /* 强化卡界面恢复「跳过」 */
  var picks = pickBuffs(3);
  curPicks = picks.slice();""",
"""function showBuffChoices(excludeIds){
  running = false; paused = true;
  var _sb2 = document.getElementById('skipBuffBtn'); if (_sb2) _sb2.style.display = '';   /* 强化卡界面恢复「跳过」 */
  var picks = pickBuffs(3, excludeIds);
  curPicks = picks.slice();""", 'showBuffChoices 支持排除')
rep("""    rerollLeft--;
    var ex = {};
    curPicks.forEach(function(c){ ex[c.id] = 1; });     /* 本次刷新排除当前这 3 张，避免换了个寂寞 */
    SFX.upgrade(); showBuffChoices();""",
"""    rerollLeft--;
    var ex = {};
    curPicks.forEach(function(c){ ex[c.id] = 1; });     /* 本次刷新排除当前这 3 张，避免换了个寂寞 */
    SFX.upgrade(); showBuffChoices(ex);""", '刷新传排除列表')

# ⑥ 每 5 波补一次「换一批」
rep("      /* v8.0 无尽：每 5 波先弹「无尽契约」（三选一，代价与收益并存），选完接着选强化卡 */",
    "      addDraftTools();          /* v8.7：每过 5 波补 1 次「换一批」 */\n      /* v8.0 无尽：每 5 波先弹「无尽契约」（三选一，代价与收益并存），选完接着选强化卡 */", '每5波补刷新')

# ⑦ 每局重置工具次数
rep("  SET_COUNT = {};                                     /* v8.6：新一局重新累计套装进度 */",
    "  SET_COUNT = {};                                     /* v8.6：新一局重新累计套装进度 */\n  resetDraftTools();                                  /* v8.7：重置「换一批 / 禁卡」次数与本局禁卡表 */", '开局重置工具', cnt=2)

# ⑧ 失败也给星核（不到 50 波也不白打）+ 快速重开
rep("""  /* ===== v8.2 转生：无尽撑到 50 波起，每 10 波换 1 星核 ===== */
  var gained = 0;
  if (endless && wave >= 50){ gained = Math.floor(wave / 10); addStarcore(gained); }""",
"""  /* ===== v8.2 转生：无尽撑到 50 波起，每 10 波换 1 星核 =====
     v8.7：不到 50 波也按每 20 波 1 颗给（失败不再白打 —— 肉鸽的长线钩子） */
  var gained = 0;
  if (endless){
    gained = (wave >= 50) ? Math.floor(wave / 10) : Math.floor(wave / 20);
    if (gained > 0) addStarcore(gained);
  }""", '失败也给星核')
rep("  on('talentBtn', function(){ openTalents(); });   /* v8.2 转生天赋面板 */",
    "  on('talentBtn', function(){ openTalents(); });   /* v8.2 转生天赋面板 */\n  on('retryBtn', function(){                          /* v8.7 失败后立刻重开（不用回首页重新点） */\n    if (endless) startEndless(); else startLevel(lvIndex | 0);\n    hideAll();\n  });", '快速重开绑定')
io.open(p,'w',encoding='utf-8').write(s)
print('--- v8.7 补丁完成 ---')
