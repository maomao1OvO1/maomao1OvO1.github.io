/* ══════════════════════════════════════════════════════════════════════════
 * 13-hud.js —— HUD 与提示：金币 / 波次 / 血条，以及音效与 BGM（纯 Web Audio 合成）
 *
 * 来源：game.html 第 4692-5358 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 *
 * 【用途】三块职责都在这里：① 刷新 DOM 的界面状态——顶部金币/波次/护盾/基地血条/天气框、可展开的
 *   左侧常驻信息栏（天气影响、全局加成、减益、已得强化卡、套装）、版本信息弹层、底部黄色提示条及
 *   新手提示栏；② 用 Web Audio API 实时合成所有音效（无外部音频文件，无图片素材）；③ 内置合成
 *   背景音乐（BGM：四小节 Am-F-C-G 循环，随波次/残血/连杀变化）与旧 `<audio>` 外部音频兼容层。
 *   当前版本不加载外部音频、没有 <audio> 元素；播放依靠 AudioContext 里的振荡器、增益包络、噪声
 *   缓冲与滤波器，所以不会产生音频 404。修改时不要重新引入来源不明的音频。
 * 【加载顺序 / 被谁调用】第 13 个加载（index.html 与 build.js 均为 01→22 顺序），在 12-draw.js
 *   之后、14-input.js 与 16-loop.js 之前。运行时：16-loop.js 的 frame() 每帧调用 updateHud()
 *   （仅在 running 且未暂停/未开面板时）、musicTick(rawDt)（每帧都用真实帧间隔推进），并递减
 *   tipT；reset 时 sfxBudget 由 frame() 按倍速档位重设，towerShot()/enemyDie() 消耗它限流。
 *   09-fire.js 的 updateTowers() 按 35% 概率调 towerShot()，08-boss.js 的 killEnemy()
 *   调 enemyDie()；20-book.js 的开局/教学流程在用户点击后调用 initAudio() 与 bgmPlay()；10-waves.js
 *   的 startWave() 调 bgmAdapt()；15-settings.js 的 toggleMus() 调 bgmPlay()/bgmPause()；
 *   22-boot.js 绑定 #homeVer→toggleVerInfo、#verCloseBtn→hideVerInfo、#verCopyBtn→verInfoText，
 *   并在点 #swStrip 时调用 sideToggle()/showWeatherHelp()；20-book.js 的开局/教学/退出流程调 hintBar()。
 *   大量游戏模块调用 showTip()/SFX.*，04-towers.js/10-waves.js 等还会直接调用 chord()。12-draw.js
 *   定义的 comboTierSfx 等由 08-boss.js 调用，不在本文件重复定义。
 * 【依赖的 DOM id】顶部：#gold、#wave、#hpfill、#shieldTxt、#wxBox；左侧：#sideWin（data-open）、
 *   #swStrip、#swWx/#swBuff/#swDeb/#swCard/#swSet、#swBody 与点击后动态生成的 #swWxMore 按钮；
 *   提示：#tip；版本：#verOv（通过 class hidden 显隐）、#verBody，#homeVer 的文案由 gameVerStr() 读取。
 *   #skillBar 的渲染由 renderSkillBar()（04-towers.js）负责。本文件不直接画主画布 #cv。
 * 【依赖的全局变量 / 函数】天气：weather、wx()、wxEff、WEATHERS；增益与局内数据：BUFFS、runCards、
 *   ELEM_SETS、setOn、PACT、ELEMS、RARITY（05-cards.js）、BUFF_POOL、LEVELS、ACHIEVEMENTS、prog、
 *   achCount()、gameVerStr()、BUILD_CODE（20-book.js）；状态：running、paused、menuPause、wave、hp、
 *   MAXHP、goldText()（从 BigInt 账本取精确文本）、comboCount；更新函数 renderSkillBar()、
 *   updateSideBar()；DOM 工具 showWeatherHelp()/saveSettings()（其他模块）。环境：localStorage 的
 *   SIDE_KEY='td_sideOpen'（侧栏展开记忆）、'td_best'（最高波次）、'td_endless_best'（无尽最高）；
 *   navigator.userAgent、devicePixelRatio、W/H、document.hidden。音频：全局 AC（AudioContext）、
 *   masterGain、SFX_ON、MUSIC_ON、sfxBudget、MUSIC/M_CHORDS/M_BASS。
 * 【主要流程】① HUD：updateHud() 先写护盾 → renderSkillBar() → updateSideBar()（内容签名没变就
 *   直接返回，避免每帧重建 DOM）→ 更新天气框、金币字号自适应、波次、血条宽度；信息栏由 sideToggle()
 *   展开/收起并写 localStorage，只有展开时才用 swBodyHtml() 重建正文。② 音效：首次用户手势触发
 *   initAudio() 创建 AC；tone()/chord()/noiseSfx() 把合成节点接到 masterGain→压缩器→扬声器，关闭
 *   SFX_ON 时不播放非音乐音；每帧 sfxBudget 限制高倍速下的密集开火声。③ BGM：musicTick() 先推进旧
 *   `<audio>` 的交叉淡化/起落音量（当前没有元素时这些调用会全部跳过），然后在没有旧音频真在响时
 *   （bgmOK=false）用 AC 合成 4 小节循环；MUSIC.t 用真实秒数累积，不随游戏倍速加速，最多一次补 8 拍
 *   防卡顿后爆音。旧 bgm* 函数只保留兼容，不会加载或产生任何外部音频。
 * 【修改注意点】① 改数值或机制相关展示要同步 games/td/docs/manual.md；改完重新运行
 *   `node src/build.js` 并用生成的 game.html 跑 test/，不要直接编辑 game.html，不要加外部音频。
 *   ② 新增会在侧栏显示的 BUFFS 字段要同步加入 SIDE_MAIN/SIDE_EXTRA，并加进 updateSideBar() 的
 *   sideSig 签名，否则面板不会及时刷新；新增天气效果键要补 WX_EFF_NAME 的中文名；改套装/卡池字段
 *   要保持 swBodyHtml() 读取的字段同名。③ 音效合成参数（频率 Hz、秒数、音量包络、滤波截止、声像）
 *   是刻意分层/限量的：例如指数斜坡用 0.0001 作极小正值、tone 先升到峰值再指数落回，避免 Web Audio
 *   对 0 值取指数的异常；tone(..., music:true) 表示音乐声部，不受 SFX_ON 影响但受 MUSIC_ON 控制。
 *   ④ 旧的 bgmDeckEl 对应 #bgm/#bgm2 已不在页面里，不要为了“让它工作”偷偷加回外部音频；合成 BGM
 *   的入口是 musicTick() 的 !bgmOK 分支，不是 bgmPlay()。⑤ updateHud 每帧运行，避免在其中做
 *   无缓存的大段 innerHTML 重建；某些路径直接访问 document.getElementById('gold') 等必需节点，
 *   改动页面结构时保留 id，或同步把访问处改成空值保护。
 * ══════════════════════════════════════════════════════════════════════════ */

/* ================= HUD / 提示 ================= */
/* ===== v8.18 左侧常驻信息栏：渲染内核 =====
   毛毛：「选的那个卡片和 debuff 你都列出来，有什么加成有什么 debuff 写到左边」
   内容：①天气 ②天气影响（加成/减益）③全局加成 ④减益（无尽契约 + 天气负面）
        ⑤本局已获得的强化卡 ⑥已激活套装。
   性能：updateHud() 每帧都会调用这里 → 先拼一个「签名」，值没变就**直接 return**，不重建 DOM。 */
var sideOpen = false;
/* 左侧信息栏上次渲染时的「内容签名」：签名没变就跳过 DOM 重建（每帧刷新性能关键）*/
var sideSig = '';
/* 左侧信息栏展开状态的 localStorage 键 */
var SIDE_KEY = 'td_sideOpen';
/* 左侧信息栏「主加成」行的定义表：k 取 BUFFS 的字段 · n 显示名 · f 格式(p 百分比/x 倍率) · d 默认值 */
var SIDE_MAIN = [
  { k:'dmg',   n:'全塔伤害', f:'x' },
  { k:'rate',  n:'攻速',     f:'x' },
  { k:'range', n:'射程',     f:'x' },
  { k:'crit',  n:'暴击率',   f:'p', d:0 },
  { k:'gold',  n:'金币收益', f:'x' }
];
/* 左侧信息栏「附加加成」行的定义表（共鸣、套装、词条等，格式同上）*/
var SIDE_EXTRA = [
  { k:'reso',     n:'共鸣效果',   f:'x' },
  { k:'splash',   n:'溅射',       f:'x' },
  { k:'aura',     n:'光环',       f:'x' },
  { k:'combo',    n:'连杀加成',   f:'x' },
  { k:'critDmg',  n:'暴击倍率',   f:'x' },
  { k:'bossDmg',  n:'对 BOSS',    f:'p', d:0 },
  { k:'elBoost',  n:'元素专精',   f:'p', d:0 },
  { k:'splashDmg',n:'溅射伤害',   f:'p', d:0 },
  { k:'dotAdd',   n:'毒伤附加',   f:'n', d:0 },
  { k:'slowAdd',  n:'减速加成',   f:'p', d:0 },
  { k:'pierceAdd',n:'破甲',       f:'p', d:0 },
  { k:'costCut',  n:'建塔折扣',   f:'p', d:0 },
  { k:'interest', n:'金库利息',   f:'p', d:0 },
  { k:'regen',    n:'每波回血',   f:'n', d:0 },
  { k:'shieldHP', n:'护盾',       f:'n', d:0 }
];
/* 天气效果字段 → 中文名（用于把天气的正面/负面拆成「加成」「减益」两栏）*/
var WX_EFF_NAME = {
  dmg:'全塔伤害', fireDmg:'火塔伤害', iceSlow:'冰塔减速强度', iceSlowT:'冰塔减速时长',
  dot:'毒伤', splash:'溅射范围', thunderChain:'雷塔链弹', physCrit:'物理塔暴击率',
  physAntiArmor:'物理破甲', healCut:'医疗兵治疗量', enemySpeed:'敌人移速',
  enemyArmor:'敌人护甲', fireRate:'火塔攻速', sniperRange:'狙击射程',
  nonPoisonDmg:'非毒塔伤害', auraOff:'辅助塔光环'
};
/* 左侧信息栏的数值格式化：p=百分比、n=绝对值、其余按倍率显示 */
/* sideFmt：把侧栏数值按格式代码转成带符号的字符串。
 * @param {number} v 实际值；@param {string} f 格式：'p' 百分比（0.12 → +12%）、'n' 绝对值（1.25 → +1.3）、
 *   其它一律当倍率（1.25 → ×1.25，保留两位小数）。@param {number} def 行定义的默认值——当前函数体未使用，
 *   保留参数以匹配调用。@returns {string} 显示文本；无副作用。百分比/绝对值先四舍五入再除回原单位，
 *   正数补 '+'、负数的 '-' 由数字自身带出（0 不加号）；乘区内部 1 显示为 ×1.00，置灰由 sideIsDefault 判断。 */
function sideFmt(v, f, def){
  if (f === 'p') return (v > 0 ? '+' : '') + Math.round(v * 100) + '%';
  if (f === 'n') return (v > 0 ? '+' : '') + (Math.round(v * 10) / 10);
  return '×' + (Math.round(v * 100) / 100).toFixed(2);
}
/* 某一行是不是「没吃到加成」的默认值（乘区默认 1、加法区默认 0）—— 用来决定是否置灰/隐藏 */
/* sideDefOf：@param {{d?: number}} row SIDE_MAIN/SIDE_EXTRA 的一行定义；@returns {number} 没写 d 时视为
 * 乘法区默认 1，写了就用 row.d（例如暴击率/各类加法加成写 0）。纯读取、无副作用。 */
function sideDefOf(row){ return (row.d === undefined) ? 1 : row.d; }
/* 判断某加成是否还是默认值（乘区 1 / 加法区 0），用于决定这一行是否置灰或隐藏 */
/* sideIsDefault：@param {number} v 当前加成值；@param {number} def 默认值（0 为加法区，其余按乘法区）。
 * @returns {boolean} def===0 时要求 v 严格等于 0；否则用 |v-1|<1e-9 判断是否仍为 1，容忍浮点累加误差，
 * 避免把 0.9999999999 误显示成已获得加成。纯判断、无副作用。 */
function sideIsDefault(v, def){ return (def === 0) ? (v === 0) : (Math.abs(v - 1) < 1e-9); }
/* 天气带来的正负影响（数据驱动：读 wx().eff，正数进加成、负数进减益）*/
/* wxSplit：把当前天气的 eff 数值表拆成“有利/不利”两个展示列表。
 * 无参数；@returns {{up: Array<{n:string,v:string}>, down: Array<{n:string,v:string}>}}；纯读取无副作用。
 * 遍历 wx().eff 的自有键（hasOwnProperty 跳过原型链），中文名查 WX_EFF_NAME、查不到用原键名；
 * auraOff 只要非零就归入 down 并显示「失效」；其余 v>0 进 up、v<0 进 down、0 忽略。通常按百分比格式化，
 * 只有 thunderChain（链弹目标数的绝对增量，如 +2 个）用 'n' 绝对值格式。正负条目仅用于列表显示，
 * 实际效果由各战斗函数通过 wxEff() 读取，本函数不修改天气或任何数值。 */
function wxSplit(){
  var out = { up:[], down:[] }, e = wx().eff || {};
  for (var k in e){
    if (!e.hasOwnProperty(k)) continue;
    var nm = WX_EFF_NAME[k] || k;
    var v = e[k];
    if (k === 'auraOff'){ if (v) out.down.push({ n:nm, v:'失效' }); }
    else if (v > 0) out.up.push({ n:nm, v:sideFmt(v, (k === 'thunderChain') ? 'n' : 'p') });
    else if (v < 0) out.down.push({ n:nm, v:sideFmt(v, 'p') });
  }
  return out;
}
/* 无尽契约带来的负面（只有真的被选了才出现）*/
/* pactDebuffs：把 PACT 中偏离默认值的代价项整理成 {n 名称, v 显示值} 列表，供侧栏/角标显示。
 * 无参数；@returns {Array<{n:string,v:string}>}，纯读取、无副作用。只有对应倍率真的加重时才显示：
 * hp>1 敌人血量倍率（×两位小数）、speed>1 移速倍率、armor>0 护甲加值（+整数百分比）、count>1 数量倍率、
 * gold<1 金币收益减少（负数百分比）、bossEvery<10 BOSS 间隔缩短（每 N 波）。默认值不变时对应项不出现，
 * 免得普通关卡显示一堆无意义的 ×1。实际效果写入由无尽契约选择流程负责。 */
function pactDebuffs(){
  var d = [];
  if (PACT.hp > 1)      d.push({ n:'敌人血量', v:'×' + (Math.round(PACT.hp * 100) / 100).toFixed(2) });
  if (PACT.speed > 1)   d.push({ n:'敌人移速', v:'×' + (Math.round(PACT.speed * 100) / 100).toFixed(2) });
  if (PACT.armor > 0)   d.push({ n:'敌人护甲', v:'+' + Math.round(PACT.armor * 100) + '%' });
  if (PACT.count > 1)   d.push({ n:'敌人数量', v:'×' + (Math.round(PACT.count * 100) / 100).toFixed(2) });
  if (PACT.gold < 1)    d.push({ n:'金币收益', v:Math.round((PACT.gold - 1) * 100) + '%' });
  if (PACT.bossEvery < 10) d.push({ n:'BOSS 频率', v:'每 ' + PACT.bossEvery + ' 波' });
  return d;
}
/* 汇总当前无尽契约带来的收益条目（左侧信息栏显示「这局签了什么」）*/
/* pactBuffs：列出 PACT 的正向收益条目。无参数；@returns {Array<{n:string,v:string}>}，目前只有
 * PACT.gold>1 时返回金币收益 +整数百分比，其他情况为空数组。纯读取、无副作用；swBodyHtml() 调用它后
 * 会把条目并入下方列表一起渲染（见该函数的显示位置说明）。 */
function pactBuffs(){
  var d = [];
  if (PACT.gold > 1) d.push({ n:'金币收益', v:'+' + Math.round((PACT.gold - 1) * 100) + '%' });
  return d;
}
/* 生成左侧信息栏的一行 HTML（名称 + 数值）*/
/* sideRow：@param {string} n 左列名称；@param {string} v 右列已格式化好的显示值；@param {string} [cls]
 * 追加到 swRow 上的样式类（如 'bad' 红字、'dim' 置灰）。@returns {string} 一行 HTML 字符串，无 DOM 副作用；
 * 调用方拼进 swBodyHtml() 后整体写入 #swBody。参数文本按原样拼接，仅传内部可信文案。 */
function sideRow(n, v, cls){
  return '<div class="swRow' + (cls ? ' ' + cls : '') + '"><span class="k">' + n + '</span><span class="v">' + v + '</span></div>';
}
/* 生成左侧信息栏里一枚强化卡的行 HTML（稀有度 + 图标 + 卡名）*/
/* sideCardLine：@param {{rar?:string,elKey?:string,name?:string,id?:string}} c runCards 中的一张卡快照；
 * @returns {string} 单行 HTML：按稀有度取 RARITY 的名称与颜色（缺失回退普通），有合法 elKey 时取
 * ELEMS[elKey].icon 否则用地球图标，卡名按 name→id→'?' 回退。纯查表/拼接，无副作用。 */
function sideCardLine(c){
  var rar = RARITY[c.rar] || RARITY.common;
  var ic = c.elKey && ELEMS[c.elKey] ? ELEMS[c.elKey].icon : '🌐';
  return '<div class="swCardLine" style="color:' + rar.color + ';">'
    + '<span class="rn">' + rar.name + '</span>'
    + '<span style="color:#dfe8f5;">' + ic + ' ' + (c.name || c.id || '?') + '</span></div>';
}
/* 拼装左侧滑动信息栏的整块 HTML：当前天气、契约、套装、本局强化卡分组列出 */
/* swBodyHtml：生成左侧信息栏展开后显示的全部 HTML（六个区块按顺序拼接）。
 * 无参数；@returns {string} 从天气到套装的完整 HTML，纯字符串构建、不直接写 DOM。读取当前 wx()/天气影响、
 * BUFFS/SIDE_MAIN/SIDE_EXTRA、PACT、runCards、ELEM_SETS/setOn；每次侧栏要重建时由 updateSideBar() 调用。
 * 区块：① 天气名称/图标/说明和「全部天气说明」按钮；② 天气影响正负列表；③ 全局加成（主加成总是列出、
 * 默认值置灰；附加加成没吃到就隐藏）；④ 契约代价（另见并入的收益说明）；⑤ 本局强化卡（只展示最后 10 张，
 * 更早的折成一行提示）；⑥ 已激活套装及说明。HTML 文案是静态配置/局内数据拼接，页面默认信任这些数据。 */
function swBodyHtml(){
  var h = '', i, k;
  var w = wx(), sp = wxSplit();
  /* ① 天气 */
  h += '<div class="swSec"><div class="swT">🌤 当前天气</div>'
    + '<div class="swRow"><span class="k" style="font-size:13px;font-weight:700;color:#ffd76a;">'
    + w.icon + ' ' + w.name + '</span></div>'
    + '<div class="udesc" style="font-size:10.5px;color:#a894d8;line-height:1.45;">' + w.desc + '</div>'
    + '<button class="btn" id="swWxMore" style="margin-top:5px;padding:5px 8px;font-size:11px;width:100%;letter-spacing:0;'
    + 'border-radius:8px;border-color:rgba(180,160,255,.4);background:rgba(32,22,60,.9);color:#cfc4ff;">📖 全部天气说明</button></div>';
  /* ② 天气影响（有就列）*/
  /* 天气影响：up 列表普通行、down 列表加 'bad' 类（红色）强化负面提示；两组都为空时整个区块省略。
   * 列表里正负都是同一天气同时作用的结果，强调有得有失，不是只选有利项。 */
  if (sp.up.length || sp.down.length){
    h += '<div class="swSec"><div class="swT">🌦 天气影响</div>';
    for (i = 0; i < sp.up.length; i++) h += sideRow(sp.up[i].n, sp.up[i].v);
    for (i = 0; i < sp.down.length; i++) h += sideRow(sp.down[i].n, sp.down[i].v, 'bad');
    h += '</div>';
  }
  /* ③ 全局加成 */
  /* 全局加成：SIDE_MAIN 里的五项（全塔伤害、攻速、射程、暴击率、金币收益）只要 BUFFS 有该键就显示，
   * 为默认值时加 'dim' 置灰，仍保留位置让玩家知道有这项属性；SIDE_EXTRA 的附加项只显示已偏离默认值的，
   * 保持列表简洁。undefined 字段跳过，兼容还没应用某张卡/旧存档。 */
  h += '<div class="swSec"><div class="swT">📈 全局加成</div>';
  for (i = 0; i < SIDE_MAIN.length; i++){
    var r = SIDE_MAIN[i], v = BUFFS[r.k];
    if (v === undefined) continue;
    h += sideRow(r.n, sideFmt(v, r.f), sideIsDefault(v, sideDefOf(r)) ? 'dim' : '');
  }
  for (i = 0; i < SIDE_EXTRA.length; i++){
    var r2 = SIDE_EXTRA[i], v2 = BUFFS[r2.k];
    if (v2 === undefined || sideIsDefault(v2, sideDefOf(r2))) continue;   /* 没吃到就不列，保持干净 */
    h += sideRow(r2.n, sideFmt(v2, r2.f));
  }
  h += '</div>';
  /* ④ 减益 */
  /* 契约条目：把 pactDebuffs() 与 pactBuffs() 的结果放进同一个数组，统一用 'bad' 样式写入「🔻 减益（代价）」
   * 区块。按现有代码，pactBuffs() 的正向金币收益也会被放进这个“减益”标题下并用红色样式显示；
   * 本注释如实记录现状，不改标题/归类，是否调整由维护者决定。 */
  var db = pactDebuffs(), pb = pactBuffs();
  for (i = 0; i < pb.length; i++) db.push(pb[i]);
  if (db.length){
    h += '<div class="swSec"><div class="swT">🔻 减益（代价）</div>';
    for (i = 0; i < db.length; i++) h += sideRow(db[i].n, db[i].v, 'bad');
    h += '</div>';
  }
  /* ⑤ 本局已获得的强化卡 */
  /* 强化卡：计数取 runCards.length；空列表给提示，否则用 slice 取最后 10 张显示（最新获得的靠后），
   * 被折叠的前段只在顶部提示总数，不逐张渲染，防止长局把侧栏撑得无限长。 */
  h += '<div class="swSec"><div class="swT">🎴 本局强化卡 · ' + runCards.length + ' 张</div>';
  if (!runCards.length){
    h += '<div style="font-size:10.5px;color:#7c6f9e;">还没有抽过卡（每波结束三选一）</div>';
  } else {
    var show = runCards.slice(Math.max(0, runCards.length - 10));
    if (runCards.length > show.length) h += '<div style="font-size:10px;color:#7c6f9e;">…前 ' + (runCards.length - show.length) + ' 张已折叠</div>';
    for (i = 0; i < show.length; i++) h += sideCardLine(show[i]);
  }
  h += '</div>';
  /* ⑥ 已激活套装 */
  /* 已激活套装：遍历 ELEM_SETS 的 key，用 setOn(k) 过滤出本局真正生效的套装对象，再显示名称和说明；
   * 一个都没激活时告诉玩家「集齐 3 张同元素专属卡即激活」。 */
  var sets = [];
  for (k in ELEM_SETS){ if (setOn(k)) sets.push(ELEM_SETS[k]); }
  h += '<div class="swSec"><div class="swT">🧩 已激活套装 · ' + sets.length + '</div>';
  if (!sets.length){
    h += '<div style="font-size:10.5px;color:#7c6f9e;">集齐 3 张同元素专属卡即激活</div>';
  } else {
    for (i = 0; i < sets.length; i++){
      h += '<div style="font-size:11px;color:#ffd76a;font-weight:700;">' + sets[i].name + '</div>'
        + '<div class="udesc" style="font-size:10px;color:#a894d8;line-height:1.4;">' + sets[i].desc + '</div>';
    }
  }
  h += '</div>';
  return h;
}
/* 展开/收起左侧信息栏（force 可指定目标状态），并把开关状态存进 localStorage */
/* sideToggle：切换左侧信息栏的展开状态并立即刷新。
 * @param {boolean|undefined} force 不传则取反当前 sideOpen；传值则用 !!force 强制为收起/展开。
 * @returns {undefined}。副作用：更新 sideOpen，尝试把 '1'/'0' 写入 localStorage[SIDE_KEY]（无权限/隐私模式
 * 等存储失败时静默忽略，仅本次会话有效）；把 sideSig 清空为 '' 强制重建签名；调用 updateSideBar() 更新
 * DOM。玩家点 #swStrip 的图标时由 22-boot.js 调用，该函数自身不切换页面其他弹层。 */
function sideToggle(force){
  sideOpen = (force === undefined) ? !sideOpen : !!force;
  try { localStorage.setItem(SIDE_KEY, sideOpen ? '1' : '0'); } catch (e) {}
  sideSig = '';                       /* 强制重绘 */
  updateSideBar();
}
/* 刷新左侧信息栏：先做「内容签名」比对，值没变就直接返回，避免每帧重建 DOM */
/* updateSideBar：按当前运行态/数据刷新左侧信息栏与五个图标角标；被 updateHud() 每帧调用一次。
 * 无参数、@returns {undefined}。副作用：#sideWin 不存在时直接返回；!running（在主界面/结算）时隐藏侧栏；
 * 运行时显示；按一组内容签名判断有没有变化，没变就跳过所有 DOM 写入（每帧性能关键），变了才更新
 * #sideWin.dataset.open、五个角标和（仅展开时）#swBody.innerHTML 与 #swWxMore 的点击回调。纯展示，不改数据。
 * 内容签名由以下输入拼成：展开状态、weather、runCards.length、PACT 的 hp/speed/armor/count/gold/bossEvery、
 * SIDE_MAIN 与 SIDE_EXTRA 各项 BUFFS 值、各 ELEM_SETS 是否激活、以及最后一张强化卡的名字。
 * 如新增影响侧栏显示的状态，必须同时加进签名，否则会出现数据变了但面板不刷新的假象。 */
function updateSideBar(){
  var win = document.getElementById('sideWin');
  if (!win) return;
  if (!running){ win.style.display = 'none'; return; }
  win.style.display = '';
  /* 签名：所有会显示的值 —— 没变就什么都不做（updateHud 每帧都调这里）*/
  var sig = [sideOpen ? 1 : 0, weather, runCards.length, PACT.hp, PACT.speed, PACT.armor, PACT.count,
             PACT.gold, PACT.bossEvery].join('|');
  for (var i = 0; i < SIDE_MAIN.length; i++) sig += '|' + BUFFS[SIDE_MAIN[i].k];
  for (var j = 0; j < SIDE_EXTRA.length; j++) sig += '|' + BUFFS[SIDE_EXTRA[j].k];
  for (var k in ELEM_SETS) sig += '|' + (setOn(k) ? 1 : 0);
  sig += '|' + (runCards.length ? (runCards[runCards.length - 1].name || '') : '');
  if (sig === sideSig) return;
  sideSig = sig;
  try { win.dataset.open = sideOpen ? '1' : '0'; } catch (e) {}      /* dataset 在真实 DOM 里会同步 data-open 属性 */
  /* 折叠时只更新图标带上的角标，绝不动面板 DOM */
  /* 折叠时也刷新五个小徽章，让玩家不展开也能看到有没有新情报：天气图标不带数字；加成徽章计数 1+天气正面项数
   * （把「全局加成」标题本身算 1 项）；减益徽章计数只算天气负面+pactDebuffs，不包含 pactBuffs；强化卡数
   * 用 runCards.length；套装数遍历 ELEM_SETS 中 setOn 为真的项。数量 >99 显示 '99+'；为 0 不加 <span class=n>
   * 角标并给图标加 dim 类压暗，>0 则移除 dim。每项用 id 找 DOM，不存在就跳过，容忍测试/旧页面缺节点。 */
  var w = wx(), sp = wxSplit();
  var dbs = pactDebuffs();
  var nSets = 0; for (var s2 in ELEM_SETS) if (setOn(s2)) nSets++;
  var chipDefs = [
    { id:'swWx',   txt:w.icon,        n:0 },
    { id:'swBuff', txt:'📈',          n:1 + sp.up.length },
    { id:'swDeb',  txt:'🔻',          n:sp.down.length + dbs.length },
    { id:'swCard', txt:'🎴',          n:runCards.length },
    { id:'swSet',  txt:'🧩',          n:nSets }
  ];
  for (var c = 0; c < chipDefs.length; c++){
    var ch = document.getElementById(chipDefs[c].id);
    if (!ch) continue;
    var badge = chipDefs[c].n > 0 ? '<span class="n">' + (chipDefs[c].n > 99 ? '99+' : chipDefs[c].n) + '</span>' : '';
    ch.innerHTML = chipDefs[c].txt + badge;
    try { ch.classList[chipDefs[c].n > 0 ? 'remove' : 'add']('dim'); } catch (e) {}
  }
  var body = document.getElementById('swBody');
  if (body && sideOpen){
    /* 只有展开时才重建正文并挂 #swWxMore 的 click：stopPropagation 防止冒泡到 #swStrip 的收起/展开开关，
     * 然后 showWeatherHelp()（04-towers.js，会打开天气说明弹层并暂停游戏）。收展时保留旧 innerHTML 不重算。
     * 最后给 #swStrip 设 title '点一下收起' 作悬停提示；折叠状态不设置该提示（由原有文案负责）。 */
    body.innerHTML = swBodyHtml();
    var more = document.getElementById('swWxMore');
    if (more) more.addEventListener('click', function(ev){ ev.stopPropagation(); showWeatherHelp(); });
    var inner = document.getElementById('swStrip');
    if (inner) inner.title = '点一下收起';
  }
}
/* ===== v8.23 版本信息面板 =====
   毛毛要求：「以后别人反馈 bug 就能看到版本之类的详细信息，点开可以查看，然后再点一下可以关上」。
   所以主界面右上角的版本号按钮就是入口：点一下弹出，点「关闭」或再点一次版本号收起。
   内容尽量把「报 bug 需要的信息」一次给全：版本 / 构建号 / 环境 / 存档进度 / 许可信息，
   并且提供一个「复制全部信息」按钮，别人一键复制就能贴出来。 */
/* verInfoRows：采集用户反馈问题时需要的版本/环境/进度，生成“标签—内容”二维表。
 * 无参数；@returns {Array<[string, string]>} 每项 [标签,值]，其中标签为空字符串的项表示视觉分隔空行。
 * 副作用：只读取 navigator.userAgent（在 try 内防环境缺 navigator）、localStorage.td_best / td_endless_best
 * （parseInt 十进制，失败或读不到都回退 0）、全局 prog.stars、achCount()、ELEMS 的键数、BUFF_POOL.length、
 * LEVELS.length、ACHIEVEMENTS.length、gameVerStr()/BUILD_CODE、W/H/devicePixelRatio；不改任何状态。
 * 正则：/Android\s+([0-9.]+)/ 取 Android 系统版本；/Chrome\/([0-9.]+)/ 取内核/WebView 版本；
 * /;\s*([^;)]+)\s+Build\// 从常见 `...; 机型 Build/...` 的 UA 中取机型，任何一项匹配不到都显示「未知」。
 * 构建日期是文案常量 2026-09-13；本函数不负责渲染（showVerInfo 渲染，verInfoText 用于复制）。 */
function verInfoRows(){
  var ua = '';
  try { ua = navigator.userAgent || ''; } catch (e) { ua = ''; }
  var android = (ua.match(/Android\s+([0-9.]+)/) || [])[1] || '未知';
  var chrome = (ua.match(/Chrome\/([0-9.]+)/) || [])[1] || '未知';
  var model = (ua.match(/;\s*([^;)]+)\s+Build\//) || [])[1] || '未知';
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
    ['游戏版本',  'v' + gameVerStr() + '（构建号 ' + BUILD_CODE + '）'],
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
/* 版本信息面板的纯文本版（分享/复制用，供剪贴板按钮调用）*/
/* verInfoText：把 verInfoRows() 的二维表转成可粘贴的纯文本。
 * 无参数；@returns {string} 第一行固定「《共鸣之塔》版本信息」，其后每行「标签：值」；标签为空的占位项转成
 * 空行分段，行间用 \n（换行）连接。只读采集数据、无 DOM/存储副作用；22-boot.js 的 #verCopyBtn 调它再尝试复制。 */
function verInfoText(){
  var rows = verInfoRows(), out = ['《共鸣之塔》版本信息'];
  for (var i = 0; i < rows.length; i++){
    if (!rows[i][0]){ out.push(''); continue; }
    out.push(rows[i][0] + '：' + rows[i][1]);
  }
  return out.join('\n');
}
/* 打开版本信息弹层：按行渲染版本号、构建号、更新地址等信息 */
/* showVerInfo：把 verInfoRows() 渲染成 #verBody 的行卡片并显示版本信息弹层。
 * 无参数、@returns {undefined}。副作用：拼 HTML 写入 #verBody.innerHTML（空标签项写成高 7px 的占位 div，
 * 其余是两列 flex 行，左标签灰色、右值亮色且长串可换行）；移除 #verOv 的 hidden 类使其可见；try SFX.click()
 * 播放点击音（静默忽略音频错误）。假定 #verBody 与 #verOv 存在，缺失会抛错；不改版本号或存档。 */
function showVerInfo(){
  var rows = verInfoRows(), h = '';
  for (var i = 0; i < rows.length; i++){
    if (!rows[i][0]){ h += '<div style="height:7px"></div>'; continue; }
    h += '<div style="display:flex;gap:10px;justify-content:space-between;padding:6px 10px;border-radius:9px;'
      + 'background:rgba(28,20,52,.8);border:1px solid rgba(160,140,255,.2);margin-bottom:4px;">'
      + '<span style="flex:0 0 auto;font-size:11.5px;color:#a894d8;">' + rows[i][0] + '</span>'
      + '<span style="flex:1;text-align:right;font-size:12px;color:#eaf3ff;overflow-wrap:anywhere;">' + rows[i][1] + '</span>'
      + '</div>';
  }
  document.getElementById('verBody').innerHTML = h;
  tdOvShow('verOv');   // 2026-12-26：版本信息层淡入
  try { SFX.click(); } catch (e) {}
}
/* 关闭版本信息弹层 */
/* hideVerInfo：给 #verOv 加回 hidden 类隐藏弹层，并尝试 SFX.click()。无参数、@returns {undefined}；
 * 不清空 #verBody 内容（下次打开会重写）；仅显示层操作，不改游戏进度。 */
function hideVerInfo(){
  tdOvHide('verOv');   // 2026-12-26：版本信息层淡出后再隐藏
  try { SFX.click(); } catch (e) {}
}
/* 版本信息弹层的开关切换（顶部版本号按钮点击时调用）*/
/* toggleVerInfo：读 #verOv 当前是否带 hidden 类决定显示还是隐藏：可见时 hideVerInfo()，否则 showVerInfo()。
 * 无参数、@returns {undefined}；副作用是调用上面的显隐函数。22-boot.js 绑定 #homeVer 点击到它；
 * 兼容该元素暂不存在时走 showVerInfo（后者需要 #verOv/#verBody 存在）。 */
function toggleVerInfo(){
  var el = document.getElementById('verOv');
  /* 2026-12-26：正在淡出（mm-fade-out）也算“已关”，这时的第二次点击重新淡入而不是再次隐藏。 */
  if (el && !el.classList.contains('hidden') && !el.classList.contains('mm-fade-out')) hideVerInfo(); else showVerInfo();
}
/* 刷新 HUD：护盾、技能栏、左侧信息栏、天气框、金币/血量/波次等全部顶部状态（每帧调用）*/
/* updateHud：刷新屏幕上的 HUD 展示（不是战斗结算）。无参数、@returns {undefined}。
 * 副作用：按顺序读取状态并写 DOM——#shieldTxt（BUFFS.shieldHP>0 显示 🛡+数值，否则清空，节点缺失跳过）；
 * renderSkillBar() 同步技能冷却/选中态；updateSideBar() 用签名缓存刷新左侧栏；#wxBox 写当前天气图标/名字，
 * title 写 wx().desc 供长按或悬停查看；#gold 的 textContent 用 goldText()（来自 BigInt 精确账本，不是普通数字）；
 * 金币文本长度 >10 时把字号从 15px 起按每多 1 位减 0.65px 自适应缩小，最低 10.5px，未超长时把 inline fontSize
 * 清回 '' 交由 CSS；#wave 写当前波次；#hpfill 的 width 写 max(0,hp/MAXHP×100)+'%'（只防负值不封顶）。
 * 注意 #gold/#wave/#hpfill 直接按 id 取，页面上必须存在这些节点。此函数不修改任何战斗状态或存档；
 * 16-loop 的 frame() 在正常运行且未暂停/未开面板时每帧调用它，因此昂贵部分应继续走签名/条件保护。 */
function updateHud(){
  var _shEl = document.getElementById('shieldTxt');
  if (_shEl) _shEl.textContent = (BUFFS && BUFFS.shieldHP > 0) ? ('🛡' + BUFFS.shieldHP) : '';
  renderSkillBar();          /* v8.5：技能栏冷却/选择态同步 */
  updateSideBar();           /* v8.18：左侧信息栏（内部有签名比对，值没变就不动 DOM）*/
  var _wxEl = document.getElementById('wxBox');
  if (_wxEl){
    var _wo = wx();
    _wxEl.textContent = _wo.icon + ' ' + _wo.name;
    _wxEl.title = _wo.desc;
  }
  var _gEl = document.getElementById('gold'), _gTxt = goldText();
  _gEl.textContent = _gTxt;
  /* v7.9：位数变多时自动缩小（无尽后期几十位金币也不会把顶部状态条撑爆） */
  _gEl.style.fontSize = _gTxt.length > 10 ? Math.max(10.5, 15 - (_gTxt.length - 10) * 0.65).toFixed(1) + 'px' : '';
  document.getElementById('wave').textContent = wave;
  document.getElementById('hpfill').style.width = Math.max(0, hp / MAXHP * 100) + '%';
}
/* 底部提示语剩余显示秒数（showTip 设值，draw 里倒计时）*/
var tipT = 0;
var HINT_ON = false;         /* v9.15：底部新手提示条默认关闭 —— 新手提示只属于「🎓 新手教学」*/
/* 显示/隐藏新手提示栏（仅第 1 关显示）*/
/* hintBar：控制底部提示条 #tip 是否作为常驻新手提示显示。
 * @param {*} on 任意值，强制转布尔：真显示 block，假隐藏 none。@returns {undefined}。
 * 副作用：写全局 HINT_ON=!!on 及 #tip.style.display（节点缺失时跳过元素写入但仍改 HINT_ON）。
 * 20-book.js 仅在新手教学 startTutorial 时传 true，普通关卡/无尽/清理流程传 false；与 showTip() 共用同一个
 * #tip。16-loop.js 在 tipT 过期且 HINT_ON 为真时会把提示文案和颜色恢复为默认引导语。 */
function hintBar(on){
  HINT_ON = !!on;
  var te = document.getElementById('tip');
  if (te) te.style.display = on ? 'block' : 'none';
}
/* 屏幕底部弹一条黄色提示语，1.6 秒后自动淡出（各类拦截与反馈都用它）*/
/* showTip：把一句即时反馈写到屏幕底部 #tip，并设为醒目黄色、重置显示计时。
 * @param {*} t 要显示的文案（赋给 textContent，按字符串呈现）。@returns {undefined}。
 * 副作用：修改 #tip.textContent、#tip.style.color='#ffd76a'、全局 tipT=1.6 秒；无返回值、不存盘。
 * 读代码时注意：本函数本身不创建定时器，“1.6 秒”由 16-loop.js 的 frame() 递减 tipT 来计时；
 * 原注释说“自动淡出”，但现行 frame() 只会在 tipT<=0 且 HINT_ON 为真时把 #tip 的文字/颜色复位成默认引导，
 * 并不会做透明度渐隐；HINT_ON 为假（普通关卡默认）时最后一条提示会保留在底部，直到下一条覆盖或 hintBar
 * 控制显隐。这里只如实说明现状，不改提示系统。showTip 假定页面有 #tip 节点。 */
function showTip(t){
  var el = document.getElementById('tip');
  el.textContent = t; el.style.color = '#ffd76a'; tipT = 1.6;
}
/* 音频主增益节点（WebAudio 输出链的入口，懒创建）*/
var masterGain = null;
/* 确保音频主输出链存在（增益 + 压缩器），返回主增益节点；WebAudio 不可用时返回 null */
/* ensureMaster：懒创建并返回 WebAudio 的总输出链入口。
 * 无参数；@returns {GainNode|null} AC 尚未创建（initAudio 未跑/浏览器不支持）时返回 null。
 * 首次调用时创建 masterGain 并把增益设为 0.9；支持 DynamicsCompressor 时接 masterGain→压缩器→AC.destination，
 * 否则直接接 masterGain→AC.destination 作兼容。压缩器用于压住多个音效同时触发时的峰值、保护听感；
 * 后续调用直接复用已建节点。副作用是向音频图添加节点；本身没有 try/catch，构造异常需由调用者兜住。 */
function ensureMaster(){
  if (!AC) return null;
  if (!masterGain){
    masterGain = AC.createGain(); masterGain.gain.value = 0.9;
    var comp = AC.createDynamicsCompressor ? AC.createDynamicsCompressor() : null;
    if (comp){ masterGain.connect(comp); comp.connect(AC.destination); }
    else masterGain.connect(AC.destination);
  }
  return masterGain;
}
/* ================= 音效 / 音乐（纯 Web Audio 合成，不依赖任何音频素材）=================
   tone/chord/noiseSfx 负责发声，SFX 是各类界面的音色配方，MUSIC/M_CHORDS 是内置合成 BGM。
   下面 bgmDeck/bgmCur 是旧外部音频 BGM 的兼容逻辑：当前仓库没有 <audio> 元素/音频文件，
   bgmDeckEl() 会返回 null，游戏自动使用内置合成 BGM，不会报错或发出 404。 */
var SFX_ON = true;    // 音效总开关（设置面板可关；持久化到 td_settings）
var MUSIC_ON = true;  // 背景音乐开关（独立于音效）
var sfxBudget = 10;   // 每帧允许播放的音效数量：倍速越高给得越少，
                      // 否则 100x 时一帧内几十个子步同时开火 → 音效叠在一起爆响
/* tone：播放一个带频率（可选扫频）、音量包络和声像的振荡器音符，是全部音效/合成 BGM 的基本发声单元。
 * @param {object} o 音符参数：o.freq 起始频率 Hz（必需）；o.dur 持续时间秒（必需）；o.vol 峰值增益（缺省 0.05，
 *   注意 0 会被 || 变成默认值）；o.type 振荡器波形（sine 纯音/柔、triangle 三角波/暖、square 方波/复古亮、
 *   sawtooth 锯齿/锋利，默认 triangle）；o.freq2 可选终止频率，给了就在 dur 内做指数扫频（下限 30Hz）；
 *   o.delay 延迟起音秒数（缺省 0，用于和弦错开/旋律间隔）；o.pan 可选 -1~1 声像（非零且支持 StereoPanner
 *   才启用，0/未给默认不接声像）；o.music 为真表示音乐声部，可在 SFX_ON 关闭时继续响。
 * @returns {undefined}。副作用：在 AC.currentTime+delay 排定振荡器与增益节点，输出经 ensureMaster() 的
 * 总链路到扬声器；无音频上下文或关闭非音乐音效时直接返回，实际创建/排定节点的异常由内层 try/catch
 * 吞掉（ensureMaster() 自身不在这层 try 内）。
 * 包络原理：Web Audio 的指数斜坡不能直接对准 0，所以用极小正数 0.0001 起音，0.008 秒内上升到峰值 vol，
 * 再在 dur 内指数衰减回 0.0001，听感像自然起音的短促敲击；osc.stop 多留 0.03 秒尾巴避免提前截断爆音。
 * SFX_ON 只控制非音乐音效，MUSIC_ON 不在这里判断（由 musicTick 控制是否调用，music:true 仅绕过 SFX_ON）。 */
function tone(o){
  if (!SFX_ON && !o.music) return;      // 音乐走 music 标志，与「音效」开关互不影响
  if (!AC) return; var m = ensureMaster(); if (!m) return;
  try {
    var t0 = AC.currentTime + (o.delay || 0);
    var osc = AC.createOscillator(), g = AC.createGain();
    osc.type = o.type || 'triangle';
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.freq2) osc.frequency.exponentialRampToValueAtTime(Math.max(30, o.freq2), t0 + o.dur);
    var v = o.vol || 0.05;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(v, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    osc.connect(g);
    if (o.pan && AC.createStereoPanner){                 // 按屏幕位置做声像（左/右）
      var pn = AC.createStereoPanner(); pn.pan.value = o.pan; g.connect(pn); pn.connect(m);
    } else g.connect(m);
    osc.start(t0); osc.stop(t0 + o.dur + 0.03);
  } catch (e) {}
}
/* 播放一段程序合成的噪声音效（爆炸/受击等），支持延迟与左右声像 */
/* noiseSfx：生成并播放一段滤波噪声（一瞬间的白噪声爆炸/撞击/风声）。
 * @param {number} dur 长度秒；@param {number} vol 增益（缺省 0.08，0 也回退默认）；@param {number} cut 低通滤波器
 *   截止频率 Hz（缺省 1200）；@param {number} [delay=0] 延迟起音秒；@param {number} [pan] 可选 -1~1 声像，
 *   非零且支持 StereoPanner 时启用。@returns {undefined}。副作用：在 AudioContext 里新建单声道缓冲
 *   （sampleRate×dur 个采样点，至少 1 点）与 BufferSource/BiquadFilter/Gain/StereoPanner 节点并播放；
 *   只在 SFX_ON 为真、AC 可用且 ensureMaster 成功时执行，否则静默返回；音乐开关不由本函数判断。
 * 波形：每个采样在 [-1,+1) 均匀随机乘 (1-i/len)^1.6 的衰减包络，开头最响、尾端趋近 0；再经 lowpass 把
 * 高频压到 cut 以下，所以同一段随机噪声靠 cut/时长/音量就能区分爆炸（低频长）、轻响（高频短）。
 * 声像由 pan 参数决定，噪声源播放完缓冲自动结束，无需手动 stop。 */
function noiseSfx(dur, vol, cut, delay, pan){
  if (!SFX_ON) return;
  if (!AC) return; var m = ensureMaster(); if (!m) return;
  try {
    var t0 = AC.currentTime + (delay || 0);
    var len = Math.max(1, Math.floor(AC.sampleRate * dur));
    var buf = AC.createBuffer(1, len, AC.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.6);
    var src = AC.createBufferSource(); src.buffer = buf;
    var f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut || 1200;
    var g = AC.createGain(); g.gain.value = vol || 0.08;
    src.connect(f); f.connect(g);
    if (pan && AC.createStereoPanner){
      var pn2 = AC.createStereoPanner(); pn2.pan.value = pan; g.connect(pn2); pn2.connect(m);
    } else g.connect(m);
    src.start(t0);
  } catch (e) {}
}
/* 同时播放多个音高组成和弦（依次带极小延迟，避免相位重叠）*/
/* chord：把多个音符按 12ms（i×0.012 秒）的微小时间差依次排成和弦/琶音。
 * @param {number[]} freqs 各音频率 Hz（数组，按顺序逐个 tone）；@param {number} dur 每个音的持续秒数；
 * @param {number} vol 每个音的峰值音量；@param {string} [type] 振荡器波形，缺省 sine（纯音和弦最柔）。
 * @returns {undefined}。副作用：循环调用 tone() 排定 freqs.length 个音符，每个没有独立 music 标志（受
 * SFX_ON 门控），失败由 tone 内部吞咽。错开的 12ms 可避免所有音同一采样起振相位叠加，同时听感像轻扫弦；
 * 音量为每个音各自 vol，总和由总增益与压缩器兜底；不读取/修改 MUSIC 状态。 */
function chord(freqs, dur, vol, type){
  for (var i = 0; i < freqs.length; i++) tone({ freq:freqs[i], dur:dur, vol:vol, type:type || 'sine', delay:i * 0.012 });
}
/* ===== v5.7 音效增强 ===== */
/* 屏幕 x → 声像（-0.85 左 ←→ +0.85 右） */
/* panOf：把画布逻辑横坐标 x 线性映射成左右声像值。
 * @param {number} x 声源在战场上的逻辑像素 X（通常是塔中心或敌人位置）；@returns {number} [-0.85,+0.85]
 * 的声像：最左 x=0 → -0.85，最右 x=W → +0.85，中间 x=W/2 → 0。纯计算无副作用；W=0（尺寸尚未初始化）时
 * 返回 0 避免除零。上限留 0.15 不到满声道，既保留方向感又不会让单侧耳机听起来过偏。
 * 该值交给 tone/noiseSfx 的 pan 参数，由 StereoPanner 实现左右定位。 */
function panOf(x){
  if (!W) return 0;
  var p = (x / W) * 1.7 - 0.85;
  return p < -0.85 ? -0.85 : (p > 0.85 ? 0.85 : p);
}
/* 八座会开火的塔各自的「开火音」：音色/音高完全不同，闭眼也能听出哪座塔在打（辅助塔不攻击、没有开火音） */
/* TOWER_VOICE 数据表：key=塔元素键；value=发射音配方或 null。字段含义：n 是可选噪声三连
 * [时长秒, 音量, 低通截止 Hz]，null 表示只有振荡器主音；f1 起始频率 Hz、f2 终止频率 Hz（毫秒级指数扫频，
 * 下降多表现炮击/落点）；dur 主音秒数；vol 峰值增益；type 波形。火=sawtooth 300→90Hz 配噪声像喷火；
 * 冰=sine 2300→1500Hz 高而短；雷=square 1400→380Hz 带高频噪声；毒=sine 220→165Hz 低沉绵长；
 * 物理=square 520→180Hz；狙击=triangle 1800→260Hz 长下降带噪声；榴弹=sine 140→48Hz 最低最厚；
 * 机枪=square 1050→460Hz 极短促 + 高频噪声（0.16 秒一发，音色必须和雷电的长扫频区分开）；
 * 辅助=null（不攻击，没有开火音）。9 座塔现在全部登记；以后新增攻击塔若漏登记，towerShot() 会静默跳过。 */
var TOWER_VOICE = {
  fire:    { n:[0.14, 0.045, 900],  f1:300,  f2:90,   dur:0.16, vol:0.045, type:'sawtooth' },
  ice:     { n:[0.06, 0.02, 4200],  f1:2300, f2:1500, dur:0.12, vol:0.026, type:'sine' },
  thunder: { n:[0.06, 0.04, 3200],  f1:1400, f2:380,  dur:0.09, vol:0.030, type:'square' },
  poison:  { n:[0.10, 0.02, 600],   f1:220,  f2:165,  dur:0.22, vol:0.030, type:'sine' },
  phys:    { n:null,                f1:520,  f2:180,  dur:0.08, vol:0.040, type:'square' },
  sniper:  { n:[0.20, 0.055, 2600], f1:1800, f2:260,  dur:0.20, vol:0.055, type:'triangle' },
  mortar:  { n:[0.10, 0.05, 500],   f1:140,  f2:48,   dur:0.26, vol:0.060, type:'sine' },
  /* 机枪：高频速射，主音只留 55ms，否则 0.16 秒一发的节奏会糊成连续蜂鸣；噪声是枪口爆音。
   * 和雷电的差异在主音长度/频率（square 1050→460Hz 0.055s 对比 square 1400→380Hz 0.09s）。 */
  gatling: { n:[0.03, 0.022, 5200], f1:1050, f2:460,  dur:0.055, vol:0.022, type:'square' },
  support: null
};
/* 炮塔开火音效：按塔的元素音色播放，并按屏幕位置做左右声像；受每帧音效预算限流 */
/* towerShot：按开火塔的元素播放对应炮击音，是实战开火声的分派入口（由 09-fire.updateTowers 按 35% 概率调用）。
 * @param {string} elem 塔元素键，对应 TOWER_VOICE；@param {number} x 塔中心逻辑像素 X，用于 panOf() 定位声像。
 * @returns {undefined}。副作用：先查 TOWER_VOICE，没有该键或该项为 null（support）或未登记的新塔直接不发声也不耗预算；
 * 若每帧预算 sfxBudget≤0 则静默（16-loop 根据倍速把它重置为 10/4/2，高倍速压低叠音），否则先减 1；
 * 然后按 pan 调可选的 noiseSfx 与 tone 排入开火音，实际是否出声还取决于 SFX_ON/AC（tone/noise 内部判断）。
 * 预算在调用 tone 前就扣除，即使静默关闭也会消耗；这是有意的限流。 */
function towerShot(elem, x){
  var v = TOWER_VOICE[elem];
  if (!v) return;
  if (sfxBudget <= 0) return;      // 倍速限流：超出本帧预算就静默
  sfxBudget--;
  var pan = panOf(x);
  if (v.n) noiseSfx(v.n[0], v.n[1], v.n[2], 0, pan);
  tone({ freq:v.f1, freq2:v.f2, dur:v.dur, vol:v.vol, type:v.type, pan:pan });
}
/* 十一种怪各自的「阵亡音」 */
/* 【2026-12-27 注】「十一种」是旧口径：DIE_VOICE 实际只登记了 10 种基础敌人（normal/fast/armor/shield/healer/
 * splitter/spawn2/bomber/elite/charger）；BOSS 不走本表（enemyDie 单独调 SFX.bossKill），未登记的
 * thief/phase/bulwark/airdrop 会回退 normal 的音色，详见下方 DIE_VOICE 表说明。 */
/* DIE_VOICE 数据表：key=基础敌人类型键；字段同 TOWER_VOICE：n 可选噪声 [时长,音量,截止Hz] 或 null，
 * f1/f2 起止频率 Hz，dur 秒，vol 峰值，type 波形。不同基础兵种用不同走势：normal/fast/shield/healer/splitter
 * 等向上扫频或轻高音，armor/bomber/charger 等向下扫频配低频噪声作厚重爆裂；数值是听感配方，不是战斗伤害。
 * BOSS 不落在这张表里（enemyDie 单独走 SFX.bossKill）；表里没有的后续类型（如盗金贼/相位/壁垒/空投）回退
 * 到 normal 的音色。修改表只影响音效，别把这里当 ENEMIES 战斗数据。 */
var DIE_VOICE = {
  normal:  { n:null,                 f1:620,  f2:1320, dur:0.10, vol:0.045, type:'triangle' },
  fast:    { n:null,                 f1:900,  f2:1900, dur:0.08, vol:0.040, type:'triangle' },
  armor:   { n:[0.14, 0.05, 900],    f1:260,  f2:90,   dur:0.18, vol:0.060, type:'square' },
  shield:  { n:null,                 f1:1500, f2:2600, dur:0.14, vol:0.045, type:'sine' },
  healer:  { n:null,                 f1:1200, f2:1750, dur:0.16, vol:0.040, type:'sine' },
  splitter:{ n:[0.12, 0.04, 1400],   f1:400,  f2:150,  dur:0.20, vol:0.055, type:'sawtooth' },
  spawn2:  { n:null,                 f1:800,  f2:1500, dur:0.07, vol:0.030, type:'triangle' },
  bomber:  { n:[0.25, 0.07, 700],    f1:160,  f2:60,   dur:0.28, vol:0.075, type:'sawtooth' },
  elite:   { n:null,                 f1:700,  f2:1400, dur:0.22, vol:0.060, type:'square' },
  charger: { n:[0.18, 0.06, 800],    f1:200,  f2:70,   dur:0.24, vol:0.065, type:'square' }
};
/* 敌人死亡音效：BOSS 走专用尾音，其余按敌人类型取音色，并受音效预算限流 */
/* enemyDie：按被击杀敌人的类型播放阵亡音（由 08-boss.killEnemy 调用）。
 * @param {string} type 敌人类型键（对应 DIE_VOICE，未登记回退 normal）；@param {number} combo 当前累计连杀数
 *   （用来轻微升高音调，缺省/0 按 0 处理）；@param {number} x 死亡位置逻辑像素 X，用于 panOf() 声像。
 * @returns {undefined}。副作用：先像 towerShot 一样检查并扣除本帧 sfxBudget（≤0 则静默，BOSS 也要先通过
 * 预算），再算 pan；若 type==='boss' 直接调用 SFX.bossKill()（爆炸噪声+低频锯齿+三角和弦尾音）并返回，
 * 不吃连杀升调；否则取 DIE_VOICE[type]||normal，算 k=1+min(combo,25)×0.03（越高越尖，最多 ×1.75），
 * 按需播噪声以及把 f1/f2 都乘 k 的扫频主音。音量/波形由表定，不修改游戏数值。 */
function enemyDie(type, combo, x){
  if (sfxBudget <= 0) return;      // 倍速限流
  sfxBudget--;
  var pan = panOf(x);
  if (type === 'boss'){ SFX.bossKill(); return; }        // BOSS 保留原有的爆炸尾音
  var v = DIE_VOICE[type] || DIE_VOICE.normal;
  var k = 1 + Math.min(combo || 0, 25) * 0.03;           // 连杀越多音调越高（保留老手感）
  if (v.n) noiseSfx(v.n[0], v.n[1], v.n[2], 0, pan);
  tone({ freq:v.f1 * k, freq2:v.f2 * k, dur:v.dur, vol:v.vol, type:v.type, pan:pan });
}
/* ===== v6.4 背景音乐：纯 Web Audio 合成（无素材），4 小节循环 Am-F-C-G + 动态变化 ===== */
/* MUSIC：内置合成 BGM 的播放状态（只有 musicTick 读写）。t 是本拍尚未用完的累计秒数（rawDt 加上去、
 * 每拍减 spb），beat 是 0~15 的当前拍编号（每小节 4 拍、共 4 小节循环），bpm 是当前速度（每分钟拍数，
 * 由 musicTick 按波次/残血重算后写回供查看），不是音频对象、不触发任何音效，也不随游戏倍速变快。 */
var MUSIC = { t: 0, beat: 0, bpm: 92 };
/* 内置合成 BGM 的 4 小节和弦进行（Am-F-C-G，每个数组是一个小节的和弦音高）*/
var M_CHORDS = [
  [220.00, 261.63, 329.63],   // Am
  [174.61, 220.00, 261.63],   // F
  [196.00, 246.94, 329.63],   // C
  [196.00, 246.94, 293.66]    // G
];
/* 与 M_CHORDS 逐小节对应的贝斯音高 */
var M_BASS = [110.00, 87.31, 98.00, 98.00];
/* ===== 旧外部音频 BGM 兼容逻辑（当前版本已移除外部音频；自动回退到内置合成音乐）=====
   之前用 <audio id="bgm"/"bgm2"> 做双声道交叉淡化；2026-12-25 起公开版本不再包含音乐/音频，
   也没有 <audio> 元素。bgmDeckEl() 会返回 null，所有 bgm* 调用安全跳过，musicTick 走内置合成 BGM。
   保留此段仅避免大改游戏主循环；不要依赖这里产生声音。 */
/* 兼容层状态说明：下面的 bgmOK/bgmDeck/bgmVol/bgmRate/bgmMaster 等只服务于旧外部 <audio> 双声道播放，
 * 目前页面既无 #bgm/#bgm2 也无音频文件，所以 bgmDeck 两个槽会一直是 null、bgmOK 一直是 false；真正发声的
 * 是 musicTick() 里 !bgmOK 时运行的 Web Audio 合成分支。不要把这些兼容变量误当成合成 BGM 的音量/速度。 */
var bgmOK = false;
var BGM_XF = 1.0;                 /* 交叉淡化时长（秒） */
var bgmDeck = [null, null];       /* 两个播放声道 */
var bgmCur = 0;                   /* 当前主声道下标 */
var bgmVol = 0.42;                /* 目标音量（bgmAdapt / bgmSetVol 写入） */
var bgmRate = 1;                  /* 目标速率（bgmAdapt 写入） */
var bgmFade = 0, bgmFadeDur = BGM_XF;   /* 淡化剩余秒数 / 本次淡化总时长 */
var bgmWarm = false;              /* 第二声道是否已预热 */
/* bgmDeckEl：按声道下标取（并惰性缓存）旧外部音频元素。
 * @param {number} i 声道下标，0=第一声道（DOM id 'bgm'）、1=第二声道（id 'bgm2'）；内部用 i|0 取整。
 * @returns {HTMLAudioElement|null} 找到的 <audio>；当前版本没有这些元素，返回 null，下面所有播放操作跳过。
 * 副作用：第一次找到某声道时把它存进 bgmDeck[i]，并用 __bgmHooked 标记只挂一次三个监听：
 *   ① playing：若此时它正是 bgmCur 所指主声道，置 bgmOK=true 并 bgmWarmUp() 预热备用声道；
 *   ② error：若它是主声道，置 bgmOK=false（下一帧 musicTick 退回合成 BGM）；
 *   ③ ended（兜底）：若它是主声道，归零 currentTime、恢复 bgmVol 并调用 play()，Promise 拒绝被忽略，
 *      防止设备拿不到 duration、交叉淡化没接手时音乐直接停掉。
 * 闭包里的 el 是该声道元素，bgmDeckEl(bgmCur) === el 在回调触发时判断“还是主声道吗”。无网络请求。 */
function bgmDeckEl(i){
  i = i | 0;
  if (!bgmDeck[i]){
    var el = document.getElementById(i === 0 ? 'bgm' : 'bgm2');
    if (!el) return null;
    bgmDeck[i] = el;
    if (!el.__bgmHooked){
      el.__bgmHooked = true;
      el.addEventListener('playing', function(){
        if (bgmDeckEl(bgmCur) === el){ bgmOK = true; bgmWarmUp(); }
      });
      el.addEventListener('error', function(){ if (bgmDeckEl(bgmCur) === el) bgmOK = false; });
      /* 兜底：真播到曲尾还没轮到淡出（比如拿不到 duration）→ 立刻从头接上，不让音乐停 */
      el.addEventListener('ended', function(){
        if (bgmDeckEl(bgmCur) !== el) return;
        try {
          el.currentTime = 0; el.volume = bgmVol;
          var p0 = el.play(); if (p0 && p0.catch) p0.catch(function(){});
        } catch (e) {}
      });
    }
  }
  return bgmDeck[i];
}
/* 第一声道确认能响之后再预热第二声道（避免「打不开音频」的设备白占内存） */
/* bgmWarmUp：第一声道确认能播放后，一次性把备用声道 (#bgm2) 的 preload 设成 auto 并 load() 预载。
 * 无参数、@returns {undefined}。若 bgmWarm 已为真直接返回；bgmDeckEl(1) 返回 null（当前版本/设备没有元素）
 * 也返回且不置标志，未来真有元素时还会再试；拿到元素就先置 bgmWarm=true，再在 try/catch 内设 preload 与
 * load()（抛错也只忽略，不回滚标志）。副作用为改元素属性/触发加载。 */
function bgmWarmUp(){
  if (bgmWarm) return;
  var el = bgmDeckEl(1); if (!el) return;
  bgmWarm = true;
  try { el.preload = 'auto'; if (el.load) el.load(); } catch (e) {}
}
/* ── v9.0 淡入淡出：主淡化系数（0~1）。最终音量 = bgmVol × bgmMaster。
   与循环交叉淡化（bgmFade）相互独立：那个管「换声道」，这个管「整体起落」。
   毛毛要求：「开始游戏时音乐弱起，结束也一样」—— 起手 2 秒渐入，收尾 1.2 秒渐出。 ── */
var bgmMaster = 1;        /* 当前淡化系数 */
var bgmMTarget = 1;       /* 目标系数 */
var bgmMSpeed = 1;        /* 每秒变化量（1/秒数） */
var bgmPauseT = null;     /* 渐出后真正暂停的定时器 */
var bgmFirstPlay = true;  /* v9.1：弱起只做本局第一次起播（见 bgmPlay 注释） */

/* 设定淡化目标：target 0~1，secs 秒走完 */
/* bgmFadeTo：设定旧外部音频“整体起落”淡化的目标音量系数和走完时间。
 * @param {number} target 目标系数，Number 转换后夹到 [0,1]，非法值按 0；@param {number} secs 过渡持续秒数，
 *   大于 0 时速度为 1/secs（每秒走完整量程的相应比例），非正/非法数用 99 近似瞬时。@returns {undefined}。
 * 只写 bgmMTarget/bgmMSpeed，由 bgmFadeTick 每帧 Linear 推进 bgmMaster；不改 bgmVol 目标音量，也不直接改
 * 合成 BGM。无 DOM/音频副作用。 */
function bgmFadeTo(target, secs){
  bgmMTarget = Math.max(0, Math.min(1, Number(target) || 0));
  bgmMSpeed = (Number(secs) > 0) ? (1 / Number(secs)) : 99;
}
/* 每帧推进淡化（由 musicTick 调用）；返回是否仍在淡化中 */
/* bgmFadeTick：按真实帧间隔推进旧音频的整体淡化系数 bgmMaster。
 * @param {number} rawDt 未经倍速放大的帧间隔秒数（16-loop 传入）；@returns {boolean} 本次是否推进过
 *   （处于过渡中为 true，哪怕这一帧刚好到目标；已经在目标上下一帧返回 false）。
 * 线性移动 step=bgmMSpeed×rawDt，向 bgmMTarget 靠近并用 Math.min/Math.max 防越过，纯状态修改、无音频调用；
 * 由 bgmXfadeTick 调用，且只有旧音频路径才会用 bgmMaster 设元素音量。 */
function bgmFadeTick(rawDt){
  if (bgmMaster === bgmMTarget) return false;
  var step = bgmMSpeed * rawDt;
  if (bgmMaster < bgmMTarget) bgmMaster = Math.min(bgmMTarget, bgmMaster + step);
  else bgmMaster = Math.max(bgmMTarget, bgmMaster - step);
  return true;
}
/* 当前该给 <audio> 设的音量（目标音量 × 淡化系数） */
/* bgmV：@returns {number} 旧外部音频当前应设的音量 = 基础目标音量 bgmVol × 整体淡化系数 bgmMaster（0~1）。
 * 无参数、纯计算，不读取任何 <audio>；合成 BGM 不用这个值。 */
function bgmV(){ return bgmVol * bgmMaster; }

/* 设置背景音乐目标音量并立即应用到当前声道（淡化进行中则交给淡化曲线处理）*/
/* bgmSetVol：设定旧外部音频的音量目标并把非淡化状态立即应用。
 * @param {number} v 期望音量，Number 转换后夹到 [0,1]，非法值按 0；@returns {undefined}。
 * 先写 bgmVol；若循环交叉淡化 bgmFade>0，只记录目标并返回（避免与交叉曲线互相覆盖音量，bgmXfadeTick
 * 下一帧会用新 bgmV() 重算）；否则遍历 0/1 两个声道，主声道设 bgmV()、备用声道设 0，异常忽略。
 * bgmDeckEl 在当前版本返回 null 时循环直接跳过，因此只是记下参数。 */
function bgmSetVol(v){
  bgmVol = Math.max(0, Math.min(1, Number(v) || 0));
  if (bgmFade > 0) return;                  /* 淡化中：音量交给淡化曲线，别互相打架 */
  for (var i = 0; i < 2; i++){
    var e = bgmDeckEl(i); if (!e) continue;
    try { e.volume = (i === bgmCur) ? bgmV() : 0; } catch (er) {}
  }
}
/* 设置背景音乐播放速率（倍速游戏时音乐加速）*/
/* bgmSetRate：把旧外部音频目标速率写入 bgmRate，并逐个设置已存在的两声道元素的 playbackRate。
 * @param {number} r 播放速度倍率（如 1~1.14）；@returns {undefined}。无夹紧/校验，调用方 bgmAdapt 负责范围；
 * 元素不存在或赋值抛错就跳过该声道（try/catch），不改合成 BGM 的节拍（它始终按真实时间走）。 */
function bgmSetRate(r){
  bgmRate = r;
  for (var i = 0; i < 2; i++){
    var e = bgmDeckEl(i); if (!e) continue;
    try { e.playbackRate = r; } catch (er) {}
  }
}
/* 每帧推进交叉淡化：曲尾前 BGM_XF 秒起淡，淡完交换主从 */
/* bgmXfadeTick：旧外部音频的每帧音量/循环调度（仅当 #bgm/#bgm2 存在时才会真正操作它们；当前无元素时
 * 走完起落淡化判断后会因 cur/nx 为 null 直接返回）。
 * @param {number} rawDt 真实帧间隔秒数（不乘 speedMul）。@returns {undefined}。副作用只涉及旧音频元素音量/
 * 暂停/播放，以及 bgmMaster/bgmFade/bgmCur/bgmOK/bgmWarm 等兼容状态；不会直接驱动合成 BGM。
 * 流程：① 先调 bgmFadeTick(rawDt) 推进整体起落淡化，若本帧有变化就把新音量 bgmV() 写给当前主声道；
 * ② 取主/备两声道，缺任一就返回（无旧音频即可退出）；MUSIC_ON=false 时取消正在进行的交叉淡化后返回；
 * ③ 若 bgmFade>0 正在跨曲交叉：按 rawDt 递减，t=1-剩余/本次总时长从0到1，主声道音量随 (1-t) 降、备用
 *    声道随 t 升；淡完时暂停并归零旧声道、把 bgmCur 切到新声道、bgmOK=true、新声道音量设 bgmV() 后返回；
 * ④ 没在交叉时只在 bgmOK 且主声道未暂停（cur.paused=false）且 duration 是有限正数才继续——这里刻意
 *    不看 running，因为通关后 running=false 时外部音乐仍可能在放，循环点也得接续；
 * ⑤ 剩不到 BGM_XF（1 秒）时开始起淡，过渡时长取 min(BGM_XF, left) 防止短曲还没淡完就 ended；备用声道
 *    复位到 0、设置 playbackRate 并 play()（Promise 拒绝忽略，失败就回退原生 loop 兜底）；try 抛错则清
 *    bgmFade 取消这次交叉。 */
function bgmXfadeTick(rawDt){
  /* v9.1：起落淡化（弱起 / 渐出）也在这里推进 —— 它每帧必调，比挂在 musicTick 上更可靠，
     也让「起落」与「循环交叉淡化」共用同一条时间轴，不会出现一个走了另一个没走的情况。 */
  if (bgmFadeTick(rawDt)){ try { var _fm = bgmDeckEl(bgmCur); if (_fm) _fm.volume = bgmV(); } catch (e) {} }
  var cur = bgmDeckEl(bgmCur), nx = bgmDeckEl(1 - bgmCur);
  if (!cur || !nx) return;
  if (!MUSIC_ON){ if (bgmFade > 0) bgmFade = 0; return; }
  if (bgmFade > 0){
    bgmFade -= rawDt;
    var t = 1 - Math.max(0, bgmFade) / bgmFadeDur;      /* 0 → 1 */
    if (t > 1) t = 1;
    try { cur.volume = bgmV() * (1 - t); nx.volume = bgmV() * t; } catch (e) {}
    if (bgmFade <= 0){
      bgmFade = 0;
      try { cur.pause(); cur.currentTime = 0; cur.volume = 0; } catch (e) {}
      bgmCur = 1 - bgmCur;                              /* 新声道正式接班，音乐没断 */
      bgmOK = true;
      try { nx.volume = bgmV(); } catch (e) {}
    }
    return;
  }
  /* 只认「当前声道是不是真的在响」——不看 running：通关后 running=false 但音乐仍在放，
     那种状态下同样要把循环点淡过去，不能退回硬接缝。cur.paused 已经足够表达「没在放」。 */
  if (!bgmOK || cur.paused) return;
  var d = 0;
  try { d = cur.duration; } catch (e) {}
  if (!d || !isFinite(d) || d <= 0) return;
  var left = d - (cur.currentTime || 0);
  if (left > 0 && left <= BGM_XF){
    bgmFadeDur = Math.min(BGM_XF, left);
    bgmFade = bgmFadeDur;
    try {
      nx.currentTime = 0; nx.volume = 0; nx.playbackRate = bgmRate;
      var p1 = nx.play(); if (p1 && p1.catch) p1.catch(function(){});   /* 失败就放弃本次淡化，原生 loop 兜底 */
    } catch (e) { bgmFade = 0; }
  }
}
/* 页面进入后台（切 App、锁屏、切页签）时立刻停音乐；回到前台且游戏在跑就接着放 */
/* visibilitychange 的匿名监听器（无参数/不关心事件对象）：document.hidden 为真说明页面进后台，立刻
 * bgmPause(true) 硬停旧音频（不能等 1.2 秒渐出，避免锁屏后还响）；否则回到前台，只在 running 且 !paused
 * 时调用 bgmPlay() 续播旧音频。当前无外部音频时两者都快速空转；合成 BGM 不归这里直接控制，它靠 musicTick
 * 在运行且未暂停/未开面板时调度，后台由浏览器对 rAF 的节流自然停住，回前台继续。 */
document.addEventListener('visibilitychange', function(){
  if (document.hidden) bgmPause(true);          /* v9.0：切后台立刻静音，不渐出 */
  else if (running && !paused) bgmPlay();
});
/* pagehide 匿名监听器：页面被卸载/放进 bfcache（往返缓存）时立刻硬停旧音频，无参数、无返回值；
 * 防止用户离开页面后音乐还挂在后台。与 visibilitychange 一样只作用于旧 <audio> 兼容层。 */
window.addEventListener('pagehide', function(){ bgmPause(true); });
/* blur 匿名监听器：窗口失焦并不等于用户切走（可能只是系统弹窗/输入法），所以用 setTimeout 等 200ms，
 * 到时仍 document.hidden 才调用 bgmPause() 渐出暂停，否则什么也不做；无参数、无返回值、定时器不保存句柄。 */
window.addEventListener('blur', function(){ setTimeout(function(){ if (document.hidden) bgmPause(); }, 200); });
/* 播放背景音乐（当前主声道），音乐开关关闭时不动作 */
/* bgmPlay：启动/恢复旧外部音频主声道播放（由 20-book 开局、22-boot 音乐设置开关、回到前台时调用）。
 * 无参数、@returns {undefined}。副作用（有 <audio> 时）：MUSIC_ON 为假直接返回；取 bgmDeckEl(bgmCur)，不存在
 * 直接返回（当前版本即是如此——合成 BGM 不需要也不调用这个入口）；有元素时取消待执行的渐出暂停定时器；
 * 仅在本局第一次成功走到这里（bgmFirstPlay）时置 bgmMaster=0 并开始 2 秒渐入到 1（弱起只做一次，避免每次
 * 暂停恢复都白等 2 秒/压低循环交叉）；给元素设 bgmV() 音量与 bgmRate 速率，调用 play()；若返回 Promise
 * 被拒绝（浏览器未允许自动播放等）把 bgmOK 置 false，同步异常同样置 false，让 musicTick 退回合成 BGM。 */
function bgmPlay(){
  if (!MUSIC_ON) return;
  var el = bgmDeckEl(bgmCur);
  if (!el) return;
  if (bgmPauseT){ clearTimeout(bgmPauseT); bgmPauseT = null; }   /* 取消待执行的渐出暂停 */
  try {
    /* v9.1 修：弱起只做「本局第一次起播」，以后任何一次 bgmPlay（切后台回来 / 暂停恢复 /
       循环接力）都直接给足目标音量 —— 否则会每次白淡 2 秒，还会把循环交叉淡化压成 0。
       旧写法用的是 el.paused，而恢复播放时 el.paused 同样是 true，判断条件太宽。 */
    if (bgmFirstPlay){ bgmFirstPlay = false; bgmMaster = 0; bgmFadeTo(1, 2.0); }
    el.volume = bgmV();
    try { el.playbackRate = bgmRate; } catch (er) {}
    var p = el.play();
    if (p && p.catch) p.catch(function(){ bgmOK = false; });
  } catch (e) { bgmOK = false; }
}
/* 暂停背景音乐并清掉淡化状态（暂停/切后台时调用）*/
/* bgmPause：暂停旧外部音频（22-boot 音乐设置、15-settings toggleMus、页面隐藏等调用）。
 * @param {boolean} [immediate] 真值=立刻硬停：bgmMaster 与目标都归 0，两声道音量清零并 pause()，用于切后台/
 *   锁屏/离开页面；假值=用 1.2 秒 bgmFadeTo(0,1.2) 渐出，再设 1250ms 定时器在两声道上真正 pause()（多留
 *   50ms 余量保证淡出走完），定时器句柄存 bgmPauseT 以便重启时 clearTimeout。@returns {undefined}。
 * 两种模式都先把交叉淡化剩余秒数 bgmFade 归 0 并清掉待执行定时器，防止旧状态留到下次播放；不修改
 * MUSIC_ON 开关、不会直接停合成 BGM 的振荡器（已排程的短音自然结束，musicTick 下次调用由开关门控）。 */
function bgmPause(immediate){
  bgmFade = 0;                       /* 停就停干净：别把淡化状态留到下次播放 */
  if (bgmPauseT){ clearTimeout(bgmPauseT); bgmPauseT = null; }
  if (immediate){
    /* 切后台/锁屏/切页签：必须立刻静音，不能拖 1.2 秒 */
    bgmMaster = 0; bgmMTarget = 0;
    for (var k = 0; k < 2; k++){
      var ek = bgmDeckEl(k);
      if (ek){ try { ek.volume = 0; ek.pause(); } catch (er) {} }
    }
    return;
  }
  /* v9.0 渐出：结束/暂停/回主界面时让音乐自己淡下去，1.2 秒后再真正暂停 */
  bgmFadeTo(0, 1.2);
  bgmPauseT = setTimeout(function(){
    bgmPauseT = null;
    for (var i = 0; i < 2; i++){
      var e = bgmDeckEl(i);
      if (e){ try { e.pause(); } catch (er) {} }
    }
  }, 1250);
}
/* v6.6 音乐随局势变化：波次越高略微加快、残血再快一点；BOSS 波音量抬起 */
/* bgmAdapt：按当前局势调整旧外部音频的播放速率和音量目标（每波开始由 10-waves.startWave 调用）。
 * 无参数、@returns {undefined}。副作用只改兼容层 bgmRate/bgmVol 及已有 <audio> 的 playbackRate、volume；
 * 当前无外部音频时实际只写入数值，不会改变音效/合成 BGM（合成版本在 musicTick 里另按 bpm/固定音量规则）。
 * 速度：1 + min(0.10, max(0, wave-1)×0.006)，即波次越高最多额外 +10%；hp≤6 再 +0.04，总上限 1.14。
 * 音量：默认 0.42；wave 是 10 的倍数（BOSS 波）抬到 0.50 增强气势；hp≤6 压到 0.36 留空间给残血点缀，
 * 残血规则在 BOSS 规则之后判断，所以两者同时满足时取更低的 0.36。 */
function bgmAdapt(){
  var rate = 1 + Math.min(0.10, Math.max(0, wave - 1) * 0.006);
  if (hp <= 6) rate += 0.04;
  if (rate > 1.14) rate = 1.14;
  bgmSetRate(rate);
  var vol = 0.42;
  if (wave % 10 === 0) vol = 0.50;      // BOSS 波：抬一点，气势更足
  if (hp <= 6) vol = 0.36;              // 残血：压低，留出心跳点缀
  bgmSetVol(vol);
}
/* 真人 BGM 播放时「局势点缀音」的节流计时 */
var accentT = 0;
/* 音乐节拍推进：先跑真人 BGM 的交叉淡化，再按局势（波次/BOSS）加程序合成的点缀音（每帧调用）*/
/* musicTick：每帧音乐调度入口（16-loop.frame() 用真实帧间隔 raw 调用，与游戏倍速无关）。
 * @param {number} rawDt 真实经过的秒数（raw = min(实际间隔, 0.05)），不是乘了 speedMul 的 dt。
 * @returns {undefined}。副作用：先推进旧外部音频的交叉淡化（bgmXfadeTick）；在旧音频正在响（bgmOK）时只
 * 按局势加入轻量点缀音后返回；当前版本没有外部音频，bgmOK 恒为 false，于是进入 Web Audio 纯合成 BGM：
 * 按波次/残血调 bpm，用 MUSIC.t 累积真实秒数，每够一拍就用 tone(..., {music:true}) 排入当前拍的和弦/贝斯/
 * 鼓点/轻镲/情境点缀，并推进 MUSIC.beat。MUSIC_ON 为假、AC 不存在或游戏未运行/暂停/打开了菜单弹层时不发声，
 * 也不推进合成节拍。合成音音量都很低（0.004~0.045 量级），为的是铺底不遮住战斗音效。 */
function musicTick(rawDt){
  bgmXfadeTick(rawDt);            /* v8.18：真人 BGM 的循环交叉淡化（每帧推进，与合成乐无关） */
  if (bgmOK){                 // 真人 BGM 在响：不再叠整曲，只在关键局势加轻点缀
    /* 外部曲目存在并正在播放时：暂停/开面板不点缀；累加 accentT，普通每隔 0.75 秒、BOSS 波（wave%10===0）
     * 每隔 0.5 秒响一次点缀，触顶后归零。BOSS 波加 44→30Hz 正弦低频心跳（0.5 秒/0.036）；残血 hp≤6 加
     * 1450Hz 方波短促提醒（0.04 秒/0.009）；连杀≥15 加 320+comboCount×4 Hz 方波短音（0.05 秒/0.010，
     * 连杀越高越尖）。这些调用 music:true 以独立于 SFX_ON；当前没有旧音频时整段不会进入。 */
    if (!running || paused || menuPause) return;
    accentT += rawDt;
    var sp = (wave % 10 === 0) ? 0.5 : 0.75;
    if (accentT >= sp){
      accentT = 0;
      if (wave % 10 === 0) tone({ freq: 44, freq2: 30, dur: 0.5, vol: 0.036, type:'sine', music: true });
      if (hp <= 6) tone({ freq: 1450, dur: 0.04, vol: 0.009, type:'square', music: true });
      if (comboCount >= 15) tone({ freq: 320 + comboCount * 4, dur: 0.05, vol: 0.010, type:'square', music: true });
    }
    return;
  }
  if (!AC || !MUSIC_ON) return;
  /* 纯合成 BGM 的发声门控：没有 AudioContext 或关闭音乐就安静返回；游戏未运行、全局暂停、或正开菜单
   * （menuPause，如建塔面板/暂停弹层）时不推进节拍也不发声，恢复后从原先 MUSIC.t 继续，不重新起曲。 */
  if (!running || paused || menuPause) return;      // 暂停 / 开面板时安静（不推进节拍）
  /* 自动变速：基础 92 BPM，波次越高最多加到 +22 BPM（wave×1.2 与 22 取小），残血 hp≤6 再加快 10 BPM
   * 制造紧张感。MUSIC.bpm 只是当前值记录，便于以后排查；每拍秒数 spb=60/bpm（60÷每分钟拍数）。 */
  var bpm = 92 + Math.min(22, wave * 1.2);          // 波次越高越急
  if (hp <= 6) bpm += 10;                           // 残血：紧张
  MUSIC.bpm = bpm;
  /* 节拍时钟用 rawDt（真实秒，不乘倍速），所以无尽 100× 战斗中音乐也只按正常速度走、不会变调加速。
   * MUSIC.t 是累计到当前拍的多余秒数；while 每消耗一拍减 spb。guard 上限 8：一次卡顿/切标签很久后最多补
   * 8 拍，避免把成百上千个音符同一帧排进音频图造成爆音和卡死；超出的欠账留在 MUSIC.t 下一帧继续慢慢消化。 */
  var spb = 60 / bpm;
  MUSIC.t += rawDt;                                 // 用真实时间 → 倍速下音乐不跟着发疯
  var guard = 0;
  while (MUSIC.t >= spb && guard++ < 8){
    MUSIC.t -= spb;
    /* 拍编号 0~15：inBar=b%4 取本小节内的第几拍（0 第一拍、1 第二拍、2 第三拍、3 第四拍），bar=floor(b/4)%4
     * 取当前是 Am→F→C→G 四小节中的哪一小节，两者分别查 M_CHORDS/M_BASS。 */
    var b = MUSIC.beat, inBar = b % 4, bar = Math.floor(b / 4) % 4;
    if (inBar === 0){                               // 小节头：和弦 + 低音 + 底鼓
      /* 每小节第一拍铺和弦：当前小节三个音各用 triangle 音色、持续 1.4 秒、音量 0.016，delay=i×0.025 秒（25ms
       * 轻扫开各音避免相位完全叠加）；再叠 M_BASS[bar] 的 sine 低音（0.7 秒、0.040，尾音略降 2% 带一点弹性）
       * 与 62→42Hz sine 底鼓（0.16 秒、0.030）。三者音量逐层递减关系是：低音/鼓是节奏骨架、和弦是薄铺底。 */
      var ch = M_CHORDS[bar], i;
      for (i = 0; i < ch.length; i++) tone({ freq: ch[i], dur: 1.4, vol: 0.016, type: 'triangle', delay: i * 0.025, music: true });
      tone({ freq: M_BASS[bar], freq2: M_BASS[bar] * 0.98, dur: 0.7, vol: 0.040, type: 'sine', music: true });
      tone({ freq: 62, freq2: 42, dur: 0.16, vol: 0.030, type: 'sine', music: true });
    } else if (inBar === 2){                        // 第 3 拍：五度低音 + 轻镲
      /* 小节第三拍（inBar=2）用主贝斯的高五度（频率×1.5，上方纯五度音程）sine 低音替代整组和弦，时长短、
       * 音量更低（0.024/0.35 秒），配 6200Hz、0.035 秒、0.005 的短三角波轻镲，给乐曲一个轻的次级重心。 */
      tone({ freq: M_BASS[bar] * 1.5, dur: 0.35, vol: 0.024, type: 'sine', music: true });
      tone({ freq: 6200, dur: 0.035, vol: 0.005, type: 'triangle', music: true });
    } else {                                        // 其余拍：轻镲
      /* 第二/第四拍（inBar=1/3）仅补 7000Hz、0.03 秒、0.004 的三角波极轻高频镲点，不抢低音与和弦的拍点。 */
      tone({ freq: 7000, dur: 0.03, vol: 0.004, type: 'triangle', music: true });
    }
    /* 情景点缀只在满足条件时额外叠音，不替换上面的基础四拍：
     * · BOSS 波（wave 为 10 的倍数）的每个小节头（inBar=0）加 44→30Hz 低频长鼓 0.6 秒/0.045，气势更沉；
     * · 残血 hp≤6 时在第二、四拍（inBar 为奇数）加 1500Hz 方波短鸣 0.04 秒/0.010，像紧张的心跳；
     * · 连杀≥10 时每个第四拍（inBar=3）加 300+comboCount×5 Hz 的方波短音，连杀越高音高越高。 */
    if (wave % 10 === 0 && inBar === 0) tone({ freq: 44, freq2: 30, dur: 0.6, vol: 0.045, type: 'sine', music: true });
    if (hp <= 6 && inBar % 2 === 1) tone({ freq: 1500, dur: 0.04, vol: 0.010, type: 'square', music: true });
    if (comboCount >= 10 && inBar === 3) tone({ freq: 300 + comboCount * 5, dur: 0.06, vol: 0.012, type: 'square', music: true });
    /* 拍索引前进到下一拍，第 16 拍（编号 15）后取模回到 0，即 4 小节×4 拍循环一次；
     * 所以 bar 每 4 拍随拍索引自动落到下一小节和弦。 */
    MUSIC.beat = (b + 1) % 16;                      // 4 小节 × 4 拍
  }
}
/* 各类界面/战斗音效的合成配方集合：每个方法内部调 tone/chord/noiseSfx 拼出对应音色 */
/* SFX：按事件分类的短音效配方表。每个键都是无返回值的函数，调用时直接向音频图排入若干音（不保存状态、
 * 不改金币/战斗、不存盘）；是否出声由 tone/noiseSfx 内的 SFX_ON 与 AC 就绪判断，节点调度异常通常由底层
 * try/catch 静默吞掉（ensureMaster 自身不在该 try 内）。
 * 它只受 SFX_ON 控制，与 MUSIC_ON 无关；也没有每帧预算，只有 towerShot/enemyDie 的实战频率音走 sfxBudget。
 * 下文频率单位为 Hz（越高越尖）、dur 单位为秒、vol 为峰值音量、delay 为延迟起音；数值是为听感设计的音色，
 * 不是平衡数值。 */
var SFX = {
  /* shoot：通用轻枪声。0.05 秒高截止(2600Hz)的短噪声模拟气爆，再叠方波从 560~680Hz 随机起音扫到 260Hz
   * （时长 0.06、音量 0.045）；随机初频让连续射击不机械重复。无参数/返回值，受 SFX_ON 控制。 */
  shoot:   function(){ noiseSfx(0.05, 0.05, 2600); tone({ freq:560 + Math.random()*120, freq2:260, dur:0.06, vol:0.045, type:'square' }); },
  /* hit：普通命中的轻响。1150~1500Hz 随机频率的三角波 0.045 秒、音量 0.038，高而短，随机初频避免密集命中
   * 听成单调蜂鸣。无参数/返回值，失败静默（SFX_ON 关闭或 AC 不可用）。 */
  hit:     function(){ tone({ freq:1150 + Math.random()*350, dur:0.045, vol:0.038, type:'triangle' }); },
  /* kill：击杀提示音（独立于实战的 enemyDie）。@param {number} c 连杀计数，用于把基准频率抬高
   * f=620+min(c,25)×42（超过 25 连不再升，防刺耳）；三角波从 f 上扫到 2.1f、0.1 秒、音量 0.055。
   * 无返回值，副作用仅排入音频节点；若传非数字，f 会变 NaN 而静默无声，调用方应传数字。 */
  kill:    function(c){ var f = 620 + Math.min(c, 25) * 42; tone({ freq:f, freq2:f*2.1, dur:0.1, vol:0.055, type:'triangle' }); },
  /* bossKill：BOSS 阵亡的大爆炸尾音。三层叠加：0.6 秒/音量 0.16/低通 500Hz 的低频噪声模拟轰隆，80→34Hz
   * 锯齿波 0.6 秒/0.12 做下坠的厚重低频，G3-C4-E4(196/262/330Hz) 三角波和弦 0.5 秒/0.05 留余韵。
   * 无参数/返回值；仅创建并调度音频，不改战斗状态。 */
  bossKill:function(){ noiseSfx(0.6, 0.16, 500); tone({ freq:80, freq2:34, dur:0.6, vol:0.12, type:'sawtooth' }); chord([196,262,330], 0.5, 0.05, 'triangle'); },
  /* build：建塔完成的上行双音。392Hz(G4) 三角波 0.07 秒在前，587Hz(D5) 0.09 秒延后 0.06 秒起音，像“叮—咚”
   * 的搭建完成确认；无参数/返回值，音量均为 0.05。 */
  build:   function(){ tone({ freq:392, dur:0.07, vol:0.05 }); tone({ freq:587, dur:0.09, vol:0.05, delay:0.06 }); },
  /* upgrade：升级/解锁类正反馈。C5-E5-G5(523/659/784Hz) 正弦大三和弦 0.3 秒/音量 0.045，叠极短 0.08 秒/
   * 0.03/截止 3000Hz 噪声作亮闪尾；无参数/返回值，只发声不改数值。 */
  upgrade: function(){ chord([523, 659, 784], 0.3, 0.045, 'sine'); noiseSfx(0.08, 0.03, 3000); },
  /* coin：金币到账/消费的双音“叮当”。1660Hz 正弦波 0.045 秒/音量 0.032，紧接延后 0.035 秒的 2217Hz 0.07 秒/
   * 0.028；高频纯音短促清脆，音量刻意压小避免怪海刷金币时刺耳。无参数/返回值。 */
  coin:    function(){ tone({ freq:1660, dur:0.045, vol:0.032, type:'sine' }); tone({ freq:2217, dur:0.07, vol:0.028, type:'sine', delay:0.035 }); },
  /* wave：新一波号角感。D3-G3-B3(147/196/247Hz) 低音三角和弦 0.55 秒/音量 0.055，配 0.25 秒/0.04/低通 400Hz
   * 的低频噪声作鼓风。无参数/返回值；在 10-waves.startWave 等波次变化处调用。 */
  wave:    function(){ chord([147, 196, 247], 0.55, 0.055, 'triangle'); noiseSfx(0.25, 0.04, 400); },
  /* combo：连杀里程碑提示音。@param {number} n 当前连杀数；基准 f=880+min(n,20)×55，20 连后不再升调；
   * 用 f 与上方纯五度 1.5f 组成的方波双音和弦（0.13 秒/音量 0.05）。无返回值；传非数字会无声，调用方传数字。 */
  combo:   function(n){ var f = 880 + Math.min(n, 20) * 55; chord([f, f * 1.5], 0.13, 0.05, 'square'); },
  /* crit：暴击反馈。正弦波 2400→3800Hz 上扫 0.07 秒、音量 0.05，越升越亮的尖锐“叮”声与普通 hit 区分。
   * 无参数/返回值，异常静默。 */
  crit:    function(){ tone({ freq:2400, freq2:3800, dur:0.07, vol:0.05, type:'sine' }); },
  /* freeze：全屏冻结技能。正弦波 2100→280Hz 大跨度下扫 0.55 秒/音量 0.07，像冷气迅速结冰；叠 0.45 秒/
   * 0.05/高截止 5200Hz 的噪声作霜雾高频嘶声。无参数/返回值，只发声不改敌人状态。 */
  freeze:  function(){ tone({ freq:2100, freq2:280, dur:0.55, vol:0.07, type:'sine' }); noiseSfx(0.45, 0.05, 5200); },
  /* hurt：基地被漏怪打中时的警报闷响。锯齿波 240→104Hz 下扫 0.24 秒/音量 0.09，配 0.12 秒/0.06/低通 700Hz
   * 的噪声撞击；低而粗糙，带警示但不盖过战斗。无参数/返回值。 */
  hurt:    function(){ tone({ freq:240, freq2:104, dur:0.24, vol:0.09, type:'sawtooth' }); noiseSfx(0.12, 0.06, 700); },
  /* clear：通关的小号式上行琶音。C5-E5-G5-C6(523/659/784/1047Hz) 四个三角波音各 0.24 秒/0.055。无参数/
   * 返回值；行内 [freqs].forEach(function(f,i){…}) 是遍历每个音的匿名回调——f=该音频率、i=0..3 的序号，
   * delay=i×0.11 秒依次错开，所以在 0.33 秒内逐步升高成庆祝音型；不需额外状态。 */
  clear:   function(){ [523, 659, 784, 1047].forEach(function(f, i){ tone({ freq:f, dur:0.24, vol:0.055, type:'triangle', delay:i * 0.11 }); }); },
  /* gameover：失败结算的下降哀鸣。330→262→196→147Hz 四个锯齿波依次下行，各 0.4 秒/音量 0.07。无参数/
   * 返回值；行内 forEach 的匿名回调 (f,i) 中 f 为该音频率、i=0..3 序号，delay=i×0.18 秒逐步下行；
   * 另叠一段延后 0.10 秒的 0.8 秒/0.06/低通 380Hz 长噪声，像低沉震尾。i 越后频率越低形成遗憾感。 */
  gameover:function(){ [330, 262, 196, 147].forEach(function(f, i){ tone({ freq:f, dur:0.4, vol:0.07, type:'sawtooth', delay:i * 0.18 }); }); noiseSfx(0.8, 0.06, 380, 0.1); },
  /* click：通用界面点击。880Hz 方波 0.035 秒/音量 0.035，短促清晰的机械“嗒”；无参数/返回值。 */
  click:   function(){ tone({ freq:880, dur:0.035, vol:0.035, type:'square' }); },
  /* panelOpen：开面板的轻快上扬扫音。三角波 520→880Hz、0.09 秒、音量 0.026；无参数/返回值。 */
  panelOpen:  function(){ tone({ freq:520, freq2:880, dur:0.09, vol:0.026, type:'triangle' }); },
  /* panelClose：收面板的短促下滑扫音。三角波 760→420Hz、0.08 秒、音量 0.022，与 panelOpen 互为上下行；
   * 无参数/返回值。 */
  panelClose: function(){ tone({ freq:760, freq2:420, dur:0.08, vol:0.022, type:'triangle' }); },
  /* bookTab：图鉴切换页签的细轻提示。正弦波 1040→1320Hz、0.07 秒、音量 0.026，短而清澈不打扰阅读；
   * 无参数/返回值。 */
  bookTab:    function(){ tone({ freq:1040, freq2:1320, dur:0.07, vol:0.026, type:'sine' }); },
  /* error：操作不合法/资源不足的低音拒绝。196Hz 方波 0.18 秒/音量 0.07，低沉“呜”；无参数/返回值。 */
  error:   function(){ tone({ freq:196, dur:0.18, vol:0.07, type:'square' }); },
  /* rage：BOSS 暴怒/阶段变化的低吼。0.4 秒/0.10/低通 300Hz 噪声作沙哑底，锯齿波 150→60Hz 0.5 秒/0.09
   * 做主下坠，再以 A2-E3(110/165Hz) 方波双音和弦 0.4 秒/0.05 增加粗粝的威胁感；无参数/返回值。 */
  rage:    function(){ noiseSfx(0.4, 0.10, 300); tone({ freq:150, freq2:60, dur:0.5, vol:0.09, type:'sawtooth' }); chord([110, 165], 0.4, 0.05, 'square'); },
  /* summon：BOSS 召唤援兵的号角式双音。三角波 330→660Hz（E4→E5 上行八度）0.22 秒/音量 0.05，再延后 0.10 秒
   * 叠 494Hz(B4) 正弦波 0.16 秒/0.04，听感像呼叫随后应答；无参数/返回值。 */
  summon:  function(){ tone({ freq:330, freq2:660, dur:0.22, vol:0.05, type:'triangle' }); tone({ freq:494, dur:0.16, vol:0.04, type:'sine', delay:0.10 }); },
  /* silence：BOSS 沉默塔时的下坠“失声”音。正弦波 880→180Hz 0.35 秒/音量 0.05 做快速下坠，叠 0.2 秒/0.03/
   * 低通 1600Hz 噪声；无参数/返回值，只表现被沉默事件，不在这里改塔的 silencedT。 */
  silence: function(){ tone({ freq:880, freq2:180, dur:0.35, vol:0.05, type:'sine' }); noiseSfx(0.2, 0.03, 1600); },
  /* TUTORIAL_PATCH_V1：教学步骤完成的轻快音（不覆盖任何既有音效方法）*/
  /* tutOk：新手教学步骤完成的轻快确认。G5-C6-E6(784/1047/1319Hz) 三角波大三和弦 0.18 秒/音量 0.038，延后
   * 0.1 秒补一个 G6(1568Hz) 正弦波 0.08 秒/0.024。无参数/返回值；与其他方法并存，不覆盖既有音效。 */
  tutOk:   function(){ chord([784, 1047, 1319], 0.18, 0.038, 'triangle'); tone({ freq:1568, dur:0.08, vol:0.024, type:'sine', delay:0.1 }); }
};
/* 最简提示音（固定音高与时长）：按钮反馈与提示用 */
/* beep：单音快捷封装（不扫频、不设声像）。
 * @param {number} freq 起始/保持频率 Hz；@param {number} dur 持续秒数；@param {number} vol 峰值音量；
 * @param {number} [delay] 延迟起音秒数。@returns {undefined}。副作用：转调 tone() 排入一个默认三角波音符，
 * 所以同样受 SFX_ON 与 AC 可用性门控、失败静默；不传 music 标志，不能当不受静音开关控制的音乐声部。
 * 目前音频发声表已改用 SFX 配方，此函数保留为最简调用入口。 */
function beep(freq, dur, vol, delay){ tone({ freq:freq, dur:dur, vol:vol, delay:delay }); }
/* WebAudio 上下文（AudioContext）：首次用户交互时由 initAudio() 创建，未支持时为 null */
var AC = null;
/* 初始化 WebAudio（首次用户操作时调用）：已存在则只做 resume，未支持则静默降级为无声 */
/* initAudio：取得/唤醒全局 AudioContext（AC），是所有 Web Audio 发声的前置条件。
 * 无参数、@returns {undefined}。若 AC 已存在且 state==='suspended'（被浏览器自动播放策略挂起等）就尝试
 * AC.resume()，异常/拒绝静默忽略；已运行则直接返回。尚未有时从 window.AudioContext||window.webkitAudioContext
 * 取构造器（webkit 前缀兼容旧 Safari/WebView），存在就用 new 创建，创建抛错或都没有则把 AC 留为 null，
 * 游戏自动无声运行、不抛给主流程。20-book.js 的 startTutorial/startLevel 在用户点击入口后调用它；
 * 浏览器常要求手势后才能恢复音频，所以首次调用创建后可能仍 suspended，后续用户操作再次调用会尝试 resume。
 * 副作用是创建浏览器音频上下文（会占用音频输出资源），不存盘、不加载任何外部音频文件。 */
function initAudio(){
  if (AC) { if (AC.state === 'suspended') { try { AC.resume(); } catch (e) {} } return; }
  var Ctor = window.AudioContext || window.webkitAudioContext;
  if (Ctor) { try { AC = new Ctor(); } catch (e) { AC = null; } }
}

/* 文件尾备注：本文件只依赖浏览器内置 Web Audio，不请求音频资源；要改 HUD 的 DOM 结构请先看文件头的
 * id 清单，要改音乐/音效听感请改 tone 参数或 SFX/TOWER_VOICE/DIE_VOICE/M_CHORDS 表，并在 game.html 回归。 */
