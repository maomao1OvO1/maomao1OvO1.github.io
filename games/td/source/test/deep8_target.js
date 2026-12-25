/*
 * v5.2 索敌优先级专项：① 离基地近（路程进度高）的敌人优先，即使它血更多；② 路程进度相同时血量低者优先；③ 不能被“离塔更近”误导；④ 同血量不同进度时连续开火先清进度更靠前者；⑤ pathLenToWp 随航点递增（为召唤物补齐路径进度）；⑥ 实战三波内无运行时异常。
 * 运行：node test/deep8_target.js game.html（process.argv[2] 为已构建的单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与脚本自带假 DOM/Canvas；内存注入 window.__T 导出 startLevel/frame/addTower/spawnEnemy、pathLenToWp、setGold、at(c,r) 网格转像素坐标、getS、el，不写文件。
 * 判定：ok 累计 fail。核心判据是固定站位/血量下开一帧后只有应被选中的那只掉血（严格检查另一只血量未变）；实战段只验无异常。脚本只打印汇总，不把 fail 映射到退出码。
 * 改版注意：索敌规则、远程塔溅射、敌人速度/血量或 pathLenToWp 计算变化时需按设计复核；测试刻意用 phys 单体塔避免 v5.6 火焰塔溅射干扰，不要改用溅射塔后删断言。
 */

// v5.2 索敌优先级验证：① 离基地近优先 ② 路程相同则血量最低优先
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 在启动 IIFE 尾部 marker 前注入 window.__T：导出关卡入口、frame、建塔/刷怪、pathLenToWp（从起点到某航点的累计像素长度）、setGold 写金币、at(c,r) 返回 cx(c)/cy(r) 的像素坐标点、getS 快照和 el。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { startLevel: startLevel, frame: frame, addTower: addTower, spawnEnemy: spawnEnemy,\n' +
  '  pathLenToWp: pathLenToWp, setGold: function(v){ gold = v; },\n' +
  '  at: function(c, r){ return { x: cx(c), y: cy(r) }; },\n' +
  '  getS: function(){ return { gold: gold, hp: hp, wave: wave, enemies: enemies, towers: towers, running: running, kills: kills }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' + marker);
// errors 收集异步未捕获异常（消息 + 调用位置首行），末尾要求为空。
var errors = [];
// 假 DOM 元素工厂 mkEl(tag)（tag 为标签名，缺省 div，返回假节点）：classList 真跟踪 hidden，事件回调存到 _handlers，fire 用最小事件对象触发，appendChild 追加 children，getContext 返回共用假 ctx，getBoundingClientRect 固定 800×600；innerHTML setter 清空 children，模拟重渲染替换内容。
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
// 假 2D Canvas：Proxy get 让 canvas 返回假画布、create*Gradient 返回带 addColorStop 的对象、measureText 返回 10 宽，其余返回空函数；set 忽略属性写入并返回 true。只保证帧循环能跑，不验证画面。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k==='measureText') return function(){ return { width:10 }; };
  return function(){};
}, set:function(){ return true; } });
// document 按 id 缓存并复用假节点；window 固定 800×600 且 AudioContext 为空，navigator/localStorage（恒空）/performance/requestAnimationFrame/alert 都为最小桩。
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
process.on('uncaughtException', function(e){ errors.push(e.message + ' :: ' + (e.stack||'').split('\n')[1]); });
// 置 NO_INTRO 跳过开场弹层，eval 注入后的游戏代码；加载失败打印并 exit(1)，成功取 window.__T。ok(c,msg) 在 c 为假时累计 fail，无返回值。
try { global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层 */
eval(code); } catch (e) { console.log('  ❌ 加载失败:', e.message); process.exit(1); }
var T = global.window.__T;
var fail = 0;
function ok(c, msg){ console.log((c ? '  ✅ ' : '  ❌ ') + msg); if (!c) fail++; }
// 帧时钟初值 9e6ms 使时间从较大值起步；step(n) 循环 n 次、每次 CLK+=16.7ms 后调用 T.frame(CLK)，无返回值。
var CLK = 9e6;
function step(n){ for (var i = 0; i < n; i++){ CLK += 16.7; T.frame(CLK); } }
// 两个测试敌人：都放在塔射程内、路径上
// setup(hpA, doneA, hpB, doneB)：重开第 1 关给 9999 金币，在 (0,0) 建 phys 纯单体塔；spawn 两只 normal 敌取为 A/B，把 A 放到网格 (0,1)、B 放 (1,1) 的像素位置并手工设 hp/maxhp、done（走到终点的完成度，越大越靠近基地）、wp=1、spawnT=0；参数分别是 A/B 的血量与 done。返回 {A,B}。这是受控站位实验，避免溅射/移动/其它敌人干扰索敌，不等同真实波次。
function setup(hpA, doneA, hpB, doneB){
  T.startLevel(0); T.setGold(9999);
  T.addTower(0, 0, 'phys');                     // 纯单体塔（火焰塔 v5.6 起带溅射，会同时伤到旁边那只，干扰索敌判定）
  var es = T.getS().enemies;
  T.spawnEnemy('normal'); T.spawnEnemy('normal');
  var A = es[0], B = es[1];
  var pa = T.at(0, 1), pb = T.at(1, 1);
  A.x = pa.x; A.y = pa.y; A.hp = hpA; A.maxhp = hpA; A.done = doneA; A.wp = 1; A.spawnT = 0;
  B.x = pb.x; B.y = pb.y; B.hp = hpB; B.maxhp = hpB; B.done = doneB; B.wp = 1; B.spawnT = 0;
  return { A: A, B: B };
}

// ① 路程优先：A(hp500, done100) 比 B(hp12, done40) 更靠前且更肉；只推一帧就要求 A.hp<500 且 B.hp===12，证明优先看进度而非血量。
console.log('=== ① 离基地近的优先（哪怕它血多）===');
var r = setup(500, 100, 12, 40);          // A 靠近基地但血厚；B 落后但血少
step(1);
ok(r.A.hp < 500 && r.B.hp === 12, '打了离基地近的 A（A 掉血=' + (500 - r.A.hp).toFixed(1) + '，B 未掉血=' + r.B.hp + '）');

// ② 同进度比血：A(hp500, done100)、B(hp12, done100)；一帧后要求 B.hp<12 且 A.hp===500，证明进度相等时选血少的，而不是先选阵列里靠前的 A。
console.log('=== ② 路程相同 → 血量最低优先 ===');
var r2 = setup(500, 100, 12, 100);        // 同进度，A 血厚 B 血少
step(1);
ok(r2.B.hp < 12 && r2.A.hp === 500, '打了血少的 B（B 掉血=' + (12 - r2.B.hp).toFixed(1) + '，A 未掉血=' + r2.A.hp + '）');

// ③ 排除错误规则：A(hp400, done120) 更靠基地，B(hp8, done60) 更近塔且在 (1,1) 与塔相邻；一帧后 A 应掉血，防旧实现按“离塔最近”选 B。
console.log('=== ③ 不会被「离塔更近」误导 ===');
var r3 = setup(400, 120, 8, 60);          // B 离塔更近，但 A 更靠近基地
step(1);
ok(r3.A.hp < 400, '依然锁定离基地近的 A（旧逻辑会误打离塔近的 B）');

// ④ 连续射击：A/B 同血量 60，但 A 的 done=130 更接近终点；把两只 speed 设 0 定住，避免移出 (0,0) 塔的射程干扰；用外层 CLK 推进最多 400 帧，直到 A 死亡/被移除或 B 死亡；要求 A 先死。只断言 A 不在敌对，不单独断言 B 仍存活。
console.log('=== ④ 连续开火会先清掉「最先到基地」的那只 ===');
var r4 = setup(60, 130, 60, 128);         // 血量相同，A 更靠前
r4.A.speed = 0; r4.B.speed = 0;           // 定住不动，否则会跑出塔的射程（测试塔在 (0,0)）
var n = 0;
while (r4.A.hp > 0 && r4.B.hp > 0 && n < 400){ n++; T.frame(CLK += 16.7); }
ok(r4.A.hp <= 0 || T.getS().enemies.indexOf(r4.A) < 0, '先击杀更靠近基地的 A（' + n + ' 帧内）');

// ⑤ 路径进度函数：pathLenToWp(0) 必须为 0（起点距离），且路径长度随航点索引严格递增（3>2 且 2>0），为召唤物按当前所在航点补齐进度提供依据；本段只测该函数，不直接测召唤物生成。
console.log('=== ⑤ 召唤物的路径进度会被补齐（不会排到最后）===');
ok(T.pathLenToWp(0) === 0, 'pathLenToWp(0) = 0');
ok(T.pathLenToWp(3) > T.pathLenToWp(2) && T.pathLenToWp(2) > 0, 'pathLenToWp 随航点递增（2→' + T.pathLenToWp(2).toFixed(0) + 'px，3→' + T.pathLenToWp(3).toFixed(0) + 'px）');

// ⑥ 实战 smoke：给 99999 金币，从 c<9、r<14 的格子轮换六种元素建塔到 18 座，最多跑 12000 帧；若 buffOv 可见就点击 buffList 第一个子项并计 cards，直到选过 3 张卡或超时。最后只断言无异步异常并打印波次/击杀，不检查未建满或是否真打完三波。
console.log('=== ⑥ 实战跑 3 波无报错 ===');
T.startLevel(0); T.setGold(99999);
var placed = 0, elems = ['fire','ice','thunder','poison','phys','support'];
for (var c = 0; c < 9 && placed < 18; c++)
  for (var rr = 0; rr < 14 && placed < 18; rr++)
    if (T.addTower(c, rr, elems[(c + rr) % 6])) placed++;
var guard = 0, cards = 0;
while (guard < 12000 && cards < 3){
  guard++;
  T.frame(CLK += 16.7);
  if (T.el('buffOv')._hidden === false){ var b = T.el('buffList').children[0]; if (b) b.fire('click'); cards++; }
}
console.log('  建塔 ' + placed + ' · 波次 ' + T.getS().wave + ' · 击杀 ' + T.getS().kills);
ok(errors.length === 0, '全程无运行时错误（' + errors.length + '）');
// 输出各异步异常及汇总文本；脚本没有 process.exit(fail…), 失败只体现为计数，不能被外部误当非零退出。
if (errors.length) errors.forEach(function(x){ console.log('     ' + x); });
console.log('');
console.log(fail === 0 ? '  ✅✅ v5.2 索敌专项验证全部通过（0 失败）' : '  ❌ v5.2 索敌专项 ' + fail + ' 项失败');
