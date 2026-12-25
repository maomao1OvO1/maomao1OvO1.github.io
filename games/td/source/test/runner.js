/*
 * 《共鸣之塔》最小加载冒烟脚本：把单文件 game.html 的最后一个内联脚本放进 Node 的假 DOM / 假 Canvas 环境里 eval，检查“脚本能加载、首帧不抛未捕获异常”。
 * 运行：node test/runner.js game.html（process.argv[2] 是要测的 HTML 文件路径，必需；例如先 node src/build.js 再跑）。
 * 依赖：仅 Node 内置 fs；是独立脚本，不 require 其它测试或 runner 自身。它不写 game.html、不写仓库文件，只向标准输出打印结果并按错误数设置退出码。
 * 判定：加载阶段 try/catch 或异步帧期间的 uncaughtException 记录到 errors；约 260ms 后 errors 为空退出 0，否则退出 1。这里只证明“没抛异常”，不代表画面、数值或交互正确。
 * 游戏改版注意：若改了启动 IIFE、首帧入口或 DOM/Canvas API，这个冒烟脚本可能因桩能力不全而暴露问题；先分辨是游戏真 bug 还是桩太简化。不要为了让测试变绿而吞异常，也不要改变断言口径。
 */

var fs = require('fs');
var html = fs.readFileSync(process.argv[2], 'utf8');
// 抽取所有无属性的 script 块；游戏本体位于最后一个内联脚本（前面的块可能是数据或页面辅助脚本），并去掉首尾标签再交给 eval。
var blocks = html.match(/<script>[\s\S]*?<\/script>/g);
// 非贪婪正则只用于定位 script 标签边界；截出来的源码是内存字符串，不会回写 HTML。
var code = blocks[blocks.length - 1].replace(/^<script>/, '').replace(/<\/script>$/, '');

// ---------- Stub DOM ----------
// 假 DOM：每个元素都是可随意赋属性的普通对象，不解析真实布局，也不执行 CSS；回调只做记录/触发，数组类查询默认空。
var errors = [];
// 创建一个假 DOM 元素（也可充当 style/dataset 容器）。参数 tag 是标签名，缺省 div；返回对象带有游戏常读的尺寸、样式、事件和 Canvas 接口。多数监听器是空实现，但 appendChild 真会维护 children，便于某些查成员逻辑不报错。
function mkEl(tag){
  var el = {
    tagName: tag || 'div', style: {}, dataset: {}, children: [],
    textContent: '', innerHTML: '', value: '', width: 800, height: 600,
    offsetWidth: 100, offsetHeight: 100, clientWidth: 800, clientHeight: 600,
    classList: { add: function(){}, remove: function(){}, contains: function(){ return false; } },
    appendChild: function(c){ this.children.push(c); return c; },
    removeChild: function(){}, remove: function(){},
    addEventListener: function(){}, removeEventListener: function(){},
    setPointerCapture: function(){}, releasePointerCapture: function(){},
    closest: function(){ return null; }, contains: function(){ return false; },
    getContext: function(){ return ctx; },
    getBoundingClientRect: function(){ return { left: 0, top: 0, width: 800, height: 600 }; },
    focus: function(){}, blur: function(){}, click: function(){}
  };
  return el;
}
// 假 2D Canvas 上下文：Proxy 拦截任意属性读取/赋值，未特别实现的绘图方法一律作为空函数返回，因此不需要逐一列出几十个 Canvas API。返回空函数可能掩盖错误的方法名，所以它只适合冒烟而非视觉断言。
var ctx = new Proxy({}, {
  // ctx 的读取拦截器：t 是目标空对象，k 是属性名；canvas 返回假画布，渐变对象必须提供 addColorStop，文字宽度给固定 10，其余属性返回空函数；set 拦截任意属性写入并假装成功。
  get: function(t, k){
    if (k === 'canvas') return mkEl('canvas');
    if (k === 'createRadialGradient' || k === 'createLinearGradient')
      return function(){ return { addColorStop: function(){} }; };
    if (k === 'measureText') return function(){ return { width: 10 }; };
    if (k === 'getImageData') return function(){ return { data: new Uint8ClampedArray(4) }; };
    return function(){};
  },
  set: function(){ return true; }
});
// 按元素 id 缓存同一个假节点，保证游戏多次 getElementById 拿到的是同一个对象（例如隐藏面板后再次读取能看到同一状态）。
var elCache = {};
// 把 document 装到 Node 的 global 上：脚本里的自由变量 document 会解析到它。querySelectorAll 固定返回空数组、body 是单例假节点，readyState=complete 模拟页面已加载。
global.document = {
  getElementById: function(id){ if (!elCache[id]) elCache[id] = mkEl(); return elCache[id]; },
  createElement: function(t){ return mkEl(t); },
  querySelector: function(){ return mkEl(); },
  querySelectorAll: function(){ return []; },
  body: mkEl('body'),
  addEventListener: function(){}, removeEventListener: function(){},
  readyState: 'complete', hidden: false
};
// 全局 window 桩：提供 800×600、1 倍像素比和空事件接口；AudioContext 明确置空，让音频部分走“不支持音频”的兼容分支而不是去连真实设备。
global.window = {
  innerWidth: 800, innerHeight: 600, devicePixelRatio: 1,
  addEventListener: function(){}, removeEventListener: function(){},
  requestAnimationFrame: function(){ return 0; },
  AudioContext: undefined, webkitAudioContext: undefined,
  onerror: null
};
// 补齐 navigator/手柄、计时、字体与存储桩：localStorage 永远读不到内容且写入被丢弃，所以这套冒烟不验证存档。
global.navigator = { getGamepads: function(){ return []; }, userAgent: 'node-test' };
global.localStorage = { getItem: function(){ return null; }, setItem: function(){}, removeItem: function(){} };
global.performance = { now: function(){ return Date.now(); } };
global.requestAnimationFrame = function(){ return 0; };
global.cancelAnimationFrame = function(){};
global.alert = function(m){ console.log('  [alert] ' + m); };
global.setTimeout = setTimeout; global.setInterval = setInterval;
global.setImmediate = setImmediate; global.clearTimeout = clearTimeout;

// 异步回调/定时器里抛出的异常不会进入上面的 try/catch，这里统一收集 message 和栈首行调用位置；若未收集，Node 会直接终止而给不出汇总。
process.on('uncaughtException', function(e){
  errors.push('uncaught: ' + e.message + '  ::  ' + (e.stack||'').split('\n')[1]);
});

// ---------- 运行 ----------
// 开始执行内存中的游戏脚本；直接 eval 让游戏按单文件方式启动，启动 IIFE 会自行请求首帧（requestAnimationFrame 桩只返回 0，不递归排程）。
// 加载期的同步异常单独记为 load，便于区分“脚本一加载就崩”和“首帧/定时回调才崩”。
try {
  eval(code);
  console.log('  ✅ 脚本加载完成（IIFE 执行完毕）');
} catch (e) {
  errors.push('load: ' + e.message + '  ::  ' + (e.stack||'').split('\n')[1]);
  console.log('  ❌ 加载即报错: ' + e.message);
}
// 等待 260ms 给可能的异步首帧/初始化回调机会，再统一报告；参数是回调，无返回值。这个 260 是固定观察窗口，不是性能阈值：若真实环境启动更慢，应调整窗口而不是改判定逻辑。
setTimeout(function(){
  // 只要任一阶段有错误就退出 1（CI 可识别），否则退出 0；该分支不检查画面或游戏状态。
  if (errors.length){
    console.log('\n  ❌ 发现 ' + errors.length + ' 个运行时错误：');
    errors.forEach(function(x){ console.log('     ' + x); });
    process.exit(1);
  } else {
    console.log('  ✅ 无运行时错误（加载 + 首帧）');
  }
  process.exit(0);
}, 260);
