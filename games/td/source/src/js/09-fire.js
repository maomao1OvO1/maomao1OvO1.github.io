/* ══════════════════════════════════════════════════════════════════════════
 * 09-fire.js —— 塔开火：选目标、伤害结算、共鸣触发
 *
 * 来源：game.html 第 3582-3778 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 *
 * 【用途】战斗结算中心：updateTowers() 每子步让攻击塔索敌/转向/按冷却开火并处理链弹；
 *         inCells() 圆形格距判定；applyDotTo()/applySlowTo() 只写持续状态（真正按 dt 扣血/减速在 08 的
 *         updateEnemies）；addRing() 命中圈特效池入口；hitEnemy() 计算一次命中的所有乘区与状态（护甲穿透、
 *         破甲/对甲增伤、连杀、暴击、高价值/BOSS 增伤、出生护盾、硬化/反伤/壁垒/相位、减速、毒、燃爆、
 *         范围上毒/减速、溅射与组合附加状态）并扣血、飘字、光束/音效、必要时调用 killEnemy()。
 * 【加载顺序 / 被谁调用】第 9 个加载（在 08-boss.js 之后、10-waves.js 之前）。16-loop.js 的 stepSim() 在
 *         running 为真时调 updateTowers(d)；hitEnemy 只由 updateTowers（主目标与链弹）调用；inCells/applyDotTo
 *         被 08-boss.js 的 killEnemy（毒套装传播）、09 内部调用；applySlowTo/addRing 被本文件调用；addRing 的 rings
 *         数组由 11-fx.js 声明、12-draw.js 绘制、16-loop.js 老化。08 的 killEnemy/updateEnemies 处理死亡与状态推进。
 * 【依赖】ELEMS、towers、enemies、BUFFS、comboCount、towerStat/elemAt/twOf/sysRangeMul/sysCtrlMul（06/04/09）、
 *         towerDist、setOn、wxEff、CELL/cx/cy、addFloat/addBeam/burst/addRing、SFX、killEnemy（08）、rings（11-fx）；
 *         不直接访问 DOM/canvas 上下文（表现由全局 SFX/绘制函数负责）；无 localStorage 访问。
 * 【主要流程】updateTowers：沉默/辅助跳过 → 取最终属性 → 射程内选优先目标 → 转向/冷却门控 → 主目标 hitEnemy →
 *         链弹依次 hitEnemy；hitEnemy：护甲/增伤/暴击等算一次 dmg → 扣主目标血并出字/线 → 计算减速/上毒 →
 *         范围上毒/减速 → 溅射 → 音效与主目标死亡结算。
 * 【修改注意点】伤害公式、概率、半径与状态时长全部直接影响平衡，改动须同步 games/td/docs/manual.md 并重跑
 *         `test/`；改完重新构建 `node src/build.js`（测试读 `game.html`）。只改源码，不要直接编辑 game.html，
 *         也不要碰外部音频。注意 09-fire.js 的 `var def2` 在函数后部才赋值：此前减速/上毒的读取因 var 提升
 *         实际得到 undefined 而回退 def 基础值（详见 hitEnemy 注释），这是现状；改顺序前先看说明与测试。
 *         【2026-12-27 注】上面这条「def2 在函数后部才赋值」的注意事项描述的是历史版本；现行 hitEnemy()
 *         已在函数开头执行 `var def2 = elemAt(t.elem, t.lv) || def;`（根因修复），减速时长/减速范围/
 *         中毒范围现在都会读取含等级成长与专属强化的 def2。改动前请以 hitEnemy 开头处的注释为准。
 * ══════════════════════════════════════════════════════════════════════════ */

/* ================= 塔开火 ================= */
// 更新所有塔的开火：@param {number} dt 本子步秒数；无返回值。副作用：递减 silencedT/cd，改塔的朝向 ang 与开火闪光
// flash，触发 hitEnemy（敌人掉血/状态/特效/音效/死亡结算）与链弹。
// 逐塔流程（towers 顺序遍历）：
// ① def=ELEMS[t.elem]；若 silencedT>0：先减 dt 并下限 0，但仍 t.cd-=dt，然后 continue（沉默=停火不停冷却，
//    所以解除沉默时可能已冷却完毕可立即开火）；def.aura 或无 dmg（辅助塔/0伤）直接 continue 不参战；
// ② st=towerStat(t) 取当前最终属性（dmg/range/rate；含眩晕/过载/天气/光环/词缀等）；t.cd-=dt；
// ③ 索敌：best 普通目标、vip 高价值目标分别记录。遍历 enemies，跳过 hidden（隐匿词缀隐身不可锁定）与
//    towerDist(t,e)>st.range 的射程外目标；prog=(e.done||0)*1e6 - e.hp。done 越大=离基地越近（首要危险），
//    乘 1e6 保证主导排序；同进度时 -e.hp 让血少者优先（补刀）；e.markT>0 被技能“标记”的怪再加 1e12 绝对权重
//    （标记集火）。若 def.highValue（狙击类），把 e.heal（医疗兵）/e.aura（精英队长）/e.boss 的怪放进 vip 桶
//    按同样 prog 取大者，其余进普通桶；最后若 def.highValue 且 vip 非空，则强制 best=vip（高价值优先于普通
//    目标；这也意味着狙击面对标记普通怪时会优先选未标记的高价值目标，因为最终只看 vip 桶）。同分用严格 > 保留
//    先遍历到的怪。选中后即使冷却未好也会先更新朝向 ang=atan2(best.y-cy(r),best.x-cx(c))，方便视觉跟随；
// ④ 无 best 或 t.cd>0 返回（continue）。开火：t.cd=st.rate（攻速越快 rate 越小，下次再等这么久；眩晕时 1e9）；
//    t.flash=.1 秒炮口闪光；Math.random()<0.35 时 towerShot(elem, cx(c))（按塔种音色+横向定位，概率发声避免
//    高频塔每发都响）；主目标 hitEnemy(t,best,st,def)；主目标被这一发击杀会从 enemies splice，下面用
//    `!best.dead && enemies.indexOf(best)>=0` 确认它还在场上（best.dead 目前未使用，真正兜底是 indexOf）；
// ⑤ 链弹（def.chain）：chD=elemAt(t.elem,t.lv)||def 取含等级/专属/天气/套装的连锁数；extra=0，jumpK=chD.chainK||0.85；
//    按 enemies 数组顺序扫描，直到命中数 extra 达到 chD.chain-1（chain 含主目标）；跳过主目标和 hp<=0 的怪；
//    与主目标 best 的像素距离严格小于 CELL*1.9（注意不是到上一跳，而是全以主目标为圆心）就 hitEnemy(t,e2,
//    {dmg:st.dmg*jumpK},def,true)：以降低后的基础伤害再走一遍完整命中公式，isChain=true 只是不重复画主光束；
//    每跳 extra++，且 jumpK 再乘 `(def.chainK||0.85)`（后续跳用的是基础定义衰减，不是 chD.chainK，套装/卡改
//    chainK 时先核对这处）。主目标已死/不在场或没有额外目标则链弹结束。
function updateTowers(dt){
  for (var i = 0; i < towers.length; i++){
    var t = towers[i], def = ELEMS[t.elem];
    /* BOSS 沉默：停火，但冷却继续走完（沉默结束即可立即开火，手感更顺） */
    if (t.silencedT > 0){
      t.silencedT -= dt;
      if (t.silencedT < 0) t.silencedT = 0;
      t.cd -= dt;
      continue;
    }
    if (def.aura || !def.dmg) continue;
    var st = towerStat(t);
    t.cd -= dt;
    var best = null, bestProg = -1e9;
    var vip = null, vipProg = -1e9;     // TOWERS_V6_PATCH：高价值目标（医疗兵/精英队长/BOSS）单独一档
    for (var j = 0; j < enemies.length; j++){
      var e = enemies[j];
      if (e.hidden) continue;                       /* v8.8 隐匿词缀：隐身期间无法被锁定 */
      if (towerDist(t, e) > st.range) continue;
      /* 索敌优先级：
         ① 先打「离基地最近」的（累计已走路程 done 越大 = 离终点越近，漏掉最危险）
         ② 路程相同时打「血量最低」的（补刀优先，防止残血怪溜过去）
         done 乘 1e6 保证路程差严格压过血量差（血量最多约 1200）
         ③ TOWERS_V6_PATCH：带 highValue 的塔（狙击）把「医疗兵 / 精英队长 / BOSS」单独排一档，
            档内仍按 ①② 排序；只要射程内有高价值目标，就一定先打它 */
      /* ===== 主存档对象（localStorage 键 td_prog）=====
   unlocked 已解锁到第几关（从 1 数）· best 各关最高到达波次 · stars 各关星级 ·
   ach 已解锁成就 · daily 最近完成每日挑战的种子 · tutorialDone 是否完成教学 */
      var prog = (e.done || 0) * 1e6 - e.hp;
      if (e.markT > 0) prog += 1e12;      /* v8.5：被「标记」的敌人绝对优先（所有塔集火） */
      if (def.highValue && (e.heal || e.aura || e.boss)){
        if (prog > vipProg){ vipProg = prog; vip = e; }
      } else if (prog > bestProg){ bestProg = prog; best = e; }
    }
    if (def.highValue && vip) best = vip;
    if (best) t.ang = Math.atan2(best.y - cy(t.r), best.x - cx(t.c));
    if (!best || t.cd > 0) continue;
    t.cd = st.rate;
    t.flash = 0.1;
    if (Math.random() < 0.35) towerShot(t.elem, cx(t.c));   // 按塔种发声 + 左右定位
    hitEnemy(t, best, st, def);
    if (def.chain && !best.dead && enemies.indexOf(best) >= 0){
      /* TOWERS_V6_PATCH：链弹 5 跳，每跳伤害 ×chainK(0.85)；跳跃半径放宽到 1.9 格 */
      var chD = elemAt(t.elem, t.lv) || def;                  // v7.3：链弹数随等级提升
      var extra = 0, jumpK = chD.chainK || 0.85;
      for (var k = 0; k < enemies.length && extra < chD.chain - 1; k++){
        var e2 = enemies[k];
        if (e2 === best || e2.hp <= 0) continue;
        if (Math.hypot(e2.x - best.x, e2.y - best.y) < CELL * 1.9){
          hitEnemy(t, e2, { dmg: st.dmg * jumpK }, def, true);
          extra++; jumpK *= (def.chainK || 0.85);
        }
      }
    }
  }
}
/* ===== TOWERS_V6_PATCH：溅射 / 范围状态小工具 =====
   ① rings 是「命中圈」特效池：每发子弹只 push 一个对象、随 life 递减，绝不每帧新建；
   ② applyDotTo / applySlowTo 只写状态字段，真正的结算在 updateEnemies 里按 dt 推进
      （dotT / slowT 都是 dt 通道，倍速子步 stepSim 被多次调用也完全安全）；
   ③ 上毒只加强不削弱：普通毒不会把「腐蚀 ×1.8」或更长的毒覆盖掉。 */
// 判断两对象中心像素距离是否在 cells 格半径内：@param {object} a 含 x/y 的对象（塔/怪均可）；@param {object} b 同；
// @param {number} cells 半径（格，可小数）；@returns {boolean} 平方距离 <= (CELL*cells)² 为真（含边界）。纯计算无副作用，
// 用平方比较省掉每发 Math.hypot 的开销；依赖 layout 后 CELL>0，单位/半径由调用方决定。
function inCells(a, b, cells){
  var dx = a.x - b.x, dy = a.y - b.y;
  return dx * dx + dy * dy <= CELL * cells * CELL * cells;   // 平方比较，省掉每发的 Math.hypot
}
/* 给敌人挂持续伤害（中毒/灼烧）：取更强的那个 dps 并延长持续时间 */
// @param {object} e 敌人；@param {number} dps 每秒伤害（点/秒）；@param {number} dur 持续秒数。
// 无返回值；守卫：缺对象/已死(hp<=0)/dps<=0 不处理。副作用：若旧毒仍生效(dotT>0)取 e.dotD 与原值的较大者，
// 否则只看新 dps（旧毒已过期不再借用其数值）；e.dotT 取旧值与 dur 的较大者（只延长不缩短）。不立即扣血，
// 实际由 08 updateEnemies 按 `hp -= dotD*dt` 结算；因此结果只强不弱。副作用直接改 e.dotD/e.dotT。
function applyDotTo(e, dps, dur){
  if (!e || e.hp <= 0 || !(dps > 0)) return;
  e.dotD = Math.max((e.dotT > 0 ? (e.dotD || 0) : 0), dps);
  e.dotT = Math.max(e.dotT || 0, dur);
}
/* 给敌人挂减速：取更强的减速倍率并延长持续时间；免疫减速的怪（护盾怪）直接跳过 */
// @param {object} e 敌人；@param {number} mul 速度保留倍率（0.5=降到50%速度，越小越慢，常态 1）；@param {number} dur 秒。
// 无返回值；守卫：空对象/已死/immuneSlow 直接返回（免疫减速；注意技能“冻结”绕过此接口直接写字段）。
// 副作用：e.slowF=min(旧 slowF||1, mul)（取更强/更慢的倍率），e.slowT=max(旧||0,dur)（只延长不缩短）；
// 不立即改位置，updateEnemies 移动时用 e.slowF 乘速度且到 slowT 归零后恢复 1。新减速较弱时依旧可能因更长而续时。
function applySlowTo(e, mul, dur){
  if (!e || e.hp <= 0 || e.immuneSlow) return;   // 免疫减速的怪（护盾怪）直接跳过
  e.slowF = Math.min(e.slowF || 1, mul);
  e.slowT = Math.max(e.slowT || 0, dur);
}
/* 添加一个扩散光圈特效（有数量硬上限，防止怪海时特效池膨胀）*/
// @param {number} x/y 圆心逻辑像素；@param {string} color CSS 颜色；@param {number} rad 半径像素；@param {number} life 秒。
// 无返回值；副作用：rings.length>60 时直接 return 不再新增（实际最多存 61 个，之后拒收），否则向 11-fx 的 rings
// push {x,y,color,rad,life,max:life}。rings 由 16-loop 按 dt 递减并在 <=0 时移除，12-draw 画扩散圈；纯表现，不影响伤害。
function addRing(x, y, color, rad, life){
  if (rings.length > 60) return;                  // 极端怪海下的硬上限，防特效池膨胀
  rings.push({ x:x, y:y, color:color, rad:rad, life:life, max:life });
}
/* 核心伤害结算：处理护甲穿透、暴击、溅射、链弹、中毒、减速、闪避、护盾与各类词条加成，扣血并飘字。炮塔每次命中都走这里 */
/* @param {object} t 攻击塔对象（用 elem/res/affix/t.spec 等）；@param {object} e 受击敌人；@param {{dmg:number}} st 本次
 *        命中用的基础属性，至少含 dmg（主目标来自 towerStat；链弹传 {dmg:st.dmg*jumpK}）；@param {object} def ELEMS[t.elem]
 *        的原始塔定义（不是升级后的 def2）；@param {*} isChain 链弹的后续跳为真（只影响不重复画主光束）。无返回值。
 * 副作用：扣 e.hp/置 hitFlash、施加或刷新减速/毒、范围伤害与状态、飘字/光束/命中圈/粒子/音效；若主目标 hp<=0 调
 *        killEnemy(e,enemies.indexOf(e))（会移除并结算金币/连杀/分裂等）。改公式前先对照 manual.md 与测试。
 *
 * 一、主伤害（按代码先后相乘，改顺序会改结果）：
 *   1) 护甲：res=t.res||null，tw=twOf(t.elem)，af=t.affix||null；pierceAll=min(1, BUFFS.pierceAdd + af.pierce)
 *      （全局穿甲+随机词条“穿透”，封顶1=完全无视）；armor= res.pierceFull ? 1 : 1-(e.armor||0)*(1-pierceAll)
 *      （pierceFull 来自电磁炮/破甲弹等共鸣，完全跳过护甲；否则按剩余护甲比例减伤）；
 *      breakMul=res.armorBreak 且目标有护甲>0 时为 res.armorBreak，否则1（熔铁/破甲弹等对甲乘区）；
 *      antiK= def.antiArmor + tw.antiArmor + (t.elem==='phys'? wxEff('physAntiArmor'):0) + (phys 且破军套装?0.30:0)，
 *      antiMul=(antiK && e.armor>0) ? 1+antiK :1（物理塔对带甲目标加伤；def.antiArmor 取基础值，其他加算在 tw/天气/套装）；
 *      comboMul=1+min(comboCount,40)×0.02×(1+BUFFS.combo)（连杀最多按40只计，每只 +2% 且连杀引擎卡放大整段加成）；
 *      wxCrit=物理塔的雷暴 +0.10；setCrit=永冻套装且 e.slowT>0 的 +0.20；暴击率 crit 概率=BUFFS.crit+res.critAdd+
 *      tw.crit+af.crit+wxCrit+setCrit，Math.random()<该值即暴击（不做 0~1 钳制，>=1 必暴）；critMul=暴击时
 *      狙击套装 3.2 否则 2.5；hvMul= 目标为 heal/aura/boss 且 tw.hv>0 时 1+tw.hv；bossMul= e.boss 时
 *      1+BUFFS.bossDmg+tw.boss+af.boss 否则1（BOSS 猎手卡/猎王词条等）；
 *      dmg=st.dmg × armor × breakMul × antiMul × comboMul × hvMul × (暴击?critMul:1) × bossMul。
 *   2) 目标减伤：e.shieldT>0（出生护盾，boss 1.5s/其他3s）→ ×0.15；e.shieldBuffT>0（医疗兵满血护罩）→ ×0.80；
 *      e.aff.key==='tough' 且 Math.random()<0.25 → ×0.40（硬化词缀：25%概率只吃40%，每次命中独立掷）；
 *      e.aff.key==='thorn' 且 t.stunT 已定义且<=0 → t.stunT=0.35（反伤：攻击塔短暂卡顿；已有眩晕不刷新）；
 *      e.absorb（壁垒兵）且 dmg > e.maxhp×0.25 → ×0.35（按减伤前这一击的 dmg 判断，高额单发减免65%）；
 *      e.phase：塔元素仅 fire/ice/thunder/poison 算 isElemTower，仅 phys/sniper/mortar 算 isPhysTower；
 *      phaseElem===0 免疫元素、1 免疫物理，命中对应相位时 ×0.15（即减伤85%）。机枪/辅助不在两个列表内不受此分支。
 *   3) 扣血与反馈：e.hp-=dmg；e.hitFlash=0.12；addFloat 显示 Math.round(dmg)（暴击前加“暴击 ”并用金色，否则 def.color）；
 *      非链弹时 addBeam 从塔中心(cx/cy)到敌人。此阶段后主目标若已 hp<=0 也先不立即结算，等函数末尾。
 *
 * 二、减速与持续伤害（主目标，并可能范围扩散）：
 *   def2 现在在函数开头由 elemAt(t.elem,t.lv) 取得（修复：原先声明在其后，var 提升使此前读取恒为 undefined）。
 *   减速时长 slowT、减速范围 slowR、中毒范围 dotR 都从 def2 读取，含等级成长与 elemAt 负责的专属强化字段；
 *   毒伤本体 dot 仍读原始 def 并显式乘等级成长，不与 def2.dot 重复计算。
 *   减速：resoSlowK=res.slowMul||1（超导/霜毒等减速慢化倍率）；ctrlK=sysCtrlMul(t.elem)；仅 def.slow 有基础减速值时，
 *       slowV=max(0.10, def.slow / resoSlowK / ctrlK / (1+tw.slowK) / (1+wxEff('iceSlow')))：多个更强减速来源作
 *       除数，越小越慢；下限 0.10 防止减速叠加到0/负数（最多减到原速10%）；无减速塔 slowV=1；
 *       slowS= ((def2?def2.slowT:def.slowT) × (res.freeze?1.8:1) × ctrlK × (1+BUFFS.slowAdd) + (tw.slowT||0))
 *              × (1+(af.slowT||0)) × (1+wxEff('iceSlowT'))
 *       即：基础时长×冻结/超导1.8×控场体系×绝对零度等比例加成，加专属固定秒数，再乘随机词条与天气百分比（灼热-40%、
 *       寒潮+50%）；然后 `if (def.slow && !e.immuneSlow) applySlowTo(e, slowV, slowS)`。
 *   毒：dotK=res.dotMul||1（腐蚀/瘟疫等毒乘区）；仅 def.dot 有基础毒时：
 *       dotD1= (def.dot × (1+(t.lv-1)×0.4) × dotK × (1+BUFFS.dotAdd) + (tw.dotFlat||0))
 *              × (1+(tw.dotMul||0)) × (1+(af.dot||0)) × (1+wxEff('dot'))
 *       基础毒按等级每级 +40%，再乘共鸣、毒液浓缩/腐蚀酸液等加成，加专属固定毒伤，再乘专属乘区/蚀骨词条/天气毒伤；
 *       dotT1=def.dotT × (res.dotInstant?2.0:1) + (tw.dotT||0)；def.dot 为真就 applyDotTo(e,dotD1,dotT1)；
 *       燃爆(res.dotInstant 且 def.dot)还将立即额外扣血 def.dot×def.dotT×res.dotInstant×dotK（只此公式，不含上面多数加成，
 *       无视护甲；直接扣 e.hp，后续可能在 updateEnemies 判死）。
 *   范围上毒：def2.dotR 为真时遍历除主目标外的存活敌人，inCells(de,e,def2.dotR) 者同样 applyDotTo
 *       (de,dotD1,dotT1)（共享同一套毒强/时长）；addRing 绿色圈半径 CELL×def2.dotR、寿命0.5s；
 *       def2.dotR 含等级 upDotR（每级 +0.08 格）与专属 dotR，范围升级现已生效。
 *   范围减速：slowRUse=def.slowR ? def2.slowR : 0（基础+等级 upSlowR 每级 +0.06 格+专属 tw.slowR）；
 *       为真时遍历除主目标外存活敌人，inCells(se,e,slowRUse) 者 applySlowTo(se,slowV,slowS)，addRing 蓝色圈
 *       CELL×slowRUse、0.45s。
 *
 * 三、溅射（继续使用函数开头按等级/专属取好的 def2）：
 *   setSpR/setSpK 默认1；火塔激活烈焰套装 setSpR=1.3；榴弹激活轰炸套装 setSpR=1.3、setSpK=1.25；
 *   spR=((def2.splashR||0) × sysRangeMul(t.elem) + (af.splashR||0)) × (1+wxEff('splash')) × setSpR：
 *       基础溅射范围(格)×群体体系射程倍率 + 随机词条“扩散”的格数，再乘灼热天气/套装；spK=(def2.splashK||0)×
 *       (1+BUFFS.splashDmg)×setSpK（伤害比例×连锁爆破等增伤×套装）。
 *   若 res.splash（热震等共鸣）：把 spR 至少抬到1.5格（`if(1.5>spR)spR=1.5`），把 spK 抬到 min(res.splash) 与
 *       现有系数的较大者（如热震=1.0，按满额主伤害比例）；只增不减，与基础溅射共存。
 *   最终 spR>0 时才执行：spR 再乘 BUFFS.splash（扩散弹头等半径倍率，缺省1）；遍历 enemies，跳过主目标与 hp<=0，
 *       对 inCells(so,e,spR) 的每个其他敌人直接 `so.hp-=dmg×spK`、hitFlash=0.1（不再调用 hitEnemy：不重复暴击/护甲/
 *       出生护盾等，只按已经算出的主伤害乘溅射系数）；若 res.splashBurn 给 so 上持续伤害 res.splashBurn、3秒；
 *       res.splashDot 上持续伤害 res.splashDot、3秒；res.splashSlow 给 so 减速倍率 res.splashSlow、1.6秒；
 *       这些范围状态全部 via applyDotTo/applySlowTo（dt通道）。放一个 def.color 的命中圈（半径 CELL×spR、0.45s），
 *       若 res.splash 为真再 burst 8 粒橙色焰花。溅射杀死的小怪不在本函数立即结算，留给下一次 updateEnemies 倒序遍历处理。
 * 四、收尾：if (crit) SFX.crit() else SFX.hit()（链弹每跳也会走这里播命中音）；若主目标 e.hp<=0 调
 *       killEnemy(e, enemies.indexOf(e))；无返回值。被链弹调用的二次目标同样按这里的全公式结算。
 */
function hitEnemy(t, e, st, def, isChain){
  /* 根因修复：def2 原先在本函数靠后才用 var 赋值；var 声明提升后，前面读取 def2 恒为 undefined，
   * 于是减速时长/减速范围/中毒范围一直回退到未升级的原始 def（冰塔升到 Lv6 减速时长也不涨、范围不扩，
   * 毒塔 dotR 也不随等级变宽）。这里在函数开头一次取好含等级成长（以及对应专属强化）的 def2。
   * 注意：下面的毒伤本体仍读 def.dot 并显式乘 (1+(lv-1)*0.4)，避免和 def2.dot 的等级成长重复计算。 */
  var def2 = elemAt(t.elem, t.lv) || def;
  var res = t.res || null;
  var tw = twOf(t.elem);                                   // v7.8 本塔专属强化（无则 null）
  var af = t.affix || null;                                // v8.2 本塔随机词条
  /* 电磁炮 / 电磁狙击 / 破甲弹：完全无视护甲 */
  var pierceAll = Math.min(1, (BUFFS.pierceAdd || 0) + ((af && af.pierce) || 0));   // v8.2 词条「穿透」也计入
  var armor = (res && res.pierceFull) ? 1
            : (1 - (e.armor || 0) * (1 - pierceAll));   // v7.4 穿甲弹芯：无视部分护甲
  /* 熔铁 / 破甲弹：只对「有护甲」的目标额外加伤 */
  var breakMul = (res && res.armorBreak && (e.armor || 0) > 0) ? res.armorBreak : 1;
  /* TOWERS_V6_PATCH 物理塔：antiArmor = 对有甲目标 +35%（取代原 pierce 穿甲）
     v7.8：再加上专属强化 tw.antiArmor（不改变原来 tw 为空时的数值） */
  var antiK = (def.antiArmor || 0) + ((tw && tw.antiArmor) || 0) + ((t.elem === 'phys') ? wxEff('physAntiArmor') : 0)
            + ((t.elem === 'phys' && setOn('phys')) ? 0.30 : 0);   /* v8.3 铁潮 + v8.6 破军套装 */
  var antiMul = (antiK && (e.armor || 0) > 0) ? (1 + antiK) : 1;
  var comboMul = 1 + Math.min(comboCount, 40) * 0.02 * (1 + BUFFS.combo);   // 连杀加成
  /* 碎冰：本塔暴击率 +15% ｜ v7.8：狙击/物理等专属卡可再加本塔暴击率 */
  var wxCrit = (t.elem === 'phys') ? wxEff('physCrit') : 0;   /* v8.3 雷暴：物理塔暴击 +10% */
  var setCrit = (setOn('ice') && e.slowT > 0) ? 0.20 : 0;      /* v8.6 永冻套装：被减速目标 +20% 暴击率 */
  var crit = Math.random() < (BUFFS.crit + ((res && res.critAdd) || 0) + ((tw && tw.crit) || 0) + ((af && af.crit) || 0) + wxCrit + setCrit);   // v8.2 词条「致命」
  /* v7.8 高价值目标（医疗兵 / 精英队长 / BOSS，与索敌口径一致）与 BOSS 专属加伤 */
  var hvMul = ((e.heal || e.aura || e.boss) && tw && tw.hv) ? (1 + tw.hv) : 1;
  var bossMul = e.boss ? (1 + (BUFFS.bossDmg || 0) + ((tw && tw.boss) || 0) + ((af && af.boss) || 0)) : 1;   // v8.2 词条「猎王」
  var critMul = (crit && setOn('sniper')) ? 3.2 : 2.5;    /* v8.6 狙击套装：暴击 2.5 → 3.2 倍 */
  var dmg = st.dmg * armor * breakMul * antiMul * comboMul * hvMul * (crit ? critMul : 1) * bossMul;
  if (e.shieldT > 0) dmg *= 0.15;             // 出生护盾：减伤 85%
  if (e.shieldBuffT > 0) dmg *= 0.80;         // 医疗兵护罩：减伤 20%
  /* —— v8.8 词缀：硬化（概率减伤）/ 反伤（反噬攻击塔）—— */
  if (e.aff && e.aff.key === 'tough' && Math.random() < 0.25) dmg *= 0.4;
  if (e.aff && e.aff.key === 'thorn' && t.stunT !== undefined && t.stunT <= 0){
    t.stunT = 0.35;                               /* 反噬：该塔短暂卡顿（不是永久，避免体验过差） */
  }
  /* —— v8.1 壁垒兵：单次伤害超过其血量 25% 时减免 65%（专治「露头就秒」）—— */
  if (e.absorb && dmg > e.maxhp * 0.25) dmg *= 0.35;
  /* —— v8.1 相位兵：按当前相位免疫元素或物理 —— */
  if (e.phase){
    var isElemTower = (t.elem === 'fire' || t.elem === 'ice' || t.elem === 'thunder' || t.elem === 'poison');
    var isPhysTower = (t.elem === 'phys' || t.elem === 'sniper' || t.elem === 'mortar');
    if ((e.phaseElem === 0 && isElemTower) || (e.phaseElem === 1 && isPhysTower)) dmg *= 0.15;
  }
  e.hp -= dmg; e.hitFlash = 0.12;
  addFloat(e.x, e.y - e.r - 4, (crit ? '暴击 ' : '') + Math.round(dmg), crit ? '#ffd24a' : def.color);
  if (!isChain) addBeam(cx(t.c), cy(t.r), e.x, e.y, def.color);
  /* 减速/中毒参数先算一遍：主目标与范围目标用同一套数值 */
  var resoSlowK = (res && res.slowMul) ? res.slowMul : 1;                  // 超导：减速倍率 x3
  var ctrlK = sysCtrlMul(t.elem);                             // 控场体系加成
  /* v7.8 专属强化：slowK = 减速更强（速度压得更低）、slowT = 时长直接加秒 */
  var slowV = def.slow ? Math.max(0.10, def.slow / resoSlowK / ctrlK / (1 + ((tw && tw.slowK) || 0)) / (1 + wxEff('iceSlow'))) : 1;   /* v8.3 寒潮：减速更强 */
  var slowS = (def2.slowT * (res && res.freeze ? 1.8 : 1) * ctrlK * (1 + (BUFFS.slowAdd || 0))
            + ((tw && tw.slowT) || 0)) * (1 + ((af && af.slowT) || 0)) * (1 + wxEff('iceSlowT'));   // v7.4 绝对零度 ｜ v7.8 专属 ｜ v8.2 词条 ｜ v8.3 天气
  if (def.slow && !e.immuneSlow) applySlowTo(e, slowV, slowS);
  var dotK = (res && res.dotMul) ? res.dotMul : 1;                          // 腐蚀：毒伤 ×1.8
  /* v7.8 专属强化：dotFlat = 毒伤 +X/秒（数值）、dotMul = 毒伤乘区 */
  var dotD1 = def.dot ? ( def.dot * (1 + (t.lv - 1) * 0.4) * dotK * (1 + (BUFFS.dotAdd || 0))
                         + ((tw && tw.dotFlat) || 0) ) * (1 + ((tw && tw.dotMul) || 0)) * (1 + ((af && af.dot) || 0)) * (1 + wxEff('dot')) : 0;   /* v8.3 天气毒伤 */   /* v8.2 词条「蚀骨」 */   // v7.4 毒液浓缩 / 毒伤含专属成长
  var dotT1 = def.dotT * (res && res.dotInstant ? 2.0 : 1) + ((tw && tw.dotT) || 0);
  if (def.dot) applyDotTo(e, dotD1, dotT1);
  if (res && res.dotInstant && def.dot){ e.hp -= def.dot * def.dotT * res.dotInstant * dotK; }
  /* —— TOWERS_V6_PATCH 剧毒塔 dotR：命中点 1.2 格内「所有敌人」中毒 ——
     毒伤在 updateEnemies 里直接扣血（不走护甲系数）= 无视护甲；
     范围内只 push 一个命中圈，不每帧新建对象 */
  if (def2.dotR){
    for (var di = 0; di < enemies.length; di++){
      var de = enemies[di];
      if (de === e || de.hp <= 0) continue;
      if (inCells(de, e, def2.dotR)) applyDotTo(de, dotD1, dotT1);
    }
    addRing(e.x, e.y, '#4fe060', CELL * def2.dotR, 0.5);
  }
  /* —— TOWERS_V6_PATCH 冰霜塔 slowR：命中点 1.0 格内「所有敌人」减速 ——
     根因同上：原来读 def.slowR + tw.slowR，漏掉 elemAt 按等级加的 upSlowR（每级 +0.06 格）。
     def2.slowR 已经等于 基础 slowR + 等级成长 + tw.slowR，直接用它既不漏成长也不重复加。 */
  var slowRUse = def.slowR ? def2.slowR : 0;
  if (slowRUse){
    for (var si2 = 0; si2 < enemies.length; si2++){
      var se = enemies[si2];
      if (se === e || se.hp <= 0) continue;
      if (inCells(se, e, slowRUse)) applySlowTo(se, slowV, slowS);
    }
    addRing(e.x, e.y, '#bfeaff', CELL * slowRUse, 0.45);
  }
  /* —— TOWERS_V6_PATCH 溅射统一入口 ——
     火焰/榴弹的 def.splashR 与组合「热震」的 res.splash 叠加共存：
     半径取两者较大者、倍率取两者较大者，互不覆盖；
     只有主目标之外的敌人吃溅射伤害（减血后由 updateEnemies 统一结算死亡）*/
  // def2 已在函数开头按等级取好（修 var 提升）；以下是火花/榴弹等溅射半径与系数，继续读同一份 def2。
  var setSpR = 1, setSpK = 1;
  if (t.elem === 'fire' && setOn('fire')) setSpR = 1.3;                 /* v8.6 烈焰套装 */
  if (t.elem === 'mortar' && setOn('mortar')){ setSpR = 1.3; setSpK = 1.25; }   /* v8.6 轰炸套装 */
  var spR = ((def2.splashR || 0) * sysRangeMul(t.elem) + ((af && af.splashR) || 0)) * (1 + wxEff('splash')) * setSpR,
      spK = (def2.splashK || 0) * (1 + (BUFFS.splashDmg || 0)) * setSpK;   // v7.5 连锁爆破 + v8.6 套装
  if (res && res.splash){
    if (1.5 > spR) spR = 1.5;                       // 热震：原硬编码半径 1.5 格
    if (res.splash > spK) spK = res.splash;         // 热震：溅射伤害按 100% 结算
  }
  if (spR > 0){
    spR *= (BUFFS.splash || 1);                     // 「扩散弹头」强化：溅射范围 +45%
    for (var pi2 = 0; pi2 < enemies.length; pi2++){
      var so = enemies[pi2];
      if (so === e || so.hp <= 0) continue;
      if (!inCells(so, e, spR)) continue;
      so.hp -= dmg * spK; so.hitFlash = 0.1;
      /* 燃烧弹 / 毒气弹 / 冰爆：给溅射区域内的敌人补状态（全部走 dt 通道）*/
      if (res && res.splashBurn) applyDotTo(so, res.splashBurn, 3.0);
      if (res && res.splashDot) applyDotTo(so, res.splashDot, 3.0);
      if (res && res.splashSlow) applySlowTo(so, res.splashSlow, 1.6);
    }
    addRing(e.x, e.y, def.color, CELL * spR, 0.45);
    if (res && res.splash) burst(e.x, e.y, '#ff8a3a', 8);   // 热震：保留原粒子爆发
  }
  if (crit) SFX.crit(); else SFX.hit();
  if (e.hp <= 0) killEnemy(e, enemies.indexOf(e));
}
