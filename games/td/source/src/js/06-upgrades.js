/* ══════════════════════════════════════════════════════════════════════════
 * 06-upgrades.js —— 升级体系：每座塔的专属成长与四大体系整体加成
 *
 * 来源：game.html 第 2975-3134 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 *
 * 【用途】防御塔的数值计算中心：按等级/专属强化/天气/套装计算单塔动态属性 elemAt()，
 *         四大体系（单/群/控/辅）累计等级档位与缓存，辅助塔邻居光环 auraBonus()，综合所有
 *         增益后的最终属性 statAt()/towerStat()，以及升级价、出售价、射程判定距离等工具。
 * 【加载顺序 / 被谁调用】第 6 个加载（在 04/05 之后、07-enemies.js 之前），所有函数在运行期被调用：
 *         09-fire.js 的开火/伤害结算读 towerStat/elemAt/aux；14-input.js 的面板与操作调
 *         statAt/upgradeCost/sellValue；03-utils.js pvRangePx 调 statAt；12-draw/13-hud/20-book 读属性；
 *         05-cards.js recalcResonance 末尾调 refreshSysCache()；16-loop 在塔变化后间接触发重算。
 * 【依赖】ELEMS、BUFFS、twOf()、setOn()、wxEff()、towerAt()、towers（04/05 与全局状态）；W/H/CELL/cx/cy
 *         仅 towerDist 不直接用但坐标依赖 01/02 的布局。不直接访问 DOM/canvas/localStorage，纯计算为主；
 *         唯一写入是模块级缓存 elemCache 与 sysCache（elemAt 读取时可能写 elemCache）。
 * 【主要流程】elemCache → elemAt() 单塔成长 → SYS_TIER/sysLevel/refreshSysCache → 各体系倍率 →
 *         auraBonus() → statAt() 整合等级、共鸣、专项、词条、精通、技能、天气、套装、光环、裂隙 →
 *         towerStat() 封装 → upgradeCost()/sellValue()/towerDist()。
 * 【修改注意点】成长率/档位/加成会影响全部塔的 DPS（每秒伤害）、射程与升级经济，须同步 games/td/docs/manual.md
 *         并重跑 `test/`。改缓存相关输入必须同步 elemCache 键/twStamp/清缓存逻辑（如新增全局因素）；
 *         改完重新构建 `node src/build.js`（测试读 `game.html`）。只改源码，不要直接编辑 game.html，
 *         也不要碰外部音频。表里部分字段（如 antiArmor 成长）是否被下游读取请看 09-fire.js 注释。
 * ══════════════════════════════════════════════════════════════════════════ */

/* ===== v7.3 升级体系：每座塔有专属成长，四大体系还有整体加成 ===== */
var elemCache = {};                                  // v7.5 缓存：8 座塔 × 6 级，最多 48 项，构造一次后重复使用
// elemCache 的键由 elemAt 生成：'元素#等级#twStamp#weather'（twStamp 随每次 twAdd 自增，天气变化时
// startWave 会置空整个缓存）。值是按等级等修正后的属性副本或原始 ELEMS 定义；调用方只读，不要改它。
// 注释里的 8 座塔×6 级是旧口径（现行 ELEMS 已 9 座塔）；缓存键若缺少影响结果的新全局量会读到旧值。
/* 取某元素炮塔在指定等级下的全部数值（含等级成长、专属强化、天气与 BUFF 修正）—— 面板与图鉴显示塔属性都走它 */
// @param {string} elem 塔元素 key（必须在 ELEMS 中）；@param {number} [lv] 等级（从 1 起；缺失/0 按 1）。
// @returns {object|null} 该等级下的属性对象；未知元素返回 null。无参数校验异常；调用方不得修改返回值。
// 流程：n=max(0,(lv||1)-1) 为超过 1 级的级数；若雷塔有雷暴链弹天气或雷电套装则即使 1 级也要走副本分支；
// 当 n=0 且没有专属强化 tw、没有雷暴链弹加成、没激活雷电套装时直接返回原始 ELEMS 定义（省一次复制，只读）。
// 有修正时查 elemCache（键含 elem/lv/twStamp/weather，命中直接返回同一对象）；否则浅拷贝 d 到 o，逐项加等级成长：
// splashR+=n*upSplashR、splashK+=n*upSplashK（格/系数）；chain 存在时取整 round(chain+n*upChain) 个目标；
// chainK+=n*upChainK；slowT/slowR/dot/dotR/antiArmor 按 up* 加；auraDmg 与 auraRate 都加 n*upAura。
// 再叠加专属 tw 中下游从这里读的字段：splashR、splashK、chain（取整）、chainK、dotR、auraDmg、auraRate；
// 而 tw 的 dmg/rate/range/crit/hv/boss/cost/slowK/slowT/dotFlat/dotMul/antiArmor 等由 statAt/hitEnemy/towerCost
// 另外叠加，避免重复计算。雷塔另加 wxEff('thunderChain') 个目标；雷电套装 setOn('thunder') 时把 chainK 置 1。
// 副作用：写入 elemCache 并返回该副本；只读 ELEMS/BUFFS/天气/套装。缓存未包含所有潜在全局因素，
// 改 elemAt 加成来源时要检查是否需清缓存或扩键。返回值单位随字段：射程/范围格、时长秒、伤害点/秒。
function elemAt(elem, lv){
  var d = ELEMS[elem]; if (!d) return null;
  var n = Math.max(0, (lv || 1) - 1);
  var tw = twOf(elem);                                  // v7.8 专属强化（可能为 null）
  /* v8.3：雷暴天气的「链弹 +2」也是动态加成 → Lv1 塔同样要走副本分支，不能再提前 return */
  var wxChain = (elem === 'thunder') ? wxEff('thunderChain') : 0;
  /* 雷暴套装也会改 chainK → 同样必须走副本分支（否则 Lv1 塔上的套装效果会被跳过） */
  var setChain = (elem === 'thunder' && setOn('thunder')) ? 1 : 0;
  if (!n && !tw && !wxChain && !setChain) return d;     // 无升级、无专属强化、无天气/套装加成 → 直接用原始定义
  var ck = elem + '#' + (lv || 1) + '#' + twStamp + '#' + weather;   // v8.3 缓存键再加天气（天气变了要重算）
  if (elemCache[ck]) return elemCache[ck];
  var o = {}, k;
  for (k in d) o[k] = d[k];
  o.splashR = (d.splashR || 0) + n * (d.upSplashR || 0);
  o.splashK = (d.splashK || 0) + n * (d.upSplashK || 0);
  if (d.chain) o.chain = Math.round(d.chain + n * (d.upChain || 0));
  if (d.chainK) o.chainK = d.chainK + n * (d.upChainK || 0);
  o.slowT = (d.slowT || 0) + n * (d.upSlowT || 0);
  o.slowR = (d.slowR || 0) + n * (d.upSlowR || 0);
  o.dot = (d.dot || 0) + n * (d.upDot || 0);
  o.dotR = (d.dotR || 0) + n * (d.upDotR || 0);
  o.antiArmor = (d.antiArmor || 0) + n * (d.upAntiArmor || 0);
  o.auraDmg = (d.auraDmg || 0) + n * (d.upAura || 0);
  o.auraRate = (d.auraRate || 0) + n * (d.upAura || 0);
  /* —— v7.8 炮塔专属强化叠加 ——
     这里只叠加「下游真的从 def2 读」的字段（溅射/链弹/毒范围/光环/减速范围）；
     减速时长、毒伤数值、破甲这类下游读的是原始 def，统一在 hitEnemy 里显式加，避免重复计算。
     2026-12-27 修：slowR 原来漏叠（霜环扩散 t_ice_2 只写 BUFFS.tw.ice.slowR，而 hitEnemy 的
     范围减速读 def2.slowR），导致卡牌面板记录生效但实战范围不变；补在这里使 def2 含专属加成。 */
  if (tw){
    o.splashR += tw.splashR || 0;
    o.splashK += tw.splashK || 0;
    if (tw.chain) o.chain = Math.round((o.chain || 0) + tw.chain);
    o.chainK = (o.chainK || 0) + (tw.chainK || 0);
    o.dotR = (o.dotR || 0) + (tw.dotR || 0);
    o.slowR += tw.slowR || 0;
    o.auraDmg = (o.auraDmg || 0) + (tw.auraDmg || 0);
    o.auraRate = (o.auraRate || 0) + (tw.auraRate || 0);
  }
  /* v8.3 雷暴天气：雷电塔链弹 +2 个目标 */
  if (elem === 'thunder'){
    var wxc = wxEff('thunderChain'); if (wxc) o.chain = (o.chain || 0) + wxc;
    if (setOn('thunder')) o.chainK = 1;               /* v8.6 雷暴套装：链弹不再衰减 */
  }
  elemCache[ck] = o;
  return o;
}
/* 四大塔体系（solo 单体 / group 群体 / ctrl 控场 / support 支援）的中文名 */
// key 对应 ELEMS.sys 与 SYS_TIER/sysCache 的键；value 是图鉴/界面显示的中文体系名，不参与计算。
var SYS_NAME = { solo:'单体体系', group:'群体体系', ctrl:'控场体系', support:'支援体系' };
/* 各体系的等级里程碑与加成幅度：{lv 该体系塔等级总和, bonus 对应加成}，从低到高逐档叠加 */
/* 字段：每个体系一个数组，按门槛从低到高排；lv=该体系所有塔等级合计达到的门槛（整数），bonus=达到此档时
 * 该体系获得的加成比例（0.08=+8%）。各体系差异：solo 门槛 5/10/16 → 8%/16%/25%；group 5/10/16 → 10%/20%/32%；
 * ctrl 5/10/16 → 12%/24%/36%；support 3/6/10 → 15%/30%/50%。实际取“已达到的最高一档”的 bonus（不累加各档，
 * refreshSysCache 用 b=该档 bonus 覆盖）；solo 乘进伤害，group 乘进射程，ctrl 乘进减速时长，support 乘进
 * 辅助塔光环系数（见 sysDmgMul/sysRangeMul/sysCtrlMul/sysAuraMul/auraBonus）。改门槛/数值会影响所有塔输出。
 */
var SYS_TIER = {
  solo:    [ { lv:5, bonus:0.08 }, { lv:10, bonus:0.16 }, { lv:16, bonus:0.25 } ],
  group:   [ { lv:5, bonus:0.10 }, { lv:10, bonus:0.20 }, { lv:16, bonus:0.32 } ],
  ctrl:    [ { lv:5, bonus:0.12 }, { lv:10, bonus:0.24 }, { lv:16, bonus:0.36 } ],
  support: [ { lv:3, bonus:0.15 }, { lv:6, bonus:0.30 }, { lv:10, bonus:0.50 } ]
};
/* 统计某体系（单体/群体/控场/支援）所有塔的等级总和，用于体系加成强度 */
// @param {string} sys 体系 key（solo/group/ctrl/support）；@returns {number} 所有 ELEMS.sys===sys 的已建塔
// 等级之和（每座塔 lv||1；未知元素跳过）；无参数校验，sys 不存在时返回 0。纯遍历计算、无副作用。
function sysLevel(sys){
  var sum = 0;
  for (var i = 0; i < towers.length; i++){
    var d = ELEMS[towers[i].elem];
    if (d && d.sys === sys) sum += (towers[i].lv || 1);
  }
  return sum;
}
/* v7.5 性能：体系加成缓存 —— 原来每次开火都遍历全场塔算等级（O(塔数²)），
   现在只在「棋盘变化」时刷新一次（recalcResonance 末尾 + 开新局），开火时直接读缓存 */
// sysCache 是 {solo/group/ctrl/support: bonus}，值为 0 或 SYS_TIER 命中的最高档比例；由 refreshSysCache 重写。
var sysCache = { solo:0, group:0, ctrl:0, support:0 };
/* 重算四大体系的等级总和缓存（建塔/拆塔/升级后调用，避免每帧遍历全场塔）*/
// 无参数、无返回值；副作用：把 sysCache 四个键更新为当前各体系等级合计命中的最高档 bonus。
// 先局部 sum 累加各塔 lv||1（未知元素/未知 sys 跳过），再对每个体系从低到高扫 SYS_TIER，sum>=lv 时 b=bonus
// （最终是最高档而非各档累加）；未达任何门槛 b=0。调用点：recalcResonance 末尾与开局重置流程等。
function refreshSysCache(){
  var sum = { solo:0, group:0, ctrl:0, support:0 }, i, k;
  for (i = 0; i < towers.length; i++){
    var d = ELEMS[towers[i].elem];
    if (d && sum[d.sys] !== undefined) sum[d.sys] += (towers[i].lv || 1);
  }
  for (k in sum){
    var t = SYS_TIER[k] || [], b = 0;
    for (i = 0; i < t.length; i++) if (sum[k] >= t[i].lv) b = t[i].bonus;
    sysCache[k] = b;
  }
}
/* 取某体系的加成数值（缓存值即加成系数）*/
// @param {string} sys 体系 key；@returns {number} 缓存的加成比例（0 表示无加成/未知体系）；纯查询。
function sysBonus(sys){ return sysCache[sys] || 0; }
/* 单体体系（solo）对伤害的加成倍率，非该类塔返回 1 */
// @param {string} elem 塔元素 key；@returns {number} 若 ELEMS[elem].sys==='solo' 返回 1+sysBonus('solo')，否则 1；
// 纯计算，无副作用。statAt 用它乘进最终伤害。
function sysDmgMul(elem){ var d = ELEMS[elem]; return (d && d.sys === 'solo') ? (1 + sysBonus('solo')) : 1; }
/* 群体体系（group）对射程的加成倍率，非该类塔返回 1 */
// @param {string} elem 塔元素 key；@returns {number} group 塔返回 1+sysBonus('group')，其余 1；
// 纯计算；statAt 的射程乘区与 09-fire 溅射半径 spR 也用到该口径。
function sysRangeMul(elem){ var d = ELEMS[elem]; return (d && d.sys === 'group') ? (1 + sysBonus('group')) : 1; }
/* 控场体系（ctrl）对减速/眩晕等控制时长的加成倍率 */
// @param {string} elem 塔元素 key；@returns {number} ctrl 塔返回 1+sysBonus('ctrl')，其余 1；
// 纯计算；09-fire 的 slowV（减速强度）与 slowS（时长）都乘了这个倍率。
function sysCtrlMul(elem){ var d = ELEMS[elem]; return (d && d.sys === 'ctrl') ? (1 + sysBonus('ctrl')) : 1; }
/* 支援体系（support）对光环效果的加成倍率 */
// @param {string} elem 塔元素 key；@returns {number} 仅 support 塔返回 1+sysBonus('support')，其余 1；
// 纯计算；auraBonus 用来放大辅助塔的光环伤害/攻速系数。
function sysAuraMul(elem){ var d = ELEMS[elem]; return (d && d.sys === 'support') ? (1 + sysBonus('support')) : 1; }
/* 统计某座塔四周辅助塔给它的光环加成（攻击力/攻速）：静默天气下光环失效，每帧由塔开火前调用 */
// @param {object} t 目标塔对象（需有 c/r；statAt 会用它的坐标找四邻）；@returns {{dmg:number, rate:number}}
// 两个加法比例值（0 表示无光环），由 statAt 以 1+au.dmg / 1+au.rate 乘进最终属性。纯计算（可能填充 elemCache）。
// 流程：静默天气 wxEff('auraOff') 为真直接返回 {0,0}；检查上下左右四邻（不含对角），仅在邻居的原始定义
// ELEMS[o.elem].aura 为真时算辅助塔；od=elemAt(o.elem,o.lv) 取该辅助塔含等级/专属成长的 auraDmg/auraRate；
// k=(1+(o.lv-1)*0.4)*(BUFFS.aura||1)*sysAuraMul(o.elem)：每级把辅助光环基础效果再乘（1+0.4*(级-1)），
// 再乘全局光环加成 BUFFS.aura 与支援体系倍率；多个辅助邻居的 dmg/rate 分别累加。共鸣套装 +50% 不在这里乘，
// 而是在 statAt 里对 au.dmg/rate 乘 1.5；本函数不修改任何塔/全局状态。
function auraBonus(t){
  if (wxEff('auraOff')) return { dmg:0, rate:0 };      /* v8.3 静默天气：辅助塔光环失效 */
  var nb = [[1,0],[-1,0],[0,1],[0,-1]], d = 0, r = 0;
  for (var i = 0; i < 4; i++){
    var o = towerAt(t.c + nb[i][0], t.r + nb[i][1]);
    if (!o) continue;
    var od = elemAt(o.elem, o.lv), odBase = ELEMS[o.elem];
    if (odBase && odBase.aura){
      var k = (1 + (o.lv - 1) * 0.4) * (BUFFS.aura || 1) * sysAuraMul(o.elem);
      d += od.auraDmg * k; r += od.auraRate * k;
    }
  }
  return { dmg: d, rate: r };
}
/* 核心数值函数：算出一座塔在指定等级下的最终属性（伤害/攻速/射程），把等级成长、共鸣、专属强化、体系加成、光环与 BUFF 全部叠进去 */
// @param {object} t 塔对象（需有 elem、res、affix/spec/overT/stunT/rift 等字段）；@param {number} lv 要计算的等级（通常 t.lv；
//        升级预览会传 t.lv+1）；@returns {{dmg:number, range:number, rate:number}} 伤害（点/发，尚未乘目标护甲与暴击等）、
//        射程（格）、攻击间隔（秒，越小越快；眩晕时返回 1e9 使 updateTowers 无法在合理时间内开火）。纯计算为主，
//        会读 elemCache；无 DOM/状态写入。计算顺序与系数（改任一项都要同步 manual.md 与测试）：
//        ① 等级基础：lvMul=1+(lv-1)*0.30（每级伤害 +30%，线性加在 dmg 上）；r=t.res 缺省中性倍率；
//        resoK=1+(r.dmgMul-1)*BUFFS.reso（只把共鸣超过 1 的部分按 reso 放大）；elKB=BUFFS.el[elem] 或 1，
//        elK=1+(elKB-1)*(1+BUFFS.elBoost)（元素超载放大专精超出 1 的收益）；au=auraBonus(t)，若已激活支援套装
//        setOn('support') 则 au.dmg、au.rate 各乘 1.5；upR=(lv-1)*(d.upRange||0)（狙击/机枪等的每级固定射程格）。
//        ② 单塔乘区 twD/twG/twS：初始 1+twOf(elem) 的 dmg/range/rate 专属卡加成；再乘（1+affix 对应项）随机词条；
//        精通分支 spec==='dmg' 时 twD*=1.40、spec==='rate' 时 twS*=1.35（else if，互斥）；过载 t.overT>0 时
//        twD*=1.5、twS*=2.5；若 t.stunT>0 提前返回一个只含部分乘区的简化结果：dmg=d.dmg*lvMul*resoK*BUFFS.dmg*elK*twD，
//        range=d.range（未含射程修正），rate=1e9；它跳过天气/光环/体系等后续项，是现行眩晕表现。
//        ③ 天气加值：wxEff('dmg') 加到所有塔 twD；火塔另加 fireDmg、fireRate 到 twD/twS；狙击另加 sniperRange 到 twG；
//        非毒且非辅助塔加 nonPoisonDmg 到 twD；共鸣裂隙 t.rift 为真时 twD+=0.5（+50% 伤害的落点）；最后把
//        twD/twS/twG 各自下限钳到 0.2，避免极端减益产生负伤害/负射程/零除以。
//        ④ 组合输出：dmg=d.dmg*lvMul*resoK*BUFFS.dmg*elK*(1+au.dmg)*sysDmgMul(elem)*twD；
//        range=(d.range+upR)*(1+(lv-1)*0.08)*r.rangeMul*BUFFS.range*twG；
//        rate=d.rate / ((1+(lv-1)*0.12)*r.rateMul*BUFFS.rate*(1+au.rate)*twS)（攻速在分母，倍率越高攻击间隔越短）。
// 注意 res 的 splash/slowMul/dotMul/armorBreak/pierceFull/critAdd 等开关/专用参数不在这里乘，由 09-fire hitEnemy 处理。
function statAt(t, lv){
  var d = ELEMS[t.elem], lvMul = 1 + (lv - 1) * 0.30;
  /* 注意：res 的新增字段 pierceFull / armorBreak / critAdd / dotMul == 开关或专用参数，
     不是乘区，只在 hitEnemy 里单独处理；这里只取 dmgMul / rangeMul / rateMul 三个倍率 */
  var r = t.res || { dmgMul:1, rateMul:1, rangeMul:1 };
  var resoK = 1 + (r.dmgMul - 1) * BUFFS.reso;
  var elKB = (BUFFS.el && BUFFS.el[t.elem]) ? BUFFS.el[t.elem] : 1;
  var elK = 1 + (elKB - 1) * (1 + (BUFFS.elBoost || 0));      // v7.4 元素超载：专精收益放大
  var au = auraBonus(t);
  if (setOn('support')){ au = { dmg: au.dmg * 1.5, rate: au.rate * 1.5 }; }   /* v8.6 共鸣套装：光环 +50% */
  var upR = (lv - 1) * (d.upRange || 0);                       // 专属射程成长（狙击塔）
  /* v7.8 炮塔专属强化：只影响「这一座塔」的三个基础乘区 */
  var tw = twOf(t.elem);
  var twD = 1 + ((tw && tw.dmg)  || 0),
      twG = 1 + ((tw && tw.range) || 0),
      twS = 1 + ((tw && tw.rate) || 0);
  /* v8.2 随机词条 + 互斥精通分支（都是「这一座塔」级别） */
  var af = t.affix || null, sp = t.spec || null;
  twD *= 1 + ((af && af.dmg)   || 0);
  twG *= 1 + ((af && af.range) || 0);
  twS *= 1 + ((af && af.rate)  || 0);
  if (sp === 'dmg')       twD *= 1.40;      /* 精通「强化弹头」：伤害 +40% */
  else if (sp === 'rate') twS *= 1.35;      /* 精通「超载循环」：攻速 +35% */
  /* v8.5 主动技能：过载（攻速×2.5、伤害×1.5）/ 眩晕（完全停火） */
  if (t.overT > 0){ twD *= 1.5; twS *= 2.5; }
  if (t.stunT > 0){ return { dmg: d.dmg * lvMul * resoK * BUFFS.dmg * elK * twD, range: d.range, rate: 1e9 }; }
  /* v8.3 元素天气：按塔的元素分别加成（有得有失） */
  var hd = wxEff('dmg'); if (hd) twD += hd;
  if (t.elem === 'fire'){ var hfd = wxEff('fireDmg'); if (hfd) twD += hfd;
                          var hfr = wxEff('fireRate'); if (hfr) twS += hfr; }
  if (t.elem === 'sniper'){ var hsr = wxEff('sniperRange'); if (hsr) twG += hsr; }
  var hnp = wxEff('nonPoisonDmg'); if (hnp && t.elem !== 'poison' && !ELEMS[t.elem].aura) twD += hnp;
  if (t.rift) twD += 0.5;      /* v8.21 共鸣裂隙：伤害 +50%（代价是不参与任何共鸣） */
  if (twD < 0.2) twD = 0.2; if (twS < 0.2) twS = 0.2; if (twG < 0.2) twG = 0.2;
  return { dmg:   d.dmg * lvMul * resoK * BUFFS.dmg * elK * (1 + au.dmg) * sysDmgMul(t.elem) * twD,
           range: (d.range + upR) * (1 + (lv - 1) * 0.08) * r.rangeMul * BUFFS.range * twG,
           rate:  d.rate / ((1 + (lv - 1) * 0.12) * r.rateMul * BUFFS.rate * (1 + au.rate) * twS) };
}
/* 取某座塔当前等级的实际属性（面板/绘制射程圈直接用它）*/
// @param {object} t 塔对象；@returns {{dmg:number,range:number,rate:number}} 等价于 statAt(t,t.lv)；纯读，无副作用。
function towerStat(t){ return statAt(t, t.lv); }
/* 塔从当前等级升到下一级要花多少金币（按初始造价与等级递增）*/
// @param {object} t 塔对象（需有 elem、lv，最好有 paid）；@returns {number} 升到下一级要花的金币整数。
// base=t.paid||ELEMS[t.elem].cost（paid 为建塔时享受动态价/折扣后的实付价）；费用=round(base*(0.7+lv*0.55))，
// 即 Lv1→Lv2 为 1.25×base，此后每级再加 0.55×base；纯计算，不扣钱、不改塔等级。
function upgradeCost(t){ var d = ELEMS[t.elem], base = t.paid || d.cost; return Math.round(base * (0.7 + t.lv * 0.55)); }
/* 拆塔能退回多少金币（累计投入的 60%，刚建 5 秒内走全额退款是另一条路径）*/
// @param {object} t 塔对象；@returns {number} 按累计投入 60% 计算的出售退款（四舍五入整数金币）。
// 累计 spent = base + Σ_{i=1}^{lv-1} round(base*(0.7+i*0.55))，base=t.paid||ELEMS[elem].cost；最后 round(spent*0.6)。
// 纯计算无副作用；全额退款由 14-input 在 t.fresh>0 时另走按 paid/建塔花费的路径，这里始终只算 60% 残值。
function sellValue(t){
  var d = ELEMS[t.elem], base = t.paid || d.cost, spent = base;
  for (var i = 1; i < t.lv; i++) spent += Math.round(base * (0.7 + i * 0.55));
  return Math.round(spent * 0.6);
}
/* 炮塔中心到敌人中心的距离，换算成「格」为单位（射程判定用）*/
// @param {object} t 塔对象（用 c/r）；@param {object} e 敌人对象（用实时像素坐标 x/y）；@returns {number} 两点像素直线
// 距离 / CELL，单位为格（浮点，无取整）；无副作用。依赖 layout 后 CELL>0，能跨格比较与 ELEMS/statAt 的 range 对齐。
function towerDist(t, e){
  return Math.hypot(cx(t.c) - e.x, cy(t.r) - e.y) / CELL;
}

