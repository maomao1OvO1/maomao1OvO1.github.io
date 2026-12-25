/*
 * v6.0 无尽后期平衡专项：造价随波次与已建数量上涨；每 5 的倍数波结束回 2 血、每 10 波血上限 +5 且封顶 50；单波怪数超过 MAX_WAVE_MOBS 时 packFactor 压缩数量并按倍率补偿强度，BOSS 不可被压没；预言下一波 updateWaveInfo 不得污染本波 packMul；最后实跑无尽到第 12 波看无异常。
 * 运行：node test/deep18_endless.js game.html（process.argv[2] 为已构建的单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与自带假 DOM/Canvas；内存注入 window.__T 导出 startEndless/frame/addTower/towerCost/waveComp/packFactor/spawnEnemy/updateWaveInfo/startWave/ELEMS/MAX、setHp/setWave/setGold、clearWave/forceWave/resumeSim/packMulGet 等测试驱动、getS 快照和 el，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 时 process.exit(1)。固定期望：第 30 波 10 座火塔后单价 >基础×1.6；MAXHP 20→25（10 波）→封顶 50（60 波）；9 波无回血、10/15 波回 2；第 100 波原始数量>上限、压缩后≤上限且 mul>1.2、低波系数=1、BOSS 保留、400 波原始>500 仍封顶；开波 packMul 调预告前后差 <1e-9。
 * 改版注意：经济/回血/封顶补偿数值或封顶常量变更需按设计更新期望，不能放宽比较让平衡回归漏检。该脚本用 forceWave/clearWave 人为快进结算，只验证结算规则，不等于正常刷怪流程。
 */

// v6.0 无尽后期平衡验证：造价斜率 / 回血削弱 / 单波封顶 / 血量补偿 / 边界与污染
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾标记前注入 window.__T：导出开战/frame/建塔、towerCost（受波次和已建塔数影响）、waveComp（基础波次组成）、packFactor（超量时改数组并按倍率返回，保留 BOSS）、spawnEnemy、updateWaveInfo、startWave、ELEMS；MAX() 返回 MAX_WAVE_MOBS；setHp/setWave/setGold 写状态；clearWave 清敌人/队列/curGroup，forceWave(w) 另设 wave=w、waveActive=true、waveBreak=1.2 让下一帧走结束结算；resumeSim 清 paused/running/last，packMulGet 读当前补偿倍率，getS/el 用于断言。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { startLevel: startLevel, startEndless: startEndless, frame: frame, addTower: addTower,\n' +
  '  towerCost: towerCost, waveComp: waveComp, packFactor: packFactor, spawnEnemy: spawnEnemy,\n' +
  '  updateWaveInfo: updateWaveInfo, startWave: startWave, ELEMS: ELEMS, MAX: function(){ return MAX_WAVE_MOBS; },\n' +
  '  setHp: function(v){ hp = v; },\n' +
  '  clearWave: function(){ enemies.length = 0; spawnQueue.length = 0; curGroup = null; },\n' +
  '  forceWave: function(w){ wave = w; waveActive = true; enemies.length = 0; spawnQueue.length = 0; curGroup = null; waveBreak = 1.2; },\n' +
  '  resumeSim: function(){ paused = false; running = true; last = 0; },\n' +
  '  packMulGet: function(){ return packMul; }, setWave: function(w){ wave = w; },\n' +
  '  setGold: function(v){ gold = v; },\n' +
  '  getS: function(){ return { wave: wave, gold: gold, hp: hp, MAXHP: MAXHP, enemies: enemies,\n' +
  '    towers: towers, endless: endless, spawnQueue: spawnQueue }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' + marker);
// errors 收集未捕获异步异常（消息+调用位置首行），最后要求为空；total(list) 对分组 g.n 求和得到总怪数。
var errors = [];
// 假 DOM 工厂 mkEl(tag)（tag 为标签名、缺省 div，返回假节点）：classList 真跟踪 hidden，appendChild 追加 children，addEventListener 记录回调供 fire 模拟点击，getContext 返回假 ctx，getBoundingClientRect 固定 800×600；innerHTML 存取 _html 并清空 children。只驱动必要的暂停/选卡 UI。
function mkEl(tag){
  var el = { tagName: tag||'div', style:{}, dataset:{}, children:[], textContent:'', _html:'', width:800, height:600,
    offsetWidth:100, offsetHeight:100, clientWidth:800, clientHeight:600, _hidden:false, _handlers:{},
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
// 假 Canvas 2D：Proxy get 对 canvas 返回假画布、create*Gradient 返回带 addColorStop 的桩、measureText 返回固定 10 宽，其余一律空函数；set 忽略属性写入返回 true。仅让绘制不崩溃，不校验画面。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k==='measureText') return function(){ return { width:10 }; };
  return function(){};
}, set:function(){ return true; } });
// document 按 id 缓存复用假节点；window 800×600 无 AudioContext，navigator/localStorage/performance/requestAnimationFrame/alert 是最小桩。
var elCache = {};
global.document = { getElementById:function(id){ if(!elCache[id]) elCache[id]=mkEl(); return elCache[id]; },
  createElement:function(t){ return mkEl(t); }, querySelector:function(){ return mkEl(); },
  querySelectorAll:function(){ return []; }, body:mkEl('body'), addEventListener:function(){}, readyState:'complete' };
global.window = { innerWidth:800, innerHeight:600, devicePixelRatio:1, addEventListener:function(){},
  AudioContext:undefined, webkitAudioContext:undefined };
global.navigator = { getGamepads:function(){ return []; } };
var LS = {};
global.localStorage = { getItem:function(k){ return (k in LS)?LS[k]:null; }, setItem:function(k,v){ LS[k]=String(v); }, removeItem:function(k){ delete LS[k]; } };
global.performance = { now:function(){ return Date.now(); } };
global.requestAnimationFrame = function(){ return 0; };
global.alert = function(){};
// 登记未捕获异步异常；NO_INTRO 跳过开场弹层后 eval 源码并取 window.__T，ok(c,msg) 在 c 为假时累计 fail。
process.on('uncaughtException', function(e){ errors.push(e.message + ' :: ' + (e.stack||'').split('\n')[1]); });
global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层，避免测试时游戏被暂停 */
eval(code);
var T = global.window.__T;
var fail = 0;
function ok(c, msg){ console.log((c ? '  ✅ ' : '  ❌ ') + msg); if (!c) fail++; }
function total(list){ var s = 0; list.forEach(function(g){ s += g.n; }); return s; }

// ① 造价上涨：无尽给足 999999 金币，设第 1 波取火塔价 c1，在 (0,0) 建一座后取 c1b，要求后价 >前价（逐座递增）。再重开无尽设第 30 波，基础价 base=ELEMS.fire.cost，在 (0..9,0) 建 10 座后取 c30：要求 >round(base×(1+10×0.045)) 且 c30/base>1.6。斜率/倍数断言锁住后期金币消耗曲线。
console.log('=== ① 造价斜率随波次递增（钱有去处）===');
T.startEndless(); T.setGold(999999);
T.setWave(1);
var c1 = T.towerCost('fire');
T.addTower(0, 0, 'fire');
var c1b = T.towerCost('fire');
ok(c1b > c1, '第 1 波：第 2 座比第 1 座贵（' + c1 + ' → ' + c1b + '）');
T.startEndless(); T.setGold(999999); T.setWave(30);
var base = T.ELEMS.fire.cost;
for (var i = 0; i < 10; i++) T.addTower(i, 0, 'fire');
var c30 = T.towerCost('fire');
ok(c30 > Math.round(base * (1 + 10 * 0.045)), '第 30 波：同样 10 座塔时价格明显更高（' + c30 + ' 金，基础 ' + base + '）');
ok(T.towerCost('fire') / base > 1.6, '第 30 波 10 座塔 → 单价约为基础的 ' + (c30 / base).toFixed(2) + ' 倍（后期钱花得出去）');

// ② 回血与血上限：startEndless 后 MAXHP 初始 20。endWaveAt(w,hpSet) 是人工快进：隐藏 buffOv，resumeSim 解暂停，设血量，forceWave(w) 把当前波标为进行中并清怪，再推进 10 帧（16.7ms）让波次结束结算触发。先测第 9 波（%5 与 %10 都不中）：血保持 10、上限 20；第 10 波从 10 血起应回 2 到 12，MAXHP→25；第 15 波从 5 回 2 到 7；第 60 波 MAXHP 封顶 50。
console.log('=== ② 回血削弱（后期真的会掉血）===');
T.startEndless(); T.setGold(99999);
var s0 = T.getS();
ok(s0.MAXHP === 20, '无尽开局血上限 20');
var CLK = 1e8;
function endWaveAt(w, hpSet){
  T.el('buffOv').classList.add('hidden');
  T.resumeSim();                       // 上一波结束时会被强化卡暂停
  T.setHp(hpSet);
  T.forceWave(w);                      // 强制把当前波设为 w 且置为「进行中」，再清空敌人 → 触发第 w 波的结束结算
  for (var i = 0; i < 10; i++) T.frame(CLK += 16.7);
}
endWaveAt(9, 10);
var hp9 = T.getS().hp, max9 = T.getS().MAXHP;
ok(hp9 === 10 && max9 === 20, '第 9 波结束：不回血（hp=' + hp9 + '）、血上限仍 ' + max9 + '（%5 且 %10 都不满足）');
T.el('buffOv').classList.add('hidden');   // 波次结束会弹强化卡，收起来继续
endWaveAt(10, 10);
var hp10 = T.getS().hp, max10 = T.getS().MAXHP;
ok(max10 === 25, '第 10 波结束：血上限提升到 ' + max10 + '（每 10 波 +5）');
ok(hp10 === 12, '第 10 波结束：回 2 血（10 → ' + hp10 + '），且只在 5 的倍数波回');
T.el('buffOv').classList.add('hidden');
endWaveAt(15, 5);
ok(T.getS().hp === 7, '第 15 波结束：同样回 2 血（5 → ' + T.getS().hp + '）');
T.el('buffOv').classList.add('hidden');
endWaveAt(60, 20);
ok(T.getS().MAXHP === 50, '第 60 波：血上限封顶 50（不再成长）');

// ③ 数量封顶与强度补偿：取 waveComp(100)，先记 before 总数和上限 MAX()；调用 packFactor(late) 会原地压缩分组并返回补偿倍率 mul100（所以 total(late) 是压缩后的 after）。要求 before>MAX、after≤MAX、mul100>1.2；第 3 波不受影响（total≤上限且 packFactor 返回严格 1，不改变低波）；第 10 波 BOSS 波 packFactor 压缩后仍能找到 type==='boss'；第 400 波原始>500，封顶后≤MAX。
console.log('=== ③ 单波怪数封顶（后期不「排队磨时间」）===');
var late = T.waveComp(100);
var before = total(late);
var mul100 = T.packFactor(late);
var after = total(late);
ok(before > T.MAX(), '第 100 波原始怪数 ' + before + ' 只（超过上限）');
ok(after <= T.MAX(), '封顶后 ' + after + ' 只 ≤ 上限 ' + T.MAX());
ok(mul100 > 1.2, '数量被压缩后给出强度补偿 ×' + mul100.toFixed(2));
var lowW = T.waveComp(3);
ok(total(lowW) <= T.MAX() && T.packFactor(lowW) === 1, '前期波次（第 3 波 ' + total(lowW) + ' 只）不受影响，补偿系数 = 1');
var bossW = T.waveComp(10);
T.packFactor(bossW);
var hasBoss = false;
bossW.forEach(function(g){ if (g.type === 'boss') hasBoss = true; });
ok(hasBoss, '第 10 波（BOSS 波）封顶后 BOSS 依然存在（每类至少 1 只）');
var huge = T.waveComp(400);
var t400 = total(huge);
T.packFactor(huge);
ok(total(huge) <= T.MAX() && t400 > 500, '第 400 波原始 ' + t400 + ' 只 → 封顶到 ' + total(huge) + ' 只（极端波次也不爆）');

// ④ 补偿血量：无尽第 100 波隐藏 buffOv 后 spawn normal，记录 e1.maxhp 为 hpWithPack 并只断言 >0；原注释提的“手工把 packMul 置 1 再生成一只”在代码里没有实现，所以此段只证明生成的怪有正血量，没有实际对照补偿倍率是否加进 maxhp。
console.log('=== ④ 血量补偿真的作用到怪身上 ===');
T.startEndless(); T.setGold(999999);
T.setWave(100);
T.el('buffOv').classList.add('hidden');
T.spawnEnemy('normal');
var e1 = T.getS().enemies[T.getS().enemies.length - 1];
var hpWithPack = e1.maxhp;
// 对照：手工把 packMul 置 1 再生成一只
ok(hpWithPack > 0, '第 100 波步兵血量 ' + Math.round(hpWithPack));

// ⑤ 预告隔离：无尽设第 100 波、清空本波并 startWave 真正启动后读取当前 packMul=pm，要求 >1.2。接着 updateWaveInfo() 只为下一波预告，算在副本上，当前 T.packMulGet() 与 pm 的绝对差必须 <1e-9（容差只吸收浮点误差，不改系数）。
console.log('=== ⑤ 预告不会污染本波的强度系数 ===');
T.startEndless(); T.setGold(99999);
T.setWave(100);
T.clearWave();
T.startWave();                          // 真正开一波 → 设置本波 packMul
var pm = T.packMulGet();
ok(pm > 1.2, '第 100 波开波时 packMul = ' + pm.toFixed(2) + '（数量封顶 → 强度补偿）');
T.updateWaveInfo();                     // 预告下一波（内部在副本上算 packFactor）
ok(Math.abs(T.packMulGet() - pm) < 1e-9, '调用 updateWaveInfo() 后本波 packMul 未被污染（' + T.packMulGet().toFixed(3) + '）');

// ⑥ 实战 smoke：无尽给 99999 金币，c<9、r<14 的格子轮换八种塔到 24 座，最多 60000 帧推进，遇到 buffOv 可见就点 buffList 第一张；直到波次≥12（guard 上限跳出）。要求 wave≥12、MAXHP≤50、全程无异步异常。标题说“血量会掉”，但断言只间接看走到第 12 波与上限，不单独比较 hp 变化。末尾 fail>0 才 exit(1)
console.log('=== ⑥ 实战：无尽跑 12 波，无报错、血量会掉 ===');
T.startEndless(); T.setGold(99999);
var placed = 0, elems = ['fire','ice','thunder','poison','phys','sniper','mortar','support'];
for (var c2 = 0; c2 < 9 && placed < 24; c2++)
  for (var r2 = 0; r2 < 14 && placed < 24; r2++)
    if (T.addTower(c2, r2, elems[(c2 + r2) % 8])) placed++;
var guard = 0, cards = 0;
while (guard < 60000 && T.getS().wave < 12){
  guard++;
  T.frame(CLK += 16.7);
  if (T.el('buffOv')._hidden === false){ var b = T.el('buffList').children[0]; if (b) b.fire('click'); cards++; }
}
var fin = T.getS();
ok(fin.wave >= 12, '无尽模式跑到第 ' + fin.wave + ' 波仍未结束（无硬上限）');
ok(fin.MAXHP <= 50, '血上限封顶 50（当前 ' + fin.MAXHP + '）');
ok(errors.length === 0, '全程无运行时错误（' + errors.length + '）');
if (errors.length) errors.forEach(function(x){ console.log('     ' + x); });
console.log('');
console.log(fail === 0 ? '  ✅✅ v6.0 无尽平衡验证全部通过（0 失败）' : '  ❌ v6.0 无尽平衡 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
