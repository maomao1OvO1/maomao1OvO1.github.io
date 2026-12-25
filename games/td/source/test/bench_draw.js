/*
 * 《共鸣之塔》绘制开销基准（代理指标）：固定建立 20 座塔、60 只敌人，统计 60 帧里 Canvas 2D 调用的总次数、发光状态下的绘制次数及按半径平方加权的发光成本。
 * 运行：node test/bench_draw.js game.html（process.argv[2] 是单文件 HTML；先构建再测，否则测到旧版本）。
 * 依赖：仅 Node 内置 fs，独立脚本；通过替换内存源码尾部的启动标记注入 window.__T，不依赖 runner.js，也不改 game.html。
 * 判定：是“越少越省”的相对基准，不是硬性通过/失败断言；固定场景和帧数便于改优化前后对比。假 Canvas 只计 API 调用次数，不能替代手机实测 GPU/耗时。
 * 改版注意：若塔/敌人绘制流程、阴影模糊用法或开局接口变化，固定场景可能建不满塔或指标漂移；应确认场景真的搭成再比较。不要把统计桩改成忽略绘制，也不要删掉发光项来“优化结果”。
 */

// 渲染开销代理指标：统计固定场景下每帧 Canvas 调用次数（调用越少越省）
var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
// 非贪婪抓出全部无属性 script 块，取最后一块（游戏主体）并剥掉标签；[\s\S] 表示包括换行在内任意字符。
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');
// 这是启动 IIFE 尾部的稳定锚点。游戏用 IIFE 隔离内部变量，外部 eval 后拿不到 startLevel/frame 等闭包变量；在内存字符串里把标记前插入导出语句，就能让测试间接驱动私有函数。只改内存 code，源文件不动。
var marker = 'requestAnimationFrame(frame);\n})();';
// 用替换而非追加的原因：必须仍在 IIFE 内、且在首帧请求之前挂载 window.__T。暴露 setGold 改金币、el 取假节点，便于固定测试场景；若找不到 marker，替换静默失败，随后 T 会未定义，这也间接提示尾部启动代码变过。
code = code.replace(marker,
  'window.__T = { startLevel: startLevel, frame: frame, addTower: addTower, spawnEnemy: spawnEnemy,\n' +
  '  setGold: function(v){ gold = v; }, el: function(id){ return document.getElementById(id); } };\n' + marker);
// 单帧指标累加器：CALLS 统计一切代理到的 Canvas 方法/属性写入，BLUR_DRAWS 统计发光开启时真正画像素的调用次数，BLUR_COST 按 shadowBlur 半径平方累计，blurNow 跟踪当前阴影半径。
var CALLS = 0;
// 构造假 DOM 元素（tag 为标签名，缺省 div）：带尺寸、样式、dataset、children、事件登记表与 classList；这里比最小冒烟更认真：hidden 类的增删/查询会真的翻转 _hidden，innerHTML 的设置会清空 children，便于游戏面板状态逻辑运行。返回值是假节点，不会产生真实绘制。
function mkEl(tag){
  var el = { tagName: tag||'div', style:{}, dataset:{}, children:[], textContent:'', _html:'', width:800, height:600,
    offsetWidth:100, offsetHeight:100, clientWidth:800, clientHeight:600, _hidden:false, _handlers:{},
    classList:{ add:function(c){ if(c==='hidden') el._hidden=true; }, remove:function(c){ if(c==='hidden') el._hidden=false; },
      contains:function(c){ return c==='hidden'?el._hidden:false; } },
    appendChild:function(c){ this.children.push(c); return c; },
    addEventListener:function(t, fn){ el._handlers[t] = fn; },
    fire:function(t){ if (el._handlers[t]) el._handlers[t]({ stopPropagation:function(){}, target:el }); },
    removeEventListener:function(){}, setPointerCapture:function(){}, remove:function(){},
    closest:function(){ return null; }, contains:function(){ return false; },
    getContext:function(){ return ctx; },
    getBoundingClientRect:function(){ return { left:0, top:0, width:800, height:600 }; } };
  Object.defineProperty(el, 'innerHTML', { get:function(){ return el._html; },
    set:function(v){ el._html = v; el.children = []; } });
  return el;
}
/* 关键指标：① Canvas 调用总数 ② 处于 shadowBlur>0 状态下的绘制次数与成本（∝ 半径²）
   —— shadowBlur 是移动端 Canvas 最贵的操作，优化主要就是砍它 */
// 为什么按半径平方记账：Canvas 的 shadowBlur 越贵通常随模糊半径增大而显著上升，用 r² 做粗略权重，比单纯次数更能反映移动端发光绘制开销；要保留原注释中的指标定义。
var BLUR_DRAWS = 0, BLUR_COST = 0, blurNow = 0;
// 计数型假 Canvas 上下文：Proxy 让任意 2D 方法都可调用，同时累计调用。渐变/测字等会返回对象的方法单独计一次；set 拦截记录属性写入（例如设置 shadowBlur）。它只做计数，不验证绘制参数。
var ctx = new Proxy({}, {
  // 读取代理：t 为目标对象，k 为属性名；canvas 返回假画布，渐变对象带 addColorStop，measureText 返回固定宽度 10，其余返回计数的空函数。空函数仍增加 CALLS，避免“漏调某些 API 就不计成本”。
  get:function(t, k){
    if (k === 'canvas') return mkEl('canvas');
    if (k === 'createRadialGradient' || k === 'createLinearGradient') return function(){ CALLS++; return { addColorStop:function(){} }; };
    if (k === 'measureText') return function(){ CALLS++; return { width:10 }; };
    return function(){
      CALLS++;
      if (blurNow > 0 && (k === 'stroke' || k === 'fill' || k === 'fillRect' || k === 'fillText')){
        BLUR_DRAWS++; BLUR_COST += blurNow * blurNow;
      }
    };
  },
  // 写入代理：属性赋值也算一次调用，并把 shadowBlur 当前值记到 blurNow（注意 get 后调用 stroke/fill 时据此归入发光成本）；返回 true 表示写入成功。
  set:function(t, k, v){ CALLS++; if (k === 'shadowBlur') blurNow = v || 0; return true; }
});
// 缓存假页面元素，保证同一个 id 的 DOM 对象稳定；再装好 window/navigator/localStorage/performance 等全局桩，让游戏 IIFE 能在 Node 启动。
var elCache = {};
global.document = { getElementById:function(id){ if(!elCache[id]) elCache[id]=mkEl(); return elCache[id]; },
  createElement:function(t){ return mkEl(t); }, querySelector:function(){ return mkEl(); },
  querySelectorAll:function(){ return []; }, body:mkEl('body'), addEventListener:function(){}, readyState:'complete' };
global.window = { innerWidth:800, innerHeight:600, devicePixelRatio:1, addEventListener:function(){} };
global.navigator = { getGamepads:function(){ return []; } };
global.localStorage = { getItem:function(){ return null; }, setItem:function(){}, removeItem:function(){} };
global.performance = { now:function(){ return Date.now(); } };
global.requestAnimationFrame = function(){ return 0; };
global.alert = function(){};
// 执行注入了 window.__T 的游戏代码；这里没有捕获加载异常，启动失败会直接暴露（基准依赖真实执行，不能吞错继续算空数据）。
eval(code);
var T = global.window.__T;
// 选第 1 关（索引 0）并给足金币，保证下面铺塔不会因预算不足失败；999999 只是测试资金，不是游戏数值。
T.startLevel(0); T.setGold(999999);
// 场景：20 座塔 + 60 只怪（接近实际中后期局面）
// 固定布阵循环：从左上角按列、行扫描，交替六种元素尝试建塔，最多 20 座。用 placed 计数确保不论哪些格子被路径/已有塔占用，都统计到真实落成的数量。
var placed = 0, elems = ['fire','ice','thunder','poison','phys','support'];
for (var c = 0; c < 9 && placed < 20; c++)
  for (var r = 0; r < 14 && placed < 20; r++)
    if (T.addTower(c, r, elems[(c + r) % 6])) placed++;
// 固定生成 60 只敌人：每 3 只给一只 fast，其余 normal，全部塞到同一帧附近，模拟中后期同屏负载；敌人强度数值若大改，画面效果仍可比，但不要把这个组合当平衡性测试。
for (var k = 0; k < 60; k++) T.spawnEnemy(k % 3 === 0 ? 'fast' : 'normal');
var CLK = 9e7;
// 先跑 30 帧预热（填粒子/弹道池、生成缓存等），这些帧不计入指标；时间戳按 16.7ms 递增，避免首帧初始化成本污染稳态比较。
for (var i = 0; i < 30; i++){ CLK += 16.7; T.frame(CLK); }   // 预热
// 预热后把三项累计器清零，只度量接下来 60 帧的稳态开销；每帧时钟仍按 16.7ms 推进，使动画/冷却的推进速度一致。
CALLS = 0;
// 正式采样 60 帧（约模拟 1 秒的 60Hz 画面）；最后除以 60 输出每帧平均。若换设备/优化方案，保持场景、预热、帧数一致才有可比性。
for (var j = 0; j < 60; j++){ CLK += 16.7; T.frame(CLK); }
console.log('场景：塔 ' + placed + ' 座 + 60 只怪（固定）');
console.log('  每帧 Canvas 调用   = ' + Math.round(CALLS / 60));
console.log('  每帧「发光绘制」次数 = ' + Math.round(BLUR_DRAWS / 60) + '（shadowBlur>0 时的绘制）');
console.log('  每帧发光成本(∝半径²) = ' + Math.round(BLUR_COST / 60));
