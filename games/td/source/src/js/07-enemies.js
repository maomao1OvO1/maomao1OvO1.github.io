/* ══════════════════════════════════════════════════════════════════════════
 * 07-enemies.js —— 敌人：ENEMIES 数据表与词缀
 *
 * 来源：game.html 第 3135-3253 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 *
 * 【用途】敌人总表 ENEMIES（15 种：含 spawnOnly 的分裂幼体）、敌人/波次运行状态，以及两个基础函数：
 *         waypointPx()（路径拐点的像素坐标换算）和 spawnEnemy()（敌人唯一生成入口，负责把波次、
 *         关卡难度、数量补偿、契约、天气、词缀、机制开关装配成 runtime 对象并加入 enemies）。
 * 【加载顺序 / 被谁调用】第 7 个加载（06 之后、08-boss.js 之前）。spawnEnemy() 由 16-loop.js 的
 *         stepSim() 按波次间隔调用，也被 08-boss.js 的 spawnEnemyAt()（分裂/召唤/空投落点）间接调用；
 *         waypointPx() 被 08-boss.js 的移动/路径累计/落点、本文件 spawnEnemy() 等调用。ENEMIES 被
 *         04-towers.js 的图鉴提示、10-waves.js 的预告、12-draw.js 的绘制、13-hud.js 等读取。
 * 【依赖】LEVELS/lvIndex/wave/WAYPOINTS/WAYPOINTS2、CELL/cx/cy（01/02/03/全局对局）、packMul/PACT/
 *         wxEff（04/10 与全局对局）、rollEnemyAffix（04）、pathLenToWp（08-boss.js，运行时已加载）；
 *         敌人运行时字段被 08-boss.js 的 updateMobSkills/updateEnemies/killEnemy 与 09-fire.js hitEnemy 消费。
 *         不直接访问 DOM/localStorage。
 * 【主要流程】定义 ENEMIES → 声明 enemies/spawnQueue/spawnTimer/waveActive/waveBreak → waypointPx() →
 *         spawnEnemy()：算难度血量倍率 → 分配主/副入口与出生像素 → push 完整敌人对象 → 空降兵把落点
 *         推到路径 45% 处。真正的每帧移动/技能/死亡在 08/09/16-loop。
 * 【修改注意点】敌人 hp/speed/gold/护甲与特性阈值会联动图鉴与提示文案、10-waves.js waveComp 的登场波次、
 *         04-towers.js ENEMY_INTRO_WAVE、图鉴 fx/tip、games/td/docs/manual.md 与 test/；改完重新构建 `node src/build.js`
 *         并跑 `test/` 测试（测试读 `game.html`）。只改源码，不要直接编辑 game.html，也不要碰外部音频。
 *         spawnEnemy() 无返回值，依赖“最后一个元素是刚生成的敌人”的调用约定（08-boss spawnEnemyAt）。
 * ══════════════════════════════════════════════════════════════════════════ */

/* ================= 敌人 ================= */
/* ===== 敌人总表：每种怪的基础数值与特性开关（波次强度另由 waveComp/难度曲线叠加）=====
   通用字段：name 中文名 · hp 基础血 · speed 基础速度(格/秒) · gold 击杀金币 · color 主色 · r 半径(像素)
            fx 机制说明（图鉴展示）· tip 应对建议（图鉴展示）
   特性开关：armor 护甲减伤 · immuneSlow 免疫减速 · boss BOSS · heal 治疗 · split 分裂 · bomb 自爆 ·
            aura 指挥光环 · charge 冲锋 · absorb 吸收 · phase 相位 · airdrop 空降 · steal 偷金 */
/* ENEMIES 字段成组说明（键名被 spawnEnemy/waypoint/图鉴/波次预告引用；数值为已校准的基础口径）：
 * 基础：name 中文名；hp 基础血量（点，经波次成长×关卡 diff×packMul×PACT.hp 后才是初始/最大血量）；
 *   speed 基础速度系数（实际像素/秒 = speed × CELL × 1.25 × (1+min(0.55,(wave-1)*0.024)) × PACT.speed ×
 *   (1+wxEff('enemySpeed'))，即基础约 1.25 speed 格/秒并随波次最多 +55%）；gold 击杀基础金币（乘 BUFFS.gold、
 *   dblGold×2、PACT.gold，再加盗金贼身上 stolen）；color 绘制/击杀粒子颜色；r 绘制与点选容差用的半径（逻辑像素）；
 *   fx/tip 图鉴与首次遭遇提示的文案，不进战斗公式。
 * 特性开关（缺省 false/0；spawnEnemy 复制到敌人对象，读取在 08-boss/09-fire）：
 *   armor 基础护甲比例（0.35=减伤35%，与契约/铁潮相加后封顶0.85；穿透按 hitEnemy 公式削减）；
 *   immuneSlow 为真时 applySlowTo 直接跳过（冻结技能直接写 slowF/slowT，不受此判定阻挡）；
 *   boss 为真：出生护盾 1.5 秒（其他怪 3 秒），初始化/执行 BOSS 技能，且不随机词缀；
 *   heal 医疗兵：光环/爆发治疗（见 updateMobSkills）；split 死亡分裂 2 只 spawn2；bomb 路程过 70% 冲刺×2.2
 *   且到基地扣 2 血；aura 精英队长：2.5 格内其他怪速度×1.3（不叠乘）；dblGold 击杀金币×2；
 *   charge 重装冲锋：每轮 1.5 秒冲锋（×1.8 速度且忽略减速）+3.5 秒冷却（初始等到 5 秒）；
 *   spawnOnly 只由分裂产生，不进 waveComp、不随机词缀；absorb 壁垒兵：单次伤害 > 自身最大血 25% 时该次伤害×0.35；
 *   phase 相位兵：每 5 秒切换 0 免疫元素/1 免疫物理（对应塔伤害×0.15）；airdrop 空降兵：出生直接放到路径约45%
 *   的第一个拐点；steal 盗金贼：每 2 秒偷 max(5, min(120, round(gold*0.02)))（余额不足不偷），击杀归还 stolen。
 * 改特性/数值须同时检查上述读取分支、图鉴文案与 manual.md；只加普通怪时还要在 waveComp 与 ENEMY_INTRO_WAVE 登记。
 */
var ENEMIES = {
  normal: { name:'步兵',   hp:72,  speed:1.05, gold:11,  color:'#9a8cd0', r:11 , fx:'普通单位，没有特殊能力，胜在数量', tip:'任意元素塔都能处理' },
  fast:   { name:'疾行者', hp:50,  speed:2.00, gold:10,  color:'#7cf5c0', r:9 , fx:'移动极快，血量很低', tip:'冰霜塔减速 / 雷电塔链式一次清一片' },
  armor:  { name:'装甲',   hp:195, speed:0.74, gold:18, color:'#c8a24a', r:13, armor:0.35 , fx:'护甲减伤 35%，走得慢但非常耐打', tip:'物理塔穿甲 / 电磁炮无视护甲' },
  shield: { name:'护盾',   hp:138, speed:1.02, gold:20, color:'#b48cff', r:12, immuneSlow:true , fx:'免疫减速，冰霜塔对它完全无效', tip:'别只堆冰霜，改用火/雷/物理硬输出' },
  boss:   { name:'BOSS',   hp:1050, speed:0.60, gold:90, color:'#ff4d6d', r:18, boss:true, armor:0.2 , fx:'超高血量 + 20% 减伤，每 10 波登场；会【狂暴】提速、【召唤】步兵、【沉默】最近的 2 座塔', tip:'别把主力塔堆在它旁边（会被沉默）；全屏冻结 + 集火' },
  /* ===== v5.5 MOB PACK ===== */
  /* —— v5.5 新增怪物：所有关卡按波次登场（第 1-4 波完全不变）——
     统一字段：name(中文名) / hp(基础血) / speed(基础速度) / gold(基础掉落) / color(主色) / r(半径)
     特性字段（图鉴可据此显示特性）：
       heal:true    —— 医疗兵：周期性治疗半径 2 格内其他怪
       split:true   —— 分裂虫：被击杀时分裂出 2 只幼体
       bomb:true    —— 自爆兵：路径 70% 后冲刺，到基地扣 2 点血
       aura:true    —— 精英队长：给半径 2.5 格内其他怪 +30% 速度（不叠加）
       dblGold:true —— 精英队长：击杀掉落双倍金币
       charge:true  —— 重装冲锋：每 5 秒冲锋一次（×1.8 速度，期间免疫减速）
       armor        —— 护甲减伤（0.5 = 减伤 50%）
       spawnOnly    —— 只由分裂产生，不进 waveComp */
  healer:  { name:'医疗兵',   hp:92,  speed:1.15, gold:16, color:'#2fd66b', r:11, heal:true , fx:'奶妈：半径 2 格内友军持续回血，每 3 秒再给最残血的友军回一大口（满血则套减伤护罩）', tip:'必须优先集火！它不死，这波怪就打不死' },
  splitter:{ name:'分裂虫',   hp:240, speed:0.95, gold:22, color:'#a35cff', r:13, split:true , fx:'被击杀时裂成 2 只快速幼体继续前进', tip:'留溅射（热震/扩散）火力收尾，别让它在你后方爆开' },
  spawn2:  { name:'分裂幼体', hp:80,  speed:1.75, gold:5,  color:'#c98cff', r:8,  spawnOnly:true , fx:'分裂虫爆开的残片，血量低但速度很快', tip:'溅射或链式一次带走一片' },
  bomber:  { name:'自爆兵',   hp:80,  speed:1.10, gold:14, color:'#ff7a2f', r:11, bomb:true , fx:'走过路径 70% 后进入冲刺（速度 ×2.2），抵达基地直接扣 2 点血', tip:'必须在中前段拦下，别放它过半程' },
  elite:   { name:'精英队长', hp:460, speed:0.90, gold:20, color:'#ffd24a', r:15, aura:true, dblGold:true , fx:'指挥光环：半径 2.5 格内友军 +30% 速度；击杀掉落双倍金币', tip:'优先点掉它，光环一散整波都会慢下来' },
  charger: { name:'重装冲锋', hp:360, speed:0.62, gold:26, color:'#9aa7b8', r:15, armor:0.5, charge:true, fx:'50% 护甲；每 5 秒冲锋 1.5 秒（冲锋期间提速 80% 且免疫减速）', tip:'物理塔穿甲；趁它冲锋结束的间隙集火' },
  /* ===== v8.1 机制轮换：让「露头就秒」不再万能，逼玩家混搭与留后手 ===== */
  bulwark: { name:'壁垒兵', hp:430, speed:0.70, gold:30, color:'#8a7cb0', r:15, armor:0.15, absorb:true,
             fx:'单次伤害超过自身血量 25% 时，该次伤害减免 65%（专克一波爆发秒杀）',
             tip:'别用单发高伤硬砸 —— 用持续输出磨它（毒 / 链式 / 溅射 / 多段）' },
  phase:   { name:'相位兵', hp:270, speed:1.05, gold:26, color:'#c78cff', r:13, phase:true,
             fx:'每 5 秒在「免疫元素」与「免疫物理」之间切换（身体颜色随之变化）',
             tip:'元素塔与物理塔混搭 —— 切换时打对应那一半' },
  airdrop: { name:'空降兵', hp:210, speed:1.20, gold:24, color:'#ff9a6a', r:12, airdrop:true,
             fx:'直接空降到路径 45% 处，跳过前半段防线（抵达基地扣 1 血）',
             tip:'后半段也要留火力，别把塔全堆在入口' },
  /* ===== v8.0 无尽经济压力：盗金贼 ===== */
  thief:  { name:'盗金贼', hp:180, speed:1.45, gold:8, color:'#ffd24a', r:12, steal:true,
            fx:'每 2 秒偷走你 2% 金币（单次上限 120），被击杀时连本带利吐回来；跑到底就真被偷走了',
            tip:'优先点它 —— 它身上带着你的钱，击杀全额归还并额外掉落' },
};
/* 敌人运行时状态：enemies 场上全部敌人 · spawnQueue 本波待出怪队列 · spawnTimer 出怪计时 ·
   waveActive 本波是否进行中 · waveBreak 波间休整剩余秒数 */
// enemies 是存活/待结算敌人的数组（08/09 遍历并在安全点增删；倒序遍历可 splice 当前项）；spawnQueue 每项是
// waveComp() 生成的 {type,n,gap}；spawnTimer 秒级出怪倒计时；waveActive=true 表示正在出怪/等清场；
// waveBreak 为波次间休整剩余秒数。字段由 16-loop.js stepSim()/startWave() 读写，生成时还会用全局 curGroup。
var enemies = [], spawnQueue = [], spawnTimer = 0, waveActive = false, waveBreak = 1.2;

/* 取路径第 i 个拐点的像素坐标；pi=1 表示走第二入口（多入口关卡用）*/
// @param {number} i 拐点下标（0 起）；@param {number} [pi] 入口编号：严格等于 1 且 WAYPOINTS2 存在才走副路，其他值走主路。
// @returns {{x:number,y:number}|null} 该拐点中心逻辑像素坐标（cx/cy 换算）；路径不存在或下标越界返回 null。
// 纯查询、无副作用；不校验负数下标（数组取不到同样 null）。
function waypointPx(i, pi){
  var list = (pi === 1) ? WAYPOINTS2 : WAYPOINTS;      /* v8.10：pi=1 走第二入口 */
  var w = list ? list[i] : null;
  return w ? { x: cx(w[0]), y: cy(w[1]) } : null;
}
/* 生成一个敌人：按当前波次与关卡难度计算血量/速度/护甲/词缀，并挂到 enemies 数组末尾（出怪的唯一入口）*/
// @param {string} type ENEMIES 的键（如 normal/boss/spawn2）；未知键会因读取 d.hp 抛 TypeError。无返回值（undefined）。
// 副作用：随机地点/偏移/词缀、向全局 enemies push 一只 runtime 敌人；不负责波次队列计数/音频/HUD（由调用方或帧循环处理）。
// 计算步骤与字段（改公式前先读这里，数值改动须同步 manual.md）：
// ① 血量倍率：lvDiff=当前 LEVELS[lvIndex].diff（缺省1）；late=max(0,wave-7)；lateK=min(32, late²×0.026)（第8波起
//    的二次加速，封顶32，避免后期无限平方爆炸）；hpRaw=1+(wave-1)×0.27+lateK；若 hpRaw>61，改走无尽“缓慢不封顶”
//    分支 hpRaw=61×1.09^(wave-105)（每波复制约9%，正式关卡最多18波走不到）；总 mul=hpRaw×lvDiff×packMul×PACT.hp。
//    ② 入口与出生位置：双入口(WAYPOINTS2 存在)时 50% 随机 pi=1 走副路否则 0；p0/p1 为前两个路径点像素，ang0 为
//    路径方向，off0=(rand-0.5)×CELL×0.7 沿行进方向前后错开（不再横向随机斜插）；以 p0 为基准写 x/y。
//    ③ 对象字段：hp=maxhp=d.hp×mul；speed=d.speed×CELL×1.25×(1+min(0.55,(wave-1)×0.024))×PACT.speed×
//    (1+wxEff('enemySpeed'))；gold=d.gold（结算时才乘收益倍率）；color/r/armor=min(0.85, d.armor+PACT.armor+
//    wxEff('enemyArmor'))；immuneSlow/boss 布尔化；wp=0/done=0（路径累计进度，像素）；slowT=0/slowF=1（deceleration
//    状态：slowF 是乘在速度上的倍率，越小越慢）；dotT=0/dotD=0；hitFlash=0、dir=0、spawnT=0.36 秒（入场动画）、
//    walk=random×6.28（绘制步态相位）；shieldT=出生护盾秒数（boss 1.5，其余 3.0；存在时 hitEnemy 伤害×0.15）；
//    healAuraT=0.6 秒、healGlow=0、shieldBuffT=0；BOSS 专用 enraged=false、skill1T=5.0/skill2T=8.0（普通怪为0）。
//    v5.5 机制：heal/healT=3秒；split；bomb/sprinting=false；aura/auraF=1；dblGold；charge/chargeCd=5秒(仅charge)/
//    chargingT=0；steal/stealT=2秒(仅steal)/stolen=0；aff=词缀（boss 或 spawnOnly 为 null）；hidden=false/
//    stealthT=4.5；absorb；phase/phaseElem=0/phaseT=5.0；airdrop；pathIdx=pi；totalPath=该入口整条路径长度（像素）或1。
//    ④ 空降兵特例：取所在入口路径，累计长度首次达到总长45%的拐点下标 wpi2（for 从1起），把最后 push 的敌对象的
//    x/y 对齐该拐点、wp=wpi2、done=该拐点累计路程；不会重算总长。新对象总是 enemies 最后一个，spawnEnemyAt 据此取回。
function spawnEnemy(type){
  var d = ENEMIES[type];
  var lvDiff = (LEVELS[lvIndex] && LEVELS[lvIndex].diff) || 1;
  /* 难度曲线：① 线性成长（前期友好）② 第 8 波后二次项加速（专治后期挂机，塔再多也顶不住） */
  var late = Math.max(0, wave - 7);
  var lateK = Math.min(32, late * late * 0.026);        // v7.6 无尽：二次项封顶，避免后期血量指数爆炸
  var hpRaw = 1 + (wave - 1) * 0.27 + lateK;
  /* ===== v8.0 无尽改造（毛毛选「缓慢不封顶」）=====
     旧版在第 105 波把血量硬封顶 61 倍 → 敌人再也不长，而玩家每波三选一强化永远在涨，
     实测第 60 波起玩家就反超（199 波时强 11.8 万倍）→ 必然挂机。
     现在越过 61 倍后改为每波 ×1.09 的缓慢复合增长、不封顶 → 敌人最终会超过玩家，
     「尽量多撑一波」重新成立；前 100 波体感与旧版几乎一致（不会突然打不动）。
     正式关卡最多 18 波，永远走不到这条分支，5 关平衡不受影响。
     【2026-12-27 注】「最多 18 波 / 5 关」是写下这段注释时的旧口径：现行 LEVELS 为 15 关、最长 38 波
     （第 15 关），仍远小于 105 波，所以「正式关卡永远走不到这条分支」的结论不变。 */
  if (hpRaw > 61) hpRaw = 61 * Math.pow(1.09, wave - 105);
  var mul = hpRaw * lvDiff * (packMul || 1) * (PACT.hp || 1);   // 保留单波补偿 + v8.0 契约加成
  var pi = (WAYPOINTS2 && Math.random() < 0.5) ? 1 : 0;      /* v8.10：随机从两条入口之一登场 */
  var p0 = waypointPx(0, pi), p1 = waypointPx(1, pi);
  /* 出生散开方向 = 路径方向（前后错开），不再是随机横向偏移 ——
     横向偏移会让怪刚出生时斜插进路径、视觉上像「没走贴图上的路」 */
  var ang0 = (p0 && p1) ? Math.atan2(p1.y - p0.y, p1.x - p0.x) : 0;
  var off0 = (Math.random() - 0.5) * CELL * 0.7;
  enemies.push({
    type: type, hp: d.hp * mul, maxhp: d.hp * mul,
    speed: d.speed * CELL * 1.25 * (1 + Math.min(0.55, (wave - 1) * 0.024)) * (PACT.speed || 1) * (1 + wxEff('enemySpeed')),   // 后期更快 + 契约 + v8.3 寒潮减速
    gold: d.gold, color: d.color, r: d.r, armor: Math.min(0.85, (d.armor || 0) + (PACT.armor || 0) + wxEff('enemyArmor')),
    immuneSlow: !!d.immuneSlow, boss: !!d.boss,
    wp: 0, done: 0,
    x: p0.x + Math.cos(ang0) * off0, y: p0.y + Math.sin(ang0) * off0,
    slowT: 0, slowF: 1, dotT: 0, dotD: 0, hitFlash: 0, dir: 0, spawnT: 0.36, walk: Math.random()*6.28,
    shieldT: d.boss ? 1.5 : 3.0,   // 出生护盾：刚落地 3 秒内受伤仅 15%，逼它走出起点区（治「被压在出生点打」）
    healAuraT: 0.6, healGlow: 0, shieldBuffT: 0,   // 医疗兵光环计时 / 被治疗的绿光标记 / 护罩计时
    /* BOSS 技能字段（普通怪带着也无害，updateBossSkills 只处理 boss） */
    enraged: false, skill1T: d.boss ? 5.0 : 0, skill2T: d.boss ? 8.0 : 0,
    /* —— v5.5 新怪字段（普通怪带着无害，updateMobSkills 只处理带标记的）—— */
    heal: !!d.heal, healT: d.heal ? 3.0 : 0,                    // 医疗兵：爆发治疗冷却（每 3 秒一次）
    split: !!d.split,                                            // 分裂虫：死亡时分裂 2 只幼体
    bomb: !!d.bomb, sprinting: false,                            // 自爆兵：冲刺中标记（>70% 路程触发）
    aura: !!d.aura, auraF: 1,                                    // 精英队长：光环源；auraF = 本怪当前受到的速度倍率
    dblGold: !!d.dblGold,                                        // 精英队长：击杀掉落双倍金币
    charge: !!d.charge, chargeCd: d.charge ? 5.0 : 0, chargingT: 0,  // 重装冲锋：每 5 秒起冲一次（冲锋 1.5s + 冷却 3.5s）
    steal: !!d.steal, stealT: d.steal ? 2.0 : 0, stolen: 0,          // v8.0 盗金贼：偷金计时 + 已偷走的钱（击杀归还）
    /* —— v8.8 敌人词缀（BOSS 与分裂幼体不参与，避免叠加过复杂）—— */
    aff: (d.boss || d.spawnOnly) ? null : rollEnemyAffix(wave),
    hidden: false, stealthT: 4.5,                                     // 隐匿：计时切换可见性
    /* —— v8.1 机制轮换 —— */
    absorb: !!d.absorb,                                              // 壁垒兵：单次高爆发被大幅减免
    phase: !!d.phase, phaseElem: 0, phaseT: 5.0,                     // 相位兵：0=免疫元素 / 1=免疫物理
    airdrop: !!d.airdrop,                                            // 空降兵：出生点直接推到路径 45% 处
    pathIdx: pi,                                                // v8.10：本敌走哪条入口
    totalPath: pathLenToWp((pi === 1 ? WAYPOINTS2.length - 1 : WAYPOINTS.length - 1), pi) || 1   // 本关路径总长（像素）：自爆兵算路程进度用
  });
  /* v8.1 空降兵：出生点直接推到路径 45% 处（跳过前半段防线） */
  if (d.airdrop){
    var _pl = (pi === 1 && WAYPOINTS2) ? WAYPOINTS2 : WAYPOINTS;
    var total2 = pathLenToWp(_pl.length - 1, pi) || 1, target2 = total2 * 0.45, wpi2 = 0;
    for (var k3 = 0; k3 < _pl.length - 1; k3++){
      if (pathLenToWp(k3 + 1, pi) >= target2){ wpi2 = k3 + 1; break; }
    }
    var pp2 = waypointPx(wpi2, pi), eDrop = enemies[enemies.length - 1];
    if (pp2 && eDrop){ eDrop.x = pp2.x; eDrop.y = pp2.y; eDrop.wp = wpi2; eDrop.done = pathLenToWp(wpi2, pi); }
  }
}

