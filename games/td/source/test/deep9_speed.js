/*
 * v5.3 倍速档位专项：普通关卡只允许 1x/2x 循环；无尽模式点速度为 1→2→5→10→100→1；对比 1x 与 100x 下 5 帧推进的游戏时间是否近似倍率；100x 下建塔后生成 12 只 normal，要求 90 帧内击杀 ≥6，确认子步推进不丢开火/命中判定。
 * 运行：node test/deep9_speed.js game.html（process.argv[2] 为已构建单文件 HTML，必需）。
 * 依赖：仅 Node 内置 fs 与文件内假 DOM/Canvas；内存注入 window.__T 导出 startLevel/startEndless/frame/addTower/spawnEnemy、setGold、speed 读 speedMul、time 读 gameT、getS 状态和 el，不写文件。
 * 判定：ok 累计 fail，末尾 fail>0 时 process.exit(1)。倍速用严格序列 '2,5,10,100,1'；1x 5 帧推进需在 0.06–0.12 秒（约 5×16.7ms 的窗口）且 100x 的推进 g100>g1×50（不要求精确 100 倍，留出上限/帧率误差）；击杀下限 ≥6/12。
 * 改版注意：若倍速档位、关卡默认移速/时间步长、塔平衡或按钮文案改变，应按设计复核阈值；不能放宽成宽松范围或直接改 gameT 来让测试过。
 */

// v5.3 倍速档位验证：无尽模式 1/2/5/10/100x，子步推进不丢判定
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 启动 IIFE 尾部 marker 前挂 window.__T：导出 startLevel/startEndless/frame/addTower/spawnEnemy、setGold、speed()（读倍率 speedMul）、time()（读累加战场时间 gameT）、getS 快照（含 endless）以及 el；不改源文件。
var marker = 'requestAnimationFrame(frame);\n})();';
code = code.replace(marker,
  'window.__T = { startLevel: startLevel, startEndless: startEndless, frame: frame, addTower: addTower,\n' +
  '  spawnEnemy: spawnEnemy, setGold: function(v){ gold = v; },\n' +
  '  speed: function(){ return speedMul; }, time: function(){ return gameT; },\n' +
  '  getS: function(){ return { gold: gold, hp: hp, wave: wave, enemies: enemies, towers: towers,\n' +
  '    kills: kills, running: running, WAVES_TOTAL: WAVES_TOTAL, endless: endless }; },\n' +
  '  el: function(id){ return document.getElementById(id); } };\n' + marker);
// errors 收集异步未捕获异常及其栈首行，供末尾断言为空。
var errors = [];
// 假 DOM 工厂 mkEl(tag)（tag 为标签名、缺省 div，返回假节点）：classList 跟踪 hidden 并让 contains 返回它，appendChild 维护 children，addEventListener 将回调存入 _handlers，fire 模拟事件；其余布局/绘制方法为桩。innerHTML 存取 _html，setter 清空 children。用于模拟点击 #speedBtn 与选卡浮层。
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
// 假 Canvas 2D：Proxy get 拦截读取，canvas 返回假节点、create*Gradient 返回含 addColorStop 的对象、measureText 返回 10 宽，其余一律空函数；set 忽略属性写入返回 true。不检验绘制。
var ctx = new Proxy({}, { get:function(t,k){
  if (k==='canvas') return mkEl('canvas');
  if (k==='createRadialGradient'||k==='createLinearGradient') return function(){ return { addColorStop:function(){} }; };
  if (k==='measureText') return function(){ return { width:10 }; };
  return function(){};
}, set:function(){ return true; } });
// document 按 id 缓存并复用假节点；window 800×600 无 AudioContext；navigator/localStorage/performance 最小桩，requestAnimationFrame 返回 0，alert 静默。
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
// 保留原注释：置 NO_INTRO 跳过开场弹层，防止还没测就暂停。eval(code) 执行源码后取 window.__T；加载错会直接暴露。
global.NO_INTRO = true;   /* v8.4：跳过关卡开幕弹层，避免测试时游戏被暂停 */
eval(code);
var T = global.window.__T;
// fail 计失败断言，ok(c,msg) 打印 ✅/❌ 且 c 假时 fail++；CLK 从 2e7ms 起，step(n) 每次加 16.7ms 并 T.frame；clickSpeed() 对 #speedBtn 派发 click 事件，走真实按钮处理逻辑。
var fail = 0;
function ok(c, msg){ console.log((c ? '  ✅ ' : '  ❌ ') + msg); if (!c) fail++; }
var CLK = 2e7;
function step(n){ for (var i = 0; i < n; i++){ CLK += 16.7; T.frame(CLK); } }
function clickSpeed(){ T.el('speedBtn').fire('click'); }

// ① 普通关卡：startLevel(0) 默认 speed()===1；点一次到 2，再点回到 1，不能在普通关卡进入更高倍率。
console.log('=== ① 普通关卡：只有 1x / 2x ===');
T.startLevel(0);
ok(T.speed() === 1, '进关卡默认 1x');
clickSpeed(); ok(T.speed() === 2, '点一下 → 2x');
clickSpeed(); ok(T.speed() === 1, '再点回到 1x（普通关卡不上高档）');

// ② 无尽档位：startEndless 后连点 5 次记录 seq，序列必须精确为 2,5,10,100,1；再点 4 次应回到 100x，并检查按钮文案包含 '100x'（确认 UI 同步，不只是内部变量）。
console.log('=== ② 无尽模式：1 → 2 → 5 → 10 → 100 → 1 ===');
T.startEndless();
var seq = [];
for (var i = 0; i < 5; i++){ clickSpeed(); seq.push(T.speed()); }
ok(seq.join(',') === '2,5,10,100,1', '档位循环 = ' + seq.join(' → '));
clickSpeed(); clickSpeed(); clickSpeed(); clickSpeed();   // 回到 100x
ok(T.speed() === 100, '当前 = ' + T.speed() + 'x');
ok(T.el('speedBtn').textContent.indexOf('100x') >= 0, '按钮文案 = ' + T.el('speedBtn').textContent);

// ③ 时间推进：普通第 1 关补 99999 金币，仅取 5 帧窗口测 gameT 增量 g1（窗口短避免跨波暂停选卡使时间不加速）；随后 startEndless、补金币、点 4 次到 100x，测 5 帧增量 g100。保留原注释说明窗口原因。要求 g1 在 0.06–0.12 秒之间，g100>g1×50（允许上限/子步裁剪，不苛求恰 100 倍）。
console.log('=== ③ 倍速真的生效（战场时间推进 ≈ 倍率）===');
T.startLevel(0);
T.setGold(99999);
// 只取 5 帧窗口：跑久了会跨波次（波次结束会弹强化卡并暂停，时间就不再加速）
var t0 = T.time(); step(5); var g1 = T.time() - t0;
T.startEndless(); T.setGold(99999);
for (var k = 0; k < 4; k++) clickSpeed();                  // 100x
var t1 = T.time(); step(5); var g100 = T.time() - t1;
ok(g1 > 0.06 && g1 < 0.12, '1x 跑 5 帧推进 ' + g1.toFixed(3) + ' 秒游戏时间');
ok(g100 > g1 * 50, '100x 跑 5 帧推进 ' + g100.toFixed(2) + ' 秒游戏时间（≈' + (g100 / g1).toFixed(0) + ' 倍）');

// ④ 高倍速战斗：再次 startEndless、给 999999 金币，铺六类元素塔到 14 座，点 4 次至 100x，再 spawn 12 只 normal；记下初始击杀数 killed0，step(90) 后比较击杀增量 ≥6。高倍速若一次只处理整大步或跳帧，可能漏掉开火判定而杀不动，所以用该下限检验子步。
console.log('=== ④ 100x 下塔照常开火、怪照常被杀（子步没丢判定）===');
T.startEndless(); T.setGold(999999);
var placed = 0, elems = ['fire','ice','thunder','poison','phys','support'];
for (var c = 0; c < 9 && placed < 14; c++)
  for (var r = 0; r < 14 && placed < 14; r++)
    if (T.addTower(c, r, elems[(c + r) % 6])) placed++;
for (var k2 = 0; k2 < 4; k2++) clickSpeed();               // 100x
for (var m = 0; m < 12; m++) T.spawnEnemy('normal');
var killed0 = T.getS().kills;
step(90);
var killed = T.getS().kills - killed0;
ok(killed >= 6, '100x 下 90 帧内击杀 ' + killed + '/12 只（塔正常输出）');
// 最后断言全程无异步异常并输出汇总；fail>0 时末尾 process.exit(1)，全部通过则自然结束（退出 0）。
ok(errors.length === 0, '全程无运行时错误（' + errors.length + '）');
if (errors.length) errors.forEach(function(x){ console.log('     ' + x); });
console.log('');
console.log(fail === 0 ? '  ✅✅ v5.3 倍速档位验证全部通过（0 失败）' : '  ❌ v5.3 倍速档位 ' + fail + ' 项失败');

/* 退出码：失败时返回非零，便于批量跑与 CI 感知失败（2026-09-15 加） */
if (fail > 0) process.exit(1);
