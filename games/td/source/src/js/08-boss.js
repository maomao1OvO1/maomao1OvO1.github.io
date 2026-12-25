/* ══════════════════════════════════════════════════════════════════════════
 * 08-boss.js —— BOSS 技能与阶段行为
 *
 * 来源：game.html 第 3254-3581 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 *
 * 【用途】敌人行为核心：待生成队列与路径累计长度、按路径位置生成（召唤/分裂）敌人的 spawnEnemyAt()、
 *         安全点 flushPendingSpawn()、BOSS 沉默/狂暴/三阶段/召唤/沉默技能（updateBossSkills）、
 *         新怪与词缀技能（医疗/精英光环/冲锋/相位/盗金）、敌人移动与状态推进（updateEnemies）、
 *         击杀结算（金币/连杀/死亡爆炸/毒传播/分裂，killEnemy）。
 * 【加载顺序 / 被谁调用】第 8 个加载（在 07-enemies.js 之后、09-fire.js 之前），函数在运行期被调用：
 *         16-loop.js stepSim() 每子步调 updateMobSkills(d)→updateEnemies(d)→updateBossSkills(d)→
 *         flushPendingSpawn()，并在每子步开头再 flush；07-enemies.js spawnEnemy() 调 pathLenToWp() 算总路程；
 *         09-fire.js hitEnemy() 直接调用 killEnemy()；08 内部 spawnEnemyAt 由 flush 调用，silenceNearestTowers 被
 *         BOSS 技能调用；pendingSpawn 由 spawnEnemyAt/flush/技能写入弹出。
 * 【依赖】07 的 ENEMIES/enemies/spawnEnemy/waypointPx/WAYPOINTS/WAYPOINTS2；全局 layout 的 CELL/cx/cy、
 *         WAYPOINTS 对局状态、PACT、BUFFS、ELEMS、towers、hp/MAXHP、wave、comboCount/comboT/COMBO_T_MAX、
 *         shakeT/coinFly；04 的 wxEff/setOn、SFX、goldAdd/goldSub、addFloat/burst/addRing/addHealBeam、
 *         inCells/applyDotTo（09 加载后运行时可用）、comboTier/comboTierSfx/comboColor/enemyDie、updateHud、gameOver、
 *         flashHurt 等。无直接 DOM/localStorage 访问，表现层通过全局绘制/音效函数完成。
 * 【主要流程】路径长度 → 按父级入口放置生成物 → 安全点批量落地 → 最近攻击塔沉默 → BOSS 血量阶段与技能计时 →
 *         各怪技能计时与光环/治疗 → 每只怪老化/移动/到终点扣血 → 击杀结算与安全入队。
 * 【修改注意点】① 所有计时都按传入 dt 的秒数增量推进，倍速时一帧会多次调用，不能写“每次调用只触发一次”的假设；
 *         ② 禁止在遍历 enemies 时直接 push，新怪一律 pendingSpawn.push 后由安全点 flush，避免漏帧/吞怪；
 *         ③ 金币收支走 goldAdd/goldSub 维持 BigInt 双账本，改公式同步 games/td/docs/manual.md；④ 改阶段阈值/技能间隔要同步
 *         04-towers.js 的提示与 games/td/docs/manual.md，并重跑 `test/`；⑤ 改完重新构建 `node src/build.js`（测试读 game.html），
 *         只改源码，不要直接编辑 game.html 或碰外部音频。
 * ══════════════════════════════════════════════════════════════════════════ */

/* ================= BOSS 技能 ================= */
/* 待生成队列：技能触发时只入队，主循环安全点（flushPendingSpawn）再真正 push，
   避免在遍历 enemies 的过程中插入元素导致漏帧/错乱 */
var pendingSpawn = [];
/* 第 i 个航点之前的累计路程（像素）：给中途生成的召唤物补齐路径进度 */
// @param {number} i 目标拐点下标（0 起）；@param {number} [pi] 入口编号，pi===1 且 WAYPOINTS2 存在时走副路，否则主路。
// @returns {number} 从第 0 个拐点到第 i 个拐点的像素折线长度（各段 hypot 求和）；i<=0 或路径缺失返回 0，
// i 超过末段时最多算到路径末尾的完整长度。纯读取、无副作用；与 spawnEnemy 的 totalPath/done 同用像素单位。
function pathLenToWp(i, pi){
  var list = (pi === 1 && WAYPOINTS2) ? WAYPOINTS2 : WAYPOINTS;   /* v8.10 */
  var s = 0;
  for (var k = 0; k < i && k < list.length - 1; k++){
    var a = waypointPx(k, pi), b = waypointPx(k + 1, pi);
    if (a && b) s += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return s;
}
/* 在指定像素位置按指定入口生成敌人并返回该对象（空投/分裂/召唤类效果用它精确落点）*/
// @param {string} type ENEMIES 键；@param {number} x/y 父级所在逻辑像素坐标；@param {number} wp 父级当前目标拐点下标；
// @param {number} pi 父级入口（仅严格 1 且存在 WAYPOINTS2 才走副路，其它归 0）。
// @returns {object|null} 刚生成并已调整落点的敌人对象；spawnEnemy 未使数组增长时返回 null（真实 spawnEnemy 出错会抛异常）。
// 副作用：调用 spawnEnemy(type)（会 push 新怪并随机抽词缀/产生随机偏移），用“调用前后长度差”取回最后一个元素；
// 强制 e.pathIdx=myPi（继承父级入口，修双入口下召唤物斜穿到另一条路乱跑的坑）；取 (wp+1) 的下一拐点方向，
// offS=(rand-0.5)*CELL*0.6 沿路径方向错开；e.x/y=x/y+cos/sin(angS)*offS；lastWp=max(0,myList.length-2) 夹住 wp；
// e.wp=clamp(wp,0,lastWp)、e.done=pathLenToWp(e.wp,myPi)（索敌进度与父级对齐）、e.totalPath=该路总长或1、e.spawnT=0.36。
// 不改敌人的血量/金币/词缀等其它字段，也不直接发声音/画特效。
function spawnEnemyAt(type, x, y, wp, pi){
  var n0 = enemies.length;
  spawnEnemy(type);                                  // spawnEnemy 无返回值，用长度差取回新对象
  if (enemies.length <= n0) return null;
  var e = enemies[enemies.length - 1];
  /* ===== v8.26 修毛毛报的「打爆之后乱跑、不在轨道上」=====
     根因：spawnEnemy 内部会**随机**分配入口（`pi = WAYPOINTS2 && Math.random()<0.5 ? 1 : 0`），
     但这里的生成位置 (x,y) 是**父级（分裂虫 / BOSS）所在的那一条路**。
     于是当双入口地图上父级走在第二条路、而召唤物被随机分到第一条路时，
     它就会从当前位置**斜穿到另一条路**去找自己的航点 —— 视觉上就是「脱离轨道乱跑」。
     修法：强制继承父级入口（pi），并且方向推算、路径长度、进度换算全部按同一条路算。 */
  var myPi = (typeof pi === 'number' && pi === 1 && WAYPOINTS2) ? 1 : 0;
  var myList = (myPi === 1 && WAYPOINTS2) ? WAYPOINTS2 : WAYPOINTS;
  e.pathIdx = myPi;
  /* 召唤物同样沿路径方向错开（用召唤点所在段的下一航点方向），避免横向乱散 */
  var nx2 = waypointPx((wp || 0) + 1, myPi) || { x: x, y: y };
  var angS = Math.atan2(nx2.y - y, nx2.x - x);
  var offS = (Math.random() - 0.5) * CELL * 0.6;
  e.x = x + Math.cos(angS) * offS;
  e.y = y + Math.sin(angS) * offS;
  var lastWp = myList.length - 2; if (lastWp < 0) lastWp = 0;
  e.wp = Math.max(0, Math.min(lastWp, wp || 0));     // 跟随 BOSS 的路径进度，避免倒着走
  e.done = pathLenToWp(e.wp, myPi);                  // 索敌排序用：与 BOSS 进度一致
  e.totalPath = pathLenToWp(myList.length - 1, myPi) || 1;   // 自爆兵算路程进度也要用同一条路
  e.spawnT = 0.36;
  return e;
}
/* 冲出本帧待生成的怪群队列（把 pendingSpawn 里攒的批量出怪一次性落地，避免同帧重复计算）*/
// 无参数、无返回值；若 pendingSpawn 为空立即返回。否则顺序遍历每个队列项 q（{type,x,y,wp,pi,n}），对同一入口/位置
// 调 spawnEnemyAt(q.type,q.x,q.y,q.wp,q.pi) 共 q.n 次；全部落地后 pendingSpawn.length=0 清空队列。
// 副作用：向 enemies 追加 q.n 个怪（失败项 null 也视为已处理）、清空队列；调用点必须在安全点（16-loop 子步开头、
// 敌人/BOSS 更新之后），避免边遍历 enemies 边插入。只清本次已遍历项，不会被新入队项干扰。
function flushPendingSpawn(){
  if (!pendingSpawn.length) return;
  for (var i = 0; i < pendingSpawn.length; i++){
    var q = pendingSpawn[i];
    for (var k = 0; k < q.n; k++) spawnEnemyAt(q.type, q.x, q.y, q.wp, q.pi);   /* v8.26：把入口一起传下去 */
  }
  pendingSpawn.length = 0;
}
/* 沉默：让离 BOSS 最近的 count 座攻击塔停火 dur 秒 */
// @param {object} e 施放源（BOSS 敌人对象，用 x/y）；@param {number} count 最多选几座；@param {number} dur 停火秒数。
// @returns {number} 实际被沉默的塔数（可能少于 count，因为没有足够攻击塔）。副作用：筛选 ELEMS 定义存在、
// 非 aura、且 dmg 不为 0 的攻击塔（辅助塔不参与），计算塔中心到 e 的像素距离，按升序排序后取前 min(count,len) 座，
// 直接覆盖其 silencedT=dur（不是取 max，重复沉默按新值覆盖），每座在其上方 addFloat('沉默',...)；若至少 1 座则
// 播 SFX.silence()。updateTowers 读 silencedT 停火但仍继续走冷却（见 09-fire.js），沉默期间不能重算攻击。
function silenceNearestTowers(e, count, dur){
  var list = [];
  for (var i = 0; i < towers.length; i++){
    var t = towers[i], d = ELEMS[t.elem];
    if (!d || d.aura || !d.dmg) continue;            // 辅助塔不攻击，沉默它没有意义
    list.push({ t: t, d: Math.hypot(cx(t.c) - e.x, cy(t.r) - e.y) });
  }
  list.sort(function(a, b){ return a.d - b.d; });
  // 上面的匿名排序回调：按距离字段 d（像素）从小到大排；距离相等时保持原顺序（同值返回 0）。
  var n = Math.min(count, list.length);
  for (var k = 0; k < n; k++){
    list[k].t.silencedT = dur;
    addFloat(cx(list[k].t.c), cy(list[k].t.r) - CELL * 0.5, '沉默', '#d0c8e8');
  }
  if (n > 0) SFX.silence();
  return n;
}
/* BOSS 技能推进：处理狂暴、护盾、召唤、传送等分阶段行为（每帧由 stepSim 调用，无 BOSS 时安全空转）*/
// @param {number} dt 本子步秒数；无返回值。副作用：原地修改 BOSS 敌人（enraged/speed/armor/stage/skill1T/skill2T）、
// 往 pendingSpawn 排召唤步兵、调用 silenceNearestTowers 改塔的 silencedT，并触发飘字/粒子/震屏/音效。无敌人直接返回。
// 对每只存活 e.boss 执行（按引擎中的更新顺序）：
// ① 狂暴（一次性）：血量首次 <=40% 最大血且 !enraged → enraged=true、speed*=1.6（spawn 时已算好的像素/秒速度原地放大）、
//    armor=min(0.6, armor+0.2)（封顶 0.6）、飘红字/12 粒粒子/SFX.rage()/shakeT=0.35；
// ② 阶段（v8.21 纯叠加，不改 40% 狂暴）：stage 非数字时补 1；血量比 >66% 阶段 I、<=66% 升 stage II（暴怒飘字/14粒/
//    SFX.rage/shakeT=.3）、<=33% 升 stage III（绝境飘字/22粒/SFX.rage/shakeT=.45）；两个 if 各自按 stage<2/<3 判断，
//    若一次掉血跨过两个阈值会同一轮连续升到 3 并放两次阶段反馈；
// ③ 召唤：skill1T 非数字时补 5.0（新怪在 spawnEnemy 已设 5.0/8.0）；每 dt 递减，<=0 时重置为阶段>=2 的 3.5 秒否则 6 秒，
//    并 pendingSpawn.push({type:'normal',x:e.x,y:e.y,wp:e.wp,n:2,pi:e.pathIdx||0})（固定 2 只步兵、继承 BOSS 入口）、
//    飘“召唤！”+SFX.summon()；不直接 push enemies，须由安全点 flush；
// ④ 沉默：skill2T 非数字时补 8.0；每 dt 递减，<=0 时重置为阶段>=3 的 5 秒否则 10 秒，并 silenceNearestTowers(e,2,3.0)。
// 计时器按 dt 扣且不会夹到 0（下一轮会多扣掉超出部分，但不影响频率）；非 BOSS 或 hp<=0 的怪跳过。
function updateBossSkills(dt){
  if (enemies.length === 0) return;                  // 普通波：安全空转
  for (var i = 0; i < enemies.length; i++){
    var e = enemies[i];
    if (!e.boss || e.hp <= 0) continue;
    /* ① 狂暴：血量首次跌破 40% 触发一次 */
    if (!e.enraged && e.hp <= e.maxhp * 0.40){
      e.enraged = true;
      e.speed *= 1.6;
      e.armor = Math.min(0.6, (e.armor || 0) + 0.2);
      addFloat(e.x, e.y - e.r - 8, '狂暴！', '#ff4d4d');
      burst(e.x, e.y, '#ff4d4d', 12);                // 克制：一次性 12 粒，不每帧刷
      SFX.rage();
      shakeT = 0.35;
    }
    /* ===== v8.21 BOSS 分阶段（方案里的 ⭐⭐ 项：原来只有「40% 触发一次狂暴」一个节点）=====
       阶段 I（>66%）基础 → 阶段 II（≤66%）召唤频率翻倍 → 阶段 III（≤33%）沉默频率翻倍。
       原有的「40% 狂暴」完全保留不动（移速 ×1.6、护甲 +0.2），这里是**纯叠加**，
       不改变既有触发点，避免打乱已校准的平衡。 */
    if (typeof e.stage !== 'number') e.stage = 1;
    var _hr = e.hp / e.maxhp;
    if (e.stage < 2 && _hr <= 0.66){
      e.stage = 2;
      addFloat(e.x, e.y - e.r - 12, 'BOSS 暴怒 · 阶段 II', '#ffd76a');
      burst(e.x, e.y, '#ffd76a', 14);
      SFX.rage(); shakeT = 0.3;
    }
    if (e.stage < 3 && _hr <= 0.33){
      e.stage = 3;
      addFloat(e.x, e.y - e.r - 12, 'BOSS 绝境 · 阶段 III', '#ff4d4d');
      burst(e.x, e.y, '#ff4d4d', 22);
      SFX.rage(); shakeT = 0.45;
    }
    /* ② 召唤：阶段 I 每 6 秒 2 个步兵；阶段 II 起缩短到 3.5 秒（入队，安全点插入） */
    if (typeof e.skill1T !== 'number') e.skill1T = 5.0;
    e.skill1T -= dt;
    if (e.skill1T <= 0){
      e.skill1T = (e.stage >= 2) ? 3.5 : 6.0;
      pendingSpawn.push({ type: 'normal', x: e.x, y: e.y, wp: e.wp, n: 2, pi: e.pathIdx || 0 });   /* v8.26：带上 BOSS 所在入口 */
      addFloat(e.x, e.y - e.r - 6, '召唤！', '#c9a6ff');
      SFX.summon();
    }
    /* ③ 沉默：阶段 I/II 每 10 秒让最近的 2 座塔停火 3 秒；阶段 III 缩短到 5 秒 */
    if (typeof e.skill2T !== 'number') e.skill2T = 8.0;
    e.skill2T -= dt;
    if (e.skill2T <= 0){
      e.skill2T = (e.stage >= 3) ? 5.0 : 10.0;
      silenceNearestTowers(e, 2, 3.0);
    }
  }
}
/* ===== v5.5 新怪技能：医疗兵 / 精英队长光环 / 重装冲锋 =====
   全部按传入的 dt 增量推进（倍速子步 stepSim 会被多次调用，禁止依赖「每帧只调用一次」） */
// @param {number} dt 本子步秒数；无返回值。副作用（分阶段、只处理存活敌人）：
// ① 第一遍按数组顺序收集 aura 精英与 heal 医疗兵；同时推进每只相位兵 phaseT，<=0 重置 5 秒并翻转 phaseElem
//   （0 免疫元素/1 免疫物理，读取在 09-fire hitEnemy：对应塔类伤害×0.15）；推进每只重装冲锋兵：
//   正在冲锋(chargingT>0) → 扣到 0；刚好归零则设 chargeCd=3.5 秒；不在冲锋 → chargeCd 扣 dt，<=0 则开始
//   chargingT=1.5 秒（初始 chargeCd=5 秒由 spawnEnemy 给冲锋兵）。于是每轮为 1.5 秒冲锋 + 3.5 秒冷却；
//   冲锋期间的 ×1.8 速度与免疫减速在 updateEnemies 中实现。
// ② 盗金贼：存活且 steal 的怪递减 stealT（spawn 初始 2 秒），<=0 重置 2 秒并计算
//   take=min(120, max(5, round(gold*0.02)))；仅当 take>0 且 gold>=take 时 goldSub(take)、e.stolen 累加 take、
//   飘金色“偷走 N”字；金币不足则本次不偷也不欠账；stolen 在 killEnemy 结算时原额归还（不计金币倍率）。
// ③ 精英队长光环（仅当至少有一只存活精英时）：半径 2.5×CELL 像素的圆（用平方距离比较）；对每个存活敌人 e
//   先把 f 置 1，再遍历存活精英 el（跳过 el===e 自己），若距离<=半径则 f=1.3 并 break（多只精英不叠乘）；
//   e.auraF=f（每次重算覆盖，不累积）。注意若当前没有任何存活精英，此段不进入，其他怪会保留上一轮的 auraF。
// ④ 医疗兵（逐个存活 heal 怪 h，治疗半径 hr=2×CELL）：每个 h 的常驻光环 healAuraT 递减，<=0 重置 0.6 秒并
//   标记 auraTick；爆发治疗 healT 递减，<=0 重置 3.0 秒并标记 burst；两者都没触发就跳过该 h 的扫描。
//   扫描半径内除自己外的存活友军：auraTick 且未满血者回 maxhp×0.015×(1-wxEff('healCut'))（约每 0.6 秒 1.5%，
//   瘴气天气 healCut=0.30 使两者治疗都-30%），并置 healGlow=0.35；同时记录半径内血量百分比最低者 worst（初始
//   worstPct=2，平局保留先遇到者）。若 burst 且存在 worst：未满血则爆发治疗 maxhp×0.15×(1-healCut)（封顶 maxhp）、
//   addHealBeam、飘绿色 +量、h.healFx=.7、worst.healGlow=.8；若 worst 已满血则改为给 worst.shieldBuffT=2.0 秒
//   （09-fire 中持此标记受到的伤害×0.80）、治疗光束、飘“护罩”、h.healFx=.5、worst.healGlow=.8。
// 不改 enemies 数组长度（没有 push/splice），只改移动外的技能状态、血量与视觉；治疗/护盾的数值在别处读取。
function updateMobSkills(dt){
  var n = enemies.length;
  if (n === 0) return;
  var elites = [], healers = [], i, e;
  /* 第一遍：收集光环源/治疗者，并推进冲锋计时 */
  for (i = 0; i < n; i++){
    e = enemies[i];
    if (e.hp <= 0) continue;
    if (e.aura) elites.push(e);
    if (e.heal) healers.push(e);
    /* v8.1 相位兵：每 5 秒在「免疫元素」与「免疫物理」之间切换 */
    if (e.phase){
      e.phaseT -= dt;
      if (e.phaseT <= 0){ e.phaseT = 5.0; e.phaseElem = e.phaseElem ? 0 : 1; }
    }
    if (e.charge){
      if (e.chargingT > 0){                       // 冲锋中：扣冲锋时间
        e.chargingT -= dt;
        if (e.chargingT < 0) e.chargingT = 0;
        if (e.chargingT === 0) e.chargeCd = 3.5;  // 冲锋结束 → 冷却 3.5 秒（1.5+3.5 = 每 5 秒冲锋一次）
      } else {
        e.chargeCd -= dt;
        if (e.chargeCd <= 0){ e.chargingT = 1.5; } // 每 5 秒冲锋 1.5 秒（速度 ×1.8，见 updateEnemies）
      }
    }
  }
  /* —— v8.0 盗金贼：每 2 秒偷走 2% 金币（单次 5~120），记在怪身上，击杀时连本带利吐回 —— */
  for (i = 0; i < n; i++){
    e = enemies[i];
    if (!e.steal || e.hp <= 0) continue;
    e.stealT -= dt;
    if (e.stealT <= 0){
      e.stealT = 2.0;
      var take = Math.min(120, Math.max(5, Math.round(gold * 0.02)));
      if (take > 0 && gold >= take){
        goldSub(take); e.stolen = (e.stolen || 0) + take;
        addFloat(e.x, e.y - e.r - 6, '偷走 ' + take, '#ffd24a');
      }
    }
  }
  /* 精英光环：半径 2.5 格内其他怪 +30% 速度；不叠加，只取最强的一个 */
  if (elites.length){
    var ar = CELL * 2.5, ar2 = ar * ar;
    for (i = 0; i < n; i++){
      e = enemies[i];
      if (e.hp <= 0) continue;
      var f = 1;
      for (var k = 0; k < elites.length; k++){
        var el = elites[k];
        if (el === e) continue;                   // 光环只给「其他怪」
        var ax = el.x - e.x, ay = el.y - e.y;
        if (ax * ax + ay * ay <= ar2){ f = 1.3; break; }
      }
      e.auraF = f;                                // 每帧重算，不做累乘
    }
  }
  /* 医疗兵：每 4 秒治疗半径 2 格内其他怪（各自回其最大血量的 8%） */
  if (healers.length){
    var hr = CELL * 2, hr2 = hr * hr;
    for (i = 0; i < healers.length; i++){
      var h = healers[i];
      if (h.hp <= 0) continue;
      /* ① 常驻回血光环：半径内友军持续小量回血（每 0.6 秒 1.5% 最大血）—— 肉眼可见
         ② 爆发治疗：每 3 秒给「血量百分比最低」的友军回 15%；若它满血则改套 2 秒减伤护罩 */
      h.healAuraT = (h.healAuraT || 0) - dt;
      var auraTick = false;
      if (h.healAuraT <= 0){ h.healAuraT = 0.6; auraTick = true; }
      h.healT -= dt;
      var burst = false;
      if (h.healT <= 0){ h.healT = 3.0; burst = true; }
      if (!auraTick && !burst) continue;
      var worst = null, worstPct = 2;
      for (var j = 0; j < n; j++){
        var o = enemies[j];
        if (o === h || o.hp <= 0) continue;
        var ox = o.x - h.x, oy = o.y - h.y;
        if (ox * ox + oy * oy > hr2) continue;
        if (auraTick && o.hp < o.maxhp){                       // 持续回血
          o.hp = Math.min(o.maxhp, o.hp + o.maxhp * 0.015 * (1 - wxEff('healCut')));   /* v8.3 瘴气：治疗 -30% */
          o.healGlow = 0.35;
        }
        var pct = o.hp / o.maxhp;
        if (pct < worstPct){ worstPct = pct; worst = o; }
      }
      if (burst && worst){
        if (worst.hp < worst.maxhp){                           // 爆发治疗
          var amt = worst.maxhp * 0.15 * (1 - wxEff('healCut'));   /* v8.3 瘴气：爆发治疗 -30% */
          worst.hp = Math.min(worst.maxhp, worst.hp + amt);
          addHealBeam(h.x, h.y, worst.x, worst.y);
          addFloat(worst.x, worst.y - worst.r - 8, '+' + Math.round(amt), '#8cffb4');
          h.healFx = 0.7; worst.healGlow = 0.8;
        } else {                                               // 全员满血：给最前面的友军套护罩
          worst.shieldBuffT = 2.0;
          addHealBeam(h.x, h.y, worst.x, worst.y);
          addFloat(worst.x, worst.y - worst.r - 8, '护罩', '#8cffb4');
          h.healFx = 0.5; worst.healGlow = 0.8;
        }
      }
    }
  }
}
/* 敌人主更新：倒序遍历每只怪推进移动/减速/中毒/受击等状态，走完路径扣血、死亡则结算（每帧由 stepSim 调用）*/
// @param {number} dt 本子步秒数；无返回值。副作用：推进所有敌人的状态与位移；产生飘字/粒子/音效；敌人到基地会扣
// hp/护盾、从 enemies 移除并 updateHud；生命归零调 gameOver() 后立即 return（不再处理本轮剩余怪）。
// 逐步说明（倒序遍历是后面要 splice 当前元素，从后往前不会跳过下一只）：
// ① 若 e.hp<=0 先 killEnemy(e,i) 并 continue（补刀上一轮或其它来源已致死的怪）；
// ② 状态老化：slowT>0 时减 dt，否则 slowF=1（减速只在此处归零；slowF 越小越慢）；hitFlash 递减（可到负）；
//    shieldT/healGlow/shieldBuffT 大于 0 时递减并夹到 0（出生护盾、治疗光、医疗兵护罩的剩余秒）；
//    dotT>0 时减 dt，同时 hp-=dotD*dt（持续伤害直接扣血、不经过护甲/暴击）；若因此 hp<=0 立即 killEnemy(e,i) 并 continue；
// ③ 词缀：stealth 递减 stealthT，<=0 时翻转 hidden，并重设持续（进入隐身 3 秒，现身 6 秒；初始 4.5 秒后第一次隐身）；
//    regen 每秒回复 maxhp×0.015×dt（连续回血，封顶 maxhp）；其他词缀在别处处理（tough/thorn 在 09 hitEnemy，
//    boom 在 killEnemy，rage 在下面速度合成里）。
// ④ 取下一个航点 tgt=waypointPx(e.wp+1,e.pathIdx||0)。若 null 表示走完全程到基地：基础扣血 baseDmg=e.bomb?2:1；
//    先由 BUFFS.shieldHP 护盾按 min(护盾,baseDmg) 吸收并飘蓝字；剩余 >0 才扣 hp、flashHurt()、SFX.hurt()，
//    若剩余 >1 再飘橙字；splice(i,1) 移出数组、updateHud()；若 hp<=0 调 gameOver() 并 return；否则 continue。
//    注意这里不经过 killEnemy，所以漏到基地不触发击杀金币/连杀/分裂/死亡爆炸等。
// ⑤ 移动：dx/dy 指向 tgt，dist=hypot；速度倍率 spdF=(e.auraF||1)，若 affix 为 rage 且 hp<50% 最大血则 ×1.6，
//    若 chargingT>0 则 ×1.8，e.sprinting 标记（bomb 且路程完成比 done/totalPath>0.7）时 ×2.2；
//    本步位移 step=e.speed × (chargingT>0 ? 1 : e.slowF) × spdF × dt——冲锋期间把减速乘数当 1（免疫减速），
//    但精英光环/狂暴/冲刺仍可影响速度；到达或超过剩余距离(dist<=step)就对齐拐点、done+=dist、wp++；
//    否则 done+=step、按单位向量前进 step 并设置朝向 dir=atan2(dy,dx)。不在本函数攻击或触发音效（除基地受击）。
function updateEnemies(dt){
  for (var i = enemies.length - 1; i >= 0; i--){
    var e = enemies[i];
    if (e.hp <= 0){ killEnemy(e, i); continue; }
    if (e.slowT > 0) e.slowT -= dt; else e.slowF = 1;
    if (e.hitFlash > 0) e.hitFlash -= dt;
    if (e.shieldT > 0){ e.shieldT -= dt; if (e.shieldT < 0) e.shieldT = 0; }
    if (e.healGlow > 0){ e.healGlow -= dt; if (e.healGlow < 0) e.healGlow = 0; }
    if (e.shieldBuffT > 0){ e.shieldBuffT -= dt; if (e.shieldBuffT < 0) e.shieldBuffT = 0; }
    if (e.dotT > 0){ e.dotT -= dt; e.hp -= e.dotD * dt; if (e.hp <= 0){ killEnemy(e, i); continue; } }
    /* —— v8.8 词缀：隐匿（周期性隐身）/ 自愈（每秒回血）—— */
    if (e.aff){
      if (e.aff.key === 'stealth'){
        e.stealthT -= dt;
        if (e.stealthT <= 0){ e.hidden = !e.hidden; e.stealthT = e.hidden ? 3.0 : 6.0; }
      } else if (e.aff.key === 'regen'){
        e.hp = Math.min(e.maxhp, e.hp + e.maxhp * 0.015 * dt);
      }
    }
    var tgt = waypointPx(e.wp + 1, e.pathIdx || 0);       /* v8.10：沿自己那条入口前进 */
    if (!tgt){
      var baseDmg = e.bomb ? 2 : 1;                // v5.5 自爆兵：突破防线扣 2 点基地血量
      var _sh = BUFFS.shieldHP || 0;
      if (_sh > 0){                                // v7.5 护盾先抵挡（可部分抵挡）
        var _used = Math.min(_sh, baseDmg);
        BUFFS.shieldHP = _sh - _used;
        baseDmg -= _used;
        addFloat(e.x, e.y, '护盾 -' + _used + (BUFFS.shieldHP > 0 ? '（剩 ' + BUFFS.shieldHP + '）' : ''), '#8fe4ff');
      }
      if (baseDmg > 0){
        hp -= baseDmg; flashHurt(); SFX.hurt();
        if (baseDmg > 1) addFloat(e.x, e.y, '-' + baseDmg, '#ff6a3a');
      }
      enemies.splice(i, 1); updateHud();
      if (hp <= 0){ gameOver(); return; }
      continue;
    }
    var dx = tgt.x - e.x, dy = tgt.y - e.y;
    var dist = Math.hypot(dx, dy);
    /* v5.5 速度合成：基础 × 精英光环 × 冲锋/冲刺；冲锋期间免疫减速（slowF 不参与） */
    var spdF = e.auraF || 1;
    if (e.aff && e.aff.key === 'rage' && e.hp < e.maxhp * 0.5) spdF *= 1.6;   /* v8.8 狂暴：半血后提速 */
    if (e.chargingT > 0) spdF *= 1.8;
    e.sprinting = !!(e.bomb && (e.done || 0) / (e.totalPath || 1) > 0.7);   // 自爆兵：70% 路程后冲刺
    if (e.sprinting) spdF *= 2.2;
    var step = e.speed * (e.chargingT > 0 ? 1 : e.slowF) * spdF * dt;
    if (dist <= step){ e.done = (e.done || 0) + dist; e.x = tgt.x; e.y = tgt.y; e.wp++; }
    else { e.done = (e.done || 0) + step; e.x += dx / dist * step; e.y += dy / dist * step; e.dir = Math.atan2(dy, dx); }
  }
}
/* 击杀结算：加金币、计数连杀、播死亡特效与音效、处理分裂/死亡爆炸等词缀，并把该怪从数组移除 */
// @param {object} e 死亡敌人对象；@param {number} idx 它在 enemies 数组中的下标（必须等于实际位置，最后 splice(idx,1)）。
// 无返回值；副作用（按执行顺序，改顺序会影响结算互相作用）：
// ① 词缀 boom 死亡爆炸：以 e 为圆心、半径 1.2×CELL，遍历所有塔（含辅助塔），塔中心距离<=半径的塔
//    stunT=max(原值||0, 2.0) 秒（不会缩短已有更久眩晕），统计座数 n2；放橙色环/burst18/漂“n 座塔被眩晕”（有命中才飘），
//    shakeT=max(shakeT,0.2)。眩晕使塔停火但冷却照走（09 statAt / updateTowers）。
// ② 瘟疫套装传播：若已激活 setOn('poison') 且 e 当前仍在中毒状态（dotT>0 且 dotD>0，不要求死因是毒），
//    对 1.5 格内除自己外的存活敌人调用 applyDotTo(qe,e.dotD,max(1.5,e.dotT))（毒伤取更强、时长至少1.5秒），
//    并放绿色环。传播到的怪可能在后续 updateEnemies 的持续伤害里死；不会立即递归链表结算。
// ③ 金币与连杀：g2=round(e.gold×BUFFS.gold×(e.dblGold?2:1)×(PACT.gold||1))+(e.stolen||0)（盗金贼的赃款是平加、
//    不乘收益倍率；精英 dblGold 基础双倍）；goldAdd(g2) 同时更新双账本；kills++（本局计数，成就 slayer 读）；
//    连杀：记录 comboPrevTier=comboTier(comboCount) → comboCount++、comboT=2.2 秒（16-loop 到期清连杀）→
//    comboNowTier；若换档或刚好 3 连，播 comboTierSfx(comboNowTier)。之后漂金色 +g2、burst（boss 28 粒否则 12）、
//    coinFly.push({x,y,t:0,g:g2}) 金币飞行、SFX.coin()、shakeT（boss .4 否则 .12）；pitch 只计算未使用（历史残留）；
//    enemyDie(e.type,comboCount,e.x) 按怪种/左右声道播音；连杀到达 5/10/20 或每 25 的倍数时设 comboTxt='连杀 ×N'、
//    comboT=COMBO_T_MAX、屏幕上方 addFloat(comboColor(...)) 并 SFX.combo(N)（普通击杀到 5 连前的伤害连杀加成实时生效）。
// ④ 分裂：e.split 为真时向 pendingSpawn 入队 {type:'spawn2',x:e.x,y:e.y,wp:e.wp,n:2,pi:e.pathIdx||0}（继承入口/进度，
//    由安全点 flush 实际生成，绝不在遍历中直接 push），并飘紫“分裂！”+burst8。
// ⑤ 最后 enemies.splice(idx,1)、updateHud()。本函数不调用 gameOver()（漏怪才扣基地血）；重复调用需保证 idx 有效。
function killEnemy(e, idx){
  /* v8.8 词缀「死亡爆炸」：原地炸开，1.2 格内的塔被眩晕 2 秒 */
  if (e.aff && e.aff.key === 'boom'){
    var br = CELL * 1.2, n2 = 0;
    for (var bi = 0; bi < towers.length; bi++){
      var bt = towers[bi];
      var bdx = cx(bt.c) - e.x, bdy = cy(bt.r) - e.y;
      if (bdx * bdx + bdy * bdy <= br * br){ bt.stunT = Math.max(bt.stunT || 0, 2.0); n2++; }
    }
    addRing(e.x, e.y, '#ffb04a', br, 0.55);
    burst(e.x, e.y, '#ffb04a', 18);
    if (n2) addFloat(e.x, e.y - e.r - 16, n2 + ' 座塔被眩晕', '#ffb04a');
    shakeT = Math.max(shakeT, 0.2);
  }
  /* v8.6 瘟疫套装：中毒而死的敌人，把毒传播给 1.5 格内的其他敌人 */
  if (setOn('poison') && e.dotT > 0 && e.dotD > 0){
    for (var qi = 0; qi < enemies.length; qi++){
      var qe = enemies[qi];
      if (qe === e || qe.hp <= 0) continue;
      if (inCells(qe, e, 1.5)) applyDotTo(qe, e.dotD, Math.max(1.5, e.dotT));
    }
    addRing(e.x, e.y, '#4fe060', CELL * 1.5, 0.5);
  }
  /* v5.5：精英队长掉落双倍金币 */
  var g2 = Math.round(e.gold * BUFFS.gold * (e.dblGold ? 2 : 1) * (PACT.gold || 1)) + (e.stolen || 0);   /* v8.0：契约金币倍率 + 盗金贼连本带利吐回 */
  goldAdd(g2); kills++;
  var comboPrevTier = comboTier(comboCount);
  comboCount++; comboT = 2.2;
  var comboNowTier = comboTier(comboCount);
  /* 档位切换（3 连首次出现 / 5 / 10 / 20 / 40）：播该档专属音效，与 SFX.kill / SFX.combo 叠加 */
  if (comboNowTier !== comboPrevTier || comboCount === 3) comboTierSfx(comboNowTier);
  addFloat(e.x, e.y, '+' + g2, '#ffd76a');
  burst(e.x, e.y, e.color, e.boss ? 28 : 12);
  coinFly.push({ x: e.x, y: e.y, t: 0, g: g2 });
  SFX.coin();
  shakeT = e.boss ? 0.4 : 0.12;
  var pitch = 700 + Math.min(comboCount, 20) * 45;
  enemyDie(e.type, comboCount, e.x);   // 按怪种发声 + 左右定位
  if (comboCount === 5 || comboCount === 10 || comboCount === 20 || comboCount % 25 === 0){
    comboTxt = '连杀 ×' + comboCount; comboT = COMBO_T_MAX;
    addFloat(W/2, H*0.3, comboTxt, comboColor(comboCount));   // 飘字行为保留，颜色跟随连杀档位
    SFX.combo(comboCount);                                    // 原音效保留（切档音效另行叠加）
  }
  /* v5.5 分裂虫：死亡时分裂 2 只幼体。只入队到 pendingSpawn，由主循环安全点
     （flushPendingSpawn）真正 push 进 enemies —— 严禁在遍历 enemies 时直接 push */
  if (e.split){
    pendingSpawn.push({ type: 'spawn2', x: e.x, y: e.y, wp: e.wp, n: 2, pi: e.pathIdx || 0 });   /* v8.26：带上分裂虫所在入口 */
    addFloat(e.x, e.y - e.r - 10, '分裂！', '#c98cff');
    burst(e.x, e.y, '#c98cff', 8);
  }
  enemies.splice(idx, 1); updateHud();
}

