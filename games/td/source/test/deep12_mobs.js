/*
 * v5.5 新怪物专项（医疗兵 healer / 分裂虫 splitter / 自爆兵 bomber / 精英队长 elite / 重装冲锋 charger）：① spawnEnemy 生成后血量/速度符合当前波次成长公式、颜色/半径/金币与表一致、特性标记 heal/split/bomb/aura/charge 为 true；重装冲锋护甲 0.5、精英 dblGold、分裂虫 split、幼体基础血是母体 1/3、ENEMIES 全部有 name/hp/speed/gold/color/r。② 医疗兵 5 秒内治疗 1.2 格内残血怪（增幅 2%~40% 最大血之间；5.6 起爆发+光环持续），6 格外的怪与医疗兵自身不回血，初始 healT 3.0，按 4×1 秒 dt 累计仍触发一次。③ 分裂虫 hp 置 0 跑 2 帧后消失、多出 2 只幼体（约母体 1/3 血、更快 >1.5 倍、继承路径进度 done 误差 <6 格）且无遍历异常。④ 自爆兵到终点扣 2 血、普通怪 1 血；半程不冲刺、75% 进度进入冲刺且位移倍率 2.2±0.05。⑤ 精英 1.5 格内友军 auraF=1.3，范围外/精英自己不享受，移走光环源后增速前后比≈1.3±0.05，两个精英重叠仍 1.3（只取最强、不叠加）；击杀精英掉双倍金币；⑥ 重装冲锋被减速时 cd 到点起冲 1.5 秒，速度×1.8 且无视 0.2 减速（总倍率≈9），slowF 字段仍保留；10 秒左右周期冲锋至少 2 次、单次约 1.5±0.06 秒、结束后冷却 3.5±0.02。⑦ 1–4 波 waveComp 与冻结的旧公式 oldComp JSON 逐字段一致、无新怪；1..LEVELS.length 每关全部波次都出现五种新怪，5/6/7/8/9 波分别首见 healer/splitter/bomber/elite/charger；w20 总数 <w10×2.6。⑧ 第 1 关 2 倍速铺 24 塔自动选卡长跑（最多 40000 帧/7 张卡），cards≥6、实战真刷到 healer/splitter/bomber、全程无异常。
 * 运行：node test/deep12_mobs.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas；内存注入 window.__T 导出 startLevel/frame/spawnEnemy/addTower/waveComp/updateMobSkills（固定 dt 直接调怪物技能，可不走 frame）/updateEnemies、ENEMIES/LEVELS/pathLenToWp、setGold/setHp/getHP/setWave、cell() 取 CELL、getS（金币/血/波/敌塔/击杀/运行/总波数/关卡索引）与 el，不写文件。
 * 判定：ok 累计 fail，末尾用 process.exitCode=fail===0?0:1（原注释：不用 process.exit，避免管道截断未刷 stdout）。数值成长用严格 1e-6 浮点等价、冲锋/光环/冲刺用比例容差 0.05/0.3/0.06；clean(w) 开普通第 1 关、金币 0、血量 20，并把 wave 设 w 隔离测试。阶段序号重复（如 ④b/⑤b）是原脚本结构，非遗漏。
 * 改版注意：新增怪会改变波次组成与前期公式，先核真实设计再更新 oldComp/成长式/时间阈值；不要为让测试过去掉“前期不放新怪”“光环不叠加”“精英双倍金币”等断言。
 */

// v5.5 新增 5 种怪物专项验证：医疗兵 / 分裂虫 / 自爆兵 / 精英队长 / 重装冲锋
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出开局/frame/刷怪/建塔，waveComp 波次组成、updateMobSkills（按 dt 推进治疗/冲锋/冲刺/光环等怪物技能）与 updateEnemies、ENEMIES/LEVELS/pathLenToWp；setGold/setHp 写状态、getHP 读血量、setWave 改当前波、cell() 返回像素格宽 CELL、getS 快照（敌塔/金币/血量/波次/击杀/总波数/关卡索引）与 el。只改内存 code。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { startLevel: startLevel, frame: frame, spawnEnemy: spawnEnemy, addTower: addTower,\n' +
  '  waveComp: waveComp, updateMobSkills: updateMobSkills, updateEnemies: updateEnemies,\n' +
  '  ENEMIES: ENEMIES, LEVELS: LEVELS, pathLenToWp: pathLenToWp,\n' +
  '  setGold: function(v){ gold = v; }, setHp: function(v){ hp = v; }, getHP: function(){ return hp; },\n' +
  '  setWave: function(v){ wave = v; }, cell: function(){ return CELL; },\n' +
  '  getS: function(){ return { gold: gold, hp: hp, wave: wave, enemies: enemies, towers: towers,\n' +
  '    kills: kills, running: running, WAVES_TOTAL: WAVES_TOTAL, lvIndex: lvIndex }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' + marker);
// errors 收集异步未捕获异常（消息与调用位置首行），末尾要求为空。
var errors = [];
// 假 DOM 工厂 mkEl(tag)（tag 为标签名、缺省 div，返回假节点）：classList 真实跟踪 hidden，appendChild 追加 children，addEventListener 保存 _handlers 供 fire 模拟事件，getContext 返回共用假 ctx，getBoundingClientRect 固定 800×600；innerHTML 存取 _html，setter 清空 children。只用于运行战斗/选卡 UI，不模拟真实排版。
function mkEl(tag){
  var el = { tagName: tag||'div', style:{}, dataset:{}, children:[], textContent:'', _html:'', value:'',
    width:800, height:600, offsetWidth:100, offsetHeight:100, clientWidth:800, clientHeight:600,
    _hidden:false, _handlers:{},
    classList:{ add:function(c){ if(c==='hidden') el._hidden=true; }, remove:function(c){ if(c==='hidden') el._hidden=false; },
      contains:function(c){ return c==='hidden'?el._hidden:false; } },
    appendChild:function(c){ this.children.push(c); return c; },
    addEventListener:function(t, fn){ el._handlers[t] = fn; },
    fire:function(t){ if (el._handlers[t]) el._handlers[t]({ stopPropagation:function(){}, target:el }); },
    removeEventListener:function(){}, setPointerCapture:function(){}, remove:function(){},
    closest:function(){ return null; }, contains:function(){ return false; }, getContext:function(){ return ctx; },
    getBoundingClientRect:function(){ return { left:0, top:0, width:800, height:600 }; } };
  Object.defineProperty(el, 'innerHTML', { get:function(){ return el._html; },
    set:function(v){ el._html = v; el.children = []; } });
  return el;
}
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余为空函数；set 忽略写入返回 true。只保证帧绘制不崩。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k==='measureText') return function(){ return { width:10 }; };
  return function(){};
}, set:function(){ return true; } });
// document 按 id 缓存并复用假节点；window 800×600 无 AudioContext，navigator/localStorage（恒 null）/performance/requestAnimationFrame/alert 都是最小桩。
var elCache = {};
global.document = { getElementById:function(id){ if(!elCache[id]) elCache[id]=mkEl(); return elCache[id]; },
  createElement:function(t){ return mkEl(t); }, querySelector:function(){ return mkEl(); },
  querySelectorAll:function(){ return []; }, body:mkEl('body'), addEventListener:function(){}, readyState:'complete' };
global.window = { innerWidth:800, innerHeight:600, devicePixelRatio:1, addEventListener:function(){},
  AudioContext:undefined, webkitAudioContext:undefined };
global.navigator = { getGamepads:function(){ return []; } };
global.localStorage = { getItem:function(){ return null; }, setItem:function(){}, removeItem:function(){} };
global.performance = { now:function(){ return Date.now(); } };
global.requestAnimationFrame = function(){ return 0; };
global.alert = function(){};
process.on('uncaughtException', function(e){ errors.push(e.message + ' ::  ' + (e.stack||'').split('\n')[1]); });
// 跳过开场弹层后 eval 源码，加载失败打印并 exit(1)；取 window.__T，fail/ok(c,msg) 在顶层定义，失败累计。CLK 从 3e7 起，step(n) 每帧 +16.7ms 调 T.frame(CLK)（参数 n 为帧数，无返回值）。
try { global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层 */
eval(code); } catch (e) { console.log('  ❌ 加载失败:', e.message); process.exit(1); }
var T = global.window.__T;
var fail = 0;
function ok(c, msg){ console.log((c ? '  ✅ ' : '  ❌ ') + msg); if (!c) fail++; }
var CLK = 3e7;
function step(n){ for (var i = 0; i < n; i++){ CLK += 16.7; T.frame(CLK); } }
// NEW5 是五种新怪类型键；CELL 取当前像素格宽；clean(w) 重开普通第 1 关、设金币 0、血量 20（保留 20 初始值背景），如传入 w 再设当前 wave=w，用于每个独立场景清场/清强化。
var NEW5 = ['healer', 'splitter', 'bomber', 'elite', 'charger'];
var CELL = T.cell();
function clean(w){ T.startLevel(0); T.setGold(0); T.setHp(20); if (w) T.setWave(w); }

// ① 生成属性：clean(5) 设第 5 波；按当时成长式算 mul5=(1+(5-1)×0.27+late5²×0.026)×(LEVELS[0].diff||1)，late5=max(0,5−7)=0，速度系数 spdK5=1+min(0.55,(5−1)×0.024)。flagMap 为类型→特性字段（healer heal、splitter split、bomber bomb、elite aura、charger charge）。对 NEW5 每个 t：d=ENEMIES[t]，spawnEnemy(t) 取最后一只 e，逐项核对 hp 与 d.hp×mul5 绝对差 <1e-6 且 maxhp===hp；speed 与 d.speed×CELL×1.25×spdK5 差 <1e-6；metaOk 比 color/r/gold；flagOk 看 e[flagMap[t]]===true；用 ok 合并四项并为失败附具体类别。
console.log('=== ① 5 种新怪可通过 spawnEnemy 生成且属性正确 ===');
clean(5);
var W5 = 5, late5 = Math.max(0, W5 - 7);
var mul5 = (1 + (W5 - 1) * 0.27 + late5 * late5 * 0.026) * (T.LEVELS[0].diff || 1);
var spdK5 = (1 + Math.min(0.55, (W5 - 1) * 0.024));
var flagMap = { healer:'heal', splitter:'split', bomber:'bomb', elite:'aura', charger:'charge' };
NEW5.forEach(function(t){
  var d = T.ENEMIES[t];
  T.spawnEnemy(t);
  var es = T.getS().enemies, e = es[es.length - 1];
  var hpOk = Math.abs(e.hp - d.hp * mul5) < 1e-6 && Math.abs(e.maxhp - e.hp) < 1e-6;
  var spOk = Math.abs(e.speed - d.speed * CELL * 1.25 * spdK5) < 1e-6;
  var metaOk = e.color === d.color && e.r === d.r && e.gold === d.gold;
  var flagOk = e[flagMap[t]] === true;
  ok(hpOk && spOk && metaOk && flagOk,
     t + '（' + d.name + '）血量=' + e.hp.toFixed(1) + ' 速度=' + e.speed.toFixed(2) +
     ' 金币=' + e.gold + ' 特性' + flagMap[t] + '=true' +
     (hpOk ? '' : ' [血量异常]') + (spOk ? '' : ' [速度异常]') + (metaOk ? '' : ' [外观异常]') + (flagOk ? '' : ' [特性缺失]'));
});
// 表结构：charger.armor===0.5；elite.dblGold===true 且 splitter.split===true；spawn2.hp×3 严格等于 splitter.hp（幼体基础血=母体 1/3）；遍历 Object.keys(ENEMIES) 检查每个都含 name/hp/speed/gold/color/r 六字段（图鉴按结构自动生成，缺字段会失败）。
ok(T.ENEMIES.charger.armor === 0.5, '重装冲锋护甲 0.5（减伤 50%）');
ok(T.ENEMIES.elite.dblGold === true && T.ENEMIES.splitter.split === true, '精英双倍金币 / 分裂虫分裂标记就绪');
ok(T.ENEMIES.spawn2.hp * 3 === T.ENEMIES.splitter.hp, '分裂幼体基础血 = 分裂虫的 1/3（' + T.ENEMIES.spawn2.hp + ' × 3 = ' + T.ENEMIES.splitter.hp + '）');
var needKeys = ['name','hp','speed','gold','color','r'];
var structOk = Object.keys(T.ENEMIES).every(function(k){
  return needKeys.every(function(nk){ return T.ENEMIES[k][nk] !== undefined; });
});
ok(structOk, 'ENEMIES 全部条目结构统一（name/hp/speed/gold/color/r）→ 图鉴可自动生成');

// ② 医疗：clean(0) 开第 1 关，spawn healer + normal + normal 取最后三只 H/V/FAR；H 放 (300,300) 速 0，V 放 1.2 格右 (300+CELL×1.2,300)，FAR 放 6 格右；V 与 FAR 都设成 50% 血，记治疗前；H.healT 初值 healT0（注释 v5.6 为 3.0 秒）。调用 step(300)（约 5 秒，首次治疗在 4 秒）后：V.hp>vBefore；增量占 maxhp 比例 >2% 且 <40%（5.6 起爆发 15% 与光环持续回血合计，范围宽）；FAR 血量差 <1e-6 未受治；医疗兵自身 H.hp===maxhp 不回血；healT0===3.0。再把 V 设 30% 后连续四次 updateMobSkills(1.0)（固定 dt 直接推进），血量仍要严格增加，证明计时按 dt 累加，不只每帧调用一次才生效。
console.log('=== ② 医疗兵真的治疗附近怪（半径 2 格内，各自 8% 最大血）===');
clean(0);
T.spawnEnemy('healer'); T.spawnEnemy('normal'); T.spawnEnemy('normal');
var es2 = T.getS().enemies;
var H = es2[es2.length - 3], V = es2[es2.length - 2], FAR = es2[es2.length - 1];
H.x = 300; H.y = 300; H.speed = 0;
V.x = 300 + CELL * 1.2; V.y = 300; V.speed = 0;
FAR.x = 300 + CELL * 6; FAR.y = 300; FAR.speed = 0;
V.hp = V.maxhp * 0.5; FAR.hp = FAR.maxhp * 0.5;
var vBefore = V.hp, farBefore = FAR.hp;
var healT0 = H.healT;
step(300);                                       // 5 秒（首次治疗在 4 秒）
ok(V.hp > vBefore, '半径内残血怪被治疗：' + vBefore.toFixed(1) + ' → ' + V.hp.toFixed(1));
ok((V.hp - vBefore) > V.maxhp * 0.02 && (V.hp - vBefore) < V.maxhp * 0.40,
   '治疗量合理（v5.6：爆发 15% + 光环持续回血，实测 ' + ((V.hp - vBefore) / V.maxhp * 100).toFixed(2) + '% 最大血）');
ok(Math.abs(FAR.hp - farBefore) < 1e-6, '半径外的怪没有被治疗（' + FAR.hp.toFixed(1) + ' 未变）');
ok(H.hp === H.maxhp, '医疗兵不回血（只治疗其他怪）');
ok(healT0 === 3.0, '治疗冷却初始 3 秒（v5.6 加快）');
V.hp = V.maxhp * 0.3;
var vB2 = V.hp;
T.updateMobSkills(1.0); T.updateMobSkills(1.0); T.updateMobSkills(1.0); T.updateMobSkills(1.0);
ok(V.hp > vB2, '按 dt 增量累计：4 × 1.0 秒也恰好触发一次治疗（不依赖「每帧只调用一次」）');

// ③ 分裂：clean(0) 后 spawn splitter 取 SP 记母体 maxhp，手动把 SP.hp=0 让下一子步判死；先数已有 spawn2 幼体 kids0 做基线；step(2) 后取 live，重数 type==='spawn2' 的 kids，要求新增恰好 2；SP 已不在 enemies 列表中（移除而非留在遍历里错乱）；kids[0].maxhp/母体 maxhp 与 1/3 差 <0.001；幼体 speed>母体×1.5；幼体 done 与母体 done 差绝对值 <CELL×6（继承进度、不倒退，容差较宽）；errors.length 仍为 0（分裂入队随后冲刷没有抛错）。
console.log('=== ③ 分裂虫死亡后分裂出 2 只（血量约 1/3）且走安全队列 ===');
clean(0);
T.spawnEnemy('splitter');
var es3 = T.getS().enemies;
var SP = es3[es3.length - 1];
var mh = SP.maxhp;
SP.hp = 0;                                       // 下一子步判定死亡
var kids0 = T.getS().enemies.filter(function(x){ return x.type === 'spawn2'; }).length;
step(2);
var live = T.getS().enemies;
var kids = live.filter(function(x){ return x.type === 'spawn2'; });
ok(kids.length - kids0 === 2, '分裂出 2 只幼体（+' + (kids.length - kids0) + '）');
ok(live.indexOf(SP) < 0, '母体已从敌人列表中移除（未在遍历中错乱）');
ok(kids.length && Math.abs(kids[0].maxhp / mh - 1 / 3) < 0.001,
   '幼体血量 = 母体的 1/3（' + (kids.length ? (kids[0].maxhp / mh).toFixed(4) : '?') + '）');
ok(kids.length && kids[0].speed > SP.speed * 1.5, '幼体更快（' + (kids.length ? kids[0].speed.toFixed(1) : '?') + ' > ' + SP.speed.toFixed(1) + '）');
ok(kids.length && Math.abs((kids[0].done || 0) - (SP.done || 0)) < CELL * 6, '幼体继承母体路径进度（done 不倒退）');
var errsBeforeSplit = errors.length;
ok(errsBeforeSplit === 0, '分裂期间无运行时报错（' + errsBeforeSplit + '）');

// ④ 漏怪伤害：clean(0) 后 spawn bomber 取 B4，把 wp=999 使下一航点不存在从而下一帧判到达基地；记 hpA=getHP，step(1) 后血量必须严格 hpA−2。再 spawn normal 取 N4 同样 wp=999，记 hpB 后 step(1) 血量必须 hnB−1，对照普通怪只扣 1。
console.log('=== ④ 自爆兵到终点扣 2 点基地血量（普通怪 1 点）===');
clean(0);
T.spawnEnemy('bomber');
var es4 = T.getS().enemies;
var B4 = es4[es4.length - 1];
B4.wp = 999;                                     // 下一个航点不存在 → 判定为抵达基地
var hpA = T.getHP();
step(1);
ok(T.getHP() === hpA - 2, '自爆兵突破防线扣 2 血（' + hpA + ' → ' + T.getHP() + '）');
T.spawnEnemy('normal');
var N4 = T.getS().enemies[T.getS().enemies.length - 1];
N4.wp = 999;
var hpB = T.getHP();
step(1);
ok(T.getHP() === hpB - 1, '普通怪突破防线仍扣 1 血（' + hpB + ' → ' + T.getHP() + '）');

// ④b 冲刺阈值/倍率：clean(0) 后 spawn bomber 取 B5，设 wp=0、speed=100、slowT=0、slowF=1 排干扰；done=totalPath×0.5 半程，step(1) 后记录 d0，再 step(1) 记 dHalf=done 增量；B5.sprinting 必须 false。把 done 置 totalPath×0.75（75%），step(1) 后记 d1，再 step(1) 得 dLate；sprinting 必须 true，dLate/dHalf 应在 2.2±0.05（冲刺速度倍率）。
console.log('=== ④b 自爆兵 70% 路程后进入冲刺（速度 ×2.2）===');
clean(0);
T.spawnEnemy('bomber');
var B5 = T.getS().enemies[T.getS().enemies.length - 1];
B5.wp = 0; B5.speed = 100; B5.slowT = 0; B5.slowF = 1;
B5.done = B5.totalPath * 0.5;
step(1);
var d0 = B5.done; step(1); var dHalf = B5.done - d0;
ok(B5.sprinting === false, '半程未冲刺（sprinting=false）');
B5.done = B5.totalPath * 0.75;
step(1);
var d1 = B5.done; step(1); var dLate = B5.done - d1;
ok(B5.sprinting === true, '进度 75% → 进入冲刺（sprinting=true）');
ok(Math.abs(dLate / dHalf - 2.2) < 0.05, '冲刺速度倍率 ≈ 2.2（实测 ' + (dLate / dHalf).toFixed(2) + '）');

// ⑤ 精英光环：clean(0) 后 spawn elite/normal/normal/elite，取最后四只 E1（第一精英）/A5（近友军）/F5（远友军）/E2（第二精英）；E1 设 (300,300) speed0，A5 放 (300+CELL×1.5,300) 即 1.5 格在 2.5 格光环内，F5 放 6 格外 speed0，E2 移到 x=−5000 先隔离；A5 清 done/wp/slowT/slowF。step(1) 后 A5.auraF===1.3（+30%），F5.auraF===1 不受影响，E1.auraF===1 光环不惠及自己。记 dA0，step(1) 得带光环每帧位移 dWith；把 E1 移到 −5000，step(1) 刷新后记 dA1，再 step(1) 得无光环位移 dWithout；要求 dWith>dWithout 且 dWith/dWithout 在 1.3±0.05。再把 E1 放回 x=300、E2 放 300+CELL 两个光环重叠，step(1) 后 A5.auraF 仍严格 1.3（只取最强，不叠加），紧接着重复 print 同一条件（原脚本有一条重复断言）。
console.log('=== ⑤ 精英队长光环：半径 2.5 格内其他怪 +30% 速度（不叠加）===');
clean(0);
T.spawnEnemy('elite'); T.spawnEnemy('normal'); T.spawnEnemy('normal'); T.spawnEnemy('elite');
var es5 = T.getS().enemies;
var E1 = es5[es5.length - 4], A5 = es5[es5.length - 3], F5 = es5[es5.length - 2], E2 = es5[es5.length - 1];
E1.x = 300; E1.y = 300; E1.speed = 0;
A5.x = 300 + CELL * 1.5; A5.y = 300;
F5.x = 300 + CELL * 6; F5.y = 300; F5.speed = 0;
E2.x = -5000; E2.y = 300; E2.speed = 0;
A5.done = 0; A5.wp = 0; A5.slowT = 0; A5.slowF = 1;
step(1);
ok(A5.auraF === 1.3, '范围内怪 auraF = 1.3（+30%）');
ok(F5.auraF === 1, '范围外怪不受光环影响（auraF=' + F5.auraF + '）');
ok(E1.auraF === 1, '光环不给精英自己（auraF=' + E1.auraF + '）');
var dA0 = A5.done; step(1); var dWith = A5.done - dA0;
E1.x = -5000;                                    // 移走光环源
step(1);
var dA1 = A5.done; step(1); var dWithout = A5.done - dA1;
ok(dWith > dWithout, '有光环时跑得更快（' + dWith.toFixed(2) + ' vs ' + dWithout.toFixed(2) + ' px/帧）');
ok(Math.abs(dWith / dWithout - 1.3) < 0.05, '速度提升倍数 ≈ 1.3（实测 ' + (dWith / dWithout).toFixed(3) + '）');
// 双精英不叠加
E1.x = 300; E2.x = 300 + CELL;
step(1);
ok(A5.auraF === 1.3, '两个精英重叠也不叠加（仍为 1.3）');
ok(A5.auraF === 1.3, '光环为「只取最强的一个」实现（非累乘）');

// ⑤b 双倍金币：clean(0) 后 spawn elite 和 normal 取 EG/NG，把两者 hp 设 0 后 step(1) 结算死亡掉金；记 g0，gain=新金币−g0 必须严格等于 EG.gold×2 + NG.gold×1（精英掉落双倍、普通原价，数值来自当前对象字段）。
console.log('=== ⑤b 精英队长击杀掉落双倍金币 ===');
clean(0);
T.spawnEnemy('elite'); T.spawnEnemy('normal');
var esG = T.getS().enemies;
var EG = esG[esG.length - 2], NG = esG[esG.length - 1];
EG.hp = 0; NG.hp = 0;
var g0 = T.getS().gold;
step(1);
var gain = T.getS().gold - g0;
ok(gain === EG.gold * 2 + NG.gold * 1, '精英 ' + (EG.gold * 2) + '（双倍）+ 步兵 ' + NG.gold + ' = 实得 ' + gain);

// ⑥ 重装冲锋：clean(0) 后 spawn charger 取 C6，设位置 (300,300)、wp=0、slowT=99、slowF=0.2（模拟被减速到 20%），step(1) 后记 c0，再 step(1) 得未冲锋被减速位移 dSlow。把 chargeCd 设 0.001，step(1) 后应到点起冲 chargingT>0；记 c1，再 step(1) 得 dCharge，比值 dCharge/dSlow 应在 9.0±0.3（冲锋 ×1.8 且忽略 0.2 减速，总倍率 1.8/0.2）。同时 slowF 仍应 0.2±1e-9（减速状态保留在字段，冲锋结束会恢复），再手工清 slowT=0/slowF=1 避免干扰。周期采样循环 620 帧约 10.3 秒：was 记录上一帧 chargingT>0，now 判断本帧，从假转真时 rises++；tCur 用 0.0167 累计当前冲锋持续时间并更新 tMax；结束后 tCur 归零，若 chargeCd 与 3.5 差 <0.02 则 cdSeen++，非冲锋且 chargingT 严格归零则 sawIdle=true。断言 rises≥2、tMax 与 1.5 差 <0.06、sawIdle 且 cdSeen>0（结束回非冲锋并进 3.5 秒冷却）。
console.log('=== ⑥ 重装冲锋：每 5 秒冲锋 1.5 秒（×1.8）且冲锋期间免疫减速 ===');
clean(0);
T.spawnEnemy('charger');
var C6 = T.getS().enemies[T.getS().enemies.length - 1];
C6.x = 300; C6.y = 300; C6.wp = 0; C6.slowT = 99; C6.slowF = 0.2;
step(1);
var c0 = C6.done; step(1); var dSlow = C6.done - c0;              // 未冲锋：被减速 0.2
C6.chargeCd = 0.001;
step(1);                                                          // 触发冲锋
ok(C6.chargingT > 0, '到点自动起冲（chargingT=' + C6.chargingT.toFixed(2) + 's）');
var c1 = C6.done; step(1); var dCharge = C6.done - c1;
ok(Math.abs(dCharge / dSlow - 9.0) < 0.3,
   '冲锋期间速度 ×1.8 且慢速 0.2 被忽略（总倍率 ' + (dCharge / dSlow).toFixed(2) + ' ≈ 1.8/0.2）');
ok(Math.abs(C6.slowF - 0.2) < 1e-9, '减速状态仍保留在字段上（冲锋结束会恢复减速）');
C6.slowT = 0; C6.slowF = 1;
var rises = 0, was = C6.chargingT > 0, tMax = 0, tCur = 0, cdSeen = 0, sawIdle = false;
for (var k = 0; k < 620; k++){                                    // 约 10.3 秒
  step(1);
  var now = C6.chargingT > 0;
  if (now && !was) rises++;
  was = now;
  if (now){ tCur += 0.0167; if (tCur > tMax) tMax = tCur; } else { tCur = 0; }
  if (!now && Math.abs(C6.chargeCd - 3.5) < 0.02) cdSeen++;
  if (!now && C6.chargingT === 0) sawIdle = true;
}
ok(rises >= 2, '10 秒内周期性冲锋 ' + rises + ' 次（每 5 秒一次）');
ok(Math.abs(tMax - 1.5) < 0.06, '单次冲锋持续 ≈ 1.5 秒（实测 ' + tMax.toFixed(2) + '）');
ok(sawIdle && cdSeen > 0, '冲锋结束后 chargingT 归零并进入 3.5 秒冷却（回到非冲锋状态）');

// ⑦ 前期回归：oldComp(w) 是打补丁前的原始波次公式冻结副本（不调用游戏，只做对照）：add(t,n,gap) 在 n>0 时 push {type,n,gap}；late=max(0,w−6)，normal 数量 5+floor(w×1)+late×2，gap=max(0.50,0.84−late×0.035)；w≥2 加 fast 2+floor(w×0.60)+late，gap=max(0.42,0.62−late×0.02)；w≥4 加 armor 1+floor(w×0.45)+floor(late×0.4)，gap1；w≥6 加 shield 1+floor(w×0.38)+floor(late×0.3)，gap1.15；w%10===0 加 boss 1，gap1.7；返回 g。对 w=1..4 用 JSON.stringify(T.waveComp(w)) 与 oldComp(w) 比较必须全等；并把四波所有 g.type 收集 early，NEW5.every(t=>early.indexOf(t)<0) 为真（前四波完全未引入五种新怪，保证前期难度不突变）。
console.log('=== ⑦ 第 1-4 波 waveComp 与旧版完全一致（不引入前期难度）===');
function oldComp(w){                              // 补丁前的原始公式（冻结副本）
  var g = [];
  function add(t, n, gap){ if (n > 0) g.push({ type:t, n:n, gap:gap }); }
  var late = Math.max(0, w - 6);
  add('normal', 5 + Math.floor(w * 1.00) + late * 2, Math.max(0.50, 0.84 - late * 0.035));
  if (w >= 2) add('fast',   2 + Math.floor(w * 0.60) + late, Math.max(0.42, 0.62 - late * 0.02));
  if (w >= 4) add('armor',  1 + Math.floor(w * 0.45) + Math.floor(late * 0.4), 1.00);
  if (w >= 6) add('shield', 1 + Math.floor(w * 0.38) + Math.floor(late * 0.3), 1.15);
  if (w % 10 === 0) add('boss', 1, 1.7);
  return g;
}
for (var w = 1; w <= 4; w++){
  var a = JSON.stringify(T.waveComp(w)), b = JSON.stringify(oldComp(w));
  ok(a === b, '第 ' + w + ' 波与旧版逐字段一致 ' + (a === b ? '' : '\n     新: ' + a + '\n     旧: ' + b));
}
var early = [];
for (var w2 = 1; w2 <= 4; w2++) T.waveComp(w2).forEach(function(g){ early.push(g.type); });
ok(NEW5.every(function(t){ return early.indexOf(t) < 0; }), '第 1-4 波完全没有新怪（前期难度不变）');

// ⑦b 全关卡登场（旧标题说 5 关，现在遍历 LEVELS.length=15 关）：每关 lv 取 waves，seen 字典累加 ww=1..waves 每波 waveComp(ww) 各组 g.n 按 g.type 计数；NEW5 中每类都必须在 seen 中有正数（miss 列表为空），消息打印每种名称×数量。另断言 waveComp(5) 含 healer、6 含 splitter、7 含 bomber、8 含 elite、9 含 charger（首次登场波次，按类型存在判断，不锁精确数量）；total(w) 累加各 g.n 求总数并打印 w5/w10/w20/w50，要求 total(20)<total(10)×2.6（增长温和）。
console.log('=== ⑦b 5 种新怪在所有 5 关都会登场，且数量温和增长 ===');
for (var lv = 0; lv < T.LEVELS.length; lv++){
  var waves = T.LEVELS[lv].waves, seen = {};
  for (var ww = 1; ww <= waves; ww++)
    T.waveComp(ww).forEach(function(g){ seen[g.type] = (seen[g.type] || 0) + g.n; });
  var miss = NEW5.filter(function(t){ return !seen[t]; });
  ok(miss.length === 0, '第 ' + (lv + 1) + ' 关（' + waves + ' 波）：' + NEW5.map(function(t){
    return T.ENEMIES[t].name + '×' + (seen[t] || 0); }).join(' ') + (miss.length ? ' ❌缺 ' + miss.join(',') : ''));
}
function total(w){ var s = 0; T.waveComp(w).forEach(function(g){ s += g.n; }); return s; }
ok(T.waveComp(5).some(function(g){ return g.type === 'healer'; }), '医疗兵第 5 波登场');
ok(T.waveComp(6).some(function(g){ return g.type === 'splitter'; }), '分裂虫第 6 波登场');
ok(T.waveComp(7).some(function(g){ return g.type === 'bomber'; }), '自爆兵第 7 波登场');
ok(T.waveComp(8).some(function(g){ return g.type === 'elite'; }), '精英队长第 8 波登场');
ok(T.waveComp(9).some(function(g){ return g.type === 'charger'; }), '重装冲锋第 9 波登场');
console.log('  波次总怪数：w5=' + total(5) + ' w10=' + total(10) + ' w20=' + total(20) + ' w50=' + total(50));
ok(total(20) < total(10) * 2.6, '数量增长温和（w20 ' + total(20) + ' < w10 ' + total(10) + ' × 2.6）');

// ⑧ 混合实战（整体 try/catch，捕获任何异常会打印并 fail++）：第 1 关补 99999 金币、血量 20，fire speedBtn 点击一次切 2 倍速；c<9、r<14 轮换六种塔建到 24 座；guard<40000 且 cards<7 循环：每帧 CLK+=16.7ms 调 frame，取 sv=getS，更新 maxWave，遍历当前敌人类型累计 seenLive 次数（每个敌人出现一次就加一，不是击杀统计），血尽则 break，每 4000 帧打印进度；若 buffOv 可见就 fire buffList 第一子项自动选卡并 cards++。最后要求 cards≥6（波次照常推进并选卡）且 seenLive 中 healer/splitter/bomber 都曾实际出现（只核对这三种能刷到，elite/charger 未在此断言）；检查 errors 为空并汇总 fail，设置 process.exitCode（0 通过，1 失败）。
console.log('=== ⑧ 混合战役：新怪 + BOSS + 2 倍速 连跑 6 波无报错 ===');
try {
T.startLevel(0); T.setGold(99999); T.setHp(20);
T.el('speedBtn').fire('click');
var placed = 0, elems = ['fire','ice','thunder','poison','phys','support'];
for (var c = 0; c < 9 && placed < 24; c++)
  for (var r = 0; r < 14 && placed < 24; r++)
    if (T.addTower(c, r, elems[(c + r) % 6])) placed++;
var guard = 0, cards = 0, seenLive = {}, maxWave = 0;
while (guard < 40000 && cards < 7){
  guard++;
  T.frame(CLK += 16.7);
  var sv = T.getS();
  if (sv.wave > maxWave) maxWave = sv.wave;
  for (var q = 0; q < sv.enemies.length; q++) seenLive[sv.enemies[q].type] = (seenLive[sv.enemies[q].type] || 0) + 1;
  if (sv.hp <= 0) break;
  if (guard % 4000 === 0) console.log('    …推进中 第 ' + guard + ' 帧，波次 ' + T.getS().wave + '，敌 ' + T.getS().enemies.length);
  if (T.el('buffOv')._hidden === false){
    var b2 = T.el('buffList').children[0];
    if (b2){ b2.fire('click'); cards++; }
  }
}
var s8 = T.getS();
console.log('  建塔 ' + placed + ' · 波次 ' + s8.wave + ' · 血 ' + s8.hp + ' · 击杀 ' + s8.kills + ' · 选卡 ' + cards);
ok(cards >= 6, '新怪加入后波次照常推进、照常选卡（' + cards + ' 次）');
console.log('  实战出现的怪物类型：' + Object.keys(seenLive).map(function(k){ return k + '×' + seenLive[k]; }).join(' '));
ok(!!seenLive.healer && !!seenLive.splitter && !!seenLive.bomber,
   '实战中真的刷出了新怪（医疗兵/分裂虫/自爆兵）');
} catch (ex) { console.log('  ❌ ⑧ 段抛出异常: ' + ex.message + '  ::  ' + (ex.stack||'').split('\n')[1]); fail++; }
ok(errors.length === 0, '⑧ 全程 0 运行时报错（' + errors.length + '）');
if (errors.length) errors.forEach(function(x){ console.log('     ' + x); });

console.log('');
console.log(fail === 0 ? '  ✅✅ v5.5 新怪专项验证全部通过（0 失败）' : '  ❌ v5.5 新怪专项 ' + fail + ' 项失败');
process.exitCode = (fail === 0 ? 0 : 1);   // 不用 process.exit：管道下会截断未刷出的 stdout
