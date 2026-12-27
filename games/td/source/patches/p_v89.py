# -*- coding: utf-8 -*-
# 《共鸣之塔》v8.9 历史补丁，p 为启动 cwd 下旧单文件 game.html，非当前 src/；UTF-8 整读 s，rep 逐段 assert 恰好 cnt 次后改内存，
# 两处开局清理保持 cnt=2，全部通过才最后写回。关键替换与副作用：
# ① 在 v8.8 词缀块前插每日状态/函数：todaySeed 用本地年月日拼数字；buildDailyMods 由 seed 决定当日天气（WEATHER_KEYS 取余）、
#    关（seed%LEVELS.length）、血量1.00~1.40/金币1.00~1.45/数量偶+20% 的固定修正；dailyDesc 只拼展示，dailyDoneToday 比较
#    prog.daily；startDaily 先 startLevel(m.lv) 再锁 WX_LOCK、把 m 的修正写入 PACT 并清 elemCache，参数 fromNode 未用；
# ② levelClear 开头按 isDaily 结算：只在今日未领时按 2+floor(hp/5) 加星核并写 prog.daily，改提示文字；重复通关不再给，非每日无影响；
# ③ 在 resetDraftTools 后清 isDaily，并按 window.__WX_KEEP 决定是否清 WX_LOCK，cnt=2 保证教学/普通两处都接，避免当日状态残留；
# ④ 选关地图末尾节点 IIFE 在连线前加入，读今天 seed/mod/打卡状态生成按钮和“今日/已通关”文案，点击 startDaily(true)，只推入 nodes。
# 日期由设备本地时间决定，只写目标页面的 prog/localStorage，不涉及在线同步或当前仓库。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.9 每日挑战（含种子）——每天按设备本地日期生成一个固定种子，决定当日锁定的天气、指定关卡与敌人血量/金币/数量修正；通关当天首次可获得星核奖励；选关地图末尾新增「每日挑战」节点。
# 改了什么（共 4 次 rep() 调用，其中 1 次 cnt=2；每次 assert 旧片段恰好命中 cnt 次）：
#   ① 在 `/* ===== v8.8 敌人词缀 ===== */` 之前插入每日挑战实现：isDaily = false、dailySeed = 0、dailyMods = null；
#      todaySeed()：本地时间 d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate()（如 20261227 这样的数字）；
#      buildDailyMods(seed)：weather = WEATHER_KEYS[seed % WEATHER_KEYS.length]（按种子取当日锁定天气）；hp = 1 + (seed % 5) * 0.10（1.00~1.40，敌人血量倍率）；gold = 1 + ((Math.floor(seed / 7) % 4) * 0.15)（1.00~1.45，击杀金币倍率）；count = (seed % 3 === 0) ? 1.20 : 1.0（敌人数量偶 +20%）；lv = seed % LEVELS.length（指定关卡下标）；返回 { weather, hp, gold, count, lv }；
#      dailyDesc(m)：拼「icon 天气锁定「name」　敌人血量 ×hp　击杀金币 ×gold（若 count > 1 再加 敌人数量 ×count）」；
#      dailyDoneToday()：prog.daily === String(todaySeed())（当天是否已领奖）；startDaily(fromNode)（fromNode 参数未使用）：设 dailySeed = todaySeed()、m = buildDailyMods(dailySeed)、dailyMods = m、isDaily = true；
#      先 startLevel(m.lv) 正常开局（会重置天气/契约/套装等），再设 WX_LOCK = m.weather（锁定天气）、PACT.hp = m.hp、PACT.gold = m.gold、PACT.count = m.count，并清空 elemCache = {}；把 #lvName 文本改为「📅 每日挑战」，showBanner('📅 每日挑战 #' + dailySeed)，showTip 显示今日修正与（今年已领过 / 通关可得星核）；
#   ② levelClear 开头在 `bgmSetVol(0.30);` 之后插入每日结算：if (isDaily){ 取 #clearNewRec；若 !dailyDoneToday()：gain = 2 + Math.floor(hp / 5)，addStarcore(gain)，prog.daily = String(todaySeed())，#clearNewRec 写「📅 每日挑战完成！获得 N 星核（累计 M）」，并飘「📅 每日挑战 +N 星核」；
#      否则 #clearNewRec 写「📅 今天的每日挑战已领过奖励（dailySeed）」；最后 isDaily = false；}；
#   ③ 两处开局（cnt=2）在 `resetDraftTools(); /* v8.7… */` 行后追加：`isDaily = false; if (typeof WX_LOCK !== 'undefined' && !window.__WX_KEEP) WX_LOCK = false;`（普通开局清掉每日挑战残留；window.__WX_KEEP 用于需要保留锁定天气的场合）；
#   ④ showLevels 的节点地图末尾（在「节点之间画连线」注释之前）加入每日挑战节点 IIFE：ds = todaySeed()、dm = buildDailyMods(ds)、done = dailyDoneToday()；节点 div 宽 96、margin-top 46；圆形按钮 62×62（id 'dailyBtn'，粉色渐变），文字 '📅'，title = '每日挑战 #' + ds + '：' + dailyDesc(dm)，点击 stopPropagation 后 startDaily(true)；下方依次显示「已通关」或「今日」、「每日挑战」、'#' + String(ds).slice(4)（种子后四位，即月日）；把节点 push 进 nodes。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v89.py（脚本读写相对路径 p='game.html'）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含 p_v83（WEATHERS / WEATHER_KEYS）、p_v80a（PACT）、p_v82b（addStarcore / starcore）、p_v84（选关节点地图与「节点之间画连线」注释、levelClear 相关）、p_v87（resetDraftTools 行与注释）、以及 WX_LOCK 与 window.__WX_KEEP 相关的天气锁定补丁（不在本文件内）。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；4 处全通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。游戏运行时写 prog.daily（随存档保存）与 td_starcore（星核），不联网；日期取用户设备本地时间，修改系统日期/时区会改变种子与「今日已领」判断。
# 阅读提示（仅按代码可见行为）：startDaily 先设 isDaily = true 再调用 startLevel(m.lv)，而 startLevel 内部就是 ③ 那两处重置之一（会把 isDaily 置回 false）；startDaily 之后只重设了 WX_LOCK 与 PACT，没有再写 isDaily = true——按本文件可见的代码顺序，每日挑战的 isDaily 会被开局重置清掉，levelClear 的每日结算分支可能不会触发（需结合完整运行时与后续补丁核对；本轮只记录不改代码）。
# 改版注意：startDaily 依赖 window.__WX_KEEP 让 startLevel 里不清 WX_LOCK（本仓库其余补丁是否设置该标记需另查）；每日修正是把倍率直接写进 PACT 全局对象，所以无尽契约面板/左侧信息栏也会把它们当契约减益显示；同日重复通关只结算一次，其他日期自动失效。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 用 new 替换全局 s 中恰好 cnt 次的 old，label 是日志，无返回值；计数 AssertionError 时原文件未写。
    # 每日种子/奖励/清标记/地图入口依赖旧版 WX_LOCK、startLevel 及新局重置，漏点会沿用挑战或重复发奖品。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ① 每日挑战系统
rep("""/* ===== v8.8 敌人词缀 =====""",
"""/* ===== v8.9 每日挑战（含种子）=====
   毛毛发的方案里「短局 + 长线、每日挑战、种子分享」那一条。
   每天一个固定种子：固定天气 + 固定的敌人/经济修正 + 指定的关卡；
   通关给星核（当天首次通关才给），同一天所有玩家的挑战完全相同 → 可分享、可比拼。 */
var isDaily = false, dailySeed = 0, dailyMods = null;
function todaySeed(){
  var d = new Date();
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}
function buildDailyMods(seed){
  var ws = WEATHER_KEYS[seed % WEATHER_KEYS.length];
  var hp = 1 + ((seed % 5) * 0.10);              /* 敌人血量 1.00 ~ 1.40 */
  var gold = 1 + ((Math.floor(seed / 7) % 4) * 0.15);  /* 金币 1.00 ~ 1.45（给点补偿） */
  var cnt = (seed % 3 === 0) ? 1.20 : 1.0;       /* 敌人数量偶尔 +20% */
  return { weather: ws, hp: hp, gold: gold, count: cnt, lv: seed % LEVELS.length };
}
function dailyDesc(m){
  return WEATHERS[m.weather].icon + ' 天气锁定「' + WEATHERS[m.weather].name + '」'
    + '　敌人血量 ×' + m.hp.toFixed(2)
    + '　击杀金币 ×' + m.gold.toFixed(2)
    + (m.count > 1 ? '　敌人数量 ×' + m.count.toFixed(2) : '');
}
function dailyDoneToday(){
  return prog.daily === String(todaySeed());
}
function startDaily(fromNode){
  dailySeed = todaySeed();
  var m = buildDailyMods(dailySeed);
  dailyMods = m;
  isDaily = true;
  startLevel(m.lv);                       /* 先正常开局（会重置天气/契约/套装等） */
  WX_LOCK = m.weather;                    /* 再套上挑战规则：天气锁定 */
  PACT.hp = m.hp;                         /* 敌人血量修正 */
  PACT.gold = m.gold;                     /* 金币修正 */
  PACT.count = m.count;                   /* 数量修正 */
  elemCache = {};
  var tipEl = document.getElementById('lvName');
  if (tipEl) tipEl.textContent = '📅 每日挑战';
  showBanner('📅 每日挑战 #' + dailySeed);
  showTip('今日挑战：' + dailyDesc(m) + (dailyDoneToday() ? '（今天已领过奖励，重打不再给星核）' : '　通关可得星核'));
}
/* ===== v8.8 敌人词缀 =====""", '每日挑战系统')

# ② 通关时结算每日挑战奖励
rep("""function levelClear(){
  running = false; paused = false;
  bgmSetVol(0.30);""",
"""function levelClear(){
  running = false; paused = false;
  bgmSetVol(0.30);
  /* v8.9 每日挑战：当天首次通关给星核（剩余血越多给得越多） */
  if (isDaily){
    var dEl = document.getElementById('clearNewRec');
    if (!dailyDoneToday()){
      var gain = 2 + Math.floor(hp / 5);
      addStarcore(gain);
      prog.daily = String(todaySeed());
      if (dEl) dEl.textContent = '📅 每日挑战完成！获得 ' + gain + ' 星核（累计 ' + starcore() + '）';
      addFloat(W / 2, H * 0.42, '📅 每日挑战 +' + gain + ' 星核', '#ffd76a');
    } else if (dEl){
      dEl.textContent = '📅 今天的每日挑战已领过奖励（' + dailySeed + '）';
    }
    isDaily = false;
  }""", '每日挑战结算')

# ③ 开局清掉挑战标记（普通开局不该继承）
rep("  resetDraftTools();                                  /* v8.7：重置「换一批 / 禁卡」次数与本局禁卡表 */",
    "  resetDraftTools();                                  /* v8.7：重置「换一批 / 禁卡」次数与本局禁卡表 */\n  isDaily = false; if (typeof WX_LOCK !== 'undefined' && !window.__WX_KEEP) WX_LOCK = false;   /* v8.9：普通开局清掉每日挑战残留 */", '开局清挑战标记', cnt=2)

# ④ 选关地图末尾加「每日挑战」节点
rep("""  /* 节点之间画连线（垂直位置取两侧节点中点，形成蜿蜒路径感） */""",
"""  /* v8.9 每日挑战节点（放在无尽之后，金色描边 + 今日种子） */
  (function(){
    var ds = todaySeed(), dm = buildDailyMods(ds), done = dailyDoneToday();
    var node = document.createElement('div');
    node.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:1px;width:96px;flex:0 0 auto;margin-top:46px;';
    var b = document.createElement('button');
    b.className = 'btn'; b.id = 'dailyBtn';
    b.style.cssText = 'width:62px;height:62px;border-radius:50%;padding:0;font-size:20px;font-weight:800;'
      + 'border-color:rgba(255,140,200,.85);background:linear-gradient(180deg,rgba(120,24,86,.96),rgba(70,12,50,.96));color:#ffd0ee;';
    b.textContent = '📅';
    b.title = '每日挑战 #' + ds + '：' + dailyDesc(dm);
    b.addEventListener('click', function(e){ e.stopPropagation(); startDaily(true); });
    node.appendChild(b);
    var sn = document.createElement('div');
    sn.style.cssText = 'font-size:10px;height:13px;color:#ffd0ee;';
    sn.textContent = done ? '已通关' : '今日';
    node.appendChild(sn);
    var nm = document.createElement('div');
    nm.style.cssText = 'font-size:10.5px;color:#ffb0dd;white-space:nowrap;font-weight:700;';
    nm.textContent = '每日挑战';
    node.appendChild(nm);
    var wv = document.createElement('div');
    wv.style.cssText = 'font-size:9px;color:#7d8ba3;';
    wv.textContent = '#' + String(ds).slice(4);
    node.appendChild(wv);
    nodes.push(node);
  })();
  /* 节点之间画连线（垂直位置取两侧节点中点，形成蜿蜒路径感） */""", '每日挑战节点')
io.open(p,'w',encoding='utf-8').write(s)
print('--- v8.9 每日挑战补丁完成 ---')
