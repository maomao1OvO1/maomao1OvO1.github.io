/* ══════════════════════════════════════════════════════════════════════════
 * 10-waves.js —— 波次：出兵调度、天气轮换（每 3 波一换）
 *
 * 来源：game.html 第 3779-3876 行（由 _split_game.sh 拆出，代码正文逐字符未改）
 * 作用域：与外层 IIFE 内其他 JS 文件共享同一作用域，按序号顺序加载
 *
 * 【用途】波次系统：waveComp(w) 按波次生成怪群配置（类型/数量/基础间隔）；MAX_WAVE_MOBS 与 packFactor()
 *         把超过 120 只的单波压缩并把差额折算成血量补偿；startWave() 开始一波（切天气、建出怪队列、
 *         开始回血/转护盾、提示新内容/音乐等）；updateWaveInfo() 把下一波构成与天气预告写入 HUD。
 * 【加载顺序 / 被谁调用】第 10 个加载（09-fire.js 之后、11-fx.js 之前）。16-loop.js stepSim() 在波间休整
 *         倒计时<=0时 `wave++` 后调用 startWave()，每子步用 curGroup/spawnQueue/spawnTimer 消费本文件
 *         产出的队列，并读 packMul 给新怪血量乘系数；20-book.js 的开局/教学/读档等流程也调用 startWave()
 *         与 updateWaveInfo()；04-towers.js 的提示/文案需与这里的登场阈值同步。
 * 【依赖】PACT.count/PACT.bossEvery；dailyWeatherLock、WX_LOCK（调试锁）、weather/nextWeather、pickWeather()、
 *         wx()、WEATHERS、elemCache；wave、hp/MAXHP、BUFFS.regen/shieldHP、endless、WAVES_TOTAL；enemies、
 *         spawnQueue、spawnTimer、waveActive、curGroup、packMul；showTip/showBanner/updateHud/addFloat/burst、
 *         SFX/chord/bgmAdapt/waveIntroTips；ENEMIES、#wave 与 #waveInfo 两个 DOM 元素（无 canvas 访问）。
 * 【主要流程】waveComp(w) 按阈值和公式列怪 → packFactor(list) 封顶数量并返回血量补偿 → startWave() 切天气、
 *         设队列/补偿/状态并播提示与回复 → updateWaveInfo() 以 wave+1 生成预告展示。
 * 【修改注意点】数量/间隔公式、登场波次、120 上限、每 3 波天气/前 3 波平稳都是平衡参数，改动须同步
 *         04-towers.js 的 ENEMY_INTRO_WAVE/MECH_INTRO、文案与 games/td/docs/manual.md，并重跑 `test/`。
 *         改完重新构建 `node src/build.js`（测试读 `game.html`）；只改源码，不要直接编辑 game.html，也不碰外部音频。
 * ══════════════════════════════════════════════════════════════════════════ */

/* ================= 波次 ================= */
// 生成第 w 波的出怪配置：@param {number} w 波次（整数，从 1 起；无尽可很大）；@returns {Array<{type:string,n:number,gap:number}>}
// 按类型列出的组数组（顺序即出怪顺序；n 已乘 PACT.count 并四舍五入；gap 是该类型两只怪之间的基础间隔秒数，
// 16-loop 实际等待会在 gap 上乘 0.88~1.16 的随机抖动）。纯函数，只读 ENEMIES 键/PACT，无副作用；不直接生成敌人。
// 结构：late=max(0,w-6) 用于普通/快速怪后期追加；PACT.count 来自无尽契约/每日挑战的数量倍率，先作用到所有组。
function waveComp(w){
  var g = [];
  var pc = (PACT && PACT.count) || 1;                                    /* v8.0 契约：敌人数量倍率 */
  // 内部工具 add：@param {string} type 敌人类型 key；@param {number} n 基础数量（可小数）；@param {number} gap 基础间隔秒；
  // 无返回值；副作用：n=round(n*pc)，当 n>0 时向本波数组 g 追加 {type,n,gap}。n<=0 的组不入队（不会生成 0 只的怪）。
  function add(type, n, gap){ n = Math.round(n * pc); if (n > 0) g.push({ type:type, n:n, gap:gap }); }
  var late = Math.max(0, w - 6);
  // 普通怪：第1波起就有，数量随波次和 late 双线性增长（5+w+2×late），间隔从 0.84 秒随 late 收紧、最低 0.50 秒。
  // late 后期怪海的“加密”只作用于普通/快速两行；其余新怪用温和阶梯公式避免爆炸。
  add('normal', 5 + Math.floor(w * 1.00) + late * 2, Math.max(0.50, 0.84 - late * 0.035));
  // 疾行者：第2波起，数量 2+floor(0.6w)+late，间隔从 0.62 秒递减、下限 0.42 秒（高速怪用来考验减速/链式）。
  if (w >= 2) add('fast',   2 + Math.floor(w * 0.60) + late, Math.max(0.42, 0.62 - late * 0.02));
  // 装甲（第4波起，间隔1.0秒）和护盾（第6波起，间隔1.15秒）：按波次缓慢线性增长，late 只给部分增量。
  if (w >= 4) add('armor',  1 + Math.floor(w * 0.45) + Math.floor(late * 0.4), 1.00);
  if (w >= 6) add('shield', 1 + Math.floor(w * 0.38) + Math.floor(late * 0.3), 1.15);
  /* —— v5.5 新怪：所有关卡都会登场（waveComp 与关卡无关，5 关通用；最短的第 1 关 10 波全覆盖）
     登场波次：医疗兵 5 / 分裂虫 6 / 自爆兵 7 / 精英队长 8 / 重装冲锋 9
     数量用「阶梯式」温和公式（每 3-5 波 +1），且不吃 late 加密项，避免后期怪海爆炸 */
  /* 【2026-12-27 注】「5 关通用」是旧口径：现行 LEVELS 为 15 关、波数 10~38。waveComp 仍与关卡无关，
     所以第 6~15 关中波数超过上述阈值的波次同样会出现这些新怪，数量公式不变。 */
  if (w >= 5)  add('healer', 1 + Math.floor((w - 5) / 3), 1.50);
  if (w >= 6)  add('splitter', 1 + Math.floor((w - 6) / 4), 1.35);
  if (w >= 7)  add('bomber', 1 + Math.floor((w - 7) / 3), 0.95);
  if (w >= 8)  add('elite', 1 + Math.floor((w - 8) / 5), 1.60);
  if (w >= 9)  add('charger', 1 + Math.floor((w - 9) / 5), 1.60);
  // 盗金贼：第12波起每6波多1只（1+floor((w-12)/6)），基础间隔1.30秒（后期无尽可遇到多只）；v8.0 新增。
  if (w >= 12) add('thief', 1 + Math.floor((w - 12) / 6), 1.30);        /* v8.0 盗金贼：后期越来越多 */
  /* v8.1 机制轮换怪：从第 14 波起陆续登场（正式关卡只有第 5 关 18 波会碰到少量）*/
  /* 【2026-12-27 注】「只有第 5 关 18 波会碰到」只对应当时的 5 关版本；现行 15 关的波数从 10（第 1 关）
     逐关升到 38（第 15 关），第 3 关起每关波数都 ≥14，会陆续遇到相位兵（≥14 波）/壁垒兵（≥16 波）/空降兵（≥18 波）。 */
  // 机制怪阈值/公式：相位兵14波起每5波+1（间隔1.45秒）；壁垒兵16波起每5波+1（1.70秒）；空降兵18波起每6波+1（1.50秒）。
  // 这些登场波次要与 04 ENEMY_INTRO_WAVE 和 manual.md 同步；spawn2 不在这里（只能由分裂虫/分裂逻辑产生）。
  if (w >= 14) add('phase',   1 + Math.floor((w - 14) / 5), 1.45);
  if (w >= 16) add('bulwark', 1 + Math.floor((w - 16) / 5), 1.70);
  if (w >= 18) add('airdrop', 1 + Math.floor((w - 18) / 6), 1.50);
  /* v8.0：每 20 波双 BOSS（每 10 波单 BOSS 保留）；契约「悬赏」会把频率提前到每 8 波 */
  // BOSS：bossN 在每20的倍数波为2，其余为1；只有 w 能被 PACT.bossEvery（默认10，悬赏改8）整除才追加 boss 组，
  // 间隔1.7秒。注意只有同时满足 w%20===0 且 w 整除 PACT.bossEvery 的波次才同时来 2 只（悬赏把间隔改成 8 后，
  // 像第 20 波这种 20 的倍数却不整除 8 的波次不会出 BOSS，调契约时需留意这一条件耦合），
  // 所以双 BOSS 公式按 w%20===0 独立计算、仍只在能整除 bossEvery 的波出现（改契约时需一并核对）。
  var bossN = (w % 20 === 0) ? 2 : 1;
  if (w % ((PACT && PACT.bossEvery) || 10) === 0) add('boss', bossN, 1.7);
  return g;
}
/* 当前正在生成的怪群配置（waveComp 算出后交给出怪逻辑消费）*/
// curGroup 是当前正在逐只释放的组对象 {type,n(剩余只数),gap}；null 表示正在等下一组或已出完；由 16-loop 读写。
var curGroup = null;
// 单波怪物总数上限（整数 120）；超过时 packFactor() 会压缩每类数量并用血量补偿，避免后期排队过久/卡顿。
var MAX_WAVE_MOBS = 120;      // 单波怪物数量上限（超出部分转成强度，避免后期「排队磨时间」）
// 当前波的血量补偿系数（>=1），startWave() 用 packFactor(spawnQueue) 的结果写入；07 spawnEnemy() 把它乘进 hpRaw 总倍率。
var packMul = 1;              // 本波的血量补偿系数（由 waveComp 的封顶逻辑算出）
/* 把超出上限的数量按比例压缩，返回「强度补偿系数」（怪少了但更硬） */
// @param {Array<{n:number}>} list 波次组数组（会被原地修改 n！不会改 gap/type）；@returns {number} 血量补偿系数：
// 总数<=120 返回1；否则 k=120/total，每组 n=max(1,floor(n*k))（每类至少保留1只，BOSS 不会因压缩消失），
// 再求 newTotal 并返回 total/max(1,newTotal)（约等于压缩前的总/压缩后的总，>=1，乘到每只怪的血量）。
// 由于每组保留至少1只，极小数量/很多类型时 newTotal 可能略超120；用 copy 调用（updateWaveInfo）可只做预览。
function packFactor(list){
  var total = 0, i;
  for (i = 0; i < list.length; i++) total += list[i].n;
  if (total <= MAX_WAVE_MOBS) return 1;
  var k = MAX_WAVE_MOBS / total;
  var newTotal = 0;
  for (i = 0; i < list.length; i++){
    list[i].n = Math.max(1, Math.floor(list[i].n * k));   // 每类至少 1 只（BOSS 不会消失）
    newTotal += list[i].n;
  }
  return total / Math.max(1, newTotal);
}
/* 开始下一波：按波次切天气、推算本波怪物构成与强度补偿、重置连杀与出怪队列（点「开始」或上一波清完时调用）*/
// 无参数、无返回值。副作用：设天气/预告与清 elemCache、刷新 HUD/DOM #wave、建 spawnQueue 与 packMul、置
// waveActive=true/spawnTimer=0、显示横幅/波次提示/音乐、发放回复或护盾、必要时无尽里程碑音效与飘字、更新预告栏。
// 调用前全局 wave 已由调用方（16-loop：waveBreak<=0 时 wave++）递增。步骤：
// ① 天气锁优先：_wlock=dailyWeatherLock 或（全局 WX_LOCK 存在且为真时的 WX_LOCK）；有锁则 weather=_wlock（每日锁定、
//    调试固定），否则 wave<=3 固定 none（新手缓冲）；否则若 (wave-4)%3===0（第4、7、10…波）切到 nextWeather，
//    再调 pickWeather() 预取下一轮并清空 elemCache（让雷塔链弹等依赖天气的 elemAt 缓存失效），显示天气变化提示与音效。
// ② updateHud()；spawnQueue=waveComp(wave)；packMul=packFactor(spawnQueue)（原地压缩队列并得血量系数）；
//    waveActive=true、spawnTimer=0；#wave.textContent=wave；showBanner('第 N 波')；waveIntroTips(wave)；SFX.wave()。
// ③ BUFFS.regen>0 时：hp<MAXHP 则 hp=min(MAXHP,hp+regen) 并飘绿色“修复 +N”；满血则 BUFFS.shieldHP+=regen 并飘蓝字
//    “满血→护盾 +N”（保证修复卡永远有用）；随后 updateHud()。regen 由修复无人机/战地军医等卡写入。
// ④ bgmAdapt() 按波次/血量调音乐；无尽且 wave%10===0 时弹四音 chord 并飘“♾ 第 N 波”里程碑；最后 updateWaveInfo()。
// 注：不清 enemies、不重置技能冷却/连杀计数（这些各由流程负责）；“重置出怪队列”指用新 waveComp 结果覆盖 spawnQueue。
function startWave(){
  /* ===== v8.3 元素天气切换：前 3 波平稳（新手缓冲），此后每 3 波换一次，提前一波预告 ===== */
  var _wlock = dailyWeatherLock || ((typeof WX_LOCK !== 'undefined' && WX_LOCK) ? WX_LOCK : null);
  if (_wlock){ weather = _wlock; }
  else if (wave <= 3){ weather = 'none'; }
  else if ((wave - 4) % 3 === 0){
    weather = nextWeather; nextWeather = pickWeather(); elemCache = {};
    var wo = wx();
    showTip(wo.icon + ' 天气变化：' + wo.name + ' —— ' + wo.desc);
    SFX.wave();
  }
  updateHud();
  spawnQueue = waveComp(wave);
  packMul = packFactor(spawnQueue);            // 本波：数量封顶 + 血量补偿
  waveActive = true; spawnTimer = 0;
  document.getElementById('wave').textContent = wave;
  showBanner('第 ' + wave + ' 波');
  waveIntroTips(wave);        /* v9.14：新敌人 / 新机制改在这里飘一行小字（不再每关弹开局弹层） */
  SFX.wave();
  if (BUFFS.regen > 0){                                       // v7.5 满血时转成护盾（永远有用，不再"看起来没用"）
    if (hp < MAXHP){
      hp = Math.min(MAXHP, hp + BUFFS.regen);
      addFloat(W / 2, H * 0.5, '修复 +' + BUFFS.regen, '#7cf5c0');
    } else {
      BUFFS.shieldHP = (BUFFS.shieldHP || 0) + BUFFS.regen;
      addFloat(W / 2, H * 0.5, '满血 → 护盾 +' + BUFFS.regen, '#8fe4ff');
    }
    updateHud();
  }
  bgmAdapt();          // v6.6：每波开始按波次/血量调整音乐速度与音量
  if (endless && wave % 10 === 0){            // 无尽模式每 10 波：里程碑音
    chord([392, 523, 659, 784], 0.5, 0.05, 'triangle');
    addFloat(W / 2, H * 0.4, '♾ 第 ' + wave + ' 波', '#8ff0ff');
  }
  updateWaveInfo();
}
/* 下一波预告：把 waveComp(wave+1) 翻成中文名单 */
// 无参数、无返回值。副作用：只写 #waveInfo 的 textContent（若元素不存在直接返回）。逻辑：主线且 wave>=WAVES_TOTAL
// 显示“最后一波 · 坚持住！”并返回；否则 comp=waveComp(wave+1)（新数组），packFactor(comp) 只对该预览副本压缩
// 并丢弃返回值（不影响实际 packMul/本波队列），逐组用 ENEMIES[type].name（缺失则原 key）+×n 拼 parts，遇到 boss 记
// isBoss；最终文本带 BOSS 警告（若含 boss）、下一波编号（无尽无总波数；主线为 n/WAVES_TOTAL）、各怪名单；
// 若下一波编号>=4 再追加 WEATHERS[nextWeather] 的图标与天气预告（提前一波；每日锁定时以实际 nextWeather 当前值显示）。
function updateWaveInfo(){
  var box = document.getElementById('waveInfo');
  if (!box) return;
  if (!endless && wave >= WAVES_TOTAL){ box.textContent = '最后一波 · 坚持住！'; return; }
  var comp = waveComp(wave + 1), parts = [], isBoss = false;
  packFactor(comp);                            // 仅用于预告显示（在副本上算，不影响本波）
  for (var i = 0; i < comp.length; i++){
    var g = comp[i], d = ENEMIES[g.type];
    parts.push((d ? d.name : g.type) + '×' + g.n);
    if (g.type === 'boss') isBoss = true;
  }
  box.textContent = (isBoss ? '⚠️ BOSS 波 · ' : '')
    + (endless ? '下一波（第 ' + (wave + 1) + ' 波）：' : '下一波（' + (wave + 1) + '/' + WAVES_TOTAL + '）：') + parts.join(' · ')
    + ((wave + 1 >= 4) ? ('　｜　' + WEATHERS[nextWeather].icon + ' 天气预告：' + WEATHERS[nextWeather].name) : '');   /* v8.3 提前一波预告天气 */
}

