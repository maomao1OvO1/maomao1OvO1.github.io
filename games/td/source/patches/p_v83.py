# -*- coding: utf-8 -*-
# 《共鸣之塔》v8.3 元素天气历史补丁：添加 HUD 天气框、WEATHERS 与 wx()/wxEff()/pickWeather()/wxReset()；
# 天气影响塔伤害/攻速/射程/暴击/破甲/减速/毒/溅射、医疗兵治疗及敌人速度护甲，并把天气并入缓存键与开局重置。
# p 为启动 cwd 下旧单文件 game.html；UTF-8 整读 s，rep 逐段 assert 旧文次数匹配后改内存，全部成功才末尾写回，不改当前 src/。
# 【2026-12-27 公开教程级留档说明】
# 版本 / 用途：v8.3 元素天气补丁——新增 HUD 天气框、WEATHERS 七种天气（平稳 + 六种元素倾向）与 wx()/wxEff()/pickWeather()/wxReset()；天气按波次切换（前 3 波平稳，第 4 波起每 3 波换一次并在前一波预告）；天气同时影响塔与敌人（有得有失），并接入缓存键与开局重置。
# 改了什么（共 21 次 rep() 调用，其中 1 次为相同文本的占位；每次 assert 旧片段恰好命中 cnt 次）：
#   ① HUD：在 #lvName 之后新增 `<div class="stat" id="wxBox" …>🌤 平稳</div>`；
#   ② 在 var AFFIX_POOL = [ 之前插入天气实现：WEATHERS 中 none 平稳（无 eff）；heat 灼热 eff { fireDmg:0.35, splash:0.20, iceSlowT:-0.40, dot:0.20 }；cold 寒潮 { iceSlow:0.50, fireRate:-0.20, enemySpeed:-0.10 }；
#      storm 雷暴 { thunderChain:2, physCrit:0.10, sniperRange:-0.15 }；miasma 瘴气 { dot:0.50, healCut:0.30, nonPoisonDmg:-0.10 }；iron 铁潮 { physAntiArmor:0.50, enemyArmor:0.15 }；silence 静默 { auraOff:1, dmg:0.30 }；
#      WEATHER_KEYS = ['heat','cold','storm','miasma','iron','silence']（切换池与顺序，不含 none）；weather = 'none'、nextWeather = 'none'；wx() 返回当前天气对象（缺失回落 none）；wxEff(k) 返回当前 eff[k] 或 0；
#      pickWeather() 随机取一个 WEATHER_KEYS；wxReset() 把 weather 置 'none' 并 nextWeather = pickWeather()；
#   ③ elemAt：缓存键 ck 末尾加 '#' + weather（天气变化后必须重算，否则会沿用旧等级副本）；占位 rep（`if (tw.chain) o.chain = Math.round((o.chain || 0) + tw.chain);` 新旧相同）不改内容；
#   ④ elemAt 末尾（elemCache[ck] = o 之前）加入雷暴链弹：if (elem === 'thunder'){ var wxc = wxEff('thunderChain'); if (wxc) o.chain = (o.chain || 0) + wxc; }；
#   ⑤ statAt 在精通分支后追加天气：twD += wxEff('dmg')；火焰塔 twD += fireDmg、twS += fireRate；狙击塔 twG += sniperRange；非剧毒且非光环塔（t.elem !== 'poison' && !ELEMS[t.elem].aura）twD += nonPoisonDmg；最后 twD/twS/twG 三个乘区系数下限都夹到 0.2；
#   ⑥ auraBonus 开头：if (wxEff('auraOff')) return { dmg:0, rate:0 };（静默天气下辅助塔光环失效）；
#   ⑦ spawnEnemy：speed 末尾乘 (1 + wxEff('enemySpeed'))；armor 改为 Math.min(0.85, (d.armor || 0) + (PACT.armor || 0) + wxEff('enemyArmor'))；
#   ⑧ hitEnemy 追加天气：暴击概率加 wxCrit = (t.elem === 'phys') ? wxEff('physCrit') : 0；antiK 加物理塔 wxEff('physAntiArmor')；slowV 再除 (1 + wxEff('iceSlow'))；slowS 再乘 (1 + wxEff('iceSlowT'))；dotD1 再乘 (1 + wxEff('dot'))；spR 整体乘 (1 + wxEff('splash'))；
#   ⑨ 医疗兵治疗：持续治疗量 o.maxhp * 0.015 改为再乘 (1 - wxEff('healCut'))；爆发治疗 worst.maxhp * 0.15 也再乘 (1 - wxEff('healCut'))；
#   ⑩ startWave：在 spawnQueue = waveComp(wave) 之前插入天气切换——wave <= 3 时 weather = 'none'；else if ((wave - 4) % 3 === 0) 时 weather = nextWeather; nextWeather = pickWeather(); elemCache = {}; 并用 showTip 播报「icon 天气变化：name —— desc」与 SFX.wave()；随后 updateHud() 再生成波次队列；
#   ⑪ updateHud：在取 #gold 之前刷新 #wxBox 的 textContent（icon + ' ' + name）与 title（desc）；⑫ updateWaveInfo：在下一波文本后追加 `(wave + 1 >= 4) ? '　｜　' + WEATHERS[nextWeather].icon + ' 天气预告：' + name : ''`；
#   ⑬ 开局重置：在 pactReset(); 行后追加 wxReset();，cnt=2（两处新一局入口都重置天气与下一项预告）。
# 怎么使用（历史留档）：在旧单文件游戏所在目录运行 python3 p_v83.py（脚本读写相对路径 p='game.html'）；不接收命令行参数。当前仓库源码在 src/ 多文件，单文件 game.html 是构建产物；不要对当前 checkout 运行。
# 依赖：Python 3 标准库 io；目标需已包含 p_v82a（statAt 的 spec 行与 hitEnemy 的 crit/antiK/slowV/slowS/dotD1/spR 旧行）、p_f_mobs2（医疗兵 0.015 / 0.15 两处治疗行）、p_v80a（PACT.speed / PACT.armor 敌人公式）、p_a2（updateWaveInfo 旧行）、p_p_quality + 中间补丁（elemCache 与 twStamp 专属强化版本号的 ck 定义）等前序补丁。
# 风险与副作用：assert 失败抛 AssertionError 并中止，此前只改内存未写盘；21 处全通过后 io.open(p, 'w') 覆盖同目录 game.html（无备份、无幂等检查）。天气本身只存于页面全局变量（不写 localStorage），每局由 wxReset() 重置。
# 改版注意：天气的正负都有意义——例如 heat 的 iceSlowT 是负值（冰塔减速时长 -40%）、cold 的 fireRate 是负值；改 WEATHERS.eff 时要用到各字段的地方（statAt、hitEnemy、spawnEnemy、医疗兵、elemAt）都读取同一套键名；另外 p_v818a 的 WX_ADVICE 和 p_v818d 的 WX_EFF_NAME 也用同一批字段名，改键名需同步。
import io
p='game.html'; s=io.open(p,encoding='utf-8').read()
def rep(old,new,label,cnt=1):
    # 在全局 s 中替换恰好 cnt 次的 old 为 new，label 是日志，无返回值；断言失败不写回。
    # 天气显示、生成、伤害加成和缓存失效要同步，错接会让天气名不换、重算漏掉或普通/无尽数值混淆。
    global s
    assert s.count(old)==cnt, (label, s.count(old))
    s=s.replace(old,new); print('OK',label)

# ① HUD 加天气显示
# 把新增 wxBox 放在 lvName 后：HUD 天气刷新读 wx() 只在展示层；初始文案为平稳，点击说明由后来的天气帮助补丁接入。
rep("""    <div class="stat" id="lvName" style="font-size:11px">地图</div>""",
"""    <div class="stat" id="lvName" style="font-size:11px">地图</div>
    <div class="stat" id="wxBox" style="font-size:11px;border:1px solid rgba(255,200,110,.35)">🌤 平稳</div>""", 'HUD 天气框')

# ② 天气系统
# 整块插在 AFFIX_POOL 前：WEATHERS 七项（none + 六天气）有 name/icon/desc/eff；WEATHER_KEYS 是随机切换池，不含 none。
# weather 当前/nextWeather 下一项，wx 回退 none，wxEff 缺省返回 0，pickWeather 随机，wxReset 回平稳并重掷预告。
# 每项 eff 的字段和正负由后续 statAt/hitEnemy/生成/医疗读取，展示说明不是结算源；不要在其它位置重复声明 weather。
rep("var AFFIX_POOL = [",
"""/* ===== v8.3 元素天气（元素战场）=====
   每 3 波切换一次战场元素倾向：**有得有失**，逼玩家每 3 波重新思考布局与共鸣搭配，
   而不是「铺一种塔海吃到底」。前 3 波固定「平稳」当新手缓冲，切换前一波会在预告栏提示。 */
var WEATHERS = {
  none:    { name:'平稳', icon:'🌤', desc:'没有元素倾向，自由布局' },
  heat:    { name:'灼热', icon:'🔥', desc:'火塔伤害 +35%、溅射范围 +20%　｜　冰塔减速时长 -40%　｜　全毒伤 +20%',
             eff:{ fireDmg:0.35, splash:0.20, iceSlowT:-0.40, dot:0.20 } },
  cold:    { name:'寒潮', icon:'❄️', desc:'冰塔减速强度 +50%　｜　火塔攻速 -20%　｜　敌人移速 -10%',
             eff:{ iceSlow:0.50, fireRate:-0.20, enemySpeed:-0.10 } },
  storm:   { name:'雷暴', icon:'⚡', desc:'雷塔链弹 +2 个目标　｜　物理塔暴击率 +10%　｜　狙击射程 -15%',
             eff:{ thunderChain:2, physCrit:0.10, sniperRange:-0.15 } },
  miasma:  { name:'瘴气', icon:'☠️', desc:'全毒伤 +50%　｜　医疗兵治疗 -30%　｜　非毒塔伤害 -10%',
             eff:{ dot:0.50, healCut:0.30, nonPoisonDmg:-0.10 } },
  iron:    { name:'铁潮', icon:'🔨', desc:'物理塔对护甲加成 +50%　｜　所有敌人 +15% 护甲',
             eff:{ physAntiArmor:0.50, enemyArmor:0.15 } },
  silence: { name:'静默', icon:'🌫', desc:'辅助塔光环失效　｜　所有塔伤害 +30%',
             eff:{ auraOff:1, dmg:0.30 } }
};
var WEATHER_KEYS = ['heat', 'cold', 'storm', 'miasma', 'iron', 'silence'];
var weather = 'none', nextWeather = 'none';
function wx(){ return WEATHERS[weather] || WEATHERS.none; }
function wxEff(k){ var e = wx().eff; return (e && e[k] !== undefined) ? e[k] : 0; }
function pickWeather(){ return WEATHER_KEYS[Math.floor(Math.random() * WEATHER_KEYS.length)]; }
function wxReset(){ weather = 'none'; nextWeather = pickWeather(); }
var AFFIX_POOL = [""", '天气定义')

# ③ elemAt 纳入天气（雷暴链弹 +2）并让缓存键带天气
# 缓存键追加 weather；雷暴在 thunder 的引用副本 o.chain 上加 wxEff('thunderChain')；中间同名替换是占位，无实际变更。
# 如果只加天气属性而不更新 ck，缓存会沿用切换前等级副本，天气对链弹不起作用；不要借此重复初始化原 tw.chain。
rep("""  var ck = elem + '#' + (lv || 1) + '#' + twStamp;      // 缓存键带上专属强化版本号""",
"""  var ck = elem + '#' + (lv || 1) + '#' + twStamp + '#' + weather;   // v8.3 缓存键再加天气（天气变了要重算）""", 'elemAt 缓存键带天气')

rep("""    if (tw.chain) o.chain = Math.round((o.chain || 0) + tw.chain);""",
"""    if (tw.chain) o.chain = Math.round((o.chain || 0) + tw.chain);""", '（占位）', 1)
rep("""  elemCache[ck] = o;
  return o;
}""",
"""  /* v8.3 雷暴天气：雷电塔链弹 +2 个目标 */
  if (elem === 'thunder'){ var wxc = wxEff('thunderChain'); if (wxc) o.chain = (o.chain || 0) + wxc; }
  elemCache[ck] = o;
  return o;
}""", 'elemAt 天气链弹')

# ④ statAt 天气乘区
# 只在原 spec 精通判定后追加天气：全塔 hd、火塔伤害/攻速、狙击射程、非毒且非光环的 hnp，并夹到最小 0.2；
# 与前面随机词条/精通/专属卡共同组成本塔倍率。负值表示惩罚，不能只接收正值而忽略天气的“有得有失”。
rep("""  if (sp === 'dmg')       twD *= 1.40;      /* 精通「强化弹头」：伤害 +40% */
  else if (sp === 'rate') twS *= 1.35;      /* 精通「超载循环」：攻速 +35% */""",
"""  if (sp === 'dmg')       twD *= 1.40;      /* 精通「强化弹头」：伤害 +40% */
  else if (sp === 'rate') twS *= 1.35;      /* 精通「超载循环」：攻速 +35% */
  /* v8.3 元素天气：按塔的元素分别加成（有得有失） */
  var hd = wxEff('dmg'); if (hd) twD += hd;
  if (t.elem === 'fire'){ var hfd = wxEff('fireDmg'); if (hfd) twD += hfd;
                          var hfr = wxEff('fireRate'); if (hfr) twS += hfr; }
  if (t.elem === 'sniper'){ var hsr = wxEff('sniperRange'); if (hsr) twG += hsr; }
  var hnp = wxEff('nonPoisonDmg'); if (hnp && t.elem !== 'poison' && !ELEMS[t.elem].aura) twD += hnp;
  if (twD < 0.2) twD = 0.2; if (twS < 0.2) twS = 0.2; if (twG < 0.2) twG = 0.2;""", 'statAt 天气')

# ⑤ 光环失效（静默天气）
# 在原 auraBonus 邻居统计前先判断 auraOff，直接返回零加成对象；静默天气的全塔增伤仍在 statAt 加。漏此分支光环不会失效。
rep("""function auraBonus(t){
  var nb = [[1,0],[-1,0],[0,1],[0,-1]], d = 0, r = 0;""",
"""function auraBonus(t){
  if (wxEff('auraOff')) return { dmg:0, rate:0 };      /* v8.3 静默天气：辅助塔光环失效 */
  var nb = [[1,0],[-1,0],[0,1],[0,-1]], d = 0, r = 0;""", '静默天气光环失效')

# ⑥ spawnEnemy 天气：敌人速度 / 护甲
# 在敌人生成倍率里加 wxEff('enemySpeed') 的（1+值）与 wxEff('enemyArmor') 的绝对护甲偏移，护甲总上限仍 0.85；
# 保留原先契约倍率及关卡/波次成长，不改实际寻路速度数据源或生命公式。
rep("    speed: d.speed * CELL * 1.25 * (1 + Math.min(0.55, (wave - 1) * 0.024)) * (PACT.speed || 1),   // 越到后期跑得越快 + 契约加速",
    "    speed: d.speed * CELL * 1.25 * (1 + Math.min(0.55, (wave - 1) * 0.024)) * (PACT.speed || 1) * (1 + wxEff('enemySpeed')),   // 后期更快 + 契约 + v8.3 寒潮减速", '天气敌人速度')
rep("    gold: d.gold, color: d.color, r: d.r, armor: Math.min(0.85, (d.armor || 0) + (PACT.armor || 0)),",
    "    gold: d.gold, color: d.color, r: d.r, armor: Math.min(0.85, (d.armor || 0) + (PACT.armor || 0) + wxEff('enemyArmor')),", '天气敌人护甲')

# ⑦ hitEnemy 天气：暴击 / 破甲 / 溅射 / 减速 / 毒
# 暴击只给 phys 加 wxEff('physCrit')；物理破甲加 physAntiArmor；减速时间/强度除天气因子；毒伤再乘（1+dot）；溅射半径乘（1+splash）。
# 九处替换都是对现有公式的追加，必须与前面的字段定义同名，漏接某条只会静默让该天气某部分失效。
rep("  var crit = Math.random() < (BUFFS.crit + ((res && res.critAdd) || 0) + ((tw && tw.crit) || 0) + ((af && af.crit) || 0));   // v8.2 词条「致命」",
    "  var wxCrit = (t.elem === 'phys') ? wxEff('physCrit') : 0;   /* v8.3 雷暴：物理塔暴击 +10% */\n  var crit = Math.random() < (BUFFS.crit + ((res && res.critAdd) || 0) + ((tw && tw.crit) || 0) + ((af && af.crit) || 0) + wxCrit);   // v8.2 词条「致命」", '天气物暴')
rep("  var antiK = (def.antiArmor || 0) + ((tw && tw.antiArmor) || 0);",
    "  var antiK = (def.antiArmor || 0) + ((tw && tw.antiArmor) || 0) + ((t.elem === 'phys') ? wxEff('physAntiArmor') : 0);   /* v8.3 铁潮：物理塔破甲 +50% */", '天气物理破甲')
rep("""  var slowV = def.slow ? Math.max(0.10, def.slow / resoSlowK / ctrlK / (1 + ((tw && tw.slowK) || 0))) : 1;""",
"""  var slowV = def.slow ? Math.max(0.10, def.slow / resoSlowK / ctrlK / (1 + ((tw && tw.slowK) || 0)) / (1 + wxEff('iceSlow'))) : 1;   /* v8.3 寒潮：减速更强 */""", '天气减速强度')
rep("""            + ((tw && tw.slowT) || 0)) * (1 + ((af && af.slowT) || 0));   // v7.4 绝对零度 ｜ v7.8 专属卡 ｜ v8.2 词条「霜纹」""",
"""            + ((tw && tw.slowT) || 0)) * (1 + ((af && af.slowT) || 0)) * (1 + wxEff('iceSlowT'));   // v7.4 绝对零度 ｜ v7.8 专属 ｜ v8.2 词条 ｜ v8.3 天气""", '天气减速时长')
rep("""                         + ((tw && tw.dotFlat) || 0) ) * (1 + ((tw && tw.dotMul) || 0)) * (1 + ((af && af.dot) || 0)) : 0;""",
"""                         + ((tw && tw.dotFlat) || 0) ) * (1 + ((tw && tw.dotMul) || 0)) * (1 + ((af && af.dot) || 0)) * (1 + wxEff('dot')) : 0;   /* v8.3 天气毒伤 */""", '天气毒伤')
rep("  var spR = (def2.splashR || 0) * sysRangeMul(t.elem) + ((af && af.splashR) || 0),   /* v8.2 词条「扩散」加半径 */",
    "  var spR = ((def2.splashR || 0) * sysRangeMul(t.elem) + ((af && af.splashR) || 0)) * (1 + wxEff('splash')),   /* v8.2 词条「扩散」+ v8.3 灼热溅射范围 */", '天气溅射范围')

# ⑧ 医疗兵治疗受瘴气影响
# 持续与爆发治疗各乘（1-wxEff('healCut'))，保留原来的每秒/爆发回血上限；每处锚点必须唯一，不能把其它治疗或玩家回血一并削弱。
rep("          o.hp = Math.min(o.maxhp, o.hp + o.maxhp * 0.015);",
    "          o.hp = Math.min(o.maxhp, o.hp + o.maxhp * 0.015 * (1 - wxEff('healCut')));   /* v8.3 瘴气：治疗 -30% */", '天气削减持续治疗')
rep("          var amt = worst.maxhp * 0.15;",
    "          var amt = worst.maxhp * 0.15 * (1 - wxEff('healCut'));   /* v8.3 瘴气：爆发治疗 -30% */", '天气削减爆发治疗')

# ⑨ startWave：切换天气 + 预告横幅
# 在 startWave 开头生成队列前：wave<=3 强制 none；从第 4 波起每 3 波把 nextWeather 轮为 current 并重抽下一项、清 elemCache，
# 提示并重绘 HUD。先切天气再算本波，才能让本波生成/结算读取新值；开局 wxReset 由 cnt=2 在两个模式入口同时接入。
rep("""function startWave(){
  spawnQueue = waveComp(wave);""",
"""function startWave(){
  /* ===== v8.3 元素天气切换：前 3 波平稳（新手缓冲），此后每 3 波换一次，提前一波预告 ===== */
  if (wave <= 3){ weather = 'none'; }
  else if ((wave - 4) % 3 === 0){
    weather = nextWeather; nextWeather = pickWeather(); elemCache = {};
    var wo = wx();
    showTip(wo.icon + ' 天气变化：' + wo.name + ' —— ' + wo.desc);
    SFX.wave();
  }
  updateHud();
  spawnQueue = waveComp(wave);""", '天气切换')

# ⑩ HUD / 预告栏显示天气
# 在 updateHud 取金币元素前刷 wxBox 图标/名称和 title；updateWaveInfo 的下波文本后仅在下一波>=4 时预告 nextWeather。
# 两处只读当前状态拼文案；预告不提前切换，真正切换仍在 startWave，若提前显示会误导玩家应对。
rep("""  var _gEl = document.getElementById('gold'), _gTxt = goldText();""",
"""  var _wxEl = document.getElementById('wxBox');
  if (_wxEl){
    var _wo = wx();
    _wxEl.textContent = _wo.icon + ' ' + _wo.name;
    _wxEl.title = _wo.desc;
  }
  var _gEl = document.getElementById('gold'), _gTxt = goldText();""", 'HUD 天气刷新')

rep("""    + (endless ? '下一波（第 ' + (wave + 1) + ' 波）：' : '下一波（' + (wave + 1) + '/' + WAVES_TOTAL + '）：') + parts.join(' · ');""",
"""    + (endless ? '下一波（第 ' + (wave + 1) + ' 波）：' : '下一波（' + (wave + 1) + '/' + WAVES_TOTAL + '）：') + parts.join(' · ')
    + ((wave + 1 >= 4) ? ('　｜　' + WEATHERS[nextWeather].icon + ' 天气预告：' + WEATHERS[nextWeather].name) : '');   /* v8.3 提前一波预告天气 */""", '天气预告')

# ⑪ 每局重置天气
rep("  pactReset();                                        /* v8.0：新一局清空无尽契约 */",
    "  pactReset();                                        /* v8.0：新一局清空无尽契约 */\n  wxReset();                                          /* v8.3：新一局天气回到平稳并重掷预告 */", '开局重置天气', cnt=2)
io.open(p,'w',encoding='utf-8').write(s)
print('--- v8.3 天气系统补丁完成 ---')
