/*
 * v8.8 敌人词缀专项（狂暴/硬化/隐匿/反伤/自愈/死亡爆炸）：6 种词缀均有 name/icon/fx/tip/color/minWave>0；Math.random 400 次 rollEnemyAffix：第 3 波 0 个命中，第 30 波应 40<命中<400（约 10%~），第 40 波 4000 次至少出现 4 种。BOSS 生成 30 次都不带词缀，spawn2 分裂幼体 aff=null。行为：rage 血量 30% 时 0.5 秒位移 >满血×1.4、满血与无词缀差<1；stealth 在 30 秒 100 次 0.3 秒 update 中 hidden 翻转 ≥3，隐身时塔打不掉血、显形后同几帧掉血；tough 用真实随机打 200 次平均受伤 <普通×0.95；thorn 使攻击塔 stunT>0，普通敌不反伤；boom 击杀使 1.2 格内塔 stunT≥2、远塔 stunT 假；regen 每秒回血使 hp>50000；六词缀敌同场跑 240 帧无异常。
 * 运行：node test/deep33_enemyaffix.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas、内存 LS；内存注入 window.__T 导出 startLevel/startEndless/frame/addTower、ENEMY_AFFIXES/rollEnemyAffix/spawnEnemy/updateEnemies/hitEnemy/killEnemy/statAt/ELEMS/cx/cy/CELL/setWave/setGold(goldSet)/towerAt、pushE/clearE、getS（敌/塔/BUFFS）、setRunning、el，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 才 exit(1)。概率抽样未固定种子，tough 平均用 200 次大样本且只比较方向，有极小随机波动；mkE 为 10 万血/速度 100/无甲/未减速手工敌（含 totalPath/aff/hidden/stealthT 等词缀字段），over 覆盖；部分伤害探针固定 st.dmg=1000 并每轮回满 hp；noCrit 固定 0.999，tough 测试显式恢复 REAL_RANDOM。
 * 改版注意：词缀效果概率/阈值、速度/爆炸/反伤数值改动要按设计同步；不要删去隐身无法被锁定、远塔不误伤等对照断言。
 */

// v8.8 专项：敌人词缀（狂暴/硬化/死亡爆炸/隐匿/反伤/自愈）
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var code = html.match(/<script>[\s\S]*?<\/script>/g).pop().replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前注入 window.__T：导出开局/frame/建塔/刷怪、ENEMY_AFFIXES 与 rollEnemyAffix（波次→随机词缀或 null）、updateEnemies 直接推进移动/隐身计时、hitEnemy/killEnemy、statAt/ELEMS/cx/cy/CELL/setWave/setGold(goldSet)/towerAt、pushE/clearE、getS（敌人/塔/BUFFS）、setRunning、el；用来观测真实词缀行为并构造受控敌人。
code = code.replace('requestAnimationFrame(frame);\n})();',
  'window.__T = { startLevel: startLevel, startEndless: startEndless, frame: frame, addTower: addTower,\n' +
  '  ENEMY_AFFIXES: ENEMY_AFFIXES, rollEnemyAffix: rollEnemyAffix, spawnEnemy: spawnEnemy, updateEnemies: updateEnemies,\n' +
  '  hitEnemy: hitEnemy, killEnemy: killEnemy, statAt: statAt, ELEMS: ELEMS, cx: cx, cy: cy, CELL: CELL,\n' +
  '  setWave: function(w){ wave = w; }, setGold: function(v){ goldSet(v); }, towerAt: towerAt,\n' +
  '  pushE: function(e){ enemies.push(e); return e; }, clearE: function(){ enemies = []; },\n' +
  '  getS: function(){ return { enemies: enemies, towers: towers, BUFFS: BUFFS }; },\n' +
  '  setRunning: function(){ running = true; paused = false; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' +
  'requestAnimationFrame(frame);\n})();');
// 假 DOM 工厂 mkEl(t)（t 为标签名、缺省 div，返回假节点）：带尺寸/children/_html/_handlers/offsetLeft；classList 空操作，addEventListener 存 _handlers 供 fire，appendChild 入队 children，innerHTML setter 保存并清空 children，getContext 返回共用假 ctx，getBoundingClientRect 固定 200×200。仅保证 UI/绘制路径可运行。
function mkEl(t){ var e={tagName:t||'div',style:{},dataset:{},children:[],textContent:'',_html:'',value:'',width:800,height:600,
  offsetWidth:100,offsetHeight:100,clientWidth:800,clientHeight:600,offsetLeft:0,_hidden:false,_handlers:{},
  classList:{add:function(){},remove:function(){},contains:function(){return false;}},
  appendChild:function(c){e.children.push(c);return c;},addEventListener:function(t2,f){e._handlers[t2]=f;},
  fire:function(t2){if(e._handlers[t2])e._handlers[t2]({stopPropagation:function(){},target:e});},
  removeEventListener:function(){},setPointerCapture:function(){},remove:function(){},closest:function(){return null;},
  contains:function(){return false;},getContext:function(){return ctx;},getBoundingClientRect:function(){return{left:0,top:0,width:200,height:200};}};
  Object.defineProperty(e,'innerHTML',{get:function(){return e._html;},set:function(v){e._html=v; e.children=[];}}); return e; }
// 假 Canvas 2D：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回 10 宽，其余返回空函数；set 忽略写入返回 true。不验证画面。
var ctx = new Proxy({}, { get:function(t,k){ if(k==='canvas')return mkEl('canvas');
  if(k==='createRadialGradient'||k==='createLinearGradient')return function(){return{addColorStop:function(){}};};
  if(k==='measureText')return function(){return{width:10};}; return function(){}; }, set:function(){return true;} });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext；navigator/performance/requestAnimationFrame/alert 最小桩；localStorage 用内存 LS，不写磁盘。
var cache={};
global.document={getElementById:function(id){ if(!cache[id])cache[id]=mkEl(); return cache[id]; },createElement:function(t){return mkEl(t);},
  querySelector:function(){return mkEl();},querySelectorAll:function(){return[];},body:mkEl('body'),addEventListener:function(){},readyState:'complete'};
global.window={innerWidth:800,innerHeight:600,devicePixelRatio:1,addEventListener:function(){}};
global.navigator={getGamepads:function(){return[];}};
var LS={}; global.localStorage={getItem:function(k){return(k in LS)?LS[k]:null;},setItem:function(k,v){LS[k]=String(v);},removeItem:function(k){delete LS[k];}};
global.performance={now:function(){return Date.now();}}; global.requestAnimationFrame=function(){return 0;}; global.alert=function(){};
global.NO_INTRO = true;
// errs 收集未捕获异步异常并打印；NO_INTRO 跳过开场，eval 后取 T；ok(c,m) 在 c 假时累计 fail。affByKey(k) 在 ENEMY_AFFIXES 中按 key 线性查找并返回词缀对象（找不到 null），避免硬编码下标。REAL_RANDOM 保存原 Math.random；noCrit() 固定 0.999 关闭暴击。
var errs=[]; process.on('uncaughtException', function(e){ errs.push(e.message); console.log('  !!! ' + e.message); });
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, m){ if (!c){ console.log('  ❌ ' + m); fail++; } else console.log('  ✅ ' + m); }
function affByKey(k){ var r = null; T.ENEMY_AFFIXES.forEach(function(a){ if (a.key === k) r = a; }); return r; }
var REAL_RANDOM = Math.random;
function noCrit(){ Math.random = function(){ return 0.999; }; }
// 手工敌人构造器 mkE(x,y,over)：像素坐标、默认 normal/10 万血/速度 100/无甲/不可清/未减速，补上词缀相关字段 auraF:1、chargingT:0、sprinting:false、totalPath:10000、aff:null、hidden:false、stealthT:4.5，over 为要覆盖的字段对象。它不经过 spawnEnemy 随机词缀，让每个行为测试用确定输入；缺字段会让某些词缀逻辑读 undefined，字段保持与实怪一致。
function mkE(x, y, over){
  var e = { type:'normal', x:x, y:y, hp:100000, maxhp:100000, speed:100, gold:10, color:'#FBF9FE', r:11,
            armor:0, immuneSlow:false, boss:false, wp:0, done:0, slowT:0, slowF:1, dotT:0, dotD:0,
            hitFlash:0, dir:0, spawnT:0, walk:0, shieldT:0, shieldBuffT:0, markT:0,
            auraF:1, chargingT:0, sprinting:false, totalPath:10000, aff:null, hidden:false, stealthT:4.5 };
  for (var k in (over || {})) e[k] = over[k];
  return e;
}

// ① 定义与概率：ENEMY_AFFIXES.length===6；每个 a 必须同时有 name/icon/fx/tip/color 且 minWave>0（打印效果与应对提示）。抽样：rollEnemyAffix(3) 400 次 early 必须为 0（早期不出现）；rollEnemyAffix(30) 400 次 late 计数必须 40<late<400（约 10%~，排除 0 和全部命中）；第 40 波 4000 次收集命中词缀的 key 到 seen，至少 4 种不同词缀（随机抽样，不锁具体概率精确值）。
console.log('=== ① 词缀定义齐全（每个都带效果与应对）===');
ok(T.ENEMY_AFFIXES.length === 6, '共 ' + T.ENEMY_AFFIXES.length + ' 种敌人词缀');
T.ENEMY_AFFIXES.forEach(function(a){
  ok(a.name && a.icon && a.fx && a.tip && a.color && a.minWave > 0,
     a.icon + ' ' + a.name + '（第 ' + a.minWave + ' 波起）：' + a.fx + ' → ' + a.tip);
});
/* 出现概率：早期没有、后期变常见 */
var early = 0, late = 0;
for (var i = 0; i < 400; i++){ if (T.rollEnemyAffix(3)) early++; }
for (i = 0; i < 400; i++){ if (T.rollEnemyAffix(30)) late++; }
ok(early === 0, '第 3 波：敌人不会带词缀（' + early + '/400）');
ok(late > 40 && late < 400, '第 30 波：约 ' + Math.round(late / 4) + '% 的敌人带词缀（400 次抽样 ' + late + ' 次命中）');
var seen = {};
for (i = 0; i < 4000; i++){ var a = T.rollEnemyAffix(40); if (a) seen[a.key] = (seen[a.key] || 0) + 1; }
ok(Object.keys(seen).length >= 4, '高层波次能抽到多种词缀（' + Object.keys(seen).join('/') + '）');

// ② 排除规则：startEndless 后第 30 波，循环 30 次 clearE→spawnEnemy('boss')→取首敌 b 检查 b.aff；affOnBoss 必须为 0（BOSS 不带词缀）。再清空 spawnEnemy('spawn2')，其 aff 必须严格为 null（分裂幼体不随机词缀，防叠加过复杂）。
console.log('=== ② 生成规则：BOSS 与分裂幼体不参与 ===');
T.startEndless(); T.setWave(30); T.clearE();
var bossN = 0, affOnBoss = 0;
for (i = 0; i < 30; i++){ T.clearE(); T.spawnEnemy('boss'); var b = T.getS().enemies[0]; bossN++; if (b.aff) affOnBoss++; }
ok(affOnBoss === 0, 'BOSS 不带词缀（' + bossN + ' 次生成全部干净）');
T.clearE(); T.spawnEnemy('spawn2');
ok(T.getS().enemies[0].aff === null, '分裂幼体不带词缀（避免叠加过复杂）');

// ③ 狂暴移动：moveDist(aff,hpFrac) 重开无尽设第 20 波、清敌，在 cx(1),cy(1) 手工 push 满/低血敌（maxhp 100000、hp=100000×hpFrac、aff 指定），记录起点后调用 updateEnemies(0.5) 推进半秒，返回欧氏位移像素。rage 满血位移 dFull 与 30% 血位移 dLow 比较：dLow>dFull×1.4（提速后在半秒内跑更远；注释提速 60%，留容差验 1.4 下限）；满血带 rage 的 dFull 与无词缀低血 dNoAff 的位移差绝对值 <1（满血时不影响速度）。
console.log('=== ③ 狂暴：半血后提速 60% ===');
function moveDist(aff, hpFrac){
  T.startEndless(); T.setWave(20); T.clearE();
  var e = T.pushE(mkE(T.cx(1), T.cy(1), { aff:aff, hp:100000 * hpFrac, maxhp:100000 }));
  var x0 = e.x, y0 = e.y;
  T.updateEnemies(0.5);
  return Math.hypot(e.x - x0, e.y - y0);
}
var rage = affByKey('rage');
var dFull = moveDist(rage, 1.0), dLow = moveDist(rage, 0.3);
ok(dLow > dFull * 1.4, '狂暴敌人半血后跑得更快（满血 ' + dFull.toFixed(1) + ' → 半血 ' + dLow.toFixed(1) + ' 像素/0.5 秒）');
var dNoAff = moveDist(null, 0.3);
ok(Math.abs(dFull - dNoAff) < 1, '满血时与无词缀速度一致（' + dFull.toFixed(1) + ' vs ' + dNoAff.toFixed(1) + '）');

// ④ 隐匿：新无尽第 20 波清敌，在 cx(5),cy(5) push 带 stealth 词缀且 stealthT4.5 的敌 st；循环 100 次每次 updateEnemies(0.3)（合计 30 秒），统计 st.hidden 与上次不同的次数 flips 必须≥3（周期显隐）。再普通第 1 关补金币在 (0,0) 建 thunder 塔，清敌 push (cx(1),cy(0))、hidden:true、带 stealth 的 hid；只跑 3 帧（T.frame(16)/32/48）hid.hp 必须严格等于 hp0（隐身时无法被锁定/不掉血）；把 hidden 手动设 false 后跑 3 帧（64/80/96），hp 必须<hp0（显形后可被打）。
console.log('=== ④ 隐匿：周期性隐身，隐身期间塔打不到 ===');
T.startEndless(); T.setWave(20); T.clearE();
var st = T.pushE(mkE(T.cx(5), T.cy(5), { aff:affByKey('stealth'), x:T.cx(5), y:T.cy(5) }));
var flips = 0, wasHidden = st.hidden;
for (i = 0; i < 100; i++){ T.updateEnemies(0.3); if (st.hidden !== wasHidden){ flips++; wasHidden = st.hidden; } }
ok(flips >= 3, '隐匿敌人会周期性切换可见性（30 秒内切换 ' + flips + ' 次）');
/* 索敌：让一座塔面对一只隐身怪，应当打不到 */
T.startLevel(0); T.setGold(99999); T.addTower(0, 0, 'thunder');
var tw = T.getS().towers[0];
T.clearE();
var hid = T.pushE(mkE(T.cx(1), T.cy(0), { hidden:true, aff:affByKey('stealth') }));
var hp0 = hid.hp;
T.frame(16); T.frame(32); T.frame(48);
ok(hid.hp === hp0, '隐身期间塔无法锁定它（血量没掉）');
hid.hidden = false;
T.frame(64); T.frame(80); T.frame(96);
ok(hid.hp < hp0, '现身之后立刻可以被打（掉血 ' + Math.round(hp0 - hid.hp) + '）');

// ⑤ 硬化概率减伤：先 noCrit（外面不需要暴击随机），dmgOnce(aff,n) 第一步恢复 Math.random=REAL_RANDOM（保留原注释：硬化靠概率触发，必须用真实随机），清敌并 push 10 万血、shieldT=0 的手工敌 e，用无词条物理塔对象和固定 {dmg:1000,range:1,rate:1} 调用 hitEnemy n 次，每次累计失血后把 e.hp 回满 100000 再打下一次，返回总失血/n 平均值。普通敌 avgNo 与 tough 敌 avgTough 各 200 次，要求 avgTough < avgNo×0.95（平均减伤>5%，样本波动可能影响边界）。
console.log('=== ⑤ 硬化：概率减伤 ===');
noCrit();
function dmgOnce(aff, n){
  Math.random = REAL_RANDOM;          /* 「硬化」是靠概率触发的词缀，必须用真实随机数 */
  T.clearE();
  var e = T.pushE(mkE(300, 300, { aff:aff }));
  e.shieldT = 0;
  var tot = 0, t = { c:0, r:0, elem:'phys', lv:1, res:null, affix:null, spec:null, stunT:0 };
  for (var q = 0; q < n; q++){
    var before = e.hp;
    T.hitEnemy(t, e, { dmg:1000, range:1, rate:1 }, T.ELEMS.phys);
    tot += before - e.hp;
    e.hp = 100000;
  }
  return tot / n;
}
var avgNo = dmgOnce(null, 200), avgTough = dmgOnce(affByKey('tough'), 200);
ok(avgTough < avgNo * 0.95, '硬化敌人的平均受伤更低（普通 ' + Math.round(avgNo) + ' → 硬化 ' + Math.round(avgTough) + '）');

// ⑥ 反伤：普通第 1 关补金币在 (0,0) 建 phys 塔 pt，清掉 affix/spec/stunT 干扰；清敌 push 带 thorn 的敌（cx(1),cy(0)，shieldT=0），用 statAt(pt,1) hitEnemy 攻击后 pt.stunT>0（反伤让攻击塔短暂卡顿）。把 pt.stunT 归 0、清敌 push 相同位置无词缀 plain 敌再打，pt.stunT===0（普通敌不反伤，排除塔自身随机因素）。
console.log('=== ⑥ 反伤：攻击它的塔会被卡顿 ===');
T.startLevel(0); T.setGold(99999); T.addTower(0, 0, 'phys');
var pt = T.getS().towers[0];
pt.affix = null; pt.spec = null; pt.stunT = 0;
T.clearE();
var thorn = T.pushE(mkE(T.cx(1), T.cy(0), { aff:affByKey('thorn') }));
thorn.shieldT = 0;
T.hitEnemy(pt, thorn, T.statAt(pt, 1), T.ELEMS.phys);
ok(pt.stunT > 0, '反伤词缀让攻击塔短暂卡顿（stunT=' + pt.stunT.toFixed(2) + ' 秒）');
pt.stunT = 0;
T.clearE();
var plain = T.pushE(mkE(T.cx(1), T.cy(0), { aff:null }));
plain.shieldT = 0;
T.hitEnemy(pt, plain, T.statAt(pt, 1), T.ELEMS.phys);
ok(pt.stunT === 0, '普通敌人不会反伤（塔状态未变）');

// ⑦ 死亡爆炸：第 1 关补金币在 (0,0)/(0,1) 建火冰塔，towerAt(0,0) 取近塔 nearT；清敌 push 在 (cx(0),cy(0))、带 boom 且 hp1 的 bomb 后 killEnemy(bomb,0)，nearT.stunT 必须≥2（1.2 格内塔眩晕 2 秒）。对照重开第 1 关只在远格 (8,8) 建火塔取 farT，同样在 (0,0) 造并击杀 boom 敌，farT.stunT 必须为假值（不受波及，非全场眩晕）。
console.log('=== ⑦ 死亡爆炸：击杀后波及附近的塔 ===');
T.startLevel(0); T.setGold(99999);
T.addTower(0, 0, 'fire'); T.addTower(0, 1, 'ice');
var nearT = T.towerAt(0, 0);
T.clearE();
var bomb = T.pushE(mkE(T.cx(0), T.cy(0), { aff:affByKey('boom'), hp:1 }));
T.killEnemy(bomb, 0);
ok(nearT.stunT >= 2, '死亡爆炸让 1.2 格内的塔眩晕 2 秒（stunT=' + (nearT.stunT || 0).toFixed(1) + '）');
/* 远处的塔不该受影响 */
T.startLevel(0); T.setGold(99999);
T.addTower(8, 8, 'fire');
var farT = T.towerAt(8, 8);
T.clearE();
var bomb2 = T.pushE(mkE(T.cx(0), T.cy(0), { aff:affByKey('boom'), hp:1 }));
T.killEnemy(bomb2, 0);
ok(!farT.stunT, '远处的塔不受爆炸影响（不会误伤全场）');

// ⑧ 自愈：新无尽第 20 波清敌，push 在 (cx(3),cy(3))、regen 词缀、hp50000/maxhp100000 的敌 reg；updateEnemies(1.0) 一秒后 hp 必须 >50000（原注释：每秒回最大血量的 1.5%，这里只验方向未锁 ±750 的精确数值）。
console.log('=== ⑧ 自愈：持续回血 ===');
T.startEndless(); T.setWave(20); T.clearE();
var reg = T.pushE(mkE(T.cx(3), T.cy(3), { aff:affByKey('regen'), hp:50000, maxhp:100000 }));
T.updateEnemies(1.0);
ok(reg.hp > 50000, '自愈敌人每秒回 1.5% 最大血量（50000 → ' + Math.round(reg.hp) + '）');

// ⑨ 综合 smoke：普通第 1 关 setRunning、补 99999 金币，在 (0,i) 建火冰雷毒物理五塔；清敌并设第 25 波，再 push 6 只敌分别带 ENEMY_AFFIXES[i]、位置 (cx(2+i),cy(4))、偶数下标 hidden:true（人为设置显隐，确保绘制分支都覆盖）；跑 240 帧（t0 每帧 +16ms），要求无异步异常。最后恢复 Math.random=REAL_RANDOM，再次验 errs 为空并汇总 fail（>0 则 exit(1)）。
console.log('=== ⑨ 绘制与整体运行不报错 ===');
T.startLevel(0); T.setRunning(); T.setGold(99999);
for (i = 0; i < 5; i++) T.addTower(0, i, ['fire','ice','thunder','poison','phys'][i]);
T.clearE();
T.setWave(25);
for (i = 0; i < 6; i++){
  var a = T.ENEMY_AFFIXES[i];
  T.pushE(mkE(T.cx(2 + i), T.cy(4), { aff:a, hidden:(i % 2 === 0) }));
}
var t0 = 0;
for (i = 0; i < 240; i++){ t0 += 16; T.frame(t0); }
ok(errs.length === 0, '6 种词缀敌人同时在场跑 240 帧无报错（' + errs.length + '）');

Math.random = REAL_RANDOM;
ok(errs.length === 0, '全程无运行时错误（' + errs.length + '）');
console.log('');
console.log(fail === 0 ? '  ✅✅ v8.8 敌人词缀专项全部通过（0 失败）' : '  ❌ v8.8 专项 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
